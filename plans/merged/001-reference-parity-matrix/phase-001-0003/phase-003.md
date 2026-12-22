# Stage 003: Unverified-behavior audit rows and M1-blocking resolution log

- Campaign: [001](../001-plan.md)
- Status: complete
- Depends on: Stage 002
- Line budget: 300 lines

## Description

Add explicit investigation rows for all unverified behaviors listed in the specification and establish `docs/audit-blockers.md` to track M1-blocking audit resolutions and any unavailable paid/Enterprise surface blockers.

## Entry state

- Stage 002 is complete (`docs/test-matrix.md` contains all baseline `CAP`–`PLAN` rows).

## Exit state

- All unverified behaviors (standalone region/viewport capture, video, OCR, cloud sync, API/CLI/scheduling, annotation keyboard behavior, undo/redo, full More menu, `HIST-01`, `FILE-02`, `OUT-01`/`OUT-03`, `VIEW-03`, `PLAN-02` terms) are tracked in `docs/test-matrix.md`.
- `docs/audit-blockers.md` records M1-relevant audit resolutions and any tracked paid/Enterprise access blockers without dropping scope.

## Scope and exclusions

- **In scope:** unverified-feature investigation rows, M1-blocking resolution log, and tracked blocker ledger.
- **Exclusions:** extension implementation or automated E2E tests (Campaigns 002–004).

## Target files and modules

- `docs/test-matrix.md`
- `docs/audit-blockers.md`

## Contracts preserved

- Inconclusive observations are recorded as `unknown`, never `verified absent`; unavailable paid/Enterprise access is logged as a tracked blocker, never dropped from parity scope.

## Validation

- Confirm every unverified item in the specification has a corresponding row in `docs/test-matrix.md`.
- Confirm `docs/audit-blockers.md` clearly separates M1-blocking items from M2/M3/M4 items and records verification evidence for any resolved items.

## Evidence

- Completed 2026-12-22: added an investigation register covering every unverified behavior in the specification and created [docs/audit-blockers.md](../../../../docs/audit-blockers.md) to separate M1 findings from later-milestone access and platform gaps.
- Validation: every investigation is marked `unknown` or `documented only` with a concrete resolution step; paid/Enterprise limitations remain tracked, and no item was marked absent without evidence.

## Risks and rollback

- **Risk:** Treating unverified features as unsupported without direct observation; mitigate by enforcing `unknown` until positively verified.
- **Rollback:** Revert the stage commit; documentation-only change.

## Parts

Parts register: [001-0003-parts.md](001-0003-parts.md)

- [x] 001: Add unverified-behavior investigation rows to docs/test-matrix.md (~160 lines)
- [x] 002: Record M1-blocking audit resolutions and tracked paid/Enterprise blockers in docs/audit-blockers.md (~140 lines)
