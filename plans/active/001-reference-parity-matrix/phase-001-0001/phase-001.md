# Stage 001: Audit protocol and pinned reference baseline

- Campaign: [001](../001-plan.md)
- Status: draft
- Depends on: none
- Line budget: 400 lines

## Description

Establish the installed GoFullPage audit protocol and initialize `docs/test-matrix.md` with pinned reference build metadata, column schema, and evidence-status definitions so subsequent matrix entries are consistent and auditable.

## Entry state

- Git is initialized (`main` branch, `.gitignore`, initial repository commit), Campaign `001` is `ready`, and no existing `docs/audit-protocol.md` or `docs/test-matrix.md` exists.

## Exit state

- `docs/audit-protocol.md` defines safe, authorized observation procedures across Basic, trial, Premium, Enterprise, and browser/locale targets.
- `docs/test-matrix.md` exists with pinned reference metadata (`fdpohaocaechififmbbbbbknoalclacl`, v8.13), column schema, and status legend (`observed`, `documented only`, `verified absent`, `unknown`).

## Scope and exclusions

- **In scope:** audit rules, surface walkthrough checklist, pinned environment template, and `docs/test-matrix.md` header/schema.
- **Exclusions:** populating individual feature requirement rows (Stage 002) or unverified-feature investigation rows (Stage 003).

## Target files and modules

- `docs/audit-protocol.md`
- `docs/test-matrix.md`

## Contracts preserved

- Normal public interfaces and authorized accounts only; no gate bypassing, no private source/asset copying, and no competitor issue-report submission.
- Unavailable paid or Enterprise access is recorded as a tracked blocker, never as `verified absent` or dropped scope.

## Validation

- Confirm `docs/audit-protocol.md` covers all surfaces from the spec (install/onboarding, toolbar/shortcut, progress, preview, right-click menus, Files, Options, editor, account/billing, support, Enterprise).
- Confirm `docs/test-matrix.md` includes every required column (ID, browser/locale/tier, reference version & evidence, steps/expected result, Web PNG milestone, test/manual check, status) and distinguishes `observed`, `documented only`, `verified absent`, and `unknown`.

## Evidence

- _Pending execution._

## Risks and rollback

- **Risk:** Missing environment fields lead to ambiguous observations later; mitigate by requiring OS, browser version, locale, extension version, and entitlement state in the pinned header.
- **Rollback:** Revert the stage commit; documentation-only change.

## Parts

Parts register: [001-0001-parts.md](001-0001-parts.md)

- [ ] 001: Author installed audit protocol and safety rules (~200 lines)
- [ ] 002: Initialize docs/test-matrix.md schema, pinned reference header, and evidence legend (~200 lines)
