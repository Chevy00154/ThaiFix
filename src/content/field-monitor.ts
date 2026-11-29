/**
 * Field monitor — delegated field lifecycle + input pipeline entry
 * (task 2.9; spec: 3_UX_FLOW.md §2, 2_ARCHITECTURE.md §4.3, §6.3).
 *
 * ONE capture-phase listener set per frame (never per-element attachment).
 * Owns: focus tracking, IME composition guard (SUSPENDED state), and the
 * throttled quick-path trigger. Analysis itself stays in the engine; issue
 * staging goes through SuggestionStore (no UI yet — task 4.x renders it).
 */
import { log } from '../shared/log.ts';
import type { FieldKind } from '../shared/types.ts';

export type ControlField = HTMLInputElement | HTMLTextAreaElement;
export type MonitoredField = ControlField | HTMLElement;

/** Hard-blocked field classes — never observed, never read (3_UX_FLOW.md §3.2). */
const BLOCKED_AUTOCOMPLETE = /^(?:current|new)-password$|^cc-/;
const ACCEPTED_INPUT_TYPES = new Set(['text', 'search', 'url', 'tel', 'email']);

export function isBlockedField(el: HTMLElement): boolean {
  if (el instanceof HTMLInputElement) {
    if (el.type === 'password') return true;
    const ac = el.getAttribute('autocomplete') ?? '';
    if (BLOCKED_AUTOCOMPLETE.test(ac)) return true;
  }
  return el.closest('[data-tfx-block]') !== null;
}

/**
 * Classify a focused element into a monitored FieldKind, or null if we must
 * not observe it (3_UX_FLOW.md §3.1 accept / §3.2 hard-block).
 * `isContentEditable` resolves `contenteditable="inherit"` chains for us.
 */
export function classifyField(el: Element | null): FieldKind | null {
  if (!(el instanceof HTMLElement)) return null;
  if (isBlockedField(el)) return null;

  if (el instanceof HTMLTextAreaElement) {
    return el.readOnly || el.disabled ? null : 'textarea';
  }
  if (el instanceof HTMLInputElement) {
    if (!ACCEPTED_INPUT_TYPES.has(el.type)) return null;
    return el.readOnly || el.disabled ? null : 'input';
  }
  if (el.isContentEditable) return 'contenteditable';
  return null;
}

/** IME guard (UX §2 SUSPENDED): inputs during composition are never analyzed. */
export function isImeComposing(e: { isComposing?: boolean | undefined }): boolean {
  return e.isComposing === true;
}

export interface FieldMonitorCallbacks {
  onFieldFocused(field: { el: MonitoredField; kind: FieldKind }): void;
  onFieldBlurred(el: MonitoredField): void;
  /** Non-composing input on a monitored field — quick-path trigger. */
  onInput(field: { el: MonitoredField; kind: FieldKind }): void;
}

const QUICK_PATH_THROTTLE_MS = 100; // 2_ARCHITECTURE.md §6.3
const COMPOSE_QUIET_MS = 300; // UX §2: resume 300 ms after compositionend

