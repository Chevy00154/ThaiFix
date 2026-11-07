/**
 * Thai word normalization — DATA §3.5 (applied to dictionary keys AND lookup
 * tokens so build-time and runtime can never drift).
 *
 * 1. NFC normalize.
 * 2. Sara am ำ (U+0E33) canonicalizes to ํ (U+0E4D) + า (U+0E32): กำ ≡ กํา.
 *    Display note for 3.6: suggestions surfaced from normalized keys compose
 *    ํา back to ำ before rendering (single helper there).
 * 3. Zero-width / BOM / directional marks stripped.
 */
const ZERO_WIDTH = /[\u200B\u200C\uFEFF\u200E\u200F]/;
const ZWJ = /\u200D/;

export function normalizeThaiWord(word: string): string {
  // Fast path: hot loops (spell edits, DP candidates) call this per candidate.
  // Candidates built from NFC input + Thai-alphabet chars are NFC by
  // construction; the only length-changing rule is sara am decomposition, and
  // only ำ-containing strings can carry zero-width junk worth stripping.
  if (!word.includes('\u0E33') && !ZERO_WIDTH.test(word) && !ZWJ.test(word)) {
    return word;
  }
  return word
    .normalize('NFC')
    .replace(/\u0E33/g, '\u0E4D\u0E32')
    .replace(/[\u200B\u200C\uFEFF\u200E\u200F]/g, '')
    .replace(/\u200D/g, ''); // ZWJ outside a class (no-misleading-character-class)
}

/** True iff the string contains at least one Thai consonant-class character. */
export function hasThaiChar(word: string): boolean {
  for (let i = 0; i < word.length; i += 1) {
    const c = word.charAt(i);
    if (c >= '\u0E01' && c <= '\u0E5B') return true;
  }
  return false;
}
