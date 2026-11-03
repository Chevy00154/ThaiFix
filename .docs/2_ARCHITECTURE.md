# 2_ARCHITECTURE.md — System Architecture & Tech Stack

> **Project:** ThaiFix — Open-Source Chrome Extension (Manifest V3)
> **Status:** Approved baseline for v1.0 development (Single Source of Truth)
> **Companion docs:** [`1_PRD.md`](./1_PRD.md) · [`3_UX_FLOW.md`](./3_UX_FLOW.md) · [`4_DATA_MAPPING.md`](./4_DATA_MAPPING.md) · [`5_AI_RULES.md`](./5_AI_RULES.md) · [`6_TASKS.md`](./6_TASKS.md)
> **Last updated:** 2026-11-03

---

## 1. Architectural Principles

1. **Privacy by construction.** Text never crosses a process boundary it doesn't have to. The
   hot path (typing → analysis → suggestion) runs **entirely inside the content script** of the
   tab where the user types. The service worker never sees text content. (PRD §7, G1–G3.)
2. **Hot path is local and synchronous.** No `chrome.runtime.sendMessage` on the keystroke path.
   Message passing is reserved for lifecycle, settings, and state — not per-keystroke work.
3. **Zero runtime dependencies.** No React/Vue/jQuery/PyThaiNLP in shipped code. Pure
   TypeScript compiled to plain ES modules. (Rule 2, `5_AI_RULES.md`.) PyThaiNLP's *algorithms*
   are ported to TS; its *code* is not shipped.
4. **The host page is hostile.** Assume broken z-indexes, aggressive CSS resets, monkey-patched
   native APIs, framework re-renders (React/Vue controlled inputs). Our code must be fail-soft:
   any extension error disables itself on that page, never breaks the page.
5. **Budgeted performance.** Every hot-path function has a latency budget (§6) with a test.

---

## 2. Tech Stack (Locked for v1.0)

| Layer | Choice | Rationale |
|---|---|---|
| Platform | Chrome Extension **Manifest V3** | Required by Web Store; service-worker model. |
| Language | **TypeScript 5.x**, `strict: true`, compiled to ES2022 | Type safety for mapping tables & engine APIs; zero runtime cost after `tsc`/`esbuild` emit. |
| Runtime deps | **None** (0 npm packages in shipped bundle) | Footprint, auditability, privacy (no vendored telemetry). |
| Build | `tsc` for typecheck + **esbuild** (devDependency) for bundling content script per-entry | Fast, minimal, produces dependency-free IIFE/ESM output. |
| Styling | Hand-written CSS design tokens compiled into a single `overlay.css` injected into the Shadow root; **Tailwind utility classes optional at build time only** (generated CSS is extracted and inlined — no CDN, no runtime JIT; CDN is CSP-illegal in MV3) | Scoped, leak-proof styling (PRD F3). |
| Testing | **Vitest** (unit, engine), **Puppeteer/Playwright** (integration on fixture pages), `tsc --noEmit` + ESLint + Prettier in CI | Deterministic, fast, no license cost. |
| Lint gates | ESLint with `no-restricted-syntax` bans (`fetch`, `XMLHttpRequest`, `WebSocket`, `innerHTML`, `eval`, `Function`, `import(` dynamic of remote) | Enforces Privacy Guard mechanically (PRD §7.2). |

**Browser floor:** Chromium **≥ 110** (per PRD §5). Uses: CSS Custom Highlight API (≥ 105),
ES2022 output (≥ 94), `structuredClone` (≥ 98), `MutationObserver`, `ResizeObserver` (≥ 64).

---

## 3. Manifest V3 Specification

`manifest.json` (authoritative schema; fields annotated):

