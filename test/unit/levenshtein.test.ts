import { describe, expect, it } from 'vitest';
import { damerauLevenshtein, maxDistFor, subCost } from '../../src/engine/dict/levenshtein.ts';

/**
 * Task 3.4 — brute-force reference validation (DATA §5.3).
 * The reference is a full-matrix OSA DP with the same cost model: no banding,
 * no early exit. Exhaustive small-alphabet sweeps prove the banded version
 * computes exactly the same distances (and the sentinel exactly when the true
 * distance exceeds maxDist).
 */

function referenceOSA(a: string, b: string): number {
  const n = a.length;
  const m = b.length;
  const d: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = 0; i <= n; i += 1) d[i]![0] = i;
  for (let j = 0; j <= m; j += 1) d[0]![j] = j;
  for (let i = 1; i <= n; i += 1) {
    for (let j = 1; j <= m; j += 1) {
      let best = Math.min(
        d[i - 1]![j]! + 1,
        d[i]![j - 1]! + 1,
        d[i - 1]![j - 1]! + subCost(a.charAt(i - 1), b.charAt(j - 1)),
      );
      if (
        i > 1 &&
        j > 1 &&
        a.charAt(i - 1) === b.charAt(j - 2) &&
        a.charAt(i - 2) === b.charAt(j - 1)
      ) {
        best = Math.min(best, d[i - 2]![j - 2]! + 1);
      }
      d[i]![j] = best;
    }
  }
  return d[n]![m]!;
}

function* stringsOver(alphabet: readonly string[], maxLen: number): Generator<string> {
  yield '';
  let level = [''];
  for (let len = 1; len <= maxLen; len += 1) {
    const next: string[] = [];
    for (const prefix of level) {
      for (const ch of alphabet) {
        const s = prefix + ch;
        next.push(s);
        yield s;
      }
    }
    level = next;
  }
}

function allStrings(alphabet: readonly string[], maxLen: number): string[] {
  return [...stringsOver(alphabet, maxLen)];
}

describe('maxDistFor thresholds (DATA §5.3)', () => {
  it('1 for ≤4, 2 for 5–9, 3 for ≥10', () => {
    expect(maxDistFor(1)).toBe(1);
    expect(maxDistFor(4)).toBe(1);
    expect(maxDistFor(5)).toBe(2);
    expect(maxDistFor(9)).toBe(2);
    expect(maxDistFor(10)).toBe(3);
    expect(maxDistFor(60)).toBe(3);
  });
});

describe('cost model', () => {
  it('homophone pairs substitute at 0.6 (both directions)', () => {
    for (const [x, y] of [
      ['\u0E08', '\u0E14'], // จ ด
      ['\u0E15', '\u0E08'], // ต จ
      ['\u0E1A', '\u0E1E'], // บ พ
      ['\u0E28', '\u0E2A'], // ศ ส
      ['\u0E04', '\u0E01'], // ค ก
      ['\u0E22', '\u0E0D'], // ย ญ
      ['\u0E25', '\u0E23'], // ล ร
    ] as const) {
      expect(subCost(x, y)).toBe(0.6);
      expect(subCost(y, x)).toBe(0.6);
    }
  });

  it('non-homophones and identical chars follow standard costs', () => {
    expect(subCost('\u0E01', '\u0E02')).toBe(1); // ก ข — different class
    expect(subCost('\u0E01', '\u0E01')).toBe(0);
    expect(subCost('a', 'b')).toBe(1);
    expect(subCost('a', 'a')).toBe(0);
  });
});

describe('classic distances', () => {
  it('unweighted pairs match textbook values', () => {
    expect(damerauLevenshtein('kitten', 'sitting', 5)).toBe(3);
    expect(damerauLevenshtein('ab', 'ba', 2)).toBe(1); // transposition
    expect(damerauLevenshtein('ca', 'abc', 5)).toBe(3); // OSA ≠ unrestricted DL (=2)
    expect(damerauLevenshtein('', '', 1)).toBe(0);
    expect(damerauLevenshtein('', 'abc', 5)).toBe(3);
    expect(damerauLevenshtein('abcd', '', 5)).toBe(4);
  });

  it('Thai typo classes get homophone discounts', () => {
    expect(damerauLevenshtein('\u0E01\u0E32', '\u0E04\u0E32', 1)).toBe(0.6); // กา คา
    expect(
      damerauLevenshtein('\u0E2A\u0E23\u0E49\u0E32\u0E07', '\u0E28\u0E23\u0E49\u0E32\u0E07', 1),
    ).toBe(0.6); // สร้าง ศร้าง
    expect(damerauLevenshtein('\u0E01\u0E32', '\u0E02\u0E32', 1)).toBe(1); // กา ขา — no discount
  });
});

describe('sentinel contract', () => {
  it('returns maxDist + 1 when the true distance exceeds maxDist', () => {
    expect(damerauLevenshtein('abcd', 'qrst', 1)).toBe(2);
    expect(damerauLevenshtein('abcdefghij', 'qrstuvwxyp', 3)).toBe(4);
    expect(damerauLevenshtein('aaaaaa', 'bbbbbb', 1)).toBe(2);
  });
});

describe('exhaustive brute-force validation', () => {
  it('Latin alphabet (a,b,c) up to length 4 — banded ≡ reference at maxDist 3', () => {
    const strings = allStrings(['a', 'b', 'c'], 4); // 1 + 3 + 9 + 27 + 81 = 121
    for (const a of strings) {
      for (const b of strings) {
        const ref = referenceOSA(a, b);
        expect(damerauLevenshtein(a, b, 3)).toBe(Math.min(ref, 4));
      }
    }
  });

  it('Thai homophone alphabet up to length 3 — banded ≡ reference (weighted)', () => {
    const alphabet = ['\u0E01', '\u0E02', '\u0E04', '\u0E15', '\u0E08', '\u0E2A']; // ก ข ค ต จ ส
    const strings = allStrings(alphabet, 3); // 1 + 6 + 36 + 216 = 259
    let checked = 0;
    for (const a of strings) {
      for (const b of strings) {
        const ref = referenceOSA(a, b);
        expect(damerauLevenshtein(a, b, 3)).toBe(Math.min(ref, 4));
        checked += 1;
      }
    }
    expect(checked).toBe(259 * 259);
  });

  it('banding stays exact when maxDist is generous (10) on length-5 pairs', () => {
    const strings = allStrings(['a', 'b', 'c', 'd'], 5);
    // sample deterministically: every 7th pair keeps the sweep fast while
    // still covering thousands of band-edge combinations
    let k = 0;
    for (const a of strings) {
      for (const b of strings) {
        k += 1;
        if (k % 7 !== 0) continue;
        expect(damerauLevenshtein(a, b, 10)).toBe(referenceOSA(a, b));
      }
    }
  });

  it('tight maxDist agrees with reference whenever the reference qualifies', () => {
    const strings = allStrings(['a', 'b', 'c'], 5);
    let k = 0;
    for (const a of strings) {
      for (const b of strings) {
        k += 1;
        if (k % 5 !== 0) continue;
        const ref = referenceOSA(a, b);
        const got = damerauLevenshtein(a, b, 2);
        if (ref <= 2) expect(got).toBe(ref);
        else expect(got).toBe(3); // sentinel = maxDist + 1
      }
    }
  });
});
