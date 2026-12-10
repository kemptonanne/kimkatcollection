/** @OnlyCurrentDoc */

const SHIPMENT_CLOSE_TABS = ["Bags", "Claims", "Bag History", "Claim History", "Cycle Operations"];
const SHIPMENT_BAG_FIELDS = [
  "TikTok Handle",
  "Customer Name",
  "Bag Total",
  "Payments Received",
  "Balance Due",
  "Payment Due Date",
  "Status",
  "Notes",
  "Permanent Bag",
  "Customer ID",
  "Shipment ID",
];
const SHIPMENT_CLAIM_FIELDS = [
  "Company Name",
  "Item",
  "Price",
  "Quantity",
  "Total",
  "Date Claimed",
];
const SHIPMENT_DETAILS_TAB = "Shipment Details";
const SHIPMENT_DETAILS_ACTION_CELL = "R3";

function installShipmentDetailsControl_(spreadsheet) {
  const sheet = spreadsheet.getSheetByName(SHIPMENT_DETAILS_TAB);
  if (!sheet) return;
  if (sheet.getMaxColumns() < 22)
    sheet.insertColumnsAfter(sheet.getMaxColumns(), 22 - sheet.getMaxColumns());
  const heading = sheet.getRange("V4");
  if (!heading.isBlank() && heading.getDisplayValue() !== "Ready shipment actions")
    throw new Error("Shipment Details column V is already in use.");
  heading.setValue("Ready shipment actions");
  const choices = sheet.getRange("V5:V");
  const bagsRange = trackerWorkingRange_(spreadsheet, "Bags");
  sheet
    .getRange("V5")
    .setFormula(
      '=IFNA(SORT(FILTER(ARRAYFORMULA("Ship bag "&Bags!A2:A&" · "&IF(Bags!C2:C<>"",Bags!C2:C,IF(Bags!B2:B<>"",Bags!B2:B,"Unassigned"))&" · "&RIGHT(Bags!L2:L,8)),Bags!H2:H="Ready to Ship",Bags!A2:A<>"",Bags!K2:K<>"",Bags!L2:L<>"")),"")'.replace(
        /Bags!/g,
        bagsRange,
      ),
    );
  const control = sheet.getRange("R3:U3");
  if (!control.isPartOfMerge()) control.merge();
  sheet
    .getRange(SHIPMENT_DETAILS_ACTION_CELL)
    .setDataValidation(
      SpreadsheetApp.newDataValidation()
        .requireValueInRange(choices, true)
        .setAllowInvalid(false)
        .setHelpText("Choose a bag only after it has shipped.")
        .build(),
    )
    .setBackground("#eee7fa")
    .setFontWeight("bold")
    .setNote("Choose a bag only after it leaves. This marks the bag Shipped.");
  sheet
    .getRange("R2")
    .setValue("Open a bag’s details on the left. Use the dropdown below after it ships.");
  sheet.setRowHeight(3, 28);
  sheet.hideColumns(22);
}

function updateShipmentsOnEdit(event) {
  if (!event?.range || !isKimKatTracker_(event.source)) return;
  const range = event.range;
  const tab = trackerWorkingRole_(range.getSheet().getName());
  if (
    tab === SHIPMENT_DETAILS_TAB &&
    range.getA1Notation() === SHIPMENT_DETAILS_ACTION_CELL &&
    event.value
  ) {
    shipSelectedReadyBag_(event);
    return;
  }
  const first = Math.max(2, range.getRow());
  const last = range.getLastRow();
  if (
    tab === "Bags" &&
    first === last &&
    range.getA1Notation() === "H" + first &&
    String(event.value ?? "")
      .trim()
      .toLowerCase() === "shipped"
  ) {
    const [bag, , , , , balance] = range.getSheet().getRange(first, 1, 1, 6).getValues()[0];
    warnShippedBalance_(event.source, bag, balance);
    return;
  }
  const bagNumberEdit = tab === "Bags" && range.getColumn() === 1;
  const claimEdit = tab === "Claims" && range.getColumn() <= 5;
  if (last < first || (!bagNumberEdit && !claimEdit)) return;
  const id = event.source.getId();
  const lock = LockService.getDocumentLock();
  lock.waitLock(15000);
  try {
    if (bagNumberEdit) {
      fillKimKatBagFormulas_(range.getSheet(), first, last);
      SpreadsheetApp.flush();
      return;
    }
    const snapshot = readShipmentCloseSnapshot_(id);
    const plan = planNewShipments_(snapshot, { first, last }, () => Utilities.getUuid());
    if (!plan.requests.length) return;
    Sheets.Spreadsheets.batchUpdate({ requests: plan.requests }, id);
  } catch (error) {
    event.source.toast(error.message, "Shipment update stopped", 10);
    throw error;
  } finally {
    lock.releaseLock();
  }
}

