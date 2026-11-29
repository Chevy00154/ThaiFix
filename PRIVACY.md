# Privacy Policy — ThaiFix

> ThaiFix ประมวลผลข้อความทั้งหมดภายในเครื่องของคุณ ไม่มีการส่งข้อความ การกดปุ่ม
> หรือข้อมูลใดๆ ไปยังเซิร์ฟเวอร์ภายนอก — ตรวจสอบได้จากซอร์สโค้ด
>
> ThaiFix processes everything on your device. No text, keystrokes, or analytics
> leave your browser — verifiable in our open-source code.

This page summarizes the binding guarantees from
[`.docs/1_PRD.md` §7](.docs/1_PRD.md) (guarantees G1–G5) and records the
licensing of bundled data. It is the repo-facing source of truth and is
cross-checked line-by-line against the Chrome Web Store listing
([`store/listing.md`](store/listing.md)).

## Guarantees (summary)

1. **G1 — 100% client-side baseline.** No `fetch()`/XHR/WebSocket anywhere in
   shipped code; enforced by ESLint bans, `npm run audit:privacy` on `dist/`,
   and the extension CSP (`connect-src 'self'`).
2. **G2 — Zero data retention.** Nothing user-derived is persisted. Storage
   keys (`tfx:settings`, `tfx:user_dict`, `tfx:stats`) hold settings, your own
   dictionary entries, and counters — never free text.
3. **G3 — No keystroke capture.** Listeners attach only to fields you edit;
   password/credit-card fields are hard-blocked (`3_UX_FLOW.md` §3.2); text is
   transient in-memory only.
4. **G4 — Minimal permissions.** `storage` + content-script injection; no
   tabs/webRequest/cookies/identity/native messaging.
5. **G5 — Per-site control.** One-click global and per-site switches.

## Bundled data — sources & licenses

| File                        | Source                                                                                                                                                                                                                                                                          | License                                                                                                                                                                                                | Notes                                                                                                                                                                                                                                                                  |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/data/dict_th.json`     | Wordlist: [PyThaiNLP `words_th.txt`](https://github.com/PyThaiNLP/pythainlp) (62,109 words) · Frequencies: [Phupha word-freq](https://github.com/PyThaiNLP/Phupha-Word-freq) (Common Crawl, CC0, Zenodo DOI [10.5281/zenodo.18490474](https://doi.org/10.5281/zenodo.18490474)) | **CC BY-SA 4.0** (conservative reading — the PyThaiNLP corpus repo self-describes corpora as CC0 in a newer section and CC BY-SA 4.0 in an older one; we apply the stricter term and credit PyThaiNLP) | The dictionary data file is licensed separately from the MIT code. Membership = the curated PyThaiNLP list; frequencies = Phupha counts; capped at 25,000 highest-frequency entries (`scripts/build-dict.mjs`). Contains no personal data — it is a generic word list. |
| `src/data/dict_en_10k.json` | Word counts over [Peter Norvig's `big.txt`](https://norvig.com/big.txt) (~1.09M words of public-domain Project Gutenberg extracts), top-10k computed by our build + an original tech/conversational supplement                                                                  | **Public-domain-derived** data + original supplement (MIT with the code)                                                                                                                               | License gate: `google-10000-english` was REJECTED (LDC Trillion Word Corpus terms forbid commercial use without a separate license); this source avoids LDC data entirely. English suppressor list only — no personal data.                                            |
| `src/data/typos.json`       | Task 3.7 — curated entries (Royal Society norms, community lists)                                                                                                                                                                                                               | Original content, MIT-compatible                                                                                                                                                                       | Each entry reviewed; no corpus scraping without a license check.                                                                                                                                                                                                       |
| Layout tables               | Transcribed from Microsoft Windows KBDTH0/KBDTH1; TIS 820-2538 sign-off pending (task 2.6)                                                                                                                                                                                      | Facts/data — no copyright claimed                                                                                                                                                                      | Key-character mappings.                                                                                                                                                                                                                                                |

**Dropped sources** (license gate, task 3.1): "SELEX (Chulalongkorn)" — no such
publicly licensed resource could be verified; NECTEC LEXiTRON/frequency lists —
redistribution terms unclear; Thai Wikipedia titles — CC BY-SA-compatible but
the extraction pipeline is not justified for v1.0.

## Data update policy

Dictionaries/layout tables change **only via extension package updates** (Web
Store) — never fetched at runtime. `scripts/build-dict.mjs --check` enforces
byte-determinism of the committed dictionary in CI.

## Audit trail (machine-verified)

The guarantees above are not just review claims — they are re-runnable:

- `npm run audit:privacy` scans the shipped `dist/` for banned constructs
  (fetch/XHR/WebSocket, eval, HTML injection, dynamic import) and manifest
  invariants; wired into CI.
- `npm run audit:trail` executes the **full user workflow** (type → squiggle →
  card → apply → Ctrl+Z, spell check, site toggle, popup theme change, user
  dictionary add) in a real Chromium with browser-wide network capture
  (including the MV3 service worker), then asserts **zero requests to
  non-local hosts** (A3) and **`chrome.storage` containing only `tfx:` keys**
  (G2). Dated evidence — the capture, the storage dump, and a rendered report
  screenshot — is archived under [`.docs/privacy/`](.docs/privacy/).

## Web Store data-use disclosure mapping

The Chrome Web Store privacy tab asks fixed categories. ThaiFix's answers,
cross-checked against the guarantees above (task 6.12):

| Store disclosure category                              | ThaiFix answer                                                                                                | Basis                                   |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------- | --------------------------------------- |
| Website content                                        | **Does not collect or use** — text is analyzed transiently in memory only; never stored, transmitted, or sold | G1, G2, G3                              |
| Personal communications                                | **Does not collect**                                                                                          | G1, G3                                  |
| Personally identifiable information                    | **Does not collect** — storage holds settings, your own dictionary words, and counters                        | G2                                      |
| Health / Financial / Authentication information        | **Does not collect** — payment and password fields are hard-blocked before any read                           | G3                                      |
| Advertising / Location / Web history / User activity   | **Does not collect**                                                                                          | G1, G2                                  |
| Data sold / transferred for ads or credit              | **Never** — there are no servers to transfer to                                                               | G1                                      |
| Data used for purposes unrelated to the single purpose | **Never**                                                                                                     | single-purpose statement, store listing |

`host_permissions: http://*/*, https://*/*` exist solely so the content script
can fix text in the field you are typing in, on every site you type on
(justification line-by-line in the store listing).

## Contact

Security/privacy incidents: see [`SECURITY.md`](.github/SECURITY.md) — private
disclosure, 72-hour acknowledgment.
