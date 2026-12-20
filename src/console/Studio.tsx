"use client";
import { useEffect, useState, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Play, Download, Save, Copy, Film } from "lucide-react";
import { current, type EventRow } from "./intelligence";
import type { Fields } from "@/domain/model";
import {
  modes,
  styles,
  languages,
  defaults,
  quote,
  spec,
  initial,
  speech,
  scenes,
  scenePrompt,
  type Settings,
} from "./video";
import { saveBrand, videoAction } from "./videoActions";
import { AssetPreview, demoClip, put, useAsset } from "./media";
import { render, analyse, player } from "./render";

type Kit = typeof defaults;
type Job = { id: string; status: string; output: string; project: string };
export function Studio({
  unit,
  kit,
  query,
  videos,
  jobs,
  rate,
  cap,
}: {
  unit: string;
  kit: Kit;
  query: Fields;
  videos: EventRow[];
  jobs: Job[];
  rate: number;
  cap: number;
}) {
  const projects = current(videos, "video");
  const project = projects.find((r) => r.id === query.id);
  const data = spec.safeParse(
    videos.find((r) => r.id === query.id && r.rev === +query.rev)?.body ||
      project?.body,
  );
  const [v, set] = useState<Settings>(
    data.success
      ? data.data
      : {
          ...initial,
          name: query.destination || initial.name,
          destination: query.destination || initial.destination,
          offer: query.offer || initial.offer,
        },
  );
  const [id, identify] = useState(project?.id || ""),
    [rev, update] = useState(project?.rev || 0),
    [brand, change] = useState(kit);
  const [busy, lock] = useState(false),
    [note, tell] = useState(""),
    [savedOutput, show] = useState(project?.body.output || ""),
    [progress, track] = useState(0);
  const output = (project?.rev || 0) > rev ? project?.body.output : savedOutput;
  const canvas = useRef<HTMLCanvasElement>(null),
    router = useRouter();
  const publicLogo = process.env.NEXT_PUBLIC_JMD_LOGO || "";
  const video = useAsset(unit, v.source),
    voice = useAsset(unit, v.voice),
    uploadedLogo = useAsset(unit, brand.logo),
    logo = brand.logo
      ? uploadedLogo
      : /^\/(?![\/\\])/.test(publicLogo)
        ? publicLogo
        : "";
  const source = v.mode === "Edit video" ? video : demoClip;
  const job = jobs.find((j) => j.project === id);
  const paid = quote(v.duration, rate);
  const wrong = /\bJDM\b|JMD Vacation(?!s)|JMD Vacationss/i.test(
    [v.offer, v.prompt, v.script, brand.tagline].join(" "),
  );
  function patch(k: keyof Settings, value: string) {
    set((old) => ({
      ...old,
      [k]: value,
      ...(k === "duration" ? { end: String(+value - 1), start: "1" } : {}),
    }));
  }
  function field(
    k: keyof Settings,
    label: string,
    options?: readonly string[],
    type = "text",
  ) {
    return (
      <label>
        {label}
        {options ? (
          <select
            aria-label={label}
            value={v[k]}
            onChange={(e) => patch(k, e.target.value)}
          >
            {options.map((o) => (
              <option key={o}>{o}</option>
            ))}
          </select>
        ) : (
          <input
            type={type}
            value={v[k]}
            onChange={(e) => patch(k, e.target.value)}
          />
        )}
      </label>
    );
  }
  useEffect(() => {
    if (job && ["Running", "Awaiting approval"].includes(job.status)) {
      const timer = setInterval(() => router.refresh(), 15000);
      return () => clearInterval(timer);
    }
  }, [job, router]);
  useEffect(() => {
    if (!busy && source && canvas.current) {
      const controller = new AbortController();
      player(canvas.current, source, v, brand, logo)
        .then((p) => {
          if (!controller.signal.aborted) p.draw(+v.duration / 2);
        })
        .catch(() => {
          if (!controller.signal.aborted)
            tell("Could not open the media. Check the file or refresh.");
        });
      return () => controller.abort();
    }
  }, [v, brand, source, logo, busy]);
  async function upload(
    file: File | undefined,
    type: "source" | "voice" | "logo",
  ) {
    if (!file) return;
    lock(true);
    try {
      const extensions: Record<string, string> = {
        "video/mp4": "mp4",
        "video/webm": "webm",
        "image/png": "png",
        "image/jpeg": "jpg",
        "audio/mpeg": "mp3",
        "audio/wav": "wav",
        "audio/x-wav": "wav",
      };
      if (
        !extensions[file.type] ||
        !file.type.startsWith(
          type === "source" ? "video/" : type === "logo" ? "image/" : "audio/",
        ) ||
        (type === "source" && v.rights !== "yes")
      )
        throw Error();
      const description = await analyse(file, type);
      const key = await put(unit, file, extensions[file.type]);
      if (type === "logo") change({ ...brand, logo: key });
      else
        set((old) => ({
          ...old,
          [type]: key,
          ...(type === "source" ? { analysis: description } : {}),
        }));
      tell("Media loaded. Save the project or brand kit to keep it.");
    } catch {
      tell("Upload rejected. Check format, duration, permission and size.");
    } finally {
      lock(false);
    }
  }
  async function run(action: "draft" | "start" | "preview" | "queue" | "copy") {
    if (busy) return;
    if (
      wrong ||
      !spec.safeParse(v).success ||
      !source ||
      (v.source && !video) ||
      (brand.logo && !logo) ||
      [video, logo, voice].includes("error") ||
      (v.voice && !voice)
    ) {
      tell(
        "Check brand spelling, name, prompt, destination, file permission and overlay range (24–60 px, whole seconds inside duration).",
      );
      return;
    }
    const key = action === "copy" || !id ? crypto.randomUUID() : id;
    let version = action === "copy" ? 0 : rev,
      started = false;
    lock(true);
    tell("");
    track(0);
    const data =
      action === "copy" ? { ...v, name: v.name.slice(0, 68) + " copy" } : v;
    try {
      if (action !== "preview") {
        const r = await videoAction(
          data,
          key,
          version,
          action === "copy" ? "draft" : action,
          action === "queue" ? "request" : "",
        );
        version = r.rev;
        update(version);
        identify(key);
        set(data);
        show("");
        window.history.replaceState(null, "", "/video?id=" + key);
        started = action === "start";
        tell(
          started
            ? "Rendering in this tab. Keep it visible."
            : r.body.status + " · v" + version,
        );
      }
      if (action === "preview" || started) {
        const blob = await render(
          canvas.current!,
          source,
          v,
          brand,
          logo,
          voice,
          started,
          track,
        );
        if (started) {
          const asset = await put(unit, blob, "mp4");
          const done = await videoAction(v, key, version, "finish", asset);
          update(done.rev);
          show(asset);
          tell("MP4 saved to your creative library.");
        }
      }
    } catch {
      if (started) {
        try {
          const failed = await videoAction(v, key, version, "fail", "");
          update(failed.rev);
        } catch {}
      }
      tell(
        "Could not complete the operation. Check browser MP4 support, media access or reload the latest version before retrying.",
      );
    } finally {
      lock(false);
      router.refresh();
    }
  }
  function speak() {
    if (!("speechSynthesis" in window))
      return tell("Device speech unavailable. Upload approved audio.");
    const u = new SpeechSynthesisUtterance(speech(v, brand.pronunciation));
    u.lang = v.language === "Hindi" ? "hi-IN" : "en-IN";
    const voices = speechSynthesis.getVoices().filter((v) => v.localService);
    const voice =
      voices.find((v) => v.lang === u.lang) ||
      voices.find((v) => v.lang.startsWith(u.lang.slice(0, 2)));
    if (!voice)
      return tell(
        "No local voice in this language. Choose another language or upload approved audio.",
      );
    u.voice = voice;
    u.onerror = () => tell("Voice unavailable. Upload approved audio.");
    speechSynthesis.cancel();
    speechSynthesis.speak(u);
  }
  return (
    <div className="studio">
      <fieldset disabled={busy} className="studioLeft">
        <h2>Creation mode</h2>
        {modes.map((m) => (
          <button
            key={m}
            aria-pressed={m === v.mode}
            onClick={() =>
              set({ ...v, mode: m, rights: "no", analysis: "", source: "" })
            }
          >
            {m}
          </button>
        ))}
        <h2>Visual preset</h2>
        {field("style", "Style", styles)}
        <details>
          <summary>Brand kit</summary>
          <b>JMD Vacations</b>
          <small>
            jmdvacations.com · Confirm colours and assets before use.
          </small>
          <label>
            Approved logo · PNG/JPEG ≤2 MB
            <input
              type="file"
              accept="image/png,image/jpeg"
              onChange={(e) => upload(e.target.files?.[0], "logo")}
            />
          </label>
          {(["tagline", "contact", "pronunciation", "accent"] as const).map(
            (k) => (
              <label key={k}>
                {k}
                <input
                  type={k === "accent" ? "color" : "text"}
                  value={brand[k]}
                  onChange={(e) => change({ ...brand, [k]: e.target.value })}
                />
              </label>
            ),
          )}
          <button
            onClick={async () => {
              try {
                await saveBrand(brand);
                tell("Brand kit saved");
              } catch {
                tell("Check brand settings.");
              }
            }}
          >
            Save brand kit
          </button>
        </details>
        <h2>Project library</h2>
        <Link href="/video">+ New project</Link>
        {projects.map((r) => (
          <Link key={r.id} href={"/video?id=" + r.id}>
            {r.body.name}
            <small>
              {r.body.status} · v{r.rev}
            </small>
          </Link>
        ))}
        {unit === "owner" && (
          <small>
            Demo media stays on this device. Use only synthetic assets.
          </small>
        )}
      </fieldset>
      <section>
        <fieldset disabled={busy}>
          {field("name", "Project name")}
          <div className="inputgrid">
            {field("destination", "Destination")}
            {field("audience", "Audience")}
            {field("pack", "Package details")}
            {field("offer", "Promotional overlay")}
          </div>
          {v.mode !== "Text to video" && (
            <div className="source">
              <label>
                <input
                  type="checkbox"
                  checked={v.rights === "yes"}
                  onChange={(e) =>
                    patch("rights", e.target.checked ? "yes" : "no")
                  }
                />{" "}
                I have permission to use this video.
              </label>
              <label>
                MP4 or WebM · ≤40 MB, 60s
                <input
                  type="file"
                  accept="video/mp4,video/webm"
                  disabled={v.rights !== "yes"}
                  onChange={(e) => upload(e.target.files?.[0], "source")}
                />
              </label>
              <label>
                Or choose a saved video
                <select
                  disabled={v.rights !== "yes"}
                  value={v.source}
                  onChange={(e) => {
                    patch("source", e.target.value);
                    patch("analysis", "");
                  }}
                >
                  <option value="">Select output</option>
                  {videos
                    .filter((r) => r.body.output)
                    .map((r) => (
                      <option key={r.id + r.rev} value={r.body.output}>
                        {r.body.name} v{r.rev}
                      </option>
                    ))}
                  {jobs
                    .filter((j) => j.output)
                    .map((j) => (
                      <option key={j.id} value={j.output}>
                        Omni · {j.id.slice(0, 6)}
                      </option>
                    ))}
                </select>
              </label>
              {video && (
                <>
                  <small>Before · original input</small>
                  <video controls src={video} />
                </>
              )}
              <small>
                {v.analysis} · Visual estimates from sampled frames. Describe
                the offer and voiceover below.
              </small>
            </div>
          )}
          <label>
            {v.mode === "Text to video" ? "Scene prompt" : "Describe changes"}
            <textarea
              value={v.prompt}
              onChange={(e) => patch("prompt", e.target.value)}
              rows={3}
            />
          </label>
          <div className="actions">
            <button
              className="secondary"
              onClick={() =>
                patch(
                  "prompt",
                  v.prompt +
                    "\n" +
                    v.style +
                    " opening in " +
                    v.destination +
                    " for " +
                    v.audience +
                    ". Use a slow reveal, a detail cutaway and a quiet end frame.",
                )
              }
            >
              Expand with template
            </button>
            <a
              download="JMD-Flow.txt"
              href={
                "data:text/plain;charset=utf-8," +
                encodeURIComponent(
                  scenePrompt(v) +
                    "\nPost-production only: JMD Vacations · " +
                    v.offer +
                    " · " +
                    brand.contact +
                    "\n" +
                    speech(v, brand.pronunciation),
                )
              }
            >
              Export Flow prompt
            </a>
          </div>
        </fieldset>
        <div className="monitor">
          <canvas ref={canvas} aria-label="Composition preview" />
          <small>
            {v.mode === "Edit video"
              ? "Local edit · original audio muted"
              : "Illustrated alpine sample · no AI generation"}
          </small>
        </div>
        <p className="hint">
          Local preview uses crops, colour, timed titles and uploaded audio.
          Destination replacement and prompt-based scene edits require an
          approved provider job.
        </p>
        <div className="actions my-3">
          <button
            disabled={busy}
            className="secondary"
            onClick={() => run("preview")}
          >
            <Play /> Preview
          </button>
          <button disabled={busy} onClick={() => run("start")}>
            <Film /> Render MP4
          </button>
          <button
            disabled={busy}
            className="secondary"
            onClick={() => run("draft")}
          >
            <Save /> Draft
          </button>
          <button
            disabled={busy}
            className="secondary"
            onClick={() => run("copy")}
          >
            <Copy /> Duplicate
          </button>
        </div>
        {busy && (
          <progress value={Math.min(progress, +v.duration)} max={+v.duration} />
        )}
        <p role="status">
          {note ||
            (output
              ? "MP4 saved to your creative library."
              : project
                ? project.body.status + " · v" + project.rev
                : "")}
        </p>
        {output && (
          <div className="source">
            <h2>Last saved render</h2>
            <AssetPreview key={output} unit={unit} asset={output} />
            <Link className="button" href={"/campaigns?attachment=" + id}>
              Attach to campaign
            </Link>
          </div>
        )}
      </section>
      <fieldset disabled={busy} className="studioRight">
        <h2>Output</h2>
        <div className="inputgrid">
          {field("aspect", "Aspect", ["9:16", "16:9"])}
          {field("duration", "Seconds", ["4", "8", "16", "24"])}
          {field("resolution", "Resolution", ["720", "1080"])}
          {field("effect", "Colour", [
            "Original",
            "Warm",
            "Monochrome",
            "Vivid",
          ])}
        </div>
        <h2>Titles</h2>
        <div className="inputgrid">
          {field("position", "Position", ["Top", "Centre", "Bottom"])}
          {field("font", "Typeface", ["Inter", "Georgia", "Arial"])}
          {field("color", "Colour", undefined, "color")}
          {field("size", "Size · px", undefined, "number")}
          {field("start", "Start · s", undefined, "number")}
          {field("end", "End · s", undefined, "number")}
        </div>
        <small>First and last second reserved for the brand and CTA.</small>
        <h2>Voiceover</h2>
        {field("language", "Language", languages)}
        <label>
          Script
          <textarea
            rows={3}
            value={speech(v, brand.pronunciation)}
            onChange={(e) => patch("script", e.target.value)}
          />
        </label>
        {v.script && (
          <button className="secondary" onClick={() => patch("script", "")}>
            Restore language template
          </button>
        )}
        <button className="secondary" onClick={speak}>
          Hear device preview
        </button>
        <label>
          Approved MP3/WAV · ≤40 MB, 60s
          <input
            type="file"
            accept="audio/mpeg,audio/wav,audio/x-wav"
            onChange={(e) => upload(e.target.files?.[0], "voice")}
          />
        </label>
        {voice && (
          <>
            <audio controls src={voice} />
            <button className="secondary" onClick={() => patch("voice", "")}>
              Remove audio
            </button>
          </>
        )}
        <small>
          Only uploaded narration is included in exports. Longer audio is
          trimmed.
        </small>
        <h2>Google Omni</h2>
        {rate > 0 && cap >= paid ? (
          <>
            <small>
              Estimated USD {paid.toFixed(2)} · based on 8s scenes. Inputs and
              prompt go to Google only after operator approval. Only the first
              3s of a reference or 8s of an edit are used. Audio is replaced
              locally.
            </small>
            <button onClick={() => run("queue")}>Request approval</button>
          </>
        ) : (
          <small>Disabled · No paid requests. Use Flow export.</small>
        )}
      </fieldset>
      <section className="wide">
        <h2>Storyboard</h2>
        <div className="story">
          {scenes(v).map((line, i) => (
            <div key={i}>
              <small>
                0{i + 1} · {Math.round((i * +v.duration) / 3)}s
              </small>
              {line}
            </div>
          ))}
        </div>
        <label>
          Scene and transition instructions for the provider
          <textarea
            value={v.scene}
            onChange={(e) => patch("scene", e.target.value)}
          />
        </label>
        <h2>Versions & jobs</h2>
        {!id && <small>Save your first draft to start version history.</small>}
        {jobs
          .filter((j) => j.project === id)
          .map((j) => (
            <div key={j.id}>
              <small>
                {j.id} · {j.status}
              </small>
              {j.output && (
                <>
                  <AssetPreview unit={unit} asset={j.output} />
                  <small>
                    Use Edit video to apply exact branding before attaching.
                  </small>
                </>
              )}
            </div>
          ))}
        {videos
          .filter((r) => r.id === id)
          .map((r) => (
            <div key={r.rev} className="line my-2">
              <Link href={"/video?id=" + id + "&rev=" + r.rev}>
                Open v{r.rev} · {r.body.status}
              </Link>
              <small>
                {r.body.mode} · {r.body.duration}s
              </small>
              {r.body.output && (
                <details>
                  <summary>
                    <Download /> Compare output
                  </summary>
                  <AssetPreview unit={unit} asset={r.body.output} />
                </details>
              )}
            </div>
          ))}
        {project?.body.status === "Rendering" && !busy && (
          <p>
            Local render interrupted? Use Render MP4 to restart in this tab.
          </p>
        )}
      </section>
    </div>
  );
}
