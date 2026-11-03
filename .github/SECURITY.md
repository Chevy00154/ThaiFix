# Security Policy

## Reporting a vulnerability

**Please do not report security issues through public GitHub issues.**

1. Use the repository **Security** tab → **Report a vulnerability** (private GitHub Security
   Advisory). A maintainer email will be added here before the public v1.0 release.
2. Include: affected component (`src/...`), steps/reproduction, impact assessment, and an
   optional suggested fix.

**Acknowledgment: within 72 hours** (per `.docs/1_PRD.md` §8). We will keep you informed of the
fix progress and credit you in release notes unless you prefer to remain anonymous.

## Privacy incidents are security incidents

ThaiFix's core promise is 100% client-side text processing
([`.docs/1_PRD.md` §7, guarantees G1–G5](../docs/1_PRD.md)). Report as **critical** if you find
any code path that:

- sends field text, keystrokes, or selections anywhere — network, storage outside the `tfx:`
  schema ([`2_ARCHITECTURE.md` §7](../docs/2_ARCHITECTURE.md)), or native messaging;
- observes password/credit-card fields (the blocklist is
  [`3_UX_FLOW.md` §3.2](../docs/3_UX_FLOW.md));
- injects site-derived text as HTML anywhere in the extension (XSS via the suggestion card).

## Scope

- **In scope:** extension code in `src/`, `manifest.json`, bundled `src/data/*`, released store
  packages.
- **Out of scope:** social engineering, compromised publisher accounts, vulnerabilities in
  Chrome/Chromium itself.

## Supported versions

| Version          | Supported |
| ---------------- | --------- |
| `1.0.x` (`main`) | ✅        |
| older            | ❌        |
