# Synthetic-only security boundary

Run locally on a trusted machine. Keep credentials in ignored .env.local and rotate any exposed key. Use different random passwords. Public signup is off. Authenticated sessions use HTTP-only SameSite Strict cookies. The local service-role credential belongs to the seed script alone. Only the anon key plus the signed-in user's token reaches the application database client.

All tables enforce RLS. Active staff read and edit workspace data. Profile writes are reserved for administration. Only owners read audit and export logs, merge or initiate checks and exports. Security-definer triggers append before and after values. Consent rows cannot be edited directly. An owner merge can move their contact reference. API roles have no delete rights. Archive requires a reason.

Owners state a purpose. Eligible-only is the default. Internal review exports can include excluded contacts. Never use review files for outreach. Import e164 as text. Treat downloads as sensitive. Staff can read individual records and could copy them manually. Application export controls cannot prevent that.

Only local synthetic use is approved. Before any pilot, use isolated local, staging and production projects and scoped secret stores. Require HTTPS, secure cookies, hardened CSP, encrypted storage, a tested backup restore, access review and client sign-off. Keep production data out of other environments. No uploaded files persist. Future storage would require private buckets and short-lived signed URLs.

## Pending client and counsel decisions

- Retention periods for contacts, imports, evidence, logs, exports and backups remain open.
- DPDP requests need a named intake owner, identity checks, a documented erasure and backup process, and a response within 90 days. Archiving alone does not erase data.
- Incident contact and escalation route remain open. Isolate access, preserve evidence, rotate credentials and involve the responsible owner and counsel.
