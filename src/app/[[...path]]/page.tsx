import { Executive } from "@/console/Dashboard";
import { Sales, Retention, Customer360 } from "@/console/Sales";
import { Marketing } from "@/console/MarketingPage";
import { insights, displayDate } from "@/console/intelligence";
import { VideoPage } from "@/console/VideoPage";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getCountries } from "libphonenumber-js/max";
import { session } from "@/server/session";
import { fields } from "@/server/import";
import { version } from "@/server/repo/types";
import { consent } from "@/domain/audience";
import { mergePreview, mergeFields } from "@/server/actions";
import { profiles, type Fields, type Profile } from "@/domain/model";
import { dateText } from "@/domain/clean";
import Upload from "../Upload";
import Contacts from "../Contacts";
import Detail from "../Profile";
import { Form, Entry, Input, label } from "../ui";
import Workspace from "../Workspace";
import Dashboard from "../Dashboard";
import { Avatar } from "../Brand";
import {
  CheckCircle2,
  Layers,
  Files,
  UserRoundPlus,
  Upload as UploadIcon,
} from "lucide-react";
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ path?: string[] }>;
  searchParams: Promise<Fields>;
}) {
  const repo = await session();
  if (!repo) redirect("/login");
  const db = repo;
  const { actor } = repo,
    owner = actor.role === "owner";
  const parts = (await params).path ?? [],
    route = "/" + parts.join("/"),
    f = Object.fromEntries(
      Object.entries(await searchParams).filter(
        ([, v]) => typeof v === "string" && v,
      ),
    ),
    page = Math.max(1, Math.floor(Number(f.page) || 1)),
    filter = Object.fromEntries(
      Object.entries(f).filter(([k]) => !["page", "export"].includes(k)),
    );
  if (route === "/") redirect("/contacts");
  async function screen() {
    if (
      owner &&
      [
        "/dashboard",
        "/bookings",
        "/pipeline",
        "/retention",
        "/campaigns",
        "/creative",
        "/video",
      ].includes(route)
    ) {
      const rows = await db.journal();
      if (route === "/video")
        return <VideoPage rows={rows} f={f} unit={actor.id} />;
      const d = insights(
        rows,
        route === "/creative" ? [] : await db.customers(),
      );
      if (route === "/dashboard") return <Executive d={d} db={db} />;
      if (route === "/retention") return <Retention d={d} f={f} />;
      if (route === "/campaigns" || route === "/creative")
        return (
          <Marketing
            unit={actor.id}
            d={d}
            f={f}
            creative={route === "/creative"}
            segments={await db.segments()}
          />
        );
      return <Sales d={d} f={f} booking={route === "/bookings"} />;
    }
    switch (route) {
      case "/dashboard":
        return <Dashboard db={db} />;
      case "/contacts":
        return (
          <Contacts
            directory={await db.list(filter, page)}
            candidates={
              owner && f.export ? await db.audience(filter) : undefined
            }
            f={f}
            owner={owner}
          />
        );
      case "/contacts/new":
        return (
          <>
            <div>
              <h1>Add contact</h1>
              <p className="hint">
                Enter the traveller’s details. You can add more information
                later.
              </p>
            </div>
            <section>
              <Form action="new">
                <Entry />
                <button>
                  <UserRoundPlus /> Create contact
                </button>
                <Link className="secondary" href="/contacts">
                  Cancel
                </Link>
              </Form>
            </section>
          </>
        );
      case "/import": {
        const summary = f.batch ? await db.batch(f.batch) : undefined,
          b = summary?.batch;
        return (
          <>
            <div>
              <h1>Import contacts</h1>
              <p className="hint">
                Match spreadsheet columns and review the data before saving.
              </p>
            </div>
            {b && (
              <section className="space-y-4">
                <h2>
                  <UploadIcon /> Import summary · {b.original_filename}
                </h2>
                <p>
                  {b.row_count} rows ·{" "}
                  {b.row_count - b.error_count - summary!.attached} created ·{" "}
                  {summary!.attached} attached · {summary!.review} in duplicate
                  review · {b.warning_count} warnings · {b.error_count} errors
                </p>
                <Form action="errors" id={b.id}>
                  <button>Download error CSV</button>
                  <Link href="/contacts">View contacts →</Link>
                </Form>
              </section>
            )}
            <a href="/jmd-sample.csv" download className="secondary">
              Download sample CSV · 6 synthetic customers
            </a>
            <Upload countries={getCountries()} fields={fields} />
            {owner && (
              <section>
                <h2>Import history</h2>
                <small>
                  Latest 50 batches · Select a file for validation and duplicate
                  decisions
                </small>
                {(await db.batches()).map((b) => (
                  <Link
                    key={b.id}
                    className="shortcut"
                    href={"/import?batch=" + b.id}
                  >
                    {b.original_filename}
                    <small>
                      {displayDate(b.created_at)} · {b.row_count} input →{" "}
                      {b.valid_count} clean · {b.warning_count} warnings ·{" "}
                      {b.error_count} rejected · {b.status}
                    </small>
                  </Link>
                ))}
              </section>
            )}
          </>
        );
      }
      case "/segments": {
        const segments = await db.segments();
        return (
          <>
            <div>
              <h1>Saved segments</h1>
              <p className="hint">
                Open a saved filter to see matching contacts as your directory
                changes.
              </p>
            </div>
            {!segments.some((v) => !v.archived) && (
              <section className="empty">
                <Layers />
                <h2>No segments saved yet</h2>
                <p>Apply filters in Contacts and choose Save as segment.</p>
                <Link className="button" href="/contacts">
                  Browse contacts
                </Link>
              </section>
            )}
            {segments
              .filter((v) => !v.archived)
              .map((v) => (
                <section className="line" key={v.id}>
                  <Link
                    href={
                      "/contacts?" +
                      new URLSearchParams({ ...v.filter, segment: v.id })
                    }
                  >
                    {v.name} →
                  </Link>
                  <Form action="rename" id={v.id} expected={version(v)}>
                    <Input name="name" title="Segment name" value={v.name} />
                    <button>Rename</button>
                  </Form>
                  <Form action="retire" id={v.id} expected={version(v)}>
                    <button className="secondary">Archive</button>
                  </Form>
                </section>
              ))}
          </>
        );
      }
      case "/review/duplicates": {
        const { state: s, total } = await db.review(page);
        const contacts = new Map(profiles(s).map((c) => [c.id, c]));
        const pairs = s.duplicate_candidates.filter((d) => d.status === "open");
        const selected = pairs.findIndex((d) => d.id === f.pair);
        if (selected > 0) pairs.unshift(...pairs.splice(selected, 1));

        return (
          <>
            <div>
              <h1>
                Duplicate review <span>{total}</span>
              </h1>
              <p className="hint">
                Compare both records before deciding. Family members may share a
                number.
              </p>
            </div>
            {f.pair && selected === -1 && (
              <p role="alert">
                The selected pair is no longer on this page. Check the current
                queue before making a decision.
              </p>
            )}
            {!total && (
              <section className="empty">
                <CheckCircle2 />
                <h2>No open pairs</h2>
                <Link href="/contacts">Return to contacts</Link>
              </section>
            )}
            {pairs.map((d) => {
              const both = [
                contacts.get(d.contact_a)!,
                contacts.get(d.contact_b)!,
              ];
              return (
                <section
                  key={d.id}
                  id={"pair-" + d.id}
                  aria-current={d.id === f.pair ? "true" : undefined}
                  className="pair space-y-4"
                >
                  <h2>
                    <Files />
                    {d.reason === "same_e164"
                      ? "Matching phone number"
                      : label(d.reason)}
                  </h2>
                  {!!d.members?.length && (
                    <p>
                      Shared or placeholder group · {d.members.length} records ·{" "}
                      {d.match_key} · Two examples shown
                    </p>
                  )}
                  <div className="grid sm:grid-cols-2 gap-4">
                    {both.map((c, index) => (
                      <article key={c.id}>
                        <Avatar name={c.display_name || ""} />
                        <small>Record {index + 1}</small>
                        <Link href={"/contacts/" + c.id}>
                          {c.display_name || "Unnamed"}
                        </Link>
                        <p>
                          {[
                            c.city,
                            c.phones
                              .map((p) => p.raw_input)
                              .filter(Boolean)
                              .join(", "),
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </p>
                        <p>{c.emails.map((e) => e.raw_input).join(", ")}</p>
                      </article>
                    ))}
                  </div>
                  <Form action="decide" id={d.id} expected={version(d)}>
                    <button name="status" value="kept_separate">
                      Keep separate
                    </button>
                    {d.reason === "same_e164" && (
                      <button
                        name="status"
                        value="shared_number"
                        className="secondary"
                      >
                        Mark shared number
                      </button>
                    )}
                  </Form>
                  {owner && !d.members?.length && (
                    <details>
                      <summary>Merge pair</summary>
                      <p>
                        Record 1 stays in the directory and record 2 will be
                        archived. Choose which values to keep.
                      </p>
                      <Form
                        action="decide"
                        id={d.id}
                        expected={version(d)}
                        className="space-y-3"
                      >
                        <input
                          type="hidden"
                          name="leftVersion"
                          value={version(both[0])}
                        />
                        <input
                          type="hidden"
                          name="rightVersion"
                          value={version(both[1])}
                        />
                        <h2>Consent after merge</h2>
                        {[mergePreview(both[0], both[1]).c].map((c) => (
                          <div key={c.id}>
                            {c.phones.map((p) => (
                              <p key={p.id}>
                                {p.e164 || p.raw_input} · WhatsApp{" "}
                                {consent(c, "whatsapp", p)} · SMS{" "}
                                {consent(c, "sms", p)} · Call{" "}
                                {consent(c, "call", p)}
                              </p>
                            ))}
                          </div>
                        ))}
                        {mergeFields.map((k) => (
                          <fieldset key={k} className="grid grid-cols-2 gap-4">
                            <legend>
                              {k === "last_contact_on"
                                ? "Last contact"
                                : label(k)}
                            </legend>
                            {both.map((c, i) => (
                              <label key={c.id}>
                                <input
                                  type="radio"
                                  name={k}
                                  value={i ? "right" : "left"}
                                  defaultChecked={!i}
                                />{" "}
                                {(k === "last_contact_on"
                                  ? dateText(c)
                                  : String(c[k as keyof Profile] ?? "")) || "—"}
                              </label>
                            ))}
                          </fieldset>
                        ))}
                        <button className="danger" name="status" value="merged">
                          Confirm merge
                        </button>
                      </Form>
                    </details>
                  )}
                </section>
              );
            })}
            <div className="line">
              {page > 1 && <Link href={"?page=" + (page - 1)}>Previous</Link>}
              {total > page * 10 && (
                <Link href={"?page=" + (page + 1)}>Next</Link>
              )}
            </div>
          </>
        );
      }
      default: {
        if (
          parts.length !== 2 ||
          parts[0] !== "contacts" ||
          !/^[-a-f0-9]{36}$/.test(parts[1])
        )
          notFound();
        const s = await db.profile(parts[1]);
        const c = profiles(s).find((c) => route === "/contacts/" + c.id);
        if (!c) notFound();
        return (
          <Detail
            extra={
              owner ? <Customer360 rows={await db.journal()} c={c} /> : null
            }
            c={c}
            s={s}
            page={page}
            audit={owner ? await db.audit(c.id, page) : undefined}
          />
        );
      }
    }
  }
  return (
    <Workspace role={actor.role} route={route}>
      {await screen()}
    </Workspace>
  );
}
