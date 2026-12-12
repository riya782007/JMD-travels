# P0 record model

Migration 0002 supersedes the snapshot RPCs in 0001. Apply both in order. Active profiles bind staff and owner roles to Auth users. Import batches record the file hash, expected count, mapping, creator and committed offset. Import rows retain raw values, parsed fields, warnings, outcomes and linked contacts. Created includes contacts in duplicate review. Attachments are counted separately.

Contacts hold names, locations, notes, tags, interests and last-contact precision. The year and month columns keep partial dates separate from full dates. A travel interest alone never creates trip history. An invalid or missing phone without usable email, or scientific notation damage, sets needs_review. Archive requires a reason.

| Fact | Meaning |
| --- | --- |
| Format | Valid matches metadata. Possible only means plausible length. Invalid fails validation. Missing means blank. |
| Network | Not checked has no determination. Active, inactive, unreachable and unknown record independent results. |
| Identity | Unknown until a person confirms the customer with evidence. |
| Permission | Unknown by default. An explicit opt-in can grant permission. Opt-out suppresses it. A legacy opt-in requires owner review. |

Verification runs and results preserve check history. Each consent event describes one channel and one phone, or a null phone for email. STOP and no msgs add suppressions on each supplied phone and on email. The current_consent view prefers a recorded decision over pending evidence. Among decided events the newest wins, with opt-out winning a timestamp tie. Confirmation appends evidence. Migration keeps unscoped legacy events for audit, expands prior suppressions and only proposes a historical phone grant when the phone is unambiguous.

Duplicate keys are E.164, normalized email or normalized name and city. Up to five contacts generate pair reviews. Larger groups get one review item per key and cannot be bulk merged. A merge retains the oldest phone or email row per value. Redundant originals stay on the archived record. Evidence, results, trips and source rows follow the survivor. A new suppression is recorded if merging would lose an existing opt-out.

Saved segments store URL filters. Marketing exports require active lifecycle, reviewed permission and a valid phone without an inactive result, or a valid email for email export. Identity unknown warns. Each considered row receives one exclusion reason or is included once. A shared-number opt-out wins across the workspace. Internal files include channel decisions, identity, network and a conservative do_not_contact flag when any channel fails. Export logs keep the purpose, actor, columns and counts. Audit logs keep before and after snapshots.
