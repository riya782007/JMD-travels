import { createHash } from "node:crypto";
import { preview, fields } from "./import";
import { version, type Repo } from "./repo/types";
import { day, stages, categories, type Kind } from "../console/intelligence";
import type { Fields } from "@/domain/model";
const destinations = [
  "Bali",
  "Dubai",
  "Kashmir",
  "Kerala",
  "Maldives",
  "Japan",
  "Thailand",
  "Ladakh",
];
const names =
  "Aditi Malhotra,Vihaan Sethi,Ishita Verma,Dev Menon,Neha Iyer,Rohan Batra,Sneha Kapoor,Meera Khanna,Arjun Pillai,Kunal Desai,Ananya Rao,Ishan Arora,Kavita Sen,Kabir Chopra,Amrita Dutta,Tanvi Mehta,Rajiv Sharma,Mihir Shah,Dia Jain,Aditya Nair,Samira Das,Rhea Anand,Tarun Dubey,Arya Bhatt,Vikram Kumar,Naina Joshi,Rishi Saxena,Prerna Kohli,Ankit Bedi,Sana Patel,Vani Nanda,Veer Sood,Anil Gupta,Anil Guptaa".split(
    ",",
  );
export async function seedConsole(db: Repo) {
  if (
    db.actor.role !== "owner" ||
    (await db.list({}, 1)).total ||
    (await db.batches()).length ||
    (await db.journal()).length ||
    (await db.segments()).length
  )
    throw Error("Requires a fresh isolated demo project");
  const rows = names.map((Name, i) => ({
    Name,
    Phone:
      i === 30 ? "124" : i === 31 ? "" : String(9876502100 + Math.min(i, 32)),
    Email: "fixture" + i + "@example.test",
    City: ["Delhi", "Pune", "Jaipur", "Noida", "Mumbai"][i % 5],
    Destination: destinations[i % 8],
    Tags: categories[i % 6],
    Notes: "Fictional traveller",
    "Last Contact": day(i % 4 === 0 ? -249 : -11 - i),
    Consent: i % 7 === 0 ? "STOP" : "",
  }));
  const mapping = Object.fromEntries(fields.map((k) => [k, k]));
  const items = preview(rows, mapping, "IN");
  await db.commit({
    items,
    mapping,
    country: "IN",
    name: "JMD synthetic travellers.csv",
    hash: createHash("sha256").update(JSON.stringify(rows)).digest("hex"),
    confirmed: false,
    id: crypto.randomUUID(),
    offset: 0,
    total: rows.length,
  });
  async function add(
    kind: Kind,
    body: Fields,
    id: string = crypto.randomUUID(),
  ) {
    await db.append({ kind, id, body, rev: 1, at: new Date().toISOString() });
    return id;
  }
  const people = await db.customers();
  for (let i = 0; i < 30; i++) {
    const c = people.find((p) => p.display_name === names[i])!,
      customer = c.id;
    if (i % 7 && i % 5 !== 0) {
      const full = (await db.profile(customer)).contacts[0];
      await db.mutate({
        action: "consent",
        id: customer,
        expected: version(full),
        phone: c.phones[0].id,
        channel: "whatsapp",
        status: "opted_in",
        source: "Demo",
        evidence: "Synthetic opt-in for offline preview only",
      });
    }
    await add(
      "crm",
      {
        customer,
        category: categories[i % 6],
        low: String(25000 + i * 2000),
        high: String(100000 + i * 4000),
        follow: i < 7 ? day(i - 4) : "",
        birthday: day(i * 12 + 3).slice(5),
        anniversary: "",
      },
      customer,
    );
    if (i % 3 === 0)
      await add("interaction", {
        customer,
        channel: "Call",
        date: rows[i]["Last Contact"],
        note: "Asked for a flexible itinerary with airport transfers.",
      });
    if (i < 24) {
      const stage =
        i < 10
          ? stages[i % 4]
          : i < 16
            ? "Confirmed"
            : i < 23
              ? "Completed"
              : "Lost";
      const depart = day(stage === "Completed" ? -37 - i * 3 : 15 + i * 2);
      const value = String(38500 + 4150 * i);
      const lead = await add("lead", {
        customer,
        destination: rows[i].Destination,
        stage,
        value,
        depart,
        return: day(stage === "Completed" ? -32 - i * 3 : 20 + i * 2),
        notes: "Five nights · Breakfast and private transfers",
        follow: i < 5 ? day(i - 3) : "",
        opened: day(-12 - i * 7),
        booked: i >= 10 && i < 23 ? day(-10 - i * 7) : "",
      });
      if (i >= 10 && i < 23)
        await add("payment", {
          lead,
          amount: i < 16 ? "25000" : value,
          date: day(-8 - i * 7),
          note: "Synthetic receipt",
        });
    }
    if (i >= 12 && i < 21)
      await add("lead", {
        customer,
        destination: destinations[(i + 2) % 8],
        stage: "Completed",
        value: "92000",
        depart: day(-310),
        return: day(-306),
        follow: "",
        opened: day(-340),
        booked: day(-330),
        notes: "Four-night package",
      });
  }
  await add("group", { name: "Returning travellers", minTrips: "2" });
  await add("group", { name: "Ready to reconnect", opportunity: "Reactivate" });
  await add("campaign", {
    name: "Winter escapes",
    group: "all",
    text: "Hi {{name}}, explore {{destination}} with JMD Vacations. Reply for dates. Reply STOP to opt out.",
    status: "Draft",
    attachment: "",
    destination: "",
  });
}
