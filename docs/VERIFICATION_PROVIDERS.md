# Offline verification

Noop is the default. The button is disabled and the service returns without writing. Mock is limited to memory or tests. The last digit determines the simulated result. Digits 0–3 mean active, 4–5 unreachable, 6–7 inactive, 8 unknown and 9 not checked. A result never confirms a person or records consent.

Before adopting any adapter, obtain written India and per-operator coverage, price per lookup, retention and DPDP terms, a controlled accuracy pilot on authorised known-status numbers and written client approval. Confirm the intended meaning of “working” first.

After approval, implement VerificationProvider in src/server/verification, test partial failures and result matching, then explicitly register the adapter in registry.ts. Keep credentials only in server environment variables. Review the network policy and tests separately. Never put credentials in browser bundles. The owner service accepts at most 500 valid-format phones.
