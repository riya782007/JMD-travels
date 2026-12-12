import { test, expect } from "vitest";
import { client, SupabaseRepo } from "../src/server/repo/supabase";
import { empty } from "../src/domain/model";
import { flow } from "./flows";
async function login(role: string) {
  const { data, error } = await client().auth.signInWithPassword({
    email: role + "@example.test",
    password: process.env[role.toUpperCase() + "_PASSWORD"]!,
  });
  if (error) throw error;
  return { db: client(data.session!.access_token), id: data.user!.id };
}
const dbTest = test.skipIf(process.env.SUPABASE_TEST !== "1");
dbTest(
  "RLS denies anonymous access, privilege escalation, deletes, audit edits and staff exports",
  async () => {
    const anon = client();
    for (const t of [
      ...Object.keys(empty()),
      "profiles",
      "current_consent",
      "audit_log",
    ])
      expect((await anon.from(t).select("*").limit(1)).error, t).toBeTruthy();
    const { db, id } = await login("staff");
    expect(
      (await db.from("profiles").update({ role: "owner" }).eq("id", id)).error,
    ).toBeTruthy();
    const contact = await db
      .from("contacts")
      .insert({ display_name: "Test RLS" })
      .select()
      .single();
    expect(contact.error).toBeNull();
    expect((await db.from("audit_log").select("*")).data).toEqual([]);
    expect(
      (await db.from("export_logs").insert({ purpose: "Test" })).error?.code,
    ).toBe("42501");
    expect(
      (
        await db
          .from("verification_runs")
          .insert({ provider: "mock", status: "completed" })
      ).error?.code,
    ).toBe("42501");
    const pairIds = [contact.data.id, crypto.randomUUID()].sort();
    expect(
      (
        await db
          .from("contacts")
          .insert({
            id: pairIds.find((v) => v !== contact.data.id),
            display_name: "Test RLS pair",
          })
      ).error,
    ).toBeNull();
    const pair = await db
      .from("duplicate_candidates")
      .insert({
        contact_a: pairIds[0],
        contact_b: pairIds[1],
        reason: "same_email",
      })
      .select()
      .single();
    expect(pair.error).toBeNull();
    expect(
      (
        await db
          .from("duplicate_candidates")
          .update({
            status: "merged",
            decided_by: id,
            decided_at: new Date().toISOString(),
          })
          .eq("id", pair.data.id)
      ).error?.code,
    ).toBe("42501");
    expect(
      (
        await db
          .from("contacts")
          .update({
            lifecycle: "archived",
            archived_reason: "merged into " + pairIds[0],
          })
          .eq("id", pairIds[1])
      ).error?.code,
    ).toBe("42501");
    expect(
      (
        await db
          .from("contact_phones")
          .insert({
            contact_id: contact.data.id,
            raw_input: "",
            format_status: "missing",
            network_source: "provider",
          })
      ).error?.code,
    ).toBe("42501");
    for (const user of [db, (await login("owner")).db]) {
      expect(
        (await user.from("contacts").delete().eq("id", contact.data.id)).error
          ?.code,
      ).toBe("42501");
      expect(
        (
          await user
            .from("audit_log")
            .update({ action: "fake" })
            .eq("entity_id", contact.data.id)
        ).error?.code,
      ).toBe("42501");
    }
  },
  30000,
);
dbTest(
  "Supabase repository round trip",
  async () => {
    const { db, id } = await login("owner");
    await flow(await SupabaseRepo.open(db, id));
  },
  60000,
);
