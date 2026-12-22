# Web PNG Architecture (M1)

## M1 Scope and Boundaries

Milestone 1 (**Prove capture**) delivers a minimal Chrome desktop MV3 extension supporting:

- One-click toolbar action and `Alt+Shift+P` keyboard command (`capture-page`).
- Bounded top-level vertical capture and stitching of the active tab.
- Restoration of original page scroll position and mutated styles.
- An opaque preview tab opened only after cleanup and an atomic `ready` state commit.
- Extension-page blob PNG download (`Save PNG`) and safe abort/recovery on tab switch, navigation, or worker failure.

Out of scope for M1: horizontal X/Y tiling, nested scrollers, cross-origin iframes, JPEG/PDF export, capture history UI, and account/Premium features (`M2`–`M4`).

## Module Boundaries

- `entrypoints/background.ts`: MV3 service worker. Scaffold-only in Campaign `002`; owns capture coordination, single-job rate limiting (`captureVisibleTab`), and lifecycle recovery in `003`. No `default_popup`.
- `entrypoints/capture.ts`: WXT unlisted script injected on demand via `chrome.scripting`. Measures document/viewport dimensions, applies reversible style/scroll changes, reports actual scroll offsets, and restores state in a `finally` path with a bounded fail-safe timer. No binary persistence or direct capture calls.
- `entrypoints/preview/`: Extension tab opened by opaque `jobId` after cleanup and ready commit. Reads metadata and image blobs from IndexedDB, exposes keyboard-focusable controls, and triggers blob PNG download.
- `lib/capture/`: Shared typed contracts for the job state machine (`preparing`, `capturing`, `composing`, `ready`, `failed`, `canceled`), runtime message schema (`CAPTURE_START`, `MEASURE`, `SCROLL_AND_SETTLE`, `TILE_READY`, `CANCEL`, `CLEANUP`, `JOB_READY`, `JOB_FAILED` with `jobId` and tile sequence numbers), `schemaVersion`-tagged job manifest, and user-facing error codes.
- `lib/imaging/`: Pure, unit-tested vertical stitch geometry—scroll stride planning, pixel-scale derivation from bitmap vs. viewport dimensions, integer edge rounding, overlap cropping, bottom-strip coverage checks, and M1 `PAGE_TOO_LARGE` safety limits (`16,384 px` max width/height, `64,000,000` max total pixels, `256,000,000` bytes max estimated RGBA allocation).
- `lib/storage/`: IndexedDB persistence for job manifests, binary image blobs, and heartbeat-based temporary expiry. Avoids `chrome.storage` in M1.
- `lib/export/`: Extension-page blob download for PNG output in M1. Optional `downloads` permission is deferred to `M2`.
- `entrypoints/offscreen.html`: Omitted in M1 while bounded compositing fits inside the service worker using `OffscreenCanvas`.

## M1 Permissions and Privacy

- **MV3 manifest permissions:** `activeTab` and `scripting` only.
- **Action and command:** `action.default_title` with no `default_popup`; `commands.capture-page` bound to `Alt+Shift+P`.
- **Excluded in M1:** `downloads`, `storage`, `offscreen`, `tabs`, `webNavigation`, and all host permissions.
- **Enforcement:** `scripts/check-manifest-permissions.mjs` verifies the built `.output/chrome-mv3/manifest.json` in CI. Any permission change requires atomic updates to `wxt.config.ts`, `scripts/check-manifest-permissions.mjs`, `docs/architecture.md`, and `CHANGELOG.md`.
- **Privacy:** All capture data stays local in IndexedDB and extension memory. Runtime assets are bundled locally with no remote executable code. Logs must never include URL query strings, page titles, DOM snapshots, cookies, or pixel data.

## Licensing and Bundled Dependencies

- **Project license:** `AGPL-3.0-only` (see [LICENSE](../LICENSE) and `"license": "AGPL-3.0-only"` in [package.json](../package.json)).
- **Bundled runtime dependencies and assets:** None in M1. All packages currently declared in `package.json` (`wxt`, `typescript`, `vite`, `vitest`, `eslint`, `prettier`, and plugins) are `devDependencies` used at build, lint, and test time and are not shipped in the extension bundle.
- **Future obligation:** Any runtime library, font, icon, or third-party asset added to the built extension must be recorded here with its SPDX license, upstream source, and redistribution obligations.
