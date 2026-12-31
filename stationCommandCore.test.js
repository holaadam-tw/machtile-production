// 純邏輯測試，無相依：repo 根目錄執行 `node stationCommandCore.test.js`
process.env.TZ = "Asia/Taipei";
const c = require("./stationCommandCore.js");
let pass = 0, fail = 0;
const eq = (name, got, want) => {
  const g = JSON.stringify(got), w = JSON.stringify(want);
  if (g === w) { pass++; console.log("  PASS " + name); }
  else { fail++; console.log("  FAIL " + name + "\n        got  " + g + "\n        want " + w); }
};
const throws = (name, fn, msg) => {
  try { fn(); fail++; console.log("  FAIL " + name + " (did not throw)"); }
  catch (e) { if (!msg || String(e.message) === msg) { pass++; console.log("  PASS " + name); } else { fail++; console.log("  FAIL " + name + " threw " + e.message); } }
};

const UUID = "3f1c2b4a-5d6e-4f70-8a9b-0c1d2e3f4a5b";
const PID = "00000000-0000-4000-8000-000000000304";
const order = { id: "XX01202502050012", processId: PID, part: "HCG-06本體", drawing: "DRW-77", process: "車床加工", stationStep: 5, offStation: false };

console.log("== card close status ==");
eq("pending close", c.closeCardState({ status: "pending" }), { kind: "pending" });
eq("claimed close", c.closeCardState({ status: "claimed" }), { kind: "pending" });
eq("soft previous-step guard", c.closeCardState({ status: "rejected", legacy_snapshot: { guard: { code: "PREVIOUS_STEP_OPEN", hard: false } } }), { kind: "confirm" });
eq("other rejection", c.closeCardState({ status: "rejected", reject_code: "LOCK_TIMEOUT" }), { kind: "rejected", reason: "LOCK_TIMEOUT" });
eq("production-shaped applied snapshot", c.closeCardState({ status: "applied", legacy_snapshot: { kind: "close", Branch: "A", IndexSn: 3, OrderNo: "WO-1", Warning: "", station: "A03", ShortQty: 0, SimSetOk: true, next_step: null, StockInQty: 10, OperateLogId: 9 } }), { kind: "applied", text: "已關站", finishDisabled: true });
const newestClose = c.latestCloseByOrder([
  { machine_code: "A03", expected_order_no: "WO-1", expected_index_sn: 3, status: "rejected", legacy_snapshot: { guard: { code: "PREVIOUS_STEP_OPEN", hard: false } } },
  { machine_code: "A03", expected_order_no: "WO-1", expected_index_sn: 3, status: "applied" },
]);
eq("先 rejected 後 applied：applied 優先", newestClose.get("A03|WO-1|3").status, "applied");
const appliedThenRejected = c.latestCloseByOrder([
  { machine_code: "A04", expected_order_no: "WO-2", expected_index_sn: 2, status: "rejected" },
  { machine_code: "A04", expected_order_no: "WO-2", expected_index_sn: 2, status: "applied" },
]);
eq("applied 後 rejected 序列仍顯示已關站", c.closeCardState(appliedThenRejected.get("A04|WO-2|2")).text, "已關站");
eq("applied 後完工鈕 disabled", c.closeCardState(appliedThenRejected.get("A04|WO-2|2")).finishDisabled, true);

console.log("== parseFlag／enabledForMachine ==");
eq("沒設 → 關", c.flagIsOn(c.parseFlag(undefined)), false);
eq("空陣列 → 關", c.flagIsOn(c.parseFlag([])), false);
eq("true 不是合法值 → 關（不誤開全廠）", c.flagIsOn(c.parseFlag(true)), false);
eq("物件 → 關", c.flagIsOn(c.parseFlag({ A04: true })), false);
eq("[\" a04 \"] → 只開 A04", c.parseFlag([" a04 "]), { all: false, machines: ["A04"] });
eq("逗號字串也可以", c.parseFlag("A04, A05").machines, ["A04", "A05"]);
eq("* → 全部", c.parseFlag(["*"]).all, true);
const flagA04 = c.parseFlag(["A04"]);
eq("A04 開", c.enabledForMachine(flagA04, "A04"), true);
eq("A01 關", c.enabledForMachine(flagA04, "A01"), false);
eq("空代號 → 關", c.enabledForMachine(flagA04, ""), false);
eq("* → B03 也開", c.enabledForMachine(c.parseFlag("*"), "b03"), true);
const allCncMachines = ["A01", "A02", "A03", "A04", "A05", "B01", "B02", "B03", "B04", "B05", "B06", "B07"];
const allCncFlag = c.parseFlag(allCncMachines);
eq("12 台 CNC 名單逐台開啟（含 B07）", allCncMachines.map((machine) => c.enabledForMachine(allCncFlag, machine)), Array(12).fill(true));
eq("名單外機台不會意外開啟", c.enabledForMachine(allCncFlag, "C01"), false);
eq("完工關站：旗標關不送", c.finishCloseDecision({ enabled: false, machines: ["A04"], machineCode: "A04", reportType: "finish", serverStatus: "applied" }), { send: false, reason: "flag_off" });
eq("完工關站：白名單空不送", c.finishCloseDecision({ enabled: true, machines: [], machineCode: "A04", reportType: "finish", serverStatus: "applied" }), { send: false, reason: "flag_off" });
eq("完工關站：只有 finish applied 才送", c.finishCloseDecision({ enabled: true, machines: ["A04"], machineCode: "A04", reportType: "finish", serverStatus: "applied" }), { send: true, reason: "" });
eq("close 防重 key：同機台同單同道同 simulation 相同", c.closeSubmissionKey({ machineCode: " a04 ", orderNo: "xx01", step: 2, expectedSimulationId: "SIM-1" }), "A04|XX01|2|SIM-1");
eq("close 防重 key：缺 simulation fail closed", c.closeSubmissionKey({ machineCode: "A04", orderNo: "XX01", step: 2 }), "A04|XX01|2");
const closeFields = { machineCode: "A04", orderNo: "XX01", step: 2, expectedSimulationId: "SIM-1" };
eq("close 雙擊：第一筆 RPC 等待中擋第二筆", c.closeSubmissionBlocked(closeFields, new Set([c.closeSubmissionKey(closeFields)]), null), true);
eq("close 雙擊：第一筆已進 pending 仍擋第二筆", c.closeSubmissionBlocked(closeFields, new Set(), closeFields), true);
eq("close 重送：needsConfirmation pending 仍是阻擋者", c.closeSubmissionBlocked(closeFields, new Set(), { ...closeFields, view: { needsConfirmation: true } }), true);
eq("close 重送：pending 11 分鐘解鎖後不再擋", c.closeSubmissionBlocked(closeFields, new Set(), { ...closeFields, startedAt: 1, lastStatus: "pending" }, 11 * 60 * 1000 + 2), false);
eq("close 防重：不同道不擋", c.closeSubmissionBlocked({ ...closeFields, step: 3 }, new Set([c.closeSubmissionKey(closeFields)]), closeFields), false);
const appliedRow = { status: "applied", machine_code: "A04", expected_order_no: "XX01", expected_index_sn: 2, requested_at: "2026-11-20T00:10:00Z" };
eq("close applied：目前同單同道且關站晚於最近開工", c.appliedCloseIsCurrent(appliedRow, { machineCode: "A04", orderNo: "XX01", step: 2, actualStartAt: "2026-11-20T00:00:00Z" }), true);
eq("close applied：同單同道最近又開工則舊關站失效", c.appliedCloseIsCurrent(appliedRow, { machineCode: "A04", orderNo: "XX01", step: 2, actualStartAt: "2026-11-20T00:20:00Z" }), false);
eq("close applied：目前掛不同單道可保留歷史結果", c.appliedCloseIsCurrent(appliedRow, { machineCode: "A04", orderNo: "XX02", step: 3, actualStartAt: "2026-11-20T00:20:00Z" }), true);
eq("close applied：無開工時間只接受 24 小時內", c.appliedCloseIsCurrent(appliedRow, { machineCode: "A04", orderNo: "XX01", step: 2, nowMs: Date.parse("2026-11-21T00:09:00Z") }), true);
eq("close applied：無開工時間拒絕超過 24 小時", c.appliedCloseIsCurrent(appliedRow, { machineCode: "A04", orderNo: "XX01", step: 2, nowMs: Date.parse("2026-11-21T00:11:00Z") }), false);
const reopenCur = { machineCode: "A05", orderNo: "XX07", step: 2, actualStartAt: "2026-11-19T08:10:00Z" };
const closeA05 = { command_type: "close", status: "applied", machine_code: "A05", expected_order_no: "XX07", expected_index_sn: 2, requested_at: "2026-11-30T01:25:00Z" };
const startA05 = (at, over = {}) => ({ command_type: "start", status: "applied", machine_code: "A05", expected_order_no: "XX07", expected_index_sn: 2, requested_at: at, ...over });
eq("重開：關站後無更晚 start（雲端 actual_start_at 仍是首次開工）→ 仍鎖住", c.closeCardState(closeA05, reopenCur), { kind: "applied", text: "已關站", finishDisabled: true });
eq("重開：start 早於 close → 仍鎖住", c.closeCardState(closeA05, { ...reopenCur, latestStart: startA05("2026-11-30T00:00:00Z") }).finishDisabled, true);
eq("重開：close 後更晚的 applied start → 舊 close 過時、解鎖", c.closeCardState(closeA05, { ...reopenCur, latestStart: startA05("2026-12-03T00:46:00Z") }), null);
eq("重開：更晚但 start 未 applied → 仍鎖住", c.closeCardState(closeA05, { ...reopenCur, latestStart: startA05("2026-12-03T00:46:00Z", { status: "rejected" }) }).finishDisabled, true);
eq("重開：同機不同單的 start 不影響", c.closeCardState(closeA05, { ...reopenCur, latestStart: startA05("2026-12-03T00:46:00Z", { expected_order_no: "XX08" }) }).finishDisabled, true);
eq("重開：同單不同道的 start 不影響", c.closeCardState(closeA05, { ...reopenCur, latestStart: startA05("2026-12-03T00:46:00Z", { expected_index_sn: 3 }) }).finishDisabled, true);
eq("重開：不同機台的 start 不影響", c.closeCardState(closeA05, { ...reopenCur, latestStart: startA05("2026-12-03T00:46:00Z", { machine_code: "A04" }) }).finishDisabled, true);
const startMap = c.latestStartByOrder([closeA05, startA05("2026-12-01T00:00:00Z"), startA05("2026-12-03T00:46:00Z"), startA05("2026-12-02T00:00:00Z"), startA05("2026-12-04T00:00:00Z", { status: "pending" })]);
eq("latestStartByOrder：只收 applied start、取最新", [startMap.size, startMap.get("A05|XX07|2").requested_at], [1, "2026-12-03T00:46:00Z"]);
eq("latestCloseByOrder：忽略混在同一份查詢的 start 列", c.latestCloseByOrder([startA05("2026-12-03T00:46:00Z"), closeA05]).get("A05|XX07|2").command_type, "close");
for (const status of ["applied-late", "rejected", "previewed", "unknown"]) {
  eq(`完工關站：server ${status} 不送`, c.finishCloseDecision({ enabled: true, machines: ["A04"], machineCode: "A04", reportType: "finish", serverStatus: status }), { send: false, reason: "report_not_applied" });
}

