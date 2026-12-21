# Stage 001: Opaque-ID preview tab, accessible status/error UI, and blob Save PNG

- Campaign: [004](../004-plan.md)
- Status: push-ready
- Depends on: none
- Line budget: 650 lines

## Description

Build the M1 preview tab (`entrypoints/preview/`) and extension-page blob `Save PNG` exporter (`lib/export/blob-download.ts`) loading job manifests and PNG blobs from IndexedDB by opaque `jobId`, with accessible keyboard-focusable controls and fail-closed error handling.

## Entry state

- Campaign `003` is merged (`entrypoints/background.ts` opens preview with opaque `jobId` after atomic `ready` commit in IndexedDB).

## Exit state

- Opening the preview tab for a `ready` job renders the full-resolution PNG and enables `Save PNG` via extension-page blob download (no `downloads` permission).
- Missing, expired, `failed`, or `canceled` jobs display an accessible status/error message with one recovery suggestion and disable export.
- Unit tests verify preview state/error rendering and safe blob URL lifecycle management.

## Scope and exclusions

- **In scope:** `entrypoints/preview/index.html`, `entrypoints/preview/main.ts`, `entrypoints/preview/styles.css` (native HTML/CSS with selectively extracted tokens from `linear-design-system/tokens/tokens.css`, no UI framework), `lib/export/blob-download.ts`, and `lib/export/__tests__/blob-download.test.ts`.
- **Exclusions:** zoom toggle, drag-out, clipboard copy, right-click menu, issue reporting (`M2`), JPEG/PDF export (`M2`), and Playwright E2E suite (Stage 002).

## Target files and modules

- `entrypoints/preview/index.html`
- `entrypoints/preview/main.ts`
- `entrypoints/preview/styles.css`
- `lib/export/blob-download.ts`
- `lib/export/__tests__/blob-download.test.ts`

## Contracts preserved

- Preview URL uses opaque `jobId` only; never renders arbitrary page HTML in extension UI.
- Keyboard-focusable controls, visible focus rings, and accessible status/error regions.
- Blob URLs are released safely on unload / after download handoff, never while a download still relies on them; exports fail closed on non-`ready` or missing blobs.

## Validation

- Run `npx tsc --noEmit`, ESLint, Prettier check, `npx vitest run`, and WXT build/zip.

## Evidence

- Part 001 (2026-12-21): Added `entrypoints/preview/index.html`, `entrypoints/preview/styles.css`, and `entrypoints/preview/main.ts` loading opaque-ID captures from IndexedDB with accessible `role="alert"` error states, recovery suggestions, and keyboard focus styles.
- Part 002 (2026-12-21): Added `lib/export/blob-download.ts` (`resolvePreviewState`, `buildPngFilename`, `downloadPngBlob`) with PNG signature validation, fail-closed `SAVE_FAILED` guards, and deferred idempotent blob URL revocation wired into `entrypoints/preview/main.ts`.
- Part 003 (2026-12-21): Added `lib/export/__tests__/blob-download.test.ts` (6 tests); full `format:check`, `lint`, `typecheck`, `vitest run` (86 tests), `wxt build`, `wxt zip`, and `check-manifest-permissions.mjs` pass.

## Risks and rollback

- **Risk:** Revoking object URL synchronously after `anchor.click()` cancelling the download in Chromium; mitigate by deferring revocation past download initiation / page unload.
- **Rollback:** Revert the stage commit; background capture pipeline remains intact.

## Parts

Parts register: [004-0001-parts.md](004-0001-parts.md)

- [x] 001: Build opaque-job-ID preview page with accessible status/error states, recovery suggestions, and keyboard focus (~250 lines)
- [x] 002: Implement extension-page blob Save PNG export with safe blob URL lifecycle and fail-closed guards (~210 lines)
- [x] 003: Add unit tests for preview state/error rendering and blob download lifecycle (~190 lines)
