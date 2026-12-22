# Campaign index

> Live dashboard of active, ready, and completed campaigns.

## Current milestone

- **M0 — Establish the reference:** Audit installed GoFullPage builds, tiers, account/support surfaces, and browser/locale differences; start the reference parity matrix alongside M1.
- **M1 — Prove capture:** Internal engineering milestone — toolbar/shortcut capture, bounded top-level vertical stitching, original-view restoration, preview, Save PNG, and safe abort/recovery.

## In progress now

| Lane | Campaign | Stage | Part | Branch or PR | Files it touches | Next action |
| --- | --- | --- | --- | --- | --- | --- |
| A | [002 — WXT Foundation, Shared Contracts, and Stitch Geometry](active/002-wxt-foundation-and-contracts/002-plan.md) | Stage 003 | Stage 003 `push-ready` (Parts 001–003 `pr-ready`); all stages done | `campaign/002-wxt-foundation-and-contracts` | `lib/capture/`, `lib/imaging/`, `docs/architecture.md`, `CHANGELOG.md` | Review and merge Campaign 002 |
| B | [003 — Vertical Capture Engine, Compositor, and IndexedDB Storage](active/003-vertical-capture-pipeline/003-plan.md) | Stage 003 | Stage 003 `push-ready` (Parts 001–003 `pr-ready`); all stages done | `campaign/003-vertical-capture-pipeline` | `lib/storage/`, `lib/capture/`, `lib/imaging/compositor.ts`, `entrypoints/`, `docs/architecture.md`, `CHANGELOG.md` | Review and merge Campaign 003 (stacked on `002`); then start Campaign 004 against `001` and `003` |
| C | [004 — Opaque Preview Tab, Save PNG, and M1 Release Gates](active/004-preview-export-and-m1-gates/004-plan.md) | Stage 003 | Stage 003 `push-ready` (Parts 001–002 `pr-ready`); all stages done | `campaign/004-preview-export-and-m1-gates` | `entrypoints/preview/`, `lib/export/`, `tests/e2e/`, `scripts/smoke-windows-chrome.*`, `docs/test-matrix.md`, `.github/workflows/ci.yml` | Review and merge Campaign 004 (stacked on `003`); M1 sign-off pending owner approval and Campaign 001 audit |

## Active campaigns

- [002 — WXT Foundation, Shared Contracts, and Stitch Geometry](active/002-wxt-foundation-and-contracts/002-plan.md) — `M1`, all stages `push-ready`; Campaign 002 is `pr-ready` on `campaign/002-wxt-foundation-and-contracts`.
- [003 — Vertical Capture Engine, Compositor, and IndexedDB Storage](active/003-vertical-capture-pipeline/003-plan.md) — `M1`, all stages `push-ready`; Campaign 003 is `pr-ready` on `campaign/003-vertical-capture-pipeline` (stacked on `002`).
- [004 — Opaque Preview Tab, Save PNG, and M1 Release Gates](active/004-preview-export-and-m1-gates/004-plan.md) — `M1`, all stages `push-ready`; Campaign 004 is `pr-ready` on `campaign/004-preview-export-and-m1-gates` (stacked on `003`); M1 sign-off pending owner approval and Campaign 001 audit closure.

## Ready to start

_None yet — `002`, `003`, and `004` are `pr-ready` on stacked campaign branches (`003` on `002`, `004` on `003`); `004` M1 sign-off waits on Campaign `001`._

## Draft / Upcoming

| Campaign | Milestone | Status | Dependency eligibility | Depends on | Notes |
| --- | --- | --- | --- | --- | --- |
| [001 — Reference Parity Matrix and Installed Audit](active/001-reference-parity-matrix/001-plan.md) | `M0` | `draft` | `satisfied` | `none` | Stages and parts scaffolded; parallel-safe with `002` once ready |

## Done

_None yet._
