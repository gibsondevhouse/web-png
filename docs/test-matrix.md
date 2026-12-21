# Web PNG Reference Parity Test Matrix

This matrix is the single source of truth for GoFullPage parity tracking. Read [audit-protocol.md](audit-protocol.md) before adding or changing rows. Baseline requirements are defined in [spec your coding agent.md](../-the-dream/spec%20your%20coding%20agent.md).

Stage 001 defines the schema, pinned baseline, evidence legend, and initial observation record. Stage 002 adds the baseline requirement rows (`CAP`, `VIEW`, `HIST`, `FILE`, `OUT`, `PERM`, `EDIT`, `PDF`, `PLAN`). Stage 003 adds unverified-behavior rows and the blocker ledger.

## Pinned reference baseline

| Field               | Value                                                                                                                                                 |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Reference product   | GoFullPage - Full Page Screen Capture                                                                                                                 |
| Chrome Web Store ID | `fdpohaocaechififmbbbbbknoalclacl` (confirmed: package public key derives this ID)                                                                    |
| Reference version   | `8.13` (store listing updated 2026-12-11; changelog dated 2026-12-10)                                                                                 |
| Package evidence    | Chrome Web Store CRX3 package, 917,839 bytes, fetched 2026-12-21; manifest `manifest_version: 3`, `default_locale: en`, `minimum_chrome_version: 102` |
| Audit date          | 2026-12-21                                                                                                                                            |
| OS                  | Windows 11 Home `10.0.26300`                                                                                                                          |
| Browser             | Chrome for Testing `159.0.8154.6` (Playwright Chromium `1255`); installed Google Chrome `159.0.8154.112` reserved for the packaged smoke test         |
| Locale              | English (UI reviewed in English; build `default_locale: en`)                                                                                          |
| Entitlement state   | Basic, not signed in                                                                                                                                  |
| Install method      | CRX package loaded in a fresh isolated profile (local profile extension ID `cicaaeoendfofilbjjdlmibnbnhlfkff`; store ID differs when loaded unpacked) |
| Fixture             | Local HTTP page: title bar, 140 labeled color rows, labeled bottom bar; rendered scroll height `10,769 px`; viewport `1264 × 765 px` at DPR 1         |
| Evidence handling   | Reference screenshots and package files are kept outside Git until redistribution rights are confirmed                                                |

## Column schema

Every requirement row in this matrix uses these columns. Stage 002 and later stages must not add, remove, or rename columns without updating this file and the audit protocol.

| Column                         | Content                                                                                           |
| ------------------------------ | ------------------------------------------------------------------------------------------------- |
| `ID`                           | Requirement ID (`CAP-01`, `VIEW-01`, `PLAN-01`, and so on) or a new observed ID such as `OBS-001` |
| `Browser / Locale / Tier`      | Configuration covered, for example `Chrome / en / Basic`                                          |
| `Reference Version & Evidence` | `8.13 · <evidence status> · <evidence source or observation IDs>`                                 |
| `Steps & Expected Result`      | Short reproduction steps and the observable expected outcome                                      |
| `Web PNG Milestone`            | `M1`, `M2`, `M3`, or `M4`                                                                         |
| `Test / Manual Check`          | Automated test name or manual check reference                                                     |
| `Implementation Status`        | `not started`, `planned`, `implemented`, `verified`, or `gap`                                     |

## Evidence legend

Use one of these four values in the evidence column:

- `observed` — seen directly in the audited build and configuration.
- `documented only` — stated by publisher documentation, not reproduced hands-on.
- `verified absent` — a completed check on the audited configuration showed the behavior is not present.
- `unknown` — not yet verified, or the tier, browser, or locale is unavailable. Unavailable access is not absence.

Rules: a failed or incomplete check is not `verified absent`; marketing documentation is not hands-on evidence; every `unknown` entry must say what would resolve it.

## Initial Basic observation record

These notes capture what was observed on 2026-12-21 in the pinned Basic environment. They are evidence inputs for Stage 002 rows, not final requirement rows. Each note carries the status that applies to the observation itself.