function shipSelectedReadyBag_(event) {
  const spreadsheet = event.source;
  const action = event.range;
  const id = spreadsheet.getId();
  const lock = LockService.getDocumentLock();
  lock.waitLock(15000);
  try {
    if (action.getDisplayValue() !== event.value) return;
    const snapshot = readShipmentCloseSnapshot_(id);
    const plan = planReadyShipmentClose_(snapshot, event.value);
    ensureShipmentSnapshotIsCurrent_(id, snapshot);
    if (action.getDisplayValue() !== event.value) return;
    plan.requests.push(shipmentUpdate_(action.getSheet().getSheetId(), 2, 17, [""]));
    Sheets.Spreadsheets.batchUpdate({ requests: plan.requests }, id);
    if (!warnShippedBalance_(spreadsheet, plan.bag, plan.balance)) {
      spreadsheet.toast("Bag marked Shipped.", "Shipped", 6);
    }
  } catch (error) {
    if (action.getDisplayValue() === event.value) action.clearContent();
    spreadsheet.toast(error.message, "Shipment update stopped", 10);
    throw error;
  } finally {
    lock.releaseLock();
  }
}

function planReadyShipmentClose_(snapshot, choice) {
  const bags = snapshot.Bags;
  const fields = shipmentColumns_(bags.rows[0].map(shipmentCellValue_), [
    "Bag",
    "Status",
    "Customer Name",
    "TikTok Handle",
    "Customer ID",
    "Shipment ID",
  ]);
  const matches = bags.rows.slice(1).flatMap((row, index) => {
    const bag = shipmentCellValue_(row[fields.Bag]);
    const shipmentId = shipmentCellValue_(row[fields["Shipment ID"]]);
    const person =
      shipmentCellValue_(row[fields["Customer Name"]]) ||
      shipmentCellValue_(row[fields["TikTok Handle"]]) ||
      "Unassigned";
    const label = "Ship bag " + bag + " · " + person + " · " + String(shipmentId).slice(-8);
    return bag &&
      shipmentId &&
      shipmentCellValue_(row[fields["Customer ID"]]) &&
      shipmentCellValue_(row[fields.Status]) === "Ready to Ship" &&
      label === choice
      ? [{ row: index + 2, shipmentId }]
      : [];
  });
  if (matches.length !== 1)
    throw new Error("That shipment is no longer ready. Choose it again from the dropdown.");
  const [{ row }] = matches;
  const balanceIndex = shipmentColumns_(bags.rows[0].map(shipmentCellValue_), ["Balance Due"])[
    "Balance Due"
  ];
  return {
    bag: shipmentCellValue_(bags.rows[row - 1][fields.Bag]),
    balance: shipmentCellValue_(bags.rows[row - 1][balanceIndex]),
    requests: [
      shipmentResetCell_(
        bags.id,
        row - 1,
        fields.Status,
        bags.rows[row - 1][fields.Status],
        "Shipped",
      ),
    ],
  };
}

function hasShippedBalance_(balance) {
  return typeof balance === "number" && Math.round(balance * 100) > 0;
}

function warnShippedBalance_(spreadsheet, bag, balance) {
  if (!hasShippedBalance_(balance)) return false;
  spreadsheet.toast(
    "Bag " +
      bag +
      " was marked Shipped with $" +
      balance.toFixed(2) +
      " still due. Review it before archiving.",
    "Shipment has a balance",
    10,
  );
  return true;
}

