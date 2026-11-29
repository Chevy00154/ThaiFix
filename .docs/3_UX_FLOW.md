# 3_UX_FLOW.md — User Interface & Event Handling

> **Project:** ThaiFix — Open-Source Chrome Extension
> **Status:** Approved baseline for v1.0 development (Single Source of Truth)
> **Companion docs:** [`2_ARCHITECTURE.md`](./2_ARCHITECTURE.md) (component boundaries), [`1_PRD.md`](./1_PRD.md) (scope), [`4_DATA_MAPPING.md`](./4_DATA_MAPPING.md) (engine inputs)
> **Last updated:** 2026-11-03

---

## 1. UX Principles

1. **Invisible until useful.** No badge spam, no popups on page load, no first-paint flicker.
   First visible pixel of ThaiFix appears only when a fixable issue exists.
2. **Never steal the page.** Our UI lives in Shadow DOM; clicks land on the host page only when
   the user explicitly interacts with our card. Dismiss-first, act-second.
3. **One interaction to a fix.** Hover → card → Enter, or hotkey on selection. No multi-step
   dialogs for the 95% case.
4. **Fail quiet.** Unsupported field → do nothing. Broken geometry → no underline. Never show an
   error bubble in the user's content.

---

## 2. Field Lifecycle (Detection State Machine)

```
                    ┌────────────┐  focusin on editable   ┌───────────┐
  page load ──► IDLE ────────────────────────────────────────► │ OBSERVING │
                    └────────────┘                          └─────┬─────┘
                        ▲                 blocked field?          │ input / beforeinput
                        │                    └──► SKIPPED ──┐     ▼
                   focusout                        ▲    └► ANALYZING ──► ISSUES_SHOWN ◄──┐
                        │                          │            │  220ms debounce      │ re-anchor on
                        └── release caches ────────┘            │ IME composition →    │ site mutation
                                                                │ SUSPENDED (compose)  │ (150ms debounced
                                                                └──────────────────────┘  MutationObserver)
```

| State | Entry | Behavior |
|---|---|---|
| IDLE | Page load, after focusout | Zero timers, zero listeners beyond delegated `focusin` (capture). |
| OBSERVING | `focusin` on accepted field | Attach field-scoped `input`/`keydown` (capture); snapshot field kind; load geometry baseline. |
| ANALYZING | `input` (non-composing) | Debounced engine pass; layout quick-path may run immediately. |
| ISSUES_SHOWN | Engine returned ≥ 1 issue | Highlights + hit areas live; MutationObserver armed for contenteditable re-anchoring. |
| SUSPENDED | `compositionstart` / `isComposing === true` | All analysis halted; highlights frozen (not removed — flicker is worse); resume 300 ms after `compositionend`. |
| SKIPPED | Blocked field (§3.2) | Log once per field (debug only); never attach. |

---

## 3. DOM Injection & Targeting Strategy

### 3.1 What we monitor

**Accept** (per frame, via delegated capture listeners — never per-element at page load):

| Target | Accept condition |
|---|---|
| `<input>` | `type ∈ {text, search, url, tel, email}` (Thai text occurs in all of these) |
| `<textarea>` | always (if not read-only) |
| `contenteditable` | computed `contentEditable === 'true'` (walk up for `inherit`); includes `plaintext-only` |
| Inside **open** shadow roots | Recurse: `focusin` fires through retargeting; resolve `event.composedPath()[0]` to find the real editable inside widgets (design systems, web components) |
| `<iframe>` (same-origin per-frame scripts) | Handled natively because content scripts run `all_frames: true`; each frame manages its own overlay. Cross-origin frames need nothing special — the frame's own script handles its fields. |

### 3.2 What we hard-block (never observe, never read)

- `input[type=password]`
- `autocomplete` ∈ {`current-password`, `new-password`, `cc-number`, `cc-csc`, `cc-exp`, …any `cc-*`}
- `readonly` / `disabled` / `aria-readonly="true"` fields
- Fields with ancestor `[data-tfx-block]`, `[contenteditable="false"]`, or `<saml|license|legal>` markers (best-effort)
- **Site blocklist** matches (`tfx:settings.siteOverrides`) → monitor not even attached.

### 3.3 Site-class playbooks

