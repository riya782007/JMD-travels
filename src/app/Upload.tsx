"use client";
import { FileSpreadsheet, ArrowRight, Check } from "lucide-react";
import { useRouter } from "next/navigation";
import { openFile, suggest, type Source } from "@/domain/files";
import { useState } from "react";
import type { Details, Issue } from "@/domain/model";
import { dateText } from "@/domain/clean";
type Item = {
  row: number;
  values: Details;
  email: string;
  numbers: string[];
  consent: string[];
  issues: Issue[];
};
export default function Upload({
  countries,
  fields,
}: {
  countries: string[];
  fields: string[];
}) {
  const router = useRouter();
  const [source, setSource] = useState<Source>();
  const [sheetIndex, setSheetIndex] = useState(0);
  const [progress, setProgress] = useState(0);
  const [batch, setBatch] = useState("");
  const map = source?.read(sheetIndex);
  const [items, setItems] = useState<Item[]>();
  const [repeat, setRepeat] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  return (
    <section className="importer">
      <ol className="steps">
        {["Choose file", "Match fields", "Review & import"].map((step, i) => {
          const stage = items ? 2 : map ? 1 : 0;
          return (
            <li key={step} aria-current={i === stage ? "step" : undefined}>
              <span>{i < stage ? <Check /> : i + 1}</span>
              {step}
            </li>
          );
        })}
      </ol>
      <form
        className="space-y-5"
        onSubmit={async (e) => {
          e.preventDefault();
          const data = new FormData(e.currentTarget);
          for (const control of e.currentTarget.querySelectorAll(
            "select:disabled",
          )) {
            const select = control as HTMLSelectElement;
            if (select.name) data.set(select.name, select.value);
          }
          const action = items ? "commit" : map ? "preview" : "map";
          data.set("action", action);
          setBusy(true);
          setError("");
          try {
            async function send(payload: Record<string, string>) {
              const form = new FormData();
              for (const [k, v] of Object.entries(payload)) form.set(k, v);
              const response = await fetch("/api", {
                method: "POST",
                body: form,
                headers: { Accept: "application/json" },
              });
              if (response.status === 413)
                throw Error(
                  "This request is too large. Split the file into smaller sheets and check existing rows before retrying.",
                );
              if (
                !response.headers
                  .get("content-type")
                  ?.includes("application/json")
              )
                throw Error(
                  "Could not read the response. Check your connection and sign-in before retrying.",
                );
              const result = await response.json();
              if (result.error) throw Error(result.error);
              return result;
            }
            if (!source || !map) {
              const next = await openFile(data.get("file") as File);
              next.read(0);
              setRepeat(
                (await send({ action: "map", hash: next.hash })).repeated,
              );
              setSource(next);
              setBatch(crypto.randomUUID());
              return;
            }
            const mapping = JSON.stringify(
              Object.fromEntries(
                map.headers.map((h, i) => [h, data.get("column" + i)]),
              ),
            );
            const common = {
              action,
              mapping,
              country: String(data.get("country")),
            };
            if (!items) {
              setItems(
                (
                  await send({
                    ...common,
                    rows: JSON.stringify(map.rows.slice(0, 50)),
                  })
                ).items,
              );
              return;
            }
            for (let offset = progress; offset < map.rows.length;) {
              let size = Math.min(500, map.rows.length - offset);
              let rows = JSON.stringify(map.rows.slice(offset, offset + size));
              while (new Blob([rows]).size > 3000000 && size > 1) {
                size = Math.floor(size / 2);
                rows = JSON.stringify(map.rows.slice(offset, offset + size));
              }
              if (new Blob([rows]).size > 4000000)
                throw Error("Single row is too large");
              await send({
                ...common,
                rows,
                id: batch,
                hash: source.hash,
                name: source.name,
                total: String(map.rows.length),
                offset: String(offset),
                confirm: String(data.get("confirm")),
              });
              offset += size;
              setProgress(offset);
            }
            router.push("/import?batch=" + batch);
          } catch (e) {
            setError(e instanceof Error ? e.message : "Upload failed");
          } finally {
            setBusy(false);
          }
        }}
      >
        <fieldset disabled={busy} className="space-y-5 min-w-0">
          <h2>
            <FileSpreadsheet /> Choose CSV or XLSX
          </h2>
          <p>5 MB maximum · Up to 20,000 rows · Synthetic data only</p>
          <div className="fileBox">
            <label>
              Contact file
              <input
                type="file"
                accept=".csv,.xlsx"
                name="file"
                required
                onChange={() => {
                  setSource(undefined);
                  setSheetIndex(0);
                  setProgress(0);
                  setItems(undefined);
                  setRepeat(false);
                }}
              />
            </label>
            <label>
              Default country
              <select
                disabled={progress > 0}
                name="country"
                defaultValue="IN"
                onChange={() => setItems(undefined)}
              >
                {countries.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </label>
          </div>
          {source && source.names.length > 1 && (
            <label>
              Worksheet
              <select
                disabled={progress > 0}
                value={sheetIndex}
                onChange={(e) => {
                  try {
                    source.read(+e.target.value);
                    setSheetIndex(+e.target.value);
                    setItems(undefined);
                    setError("");
                  } catch {
                    setError("Invalid sheet. Check headers and row limits.");
                  }
                }}
              >
                {source.names.map((n, i) => (
                  <option key={n} value={i}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
          )}
          {map?.warning && <p role="alert">{map.warning}</p>}
          {map && (
            <>
              <h2>Column mapping · {map.rows.length} rows</h2>
              <div className="grid sm:grid-cols-3 lg:grid-cols-5 gap-3">
                {map.headers.map((h, i) => (
                  <label key={h}>
                    {h}
                    <select
                      disabled={progress > 0}
                      name={"column" + i}
                      defaultValue={suggest(h)}
                      onChange={() => setItems(undefined)}
                    >
                      <option value="">Keep as source</option>
                      {fields.map((k) => (
                        <option key={k}>{k}</option>
                      ))}
                    </select>
                  </label>
                ))}
              </div>
              <p>
                Consent needs a channel and source, e.g. “whatsapp opted_in:
                signed form”. STOP excludes all channels.
              </p>
            </>
          )}
          {repeat && (
            <div className="notice">
              This file has already been imported.{" "}
              {items && (
                <label>
                  <input type="checkbox" name="confirm" required /> Confirm
                  repeat import
                </label>
              )}
            </div>
          )}
          {items && (
            <>
              <h2>Import preview · First {items.length} rows</h2>
              <div className="scroll max-h-96" tabIndex={0}>
                <table>
                  <thead>
                    <tr>
                      {[
                        "Row",
                        "Name",
                        "Phone",
                        "Email",
                        "City",
                        "Last contact",
                        "Consent",
                        "Interests",
                        "Tags",
                        "Notes",
                        "Issues",
                      ].map((h) => (
                        <th key={h}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((i) => (
                      <tr key={i.row}>
                        <td>{i.row}</td>
                        <td>{i.values.display_name}</td>
                        <td>{i.numbers.join(" / ")}</td>
                        <td>{i.email}</td>
                        <td>{i.values.city}</td>
                        <td>{dateText(i.values)}</td>
                        <td>{i.consent.join(", ") || "Unknown"}</td>
                        <td>{i.values.travel_interests.join(", ")}</td>
                        <td>{i.values.tags.join(", ")}</td>
                        <td>{i.values.notes}</td>
                        <td>
                          {i.issues.map((j, k) => (
                            <p className="text-amber-800" key={k}>
                              {j.column} · {j.raw} · {j.issue}
                            </p>
                          ))}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </fieldset>
        {map && items && (
          <label>
            Committed {progress} of {map.rows.length} rows{" "}
            <progress max={map.rows.length} value={progress} />
          </label>
        )}
        {error && <p role="alert">{error}</p>}
        <button disabled={busy} aria-busy={busy}>
          {busy
            ? "Working…"
            : items
              ? "Commit import"
              : map
                ? "Preview"
                : "Map columns"}
          <ArrowRight />
        </button>
      </form>
    </section>
  );
}
