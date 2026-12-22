# Campaign 002: WXT Foundation, Shared Contracts, and Stitch Geometry

## Metadata

- Milestone: M1 — Prove capture
- Domain: extension-and-capture
- Lifecycle: architecture
- Status: pr-ready
- Owner: agent (approval authority: repository owner)
- Source revision: `2be559b` (`main` baseline)
- Target: repo root config, `wxt.config.ts`, minimal stub `entrypoints/background.ts`, `lib/capture/`, `lib/imaging/`, `.github/workflows/`, `docs/architecture.md`, `CHANGELOG.md`
- Branch or PR: `campaign/002-wxt-foundation-and-contracts`
- Depends on: none
- Line budget: 1,600 lines

## Description

Scaffold the Web PNG extension workspace using strict TypeScript + WXT (vanilla template) + plain HTML/CSS, establish CI quality and manifest-permission gates, define the typed job state machine, message schema, manifest, and error contracts, and implement pure, unit-tested vertical stitch geometry.

Once merged, Campaigns 003 and 004 can build the runtime capture pipeline and preview UI against stable, tested contracts.

## Source evidence

- Specification baseline: [spec your coding agent.md](../../../-the-dream/spec%20your%20coding%20agent.md)
- Proposed stack & boundaries: Node.js LTS (supported LTS release verified with WXT compatibility before pinning in CI) with committed lockfile, WXT dev/build/zip, `tsc --noEmit`, ESLint, Prettier, and Vitest in `002` (Playwright browser E2E is deferred to `004`).
- Repository prerequisite: Git (`main`, `.gitignore`, initial commit including `LICENSE` (`AGPL-3.0-only`)) is initialized before executing `002`; GitHub remote configuration is a prerequisite for hosted Actions CI, not local development.
- Minimal M1 permissions: `activeTab` and `scripting` (no `default_popup` for the one-click toolbar action).
- Parallelism: touches foundation config, `lib/capture/`, `lib/imaging/`, CI workflows, and architecture/changelog docs; parallel-safe with Campaign 001.

## Scope

- Initialize WXT (vanilla template) with strict TypeScript, native HTML/CSS, ESLint, Prettier, Vitest, and committed `package-lock.json` (verify local Node/npm versions and supported LTS + WXT compatibility via `--version` during Stage 001). Declare `"license": "AGPL-3.0-only"` in `package.json` to match the root `LICENSE`.
- Configure `wxt.config.ts` with minimal M1 MV3 permissions (`activeTab`, `scripting`), toolbar action/command (`Alt+Shift+P`) declarations without `default_popup`, and a minimal scaffold-only `entrypoints/background.ts` (bare minimum required for WXT to emit and validate `manifest.json`, with no unnecessary listeners; `003` owns actual background behavior).
- Add GitHub Actions CI running typecheck (`tsc --noEmit`), lint, formatting check, Vitest, WXT build/zip, generated manifest permission verification, and a `package.json` `"license": "AGPL-3.0-only"` check.
- Define shared typed contracts in `lib/capture/` and `lib/imaging/`:
  - Job states: `preparing`, `capturing`, `composing`, `ready`, `failed`, `canceled`.
  - Message schema: `CAPTURE_START`, `MEASURE`, `SCROLL_AND_SETTLE`, `TILE_READY`, `CANCEL`, `CLEANUP`, `JOB_READY`, `JOB_FAILED` (requiring `jobId` and sequence numbers on tile messages).
  - Job manifest (`schemaVersion`, `jobId`, tab/document binding, timestamp, extent, pixel dimensions, state, warnings, ordered part descriptors, temporary expiry).
  - User-facing error codes: `UNSUPPORTED_PAGE`, `TAB_CHANGED`, `PAGE_CHANGED`, `CAPTURE_RATE_LIMIT`, `PAGE_TOO_LARGE`, `UNSTABLE_LAYOUT`, `STORAGE_FULL`, `ENCODE_FAILED`, `SAVE_FAILED`, `CANCELED`.
