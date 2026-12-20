import Link from "next/link";
import {
  Users,
  CalendarCheck,
  Wallet,
  Inbox,
  ArrowUpRight,
  Plus,
  Upload,
  ArrowRight,
} from "lucide-react";
import {
  day,
  displayDate,
  money,
  current,
  type Insights,
} from "./intelligence";
import type { Repo } from "@/server/repo/types";
import { Title } from "./Sales";
import { Avatar } from "@/app/Brand";
function Trends({ d }: { d: Insights }) {
  const first = new Date(day().slice(0, 7) + "-01");
  const months = Array.from({ length: 6 }, (_, i) => {
    const m = new Date(first);
    m.setUTCMonth(m.getUTCMonth() - 5 + i);
    return m.toISOString().slice(0, 7);
  });
  // A historical import can contain enquiries that predate the directory record.
  const firstSeen = d.people.map((p) =>
    [p.c.created_at, ...p.activity.map((r) => r.body.opened || r.body.date)]
      .filter(Boolean)
      .sort()[0]
      ?.slice(0, 7),
  );
  const values = months.map((m) => [
    firstSeen.filter((first) => first === m).length,
    d.bookings.filter((b) => b.body.booked?.startsWith(m)).length,
  ]);
  const max = Math.max(4, Math.ceil(Math.max(...values.flat()) / 4) * 4);
  return (
    <section>
      <div className="line">
        <h2>Growth & bookings</h2>
        <small>Last 6 months</small>
      </div>
      <div className="legend">
        <span>New customers</span>
        <span>Bookings</span>
      </div>
      <div className="graph">
        {months.map((m, i) => (
          <div key={m}>
            {values[i].map((n, j) => (
              <i key={j} style={{ height: (n / max) * 100 + "%" }}>
                <b>{n}</b>
              </i>
            ))}
            <small>
              {new Date(m + "-01").toLocaleString("en", {
                month: "short",
                timeZone: "UTC",
              })}
            </small>
          </div>
        ))}
      </div>
      <small>
        New customers by first recorded enquiry, interaction or directory entry.
      </small>
    </section>
  );
}
export async function Executive({ d, db }: { d: Insights; db: Repo }) {
  const { people, bookings, leads, payments } = d,
    review = await db.review(1);
  const names = new Map(people.map((p) => [p.c.id, p.c.display_name]));
  const upcoming = bookings
    .filter((t) => t.body.depart >= day() && t.body.stage === "Confirmed")
    .sort((a, b) => a.body.depart.localeCompare(b.body.depart));
  const places = new Map<string, number>();
  for (const r of bookings)
    places.set(r.body.destination, (places.get(r.body.destination) || 0) + 1);
  const priority = people
    .filter((p) => p.due)
    .sort((a, b) => a.next.localeCompare(b.next));
  const reactivate = people.filter((p) => p.inactive && p.eligible).length;
  const phones = people.flatMap((p) => p.c.phones).filter((p) => p.e164);
  const valid = people.filter((p) =>
    p.c.phones.some((n) => n.format_status === "valid"),
  ).length;
  const invalid = people.filter((p) =>
    p.c.phones.some((n) => n.format_status === "invalid"),
  ).length;
  const missing = people.filter((p) =>
    p.c.phones.every((n) => n.format_status === "missing"),
  ).length;
  const health = people.filter(
    (p) => !p.c.open && p.c.phones.some((n) => n.format_status === "valid"),
  ).length;
  const cards = [
    [
      "Total customers",
      people.length,
      "/contacts",
      Users,
      people.filter((p) => p.repeat).length + " repeat customers",
    ],
    [
      "New enquiries",
      leads.filter((l) => l.body.stage === "New enquiry").length,
      "/pipeline?stage=New+enquiry",
      Inbox,
      leads.length + " total enquiries",
    ],
    [
      "Confirmed bookings",
      bookings.length,
      "/bookings",
      CalendarCheck,
      leads.length
        ? ((bookings.length / leads.length) * 100).toFixed(1) +
          "% conversion incl. completed"
        : "No enquiries yet",
    ],
    [
      "Recorded revenue",
      money(payments.reduce((n, r) => n + +r.body.amount, 0)),
      "/bookings",
      Wallet,
      "Payments received · INR",
    ],
  ] as const;
  return (
    <>
      <Title
        name="Dashboard"
        summary="Business overview · All time unless indicated"
      >
        <Link className="secondary" href="/import">
          <Upload /> Import
        </Link>
        <Link className="button" href="/pipeline?new=1">
          <Plus /> New enquiry
        </Link>
      </Title>
      <div className="stats">
        {cards.map(([label, n, href, Icon, caption], i) => (
          <Link key={label} href={href}>
            <div className="line">
              <span className={"iconbox tone" + i}>
                <Icon />
              </span>
              <ArrowUpRight />
            </div>
            <strong>{n}</strong>
            <span>{label}</span>
            <small>{caption}</small>
          </Link>
        ))}
      </div>
      <div className="overview">
        <Trends d={d} />
        <section>
          <div className="line">
            <h2>Action centre</h2>
            <small>Live queues</small>
          </div>
          {(
            [
              ["Follow-ups due", priority.length, "/retention?opportunity=Due"],
              ["Duplicate pairs", review.total, "/review/duplicates"],
              ["Invalid phone", invalid, "/contacts?format=invalid"],
              ["Missing phone", missing, "/contacts?missing=yes"],
              [
                "Reactivation opportunities",
                reactivate,
                "/retention?opportunity=Reactivate",
              ],
            ] as const
          ).map(([name, n, url]) => (
            <Link key={name} className="task" href={url}>
              <b>{n}</b>
              {name}
              <ArrowRight />
            </Link>
          ))}
        </section>
      </div>
      <div className="overview">
        <section>
          <div className="line">
            <h2>Upcoming departures</h2>
            <Link href="/bookings?upcoming=1">All trips →</Link>
          </div>
          {!upcoming.length && (
            <p className="quiet">
              Add a confirmed booking with travel dates to see departures.
            </p>
          )}
          {upcoming.slice(0, 4).map(({ id, body: b }) => (
            <Link key={id} href={"/bookings?detail=" + id} className="shortcut">
              <Avatar name={names.get(b.customer) || ""} />
              {names.get(b.customer)}
              <span className="ml-auto">{b.destination}</span>
              <small>{displayDate(b.depart)}</small>
            </Link>
          ))}
        </section>
        <section>
          <h2>Popular destinations</h2>
          <small>By confirmed and completed bookings</small>
          {!places.size && <p className="quiet">No bookings yet.</p>}
          {Array.from(places)
            .sort((a, b) => b[1] - a[1])
            .slice(0, 5)
            .map(([name, n], i) => (
              <Link
                key={name}
                className="chart block"
                href={"/bookings?destination=" + encodeURIComponent(name)}
              >
                <div className="line">
                  {name}
                  <b>{n}</b>
                </div>
                <progress
                  aria-label={name}
                  className={"tone" + i}
                  value={n}
                  max={bookings.length}
                />
              </Link>
            ))}
        </section>
      </div>
      <section>
        <div className="line">
          <h2>Contact health</h2>
          <Link href="/contacts">Open directory →</Link>
        </div>
        <div className="facts">
          {(
            [
              [
                "Health score",
                people.length
                  ? Math.round((100 * health) / people.length) + "%"
                  : "—",
                "/contacts?format=valid&duplicate=no",
              ],
              [
                "Unique phone numbers",
                new Set(phones.map((n) => n.e164)).size,
                "/contacts",
              ],
              ["Format-valid customers", valid, "/contacts?format=valid"],
              [
                "Repeat customers",
                people.filter((p) => p.repeat).length,
                "/retention?opportunity=Repeat",
              ],
              [
                "Inactive customers",
                people.filter((p) => p.inactive).length,
                "/retention?opportunity=Inactive",
              ],
            ] as const
          ).map(([k, n, url]) => (
            <Link key={k} href={url}>
              <small>{k}</small>
              <b>{n}</b>
            </Link>
          ))}
        </div>
        <small>
          Health = customers with a format-valid number and no open duplicate ÷
          all customers. Format alone cannot establish reachability or WhatsApp
          availability.
        </small>
      </section>
      <div className="panels">
        <section>
          <div className="line">
            <h2>Duplicate review</h2>
            <Link href="/review/duplicates">Open queue →</Link>
          </div>
          {review.state.duplicate_candidates.slice(0, 4).map((p) => (
            <Link
              className="shortcut"
              key={p.id}
              href={"/review/duplicates?pair=" + p.id}
            >
              {names.get(p.contact_a)} · {names.get(p.contact_b)}
            </Link>
          ))}
          {!review.total && <p className="quiet">No pending pairs.</p>}
        </section>
        <section>
          <h2>Recent activity</h2>
          {d.rows.slice(0, 5).map((r) => (
            <p className="line my-3" key={r.id + r.rev}>
              <b>
                {r.body.name ||
                  r.body.destination ||
                  names.get(r.body.customer) ||
                  r.kind}
              </b>
              {r.body.stage || r.body.status || r.kind}
              <small>{displayDate(r.at)}</small>
            </p>
          ))}
          {!d.rows.length && (
            <p className="quiet">Saved activity will appear here.</p>
          )}
          <Link href="/campaigns">
            {current(d.rows, "campaign").length} campaigns · Preparation only →
          </Link>
        </section>
      </div>
    </>
  );
}
