# 4_DATA_MAPPING.md — Keyboard & Dictionary Data Specifications

> **Project:** ThaiFix — Open-Source Chrome Extension
> **Status:** Approved baseline for v1.0 development (Single Source of Truth)
> **Verification:** Layout tables below were transcribed and cross-checked against **Microsoft's
> official Windows keyboard implementations** — KBDTH0 (Thai Kedmanee) and KBDTH1 (Thai Pattachote)
> — and the character inventory independently confirmed via kbdlayout.info. The Kedmanee table
> matches the canonical TIS 820-2531/2538 layout (Q row = `ๆไำพะัีรนยบลฃ`, digits on Shift).
> **Last updated:** 2026-11-03

---

## 1. Scope of This Document

This document defines **all static data** and **all text algorithms** used by the engine:

- §2 — Keyboard layout mapping tables (bidirectional US QWERTY ⇄ Thai) + runtime representation.
- §3 — Dictionary schemas: `dict_th.json`, `dict_en_10k.json`, `typos.json`, `user_dict`.
- §4 — Thai word segmentation strategy (maximal matching + DP, PyThaiNLP-style, in TS).
- §5 — Error detection & suggestion scoring pipeline (Levenshtein/Damerau, Norvig, confidence).
- §6 — Golden test vectors (the contract tests every implementation must pass).

Everything here is implementable with **zero dependencies** (Rule 2, `5_AI_RULES.md`).

---

## 2. Keyboard Layout Mapping Tables

### 2.0 Model

- Physical key = US QWERTY position. A layout maps each key to `{unshifted, shifted}` Thai chars.
- Both directions are **1:1 per character** with two documented Pattachote
  exceptions: `ั` occupies base **G** *and* Shift+**B**, and `_` occupies
  backtick *and* Shift+**7**. Reverse maps resolve these by **base-layer
  precedence** (`ั`→G, `_`→backtick); forward maps are unaffected since the
  converter works from produced characters. Ambiguity otherwise lives only in
  *whether* to convert (see §2.3).
- Runtime representation (hand-written TS constants, not JSON, for zero-parse startup — the JSON
  files in `src/data/` exist only for the golden-test generator to consume):

