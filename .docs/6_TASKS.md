# 6_TASKS.md — Granular Master Implementation Checklist

> **Project:** ThaiFix — Open-Source Chrome Extension
> **Usage:** Work strictly top-to-bottom inside a phase (phases have hard dependencies; tasks
> inside a phase are ordered). One task per turn — see Rule 4 in [`.cursorrules`](../.cursorrules)
> / [`5_AI_RULES.md`](./5_AI_RULES.md). Each task cites its spec sections:
> `PRD` = 1_PRD.md · `ARCH` = 2_ARCHITECTURE.md · `UX` = 3_UX_FLOW.md · `DATA` = 4_DATA_MAPPING.md.
> **Last updated:** 2026-11-03

**Working conventions**

- Agent report per task: files changed (must match Rule 1 ownership), verification output (real
  tool output, pasted), known gaps, next task id.
- A task may only be checked `[x]` after its verification line runs green **and** the user
  confirms. Phase exit requires its "Exit criteria" checklist all green.

---

## Phase 1 — Boilerplate & Manifest V3 Setup

**Goal:** installable unpacked skeleton that loads with zero errors and shows an empty popup.
**Exit criteria:** `chrome://extensions` loads `dist/` with no manifest warnings; popup opens;
`npm test` (1 trivial smoke test) + `npm run lint` + `npm run audit:privacy` all pass in CI.

- [x] **1.1** Initialize repo hygiene: `package.json` (devDeps only: typescript, esbuild, vitest, eslint, prettier), `tsconfig.json` (`strict`, ES2022, bundler resolution), `.gitignore` (`dist/`, `node_modules/`, `releases/`), `npm install` lockfile committed. *(ARCH §2, §9)*
- [x] **1.2** Author `manifest.json` exactly per ARCH §3 (permissions `storage` only, `host_permissions`, SW `type: module`, content script `document_idle` + `all_frames`, commands `Alt+Shift+K` / `Alt+Shift+T`, CSP). Validate with a manifest schema check.
- [x] **1.3** Create the directory tree from ARCH §5 (empty `src/**` folders with `.gitkeep` or placeholder modules that compile), plus `LICENSE` (MIT), `.github/` scaffolding (CONTRIBUTING, CODE_OF_CONDUCT, SECURITY, issue templates).
- [x] **1.4** Build pipeline: `esbuild.config.mjs` producing `dist/` (content bundle, SW, popup, options, static data copy); `npm run dev` watch mode; verify `dist/` loads unpacked in Chrome with zero console errors.
- [x] **1.5** `src/shared/settings.ts` — `Settings` type + defaults + `migrate()` per ARCH §7 storage schema; `src/shared/types.ts` (`Issue`, `Suggestion`, `FieldKind`, `SiteState`); `src/shared/messages.ts` typed envelope per ARCH §4.2; `src/shared/log.ts` (`tfx:` sink, debug-gated — no text values, Rule 3).
- [x] **1.6** Service worker skeleton (`src/background/service-worker.ts`): `onInstalled` → write default settings; `GET_SETTINGS` / `SETTINGS_UPDATED` / `SET_SITE_ENABLED` / `commands.onCommand` handlers with `lastError` guards. No text ever touches this file (add a comment contract).
- [x] **1.7** Content-script skeleton (`src/content/content-main.ts`): init try/catch fail-soft wrapper, `focusin`/`focusout` delegation logging field kind to console (debug-gated, no values). Verify it attaches on `test/fixtures/plain-forms.html`.
- [x] **1.8** Popup & options skeletons: `popup.html/ts/css` (static layout, reads settings via `GET_SETTINGS`, master toggle writes `SET_SITE_ENABLED`), `options.html/ts/css` (empty sections placeholder). Thai-first UI strings via `_locales/th|en/messages.json`.
- [x] **1.9** Quality gates: ESLint config with Rule 2/3 bans (`no-restricted-syntax`: fetch, XMLHttpRequest, WebSocket, eval, innerHTML, remote import) + import-boundary rule (`src/engine/**` may not import content/background/chrome); Prettier; `scripts/privacy-audit.mjs` dist scanner; wire `npm run lint` + `npm run audit:privacy`.
- [x] **1.10** CI: `.github/workflows/ci.yml` — typecheck → lint → unit → audit → build artifact on PR; branch protection note in CONTRIBUTING.
- [x] **1.11** Smoke test: Vitest setup + one test per entry module (imports resolve, pure functions callable). Paste green output as Phase 1 exit proof.

