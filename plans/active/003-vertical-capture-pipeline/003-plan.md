# Campaign 003: Vertical Capture Engine, Compositor, and IndexedDB Storage

## Metadata

- Milestone: M1 — Prove capture
- Domain: extension-and-capture
- Lifecycle: implementation
- Status: pr-ready
- Owner: agent (approval authority: repository owner)
- Source revision: `a21f8cd` (Campaign 002 `pr-ready` head; branch stacked on `campaign/002-wxt-foundation-and-contracts`)
- Target: `entrypoints/background.ts`, `entrypoints/capture.ts`, optional `entrypoints/offscreen.html`, `lib/imaging/`, `lib/storage/`
- Branch or PR: `campaign/003-vertical-capture-pipeline`
- Depends on: 002
- Line budget: 2,200 lines

## Description

Implement the M1 end-to-end MV3 vertical capture pipeline: IndexedDB job manifest and binary blob storage (`lib/storage/`), the unlisted page driver (`entrypoints/capture.ts`), the background single-job coordinator (`entrypoints/background.ts`), and the PNG compositor (OffscreenCanvas in worker or single offscreen document if required by spike).

Once merged, triggering Web PNG via toolbar click or `Alt+Shift+P` (`CAP-01`) captures bounded top-level vertical pages (`CAP-02`), composes a full PNG into IndexedDB, restores the source page, and handles tab/page/worker/storage failures without violating any capture invariant.

## Source evidence

- Specification baseline: [spec your coding agent.md](../../../-the-dream/spec%20your%20coding%20agent.md)
- Feature IDs: `CAP-01`, core `CAP-02`, and M1 capture invariants (Trust the pixels, Trust the source, Trust the cleanup).
- Chrome API constraints: `tabs.captureVisibleTab` cap of 2 calls/sec; MV3 service worker lifecycle and `activeTab` + `scripting` scoping; binary bytes stored in IndexedDB (not large base64 in Chrome settings or runtime messages).

## Scope

- `lib/storage/`: IndexedDB wrapper for job manifests and binary PNG blobs, quota/storage-full error mapping (`STORAGE_FULL`), temporary job artifact expiry, and orphan/stale job cleanup on startup.
- `entrypoints/capture.ts`: WXT unlisted page driver to measure page/viewport/scroll origin/zoom, snapshot only modified styles, scroll and wait for bounded settling, report actual observed scroll coordinates, restore scroll/styles in a `finally`-equivalent idempotent cleanup path, and enforce a bounded fail-safe if worker contact is lost.
- `entrypoints/background.ts`: register toolbar action and `Alt+Shift+P` command on startup; enforce single-job coordination; record `jobId`, `windowId`, `tabId`, and document identity; reject unsupported contexts (`UNSUPPORTED_PAGE`); throttle `captureVisibleTab` to ≤ 2 calls/sec with bounded transient retry; validate tab/document identity before and after each slice; abort and discard mixed-tab slices on tab switch (`TAB_CHANGED`), navigation/resize (`PAGE_CHANGED`), or cancellation (`CANCELED`); reconcile persisted IndexedDB jobs on worker restart (transitioning interrupted captures into explicit failure states rather than assuming safe resume, with no `storage` permission in M1); open preview tab with opaque `jobId` only after cleanup and atomic `ready` commit.
- Compositor (`lib/imaging/` + worker-first `OffscreenCanvas`, or single `entrypoints/offscreen.html` only if a bounded spike proves the worker path cannot satisfy M1 requirements, with a documented technical decision approved by the repository owner and atomic manifest + `scripts/check-manifest-permissions.mjs` update in the same commit): decode slices with `createImageBitmap`, composite on Canvas 2D using Campaign 002 geometry, close decoded bitmaps immediately after drawing, enforce provisional M1 pixel/byte budget (`PAGE_TOO_LARGE` — never silent truncation), and encode PNG (`ENCODE_FAILED` on error).

## Out of scope

- Horizontal (X/Y) capture, nested scrollers (`CAP-03`), iframe capture (`CAP-04`), fixed-element suppression (`CAP-05`), and multipart splitting (`CAP-06`) (deferred to `M2`).
- Preview tab UI rendering, blob download, and Playwright E2E suite (Campaign 004).

## Target behavior

- Clicking the toolbar icon or pressing `Alt+Shift+P` captures a vertical page, restores original scroll position and styles, commits an atomic `ready` manifest + PNG blob in IndexedDB, and triggers preview opening with an opaque `jobId`.
- Mid-capture tab switch, navigation, tab close, layout instability, rate-limit exhaustion, oversized page, storage quota failure, or worker restart aborts cleanly without persisting a corrupt or wrong-tab image.

## Effects

- **Data and migration:** IndexedDB is the authoritative record of capture-job state; restarted workers reconcile interrupted captures into explicit failure states rather than resuming.
- Security and authorization: never logs query strings, page titles, DOM snapshots, cookies, or pixels; validates `jobId` and sequence numbers on all messages; keeps M1 permissions at `activeTab` + `scripting` (no `storage` permission; `offscreen` only via approved fallback with atomic `scripts/check-manifest-permissions.mjs` update).
- UI and interaction: keeps capture non-blocking until `ready` (no focused preview mid-capture); restores user scroll position on success and abort.
- Failure and recovery: idempotent `CLEANUP` and worker-disconnect fail-safe ensure the source webpage remains usable.

## Acceptance criteria

- [x] Unit/integration tests cover IndexedDB manifest + blob persistence, quota failure (`STORAGE_FULL`), and stale/orphan job cleanup.
- [x] Compositor encodes valid PNGs from multi-slice bitmaps, closes bitmaps after draw, and rejects over-budget dimensions with `PAGE_TOO_LARGE`.
- [x] Background coordinator enforces single-job lock, ≤ 2 calls/sec capture throttling, pre/post-slice tab/document identity checks, and atomic `ready` commit before preview launch.
- [x] Page driver restores original scroll position and modified styles on both normal completion and abort/disconnect.
- [x] `docs/architecture.md` and `CHANGELOG.md` are updated with compositor choice and any permission changes.

## Risks

- `OffscreenCanvas` PNG encoding or lifecycle quirks in MV3 service worker; mitigate with an early spike in Stage 003 and clean fallback to a single `offscreen` document if needed.
- Service worker termination mid-capture; mitigate by persisting job state transitions and reconciling orphaned jobs on worker startup.

## Rollback

- Revert the campaign branch; IndexedDB schema changes are isolated to M1 development builds.

## Definition of done

- [x] Every acceptance criterion has evidence.
- [x] No placeholder or stub is presented as complete behavior.
- [x] No secrets or sensitive evidence are committed.

## Stages

- [x] [Stage 001: IndexedDB job manifest and binary blob store with expiry and orphan cleanup](phase-003-0001/phase-001.md) (~650 lines)
- [x] [Stage 002: Unlisted page driver (measure, scroll-and-settle, actual offsets, idempotent restore)](phase-003-0002/phase-002.md) (~700 lines)
- [x] [Stage 003: Background coordinator, rate-limit throttle, compositor, and abort/restart recovery](phase-003-0003/phase-003.md) (~850 lines)
