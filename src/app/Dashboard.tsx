import Link from "next/link";
import {
  ArrowUpRight,
  Users,
  Files,
  PhoneOff,
  TriangleAlert,
  ChevronRight,
  Plus,
  Upload,
  Layers,
  CheckCircle2,
} from "lucide-react";
import type { Repo } from "@/server/repo/types";
import { Avatar } from "./Brand";

export default async function Dashboard({ db }: { db: Repo }) {
  const [directory, review, segments] = await Promise.all([
    db.list({}, 1),
    db.review(1),
    db.segments(),
  ]);
  const { total, gaps } = directory;
  const saved = segments.filter((s) => !s.archived);
  const cards = [
    { name: "Total contacts", value: total, href: "/contacts", icon: Users },
    {
      name: "Duplicate pairs",
      value: review.total,
      href: "/review/duplicates",
      icon: Files,
    },
    {
      name: "Missing phone",
      value: gaps["Missing phone"],
      href: "/contacts?missing=yes",
      icon: PhoneOff,
    },
    {
      name: "Invalid phone",
      value: gaps["Invalid phone"],
      href: "/contacts?format=invalid",
      icon: TriangleAlert,
    },
  ];
  const people = new Map(
    review.state.contacts.map((c) => [
      c.id,
      c.display_name || "Unnamed contact",
    ]),
  );
  return (
    <>
      <div className="hero">
        <h1>Dashboard</h1>
        <p>Contact quality and review queues</p>
        <div className="actions">
          <Link className="button" href="/contacts/new">
            <Plus />
            Add contact
          </Link>
          <Link className="secondary" href="/import">
            <Upload />
            Import contacts
          </Link>
        </div>
      </div>
      <div className="tiles">
        {cards.map(({ name, value, href, icon: Icon }, i) => (
          <Link href={href} key={name}>
            <span className={"iconbox tone" + i}>
              <Icon />
            </span>
            <ArrowUpRight />
            <strong>{value.toLocaleString("en-IN")}</strong>
            {name}
          </Link>
        ))}
      </div>
      <div className="panels">
        <section>
          <div className="line">
            <h2>Contact quality</h2>
            <Link href="/contacts">Directory →</Link>
          </div>
          <p className="hint">Contacts with each gap across all records</p>
          {total ? (
            Object.entries(gaps).map(([name, n], i) => (
              <div key={name} className="chart">
                <div className="line">
                  {name}
                  <b>{n.toLocaleString("en-IN")}</b>
                </div>
                <progress
                  className={"tone" + i}
                  aria-label={name}
                  value={n}
                  max={total}
                />
              </div>
            ))
          ) : (
            <p className="quiet">
              Import a list or add your first contact to see data gaps.
            </p>
          )}
        </section>
        <section>
          <div className="line">
            <h2>Duplicate review</h2>
            <Link href="/review/duplicates">Open queue →</Link>
          </div>
          <p className="hint">Pairs waiting for a decision</p>
          {review.state.duplicate_candidates.slice(0, 4).map((d) => (
            <Link
              key={d.id}
              className="shortcut"
              href={"/review/duplicates#pair-" + d.id}
            >
              <Avatar name={people.get(d.contact_a) || ""} />
              <span>
                {people.get(d.contact_a)}
                <small>{people.get(d.contact_b)}</small>
              </span>
              <ChevronRight />
            </Link>
          ))}
          {!review.total && (
            <p className="quiet">
              <CheckCircle2 /> No open pairs
            </p>
          )}
        </section>
      </div>
      <section>
        <div className="line">
          <h2>Saved segments</h2>
          <Link href="/segments">Manage →</Link>
        </div>
        {saved.length ? (
          <div className="actions mt-4">
            {saved.slice(0, 6).map((s) => (
              <Link
                className="secondary"
                key={s.id}
                href={
                  "/contacts?" +
                  new URLSearchParams({ ...s.filter, segment: s.id })
                }
              >
                <Layers />
                {s.name}
              </Link>
            ))}
          </div>
        ) : (
          <p className="hint">
            Save your favourite filters in Contacts to access them here.
          </p>
        )}
      </section>
    </>
  );
}
