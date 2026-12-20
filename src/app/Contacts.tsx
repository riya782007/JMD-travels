import { Bulk } from "@/console/Bulk";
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
import { Avatar } from "./Brand";
import {
  PhoneOff,
  PhoneMissed,
  ShieldQuestion,
  MapPin,
  Compass,
  Upload,
  Plus,
  Search,
  SlidersHorizontal,
  Bookmark,
  Download,
  ScanLine,
  Users,
  ArrowLeft,
  ArrowRight,
  ChevronRight,
} from "lucide-react";
const gapIcons: Record<string, typeof Compass> = {
  "Missing phone": PhoneOff,
  "Invalid phone": PhoneMissed,
  "Unknown consent": ShieldQuestion,
  "No city": MapPin,
  "No interests": Compass,
};
const headings = [
  "Contact",
  "Phone · E.164",
  "Format",
  "Network",
  "Identity",
  "WhatsApp",
  "Interests",
];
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
  const page = Math.max(1, Math.floor(Number(f.page) || 1));
  const filter = Object.fromEntries(
    Object.entries(f).filter(([k, v]) => k !== "export" && k !== "page" && v),
  );
  const check = provider().isSimulated;
  return (
    <>
      <div className="line">
        <div>
          <h1>
            Contacts <span>{total}</span>
          </h1>
          <p className="hint">
            {Object.keys(filter).length
              ? "Showing contacts that match your filters"
              : "Manage your travellers and their contact details"}
          </p>
        </div>
        <div className="actions">
          <Link className="secondary" href="/import">
            <Upload />
            Import CSV or XLSX
          </Link>
          <Link className="button" href="/contacts/new">
            <Plus /> Add contact
          </Link>
        </div>
      </div>
      <div className="metrics">
        {Object.entries(gaps).map(([k, v]) => {
          const Icon = gapIcons[k] || Compass;
          return (
            <div key={k}>
              <span
                className={"iconbox tone" + Object.keys(gapIcons).indexOf(k)}
              >
                <Icon />
              </span>
              <div>
                <strong>{v.toLocaleString("en-IN")}</strong>
                {k}
              </div>
            </div>
          );
        })}
      </div>
      <section className="directory">
        <form
          action="/contacts"
          className="filters"
          key={new URLSearchParams(filter).toString()}
        >
          <div className="filterline">
            <label className="search">
              Search contacts
              <span className="field">
                <Search />
                <input
                  type="search"
                  name="q"
                  placeholder="Name, phone, city or tag"
                  defaultValue={f.q}
                />
              </span>
            </label>
            <Select
              name="whatsapp"
              title={names.whatsapp}
              options={filters.whatsapp}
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
            <Link className="reset" href="/contacts">
              Reset
            </Link>
          </div>
          <details
            open={Object.keys(filter).some(
              (k) => !["q", "segment", "whatsapp", "lifecycle"].includes(k),
            )}
          >
            <summary>
              <SlidersHorizontal />
              More filters
            </summary>
            <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-5 gap-3">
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
            <button className="mt-4 showResults">Show results</button>
          </details>
        </form>
        <div className="tools">
          <details>
            <summary>
              <Bookmark />
              Save as segment
            </summary>
            <Form action="segment" filter={filter}>
              <Input name="name" title="Segment name" />
              <button>Save segment</button>
            </Form>
          </details>
          {owner ? (
            <details open={!!candidates}>
              <summary>
                <Download />
                Export CSV
              </summary>
              <div className="space-y-3">
                <p>
                  Use the “All results” export only for internal review. Never
                  use it as a marketing list.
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
            <div className="locked">
              <button disabled>
                <Download />
                Export CSV
              </button>{" "}
              Owners only
            </div>
          )}
        </div>

        <Form action="verify" filter={filter} className="block">
          <div className="line tableBar">
            <h2>Directory</h2>
            {owner && list.length > 0 && (
              <Bulk key={list.map((c) => c.id).join()} />
            )}
            {owner && (
              <div className="actions">
                {!check && <small>Number checks disabled</small>}
                <button
                  className="secondary"
                  disabled={!check}
                  title={
                    check
                      ? "SIMULATED"
                      : "No verification provider configured (pending client confirmation)"
                  }
                >
                  <ScanLine /> Run number check
                </button>
              </div>
            )}
          </div>
          {!!list.length && (
            <div
              className="scroll"
              tabIndex={0}
              role="region"
              aria-label="Contact results"
            >
              <table>
                <thead>
                  <tr>
                    {headings.map((k) => (
                      <th scope="col" key={k}>
                        {k}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {list.map((c) => (
                    <tr key={c.id}>
                      <td>
                        <div className="person">
                          {owner && (
                            <input
                              type="checkbox"
                              key={list.map((c) => c.id).join()}
                              className="chooseContact"
                              value={c.id}
                              aria-label={"Select " + c.display_name}
                            />
                          )}
                          <Avatar name={c.display_name || ""} />
                          <div>
                            <Link href={"/contacts/" + c.id}>
                              {c.display_name || "Unnamed contact"}
                            </Link>
                            <small>
                              {c.city || "—"} {c.open ? " · Review" : ""}
                              {c.lifecycle !== "active"
                                ? " · " + label(c.lifecycle)
                                : ""}
                            </small>
                          </div>
                          <ChevronRight />
                        </div>
                      </td>
                      <td data-label={headings[1]}>
                        {c.phones.map((p) => (
                          <div key={p.id} className="phone">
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
                      ).map((k, index) => (
                        <td key={k} data-label={headings[index + 2]}>
                          {c.phones.map((p) => (
                            <div key={p.id}>
                              <Badge
                                value={
                                  k === "network_status" &&
                                  p[k] === "not_checked"
                                    ? "unverified"
                                    : p[k]
                                }
                              />
                              {k === "network_status" &&
                                p.network_provider === "mock" && (
                                  <Badge value="SIMULATED" />
                                )}
                            </div>
                          ))}
                        </td>
                      ))}
                      <td data-label={headings[5]}>
                        {c.phones.map((p) => (
                          <div key={p.id}>
                            <Badge value={consent(c, "whatsapp", p)} />
                          </div>
                        ))}
                      </td>
                      <td data-label={headings[6]}>
                        {c.travel_interests.join(", ") || "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {!list.length && (
            <div className="empty">
              <Users />
              <h2>
                {Object.keys(filter).length || page > 1
                  ? "No matching contacts"
                  : "No contacts yet"}
              </h2>
              {Object.keys(filter).length || page > 1 ? (
                <Link href="/contacts">
                  Clear filters and return to page one
                </Link>
              ) : (
                <p>
                  Import your contact list or add a traveller to get started.
                </p>
              )}
            </div>
          )}
        </Form>
        {!!total && (
          <div className="line pager">
            <span>
              {list.length
                ? (page - 1) * 50 +
                  1 +
                  "–" +
                  ((page - 1) * 50 + list.length) +
                  " of " +
                  total
                : "Page " + page}
            </span>
            <div className="actions">
              {page > Math.ceil(total / 50) && (
                <Link href={"/contacts?" + new URLSearchParams(filter)}>
                  First page
                </Link>
              )}
              {[page - 1, page + 1]
                .filter((n) => n > 0 && (n - 1) * 50 < total)
                .map((n) => (
                  <Link
                    className="secondary"
                    key={n}
                    href={
                      "/contacts?" +
                      new URLSearchParams({ ...filter, page: String(n) })
                    }
                  >
                    {n < page ? (
                      <>
                        <ArrowLeft /> Previous
                      </>
                    ) : (
                      <>
                        Next <ArrowRight />
                      </>
                    )}
                  </Link>
                ))}
            </div>
          </div>
        )}
      </section>
    </>
  );
}
