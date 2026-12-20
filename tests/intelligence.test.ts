import { expect, test } from "vitest";
import { MemoryRepo, store } from "../src/server/repo/memory";
import { seedConsole } from "../src/server/demo";
import {
  insights,
  match,
  reach,
  personalise,
  day,
} from "../src/console/intelligence";
import { record } from "../src/console/operations";
import { spec, initial, quote, scenePrompt } from "../src/console/video";

async function demo() {
  const state = store(),
    owner = new MemoryRepo({ role: "owner", id: "owner" }, state);
  await seedConsole(owner);
  const d = insights(await owner.journal(), await owner.customers());
  return { d, owner, state };
}
test("synthetic setup is guarded, includes review cases and owner-only history", async () => {
  const { d, owner, state } = await demo();
  expect(d.people).toHaveLength(34);
  expect((await owner.review(1)).total).toBeGreaterThan(0);
  await expect(seedConsole(owner)).rejects.toThrow(/fresh/);
  expect((await owner.list({ format: "invalid" }, 1)).total).toBe(1);
  await expect(
    new MemoryRepo({ id: "staff", role: "staff" }, state).journal(),
  ).rejects.toThrow();
});
test("segment eligibility is evaluated again when preparing a campaign", async () => {
  const { d, owner } = await demo();
  const audience = reach(d.people);
  expect(audience.included.length).toBeGreaterThan(0);
  expect(audience.reasons["opted out"]).toBeGreaterThan(0);
  expect(d.people.some((p) => match(p, { opportunity: "Reactivate" }))).toBe(
    true,
  );
  expect(d.people.filter((p) => match(p, { minTrips: "2" }))).toHaveLength(9);
  const b = {
    name: "Test",
    group: "all",
    text: "Hello {{name}}",
    status: "Prepared",
    attachment: "",
    destination: "",
    review: "yes",
    expected: String(audience.included.length),
  };
  const c = audience.included[0].c;
  await owner.mutate({
    id: c.id,
    action: "consent",
    channel: "whatsapp",
    status: "opted_out",
    phone: c.phones[0].id,
    source: "fixture",
    evidence: "STOP",
    expected: c.updated_at || c.created_at,
  });
  await expect(record(owner, "campaign", b)).rejects.toThrow(/Preview/);
  expect(personalise("Hi {{name}} · {{destination}}", "Dev", "Goa")).toBe(
    "Hi Dev · Goa",
  );
});
test("bookings, revenue, stale stage updates and payment limits", async () => {
  const { d, owner } = await demo();
  const input = {
    customer: d.people[0].c.id,
    destination: "Bali",
    stage: "New enquiry",
    value: "1000",
    notes: "",
    depart: day(3),
    return: day(4),
    follow: "",
  };
  const r = await record(owner, "lead", input);
  const update = { ...input, id: r.id, rev: "1", stage: "Confirmed" };
  await record(owner, "lead", update);
  await expect(record(owner, "lead", update)).rejects.toThrow(/changed/);
  const p = {
    lead: r.id,
    request: crypto.randomUUID(),
    date: day(),
    amount: "800",
    note: "",
  };
  await record(owner, "payment", p);
  await expect(
    record(owner, "payment", { ...p, request: crypto.randomUUID() }),
  ).rejects.toThrow(/balance/);
  const after = insights(await owner.journal(), []);
  expect(after.bookings.length).toBe(d.bookings.length + 1);
  expect(after.paid.get(r.id)).toBe(800);
});
test("all video modes enforce source permission, settings and whole-scene pricing", () => {
  expect(spec.parse(initial)).toMatchObject(initial);
  for (const mode of ["Reference video", "Edit video"]) {
    const v = { ...initial, mode, source: crypto.randomUUID() + ".mp4" };
    expect(spec.safeParse(v).success).toBe(false);
    expect(spec.safeParse({ ...v, rights: "yes" }).success).toBe(true);
    expect(
      spec.safeParse({ ...v, rights: "yes", source: "../input.mp4" }).success,
    ).toBe(false);
  }
  expect(spec.safeParse({ ...initial, end: "15" }).success).toBe(false);
  expect(quote("4", 0.25)).toBe(2);
  expect(quote("24", 0.25)).toBe(6);
  expect(scenePrompt(initial)).toContain("No on-screen text");
});
