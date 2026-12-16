import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import vm from "node:vm";

const source = fs.readFileSync(new URL("./app.js", import.meta.url), "utf8");

function declaration(name) {
  const start = source.search(new RegExp(`(?:async\\s+)?function\\s+${name}\\s*\\(`));
  assert.notEqual(start, -1, `${name} must exist in app.js`);
  const open = source.indexOf("{", start);
  let depth = 0;
  for (let i = open; i < source.length; i += 1) {
    if (source[i] === "{") depth += 1;
    else if (source[i] === "}" && --depth === 0) return source.slice(start, i + 1);
  }
  throw new Error(`unterminated function ${name}`);
}

test("a possibly-applied final skips the stale-step presence recheck", async () => {
  let presenceChecks = 0;
  const flow = { preview: { command_uuid: "same-command" }, phase: "recovery-ready", result: { status: "unknown" } };
  const context = {
    machtileStationReportState: () => flow,
    machtileBatchRow: () => ({}),
    machtileStationReportFlowBusy: () => false,
    coreResultWasNotApplied: () => false,
    machtileBatchSelectedOrder: () => null,
    machtileStationReportOrderForCode: () => ({ id: "WO-1" }),
    machtileReportSheetOpenToken: "sheet-1",
    machtileStickyStepLeft: async () => { presenceChecks += 1; return true; },
    machtileReportNotSentNotice: () => {},
    machtileTranslate: () => "left",
    machtileShowReportSubmitError: () => {},
    machtileRenderStationReportSurfaces: () => {},
  };
  vm.runInNewContext(`${declaration("machtileStickyFinalBlocked")}; this.run = machtileStickyFinalBlocked;`, context);
  assert.equal(await context.run("B03", {}), false);
  assert.equal(presenceChecks, 0, "a possibly-applied result must retry the same UUID without a presence recheck");
  assert.equal(flow.preview.command_uuid, "same-command");
});

test("a failed per-step list read keeps an open report fail-open", () => {
  const order = { id: "WO-1", processId: "process-2", machine: "B02" };
  const context = {
    machtileReportStaleProcessId: "",
    machtileReportStaleUnread: false,
    machtileStickyPickEnabled: () => true, machtileStickyBindEnabled: () => true,
    state: { assignedCardOrders: [{ ...order, processId: "process-1" }], workOrders: [{ ...order, processId: "process-1" }], cardProcessError: "read failed" },
    machtileReportSheetOpenToken: "sheet-1",
    document: { querySelector: () => ({}) },
  };
  vm.runInNewContext(`${declaration("machtileRebindLatheStep")}; this.run = machtileRebindLatheStep; this.stale = () => machtileReportStaleProcessId;`, context);
  assert.equal(context.run(order), order, "the already-bound report remains usable");
  assert.equal(context.stale(), "", "an unavailable list is not proof that the step left the machine");
});

for (const machine of ["A01", "A02", "A03", "A04", "A05", "B03"]) {
  test(`15b ${machine}: an open report never follows its process to another machine`, () => {
    const order = { id: "WO-15B", processId: "process-15b", machine };
    const context = { machtileReportStaleProcessId: "", machtileReportStaleUnread: false, machtileStickyPickEnabled: (code) => code.startsWith("B"), machtileStickyBindEnabled: (code) => code.startsWith("B"), state: { assignedCardOrders: [{ ...order, machine: "A99" }], workOrders: [], cardProcessError: "" }, machtileReportSheetOpenToken: "sheet-15b", document: { querySelector: () => ({}) } };
    vm.runInNewContext(`${declaration("machtileRebindLatheStep")}; this.run = machtileRebindLatheStep; this.stale = () => machtileReportStaleProcessId;`, context);
    assert.equal(context.run(order), order, "the visible form is preserved");
    assert.equal(context.stale(), order.processId, "submit is blocked before any legacy/cloud write");
  });
}

test("batch retry restores the pending order and step even when the current card lacks per-step data", async () => {
  const stale = { id: "WO-1", stationStep: 8, processId: "stale", perProcessCard: false };
  const retry = { orderNo: "WO-1", step: 5, commandType: "stop", commandUuid: "same-command", startedAt: 1, unconfirmed: true };
  const target = { id: "WO-1", stationStep: 5, processId: "target", manufactureIiId: "mii", perProcessCard: true };
  let submitted;
  const context = {
    machtileStationCmdCore: { freshCheck: ({ order }) => ({ ok: true, partNo: "P", partName: "part", operationName: `N${order.stationStep}` }) },
    machtileBatchSelectedOrder: () => stale,
    machtileLatheHasStep: (order) => order?.perProcessCard === true,
    machtileBatchCandidates: () => [target],
    machtileTranslate: (key) => key,
    machtileStationCmd: { pending: {} },
    machtileBatchCommandChoice: () => ({ eligible: true }),
    supabaseFetch: async () => [{}],
    encodeURIComponent,
    machtileAllowPausedFor: () => false,
    machtileStationCmdRunSubmission: async (args) => { submitted = args; return { ok: true, payload: {}, view: {} }; },
    machtileStationCmdRowIsThis: () => true,
  };
  vm.runInNewContext(`${declaration("machtileBatchSendStationCommand")}; this.run = machtileBatchSendStationCommand;`, context);
  await context.run("B04", "stop", retry);
  assert.equal(submitted.fields.step, 5);
  assert.equal(submitted.fields.orderNo, "WO-1");
  assert.equal(submitted.fields.manufactureIiId, "mii");
});
