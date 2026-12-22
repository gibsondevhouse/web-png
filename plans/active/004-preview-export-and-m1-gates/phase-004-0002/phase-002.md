# Stage 002: Deterministic Playwright fixtures and automated M1 E2E gate suite

- Campaign: [004](../004-plan.md)
- Status: push-ready
- Depends on: Stage 001
- Line budget: 750 lines (delivered ~1,450 added lines; over budget — see Evidence)

## Description

Set up Playwright with a persistent Chromium extension context, build deterministic local capture fixtures, and automate every M1 acceptance gate in CI (`tests/e2e/`).

## Entry state

- Stage 001 is complete (`entrypoints/preview/` and `lib/export/` pass unit tests and WXT builds cleanly).

## Exit state

- Playwright E2E suite passes against the built MV3 extension for all 4 M1 acceptance-gate rows:
  1. One viewport, long vertical page, and uneven final stride (PNG signature, decoded dimensions, top/seam/last-stripe markers).
  2. Toolbar activation, `Alt+Shift+P` command, and `Save PNG` (preview opens only when ready, downloaded PNG decodes, no unexpected permission prompt).
  3. Mid-capture tab switch, navigation, and tab close (no wrong-tab image persists/exports; source cleaned up if reachable).
  4. Capture exception, quota failure, stale job, and worker restart (no false success, no permanently modified page, no deadlocked job).
- `.github/workflows/ci.yml` runs the Playwright M1 E2E suite on every PR.

## Scope and exclusions

- **In scope:** `playwright.config.ts`, deterministic local HTML fixtures, E2E specs for M1 geometry and abort/recovery gates, and CI workflow integration.
- **Exclusions:** Windows Chrome Stable manual/packaged smoke script and M1 sign-off docs (Stage 003).

## Target files and modules

- `playwright.config.ts`
- `tests/e2e/fixtures/*`
- `tests/e2e/capture-geometry.spec.ts`
- `tests/e2e/abort-and-recovery.spec.ts`
- `.github/workflows/ci.yml`

## Contracts preserved

- Synthetic fixtures only (no live external sites in automated tests); decoded PNG bytes and fixture markers are asserted directly.
- CI fails on any type, lint, unit, E2E, or unexpected-permission failure.

## Validation

- Run `npx playwright test` against the built WXT extension in persistent Chromium context and verify all M1 E2E specs pass without skipped or relaxed assertions.

## Evidence

- Part 001 (`204c4b8`, 2026-12-21): Added `playwright.config.ts`, the persistent Chromium extension harness, a local row-marker fixture server (`127.0.0.1`, 800×600 viewport), and marker cases for one viewport, long vertical (3000 px with 16 px overlap), and uneven final stride (1800 px with a 32 px last stripe). Pinned test-only `@playwright/test@^1.65.2` (Chromium 1255 / Chrome for Testing 159.0.8154.6) and `@types/node@^24.19.5`; added Playwright output folders to ignore lists.
- Part 002 (`078c1e6`, 2026-12-21): Added 5 tests in `tests/e2e/capture-geometry.spec.ts` for one viewport, long vertical, and uneven final stride marker geometry, PNG dimensions, preview-only-after-ready, decodable `Save PNG` download, no extra page or permission prompt, and `capture-page` command dispatch. Real toolbar activation uses the browser-level CDP `Extensions.triggerAction` on the tab target; the harness waits for `action.onClicked.hasListeners()` and `commands.onCommand.hasListeners()` before triggering because Chromium drops a click sent before listener registration. Finding: Chromium 159 reserves `Alt+Shift+P` (and `Alt+Shift+C/X/Z/W`) for tab groups on Windows/Linux, so `chrome.commands.getAll()` reports `shortcut: ""`; the manifest keeps `Alt+Shift+P` for parity and the test records the assigned shortcut in a `chrome-assigned-shortcut` annotation (owner decision pending).
- Part 003 (`b14f539`, 2026-12-21): Added 7 tests in `tests/e2e/abort-and-recovery.spec.ts` for mid-capture tab switch (`TAB_CHANGED`), navigation (`PAGE_CHANGED`), tab close (explicit failure, `TAB_CHANGED` or `PAGE_CHANGED`), capture exception (`PAGE_CHANGED`), quota failure (`STORAGE_FULL`), startup cleanup/reconciliation of seeded IndexedDB records, and worker restart mid-capture (old job reconciled to failed `CANCELED`, source reclaimed, new capture ready). Wired `npx playwright install --with-deps chromium` and `npm run test:e2e` into `.github/workflows/ci.yml`.
- Driver fixes found by the E2E suite: `72f4412` makes `scrollAndSettle` wait for the clamped target before settling; `8fcfdd0` resolves the computed `scroll-behavior` before `window.scrollTo()` (Blink can otherwise use stale `smooth` in the same task) and waits two animation frames (250 ms bounded fallback for hidden tabs) before returning, because `captureVisibleTab` can return the pre-scroll frame. Unit tests cover slow scroll starts, unreachable targets, and cleanup during the paint wait. A page that cannot reach a planned stop (for example, mandatory scroll snapping) now fails closed with `UNSTABLE_LAYOUT` instead of settling on another offset.
- Verification (2026-12-21): `npm test` passes 89 tests (6 files); `npm run test:e2e` passes all 12 Playwright tests in 3 consecutive full runs (33.2–33.4 s each) and one final run after the docs update (33.3 s); `npx tsc --noEmit`, `npm run lint`, `npm run format:check`, `npm run build`, `npm run zip`, and `node scripts/check-manifest-permissions.mjs` pass. The updated CI workflow has not run on GitHub yet; all E2E evidence above is from local Windows Chromium 159.0.8154.6.
- Line budget disclosure: this stage exceeds its 750-line budget. Target files total 1,423 lines (harness 542, geometry spec 257, abort spec 396, fixture server 74, markers 81, config 14, CI additions 6), plus 103 changed lines in the page driver and its unit tests and 16 lines of tooling config.

## Risks and rollback

- **Risk:** Extension service worker startup or keyboard-shortcut dispatch timing in automated Chromium; mitigate with explicit service-worker readiness waits and deterministic local HTTP fixtures.
- **Rollback:** Revert the stage commits. Runtime changes are limited to two scroll/capture timing fixes in `lib/capture/page-driver.ts`; reverting them restores the previous driver timing behavior.

## Parts

Parts register: [004-0002-parts.md](004-0002-parts.md)

- [x] 001: Add persistent Chromium extension Playwright harness and deterministic vertical/marker fixtures (~250 lines)
- [x] 002: Implement E2E tests for one viewport, long vertical, uneven final stride, toolbar/Alt+Shift+P, and Save PNG (~260 lines)
- [x] 003: Implement E2E tests for tab switch, navigation, tab close, capture exception, quota failure, stale job, and worker restart (~240 lines)
