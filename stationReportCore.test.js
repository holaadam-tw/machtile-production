const assert = require("node:assert/strict");
const core = require("./stationReportCore.js");
const counterCore = require("./reportCounterCore.js");

const UUID_PREVIEW = "11111111-1111-4111-8111-111111111111";
const UUID_REPORT = "22222222-2222-4222-8222-222222222222";
const UUID_RETRY = "33333333-3333-4333-8333-333333333333";
const COMPLETE_PREVIEW = {
  command_uuid: UUID_PREVIEW,
  status: "previewed",
  allowed: true,
  guard_code: null,
  hard: false,
  message: "可送出",
  available: 208,
  supply: 260,
  done_c: 52,
  prev_index_sn: 1,
  prev_kind: "INHOUSE",
  predicted_ac03_qty: 12,
  order_qty: 500,
  order_start: "2026-10-01",
  shown_at: "2026-10-07T10:00:00.000Z",
  legacy_snapshot: {
    report: {
      guard: {
        code: "",
        hard: false,
        message: "可送出",
        Details: { available: 208, supply: 260, done_c: 52, prev_index_sn: 1, prev_kind: "INHOUSE", predicted_ac03_qty: 12, order_start: "2026-10-01", effective_need: 500 },
      },
    },
  },
};

function validInput(overrides = {}) {
  return {
    machineCode: "a04",
    expectedOrderNo: "XX01202604140011",
    expectedIndexSn: 2,
    expectedPartNo: "GQ7Q",
    manufactureIiId: "MII-00042",
    expectedSimulationId: "Y011BG35APT0",
    goodQty: 90,
    failQty: 10,
    failReasonCode: "尺寸不良",
    reportNote: "",
    acks: [],
    clientGuardSnapshot: null,
    ...overrides,
  };
}

function check(name, fn) {
  fn();
  console.log(`PASS ${name}`);
}

check("report_enabled_machines is exact machine-code boolean map and fails closed", () => {
  assert.equal(core.reportMachineEnabled({ A04: true }, "a04"), true);
  assert.equal(core.reportMachineEnabled({ A04: 1 }, "A04"), false);
  assert.equal(core.reportMachineEnabled(["A04"], "A04"), false);
  assert.equal(core.reportMachineEnabled({}, "A04"), false);
  assert.equal(core.reportMachineEnabled(null, "A04"), false);
});

check("guard config must match the requested machine and exact enabled map", () => {
  const config = { factory_synced: true, machine_code: "A04", report_enabled: true, report_enabled_machines: { A04: true }, fail_reason_codes: ["尺寸不良"] };
  assert.equal(core.isGuardConfig(config, "A04"), true);
  assert.equal(core.isGuardConfig({ ...config, factory_synced: false }, "A04"), false);
  assert.equal(core.isGuardConfig({ ...config, report_enabled: false }, "A04"), false);
  assert.equal(core.isGuardConfig({ ...config, machine_code: "A05" }, "A04"), false);
  assert.equal(core.isGuardConfig({ ...config, report_enabled_machines: { A04: 1 } }, "A04"), false);
  const factoryDisabled = { ...config, report_enabled: false, report_enabled_machines: {} };
  assert.equal(core.isGuardConfig(factoryDisabled, "A04"), true);
  assert.equal(core.guardConfigReportEnabled(factoryDisabled, "A04"), false);
  assert.equal(core.guardConfigReportEnabled(config, "A04"), true);
});

check("EXCEEDS_ORDER_QTY uses only Factory-returned quantities for the confirmation copy", () => {
  const prompt = core.orderQtyAckPrompt({
    guard_code: "EXCEEDS_ORDER_QTY",
    order_qty: 1073,
    done_c: 1073,
    requested: 1,
    over_order_qty: 1,
  });
  assert.deepEqual(prompt, { order: 1073, reported: 1073, requested: 1, over: 1 });
  assert.deepEqual(core.orderQtyAckPrompt({ preview_result: { guard_code: "EXCEEDS_ORDER_QTY", order_qty: 1073, done_c: 1073, requested: 1, over_order_qty: 1 } }), prompt);
  assert.equal(core.orderQtyAckPrompt({ guard_code: "EXCEEDS_ORDER_QTY", order_qty: 1073, done_c: 1073, requested: 1 }), null);
  assert.equal(core.orderQtyAckPrompt({ guard_code: "QTY_EXCEEDS_AVAILABLE", order_qty: 1073, done_c: 1073, requested: 1, over_order_qty: 1 }), null);
  const previous = core.orderQtyAckPrompt({ guard_code: "EXCEEDS_ORDER_QTY", order_qty: 110, done_c: 90, requested: 15, over_order_qty: 13, last_step_baseline_qty: 92 });
  assert.deepEqual(previous, { order: 110, reported: 90, requested: 15, over: 13, previousOver: 13 });
});

check("L-158 EXCEEDS_ORDER_QTY details accept preview/final shapes and fail closed for old Factory", () => {
  const fields = {
    order_qty: 1073, other_machines_reported: 444, this_machine_reported: 12,
    this_machine_entered: 958, this_report_increment: 946, this_machine_max_total: 629,
  };
  assert.deepEqual(core.exceedsOrderQtyDetails({ guard_code: "EXCEEDS_ORDER_QTY", exceeds_order_qty: fields }), fields);
  assert.deepEqual(core.exceedsOrderQtyDetails({ preview_result: { guard_code: "EXCEEDS_ORDER_QTY", exceeds_order_qty: fields } }), fields);
  assert.deepEqual(core.exceedsOrderQtyDetails({ status: "rejected", reject_code: "EXCEEDS_ORDER_QTY",
    legacy_snapshot: { report: { guard: { code: "EXCEEDS_ORDER_QTY", Details: { exceeds_order_qty: fields } } } } }), fields);
  assert.equal(core.exceedsOrderQtyDetails({ guard_code: "EXCEEDS_ORDER_QTY", order_qty: 1073 }), null);
  assert.equal(core.exceedsOrderQtyDetails({ guard_code: "QTY_EXCEEDS_AVAILABLE", exceeds_order_qty: fields }), null);
  assert.equal(core.exceedsOrderQtyDetails({ guard_code: "EXCEEDS_ORDER_QTY", exceeds_order_qty: { ...fields, this_machine_max_total: -1 } }), null);
  assert.equal(core.exceedsOrderQtyDetails({ guard_code: "EXCEEDS_ORDER_QTY", ...fields }), null,
    "flat six-field fixture is not a Factory payload");
  assert.equal(core.exceedsOrderQtyDetails({ status: "rejected", reject_code: "EXCEEDS_ORDER_QTY",
    legacy_snapshot: { report: { guard: { code: "EXCEEDS_ORDER_QTY", Details: fields } } } }), null,
    "final fields must be nested under Details.exceeds_order_qty");

  const oldPreview = { command_type: "report_preview", status: "previewed", preview_result: {
    allowed: false, hard: false, guard_code: "EXCEEDS_ORDER_QTY", message: "超過工單量",
  } };
  const oldCard = core.resultCard(oldPreview, { enableOverOrderAck: true });
  assert.equal(oldCard.exceedsOrderQty, null);
  assert.equal(oldCard.message, core.resultCard(structuredClone(oldPreview), { enableOverOrderAck: true }).message,
    "missing fields preserve the exact legacy message path");
  assert.deepEqual(core.resultCard({ ...oldPreview, preview_result: { ...oldPreview.preview_result, exceeds_order_qty: fields } }, { enableOverOrderAck: true }).exceedsOrderQty, fields);
});

check("rate check prioritizes Factory owner time, warns without blocking, and hides without timing", () => {
  const base = { startedAt: "2026-10-13T01:00:00.000Z", serverNow: "2026-10-13T01:10:00.000Z", reportedQty: 7 };
  const owner = core.rateReasonableness({ ...base, previewResult: { rate_check: { FWC_OwnerCycleSeconds: 100, iqr_cycle_seconds: 80 } }, fallbackSeconds: 50 });
  assert.deepEqual(owner, { maxQty: 6, reportedQty: 7, cycleSeconds: 100, source: "FWC_OwnerCycleSeconds", estimated: false, warn: true, message: "照工時這段時間最多約 6 件，你報 7 件，請確認" });
  const iqr = core.rateReasonableness({ ...base, reportedQty: 6, previewResult: { rate_check: { iqr_cycle_seconds: 100 } } });
  assert.equal(iqr.warn, false);
  assert.equal(iqr.source, "IQR 實測估計");
  assert.equal(iqr.message, "");
  assert.equal(core.rateReasonableness({ ...base, previewResult: {} }), null);
  assert.equal(core.rateReasonableness({ ...base, previewResult: {}, fallbackSeconds: 100 }).source, "既有同步工時");
});

