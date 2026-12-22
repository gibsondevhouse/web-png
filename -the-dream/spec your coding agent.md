
# Web PNG

GoFullPage 1:1 functional parity specification and open-source-first implementation stack

Research snapshot: December 21, 2026 | Initial reference: Chrome desktop | Stable extension ID: fdpohaocaechififmbbbbbknoalclacl

## The product decision

> Build Web PNG as an independently implemented replacement for GoFullPage. Reproduce every verified user-facing function and workflow across Basic, Premium, and Enterprise, using open-source tools wherever practical.

Parity means matching what users can do and the observable behavior: entry points, defaults, shortcuts, settings, permissions, outputs, entitlement rules, and failure and recovery paths. It does not mean copying proprietary code, assets, text, visual design, or branding. Use Web PNG's own identity and original implementation. Match the structure of offers and billing flows; published prices are reference data, not a requirement to charge the same amount.

Chrome desktop is the first implementation and audit target, not the boundary of the product. Include Edge, Firefox, and the reference product's supported locales in the parity program; verify features per browser rather than assuming Chrome behavior everywhere. A working PNG capture is an engineering milestone, not a parity release.

GoFullPage's official Chrome Web Store listing shows version 8.13, updated December 11, 2026. The changelog entry is dated December 10 and says the issue-reporting feature was improved. [1]

The inventory below is the initial requirements baseline, not a complete installed audit. Implement the documented workflows and use the audit to resolve old or ambiguous details and add newly verified features. A row may be removed from the current-baseline requirements only with evidence that the reference does not offer it in scope. The original public repository is historical: the store build runs on a private branch, so its complete current tool stack is not public. Observe public interfaces and authorized product flows; do not rely on private source, assets, or internal APIs. [1,2,11]

## Recommended stack for Web PNG

- Foundation: strict TypeScript + WXT (vanilla template) + plain HTML/CSS. Target Manifest V3 on Chrome and Edge first; use browser-specific manifests and adapters where required. Use Node.js LTS and npm with a committed lockfile; package each target with WXT. [12,14]
- Capture: action and commands start a job; scripting injects the page driver; tabs.captureVisibleTab captures viewport pixels; an MV3 service worker coordinates jobs and checks that the intended tab is still active. [12,13]
- Imaging: Canvas 2D and createImageBitmap for decoding and stitching; use an offscreen document for background compositing if the spike validates its lifecycle and messaging. Use a regular extension tab for the preview. [12,13]
- Storage and export: IndexedDB for image blobs, job manifests and local Files/history; extension-local storage for options. Use browser image encoders for PNG and JPEG, evaluate pdf-lib for PDF output, and use optional Downloads access for browser-managed actions. [12,13]
- Accounts and services: keep capture, editing and file history local. Use open-source server tooling where practical for identity, entitlements, team administration and support; isolate payment processing behind an integration and do not handle raw card data. Select service components when the verified flows and operational requirements are known.
- Quality: Vitest for geometry and state transitions; Playwright with a persistent Chromium context for automated extension E2E. Add packaged smoke tests on each target browser and GitHub Actions for checks and per-browser release ZIPs. [14,15]
- Dependency policy: prefer browser APIs and maintained open-source components. Record the license, source, and redistribution obligations for bundled dependencies and assets. Justify any proprietary service or tooling exception and keep it replaceable where practical. Do not require a proprietary screenshot, editor, or PDF service for the core workflows.

## Capture and preview

Each ID below is a Web PNG parity requirement or a behavior to verify before finalizing that requirement. The descriptions record the current evidence, not implementation status. Apply this rule to every feature section, including Premium and Enterprise.

### Capture engine

