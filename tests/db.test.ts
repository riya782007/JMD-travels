import { test, expect } from "vitest";
import { client, SupabaseRepo } from "../src/server/repo/supabase";
import { empty } from "../src/domain/model";
import { version } from "../src/server/repo/types";
import { chunk, flow } from "./flows";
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
  "finding 1 · independent staff writes and stale versions",
  async () => {
    const { db, id } = await login("staff");
    const repo = await SupabaseRepo.open(db, id);
    const data = chunk([
      {
        Name: "Test Staff One",
        Phone: "+919876504311",
        City: "Test concurrency",
      },
      {
        Name: "Test Staff Two",
        Phone: "+919876504312",
        City: "Test concurrency",
      },
    ]);
    await repo.commit(data);
    const ids = (await repo.list({ city: "Test concurrency" }, 1)).list;
    const people = await Promise.all(
      ids.map(async (c) => (await repo.profile(c.id)).contacts[0]),
    );
    expect(people.every((c) => c.created_by === id)).toBe(true);
    const commands = people.map((c) => ({
      action: "archive",
      id: c.id,
      reason: "Test archive",
      expected: version(c),
    }));
    await Promise.all(commands.map((f) => repo.mutate(f)));
    await expect(repo.mutate(commands[0])).rejects.toThrow(/changed/);
  },
  30000,
);
dbTest(
  "finding 1 · standard stack scale",
  async () => {
    const { db, id } = await login("owner");
    await benchmark(await SupabaseRepo.open(db, id));
  },
  600000,
);

dbTest(
  "finding 7 · SSR renews an expired session through the standard Auth server",
  async () => {
    const { createServerClient } = await import("@supabase/ssr");
    const { vi } = await import("vitest");
    const jar = new Map<string, string>();
    const connect = () =>
      createServerClient(
        process.env.SUPABASE_URL!,
        process.env.SUPABASE_ANON_KEY!,
        {
          cookies: {
            getAll: () => Array.from(jar, ([name, value]) => ({ name, value })),
            setAll: (entries) =>
              entries.forEach(({ name, value }) => jar.set(name, value)),
          },
        },
      );
    const initial = await connect().auth.signInWithPassword({
      email: "staff@example.test",
      password: process.env.STAFF_PASSWORD!,
    });
    expect(initial.error).toBeNull();
    const first = initial.data.session!;
    const original = JSON.stringify([...jar]);
    try {
      vi.setSystemTime(new Date((first.expires_at! + 1) * 1000));
      const next = connect();
      const { data, error } = await next.auth.getUser();
      expect(error).toBeNull();
      expect(data.user?.id).toBe(first.user.id);
      expect(JSON.stringify([...jar]) !== original).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  },
  30000,
);
dbTest(
  "Owner console RLS, immutable events, duplicate payments and balances",
  async () => {
    const own = await login("owner"),
      staff = await login("staff");
    const deal = {
      kind: "lead",
      id: crypto.randomUUID(),
      rev: 1,
      body: { stage: "Confirmed", value: "500" },
    };
    for (const source of [staff.db, client()])
      expect(
        (await source.from("console_events").insert(deal)).error,
      ).toBeTruthy();
    expect((await own.db.from("console_events").insert(deal)).error).toBeNull();
    expect((await staff.db.from("console_events").select("id")).data).toEqual(
      [],
    );
    const payment = {
      kind: "payment",
      id: crypto.randomUUID(),
      rev: 1,
      body: { lead: deal.id, amount: "300" },
    };
    expect(
      (await own.db.from("console_events").insert(payment)).error,
    ).toBeNull();
    expect(
      (
        await own.db
          .from("console_events")
          .insert({ ...payment, id: crypto.randomUUID() })
      ).error,
    ).toBeTruthy();
    expect(
      (await own.db.from("console_events").delete().eq("id", deal.id)).error,
    ).toBeTruthy();
  },
);
