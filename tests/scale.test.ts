import { test } from "vitest";
import { MemoryRepo } from "../src/server/repo/memory";
import { benchmark } from "./scale";
test(
  "finding 1 · 20,000 synthetic rows",
  () => benchmark(new MemoryRepo({ id: "owner", role: "owner" })),
  120000,
);
