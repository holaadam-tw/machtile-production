"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const batch = require("./batchReportCore.js");
const tv = require("./tvWallCore.js");

const currentCodes = Object.freeze([
  ...["A01", "A02", "A03", "A04", "A05"],
  ...["B01", "B02", "B03", "B04", "B05", "B06", "B07"],
]);
const fullCatalog = currentCodes.map((machine_code, display_order) => ({
  machine_code,
  machine_type: machine_code.startsWith("A") ? "lathe" : "mill",
  department_name: "製造一課",
  status: "idle",
  display_order,
}));
const machinesByCode = (codes) => new Map(codes.map((code) => [code, { code, found: true, order: null, processIds: [] }]));
const tvCodes = (machineCatalog, available = currentCodes) => tv.buildModel({
  machinesByCode: machinesByCode(available), machineCatalog, nowMs: Date.parse("2026-10-03T13:30:00+08:00"),
}).lines.map((line) => line.machines.map((machine) => machine.code));

test("empty catalog and bad status fall back to current groups", () => {
  assert.deepEqual(batch.groupFor("lathe", null, []).machines, batch.GROUPS.lathe.machines);
  assert.deepEqual(batch.groupFor("mill", null, [{ machine_code: "B03", machine_type: "mill", status: "broken" }]).machines, batch.GROUPS.mill.machines);
  assert.deepEqual(tvCodes([]), [["A01", "A02", "A03", "A04", "A05"], ["B01", "B02", "B03", "B04", "B05", "B06", "B07"]]);
  assert.deepEqual(tvCodes([{ machine_code: "B03", machine_type: "mill", status: "broken" }]), [["A01", "A02", "A03", "A04", "A05"], ["B01", "B02", "B03", "B04", "B05", "B06", "B07"]]);
});

test("machine_type wins conflicts, department is fallback, and an untyped row is unclassified", () => {
  const catalog = [
    { machine_code: "X01", machine_type: "lathe", department_name: "製造一課", status: "idle" },
    { machine_code: "X02", machine_type: "", department_name: "車床", status: "idle" },
    { machine_code: "X03", machine_type: "", department_name: "", status: "idle" },
  ];
  assert.deepEqual(batch.catalogGroups(catalog), { lathe: ["X01", "X02"], mill: [] });
  assert.deepEqual(tv.linesFromCatalog(catalog).map((line) => line.codes), [["X01", "X02"], []]);
});

test("B07 appears only when availableCodes or machinesByCode contains it", () => {
  assert.deepEqual(batch.groupFor("mill", ["B03", "B04", "B05", "B06"], fullCatalog).machines, ["B03", "B04", "B05", "B06"]);
  assert.deepEqual(batch.groupFor("mill", ["B03", "B04", "B05", "B06", "B07"], fullCatalog).machines, ["B03", "B04", "B05", "B06", "B07"]);
  assert.deepEqual(tvCodes(fullCatalog, currentCodes.filter((code) => code !== "B07"))[1], ["B01", "B02", "B03", "B04", "B05", "B06"]);
  assert.deepEqual(tvCodes(fullCatalog, currentCodes)[1], ["B01", "B02", "B03", "B04", "B05", "B06", "B07"]);
});

test("type-complete 12-machine catalog preserves each current hard-coded membership", () => {
  assert.deepEqual(batch.groupFor("lathe", currentCodes, fullCatalog).machines, batch.GROUPS.lathe.machines);
  assert.deepEqual(batch.groupFor("mill", currentCodes, fullCatalog).machines, batch.GROUPS.mill.machines);
  assert.deepEqual(tv.linesFromCatalog(fullCatalog).map((line) => line.codes), tv.LINES.map((line) => line.codes));
});
