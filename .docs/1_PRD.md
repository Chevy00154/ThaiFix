# 1_PRD.md — Product Requirements Document

> **Project:** Thai Grammarly (working title: **ThaiFix**) — Open-Source Chrome Extension
> **Status:** Approved baseline for v1.0 development (Single Source of Truth)
> **Owner:** Product / Lead Architect
> **Last updated:** 2026-11-03

---

## 0. Document Purpose

This document defines **what** we build and **why**. It is the arbiter for scope disputes.
The *how* lives in [`2_ARCHITECTURE.md`](./2_ARCHITECTURE.md), [`3_UX_FLOW.md`](./3_UX_FLOW.md),
and [`4_DATA_MAPPING.md`](./4_DATA_MAPPING.md). Task sequencing lives in [`6_TASKS.md`](./6_TASKS.md).

**Version convention:** any change to MVP scope, privacy guarantees, or success metrics requires
bumping the PRD version and noting it in the changelog at the bottom.

---

## 1. Vision Statement

> Thai writers deserve the same real-time writing assistance English writers get from Grammarly —
> **without ever sending a single character to a server.**

ThaiFix is a 100% client-side Chrome extension that fixes the three most common Thai typing
failures **at the point of typing**: wrong keyboard layout, misspelled Thai words, and
layout-shifted gibberish — across Gmail, Facebook, LINE Web, Google Forms, WordPress, and any
site with a standard text field.

**North-star metric:** number of accepted fixes per user per week (target: ≥ 25 for active users).

---

## 2. Problem Statement

Thai writing in browsers is broken in ways English-centric tools do not address. Three failure
classes dominate, each with distinct root causes:

### 2.1 Problem A — Keyboard Layout Shift ("พิมพ์ผิดเลย์เอาต์")

**Root cause:** Thailand's dual-layout reality. Users switch between Thai (Kedmanee) and English
(US QWERTY) layouts constantly. The OS-level IME toggle (`Alt+Shift` / `LeftShift+LeftAlt`) is easy
to miss — especially after unlocking the machine, in VMs, or on borrowed keyboards.

The user types Thai *intending Thai*, but the OS produces the QWERTY characters, yielding
pronounceable-looking gibberish:

| User intends | With Thai IME OFF, they type | Output on screen |
|---|---|---|
| สวัสดี | `l;yflu` | `l;yflu` |
| แก้ว | `cdh;` | `cdh;` |
| ภาษาไทย | `4hk;Wmp` (โดยประมาณ) | `4hk;Wmp` |

The reverse also happens: Thai IME left **ON** while typing English → `l;ylfu`-style accidents
inverted, e.g. intending `hello` yields `้ำ้นไ้น`.

**Why it hurts:** the gibberish is *character-perfect garbage* — no dictionary contains it, and
spell checkers flag the whole sentence. Fixing it manually means retyping with the correct layout,
one word at a time. Power users currently paste into online converters — a privacy-inappropriate,
flow-breaking detour (some of those converter sites log the text).

**Quantified impact (from community estimates & anecdotal surveys):**
- Among Thai office workers, layout-shift mistakes are the **#1 self-reported editing reason** for re-reading messages before send.
- Recovery cost: 5–20 seconds per incident, multiplied by dozens of incidents/day.

### 2.2 Problem B — Thai Spell Checking Gap

**Root cause:** Thai has **no inter-word spaces**. A sentence is one long string:
`การเดินทางไปเชียงใหม่ของเรา`. Every Western spell checker either (a) treats the whole string as
one unknown "word", or (b) does nothing. Thai-specific checkers exist but are desktop apps,
websites (paste-your-text = privacy risk), or paid products.

Common real error classes this PRD targets:

| Error class | Example (wrong → right) |
|---|---|
| Missing/extra tone mark | `เมื่อวาน` → `เมื่อวาน` class; e.g. `ปลี่ยน` → `เปลี่ยน` |
| Adjacent-key consonant swap | `เกี่ยวกัย` → `เกี่ยวกับ` |
| Vowel confusion (สระ) | `เชื่อมั่น` → `เชื่อมัน` variants |
| Homophone consonant misuse | `จิงๆ` → `จริงๆ`, `เพื่อนบ้านคัย` → `เพื่อนบ้านใคร` |
| Orphan/dropped character | `อัตโนมัต` → `อัตโนมัติ` |
| Double-typing artifacts | `ครับบ` → `ครับ` |