check("legacy report identity maps only explicit bridge projection fields", () => {
  const projected = { legacy_index_sn: 2, manufacture_ii_id: "MII-00042", simulation_id: "Y011BG35APT0", process_order: 99 };
  assert.deepEqual(core.legacyIdentityFromProjection(projected), {
    expectedIndexSn: 2, manufactureIiId: "MII-00042", expectedSimulationId: "Y011BG35APT0",
  });
  for (const key of ["legacy_index_sn", "simulation_id"]) {
    const missing = { ...projected };
    delete missing[key];
    assert.throws(() => core.legacyIdentityFromProjection(missing), { code: "REPORT_CONTEXT_REQUIRED" }, `missing ${key}`);
  }
  assert.equal(core.legacyIdentityFromProjection({ ...projected, manufacture_ii_id: null }).manufactureIiId, null);
});

check("submit payload follows the named report RPC contract exactly", () => {
  const args = core.buildSubmitArgs(validInput(), UUID_PREVIEW, true);
  assert.deepEqual(args, {
    p_command_uuid: UUID_PREVIEW,
    p_preview: true,
    p_machine_code: "A04",
    p_expected_order_no: "XX01202604140011",
    p_expected_index_sn: 2,
    p_expected_part_no: "GQ7Q",
    p_manufacture_ii_id: "MII-00042",
    p_expected_simulation_id: "Y011BG35APT0",
    p_good_qty: 90,
    p_fail_qty: 10,
    p_fail_reason_code: "尺寸不良",
    p_report_note: null,
    p_acks: null,
    p_client_guard_snapshot: null,
  });
  assert.deepEqual(Object.keys(args), [
    "p_command_uuid", "p_preview", "p_machine_code", "p_expected_order_no", "p_expected_index_sn",
    "p_expected_part_no", "p_manufacture_ii_id", "p_expected_simulation_id", "p_good_qty", "p_fail_qty",
    "p_fail_reason_code", "p_report_note", "p_acks", "p_client_guard_snapshot",
  ]);
});

check("counter metadata RPC flag adds the reportCounterCore values and preview/final match", () => {
  const counter = counterCore.totalSemantics(170, 140, 150);
  const input = validInput({
    goodQty: counter.delta,
    failQty: 0,
    failReasonCode: null,
    reportCounterMetaRpcEnabled: true,
    reportCounterMeta: counterCore.efficiencyPayload(counter),
  });
  const preview = core.buildSubmitArgs(input, UUID_PREVIEW, true);
  const final = core.buildSubmitArgs(input, UUID_REPORT, false);
  assert.deepEqual(
    [preview.p_good_qty, preview.p_backfill_qty, preview.p_counter_today_qty, preview.p_start_counter, preview.p_reported_before],
    [30, 10, 20, 150, 140],
  );
  for (const field of ["p_backfill_qty", "p_counter_today_qty", "p_start_counter", "p_reported_before"]) {
    assert.equal(preview[field], final[field]);
  }
});

check("counter metadata RPC flag off preserves the main payload exactly", () => {
  const baseline = core.buildSubmitArgs(validInput(), UUID_PREVIEW, true);
  const disabled = core.buildSubmitArgs(validInput({
    reportCounterMetaRpcEnabled: false,
    reportCounterMeta: { backfill_qty: 10, counter_today_qty: 20, start_counter: 150, reported_before: 140 },
  }), UUID_PREVIEW, true);
  assert.deepEqual(disabled, baseline);
  for (const field of ["p_backfill_qty", "p_counter_today_qty", "p_start_counter", "p_reported_before"]) {
    assert.equal(field in disabled, false);
  }
});

check("invalid counter metadata fails before RPC", () => {
  const base = { reportCounterMetaRpcEnabled: true, reportCounterMeta: { backfill_qty: 10, counter_today_qty: 20, start_counter: 150, reported_before: 140 } };
  assert.throws(() => core.buildSubmitArgs(validInput({ ...base, reportCounterMeta: { ...base.reportCounterMeta, backfill_qty: -1 } }), UUID_PREVIEW, true), { code: "INVALID_REPORT_COUNTER_META" });
  assert.throws(() => core.buildSubmitArgs(validInput({ ...base, goodQty: 9 }), UUID_PREVIEW, true), { code: "INVALID_REPORT_COUNTER_META" });
  const plain = core.buildSubmitArgs(validInput({ reportCounterMetaRpcEnabled: false }), UUID_PREVIEW, true);
  for (const meta of [null, undefined]) {
    const args = core.buildSubmitArgs(validInput({ reportCounterMetaRpcEnabled: true, reportCounterMeta: meta }), UUID_PREVIEW, true);
    assert.deepEqual(args, plain, "flag on without metadata must send the main payload unchanged");
  }
  const partial = core.buildSubmitArgs(validInput({ reportCounterMetaRpcEnabled: true, reportCounterMeta: { backfill_qty: 0, counter_today_qty: 5 } }), UUID_PREVIEW, true);
  assert.equal(partial.p_start_counter, null);
  assert.equal(partial.p_reported_before, null);
});

check("invalid quantities, unknown reason, invalid ack and missing G4 note fail before RPC", () => {
  assert.throws(() => core.buildSubmitArgs(validInput({ goodQty: 0, failQty: 0 }), UUID_PREVIEW, true), { code: "INVALID_REPORT_QTY" });
  assert.throws(() => core.buildSubmitArgs(validInput({ goodQty: -1 }), UUID_PREVIEW, true), { code: "INVALID_REPORT_QTY" });
  assert.throws(() => core.buildSubmitArgs(validInput({ failReasonCode: "invented" }), UUID_PREVIEW, true), { code: "INVALID_FAIL_REASON" });
  assert.throws(() => core.buildSubmitArgs(validInput({ acks: ["NOT_ALLOWED"] }), UUID_PREVIEW), { code: "INVALID_ACK" });
  assert.throws(() => core.buildSubmitArgs(validInput({ acks: ["OLD_ORDER_NEWER_OPEN"] }), UUID_PREVIEW), { code: "REPORT_NOTE_REQUIRED" });
  assert.throws(() => core.buildSubmitArgs(validInput({ failReasonCode: "其他", reportNote: "" }), UUID_PREVIEW, true), { code: "REPORT_NOTE_REQUIRED" });
  assert.equal(core.buildSubmitArgs(validInput({ failReasonCode: "其他", reportNote: "刀具撞傷" }), UUID_PREVIEW, true).p_fail_reason_code, "其他");
});

check("missing legacy identity fields block submit rather than guessing mappings", () => {
  assert.throws(() => core.buildSubmitArgs(validInput({ expectedIndexSn: null }), UUID_PREVIEW), { code: "REPORT_CONTEXT_REQUIRED" });
  assert.throws(() => core.buildSubmitArgs(validInput({ expectedOrderNo: "" }), UUID_PREVIEW), { code: "REPORT_CONTEXT_REQUIRED" });
  assert.equal(core.buildSubmitArgs(validInput({ manufactureIiId: null }), UUID_PREVIEW).p_manufacture_ii_id, null);
  assert.equal(core.buildSubmitArgs(validInput({ manufactureIiId: "" }), UUID_PREVIEW).p_manufacture_ii_id, null);
  assert.throws(() => core.buildSubmitArgs(validInput({ expectedPartNo: null }), UUID_PREVIEW), { code: "REPORT_CONTEXT_REQUIRED" });
  assert.throws(() => core.buildSubmitArgs(validInput({ expectedSimulationId: null }), UUID_PREVIEW), { code: "REPORT_CONTEXT_REQUIRED" });
  assert.throws(() => core.buildSubmitArgs(validInput({ expectedSimulationId: "" }), UUID_PREVIEW), { code: "REPORT_CONTEXT_REQUIRED" });
  assert.throws(() => core.buildSubmitArgs(validInput({ expectedSimulationId: "X".repeat(21) }), UUID_PREVIEW), { code: "REPORT_CONTEXT_REQUIRED" });
  assert.throws(() => core.buildSubmitArgs(validInput(), "not-a-uuid"), { code: "COMMAND_UUID_REQUIRED" });
});

check("guard snapshot must be an object and stay within 16 KB", () => {
  assert.throws(() => core.buildSubmitArgs(validInput({ clientGuardSnapshot: [] }), UUID_PREVIEW), { code: "INVALID_GUARD_SNAPSHOT" });
  assert.throws(() => core.buildSubmitArgs(validInput({ clientGuardSnapshot: { note: "x".repeat(17000) } }), UUID_PREVIEW), { code: "INVALID_GUARD_SNAPSHOT" });
  const snapshot = { source: "preview", preview_command_uuid: UUID_PREVIEW, available: 208 };
  assert.deepEqual(core.buildSubmitArgs(validInput({ clientGuardSnapshot: snapshot }), UUID_REPORT).p_client_guard_snapshot, snapshot);
});

