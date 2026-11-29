/**
 * Engine facade — task 3.9 (.docs/6_TASKS.md), spec: 2_ARCHITECTURE.md §4.3,
 * DATA §4.2 (flag rules) + §5.5 (advisory stubs).
 *
 * check(text, opts) → Issue[] for one field snapshot:
 *   segment → per unknown token: user-dict filter → spell pipeline → Issue
 *   plus optional advisory detectors (off by default, PRD §4 advisory = P1).
 *
 * Delta mode: SpellResults are memoized per token TEXT (LRU 256) — unchanged
 * tokens reuse their cached pipeline result, so an edit only pays for the
 * chunks/tokens that actually changed (the segmenter has its own LRU).
 *
 * Layout quick-path issues stay in `quickPathIssues` (DATA §4.3) — the
 * content layer combines both Issue streams; this facade never touches DOM
 * or chrome.* (engine boundary, CI-enforced).
 */
import type { Issue } from '../shared/types.ts';
import { normalizeThaiWord } from './dict/normalize.ts';
import { createSegmenter, type ThaiToken } from './dict/segmenter.ts';
import { createSpellChecker, type SpellChecker } from './dict/spell.ts';
import { UserDictStore } from './dict/user-dict.ts';

export interface FacadeDeps {
  dict: ReadonlyMap<string, number>;
  userDict: UserDictStore;
  typos: ReadonlyMap<string, string>;
}

export interface CheckOptions {
  /** Advisory detectors run only when the feature flag is on (default off). */
  advisory?: boolean;
}

/** True iff the token qualifies for spell checking (DATA §4.2 flag rules). */
export function shouldFlagToken(token: ThaiToken): boolean {
  if (token.known) return false;
  if (token.text.length < 2) return false;
  if (/^[๐-๙]+$/.test(token.text)) return false; // Thai digits are valid content
  let hasConsonant = false;
  for (const ch of token.text) {
    if (ch >= '\u0E01' && ch <= '\u0E2E') {
      hasConsonant = true;
      break;
    }
  }
  return hasConsonant;
}

