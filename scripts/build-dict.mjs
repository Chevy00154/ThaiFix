// Dictionary builder — task 3.1 (.docs/6_TASKS.md), spec: 4_DATA_MAPPING.md §3.1, §3.5, §7.
//
//   node scripts/build-dict.mjs           → writes src/data/dict_th.json
//   node scripts/build-dict.mjs --check   → byte-compares with the committed file (CI gate)
//
// Sources (committed under scripts/sources/ for reproducible offline builds):
//   words_th.txt          — PyThaiNLP wordlist (~62k). Corpus repo self-describes
//                           corpora as CC0 (newer) / CC BY-SA 4.0 (older section);
//                           we apply the STRICTER reading (CC BY-SA 4.0) and credit
//                           PyThaiNLP in PRIVACY.md.
//   phupha-wordfreq.csv   — Phupha Thai word frequencies from Common Crawl (CC0),
//                           PyThaiNLP, Zenodo DOI 10.5281/zenodo.18490474.
//
// Merge policy (conservative): MEMBERSHIP = words_th (curated list). Phupha
// supplies frequencies only — Common Crawl noise (URLs, misspellings) never
// becomes a dictionary entry. Words without a Phupha count keep f = 1
// (uniform prior; candidate ranking then leans on edit-class weights).
//
// Determinism: same inputs → byte-identical output — on EVERY platform and
// checkout. Sorting is codepoint-only (never localeCompare); inputs split with
// /\r?\n/; `generated` is a FIXED snapshot date (bump with `version` on data
// refreshes) because filesystem mtimes differ per checkout and broke the CI
// determinism gate on Linux (cross-platform fix, post-v1.0). pos is omitted (no
// source provides it; runtime doesn't load it — DATA §3.1). f stores the RAW
// Common Crawl count (more information than a log-scaled int; scoring scales it
// in 3.6).
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { hasThaiChar, normalizeThaiWord } from '../src/engine/dict/normalize.ts';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SOURCES = {
  words_th: join(ROOT, 'scripts/sources/words_th.txt'),
  phupha: join(ROOT, 'scripts/sources/phupha-wordfreq.csv'),
};
const OUT = join(ROOT, 'src/data/dict_th.json');

const CHECK = process.argv.includes('--check');
// DATA §3.1 aspired to ~60k entries; §6.2's binding budget is dict ≤ 800 KB
// (total unpacked ≤ 2 MB). 60k minified = 1.86 MB → cap 25k, which the Phupha
// frequencies make a quality-first cut (top entries by real usage). Upgrade
// path: ADR-2's core/ext chunking (task 3.2) lets the cap rise again without
// breaching the eager-load budget.
const CAP = 25_000;
const DICT_VERSION = '1.0.0';
// Data snapshot date (deterministic; never derived from filesystem mtimes).
const DATA_SNAPSHOT_ISO = '2026-01-01T00:00:00.000Z';

function sha256(file) {
  return createHash('sha256').update(readFileSync(file)).digest('hex').slice(0, 16);
}

// 1. Membership from words_th.txt (normalized; §3.5 + §3.1 filters).
const membership = new Set();
for (const lineRaw of readFileSync(SOURCES.words_th, 'utf8').split(/\r?\n/)) {
  const w = normalizeThaiWord(lineRaw.trim());
  if (w.length === 0) continue;
  if (!hasThaiChar(w)) continue; // Latin/digit-only rows are not Thai dict entries
  if (w.length === 1) continue; // single chars never get flagged (DATA §4.2)
  if (/\s/.test(w)) continue; // whitespace-containing entries are unmatchable chunks
  membership.add(w);
}

// 2. Frequencies from Phupha (word,count CSV).
const freq = new Map();
for (const [i, lineRaw] of readFileSync(SOURCES.phupha, 'utf8').split(/\r?\n/).entries()) {
  const line = lineRaw.trim();
  if (i === 0 && /^word\s*,/.test(line)) continue; // header
  if (line.length === 0) continue;
  const tabAt = line.lastIndexOf(',');
  if (tabAt <= 0) continue;
  const w = normalizeThaiWord(line.slice(0, tabAt).trim());
  const n = Number.parseInt(line.slice(tabAt + 1), 10);
  if (!Number.isFinite(n) || n <= 0 || w.length === 0) continue;
  const prev = freq.get(w) ?? 0;
  if (n > prev) freq.set(w, n);
}

