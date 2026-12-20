"use server";
import { memory, server, session } from "@/server/session";
import { entry, insist } from "./operations";
import { current, type EventRow } from "./intelligence";
import { brand, media, quote, spec, type Settings } from "./video";
import { z } from "zod";
import { revalidatePath } from "next/cache";

async function access() {
  const db = await session();
  insist(db?.actor.role === "owner", "Sign in as owner");
  return db;
}
async function bucket() {
  insist(!memory, "Storage disabled");
  return (await server()).storage.from("jmd-private");
}
export async function mediaLink(key: string, upload = false, download = false) {
  const db = await access();
  insist(media.test(key), "Unknown file");
  const path = db.actor.id + "/" + key;
  const store = await bucket();
  const { data, error } = upload
    ? await store.createSignedUploadUrl(path)
    : await store.createSignedUrl(
        path,
        900,
        download ? { download: "JMD-Vacations.mp4" } : {},
      );
  if (error) throw Error("Private media unavailable");
  return data.signedUrl;
}
export async function checkAsset(key: string) {
  const db = await access();
  insist(!memory && media.test(key), "Invalid key");
  const { data, error } = await (
    await bucket()
  ).download(db.actor.id + "/" + key);
  if (error || !data.size || data.size > 41943040) return false;
  if (/\.(jpg|png)$/.test(key)) {
    const head = new Uint8Array(await data.slice(0, 8).arrayBuffer());
    return (
      data.size <= 2097152 &&
      (key.endsWith(".jpg")
        ? head[0] === 255 && head[1] === 216
        : head[0] === 137 && head[1] === 80)
    );
  }
  const { Input, BlobSource, MP4, WEBM, WAVE, MP3 } =
    await import("mediabunny");
  const video = /\.(mp4|webm)$/.test(key);
  const input = new Input({
    source: new BlobSource(data),
    formats: [
      key.endsWith("mp4")
        ? MP4
        : key.endsWith("webm")
          ? WEBM
          : key.endsWith("wav")
            ? WAVE
            : MP3,
    ],
  });
  try {
    const length = await input.computeDuration();
    return (
      length > 0 &&
      length <= 61 &&
      !!(video
        ? await input.getPrimaryVideoTrack()
        : await input.getPrimaryAudioTrack())
    );
  } catch {
    return false;
  } finally {
    input.dispose();
  }
}
export async function saveBrand(input: unknown) {
  const db = await access(),
    kit = brand.parse(input),
    prev = current(await db.journal(), "brand")[0];
  if (kit.logo)
    insist(
      /\.(png|jpg)$/.test(kit.logo) && (memory || (await checkAsset(kit.logo))),
      "Invalid image",
    );
  await db.append(entry("brand", kit, prev?.id, (prev?.rev || 0) + 1));
  revalidatePath("/video");
}
export async function videoAction(
  input: Settings,
  id: string,
  rev: number,
  action: "draft" | "start" | "finish" | "fail" | "queue",
  key: string,
) {
  const db = await access(),
    v = spec.parse(input),
    rows = await db.journal();
  z.enum(["draft", "start", "finish", "fail", "queue"]).parse(action);
  z.uuid().parse(id);
  const old = current(rows, "video").find((r) => r.id === id);
  insist((old?.rev || 0) === rev, "Version changed");
  const status = {
    draft: "Draft",
    start: "Rendering",
    finish: "Ready",
    fail: "Interrupted",
    queue: "Awaiting approval",
  }[action];
  let output = "";
  if (action === "finish" || action === "fail") {
    insist(old?.body.status === "Rendering", "Render not running");
    if (action === "finish") {
      insist(
        media.test(key) &&
          key.endsWith(".mp4") &&
          (memory || (await checkAsset(key))),
        "Invalid render",
      );
      output = key;
    }
  } else if (!memory) {
    for (const asset of [v.voice, v.source])
      if (asset) insist(await checkAsset(asset), "Invalid media");
  }
  const record = entry("video", { ...v, status, output }, id, rev + 1);
  if (action === "queue") {
    const rate = Number(process.env.OMNI_USD_PER_SECOND),
      cap = Number(process.env.VIDEO_JOB_LIMIT_USD);
    insist(
      !memory &&
        process.env.VIDEO_PROVIDER === "omni" &&
        process.env.VIDEO_APPROVED_REGION === "IN" &&
        rate > 0 &&
        quote(v.duration, rate) <= cap &&
        key === "request",
      "Provider disabled",
    );
    insist(
      !current(rows, "job").some(
        (e) =>
          e.body.project === id &&
          ["Awaiting approval", "Running"].includes(e.body.status),
      ),
      "Already queued",
    );
    const job = entry("job", {
      ...v,
      status,
      project: id,
      owner: db.actor.id,
      cost: String(quote(v.duration, rate)),
    });
    record.body.job = job.id;
    await db.append(record);
    await db.append(job);
  } else await db.append(record);
  // The editor refreshes after both render revisions have committed.
  return record as EventRow;
}
