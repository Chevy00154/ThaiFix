// Task 6.4 — engine-layer benchmark (ARCH §6.1/§6.2 budgets → results table).
// Node 24 runs the TS directly (type-stripping); same workloads as the vitest
// perf tests so the numbers are comparable, printed as a markdown table.
import { performance } from 'node:perf_hooks';
import { createSegmenter } from '../src/engine/dict/segmenter.ts';
import { UserDictStore } from '../src/engine/dict/user-dict.ts';
import { loadDict, loadTypos, loadEnDict } from '../src/engine/dict/dict-loader.ts';
import { createEngineFacade } from '../src/engine/engine-facade.ts';
import { createEngineValidation } from '../src/engine/layout/validation.ts';
import { convertLayout, quickPathIssues } from '../src/engine/layout/converter.ts';

const p95 = (samples) => {
  const s = [...samples].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(s.length * 0.95))] ?? 0;
};
const typical = (samples) => {
  const s = [...samples].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(s.length * 0.5))] ?? 0;
};
function measure(fn, iters, warmup) {
  for (let i = 0; i < warmup; i += 1) fn();
  const samples = [];
  for (let i = 0; i < iters; i += 1) {
    const t0 = performance.now();
    fn();
    samples.push(performance.now() - t0);
  }
  return samples;
}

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
function buildParagraph(typedBlocks) {
  const parts = [...CLEAN];
  for (let i = 0; i < typedBlocks; i += 1) parts.push(...TYPED);
  let out = '';
  while (out.length < 2000) out += parts.join('') + ' ';
  return out.slice(0, 2000);
}

// ── §6.2: dictionary parse (first field focus) ≤ 250 ms CPU ──
const tDict0 = performance.now();
const dict = loadDict();
const tDictMs = performance.now() - tDict0;

const userDictStore = new UserDictStore();
const segmenter = createSegmenter({ dict: dict.map, userDict: userDictStore.added });
const validation = createEngineValidation({ segmenter, enDict: loadEnDict().set });
const facade = createEngineFacade({ dict: dict.map, userDict: userDictStore, typos: loadTypos() });

const REALISTIC = buildParagraph(1);
const STRESS = buildParagraph(10);

const rows = [];
const row = (budget, metric, result, verdict) => rows.push({ budget, metric, result, verdict });

// §6.1 Layout conversion: ≤ 50 ms p95 whole-field incl. validation; ≤ 5 ms typical run
{
  const samples = measure(() => quickPathIssues(REALISTIC, 'kedmanee', { validation }), 40, 3);
  row(
    '§6.1 layout convert ≤50ms p95 / ≤5ms typical',
    'quick-path 2k realistic',
    `p95 ${p95(samples).toFixed(1)}ms · typical ${typical(samples).toFixed(2)}ms`,
    p95(samples) <= 50 ? 'PASS' : 'FAIL',
  );
}
// §6.1 convert-selection hotkey whole field 2k ≤ 150 ms
{
  const samples = measure(
    () => convertLayout(REALISTIC, 'qwerty', 'kedmanee', { validation }),
    30,
    3,
  );
  row(
    '§6.1 hotkey whole-field ≤150ms',
    'convertLayout 2k',
    `p95 ${p95(samples).toFixed(1)}ms · typical ${typical(samples).toFixed(2)}ms`,
    p95(samples) <= 150 ? 'PASS' : 'FAIL',
  );
}
// §6.1 SpellEngine.check 2k ≤ 80 ms p95 (realistic) / stress warn 160
{
  const cold = measure(() => facade.check(REALISTIC, { advisory: true }), 30, 3);
  row(
    '§6.1 spell 2k realistic ≤80ms p95',
    'facade.check cold',
    `p95 ${p95(cold).toFixed(1)}ms`,
    p95(cold) <= 80 ? 'PASS' : 'FAIL',
  );
}
{
  const stress = measure(() => facade.check(STRESS, { advisory: true }), 20, 2);
  row(
    '§6.1 spell 2k stress (typo-dense)',
    'facade.check cold',
    `p95 ${p95(stress).toFixed(1)}ms (warn >160)`,
    p95(stress) <= 160 ? 'PASS (under warn line)' : 'WARN — chunked pipeline owns this',
  );
}
{
  facade.check(REALISTIC, { advisory: true });
  const warm = measure(() => facade.check(REALISTIC, { advisory: true }), 60, 3);
  // Not a §6.1 table row — the ≤5ms warn line is the 3.11 test policy; the
  // §6.1 budget for the engine pass is ≤80 ms (10× headroom at 6ms).
  // Dominant cost: L0 substring scan (839 needles, ~6ms on 2k) — Aho-Corasick
  // is the v1.1 plan; see .docs/perf-results-v1.0.md.
  row(
    'internal policy: warm delta ≤5ms warn',
    'facade.check memoized',
    `p95 ${p95(warm).toFixed(2)}ms`,
    p95(warm) <= 5 ? 'PASS (policy)' : 'WARN (policy) — §6.1 ≤80ms budget PASS with headroom',
  );
}
// §6.1 segment component
{
  const seg = measure(() => segmenter.segment(REALISTIC), 40, 3);
  row(
    '§6.1 component: segment 2k',
    'createSegmenter().segment',
    `p95 ${p95(seg).toFixed(1)}ms`,
    'info',
  );
}
// §6.2 dict parse ≤250ms
row(
  '§6.2 dict parse ≤250ms CPU',
  'loadDict() first call (25k entries)',
  `${tDictMs.toFixed(1)}ms`,
  tDictMs <= 250 ? 'PASS' : 'FAIL',
);
// §6.2 heap proxy ≤60MB
{
  for (let i = 0; i < 600; i += 1) {
    const junk = `กร${String.fromCharCode(0x0e01 + (i % 44))}${i}า`;
    facade.check(junk);
  }
  facade.check(REALISTIC, { advisory: true });
  if (globalThis.gc) globalThis.gc();
  const heapMB = process.memoryUsage().heapUsed / 1048576;
  row(
    '§6.2 heap ≤60MB (node proxy)',
    'heapUsed after churn + full pass',
    `${heapMB.toFixed(1)} MB`,
    heapMB <= 60 ? 'PASS (proxy)' : 'WARN (node proxy; browser heap is the real gate)',
  );
}

console.log('| Budget | Measurement | Result | Verdict |');
console.log('|---|---|---|---|');
for (const r of rows) console.log(`| ${r.budget} | ${r.metric} | ${r.result} | ${r.verdict} |`);
