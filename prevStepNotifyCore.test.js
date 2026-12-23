// 上一道擋住：白話＋通知生管（prevStepNotifyCore.js）純邏輯＋ app.js / config 接線測試。不連任何後端。
// `node --test prevStepNotifyCore.test.js`
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const core = require("./prevStepNotifyCore.js");
const i18n = require("./i18n.js");

const zh = JSON.parse(fs.readFileSync(path.join(__dirname, "locales/zh-Hant.json"), "utf8"));
const vi = JSON.parse(fs.readFileSync(path.join(__dirname, "locales/vi.json"), "utf8"));
const app = fs.readFileSync(path.join(__dirname, "app.js"), "utf8");
const html = fs.readFileSync(path.join(__dirname, "index.html"), "utf8");

const previewBlocked = (details, extra = {}) => ({
  command_type: "report_preview", status: "previewed",
  preview_result: { allowed: false, hard: true, guard_code: "QTY_EXCEEDS_AVAILABLE", available: 42, requested: 60,
    previous_station_code: "A01", previous_step_name: "車床", previous_reported_good: 100,
    legacy_snapshot: { report: { guard: { code: "QTY_EXCEEDS_AVAILABLE", hard: true, Details: details } } }, ...extra },
});

test("flags default off in config.js and config.example.js", () => {
  for (const file of ["config.js", "config.example.js"]) {
    const source = fs.readFileSync(path.join(__dirname, file), "utf8");
    for (const flag of ["enablePrevStepBlockHint", "enablePrevStepNotify", "hideLegacyReportForStationMachines"]) {
      // 2026-11-15 rollout: config.js may carry hint/notify = true (owner pack 20261115-prevstep-enable); config.example.js and hideLegacy stay false.
      const allowOn = file === "config.js" && flag !== "hideLegacyReportForStationMachines";
      assert.match(source, new RegExp(`\\n\\s*${flag}: ${allowOn ? "(false|true)" : "false"},`), `${file} ${flag}`);
    }
  }
  assert.equal(core.hintEnabled({}), false);
  assert.equal(core.notifyEnabled({}), false);
  assert.equal(core.hintEnabled({ enablePrevStepNotify: true }), true, "notify implies the hint");
  assert.equal(core.boardAllowed({ enablePrevStepNotify: true }, "operator"), false);
  assert.equal(core.boardAllowed({ enablePrevStepNotify: true }, "planner"), true);
  assert.equal(core.boardAllowed({ enablePrevStepBlockHint: true }, "admin"), false, "board needs the notify flag");
});

test("report preview QTY_EXCEEDS_AVAILABLE from previous machine names machine, step and short qty", () => {
  const info = core.blockInfo(previewBlocked({ prev_index_sn: 3, prev_kind: "INHOUSE", previous_station_code: "A01", previous_step_name: "車床", blocked_short_qty: 18 }));
  assert.deepEqual(info, { code: "QTY_EXCEEDS_AVAILABLE", station: "A01", indexSn: 3, stepName: "車床", vendor: "", shortQty: 18, outsource: false });
  assert.deepEqual(core.message(info), { key: "prev_block_qty_station", params: { station: "A01", index: 3, step: "車床", vendor: "—", short: 18 } });
  assert.match(i18n.t("prev_block_qty_station", core.message(info).params), /^卡在上一道 A01（第 3 道，車床）：還差 18 件。請找 A01 先報工/);
});

test("older Factory without blocked_short_qty derives it from requested/available; missing station falls back", () => {
  const info = core.blockInfo(previewBlocked({ prev_index_sn: 3, prev_kind: "INHOUSE" }));
  assert.equal(info.shortQty, 18);
  assert.equal(info.station, "A01", "preview_result.previous_station_code (#1120)");
  const bare = core.blockInfo({ ...previewBlocked({ prev_index_sn: 2 }), preview_result: { allowed: false, guard_code: "QTY_EXCEEDS_AVAILABLE",
    legacy_snapshot: { report: { guard: { code: "QTY_EXCEEDS_AVAILABLE", Details: { prev_index_sn: 2 } } } } } });
  assert.deepEqual(core.message(bare), { key: "prev_block_qty_index", params: { station: "", index: 2, step: "—", vendor: "—", short: "?" } });
});

