import { Avatar } from "./Brand";
import { Plane, ShieldCheck, ContactRound, FileText } from "lucide-react";
import Link from "next/link";
import { version } from "@/server/repo/types";
import {
  channels,
  permissions,
  networks,
  type Profile,
  type State,
  type Audit,
} from "@/domain/model";
import { dateText } from "@/domain/clean";
import { eligibility, latest, consent } from "@/domain/audience";
import { Badge, Form, Input, Select, Entry } from "./ui";
const channelName = {
  whatsapp: "WhatsApp",
  sms: "SMS",
  call: "Call",
  email: "Email",
};
const stamp = (value?: string | null) =>
  value
    ? new Date(value).toLocaleString("en-GB", {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: "UTC",
      }) + " UTC"
    : "";
export default function Detail({
  extra,
  c,
  s,
  audit,
  page,
}: {
  extra?: React.ReactNode;
  c: Profile;
  s: State;
  page: number;
  audit?: Audit[];
}) {
  const id = c.id,
    merged = c.archived_reason?.startsWith("merged into ");

  return (
    <>
      <div className="actions profileHeading">
        <Avatar name={c.display_name || ""} />
        <h1>{c.display_name || "Unnamed contact"}</h1>
        <Badge value={c.lifecycle} />
      </div>
      {extra}
      <section className="space-y-3">
        <p>
          {[c.city, dateText(c), ...c.tags, ...c.travel_interests]
            .filter(Boolean)
            .join(" · ")}
        </p>
        <p>{c.notes}</p>
        <p>{c.archived_reason}</p>
        {!merged && (
          <details>
            <summary>Edit contact</summary>
            <Form action="edit" id={id} expected={version(c)}>
              <Entry
                values={{
                  Name: c.display_name,
                  City: c.city,
                  Destination: c.travel_interests.join(", "),
                  Tags: c.tags.join(", "),
                  "Last Contact": dateText(c),
                  Notes: c.notes,
                }}
              />
              <button>Save changes</button>
            </Form>
          </details>
        )}
      </section>
      <div className="grid lg:grid-cols-2 items-start gap-5">
        <section className="space-y-4">
          <h2>
            <ContactRound />
            Phones & email
          </h2>
          {c.phones.map((p) => (
            <article className="space-y-3" key={p.id}>
              <b>
                {p.raw_input || "Missing"} → {p.e164 || "—"}
              </b>{" "}
              {p.is_shared && <Badge value="Shared" />}
              <p>
                Format <Badge value={p.format_status} /> {p.line_type} ·{" "}
                {stamp(p.created_at)}
              </p>
              <p>
                Network{" "}
                <Badge
                  value={
                    p.network_status === "not_checked"
                      ? "unverified"
                      : p.network_status
                  }
                />{" "}
                {p.network_provider === "mock" && <Badge value="SIMULATED" />}{" "}
                {stamp(p.network_checked_at)} {p.network_evidence}
              </p>
              <p>
                Identity <Badge value={p.identity_status} />{" "}
                {stamp(p.identity_confirmed_at)} {p.identity_evidence}
              </p>
              {channels
                .filter((k) => k !== "email")
                .map((k) => (
                  <span key={k}>
                    {channelName[k]} <Badge value={consent(c, k, p)} />{" "}
                  </span>
                ))}
              <small>
                {c.events
                  .filter((e) => e.phone_id === p.id)
                  .map((e) => (
                    <span key={e.id}>
                      {e.channel} · {e.status} · {e.source} · {e.evidence} ·{" "}
                      {stamp(e.recorded_at)}
                      <br />
                    </span>
                  ))}
              </small>
              {s.verification_results
                .filter((v) => v.phone_id === p.id)
                .map((v) => (
                  <p key={v.id}>
                    {v.evidence} · {v.status} · {stamp(v.checked_at)}
                  </p>
                ))}
              {p.raw_input && (
                <details>
                  <summary>Record evidence</summary>
                  {["network", "identity"].map((action) => (
                    <Form
                      key={action}
                      action={action}
                      id={id}
                      expected={version(c)}
                    >
                      <input type="hidden" name="phone" value={p.id} />
                      {action === "network" && (
                        <Select name="status" options={networks} />
                      )}
                      <Input name="evidence" title={action + " evidence"} />
                      <button>
                        {action === "network"
                          ? "Record network"
                          : "Confirm identity"}
                      </button>
                    </Form>
                  ))}
                </details>
              )}
            </article>
          ))}
          {c.emails.map((e) => (
            <p key={e.id}>
              {e.raw_input} → {e.normalized} <Badge value={e.format_status} />
            </p>
          ))}
          {!merged && (
            <details>
              <summary>Add phone or email</summary>
              {["phone", "email"].map((k) => (
                <Form key={k} action={k} id={id} expected={version(c)}>
                  <Input name="value" title={k} />
                  <button>Add {k}</button>
                </Form>
              ))}
            </details>
          )}
        </section>
        <section className="space-y-4">
          <h2>
            <ShieldCheck />
            Marketing consent
          </h2>
          {channels.flatMap((ch) =>
            (ch === "email" ? [undefined] : c.phones).map((p) => {
              const e = latest(c, ch, p),
                result = eligibility(c, ch, p);
              return (
                <article key={ch + (p?.id || "")}>
                  <b>
                    {channelName[ch]} {p?.e164}
                  </b>{" "}
                  <Badge value={consent(c, ch, p)} />{" "}
                  {result.eligible ? "Eligible" : result.reasons.join(" · ")}
                  <small>
                    {result.warnings.join(", ")} {stamp(e?.recorded_at)}{" "}
                    {e?.source} {e?.evidence}
                  </small>
                  {audit && e?.needs_review && (
                    <Form action="confirm" id={id} expected={version(c)}>
                      <input type="hidden" name="channel" value={ch} />
                      <input type="hidden" name="event" value={e.id} />
                      {p && <input type="hidden" name="phone" value={p.id} />}
                      <Input name="evidence" title="Review evidence" />
                      <button>Confirm evidence</button>
                    </Form>
                  )}
                </article>
              );
            }),
          )}
          {!merged && (
            <details>
              <summary>Record consent</summary>
              <Form action="consent" id={id} expected={version(c)}>
                <label>
                  Phone (ignored for email)
                  <select name="phone">
                    {c.phones.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.e164 || p.raw_input || "Missing"}
                      </option>
                    ))}
                  </select>
                </label>
                <Select name="channel" options={channels} />
                <Select name="status" options={permissions} />
                <Input name="source" />
                <Input name="evidence" />
                <button>Record event</button>
              </Form>
            </details>
          )}
          <details>
            <summary>Consent history ({c.events.length})</summary>
            {c.events.map((e) => (
              <p key={e.id}>
                {e.recorded_at} · {e.channel} · {e.status} · {e.source} ·{" "}
                {e.evidence}
              </p>
            ))}
          </details>
        </section>
      </div>
      <section>
        <h2>
          <Plane />
          Travel history
        </h2>
        {s.travel_history
          .filter((t) => t.contact_id === id)
          .map((t) => (
            <p key={t.id}>
              {t.destination} {t.travel_month} {t.travel_year} {t.party_size}{" "}
              {t.notes} · {t.provenance}
            </p>
          ))}
        {!s.travel_history.some((t) => t.contact_id === id) && (
          <p>No recorded trips</p>
        )}
      </section>
      <section>
        <h2>
          <FileText />
          Other source fields
        </h2>
        {!s.import_rows.some((r) => r.contact_id === id) && (
          <p className="hint">No imported fields</p>
        )}
        {s.import_rows
          .filter((r) => r.contact_id === id)
          .map((r) => (
            <article key={r.id}>
              <p>
                Row {r.row_number} ·{" "}
                {
                  s.import_batches.find((b) => b.id === r.batch_id)
                    ?.original_filename
                }
              </p>
              {Object.entries(r.raw).map(([k, v]) => (
                <span className="mr-4" key={k}>
                  <b>{k}</b> {v}
                </span>
              ))}
              {r.issues.map((i, j) => (
                <p key={j}>
                  {i.column} · {i.issue}
                </p>
              ))}
            </article>
          ))}
      </section>
      {audit && (
        <section>
          <details open={page > 1}>
            <summary>Audit trail</summary>
            {page > 1 && (
              <Link href={"?page=" + (page - 1)}>Newer changes </Link>
            )}
            {audit.length === 50 && (
              <Link href={"?page=" + (page + 1)}>Older changes</Link>
            )}
            {audit.map((r, i) => (
              <details key={i}>
                <summary>
                  {r.at} · {r.actor} · {r.action} {r.entity}
                </summary>
                <pre className="whitespace-pre-wrap">
                  {JSON.stringify(
                    { before: r.before, after: r.after },
                    null,
                    2,
                  )}
                </pre>
              </details>
            ))}
          </details>
        </section>
      )}
      {!merged && (
        <section>
          {c.lifecycle === "archived" ? (
            <Form action="restore" id={id} expected={version(c)}>
              <button>Restore</button>
            </Form>
          ) : (
            <Form action="archive" id={id} expected={version(c)}>
              <Input name="reason" title="Archive reason" />
              <button className="danger">Archive contact</button>
            </Form>
          )}
        </section>
      )}
    </>
  );
}
