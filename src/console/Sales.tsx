import Link from "next/link";
import type { Fields, Profile } from "@/domain/model";
import { Input, Select } from "@/app/ui";
import { Editor, Modal, Print, CustomerPicker } from "./Controls";
import {
  criteria,
  match,
  current,
  day,
  displayDate,
  stages,
  money,
  insights,
  categories,
  type EventRow,
  type Insights,
} from "./intelligence";
import { Avatar, Brand } from "@/app/Brand";

export function Title({
  name,
  summary,
  children,
}: {
  name: string;
  summary: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="line">
      <div>
        <h1>{name}</h1>
        <p className="hint">{summary}</p>
      </div>
      <div className="actions">{children}</div>
    </div>
  );
}
function TravelForm({
  d,
  r,
  booking = false,
  customer,
}: {
  d: Insights;
  r?: EventRow;
  booking?: boolean;
  customer?: string;
}) {
  const b: Fields = r?.body || {};
  return (
    <Editor
      op="lead"
      label={
        r ? "Save changes" : booking ? "Confirm booking" : "Create enquiry"
      }
    >
      <input
        type="hidden"
        name="view"
        value={booking ? "bookings" : "pipeline"}
      />
      {r ? (
        <>
          <input type="hidden" name="id" value={r.id} />
          <input type="hidden" name="rev" value={r.rev} />
          <input type="hidden" name="customer" value={b.customer} />
        </>
      ) : (
        <CustomerPicker
          options={d.people
            .filter((p) => p.c.lifecycle !== "archived")
            .map(({ c }) => [
              c.id,
              [c.display_name, c.city, c.phones[0]?.e164?.slice(-4)]
                .filter(Boolean)
                .join(" · ") || "Unnamed",
            ])}
          selected={customer}
        />
      )}
      <Input name="destination" value={b.destination} />
      <Input
        name="value"
        title="Booking value (₹)"
        type="number"
        value={b.value || "0"}
      />
      <Input
        name="depart"
        title="Departure"
        type="date"
        required={booking}
        value={b.depart}
      />
      <Input name="return" type="date" required={booking} value={b.return} />
      <Select
        name="stage"
        options={booking ? ["Confirmed", "Completed"] : stages}
        value={b.stage}
      />
      <Input
        name="follow"
        title="Follow-up date"
        type="date"
        required={false}
        value={b.follow}
      />
      <label className="wide">
        Notes & itinerary
        <textarea name="notes" defaultValue={b.notes} />
      </label>
    </Editor>
  );
}
export function Sales({
  d,
  f,
  booking,
}: {
  d: Insights;
  f: Fields;
  booking: boolean;
}) {
  const names = new Map(d.people.map((p) => [p.c.id, p.c.display_name]));
  const list = (booking ? d.bookings : d.leads).filter(
    (r) =>
      (!f.upcoming ||
        (r.body.depart >= day() && r.body.stage === "Confirmed")) &&
      (!f.stage || f.stage === r.body.stage) &&
      (!f.destination || r.body.destination === f.destination) &&
      (!f.customer || r.body.customer === f.customer) &&
      (!f.q ||
        [names.get(r.body.customer), r.body.destination, r.body.notes]
          .join(" ")
          .toLowerCase()
          .includes(f.q.toLowerCase())),
  );
  const chosen = list.find((r) => r.id === f.detail);
  if (chosen) {
    const b = chosen.body,
      paid = d.paid.get(chosen.id) || 0;
    return (
      <>
        <Title
          name={booking ? "Itinerary" : "Quotation"}
          summary="Review with the customer before printing."
        >
          <Link
            className="secondary"
            href={booking ? "/bookings" : "/pipeline"}
          >
            Back
          </Link>
          <Print />
        </Title>
        <section className="document">
          <Brand />
          <p>
            {booking ? "Travel itinerary" : "Travel quotation"} ·{" "}
            {chosen.id.slice(0, 8).toUpperCase()}
          </p>
          <h2>{b.destination}</h2>
          <p>
            {names.get(b.customer)} · {displayDate(b.depart)} –{" "}
            {displayDate(b.return)}
          </p>
          <hr />
          <p className="whitespace-pre-wrap">
            {b.notes || "Itinerary details pending"}
          </p>
          <hr />
          <b>Total {money(b.value)}</b>
          {booking && (
            <>
              <p>
                Paid {money(paid)} · Balance {money(+b.value - paid)}
              </p>
              {d.payments
                .filter((p) => p.body.lead === chosen.id)
                .map((p) => (
                  <p key={p.id}>
                    {displayDate(p.body.date)} · {money(p.body.amount)} ·{" "}
                    {p.body.note}
                  </p>
                ))}
            </>
          )}
          <small>JMD Vacations · jmdvacations.com</small>
        </section>
      </>
    );
  }
  const byDate = list
    .slice()
    .sort((a, b) => a.body.depart.localeCompare(b.body.depart));
  return (
    <>
      <Title
        name={booking ? "Bookings" : "Sales pipeline"}
        summary={
          booking
            ? "Travel dates, receipts and outstanding balances"
            : "Track an enquiry from first contact to departure."
        }
      >
        {booking && (
          <Link href="/bookings?upcoming=1" className="secondary">
            Upcoming trips
          </Link>
        )}
        <Modal
          initiallyOpen={f.new === "1"}
          primary
          title={booking ? "New booking" : "New enquiry"}
        >
          <TravelForm d={d} booking={booking} customer={f.customer} />
        </Modal>
      </Title>
      {f.saved && <p role="status">Saved. Your dashboard is up to date.</p>}
      <form className="actions">
        <label>
          Find by traveller or destination
          <input name="q" defaultValue={f.q} />
        </label>
        <button>Search</button>
        <Link href={booking ? "/bookings" : "/pipeline"}>Clear filters</Link>
      </form>
      {booking ? (
        <section className="booklist">
          {!list.length && (
            <p>
              No matching bookings. Confirm a dated enquiry or add a booking.
            </p>
          )}
          {byDate.map((r) => {
            const b = r.body,
              paid = d.paid.get(r.id) || 0;
            return (
              <article key={r.id} className="line">
                <div>
                  <Link href={"/contacts/" + b.customer}>
                    {names.get(b.customer)}
                  </Link>
                  <h2>{b.destination}</h2>
                  <small>
                    {b.stage} · {displayDate(b.depart)} –{" "}
                    {displayDate(b.return)}
                  </small>
                </div>
                <div>
                  <b>{money(b.value)}</b>
                  <small>
                    Received {money(paid)} · Due {money(+b.value - paid)}
                  </small>
                </div>
                <div className="actions">
                  <Link href={"/bookings?detail=" + r.id}>Itinerary</Link>
                  <Modal title="Edit booking">
                    <TravelForm r={r} d={d} booking />
                  </Modal>
                  {paid < +b.value && (
                    <Modal title="Record payment">
                      <p>
                        {names.get(b.customer)} · {b.destination} ·{" "}
                        {money(+b.value - paid)} due
                      </p>
                      <Editor op="payment" label="Record receipt">
                        <input type="hidden" name="lead" value={r.id} />
                        <input
                          type="hidden"
                          name="request"
                          value={crypto.randomUUID()}
                        />
                        <Input
                          name="amount"
                          type="number"
                          title="Received (₹)"
                        />
                        <Input name="date" type="date" value={day()} />
                        <Input
                          name="note"
                          title="Reference (no card details)"
                          required={false}
                        />
                      </Editor>
                    </Modal>
                  )}
                </div>
              </article>
            );
          })}
        </section>
      ) : (
        <div className="kanban">
          {stages
            .filter((s) => !f.stage || s === f.stage)
            .map((s, i) => {
              const cards = list.filter((r) => r.body.stage === s);
              return (
                <div key={s} className={"lane tone" + (i % 5)}>
                  <h2>
                    {s}
                    <span>{cards.length}</span>
                  </h2>
                  <small>
                    {money(cards.reduce((v, r) => v + +r.body.value, 0))}
                  </small>
                  {!cards.length && <p className="hint">No enquiries</p>}
                  {cards.map((r) => (
                    <article key={r.id}>
                      <Link href={"/contacts/" + r.body.customer}>
                        {names.get(r.body.customer)}
                      </Link>
                      <p>{r.body.destination}</p>
                      <b>{money(r.body.value)}</b>
                      <small>
                        {r.body.depart && displayDate(r.body.depart)}
                      </small>
                      {r.body.follow && (
                        <span
                          className="badge"
                          data-state={
                            r.body.follow <= day() ? "pending review" : "active"
                          }
                        >
                          Follow up {displayDate(r.body.follow)}
                        </span>
                      )}
                      <p className="hint">{r.body.notes}</p>
                      <div className="actions">
                        <Modal title="Update stage">
                          <TravelForm d={d} r={r} />
                        </Modal>
                        <Link href={"/pipeline?detail=" + r.id}>Quote</Link>
                      </div>
                    </article>
                  ))}
                </div>
              );
            })}
        </div>
      )}
    </>
  );
}
export function Customer360({ rows, c }: { rows: EventRow[]; c: Profile }) {
  const p = insights(rows, [c]).people[0],
    b = p.details;
  return (
    <section className="profile360">
      <div className="line">
        <h2>Customer 360°</h2>
        <div className="actions">
          <Link href={"/pipeline?customer=" + c.id}>Enquiries</Link>
          <Link href={"/bookings?customer=" + c.id}>Bookings</Link>
          <Modal title="Edit preferences">
            <Editor op="crm" label="Save preferences">
              <input name="customer" type="hidden" value={c.id} />
              <input
                type="hidden"
                name="rev"
                value={
                  current(rows, "crm").find((r) => r.id === c.id)?.rev || 0
                }
              />
              <Select name="category" options={categories} value={b.category} />
              <Input
                name="follow"
                type="date"
                title="Next follow-up"
                value={b.follow}
                required={false}
              />
              <Input
                name="low"
                type="number"
                title="Min budget (₹)"
                value={b.low}
                required={false}
              />
              <Input
                name="high"
                type="number"
                title="Max budget (₹)"
                value={b.high}
                required={false}
              />
              {["birthday", "anniversary"].map((k) => (
                <Input
                  key={k}
                  name={k}
                  title={k + " (MM-DD)"}
                  value={b[k]}
                  required={false}
                />
              ))}
            </Editor>
          </Modal>
          <Modal title="Log interaction" primary>
            <Editor op="interaction" label="Save interaction">
              <input type="hidden" name="customer" value={c.id} />
              <Select
                name="channel"
                options={["Call", "WhatsApp", "Email", "Meeting", "Note"]}
              />
              <Input name="date" type="date" value={day()} />
              <label className="wide">
                Summary
                <textarea required name="note" />
              </label>
            </Editor>
          </Modal>
        </div>
      </div>
      <div className="facts">
        {Object.entries({
          Category: b.category || "Unassigned",
          Engagement: p.inactive
            ? "Inactive"
            : p.repeat
              ? "Repeat"
              : p.last
                ? "Recent"
                : "No history",
          "Booked value": money(p.value),
          Budget: [b.low, b.high].filter(Boolean).map(money).join(" – ") || "—",
          "Last interaction / trip": displayDate(p.last),
          "Follow-up": displayDate(p.next),
        }).map(([k, v]) => (
          <div key={k}>
            <small>{k}</small>
            <b>{v}</b>
          </div>
        ))}
      </div>
      <details>
        <summary>
          Bookings and communication history ({p.activity.length})
        </summary>
        {p.activity.map((e) => (
          <p key={e.id}>
            {e.kind === "interaction"
              ? [displayDate(e.body.date), e.body.channel, e.body.note].join(
                  " · ",
                )
              : [
                  displayDate(e.body.depart),
                  e.body.destination,
                  e.body.stage,
                  money(e.body.value),
                ].join(" · ")}
          </p>
        ))}
        {!p.activity.length && <p>No activity logged yet.</p>}
      </details>
    </section>
  );
}
export function Retention({ d, f }: { d: Insights; f: Fields }) {
  const saved = current(d.rows, "group");
  const group = saved.find((g) => g.id === f.group);
  const filter = group?.body || f;
  const list = d.people.filter((p) => match(p, filter));
  const page = Math.max(1, Math.floor(Number(f.page) || 1));
  const href = (n: number) =>
    "/retention?" + new URLSearchParams({ ...f, page: String(n) });
  return (
    <>
      <Title
        name="Retention centre"
        summary="Build audiences from booking history, timing and consent."
      >
        {group && (
          <Link className="button" href={"/campaigns?group=" + group.id}>
            Prepare campaign
          </Link>
        )}
      </Title>
      <div className="stats">
        {["Due", "Rebook", "Inactive", "Reactivate"].map((o, i) => (
          <Link
            key={o}
            href={"/retention?opportunity=" + o}
            aria-current={filter.opportunity === o ? "page" : undefined}
          >
            <small>
              {
                [
                  "Due for follow-up",
                  "Rebooking opportunities",
                  "Inactive · 180 days",
                  "Ready to reactivate",
                ][i]
              }
            </small>
            <strong>
              {d.people.filter((p) => match(p, { opportunity: o })).length}
            </strong>
          </Link>
        ))}
      </div>
      <section>
        <div className="line">
          <h2>{group?.body.name || "Audience builder"}</h2>
          <Link href="/retention">Reset</Link>
        </div>
        <p className="hint">
          Rebooking requires a trip at least 90 days ago with no upcoming trip.
          Reactivation requires 180 days without contact or travel. Both require
          eligible WhatsApp consent.
        </p>
        <div className="actions my-3">
          {saved.map((r) => (
            <Link key={r.id} className="chip" href={"/retention?group=" + r.id}>
              {r.body.name}
            </Link>
          ))}
        </div>
        <form key={JSON.stringify(filter)}>
          <div className="inputgrid filtersgrid">
            {Object.entries({
              interest: "Preferred destination",
              previous: "Past booking destination",
              minBudget: "Min budget ₹",
              maxBudget: "Max budget ₹",
              minTrips: "Bookings ≥",
              minValue: "Booked value ≥ ₹",
              idle: "Inactive days ≥",
              recent: "Travel in last N days",
            }).map(([name, title], i) => (
              <Input
                key={name}
                type={i > 1 ? "number" : "text"}
                name={name}
                title={title}
                value={filter[name]}
                required={false}
              />
            ))}
            <Select
              name="category"
              options={categories}
              any
              value={filter.category}
            />
            <Select
              name="occasion"
              title="Next 30 days"
              options={["birthday", "anniversary"]}
              any
              value={filter.occasion}
            />
            <Select
              name="permission"
              title="WhatsApp consent"
              options={["opted_in", "unknown", "opted_out", "pending review"]}
              any
              value={filter.permission}
            />
            <Select
              name="opportunity"
              options={[
                "Due",
                "Repeat",
                "Rebook",
                "Inactive",
                "Reactivate",
                "Unique",
              ]}
              any
              value={filter.opportunity}
            />
            {filter.ids && (
              <input type="hidden" name="ids" value={filter.ids} />
            )}
          </div>
          <button className="mt-4">View audience</button>
        </form>
        <div className="line mt-5">
          <h2>
            {list.length} matching{" "}
            {list.length === 1 ? "customer" : "customers"}
          </h2>
          <Link href="/retention">Clear filters</Link>
          <Modal title="Save audience">
            <Editor op="group" label="Save audience">
              {criteria.map((k) => (
                <input key={k} type="hidden" name={k} value={filter[k] || ""} />
              ))}
              <Input name="name" title="Audience name" />
            </Editor>
          </Modal>
        </div>
        {!list.length && (
          <p className="quiet">
            No matches. Clear a filter to broaden your audience.
          </p>
        )}
        {list
          .slice((page - 1) * 50, page * 50)
          .map(
            ({ c, value, next, last, eligible, inactive, repeat, trips }) => (
              <Link className="shortcut" key={c.id} href={"/contacts/" + c.id}>
                <Avatar name={c.display_name} />
                <span>
                  {c.display_name}
                  <small>
                    {[
                      c.city,
                      repeat ? "Repeat" : "",
                      inactive ? "Inactive" : "",
                      eligible
                        ? "WhatsApp eligible"
                        : "Consent or phone review",
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </small>
                </span>
                <span className="ml-auto text-right">
                  {money(value)} · {trips.length} bookings
                  <small>
                    Last {displayDate(last)} · Follow up {displayDate(next)}
                  </small>
                </span>
              </Link>
            ),
          )}
        <div className="line">
          {page > 1 && <Link href={href(page - 1)}>Previous</Link>}
          {page * 50 < list.length && <Link href={href(page + 1)}>Next</Link>}
        </div>
      </section>
    </>
  );
}
