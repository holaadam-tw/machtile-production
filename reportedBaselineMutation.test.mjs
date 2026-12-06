import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const coreSource = await readFile(new URL("./stationReportCore.js", import.meta.url), "utf8");
const appSource = await readFile(new URL("./app.js", import.meta.url), "utf8");
const uuid = "22222222-2222-4222-8222-222222222222";
const input = { machineCode: "A04", expectedOrderNo: "WO-1", expectedIndexSn: 2, expectedPartNo: "P-1",
  manufactureIiId: "MII-1", expectedSimulationId: "SIM-1", goodQty: 2, failQty: 0, failReasonCode: null,
  sendReportedBaseline: true, expectedReportedGood: 7, expectedReportedFail: 1 };

function load(mutated) {
  const module = { exports: {} };
  vm.runInNewContext(mutated, { module, exports: module.exports, require, console, setTimeout, clearTimeout });
  return module.exports;
}
function coreContract(source) {
  const core = load(source);
  const args = core.buildSubmitArgs(input, uuid, false);
  assert.equal(args.p_expected_reported_good, 7);
  assert.equal(args.p_expected_reported_fail, 1);
  assert.equal(core.resultCard({ command_type: "report", status: "rejected", reject_code: "REPORTED_BASELINE_CHANGED" }).kind, "baseline-changed");
}
function appWiringContract(source) {
  assert.match(source, /\.\.\.machtileReportedBaselineFields\(order, flow\)/);
  assert.match(source, /if \(options\.background\) machtileSetStationReportBackgroundStatus\(machtileTranslate\("reported_baseline_changed"\), \{ error: true \}\)/);
}

test("mutation: dropping reported fail from final payload is killed", () => {
  assert.throws(() => coreContract(coreSource.replace("args.p_expected_reported_fail = fail;", "// mutant dropped fail")));
});
test("mutation: treating baseline drift as an ordinary rejection is killed", () => {
  assert.throws(() => coreContract(coreSource.replace('row.reject_code === "REPORTED_BASELINE_CHANGED"', 'row.reject_code === "MUTATED_CODE"')));
});
test("mutation: final wiring dropping the flow baseline is killed", () => {
  assert.throws(() => appWiringContract(appSource.replace("...machtileReportedBaselineFields(order, flow)", "...{}")));
});
test("mutation: background baseline rejection becoming invisible is killed", () => {
  assert.throws(() => appWiringContract(appSource.replace('if (options.background) machtileSetStationReportBackgroundStatus(machtileTranslate("reported_baseline_changed"), { error: true });', "// mutant hid background failure")));
});
