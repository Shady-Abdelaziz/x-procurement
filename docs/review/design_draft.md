# Purchase Request and Approval System (X Real Estate Development)

*   **Author:** Shady Abdelaziz
*   **Status:** Draft
*   **Date:** 2026-11-12

--------------------------------------------------------------------------------

## Overview

X Real Estate Development runs purchase requests through a WhatsApp group and an Excel sheet. This design replaces both with one web system that site employees use from their phones. The system records every request once, routes it to the people the approval matrix (FIN-POL-007) names, in the order it names, and keeps a record of who approved what and when. The CFO sees commitments before money is spent. Requesters see where their request is. The system also checks new requests against recent ones to catch duplicates and requests split to stay under an approval limit, which is what management suspects is happening.

Later, external suppliers will log in to submit quotations. Because of that, the system is designed from the start so that a supplier can reach only the requests they were invited to.

The previous developer's code is not reused. It lets any logged-in user approve any request, its delegations never expire, and it has SQL injection and weak password storage. These are defects in the parts that matter most once outsiders log in. Its data model is used as a reference only.

## The Problem

**How it works today.** An engineer on site writes a request in the WhatsApp group or sends it privately to Reem, the procurement coordinator. Reem types it into Excel and posts a request number. A manager replies in the group with a word such as "معتمد" or "اعتمد". Reem decides which request that word belongs to and writes the approver's name into Excel.

**What goes wrong, with evidence from three months of data (306 requests, about 8.1M SAR):**

1.  **Approvals are not tied to a request.** Managers write "تمام اعتمد" after several requests have been posted, without a request number. Reem has to guess. One approval came from a phone number that is not saved as any employee, and the request was recorded as approved.
2.  **Required approvals are skipped.** PR-0057 (373,500 SAR) and PR-0090 (129,000 SAR) are marked approved with only the project manager's approval. The matrix requires the CFO and the CEO for both.
3.  **Requests are split to stay under a limit.** Nawaf submitted three tile requests on the same day to the same supplier, one per floor: 9,465 + 9,490 + 9,400 = 28,356 SAR. Each one is under 10,000, so none reached the CFO. Hamad did the same with two cable requests (9,420 + 9,540). The matrix forbids this, but nothing checks it.
4.  **Duplicates are approved and recorded twice.** At least six pairs have the same requester and amount within one or two days, with the item spelled differently ("مجاري هواء" and "دكت مجاري هواء", 24,000 SAR each). All are marked approved.
5.  **Delegation is informal.** While Fahd (CFO) was on leave from 20 to 31 October, Saad approved 13 requests and wrote his approval four different ways. Fahd also approved a request during his leave, after Saad had already approved it, so it is unclear who held the authority. Saad also matches invoices, so during delegation one person approves the spend and checks its invoice.
6.  **Requests bypass the group entirely.** 45 of the 306 requests in Excel (15%) are never mentioned in the group chat. Some carry notes such as "طلبه هشام بالواتس" (sent to Reem privately). For these, there is no record of who approved them or when, except what Reem typed.
7.  **Nobody can see status.** Requesters ask in the group what happened to their request. The CFO asks Reem for a copy of the sheet to find out what was committed.
8.  **The data cannot be trusted for reporting.** Amounts are typed as "47k", "3.5 ألف", Arabic-Indic digits, or "112,840.00 ر.س". One project manager appears under three names. "Approved" is spelled two ways.

**Constraints that shape the solution:**

*   Almost all site employees use only a phone. If submitting a request is harder than sending a WhatsApp message, they will go back to WhatsApp.
*   CFO delegation happens every few months, so it must be routine, not a manual workaround.
*   External suppliers will log in later, so access control must hold against users outside the company.

## Goals

1.  **Every request is recorded once, with a number, at the moment it is submitted.** The requester submits it from a phone in under a minute. A quotation photo or PDF is required.
2.  **The approval matrix is enforced by the server.** A request moves to the next approver only when the current approval is recorded. A request is "approved" only when every approval its amount requires is complete. Thresholds: under 10,000 needs the project manager; 10,000 to under 50,000 adds the CFO; 50,000 and above adds the CEO.
3.  **Each approval is tied to one request and one named user.** No approval can come from outside the system.
4.  **Nobody approves their own request, and a project manager approves only requests for their own project.**
5.  **Delegation has a start date and an end date and ends automatically.** Every approval made under a delegation is recorded as "Saad on behalf of Fahd". While a delegation is active, the delegator cannot also approve at that stage, so there is one holder of the authority at a time.
6.  **Possible splits and duplicates are flagged before approval.** When a new request has the same requester or project and the same supplier as other recent requests, the approver sees those requests and their combined total, and sees which approval level the combined total would require.
7.  **Requesters see the status of their requests**, including who the request is waiting for.
8.  **The CFO sees commitments before payment**: requests approved and pending, by project and supplier, and open flags.
9.  **Every action is written to an audit log that the application cannot edit or delete.**
10. **The three months of Excel history are imported**, with amounts parsed into numbers and names mapped to users, so duplicate and split checks work from day one.
11. **A supplier can log in and see only the requests they were invited to quote on**, and upload a quotation for them. A supplier sees no other supplier's quotation, no internal user, and no request they were not invited to.
12. **A written analysis of the existing data** that management can use as evidence, reproducible with a script.

## Non-Goals

