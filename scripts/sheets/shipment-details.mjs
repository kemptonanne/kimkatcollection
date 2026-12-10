// Generate Google Sheets batchUpdate requests for a fresh Shipment Details tab.
// Pass existing source tab names in Customers, Bags, Claims, Bag History, Claim History order.
const detailsRequests = (sheetId, title, sources) => {
  const [Customers, Bags, Claims, BagHistory, ClaimHistory] = sources.map(
    (n) => "'" + n.replaceAll("'", "''") + "'",
  );
  const requests = [
    {
      addSheet: {
        properties: {
          sheetId,
          title,
          gridProperties: {
            rowCount: 2200,
            columnCount: 17,
            frozenRowCount: 10,
            hideGridlines: true,
          },
          tabColorStyle: { rgbColor: { red: 0.357, green: 0.247, blue: 0.525 } },
        },
      },
    },
  ];
  const range = (rs, re, cs, ce) => ({
    sheetId,
    startRowIndex: rs,
    endRowIndex: re,
    startColumnIndex: cs,
    endColumnIndex: ce,
  });
  const rgba = (r, g, b) => ({ red: r, green: g, blue: b });
  const format = (r, v) =>
    requests.push({
      repeatCell: {
        range: r,
        cell: { userEnteredFormat: v },
        fields: Object.keys(v)
          .map((k) => "userEnteredFormat." + k)
          .join(","),
      },
    });
  const cell = (ri, ci, value, formula = false) =>
    requests.push({
      updateCells: {
        start: { sheetId, rowIndex: ri, columnIndex: ci },
        rows: [
          {
            values: [
              { userEnteredValue: formula ? { formulaValue: value } : { stringValue: value } },
            ],
          },
        ],
        fields: "userEnteredValue",
      },
    });
  const merge = (r) => requests.push({ mergeCells: { range: r, mergeType: "MERGE_ALL" } });
  const font = (size, foregroundColor, bold = false) => ({
    fontFamily: "Arial",
    fontSize: size,
    foregroundColor,
    bold,
  });
  const purple = rgba(0.357, 0.247, 0.525),
    ink = rgba(0.15, 0.11, 0.22),
    white = rgba(1, 1, 1),
    lilac = rgba(0.94, 0.91, 0.98),
    border = rgba(0.78, 0.72, 0.85);
  format(range(0, 14, 0, 6), { textFormat: font(11, ink), verticalAlignment: "MIDDLE" });
  for (const row of [0, 1, 8]) merge(range(row, row + 1, 0, 6));
  for (const row of [3, 4]) merge(range(row, row + 1, 1, 6));
  format(range(0, 1, 0, 6), {
    backgroundColor: purple,
    textFormat: font(20, white, true),
    padding: { top: 5, bottom: 5, left: 10, right: 10 },
    horizontalAlignment: "LEFT",
  });
  format(range(1, 2, 0, 6), {
    backgroundColor: lilac,
    textFormat: font(11, ink),
    padding: { top: 5, bottom: 5, left: 10, right: 10 },
    horizontalAlignment: "LEFT",
    wrapStrategy: "WRAP",
  });
  format(range(3, 5, 0, 1), { textFormat: font(11, ink, true) });
  format(range(3, 5, 1, 6), {
    backgroundColor: lilac,
    textFormat: font(12, ink, true),
    borders: { bottom: { style: "SOLID", color: border } },
  });
  format(range(6, 8, 0, 6), {
    backgroundColor: lilac,
    textFormat: font(10, ink, true),
    wrapStrategy: "WRAP",
  });
  format(range(8, 9, 0, 6), { textFormat: font(10, ink), wrapStrategy: "WRAP" });
  format(range(9, 10, 0, 6), {
    backgroundColor: purple,
    textFormat: font(11, white, true),
    wrapStrategy: "WRAP",
    verticalAlignment: "MIDDLE",
  });
  format(range(10, 2200, 2, 3), { wrapStrategy: "WRAP", verticalAlignment: "TOP" });
  const currency = { type: "CURRENCY", pattern: '"$"#,##0.00;-"$"#,##0.00' };
  for (const [ri, ci] of [
    [6, 1],
    [6, 3],
    [6, 5],
    [7, 1],
    [7, 3],
  ])
    format(range(ri, ri + 1, ci, ci + 1), { numberFormat: currency });
  format(range(10, 2200, 0, 1), { numberFormat: { type: "DATE", pattern: "mmm d, yyyy" } });
  for (const ci of [3, 5]) format(range(10, 2200, ci, ci + 1), { numberFormat: currency });
  format(range(10, 2200, 4, 5), { numberFormat: { type: "NUMBER", pattern: "0.##" } });
  for (const [i, width] of [120, 160, 255, 105, 65, 110, 24].entries())
    requests.push({
      updateDimensionProperties: {
        range: { sheetId, dimension: "COLUMNS", startIndex: i, endIndex: i + 1 },
        properties: { pixelSize: width },
        fields: "pixelSize",
      },
    });
  for (const [i, height] of [
    [0, 42],
    [1, 36],
    [3, 32],
    [4, 32],
    [6, 31],
    [7, 28],
    [8, 25],
    [9, 29],
  ])
    requests.push({
      updateDimensionProperties: {
        range: { sheetId, dimension: "ROWS", startIndex: i, endIndex: i + 1 },
        properties: { pixelSize: height },
        fields: "pixelSize",
      },
    });
  requests.push({
    updateDimensionProperties: {
      range: { sheetId, dimension: "COLUMNS", startIndex: 7, endIndex: 17 },
      properties: { hiddenByUser: true },
      fields: "hiddenByUser",
    },
  });
  for (const [row, col, v] of [
    [0, 0, "Shipment Details"],
    [1, 0, "Choose a customer and shipment to view the itemized list."],
    [3, 0, "Customer"],
    [4, 0, "Shipment"],
    [6, 0, "Item subtotal"],
    [6, 2, "Shipping / adjustments"],
    [6, 4, "Total"],
    [7, 0, "Paid"],
    [7, 2, "Balance due"],
    [7, 4, "Status"],
  ])
    cell(row, col, v);
  ["Date claimed", "Company", "Item", "Unit price", "Qty", "Line total"].forEach((v, i) =>
    cell(9, i, v),
  );
  for (const [col, header] of [
    [7, "Customer choices"],
    [8, "Customer ID"],
    [10, "Shipment choices"],
    [11, "Shipment ID"],
    [12, "Source"],
    [13, "Bag number"],
    [16, "Selected keys"],
  ])
    cell(0, col, header);
  const chooseCustomers = `=IFNA(LET(known,UNIQUE(TOCOL(VSTACK(${Customers}!H2:H,${Bags}!K2:K,${BagHistory}!N2:N),1)),keys,FILTER(known,known<>""),labels,MAP(keys,LAMBDA(key,LET(person,TRIM(XLOOKUP(key,${Customers}!H2:H,${Customers}!B2:B,"")&" "&XLOOKUP(key,${Customers}!H2:H,${Customers}!C2:C,"")),tag,XLOOKUP(key,${Customers}!H2:H,${Customers}!D2:D,""),fallback,XLOOKUP(key,${Bags}!K2:K,${Bags}!C2:C,XLOOKUP(key,${BagHistory}!N2:N,${BagHistory}!F2:F,"")),IF(person<>"",person,IF(fallback<>"",fallback,IF(tag<>"",tag,"Customer "&RIGHT(key,8))))&IF(AND(tag<>"",tag<>person,tag<>fallback,OR(person<>"",fallback<>""))," · "&tag,"")))),choices,MAP(labels,keys,LAMBDA(label,key,IF(SUM(ARRAYFORMULA(N(labels=label)))>1,label&" · "&RIGHT(key,8),label))),SORT(HSTACK(choices,keys),1,TRUE)),"")`;
  const chooseShipments = `=IF(Q2="","",IFNA(LET(current,IFNA(FILTER(HSTACK(ARRAYFORMULA("Current · Bag "&${Bags}!A2:A&" · "&${Bags}!H2:H),${Bags}!L2:L,ARRAYFORMULA(IF(${Bags}!L2:L<>"","Current","")),${Bags}!A2:A),${Bags}!K2:K=Q2,${Bags}!L2:L<>""),HSTACK("","","","")),history,IFNA(FILTER(HSTACK(ARRAYFORMULA("Shipped · "&IF(ISNUMBER(${BagHistory}!C2:C),TEXT(${BagHistory}!C2:C,"yyyy-mm-dd"),LEFT(${BagHistory}!C2:C,10))&" · Bag "&${BagHistory}!D2:D&" · "&RIGHT(${BagHistory}!O2:O,8)),${BagHistory}!O2:O,ARRAYFORMULA(IF(${BagHistory}!O2:O<>"","History","")),${BagHistory}!D2:D),${BagHistory}!N2:N=Q2,${BagHistory}!O2:O<>""),HSTACK("","","","")),choices,VSTACK(current,history),SORT(FILTER(choices,CHOOSECOLS(choices,2)<>""),1,TRUE)),""))`;
  cell(1, 7, chooseCustomers, true);
  cell(1, 10, chooseShipments, true);
  cell(1, 16, '=IF(B4="","",XLOOKUP(B4,H2:H,I2:I,""))', true);
  cell(2, 16, '=IF(OR(B5="",Q2=""),"",XLOOKUP(B5,K2:K,L2:L,""))', true);
  cell(3, 16, '=IF(Q3="","",XLOOKUP(Q3,L2:L,M2:M,""))', true);
  cell(4, 16, '=IF(Q3="","",XLOOKUP(Q3,L2:L,N2:N,""))', true);
  for (const [row, col, live, past] of [
    [6, 5, "D", "G"],
    [7, 1, "E", "H"],
    [7, 3, "F", "I"],
    [7, 5, "H", "K"],
  ]) {
    const numeric = col !== 5 || row === 6;
    const out = (source, k, idcol, owner) =>
      `INDEX(FILTER(${source}!${k}2:${k},${source}!${idcol}2:${idcol}=Q3,${source}!${owner}2:${owner}=Q2),1)`;
    const v = `IF(Q4="Current",${out(Bags, live, "L", "K")},${out(BagHistory, past, "O", "N")})`;
    cell(row, col, `=IF(Q3="","",IFNA(${numeric ? `N(${v})` : v},""))`, true);
  }
  cell(6, 1, '=IF(Q3="","",SUM(F11:F))', true);
  cell(6, 3, '=IF(OR(Q3="",F7=""),"",ROUND(F7-B7,2))', true);
  cell(
    8,
    0,
    '=IF(B4="","",IF(Q2="","Select a customer from the dropdown.",IF(Q3="",IF(COUNTIF(L2:L,"?*")=0,"No shipments on file.","Choose a shipment for this customer."),IF(COUNTA(C11:C)=0,"No itemized claims on file.",""))))',
    true,
  );
  const itemList = `=IF(Q3="","",IFNA(IF(Q4="Current",FILTER(HSTACK(${Claims}!G2:G,${Claims}!B2:F),ARRAYFORMULA(TO_TEXT(${Claims}!A2:A)=TO_TEXT(Q5)),${Claims}!C2:C<>""),FILTER(HSTACK(${ClaimHistory}!J2:J,${ClaimHistory}!E2:I),${ClaimHistory}!L2:L=Q3,${ClaimHistory}!K2:K=Q2,${ClaimHistory}!F2:F<>"")),""))`;
  cell(10, 0, itemList, true);
  for (const [ri, col] of [
    [3, "H"],
    [4, "K"],
  ])
    requests.push({
      setDataValidation: {
        range: range(ri, ri + 1, 1, 2),
        rule: {
          condition: {
            type: "ONE_OF_RANGE",
            values: [
              { userEnteredValue: "='" + title.replaceAll("'", "''") + "'!" + col + "2:" + col },
            ],
          },
          strict: true,
          showCustomUi: true,
        },
      },
    });
  return requests;
};
const readyRequests = (sheetId, bags, claims) => {
  const r = (a, b, c, d) => ({
    sheetId,
    startRowIndex: a,
    endRowIndex: b,
    startColumnIndex: c,
    endColumnIndex: d,
  });
  const req = [{ appendDimension: { sheetId, dimension: "COLUMNS", length: 4 } }];
  for (const [row, text] of [
    [0, "Ready to Ship"],
    [1, "Choose a customer and bag on the left to see its items."],
  ]) {
    req.push({ mergeCells: { range: r(row, row + 1, 17, 21), mergeType: "MERGE_ALL" } });
    req.push({
      updateCells: {
        start: { sheetId, rowIndex: row, columnIndex: 17 },
        rows: [{ values: [{ userEnteredValue: { stringValue: text } }] }],
        fields: "userEnteredValue",
      },
    });
  }
  req.push({
    updateCells: {
      start: { sheetId, rowIndex: 3, columnIndex: 17 },
      rows: [
        {
          values: ["Customer", "Bag", "Items", "Balance due"].map((stringValue) => ({
            userEnteredValue: { stringValue },
          })),
        },
      ],
      fields: "userEnteredValue",
    },
  });
  const formula = `=IFNA(LET(queue,FILTER(HSTACK(${bags}!C2:C,${bags}!A2:A,${bags}!F2:F),${bags}!H2:H="Ready to Ship",${bags}!A2:A<>""),people,CHOOSECOLS(queue,1),numbers,CHOOSECOLS(queue,2),items,MAP(numbers,LAMBDA(bag,SUMIF(${claims}!A2:A,bag,${claims}!E2:E))),SORT(HSTACK(people,numbers,items,CHOOSECOLS(queue,3)),1,TRUE)),"No bags ready to ship.")`;
  req.push({
    updateCells: {
      start: { sheetId, rowIndex: 4, columnIndex: 17 },
      rows: [{ values: [{ userEnteredValue: { formulaValue: formula } }] }],
      fields: "userEnteredValue",
    },
  });
  for (const [lo, hi, bg, fg, size, bold] of [
    [0, 1, { red: 0.357, green: 0.247, blue: 0.525 }, { red: 1, green: 1, blue: 1 }, 17, true],
    [
      1,
      2,
      { red: 0.94, green: 0.91, blue: 0.98 },
      { red: 0.15, green: 0.11, blue: 0.22 },
      10,
      false,
    ],
    [3, 4, { red: 0.357, green: 0.247, blue: 0.525 }, { red: 1, green: 1, blue: 1 }, 11, true],
  ]) {
    req.push({
      repeatCell: {
        range: r(lo, hi, 17, 21),
        cell: {
          userEnteredFormat: {
            backgroundColor: bg,
            textFormat: { fontFamily: "Arial", fontSize: size, foregroundColor: fg, bold },
            verticalAlignment: "MIDDLE",
            wrapStrategy: "WRAP",
            padding: { top: 4, bottom: 4, left: 8, right: 8 },
          },
        },
        fields: "userEnteredFormat",
      },
    });
  }
  for (const [i, width] of [180, 60, 65, 100].entries())
    req.push({
      updateDimensionProperties: {
        range: { sheetId, dimension: "COLUMNS", startIndex: 17 + i, endIndex: 18 + i },
        properties: { pixelSize: width },
        fields: "pixelSize",
      },
    });
  req.push({
    repeatCell: {
      range: r(4, 300, 20, 21),
      cell: {
        userEnteredFormat: {
          numberFormat: { type: "CURRENCY", pattern: '"$"#,##0.00;-"$"#,##0.00' },
        },
      },
      fields: "userEnteredFormat.numberFormat",
    },
  });
  return req;
};
const readyFormula = (bags, claims) =>
  `=IF(COUNTIFS(${bags}!H2:H,"Ready to Ship",${bags}!A2:A,"<>")=0,"No bags ready to ship.",LET(queue,FILTER(HSTACK(ARRAYFORMULA(IF(${bags}!C2:C<>"",${bags}!C2:C,IF(${bags}!B2:B<>"",${bags}!B2:B,"Unassigned"))),${bags}!A2:A,${bags}!F2:F),${bags}!H2:H="Ready to Ship",${bags}!A2:A<>""),people,CHOOSECOLS(queue,1),numbers,CHOOSECOLS(queue,2),items,MAP(numbers,LAMBDA(bag,SUMIF(${claims}!A2:A,bag,${claims}!E2:E))),SORT(HSTACK(people,numbers,items,CHOOSECOLS(queue,3)),1,TRUE)))`;