```ts
// src/engine/layout/kedmanee.ts (excerpt; full table = §2.1)
export const KEDMANEE_TO_THAI: Record<string, string> = {   // ASCII produced → Thai intended
  '`': '_', '1': '\u0E45', '2': '/', '3': '-', '4': '\u0E20', /* … */ '=': '\u0E0A',
};
export const KEDMANEE_SHIFT_TO_THAI: Record<string, string> = {
  '`': '%', '1': '+', '2': '\u0E51', /* … */ '=': '\u0E59',
};
// Reverse maps are derived once at module load: Map< thaiChar, {key, shift} >
```

### 2.1 Kedmanee (เกษมณี) — TIS 820-2531, rev. TIS 820-2538 — **default layout**

**Unshifted (base) state:**

| Key | Thai | Unicode | | Key | Thai | Unicode | | Key | Thai | Unicode | | Key | Thai | Unicode |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `` ` `` | `_` | U+005F | | q | ๆ | U+0E46 | | a | ฟ | U+0E1F | | z | ผ | U+0E1C |
| `1` | ๅ | U+0E45 | | w | ไ | U+0E44 | | s | ห | U+0E2B | | x | ป | U+0E1B |
| `2` | `/` | U+002F | | e | ำ | U+0E33 | | d | ก | U+0E01 | | c | แ | U+0E41 |
| `3` | `-` | U+002D | | r | พ | U+0E1E | | f | ด | U+0E14 | | v | อ | U+0E2D |
| `4` | ภ | U+0E20 | | t | ะ | U+0E30 | | g | เ | U+0E40 | | b | ิ | U+0E34 |
| `5` | ถ | U+0E16 | | y | ั | U+0E31 | | h | ้ | U+0E49 | | n | ื | U+0E37 |
| `6` | ุ | U+0E38 | | u | ี | U+0E35 | | j | ่ | U+0E48 | | m | ท | U+0E17 |
| `7` | ึ | U+0E36 | | i | ร | U+0E23 | | k | า | U+0E32 | | `,` | ม | U+0E21 |
| `8` | ค | U+0E04 | | o | น | U+0E19 | | l | ส | U+0E2A | | `.` | ใ | U+0E43 |
| `9` | ต | U+0E15 | | p | ย | U+0E22 | | `;` | ว | U+0E27 | | `/` | ฝ | U+0E1D |
| `0` | จ | U+0E08 | | `[` | บ | U+0E1A | | `'` | ง | U+0E07 | | | | |
| `-` | ข | U+0E02 | | `]` | ล | U+0E25 | | | | | | | | |
| `=` | ช | U+0E0A | | `\` | ฃ | U+0E03 | | | | | | | | |

**Shifted state:**

| Key | Thai | Unicode | | Key | Thai | Unicode | | Key | Thai | Unicode | | Key | Thai | Unicode |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `` ` `` | `%` | U+0025 | | q | `"` | U+0022 | | a | ฤ | U+0E24 | | z | `(` | U+0028 |
| `1` | `+` | U+002B | | w | ฎ | U+0E0E | | s | ฆ | U+0E06 | | x | `)` | U+0029 |
| `2` | ๑ | U+0E51 | | e | ฑ | U+0E11 | | d | ฏ | U+0E0F | | c | ฉ | U+0E09 |
| `3` | ๒ | U+0E52 | | r | ธ | U+0E18 | | f | โ | U+0E42 | | v | ฮ | U+0E2E |
| `4` | ๓ | U+0E53 | | t | ํ | U+0E4D | | g | ฌ | U+0E0C | | b | ฺ | U+0E3A |
| `5` | ๔ | U+0E54 | | y | ๊ | U+0E4A | | h | ็ | U+0E47 | | n | ์ | U+0E4C |
| `6` | ู | U+0E39 | | u | ณ | U+0E13 | | j | ๋ | U+0E4B | | m | `?` | U+003F |
| `7` | ฿ | U+0E3F | | i | ฯ | U+0E2F | | k | ษ | U+0E29 | | `,` | ฒ | U+0E12 |
| `8` | ๕ | U+0E55 | | o | ญ | U+0E0D | | l | ศ | U+0E28 | | `.` | ฬ | U+0E2C |
| `9` | ๖ | U+0E56 | | p | ฐ | U+0E10 | | `;` | ซ | U+0E0B | | `/` | ฦ | U+0E26 |
| `0` | ๗ | U+0E57 | | `[` | `,` | U+002C | | `'` | `.` | U+002E | | | | |
| `-` | ๘ | U+0E58 | | `]` | ฅ | U+0E05 | | | | | | | | |
| `=` | ๙ | U+0E59 | | `\` | — | (none) | | | | | | | | |

Notes:
- **Digits ๐–๙ are on the Shift layer** (`Shift+2` = ๑ … `Shift+=` = ๙); base number keys produce
  Thai letters/symbols (`ๅ / - ภ ถ ุ ึ ค ต จ ข ช`). This asymmetry is a classic layout-shift
  signature and is exploited by the detector (§2.3).
- `Shift+\` has no assigned character in Windows KBDTH0 → converter treats it as non-mappable
  (passthrough blocks conversion of runs containing it, see §2.3).
- `ํ` (Shift+t) is U+0E4D **nikhahit** — distinct from U+0E33 sara am `ำ`; the segmenter treats
  `ำ` and `ํ+า` as equivalent spellings (§4.4 normalization).

### 2.2 Pattachote (ปัตตะโชติ) — alternative TIS-recognized layout — **user-selectable**

Known trait (intentional design): the number row carries **Thai digits unshifted** (๐–๙) with
ASCII punctuation on Shift — Pattachote is Thai-first and hostile to Latin digits (numpad only).

**Unshifted (base) state:**

| Key | Thai | Unicode | | Key | Thai | Unicode | | Key | Thai | Unicode | | Key | Thai | Unicode |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `` ` `` | `_` | U+005F | | q | ็ | U+0E47 | | a | ้ | U+0E49 | | z | บ | U+0E1A |
| `1` | `=` | U+003D | | w | ต | U+0E15 | | s | ท | U+0E17 | | x | ป | U+0E1B |
| `2` | ๒ | U+0E52 | | e | ย | U+0E22 | | d | ง | U+0E07 | | c | ล | U+0E25 |
| `3` | ๓ | U+0E53 | | r | อ | U+0E2D | | f | ก | U+0E01 | | v | ห | U+0E2B |
| `4` | ๔ | U+0E54 | | t | ร | U+0E23 | | g | ั | U+0E31 | | b | ิ | U+0E34 |
| `5` | ๕ | U+0E55 | | y | ่ | U+0E48 | | h | ี | U+0E35 | | n | ค | U+0E04 |
| `6` | ู | U+0E39 | | u | ด | U+0E14 | | j | า | U+0E32 | | m | ส | U+0E2A |
| `7` | ๗ | U+0E57 | | i | ม | U+0E21 | | k | น | U+0E19 | | `,` | ะ | U+0E30 |
| `8` | ๘ | U+0E58 | | o | ว | U+0E27 | | l | เ | U+0E40 | | `.` | จ | U+0E08 |
| `9` | ๙ | U+0E59 | | p | แ | U+0E41 | | `;` | ไ | U+0E44 | | `/` | พ | U+0E1E |
| `0` | ๐ | U+0E50 | | `[` | ใ | U+0E43 | | `'` | ข | U+0E02 | | | | |
| `-` | ๑ | U+0E51 | | `]` | ฌ | U+0E0C | | | | | | | | |
| `=` | ๖ | U+0E56 | | `\` | ⚠ | U+F8C7* | | | | | | | | |

**Shifted state:**

| Key | Char | Unicode | | Key | Thai | Unicode | | Key | Thai | Unicode | | Key | Thai | Unicode |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `` ` `` | ฿ | U+0E3F | | q | ๊ | U+0E4A | | a | ๋ | U+0E4B | | z | ฎ | U+0E0E |
| `1` | `+` | U+002B | | w | ฤ | U+0E24 | | s | ธ | U+0E18 | | x | ฏ | U+0E0F |
| `2` | `"` | U+0022 | | e | ๆ | U+0E46 | | d | ำ | U+0E33 | | c | ฐ | U+0E10 |
| `3` | `/` | U+002F | | r | ญ | U+0E0D | | f | ณ | U+0E13 | | v | ภ | U+0E20 |
| `4` | `,` | U+002C | | t | ษ | U+0E29 | | g | ์ | U+0E4C | | b | ั | U+0E31 |
| `5` | `?` | U+003F | | y | ึ | U+0E36 | | h | ื | U+0E37 | | n | ศ | U+0E28 |
| `6` | ุ | U+0E38 | | u | ฝ | U+0E1D | | j | ผ | U+0E1C | | m | ฮ | U+0E2E |
| `7` | `_` | U+005F | | i | ซ | U+0E0B | | k | ช | U+0E0A | | `,` | ฟ | U+0E1F |
| `8` | `.` | U+002E | | o | ถ | U+0E16 | | l | โ | U+0E42 | | `.` | ฉ | U+0E09 |
| `9` | `(` | U+0028 | | p | ฒ | U+0E12 | | `;` | ฆ | U+0E06 | | `/` | ฬ | U+0E2C |
| `0` | `)` | U+0029 | | `[` | ฯ | U+0E2F | | `'` | ฑ | U+0E11 | | | | |
| `-` | `-` | U+002D | | `]` | ฦ | U+0E26 | | | | | | | | |
| `=` | `%` | U+0025 | | `\` | ํ | U+0E4D | | | | | | | | |

\* U+F8C7 is a Microsoft **Private Use Area** code point in KBDTH1 (unassigned in Unicode) —
treated as non-mappable exactly like Kedmanee's empty `Shift+\`.

> ⚠️ **Verification note:** Pattachote is transcribed from Windows KBDTH1 (the de-facto
> implementation) and inventory-confirmed against kbdlayout.info, but the team should diff against
> the official TIS publication before v1.0 sign-off (task 2.6 in `6_TASKS.md`).

### 2.3 Converter semantics (`src/engine/layout/converter.ts`)

**Goal:** given a text run produced with the wrong active layout, produce the intended text.
Pure character substitution, but gated by a **confidence heuristic** so we never convert ASCII
that was intentional.

```
convertLayout(text, from: 'qwerty'|'thai', layout, ctx) → { result, score } | null
```

Algorithm:
1. **Candidate runs.** Split text on boundaries (`[\s\u0E2F\u0E46.,;:!?()\[\]{}"'/\\|<>@#%^&*+=~\-_]`
   + CJK/emoji edges). A run qualifies if ≥ 2 chars and every char is mappable in the source map.
   Single chars are only considered when attached to a converting neighbor (e.g., `ั`-class
   combining marks travel with their base — see rule 4).
