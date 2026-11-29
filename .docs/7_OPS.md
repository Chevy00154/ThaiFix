# Post-launch Operations — ThaiFix (task 6.15)

> The running manual after v1.0.0 goes live. Release-day steps live in
> [`release-checklist.md`](release-checklist.md); this document covers what happens
> **after** users arrive.

## 1. Feedback → issue workflow

All channels funnel into GitHub Issues — one triage pass, one queue:

| Channel | Cadence | Action |
|---|---|---|
| **Store reviews** (Chrome Web Store developer dashboard) | weekly | For each actionable review: open an issue (quote the complaint, never the reviewer's identity), reply publicly with the issue link when fixed. Unactionable rants: note and move on. |
| **GitHub Issues** (users + testers) | daily-ish | Triage with the label taxonomy in [`CONTRIBUTING.md`](../.github/CONTRIBUTING.md): `bug` / `enhancement` + an area label; `privacy` issues go straight to a maintainer (see §4). |
| **Beta testers** (task 6.7 cohort, `test/manual-qa.md` results) | per session | QA-matrix failures become issues with the row id (e.g. `G4`) attached. |
| **Emails / social mentions** | opportunistic | Politely redirect to GitHub Issues; never accept bug reports containing real user text — ask for fixture-string repros. |

**Triage rules**

1. Every new issue gets exactly one area label (`engine` / `overlay` / `popup-options` /
   `packaging` / `docs` / `dict`) plus `bug` or `enhancement`, within a few days.
2. Severity: `privacy` > crash/breaks-host-page > wrong-fix (engine correctness) > UX
   roughness > cosmetics. A `privacy` label is a drop-everything review.
3. Repro-or-close: an issue without repro steps gets one polite ask, then closes after
   ~2 weeks of silence (stale-bot may automate this post-v1.1).
4. Every accepted `bug` references the failing spec section (`.docs/`) if one exists —
   the fix PR updates the doc first (CONTRIBUTING rule).

## 2. Maintenance policy

### Versioning — semver

- **MAJOR** — breaking change: settings schema migration required, manifest permission
  change, a supported surface dropped, or a data-file format change that old builds can't read.
- **MINOR** — new features (new layout table, advisory rules, engine capability), notable UX.
- **PATCH** — bug fixes, dictionary/typos data refreshes, locale strings, docs.

### Data-only releases (DATA §7)

Dictionaries, typo rules, and layout tables ship **only inside extension package
updates** — never fetched at runtime. A data-only release is a PATCH bump where the diff is
`src/data/*.json` + regenerated `*.generated.ts` twins:

1. Regenerate with the deterministic builders (`npm run build:dict`, `build:dict-en`,
   `build:typos`) — CI's `--check` modes enforce byte-determinism.
2. Update the source/version block in each data file and the license table in
   `PRIVACY.md` **if a source changed** (a new source needs a license check first —
   see the dropped-sources list for the bar).
3. Full gate run (`npm run typecheck && npm test && npm run test:integration &&
   npm run lint && npm run audit:privacy`), zip via `npm run zip:release`, tag, release.
4. Known queued data follow-up: **dict v1.1** — filter 2-character fragments
   (`สว`/`สด`) that absorb embedded typos; label `dict v1.1` tracks it.

### Cadence & hotfixes

- Regular cadence: monthly at most; silence is fine — no release for its own sake.
- **Hotfix path** (critical bug / privacy regression): branch `hotfix/vX.Y.Z+1` from the
  tag, minimal diff, full gates, PATCH tag, store update + GitHub release together.
  A `privacy`-labeled regression ships a hotfix **the same day**.
- Engine correctness changes (spell/converter/segmenter) must re-run the golden-vector
  suite and the differential validators before review.

## 3. Maintenance tasks (recurring)

| Task | Cadence | Notes |
|---|---|---|
| CI green check on `main` | every push | thresholds: coverage 90/85, all golden vectors |
| Dictionary rebuild review (`build:dict --check` drift) | quarterly | upstream `words_th` / Phupha updates are opt-in, never silent |
| Manual QA matrix re-run (`test/manual-qa.md`) | per MINOR release, or when a platform moves | at minimum rows G1–G4 + X1–X3 |
| Playwright browser bump (chromium revision) | quarterly-ish | update `ignoreDefaultArgs`/channel notes if Chrome changes extension flags again — watch the `--load-extension` saga in the project log |
| Dependency audit (`npm audit`, dev-only) | monthly | zero runtime deps is the invariant; dev deps still matter for supply chain |
| Store listing freshness (screenshots vs UI) | per MINOR | regenerate via `npm run store:assets` |

## 4. Maintainers & ownership

| Role | Who | Responsibility |
|---|---|---|
| **Owner / release manager** | [@Chevy00154](https://github.com/Chevy00154) | final review on `privacy`-labeled changes, store dashboard, GitHub Releases, tag signing |
| Engine reviewer | _(assign — engine correctness, golden vectors)_ | `src/engine/**` PRs |
| Overlay/UI reviewer | _(assign — overlay, card, mirror)_ | `src/content/**`, `src/popup`, `src/options` |
| Data steward | _(assign — dictionaries, licenses)_ | `src/data/**`, `scripts/build-*`, `PRIVACY.md` license table |
| Beta-program coordinator | _(assign — 6.7 cohort)_ | manual-QA sessions, tester feedback triage |

> The blank roles are deliberately explicit: fill them before announcing contributions
> are open, so every PR has a named first reviewer. The `privacy` label always routes
> to the owner regardless of area.

## 5. Incident runbook (summary)

- **Privacy regression** (any outbound request, any stored text): `privacy` label, revert
  or hotfix same-day, re-run `npm run audit:trail` and archive fresh evidence, disclose in
  a pinned issue if users were affected. `SECURITY.md` governs private reports.
- **Host-page breakage** (extension breaks a popular site): investigate immediately
  (fixture first, then the real site), hotfix path if confirmed; the fail-soft init design
  means disabling the extension is a user-safe workaround in the interim.
- **Store rejection**: address reviewer notes, resubmit; record the review id + outcome
  in `6_TASKS.md` 6.10 (spec requirement).
