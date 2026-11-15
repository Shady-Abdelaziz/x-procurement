# Stage 9 — Implementation Readiness: `docs/designs/procurement-system.md` (DetailedRange, lines 342-601)

Reviewers (fresh contexts): `egm-implementation-readiness`, `egm-codebase-details` (standard: `implementation-readiness-standard.md`), `egm-style`.
Both technical reviewers could not open the `.xlsx` (binary); Excel-based counts are unverified by them. The Elephant had already parsed it (306 rows, 19 supplier spellings, 16 canonical suppliers).

| Reviewer | Blocker | Major | Nit |
|---|---|---|---|
| Implementation readiness | 3 | 11 | 8 |
| Codebase details | 0 | 18 | 9 |
| Style | 0 | 11 | 13 |

**Precondition raised by all three:** lines 342-601 still describe features that Stage 8 removed (import, counter offset, October seed, resubmit, flag resolution, supplier price, `vat_included`, `current_stage`, `DECISIONS.md`). The plan must be regenerated from the Stage 8 resolution.

## Blockers (implementation readiness)
- **IR-B1. Schema not writable from the plan** (399, 157-171): keys, types, NOT NULL, FKs, UNIQUE, all status values, flag types, `related_request_ids` format, counter key, missing columns. → Full DDL in the plan.
- **IR-B2. Split/duplicate rules underspecified, and under escalation they change who approves** (424, 544, 231-233): a 5,000 + unrelated 60,000 pair would escalate a small purchase to the CEO; window boundaries and 1% basis unstated. → Pieces count only if each alone is below the combined level; Riyadh calendar days, inclusive; integer 1% test; boundary tests.
- **IR-B3. Analysis definitions missing** (449, 454, 459, 524, 595): Excel column map, chat line format (LRM, DD/MM/YYYY, Riyadh time), approval phrases, unsaved-number rule (+966 59 157 204 says it is Khalid's second number and sends ~17 approval-like messages), definition of "trace", canonical supplier list. → Define each; script lists anything it cannot parse.

## Majors (merged across reviewers)
1. **Node floor** `>=22.5` is wrong; `node:sqlite` needs a flag before 22.13. → `>=22.13`, verified on 24. (IR-M1, CD-M1, St-M4)
2. **Dependency versions and Express behaviour** not pinned; `approve|reject|...` is not a valid route; no cookie parser. → Pin versions, one route per action, parse cookies by hand, cookie `sid` without Max-Age. (IR-M2, CD-M2, CD-M3)
3. **Two PM sources; two `canDecide` signatures.** → `projects.pm_user_id` only; one signature. (IR-M3, St-M2)
4. **`decide` transitions and concurrency.** → Transition table; run inside `tx()` and re-read status. (IR-M4)
5. **Transactions are sync-only; file write inside "one transaction".** → `tx` refuses Promises; write file first, delete on failure; `busy_timeout`. (IR-M5, CD-M4, St-M7)
6. **`access_denied` audit lost on rollback.** → Write it after the transaction. (CD-M5)
7. **Inbox undefined.** → Pending requests where `canDecide` allows. (IR-M6)
8. **Dashboard/CSV undefined; CSV formula injection and Arabic BOM.** (IR-M7, CD-M17)
9. **Origin check undefined** (source of origin, missing headers). → `APP_ORIGIN`; reject when both Origin and Referer are missing; reuse old `server.js:72-81` with that fix. (IR-M8, CD-M9, St-M5)
10. **Supplier account provisioning and disabling.** → Random password shown once; deactivate route; `active=0` rejected. (IR-M9)
11. **Error strategy.** → `HttpError(status, messageAr)`; 4xx shows message; internal user without access gets 404. (IR-M10)
12. **Tests too vague and incomplete.** → `requests.test.js`, money input→output pairs, trigger tests, Riyadh boundary test, seed as a function, test helper with temp DB and `redirect: 'manual'`. (IR-M11, CD-M10, St-M10)
13. **CSP vs `app.js`.** → No inline script/style/handlers; thresholds via `data-*`. (CD-M6)
14. **`capture` blocks PDF uploads on phones.** → Drop `capture`. (CD-M7)
15. **File type from the client.** → Magic-byte check; memory storage with limits; MulterError → 400; `res.attachment()`. (CD-M8)
16. **`Intl.DateTimeFormat` without locale.** → `'en-CA'`; test 2026-10-31T21:30Z → 2026-11-01. (CD-M11)
17. **scrypt parameters, length check, dummy hash for unknown users.** (CD-M12)
18. **Request number counter per year.** (CD-M13, St-M3)
19. **Excel cell types and time zone.** (CD-M14)
20. **Generated report overwrites hand-written summary.** → Separate files. (CD-M16, St-M8)
21. **Config loading for every entry point; paths relative to package root.** (CD-M18)
22. **Wording:** folder scope (St-M1), dates UTC vs calendar (St-M6), expected values without source (St-M9), open-ended lists (St-M11).

## Nits (selected)
`node --test "test/*.test.js"`; schema with `IF NOT EXISTS` and explicit trigger text; `.env` in `.gitignore`; mention SQLite ExperimentalWarning in README; bind `127.0.0.1` by default; `visibleTo` returns `{where, params}`; full request numbers (`PR-2026-0057`); alias normalisation; missing audit actions; no `*Drafted with EGM*` footer.

## Safe reuse identified in the old code
`server.js` env loading, host allowlist and origin check (fix missing-Origin); `db.js` path resolution; `seed.js` `require.main` pattern; approval-timeline join; RTL shell; Arabic status labels; style variables. Do not reuse `utils/hash.js`, `middleware/auth.js`, `routes/attachments.js`, `routes/delegations.js`, `nextStatus`, `nextRequestNo`.