```jsonc
{
  "manifest_version": 3,
  "name": "ThaiFix — แก้พิมพ์ผิดภาษาไทย",
  "short_name": "ThaiFix",
  "version": "1.0.0",                    // semver; store build adds no suffix
  "description": "แก้คีย์บอร์ดเพี้ยนและพิมพ์ผิดภาษาไทยแบบเรียลไทม์ ประมวลผลในเครื่อง 100%",
  "minimum_chrome_version": "110",
  "default_locale": "th",
  "icons": { "16": "assets/icons/16.png", "32": "assets/icons/32.png",
             "48": "assets/icons/48.png", "128": "assets/icons/128.png" },

  // The ONLY permissions requested. No "tabs", no "webRequest", no "nativeMessaging".
  "permissions": ["storage"],

  // Needed so content scripts run in every frame (iframes contain editors).
  // Justified per-site-class in the store listing (PRD §7.2 G4).
  "host_permissions": ["http://*/*", "https://*/*"],

  "background": { "service_worker": "src/background/service-worker.js", "type": "module" },

  "content_scripts": [
    {
      "matches": ["http://*/*", "https://*/*"],
      "js": ["src/content/content-main.js"],       // esbuild-bundled IIFE-ish ESM, includes engine + data imports
      "run_at": "document_idle",                    // never block page load (PRD §8)
      "all_frames": true,                           // editors live in iframes (Forms, CMSs)
      "match_about_blank": true
    }
  ],

  "action": {
    "default_popup": "src/popup/popup.html",
    "default_icon": { "16": "assets/icons/16.png", "32": "assets/icons/32.png" },
    "default_title": "ThaiFix"
  },

  "options_ui": { "page": "src/options/options.html", "open_in_tab": true },

  "commands": {
    "convert-selection": {                    // F1 manual trigger
      "suggested_key": { "default": "Alt+Shift+K" },
      "description": "Fix keyboard layout of the current word/selection"
    },
    "_execute_action": { "suggested_key": { "default": "Alt+Shift+T" } }
  },

  // Nothing is exposed to the page. No web_accessible_resources in v1.0
  // (overlay is built from extension-internal CSS/JS, not page-loadable assets).
  "web_accessible_resources": [],

  "content_security_policy": {
    "extension_pages": "script-src 'self'; object-src 'self'; connect-src 'self'"
  }
}
```

**Component responsibilities (MV3):**

| Component | Lifetime | Responsibilities |
|---|---|---|
| `background/service-worker.js` | Ephemeral (wake on event) | Install/update flow (`onInstalled` → first-run defaults); settings cache & broadcast; badge state per tab; `commands.onCommand` relay (convert-selection → active tab content script); **never touches text content**. |
| `content/content-main.js` | Page lifetime, per frame | Field discovery & monitoring (`3_UX_FLOW.md` §3); layout conversion engine; spell-check engine; overlay UI (Shadow DOM); local per-field state. Owns the entire hot path. |
| `src/popup/*` | On popup open | Master/site toggles, class toggles, layout choice, theme, quick stats; reads/writes settings only. |
| `src/options/*` | On page open | User dictionary manager, import/export, shortcut help, privacy statement, diagnostics export. |
| Data modules (`src/data/*.json`) | Static imports into content script | Layout maps, dictionary, typos. Parsed once per frame, memoized. |

---

## 4. Communication Flow (Async Message Passing Architecture)

### 4.1 Hot path — NO messaging (critical design decision)

```
┌────────────────────────────────────── ONE PAGE / ONE CONTENT SCRIPT ─────────────────────────────────────┐
│                                                                                                          │
│  keydown/input ──► FieldMonitor ──► debounce 220ms ──► Segmenter ──► SpellEngine ──► SuggestionStore     │
│      (user)         (target el)         (idle)          (4_DATA §4)      (4_DATA §3)        │            │
│                                                                    ▲                      │            │
│  [layout-shift quick path] convert() ≤ 50ms ───────────────────────┘                      ▼            │
│  (runs inline, pre-debounce, on suspicious runs)                              OverlayRenderer (Shadow)  │
└──────────────────────────────────────────────────────────────────────────────────────────────────────────┘
```

All text analysis (conversion, segmentation, spell candidates, scoring) executes **inside the
content script**, with dictionaries imported statically at bundle time. Rationale: a
`sendMessage` round-trip per keystroke adds 1–10 ms+ SW cold-start risk and violates the 50 ms
layout budget (§6). The service worker is *structurally incapable* of seeing user text — which
turns Privacy G1–G3 into architecture, not just policy.