test("first step / order-limited QTY_EXCEEDS_AVAILABLE is not a previous-step block", () => {
  assert.equal(core.blockInfo(previewBlocked({ prev_index_sn: 0, prev_kind: "FIRST_INPUT" })), null);
  assert.equal(core.blockInfo(previewBlocked({})), null);
});

test("outsource previous step names vendor instead of a machine", () => {
  const info = core.blockInfo(previewBlocked({ prev_index_sn: 3, prev_kind: "OUTSOURCE", blocked_by_outsource: true, previous_step_name: "熱處理", previous_vendor_name: "協力廠", previous_station_code: "" }));
  assert.equal(info.outsource, true);
  assert.equal(info.station, "");
  assert.equal(core.message(info).key, "prev_block_qty_outsource");
  assert.match(i18n.t("prev_block_qty_outsource", core.message(info).params), /廠商 協力廠/);
});

test("final report reject reads legacy_snapshot.report.guard", () => {
  const row = { command_type: "report", status: "rejected", reject_code: "QTY_EXCEEDS_AVAILABLE",
    legacy_snapshot: { report: { guard: { code: "QTY_EXCEEDS_AVAILABLE", prev_index_sn: 2, details: { previous_station_code: "a05", previous_step_name: "車床", blocked_short_qty: 5 } } } } };
  assert.deepEqual(core.blockInfo(row), { code: "QTY_EXCEEDS_AVAILABLE", station: "A05", indexSn: 2, stepName: "車床", vendor: "", shortQty: 5, outsource: false });
});

test("allowed / pending / unrelated rows give null", () => {
  assert.equal(core.blockInfo({ ...previewBlocked({ prev_index_sn: 3 }), preview_result: { allowed: true } }), null);
  assert.equal(core.blockInfo({ command_type: "report", status: "pending" }), null);
  assert.equal(core.blockInfo({ command_type: "report", status: "rejected", reject_code: "LEGACY_STATE_INCONSISTENT" }), null);
  assert.equal(core.blockInfo(null), null);
  assert.equal(core.blockInfo({ command_type: "start", status: "rejected", reject_code: "PREVIOUS_STEP_OPEN" }), null);
});

test("close PREVIOUS_STEP_OPEN uses the Factory snapshot (#1149) and degrades without it", () => {
  const withStation = core.blockInfo({ command_type: "close", status: "rejected", reject_code: "PREVIOUS_STEP_OPEN",
    legacy_snapshot: { guard: { code: "PREVIOUS_STEP_OPEN", hard: false }, previous_station_code: "A05", previous_index_sn: 2 } });
  assert.deepEqual(core.message(withStation), { key: "prev_block_close_station", params: { station: "A05", index: 2, step: "—", vendor: "—", short: "?" } });
  assert.equal(i18n.t("prev_block_close_station", core.message(withStation).params), "上一道 A05（第 2 道）還沒關站。請找 A05 關站，或找生管。");
  const older = core.blockInfo({ command_type: "close", status: "rejected", reject_code: "PREVIOUS_STEP_OPEN", legacy_snapshot: {} });
  assert.equal(core.message(older).key, "prev_block_close_generic");
});

test("outsource receipt required uses the receipt snapshot", () => {
  const row = { command_type: "report_preview", status: "rejected", reject_code: "PREV_OUTSOURCE_RECEIPT_REQUIRED" };
  const info = core.blockInfo(row, { receipt: { previousStepName: "熱處理", receiptRequiredQty: 30, receiptSteps: [{ indexSn: 2, processName: "熱處理", vendorName: "協力廠" }] } });
  assert.deepEqual(info, { code: "PREV_OUTSOURCE_RECEIPT_REQUIRED", station: "", indexSn: 2, stepName: "熱處理", vendor: "協力廠", shortQty: 30, outsource: true });
  assert.equal(core.message(info).key, "prev_block_receipt");
});

