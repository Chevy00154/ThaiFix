# Privacy Policy — ThaiFix

> ThaiFix ประมวลผลข้อความทั้งหมดภายในเครื่องของคุณ ไม่มีการส่งข้อความ การกดปุ่ม
> หรือข้อมูลใดๆ ไปยังเซิร์ฟเวอร์ภายนอก — ตรวจสอบได้จากซอร์สโค้ด
>
> ThaiFix processes everything on your device. No text, keystrokes, or analytics
> leave your browser — verifiable in our open-source code.

This page summarizes the binding guarantees from
[`.docs/1_PRD.md` §7](.docs/1_PRD.md) (guarantees G1–G5) and records the
licensing of bundled data. The store-facing version of this document is
finalized at task 6.12; this file is the repo-facing source of truth.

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
| `src/data/dict_en_10k.json` | Task 3.3 — source to be license-checked before merge                                                                                                                                                                                                                            | TBD at 3.3                                                                                                                                                                                             | English suppressor list (false-positive guard).                                                                                                                                                                                                                        |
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

## Contact

Security/privacy incidents: see [`SECURITY.md`](.github/SECURITY.md) — private
disclosure, 72-hour acknowledgment.
