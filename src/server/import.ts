import { createHash } from "node:crypto";
import Papa from "papaparse";
import { isSupportedCountry, type CountryCode } from "libphonenumber-js/max";
import {
  normalizeEmail,
  normalizePhone,
  parseLastContact,
  detectDuplicates,
  nameKey,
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
  const key = header.toLowerCase().replace(/[^a-z0-9]/g, "");
  const aliases: Fields = {
    naam: "Name",
    custname: "Name",
    customername: "Name",
    partyname: "Name",
    emailid: "Email",
    citytown: "City",
    lasttravel: "Last Contact",
    lasttripdate: "Last Contact",
    remarks: "Notes",
  };
  return (
    fields.find((v) => v.toLowerCase().replaceAll(" ", "") === key) ??
    aliases[key] ??
    ([
      "mobile",
      "mobileno",
      "mob",
      "contact",
      "contactno",
      "phoneno",
      "ph",
      "whatsappno",
    ].includes(key)
      ? "Phone"
      : "")
  );
}
export function readCSV(bytes: Uint8Array) {
  if (bytes.length > 5 * 1024 * 1024) throw Error("Maximum file size is 5 MB");
  let text: string,
    warning = "";
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    text = new TextDecoder("windows-1252").decode(bytes);
    warning = "File was not UTF-8; decoded as Windows-1252, please check names";
  }
  const { data, errors } = Papa.parse<string[]>(text, {
    skipEmptyLines: "greedy",
    delimitersToGuess: [",", ";", "\t"],
    preview: 20002,
  });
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
    warning,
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

  const found = detectDuplicates(profiles(s));
  const current = new Set(found.map(key));
  const seen = new Map(s.duplicate_candidates.map((d) => [key(d), d]));
  const large = new Set(
    found.filter((d) => d.members.length).map((d) => d.match_key),
  );
  for (const p of s.contact_phones)
    p.placeholder = large.has("same_e164:" + p.e164);
  for (const d of s.duplicate_candidates)
    if (d.status === "open" && !current.has(key(d))) d.status = "superseded";
  for (const d of found) {
    const prior = seen.get(key(d));
    if (!prior) s.duplicate_candidates.push({ ...row(), ...d, status: "open" });
    else if (
      prior.status === "superseded" ||
      prior.status === "open" ||
      (d.members.length && !prior.members?.length)
    )
      Object.assign(prior, d, { status: "open" });
  }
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
    const damaged = /\d[.\d]*e[+-]?\d/i.test(parsed.Phone ?? "");
    if (damaged) issue("Phone", "Damaged scientific notation");
    if (phones.length > 1) issue("Phone", "Multiple numbers");
    for (const p of phones)
      if (p.format_status !== "valid")
        issue("Phone", p.format_status + " phone");
    const mail = email(parsed.Email ?? "", id);
    if (mail.format_status === "invalid") issue("Email", "Invalid email");
    const note = parsed.Consent?.trim();
    const match =
      /^(whatsapp|sms|email|call)\s+(opted_in|opt_in|opted_out)\s*:\s*(.+)$/i.exec(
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
      lifecycle:
        damaged ||
        (!phones.some((p) => p.format_status === "valid") && !mail.normalized)
          ? ("needs_review" as const)
          : ("active" as const),
      events: (stop
        ? channels
        : match
          ? [match[1].toLowerCase() as Channel]
          : []
      ).map((channel) => ({
        channel,
        status: stop
          ? ("opted_out" as const)
          : (match![2].toLowerCase().replace("opt_in", "opted_in") as
              "opted_in" | "opted_out"),
        source: match?.[3]?.trim() || "Import",
        evidence: note,
      })),
    };
  });
}