- CAP-01 | Start capture by clicking the toolbar action or pressing the configured keyboard shortcut. GoFullPage 8.13 defaults to Alt+Shift+P; Chromium 159 reserves that key for tab groups on Windows/Linux, so Web PNG defaults to Alt+Shift+G on Chromium 159. The browser's extension shortcut settings let users change the binding. [1,2]
- CAP-02 | Capture the current webpage by automatically scrolling down and across, sampling each visible region, and stitching the samples together. Capture progress is visible; the completed result opens in a new tab. [1,2]
- CAP-03 | Identify nested scrollable regions, including email-style layouts; the changelog also records improvements for LLM chat UIs, including ChatGPT. These are compatibility improvements, not a universal chat guarantee. [1,2]
- CAP-04 | Capture supported iframe and frameset contents with permission to scroll inside them. Publisher guidance says declining the iframe permission prevents capture on the page being viewed; other pages remain usable. [2,8]
- CAP-05 | Suppress most repeating fixed elements. Release notes document fixes involving fixed headers and backgrounds, scrollbar artifacts, smooth scrolling, parallax, animations, recaptures, high-DPI/zoom, SVG and shadow DOM. These notes are regression leads, not universal guarantees. [1,2]
- CAP-06 | Warn when a result is too large for one image; split it into multiple downloadable images in separate tabs. The FAQ warns capture may fail if it produces ten or more parts. [1,2]
- CAP-07 | Known limits: the browser PDF viewer cannot be scrolled by GoFullPage; custom JavaScript scrolling can fail; scrolling loses hover state; the FAQ advises preloading content and closing pop-ups. In DevTools device emulation, the whole emulated viewport needs to be visible. [2]

### Result tab and quick actions

- VIEW-01 | Start zoomed out; click to switch between zoomed-in and zoomed-out views. Download remains full resolution. Drag the image to the desktop or use export controls. [1,2]
- VIEW-02 | Copy an image to the clipboard. Publisher's right-click guide lists Save Image As, Save PDF As, Copy Image, Edit Image, Copy Original URL and Open Original URL; multipart results can copy or edit individual parts. [2,7]
- VIEW-03 | The right-click guide documents Ctrl/Cmd+S to save, Ctrl/Cmd+C to copy and Ctrl/Cmd+E to edit; it also describes a smaller right-click menu in the editor. Recheck exact bindings in 8.13. [7]
- VIEW-04 | Report a capture problem using the flag on the result page; 8.13 updates issue reporting. [1]
- HIST-01 | Changelog-only details to retest: original scroll position restoration, first-install welcome page, and a capture-header expand button. [1]

## Files, export and permissions
Basic capture and standard downloads do not require a Premium subscription. [2,3]


### Files and export

- FILE-01 | Free unlimited captures and standard image/PDF exports. PNG and JPG/JPEG are selectable image formats. The Files/history view lists stored captures and supports viewing, downloading and deleting them; individual result deletion is also documented. [1,2,3,8]
- FILE-02 | Changelog documents batch download/delete, timestamped filenames, and names incorporating the source URL. Exact current file naming and batch controls need an installed check; release 8.10 updated the Files and Options pages. [1]
- FILE-03 | The publisher documents extension-local capture storage using the browser filesystem and IndexedDB. Uninstall removes extension-held shots; already-downloaded files remain separate. Website, account and support data are a distinct privacy surface. [2,9]
- OUT-01 | PDF export supports multiple paper sizes. Official help lists US Letter, US Legal, A4, US Letter Landscape, US Legal Landscape, and Full Image. Full Image can export split captures as one PDF page. The paper list is from an older official guide; reconfirm current labels. [1,2,6]
- OUT-02 | Choose an optional subdirectory under Downloads, not an arbitrary path. The help article documents letters, numbers, dashes, underscores and slashes. Leave blank for the default Downloads directory. [4]
- OUT-03 | Auto-download the capture as an image and skip the result tab. The changelog documents Save As and says it was limited for auto-download and multi-download to address a Chrome issue; check exact current prompts in 8.13. [1,4]

### Permission and support details

- PERM-01 | Downloads permission is requested when needed for download buttons, history downloads, edited exports and auto-download. The publisher says clipboard copy works without Downloads access. Options offers permission revocation; permissions can be requested again when needed. [2,8]
- PERM-02 | The publisher's iframe permission guide describes an explanation before Chrome prompts for optional tabs, webNavigation and host access. This is published behavior, not an inspection of the current package manifest. [2,8]
- PERM-03 | GoFullPage publishes Chrome, Edge and Firefox builds. Ship Web PNG on all three and match each reference build's verified feature and locale coverage. Start with the Chrome listing's English, Spanish, French, Japanese and Korean; verify each locale on the other targets. [1,2]

