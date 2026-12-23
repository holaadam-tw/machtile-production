const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const core = require("./machineCapabilityCore.js");

const sandbox = { window: {} };
vm.runInNewContext(fs.readFileSync("./config.js", "utf8"), sandbox);
const config = sandbox.window.MACHTILE_CONFIG;

const mapping = {
  command_enabled: "stationCommandMachines",
  claim_enabled: "dispatchPoolMachines",
  multi_station: "multiStationMachines",
  close_enabled: "finishCloseMachines",
  short_completion: "shortCompletionMachines",
  close_short_guard: "closeShortGuardMachines",
  standard_finish_flow: "standardFinishFlowMachines",
  paused_resume: "pausedResumeMachines",
  sticky_card_pick: "stickyCardPickMachines",
  hmc_all_orders: "hmcAllOrdersMachines",
  hmc_daily_start: "hmcDailyStartMachines",
  report_enabled: "stationReportMachines",
  field_report_blocked: "fieldReportBlockedMachines",
};

const allCodes = [...new Set(Object.values(mapping).flatMap((name) => config[name] || []))].sort();
const mastersWithoutCapabilities = allCodes.map((code) => ({ code, capabilities: {} }));

for (const [key, listName] of Object.entries(mapping)) {
  const actual = core.effectiveList({ machines: mastersWithoutCapabilities, key, fallback: config[listName] });
  assert.equal(JSON.stringify(actual), JSON.stringify(config[listName]), `${listName} must be bit-for-bit identical when capabilities are missing`);
}

for (const [key, listName] of Object.entries({
  sticky_card_pick: "stickyCardPickMachines",
  hmc_all_orders: "hmcAllOrdersMachines",
  hmc_daily_start: "hmcDailyStartMachines",
})) {
  const legacyOn = config[listName][0];
  assert.equal(core.enabled({ machines: [{ code: legacyOn, capabilities: { [key]: false } }], machineCode: legacyOn, key, fallback: config[listName] }), false, `${key}=false must disable a configured machine`);
  assert.equal(core.enabled({ machines: [{ code: "Z99", capabilities: { [key]: true } }], machineCode: "Z99", key, fallback: config[listName] }), true, `${key}=true must enable a new machine`);
  assert.equal(core.enabled({ machines: [{ code: "Z98", capabilities: {} }], machineCode: "Z98", key, fallback: config[listName] }), false, `${key} missing on a new machine must fail closed`);
}

assert.equal(core.enabled({ machines: [{ code: "B01", capabilities: {} }], machineCode: "B01", key: "hmc_daily_start", fallback: config.hmcDailyStartMachines }), false, "B01 remains excluded from daily start");
assert.equal(core.enabled({ machines: [{ code: "B02", capabilities: {} }], machineCode: "B02", key: "hmc_daily_start", fallback: config.hmcDailyStartMachines }), false, "B02 remains excluded from daily start");

console.log(`PASS L-040a fail-closed: ${Object.keys(mapping).length} lists preserve config; 3 HMC capabilities cover true/false/missing`);
