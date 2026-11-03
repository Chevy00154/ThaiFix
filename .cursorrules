# 5_AI_RULES.md — Coding Rules & Guardrails for AI Agent

> **Project:** ThaiFix — Open-Source Chrome Extension
> **Audience:** AI coding agents (Cursor, ZCode, Claude, Copilot Workspace, …) and human reviewers.
> **Canonical copy:** this file. A byte-identical copy lives at the repo root as `.cursorrules`.
> **Last updated:** 2026-11-03

You are an AI software engineer working on ThaiFix. These rules override your defaults. When a
task conflicts with a rule, **stop and surface the conflict** — never silently deviate. The docs
in `.docs/` are the Single Source of Truth; re-read the referenced section before touching the
related code.

---

## Rule 1 — Strict Isolation: touch only what the task owns

**Statement:** During a task, modify **only** the files the task explicitly lists. Never
refactor, reformat, rename, or "improve" unrelated files — even if you notice problems.

- One task = one scope. The scope is defined by the checklist item in `.docs/6_TASKS.md` you are
  currently implementing (e.g., task `3.4` owns `src/engine/dict/spell.ts` + its test file).
- **Allowed reads:** anything (read liberally, understand context).
- **Allowed writes:** only files in the task's ownership row (table below) plus the test file for
  that unit. Anything else requires explicit user approval in the conversation *before* editing.
- Do not run repo-wide formatters, do not update `package.json` dependency versions unless the
  task says so, do not "fix" unrelated lint findings in files you merely open.
- If a task is impossible without touching an out-of-scope file, **stop, report the dependency,
  and ask** — that is a planning error, not license to expand scope.

| Task phase | Owns (may write) |
|---|---|
| 1 — Boilerplate | `manifest.json`, `package.json`, `tsconfig.json`, `esbuild.config.mjs`, lint configs, `src/shared/**`, CI files, skeletons of all entries |
| 2 — Layout converter | `src/engine/layout/**`, `scripts/gen-layout-tests.mjs`, `test/unit/layout.*.test.ts` |
| 3 — Dictionary engine | `src/engine/dict/**`, `src/engine/engine-facade.ts`, `scripts/build-{dict,typos}.mjs`, `src/data/*`, `test/unit/{segmenter,spell.*,levenshtein}.test.ts` |
| 4 — Overlay UI | `src/content/**`, `test/fixtures/**`, `test/integration/**` |
| 5 — Popup & options | `src/popup/**`, `src/options/**`, `_locales/**` |
| 6 — Release | `scripts/zip-release.mjs`, README/PRIVACY/store assets, CI release job — with explicit approval per file |

**Verification before finishing a task:** `git status` (or `git diff --name-only`) must show
exactly the owned files. List changed files in your completion report.

---

## Rule 2 — No External Dependencies: lightweight native JS only

**Statement:** Prefer standard, lightweight native JavaScript/TypeScript over frameworks and
libraries for all shipped code. The shipped bundle must contain **zero** npm runtime dependencies.

- **Banned in shipped code (`src/`, `dist/`):** React, Vue, Svelte, Angular, jQuery, lodash,
  dayjs/moment, Tailwind runtime/CDN, any polyfill service, any `node_modules` import resolved
  into the bundle.
- **Allowed in dev (`devDependencies` only):** TypeScript, esbuild, Vitest, ESLint, Prettier,
  Puppeteer/Playwright. Pin versions; commit the lockfile.
- Algorithms: implement natively (Norvig edits, Damerau–Levenshtein, maximal-matching segmenter —
  specs in `.docs/4_DATA_MAPPING.md` §4–5). Port the *idea*, write the *code*.
