# Changelog

All notable changes to Web PNG will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

### Added

- Initialized WXT MV3 extension scaffold with strict TypeScript, ESLint, Prettier, Vitest, and committed `package-lock.json`.
- Configured minimal M1 manifest in `wxt.config.ts` with `activeTab` and `scripting` permissions, `capture-page` command (`Alt+Shift+P`), and no `default_popup`.
- Added `scripts/check-manifest-permissions.mjs` and `.github/workflows/ci.yml` to enforce typecheck, lint, formatting, unit tests, WXT build/zip, `AGPL-3.0-only` license metadata, and M1 manifest permissions.
- Added [docs/architecture.md](docs/architecture.md) documenting M1 module boundaries, minimal permissions, privacy rules, and `AGPL-3.0-only` licensing.
