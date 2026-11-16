# Purchase Request and Approval System (X Real Estate Development)

*   **Author:** Shady Abdelaziz
*   **Status:** Approved (revised after EGM review, see `consolidated_review_report.md`)
*   **Date:** 2026-11-15

--------------------------------------------------------------------------------

## Overview

X Real Estate Development runs purchase requests through a WhatsApp group and an Excel sheet. This design replaces both with one web system that site staff use from their phones. Each request is recorded once, routed to the people the approval matrix names in the order it names, and every decision is tied to a named user and a time. The CFO sees commitments before money is spent, and requesters see where their request is. New requests are checked against recent ones: possible duplicates are shown to the approver, and requests that look like one need split under a limit are raised to the approval level their combined total needs.

External suppliers will log in later to submit quotations, so the access boundary for outside users is built and tested now; the supplier screens themselves are small.

The previous developer's code is not reused (see Alternative A). A few low-risk pieces (folder setup, RTL page shell, origin-check idea) are copied from it.

### Context and Sources

This is a job-interview assessment. The brief comes from **Sara (Operations Manager)**, who owns the process and decides policy questions. Deliverables: working code, a data analysis that can be reproduced by a script, and this design with its decisions. When Sara could not be asked, the author decided and recorded why (see Open Questions and the decision notes in each section).

Inputs, in the assessment folder: `طلبات_الشراء.xlsx` (purchase requests, Aug-Oct 2026), `محادثة_القروب.txt` (WhatsApp group export), `جدول_الصلاحيات.pdf` (approval matrix FIN-POL-007), and `النظام_السابق/` (the previous code).

**FIN-POL-007 (the matrix)**: under 10,000 SAR the project manager (PM) approves; 10,000 to under 50,000 adds the CFO; 50,000 and above adds the CEO.

**Amended 2026-11-16 (Sara):** the first limit is 7,500 instead of 10,000, and from 300,000 the CEO and the deputy CEO approve together (both, in either order, after the PM and the CFO). Requests keep the stages saved when they were filed; the Excel analysis is judged by the policy of each request's date. Decisions: [change-2026-11-16.md](../../docs/change-2026-11-16.md).

Its rules:

1.  The limit applies to the total of one need; splitting a need into several requests is forbidden.
2.  Nobody approves a request they submitted.
3.  Approvals happen in order; a request is approved only when all required approvals are done.
4.  The CFO may delegate in writing for a fixed period; the team is told; the delegation ends by itself.
5.  No contract or payment before full approval.
6.  The quotation and approval record are kept for every request.

People (from the data): PMs Hani (Burj Al-Yasmin / برج الياسمين), Bandar (Al-Nakheel / النخيل), Khalid (Al-Waha / الواحة, also written "م. خالد" and "أبو فيصل"); CFO Fahd; Saad (finance, matches invoices, CFO delegate in October); CEO (written "أبو معن"); Reem (procurement coordinator); eight site engineers.

## The Problem

### How It Works Today

An engineer writes a request in the WhatsApp group or sends it privately to Reem. Reem types it into Excel and posts a request number. A manager replies with a word such as "معتمد" (approved). Reem decides which request that word belongs to and writes the approver's name into Excel.

### What Goes Wrong

Evidence from a first pass over three months of data (306 requests, about 8.1M SAR); `npm run analyze` reproduces every number.

