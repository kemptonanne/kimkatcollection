import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const source = ["customer-ids", "customer-assignment", "shipment-close"]
  .map((file) => readFileSync(new URL(`../scripts/live/${file}.gs`, import.meta.url), "utf8"))
  .join("\n");
const fixture = `
const sally = { id: "sally-id", name: "Sally", handle: "", fields: {"First Name":"Sally"} };
const sarah = { id: "sarah-id", name: "Sarah Jones", handle: "sarah.j", fields: {
  "First Name":"Sarah", "Last Name":"Jones", "TikTok Handle":"@sarah.j", Email:"old@example.com"
}};
const directory = { entries:[sally, sarah], width:8, sheet:{getSheetId:()=>3},
 columns:{"Recorded At":0,"First Name":1,"Last Name":2,"TikTok Handle":3,
 "Shipping Address":4,Birthday:5,Email:6,"Customer ID":7}};
const response = (name, handle, fields={})=>({name, handle, fields});
`;
const evaluate = (code: string) => runInNewContext(source + fixture + code);

test("routes name-only signup and conflicting customer details to review", () => {
  expect(
    evaluate(`
[
  customerFormDecision_(directory, response("Sally Brown", "sally.b")),
  customerFormDecision_(directory, response("Sarah Jones", "sarah.j", {Email:"new@example.com"})),
  customerFormDecision_(directory, response("Sarah Jones", "sarah.j")).customer.id,
  customerFormDecision_(directory, response("Jo Lee", "jo.lee")).create,
]
`),
  ).toEqual([{ create: false }, {}, "sarah-id", true]);
});

test("assigns by stable ID and creates and assigns a name-only customer in one batch", () => {
  expect(
    evaluate(`
const result = [];
const book = {getId:()=>"test"};
const bags = {getSheetId:()=>1};
const Sheets = {Spreadsheets:{batchUpdate:batch=>result.push(batch.requests)}};
const Utilities = {getUuid:()=>"new-id"};
requireKimKatTracker_=()=>book;
trackerWorkingSheet_=()=>bags;
customerWriteLock_=callback=>callback();
customerBagTarget_=()=>({row:2,bag:"14",columns:{"Customer ID":10,"Customer Name":2,"TikTok Handle":1}});
customerDirectory_=()=>directory;
assignTrackerCustomer({row:2,bag:"14",id:"sarah-id"});
assignTrackerCustomer({row:2,bag:"14",first:"Sally"});
let rejected = false;
try { assignTrackerCustomer({row:2,bag:"17",first:"Sally"}); } catch { rejected = true; }
[
 rejected,
 result[0][0].updateCells.rows[0].values[0].userEnteredValue.stringValue,
 result[1][0].appendCells.rows[0].values[7].userEnteredValue.stringValue,
 result[1][1].updateCells.rows[0].values[0].userEnteredValue.stringValue,
]
`),
  ).toEqual([true, "sarah-id", "new-id", "new-id"]);
});

test("links a form to the existing Sally ID and fills missing contact fields", () => {
  expect(
    evaluate(`
let writes;
const Sheets = {Spreadsheets:{batchUpdate:batch=>{writes=batch.requests}}};
const book={getId:()=>"test"};
const sheet={getSheetId:()=>4};
customerFormWrites_(book,sheet,["Review Status","Linked Customer ID"],directory,
  {row:2,fields:{"TikTok Handle":"@sally.b",Email:"sally@example.com"}},sally,false,false);
writes.map(({updateCells:w}) => [
  w.start.sheetId, w.start.columnIndex, w.rows[0].values[0].userEnteredValue.stringValue,
]);
`),
  ).toEqual([
    [3, 3, "@sally.b"],
    [3, 6, "sally@example.com"],
    [4, 0, "Resolved"],
    [4, 1, "sally-id"],
  ]);
});

test("first claim creates a shipment for the assigned name-only customer", () => {
  expect(
    evaluate(`
const row = values => values.map(value => ({
  effectiveValue: shipmentRow_([value]).values[0].userEnteredValue,
}));
const snapshot = {
 Bags:{id:1,rows:[row(["Bag",...SHIPMENT_BAG_FIELDS]),
 row([14,"","Sally",10,0,10,"","Open","",false,"sally-id",""])]},
 Claims:{id:2,rows:[row(["Bag",...SHIPMENT_CLAIM_FIELDS]),row([14,"Maker","Ring",10,1,10,""])]},
 Customers:{id:3,rows:[row(["First Name","Last Name","TikTok Handle","Customer ID"]),
 row(["Sally","","","sally-id"]),row(["Sally","","@other","other-id"])]},
};
planNewShipments_(snapshot,{first:2,last:2},()=>"new-shipment").requests
 .map(({updateCells:w})=>w.rows[0].values[0].userEnteredValue.stringValue);
`),
  ).toEqual(["sally-id", "new-shipment", "Active"]);
});