function closeShippedBags() {
  runBagCleanup_("shipped");
}

function clearRepoBags() {
  runBagCleanup_("repo");
}

function runBagCleanup_(status) {
  const label = status === "repo" ? "REPO bags" : "Shipped bags";
  const spreadsheet = requireKimKatTracker_();
  const ui = SpreadsheetApp.getUi();
  const id = spreadsheet.getId();
  const before = readShipmentCloseSnapshot_(id);
  const operation = shipmentOperation_(spreadsheet);
  const preview = planShipmentClose_(before, operation, {
    first: 2,
    last: before.Bags.rows.length,
    cleanupStatus: status,
  });
  if (!preview.bagCount) {
    ui.alert("No " + label + " to clear.");
    return;
  }
  const balances = preview.outstanding ?? [];
  const warning =
    status === "shipped" && balances.length
      ? "\n\n" +
        balances.length +
        " shipped bag(s) still owe money: " +
        balances
          .slice(0, 10)
          .map(({ bag, balance }) => "Bag " + bag + " ($" + balance.toFixed(2) + ")")
          .join(", ") +
        (balances.length > 10 ? ", and " + (balances.length - 10) + " more." : ".") +
        " The amounts due will be saved in Bag History. Choose No to review them first."
      : "";
  const response = ui.alert(
    "Archive and clear bags",
    "Archive and reset " +
      preview.bagCount +
      " " +
      label +
      " and " +
      preview.claimCount +
      " claims?" +
      warning,
    ui.ButtonSet.YES_NO,
  );
  if (response !== ui.Button.YES) return;

  const lock = LockService.getDocumentLock();
  lock.waitLock(15000);
  try {
    ensureShipmentSnapshotIsCurrent_(id, before);
    Sheets.Spreadsheets.batchUpdate({ requests: preview.requests }, id);
  } finally {
    lock.releaseLock();
  }
  ui.alert("Selected bags archived and reopened.");
}

function ensureShipmentSnapshotIsCurrent_(spreadsheetId, expected) {
  if (JSON.stringify(expected) !== JSON.stringify(readShipmentCloseSnapshot_(spreadsheetId))) {
    throw new Error("The tracker changed during the reset. Use the KimKat cleanup menu to retry.");
  }
}

function shipmentOperation_(spreadsheet) {
  const now = new Date();
  return {
    id: Utilities.getUuid(),
    cycle: Utilities.formatDate(now, spreadsheet.getSpreadsheetTimeZone(), "yyyy-MM-dd"),
    closedAt: now.toISOString(),
  };
}

function readShipmentCloseSnapshot_(spreadsheetId, spreadsheet = requireKimKatTracker_()) {
  const response = Sheets.Spreadsheets.get(spreadsheetId, {
    ranges: [
      trackerWorkingRange_(spreadsheet, "Bags") + "A1:M",
      trackerWorkingRange_(spreadsheet, "Claims") + "A1:G",
      "Customers!A1:H",
      "'Bag History'",
      "'Claim History'",
      "'Cycle Operations'",
    ],
    fields:
      "sheets(properties(sheetId,title),data(rowData(values(userEnteredValue,effectiveValue))))",
  });
  return Object.fromEntries(
    response.sheets.map((sheet) => [
      trackerWorkingRole_(sheet.properties.title),
      {
        id: sheet.properties.sheetId,
        rows: (sheet.data[0].rowData || []).map((row) => row.values || []),
      },
    ]),
  );
}