---

## Phase 2 — Auto Keyboard Layout Converter (Client-side Logic + Content Script)

**Goal:** `cdh;` → `แก้ว` conversion engine green-tested, wired into the content script behind a
hotkey + selection path, still without UI overlay.
**Exit criteria:** golden vectors DATA §6 (L1–L3) pass; on `plain-forms.html`, selecting `cdh;`
in a textarea and pressing `Alt+Shift+K` replaces it with `แก้ว` via the undo-safe path.

- [ ] **2.1** Encode layout tables: `src/engine/layout/kedmanee.ts` and `pattachote.ts` exactly per DATA §2.1/§2.2 (forward maps, shift maps, derived reverse maps at module load). Non-mappable entries (`Shift+\` Kedmanee, `\` Pattachote PUA) excluded by type design.
- [ ] **2.2** `scripts/gen-layout-tests.mjs` → generate exhaustive round-trip tests (every key × state, DATA §6 L1/L3) from the tables so typos can't hide. Run and paste output.
- [ ] **2.3** `src/engine/layout/converter.ts` — `convertLayout(text, from, layout, ctx)` per DATA §2.3: run splitting, direction decision, combining-mark attachment, mixed-language guard, `score` return; unit tests for score bands (0 / ≥0.6 / ≥0.9).
- [ ] **2.4** Dictionary validation stub for converter scoring: minimal `Map` built from a tiny fixture wordlist (real dict arrives Phase 3) + `score-as-Thai-words()` helper with clean interface so Phase 3 can swap the implementation without touching converter code.
- [ ] **2.5** `test/unit/layout.kedmanee.test.ts` + `layout.pattachote.test.ts` — golden word vectors DATA §6 L2 incl. the `W`-shift limitation vector and the reject cases (`8iy[;o`, `g;gdk`). Document expected `null` returns.
- [ ] **2.6** Layout data verification sign-off: diff Pattachote table against the official TIS publication (DATA §2.2 note); record result in PR changelog. *(Human task; agent prepares a diff script if asked.)*
- [x] **2.7** `src/content/replacement.ts` — Replacement Contract per UX §7: native setter + `InputEvent` for controls; `execCommand('insertText')` for contenteditable; extract→modify→re-extract validation; `test/unit/replacement.undo.test.ts` (undo restores original on fixtures).
- [x] **2.8** Wire `commands.convert-selection` (`Alt+Shift+K`): SW relays `COMMAND_CONVERT_SELECTION` to active tab; content script determines target run (selection → caret word → whole field fallback) and applies conversion via `replacement.ts`. Verify on `plain-forms.html` incl. `Ctrl+Z` behavior.
- [x] **2.9** Layout quick-path detector skeleton in content pipeline: on `input`, find ASCII runs ≥ 3 chars, call converter, stage `Issue{type:'layout'}` in a `SuggestionStore` (no UI yet — expose counts via debug log only). IME `isComposing` guard active (UX §2).
- [x] **2.10** Perf test: conversion of 2,000-char field p95 ≤ 150 ms; single-run convert ≤ 50 ms (ARCH §6.1). Add Vitest perf assertions with soft-warn thresholds.

---

## Phase 3 — Dictionary Engine & Spell Checking Algorithm

**Goal:** `ThaiEngine.check(text)` returns correct, budget-respecting issues for real Thai text.
**Exit criteria:** DATA §6 L4/L5 golden vectors pass; perf budget met; privacy audit green with
real dictionaries bundled.

- [x] **3.1** `scripts/build-dict.mjs`: fetch & merge source wordlists (SELEX / PyThaiNLP words_th / NECTEC freq / Thai Wikipedia titles) → normalized, freq-ranked, ≤ 60k entries `src/data/dict_th.json` per DATA §3.1; record licenses in PRIVACY.md; deterministic-output CI check. **Verify redistribution licenses before merging.**
- [x] **3.2** `src/engine/dict/dict-loader.ts`: static ESM import → `Map<string, number>` (drop `pos`), parse ≤ 250 ms test; chunked-load escape hatch stub (`dict_core`/`dict_ext`) behind a flag.
- [x] **3.3** `dict_en_10k.json` build + `Set<string>` loader (DATA §3.2) — suppressor + reverse-direction validator.
- [x] **3.4** `src/engine/dict/levenshtein.ts` — banded OSA Damerau-Levenshtein with early exit, Thai homophone cost classes (DATA §5.3); exhaustive small-alphabet unit tests (correct distances vs brute-force reference).
- [x] **3.5** `src/engine/dict/segmenter.ts` — maximal matching + DP per DATA §4.1: chunk pre-tokenizer, DP costs, unknown-span chaining, `ำ` normalization (§3.5), LRU cache; golden vectors L4 green.
- [x] **3.6** `src/engine/dict/spell.ts` — pipeline DATA §5.1: typos short-circuit (L0), `edits1` with Thai tone-mark/saraAm edit classes and weights (§5.2), pruned `edits2` with prefix-trie shortlist, frequency scoring, confidence sigmoid (§5.4); golden vectors L5 green incl. user_dict suppression.
- [x] **3.7** `scripts/build-typos.mjs` + seed ≥ 100 curated entries in `src/data/typos.json` (schema-enforced: wrong∉dict, right∈dict, class enum — DATA §3.3); grow to ≥ 500 target backlog note.
- [x] **3.8** `src/engine/dict/user-dict.ts` — in-memory mirror of `tfx:user_dict`, `chrome.storage.onChanged` invalidation; words respected by both spell + layout passes (DATA §3.4).
- [x] **3.9** `src/engine/engine-facade.ts` — `check(text, ctx) → Issue[]` composing segmenter → spell → advisory stubs; delta-mode recheck of changed chunks only (ARCH §4.3, DATA §4.2 flag rules); ensure zero DOM/chrome imports (boundary test).
- [x] **3.10** Swap Phase 2's stub dictionary validation to the real segmenter scoring; re-run converter vectors (L2) — expect `สวัสดี`/`แก้ว` accepts and reject-cases to stay rejected.
- [x] **3.11** Perf: spell pass on 2,000-char realistic Thai paragraph ≤ 80 ms p95; full keystroke-to-issues pipeline ≤ 300 ms p95 incl. 220 ms debounce (ARCH §6.1); long-task chunking per DATA §4.1 note. Paste performance panel output.
- [x] **3.12** Memory check: steady-state heap ≤ 60 MB with dictionary loaded in a long fixture session (ARCH §6.2); document heap snapshot numbers in task report.

---

## Phase 4 — Shadow DOM UI Overlay (Tooltip & Replacement)

**Goal:** full visual loop: highlights appear correctly on all field kinds, card applies fixes
safely, keyboard + mouse interactions work per spec.
**Exit criteria:** integration specs on all four fixture pages pass; highlights correct at zoom
67/100/150%; no host-page CSS interference (fixture includes hostile-CSS page).

- [x] **4.1** `src/content/overlay/overlay-host.ts` — `<tfx-overlay>` custom element, one per frame, shadow root with `all: initial` tokens (UX §4.1); z-index & pointer-events policy; append to `document.documentElement`.
- [x] **4.2** Design tokens `overlay.css` — palette exactly per UX §9 incl. dark variants; theme plumbing `data-theme` + `matchMedia` auto mode (UX §8).
- [x] **4.3** Highlight path for contenteditable: CSS Custom Highlight API registry wrapper (`highlight.ts`), class → `::highlight` styles, re-anchor via debounced MutationObserver (150 ms); zero DOM mutation assert (fixture DOM byte-identical before/after).
- [x] **4.4** Mirror path for `<input>`/`<textarea>` (`mirror.ts`): ghost field with font/padding/scroll sync, range rect extraction, squiggle placement w/ inline SVG wave (UX §4.2–4.3); sync on input/scroll/resize/zoom; teardown on focusout.
- [x] **4.5** Suggestion card (`tooltip.ts`) — anatomy, confidence chips, alternates list (max 3), position/flip/clamp logic, scroll-close (> 24px), card layer pointer-events (UX §4.4).
- [x] **4.6** Hit-testing & hover: `elementFromPoint` hit areas for Highlight ranges (padding ≥ 16px), hover solidify, 150 ms dwell auto-open, click-to-open (UX §5).
- [x] **4.7** Card actions wiring: `[ใช้คำนี้]`/alternate → `replacement.ts` (Phase 2) with caret restore; `[เพิกเฉย]` session-ignore; `[เพิ่มในพจนานุกรม]` → `user_dict` persist + live re-check; toast `แก้แล้ว — Ctrl+Z…` with reduced-motion suppression (UX §4.5, §5).
- [x] **4.8** Keyboard interactions — full UX §6 map: Enter apply, Tab cycle (trap) + Tab-Tab apply, Esc two-stage, ↑/↓, typing-closes-card, `Alt+Shift+K` global; card-layer-only capture listener (field typing never intercepted).
- [x] **4.9** A11y: `role="status"` `aria-live="polite"` announcement text (TH), focus trap while open, keyboard-only operation test, `prefers-reduced-motion` honored (UX §4.4, §8).
- [x] **4.10** Site-class hardening: run integration specs on `gmail-like.html` + `contenteditable.html` (nested shadow roots via `composedPath`) + `react-controlled.html` (controlled input stays controlled after our replace); hostile-CSS fixture (aggressive `* { all: unset }`, high z-index) — overlay unaffected.
- [x] **4.11** Empty/edge states per UX §11: no-issue silence, disabled state renders nothing, >60-char run skip, scroll-close, zoom fixtures (67/100/150%), long-paragraph stress (5k chars) with graceful chunked analysis.
- [x] **4.12** Perf: card open ≤ 100 ms p95 / 1-frame layout; overlay repaint on scroll ≤ 16 ms/frame (ARCH §6.1) — rAF coalescing verified in integration timings.

---

## Phase 5 — Extension Popup & Settings Page

**Goal:** complete, user-facing control surfaces; a non-technical user can enable/disable,
choose layout, manage their dictionary, and understand the privacy promise.
**Exit criteria:** every setting round-trips to content scripts live (no reload needed); options
flows work; locales complete; manual QA checklist of Phase 5 passes.

- [x] **5.1** Popup final UI: master toggle, per-site toggle (with current host display), feature toggles (layout/spell/advisory), layout select (Kedmanee/Pattachote), theme control, badge + "fixes this session" counter (local stats only) (PRD F5, ARCH §4.2).
- [x] **5.2** Live settings push: `SETTINGS_UPDATED` broadcast → content script hot-apply (listeners on/off, layout swap, theme swap) without page reload; verify on fixture.
- [x] **5.3** Site overrides UX: popup quick-toggle writes `siteOverrides`; blocklisted host → content script fully dormant; Google Docs host → unsupported banner (UX §11).
- [x] **5.4** Options — User Dictionary manager: list/add/remove `tfx:user_dict`, JSON import/export via file picker (explicit user action only, DATA §3.4), empty/validation states.
- [x] **5.5** Options — General: hotkey reference table (with `chrome://extensions/shortcuts` deep link), layout choice, theme, diagnose-mode toggle (enables perf marks, ARCH §6.4).
- [x] **5.6** Options — Privacy tab: render PRD §7.3 copy verbatim (TH+EN), link `PRIVACY.md`, permission justification list (G4) shown to the user.
- [x] **5.7** Options — Diagnostics export: local `tfx:stats` + perf marks → user-initiated JSON download (no auto telemetry, PRD §9); clear-data button.
- [x] **5.8** i18n sweep: every popup/options/card string through `_locales/th|en`; Thai copy review for tone (persona-appropriate, PRD §3); screenshot both locales.
- [x] **5.9** First-run flow: badge `1` after install → one-time micro-card on first field focus (10-min window) → popup wizard 3 steps with live demo textarea (`cdh;` pre-filled) (UX §10).
- [x] **5.10** Popup/options unit tests (Vitest + jsdom or component tests) for settings round-trip, import/export validation, and override precedence (global vs site).

---

## Phase 6 — Testing, Web Store Packaging, and GitHub Open-Source Release

**Goal:** ship v1.0.0 to the Chrome Web Store and tag the public GitHub release — with the
privacy audit trail a "no data leaves your browser" claim requires.
**Exit criteria:** QA matrix green, store package accepted, GitHub `v1.0.0` published.

### 6A — Testing

- [x] **6.1** Unit coverage gate: `src/engine/**` ≥ 90% lines/branches; all DATA §6 golden vectors in CI.
- [x] **6.2** Integration suite (Puppeteer/Playwright, headed chromium): fixture matrix (plain forms, contenteditable, react-controlled, gmail-like, hostile-CSS) × scenarios (type→highlight→fix→undo; hotkey convert; IME composition; site toggle; dark mode).
- [ ] **6.3** Manual QA matrix (documented `test/manual-qa.md`, executed on real accounts): Gmail compose, Facebook composer, LINE Web, Google Forms, WordPress editor, Canvas LMS text box — record pass/fail per PRD §5 targets; file issues for failures.
- [x] **6.4** Performance validation: ARCH §6 budgets re-measured on mid-range hardware; results table committed to `.docs/perf-results-v1.0.md`.
- [x] **6.5** Privacy audit trail: `npm run audit:privacy` clean on final `dist/`; DevTools network capture (cache disabled) during full workflow → zero outbound requests (PRD A3) — screenshot archived; storage dump contains only `tfx:` keys (G2).
- [x] **6.6** Edge/browser matrix: Chrome stable + beta, Edge; iframe-heavy sites; zoom levels; RTL-adjacent mixed text sanity.
- [ ] **6.7** Beta program: 10–20 Thai testers (personas PRD §3), feedback form, triage board; block/critical bugs fixed before RC.

### 6B — Packaging

- [x] **6.8** `scripts/zip-release.mjs`: store-ready zip from `dist/` (manifest sanity: version bump, no dev files, icons present); reproducible build note.
- [ ] **6.9** Store listing assets: name/description TH+EN (privacy promise verbatim), screenshots (≥ 5), promo tiles, category, single-purpose statement, `host_permissions` justification per PRD G4, privacy policy URL (GitHub PRIVACY.md).
- [ ] **6.10** Web Store submission (draft → review): respond to reviewer queries; record review id + outcome.

### 6C — Open Source Release

- [ ] **6.11** README (TH first, EN second): what/why, install, demo GIF (`cdh;`→`แก้ว`), privacy promise, layout support table, development setup, contributing pointer.
- [ ] **6.12** PRIVACY.md final (sources & licenses of dictionaries, guarantees G1–G5, audit trail links) — cross-checked with store listing.
- [ ] **6.13** Repo polish: issue templates triaged, `good first issue` labels, roadmap section in README pointing to PRD out-of-scope/v2 table, `.docs/` included in repo (SSOT public).
- [ ] **6.14** Release engineering: `v1.0.0` tag + GitHub Release notes (features, known limitations incl. Google Docs, `W`-shift limitation, checksums); post-install onboarding verified from a fresh profile.
- [ ] **6.15** Post-launch ops: feedback → issue workflow doc; maintenance policy (semver, data-only releases for dict/typos updates per DATA §7); assign maintainers.

---

## Dependency & Risk Notes

- **Hard order:** 2.1→2.5 (tables before converter), 3.1 licenses before any dict merge, 4.1 before 4.x, 5.2 before popup-level site toggles are trustworthy.
- **Top risks:** (1) Pattachote TIS diff (2.6) — data-only fix if wrong; (2) `execCommand` deprecation warnings — replacement contract has native-setter fallback and is Phase-2-tested; (3) dictionary license incompatibility — 3.1 gate exists; (4) Highlight API gaps on exotic editors — fail-soft + blocklist architecture bounds the blast radius.
- **Stretch (explicitly NOT in phases; park in backlog):** Manoonchai layout (data-only, PRD §6), advisory detectors polish (DATA §5.5) if P1 capacity remains in Phase 3/4.
