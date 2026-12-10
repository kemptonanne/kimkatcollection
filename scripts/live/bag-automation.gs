/** @OnlyCurrentDoc */

function onOpen(event) {
  if (!isKimKatTracker_(event?.source)) return;
  SpreadsheetApp.getUi()
    .createMenu("KimKat")
    .addItem("Assign customer", "showCustomerAssignment")
    .addItem("Review customer forms", "showCustomerFormReview")
    .addSeparator()
    .addItem("Move Shipped Bags to History", "closeShippedBags")
    .addItem("Clear Repo Bags", "clearRepoBags")
    .addToUi();
}

function installKimKatAutomation() {
  const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
  if (!spreadsheet) throw new Error("Open Apps Script from the tracker.");
  if (typeof Sheets === "undefined") throw new Error("Enable Google Sheets API under Services.");
  const operator = Session.getEffectiveUser().getEmail();
  if (!operator)
    throw new Error("Google could not identify the account installing the automation.");
  const properties = PropertiesService.getDocumentProperties();
  const trackerId = properties.getProperty("KIMKAT_TRACKER_ID");
  if (trackerId && trackerId !== spreadsheet.getId())
    throw new Error("This Apps Script project is already configured for a different tracker.");
  const installedBy = properties.getProperty("KIMKAT_AUTOMATION_OWNER");
  if (installedBy && installedBy !== operator)
    throw new Error("Use the account that previously installed the KimKat automation.");
  verifyBagFormulaHeaders_(trackerWorkingSheet_(spreadsheet, "Bags"));
  verifyClaimDateHeaders_(trackerWorkingSheet_(spreadsheet, "Claims"));
  verifyCustomerIdHeaders_(spreadsheet.getSheetByName("Customers"));
  const snapshot = readShipmentCloseSnapshot_(spreadsheet.getId(), spreadsheet);
  planShipmentClose_(snapshot, shipmentOperation_(spreadsheet), { first: 0, last: 0 });
  protectKimKatAutomaticColumns_(spreadsheet, operator);
  properties.setProperty("KIMKAT_TRACKER_ID", spreadsheet.getId());
  installCustomerIdAutomation();
  installKimKatSpreadsheetTrigger_(spreadsheet, "stampClaimDate", ScriptApp.EventType.ON_EDIT);
  installKimKatSpreadsheetTrigger_(
    spreadsheet,
    "updateShipmentsOnEdit",
    ScriptApp.EventType.ON_EDIT,
  );
  installShipmentDetailsControl_(spreadsheet);
  properties.setProperty("KIMKAT_AUTOMATION_OWNER", operator);
}

function isKimKatTracker_(spreadsheet) {
  if (!spreadsheet) return false;
  const id = PropertiesService.getDocumentProperties().getProperty("KIMKAT_TRACKER_ID");
  return Boolean(id && id === spreadsheet.getId());
}

function requireKimKatTracker_() {
  const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
  if (!isKimKatTracker_(spreadsheet)) {
    throw new Error("Run installKimKatAutomation from the live tracker first.");
  }
  return spreadsheet;
}

function installKimKatSpreadsheetTrigger_(spreadsheet, handler, eventType) {
  const exists = ScriptApp.getProjectTriggers().some(
    (trigger) =>
      trigger.getHandlerFunction() === handler &&
      trigger.getTriggerSourceId() === spreadsheet.getId() &&
      trigger.getEventType() === eventType,
  );
  if (exists) return;
  const builder = ScriptApp.newTrigger(handler).forSpreadsheet(spreadsheet);
  if (eventType === ScriptApp.EventType.ON_FORM_SUBMIT) builder.onFormSubmit().create();
  else builder.onEdit().create();
}

function protectKimKatAutomaticColumns_(spreadsheet, operator) {
  const id = spreadsheet.getId();
  const metadata = Sheets.Spreadsheets.get(id, {
    fields: "sheets(properties(sheetId,title),protectedRanges(protectedRangeId,range))",
  });
  const archiveTargets = ["Bag History", "Claim History", "Cycle Operations"].flatMap((tab) => {
    const sheet = spreadsheet.getSheetByName(tab);
    const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getDisplayValues()[0];
    return headers.flatMap((header, index) =>
      ["Bag ID", "Shipment ID", "Cycle ID", "Operation ID", "Customer ID", "Date Claimed"].includes(
        header,
      )
        ? [[tab, index, index + 1, header]]
        : [],
    );
  });
  const requests = planKimKatColumnProtections_(metadata, operator, archiveTargets);
  Sheets.Spreadsheets.batchUpdate({ requests }, id);
}