check("soft-guard retry uses a new UUID and adds only a contract ack", () => {
  const previous = core.buildSubmitArgs(validInput(), UUID_PREVIEW, false);
  const retried = core.retryWithAck(previous, "PREV_OUTSOURCE_UNCONFIRMED", UUID_RETRY);
  assert.equal(retried.p_command_uuid, UUID_RETRY);
  assert.equal(retried.p_preview, false);
  assert.deepEqual(retried.p_acks, ["PREV_OUTSOURCE_UNCONFIRMED"]);
  assert.throws(() => core.retryWithAck(previous, "PREV_OUTSOURCE_UNCONFIRMED", UUID_PREVIEW), { code: "COMMAND_UUID_REQUIRED" });
  assert.throws(() => core.retryWithAck(previous, "QTY_EXCEEDS_AVAILABLE", UUID_RETRY), { code: "INVALID_ACK" });
  // 旗標關也適用：OLD_ORDER 的「須填原因」看的是這次重送的備註（soft 擋住後才補填），不是預覽當下的舊備註。
  assert.throws(() => core.retryWithAck({ ...previous, p_report_note: null }, "OLD_ORDER_NEWER_OPEN", UUID_RETRY), { code: "REPORT_NOTE_REQUIRED" });
  assert.equal(core.retryWithAck({ ...previous, p_report_note: null }, "OLD_ORDER_NEWER_OPEN", UUID_RETRY, "擋住後才補的原因").p_report_note, "擋住後才補的原因");
  assert.throws(() => core.retryWithAck({ ...previous, p_report_note: "預覽當下的舊備註" }, "OLD_ORDER_NEWER_OPEN", UUID_RETRY, "  "), { code: "REPORT_NOTE_REQUIRED" });
});

check("over-previous reason guard is flag-gated and validates all three reason choices", () => {
  const previous = core.buildSubmitArgs(validInput(), UUID_PREVIEW, true);
  const ack = "QTY_OVER_PREVIOUS_WITH_REASON";
  const on = { enableOverPreviousReasonPrompt: true };
  assert.equal(core.softRejectEnabled(ack), false);
  assert.equal(core.softRejectEnabled(ack, on), true);
  assert.throws(() => core.retryWithAck(previous, ack, UUID_RETRY, "F01 漏報／晚報"), { code: "INVALID_ACK" });
  for (const reason of ["F01 漏報／晚報", "同一台重測", "其他：治具定位偏移"]) {
    const retried = core.retryWithAck(previous, ack, UUID_RETRY, reason, on);
    assert.equal(retried.p_command_uuid, UUID_RETRY);
    assert.deepEqual(retried.p_acks, [ack]);
    assert.equal(retried.p_report_note, reason);
  }
  for (const reason of [null, "其他：", "其他：三字喔"]) {
    assert.throws(() => core.retryWithAck(previous, ack, UUID_RETRY, reason, on), { code: "QTY_OVER_PREVIOUS_REASON_REQUIRED" });
  }
  assert.throws(() => core.retryWithAck(previous, ack, UUID_PREVIEW, "同一台重測", on), { code: "COMMAND_UUID_REQUIRED" });
});

check("over-previous reason survives a following auto-pull acknowledgement", () => {
  const previous = core.buildSubmitArgs(validInput(), UUID_PREVIEW, true);
  const on = { enableOverPreviousReasonPrompt: true };
  const reason = "F01 漏報／晚報";
  const overRetry = core.retryWithAck(previous, core.OVER_PREVIOUS_ACK, UUID_RETRY, reason, on);
  const autoPullUuid = "44444444-4444-4444-8444-444444444444";
  const autoPullRetry = core.retryWithAck(overRetry, "AUTO_PULL_ACK", autoPullUuid, undefined, on);
  assert.equal(overRetry.p_command_uuid, UUID_RETRY);
  assert.equal(autoPullRetry.p_command_uuid, autoPullUuid);
  assert.notEqual(previous.p_command_uuid, overRetry.p_command_uuid);
  assert.notEqual(overRetry.p_command_uuid, autoPullRetry.p_command_uuid);
  assert.deepEqual(autoPullRetry.p_acks, [core.OVER_PREVIOUS_ACK, "AUTO_PULL_ACK"]);
  assert.equal(autoPullRetry.p_report_note, reason);
});

check("over-previous preview is blocked with flag off and retryable with flag on", () => {
  const result = structuredClone(COMPLETE_PREVIEW);
  result.allowed = false; result.hard = false; result.guard_code = "QTY_OVER_PREVIOUS_WITH_REASON";
  result.legacy_snapshot.report.guard.code = result.guard_code;
  const command = { command_uuid: UUID_PREVIEW, command_type: "report_preview", status: "previewed", preview_result: result };
  assert.equal(core.resultCard(command).kind, "preview-blocked");
  assert.equal(core.resultCard(command, { enableOverPreviousReasonPrompt: true }).kind, "preview-soft");
  const retry = core.retryPreviewWithAck(core.buildSubmitArgs(validInput(), UUID_PREVIEW, true), command, result.guard_code, UUID_RETRY, "F01 漏報／晚報", { enableOverPreviousReasonPrompt: true });
  assert.equal(retry.p_command_uuid, UUID_RETRY);
  assert.deepEqual(retry.p_acks, [result.guard_code]);
  assert.equal(retry.p_report_note, "F01 漏報／晚報");
});

check("previewed is terminal only for report_preview and never displays applied", () => {
  const row = { command_uuid: UUID_PREVIEW, command_type: "report_preview", status: "previewed", preview_result: COMPLETE_PREVIEW };
  assert.equal(core.isTerminal(row), true);
  assert.equal(core.resultCard(row).kind, "previewed");
  assert.match(core.resultCard(row).message, /按送出才會記錄/);
  assert.equal(core.resultCard(row).values.available, 208);
  assert.equal(core.isTerminal({ command_type: "report", status: "previewed" }), false);
  assert.equal(core.resultCard({ command_type: "report", status: "applied", good_qty: 90 }).kind, "applied");
});

check("exact SoftNet preview serializer maps top-level fields and cross-checks nested details", () => {
  const complete = core.buildClientGuardSnapshot({ command_uuid: UUID_PREVIEW, command_type: "report_preview", status: "previewed", preview_result: COMPLETE_PREVIEW });
  assert.deepEqual(complete, {
    source: "preview", preview_command_uuid: UUID_PREVIEW, available: 208, supply: 260, done_c: 52,
    prev_index_sn: 1, prev_kind: "INHOUSE", predicted_ac03_qty: 12, order_qty: 500,
    order_start: "2026-10-01", shown_at: "2026-10-07T10:00:00.000Z",
  });
  const withoutAvailability = structuredClone(COMPLETE_PREVIEW);
  delete withoutAvailability.available;
  delete withoutAvailability.legacy_snapshot.report.guard.Details.available;
  assert.throws(() => core.buildClientGuardSnapshot({ command_uuid: UUID_PREVIEW, command_type: "report_preview", status: "previewed", preview_result: withoutAvailability }), { code: "PREVIEW_RESULT_INCOMPLETE" });
  assert.throws(() => core.buildClientGuardSnapshot({ command_uuid: UUID_PREVIEW, command_type: "report", status: "previewed", preview_result: COMPLETE_PREVIEW }), { code: "PREVIEW_RESULT_INCOMPLETE" });
  const mismatch = structuredClone(COMPLETE_PREVIEW);
  mismatch.available = 209;
  assert.throws(() => core.buildClientGuardSnapshot({ command_uuid: UUID_PREVIEW, command_type: "report_preview", status: "previewed", preview_result: mismatch }), { code: "PREVIEW_RESULT_MISMATCH" });
});

check("preview soft guard requires explicit ack and creates a new report UUID with snapshot", () => {
  const soft = structuredClone(COMPLETE_PREVIEW);
  soft.allowed = false;
  soft.guard_code = "PREV_OUTSOURCE_UNCONFIRMED";
  soft.hard = false;
  soft.message = "前一道委外狀態待確認";
  soft.legacy_snapshot.report.guard.code = soft.guard_code;
  soft.legacy_snapshot.report.guard.message = soft.message;
  const previewCommand = { command_uuid: UUID_PREVIEW, command_type: "report_preview", status: "previewed", preview_result: soft };
  const card = core.resultCard(previewCommand);
  assert.equal(card.kind, "preview-soft");
  assert.equal(card.guardCode, "PREV_OUTSOURCE_UNCONFIRMED");
  const previewArgs = core.buildSubmitArgs(validInput(), UUID_PREVIEW, true);
  const retry = core.retryPreviewWithAck(previewArgs, previewCommand, card.guardCode, UUID_RETRY);
  assert.notEqual(retry.p_command_uuid, previewArgs.p_command_uuid);
  assert.equal(retry.p_preview, false);
  assert.deepEqual(retry.p_acks, ["PREV_OUTSOURCE_UNCONFIRMED"]);
  assert.equal(retry.p_client_guard_snapshot.preview_command_uuid, UUID_PREVIEW);
  assert.equal(retry.p_client_guard_snapshot.available, 208);
  assert.throws(() => core.retryPreviewWithAck(previewArgs, previewCommand, card.guardCode, UUID_PREVIEW), { code: "COMMAND_UUID_REQUIRED" });
  assert.equal("p_expected_reported_good" in retry, false);
  // L-195 S2: the confirmed resend carries the total the operator saw; an unknown or bad pair adds nothing.
  const pair = (good, fail, on = true) => core.retryPreviewWithAck(previewArgs, previewCommand, card.guardCode, UUID_RETRY, null,
    { reportedBaseline: { sendReportedBaseline: on, expectedReportedGood: good, expectedReportedFail: fail } });
  assert.deepEqual([pair(56, 1).p_expected_reported_good, pair(56, 1).p_expected_reported_fail], [56, 1]);
  assert.deepEqual([pair(0, 0).p_expected_reported_good, pair(0, 0).p_expected_reported_fail], [0, 0]);
  for (const bad of [pair(56, null), pair(-1, 0), pair(56, 1, false)]) assert.deepEqual(bad, retry);
});