1.  **Approvals are not tied to a request.** Managers write "تمام اعتمد" after several requests without a number. One phone number not saved as any employee (+966 59 157 204, which says it is Khalid's second number) sends approval-like messages.
2.  **Required approvals are skipped.** PR-2026-0057 (373,500 SAR) and PR-2026-0090 (129,000 SAR) are marked approved with the PM only; both needed the CFO and the CEO.
3.  **Related requests are submitted separately, each under a limit.** Nawaf: three tile requests on one day to one supplier, one per floor (9,465.71 + 9,490 + 9,400 = 28,355.71 SAR), each under 10,000, none seen by the CFO. Hamad: two cable requests on one day (9,420 + 9,540).
4.  **Likely duplicates are approved.** At least six pairs share requester, supplier, and amount within one or two days, with the item spelled differently ("مجاري هواء" / "دكت مجاري هواء", air ducts).
5.  **Delegation is informal.** While Fahd was on leave (20-31 October), Saad approved 13 requests using four different wordings, and Fahd also approved one request during his leave after Saad had. Saad also matches invoices, so during delegation one person approves spend and checks its invoice.
6.  **Requests bypass the group.** 45 of the 306 request numbers in Excel never appear in the chat; some are noted "طلبه ... بالواتس" (sent privately). (Only the Excel-to-chat direction is checked.)
7.  **Nobody can see status.** Requesters ask in the group; the CFO asks Reem for a copy of the sheet.
8.  **The data cannot be totalled without cleaning.** Amounts appear as "47k", "3.5 ألف" (thousand), Arabic-Indic digits, "112,840.00 ر.س"; one PM appears under three names.

### Constraints

*   Site staff use phones only. If a request is harder to send than a WhatsApp message, people go back to WhatsApp.
*   CFO delegation recurs every few months.
*   Outside suppliers will log in, so access control must hold against them.

## Goals

1.  A request is recorded once, with a number, when it is submitted from a phone, with a quotation photo or PDF.
2.  The server enforces FIN-POL-007: who approves, in what order, and when a request counts as approved.
3.  Each decision is tied to one request and one named user; the decision record cannot be edited by the application.
4.  Nobody approves their own request; a PM approves only their own project's requests; one person does not approve two stages of the same request.
5.  CFO delegation has dates, ends by itself, can be ended early, and is shown to everyone while active. Decisions under it are recorded "Saad on behalf of Fahd". While it is active, only the delegate decides the CFO stage.
6.  Requests that look like one need split under a limit are raised to the level the combined total needs; likely duplicates are shown to the approver.
7.  Requesters see their requests' status and who each is waiting for.
8.  The CFO sees approved and pending totals by project and supplier for a month, the open flags, and can export them as CSV.
9.  An outside supplier account can reach nothing internal (tested).
10. A script reproduces the data findings above.

**Stretch (built if time allows):** procurement invites a supplier to a request and the supplier uploads a quotation file.

## Non-Goals

*   Payments, invoices, accounting. Rule 5 is supported by showing approval status, not by controlling payment.
*   Reading WhatsApp automatically (Alternative D).
*   A native app.
*   Changing the policy. Gaps found are reported to Sara.
*   Importing the Excel history into the live system (Alternative G).
*   Notifications by email, SMS or WhatsApp in v1.
*   Judging intent. The system routes; people decide.

## Open Questions (for Sara)

| Question | Current assumption | Affects |
|---|---|---|
| Are limits before or after VAT? | The amount is the total payable on the quotation, including VAT. This is the stricter reading and closes a 15% gap. | Routing |
| Who approves a PM's own request? | The PM stage is skipped and the request starts at the CFO, whatever the amount. | Routing |
| Can a fixable request be sent back? | "Return" ends the request; the requester resubmits a new one, pre-filled and linked. | Lifecycle |
| Who covers a PM on leave? | Nobody; only the CFO may delegate under rule 4. | Delegation |
| Saad approves and matches invoices during delegation | Outside the system; reported to Sara. | Policy |
| Requests in the chat but not in Excel (lost requests) | Not yet checked; the Excel-to-chat check is done. | Analysis |

## Critical User Journeys

1.  **Submit from a phone (Goal 1, 7).** Nawaf picks the supplier from a list, enters item, quantity and amount, attaches a photo, submits. He sees "PR-2026-0307, waiting for Bandar (PM)".
2.  **Three approvals (Goal 2).** A 129,000 SAR request: after Bandar approves it waits for Fahd (CFO), then the CEO; only then is it "approved".
3.  **Split raised (Goal 6).** Nawaf submits a second 9,490 SAR tile request to the same supplier the same day as a 9,465 SAR one. The second request carries a split flag listing both, total 18,955 SAR, and needs Bandar then Fahd.
4.  **Delegation (Goal 5).** Fahd delegates to Saad for three days from today. A CFO-stage request goes to Saad's inbox; his approval shows "on behalf of Fahd"; Fahd's approve button is refused with a reason. Fahd ends the delegation early and the next request is his again.
5.  **Authority refused (Goal 4).** Hamad posts an approval for his own request directly to the server: refused, logged. Hani posts an approval for an Al-Nakheel request: refused.
6.  **Supplier boundary (Goal 9).** A supplier user opens `/dashboard` or a request page: refused / not found.
7.  **CFO dashboard (Goal 8).** Fahd opens the month view, sees totals and flags, downloads CSV.

## Technical Plan

### Stack

Node.js (22.13 or later; built and tested on 24) with Express 4 and SQLite through the built-in `node:sqlite`. Pages are HTML rendered on the server; a small `app.js` adds conveniences only. One process, one database file, `npm start`. Chosen for one-command setup on any machine, light pages on weak site networks, and the same language as the old code.

### Components

```text
 browser (phone / laptop / supplier)
        |
        v
 +----------------------------------------------------------+
 | Express app (server.js -> createApp)                      |
 |  middleware: security headers, session, origin check,     |
 |              supplier default-deny                        |
 |  routes/: auth, requests, admin, supplier, files          |
 |      |  every route uses                                  |
 |      v                                                    |
 |  lib/requests.js  (database + rules, transactions)        |
 |      |                                                    |
 |      v                                                    |
 |  lib/rules.js  lib/delegation.js  lib/flags.js            |
 |  lib/money.js  lib/dates.js   (pure, unit-tested)         |
 +----------------------------------------------------------+
        |                         |
   data/app.db (SQLite)     uploads/ (random names, served
                            only through an access check)

 scripts/seed.js     demo users, suppliers, requests dated around today
 scripts/analyze.js  reads the Excel file and chat, writes docs/DATA_ANALYSIS.md
```

### Data Model

Money is stored as integer halalas (1 SAR = 100 halalas) so threshold comparisons are exact. Timestamps are ISO 8601 UTC; calendar dates (delegations) are `YYYY-MM-DD` in Asia/Riyadh.

| Table | Purpose | Columns |
|---|---|---|
| `users` | People and supplier logins | `id`, `username` UNIQUE, `password_hash`, `name`, `role` (`employee`, `pm`, `cfo`, `ceo`, `finance`, `procurement`, `ops`, `admin`, `supplier`), `project_id` (site engineers), `supplier_id` (supplier users), `active` |
| `projects` | Construction projects | `id`, `name` UNIQUE, `pm_user_id` (the only source of PM authority) |
| `suppliers` | Supplier companies | `id`, `name` UNIQUE |
| `requests` | One purchase request; never edited after submission except `status` | `id`, `request_no` UNIQUE (`PR-<year>-<NNNN>`), `requester_id`, `project_id`, `supplier_id`, `item`, `quantity`, `unit`, `amount` (halalas, VAT included), `notes`, `required_stages` (e.g. `pm,cfo`), `status` (`pending`, `approved`, `rejected`, `returned`, `cancelled`), `replaces_request_id`, `created_at`, `decided_at` |
| `approvals` | One decision at one stage; append-only | `id`, `request_id`, `stage` (`pm`, `cfo`, `ceo`), `user_id` (who clicked), `on_behalf_of_id`, `decision` (`approved`, `rejected`, `returned`), `comment`, `created_at` |
| `flags` | Facts found at submission; append-only | `id`, `request_id`, `type` (`split`, `duplicate`), `related_ids` (JSON array), `combined` (halalas, split only), `required_level` (2 or 3, split only), `created_at` |
| `delegations` | CFO delegation | `id`, `from_user_id`, `to_user_id`, `starts_on`, `ends_on`, `reason`, `created_by`, `created_at`, `ended_early_at`, `ended_by` |
| `attachments` | Quotation files | `id`, `request_id`, `kind` (`quotation`, `supplier_quote`), `stored_name` (random), `original_name`, `mime` (from file signature), `size`, `uploaded_by`, `created_at` |
| `supplier_invites` | Which supplier may see which request | `request_id`, `supplier_id` (primary key together), `invited_by`, `created_at` |
| `audit_log` | Every action; append-only | `id`, `user_id`, `action`, `request_id`, `details` (JSON), `ip`, `created_at` |
| `sessions` | Logins | `token_hash` (SHA-256), `user_id`, `expires_at` |
| `counters` | Request number per year | `name` (`request_no:2026`), `value` |

`approvals`, `flags` and `audit_log` have triggers that abort any `UPDATE` or `DELETE`. Someone with direct access to the database file can still change it (see Risks).

### Request Lifecycle

```text
 submit ──> pending ──(each required stage approved, in order)──> approved
               │
               ├── reject  ──> rejected   (final)
               ├── return  ──> returned   (final; "resubmit" opens a new request,
               │                           pre-filled, with replaces_request_id)
               └── cancel  ──> cancelled  (requester, while pending)
```

A request is never edited after submission, so every approval on it counts and an approval can never apply to a changed amount.

### Who Approves

At submission: `level = max(level(amount), required_level of any split flag)`, where level 1 = PM, 2 = PM + CFO, 3 = PM + CFO + CEO. `required_stages` is the first `level` stages, except that a PM's own request drops the `pm` stage (and a level-1 PM request goes to the CFO). It is stored on the request and does not change.

`rules.canDecide({user, request, project, approvals, delegation})` decides every approve/reject/return; pages use it only to show buttons.

| Next stage | Allowed | Refused |
|---|---|---|
| `pm` | The project's PM (`projects.pm_user_id`) | Anyone else |
| `cfo` | The CFO when no delegation is active; the delegate when one is (recorded `on_behalf_of_id` = CFO) | The CFO during an active delegation |
| `ceo` | The CEO | Anyone else |
| any | | The requester; anyone who already decided a stage of this request |

The inbox lists pending requests where `canDecide` allows the user. A refused attempt is written to the audit log after the transaction, and the user sees the reason in Arabic.

### Delegation

*   Created by the CFO or an admin; the "from" user is always the CFO. The creator cannot be the delegate. The delegate cannot be a PM, the CEO, a site engineer or a supplier (so nobody approves two stages).
*   Active when `starts_on <= today <= ends_on` (Riyadh date) and not ended early. Overlaps are refused. "End now" stops it immediately.
*   The decision date decides who may act; nothing is moved between inboxes.
*   While active, every page shows a banner with the delegate's name and dates (rule 4: the team is told).

### Split and Duplicate Detection

At submission, against the requester's and the project's recent requests that are not cancelled, rejected or returned:

*   **Split:** same supplier, same requester or same project, within 7 Riyadh calendar days (inclusive), and each piece's own level no higher than the new request's. If the combined total needs a higher level than the new request alone, a split flag is stored and the request's level is raised. Pieces that already needed a higher level are ignored, so a small order next to a large one is not escalated.
*   **Duplicate:** same requester and supplier, amounts within 0.1%, within 3 days. (1% was tried first and also caught per-floor orders such as 9,465.71 and 9,490, which are splits, not copies; the duplicates in the data have identical amounts.) Shown to the approver; does not change the level.
*   Item text is not compared (the same item is spelled differently).

Why escalate rather than block or only show: see Alternative E.

### Authentication and Security

*   Passwords: `crypto.scrypt` (N=16384, r=8, p=1, 64-byte key, 16-byte random salt), compared with `timingSafeEqual` after a length check; unknown usernames are checked against a dummy hash.
*   Sessions: random 32-byte token in cookie `sid` (`HttpOnly`, `SameSite=Lax`, `Path=/`, `Secure` when `COOKIE_SECURE=true`); only its SHA-256 is stored; 12 hours idle expiry; logout deletes it. Cookies are parsed by hand (no extra dependency).
*   Login throttle: 5 failures per username + IP in 15 minutes.
*   Writes (any method other than GET/HEAD) are refused when `Sec-Fetch-Site` is `cross-site`, or when neither `Origin` nor `Referer` matches `APP_ORIGIN`.
*   CSP `default-src 'self'`; no inline scripts, styles or handlers. All page output goes through an `html` tagged template that escapes every value.
*   Uploads: one file, 10 MB, memory storage; type taken from the file's first bytes (PDF, JPEG, PNG, HEIC); stored under a random name; downloaded only through `/files/:id` after an access check, as an attachment with `nosniff`.
*   Suppliers: one default-deny middleware lets a supplier reach only `/supplier...`, their own uploads and `/logout`. Requests they were not invited to return 404.
*   SQL always uses placeholders. Errors: 4xx show a short Arabic message; 5xx a generic page; details go to the server log.

### Pages

Arabic, right-to-left, one column on phones, tap targets at least 44 px. The file input is `accept="image/*,application/pdf"` without `capture`, so the phone offers both camera and files.

| Page | Who |
|---|---|
| `/login`, `/logout` | Everyone |
| `/` my requests and inbox count | Internal users |
| `/requests/new` | Site engineers and PMs |
| `/requests/:id` | Requester, the project's PM, CFO, CEO, finance, procurement, ops, admin |
| `/inbox` | Any internal user (shows what they may decide) |
| `/dashboard`, `/dashboard.csv` | CFO, CEO, finance, ops, admin |
| `/delegations` | CFO, admin (list visible to finance) |
| `/suppliers` | Procurement, admin |
| `/audit` | CFO, admin |
| `/supplier` | Supplier users |

### Data Analysis

`scripts/analyze.js` reads the Excel file and chat export and writes `docs/DATA_ANALYSIS.md` (generated, not edited by hand). It reuses `lib/money.js` and `lib/flags.js`, so the report and the system detect the same things. Definitions:

*   Excel columns: رقم الطلب, التاريخ, الطالب, المشروع, الصنف, الكمية, المبلغ, المورد, المعتمِد, الحالة, ملاحظات. Approvers separated by " / "; "رفض:" marks a rejection.
*   Chat lines: `[DD/MM/YYYY, HH:MM:SS] sender: text`, Riyadh time; lines without the header continue the previous message; U+200E/U+200F are removed. A sender starting with `+` is an unsaved number.
*   Approval message: contains معتمد, اعتمد, موافق, or is 👍.
*   Trace: the request number appears anywhere in the chat.

## Alternatives Considered

### A. Fix the previous code
Rejected: the defects sit in authorization (any logged-in user approves any stage; check only in the browser), delegation (no dates, anyone can create one), authentication (unsalted MD5, `secret123` JWT), uploads (no login, original names), SQL injection in search, and the 50,000 boundary (`> 50000`). Fixing them touches every route and the schema; the rest would still need the same security review before suppliers log in.

### B. Next.js with PostgreSQL
Rejected: about 20 internal users and a few hundred requests a quarter do not need a separate database server, and the assessor would have to run one. The schema can move to PostgreSQL later with changes to the driver, triggers and date functions.

### C. Low-code (Power Apps, AppSheet)
Rejected: per-user licences, split detection is hard to express, narrow access for outside suppliers is costly, and there is no code to assess.

### D. Keep WhatsApp and read it automatically
Rejected: the business API cannot read an existing personal group, parsing free text still guesses which request an approval means, and a message does not prove identity.

### E. How to handle possible splits
*   **Block them:** stops real related orders (this week's and next week's pour) and pushes people back to WhatsApp.
*   **Only show a warning to the PM:** lets the PM rule on whether the CFO's limit applies, which rule 1 does not allow.
*   **Chosen: raise the level.** The request goes to the person the combined total needs; they approve or reject. Nothing is blocked, intent is not judged, and no separate "resolve flag" workflow is needed. Cost: a false positive adds one CFO decision, so the analysis reports how many historical requests would have been raised.

### F. JWT in a cookie
Rejected: cannot be revoked on logout or when a supplier is disabled without a session table anyway.

### G. Import the Excel history into the live system
Rejected: the 7-day window means old rows never affect new requests, and the analysis script already reports past violations. Importing would add a second pipeline, name mapping, and a number offset.

## Risks and Mitigations

| Risk | Mitigation | Residual |
|---|---|---|
| Database file edited directly | Triggers block edits through the app; audit log records actions | Someone with file access can still edit; keep the server private |
| Loss of `data/` or `uploads/` | README step: copy both folders daily | Manual |
| Suppliers on the internet | Run behind HTTPS and set `COOKIE_SECURE=true`, `APP_ORIGIN` before inviting suppliers | Deployment step |
| Throttle used to lock out the CFO | Counter keyed on username + IP | Distributed guessing slows, does not lock |
| People return to WhatsApp | Two-week parallel run; no purchase without a system number (recommendation) | Not enforced by software |
| New supplier not in the list | Procurement adds supplier companies in one step | Small delay for the requester |

## Non-Functional Requirements

*   **Performance:** server-rendered pages without a framework; SQLite in WAL mode.
*   **Rollout:** run alongside the group for two weeks; after that, the group is for coordination only.
*   **Rollback:** the system does not touch the Excel file or the group; `/dashboard.csv` exports the data.

## Future Improvements

*   Notifications with a link to the request (WhatsApp/SMS), never approval by reply.
*   Several supplier quotes per request with comparison.
*   Budgets per project.
*   PostgreSQL if more than one server is needed.

--------------------------------------------------------------------------------

## Detailed Implementation Plan

All files are under `procurement-system-v2/` in the assessment folder. `النظام_السابق/` and the root `docs/` are not changed by the build.

### Implementation decisions

*   Dependencies: `express@^4.21`, `multer@^2.0` (runtime); `exceljs@^4.4` (analysis script only). Tests use `node:test` and `fetch`.
*   Express 4 does not catch rejected promises, so async handlers are wrapped by one `ah()` helper.
*   `server.js` exports `createApp({ db, uploadDir, appOrigin, cookieSecure })` and only opens the real database and listens when run directly. `scripts/seed.js` exports `seed(db, { password, today })`.
*   `tx(db, fn)` runs `BEGIN IMMEDIATE`/`COMMIT`; `fn` must be synchronous. Files are written before the transaction and deleted if it fails. `PRAGMA busy_timeout = 5000`.
*   Request numbers: `counters` row `request_no:<Riyadh year>`, incremented inside the insert transaction with `RETURNING`.
*   Config: every entry point loads `.env` from the package folder if present; `DB_PATH` and `UPLOAD_DIR` resolve against the package folder. Defaults: `PORT=3000`, `HOST=127.0.0.1`, `APP_ORIGIN=http://localhost:3000,http://127.0.0.1:3000` (comma-separated list). The committed `.env` holds these defaults and no secrets.
*   Demo accounts (including `test`, an admin for whoever tries the demo) share one password: `DEMO_PASSWORD`, `test` by default. `npm start` seeds an empty database on first start (not when `NODE_ENV=production`) and prints the password.

### Seed data

Users: `hani`, `bandar`, `khalid` (pm); `mansour`, `hamad` (Burj Al-Yasmin), `hisham`, `malik`, `nawaf` (Al-Nakheel), `fares`, `wael`, `mazen` (Al-Waha) as site engineers; `fahd` (cfo), `saad` (finance), `ceo`, `reem` (procurement), `sara` (ops), `admin`, `supplier1` (supplier, linked to مؤسسة دي 52 للكهربائيات). The 16 suppliers found in the data. About eight demo requests dated around today, including Nawaf's tile requests (split) and a duplicate pair, so the inbox, flags and dashboard have content.

### Files

| File | Purpose |
|---|---|
| `package.json`, `package-lock.json`, `.env`, `.gitignore` | Config (`.env` has no secrets); `data/*`, `uploads/*` ignored |
| `server.js` | `createApp`, middleware order, routes, error handling, start |
| `db/schema.sql` | Full DDL with `CHECK` constraints, indexes, append-only triggers |
| `db/index.js` | `openDb(path)`, `tx(db, fn)` |
| `lib/money.js` | `parseAmount(text) -> halalas|null`, `formatSar` |
| `lib/dates.js` | `todayRiyadh`, `riyadhDateOf`, `addDays`, `daysBetween`, `isDate` |
| `lib/rules.js` | `levelFor`, `requiredStages`, `nextStage`, `canDecide` |
| `lib/delegation.js` | `activeDelegation`, `validateNew` |
| `lib/flags.js` | `detect`, `effectiveLevel` |
| `lib/auth.js` | scrypt hashing, sessions, throttle |
| `lib/html.js` | `html` tagged template, `raw`, `HttpError` |
| `lib/requests.js` | `createRequest`, `decide`, `cancel`, `listFor`, `canView`, `inboxFor` |
| `lib/files.js` | file signature check, save, delete |
| `middleware/security.js` | headers, origin check |
| `middleware/auth.js` | cookie parsing, `loadUser`, `requireLogin`, `requireRole`, supplier default-deny |
| `routes/auth.js`, `routes/requests.js`, `routes/admin.js`, `routes/supplier.js`, `routes/files.js` | Pages and actions; no rule logic |
| `views/*.js` | Page templates (layout, requests, inbox, dashboard, delegations, suppliers, supplier, audit, login, errors) |
| `public/style.css`, `public/app.js` | Styles; amount preview using `data-*` thresholds, confirm on reject |
| `scripts/seed.js` | Demo data |
| `scripts/analyze.js`, `lib/chat.js`, `lib/excel.js`, `data/aliases.json` | Data analysis |
| `test/*.test.js`, `test/helpers.js` | Unit and HTTP tests |
| `README.md`, `docs/DATA_ANALYSIS.md` (generated), `docs/design.md` (copy of this file at hand-off) | Documentation |

### Tests

*   `money.test.js`: "47k" → 4,700,000; "3.5 ألف" → 350,000; "١٢٣٢٠٤٫٩٠" → 12,320,490; "112,840.00 ر.س" → 11,284,000; "1,080 ر.س" → 108,000; 563.44 → 56,344; "abc", "", "0", "-5" → null.
*   `rules.test.js`: 9,999.99 / 10,000 / 49,999.99 / 50,000 boundaries; PM of another project refused; requester refused; CFO refused during delegation; delegate allowed and recorded for the CFO; same person cannot decide two stages; PM's own request starts at CFO.
*   `delegation.test.js`: active on first and last day, not the day before or after; ended early; overlap; non-CFO "from"; self-delegation by creator; PM as delegate refused.
*   `dates.test.js`: 2026-10-31T21:30:00Z is 2026-11-01 in Riyadh.
*   `flags.test.js`: Nawaf's tiles raise level 2; Hamad's cables raise level 2; 5,000 next to 60,000 raises nothing; 7 days apart flagged, 8 days not; 0.1% duplicate yes, 0.2% no; per-floor tiles are not duplicates.
*   `http.test.js`: employee approve → 403; other project's PM → 403; supplier `/dashboard` → 403 and uninvited request → 404; file without login → 302 to `/login`; POST with foreign `Origin` → 403; `<script>` in item stored and shown escaped; full approval flow of a 129,000 request; split flag raises the level; delegation flow; audit table refuses `UPDATE`.

### Build order

1.  Pure libraries and their tests.
2.  Database, auth, middleware, server, seed.
3.  Request pages and decisions; HTTP tests.
4.  Dashboard, CSV, delegations, audit.
5.  Supplier boundary; then the stretch invite and quote upload.
6.  Analysis script and generated report.
7.  README.

### Verification

*   `npm test` passes.
*   `npm run analyze` reports PR-2026-0057 and PR-2026-0090 missing approvals, the Nawaf and Hamad splits, the duplicate pairs, Saad's 13 approvals, and 45 request numbers without a chat trace.
*   Manual walk-through of the seven journeys in a phone-sized browser.
