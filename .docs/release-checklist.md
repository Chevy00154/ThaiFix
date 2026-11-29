# Release-day checklist — ThaiFix v1.0.0

> Everything automatable is DONE and verified locally (see the ticked items).
> The remaining steps touch GitHub/the Store and are executed by the maintainer,
> in order. Task ref: 6_TASKS.md 6.14.

## Done locally (automated)

- [x] All gates green: typecheck · lint · 351 unit tests · build · privacy audit ·
      30/30 integration matrix · browser matrix 0 failed · onboarding check 8/8
- [x] Release zip built twice → identical bytes (deterministic build);
      `releases/thaifix-v1.0.0.zip` (309 KB, 16 files)
- [x] SHA256 recorded: `4353848a9265ea41e5e877ade1cc13fd62f0f5d57f03abce18445b73c0feb94c`
- [x] Release notes drafted: `.docs/release-notes-v1.0.0.md`
- [x] Fresh-profile onboarding verified (badge "1" → micro-card → dismiss persists
      → badge clears → wizard → skip → controls)

## Maintainer steps, in order (requires GitHub + store access)

1. **Publish the GitHub repo** (public) under `Chevy00154/grammarly-thai-ver`.
   The privacy-policy URL in the store listing (`PRIVACY.md` link) becomes live here.
2. **Push** `main` + the annotated `v1.0.0` tag:
   ```bash
   git remote add origin https://github.com/Chevy00154/grammarly-thai-ver.git
   git push -u origin main
   git push origin v1.0.0
   ```
3. **Branch protection** (Settings → Branches): protect `main`; required checks =
   the CI workflow (typecheck, lint, test, build, audit:privacy).
4. **Create labels** (Settings → Labels) — the taxonomy is in
   [`CONTRIBUTING.md`](../.github/CONTRIBUTING.md): `bug`, `enhancement`,
   `good first issue`, `privacy`, `engine`, `overlay`, `popup-options`,
   `packaging`, `docs`, `dict`, `dict v1.1`.
5. **GitHub Release**: tag `v1.0.0` → paste `.docs/release-notes-v1.0.0.md` →
   attach `releases/thaifix-v1.0.0.zip` (+ the SHA256SUMS.txt contents in the notes).
6. **Chrome Web Store submission (task 6.10)**: upload `releases/thaifix-v1.0.0.zip`
   to the developer dashboard; fill the listing from
   [`store/listing.md`](store/listing.md); upload `store/screenshots/*.png` and
   `store/promo/*.png`; submit for review; record the review id + outcome in
   `6_TASKS.md` 6.10.
7. **Onboarding from a real fresh profile** (already machine-verified — repeat once
   headed with a personal Chrome): install from the Store listing preview link,
   confirm badge → micro-card → wizard on a real browser, then one fix flow on
   Gmail (manual-QA row G1–G4).

## Rollback / incident

- Store item: pause the published item from the developer dashboard (minutes).
- GitHub Release: keep the tag; edit the release body to add a warning banner.
- Privacy incident: `SECURITY.md` process (private disclosure, 72-hour ack).
