import { describe, expect, it } from 'vitest';
import { quickPathIssues } from '../../src/engine/layout/converter.ts';
import { createFixtureValidation } from '../../src/engine/layout/validation.ts';
import { isImeComposing } from '../../src/content/field-monitor.ts';
import { SuggestionStore } from '../../src/content/suggestion-store.ts';
import type { Issue } from '../../src/shared/types.ts';

const v = createFixtureValidation(
  ['สวัสดี', 'ครับ', 'แก้ว', 'กา', 'รายงาน', 'ส่ง', 'ภาษา', 'ไทย'],
  ['hello', 'world', 'ok'],
);
const ctx = { validation: v };
const el = (i: number): HTMLElement => ({ marker: i }) as unknown as HTMLElement;

describe('quickPathIssues (DATA §4.3 quick path, task 2.9)', () => {
  it('stages a layout Issue for a ≥3-char convertible run', () => {
    const issues = quickPathIssues('ok cdh; สวัสดี', 'kedmanee', ctx);
    expect(issues).toHaveLength(1);
    const i = issues[0] as Issue;
    expect(i.type).toBe('layout');
    expect(i.range).toEqual({ start: 3, end: 7 });
    expect(i.original).toBe('cdh;');
    expect(i.primary.text).toBe('แก้ว');
    expect(i.confidence).toBe(1);
    expect(i.id.startsWith('layout:3:7:')).toBe(true);
  });

  it('filters runs shorter than 3 produced chars (quick-path threshold)', () => {
    // 'dk' → กา (score 1) but only 2 chars — hotkey can fix it, quick path must not
    expect(quickPathIssues('x dk y', 'kedmanee', ctx)).toEqual([]);
  });

  it('stages a 3-char partial run (dkd → กาก, score 2/3 ≥ 0.6, high=false)', () => {
    const issues = quickPathIssues('dkd', 'kedmanee', ctx);
    expect(issues).toHaveLength(1);
    expect(issues[0]?.primary.text).toBe('กาก');
    expect(issues[0]?.confidence).toBeCloseTo(2 / 3, 10);
  });

  it('returns [] for clean or non-qualifying text', () => {
    expect(quickPathIssues('สวัสดีครับ รายงานส่ง', 'kedmanee', ctx)).toEqual([]);
    expect(quickPathIssues('123 456', 'kedmanee', ctx)).toEqual([]);
    expect(quickPathItems('hello world', 'kedmanee', ctx)).toEqual([]); // mixed-language guard
  });

  // helper to keep the mixed-language assertion above honest about types
  function quickPathItems(...args: Parameters<typeof quickPathIssues>): Issue[] {
    return quickPathIssues(...args);
  }
});

describe('isImeComposing (UX §2 guard predicate)', () => {
  it('guards only real composition input', () => {
    expect(isImeComposing({ isComposing: true })).toBe(true);
    expect(isImeComposing({ isComposing: false })).toBe(false);
    expect(isImeComposing({})).toBe(false);
  });
});

describe('SuggestionStore (per-field staging)', () => {
  const issue: Issue = {
    id: 'layout:3:7:cdh;',
    type: 'layout',
    range: { start: 3, end: 7 },
    original: 'cdh;',
    primary: { text: 'แก้ว' },
    alternates: [],
    confidence: 1,
  };

  it('set/get/clear per field element', () => {
    const store = new SuggestionStore();
    const a = el(1);
    const b = el(2);
    store.setIssues(a, [issue]);
    expect(store.getIssues(a)).toEqual([issue]);
    expect(store.getIssues(b)).toEqual([]); // untouched field
    store.clear(a);
    expect(store.getIssues(a)).toEqual([]);
  });

  it('unknown fields read as empty arrays', () => {
    const store = new SuggestionStore();
    expect(store.getIssues(el(9))).toEqual([]);
    store.clear(el(9)); // no-op, must not throw
  });
});
