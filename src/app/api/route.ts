import { NextRequest, NextResponse } from "next/server";
import { login, logout, session } from "@/server/session";
import {
  commit,
  fields,
  preview,
  readCSV,
  row,
  suggest,
} from "@/server/import";
import {
  decide,
  edit,
  exportList,
  required,
  runVerification,
} from "@/server/actions";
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
    const { state: s, actor: a } = repo;
    let path = "/contacts";
    const filter = Object.fromEntries(new URLSearchParams(f.filter));
    switch (f.action) {
      case "map":
      case "preview":
      case "commit": {
        const file = data.get("file");
        if (
          !(file instanceof File) ||
          !file.name.toLowerCase().endsWith(".csv")
        )
          return fail("Choose a UTF-8 CSV file");
        if (file.size > 5242880) return fail("Maximum file size is 5 MB");
        const { headers, hash, rows } = readCSV(
          new Uint8Array(await file.arrayBuffer()),
        );
        const repeated = s.import_batches.some((b) => b.file_sha256 === hash);
        if (f.action === "map")
          return NextResponse.json({
            headers,
            mapping: headers.map(suggest),
            repeated,
            count: rows.length,
          });
        const mapping = Object.fromEntries(
          headers.map((h, i) => [h, f["column" + i] || ""]),
        );
        const items = preview(
          f.action === "preview" ? rows.slice(0, 50) : rows,
          mapping,
          f.country,
        );
        if (f.action === "preview")
          return NextResponse.json({
            items: items.slice(0, 50).map((i) => ({
              values: i.values,
              consent: i.events.map((e) => e.channel + " " + e.status),
              numbers: i.phones.map((p) => p.e164 ?? p.format_status),
              email: i.mail.normalized,
              issues: i.issues,
              row: i.row_number,
            })),
            repeated,
          });
        const batch = commit(
          s,
          a,
          items,
          mapping,
          f.country,
          file.name,
          hash,
          !!f.confirm,
        );
        await repo.save();
        return NextResponse.json({ path: "/import?batch=" + batch.id });
      }
      case "errors":
        return download(
          csv(
            ["row", "column", "raw", "issue"],
            s.import_rows
              .filter((i) => i.batch_id === f.id)
              .flatMap((i) =>
                i.issues.map((issue) => ({
                  ...issue,
                  row: String(i.row_number),
                })),
              ),
          ),
          "issues",
        );
      case "new": {
        const mapping = Object.fromEntries(fields.map((k) => [k, k]));
        const items = preview(
          [Object.fromEntries(fields.map((k) => [k, f[k] || ""]))],
          mapping,
          "IN",
        );
        if (items[0].failed) return fail("Enter contact information");
        commit(s, a, items, mapping, "IN", "Manual entry", "");
        path += "/" + items[0].id;
        break;
      }
      case "segment": {
        const item = {
          ...row(),
          name: required(f.name),
          filter,
          archived: false,
          created_by: a.id,
        };
        s.segments.push(item);
        path = "/segments";
        break;
      }
      case "rename":
      case "retire": {
        const item = s.segments.find((v) => v.id === f.id);
        if (!item) return fail("Unknown segment");
        if (f.action === "rename") item.name = required(f.name);
        else item.archived = true;
        path = "/segments";
        break;
      }
      case "export": {
        const body = exportList(
          s,
          a,
          filter,
          f,
          data.getAll("columns").map(String),
        );
        await repo.save();
        return download(body, "contacts");
      }
      case "verify":
        await runVerification(data.getAll("phones").map(String), a, s);
        path += "?" + new URLSearchParams(filter);
        break;
      case "decide":
        decide(s, a, f);
        path = "/review/duplicates";
        break;
      default:
        edit(s, a, f);
        path += "/" + encodeURIComponent(f.id);
    }
    await repo.save();
    return go(path);
  } catch (e) {
    const message =
      e instanceof z.ZodError
        ? "Check required fields and allowed values."
        : e instanceof Error
          ? e.message
          : "Request failed";
    return fail(
      /^(Choose|Maximum|Include|Malformed|Use unique|Map at|Too many|Repeated|Workspace changed|Owner required|Select 1|Review already|Restore archived|No common|Ambiguous|Check required)/.test(
        message,
      )
        ? message
        : "Could not save. Check fields, permissions and connection.",
    );
  }
}
