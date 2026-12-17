import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import vm from "node:vm";

const source = fs.readFileSync(new URL("./app.js", import.meta.url), "utf8");

function declaration(name) {
  const start = source.search(new RegExp(`(?:async\\s+)?function\\s+${name}\\s*\\(`));
  assert.notEqual(start, -1, `${name} must exist`);
  const open = source.indexOf("{", start);
  let depth = 0;
  for (let i = open; i < source.length; i += 1) {
    if (source[i] === "{") depth += 1;
    else if (source[i] === "}" && --depth === 0) return source.slice(start, i + 1);
  }
  throw new Error(`unterminated ${name}`);
}

test("first failure retries after 1s and succeeds without a background timer", async () => {
  const timers = [];
  let attempts = 0;
  const context = {
    state: { cardProcessError: "failed", assignedCardOrders: null },
    MACHTILE_CARD_PROCESS_RETRY_DELAYS_MS: [1000, 3000], MACHTILE_CARD_PROCESS_BACKGROUND_RETRY_MS: 30000,
    machtileCardProcessRetry: { running: false, timer: null, generation: 0 },
    setTimeout: (fn, ms) => { timers.push(ms); fn(); return timers.length; }, clearTimeout: () => {},
    machtileLoadAssignedCardProcesses: async () => {
      attempts += 1;
      if (attempts === 1) throw new Error("first retry failed");
      context.state.cardProcessError = "";
      context.state.assignedCardOrders = [{ processId: "p5" }];
    },
    machtileRefreshCardSections: () => {},
    machtileRebindOpenReportAfterProcessRecovery: () => {},
    console,
  };
  vm.runInNewContext(`${declaration("machtileRetryAssignedCardProcesses")}; this.run = machtileRetryAssignedCardProcesses;`, context);
  await context.run();
  assert.deepEqual(timers, [1000, 3000]);
  assert.equal(attempts, 2);
});

test("two failures recover on the single 30s background retry", async () => {
  const timers = [];
  let attempts = 0;
  const context = {
    state: { cardProcessError: "failed", assignedCardOrders: null, workOrders: [] },
    MACHTILE_CARD_PROCESS_RETRY_DELAYS_MS: [1000, 3000], MACHTILE_CARD_PROCESS_BACKGROUND_RETRY_MS: 30000,
    machtileCardProcessRetry: { running: false, timer: null, generation: 0 },
    setTimeout: (fn, ms) => { timers.push(ms); fn(); return timers.length; }, clearTimeout: () => {},
    machtileLoadAssignedCardProcesses: async (stage) => {
      attempts += 1;
      if (attempts < 3) throw new Error("still unavailable");
      stage.assignedCardOrders = [{ processId: "p5" }]; stage.cardProcessReadAt = 9;
    },
    machtileRefreshCardSections: () => {}, machtileRebindOpenReportAfterProcessRecovery: () => {}, console,
  };
  vm.runInNewContext(`${declaration("machtileRetryAssignedCardProcesses")}; this.run = machtileRetryAssignedCardProcesses;`, context);
  await Promise.all([context.run(), context.run()]);
  assert.deepEqual(timers, [1000, 3000, 30000]);
  assert.equal(attempts, 3);
  assert.equal(context.state.cardProcessError, "");
});

test("warning and cloud-only gate apply only to affected machines", () => {
  const context = {
    config: { stickyCardPickMachines: ["B03"] },
    state: { source: "supabase", cardProcessError: "failed", assignedCardOrders: null },
    navigator: { onLine: true },
    machtileStickyPickEnabled: (code) => code === "B03", machtileStickyBindEnabled: (code) => code === "B03",
  };
  vm.runInNewContext(`${declaration("machtileStepListAffectedMachine")}; ${declaration("machtileStepListCloudOnlyBlocked")}; this.affected=machtileStepListAffectedMachine; this.blocked=machtileStepListCloudOnlyBlocked;`, context);
  assert.equal(context.affected("A01"), true);
  assert.equal(context.affected("B03"), true);
  assert.equal(context.affected("C01"), false);
  assert.equal(context.blocked("A01", "workStart"), true);
  assert.equal(context.blocked("B03", "abnormal"), true);
  assert.equal(context.blocked("B03", "afternoonCheck"), true);
  assert.equal(context.blocked("B03", "noon"), false);
  context.navigator.onLine = false;
  assert.equal(context.blocked("A01", "workStart"), false);
});

