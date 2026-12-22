# Stage 001: IndexedDB job manifest and binary blob store with expiry and orphan cleanup

- Campaign: [003](../003-plan.md)
- Status: push-ready
- Depends on: none
- Line budget: 650 lines

## Description

Implement extension-local IndexedDB persistence for capture job manifests and binary PNG blobs (`lib/storage/`), including atomic `ready` state commits, temporary artifact expiry, quota-exceeded error mapping (`STORAGE_FULL`), and orphan/stale job cleanup on startup.

## Entry state

- Campaign `002` contracts (`lib/capture/types.ts`, `lib/capture/errors.ts`, `lib/capture/state-machine.ts`) exist and pass Vitest.

## Exit state

- `lib/storage/db.ts`, `lib/storage/jobs.ts`, and `lib/storage/cleanup.ts` persist and retrieve job manifests and PNG blobs by opaque `jobId`.
- Quota failures map cleanly to `STORAGE_FULL`, `ready` preview jobs expire after `24 hours`, and orphaned non-`ready` jobs expire `10 minutes` after their last durable heartbeat/progress update (with an immediate startup sweep reconciling interrupted jobs into explicit failure states; actively running captures are never deleted solely because their creation timestamp is old).
- Vitest unit/integration tests pass for storage CRUD, atomic ready commit, quota failure, and stale job cleanup.

## Scope and exclusions

- **In scope:** IndexedDB schema, manifest CRUD, binary blob storage, atomic `ready` commit, `STORAGE_FULL` mapping, temporary expiry, orphan cleanup, and Vitest suite.
- **Exclusions:** `chrome.storage` options or `M2` Files/history UI (`FILE-01..03`).

## Target files and modules

- `lib/storage/db.ts`
- `lib/storage/jobs.ts`
- `lib/storage/cleanup.ts`
- `lib/storage/__tests__/storage.test.ts`

## Contracts preserved

- IndexedDB is the authoritative record of capture-job state (no `chrome.storage` / `storage` permission in M1); a restarted service worker must reconcile interrupted jobs into explicit failure states rather than assuming safe resume.
- No partial or non-`ready` job may be treated as exportable; ready-state commit and blob persistence are atomic.
- Never log URL query strings, page titles, DOM snapshots, cookies, or pixels.

## Validation

- Run `npx tsc --noEmit`, ESLint, Prettier check, and `npx vitest run lib/storage/__tests__/storage.test.ts`.

## Evidence

- Parts 001–003 (2026-12-21): Added `lib/storage/db.ts` (database `web-png-captures` v1 with `manifests` keyed by `jobId` and `blobs` keyed by `blobKey` plus a `jobId` index), `lib/storage/jobs.ts` (manifest CRUD, atomic ready commit, quota-to-`STORAGE_FULL` mapping, terminal failure/cancel, reconciliation, ready-only reads, delete), `lib/storage/cleanup.ts` (24 h ready expiry, 10 min orphan sweep, startup reconciliation), and `lib/storage/__tests__/storage.test.ts` (7 tests). `npx tsc --noEmit`, ESLint, Prettier check, and `npx vitest run lib/storage/__tests__/storage.test.ts` pass. Added test-only devDependency `fake-indexeddb` (MIT).

## Risks and rollback

- **Risk:** IndexedDB transaction abort or `QuotaExceededError` leaving orphan blobs; mitigate by separating transient writes from atomic `ready` commit and running startup orphan sweep.
- **Rollback:** Revert the stage commit; no runtime entrypoints wire `lib/storage/` until Stage 003.

## Parts

Parts register: [003-0001-parts.md](003-0001-parts.md)

- [x] 001: Implement IndexedDB schema, manifest CRUD, and binary blob persistence (~240 lines)
- [x] 002: Add atomic ready-state commit, temporary expiry, quota error mapping (STORAGE_FULL), and orphan cleanup (~210 lines)
- [x] 003: Add Vitest unit/integration tests for storage persistence, quota failures, and stale job eviction (~200 lines)
