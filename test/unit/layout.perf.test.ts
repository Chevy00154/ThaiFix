import { describe, expect, it } from 'vitest';
import { convertLayout, quickPathIssues } from '../../src/engine/layout/converter.ts';
import { createFixtureValidation } from '../../src/engine/layout/validation.ts';

/**
 * Perf budget tests — task 2.10, budgets: 2_ARCHITECTURE.md §6.1.
 *
 * Policy (§6.4): unit-level perf tests SOFT-WARN at the budget line (CI
 * machines vary) and HARD-FAIL at a regression ceiling (2× budget; 5× for
 * the µs-scale single-run op) so gross regressions still gate CI. The p95
 * hard-fail on the exact budget belongs to the integration suite (Phase 4+).
 * All workloads are deterministic (no Math.random) for reproducible p95s.
 */

const v = createFixtureValidation(
  ['สวัสดี', 'ครับ', 'แก้ว', 'น้ำ', 'ปลา', 'ภาษา', 'ไทย', 'รายงาน', 'ส่ง', 'มี', 'ใหม่'],
  ['hello', 'world', 'report', 'deadline'],
);
const ctx = { validation: v };

function p95(samples: number[]): number {
  const s = [...samples].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(s.length * 0.95))] ?? 0;
}

function median(samples: number[]): number {
  const s = [...samples].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)] ?? 0;
}

/** Deterministic mixed Thai/ASCII field ≥ 2,000 chars (flagship + guard + noise). */
function buildField2000(): string {
  const block =
    'l;ylfu ' + // convertible run (สวัสดี)
    'สวัสดีครับ ' + // real Thai
    'hello world ' + // English words (mixed-language guard)
    '4hk;wmp ' + // shift-produced chars (ภาวไทย class)
    '12345 ' + // digit-only run (never converts)
    'cdh; ' + // convertible run (แก้ว)
    'report deadline '; // longer English
  let out = '';
  while (out.length < 2000) out += block;
  return out.slice(0, 2000);
}

function measure(fn: () => void, iters: number, warmup: number): number[] {
  for (let i = 0; i < warmup; i += 1) fn();
  const samples: number[] = [];
  for (let i = 0; i < iters; i += 1) {
    const t0 = performance.now();
    fn();
    samples.push(performance.now() - t0);
  }
  return samples;
}

const warn = (msg: string): void => {
  // eslint-disable-next-line no-console -- perf soft-warn channel (§6.4)
  console.warn(msg);
};

describe('perf budgets (ARCH §6.1) — warn at budget, fail at regression ceiling', () => {
  it(
    'single-run convert: p95 ≤ 50 ms budget / ≤ 250 ms ceiling; typical ≤ 5 ms',
    { timeout: 30_000 },
    () => {
      const samples = measure(() => convertLayout('l;ylfu', 'qwerty', 'kedmanee', ctx), 500, 50);
      const p = p95(samples);
      const med = median(samples);
      if (p > 50)
        warn(`tfx-perf: single-run convert p95 ${p.toFixed(3)} ms > 50 ms budget (soft-warn)`);
      if (med > 5)
        warn(`tfx-perf: single-run convert typical ${med.toFixed(3)} ms > 5 ms (soft-warn)`);
      expect(p).toBeLessThan(250); // hard regression ceiling
    },
  );

  it(
    '2,000-char whole-field hotkey convert: p95 ≤ 150 ms budget / ≤ 300 ms ceiling',
    { timeout: 60_000 },
    () => {
      const text = buildField2000();
      expect(text.length).toBe(2000);
      const samples = measure(() => convertLayout(text, 'qwerty', 'kedmanee', ctx), 50, 5);
      const p = p95(samples);
      if (p > 150)
        warn(`tfx-perf: 2k-field convert p95 ${p.toFixed(2)} ms > 150 ms budget (soft-warn)`);
      expect(p).toBeLessThan(300); // hard regression ceiling
    },
  );

  it(
    '2,000-char quick-path stage (pre-debounce): p95 ≤ 150 ms budget / ≤ 300 ms ceiling',
    { timeout: 60_000 },
    () => {
      const text = buildField2000();
      const samples = measure(() => quickPathIssues(text, 'kedmanee', ctx), 50, 5);
      const p = p95(samples);
      if (p > 150)
        warn(`tfx-perf: 2k quick-path p95 ${p.toFixed(2)} ms > 150 ms budget (soft-warn)`);
      expect(p).toBeLessThan(300); // hard regression ceiling
    },
  );
});
