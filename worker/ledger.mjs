import {
  writeFileSync,
  existsSync,
  readFileSync,
  readdirSync,
  unlinkSync,
} from "node:fs";
import { join } from "node:path";

// One durable directory per billing account. Only one reservation at a time.
// A crash leaves the lock for operator review. Never expire locks on a timer.
export function reserve(dir, id, cost, limit, fresh) {
  const lock = join(dir, "reserve.lock");
  writeFileSync(lock, id, { flag: "wx", mode: 0o600 });
  try {
    if (!Number.isFinite(limit) || !Number.isFinite(cost) || cost <= 0)
      throw Error("Invalid estimate or cap");
    const date = new Date().toISOString().slice(0, 10);
    const path = join(dir, id + ".cost");
    const read = (p) => JSON.parse(readFileSync(p, "utf8"));
    if (existsSync(path)) {
      if (read(path).cost !== cost) throw Error("Cost changed");
      return read(path).date;
    }
    const used = readdirSync(dir)
      .filter((f) => f.endsWith(".cost"))
      .map((f) => read(join(dir, f)))
      .filter((r) => r.date === date)
      .reduce((total, r) => total + r.cost, 0);
    if (!fresh || !(used + cost <= limit))
      throw Error("Review ledger and daily limit");
    writeFileSync(path, JSON.stringify({ date, cost }), {
      flag: "wx",
      mode: 0o600,
    });
    return date;
  } finally {
    unlinkSync(lock);
  }
}

export function claim(key, date) {
  if (new Date().toISOString().slice(0, 10) !== date)
    throw Error("Reservation expired");
  writeFileSync(key + ".submitted", "1", { flag: "wx", mode: 0o600 });
}
