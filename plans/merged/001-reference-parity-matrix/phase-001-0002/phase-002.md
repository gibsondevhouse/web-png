# Stage 002: Complete baseline test matrix (CAP, VIEW, HIST, FILE, OUT, PERM, EDIT, PDF, PLAN)

- Campaign: [001](../001-plan.md)
- Status: complete
- Depends on: Stage 001
- Line budget: 500 lines

## Description

Populate `docs/test-matrix.md` with one independently testable row per documented requirement ID across Basic capture, preview/history, files/export/permissions, Premium editor/smart PDF, and account/Enterprise plans.

## Entry state

- Stage 001 is complete (`docs/audit-protocol.md` and `docs/test-matrix.md` schema/header exist).

## Exit state

- `docs/test-matrix.md` contains complete baseline rows for `CAP-01..07`, `VIEW-01..04`, `HIST-01`, `FILE-01..03`, `OUT-01..03`, `PERM-01..03`, `EDIT-01..04`, `PDF-01..02`, and `PLAN-01..02`, mapped to target milestones `M1`–`M4`.

## Scope and exclusions

- **In scope:** all documented requirement IDs from the specification, their observable expected results, milestone assignments, and initial evidence status (`documented only` or `observed`).
- **Exclusions:** unverified-feature investigation rows and M1-blocking resolution log (Stage 003).

## Target files and modules

- `docs/test-matrix.md`

## Contracts preserved

- Every row maps 1:1 to an independently testable behavior; no requirement row is removed without verified evidence that the reference does not offer it in scope.

## Validation

- Verify every requirement ID (`CAP-01..07`, `VIEW-01..04`, `HIST-01`, `FILE-01..03`, `OUT-01..03`, `PERM-01..03`, `EDIT-01..04`, `PDF-01..02`, `PLAN-01..02`) appears in `docs/test-matrix.md` with milestone, verification method, and evidence status.

## Evidence

- Completed 2026-12-22: added independently testable rows for every baseline `CAP`–`PLAN` requirement in `docs/test-matrix.md`; direct observations cite `OBS-*`, documented-only behaviors cite publisher sources, and unverified outcomes remain `unknown`.
- Validation: all required IDs appear in matrix rows with a Web PNG milestone and a manual or automated check; `npm run format:check` passes.

## Risks and rollback

- **Risk:** Conflating multiple behaviors in a single matrix row; mitigate by splitting multi-part requirements (e.g., right-click actions, paper sizes, editor shapes) into distinct testable rows.
- **Rollback:** Revert the stage commit; documentation-only change.

## Parts

Parts register: [001-0002-parts.md](001-0002-parts.md)

- [x] 001: Add capture, preview, and history matrix rows (CAP-01..07, VIEW-01..04, HIST-01) (~180 lines)
- [x] 002: Add files, export, and permission matrix rows (FILE-01..03, OUT-01..03, PERM-01..03) (~170 lines)
- [x] 003: Add Premium editor, smart PDF, and account/Enterprise matrix rows (EDIT-01..04, PDF-01..02, PLAN-01..02) (~150 lines)
