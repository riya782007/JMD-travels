import {
  empty,
  type Row,
  type State,
  type Audit,
  type Actor,
} from "../../domain/model";
export interface Repo {
  actor: Actor;
  state: State;
  save(): Promise<void>;
  audit(): Promise<Audit[]>;
}
export function changes(original: State, state: State) {
  const additions: Record<string, Row[]> = {},
    edits: Record<string, Row[]> = {};
  for (const k of Object.keys(empty()) as (keyof State)[]) {
    const before = new Map(original[k].map((r) => [r.id, JSON.stringify(r)]));
    additions[k] = [];
    edits[k] = [];
    for (const r of state[k]) {
      if (!before.has(r.id)) additions[k].push(r);
      else if (before.get(r.id) !== JSON.stringify(r)) edits[k].push(r);
      before.delete(r.id);
    }
    if (before.size) throw Error("Deletes forbidden");
  }
  return { additions, edits };
}
