# P0 acceptance report

Synthetic local checks only. The browser tests run against memory. The database suite uses the real Supabase client, Auth, PostgREST and PostgreSQL with local roles and JWTs.

| ID | Result | Evidence |
| --- | --- | --- |
| AC1 | Pass | Browser maps Advisor to Notes and previews 40 rows. Preview leaves the repository unchanged. |
| AC2 | Pass | Summary counts and downloaded issue CSV include the ambiguous date. |
| AC3 | Pass | Four raw spellings resolve to one E.164 with six distinct pairs. |
| AC4 | Pass | UK, US and UAE examples retain their country codes. |
| AC5 | Pass | Missing and invalid examples remain in the 40 imported contacts. |
| AC6 | Pass | Two family contacts retain their shared phone. |
| AC7 | Pass | Both repositories preserve chosen fields and evidence, archive the loser and record the change. Staff merge is denied. |
| AC8 | Pass | Independent initial states and manual evidence and timestamp checks pass. |
| AC9 | Pass | The later opt-out excludes the record and both events remain. |
| AC10 | Pass | Unknown consent is counted among exclusions. Only three expected WhatsApp rows download. |
| AC11 | Pass | The unknown WhatsApp segment reopens with 36 rows. Repository tests compare gap counts. |
| AC12 | Pass | Purpose, role, formula escaping, phone columns and export logging are checked. |
| AC13 | Pass | Repeated file shows confirmation and the service rejects unconfirmed repeats. |
| AC14 | Pass | Direct owner and staff deletes fail. Memory rejects removal. |
| AC15 | Pass | Agent is visible on the profile. |
| AC16 | Pass | Ambiguous and invalid dates warn. Partial dates keep year or month precision. |
| AC17 | Pass | Noop disables checks. Mock produces recorded, audited results with a visible SIMULATED badge on mobile. |
| AC18 | Pass | Source guard checks runtime network calls and service key references. Browser records only local requests. |
| AC19 | Pass | Lint, typecheck, build, 46 unit and memory tests, 2 database tests and 3 browser tests passed locally. |

## Limits and follow-up

- CSV only. The SheetJS CDN returned 403. See docs/XLSX_TO_CSV.md. Recheck official distribution access before adding native workbooks.
- The default Supabase CLI stack could not start. The registry denied a pull and the full PostgreSQL image exceeded the Docker filesystem. Tests ran with local Supabase Auth v2.199.0, PostgREST v16.7, PostgreSQL 17 Alpine and a loopback gateway. Repeat against a clean standard CLI stack before a pilot.
- Single-process demo storage is volatile. No full-volume load test has run. Snapshot reads and audit history need profiling. Duplicate generation stops above 100,000 pairs to bound pathological inputs.
- Confirm actual columns, language, volumes, consent conventions, evidence, export ownership and verification definition before any real-data work. Complete the security checklist separately.
