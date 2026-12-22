# Stage 002: Unlisted page driver (measure, scroll-and-settle, actual offsets, idempotent restore)

- Campaign: [003](../003-plan.md)
- Status: push-ready
- Depends on: Stage 001
- Line budget: 700 lines

## Description

Implement the programmatically injected WXT unlisted page driver (`entrypoints/capture.ts` + `lib/capture/page-driver.ts`) to measure page/viewport/scroll origin, snapshot only modified styles, scroll-and-settle, report actual observed scroll coordinates, and restore scroll/styles idempotently even if worker contact is lost.

## Entry state

- Stage 001 is complete (`lib/storage/` passes Vitest) and Campaign `002` message contracts (`MEASURE`, `SCROLL_AND_SETTLE`, `CANCEL`, `CLEANUP`) exist.

## Exit state

- `entrypoints/capture.ts` and `lib/capture/page-driver.ts` handle `MEASURE`, `SCROLL_AND_SETTLE`, and idempotent `CLEANUP` bound to `jobId`.
- Original scroll position and modified styles are restored in a `finally`-equivalent path on completion, cancel, error, or bounded worker-disconnect fail-safe.
- Vitest tests verify measurement, actual-offset reporting, style/scroll restoration, and disconnect fail-safe.

## Scope and exclusions

- **In scope:** bounded top-level vertical measurement, reversible style snapshotting, scroll-and-settle, actual `window.scrollX`/`window.scrollY` reporting, idempotent `CLEANUP`, and worker-disconnect fail-safe.
- **Exclusions:** horizontal (X/Y) scrolling, nested scrollers (`CAP-03`), iframe injection (`CAP-04`), fixed-element suppression (`CAP-05`), and `tabs.captureVisibleTab` calls (Stage 003).

## Target files and modules

- `entrypoints/capture.ts`
- `lib/capture/page-driver.ts`
- `lib/capture/__tests__/page-driver.test.ts`

## Contracts preserved

- No binary persistence or direct `captureVisibleTab` calls in the page driver.
- Report actual observed browser scroll coordinates, never requested positions.
- **Trust the cleanup:** webpage remains usable and returned to original scroll position on completion or abort.

## Validation

- Run `npx tsc --noEmit`, ESLint, Prettier check, and `npx vitest run lib/capture/__tests__/page-driver.test.ts`.

## Evidence

- Parts 001–003 (2026-12-21): Added `lib/capture/page-driver.ts` (`PageDriver` with injectable host: bounded measurement, inline `scroll-behavior` snapshot/restore, scroll-and-settle with actual observed offsets and `UNSTABLE_LAYOUT` timeout, idempotent cleanup, 60 s worker-disconnect fail-safe) and `entrypoints/capture.ts` (WXT unlisted `capture.js` with job-bound message guard, `MEASURE`/`SCROLL_AND_SETTLE`/`CLEANUP` handlers, listener detach on cleanup or fail-safe). `lib/capture/__tests__/page-driver.test.ts` (11 tests) passes with tsc, ESLint, Prettier check, and `wxt build` emits `capture.js`.

## Risks and rollback

- **Risk:** Page mutating layout mid-capture or smooth-scroll CSS delaying scroll settling; mitigate by snapshotting/restoring only targeted scroll behavior styles and bounding settle waits with layout stability checks (`UNSTABLE_LAYOUT`).
- **Rollback:** Revert the stage commit; background coordinator is not wired until Stage 003.

## Parts

Parts register: [003-0002-parts.md](003-0002-parts.md)

- [x] 001: Implement page/viewport/scroll measurement and reversible style snapshotting (~230 lines)
- [x] 002: Implement scroll-and-settle loop, actual observed offset reporting, idempotent finally-cleanup, and worker-disconnect fail-safe (~260 lines)
- [x] 003: Add Vitest tests for measurement, actual-offset reporting, style/scroll restoration, and disconnect fail-safe (~210 lines)
