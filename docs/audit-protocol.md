# GoFullPage Installed Audit Protocol

This protocol defines how Web PNG records observable GoFullPage behavior for the reference parity matrix in [test-matrix.md](test-matrix.md). The baseline requirements come from [spec your coding agent.md](../-the-dream/spec%20your%20coding%20agent.md).

## Purpose

- Ground every parity requirement in behavior seen on an installed, version-pinned GoFullPage build.
- Record what is observed, what is only documented by the publisher, what is verified absent, and what is still unknown.
- Keep Basic capture and export verification moving while paid or Enterprise access is unavailable.
- Never present an assumption, a marketing claim, or an untested feature as verified behavior.

## Reference identity

- Reference product: **GoFullPage - Full Page Screen Capture**.
- Chrome Web Store extension ID: `fdpohaocaechififmbbbbbknoalclacl`.
- Initial reference version: **8.13** (store listing updated December 11, 2026; changelog entry dated December 10, 2026).
- Verify the package identity before recording observations: the downloaded CRX public key must derive the store extension ID. An unpacked copy in an isolated profile gets a different local extension ID; record it as the test profile ID only.
- Treat package files as evidence for metadata only (manifest fields, version, declared permissions). Do not read, copy, or reuse the publisher's source, assets, text, or visual design in Web PNG.

## Rules of engagement

- Use normal public interfaces and authorized accounts only.
- Do not bypass gates, paywalls, entitlement checks, or rate limits to obtain paid or Enterprise access.
- Do not submit a competitor issue report just to test its form. Do not send messages to the publisher.
- Use synthetic local fixtures. Do not capture live personal pages, accounts, cookies, or customer data.
- Keep reference screenshots, CRX files, and extracted packages outside the Git repository until redistribution rights are confirmed.
- Use test accounts and payment test mode for account or billing flows. Never use real card data.
- Store only non-sensitive evidence in the repository: version numbers, manifest fields, UI labels, menu entries, shortcut bindings, default values, and reproducible steps.

## Environment pinning

Record all fields for each audit session before adding observations:

| Field             | Requirement                                                                      |
| ----------------- | -------------------------------------------------------------------------------- |
| Audit date        | ISO date (`YYYY-MM-DD`).                                                         |
| OS                | Name, version, and build.                                                        |
| Browser           | Product and exact version (Chrome Stable, Chrome for Testing, Edge, or Firefox). |
| Locale            | Browser UI language and page locale.                                             |
| Entitlement state | Basic (signed out), Basic (signed in), trial, Premium, or Enterprise.            |
| Reference version | Extension version and package identity check.                                    |
| Install method    | Store install, CRX package loaded in an isolated profile, or unpacked copy.      |
| Profile state     | Fresh profile or reused profile; signed-in account state.                        |
| Fixture           | Synthetic page description and key dimensions.                                   |

Current pinned session (2026-12-21):

- OS: Windows 11 Home `10.0.26300`.
- Browser: Chrome for Testing `159.0.8154.6` (Playwright Chromium build `1255`); installed Google Chrome `159.0.8154.112` is reserved for the packaged M1 smoke test.
- Locale: English (build `default_locale: en`).
- Entitlement state: Basic, not signed in.
- Reference: GoFullPage `8.13`, CRX3 package (917,839 bytes) fetched from Chrome Web Store, public key derives `fdpohaocaechififmbbbbbknoalclacl`; loaded in an isolated fresh profile.
- Fixture: local HTTP page with a title bar, 140 labeled color rows (60 px plus padding and border each), and a labeled bottom bar; rendered scroll height `10,769 px`; viewport `1264 × 765 px` at DPR 1.

Additional reused-profile UI check (2026-12-21):

- Reference: GoFullPage `8.13`, extension ID `fdpohaocaechififmbbbbbknoalclacl`, on a synthetic local HTTP fixture with 100 labeled rows.
- Browser and locale: installed Chrome, English; exact browser version was not recorded for this session.
- Profile and entitlement: reused user profile; GoFullPage sign-in and entitlement state were not verified. Do not merge this session into the fresh-profile Basic baseline above.
- Observed: Options showed PNG selected, JPG available, US Letter portrait as the PDF size, Premium PDF controls disabled, blank Downloads directory, Save as off, Auto-download off, and Fit copies to Google Docs limits on. The Permissions section showed its optional-permission explanation.
- Shortcut: a real `Alt+Shift+P` press invoked Chromium tab-group behavior instead of GoFullPage on the synthetic page. The resulting synced group was left intact. This is an observed browser/profile conflict, not evidence that the publisher command is absent in all environments.

## Evidence status definitions

Use exactly one status per matrix row:

- **`observed`** — the behavior was seen directly in the audited build and configuration; record the steps and result.
- **`documented only`** — the publisher documents the behavior, but the audit has not reproduced it (for example, store listing, FAQ, help articles, or changelog).
- **`verified absent`** — a completed check on the audited configuration shows the behavior is not present. A failed, unavailable, or incomplete check is not evidence of absence.
- **`unknown`** — no conclusion yet, or the tier, browser, or locale is unavailable.