- Implement pure vertical stitch geometry in `lib/imaging/`: scroll stride planning, overlap cropping, pixel-scale derivation from actual bitmap vs. captured viewport dimensions, consistent integer edge rounding, bottom-strip coverage verification, and provisional M1 `PAGE_TOO_LARGE` application safety limits (`16,384 px` max width/height, `64,000,000` max total pixels, `256,000,000` bytes max estimated RGBA allocation, conservative peak-memory estimate including intermediate buffers enforced before allocation; never auto-raise per machine).
- Write comprehensive Vitest unit tests for state transitions, message validation, and vertical stitch geometry (single viewport, long vertical, uneven final stride, fractional scale, budget overflow).
- Initialize `docs/architecture.md` and `CHANGELOG.md`.

## Out of scope

- Runtime browser capture (`chrome.tabs.captureVisibleTab`), page script injection, or IndexedDB storage (Campaign 003).
- Preview UI tab, blob download, or Playwright E2E fixtures (Campaign 004).
- Horizontal (X/Y) tiling, nested scrollers, iframes, JPEG/PDF export, or Premium/Enterprise features (`M2`–`M4`).

## Target behavior

- Running `npm run build` / WXT zip produces an MV3 Chrome package whose generated `manifest.json` contains only the approved M1 permissions (`activeTab`, `scripting`).
- Pure geometry functions deterministically compute tile positions and pixel crops with zero missing bottom stripes and reject oversized captures before surface allocation.
- Invalid state transitions, unknown job IDs, or out-of-sequence tile messages are rejected cleanly by shared contract validators.

## Effects

- Data and migration: defines `schemaVersion` and manifest/descriptor types for IndexedDB persistence in Campaign 003.
- Security and authorization: locks minimal MV3 permissions in CI; enforces `jobId` and sequence-number binding on runtime messages; keeps runtime assets bundled locally.
- UI and interaction: registers toolbar action (no `default_popup`) and `Alt+Shift+P` command (`CAP-01`).
- Failure and recovery: models every M1 failure code explicitly so downstream components fail closed on unknown coverage.

## Acceptance criteria

- [x] `tsc --noEmit`, ESLint, Prettier, Vitest, and WXT build/zip pass in CI and locally.
- [x] Generated `manifest.json` permission check passes in CI with only `activeTab` and `scripting` (and no `default_popup`).
- [x] Unit tests verify all job state transitions, message/error schemas, and vertical stitch geometry (one viewport, long vertical, uneven final stride, fractional DPR, budget limit).
- [x] `docs/architecture.md` and `CHANGELOG.md` are created and document the M1 boundaries, permissions, the `AGPL-3.0-only` project license, and bundled dependency license obligations.

## Risks

- WXT / TypeScript / ESLint version compatibility on the local Node LTS toolchain; mitigate by checking `<tool> --version` in `env-preflight` and pinning compatible versions in `package-lock.json`.
- Integer rounding drift at fractional DPR; mitigate by testing fractional scale factors explicitly in Vitest against expected pixel bounds.

## Rollback

- Revert the PR or branch; no existing runtime code or user storage exists prior to this campaign.

## Definition of done

- [x] Every acceptance criterion has evidence.
- [x] No placeholder or stub is presented as complete behavior.
- [x] No secrets or sensitive evidence are committed.

## Stages

- [ ] [Stage 001: WXT MV3 scaffold, strict TS, lint/format, and CI permission gate](phase-002-0001/phase-001.md) (~550 lines)
- [x] [Stage 002: Typed job state machine, message schema, manifest, and error contracts](phase-002-0002/phase-002.md) (~550 lines)
- [x] [Stage 003: Pure vertical stitch geometry, pixel-scale/edge-rounding math, and Vitest suite](phase-002-0003/phase-003.md) (~500 lines)