export function startFieldMonitoring(cb: FieldMonitorCallbacks): () => void {
  let suspended = false;
  let composeTimer: number | undefined;
  let lastQuickRunAt = 0;
  let lastActiveField: { el: MonitoredField; kind: FieldKind } | null = null;
  // Trailing edge of the quick-path throttle (§6.3): a fast typing burst must
  // still be analyzed once the 100 ms window closes — otherwise the final
  // state of the burst is never checked (found by the 6.2 E2E matrix).
  let trailingTimer: number | undefined;
  let trailingField: { el: MonitoredField; kind: FieldKind } | null = null;

  const onFocusIn = (e: FocusEvent): void => {
    try {
      // composedPath()[0] resolves real editables inside OPEN shadow roots
      // (3_UX_FLOW.md §3.1); closed roots retarget to the host and classify null.
      const target = e.composedPath()[0];
      const kind = classifyField(target instanceof Element ? target : null);
      if (kind === null) {
        log.debug('field skip/blocked');
        return;
      }
      cb.onFieldFocused({ el: target as MonitoredField, kind });
      lastActiveField = { el: target as MonitoredField, kind };
      log.debug(`field focus: ${kind}`);
    } catch {
      log.debug('field focus handler failed: ' + (e instanceof Error ? e.name : '?')); // per-field fail-soft (ARCH §8)
    }
  };

  const onFocusOut = (e: FocusEvent): void => {
    try {
      const target = e.composedPath()[0];
      if (target instanceof Element) {
        const kind = classifyField(target);
        if (kind !== null) {
          cb.onFieldBlurred(target as MonitoredField);
          if (lastActiveField !== null && lastActiveField.el === target) lastActiveField = null;
        }
      }
    } catch {
      log.debug('field focusout handler failed: ' + (e instanceof Error ? e.name : '?'));
    }
  };

  const onCompositionStart = (): void => {
    suspended = true;
    if (composeTimer !== undefined) {
      clearTimeout(composeTimer);
      composeTimer = undefined;
    }
    log.debug('composition: suspended');
  };

  const onCompositionEnd = (): void => {
    // UX §2: resume analysis only after 300 ms of composition quiet — and the
    // resume RE-ANALYZES the field: the composition result text was skipped
    // while suspended, so the quiet timer must trigger the pipeline on it.
    if (composeTimer !== undefined) clearTimeout(composeTimer);
    composeTimer = setTimeout(() => {
      suspended = false;
      composeTimer = undefined;
      if (lastActiveField !== null) {
        log.debug('composition: resumed — re-analyzing');
        cb.onInput({ el: lastActiveField.el, kind: lastActiveField.kind });
      }
    }, COMPOSE_QUIET_MS) as unknown as number;
  };

  const onInput = (e: InputEvent): void => {
    try {
      if (suspended || isImeComposing(e)) return; // IME guard (UX §2)
      const target = e.composedPath()[0];
      const kind = classifyField(target instanceof Element ? target : null);
      if (kind === null) return;
      const field = { el: target as MonitoredField, kind };
      const now = Date.now();
      if (now - lastQuickRunAt < QUICK_PATH_THROTTLE_MS) {
        // Inside the window → trailing edge: one run with the LATEST state
        // once the window closes (§6.3 leading/trailing throttle).
        trailingField = field;
        if (trailingTimer === undefined) {
          trailingTimer = setTimeout(
            () => {
              trailingTimer = undefined;
              if (suspended) return; // burst ended mid-composition — drop
              const f = trailingField;
              trailingField = null;
              if (f !== null) {
                lastQuickRunAt = Date.now();
                cb.onInput(f);
              }
            },
            QUICK_PATH_THROTTLE_MS - (now - lastQuickRunAt),
          ) as unknown as number;
        }
        return;
      }
      // Leading edge: a fresh run supersedes any pending trailing state.
      if (trailingTimer !== undefined) {
        clearTimeout(trailingTimer);
        trailingTimer = undefined;
        trailingField = null;
      }
      lastQuickRunAt = now;
      cb.onInput(field);
    } catch {
      log.warn(
        'field input handler failed: ' +
          (e instanceof Error ? e.name + ': ' + e.message.slice(0, 60) : String(e).slice(0, 80)),
      );
    }
  };

  document.addEventListener('focusin', onFocusIn, true);
  document.addEventListener('focusout', onFocusOut, true);
  document.addEventListener('compositionstart', onCompositionStart, true);
  document.addEventListener('compositionend', onCompositionEnd, true);
  document.addEventListener('input', onInput as EventListener, true);

  return () => {
    document.removeEventListener('focusin', onFocusIn, true);
    document.removeEventListener('focusout', onFocusOut, true);
    document.removeEventListener('compositionstart', onCompositionStart, true);
    document.removeEventListener('compositionend', onCompositionEnd, true);
    document.removeEventListener('input', onInput as EventListener, true);
    if (composeTimer !== undefined) clearTimeout(composeTimer);
    if (trailingTimer !== undefined) clearTimeout(trailingTimer);
  };
}
