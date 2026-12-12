import { test, expect } from "vitest";
import { Attempts, config, cookieOptions } from "../src/server/security";
test("finding 2 · validate hosted origin and reject nonlocal cleartext", () => {
  const env = {
    SUPABASE_ANON_KEY: "test",
    SUPABASE_URL: "http://localhost:54321",
  };
  expect(config(env).url).toBe(env.SUPABASE_URL);
  expect(() => config({ ...env, NODE_ENV: "production" })).toThrow(
    /SUPABASE_URL/,
  );
  expect(() =>
    config({ ...env, SUPABASE_URL: "http://example.test" }),
  ).toThrow();
  expect(config({ ...env, SUPABASE_URL: "https://db.example.test" }).url).toBe(
    "https://db.example.test",
  );
});
test("finding 7 · secure cookies and separate email and IP throttles", async () => {
  expect(cookieOptions("example.test")).toMatchObject({
    secure: true,
    httpOnly: true,
    sameSite: "strict",
  });
  const a = new Attempts();
  for (let i = 0; i < 5; i++)
    await a.tryLogin("Test", "local", async () => false, 0);
  expect(await a.tryLogin("test", "other", async () => true, 10)).toBe(false);
  expect(await a.tryLogin("other", "local", async () => true, 10)).toBe(false);
  expect(await a.tryLogin("test", "local", async () => true, 900001)).toBe(
    true,
  );
});
