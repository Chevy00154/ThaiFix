/**
 * Spell engine — task 3.6 (.docs/6_TASKS.md), spec: 4_DATA_MAPPING.md §5.1–5.4.
 *
 * Pipeline for one unknown Thai token:
 *   L0  typos.json exact hit            → suggestion at confidence 0.99
 *   L1  edits1(token) ∩ dict            → rank by frequency + edit weight
 *   L2  pruned edits2 ∩ dict            → only intermediates whose 2-char
 *       prefix OR suffix occurs in the dictionary (cheap §5.2 pruning)
 *   L3  banded Damerau-Levenshtein ≤ 2  → over the top-2k frequency shortlist,
 *       run only when L1+L2 found nothing
 *
 * Scoring (§5.4, sign interpretation documented): score = log(f/total) − Σ
 * editWeight — the §5.2 weights act as PENALTIES (tone/saraAm 0.5 outrank
 * del/ins 1.0), the only reading consistent with "tone tried first" (a literal
 * "+Σ editWeights" would invert that order — errata #6). Substitution
 * candidates are keyboard-adjacent-first, derived from the Kedmanee layout
 * (both shift layers) as an ordering hint. confidence = sigmoid(2 × (best −
 * second)); ≥ 0.85 แน่ใจ, ≥ 0.6 น่าจะ, below 0.6 the token stays unflagged
 * (silence beats noise — UX Principle 1).
 *
 * Pure engine: no DOM, no chrome.*, no I/O.
 */
import { normalizeThaiWord } from './normalize.ts';
import { damerauLevenshtein, maxDistFor } from './levenshtein.ts';
import { KEDMANEE_SHIFT_TO_THAI, KEDMANEE_TO_THAI } from '../layout/kedmanee.ts';

export interface SpellDeps {
  /** §3.5-normalized Thai word → raw frequency. */
  dict: ReadonlyMap<string, number>;
  userDict?: ReadonlySet<string>;
  /** Curated misspellings (typos.json): wrong → right. */
  typos: ReadonlyMap<string, string>;
}

export type SuggestionVia = 'typos' | 'edits1' | 'edits2' | 'levenshtein';

export interface SpellSuggestion {
  word: string;
  score: number;
  via: SuggestionVia;
}

export interface SpellResult {
  flagged: boolean;
  confidence: number;
  primary: SpellSuggestion | null;
  alternates: SpellSuggestion[];
}

export interface SpellChecker {
  check(token: string): SpellResult;
}

// ── Thai character inventory (edit alphabets, DATA §5.2) ──────────────────
const CONSONANTS = 'กขฃคฅฆงจฉชซฌญฎฏฐฑฒณดตถทธนบปผฝพฟภมยรลวศษสหฬอฮ';
const VOWELS = 'ฤฦัิีึืุูเแโใไำะอ';
const TONES = '\u0E48\u0E49\u0E4A\u0E4B'; // ่ ้ ๊ ๋
const MARKS = '\u0E47\u0E4C\u0E4D\u0E4E\u0E3A'; // ็ ์ ํ ๎ ฺ
const INS_ALPHABET = CONSONANTS + VOWELS; // §5.2: ins excludes tone marks
const SUB_ALPHABET = CONSONANTS + VOWELS + TONES;
const SARA_AM = '\u0E33'; // ำ
const SARA_AM_DECOMP = '\u0E4D\u0E32'; // ํา
const SARA_I = '\u0E34'; // ิ

/** Keyboard-adjacent Thai chars (§5.2 ordering hint) from both Kedmanee layers. */
function buildThaiNeighbors(): Map<string, string[]> {
  const KBD_ROWS = ['1234567890-=', 'qwertyuiop[]', "asdfghjkl;'", 'zxcvbnm,./'];
  const pos = new Map<string, { r: number; c: number }>();
  const thaiAt = new Map<string, string>();
  KBD_ROWS.forEach((row, r) => {
    [...row].forEach((key, c) => {
      pos.set(key, { r, c });
      const base = KEDMANEE_TO_THAI[key];
      if (base !== undefined && base.length === 1) thaiAt.set(base, base);
      const shifted = KEDMANEE_SHIFT_TO_THAI[key];
      if (shifted !== undefined && shifted.length === 1) thaiAt.set(shifted, shifted);
    });
  });
  const neighbors = new Map<string, string[]>();
  for (const [ch, p] of pos) {
    const list: string[] = [];
    for (const [other, q] of pos) {
      if (other === ch) continue;
      if (Math.abs(q.r - p.r) + Math.abs(q.c - p.c) <= 2) {
        const thai = thaiAt.get(other);
        if (thai !== undefined) list.push(thai);
      }
    }
    neighbors.set(ch, list);
  }
  return neighbors;
}

const THAI_NEIGHBORS = buildThaiNeighbors();
const THAI_NEIGHBOR_DEFAULT: string[] = [];

