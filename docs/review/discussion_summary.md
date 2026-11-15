# Discussion Summary: Purchase Request System for X Real Estate Development

*   **Author:** Shady Abdelaziz
*   **Date:** 2026-11-12
*   **Context:** Interview assessment. The brief comes from Sara (Operations Manager, X Real Estate Development). Inputs: `طلبات_الشراء.xlsx`, `محادثة_القروب.txt`, `جدول_الصلاحيات.pdf`, and the previous developer's code in `النظام_السابق/procurement-system/`.

## The Problem (as stated by Sara)

*   Site employees post purchase requests in a WhatsApp group or send them to the procurement coordinator (Reem), who copies them into Excel.
*   Approval is a chat message such as "تمام، اعتمد". It often does not say which request it approves.
*   Requesters do not know the status of their request. The CFO learns about spending after it happens. Requests get duplicated or lost.
*   The previous developer started a system and left. Nobody knows if it is usable.
*   External suppliers will later log in to the system to submit quotations.
*   Sara does not prescribe the tool, the scope, or whether to reuse the old code. Decisions must be explained.

## Unwritten Constraints

*   Almost all site employees use only a mobile phone.
*   The CFO (Fahd) is on leave from 20 to 31 October; Saad is his delegate. This repeats every few months.
*   Management suspects people get around approval limits but has no evidence.
*   When a decision is needed and Sara is unreachable, decide and document why.

## Approval Matrix (FIN-POL-007, effective 2026-01-01)

| Request value (SAR) | Required approvals, in order |
|---|---|
| < 10,000 | Project manager |
| 10,000 to < 50,000 | Project manager, then CFO |
| >= 50,000 | Project manager, then CFO, then CEO |

Rules: (1) the limit applies to the total of one need; splitting one need into several requests is forbidden. (2) Nobody approves their own request. (3) Approvals happen in order; a request is approved only when all required approvals are complete. (4) The CFO may delegate in writing for a fixed period; the delegation ends automatically. (5) No contract or payment before full approval. (6) The quotation and approval record are kept for every request.

## Findings From the Data (first pass, not yet complete)

*   Excel: 306 requests, 2026-08-01 to 2026-10-29, about 8.1M SAR. Three projects: Burj Al-Yasmin (PM Hani), Al-Nakheel (PM Bandar), Al-Waha (PM Khalid, also written "م. خالد" and "أبو فيصل"). CEO is written both "الرئيس التنفيذي" and "أبو معن".
*   Amounts are free text in many formats ("47k", "3.5 ألف", Arabic-Indic digits, "112,840.00 ر.س"). Status has two spellings for approved.
*   Approved with missing approvals: PR-0057 (373,500 SAR, PM only) and PR-0090 (129,000 SAR, PM only).
*   Split requests: Nawaf, three tile requests on the same day from the same supplier, one per floor (9,465 + 9,490 + 9,400 = 28,356 SAR), all below the CFO limit. Hamad, two cable requests on the same day from the same supplier (9,420 + 9,540).
*   At least six duplicate pairs (same requester, same amount, item spelled differently, within 1-2 days), all marked approved.
*   Delegation period: Saad approved 13 requests using four different phrasings. Fahd also approved a request on 23 October during his leave, after Saad had approved it. An approval "اعتمد" came from an unsaved phone number and was recorded as approved. Saad also matches invoices, so during delegation he approves and checks the same spend.
*   Not yet done: matching every Excel row to its chat message, which is how lost requests will be found.

## Assessment of the Previous Code

Node.js + Express + node:sqlite, about 1,800 lines, vanilla JS frontend.

*   Any logged-in user can approve any request at any stage. The role check exists only in the UI.
*   No self-approval check; a PM is not bound to their project.
*   Delegations have no start or end date and stay active while the row exists. Any user can create a delegation of the CFO's authority to themselves.
*   Threshold bug: a request of exactly 50,000 SAR skips the CEO (`> 50000` instead of `>= 50000`).
*   SQL injection in search; the SQL text is returned in error responses.
*   Unsalted MD5 passwords, default password `123456`, JWT secret `secret123`, 30-day tokens, cookie without `httpOnly`.
*   Attachments: download needs no login, files are stored under the original name (overwrite and path manipulation), no size or type limit.
*   Any user can read any request and edit its notes. The totals report adds 15% VAT to amounts that may already include VAT.
*   Seed users do not match the real company (wrong PM-to-project mapping).
*   No supplier portal, no duplicate or split detection.

## Decisions Made So Far

*   Rebuild instead of patching. Reason: the defects are in authorization and authentication, and suppliers from outside the company will use the system. The old data model can be reused as a reference.
*   Proposed (not yet confirmed by author): Node.js (v24 is installed) + SQLite, server-enforced approval rules, mobile-first Arabic RTL pages.

## Proposed Deliverables

1.  Source code of the new system, runnable with `npm start`.
2.  Data analysis report with a script that reproduces it.
3.  Decision record (README) explaining the choices.

## Proposed Scope

*   Mobile request form with mandatory quotation photo.
*   Approval routing per the matrix, enforced on the server: order, project binding, no self-approval.
*   Dated delegation that expires automatically and records "on behalf of".
*   Duplicate and split detection, shown to approvers with the combined total.
*   Status visible to the requester; CFO dashboard of commitments before spending.
*   Append-only audit log.
*   Import of the Excel history with cleaned amounts and names.
*   Supplier portal: a supplier sees only requests they are invited to and submits a quotation.
*   Basic security done correctly; automated tests for approval and delegation rules.

## Open Items

*   Assessment deadline and submission format are unknown.
