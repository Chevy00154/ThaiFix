/**
 * Keyboard-layout converter — task 2.3 (.docs/6_TASKS.md), spec: 4_DATA_MAPPING.md §2.3.
 *
 * Converts text produced with the WRONG active layout into the intended text,
 * gated by a dictionary-confidence heuristic so intentional text is never
 * touched. Pure character mapping — O(chars), stateless, no DOM/chrome.
 *
 * Run semantics (DATA §2.3 rules 1/5, incl. errata #3):
 *   runs are MAXIMAL stretches of chars mappable in the source direction;
 *   whitespace and unmappable chars (incl. Thai block when converting
 *   qwerty→thai, and vice versa) terminate runs. The spec's punctuation
 *   boundary class is superseded where those chars are layout keys (`;` → ว)
 *   — otherwise the flagship vector `l;ylfu` could never convert.
 *
 * Rule 4 (combining-mark attachment) is satisfied by maximal-run
 * construction: a mark-producing key adjacent to its consonant is inside the
 * same run. The explicit merge branch below also covers the (structurally
 * unreachable) split case defensively.
 */
import { KEDMANEE_FROM_THAI, KEDMANEE_SHIFT_TO_THAI, KEDMANEE_TO_THAI } from './kedmanee.ts';
import {
  PATTACHOTE_FROM_THAI,
  PATTACHOTE_SHIFT_TO_THAI,
  PATTACHOTE_TO_THAI,
} from './pattachote.ts';
import type { LayoutValidation } from './validation.ts';
import type { Issue } from '../../shared/types.ts';

export type LayoutId = 'kedmanee' | 'pattachote';
export type ConvertFrom = 'qwerty' | 'thai';

/** One accepted conversion, anchored to the source text for UI ranges. */
export interface ConvertRun {
  /** Half-open [start, end) code-unit range into the source text. */
  start: number;
  end: number;
  /** Produced (wrong-layout) run — transient in-memory only (PRD G3). */
  original: string;
  converted: string;
  /** 0..1 dictionary coverage of the converted run (§2.3 step 3). */
  score: number;
  /** score ≥ 0.9 → แน่ใจ; else น่าจะ (0.6 ≤ score < 0.9). */
  high: boolean;
}

export interface ConvertOutcome {
  runs: ConvertRun[];
}

/** EN-layout produced char for Shift + base key (letters uppercase). */
const EN_SHIFT_PAIRS: Readonly<Record<string, string>> = {
  '`': '~',
  '1': '!',
  '2': '@',
  '3': '#',
  '4': '$',
  '5': '%',
  '6': '^',
  '7': '&',
  '8': '*',
  '9': '(',
  '0': ')',
  '-': '_',
  '=': '+',
  '[': '{',
  ']': '}',
  '\\': '|',
  ';': ':',
  "'": '"',
  ',': '<',
  '.': '>',
  '/': '?',
};

const producedForShiftedKey = (key: string): string | undefined =>
  /[a-z]/.test(key) ? key.toUpperCase() : EN_SHIFT_PAIRS[key];

interface LayoutTables {
  /** EN produced char (either shift layer) → intended Thai char. */
  producedToThai: ReadonlyMap<string, string>;
  /** Thai char → EN key ref (base precedence per §2.0 errata). */
  fromThai: ReadonlyMap<string, { key: string; shift: boolean }>;
}

function buildProducedToThai(
  base: Readonly<Record<string, string>>,
  shift: Readonly<Record<string, string>>,
): Map<string, string> {
  const m = new Map<string, string>();
  for (const [key, thai] of Object.entries(base)) m.set(key, thai);
  for (const [key, thai] of Object.entries(shift)) {
    const produced = producedForShiftedKey(key);
    if (produced !== undefined) m.set(produced, thai);
  }
  return m;
}

const LAYOUTS: Record<LayoutId, LayoutTables> = {
  kedmanee: {
    producedToThai: buildProducedToThai(KEDMANEE_TO_THAI, KEDMANEE_SHIFT_TO_THAI),
    fromThai: KEDMANEE_FROM_THAI,
  },
  pattachote: {
    producedToThai: buildProducedToThai(PATTACHOTE_TO_THAI, PATTACHOTE_SHIFT_TO_THAI),
    fromThai: PATTACHOTE_FROM_THAI,
  },
};

/** Thai combining marks (DATA §2.3 rule 4) — never lead a converted run. */
function isThaiCombiningMark(ch: string): boolean {
  return (
    ch === '\u0E31' ||
    (ch >= '\u0E33' && ch <= '\u0E3A') ||
    ch === '\u0E45' ||
    (ch >= '\u0E47' && ch <= '\u0E4E')
  );
}

interface RawRun {
  start: number;
  text: string;
}

/** Maximal stretches of mappable chars; unmappable chars + whitespace split. */
function extractRuns(text: string, mappable: (ch: string) => boolean): RawRun[] {
  const runs: RawRun[] = [];
  let start = -1;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text.charAt(i);
    if (mappable(ch)) {
      if (start === -1) start = i;
    } else if (start !== -1) {
      runs.push({ start, text: text.slice(start, i) });
      start = -1;
    }
  }
  if (start !== -1) runs.push({ start, text: text.slice(start) });
  return runs;
}