| Obs ID | Observation                                                                                                                                                                                                                                                                                                                                                                                                                                  | Evidence status                                   | Related requirement                        |
| ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- | ------------------------------------------ |
| OBS-01 | Fresh profile opens a welcome tab on first install: `welcome.html`, title "Welcome - GoFullPage", text "🎉 Welcome to GoFullPage" with pin-to-toolbar instructions and links "Demo videos" and "Frequently asked questions".                                                                                                                                                                                                                 | `observed`                                        | `HIST-01`                                  |
| OBS-02 | Installed 8.13 manifest is MV3 with `permissions: ["activeTab","scripting","storage","unlimitedStorage"]`; `optional_permissions: ["downloads","tabs","webNavigation"]`; `optional_host_permissions: ["<all_urls>","file://*/*"]`; action has `default_popup: "popup.html"`; `options_page: "options.html"`; command `_execute_action` with default `Alt+Shift+P`; service worker `js/background/index.js`; `minimum_chrome_version: "102"`. | `observed`                                        | `CAP-01`, `PERM-01`, `PERM-02`             |
| OBS-03 | `chrome://extensions/shortcuts` lists GoFullPage "Activate the extension" on `Alt + Shift + P`, scope "In Chromium". Synthetic OS key injection during automation opened a new tab instead of triggering capture; real keyboard activation is not yet verified.                                                                                                                                                                              | `observed` (registration); `unknown` (activation) | `CAP-01`                                   |
| OBS-04 | Opening the action popup without an action invocation (no activeTab grant) shows "URL permissions required 🔐 … We need to request the 'tabs' permission to identify the URL. Due to these restrictions, GoFullPage may still only be able to capture the visible page." with "Read more", "Grant access", and "Cancel".                                                                                                                     | `observed`                                        | `PERM-02`                                  |
| OBS-05 | Invoking the action on an HTTP page starts capture immediately. The popup shows "GoFullPage" and "Screen capture in progress…" with a segmented progress bar.                                                                                                                                                                                                                                                                                | `observed`                                        | `CAP-02`                                   |
| OBS-06 | Capture of the fixture completed and opened a result tab at `capture.html?id=1&url=<encoded source URL>`. Tab title and filename: `screencapture-127-0-0-1-2980-fixture-2026-12-21-06_52_26`.                                                                                                                                                                                                                                                | `observed`                                        | `CAP-02`, `FILE-02`                        |
| OBS-07 | After capture, the source page returned to `window.scrollY = 1234`, the position before capture.                                                                                                                                                                                                                                                                                                                                             | `observed`                                        | `HIST-01`, Trust the cleanup               |
| OBS-08 | Result page shows the full-resolution image (natural `1264 × 10769 px`) starting zoomed out (displayed `78 × 665 px`; "Zoom out" disabled). Clicking the image switches to 100% (displayed `1264 × 10769 px`; "Zoom in" disabled). Toolbar: Edit ("Crop, edit, annotate, and export (premium)"), Report issue, Delete image, Download PDF, Download image (PNG), Files, Options.                                                             | `observed`                                        | `VIEW-01`, `VIEW-02`, `OUT-01`             |
| OBS-09 | Right-click menu on the result image lists: Save Image As… (shown as ⌃⇧S), Save PDF As…, Copy Image (⌃C), "Premium feature" Edit Image (⌃E), Copy original URL, Open original URL.                                                                                                                                                                                                                                                           | `observed`                                        | `VIEW-02`, `VIEW-03`                       |
| OBS-10 | Clicking "Download image (PNG)" shows a Chrome prompt: "GoFullPage - Full Page Screen Capture has requested additional permissions. It could: Manage your downloads [Allow] [Deny]". After Deny, the result page stayed unchanged; no download and no visible error appeared. Allow path not tested.                                                                                                                                         | `observed` (prompt, deny); `unknown` (allow)      | `PERM-01`                                  |
| OBS-11 | A mouse click on the toolbar "Delete image" control produced only its tooltip and did not remove the capture; the Files view still listed it. Delete behavior needs a manual recheck.                                                                                                                                                                                                                                                        | `unknown`                                         | `FILE-01`                                  |
| OBS-12 | Files view header reads "Files — Your screenshots live here in GoFullPage and stay private on this computer. Learn more". It shows "(0 Selected)", Delete and Download buttons, and one entry with date/time `12/21/26, 6:52 AM`, size `518.22 KB`, filename, and source URL linking back to the result page.                                                                                                                                | `observed`                                        | `FILE-01`, `FILE-02`, `FILE-03`            |
| OBS-13 | Options page has top navigation (Report issue, Files, Options), sections Capture, PDF export, Downloads, Permissions, plus "Version 8.13", "Changes save automatically", and "Go to your account". Capture image format defaults to PNG; JPG is available.                                                                                                                                                                                   | `observed`                                        | `FILE-01`, `OUT-01`                        |
| OBS-14 | PDF export paper size select defaults to "US letter portrait" (`letter`) with options: US letter portrait, US letter landscape, US legal portrait, US legal landscape, A4 portrait, A4 landscape, full image. Smart page splitting and Add URL and date/time carry Premium badges, are switched off, and read "Included with Premium. Upgrade your account or login."                                                                        | `observed`                                        | `OUT-01`, `PDF-02`                         |
| OBS-15 | Downloads options: Directory input is blank; Save as is off; Auto-download files is off; Fit copies to Google Docs limits is on (25,000,000 pixel description). Permissions section explains that granted optional permissions appear checked, can be revoked, and are re-requested when needed.                                                                                                                                             | `observed`                                        | `OUT-02`, `OUT-03`, `PERM-01`              |
| OBS-16 | Result "Edit" opens `editor.html?id=1&e=0` with toolbar Editor, Shapes, Formatting, Undo (0), Redo (0), zoom "– 75% +", More, and a "Sign up to Export" button. Left panel: "🎉 Welcome to the GoFullPage Editor!", Watch Demo, Layers; footer "Any issues?".                                                                                                                                                                                | `observed`                                        | `EDIT-01`, `EDIT-02`, `EDIT-03`, `EDIT-04` |
| OBS-17 | Premium, trial, and Enterprise surfaces were not accessible in the Basic audit profile: smart splitting, URL/date export, theme defaults, account/billing, team administration, guaranteed capture, and Enterprise service deliverables remain untested.                                                                                                                                                                                     | `unknown`                                         | `PLAN-01`, `PLAN-02`, `PDF-01`, `EDIT-*`   |

