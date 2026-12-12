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
const nav = {
  "/contacts": "Contacts",
  "/import": "Import",
  "/review/duplicates": "Duplicate review",
  "/segments": "Segments",
};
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
    switch (route) {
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
            <h1>Add contact</h1>
            <section>
              <Form action="new">
                <Entry />
                <button>Create contact</button>
              </Form>
            </section>
          </>
        );
      case "/import": {
        const summary = f.batch ? await db.batch(f.batch) : undefined,
          b = summary?.batch;
        return (
          <>
            <h1>Import contacts</h1>
            {b && (
              <section className="space-y-4">
                <h2>Import summary · {b.original_filename}</h2>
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
            <Upload countries={getCountries()} fields={fields} />
          </>
        );
      }
      case "/segments": {
        const segments = await db.segments();
        return (
          <>
            <h1>Saved segments</h1>
            {!segments.some((v) => !v.archived) && (
              <section>
                Apply filters in Contacts and choose Save as segment.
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

        return (
          <>
            <h1>
              Duplicate review <span>{total}</span>
            </h1>
            {!total && <section>No open pairs.</section>}
            {pairs.map((d) => {
              const both = [
                contacts.get(d.contact_a)!,
                contacts.get(d.contact_b)!,
              ];
              return (
                <section key={d.id} className="space-y-4">
                  <h2>{label(d.reason)}</h2>
                  {!!d.members?.length && (
                    <p>
                      Shared or placeholder group · {d.members.length} records ·{" "}
                      {d.match_key} · Two examples shown
                    </p>
                  )}
                  <div className="grid grid-cols-2 gap-4">
                    {both.map((c) => (
                      <article key={c.id}>
                        <Link href={"/contacts/" + c.id}>
                          {c.display_name || "Unnamed"}
                        </Link>
                        <p>
                          {c.city} ·{" "}
                          {c.phones.map((p) => p.raw_input).join(", ")}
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
                        The left record survives. Choose each value to keep. The
                        right record will be archived.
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
                        <button name="status" value="merged">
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
    <>
      <header>
        <nav className="line">
          <Link className="brand" href="/contacts">
            ✈ JMD Vacations
          </Link>
          <div className="line">
            {Object.entries(nav).map(([href, title]) => (
              <Link
                key={href}
                href={href}
                aria-current={route.startsWith(href) ? "page" : undefined}
              >
                {title}
              </Link>
            ))}
          </div>
          <Form action="logout">
            <span className="capitalize">{actor.role}</span>
            <button className="secondary">Sign out</button>
          </Form>
        </nav>
      </header>
      <main className="space-y-5">{await screen()}</main>
    </>
  );
}
