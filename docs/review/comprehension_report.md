# Stage 6 — Comprehension Test: `docs/designs/procurement-system.md`

Reviewer: `egm-comprehension` (fresh context, read only the target document). FeatureRange 1-341, DetailedRange 342-601.
Result: no Blockers (every section could be paraphrased), 7 Majors, 12 Nits.

## What this proposes

A new mobile-first, Arabic, right-to-left web system for X Real Estate Development that replaces the WhatsApp group and Excel sheet now used for purchase requests. Each request gets a number on submission. The server routes it through approval matrix FIN-POL-007 (project manager always; CFO from 10,000 SAR; CEO from 50,000 SAR) and enforces who may approve. CFO delegation is dated and ends by itself. Possible split and duplicate requests are flagged to approvers but not blocked. Every action goes to an audit log the application cannot edit. External suppliers can later log in and see only requests they were invited to quote on. The old code is not reused; the Excel history and chat export are imported and analysed as evidence. The detailed plan builds it as one Node/Express/SQLite app with rules in pure, unit-tested modules, 41 files, a build order and a verification plan.

## How the existing system works, per this document

Engineers post requests in a WhatsApp group or message Reem (procurement coordinator) privately. Reem types them into Excel and posts a number. Managers approve by writing a word such as "معتمد" in the group, often without a request number, and Reem guesses which request it belongs to. Nothing checks the matrix, so required approvals are skipped, requests are split to stay under 10,000 SAR, duplicates are approved twice, and CFO delegation is informal. 15% of requests never appear in the chat. Nobody can see status, and the data is too messy to report on. A previous developer's codebase exists with serious security and logic defects.

## Findings

### 1. Major: project context (assessment, brief, assessor, Sara) is never explained
- **Lines:** 58, 65, 119, 297-298, 303, 315; Sara at 66, 68, 176, 330.
- **Problem:** The Overview reads like a production system, but later text mentions "the assessor's machine", "assessment deadline", "the brief". Sara decides every open policy question but is never introduced (only the seed table shows her `ops` role).
- **Change:** Add a short "Context" paragraph to the Overview: what the brief is, who assesses it, what is submitted, and who Sara is.

### 2. Major: FIN-POL-007 is cited by rule number but never summarised
- **Lines:** 11, 25, 55 ("Rule 5"), 68, 222, 225 ("rule 4").
- **Change:** Add a numbered summary of the policy rules after Goal 2 and cite those numbers.

### 3. Major: some requests can never be approved; "the request waits" is vague
- **Lines:** 216-218, 262.
- **Problem:** PMs may submit, only the project's PM approves the `pm` stage, and a requester never approves, so a PM's own request has no valid approver. Same for a delegate's own request during delegation.
- **Change:** State the rule per case (e.g. PM's own request goes to the CFO for the PM stage) and whether stalled requests are surfaced.

### 4. Major: purpose of the supplier quotation in v1 is undefined
- **Lines:** 13, 50, 103-107, 251, 336, 484.
- **Problem:** Not stated when procurement invites a supplier, what the uploaded price is used for, or whether it changes the amount/approvals; comparison is listed as future work.
- **Change:** Explain what procurement does with a supplier quote in v1 (collection only, or used in approval).

### 5. Major: `missing_approval` conflicts with the data model; flag resolver not named
- **Lines:** 167, 234, 280, 479.
- **Change:** Add `missing_approval` to `flags.type` (or store it elsewhere) and say which roles may resolve each flag type.

### 6. Major: "current approval" is not defined
- **Lines:** 199-201, 205, 414.
- **Problem:** After return and resubmit, earlier approvals "no longer count", but nothing in `approvals` or `requests` distinguishes rounds.
- **Change:** Name the mechanism (e.g. `round` column on both tables). Add a `request_resubmitted` audit action.

### 7. Major: chat-matching claim appears to contradict an Open Question
- **Lines:** 28, 69.
- **Problem:** "45 of 306 never appear in the chat" implies matching was done; line 69 says it was not, and "lost requests" is undefined.
- **Change:** Say the Excel-to-chat direction was checked (giving 45); the chat-to-Excel direction (requests in chat but not in Excel = lost) is still open.

### 8. Nit: Arabic text has no English glosses
- **Lines:** 19, 23, 26, 30, 176, 233, 276-277, 344, 358-370, 379, 459.
- **Change:** Gloss each Arabic term on first use; give English project names in the seed table.

### 9. Nit: location of old code and input files is assumed
- **Lines:** 15, 121, 284, 344, 379, 554.
- **Change:** Name the old code folder and the two input files in the Technical Plan; add them to the README steps.

### 10. Nit: halalas not defined in the specification
- **Line:** 175. **Change:** "halalas (1 SAR = 100 halalas)".

### 11. Nit: Node version inconsistent
- **Lines:** 119, 379, 554, 593. **Change:** One minimum version with the reason.

### 12. Nit: request number formats unclear
- **Lines:** 106, 164, 352. **Change:** Give the first new number as an example; use the new format in CUJ 6.

### 13. Nit: two `canDecide` signatures differ
- **Lines:** 209, 414. **Change:** Align or mark line 209 as simplified.

### 14. Nit: Pages table and `visibleTo` disagree on who can view a request
- **Lines:** 263, 444. **Change:** One role list in both places; define "approvers".

### 15. Nit: `(draft)` state appears only in the lifecycle diagram
- **Line:** 183. **Change:** Remove it or define drafts.

### 16. Nit: roles not introduced in the specification
- **Lines:** 27, 161, 265. **Change:** One line per role with who holds it.

### 17. Nit: import does not mention requester/project mapping
- **Lines:** 49, 276-278. **Change:** Add requester-to-user and project mapping.

### 18. Nit: unclear whether flag detection reruns on resubmission
- **Lines:** 229, 444. **Change:** State it.

### 19. Nit: "approvals from unsaved phone numbers" assumes knowledge of the export format
- **Lines:** 23, 284, 524. **Change:** Explain that saved contacts appear by name and unsaved ones as raw numbers.
