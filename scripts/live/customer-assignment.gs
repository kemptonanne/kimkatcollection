const CUSTOMER_RESPONSE_SHEET = "Form Responses";
const CUSTOMER_FIELDS = [
  "First Name", "Last Name", "TikTok Handle", "Shipping Address", "Birthday", "Email",
];
const CUSTOMER_DECISION_FIELDS = ["Review Status", "Linked Customer ID"];

function showCustomerAssignment() {
  const book = requireKimKatTracker_();
  const range = book.getActiveRange();
  const bags = trackerWorkingSheet_(book, "Bags");
  if (!range || range.getSheet().getSheetId() !== bags.getSheetId() || range.getNumRows() !== 1)
    throw new Error("Select one bag row first.");
  const target = customerBagTarget_(bags, range.getRow());
  showCustomerPanel_({ mode: "assign", target });
}

function showCustomerFormReview() {
  const book = requireKimKatTracker_();
  const sheet = book.getSheetByName(CUSTOMER_RESPONSE_SHEET);
  if (!sheet) throw new Error("Connect the form to the Form Responses tab first.");
  ensureCustomerReviewColumns_(sheet);
  showCustomerPanel_({ mode: "review" });
}

function showCustomerPanel_(state) {
  const template = HtmlService.createTemplateFromFile("customer-panel");
  template.state = JSON.stringify(state).replace(/</g, "\\u003c");
  SpreadsheetApp.getUi().showSidebar(template.evaluate().setTitle(
    state.mode === "assign" ? "Assign customer" : "Review customer forms",
  ));
}

function customerBagTarget_(sheet, row) {
  if (!Number.isInteger(row) || row < 2 || row > sheet.getLastRow())
    throw new Error("Select a bag row below the header.");
  const width = sheet.getLastColumn();
  const header = sheet.getRange(1, 1, 1, width).getDisplayValues()[0];
  const columns = shipmentColumns_(header, [
    "Customer ID", "Shipment ID", "Customer Name", "TikTok Handle", "Status", "Payments Received",
  ]);
  const bagColumn = shipmentBagNumberColumn_(header);
  const values = sheet.getRange(row, 1, 1, width).getValues()[0];
  const bag = String(values[bagColumn]).trim();
  if (!bag || customerText_(values[columns.Status]) !== "open" ||
      ["Customer ID", "Shipment ID", "Customer Name", "TikTok Handle"].some(key => values[columns[key]]) ||
      !["", 0].includes(values[columns["Payments Received"]])) {
    throw new Error("Select an open bag with no customer, shipment, or payments.");
  }
  const numbers = sheet.getRange(2, bagColumn + 1, sheet.getLastRow() - 1, 1).getValues();
  if (numbers.filter(([number]) => String(number).trim() === bag).length !== 1)
    throw new Error("The bag number must be unique.");
  return { row, bag, columns };
}

function customerDirectory_(book) {
  const sheet = book.getSheetByName(CUSTOMER_SHEET);
  verifyCustomerIdHeaders_(sheet);
  const values = sheet.getDataRange().getDisplayValues();
  const columns = shipmentColumns_(values[0], [...CUSTOMER_FIELDS, "Customer ID", "Recorded At"]);
  const entries = values.slice(1).map((row, i) => {
    const fields = Object.fromEntries(CUSTOMER_FIELDS.map(key => [key, row[columns[key]]]));
    return { row: i + 1, fields, id: row[columns["Customer ID"]],
      name: [fields["First Name"], fields["Last Name"]].filter(Boolean).join(" "),
      handle: customerHandle_(["", "", "", fields["TikTok Handle"]]) };
  });
  return { sheet, columns, width: values[0].length, entries };
}

function searchTrackerCustomers(query) {
  const directory = customerDirectory_(requireKimKatTracker_());
  const text = customerText_(query).slice(0, 150);
  if (!text) return [];
  const matching = directory.entries.filter(c => c.id &&
    (customerText_(c.name).includes(text) || (c.handle && ("@" + c.handle).includes(text))));
  return [...new Map(matching.map(c => [c.id, { id: c.id, name: c.name, handle: c.handle }])).values()]
    .slice(0, 30);
}

function customerWriteLock_(callback) {
  const lock = LockService.getDocumentLock();
  lock.waitLock(15000);
  try { return callback(); } finally { lock.releaseLock(); }
}

