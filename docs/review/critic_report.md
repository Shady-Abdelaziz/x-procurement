# Stage 7 — Critic Review: `docs/designs/procurement-system.md` (FeatureRange, lines 1-341)

Reviewers (fresh contexts, run in parallel): `egm-design` and `egm-structural` (standard: `feature-spec-standard.md`), `egm-style`.
GoldfishContext: `جدول_الصلاحيات.pdf`, `discussion_summary.md`, `النظام_السابق/procurement-system/` (style reviewer: summary only).

| Reviewer | Blocker | Major | Nit |
|---|---|---|---|
| Design | 1 | 10 | 10 |
| Structural | 0 | 4 | 8 |
| Style | 0 | 10 | 27 |

The design reviewer checked the document's claims about the old code against the files and found them accurate (MD5 claim not checked).

---

## Design reviewer

### Blocker
**D-B1. Some requests can never be approved (43, 211-218, 262).** PMs can submit; only the project's PM approves `pm`; requesters are excluded. A PM's own request stays in `pending_pm` forever. Same for any request whose only eligible approver is its requester. FIN-POL-007 rule 2 forbids self-approval but names no substitute. **Change:** fallback rule (stage goes one level up: PM→CFO, CFO→CEO; if none, blocked with a visible reason), an Open Question for Sara, and a visible "no eligible approver" status. Or remove PMs from `/requests/new` and say how PMs buy.

### Major
- **D-M1. Suspected split is decided below the authority it needs (45, 89, 232-234, 312-316).** The PM can approve a flagged split whose combined total needs the CFO. Alternative E omits the middle option: escalate a flagged request to the level its combined total needs. Adopt it or reject it with a reason; at minimum, the flag resolver must be at the combined level.
- **D-M2. Split rule baseline flaw and unmeasured tuning (231-235, 315).** Compare the combined level with the highest level in the group, not the new request alone. Run `flags.js` over the 306 rows and state flag counts and recall on known cases before fixing constants. The duplicate rule requires the same supplier; confirm the six pairs share one. Define behaviour when split and duplicate both fire.
- **D-M3. VAT rule allows a 15% way around limits (67, 176).** Requester chooses whether the amount includes VAT. Until Sara answers, apply thresholds to the VAT-inclusive amount; show dashboard totals on one stated basis.
- **D-M4. "Current approval" not defined (164-165, 197-205).** Add `round` to `requests` and `approvals`; drop `current_stage`; edits only while `returned`; resubmit reruns flag detection.
- **D-M5. Delegation lifecycle gaps (166, 222-225).** Add "end now"; require `starts_on >= today`; admin cannot delegate to themselves and admin-created delegations are shown to the CFO; state how waiting requests move between Fahd and Saad by decision date.
- **D-M6. File check leaks internal quotations to invited suppliers (243 vs 249-251).** Per-attachment check: suppliers download only their own `supplier_quote`. Default-deny role-to-route mapping (supplier reaches only `/supplier*`, `/logout`). `Content-Disposition: attachment`, `nosniff`, check file signatures.
- **D-M7. Supplier quoting's place in the lifecycle undefined (40, 105-107, 182-183, 250-251).** State one rule (quote is information only; changing supplier/price returns the request). Define or remove `draft`. Consider limiting v1 portal to "invited supplier uploads a quote file".
- **D-M8. Supplier selection on the form (76, 163, 168, 231, 252).** Free text defeats detection. Use a pick list over `suppliers` with an "other supplier" path that procurement canonicalises before PM approval.
- **D-M9. Risks & Mitigations section missing.** Backups of `app.db` and `uploads/` (rule 6); hosting and mandatory HTTPS for suppliers; account setup and password reset; per-username lockout lets anyone lock out the CFO (use username+IP or increasing delay); no PM cover during leave; rollout not enforced.
- **D-M10. Imported history undefined (49, 167, 273-280, 330).** Add `missing_approval` flag type; `source = excel` requests are read-only, keep Excel status, excluded from `canDecide` and inboxes; define cutover for rows pending in Excel; idempotent import keyed on the PR number.

