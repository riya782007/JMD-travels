import Papa from "papaparse";
import { type Profile, type Channel, type Fields, channels } from "./model";
export function latest(c: Profile, ch: Channel) {
  return c.events
    .filter((e) => e.channel === ch)
    .sort(
      (a, b) =>
        Date.parse(b.recorded_at) - Date.parse(a.recorded_at) ||
        Number(b.status === "opted_out") - Number(a.status === "opted_out") ||
        b.id.localeCompare(a.id),
    )[0];
}
export const consent = (c: Profile, ch: Channel) =>
  latest(c, ch)?.status ?? "unknown";
export const usable = (c: Profile) =>
  c.phones.filter(
    (p) => p.format_status === "valid" && p.network_status !== "inactive",
  );
export function eligibility(c: Profile, ch: Channel) {
  const reasons: string[] = [],
    warnings: string[] = [];
  if (c.lifecycle !== "active") reasons.push(c.lifecycle);
  if (ch === "email") {
    if (!c.emails.some((e) => e.format_status === "valid"))
      reasons.push("no valid email");
  } else {
    if (!c.phones.some((p) => p.format_status === "valid"))
      reasons.push("no valid phone");
    else if (!usable(c).length) reasons.push("number inactive");
    if (usable(c).some((p) => p.identity_status === "unknown"))
      warnings.push("identity unknown");
  }
  const status = consent(c, ch);
  if (status !== "opted_in")
    reasons.push(status === "opted_out" ? "opted out" : "consent unknown");
  return { eligible: !reasons.length, reasons, warnings };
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
      channels.every((ch) => !f[ch] || consent(c, ch) === f[ch]) &&
      (!(f.format || f.network || f.identity) ||
        c.phones.some(
          (p) =>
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
      channels.some((ch) => consent(c, ch) === "unknown"),
    ).length,
    "No city": list.filter((c) => !c.city).length,
    "No interests": list.filter((c) => !c.travel_interests.length).length,
  };
}
export function audience(list: Profile[], ch: Channel | null) {
  const counts: Record<string, number> = {};
  const included = list.filter((c) => {
    if (!ch) return true;
    const { eligible, reasons } = eligibility(c, ch);
    for (const reason of reasons) counts[reason] = (counts[reason] ?? 0) + 1;
    return eligible;
  });
  return { included, counts };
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
export function exportRow(c: Profile, ch: Channel | null): Fields {
  const p = ch ? usable(c)[0] : (c.phones.find((p) => p.e164) ?? c.phones[0]);
  return {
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
