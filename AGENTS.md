# P0 repository rules

- Only synthetic data. Never contact a fixture number. Keep secrets, real files, scans, screenshots of customer data and logs out of Git.
- Work on a development branch from latest main. P0 uses dev/p0-contact-hygiene. Use logical commits and a draft PR to main. Never force-push, merge, deploy or provision paid services.
- Runtime connections are limited to this app and local Supabase. No real providers, messaging, scraping, OCR or AI.
- Preserve raw data, append evidence, archive with a reason and require an explicit human duplicate decision. Keep owner checks on the server and in RLS.
- Run pnpm lint, pnpm typecheck and pnpm test before finishing. Build before Playwright. Run isolated local database tests when available. Update PROGRESS.md and report skipped checks honestly.
