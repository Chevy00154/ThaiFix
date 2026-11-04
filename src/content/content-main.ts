/**
 * ThaiFix content script — entry point (2_ARCHITECTURE.md §3, §8 fail-soft).
 *
 * Task 2.8: `COMMAND_CONVERT_SELECTION` end-to-end — SW relay → target-run
 * determination (selection if present, else whole field; run-splitting finds
 * the words) → convertLayout → Replacement Contract. Caret-word precision
 * arrives with the Phase 3 segmenter; layout choice is the default until the
 * settings push (task 5.2). Focus tracking + delegated listeners from 1.7.
 *
 * Logging rule: static enum strings + counts only — never field values or
 * anything derived from user content (Rule 3; the log sink can't accept it).
 */
import { log } from '../shared/log.ts';
import { isMsg } from '../shared/messages.ts';
import type { FieldKind } from '../shared/types.ts';
import { convertLayout } from '../engine/layout/converter.ts';
import { createFixtureValidation } from '../engine/layout/validation.ts';
import { replaceInContentEditable, replaceInControl } from './replacement.ts';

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

type ActiveField = {
  el: HTMLInputElement | HTMLTextAreaElement | HTMLElement;
  kind: FieldKind;
};

let activeField: ActiveField | null = null;

// Placeholder validation corpus until the real dictionary lands — task 3.10
// swaps this for the segmenter-backed validator behind the same interface.
const validation = createFixtureValidation(
  [
    'สวัสดี',
    'ครับ',
    'แก้ว',
    'น้ำ',
    'ปลา',
    'เปลี่ยน',
    'เขียน',
    'รายงาน',
    'ส่ง',
    'ภาษา',
    'ไทย',
    'มี',
    'ใหม่',
  ],
  ['hello', 'world', 'ok', 'hi', 'the', 'report', 'deadline', 'test', 'chrome', 'google'],
);
const LAYOUT_DEFAULT = 'kedmanee' as const; // per-site/settings wiring lands in 5.2

function extractText(field: ActiveField): string {
  return field.kind === 'contenteditable'
    ? (field.el.textContent ?? '')
    : (field.el as HTMLInputElement | HTMLTextAreaElement).value;
}

/** Non-empty selection within a control; null = no selection (CE: whole field in 2.8). */
function selectionRange(field: ActiveField): { start: number; end: number } | null {
  if (field.kind === 'contenteditable') return null;
  const el = field.el as HTMLInputElement | HTMLTextAreaElement;
  const start = el.selectionStart;
  const end = el.selectionEnd;
  if (start === null || end === null || end <= start) return null;
  return { start, end };
}

/** Hotkey body (UX §6): selection → (caret-word, Phase 3) → whole-field fallback. */
export function handleConvertSelection(): void {
  const field = activeField;
  if (field === null) {
    log.debug('convert: no active field');
    return;
  }
  const whole = extractText(field);
  const sel = selectionRange(field);
  const source = sel === null ? whole : whole.slice(sel.start, sel.end);
  const offset = sel === null ? 0 : sel.start;
  if (source.length < 2) {
    log.debug('convert: target too short');
    return;
  }

  const outcome = convertLayout(source, 'qwerty', LAYOUT_DEFAULT, { validation });
  if (outcome === null) {
    log.debug('convert: nothing to fix');
    return;
  }

  // Apply last→first so earlier [start,end) anchors stay valid after edits.
  let applied = 0;
  for (const run of [...outcome.runs].reverse()) {
    const req = {
      start: offset + run.start,
      end: offset + run.end,
      original: run.original,
      suggestion: run.converted,
    };
    const result =
      field.kind === 'contenteditable'
        ? replaceInContentEditable(field.el, req)
        : replaceInControl(field.el as HTMLInputElement | HTMLTextAreaElement, req);
    if (result.ok) applied += 1;
    else log.debug('convert run skipped'); // static reason only
  }
  log.debug('convert applied runs', applied);
}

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
    activeField = {
      el: target as HTMLInputElement | HTMLTextAreaElement | HTMLElement,
      kind,
    };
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
    if (activeField !== null && target === activeField.el) activeField = null;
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
  // Hotkey relay target (2_ARCHITECTURE.md §4.2): SW → this frame.
  chrome.runtime.onMessage.addListener((raw) => {
    if (isMsg(raw) && raw.type === 'COMMAND_CONVERT_SELECTION') handleConvertSelection();
    return false;
  });
  log.debug('content script ready');
}

try {
  init();
} catch {
  disabled = true;
  log.error('disabled on this page'); // static string only; never retry (ARCH §8)
}
