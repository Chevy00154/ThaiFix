# Task 2.6 — Pattachote TIS Verification Checklist (Human Sign-off)

> **Goal:** confirm that `src/engine/layout/pattachote.ts` (transcribed from
> Microsoft's Windows KBDTH1) matches the **official TIS 820-2538** layout —
> or document any divergence — before the v1.0 release gate (PRD M3/M4).
> Tooling: `scripts/diff-pattachote-tis.mjs`. Spec context: `4_DATA_MAPPING.md` §2.2 note.

## Why this matters

Windows KBDTH1 is the *de-facto* Pattachote implementation our users' machines
run, but TIS is the *standard* the layout claims to implement. If they differ,
we ship the TIS table (it's the standard) and note the Windows divergence in
code — or, if TIS is unobtainable, we record that limitation explicitly in the
PRD changelog rather than silently claiming compliance.

## Sources (in order of authority)

1. **TIS 820-2538 (มอก. 820-2538)** — official publication, Thai Industrial
   Standards Institute (TISI). Purchase/library access via tisilib.tisi.go.th
   or the TISI e-shop. The Pattachote table is the alternative-layout annex.
2. Cross-checks (secondary, non-authoritative): NECTEC keyboard-layout
   publications; Thai Wikipedia "แผนแป้นพิมพ์ปัตตะโชติ"; kbdlayout.info/KBDTH1
   (already used for the transcription).
3. If TIS cannot be obtained: record that in the PRD changelog with the date
   and attempt details; the Windows-derived table ships with an explicit
   caveat comment (already present in `pattachote.ts`).

## Procedure

- [ ] **1. Obtain** the official TIS 820-2538 table (or record unobtainability and skip to step 5).
- [ ] **2. Generate the draft transcription** (pre-filled from our tables so you *correct* rather than type 47 rows blind):
      ```
      npm run verify:tis -- --emit-draft
      ```
      This writes `scripts/tis-pattachote.json` with `"verified": false`.
- [ ] **3. Correct every cell** against the TIS PDF:
      - Each row = one physical key: `"key"`, `"base"` (unshifted), `"shift"`.
      - Exactly one character per cell; use `""` where TIS shows nothing.
      - Take care with look-alikes: ุ U+0E38 vs ู U+0E39, ิ U+0E34 vs ี U+0E35,
        ั U+0E31, ํ U+0E4D vs ำ U+0E33, ฺ U+0E3A.
      - Expect (per Windows) the known dual-position chars ั and _ — confirm
        TIS really places them twice, or fix the draft to whatever TIS shows.
      - Set `"verified": true` **only** after every cell is checked, and fill
        `"source"` with edition/page/figure + your name + date.
- [ ] **4. Run the diff and resolve:**
      ```
      npm run verify:tis
      ```
      - Exit 0 → match; go to step 5.
      - Exit 1 → each `✗` line shows TIS vs ours **with codepoints**. Fix the
        side that is wrong (per the decision rule below), then:
        - if the *table* changed → regenerate the golden tests
          (`npm run gen:layout-tests`) and update converter test vectors that
          reference changed keys → full gate run.
      - Repeat until exit 0.
- [ ] **5. Record the sign-off** in `1_PRD.md` → Changelog: date, source
      citation, result ("exact match" / "N diffs resolved: …" / "TIS
      unobtainable — shipping Windows-derived table with caveat"), and tick
      task 2.6 in `6_TASKS.md`.

## Decision rule when TIS ≠ Windows

| Situation | Action |
|---|---|
| TIS and Windows agree | Done — table stands. |
| They differ, TIS obtainable | Table follows **TIS**; add a comment in `pattachote.ts` noting the Windows divergence (users on Windows type via the OS layout — the converter maps *produced text*, so Windows divergence affects only what users produce, not our mapping correctness). |
| TIS unobtainable | Keep Windows-derived table; PRD changelog records the attempt + explicit caveat. Revisit at any later release. |

## Fail-safes built into the script

- A draft with `"verified": false` **cannot pass** (exit 3) — the table cannot
  confirm itself; `--allow-unverified` exists only for smoke-testing the tool.
- Missing source citation → treated as a diff (exit 1).
- Duplicate/malformed rows, keys missing from either side, and cross-layer
  dual-position chars are all surfaced with Unicode codepoints.

## Sign-off record (fill in)

```
Date:
Verifier:
Source: TIS 820-2538, <edition/page/figure>
Result: exact match | N diffs resolved (list) | unobtainable (caveat shipped)
Commits: <table-fix commit(s) if any>
```