## Premium and Enterprise
These are in scope. Match the verified Basic, Premium, trial, and Enterprise entitlement boundaries, including what can be previewed, edited, or exported without a paid entitlement. Keep Basic capture and standard exports usable without an account or paid entitlement unless the audit establishes an account requirement for a particular Basic action.


### Premium editor and PDF formatting

- EDIT-01 | Crop after capture; the changelog records editor auto-scroll while cropping. Edited output download requires Premium or an active trial. [1,2,3]
- EDIT-02 | Add text boxes, rectangles, ovals, lines, arrows, blur and highlighting. Shape settings include color, width and fill where applicable; a translucent fill can act as a highlighter. Emojis/stickers are searchable in the Shapes menu. [1,3,4,5]
- EDIT-03 | Apply padding/border and URL/date formatting. Browser-style frames documented as Mac OS X and Windows, or place the URL at the top or bottom. Date formats: Date, Date & Time, ISO, or None. Exported PDF can contain a clickable page URL. [5,10]
- EDIT-04 | Set reusable theme defaults for shapes, text, blur, padding/border, URL/date and timestamp settings. Editor shortcuts documented as C for crop, U for URL/date and P for padding/border. [1,4,5]
- PDF-01 | Smart page splitting looks for a cleaner break above a nominal PDF cut to avoid slicing through text lines; large images that span the break may still be cut. [3,6]
- PDF-02 | Options can apply smart splitting and automatically add source URL and capture date/time on standard preview-to-PDF export, without opening the editor. Date format can be configured. [4,5,10]

### Account and enterprise services

- PLAN-01 | Premium adds priority support. The FAQ lists a 7-day trial and $12 USD per year before tax/FX with automatic renewal; the Premium page markets the monthly equivalent. The account page manages subscription status, trial cancellation or renewal, invoices and payment method. [2,3]
- PLAN-02 | Enterprise advertises guaranteed capture, multi-user accounts, group demo/webinar, and a security audit in addition to listed editing features. Include those capabilities and service deliverables in the parity program. Verify the terms of capture coverage, team roles and workflows, and service delivery before setting acceptance criteria. The public page does not specify the technical mechanism or terms of guaranteed capture; an unverified claim or a placeholder is not delivery. [16]

### Unverified behavior to investigate
Check for standalone region/viewport capture modes, video, OCR, cloud screenshot sync, API/CLI or scheduling, exact annotation keyboard behavior beyond documented shortcuts, undo/redo, and the complete current More menu. Do not infer support from similarly named extensions or the historical repository. Add any verified feature to the requirements and test matrix; record inconclusive observations as unknown, not unsupported.


## What Web PNG should ship

### Implementation milestones

These milestones sequence work; none removes a feature from the parity release.

- M0 / Establish the reference. Audit installed builds, tiers, related account/support surfaces, and browser/locale differences. Start the reference matrix alongside the capture prototype. Resolve open behavior before signing off its milestone; unavailable paid or Enterprise access is a tracked blocker, not a reason to drop scope.
- M1 / Prove capture. Toolbar and shortcut, bounded top-level vertical stitching, original-view restoration, preview, and Save PNG. Exercise safe abort and recovery for tab changes, worker restart, and capture/storage failure. This is an internal milestone only.
- M2 / Complete capture and Basic workflows. Finish CAP, VIEW, HIST, FILE, OUT, and PERM on Chrome, except browser/locale rollout in M4. Cover horizontal capture, nested scrolling, frame permissions, split results, progress, preview zoom, clipboard, source URL actions, history, batch operations, JPEG, standard PDFs, Options, and download automation. Match the verified cancel affordance, if present; interruption recovery is required either way.
- M3 / Complete Premium and Enterprise. Finish EDIT, PDF, and PLAN: editor and formatting, smart splitting, defaults, trial and paid export gating, account and billing workflows, team administration, and the verified support and Enterprise service commitments. Test entitlement changes against preview, editor, and export behavior.
- M4 / Verify across supported platforms. Ship and test Chrome, Edge and Firefox, verify required locales, and close every reference-matrix gap. Include discoveries from M0 and later audits even if they do not have an ID in this draft. Claim full parity only after every required workflow passes and no scope-affecting unknown remains.

### Capture invariants