check("old-order preview requires a note on retry and keeps the new note", () => {
  const oldOrder = structuredClone(COMPLETE_PREVIEW);
  oldOrder.allowed = false;
  oldOrder.hard = false;
  oldOrder.guard_code = "OLD_ORDER_NEWER_OPEN";
  oldOrder.legacy_snapshot.report.guard.code = oldOrder.guard_code;
  const previewCommand = { command_uuid: UUID_PREVIEW, command_type: "report_preview", status: "previewed", preview_result: oldOrder };
  const previous = core.buildSubmitArgs(validInput(), UUID_PREVIEW, true);
  assert.throws(() => core.retryPreviewWithAck(previous, previewCommand, oldOrder.guard_code, UUID_RETRY), { code: "REPORT_NOTE_REQUIRED" });
  const retry = core.retryPreviewWithAck(previous, previewCommand, oldOrder.guard_code, UUID_RETRY, "確認仍報舊單");
  assert.equal(retry.p_report_note, "確認仍報舊單");
  assert.deepEqual(retry.p_acks, ["OLD_ORDER_NEWER_OPEN"]);
});

check("preview hard deny and unknown deny remain blocked with no ack path", () => {
  const previewCommand = { command_uuid: UUID_PREVIEW, command_type: "report_preview", status: "previewed", preview_result: COMPLETE_PREVIEW };
  for (const [guardCode, hard] of [["QTY_EXCEEDS_AVAILABLE", true], ["UNRECOGNIZED_GUARD", false]]) {
    const denied = structuredClone(COMPLETE_PREVIEW);
    denied.allowed = false;
    denied.guard_code = guardCode;
    denied.hard = hard;
    denied.legacy_snapshot.report.guard.code = guardCode;
    denied.legacy_snapshot.report.guard.hard = hard;
    const row = { ...previewCommand, preview_result: denied };
    assert.equal(core.resultCard(row).kind, "preview-blocked");
    if (guardCode === "QTY_EXCEEDS_AVAILABLE") {
      denied.legacy_snapshot.report.guard.prev_index_sn = 3;
      assert.equal(core.resultCard(row).previousIndex, 3);
    }
    assert.throws(() => core.buildClientGuardSnapshot(row), { code: guardCode });
    assert.throws(() => core.retryPreviewWithAck(core.buildSubmitArgs(validInput(), UUID_PREVIEW, true), row, guardCode, UUID_RETRY), { code: "INVALID_ACK" });
  }
});

check("hard, soft, late-applied, and pending outcomes remain distinct", () => {
  assert.equal(core.resultCard({ command_type: "report", status: "rejected", reject_code: "QTY_EXCEEDS_AVAILABLE", reject_message: "先報前道" }).kind, "hard");
  assert.equal(core.resultCard({ command_type: "report", status: "rejected", reject_code: "PREV_OUTSOURCE_UNCONFIRMED" }).kind, "soft");
  assert.equal(core.resultCard({ command_type: "report", status: "rejected", reject_code: "LEGACY_APPLIED_LATE" }).kind, "applied-late");
  assert.equal(core.resultCard({ command_type: "report", status: "claimed" }).kind, "pending");
  assert.equal(core.resultCard({ command_type: "report", status: "rejected", reject_code: "PREV_OUTSOURCE_UNCONFIRMED" }).message, "上一道委外尚未確認收貨");
  assert.equal(core.resultCard({ command_type: "report", status: "rejected", reject_code: "PREV_OUTSOURCE_UNCONFIRMED", reject_message: "PREV_OUTSOURCE_UNCONFIRMED" }).message, "上一道委外尚未確認收貨");
  assert.equal(core.resultCard({ command_type: "report_preview", status: "previewed", preview_result: {
    ...COMPLETE_PREVIEW, allowed: false, hard: false, guard_code: "PREV_OUTSOURCE_UNCONFIRMED", message: "",
  } }).guardLabel, "上一道委外尚未確認收貨");
});

check("client calls only specified RPC args and reads command status by UUID", async () => {
  const calls = [];
  const client = core.createClient({ request: async (path, options) => {
    calls.push({ path, options });
    if (path.startsWith("rpc/")) return { command_uuid: UUID_PREVIEW, status: "pending" };
    return [{ command_uuid: UUID_PREVIEW, command_type: "report_preview", status: "previewed", preview_result: COMPLETE_PREVIEW }];
  } });
  await client.submit(core.buildSubmitArgs(validInput(), UUID_PREVIEW, true));
  const command = await client.read(UUID_PREVIEW);
  assert.equal(calls[0].path, "rpc/machtile_submit_station_report");
  assert.equal(calls[0].options.method, "POST");
  assert.deepEqual(JSON.parse(calls[0].options.body).p_preview, true);
  assert.equal(calls[1].path, core.commandReadPath(UUID_PREVIEW));
  assert.equal(command.status, "previewed");
});

check("poll waits two seconds between pending states and returns previewed", async () => {
  let reads = 0;
  const delays = [];
  const client = core.createClient({
    request: async () => [{ command_uuid: UUID_PREVIEW, command_type: "report_preview", status: ++reads === 1 ? "claimed" : "previewed", preview_result: { available: 208 } }],
    delay: async (ms) => delays.push(ms),
  });
  const row = await client.waitForTerminal(UUID_PREVIEW, { maxAttempts: 3 });
  assert.equal(row.status, "previewed");
  assert.deepEqual(delays, [2000]);
});

// B（owner 2026-12-04 第二輪）：報工等結果的輪詢間隔＝config.stationReportTerminalPollMs，
// 合法 500–5000、非法值退回 2000（＝waitForTerminal 的預設值，兩邊要一致）。
check("terminalPollMs accepts 500–5000 and falls back to 2000 on anything else", () => {
  assert.equal(core.TERMINAL_POLL_DEFAULT_MS, 2000);
  for (const value of [500, 700, 1000, 1500, 2000, 3000, 5000]) {
    assert.equal(core.terminalPollMs(value), value, `legal value ${value} passes through`);
  }
  assert.equal(core.terminalPollMs("1000"), 1000, "numeric strings coerce (repo Number() convention)");
  for (const value of [499, 5001, 0, -1000, Number.NaN, Number.POSITIVE_INFINITY, undefined, null, "", "abc", {}, [], true]) {
    assert.equal(core.terminalPollMs(value), 2000, `illegal value ${JSON.stringify(value) ?? String(value)} falls back to 2000`);
  }
});

check("terminalPollPlan keeps the total timeout identical while the interval shrinks", () => {
  // 正式送出／開工補報：原本 90 次 × 2000ms ＝ 180 秒。
  assert.deepEqual(core.terminalPollPlan(2000, 180000), { intervalMs: 2000, maxAttempts: 90 }, "shipped default keeps the exact original plan");
  assert.deepEqual(core.terminalPollPlan(1000, 180000), { intervalMs: 1000, maxAttempts: 180 }, "1s poll doubles the attempts, same 180s total");
  assert.deepEqual(core.terminalPollPlan(500, 180000), { intervalMs: 500, maxAttempts: 360 });
  assert.deepEqual(core.terminalPollPlan(1800, 180000), { intervalMs: 1800, maxAttempts: 100 }, "non-divisor interval rounds attempts up to cover the whole window");
  // 預覽：原本 ceil(20000/2000) ＝ 10 次。
  assert.deepEqual(core.terminalPollPlan(2000, 20000), { intervalMs: 2000, maxAttempts: 10 });
  assert.deepEqual(core.terminalPollPlan(1000, 20000), { intervalMs: 1000, maxAttempts: 20 });
  assert.deepEqual(core.terminalPollPlan(500, 20000), { intervalMs: 500, maxAttempts: 40 });
  // 非法設定值退回 2000 的計畫（與 app.js 未傳設定時的行為一致）。
  assert.deepEqual(core.terminalPollPlan(undefined, 180000), { intervalMs: 2000, maxAttempts: 90 });
  assert.deepEqual(core.terminalPollPlan("abc", 20000), { intervalMs: 2000, maxAttempts: 10 });
});