console.log("== 單台報工今日開工分頁 ==");
eq("名單內 A04 → 隱藏今日開工", c.dailyStartReportVisible(flagA04, "A04"), false);
eq("名單外 A01 → 顯示今日開工", c.dailyStartReportVisible(flagA04, "A01"), true);
eq("名單內 flow 預設 dailyStart → 下一個可用分頁 noon", c.reportTypeForMachine("dailyStart", flagA04, "A04"), "noon");
eq("名單外 flow 預設 dailyStart → 維持 dailyStart", c.reportTypeForMachine("dailyStart", flagA04, "A01"), "dailyStart");
eq("其他分頁不動", ["workStart", "noon", "afternoonCheck", "finish"].map((type) => c.reportTypeForMachine(type, flagA04, "A04")), ["workStart", "noon", "afternoonCheck", "finish"]);

console.log("== isMultiStation ==");
eq("A04 單工站", c.isMultiStation("A04"), false);
eq("B03 多工站", c.isMultiStation("B03"), true);

console.log("== eligibility ==");
const base = { flag: flagA04, role: "operator", availability: "ready", machineCode: "A04", order };
eq("全部符合 → 顯示", c.eligibility(base), { ok: true, reason: "" });
eq("旗標關 → 不顯示", c.eligibility({ ...base, flag: c.parseFlag([]) }).reason, "flag_off");
eq("別台 → 不顯示", c.eligibility({ ...base, machineCode: "A01" }).reason, "flag_off");
eq("planner → 不顯示（RPC 只收 operator）", c.eligibility({ ...base, role: "planner" }).reason, "not_operator");
eq("沒有角色 → 不顯示", c.eligibility({ ...base, role: "" }).reason, "not_operator");
eq("橋接帳號 → 不顯示", c.eligibility({ ...base, isBridge: true }).reason, "not_operator");
eq("角色大小寫不影響", c.eligibility({ ...base, role: " Operator " }).ok, true);
eq("表還在探測 → 不顯示", c.eligibility({ ...base, availability: "probing" }).reason, "unavailable");
eq("表不存在 → 不顯示", c.eligibility({ ...base, availability: "missing" }).reason, "unavailable");
eq("沒工單 → 不顯示", c.eligibility({ ...base, order: null }).reason, "no_order");
eq("未排機 → 不顯示", c.eligibility({ ...base, isUnassignedBucket: true }).reason, "no_machine");
eq("已離站 → 不顯示", c.eligibility({ ...base, order: { ...order, offStation: true } }).reason, "off_station");
eq("沒有工序 id → 不顯示（開卡時要重讀）", c.eligibility({ ...base, order: { ...order, processId: "WO-1" } }).reason, "no_process");
eq("沒有第幾道 → 不顯示", c.eligibility({ ...base, order: { ...order, stationStep: null } }).reason, "no_step");
eq("多工站沒有 ManufactureII Id → 不顯示", c.eligibility({ ...base, flag: c.parseFlag("*"), machineCode: "B03" }).reason, "multi_station_unsupported");
eq("多工站有 Id → 顯示", c.eligibility({ ...base, flag: c.parseFlag("*"), machineCode: "B03", order: { ...order, manufactureIiId: "123" } }).ok, true);

console.log("== 管理員也能按（owner 2026-10-08 方案 C）==");
eq("admin → 顯示", c.eligibility({ ...base, role: "admin" }), { ok: true, reason: "" });
eq("admin 大小寫／空白不影響", c.eligibility({ ...base, role: " Admin " }).ok, true);
eq("admin＋橋接 → 不顯示", c.eligibility({ ...base, role: "admin", isBridge: true }).reason, "not_operator");
eq("operator＋橋接 → 不顯示", c.roleAllowed("operator", true), false);
eq("manager → 不顯示（D4b 先只開 admin）", c.eligibility({ ...base, role: "manager" }).reason, "not_operator");
eq("planner → 不顯示", c.roleAllowed("planner", false), false);
eq("roleAllowed：admin／operator 可，manager／planner／空／supervisor 不可", ["admin", "operator", "manager", "planner", "", "supervisor"].map((r) => c.roleAllowed(r, false)), [true, true, false, false, false, false]);
eq("SUBMIT_ROLES 恰好 operator＋admin", c.SUBMIT_ROLES, ["operator", "admin"]);
eq("isAdminActor：admin 是、橋接 admin 不是、operator 不是", [c.isAdminActor("admin", false), c.isAdminActor("admin", true), c.isAdminActor("operator", false)], [true, false, false]);
eq("admin 也要旗標開", c.eligibility({ ...base, role: "admin", flag: c.parseFlag([]) }).reason, "flag_off");
eq("admin 也要功能可用", c.eligibility({ ...base, role: "admin", availability: "missing" }).reason, "unavailable");
eq("actorLines：管理員兩行", c.actorLines("admin", "Adam"), ["你是管理員 Adam，這筆會記成你按的", "你不在機台旁，請先確認現場狀況"]);
eq("actorLines：沒有名字也不寫空白", c.actorLines("admin", " ")[0], "你是管理員，這筆會記成你按的");
eq("actorLines：作業員沒有", c.actorLines("operator", "王小明"), []);

console.log("== newUuid ==");
eq("有 randomUUID 就用它", c.newUuid({ randomUUID: () => UUID }), UUID);
const fake = { getRandomValues: (a) => { for (let i = 0; i < a.length; i++) a[i] = (i * 37 + 11) & 255; return a; } };
const fb = c.newUuid(fake);
eq("沒有 randomUUID → getRandomValues 組 v4", [c.isUuid(fb), fb[14], "89ab".includes(fb[19])], [true, "4", true]);
throws("兩個都沒有 → 丟錯", () => c.newUuid({}), "NO_CRYPTO");

console.log("== freshCheck（開卡時重讀工序）==");
const row = { id: PID, process_order: 5, process_name: "CNC車床二序", status: "pending", off_station_at: null,
  work_orders: { work_order_no: order.id, part_no: "HCG-06-01", part_name: "HCG-06本體", status: "in_progress" }, machines: { machine_code: "A04" } };
const fr = c.freshCheck({ order, machineCode: "a04", row });
eq("還在這台、同一道 → ok，料號＝work_orders.part_no", [fr.ok, fr.partNo, fr.partName, fr.operationName], [true, "HCG-06-01", "HCG-06本體", "CNC車床二序"]);
eq("料號空 → null（不拿圖號頂替）", c.freshCheck({ order, machineCode: "A04", row: { ...row, work_orders: { ...row.work_orders, part_no: "" } } }).partNo, null);
eq("讀不到 → 不給送", c.freshCheck({ order, machineCode: "A04", row: null }).reason, "process_not_found");
eq("已離站 → 不給送", c.freshCheck({ order, machineCode: "A04", row: { ...row, off_station_at: "2026-10-07T01:00:00Z" } }).reason, "off_station");
eq("換到別台 → 不給送", c.freshCheck({ order, machineCode: "A04", row: { ...row, machines: { machine_code: "A05" } } }).reason, "machine_changed");
eq("道次變了 → 不給送", c.freshCheck({ order, machineCode: "A04", row: { ...row, process_order: 6 } }).reason, "step_changed");
eq("工單號不同 → 不給送", c.freshCheck({ order, machineCode: "A04", row: { ...row, work_orders: { ...row.work_orders, work_order_no: "X" } } }).reason, "order_changed");
eq("工序已完成 → 不給送", c.freshCheck({ order, machineCode: "A04", row: { ...row, status: "completed" } }).reason, "process_closed");
eq("停工中（paused）＋選工單開關開（allowPaused）→ 仍是這台的單、可接回開工", c.freshCheck({ order, machineCode: "A04", row: { ...row, status: "paused" }, allowPaused: true }).ok, true);
eq("停工中（paused）＋開關關（沒傳 allowPaused）→ 跟以前一樣不給送", c.freshCheck({ order, machineCode: "A04", row: { ...row, status: "paused" } }).reason, "process_closed");
eq("工單已結案 → 不給送", c.freshCheck({ order, machineCode: "A04", row: { ...row, work_orders: { ...row.work_orders, status: "completed" } } }).reason, "order_closed");
eq("不符時的白話叫他重新整理", c.freshCheck({ order, machineCode: "A04", row: null }).text.includes("請重新整理畫面"), true);

console.log("== confirmModel ==");
const now = Date.parse("2026-10-07T02:00:00Z");
const legacy = { work_order_no: order.id, machine_code: "A04", process_order: 5, legacy_output: 208, legacy_fail: 2, legacy_updated_at: "2026-10-07T01:30:00Z", legacy_snapshot_at: "2026-10-07T01:35:00Z", legacy_synced_at: "2026-10-07T01:59:00Z" };
const m = c.confirmModel({ commandType: "start", machineCode: "a04", order, fresh: fr, legacy, otherOrderCount: 2, nowMs: now });
eq("標題／確認鈕", [m.title, m.confirmLabel], ["確認開工", "確認開工"]);
eq("機台／工單號", [m.machine, m.workOrderNo], ["A04", "XX01202502050012"]);
eq("料號＝重讀的 part_no（不是圖號 DRW-77）", [m.partNo, m.partNoDisplay, m.partName], ["HCG-06-01", "HCG-06-01", "HCG-06本體"]);
eq("第幾道／工序（重讀）", [m.stepLabel, m.operationName], ["第 5 道", "CNC車床二序"]);
eq("舊 MES 現況：最近一次同步（legacy_snapshot_at 時分）顯示…，不寫肯定句", m.legacyLines, [
  "最近一次同步（09:35）顯示：舊 MES 這台掛的是這張單的第 5 道；按確認後工廠會再核對一次",
  "最近一次同步（09:35）顯示：舊 MES 已報 良品 208、不良 2",
  "舊 MES 最後報工：2026-10-07 09:30",
  "開工中／停工中的狀態還沒有同步過來；按確認後工廠會再核對一次",
]);
eq("用 legacy_snapshot_at 不用 legacy_synced_at（09:59）", m.legacyLines.join("").includes("09:59"), false);
eq("不同天 → 加月/日", c.legacyStateLines({ order, legacy: { ...legacy, legacy_snapshot_at: "2026-10-05T01:35:00Z" }, nowMs: now })[0].startsWith("最近一次同步（10/5 09:35）"), true);
eq("沒有舊 MES 列 → 時間不明", c.legacyStateLines({ order, legacy: null, nowMs: now })[0].startsWith("最近一次同步（時間不明）顯示"), true);
eq("還掛別的單 → 提醒", m.otherOrders, "這台還掛 2 張別的單");
eq("不是這張 → 找生管、不換單", m.notThisOrder.includes("請找生管") && m.notThisOrder.includes("不會幫你換單"), true);
const noPart = c.confirmModel({ commandType: "stop", machineCode: "A04", order, fresh: { ...fr, partNo: null } });
eq("沒有料號 → 顯示「未提供」、送 null", [noPart.partNoDisplay, noPart.partNo], ["未提供", ""]);
eq("讀不到 → 照實說", c.confirmModel({ commandType: "stop", machineCode: "A04", order, legacyError: true }).legacyLines[1], "舊 MES 報工數字暫時讀不到");
eq("legacyRowFor 挑同單同機台同一道", c.legacyRowFor([{ ...legacy, process_order: 4 }, legacy], { workOrderNo: order.id, machineCode: "a04", step: 5 }).process_order, 5);