### 4.2 Control-plane messages (content ⇄ service worker ⇄ popup/options)

Typed message envelope (`src/shared/messages.ts`):

```ts
export interface Msg<T = unknown> { type: MsgType; payload?: T; requestId?: string }
export type MsgType =
  | 'GET_SETTINGS' | 'SETTINGS_UPDATED'      // popup/options ⇄ SW ⇄ content
  | 'SITE_STATE_QUERY' | 'SET_SITE_ENABLED'  // popup → SW → content applies instantly
  | 'COMMAND_CONVERT_SELECTION'              // SW (commands.onCommand) → active tab content
  | 'TAB_BADGE_UPDATE'                       // content → SW (counts only, no text)
  | 'CONTENT_HEARTBEAT';                     // content → SW on focus change (counts only)
```

| Flow | Trigger | Direction | Payload contains text? |
|---|---|---|---|
| First run defaults | `chrome.runtime.onInstalled` | SW → `storage.local` | ❌ |
| Settings read | Content script init (once) | content → SW → `GET_SETTINGS` | ❌ |
| Settings push | Any settings write | SW → `chrome.runtime.sendMessage(SETTINGS_UPDATED)` → all frames apply | ❌ |
| Per-site toggle | Popup switch | popup → `SET_SITE_ENABLED` → SW persists → broadcast → content enables/disables listeners | ❌ |
| Hotkey convert | `commands.onCommand('convert-selection')` | SW → `chrome.tabs.sendMessage(tabId, COMMAND_CONVERT_SELECTION)` | ❌ (content script already has the field) |
| Badge update | Fix applied / error count | content → `TAB_BADGE_UPDATE {tabId, count}` | ❌ counts only |
| Popup status | Popup open | popup → `SITE_STATE_QUERY` → SW responds from settings cache | ❌ |

**Failure semantics:** every `sendMessage` call is wrapped with `chrome.runtime.lastError`
handling; content script operates in *defaults mode* (all features on, Kedmanee) if the SW is
asleep — it **must never block waiting** on the SW.

### 4.3 Data flow inside the content script (layered)

```
FieldMonitor (focus/blur, composition, beforeinput)
   └─► TextExtractor  (normalizes <input>|<textarea>|contenteditable → {text, caret, wordRange})
         └─► EngineFacade
               ├─ LayoutConverter   (4_DATA §2)  — pure, stateless, O(chars)
               ├─ ThaiSegmenter     (4_DATA §4)  — memoized per string
               └─ SpellEngine       (4_DATA §3)  — typos table → dict hit → Norvig edits
                     └─► Issue[] {type, range, original, suggestion, alternates, confidence}
                           └─► OverlayRenderer  (3_UX §4–§6)  — Shadow DOM, Highlight API / mirror
                                 └─► ReplacementController (3_UX §7) — undo-safe insert
```

Strict rule: **`EngineFacade` has no DOM imports** (pure TS, unit-testable in Vitest/browserless).
`OverlayRenderer` has no engine logic. `ReplacementController` is the only module allowed to
mutate field values.

---

## 5. Directory Structure (Complete Tree)