check("missing RPC fails closed and never falls back to production_reports", async () => {
  const calls = [];
  const client = core.createClient({ request: async (path) => { calls.push(path); throw new Error("404 PGRST202 function not found"); } });
  await assert.rejects(client.submit(core.buildSubmitArgs(validInput(), UUID_REPORT)), { code: "STATION_REPORT_BACKEND_UNAVAILABLE" });
  assert.deepEqual(calls, ["rpc/machtile_submit_station_report"]);
});

check("config client calls the confirmed config RPC only", async () => {
  let call;
  const client = core.createClient({ request: async (path, options) => { call = { path, options }; return {}; } });
  await client.getGuardConfig("a04");
  assert.equal(call.path, "rpc/machtile_get_station_report_guard_config");
  assert.equal(call.options.method, "POST");
  assert.deepEqual(JSON.parse(call.options.body), { p_machine_code: "A04" });
});

check("outsource receipt request shape is flag-gated and the first preview sends paired NULL args", () => {
  const legacy = core.buildSubmitArgs(validInput(), UUID_PREVIEW, true);
  assert.equal("p_previous_outsource_receipt_qty" in legacy, false);
  assert.equal("p_expected_doc4_fingerprint" in legacy, false);
  const enabled = core.buildSubmitArgs(validInput({ outsourceReceiptDialogEnabled: true }), UUID_PREVIEW, true);
  assert.equal(enabled.p_previous_outsource_receipt_qty, null);
  assert.equal(enabled.p_expected_doc4_fingerprint, null);
  const fingerprint = "a".repeat(64);
  const retry = core.withOutsourceReceipt(enabled, 17, fingerprint, UUID_RETRY);
  assert.equal(retry.p_previous_outsource_receipt_qty, 17);
  assert.equal(retry.p_expected_doc4_fingerprint, fingerprint);
  assert.notEqual(retry.p_command_uuid, enabled.p_command_uuid);
  const cleared = core.withoutOutsourceReceipt(retry, "00000000-0000-4000-8000-000000000099");
  assert.equal(cleared.p_previous_outsource_receipt_qty, null);
  assert.equal(cleared.p_expected_doc4_fingerprint, null);
  assert.throws(() => core.withOutsourceReceipt(enabled, 0, fingerprint, UUID_RETRY), { code: "INVALID_OUTSOURCE_RECEIPT" });
  assert.throws(() => core.buildSubmitArgs(validInput({ outsourceReceiptDialogEnabled: true, previousOutsourceReceiptQty: 1 }), UUID_PREVIEW, true), { code: "INVALID_OUTSOURCE_RECEIPT" });
});

check("outsource receipt state machine asks, refreshes stale, and clears not-expected payload", () => {
  const snapshot = { previous_outsource_receipt: {
    previous_step_name: "外包研磨", doc4_numbers: ["D4-101", "D4-102"], unconfirmed_qty: 23,
    expected_doc4_fingerprint: "B".repeat(64),
  } };
  const rejected = code => ({ command_type: "report_preview", status: "rejected", reject_code: code, legacy_snapshot: snapshot });
  assert.deepEqual(core.outsourceReceiptAction(rejected("PREV_OUTSOURCE_RECEIPT_REQUIRED"), false), { kind: "none" });
  const required = core.outsourceReceiptAction(rejected("PREV_OUTSOURCE_RECEIPT_REQUIRED"), true);
  assert.equal(required.kind, "ask");
  assert.equal(required.message, "");
  assert.deepEqual(required.snapshot, { previousStepName: "外包研磨", doc4Numbers: ["D4-101", "D4-102"], unconfirmedQty: 23,
    receiptMode: "legacy_count", receiptRequiredQty: 23, receiptSteps: [], expectedDoc4Fingerprint: "b".repeat(64) });
  assert.equal(core.outsourceReceiptAction(rejected("PREV_OUTSOURCE_RECEIPT_QTY_INVALID"), true).kind, "ask");
  const stale = core.outsourceReceiptAction(rejected("PREV_OUTSOURCE_RECEIPT_STALE"), true);
  assert.equal(stale.kind, "refresh-preview");
  const refreshed = core.refreshOutsourceReceiptPreview(core.withOutsourceReceipt(
    core.buildSubmitArgs(validInput({ outsourceReceiptDialogEnabled: true }), UUID_PREVIEW, false), 23, "B".repeat(64), UUID_RETRY),
    "00000000-0000-4000-8000-000000000099");
  assert.equal(refreshed.p_preview, true);
  assert.equal(refreshed.p_previous_outsource_receipt_qty, null);
  assert.equal(refreshed.p_expected_doc4_fingerprint, null);
  assert.deepEqual(core.outsourceReceiptAction(rejected("PREV_OUTSOURCE_RECEIPT_NOT_EXPECTED"), true), { kind: "retry-without-receipt", code: "PREV_OUTSOURCE_RECEIPT_NOT_EXPECTED", source: "reject" });
  assert.equal(core.outsourceReceiptAction({ status: "rejected", reject_code: "PREV_OUTSOURCE_RECEIPT_REQUIRED" }, true).kind, "blocked");
});

check("new outsource receipt contract preserves route vendors and material/count modes", () => {
  const fingerprint = "c".repeat(64);
  const material = core.findOutsourceReceiptSnapshot({ preview_result: { receipt_mode: "material_confirm", receipt_required_qty: 9,
    receipt_steps: [{ index_sn: 1, process_name: "素材外包", vendor_name: "甲廠", unconfirmed_qty: 9 }], expected_doc4_fingerprint: fingerprint } });
  assert.equal(material.receiptMode, "material_confirm");
  assert.equal(material.receiptRequiredQty, 9);
  assert.deepEqual(material.receiptSteps, [{ indexSn: 1, processName: "素材外包", vendorName: "甲廠", unconfirmedQty: 9 }]);
  const count = core.findOutsourceReceiptSnapshot({ receipt_mode: "count", receipt_required_qty: 7,
    receipt_steps: [{ index_sn: 2, process_name: "熱處理", vendor_name: "乙廠", unconfirmed_qty: 7 },
      { index_sn: 3, process_name: "研磨", vendor_name: "丙廠", unconfirmed_qty: 7 }], expected_doc4_fingerprint: fingerprint });
  assert.equal(count.receiptMode, "count");
  assert.equal(count.receiptSteps.at(-1).vendorName, "丙廠");
});

// Real Factory shapes (wt-deploy40 SoftNet/SoftNetWebII/Services/StationCommands):
// preview = StationReportPreview.cs Preview() :61-79 + SerializePreviewResult :126-178, written back by
// StationCommandSources.cs :155-176 with reject_code null and legacy_snapshot null (status previewed).
const FP = "d".repeat(64);
function realReceiptPreview(code = "PREV_OUTSOURCE_RECEIPT_REQUIRED", overrides = {}) {
  return { command_uuid: UUID_PREVIEW, command_type: "report_preview", status: "previewed", reject_code: null, reject_message: null, legacy_snapshot: null,
    preview_result: { status: "previewed", allowed: false, guard_code: code, hard: true, message: "請確認『素材外包』（甲廠）原料委外已收貨。",
      legacy_snapshot: { report: { guard: { code, hard: true, message: "x", Details: {} } } }, command_uuid: UUID_PREVIEW,
      available: 0, supply: 0, done_c: 0, prev_index_sn: 1, prev_kind: "OUTSOURCE", predicted_ac03_qty: 0,
      previous_outsource_step_name: "素材外包", previous_outsource_doc4_numbers: ["D4-9"], outsource_unconfirmed_qty: 12,
      expected_doc4_fingerprint: FP, receipt_mode: "material_confirm", receipt_required_qty: 12,
      receipt_steps: [{ index_sn: 1, process_name: "素材外包", vendor_name: "甲廠", unconfirmed_qty: 12 }],
      order_qty: 500, order_start: "2026-10-01", shown_at: "2026-10-31T01:00:00Z", ...overrides } };
}

