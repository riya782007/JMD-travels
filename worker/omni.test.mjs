import test from "node:test";
import assert from "node:assert/strict";
import { omniProvider } from "./omni.mjs";
test("submission uses video blocks only for approved media modes and never retries automatically", async () => {
  const requests = [];
  const provider = omniProvider(
    {
      interactions: {
        create: async (payload, options) => {
          requests.push([payload, options]);
          return { id: "ticket" };
        },
        get: async () => ({
          status: "completed",
          output_video: { data: "YQ==" },
        }),
      },
    },
    "fake",
  );
  for (const mode of ["Text to video", "Reference video", "Edit video"])
    await provider.submit(
      { mode, text: "sample", aspect: "9:16", resolution: "720" },
      "sample",
    );
  assert.deepEqual(
    requests.map(([r]) => r.generation_config.video_config.task),
    ["text_to_video", "reference_to_video", "edit"],
  );
  assert.deepEqual(
    requests.map(([r]) => r.input[0].type),
    ["text", "video", "video"],
  );
  assert.equal(requests[0][1].maxRetries, 0);
  assert.equal((await provider.check("ticket")).toString(), "a");
});
import { reserve, claim } from "./ledger.mjs";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
test("ledger prevents duplicate submissions and denies concurrent, stale, and over-budget requests", () => {
  const dir = mkdtempSync(join(tmpdir(), "jmd-test-"));
  try {
    const date = reserve(dir, "one", 3, 4, true);
    assert.equal(reserve(dir, "one", 3, 4, false), date);
    assert.throws(() => reserve(dir, "two", 2, 4, true));
    assert.throws(() => reserve(dir, "missing", 1, 4, false));
    assert.throws(() => reserve(dir, "one", 4, 4, false));
    const scene = join(dir, "one-0");
    assert.throws(() => claim(scene, "1997-01-01"));
    claim(scene, date);
    assert.throws(() => claim(scene, date));
    writeFileSync(join(dir, "reserve.lock"), "still working");
    assert.throws(() => reserve(dir, "other", 1, 4, true));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
