# Browser Matrix — v1.0 (task 6.6)

> **Method:** `node test/integration/browser-matrix.mjs` — real unpacked
> extension, same scenario set per browser: extension load, plain-field
> fix flow, iframe depth 1 (textarea) + depth 2 (contenteditable hit-test),
> RTL-base mixed text (Hebrew + Arabic), zoom. Re-run anytime.
> Date of record: 2026-11-29.

## Results

| Row | Chromium 159 (playwright) | Chrome 158 stable | Edge 158 |
|---|---|---|---|
| Extension service worker registered | ✅ | n/a¹ | ✅ |
| Overlay host (plain-forms) | ✅ | n/a¹ | ✅ |
| Squiggle (plain) | ✅ | n/a¹ | ✅ |
| Card (plain) | ✅ | n/a¹ | ✅ |
| Apply (plain) | ✅ | n/a¹ | ✅ |
| Squiggle in iframe depth 1 | ✅ | n/a¹ | ✅ |
| Card in iframe depth 1 | ✅ | n/a¹ | ✅ |
| Apply in iframe depth 1 | ✅ | n/a¹ | ✅ |
| CE hit-test at iframe depth 2 | ✅ | n/a¹ | ✅ |
| Squiggle anchored in RTL base (Hebrew) | ✅ | n/a¹ | ✅ |
| Card opens in RTL context | ✅ | n/a¹ | ✅ |
| Squiggle anchored in RTL base (Arabic) | ✅ | n/a¹ | ✅ |
| CE accepts typing in RTL base (no bidi crash) | ✅ | n/a¹ | ✅ |
| Zoom 67/100/150 re-anchoring | n/a² | n/a¹² | n/a² |

**MATRIX RESULT: 0 failed, 3 n/a — exit 0.**

## Footnotes

1. **Branded Chrome ≥137 removed the `--load-extension` switch entirely**; the
   removal does not apply to Chromium or Edge builds (verified here: Edge 158
   and the Playwright Chromium build load the extension normally; branded
   Chrome 158 registers a service worker sporadically but never injects
   content scripts — not automatable via CLI). Chrome-stable verification is
   therefore done **in manual QA (6.3)**, which loads unpacked through the
   `chrome://extensions` UI — that path is unaffected by the flag removal.
   Chrome beta is not installed on this machine (Chrome for Testing downloads
   are DNS-blocked in this environment); it joins the manual QA pass.
2. **Headless ignores browser-zoom accelerators** (Ctrl+=/-), so automated
   zoom rows report n/a. Zoom re-anchoring is covered headed by manual-qa
   row X1 (67/100/150%). The mirror layer tracks zoom via ResizeObserver
   (`mirror.ts`), and geometry uses `getBoundingClientRect` (zoom-correct by
   construction, UX §11).

## Fixtures added

- `test/fixtures/iframe-heavy.html` — fields at two same-origin `srcdoc`
  iframe depths (textarea at depth 1, contenteditable at depth 2).
- `test/fixtures/rtl-mixed.html` — Thai layout-shift vectors embedded in
  Hebrew- and Arabic-base lines (`unicode-bidi: plaintext` fields, RTL page
  direction).

## Playwright note (implementation detail)

Locators pierce shadow DOM but **not iframes** — cross-frame fields need
`frameLocator` per boundary (`frameLocator('#frame-a').frameLocator('#frame-b')`).
CE fields also need the behavior assertion (click → card) rather than a
`.tfx-squiggle` element check — the Custom Highlight API renders no DOM node.
