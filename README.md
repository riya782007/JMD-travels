# JMD Travel Intelligence · Owner Console

Start with the [demo and Vercel preview guide](docs/OWNER_CONSOLE.md), [environment template](docs/owner-preview.env.example) and [synthetic import sample](public/jmd-sample.csv). Existing P0 installations need the additive **0003_owner_console.sql** migration. Add `JMD_WORKSPACE=synthetic` for the seeded local owner demo.

## P0 · Private contact workspace

**Synthetic data only. Every fixture number is synthetic and must never be contacted.** Do not import customer records. The default app prepares campaigns and renders media locally. Delivery and external generation are disabled.

### Quick start

Use Node 24 LTS and the pnpm version pinned in package.json. Run the commands from the repository root.

```sh
pnpm i --frozen-lockfile
cp .env.example .env.local
# Set different long random OWNER_PASSWORD and STAFF_PASSWORD values locally.
DATA_BACKEND=memory pnpm dev
```

Open http://localhost:3000 and sign in as owner@example.test or staff@example.test with the matching password. The demo runs in a single server process. Restarting clears contacts and sessions. The default number check is disabled. For simulated results only, restart with `DATA_BACKEND=memory VERIFICATION_PROVIDER=mock pnpm dev`.

### Local Supabase

Install Docker and Supabase CLI 3.6.0. The checked-in project configuration disables public registration. Start a fresh local stack with `supabase start`. Copy the local anon and service-role keys from `supabase status` into .env.local. Keep the URL at http://127.0.0.1:54321. Set DATA_BACKEND=supabase and VERIFICATION_PROVIDER=noop. Run `pnpm seed` and then `pnpm dev`. The seed creates or updates only the two example accounts. The service-role key is only used by the seed script. Supabase SSR renews access tokens. Production configuration requires an HTTPS origin. Stop the stack with `supabase stop`.

### Checks

```sh
pnpm lint
pnpm typecheck
pnpm test
node --test worker/omni.test.mjs
pnpm build
pnpm exec playwright install chromium
pnpm test:e2e
# Only on an isolated, seeded local database. Tests append synthetic records.
SUPABASE_TEST=1 pnpm test:db
```

Set CHROMIUM_PATH to use an installed Chromium. Browser tests start three local servers on ports 3280–3282. The database suite is skipped in the default test run. See [progress](PROGRESS.md) for the verification environment and limitations.

### Five-minute demo

1. **Minute 1** — Sign in as owner. Import tests/fixtures/legacy_contacts_synthetic.csv. Map Advisor to Notes and leave Agent as a source field. Alternatively choose the synthetic XLSX and select its first sheet. Regenerate it with `pnpm exec tsx scripts/fixture.ts`.
2. **Minute 2** — Preview the ambiguous dates and multiple numbers. Commit 40 rows, download issues and open Test Aarav One. Compare the raw and normalised number. Open Test Traveller 9 and confirm the pending WhatsApp event with a synthetic evidence note.
3. **Minute 3** — Open Duplicate review. Mark the two Test Family entries as sharing a number. Compare a different pair field by field before any merge.
4. **Minute 4** — Filter WhatsApp consent to unknown. Save and reopen the segment. Reset the filters to see all contacts. The unknown-consent gap counts contacts missing a decision on at least one channel.
5. **Minute 5** — Review WhatsApp exclusions. Enter a synthetic review purpose and export the one eligible row after the single confirmation. Import e164 as text. Sign out and show the disabled staff export.

See [data model](docs/DATA_MODEL.md), [security](docs/SECURITY.md) and [provider policy](docs/VERIFICATION_PROVIDERS.md).
