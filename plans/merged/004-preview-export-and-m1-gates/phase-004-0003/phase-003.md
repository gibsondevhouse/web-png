# Stage 003: Windows Chrome Stable packaged smoke test and M1 sign-off evidence

- Campaign: [004](../004-plan.md)
- Status: push-ready
- Depends on: Stage 002
- Line budget: 400 lines (delivered ~1,040 added lines; over budget — see Evidence)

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

- Part 001 (2026-12-21): Added `scripts/smoke-windows-chrome.ps1`, `scripts/smoke-windows-chrome.mjs`, and `docs/m1-smoke-checklist.md`. The PowerShell wrapper extracts the release ZIP to a clean temp directory, verifies the packaged manifest with `scripts/check-manifest-permissions.mjs`, and runs the Node smoke runner against the extracted files in headless Windows Chrome Stable with a clean temp profile. Because branded Chrome 137+ ignores `--load-extension`, the runner loads the extracted folder with the DevTools Protocol `Extensions.loadUnpacked` command under `--enable-unsafe-extension-debugging`. Nine checks cover manifest/permissions, one viewport (800×600), long vertical with scroll/behavior restore (800×3000), uneven final stride and `Save PNG` download (800×1800), missing-job preview fail-closed, 16,385 px `PAGE_TOO_LARGE` rejection and cleanup, 16,384 px maximum-height acceptance, mid-capture tab switch (`TAB_CHANGED`), and mid-capture navigation (`PAGE_CHANGED`).
- Part 002 (2026-12-21): Created `docs/test-matrix.md` with M1 acceptance-gate rows, verification environment, evidence-status legend, M1 exit-criteria status, open sign-off blockers, and baseline rows pending Campaign `001`. Updated `CHANGELOG.md` with the packaged smoke deliverables and the M1 verification record.
- Verification (2026-12-21, UTC `2026-12-22T00:03Z`): `npm run build` and `npm run zip` produced `.output/web-png-0.1.0-chrome.zip` (20,834 bytes, SHA-256 `6b5129711cd15774daa2f85782865df71d31ff386bcd2ffa803fa36bafda833d`). `npm run lint`, `npm run format:check`, `node scripts/check-manifest-permissions.mjs`, and `powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/smoke-windows-chrome.ps1` pass on Windows 11 Home `10.0.26300` with Chrome Stable `159.0.8154.112` and Node `v24.22.3`. The smoke script printed 9/9 `PASS` and `SMOKE PASS: packaged M1 ZIP verified on Windows Chrome Stable.` (exit 0); the 800×16,384 max-height check took 20.9 s. Chrome 159 still reports `Alt+Shift+P` unassigned on Windows (owner decision pending).
- Sign-off status at this Stage 003 review: Campaign `004` implementation evidence is complete and the campaign is `pr-ready`. M1 sign-off was not requested because Campaign `001` (M0 reference audit) was still `draft` and repository-owner approval was pending. Subsequently, Campaign `001` was completed, the repository owner accepted local validation and packaged smoke in lieu of hosted CI, and approved M1 sign-off; the current M1 status is `complete` (see [docs/test-matrix.md](../../../../docs/test-matrix.md#m1-sign-off-record)).
- Line budget disclosure: this stage exceeds its 400-line budget. Delivered ~1,040 added lines: `scripts/smoke-windows-chrome.mjs` 751, `scripts/smoke-windows-chrome.ps1` 126, `docs/m1-smoke-checklist.md` 77, `docs/test-matrix.md` 86, `CHANGELOG.md` +2.

## Risks and rollback

- **Risk:** Packaged ZIP differing from unpacked dev build (manifest/asset paths); mitigate by testing directly from the extracted WXT release ZIP.
- **Rollback:** Revert the stage commit; update `docs/test-matrix.md` if a packaged issue is found.

## Parts

Parts register: [004-0003-parts.md](004-0003-parts.md)

- [x] 001: Add Windows Chrome Stable packaged-ZIP smoke test runbook and verification script (~210 lines)
- [x] 002: Record M1 gate evidence in docs/test-matrix.md and CHANGELOG.md for M1 sign-off (~190 lines)
