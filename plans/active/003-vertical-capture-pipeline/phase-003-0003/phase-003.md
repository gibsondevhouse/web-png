# Stage 003: Background coordinator, rate-limit throttle, compositor, and abort/restart recovery

- Campaign: [003](../003-plan.md)
- Status: draft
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

- _Pending execution._

## Risks and rollback

- **Risk:** `OffscreenCanvas.convertToBlob` or `createImageBitmap` limitations in MV3 service worker; mitigate by running a quick spike in Part 001 and using a single `offscreen` document if needed.
- **Rollback:** Revert the stage commit; no M1 release build is shipped yet.

## Parts

Parts register: [003-0003-parts.md](003-0003-parts.md)

- [ ] 001: Implement Canvas 2D / OffscreenCanvas compositor (createImageBitmap, overlap crop, bitmap close, PAGE_TOO_LARGE guard, PNG encode) (~280 lines)
- [ ] 002: Implement background single-job coordinator, 2-calls/sec rate-limit throttler, pre/post-slice tab/document checks, and restart reconciliation (~340 lines)
- [ ] 003: Add Vitest coordinator/compositor tests and update docs/architecture.md and CHANGELOG.md (~230 lines)