export type Chunk = {
  id: string;
  hash: string;
  name: string;
  country: string;
  mapping: Fields;
  offset: number;
  total: number;
  confirmed: boolean;
  items: ReturnType<typeof preview>;
};
export function commit(
  s: State,
  actor: Actor,
  items: Chunk["items"],
  mapping: Fields,
  country: string,
  name: string,
  hash: string,
  confirmed = false,
  id = row().id,
  offset = 0,
  total = items.length,
) {
  let batch = s.import_batches.find((b) => b.id === id);
  if (batch && (batch.created_by !== actor.id || batch.file_sha256 !== hash))
    throw Error("Batch mismatch");
  if (
    !batch &&
    hash &&
    !confirmed &&
    s.import_batches.some((b) => b.file_sha256 === hash)
  )
    throw Error("Repeated file. Confirm before committing.");
  if (!batch) {
    if (offset) throw Error("Invalid offset");
    batch = {
      ...row(),
      id,
      source_type: !hash ? "manual" : /\.xlsx$/i.test(name) ? "xlsx" : "csv",
      original_filename: name,
      file_sha256: hash,
      default_country: country,
      column_mapping: mapping,
      status: "previewed",
      row_count: 0,
      valid_count: 0,
      warning_count: 0,
      error_count: 0,
      created_by: actor.id,
    };
    s.import_batches.push(batch);
  }
  if (batch.row_count > offset || batch.status === "committed") return batch;
  if (offset !== batch.row_count) throw Error("Invalid offset");
  const byKey = new Map<string, Set<string>>();
  function keys(
    name: string,
    phones: State["contact_phones"],
    mail: State["contact_emails"],
  ) {
    const n = nameKey(name);
    return n
      ? [...phones.map((p) => p.e164), ...mail.map((e) => e.normalized)]
          .filter(Boolean)
          .map((k) => n + "|" + k)
      : [];
  }
  const matched = new Map(profiles(s).map((c) => [c.id, c]));
  for (const c of matched.values())
    if (c.lifecycle === "active")
      for (const k of keys(c.display_name, c.phones, c.emails)) {
        if (!byKey.has(k)) byKey.set(k, new Set());
        byKey.get(k)!.add(c.id);
      }
  for (const i of items) {
    batch.row_count++;
    const entry = {
      ...row(),
      batch_id: id,
      row_number: i.row_number + offset,
      raw: i.raw,
      parsed: i.parsed,
      issues: i.issues,
    };
    if (i.failed) {
      batch.error_count++;
      s.import_rows.push({ ...entry, outcome: "error", contact_id: null });
      continue;
    }
    if (i.issues.length) batch.warning_count++;
    else batch.valid_count++;
    const hits = new Set(
      keys(i.values.display_name, i.phones, [i.mail]).flatMap((k) => [
        ...(byKey.get(k) ?? []),
      ]),
    );
    const target =
      hash && hits.size === 1 ? matched.get([...hits][0]) : undefined;
    const contact_id = target?.id ?? i.id;
    if (!target)
      s.contacts.push({
        ...row(),
        id: contact_id,
        ...i.values,
        lifecycle: i.lifecycle,
        archived_reason: null,
        source_batch_id: id,
        created_by: actor.id,
      });
    const phones = target?.phones ?? [];
    const mapped = new Set<string>();
    for (const p of i.phones) {
      if (target && p.format_status === "missing" && phones.length) continue;
      const existing = phones.find((q) => p.e164 && q.e164 === p.e164);
      if (existing) {
        mapped.add(existing.id);
        continue;
      }
      const added = { ...p, contact_id, is_primary: !phones.length };
      s.contact_phones.push(added);
      phones.push(added);
      mapped.add(p.id);
    }
    if (
      i.mail.raw_input &&
      !target?.emails.some(
        (e) => e.normalized && e.normalized === i.mail.normalized,
      )
    ) {
      const mail = { ...i.mail, contact_id };
      s.contact_emails.push(mail);
      target?.emails.push(mail);
    }
    for (const event of i.events) {
      const pending = event.status === "opted_in";
      for (const phone_id of event.channel === "email" ? [null] : mapped)
        s.consent_events.push({
          ...row(),
          ...event,
          contact_id,
          phone_id,
          needs_review: pending,
          source: pending ? "legacy_import" : event.source,
          recorded_by: actor.id,
          recorded_at: now(),
        });
    }
    s.import_rows.push({
      ...entry,
      contact_id,
      outcome: target ? "attached_to_existing" : "created",
    });
  }
  if (batch.row_count === total) batch.status = "committed";
  refreshPairs(s);
  const open = new Set(
    s.duplicate_candidates
      .filter((d) => d.status === "open")
      .flatMap((d) =>
        d.members?.length ? d.members : [d.contact_a, d.contact_b],
      ),
  );
  for (const r of s.import_rows)
    if (
      r.batch_id === id &&
      r.contact_id &&
      r.outcome === "created" &&
      open.has(r.contact_id)
    )
      r.outcome = "duplicate_review";
  return batch;
}