Additional rules:

- Marketing documentation is not a substitute for hands-on testing.
- Unavailable paid or Enterprise access is a tracked blocker, never `verified absent` and never a reason to drop scope.
- An `unknown` row must state what would resolve it.
- When a check is partial, record what was seen and leave the unverified part `unknown`.

## Surface walkthrough checklist

Walk each surface and record actions, defaults, labels, shortcuts, prerequisites, permission prompts, outputs, error and empty states, and plan differences.

### 1. Install and onboarding

- Install method, tabs opened on first install, welcome page content, and any onboarding links.

### 2. Toolbar action and shortcut

- Action behavior: popup, direct capture, or both.
- Popup states: normal page, restricted page, missing permission, and first-run state.
- Registered command name and suggested key from `chrome://extensions/shortcuts`.
- Behavior when the action or command is triggered on a normal page, restricted page, and unsupported URL.

### 3. Capture and progress

- Trigger-to-capture start behavior and where progress appears.
- Progress indicator content and completion transition.
- Source page state during and after capture: scroll position, injected styles, final URL.
- Cancel affordance, interruption handling, and cleanup after abort.
- Result tab URL shape, title, and automatic filename.

### 4. Preview and quick actions

- Initial zoom state, zoom toggle controls, and displayed versus natural image dimensions.
- Toolbar buttons, labels, tooltips, and enabled/disabled states.
- Right-click menu entries, shortcut labels shown, and gated entries.
- Download, copy, delete, report-issue, and source-URL actions.
- Permission prompts and results after allow, deny, revoke, and re-request.

### 5. Files view

- List fields: date/time, size, filename, source URL, thumbnail or link.
- Selection controls, batch actions, delete behavior, and empty states.
- Filename format rules and storage location.

### 6. Options page

- Capture: image format options and default.
- PDF export: paper size labels and default, smart splitting, URL/date insertion, and Premium gating.
- Downloads: directory rule, Save as, auto-download, and clipboard copy limits.
- Permissions: optional permission list, revoke behavior, and re-request behavior.
- Account link and save behavior.

### 7. Editor

- Entry from the result page and editor URL.
- Header tools (Shapes, Formatting, More), zoom, Layers, Undo/Redo state, and panels.
- Basic, signed-in, trial, Premium, and Enterprise gating for editing and export.

### 8. Account, billing, and support

- Account page, trial start and status, subscription state, cancellation, renewal, invoices, and payment-method management.
- Priority support surface and issue-reporting flow.

### 9. Enterprise

- Team administration, roles, and workflows.
- Guaranteed capture terms and technical mechanism.
- Group demo or webinar and security audit deliverables.

### 10. Browser and locale coverage

- Repeat verified flows on Chrome, Edge, and Firefox builds.
- Start with English, Spanish, French, Japanese, and Korean; verify each locale per target build.
- Add browser- or locale-specific rows when behavior differs.

## Observation procedure

1. Record the environment fields above and verify the package identity.
2. Use a fresh isolated profile for first-run observations; note automatic tabs and onboarding.
3. Create a synthetic fixture with labeled top, row, and bottom markers on a local server.
4. Trigger capture through the toolbar action and record popup, progress, tabs opened, duration, natural image dimensions, and final source-page scroll position.
5. Walk the result page: zoom, hover labels, right-click menu, download permission prompt, tags, Files, Options, and Editor entry.
6. Record defaults on the Options page and every Premium or locked control.
7. Record each conclusion in [test-matrix.md](test-matrix.md) with one evidence status.
8. Log unavailable tiers and unverified items in `docs/audit-blockers.md` when Stage 003 creates it.

## Matrix recording rules

- One row per independently testable behavior. Split multi-action features (for example, right-click menu entries or paper sizes) into separate rows.
- Required columns: ID, Browser / Locale / Tier, Reference Version & Evidence, Steps & Expected Result, Web PNG Milestone, Test / Manual Check, Implementation Status.
- Keep the evidence status inside the Reference Version & Evidence column as `8.13 · <status> · <evidence>`.
- Use existing requirement IDs (`CAP`, `VIEW`, `HIST`, `FILE`, `OUT`, `PERM`, `EDIT`, `PDF`, `PLAN`). Assign new IDs only to verified discoveries, and note the source evidence.
- Never remove a current-baseline row without evidence that the reference does not offer it in scope.
- Compare Web PNG and the reference with the same fixtures, settings, and entitlement state. Compare geometry, content, layout, and workflow outcomes, not branding or binary identity.

## Prohibited actions

- Bypassing entitlement, payment, or permission gates.
- Relying on private source, internal APIs, or copied proprietary assets.
- Submitting a competitor issue report or contacting the publisher to test forms.
- Committing reference screenshots, extension packages, or other third-party assets.
- Recording real personal data, credentials, cookies, or customer captures.
