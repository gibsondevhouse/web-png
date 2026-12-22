# Campaign 004: Opaque Preview Tab, Save PNG, and M1 Release Gates

## Metadata

- Milestone: M1 — Prove capture
- Domain: ui-export-and-editor
- Lifecycle: validation
- Status: merged
- Release sign-off: pending [M1 blocker closure](../../../docs/test-matrix.md#m1-sign-off-blockers-open) (Stage 003 evidence recorded)
- Owner: agent (approval authority: repository owner)
- Source revision: `e632eb0` (`campaign/003-vertical-capture-pipeline`)
- Target: `entrypoints/preview/`, `lib/export/`, Playwright fixtures & E2E suite, Windows Chrome Stable smoke test
- Branch or PR: `campaign/004-preview-export-and-m1-gates`
- Depends on: 001, 003
- Line budget: 1,800 lines (Stage 002 delivered ~1,450 lines against its 750-line budget; Stage 003 delivered ~1,040 lines against its 400-line budget; disclosed in stage evidence)

## Description

Build the M1 opaque-ID preview tab and extension-page blob `Save PNG` export (`VIEW-01` core), then prove the entire M1 pipeline end-to-end with deterministic Playwright extension fixtures and a Windows Chrome Stable packaged smoke test.

Once merged, all M1 exit criteria and capture invariants are verified with recorded evidence, completing Milestone `M1`.

## Source evidence

- Specification baseline: [spec your coding agent.md](../../../-the-dream/spec%20your%20coding%20agent.md)
- Feature IDs: core `VIEW-01`, `CAP-01`, core `CAP-02`, and all M1 Acceptance and release gates.
- Export & UI constraints: extension-page blob download in M1 (no `downloads` permission); opaque `jobId` in preview URL; real keyboard-focusable controls, visible focus, accessible status/errors; never render arbitrary page HTML in extension UI; release blob URLs only when no longer needed.

## Scope

- `entrypoints/preview/` (native HTML/CSS + strict TS, reusing selectively extracted design tokens from `linear-design-system/` without a UI framework or full design-system dependency):
  - Load job manifest and PNG blob from IndexedDB by opaque `jobId`.
  - Render full-resolution PNG preview with accessible status/error display, keyboard-focusable controls, visible focus states, and one recovery suggestion per failure code.
  - Provide `Save PNG` using extension-page blob download (`lib/export/`) without requesting `downloads` permission, revoking blob URLs safely after download handoff / tab unload.
- Deterministic Playwright extension E2E suite (persistent Chromium context) covering all M1 acceptance gates:
  - One viewport, long vertical page, and uneven final stride fixtures: verify PNG signature, decoded dimensions, top, seams, and last stripe markers.
  - Toolbar activation, `Alt+Shift+P` command, and `Save PNG`: verify preview opens only when `ready`, downloaded PNG decodes, and no unexpected permission prompt appears.
  - Mid-capture tab switch, navigation, and tab close: verify no wrong-tab image persists or exports, and source is cleaned up if reachable.
  - Capture exception, storage quota failure, stale job, and worker restart: verify no false success, no permanently modified page, and no deadlocked job.
- Windows Chrome Stable packaged smoke test against the built WXT release ZIP, browser validation of provisional M1 `PAGE_TOO_LARGE` limits, and recorded M1 sign-off evidence in `docs/test-matrix.md` / `CHANGELOG.md` (for repository owner release approval).

## Out of scope

- Zoomed-out/zoomed-in click toggle, drag-out, clipboard copy, right-click menu, issue reporting (`VIEW-01..04` full scope, `M2`).
- JPEG/PDF export, Files/history page, Options page, and optional `downloads` permission (`M2`).
- Premium editor and cross-browser Edge/Firefox/locale verification (`M3`–`M4`).

## Target behavior

- Opening the preview tab for a `ready` job displays the stitched PNG and exports a valid, full-resolution PNG file via `Save PNG` without any `downloads` permission prompt.
- Opening the preview tab for a `failed`, `canceled`, or missing/expired `jobId` shows an accessible error message with one clear recovery suggestion and blocks export.
- All automated Playwright M1 gate tests and the Windows Chrome Stable packaged smoke test pass cleanly.

## Effects

- Data and migration: reads completed `ready` job manifests and PNG blobs from IndexedDB; cleans up temporary preview blob URLs safely.
- Security and authorization: uses opaque `jobId` in preview URL; never injects or renders untrusted page HTML in extension UI; zero new manifest permissions required.
- UI and interaction: accessible keyboard navigation, visible focus indicators, and clear error recovery guidance.
- Failure and recovery: exports fail closed if job state is not `ready` or blob data is missing/corrupted.

## Acceptance criteria

- [x] One viewport, long vertical page, and uneven final stride fixtures pass PNG signature, decoded dimensions, top, seam, and last-stripe marker checks.
- [x] Toolbar activation, `Alt+Shift+P` command, and `Save PNG` open preview only when ready, produce a decodable PNG, and trigger no unexpected permission prompt.
- [x] Mid-capture tab switch, navigation, and tab close tests pass with no wrong-tab image persisted/exported and source cleaned up where reachable.
- [x] Capture exception, quota failure, stale job, and worker restart tests pass with no false success, no permanently modified page, and no deadlocked job.
- [x] Windows Chrome Stable packaged smoke test passes on the M1 release build and evidence is recorded.

## Risks

- Playwright extension service-worker or shortcut (`Alt+Shift+P`) testing flakiness in headless/headed Chromium; mitigate by running persistent Chromium context with deterministic local fixtures and explicit readiness hooks.
- Blob URL revoked before browser completes download; mitigate by deferring revocation past download initiation / page unload.

## Rollback

- Revert the campaign branch; no M1 release artifact is shipped externally.

## Definition of done

- [x] Every acceptance criterion has evidence.
- [x] No placeholder or stub is presented as complete behavior.
- [x] No secrets or sensitive evidence are committed.

## Stages

- [x] [Stage 001: Opaque-ID preview tab, accessible status/error UI, and blob Save PNG](phase-004-0001/phase-001.md) (~650 lines)
- [x] [Stage 002: Deterministic Playwright fixtures and automated M1 E2E gate suite](phase-004-0002/phase-002.md) (~750 lines)
- [x] [Stage 003: Windows Chrome Stable packaged smoke test and M1 sign-off evidence](phase-004-0003/phase-003.md) (~400 lines)
