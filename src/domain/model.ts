export const channels = ["whatsapp", "sms", "email", "call"] as const;
export const networks = [
  "not_checked",
  "active",
  "inactive",
  "unreachable",
  "unknown",
] as const;
export const permissions = ["unknown", "opted_in", "opted_out"] as const;
export type Channel = (typeof channels)[number];
export type Network = (typeof networks)[number];
export type Actor = { id: string; role: "owner" | "staff" };
export type Row = { updated_at?: string; id: string; created_at: string };
export type Details = {
  display_name: string;
  city: string;
  notes: string;
  tags: string[];
  travel_interests: string[];
  last_contact_on: string | null;
  last_contact_year: number | null;
  last_contact_month: number | null;
  last_contact_precision: string;
};
export type Contact = Row &
  Details & {
    lifecycle: "active" | "archived" | "needs_review";
    archived_reason: string | null;
    created_by: string;
    source_batch_id: string;
  };
export type Phone = Row & {
  contact_id: string;
  raw_input: string;
  e164: string | null;
  country_iso2: string | null;
  line_type: string | null;
  format_status: string;
  network_status: Network;
  network_checked_at?: string | null;
  network_source?: string | null;
  network_provider?: string | null;
  network_evidence?: string;
  identity_status: string;
  identity_evidence?: string;
  identity_confirmed_by?: string;
  identity_confirmed_at?: string;
  is_primary: boolean;
  is_shared: boolean;
  placeholder?: boolean;
  shared_contacts?: number;
  blocked?: Channel[];
};
export type Email = Row & {
  contact_id: string;
  raw_input: string;
  normalized: string | null;
  format_status: string;
};
export type Consent = Row & {
  phone_id: string | null;
  needs_review: boolean;
  contact_id: string;
  channel: Channel;
  status: (typeof permissions)[number];
  source: string;
  evidence: string;
  recorded_by: string;
  recorded_at: string;
};
export type Candidate = Row & {
  members?: string[];
  match_key?: string;
  contact_a: string;
  contact_b: string;
  reason: string;
  status: string;
  decided_by?: string;
  decided_at?: string;
  decision_note?: string;
};
export type Profile = Contact & {
  phones: Phone[];
  emails: Email[];
  events: Consent[];
  open: boolean;
};
export type Fields = Record<string, string>;
export type Issue = { column: string; raw: string; issue: string };
export type Audit = {
  entity: string;
  entity_id: string;
  actor: string;
  action: string;
  at: string;
  before: unknown;
  after: unknown;
};
export type State = {
  contacts: Contact[];
  contact_phones: Phone[];
  contact_emails: Email[];
  consent_events: Consent[];
  duplicate_candidates: Candidate[];
  travel_history: (Row & {
    contact_id: string;
    destination: string;
    travel_year?: number;
    travel_month?: number;
    party_size?: number;
    notes?: string;
    provenance: string;
  })[];
  import_batches: (Row & {
    source_type: string;
    original_filename: string;
    file_sha256: string;
    default_country: string;
    column_mapping: Fields;
    status: string;
    row_count: number;
    valid_count: number;
    warning_count: number;
    error_count: number;
    created_by: string;
  })[];
  import_rows: (Row & {
    batch_id: string;
    row_number: number;
    raw: Fields;
    parsed: Fields;
    issues: Issue[];
    outcome: string;
    contact_id: string | null;
  })[];
  segments: (Row & {
    name: string;
    filter: Fields;
    archived: boolean;
    created_by: string;
  })[];
  export_logs: (Row & {
    filter: Fields;
    segment_id: string | null;
    channel: string | null;
    row_count: number;
    excluded_counts: Record<string, number>;
    columns: string[];
    purpose: string;
    exported_by: string;
    exported_at: string;
  })[];
  verification_runs: (Row & {
    provider: string;
    requested_by: string;
    phone_count: number;
    status: string;
    started_at: string;
    finished_at: string;
  })[];
  verification_results: (Row & {
    provider: string;
    run_id: string;
    phone_id: string;
    status: Network;
    evidence: string;
    checked_at: string;
  })[];
};
export const empty = (): State => ({
  import_batches: [],
  contacts: [],
  contact_phones: [],
  contact_emails: [],
  consent_events: [],
  travel_history: [],
  import_rows: [],
  duplicate_candidates: [],
  segments: [],
  verification_runs: [],
  verification_results: [],
  export_logs: [],
});
export function profiles(s: State) {
  const map = new Map<string, Profile>(
    s.contacts.map((c) => [
      c.id,
      { ...c, phones: [], emails: [], events: [], open: false },
    ]),
  );
  for (const p of s.contact_phones) map.get(p.contact_id)?.phones.push(p);
  for (const e of s.contact_emails) map.get(e.contact_id)?.emails.push(e);
  for (const e of s.consent_events) map.get(e.contact_id)?.events.push(e);
  for (const d of s.duplicate_candidates)
    if (d.status === "open")
      for (const id of d.members?.length
        ? d.members
        : [d.contact_a, d.contact_b]) {
        const c = map.get(id);
        if (c) c.open = true;
      }
  return [...map.values()];
}
