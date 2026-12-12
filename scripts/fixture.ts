import Excel from "exceljs";
import Papa from "papaparse";
import { readFileSync } from "node:fs";
async function generate() {
  const book = new Excel.Workbook();
  book
    .addWorksheet("Synthetic")
    .addRows(
      Papa.parse(
        readFileSync("tests/fixtures/legacy_contacts_synthetic.csv", "utf8"),
        { skipEmptyLines: true },
      ).data,
    );
  const cases = book.addWorksheet("Formats");
  cases.addRows([
    ["Customer Name", "Mobile No."],
    ["Test Trunk", "09876500001"],
    ["Test Plus", "+919876500002"],
    ["Test Damaged", "9.87654E+09"],
    ["Test Padded", 9876500003],
  ]);
  cases.getCell("B5").numFmt = "00000000000";
  await book.xlsx.writeFile("tests/fixtures/legacy_contacts_synthetic.xlsx");
}
generate();