### 2.3 Problem C — Academic & Professional Formatting Friction

Target users repeatedly produce text where:
- Thai digits (๑๒๓) vs Arabic digits (123) get mixed inconsistently inside a document.
- The repetition mark ๆ is typed with a leading space or attached to the previous word incorrectly.
- English words embedded in Thai sentences (`deadline`, `case study`) trigger layout-shift errors
  *around* them, compounding Problem A.
- University formatting rules (e.g., thesis style guides) demand consistency the writer must
  eyeball manually.

> **v1.0 stance:** ThaiFix *detects and flags* formatting inconsistencies (digits mixing, ๆ spacing)
> as **advisory highlights**, and fixes Problems A & B **automatically**. Full grammar/style
> rewriting is out of scope (see §6).

### 2.4 The Privacy Constraint (a Problem in Itself)

Existing workarounds — paste-to-website converters, cloud grammar services — require sending the
user's text to third parties. For thesis drafts, HR documents, legal memos, and unpublished
content, this is unacceptable. **ThaiFix's baseline must be provably offline.** This is a product
feature, not an implementation detail (see §7).

---

## 3. Target Users & Personas

### Persona 1 — "Nattapong", 22, Engineering Senior Writing a Thesis
- **Context:** Writes in Google Docs + university portal text boxes; mixes English technical terms into Thai prose; edits at 1 AM with coffee.
- **Pain:** Layout shifts every time he alt-tabs from Overleaf (English) to Docs (Thai); thesis advisor circles misspelled Thai words by hand.
- **Needs:** Instant gibberish fix without retyping; silent operation; **zero chance his unpublished thesis leaves the laptop.**
- **Success:** His advisor stops commenting on spelling; he never opens a converter website again.