```
grammarly-thai-ver/
├── .docs/                          # ← this documentation suite (SSOT)
│   ├── 1_PRD.md
│   ├── 2_ARCHITECTURE.md
│   ├── 3_UX_FLOW.md
│   ├── 4_DATA_MAPPING.md
│   ├── 5_AI_RULES.md
│   └── 6_TASKS.md
├── .cursorrules                    # AI coding rules (copy of 5_AI_RULES.md)
├── .github/
│   ├── workflows/ci.yml            # typecheck, lint, unit, build, privacy static-gate
│   ├── ISSUE_TEMPLATE/             # bug_report.md, feature_request.md
│   ├── CONTRIBUTING.md
│   ├── CODE_OF_CONDUCT.md
│   └── SECURITY.md
├── manifest.json                   # per §3
├── package.json                    # devDependencies only; scripts: dev, build, test, lint, zip
├── tsconfig.json
├── esbuild.config.mjs
├── eslint.config.mjs               # privacy bans (§2) + import boundaries
├── .prettierrc.json
├── .gitignore
├── LICENSE                         # MIT
├── README.md                       # TH first, EN second; privacy promise; store link
├── PRIVACY.md                      # store-review & repo-facing privacy policy (PRD §7)
├── scripts/
│   ├── build-dict.mjs              # wordlist+freq → src/data/dict_th.json (Node, dev-only)
│   ├── build-typos.mjs             # curated CSV → src/data/typos.json
│   ├── gen-layout-tests.mjs        # golden vectors from 4_DATA §6
│   ├── zip-release.mjs             # store package builder
│   └── privacy-audit.mjs           # CI gate: fail build on banned APIs in src/**
├── test/
│   ├── unit/                       # Vitest — pure engine tests
│   │   ├── layout.kedmanee.test.ts
│   │   ├── layout.pattachote.test.ts
│   │   ├── segmenter.test.ts
│   │   ├── spell.norvig.test.ts
│   │   └── replacement.undo.test.ts
│   ├── fixtures/                   # static pages for integration
│   │   ├── plain-forms.html        # input/textarea matrix
│   │   ├── contenteditable.html    # CE + nested shadow roots
│   │   ├── react-controlled.html   # controlled-input harness
│   │   └── gmail-like.html
│   └── integration/                # Puppeteer/Playwright specs
├── src/
│   ├── shared/
│   │   ├── messages.ts             # per §4.2
│   │   ├── settings.ts             # Settings type + defaults + migrate()
│   │   ├── types.ts                # Issue, Suggestion, FieldKind, SiteState
│   │   └── log.ts                  # `tfx:`-prefixed console sink (debug-flag gated)
│   ├── engine/                     # PURE TS — no DOM, no chrome.* (CI-enforced)
│   │   ├── layout/
│   │   │   ├── kedmanee.ts         # per 4_DATA §2.1
│   │   │   ├── pattachote.ts       # per 4_DATA §2.2
│   │   │   └── converter.ts        # confidence heuristic + run detection
│   │   ├── dict/
│   │   │   ├── dict-loader.ts      # JSON → Map, lazy chunks
│   │   │   ├── segmenter.ts        # maximal matching + DP (4_DATA §4)
│   │   │   ├── spell.ts            # Norvig + Thai edits (4_DATA §3.3)
│   │   │   ├── levenshtein.ts      # banded, early-exit (4_DATA §3.4)
│   │   │   └── user-dict.ts        # in-memory mirror of storage user_dict
│   │   └── engine-facade.ts        # check(text, ctx) → Issue[]
│   ├── content/
│   │   ├── content-main.ts         # entry; init order; error fail-soft wrapper
│   │   ├── field-monitor.ts        # focusin/focusout, composition, beforeinput
│   │   ├── text-extractor.ts       # el → {text, caret, ranges}; el kind detection
│   │   ├── replacement.ts          # undo-safe set (native setter + InputEvent)
│   │   └── overlay/
│   │       ├── overlay-host.ts     # custom element <tfx-overlay>, shadow root
│   │       ├── highlight.ts        # CSS Custom Highlight API registry wrapper
│   │       ├── mirror.ts           # ghost-field geometry for <input>/<textarea>
│   │       ├── tooltip.ts          # suggestion card (3_UX §6)
│   │       └── overlay.css         # design tokens (3_UX §9)
│   ├── background/
│   │   └── service-worker.ts       # per §3 responsibilities
│   ├── popup/
│   │   ├── popup.html / popup.ts / popup.css
│   ├── options/
│   │   ├── options.html / options.ts / options.css
│   └── data/
│       ├── kedmanee.json           # generated-checked from engine/layout/*.ts golden tests
│       ├── pattachote.json
│       ├── dict_th.json            # §4_DATA 3.1 (≤800 KB raw)
│       ├── dict_en_10k.json        # false-positive suppressor (~60 KB)
│       └── typos.json
├── _locales/
│   ├── th/messages.json            # primary UI language
│   └── en/messages.json
└── assets/
    └── icons/ (16/32/48/128.png)   # original artwork, MIT
```

**Import boundary rule (CI-enforced):** `src/engine/**` must not import from
`src/content/**`, `src/background/**`, or reference `chrome.*` / `document` / `window`.

