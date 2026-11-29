# Contributing to ThaiFix

ขอบคุณที่อยากช่วยพัฒนา / Thank you for improving free, private Thai typing for everyone.

## Read this first — `.docs/` is the Single Source of Truth

| Doc                                                    | Governs                                                      |
| ------------------------------------------------------ | ------------------------------------------------------------ |
| [`.docs/1_PRD.md`](../docs/1_PRD.md)                   | scope, personas, privacy guarantees (G1–G5)                  |
| [`.docs/2_ARCHITECTURE.md`](../docs/2_ARCHITECTURE.md) | structure, performance budgets, storage schema, ADRs         |
| [`.docs/3_UX_FLOW.md`](../docs/3_UX_FLOW.md)           | overlay & interaction contracts                              |
| [`.docs/4_DATA_MAPPING.md`](../docs/4_DATA_MAPPING.md) | layout tables, dictionaries, algorithms, golden test vectors |
| [`.docs/5_AI_RULES.md`](../docs/5_AI_RULES.md)         | binding coding rules (for AI agents **and** humans)          |
| [`.docs/6_TASKS.md`](../docs/6_TASKS.md)               | the master implementation checklist                          |
| [`.docs/7_OPS.md`](../docs/7_OPS.md)                   | post-launch operations: triage, maintenance policy, owners   |

If code and docs disagree, fix the docs first (in your PR), then code to the corrected spec.

## Setup

- Node ≥ 24 (the project uses TypeScript strict + explicit `.ts` imports, run
  directly via Node type-stripping)
- `npm ci`
- Dev build: `npm run dev` → `chrome://extensions` → enable _Developer mode_ →
  **Load unpacked** → select `dist/`

## How work is organized

- **One task per PR.** Pick an unchecked task from `.docs/6_TASKS.md` and reference its id in the
  PR title, e.g. `feat(engine): norvig tone-mark edits (task 3.6)`.
- Conventional commits: `feat`, `fix`, `chore`, `docs`, `test`, `perf`.
- Stay inside your task's file ownership — the ownership matrix is
  [Rule 1 in `.docs/5_AI_RULES.md`](../docs/5_AI_RULES.md). No drive-by refactors.

## Ground rules (binding)

1. **Zero runtime dependencies.** Only `devDependencies`; `src/` must never import from
   `node_modules`.
2. **Privacy guard.** Never log, store, or transmit user text, keystrokes, or selections.
   `npm run audit:privacy` must pass — it fails on `fetch`, `XMLHttpRequest`,
   `WebSocket`, `eval`, `innerHTML`, and remote imports in shipped code.
3. **Golden vectors stay green.** The tests generated from
   [`.docs/4_DATA_MAPPING.md` §6](../docs/4_DATA_MAPPING.md) are contract tests.
4. **Performance budgets are tests**, not vibes ([`2_ARCHITECTURE.md` §6](../docs/2_ARCHITECTURE.md)).

## Labels

Applied by maintainers when the repo goes public; the names below are the taxonomy this repo
uses (create them in _Settings → Labels_ before triaging the first issue):

| Label                                                                  | Meaning                                                              |
| ---------------------------------------------------------------------- | -------------------------------------------------------------------- |
| `bug`                                                                  | Something works other than the spec says                             |
| `enhancement`                                                          | New capability within scope (check PRD §6 first)                     |
| `good first issue`                                                     | Small, self-contained, well-specified — see the starter list below   |
| `privacy`                                                              | Touches the G1–G5 guarantees — requires a maintainer review          |
| `engine` / `overlay` / `popup-options` / `packaging` / `docs` / `dict` | Area of the codebase                                                 |
| `dict v1.1`                                                            | Known dictionary-quality follow-up (e.g. 2-char fragment absorption) |

**Starter issues** (good first issues, by design): running the manual QA matrix
(`test/manual-qa.md`) on one site; translating the README to more languages; adding i18n keys
for an unsupported locale; improving a fixture page. Look for the `good first issue` label
after the repo goes public.

## Testing

- Engine changes (`src/engine/**`): Vitest unit tests required; keep ≥ 90% line/branch coverage
  on the module you touch.
- Content/UI changes: verify on `test/fixtures/*.html` (plus one real site from the QA matrix for
  risky changes) and describe what you saw in the PR.
- All CI checks green before review.

## Branch protection

`main` is protected:

- Direct pushes are rejected — all changes land through PRs (one task per PR, see above).
- Required status checks: the **CI** workflow (`typecheck`, `lint`, `test`, `build`,
  `audit:privacy`) must pass before merge.
- Maintainers: enable these in _Settings → Branches → Branch protection rules_ after the repo is
  public (release step 6.14). Until then, treat green CI as a merge precondition in review.

## Security & privacy reports

See [`SECURITY.md`](SECURITY.md) — never open a public issue for those. In ordinary bug reports,
**never paste sensitive text**; use fixture strings (e.g. `cdh;` → `แก้ว`).

## License

MIT. By contributing, you agree that your contributions are licensed under the project license.