const adminModel = c.confirmModel({ commandType: "start", machineCode: "A04", order, fresh: fr, legacy, nowMs: now, actorRole: "admin", actorName: "Adam" });
eq("confirmModel 管理員 → isAdmin＋兩行", [adminModel.isAdmin, adminModel.adminLines], [true, ["你是管理員 Adam，這筆會記成你按的", "你不在機台旁，請先確認現場狀況"]]);
eq("confirmModel 作業員（沒傳角色）→ 沒有管理員字樣", [m.isAdmin, m.adminLines], [false, []]);
eq("confirmModel 管理員：其他欄位跟作業員一樣", (({ isAdmin, adminLines, ...rest }) => rest)(adminModel), (({ isAdmin, adminLines, ...rest }) => rest)(c.confirmModel({ commandType: "start", machineCode: "A04", order, fresh: fr, legacy, nowMs: now })));

console.log("== submitPayload ==");
eq("合約欄位齊全", c.submitPayload({ commandUuid: UUID, commandType: "start", machineCode: "a04", orderNo: order.id, step: 5, partNo: "HCG-06-01" }), {
  p_command_uuid: UUID, p_command_type: "start", p_machine_code: "A04", p_expected_order_no: "XX01202502050012",
  p_expected_index_sn: 5, p_expected_part_no: "HCG-06-01", p_manufacture_ii_id: null,
});
eq("料號沒有 → null", c.submitPayload({ commandUuid: UUID, commandType: "start", machineCode: "A04", orderNo: "X", step: 1, partNo: null }).p_expected_part_no, null);
eq("多工站帶 Id", c.submitPayload({ commandUuid: UUID, commandType: "stop", machineCode: "B03", orderNo: "X", step: 1, manufactureIiId: "77" }).p_manufacture_ii_id, "77");
eq("close 帶預期 SimulationId", c.submitPayload({ commandUuid: UUID, commandType: "close", machineCode: "A04", orderNo: "X", step: 1, partNo: "P", expectedSimulationId: "SIM-1" }).p_expected_simulation_id, "SIM-1");
eq("close 確認重送才帶 PREVIOUS_STEP_OPEN ack", c.submitPayload({ commandUuid: UUID, commandType: "close", machineCode: "A04", orderNo: "X", step: 1, partNo: "P", expectedSimulationId: "SIM-1", acks: ["PREVIOUS_STEP_OPEN"] }).p_acks, ["PREVIOUS_STEP_OPEN"]);
throws("close 不收未知 ack", () => c.submitPayload({ commandUuid: UUID, commandType: "close", machineCode: "A04", orderNo: "X", step: 1, expectedSimulationId: "SIM-1", acks: ["OTHER"] }), "INVALID_ACK");
throws("close 外指令不得帶 ack", () => c.submitPayload({ commandUuid: UUID, commandType: "stop", machineCode: "A04", orderNo: "X", step: 1, acks: ["PREVIOUS_STEP_OPEN"] }), "INVALID_ACK");
eq("close 短交使用雲端具名參數與 Factory JSON 欄位", c.submitPayload({ commandUuid: UUID, commandType: "close", machineCode: "A04", orderNo: "X", step: 1, expectedSimulationId: "SIM-1", shortCompletion: { reason_code: "MATERIAL_SHORT", note: "缺料" } }).p_short_completion, { reason_code: "MATERIAL_SHORT", note: "缺料" });
throws("短交 OTHER 缺說明", () => c.submitPayload({ commandUuid: UUID, commandType: "close", machineCode: "A04", orderNo: "X", step: 1, expectedSimulationId: "SIM-1", shortCompletion: { reason_code: "OTHER", note: "" } }), "SHORT_COMPLETION_REASON_INVALID");
throws("close 缺 SimulationId", () => c.submitPayload({ commandUuid: UUID, commandType: "close", machineCode: "A04", orderNo: "X", step: 1 }), "NO_SIMULATION_ID");
throws("壞 uuid", () => c.submitPayload({ commandUuid: "x", commandType: "start", machineCode: "A04", orderNo: "X", step: 1 }), "BAD_COMMAND_UUID");
throws("不支援的指令（換單）", () => c.submitPayload({ commandUuid: UUID, commandType: "switch", machineCode: "A04", orderNo: "X", step: 1 }), "BAD_COMMAND_TYPE");
throws("沒有第幾道", () => c.submitPayload({ commandUuid: UUID, commandType: "start", machineCode: "A04", orderNo: "X", step: null }), "NO_STEP");
throws("沒有工單", () => c.submitPayload({ commandUuid: UUID, commandType: "start", machineCode: "A04", orderNo: "", step: 1 }), "NO_ORDER");
eq("close applied ShortQty > 0 顯示少 N 件，已關站並依實做數入庫", c.statusView({ status: "applied", legacy_snapshot: { ShortQty: 7 } }, "close", 0).title, "少 7 件，已關站並依實做數入庫");
eq("close applied shortQty > 0 相容小寫 JSON", c.statusView({ status: "applied", legacy_snapshot: '{"shortQty":3}' }, "close", 0).title, "少 3 件，已關站並依實做數入庫");
eq("close applied ShortQty = 0 顯示已關站", c.statusView({ status: "applied", legacy_snapshot: { ShortQty: 0 } }, "close", 0).title, "已關站");
// owner 2026-12-03：B 機（多工站）停工＝暫停，狀態行與確認卡顯示字改；A 機不變；command_type 不受影響
eq("B03 stop applied → 已暫停", c.statusView({ status: "applied" }, "stop", 0, "B03").title, "已暫停");
eq("A04 stop applied → 已停工", c.statusView({ status: "applied" }, "stop", 0, "A04").title, "已停工");
eq("沒給機台代號 → 維持已停工", c.statusView({ status: "applied" }, "stop", 0).title, "已停工");
eq("B03 start applied 不變", c.statusView({ status: "applied" }, "start", 0, "B03").title, "已開工");
eq("B03 stop rejected 標題含暫停", c.statusView({ status: "rejected", reject_code: "ALREADY_STOPPED" }, "stop", 0, "B03").title.includes("暫停"), true);
eq("A04 stop rejected 標題不含暫停", c.statusView({ status: "rejected", reject_code: "ALREADY_STOPPED" }, "stop", 0, "A04").title.includes("暫停"), false);
eq("pauseAware B03 stop", c.pauseAware("stop", "B03"), "暫停");
eq("pauseAware A04 stop", c.pauseAware("stop", "A04"), "停工");
eq("pauseAware B03 start", c.pauseAware("start", "B03"), "開工");
eq("confirmModel B03 stop actionLabel", c.confirmModel({ commandType: "stop", machineCode: "B03", order }).actionLabel, "暫停");
eq("confirmModel A04 stop actionLabel", c.confirmModel({ commandType: "stop", machineCode: "A04", order }).actionLabel, "停工");
eq("close rejected 保留伺服器白話原因", c.statusView({ status: "rejected", reject_code: "LEGACY_REJECTED", reject_message: "這是最後一道，關站會結工單，請生管處理" }, "close", 0).detail, "這是最後一道，關站會結工單，請生管處理");
eq("close ZERO_REPORTED 顯示 owner 定案白話", c.statusView({ status: "rejected", reject_code: "ZERO_REPORTED" }, "close", 0).text, "這一道還沒有報工數量，不能完工關站；請先報工");
eq("close LOCK_TIMEOUT 顯示可再按一次", c.statusView({ status: "rejected", reject_code: "LOCK_TIMEOUT" }, "close", 0).text, "這次沒有關成（系統忙），可以再按一次");
eq("close STILL_RUNNING 照 #892 白話", c.statusView({ status: "rejected", reject_code: "STILL_RUNNING" }, "close", 0).text, "這筆仍在生產中，沒有關站；請先停工再試。");
const previousStepHard = c.statusView({ status: "rejected", reject_code: "PREVIOUS_STEP_OPEN", reject_message: "原工廠文字" }, "close", 0);
eq("PREVIOUS_STEP_OPEN hard 未標 false → 維持 terminal 與工廠文字", [previousStepHard.terminal, previousStepHard.needsConfirmation, previousStepHard.detail], [true, undefined, "原工廠文字"]);
const previousStepSoft = c.statusView({ status: "rejected", reject_code: "PREVIOUS_STEP_OPEN", reject_message: "上一道還在進行中。確定要先關這一道嗎？按確認後會關站，下一道照常進池。", legacy_snapshot: { guard: { hard: false } } }, "close", 0);
eq("PREVIOUS_STEP_OPEN hard=false → 顯示確認並沿用工廠文字", [previousStepSoft.terminal, previousStepSoft.needsConfirmation, previousStepSoft.text], [false, true, "上一道還在進行中。確定要先關這一道嗎？按確認後會關站，下一道照常進池。"]);
eq("preview guard.hard=false 也啟用；close 外不啟用", [c.closePreviousStepOpenConfirmation({ reject_code: "PREVIOUS_STEP_OPEN", preview: { guard: { hard: false } } }, "close"), c.closePreviousStepOpenConfirmation({ reject_code: "PREVIOUS_STEP_OPEN", preview: { guard: { hard: false } } }, "stop")], [true, false]);