*   **Payments, invoices, and accounting.** The system stops at approval. Matching invoices and paying suppliers stay with finance. Rule 5 of the matrix (no payment before approval) is supported by making approval status visible, not by controlling payment.
*   **Reading the WhatsApp group automatically.** The old code planned this. It would keep WhatsApp as the place where requests start, which is the source of the problem.
*   **A native mobile app.** A mobile web page works on any phone without installation or app store review.
*   **Changing the approval policy.** The system implements FIN-POL-007 as written. Where the data suggests a policy gap, it is reported to Sara, not decided in code.
*   **Supplier self-registration and a supplier marketplace.** Suppliers are created by procurement staff and invited per request.
*   **Email or SMS notifications in the first version.** Approvers see an inbox when they open the system. Notifications are listed as a future improvement.
*   **Proving intent.** The system flags patterns that look like splitting. Deciding whether a person acted in bad faith is a management decision.

## Open Questions

*   **Assessment deadline and submission format**: unknown. This affects how much of the scope ships in the first version (see Goals 10 and 11).
*   **Rejected and returned requests**: the design adds a "return for changes" action so a rejection is final and a fixable request goes back to the requester. Sara should confirm this matches how managers work today (22 rejected and 24 cancelled requests, with no rule).
*   **Are thresholds before or after VAT?** The data mixes both. The system applies the threshold to the amount as entered and records whether it includes VAT.
*   **Does the CEO delegate too?** The matrix allows delegation only for the CFO. The design follows the matrix unless Sara says otherwise.
*   **Lost requests**: the full match of Excel rows against chat messages has not been done. It may reveal another kind of failure the design needs to cover.

## Critical User Journeys (CUJs)

### CUJ 1: Site engineer submits a request from a phone

*   **Given**: Nawaf is logged in on his phone and is assigned to Al-Nakheel.
*   **When**: He enters item, quantity, amount, and supplier, attaches a photo of the quotation, and submits.
*   **Then**: The request gets a number immediately. Its status shows "waiting for Bandar (project manager)". It appears in Bandar's inbox. An audit entry is written.

### CUJ 2: Request that needs three approvals

*   **Given**: A request for 129,000 SAR on Al-Nakheel.
*   **When**: Bandar approves it.
*   **Then**: The status becomes "waiting for CFO", not "approved". After the CFO approves, it waits for the CEO. Only after the CEO approves is the status "approved".

### CUJ 3: Split request is flagged

*   **Given**: Nawaf submitted a 9,465 SAR tile request to supplier S today.
*   **When**: He submits a second tile request of 9,490 SAR to the same supplier the same day.
*   **Then**: Bandar sees a warning on the second request that lists both requests, the combined total of 18,955 SAR, and that this total would require CFO approval. Bandar can approve, reject, or send the request back. The flag and his decision are kept in the audit log and appear on the CFO dashboard.

### CUJ 4: CFO goes on leave

*   **Given**: Fahd creates a delegation to Saad from 20 to 31 October.
*   **When**: A request reaches the CFO stage on 23 October.
*   **Then**: It appears in Saad's inbox. Saad's approval is recorded as "Saad on behalf of Fahd". Fahd cannot approve at the CFO stage until the delegation ends. On 1 November the delegation has ended without anyone deleting it, and new CFO-stage requests go to Fahd.

### CUJ 5: Someone tries to approve outside their authority

*   **Given**: Hamad (site engineer) is logged in.
*   **When**: He sends an approve request for his own request, or for any request, directly to the server.
*   **Then**: The server rejects it. A project manager who sends an approve request for another project's request is also rejected. The attempt is logged.

### CUJ 6: Supplier submits a quotation

*   **Given**: Procurement invited supplier S to quote on request PR-0310.
*   **When**: The supplier logs in.
*   **Then**: The supplier sees only PR-0310 (item, quantity, delivery site) and can upload a quotation. Changing the request number in the address shows nothing for requests they were not invited to.

### CUJ 7: CFO checks commitments

*   **Given**: Fahd opens the dashboard.
*   **When**: He views the current month.
*   **Then**: He sees totals approved and pending, by project and supplier, and the list of open split and duplicate flags.

## Technical Plan (Architecture)

### Stack

Node.js 24, Express, and SQLite through the built-in `node:sqlite` module. Pages are HTML rendered on the server, with a small amount of browser JavaScript. One process, one database file, started with `npm start`. Chosen by the author for: one-command setup on the assessor's machine, light pages for phones on weak site networks, and the same language as the previous code.

The project lives in a new folder, `procurement-system-v2/`, next to the old code. The old code is left untouched for reference.

### Components

```text
 Phone / laptop browser                      Supplier browser
        |                                            |
        v                                            v
 +--------------------------------------------------------------+
 | Express app                                                   |
 |  security middleware: session check, same-origin check on     |
 |  POST, security headers                                       |
 |                                                               |
 |  routes/            pages (server-rendered HTML)              |
 |   auth  requests  inbox  dashboard  delegations  supplier     |
 |      |        |                                               |
 |      v        v                                               |
 |  lib/ (pure business logic, no HTTP, unit-tested)             |
 |   rules.js       which approvals an amount needs, who may     |
 |                  approve the current stage                    |
 |   delegation.js  active delegation on a given date            |
 |   flags.js       split and duplicate detection                |
 |   money.js       parse "47k", "3.5 ألف", Arabic digits        |
 |   audit.js       write audit entries                          |
 +--------------------------------------------------------------+
        |                               |
        v                               v
  data/app.db (SQLite)            uploads/ (files named by random id,
                                  served only through an access check)

 scripts/import-excel.js   loads the 3 months of Excel history
 scripts/analyze.js        reproduces the data findings as a report
```

The rule logic lives in `lib/` as plain functions that take data and return decisions. Routes load data, call these functions, and save the result. This keeps the approval rules testable without a server and keeps every route using the same rules.

### Data Model

