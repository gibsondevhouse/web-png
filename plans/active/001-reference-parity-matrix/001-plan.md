# Campaign 001: Reference Parity Matrix and Installed Audit

## Metadata

- Milestone: M0 — Establish the reference
- Domain: audit-and-reference
- Lifecycle: discovery
- Status: active
- Owner: agent (approval authority: repository owner)
- Source revision: `2be559b` (`main` baseline)
- Target: `docs/test-matrix.md` and audit protocol docs
- Branch or PR: Stage 001 merged into `main`; no follow-up branch yet
- Depends on: none
- Line budget: 1,200 lines

## Description

Establish a version-pinned GoFullPage reference parity matrix and installed audit protocol so Web PNG's `M1`–`M4` engineering work is grounded in verified observable behavior rather than assumptions or historical source code.

Stage 001 established the audit protocol and initial observations. Stages 002 and 003 will populate every `CAP`, `VIEW`, `HIST`, `FILE`, `OUT`, `PERM`, `EDIT`, `PDF`, and `PLAN` requirement alongside newly observed behaviors and unverified-feature investigations, with M1-blocking unknowns resolved before M1 sign-off.

## Source evidence

- Specification baseline: [spec your coding agent.md](../../../-the-dream/spec%20your%20coding%20agent.md)
- Initial reference: GoFullPage Chrome desktop stable extension ID `fdpohaocaechififmbbbbbknoalclacl`, version 8.13 (updated December 11, 2026; changelog dated December 10, 2026).
- Observation rules: use normal public interfaces and authorized accounts only; do not rely on private source, proprietary assets, or internal APIs; do not bypass gates to obtain paid/Enterprise access; do not submit a competitor issue report just to test its form.
- Parallelism: touches `docs/test-matrix.md` and audit documentation only; parallel-safe with Campaign 002.

## Scope

- Define the installed audit protocol (recording extension version, OS, browser/version, locale, and Basic/trial/Premium/Enterprise state).
- Walk install/onboarding, toolbar/shortcut, progress, preview, right-click menus, Files, Options, editor, account/billing, support, and Enterprise surfaces.
- Populate one matrix entry per independently testable behavior in `docs/test-matrix.md` covering `CAP-01..07`, `VIEW-01..04`, `HIST-01`, `FILE-01..03`, `OUT-01..03`, `PERM-01..03`, `EDIT-01..04`, `PDF-01..02`, and `PLAN-01..02`, plus newly observed behaviors.
- Track evidence status explicitly per row: `observed`, `documented only`, `verified absent`, or `unknown`.
- Investigate unverified behaviors listed in the spec: standalone region/viewport capture modes, video, OCR, cloud screenshot sync, API/CLI or scheduling, annotation keyboard behavior beyond documented shortcuts, undo/redo, complete current More menu, `HIST-01`, `FILE-02`, `OUT-01`/`OUT-03`, `VIEW-03`, and `PLAN-02` terms.
- Record unavailable paid or Enterprise access as a tracked blocker rather than dropping scope. Audit the installed Basic version first; never claim untested features were verified, never substitute marketing documentation for hands-on testing, never treat unavailable Enterprise access as an implementation failure, and clearly separate unverified parity items from M1-blocking requirements.

## Out of scope

- Extension source code, WXT scaffolding, or automated capture fixtures (covered by Campaigns 002–004).
- Copying proprietary text, visual design, branding, or private implementation details.

## Target behavior

- Every requirement ID and newly observed workflow has a single, unambiguous row in `docs/test-matrix.md` with applicable browser/locale/tier, pinned reference version and evidence, reproduction steps, expected observable outcome, target Web PNG milestone (`M1`–`M4`), verification method, and implementation status.
- All M1-relevant open behaviors are resolved before M1 sign-off; M2/M3/M4 unknowns are explicitly tracked for resolution before their respective milestone sign-offs.

## Effects

- Data and migration: creates `docs/test-matrix.md` and audit protocol documentation; non-sensitive synthetic fixtures only.
- Security and authorization: uses only authorized accounts and public interfaces; no gate bypassing, no competitor support-form spam, no credentials or private captures committed.
- UI and interaction: documents observable UI, shortcuts, menus, prompts, and error/empty states across tiers.
- Failure and recovery: unavailable paid/Enterprise surfaces or inconclusive observations are marked `unknown` with tracked blocker notes rather than `verified absent`.

## Acceptance criteria

- [ ] Reference build versions, OS, browser/version, locale, and entitlement states are pinned in the audit record.
- [ ] `docs/test-matrix.md` contains one entry per independently testable behavior across all `CAP`, `VIEW`, `HIST`, `FILE`, `OUT`, `PERM`, `EDIT`, `PDF`, and `PLAN` IDs.
- [ ] Every unverified item from the spec is logged with explicit evidence status (`observed`, `documented only`, `verified absent`, or `unknown`).
- [ ] All M1-relevant open behaviors are resolved before M1 sign-off, and no scope is dropped due to unavailable paid/Enterprise access.

## Risks

- Paid/Enterprise surfaces may not be immediately accessible during M0, delaying `PLAN-02` or `EDIT-*` verification; mitigate by logging tracked blockers early without dropping scope.
- Browser/locale differences across Edge and Firefox may surface late; mitigate by scheduling multi-target matrix verification columns from the start.

## Rollback

- Revert the documentation PR; no runtime extension code or user data is affected.

## Definition of done

- [ ] Every acceptance criterion has evidence.
- [ ] No placeholder or stub is presented as complete behavior.
- [ ] No secrets or sensitive evidence are committed.

## Stages

- [x] [Stage 001: Audit protocol and pinned reference baseline](phase-001-0001/phase-001.md) (~400 lines)
- [ ] [Stage 002: Complete baseline test matrix (CAP, VIEW, HIST, FILE, OUT, PERM, EDIT, PDF, PLAN)](phase-001-0002/phase-002.md) (~500 lines)
- [ ] [Stage 003: Unverified-behavior audit rows and M1-blocking resolution log](phase-001-0003/phase-003.md) (~300 lines)