console.log("== 錯誤分類 ==");
eq("表不存在 PGRST205 → missing", c.isMissingResourceError(new Error('404 {"code":"PGRST205","message":"Could not find the table"}')), true);
eq("函式不存在 PGRST202 → missing", c.submitErrorText(new Error('404 {"code":"PGRST202","message":"Could not find the function"}')).missing, true);
eq("一般 400 不算 missing", c.isMissingResourceError(new Error('400 {"code":"P0001","message":"MACHINE_NOT_ALLOWED"}')), false);
eq("網路錯誤 → 可重送", c.submitErrorText(new TypeError("Failed to fetch")).retry, true);
const abortErr = new Error("signal is aborted without reason"); abortErr.name = "AbortError";
eq("逾時（AbortError）→ 可重送", c.submitErrorText(abortErr).retry, true);
eq("逾時（abort(new Error('timeout'))）→ 可重送", c.submitErrorText(new Error("timeout")).retry, true);
const rpcErr = (code) => new Error('400 {"code":"P0001","message":"' + code + ': detail"}');
const ALL = ["AUTH_REQUIRED","TENANT_ACCESS_DENIED","ACCOUNT_DISABLED","OPERATOR_REQUIRED","APPLIER_CANNOT_SUBMIT","TENANT_INACTIVE","APP_USER_REQUIRED","OPERATOR_LEGACY_ID_MISSING","OPERATOR_LEGACY_ID_INVALID","COMMAND_UUID_REQUIRED","INVALID_COMMAND_TYPE","INVALID_MACHINE_CODE","INVALID_EXPECTED_ORDER_NO","INVALID_EXPECTED_INDEX_SN","INVALID_EXPECTED_PART_NO","INVALID_MANUFACTURE_II_ID","MACHINE_NOT_ALLOWED","COMMAND_UUID_CONFLICT","MACHINE_COMMAND_IN_FLIGHT"];
eq("合約 r3 §3.1 每個 submit 錯誤碼都有白話、都不可重送", ALL.filter((k) => { const r = c.submitErrorText(rpcErr(k)); return r.text.startsWith("送出失敗") || r.retry; }), []);
eq("MACHINE_COMMAND_IN_FLIGHT → 白話", c.submitErrorText(rpcErr("MACHINE_COMMAND_IN_FLIGHT")).text.includes("已經有一筆"), true);
eq("INVALID_STOP_REASON → 說原因還沒啟用、沒停工，不叫人查工單資料", (({ retry, text }) => [retry, /還沒啟用/.test(text), /沒有停工/.test(text), /工單資料/.test(text)])(c.submitErrorText(rpcErr("INVALID_STOP_REASON"))), [false, true, true, false]);
eq("APPLIER_CANNOT_SUBMIT → 用作業員帳號", c.submitErrorText(rpcErr("APPLIER_CANNOT_SUBMIT")).text.includes("作業員帳號"), true);
eq("錯誤碼要整個字（OPERATOR_REQUIREDX 不算）", c.errorCodeOf("OPERATOR_REQUIRED: x"), "OPERATOR_REQUIRED");
eq("其他 → 帶伺服器訊息", c.submitErrorText(new Error('400 {"message":"machine A09 unknown"}')).text, "送出失敗：machine A09 unknown");

eq("ADMIN_LEGACY_ID_MISSING → 白話、不可重送", (({ retry, code, text }) => ({ retry, code, text }))(c.submitErrorText(rpcErr("ADMIN_LEGACY_ID_MISSING"))), { retry: false, code: "ADMIN_LEGACY_ID_MISSING", text: "管理員帳號還沒對應舊 MES 工號，請找 Claude 設定" });
eq("ADMIN_SUBMIT_DISABLED → 白話、不可重送", (({ retry, code, text }) => ({ retry, code, text }))(c.submitErrorText(rpcErr("ADMIN_SUBMIT_DISABLED"))), { retry: false, code: "ADMIN_SUBMIT_DISABLED", text: "管理員開工／停工尚未開放" });
eq("FORBIDDEN → 中文白話、不可重送", (({ retry, code, text }) => ({ retry, code, text }))(c.submitErrorText(rpcErr("FORBIDDEN"))), { retry: false, code: "FORBIDDEN", text: "這個管理員帳號的角色資料不一致，請找管理員檢查。" });

console.log("== statusView（結果只看伺服器 status）==");
eq("pending → 等待", c.statusView({ status: "pending" }, "start", null), { phase: "pending", terminal: false, tone: "wait", title: "等待工廠套用…", text: "已送出，等工廠接手。請稍等，不要重按。", late: false });
eq("claimed → 工廠處理中", c.statusView({ status: "claimed" }, "start", 1000).title, "工廠處理中…");
eq("applied 開工", c.statusView({ status: "applied" }, "start"), { phase: "applied", terminal: true, tone: "ok", title: "已開工", text: "舊 MES 已開工。" });
eq("applied 停工", c.statusView({ status: "applied" }, "stop").title, "已停工");
const rej = c.statusView({ status: "rejected", reject_code: "ORDER_MISMATCH", reject_message: "Manufacture.OrderNO=XX01202509300001" }, "start");
eq("rejected 工單不符 → 白話＋原因", [rej.phase, rej.terminal, rej.title, rej.text, rej.code, rej.detail], ["rejected", true, "沒有開工", c.REJECT_TEXT.ORDER_MISMATCH, "ORDER_MISMATCH", ""]);
const exp = c.statusView({ status: "expired", reject_code: "EXPIRED" }, "start");
eq("expired（伺服器給的）→ 已過期", [exp.phase, exp.terminal, exp.title], ["expired", true, "已過期"]);
const stale = c.statusView({ status: "rejected", reject_code: "STALE_COMMAND", reject_message: "not applied within 180s" }, "start");
eq("rejected/STALE_COMMAND → 已作廢＋指定白話", [stale.terminal, stale.title, stale.text], [true, "已作廢", "太久沒套用，舊 MES 沒動，請重按"]);
const rel = c.statusView({ status: "rejected", reject_code: "MANUAL_RELEASED", reject_message: "舊 MES 狀態未知，請人工核對" }, "stop");
eq("rejected/MANUAL_RELEASED → 主管已取消＋不確定舊 MES", [rel.title, rel.text, rel.detail], ["主管已取消", "主管已取消這筆；舊 MES 是否已改變不確定，請先看機台電子紙或問生管，再決定要不要重按", "舊 MES 狀態未知，請人工核對"]);
const lateApplied = c.statusView({ status: "rejected", reject_code: "LEGACY_APPLIED_LATE", reject_message: "ChangeStatus ok at 09:03:10" }, "start");
eq("rejected/LEGACY_APPLIED_LATE → 舊 MES 已改（不說沒生效）", [lateApplied.title, lateApplied.text, lateApplied.tone], ["舊 MES 已改（回報太晚）", "舊 MES 已經改了，但回報太晚；不要再按，請看機台電子紙或問生管核對", "warn"]);
eq("LEGACY_APPLIED_LATE 文案沒有「沒有生效」", /沒有生效|沒生效|沒有開工/.test(lateApplied.title + lateApplied.text), false);
const weird = c.statusView({ status: "rejected", reject_code: "WEIRD" }, "stop");
eq("rejected 未知代碼 → 保守：不說沒生效，請核對", [weird.title, weird.text, weird.tone], ["結果待核對", "沒有完成，舊 MES 狀態請核對", "warn"]);
eq("rejected LOCK_TIMEOUT → 沒有停工＋可再按一次", (() => { const v = c.statusView({ status: "rejected", reject_code: "LOCK_TIMEOUT" }, "stop"); return [v.title, v.text, v.tone]; })(), ["沒有停工", "這次沒有關成（系統忙），可以再按一次", "bad"]);
eq("每個工廠拒絕代碼都有白話", ["ORDER_MISMATCH", "STATION_NOT_SET", "OPERATOR_NOT_SET", "ALREADY_RUNNING", "ALREADY_STOPPED", "RMS_UNAVAILABLE", "APS_SIM_NOT_FOUND", "STALE_COMMAND", "LEGACY_APPLIED_LATE", "MANUAL_RELEASED", "EXPIRED",
  "NEED_PAUSED", "LEGACY_PARTIAL_WRITE", "ORDER_CHANGED_DURING_APPLY", "OPERATOR_LIST_TOO_LONG", "ZERO_REPORTED", "LOCK_TIMEOUT", "STILL_RUNNING"].every((k) => c.REJECT_TEXT[k]), true);
