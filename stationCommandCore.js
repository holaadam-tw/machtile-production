// stationCommandCore.js — 機台卡片「開工／停工」回寫舊 MES（第 1 階段，owner 2026-10-07）。
//
// 為什麼存在：作業員在 App 按「開工／停工」要跟電子紙 LabelWork 一樣改到舊 MES（Manufacture State）。
// App 只送一筆「指令」到 Supabase station_commands（machtile_submit_station_command），工廠端
// （Factory 背景服務）核對舊 MES 現況後才套用，結果寫回同一列；App 輪詢那一列顯示結果。
//
// 合約：ops/factory-deploy/2026-10-07-cnc-writeback/CONTRACT_station_commands.md r3（mini-mes #103 head 72728385）。
//   狀態形狀（DB CHECK）：pending＝claimed_*／reject_* 全空；claimed＝有 claimed_at/by；
//   applied／rejected＝有 claimed；expired＝沒有 claimed、reject_code 只能是 EXPIRED。
//   時間：pending 10 分鐘沒人領 → expired（只在下一次 submit/claim 才落地）；claimed 租約 2 分鐘，逾期仍是
//   claimed、會被重新領走；requested_at 起 3 分鐘（max_apply_age）後不能 applied，套用端只能 rejected STALE_COMMAND。
//   MANUAL_RELEASED＝rejected（主管釋放租約已過的 claimed，舊 MES 狀態未知）。
//   LEGACY_APPLIED_LATE＝rejected（r3：舊 MES 其實已改，只是回報太晚）。
//   → App 只依伺服器 status 顯示結果（applied／rejected／expired），自己絕不判「過期／沒生效」。
//     年齡只用伺服器的 requested_at 加「伺服器時鐘差」算，且只拿來加一句提示，不當結果。
//
// 防呆（2026-10-06 事故：作業員報到錯的單）：
//   送出前一定先跳確認卡，大字列出 機台／工單號／料號＋品名／第幾道＋工序名／畫面資料時間的舊 MES 現況，
//   開卡時重讀這一道是否還在這台，作業員要按「確認」才送。第 1 階段不換單：「不是這張單」只叫他找生管。
//
// 旗標：config.stationCommandMachines（陣列，例 ["A04"]；"*"＝全部）。空／沒設＝全部機台關（預設）。
// 表或 RPC 不存在 → 功能整個藏起來（App 跟現在一模一樣）。
//
// DOM 與 fetch 留在 app.js；這裡只做可測的決策與文字。
(function attachMachTileStationCommandCore(root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MachTileStationCommandCore = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function createMachTileStationCommandCore() {
  "use strict";

  const COMMAND_TYPES = Object.freeze(["start", "stop", "close", "claim_next", "stop_report", "takeover"]);
  const GENERIC_SUBMIT_COMMAND_TYPES = Object.freeze(["start", "stop", "close", "claim_next"]);
  const PAUSE_LABEL = "暫停";
  const TYPE_LABEL = Object.freeze({ start: "開工", stop: "停工", close: "關站", claim_next: "接下一道" });
  const TERMINAL = Object.freeze(["applied", "rejected", "expired"]);
  // 合約 r2 §2 的伺服器常數（App 只用來寫提示與決定何時停止輪詢，不用來判結果）
  const MAX_APPLY_AGE_MS = 3 * 60 * 1000;      // max_apply_age()
  const CLAIM_LEASE_MS = 2 * 60 * 1000;        // claim_lease()
  const PENDING_EXPIRE_MS = 10 * 60 * 1000;    // expire_stale（寫死 10 分鐘）
  // App 不會自己結束一筆指令：一直輪詢到伺服器給 applied／rejected／expired。
  // 只是在本機經過 10 分鐘＋1 分鐘後解開按鈕（伺服器下一次 submit 會先把 >10 分鐘的 pending 轉成 expired，
  // 所以那時重按不會撞 MACHINE_COMMAND_IN_FLIGHT），輪詢照樣繼續、改 15 秒一次。用本機經過時間（同一個時鐘）。
  const CLIENT_UNLOCK_MS = PENDING_EXPIRE_MS + 60 * 1000;
  // 重新整理後還記得的上限（超過一天的紀錄丟掉）
  const PENDING_KEEP_MS = 24 * 60 * 60 * 1000;
  // 送出 RPC 的逾時（逾時走「不知道有沒有送到」的路，uuid 不變）
  const SUBMIT_TIMEOUT_MS = 20 * 1000;
  const SUBMIT_RPC = "machtile_submit_station_command";
  const REPLACE_STOPPED_RPC = "machtile_submit_replace_stopped_command";
  const MISSING_PART_NO = "未提供";

  function normCode(value) {
    return String(value ?? "").trim().toUpperCase();
  }

  function text(value) {
    return String(value ?? "").trim();
  }

  // ---------------------------------------------------------------- 旗標
  // 接受陣列或逗號字串；"*" ＝全部。其他型別（true、物件…）一律當作關，避免誤開全廠。
  function parseFlag(value) {
    let items = [];
    if (Array.isArray(value)) items = value;
    else if (typeof value === "string") items = value.split(",");
    const codes = items.map(normCode).filter(Boolean);
    return { all: codes.includes("*"), machines: codes.filter((c) => c !== "*") };
  }

  function flagIsOn(flag) {
    return Boolean(flag && (flag.all || (flag.machines && flag.machines.length)));
  }

  function enabledForMachine(flag, machineCode) {
    if (!flagIsOn(flag)) return false;
    const code = normCode(machineCode);
    if (!code) return false;
    return flag.all || flag.machines.includes(code);
  }

  function finishCloseDecision({ enabled, machines, machineCode, reportType, serverStatus } = {}) {
    if (enabled !== true || !enabledForMachine(parseFlag(machines), machineCode)) return { send: false, reason: "flag_off" };
    if (reportType !== "finish") return { send: false, reason: "not_finish" };
    if (serverStatus !== "applied") return { send: false, reason: "report_not_applied" };
    return { send: true, reason: "" };
  }

  function closeSubmissionKey({ machineCode, orderNo, step, expectedSimulationId } = {}) {
    const machine = normCode(machineCode), order = text(orderNo), simulation = text(expectedSimulationId);
    const index = Number(step);
    return machine && order && Number.isInteger(index) && index > 0
      ? [machine, order.toUpperCase(), index, ...(simulation ? [simulation] : [])].join("|") : "";
  }

  function closeSubmissionBlocked(fields, submittingKeys, pendingRecord, nowMs = Date.now()) {
    const key = closeSubmissionKey(fields);
    if (!key) return false;
    if (submittingKeys?.has?.(key)) return true;
    if (closeSubmissionKey(pendingRecord) !== key) return false;
    if (lockReleased(pendingRecord?.startedAt, nowMs) && releasedNote(pendingRecord?.lastStatus).unlock) return false;
    return true;
  }

  // Applied only describes the card currently on screen when it happened after this process's latest start.
  // If start time is unavailable, keep the conservative 24-hour fallback requested for legacy data.
  // latestStart＝同機台同單同道最新一筆 applied start（卡片已載入的 station_commands）。雲端 actual_start_at 只記首次開工，
  // 關站後重開再開工不會更新它；所以 close 之後若還有更晚的 applied start，這筆 close 視為過時（2026-12-03 A05 完工鈕誤鎖）。
  function appliedCloseIsCurrent(row, { machineCode, orderNo, step, actualStartAt, latestStart = null, nowMs = Date.now() } = {}) {
    if (text(row?.status).toLowerCase() !== "applied") return true;
    const same = normCode(row?.machine_code) === normCode(machineCode)
      && text(row?.expected_order_no).toUpperCase() === text(orderNo).toUpperCase()
      && Number(row?.expected_index_sn) === Number(step);
    if (!same) return true;
    const appliedAt = Date.parse(row?.requested_at || row?.applied_at);
    if (startAfterClose(latestStart, row, { machineCode, orderNo, step }, appliedAt)) return false;
    const startedAt = Date.parse(actualStartAt);
    if (Number.isFinite(startedAt)) return Number.isFinite(appliedAt) && appliedAt > startedAt;
    return Number.isFinite(appliedAt) && Number(nowMs) - appliedAt >= 0 && Number(nowMs) - appliedAt <= PENDING_KEEP_MS;
  }

  function startAfterClose(start, closeRow, { machineCode, orderNo, step }, closeAt) {
    if (!start || text(start.status).toLowerCase() !== "applied") return false;
    if (String(start.command_type || "start").toLowerCase() !== "start") return false;
    if (normCode(start.machine_code) !== normCode(machineCode)
      || text(start.expected_order_no).toUpperCase() !== text(orderNo).toUpperCase()
      || Number(start.expected_index_sn) !== Number(step)) return false;
    const startAt = Date.parse(start.requested_at || start.applied_at);
    return Number.isFinite(startAt) && Number.isFinite(closeAt) && startAt > closeAt;
  }

  // 每個 machine|order|step 最新一筆 applied start（rows 不必排序；非 start／非 applied 略過）
  function latestStartByOrder(rows) {
    const result = new Map();
    (Array.isArray(rows) ? rows : []).forEach((row) => {
      if (String(row?.command_type || "").toLowerCase() !== "start" || text(row?.status).toLowerCase() !== "applied") return;
      const machine = normCode(row?.machine_code), order = text(row?.expected_order_no), step = Number(row?.expected_index_sn);
      if (!machine || !order || !Number.isInteger(step) || step <= 0) return;
      const key = `${machine}|${order}|${step}`;
      const at = Date.parse(row?.requested_at || row?.applied_at);
      const cur = result.get(key);
      const curAt = cur ? Date.parse(cur.requested_at || cur.applied_at) : NaN;
      if (!cur || (Number.isFinite(at) && (!Number.isFinite(curAt) || at > curAt))) result.set(key, row);
    });
    return result;
  }

  // Rows should be ordered requested_at.desc. An applied close is final for the card identity:
  // a later rejected retry must not overwrite it. Without an applied row, keep the newest row.
  function latestCloseByOrder(rows) {
    const result = new Map();
    (Array.isArray(rows) ? rows : []).forEach((row) => {
      if (row?.command_type && String(row.command_type).toLowerCase() !== "close") return;
      const machine = normCode(row?.machine_code), order = text(row?.expected_order_no), step = Number(row?.expected_index_sn);
      if (!machine || !order || !Number.isInteger(step) || step <= 0) return;
      const key = `${machine}|${order}|${step}`;
      const current = result.get(key);
      if (!current || (text(current.status).toLowerCase() !== "applied" && text(row?.status).toLowerCase() === "applied")) result.set(key, row);
    });
    return result;
  }

  function closeCardState(row, current = null) {
    if (!row) return null;
    const status = text(row.status).toLowerCase();
    if (status === "applied" && current && !appliedCloseIsCurrent(row, current)) return null;
    if (status === "applied") return { kind: "applied", text: "已關站", finishDisabled: true };
    if (status === "pending" || status === "claimed") return { kind: "pending" };
    const guard = row.legacy_snapshot?.guard || {};
    if (status === "rejected" && text(guard.code) === "PREVIOUS_STEP_OPEN" && guard.hard === false) return { kind: "confirm" };
    // ALREADY_CLOSED＝這一道先前就關過了、這次沒有寫任何東西：卡片不能寫「關站沒成功，請再按完工」。
    // 不設 finishDisabled（這次送的關站沒有執行；機台上可能已經是別張單）。同一道在這筆之後又重新開工 → 這筆已過時，不顯示。
    if (status === "rejected" && text(row.reject_code).toUpperCase() === "ALREADY_CLOSED") {
      const sameCard = !current || (normCode(row.machine_code) === normCode(current.machineCode)
        && text(row.expected_order_no).toUpperCase() === text(current.orderNo).toUpperCase()
        && Number(row.expected_index_sn) === Number(current.step));
      if (!sameCard) return null;
      const sentAt = Date.parse(row.requested_at), startedAt = Date.parse(current?.actualStartAt);
      if (Number.isFinite(startedAt) && Number.isFinite(sentAt) && sentAt <= startedAt) return null;
      return { kind: "already_closed", reason: text(row.reject_message) };
    }
    return { kind: "rejected", reason: text(row.reject_message) || text(row.reject_code) };
  }

  // 有卡片「開工／停工」的機台，開工確認卡已順便記今日開工；單台報工不再顯示重複的「今日開工」分頁。
  // 若既有連結／flow 指定 dailyStart，移到下一個仍可用的分頁「中午報工」。
  function dailyStartReportVisible(flag, machineCode) {
    return !enabledForMachine(flag, machineCode);
  }
  function reportTypeForMachine(requestedType, flag, machineCode) {
    return requestedType === "dailyStart" && !dailyStartReportVisible(flag, machineCode) ? "noon" : requestedType;
  }

  // 舊 MES 多工站（ManufactureII，B01–B07）。第 1 階段派工橋還沒把 ManufactureII.Id 同步上來，
  // 沒有這個 id 的多工站不顯示按鈕（工廠端必須用 Id 才知道是哪一筆）。
  function isMultiStation(machineCode) {
    return /^B\d/.test(normCode(machineCode));
  }

  // 作業員帳號能送（合約 §3.1：role=operator、非橋接；套用帳號另有 APPLIER_CANNOT_SUBMIT）。
  // 管理員（admin）也能送（owner 2026-10-08 核定方案 C、D1–D4）：記成管理員本人按的；RPC 另有開關與「管理員對照表」，
  // App 這裡只是外觀閘門。橋接帳號一律不行；manager／planner 仍不行（D4b：先只開 admin）。
  const SUBMIT_ROLES = Object.freeze(["operator", "admin"]);
  function normRole(role) {
    return String(role || "").trim().toLowerCase();
  }
  function roleAllowed(role, isBridge) {
    return SUBMIT_ROLES.includes(normRole(role)) && isBridge !== true;
  }
  function isAdminActor(role, isBridge) {
    return normRole(role) === "admin" && isBridge !== true;
  }
  // 確認卡上給管理員看的兩行（作業員回空陣列）
  function actorLines(role, name) {
    if (normRole(role) !== "admin") return [];
    const who = text(name);
    return [who ? `你是管理員 ${who}，這筆會記成你按的` : "你是管理員，這筆會記成你按的", "你不在機台旁，請先確認現場狀況"];
  }

  function isUuid(value) {
    return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(value || ""));
  }

  // 卡片要不要出現「開工／停工」：旗標開、作業員、功能可用、有目前工單（含工序 id、單號、第幾道）。
  function eligibility({ flag, role, isBridge, availability, machineCode, order, isUnassignedBucket } = {}) {
    if (!enabledForMachine(flag, machineCode)) return { ok: false, reason: "flag_off" };
    if (!roleAllowed(role, isBridge)) return { ok: false, reason: "not_operator" };
    if (availability !== "ready") return { ok: false, reason: "unavailable" };
    if (isUnassignedBucket) return { ok: false, reason: "no_machine" };
    if (!order) return { ok: false, reason: "no_order" };
    if (order.offStation === true) return { ok: false, reason: "off_station" };
    if (!text(order.id)) return { ok: false, reason: "no_order_no" };
    if (!isUuid(order.processId)) return { ok: false, reason: "no_process" };
    const step = Number(order.stationStep);
    if (!Number.isInteger(step) || step <= 0) return { ok: false, reason: "no_step" };
    if (isMultiStation(machineCode) && !text(order.manufactureIiId)) return { ok: false, reason: "multi_station_unsupported" };
    return { ok: true, reason: "" };
  }

  // ---------------------------------------------------------------- uuid
  // crypto.randomUUID 舊 WebView 沒有 → 用 getRandomValues 組 v4；兩個都沒有 → 丟錯（不出按鈕的責任在呼叫端）
  function newUuid(cryptoObj) {
    const c = cryptoObj || (typeof crypto !== "undefined" ? crypto : null);
    if (c && typeof c.randomUUID === "function") return c.randomUUID();
    if (!c || typeof c.getRandomValues !== "function") throw new Error("NO_CRYPTO");
    const b = c.getRandomValues(new Uint8Array(16));
    b[6] = (b[6] & 0x0f) | 0x40;
    b[8] = (b[8] & 0x3f) | 0x80;
    const h = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
  }

  // ---------------------------------------------------------------- 時間
  function pad2(n) {
    return String(n).padStart(2, "0");
  }

  function formatTime(value) {
    if (!value) return "";
    const ms = Date.parse(value);
    if (!Number.isFinite(ms)) return "";
    const d = new Date(ms);
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  }

  // 「最近一次同步（hh:mm）」：同一天只寫時分，不同天加月/日
  function formatHm(value, nowMs) {
    if (!value) return "";
    const ms = Date.parse(value);
    if (!Number.isFinite(ms)) return "";
    const d = new Date(ms);
    const n = new Date(Number.isFinite(Number(nowMs)) ? Number(nowMs) : Date.now());
    const hm = `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
    const sameDay = d.getFullYear() === n.getFullYear() && d.getMonth() === n.getMonth() && d.getDate() === n.getDate();
    return sameDay ? hm : `${d.getMonth() + 1}/${d.getDate()} ${hm}`;
  }

  // 伺服器時鐘差：送出 RPC 回來那一刻，新建的列 requested_at＝伺服器 now()。offset＝平板時間－伺服器時間。
  function serverOffset(requestedAt, clientNowMs) {
    const at = Date.parse(requestedAt);
    const now = Number(clientNowMs);
    return Number.isFinite(at) && Number.isFinite(now) ? now - at : null;
  }

  // 指令在伺服器時鐘上的年齡；沒有時鐘差 → null（不判斷）
  function serverAgeMs(requestedAt, offset, clientNowMs) {
    const at = Date.parse(requestedAt);
    if (!Number.isFinite(at) || offset === null || offset === undefined || !Number.isFinite(Number(offset))) return null;
    return Number(clientNowMs) - Number(offset) - at;
  }

  // ---------------------------------------------------------------- 確認卡
  function legacyRowFor(rows, { workOrderNo, machineCode, step }) {
    const list = Array.isArray(rows) ? rows : [];
    const wo = text(workOrderNo);
    const code = normCode(machineCode);
    const n = Number(step);
    return list.find((r) => r && text(r.work_order_no) === wo && normCode(r.machine_code) === code && Number(r.process_order) === n) || null;
  }

  const OPEN_PROCESS_STATUS = Object.freeze(["pending", "running", "abnormal", "waiting_inspection"]);
  const CLOSED_WO_STATUS = Object.freeze(["completed", "shipped", "cancelled"]);

  // 開卡時重讀的 work_order_processes 列（含 work_orders、machines）→ 這一道是不是還掛在這台、道次沒變。
  // 不符就不給送（卡片資料過時），料號只取 work_orders.part_no（不拿圖號頂替）。
  // allowPaused：只有「選工單／開工分開」開關開的機台才傳 true——雲端停工 applied 後 status＝paused（PR #135），
  // 單仍掛這台，接回要能按開工。沒傳＝跟以前一樣不收 paused。
  function freshCheck({ order, machineCode, row, allowPaused = false } = {}) {
    const stale = (reason) => ({ ok: false, reason, text: "畫面上的工單資料已經過時（這一道不在這台、道次變了或已結束），請重新整理畫面再按。" });
    if (!row) return stale("process_not_found");
    const wo = row.work_orders || {};
    const machine = row.machines || {};
    if (row.off_station_at) return stale("off_station");
    if (normCode(machine.machine_code) !== normCode(machineCode)) return stale("machine_changed");
    if (Number(row.process_order) !== Number(order && order.stationStep)) return stale("step_changed");
    if (text(wo.work_order_no) !== text(order && order.id)) return stale("order_changed");
    if (!OPEN_PROCESS_STATUS.includes(text(row.status)) && !(allowPaused === true && text(row.status) === "paused")) return stale("process_closed");
    if (CLOSED_WO_STATUS.includes(text(wo.status))) return stale("order_closed");
    return {
      ok: true, reason: "", text: "",
      partNo: text(wo.part_no) || null,
      partName: text(wo.part_name),
      operationName: text(row.process_name),
    };
  }

  // 舊 MES 現況：一律寫成「最近一次同步（時間）顯示…」，不寫肯定句（資料是派工橋 legacy_snapshot_at 那一刻讀的）。
  function legacyStateLines({ order, legacy, legacyError, nowMs } = {}) {
    const step = Number(order && order.stationStep);
    const at = legacy ? formatHm(legacy.legacy_snapshot_at, nowMs) : "";
    const stamp = `最近一次同步（${at || "時間不明"}）`;
    const lines = [];
    lines.push(`${stamp}顯示：舊 MES 這台掛的是這張單的第 ${Number.isInteger(step) && step > 0 ? step : "?"} 道；按確認後工廠會再核對一次`);
    if (legacyError) {
      lines.push("舊 MES 報工數字暫時讀不到");
    } else if (legacy) {
      lines.push(`${stamp}顯示：舊 MES 已報 良品 ${Number(legacy.legacy_output || 0)}、不良 ${Number(legacy.legacy_fail || 0)}`);
      const settled = formatTime(legacy.legacy_updated_at);
      if (settled) lines.push(`舊 MES 最後報工：${settled}`);
    } else {
      lines.push("最近一次同步裡，這一道還沒有舊 MES 報工數字");
    }
    lines.push("開工中／停工中的狀態還沒有同步過來；按確認後工廠會再核對一次");
    return lines;
  }

  // owner 2026-12-03：B 機（多工站）按停工＝舊 MES 暫停，單仍掛在機台上，只改顯示字，不改送出的 command_type
  function pauseAware(type, machineCode) {
    return type === "stop" && isMultiStation(machineCode) ? PAUSE_LABEL : TYPE_LABEL[type];
  }

  function confirmModel({ commandType, machineCode, order, fresh, legacy, legacyError, otherOrderCount, nowMs, actorRole, actorName } = {}) {
    const type = COMMAND_TYPES.includes(commandType) ? commandType : "";
    const step = Number(order && order.stationStep);
    const others = Number(otherOrderCount || 0);
    const f = fresh && fresh.ok ? fresh : null;
    return {
      commandType: type,
      actionLabel: type ? pauseAware(type, machineCode) : "",
      title: type ? `確認${pauseAware(type, machineCode)}` : "",
      machine: normCode(machineCode),
      workOrderNo: text(order && order.id),
      partNo: f ? (f.partNo || "") : "",
      partNoDisplay: f && f.partNo ? f.partNo : MISSING_PART_NO,
      partName: (f && f.partName) || text(order && order.part),
      stepNo: Number.isInteger(step) && step > 0 ? step : null,
      stepLabel: Number.isInteger(step) && step > 0 ? `第 ${step} 道` : "",
      operationName: (f && f.operationName) || text(order && order.process),
      legacyLines: legacyStateLines({ order, legacy, legacyError, nowMs }),
      otherOrders: others > 0 ? `這台還掛 ${others} 張別的單` : "",
      notThisOrder: "現在做的不是這張？請找生管在舊 MES 換單。App 第一階段不會幫你換單。",
      confirmLabel: type ? `確認${pauseAware(type, machineCode)}` : "",
      isAdmin: normRole(actorRole) === "admin",
      adminLines: actorLines(actorRole, actorName),
    };
  }

  // ---------------------------------------------------------------- 送出
  // fields：{ commandUuid, commandType, machineCode, orderNo, step, partNo, manufactureIiId }
  // partNo 只能是 work_orders.part_no；沒有就送 null（不拿圖號頂替）。
  function submitPayload({ commandUuid, commandType, machineCode, orderNo, step, partNo, manufactureIiId, expectedSimulationId, shortCompletion, poolItemId, replaceStopped, acks } = {}) {
    if (!isUuid(commandUuid)) throw new Error("BAD_COMMAND_UUID");
    if (!GENERIC_SUBMIT_COMMAND_TYPES.includes(commandType)) throw new Error("BAD_COMMAND_TYPE");
    const code = normCode(machineCode);
    if (!code) throw new Error("NO_MACHINE");
    if (!text(orderNo)) throw new Error("NO_ORDER");
    const n = Number(step);
    if (!Number.isInteger(n) || n <= 0) throw new Error("NO_STEP");
    const payload = {
      p_command_uuid: commandUuid,
      p_command_type: commandType,
      p_machine_code: code,
      p_expected_order_no: text(orderNo),
      p_expected_index_sn: n,
      p_expected_part_no: text(partNo) || null,
      p_manufacture_ii_id: text(manufactureIiId) || null,
    };
    if (commandType === "close") {
      if (!text(expectedSimulationId)) throw new Error("NO_SIMULATION_ID");
      payload.p_expected_simulation_id = text(expectedSimulationId);
      if (shortCompletion != null) {
        const reason = text(shortCompletion.reason_code);
        const note = text(shortCompletion.note);
        if (!["MATERIAL_SHORT", "SCRAP", "OTHER"].includes(reason) || note.length > 500 || (reason === "OTHER" && !note)) throw new Error("SHORT_COMPLETION_REASON_INVALID");
        payload.p_short_completion = { reason_code: reason, note };
      }
      if (acks != null) {
        if (!Array.isArray(acks) || acks.length !== 1 || text(acks[0]).toUpperCase() !== "PREVIOUS_STEP_OPEN") throw new Error("INVALID_ACK");
        payload.p_acks = ["PREVIOUS_STEP_OPEN"];
      }
    } else if (acks != null) {
      throw new Error("INVALID_ACK");
    }
    if (commandType === "claim_next") {
      if (!text(poolItemId)) throw new Error("NO_POOL_ITEM_ID");
      payload.p_pool_item_id = text(poolItemId);
      if (replaceStopped === true) payload.p_replace_stopped = true;
      payload.p_expected_simulation_id = null;
    }
    return payload;
  }

  // ---------------------------------------------------------------- 錯誤分類
  // supabaseFetch 丟出的錯誤訊息形如 `404 {"code":"PGRST202",...}`。
  function isMissingResourceError(error) {
    const msg = String((error && error.message) || error || "");
    return /^404\b/.test(msg) || /PGRST20[25]|42P01|42883/.test(msg);
  }

  function isNetworkError(error) {
    const msg = String((error && error.message) || error || "");
    const name = String((error && error.name) || "");
    if (/^\d{3}\b/.test(msg)) return false;
    return name === "AbortError" || name === "TypeError" || /Failed to fetch|NetworkError|Load failed|network|timeout|逾時|abort/i.test(msg);
  }

  function serverMessage(error) {
    const msg = String((error && error.message) || error || "");
    const jsonStart = msg.indexOf("{");
    if (jsonStart >= 0) {
      try {
        const body = JSON.parse(msg.slice(jsonStart));
        return text(body.message || body.hint || body.details || "");
      } catch { /* 不是 JSON */ }
    }
    return msg.replace(/^\d{3}\s*/, "").trim();
  }

  // 合約 r2 §3.1：RPC 例外訊息開頭是錯誤碼
  const SUBMIT_ERROR_TEXT = Object.freeze({
    AUTH_REQUIRED: "登入已過期，請重新登入。",
    TENANT_ACCESS_DENIED: "這個帳號不屬於這間工廠，請重新登入。",
    ACCOUNT_DISABLED: "這個帳號已停用，請找管理員。",
    OPERATOR_REQUIRED: "只有作業員帳號可以按開工／停工。",
    APPLIER_CANNOT_SUBMIT: "這是工廠套用帳號，不能按開工／停工，請用作業員帳號登入。",
    TENANT_INACTIVE: "工廠帳戶目前停用，請找管理員。",
    APP_USER_REQUIRED: "這個帳號沒有對到作業員資料，請找管理員。",
    OPERATOR_LEGACY_ID_MISSING: "你的帳號還沒對到舊 MES 工號，請找生管或管理員設定。",
    OPERATOR_LEGACY_ID_INVALID: "你的帳號對到的舊 MES 工號格式不對，請找管理員修正。",
    MACHINE_NOT_ALLOWED: "你的帳號不能操作這台機台（課別不符），請找生管。",
    COMMAND_UUID_CONFLICT: "這筆指令跟之前送過的內容不一樣，請關掉重新按一次。",
    MACHINE_COMMAND_IN_FLIGHT: "這台已經有一筆開工／停工在等工廠處理（可能是別台平板按的），請等它有結果再按。",
    // 管理員路徑（mini-mes station_commands admin actor migration）：都是寫入前就拒絕＝舊 MES 沒動
    ADMIN_LEGACY_ID_MISSING: "管理員帳號還沒對應舊 MES 工號，請找 Claude 設定",
    ADMIN_SUBMIT_DISABLED: "管理員開工／停工尚未開放",
    FORBIDDEN: "這個管理員帳號的角色資料不一致，請找管理員檢查。",
    // 雲端名單還沒有這個原因（例：換機台）：寫入前就拒絕，不是工單資料壞了
    INVALID_STOP_REASON: "這個停工原因還沒啟用，這次沒有停工，件數也沒有送出。請改選別的原因再送。",
  });
  const INVALID_INPUT_TEXT = "卡片上的工單資料不完整（機台、工單號、第幾道或料號），請重新整理；還是不行請找生管。";

  function errorCodeOf(message) {
    const m = String(message || "").match(/^([A-Z][A-Z0-9_]{2,63})(?![A-Z0-9_])/);
    return m ? m[1] : "";
  }

  // RPC 本身拒絕（還沒建成指令）→ 白話。retry＝不知道有沒有送到，可以用同一個 uuid 重送。
  function submitErrorText(error) {
    if (isMissingResourceError(error)) return { missing: true, retry: false, text: "這個功能還沒在伺服器啟用，請改用電子紙。" };
    if (isNetworkError(error)) return { missing: false, retry: true, text: "網路不穩，還不知道有沒有送到。按「重送」會用同一筆指令，不會重複開工／停工。" };
    const msg = serverMessage(error);
    const status = Number(String((error && error.message) || "").slice(0, 3));
    const code = errorCodeOf(msg);
    if (code && SUBMIT_ERROR_TEXT[code]) return { missing: false, retry: false, code, text: SUBMIT_ERROR_TEXT[code] };
    if (/^INVALID_|^COMMAND_UUID_REQUIRED$/.test(code)) return { missing: false, retry: false, code, text: INVALID_INPUT_TEXT };
    if (status === 401 || status === 403) return { missing: false, retry: false, text: "登入已過期或沒有權限，請重新登入。" };
    return { missing: false, retry: status >= 500, text: msg ? `送出失敗：${msg}` : "送出失敗，請稍後再試或找生管。" };
  }

  // 工廠回的拒絕代碼（finish rejected）＋伺服器保留碼（EXPIRED、MANUAL_RELEASED）
  const REJECT_TEXT = Object.freeze({
    REPLACE_STOPPED_FORBIDDEN: "只有管理員或經理可以改掛已停機工單。",
    REPLACE_STOPPED_NOT_STOPPED: "機台必須先停機，才能改掛工單。",
    REPLACE_STOPPED_ALREADY_REPORTED: "這張單已有報工，請先處理。",
    ORDER_MISMATCH: "舊 MES 這台現在不是這張工單（或不是這一道）。請找生管確認；App 不會幫你換單。",
    STATION_NOT_SET: "舊 MES 這台還沒設定工單，請找生管。",
    OPERATOR_NOT_SET: "舊 MES 這台還沒設定好作業員，請找生管。",
    ALREADY_RUNNING: "舊 MES 這台已經是開工中，不用再開工。",
    ALREADY_STOPPED: "舊 MES 這台已經是停工中（或還沒開工），不用再停工。",
    RMS_UNAVAILABLE: "工廠的機台服務沒有回應，請找生管確認舊 MES 狀態。",
    APS_SIM_NOT_FOUND: "舊 MES 找不到這張單的排程資料，請找生管。",
    STALE_COMMAND: "太久沒套用，舊 MES 沒動，請重按",
    LEGACY_APPLIED_LATE: "舊 MES 已經改了，但回報太晚；不要再按，請看機台電子紙或問生管核對",
    // 套用端 #785 新增：NEED_PAUSED、OPERATOR_LIST_TOO_LONG＝舊 MES 沒動；LEGACY_PARTIAL_WRITE、ORDER_CHANGED_DURING_APPLY＝舊 MES 已改（不可說沒生效）
    NEED_PAUSED: "這張單暫停中，請問生管",
    OPERATOR_LIST_TOO_LONG: "這台的作業員名單太長，請生管先整理名單",
    LEGACY_PARTIAL_WRITE: "舊 MES 已經改了一部分，請看機台電子紙或問生管核對",
    ORDER_CHANGED_DURING_APPLY: "套用時機台上的單剛好被換了，舊 MES 已經改了，請問生管核對",
    MANUAL_RELEASED: "主管已取消這筆；舊 MES 是否已改變不確定，請先看機台電子紙或問生管，再決定要不要重按",
    EXPIRED: "超過 10 分鐘工廠都沒有接手，這次沒有生效（舊 MES 沒動）。要的話請重新按一次。",
    // 套用端速查表（#785 runbook）：OUTCOME_UNKNOWN／INTERNAL_ERROR＝舊 MES 有沒有改「不確定」，不能說沒生效
    OUTCOME_UNKNOWN: "舊 MES 有沒有改不確定，請先看機台電子紙或問生管核對，再決定要不要重按",
    INTERNAL_ERROR: "工廠套用時出錯，舊 MES 有沒有改不確定，請先看機台電子紙或問生管核對，再決定要不要重按",
    ZERO_REPORTED: "這一道還沒有報工數量，不能完工關站；請先報工",
    LOCK_TIMEOUT: "這次沒有關成（系統忙），可以再按一次",
    STILL_RUNNING: "這筆仍在生產中，沒有關站；請先停工再試。",
    // 工廠端新代碼（旗標後）：這一道先前就關過了，這次送的關站沒有執行、什麼都沒寫。有 reject_message 時畫面直接用工廠那句。
    ALREADY_CLOSED: "這一道先前已經關站完成，不用再關。請重新整理畫面。",
    // 管理員路徑：伺服器在建指令前就拒絕（舊 MES 沒動）。正常是 submit 錯誤；萬一出現在 reject_code 也給同樣白話。
    ADMIN_LEGACY_ID_MISSING: "管理員帳號還沒對應舊 MES 工號，請找 Claude 設定",
    ADMIN_SUBMIT_DISABLED: "管理員開工／停工尚未開放",
  });
  // 這些代碼不是一般的「沒有開工／停工」：LEGACY_APPLIED_LATE／LEGACY_PARTIAL_WRITE／ORDER_CHANGED_DURING_APPLY
  // 舊 MES 其實已經改了；MANUAL_RELEASED 不確定。標題不能寫「沒有開工／停工」。
  const REJECT_TITLE = Object.freeze({
    STALE_COMMAND: "已作廢",
    MANUAL_RELEASED: "主管已取消",
    LEGACY_APPLIED_LATE: "舊 MES 已改（回報太晚）",
    LEGACY_PARTIAL_WRITE: "舊 MES 已改一部分",
    ORDER_CHANGED_DURING_APPLY: "舊 MES 已改（單剛好被換）",
    OUTCOME_UNKNOWN: "結果不確定",
    INTERNAL_ERROR: "結果不確定",
    ALREADY_CLOSED: "先前已關站",
  });
  // 舊 MES 已經被改過（全部或部分）的代碼
  const LEGACY_CHANGED_CODES = Object.freeze(["LEGACY_APPLIED_LATE", "LEGACY_PARTIAL_WRITE", "ORDER_CHANGED_DURING_APPLY"]);
  // 舊 MES 確定「沒動」的代碼（套用端 StationCommandRejectCodes 扣掉上面 3 個已改＋OUTCOME_UNKNOWN／INTERNAL_ERROR 不確定）。
  // 只有這些代碼可以用「沒有開工／停工」這種肯定標題；清單外的（含套用端以後新加、App 還沒跟上的）一律保守寫「請核對」。
  const LEGACY_UNTOUCHED_CODES = Object.freeze([
    "COMMAND_INVALID", "STALE_COMMAND", "STATION_NOT_ENABLED", "STATION_NOT_FOUND", "STATION_TYPE_MISMATCH", "STATION_NOT_SET",
    "ORDER_MISMATCH", "INDEX_SN_MISMATCH", "PART_NO_MISMATCH", "MII_NOT_FOUND", "MII_CLOSED", "OPERATOR_NOT_SET", "OPERATOR_UNKNOWN",
    "ALREADY_RUNNING", "ALREADY_STOPPED", "NOT_STARTED", "WORK_ORDER_NOT_FOUND", "APS_SIM_NOT_FOUND", "LABEL_DATA_INVALID",
    "RMS_UNAVAILABLE", "LEGACY_REJECTED", "WRITE_TARGET_DENIED", "LOCK_TIMEOUT", "STILL_RUNNING", "ZERO_REPORTED", "OPERATOR_LIST_TOO_LONG", "NEED_PAUSED",
    "ADMIN_LEGACY_ID_MISSING", "ADMIN_SUBMIT_DISABLED",
  ]);
  const UNTOUCHED_FALLBACK_TEXT = "舊 MES 沒有套用這次指令。";
  const UNKNOWN_CODE_TEXT = "沒有完成，舊 MES 狀態請核對";
  const UNKNOWN_CODE_TITLE = "結果待核對";

  const ENGINEERING_DETAIL_RE = /[A-Za-z_]+\.[A-Za-z_]+|\b[A-Z][A-Z0-9_]{3,}\b|Manufacture|OrderNO|Exception|SQLSTATE/;
  const NOTIFY_PLANNER_SUFFIX = "請通知生管。";
  function rejectText(code, message) {
    const key = text(code).toUpperCase();
    const base = REJECT_TEXT[key] || (LEGACY_UNTOUCHED_CODES.includes(key) ? UNTOUCHED_FALLBACK_TEXT : UNKNOWN_CODE_TEXT);
    const raw = text(message);
    // 工廠回的原文若是工程用字（Manufacture.OrderNO、全大寫代碼…）→ 不顯示原文，改白話＋請通知生管；代碼另放小字
    const engineering = ENGINEERING_DETAIL_RE.test(raw);
    const detail = engineering ? "" : raw;
    const plain = engineering && !base.includes("生管") ? `${base}${/[。！？]$/.test(base) ? "" : "。"}${NOTIFY_PLANNER_SUFFIX}` : base;
    return { text: plain, code: key, detail: detail && detail !== base ? detail : "" };
  }

  function legacySnapshot(row) {
    const raw = row && (row.legacy_snapshot ?? row.legacySnapshot);
    if (raw && typeof raw === "object" && !Array.isArray(raw)) return raw;
    if (typeof raw !== "string" || !raw.trim()) return {};
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
    } catch { return {}; }
  }

  function closeShortQty(row) {
    const snapshot = legacySnapshot(row);
    const raw = snapshot.ShortQty ?? snapshot.shortQty;
    const qty = Number(raw);
    return Number.isFinite(qty) && qty > 0 ? qty : 0;
  }

  function closePreviousStepOpenConfirmation(row, commandType) {
    const type = COMMAND_TYPES.includes(commandType) ? commandType : text(row && row.command_type);
    if (type !== "close" || text(row && row.reject_code).toUpperCase() !== "PREVIOUS_STEP_OPEN") return false;
    const preview = row && row.preview;
    const sources = [preview && typeof preview === "object" ? preview : {}, legacySnapshot(row)];
    return sources.some((source) => source?.guard?.hard === false);
  }

  function standardFinishNextStep(row) {
    const raw = legacySnapshot(row).next_step;
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    const kind = text(raw.case);
    if (!["same_class_here", "other_class", "outsource", "last_step"].includes(kind)) return null;
    const index = Number(raw.next_index_sn);
    return { case: kind, nextIndexSn: Number.isInteger(index) && index > 0 ? index : null,
      nextName: text(raw.next_name) || null, className: text(raw.class_name) || null,
      canClaimHere: raw.can_claim_here === true, poolItemId: text(raw.pool_item_id) || null,
      availableQty: raw.available_qty !== null && raw.available_qty !== "" && Number.isInteger(Number(raw.available_qty)) && Number(raw.available_qty) >= 0 ? Number(raw.available_qty) : null,
      planQty: raw.plan_qty !== null && raw.plan_qty !== "" && Number.isInteger(Number(raw.plan_qty)) && Number(raw.plan_qty) > 0 ? Number(raw.plan_qty) : null,
      totalSteps: raw.total_steps !== null && raw.total_steps !== "" && Number.isInteger(Number(raw.total_steps)) && Number(raw.total_steps) > 0 ? Number(raw.total_steps) : null };
  }

  function claimNextResult(row) {
    const raw = legacySnapshot(row).claim_next;
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    return { canStart: raw.can_start === true, claimed: raw.claimed === true,
      claimedMachineCode: text(raw.claimed_machine_code) || null, machineCode: text(raw.machine_code) || null,
      poolItemId: text(raw.pool_item_id) || null, orderNo: text(raw.order_no) || null,
      indexSn: Number.isInteger(Number(raw.index_sn)) && Number(raw.index_sn) > 0 ? Number(raw.index_sn) : null };
  }

  // ---------------------------------------------------------------- 狀態
  // 結果只看伺服器 status。ageMs＝伺服器時鐘上的年齡（可為 null）：超過 max_apply_age 只多一句提示，仍是等待中。
  // B 機（多工站）的停工＝暫停：狀態行文字（標題／說明）一併改，只動顯示，A 機與其他指令原樣
  function pauseText(value) {
    return typeof value === "string" ? value.replace(/停工/g, PAUSE_LABEL) : value;
  }
  function statusView(row, commandType, ageMs, machineCode) {
    const view = statusViewBase(row, commandType, ageMs);
    const type = COMMAND_TYPES.includes(commandType) ? commandType : text(row && row.command_type);
    if (type !== "stop" || !machineCode || !isMultiStation(machineCode)) return view;
    return { ...view, title: pauseText(view.title), text: pauseText(view.text) };
  }

  function statusViewBase(row, commandType, ageMs) {
    const type = COMMAND_TYPES.includes(commandType) ? commandType : text(row && row.command_type);
    const action = TYPE_LABEL[type] || "指令";
    const status = text(row && row.status).toLowerCase();
    if (status === "applied") {
      const shortQty = type === "close" ? closeShortQty(row) : 0;
      return { phase: "applied", terminal: true, tone: "ok", title: type === "stop" ? "已停工" : type === "start" ? "已開工" : type === "close" ? (shortQty > 0 ? `少 ${shortQty} 件，已關站並依實做數入庫` : "已關站") : type === "claim_next" ? "已接下一道" : "已套用", text: `舊 MES 已${action}。`, ...(type === "close" ? { shortQty, nextStep: standardFinishNextStep(row) } : {}), ...(type === "claim_next" ? { claimNext: claimNextResult(row) } : {}) };
    }
    if (status === "rejected") {
      const r = rejectText(row.reject_code, row.reject_message);
      if (closePreviousStepOpenConfirmation(row, type)) {
        const detail = text(row.reject_message);
        return { phase: "rejected", terminal: false, needsConfirmation: true, tone: "warn", title: "關站前請確認",
          text: detail || "上一道還在進行中。確定要先關這一道嗎？按確認後會關站，下一道照常進池。", code: r.code, detail: "" };
      }
      if (type === "close" && r.code === "ALREADY_CLOSED") {
        // 不是這次關站成功（phase 仍是 rejected、不給 nextStep／不鎖完工），也不是錯誤：平靜告知＋請重新整理。
        // 內文＝工廠那句原文（已含單號／道次／時間）；沒有才用固定句。factoryMessage 給畫面判斷要不要翻譯固定句。
        const snapshot = legacySnapshot(row);
        return { phase: "rejected", terminal: true, tone: "warn", title: REJECT_TITLE.ALREADY_CLOSED, text: r.detail || r.text, code: r.code, detail: "",
          alreadyClosed: true, factoryMessage: Boolean(r.detail), closedAt: text(snapshot.closed_at) || null };
      }
      const special = r.code === "ALREADY_CLOSED" ? null : REJECT_TITLE[r.code];
      const untouched = LEGACY_UNTOUCHED_CODES.includes(r.code);
      const title = special || (untouched ? `沒有${action}` : UNKNOWN_CODE_TITLE);
      // 開工被擋「這台沒掛單」：說清楚要生管在 Factory 設定後再按（其他指令照舊）
      const plain = type === "start" && r.code === "STATION_NOT_SET" ? START_REJECT_STATION_NOT_SET_TEXT
        : r.code === "ALREADY_CLOSED" ? UNKNOWN_CODE_TEXT : r.text;
      return { phase: "rejected", terminal: true, tone: special || !untouched ? "warn" : "bad", title, text: plain, code: r.code, detail: r.detail,
        ...(type === "claim_next" ? { claimNext: claimNextResult(row) } : {}) };
    }
    if (status === "expired") {
      const r = rejectText("EXPIRED", row.reject_message);
      return { phase: "expired", terminal: true, tone: "warn", title: "已過期", text: r.text, code: "EXPIRED", detail: r.detail };
    }
    const late = ageMs !== null && ageMs !== undefined && Number(ageMs) > MAX_APPLY_AGE_MS;
    // 合約 r3：伺服器時間超過 3 分鐘的指令不會再變成 applied（可能是 STALE_COMMAND，也可能是 LEGACY_APPLIED_LATE）
    // → 只加提示，照樣等伺服器結果。claimed 時工廠可能已經動了舊 MES，所以不說「不會生效」。
    if (status === "claimed") {
      return { phase: "pending", terminal: false, tone: "wait", title: "工廠處理中…", text: late ? "工廠正在處理，結果還沒回來；請等最終結果或問生管" : "工廠已收到，正在核對舊 MES。請稍等，不要重按。", late };
    }
    return { phase: "pending", terminal: false, tone: "wait", title: "等待工廠套用…", text: late ? "工廠還沒處理，這筆應該不會生效；請等最終結果或問生管" : "已送出，等工廠接手。請稍等，不要重按。", late };
  }

  // 輪詢間隔：送出後前 15 秒每 1 秒、15–30 秒每 2 秒，之後每 5 秒，解鎖後每 15 秒
  function pollDelay(elapsedMs) {
    const e = Number(elapsedMs);
    if (e < 15000) return 1000;
    if (e < 30000) return 2000;
    return e > CLIENT_UNLOCK_MS ? 15000 : 5000;
  }

  // 本機經過時間（同一個時鐘）超過 CLIENT_UNLOCK_MS → 按鈕解鎖（輪詢不停）
  function lockReleased(startedAtMs, nowMs) {
    return Number(nowMs) - Number(startedAtMs) > CLIENT_UNLOCK_MS;
  }

  // 提示用的年齡：有伺服器時鐘差就用伺服器時間；沒有（例：重送後才確認）就用按下後的本機經過時間（只會偏大一點）
  function ageForHint(record, requestedAt, nowMs) {
    const age = serverAgeMs(requestedAt, record && record.serverOffset, nowMs);
    if (age !== null) return age;
    return record && Number.isFinite(Number(record.startedAt)) ? Number(nowMs) - Number(record.startedAt) : null;
  }

  // ---------------------------------------------------------------- 等待中鎖（重新整理後也記得）
  // unconfirmed＝送出時網路斷、不知道伺服器有沒有收到；這時卡片可以立刻用同一個 uuid 重送。
  function pendingRecord(rec = {}) {
    const out = {
      commandUuid: rec.commandUuid,
      commandType: rec.commandType,
      machineCode: normCode(rec.machineCode),
      orderNo: text(rec.orderNo),
      step: Number(rec.step) || null,
      partNo: text(rec.partNo) || null,
      partName: text(rec.partName),
      operationName: text(rec.operationName),
      manufactureIiId: text(rec.manufactureIiId) || null,
      expectedSimulationId: text(rec.expectedSimulationId) || null,
      shortCompletion: rec.shortCompletion && typeof rec.shortCompletion === "object" ? rec.shortCompletion : null,
      finishCloseReportCommandUuid: text(rec.finishCloseReportCommandUuid) || null,
      // 送出關站時開著的完工畫面代號（app.js 用來判斷結果回來時要不要自動關畫面）；沒有＝不自動關
      finishCloseSheetToken: text(rec.finishCloseSheetToken) || null,
      poolItemId: text(rec.poolItemId) || null,
      standardFinishClaim: rec.standardFinishClaim === true,
      standardFinishComboIntent: text(rec.standardFinishComboIntent) || null,
      standardFinishClaimSheetToken: text(rec.standardFinishClaimSheetToken) || null,
      startedAt: Number(rec.startedAt) || Date.now(),
      unconfirmed: rec.unconfirmed === true,
      lastStatus: ["pending", "claimed"].includes(String(rec.lastStatus || "")) ? String(rec.lastStatus) : null,
      serverOffset: Number.isFinite(Number(rec.serverOffset)) && rec.serverOffset !== null ? Number(rec.serverOffset) : null,
      // 開工送出時網路斷：作業員填的今日開工數量跟著這筆指令存（owner 2026-10-08「先修」）；指令確定被接受才寫
      dailyStart: pendingDailyStart(rec.dailyStart),
      // 開工補報必須等指令 applied；重新整理前先跟著同一筆 command 保存。
      startBackfill: pendingDailyStart(rec.startBackfill),
    };
    return out;
  }

  // 等開工指令確認時暫存的今日開工：數量（0 以上整數）＋要報的那道工序。壞資料 → null（丟掉，不亂寫）
  const LOOSE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  function pendingDailyStart(d) {
    if (!d || typeof d !== "object") return null;
    const qty = Number(d.qty);
    if (d.qty === null || d.qty === "" || !Number.isInteger(qty) || qty < 0) return null;
    if (!LOOSE_UUID.test(text(d.processId)) || !LOOSE_UUID.test(text(d.workOrderId))) return null;
    const reportUuid = LOOSE_UUID.test(text(d.reportUuid)) ? text(d.reportUuid).toLowerCase() : null;
    return { qty, processId: text(d.processId), workOrderId: text(d.workOrderId), ...(text(d.orderNo) ? { orderNo: text(d.orderNo) } : {}), tenantId: text(d.tenantId) || null, processStatus: text(d.processStatus) || null, reportUuid };
  }

  // 台灣日期 YYYY-MM-DD（今日開工的「哪一天」）
  function taiwanDay(ms) {
    const t = Number.isFinite(Number(ms)) ? Number(ms) : Date.now();
    return new Date(t + 8 * 3600 * 1000).toISOString().slice(0, 10);
  }

  // 128-bit 雜湊（cyrb128；同步、不需要 crypto.subtle，舊 WebView 也能算）
  function hash128(str) {
    let h1 = 1779033703, h2 = 3144134277, h3 = 1013904242, h4 = 2773480762;
    for (let i = 0; i < str.length; i++) {
      const k = str.charCodeAt(i);
      h1 = h2 ^ Math.imul(h1 ^ k, 597399067);
      h2 = h3 ^ Math.imul(h2 ^ k, 2869860233);
      h3 = h4 ^ Math.imul(h3 ^ k, 951274213);
      h4 = h1 ^ Math.imul(h4 ^ k, 2716044179);
    }
    h1 = Math.imul(h3 ^ (h1 >>> 18), 597399067);
    h2 = Math.imul(h4 ^ (h2 >>> 22), 2869860233);
    h3 = Math.imul(h1 ^ (h3 >>> 17), 951274213);
    h4 = Math.imul(h2 ^ (h4 >>> 19), 2716044179);
    h1 ^= (h2 ^ h3 ^ h4); h2 ^= h1; h3 ^= h1; h4 ^= h1;
    return [h1 >>> 0, h2 >>> 0, h3 >>> 0, h4 >>> 0];
  }

  // 開工確認卡寫的今日開工用的 report_uuid：由（租戶、機台、工序、台灣日期、開工指令 uuid）算出來，永遠同一個。
  // 重送、輪詢補寫、重新整理後補寫都用它 → 伺服器 UNIQUE(tenant_id, report_uuid)＋field_report_upsert 冪等，最多一列。
  // 格式＝UUID 第 8 版（自訂）＋RFC 4122 variant。
  function dailyStartReportUuid({ tenantId, machineCode, processId, commandUuid, day } = {}) {
    const key = ["dailyStart", text(tenantId), normCode(machineCode), text(processId).toLowerCase(), text(day), text(commandUuid).toLowerCase()].join("|");
    const hex = hash128(key).map((n) => n.toString(16).padStart(8, "0")).join("").split("");
    hex[12] = "8";
    hex[16] = ((parseInt(hex[16], 16) & 0x3) | 0x8).toString(16);
    const h = hex.join("");
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20, 32)}`;
  }

  function startBackfillReportUuid({ tenantId, machineCode, processId, commandUuid, phase = "report" } = {}) {
    const key = ["startBackfill", text(phase), text(tenantId), normCode(machineCode), text(processId).toLowerCase(), text(commandUuid).toLowerCase()].join("|");
    const hex = hash128(key).map((n) => n.toString(16).padStart(8, "0")).join("").split("");
    hex[12] = "8";
    hex[16] = ((parseInt(hex[16], 16) & 0x3) | 0x8).toString(16);
    const h = hex.join("");
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20, 32)}`;
  }

  function startBackfillDelta(machineQty, reportedQty) {
    const machine = Number(machineQty);
    const reported = Math.max(0, Number(reportedQty) || 0);
    return Number.isInteger(machine) && machine >= 0 ? Math.max(0, machine - reported) : 0;
  }

  function startBackfillPayload(payload, commandUuid) {
    return { ...(payload || {}), start_backfill: true, start_command_uuid: text(commandUuid).toLowerCase() };
  }

  // 等確認的指令第一次查到伺服器上的列時，暫存的今日開工要不要寫：
  // 還在等／工廠處理中／已套用＝指令被接受 → 寫；被拒、過期（沒人接手）→ 丟掉（owner 2026-10-08）
  function delayedDailyStartAction(status) {
    const s = String(status || "").toLowerCase();
    if (["pending", "claimed", "applied"].includes(s)) return "write";
    if (["rejected", "expired"].includes(s)) return "discard";
    return "wait";
  }

  function restorePending(raw, nowMs) {
    let obj = raw;
    if (typeof raw === "string") { try { obj = JSON.parse(raw); } catch { return {}; } }
    if (!obj || typeof obj !== "object") return {};
    const out = {};
    Object.keys(obj).forEach((code) => {
      const rec = obj[code];
      if (!rec || !isUuid(rec.commandUuid) || !COMMAND_TYPES.includes(rec.commandType)) return;
      if (Number(nowMs) - Number(rec.startedAt) > PENDING_KEEP_MS) return;
      out[normCode(code)] = pendingRecord(rec);
    });
    return out;
  }

  // 送出時網路斷或逾時 → 至少 30 秒、而且連續 3 次都查不到這筆 → 解鎖（文案只說「目前查不到」，不宣稱伺服器沒收到）
  const UNCONFIRMED_MIN_MS = 30 * 1000;
  function unconfirmedNotSent(record, nowMs) {
    return Boolean(record && record.unconfirmed && (record.emptyPolls || 0) >= 3 && Number(nowMs) - Number(record.startedAt) >= UNCONFIRMED_MIN_MS);
  }

  // 本機 11 分鐘解鎖後卡片的說明：最後看到的伺服器狀態是 pending 才能再按（伺服器下一次 submit 會把它轉 expired）；
  // 是 claimed → 工廠還在處理，按鈕繼續鎖住（再按也只會得到 MACHINE_COMMAND_IN_FLIGHT）。
  function releasedNote(lastStatus) {
    if (String(lastStatus || "").toLowerCase() === "claimed") return { unlock: false, text: "工廠還在處理上一筆，請等結果或問生管" };
    return { unlock: true, text: "可以再按；伺服器會先把太舊的這筆作廢" };
  }

  // ---------------------------------------------------------------- 開工時一起填「今日開工」數量（owner 2026-10-08）
  // 「按開工時，順便請他填計數器數字，一次做完」。只有作業員、只有「開工」、只有今天這道工序還沒有今日開工紀錄才問；
  // 管理員（不在機台旁）一律不問，也不替人建今日開工。今天的紀錄讀不到（todayStatus 不是 ok）→ 不問（跟現在一樣）。
  // 數量規則跟報工「今日開工」表單同一套：#machineQty 是 <input type=number min=0>（step 預設 1）、空白擋下並提示
  // 「請填寫目前機台已加工數量。」→ 必填、0 以上整數、沒有上限。照片照舊只在報工→今日開工（選填），這裡不出現。
  const DAILY_START_EMPTY_TEXT = "請填寫目前機台已加工數量。";
  const DAILY_START_INVALID_TEXT = "機台目前加工數量要填 0 或正整數。";
  const DAILY_START_FAILED_TEXT = "今日開工數量沒存到，請到報工→今日開工補填";
  const DAILY_START_FIELD_LABEL = "機台目前加工數量（填機台螢幕上的總數）";
  const DAILY_START_QUEUED_TEXT = "今日開工數量已排入待送，連線後會自動送出，請不要再補填";
  const DAILY_START_EXISTS_TEXT = "今天這道已經有今日開工紀錄，這次的數量沒有再記";
  // 送出結果不確定（例：伺服器回 201 但沒回那一列）：不叫他補填（可能已經寫進去），先查回來
  const DAILY_START_UNCONFIRMED_TEXT = "今日開工可能已送出，請稍等卡片底部更新；若 2 分鐘後仍顯示未開工再補填";
  const DAILY_START_ABSENT_TEXT = "查過了，伺服器沒有這筆今日開工。按「重送今日開工」會用同一筆送出，不會重複";
  // 報工→今日開工：伺服器今天已有 → 擋
  const DAILY_START_ALREADY_TEXT = "今天已有今日開工紀錄";
  // 寫之前重讀伺服器讀不到（L3：讀不到不能當沒有）
  const DAILY_START_RETRY_TEXT = "暫時查不到伺服器，今日開工數量先存在這台平板，會自動再試；請不要補填";
  const DAILY_START_UNREADABLE_TEXT = "暫時查不到伺服器今天的紀錄，請稍後再送";
  // 報工→今日開工：同一道今天已有排入待送的今日開工 → 擋第二筆
  function dailyStartBlockedText(qty) {
    return `今日開工已排入待送（數量 ${Number.isFinite(Number(qty)) ? Number(qty) : "—"}），不用再填`;
  }
  function dailyStartQtyCheck(raw) {
    const s = text(raw);
    if (s === "") return { ok: false, text: DAILY_START_EMPTY_TEXT };
    const n = Number(s);
    if (!Number.isFinite(n) || n < 0 || !Number.isInteger(n)) return { ok: false, text: DAILY_START_INVALID_TEXT };
    return { ok: true, value: n };
  }
  function startQtyGap(machineQty, reportedQty) {
    const machine = Number(machineQty);
    const reported = Math.max(0, Number(reportedQty) || 0);
    if (!Number.isInteger(machine) || machine < 0 || machine <= reported) return null;
    return { machine, reported, gap: machine - reported };
  }
  function timeMinutes(value) {
    const match = /^(\d{1,2}):(\d{2})$/.exec(text(value));
    if (!match) return null;
    const hour = Number(match[1]), minute = Number(match[2]);
    return hour < 24 && minute < 60 ? hour * 60 + minute : null;
  }
  function overtimePromptDue({ promptEnabled, noStartEnabled, shiftEndTime, now } = {}) {
    if (promptEnabled !== true || noStartEnabled === true) return false;
    const end = timeMinutes(shiftEndTime);
    const date = now instanceof Date ? now : new Date(now == null ? Date.now() : now);
    return end != null && !Number.isNaN(date.getTime()) && date.getHours() * 60 + date.getMinutes() > end;
  }
  function overtimeNote(answer, shiftEndTime, overtimeStartTime) {
    if (answer?.continued === true) return `[加班確認：${text(shiftEndTime)} 後繼續加工，加班起點 ${text(answer.startTime || overtimeStartTime)}]`;
    if (answer?.continued === false) return `[加班確認：${text(shiftEndTime)} 後沒有繼續加工]`;
    return "";
  }

  const OVERTIME_START_MINUTES = 17 * 60 + 30;
  const OVERTIME_END_TYPES = Object.freeze(["stop", "stop_report", "report", "close"]);
  function taiwanParts(value) {
    const date = value instanceof Date ? value : new Date(value);
    if (!Number.isFinite(date.getTime())) return null;
    const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Taipei", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      .formatToParts(date);
    const out = Object.fromEntries(parts.map((part) => [part.type, part.value]));
    return { day: `${out.year}-${out.month}-${out.day}`, minutes: Number(out.hour) * 60 + Number(out.minute), hm: `${out.hour}:${out.minute}` };
  }
  function overtimeAppliedAt(row) {
    if (String(row?.status || "").toLowerCase() !== "applied") return null;
    // applied_at is the cloud ledger's confirmation time. Never fall back to requested_at/client click time.
    const value = row?.applied_at;
    return taiwanParts(value) ? String(value) : null;
  }
  function overtimeStartSegments(rows, now = new Date()) {
    const today = taiwanParts(now)?.day;
    if (!today || !Array.isArray(rows)) return new Map();
    const applied = rows.map((row) => ({ row, at: overtimeAppliedAt(row), tw: taiwanParts(overtimeAppliedAt(row)) }))
      .filter((entry) => entry.at && entry.tw?.day === today)
      .sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
    const active = new Map();
    applied.forEach(({ row, at, tw }) => {
      const machine = normCode(row.machine_code);
      const type = String(row.command_type || "").toLowerCase();
      if (!machine) return;
      if (type === "start" && tw.minutes > OVERTIME_START_MINUTES) {
        active.set(machine, { machineCode: machine, orderNo: text(row.expected_order_no), step: Number(row.expected_index_sn) || null, appliedAt: at, startHm: tw.hm });
      } else if (OVERTIME_END_TYPES.includes(type)) {
        active.delete(machine);
      }
    });
    return active;
  }
  // rows＝卡片底部同一份「今天（台灣）的 dailyStart／noon／finish」列（production_reports）
  function dailyStartRecordedToday(rows, processId) {
    const pid = text(processId);
    if (!pid || !Array.isArray(rows)) return false;
    return rows.some((r) => r && r.report_type === "dailyStart" && text(r.process_id) === pid);
  }
  function startAppliedToday(rows, { machineCode, orderNo, step, now = new Date() } = {}) {
    const machine = normCode(machineCode);
    const order = text(orderNo);
    const today = taiwanParts(now)?.day;
    if (!machine || !order || !today || !Array.isArray(rows)) return false;
    return rows.some((row) => {
      const appliedAt = overtimeAppliedAt(row);
      if (!appliedAt || taiwanParts(appliedAt)?.day !== today) return false;
      return String(row?.command_type || "").toLowerCase() === "start"
        && normCode(row?.machine_code) === machine
        && text(row?.expected_order_no) === order
        && (step == null || Number(row?.expected_index_sn) === Number(step));
    });
  }
  function startedToday({ commandRows, reportRows, machineCode, orderNo, step, processId, now } = {}) {
    return startAppliedToday(commandRows, { machineCode, orderNo, step, now })
      || dailyStartRecordedToday(reportRows, processId);
  }
  // B03–B07 卡片底部：這台機台今天（台灣日期）第一次開工；以機台為單位，不看是哪一張單
  function firstStartToday(rows, { machineCode, now = new Date() } = {}) {
    const machine = normCode(machineCode), today = taiwanParts(now)?.day;
    if (!machine || !today || !Array.isArray(rows)) return null;
    return rows.reduce((first, row) => {
      if (String(row?.command_type || "").toLowerCase() !== "start" || normCode(row?.machine_code) !== machine) return first;
      const appliedAt = overtimeAppliedAt(row), tw = taiwanParts(appliedAt);
      if (!appliedAt || tw?.day !== today) return first;
      const at = Date.parse(appliedAt);
      return !first || at < first.at ? { at, hm: tw.hm, operatorId: text(row.operator_app_user_id) } : first;
    }, null);
  }
  function startAppliedInWindow(rows, { machineCode, orderNo, step, now = new Date(), afterMinutes = null } = {}) {
    const machine = normCode(machineCode), order = text(orderNo), today = taiwanParts(now)?.day;
    if (!machine || !order || !today || !Array.isArray(rows)) return false;
    return rows.some((row) => {
      const appliedAt = overtimeAppliedAt(row), tw = taiwanParts(appliedAt);
      return Boolean(appliedAt && tw?.day === today && (afterMinutes == null || tw.minutes > afterMinutes)
        && String(row?.command_type || "").toLowerCase() === "start"
        && normCode(row?.machine_code) === machine && text(row?.expected_order_no) === order
        && (step == null || Number(row?.expected_index_sn) === Number(step)));
    });
  }
  const INSTANT_START_TIMEOUT_MS = 3 * 60 * 1000;
  function latestAppliedAction(rows, { machineCode, orderNo, step, now = new Date(), afterMinutes = null } = {}) {
    const machine = normCode(machineCode), order = text(orderNo), today = taiwanParts(now)?.day;
    if (!machine || !order || !today || !Array.isArray(rows)) return null;
    return rows.reduce((latest, row) => {
      const type = String(row?.command_type || "").toLowerCase();
      const appliedAt = overtimeAppliedAt(row), tw = taiwanParts(appliedAt);
      if (!["start", "stop", "stop_report"].includes(type) || !appliedAt || tw?.day !== today
        || (afterMinutes != null && tw.minutes <= afterMinutes) || normCode(row?.machine_code) !== machine
        || text(row?.expected_order_no) !== order || (step != null && Number(row?.expected_index_sn) !== Number(step))) return latest;
      const at = Date.parse(appliedAt);
      return !latest || at > latest.at ? { type, at } : latest;
    }, null);
  }
  function startButtonState({ instantEnabled, overtimeEnabled, overtimeStartTime = "17:30", commandRows, pendingStart,
    machineCode, orderNo, step, now = new Date() } = {}) {
    if (instantEnabled !== true && overtimeEnabled !== true) return { visible: true, overtime: false, reason: "legacy" };
    const tw = taiwanParts(now), threshold = timeMinutes(overtimeStartTime);
    const samePending = pendingStart && normCode(pendingStart.machineCode) === normCode(machineCode)
      && text(pendingStart.orderNo) === text(orderNo) && Number(pendingStart.step) === Number(step)
      && taiwanParts(pendingStart.startedAt)?.day === tw?.day;
    const pendingStarted = Number.isFinite(Number(pendingStart?.startedAt)) ? Number(pendingStart.startedAt) : Date.parse(pendingStart?.startedAt);
    const pendingAge = Number(now) - pendingStarted;
    if (instantEnabled === true && samePending && Number.isFinite(pendingAge) && pendingAge < INSTANT_START_TIMEOUT_MS) return { visible: false, overtime: false, reason: "pending" };
    const overtime = overtimeEnabled === true && threshold != null && tw && tw.minutes > threshold;
    const latest = latestAppliedAction(commandRows, { machineCode, orderNo, step, now, afterMinutes: overtime ? threshold : null });
    const stopped = latest && ["stop", "stop_report"].includes(latest.type);
    if (overtime) {
      const done = latest?.type === "start";
      return { visible: !done, overtime: true, reason: stopped ? "stopped" : done ? "overtime_applied" : (samePending ? "pending_timeout" : "overtime_due") };
    }
    if (instantEnabled !== true) return { visible: true, overtime: false, reason: "legacy" };
    const done = latest?.type === "start";
    return { visible: !done, overtime: false, reason: stopped ? "stopped" : done ? "daily_applied" : (samePending ? "pending_timeout" : "daily_due") };
  }
  // ---------------------------------------------------------------- 開工被擋下的卡片提示
  // 2026-11-13 A03 現場：開工被工廠退回（STATION_NOT_SET），卡片只剩「開工」鈕、作業員重新整理 3–4 次都不知道為什麼。
  // 退回的那一筆記成一筆小紀錄（機台＋工單＋道次＋代碼），卡片照這筆顯示，直到：同一台同一道之後有 applied 的開工／停工、
  // 換了單或道次、隔天。這裡只做判斷；存取由 app.js 處理。
  const START_REJECT_SPECIFIC = Object.freeze({ STATION_NOT_SET: "start_reject_station_not_set" });
  const START_REJECT_STATION_NOT_SET_TEXT = "這台還沒掛上工單，請找生管在 Factory 設定後再按開工。";
  function startRejectRecord({ machineCode, orderNo, step, view, rejectMessage, at } = {}) {
    const machine = normCode(machineCode), order = text(orderNo), when = Number(at);
    if (!machine || !order || !Number.isFinite(when) || !view || !["rejected", "expired"].includes(view.phase) || view.needsConfirmation) return null;
    return { machineCode: machine, orderNo: order, step: Number.isInteger(Number(step)) ? Number(step) : null,
      code: text(view.code).toUpperCase(), title: text(view.title), text: text(view.text),
      detail: text(rejectMessage) && text(rejectMessage) !== text(view.text) && !ENGINEERING_DETAIL_RE.test(text(rejectMessage)) ? text(rejectMessage) : "", at: when };
  }
  // 回傳 { key, params, detail } 或 null（不顯示）。key＝i18n 鍵；STATION_NOT_SET 有專用白話，其他用伺服器原因
  function startRejectNotice(record, { machineCode, orderNo, step, commandRows, now = new Date() } = {}) {
    if (!record || typeof record !== "object") return null;
    if (normCode(record.machineCode) !== normCode(machineCode) || text(record.orderNo) !== text(orderNo)) return null;
    if (record.step != null && step != null && Number(record.step) !== Number(step)) return null;
    const at = Number(record.at);
    if (!Number.isFinite(at) || taiwanParts(new Date(at))?.day !== taiwanParts(now)?.day) return null;
    const later = latestAppliedAction(commandRows, { machineCode, orderNo, step, now });
    if (later && later.at >= at) return null;
    const code = text(record.code).toUpperCase();
    if (START_REJECT_SPECIFIC[code]) return { key: START_REJECT_SPECIFIC[code], params: {}, code, detail: text(record.detail) };
    return { key: "start_reject_generic", params: { title: text(record.title) || "沒有開工", reason: text(record.text) || text(record.detail) || UNKNOWN_CODE_TEXT },
      code, detail: text(record.detail) };
  }
  function askDailyStart({ commandType, role, isBridge, todayStatus, rows, processId } = {}) {
    if (commandType !== "start") return false;
    if (normRole(role) !== "operator" || isBridge === true) return false;
    if (todayStatus !== "ok" || !text(processId)) return false;
    return !dailyStartRecordedToday(rows, processId);
  }

  return {
    COMMAND_TYPES, TYPE_LABEL, TERMINAL, MAX_APPLY_AGE_MS, CLAIM_LEASE_MS, PENDING_EXPIRE_MS, CLIENT_UNLOCK_MS, PENDING_KEEP_MS, INSTANT_START_TIMEOUT_MS,
    SUBMIT_TIMEOUT_MS, SUBMIT_RPC, REPLACE_STOPPED_RPC, MISSING_PART_NO, REJECT_TEXT, REJECT_TITLE, LEGACY_CHANGED_CODES, LEGACY_UNTOUCHED_CODES, SUBMIT_ERROR_TEXT,
    SUBMIT_ROLES, parseFlag, flagIsOn, enabledForMachine, taiwanParts, finishCloseDecision, closeSubmissionKey, closeSubmissionBlocked, appliedCloseIsCurrent, latestCloseByOrder, latestStartByOrder, closeCardState, dailyStartReportVisible, reportTypeForMachine,
    isMultiStation, PAUSE_LABEL, roleAllowed, isAdminActor, actorLines, isUuid, eligibility, newUuid,
    formatTime, formatHm, serverOffset, serverAgeMs,
    legacyRowFor, freshCheck, legacyStateLines, confirmModel, submitPayload,
    isMissingResourceError, isNetworkError, errorCodeOf, submitErrorText, rejectText, legacySnapshot, closeShortQty, standardFinishNextStep, claimNextResult,
    statusView, pauseAware, closePreviousStepOpenConfirmation, pollDelay, lockReleased, ageForHint, pendingRecord, restorePending, unconfirmedNotSent, releasedNote, UNCONFIRMED_MIN_MS,
    DAILY_START_EMPTY_TEXT, DAILY_START_INVALID_TEXT, DAILY_START_FAILED_TEXT, DAILY_START_FIELD_LABEL,
    dailyStartQtyCheck, startQtyGap, startBackfillDelta, startBackfillPayload, startBackfillReportUuid, timeMinutes, overtimePromptDue, overtimeNote, overtimeAppliedAt, overtimeStartSegments, OVERTIME_START_MINUTES, OVERTIME_END_TYPES, dailyStartRecordedToday, askDailyStart, pendingDailyStart, delayedDailyStartAction,
    DAILY_START_QUEUED_TEXT, DAILY_START_EXISTS_TEXT, dailyStartBlockedText, startAppliedToday, firstStartToday, startAppliedInWindow, startButtonState, startedToday,
    DAILY_START_UNCONFIRMED_TEXT, DAILY_START_ABSENT_TEXT, DAILY_START_ALREADY_TEXT, DAILY_START_RETRY_TEXT, DAILY_START_UNREADABLE_TEXT, taiwanDay, dailyStartReportUuid,
    START_REJECT_STATION_NOT_SET_TEXT, startRejectRecord, startRejectNotice,
  };
});