| Table | Purpose | Key columns |
|---|---|---|
| `users` | Employees and suppliers | `username`, `password_hash` (scrypt), `name`, `role` (`employee`, `pm`, `cfo`, `ceo`, `finance`, `procurement`, `ops`, `admin`, `supplier`), `project_id` (for employees and PMs), `supplier_id` (for supplier users), `active` |
| `projects` | Burj Al-Yasmin, Al-Nakheel, Al-Waha | `name`, `pm_user_id` |
| `suppliers` | Supplier companies | `name` (one canonical spelling) |
| `requests` | One purchase request | `request_no` (PR-YYYY-NNNN), `requester_id`, `project_id`, `supplier_id`, `item`, `quantity`, `unit`, `amount_halalas` (integer), `vat_included` (0/1), `status`, `current_stage`, `source` (`app` or `excel`), `created_at` |
| `approvals` | One decision at one stage | `request_id`, `stage` (`pm`, `cfo`, `ceo`), `user_id` (who clicked), `on_behalf_of_id` (set under delegation), `decision` (`approved`, `rejected`, `returned`), `comment`, `created_at` |
| `delegations` | CFO delegation | `from_user_id`, `to_user_id`, `starts_on`, `ends_on` (inclusive dates), `created_by`, `reason` |
| `flags` | Split or duplicate warnings | `request_id`, `type` (`split`, `duplicate`), `related_request_ids`, `combined_halalas`, `required_level`, `resolved_by`, `resolution_note` |
| `attachments` | Quotations | `request_id`, `kind` (`quotation`, `supplier_quote`), `stored_name` (random), `original_name`, `mime`, `size`, `uploaded_by` |
| `supplier_invites` | Which supplier may see which request | `request_id`, `supplier_id`, `invited_by` |
| `audit_log` | Every action | `user_id`, `action`, `request_id`, `details` (JSON), `created_at` |
| `sessions` | Login sessions | `token_hash`, `user_id`, `expires_at` |

Decisions in the model:

*   **Money is stored as an integer number of halalas.** Floating-point amounts compare unreliably at exact thresholds such as 50,000.00.
*   **The VAT flag is stored, not guessed.** The data shows both "شامل الضريبة" and "غير شامل". The approval threshold is applied to the amount as entered, and the form asks which it is. Whether thresholds are meant before or after VAT is a policy question for Sara (added to Open Questions).
*   **`audit_log` cannot be changed by the application.** SQLite triggers reject `UPDATE` and `DELETE` on that table. Someone with direct access to the database file can still change it; this is stated as a limit, not hidden.

### Request Lifecycle

```text
                 submit
  (draft) ----------------> pending_pm
                               |  PM approves
                               v
              amount < 10,000? ---- yes ----> approved
                               | no
                               v
                           pending_cfo
                               |  CFO (or active delegate) approves
                               v
              amount < 50,000? ---- yes ----> approved
                               | no
                               v
                           pending_ceo ---- CEO approves ----> approved

  At any pending stage: reject  -> rejected   (final)
                        return  -> returned   (requester edits, resubmits
                                               to pending_pm; earlier
                                               approvals are kept in history
                                               but no longer count)
  Requester may cancel while pending -> cancelled
```

`rules.requiredStages(amount)` returns `['pm']`, `['pm','cfo']`, or `['pm','cfo','ceo']`. The request is approved only when there is a current approval for every required stage. A "returned" request starts again from `pm`, so an approval given to an earlier amount never carries over to a changed amount.

### Who May Approve

`rules.canDecide(user, request, activeDelegation)` returns `{ allowed, actingFor, reason }`. It is called by the server on every approve, reject, or return action, and by the page to decide whether to show the buttons. The page is never the only check.

| Stage | Allowed | Not allowed |
|---|---|---|
| `pm` | The PM of the request's project | Any other PM, anyone else |
| `cfo` | The CFO when no delegation is active; the delegate when one is active (recorded `on_behalf_of` = CFO) | The CFO during an active delegation |
| `ceo` | The CEO | Anyone else |
| any | | The requester of this request, at any stage |

If the delegate is also the requester, or the same person would approve two stages of one request, the action is refused and the request waits. In this data, that would apply if Saad submitted a request during the delegation.

### Delegation

*   Only the CFO or an admin creates a delegation. The "from" user is always the CFO, because FIN-POL-007 allows delegation only for the CFO.
*   A delegation is active when `starts_on <= today <= ends_on`, using the Asia/Riyadh date. Nothing has to be deleted for it to end.
*   Overlapping delegations are refused.
*   The delegation, with its dates and the name of the delegate, is shown on every page header while active, so the team is told, as rule 4 of the policy requires.

### Split and Duplicate Detection

Runs when a request is submitted, and again over imported history.

*   **Candidate set**: other requests that are not cancelled or rejected, from the same supplier, created within the previous 7 days, and either from the same requester or for the same project.
*   **Split flag**: the combined amount of the new request and the candidates needs a higher approval level than the new request alone (for example, 9,465 + 9,490 + 9,400 = 28,356 needs the CFO; each one alone does not).
*   **Duplicate flag**: same requester, same supplier, amount within 1%, within 3 days. The item text is not compared, because the data shows the same item spelled differently ("مجاري هواء" and "دكت مجاري هواء").
*   A flag does not block submission or approval. The approver sees it at the top of the request with the related requests and the combined total. Resolving a flag needs a note, and the flag, the note, and who resolved it appear on the CFO dashboard. This follows the non-goal: the system shows patterns; people judge intent.
*   The 7-day window and 1% tolerance are constants in `lib/flags.js`, chosen from the cases found in the data (all splits found were on the same day or within 5 days). They can be changed in one place.