check("real Factory preview shape (previewed + guard_code, allowed:false) opens the receipt dialog", () => {
  const action = core.outsourceReceiptAction(realReceiptPreview(), true);
  assert.equal(action.kind, "ask");
  assert.equal(action.source, "preview");
  assert.equal(action.snapshot.receiptMode, "material_confirm");
  assert.equal(action.snapshot.receiptRequiredQty, 12);
  assert.equal(action.snapshot.previousStepName, "素材外包");
  assert.deepEqual(action.snapshot.doc4Numbers, ["D4-9"]);
  assert.equal(action.snapshot.expectedDoc4Fingerprint, FP);
  assert.deepEqual(core.outsourceReceiptAction(realReceiptPreview(), false), { kind: "none" }, "flag off ignores it");
  assert.equal(core.outsourceReceiptAction(realReceiptPreview("PREV_OUTSOURCE_RECEIPT_QTY_INVALID"), true).kind, "ask");
  assert.equal(core.outsourceReceiptAction(realReceiptPreview("PREV_OUTSOURCE_RECEIPT_STALE"), true).kind, "refresh-preview");
  assert.equal(core.outsourceReceiptAction(realReceiptPreview("QTY_EXCEEDS_AVAILABLE"), true).kind, "none");
  const allowed = realReceiptPreview("PREV_OUTSOURCE_RECEIPT_REQUIRED"); allowed.preview_result.allowed = true;
  assert.equal(core.outsourceReceiptAction(allowed, true).kind, "none", "an allowed preview never asks");
  // Old Factory preview without receipt_mode → legacy count dialog from outsource_unconfirmed_qty.
  const old = realReceiptPreview(); delete old.preview_result.receipt_mode; delete old.preview_result.receipt_required_qty; delete old.preview_result.receipt_steps;
  const legacy = core.outsourceReceiptAction(old, true);
  assert.equal(legacy.snapshot.receiptMode, "legacy_count");
  assert.equal(legacy.snapshot.receiptRequiredQty, 12);
});

check("real Factory final reject shape (rejected + failure_detail) asks; STALE without detail refreshes", () => {
  // StationReportApplier.cs :90-92 + WithSnapshot :276-301; StationCommandSources.cs :159-161 wraps {report, guard}.
  const detail = { previous_step_name: "研磨", vendor_name: "丙廠", doc4_numbers: ["D4-1"], unconfirmed_qty: 6, receipt_mode: "count",
    receipt_required_qty: 6, receipt_steps: [{ index_sn: 3, process_name: "研磨", vendor_name: "丙廠", unconfirmed_qty: 6 }],
    expected_doc4_fingerprint: FP, doc4_line_ids: ["L1"] };
  const final = (code, withDetail = true) => ({ command_uuid: UUID_REPORT, command_type: "report", status: "rejected", reject_code: code, reject_message: "msg",
    preview_result: null, legacy_snapshot: { report: { guard: { code }, ...(withDetail ? { failure_detail: detail } : {}) }, guard: { code } } });
  const ask = core.outsourceReceiptAction(final("PREV_OUTSOURCE_RECEIPT_QTY_INVALID"), true);
  assert.equal(ask.kind, "ask"); assert.equal(ask.source, "reject"); assert.equal(ask.snapshot.receiptRequiredQty, 6); assert.equal(ask.message, "msg");
  assert.equal(core.outsourceReceiptAction(final("PREV_OUTSOURCE_RECEIPT_STALE", false), true).kind, "refresh-preview");
});

check("confirmed preview receipt carries into the final; finalAfterFreshPreview re-sends the final", () => {
  const previewArgs = core.withOutsourceReceipt(core.buildSubmitArgs(validInput({ outsourceReceiptDialogEnabled: true }), UUID_RETRY, true), 12, FP, UUID_PREVIEW);
  const allowedPreview = { command_uuid: UUID_PREVIEW, command_type: "report_preview", status: "previewed", preview_result: { ...COMPLETE_PREVIEW, guard_evaluated_after_receipt: true } };
  assert.deepEqual(core.confirmedPreviewReceipt(previewArgs, allowedPreview), { previousOutsourceReceiptQty: 12, expectedDoc4Fingerprint: FP });
  assert.equal(core.confirmedPreviewReceipt({ ...previewArgs, p_command_uuid: UUID_REPORT }, allowedPreview), null, "other preview's receipt is never reused");
  assert.equal(core.confirmedPreviewReceipt(previewArgs, realReceiptPreview()), null, "blocked preview carries nothing");
  assert.equal(core.confirmedPreviewReceipt(core.withoutOutsourceReceipt(previewArgs, UUID_REPORT), { ...allowedPreview, command_uuid: UUID_REPORT }), null);
  const final = core.buildSubmitArgs(validInput({ outsourceReceiptDialogEnabled: true, previousOutsourceReceiptQty: 12, expectedDoc4Fingerprint: FP }), UUID_REPORT, false);
  assert.equal(final.p_previous_outsource_receipt_qty, 12);
  assert.equal(final.p_expected_doc4_fingerprint, FP);
  const fresh = core.refreshOutsourceReceiptPreview(final, UUID_RETRY);
  assert.equal(fresh.p_preview, true); assert.equal(fresh.p_acks, null); assert.equal(fresh.p_previous_outsource_receipt_qty, null);
  const next = core.finalAfterFreshPreview(final, previewArgs, allowedPreview, "44444444-4444-4444-8444-444444444444");
  assert.equal(next.p_preview, false);
  assert.equal(next.p_command_uuid, "44444444-4444-4444-8444-444444444444");
  assert.equal(next.p_client_guard_snapshot.preview_command_uuid, UUID_PREVIEW);
  assert.equal(next.p_previous_outsource_receipt_qty, 12);
  assert.throws(() => core.finalAfterFreshPreview(final, previewArgs, realReceiptPreview(), "44444444-4444-4444-8444-444444444444"), { code: "PREVIEW_NOT_ALLOWED" });
});

check("operator message keys map guard codes to plain-language sentences", () => {
  assert.equal(core.operatorMessageKey("PREV_OUTSOURCE_NOT_RECEIVED"), "simple_block_receipt");
  assert.equal(core.operatorMessageKey("QTY_EXCEEDS_AVAILABLE"), "simple_block_qty_exceeds");
  assert.equal(core.operatorMessageKey("STATION_NOT_STARTED"), "simple_block_not_started");
  assert.equal(core.operatorMessageKey("ORDER_MISMATCH"), "simple_block_changed");
  // 2026-11-12 A03: a data guard was shown as "order just changed, press again" and operators kept retrying.
  assert.equal(core.operatorMessageKey("LEGACY_STATE_INCONSISTENT"), "simple_block_data");
  assert.equal(core.operatorMessageKey("PREV_OUTSOURCE_RECEIPT_REQUIRED"), "simple_block_receipt");
  assert.equal(core.operatorMessageKey("SOMETHING_NEW"), "simple_block_generic");
  assert.equal(core.operatorMessageKey(""), "simple_block_generic");
  assert.equal(core.operatorMessageKey("OLD_ORDER_NEWER_OPEN", true), "simple_soft_old_order");
  assert.equal(core.operatorMessageKey("UNKNOWN_SOFT", true), "simple_soft_generic");
});

check("missing DOC4 defer ack is inert flag-off and retries with the exact Factory ack flag-on", () => {
  const code = core.MISSING_DOC4_DEFER_ACK;
  const guard = { code, hard: false, message: "缺委外單", Details: { ...COMPLETE_PREVIEW.legacy_snapshot.report.guard.Details } };
  const preview = { command_uuid: UUID_PREVIEW, command_type: "report_preview", status: "previewed", preview_result: {
    ...COMPLETE_PREVIEW, allowed: false, hard: false, guard_code: code, message: guard.message,
    previous_step_name: "熱處理", legacy_snapshot: { report: { guard } },
  } };
  assert.equal(core.resultCard(preview).kind, "preview-blocked", "flag off preserves the existing blocked result");
  assert.throws(() => core.retryPreviewWithAck(validInput(), preview, code, UUID_RETRY), { code: "INVALID_ACK" });
  const options = { enableMissingDoc4DeferAck: true };
  const card = core.resultCard(preview, options);
  assert.equal(card.kind, "preview-soft");
  assert.equal(card.missingDoc4Defer, true);
  const retry = core.retryPreviewWithAck(core.buildSubmitArgs(validInput(), UUID_REPORT, true), preview, code, UUID_RETRY, null, options);
  assert.equal(retry.p_preview, false);
  assert.deepEqual(retry.p_acks, [code]);
  assert.notEqual(retry.p_command_uuid, UUID_REPORT);
});

check("report limit hint requires the complete additive field set and distinguishes station/outsource", () => {
  assert.deepEqual(core.reportLimitHint({ available: 12, previous_station_code: "A01", previous_step_name: "車床", previous_reported_good: 38 }),
    { key: "report_limit_available_station", params: { available: 12, station: "A01", reported: 38 } });
  assert.deepEqual(core.reportLimitHint({ available: 0, previous_station_code: "A01", previous_step_name: "車床", previous_reported_good: 38 }),
    { key: "report_limit_wait_station", params: { station: "A01" } });
  assert.deepEqual(core.reportLimitHint({ available: 0, previous_station_code: null, previous_step_name: "熱處理", previous_reported_good: 38 }),
    { key: "report_limit_wait_outsource", params: { step: "熱處理" } });
  assert.equal(core.reportLimitHint({ available: 12, previous_station_code: "A01", previous_step_name: "車床" }), null,
    "old Factory payload without the additive field set stays unchanged");
});

