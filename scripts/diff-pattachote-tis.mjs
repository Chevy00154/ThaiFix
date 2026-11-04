// TIS layout-verification diff — task 2.6 (.docs/6_TASKS.md), checklist: .docs/2_6_TIS_VERIFICATION.md
//
// Compares a human transcription of the OFFICIAL TIS 820-2538 layout table
// (scripts/tis-pattachote.json — or --input <path>) against the encoded
// tables in src/engine/layout/. Exits non-zero on any divergence so the
// sign-off is mechanical.
//
// Fail-closed: a transcription still marked "verified": false can only pass
// with --allow-unverified (used solely to smoke-test the script itself) —
// the table must never confirm itself.
//
// Exit codes: 0 = verified + match · 1 = diffs found · 2 = no input file ·
// 3 = transcription not yet marked verified.
//
// Usage:
//   node scripts/diff-pattachote-tis.mjs [--layout pattachote|kedmanee] [--input <file>] [--allow-unverified]
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as kedmanee from '../src/engine/layout/kedmanee.ts';
import * as pattachote from '../src/engine/layout/pattachote.ts';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const flag = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const layoutId = flag('--layout') ?? 'pattachote';
const inputPath = resolve(ROOT, flag('--input') ?? 'scripts/tis-pattachote.json');
const allowUnverified = args.includes('--allow-unverified');

const LAYOUTS = {
  kedmanee: { base: kedmanee.KEDMANEE_TO_THAI, shift: kedmanee.KEDMANEE_SHIFT_TO_THAI },
  pattachote: { base: pattachote.PATTACHOTE_TO_THAI, shift: pattachote.PATTACHOTE_SHIFT_TO_THAI },
};
const tables = LAYOUTS[layoutId];
if (tables === undefined) {
  console.error(`unknown --layout ${layoutId} (use: pattachote | kedmanee)`);
  process.exit(2);
}

// --emit-draft: write a pre-filled (verified:false) transcription from our tables.
// Runs BEFORE the existence check — it exists to create the file in the first place.
if (args.includes('--emit-draft')) {
  const rows = [...new Set([...Object.keys(tables.base), ...Object.keys(tables.shift)])]
    .sort()
    .map((key) => ({ key, base: tables.base[key] ?? '', shift: tables.shift[key] ?? '' }));
  const draft = {
    layout: layoutId,
    verified: false,
    source:
      'UNVERIFIED DRAFT — pre-filled from Windows KBD tables; correct every cell against TIS 820-2538, then set "verified": true',
    rows,
  };
  writeFileSync(inputPath, `${JSON.stringify(draft, null, 2)}\n`);
  console.log(`draft written: ${inputPath} (${rows.length} keys, verified: false)`);
  console.log('This draft CANNOT pass verification — correct it against the TIS PDF first.');
  process.exit(0);
}

if (!existsSync(inputPath)) {
  console.error(`No TIS transcription found at ${inputPath}`);
  console.error('');
  console.error('Create it from the official TIS 820-2538 publication (see');
  console.error('.docs/2_6_TIS_VERIFICATION.md). Schema:');
  console.error(`{
  "layout": "${layoutId}",
  "verified": false,
  "source": "TIS 820-2538, <edition/page/figure>, transcribed by <name>, <date>",
  "rows": [{ "key": "\`", "base": "_", "shift": "฿" }, …]
}`);
  console.error('');
  console.error('Tip: generate a pre-filled draft from the current tables, then correct');
  console.error('it against the PDF:  node scripts/diff-pattachote-tis.mjs --emit-draft');
  process.exit(2);
}

// --emit-draft: write a pre-filled (verified:false) transcription from our tables.
if (args.includes('--emit-draft')) {
  const rows = [...new Set([...Object.keys(tables.base), ...Object.keys(tables.shift)])]
    .sort()
    .map((key) => ({ key, base: tables.base[key] ?? '', shift: tables.shift[key] ?? '' }));
  const draft = {
    layout: layoutId,
    verified: false,
    source:
      'UNVERIFIED DRAFT — pre-filled from Windows KBD tables; correct every cell against TIS 820-2538, then set "verified": true',
    rows,
  };
  writeFileSync(inputPath, `${JSON.stringify(draft, null, 2)}\n`);
  console.log(`draft written: ${inputPath} (${rows.length} keys, verified: false)`);
  console.log('This draft CANNOT pass verification — correct it against the TIS PDF first.');
  process.exit(0);
}