### Authentication and Security

*   Passwords hashed with `crypto.scrypt` and a random salt per user.
*   Login creates a random 32-byte session token. Only its SHA-256 hash is stored. The cookie is `HttpOnly`, `SameSite=Lax`, and `Secure` when served over HTTPS. Sessions expire after 12 hours of inactivity. Logging out deletes the session row.
*   Every POST checks that the `Origin` header matches the app's own origin, which blocks cross-site form posts.
*   All SQL uses parameter placeholders. Page output is HTML-escaped by one helper used by every template.
*   Uploads: PDF, JPEG, PNG, HEIC only; 10 MB limit; stored under a random name; downloaded only through `/files/:id`, which checks that the user may see the request.
*   Login attempts are limited per username (5 failures, then a 15-minute wait), which matters once suppliers log in from outside.
*   Error pages show a generic message; details go to the server log.

### Supplier Isolation

*   A supplier user has `role = supplier` and a `supplier_id`. Every supplier route filters by `supplier_invites.supplier_id = user.supplier_id`. A request that the supplier was not invited to returns "not found", the same answer as a request that does not exist, so request numbers cannot be probed.
*   A supplier sees: request number, project name, item, quantity, unit, required date. A supplier does not see: the amount of the internal quotation, other suppliers, approvals, internal users, or flags.
*   A supplier uploads a quotation file and a price. These are stored as `supplier_quote` attachments that only internal users can see.
*   Supplier accounts are created by procurement staff. There is no self-registration.

### Pages

All pages are right-to-left Arabic, one column on phones, with large tap targets. The request form uses the phone camera for the quotation photo (`<input type="file" accept="image/*,application/pdf" capture>`).

| Page | Who | What |
|---|---|---|
| `/login` | Everyone | Username and password |
| `/` | Internal users | My requests with status and who they are waiting for; my inbox count |
| `/requests/new` | Employees, PMs | The request form |
| `/requests/:id` | Requester, approvers, finance, procurement, admin | Details, quotation, flags, approval timeline, action buttons |
| `/inbox` | PM, CFO, delegate, CEO | Requests waiting for my decision |
| `/dashboard` | CFO, CEO, ops, admin | Approved and pending totals by project and supplier; open flags |
| `/delegations` | CFO, admin | Create and list delegations |
| `/suppliers` | Procurement, admin | Supplier list, create supplier user, invite to a request |
| `/supplier` | Supplier | Invited requests and quotation upload |
| `/audit` | CFO, admin | Audit log, filterable by request |

### Importing the Excel History

`scripts/import-excel.js <path-to-xlsx>` reads the sheet with the `exceljs` package and:

*   parses amounts with `lib/money.js` ("47k", "3.5 ألف", "١٢٣٢٠٤٫٩٠", "112,840.00 ر.س");
*   maps approver names to users ("خالد", "م. خالد", and "أبو فيصل" to Khalid; "أبو معن" and "الرئيس التنفيذي" to the CEO);
*   maps supplier spellings to one supplier ("شركة اس 46" and "شركة إس 46");
*   stores each row with `source = excel`, keeping the original approver text, and runs flag detection over the history.

Imported approvals are not converted into `approvals` rows, because the Excel only records a name, not who clicked or when. Imported requests that broke the matrix (such as PR-0057) are flagged as `missing_approval` so the CFO can review them.

### Data Analysis Report

`scripts/analyze.js` reads the Excel and the chat export and writes `docs/DATA_ANALYSIS.md`: requests missing required approvals, split and duplicate candidates, approvals during the delegation period, requests with no trace in the chat, and approvals from unsaved phone numbers. It reuses `lib/money.js` and `lib/flags.js`, so the report and the system detect the same things in the same way.

## Alternatives Considered

### Alternative A: Fix the previous developer's code

*   **Pros**: About 1,800 lines already exist: tables, an approval flow, a delegation screen, and a UI. Express and SQLite match the chosen stack.
*   **Cons**: The defects are in the parts the system exists for. Any logged-in user can approve any stage (the role check is only in the browser). Delegations never expire and any user can create one. Search has SQL injection. Passwords are unsalted MD5. Uploaded files can be downloaded without login and can overwrite each other. The 50,000 threshold is off by one. Fixing these touches every route, the auth layer, the schema (no dates on delegations, float amounts), and the seed data, which does not match the real company.
*   **Reason for Rejection**: Rejected by author: after the fixes, little of the original code would remain, and each kept line would need the same security review as new code before suppliers from outside the company log in. Writing the authorization layer from the start is less work and easier to verify. The old schema and screens are used as a reference.

### Alternative B: Next.js (React) with PostgreSQL

*   **Pros**: Handles many concurrent writers and more than one server. Richer UI libraries. Widely known.
*   **Cons**: Needs a separate PostgreSQL service and more moving parts (build step, ORM, client/server split). Takes longer to build, and the assessor must install and run a database to try it.
*   **Reason for Rejection**: Rejected by author: the company has about 20 internal users and a few hundred requests per quarter, which SQLite handles with room to spare. The extra setup does not solve any problem in the brief. If the company grows past one server, the data model moves to PostgreSQL without change because it uses plain SQL.

### Alternative C: Low-code platform (Power Apps with SharePoint, or AppSheet)

*   **Pros**: Fastest route to a working form and approval flow. Ready-made mobile app.
*   **Cons**: Per-user licence cost. Split detection across requests is hard to express. Giving external suppliers narrow, per-request access is costly and complex on these platforms. There is no code for the assessment to evaluate.
*   **Reason for Rejection**: Rejected by author: it fails on the supplier requirement, which is the one known future need, and on split detection, which is the problem management raised.

