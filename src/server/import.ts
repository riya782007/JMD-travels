import { createHash } from "node:crypto";
import Papa from "papaparse";
import { isSupportedCountry, type CountryCode } from "libphonenumber-js/max";
import {
  normalizeEmail,
  normalizePhone,
  parseLastContact,
  detectDuplicates,
} from "../domain/clean";
import {
  channels,
  profiles,
  type Fields,
  type Issue,
  type State,
  type Actor,
  type Channel,
} from "../domain/model";
export const now = () => new Date().toISOString();
export const row = () => ({
  id: crypto.randomUUID() as string,
  created_at: now(),
});
export const fields = [
  "Name",
  "Phone",
  "Email",
  "City",
  "Destination",
  "Tags",
  "Notes",
  "Last Contact",
  "Consent",
];
export function suggest(header: string) {
  const key = header.toLowerCase().trim();
  return (
    fields.find((x) => x.toLowerCase() === key) ??
    (["mobile", "ph", "contact"].includes(key)
      ? "Phone"
      : key === "naam"
        ? "Name"
        : "")
  );
}
export function readCSV(bytes: Uint8Array) {
  if (bytes.length > 5 * 1024 * 1024) throw Error("Maximum file size is 5 MB");
  const { data, errors } = Papa.parse<string[]>(
    new TextDecoder("utf-8", { fatal: true }).decode(bytes),
    {
      skipEmptyLines: "greedy",
      delimitersToGuess: [",", ";", "\t"],
      preview: 20002,
    },
  );
  if (errors.some((e) => e.type === "Quotes"))
    throw Error("Malformed CSV quotes");
  const [headers, ...lines] = data;
  if (!lines.length) throw Error("Include a header and at least one row");
  if (lines.length > 20000) throw Error("Maximum 20,000 rows");
  if (
    headers.some((h) => !h.trim()) ||
    new Set(headers).size !== headers.length ||
    lines.some((l) => l.length > headers.length)
  )
    throw Error("Use unique, non-empty headers for every column");
  return {
    headers,
    hash: createHash("sha256").update(bytes).digest("hex"),
    rows: lines.map(
      (l) =>
        Object.fromEntries(headers.map((h, i) => [h, l[i] ?? ""])) as Fields,
    ),
  };
}
export const split = (s = "") =>
  s
    .split(/[,;|]/)
    .map((v) => v.trim())
    .filter(Boolean);