test("notify payload is validated and matches the cloud RPC contract", () => {
  const info = core.blockInfo(previewBlocked({ prev_index_sn: 3, previous_station_code: "A01", previous_step_name: "車床", blocked_short_qty: 18 }));
  const payload = core.buildNotifyPayload(info, { machineCode: "a03", workOrderNo: "XX01202606120005", processOrder: 4, messageText: "m" });
  assert.deepEqual(Object.keys(payload).sort(), ["blocking_machine_code", "blocking_process_order", "blocking_step_name", "blocking_vendor_name",
    "machine_code", "message", "process_order", "reason_code", "short_qty", "work_order_no"]);
  assert.equal(payload.machine_code, "A03");
  assert.equal(payload.blocking_machine_code, "A01");
  assert.equal(payload.process_order, 4);
  assert.equal(core.buildNotifyPayload(info, { machineCode: "A03", workOrderNo: "", processOrder: 4, messageText: "m" }), null);
  assert.equal(core.buildNotifyPayload(info, { machineCode: "A03", workOrderNo: "X", processOrder: null, messageText: "m" }), null);
  assert.equal(core.buildNotifyPayload(info, { machineCode: "A03", workOrderNo: "X", processOrder: 1, messageText: "" }), null);
  assert.equal(core.buildNotifyPayload(null, { machineCode: "A03", workOrderNo: "X", processOrder: 1, messageText: "m" }), null);
  assert.equal(core.buildNotifyPayload(info, { machineCode: "A03", workOrderNo: "X", processOrder: 1, messageText: "x".repeat(900) }).message.length, 500);
});

test("notify result / error keys", () => {
  assert.equal(core.notifyResultKey({ result: "created" }), "prev_block_notify_sent");
  assert.equal(core.notifyResultKey({ result: "repeated" }), "prev_block_notify_sent");
  assert.equal(core.notifyResultKey({ result: "throttled" }), "prev_block_notify_already");
  assert.equal(core.notifyResultKey(null), "prev_block_notify_failed");
  assert.equal(core.notifyErrorKey(new Error("404 PGRST202")), "prev_block_notify_unavailable");
  assert.equal(core.notifyErrorKey(new Error("MACHINE_NOT_ALLOWED")), "prev_block_notify_not_allowed");
  assert.equal(core.notifyErrorKey(new Error("boom")), "prev_block_notify_failed");
});

test("board line", () => {
  const line = core.boardLine({ id: "n1", machine_code: "A03", work_order_no: "XX1", process_order: 3, reason_code: "PREVIOUS_STEP_OPEN",
    blocking_machine_code: "A05", blocking_process_order: 2, notify_count: 2, last_notified_at: "2026-11-14T08:00:00Z", status: "open", message: "m" });
  assert.equal(line.machine, "A03");
  assert.equal(line.count, 2);
  assert.equal(line.message.key, "prev_block_close_station");
  assert.equal(core.boardLine({ reason_code: "OTHER" }), null);
});

test("legacy direct report is blocked only for smart-report A/B machines with the flag on (REPORT #9)", () => {
  const on = { hideLegacyReportForStationMachines: true, enableStationReport: true, stationReportMachines: ["A01", "A03", "B03"] };
  const enabled = { source: "supabase", settingsLoaded: true, smartReportEnabled: true };
  assert.equal(core.legacyReportBlocked(on, "a03", "noon", enabled), true);
  assert.equal(core.legacyReportBlocked(on, "B03", "finish", enabled), true);
  assert.equal(core.legacyReportBlocked(on, "A03", "dailyStart", enabled), false, "today-start is not a quantity report");
  assert.equal(core.legacyReportBlocked(on, "B01", "noon", enabled), false, "not on the smart-report list");
  assert.equal(core.legacyReportBlocked(on, "F01", "noon", enabled), false, "not an A/B machine");
  assert.equal(core.legacyReportBlocked({ ...on, stationReportMachines: ["*"] }, "A02", "noon", enabled), true);
  assert.equal(core.legacyReportBlocked({ ...on, hideLegacyReportForStationMachines: false }, "A03", "noon", enabled), false);
  assert.equal(core.legacyReportBlocked({ ...on, enableStationReport: false }, "A03", "noon", enabled), false);
  assert.equal(core.legacyReportBlocked(on, "A03", "noon", { ...enabled, source: "demo" }), false, "non-Supabase keeps fallback");
  assert.equal(core.legacyReportBlocked(on, "A03", "noon", { ...enabled, settingsLoaded: false }), false, "unloaded Factory settings keep fallback");
  assert.equal(core.legacyReportBlocked(on, "A03", "noon", { ...enabled, smartReportEnabled: false }), false, "Factory-disabled smart report keeps fallback");
  assert.equal(core.legacyReportBlocked(on, "A05", "noon", { ...enabled, smartReportEnabled: false, allowedMachines: ["A01", "A03", "A05", "B03"] }), true,
    "capability-only report machine cannot fall through to legacy submit when Factory settings are loaded but disabled");
  assert.equal(core.legacyReportBlocked(on, "A03", "noon", { ...enabled, smartReportEnabled: false, allowedMachines: ["A01", "B03"] }), false,
    "capability false removes a legacy-listed machine and preserves the old legacy path");
});

