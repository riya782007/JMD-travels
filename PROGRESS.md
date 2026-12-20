# JMD Vacations workspace redesign

Contacts remains the sign-in destination. The [dashboard](docs/screens/dashboard.webp) uses the existing directory, duplicate queue and saved segment queries. Its shortcuts open the relevant filters or bring a selected pair to the top for a human decision. The upload flow retains the mapping, preview, repeat confirmation and commit steps. No migrations, new credentials or changes to authentication, server permissions, providers or RLS are required.

## Visual review

[Sign in](docs/screens/login.webp) · [Contacts](docs/screens/contacts.webp) · [Phone layout](docs/screens/mobile.webp) · [Mobile cards](docs/screens/cards.webp) · [Import preview](docs/screens/preview.webp) · [Profile](docs/screens/profile.webp) · [Duplicate review](docs/screens/review.webp)

## Local verification

- Frozen installation, lint, TypeScript and production build passed.
- 54 regular tests passed. The five opt-in database tests passed separately using isolated local PostgreSQL, Auth and PostgREST containers with a local gateway and both migrations. Both suites exercised 20,000 synthetic rows.
- Four Chromium workflows passed with synthetic fixtures. Checks cover owner and staff permissions, dashboard counts, duplicate selection, missing phones, empty search recovery, password visibility, imports, export and mobile controls. Axe scanned sign-in, dashboard, directory, profile, import preview, duplicate review and the mobile directory.
- All screenshots use synthetic records. No hosted database or external verification provider was used.

# P0 refinement verification

All evidence uses synthetic data. Tests named below run in the memory suite unless explicitly marked DB or Playwright. The PR workflow runs the default local Supabase stack in a fresh GitHub Actions Ubuntu runner. This avoids the cloud workspace's Docker storage limit.

| ID | Status | Test or evidence |
| --- | --- | --- |
| AC1 | Pass | AC1–AC6 read-only preview and Playwright owner mapping, plus workbook picker |
| AC2 | Pass | Owner summary and downloaded error CSV, findings 3–5 attachment assertion |
| AC3 | Pass | AC1–AC6 asserts four preserved raw spellings, one E.164, six pairs plus a family pair |
| AC4 | Pass | preserves and parses table tests for UK, US and UAE numbering plans |
| AC5 | Pass | bad and multi-value cells remain visible, AC1–AC6 review filter |
| AC6 | Pass | findings 3–5 shared-number decisions in memory and DB |
| AC7 | Pass | findings 3–5 survivor field, archived loser, verification lineage, audit and RLS matrix |
| AC8 | Pass | findings 3 and 9 reject blank manual evidence, both repository flows record network time |
| AC9 | Pass | findings 3–5 opt-out after opt-in, merged history and suppression |
| AC10 | Pass | findings 3 and 9 reconcile reasons, Playwright owner exports exactly one confirmed WhatsApp row |
| AC11 | Pass | Playwright saves and reopens 36 unknown-consent contacts, SQL and memory compute gaps from the same filters |
| AC12 | Pass | owner and staff browser flows, escape table tests, DB log access checks and internal review columns |
| AC13 | Pass | repeat-import checkbox, both repository flows retry the same batch and reject a fresh unconfirmed repeat |
| AC14 | Pass | RLS matrix tests direct deletes as anon, staff and owner on every table |
| AC15 | Pass | owner browser profile and repository flows retain Agent |
| AC16 | Pass | dates retain precision without imputation, downloaded ambiguous date |
| AC17 | Pass | offline providers, simulated provider mobile browser, audited DB result lineage and owner restriction |
| AC18 | Pass | runtime source guard and same-origin Playwright request observation |
| AC19 | Pass | lint, typecheck, production build, Vitest, Playwright and standard CLI database workflow |

| Refinement | Status | Evidence |
| --- | --- | --- |
| A | Pass | finding 1 scale and independent staff writes, version conflict, idempotent chunks, [query plan](docs/SCALE.md) |
| B | Pass | findings 2 and 7 URL, throttle, cookie and SSR tests, browser nonce check, [controls](docs/SECURITY.md) |
| C | Pass | findings 3, 4, 5, 9, 10 shared memory and DB flow, shared opt-out outside filter and merge preview |
| D | Pass | findings 6, 8, 9 and 10 placeholder, XLSX, CSV encoding, headers, attachment, pending review and lifecycle |
| E | Pass | Playwright desktop workflow and mobile check, axe on import preview, directory, profile and duplicate review |
| F | Pass | Standard DB job, RLS table matrix, both 20,000-row benchmarks and app quality gates |

## Reproduce on a clean checkout

Use Node 24, pnpm 11.25.0 and the lockfile. Follow the README and .github/workflows/ci.yml. Run the DB suite once on a fresh local project. Seeded tests append synthetic evidence and are not intended for a shared database. The separate DB cases are skipped by pnpm test.

The standard job uses Supabase CLI 3.6.0 with the default images observed on the runner.

| Service | Version |
| --- | --- |
| PostgreSQL | 17.12.0.006 |
| GoTrue | v2.199.0 |
| PostgREST | v16.7 |
| Kong | 2.8.1 |
| Storage | v1.106.5 |
| Studio | 2026.12.07-sha-9140cc7 |
| Postgres Meta | v1.1.1 |
| Edge Runtime | v1.81.0 |
| Realtime | v2.190.3 |
| Mailpit | v1.31.3 |
| Vector | 0.58.0-alpine |
| Logflare | 1.50.15 |

## Limits

- Local tests do not establish hosted performance or production readiness. No project was provisioned. The demo store and limiter are process-local. A shared limiter, reviewed retention rules, incident contact and real-data approval are still required.
- Imports commit one chunk at a time. A failed chunk can be retried in the open tab. Closing the tab discards the local file and cursor. Already committed rows remain visible.
- CSV and workbook parsing runs in the browser. Inspect suspicious numeric formats. No parser can restore digits previously lost by spreadsheet conversion.
- Large exports read successive filtered pages into server memory. They do not lock the directory during download. Recheck consent immediately before any future outreach.

## Owner console · dev/travel-intelligence

- Extended P0 with owner CRM, contact health, retention audiences, consent-aware campaign preparation, creative templates, a seven-stage pipeline, receipts and an executive dashboard. The isolated seed creates 34 synthetic people, 33 enquiries, 22 confirmed or completed bookings and 13 receipts.
- Added video projects, versioned renders, reference analysis, MP4 editing, private media and an optional approval-gated Omni worker. [Setup, assumptions, demo path and limits](docs/OWNER_CONSOLE.md).
- Passed frozen install, ESLint, TypeScript, Next production build, 58 unit tests, two offline worker tests and seven Chromium tests. The browser run covered import and duplicate review, campaign preparation, recording a sale, receipt and updated metrics, media download after reload, permission gate, re-edit, attachment and reopening the draft. A separate 8s export was H.264 at 720 × 1280.
- The six DB tests excluded from the default unit command passed on a separate disposable PostgreSQL, Auth and PostgREST stack with migrations 0001–0003. The P0 20,000-record directory benchmark reported a 403 ms filtered page p95. Owner-only journal RLS, immutable receipts and balance limits passed. Verified the synthetic seed on that stack.
- No hosted project changes, live provider tests, messages or paid calls. Hosted Storage transfers remain untested. Official artwork, Instagram review, current price and regional account access are outstanding.