---

## 6. Performance Budget (Hard Limits)

Measured on a mid-range 2020 laptop (4-core, 8 GB) in Chrome DevTools Performance panel; enforced
by Vitest perf tests (soft-warn) and integration tests (hard-fail on p95 breach).

### 6.1 Latency

| Operation | Budget | Notes |
|---|---|---|
| **Layout conversion** (`convert(run)`) | **≤ 50 ms p95**, ≤ 5 ms typical | Pure char-map; the 50 ms ceiling includes run detection + dictionary validation of the converted candidate. |
| Keystroke-to-highlight pipeline total | ≤ 300 ms p95 | = 220 ms debounce + ≤ 80 ms engine pass on a ≤ 2000-char field. |
| `SpellEngine.check` on 2,000 chars | ≤ 80 ms p95 | Segmentation memoized; ≤ 60 tokens checked per pass; only *changed* tokens rechecked (delta mode). |
| `convert-selection` hotkey (whole field, 2,000 chars) | ≤ 150 ms | One-shot; allowed a rare 16 ms GC amortization. |
| Suggestion card open (hover→visible) | ≤ 100 ms p95, 1 frame (≤ 16 ms) layout | Geometry cached per highlight. |
| Undo-safe replace | ≤ 30 ms | Synchronous execCommand/native-setter path. |
| Overlay repaint on scroll/resize | ≤ 16 ms/frame | `requestAnimationFrame`-coalesced; geometry from cached rects, no re-layout of host page. |

### 6.2 Cost ceilings

| Resource | Ceiling | Strategy |
|---|---|---|
| Extension RAM (per frame) | ≤ 30 MB; ≤ 60 MB total steady-state | Shared `Uint32Array`-free plain Maps; dictionary as `Map<string, number>` (≈ 5–8 MB for 60k entries); release per-field caches on blur. |
| Dictionary parse (first field focus) | ≤ 250 ms CPU | Static ESM import (streaming + browser HTTP cache); no top-level await. |
| Bundle size (unpacked) | ≤ 2 MB total | dict_th ≤ 800 KB; code ≤ 250 KB; icons ≤ 100 KB. |
| Main-thread long tasks caused by extension | 0 tasks > 50 ms | All engine passes chunked (≤ 40 tokens per task, `setTimeout(0)` yields). |
| MutationObserver | ≤ 1 instance per frame, debounced 150 ms | Only watches contenteditable mutations caused by *site* (to re-anchor highlights). |
| Listeners on host page | focusin, focusout, input, keydown (capture, field-scoped), scroll (window, rAF-throttled), resize (rAF-throttled) | Everything else polled-free. Idle: zero timers when no field focused. |

### 6.3 Debounce & scheduling policy

| Event | Policy |
|---|---|
| Typing in field | `input` → **220 ms trailing debounce** → engine pass. Layout-shift quick path (§4.1) runs pre-debounce on ≥ 3-char suspicious runs, throttled to 1 per 100 ms. |
| `beforeinput` deleteContent* | Cancel pending pass for deleted ranges immediately. |
| IME composition (`isComposing` / `compositionstart…end`) | Suspend all analysis; resume with 300 ms quiet after `compositionend`. (Prevents double-processing Thai IME input.) |
| Scroll/resize | Coalesce via rAF; recompute only visible-issue geometry. |
| Service worker wakeups | Batch badge updates; max 1 message per applied fix burst. |

### 6.4 Measurement instrumentation

`performance.mark()/measure()` pairs (`tfx:convert`, `tfx:spellpass`, `tfx:overlay`) compiled in
but **no-op by default** (enabled via popup "Diagnose mode"), so production has zero telemetry
output while devs/tests get real numbers. Perf tests assert on the measure API in test builds.

---

## 7. Storage Schema (`chrome.storage.local` — the ONLY persistence)

All keys are namespaced `tfx:`. **No key may ever hold user free text** (PRD G2).