test("fieldReportBlockedMachines: listed machines never fall back to field_report_upsert, everything else unchanged", () => {
  const cfg = { enableStationReport: true, stationReportMachines: ["A04", "B03"], fieldReportBlockedMachines: ["B01", "B03"] };
  const cloud = { source: "supabase" };
  for (const state of [{}, { settingsLoaded: true }, { settingsLoaded: true, smartReportEnabled: true }]) {
    assert.equal(core.legacyReportBlocked(cfg, "b01", "noon", { ...cloud, ...state }), true, "not opened yet");
    assert.equal(core.legacyReportBlocked(cfg, "B03", "finish", { ...cloud, ...state }), true, "Factory switched off");
    for (const code of ["A01", "A04", "B05", "F01", "G01"]) assert.equal(core.legacyReportBlocked(cfg, code, "noon", { ...cloud, ...state }), false, code);
  }
  for (const type of ["dailyStart", "workStart", "abnormal", "afternoonCheck"]) assert.equal(core.legacyReportBlocked(cfg, "B01", type, cloud), false, type);
  assert.equal(core.legacyReportBlocked(cfg, "B01", "noon", { source: "demo" }), false);
  assert.equal(core.legacyReportBlocked({ ...cfg, fieldReportBlockedMachines: undefined }, "B01", "noon", cloud), false, "no list = unchanged");
  assert.equal(core.fieldReportNotOpen(cfg, "B01", cloud), true);
  assert.equal(core.fieldReportNotOpen(cfg, "B03", cloud), false, "on the APP list: button stays");
  assert.equal(core.fieldReportNotOpen({ ...cfg, stationReportMachines: ["A04"] }, "B03", cloud), true, "taken off the APP list");
  assert.equal(core.fieldReportNotOpen(cfg, "A01", cloud), false);
});

test("config.js: B01-B07 all opened for smart report (B01/B02 via the all-orders screen) and still never allowed on the legacy path; example stays empty", () => {
  const read = (file) => { const sandbox = { window: {} }; require("node:vm").runInNewContext(fs.readFileSync(path.join(__dirname, file), "utf8"), sandbox); return sandbox.window.MACHTILE_CONFIG; };
  const live = read("config.js");
  assert.deepEqual([...live.fieldReportBlockedMachines], ["B01", "B02", "B03", "B04", "B05", "B06", "B07"]);
  for (const key of ["stationReportMachines", "finishCloseMachines", "shortCompletionMachines", "closeShortGuardMachines", "standardFinishFlowMachines"]) {
    for (const code of live.fieldReportBlockedMachines) assert.ok(live[key].includes(code), `${key} ${code}`);
  }
  // 開工／暫停（開工填的機台數會走「補報」送出報工）只給已開放 APP 報工的機台：B 機名單要跟報工名單一致
  for (const code of live.fieldReportBlockedMachines) assert.ok(live.stationCommandMachines.includes(code), `stationCommandMachines ${code}`);
  // B01/B02 走全部掛單畫面（hmcAllOrdersMachines）；sticky／暫停接回名單與 B03–B07 一致（全部掛單機台 sticky 會自動讓位）
  for (const key of ["stickyCardPickMachines", "pausedResumeMachines", "hmcAllOrdersMachines"]) assert.deepEqual([...live[key]], [...live.fieldReportBlockedMachines], key);
  // 字面錨點（刻意跟 blocked 名單耦合之外再釘一次）：B03–B07 ＋ B01/B02
  assert.deepEqual([...live.fieldReportBlockedMachines], ["B01", "B02", "B03", "B04", "B05", "B06", "B07"]);
  for (const key of ["stationReportMachines", "stationCommandMachines", "hmcAllOrdersMachines"]) for (const code of ["B01", "B02", "B03", "B04", "B05", "B06", "B07"]) assert.ok(live[key].includes(code), `anchor ${key} ${code}`);
  for (const code of live.fieldReportBlockedMachines) assert.equal(core.fieldReportNotOpen(live, code, { source: "supabase" }), false, code);
  assert.deepEqual([...read("config.example.js").fieldReportBlockedMachines], []);
});