### Alternative D: Keep WhatsApp, read the group automatically

*   **Pros**: Nobody changes habits. The old code planned this with the WhatsApp Cloud API and a language model to parse messages.
*   **Cons**: The WhatsApp Business Platform cannot read an existing group created from personal phones, so the group would have to be rebuilt around a business number. Parsing free text guesses which request an approval refers to, which is the core failure today. A message is not proof of identity: an approval already came from an unsaved number.
*   **Reason for Rejection**: Rejected by author: it automates the guessing instead of removing it.

### Alternative E: Block split requests automatically

*   **Pros**: Stops splitting at submission, with no reliance on the approver.
*   **Cons**: Real work produces legitimate related requests (cement for this week's pour and next week's pour from the same supplier). A hard block pushes people back to WhatsApp, or teaches them to change the supplier name. It would also make the system decide intent, which the brief leaves to management.
*   **Reason for Rejection**: Rejected by author: flag and show the combined total to the approver, record the decision, and report open flags to the CFO. This produces the evidence management lacks without stopping site work.

### Alternative F: JWT tokens in a cookie for login

*   **Pros**: No session table; the previous code used this.
*   **Cons**: A token stays valid until it expires and cannot be revoked when a supplier account is disabled or a phone is lost, unless a revocation list is added, which is a session table by another name.
*   **Reason for Rejection**: Rejected by author: server-side sessions in SQLite make logout and account disabling take effect immediately, with less code.

--------------------------------------------------------------------------------

## Non-Functional Requirements

*   **Security & Privacy**: covered in the Technical Plan (scrypt passwords, hashed session tokens, origin check on POST, parameterized SQL, escaped output, upload limits, per-request access checks, supplier isolation, login throttling). Phone numbers and names of employees stay inside the system; suppliers never see them. No secrets are committed: `.env` is ignored and `.env.example` holds placeholders.
*   **Performance**: about 20 internal users and a few hundred requests per quarter. SQLite in WAL mode handles this on one machine. Pages are server-rendered HTML under 50 KB with no framework, for phones on weak site networks.
*   **Rollout**: run the new system alongside the group for two weeks. During that time a request without a system number is not purchased. After two weeks the group returns to coordination only. This is a recommendation to Sara; the system does not enforce it.
*   **Rollback**: the system does not change the Excel file or the group. Stopping it returns the company to today's process with the data exported from `/dashboard` as CSV.

### Future Improvements

*   **Notifications**: WhatsApp or SMS message to the next approver with a link to the request (link only, no approval by reply).
*   **Several quotations per request** with automatic comparison, using the supplier quotes the portal collects.
*   **Budget per project** so the dashboard shows commitments against budget.
*   **PostgreSQL** if the company runs more than one server.

--------------------------------------------------------------------------------

## Detailed Implementation Plan

All new files are created under `procurement-system-v2/` (next to `النظام_السابق/`). Nothing in `النظام_السابق/` is changed or deleted. No file outside these two folders and `docs/` is touched.

### Mechanical decisions made here

*   **Dependencies**: `express` (routing), `multer` (uploads, memory storage then written by the app with a random name), `exceljs` (reading the Excel in scripts only). Tests use the built-in `node:test` and `fetch`; no test framework.
*   **Demo accounts**: `npm run seed` creates the real people found in the data. All demo accounts share one password taken from `DEMO_PASSWORD` in `.env` (placeholder in `.env.example`). The seed refuses to run when `NODE_ENV=production`.
*   **Templates**: plain JavaScript functions that return HTML strings, all values passed through one `h()` escape helper. No template engine, so there is one less dependency and the escaping rule is visible in one place.
*   **Dates**: stored in UTC ISO format; "today" for delegations and request numbers is computed in Asia/Riyadh.
*   **Request numbers**: `PR-<year>-<4 digits>`, allocated inside the same transaction as the insert, from a counter table, so two submissions at the same moment cannot get the same number. Imported requests keep their original numbers; the counter starts after the highest imported number.

### Seed data (from the Excel and chat)

| Person | Username | Role | Project |
|---|---|---|---|
| هاني | `hani` | pm | برج الياسمين |
| بندر | `bandar` | pm | النخيل |
| خالد (م. خالد، أبو فيصل) | `khalid` | pm | الواحة |
| منصور، حمد | `mansour`, `hamad` | employee | برج الياسمين |
| هشام، مالك، نواف | `hisham`, `malik`, `nawaf` | employee | النخيل |
| فارس، وائل، مازن | `fares`, `wael`, `mazen` | employee | الواحة |
| فهد | `fahd` | cfo | |
| سعد | `saad` | finance | |
| أبو معن | `ceo` | ceo | |
| ريم | `reem` | procurement | |
| سارة | `sara` | ops | |
| (admin) | `admin` | admin | |
| مورد تجريبي | `supplier1` | supplier | linked to "مؤسسة دي 52 للكهربائيات" |

Seed also creates the 16 suppliers found in the data (19 spellings in Excel) with one spelling each, and a delegation from Fahd to Saad for 2026-10-20 to 2026-10-31 so the history and the demo show it.

### Target Files to Create/Modify

#### 1. `procurement-system-v2/package.json` (Create)

*   **Type / Scope**: Build configuration
*   **Proposed Changes**: name, `"engines": {"node": ">=22.5"}`, dependencies listed above. Scripts: `start` (`node server.js`), `seed` (`node scripts/seed.js`), `import` (`node scripts/import-excel.js ../طلبات_الشراء.xlsx`), `analyze` (`node scripts/analyze.js ../طلبات_الشراء.xlsx ../محادثة_القروب.txt`), `test` (`node --test test/`).