function customerExisting_(directory, id) {
  const matches = directory.entries.filter(c => c.id && c.id === id);
  if (!matches.length || new Set(matches.map(c => JSON.stringify(c.fields))).size !== 1)
    throw new Error("Customer record is missing or has duplicate rows that need review.");
  return matches[0];
}

function customerDraft_(first, last, rawHandle) {
  first = String(first ?? "").trim().slice(0, 100);
  last = String(last ?? "").trim().slice(0, 100);
  const handle = customerHandle_(["", "", "", rawHandle]);
  if ((!first && !last) || (handle && !/^[a-z0-9._]{1,24}$/.test(handle)))
    throw new Error("Enter a name and, if available, a valid TikTok handle.");
  return { "First Name": first, "Last Name": last, "TikTok Handle": handle ? "@" + handle : "" };
}

function customerCreateRequest_(directory, fields, id) {
  const row = Array(directory.width).fill("");
  for (const [key, value] of Object.entries({
    ...fields, "Recorded At": new Date().toISOString(), "Customer ID": id,
  })) row[directory.columns[key]] = value;
  return shipmentAppend_(directory.sheet.getSheetId(), [row]);
}

function customerHandleInUse_(directory, fields, exceptId = "") {
  const handle = customerHandle_(["", "", "", fields["TikTok Handle"]]);
  return handle && directory.entries.some(c => c.id !== exceptId && c.handle === handle);
}

function assignTrackerCustomer(input) {
  return customerWriteLock_(() => {
    const book = requireKimKatTracker_();
    const bags = trackerWorkingSheet_(book, "Bags");
    const target = customerBagTarget_(bags, input.row);
    if (target.bag !== input.bag) throw new Error("The bag moved. Reopen Assign customer.");
    const directory = customerDirectory_(book);
    const requests = [];
    let customer;
    if (input.id) {
      customer = customerExisting_(directory, input.id);
    } else {
      const fields = customerDraft_(input.first, input.last, input.handle);
      if (customerHandleInUse_(directory, fields))
        throw new Error("This handle already exists. Search for it and select the existing customer.");
      const id = Utilities.getUuid();
      customer = { id, fields, name: [fields["First Name"], fields["Last Name"]].filter(Boolean).join(" ") };
      requests.push(customerCreateRequest_(directory, fields, id));
    }
    for (const [key, value] of Object.entries({
      "Customer ID": customer.id, "Customer Name": customer.name,
      "TikTok Handle": customer.fields["TikTok Handle"] || "",
    })) requests.push(shipmentUpdate_(bags.getSheetId(), target.row - 1, target.columns[key], [value]));
    Sheets.Spreadsheets.batchUpdate({ requests }, book.getId());
    return customer.name;
  });
}

function ensureCustomerReviewColumns_(sheet) {
  if (!sheet) throw new Error("Connect the form to the Form Responses tab first.");
  const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getDisplayValues()[0];
  shipmentColumns_(headers, ["First Name", "Last Name", "TikTok Handle"]);
  for (const field of CUSTOMER_DECISION_FIELDS) {
    if (headers.includes(field)) continue;
    if (headers.length === sheet.getMaxColumns()) sheet.insertColumnAfter(headers.length);
    sheet.getRange(1, headers.length + 1).setValue(field);
    headers.push(field);
  }
  return headers;
}

function customerResponse_(sheet, headers, row) {
  const cells = sheet.getRange(row, 1, 1, headers.length).getDisplayValues()[0];
  const fields = Object.fromEntries(CUSTOMER_FIELDS.map(key =>
    [key, cells[headers.findIndex(header => {
      const label = customerText_(header);
      return label === customerText_(key) || (key === "Email" && label === "email address");
    })] || ""]));
  return { row, fields, name: [fields["First Name"], fields["Last Name"]].filter(Boolean).join(" "),
    handle: customerHandle_(["", "", "", fields["TikTok Handle"]]),
    status: cells[headers.indexOf("Review Status")],
    linkedId: cells[headers.indexOf("Linked Customer ID")],
    token: JSON.stringify(cells.filter((_, i) => !CUSTOMER_DECISION_FIELDS.includes(headers[i]))) };
}

