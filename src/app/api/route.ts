import { NextRequest, NextResponse } from "next/server";
import { login, logout, session } from "@/server/session";
import { fields, preview, row } from "@/server/import";
import { csv } from "@/domain/audience";
import type { Fields } from "@/domain/model";
import { z } from "zod";
function download(body: string, name: string) {
  return new Response("\uFEFF" + body, {
    headers: {
      "Content-Type": "text/csv;charset=utf-8",
      "Content-Disposition": 'attachment; filename="' + name + '.csv"',
      "Cache-Control": "no-store",
    },
  });
}
export async function POST(req: NextRequest) {
  if (
    !req.headers.get("origin")?.match(/^https?:/i) ||
    new URL(req.headers.get("origin")!).host !== req.headers.get("host")
  )
    return new Response("Forbidden", { status: 403 });
  const go = (path: string) =>
    new NextResponse(null, { status: 303, headers: { Location: path } });
  const json = req.headers.get("accept") === "application/json";
  function fail(message: string) {
    return json
      ? NextResponse.json({ error: message }, { status: 400 })
      : new Response(message, {
          status: 400,
          headers: { "Content-Type": "text/plain;charset=utf-8" },
        });
  }
  if (Number(req.headers.get("content-length")) > 6 * 1024 * 1024)
    return fail("Maximum file size is 5 MB");
  try {
    const data = await req.formData();
    const f = Object.fromEntries(
      [...data].filter(([, v]) => typeof v === "string"),
    ) as Fields;
    if (f.action === "login")
      return go(
        (await login(f.email, f.password)) ? "/contacts" : "/login?error=1",
      );
    if (f.action === "logout") {
      await logout();
      return go("/login");
    }
    const repo = await session();
    if (!repo) return json ? fail("Sign in again") : go("/login");

    const filter = Object.fromEntries(new URLSearchParams(f.filter));
    if (f.action === "map")
      return NextResponse.json({ repeated: await repo.exists(f.hash) });
    if (f.action === "preview" || f.action === "commit") {
      const rows = z
        .array(z.record(z.string(), z.string()))
        .min(1)
        .max(500)
        .parse(JSON.parse(f.rows));
      const mapping = z
        .record(z.string(), z.string())
        .parse(JSON.parse(f.mapping));
      const items = preview(rows, mapping, f.country);
      if (f.action === "preview")
        return NextResponse.json({
          items: items.map((i) => ({
            values: i.values,
            consent: i.events.map(
              (e) =>
                e.channel +
                " " +
                (e.status === "opted_in" ? "pending review" : e.status),
            ),
            numbers: i.phones.map((p) => p.e164 ?? p.format_status),
            email: i.mail.normalized,
            issues: i.issues,
            row: i.row_number,
          })),
        });
      const total = z.coerce.number().int().min(1).max(20000).parse(f.total),
        offset = z.coerce.number().int().nonnegative().parse(f.offset);
      if (offset + rows.length > total) return fail("Invalid chunk");
      const id = await repo.commit({
        items,
        mapping,
        country: f.country,
        name: f.name,
        hash: z
          .string()
          .regex(/^[a-f0-9]{64}$/)
          .parse(f.hash),
        id: z.uuid().parse(f.id),
        offset,
        total,
        confirmed: f.confirm === "on",
      });
      return NextResponse.json({ id });
    }
    if (f.action === "errors")
      return download(
        csv(["row", "column", "raw", "issue"], await repo.issues(f.id)),
        "issues",
      );
    if (f.action === "new") {
      const mapping = Object.fromEntries(fields.map((k) => [k, k]));
      const items = preview(
        [Object.fromEntries(fields.map((k) => [k, f[k] || ""]))],
        mapping,
        "IN",
      );
      if (items[0].failed) return fail("Enter contact information");
      const batch = await repo.commit({
        items,
        mapping,
        country: "IN",
        name: "Manual entry",
        hash: "",
        id: row().id,
        offset: 0,
        total: 1,
        confirmed: false,
      });
      return go("/contacts/" + (await repo.manualId(batch)));
    }
    if (f.action === "export")
      return download(
        await repo.export(filter, f, data.getAll("columns").map(String)),
        "contacts",
      );
    await repo.mutate(f, data.getAll("phones").map(String));
    if (["segment", "rename", "retire"].includes(f.action))
      return go("/segments");
    if (f.action === "decide") return go("/review/duplicates");
    if (f.action === "verify")
      return go("/contacts?" + new URLSearchParams(filter));
    return go("/contacts/" + encodeURIComponent(f.id));
  } catch (e) {
    const message =
      e instanceof z.ZodError
        ? "Check required fields and allowed values."
        : e instanceof Error
          ? e.message
          : "Request failed";
    return fail(
      /^(Contact changed|Choose|Maximum|Include|Malformed|Use unique|Map at|Too many|Repeated|Workspace changed|Owner required|Select 1|Review already|Restore archived|No common|Ambiguous|Check required)/.test(
        message,
      )
        ? message
        : "Could not save. Check fields, permissions and connection.",
    );
  }
}
