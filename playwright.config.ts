import { defineConfig } from "@playwright/test";
import { randomUUID } from "node:crypto";
const url = "http://127.0.0.1:3280";
process.env.OWNER_PASSWORD ??= randomUUID();
process.env.STAFF_PASSWORD ??= randomUUID();
export default defineConfig({
  testDir: "tests/e2e",
  workers: 1,
  timeout: 60000,
  use: {
    baseURL: url,
    viewport: { width: 1400, height: 910 },
    launchOptions: { executablePath: process.env.CHROMIUM_PATH },
  },
  webServer: {
    command: "pnpm exec next start -H 127.0.0.1 -p 3280",
    url: url + "/login",
    env: {
      DATA_BACKEND: "memory",
      VERIFICATION_PROVIDER: "noop",
      OWNER_EMAIL: "owner@example.test",
      STAFF_EMAIL: "staff@example.test",
      OWNER_PASSWORD: process.env.OWNER_PASSWORD,
      STAFF_PASSWORD: process.env.STAFF_PASSWORD,
    },
  },
});
