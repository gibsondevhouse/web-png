# M1 Packaged Smoke Checklist (Windows Chrome Stable)

Runbook for the Campaign `004` Stage `003` packaged smoke test of the Milestone `M1` release ZIP on Windows Chrome Stable. The automated script is [scripts/smoke-windows-chrome.ps1](../scripts/smoke-windows-chrome.ps1) with its Node runner [scripts/smoke-windows-chrome.mjs](../scripts/smoke-windows-chrome.mjs).

## Artifact and environment record

Recorded run values (replace for each new run; the script prints them):

| Item                    | Value                                                                     |
| ----------------------- | ------------------------------------------------------------------------- |
| Run date                | 2026-12-22 local (UTC `2026-12-22T05:12Z`)                                |
| Windows version         | Windows 11 Home `10.0.26300`                                              |
| Chrome Stable version   | `159.0.8154.112`                                                          |
| Chrome executable path  | `C:\Program Files\Google\Chrome\Application\chrome.exe`                   |
| Node.js / npm version   | Node `v24.22.3` / npm `10.9.4`                                            |
| Release ZIP path        | `.output/web-png-0.1.0-chrome.zip`                                        |
| Release ZIP size        | 20,832 bytes                                                              |
| Release ZIP SHA-256     | `26171d5d1b71e2e2a43c52a0357546ccca4a0d9e7a0c1a300d00a2e834ab5daa`        |
| Tester / approval owner | Agent run (Campaign 004 Stage 003); repository owner approved M1 sign-off |
| Result                  | 9/9 packaged checks `PASS`, exit 0                                        |

## Automated run

Prerequisites:

1. Windows 10 or 11 with Google Chrome Stable installed at the standard location (`C:\Program Files\Google\Chrome\Application\chrome.exe`) or pass `-ChromePath`.
2. Node.js 22.12+ with `npm ci` completed in the repository.
3. A fresh M1 release ZIP: run `npm run build` and `npm run zip` from the release-candidate worktree.

Run from the repository root:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/smoke-windows-chrome.ps1
```

Optional parameters: `-ZipPath <path-to-zip>` selects a ZIP other than the newest `.output\web-png-*-chrome.zip`; `-ChromePath <chrome.exe>` selects a Chrome install; `-KeepTemp` keeps the extracted files for inspection.

What the script does:

1. Extracts the release ZIP into a clean temporary directory (`%TEMP%\webpng-m1-smoke-<guid>\extension`).
2. Runs `scripts/check-manifest-permissions.mjs` on the extracted `manifest.json` (MV3, permissions `activeTab` + `scripting` only, no host or optional permissions, no `default_popup`, command `capture-page` = `Alt+Shift+G`).
3. Launches the installed Windows Chrome Stable in headless mode with a clean temporary profile (`%TEMP%\webpng-smoke-profile-*`) and passes `--enable-unsafe-extension-debugging`.
4. Loads the extracted release files with the DevTools Protocol command `Extensions.loadUnpacked` (branded Chrome 137+ ignores `--load-extension`).
5. Serves deterministic local marker fixtures on `127.0.0.1` and runs the packaged checks below.
6. Deletes the temporary extraction directory and Chrome profile (unless `-KeepTemp`) and exits `0` only when every check passes.

Expected checks (all must print `PASS`):

| #   | Check                                                                 | Expected outcome                                                                                                                                                                                                      |
| --- | --------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Package loads in Chrome Stable with minimal manifest permissions      | Extension installs from the extracted ZIP, listeners register, runtime permissions are exactly `activeTab` + `scripting` with no origins, command declared as `Alt+Shift+G`.                                          |
| 2   | One viewport capture produces 800x600 PNG with markers                | Toolbar action captures the 420 px fixture to an 800×600 PNG matching top and bottom marker rows; job is `ready`; source state is unchanged.                                                                          |
| 3   | Long vertical capture stitches seams and restores scroll state        | 3000 px fixture starting at `scrollY` 420 with smooth scrolling produces an 800×3000 PNG with exact seam/top/bottom markers; original scroll position and scroll-behavior are restored.                               |
| 4   | Uneven final stride capture and Save PNG download verify              | 1800 px fixture produces an 800×1800 PNG with last-stripe markers; `Save PNG` downloads `web-png-127.0.0.1-<date>-<time>.png` whose decoded pixels match the preview; no extra page opens and no permission is added. |
| 5   | Missing job preview fails closed with accessible recovery             | Opening `preview.html?job=missing-job-id` shows a `role="alert"` error with recovery text and a disabled `Save PNG` button.                                                                                           |
| 6   | Oversized page is rejected with `PAGE_TOO_LARGE` and cleaned up       | A 16,385 px page fails with `PAGE_TOO_LARGE`, stores no blob, opens no preview, and restores the source page.                                                                                                         |
| 7   | Maximum-height page at 16,384 px is captured within the limit         | A 16,384 px page produces a valid 800×16,384 PNG with exact seam/top/bottom markers; proves the provisional `16,384 px` maximum height boundary in real Chrome Stable.                                                |
| 8   | Mid-capture tab switch aborts with `TAB_CHANGED` and restores source  | Switching tabs mid-capture fails the job with `TAB_CHANGED`, stores no blob, opens no preview, and restores the source scroll position and style.                                                                     |
| 9   | Mid-capture navigation aborts with `PAGE_CHANGED` and restores source | Navigating mid-capture fails the job with `PAGE_CHANGED`, stores no blob, opens no preview, and leaves the new document state clean.                                                                                  |

The script ends with `SMOKE PASS: 9/9 packaged checks passed on Chrome <version>.` and exits `0`.

## Release owner sign-off checklist

- [x] The ZIP under test was built from the current `main` worktree with `npm run build` and `npm run zip`, and its SHA-256 is recorded above.
- [x] `scripts/smoke-windows-chrome.ps1` exited `0` and all 9 packaged checks printed `PASS`.
- [x] The manifest permission check passed on the extracted `manifest.json` (`activeTab`, `scripting` only).
- [x] The automated run showed no unexpected permission prompt or extra extension page.
- [x] Results and environment values are recorded in [docs/test-matrix.md](test-matrix.md).
- [x] Open release notes are reviewed: `Alt+Shift+G` was assigned and triggered by a real key press in headed Chromium 159; hosted GitHub CI was not run because no Git remote is configured, and the repository owner accepted local verification as sufficient.
- [x] Repository owner approved Milestone `M1` sign-off in [plans/milestones.md](../plans/milestones.md).

## Notes and limits

- The smoke run is headless and uses an isolated temporary profile, so it does not touch the user's normal Chrome profile or downloads. `Save PNG` is verified through the browser download stream to a temporary file.
- The provisional `PAGE_TOO_LARGE` limits are `16,384 px` per side, `64,000,000` pixels, and `256,000,000` bytes estimated peak RGBA memory. The packaged smoke run browser-validates the height boundary (800×16,384 accepted, 16,385 rejected) at an 800×600 viewport and DPR 1; the pixel-count and peak-memory limits stay covered by unit tests in M1.
- Branded Chrome 137+ ignores `--load-extension`; the script relies on the DevTools Protocol `Extensions.loadUnpacked` command with `--enable-unsafe-extension-debugging`. If a future Chrome Stable removes that command, load the extracted folder manually via `chrome://extensions` (Developer mode → Load unpacked) and run the same fixture checks by hand.