// 3. Merge → rank (freq desc, codepoint asc) → cap 60k.
const merged = [];
for (const w of membership) merged.push({ w, f: freq.get(w) ?? 1 });
merged.sort((a, b) => b.f - a.f || (a.w < b.w ? -1 : a.w > b.w ? 1 : 0));
const kept = merged.slice(0, CAP);

const words = {};
for (const { w, f } of kept) words[w] = f;

const dict = {
  version: DICT_VERSION,
  // Fixed snapshot date — deterministic across platforms (see header). Bump
  // together with DICT_VERSION on a data refresh.
  generated: DATA_SNAPSHOT_ISO,
  lang: 'th',
  count: kept.length,
  license: 'CC-BY-SA-4.0 (conservative reading of PyThaiNLP corpus terms; see PRIVACY.md)',
  sources: {
    words_th: { file: 'scripts/sources/words_th.txt', sha256: sha256(SOURCES.words_th) },
    phupha: { file: 'scripts/sources/phupha-wordfreq.csv', sha256: sha256(SOURCES.phupha) },
    freqStrategy: 'Phupha count where available, else uniform prior f=1 (3.1 audit)',
  },
  words,
};

const json = `${JSON.stringify(dict)}\n`; // minified — §3.1 budget discipline

// Runtime import artifact: the same bytes as a TS string export. Direct JSON
// imports would make tsc infer literal types for 25k keys (typecheck blowup);
// the string form keeps the static import (ADR-2) with one cheap JSON.parse.
const tsOut = `// GENERATED by scripts/build-dict.mjs — DO NOT EDIT BY HAND.
// Byte-deterministic twin of src/data/dict_th.json (npm run check:dict).
// Regenerate: npm run build:dict
export const DICT_TH_JSON = ${JSON.stringify(json.trimEnd())};
`;

// ADR-2 escape hatch (v1.1): core/ext chunking behind this flag. Emission is
// trivial (top-N by freq); the loader + facade wiring for a lazy ext chunk is
// NOT built — do not flip without it (4_DATA_MAPPING.md §3.1 note).
const SPLIT_CORE_EXT = false;
if (SPLIT_CORE_EXT) {
  throw new Error('core/ext split requires loader support (task 3.2 follow-up)');
}

if (CHECK) {
  if (!existsSync(OUT)) {
    console.error('dict check FAILED: src/data/dict_th.json missing');
    process.exit(1);
  }
  const committed = readFileSync(OUT, 'utf8');
  if (committed !== json) {
    console.error('dict check FAILED: regenerated output differs from committed file');
    process.exit(1);
  }
  const tsPath = join(ROOT, 'src/data/dict_th.generated.ts');
  if (!existsSync(tsPath) || readFileSync(tsPath, 'utf8') !== tsOut) {
    console.error('dict check FAILED: dict_th.generated.ts differs from regenerated output');
    process.exit(1);
  }
  console.log('dict check PASSED: dict_th.json + dict_th.generated.ts byte-identical');
  process.exit(0);
}

writeFileSync(OUT, json);
writeFileSync(join(ROOT, 'src/data/dict_th.generated.ts'), tsOut);
const bytes = Buffer.byteLength(json, 'utf8');
const withFreq = kept.filter((k) => k.f > 1).length;
console.log(
  `dict built: ${kept.length} entries (${bytes} bytes, ${(bytes / 1024).toFixed(0)} KiB)`,
);
console.log(`  with Phupha frequency: ${withFreq}, uniform prior: ${kept.length - withFreq}`);
console.log(
  `  membership pre-cap: ${merged.length}, dropped by filters/cap: ${merged.length - kept.length}`,
);
