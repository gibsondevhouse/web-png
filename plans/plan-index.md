# Campaign index

> Live dashboard of active, ready, and completed campaigns.

## Current milestone

- **M0 — Establish the reference:** Audit installed GoFullPage builds, tiers, account/support surfaces, and browser/locale differences; start the reference parity matrix alongside M1.
- **M1 — Prove capture:** Internal engineering milestone — toolbar/shortcut capture, bounded top-level vertical stitching, original-view restoration, preview, Save PNG, and safe abort/recovery.

## In progress now

| Lane | Campaign | Stage | Part | Branch or PR | Files it touches | Next action |
| --- | --- | --- | --- | --- | --- | --- |

## Active campaigns

_None yet._

## Ready to start

_None yet — complete Git repository initialization (`main`, `.gitignore`, initial commit) and individual readiness gates before promoting `001` and `002`._

## Draft / Upcoming

| Campaign | Milestone | Status | Dependency eligibility | Depends on | Notes |
| --- | --- | --- | --- | --- | --- |
| [001 — Reference Parity Matrix and Installed Audit](active/001-reference-parity-matrix/001-plan.md) | `M0` | `draft` | `satisfied` | `none` | Stages and parts scaffolded; parallel-safe with `002` once ready |
| [002 — WXT Foundation, Shared Contracts, and Stitch Geometry](active/002-wxt-foundation-and-contracts/002-plan.md) | `M1` | `draft` | `satisfied` | `none` | Stages and parts scaffolded; parallel-safe with `001` once ready |
| [003 — Vertical Capture Engine, Compositor, and IndexedDB Storage](active/003-vertical-capture-pipeline/003-plan.md) | `M1` | `draft` | `unsatisfied` | `002` | Stages and parts scaffolded; blocked until `002` merges |
| [004 — Opaque Preview Tab, Save PNG, and M1 Release Gates](active/004-preview-export-and-m1-gates/004-plan.md) | `M1` | `draft` | `unsatisfied` | `001, 003` | Stages and parts scaffolded; blocked until `001` and `003` complete |

## Done

_None yet._
