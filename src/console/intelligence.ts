import { consent, eligibility, filterContacts } from "../domain/audience";
import type { Fields, Profile, State } from "../domain/model";
export type Kind =
  | "lead"
  | "payment"
  | "crm"
  | "interaction"
  | "group"
  | "campaign"
  | "creative"
  | "video"
  | "brand"
  | "job";
export type EventRow = {
  id: string;
  rev: number;
  at: string;
  kind: Kind;
  body: Fields;
};
export type Batch = Pick<
  State["import_batches"][number],
  | "original_filename"
  | "id"
  | "created_at"
  | "row_count"
  | "warning_count"
  | "error_count"
  | "valid_count"
  | "status"
>;
export const stages = [
  "New enquiry",
  "Contacted",
  "Quotation sent",
  "Follow-up",
  "Confirmed",
  "Completed",
  "Lost",
];
export const categories = [
  "Family",
  "Honeymoon",
  "Corporate",
  "Group",
  "Repeat",
  "VIP",
  "Inactive",
  "Individual",
];
export const confirmed = (r: EventRow) =>
  ["Confirmed", "Completed"].includes(r.body.stage);
export const money = (v: number | string) =>
  "₹" + Number(v || 0).toLocaleString("en-IN");
export const day = (offset = 0) =>
  new Date(Date.now() + 19800000 + offset * 86400000)
    .toISOString()
    .slice(0, 10);
export const displayDate = (d: string) =>
  d
    ? new Date(d.slice(0, 10) + "T12:00:00Z").toLocaleDateString("en-IN", {
        day: "numeric",
        month: "short",
        year: "2-digit",
        timeZone: "UTC",
      })
    : "—";
