# Stage 002: Deterministic Playwright fixtures and automated M1 E2E gate suite

- Campaign: [004](../004-plan.md)
- Status: draft
- Depends on: Stage 001
- Line budget: 750 lines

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

- _Pending execution._

## Risks and rollback

- **Risk:** Extension service worker startup or keyboard-shortcut dispatch timing in automated Chromium; mitigate with explicit service-worker readiness waits and deterministic local HTTP fixtures.
- **Rollback:** Revert the stage commit; extension runtime code is unaffected.

## Parts

Parts register: [004-0002-parts.md](004-0002-parts.md)

- [ ] 001: Add persistent Chromium extension Playwright harness and deterministic vertical/marker fixtures (~250 lines)
- [ ] 002: Implement E2E tests for one viewport, long vertical, uneven final stride, toolbar/Alt+Shift+P, and Save PNG (~260 lines)
- [ ] 003: Implement E2E tests for tab switch, navigation, tab close, capture exception, quota failure, stale job, and worker restart (~240 lines)
