import { test, expect } from "vitest";
import { readFileSync } from "node:fs";
import { openFile, parseCSV, suggest } from "../src/domain/files";
import { preview } from "../src/server/import";
import { MemoryRepo } from "../src/server/repo/memory";
import { chunk } from "./flows";
import { version } from "../src/server/repo/types";
import { audience } from "../src/domain/audience";
import { runVerification } from "../src/server/actions";
import { empty } from "../src/domain/model";
import { MockProvider } from "../src/server/verification/mock";
const demo = () => new MemoryRepo({ role: "owner", id: "owner" });
test("finding 6 · 500 repeated numbers produce one placeholder group", async () => {
  const repo = demo();
  await repo.commit(
    chunk(
      Array.from({ length: 500 }, (_, i) => ({
        Name: "Test Placeholder " + i,
        Phone: "+919876500900",
      })),
    ),
  );
  const review = await repo.review(1);
  expect(review.total).toBe(1);
  expect(review.state.duplicate_candidates[0].members).toHaveLength(500);
  expect(review.state.contact_phones[0].placeholder).toBe(true);
});
test("finding 8 · Windows-1252 fallback, UTF-8 BOM and XLSX sheets preserve text and warn on damage", async () => {
  expect(
    parseCSV(Buffer.from("Naam,Phone\nTest \xe9,0", "latin1")),
  ).toMatchObject({
    warning: "File was not UTF-8; decoded as Windows-1252, please check names",
    rows: [{ Naam: "Test é" }],
  });
  expect(parseCSV(Buffer.from("\ufeffNaam,Phone\nTest,0")).headers[0]).toBe(
    "Naam",
  );
  const source = await openFile(
    new File(
      [readFileSync("tests/fixtures/legacy_contacts_synthetic.xlsx")],
      "synthetic.xlsx",
    ),
  );
  expect(source.names.length).toBe(2);
  expect(source.read(0).rows.length).toBe(40);
  const data = source.read(1);
  expect(data.rows.map((r) => r["Mobile No."])).toEqual([
    "09876500001",
    "+919876500002",
    "9.87654E+09",
    "09876500003",
  ]);
  const parsed = preview(
    data.rows,
    Object.fromEntries(data.headers.map((h) => [h, suggest(h)])),
    "IN",
  );
  expect(parsed[2].issues.some((i) => i.issue.includes("Damaged"))).toBe(true);
  expect(parsed[2].lifecycle).toBe("needs_review");
});
test("finding 10 · punctuation-insensitive headers and review lifecycle", () => {
  for (const h of [
    "Mobile",
    "Mobile No",
    "Mobile No.",
    "Mob",
    "Contact",
    "Contact No",
    "Phone No",
    "Ph",
    "WhatsApp No",
  ])
    expect(suggest(h)).toBe("Phone");
  expect(
    [
      "Cust Name",
      "Customer Name",
      "Party Name",
      "Email ID",
      "E-mail",
      "City/Town",
      "Last Travel",
      "Last Trip Date",
      "Remarks",
    ].map(suggest),
  ).toEqual([
    "Name",
    "Name",
    "Name",
    "Email",
    "Email",
    "City",
    "Last Contact",
    "Last Contact",
    "Notes",
  ]);
  expect(chunk([{ Name: "Test Missing" }]).items[0].lifecycle).toBe(
    "needs_review",
  );
});
test("findings 3 and 9 · STOP covers every phone and channel, counts balance and legacy grants need owner evidence", async () => {
  const repo = demo();
  const input = chunk([
    {
      Name: "Test Stop",
      Phone: "+919876500001 / +919876500002",
      Consent: "no msgs",
    },
    {
      Name: "Test Legacy",
      Phone: "+919876500003",
      Consent: "whatsapp opt_in: synthetic",
    },
  ]);
  await repo.commit(input);
  const list = await repo.audience({});
  const stop = list.find((c) => c.display_name === "Test Stop")!;
  expect(stop.events).toHaveLength(7);
  const pending = list.find((c) => c.display_name === "Test Legacy")!.events[0];
  expect(pending).toMatchObject({
    needs_review: true,
    source: "legacy_import",
  });
  const report = audience(list, "whatsapp");
  expect(report.considered).toBe(
    report.included.length +
      Object.values(report.counts).reduce((a, b) => a + b, 0),
  );
  const saved = await repo.profile(stop.id);
  await runVerification(
    [saved.contact_phones[0].id],
    repo.actor,
    saved,
    new MockProvider(),
  );
  expect(saved.verification_results[0].provider).toBe("mock");
  await expect(
    runVerification([], { role: "staff", id: "staff" }, empty()),
  ).rejects.toThrow("Owner");
  await expect(
    repo.mutate({
      id: stop.id,
      action: "network",
      expected: version(stop),
      phone: stop.phones[0].id,
      status: "active",
      evidence: "",
    }),
  ).rejects.toThrow();
});

test("AC1–AC6 · preview is read-only, four raw spellings form six pairs plus one family pair", async () => {
  const repo = demo();
  const data = parseCSV(
    readFileSync("tests/fixtures/legacy_contacts_synthetic.csv"),
  );
  const batch = chunk(data.rows);
  expect((await repo.list({}, 1)).total).toBe(0);
  const first = batch.items.slice(0, 4).map((i) => i.phones[0]);
  expect(new Set(first.map((p) => p.e164))).toEqual(new Set(["+919876500001"]));
  expect(new Set(first.map((p) => p.raw_input)).size).toBe(4);
  await repo.commit(batch);
  expect(await repo.batch(batch.id)).toMatchObject({
    batch: { row_count: 40, error_count: 0 },
    review: 6,
    attached: 0,
  });
  expect((await repo.review(1)).total).toBe(7);
  const issues = await repo.issues(batch.id);
  expect(
    issues.some((i) => i.column === "Last Contact" && i.raw === "03/04/05"),
  ).toBe(true);
  expect((await repo.list({ lifecycle: "needs_review" }, 1)).total).toBe(2);
});