test("recovery that finds a changed step keeps the old binding and blocks submit", () => {
  const input = { value: "77" };
  const rebound = { processId: "p5", stationStep: 5, machine: "A01" };
  const context = {
    machtileReportSheetOpenToken: "sheet",
    selectedOrder: { processId: "p3", stationStep: 3, machine: "A01" },
    machtileSingleStationReportState: { machineCode: "A01", processId: "p3" },
    machtileReportStaleProcessId: "p3", machtileReportStaleUnread: true,
    machtileStickyPickEnabled: () => false, machtileStickyBindEnabled: () => false, machtileCardActiveCore: null, machtileStickyReportOpenKey: null,
    document: { getElementById: (id) => id === "completedQty" ? input : null },
    machtileLatheStepOrder: () => rebound,
    machtileUpdateReportStepListWarning: () => {},
  };
  vm.runInNewContext(`${declaration("machtileRebindOpenReportAfterProcessRecovery")}; this.run=machtileRebindOpenReportAfterProcessRecovery;`, context);
  context.run();
  assert.equal(context.selectedOrder.processId, "p3");
  assert.equal(context.machtileSingleStationReportState.processId, "p3");
  assert.equal(context.machtileReportStaleProcessId, "p3");
  assert.equal(context.machtileReportStaleUnread, false);
  assert.equal(input.value, "77");
});

for (const outcome of ["resolve", "reject"]) {
  test(`department clear during an in-flight retry: late ${outcome} writes nothing and stops retrying`, async () => {
    let settle; let attempts = 0; let refreshed = 0; const cleared = [];
    const context = {
      state: { cardProcessError: "failed", assignedCardOrders: null, workOrders: [] },
      MACHTILE_CARD_PROCESS_RETRY_DELAYS_MS: [1000, 3000], MACHTILE_CARD_PROCESS_BACKGROUND_RETRY_MS: 30000,
      machtileCardProcessRetry: { running: false, timer: null, generation: 0 },
      setTimeout: (fn) => { fn(); return 7; }, clearTimeout: (id) => cleared.push(id),
      machtileLoadAssignedCardProcesses: (stage) => new Promise((resolve, reject) => {
        attempts += 1;
        settle = () => { stage.assignedCardOrders = [{ processId: "old-department" }]; outcome === "resolve" ? resolve() : reject(new Error("late")); };
      }),
      machtileRefreshCardSections: () => { refreshed += 1; }, machtileRebindOpenReportAfterProcessRecovery: () => {},
      console: { warn() {} },
    };
    vm.runInNewContext(`${declaration("machtileCancelCardProcessRetry")}; ${declaration("machtileRetryAssignedCardProcesses")}; this.run = machtileRetryAssignedCardProcesses; this.cancel = machtileCancelCardProcessRetry;`, context);
    const done = context.run();
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(attempts, 1);
    context.cancel();
    context.state.assignedCardOrders = null; context.state.cardProcessError = "new department failed";
    settle();
    await done;
    assert.equal(context.state.assignedCardOrders, null);
    assert.equal(context.state.cardProcessError, "new department failed");
    assert.equal(refreshed, 0);
    assert.equal(attempts, 1);
    assert.equal(context.machtileCardProcessRetry.running, false);
    assert.equal(cleared.length, 1);
  });
}

test("department clear cancels the card process retry", () => {
  assert.match(declaration("machtileClearDepartmentData"), /machtileCancelCardProcessRetry\(\)/);
});