function planShipmentClose_(snapshot, operation, changedRows) {
  const [bags, claims, bagHistory, claimHistory, operations] = SHIPMENT_CLOSE_TABS.map((name) => {
    const sheet = snapshot[name];
    if (!sheet || !sheet.rows.length) throw new Error("Missing sheet or headers: " + name);
    return sheet;
  });
  const bagHeader = bags.rows[0].map(shipmentCellValue_);
  const claimHeader = claims.rows[0].map(shipmentCellValue_);
  const bagFields = shipmentColumns_(bagHeader, SHIPMENT_BAG_FIELDS);
  const claimFields = shipmentColumns_(claimHeader, SHIPMENT_CLAIM_FIELDS);
  const bagNumberIndex = shipmentBagNumberColumn_(bagHeader);
  const claimBagIndex = shipmentBagNumberColumn_(claimHeader);
  const bagArchive = shipmentArchiveLayout_(bagHistory, "Bag History", [
    "Cycle ID", "Cycle", "Closed At", "Bag Number", ...SHIPMENT_BAG_FIELDS,
  ]);
  const claimArchive = shipmentArchiveLayout_(claimHistory, "Claim History", [
    "Cycle ID", "Cycle", "Bag Number", "Customer ID", "Shipment ID", ...SHIPMENT_CLAIM_FIELDS,
  ]);
  const cycleArchive = shipmentArchiveLayout_(operations, "Cycle Operations", [
    "Cycle ID", "Closed At", "Bag Count", "Claim Count",
  ]);
  const requests = [...bagArchive.headerUpdates, ...claimArchive.headerUpdates];
  const historyIds = new Set(
    bagHistory.rows.slice(1)
      .filter((row) => {
        const status = shipmentCellValue_(row[bagArchive.fields.indexOf("Status")]);
        return /^(shipped|repo)$/i.test(String(status).trim()) || bagArchive.legacy;
      })
      .flatMap((row) =>
        bagArchive.fields.flatMap((field, column) =>
          field === "Shipment ID" ? [shipmentCellValue_(row[column])] : [],
        ),
      )
      .filter(Boolean),
  );
  const archiveCycle = {
    "Cycle ID": operation.id,
    Cycle: operation.cycle,
    "Closed At": operation.closedAt,
  };
  const seenIds = new Set();
  const seenBags = new Set();
  const shipped = new Map();
  const bagRows = [];
  const outstanding = [];
  const claimRows = [];
  const clearRequests = [];

  for (let i = 1; i < bags.rows.length; i++) {
    const row = bags.rows[i];
    const bagValue = shipmentCellValue_(row[bagNumberIndex]);
    const number = String(bagValue).trim();
    const status = String(shipmentCellValue_(row[bagFields["Status"]])).trim().toLowerCase();
    const shipmentId = shipmentCellValue_(row[bagFields["Shipment ID"]]);
    if (shipmentId && seenIds.has(shipmentId)) throw new Error("Duplicate live shipment ID.");
    if (shipmentId) seenIds.add(shipmentId);
    if (number && seenBags.has(number)) throw new Error("Duplicate bag number: " + number);
    if (number) seenBags.add(number);
    const chosenReady =
      changedRows?.readyShipmentId &&
      status === "ready to ship" &&
      changedRows.readyShipmentId === shipmentId;
    if (
      (changedRows?.readyShipmentId
        ? !chosenReady
        : status !== (changedRows?.cleanupStatus ?? "shipped")) ||
      (changedRows && (i + 1 < changedRows.first || i + 1 > changedRows.last))
    )
      continue;
    const permanent = shipmentCellValue_(row[bagFields["Permanent Bag"]]) === true;
    const balance = shipmentCellValue_(row[bagFields["Balance Due"]]);
    if (status === "shipped" && hasShippedBalance_(balance))
      outstanding.push({ bag: bagValue, balance });
    const customerId = shipmentCellValue_(row[bagFields["Customer ID"]]);
    if (!number || !customerId || !shipmentId)
      throw new Error("Shipped bag is missing its customer or shipment ID.");
    if (historyIds.has(shipmentId))
      throw new Error("A shipped bag still has an already archived shipment ID.");

    const values = Object.fromEntries(
      SHIPMENT_BAG_FIELDS.map((name) => [name, shipmentCellValue_(row[bagFields[name]])]),
    );
    if (chosenReady) values.Status = "Shipped";
    const archiveBag = { ...archiveCycle, "Bag Number": bagValue, ...values };
    bagRows.push(bagArchive.fields.map((field) => archiveBag[field] ?? ""));
    shipped.set(number, { bagValue, customerId, shipmentId });
    const toClear = ["Payment Due Date", "Shipment ID"];
    if (!permanent || status === "repo")
      toClear.push("TikTok Handle", "Customer Name", "Customer ID", "Notes");
    const opening = bagHeader.indexOf("Opening Payments");
    if (opening >= 0) toClear.push("Opening Payments");
    const paid = row[bagFields["Payments Received"]];
    if (!paid?.userEnteredValue?.formulaValue) toClear.push("Payments Received");
    for (const name of toClear) {
      const column = name === "Opening Payments" ? opening : bagFields[name];
      clearRequests.push(shipmentResetCell_(bags.id, i, column, row[column]));
    }
    clearRequests.push(
      shipmentResetCell_(bags.id, i, bagFields["Status"], row[bagFields["Status"]], "Open"),
    );
  }

  if (!bagRows.length) return { bagCount: 0, claimCount: 0, requests: [] };

  for (let i = 1; i < claims.rows.length; i++) {
    const row = claims.rows[i];
    const bag = shipped.get(String(shipmentCellValue_(row[claimBagIndex])).trim());
    if (!bag) continue;
    const values = Object.fromEntries(
      SHIPMENT_CLAIM_FIELDS.map((name) => [name, shipmentCellValue_(row[claimFields[name]])]),
    );
    const archiveClaim = {
      ...values,
      ...archiveCycle,
      "Bag Number": bag.bagValue,
      "Customer ID": bag.customerId,
      "Shipment ID": bag.shipmentId,
    };
    claimRows.push(claimArchive.fields.map((field) => archiveClaim[field] ?? ""));
    const inputColumns = [
      claimBagIndex,
      ...SHIPMENT_CLAIM_FIELDS.filter((name) => name !== "Total").map((name) => claimFields[name]),
    ];
    for (const column of inputColumns)
      clearRequests.push(shipmentResetCell_(claims.id, i, column, row[column]));
  }

  requests.push(shipmentAppend_(bagHistory.id, bagRows));
  if (claimRows.length) requests.push(shipmentAppend_(claimHistory.id, claimRows));
  const archiveOperation = {
    ...archiveCycle,
    "Bag Count": bagRows.length,
    "Claim Count": claimRows.length,
  };
  requests.push(shipmentAppend_(operations.id, [
    cycleArchive.fields.map((field) => archiveOperation[field] ?? ""),
  ]));
  requests.push(...clearRequests);
  return { bagCount: bagRows.length, claimCount: claimRows.length, outstanding, requests };
}

