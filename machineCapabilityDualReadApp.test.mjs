import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";
import capabilityCore from "./machineCapabilityCore.js";

const source = await readFile(new URL("./app.js", import.meta.url), "utf8");
const start = source.indexOf("function normalizeMachineMaster");
const end = source.indexOf("const machtileDeferredLoadState", start);
assert.ok(start >= 0 && end > start, "app capability integration slice exists");
const integration = source.slice(start, end);

function makeContext(enabled) {
  const requests = [];
  const legacy = ["A01"];
  const state = { machineMasters: [], machines: [], workOrders: [] };
  const context = vm.createContext({
    Array, Map, Number, Promise, String,
    console: { warn() {} },
    config: { enableMachineCapabilityDualRead: enabled },
    state,
    window: { MachTileMachineCapabilityCore: capabilityCore },
    machtileDepartmentAccess: null,
    machtileStrictMode: () => false,
    machtileDepartmentUnrestricted: () => true,
    machtileMachinePermitted: () => true,
    machtileTranslate: String,
    supabaseFetch: async (path) => {
      requests.push(path);
      if (path.startsWith("v_machine_management_cards?")) {
        return [
          { machine_code: "A01", capabilities: { report_enabled: false } },
          { machine_code: "Z99", capabilities: { report_enabled: true } },
        ];
      }
      if (path === "machines?select=id,machine_code,capabilities") {
        return [
          { machine_code: "A01", capabilities: { report_enabled: false } },
          { machine_code: "Z99", capabilities: { report_enabled: true } },
        ];
      }
      throw new Error(`unexpected request: ${path}`);
    },
  });
  vm.runInContext(integration, context);
  return { context, legacy, requests, state };
}

const off = makeContext(false);
await vm.runInContext("machtileLoadMachineMasters()", off.context);
assert.equal(off.requests.filter((path) => path === "machines?select=id,machine_code,capabilities").length, 0,
  "flag off makes zero machine capability requests");
off.state.machineMasters = [
  { code: "A01", capabilities: { report_enabled: false } },
  { code: "Z99", capabilities: { report_enabled: true } },
];
off.context.legacy = off.legacy;
assert.equal(vm.runInContext("machtileCapabilityMachines('report_enabled', legacy) === legacy", off.context), true,
  "flag off returns the legacy list directly");
assert.equal(vm.runInContext("machtileCapabilityEnabled('report_enabled', 'A01', legacy)", off.context), true,
  "flag off ignores capability false for a legacy-enabled machine");
assert.equal(vm.runInContext("machtileCapabilityEnabled('report_enabled', 'Z99', legacy)", off.context), false,
  "flag off ignores capability true for a legacy-disabled machine");
off.context.legacyWildcard = "*";
assert.equal(vm.runInContext("machtileCapabilityMachines('command_enabled', legacyWildcard)", off.context), "*",
  "flag off preserves a scalar legacy wildcard for station-command parsing");

const on = makeContext(true);
await vm.runInContext("machtileLoadMachineMasters()", on.context);
assert.equal(on.requests.filter((path) => path === "machines?select=id,machine_code,capabilities").length, 1,
  "flag on preserves the machine capability request");
on.context.legacy = on.legacy;
assert.deepEqual(Array.from(vm.runInContext("machtileCapabilityMachines('report_enabled', legacy)", on.context)), ["Z99"],
  "flag on preserves capability-derived effective lists");
assert.equal(vm.runInContext("machtileCapabilityEnabled('report_enabled', 'A01', legacy)", on.context), false,
  "flag on preserves capability false overrides");
assert.equal(vm.runInContext("machtileCapabilityEnabled('report_enabled', 'Z99', legacy)", on.context), true,
  "flag on preserves capability true overrides");

console.log("PASS app machine-capability dual-read off/on integration contract");
