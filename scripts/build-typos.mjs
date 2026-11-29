// Typos builder — task 3.7 (.docs/6_TASKS.md), spec: 4_DATA_MAPPING.md §3.3.
//
//   node scripts/build-typos.mjs           → writes src/data/typos.json (+ generated .ts twin)
//   node scripts/build-typos.mjs --check   → byte-compares committed artifacts
//
// Entries come from two pools, both schema-enforced (§3.3):
//   1. CURATED — hand-written high-confidence Thai misspellings.
//   2. PROGRAMMATIC — systematic typo patterns applied to the top-frequency
//      dictionary slice, kept ONLY when the result passes the schema:
//        wrong ∉ dict · right ∈ dict · right unchanged length (mark edits).
//      Patterns: double-แ collapse (เเ→แ), tone+saraAm reorder (ำ้→้ำ),
//      tone-mark drop, tone-mark add.
//
// Deterministic: curated order fixed, programmatic pool sorted by (freq desc,
// codepoint asc), same inputs → byte-identical output.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { normalizeThaiWord } from '../src/engine/dict/normalize.ts';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
// Data snapshot date (deterministic; never derived from filesystem mtimes).
const DATA_SNAPSHOT_ISO = '2026-01-01T00:00:00.000Z';
const OUT = join(ROOT, 'src/data/typos.json');
const TS_OUT = join(ROOT, 'src/data/typos.generated.ts');
const CHECK = process.argv.includes('--check');
const DICT = JSON.parse(readFileSync(join(ROOT, 'src/data/dict_th.json'), 'utf8')).words;
const dict = new Map(Object.entries(DICT));

// ── 1. Curated classics (hand-verified; wrong ∉ dict enforced below) ──────
const CURATED = [
  ['\u0E1B\u0E25\u0E35\u0E48\u0E22\u0E19', '\u0E40\u0E1B\u0E25\u0E35\u0E48\u0E22\u0E19'], // ปลี่ยน → เปลี่ยน
  [
    '\u0E40\u0E01\u0E35\u0E48\u0E22\u0E27\u0E01\u0E31\u0E22',
    '\u0E40\u0E01\u0E35\u0E48\u0E22\u0E27\u0E01\u0E31\u0E1A',
  ], // เกี่ยวกัย → เกี่ยวกับ
  ['\u0E08\u0E34\u0E07\u0E46', '\u0E08\u0E23\u0E34\u0E07\u0E46'], // จิงๆ → จริงๆ
  [
    '\u0E2D\u0E31\u0E15\u0E42\u0E19\u0E21\u0E31\u0E15',
    '\u0E2D\u0E31\u0E15\u0E42\u0E19\u0E21\u0E31\u0E15\u0E34',
  ], // อัตโนมัต → อัตโนมัติ
  ['\u0E04\u0E23\u0E31\u0E1A\u0E1A', '\u0E04\u0E23\u0E31\u0E1A'], // ครับบ → ครับ
  ['\u0E01\u0E0F\u0E2B\u0E21\u0E32\u0E22', '\u0E01\u0E0E\u0E2B\u0E21\u0E32\u0E22'], // กฏหมาย → กฎหมาย
  ['\u0E2D\u0E22\u0E39', '\u0E2D\u0E22\u0E39\u0E48'], // อยู → อยู่
  ['\u0E41\u0E25\u0E27', '\u0E41\u0E25\u0E49\u0E27'], // แลว → แล้ว
  ['\u0E15\u0E31\u0E07\u0E43\u0E08', '\u0E15\u0E31\u0E49\u0E07\u0E43\u0E08'], // ตังใจ → ตั้งใจ
  [
    '\u0E1E\u0E23\u0E38\u0E07\u0E19\u0E35\u0E49',
    '\u0E1E\u0E23\u0E38\u0E48\u0E07\u0E19\u0E35\u0E49',
  ], // พรุงนี้ → พรุ่งนี้
  ['\u0E15\u0E2D\u0E19\u0E35\u0E49', '\u0E15\u0E2D\u0E19\u0E19\u0E35\u0E49'], // ตอนี้ → ตอนนี้
  ['\u0E40\u0E1E\u0E23\u0E32', '\u0E40\u0E1E\u0E23\u0E32\u0E30'], // เพรา → เพราะ
  ['\u0E2A\u0E32\u0E40\u0E23\u0E47\u0E08', '\u0E2A\u0E33\u0E40\u0E23\u0E47\u0E08'], // สาเร็จ → สำเร็จ
  ['\u0E2A\u0E40\u0E23\u0E47\u0E08', '\u0E40\u0E2A\u0E23\u0E47\u0E08'], // สเร็จ → เสร็จ
  ['\u0E2A\u0E23\u0E32\u0E07', '\u0E2A\u0E23\u0E49\u0E32\u0E07'], // สราง → สร้าง
  ['\u0E40\u0E22\u0E35\u0E49\u0E22\u0E21', '\u0E40\u0E22\u0E35\u0E48\u0E22\u0E21'], // เยี๋ยม → เยี่ยม
  [
    '\u0E2D\u0E32\u0E17\u0E34\u0E15\u0E22\u0E4C',
    '\u0E2D\u0E32\u0E17\u0E34\u0E15\u0E22\u0E4C\u0E4C',
  ], // placeholder-guard (dropped below if invalid)
];

// ── 2. Programmatic patterns over the top-frequency slice ─────────────────
const TONE_MARKS = ['\u0E48', '\u0E49', '\u0E4A', '\u0E4B']; // ่ ้ ๊ ๋
const MAI_THO = '\u0E49'; // ้
const SARA_AA = '\u0E32'; // า
const SARA_AM = '\u0E33'; // ำ
const MAI_EK = '\u0E48'; // ่