function planKimKatColumnProtections_(metadata, operator, archiveTargets = []) {
  const targets = [
    ["Customers", 7, 8, "Customer ID"],
    ["Claims", 5, 6, "Claim total"],
    ["Claims", 6, 7, "Date Claimed"],
    ["Bags", 3, 4, "Bag total"],
    ["Bags", 5, 6, "Balance due"],
    ["Bags", 10, 12, "Customer and shipment IDs"],
    ...archiveTargets,
  ];
  return targets.map(([tab, startColumnIndex, endColumnIndex, label]) => {
    const sheet = metadata.sheets.find(
      ({ properties }) => trackerWorkingRole_(properties.title) === tab,
    );
    if (!sheet) throw new Error("Missing tab: " + tab);
    const matches = (sheet.protectedRanges ?? []).filter(
      ({ range }) =>
        range?.startColumnIndex === startColumnIndex &&
        range?.endColumnIndex === endColumnIndex &&
        (range.startRowIndex ?? 0) <= 1 &&
        range.endRowIndex === undefined,
    );
    if (matches.length > 1)
      throw new Error("Review duplicate protections in " + tab + " for " + label + ".");
    const protection = {
      range: {
        sheetId: sheet.properties.sheetId,
        startRowIndex: 1,
        startColumnIndex,
        endColumnIndex,
      },
      description: "KimKat automation: " + label,
      warningOnly: false,
      editors: { users: [operator], groups: [], domainUsersCanEdit: false },
    };
    if (!matches.length) return { addProtectedRange: { protectedRange: protection } };
    return {
      updateProtectedRange: {
        protectedRange: { ...protection, protectedRangeId: matches[0].protectedRangeId },
        fields: "range,description,warningOnly,editors",
      },
    };
  });
}

function verifyBagFormulaHeaders_(sheet) {
  if (!sheet) throw new Error("Missing Bags tab.");
  const headers = sheet.getRange(1, 1, 1, 12).getDisplayValues()[0];
  if (
    headers[0] !== "Bag" ||
    headers[3] !== "Bag Total" ||
    !["Balance Due", "Balance"].includes(headers[5]) ||
    headers[7] !== "Status" ||
    headers[10] !== "Customer ID" ||
    headers[11] !== "Shipment ID"
  ) {
    throw new Error("The Bags columns moved. Review the layout before installing automation.");
  }
}

function fillKimKatBagFormulas_(sheet, first, last) {
  verifyBagFormulaHeaders_(sheet);
  const claims = trackerWorkingRange_(sheet.getParent(), "Claims");
  const numbers = sheet.getRange(first, 1, last - first + 1, 1).getValues();
  for (const [index, [number]] of numbers.entries()) {
    if (!(Number(number) > 0)) continue;
    const row = first + index;
    const total = sheet.getRange(row, 4);
    const balance = sheet.getRange(row, 6);
    const sum = "SUMIF(" + claims + "A:A,A" + row + "," + claims + "F:F)";
    if (total.isBlank()) total.setFormula("=IF(" + sum + "=0,0," + sum + "+10)");
    if (balance.isBlank()) balance.setFormula("=SUM(D" + row + "-E" + row + ")");
  }
}

function trackerWorkingRole_(title) {
  return ["Current Bags", "Current Claims"].includes(title) ? title.slice(8) : title;
}

function trackerWorkingSheet_(spreadsheet, title) {
  const sheet = spreadsheet.getSheetByName("Current " + title) || spreadsheet.getSheetByName(title);
  if (!sheet) throw new Error("Missing working tab: " + title);
  return sheet;
}

function trackerWorkingRange_(spreadsheet, title) {
  return "'" + trackerWorkingSheet_(spreadsheet, title).getName() + "'!";
}
