import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getCountries } from "libphonenumber-js/max";
import { session } from "@/server/session";
import { fields } from "@/server/import";
import { mergeFields } from "@/server/actions";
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
  const { state: s, actor } = repo,
    owner = actor.role === "owner";
  const parts = (await params).path ?? [],
    route = "/" + parts.join("/"),
    f = await searchParams;
  if (route === "/") redirect("/contacts");
  async function screen() {
    switch (route) {
      case "/contacts":
        return <Contacts s={s} f={f} owner={owner} />;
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
        const b = s.import_batches.find((b) => b.id === f.batch);
        const rows = s.import_rows.filter((r) => r.batch_id === b?.id);
        return (
          <>
            <h1>Import contacts</h1>
            {b && (
              <section className="space-y-4">
                <h2>Import summary · {b.original_filename}</h2>
                <p>
                  {rows.length} rows · {rows.filter((r) => r.contact_id).length}{" "}
                  created ·{" "}
                  {
                    rows.filter((r) => r.outcome === "attached_to_existing")
                      .length
                  }{" "}
                  attached ·{" "}
                  {rows.filter((r) => r.outcome === "duplicate_review").length}{" "}
                  in duplicate review · {b.warning_count} warnings ·{" "}
                  {b.error_count} errors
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
      case "/segments":
        return (
          <>
            <h1>Saved segments</h1>
            {!s.segments.some((v) => !v.archived) && (
              <section>
                Apply filters in Contacts and choose Save as segment.
              </section>
            )}
            {s.segments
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
                  <Form action="rename" id={v.id}>
                    <Input name="name" title="Segment name" value={v.name} />
                    <button>Rename</button>
                  </Form>
                  <Form action="retire" id={v.id}>
                    <button className="secondary">Archive</button>
                  </Form>
                </section>
              ))}
          </>
        );
      case "/review/duplicates": {
        const contacts = new Map(profiles(s).map((c) => [c.id, c]));
        const pairs = s.duplicate_candidates.filter((d) => d.status === "open");
        const page = Math.max(1, +f.page || 1);
        return (
          <>
            <h1>
              Duplicate review <span>{pairs.length}</span>
            </h1>
            {!pairs.length && <section>No open pairs.</section>}
            {pairs.slice(10 * (page - 1), 10 * page).map((d) => {
              const both = [
                contacts.get(d.contact_a)!,
                contacts.get(d.contact_b)!,
              ];
              return (
                <section key={d.id} className="space-y-4">
                  <h2>{label(d.reason)}</h2>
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
                  <Form action="decide" id={d.id}>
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
                  {owner && (
                    <details>
                      <summary>Merge pair</summary>
                      <p>
                        The left record survives. Choose each value to keep. The
                        right record will be archived.
                      </p>
                      <Form action="decide" id={d.id} className="space-y-3">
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
              {pairs.length > page * 10 && (
                <Link href={"?page=" + (page + 1)}>Next</Link>
              )}
            </div>
          </>
        );
      }
      default: {
        const c = profiles(s).find((c) => route === "/contacts/" + c.id);
        if (!c) notFound();
        return (
          <Detail c={c} s={s} audit={owner ? await repo!.audit() : undefined} />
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
