# Stage 5 — Initial Zoom Out Review: `docs/designs/procurement-system.md`

Reviewer: `egm-zoom-out` (fresh context). Standard: `zoom-out-standard.md`. Range: full file (lines 1-601).
GoldfishContext: `جدول_الصلاحيات.pdf`, `discussion_summary.md`, `النظام_السابق/procurement-system/`.

**Verdict: Revise.** Context sufficiency passes: objective, motivation and evidence are clear, and the core architecture targets the real problem (server-enforced matrix, rebuild with a reasoned case, flag rather than block splits). The issue is scope against the stated "not over-complex" constraint: two YAGNI areas (supplier portal, history import) and two real architectural gaps (approval record not protected; dead end when an approver submits a request).

---

### 1. Major: no cut line between core slice and stretch scope
- **Lines:** 65, 374-579 (41 files), 581-589
- **Problem:** All 12 goals are planned as one release. The open question at line 65 says the deadline is unknown and that Goals 10-11 depend on it, but the Build Order does not say what ships if time runs out. 41 files, supplier portal, history import, chat parsing, dashboard with CSV export, audit viewer, login throttling, dark mode, image downscaling.
- **Change:** Split the Build Order into **Core** (Goals 1-9, steps 1-4) and **Stretch** (supplier portal, Excel import, `app.js` enhancements), each marked optional. State that Core alone answers Sara's brief.

### 2. Major: supplier portal built now for a "later" need
- **Lines:** 13, 50, 169, 247-252, 268, 482-489, 251
- **Problem:** Suppliers log in *later*. What must hold now is the access boundary, not the supplier features. The design adds supplier management, invites, quote upload with price, and a supplier inbox (a table, two pages, a route file, a new attachment kind). Line 251 stores "a quotation file and a price" but `attachments` (line 168) has no price column.
- **Change:** Keep the `supplier` role, `internalOnly`, one shared `canView`/`visibleTo` policy, not-found-for-uninvited behaviour, and an access test proving a supplier sees nothing internal. Move invites, quote upload and `/suppliers` to Stretch. If kept, add the price column.

### 3. Major: history import duplicates the analysis script and does not serve its stated purpose
- **Lines:** 49, 151, 229, 271-280, 352, 372, files 15/17/29
- **Problem:** Goal 10 says import "so duplicate and split checks work from day one", but the window is 7 days (235) and the data ends 2026-10-29, so imported rows are never candidates. The other use (`missing_approval`, 280) is already `analyze.js`'s job (284). Two pipelines for the same findings. Knock-on: `source` column, a `missing_approval` flag type absent from `flags.type` (167), name-to-user mapping, a counter offset between `PR-0057` and `PR-YYYY-NNNN` (352).
- **Change:** Drop Goal 10 and `import-excel.js`; `analyze.js` is the single source of historical evidence. If imported rows are wanted only as demo data, say so and drop the "day one" reason and `missing_approval`.

### 4. Major: approval record is not protected, only the audit log is
- **Lines:** 48, 165, 170, 177, 399, 436-439
- **Problem:** Policy rule 6 and Problem 1 are about trusting who approved what. That lives in `approvals`, which stays editable; only `audit_log` is append-only. Each decision is also written twice (approval row and audit entry), which can drift.
- **Change:** Put the same append-only triggers on `approvals`. Keep `audit_log` for non-decision events, or state which table is the source of truth.

### 5. Major: "return for changes" adds an unstated data-model need and is unconfirmed
- **Lines:** 66, 165, 183 (`draft`), 197-205, 444, 479, 534, 559
- **Problem:** "Earlier approvals are kept but no longer count" needs a round/version marker; `approvals` has none, so `nextStage` cannot work as specified. Return also adds an edit form, a `resubmit` route and a `returned` status, unconfirmed by Sara. `(draft)` appears in the lifecycle with no feature.
- **Change:** For v1 use reject-with-comment and a new request that references the old number; note "return" as pending Sara. If kept, add `round` to `requests` and `approvals` and count only current-round approvals. Remove `draft` either way.

### 6. Major: dead end when an approver submits a request
- **Lines:** 43, 209-218, 262
- **Problem:** PMs can submit (line 262) but the requester can never decide (216), and each project has one PM, so a PM's own request waits at `pm` forever. Same for the CFO's own request ≥ 10,000 and the CEO's own ≥ 50,000. Line 218 treats "waits" as a narrow delegation case; this one is routine.
- **Change:** Choose a v1 behaviour (remove PMs from `/requests/new`; or route the PM stage of a PM's own request to the CFO and record it; or block submission with a message), record it in Open Questions and the decision record, and add a rules test.

### 7. Nit: signatures in the Technical Plan disagree with the implementation plan
- **Lines:** 205, 209 vs 414
- **Change:** Describe behaviour only in 205-209; keep signatures in the implementation plan.

### 8. Nit: `status` and `current_stage` duplicate each other
- **Line:** 164
- **Change:** Drop `current_stage`, or reduce `status` to `pending | approved | rejected | cancelled` and keep `current_stage`.

### 9. Nit: the `counters` table is unnecessary
- **Lines:** 352, 399
- **Change:** `BEGIN IMMEDIATE` already serialises writers; derive the number with `MAX()+1` inside the transaction or from the row id.

### 10. Nit: enhancements beyond what the assessment needs
- **Lines:** 504, 509
- **Change:** Keep 48 px targets and RTL single column; move dark mode, two-column layout, live chain preview and image downscaling to Future Improvements.

### 11. Nit: escaping depends on remembering `h()`
- **Lines:** 242, 350, 499
- **Change:** Use an `html` tagged template that escapes every interpolated value by default, with explicit `raw()`.

### 12. Nit: Node version floor is wrong for `node:sqlite`
- **Lines:** 379, 554 vs 119, 593
- **Change:** On 22.5-22.12 `node:sqlite` needs `--experimental-sqlite`. Set `engines` to `>=22.13` (or `>=24`) and update the README.

### 13. Nit: the October delegation seed has nothing to show
- **Lines:** 372 vs 280, 596
- **Change:** Seed a delegation that covers the demo date, or none, and let the CUJ 4 walkthrough create it.

### 14. Nit: documentation overlap
- **Lines:** 556-574
- **Change:** Ship README + `design.md` (with the old-code review as a section) + generated `DATA_ANALYSIS.md`. Drop or merge `DECISIONS.md`.

### 15. Nit: small reuse from the old code
- **Lines:** 15, 292, 501-504
- **Change:** State that `style.css` (RTL, font stack) and the `node:sqlite` open code start as copies of the old files; they carry none of the security defects.
