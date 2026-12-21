# Stage 003: Pure vertical stitch geometry, pixel-scale/edge-rounding math, and Vitest suite

- Campaign: [002](../002-plan.md)
- Status: draft
- Depends on: Stage 002
- Line budget: 500 lines

## Description

Implement and unit-test pure vertical stitch geometry in `lib/imaging/`, including scroll stride planning, pixel-scale derivation from actual bitmap vs. captured viewport dimensions, integer edge rounding, overlap cropping, bottom-strip coverage verification, and pixel/byte budget guards.

## Entry state

- Stage 002 is complete (`lib/capture/` contracts and error codes including `PAGE_TOO_LARGE` exist and pass Vitest).

## Exit state

- `lib/imaging/geometry.ts` and `lib/imaging/budget.ts` provide pure, deterministic vertical stitch planning and budget enforcement.
- Vitest tests verify single viewport, long vertical, uneven final stride, fractional DPR, bottom-strip coverage, and budget-overflow rejection.

## Scope and exclusions

- **In scope:** pure vertical geometry, scale/rounding math, overlap cropping, coverage verification, pixel/byte budget guard, and Vitest unit tests.
- **Exclusions:** horizontal (X/Y) tiling (`M2`), `createImageBitmap`/Canvas 2D compositing (Campaign 003), and multipart tab splitting (`M2`).

## Target files and modules

- `lib/imaging/geometry.ts`
- `lib/imaging/budget.ts`
- `lib/imaging/__tests__/geometry.test.ts`

## Contracts preserved

- Consistent integer edge rounding, pixel scale derived from actual bitmap and captured viewport dimensions, exact bottom-strip coverage, and fail-closed `PAGE_TOO_LARGE` rejection before allocation using provisional M1 application safety limits (`16,384 px` max width/height, `64,000,000` max total pixels, `256,000,000` bytes max estimated RGBA allocation, conservative peak-memory estimate including intermediate buffers; never silently truncate or auto-raise limits per machine).

## Validation

- Run `npx tsc --noEmit`, ESLint, Prettier check, and `npx vitest run` (all unit tests pass).

## Evidence

- _Pending execution._

## Risks and rollback

- **Risk:** Off-by-one pixel gaps or double seams at fractional zoom/DPR; mitigate with invariant assertions in `geometry.ts` and parameterized Vitest cases for fractional scales and uneven final strides.
- **Rollback:** Revert the stage commit; pure library module with no runtime side effects.

## Parts

Parts register: [002-0003-parts.md](002-0003-parts.md)

- [ ] 001: Implement pure vertical scroll stride planning, pixel-scale derivation, and integer edge-rounding/crop math (~200 lines)
- [ ] 002: Implement pixel/byte budget guard and coverage verifier (~120 lines)
- [ ] 003: Add Vitest unit tests for single viewport, long vertical, uneven final stride, fractional DPR, and budget overflow (~180 lines)