const opNotSet = c.statusView({ status: "rejected", reject_code: "OPERATOR_NOT_SET" }, "start");
eq("P3-b OPERATOR_NOT_SET → 「這台還沒設定好作業員」，不說「你還沒掛在名單」", [opNotSet.title, opNotSet.text, /你還沒掛/.test(opNotSet.text)], ["沒有開工", "舊 MES 這台還沒設定好作業員，請找生管。", false]);
const rv = (code) => c.statusView({ status: "rejected", reject_code: code, reject_message: "detail-" + code }, "start");
const needPaused = rv("NEED_PAUSED");
eq("#785 NEED_PAUSED（舊 MES 沒動）→ 沒有開工＋「這張單暫停中，請問生管」", [needPaused.title, needPaused.text, needPaused.tone, needPaused.detail], ["沒有開工", "這張單暫停中，請問生管", "bad", ""]);
const tooLong = rv("OPERATOR_LIST_TOO_LONG");
eq("#785 OPERATOR_LIST_TOO_LONG（舊 MES 沒動）→ 沒有開工＋白話", [tooLong.title, tooLong.text], ["沒有開工", "這台的作業員名單太長，請生管先整理名單"]);
const partial = rv("LEGACY_PARTIAL_WRITE");
eq("#785 LEGACY_PARTIAL_WRITE（舊 MES 已改）→ 舊 MES 已改一部分＋白話", [partial.title, partial.text, partial.tone], ["舊 MES 已改一部分", "舊 MES 已經改了一部分，請看機台電子紙或問生管核對", "warn"]);
const swapped = rv("ORDER_CHANGED_DURING_APPLY");
eq("#785 ORDER_CHANGED_DURING_APPLY（舊 MES 已改）→ 白話", [swapped.title, swapped.text, swapped.tone], ["舊 MES 已改（單剛好被換）", "套用時機台上的單剛好被換了，舊 MES 已經改了，請問生管核對", "warn"]);
eq("舊 MES 已改的代碼（3 個）標題與內文都不說「沒生效／沒有開工」", c.LEGACY_CHANGED_CODES.filter((k) => { const v = rv(k); return /沒有生效|沒生效|沒有開工|沒有停工|沒動/.test(v.title + v.text); }), []);
eq("舊 MES 已改的代碼都有專用標題", c.LEGACY_CHANGED_CODES.every((k) => c.REJECT_TITLE[k]), true);
// L3 P2-1：OUTCOME_UNKNOWN／INTERNAL_ERROR＝不確定 → 標題「結果不確定」，內文叫人先看電子紙或問生管，不說沒生效
["OUTCOME_UNKNOWN", "INTERNAL_ERROR"].forEach((k) => {
  for (const type of ["start", "stop"]) {
    const v = c.statusView({ status: "rejected", reject_code: k, reject_message: "detail-" + k }, type);
    eq(`${k}（${type}）→ 結果不確定、warn`, [v.title, v.tone], ["結果不確定", "warn"]);
    eq(`${k}（${type}）→ 內文叫人看電子紙或問生管`, /電子紙/.test(v.text) && /生管/.test(v.text) && /不確定/.test(v.text), true);
    eq(`${k}（${type}）→ 不說沒生效／沒有開工停工／沒動`, /沒有生效|沒生效|沒有開工|沒有停工|沒動|沒有套用/.test(v.title + v.text), false);
  }
});
// L3 P2-1：不在「舊 MES 沒動」清單的代碼，標題不可以用「沒有」開頭（含未知代碼、伺服器保留碼）
{
  const probe = [...new Set([...Object.keys(c.REJECT_TEXT), ...Object.keys(c.REJECT_TITLE), ...c.LEGACY_CHANGED_CODES, ...c.LEGACY_UNTOUCHED_CODES,
    "OUTCOME_UNKNOWN", "INTERNAL_ERROR", "WEIRD", "SOME_FUTURE_CODE", ""])];
  const bad = [];
  for (const k of probe) for (const type of ["start", "stop"]) {
    const v = c.statusView({ status: "rejected", reject_code: k }, type);
    if (!c.LEGACY_UNTOUCHED_CODES.includes(v.code) && /^沒有/.test(v.title)) bad.push(`${k}/${type}:${v.title}`);
  }
  eq("不在沒動清單的代碼，標題都不以「沒有」開頭", bad, []);
  eq("沒動清單和已改清單沒有交集", c.LEGACY_UNTOUCHED_CODES.filter((k) => c.LEGACY_CHANGED_CODES.includes(k)), []);
  eq("沒動清單不含不確定代碼", ["OUTCOME_UNKNOWN", "INTERNAL_ERROR", "MANUAL_RELEASED", "EXPIRED"].filter((k) => c.LEGACY_UNTOUCHED_CODES.includes(k)), []);
  eq("L3 列的沒動代碼都在清單內", ["ORDER_MISMATCH", "ALREADY_RUNNING", "ALREADY_STOPPED", "STALE_COMMAND", "RMS_UNAVAILABLE", "NEED_PAUSED", "OPERATOR_LIST_TOO_LONG",
    "STATION_NOT_SET", "OPERATOR_NOT_SET", "APS_SIM_NOT_FOUND", "LABEL_DATA_INVALID", "LEGACY_REJECTED", "WRITE_TARGET_DENIED", "LOCK_TIMEOUT"].every((k) => c.LEGACY_UNTOUCHED_CODES.includes(k)), true);
}
// 管理員新代碼：寫入前就拒絕＝舊 MES 沒動 → 在沒動清單、不在已改／不確定清單
for (const k of ["ADMIN_LEGACY_ID_MISSING", "ADMIN_SUBMIT_DISABLED"]) {
  eq(`${k} 在沒動清單`, c.LEGACY_UNTOUCHED_CODES.includes(k), true);
  eq(`${k} 不在已改清單`, c.LEGACY_CHANGED_CODES.includes(k), false);
  const v = c.statusView({ status: "rejected", reject_code: k }, "start");
  eq(`${k} 萬一出現在 reject_code → 沒有開工＋同一句白話`, [v.title, v.text, v.tone], ["沒有開工", c.SUBMIT_ERROR_TEXT[k], "bad"]);
}
eq("REJECT_TEXT 與 SUBMIT_ERROR_TEXT 的管理員文字一致", ["ADMIN_LEGACY_ID_MISSING", "ADMIN_SUBMIT_DISABLED"].every((k) => c.REJECT_TEXT[k] === c.SUBMIT_ERROR_TEXT[k]), true);
const lateP = c.statusView({ status: "pending" }, "start", 4 * 60000);
eq("pending 超過 3 分鐘（伺服器時間）→ 仍是等待中（不是結果），加提示", [lateP.phase, lateP.terminal, lateP.late, lateP.text], ["pending", false, true, "工廠還沒處理，這筆應該不會生效；請等最終結果或問生管"]);
const lateC = c.statusView({ status: "claimed" }, "start", 30 * 60000);
eq("claimed 超過 3 分鐘 → 仍是工廠處理中＋提示", [lateC.title, lateC.terminal, lateC.late], ["工廠處理中…", false, true]);
eq("claimed 超過 3 分鐘 → 不說「不會生效」（工廠可能已經動了舊 MES）", lateC.text, "工廠正在處理，結果還沒回來；請等最終結果或問生管");
eq("沒有年齡 → 不加提示", c.statusView({ status: "pending" }, "start", null).late, false);
eq("3 分鐘內 → 不加提示", c.statusView({ status: "pending" }, "start", 170000).late, false);

console.log("== 伺服器時鐘差（不用平板時鐘直接判斷）==");
const reqAt = "2026-10-07T02:00:00Z";
const tabletFast = Date.parse(reqAt) + 5 * 60000;   // 平板快 5 分鐘，送出回來那一刻
const off = c.serverOffset(reqAt, tabletFast);
eq("時鐘差＝平板－伺服器", off, 300000);
eq("平板快 5 分鐘、剛送出 10 秒 → 伺服器年齡 10 秒（不會誤判過 3 分鐘）", c.serverAgeMs(reqAt, off, tabletFast + 10000), 10000);
eq("沒有時鐘差 → null", c.serverAgeMs(reqAt, null, tabletFast), null);
eq("ageForHint：有時鐘差用伺服器年齡", c.ageForHint({ serverOffset: off, startedAt: tabletFast - 1000 }, reqAt, tabletFast + 10000), 10000);
eq("ageForHint：沒有時鐘差用按下後的本機經過時間", c.ageForHint({ serverOffset: null, startedAt: 1000 }, reqAt, 61000), 60000);

console.log("== 輪詢與解鎖（App 不自己結束）==");
eq("前 15 秒 1 秒一次", c.pollDelay(5000), 1000);
eq("15–30 秒 2 秒一次", c.pollDelay(15000), 2000);
eq("之後 5 秒一次", c.pollDelay(60000), 5000);
eq("解鎖後 15 秒一次（照樣輪詢）", c.pollDelay(c.CLIENT_UNLOCK_MS + 1), 15000);
eq("解鎖＝伺服器 pending 10 分鐘＋1 分鐘", c.CLIENT_UNLOCK_MS, 11 * 60000);
eq("10 分鐘內不解鎖", c.lockReleased(0, 10 * 60000), false);
eq("11 分鐘後解鎖", c.lockReleased(0, 11 * 60000 + 1), true);
eq("沒有「自己判結束」的函式", [typeof c.giveUpView, typeof c.shouldGiveUp], ["undefined", "undefined"]);
eq("合約常數", [c.MAX_APPLY_AGE_MS, c.CLAIM_LEASE_MS, c.PENDING_EXPIRE_MS], [180000, 120000, 600000]);
eq("送出逾時 20 秒", c.SUBMIT_TIMEOUT_MS, 20000);

console.log("== 等待中紀錄（重新整理後）==");
const rec = c.pendingRecord({ commandUuid: UUID, commandType: "start", machineCode: "a04", orderNo: order.id, step: 5, partNo: "HCG-06-01", partName: "HCG-06本體", operationName: "CNC車床二序", startedAt: now - 60000, unconfirmed: true, serverOffset: null });
eq("pendingRecord 保留 unconfirmed 與重送需要的欄位", [rec.machineCode, rec.unconfirmed, rec.partNo, rec.step, rec.serverOffset], ["A04", true, "HCG-06-01", 5, null]);
const restored = c.restorePending(JSON.stringify({ A04: rec }), now);
eq("重新整理後 unconfirmed 還在", restored.A04 && restored.A04.unconfirmed, true);
eq("時鐘差也還在", c.restorePending(JSON.stringify({ A04: { ...rec, serverOffset: 1234 } }), now).A04.serverOffset, 1234);
eq("超過一天 → 丟掉", c.restorePending({ A04: { ...rec, startedAt: now - 25 * 3600000 } }, now), {});
eq("十幾分鐘前的還在（不再 12 分鐘就丟）", Object.keys(c.restorePending({ A04: { ...rec, startedAt: now - 20 * 60000 } }, now)), ["A04"]);
eq("壞 JSON → 空", c.restorePending("{oops", now), {});
eq("壞資料 → 丟掉", c.restorePending({ A04: { commandUuid: "x", commandType: "start" } }, now), {});
eq("unconfirmed：查不到 3 次但才 10 秒 → 還不解鎖", c.unconfirmedNotSent({ unconfirmed: true, emptyPolls: 3, startedAt: 0 }, 10000), false);
eq("unconfirmed：查不到 3 次且過 30 秒 → 解鎖", c.unconfirmedNotSent({ unconfirmed: true, emptyPolls: 3, startedAt: 0 }, 30000), true);
eq("unconfirmed：過 60 秒但只查不到 2 次 → 還不解鎖", c.unconfirmedNotSent({ unconfirmed: true, emptyPolls: 2, startedAt: 0 }, 60000), false);
eq("解鎖後最後狀態 pending → 可以再按", c.releasedNote("pending"), { unlock: true, text: "可以再按；伺服器會先把太舊的這筆作廢" });
eq("解鎖後最後狀態不明 → 當 pending", c.releasedNote(null).unlock, true);
eq("解鎖後最後狀態 claimed → 工廠還在處理上一筆、不解鎖", c.releasedNote("claimed"), { unlock: false, text: "工廠還在處理上一筆，請等結果或問生管" });
eq("lastStatus 會存（pending／claimed）", [c.pendingRecord({ ...rec, lastStatus: "claimed" }).lastStatus, c.pendingRecord({ ...rec, lastStatus: "weird" }).lastStatus], ["claimed", null]);
eq("已確認的紀錄不適用", c.unconfirmedNotSent({ unconfirmed: false, emptyPolls: 9, startedAt: 0 }, 60000), false);