const doc = JSON.parse(readFileSync(inputPath, 'utf8'));
if (doc.layout !== layoutId) {
  console.error(`input declares layout "${doc.layout}" but --layout is "${layoutId}"`);
  process.exit(2);
}
if (doc.verified !== true && !allowUnverified) {
  console.error('BLOCKED: transcription is not marked "verified": true.');
  console.error('Confirm every cell against the official TIS 820-2538 publication, then');
  console.error('set "verified": true and record the source citation. (--allow-unverified');
  console.error('exists only to smoke-test this script.)');
  process.exit(3);
}

const cp = (ch) =>
  ch === '' || ch === undefined
    ? '—'
    : `${ch} (U+${ch.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')})`;

const diffs = [];
const infos = [];

// Index TIS rows; detect malformed input.
const tisBase = new Map();
const tisShift = new Map();
for (const row of doc.rows ?? []) {
  if (typeof row.key !== 'string' || row.key.length !== 1) {
    diffs.push(`malformed row: key must be a single character — ${JSON.stringify(row)}`);
    continue;
  }
  if (tisBase.has(row.key) || tisShift.has(row.key))
    diffs.push(`duplicate row for key ${JSON.stringify(row.key)}`);
  tisBase.set(row.key, row.base ?? '');
  tisShift.set(row.key, row.shift ?? '');
}

// Per-key comparison across both layers.
for (const [key, ours] of Object.entries(tables.base)) {
  const theirs = tisBase.get(key);
  if (theirs === undefined)
    diffs.push(`base ${key}: missing from TIS transcription (ours: ${cp(ours)})`);
  else if (theirs !== ours) diffs.push(`base ${key}: TIS ${cp(theirs)} ≠ ours ${cp(ours)}`);
}
for (const [key, ours] of Object.entries(tables.shift)) {
  const theirs = tisShift.get(key);
  if (theirs === undefined)
    diffs.push(`shift ${key}: missing from TIS transcription (ours: ${cp(ours)})`);
  else if (theirs !== ours) diffs.push(`shift ${key}: TIS ${cp(theirs)} ≠ ours ${cp(ours)}`);
}
// Extra keys present in TIS but absent from our table.
for (const key of tisBase.keys()) {
  if (!(key in tables.base)) infos.push(`base ${key}: in TIS transcription but not in our table`);
}
for (const key of tisShift.keys()) {
  if (!(key in tables.shift)) infos.push(`shift ${key}: in TIS transcription but not in our table`);
}

// Dual-position (cross-layer duplicate) characters — informational; compare with §2.0 errata.
const countValues = (obj) => {
  const m = new Map();
  for (const v of Object.values(obj)) if (v !== '') m.set(v, (m.get(v) ?? 0) + 1);
  return m;
};
const baseCounts = countValues(tables.base);
for (const [ch, n] of countValues(tables.shift)) {
  if ((baseCounts.get(ch) ?? 0) > 0 && n > 0)
    infos.push(`dual-position char ${cp(ch)} appears in both layers (TIS + ours)`);
}

console.log(`TIS verification — layout: ${layoutId}`);
console.log(`source: ${doc.source ?? '(no source citation!)'}`);
if (doc.source === undefined || doc.source.length === 0)
  diffs.push('transcription has no source citation');
console.log(
  `keys compared: base ${Object.keys(tables.base).length}, shift ${Object.keys(tables.shift).length}`,
);
for (const i of infos) console.log(`  info: ${i}`);
if (diffs.length > 0) {
  console.error(`\nRESULT: ${diffs.length} DIFFERENCE(S):`);
  for (const d of diffs) console.error('  ✗ ' + d);
  process.exit(1);
}
console.log('\nRESULT: transcription matches the encoded table exactly.');
process.exit(doc.verified === true ? 0 : 3);
