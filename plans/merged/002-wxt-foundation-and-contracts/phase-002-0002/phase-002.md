# Stage 002: Typed job state machine, message schema, manifest, and error contracts

- Campaign: [002](../002-plan.md)
- Status: push-ready
- Depends on: Stage 001
- Line budget: 550 lines

## Description

Define and unit-test the shared typed contracts under `lib/capture/`: job states, job manifest & part descriptors, runtime message schema with `jobId` and sequence-number validation, and user-facing failure codes.

## Entry state

- Stage 001 is complete (`tsc --noEmit`, ESLint, Prettier, and Vitest are configured and passing).

## Exit state

- `lib/capture/` exports strict TypeScript types and runtime validators for all job states (`preparing`, `capturing`, `composing`, `ready`, `failed`, `canceled`), all 8 message types, job manifests, and all 10 user-facing error codes.
- Vitest unit tests verify legal/illegal state transitions, stale/duplicate/unknown job message rejection, and error contract completeness.

## Scope and exclusions

- **In scope:** `lib/capture/types.ts`, `lib/capture/state-machine.ts`, `lib/capture/messages.ts`, `lib/capture/errors.ts`, and `lib/capture/__tests__/contracts.test.ts`.
- **Exclusions:** IndexedDB persistence (Campaign 003), Chrome runtime listeners (Campaign 003), and pure stitch geometry (Stage 003).

## Target files and modules

- `lib/capture/types.ts`
- `lib/capture/state-machine.ts`
- `lib/capture/messages.ts`
- `lib/capture/errors.ts`
- `lib/capture/__tests__/contracts.test.ts`

## Contracts preserved

- Exact states: `preparing`, `capturing`, `composing`, `ready`, `failed`, `canceled`.
- Exact messages: `CAPTURE_START`, `MEASURE`, `SCROLL_AND_SETTLE`, `TILE_READY`, `CANCEL`, `CLEANUP`, `JOB_READY`, `JOB_FAILED` with required `jobId` and tile sequence numbers.
- Exact errors: `UNSUPPORTED_PAGE`, `TAB_CHANGED`, `PAGE_CHANGED`, `CAPTURE_RATE_LIMIT`, `PAGE_TOO_LARGE`, `UNSTABLE_LAYOUT`, `STORAGE_FULL`, `ENCODE_FAILED`, `SAVE_FAILED`, `CANCELED`.

## Validation

- Run `npx tsc --noEmit`, ESLint, Prettier check, and `npx vitest run lib/capture/__tests__/contracts.test.ts`.

## Evidence

- Parts 001–003 (2026-12-21): Added `lib/capture/types.ts` (schema-versioned job manifest, source binding, extent, part descriptor, ordered-part and state validation), `lib/capture/errors.ts` (all 10 error codes with one recovery suggestion each and `CaptureJobError`), `lib/capture/state-machine.ts` (six-state transition guards and `JobStateMachine`), `lib/capture/messages.ts` (typed validators for all 8 message types, timeout fields on request messages, `CaptureMessageGuard` rejecting stale/unknown jobs, duplicate tiles, and out-of-sequence tiles while keeping CLEANUP idempotent), and `lib/capture/__tests__/contracts.test.ts` (16 tests). `npx tsc --noEmit`, ESLint, Prettier check, and `npx vitest run lib/capture/__tests__/contracts.test.ts` pass. Actual size is about 1,260 lines against the 550-line stage estimate because runtime validators and exhaustive tests are included.

## Risks and rollback

- **Risk:** Implicit `any` or loose discriminated unions allowing stale/out-of-order tiles; mitigate with exhaustive `switch` checks and runtime type guards tested in Vitest.
- **Rollback:** Revert the stage commit; no runtime entrypoints depend on it yet.

## Parts

Parts register: [002-0002-parts.md](002-0002-parts.md)

- [x] 001: Define job manifest, part descriptor, and user-facing error code contracts (~180 lines)
- [x] 002: Implement job state machine and typed message validators (~200 lines)
- [x] 003: Add Vitest unit tests covering state transitions, message guards, and error contracts (~170 lines)
