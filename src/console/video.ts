import { z } from "zod";
export const modes = [
  "Text to video",
  "Reference video",
  "Edit video",
] as const;
export const styles = [
  "Cinematic",
  "Luxury",
  "Family holiday",
  "Adventure",
  "Honeymoon",
  "Destination showcase",
] as const;
export const languages = ["English", "Hindi", "Hinglish"] as const;
const color = z.string().regex(/^#[a-f0-9]{6}$/i);
export const media = /^[0-9a-f-]{36}\.(mp4|webm|png|jpg|wav|mp3)$/;
const file = z.string().regex(media).or(z.literal(""));
export const brand = z.object({
  contact: z.string().max(80),
  tagline: z.string().max(90),
  pronunciation: z.string().min(1).max(80),
  accent: color,
  logo: file,
});
export const defaults = {
  contact: "jmdvacations.com",
  tagline: "",
  pronunciation: "Jay Em Dee Vacations",
  accent: "#04796e",
  logo: "",
};
export const spec = z
  .object({
    name: z.string().trim().min(1).max(80),
    mode: z.enum(modes),
    style: z.enum(styles),
    language: z.enum(languages),
    destination: z.string().trim().min(1).max(80),
    prompt: z.string().trim().min(3).max(2400),
    offer: z.string().max(90),
    audience: z.string().max(100),
    pack: z.string().max(180),
    duration: z.enum(["4", "8", "16", "24"]),
    aspect: z.enum(["9:16", "16:9"]),
    resolution: z.enum(["720", "1080"]),
    source: file,
    voice: file,
    rights: z.enum(["yes", "no"]),
    position: z.enum(["Top", "Centre", "Bottom"]),
    font: z.enum(["Inter", "Georgia", "Arial"]),
    color,
    start: z.string().regex(/^\d{1,2}$/),
    end: z.string().regex(/^\d{1,2}$/),
    size: z.string().regex(/^(2[4-9]|[3-5]\d|60)$/),
    effect: z.enum(["Original", "Warm", "Monochrome", "Vivid"]),
    analysis: z.string().max(500),
    script: z.string().max(850),
    scene: z.string().max(900),
  })
  .refine(
    (v) =>
      +v.start < +v.end &&
      +v.start >= 1 &&
      +v.end <= +v.duration - 1 &&
      (!v.source || /\.(mp4|webm)$/.test(v.source)) &&
      (!v.voice || /\.(mp3|wav)$/.test(v.voice)) &&
      (v.mode === "Text to video" ? !v.source : v.source && v.rights === "yes"),
  );
export type Settings = z.infer<typeof spec>;
export const initial: Settings = {
  mode: modes[0],
  name: "Alpine escape",
  destination: "Kashmir",
  offer: "Plan your mountain getaway",
  prompt:
    "Follow the sunrise over a quiet mountain lake, then reveal a valley of snow-capped peaks.",
  audience: "Families",
  pack: "Five nights with transfers",
  style: styles[0],
  language: "English",
  duration: "8",
  aspect: "9:16",
  resolution: "720",
  position: "Bottom",
  size: "38",
  font: "Inter",
  color: "#ffffff",
  start: "1",
  end: "7",
  source: "",
  voice: "",
  rights: "no",
  effect: "Original",
  analysis: "",
  script: "",
  scene: "",
};
export function scenes(v: Settings) {
  return [
    v.destination + " · Opening wide shot",
    v.style + " · " + v.pack,
    "Close with a clean frame for the offer",
  ];
}
export function scenePrompt(v: Settings) {
  return [
    v.destination,
    v.style,
    v.audience,
    v.pack,
    v.prompt,
    v.scene || scenes(v).join(". "),
    v.analysis,
    "Original footage. No on-screen text, logos, signage, dialogue or music. Leave room for captions.",
  ]
    .filter(Boolean)
    .join(". ");
}
export function speech(v: Settings, phonetic: string) {
  return (
    v.script ||
    {
      English:
        "Discover " +
        v.destination +
        " with " +
        phonetic +
        ". " +
        v.offer +
        ". Get in touch today.",
      Hindi: phonetic + " के साथ " + v.destination + " की सैर करें। आज ही संपर्क करें।",
      Hinglish:
        "Chaliye " +
        v.destination +
        " chalein, " +
        phonetic +
        " ke saath. " +
        v.offer +
        ". Aaj hi contact karein.",
    }[v.language]
  );
}
export function quote(duration: string, perSecond: number) {
  return Math.ceil(+duration / 8) * 8 * perSecond;
}
