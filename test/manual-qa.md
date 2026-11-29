# Manual QA Matrix — v1.0 Release Gate (task 6.3)

> **Who runs this:** a human, on real accounts (spec: 6_TASKS.md 6.3).
> **Scope:** PRD §5 target platforms. Automated coverage lives in
> `npm run test:integration` (30 assertions on local fixtures) — this matrix
> covers what only real sites can prove: live site DOM, iframes, zoom, IME,
> and the real OS-level hotkey bindings the E2E cannot fire.
> **Failures:** file a GitHub issue per row using the template in §6.

## 0. Environment Setup (once per browser)

1. Chrome **stable** (store target) — primary. Edge — secondary sanity pass (PRD §5: same engine).
2. Load unpacked: `chrome://extensions` → Developer mode → **Load unpacked** → select `dist/`.
   - `dist/` must be freshly built (`npm run build`).
3. Pin the popup; open popup → enable **Diagnose mode** (settings.diagnose) so
   `tfx:` console lines are visible in DevTools when a row fails.
4. Record per row: **site / scenario / browser+version / extension version
   (popup footer) / PASS or FAIL / issue # if filed**.

### Reference vectors (memorize these two)

| Type into the field | Expected squiggle ➜ card fix       |
| ------------------- | ---------------------------------- |
| `cdh;`              | `cdh;` ➜ `แก้ว` (layout, Kedmanee) |
| `l;ylfu`            | `l;ylfu` ➜ `สวัสดี` (layout)       |

## 1. Per-Site Matrix

