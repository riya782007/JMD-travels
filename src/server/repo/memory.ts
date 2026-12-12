import { empty, type State, type Actor, type Audit } from "../../domain/model";
import { changes, type Repo } from "./types";
export const store = () => ({
  state: empty(),
  audit: [] as Audit[],
  version: 0,
});
export class MemoryRepo implements Repo {
  state: State;
  private version: number;
  constructor(
    public actor: Actor,
    private db = store(),
  ) {
    this.state = structuredClone(db.state);
    this.version = db.version;
  }
  async audit() {
    return this.actor.role === "owner" ? structuredClone(this.db.audit) : [];
  }
  async save() {
    if (this.version !== this.db.version)
      throw Error("Workspace changed. Reload and retry.");
    const { additions, edits } = changes(this.db.state, this.state);
    for (const [action, delta] of Object.entries({
      INSERT: additions,
      UPDATE: edits,
    })) {
      for (const [entity, rows] of Object.entries(delta)) {
        if (!rows.length) continue;
        const prior = new Map(
          this.db.state[entity as keyof State].map((r) => [r.id, r]),
        );
        for (const after of rows)
          this.db.audit.push({
            actor: this.actor.id,
            action,
            entity,
            entity_id: after.id,
            before: prior.get(after.id) ?? null,
            after: structuredClone(after),
            at: new Date().toISOString(),
          });
      }
    }
    this.db.state = structuredClone(this.state);
    this.version = ++this.db.version;
  }
}
