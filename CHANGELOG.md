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
- Added IndexedDB job persistence in `lib/storage/` (`web-png-captures` v1: `manifests` and `blobs` stores) with atomic ready commit, quota-to-`STORAGE_FULL` mapping, 24 h ready-job expiry, 10 min orphan sweep, and startup reconciliation.
- Added unlisted page driver `entrypoints/capture.ts` (`capture.js`) and `lib/capture/page-driver.ts` for bounded measurement, scroll-and-settle with actual observed offsets, reversible inline scroll-behavior and scroll-position restoration, idempotent cleanup, and a 60 s fail-safe.
- Added worker-first PNG compositor `lib/imaging/compositor.ts` using `OffscreenCanvas` and Canvas 2D: budget check before allocation, incremental geometry-driven crops, bitmap `close()` in `finally`, full-coverage check, PNG signature check, and `ENCODE_FAILED`/`PAGE_CHANGED` mapping.
- Added single-job capture coordinator in `lib/capture/coordinator.ts`, 550 ms capture throttle in `lib/capture/rate-limit.ts`, Chrome adapter in `lib/capture/browser-adapter.ts`, and service-worker wiring in `entrypoints/background.ts` (toolbar action, `Alt+Shift+P`, startup reconciliation). Preview opens only after cleanup and an atomic ready commit.
- Added Vitest suites for storage (7 tests), page driver (11 tests), and coordinator/compositor (19 tests), using test-only devDependency `fake-indexeddb` (MIT); 80 tests pass. A Chromium 159 tall-page run with the built `capture.js` produced a valid 800×3000 PNG with exact seam and bottom markers and restored the source page.