test("recovery: opened step gone from the fresh list blocks even if the old snapshot still has it; still listed, own close, or unaffected machine does not", () => {
  const run = ({ machine = "A01", assigned = [], orders = [], ownClose = false }) => {
    const context = {
      machtileReportSheetOpenToken: "sheet", machtileReportStaleProcessId: "", machtileReportStaleUnread: true,
      selectedOrder: { id: "W", processId: "p3", machine },
      state: { assignedCardOrders: assigned, workOrders: orders },
      machtileLatheStepOrder: () => null, machtileOwnCloseApplied: () => ownClose,
      machtileStickyPickEnabled: (code) => code === "B03", machtileStickyBindEnabled: (code) => code === "B03", machtileUpdateReportStepListWarning: () => {},
    };
    vm.runInNewContext(`${declaration("machtileStepListAffectedMachine")}; ${declaration("machtileRebindOpenReportAfterProcessRecovery")}; machtileRebindOpenReportAfterProcessRecovery();`, context);
    return context.machtileReportStaleProcessId;
  };
  assert.equal(run({}), "p3");
  assert.equal(run({ machine: "B03" }), "p3");
  assert.equal(run({ assigned: [{ processId: "p3", machine: "A02" }] }), "p3");
  assert.equal(run({ assigned: [{ processId: "p3", machine: "A01", offStation: true }] }), "p3");
  assert.equal(run({ orders: [{ processId: "p3", machine: "A01" }] }), "p3");
  assert.equal(run({ assigned: [{ processId: "p3", machine: "A02" }], orders: [{ processId: "p3", machine: "A01" }] }), "p3");
  assert.equal(run({ assigned: [{ processId: "p3", machine: "A01" }] }), "");
  assert.equal(run({ ownClose: true }), "");
  assert.equal(run({ machine: "C01" }), "");
});

test("closing the sheet keeps an unconfirmed final report (no new uuid), but still clears previews and known rejections", () => {
  const run = (flow, kind = null) => {
    const context = {
      flow: { singleReport: true, phase: "blocked", preview: null, result: kind ? { kind } : null, error: "x", ...flow },
      machtileReportSheetOpenToken: "", machtileSingleStationReportState: { machineCode: "" },
      machtileStickyPickEnabled: () => true, machtileStickyBindEnabled: () => true, machtileBatchRow: () => ({}), machtileStationReportFlowBusy: () => false,
      machtileStationReportResultCard: (row) => ({ kind: row.kind }),
    };
    context.machtileStationReportState = () => context.flow;
    vm.runInNewContext(`${declaration("machtileSimpleReportFinalUncertain")}; ${declaration("machtileReleaseClosedSinglePreview")}; machtileReleaseClosedSinglePreview("B03");`, context);
    return context.flow.args?.p_command_uuid || "";
  };
  assert.equal(run({ args: { p_preview: false, p_command_uuid: "u1" } }), "u1");
  assert.equal(run({ args: { p_preview: false, p_command_uuid: "u1" } }, "applied"), "u1");
  assert.equal(run({ args: { p_preview: false, p_command_uuid: "u1" } }, "hard"), "");
  assert.equal(run({ args: { p_preview: true, p_command_uuid: "u1" } }), "");
  assert.equal(run({ phase: "previewed", args: { p_preview: true, p_command_uuid: "u1" } }), "");
});

test("picking another card clears every batch input of the previous order; opening or closing the sheet resets the unread flag", () => {
  assert.match(declaration("machtileSetCardPick"), /good: "", legacyGood: null, bad: "", defectOpen: false, selected: false, finished: false, failReasonCode: "", reportNote: "", result: null/);
  for (const head of ["function openReport(", "function closeReport("]) {
    const start = source.indexOf(head);
    assert.match(source.slice(start, source.indexOf("\n}", start)), /machtileReportStaleUnread = false;/);
  }
});
