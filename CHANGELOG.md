# Changelog

All notable changes to Web PNG will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

### Added

- Initialized WXT MV3 extension scaffold with strict TypeScript, ESLint, Prettier, Vitest, and committed `package-lock.json`.
- Configured minimal M1 manifest in `wxt.config.ts` with `activeTab` and `scripting` permissions, `capture-page` command (`Alt+Shift+P`), and no `default_popup`.
- Added `scripts/check-manifest-permissions.mjs` and `.github/workflows/ci.yml` to enforce typecheck, lint, formatting, unit tests, WXT build/zip, `AGPL-3.0-only` license metadata, and M1 manifest permissions.
- Added [docs/architecture.md](docs/architecture.md) documenting M1 module boundaries, minimal permissions, privacy rules, and `AGPL-3.0-only` licensing.
- Added shared capture contracts in `lib/capture/`: schema-versioned job manifests and part descriptors, the six-state job machine, typed validators for all eight job messages, and ten user-facing error codes with recovery guidance.
- Added pure vertical stitch geometry and budget guards in `lib/imaging/`: stride planning, scale derived from actual bitmap dimensions, edge rounding, overlap cropping, bottom-strip coverage verification, and `PAGE_TOO_LARGE` limits (`16,384 px` per side, `64,000,000` pixels, `256,000,000` bytes peak RGBA).
