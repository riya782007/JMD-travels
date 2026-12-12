import { expect } from "vitest";
import { readFileSync } from "node:fs";
import { commit, preview, readCSV, suggest, row } from "../src/server/import";
import {
  edit,
  decide,
  exportList,
  runVerification,
} from "../src/server/actions";
import { MockProvider } from "../src/server/verification/mock";
import { NoopProvider } from "../src/server/verification/noop";
import { profiles } from "../src/domain/model";
import { eligibility, filterContacts, gaps } from "../src/domain/audience";
import type { Repo } from "../src/server/repo/types";
export const file = readCSV(
  readFileSync("tests/fixtures/legacy_contacts_synthetic.csv"),
);
export const mapping = Object.fromEntries(
  file.headers.map((h) => [h, suggest(h)]),
);
export async function flow(repo: Repo) {
  const actor = repo.actor,
    staff = { ...actor, role: "staff" as const };
  const count = repo.state.contacts.length;
  const items = preview(file.rows, mapping, "IN");
  expect(repo.state.contacts).toHaveLength(count);
  expect(items).toHaveLength(40);
  const b = commit(
    repo.state,
    actor,
    items,
    mapping,
    "IN",
    "fixture.csv",
    file.hash,
    true,
  );
  await repo.save();
  const s = repo.state;
  expect(s.contacts).toHaveLength(count + 40);
  expect(
    s.import_rows.find((r) => r.batch_id === b.id && r.row_number === 2)?.raw
      .Agent,
  ).toBe("Synthetic agent 0");
  expect(() =>
    commit(s, actor, items, mapping, "IN", "fixture.csv", file.hash),
  ).toThrow(/Repeated/);
  const ids = items.map((i) => i.id);
  const pairs = s.duplicate_candidates.filter(
    (d) => ids.includes(d.contact_a) && ids.includes(d.contact_b),
  );
  expect(pairs).toHaveLength(7);
  const family = pairs.find((d) =>
    [d.contact_a, d.contact_b].includes(ids[11]),
  )!;
  decide(s, staff, { id: family.id, status: "shared_number" });
  expect(
    s.contact_phones.filter((p) => p.is_shared && ids.includes(p.contact_id)),
  ).toHaveLength(2);
  const p = s.contact_phones.find((p) => p.contact_id === ids[9])!;
  expect(p).toMatchObject({
    network_status: "not_checked",
    identity_status: "unknown",
  });
  const f = { id: ids[9], action: "network", phone: p.id, status: "active" };
  expect(() => edit(s, actor, f)).toThrow();
  edit(s, actor, { ...f, evidence: "Synthetic check" });
  expect(p.network_checked_at).toBeTruthy();
  await runVerification([p.id], actor, s, new NoopProvider());
  expect(p.network_status).toBe("active");
  await expect(
    runVerification([p.id], staff, s, new MockProvider()),
  ).rejects.toThrow();
  await runVerification([p.id], actor, s, new MockProvider());
  expect(
    s.verification_results.some(
      (v) => v.phone_id === p.id && v.evidence.startsWith("SIMULATED"),
    ),
  ).toBe(true);
  const exportFields = { channel: "whatsapp", purpose: "Synthetic review" };
  expect(() => exportList(s, staff, {}, exportFields, [])).toThrow();
  expect(() =>
    exportList(s, actor, {}, { ...exportFields, purpose: " " }, []),
  ).toThrow();
  const body = exportList(s, actor, {}, exportFields, ["display_name"]);
  expect(body).toContain("Test Traveller 9");
  expect(body).not.toContain("Test Traveller 7");
  expect(
    s.export_logs.at(-1)?.excluded_counts["consent unknown"],
  ).toBeGreaterThan(0);
  edit(s, actor, {
    id: ids[9],
    action: "consent",
    channel: "whatsapp",
    status: "opted_out",
    source: "Demo",
    evidence: "STOP",
  });
  const opted = profiles(s).find((c) => c.id === ids[9])!;
  expect(opted.events).toHaveLength(2);
  expect(eligibility(opted, "whatsapp").reasons).toContain("opted out");
  const filter = { whatsapp: "unknown" },
    segment = {
      ...row(),
      name: "Test segment",
      filter,
      archived: false,
      created_by: actor.id,
    };
  s.segments.push(segment);
  await repo.save();
  const saved = repo.state.segments.find((v) => v.id === segment.id)!;
  expect(gaps(filterContacts(profiles(repo.state), saved.filter))).toEqual(
    gaps(filterContacts(profiles(s), filter)),
  );
  const pair = pairs.find((d) => d !== family)!;
  const decision = { id: pair.id, status: "merged", city: "right" };
  expect(() => decide(repo.state, staff, decision)).toThrow();
  repo.state.travel_history.push({
    ...row(),
    contact_id: pair.contact_b,
    destination: "Test trip",
    provenance: "staff_entry",
  });
  edit(repo.state, actor, {
    action: "consent",
    id: pair.contact_b,
    channel: "sms",
    status: "opted_out",
    source: "Demo",
    evidence: "STOP",
  });
  await repo.save();
  const city = repo.state.contacts.find((c) => c.id === pair.contact_b)!.city;
  decide(repo.state, actor, decision);
  await repo.save();
  expect(repo.state.contacts.find((c) => c.id === pair.contact_a)?.city).toBe(
    city,
  );
  expect(
    repo.state.contacts.find((c) => c.id === pair.contact_b)?.archived_reason,
  ).toBe("merged into " + pair.contact_a);
  expect(
    repo.state.travel_history.some((t) => t.contact_id === pair.contact_a),
  ).toBe(true);
  expect(
    repo.state.consent_events.some(
      (t) => t.contact_id === pair.contact_a && t.channel === "sms",
    ),
  ).toBe(true);
  const audit = await repo.audit();
  expect(
    audit.some((r) => r.entity_id === pair.contact_b && r.before && r.after),
  ).toBe(true);
  expect(audit.some((r) => r.entity === "verification_results")).toBe(true);
  repo.state.contacts.pop();
  await expect(repo.save()).rejects.toThrow("Deletes forbidden");
}
