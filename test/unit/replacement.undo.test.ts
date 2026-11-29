import { describe, expect, it, vi } from 'vitest';
import {
  computeReplacement,
  offsetToPosition,
  replaceInControlWith,
  type ControlDeps,
  type TextSlot,
} from '../../src/content/replacement.ts';

/**
 * Task 2.7 — Replacement Contract tests (.docs/3_UX_FLOW.md §7).
 *
 * Node-level scope: the pure contract (validation, math, offset mapping) and
 * the control-path SEQUENCE via injected effects — including the rollback
 * that restores the exact original value when a site re-renders under us
 * (the in-module "undo" guarantee), plus the extension-managed Ctrl+Z
 * snapshot recording (6.2: Chromium keeps no native undo entry for
 * script-set control values). The execCommand contenteditable path and the
 * full Ctrl+Z restore are browser-verified in the 6.2 E2E matrix + 6.3 QA.
 */

const REQ = { start: 3, end: 7, original: 'cdh;', suggestion: 'แก้ว' };

describe('computeReplacement (pure contract)', () => {
  it('replaces and computes the post-fix caret', () => {
    const r = computeReplacement('ok cdh; สวัสดี', REQ);
    expect(r).toEqual({ ok: true, nextText: 'ok แก้ว สวัสดี', caret: 3 + 'แก้ว'.length });
  });

  it('aborts when the range no longer holds `original` (site mutated text)', () => {
    expect(computeReplacement('ok XXx; สวัสดี', REQ)).toEqual({
      ok: false,
      reason: 'range-mismatch',
    });
  });

  it('aborts when the field is shorter than the range', () => {
    expect(computeReplacement('ok', REQ)).toEqual({ ok: false, reason: 'range-mismatch' });
  });

  it('handles zero-length insertions and full-field replacement', () => {
    expect(computeReplacement('abc', { start: 1, end: 1, original: '', suggestion: 'x' })).toEqual({
      ok: true,
      nextText: 'axbc',
      caret: 2,
    });
    expect(
      computeReplacement('cdh;', { start: 0, end: 4, original: 'cdh;', suggestion: 'แก้ว' }),
    ).toEqual({ ok: true, nextText: 'แก้ว', caret: 'แก้ว'.length });
  });
});

describe('offsetToPosition (contenteditable prep)', () => {
  const nodes: TextSlot[] = [{ text: 'สวัส' }, { text: 'ดี' }, { text: 'ครับ' }];

  it('maps mid-node offsets', () => {
    expect(offsetToPosition(nodes, 2)).toEqual({ node: nodes[0], offset: 2 });
  });

  it('attaches boundary offsets to the end of the earlier node', () => {
    expect(offsetToPosition(nodes, 4)).toEqual({ node: nodes[0], offset: 4 });
  });

  it('maps offsets in later nodes', () => {
    expect(offsetToPosition(nodes, 5)).toEqual({ node: nodes[1], offset: 1 });
  });

  it('lands total length on the last node end', () => {
    // สวัส(4) + ดี(2) + ครับ(4) = 10 total code units
    expect(offsetToPosition(nodes, 9)).toEqual({ node: nodes[2], offset: 3 });
    expect(offsetToPosition(nodes, 10)).toEqual({ node: nodes[2], offset: 4 });
  });

  it('out-of-range → null; empty node list → null', () => {
    expect(offsetToPosition(nodes, 11)).toBeNull();
    expect(offsetToPosition([], 0)).toBeNull();
  });
});

describe('replaceInControlWith (contract sequence)', () => {
  const makeDeps = (
    value: string,
  ): ControlDeps & { writes: string[]; events: (string | undefined)[] } => {
    const state = { value };
    const writes: string[] = [];
    const events: (string | undefined)[] = [];
    return {
      writes,
      events,
      getValue: () => state.value,
      setValue: (v) => {
        writes.push(v);
        state.value = v;
      },
      dispatchInput: (data) => events.push(data),
      setSelection: vi.fn(),
    };
  };

  it('writes nextText, dispatches the suggestion, restores the caret', () => {
    const deps = makeDeps('ok cdh; สวัสดี');
    const r = replaceInControlWith(deps, REQ);
    expect(r).toEqual({ ok: true, caret: 3 + 'แก้ว'.length });
    expect(deps.writes).toEqual(['ok แก้ว สวัสดี']);
    expect(deps.events).toEqual(['แก้ว']);
    expect(deps.setSelection).toHaveBeenCalledWith(3 + 'แก้ว'.length);
  });

  it('range-mismatch: the field is never written', () => {
    const deps = makeDeps('ok XXx; สวัสดี');
    const r = replaceInControlWith(deps, REQ);
    expect(r).toEqual({ ok: false, reason: 'range-mismatch' });
    expect(deps.writes).toEqual([]);
    expect(deps.events).toEqual([]);
  });

  it('round-trip failure (site re-render under us) → rollback restores the exact original', () => {
    const deps = makeDeps('ok cdh; สวัสดี');
    // Simulate hostile re-render: the value snaps back to site-controlled text
    // the moment we write, and never accepts our edit.
    deps.setValue = (v) => {
      deps.writes.push(v);
      deps.events.push(undefined); // side effect noise ignored
    }; // getValue stays 'ok cdh; สวัสดี' — write had no effect
    const r = replaceInControlWith(deps, REQ);
    expect(r).toEqual({ ok: false, reason: 'insert-failed' });
    // Two writes: our edit, then the rollback to the exact original value.
    expect(deps.writes).toEqual(['ok แก้ว สวัสดี', 'ok cdh; สวัสดี']);
  });

  describe('undo snapshot recording (task 6.2 — extension-managed Ctrl+Z)', () => {
    it('records (prevValue, prevCaret, fixedValue) after a successful write', () => {
      const deps = makeDeps('ok cdh; สวัสดี');
      const recorded: Array<[string, number, string]> = [];
      const r = replaceInControlWith(
        { ...deps, getSelection: () => 7, recordUndo: (p, c, f) => recorded.push([p, c, f]) },
        REQ,
      );
      expect(r.ok).toBe(true);
      expect(recorded).toEqual([['ok cdh; สวัสดี', 7, 'ok แก้ว สวัสดี']]);
    });

    it('no snapshot on range-mismatch (nothing was written)', () => {
      const recorded: Array<[string, number, string]> = [];
      const r = replaceInControlWith(
        { ...makeDeps('ok XXx; สวัสดี'), recordUndo: (p, c, f) => recorded.push([p, c, f]) },
        REQ,
      );
      expect(r.ok).toBe(false);
      expect(recorded).toEqual([]);
    });

    it('no snapshot on rollback failure (the fix never stuck)', () => {
      const recorded: Array<[string, number, string]> = [];
      const deps = makeDeps('ok cdh; สวัสดี');
      deps.setValue = (v) => {
        deps.writes.push(v);
      }; // getValue never changes → round-trip fails
      const r = replaceInControlWith(
        { ...deps, recordUndo: (p, c, f) => recorded.push([p, c, f]) },
        REQ,
      );
      expect(r).toEqual({ ok: false, reason: 'insert-failed' });
      expect(recorded).toEqual([]);
    });

    it('recordUndo is optional — omission changes nothing', () => {
      const deps = makeDeps('ok cdh; สวัสดี');
      expect(replaceInControlWith(deps, REQ)).toEqual({ ok: true, caret: 3 + 'แก้ว'.length });
      expect(deps.writes).toEqual(['ok แก้ว สวัสดี']);
    });
  });
});