function planNewShipments_(snapshot, changedRows, newId) {
  const { Bags: bags, Claims: claims, Customers: customers } = snapshot;
  const bagsHeader = bags.rows[0].map(shipmentCellValue_);
  const claimsHeader = claims.rows[0].map(shipmentCellValue_);
  const customersHeader = customers.rows[0].map(shipmentCellValue_);
  const bagFields = shipmentColumns_(bagsHeader, SHIPMENT_BAG_FIELDS);
  const claimFields = shipmentColumns_(claimsHeader, SHIPMENT_CLAIM_FIELDS);
  const customerFields = shipmentColumns_(customersHeader, ["Customer ID", "TikTok Handle"]);
  const customerName = customersHeader.includes("Customer Name")
    ? shipmentColumns_(customersHeader, ["Customer Name"])
    : shipmentColumns_(customersHeader, ["First Name", "Last Name"]);
  const bagNumberIndex = shipmentBagNumberColumn_(bagsHeader);
  const claimBagIndex = shipmentBagNumberColumn_(claimsHeader);
  const requests = [];
  const claimed = new Set();
  for (const row of claims.rows.slice(changedRows.first - 1, changedRows.last)) {
    const item = shipmentCellValue_(row[claimFields.Item]);
    const company = shipmentCellValue_(row[claimFields["Company Name"]]);
    const price = shipmentCellValue_(row[claimFields.Price]);
    const quantity = shipmentCellValue_(row[claimFields.Quantity]);
    if (!company || !item || /^(hold|reset)$/i.test(company) || /^(hold|reset)$/i.test(item))
      continue;
    if (typeof price !== "number" || price < 0 || typeof quantity !== "number" || quantity <= 0)
      continue;
    claimed.add(String(shipmentCellValue_(row[claimBagIndex])).trim());
  }
  claimed.delete("");
  for (const number of claimed) {
    const matching = bags.rows
      .map((row, index) => ({ row, index }))
      .filter(
        ({ row, index }) =>
          index > 0 && String(shipmentCellValue_(row[bagNumberIndex])).trim() === number,
      );
    if (matching.length !== 1) continue;
    const [{ row, index }] = matching;
    const status = String(shipmentCellValue_(row[bagFields.Status])).trim().toLowerCase();
    if (
      shipmentCellValue_(row[bagFields["Shipment ID"]]) ||
      !["open", "active", "hold", "ready to ship", "late", "waffle", "loveaway", "alert"].includes(
        status,
      )
    )
      continue;
    const paid = shipmentCellValue_(row[bagFields["Payments Received"]]);
    if (paid !== 0 && paid !== "") continue;
    const handle = shipmentHandle_(shipmentCellValue_(row[bagFields["TikTok Handle"]]));
    const name = shipmentIdentityText_(shipmentCellValue_(row[bagFields["Customer Name"]]));
    if (!name || !handle) continue;
    const matchingIds = new Set(
      customers.rows.slice(1).flatMap((customer) => {
        const canonicalName = Object.values(customerName)
          .map((column) => shipmentCellValue_(customer[column]))
          .filter(Boolean)
          .join(" ");
        const canonicalHandle = shipmentHandle_(
          shipmentCellValue_(customer[customerFields["TikTok Handle"]]),
        );
        const id = shipmentCellValue_(customer[customerFields["Customer ID"]]);
        return id && canonicalHandle === handle && shipmentIdentityText_(canonicalName) === name
          ? [id]
          : [];
      }),
    );
    const previousCustomer = shipmentCellValue_(row[bagFields["Customer ID"]]);
    if (
      !matchingIds.size &&
      previousCustomer &&
      shipmentCellValue_(row[bagFields["Permanent Bag"]]) === true
    ) {
      const history = snapshot["Bag History"].rows;
      const headers = history[0].map(shipmentCellValue_);
      const idColumn = headers.indexOf("Customer ID");
      const existingIds = customers.rows
        .slice(1)
        .some(
          (customer) =>
            shipmentCellValue_(customer[customerFields["Customer ID"]]) === previousCustomer,
        );
      if (
        idColumn >= 0 &&
        existingIds &&
        history
          .slice(1)
          .some(
            (record) =>
              shipmentCellValue_(record[idColumn]) === previousCustomer &&
              String(shipmentCellValue_(record[headers.indexOf("Bag Number")])).trim() === number &&
              shipmentHandle_(shipmentCellValue_(record[headers.indexOf("TikTok Handle")])) ===
                handle &&
              shipmentIdentityText_(
                shipmentCellValue_(record[headers.indexOf("Customer Name")]),
              ) === name,
          )
      )
        matchingIds.add(previousCustomer);
    }
    if (matchingIds.size !== 1) continue;
    const customerId = matchingIds.values().next().value;
    if (previousCustomer && previousCustomer !== customerId) continue;
    requests.push(
      shipmentResetCell_(
        bags.id,
        index,
        bagFields["Customer ID"],
        row[bagFields["Customer ID"]],
        customerId,
      ),
      shipmentResetCell_(
        bags.id,
        index,
        bagFields["Shipment ID"],
        row[bagFields["Shipment ID"]],
        newId(),
      ),
    );
    if (status === "open")
      requests.push(
        shipmentResetCell_(bags.id, index, bagFields.Status, row[bagFields.Status], "Active"),
      );
  }
  return { requests };
}