| Site class | Reality | Strategy |
|---|---|---|
| Gmail compose (contenteditable div, React-ish) | Text nodes inside nested divs; heavy re-render on external DOM edits | Highlight API on text nodes only; replacement via `beforeinput`-compatible insert; **never** wrap page text nodes in spans; re-anchor via MutationObserver (150 ms debounce) |
| Facebook / LINE Web composers | contenteditable, occasional portals/overlays | Same as Gmail playbook; extra guard: skip fields inside `[role=dialog]` only if they match §3.2 blocks (dialogs are usually fine) |
| Google Forms / CMS admins | plain `<textarea>`/`<input>` | Core path; mirror-layer geometry |
| WordPress/Ghost editors | Mixed: TinyMCE = contenteditable iframe | Works because `all_frames: true`; mirror disabled in iframes with cross-origin docs (Highlight path only) |
| React/Vue controlled inputs | Value resets if we set `el.value` naively | ReplacementController uses native value setter + `input` event dispatch (see §7) |
| Google Docs | **Canvas-rendered text; no DOM text nodes** | Not supported v1.0 (PRD §5). Popup shows "ไม่รองรับบน Google Docs" when host is `docs.google.com` |

### 3.4 Framework collision rules

- We never call `preventDefault()` on `input`/`beforeinput` (except our own card key handling per §8).
- We never patch native prototypes (`HTMLInputElement.prototype`, …) — forbidden (hostile-page rule, `2_ARCHITECTURE.md` §1.4).
- Our overlay host `<tfx-overlay>` is appended to `document.documentElement` (not `body`) to dodge `body { position: relative }` resets; it carries `all: initial` as a CSS clean-room baseline inside the shadow.

---

## 4. UI Overlay Specifications — Shadow DOM Implementation

### 4.1 Structure

```
document.documentElement
└── <tfx-overlay>                        # custom element (one per frame), display:contents
    └── #shadow-root (open)
        ├── <style> overlay.css          # design tokens + components; 'all: initial' scoping
        ├── <div class="tfx-mirror-layer">   # geometry layer for <input>/<textarea>
        │     └── .tfx-ghost[data-field-id]   # mirror div replicating field text metrics
        └── <div class="tfx-card-layer">     # suggestion cards; positioned fixed
              └── <div class="tfx-card" role="status" aria-live="polite">…</div>
```