export function details(v: Fields) {
  const { warning, ...date } = parseLastContact(v["Last Contact"] || "");
  return {
    warning,
    values: {
      display_name: v.Name?.trim() || "",
      city: v.City?.trim() || "",
      notes: v.Notes || "",
      tags: split(v.Tags),
      travel_interests: split(v.Destination),
      ...date,
    },
  };
}
export function phone(
  raw: string,
  contact_id: string,
  primary: boolean,
  country: CountryCode = "IN",
) {
  const p = normalizePhone(raw, country);
  return {
    ...row(),
    contact_id,
    raw_input: raw,
    e164: p.e164,
    country_iso2: p.countryIso2,
    line_type: p.lineType,
    format_status: p.formatStatus,
    network_status: "not_checked" as const,
    identity_status: "unknown",
    is_primary: primary,
    is_shared: false,
  };
}
export function email(raw: string, contact_id: string) {
  const e = normalizeEmail(raw);
  return {
    ...row(),
    contact_id,
    raw_input: raw,
    normalized: e.normalized,
    format_status: e.formatStatus,
  };
}
export function refreshPairs(s: State) {
  const key = (d: { contact_a: string; contact_b: string; reason: string }) =>
    [d.contact_a, d.contact_b, d.reason].join();
  const seen = new Set(s.duplicate_candidates.map(key));
  for (const d of detectDuplicates(profiles(s)))
    if (!seen.has(key(d)))
      s.duplicate_candidates.push({ ...row(), ...d, status: "open" });
}
export function preview(rows: Fields[], mapping: Fields, country: string) {
  if (!isSupportedCountry(country as CountryCode))
    throw Error("Choose a supported country");
  const mapped = Object.entries(mapping).filter(([, v]) => fields.includes(v));
  if (
    !mapped.length ||
    new Set(mapped.map(([, v]) => v)).size !== mapped.length
  )
    throw Error("Map at least one field and use each target once");
  return rows.map((raw, index) => {
    const parsed: Fields = Object.fromEntries(
      mapped.map(([k, v]) => [v, raw[k] ?? ""]),
    );
    const issues: Issue[] = [];
    function issue(field: string, message: string) {
      issues.push({
        column: mapped.find(([, v]) => v === field)?.[0] ?? field,
        raw: parsed[field] ?? "",
        issue: message,
      });
    }
    const { warning, values } = details(parsed);
    if (warning) issue("Last Contact", warning);
    const id = crypto.randomUUID();
    const phones = (parsed.Phone ?? "")
      .split(/[/;,|\n]/)
      .map((r, i) => phone(r, id, !i, country as CountryCode));
    if (phones.length > 1) issue("Phone", "Multiple numbers");
    for (const p of phones)
      if (p.format_status !== "valid")
        issue("Phone", p.format_status + " phone");
    const mail = email(parsed.Email ?? "", id);
    if (mail.format_status === "invalid") issue("Email", "Invalid email");
    const note = parsed.Consent?.trim();
    const match =
      /^(whatsapp|sms|email|call)\s+(opted_in|opted_out)\s*:\s*(.+)$/i.exec(
        note || "",
      );
    const stop = /^(stop|no msgs)$/i.test(note || "");
    if (note && !match && !stop)
      issue("Consent", "Unknown consent. Specify channel, status and source.");
    const failed = !Object.values(parsed).some((v) => v.trim());
    if (failed) issue("Row", "No mapped data");
    return {
      raw,
      parsed,
      row_number: index + 2,
      issues,
      values,
      id,
      phones,
      mail,
      failed,
      events: (stop
        ? channels
        : match
          ? [match[1].toLowerCase() as Channel]
          : []
      ).map((channel) => ({
        channel,
        status: stop
          ? ("opted_out" as const)
          : (match![2].toLowerCase() as "opted_in" | "opted_out"),
        source: match?.[3]?.trim() || "Import",
        evidence: note,
      })),
    };
  });
}
export function commit(
  s: State,
  actor: Actor,
  items: ReturnType<typeof preview>,
  mapping: Fields,
  country: string,
  name: string,
  hash: string,
  confirmed = false,
) {
  if (
    hash &&
    !confirmed &&
    s.import_batches.some((b) => b.file_sha256 === hash)
  )
    throw Error("Repeated file. Confirm before committing.");
  const batch = {
    ...row(),
    source_type: hash ? "csv" : "manual",
    original_filename: name,
    file_sha256: hash,
    default_country: country,
    column_mapping: mapping,
    status: "committed",
    row_count: items.length,
    valid_count: 0,
    warning_count: 0,
    error_count: 0,
    created_by: actor.id,
  };
  s.import_batches.push(batch);
  for (const i of items) {
    if (i.failed) {
      batch.error_count++;
      continue;
    }
    if (i.issues.length) batch.warning_count++;
    else batch.valid_count++;
    s.contacts.push({
      ...row(),
      id: i.id,
      ...i.values,
      lifecycle: "active",
      archived_reason: null,
      source_batch_id: batch.id,
      created_by: actor.id,
    });
    s.contact_phones.push(...i.phones);
    if (i.mail.raw_input) s.contact_emails.push(i.mail);
    for (const event of i.events)
      s.consent_events.push({
        ...row(),
        contact_id: i.id,
        ...event,
        recorded_by: actor.id,
        recorded_at: now(),
      });
  }
  refreshPairs(s);
  const open = new Set(
    s.duplicate_candidates
      .filter((d) => d.status === "open")
      .flatMap((d) => [d.contact_a, d.contact_b]),
  );
  for (const i of items)
    s.import_rows.push({
      ...row(),
      batch_id: batch.id,
      raw: i.raw,
      parsed: i.parsed,
      row_number: i.row_number,
      issues: i.issues,
      contact_id: i.failed ? null : i.id,
      outcome: i.failed
        ? "error"
        : open.has(i.id)
          ? "duplicate_review"
          : "created",
    });
  return batch;
}
