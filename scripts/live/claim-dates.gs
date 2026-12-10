function stampClaimDate(event) {
  if (!event?.range || !isKimKatTracker_(event.source)) return;
  const range = event.range;
  const sheet = range.getSheet();
  if (trackerWorkingRole_(sheet.getName()) !== "Claims" || range.getColumn() > 5) return;
  const first = Math.max(2, range.getRow());
  const last = range.getLastRow();
  if (last < first) return;

  const lock = LockService.getDocumentLock();
  lock.waitLock(10000);
  try {
    verifyClaimDateHeaders_(sheet);
    const rows = sheet.getRange(first, 1, last - first + 1, 7).getValues();
    const today = Utilities.formatDate(
      new Date(),
      event.source.getSpreadsheetTimeZone(),
      "yyyy-MM-dd",
    );
    const dateValue = Date.parse(today + "T00:00:00Z") / 86400000 + 25569;
    for (const [index, row] of rows.entries()) {
      const rowNumber = first + index;
      const company = String(row[1]).trim();
      const item = String(row[2]).trim();
      const date = sheet.getRange(rowNumber, 7);
      if (/^reset$/i.test(company) || /^reset$/i.test(item)) continue;
      if (
        Number(row[0]) > 0 &&
        item &&
        !/^hold$/i.test(company) &&
        !/^hold$/i.test(item) &&
        date.isBlank()
      ) {
        date.setValue(dateValue).setNumberFormat("m/d/yyyy");
      }
      if (!(Number(row[0]) > 0) || !company || !item) continue;
      const total = sheet.getRange(rowNumber, 6);
      if (total.isBlank()) {
        total.setFormula(
          "=IF(COUNT(D" +
            rowNumber +
            ":E" +
            rowNumber +
            ')<2,"",D' +
            rowNumber +
            "*E" +
            rowNumber +
            ")",
        );
      }
    }
    SpreadsheetApp.flush();
  } finally {
    lock.releaseLock();
  }
}

function verifyClaimDateHeaders_(sheet) {
  if (!sheet) throw new Error("Missing Claims tab.");
  const headers = sheet.getRange(1, 1, 1, 7).getDisplayValues()[0];
  if (
    !["Bag", "Bag Number"].includes(headers[0]) ||
    headers[1] !== "Company Name" ||
    headers[2] !== "Item" ||
    headers[3] !== "Price" ||
    headers[4] !== "Quantity" ||
    headers[5] !== "Total" ||
    headers[6] !== "Date Claimed"
  ) {
    throw new Error("The Claims columns moved. Review the layout before stamping dates.");
  }
}
