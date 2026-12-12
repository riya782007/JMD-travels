# How the workspace records evidence

Active profiles link Auth users to owner or staff roles. Import batches hold a hash, mapping and counts. Import rows retain raw source columns, mapped values, issues and the resulting contact reference. A warning can coexist with a successfully created contact. Manual entry uses the same validators. Empty mapped rows produce errors. Files themselves are discarded.

Contacts hold names, cities, tags, interests, notes and last-contact precision. A day date uses last_contact_on. A partial date uses last_contact_year and optionally last_contact_month. Unknown dates stay empty. Travel history records trips and provenance separately. Email format is valid, invalid or missing. Syntax never verifies an address.

| Fact | Values and meaning |
| --- | --- |
| Phone format | valid matches metadata, possible_only has a plausible length, invalid fails parsing or length, missing is blank |
| Network | not_checked has no determination, active indicates reported service, inactive indicates reported disconnection, unreachable may be temporary, unknown is inconclusive |
| Identity | unknown until a person confirms the customer with evidence, then confirmed |
| Marketing consent | unknown without an explicit decision, opted_in grants that channel, opted_out withdraws it |

Contact phones preserve raw input and E.164 where possible. Verification runs group append-only results. Consent events retain source, evidence, actor and time. The current_consent view selects the latest event for each contact and channel. No row means unknown. The application uses contact-level channel consent, including when a contact has multiple phones. Review this scope before real use.

Eligibility requires active lifecycle and an opt-in for the selected channel. Email requires valid syntax. WhatsApp, SMS and calls require at least one valid phone without an inactive result. Unknown identity warns. The rule permits unchecked numbers. The rule never authorises sending in P0.

Duplicate candidates use ordered UUIDs and a reason. Open pairs can be kept separate, marked shared or merged by an owner. The losing record stays archived. Segments save filters and recalculate on opening. Export logs record selected columns, filter, audience, exclusions, actor and purpose. A contact can have multiple exclusion reasons. The append-only audit log stores before and after snapshots.
