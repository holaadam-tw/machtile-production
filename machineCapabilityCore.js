(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.MachTileMachineCapabilityCore = api;
})(typeof window !== "undefined" ? window : globalThis, function () {
  const BOOLEAN_KEYS = Object.freeze([
    "command_enabled", "claim_enabled", "multi_station", "close_enabled",
    "short_completion", "close_short_guard", "standard_finish_flow", "paused_resume",
    "sticky_card_pick", "hmc_all_orders", "hmc_daily_start", "report_enabled",
    "field_report_blocked", "takeover", "pick_start",
  ]);
  const GROUP_KEYS = Object.freeze(["batch_group", "wall_group"]);

  function code(value) { return String(value || "").trim().toUpperCase(); }
  function listed(list, machineCode) {
    const wanted = code(machineCode);
    const values = Array.isArray(list) ? list : list === null || list === undefined ? [] : [list];
    return values.some((item) => code(item) === wanted || String(item).trim() === "*");
  }
  function machineCode(machine) {
    return code(machine?.code || machine?.machine_code || machine?.machineCode || machine?.name);
  }
  function capabilities(machine) {
    return machine?.capabilities && typeof machine.capabilities === "object" && !Array.isArray(machine.capabilities)
      ? machine.capabilities : {};
  }
  function findMachine(machines, wanted) {
    const normalized = code(wanted);
    return (Array.isArray(machines) ? machines : []).find((machine) => machineCode(machine) === normalized) || null;
  }
  function booleanValue(machine, key) {
    const value = capabilities(machine)[key];
    return typeof value === "boolean" ? value : null;
  }
  function enabled({ machines, machineCode: wanted, key, fallback }) {
    const override = booleanValue(findMachine(machines, wanted), key);
    return override === null ? listed(fallback, wanted) : override;
  }
  function effectiveList({ machines, key, fallback }) {
    const legacy = Array.isArray(fallback) ? fallback.slice() : fallback === null || fallback === undefined ? [] : [fallback];
    const knownCodes = (Array.isArray(machines) ? machines : []).map(machineCode).filter(Boolean);
    const candidates = [...new Set([...legacy.filter((item) => String(item).trim() !== "*").map(code), ...knownCodes])];
    if (legacy.some((item) => String(item).trim() === "*")) candidates.push("*");
    return candidates.filter((item) => item === "*" || enabled({ machines, machineCode: item, key, fallback: legacy }));
  }
  function groupForMachine({ machines, machineCode: wanted, key, fallbackGroups }) {
    const machine = findMachine(machines, wanted);
    const value = capabilities(machine)[key];
    if (typeof value === "string" && value.trim()) return value.trim();
    const groups = fallbackGroups && typeof fallbackGroups === "object" ? fallbackGroups : {};
    return Object.keys(groups).find((group) => listed(groups[group], wanted)) || null;
  }
  function groupCodes({ machines, key, group, fallbackGroups }) {
    const fallback = Array.isArray(fallbackGroups?.[group]) ? fallbackGroups[group] : [];
    const knownCodes = (Array.isArray(machines) ? machines : []).map(machineCode).filter(Boolean);
    const candidates = [...new Set([...fallback.map(code), ...knownCodes])];
    return candidates.filter((wanted) => groupForMachine({ machines, machineCode: wanted, key, fallbackGroups }) === group);
  }
  const LEGACY_COMPARE_FIELDS = Object.freeze([
    "station_mode", "report_mode", "close_enabled", "claim_next_enabled",
    "replace_stopped_enabled", "dispatch_pool_enabled", "enabled",
  ]);
  const FIELDS = LEGACY_COMPARE_FIELDS;
  function classifySnapshot(payload) {
    if (payload?.error) return { status: "error", machines: [] };
    if (!payload || !Array.isArray(payload.machines) || payload.machines.length === 0) return { status: "no_snapshot", machines: [] };
    return { status: payload.stale === true ? "stale" : "ready", machines: payload.machines };
  }
  function missingMachine(payload, wanted) {
    return !classifySnapshot(payload).machines.some((machine) => machineCode(machine) === code(wanted));
  }
  function legacyValues(config, wanted) {
    return {
      station_mode: listed(config.multiStationMachines, wanted) ? "multi" : "single",
      report_mode: config.enableStationReport === true && listed(config.stationReportMachines, wanted) ? "smart" : "field",
      close_enabled: config.enableFinishClose === true && listed(config.finishCloseMachines, wanted),
      claim_next_enabled: config.enableFinishClaimStartCombo === true && listed(config.finishClaimStartComboMachines, wanted),
      replace_stopped_enabled: listed(config.dispatchPoolMachines, wanted),
      dispatch_pool_enabled: listed(config.dispatchPoolMachines, wanted),
      enabled: listed(config.stationCommandMachines, wanted),
    };
  }
  function compare(config, payload) {
    const machines = payload?.error || !Array.isArray(payload?.machines) ? [] : payload.machines;
    const status = payload?.error ? "error" : machines.length === 0 ? "no_snapshot" : payload.stale === true ? "stale" : "ready";
    const mismatches = [];
    machines.forEach((machine) => {
      const wanted = machineCode(machine);
      const legacy = legacyValues(config || {}, wanted);
      LEGACY_COMPARE_FIELDS.forEach((field) => {
        if (machine[field] !== legacy[field]) mismatches.push({ machineCode: wanted, field, legacy: legacy[field], capability: machine[field] });
      });
    });
    return { status, mismatches, machines: machines.length };
  }
  return { BOOLEAN_KEYS, GROUP_KEYS, FIELDS, code, listed, machineCode, capabilities, findMachine, enabled, effectiveList,
    groupForMachine, groupCodes, classifySnapshot, missingMachine, legacyValues, compare };
});
