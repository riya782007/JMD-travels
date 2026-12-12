import { test, expect } from "vitest";
import { client, SupabaseRepo } from "../src/server/repo/supabase";
import { empty } from "../src/domain/model";
import { flow } from "./flows";
import { benchmark } from "./scale";
async function login(role: string) {
  if (
    !/^http:\/\/(127\.0\.0\.1|localhost):54321$/.test(
      process.env.SUPABASE_URL || "",
    )
  )
    throw Error("Local tests only");
  const { data, error } = await client().auth.signInWithPassword({
    email: role + "@example.test",
    password: process.env[role.toUpperCase() + "_PASSWORD"]!,
  });
  if (error) throw error;
  return { db: client(data.session!.access_token), id: data.user!.id };
}
const dbTest = test.skipIf(process.env.SUPABASE_TEST !== "1");
dbTest(
  "RLS matrix · all roles and tables, spoofing, audit, export, merge, provider",
  async () => {
    const staff = await login("staff"),
      owner = await login("owner");
    for (const [role, db] of [
      ["anon", client()],
      ["staff", staff.db],
      ["owner", owner.db],
    ] as const) {
      for (const t of [
        ...Object.keys(empty()),
        "profiles",
        "audit_log",
        "current_consent",
      ]) {
        const read = await db.from(t).select("*").limit(1);
        if (role === "anon") expect(read.error, t).toBeTruthy();
        else {
          expect(read.error, t).toBeNull();
          if (role === "staff" && ["export_logs", "audit_log"].includes(t))
            expect(read.data).toEqual([]);
        }
        const patch = { created_at: new Date().toISOString() };
        const body: Record<string, string> =
          t === "audit_log" ? { action: "fake" } : patch;
        for (const res of [
          await db.from(t).insert(body),
          await db
            .from(t)
            .update(body)
            .eq("id", t === "audit_log" ? 1 : owner.id),
          await db
            .from(t)
            .delete()
            .eq("id", t === "audit_log" ? 1 : owner.id),
        ])
          expect(res.error, role + " " + t).toBeTruthy();
      }
    }
    expect(
      (await staff.db.from("contacts").insert({ created_by: owner.id })).error
        ?.code,
    ).toBe("42501");
    expect(
      (
        await staff.db
          .from("contact_phones")
          .insert({ network_source: "provider" })
      ).error?.code,
    ).toBe("42501");
    for (const [rpc, args] of Object.entries({
      decide_duplicate: {
        pair: owner.id,
        decision: "merged",
        expected: null,
        choices: {},
      },
      record_verification: { results: [] },
      log_export: { entry: {} },
      contact_audit: { cid: owner.id, page_no: 1 },
      contact_page: { f: {}, page_no: 1, for_export: true },
    })) {
      expect((await staff.db.rpc(rpc, args)).error?.code, rpc).toBe("42501");
    }
  },
  60000,
);
dbTest(
  "findings 3,4,5,9,10 · DB number consent, shared export, merge, review and attachment",
  async () => {
    const { db, id } = await login("owner");
    await flow(await SupabaseRepo.open(db, id));
  },
  90000,
);
dbTest(
  "finding 1 · standard stack scale",
  async () => {
    const { db, id } = await login("owner");
    await benchmark(await SupabaseRepo.open(db, id));
  },
  600000,
);