#### 2. `procurement-system-v2/.env.example` (Create)

*   **Type / Scope**: Configuration template
*   **Proposed Changes**: `PORT=3000`, `DB_PATH=./data/app.db`, `UPLOAD_DIR=./uploads`, `COOKIE_SECURE=false`, `DEMO_PASSWORD=change-me`, `NODE_ENV=development`. Placeholders only.

#### 3. `procurement-system-v2/.gitignore` (Create)

*   **Type / Scope**: Configuration
*   **Proposed Changes**: ignore `node_modules/`, `.env`, `data/*.db*`, `uploads/*` (keep `.gitkeep`).

#### 4. `procurement-system-v2/server.js` (Create)

*   **Type / Scope**: Entry point
*   **Proposed Changes**: load `.env` with `process.loadEnvFile` if present; open the database (`db/index.js`); register middleware in this order: security headers, static files, body parsers, session loader, origin check; mount routers; 404 page; error handler that logs details and shows a generic page. Listens on `PORT`. Exports `createApp(db)` so tests can start it on a random port with a temporary database.

#### 5. `procurement-system-v2/db/schema.sql` (Create)

*   **Type / Scope**: Database schema
*   **Proposed Changes**: the tables in the Data Model section, plus `counters(name, value)`. Foreign keys on. `CHECK` constraints on `role`, `status`, `stage`, `decision`, `amount_halalas > 0`, `ends_on >= starts_on`. Indexes on `requests(supplier_id, created_at)`, `requests(requester_id, created_at)`, `requests(project_id, status)`, `approvals(request_id)`. Triggers `audit_log_no_update` and `audit_log_no_delete` that `RAISE(ABORT, ...)`.

#### 6. `procurement-system-v2/db/index.js` (Create)

*   **Type / Scope**: Database module
*   **Proposed Changes**: `openDb(path)` opens `node:sqlite`, sets `journal_mode=WAL` and `foreign_keys=ON`, runs `schema.sql` if tables are missing. `tx(db, fn)` runs `fn` inside `BEGIN IMMEDIATE`/`COMMIT`, rolling back on error.

#### 7. `procurement-system-v2/lib/money.js` (Create)

*   **Type / Scope**: Pure module
*   **Proposed Changes**: `parseAmount(text) -> halalas | null`. Converts Arabic-Indic digits and the Arabic decimal separator, strips "ر.س", "ريال", and thousands commas, handles "k" and "ألف" multipliers. `formatSar(halalas) -> "28,356.00"`. Used by the form, the importer, and the analysis.

#### 8. `procurement-system-v2/lib/rules.js` (Create)

*   **Type / Scope**: Pure module (approval matrix)
*   **Proposed Changes**: constants `CFO_FROM = 1_000_000` halalas (10,000 SAR) and `CEO_FROM = 5_000_000` (50,000 SAR). `requiredStages(halalas)`. `nextStage(request, approvals)` returns the first required stage without a current approval, or `null` when complete. `canDecide(user, request, project, approvals, activeDelegation)` returns `{allowed, actingForUserId, reason}` following the "Who May Approve" table, including: requester can never decide; one person cannot approve two stages of one request. `reason` is an Arabic message shown to the user.

#### 9. `procurement-system-v2/lib/delegation.js` (Create)

*   **Type / Scope**: Pure module
*   **Proposed Changes**: `activeDelegation(delegations, todayRiyadh)` returns the delegation covering that date or `null`. `validateNew(delegation, existing, cfoUserId)` refuses overlap, a "from" user that is not the CFO, a delegate equal to the CFO, and `ends_on < starts_on`.

#### 10. `procurement-system-v2/lib/flags.js` (Create)

*   **Type / Scope**: Pure module
*   **Proposed Changes**: constants `SPLIT_WINDOW_DAYS = 7`, `DUP_WINDOW_DAYS = 3`, `DUP_TOLERANCE = 0.01`. `detect(newRequest, recentRequests)` returns a list of `{type, relatedIds, combinedHalalas, requiredLevel}` following the rules in the Technical Plan. `missingApprovals(importedRow)` returns the stages an imported request lacked.

#### 11. `procurement-system-v2/lib/dates.js` (Create)

*   **Type / Scope**: Pure module
*   **Proposed Changes**: `todayRiyadh(now)` returns `YYYY-MM-DD` using `Intl.DateTimeFormat` with `timeZone: 'Asia/Riyadh'`. `daysBetween(a, b)`.

#### 12. `procurement-system-v2/lib/auth.js` (Create)

*   **Type / Scope**: Module
*   **Proposed Changes**: `hashPassword(pw)` (scrypt, 16-byte salt, stored as `scrypt$salt$hash`), `verifyPassword(pw, stored)` with `timingSafeEqual`. `createSession(db, userId)` returns the raw token and stores its SHA-256 hash with expiry. `loadSession(db, token)` slides expiry. `destroySession`. Login throttle: in-memory map of failures per username with timestamps.

#### 13. `procurement-system-v2/lib/audit.js` (Create)

*   **Type / Scope**: Module
*   **Proposed Changes**: `audit(db, {userId, action, requestId, details})` inserts one row. Actions: `login`, `login_failed`, `request_created`, `request_approved`, `request_rejected`, `request_returned`, `request_cancelled`, `flag_raised`, `flag_resolved`, `delegation_created`, `supplier_invited`, `supplier_quote_uploaded`, `access_denied`.

#### 14. `procurement-system-v2/lib/requests.js` (Create)

