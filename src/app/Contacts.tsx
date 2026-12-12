import type { Directory } from "@/server/repo/types";
import Link from "next/link";
import {
  channels,
  networks,
  permissions,
  type Profile,
  type Fields,
} from "@/domain/model";
import { consent, audience, optional } from "@/domain/audience";
import { provider } from "@/server/verification/registry";
import { Badge, Form, Input, Select, label } from "./ui";
const filters: Record<string, readonly string[]> = {
  format: ["valid", "possible_only", "invalid", "missing"],
  network: networks,
  identity: ["confirmed", "unknown"],
  whatsapp: [...permissions, "pending review"],
  sms: [...permissions, "pending review"],
  email: [...permissions, "pending review"],
  call: [...permissions, "pending review"],
  lifecycle: ["active", "needs_review", "archived"],
  emailPresent: ["yes", "no"],
  missing: ["yes", "no"],
  duplicate: ["yes", "no"],
  shared: ["yes", "no"],
};
const names: Fields = {
  emailPresent: "Has valid email",
  missing: "Missing phone",
  duplicate: "Open duplicate",
  shared: "Shared number",
  whatsapp: "WhatsApp consent",
  sms: "SMS consent",
  email: "Email consent",
  call: "Call consent",
  from: "From year",
  to: "Through year",
};
export default function Contacts({
  directory,
  candidates,
  f,
  owner,
}: {
  directory: Directory;
  candidates?: Profile[];
  f: Fields;
  owner: boolean;
}) {
  const { total, list, gaps } = directory;
  const page = Math.max(1, Number(f.page) || 1);
  const filter = Object.fromEntries(
    Object.entries(f).filter(([k, v]) => k !== "export" && k !== "page" && v),
  );
  const check = provider().isSimulated;
  return (
    <>
      <div className="line">
        <h1>
          Contacts <span>{total}</span>
        </h1>
        <div className="line">
          <Link className="secondary" href="/import">
            Import CSV or XLSX
          </Link>
          <Link className="button" href="/contacts/new">
            ＋ Add contact
          </Link>
        </div>
      </div>
      <div className="metrics">
        {Object.entries(gaps).map(([k, v]) => (
          <div key={k}>
            <strong>{v}</strong>
            {k}
          </div>
        ))}
      </div>
      <section className="space-y-4">
        <form action="/contacts" className="space-y-4">
          <div className="flex flex-wrap gap-3 items-end">
            <label className="grow">
              Search contacts
              <input
                type="search"
                name="q"
                placeholder="Name, phone, city or tag"
                defaultValue={f.q}
              />
            </label>
            <Select
              name="whatsapp"
              title={names.whatsapp}
              options={permissions}
              value={f.whatsapp}
              any
            />
            <Select
              name="lifecycle"
              options={filters.lifecycle}
              value={f.lifecycle}
              any
            />
            <button>Apply filters</button>
            <Link className="secondary" href="/contacts">
              Reset
            </Link>
          </div>
          <details
            open={Object.keys(filter).some(
              (k) => !["q", "segment", "whatsapp", "lifecycle"].includes(k),
            )}
          >
            <summary>More filters</summary>
            <div className="grid sm:grid-cols-3 lg:grid-cols-5 gap-3">
              {Object.entries(filters)
                .filter(([k]) => !["whatsapp", "lifecycle"].includes(k))
                .map(([k, options]) => (
                  <Select
                    key={k}
                    name={k}
                    title={names[k]}
                    options={options}
                    value={f[k]}
                    any
                  />
                ))}
              {["city", "tag", "interest", "from", "to"].map((k) => (
                <Input
                  key={k}
                  name={k}
                  required={false}
                  type={["from", "to"].includes(k) ? "number" : "text"}
                  title={names[k]}
                  value={f[k]}
                />
              ))}
            </div>
          </details>
        </form>
        <div className="line border-t border-slate-200 pt-4">
          <details>
            <summary>Save as segment</summary>
            <Form action="segment" filter={filter}>
              <Input name="name" title="Segment name" />
              <button>Save segment</button>
            </Form>
          </details>
          {owner ? (
            <details open={!!candidates} className="w-full sm:w-auto">
              <summary>Export CSV</summary>
              <div className="space-y-3">
                <p>
                  All results is for internal review only. Never use it as a
                  marketing list.
                </p>
                {!candidates ? (
                  <Link
                    href={
                      "/contacts?" +
                      new URLSearchParams({ ...filter, export: "1" })
                    }
                  >
                    Preview exclusions
                  </Link>
                ) : (
                  channels.map((ch) => {
                    const { included, counts, considered } = audience(
                      candidates,
                      ch,
                    );
                    return (
                      <p key={ch}>
                        {ch} · {included.length} eligible ·{" "}
                        {considered - included.length} excluded{" "}
                        {Object.entries(counts)
                          .map(([k, v]) => k + " " + v)
                          .join(", ")}
                      </p>
                    );
                  })
                )}
                <Form action="export" filter={filter} className="space-y-3">
                  <div className="flex flex-wrap gap-3">
                    {optional.map((k) => (
                      <label key={k}>
                        <input
                          name="columns"
                          type="checkbox"
                          value={k}
                          defaultChecked={k !== "notes"}
                        />{" "}
                        {label(k)}
                      </label>
                    ))}
                  </div>
                  <p>Includes raw phone and E.164 (import as text).</p>
                  <label>
                    Export audience
                    <select name="channel">
                      {channels.map((ch) => (
                        <option key={ch} value={ch}>
                          Marketing eligible only · {ch}
                        </option>
                      ))}
                      <option value="all">
                        All results · internal review only
                      </option>
                    </select>
                  </label>
                  <Input name="purpose" />
                  <button>Download CSV</button>
                </Form>
              </div>
            </details>
          ) : (
            <div>
              <button disabled>Export CSV</button> Owners only
            </div>
          )}
        </div>
      </section>
      <section className="p-0 overflow-hidden">
        <Form action="verify" filter={filter} className="block">
          <div className="line p-4">
            <h2>Directory</h2>
            {owner && (
              <button
                className="secondary"
                disabled={!check}
                title={
                  check
                    ? "SIMULATED"
                    : "No verification provider configured (pending client confirmation)"
                }
              >
                Run number check
              </button>
            )}
          </div>
          <div className="scroll" tabIndex={0}>
            <table>
              <thead>
                <tr>
                  {[
                    "Contact",
                    "Phone · E.164",
                    "Format",
                    "Network",
                    "Identity",
                    "WhatsApp",
                    "Interests",
                  ].map((k) => (
                    <th key={k}>{k}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {list.map((c) => (
                  <tr key={c.id}>
                    <td>
                      <Link href={"/contacts/" + c.id}>
                        {c.display_name || "Unnamed contact"}
                      </Link>
                      <small>
                        {c.city || "—"} {c.open ? " · Review" : ""}{" "}
                        {c.lifecycle !== "active" ? label(c.lifecycle) : ""}
                      </small>
                    </td>
                    <td>
                      {c.phones.map((p) => (
                        <div key={p.id} className="whitespace-nowrap">
                          {owner && check && p.format_status === "valid" && (
                            <input
                              type="checkbox"
                              name="phones"
                              aria-label={"Check " + p.e164}
                              value={p.id}
                            />
                          )}{" "}
                          {p.e164 || p.raw_input || "—"}
                          {p.placeholder && (
                            <Badge value="likely placeholder" />
                          )}
                        </div>
                      ))}
                    </td>
                    {(
                      [
                        "format_status",
                        "network_status",
                        "identity_status",
                      ] as const
                    ).map((k) => (
                      <td key={k}>
                        {c.phones.map((p) => (
                          <div key={p.id}>
                            <Badge value={p[k]} />
                            {k === "network_status" &&
                              p.network_provider === "mock" && (
                                <Badge value="SIMULATED" />
                              )}
                          </div>
                        ))}
                      </td>
                    ))}
                    <td>
                      {c.phones.map((p) => (
                        <div key={p.id}>
                          <Badge value={consent(c, "whatsapp", p)} />
                        </div>
                      ))}
                    </td>
                    <td>{c.travel_interests.join(", ") || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!total && (
            <p className="p-8 text-center">
              No contacts here yet. Import a CSV, add a contact or adjust the
              filters.
            </p>
          )}
        </Form>
      </section>
      <div className="line">
        {[page - 1, page + 1]
          .filter((n) => n > 0 && (n - 1) * 50 < total)
          .map((n) => (
            <Link
              key={n}
              href={
                "/contacts?" +
                new URLSearchParams({ ...filter, page: String(n) })
              }
            >
              {n < page ? "← Previous" : "Next →"}
            </Link>
          ))}
      </div>
    </>
  );
}