// Real shadow preview (2026-11-13 A03 XX01202610210005 第 1 道, order 161, report 163, Factory flag
// StationCommands:ReportFirstStepOverrunAllowedEnabled on): ops/codex-inbox/20261113-1010-a03-first-step-overrun/
// r2-a-preview-163-flag-on.log, preview_result trimmed to the fields the App reads.
const OVERRUN_PREVIEW_ROW = {
  command_uuid: "85e5ea7b-572c-4a2c-8f64-40c8e80e1a23", command_type: "report_preview", status: "previewed",
  preview_result: {
    status: "previewed", allowed: true, guard_code: null, hard: false, message: "可送出",
    legacy_snapshot: { report: { station: "A03", order_no: "XX01202610210005", index_sn: 1, order_qty: 161, available: 161, good: 163, fail: 0,
      guard: { code: "", hard: false, message: "可送出", Details: {
        prev_kind: "SELF_PART_FIRST_INPUT", prev_index_sn: 1, previous_station_code: "", previous_step_name: "", previous_reported_good: 0,
        supply: 161, done_c: 0, available: 161, tol: 0, requested: 163, predicted_ac03_qty: 0, order_start: "2026-11-12T15:41:07",
        effective_need: 161, acks: [], self_part_first_input: true,
        first_step_overrun: true, over_available_qty: 2, overrun_order_qty: 161, reported_after: 163, over_order_qty: 2, over_effective_need_qty: 2,
        notices: [{ Code: "FIRST_STEP_OVERRUN", Message: "第一道超過工單數量報工：本次 163 件、報完累計 163 件，工單 161 件（多 2 件）。請生管核對。" }],
      } } } },
    notices: [{ code: "FIRST_STEP_OVERRUN", message: "第一道超過工單數量報工：本次 163 件、報完累計 163 件，工單 161 件（多 2 件）。請生管核對。" }],
    command_uuid: "85e5ea7b-572c-4a2c-8f64-40c8e80e1a23", available: 161, supply: 161, done_c: 0, prev_index_sn: 1, prev_kind: "SELF_PART_FIRST_INPUT",
    previous_station_code: "", previous_step_name: "", previous_reported_good: 0, predicted_ac03_qty: 0,
    order_qty: 161, order_start: "2026-11-12T15:41:07", shown_at: "2026-11-13T10:25:36.7222233+08:00",
  },
};
function withoutOverrunKeys(row) {
  const copy = structuredClone(row);
  const details = copy.preview_result.legacy_snapshot.report.guard.Details;
  ["first_step_overrun", "over_available_qty", "overrun_order_qty", "reported_after", "over_order_qty", "over_effective_need_qty", "notices"].forEach((key) => delete details[key]);
  delete copy.preview_result.notices;
  return copy;
}

check("first-step overrun: real shadow preview → one non-blocking reminder, nothing else changes", () => {
  const card = core.resultCard(OVERRUN_PREVIEW_ROW);
  assert.equal(card.kind, "previewed", "still an allowed preview (no confirm, no soft state)");
  assert.equal(card.allowed, true);
  assert.equal(card.guardCode, "");
  assert.deepEqual(card.overrunNotice, { key: "report_first_step_overrun", params: { n: 2, order: 161 } });
  assert.deepEqual(core.firstStepOverrunNotice(OVERRUN_PREVIEW_ROW.preview_result), card.overrunNotice);
  // What is sent is unchanged: the guard snapshot is identical with and without the new keys.
  const plain = withoutOverrunKeys(OVERRUN_PREVIEW_ROW);
  assert.deepEqual(core.buildClientGuardSnapshot(OVERRUN_PREVIEW_ROW), core.buildClientGuardSnapshot(plain));
  const plainCard = core.resultCard(plain);
  assert.equal(plainCard.overrunNotice, null, "today's Factory (no keys) → no reminder");
  const { overrunNotice: _a, values: _v1, preview: _p1, ...rest } = card;
  const { overrunNotice: _b, values: _v2, preview: _p2, ...plainRest } = plainCard;
  assert.deepEqual(rest, plainRest, "every other card field is identical");
});

check("first-step overrun reminder needs first_step_overrun=true, over_order_qty>0 and an allowed preview", () => {
  const result = OVERRUN_PREVIEW_ROW.preview_result;
  const patch = (fields, top = {}) => {
    const copy = structuredClone(result);
    Object.assign(copy.legacy_snapshot.report.guard.Details, fields);
    return Object.assign(copy, top);
  };
  assert.equal(core.firstStepOverrunNotice(patch({ over_order_qty: 0 })), null, "over available but not over the order → no reminder");
  assert.equal(core.firstStepOverrunNotice(patch({ first_step_overrun: false })), null);
  assert.equal(core.firstStepOverrunNotice(patch({ first_step_overrun: "true" })), null, "must be boolean true");
  assert.equal(core.firstStepOverrunNotice(patch({ over_order_qty: "2" })), null, "must be an integer");
  assert.equal(core.firstStepOverrunNotice(patch({ overrun_order_qty: undefined })), null);
  assert.equal(core.firstStepOverrunNotice(patch({}, { allowed: false, hard: false, guard_code: "EXCEEDS_ORDER_QTY" })), null, "blocked / soft previews keep their own message");
  assert.equal(core.firstStepOverrunNotice(null), null);
  assert.equal(core.firstStepOverrunNotice({ allowed: true }), null);
  assert.deepEqual(core.firstStepOverrunNotice(patch({ over_order_qty: 40, overrun_order_qty: 1000 })), { key: "report_first_step_overrun", params: { n: 40, order: 1000 } });
  assert.equal(core.resultCard({ command_type: "report", status: "applied", good_qty: 163 }).overrunNotice, undefined, "final results carry no reminder");
});

check("first-step overrun reminder text (zh-Hant exact, vi draft)", () => {
  const i18n = require("./i18n.js");
  i18n.setLanguage("zh-Hant");
  assert.equal(i18n.t("report_first_step_overrun", { n: 2, order: 161 }), "這次比開單數量多 2 件（開單 161 件）。第一道不限數量，可以直接送出。");
  i18n.setLanguage("vi");
  assert.match(i18n.t("report_first_step_overrun", { n: 2, order: 161 }), /2 sản phẩm.*161 sản phẩm/);
  i18n.setLanguage("zh-Hant");
});

check("Factory uppercase DOC4 fingerprint is sent lowercase: cloud RPC only accepts ^[0-9a-f]{64}$", () => {
  const upper = "96157502FE7B0374C0811BA38272BE11CD6368DE3631B0FE58FFFC5F11390B3B";
  const lower = upper.toLowerCase();
  const prev = { p_command_uuid: "11111111-1111-4111-8111-111111111111", p_previous_outsource_receipt_qty: null, p_expected_doc4_fingerprint: null };
  const next = core.withOutsourceReceipt(prev, 3400, upper, "22222222-2222-4222-8222-222222222222");
  assert.equal(next.p_expected_doc4_fingerprint, lower);
  assert.match(next.p_expected_doc4_fingerprint, /^[0-9a-f]{64}$/);
});

// Real shadow preview (2026-11-13 A03 XX01202610210005 第 1 道, order 161, report 163, overrun flag OFF):
// ops/codex-inbox/20261113-1010-a03-first-step-overrun/r2-a-preview-163-flag-off.log, trimmed to read fields.
const QTY_BLOCK_PREVIEW_ROW = {
  command_uuid: "61acc77f-923a-46b9-a14c-d6764c0c9311", command_type: "report_preview", status: "previewed",
  preview_result: {
    status: "previewed", allowed: false, guard_code: "QTY_EXCEEDS_AVAILABLE", hard: true,
    message: "第 1 道只夠再報 161 件，請先報前一道或找生管。",
    legacy_snapshot: { report: { station: "A03", order_no: "XX01202610210005", index_sn: 1, order_qty: 161, available: 161, good: 163, fail: 0,
      guard: { code: "QTY_EXCEEDS_AVAILABLE", hard: true, message: "第 1 道只夠再報 161 件，請先報前一道或找生管。", Details: {
        prev_kind: "SELF_PART_FIRST_INPUT", prev_index_sn: 1, previous_station_code: "", previous_step_name: "", previous_reported_good: 0,
        supply: 161, done_c: 0, available: 161, tol: 0, requested: 163, effective_need: 161, acks: [], self_part_first_input: true,
      } } } },
    command_uuid: "61acc77f-923a-46b9-a14c-d6764c0c9311", available: 161, supply: 161, done_c: 0, prev_index_sn: 1, prev_kind: "SELF_PART_FIRST_INPUT",
    previous_station_code: "", previous_step_name: "", previous_reported_good: 0, predicted_ac03_qty: 0, order_qty: 161,
  },
};

