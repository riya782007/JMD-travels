"use server";
import { session } from "@/server/session";
import { record, type Operation } from "./operations";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
export async function save(op: Operation, _state: string, data: FormData) {
  const db = await session();
  if (!db || db.actor.role !== "owner") return "Sign in as an owner.";
  const f = Object.fromEntries(data) as Record<string, string>;
  let target = "";
  try {
    const r = await record(db, op, f);
    if (op === "group") target = "/retention?group=" + r.id;
    if (op === "lead")
      target =
        (f.view === "bookings" ? "/bookings" : "/pipeline") + "?saved=" + r.id;
    if (op === "campaign") target = "/campaigns?saved=" + r.id;
    if (op === "creative") target = "/creative?id=" + r.id;
  } catch (e) {
    return e instanceof Error && e.message.startsWith("Check: ")
      ? e.message.slice(7)
      : "Could not save. Check the latest record and try again.";
  }
  revalidatePath("/", "layout");
  if (target) redirect(target);
  return "Saved";
}
