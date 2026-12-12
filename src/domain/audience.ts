import Papa from "papaparse";
import { type Profile, type Channel, type Fields, channels } from "./model";

import type { Phone } from "./model";
export function latest(c: Profile, ch: Channel, phone?: Phone) {
  const phoneId = ch === "email" ? null : (phone ?? c.phones[0])?.id;
  const events = c.events
    .filter((e) => e.channel === ch && e.phone_id === phoneId)
    .sort(
      (a, b) =>
        Date.parse(b.recorded_at) - Date.parse(a.recorded_at) ||
        Number(b.status === "opted_out") - Number(a.status === "opted_out") ||
        b.id.localeCompare(a.id),
    );
  // Unreviewed imports cannot silently override a prior STOP.
  return events.find((e) => !e.needs_review) ?? events[0];
}
export function consent(c: Profile, ch: Channel, p?: Phone) {
  const e = latest(c, ch, p);
  return e?.needs_review ? "pending review" : (e?.status ?? "unknown");
}
export function eligibility(c: Profile, ch: Channel, p?: Phone) {
  const reasons: string[] = [],
    warnings: string[] = [];
  const phone = p ?? c.phones[0];
  const status = consent(c, ch, phone);
  if (c.lifecycle !== "active") reasons.push(c.lifecycle);
  if (ch === "email") {
    if (!c.emails.some((e) => e.format_status === "valid"))
      reasons.push("no valid email");
  } else {
    if (phone?.blocked?.includes(ch)) reasons.push("shared number opted out");
    if (phone?.format_status !== "valid") reasons.push("no valid phone");
    else if (phone.network_status === "inactive")
      reasons.push("number inactive");
    if (phone?.identity_status === "unknown") warnings.push("identity unknown");
  }
  if (status !== "opted_in")
    reasons.push(
      status === "opted_out"
        ? "opted out"
        : status === "pending review"
          ? "imported consent not yet reviewed"
          : "consent unknown",
    );
  return { eligible: !reasons.length, reasons, warnings };
}
export function annotateShared(list: Profile[]) {
  const groups = new Map<
    string,
    { contacts: Set<string>; blocked: Set<Channel> }
  >();
  for (const c of list)
    for (const p of c.phones)
      if (p.e164) {
        const g = groups.get(p.e164) ?? {
          contacts: new Set<string>(),
          blocked: new Set<Channel>(),
        };
        g.contacts.add(c.id);
        for (const ch of channels)
          if (ch !== "email" && consent(c, ch, p) === "opted_out")
            g.blocked.add(ch);
        groups.set(p.e164, g);
      }
  for (const c of list)
    c.phones = c.phones.map((p) => {
      const g = p.e164 ? groups.get(p.e164) : undefined;
      return {
        ...p,
        shared_contacts: g?.contacts.size ?? 1,
        blocked: g && g.contacts.size > 1 ? [...g.blocked] : [],
      };
    });
  return list;
}
const missing = (c: Profile) =>
  c.phones.every((p) => p.format_status === "missing");
