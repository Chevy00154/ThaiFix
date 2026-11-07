/**
 * Dictionary-validation interface for layout conversion scoring — task 2.4
 * (.docs/6_TASKS.md), spec: 4_DATA_MAPPING.md §2.3 step 3.
 *
 * Phase 2 ships `createFixtureValidation` backed by a tiny fixture wordlist.
 * Phase 3 swaps in the real dict/segmenter implementation behind the SAME
 * interface (task 3.10) without touching converter.ts — that is the entire
 * point of this module.
 *
 * Pure: no DOM, no chrome.*, no I/O (CI-enforced engine boundary).
 */

export interface LayoutValidation {
  /**
   * Fraction (0..1) of `text`'s Thai characters that resolve to known Thai
   * dictionary words via greedy longest-match segmentation. Non-Thai chars in
   * `text` are ignored by the denominator (the real segmenter pre-splits
   * chunks on them — DATA §4.1 — this stub mirrors that behavior).
   */
  scoreAsThaiWords(text: string): number;

  /** True iff every Thai char in `text` is consumed by known words (and ≥1 word). */
  isThaiWordSequence(text: string): boolean;

  /** True iff `word` (lowercased) is a known English word (mixed-language guard). */
  isEnglishWord(word: string): boolean;
}

const isThaiChar = (ch: string): boolean => ch >= '\u0E01' && ch <= '\u0E5B';
const MAX_WORD_LEN = 12; // longest fixture entry; real dict caps at ~14

/** Greedy longest-match walk; returns covered Thai-char count. */
function greedyCover(text: string, dict: ReadonlySet<string>): number {
  let covered = 0;
  let i = 0;
  while (i < text.length) {
    if (!isThaiChar(text.charAt(i))) {
      i += 1;
      continue;
    }
    let found = 0;
    const maxLen = Math.min(MAX_WORD_LEN, text.length - i);
    for (let len = maxLen; len >= 1; len -= 1) {
      if (dict.has(text.slice(i, i + len))) {
        found = len;
        break;
      }
    }
    if (found > 0) {
      covered += found;
      i += found;
    } else {
      i += 1; // skip one unknown char
    }
  }
  return covered;
}

function thaiCharCount(text: string): number {
  let n = 0;
  for (let i = 0; i < text.length; i += 1) if (isThaiChar(text.charAt(i))) n += 1;
  return n;
}

/**
 * Build a fixture-backed validator (task 2.4). `thaiWords`/`englishWords` are
 * lowercased-ish exact strings; English lookups are case-insensitive.
 */
export function createFixtureValidation(
  thaiWords: readonly string[],
  englishWords: readonly string[],
): LayoutValidation {
  const thai = new Set(thaiWords);
  const english = new Set(englishWords.map((w) => w.toLowerCase()));
  return {
    scoreAsThaiWords(text: string): number {
      const total = thaiCharCount(text);
      if (total === 0) return 0;
      return greedyCover(text, thai) / total;
    },
    isThaiWordSequence(text: string): boolean {
      const total = thaiCharCount(text);
      if (total === 0) return false;
      return greedyCover(text, thai) === total;
    },
    isEnglishWord(word: string): boolean {
      return english.has(word.toLowerCase());
    },
  };
}

/**
 * Real-dictionary validation — task 3.10 (.docs/6_TASKS.md): swaps the Phase 2
 * fixture stub for segmenter-backed scoring against the shipped dictionary
 * (and honors userDict words via the segmenter's known set). Same interface —
 * converter code is untouched.
 */
import type { Segmenter } from '../dict/segmenter.ts';

export function createEngineValidation(deps: {
  segmenter: Segmenter;
  enDict: ReadonlySet<string>;
}): LayoutValidation {
  return {
    scoreAsThaiWords(text: string): number {
      const tokens = deps.segmenter.segment(text);
      let thai = 0;
      let known = 0;
      for (const t of tokens) {
        if (!t.thai) continue;
        thai += t.text.length;
        if (t.known) known += t.text.length;
      }
      return thai === 0 ? 0 : known / thai;
    },
    isThaiWordSequence(text: string): boolean {
      const tokens = deps.segmenter.segment(text);
      let any = false;
      for (const t of tokens) {
        if (!t.thai) continue;
        any = true;
        if (!t.known) return false;
      }
      return any;
    },
    isEnglishWord(word: string): boolean {
      return deps.enDict.has(word.toLowerCase());
    },
  };
}
