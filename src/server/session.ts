import { cookies } from "next/headers";
import { MemoryRepo, store } from "./repo/memory";
import { SupabaseRepo, client } from "./repo/supabase";
import type { Actor } from "../domain/model";
import type { Repo } from "./repo/types";
const globals = globalThis as typeof globalThis & {
  jmd?: {
    sessions: Map<string, { actor: Actor; expires: number }>;
    db: ReturnType<typeof store>;
  };
};
const local = (globals.jmd ??= { sessions: new Map(), db: store() });
export const memory = process.env.DATA_BACKEND === "memory";
export async function login(email: string, password: string) {
  if (!password || !email) return false;
  let token = "";
  if (memory) {
    for (const role of ["owner", "staff"] as const) {
      const key = role.toUpperCase();
      if (
        email === process.env[key + "_EMAIL"] &&
        password === process.env[key + "_PASSWORD"]
      ) {
        token = crypto.randomUUID();
        local.sessions.set(token, {
          actor: { id: role, role },
          expires: Date.now() + 3600000,
        });
        break;
      }
    }
  } else {
    const { data } = await client().auth.signInWithPassword({
      email,
      password,
    });
    token = data.session?.access_token ?? "";
  }
  if (!token) return false;
  (await cookies()).set("jmd", token, {
    httpOnly: true,
    sameSite: "strict",
    path: "/",
    maxAge: 3600,
  });
  return true;
}
export async function logout() {
  const jar = await cookies();
  local.sessions.delete(jar.get("jmd")?.value ?? "");
  jar.delete("jmd");
}
export async function session(): Promise<Repo | null> {
  const token = (await cookies()).get("jmd")?.value;
  if (!token) return null;
  if (memory) {
    const s = local.sessions.get(token);
    return s && s.expires > Date.now()
      ? new MemoryRepo(s.actor, local.db)
      : null;
  }
  const db = client(token);
  const { data } = await db.auth.getUser(token);
  if (!data.user) return null;
  return SupabaseRepo.open(db, data.user.id);
}
