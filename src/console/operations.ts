import { z } from "zod";
import {
  current,
  day,
  confirmed,
  reach,
  selectPeople,
  groupsFor,
  insights,
  categories,
  stages,
  criteria,
  type EventRow,
  type Kind,
} from "./intelligence";
import type { Repo } from "@/server/repo/types";
import type { Fields } from "@/domain/model";
const text = z.string().trim().max(1800),
  needed = text.min(1),
  name = needed.max(100),
  id = z.uuid();
const date = z.union([z.iso.date(), z.literal("")]),
  amount = z.string().regex(/^\d{1,9}$/),
  optional = z.union([amount, z.literal("")]),
  occasion = z
    .string()
    .refine((v) => !v || z.iso.date().safeParse("2000-" + v).success);
const rules = z
  .object(Object.fromEntries(criteria.map((k) => [k, text.optional()])))
  .extend({ name, ids: text.max(1900).optional() });
const forms = {
  lead: z.object({
    customer: id,
    destination: name,
    stage: z.enum(stages),
    value: amount,
    depart: date,
    return: date,
    follow: date,
    notes: text,
  }),
  payment: z.object({
    lead: id,
    amount: amount.refine((a) => +a > 0),
    date: z.iso.date().max(10),
    note: text,
  }),
  crm: z.object({
    customer: id,
    category: z.enum(categories),
    low: optional,
    high: optional,
    follow: date,
    birthday: occasion,
    anniversary: occasion,
  }),
  interaction: z.object({
    customer: id,
    channel: z.enum(["Call", "WhatsApp", "Email", "Meeting", "Note"]),
    date: z.iso.date(),
    note: needed,
  }),
  group: rules,
  campaign: z.object({
    name,
    group: name,
    text: needed,
    attachment: z.union([id, z.literal("")]),
    attachmentRev: z.string().regex(/^\d*$/).optional(),
    destination: text,
    status: z.enum(["Draft", "Prepared"]),
  }),
  creative: z.object({ name, format: name, text: needed, destination: name }),
};
export type Operation = keyof typeof forms;
export function insist(ok: unknown, msg: string): asserts ok {
  if (!ok) throw new Error("Check: " + msg);
}
export const entry = (
  kind: Kind,
  body: Fields,
  key: string = crypto.randomUUID(),
  rev = 1,
): EventRow => ({ kind, body, id: key, rev, at: new Date().toISOString() });
export async function record(db: Repo, op: Operation, f: Fields) {
  insist(
    db.actor.role === "owner" && Object.hasOwn(forms, op),
    "Owner access required",
  );
  const values = forms[op].safeParse(f);
  insist(values.success, "Check the required fields, dates and values.");
  const b = values.data as Fields;
  const rows = await db.journal();
  const old =
    op === "lead" && f.id
      ? current(rows, "lead").find((r) => r.id === f.id)
      : undefined;
  if (op === "lead" && f.id)
    insist(
      old && String(old.rev) === f.rev,
      "This enquiry changed. Reload before editing.",
    );
  const r = entry(op, b, old?.id, (old?.rev || 0) + 1);
  if (b.customer) {
    const c = (await db.profile(b.customer)).contacts[0];
    insist(c && c.lifecycle !== "archived", "Choose a current customer.");
  }
  if (b.date) insist(b.date <= day(), "Enter a date up to today.");
  if (op === "lead") {
    insist(
      !b.return || (b.depart && b.return >= b.depart),
      "Check the travel dates.",
    );
    if (confirmed(r))
      insist(b.depart && b.return, "Confirmed trips need both dates.");
    b.opened = old?.body.opened || day();
    b.booked = confirmed(r) ? old?.body.booked || day() : "";
    const paid = insights(rows, []).paid.get(r.id) || 0;
    insist(
      !paid || (confirmed(r) && +b.value >= paid),
      "Payments are recorded against this booking.",
    );
  }
  if (op === "payment") {
    const data = insights(rows, []),
      deal = data.bookings.find((t) => t.id === b.lead);
    insist(
      deal && +b.amount + (data.paid.get(b.lead) || 0) <= +deal.body.value,
      "Check the outstanding balance.",
    );
    r.id = id.parse(f.request);
  }
  if (op === "crm") {
    insist(
      !b.low || !b.high || +b.low <= +b.high,
      "Minimum budget exceeds maximum.",
    );
    const prior = current(rows, "crm").find((item) => item.id === b.customer);
    insist(
      String(prior?.rev || 0) === f.rev,
      "This profile changed. Reload it.",
    );
    r.id = b.customer;
    r.rev = Number(f.rev) + 1;
    insist(Number.isSafeInteger(r.rev) && r.rev > 0, "Reload the profile.");
  }
  if (op === "group") {
    for (const k of [
      "minBudget",
      "maxBudget",
      "minTrips",
      "minValue",
      "idle",
      "recent",
    ])
      insist(
        !b[k] || amount.safeParse(b[k]).success,
        "Use positive whole numbers.",
      );
    insist(
      !b.minBudget || !b.maxBudget || +b.minBudget <= +b.maxBudget,
      "Check budget range.",
    );
    if (b.ids)
      insist(
        b.ids.split(",").length <= 50 &&
          b.ids.split(",").every((v) => id.safeParse(v).success),
        "Choose up to 50 contacts.",
      );
  }
  if (op === "campaign") {
    const g = groupsFor(rows, await db.segments()).find(
      (g) => g.id === b.group,
    );
    insist(g, "Choose a current audience.");
    const result = reach(selectPeople(insights(rows, await db.customers()), g));
    b.count = String(result.included.length);
    b.audience = g.name;
    insist(
      !b.attachment ||
        rows.some(
          (e) =>
            e.id === b.attachment &&
            String(e.rev) === b.attachmentRev &&
            (e.kind === "creative" ||
              (e.kind === "video" && e.body.status === "Ready")),
        ),
      "Select a saved creative or a finished video.",
    );
    if (b.status === "Prepared")
      insist(
        result.included.length &&
          f.review === "yes" &&
          String(result.included.length) === f.expected,
        "Preview the current eligible audience before confirming.",
      );
  }
  await db.append(r);
  return r;
}
