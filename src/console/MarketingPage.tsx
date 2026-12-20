import Link from "next/link";
import { Title } from "./Sales";
import {
  current,
  groupsFor,
  reach,
  selectPeople,
  displayDate,
  type Insights,
} from "./intelligence";
import { Creative, Campaign } from "./Marketing";
import type { Fields, State } from "@/domain/model";
export function Marketing({
  d,
  f,
  segments,
  creative,
  unit,
}: {
  d: Insights;
  f: Fields;
  segments: State["segments"];
  creative: boolean;
  unit: string;
}) {
  const library = [
    ...current(d.rows, "creative"),
    ...current(
      d.rows.filter((r) => r.body.status === "Ready"),
      "video",
    ),
  ];
  const campaigns = current(d.rows, "campaign");
  if (creative)
    return (
      <>
        <Title
          name="Creative studio"
          summary="Write promotions, plan reels and reuse approved content."
        >
          <Link className="button" href="/video">
            Video studio
          </Link>
        </Title>
        <Creative key={f.id} item={library.find((r) => r.id === f.id)} />
        <section>
          <h2>Creative library</h2>
          {library.map((r) => (
            <div key={r.id} className="line my-4">
              <Link
                href={
                  (r.kind === "video" ? "/video" : "/creative") + "?id=" + r.id
                }
              >
                {r.body.name}
              </Link>
              <small>{r.body.format || r.body.mode}</small>
              <Link href={"/campaigns?attachment=" + r.id}>
                Attach to campaign
              </Link>
            </div>
          ))}
          {!library.length && (
            <p className="quiet">
              Save a template or export a video to add it here.
            </p>
          )}
        </section>
      </>
    );
  // A prepared draft must continue to point to the reviewed render even
  // after the editor has saved a newer cut under the same project.
  const versions = [
    ...current(d.rows, "creative"),
    ...d.rows.filter((r) => r.kind === "video" && r.body.status === "Ready"),
  ];
  const groups = groupsFor(d.rows, segments),
    initial = campaigns.find((c) => c.id === f.id),
    g =
      groups.find((g) => g.id === (f.group || initial?.body.group)) ||
      groups[0],
    list = selectPeople(d, g),
    { included, reasons } = reach(list),
    sample = included[0]?.c;
  return (
    <>
      <Title
        name="Campaign studio"
        summary="WhatsApp · Drafts and preparation only. No delivery provider connected."
      >
        <Link className="secondary" href="/retention">
          Build an audience
        </Link>
      </Title>
      {f.saved && <p role="status">Campaign saved. No messages sent.</p>}
      <section>
        <h2>1 · Select audience</h2>
        <div className="actions mt-3">
          {groups.map((a) => (
            <Link
              key={a.id}
              className={g === a ? "button" : "secondary"}
              href={
                "/campaigns?" +
                new URLSearchParams({
                  group: a.id,
                  id: f.id || "",
                  attachment: f.attachment || "",
                })
              }
            >
              {a.name}
            </Link>
          ))}
        </div>
      </section>
      <Campaign
        key={JSON.stringify(f)}
        unit={unit}
        group={g.id}
        name={sample?.display_name || ""}
        destination={sample?.travel_interests[0] || ""}
        count={included.length}
        total={list.length}
        reasons={reasons}
        items={versions}
        initial={initial}
        attachment={f.attachment}
      />
      <section>
        <h2>Campaign history</h2>
        {!campaigns.length && (
          <p className="quiet">Your saved drafts will appear here.</p>
        )}
        {campaigns.map(({ id, body: b, at }) => (
          <div className="line my-3" key={id}>
            <b>{b.name}</b>
            <small>
              {b.audience || "All customers"} · {displayDate(at)} · {b.status}{" "}
              {b.count && " · " + b.count + " eligible at save"}
            </small>
            <Link href={"/campaigns?id=" + id}>Reuse</Link>
          </div>
        ))}
      </section>
    </>
  );
}
