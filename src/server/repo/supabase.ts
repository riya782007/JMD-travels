import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { State, Actor, Audit, Candidate } from "../../domain/model";
import { changes, type Repo } from "./types";
export function client(token?: string) {
  const url = process.env.SUPABASE_URL;
  if (url !== "http://127.0.0.1:54321")
    throw Error("Local Supabase URL required");
  return createClient(url, process.env.SUPABASE_ANON_KEY!, {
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
export class SupabaseRepo implements Repo {
  state: State;
  private constructor(
    public actor: Actor,
    private db: SupabaseClient,
    private original: State,
    private version: number,
  ) {
    this.state = structuredClone(original);
  }
  static async open(db: SupabaseClient, id: string) {
    const { data: p } = await db
      .from("profiles")
      .select("role")
      .eq("id", id)
      .eq("active", true)
      .single();
    if (!p) throw Error("Active profile required");
    const { data, error } = await db.rpc("workspace");
    if (error) throw Error(error.message);
    return new SupabaseRepo({ id, role: p.role }, db, data.state, data.version);
  }
  async audit(): Promise<Audit[]> {
    if (this.actor.role !== "owner") return [];
    const rows: Audit[] = [];
    for (;;) {
      const { data, error } = await this.db
        .from("audit_log")
        .select("*")
        .order("id")
        .range(rows.length, rows.length + 999);
      if (error) throw Error(error.message);
      rows.push(...data);
      if (data.length < 1000) return rows;
    }
  }
  async save() {
    const { additions, edits } = changes(this.original, this.state);
    const pair = (edits.duplicate_candidates as Candidate[]).find(
      (d) => d.status === "merged",
    );
    if (pair) edits.consent_events = [];
    const { error } = await this.db.rpc("apply_changes", {
      expected: this.version,
      additions,
      edits,
      merge_pair: pair ? [pair.contact_a, pair.contact_b] : [],
    });
    if (error) throw Error(error.message);
    const fresh = await SupabaseRepo.open(this.db, this.actor.id);
    this.original = fresh.original;
    this.state = fresh.state;
    this.version = fresh.version;
  }
}