/** Substitution candidate order per distinct char — static, cached once. */
const SUB_ORDER = new Map<string, string[]>();
function subOrderFor(ch: string): string[] {
  let list = SUB_ORDER.get(ch);
  if (list === undefined) {
    list = [];
    const nbrs = THAI_NEIGHBORS.get(ch) ?? THAI_NEIGHBOR_DEFAULT;
    for (const n of nbrs) {
      if (SUB_ALPHABET.includes(n) && n !== ch && !list.includes(n)) list.push(n);
    }
    for (const c of SUB_ALPHABET) {
      if (c !== ch && !list.includes(c)) list.push(c);
    }
    SUB_ORDER.set(ch, list);
  }
  return list;
}

const sigmoid = (x: number): number => 1 / (1 + Math.exp(-x));

export function createSpellChecker(deps: SpellDeps): SpellChecker {
  const { dict, typos } = deps;
  const userDict = deps.userDict ?? new Set<string>();

  let totalFreq = 0;
  for (const f of dict.values()) totalFreq += f;
  if (totalFreq <= 0) totalFreq = 1;

  // L3 shortlist: top-2k dict words by frequency (DATA §5.1).
  const shortlist = [...dict.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 2000)
    .map(([w]) => w);

  // §5.2 pruning: a real trie over normalized keys. An edits2 intermediate
  // survives only if it is an actual PREFIX of some dictionary word (the
  // 2-char prefix/suffix sets first tried passed nearly everything on long
  // tokens and blew the budget by ~1000×).
  interface TrieNode {
    children: Map<string, TrieNode>;
    terminal: boolean;
  }
  const trieRoot: TrieNode = { children: new Map(), terminal: false };
  for (const w of dict.keys()) {
    let node = trieRoot;
    for (const ch of w) {
      let child = node.children.get(ch);
      if (child === undefined) {
        child = { children: new Map(), terminal: false };
        node.children.set(ch, child);
      }
      node = child;
    }
    node.terminal = true;
  }
  function isTriePrefix(s: string): boolean {
    let node: TrieNode | undefined = trieRoot;
    for (const ch of s) {
      node = node?.children.get(ch);
      if (node === undefined) return false;
    }
    return true; // path exists — word or extendable prefix
  }

  const EDITS2_MAX_TOKEN_LEN = 9; // longer tokens rely on L1 + L3 (maxDist 3)
  const EDITS2_OPS_BUDGET = 12_000; // emergency brake on pathological tokens

  const knownFreq = (s: string): number | null => {
    const n = normalizeThaiWord(s);
    const f = dict.get(n);
    if (f !== undefined) return f;
    return userDict.has(n) ? 10_000 : null;
  };

  function* editOps(t: string): Generator<{ s: string; weight: number }> {
    // insertion — runs to t.length INCLUSIVE: appending after the final char
    // is the single most common Thai typo class (dropped final ี/่/้/ิ)
    for (let i = 0; i <= t.length; i += 1) {
      for (const c of INS_ALPHABET) {
        yield { s: t.slice(0, i) + c + t.slice(i), weight: 1.0 };
      }
    }
    for (let i = 0; i < t.length; i += 1) {
      const ch = t.charAt(i);
      // deletion
      yield { s: t.slice(0, i) + t.slice(i + 1), weight: 1.0 };
      // substitution — keyboard-adjacent candidates first (§5.2, cached order)
      for (const c of subOrderFor(ch)) {
        if (c !== ch) yield { s: t.slice(0, i) + c + t.slice(i + 1), weight: 0.8 };
      }
      // transposition
      if (i + 1 < t.length) {
        yield {
          s: t.slice(0, i) + t.charAt(i + 1) + t.charAt(i) + t.slice(i + 2),
          weight: 0.9,
        };
      }
      // tone/mark class: remove or swap (§5.2 weight 0.5)
      if (TONES.includes(ch) || MARKS.includes(ch)) {
        yield { s: t.slice(0, i) + t.slice(i + 1), weight: 0.5 };
        for (const tone of TONES) {
          if (tone !== ch) {
            yield { s: t.slice(0, i) + tone + t.slice(i + 1), weight: 0.5 };
          }
        }
      } else {
        // tone-add after a base char
        for (const tone of TONES) {
          yield { s: t.slice(0, i) + ch + tone + t.slice(i + 1), weight: 0.5 };
        }
      }
      // saraAm class (§5.2 weight 0.5)
      if (ch === SARA_AM) {
        yield { s: t.slice(0, i) + SARA_AM_DECOMP + t.slice(i + 1), weight: 0.5 };
        yield { s: t.slice(0, i) + SARA_I + t.slice(i + 1), weight: 0.5 };
      } else if (t.slice(i, i + 2) === SARA_AM_DECOMP) {
        yield { s: t.slice(0, i) + SARA_AM + t.slice(i + 2), weight: 0.5 };
      }
    }
  }

  function collectEdits(
    t: string,
    level: 1 | 2,
    seen: Map<string, { word: string; weight: number; via: SuggestionVia }>,
  ): void {
    const apply = (cands: { s: string; weight: number }[], via: SuggestionVia): void => {
      for (const c of cands) {
        if (c.s === t || c.s.length < 2) continue;
        const f = knownFreq(c.s);
        if (f === null) continue;
        const prev = seen.get(c.s);
        if (prev === undefined || prev.weight > c.weight) {
          seen.set(c.s, { word: c.s, weight: c.weight, via });
        }
      }
    };
    const intermediates: { s: string; weight: number }[] = [];
    for (const op of editOps(t)) {
      apply([op], level === 1 ? 'edits1' : 'edits2');
      if (level === 2) intermediates.push(op);
    }
    if (level === 2) {
      let budget = EDITS2_OPS_BUDGET;
      for (const m of intermediates) {
        if (budget <= 0) break;
        // §5.2 pruning: intermediates must be a trie prefix of some dict word
        const norm = normalizeThaiWord(m.s);
        if (!isTriePrefix(norm)) continue;
        for (const op of editOps(m.s)) {
          budget -= 1;
          if (budget <= 0) break;
          apply([op], 'edits2');
        }
      }
    }
  }

  function scoreCandidates(
    seen: Map<string, { word: string; weight: number; via: SuggestionVia }>,
    tokenLen: number,
  ): SpellSuggestion[] {
    const scored: SpellSuggestion[] = [];
    for (const cand of seen.values()) {
      const f = knownFreq(cand.word) ?? 1;
      // Length-similarity prior (DATA §5.4 errata #7): single-char length
      // differences are common typos (marks/one letter); 2+ char differences
      // are almost never the intended correction and are penalized steeply —
      // without this, two deletions into a 9× more frequent word win.
      const lenDiff = Math.abs(cand.word.length - tokenLen);
      const lenPenalty = lenDiff <= 1 ? 0.3 * lenDiff : 2.5 * lenDiff;
      scored.push({
        word: cand.word,
        score: Math.log(f / totalFreq) - cand.weight - lenPenalty,
        via: cand.via,
      });
    }
    scored.sort((a, b) => b.score - a.score || a.word.localeCompare(b.word));
    return scored;
  }

  function check(token: string): SpellResult {
    if (token.length < 2) return { flagged: false, confidence: 0, primary: null, alternates: [] };
    const normalized = normalizeThaiWord(token);
    if (dict.has(normalized) || userDict.has(normalized)) {
      return { flagged: false, confidence: 0, primary: null, alternates: [] };
    }

    // L0 — typos short-circuit (§5.1)
    const typoHit = typos.get(normalized) ?? typos.get(token);
    if (typoHit !== undefined) {
      return {
        flagged: true,
        confidence: 0.99,
        primary: { word: typoHit, score: 0, via: 'typos' },
        alternates: [],
      };
    }

    const seen = new Map<string, { word: string; weight: number; via: SuggestionVia }>();
    collectEdits(token, 1, seen);
    if (seen.size === 0 && token.length <= EDITS2_MAX_TOKEN_LEN) collectEdits(token, 2, seen);
    if (seen.size === 0) {
      // L3 — levenshtein sweep over the frequency shortlist
      const maxDist = Math.min(maxDistFor(token.length), 2);
      for (const w of shortlist) {
        if (damerauLevenshtein(normalizeThaiWord(token), w, maxDist) <= maxDist) {
          const prev = seen.get(w);
          if (prev === undefined || prev.weight > 1.0) {
            seen.set(w, { word: w, weight: 1.0, via: 'levenshtein' });
          }
        }
      }
    }

    const ranked = scoreCandidates(seen, token.length);
    if (ranked.length === 0) {
      return { flagged: false, confidence: 0, primary: null, alternates: [] };
    }

    const best = ranked[0] as SpellSuggestion;
    const second = ranked.length > 1 ? (ranked[1] as SpellSuggestion).score : best.score - 1.5;
    // §5.4 confidence — the spec's basePrior term is the ABSOLUTE-QUALITY
    // prior: a cheap structured edit on a genuinely frequent word that
    // preserves token length is worth flagging even against a near-tie
    // competitor (gap-only confidence suppressed obvious fixes like
    // สวัสด → สวัสดี whenever any other word scored within 0.1).
    const bestF = knownFreq(best.word) ?? 1;
    let basePrior = 0;
    if (best.via === 'edits1' || best.via === 'edits2') basePrior += 1.0;
    if (bestF >= 1000) basePrior += 1.0;
    else if (bestF >= 100) basePrior += 0.4;
    if (Math.abs(best.word.length - token.length) <= 1) basePrior += 0.5;
    const confidence = sigmoid(2 * (best.score - second) + basePrior);
    if (confidence < 0.6) return { flagged: false, confidence, primary: null, alternates: [] };

    return {
      flagged: true,
      confidence,
      primary: best,
      alternates: ranked.slice(1, 4),
    };
  }

  return { check };
}
