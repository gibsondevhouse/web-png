# Campaign register

> A permanent register of active and archived campaigns. Never reuse a campaign ID.

## Milestones

| ID | Goal | Status |
| --- | --- | --- |
| M0 | Audit installed GoFullPage builds, tiers, surfaces, and locales; establish the reference parity matrix | complete |
| M1 | Prove capture on Chrome desktop (toolbar/shortcut, vertical stitch, restore, preview, Save PNG, safe abort/recovery) | complete |
| M2 | Complete capture and Basic workflows (`CAP`, `VIEW`, `HIST`, `FILE`, `OUT`, `PERM-01..02`) on Chrome | planned |
| M3 | Complete Premium editor, smart PDF formatting, and account/Enterprise services (`EDIT`, `PDF`, `PLAN`) | planned |
| M4 | Verify across Chrome, Edge, Firefox, and required locales (`PERM-03`); close all reference-matrix gaps | planned |

Next free campaign ID: **005**

## Audit & Reference

| ID | Milestone | Plan | State | Depends on |
| --- | --- | --- | --- | --- |
| 001 | M0 | [Reference Parity Matrix and Installed Audit](merged/001-reference-parity-matrix/001-plan.md) | complete | none |

## Extension & Capture

| ID | Milestone | Plan | State | Depends on |
| --- | --- | --- | --- | --- |
| 002 | M1 | [WXT Foundation, Shared Contracts, and Stitch Geometry](merged/002-wxt-foundation-and-contracts/002-plan.md) | merged | none |
| 003 | M1 | [Vertical Capture Engine, Compositor, and IndexedDB Storage](merged/003-vertical-capture-pipeline/003-plan.md) | merged | 002 |

## UI, Export & Editor

| ID | Milestone | Plan | State | Depends on |
| --- | --- | --- | --- | --- |
| 004 | M1 | [Opaque Preview Tab, Save PNG, and M1 Release Gates](merged/004-preview-export-and-m1-gates/004-plan.md) | merged | 001, 003 |

## Services & Entitlements

| ID | Milestone | Plan | State | Depends on |
| --- | --- | --- | --- | --- |

## Platform & Release

| ID | Milestone | Plan | State | Depends on |
| --- | --- | --- | --- | --- |
