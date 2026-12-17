"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const src = require("node:fs").readFileSync(require("node:path").join(__dirname, "app.js"), "utf8").replace(/\r\n/g, "\n");
test("a machine whose smart-report setting was not loaded is never treated as disabled", () => {
  const expr = src.match(/const smartReportExplicitlyDisabled = ([\s\S]*?);\n/)[1].replace(/\/\/.*\n/g, "\n");
  const run = (machines, status = "loaded") => Function("smartReportAllowlisted", "machtileBatchState", "selectedOrder", `return ${expr};`)(
    true, { stationReportSettings: { status, machines } }, { machine: "A02" });
  assert.equal(run({ A01: true }), false);
  assert.equal(run({ A02: true }), false);
  assert.equal(run({ A02: false }, "unavailable"), false);
  assert.equal(run({ A02: false }), true);
});
