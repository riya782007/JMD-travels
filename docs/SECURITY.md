# P0 security boundary

Use synthetic fixtures only. Never call a fixture number or send to an address. There is no live verification adapter. The runtime guard in tests/domain.test.ts checks for outbound clients and service keys, and Playwright observes the browser workflow.

## Sessions and network

- Sign-up is disabled locally. The seed script requires the local URL. The web server uses the anon key and the user's session. The service-role credential belongs only to the seed process. Store keys in ignored .env.local, scope by environment and rotate if disclosed.
- In Supabase mode Zod validates the configured origin on startup. Production requires HTTPS. In development and tests HTTP is limited to localhost or 127.0.0.1. The proxy uses that origin for connect-src and generates a new nonce for Next scripts on every request. Script inline exceptions are disabled. Styles still allow inline declarations. The app denies framing, camera, microphone and geolocation.
- Cookies use HttpOnly, SameSite Strict, path /, an explicit lifetime and Secure off loopback. The proxy calls Supabase SSR getUser before rendering, copying rotated session cookies to the current request and browser response. Login and logout also use the SSR cookie adapter. Memory sessions expire after seven days or process restart.
- POST requests must present an HTTP(S) Origin matching Host. Combined with Strict cookies this is the CSRF control. Enforce HTTPS and validate Host at the trusted ingress. The in-process throttle reserves an attempt before checking credentials and retains up to five failures per normalized email and per IP for 15 minutes. Sign-in errors are generic. The ingress must overwrite X-Real-IP and X-Forwarded-For. Use a shared, bounded limiter before multiple replicas or any production use.

## Database

All tables have RLS. API roles have no direct write grants. Active staff may read workspace data. Only owners see audit and export logs. Authenticated users call scoped security-definer functions with fixed search paths, explicit active-role checks and server-derived actor IDs. Profile administration is separate. A contact, candidate or segment edit checks the displayed timestamp. Merge checks both contacts too. Imports serialize only the batch and matched contacts. Audit triggers record before and after values. A merge may move event and verification references while preserving evidence. There is no delete path.

The browser reads one synthetic workbook or CSV locally, hashes its bytes, and sends field data to the server for validation. File size checks and hash calculation happen on the client. They are usability checks, not proof of file provenance. The server caps chunk counts, row counts and request sizes. A compressed workbook can expand in browser memory. Never accept untrusted uploads without additional expansion limits. Raw source fields are retained in the database.

Owners state an export purpose. Marketing eligibility is per number and channel. Unknown permission and pending imports are excluded. A shared-number opt-out blocks that channel even outside the filter. Internal review can include suppressed numbers. Never use that file for outreach. Import E.164 as text. CSV cells with formula prefixes are escaped. Staff can see records and download correction reports. Application controls cannot prevent manual copying.

## Before a real-data pilot

Require written approval and isolated local, staging and production projects with HTTPS, scoped secrets, encryption, backup restore tests and a named incident lead. No production data in lower environments. Confirm retention periods for raw imports, contacts, audit history, exports and backups. Agree a DPDP procedure with counsel for intake, identity checks, erasure, backup handling and a response within 90 days. Archiving does not erase data. The incident route is pending client approval. Isolate access, preserve evidence and rotate affected credentials on suspected disclosure.