console.log("== 開工時一起填今日開工數量（owner 2026-10-08）==");
eq("空白 → 跟報工今日開工同一句", c.dailyStartQtyCheck(""), { ok: false, text: "請填寫目前機台已加工數量。" });
eq("null／空白字元 → 必填", [c.dailyStartQtyCheck(null).ok, c.dailyStartQtyCheck("   ").ok], [false, false]);
eq("0 可以（min=0）", c.dailyStartQtyCheck("0"), { ok: true, value: 0 });
eq("正整數", c.dailyStartQtyCheck("1234"), { ok: true, value: 1234 });
eq("沒有上限（表單沒有 max）", c.dailyStartQtyCheck("99999999"), { ok: true, value: 99999999 });
eq("負數 → 擋", c.dailyStartQtyCheck("-1"), { ok: false, text: "機台目前加工數量要填 0 或正整數。" });
eq("小數 → 擋（step 預設 1）", c.dailyStartQtyCheck("12.5").ok, false);
eq("非數字 → 擋", c.dailyStartQtyCheck("abc").ok, false);
eq("數字型別也可", c.dailyStartQtyCheck(208), { ok: true, value: 208 });
eq("機台數大於已報才提醒差額", c.startQtyGap(208, 200), { machine: 208, reported: 200, gap: 8 });
eq("相等或較小不提醒", [c.startQtyGap(200, 200), c.startQtyGap(199, 200)], [null, null]);
eq("17:30 設定：17:31 才問", [c.overtimePromptDue({ promptEnabled: true, noStartEnabled: false, shiftEndTime: "17:30", now: new Date(2026, 9, 28, 17, 30) }), c.overtimePromptDue({ promptEnabled: true, noStartEnabled: false, shiftEndTime: "17:30", now: new Date(2026, 9, 28, 17, 31) })], [false, true]);
eq("18:00 設定與兩個關閉旗標", [c.overtimePromptDue({ promptEnabled: true, noStartEnabled: false, shiftEndTime: "18:00", now: new Date(2026, 9, 28, 18, 1) }), c.overtimePromptDue({ promptEnabled: false, noStartEnabled: false, shiftEndTime: "17:00", now: new Date(2026, 9, 28, 20, 0) }), c.overtimePromptDue({ promptEnabled: true, noStartEnabled: true, shiftEndTime: "17:00", now: new Date(2026, 9, 28, 20, 0) })], [true, false, false]);
eq("加班答案形成可稽核前綴", [c.overtimeNote({ continued: true, startTime: "18:00" }, "17:00", "17:30"), c.overtimeNote({ continued: false }, "17:00", "17:30")], ["[加班確認：17:00 後繼續加工，加班起點 18:00]", "[加班確認：17:00 後沒有繼續加工]"]);
const todayRows = [
  { process_id: PID, report_type: "noon" },
  { process_id: "00000000-0000-4000-8000-000000000301", report_type: "dailyStart" },
];
eq("只有別道的今日開工、這道只有中午 → 還沒記", c.dailyStartRecordedToday(todayRows, PID), false);
eq("這道有今日開工 → 已記", c.dailyStartRecordedToday([...todayRows, { process_id: PID, report_type: "dailyStart" }], PID), true);
eq("收工不算今日開工", c.dailyStartRecordedToday([{ process_id: PID, report_type: "finish" }], PID), false);
eq("rows 不是陣列 → 當沒記", c.dailyStartRecordedToday(null, PID), false);
const dailyCommand = (at, extra = {}) => ({ machine_code: "A04", command_type: "start", status: "applied", applied_at: at, expected_order_no: order.id, expected_index_sn: 5, ...extra });
eq("running：今天同機同單 applied start → 已開工", c.startedToday({ commandRows: [dailyCommand("2026-10-30T08:00:00+08:00")], reportRows: [], machineCode: "A04", orderNo: order.id, step: 5, processId: PID, now: new Date("2026-10-30T09:00:00+08:00") }), true);
eq("running：今天 production_reports dailyStart → 已開工", c.startedToday({ commandRows: [], reportRows: [{ process_id: PID, report_type: "dailyStart" }], machineCode: "A04", orderNo: order.id, step: 5, processId: PID, now: new Date("2026-10-30T09:00:00+08:00") }), true);
eq("跨午夜：昨天 21:00 applied start、今天 07:30 → 尚未開工", c.startedToday({ commandRows: [dailyCommand("2026-10-29T21:00:00+08:00")], reportRows: [], machineCode: "A04", orderNo: order.id, step: 5, processId: PID, now: new Date("2026-10-30T07:30:00+08:00") }), false);
eq("別台或別單的 start 不算", c.startedToday({ commandRows: [dailyCommand("2026-10-30T08:00:00+08:00", { machine_code: "A05" })], reportRows: [], machineCode: "A04", orderNo: order.id, step: 5, processId: PID, now: new Date("2026-10-30T09:00:00+08:00") }), false);
const ask = (o) => c.askDailyStart({ commandType: "start", role: "operator", isBridge: false, todayStatus: "ok", rows: [], processId: PID, ...o });
eq("作業員＋開工＋今天還沒記 → 問", ask({}), true);
eq("停工 → 不問", ask({ commandType: "stop" }), false);
eq("管理員 → 不問", ask({ role: "admin" }), false);
eq("橋接帳號 → 不問", ask({ isBridge: true }), false);
eq("manager／planner → 不問", [ask({ role: "manager" }), ask({ role: "planner" })], [false, false]);
eq("今天已記 → 不問", ask({ rows: [{ process_id: PID, report_type: "dailyStart" }] }), false);
eq("今天的紀錄讀不到（error／idle）→ 不問", [ask({ todayStatus: "error" }), ask({ todayStatus: "idle" })], [false, false]);
eq("沒有工序 id → 不問", ask({ processId: "" }), false);
eq("角色大小寫／空白不影響", ask({ role: " Operator " }), true);
eq("沒存到的提示", c.DAILY_START_FAILED_TEXT, "今日開工數量沒存到，請到報工→今日開工補填");
eq("欄位名稱", c.DAILY_START_FIELD_LABEL, "機台目前加工數量（填機台螢幕上的總數）");
const WO = "00000000-0000-4000-8000-000000000104";
const dsOk = { qty: 208, processId: PID, workOrderId: WO, tenantId: "t1", processStatus: "pending" };
eq("暫存今日開工：正常", c.pendingDailyStart(dsOk), { qty: 208, processId: PID, workOrderId: WO, tenantId: "t1", processStatus: "pending", reportUuid: null });
eq("暫存今日開工：0 可以", c.pendingDailyStart({ ...dsOk, qty: 0 }).qty, 0);
eq("暫存今日開工：負數／小數／空白／null → 丟掉", [c.pendingDailyStart({ ...dsOk, qty: -1 }), c.pendingDailyStart({ ...dsOk, qty: 1.5 }), c.pendingDailyStart({ ...dsOk, qty: "" }), c.pendingDailyStart({ ...dsOk, qty: null })], [null, null, null, null]);
eq("暫存今日開工：工序 id 壞 → 丟掉", c.pendingDailyStart({ ...dsOk, processId: "x" }), null);
eq("暫存今日開工：沒有 → null", c.pendingDailyStart(undefined), null);
eq("pendingRecord 帶著今日開工數量", c.pendingRecord({ ...rec, dailyStart: dsOk }).dailyStart.qty, 208);
eq("pendingRecord 沒帶 → null", c.pendingRecord(rec).dailyStart, null);
eq("重新整理後還記得數量", c.restorePending(JSON.stringify({ A04: { ...rec, startedAt: now, dailyStart: dsOk } }), now).A04.dailyStart.qty, 208);
eq("指令被接受（pending／claimed／applied）→ 寫", ["pending", "claimed", "applied"].map(c.delayedDailyStartAction), ["write", "write", "write"]);
eq("被拒／過期 → 丟掉", ["rejected", "expired"].map(c.delayedDailyStartAction), ["discard", "discard"]);
eq("不明狀態 → 等", c.delayedDailyStartAction("weird"), "wait");
eq("排入待送的提示", c.DAILY_START_QUEUED_TEXT, "今日開工數量已排入待送，連線後會自動送出，請不要再補填");
eq("報工擋第二筆的提示", c.dailyStartBlockedText(208), "今日開工已排入待送（數量 208），不用再填");
eq("暫存今日開工：report_uuid 跟著存", c.pendingDailyStart({ ...dsOk, reportUuid: "ABCDEF01-2345-4678-89ab-0123456789ab" }).reportUuid, "abcdef01-2345-4678-89ab-0123456789ab");
eq("暫存今日開工：壞 report_uuid → null", c.pendingDailyStart({ ...dsOk, reportUuid: "x" }).reportUuid, null);
eq("台灣日期（UTC 16:30 已是隔天）", [c.taiwanDay(Date.parse("2026-10-07T16:30:00Z")), c.taiwanDay(Date.parse("2026-10-07T15:59:00Z"))], ["2026-10-08", "2026-10-07"]);
const ruArgs = { tenantId: "t1", machineCode: "A04", processId: PID, commandUuid: UUID, day: "2026-10-08" };
const ru = c.dailyStartReportUuid(ruArgs);
eq("今日開工 report_uuid：合法 UUID（第 8 版、RFC variant）", /^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(ru) && c.isUuid(ru), true);
eq("今日開工 report_uuid：同樣輸入永遠同一個（機台代號大小寫不影響）", [c.dailyStartReportUuid(ruArgs), c.dailyStartReportUuid({ ...ruArgs, machineCode: "a04" })], [ru, ru]);
eq("今日開工 report_uuid：換機台／工序／日期／指令／租戶就不同", new Set([ru,
  c.dailyStartReportUuid({ ...ruArgs, machineCode: "A05" }), c.dailyStartReportUuid({ ...ruArgs, processId: WO }),
  c.dailyStartReportUuid({ ...ruArgs, day: "2026-10-09" }), c.dailyStartReportUuid({ ...ruArgs, commandUuid: PID }),
  c.dailyStartReportUuid({ ...ruArgs, tenantId: "t2" })]).size, 6);
console.log("== 開工補報 ==");
eq("差額只補正數", [c.startBackfillDelta(208, 140), c.startBackfillDelta(140, 140), c.startBackfillDelta(139, 140)], [68, 0, 0]);
const backfillArgs = { tenantId: "t1", machineCode: "A04", processId: PID, commandUuid: UUID };
const backfillUuid = c.startBackfillReportUuid(backfillArgs);
eq("補報 report_uuid 由開工 command_uuid 決定且固定", [c.isUuid(backfillUuid), c.startBackfillReportUuid(backfillArgs), c.startBackfillReportUuid({ ...backfillArgs, machineCode: "a04" })], [true, backfillUuid, backfillUuid]);
eq("預覽與正式報工使用不同的決定性 UUID", c.startBackfillReportUuid({ ...backfillArgs, phase: "preview" }) === backfillUuid, false);
eq("補報 payload 帶排除效率用標記", c.startBackfillPayload({ report_type: "noon", completed_qty: 68 }, UUID), { report_type: "noon", completed_qty: 68, start_backfill: true, start_command_uuid: UUID });
eq("結果不確定的提示", c.DAILY_START_UNCONFIRMED_TEXT, "今日開工可能已送出，請稍等卡片底部更新；若 2 分鐘後仍顯示未開工再補填");
eq("報工擋伺服器已有的提示", c.DAILY_START_ALREADY_TEXT, "今天已有今日開工紀錄");
eq("重讀讀不到：確認卡提示", c.DAILY_START_RETRY_TEXT, "暫時查不到伺服器，今日開工數量先存在這台平板，會自動再試；請不要補填");
eq("重讀讀不到：報工提示", c.DAILY_START_UNREADABLE_TEXT, "暫時查不到伺服器今天的紀錄，請稍後再送");

console.log("== 加班開工卡投影 ==");
const ot = (type, at, extra = {}) => ({ machine_code: "A04", command_type: type, status: "applied", applied_at: at, expected_order_no: order.id, expected_index_sn: 5, ...extra });
eq("17:29 不算、17:31 applied 才開始", [
  c.overtimeStartSegments([ot("start", "2026-10-30T17:29:00+08:00")], new Date("2026-10-30T20:05:00+08:00")).size,
  c.overtimeStartSegments([ot("start", "2026-10-30T17:31:00+08:00")], new Date("2026-10-30T20:05:00+08:00")).get("A04")?.startHm,
], [0, "17:31"]);
eq("requested_at 不得冒充 applied 時間", c.overtimeStartSegments([{ ...ot("start", null), requested_at: "2026-10-30T17:40:00+08:00" }], new Date("2026-10-30T20:05:00+08:00")).size, 0);
eq("20:05 舊 MES 停工不在資料契約內，不影響顯示", c.overtimeStartSegments([ot("start", "2026-10-30T17:40:00+08:00")], new Date("2026-10-30T20:05:00+08:00")).get("A04")?.startHm, "17:40");
for (const endType of ["stop_report", "report", "close"]) {
  eq(`${endType} applied 結束加班段`, c.overtimeStartSegments([ot("start", "2026-10-30T17:40:00+08:00"), ot(endType, "2026-10-30T20:10:00+08:00")], new Date("2026-10-30T20:11:00+08:00")).size, 0);
}
eq("跨午夜不沿用前一天 stale segment", c.overtimeStartSegments([ot("start", "2026-10-30T23:55:00+08:00")], new Date("2026-10-31T00:05:00+08:00")).size, 0);

