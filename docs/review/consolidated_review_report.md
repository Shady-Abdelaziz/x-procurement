# Consolidated Review Report — `docs/designs/procurement-system.md`

Mode: uninterrupted, all five stages. Reviewers ran in fresh contexts.
Stage reports: [zoom_out_report.md](zoom_out_report.md) · [comprehension_report.md](comprehension_report.md) · [critic_report.md](critic_report.md) · [intermediate_zoom_out_report.md](intermediate_zoom_out_report.md) · [implementation_readiness_report.md](implementation_readiness_report.md)

**Overall verdict: Revise, then build.** The problem framing, evidence, and core architecture (server-enforced matrix, rebuild, rules as pure functions) held up across all stages. The draft was too large for an interview piece, left three policy gaps open, and its implementation plan was not specific enough to build without decisions. Stage 8's resolution shrinks the design and closes the gaps; Stage 9 supplies the missing implementation detail.

## Action items by priority

### 🔴 Blocker
| # | Action | Source |
|---|---|---|
| B1 | PM's own request has no approver. Rule: a PM's own request skips the `pm` stage and starts at the CFO. Do not let the CFO "stand in" for the PM stage (conflicts with the two-stage rule). PMs cannot be delegates. | D-B1, Z5-6, C3, Z8-F3 |
| B2 | Split detection must compare pieces against the combined level, ignoring pieces that already needed a higher level; window in Riyadh calendar days, inclusive; boundary tests. | IR-B2, D-M2 |
| B3 | Write the full schema DDL in the plan. | IR-B1, S-M2 |
| B4 | Define analysis inputs: Excel columns, chat line format, approval phrases, unsaved-number rule, "trace". | IR-B3, C7, St-M1 |

### 🟡 Major
| # | Action | Source |
|---|---|---|
| M1 | Cut the history import; `analyze.js` is the only historical pipeline; seed demo requests relative to today. | Z5-3, Z8-F1 |
| M2 | Submitted requests are immutable; "return" is terminal and resubmit creates a new request linked by `replaces_request_id`. No `round`, no `draft`, no `current_stage`. | Z5-5, C6, D-M4, Z8-F2 |
| M3 | Escalate flagged splits: required level = max(own, combined); stored at submission; drop flag resolution. Rewrite Alternative E. | D-M1, Z8-F5 |
| M4 | Amount = total payable including VAT; drop `vat_included`. Open Question for Sara. | D-M3, Z8-F6 |
| M5 | Approvals table append-only (triggers), audit written in the same transaction; `access_denied` after rollback. | Z5-4, D-N10, CD-M5 |
| M6 | Default-deny middleware for suppliers; supplier downloads only own uploads; magic-byte file check; no `capture`. | D-M6, Z8-F4, CD-M7, CD-M8 |
| M7 | Supplier portal: Core = role + boundary + tests; Stretch = invite + quote file only. Random password shown once; deactivate. | Z5-2, D-M7, IR-M9 |
| M8 | Delegation: end early; creator ≠ delegate; decision-date rule; to-user cannot be PM/CEO/employee/supplier. | D-M5, Z8-F7 |
| M9 | Add Context block (assessment, Sara, six FIN-POL-007 rules, input files) and a capped Risks table. | C1, C2, S-M1, S-M3, Z8-F8, Z8-F9 |
| M10 | Supplier pick list; procurement adds supplier companies. | D-M8, Z8-F10 |
| M11 | Node `>=22.13`; pinned deps; hand-parsed cookie; one route per action; `APP_ORIGIN` origin check rejecting missing headers; `createApp({...})` with `require.main` guard; seed as a function; sync-only `tx` with file written first. | CD-M1..M4, M9, M10, M18, IR-M2, IR-M5, IR-M8 |
| M12 | Inbox = pending where `canDecide` allows; dashboard by month with safe CSV (BOM, formula prefix). | IR-M6, IR-M7, CD-M17 |
| M13 | `HttpError` with Arabic message for 4xx; 404 for no access. | IR-M10 |
| M14 | Concrete tests: money pairs, rule boundaries, PM-own, delegation dates, Riyadh boundary, flags boundaries, triggers, access over HTTP. | IR-M11, CD-M10, St-M10 |
| M15 | Generated analysis file separate from any hand-written summary. | CD-M16, St-M8 |
| M16 | Soften claims: first-pass data, intent wording ("related requests submitted separately", "likely duplicates"), PostgreSQL "with changes". | St-M1, St-M2, St-M7, D-N6 |

### 🟢 Nit
Glossing Arabic terms, consistent naming (matrix/policy; return), CUJ label formats, halalas unit, roles introduced once, Future Improvements as H2, diagram alignment, drop "Rejected by author:" prefix, drop EGM footer, `node --test "test/*.test.js"`, `.env` ignored, bind 127.0.0.1, full request numbers.

### Contested
- **St-M6** (rule 4 does not require telling the team): contested. FIN-POL-007 rule 4 reads "ويُبلَّغ الفريق بالتفويض ومدته" (the team is informed of the delegation and its duration). The reviewer did not have the PDF.

## Traceability matrix (raw finding → action)

| Stage | Findings | Mapped to |
|---|---|---|
| 5 Zoom Out | #1 scope cut line, #2 portal, #3 import, #4 approvals protection, #5 return, #6 PM dead end, #7-#15 nits | Build order Core/Stretch, M7, M1, M5, M2, B1, nits |
| 6 Comprehension | C1-C2 context, C3 dead end, C4 supplier quote, C5 flag type/resolver, C6 current approval, C7 45-count, C8-C19 nits | M9, B1, M7, M3, M2, M16/B4, nits |
| 7 Critic | D-B1, D-M1..M10, S-M1..M4, St-M1..M10, nits | B1, M3, B2, M4, M2, M8, M6, M7, M10, M9, M1, M12, M16 |
| 8 Zoom Out | F1-F10 resolution | M1-M10 |
| 9 Readiness | IR-B1..B3, IR-M1..M11, CD-M1..M18, St-M1..M11 | B2-B4, M11-M15 |

## Resolution applied
The author asked to proceed without further checkpoints: apply the fixes, then implement. The design document is revised per this report, and the implementation follows the revised plan.