function customerFormDecision_(directory, response) {
  const { name, handle, fields } = response;
  if (!name || !/^[a-z0-9._]{1,24}$/.test(handle)) return {};
  const matches = directory.entries.filter(c => c.handle === handle);
  const similar = directory.entries.some(c =>
    customerText_(c.name) === customerText_(name) ||
    (!c.handle && customerText_(c.name).split(" ")[0] === customerText_(name).split(" ")[0]) ||
    (c.handle && c.handle.replace(/[._]/g, "") === handle.replace(/[._]/g, "")));
  if (!matches.length) return { create: !similar };
  if (matches.length !== 1 || !matches[0].id ||
      customerText_(matches[0].name) !== customerText_(name)) return {};
  const customer = matches[0];
  if (["Email", "Shipping Address", "Birthday"].some(key =>
    customer.fields[key] && fields[key] &&
    customerText_(customer.fields[key]) !== customerText_(fields[key]))) return {};
  return { customer };
}

function customerFormWrites_(book, sheet, headers, directory, response, customer, create, overwrite) {
  const requests = [];
  let id = customer?.id || "";
  const fields = response.fields;
  if (create) {
    customerDraft_(fields["First Name"], fields["Last Name"], fields["TikTok Handle"]);
    if (customerHandleInUse_(directory, fields)) throw new Error("That handle already belongs to a customer.");
    id = Utilities.getUuid();
    requests.push(customerCreateRequest_(directory, fields, id));
  } else if (customer) {
    if (customerHandleInUse_(directory, fields, id)) throw new Error("That handle belongs to a different customer.");
    for (const key of ["TikTok Handle", "Email", "Shipping Address", "Birthday"]) {
      if (fields[key] && (!customer.fields[key] || (overwrite && key !== "TikTok Handle")) &&
          fields[key] !== customer.fields[key])
        requests.push(shipmentUpdate_(directory.sheet.getSheetId(), customer.row, directory.columns[key], [fields[key]]));
    }
  }
  for (const [key, value] of [["Review Status", id ? "Resolved" : "Needs review"], ["Linked Customer ID", id]])
    requests.push(shipmentUpdate_(sheet.getSheetId(), response.row - 1, headers.indexOf(key), [value]));
  Sheets.Spreadsheets.batchUpdate({ requests }, book.getId());
}

function intakeTrackerCustomerForm_(event) {
  return customerWriteLock_(() => {
    const sheet = event.range.getSheet();
    const headers = ensureCustomerReviewColumns_(sheet);
    const response = customerResponse_(sheet, headers, event.range.getRow());
    if (response.linkedId) return;
    const directory = customerDirectory_(event.source);
    const { customer, create } = customerFormDecision_(directory, response);
    customerFormWrites_(event.source, sheet, headers, directory, response, customer, create, false);
  });
}

function listTrackerCustomerReviews() {
  const book = requireKimKatTracker_();
  const sheet = book.getSheetByName(CUSTOMER_RESPONSE_SHEET);
  const headers = ensureCustomerReviewColumns_(sheet);
  const pending = [];
  const last = sheet.getLastRow();
  for (let row = 2; row <= last && pending.length < 30; row++) {
    const response = customerResponse_(sheet, headers, row);
    if (response.status === "Needs review") pending.push(response);
  }
  return pending;
}

function getTrackerCustomerReviewDetails(id) {
  const customer = customerExisting_(customerDirectory_(requireKimKatTracker_()), id);
  return ["Email", "Shipping Address", "Birthday"]
    .map(key => customer.fields[key] ? key + ": " + customer.fields[key] : "")
    .filter(Boolean);
}

function resolveTrackerCustomerReview(input) {
  return customerWriteLock_(() => {
    const book = requireKimKatTracker_();
    const sheet = book.getSheetByName(CUSTOMER_RESPONSE_SHEET);
    if (!Number.isInteger(input.row) || input.row < 2 || input.row > sheet.getLastRow())
      throw new Error("The response row no longer exists.");
    const headers = ensureCustomerReviewColumns_(sheet);
    const response = customerResponse_(sheet, headers, input.row);
    if (response.status !== "Needs review" || response.linkedId || response.token !== input.token)
      throw new Error("The response changed. Reload the review list.");
    const directory = customerDirectory_(book);
    const customer = input.id ? customerExisting_(directory, input.id) : null;
    if (!customer && !input.create) throw new Error("Choose a customer or create one.");
    customerFormWrites_(book, sheet, headers, directory, response, customer, !customer, Boolean(input.overwrite));
  });
}
