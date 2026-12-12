import { vi } from "vitest";
import { expect } from "vitest";
import { readFileSync } from "node:fs";
import {
  preview,
  readCSV,
  suggest,
  row,
  type Chunk,
} from "../src/server/import";
import { profiles, type Fields } from "../src/domain/model";
import { audience } from "../src/domain/audience";
import { version, type Repo } from "../src/server/repo/types";
export const file = readCSV(
  readFileSync("tests/fixtures/legacy_contacts_synthetic.csv"),
);
export const mapping = Object.fromEntries(
  file.headers.map((h) => [h, suggest(h)]),
);
export function chunk(
  rows: Fields[],
  hash = crypto.randomUUID() as string,
): Chunk {
  const mapping = Object.fromEntries(
    Object.keys(rows[0]).map((k) => [k, suggest(k)]),
  );
  return {
    id: row().id,
    name: "synthetic.csv",
    country: "IN",
    offset: 0,
    total: rows.length,
    items: preview(rows, mapping, "IN"),
    hash,
    mapping,
    confirmed: false,
  };
}
export async function flow(repo: Repo) {
  const prefix = "Test " + crypto.randomUUID().slice(0, 8);
  const city = prefix;
  const input = chunk(
    ["A", "B", "C", "D", "E", "F"].map((n, i) => ({
      Name: prefix + n,
      City: city,
      Phone:
        "+91 98765 0" + ["1001", "1002", "1003", "1003", "1004", "1004"][i],
      Email: i < 2 ? prefix.slice(5) + "@example.test" : "",
      Consent: i === 0 ? "STOP" : i === 1 ? "whatsapp opted_in: demo" : "",
      Agent: "Synthetic",
    })),
  );
  await repo.commit(input);
  await repo.commit(input);
  expect((await repo.batch(input.id))?.batch.row_count).toBe(6);
  await expect(repo.commit({ ...input, id: row().id })).rejects.toThrow(
    /Repeated/,
  );
  const list = await repo.list({ city }, 1);
  expect(list.total).toBe(6);
  const get = async (id: string) => profiles(await repo.profile(id))[0];
  const [a, b, c, d, e, f] = list.list;
  const action = async (id: string, fields: Fields) => {
    const contact = await get(id);
    await repo.mutate({
      id,
      expected: version(contact),
      phone: contact.phones[0].id,
      channel: "whatsapp",
      source: "demo",
      evidence: "Synthetic evidence",
      ...fields,
    });
  };
  expect((await repo.profile(a.id)).import_rows[0].raw.Agent).toBe("Synthetic");
  expect(
    audience(await repo.audience({ city }), "whatsapp").counts[
      "imported consent not yet reviewed"
    ],
  ).toBe(1);
  await action(b.id, { action: "confirm", event: b.events[0].id });
  const merge = async (x: string, y: string) => {
    const state = (await repo.review(1)).state;
    const pair = state.duplicate_candidates.find(
      (r) => [x, y].includes(r.contact_a) && [x, y].includes(r.contact_b),
    )!;
    const left = await get(pair.contact_a),
      right = await get(pair.contact_b);
    await repo.mutate({
      action: "decide",
      id: pair.id,
      expected: version(pair),
      status: "merged",
      leftVersion: version(left),
      rightVersion: version(right),
      display_name: "right",
    });
    const survivor = await get(left.id);
    expect(survivor.display_name).toBe(right.display_name);
    expect((await get(right.id)).archived_reason).toBe(
      "merged into " + left.id,
    );
    expect(
      (await repo.audit(right.id, 1)).some((r) => r.before && r.after),
    ).toBe(true);
    return survivor;
  };
  const merged = await merge(a.id, b.id);
  expect(merged.emails).toHaveLength(1);
  const download = () =>
    repo.export(
      { city },
      { channel: "whatsapp", purpose: "Synthetic review" },
      ["display_name"],
    );
  const csv = await download();
  expect(csv).toContain("+919876501002");
  expect(csv).not.toContain("+919876501001");
  for (const id of [c.id, d.id])
    await action(id, { action: "consent", status: "opted_in" });
  expect((await download()).match(/\+919876501003,/g)).toHaveLength(1);
  await action(c.id, { action: "consent", status: "opted_out" });
  expect(await download()).not.toContain("+919876501003");
  expect(
    audience(await repo.audience({ q: d.display_name }), "whatsapp").counts[
      "shared number opted out"
    ],
  ).toBe(1);
  await action(d.id, { action: "consent", status: "opted_in" });
  const phoneIds = [c.phones[0].id, d.phones[0].id];
  vi.stubEnv("VERIFICATION_PROVIDER", "mock");
  try {
    await repo.mutate({ action: "verify" }, phoneIds);
  } finally {
    vi.unstubAllEnvs();
  }
  const same = await merge(c.id, d.id);
  const history = (await repo.profile(same.id)).verification_results;
  expect(history).toHaveLength(2);
  expect(history.every((v) => v.phone_id === same.phones[0].id)).toBe(true);
  expect(same.phones).toHaveLength(1);
  expect(same.events.length).toBeGreaterThanOrEqual(4);
  expect(await download()).not.toContain("+919876501003");
  const pair = (await repo.review(1)).state.duplicate_candidates.find((r) =>
    [e.id, f.id].includes(r.contact_a),
  )!;
  await repo.mutate({
    action: "decide",
    id: pair.id,
    expected: version(pair),
    status: "shared_number",
  });
  for (const id of [e.id, f.id])
    expect((await get(id)).phones[0].is_shared).toBe(true);
  await action(e.id, { action: "network", status: "active" });
  expect((await get(e.id)).phones[0].network_checked_at).toBeTruthy();
  const all = await repo.export(
    { city },
    { channel: "all", purpose: "Synthetic audit" },
    [],
  );
  expect(all).toContain("do_not_contact");
  expect(all).toContain("identity_status");
  const attach = chunk([
    {
      Name: e.display_name,
      Phone: "+919876501004",
      Email: "demo@example.test",
    },
  ]);
  await repo.commit(attach);
  expect((await repo.batch(attach.id))?.attached).toBe(1);
}
