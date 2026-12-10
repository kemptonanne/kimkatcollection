/** @OnlyCurrentDoc */

const CUSTOMER_SHEET = "Customers";
const CUSTOMER_ID_COLUMN = 8;

function installCustomerIdAutomation() {
  const spreadsheet = requireKimKatTracker_();

  const sheet = spreadsheet.getSheetByName(CUSTOMER_SHEET);
  if (!sheet) throw new Error("Missing Customers tab.");
  verifyCustomerIdHeaders_(sheet);

  const handler = "assignCustomerIdsOnChange";
  installKimKatSpreadsheetTrigger_(spreadsheet, handler, ScriptApp.EventType.ON_FORM_SUBMIT);
  installKimKatSpreadsheetTrigger_(spreadsheet, handler, ScriptApp.EventType.ON_EDIT);
}

function assignCustomerIdsOnChange(event) {
  if (!event?.range || !isKimKatTracker_(event.source)) return;
  const range = event.range;
  const sheet = range.getSheet();
  if (event.namedValues && sheet.getName() === CUSTOMER_RESPONSE_SHEET)
    return intakeTrackerCustomerForm_(event);
  if (
    sheet.getName() !== CUSTOMER_SHEET ||
    range.getLastRow() < 2
  )
    return;

  const lock = LockService.getDocumentLock();
  lock.waitLock(15000);
  try {
    const columns = verifyCustomerIdHeaders_(sheet);
    if (!columns.slice(0, 3).some((column) =>
      column + 1 >= range.getColumn() && column + 1 <= range.getLastColumn()
    )) return;
    const lastRow = sheet.getLastRow();
    if (lastRow < 2) return;
    const rows = sheet.getRange(2, 1, lastRow - 1, CUSTOMER_ID_COLUMN).getDisplayValues()
      .map((row) => customerIdInput_(row, columns));
    const updates = planCustomerIds_(
      rows,
      Math.max(2, range.getRow()),
      Math.min(lastRow, range.getLastRow()),
      () => Utilities.getUuid(),
    );
    for (const update of updates) {
      const current = sheet.getRange(update.row, 1, 1, CUSTOMER_ID_COLUMN);
      const values = customerIdInput_(current.getDisplayValues()[0], columns);
      const cell = sheet.getRange(update.row, CUSTOMER_ID_COLUMN);
      if (!cell.isBlank() || customerKey_(values) !== update.key) continue;
      cell.setValue(update.id);
    }
    SpreadsheetApp.flush();
  } finally {
    lock.releaseLock();
  }
}

function verifyCustomerIdHeaders_(sheet) {
  if (!sheet) throw new Error("Missing Customers tab.");
  const header = sheet.getRange(1, 1, 1, CUSTOMER_ID_COLUMN).getDisplayValues()[0];
  const columns = ["First Name", "Last Name", "TikTok Handle", "Customer ID"].map(
    (label) => header.indexOf(label),
  );
  if (columns.includes(-1) || columns[3] !== CUSTOMER_ID_COLUMN - 1) {
    throw new Error("Check the Customers headers and keep Customer ID in column H.");
  }
  return columns;
}

function customerIdInput_(row, [first, last, handle, id]) {
  return ["", row[first], row[last], row[handle], "", "", "", row[id]];
}

function customerText_(value) {
  return String(value || "")
    .normalize("NFKC")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

function customerName_(row) {
  return customerText_([row[1], row[2]].filter(Boolean).join(" "));
}

function customerHandle_(row) {
  return customerText_(row[3])
    .replace(/^https?:\/\/(?:www\.)?tiktok\.com\/@/, "")
    .replace(/^@/, "")
    .replace(/\/$/, "");
}

function customerKey_(row) {
  return JSON.stringify([customerName_(row), customerHandle_(row)]);
}

function planCustomerIds_(rows, firstRow, lastRow, newId) {
  const byName = new Map();
  const byHandle = new Map();
  const byKey = new Map();
  const bySimilarHandle = new Map();
  for (const row of rows) {
    const name = customerName_(row);
    const handle = customerHandle_(row);
    if (!name || !handle) continue;
    if (!byName.has(name)) byName.set(name, new Set());
    if (!byHandle.has(handle)) byHandle.set(handle, new Set());
    byName.get(name).add(handle);
    byHandle.get(handle).add(name);
    const similarHandle = handle.replace(/[^\p{L}\p{N}]/gu, "");
    if (!bySimilarHandle.has(similarHandle)) bySimilarHandle.set(similarHandle, new Set());
    bySimilarHandle.get(similarHandle).add(handle);
    const key = customerKey_(row);
    if (!byKey.has(key)) byKey.set(key, new Set());
    if (row[7]) byKey.get(key).add(row[7]);
  }

  const updates = [];
  for (let index = firstRow; index <= lastRow; index++) {
    const row = rows[index - 2];
    const name = customerName_(row);
    const handle = customerHandle_(row);
    if (row[7] || !name || !handle || byHandle.get(handle).size !== 1) continue;
    const key = customerKey_(row);
    const ids = byKey.get(key);
    if (ids.size > 1) continue;
    // Visual similarities can flag a possible duplicate, but cannot establish identity.
    if (
      ids.size === 0 &&
      (byName.get(name).size > 1 ||
        bySimilarHandle.get(handle.replace(/[^\p{L}\p{N}]/gu, "")).size > 1)
    )
      continue;
    const id = ids.values().next().value || newId();
    ids.add(id);
    updates.push({ row: index, key, id });
  }
  return updates;
}
