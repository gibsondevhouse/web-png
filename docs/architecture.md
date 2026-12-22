# Web PNG Architecture (M1)

## M1 Scope and Boundaries

Milestone 1 (**Prove capture**) delivers a minimal Chrome desktop MV3 extension supporting:

- One-click toolbar action and `Alt+Shift+G` keyboard command (`capture-page`).
- Bounded top-level vertical capture and stitching of the active tab.
- Restoration of original page scroll position and mutated styles.
- An opaque preview tab opened only after cleanup and an atomic `ready` state commit.
- Extension-page blob PNG download (`Save PNG`) and safe abort/recovery on tab switch, navigation, or worker failure.

Out of scope for M1: horizontal X/Y tiling, nested scrollers, cross-origin iframes, JPEG/PDF export, capture history UI, and account/Premium features (`M2`–`M4`).

## Module Boundaries

- `entrypoints/background.ts`: MV3 service worker. Creates the IndexedDB job store, reconciles interrupted jobs on startup, and owns the single-job capture coordinator. Listens for the toolbar action and the `capture-page` command. No `default_popup`.
- `entrypoints/capture.ts`: WXT unlisted script (`capture.js`) injected on demand via `chrome.scripting`. Guards messages by `jobId`, handles `MEASURE`, `SCROLL_AND_SETTLE`, and `CLEANUP`, reports actual scroll offsets, and restores state on cleanup or a 60 s worker-disconnect fail-safe.
- `entrypoints/preview/`: Extension tab opened by opaque `jobId` after cleanup and ready commit (delivered in Campaign `004`). Reads metadata and image blobs from IndexedDB, exposes keyboard-focusable controls, and triggers blob PNG download.
- `lib/capture/`:
  - Shared typed contracts: job state machine (`preparing`, `capturing`, `composing`, `ready`, `failed`, `canceled`), runtime message schema (`CAPTURE_START`, `MEASURE`, `SCROLL_AND_SETTLE`, `TILE_READY`, `CANCEL`, `CLEANUP`, `JOB_READY`, `JOB_FAILED`), `schemaVersion`-tagged job manifest, and user-facing error codes.
  - `page-driver.ts`: Injectable page driver—bounded measurement, inline scroll-behavior snapshot/restore, scroll-and-settle with actual observed offsets (flushes the computed scroll-behavior before scrolling, waits for the clamped target and stable samples, then waits for a painted frame), idempotent cleanup, and fail-safe timer.
  - `rate-limit.ts`: Capture throttle enforcing at least 500 ms between `captureVisibleTab` calls (550 ms default; Chrome allows at most 2 calls/sec).
  - `coordinator.ts`: Single-job lock, source tab/document identity checks before and after slices, retries, cancellation, cleanup before encode, atomic ready commit, startup reconciliation, and preview launch only after commit.
  - `browser-adapter.ts`: Chrome-facing adapter (script injection, tab/document probing, `captureVisibleTab`, `createImageBitmap`, preview tab opening).
- `lib/imaging/`: Pure, unit-tested vertical stitch geometry and budget guards—scroll stride planning, pixel-scale derivation from bitmap vs. viewport dimensions, integer edge rounding, overlap cropping, bottom-strip coverage checks, and M1 `PAGE_TOO_LARGE` limits (`16,384 px` max width/height, `64,000,000` max total pixels, `256,000,000` bytes max estimated RGBA allocation). `compositor.ts` stitches slices on an `OffscreenCanvas` 2D context, checks the budget before surface allocation, closes each bitmap in `finally`, verifies full coverage, checks the PNG signature, and maps failures to `ENCODE_FAILED` or `PAGE_CHANGED`.
- `lib/storage/`: IndexedDB persistence (database `web-png-captures`, version 1): `manifests` keyed by `jobId` and `blobs` keyed by `blobKey` with a `jobId` index. Provides atomic ready commit, quota-to-`STORAGE_FULL` mapping, 24 h ready-job expiry, 10 min orphan sweep, startup reconciliation, and ready-only reads. Avoids `chrome.storage` in M1.
- `lib/export/`: Extension-page blob download for PNG output in M1. Optional `downloads` permission is deferred to `M2`.
- `entrypoints/offscreen.html`: Omitted in M1. The worker-first `OffscreenCanvas` path is retained: a real Chromium 159 capture of an 800×600 viewport over a 3000 px fixture produced a valid 800×3000 PNG from the built `capture.js`, so no offscreen document or `offscreen` permission is needed.

## M1 Permissions and Privacy