const startRow = (at, extra = {}) => ({ machine_code: "A04", command_type: "start", status: "applied", expected_order_no: "WO-1", expected_index_sn: 3, applied_at: at, ...extra });
const startButton = (extra = {}) => c.startButtonState({ instantEnabled: true, overtimeEnabled: true, overtimeStartTime: "17:30",
  commandRows: [], machineCode: "A04", orderNo: "WO-1", step: 3, now: new Date("2026-10-30T10:00:00+08:00"), ...extra });
eq("start pending immediately hides", startButton({ pendingStart: { machineCode: "A04", orderNo: "WO-1", step: 3, startedAt: "2026-10-30T09:59:59+08:00" } }).visible, false);
eq("rejected removal restores start", startButton({ pendingStart: null }).visible, true);
eq("other tablet applied refresh hides", startButton({ commandRows: [startRow("2026-10-30T10:01:00+08:00")] }).visible, false);
eq("midnight starts a new daily window", startButton({ commandRows: [startRow("2026-10-30T23:55:00+08:00")], now: new Date("2026-10-31T00:30:00+08:00") }).visible, true);
eq("17:29 no overtime action after daytime start", startButton({ commandRows: [startRow("2026-10-30T09:00:00+08:00")], now: new Date("2026-10-30T17:29:00+08:00") }).visible, false);
eq("17:31 overtime action appears despite daytime start", startButton({ commandRows: [startRow("2026-10-30T09:00:00+08:00")], now: new Date("2026-10-30T17:31:00+08:00") }).visible, true);
eq("applied overtime start hides overtime action", startButton({ commandRows: [startRow("2026-10-30T17:31:00+08:00")], now: new Date("2026-10-30T17:32:00+08:00") }).visible, false);
eq("applied start stays hidden after local pending is cleared", startButton({ pendingStart: null, commandRows: [startRow("2026-10-30T10:01:00+08:00")] }).visible, false);
eq("later applied stop restores start on the same day", startButton({ commandRows: [startRow("2026-10-30T09:00:00+08:00"), startRow("2026-10-30T10:00:00+08:00", { command_type: "stop" })] }).visible, true);
eq("later applied stop_report restores overtime start", startButton({ commandRows: [startRow("2026-10-30T17:31:00+08:00"), startRow("2026-10-30T18:00:00+08:00", { command_type: "stop_report" })], now: new Date("2026-10-30T18:01:00+08:00") }).visible, true);
eq("instant pending expires after three minutes", startButton({ pendingStart: { machineCode: "A04", orderNo: "WO-1", step: 3, startedAt: "2026-10-30T09:56:59+08:00" } }).reason, "pending_timeout");
eq("overtime flag works independently from instant flag", startButton({ instantEnabled: false, overtimeEnabled: true, now: new Date("2026-10-30T17:31:00+08:00") }).overtime, true);
eq("rejected close 不得結束 applied start", c.overtimeStartSegments([ot("start", "2026-10-30T17:40:00+08:00"), ot("close", "2026-10-30T20:10:00+08:00", { status: "rejected" })], new Date("2026-10-30T20:11:00+08:00")).size, 1);

console.log("== 標準完工下一步／claim_next ==");
const nextBase = { case: "same_class_here", next_index_sn: 6, next_name: "N6 精銑", class_name: "MILL", can_claim_here: true, pool_item_id: "sid|nid|sim", available_qty: 40, plan_qty: 100 };
eq("四種 case 由 legacy snapshot 解析", ["same_class_here", "other_class", "outsource", "last_step"].map((kind) => c.standardFinishNextStep({ legacy_snapshot: { next_step: { ...nextBase, case: kind } } }).case), ["same_class_here", "other_class", "outsource", "last_step"]);
eq("沒有 next_step 不自行推論", c.standardFinishNextStep({ legacy_snapshot: { ShortQty: 0 } }), null);
eq("null 數量與總道數保持 null（不誤顯示 0）", c.standardFinishNextStep({ legacy_snapshot: { next_step: { case: "last_step", available_qty: null, plan_qty: null, total_steps: null } } }), { case: "last_step", nextIndexSn: null, nextName: null, className: null, canClaimHere: false, poolItemId: null, availableQty: null, planQty: null, totalSteps: null });
eq("解析總道數供組合確認文案使用", c.standardFinishNextStep({ legacy_snapshot: { next_step: { case: "same_class_here", next_index_sn: 6, total_steps: 8 } } }).totalSteps, 8);
const claimPayload = c.submitPayload({ commandUuid: UUID, commandType: "claim_next", machineCode: "a04", orderNo: order.id, step: 6, partNo: "HCG-06-01", poolItemId: "sid|nid|sim" });
eq("claim_next payload 契約（既有 RPC 不增加參數）", claimPayload, { p_command_uuid: UUID, p_command_type: "claim_next", p_machine_code: "A04", p_expected_order_no: order.id, p_expected_index_sn: 6, p_expected_part_no: "HCG-06-01", p_manufacture_ii_id: null, p_pool_item_id: "sid|nid|sim", p_expected_simulation_id: null });
eq("改掛 payload 明確帶 true", c.submitPayload({ commandUuid: UUID, commandType: "claim_next", machineCode: "A04", orderNo: order.id, step: 6, poolItemId: "sid|nid|sim", replaceStopped: true }).p_replace_stopped, true);
eq("改掛使用獨立權限收斂 RPC", c.REPLACE_STOPPED_RPC, "machtile_submit_replace_stopped_command");
eq("已有報工拒絕文案固定", c.REJECT_TEXT.REPLACE_STOPPED_ALREADY_REPORTED, "這張單已有報工，請先處理。");
throws("claim_next 沒 pool id 擋下", () => c.submitPayload({ commandUuid: UUID, commandType: "claim_next", machineCode: "A04", orderNo: order.id, step: 6 }), "NO_POOL_ITEM_ID");
const claimApplied = c.statusView({ status: "applied", legacy_snapshot: { claim_next: { claimed: true, can_start: true, machine_code: "A04", pool_item_id: "sid|nid|sim" } } }, "claim_next", 0);
eq("claim applied 只有 server can_start 才開工", [claimApplied.phase, claimApplied.claimNext.canStart], ["applied", true]);
const claimBound = c.statusView({ status: "applied", legacy_snapshot: { claim_next: { claimed: true, can_start: true, order_no: order.id, index_sn: 6 } } }, "claim_next", 0);
eq("claim applied 帶回綁定工單與 canonical 步序", [claimBound.claimNext.orderNo, claimBound.claimNext.indexSn], [order.id, 6]);
const claimTaken = c.statusView({ status: "rejected", reject_code: "ALREADY_CLAIMED", legacy_snapshot: { claim_next: { claimed_machine_code: "A05" } } }, "claim_next", 0);
eq("applier rejected 從 legacy_snapshot 帶回實際接走機台", [claimTaken.code, claimTaken.claimNext.claimedMachineCode], ["ALREADY_CLAIMED", "A05"]);
const pendingClaim = c.pendingRecord({ commandUuid: UUID, commandType: "claim_next", machineCode: "A04", orderNo: order.id, step: 6, poolItemId: "sid|nid|sim", standardFinishClaim: true, standardFinishComboIntent: "claim-start", standardFinishClaimSheetToken: "sheet-7" });
eq("pendingRecord 保存 claim 冪等重試資料", [pendingClaim.standardFinishClaim, pendingClaim.standardFinishComboIntent, pendingClaim.standardFinishClaimSheetToken], [true, "claim-start", "sheet-7"]);

