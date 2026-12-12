import { z } from "zod";
export function localHost(host: string) {
  return /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(host);
}
export function config(env: Record<string, string | undefined> = process.env) {
  const backend = z
    .enum(["memory", "supabase"])
    .default("supabase")
    .parse(env.DATA_BACKEND);
  if (backend === "memory") return { backend, url: "", key: "" };
  const url = z
    .url()
    .refine((value) => {
      const u = new URL(value);
      return (
        !u.username &&
        !u.password &&
        u.origin === value.replace(/\/$/, "") &&
        (u.protocol === "https:" ||
          (env.NODE_ENV !== "production" &&
            u.protocol === "http:" &&
            ["localhost", "127.0.0.1"].includes(u.hostname)))
      );
    }, "SUPABASE_URL requires an HTTPS origin. HTTP localhost is allowed only outside production.")
    .safeParse(env.SUPABASE_URL);
  if (!url.success)
    throw Error(
      "Invalid SUPABASE_URL. Use HTTPS, or HTTP localhost outside production.",
    );
  return {
    backend,
    url: new URL(url.data).origin,
    key: z
      .string()
      .min(1, "Missing SUPABASE_ANON_KEY")
      .parse(env.SUPABASE_ANON_KEY),
  };
}
export function cookieOptions(host: string) {
  return {
    httpOnly: true,
    sameSite: "strict" as const,
    secure: !localHost(host),
    path: "/",
    maxAge: 86400 * 7,
  };
}
export class Attempts {
  private failures = new Map<string, number[]>();
  async tryLogin(
    email: string,
    ip: string,
    check: () => Promise<boolean>,
    time = Date.now(),
  ) {
    const keys = ["email:" + email.trim().toLowerCase(), "ip:" + ip];
    for (const [key, values] of this.failures) {
      const active = values.filter((v) => v > time - 900000);
      if (!active.length) this.failures.delete(key);
      else this.failures.set(key, active);
    }
    if (keys.some((k) => (this.failures.get(k)?.length ?? 0) >= 5))
      return false;
    // Reserve before awaiting authentication so concurrent attempts count.
    for (const k of keys)
      this.failures.set(k, [...(this.failures.get(k) ?? []), time]);
    if (!(await check())) return false;
    for (const k of keys) {
      const values = this.failures.get(k);
      if (values?.includes(time)) values.splice(values.indexOf(time), 1);
    }
    return true;
  }
}
