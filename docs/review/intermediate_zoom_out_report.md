# Stage 8 — Intermediate Zoom Out Review: `docs/designs/procurement-system.md` (full file)

Reviewer: `egm-zoom-out` (fresh context). Standard: `zoom-out-standard.md`. Inputs: target, Stage 5-7 reports, `جدول_الصلاحيات.pdf`, `discussion_summary.md`, old `db.js`.

**Verdict: Revise.** Context sufficiency passes. Stage 5 asked for cuts; Stages 6-7 propose about 25 additions. Applied together, the design grows past the "not over-complex" constraint, and most additions only define features Stage 5 proposed to remove (import, return/resubmit, supplier price, flag resolution). Resolution: cut first, which removes most additions, then adopt a small set that simplifies the design or closes a real policy gap.

## Ruling on each proposed addition

| Proposal | Source | Ruling |
|---|---|---|
| Context and Sources block | C1, C2, S-M3, St-M9 | Adopt, one short block (F9) |
| Risks section | D-M9, S-M1 | Adopt, capped; mitigations are sentences or existing mechanisms (F8) |
| Escalate flagged split to higher approver | D-M1 | Adopt; it removes the flag-resolution workflow (F5) |
| `round` columns | C6, D-M4 | Reject; make submitted requests immutable (F2) |
| Default-deny route mapping | D-M6 | Adopt, replacing `internalOnly`/`supplierOnly` (F4) |
| File signature checks / per-attachment check | D-M6 | Signatures: reject. Per-attachment: already at line 494; align line 243 |
| Supplier quote lifecycle, price column | C4, D-M7, S-M2 | Moot once portal is file-only Stretch (F4) |
| Supplier pick list | D-M8 | Adopt list; reject "other supplier" canonicalisation (F10) |
| VAT-inclusive thresholds | D-M3 | Adopt by deleting `vat_included` (F6) |
| Delegation "end now" | D-M5 | Adopt, plus creator ≠ delegate; reject the rest (F7) |
| Generic approver fallback, "no eligible approver" status | D-B1 | Reject; one rule is enough (F3) |
| Import semantics | D-M10, C5, C17, S-M2 | Moot; import dropped (F1) |
| Measure flag counts on the 306 rows | D-M2 | Adopt as verification (F5) |

## Findings

