import type { EventRow } from "@/console/intelligence";
import {
  empty,
  profiles,
  type State,
  type Actor,
  type Audit,
  type Fields,
  type Row,
} from "../../domain/model";
import { annotateShared, filterContacts, gaps } from "../../domain/audience";
import {
  decide,
  edit,
  exportList,
  owner,
  required,
  runVerification,
} from "../actions";
import { commit, row, now, type Chunk } from "../import";
import { issues, version, type Repo } from "./types";
export const store = () => ({
  events: [] as EventRow[],
  state: empty(),
  audit: [] as Audit[],
});
export class MemoryRepo implements Repo {
  constructor(
    public actor: Actor,
    private db = store(),
  ) {}
  private get s() {
    return this.db.state;
  }
  private filtered(f: Fields) {
    return filterContacts(annotateShared(profiles(this.s)), f).sort(
      (a, b) =>
        (a.display_name || "").localeCompare(b.display_name) ||
        a.id.localeCompare(b.id),
    );
  }
  async list(f: Fields, page: number) {
    const all = this.filtered(f);
    return {
      total: all.length,
      gaps: gaps(all),
      list: all.slice((page - 1) * 50, page * 50),
    };
  }
  async audience(f: Fields) {
    owner(this.actor);
    return this.filtered(f);
  }
  async journal() {
    owner(this.actor);
    return structuredClone(this.db.events).reverse();
  }
  async append(row: EventRow) {
    owner(this.actor);
    if (
      this.db.events.some(
        (e) => e.kind === row.kind && e.id === row.id && e.rev === row.rev,
      )
    )
      throw Error("Conflict");
    if (row.kind === "payment") {
      const lead = this.db.events.findLast(
        (e) => e.kind === "lead" && e.id === row.body.lead,
      );
      const total = this.db.events
        .filter((e) => e.kind === "payment" && e.body.lead === row.body.lead)
        .reduce((s, e) => s + Number(e.body.amount), Number(row.body.amount));
      if (
        !lead ||
        !["Confirmed", "Completed"].includes(lead.body.stage) ||
        total > +lead.body.value
      )
        throw Error("Check balance");
    }
    this.db.events.push(structuredClone(row));
  }
  async customers() {
    return this.audience({});
  }
  async batches() {
    owner(this.actor);
    return this.s.import_batches.slice(-50).reverse();
  }
  async manualId(id: string) {
    return this.s.import_rows.find((r) => r.batch_id === id)!.contact_id!;
  }
  async profile(id: string) {
    const s = this.s,
      out = empty();
    out.contacts = s.contacts.filter((c) => c.id === id);
    out.contact_phones = s.contact_phones.filter((p) => p.contact_id === id);
    out.contact_emails = s.contact_emails.filter((p) => p.contact_id === id);
    out.consent_events = s.consent_events.filter((p) => p.contact_id === id);
    out.import_rows = s.import_rows.filter((p) => p.contact_id === id);
    out.travel_history = s.travel_history.filter((p) => p.contact_id === id);
    out.verification_results = s.verification_results.filter((v) =>
      out.contact_phones.some((p) => p.id === v.phone_id),
    );
    out.import_batches = s.import_batches.filter((b) =>
      out.import_rows.some((r) => r.batch_id === b.id),
    );
    return structuredClone(out);
  }
  async review(page: number) {
    const pairs = this.s.duplicate_candidates.filter(
      (d) => d.status === "open",
    );
    const state = empty();
    state.duplicate_candidates = pairs.slice((page - 1) * 10, page * 10);
    const ids = new Set(
      state.duplicate_candidates.flatMap((d) => [d.contact_a, d.contact_b]),
    );
    state.contacts = this.s.contacts.filter((c) => ids.has(c.id));
    state.contact_phones = this.s.contact_phones.filter((c) =>
      ids.has(c.contact_id),
    );
    state.contact_emails = this.s.contact_emails.filter((c) =>
      ids.has(c.contact_id),
    );
    state.consent_events = this.s.consent_events.filter((c) =>
      ids.has(c.contact_id),
    );
    return { state: structuredClone(state), total: pairs.length };
  }
  async audit(id: string, page: number) {
    owner(this.actor);
    return this.db.audit
      .filter((r) =>
        [r.before, r.after].some(
          (v) => v && typeof v === "object" && Object.values(v).includes(id),
        ),
      )
      .reverse()
      .slice((page - 1) * 50, page * 50);
  }
  async segments() {
    return structuredClone(this.s.segments);
  }
  async exists(hash: string) {
    return this.s.import_batches.some((b) => b.file_sha256 === hash);
  }
  async batch(id: string) {
    const batch = this.s.import_batches.find((b) => b.id === id);
    if (!batch) return;
    const rows = this.s.import_rows.filter((r) => r.batch_id === id);
    return {
      batch,
      attached: rows.filter((r) => r.outcome === "attached_to_existing").length,
      review: rows.filter((r) => r.outcome === "duplicate_review").length,
    };
  }
  async issues(id: string) {
    return issues(this.s.import_rows.filter((r) => r.batch_id === id));
  }
  private record(entity: string, r: Row, before?: Row) {
    this.db.audit.push({
      entity,
      entity_id: r.id,
      actor: this.actor.id,
      action: before ? "UPDATE" : "INSERT",
      at: now(),
      before: before ?? null,
      after: structuredClone(r),
    });
  }
  async commit(c: Chunk) {
    const lengths = new Map(
      Object.entries(this.s).map(([key, rows]) => [key, rows.length]),
    );
    const b = commit(
      this.s,
      this.actor,
      c.items,
      c.mapping,
      c.country,
      c.name,
      c.hash,
      c.confirmed,
      c.id,
      c.offset,
      c.total,
    );
    for (const [key, rows] of Object.entries(this.s))
      for (const r of rows.slice(lengths.get(key))) this.record(key, r);
    return b.id;
  }
  async mutate(f: Fields, ids: string[] = []) {
    // Synthetic store only. Execute edits on a private copy and publish after validation.
    const before = this.s,
      s = structuredClone(before);
    const check = (r?: Row) => {
      if (!r || version(r) !== f.expected)
        throw Error("Contact changed. Reload.");
    };
    switch (f.action) {
      case "segment":
        s.segments.push({
          ...row(),
          name: required(f.name),
          filter: Object.fromEntries(new URLSearchParams(f.filter)),
          created_by: this.actor.id,
          archived: false,
        });
        break;
      case "rename":
      case "retire": {
        const r = s.segments.find((r) => r.id === f.id)!;
        check(r);
        if (f.action === "rename") r.name = required(f.name);
        else r.archived = true;
        break;
      }
      case "decide": {
        const pair = s.duplicate_candidates.find((r) => r.id === f.id)!;
        check(pair);
        if (f.status === "merged") {
          const v = (id: string) =>
            version(s.contacts.find((c) => c.id === id)!);
          if (
            v(pair.contact_a) !== f.leftVersion ||
            v(pair.contact_b) !== f.rightVersion
          )
            throw Error("Contact changed");
        }
        decide(s, this.actor, f);
        break;
      }
      case "verify":
        await runVerification(ids, this.actor, s);
        if (this.s !== before) throw Error("Phone changed");
        break;
      default: {
        const c = s.contacts.find((r) => r.id === f.id)!;
        check(c);
        edit(s, this.actor, f);
        c.updated_at = now();
        break;
      }
    }
    for (const key of Object.keys(s) as (keyof State)[]) {
      const prior = new Map(before[key].map((r) => [r.id, r]));
      for (const r of s[key]) {
        const old = prior.get(r.id);
        if (JSON.stringify(old) === JSON.stringify(r)) continue;
        if (old)
          r.updated_at = new Date(
            Math.max(Date.now(), Date.parse(version(old)) + 1),
          ).toISOString();
        this.record(key, r, old);
      }
    }
    this.db.state = s;
  }
  async export(f: Fields, fields: Fields, columns: string[]) {
    const body = exportList(
      this.s,
      this.actor,
      f,
      fields,
      columns,
      this.filtered(f),
    );
    this.record("export_logs", this.s.export_logs.at(-1)!);
    return body;
  }
}