- **MV3 manifest permissions:** `activeTab` and `scripting` only.
- **Action and command:** `action.default_title` with no `default_popup`; `commands.capture-page` bound to `Alt+Shift+G`.
- **Excluded in M1:** `downloads`, `storage`, `offscreen`, `tabs`, `webNavigation`, and all host permissions.
- **Enforcement:** `scripts/check-manifest-permissions.mjs` verifies the built `.output/chrome-mv3/manifest.json` in CI. Any permission change requires atomic updates to `wxt.config.ts`, `scripts/check-manifest-permissions.mjs`, `docs/architecture.md`, and `CHANGELOG.md`.
- **Privacy:** All capture data stays local in IndexedDB and extension memory. Runtime assets are bundled locally with no remote executable code. Logs must never include URL query strings, page titles, DOM snapshots, cookies, or pixel data.

## Automated Verification

- **Unit and contract tests:** Vitest (`npm test`, 89 tests across 6 files) covers contracts, geometry, storage, page driver, coordinator/compositor, and preview export helpers.
- **Playwright E2E suite:** `tests/e2e/` runs against the built extension in `.output/chrome-mv3` using a persistent Chromium context (`channel: 'chromium'`, headless, 800×600, DPR 1) and a local HTTP server on an ephemeral `127.0.0.1` port that serves deterministic 1-px row-marker fixtures (one viewport, 3000 px long vertical, 1800 px uneven final stride, and a second 600 px page for tab-switch/navigation tests).
  - `tests/e2e/capture-geometry.spec.ts` (6 registered tests): PNG signature/dimensions and marker rows at top, seams, stops, and bottom stripes; toolbar activation opens the preview only after `ready`, with no extra page or permission prompt; `Save PNG` download decodes to the same markers; the headless command test validates dispatch and unknown-command handling; an opt-in headed test (`WEB_PNG_E2E_MANUAL_SHORTCUT=1`) checks actual `Alt+Shift+G` activation.
  - `tests/e2e/abort-and-recovery.spec.ts` (7 tests): mid-capture tab switch, navigation, and tab close; capture exception and IndexedDB quota failure; startup cleanup/reconciliation of seeded expired, stale, and interrupted jobs; worker restart mid-capture.
  - The harness triggers the real toolbar action through the browser-level CDP `Extensions.triggerAction` on the tab target and waits for `action.onClicked.hasListeners()` and `commands.onCommand.hasListeners()` before triggering, because Chromium drops a click sent before listener registration. The default headless command test replays `chrome.commands.onCommand.dispatch('capture-page')` in the service worker after a toolbar grant. A separate opt-in headed test uses an actual `Alt+Shift+G` key press with no toolbar permission priming.
  - Fault injection patches service-worker globals (`chrome.tabs.captureVisibleTab`, `IDBObjectStore.prototype.put` for the `blobs` store) and kills the worker through CDP `Target.closeTarget`; the restarted worker's state is read through the preview page.
  - **Chromium 159 shortcut finding:** Chromium reserves `Alt+Shift+P` for tab groups on Windows/Linux. Web PNG uses `Alt+Shift+G`; a headed Windows Chromium test confirmed Chrome assigned it and a real key press started capture without toolbar permission priming. The automated headless suite separately exercises the command listener.
  - **Driver timing notes:** Blink can use a stale computed `scroll-behavior` for `window.scrollTo()` in the same task as an inline style change, so the driver resolves `getComputedStyle(root).scrollBehavior` before scrolling. After a settled scroll, the driver waits two animation frames (bounded 250 ms fallback for hidden tabs) before returning, because `captureVisibleTab` reads the last presented frame and can return the pre-scroll frame. The settled offset must be within 1 px of the clamped stop; pages that cannot reach a planned stop (for example, mandatory scroll snapping) fail closed with `UNSTABLE_LAYOUT` after the scroll timeout.
- **CI:** `.github/workflows/ci.yml` runs typecheck, lint, format check, unit tests, build, zip, manifest permission check, `npx playwright install --with-deps chromium`, and `npm run test:e2e`.

## Licensing and Bundled Dependencies

- **Project license:** `AGPL-3.0-only` (see [LICENSE](../LICENSE) and `"license": "AGPL-3.0-only"` in [package.json](../package.json)).
- **Bundled runtime dependencies and assets:** None in M1. All packages currently declared in `package.json` (`wxt`, `typescript`, `vite`, `vitest`, `fake-indexeddb`, `eslint`, `prettier`, and plugins) are `devDependencies` used at build, lint, and test time and are not shipped in the extension bundle.
- **Test-only dependencies:** `fake-indexeddb@^6.2.9` (MIT) provides the IndexedDB implementation for Vitest storage and coordinator tests. `@playwright/test@^1.65.2` (Apache-2.0) and `@types/node@^24.19.5` (MIT) drive the E2E suite. None of these are shipped in the extension bundle.
- **Future obligation:** Any runtime library, font, icon, or third-party asset added to the built extension must be recorded here with its SPDX license, upstream source, and redistribution obligations.
