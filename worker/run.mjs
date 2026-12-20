// Run with node --import tsx worker/run.mjs <job UUID> in a private, single-worker directory.
import { createClient } from "@supabase/supabase-js";
import { GoogleGenAI } from "@google/genai";
import { execFileSync } from "node:child_process";
import {
  mkdirSync,
  existsSync,
  readFileSync,
  writeFileSync,
  mkdtempSync,
  rmSync,
} from "node:fs";
import { resolve, join } from "node:path";
import { tmpdir } from "node:os";
import { setTimeout as wait } from "node:timers/promises";
import { randomUUID } from "node:crypto";
import { spec, scenePrompt, quote } from "../src/console/video.ts";
import { reserve, claim } from "./ledger.mjs";
import { omniProvider } from "./omni.mjs";
import { z } from "zod";
function requireSetting(v) {
  if (!v) throw Error("Worker configuration or approval missing");
}
const env = process.env;
async function main() {
  const id = z.uuid().parse(process.argv[2]);
  requireSetting(
    env.VIDEO_PROVIDER === "omni" &&
      env.OMNI_MODEL === "gemini-omni-1.2-flash" &&
      env.VIDEO_APPROVED_REGION === "IN" &&
      env.VIDEO_APPROVED_JOB === id &&
      env.GEMINI_API_KEY &&
      env.VIDEO_LEDGER_DIR &&
      /^https:\/\/[a-z0-9]+\.supabase\.co$/.test(env.SUPABASE_URL),
  );
  const client = createClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, {
    auth: { persistSession: false },
  });
  const { data } = await client.auth.signInWithPassword({
    email: env.WORKER_OWNER_EMAIL,
    password: env.WORKER_OWNER_PASSWORD,
  });
  const who = data.user?.id;
  requireSetting(who);
  const read = await client
    .from("console_events")
    .select("*")
    .eq("id", id)
    .eq("kind", "job")
    .order("rev");
  const rows = read.data || [],
    first = rows[0],
    last = rows.at(-1);
  requireSetting(
    first?.rev === 1 &&
      first.actor === who &&
      first.body.owner === who &&
      ["Awaiting approval", "Running", "Review required"].includes(
        last.body.status,
      ),
  );
  const v = spec.parse(first.body);
  const rate = Number(env.OMNI_USD_PER_SECOND),
    cost = quote(v.duration, rate);
  requireSetting(
    rate > 0 &&
      cost === +first.body.cost &&
      cost <= Number(env.VIDEO_JOB_LIMIT_USD) &&
      Number(env.VIDEO_DAILY_LIMIT_USD) > 0,
  );
  const dir = resolve(env.VIDEO_LEDGER_DIR);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const reservedDay = reserve(
    dir,
    id,
    cost,
    Number(env.VIDEO_DAILY_LIMIT_USD),
    first.rev === last.rev,
  );
  let rev = last.rev;
  async function state(status, extra = {}) {
    const result = await client.from("console_events").insert({
      id,
      kind: "job",
      rev: rev + 1,
      body: { ...first.body, status, ...extra },
    });
    if (result.error) throw Error("Job conflict");
    rev++;
  }
  const store = client.storage.from("jmd-private");
  const provider = omniProvider(
    new GoogleGenAI({
      apiKey: env.GEMINI_API_KEY,
      httpOptions: { retryOptions: { attempts: 1 } },
    }),
    env.OMNI_MODEL,
  );
  const temp = mkdtempSync(join(tmpdir(), "jmd-"));
  function ff(...args) {
    execFileSync(
      "ffmpeg",
      [
        "-nostdin",
        "-loglevel",
        "error",
        "-protocol_whitelist",
        "file,pipe",
        ...args,
      ],
      { cwd: temp, timeout: 120000 },
    );
  }
  await state("Running");
  try {
    let source;
    if (v.mode !== "Text to video") {
      const result = await store.download(who + "/" + v.source);
      requireSetting(result.data?.size && result.data.size <= 41943040);
      writeFileSync(
        join(temp, "input"),
        Buffer.from(await result.data.arrayBuffer()),
      );
      ff(
        "-f",
        v.source.endsWith(".mp4") ? "mov" : "matroska",
        "-i",
        "input",
        "-t",
        v.mode === "Reference video" ? "3" : "8",
        "-an",
        "-vf",
        "scale=trunc(iw*min(1\\,720/iw)/2)*2:-2",
        "-c:v",
        "libx264",
        "source.mp4",
      );
      source = readFileSync(join(temp, "source.mp4")).toString("base64");
    }
    const parts = [];
    for (let i = 0; i < Math.ceil(+v.duration / 8); i++) {
      const key = join(dir, id + "-" + i),
        ticket = key + ".operation";
      if (!existsSync(ticket)) {
        // A timeout after submission cannot safely be retried. Leave the lock for reconciliation.
        claim(key, reservedDay);
        const op = await provider.submit(
          {
            ...v,
            text:
              scenePrompt(v) +
              " Scene " +
              (i + 1) +
              " of " +
              Math.ceil(+v.duration / 8) +
              ". " +
              [
                "Establish location.",
                "Show local experience.",
                "Close at sunset.",
              ][i],
          },
          source,
        );
        writeFileSync(ticket, op, { flag: "wx", mode: 0o600 });
      }
      const operation = readFileSync(ticket, "utf8");
      await state("Running", { operation, scene: String(i + 1) });
      let bytes = null;
      for (let poll = 0; poll < 120 && !bytes; poll++) {
        await wait(10000);
        bytes = await provider.check(operation);
      }
      if (!bytes) throw Error("Poll again");
      writeFileSync(join(temp, i + ".mp4"), bytes);
      parts.push("file '" + i + ".mp4'");
    }
    writeFileSync(join(temp, "parts.txt"), parts.join("\n"));
    ff(
      "-f",
      "concat",
      "-safe",
      "1",
      "-i",
      "parts.txt",
      "-t",
      v.duration,
      "-an",
      "-pix_fmt",
      "yuv420p",
      "-c:v",
      "libx264",
      "-b:v",
      "4M",
      "-movflags",
      "+faststart",
      "result.mp4",
    );
    const output = randomUUID() + ".mp4";
    const upload = await store.upload(
      who + "/" + output,
      readFileSync(join(temp, "result.mp4")),
      { contentType: "video/mp4" },
    );
    if (upload.error) throw Error("Private upload failed");
    await state("Ready", { output });
  } catch {
    await state("Review required");
    throw Error("Review worker ledger before retry");
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}
main().catch(() => {
  console.error(
    "Job stopped. Check approval, account, limits, private ledger and provider status. No automatic resubmission.",
  );
  process.exitCode = 1;
});
