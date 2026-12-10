import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const source = readFileSync(new URL("../scripts/live/shipment-close.gs", import.meta.url), "utf8");

const fixture = `
const headers = {
  Bags: ["Bag", "TikTok Handle", "Customer Name", "Bag Total", "Payments Received", "Balance",
    "Payment Due", "Status", "Notes", "Permanent", "Customer ID", "Shipment ID"],
  Claims: ["Bag", ...SHIPMENT_CLAIM_FIELDS],
  "Bag History": ["Closed", "Status", "Bag", "Customer Name", "TikTok Handle", "Balance",
    "Bag Total", "Payments Received", "Payment Due", "Permanent", "Notes", "Shipment ID",
    "Customer ID", "Bag ID", "Cycle ID", "Cycle"],
  "Claim History": ["Bag Number", "Date Claimed", "Item", "Company", "Quantity", "Price",
    "Total", "Bag ID", "Cycle ID", "Cycle", "Customer ID"],
  "Cycle Operations": ["Closed", "Bag Count", "Claim Count", "Cycle ID"],
};
const cell = (value) => ({ effectiveValue: shipmentRow_([value]).values[0].userEnteredValue });
const row = (values) => values.map(cell);
const snapshot = Object.fromEntries(Object.entries(headers).map(([name, header], index) =>
  [name, { id: index + 1, rows: [row(header)] }]));
snapshot.Bags.rows.push(
  row([1, "@one", "Person One", 30, 20, 10, "Today", "Shipped", "", true, "c1", "s1"]),
  row([2, "@two", "Person Two", 15, 1, 14, "Today", "REPO", "", true, "c2", "s2"]),
  row([3, "@three", "Person Three", 7, 0, 7, "", "Hold", "", false, "c3", "s3"]),
);
snapshot.Claims.rows.push(
  row([1, "Maker", "Ring", 30, 1, 30, "First date"]),
  row([2, "Maker", "Pin", 15, 1, 15, "Second date"]),
  row([3, "Maker", "Chain", 7, 1, 7, "Earlier date"]),
);
const operation = { id: "cycle-id", cycle: "2026-12-10", closedAt: "2026-12-10T00:00:00Z" };
`;

for (const status of ["shipped", "repo"]) {
  test(`runs ${status} cleanup with reordered archive columns`, () => {
    const result = runInNewContext(
      source +
        fixture +
        `
let requests;
const prompts = [];
requireKimKatTracker_ = () => ({ getId: () => "test" });
readShipmentCloseSnapshot_ = () => snapshot;
shipmentOperation_ = () => operation;
const SpreadsheetApp = { getUi: () => ({
  alert: (...args) => { prompts.push(args.join(" ")); return "yes"; },
  ButtonSet: { YES_NO: "yes/no" }, Button: { YES: "yes" },
}) };
const LockService = { getDocumentLock: () => ({ waitLock() {}, releaseLock() {} }) };
const Sheets = { Spreadsheets: { batchUpdate: (batch) => { requests = batch.requests; } } };
if (status === "shipped") closeShippedBags();
else clearRepoBags();
const append = (tab) => {
  const { rows } = requests.find(({ appendCells }) => appendCells?.sheetId === snapshot[tab].id).appendCells;
  return rows.map(({ values }) => Object.fromEntries(headers[tab].map((key, index) =>
    [key, shipmentCellValue_({effectiveValue: values[index].userEnteredValue})])));
};
({
  bag: append("Bag History")[0],
  claims: append("Claim History"),
  operation: append("Cycle Operations")[0],
  prompts,
  bagEdits: requests.filter(({ updateCells }) => updateCells?.start.sheetId === 1)
    .map(({ updateCells }) => [updateCells.start.rowIndex, headers.Bags[updateCells.start.columnIndex],
      updateCells.rows[0].values[0].userEnteredValue?.stringValue ?? ""]),
  claimRows: requests.filter(({ updateCells }) => updateCells?.start.sheetId === 2)
    .map(({ updateCells }) => updateCells.start.rowIndex),
});
`,
      { status },
    );
    const shipped = status === "shipped";
    const bag = shipped ? 1 : 2;
    expect(result.bag).toMatchObject({
      Bag: bag,
      Status: shipped ? "Shipped" : "REPO",
      Balance: shipped ? 10 : 14,
      "Shipment ID": `s${bag}`,
      "Bag ID": `s${bag}`,
      "Cycle ID": "cycle-id",
    });
    expect(result.claims).toHaveLength(1);
    expect(result.claims[0]).toMatchObject({
      Item: shipped ? "Ring" : "Pin",
      Company: "Maker",
      Total: shipped ? 30 : 15,
      "Date Claimed": shipped ? "First date" : "Second date",
      "Bag ID": `s${bag}`,
    });
    expect(result.operation).toEqual({
      Closed: "2026-12-10T00:00:00Z",
      "Bag Count": 1,
      "Claim Count": 1,
      "Cycle ID": "cycle-id",
    });
    expect(result.prompts.join(" ").includes("$10.00")).toBe(shipped);
    expect(result.bagEdits).toContainEqual([bag, "Status", "Open"]);
    expect(result.bagEdits.every(([row]: [number]) => row === bag)).toBe(true);
    expect(result.bagEdits.some(([, field]: [number, string]) => field === "Customer ID")).toBe(
      !shipped,
    );
    expect([...new Set(result.claimRows)]).toEqual([bag]);
  });
}

test("refuses to clear an already archived shipment after a reorder", () => {
  expect(() =>
    runInNewContext(
      source +
        fixture +
        `
snapshot["Bag History"].rows.push(row(["Today", "Shipped", 1, "", "", 0, 0, 0,
  "", true, "", "", "c1", "s1", "older-cycle", "Earlier"]));
planShipmentClose_(snapshot, operation);
`,
    ),
  ).toThrow("already archived shipment ID");
});

test("refuses to archive if a required header is missing", () => {
  expect(() =>
    runInNewContext(
      source +
        fixture +
        `
snapshot["Cycle Operations"].rows[0] = row(["Closed", "Bag Count", "Cycle ID"]);
planShipmentClose_(snapshot, operation);
`,
    ),
  ).toThrow("Cycle Operations has a missing header for Claim Count");
});
