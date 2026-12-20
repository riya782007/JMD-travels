import { test, expect } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import {
  normalizePhone,
  normalizeEmail,
  parseLastContact,
  detectDuplicates,
} from "../src/domain/clean";
import { empty, profiles, permissions } from "../src/domain/model";
import { eligibility, escapeCell } from "../src/domain/audience";
import { preview, commit, readCSV } from "../src/server/import";
import { MemoryRepo, store } from "../src/server/repo/memory";
import { provider } from "../src/server/verification/registry";
import { chunk, flow, file, mapping } from "./flows";
const actor = { id: "test", role: "owner" as const };
test("findings 3,4,5,9,10 · memory number consent, shared export, merge, review and attachment", () =>
  flow(new MemoryRepo(actor)));
test("concurrent writes fail closed", async () => {
  const db = store(),
    a = new MemoryRepo(actor, db),
    b = new MemoryRepo(actor, db);
  await a.commit(chunk([{ Name: "Test Version", Phone: "+919876500101" }]));
  const c = (await a.list({}, 1)).list[0];
  const command = {
    action: "archive",
    reason: "Test",
    id: c.id,
    expected: c.created_at,
  };
  await a.mutate(command);
  await expect(b.mutate(command)).rejects.toThrow(/Reload/);
});
test.each([
  ["98765 00001", "+919876500001"],
  ["+91-98765-00001", "+919876500001"],
  ["09876500001", "+919876500001"],
  ["0091 9876500001", "+919876500001"],
  [" (011) 2345.0000 ", "+911123450000"],
  ["+44 7700 900123", "+447700900123"],
  ["+1 202 555 0101", "+12025550101"],
  ["+971 50 000 0001", "+971500000001"],
])("preserves and parses %s", (raw, e164) =>
  expect(normalizePhone(raw)).toMatchObject({ raw, e164 }),
);
test("bad and multi-value cells remain visible", () => {
  const a = preview(file.rows, mapping, "IN");
  expect([5, 6, 7].map((i) => a[i].phones[0].format_status)).toEqual([
    "invalid",
    "missing",
    "invalid",
  ]);
  expect(a[13].phones).toHaveLength(2);
  expect(a[13].issues.map((i) => i.issue)).toEqual(
    expect.arrayContaining([
      expect.stringMatching(/Multiple/),
      expect.stringMatching(/Ambiguous/),
    ]),
  );
  expect(a[3].events.every((e) => e.status === "opted_out")).toBe(true);
  expect(normalizeEmail(" Test@EXAMPLE.TEST ").normalized).toBe(
    "Test@example.test",
  );
  expect(normalizeEmail("bad").normalized).toBeNull();
});
test("dates retain precision without imputation", () => {
  expect(parseLastContact("2015")).toMatchObject({
    last_contact_on: null,
    last_contact_year: 2015,
    last_contact_month: null,
    last_contact_precision: "year",
  });
  expect(parseLastContact("08/2017")).toMatchObject({
    last_contact_on: null,
    last_contact_month: 8,
    last_contact_precision: "month",
  });
  for (const v of ["29-02-2024", "29/02/2024"])
    expect(parseLastContact(v).last_contact_on).toBe("2024-02-29");
  for (const v of ["03/04/05", "29/02/2023", "13/2022"])
    expect(parseLastContact(v).warning).toBeTruthy();
});
test("match name and city or email without merging", () => {
  const s = empty();
  commit(
    s,
    actor,
    preview(file.rows, mapping, "IN"),
    mapping,
    "IN",
    "test",
    "",
  );
  const [a, b] = profiles(s);
  a.display_name = "Dr. Test    Demo";
  b.display_name = "Smt Test Demo";
  b.city = a.city;
  b.emails = a.emails;
  expect(detectDuplicates([a, b]).map((x) => x.reason)).toEqual([
    "same_e164",
    "same_email",
    "similar_name_same_city",
  ]);
  expect(s.contacts).toHaveLength(40);
});
for (const status of permissions)
  for (const format_status of ["valid", "invalid"])
    for (const network_status of ["active", "inactive"] as const)
      for (const lifecycle of ["active", "archived"] as const) {
        test(
          [status, format_status, network_status, lifecycle].join(" "),
          () => {
            const s = empty();
            commit(
              s,
              actor,
              preview(file.rows.slice(0, 1), mapping, "IN"),
              mapping,
              "IN",
              "test",
              "",
            );
            const c = profiles(s)[0];
            c.lifecycle = lifecycle;
            c.events[0].status = status;
            c.events[0].needs_review = false;
            Object.assign(c.phones[0], { format_status, network_status });
            expect(eligibility(c, "whatsapp").eligible).toBe(
              status === "opted_in" &&
                format_status === "valid" &&
                network_status === "active" &&
                lifecycle === "active",
            );
          },
        );
      }
test.each(["=", "+", "-", "@", "\t", "\r"])("escape %s", (prefix) =>
  expect(escapeCell(prefix + "x")).toBe("'" + prefix + "x"),
);
test("file limits enforced", () => {
  expect(() => readCSV(new Uint8Array(5242881))).toThrow(/5 MB/);
  expect(() => readCSV(Buffer.from("A,B\n" + "x,y\n".repeat(20001)))).toThrow(
    /20,000/,
  );
});
test("offline providers enforce configuration and deterministic mapping", async () => {
  for (const key of ["live", "mock"])
    expect(() =>
      provider({ VERIFICATION_PROVIDER: key, DATA_BACKEND: "supabase" }),
    ).toThrow();
  const input = Array.from({ length: 10 }, (_, i) => ({
    phoneId: String(i),
    e164: "+91987650010" + i,
  }));
  const mock = provider({
    DATA_BACKEND: "memory",
    VERIFICATION_PROVIDER: "mock",
  });
  expect((await mock.check(input)).map((r) => r.status)).toEqual([
    "active",
    "active",
    "active",
    "active",
    "unreachable",
    "unreachable",
    "inactive",
    "inactive",
    "unknown",
    "not_checked",
  ]);
  expect(
    (await provider({}).check(input)).every((r) => r.status === "not_checked"),
  ).toBe(true);
});
test("runtime has no service key or outbound request code beyond Supabase, signed media PUT and same-origin upload", () => {
  for (const path of readdirSync("src", {
    recursive: true,
    encoding: "utf8",
  }).filter((p) => /\.tsx?$/.test(p))) {
    const src = readFileSync("src/" + path, "utf8")
      .replace(/fetch\(["']\/api["'],/g, "")
      .replace(
        path === "console/media.tsx"
          ? /fetch\(url,\s*\{\s*method:\s*"PUT",/
          : "__unused__",
        "",
      )
      .replaceAll("http://127.0.0.1:54321", "");
    expect(src, path).not.toMatch(
      /SERVICE_ROLE|https?:\/\/|fetch\s*\(|XMLHttpRequest|WebSocket|node:(http|net|tls)|sendBeacon/,
    );
  }
});
