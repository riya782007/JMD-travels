import { expect } from "vitest";
import type { Repo } from "../src/server/repo/types";
import { chunk } from "./flows";
import { readCSV } from "../src/server/import";
export async function benchmark(repo: Repo) {
  const label = "TestScale" + crypto.randomUUID().slice(0, 6);
  const file = Buffer.from(
    "Name,Phone,City,Agent\n" +
      Array.from({ length: 20000 }, (_, i) =>
        [
          label + i,
          "+91987650" + String(i % 10000).padStart(4, "0"),
          i % 2 ? "Demo East" : "Demo West",
          "Synthetic",
        ].join(","),
      ).join("\n"),
  );
  const bytes = (v: unknown) => Buffer.byteLength(JSON.stringify(v));
  const start = performance.now();
  const { hash, rows } = readCSV(file);
  const data = chunk(rows, hash);
  const preview = performance.now() - start;
  let largest = 0,
    maxChunk = 0;
  for (let offset = 0; offset < rows.length; offset += 500) {
    const part = {
      ...data,
      offset,
      items: data.items
        .slice(offset, offset + 500)
        .map((r, i) => ({ ...r, row_number: i + 2 })),
    };
    largest = Math.max(largest, bytes(part));
    const tick = performance.now();
    await repo.commit(part);
    maxChunk = Math.max(maxChunk, performance.now() - tick);
  }
  const commit = performance.now() - start - preview;
  const times: number[] = [];
  let payload = 0,
    id = "";
  for (let i = 1; i <= 20; i++) {
    const tick = performance.now();
    const page = await repo.list(
      { city: "Demo East", lifecycle: "active", q: label },
      i,
    );
    times.push(performance.now() - tick);
    expect(page.total).toBe(10000);
    expect(page.list).toHaveLength(50);
    payload = Math.max(payload, bytes(page));
    id = page.list[0].id;
  }
  const p95 = times.sort((a, b) => a - b)[18];
  const tick = performance.now(),
    contact = await repo.profile(id),
    t2 = performance.now(),
    review = await repo.review(1),
    t3 = performance.now();
  const result = await repo.export(
    { q: label },
    { purpose: "Synthetic scale", channel: "all" },
    ["display_name"],
  );
  const end = performance.now();
  console.log(
    "SCALE",
    JSON.stringify({
      preview,
      commit,
      maxChunk,
      p95,
      profile: t2 - tick,
      review: t3 - t2,
      export: end - t3,
      file: file.length,
      largest,
      payload,
      profileBytes: bytes(contact),
      reviewBytes: bytes(review),
      exportBytes: Buffer.byteLength(result),
    }),
  );
  expect(result.split("\n")).toHaveLength(10001);
  expect(payload).toBeLessThan(300000);
  expect(p95).toBeLessThan(500);
}
