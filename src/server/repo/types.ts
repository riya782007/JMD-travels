import type { Batch, EventRow } from "@/console/intelligence";
import type { State, Actor, Audit, Profile, Fields } from "../../domain/model";
import type { Chunk } from "../import";
export type Directory = {
  total: number;
  list: Profile[];
  gaps: Record<string, number>;
};
export type Summary = {
  batch: State["import_batches"][number];
  attached: number;
  review: number;
};
export type Repo = {
  manualId(id: string): Promise<string>;
  actor: Actor;
  journal(): Promise<EventRow[]>;
  append(row: EventRow): Promise<void>;
  batches(): Promise<Batch[]>;
  customers(): Promise<Profile[]>;

  list(f: Fields, page: number): Promise<Directory>;
  profile(id: string): Promise<State>;
  review(page: number): Promise<{ state: State; total: number }>;
  audit(id: string, page: number): Promise<Audit[]>;
  segments(): Promise<State["segments"]>;
  exists(hash: string): Promise<boolean>;
  commit(chunk: Chunk): Promise<string>;
  batch(id: string): Promise<Summary | undefined>;
  issues(id: string): Promise<Fields[]>;
  mutate(f: Fields, ids?: string[]): Promise<void>;
  audience(f: Fields): Promise<Profile[]>;
  export(f: Fields, fields: Fields, columns: string[]): Promise<string>;
};
export const version = (r: { updated_at?: string; created_at: string }) =>
  r.updated_at ?? r.created_at;
export function issues(
  rows: Pick<State["import_rows"][number], "issues" | "row_number">[],
) {
  return rows.flatMap((r) =>
    r.issues.map((i) => ({ ...i, row: String(r.row_number) })),
  );
}