*   **Type / Scope**: Service module (database + rules)
*   **Proposed Changes**: `createRequest(db, user, input, file)`: validates input, saves the quotation, allocates the number, inserts, runs `flags.detect` against recent requests, saves flags, writes audit, all in one transaction. `decide(db, user, requestId, decision, comment)`: loads request, approvals, project, active delegation; calls `rules.canDecide`; on refusal writes `access_denied` and throws a 403 error; otherwise inserts the approval and updates `status`/`current_stage` from `rules.nextStage`. `resubmit`, `cancel`. `visibleTo(user)` returns the SQL filter for list pages: employee sees own; PM sees own project; CFO, CEO, finance, ops, procurement, admin see all. `canView(user, request)` for detail and file pages.

#### 15. `procurement-system-v2/lib/excel.js` (Create)

*   **Type / Scope**: Module (scripts only)
*   **Proposed Changes**: `readRequests(xlsxPath)` returns rows with parsed amounts, canonical approver names, and canonical supplier names, using `data/aliases.json`.

#### 16. `procurement-system-v2/lib/chat.js` (Create)

*   **Type / Scope**: Module (scripts only)
*   **Proposed Changes**: `parseChat(txtPath)` returns messages `{at, sender, text}`, joining multi-line messages. `requestNumbersMentioned(messages)`.

#### 17. `procurement-system-v2/data/aliases.json` (Create)

*   **Type / Scope**: Data mapping
*   **Proposed Changes**: approver aliases (`"م. خالد"`, `"أبو فيصل"` to `khalid`; `"أبو معن"`, `"الرئيس التنفيذي"` to `ceo`; `"سعد (بالنيابة)"` to `saad`) and supplier spelling aliases (`"شركة اس 46 للتوريدات"`, `"شركة إي 85 للتكيف"`, trailing dot variants).

#### 18. `procurement-system-v2/middleware/security.js` (Create)