function convertQwertyRun(run: string, tables: LayoutTables): string {
  let out = '';
  for (let i = 0; i < run.length; i += 1) {
    const thai = tables.producedToThai.get(run.charAt(i));
    if (thai === undefined) return ''; // unreachable: runs are mappable by construction
    out += thai;
  }
  return out;
}

function convertThaiRun(run: string, tables: LayoutTables): string {
  let out = '';
  for (let i = 0; i < run.length; i += 1) {
    const ref = tables.fromThai.get(run.charAt(i));
    if (ref === undefined) return ''; // unreachable: same
    out += ref.shift ? (producedForShiftedKey(ref.key) ?? ref.key) : ref.key;
  }
  return out;
}

/** English-letter coverage of converted ASCII (th→en scoring, §2.3 step 3). */
function englishCoverage(text: string, validation: LayoutValidation): number {
  const tokens = text.split(/[^a-zA-Z]+/).filter((t) => t.length > 0);
  const letters = tokens.reduce((n, t) => n + t.length, 0);
  if (letters === 0) return 0;
  const known = tokens
    .filter((t) => t.length >= 2 && validation.isEnglishWord(t))
    .reduce((n, t) => n + t.length, 0);
  return known / letters;
}

const ACCEPT = 0.6;
const HIGH = 0.9;
/** Runs made only of (shifted) number-row keys — "digits alone never convert". */
const DIGIT_ROW_ONLY = /^[0-9!@#$%^&*()]+$/;

/**
 * Convert qualifying runs of `text` from the wrong layout to the intended one.
 * Returns null when nothing qualifies (no false positives on normal text).
 */
export function convertLayout(
  text: string,
  from: ConvertFrom,
  layout: LayoutId,
  ctx: { validation: LayoutValidation },
): ConvertOutcome | null {
  const tables = LAYOUTS[layout];
  const raw =
    from === 'qwerty'
      ? extractRuns(text, (ch) => tables.producedToThai.has(ch))
      : extractRuns(text, (ch) => tables.fromThai.has(ch));

  const accepted: ConvertRun[] = [];
  for (const run of raw) {
    if (run.text.length < 2) continue; // §2.3 rule 1

    let converted: string;
    let score: number;
    if (from === 'qwerty') {
      if (DIGIT_ROW_ONLY.test(run.text)) continue; // digits alone never convert
      if (!/[a-zA-Z]/.test(run.text)) continue; // require at least one letter key
      converted = convertQwertyRun(run.text, tables);
      score = ctx.validation.scoreAsThaiWords(converted);
      // Mixed-language guard (rule 6): an English word needs overwhelming proof.
      // Mixed-language guard (rule 6 + errata #8): English words need score 1,
      // and runs shorter than 3 chars never auto-convert — 2-letter English
      // combos map to perfect Thai words too easily (ok → นา). The hotkey
      // path (task 2.8) is unaffected: manual intent overrides the guard.
      if (
        ctx.validation.isEnglishWord(run.text.toLowerCase()) &&
        (score < 1 || run.text.length < 3)
      ) {
        continue;
      }
    } else {
      converted = convertThaiRun(run.text, tables);
      if (ctx.validation.isThaiWordSequence(run.text)) continue; // real Thai — leave it
      score = englishCoverage(converted, ctx.validation);
    }
    if (converted.length === 0) continue;

    // Rule 4 (defensive): a combining-mark-led conversion merges into the
    // directly adjacent previous run when one exists; alone it can't lead.
    if (isThaiCombiningMark(converted.charAt(0))) {
      const prev = accepted[accepted.length - 1];
      if (prev !== undefined && prev.end === run.start) {
        prev.end = run.start + run.text.length;
        prev.converted += converted;
      }
      continue;
    }

    if (score >= ACCEPT) {
      accepted.push({
        start: run.start,
        end: run.start + run.text.length,
        original: run.text,
        converted,
        score,
        high: score >= HIGH,
      });
    }
  }

  return accepted.length > 0 ? { runs: accepted } : null;
}

/**
 * Quick-path pipeline (DATA §4.3, task 2.9): convert the whole field text,
 * keep only runs of ≥ 3 produced characters (quick-path threshold — shorter
 * runs stay convertible via the hotkey path, task 2.8), and stage them as
 * layout Issues. Pure — the field monitor calls this on non-composing input.
 */
export function quickPathIssues(
  text: string,
  layout: LayoutId,
  ctx: { validation: LayoutValidation },
): Issue[] {
  const outcome = convertLayout(text, 'qwerty', layout, ctx);
  if (outcome === null) return [];
  return outcome.runs
    .filter((r) => r.original.length >= 3)
    .map((r) => ({
      id: `layout:${r.start}:${r.end}:${r.original}`,
      type: 'layout' as const,
      range: { start: r.start, end: r.end },
      original: r.original,
      primary: { text: r.converted },
      alternates: [],
      confidence: r.score,
    }));
}
