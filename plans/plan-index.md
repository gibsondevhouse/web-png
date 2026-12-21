# Campaign index

> Live dashboard of active, ready, and completed campaigns.

## Current milestone

- **M0 — Establish the reference:** Audit installed GoFullPage builds, tiers, account/support surfaces, and browser/locale differences; start the reference parity matrix alongside M1.
- **M1 — Prove capture:** Internal engineering milestone — toolbar/shortcut capture, bounded top-level vertical stitching, original-view restoration, preview, Save PNG, and safe abort/recovery.

## In progress now

| Lane | Campaign | Stage | Part | Branch or PR | Files it touches | Next action |
| --- | --- | --- | --- | --- | --- | --- |
| A | [002 — WXT Foundation, Shared Contracts, and Stitch Geometry](active/002-wxt-foundation-and-contracts/002-plan.md) | Stage 001 | Part 001 `pr-ready`; Part 002 next | `campaign/002-wxt-foundation-and-contracts` | `package.json`, `package-lock.json`, `tsconfig.json`, `wxt.config.ts`, `entrypoints/background.ts`, `eslint.config.mjs`, `.prettierrc`, `.prettierignore`, `vitest.config.ts` | Part 002: manifest permission verifier script and CI workflow |

## Active campaigns

- [002 — WXT Foundation, Shared Contracts, and Stitch Geometry](active/002-wxt-foundation-and-contracts/002-plan.md) — `M1`, Stage 001 in progress on `campaign/002-wxt-foundation-and-contracts`.

## Ready to start

_None yet — `001` is audited on `campaign/001-reference-parity-matrix`; `003` waits on `002`; `004` waits on `001` and `003`._

## Draft / Upcoming

| Campaign | Milestone | Status | Dependency eligibility | Depends on | Notes |
| --- | --- | --- | --- | --- | --- |
| [001 — Reference Parity Matrix and Installed Audit](active/001-reference-parity-matrix/001-plan.md) | `M0` | `draft` | `satisfied` | `none` | Stages and parts scaffolded; parallel-safe with `002` once ready |
| [003 — Vertical Capture Engine, Compositor, and IndexedDB Storage](active/003-vertical-capture-pipeline/003-plan.md) | `M1` | `draft` | `unsatisfied` | `002` | Stages and parts scaffolded; blocked until `002` merges |
| [004 — Opaque Preview Tab, Save PNG, and M1 Release Gates](active/004-preview-export-and-m1-gates/004-plan.md) | `M1` | `draft` | `unsatisfied` | `001, 003` | Stages and parts scaffolded; blocked until `001` and `003` complete |

## Done

_None yet._
