import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

const source = await readFile(new URL("./stationReportCore.js", import.meta.url), "utf8");
const uuid = "22222222-2222-4222-8222-222222222222";
const input = { machineCode: "A04", expectedOrderNo: "WO-1", expectedIndexSn: 2, expectedPartNo: "P-1",
  manufactureIiId: "MII-1", expectedSimulationId: "SIM-1", goodQty: 2, failQty: 0, failReasonCode: null,
  sendReportedBaseline: true, expectedReportedGood: 7, expectedReportedFail: 1 };

function load(mutated) {
  const module = { exports: {} };
  vm.runInNewContext(mutated, { module, exports: module.exports, require, console, setTimeout, clearTimeout });
  return module.exports;
}

function contract(core) {
  const args = core.buildSubmitArgs(input, uuid, false);
  assert.equal(args.p_expected_reported_good, 7);
  assert.equal(args.p_expected_reported_fail, 1);
  assert.equal(core.resultCard({ command_type: "report", status: "rejected", reject_code: "REPORTED_BASELINE_CHANGED" }).kind, "baseline-changed");
}

test("mutation: dropping reported fail from final payload is killed", () => {
  const mutant = source.replace("args.p_expected_reported_fail = fail;", "// mutant dropped fail");
  assert.throws(() => contract(load(mutant)));
});

test("mutation: treating baseline drift as an ordinary rejection is killed", () => {
  const mutant = source.replace('row.reject_code === "REPORTED_BASELINE_CHANGED"', 'row.reject_code === "MUTATED_CODE"');
  assert.throws(() => contract(load(mutant)));
});
