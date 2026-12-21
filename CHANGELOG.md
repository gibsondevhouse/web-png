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
- Added the opaque-ID preview page (`entrypoints/preview/`) with accessible `role="alert"` error states, recovery suggestions, keyboard focus styles, and extension-page blob `Save PNG` export (`lib/export/blob-download.ts`) with PNG signature validation, fail-closed `SAVE_FAILED` guards, and deferred idempotent blob URL revocation, plus 6 unit tests.
- Added a Playwright E2E suite (`tests/e2e/`) with 12 tests for M1 capture geometry/markers, toolbar and `capture-page` command activation, preview-only-when-ready, decodable `Save PNG` download, mid-capture tab switch/navigation/tab close, capture exception, IndexedDB quota failure, startup cleanup/reconciliation, and worker restart. Test-only devDependencies: `@playwright/test@^1.65.2` (Apache-2.0) and `@types/node@^24.19.5` (MIT). CI now installs Playwright Chromium and runs `npm run test:e2e`; unit tests total 89 across 6 files.

### Fixed

- Page driver now returns from `scrollAndSettle` only after the clamped scroll target is reached with stable samples, resolves the computed `scroll-behavior` before `window.scrollTo()` so Blink cannot use a stale `smooth` style, and waits two animation frames (250 ms bounded fallback for hidden tabs) before returning so `captureVisibleTab` cannot capture the pre-scroll frame. Pages that cannot reach a planned stop (for example, mandatory scroll snapping) now fail closed with `UNSTABLE_LAYOUT`. Deterministic unit tests cover slow scroll starts, unreachable targets, and cleanup during the paint wait.