- Trust the pixels. Supported fixtures must show no missing strip at the bottom or right edge, no unintended repetition of sticky headers, and no unexpected white seams at fractional zoom.
- Trust the source. Switching tabs, closing the source, navigating, or resizing mid-capture must never produce a PNG labeled as the original page if the pixels are from a different state or tab.
- Trust the cleanup. After cancel or error, the webpage must be usable and returned to its original scroll position where the original document still exists. Never present an incomplete image as a complete one.

## Coding agent contract

**Full functional parity is the delivery target.** Work in milestone-sized changes, but never treat unfinished later features as out of scope. Inspect the existing repository before scaffolding. Map each PR to feature IDs or release criteria, document permission changes, and add a fixture with every capture bug fix. Maintain `README.md`, `docs/architecture.md`, `docs/test-matrix.md`, and `CHANGELOG.md`; update the reference matrix and acceptance criteria when behavior is verified or requirements change.

### Proposed boundaries and build tooling

- `entrypoints/background.ts`: register toolbar/command listeners on startup; coordinate an explicit capture session. No `default_popup` for the one-click action. Register one job per extension initially so captures share a single rate limiter and avoid competing for the active tab.
- `entrypoints/capture.ts`: programmatically injected page driver (WXT unlisted script); measure content and viewport, snapshot page state, apply reversible changes, perform scrolling, and report the actual observed offset. No binary persistence or direct capture calls here.
- `entrypoints/offscreen.html` and associated TS: optional compositor, with only one document and one creation promise; use an appropriate Chrome-declared reason for the chosen implementation. If the prototype can keep bounded compositing inside the worker using OffscreenCanvas, that can remove the offscreen permission. Do not open a focused preview mid-capture.
- `entrypoints/preview/`: display metadata and image parts from IndexedDB by opaque job ID. Provide real keyboard-focusable controls, visible focus, and accessible status and errors. Release blob URLs when no longer needed, not while downloads still rely on them.
- `lib/capture`, `lib/imaging`, `lib/storage`, `lib/export`: keep stitch geometry pure and testable; use a shared typed message schema. Store pixel data as blobs, not large base64 values in Chrome settings or JSON messages. Chrome runtime messages carry IDs and bounded metadata; store binary bytes in IndexedDB for cross-context handoff.
- Build: pin Node LTS and compatible dependencies; use npm with a lockfile, WXT dev/build/zip, `tsc --noEmit`, ESLint, Prettier, Vitest and Playwright. Verify each generated manifest and packaged permission list in CI. Keep browser runtime assets bundled locally.

### Permissions and privacy

- Start the Chrome capture prototype with `activeTab` and `scripting`. Add `offscreen` only if needed by the compositor, and `storage` when using extension settings/session APIs. Request additional privileges only for verified features that require them; document the need per browser. [12,13,17,18]
- Use extension-page blob download in M1. Add just-in-time optional `downloads` for supported browser-managed actions and verify grant, denial, revoke, and re-request behavior. For cross-origin iframe capture, use the narrowest viable optional host grant and match the verified denial and recovery behavior without affecting unrelated pages.
- Keep screenshots local by default. Separate account, billing and support data from capture data. No hidden collection or remote executable code; only attach diagnostics or a screenshot to a support report with explicit user approval. Do not log URL query strings, page titles, DOM snapshots, cookies or pixels. Use synthetic fixtures for automated captures. Bind messages to expected origin/context, job ID, tab and document identity; never render arbitrary page HTML in extension UI.
- Expire temporary job artifacts and clean up stale jobs. Store completed capture history separately with explicit retention and deletion behavior. A preview URL contains an opaque job ID. Retain the source URL locally where needed for the verified copy/open, filename, and attribution features; do not send it to a service as part of routine capture.

### Job and stitch design

