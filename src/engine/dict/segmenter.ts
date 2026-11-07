/**
 * Thai word segmenter — task 3.5 (.docs/6_TASKS.md), spec: 4_DATA_MAPPING.md §4.1.
 *
 * Algorithm (PyThaiNLP newmm concept, ported to TS over the frequency dict):
 *   1. Pre-tokenize into chunks (Thai runs / Thai-digit runs / ASCII runs /
 *      everything else as boundaries — §2.3 boundary set incl. ๆ and ฯ).
 *   2. DP per Thai chunk over known words (dict ∪ user_dict, §3.5-normalized
 *      lookup) with a single-unknown-char fallback at UNK_PENALTY.
 *   3. Unknown spans chain into ONE token per stretch (spec: "a non-dictionary
 *      stretch shorter than 4 chars stays one token rather than shattering";
 *      longer stretches merge too — flag-equivalent under §4.2, simpler).
 *
 * DATA §4.1 errata #5: the spec's singleCharPenalty condition
 * `word.length === 1 && i-j > 1` is a no-op (i−j always equals word.length
 * for candidate chunk[j:i]); the intent — discourage single-char
 * segmentations — is implemented as +1.5 on every 1-char known word.
 *
 * Offsets are code-unit positions into the ORIGINAL text: candidates are
 * normalized per-lookup (`normalizeThaiWord`), never the text itself.
 * Thai chunk segmentations are memoized in an LRU (512, per field session).
 */
import { normalizeThaiWord } from './normalize.ts';

export interface ThaiToken {
  text: string;
  start: number;
  end: number;
  known: boolean;
  /** True iff this token came from a Thai-chunk DP (vs ASCII/digit/boundary). */
  thai: boolean;
  /** DP cost contribution of this token (diagnostics; lower = more certain). */
  score: number;
}

export interface SegmenterDeps {
  /** §3.5-normalized Thai word → raw frequency (dict-loader's Map). */
  dict: ReadonlyMap<string, number>;
  /** User additions (no frequencies) — treated as known, moderately common. */
  userDict?: ReadonlySet<string>;
}

const UNK_PENALTY = 7;
const LOG_SCALE = 4;
const SINGLE_CHAR_PENALTY = 1.5;
const USER_WORD_FREQ = 10_000; // userDict entries have no counts; "fairly common"
const CACHE_MAX = 512;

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
    this.#map.set(key, v); // refresh recency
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
  get size(): number {
    return this.#map.size;
  }
}

type CharClass = 'thai' | 'thaidigit' | 'ascii' | 'other';

function classify(ch: string): CharClass {
  if (ch >= 'a' && ch <= 'z') return 'ascii';
  if (ch >= 'A' && ch <= 'Z') return 'ascii';
  if (ch >= '0' && ch <= '9') return 'ascii';
  if (ch >= '\u0E50' && ch <= '\u0E59') return 'thaidigit'; // ๐–๙
  if (ch === '\u0E46' || ch === '\u0E2F') return 'other'; // ๆ ฯ — §2.3 boundary
  if (ch >= '\u0E01' && ch <= '\u0E5B') return 'thai';
  return 'other';
}

interface RawSeg {
  start: number;
  end: number;
  known: boolean;
  score: number;
}

export interface Segmenter {
  segment(text: string): ThaiToken[];
  /** LRU occupancy — observability for tests/diagnostics (counts only). */
  readonly cacheSize: number;
}

export function createSegmenter(deps: SegmenterDeps): Segmenter {
  const { dict } = deps;
  const userDict = deps.userDict ?? new Set<string>();

  let totalFreq = 0;
  let maxKeyLen = 0;
  for (const [w, f] of dict) {
    totalFreq += f;
    if (w.length > maxKeyLen) maxKeyLen = w.length;
  }
  for (const w of userDict) {
    if (w.length > maxKeyLen) maxKeyLen = w.length;
  }
  if (totalFreq <= 0) totalFreq = 1;

  const freqCost = (f: number): number => -Math.log(f / totalFreq) / LOG_SCALE;
  const knownAt = (normalized: string): number | null => {
    const f = dict.get(normalized);
    if (f !== undefined) return f;
    if (userDict.has(normalized)) return USER_WORD_FREQ;
    return null;
  };

  const cache = new Lru<RawSeg[]>(CACHE_MAX);

  /** DP over one Thai chunk; returns chunk-relative segments. */
  function segmentThaiChunk(chunk: string): RawSeg[] {
    const cached = cache.get(chunk);
    if (cached !== undefined) return cached;

    const n = chunk.length;
    const best: number[] = new Array<number>(n + 1).fill(Infinity);
    best[0] = 0;
    // back[i] = { j, known } — transition from j consumed chunk[j:i]
    const back: { j: number; known: boolean }[] = new Array(n + 1);

    const maxL = Math.min(n, maxKeyLen);
    for (let i = 1; i <= n; i += 1) {
      let bi = Infinity;
      let bj = -1;
      let bKnown = false;
      for (let l = 1; l <= maxL; l += 1) {
        const j = i - l;
        const pj = best[j];
        if (pj === undefined || pj === Infinity) continue;
        const cand = chunk.slice(j, i);
        const f = knownAt(normalizeThaiWord(cand));
        if (f === null) continue;
        let cost = pj + freqCost(f);
        if (l === 1) cost += SINGLE_CHAR_PENALTY;
        if (cost < bi) {
          bi = cost;
          bj = j;
          bKnown = true;
        }
      }
      // unknown single char (always available — guarantees completion)
      const pPrev = best[i - 1];
      if (pPrev !== undefined && pPrev + UNK_PENALTY < bi) {
        bi = pPrev + UNK_PENALTY;
        bj = i - 1;
        bKnown = false;
      }
      best[i] = bi;
      back[i] = { j: bj, known: bKnown };
    }

    // Reconstruct (chunk-relative, reversed), then chain unknown runs.
    const rev: RawSeg[] = [];
    let i = n;
    while (i > 0) {
      const b = back[i];
      if (b === undefined) break; // defensive: empty chunk
      const prevBest = best[b.j] ?? 0;
      rev.push({ start: b.j, end: i, known: b.known, score: (best[i] ?? 0) - prevBest });
      i = b.j;
    }
    rev.reverse();

    const out: RawSeg[] = [];
    for (const seg of rev) {
      const prev = out[out.length - 1];
      if (!seg.known && prev !== undefined && !prev.known) {
        // chain consecutive unknown chars into one token (see module doc)
        prev.end = seg.end;
        continue;
      }
      out.push({ ...seg });
    }

    cache.set(chunk, out);
    return out;
  }

  function segment(text: string): ThaiToken[] {
    if (text.length === 0) return [];
    const tokens: ThaiToken[] = [];
    let i = 0;
    while (i < text.length) {
      const cls = classify(text.charAt(i));
      let j = i + 1;
      while (j < text.length && classify(text.charAt(j)) === cls) j += 1;

      if (cls === 'thai') {
        const chunk = text.slice(i, j);
        for (const seg of segmentThaiChunk(chunk)) {
          tokens.push({
            text: chunk.slice(seg.start, seg.end),
            start: i + seg.start,
            end: i + seg.end,
            known: seg.known,
            thai: true,
            score: seg.score,
          });
        }
      } else {
        // ASCII runs, Thai digits, boundaries: valid content, never flagged
        tokens.push({
          text: text.slice(i, j),
          start: i,
          end: j,
          known: true,
          thai: false,
          score: 0,
        });
      }
      i = j;
    }
    return tokens;
  }

  return {
    segment,
    get cacheSize(): number {
      return cache.size;
    },
  };
}