export function current(rows: EventRow[], kind: Kind) {
  const mapped = new Map<string, EventRow>();
  for (const r of rows)
    if (r.kind === kind && r.rev > (mapped.get(r.id)?.rev || 0))
      mapped.set(r.id, r);
  return [...mapped.values()].sort((a, b) => b.at.localeCompare(a.at));
}
export function insights(rows: EventRow[], customers: Profile[]) {
  const leads = current(rows, "lead"),
    bookings = leads.filter(confirmed),
    payments = current(rows, "payment"),
    interactions = current(rows, "interaction");
  const paid = new Map<string, number>();
  for (const p of payments)
    paid.set(p.body.lead, (paid.get(p.body.lead) || 0) + Number(p.body.amount));
  const crm = new Map(
    current(rows, "crm").map((r) => [r.body.customer, r.body]),
  );
  const history = new Map<string, EventRow[]>();
  for (const r of [...interactions, ...leads]) {
    const key = r.body.customer;
    if (!history.has(key)) history.set(key, []);
    history.get(key)!.push(r);
  }
  const people = customers.map((c) => {
    const details: Fields = crm.get(c.id) || {},
      activity = history.get(c.id) || [],
      trips = activity.filter(confirmed);
    const latestTrip =
      trips
        .map((t) => t.body.return || t.body.depart)
        .filter((d) => d && d <= day())
        .sort()
        .at(-1) || "";
    const last =
      [
        latestTrip,
        c.last_contact_on || "",
        ...activity
          .filter((r) => r.kind === "interaction")
          .map((r) => r.body.date),
      ]
        .filter(Boolean)
        .sort()
        .at(-1) || "";
    const silent = last
      ? Math.floor((Date.parse(day()) - Date.parse(last)) / 86400000)
      : null;
    const next =
      [
        details.follow,
        ...activity
          .filter(
            (r) =>
              r.kind === "lead" &&
              !["Lost", "Completed"].includes(r.body.stage),
          )
          .map((r) => r.body.follow),
      ]
        .filter(Boolean)
        .sort()[0] || "";
    const eligible = c.phones.some(
      (p) =>
        eligibility(c, "whatsapp", p).eligible &&
        p.network_status !== "unreachable" &&
        !p.placeholder &&
        !!p.e164,
    );
    const inactive =
      c.lifecycle === "active" &&
      silent !== null &&
      silent >= 180 &&
      !trips.some((t) => t.body.depart >= day());
    return {
      c,
      details,
      activity,
      trips,
      latestTrip,
      last,
      silent,
      next,
      eligible,
      inactive,
      value: trips.reduce((n, t) => n + Number(t.body.value), 0),
      repeat: trips.length >= 2,
      due: !!next && next <= day() && c.lifecycle === "active",
    };
  });
  return { rows, people, leads, bookings, paid, payments };
}
export type Insights = ReturnType<typeof insights>;
export type Person = Insights["people"][number];
export const criteria = [
  "interest",
  "previous",
  "minBudget",
  "maxBudget",
  "minTrips",
  "minValue",
  "idle",
  "recent",
  "occasion",
  "permission",
  "category",
  "opportunity",
  "ids",
];
export function match(p: Person, f: Fields) {
  const { c, details: d, trips, latestTrip } = p;
  const contains = (v: string, k: string) =>
    !f[k] || v.toLowerCase().includes(f[k].toLowerCase());
  const upcoming = (s: string) =>
    s &&
    Array.from({ length: 31 }, (_, i) => day(i).slice(5)).includes(s.slice(-5));
  return (
    (!f.ids || f.ids.split(",").includes(c.id)) &&
    contains(c.travel_interests.join(", "), "interest") &&
    (!f.previous ||
      trips.some((t) => contains(t.body.destination, "previous"))) &&
    (!f.minBudget || (!!d.high && +d.high >= +f.minBudget)) &&
    (!f.maxBudget || (!!d.low && +d.low <= +f.maxBudget)) &&
    (!f.minTrips || trips.length >= +f.minTrips) &&
    (!f.minValue || p.value >= +f.minValue) &&
    (!f.idle || (p.silent !== null && p.silent >= +f.idle)) &&
    (!f.recent || (latestTrip && latestTrip >= day(-Number(f.recent)))) &&
    (!f.occasion || upcoming(d[f.occasion])) &&
    (!f.permission ||
      c.phones.some((n) => consent(c, "whatsapp", n) === f.permission)) &&
    (!f.category || d.category === f.category) &&
    (!f.opportunity ||
      (
        {
          Due: p.due,
          Repeat: p.repeat,
          Inactive: p.inactive,
          Reactivate: p.inactive && p.eligible,
          Rebook:
            !!latestTrip &&
            latestTrip <= day(-90) &&
            p.eligible &&
            !trips.some((t) => t.body.depart >= day()),
          Unique: c.phones.some((n) => n.e164 && n.shared_contacts === 1),
        } as Record<string, boolean>
      )[f.opportunity])
  );
}
export type Group = {
  id: string;
  name: string;
  filter: Fields;
  directory?: boolean;
};
export function selectPeople(data: Insights, g: Group) {
  if (!g.directory) return data.people.filter((p) => match(p, g.filter));
  const chosen = new Set(
    filterContacts(
      data.people.map((p) => p.c),
      g.filter,
    ).map((c) => c.id),
  );
  return data.people.filter((p) => chosen.has(p.c.id));
}
export function reach(list: Person[]) {
  const used = new Set<string>(),
    reasons: Record<string, number> = {},
    included: Person[] = [];
  for (const p of list) {
    let reason = "Missing phone";
    for (const phone of p.c.phones) {
      const why =
        eligibility(p.c, "whatsapp", phone).reasons[0] ||
        (phone.network_status === "unreachable"
          ? "unreachable"
          : phone.placeholder
            ? "placeholder"
            : !phone.e164
              ? "no valid number"
              : used.has(phone.e164)
                ? "duplicate number"
                : "");
      if (!why && phone.e164) {
        used.add(phone.e164);
        included.push(p);
        reason = "";
        break;
      }
      reason = why;
    }
    if (reason) reasons[reason] = (reasons[reason] || 0) + 1;
  }
  return { included, reasons };
}
export const groupsFor = (
  rows: EventRow[],
  segments: State["segments"],
): Group[] => [
  { id: "all", name: "All customers", filter: {} },
  ...current(rows, "group").map((r) => ({
    id: r.id,
    name: r.body.name,
    filter: r.body,
  })),
  ...segments
    .filter((s) => !s.archived)
    .map((s) => ({
      id: s.id,
      name: s.name,
      filter: s.filter,
      directory: true,
    })),
];
export function personalise(text: string, name: string, destination: string) {
  return text
    .replaceAll("{{name}}", () => name || "traveller")
    .replaceAll("{{destination}}", () => destination || "your next getaway");
}