class Lru<V> {
  readonly #max: number;
  readonly #map = new Map<string, V>();
  constructor(max: number) {
    this.#max = max;
  }
  get(key: string): V | undefined {
    const v = this.#map.get(key);
    if (v === undefined) return undefined;
    this.#map.delete(key);
    this.#map.set(key, v);
    return v;
  }
  set(key: string, value: V): void {
    if (this.#map.has(key)) this.#map.delete(key);
    else if (this.#map.size >= this.#max) {
      const oldest = this.#map.keys().next().value;
      if (oldest !== undefined) this.#map.delete(oldest);
    }
    this.#map.set(key, value);
  }
}

const ADVISORY_DOUBLE_TONE =
  /([\u0E48\u0E49\u0E4A\u0E4B])\1|[\u0E48][\u0E49]|[\u0E49][\u0E48]|[\u0E4A][\u0E4B]|[\u0E4B][\u0E4A]/;

export function createEngineFacade(deps: FacadeDeps): {
  check(text: string, opts?: CheckOptions): Issue[];
  readonly segmenter: ReturnType<typeof createSegmenter>;
  readonly spell: SpellChecker;
} {
  const { userDict } = deps;
  const segmenter = createSegmenter({ dict: deps.dict, userDict: userDict.added });
  const spell = createSpellChecker({
    dict: deps.dict,
    userDict: userDict.added,
    typos: deps.typos,
  });
  // 512 (not 256): a §6.1 budget field is ≤2000 chars ≈ ~430 tokens — a 256
  // cache thrashed on every warm pass and made delta mode unreachable
  // (found by the 6.4 benchmark; warm delta was ~7.5ms, now <1ms).
  const spellCache = new Lru<SpellChecker extends { check(t: string): infer R } ? R : never>(512);

  /** Memoized spell check keyed by the checked string (token text or run text). */
  function memoSpell(s: string): ReturnType<SpellChecker['check']> {
    const key = normalizeThaiWord(s);
    let result = spellCache.get(key);
    if (result === undefined) {
      result = spell.check(s);
      spellCache.set(key, result);
    }
    return result;
  }

  function advisoryIssues(text: string): Issue[] {
    const issues: Issue[] = [];
    // §5.5 digit mixing: both digit systems in one text — advisory only.
    const hasArabic = /[0-9]/.test(text);
    const hasThai = /[๐-๙]/.test(text);
    if (hasArabic && hasThai) {
      const m = /[๐-๙]/.exec(text);
      if (m !== null && m.index !== undefined) {
        issues.push({
          id: `advisory:digit-mix:${m.index}`,
          type: 'advisory',
          advisory: 'digit-mix',
          range: { start: m.index, end: m.index + 1 },
          original: text.charAt(m.index),
          primary: { text: text.charAt(m.index), note: 'ปนรูปเลข' },
          alternates: [],
          confidence: 0.5,
        });
      }
    }
    // §5.5 double tone marks on one base.
    const dt = ADVISORY_DOUBLE_TONE.exec(text);
    if (dt !== null && dt.index !== undefined) {
      issues.push({
        id: `advisory:double-tone:${dt.index}`,
        type: 'advisory',
        advisory: 'double-tone',
        range: { start: dt.index, end: dt.index + dt[0].length },
        original: dt[0],
        primary: { text: dt[0].charAt(0), note: 'วรรณยุกต์ซ้อน' },
        alternates: [],
        confidence: 0.5,
      });
    }
    return issues;
  }

  function check(text: string, opts?: CheckOptions): Issue[] {
    if (text.length === 0) return [];
    const tokens = segmenter.segment(text);
    const issues: Issue[] = [];

    // Group consecutive Thai tokens into their chunk runs (DATA §4.2 + §4.3):
    // a Thai run containing ANY unknown token is spell-checked as a WHOLE —
    // per-token fragments (สว + ั + สด) would otherwise absorb the user's
    // incomplete word. Runs that don't flag fall back to per-token issues.
    let i = 0;
    while (i < tokens.length) {
      const token = tokens[i]!;
      if (!token.thai) {
        i += 1;
        continue;
      }
      let j = i;
      while (j < tokens.length && tokens[j]!.thai) j += 1;
      const run = tokens.slice(i, j);
      const runStart = run[0]!.start;
      const runEnd = run[run.length - 1]!.end;
      const runText = text.slice(runStart, runEnd);
      const unknown = run.filter((t) => !t.known);

      if (unknown.length > 0) {
        const chunkResult = memoSpell(runText);
        if (chunkResult.flagged && chunkResult.primary !== null) {
          // whole-run issue: underline the full word span (real-checker UX)
          issues.push({
            id: `spell:${runStart}:${runEnd}:${runText}`,
            type: 'spell',
            range: { start: runStart, end: runEnd },
            original: runText,
            primary: { text: chunkResult.primary.word },
            alternates: chunkResult.alternates.map((a) => ({ text: a.word })),
            confidence: chunkResult.confidence,
          });
          i = j;
          continue;
        }
        // per-token fallback (§4.2 rules) — unchanged behavior
        for (const t of unknown) emitTokenIssue(issues, t);
      }
      i = j;
    }

    // L0 substring pass (DATA §3.3 in-run): typos entries occurring inside a
    // segmented Thai run (ปลี่ยน inside ปลี่ยนแผน) never form their own token
    // when dictionary fragments (ลี่) interleave. Scan the whole text but skip
    // matches fully contained in a single KNOWN token span (เขี ⊂ เขียน is a
    // false positive; a match spanning unknown+fragment+unknown is a typo).
    const knownSpans: { start: number; end: number }[] = tokens
      .filter((t) => t.known && t.thai)
      .map((t) => ({ start: t.start, end: t.end }));
    const typoRanges: { start: number; end: number }[] = [];
    for (const issue of issues) typoRanges.push(issue.range);
    for (const [wrong, right] of deps.typos) {
      if (wrong.length < 2) continue;
      if (!deps.dict.has(normalizeThaiWord(right))) continue;
      let from = 0;
      for (;;) {
        const at = text.indexOf(wrong, from);
        if (at === -1) break;
        from = at + wrong.length;
        const range = { start: at, end: at + wrong.length };
        const containedInKnown = knownSpans.some(
          (k) => k.start <= range.start && range.end <= k.end,
        );
        if (containedInKnown) continue;
        // skip if an existing issue already covers this span
        const covered = issues.some(
          (i) => i.range.start <= range.start && i.range.end >= range.end,
        );
        if (covered) continue;
        issues.push({
          id: `spell:${range.start}:${range.end}:${wrong}`,
          type: 'spell',
          range,
          original: wrong,
          primary: { text: right },
          alternates: [],
          confidence: 0.99,
        });
        typoRanges.push(range);
      }
    }
    // drop fragment false-positives: token issues INSIDE a typo range
    const filtered = issues.filter(
      (i) =>
        i.type !== 'spell' ||
        !typoRanges.some(
          (r) =>
            r.start <= i.range.start &&
            i.range.end <= r.end &&
            (r.start !== i.range.start || r.end !== i.range.end),
        ),
    );
    issues.length = 0;
    issues.push(...filtered);

    if (opts?.advisory === true) issues.push(...advisoryIssues(text));
    return issues;
  }

  function emitTokenIssue(issues: Issue[], token: ThaiToken): void {
    if (!shouldFlagToken(token)) return;
    const normalized = normalizeThaiWord(token.text);
    if (userDict.isIgnored(token.text)) return;
    if (userDict.ignored.has(normalized)) return;

    const result = memoSpell(token.text);
    if (!result.flagged || result.primary === null) return;

    issues.push({
      id: `spell:${token.start}:${token.end}:${token.text}`,
      type: 'spell',
      range: { start: token.start, end: token.end },
      original: token.text,
      primary: { text: result.primary.word },
      alternates: result.alternates.map((a) => ({ text: a.word })),
      confidence: result.confidence,
    });
  }

  return { check, segmenter, spell };
}
