/**
 * Banded OSA Damerau-Levenshtein — task 3.4 (.docs/6_TASKS.md), spec: 4_DATA_MAPPING.md §5.3.
 *
 * Variant: Optimal String Alignment (restricted Damerau) — a substring is
 * edited at most once. OSA('ca','abc') = 3 where unrestricted DL = 2; OSA is
 * the cheaper computation and matches our typo classes (adjacent-key swaps).
 *
 * Cost model: insert/delete 1; substitution 1, except Thai homophone
 * consonant pairs (จ/ด/ต, บ/ป/พ, ศ/ษ/ส, ค/ก, ญ/ย, ร/ล) at 0.6 — mirroring the
 * real Thai misspelling distribution (DATA §5.3).
 *
 * Banding: only cells with |i−j| ≤ maxDist are computed. Safe under weighted
 * substitutions because ins/del ops (which move the diagonal) cost exactly 1:
 * a path leaving the band costs > maxDist and can never qualify. Rows are
 * aborted early once their minimum exceeds maxDist.
 *
 * Contract: returns the exact weighted distance when ≤ maxDist, otherwise the
 * sentinel maxDist + 1 (callers only compare against maxDist — never treat the
 * sentinel as a real distance).
 */

/** Homophone classes — every pair within a class substitutes at 0.6. */
const HOMOPHONE_CLASSES: readonly (readonly string[])[] = [
  ['\u0E08', '\u0E14', '\u0E15'], // จ ด ต
  ['\u0E1A', '\u0E1B', '\u0E1E'], // บ ป พ
  ['\u0E28', '\u0E29', '\u0E2A'], // ศ ษ ส
  ['\u0E04', '\u0E01'], // ค ก
  ['\u0E0D', '\u0E22'], // ญ ย
  ['\u0E23', '\u0E25'], // ร ล
];

const CLASS_OF = new Map<string, number>();
HOMOPHONE_CLASSES.forEach((cls, i) => {
  for (const ch of cls) CLASS_OF.set(ch, i);
});

export function subCost(a: string, b: string): number {
  if (a === b) return 0;
  const ca = CLASS_OF.get(a);
  if (ca !== undefined && ca === CLASS_OF.get(b)) return 0.6;
  return 1;
}

/** DATA §5.3 thresholds: ≤4 chars → 1, ≤9 → 2, else 3. */
export function maxDistFor(len: number): number {
  if (len <= 4) return 1;
  if (len <= 9) return 2;
  return 3;
}

const INF = Number.POSITIVE_INFINITY;

/**
 * Weighted OSA distance, banded with early exit.
 * Returns min(trueDistance, maxDist + 1).
 */
export function damerauLevenshtein(a: string, b: string, maxDist: number): number {
  const n = a.length;
  const m = b.length;
  if (n === 0) return m <= maxDist ? m : maxDist + 1;
  if (m === 0) return n <= maxDist ? n : maxDist + 1;

  // d[i][j]; keep three rows (OSA transposition reads i−2).
  let prev2: number[] | null = null;
  const first: number[] = new Array<number>(m + 1);
  for (let j = 0; j <= m; j += 1) first[j] = j <= maxDist ? j : INF;
  let prev: number[] = first;

  for (let i = 1; i <= n; i += 1) {
    const cur: number[] = new Array<number>(m + 1);
    cur.fill(INF);
    cur[0] = i <= maxDist ? i : INF;

    const jLow = Math.max(1, i - maxDist);
    const jHigh = Math.min(m, i + maxDist);

    for (let j = jLow; j <= jHigh; j += 1) {
      let best = INF;
      const up = prev[j];
      if (up !== undefined) best = Math.min(best, up + 1); // deletion
      const left = cur[j - 1];
      if (left !== undefined) best = Math.min(best, left + 1); // insertion
      const diag = prev[j - 1];
      if (diag !== undefined) {
        best = Math.min(best, diag + subCost(a.charAt(i - 1), b.charAt(j - 1)));
      }
      if (
        prev2 !== null &&
        i > 1 &&
        j > 1 &&
        a.charAt(i - 1) === b.charAt(j - 2) &&
        a.charAt(i - 2) === b.charAt(j - 1)
      ) {
        const tp = prev2[j - 2];
        if (tp !== undefined) best = Math.min(best, tp + 1); // transposition
      }
      cur[j] = best;
    }

    // Early exit: no cell in this row can still reach ≤ maxDist.
    let rowMin = INF;
    for (let j = jLow; j <= jHigh; j += 1) {
      const v = cur[j];
      if (v !== undefined && v < rowMin) rowMin = v;
    }
    if (rowMin > maxDist) return maxDist + 1;

    prev2 = prev;
    prev = cur;
  }

  const result = prev[m];
  if (result === undefined || result === INF || result > maxDist) return maxDist + 1;
  return result;
}