1. On user invocation record `jobId`, `windowId`, `tabId`, and document identity. Reject restricted or unsupported contexts politely. Do not rely on the user's current focus or a single URL equality check for identity.
2. Use states `preparing`, `capturing`, `composing`, `ready`, `failed`, `canceled`. Record enough state to reconcile after a worker restart; do not resumptively capture an inactive or changed page. Clean up orphaned temporary data. [17]
3. Measure page, viewport, scroll origin and zoom/render dimensions. Snapshot only styles the driver changes. Start with a bounded top-level vertical fixture. Plan overlap and exact final tile placement; expand to X/Y, nested scrollers and supported frames in M2.
4. Before each slice validate document and intended active tab in the recorded window. Scroll, wait for bounded settling, and use actual browser scroll coordinates (not requested positions) when placing the slice. Check again after capture, discard suspected mixed-tab slices, and abort on navigation, tab activation changes, viewport changes, capture-budget exhaustion or user cancellation. Respect the Chrome-documented capture cap of two calls per second; use extension-wide throttling plus bounded retry only for transient errors. [13]
5. Derive pixel scale from actual bitmap and captured viewport dimensions; use consistent integer edge rounding, crop overlaps, and verify coverage of bottom/right strips. Use a pixel/byte budget before allocating large surfaces, and close decoded bitmaps after drawing. M1 may explicitly reject an oversized job. In M2, split supported oversized captures into ordered parts with pixel bounds and present them as verified in CAP-06; report an explicit failure beyond supported limits. Never silently truncate.
6. Restore original scroll and styles in a `finally`-equivalent path on the same document; make cleanup idempotent and give the injected driver a bounded fail-safe if contact with the worker is lost. Only after cleanup and an atomic ready-state commit open the required preview tab(s) with opaque IDs or trigger configured auto-download without a preview. No stale or partial job may be treated as a successful export.

### Data and error contracts

- Job manifest: `schemaVersion`, `jobId`, source tab/document binding, capture timestamp, capture extent, pixel dimensions, state, warnings, ordered part descriptors and temporary job expiry. Store binary parts separately; each descriptor has `index`, destination bounds, MIME, byte size and blob key. Keep data needed by history, source actions, and exports separate from transient job state.
- Messages: `CAPTURE_START`, `MEASURE`, `SCROLL_AND_SETTLE`, `TILE_READY`, `CANCEL`, `CLEANUP`, `JOB_READY`, `JOB_FAILED`. Require job ID and a sequence number for tile messages; reject stale, duplicate or unknown jobs. Model timeouts and idempotent cleanup explicitly.
- User-facing failures: `UNSUPPORTED_PAGE`, `TAB_CHANGED`, `PAGE_CHANGED`, `CAPTURE_RATE_LIMIT`, `PAGE_TOO_LARGE`, `UNSTABLE_LAYOUT`, `STORAGE_FULL`, `ENCODE_FAILED`, `SAVE_FAILED`, `CANCELED`. Provide one recovery suggestion. Exports fail closed on unknown image coverage; if partial export is added later, label it prominently and require explicit action.

### Acceptance and release gates

| Fixture or scenario | Expected outcome | Gate |
| --- | --- | --- |
| One viewport; long vertical page; uneven final stride | PNG signature and decoded dimensions are correct; top, seams, and last stripe match fixture markers | M1 |
| Toolbar activation, command and Save PNG | Preview opens only when ready; downloaded PNG decodes; no unexpected permission prompt | M1 |
| Mid-capture tab switch, navigation, tab close | No wrong-tab image persists or exports; source is cleaned up if still reachable | M1 |
| Capture exception, quota failure, stale job or worker restart | No false success; no permanently modified page or deadlocked job | M1 |
| Wide page, nonzero start offsets, fractional zoom and high DPI | Every expected pixel region present; no double seams or lost edge stripes | M2 |
| Sticky or fixed headers, smooth scroll and dynamic images | Header appears where intended; settling is bounded; restore state after success or abort | M2 |
| Excessively large page, growing page, low storage | Ordered downloadable parts within supported limits, or explicit safe failure; no blank success | M2 |
| Nested panels and supported frames | Full supported extent captured; verify permission grant, denial, revoke and re-request | M2 |
| Preview, history, export and Options | Every action has a matching result; verify format, filename, paper size, output resolution, batch behavior and permission prompts | M2 |
| Editor, formatting and entitlement changes | Verify available controls, rendered edits, persisted defaults, smart PDF breaks, clickable URLs and export gating in each entitlement state | M3 |
| Account, billing and Enterprise services | Verify account and team workflows, trial/renewal/cancellation, invoices/payment-method management and delivery of each verified service commitment | M3 |
| Browser, locale and full reference matrix | All verified requirements pass on applicable builds; no omitted features, placeholder services, or unresolved scope-affecting unknowns | M4 |