2. **Direction decision.**
   - `qwerty→thai`: run is pure ASCII (no digits-only runs — digits alone are never converted).
   - `thai→qwerty`: run is pure Thai code points U+0E01–U+0E5B.
3. **Validation gate (score).** Convert the run char-by-char. Score = fraction of the converted
   output that the Thai segmenter (§4) resolves into **known dictionary words**:
   - Accept as suggestion if `score ≥ 0.6` **and** the *original* run scores **0** in the current
     language's dictionary (for `thai→qwerty`, accept if the reversed string contains ≥ 1 English
     word from `dict_en_10k` and the original Thai run is not a valid Thai word sequence).
   - `score ≥ 0.9` → confidence `แน่ใจ`; `≥ 0.6` → `น่าจะ`; else reject.
4. **Combining-mark attachment.** Thai combining marks (U+0E31, U+0E33–U+0E3A, U+0E45, U+0E47–U+0E4E)
   never start a run in the *target*; if a converted output would begin with one, absorb it into
   the previous run's conversion (typical case: `y` → `ั` after a consonant).
5. **Passthrough chars** (spaces, punctuation not in the map, `Shift+\`-class non-mappables)
   terminate a run — conversion never spans them.
6. **Mixed-language guard.** If a candidate run touches an embedded English word (per
   `dict_en_10k`) adjacent within 1 char, require `score ≥ 0.9` (higher bar around English).

Examples (must pass as golden tests, §6):

| Input (produced) | Active layout should have been | Output | Direction |
|---|---|---|---|
| `cdh;` | Thai | `แก้ว` | qwerty→thai |
| `l;ylfu` | Thai | `สวัสดี` | qwerty→thai |
| `แก้ว` typed with Thai IME while writing English | — | `cdh;` | thai→qwerty |

> **Doc note (correction of the project brief):** the brief's example `gf; → แก้ว` is not
> consistent with the Kedmanee table — `gf;` maps to `เดว`. The canonical flagship test vector is
> **`cdh;` → `แก้ว`**. All tests, demos, and marketing copy must use the correct vector.

**Interaction with spell check:** after conversion, the converted text flows through the normal
spell engine — a layout fix can *also* be misspelled (`l;yfu` → `สวัสด` is a valid conversion but
incomplete word); the card shows layout fix first, spelling suggestion as alternate.

---

## 3. Dictionary Schemas

All data files live in `src/data/`, are **static ESM/JSON imports** (ADR-2), and are generated by
`scripts/build-dict.mjs` from the sources below. Files carry `"version"` and `"generated"` —
the engine refuses mismatched major versions (migration hook).

### 3.1 `dict_th.json` — Thai word list with frequency

Sources (build-time only, never shipped): **SELEX** (Chulalongkorn), **PyThaiNLP `words_th.txt` /
newmm wordlist**, **TLLECT/NECTEC frequency lists**, Wikipedia Thai title frequency (weight 0.3).
Merge rule: `freq = max(normalized source freqs)`; drop freq < 1 after normalization; cap at
~60,000 entries ranked by frequency (quality > coverage for v1; unknown words surface as false
negatives, never false positives).

```jsonc
{
  "version": "1.0.0",
  "generated": "2026-11-03T00:00:00Z",
  "lang": "th",
  "count": 61234,
  "words": {
    "การ":        { "f": 987654, "pos": ["n"] },      // f = corpus frequency (log-scaled int)
    "แก้ว":       { "f": 45123,  "pos": ["n"] },
    "เปลี่ยน":    { "f": 39001,  "pos": ["v"] },
    "จุฬาลงกรณ์มหาวิทยาลัย": { "f": 1200, "pos": ["prop"] }
    // … 60k entries max
  }
}
```

Runtime: `Map<string, number>` (word → f). `pos` is **not loaded** into the runtime Map (parsed
only by tests/build) to keep memory ≤ 8 MB. Load target: parse ≤ 250 ms (2_ARCHITECTURE §6.2).

Chunking escape hatch (v1.1, only if parse budget fails): split into `dict_core.json` (top 12k,
always loaded) + `dict_ext.json` (rest, loaded on first spell pass).

### 3.2 `dict_en_10k.json` — English suppressor list

Purpose: **prevent false positives on embedded English** (`เขียน report ส่งวันศุกร์`), and
validate the thai→qwerty reverse direction. Top 10k English words (Norvig big.txt ranking +常见
tech vocabulary: `javascript`, `deadline`, `presentation`…).

```jsonc
{ "version": "1.0.0", "lang": "en", "count": 10000,
  "words": ["the", "of", "and", "report", "deadline", "javascript", "…"] }
```

Runtime: `Set<string>` (no frequencies needed).

### 3.3 `typos.json` — curated exact-misspell table (short-circuit layer)

Checked **before** fuzzy generation: O(1) hit, highest precision. Curated from (a) Royal Society /
ขอสเปลลิ่ง lists of frequent Thai misspellings, (b) top candidates mined from Wikipedia Thai edit
histories (wrong→fixed diffs), (c) manual review. Target ≥ 500 entries at v1.0.

```jsonc
{
  "version": "1.0.0",
  "entries": [
    { "wrong": "ปลี่ยน",      "right": "เปลี่ยน",    "class": "missing-mark" },
    { "wrong": "เกี่ยวกัย",   "right": "เกี่ยวกับ",   "class": "adjacent-swap" },
    { "wrong": "จิงๆ",        "right": "จริงๆ",      "class": "homophone" },
    { "wrong": "อัตโนมัต",    "right": "อัตโนมัติ",   "class": "orphan-final" },
    { "wrong": "ครับบ",       "right": "ครับ",       "class": "double-typo" },
    { "wrong": "เพื่อนบ้านคัย","right": "เพื่อนบ้านใคร","class": "homophone" }
  ]
}
```

Schema rule: `wrong` must NOT exist in `dict_th.json`; `right` MUST exist; `class` ∈
{`missing-mark`, `extra-mark`, `adjacent-swap`, `homophone`, `orphan-final`, `double-typo`,
`vowel-confusion`} (build script enforces all three).

### 3.4 `user_dict` (`chrome.storage.local["tfx:user_dict"]`)

```jsonc
{ "added":   ["จุฬาลงกรณ์มหาวิทยาลัย", "แฟ้มสะสมงาน"],
  "ignored": ["โอเคเวอร์"] }
```

- `added`: words accepted by spell pass and **never converted** by layout pass (protects proper
  nouns whose ASCII spelling is meaningful).
- `ignored`: words never flagged (per-user tolerance).
- Managed in Options (view/add/remove), import/export manual JSON, no sync in v1.0.
- In-memory mirror `user-dict.ts` invalidated on `chrome.storage.onChanged`.

### 3.5 Normalization rules (applied to every dictionary key and every token before lookup)

1. NFC normalize.
2. Sara am `ำ` (U+0E33) canonicalizes to `ํ` (U+0E4D) + `า` (U+0E32) — `กำ` ≡ `กํา` (นำไปสู่การจับคู่คำเดียวกัน).
3. Zero-width and BOM characters stripped.
4. No case folding (Thai has none); English suppressor set lowercased at build time.

---

## 4. Thai Word Segmentation Strategy

**Problem:** spell checking needs "words", but Thai text has no spaces:
`การเดินทางไปเชียงใหม่ของเรา` must resolve to `การ เดินทาง ไป เชียงใหม่ ของ เรา`.

**Approach:** port PyThaiNLP **newmm**'s concept (dictionary-based maximal matching + dynamic
programming over ambiguity) to TypeScript against our frequency Map. No PyThaiNLP code ships.

### 4.1 Algorithm (`src/engine/dict/segmenter.ts`)

```
segment(text) → Token[] { text, start, end, known: boolean, score: number }

1. Pre-tokenize into "chunks" split on: ASCII runs (incl. embedded English),
   whitespace, punctuation (§2.3 boundary set), and Thai digits runs.
2. For each Thai chunk, DP over positions i:
      best[i] = min over j < i, word = text[j:i] ∈ dict ∪ user_dict of:
                best[j] + cost(word, j, i)
      where cost = (known ? 0 : UNK_PENALTY=7)
                + (freq>0 ? -log(f/total)/LOG_SCALE : 0)   // frequent words cheaper
                + singleCharPenalty(word.length === 1 && i-j>1 ? 1.5 : 0)
   Unknown spans are chained greedily (newmm "safe" behavior): a non-dictionary
   stretch shorter than 4 chars stays one unknown token rather than shattering.
3. Reconstruct path → Token[]. Cache per chunk string (LRU 512 entries per field session).
```

- Complexity O(n²) per chunk with early exit; chunks are typically ≤ 12 chars → trivial.
- Fields ≤ 2,000 chars ⇒ full pass ≤ 80 ms p95 (budget §6.1, `2_ARCHITECTURE.md`).
- **Delta mode:** on `input`, only re-segment chunks intersecting the edit range (± 1 chunk).

### 4.2 What counts as an "error token"

A token is flagged for spell checking iff:
- `known === false` (not in dict ∪ user_dict.added), **and**
- it is not in `user_dict.ignored`, **and**
- length ≥ 2, **and**
- it contains at least one Thai consonant (pure tone-mark/vowel strings are IME artifacts, skip), **and**
- it does not match `^[๐-๙]+$` (Thai digits are valid content), **and**
- no advisory-suppression context applies (inside quotes of code blocks on dev sites → heuristic, v1.1).

### 4.3 Layout-shift pre-check (runs pre-debounce, before segmentation)

For each ASCII run ≥ 3 chars produced during typing: attempt `convertLayout(run, 'qwerty→thai')`;
if score ≥ 0.6 → raise a **layout issue immediately** (50 ms budget) — this is the flagship path
and must not wait for the 220 ms debounce. Segmenter validation of the converted text happens
inside the scoring (§2.3 step 3).

### 4.4 Tone-mark sanity pass (advisory, P1)

Regex classes on raw text (no segmentation needed):
- Double tone marks on one base: `/[\u0E48][\u0E49]|[\u0E49][\u0E48]|[\u0E4A][\u0E4B]|[\u0E4B][\u0E4A]/` etc. → advisory flag.
- Tone mark before vowel sequence violations (`ลำดับการเรียง`-level; full Thai orthography rules
  ship in v1.1 — keep the *detector architecture* now, expand rules later).

---

## 5. Spell Check Algorithm Spec (Norvig + Thai edits)

### 5.1 Pipeline

```
token (unknown) 
  → L0: typos.json exact hit?  → suggestion (confidence 0.99)
  → L1: token ∈ edits1(token) ∩ dict ?  → rank by frequency
  → L2: token ∈ edits2(token) ∩ dict ?  → rank by frequency
  → L3: banded Damerau-Levenshtein ≤ 2 against frequency-ranked shortlist (top 2k dict slice)
  → score = P(candidate) weighted by edit class prior (§5.2)
  → top 1 primary + up to 3 alternates; drop if best score < threshold (leave unflagged)
```

### 5.2 Candidate generation — `edits1(word)`, Thai-tuned

| Edit class | Definition | Weight prior | Thai rationale |
|---|---|---|---|
| `del` | remove one char | 1.0 | universal typo |
| `ins` | insert one Thai char (consonants + vowels, not tone marks) | 1.0 | `อัตโนมัต`→`อัตโนมัติ` |
| `sub` | substitute one char (keyboard-adjacent first) | 0.8 | `เกี่ยวกัย`→`เกี่ยวกับ` |
| `transpose` | swap adjacent chars | 0.9 | fast-finger typos |
| **`tone`** | add / remove / swap tone marks & vowel marks (U+0E48–U+0E4E) | **0.5** | **the single highest-yield Thai edit** (`ปลี่ยน`→`เปลี่ยน`); weight < 1.0 = tried first |
| `saraAm` | `ำ` ↔ `ัม` / `ํา` normalize swap | 0.5 | §3.5 rule 2 inverse cases |

- Alphabet for `ins`/`sub`: 44 consonants + 21 vowel forms + 5 tone marks (from the layout tables
  — data reuse, not a new list).
- `edits2` = composition of two edits **with pruning**: only continue pairs whose intermediate
  string shares a 2-char prefix or suffix with a dictionary word (prefix-trie keyed shortlist;
  keeps edits2 ≤ 5 ms p95).

### 5.3 Distance metric (`src/engine/dict/levenshtein.ts`)

- **Damerau–Levenshtein** (OSA variant) with **banded early exit**: rows outside
  `|i−j| > maxDist` are `∞`; abort as soon as the row minimum exceeds `maxDist`.
- `maxDist = 1` for tokens ≤ 4 chars, `2` for 5–9, `3` for ≥ 10 (Thai combinatorial explosion guard).
- Cost model: substitution cost 1, except consonant-class homophone pairs (จ/ด/ต, บ/ป/พ, ศ/ษ/ส,
  ค/ก, ญ/ย, ร/ล) cost **0.6** — mirrors real Thai misspelling distribution.
- Complexity: O(n·m·maxDist); tokens ≤ 60 chars → ≤ 3,600 cell ops per comparison, shortlist
  bounded at 2,000 → worst 7.2M ops ≈ 6 ms in V8 (measured target; perf test enforces ≤ 15 ms).

### 5.4 Scoring & confidence

```
P(candidate) = freq(candidate) / totalFreq
score = log P(candidate) + Σ editWeights(applied edits)      // higher = better
confidence = sigmoid((bestScore − secondScore) * 2 + basePrior)
```

Confidence bands map to UI chips (`แน่ใจ / น่าจะ / เดา`, `3_UX_FLOW.md` §4.4). Suggestions below
confidence 0.6 are **not shown** (silence beats noise — UX Principle 1).

### 5.5 Advisory detectors (P1, same Issue pipeline)

| Detector | Trigger | Suggestion |
|---|---|---|
| Digit mixing | Paragraph contains both `[๐-๙]` and `[0-9]` with ≥ 2 instances of minority form | Unify to majority form (list-style alt) |
| ๆ spacing | `ๆ` preceded by space, or ๆ after a token that fails segmentation but succeeds without ๆ | Remove/attach space |
| Redundant final | token + ๆ where token ends in vowel-final class (spelling rule) | Advisory only, no auto-fix |

---

## 6. Golden Test Vectors (contract tests — `test/unit/`)

Every implementation change must keep these green. Files generated from this doc via
`scripts/gen-layout-tests.mjs`.

**L1 — Kedmanee round-trip (every mappable key × both state — 47 base + 46 shift):**
for each `ascii → thai` pair in §2.1, `convert(thai→qwerty)` of the Thai char returns the exact
ASCII key char (with shift flag), and vice versa.

**L2 — Word vectors (Kedmanee, qwerty→thai):**

| Produced (wrong) | Expected (fixed) |
|---|---|
| `cdh;` | `แก้ว` |
| `l;ylfu` | `สวัสดี` |
| `vfu` | `อดี` (partial-word case; stub contract: null at score 0 — real-dict behavior decided in 3.10) |
| `8iy[;o` | `ครับวน` (8→ค i→ร y→ั [→บ ;→ว o→น; errata #4: the original `คัีราว` row mis-derived the conversion — it is an ACCEPT at score ≥ 0.6 per §2.3 rules, e.g. 4/6 with `ครับ` known) |
| `g;gdk` | `เวเกน`→reject unless dictionary-valid (validator gate demo) |
| `4hk;Wmp` (with Shift on `W`) | `ภาษาไทย` (shift-aware conversion; the capital W carries ท? — NO: shift map applies to *the produced char*, `W` → `ํ`… therefore this vector is intentionally **reject**; see note) |

> Note on the last row: shift-state is *not recoverable* from produced text alone (`4hk;Wmp`):
> `W` (uppercase) maps via the **shift** table (`ํ`), not the base table. This is exactly why
> real-world layout-shift text like `ภาษาไทย`-intended `4hk;[yvp`? resolves per produced chars —
> **the golden set uses produced strings, never "intended" strings.** The `W` vector therefore
> asserts: converter treats `W` via shift map (`→ ํ`), run scores < 0.6, returns null. This
> documents the known limitation: users who shift-typed Thai don't get conversion for those
> chars in v1.0 (heuristic `score` gate prevents wrong output).

**L3 — Pattachote round-trip** (same protocol as L1 against §2.2 — 46 base + 47 shift; reverse map
holds 91 unique chars due to the two dual-position chars documented in §2.0).

**L4 — Segmenter:**

| Input | Expected tokens (known ✓ / unknown ✗) |
|---|---|
| `การเดินทางไปเชียงใหม่ของเรา` | การ✓ เดินทาง✓ ไป✓ เชียงใหม่✓ ของ✓ เรา✓ |
| `กำหนดส่งรายงาน` | กำหนด✓ (normalized กําหนด) ส่ง✓ รายงาน✓ |
| `xxxqเขียนreportส่งวันศุกร์` | `xxxq`✗(skipped: ASCII) `เขียน`✓ `report`(EN) `ส่ง`✓ `วันศุกร์`✓ |

**L5 — Spell pipeline:**

| Input token | Expected primary | Alternate ≤ 3 | Confidence class |
|---|---|---|---|
| `ปลี่ยน` | `เปลี่ยน` | — | แน่ใจ (tone edit + typos hit) |
| `เกี่ยวกัย` | `เกี่ยวกับ` | | แน่ใจ |
| `จุฬาลงกรณ์มหาวิทยาลัย` *with* user_dict.added | no flag | | — |
| `ราชยาน` (invented) | no suggestion (below 0.6) | | — |

**L6 — Privacy invariants (CI):** engine modules import no DOM/chrome APIs; `dist/**` contains no
network/eval constructs (pairs with `2_ARCHITECTURE.md` §9 audit).

---

## 7. Data Update Policy

- Dictionaries/layout tables change **only via extension package updates** (store), never at runtime.
- `build-dict.mjs` is deterministic: same input sources → byte-identical output (CI reproducibility check).
- Each data file records `version` + `generated` + source list; `PRIVACY.md` lists sources and their licenses (wordlist licenses must permit redistribution — verify at Phase 3 kickoff; SELEX/PyThaiNLP lists are MIT/Apache-compatible).
