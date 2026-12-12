"use client";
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
  const [map, setMap] = useState<{
    headers: string[];
    mapping: string[];
    count: number;
  }>();
  const [items, setItems] = useState<Item[]>();
  const [repeat, setRepeat] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  return (
    <section>
      <form
        className="space-y-5"
        onSubmit={async (e) => {
          e.preventDefault();
          const data = new FormData(e.currentTarget),
            action = items ? "commit" : map ? "preview" : "map";
          data.set("action", action);
          setBusy(true);
          setError("");
          try {
            if ((data.get("file") as File).size > 5242880)
              throw Error("Maximum file size is 5 MB");
            const result = await (
              await fetch("/api", {
                method: "POST",
                body: data,
                headers: { Accept: "application/json" },
              })
            ).json();
            if (result.error) throw Error(result.error);
            if (result.path) {
              location.assign(result.path);
              return;
            }
            setRepeat(result.repeated);
            if (result.headers) setMap(result);
            else setItems(result.items);
          } catch (e) {
            setError(e instanceof Error ? e.message : "Upload failed");
          } finally {
            setBusy(false);
          }
        }}
      >
        <fieldset disabled={busy} className="space-y-5 min-w-0">
          <h2>1 · Choose a CSV</h2>
          <p>
            UTF-8 · 5 MB maximum · Up to 20,000 rows. Convert workbooks to CSV
            first.
          </p>
          <div className="flex gap-4 flex-wrap">
            <label>
              Contact file
              <input
                type="file"
                accept=".csv"
                name="file"
                required
                onChange={() => {
                  setMap(undefined);
                  setItems(undefined);
                  setRepeat(false);
                }}
              />
            </label>
            <label>
              Default country
              <select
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
          {map && (
            <>
              <h2>2 · Map columns · {map.count} rows</h2>
              <div className="grid sm:grid-cols-3 lg:grid-cols-5 gap-3">
                {map.headers.map((h, i) => (
                  <label key={h}>
                    {h}
                    <select
                      name={"column" + i}
                      defaultValue={map.mapping[i]}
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
              <h2>3 · Preview · First {items.length} rows</h2>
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
        {error && <p role="alert">{error}</p>}
        <button disabled={busy}>
          {busy
            ? "Working…"
            : items
              ? "Commit import"
              : map
                ? "Preview"
                : "Map columns"}
        </button>
      </form>
    </section>
  );
}
