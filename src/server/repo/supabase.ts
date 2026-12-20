import type { Batch, EventRow } from "@/console/intelligence";
import { config } from "../security";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
export function client(token?: string) {
  const { url, key } = config({ ...process.env, DATA_BACKEND: "supabase" });
  return createClient(url, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
    global: token
      ? { headers: { Authorization: "Bearer " + token } }
      : undefined,
  });
}
import {
  empty,
  type Fields,
  type State,
  type Profile,
  type Actor,
  type Audit,
} from "../../domain/model";
import { details, email, phone, type Chunk } from "../import";
import { owner, required, runVerification, exportList } from "../actions";
import { issues, type Directory, type Repo } from "./types";
export class SupabaseRepo implements Repo {
  private constructor(
    public actor: Actor,
    private db: SupabaseClient,
  ) {}
  static async open(db: SupabaseClient, id: string) {
    const { data: p } = await db
      .from("profiles")
      .select("role")
      .eq("id", id)
      .eq("active", true)
      .single();
    if (!p) throw Error("Active profile required");
    return new SupabaseRepo({ id, role: p.role }, db);
  }
  private async rpc<T>(
    name: string,
    args: Record<string, unknown>,
  ): Promise<T> {
    const { data, error } = await this.db.rpc(name, args);
    if (error) throw Error(error.message);
    return data;
  }
  list(f: Fields, page: number) {
    return this.rpc<Directory>("contact_page", { f, page_no: page });
  }
  async audience(f: Fields) {
    owner(this.actor);
    const result: Profile[] = [];
    for (let page = 1; ; page++) {
      const { list, total } = await this.rpc<Directory>("contact_page", {
        f,
        page_no: page,
        for_export: true,
      });
      result.push(...list);
      if (!list.length || result.length >= total) return result;
    }
  }
  private async rows<K extends keyof State>(
    table: K,
    field: string,
    ids: string[],
    columns = "*",
  ): Promise<State[K]> {
    if (!ids.length) return [] as unknown as State[K];
    const out: unknown[] = [];
    for (;;) {
      const { data, error } = await this.db
        .from(table)
        .select(columns)
        .in(field, ids)
        .order("id")
        .range(out.length, out.length + 999);
      if (error) throw Error(error.message);
      out.push(...data);
      if (data.length < 1000) return out as State[K];
    }
  }
  private async people(ids: string[]) {
    const s = empty();
    [s.contacts, s.contact_phones, s.contact_emails, s.consent_events] =
      await Promise.all([
        this.rows("contacts", "id", ids),
        this.rows("contact_phones", "contact_id", ids),
        this.rows("contact_emails", "contact_id", ids),
        this.rows("consent_events", "contact_id", ids),
      ]);
    return s;
  }
  async journal() {
    owner(this.actor);
    const events: EventRow[] = [];
    for (;;) {
      const { data, error } = await this.db
        .from("console_events")
        .select("id,kind,rev,at,body")
        .order("at", { ascending: false })
        .order("id")
        .order("rev")
        .range(events.length, events.length + 999);
      if (error) throw Error(error.message);
      events.push(...data);
      if (data.length < 1000) return events;
    }
  }
  async append(row: EventRow) {
    owner(this.actor);
    const { id, rev, kind, body } = row;
    const { error } = await this.db
      .from("console_events")
      .insert({ id, rev, kind, body });
    if (error) throw Error("Conflict");
  }
  async batches() {
    owner(this.actor);
    const { data, error } = await this.db
      .from("import_batches")
      .select(
        "id,original_filename,row_count,created_at,warning_count,error_count,valid_count,status",
      )
      .order("created_at", { ascending: false })
      .limit(50);
    if (error) throw Error(error.message);
    return data as Batch[];
  }
  async customers() {
    owner(this.actor);
    const list = await this.audience({});
    const index = new Map(list.map((c) => [c.id, c]));
    for (let i = 0; i < list.length; i += 1000) {
      const { data, error } = await this.db
        .from("contacts")
        .select(
          "id,created_at,last_contact_on,last_contact_year,last_contact_month,last_contact_precision",
        )
        .order("id")
        .range(i, i + 999);
      if (error) throw Error(error.message);
      for (const item of data) {
        const c = index.get(item.id);
        if (c) Object.assign(c, item);
      }
    }
    return list;
  }
  async manualId(id: string) {
    return (await this.rows("import_rows", "batch_id", [id], "contact_id"))[0]
      .contact_id!;
  }
  async profile(id: string) {
    const s = await this.people([id]);
    [s.travel_history, s.import_rows, s.verification_results] =
      await Promise.all([
        this.rows("travel_history", "contact_id", [id]),
        this.rows("import_rows", "contact_id", [id]),
        this.rows(
          "verification_results",
          "phone_id",
          s.contact_phones.map((p) => p.id),
        ),
      ]);
    s.import_batches = await this.rows(
      "import_batches",
      "id",
      [...new Set(s.import_rows.map((r) => r.batch_id))],
      "id,original_filename",
    );
    return s;
  }
  async review(page: number) {
    const { data, count, error } = await this.db
      .from("duplicate_candidates")
      .select("*", { count: "exact" })
      .eq("status", "open")
      .order("created_at")
      .order("id")
      .range((page - 1) * 10, page * 10 - 1);
    if (error) throw Error(error.message);
    const state = await this.people(
      data.flatMap((d) => [d.contact_a, d.contact_b]),
    );
    state.duplicate_candidates = data;
    return { state, total: count ?? 0 };
  }
  audit(id: string, page: number) {
    owner(this.actor);
    return this.rpc<Audit[]>("contact_audit", { cid: id, page_no: page });
  }
  async segments() {
    const { data, error } = await this.db
      .from("segments")
      .select("*")
      .eq("archived", false);
    if (error) throw Error(error.message);
    return data as State["segments"];
  }
  async exists(hash: string) {
    const { data, error } = await this.db
      .from("import_batches")
      .select("id")
      .eq("file_sha256", hash)
      .limit(1);
    if (error) throw Error(error.message);
    return !!data.length;
  }
  commit(chunk: Chunk) {
    return this.rpc<string>("commit_import_batch", { chunk });
  }
  async batch(id: string) {
    const [batch] = await this.rows("import_batches", "id", [id]);
    if (!batch) return;
    const count = async (outcome: string) => {
      const { count, error } = await this.db
        .from("import_rows")
        .select("id", { count: "exact", head: true })
        .eq("batch_id", id)
        .eq("outcome", outcome);
      if (error) throw Error(error.message);
      return count ?? 0;
    };
    return {
      batch,
      attached: await count("attached_to_existing"),
      review: await count("duplicate_review"),
    };
  }
  async issues(id: string) {
    return issues(
      await this.rows("import_rows", "batch_id", [id], "row_number,issues"),
    );
  }
  async mutate(f: Fields, ids: string[] = []) {
    const expected = f.expected;
    switch (f.action) {
      case "segment":
      case "rename":
      case "retire":
        await this.rpc("save_segment", {
          sid: f.id || null,
          expected: expected || null,
          title: f.action === "retire" ? null : required(f.name),
          criteria: Object.fromEntries(new URLSearchParams(f.filter)),
          retire: f.action === "retire",
        });
        break;
      case "decide":
        if (f.status === "merged") owner(this.actor);
        await this.rpc("decide_duplicate", {
          pair: f.id,
          expected,
          decision: f.status,
          choices: f,
        });
        break;
      case "verify": {
        owner(this.actor);
        if (ids.length > 500) throw Error("Select 1–500 valid phones");
        const s = empty();
        for (let i = 0; i < ids.length; i += 100)
          s.contact_phones.push(
            ...(await this.rows("contact_phones", "id", ids.slice(i, i + 100))),
          );
        await runVerification(ids, this.actor, s);
        if (s.verification_results.length)
          await this.rpc("record_verification", {
            results: s.verification_results.map((r) => ({
              ...r,
              expected: s.contact_phones.find((p) => p.id === r.phone_id)
                ?.updated_at,
            })),
          });
        break;
      }
      default: {
        const { values, warning } = details(f);
        if (f.action === "edit" && warning) throw Error(warning);
        const fields =
          f.action === "edit"
            ? values
            : f.action === "phone"
              ? phone(f.value, f.id, false)
              : f.action === "email"
                ? email(f.value, f.id)
                : f;
        await this.rpc("edit_contact_fields", {
          cid: f.id,
          expected,
          op: f.action,
          fields,
        });
      }
    }
  }
  async export(f: Fields, fields: Fields, columns: string[]) {
    const s = empty(),
      body = exportList(
        s,
        this.actor,
        f,
        fields,
        columns,
        await this.audience(f),
      );
    await this.rpc("log_export", { entry: s.export_logs[0] });
    return body;
  }
}