- Native platform APIs first: `Intl.Segmenter` is NOT acceptable for Thai word segmentation
  (dictionaries differ); use our spec'd segmenter. `structuredClone`, `ResizeObserver`,
  CSS Custom Highlight API are fine (they're platform, not deps).
- Any proposal to add a runtime dependency = stop and ask, with bundle-size and privacy impact.
- Bundle budget guard: code ≤ 250 KB; total unpacked ≤ 2 MB (`2_ARCHITECTURE.md` §6.2). CI fails
  the build on breach.

**Why:** extension store review favors auditable small packages; every dependency is a privacy
and supply-chain risk for a product whose core promise is "inspect us, we send nothing."

---

## Rule 3 — Privacy Guard: never log, store, or transmit captured text

**Statement:** Never log, store, or transmit captured keypresses, field text, selections, or any
fragment of user content — to console, to disk, to storage, or to any server. **This rule has no
exceptions for debug builds shipped to users.**

Concretely, forbidden everywhere in shipped code (`src/**`):

- ❌ `fetch()`, `XMLHttpRequest`, `WebSocket`, `EventSource`, `navigator.sendBeacon`,
  `chrome.runtime.sendNativeMessage`, dynamic `import()` of remote URLs, `<script src=http…>`.
- ❌ `console.log/warn/info/debug` with any value derived from field text, keystrokes, or
  suggestions. Logging **counts, types, and code paths is fine** (`tfx: spell pass tokens=42`).
- ❌ `chrome.storage.*` writes containing text, ranges, or suggestion strings. Storage schema is
  closed: only the keys in `2_ARCHITECTURE.md` §7.
- ❌ `eval`, `new Function`, `setTimeout(string)`, `innerHTML`/`outerHTML` assignment, or
  injecting site-derived text as HTML. User-visible strings render via `textContent` /
  `createElement` only.
- ❌ Listening on password/credit-card fields or reading their values — the blocklist in
  `3_UX_FLOW.md` §3.2 must be respected *before* any value read.
- ✅ Allowed: in-memory transient processing of the focused field's value (PRD G3), local perf
  counters (`tfx:stats` — numbers only), the first-run demo textarea (user-visible, static).

**Mechanical enforcement:** ESLint `no-restricted-syntax` bans + `scripts/privacy-audit.mjs`
scanning `dist/**` for banned constructs — both gate CI. If your code needs an exception, the
architecture is wrong; re-read `2_ARCHITECTURE.md` §4.

**Why:** this is the product's core promise (PRD §7, G1–G5). One `console.log(errorContext)`
containing a user's thesis sentence is a trust-breaking, store-rejecting incident.

---

## Rule 4 — Incremental Workflow: one task at a time, wait for verification

**Statement:** Implement exactly **one checklist task** from `.docs/6_TASKS.md` per turn, then
stop and wait for user verification before starting the next.

Per-task protocol:

1. **Read** the task + every doc section it references (task rows cite `PRD §`, `ARCH §`, `UX §`, `DATA §`).
2. **State the plan** in ≤ 5 bullets (files, approach, expected tests).
3. **Implement** within Rule 1 ownership.
4. **Self-verify:** run `npm test` (unit), `npm run lint`, `npm run audit:privacy`; for UI tasks,
   load `dist/` unpacked on `test/fixtures/*.html` and describe what you saw (or run the
   integration spec). Paste the actual output — never claim tests pass without showing them.
5. **Report:** changed files (Rule 1 check), what passed, what's known-incomplete, open questions.
6. **Stop.** Do not start the next checklist item, do not pre-implement "while I'm here".
   The user's reply (e.g., "ok", "next") is the gate.

Additional workflow constraints:

- Never mark a checklist item `[x]` yourself unless its DoD (defined in `6_TASKS.md` per phase)
  is met and verification output was shown. Checklist edits are part of the report, applied only
  after user confirmation.
- If a task reveals a spec bug (docs conflict with reality), **fix the docs first** (propose the
  edit, get approval), then code to the corrected spec. Docs and code never drift silently.
- Commits: only when the user asks; conventional-commit style
  (`feat(engine): norvig tone-mark edits (task 3.4)`); reference the task id.

---

## General Engineering Standards (apply on top of Rules 1–4)

- **TypeScript strict mode.** No `any` unless quarantined with a comment justifying it; no
  non-null `!` on DOM lookups that can be absent (hostile pages — `2_ARCHITECTURE.md` §1.4).
- **Fail-soft:** content-script errors disable the feature on that page, never crash the host
  page or show UI errors (`2_ARCHITECTURE.md` §8).
- **Performance budgets are tests,** not vibes (`2_ARCHITECTURE.md` §6): convert ≤ 50 ms,
  spell pass ≤ 300 ms total. If your implementation is slower, optimize before moving on.
- **Thai correctness:** treat `ำ` ≡ `ํา` (§3.5), Thai combining marks can't start runs (§2.3.4),
  tone-mark edits are first-class (§5.2). Test with real Thai, not lorem ipsum.
- **Style:** match surrounding code; prettier formatting is authoritative; comments explain *why*
  (privacy/architecture decisions), never *what*.
- **Accessibility & i18n:** new UI strings go in `_locales/th` + `_locales/en` (Thai is primary);
  interactive elements are keyboard-reachable (`3_UX_FLOW.md` §6 map is the contract).
- **Git hygiene:** small commits per task; `main` protected; never force-push shared branches;
  never commit `dist/`, `node_modules/`, or local test artifacts.

---

## When Rules Conflict

Privacy (R3) > Isolation (R1) > Incremental (R4) > Dependencies (R2) > style preferences.
If any rule conflicts with the docs or with user instruction, surface it explicitly and pause.
