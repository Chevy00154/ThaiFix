/**
 * ThaiFix content script — entry point (2_ARCHITECTURE.md §3, §8 fail-soft).
 *
 * Task 1.7 skeleton: delegated focusin/focusout with field classification and
 * debug-gated, value-free logging. The full field lifecycle (composition
 * guards, debounced analysis, overlay) lands in tasks 2.9 / 4.x per
 * 3_UX_FLOW.md §2; this file must always stay the thin, fail-soft shell.
 *
 * Logging rule: field kinds are static enum strings — never field values,
 * selectors containing user data, or anything derived from user content.
 */
import { log } from '../shared/log.ts';
import type { FieldKind } from '../shared/types.ts';

/** Hard-blocked field classes — never observed, never read (3_UX_FLOW.md §3.2). */
const BLOCKED_AUTOCOMPLETE = /^(?:current|new)-password$|^cc-/;
const ACCEPTED_INPUT_TYPES = new Set(['text', 'search', 'url', 'tel', 'email']);

function isBlockedField(el: HTMLElement): boolean {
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

/** True while the page is considered hostile/failed — all work is skipped. */
let disabled = false;

function onFocusIn(e: FocusEvent): void {
  if (disabled) return;
  try {
    // composedPath()[0] resolves real editables inside OPEN shadow roots
    // (3_UX_FLOW.md §3.1); closed roots retarget to the host and classify null.
    const target = e.composedPath()[0];
    const kind = classifyField(target instanceof Element ? target : null);
    if (kind === null) {
      log.debug('field skip/blocked');
      return;
    }
    // OBSERVING state begins here (3_UX_FLOW.md §2). Analysis attaches in 2.9+.
    log.debug(`field focus: ${kind}`);
  } catch {
    // Per-field fail-soft: a hostile page must never see our errors (ARCH §8).
    log.debug('field focus handler failed');
  }
}

function onFocusOut(e: FocusEvent): void {
  if (disabled) return;
  try {
    const target = e.composedPath()[0];
    if (classifyField(target instanceof Element ? target : null) !== null) {
      log.debug('field focusout'); // teardown of per-field state lands in 2.9+
    }
  } catch {
    log.debug('field focusout handler failed');
  }
}

function init(): void {
  // Capture-phase delegation: ONE listener pair per frame, never per-element
  // attachment at page load (3_UX_FLOW.md §3.1).
  document.addEventListener('focusin', onFocusIn, true);
  document.addEventListener('focusout', onFocusOut, true);
  log.debug('content script ready');
}

try {
  init();
} catch {
  disabled = true;
  log.error('disabled on this page'); // static string only; never retry (ARCH §8)
}
