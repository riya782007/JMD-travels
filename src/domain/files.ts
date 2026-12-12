import Papa from "papaparse";
import type { Fields } from "./model";
export const fields = [
  "Name",
  "Phone",
  "Email",
  "City",
  "Destination",
  "Tags",
  "Notes",
  "Last Contact",
  "Consent",
];
export function suggest(header: string) {
  const key = header.toLowerCase().replace(/[^a-z0-9]/g, "");
  const aliases: Fields = {
    naam: "Name",
    custname: "Name",
    customername: "Name",
    partyname: "Name",
    emailid: "Email",
    citytown: "City",
    lasttravel: "Last Contact",
    lasttripdate: "Last Contact",
    remarks: "Notes",
  };
  return (
    fields.find((v) => v.toLowerCase().replaceAll(" ", "") === key) ??
    aliases[key] ??
    ([
      "mobile",
      "mobileno",
      "mob",
      "contact",
      "contactno",
      "phoneno",
      "ph",
      "whatsappno",
    ].includes(key)
      ? "Phone"
      : "")
  );
}
export function parseCSV(bytes: Uint8Array) {
  if (bytes.length > 5 * 1024 * 1024) throw Error("Maximum file size is 5 MB");
  let text: string,
    warning = "";
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    text = new TextDecoder("windows-1252").decode(bytes);
    warning = "File was not UTF-8; decoded as Windows-1252, please check names";
  }
  const { data, errors } = Papa.parse<string[]>(text, {
    skipEmptyLines: "greedy",
    delimitersToGuess: [",", ";", "\t"],
    preview: 20002,
  });
  if (errors.some((e) => e.type === "Quotes"))
    throw Error("Malformed CSV quotes");
  return sheet(data, warning);
}
function sheet(data: string[][], warning = "") {
  const [headers, ...lines] = data;
  if (!lines.length) throw Error("Include a header and at least one row");
  if (lines.length > 20000) throw Error("Maximum 20,000 rows");
  if (
    headers.some((h) => !h.trim()) ||
    new Set(headers).size !== headers.length ||
    lines.some((l) => l.length > headers.length)
  )
    throw Error("Use unique, non-empty headers for every column");
  return {
    headers,
    warning,

    rows: lines.map(
      (l) =>
        Object.fromEntries(headers.map((h, i) => [h, l[i] ?? ""])) as Fields,
    ),
  };
}
export async function openFile(file: File) {
  if (file.size > 5242880) throw Error("Maximum file size is 5 MB");
  const bytes = await file.arrayBuffer();
  const hash = Array.from(
    new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)),
    (v) => v.toString(16).padStart(2, "0"),
  ).join("");
  const name = file.name;
  if (/\.csv$/i.test(name)) {
    const data = parseCSV(new Uint8Array(bytes));
    return { name, hash, names: ["CSV"], read: () => data };
  }
  if (!/\.xlsx$/i.test(name)) throw Error("Choose CSV or XLSX");
  const { default: Excel } = await import("exceljs");
  const book = new Excel.Workbook();
  await book.xlsx.load(bytes);
  const cache = new Map<number, ReturnType<typeof sheet>>();
  return {
    name,
    hash,
    names: book.worksheets.map((s) => s.name),
    read: (index: number) => {
      const ws = book.worksheets[index];
      if (!ws || ws.actualRowCount > 20001)
        throw Error("Choose a sheet with at most 20,000 rows");
      if (!cache.has(index)) {
        const rows: string[][] = [];
        ws.eachRow((r) => {
          const values: string[] = [];
          r.eachCell({ includeEmpty: true }, (cell) => {
            let text = cell.text;
            if (typeof cell.value === "number") {
              if (/e[+-]/i.test(cell.numFmt)) text = cell.value.toExponential();
              else if (/^0+$/.test(cell.numFmt))
                text = text.padStart(cell.numFmt.length, "0");
              else if (/^"?\+"?0+/.test(cell.numFmt)) text = "+" + text;
            }
            if (cell.value instanceof Date)
              text = cell.value
                .toISOString()
                .slice(0, 10)
                .split("-")
                .reverse()
                .join("/");
            values.push(text);
          });
          if (values.some((v) => v.trim())) rows.push(values);
        });
        cache.set(index, sheet(rows));
      }
      return cache.get(index)!;
    },
  };
}
export type Source = Awaited<ReturnType<typeof openFile>>;