### Persona 2 — "Ploy", 27, Digital Marketer
- **Context:** Writes 30+ Facebook/Instagram captions, LINE messages, and ad copy daily; speed > perfection; works across many tabs.
- **Pain:** Typos published to thousands of followers; LINE Web messages sent before noticing gibberish; switching layouts mid-caption breaks flow.
- **Needs:** One-click fix on hover; tolerant of casual style (don't flag slang aggressively); works on Facebook composer (contenteditable).
- **Success:** Fewer "แก้ไขโพสต์" edits; faster caption throughput.

### Persona 3 — "Khun Malee", 41, HR / Office Administrator
- **Context:** Drafts company announcements, email in Gmail, forms in Google Forms; moderate typing speed; low technical confidence.
- **Pain:** Dreads sending official documents with spelling errors; doesn't understand (or trust) "cloud AI" tools; won't install anything that asks for many permissions.
- **Needs:** Dead-simple onboarding; an obvious on/off switch; minimal permission prompts; clear privacy statement in Thai.
- **Success:** Sends announcements without a colleague double-checking; recommends the extension to coworkers.

### Persona 4 — "Chai", 34, Freelance Content Creator (Secondary)
- **Context:** Ghost-writes blog posts and newsletters in WordPress/Ghost; bills by output.
- **Pain:** Client style guides demand consistent digit usage and correct ๆ usage; juggling 3 client dictionaries (brand names).
- **Needs:** Custom user dictionary per project; advisory flags for formatting consistency.
- **Success:** Fewer revision rounds; trusts flags enough to fix without verifying each one.

### Persona Summary Table

| | Nattapong | Ploy | Malee | Chai |
|---|---|---|---|---|
| Primary site class | Docs/academic portals | Social composers | Gmail/Forms | CMS editors |
| Dominant problem | A + B | A | B | C |
| Privacy sensitivity | Extreme | Moderate | High | High (client NDA) |
| Technical skill | High | Medium | Low | Medium |
| MVP priority | P0 | P0 | P0 | P1 |

---

## 4. MVP Scope (v1.0 — Must Have)

### F1. Auto Keyboard Layout Converter (Flagship, P0)
- Detects text typed with the **wrong active layout** (Thai intended on EN layout, and English intended on TH layout) inside any supported field.
- Conversion is a **pure client-side character remap** (see `4_DATA_MAPPING.md` §2): `cdh;` → `แก้ว`, and the reverse direction `สวัสดี` → `l;yflu`.
- Supports **Kedmanee** (TIS 820-2531/2538) and **Pattachote** layouts; user-selectable, Kedmanee default.
- Conversion confidence heuristic: a candidate run is only flagged if converting it yields **at least one dictionary-valid Thai word** (or a valid English word in reverse mode) and the original is dictionary-invalid. Configurable: Off / Suggest only / Auto-convert on hotkey. *(No silent auto-rewrite in v1.)*
- Manual trigger: select text (or place caret) → hotkey (default `Alt+Shift+K`) converts the targeted run; suggestion card offers 1-click fix as well.

### F2. Client-Side Dictionary Spell Check (P0)
- Bundled Thai word list with frequency data (`dict_th.json`, target ≤ 800 KB raw / ≤ 300 KB transferred, top ~40–60k words) — loaded once, cached by the browser, processed in-memory.
- Norvig-style candidate generation tuned for Thai: deletion/insertion/substitution/transposition over the Thai alphabet **plus tone-mark add/remove/swap as a first-class edit** (the highest-yield Thai edit), followed by frequency-ranked scoring.
- Exact-match "known typo" table (`typos.json`) short-circuits before fuzzy search (see `4_DATA_MAPPING.md` §3.2).
- Runs entirely in the content script; **no message round-trip per keystroke** (see `2_ARCHITECTURE.md` §4).
- English embedded words: v1.0 includes a compact English common-words list (top ~10k) purely to **suppress false positives** on mixed-language sentences (e.g., `เขียน report ส่งวันศุกร์`), not to spell-correct English.

### F3. Inline Error Highlights (P0)
- Non-destructive visual highlights (squiggly underline) rendered via **Shadow DOM / CSS Custom Highlight API** so the host site's CSS can neither see nor break them (see `3_UX_FLOW.md`).
- Color-coded by error class: layout-shift (blue), spelling (red), advisory formatting (green).
- Works in `<input>`, `<textarea>`, and `contenteditable` hosts; overlay positioning survives scroll, resize, and zoom.

### F4. 1-Click Replace (P0)
- Hover/click a highlight → suggestion card with primary fix + up to 3 alternates.
- `Enter` / click applies the fix; `Tab` applies and dismisses; `Esc` dismisses.
- Replacement must be **undo-safe**: uses the field's native undo stack (`execCommand('insertText')` path / `beforeinput`-compatible insertion) so `Ctrl+Z` restores the original text.
- "Ignore once" and "Add to dictionary" actions update the user's local dictionary only.

### F5. Extension Popup & Minimal Settings (P0)
- Master on/off; per-site on/off (allowlist/blocklist persisted in `chrome.storage.local`).
- Error-class toggles (layout converter on/off; spelling on/off; advisory on/off).
- Layout preference (Kedmanee / Pattachote).
- Theme: Auto / Light / Dark.
- Options page: user dictionary manager (view/add/remove/import/export JSON), keyboard shortcut reference, privacy statement, extension version.

### F6. Privacy Baseline (P0 — non-negotiable, see §7)
- 100% offline text processing; no network calls in the shipping baseline build.

### Advisory Flags (P1 — shipping in v1.0 if time allows, else v1.1)
- Mixed Thai/Arabic digit inconsistency in one paragraph (flag, suggest unifying to the dominant form).
- ๆ spacing: flagged when preceded by a space or attached to a multi-char word incorrectly.
- Excessive tone-mark patterns that are almost always wrong (`่้`, `๊๋` adjacency).

### Explicit MVP Acceptance Criteria

| # | Criterion (measurable) |
|---|---|
| A1 | Typing `cdh;` then triggering suggest produces `แก้ว` as the top suggestion on Gmail, Facebook, and a plain `<textarea>` test page. |
| A2 | `ปลี่ยน` (missing เ) in a textarea is underlined red within 300 ms of typing pause and accepts a 1-click fix that `Ctrl+Z` can undo. |
| A3 | With DevTools Network panel open and cache disabled, zero outbound requests originate from the extension during a full fix workflow. |
| A4 | All Spec tests in `4_DATA_MAPPING.md` §6 pass (layout tables round-trip). |
| A5 | Extension passes Chrome Web Store review with `host_permissions` justification and no remote-code violations. |
| A6 | Memory overhead ≤ 60 MB in a long-running Gmail session; no long tasks > 50 ms attributable to the extension during normal typing. |

---

## 5. Target Platforms & Compatibility Matrix (v1.0)

| Surface | Support | Notes |
|---|---|---|
| Chrome Desktop (Chromium ≥ 110) | ✅ Full | CSS Custom Highlight API needs ≥ 105; we set 110 as floor for stable `:has()`/API surface. |
| Edge Desktop (Chromium) | ✅ Works | Same engine; not a store target for v1. |
| Firefox | ❌ v1.0 | Highlight API support lagging; revisit post-v1. |
| Google Docs (canvas editor) | ❌ v1.0 | Text lives on canvas, not in DOM text nodes — architecturally incompatible (documented in `3_UX_FLOW.md` §8). |
| Gmail (contenteditable) | ✅ Target | Fixture-tested. |
| Facebook / LINE Web (contenteditable) | ✅ Target | Fixture-tested. |
| Plain `<input>` / `<textarea>` sites | ✅ Full | Core path. |
| `<input type=password>` | ❌ Never | Hard-blocked (see §7). |
| Mobile browsers | ❌ | Out of scope (§6). |

---

## 6. Out of Scope for v1.0

| Item | Rationale | Revisit |
|---|---|---|
| Mobile keyboard apps (Android/iOS) | Different product, different distribution; extension code unreusable | v3+ |
| Cloud LLM rewriting / "rewrite this sentence better" | Violates 100%-offline baseline; cost & privacy surface | v2 as **opt-in, clearly-labeled, bring-your-own-API-key** module — off by default, never for baseline features |
| Heavy local ML models (WangchanBERTa etc.) | 100s of MB download; latency; battery | v3+ via optional download |
| Full grammar reordering / word-choice engine (real "Grammarly for Thai" style rewrite) | Requires deep NLP; false-positive risk destroys trust | v2+ |
| PDF viewer annotation | Chrome's PDF viewer is not DOM-scriptable | — |
| Google Docs canvas editor | Canvas-rendered text, no DOM to annotate | v2+ if a viable hook emerges |
| Keylogging "smart learning" from all fields | Privacy anti-goal | Never |
| Syncing user dictionary across devices via cloud | Requires accounts/servers | v2 (via `chrome.storage.sync`, still offline-friendly, if quota permits) |
| Other IME layouts (Pattachote mobile variants, Manoonchai) | Manoonchai has a passionate user base but tiny share; layout table architecture makes adding it trivial | v1.1 (data-only addition) |

---

## 7. Privacy & Security Standards (Non-Negotiable Guarantees)

These are **product promises** made on the Chrome Web Store listing and README. Every engineering
decision must preserve them. Enforced by rules in `5_AI_RULES.md` (Rule 3) and audited in Phase 6.

### 7.1 The Five Guarantees

1. **G1 — 100% client-side baseline.** All text analysis, conversion, and replacement happen in
   the user's browser process. The v1.0 codebase contains **no `fetch()`/XHR/WebSocket calls to
   any external endpoint.** Verified by CI static check (no network API usage in `src/`) + manual
   DevTools audit (A3).
2. **G2 — Zero data retention.** No text, fragment, or keystroke is written to disk beyond
   `chrome.storage.local` keys defined in `2_ARCHITECTURE.md` §7 — which contain **settings and
   the user's own dictionary entries only, never free text.** Diagnostics buckets store counts,
   not content.
3. **G3 — No keystroke capture.** We attach listeners only to fields the user is actively editing,
   process the current field's value transiently in memory, and discard references on `blur`.
   We never register listeners on `document` for the purpose of capturing keystrokes outside
   editable fields, never hook `keydown` in password fields, and never persist buffer contents.
4. **G4 — Minimal permissions.** `storage` + content-script injection into user-text fields.
   No `tabs` read of arbitrary page content beyond focused editable regions, no `cookies`, no
   `webRequest`, no `identity`, no native messaging. Every permission is justified line-by-line in
   the Web Store listing.
5. **G5 — Explicit, revocable, per-site.** The user can switch ThaiFix off globally or per-site
   with one click, and see at a glance (popup) whether it is active on the current tab.

### 7.2 Security Standards

- **Manifest V3 compliance:** no remote-hosted code (CSP-compliant); all JS shipped in the package; static data files bundled.
- **Isolation:** all UI in Shadow DOM (closed-ish policy: open shadow root with scoped styles); extension never mutates host DOM except its own overlay host + undo-safe text insertion.
- **XSS discipline:** `innerHTML`/`outerHTML` assignment is **banned** inside the extension (ESLint `no-restricted-syntax`); user-suggestion strings render via `textContent` only. Site text is never injected into our DOM as HTML.
- **Password/secret fields:** hard blocklist — `input[type=password]`, `autocomplete=cc-*|current-password|new-password`, and any field inside `<form>` marked `data-tfx-block` are never observed, never read.
- **Dependency policy:** zero runtime npm dependencies in shipped code (Rule 2, `5_AI_RULES.md`); devDependencies pinned + lockfile committed; `npm audit` gate in CI.
- **Update safety:** dictionary/data updates ship as extension package updates via the Web Store only — never fetched at runtime.

### 7.3 Privacy UX Copy (must appear in Thai and English)

> **TH:** ThaiFix ประมวลผลข้อความทั้งหมดภายในเครื่องของคุณ ไม่มีการส่งข้อความ การกดปุ่ม หรือข้อมูลใดๆ ไปยังเซิร์ฟเวอร์ภายนอก — ตรวจสอบได้จากซอร์สโค้ด
> **EN:** ThaiFix processes everything on your device. No text, keystrokes, or analytics leave your browser — verifiable in our open-source code.

---

## 8. Non-Functional Requirements

| Category | Requirement |
|---|---|
| Performance | Layout conversion ≤ 50 ms p95 per suggestion; spell-check cycle ≤ 300 ms p95 including 220 ms debounce (budget details: `2_ARCHITECTURE.md` §6). |
| Footprint | Unpacked install ≤ 2 MB; ≤ 60 MB RAM steady-state; no startup blocking of page main thread > 10 ms. |
| Reliability | Extension errors must never break the host page: all content-script entry wrapped; global error sink reports to console with `tfx:` prefix. |
| Accessibility | Suggestion card: `role="status"` announcements, full keyboard operation, focus trap while open, honors `prefers-reduced-motion`. |
| Internationalization | UI strings in Thai + English via `locales/` (`_locales/th`, `_locales/en`); Thai is the primary display language. |
| Compatibility | Chromium ≥ 110; dark-mode sites and zoom 50–200% supported. |
| Open Source | MIT license; public GitHub repo; CI on every PR; `SECURITY.md` with a 72-hour acknowledgment policy. |

## 9. Success Metrics (Post-Launch)

| Metric | Target (90 days) | Instrumentation |
|---|---|---|
| Fix acceptance rate | ≥ 70% of shown suggestions accepted | Local counter, opt-in manual export only |
| Layout-shift suggestion latency | p95 ≤ 50 ms | Local perf marks |
| Spelling suggestion latency | p95 ≤ 300 ms | Local perf marks |
| Crash-free field sessions | ≥ 99.5% | Local error counter |
| Web Store rating | ≥ 4.5 ★ | Store |
| False-positive complaints | < 5% of reviews | Store review monitoring |

> **No automatic telemetry ships in v1.0.** All metrics counters are local; users may export a
> JSON diagnostics file from the Options page and attach it to GitHub issues voluntarily.

## 10. Release Milestones

| Milestone | Content |
|---|---|
| M0 — Docs frozen | This suite (`1–6`) committed; `.cursorrules` active. |
| M1 — Internal alpha | Phases 1–3 done (`6_TASKS.md`); engine usable on test fixture pages. |
| M2 — Beta | Phases 4–5 done; installable unpacked; 10–20 Thai testers recruited (students + office workers). |
| M3 — RC | Phase 6 QA matrix passed; store assets ready; privacy review sign-off. |
| M4 — v1.0 | Web Store published + GitHub tagged `v1.0.0`. |

---

## Changelog

| Version | Date | Change |
|---|---|---|
| 1.0 | 2026-11-03 | Initial baseline generated from Phase 0 directive. |