- **Open** shadow root (debuggability; page CSS cannot cross the boundary anyway once `all: initial` + our tokens apply).
- Host style: `position: fixed; inset: 0 auto auto 0; z-index: 2147483646; pointer-events: none;`
  — cards flip to `pointer-events: auto` only while open. We do **not** use `2147483647` (leave
  the ceiling to the site's own oddities and to DevTools).
- Single overlay host per frame reused for all fields (avoids host accumulation on SPAs).

### 4.2 Highlight rendering — two mechanisms

| Field kind | Mechanism | Why |
|---|---|---|
| `contenteditable` | **CSS Custom Highlight API**: `CSS.highlights.set('tfx-spell', new Highlight(...range))` + `::highlight(tfx-spell)` styles | Zero DOM mutation → React/IME/Gmail safe (ADR-3). Squiggle = `text-decoration: wavy underline` on the highlight pseudo. |
| `<input>` / `<textarea>` | **Mirror layer**: hidden div replicating the field (font, padding, border, `white-space: pre-wrap`, `overflow: hidden`, scroll sync) → range rects measured in mirror → translated to viewport coordinates under the field → absolutely-positioned squiggle `<i>` elements | Text controls have no paintable DOM ranges; Highlight API does not render inside them. |

Mirror sync triggers: `input`, `scroll` (field + window, rAF-throttled), `resize`
(`ResizeObserver` on the field), zoom (observed via the same), `focusout` (teardown).

### 4.3 Squiggle & color semantics

| Issue class | Token | Color (light) | Color (dark) | Render |
|---|---|---|---|---|
| Keyboard layout shift | `--tfx-c-layout` | `#2563EB` (blue 600) | `#60A5FA` (blue 400) | wavy underline 2px |
| Spelling | `--tfx-c-spell` | `#DC2626` (red 600) | `#F87171` (red 400) | wavy underline 2px |
| Advisory formatting | `--tfx-c-advisory` | `#059669` (green 600) | `#34D399` (green 400) | dotted underline 2px |
| Focus/hover state | `--tfx-c-focus` | solid underline + `background: color-mix(in srgb, var(--tfx-c-*) 12%, transparent)` | | |
| Card accent | `--tfx-c-accent` | follows issue class of the card | | border-left 3px |

Squiggle asset (mirror layer): inline `data:image/svg+xml` wave, `background-repeat: repeat-x`,
height 3px, bottom -1px of the measured rect — **computed once, token-colored at runtime**
(the SVG uses `currentColor`).

### 4.4 Suggestion card (tooltip) anatomy

```
┌──────────────────────────────────────────────┐
│ ● แก้เลย์เอาต์คีย์บอร์ด            [เ?] ✕ │   ← class label + confidence chip + close
│                                              │
│  cdh;  ➜  แก้ว                       ⏎     │   ← original → primary fix; ⏎ = Enter hint
│  ○ แก้วมั้ย                                   │   ← alternates (max 3), Tab cycles
│  ○ แก้วใจ                                    │
│                                              │
│  [ใช้คำนี้]  [เพิกเฉย]  [เพิ่มในพจนานุกรม]     │   ← Apply · Ignore once · Add to dictionary
│  Tab ใช้คำที่เลือก · Esc ปิด                 │   ← footer hints
└──────────────────────────────────────────────┘
```

- Width: `max-content` capped `min(320px, 90vw)`; padding 10px 12px; radius 10px;
  `box-shadow: 0 4px 16px rgb(0 0 0 / .18)`; font: `system-ui, 'Noto Sans Thai', sans-serif`, 14px.
- ARIA: `role="status"` `aria-live="polite"` announcing "พบข้อผิดพลาด: … กด Enter เพื่อแก้";
  full keyboard support per §8; focus trap while open.
- Positioning: anchored to highlight rect — below by default (8px gap); flips above if
  `rect.bottom + cardHeight + 8 > viewportH`; clamps horizontally `8px ≤ x ≤ vw - w - 8px`;
  repositions on scroll/resize via rAF; **never covers the caret line** if space allows.
- Confidence chip: `แน่ใจ` (≥ 0.85), `น่าจะ` (≥ 0.6), `เดา` (< 0.6) — pure styling, thresholds
  from engine `confidence` (see `4_DATA_MAPPING.md` §5).

### 4.5 Toast (fix applied)

3-second, bottom-of-field mini toast `แก้แล้ว — Ctrl+Z เพื่อย้อน` (aria-live polite), suppressed
when `prefers-reduced-motion` or when the user has applied > 10 fixes in a session (habituation).

---

## 5. Mouse Interaction Rules

| Gesture | Context | Behavior |
|---|---|---|
| Hover over squiggle | any | Squiggle → solid + tint; cursor: `pointer`; hit area padded to ≥ 16px height (Fitts). Hit-testing via `elementFromPoint` for Highlight ranges (page text isn't clickable); mirror-layer squiggles are real elements. |
| Hover 150 ms dwell | any | Auto-open card (desktop only; suppressed on touch). |
| Click squiggle | any | Open card immediately (dwell is a convenience, not a gate). |
| Click outside card / field | card open | Close card; keep highlights. |
| Click `[ใช้คำนี้]` / alternate | card open | Apply fix (§7), close card, refocus field, restore caret after fix point. |
| Click `[เพิกเฉย]` | card open | Add range text to session-ignore (memory only); remove highlight; **not persisted**. |
| Click `[เพิ่มในพจนานุกรม]` | card open | Persist to `tfx:user_dict.added`; remove highlight class instances of that word everywhere (live update). |
| Click ✕ / `Esc` | card open | Dismiss card. |
| Double-click a word | field | If the selected run is convertible → show layout card (same as hotkey path). |

---

## 6. Keyboard Interaction Rules (full map)

| Key | Context | Action |
|---|---|---|
| `Alt+Shift+K` | field focus, anytime | **Global command** (`commands.convert-selection`): convert layout of the current word / selection / whole field if no selection — flagship manual trigger (F1). |
| `Alt+Shift+T` | anytime | Toggle extension on/off (popup equivalent). |
| `Enter` | card open | Apply the **selected** suggestion (default = primary). Focus stays in field. |
| `Tab` | card open | First press: cycle to next alternate (visual selection). If already on an alternate → wrap. Shift+Tab reverses. **Tab never moves browser focus while the card is open** (trap). |
| `Tab` | card open, after cycling ≥ 1 time | Second consecutive Tab after last alternate applies selection (power-user path: Tab, Tab = apply alternate). |
| `Esc` | card open | Close card. Highlights remain. |
| `Esc` | card closed, highlights present | Clear highlights for this field until next edit. |
| `↑ / ↓` | card open | Same as Tab cycling (accessible alternative). |
| `Ctrl+Z` | after any fix | Undo restores previous text — CE path: native undo; control path: extension-managed snapshot restore (errata #9, §7). |
| Any typing | card open | Card closes immediately; new analysis cycle begins. |

> Key handling lives in one capture-phase listener **on our card layer only**; the field's own
> typing is never intercepted (except the two global `commands` handled by Chrome itself).

---

## 7. The Replacement Contract (undo-safe, framework-safe)

`ReplacementController.apply(issue, suggestion)` — the only module writing field values:

```
extract field text → validate range still matches `original` (re-read check) →
compute [start,end) replacement →
  path A: <input>/<textarea>:
     nativeInputValueSetter.call(el, newText)
     el.dispatchEvent(new InputEvent('input', {bubbles:true, data: replaced, inputType:'insertText'}))
     → React/Vue see a genuine input event (controlled inputs re-render correctly)
  path B: contenteditable:
     restore Selection to [start,end) → document.execCommand('insertText', false, suggestion)
     → enters browser undo stack natively; fires beforeinput/input the site expects
fallback: if validation fails (site mutated text meanwhile) → abort silently, re-run analysis
post: caret = start + suggestion.length; stats increment (counts only); toast (§4.5)
```

**Round-trip validation rule:** extract → modify → re-extract must equal expected text; else
rollback to original value (path A only) and abort. Contenteditable path B is inherently atomic.

**Undo (errata #9, from task 6.2 browser verification):** path B enters the native undo stack
via execCommand. Path A does **not** — Chromium keeps no native undo entry for script-set
values, so `Ctrl+Z` after a path-A fix was a silent no-op. The extension therefore records a
single-step pre-write snapshot per field and restores it on `Ctrl/Cmd+Z` when the fix is still
the field's last change (`replacement.ts: tryUndoControl`); any user edit afterwards drops the
snapshot and native undo proceeds. Verified in `test/integration/runner.mjs` (S1e) and unit
contract tests (`test/unit/replacement.undo.test.ts`).

---

## 8. Theme System (Dark / Light / Auto)

- Tokens defined once on `:host` of the shadow root; `:host([data-theme="dark"])` overrides.
- `Auto`: `matchMedia('(prefers-color-scheme: dark)')` listener (change → live re-theme, no repaint of highlights needed — colors are CSS).
- Manual override: popup theme control writes `tfx:settings.theme`; content script applies `data-theme` on the shadow host. A site that forces its own contrast (e.g., dark editor on light OS) is handled because `Auto` reads the **OS**, not the site — a per-site override is deferred (v1.1) if testers need it.
- All colors meet WCAG AA on both themes (suggestions: blue/red/green at 600/400 steps shown in §4.3).

---

## 9. Design Tokens (overlay.css — authoritative values)

```css
:host { all: initial;
  --tfx-font: system-ui, 'Noto Sans Thai', 'Leelawadee UI', sans-serif;
  --tfx-bg: #FFFFFF;          --tfx-bg-dark: #1F2937;
  --tfx-fg: #111827;          --tfx-fg-dark: #F9FAFB;
  --tfx-border: #E5E7EB;      --tfx-border-dark: #374151;
  --tfx-radius: 10px;         --tfx-shadow: 0 4px 16px rgb(0 0 0 / .18);
  --tfx-c-layout: #2563EB;    --tfx-c-layout-dark: #60A5FA;
  --tfx-c-spell:  #DC2626;    --tfx-c-spell-dark:  #F87171;
  --tfx-c-advisory: #059669;  --tfx-c-advisory-dark: #34D399;
  --tfx-z: 2147483646;
  --tfx-debounce-open: 150ms;   /* hover dwell */
}
```

(Actual dark values are set under `:host([data-theme="dark"])`; table above is the normative
palette source.)

---

## 10. Onboarding & First-Run

1. `onInstalled` → popup opens automatically? No — Chrome forbids. Instead: badge shows `1`;
   first `focusin` in any accepted field **within 10 minutes of install** shows a one-time,
   dismissible micro-card anchored bottom-right of the field:
   `ThaiFix พร้อมใช้งาน — พิมพ์ผิดเลย์เอาต์? กด Alt+Shift+K · [เข้าใจแล้ว]`.
2. Popup first open: 3-step inline wizard (What it fixes / Privacy promise TH+EN / Try it demo
   textarea with a pre-filled `cdh;`). Demo runs the real engine locally.
3. Options page "Privacy" tab renders PRD §7.3 copy verbatim + link to `PRIVACY.md`.

---

## 11. Empty/Edge States

| Situation | UX |
|---|---|
| No issues found | Nothing renders (no "all clear" noise). |
| Extension off (global/per-site) | Popup icon shows slash; nothing renders in page. |
| Google Docs tab | Popup banner: unsupported (v1.0). |
| Very long word run (> 60 chars, e.g. base64) | Skip (not language); no highlight. |
| Field scrolled with open card | Card closes on scroll delta > 24px (reopening is cheap; chasing scroll is jank). |
| Zoom 50–200% | Mirror geometry uses `getBoundingClientRect` (zoom-correct); integration test at 67%, 100%, 150%. |
| Reduced motion | No card slide/fade; instant show/hide; no toast. |