// Update the existing bag-based portal while retaining its formatting and dropdown.
const formulas = [
  {
    i: 1,
    j: 7,
    f: '=IFNA(LET(ready,FILTER(HSTACK(Bags!A2:A,IF(Bags!C2:C<>"",Bags!C2:C,IF(Bags!B2:B<>"",Bags!B2:B,"Unassigned")),Bags!L2:L,Bags!K2:K),Bags!L2:L<>"",Bags!H2:H="Ready to Ship",Bags!A2:A<>""),sorted,SORT(ready,1,TRUE),bagNum,CHOOSECOLS(sorted,1),cust,CHOOSECOLS(sorted,2),shipId,CHOOSECOLS(sorted,3),custId,CHOOSECOLS(sorted,4),label,MAP(bagNum,cust,LAMBDA(b,c,"Bag "&b&" · "&c)),HSTACK(label,bagNum,cust,shipId,custId)),"")',
  },
  {
    i: 1,
    j: 16,
    f: '=IF(B4="","",XLOOKUP(B4,H2:H,I2:I,""))',
  },
  {
    i: 2,
    j: 16,
    f: '=IF(Q2="","",XLOOKUP(B4,H2:H,K2:K,""))',
  },
  {
    i: 3,
    j: 16,
    f: '=IF(Q2="","",XLOOKUP(B4,H2:H,L2:L,""))',
  },
  {
    i: 4,
    j: 1,
    f: '=IF(Q2="","",LET(cid,Q4,bag,Q2,cFirst,XLOOKUP(cid,Customers!H:H,Customers!B:B,""),cLast,XLOOKUP(cid,Customers!H:H,Customers!C:C,""),cName,TRIM(cFirst&" "&cLast),cTag,TRIM(XLOOKUP(cid,Customers!H:H,Customers!D:D,"")),bName,TRIM(XLOOKUP(bag,Bags!A:A,Bags!C:C,"")),bTag,TRIM(XLOOKUP(bag,Bags!A:A,Bags!B:B,"")),displayName,IF(cName<>"",cName,IF(bName<>"",bName,IF(cTag<>"",cTag,bTag))),displayTag,IF(cTag<>"",cTag,bTag),IF(displayName="","Unknown Customer",displayName&IF(AND(displayTag<>"",displayTag<>displayName)," · "&displayTag,""))))',
  },
  {
    i: 4,
    j: 16,
    f: '=IF(Q2="","",XLOOKUP(B4,H2:H,J2:J,""))',
  },
  {
    i: 5,
    j: 1,
    f: '=IF(Q2="","",LET(em,TRIM(XLOOKUP(Q4,Customers!H:H,Customers!G:G,"")),IF(em<>"",em,"Not on file")))',
  },
  {
    i: 6,
    j: 1,
    f: '=IF(Q2="","",LET(addr,TRIM(XLOOKUP(Q4,Customers!H:H,Customers!E:E,"")),IF(addr<>"",addr,"Not on file")))',
  },
  {
    i: 8,
    j: 1,
    f: '=IF(Q2="","",SUM(F13:F))',
  },
  {
    i: 8,
    j: 3,
    f: '=IF(OR(Q2="",F9=""),"",ROUND(F9-B9,2))',
  },
  {
    i: 8,
    j: 5,
    f: '=IF(Q2="","",IFNA(N(XLOOKUP(Q2,Bags!A2:A,Bags!D2:D,0)),""))',
  },
  {
    i: 9,
    j: 1,
    f: '=IF(Q2="","",IFNA(N(XLOOKUP(Q2,Bags!A2:A,Bags!E2:E,0)),""))',
  },
  {
    i: 9,
    j: 3,
    f: '=IF(Q2="","",IFNA(N(XLOOKUP(Q2,Bags!A2:A,Bags!F2:F,0)),""))',
  },
  {
    i: 9,
    j: 5,
    f: '=IF(Q2="","",IFNA(XLOOKUP(Q2,Bags!A2:A,Bags!H2:H,""),""))',
  },
  {
    i: 12,
    j: 0,
    f: '=IF(Q2="","",IFNA(FILTER(HSTACK(Claims!G2:G,Claims!B2:B,ARRAYFORMULA(IF(LOWER(TRIM(Claims!C2:C))="hold","Packing list incomplete — older items need verification",Claims!C2:C)),Claims!D2:F),ARRAYFORMULA(TO_TEXT(Claims!A2:A)=TO_TEXT(Q2)),Claims!C2:C<>""),{"No itemized claims on file.","","","","",""}))',
  },
];
export function buildCurrentBagPortalUpdates(sheetId, { bags = "Bags", claims = "Claims" } = {}) {
  const customerHeaders = {
    B: "First Name",
    C: "Last Name",
    D: "TikTok Handle",
    E: "Shipping Address",
    G: "Email",
    H: "Customer ID",
  };
  const tab = (name) => "'" + name.replaceAll("'", "''") + "'!";
  const sourceFormulas = formulas.map(({ i, j, f }) => ({
    i,
    j,
    f: f
      .replace(/Bags!|Claims!/g, (source) => tab(source === "Bags!" ? bags : claims))
      .replace(
        /Customers!([BCDEGH]):\1/g,
        (_, column) => `INDEX(Customers!A:H,0,MATCH("${customerHeaders[column]}",Customers!1:1,0))`,
      ),
  }));
  const requests = [
    ...sourceFormulas.map(({ i, j, f }) => [i, j, { formulaValue: f }]),
    [
      1,
      0,
      { stringValue: "Choose a ready-to-ship bag to view customer details and packing list." },
    ],
  ].map(([rowIndex, columnIndex, userEnteredValue]) => ({
    updateCells: {
      start: { sheetId, rowIndex, columnIndex },
      rows: [{ values: [{ userEnteredValue }] }],
      fields: "userEnteredValue",
    },
  }));
  requests.push({
    setDataValidation: {
      range: { sheetId, startRowIndex: 3, endRowIndex: 4, startColumnIndex: 1, endColumnIndex: 2 },
      rule: {
        condition: {
          type: "ONE_OF_RANGE",
          values: [{ userEnteredValue: "='Shipment Portal'!$H$2:$H" }],
        },
        strict: true,
        showCustomUi: true,
      },
    },
  });
  return requests;
}

