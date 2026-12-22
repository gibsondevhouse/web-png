# Milestones

> Milestones bound scope and sequence work toward full 1:1 GoFullPage functional parity for Web PNG. None removes a feature from the parity release.

Source specification: [spec your coding agent.md](../-the-dream/spec%20your%20coding%20agent.md)

## Roadmap overview

| ID | Milestone | Status | Campaigns | Target outcome |
| --- | --- | --- | --- | --- |
| [M0](#m0--establish-the-reference) | Establish the reference | `complete` | `001` | Installed builds, tiers, account/support surfaces, and browser/locale differences audited; reference parity matrix started alongside M1. |
| [M1](#m1--prove-capture) | Prove capture | `complete` | `002`, `003`, `004` | Internal engineering milestone: toolbar/shortcut capture, bounded top-level vertical stitching, original-view restoration, preview, Save PNG, and safe abort/recovery. |
| [M2](#m2--complete-capture-and-basic-workflows) | Complete capture and Basic workflows | `planned` | — | All `CAP`, `VIEW`, `HIST`, `FILE`, `OUT`, and `PERM` requirements (except `PERM-03` multi-browser/locale rollout) complete and verified on Chrome. |
| [M3](#m3--complete-premium-and-enterprise) | Complete Premium and Enterprise | `planned` | — | All `EDIT`, `PDF`, and `PLAN` requirements complete: editor, formatting, smart PDF splitting, defaults, entitlement gating, billing, team admin, and verified Enterprise services. |
| [M4](#m4--verify-across-supported-platforms) | Verify across supported platforms | `planned` | — | Chrome, Edge, and Firefox builds (`PERM-03`) and required locales shipped and verified; every reference-matrix gap and M0+ audit discovery closed for full parity sign-off. |

---

## M0 — Establish the reference

- **Status:** `complete`
- **Working toward:** A verified, version-pinned GoFullPage reference parity matrix covering Basic, trial, Premium, Enterprise, and browser/locale surfaces, started alongside the M1 capture prototype.
- **In scope:**
  - Audit installed GoFullPage builds (initial reference: Chrome desktop, v8.13, `fdpohaocaechififmbbbbbknoalclacl`) using normal public interfaces and authorized accounts; record extension version, OS, browser/version, locale, and entitlement state.
  - Walk install/onboarding, toolbar/shortcut, progress, preview, right-click menus, Files, Options, editor, account/billing, support, and Enterprise surfaces.
  - Resolve documented-only or ambiguous items before signing off their target milestone: `HIST-01` (scroll restoration, welcome page, capture-header expand button), `FILE-02` (batch controls, filename formats), `OUT-01` / `OUT-03` (current PDF paper labels, Save As prompts), `VIEW-03` (exact 8.13 shortcuts and editor right-click menu), and `PLAN-02` (verified terms of guaranteed capture, team roles/workflows, and service delivery).
  - Investigate unverified behavior: standalone region/viewport capture modes, video, OCR, cloud screenshot sync, API/CLI or scheduling, annotation keyboard behavior beyond documented shortcuts, undo/redo, and the complete current More menu.
  - Maintain one matrix entry per independently testable behavior (ID, browser/locale/tier, reference version and evidence, steps/expected result, Web PNG milestone, test/manual check, status: `observed` / `documented only` / `verified absent` / `unknown`).
  - Note: unavailable paid or Enterprise access is a tracked blocker, not a reason to drop scope.
- **Explicitly deferred (belongs to later milestones):**
  - Extension implementation (`M1`–`M3`) and multi-browser/locale release sign-off (`M4`).
- **Exit criteria:**
  - [x] Reference build versions, OS, browser/version, locale, and entitlement states are pinned for audit sign-off; fields not verified in the reused-profile check are explicitly marked unknown.
  - [x] Initial `docs/test-matrix.md` covers all `CAP`, `VIEW`, `HIST`, `FILE`, `OUT`, `PERM`, `EDIT`, `PDF`, and `PLAN` IDs plus newly observed behaviors.
  - [x] Every M1-relevant reference behavior is resolved or recorded as a browser-specific finding, and every M2/M3/M4 open item is tracked with explicit evidence status (`observed`, `documented only`, `verified absent`, or `unknown`).
- **Campaigns:**
  - [001 — Reference Parity Matrix and Installed Audit](merged/001-reference-parity-matrix/001-plan.md) (`complete`)

---

## M1 — Prove capture

- **Status:** `active`
- **Working toward:** An internal engineering milestone proving the end-to-end MV3 capture pipeline on Chrome desktop (`CAP-01`, core `CAP-02`, core `VIEW-01`, and local PNG export) while upholding all three capture invariants. _This is an internal milestone only, not a parity release._
- **In scope:**
  - Initialize Git (`main` branch, `.gitignore`, initial commit including `LICENSE` (`AGPL-3.0-only`)) as a pre-campaign repository baseline; GitHub remote configuration is required for hosted Actions CI, not local development.
  - Scaffold strict TypeScript + WXT (vanilla template) + native HTML/CSS (reusing only selectively extracted design tokens from `linear-design-system/`, with no UI framework or full design-system dependency) with committed `package-lock.json`, `tsc --noEmit`, ESLint, Prettier, and Vitest (`002`, after verifying supported Node.js LTS + WXT compatibility); add Playwright (persistent Chromium context) in `004`.
  - Minimal manifest permissions: `activeTab` and `scripting` only (no `storage` permission in M1; `entrypoints/offscreen.html` + `offscreen` permission only if a bounded worker `OffscreenCanvas` spike fails and the fallback is documented with repository owner approval).
  - `entrypoints/background.ts` minimal scaffold in `002` (bare minimum for manifest generation, no unnecessary listeners) followed by full single-job coordination in `003` (toolbar action & `Alt+Shift+G` listeners, rate-limit throttling at Chrome's 2 calls/sec cap, and tab/document identity checks).
  - `entrypoints/capture.ts` unlisted page driver for bounded top-level vertical measurement, scroll-and-settle, actual-offset reporting, and `finally`-equivalent scroll/style restoration.
  - Worker-first `OffscreenCanvas` stitching (Canvas 2D + `createImageBitmap`), IndexedDB as the authoritative job-state and binary-blob store (reconciling interrupted jobs to explicit failure states on worker restart), provisional M1 capture safety limits (`16,384 px` max width/height, `64,000,000` max pixels, `256,000,000` bytes max estimated RGBA allocation, conservative peak-memory estimate enforced before allocation), and `entrypoints/preview/` opaque-ID preview with extension-page blob `Save PNG`.
  - Safe abort, cleanup, and recovery on tab switch, navigation, tab close, capture/storage error, stale job, worker restart, or oversized job rejection (`PAGE_TOO_LARGE`).
  - Enforce the three capture invariants: **Trust the pixels**, **Trust the source**, and **Trust the cleanup**.
- **Explicitly deferred (belongs to M2+):**
  - Horizontal (X/Y) capture, nested scrollers (`CAP-03`), iframe/frameset capture (`CAP-04`), fixed-element suppression (`CAP-05`), multipart splitting (`CAP-06`), JPEG/PDF export (`OUT-*`), Files/history UI (`FILE-*`), Options & optional `downloads` permission (`PERM-01..02`), Premium editor & Enterprise (`M3`), and Edge/Firefox/locales (`M4`).
- **Exit criteria:**
  - [x] One viewport, long vertical page, and uneven final stride fixtures produce valid PNG signatures and decoded dimensions; top, seams, and last stripe match fixture markers.
  - [x] Toolbar activation, the default keyboard shortcut, and `Save PNG` open preview only when ready, produce a decodable PNG, and trigger no unexpected permission prompt. Toolbar and export passed; a headed Windows Chromium 159 test confirmed `Alt+Shift+G` is assigned and a real key press starts capture without toolbar permission priming.
  - [x] Mid-capture tab switch, navigation, and tab close prevent any wrong-tab image from persisting or exporting, and clean up the source document if still reachable.
  - [x] Capture exception, quota failure, stale job, and worker restart produce no false success, no permanently modified page, and no deadlocked job.
  - [x] Windows Chrome Stable packaged smoke test passes after M1 packaging. (Observed on Chrome Stable 159.0.8154.112 against the current release ZIP; evidence in [docs/test-matrix.md](../docs/test-matrix.md).)
- **Sign-off status:** `complete`; all local M1 exit criteria pass. The repository owner accepted local validation and packaged smoke in lieu of hosted GitHub Actions CI, which was not run because no Git remote is configured. Owner approval and this CI disposition are recorded in [docs/audit-blockers.md](../docs/audit-blockers.md).
- **Campaigns:**
  - [002 — WXT Foundation, Shared Contracts, and Stitch Geometry](merged/002-wxt-foundation-and-contracts/002-plan.md) (`merged`)
  - [003 — Vertical Capture Engine, Compositor, and IndexedDB Storage](merged/003-vertical-capture-pipeline/003-plan.md) (`merged`, depends on `002`)
  - [004 — Opaque Preview Tab, Save PNG, and M1 Release Gates](merged/004-preview-export-and-m1-gates/004-plan.md) (`merged`, depends on `001, 003`; M1 sign-off recorded in [docs/test-matrix.md](../docs/test-matrix.md#m1-sign-off-record))

---

## M2 — Complete capture and Basic workflows

- **Status:** `planned`
- **Working toward:** Complete, parity-verified Basic functionality on Chrome desktop covering `CAP-01..07`, `VIEW-01..04`, `HIST-01`, `FILE-01..03`, `OUT-01..03`, and `PERM-01..02`.
- **In scope:**
  - Capture engine: horizontal/X-Y capture (`CAP-02`), nested scrollable regions & chat-style layouts (`CAP-03`), supported iframe/frameset capture with permission flow (`CAP-04`), fixed/sticky element suppression, smooth scroll, parallax, animations, high-DPI/zoom, SVG & shadow DOM (`CAP-05`), oversized capture warning & multipart tab splitting (`CAP-06`), and known-limit handling (`CAP-07`).
  - Result tab & quick actions: zoomed-out/zoomed-in toggle, drag-out (`VIEW-01`), clipboard copy & verified right-click menu (`VIEW-02`), keyboard shortcuts (`VIEW-03`), issue reporting flag (`VIEW-04`), and verified `HIST-01` behaviors (scroll restoration, welcome page, capture-header expand).
  - Files, export & options: PNG/JPEG selection, IndexedDB Files/history view with view/download/delete (`FILE-01`), batch download/delete & URL/timestamp filenames (`FILE-02`), local storage isolation (`FILE-03`), multi-size PDF export (`OUT-01`), Downloads subdirectory option (`OUT-02`), auto-download skipping result tab (`OUT-03`).
  - Permissions & cancellation: just-in-time optional `downloads` grant/deny/revoke/re-request (`PERM-01`), optional iframe host permission explanation & recovery (`PERM-02`), and verified cancel affordance + interruption recovery.
- **Explicitly deferred (belongs to M3–M4):**
  - Premium editor, smart PDF splitting, theme defaults (`EDIT-*`, `PDF-*`), account/billing/Enterprise (`PLAN-*`), and Edge/Firefox/locale rollout (`PERM-03`, `M4`).
- **Exit criteria:**
  - [ ] Wide page, nonzero start offsets, fractional zoom, and high-DPI fixtures contain every expected pixel region with no double seams or lost edge stripes.
  - [ ] Sticky/fixed headers, smooth scroll, and dynamic images render headers only where intended, settle in bounded time, and restore page state after success or abort.
  - [ ] Excessively large, growing, and low-storage fixtures produce ordered downloadable parts within supported limits or explicit safe failure (never blank success).
  - [ ] Nested panels and supported frames capture full supported extent; permission grant, denial, revoke, and re-request flows are verified.
  - [ ] Preview, history, export, and Options actions match verified outputs (format, filename, paper size, resolution, batch behavior, and permission prompts).
- **Campaigns:**
  - _None yet — claim the next free ID in [001-index.md](001-index.md)._

---

## M3 — Complete Premium and Enterprise

- **Status:** `planned`
- **Working toward:** Full parity for Premium editing, smart PDF formatting, and account/billing/Enterprise capabilities (`EDIT-01..04`, `PDF-01..02`, `PLAN-01..02`).
- **In scope:**
  - Premium editor: crop with auto-scroll (`EDIT-01`), annotations (text boxes, rectangles, ovals, lines, arrows, blur, translucent highlight, searchable emojis/stickers) (`EDIT-02`), padding/border, Mac OS X / Windows browser frames, URL/date placement & formats, clickable PDF page URLs (`EDIT-03`), reusable theme defaults & shortcuts `C`/`U`/`P` (`EDIT-04`).
  - Smart PDF formatting: smart page splitting avoiding text-line cuts (`PDF-01`), Options-driven smart split & automatic source URL/date on standard preview-to-PDF export (`PDF-02`).
  - Account, billing, and Enterprise: 7-day trial, subscription lifecycle, invoices, payment-method integration without raw card handling, priority support (`PLAN-01`), multi-user team administration, and verified Enterprise capabilities & service deliverables (`PLAN-02`).
  - Entitlement gating: test Basic, trial, Premium, and Enterprise states against preview, editor, and export behavior.
- **Explicitly deferred (belongs to M4):**
  - Cross-browser packaging/testing on Edge and Firefox, and multi-locale verification (`PERM-03`).
- **Exit criteria:**
  - [ ] Editor controls, rendered edits, persisted theme defaults, smart PDF breaks, clickable URLs, and export gating pass verification in every entitlement state (Basic, trial, Premium, Enterprise).
  - [ ] Account and team workflows, trial/renewal/cancellation, invoices/payment-method management (using test accounts and payment test mode), and delivery of each verified Enterprise commitment pass without stubs or placeholders.
- **Campaigns:**
  - _None yet — claim the next free ID in [001-index.md](001-index.md)._

---

## M4 — Verify across supported platforms

- **Status:** `planned`
- **Working toward:** Cross-browser parity release across Chrome, Edge, and Firefox with verified locale coverage (`PERM-03`) and zero remaining reference-matrix gaps or scope-affecting unknowns.
- **In scope:**
  - Browser-specific manifests, adapters, and packaged builds for Chrome, Edge, and Firefox (`PERM-03`).
  - Locale verification starting with English, Spanish, French, Japanese, and Korean, plus any additional locales verified per target build in `M0`.
  - Close every gap in `docs/test-matrix.md`, including all discoveries from `M0` and later audits.
  - Packaged smoke tests and CI release ZIP verification on every target browser.
- **Explicitly deferred (none):**
  - Full 1:1 parity release boundary — no verified feature or requirement may remain deferred past `M4`.
- **Exit criteria:**
  - [ ] All verified requirements pass on Chrome, Edge, and Firefox builds and required locales.
  - [ ] Packaged smoke tests and manifest/permission checks pass in CI for every target browser.
  - [ ] Zero omitted features, placeholder services, or unresolved scope-affecting unknowns remain in `docs/test-matrix.md`.
- **Campaigns:**
  - _None yet — claim the next free ID in [001-index.md](001-index.md)._