Automate geometry/state tests and deterministic browser fixtures. Include Windows Chrome Stable smoke tests after M1 packaging, then extend the packaged tests to every target in M4. Test account and billing with test accounts and payment test mode, not real customer data. CI should fail on type/lint/unit/E2E failures or unexpected permissions; publish release ZIPs and notes, not private captures.

### Installed GoFullPage parity audit (required)

- Record extension version, OS, browser/version, locale, and Basic, trial, Premium, or Enterprise state. Pin the reference builds used for release sign-off. Use normal public interfaces and authorized accounts; do not bypass gates to obtain access.
- Walk the install/onboarding, toolbar/shortcut, progress, preview, right-click menus, Files, Options, editor, account/billing, support and Enterprise surfaces. Record all actions, defaults, shortcuts, prerequisites, permission grants/denials, outputs, error and empty states, and plan-specific differences. Use the existing IDs and assign new IDs to verified discoveries.
- Verify batch operations, filenames, PDF paper sizes, grant/deny/revoke paths, prompts for single/batch/auto-download, drag-out, shortcut conflicts, crop auto-scroll, annotation controls, edited-export gating, timestamp defaults, clickable PDF links, and issue reporting. Use non-sensitive fixtures and do not submit a competitor report just to test its form.
- Maintain one matrix entry per independently testable behavior. Record the ID, applicable browser/locale/tier, reference version and evidence, steps and expected result, Web PNG milestone, test or manual check, and implementation status. Distinguish observed, documented only, verified absent for the audited configuration, and unknown. A failed, unavailable, or incomplete check is not evidence of absence.
- Compare Web PNG and the reference with the same fixtures, settings, and entitlement state. Compare decoded image geometry and visible content, PDF page layout and link behavior, and observable workflow outcomes rather than binary file identity or visual branding. Document browser-imposed limits explicitly; an unmatched requirement remains a parity gap.

## Sources

[1] [Chrome Web Store: GoFullPage stable listing and changelog](https://chromewebstore.google.com/detail/gofullpage-full-page-scre/fdpohaocaechififmbbbbbknoalclacl?hl=en)  
[2] [GoFullPage FAQ: capture, storage, permissions, and account](https://gofullpage.com/faq)  
[3] [GoFullPage Premium: Basic and Premium comparison](https://gofullpage.com/premium)  
[4] [GoFullPage: workflow automation and theme defaults](https://blog.gofullpage.com/2023/04/27/4-ways-to-automate-your-gofullpage-workflow/)  
[5] [GoFullPage: Premium Editor V2](https://blog.gofullpage.com/2022/06/24/gofullpage-premium-editor-v2-updated-and-improved/)  
[6] [GoFullPage: smart PDF splitting and paper sizes](https://blog.gofullpage.com/2020/08/21/the-best-way-to-print-an-article/)  
[7] [GoFullPage: right-click menu and preview shortcuts](https://blog.gofullpage.com/2021/06/03/quick-tip-the-right-click-menu/comment-page-1/)  
[8] [GoFullPage: permission guide](https://blog.gofullpage.com/2025/09/02/your-privacy-our-priority-a-guide-to-gofullpages-permissions/)  
[9] [GoFullPage: privacy policy](https://gofullpage.com/privacy)  
[10] [GoFullPage: URL, date, time, and browser frames](https://blog.gofullpage.com/2023/03/22/how-to-take-a-screenshot-with-time-date-and-url/)  
[11] [Original public repository, historical only](https://github.com/mrcoles/full-page-screen-capture-chrome-extension)  
[12] [Chrome Extensions API and manifest reference](https://developer.chrome.com/docs/extensions/reference/)  
[13] [Chrome: Tabs API and captureVisibleTab](https://developer.chrome.com/docs/extensions/reference/api/tabs)  
[14] [WXT: extension APIs and example projects](https://wxt.dev/examples.html)  
[15] [Playwright: testing Chrome extensions](https://playwright.dev/docs/chrome-extensions)  
[16] [GoFullPage Enterprise: plan comparison](https://gofullpage.com/enterprise)  
[17] [Chrome: extension service worker lifecycle](https://developer.chrome.com/docs/extensions/develop/concepts/service-workers/lifecycle)  
[18] [Chrome: activeTab permission](https://developer.chrome.com/docs/extensions/develop/concepts/activeTab)  