*   **Type / Scope**: Express middleware
*   **Proposed Changes**: sets `Content-Security-Policy: default-src 'self'`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: same-origin`, `X-Frame-Options: DENY`. Rejects non-GET requests whose `Origin` (or `Referer` when `Origin` is missing) is not the app's own origin.

#### 19. `procurement-system-v2/middleware/auth.js` (Create)

*   **Type / Scope**: Express middleware
*   **Proposed Changes**: `loadUser` reads the session cookie and sets `req.user`. `requireLogin` redirects to `/login`. `requireRole(...roles)` returns 403. `internalOnly` blocks supplier users from internal pages; `supplierOnly` the reverse.

#### 20. `procurement-system-v2/routes/auth.js` (Create)

*   **Type / Scope**: Routes
*   **Proposed Changes**: `GET/POST /login` (same error message for unknown user and wrong password), `POST /logout`. Redirects suppliers to `/supplier`, others to `/`.

#### 21. `procurement-system-v2/routes/requests.js` (Create)

*   **Type / Scope**: Routes
*   **Proposed Changes**: `GET /` (my requests), `GET/POST /requests/new`, `GET /requests/:id`, `POST /requests/:id/approve|reject|return|cancel|resubmit`, `POST /requests/:id/flags/:flagId/resolve`, `GET /inbox`. Every handler calls `lib/requests.js`; none contains rule logic.

#### 22. `procurement-system-v2/routes/admin.js` (Create)

*   **Type / Scope**: Routes
*   **Proposed Changes**: `GET /dashboard` (approved and pending totals by project and supplier for a chosen month, open flags, CSV export), `GET/POST /delegations`, `GET /audit`, `GET/POST /suppliers` (create supplier and supplier user), `POST /requests/:id/invite` (procurement invites a supplier).

#### 23. `procurement-system-v2/routes/supplier.js` (Create)

*   **Type / Scope**: Routes
*   **Proposed Changes**: `GET /supplier` (invited requests), `GET /supplier/requests/:id` (404 unless invited), `POST /supplier/requests/:id/quote` (file and price).

#### 24. `procurement-system-v2/routes/files.js` (Create)

*   **Type / Scope**: Routes
*   **Proposed Changes**: `GET /files/:id`: loads the attachment, checks `canView` for internal users (suppliers may fetch only files they uploaded), sends the file with `Content-Disposition: attachment` and the stored MIME type.

#### 25. `procurement-system-v2/views/layout.js` and `views/*.js` (Create)

*   **Type / Scope**: HTML templates
*   **Proposed Changes**: `h()` escape helper; `layout({title, user, delegation, body})` with RTL `<html lang="ar" dir="rtl">`, mobile viewport, header with active-delegation banner, bottom navigation by role. One view file per page group: `requests.js` (list, form, detail with timeline and flags), `inbox.js`, `dashboard.js`, `delegations.js`, `suppliers.js`, `supplier.js`, `audit.js`, `login.js`, `errors.js`.

#### 26. `procurement-system-v2/public/style.css` (Create)

*   **Type / Scope**: Stylesheet
*   **Proposed Changes**: one-column layout under 640 px, two columns above; system Arabic fonts (Tahoma, "Segoe UI", sans-serif); 48 px minimum tap targets; status colours with text labels (not colour alone); light and dark via `prefers-color-scheme`.

#### 27. `procurement-system-v2/public/app.js` (Create)

*   **Type / Scope**: Browser script (optional enhancement)
*   **Proposed Changes**: live preview of the parsed amount and the approval chain it will need as the user types; confirmation before reject; image downscale before upload to save mobile data. The pages work without it.

#### 28. `procurement-system-v2/scripts/seed.js` (Create)

*   **Type / Scope**: Script
*   **Proposed Changes**: creates projects, users, suppliers, and the October delegation from the Seed data table. Idempotent: skips existing usernames.

#### 29. `procurement-system-v2/scripts/import-excel.js` (Create)

*   **Type / Scope**: Script
*   **Proposed Changes**: as described in "Importing the Excel History". Prints counts of imported rows, flags raised, and rows it could not parse (expected: zero).

#### 30. `procurement-system-v2/scripts/analyze.js` (Create)

*   **Type / Scope**: Script
*   **Proposed Changes**: writes `docs/DATA_ANALYSIS.md` with sections: totals; missing approvals; split candidates; duplicate candidates; delegation period (approvals by Saad, approvals by Fahd during leave, wording used); requests with no trace in the chat; approvals from unsaved numbers. Each finding lists request numbers so it can be checked by hand.

#### 31. `procurement-system-v2/test/money.test.js` (Create)

*   **Type / Scope**: Unit tests
*   **Proposed Changes**: every amount format found in the Excel parses to the expected halalas; invalid input returns `null`.

#### 32. `procurement-system-v2/test/rules.test.js` (Create)

*   **Type / Scope**: Unit tests
*   **Proposed Changes**: boundaries 9,999.99 / 10,000 / 49,999.99 / 50,000; PM of another project refused; requester refused at every stage; CFO refused during delegation; delegate allowed and recorded on behalf of CFO; same person cannot approve two stages; returned request restarts at `pm`.

#### 33. `procurement-system-v2/test/delegation.test.js` (Create)

*   **Type / Scope**: Unit tests
*   **Proposed Changes**: active on 20 and 31 October, inactive on 19 October and 1 November; overlap refused; non-CFO "from" refused.

#### 34. `procurement-system-v2/test/flags.test.js` (Create)

*   **Type / Scope**: Unit tests
*   **Proposed Changes**: Nawaf's three tile requests raise a split flag needing CFO; Hamad's two cable requests raise a split flag; the "مجاري هواء" pair raises a duplicate flag; two unrelated requests from different projects and suppliers raise nothing; requests 8 days apart raise nothing.

#### 35. `procurement-system-v2/test/access.test.js` (Create)

*   **Type / Scope**: Integration tests
*   **Proposed Changes**: starts the app with a temporary database and seed. Checks over HTTP: employee POST to approve returns 403; PM of another project returns 403; supplier GET of an uninvited request returns 404; supplier GET of an internal page is refused; file download without login redirects; POST with a foreign `Origin` returns 403; a search-style input containing `' OR 1=1 --` is stored and shown as text.

#### 36. `procurement-system-v2/README.md` (Create)

*   **Type / Scope**: Documentation
*   **Proposed Changes**: what the system does in five lines; requirements (Node 22.5+); setup (`npm install`, copy `.env.example`, `npm run seed`, `npm run import`, `npm start`); demo accounts table; a short walkthrough of the CUJs to try; where the decisions and analysis are.

#### 37. `procurement-system-v2/docs/DECISIONS.md` (Create)

*   **Type / Scope**: Documentation
*   **Proposed Changes**: decisions made without Sara, each with reason: rebuild instead of fix; CFO cannot approve during his own delegation; flag rather than block splits; threshold on amount as entered with VAT recorded; "return for changes" separate from reject; imported approvals kept as text; rollout recommendation.

#### 38. `procurement-system-v2/docs/OLD_CODE_REVIEW.md` (Create)

*   **Type / Scope**: Documentation
*   **Proposed Changes**: the defects found in `النظام_السابق/`, each with file and line, severity, and how the new design avoids it.

#### 39. `procurement-system-v2/docs/DATA_ANALYSIS.md` (Create, generated)

*   **Type / Scope**: Generated report
*   **Proposed Changes**: output of `npm run analyze`, followed by a short hand-written summary for Sara at the top.

#### 40. `procurement-system-v2/docs/design.md` (Create)

*   **Type / Scope**: Documentation
*   **Proposed Changes**: the final version of this design document.

#### 41. `procurement-system-v2/data/.gitkeep`, `procurement-system-v2/uploads/.gitkeep` (Create)

*   **Type / Scope**: Placeholders
*   **Proposed Changes**: keep the folders in version control.

### Build Order

1.  `package.json`, `db/`, `lib/money.js`, `lib/rules.js`, `lib/delegation.js`, `lib/flags.js`, `lib/dates.js`, and their unit tests. Rules are correct before any page exists.
2.  `lib/auth.js`, middleware, `server.js`, login, seed.
3.  Request form, detail, inbox, decisions (`lib/requests.js`, `routes/requests.js`, views).
4.  Dashboard, delegations, audit.
5.  Supplier management and portal, file route, `test/access.test.js`.
6.  Excel import, analysis script, `DATA_ANALYSIS.md`.
7.  README, `DECISIONS.md`, `OLD_CODE_REVIEW.md`, `design.md`.

### Verification Plan

*   **Install**: `npm install` completes with no errors on Node 24.
*   **Unit and integration tests**: `npm test` passes, covering files 31 to 35.
*   **Data**: `npm run import` reports 306 rows imported and 0 unparsed amounts. `npm run analyze` reproduces the findings in The Problem (PR-0057 and PR-0090 missing approvals; Nawaf and Hamad splits; at least six duplicate pairs; 45 requests with no chat trace).
*   **Manual walkthrough**: in a browser at 375 px width, run CUJ 1 to CUJ 7 with the demo accounts, including a delegation dated around today.
*   **Security spot checks**: the access tests above, plus checking that no response contains a stack trace and that `.env` is not committed.

--------------------------------------------------------------------------------

*Drafted with EGM*
