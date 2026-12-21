# Stage 003: Windows Chrome Stable packaged smoke test and M1 sign-off evidence

- Campaign: [004](../004-plan.md)
- Status: draft
- Depends on: Stage 002
- Line budget: 400 lines

## Description

Add the Windows Chrome Stable packaged-ZIP smoke test script and runbook, execute it against the M1 WXT release ZIP, and record M1 verification evidence in `docs/test-matrix.md` and `CHANGELOG.md`.

## Entry state

- Stage 002 is complete (all automated Playwright M1 E2E tests pass in CI).

## Exit state

- `scripts/smoke-windows-chrome.ps1` and `docs/m1-smoke-checklist.md` validate the packaged M1 Chrome ZIP on Windows Chrome Stable.
- `docs/test-matrix.md` and `CHANGELOG.md` record observed M1 gate evidence and confirm `M1` exit criteria are satisfied.

## Scope and exclusions

- **In scope:** Windows Chrome Stable packaged smoke script, runbook, and M1 sign-off evidence updates in `docs/test-matrix.md` and `CHANGELOG.md`.
- **Exclusions:** Edge/Firefox packaged smoke tests (`M4`) and `M2` Basic workflow features.

## Target files and modules

- `scripts/smoke-windows-chrome.ps1`
- `docs/m1-smoke-checklist.md`
- `docs/test-matrix.md`
- `CHANGELOG.md`

## Contracts preserved

- Only record observed, verified results from running on the packaged M1 ZIP; never mark `M1` complete with unresolved M1-blocking audit items from Campaign 001.

## Validation

- Execute `scripts/smoke-windows-chrome.ps1` against the M1 packaged ZIP on Windows Chrome Stable and verify PNG capture, preview, `Save PNG`, provisional `PAGE_TOO_LARGE` boundary behavior, and abort/cleanup behavior, then submit evidence for repository owner M1 release sign-off.

## Evidence

- _Pending execution._

## Risks and rollback

- **Risk:** Packaged ZIP differing from unpacked dev build (manifest/asset paths); mitigate by testing directly from the extracted WXT release ZIP.
- **Rollback:** Revert the stage commit; update `docs/test-matrix.md` if a packaged issue is found.

## Parts

Parts register: [004-0003-parts.md](004-0003-parts.md)

- [ ] 001: Add Windows Chrome Stable packaged-ZIP smoke test runbook and verification script (~210 lines)
- [ ] 002: Record M1 gate evidence in docs/test-matrix.md and CHANGELOG.md for M1 sign-off (~190 lines)
