/**
 * ThaiFix content script — entry point (2_ARCHITECTURE.md §3, §8 fail-soft).
 *
 * Task 2.9: field lifecycle delegated to field-monitor (focus, IME guard,
 * throttled input); layout quick-path stages Issues into the SuggestionStore
 * (no UI yet — counts via debug log only). Task 2.8's `COMMAND_CONVERT_
 * SELECTION` hotkey path is unchanged. Phase 4 adds the overlay consumer.
 *
 * Logging rule: static enum strings + counts only — never field values or
 * anything derived from user content (Rule 3; the log sink can't accept it).
 */
import { log } from '../shared/log.ts';
import { isMsg } from '../shared/messages.ts';
import { convertLayout, quickPathIssues } from '../engine/layout/converter.ts';
import { createFixtureValidation } from '../engine/layout/validation.ts';
import { startFieldMonitoring, type MonitoredField } from './field-monitor.ts';
import { suggestionStore } from './suggestion-store.ts';
import { replaceInContentEditable, replaceInControl } from './replacement.ts';

/** True while the page is considered hostile/failed — all work is skipped. */
let disabled = false;

type ActiveField = {
  el: MonitoredField;
  kind: 'input' | 'textarea' | 'contenteditable';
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

/** Quick-path body (DATA §4.3): stage layout issues for the focused field. */
function onFieldInput(field: ActiveField): void {
  const text = extractText(field);
  const issues = quickPathIssues(text, LAYOUT_DEFAULT, { validation });
  suggestionStore.setIssues(field.el, issues);
  log.debug('quick-path staged issues', issues.length);
}

function init(): void {
  // Delegated lifecycle via field-monitor (3_UX_FLOW.md §2): focus tracking,
  // IME guard, throttled quick-path trigger — one listener set per frame.
  startFieldMonitoring({
    onFieldFocused: (f) => {
      activeField = { el: f.el, kind: f.kind };
    },
    onFieldBlurred: (el) => {
      if (activeField !== null && activeField.el === el) activeField = null;
      suggestionStore.clear(el); // PRD G3: per-field state dies on blur
    },
    onInput: (f) => {
      if (disabled) return;
      if (activeField !== null && activeField.el === f.el) onFieldInput(activeField);
      else onFieldInput({ el: f.el, kind: f.kind });
    },
  });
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