check("hard QTY_EXCEEDS_AVAILABLE (real shadow 163 vs 161) → max field value 161", () => {
  const card = core.resultCard(QTY_BLOCK_PREVIEW_ROW);
  assert.equal(card.kind, "preview-blocked");
  assert.equal(card.reportLimitHint, null, "first step has no previous station/step → old hint stays silent (the field bug)");
  assert.deepEqual(core.quantityLimitBlock(QTY_BLOCK_PREVIEW_ROW, { enteredQty: "163", requestedQty: 163 }), { code: "QTY_EXCEEDS_AVAILABLE", max: 161, entered: 163 });
  // Machine-total field with 100 already reported: 263 entered → 163 requested, only 161 left → field max 261.
  assert.deepEqual(core.quantityLimitBlock(QTY_BLOCK_PREVIEW_ROW, { enteredQty: 263, requestedQty: 163 }), { code: "QTY_EXCEEDS_AVAILABLE", max: 261, entered: 263 });
  // Tolerance from the guard details widens the limit.
  const tol = structuredClone(QTY_BLOCK_PREVIEW_ROW); tol.preview_result.legacy_snapshot.report.guard.Details.tol = 1;
  assert.equal(core.quantityLimitBlock(tol, { enteredQty: 163, requestedQty: 163 }).max, 162);
  // Number only in the guard details (no top-level available) still works.
  const detailsOnly = structuredClone(QTY_BLOCK_PREVIEW_ROW); delete detailsOnly.preview_result.available;
  assert.equal(core.quantityLimitBlock(detailsOnly, { enteredQty: 163, requestedQty: 163 }).max, 161);
  // Final (non-preview) hard reject with the guard snapshot.
  const finalRow = { command_type: "report", status: "rejected", reject_code: "QTY_EXCEEDS_AVAILABLE", reject_message: "x",
    legacy_snapshot: QTY_BLOCK_PREVIEW_ROW.preview_result.legacy_snapshot };
  assert.equal(core.resultCard(finalRow).kind, "hard");
  assert.deepEqual(core.quantityLimitBlock(finalRow, { enteredQty: 163, requestedQty: 163 }), { code: "QTY_EXCEEDS_AVAILABLE", max: 161, entered: 163 });
  // Nothing left (previous step not reported yet) or already over: no suggested number; today's sentence stays.
  for (const avail of [0, -5]) {
    const none = structuredClone(QTY_BLOCK_PREVIEW_ROW);
    none.preview_result.available = avail; none.preview_result.legacy_snapshot.report.guard.Details.available = avail;
    assert.deepEqual(core.quantityLimitBlock(none, { enteredQty: 100, requestedQty: 10 }), { code: "QTY_EXCEEDS_AVAILABLE", max: null, entered: null }, `available ${avail}`);
  }
});

check("quantity limit: missing number → max null (keep today's sentence); other codes → null", () => {
  const noNumber = structuredClone(QTY_BLOCK_PREVIEW_ROW);
  delete noNumber.preview_result.available; delete noNumber.preview_result.legacy_snapshot;
  assert.deepEqual(core.quantityLimitBlock(noNumber, { enteredQty: 163, requestedQty: 163 }), { code: "QTY_EXCEEDS_AVAILABLE", max: null, entered: null });
  assert.deepEqual(core.quantityLimitBlock(QTY_BLOCK_PREVIEW_ROW, {}), { code: "QTY_EXCEEDS_AVAILABLE", max: null, entered: null }, "no field value → no number");
  assert.equal(core.quantityLimitBlock(QTY_BLOCK_PREVIEW_ROW, { enteredQty: "abc", requestedQty: 163 }).max, null);
  assert.equal(core.quantityLimitBlock(QTY_BLOCK_PREVIEW_ROW, { enteredQty: 1, requestedQty: 163 }).max, null, "negative max → no number");
  assert.equal(core.quantityLimitBlock({ command_type: "report_preview", status: "rejected", reject_code: "QTY_EXCEEDS_AVAILABLE" }, { enteredQty: 163, requestedQty: 163 }).max, null);
  assert.deepEqual(core.quantityLimitBlock({ command_type: "report", status: "rejected", reject_code: "INVALID_REPORT_QTY" }, { enteredQty: 5, requestedQty: 5 }),
    { code: "INVALID_REPORT_QTY", max: null, entered: null }, "INVALID_REPORT_QTY is a quantity fix without a number");
  for (const code of ["STALE_COMMAND", "ORDER_MISMATCH", "GUARD_STATE_CHANGED", "AUTO_PULL_WOULD_GO_NEGATIVE", "STATION_NOT_STARTED", "EXCEEDS_ORDER_QTY"]) {
    assert.equal(core.quantityLimitBlock({ command_type: "report", status: "rejected", reject_code: code }, { enteredQty: 163, requestedQty: 163 }), null, code);
  }
  assert.equal(core.quantityLimitBlock(OVERRUN_PREVIEW_ROW, { enteredQty: 163, requestedQty: 163 }), null, "allowed preview → null");
  const soft = structuredClone(QTY_BLOCK_PREVIEW_ROW);
  Object.assign(soft.preview_result, { guard_code: "EXCEEDS_ORDER_QTY", hard: false });
  assert.equal(core.resultCard(soft).kind, "preview-soft");
  assert.equal(core.quantityLimitBlock(soft, { enteredQty: 163, requestedQty: 163 }), null, "soft confirm unchanged");
  assert.equal(core.quantityLimitBlock(null), null);
  assert.deepEqual([...core.QTY_FIX_CODES], ["QTY_EXCEEDS_AVAILABLE", "INVALID_REPORT_QTY"]);
});

check("quantity limit texts (zh-Hant exact, vi draft) and the 改數量 label", () => {
  const i18n = require("./i18n.js");
  i18n.setLanguage("zh-Hant");
  assert.equal(i18n.t("simple_block_qty_max", { n: 161, entered: 163 }), "這一道最多只能報 161 件（目前填 163 件）。請改成 161 件以內再送出；機台上真的做比較多，請告訴生管。");
  assert.equal(i18n.t("simple_report_fix_qty"), "改數量");
  assert.equal(i18n.t("simple_report_resubmit"), "重新送出");
  i18n.setLanguage("vi");
  assert.match(i18n.t("simple_block_qty_max", { n: 161, entered: 163 }), /tối đa 161 .*163 .*161/);
  assert.equal(i18n.t("simple_report_fix_qty"), "Sửa số lượng");
  i18n.setLanguage("zh-Hant");
});

check("reported baseline flag preserves old args and adds only a valid final pair", () => {
  const off = core.buildSubmitArgs(validInput(), UUID_REPORT, false);
  const on = core.buildSubmitArgs(validInput({ sendReportedBaseline: true, expectedReportedGood: 12, expectedReportedFail: 3 }), UUID_REPORT, false);
  assert.deepEqual(Object.keys(off), Object.keys(core.buildSubmitArgs(validInput({ sendReportedBaseline: false, expectedReportedGood: 12, expectedReportedFail: 3 }), UUID_REPORT, false)));
  assert.equal(on.p_expected_reported_good, 12);
  assert.equal(on.p_expected_reported_fail, 3);
  for (const values of [[12, null], [null, 3], [-1, 3], [12, -1], [1.5, 3]]) {
    const args = core.buildSubmitArgs(validInput({ sendReportedBaseline: true, expectedReportedGood: values[0], expectedReportedFail: values[1] }), UUID_REPORT, false);
    assert.equal("p_expected_reported_good" in args, false, String(values));
    assert.equal("p_expected_reported_fail" in args, false, String(values));
  }
  const preview = core.buildSubmitArgs(validInput({ sendReportedBaseline: true, expectedReportedGood: 12, expectedReportedFail: 3 }), UUID_PREVIEW, true);
  assert.equal("p_expected_reported_good" in preview, false);
  assert.equal("p_expected_reported_fail" in preview, false);
});

check("reported baseline drift is terminal and cannot enter soft retry", () => {
  const row = { command_type: "report", status: "rejected", reject_code: "REPORTED_BASELINE_CHANGED" };
  const card = core.resultCard(row);
  assert.equal(card.kind, "baseline-changed");
  assert.equal(card.message, "已報數量已變更，請重新整理後再報工");
  assert.equal(core.softRejectEnabled(row.reject_code), false);
  assert.equal(core.reportedBaselineChanged(row), true);
  assert.equal(core.reportedBaselineChanged({ code: "REPORTED_BASELINE_CHANGED" }), true);
  assert.equal(core.reportedBaselineChanged({ details: "REPORTED_BASELINE_CHANGED" }), true);
  assert.equal(core.reportedBaselineChanged({ hint: "retry: REPORTED_BASELINE_CHANGED" }), true);
  assert.equal(core.reportedBaselineChanged(new Error("RPC failed: REPORTED_BASELINE_CHANGED")), true);
  assert.equal(core.reportedBaselineChanged(new Error("network timeout")), false);
});

console.log("STATION_REPORT_CONTRACT PASS");