Mark each cell: ✅ pass · ❌ fail (+ issue #) · ⛔ n/a.

### 1.1 Gmail — compose window (PRD §5: ✅ Target, contenteditable)

Setup: mail.google.com, logged in, click **Compose**.

| #   | Scenario                                                           | Chrome | Edge |
| --- | ------------------------------------------------------------------ | ------ | ---- |
| G1  | Type `cdh;` in body → squiggle appears on the word                 |        |      |
| G2  | Click squiggle → card `cdh; ➜ แก้ว` opens                          |        |      |
| G3  | Click **ใช้คำนี้** → body text becomes `แก้ว`; caret after word    |        |      |
| G4  | Ctrl+Z → body restores `cdh;`                                      |        |      |
| G5  | Type `l;ylfu` in **Subject** (separate field) → card fix works     |        |      |
| G6  | `Alt+Shift+K` on a selection with layout-shift text → converts     |        |      |
| G7  | Typing while card open closes the card; field keeps receiving keys |        |      |
| G8  | Site toggle (popup) → squiggles clear live; re-enable restores     |        |      |

Notes: Gmail's compose body is a nested contenteditable in a deep container
stack — squiggle anchoring is the risk. If Gmail's own spellcheck underlines
overlap ours, both may render; that is cosmetic, not a failure.

### 1.2 Facebook — post/comment composer (PRD §5: ✅ Target, contenteditable)

Setup: facebook.com feed, click into the post composer; then a comment box.

| #   | Scenario                                                                                    | Chrome | Edge |
| --- | ------------------------------------------------------------------------------------------- | ------ | ---- |
| F1  | `cdh;` → squiggle → card → apply (`แก้ว`)                                                   |        |      |
| F2  | Ctrl+Z restores                                                                             |        |      |
| F3  | Facebook emoji-picker / mention popup open → our card still closable (Esc), no interference |        |      |
| F4  | Comment field (smaller CE) — squiggle + card clamp inside viewport                          |        |      |
| F5  | `Alt+Shift+K` selection convert in composer                                                 |        |      |

### 1.3 LINE Web — chat input (PRD §5: ✅ Target, contenteditable)

Setup: chat.line.me, logged in, open any chat.

| #   | Scenario                                                       | Chrome | Edge |
| --- | -------------------------------------------------------------- | ------ | ---- |
| L1  | `cdh;` → squiggle → card → apply → Enter sends `แก้ว`          |        |      |
| L2  | Ctrl+Z restores (before sending)                               |        |      |
| L3  | Sticker/emoji panel open — our card does not fight its z-order |        |      |

### 1.4 Google Forms — text questions (PRD §5: ✅ Full, plain fields)

Setup: create a form with short-answer + paragraph fields, open the live form.

| #   | Scenario                                                        | Chrome | Edge |
| --- | --------------------------------------------------------------- | ------ | ---- |
| Q1  | Short answer: `cdh;` → squiggle → card → apply                  |        |      |
| Q2  | Paragraph (textarea): `l;ylfu ok` → fix leaves ` ok` intact     |        |      |
| Q3  | Navigate between questions with Tab — squiggles clear on blur   |        |      |
| Q4  | Submit the form — no submission errors caused by our InputEvent |        |      |

### 1.5 WordPress — post editor (PRD §5: ✅ via CE/textarea)

Setup: any WP instance (or wordpress.com), new post, **Visual** tab; then **Text** tab.

| #   | Scenario                                                     | Chrome | Edge |
| --- | ------------------------------------------------------------ | ------ | ---- |
| W1  | Visual (TinyMCE iframe CE): `cdh;` → squiggle → card → apply |        |      |
| W2  | Text tab (textarea): same flow                               |        |      |
| W3  | Switch Visual↔Text mid-session — no stale squiggles survive  |        |      |
| W4  | Autosave/revisions fire without errors after our apply       |        |      |

### 1.6 Canvas LMS — assignment text box (PRD §5: target; iframe-rich)

Setup: any Canvas course → assignment with the rich-content editor.

| #   | Scenario                                           | Chrome | Edge |
| --- | -------------------------------------------------- | ------ | ---- |
| C1  | `cdh;` in the RCE (TinyMCE in iframe) → full flow  |        |      |
| C2  | Card stays within the iframe viewport (flip/clamp) |        |      |
| C3  | Save draft — value persists correctly              |        |      |

## 2. Cross-Cutting Scenarios (run once per browser, on any site from §1)

| #   | Scenario                                                                                                                                        | Expected (spec anchor) | Chrome | Edge |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------- | ------ | ---- |
| X1  | Zoom 67% / 100% / 150% — squiggles stay on the word, card clamps                                                                                | 4.10 exit criteria     |        |      |
| X2  | IME composition (Thai keyboard IME or any IME): type during composition → no squiggles mid-composition; re-check ~300ms after end               | UX §2                  |        |      |
| X3  | Password field: type `cdh;` → **never** any squiggle                                                                                            | PRD §5 ❌ / UX §3.2    |        |      |
| X4  | `autocomplete=new-password` + `cc-number` fields: same hard block                                                                               | UX §3.2                |        |      |
| X5  | Site toggle OFF via popup while typing → squiggles clear without reload; typing stays unflagged; toggle ON → next input re-flags                | UX §11                 |        |      |
| X6  | Dark mode: popup → ธีม → dark → card/highlights switch instantly                                                                                | UX §8                  |        |      |
| X7  | Real `Alt+Shift+K` binding fires the command (E2E could only test the relay handler — this row verifies the chrome.commands binding)            | UX §6                  |        |      |
| X8  | `Alt+Shift+T` opens the popup (chrome.commands `_execute_action`)                                                                               | manifest               |        |      |
| X9  | Card keyboard map: Enter=apply, Tab=cycle, Esc=close (1st), Esc again=clear highlights, ↑/↓ cycle                                               | UX §6                  |        |      |
| X10 | Hover 150ms over a squiggle → card auto-opens (dwell); move away → cancels                                                                      | UX §5                  |        |      |
| X11 | First-run on a FRESH profile: badge "1", micro-card on first focus, popup 3-step wizard, demo converts, badge clears after dismiss              | UX §10                 |        |      |
| X12 | Scroll page >24px with card open → card closes                                                                                                  | UX §4.4                |        |      |
| X13 | Privacy sanity while testing: DevTools → Network with cache disabled → zero outbound requests during a full fix flow (formal audit is task 6.5) | PRD A3                 |        |      |

## 3. Browser Matrix Targets (PRD §5)

| Browser              | Version tested | Result        | Notes                                             |
| -------------------- | -------------- | ------------- | ------------------------------------------------- |
| Chrome stable (≥110) |                | ☐ pass ☐ fail | store target — all rows required                  |
| Edge desktop         |                | ☐ pass ☐ fail | same engine; §1 rows optional, X rows recommended |

## 4. Pass Criteria (what a ✅ means)

- Squiggle appears on the flagged text within ~500ms of typing, anchored to the
  word (not the field edge), at all tested zoom levels.
- Card: opens on click/150ms dwell, anatomy matches UX §4.4 (class label,
  confidence chip, orig ➜ fix, ≤3 alternates, 3 actions), clamped to viewport.
- Apply: field text changes exactly as promised; **host site state stays
  consistent** (no submission errors, no framework reverts, no lost caret).
- Ctrl+Z (control path) and native undo (CE path) restore the original text.
- Zero console errors from `tfx:` sources; site's own console untouched by us
  (pre-existing site errors are not failures).
- Nothing on the host page is mutated beyond the edited text node (visual
  regression = fail).

## 5. Recording Results

Append a dated results block below (keep history; newest last):

```
## Results — <YYYY-MM-DD>
- Browser: Chrome <version>, Edge <version>
- Extension: dist @ <git commit hash>
- Matrix: <n>✅ <n>❌ <n>⛔
- Failures: #<issue refs>
- Notes: <flakiness, site changes since last run>
```

## 6. Bug-Filing Template

```markdown
**QA row:** <site #scenario, e.g. G4> **Browser:** <name + version>
**Extension:** dist @ <commit> **Repro:** <steps>
**Expected:** <…> **Actual:** <…>
**Console (tfx: lines only):** <paste; diagnose mode must be ON>
**Screenshot:** <attach — redact any personal text>
```

Privacy rule for QA: never paste field contents other than the test vectors;
never screenshot real personal data.

## 7. Sign-off

v1.0 gate: all §1 rows ✅ (or ⛔ with justification) on **Chrome stable**,
X1–X13 ✅, §3 Chrome row pass. Edge is best-effort (PRD §5: "works", not a
store target).

- [ ] Executed by: ____________ Date: ____________
- [ ] Chrome stable matrix complete
- [ ] Edge sanity pass complete
- [ ] All failures filed as issues
