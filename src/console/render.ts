import { type Settings, defaults } from "./video";
type Kit = typeof defaults;
function waitFor(el: HTMLMediaElement, event: string) {
  return new Promise<void>((resolve, reject) => {
    const timeout = setTimeout(() => reject(Error("Media timed out")), 15000);
    el.addEventListener(
      event,
      () => {
        clearTimeout(timeout);
        resolve();
      },
      { once: true },
    );
    el.addEventListener(
      "error",
      () => {
        clearTimeout(timeout);
        reject(Error("Browser cannot read this format"));
      },
      { once: true },
    );
  });
}
async function load(url: string) {
  const video = document.createElement("video");
  video.crossOrigin = "anonymous";
  video.muted = true;
  video.playsInline = true;
  video.loop = true;
  const ready = waitFor(video, "loadeddata");
  video.src = url;
  await ready;
  return video;
}
export async function analyse(file: File, type: string) {
  if (!file.size || file.size > (type === "logo" ? 2 : 40) * 1024 * 1024)
    throw Error("Check media size");
  const url = URL.createObjectURL(file);
  try {
    if (type === "logo") {
      const logo = new Image();
      logo.src = url;
      await logo.decode();
      return "";
    }
    const video = await load(url);
    if (
      !Number.isFinite(video.duration) ||
      video.duration <= 0 ||
      video.duration > 60
    )
      throw Error("Use a clip of up to 60 seconds");
    if (type === "voice") return "";
    if (!video.videoWidth) throw Error("Video track required");
    const canvas = document.createElement("canvas");
    canvas.width = 24;
    canvas.height = 16;
    const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
    let last: Uint8ClampedArray | undefined,
      temp = 0,
      light = 0;
    const cuts: number[] = [];
    for (let i = 0; i < 20; i++) {
      const seek = waitFor(video, "seeked");
      video.currentTime = (video.duration * (i + 0.1)) / 20;
      await seek;
      ctx.drawImage(video, 0, 0, 24, 16);
      const pixels = ctx.getImageData(0, 0, 24, 16).data;
      let delta = 0;
      for (let j = 0; j < pixels.length; j += 4) {
        temp += pixels[j] - pixels[j + 2];
        light += pixels[j + 1];
        if (last) delta += Math.abs(pixels[j + 1] - last[j + 1]);
      }
      if (delta / 384 > 42) cuts.push(Math.round(video.currentTime * 10) / 10);
      last = pixels;
    }
    video.pause();
    return [
      video.duration.toFixed(1) + "s",
      video.videoWidth < video.videoHeight ? "Portrait" : "Landscape",
      light / 7680 > 135 ? "Bright" : "Low key",
      temp > 0 ? "Warm" : "Cool",
      cuts.length
        ? "Possible cuts at " + cuts.join(", ") + "s"
        : "Continuous or soft transitions",
      cuts.length > 4 ? "Fast pacing" : "Measured pacing",
    ].join(" · ");
  } finally {
    URL.revokeObjectURL(url);
  }
}
export async function player(
  canvas: HTMLCanvasElement,
  url: string,
  v: Settings,
  kit: Kit,
  logoUrl: string,
) {
  const clip = await load(url);
  await clip.play();
  await waitFor(clip, "timeupdate");
  clip.pause();
  const image = new Image();
  if (logoUrl) {
    image.crossOrigin = "anonymous";
    image.src = logoUrl;
    await image.decode();
  }
  const ctx = canvas.getContext("2d")!;
  const base = +v.resolution,
    portrait = v.aspect === "9:16";
  const w = (canvas.width = portrait ? base : (base * 16) / 9),
    h = (canvas.height = portrait ? (base * 16) / 9 : base);
  const scale = Math.max(w / clip.videoWidth, h / clip.videoHeight);
  function draw(t: number) {
    const scene = Math.min(2, Math.floor((t / +v.duration) * 3));
    const zoom = scale * (1 + scene * 0.07),
      cw = clip.videoWidth * zoom,
      ch = clip.videoHeight * zoom;
    ctx.clearRect(0, 0, w, h);
    ctx.filter = {
      Original: "none",
      Warm: "sepia(0.32)",
      Monochrome: "grayscale(1)",
      Vivid: "saturate(1.55)",
    }[v.effect];
    ctx.drawImage(clip, (w - cw) / 2, (h - ch) / 2, cw, ch);
    ctx.filter = "none";
    const k = base / 720;
    ctx.save();
    ctx.scale(k, k);
    const x = w / k,
      y = h / k;
    ctx.textBaseline = "middle";
    if (logoUrl) {
      const ratio = Math.min(175 / image.width, 85 / image.height);
      ctx.drawImage(image, 32, 36, image.width * ratio, image.height * ratio);
    }
    if (t < 1 || t >= +v.duration - 1) {
      ctx.fillStyle = "#081d2ee8";
      ctx.fillRect(0, y - 178, x, 178);
      ctx.fillStyle = kit.accent;
      ctx.fillRect(0, y - 178, x, 8);
      ctx.fillStyle = "#fff";
      ctx.font = "bold 46px Arial";
      ctx.fillText("JMD Vacations", 36, y - 109, x - 72);
      ctx.font = "28px Arial";
      ctx.fillText(
        t < 1 ? kit.tagline || v.destination : "Enquire today · " + kit.contact,
        36,
        y - 52,
        x - 72,
      );
    } else if (t >= +v.start && t <= +v.end) {
      const top =
        v.position === "Top"
          ? 125
          : v.position === "Centre"
            ? y * 0.5 - 72
            : y - 215;
      ctx.fillStyle = "#071a2bdc";
      ctx.fillRect(24, top, x - 48, 153);
      ctx.fillStyle = kit.accent;
      ctx.fillRect(24, top, 8, 153);
      ctx.fillStyle = v.color;
      ctx.font = "bold " + v.size + "px " + v.font;
      ctx.fillText(v.destination, 52, top + 49, x - 104);
      ctx.font = "29px " + v.font;
      ctx.fillText(v.offer, 52, top + 107, x - 104);
    }
    ctx.restore();
  }
  return { clip, draw };
}
export async function render(
  canvas: HTMLCanvasElement,
  source: string,
  v: Settings,
  kit: Kit,
  logo: string,
  voice: string,
  record: boolean,
  progress: (t: number) => void,
) {
  const { clip, draw } = await player(canvas, source, v, kit, logo);
  const audio = voice ? new Audio() : null;
  if (audio) {
    audio.crossOrigin = "anonymous";
    audio.src = voice;
  }
  const stream = record ? canvas.captureStream(25) : null;
  const context = audio && record ? new AudioContext() : null;
  if (context && audio && stream) {
    const sound = context.createMediaStreamDestination();
    context.createMediaElementSource(audio).connect(sound);
    stream.addTrack(sound.stream.getAudioTracks()[0]);
    await context.resume();
  }
  const blobs: Blob[] = [];
  const mime =
    record &&
    [
      "video/mp4;codecs=avc1.42001f" + (audio ? ",mp4a.40.2" : ""),
      "video/mp4;codecs=vp9" + (audio ? ",opus" : ""),
      "video/mp4",
    ].find((t) => MediaRecorder.isTypeSupported(t));
  if (record && !mime) throw Error("MP4 recording unavailable in this browser");
  const recorder =
    stream && mime
      ? new MediaRecorder(stream, {
          mimeType: mime,
          videoBitsPerSecond: 3900000,
        })
      : null;
  try {
    if (recorder) recorder.ondataavailable = (e) => blobs.push(e.data);
    await clip.play();
    if (audio) await audio.play();
    recorder?.start();
    const start = performance.now();
    await new Promise<void>((resolve, reject) => {
      function frame() {
        const t = (performance.now() - start) / 1000;
        if (document.hidden || clip.error || recorder?.state === "inactive")
          return reject(Error("Keep the tab visible while rendering"));
        draw(t);
        progress(t);
        if (t >= +v.duration) resolve();
        else requestAnimationFrame(frame);
      }
      frame();
    });
    if (recorder)
      await new Promise<void>((resolve, reject) => {
        recorder.onstop = () => resolve();
        recorder.onerror = reject;
        recorder.stop();
      });
    const result = new Blob(blobs, { type: "video/mp4" });
    if (record && (!result.size || result.size > 41943040))
      throw Error("Invalid output size");
    return result;
  } finally {
    clip.pause();
    audio?.pause();
    stream?.getTracks().forEach((t) => t.stop());
    await context?.close();
  }
}
