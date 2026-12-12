import { z } from "zod";
import {
  channels,
  networks,
  permissions,
  profiles,
  type Profile,
  type Fields,
  type Actor,
  type State,
} from "../domain/model";
import {
  audience,
  filterContacts,
  csv,
  optional,
  reviewColumns,
  annotateShared,
  latest,
} from "../domain/audience";
import { details, email, phone, refreshPairs, row, now } from "./import";
import { provider } from "./verification/registry";
import type { VerificationProvider } from "./verification/types";
export const required = (value: string) =>
  z.string().trim().min(1).parse(value);
export function owner(actor: Actor) {
  if (actor.role !== "owner") throw Error("Owner required");
}
export const mergeFields = [
  "display_name",
  "city",
  "notes",
  "tags",
  "travel_interests",
  "last_contact_on",
];

export function mergePreview(left: Profile, right: Profile) {
  const c = structuredClone(left);
  c.phones = [];
  c.emails = [];
  c.events = structuredClone([...left.events, ...right.events]);
  const aliases = new Map<string, string>();
  const stops = new Set<string>();
  const ordered = [...left.phones, ...right.phones].sort(
    (a, b) =>
      a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id),
  );
  for (const p of ordered) {
    const prior = c.phones.find((q) => q.e164 && q.e164 === p.e164);
    const canonical = prior?.id ?? p.id;
    aliases.set(p.id, canonical);
    if (!prior)
      c.phones.push({
        ...p,
        contact_id: left.id,
        is_primary: !c.phones.length,
      });
    for (const ch of channels)
      if (
        ch !== "email" &&
        latest(p.contact_id === left.id ? left : right, ch, p)?.status ===
          "opted_out"
      )
        stops.add(canonical + ch);
  }
  for (const e of c.events)
    if (e.phone_id) e.phone_id = aliases.get(e.phone_id)!;
  for (const p of c.phones)
    for (const channel of channels)
      if (
        stops.has(p.id + channel) &&
        latest(c, channel, p)?.status !== "opted_out"
      ) {
        c.events.push({
          ...row(),
          phone_id: p.id,
          channel,
          contact_id: c.id,
          status: "opted_out",
          source: "merge",
          evidence: "Existing opt-out preserved",
          needs_review: false,
          recorded_by: "",
          recorded_at: new Date(
            Math.max(
              Date.now(),
              ...c.events.map((e) => Date.parse(e.recorded_at) + 1),
            ),
          ).toISOString(),
        });
      }
  return { c, aliases };
}
export function decide(s: State, a: Actor, f: Fields) {
  const d = s.duplicate_candidates.find(
    (d) => d.id === f.id && d.status === "open",
  );
  if (!d) throw Error("Review already closed");
  const left = s.contacts.find((c) => c.id === d.contact_a)!,
    right = s.contacts.find((c) => c.id === d.contact_b)!;
  const status = z
    .enum(["merged", "kept_separate", "shared_number"])
    .parse(f.status);
  const decision = {
    status,
    decided_by: a.id,
    decided_at: now(),
    decision_note: f.note || "",
  };
  if (d.members?.length) {
    if (status === "merged") throw Error("Group merge forbidden");
    if (status === "shared_number")
      for (const p of s.contact_phones)
        if (
          d.members.includes(p.contact_id) &&
          d.match_key === "same_e164:" + p.e164
        )
          p.is_shared = true;
    Object.assign(d, decision);
    return;
  }
  if (status === "merged") {
    owner(a);
    if ([left, right].some((c) => c.lifecycle === "archived"))
      throw Error("Restore archived contacts before merging");
    for (const k of mergeFields)
      if (f[k] === "right") {
        Object.assign(left, { [k]: right[k as keyof typeof right] });
        if (k === "last_contact_on")
          Object.assign(left, {
            last_contact_year: right.last_contact_year,
            last_contact_month: right.last_contact_month,
            last_contact_precision: right.last_contact_precision,
          });
      }

    const contacts = profiles(s);
    const { c, aliases } = mergePreview(
      contacts.find((x) => x.id === left.id)!,
      contacts.find((x) => x.id === right.id)!,
    );
    const pair = [left.id, right.id];
    right.lifecycle = "archived";
    right.archived_reason = "merged into " + left.id;
    for (const v of s.verification_results)
      v.phone_id = aliases.get(v.phone_id) ?? v.phone_id;
    // Retain redundant originals on the archived record.
    for (const p of s.contact_phones)
      if (pair.includes(p.contact_id)) {
        const chosen = c.phones.find((q) => q.id === p.id);
        if (chosen) Object.assign(p, chosen);
        else p.contact_id = right.id;
      }
    const seen = new Set<string>();
    for (const m of s.contact_emails
      .filter((e) => pair.includes(e.contact_id))
      .sort(
        (a, b) =>
          a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id),
      )) {
      m.contact_id =
        m.normalized && seen.has(m.normalized) ? right.id : left.id;
      if (m.normalized) seen.add(m.normalized);
    }
    for (const e of c.events) {
      const old = s.consent_events.find((x) => x.id === e.id);
      if (old)
        Object.assign(old, { contact_id: left.id, phone_id: e.phone_id });
      else s.consent_events.push({ ...e, recorded_by: a.id });
    }
    for (const r of [...s.travel_history, ...s.import_rows])
      if (r.contact_id === right.id) r.contact_id = left.id;
    for (const pair of s.duplicate_candidates)
      if (
        pair.status === "open" &&
        [pair.contact_a, pair.contact_b].includes(right.id)
      ) {
        Object.assign(pair, decision);
        if (pair.contact_a !== left.id)
          Object.assign(pair, {
            status: "kept_separate",
            decision_note: "Superseded by merge into " + left.id,
          });
      }
    refreshPairs(s);
  } else if (status === "shared_number") {
    const common = s.contact_phones
      .filter(
        (p) =>
          p.contact_id === left.id &&
          p.e164 &&
          s.contact_phones.some(
            (q) => q.contact_id === right.id && q.e164 === p.e164,
          ),
      )
      .map((p) => p.e164);
    if (!common.length) throw Error("No common number");
    for (const p of s.contact_phones)
      if ([left.id, right.id].includes(p.contact_id) && common.includes(p.e164))
        p.is_shared = true;
  }
  for (const pair of s.duplicate_candidates)
    if (
      pair.status === "open" &&
      pair.contact_a === left.id &&
      pair.contact_b === right.id
    )
      Object.assign(pair, decision);
}
export function edit(s: State, a: Actor, f: Fields) {
  const c = s.contacts.find((c) => c.id === f.id);
  if (!c || c.archived_reason?.startsWith("merged into "))
    throw Error("Unavailable contact");
  const contact_id = c.id;
  switch (f.action) {
    case "edit": {
      const { values, warning } = details(f);
      if (warning) throw Error(warning);
      Object.assign(c, values);
      break;
    }
    case "archive":
      c.archived_reason = required(f.reason);
      c.lifecycle = "archived";
      break;
    case "restore":
      c.lifecycle = "active";
      c.archived_reason = null;
      break;
    case "phone":
      required(f.value);
      s.contact_phones.push(
        phone(
          f.value,
          contact_id,
          !s.contact_phones.some((p) => p.contact_id === contact_id),
        ),
      );
      break;
    case "email":
      required(f.value);
      s.contact_emails.push(email(f.value, contact_id));
      break;
    case "confirm":
    case "consent": {
      const confirmed = f.action === "confirm";
      if (confirmed) owner(a);
      const phone_id = f.channel === "email" ? null : f.phone;
      const profile = profiles(s).find((v) => v.id === contact_id)!;
      const number = profile.phones.find((p) => p.id === phone_id);
      if (f.channel !== "email" && !number) throw Error("Choose a phone");
      const current = latest(
        profile,
        z.enum(channels).parse(f.channel),
        number,
      );
      if (confirmed && (!current?.needs_review || current.id !== f.event))
        throw Error("Review already closed");
      if (!confirmed && f.status === "opted_in" && current?.needs_review)
        throw Error("Owner required");

      // Keep consecutive decisions ordered even within the same clock tick.
      const last = s.consent_events.reduce(
        (time, e) =>
          e.contact_id === contact_id && e.channel === f.channel
            ? Math.max(time, Date.parse(e.recorded_at))
            : time,
        0,
      );
      s.consent_events.push({
        ...row(),
        contact_id,
        phone_id,
        needs_review: false,
        channel: z.enum(channels).parse(f.channel),
        status: confirmed ? "opted_in" : z.enum(permissions).parse(f.status),
        source: confirmed ? "owner_review" : required(f.source),
        evidence: required(f.evidence),
        recorded_at: new Date(Math.max(Date.now(), last + 1)).toISOString(),
        recorded_by: a.id,
      });
      break;
    }
    case "identity":
    case "network": {
      const p = s.contact_phones.find(
        (p) => p.contact_id === contact_id && p.id === f.phone,
      );
      if (!p) throw Error("Unknown phone");
      const note = required(f.evidence);
      if (f.action === "identity")
        Object.assign(p, {
          identity_status: "confirmed",
          identity_confirmed_by: a.id,
          identity_confirmed_at: now(),
          identity_evidence: note,
        });
      else
        Object.assign(p, {
          network_source: "manual",
          network_status: z.enum(networks).parse(f.status),
          network_evidence: note,
          network_provider: null,
          network_checked_at: now(),
        });
      break;
    }
    default:
      throw Error("Unknown action");
  }
  if (["edit", "phone", "email", "restore"].includes(f.action)) refreshPairs(s);
}
export async function runVerification(
  ids: string[],
  a: Actor,
  s: State,
  adapter: VerificationProvider = provider(),
) {
  owner(a);
  if (adapter.id === "noop") return;
  const phones = s.contact_phones.filter(
    (p) => ids.includes(p.id) && p.format_status === "valid" && p.e164,
  );
  if (!ids.length || ids.length > 500 || phones.length !== ids.length)
    throw Error("Select 1–500 valid phones");
  const run = row();
  const results = await adapter.check(
    phones.map((p) => ({ phoneId: p.id, e164: p.e164! })),
  );
  s.verification_runs.push({
    ...run,
    provider: adapter.id,
    requested_by: a.id,
    phone_count: ids.length,
    status: "completed",
    started_at: run.created_at,
    finished_at: now(),
  });
  for (const r of results) {
    const p = phones.find((p) => p.id === r.phoneId)!;
    s.verification_results.push({
      ...row(),
      run_id: run.id,
      phone_id: p.id,
      provider: r.providerId,
      status: r.status,
      evidence: r.evidence,
      checked_at: r.checkedAt,
    });
    Object.assign(p, {
      network_status: r.status,
      network_source: "provider",
      network_provider: r.providerId,
      network_evidence: r.evidence,
      network_checked_at: r.checkedAt,
    });
  }
}
export function exportList(
  s: State,
  a: Actor,
  filter: Fields,
  f: Fields,
  selected: string[],
  candidates?: Profile[],
) {
  owner(a);
  const purpose = required(f.purpose);
  const channel =
    f.channel === "all" ? null : z.enum(channels).parse(f.channel);
  const { included, counts } = audience(
    candidates ?? filterContacts(annotateShared(profiles(s)), filter),
    channel,
  );
  const columns = [
    ...optional.filter((k) => selected.includes(k)),
    "e164",
    "raw_phone",
    "shared_contacts",
    ...(!channel ? reviewColumns : []),
  ];
  s.export_logs.push({
    ...row(),
    segment_id: filter.segment || null,
    filter,
    channel: channel ?? "all",
    columns,
    purpose,
    excluded_counts: counts,
    row_count: included.length,
    exported_by: a.id,
    exported_at: now(),
  });
  return csv(columns, included);
}