test("config.js rollback guard: a six-pallet machine (hmcPalletMap) on sticky／pausedResume must also be on hmcAllOrders; every B machine with start/pause must have APP report", () => {
  const sandbox = { window: {} }; require("node:vm").runInNewContext(fs.readFileSync(path.join(__dirname, "config.js"), "utf8"), sandbox); const live = sandbox.window.MACHTILE_CONFIG;
  const sixPallet = Object.keys(live.hmcPalletMap || {});
  assert.deepEqual(sixPallet.sort(), ["B01", "B02"]);
  for (const key of ["stickyCardPickMachines", "pausedResumeMachines"]) for (const code of sixPallet) {
    if (live[key].includes(code)) assert.ok(live.hmcAllOrdersMachines.includes(code), `${key} has ${code} but hmcAllOrdersMachines does not: six-pallet would fall into the pick-one-order card`);
  }
  for (const code of live.stationCommandMachines.filter((c) => /^B\d+$/.test(c))) assert.ok(live.stationReportMachines.includes(code), `stationCommandMachines ${code} without stationReportMachines (start backfill would bypass the report list)`);
});

test("app.js: sticky pick yields to the all-orders screen (first statement of machtileStickyPickEnabled)", () => {
  const app = fs.readFileSync(path.join(__dirname, "app.js"), "utf8");
  const m = app.match(/function machtileStickyPickEnabled\(name\) \{\r?\n\s*([^\r\n]*)/);
  assert.ok(m, "machtileStickyPickEnabled not found");
  assert.match(m[1], /^if \(machtileHmcAllOrdersEnabled\(name\)\) return false;/);
});

test("every i18n key the core can return exists in both languages", () => {
  const keys = ["prev_block_qty_station", "prev_block_qty_station_noshort", "prev_block_qty_outsource", "prev_block_qty_index",
    "prev_block_close_station", "prev_block_close_generic", "prev_block_receipt", "prev_block_notify", "prev_block_notify_sending",
    "prev_block_notify_sent", "prev_block_notify_already", "prev_block_notify_failed", "prev_block_notify_unavailable",
    "prev_block_notify_not_allowed", "prev_block_board_title", "prev_block_board_empty", "prev_block_board_unavailable",
    "prev_block_board_row", "prev_block_board_count", "prev_block_board_resolve", "legacy_report_blocked", "legacy_report_blocked_not_open"];
  for (const key of keys) {
    assert.equal(typeof zh[key], "string", `zh ${key}`);
    assert.equal(vi[key]?._draft, true, `vi ${key}`);
    assert.notEqual(i18n.t(key), key, `i18n.js ${key}`);
    assert.match(app + fs.readFileSync(path.join(__dirname, "prevStepNotifyCore.js"), "utf8"), new RegExp(`"${key}"`), `${key} referenced`);
  }
});

test("app.js wiring: script loaded, RPC names, flag-gated", () => {
  assert.match(html, /<script src="\.\/prevStepNotifyCore\.js\?v=[^"]+"><\/script>/);
  assert.ok(html.indexOf("prevStepNotifyCore.js") < html.indexOf("./app.js?v="), "core loads before app.js");
  assert.match(html, /<section id="prevStepBoard"[^>]* hidden><\/section>/);
  assert.equal(core.NOTIFY_RPC, "machtile_notify_prev_step_block");
  assert.equal(core.LIST_RPC, "machtile_prev_step_block_notices");
  assert.equal(core.RESOLVE_RPC, "machtile_resolve_prev_step_block_notice");
  assert.match(app, /if \(!machtilePrevStepCore \|\| !machtilePrevStepCore\.hintEnabled\(config\) \|\| !row\) return "";/);
  assert.match(app, /if \(machtileLegacyReportBlocked\(selectedOrder\.machine, activeReportType\)\) return;/);
});
