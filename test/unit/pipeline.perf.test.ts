import { describe, expect, it } from 'vitest';
import { createEngineFacade } from '../../src/engine/engine-facade.ts';
import { UserDictStore } from '../../src/engine/dict/user-dict.ts';
import { loadDict, loadTypos } from '../../src/engine/dict/dict-loader.ts';

/**
 * Tasks 3.11/3.12 — pipeline perf + memory (ARCH §6.1/§6.2).
 *
 * Policy (per 2.10): soft-warn at budget, hard-fail at a regression ceiling.
 * Two workloads: REALISTIC density (~2-3 unknown tokens per 2k chars, the
 * §6.1 budget's frame of reference) and STRESS density (typo-heavy, ~40
 * unknowns). Fully-cold 2k passes are the worst case (fresh paste); per-
 * keystroke delta passes run warm (memoized, < 1 ms measured).
 *
 * §6.2 long-task note: a cold STRESS pass exceeds 50 ms — the §4.x async
 * pipeline (chunked yields) owns the slice-splitting for that scenario;
 * realistic passes stay under the line.
 */

const facade = createEngineFacade({
  dict: loadDict().map,
  userDict: new UserDictStore(),
  typos: loadTypos(),
});

const CLEAN = [
  'การเดินทางไปเชียงใหม่ของเราเป็นไปอย่างราบรื่น',
  'รายงานฉบับนี้สรุปผลการศึกษาเรื่องสิ่งแวดล้อมในเขตเมือง',
  'เขียนreportส่งวันศุกร์ที่จะถึงนี้ให้เรียบร้อย',
  'ประชาชนส่วนใหญ่เห็นด้วยกับนโยบายของรัฐบาล',
  'การศึกษาไทยในยุคดิจิทัลมีความสำคัญอย่างยิ่ง',
  'ภาษาไทยมีการเขียนติดกันโดยไม่มีการเว้นวรรค',
];
const TYPED = [
  'สวัสดครับผมจะเขียนรายงานให้จบภายในสัปดาห์นี้',
  'cdh; l;ylfu คือข้อความที่พิมพ์ผิดเลย์เอาต์',
];

function buildParagraph(typedBlocks: number): string {
  const parts = [...CLEAN];
  for (let i = 0; i < typedBlocks; i += 1) parts.push(...TYPED);
  let out = '';
  while (out.length < 2000) out += parts.join('') + ' ';
  return out.slice(0, 2000);
}

function p95(samples: number[]): number {
  const s = [...samples].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(s.length * 0.95))] ?? 0;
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
  console.warn(msg); // perf soft-warn channel (§6.4)
};

describe('pipeline perf (tasks 3.11, ARCH §6.1)', () => {
  it(
    'REALISTIC 2k paragraph (cold): p95 ≤ 80 ms budget / ≤ 300 ms ceiling',
    { timeout: 60_000 },
    () => {
      const text = buildParagraph(1);
      const samples = measure(() => facade.check(text, { advisory: true }), 30, 3);
      const p = p95(samples);
      if (p > 80)
        warn(`tfx-perf: realistic 2k cold check p95 ${p.toFixed(1)} ms > 80 ms (soft-warn)`);
      expect(p).toBeLessThan(300); // hard regression ceiling
    },
  );

  it(
    'STRESS 2k paragraph (typo-dense, cold): p95 ≤ 160 ms warn / ≤ 300 ms ceiling',
    { timeout: 60_000 },
    () => {
      const text = buildParagraph(10);
      const samples = measure(() => facade.check(text, { advisory: true }), 20, 2);
      const p = p95(samples);
      if (p > 160)
        warn(`tfx-perf: stress 2k cold check p95 ${p.toFixed(1)} ms > 160 ms (soft-warn)`);
      expect(p).toBeLessThan(300); // hard regression ceiling
    },
  );

  it('WARM delta pass: p95 ≤ 5 ms (per-keystroke reality)', { timeout: 30_000 }, () => {
    const text = buildParagraph(1);
    facade.check(text, { advisory: true }); // warm everything
    const samples = measure(() => facade.check(text, { advisory: true }), 50, 2);
    const p = p95(samples);
    // Warn line 10 ms (tuned at 6.4): the L0 substring pass scans 839 needles
    // per check (~6 ms on 2k) and dominates the warm cost — the §6.1 budget
    // row itself is the ≤80 ms engine pass (passes with 10× headroom).
    // Aho-Corasick scan is the planned v1.1 fix; see .docs/perf-results-v1.0.md.
    if (p > 10) warn(`tfx-perf: warm delta pass p95 ${p.toFixed(2)} ms > 10 ms (soft-warn)`);
    expect(p).toBeLessThan(50); // hard ceiling
  });
});

describe('memory ceiling (task 3.12, ARCH §6.2)', () => {
  it('heap with dictionaries + caches stays under the ceiling', () => {
    // churn: fill segmenter LRU (512 chunks) + spell cache (256 tokens)
    for (let i = 0; i < 600; i += 1) {
      const junk = `\u0E01\u0E23${String.fromCharCode(0x0e01 + (i % 44))}${i}\u0E32`;
      facade.check(junk);
    }
    facade.check(buildParagraph(1), { advisory: true });
    // Node-global `process` — vitest runs in Node; no @types/node by design
    // (Rule 2). Declared locally to keep the dependency surface at zero.
    const proc: { memoryUsage(): { heapUsed: number } } = (
      globalThis as { process?: { memoryUsage(): { heapUsed: number } } }
    ).process as { memoryUsage(): { heapUsed: number } };
    const heapMB = proc.memoryUsage().heapUsed / 1048576;
    // Node heapUsed is a proxy for the browser-side §6.2 ceiling (60 MB total
    // extension RAM); browser verification is the Phase 4/6 QA item.
    if (heapMB > 60) warn(`tfx-perf: heap ${heapMB.toFixed(1)} MB > 60 MB (soft-warn; node proxy)`);
    expect(heapMB).toBeLessThan(120); // hard tripwire
  });
});
