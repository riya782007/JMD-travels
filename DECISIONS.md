# P0 refinement decisions

1. Keep Next.js, strict TypeScript, Tailwind, full phone metadata and server-side mutation handlers. Supabase SSR refreshes the user token. Memory is a single-process synthetic demo.
2. Use SQL count and filter queries with 50-row directory pages, 10 review items and 50 audit entries. Use targeted profile reads and transactional commands with row timestamps. Migration 0002 removes the broad workspace and generic write RPCs. The original migration remains to support upgrades.
3. Parse CSV or ExcelJS workbooks in-browser to avoid re-uploading files. Validate mapped cells on the server. Commit sequential chunks of at most 500 rows per batch. An interrupted import can be retried in the same tab. Completed chunks are visible. A new upload is a separate batch and warns on repeated hashes.
4. Attach only on a single unambiguous active name and number or email match. Preserve lineage and new addresses. Never auto-merge. Consolidate large repeated keys into one group. The left record survives an owner merge.
5. Consent follows each phone. Email remains contact-scoped. Imported grants require owner evidence. A shared opt-out vetoes that number for the channel across filter boundaries. For internal review the first row in directory order represents a repeated number and shared_contacts indicates multiplicity.
6. Owner-only exports default to WhatsApp eligibility. Select all results only for internal review. The check provider defaults to noop. Mock is restricted to memory or tests. No outbound contact service is configured.