```jsonc
{
  "tfx:settings": {
    "schemaVersion": 1,
    "enabled": true,
    "siteOverrides": { "docs.google.com": false, "example.com": true },  // allowlist/blocklist
    "features": { "layoutConvert": true, "spell": true, "advisory": false },
    "layout": "kedmanee",                 // "kedmanee" | "pattachote"
    "theme": "auto",                       // "auto" | "light" | "dark"
    "hotkey": { "convertSelection": "Alt+Shift+K" },
    "firstRunDone": false,
    "diagnose": false
  },
  "tfx:user_dict": {
    "added": ["จุฬาลงกรณ์มหาวิทยาลัย"],    // words to accept
    "ignored": ["โอเคเวอร์"]               // words to never flag again
  },
  "tfx:stats": { "fixesAccepted": 0, "byType": { "layout": 0, "spell": 0 } }  // counts only
}
```

- Settings writes go through `src/shared/settings.ts` (`load/patch/migrate`) — never raw.
- `user_dict` export/import (Options) produces JSON **selected by the user**, never automatic.
- Nothing is written to `chrome.storage.session` or `sync` in v1.0.

---

## 8. Error Handling & Fail-Soft Strategy

1. Content-script entry wrapped in try/catch — on init failure, log `tfx: disabled on this page`
   and **do not retry** (prevents infinite error loops on hostile pages).
2. Per-field operations guarded; a failing field (e.g., exotic editor) is blocklisted for the
   session in-memory.
3. `window.addEventListener('error')` in content scope: tag with `tfx:` prefix; never show UI.
4. SW: every event handler tolerates `chrome.runtime.lastError`; missing tabs are ignored.
5. Overlay: geometry failures (z-index wars, cross-origin iframe edges) degrade to "no underline"
   before ever risking wrong caret math — replacement only proceeds when the extracted range
   round-trip validates (extract → compute → re-extract check).

---

## 9. Build & Release Pipeline

| Step | Command | Output |
|---|---|---|
| Dev | `npm run dev` | esbuild watch → `dist/`, load unpacked from `dist/` |
| Test | `npm test` | Vitest unit + engine golden vectors (4_DATA §6) |
| Lint | `npm run lint` | ESLint (privacy bans + boundaries) + Prettier check |
| Privacy audit | `npm run audit:privacy` | CI gate: scans `dist/**` for `fetch(`, `XMLHttpRequest`, `WebSocket`, `eval`, `new Function`, remote `import` — build fails on any hit |
| Package | `npm run zip` | `releases/thaifix-<semver>.zip` (store-ready, manifest-validated) |
| CI | GitHub Actions | typecheck → lint → unit → integration (chromium) → audit → artifact |

Versioning: semver; `main` protected; release tags signed; store upload manual (Phase 6).

---

## 10. ADR Summary (Architecture Decision Records — condensed)

| # | Decision | Alternatives rejected | Why |
|---|---|---|---|
| ADR-1 | Analysis in content script, not SW | SW-centralized checking | Per-keystroke messaging latency + SW cold starts blow the 50 ms budget; SW seeing text violates privacy posture. |
| ADR-2 | Dictionaries via static ESM import | `chrome.storage` seeding; IndexedDB; fetch | Zero async on hot path; HTTP-cached; works in all frames with no extra plumbing. IndexedDB only if dict exceeds ~1 MB unpacked (v1.1 escape hatch). |
| ADR-3 | CSS Custom Highlight API for contenteditable; mirror-layer for `<input>/<textarea>` | Wrapping text in `<span>`s (mutates host DOM → breaks React/IME/Gmail); single mirror for all | Highlight API mutates nothing; controls can't be highlighted (no DOM), so mirror is the only correct geometry source there. |
| ADR-4 | `execCommand('insertText')` + native setter + `InputEvent` dispatch for replacement | Direct `el.value=` | Preserves native undo stack and fires framework-visible events (React controlled inputs). |
| ADR-5 | Vanilla TS + esbuild, zero runtime deps | React + Shadow wrapper; Svelte; jQuery | Rule 2 (footprint), auditability, CSP simplicity, bundle ≤ 250 KB code. |
| ADR-6 | Google Docs unsupported in v1.0 | Reverse-engineering canvas events | Fragile, ToS-gray, maintenance sink. PRD §5/§6. |