export function filterContacts(list: Profile[], f: Fields) {
  const has = (v: string, k: string) =>
    !f[k] || v.toLowerCase().includes(f[k].trim().toLowerCase());
  const yes = (k: string, value: boolean) =>
    !f[k] || (f[k] === "yes") === value;
  return list.filter((c) => {
    const digits = f.q?.replace(/\D/g, "");
    return (
      (has([c.display_name, c.city, ...c.tags].join(" "), "q") ||
        (digits &&
          c.phones.some((p) =>
            [p.raw_input, p.e164].some((v) =>
              v?.replace(/\D/g, "").includes(digits),
            ),
          ))) &&
      has(c.city || "", "city") &&
      has(c.tags.join(" "), "tag") &&
      has(c.travel_interests.join(" "), "interest") &&
      (!f.lifecycle || c.lifecycle === f.lifecycle) &&
      (!f.from || Number(c.last_contact_year) >= +f.from) &&
      (!f.to || (c.last_contact_year && c.last_contact_year <= +f.to)) &&
      yes(
        "emailPresent",
        c.emails.some((e) => !!e.normalized),
      ) &&
      yes("missing", missing(c)) &&
      yes("duplicate", c.open) &&
      yes(
        "shared",
        c.phones.some(
          (p) => p.is_shared || p.placeholder || Number(p.shared_contacts) > 1,
        ),
      ) &&
      (!f.email || consent(c, "email") === f.email) &&
      (!(
        f.format ||
        f.network ||
        f.identity ||
        f.whatsapp ||
        f.sms ||
        f.call
      ) ||
        c.phones.some(
          (p) =>
            channels.every(
              (ch) => ch === "email" || !f[ch] || consent(c, ch, p) === f[ch],
            ) &&
            (!f.format || p.format_status === f.format) &&
            (!f.network || p.network_status === f.network) &&
            (!f.identity || p.identity_status === f.identity),
        ))
    );
  });
}
export function gaps(list: Profile[]) {
  return {
    "Missing phone": list.filter(missing).length,
    "Invalid phone": list.filter((c) =>
      c.phones.some((p) => p.format_status === "invalid"),
    ).length,
    "Unknown consent": list.filter((c) =>
      channels.some((ch) =>
        ch === "email"
          ? consent(c, ch) === "unknown"
          : c.phones.some((p) => consent(c, ch, p) === "unknown"),
      ),
    ).length,
    "No city": list.filter((c) => !c.city).length,
    "No interests": list.filter((c) => !c.travel_interests.length).length,
  };
}

export function audience(list: Profile[], ch: Channel | null) {
  const counts: Record<string, number> = {},
    seen = new Set<string>(),
    included: Fields[] = [];
  let considered = 0;
  for (const c of list) {
    for (const p of ch === "email" || !c.phones.length
      ? [undefined]
      : c.phones) {
      considered++;
      const reason = ch ? eligibility(c, ch, p).reasons[0] : undefined;
      const key = p?.e164;
      const exclusion =
        reason || (key && seen.has(key) ? "duplicate number" : null);
      if (exclusion) {
        counts[exclusion] = (counts[exclusion] ?? 0) + 1;
        continue;
      }
      if (key) seen.add(key);
      included.push(exportRow(c, p));
    }
  }
  return { counts, included, considered };
}
export const escapeCell = (s: string) =>
  /^[=+@\-\t\r\n]/.test(s) ? "'" + s : s;
export function csv(columns: string[], rows: Fields[]) {
  return Papa.unparse([
    columns,
    ...rows.map((row) =>
      columns.map((k) =>
        k === "e164" && /^\+\d+$/.test(row[k])
          ? row[k]
          : escapeCell(row[k] ?? ""),
      ),
    ),
  ]);
}
export const optional = [
  "display_name",
  "city",
  "email",
  "tags",
  "travel_interests",
  "notes",
];

export const reviewColumns = [
  "whatsapp_consent",
  "sms_consent",
  "call_consent",
  "network_status",
  "identity_status",
  "do_not_contact",
];
function exportRow(c: Profile, p?: Phone): Fields {
  return {
    shared_contacts: String(p?.shared_contacts ?? 1),
    whatsapp_consent: consent(c, "whatsapp", p),
    sms_consent: consent(c, "sms", p),
    call_consent: consent(c, "call", p),
    network_status: p?.network_status ?? "not_checked",
    identity_status: p?.identity_status ?? "unknown",
    do_not_contact: String(
      channels.some((ch) => !eligibility(c, ch, p).eligible),
    ),
    e164: p?.e164 ?? "",
    raw_phone: p?.raw_input ?? "",
    display_name: c.display_name,
    city: c.city,
    email: c.emails.find((e) => e.normalized)?.normalized ?? "",
    tags: c.tags.join(", "),
    travel_interests: c.travel_interests.join(", "),
    notes: c.notes,
  };
}
