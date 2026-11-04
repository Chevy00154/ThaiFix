/**
 * Replacement Contract — task 2.7 (.docs/6_TASKS.md), spec: 3_UX_FLOW.md §7.
 *
 * This is the ONLY module that writes field values (2_ARCHITECTURE.md §4.3).
 * Text handled here is transient in-memory state; nothing is logged, stored,
 * or transmitted (PRD G3, Rule 3 — the log sink cannot accept it anyway).
 *
 * Undo behavior:
 *   • contenteditable path uses document.execCommand('insertText') → the
 *     browser's native undo stack records it (Ctrl+Z restores).
 *   • control path uses the native value setter + a genuine InputEvent so
 *     frameworks (React/Vue controlled inputs) re-render correctly; native
 *     Ctrl+Z for script-set control values is browser-verified in the
 *     Phase 4 integration suite and task 6.3 QA matrix.
 *   • In-module guarantee for both paths: extract → validate → modify →
 *     re-extract; on any mismatch the control path rolls back to the exact
 *     original value and aborts (UX §7 fallback).
 *
 * Ranges are code-unit offsets (consistent with Issue.range, shared/types.ts).
 * Callers own post-fix concerns: caret restore for contenteditable is native
 * (execCommand leaves the caret at the insertion end); stats and toasts are
 * card-layer concerns (task 4.7).
 */

export interface ReplaceRequest {
  /** Half-open [start, end) code-unit range to replace. */
  start: number;
  end: number;
  /** Expected text at [start, end) — the validation anchor. */
  original: string;
  suggestion: string;
}

export type ReplaceFailureReason = 'range-mismatch' | 'insert-failed';

export type ReplacePlan =
  { ok: true; nextText: string; caret: number } | { ok: false; reason: 'range-mismatch' };

/** Pure validation + math: is [start,end) still `original`, and what results? */
export function computeReplacement(currentText: string, req: ReplaceRequest): ReplacePlan {
  const current = currentText.slice(req.start, req.end);
  if (current !== req.original) return { ok: false, reason: 'range-mismatch' };
  const nextText = currentText.slice(0, req.start) + req.suggestion + currentText.slice(req.end);
  return { ok: true, nextText, caret: req.start + req.suggestion.length };
}

/** Abstract text-node slot — lets offset mapping run without a real DOM. */
export interface TextSlot {
  text: string;
}

export interface OffsetPosition<T> {
  node: T;
  offset: number;
}

/**
 * Map a code-unit offset onto (node, node-local offset) across concatenated
 * node texts. Boundary offsets attach to the END of the earlier node; an
 * offset at total length lands on the last node's end; out-of-range → null.
 */
export function offsetToPosition<T extends TextSlot>(
  nodes: readonly T[],
  offset: number,
): OffsetPosition<T> | null {
  if (nodes.length === 0) return null;
  let acc = 0;
  for (const node of nodes) {
    const len = node.text.length;
    if (offset <= acc + len) return { node, offset: offset - acc };
    acc += len;
  }
  const last = nodes[nodes.length - 1];
  if (last === undefined || offset !== acc) return null; // out-of-range → null
  return { node: last, offset: last.text.length };
}

/** Concatenated text of an element's text-node descendants (contenteditable view). */
export function textContentOf(el: Element): string {
  return el.textContent ?? '';
}

export type ReplaceResult =
  { ok: true; caret: number } | { ok: false; reason: ReplaceFailureReason };

/** DOM effects for the control path — injectable for contract tests. */
export interface ControlDeps {
  /** Write the field value (must be the native prototype setter in production). */
  setValue(value: string): void;
  /** Dispatch the framework-visible input event. */
  dispatchInput(data: string | undefined): void;
  /** Restore the caret. */
  setSelection(caret: number): void;
  /** Re-read the field value (round-trip check). */
  getValue(): string;
}

/**
 * Control-path replacement with injected effects — the testable contract core.
 * Sequence per UX §7: validate → write → re-read → (rollback | dispatch+caret).
 */
export function replaceInControlWith(deps: ControlDeps, req: ReplaceRequest): ReplaceResult {
  const before = deps.getValue();
  const plan = computeReplacement(before, req);
  if (!plan.ok) return plan;

  deps.setValue(plan.nextText);
  if (deps.getValue() !== plan.nextText) {
    // Round-trip failure (site re-rendered under us) → restore original, abort.
    deps.setValue(before);
    deps.dispatchInput(undefined);
    return { ok: false, reason: 'insert-failed' };
  }
  deps.dispatchInput(req.suggestion);
  deps.setSelection(plan.caret);
  return { ok: true, caret: plan.caret };
}

type ControlField = HTMLInputElement | HTMLTextAreaElement;

/** Native prototype setter — bypasses framework value interception (UX §7 path A). */
function nativeSetterFor(el: ControlField): ((value: string) => void) | null {
  const proto =
    typeof HTMLTextAreaElement !== 'undefined' && el instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : typeof HTMLInputElement !== 'undefined' && el instanceof HTMLInputElement
        ? HTMLInputElement.prototype
        : null;
  if (proto === null) return null;
  return Object.getOwnPropertyDescriptor(proto, 'value')?.set ?? null;
}

/** Production control path (thin: resolves real DOM effects, delegates to the core). */
export function replaceInControl(el: ControlField, req: ReplaceRequest): ReplaceResult {
  const setter = nativeSetterFor(el);
  if (setter === null) return { ok: false, reason: 'insert-failed' };
  return replaceInControlWith(
    {
      setValue: (v) => setter.call(el, v),
      dispatchInput: (data) => {
        el.dispatchEvent(new InputEvent('input', { bubbles: true, data, inputType: 'insertText' }));
      },
      setSelection: (caret) => el.setSelectionRange(caret, caret),
      getValue: () => el.value,
    },
    req,
  );
}

/** Production contenteditable path (UX §7 path B — natively undoable). */
export function replaceInContentEditable(el: HTMLElement, req: ReplaceRequest): ReplaceResult {
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  for (let n = walker.nextNode(); n !== null; n = walker.nextNode()) nodes.push(n as Text);

  const slots = nodes.map((n) => ({ text: n.data }));
  const text = slots.map((s) => s.text).join('');
  const plan = computeReplacement(text, req);
  if (!plan.ok) return plan;

  const startPos = offsetToPosition(slots, req.start);
  const endPos = offsetToPosition(slots, req.end);
  const sel = window.getSelection();
  if (startPos === null || endPos === null || sel === null) {
    return { ok: false, reason: 'range-mismatch' };
  }
  const startNode = nodes[slots.indexOf(startPos.node)];
  const endNode = nodes[slots.indexOf(endPos.node)];
  if (startNode === undefined || endNode === undefined) {
    return { ok: false, reason: 'range-mismatch' };
  }

  const range = document.createRange();
  range.setStart(startNode, startPos.offset);
  range.setEnd(endNode, endPos.offset);
  sel.removeAllRanges();
  sel.addRange(range);

  const inserted = document.execCommand('insertText', false, req.suggestion);
  if (!inserted || textContentOf(el) !== plan.nextText) {
    return { ok: false, reason: 'insert-failed' };
  }
  return { ok: true, caret: plan.caret };
}