### F1. Major: Stage 5 #3 (drop import) vs D-M10/C5/C17/S-M2 (define it)
Lines 49, 151, 164, 167, 271-280, 352, 372, 516-519, 595. Goal 10's purpose ("checks work from day one") does not hold: data ends 2026-10-29 and the window is 7 days. Missing-approval findings are already `analyze.js`'s job.
**Change:** Remove Goal 10, `import-excel.js`, `requests.source`, the counter offset, the October delegation seed, and the import steps. Keep `lib/excel.js`, `lib/chat.js`, `data/aliases.json` for `analyze.js`. Have `seed.js` insert about five demo requests dated relative to today (Nawaf's three tiles, one "مجاري هواء" duplicate pair) so CUJ 3 and CUJ 7 have data.

### F2. Major: Stage 5 #5 (cut return) vs C6/D-M4 (add `round`)
Lines 66, 164-165, 183, 197-205, 444, 479, 534.
**Change:** Submitted requests are immutable. `returned` is terminal like `rejected`, with "please resubmit". Resubmit opens `/requests/new` pre-filled and creates a new request with `replaces_request_id`. Every approval on a request counts. Detection runs on the new submission. Add `returned` to excluded statuses at line 231. Remove `(draft)`, `current_stage`, and the `resubmit` route.

### F3. Major: D-B1's generic fallback is too much, and the obvious fix conflicts with the two-stage rule
Lines 214-218, 262, 414. Only employees and PMs can submit, so only a PM's own request stalls. "CFO decides the PM stage" conflicts with "one person cannot approve two stages" for requests ≥ 10,000; the request would stall again. No earlier report caught this.
**Change:** A PM's own request has no `pm` stage; required stages are `['cfo']`, plus `ceo` from 50,000. One test, one Open Question for Sara. No general fallback chain. `validateNew` refuses a PM as delegate.

### F4. Major: Stage 5 #2 (portal to Stretch) vs D-M6/D-M7/C4/S-M2 (harden it)
Lines 13, 50, 168-169, 243, 247-252, 268, 469, 482-494. Opt-in `internalOnly` per router repeats the old code's kind of mistake.
**Change:** Core: `supplier` role, seeded `supplier1`, one default-deny middleware (supplier reaches only `/supplier*`, own uploads via `/files/:id`, `/logout`), 404 for uninvited, tests at line 549. Stretch: procurement invites; supplier uploads a quote **file only**, information for internal users, never changing amount/supplier/approvals. No price column. Align line 243 with 494. No file-signature checks.

### F5. Major: adopt D-M1 escalation and use it to remove flag resolution
Lines 45, 89, 167, 205, 232-234, 312-316, 439, 479, 484. Letting a PM approve a request whose combined total needs the CFO contradicts rule 1.
**Change:** At submission, required level = max(own level, split-flag level), stored on the request and fixed. Approval/rejection at that level is the human judgement. Flags are immutable facts; duplicates are informational. Drop `resolved_by`, `resolution_note`, the resolve route and `flag_resolved`. "Open flags" = flags on non-final requests. Rewrite Alternative E to name escalation as the chosen middle path. `analyze.js` reports how many of the 306 requests would have escalated; set constants from that number.

### F6. Major: adopt D-M3 by deleting a field
Lines 67, 164, 176, 559. **Change:** Remove `vat_included` and the form question; the amount is the total payable on the quotation including VAT. Keep the Open Question.

### F7. Major: adopt D-M5 only where the design's own rules require it
Lines 44, 166, 214, 222-225, 419, 539. **Change:** Allow shortening `ends_on` (never extending), audited. Creator ≠ delegate in `validateNew`, with a test. "Inbox and `canDecide` use the delegation active on the decision date; nothing is moved." Reject `starts_on >= today` and a separate CFO notice (the banner meets rule 4).

### F8. Major: Risks section, capped at 6 rows
Lines 177, 218, 244, 326-331. Rows: editable DB file (stated limit); backups (README step to copy `data/` and `uploads/`); HTTPS as deployment precondition before suppliers log in; throttle keyed on username + IP; adoption (rollout at 330); users/passwords by seed in v1 and no PM cover during leave (Open Question). No new components.

### F9. Major: one Context block (≤ 15 lines) under the Overview
Assessment, brief from Sara (Operations Manager), deliverables; the six FIN-POL-007 rules numbered; the four input files. Point to the seed table for people.

### F10. Nit: pick list already implied; reject canonicalisation step
Lines 76, 163-164, 252. State the form uses a searchable list over `suppliers`; procurement adds supplier companies via a minimal Core action. 16 suppliers in 3 months; record the friction in Risks.

## One coherent resolution

1. **Cut:** history import (F1); `round`/edit/resubmit → immutable requests (F2); flag resolution → escalation (F5); `vat_included` (F6); supplier price and quote lifecycle (F4); `counters`, `current_stage`, `draft`, October delegation seed (Stage 5 #8, #9, #13); merge `DECISIONS.md` into `design.md` (Stage 5 #14).
2. **Add only:** escalation (F5); PM-own-request rule (F3); default-deny supplier middleware (F4); end-early and creator ≠ delegate (F7); append-only `approvals` (Stage 5 #4); Context block and capped Risks (F8, F9).
3. **Build Order:** Core = Goals 1-9, 11 (boundary only), 12. Stretch = supplier invite and quote file; `app.js` enhancements. Removed = everything in step 1.

Net: fewer tables, columns, routes and states than the current draft, while closing splitting (rule 1), self-approval dead ends (rule 2), and VAT-based limit avoidance.