export function buildShipmentDetailsRequests(
  sheetId,
  title = "Shipment Details",
  sources = ["Customers", "Bags", "Claims", "Bag History", "Claim History"],
) {
  const requests = detailsRequests(sheetId, title, sources);
  const quote = (name) => "'" + name.replaceAll("'", "''") + "'";
  const bags = quote(sources[1]);
  const claims = quote(sources[2]);
  const ready = readyRequests(sheetId, bags, claims);
  const queueCell = ready.find(
    (request) => request.updateCells?.rows?.[0]?.values?.[0]?.userEnteredValue?.formulaValue,
  );
  queueCell.updateCells.rows[0].values[0].userEnteredValue.formulaValue = readyFormula(
    bags,
    claims,
  );
  return requests.concat(ready, [
    {
      addConditionalFormatRule: {
        index: 0,
        rule: {
          ranges: [
            {
              sheetId,
              startRowIndex: 10,
              endRowIndex: 2200,
              startColumnIndex: 0,
              endColumnIndex: 6,
            },
          ],
          booleanRule: {
            condition: {
              type: "CUSTOM_FORMULA",
              values: [{ userEnteredValue: '=AND($C11<>"",ISEVEN(ROW()))' }],
            },
            format: { backgroundColor: { red: 0.972, green: 0.961, blue: 0.987 } },
          },
        },
      },
    },
  ]);
}
