# Stage 003: Background coordinator, rate-limit throttle, compositor, and abort/restart recovery

- Campaign: [003](../003-plan.md)
- Status: push-ready
- Depends on: Stage 002
- Line budget: 850 lines

## Description

Implement the PNG compositor (`lib/imaging/compositor.ts`, using worker `OffscreenCanvas` or a single `entrypoints/offscreen.html` document if required) and the MV3 background single-job coordinator (`entrypoints/background.ts`) with Chrome 2-calls/sec rate-limit throttling, pre/post-slice tab/document identity checks, abort/restart recovery, and opaque-ID preview launch.

## Entry state

- Stage 001 (`lib/storage/`) and Stage 002 (`entrypoints/capture.ts`) are complete and passing Vitest.

## Exit state

- Toolbar action and `Alt+Shift+P` (`CAP-01`) start a single coordinated capture job (`CAP-02` vertical).
- Compositor decodes slices with `createImageBitmap`, crops overlaps via Campaign 002 geometry, closes bitmaps after draw, enforces `PAGE_TOO_LARGE` before allocation, and encodes PNG (`ENCODE_FAILED` on error).
- Tab switch (`TAB_CHANGED`), navigation/resize (`PAGE_CHANGED`), tab close, cancel (`CANCELED`), or worker restart aborts cleanly, cleans up the page if reachable, and opens preview only after cleanup and atomic `ready` commit.
- `docs/architecture.md` and `CHANGELOG.md` record the worker-first `OffscreenCanvas` technical decision (browser compatibility, memory behavior, performance, failure handling, and accept/reject rationale) and any repository-owner-approved `offscreen` fallback (no `storage` permission in M1).

## Scope and exclusions

- **In scope:** compositor, background coordinator, rate-limit throttler, identity/lifecycle guards, restart reconciliation, Vitest coordinator/compositor suite, and architecture/changelog updates.
- **Exclusions:** preview page HTML/CSS/export implementation and Playwright E2E suite (Campaign 004).

## Target files and modules

- `entrypoints/background.ts`
- `lib/imaging/compositor.ts`
- `entrypoints/offscreen.html` (optional — only if OffscreenCanvas worker spike requires it)
- `entrypoints/offscreen/main.ts` (optional — paired with `offscreen.html` if needed)
- `lib/capture/__tests__/coordinator.test.ts`
- `docs/architecture.md`
- `CHANGELOG.md`

## Contracts preserved

- **Trust the pixels / Trust the source / Trust the cleanup:** discard suspected mixed-tab slices, never silently truncate oversized captures, and never open preview before cleanup and atomic `ready` commit.
- Respect Chrome's 2 calls/sec `captureVisibleTab` limit with extension-wide throttling and bounded transient retry.
- Attempt worker-first `OffscreenCanvas` with bounded spike acceptance/stopping criteria; only introduce `entrypoints/offscreen.html` + `offscreen` permission if testing proves the worker path cannot satisfy M1 requirements, with a documented technical decision and repository owner approval.
- Manifest changes and `scripts/check-manifest-permissions.mjs` updates must be atomic in the same commit; no `storage` permission in M1.

## Validation

- Run `npx tsc --noEmit`, ESLint, Prettier check, `npx vitest run`, WXT build/zip, and manifest permission check.

## Evidence

- Parts 001–003 (2026-12-21): Added `lib/imaging/compositor.ts` (worker-first `OffscreenCanvas` surface, budget check before surface allocation, incremental cropping with Campaign 002 geometry, bitmap `close()` in `finally`, full-coverage verification, PNG signature check, `ENCODE_FAILED` mapping), `lib/capture/rate-limit.ts` (550 ms spacing, at least 500 ms), `lib/capture/coordinator.ts` (single-job lock, startup reconciliation, source and document identity checks before/after each slice, bounded rate-limit retry, cancellation, cleanup before encode, atomic ready commit, preview launch only after commit), `lib/capture/browser-adapter.ts`, wired `entrypoints/background.ts` (toolbar action, `capture-page` command, startup sweep), and `lib/capture/__tests__/coordinator.test.ts` (19 tests including direct compositor guards). Full suite: 80 tests pass; `tsc --noEmit`, ESLint, Prettier check, WXT build/zip, and manifest permission check pass. Real Chromium `159.0.8154.6` tall-page spike with the built `capture.js` (temporary harness with host permissions, not committed): 800×600 viewport and 3000 px fixture produced a valid 800×3000 PNG with exact top, seam, and bottom marker pixels; source scroll restored to 420 px and inline `scroll-behavior: smooth` restored; one ready manifest and 47,421-byte PNG blob stored. Worker-first `OffscreenCanvas` accepted; no `offscreen` or `storage` permission added. Preview navigation is invoked only after the ready commit; `preview.html` itself belongs to Campaign 004. Actual Campaign 003 size is 1,706 production and 1,446 test lines in `lib/` and `entrypoints/`, above the campaign and stage estimates. Review-pass fixes: compositor construction errors map to `ENCODE_FAILED`; a fresh `capture.js` injection reclaims a stale page driver after a worker restart; the capture throttle waits before scroll-and-settle and extends spacing from the actual capture call; `failJob`, `cancelJob`, and `reconcileInterruptedJob` each use one read-write transaction; adapter failures before job creation return `UNSUPPORTED_PAGE`.

## Risks and rollback

- **Risk:** `OffscreenCanvas.convertToBlob` or `createImageBitmap` limitations in MV3 service worker; mitigate by running a quick spike in Part 001 and using a single `offscreen` document if needed.
- **Rollback:** Revert the stage commit; no M1 release build is shipped yet.

## Parts

Parts register: [003-0003-parts.md](003-0003-parts.md)

- [x] 001: Implement Canvas 2D / OffscreenCanvas compositor (createImageBitmap, overlap crop, bitmap close, PAGE_TOO_LARGE guard, PNG encode) (~280 lines)
- [x] 002: Implement background single-job coordinator, 2-calls/sec rate-limit throttler, pre/post-slice tab/document checks, and restart reconciliation (~340 lines)
- [x] 003: Add Vitest coordinator/compositor tests and update docs/architecture.md and CHANGELOG.md (~230 lines)