function shipmentIdentityText_(value) {
  return String(value).normalize("NFKC").trim().toLowerCase().replace(/\s+/g, " ");
}

function shipmentHandle_(value) {
  return shipmentIdentityText_(value)
    .replace(/^https?:\/\/(?:www\.)?tiktok\.com\/@/, "")
    .replace(/^@/, "")
    .replace(/\/$/, "");
}

const SHIPMENT_BAG_HEADER_ALIASES = {
  Balance: "Balance Due",
  "Payment Due": "Payment Due Date",
  Permanent: "Permanent Bag",
};

function shipmentColumns_(headers, names) {
  const normalized = headers.map((header) => SHIPMENT_BAG_HEADER_ALIASES[header] ?? header);
  return Object.fromEntries(
    names.map((name) => {
      const index = normalized.indexOf(name);
      if (index < 0 || index !== normalized.lastIndexOf(name))
        throw new Error("Missing or duplicate column: " + name);
      return [name, index];
    }),
  );
}

function shipmentBagNumberColumn_(headers) {
  const matches = headers
    .map((name, i) => (name === "Bag" || name === "Bag Number" ? i : -1))
    .filter((i) => i >= 0);
  if (matches.length !== 1) throw new Error("Missing or duplicate bag-number column.");
  return matches[0];
}

