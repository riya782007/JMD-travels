"use client";
import Link from "next/link";
import { useState } from "react";
import { Send, Check, FileVideo, Copy } from "lucide-react";
import { personalise, type EventRow } from "./intelligence";
import { Editor } from "./Controls";
import { AssetPreview } from "./media";

const offers = {
  Festival:
    "Celebrate the festive break in {{destination}}. Shall we share a family itinerary?",
  Seasonal:
    "Planning a winter escape? Explore {{destination}} with dates that work for you.",
  Destination:
    "Discover {{destination}} with a tailor-made holiday. Reply for package options.",
  Reactivation:
    "It’s been a while since your last trip. Would you like new ideas for {{destination}}?",
};
export function Campaign({
  group,
  items,
  name,
  destination,
  count,
  total,
  reasons,
  initial,
  attachment,
  unit,
}: {
  group: string;
  items: EventRow[];
  name: string;
  destination: string;
  count: number;
  total: number;
  reasons: Record<string, number>;
  initial?: EventRow;
  attachment?: string;
  unit: string;
}) {
  const ref = (i: EventRow) => i.id + "@" + i.rev;
  const preferred = items.find((i) =>
    attachment
      ? i.id === attachment
      : i.id === initial?.body.attachment &&
        (!initial?.body.attachmentRev ||
          String(i.rev) === initial.body.attachmentRev),
  );
  const [text, set] = useState(initial?.body.text || ""),
    [place, choose] = useState(initial?.body.destination || ""),
    [asset, attach] = useState(preferred ? ref(preferred) : ""),
    [preview, open] = useState(false);
  const selected = items.find((i) => ref(i) === asset);
  const output = personalise(text, name, place || destination);
  return (
    <div className="overview">
      <section>
        <div className="line">
          <h2>2 · Choose a template</h2>
          <span className="badge" data-state="pending review">
            Preparation only
          </span>
        </div>
        <div className="actions my-4">
          {Object.entries(offers).map(([label, v]) => (
            <button
              key={label}
              className="secondary"
              onClick={() => {
                set(
                  "Hi {{name}}, " +
                    v +
                    " — JMD Vacations. Reply STOP to opt out.",
                );
                open(false);
              }}
            >
              {label}
            </button>
          ))}
        </div>
        <Editor
          op="campaign"
          label={preview ? "Confirm preparation" : "Save draft"}
        >
          <input type="hidden" name="group" value={group} />
          <input type="hidden" name="expected" value={count} />
          <input type="hidden" name="attachment" value={selected?.id || ""} />
          <input
            type="hidden"
            name="attachmentRev"
            value={selected?.rev || ""}
          />
          <input
            type="hidden"
            name="status"
            value={preview ? "Prepared" : "Draft"}
          />
          <label>
            Campaign name
            <input name="name" required defaultValue={initial?.body.name} />
          </label>
          <label>
            Destination override
            <input
              name="destination"
              placeholder="Use customer preference"
              value={place}
              onChange={(e) => {
                choose(e.target.value);
                open(false);
              }}
            />
          </label>
          <label className="wide">
            3 · Personalise message
            <textarea
              required
              name="text"
              rows={5}
              value={text}
              onChange={(e) => {
                set(e.target.value);
                open(false);
              }}
            />
          </label>
          <div className="actions wide">
            {["{{name}}", "{{destination}}"].map((v) => (
              <button
                key={v}
                type="button"
                className="secondary"
                onClick={() => {
                  set(text + " " + v);
                  open(false);
                }}
              >
                {v}
              </button>
            ))}
          </div>
          <label className="wide">
            4 · Attach a saved creative
            <select
              value={asset}
              onChange={(e) => {
                attach(e.target.value);
                open(false);
              }}
            >
              <option value="">Text only</option>
              {items.map((i) => (
                <option key={ref(i)} value={ref(i)}>
                  {i.body.name} · {i.kind} v{i.rev}
                </option>
              ))}
            </select>
          </label>
          {selected?.kind === "creative" && (
            <button
              type="button"
              className="secondary"
              onClick={() => {
                set(selected.body.text);
                attach("");
                open(false);
              }}
            >
              Use saved copy
            </button>
          )}
          {preview ? (
            <label className="wide">
              <input type="checkbox" name="review" value="yes" required /> I
              checked the preview and {count} eligible recipients. No messages
              will be sent.
            </label>
          ) : (
            <button
              className="secondary wide"
              type="button"
              disabled={!count || !text.trim()}
              onClick={() => open(true)}
            >
              5 · Review & confirm
            </button>
          )}
        </Editor>
      </section>
      <section>
        <h2>WhatsApp preview</h2>
        <small>
          First eligible recipient · {count} of {total} eligible
        </small>
        <div className="mobilemsg">
          <b>JMD Vacations</b>
          <div>
            {selected?.kind === "video" && (
              <AssetPreview unit={unit} asset={selected.body.output} />
            )}
            <p>{output || "Choose a template or write a message."}</p>
            {selected?.kind === "creative" && (
              <p>
                {personalise(selected.body.text, name, place || destination)}
              </p>
            )}
            <Send />
          </div>
        </div>
        <p>{total - count} excluded</p>
        {Object.entries(reasons).map(([r, n]) => (
          <small key={r}>
            {r} · {n}
          </small>
        ))}
        {!count && (
          <p className="hint">
            No eligible contacts. Review consent in the customer profile.
          </p>
        )}
        <small>
          Consent and phone checks do not establish WhatsApp availability.
          Delivery is disabled.
        </small>
      </section>
    </div>
  );
}
export function Creative({ item }: { item?: EventRow }) {
  const [place, setPlace] = useState(item?.body.destination || "Kerala"),
    [offer, setOffer] = useState("5 nights · Private transfers"),
    [style, setStyle] = useState("Family holiday"),
    [format, select] = useState(item?.body.format || "Offer caption"),
    [copy, edit] = useState(item?.body.text || ""),
    [notice, note] = useState("");
  const story = [
    "Open on an unmistakable view of " + place,
    "Follow a " + style.toLowerCase() + " experience in close-up",
    "End on a wide evening view with space for the offer",
  ];
  function generate() {
    const drafts: Record<string, string> = {
      "Offer caption":
        place +
        " is calling. " +
        offer +
        ". Plan your " +
        style.toLowerCase() +
        " with JMD Vacations. Enquire for dates and terms.",
      WhatsApp:
        "Hi {{name}}, how about " +
        place +
        "? " +
        offer +
        ". Ask JMD Vacations for your itinerary. Reply STOP to opt out.",
      "Campaign idea":
        style +
        " in " +
        place +
        " · Reach travellers interested in " +
        place +
        ". Lead with a destination reel, follow with “" +
        offer +
        "” and invite them to request dates. Use only opted-in recipients.",
      "Reel script":
        story.map((s, i) => i * 4 + "–" + (i * 4 + 4) + "s · " + s).join("\n") +
        "\nVoiceover: Explore " +
        place +
        " with Jay Em Dee Vacations. " +
        offer +
        ".\nEnd card: JMD Vacations · jmdvacations.com",
      "Flow prompt":
        style +
        " in " +
        place +
        ". " +
        story.join(". ") +
        ". Natural light. No text, signage, logos or dialogue.\nPost-production only: " +
        offer +
        " · JMD Vacations.",
    };
    edit(drafts[format]);
    note("");
  }
  return (
    <section>
      <h2>Template writer</h2>
      <p className="hint">
        Local templates · No AI requests. Pronounce JMD as Jay Em Dee.
      </p>
      <div className="inputgrid my-4">
        <label>
          Destination
          <input value={place} onChange={(e) => setPlace(e.target.value)} />
        </label>
        <label>
          Offer
          <input value={offer} onChange={(e) => setOffer(e.target.value)} />
        </label>
        <label>
          Audience
          <input value={style} onChange={(e) => setStyle(e.target.value)} />
        </label>
        <label>
          Format
          <select value={format} onChange={(e) => select(e.target.value)}>
            {[
              "Offer caption",
              "WhatsApp",
              "Campaign idea",
              "Reel script",
              "Flow prompt",
            ].map((k) => (
              <option key={k}>{k}</option>
            ))}
          </select>
        </label>
      </div>
      <div className="actions">
        <button disabled={!place.trim()} onClick={generate}>
          Generate copy
        </button>
        <Link
          href={
            "/video?destination=" +
            encodeURIComponent(place) +
            "&offer=" +
            encodeURIComponent(offer)
          }
        >
          <FileVideo className="inline" /> Open video studio
        </Link>
      </div>
      {copy && (
        <Editor op="creative" label="Save creative">
          <input type="hidden" name="destination" value={place} />
          <input type="hidden" name="format" value={format} />
          <label className="wide">
            Saved template name
            <input name="name" required defaultValue={place + " · " + format} />
          </label>
          <label className="wide">
            Editable copy
            <textarea
              name="text"
              value={copy}
              onChange={(e) => edit(e.target.value)}
              rows={7}
            />
          </label>
          <span className="wide">
            {!copy.includes("JMD Vacations") ||
            /JDM|JMD Vacation(?!s)/i.test(copy) ? (
              "Check spelling. Use JMD Vacations."
            ) : (
              <>
                <Check className="inline" /> Exact brand name present
              </>
            )}
          </span>
          <button
            type="button"
            className="secondary"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(copy);
                note("Copied");
              } catch {
                note("Select the text to copy manually");
              }
            }}
          >
            <Copy /> Copy
          </button>
          {notice}
        </Editor>
      )}
    </section>
  );
}