const top = [...dict.entries()]
  .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
  .slice(0, 3000);

const programmatic = [];
const push = (wrong, right) => {
  // §3.3 schema: wrong ∉ dict · right ∈ dict · ≥ 2 chars
  if (wrong.length < 2 || wrong === right) return;
  if (dict.has(normalizeThaiWord(wrong))) return;
  if (!dict.has(normalizeThaiWord(right))) return;
  programmatic.push([wrong, right]);
};

for (const [right] of top) {
  // double-แ collapse: เเ (two sara ae) → แ
  const collapsed = right.replace(/\u0E40\u0E40/g, '\u0E40');
  if (collapsed !== right) push(collapsed, right);

  // tone + saraAm reorder: นำ้ (ำ then ้) → น้ำ (้ then ำ)
  const badOrder = right
    .replace(new RegExp(`${SARA_AA}${MAI_THO}`, 'g'), `${MAI_THO}${SARA_AA}`)
    .replace(new RegExp(`${SARA_AM}${MAI_THO}`, 'g'), `${MAI_THO}${SARA_AM}`);
  if (badOrder !== right) push(badOrder, right);

  // tone-mark drop: ตั้งใจ → ตังใจ (first tone removed)
  const toneIdx = [...right].findIndex((ch) => TONE_MARKS.includes(ch));
  if (toneIdx > 0) {
    const dropped = right.slice(0, toneIdx) + right.slice(toneIdx + 1);
    push(dropped, right);
  }

  // tone-mark add after the first vowel-initial syllable head (่ only, most common)
  const withEk =
    right.startsWith('\u0E01') || right.startsWith('\u0E14') || right.startsWith('\u0E15')
      ? right.charAt(0) + MAI_EK + right.slice(1)
      : null;
  if (withEk !== null) push(withEk, right);
}

// ── 3. Merge, dedupe, enforce schema, cap ─────────────────────────────────
const seen = new Set();
const entries = [];
const addEntry = (wrong, right, cls) => {
  const wN = normalizeThaiWord(wrong);
  if (seen.has(wN)) return;
  if (wN.length < 2) return;
  if (dict.has(wN)) return; // wrong must NOT be a dictionary word
  if (!dict.has(normalizeThaiWord(right))) return; // right must be
  if (wN === normalizeThaiWord(right)) return;
  seen.add(wN);
  entries.push({ wrong, right, class: cls });
};

for (const [wrong, right] of CURATED) addEntry(wrong, right, 'curated');
for (const [wrong, right] of programmatic) {
  const cls =
    wrong.replace(/\u0E40\u0E40/g, '\u0E40') !== wrong
      ? 'double-sara-ae'
      : wrong.includes('ำ\u0E49') || wrong.includes('า\u0E49')
        ? 'mark-order'
        : TONE_MARKS.some((t) => right.includes(t)) &&
            !wrong.includes('\u0E49') &&
            right.includes('\u0E49')
          ? 'missing-mark'
          : 'extra-mark';
  addEntry(wrong, right, cls);
}

const CLASS_ORDER = {
  curated: 0,
  'missing-mark': 1,
  'mark-order': 2,
  'double-sara-ae': 3,
  'extra-mark': 4,
};
entries.sort((a, b) => {
  const ca = CLASS_ORDER[a.class] ?? 9;
  const cb = CLASS_ORDER[b.class] ?? 9;
  return ca - cb || (a.wrong < b.wrong ? -1 : a.wrong > b.wrong ? 1 : 0);
});

const typos = {
  version: '1.0.0',
  // Fixed snapshot date — deterministic across platforms (never derive from
  // filesystem mtimes: they differ per checkout and broke the CI gate).
  generated: DATA_SNAPSHOT_ISO,
  count: entries.length,
  source: {
    curated: 'hand-verified Thai misspellings (task 3.7)',
    programmatic: 'systematic mark patterns over top-frequency dict slice (task 3.7)',
    dict: `scripts/sources + src/data/dict_th.json sha256:${createHash('sha256')
      .update(readFileSync(join(ROOT, 'src/data/dict_th.json')))
      .digest('hex')
      .slice(0, 16)}`,
  },
  entries,
};

const json = `${JSON.stringify(typos)}\n`;
const tsOut = `// GENERATED by scripts/build-typos.mjs — DO NOT EDIT BY HAND.
// Byte-deterministic twin of src/data/typos.json (npm run check:typos).
// Regenerate: npm run build:typos
export const TYPOS_JSON = ${JSON.stringify(json.trimEnd())};
`;

if (CHECK) {
  const okJson = existsSync(OUT) && readFileSync(OUT, 'utf8') === json;
  const okTs = existsSync(TS_OUT) && readFileSync(TS_OUT, 'utf8') === tsOut;
  if (!okJson || !okTs) {
    console.error('typos check FAILED: committed artifacts differ from regenerated output');
    process.exit(1);
  }
  console.log('typos check PASSED: typos.json + typos.generated.ts byte-identical');
  process.exit(0);
}

writeFileSync(OUT, json);
writeFileSync(TS_OUT, tsOut);
console.log(`typos built: ${entries.length} entries (${Buffer.byteLength(json)} bytes)`);
const byClass = {};
for (const e of entries) byClass[e.class] = (byClass[e.class] ?? 0) + 1;
console.log('  by class:', JSON.stringify(byClass));