function shipmentArchiveLayout_(sheet, tab, required) {
  const headers = sheet.rows[0].map(shipmentCellValue_);
  const legacy = headers.includes("Operation ID");
  const aliases = {
    "Bag ID": "Shipment ID",
    "Operation ID": "Cycle ID",
    "Closed On": "Closed At",
    Closed: "Closed At",
    Bag: "Bag Number",
    ...SHIPMENT_BAG_HEADER_ALIASES,
    Company: "Company Name",
  };
  const fields = headers.map((header) =>
    Object.hasOwn(aliases, header) ? aliases[header] : header,
  );
  const headerUpdates = [];
  for (const field of required) {
    const found = fields.filter((name) => name === field).length;
    if (found === 1 || (field === "Shipment ID" && found === 2 &&
        headers.includes("Bag ID") && headers.includes("Shipment ID"))) continue;

    // Older claim archives acquired their identifiers when first used by the cleanup tool.
    if (!found && legacy && tab === "Claim History" &&
        ["Customer ID", "Shipment ID"].includes(field)) {
      const column = fields.length;
      fields.push(field);
      headerUpdates.push(shipmentUpdate_(sheet.id, 0, column, [field]));
      continue;
    }
    throw new Error(tab + " has a " + (found ? "duplicate" : "missing") + " header for " + field + ".");
  }
  return { fields, headerUpdates, legacy };
}

function shipmentCellValue_(cell) {
  const value = cell?.effectiveValue;
  if (!value) return "";
  if (value.errorValue) throw new Error("A shipment cell contains a formula error.");
  return value.stringValue ?? value.numberValue ?? value.boolValue ?? "";
}

function shipmentRow_(values) {
  return {
    values: values.map((value) => {
      if (value === "") return {};
      if (typeof value === "number") return { userEnteredValue: { numberValue: value } };
      if (typeof value === "boolean") return { userEnteredValue: { boolValue: value } };
      return { userEnteredValue: { stringValue: String(value) } };
    }),
  };
}

function shipmentUpdate_(sheetId, rowIndex, columnIndex, values) {
  return {
    updateCells: {
      start: { sheetId, rowIndex, columnIndex },
      rows: [shipmentRow_(values)],
      fields: "userEnteredValue",
    },
  };
}

function shipmentResetCell_(sheetId, row, column, current, value = "") {
  if (current?.userEnteredValue?.formulaValue) {
    throw new Error(
      "A reset would overwrite a formula. Check row " +
        (row + 1) +
        ", column " +
        (column + 1) +
        ".",
    );
  }
  return shipmentUpdate_(sheetId, row, column, [value]);
}

function shipmentAppend_(sheetId, rows) {
  return { appendCells: { sheetId, rows: rows.map(shipmentRow_), fields: "userEnteredValue" } };
}
