import { createServerClient } from "@supabase/ssr";
import { Attempts, config, cookieOptions } from "./security";
import { headers, cookies } from "next/headers";
import { MemoryRepo, store } from "./repo/memory";
import { SupabaseRepo } from "./repo/supabase";
import type { Actor } from "../domain/model";
import type { Repo } from "./repo/types";
const globals = globalThis as typeof globalThis & {
  jmd?: {
    attempts: Attempts;
    sessions: Map<string, { actor: Actor; expires: number }>;
    db: ReturnType<typeof store>;
    ready?: Promise<void>;
  };
};
const local: NonNullable<typeof globals.jmd> = (globals.jmd ??= {
  attempts: new Attempts(),
  sessions: new Map(),
  db: store(),
});
export const memory = process.env.DATA_BACKEND === "memory";

export async function server(writable = false) {
  const jar = await cookies(),
    { url, key } = config();
  const policyCookie = cookieOptions((await headers()).get("host") || "");
  return createServerClient(url, key, {
    cookieOptions: policyCookie,
    cookies: {
      getAll: () => jar.getAll(),
      setAll(values) {
        if (writable)
          for (const { name, value, options } of values)
            jar.set(name, value, {
              ...options,
              ...policyCookie,
              maxAge: options.maxAge === 0 ? 0 : policyCookie.maxAge,
            });
      },
    },
  });
}
export async function login(email: string, password: string) {
  const h = await headers();
  const ip =
    h.get("x-real-ip") ||
    h.get("x-forwarded-for")?.split(",").at(-1)?.trim() ||
    "local";
  return local.attempts.tryLogin(email || "", ip, async () => {
    if (!email || !password) return false;
    if (!memory)
      return !!(
        await (await server(true)).auth.signInWithPassword({ email, password })
      ).data.user;
    for (const role of ["owner", "staff"] as const) {
      const key = role.toUpperCase();
      if (
        email === process.env[key + "_EMAIL"] &&
        password === process.env[key + "_PASSWORD"]
      ) {
        const token = crypto.randomUUID(),
          options = cookieOptions(h.get("host") || "");
        local.sessions.set(token, {
          actor: { role, id: role },
          expires: Date.now() + options.maxAge * 1000,
        });
        (await cookies()).set("jmd", token, options);
        return true;
      }
    }
    return false;
  });
}
export async function logout() {
  if (!memory) {
    await (await server(true)).auth.signOut({ scope: "local" });
    return;
  }
  const jar = await cookies();
  local.sessions.delete(jar.get("jmd")?.value || "");
  jar.delete("jmd");
}
export async function session(): Promise<Repo | null> {
  if (memory) {
    if (process.env.JMD_WORKSPACE === "synthetic") {
      local.ready ??= import("./demo").then(({ seedConsole }) =>
        seedConsole(new MemoryRepo({ role: "owner", id: "owner" }, local.db)),
      );
      await local.ready;
    }
    const s = local.sessions.get((await cookies()).get("jmd")?.value || "");
    return s && s.expires > Date.now()
      ? new MemoryRepo(s.actor, local.db)
      : null;
  }
  const db = await server();
  const { data } = await db.auth.getUser();
  return data.user ? SupabaseRepo.open(db, data.user.id) : null;
}