console.log("\n== 開工被擋：卡片提示（2026-11-13 A03 STATION_NOT_SET） ==");
{
  const notSet = c.statusView({ status: "rejected", reject_code: "STATION_NOT_SET", reject_message: "A03 目前沒有掛工單（等待工單），請找生管設定。" }, "start", 0);
  eq("開工 STATION_NOT_SET → 新白話", [notSet.title, notSet.text], ["沒有開工", "這台還沒掛上工單，請找生管在 Factory 設定後再按開工。"]);
  eq("停工 STATION_NOT_SET 文字不變", c.statusView({ status: "rejected", reject_code: "STATION_NOT_SET" }, "stop", 0).text, "舊 MES 這台還沒設定工單，請找生管。");
  const at = Date.parse("2026-11-13T08:40:00Z");   // 台北 16:40
  const rec = c.startRejectRecord({ machineCode: "a03", orderNo: "XX01202610210005", step: 2, view: notSet, rejectMessage: "A03 目前沒有掛工單（等待工單），請找生管設定。", at });
  eq("紀錄：機台大寫、代碼、工廠說明", [rec.machineCode, rec.code, rec.step, rec.detail], ["A03", "STATION_NOT_SET", 2, "A03 目前沒有掛工單（等待工單），請找生管設定。"]);
  const ctx = { machineCode: "A03", orderNo: "XX01202610210005", step: 2, commandRows: [], now: new Date(at + 60000) };
  eq("同台同單同道 → 專用鍵", c.startRejectNotice(rec, ctx), { key: "start_reject_station_not_set", params: {}, code: "STATION_NOT_SET", detail: "A03 目前沒有掛工單（等待工單），請找生管設定。" });
  eq("換道次 → 不顯示", c.startRejectNotice(rec, { ...ctx, step: 3 }), null);
  eq("換單 → 不顯示", c.startRejectNotice(rec, { ...ctx, orderNo: "XX0" }), null);
  eq("別台 → 不顯示", c.startRejectNotice(rec, { ...ctx, machineCode: "A04" }), null);
  eq("隔天 → 不顯示", c.startRejectNotice(rec, { ...ctx, now: new Date(at + 24 * 3600000) }), null);
  const appliedLater = [{ machine_code: "A03", command_type: "start", status: "applied", expected_order_no: "XX01202610210005", expected_index_sn: 2, applied_at: new Date(at + 30000).toISOString() }];
  eq("之後開工 applied → 不顯示", c.startRejectNotice(rec, { ...ctx, commandRows: appliedLater }), null);
  const appliedBefore = [{ ...appliedLater[0], applied_at: new Date(at - 3600000).toISOString() }];
  eq("更早的 applied 不影響", c.startRejectNotice(rec, { ...ctx, commandRows: appliedBefore })?.key, "start_reject_station_not_set");
  const other = c.statusView({ status: "rejected", reject_code: "OPERATOR_NOT_SET", reject_message: "no operator" }, "start", 0);
  eq("其他代碼 → 通用：標題＋白話＋工廠說明", c.startRejectNotice(c.startRejectRecord({ machineCode: "A03", orderNo: "W", step: 1, view: other, rejectMessage: "no operator", at }), { machineCode: "A03", orderNo: "W", step: 1, now: new Date(at) }),
    { key: "start_reject_generic", params: { title: "沒有開工", reason: "舊 MES 這台還沒設定好作業員，請找生管。" }, code: "OPERATOR_NOT_SET", detail: "no operator" });
  const unknown = c.statusView({ status: "rejected", reject_code: "NEW_CODE_X", reject_message: "工廠新原因" }, "start", 0);
  eq("未知代碼 → 保守標題＋工廠說明", c.startRejectNotice(c.startRejectRecord({ machineCode: "A03", orderNo: "W", step: 1, view: unknown, rejectMessage: "工廠新原因", at }), { machineCode: "A03", orderNo: "W", step: 1, now: new Date(at) }),
    { key: "start_reject_generic", params: { title: "結果待核對", reason: "沒有完成，舊 MES 狀態請核對" }, code: "NEW_CODE_X", detail: "工廠新原因" });
  eq("applied 不記", c.startRejectRecord({ machineCode: "A03", orderNo: "W", step: 1, view: c.statusView({ status: "applied" }, "start", 0), at }), null);
  eq("expired 也記", c.startRejectRecord({ machineCode: "A03", orderNo: "W", step: 1, view: c.statusView({ status: "expired" }, "start", 0), at })?.code, "EXPIRED");
  eq("壞紀錄 → 不顯示", c.startRejectNotice("x", ctx), null);
}
// ALREADY_CLOSED（工廠端新代碼）：這一道先前就關過了，這次送的關站沒有執行。平靜告知、不算成功、不叫人核對舊 MES。
{
  const msg = "工單 …123456 第 2 道 先前已經關站完成（11/21 12:57），不用再關。機台現在是別張單或別道，要關現在這張請重新整理後再按。";
  const fallback = "這一道先前已經關站完成，不用再關。請重新整理畫面。";
  const snap = { already_closed: true, closed_at: "2026-11-21T04:57:00Z", original_reject_code: "ORDER_MISMATCH" };
  const withMsg = c.statusView({ status: "rejected", reject_code: "ALREADY_CLOSED", reject_message: msg, legacy_snapshot: snap }, "close", 0);
  eq("ALREADY_CLOSED 有工廠說明 → 標題平靜、內文＝工廠原文", [withMsg.title, withMsg.text, withMsg.detail, withMsg.code], ["先前已關站", msg, "", "ALREADY_CLOSED"]);
  eq("ALREADY_CLOSED 不是成功、是終局、非錯誤色", [withMsg.phase, withMsg.terminal, withMsg.tone, withMsg.alreadyClosed, withMsg.factoryMessage], ["rejected", true, "warn", true, true]);
  eq("ALREADY_CLOSED 不帶下一道／短交（不當成這次關站成功）", ["nextStep" in withMsg, "shortQty" in withMsg], [false, false]);
  eq("ALREADY_CLOSED 帶出 closed_at", withMsg.closedAt, "2026-11-21T04:57:00Z");
  eq("ALREADY_CLOSED legacy_snapshot 是 JSON 字串也可以", c.statusView({ status: "rejected", reject_code: "ALREADY_CLOSED", legacy_snapshot: JSON.stringify(snap) }, "close", 0).closedAt, "2026-11-21T04:57:00Z");
  const noMsg = c.statusView({ status: "rejected", reject_code: "already_closed" }, "close", 0);
  eq("ALREADY_CLOSED 沒有工廠說明 → 固定句", [noMsg.title, noMsg.text, noMsg.detail, noMsg.factoryMessage, noMsg.closedAt], ["先前已關站", fallback, "", false, null]);
  eq("ALREADY_CLOSED 空白說明 → 固定句", c.statusView({ status: "rejected", reject_code: "ALREADY_CLOSED", reject_message: "   " }, "close", 0).text, fallback);
  eq("ALREADY_CLOSED 文案沒有「核對／沒有關站／未完成」", /核對|沒有關站|未完成|待核對/.test(withMsg.title + withMsg.text + noMsg.title + noMsg.text), false);
  eq("ALREADY_CLOSED 不在全域沒動清單、也不在已改清單", [c.LEGACY_UNTOUCHED_CODES.includes("ALREADY_CLOSED"), c.LEGACY_CHANGED_CODES.includes("ALREADY_CLOSED")], [false, false]);
  eq("rejectText：ALREADY_CLOSED 有白話", c.rejectText("ALREADY_CLOSED").text, fallback);
  for (const type of ["start", "stop", "claim_next", "stop_report", "takeover"]) {
    const other = c.statusView({ status: "rejected", reject_code: "ALREADY_CLOSED", reject_message: msg }, type, 0);
    eq(`非關站 ${type}＋ALREADY_CLOSED → 維持不認得代碼的保守行為`,
      [other.title, other.text, other.detail, other.tone, other.alreadyClosed],
      ["結果待核對", "沒有完成，舊 MES 狀態請核對", msg, "warn", undefined]);
  }
  // 卡片：不寫「關站沒成功，請再按完工」，也不鎖完工鈕（機台上可能已經是別張單）
  const cardRow = { status: "rejected", reject_code: "ALREADY_CLOSED", reject_message: msg, machine_code: "A04", expected_order_no: "WO-9", expected_index_sn: 2, requested_at: "2026-11-21T05:10:00Z" };
  eq("卡片 ALREADY_CLOSED → already_closed（不鎖完工）", c.closeCardState(cardRow), { kind: "already_closed", reason: msg });
  eq("卡片 ALREADY_CLOSED：這筆之後沒有重新開工 → 顯示", c.closeCardState(cardRow, { machineCode: "A04", orderNo: "WO-9", step: 2, actualStartAt: "2026-11-21T01:00:00Z" })?.kind, "already_closed");
  eq("卡片 ALREADY_CLOSED：目前是別張工單 → 不顯示", c.closeCardState(cardRow, { machineCode: "A04", orderNo: "WO-10", step: 2, actualStartAt: "2026-11-21T01:00:00Z" }), null);
  eq("卡片 ALREADY_CLOSED：目前是別道 → 不顯示", c.closeCardState(cardRow, { machineCode: "A04", orderNo: "WO-9", step: 3, actualStartAt: "2026-11-21T01:00:00Z" }), null);
  eq("卡片 ALREADY_CLOSED：之後又重新開工 → 過時不顯示", c.closeCardState(cardRow, { machineCode: "A04", orderNo: "WO-9", step: 2, actualStartAt: "2026-11-21T06:00:00Z" }), null);
  eq("同一道先 applied 後 ALREADY_CLOSED → 卡片仍是已關站", c.closeCardState(c.latestCloseByOrder([cardRow, { ...cardRow, status: "applied", reject_code: null, reject_message: null, requested_at: "2026-11-21T04:57:00Z" }]).get("A04|WO-9|2")).kind, "applied");
  // 回歸：未知代碼照舊保守
  const future = c.statusView({ status: "rejected", reject_code: "SOME_FUTURE_CODE", reject_message: "工廠新原因" }, "close", 0);
  eq("回歸：未知代碼（關站）仍是結果待核對＋工廠說明放 detail", [future.title, future.text, future.detail, future.tone, future.alreadyClosed], ["結果待核對", "沒有完成，舊 MES 狀態請核對", "工廠新原因", "warn", undefined]);
  eq("回歸：未知代碼卡片仍是 rejected", c.closeCardState({ status: "rejected", reject_code: "SOME_FUTURE_CODE", reject_message: "工廠新原因" }), { kind: "rejected", reason: "工廠新原因" });
  eq("回歸：LOCK_TIMEOUT 關站標題不變", c.statusView({ status: "rejected", reject_code: "LOCK_TIMEOUT" }, "close", 0).title, "沒有關站");
}
// 完工關站：pendingRecord 保留送出時的完工畫面代號（app.js 判斷要不要自動關畫面）
eq("pendingRecord 保留完工畫面代號", c.pendingRecord({ ...rec, commandType: "close", finishCloseReportCommandUuid: UUID, finishCloseSheetToken: "abc-3" }).finishCloseSheetToken, "abc-3");
eq("pendingRecord 沒有代號 → null（不自動關）", c.pendingRecord(rec).finishCloseSheetToken, null);

// L-170：B03–B07 卡片底部要用的「這台機台今天第一次開工」
{
  const now = new Date("2026-12-28T10:00:00+08:00");
  const r = (machine_code, at, extra = {}) => ({ machine_code, command_type: "start", status: "applied", applied_at: at, operator_app_user_id: "u1", ...extra });
  const first = (rows, over = {}) => { const v = c.firstStartToday(rows, { machineCode: "b03", now, ...over }); return v && [v.hm, v.operatorId]; };
  eq("今天第一次：不靠排序、不看哪一張單", first([r("B03", "2026-12-28T05:00:00Z", { operator_app_user_id: "u2" }), r("B03", "2026-12-28T00:36:55Z")]), ["08:36", "u1"]);
  eq("昨天／明天（台灣日期）的不算", first([r("B03", "2026-12-27T15:59:59Z"), r("B03", "2026-12-28T16:00:00Z")]), null);
  eq("台灣 00:00 起算今天", first([r("B03", "2026-12-27T16:00:00Z")]), ["00:00", "u1"]);
  eq("別台、停工、沒套用、沒有套用時間都不算", first([r("B04", "2026-12-28T00:00:00Z"), r("B03", "2026-12-28T00:00:00Z", { command_type: "stop" }), r("B03", "2026-12-28T00:00:00Z", { status: "rejected" }), r("B03", null)]), null);
  eq("沒有人員代號 → 空字串", first([r("B03", "2026-12-28T00:36:55Z", { operator_app_user_id: null })]), ["08:36", ""]);
  eq("資料不是陣列 → null", first(null), null);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

// 12/12 UI fix：被拒時不露出工程原文，改白話＋請通知生管；代碼另放小字（app.js 顯示 view.code）
{
  const eng = c.statusView({ status: "rejected", reject_code: "LEGACY_REJECTED", reject_message: "Manufacture.OrderNO 不存在 SQLSTATE 42000" }, "start", 0);
  eq("工程原文不進 detail", eng.detail, "");
  eq("改白話＋請通知生管", eng.text.endsWith("請通知生管。"), true);
  eq("代碼保留給小字", eng.code, "LEGACY_REJECTED");
  const plain = c.statusView({ status: "rejected", reject_code: "SOME_FUTURE_CODE", reject_message: "工廠新原因" }, "start", 0);
  eq("中文原因照舊顯示", plain.detail, "工廠新原因");
  eq("開工確認卡不再有工程用字", c.legacyStateLines({ order: { stationStep: 3 }, legacy: null, nowMs: Date.now() }).join("").includes("派工橋"), false);
}
