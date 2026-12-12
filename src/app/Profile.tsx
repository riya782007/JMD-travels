import {
  channels,
  permissions,
  networks,
  type Profile,
  type State,
  type Audit,
} from "@/domain/model";
import { dateText } from "@/domain/clean";
import { eligibility, latest } from "@/domain/audience";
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
  c,
  s,
  audit,
}: {
  c: Profile;
  s: State;
  audit?: Audit[];
}) {
  const id = c.id,
    merged = c.archived_reason?.startsWith("merged into ");
  const keys = new Set([id, ...c.phones.map((p) => p.id)]);
  return (
    <>
      <div className="line">
        <h1>{c.display_name || "Unnamed contact"}</h1>
        <Badge value={c.lifecycle} />
      </div>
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
            <Form action="edit" id={id}>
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
          <h2>Phones & email</h2>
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
                Network <Badge value={p.network_status} />{" "}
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
                    {channelName[k]}{" "}
                    <Badge value={latest(c, k)?.status ?? "unknown"} />{" "}
                  </span>
                ))}
              {p.raw_input && (
                <details>
                  <summary>Record evidence</summary>
                  {["network", "identity"].map((action) => (
                    <Form key={action} action={action} id={id}>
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
                <Form key={k} action={k} id={id}>
                  <Input name="value" title={k} />
                  <button>Add {k}</button>
                </Form>
              ))}
            </details>
          )}
        </section>
        <section className="space-y-4">
          <h2>Marketing consent</h2>
          {channels.map((ch) => {
            const e = latest(c, ch),
              result = eligibility(c, ch);
            return (
              <article key={ch}>
                <b>{channelName[ch]}</b>{" "}
                <Badge value={e?.status ?? "unknown"} />{" "}
                {result.eligible ? "Eligible" : result.reasons.join(" · ")}{" "}
                <small>
                  {result.warnings.join(", ")} {stamp(e?.recorded_at)}{" "}
                  {e?.source} {e?.evidence}
                </small>
              </article>
            );
          })}
          {!merged && (
            <details>
              <summary>Record consent</summary>
              <Form action="consent" id={id}>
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
        <h2>Travel history</h2>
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
        <h2>Other source fields</h2>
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
          <details>
            <summary>Audit trail</summary>
            {audit
              .filter((r) =>
                [r.before, r.after].some(
                  (v) =>
                    v &&
                    typeof v === "object" &&
                    Object.values(v).some((k) => keys.has(k)),
                ),
              )
              .reverse()
              .map((r, i) => (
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
            <Form action="restore" id={id}>
              <button>Restore</button>
            </Form>
          ) : (
            <Form action="archive" id={id}>
              <Input name="reason" title="Archive reason" />
              <button className="secondary">Archive contact</button>
            </Form>
          )}
        </section>
      )}
    </>
  );
}