### Nit
- D-N1 Three request-number formats; generate inside the insert transaction; make submit idempotent against double taps.
- D-N2 Delivery site, required date, supplier price, CSV export referenced but not modelled.
- D-N3 PM-to-project stored twice; use `projects.pm_user_id` only.
- D-N4 "Same person cannot approve two stages" is not in FIN-POL-007; record as a design decision for Sara.
- D-N5 Saad approving and matching invoices is raised but not addressed; state it is outside the system and reported to Sara.
- D-N6 "Moves to PostgreSQL without change" is unsupported (sync driver, triggers, date functions).
- D-N7 The form must parse Arabic-Indic digits via `lib/money.js`.
- D-N8 Reem cannot enter on someone's behalf; state it or add `entered_by`.
- D-N9 Mark required vs optional goals.
- D-N10 Write each audit entry in the same transaction as its state change.

---

## Structural reviewer

### Major
- **S-M1. No Risks & Mitigations section** (risks scattered at 34, 177, 218, 240, 326-331). Add a table Risk | Impact | Mitigation | Residual limit between Alternatives and NFRs: stalled request, editable DB file, no backups, HTTPS/hosting, adoption, import mapping errors.
- **S-M2. Data Model table contradicts the prose** (159-171 vs 107, 183, 199-205, 214, 250-251, 278-280, 328). Missing: `required_date`, `delivery_site`, supplier `price_halalas`, `approvals.round`, `excel_approver_text`, `missing_approval`; list `status` values; resolve `current_stage`; define or drop `draft`; no phone column though line 328 mentions phones.
- **S-M3. People and files never introduced** (11, 55, 58, 65-68, 119, 225, 273, 284, 297-298, 303, 315). Add "Context and Sources": assessment for Sara (Operations Manager), link and one-line summary of each FIN-POL-007 rule, input files with relative links, a People table.
- **S-M4. Rollback relies on an unspecified CSV export** (331 vs 265, 47).

### Nit
- S-N5 Future Improvements nested under NFRs; make it an H2.
- S-N6 Horizontal rule at line 324 splits the spec in the wrong place.
- S-N7 Open Questions mixes notes and decisions; use Question / Current assumption / Who decides / Affects.
- S-N8 The Problem uses bold lead-ins instead of H3s.
- S-N9 Link CUJs to goals; split CUJ 5 into 5a/5b; add a "return for changes" CUJ; Goal 12 is a deliverable.
- S-N10 Drop "Rejected by author:"; "Chosen by the author" conflicts with the summary; soften "without change".
- S-N11 Components diagram border misaligned; one arrow from all routes to `lib/`.
- S-N12 `on_behalf_of` vs `on_behalf_of_id`; PM link stored twice; `projects` Purpose cell; line 15 repeats Alternative A.

---

## Style reviewer

### Major
- **St-M1. First-pass data stated as complete (28, 235).** Mark the analysis as first pass; "45 not found in a first-pass match"; line 235's "within 5 days" is unsupported.
- **St-M2. Problem list asserts intent the design says it will not judge (23-27).** "Related requests are submitted separately, each under a limit"; "Likely duplicates are approved".
- **St-M3. "approve request for his own request" uses "request" in two senses (100-101).**
- **St-M4. Flag types inconsistent (167, 280, 113).**
- **St-M5. Two request-number formats (164, 105, 24).**
- **St-M6. Rule 4 does not require telling the team (225).** The PDF wording says the team is informed; reviewer had only the summary. *(Elephant note: FIN-POL-007 rule 4 does say "ويُبلَّغ الفريق بالتفويض ومدته" — the team is informed of the delegation and its duration. This finding is contested.)*
- **St-M7. PostgreSQL "without change" and "room to spare" unsupported (298).**
- **St-M8. Rollback depends on unspecified CSV export (331).**
- **St-M9. People and context not introduced (58, 65, 119, 297-298, 303, 315).**
- **St-M10. "The request waits" says not until when (218);** the two-stage rule is missing from the table; "In this data, that would apply" implies it happened.

### Nit (27)
Defensive caveat at 177; process note at 176; vague wording at 15, 291, 292, 296, 302-304; repeated "Rejected by author:"; one concept with several names (matrix/policy/FIN-POL-007; return/send back); status label formats in CUJs; "shows nothing" (107); "recent requests" undefined (45); `lib/` described as pure though `audit.js` writes; `(draft)` undefined; "current approval" undefined (205); required date and price not in schema; notification channels differ (60 vs 335); "cannot be trusted" too absolute (30); repetition at 234; fragment at 229; "large tap targets" and "light pages" vague; Goals formatting; awkward phrasing at 23 and 66; phone numbers claim without a column (328); halalas unit undefined (164).
