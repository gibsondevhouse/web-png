# Web PNG Planning System

This repository uses the **Milestone → Campaign → Stage → Part** planning hierarchy.

- [Milestone roadmap](milestones.md) — `M0`–`M4` scope boundaries and exit criteria
- [Live dashboard](plan-index.md) — active lanes, ready campaigns, and completed work
- [Campaign register](001-index.md) — permanent ledger of every campaign ID
- [Product specification](../-the-dream/spec%20your%20coding%20agent.md) — GoFullPage 1:1 parity baseline, invariants, and release gates

## Hierarchy and sizing rules

| Unit | Maps to | Sizing & rule |
| --- | --- | --- |
| **Milestone** | Goal / release slice | A bounded outcome (`M0`–`M4`) that sequences work without dropping parity scope. |
| **Campaign** | One PR | Independently reviewable and mergeable. Belongs to one active Milestone. Target **1,000–2,500 changed lines** (code + tests). Split larger work into dependent campaigns. |
| **Stage** | One push | A coherent state with its own validation pass. Up to ~3 substantial commits, **≤ 1,500 changed lines**. |
| **Part** | One commit | Single objective, small explainable diff, and its own verification command or check. |

## Directory layout and naming

```text
plans/
  README.md                     # Rules, status definitions, and review gates
  milestones.md                 # Milestone roadmap (M0..M4), scope boundaries & exit criteria
  plan-index.md                 # Live dashboard: In progress now, Active, Ready, Done
  001-index.md                  # Permanent register of every campaign ID (never reuse IDs)
  active/
    NNN-<slug>/
      NNN-plan.md               # Campaign contract and stage checklist
      phase-NNN-MMMM/           # NNN = campaign ID, MMMM = 4-digit stage ID
        phase-PPP.md            # Stage file: push goal, validation, part checklist (PPP = 3-digit stage)
        NNN-MMMM-parts.md       # Parts register: one entry per commit
  merged/                       # Same shape, for merged and cancelled campaigns
```

**Permanent IDs:** A campaign slug may be renamed, but an ID is never changed or reused. Cross-reference campaigns by ID because folders move from `active/` to `merged/` on completion.

## Status values, lifecycle, and review gates

Every campaign, stage, and part has exactly one status:
`draft` · `ready` · `active` · `blocked` · `push-ready` · `pr-ready` · `merged` · `cancelled`

Lifecycle metadata on a campaign is separate:
`discovery` · `baseline` · `architecture` · `implementation` · `validation` · `migration` · `release`

- **Status vs. dependency eligibility:** A campaign's `Status` (`draft`, `ready`, `active`, `blocked`, ...) is distinct from its **dependency eligibility** (`satisfied` vs. `unsatisfied`). A campaign may be fully planned and marked `ready` while its dependencies are still `unsatisfied`; only `Status: ready` campaigns with `satisfied` dependencies appear under `## Ready to start` in [plan-index.md](plan-index.md).
- **Ownership and approval authority:** Every campaign distinguishes **Execution owner** (`agent` — implements, tests, documents, and proposes changes) from **Approval authority** (`repository owner` — approves architectural exceptions and milestone/release sign-off).
- **Campaign is `ready`** when: repository prerequisites (including Git initialization) are met; scope is bounded; source behavior/unknowns are explicit; data, UI, security, and failure effects are considered; PR boundary is clear; verification commands are named; and **Cross-campaign contract consistency** is verified.
- **Stage is `push-ready`** when: targeted tests, formatting, and lint pass; diff is coherent; baseline failures are separated from new ones.
- **Campaign is `pr-ready`** when: all acceptance criteria have recorded evidence; no stub/placeholder is presented as complete; no secrets are committed.

## Cross-campaign contract consistency

Before promoting campaigns to `ready`, verify (and make machine-checkable where practical) that all active campaigns agree on:
1. **File ownership:** Which campaign creates and subsequently modifies each file (`001` owns `docs/test-matrix.md` creation; `002` owns minimal `entrypoints/background.ts` scaffold; `003` owns full `entrypoints/background.ts` behavior).
2. **Interface contracts:** Shared messages, types, job states, and error codes (`lib/capture/`, `lib/imaging/`).
3. **Permission contracts:** Authorized Chrome permissions per milestone (`M1` = `activeTab` + `scripting` only; manifest changes and `scripts/check-manifest-permissions.mjs` updates must be atomic in the same commit).
4. **Persistence contracts:** Authoritative job state and heartbeat-based expiry in IndexedDB (no `storage` permission in `M1`).
5. **Quality gates:** Exact tests (`tsc --noEmit`, ESLint, Prettier, Vitest, manifest permission check, Playwright E2E) required before subsequent campaigns begin.
6. **Release contracts:** Explicit M1 sign-off criteria and repository owner approval.

## Repository prerequisite

- Initialize Git (`main` default branch, `.gitignore`, initial repository commit including `LICENSE` (`AGPL-3.0-only`), and branch naming conventions) before executing `001` or `002`. GitHub remote configuration is a prerequisite for hosted Actions CI, not local development.

## Execution rules

- **Line-budget math:** Every stage (`phase-PPP.md`) and every part (`NNN-MMMM-parts.md`) must carry an explicit `- Line budget:` that sums cleanly to the campaign's total line budget (1,000–2,500 lines). Generated lockfiles (`package-lock.json`) do not count toward line budgets. Never invent local tool versions without running `<tool> --version` first.
- **Pre-execution preflight:** Run `env-preflight` before executing Stage 001 of any campaign.
- **Bottom-up completion order:** Update status from the lowest level upward so each level only summarizes verified work below it:
  1. **Part:** set `Status: merged` (or `active` / `pr-ready`) in `NNN-MMMM-parts.md`, then tick `- [x]` in `phase-PPP.md`.
  2. **Stage:** after the push and validation pass, update `phase-PPP.md` status and tick `- [x]` in `NNN-plan.md`.
  3. **Campaign:** after PR merge, mark `Status: merged` in `NNN-plan.md` and move `active/NNN-<slug>/` to `merged/NNN-<slug>/` (cancelled campaigns also move to `merged/` with the reason recorded).
  4. **Dashboard:** move the entry to **Done** in `plan-index.md` (pointing the link to `merged/...`) and clear its lane row.
  5. **Register:** update `State` and the link in `001-index.md`.
- **Parallel campaigns:** Two campaigns may run concurrently in separate lanes in `plan-index.md` only if neither depends on unfinished work in the other **and** the files/modules they touch do not overlap.

## Web PNG project rules

- Map every campaign/PR to specific feature IDs (`CAP-*`, `VIEW-*`, `HIST-*`, `FILE-*`, `OUT-*`, `PERM-*`, `EDIT-*`, `PDF-*`, `PLAN-*`) or release criteria from [spec your coding agent.md](../-the-dream/spec%20your%20coding%20agent.md).
- Document every manifest or permission change per target browser (`activeTab`, `scripting`, `offscreen`, `storage`, optional `downloads`, optional host access).
- Add a deterministic test fixture with every capture bug fix.
- Keep Web PNG under `AGPL-3.0-only` (root `LICENSE`; `"license": "AGPL-3.0-only"` in `package.json`). Record the license, source, and redistribution obligations of every bundled dependency and asset.
- Maintain `README.md`, `docs/architecture.md`, `docs/test-matrix.md`, and `CHANGELOG.md` as implementation progresses, and update the reference matrix and acceptance criteria when behavior is verified.
