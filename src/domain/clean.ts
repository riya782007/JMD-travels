import {
  parsePhoneNumberFromString,
  type CountryCode,
} from "libphonenumber-js/max";
import { z } from "zod";
import type { Profile, Details } from "./model";
export function normalizePhone(
  raw: string,
  defaultCountry: CountryCode = "IN",
) {
  let input = raw
    .trim()
    .replace(/[\s.()\[\]-]/g, "")
    .replace(/^00/, "+");
  if (defaultCountry === "IN") input = input.replace(/^0(?=\d{10}$)/, "");
  const p = parsePhoneNumberFromString(input, {
    defaultCountry,
    extract: false,
  });
  const formatStatus = !raw.trim()
    ? "missing"
    : p?.isValid()
      ? "valid"
      : p?.isPossible()
        ? "possible_only"
        : "invalid";
  return {
    raw,
    e164: p?.isPossible() ? p.number : null,
    countryIso2: p?.country ?? null,
    lineType: p?.getType() ?? null,
    formatStatus,
    issues: formatStatus === "valid" ? [] : [formatStatus + " phone"],
  };
}
export function normalizeEmail(raw: string) {
  const value = raw.trim().replace(/@.*$/, (s) => s.toLowerCase());
  const normalized = z.email().safeParse(value).success ? value : null;
  return {
    raw,
    normalized,
    formatStatus: !value ? "missing" : normalized ? "valid" : "invalid",
  };
}
export function parseLastContact(raw: string) {
  const v = raw.trim();
  const match = /^(?:(?:(\d{2})([-/]))?(\d{2})([-/]))?(\d{4})$/.exec(v);
  const [, day, a, month, b, year] = match ?? [];
  const y = Number(year),
    m = Number(month),
    d = Number(day);
  if (
    !match ||
    !y ||
    (month && (!m || m > 12 || (!day && b != "/"))) ||
    (day && (a !== b || !d || d > new Date(Date.UTC(y, m, 0)).getUTCDate()))
  ) {
    return {
      last_contact_precision: "unknown",
      last_contact_year: null,
      last_contact_month: null,
      last_contact_on: null,
      warning: v ? "Ambiguous or invalid date" : "",
    };
  }
  return {
    last_contact_precision: day ? "day" : month ? "month" : "year",
    last_contact_year: y,
    last_contact_month: m || null,
    last_contact_on: day ? [year, month, day].join("-") : null,
    warning: "",
  };
}
export function dateText(c: Details) {
  return (
    c.last_contact_on?.split("-").reverse().join("/") ||
    [c.last_contact_month?.toString().padStart(2, "0"), c.last_contact_year]
      .filter(Boolean)
      .join("/")
  );
}
const fold = (s: string) => (s || "").trim().toLowerCase().replace(/\s+/g, " ");

export const nameKey = (s: string) =>
  fold(s).replace(/^(?:(?:mr|mrs|ms|dr|shri|smt|kumari)\.?\s+)+/, "");
export function detectDuplicates(contacts: Profile[]) {
  const groups = new Map<string, Set<string>>();
  for (const c of contacts) {
    if (c.lifecycle === "archived") continue;
    function add(reason: string, value?: string | null) {
      if (!value) return;
      const key = reason + ":" + value;
      if (!groups.has(key)) groups.set(key, new Set());
      groups.get(key)!.add(c.id);
    }
    for (const p of c.phones) add("same_e164", p.e164);
    for (const e of c.emails) add("same_email", e.normalized);
    if (nameKey(c.display_name) && fold(c.city))
      add(
        "similar_name_same_city",
        nameKey(c.display_name) + "|" + fold(c.city),
      );
  }
  const pairs = new Map<
    string,
    {
      contact_a: string;
      contact_b: string;
      reason: string;
      members: string[];
      match_key: string;
    }
  >();
  for (const [match_key, ids] of groups) {
    if (ids.size < 2) continue;
    const reason = match_key.split(":")[0],
      members = [...ids].sort();
    if (ids.size > 5) {
      pairs.set(match_key, {
        contact_a: members[0],
        contact_b: members[1],
        reason,
        members,
        match_key,
      });
      continue;
    }
    for (const [i, contact_a] of members.entries())
      for (const contact_b of members.slice(i + 1)) {
        pairs.set([contact_a, contact_b, reason].join(), {
          contact_a,
          contact_b,
          reason,
          members: [],
          match_key,
        });
      }
  }
  return [...pairs.values()];
}