## Paid and Enterprise unknowns (Basic audit)

These requirement areas could not be verified without a paid or Enterprise account. The behavior descriptions come from the specification and publisher documentation; they are recorded as `unknown`, not `verified absent`. Each row names what would resolve it.

| Requirement | Behavior not verified                                                                                                                       | Evidence status | Resolution step                                                                                                          |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------- | --------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `EDIT-01`   | Crop, editor auto-scroll while cropping, and edited export gated to Premium or an active trial.                                             | `unknown`       | Use a Premium or trial account: crop a capture, check auto-scroll, try edited export; repeat as Basic to confirm gating. |
| `EDIT-02`   | Text boxes, rectangles, ovals, lines, arrows, blur, highlight fill, and searchable emojis/stickers with color, width, and fill settings.    | `unknown`       | In an entitled account, add each shape type and check its settings and search.                                           |
| `EDIT-03`   | Padding/border, Mac OS X and Windows frames, URL at top or bottom, date formats (Date, Date & Time, ISO, None), and clickable PDF page URL. | `unknown`       | In an entitled account, apply each option and inspect exported PDF layout and links.                                     |
| `EDIT-04`   | Reusable theme defaults for shapes, text, blur, padding/border, URL/date, and timestamps; shortcuts C, U, and P.                            | `unknown`       | In an entitled account, set defaults, reload the editor, and test each shortcut.                                         |
| `PDF-01`    | Smart page splitting that breaks above a nominal page cut to avoid slicing text lines; large images may still be cut.                       | `unknown`       | With Premium, export a text-heavy multi-page capture and inspect page breaks.                                            |
| `PDF-02`    | Options-driven smart splitting and automatic source URL and capture date/time on standard preview-to-PDF export.                            | `unknown`       | With Premium, enable both Options switches, export from the result page, and check the header/footer and date format.    |
| `PLAN-01`   | 7-day trial, price and renewal terms, subscription status, cancellation/renewal, invoices, payment method, and priority support.            | `unknown`       | Use an authorized test account in payment test mode; record account page states and support surfaces.                    |
| `PLAN-02`   | Enterprise guaranteed capture, multi-user accounts and roles, group demo/webinar, and security audit; terms, mechanism, and delivery.       | `unknown`       | Use authorized Enterprise access; record the plan comparison, team workflows, and each service commitment.               |

## Open verification items from the initial pass

- Shortcut activation: verify a real `Alt+Shift+P` press starts capture (or opens the popup) on a normal page.
- Delete image: verify confirmation step, effect on result tab, and removal from the Files view.
- Downloads: verify Allow path, save dialog, filename, and revoke/re-request flow from Options.
- Capture during disruption: tab switch, navigation, resize, and tab close; record cleanup and scroll restoration.
- Restricted pages: capture attempt on `chrome://`, the New Tab page, and the Chrome Web Store.
- Second capture: whether the first result tab is reused, replaced, or kept.
- Auto-download and Save as behaviors after enabling their Options switches.
- PDF export output and paper sizes; URL/date insertion requires Premium.
- Cancel affordance during capture, if any.
- Unverified behavior list from the specification: standalone region or viewport capture modes, video, OCR, cloud screenshot sync, API/CLI or scheduling, annotation keyboard behavior beyond documented shortcuts, undo/redo behavior, and the complete More menu.
- Edge, Firefox, and non-English locale coverage (`PERM-03`).

## Tracked blockers

- Paid tiers (trial, Premium, Enterprise) were unavailable in this session. All paid-only controls are marked `unknown`, not `verified absent`. Recheck with an authorized account or paid access before M3 sign-off.

## Revision log

| Date       | Change                                                                                                                                                                                   |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-12-21 | Stage 001: pinned baseline, column schema, evidence legend, and initial Basic observation record added. Paid and Enterprise entries (`EDIT-*`, `PDF-*`, `PLAN-*`) recorded as `unknown`. |
