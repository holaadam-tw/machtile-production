import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile, mkdir } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const root = path.dirname(fileURLToPath(import.meta.url));
const shots = process.env.MACHTILE_SCREENSHOT_DIR || path.join(root, ".e2e-out", "zero-finish-preview");
await mkdir(shots, { recursive: true });
const finishDialogShots = path.join(shots, "finish-dialog");
await mkdir(finishDialogShots, { recursive: true });
const moduleSpec = process.env.MACHTILE_PLAYWRIGHT_MODULE ? pathToFileURL(process.env.MACHTILE_PLAYWRIGHT_MODULE).href : "playwright";
const imported = await import(moduleSpec);
const { chromium } = imported.default || imported;
const mime = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8" };
const server = createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  const file = path.resolve(root, `.${decodeURIComponent(url.pathname === "/" ? "/index.html" : url.pathname)}`);
  if (!file.startsWith(root + path.sep)) { res.writeHead(403); res.end(); return; }
  try { const body = await readFile(file); res.writeHead(200, { "Content-Type": mime[path.extname(file)] || "application/octet-stream" }); res.end(body); }
  catch { res.writeHead(404); res.end(); }
});
await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
const base = `http://127.0.0.1:${server.address().port}/`;
const fake = "https://single-report.test";
const id = n => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const tenantId = id(1), workOrderId = id(101), processId = id(301);
const previewResult = {
  command_uuid: id(701), status: "previewed", allowed: true, guard_code: null, hard: false, message: "可送出",
  available: 80, supply: 100, done_c: 20, prev_index_sn: 1, prev_kind: "INHOUSE", predicted_ac03_qty: 38,
  previous_station_code: "A01", previous_step_name: "車床", previous_reported_good: 100,
  order_qty: 1000, order_start: "2026-10-01", shown_at: "2026-10-13T04:00:00.000Z",
  legacy_snapshot: { report: { guard: { code: "", hard: false, message: "可送出", Details: {
    available: 80, supply: 100, done_c: 20, prev_index_sn: 1, prev_kind: "INHOUSE", predicted_ac03_qty: 38,
    order_start: "2026-10-01", effective_need: 1000,
  } } } },
};
const calls = { commands: [], reports: [], closeCommands: [], prevStepNotify: [], prevStepResolve: [] };
// 「上一道擋住」旗標（預設空字串＝config 不帶＝全關）；prevStepBoardRows＝看板 RPC 回的列
let prevStepFlags = "";
// close-short guard flags (empty = off)
let closeShortGuardFlags = "";
let prevStepBoardRows = [];
const requestUrls = [];
let currentMachine = "A04";
let guardFails = false;
let guardEnabled = true;
let finishButtonEnabled = true;
let pickStartEnabled = false;
let assignedPausedA04 = false;
const assignedQueries = [];
let finalSubmitFails = false;
let finalSubmitDelayMs = 0;
let reconciledCommand = null;
let closeCommand = null;
let reportedOutput = 920;
let reportedFail = 0; let noStartCounter = false;
let reportProgressDelayMs = 0;
let reportProgressFails = false;
let freshReadEnabled = false;
let outsourceReceiptEnabled = false;
let outsourceReceiptRequired = false;
// Real Factory keeps asking until the receipt is carried; the one-shot flag above answers only once.
let outsourceReceiptSticky = false;
// Receipt preview accepted but no terminal answer yet (tablet/Factory timeout); retry must reuse its uuid.
let receiptPreviewNoAnswer = false;
let finalBaselineOnce = false;
let outsourceReceiptContract = "material_confirm";
let receiptFingerprint = "a".repeat(64);
let finalStaleOnce = false;
let finalRequiredOnce = false;
let starterUserId = null;
let previewBlockedCode = "";
let previewBlockedNoNumber = false;
let previewSoftCode = "";
let missingDoc4AckEnabled = false;
let previewFirstStepOverrun = false;
const browser = await chromium.launch(process.env.MACHTILE_CHROMIUM_EXECUTABLE
  ? { executablePath: process.env.MACHTILE_CHROMIUM_EXECUTABLE }
  : {});
const context = await browser.newContext({ viewport: { width: 800, height: 1100 }, serviceWorkers: "block" });
await context.route("**/*", async route => {
  const req = route.request(); const url = new URL(req.url());
  if (url.origin === fake) {
    requestUrls.push(url.href);
    const json = body => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
    if (url.pathname.endsWith("/rpc/machtile_get_station_report_guard_config")) return guardFails ? route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ message: "guard 讀取失敗" }) }) : json({ factory_synced: true, machine_code: "A04", report_enabled: guardEnabled, report_enabled_machines: { A04: guardEnabled }, fail_reason_codes: ["尺寸不良", "外觀", "刀具崩", "試刀", "材料不良", "其他"] });
    if (url.pathname.endsWith("/v_work_order_cards")) return json([{ id: workOrderId, tenant_id: tenantId, work_order_no: "XX01202604140011", part_no: "GQ7Q", part_name: "試點件", quantity: 1000, due_date: "2026-10-20", priority: "normal", work_order_status: "in_progress", current_process_id: processId, current_process_name: "車床", current_process_status: "running", machine_name: currentMachine, qty_completed: 920, qty_defect: 0, progress_percent: 92, last_report_at: "2026-10-13T03:00:00Z", current_process_off_station: false }]);
    if (url.pathname.endsWith("/v_machine_management_cards")) return json([{ id: id(201), machine_code: currentMachine, machine_name: currentMachine, machine_type: "車床", status: "running", display_order: 1 }]);
    if (url.pathname.endsWith("/work_order_processes") && url.searchParams.get("select")?.includes("legacy_index_sn")) return json([{ id: processId, legacy_index_sn: 2, manufacture_ii_id: "MII-42", simulation_id: "Y011BG35APT0", work_orders: { part_no: "GQ7Q" } }]);
    if (freshReadEnabled && url.pathname.endsWith("/work_order_processes") && url.searchParams.get("select")?.includes("qty_completed") && !url.searchParams.get("select")?.includes("machines!")) return json([{ id: processId, qty_completed: 920, qty_defect: 0 }]);
    if (url.pathname.endsWith("/app_users")) return json([{ id: id(901), name: "試點員", legacy_user_id: "TEST-001" }, { id: id(902), name: "陳柏叡", legacy_user_id: "TEST-002" }]);
    // 單台報工簡化：報工人預設＝今天開工（dailyStart）的人，同批次頁規則。
    if (url.pathname.endsWith("/production_reports") && req.method() === "GET" && url.searchParams.get("select")?.includes("operator_ids") && url.searchParams.get("report_type") === "eq.dailyStart") {
      return json(starterUserId ? [{ process_id: processId, report_type: "dailyStart", created_at: "2026-10-31T00:05:00Z", user_id: starterUserId, operator_ids: [starterUserId] }] : []);
    }
    if (url.pathname.endsWith("/rpc/batch_report_progress")) {
      if (reportProgressDelayMs) await new Promise(resolve => setTimeout(resolve, reportProgressDelayMs));
      if (reportProgressFails) return route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ message: "progress unavailable" }) });
      return json([{ process_id: processId, legacy_output: reportedOutput, legacy_fail: reportedFail, pending_output: 0, pending_fail: 0, pending_count: 0, last_report_at: "2026-10-13T03:00:00Z", actual_start_at: "2026-10-13T00:00:00Z" }]);
    }
    if (url.pathname.endsWith("/production_reports") && req.method() === "GET" && url.searchParams.get("select") === "report_type,report_payload,created_at") return json(noStartCounter ? [] : [{ report_type: "noon", created_at: "2026-10-13T03:00:00Z", report_payload: { machine_qty: 920 } }]);
    if (url.pathname.endsWith("/rpc/machtile_submit_station_report")) {
      const body = req.postDataJSON(); calls.commands.push(body);
      // REAL Factory preview shape for a receipt failure (wt-deploy40 SoftNet/SoftNetWebII/Services/StationCommands):
      // StationReportPreview.cs Preview() :61-79 returns Status=previewed (never rejected) with
      // SerializePreviewResult :126-178 → allowed:false, hard:true, guard_code, receipt fields at top level;
      // StationCommandSources.cs :155-176 writes it back with p_reject_code=null, p_legacy_snapshot=null.
      if (reconciledCommand?.status === "pending" && reconciledCommand.command_uuid === body.p_command_uuid) reconciledCommand = null; // same uuid retried: now answered
      if (body.p_preview && receiptPreviewNoAnswer && body.p_previous_outsource_receipt_qty != null) {
        receiptPreviewNoAnswer = false;
        reconciledCommand = { command_uuid: body.p_command_uuid, command_type: "report_preview", status: "pending" };
        return json(reconciledCommand);
      }
      if (body.p_preview && (outsourceReceiptRequired || outsourceReceiptSticky) && body.p_previous_outsource_receipt_qty == null) {
        outsourceReceiptRequired = false;
        const guardCode = "PREV_OUTSOURCE_RECEIPT_REQUIRED";
        return json({ command_uuid: body.p_command_uuid, command_type: "report_preview", status: "previewed",
          reject_code: null, reject_message: null, legacy_snapshot: null,
          preview_result: { status: "previewed", allowed: false, guard_code: guardCode, hard: true,
            message: "請確認『素材外包』（路線甲廠）原料委外已收貨。",
            legacy_snapshot: { report: { guard: { code: guardCode, hard: true, message: "請確認『素材外包』（路線甲廠）原料委外已收貨。", Details: {} } } },
            command_uuid: body.p_command_uuid, available: 0, supply: 0, done_c: 0, prev_index_sn: 1, prev_kind: "OUTSOURCE", predicted_ac03_qty: 0,
            previous_outsource_step_name: "素材外包", previous_outsource_doc4_numbers: ["D4-20261031-01"], outsource_unconfirmed_qty: 12,
            expected_doc4_fingerprint: receiptFingerprint, receipt_mode: outsourceReceiptContract, receipt_required_qty: 12,
            receipt_steps: [{ index_sn: 1, process_name: "素材外包", vendor_name: "路線甲廠", unconfirmed_qty: 12 }],
            order_qty: 1000, order_start: "2026-10-01", shown_at: "2026-10-31T01:00:00.000Z" } });
      }
      // REAL Factory final reject shapes: StationReportApplier.cs :90-92 (Validate → WithSnapshot :276-301 merges
      // failure_detail from StationReportOutsourceReceipt.cs :56-67) and :119-121 (in-transaction STALE, no detail);
      // StationCommandSources.cs :159-161 stores legacy_snapshot={report, guard}, :163-176 preview_result=null.
      if (!body.p_preview && finalBaselineOnce) {
        finalBaselineOnce = false;
        return json({ command_uuid: body.p_command_uuid, command_type: "report", status: "rejected", reject_code: "REPORTED_BASELINE_CHANGED", reject_message: null, legacy_snapshot: null, preview_result: null });
      }
      if (!body.p_preview && finalStaleOnce && body.p_previous_outsource_receipt_qty != null) {
        finalStaleOnce = false;
        receiptFingerprint = "e".repeat(64);
        outsourceReceiptRequired = true;
        return json({ command_uuid: body.p_command_uuid, command_type: "report", status: "rejected",
          reject_code: "PREV_OUTSOURCE_RECEIPT_STALE", reject_message: "委外未收貨明細已改變，請重新預覽後再送。", preview_result: null,
          legacy_snapshot: { report: { command_uuid: body.p_command_uuid, guard: { code: "PREV_OUTSOURCE_RECEIPT_STALE", hard: true } },
            guard: { code: "PREV_OUTSOURCE_RECEIPT_STALE", hard: true } } });
      }
      if (!body.p_preview && finalRequiredOnce && body.p_previous_outsource_receipt_qty == null) {
        finalRequiredOnce = false;
        const guardCode = "PREV_OUTSOURCE_RECEIPT_REQUIRED";
        return json({ command_uuid: body.p_command_uuid, command_type: "report", status: "rejected",
          reject_code: guardCode, reject_message: "上一道『研磨』（丙廠）還沒收貨，回來幾件？", preview_result: null,
          legacy_snapshot: { report: { command_uuid: body.p_command_uuid, guard: { code: guardCode, hard: true },
            failure_detail: { previous_step_name: "研磨", vendor_name: "丙廠", doc4_numbers: ["D4-20261031-02"], unconfirmed_qty: 6,
              receipt_mode: "count", receipt_required_qty: 6, receipt_steps: [{ index_sn: 1, process_name: "研磨", vendor_name: "丙廠", unconfirmed_qty: 6 }],
              expected_doc4_fingerprint: "f".repeat(64), doc4_line_ids: ["L-1"] } }, guard: { code: guardCode, hard: true } } });
      }
      if (body.p_preview && previewSoftCode) {
        const missingDoc4 = previewSoftCode === "PREV_OUTSOURCE_DOC_MISSING_DEFER";
        const overOrder = previewSoftCode === "EXCEEDS_ORDER_QTY";
        const guard = { code: previewSoftCode, hard: false, message: missingDoc4 ? "上一道委外完全沒有委外單" : overOrder ? "本次報完會超過工單需求量" : "同料號已有較新工單", Details: { ...previewResult.legacy_snapshot.report.guard.Details, previous_step_name: missingDoc4 ? "協力研磨" : "車床", previous_vendor_name: missingDoc4 ? "大同研磨" : "", ...(overOrder ? { order_qty: 1073, done_c: 1073, requested: 1, over_order_qty: 1 } : {}) } };
        return json({ command_uuid: body.p_command_uuid, command_type: "report_preview", status: "previewed", reject_code: null, reject_message: null, legacy_snapshot: null,
          preview_result: { ...previewResult, command_uuid: body.p_command_uuid, allowed: false, hard: false, guard_code: previewSoftCode, message: guard.message,
            ...(overOrder ? { order_qty: 1073, done_c: 1073, requested: 1, over_order_qty: 1 } : {}),
            previous_step_name: missingDoc4 ? "協力研磨" : previewResult.previous_step_name, previous_outsource_vendor_name: missingDoc4 ? "大同研磨" : null,
            legacy_snapshot: { report: { guard } } } });
      }
      if (body.p_preview && previewBlockedCode) {
        const guard = { code: previewBlockedCode, hard: true, message: "本次數量超過可報數", Details: { ...previewResult.legacy_snapshot.report.guard.Details, available: 30, tol: 0, requested: body.p_good_qty + body.p_fail_qty } };
        const blocked = { ...previewResult, command_uuid: body.p_command_uuid, allowed: false, hard: true, guard_code: previewBlockedCode, message: guard.message, available: 30,
          legacy_snapshot: { report: { guard } } };
        // Older/odd Factory payload: no remaining-quantity field anywhere → App keeps today's sentence.
        if (previewBlockedNoNumber) { delete blocked.available; delete guard.Details.available; }
        return json({ command_uuid: body.p_command_uuid, command_type: "report_preview", status: "previewed", reject_code: null, reject_message: null, legacy_snapshot: null,
          preview_result: blocked });
      }
      // Real shape (shadow 2026-11-13 r2-a-preview-163-flag-on.log): allowed preview, guard.Details carries the
      // first-step overrun keys (StationReportGuard.cs), top-level preview_result.notices has FIRST_STEP_OVERRUN.
      if (body.p_preview && previewFirstStepOverrun) {
        const notice = { code: "FIRST_STEP_OVERRUN", message: "第一道超過工單數量報工：本次 38 件、報完累計 1002 件，工單 1000 件（多 2 件）。請生管核對。" };
        const guard = { code: "", hard: false, message: "可送出", Details: { ...previewResult.legacy_snapshot.report.guard.Details,
          first_step_overrun: true, over_available_qty: 2, overrun_order_qty: 1000, reported_after: 1002, over_order_qty: 2, over_effective_need_qty: 2,
          notices: [{ Code: notice.code, Message: notice.message }] } };
        return json({ command_uuid: body.p_command_uuid, command_type: "report_preview", status: "previewed",
          preview_result: { ...previewResult, command_uuid: body.p_command_uuid, notices: [notice], legacy_snapshot: { report: { guard } } } });
      }
      if (!body.p_preview && finalSubmitFails) {
        reconciledCommand = { command_uuid: body.p_command_uuid, command_type: "report", status: "applied", good_qty: body.p_good_qty, fail_qty: body.p_fail_qty };
        return route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ message: "response lost" }) });
      }
      if (!body.p_preview && finalSubmitDelayMs) await new Promise(resolve => setTimeout(resolve, finalSubmitDelayMs));
      return json(body.p_preview
        ? { command_uuid: body.p_command_uuid, command_type: "report_preview", status: "previewed", preview_result: { ...previewResult, command_uuid: body.p_command_uuid } }
        : { command_uuid: body.p_command_uuid, command_type: "report", status: "applied", good_qty: body.p_good_qty, fail_qty: body.p_fail_qty });
    }
    if (url.pathname.endsWith("/rpc/machtile_notify_prev_step_block")) { calls.prevStepNotify.push(req.postDataJSON()); return json({ id: id(990), result: "created", notify_count: 1 }); }
    if (url.pathname.endsWith("/rpc/machtile_prev_step_block_notices")) return json(prevStepBoardRows);
    if (url.pathname.endsWith("/rpc/machtile_resolve_prev_step_block_notice")) { calls.prevStepResolve.push(req.postDataJSON()); return json({ id: req.postDataJSON().p_id, result: "resolved" }); }
    if (url.pathname.endsWith("/rpc/machtile_submit_station_command")) {
      const body = req.postDataJSON(); calls.closeCommands.push(body);
      closeCommand = { command_uuid: body.p_command_uuid, command_type: "close", status: "applied", reject_code: null, reject_message: null };
      return json(closeCommand);
    }
    if (url.pathname.endsWith("/station_commands") && req.method() === "GET") {
      const requested = url.searchParams.get("command_uuid") || "";
      if (closeCommand && requested.includes(closeCommand.command_uuid)) return json([closeCommand]);
      return json(reconciledCommand ? [reconciledCommand] : []);
    }
    if (url.pathname.endsWith("/work_order_processes") && url.searchParams.get("select")?.includes("machines!work_order_processes_machine_id_fkey")) {
      assignedQueries.push(url.href);
      if (assignedPausedA04) return json([{ id: processId, tenant_id: tenantId, process_order: 2, process_name: "車床", process_type: "cnc", status: "paused", off_station_at: null, qty_completed: 920, queue_order: null, manufacture_ii_id: "MII-42", simulation_id: "Y011BG35APT0",
        work_orders: { id: workOrderId, work_order_no: "XX01202604140011", part_no: "GQ7Q", part_name: "試點件", quantity: 1000, due_date: "2026-10-20", status: "in_progress", legacy_mes_source: null, external_ref: null },
        machines: { id: id(201), machine_code: "A04" } }]);
    }
    if (url.pathname.endsWith("/production_reports") && req.method() === "POST") { calls.reports.push(req.postDataJSON()); return json([{ id: id(800 + calls.reports.length), ...[calls.reports.at(-1)].flat()[0] }]); }
    return json([]);
  }
  if (url.origin === base.slice(0, -1)) {
    if (url.pathname === "/config.js") return route.fulfill({ contentType: "text/javascript", body: `window.MACHTILE_CONFIG={authMode:"dev-nologin",supabaseUrl:"${fake}",supabaseAnonKey:"test",useSupabase:true,enableStationReport:true,stationReportMachines:["A04"],outsourceReceiptDialogEnabled:${outsourceReceiptEnabled},enableMissingDoc4DeferAck:${missingDoc4AckEnabled},enableFinishButton:${finishButtonEnabled},enableFinishClose:true,finishCloseMachines:["A04"],enableShortCompletion:true,shortCompletionMachines:["A04"],stationCommandMachines:["A04"],enablePickStartFlow:${pickStartEnabled},pickStartFlowMachines:${pickStartEnabled ? '["A04"]' : "[]"},${prevStepFlags}${closeShortGuardFlags}disableServiceWorker:true};` });
    return route.continue();
  }
  return route.abort();
});
const page = await context.newPage();
const errors = [];
page.on("pageerror", error => errors.push(error.message));
// ---- L-181：完工、這次新增 0 件：先預覽（0 寫入），長按確認才送出 ----
freshReadEnabled = true;
const prod = () => calls.reports.length;
const writes = () => [calls.commands.length, calls.reports.length, calls.closeCommands.length];
async function openFinish({ qty = "920", reason = true } = {}) {
  const p = await context.newPage();
  p.on("pageerror", error => errors.push(error.message));
  await p.goto(base, { waitUntil: "domcontentloaded" });
  await p.waitForFunction(() => document.getElementById("dataSourceLabel")?.textContent.includes("Supabase"));
  await p.waitForFunction(() => state.workOrders?.length && state.machines?.length);
  await p.evaluate(ids => {
    config.reportTotalSemanticsEnabled = true;
    const machine = state.machines.find(item => String(item.code || item.name).toUpperCase() === "A04") || state.machines[0];
    machine.order = state.workOrders[0];
    state.assignedCardOrders = [state.workOrders[0]];
    document.querySelector("#workOrderGrid").innerHTML = renderMachineCard(machine);
    const list = document.createElement("div");
    list.id = "machtileOperatorList";
    list.innerHTML = `<input type="checkbox" value="${ids[0]}" data-mapped="1" checked><input type="checkbox" value="${ids[1]}" data-mapped="1">`;
    document.body.append(list);
  }, [id(901), id(902)]);
  await p.locator('[data-open-report-type="finish"]:visible').click();
  await p.waitForFunction(() => document.querySelector("#completedQty")?.value === "920", null, { timeout: 40000 }).catch(async error => {
    throw new Error(`${error.message} ${JSON.stringify(await p.evaluate(() => ({ qty: document.querySelector("#completedQty")?.value, reported: document.querySelector("#finishReportedQty")?.innerText, err: document.querySelector("#reportSubmitError")?.innerText, order: selectedOrder?.id, type: activeReportType })))}`);
  });
  if (qty !== "920") await p.locator("#completedQty").fill(qty);
  await p.locator("#defectQty").fill("0");
  if (reason) await p.locator('input[name="shortCompletionReason"][value="MATERIAL_SHORT"]').check();
  await p.waitForFunction(() => document.querySelector('#singleStationReportPanel [data-station-report-preview="A04"]'));
  return p;
}
const card = "#singleStationReportPanel [data-zero-finish-preview]";
const holdBtn = '#singleStationReportPanel [data-zero-finish-confirm="A04"]';
const tapPreview = p => p.locator('#singleStationReportPanel [data-station-report-preview="A04"]').click();
const hold = async (p, ms = 1500) => {
  await p.locator(holdBtn).dispatchEvent("pointerdown", { pointerType: "mouse", button: 0 });
  await p.waitForTimeout(ms);
};
const phase = p => p.evaluate(() => machtileStationReportState(machtileBatchRow("A04")).phase);

// 1) 先預覽：只出現確認卡，完全不寫
const a = await openFinish();
let before = writes();
await tapPreview(a);
await a.waitForSelector(card);
await a.waitForTimeout(1200);
assert.deepEqual(writes(), before, "(1) preview writes nothing");
assert.match(await a.locator(card).innerText(), /XX01202604140011/, "(1) card names the order");
assert.match(await a.locator(card).innerText(), /920/, "(1) card shows the total");
assert.match(await a.locator(card).innerText(), /80/, "(1) card shows the gap to plan");
await a.locator("#finishSheet .finish-panel").screenshot({ path: path.join(shots, "zero-finish-preview.png") });

// 2) 短按不送
await a.locator(holdBtn).dispatchEvent("pointerdown", { pointerType: "mouse", button: 0 });
await a.waitForTimeout(150);
await a.evaluate(() => document.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, pointerType: "mouse", button: 0 })));
await a.waitForTimeout(1500);
assert.deepEqual(writes(), before, "(2) a short tap sends nothing");
assert.equal(await phase(a), "zero-preview");

// 3) 返回修改：不送、內容保留
await a.locator(`${card} [data-station-report-cancel-preview="A04"]`).click();
await a.waitForFunction(() => !document.querySelector("#singleStationReportPanel [data-zero-finish-preview]"));
assert.equal(await a.locator("#completedQty").inputValue(), "920", "(3) back keeps the quantity");
assert.equal(await a.locator('input[name="shortCompletionReason"][value="MATERIAL_SHORT"]').isChecked(), true, "(3) back keeps the reason");
assert.deepEqual(writes(), before, "(3) back sends nothing");

// 4) 預覽後換短交原因：舊的預覽不能拿來送
await tapPreview(a);
await a.waitForSelector(card);
await a.evaluate(() => {
  const other = document.querySelector('input[name="shortCompletionReason"][value="SCRAP"]');
  other.checked = true; other.dispatchEvent(new Event("change", { bubbles: true }));
});
if (await a.locator(holdBtn).count()) await hold(a);
await a.waitForTimeout(800);
assert.deepEqual(writes(), before, "(4) changed reason needs a new preview");

// 5) 預覽後換人員：同樣要重看
if (!await a.locator(card).count()) { await tapPreview(a); await a.waitForSelector(card); }
await a.evaluate(() => {
  const [one, two] = document.querySelectorAll('#machtileOperatorList input');
  one.checked = false; two.checked = true;
  two.dispatchEvent(new Event("change", { bubbles: true }));
});
if (await a.locator(holdBtn).count()) await hold(a);
await a.waitForTimeout(800);
assert.deepEqual(writes(), before, "(5) changed operator needs a new preview");

// 6) 預覽後改數量：確認卡失效、不送 0 件
if (!await a.locator(card).count()) { await tapPreview(a); await a.waitForSelector(card); }
await a.locator("#completedQty").fill("930");
if (await a.locator(holdBtn).count()) await hold(a);
await a.waitForTimeout(800);
assert.equal(calls.reports.length, before[1], "(6) changed quantity never sends the zero report");
assert.equal(calls.closeCommands.length, before[2], "(6) changed quantity never closes");
await a.close();

// 7) 長按確認：剛好一筆 0 件報工＋一筆關站；連按兩次也一樣
const b = await openFinish();
before = writes();
await tapPreview(b);
await b.waitForSelector(card);
reportProgressDelayMs = 600;
await hold(b, 1000);
await b.evaluate(() => { machtileZeroFinishConfirm("A04"); machtileZeroFinishConfirm("A04"); });
await b.waitForFunction(() => machtileStationReportState(machtileBatchRow("A04")).close?.phase === "applied", null, { timeout: 20000 }).catch(async error => {
  throw new Error(`${error.message} ${JSON.stringify([before, writes(), await b.evaluate(() => { const f = machtileStationReportState(machtileBatchRow("A04")); return { phase: f.phase, error: f.error, close: f.close, err: document.querySelector("#reportSubmitError")?.innerText }; })])}`);
});
await b.waitForTimeout(500);
reportProgressDelayMs = 0;
assert.equal(prod() - before[1], 1, "(7) exactly one production report");
assert.equal(calls.closeCommands.length - before[2], 1, "(7) exactly one close");
assert.equal(calls.commands.length, before[0], "(7) no smart-report command for zero");
assert.match(JSON.stringify(calls.reports.at(-1)), /"(p_)?completed_qty":0/, "(7) the report carries zero");
assert.deepEqual(calls.closeCommands.at(-1).p_short_completion, { reason_code: "MATERIAL_SHORT", note: "" }, "(7) reason travels");
await b.close();

// 8) 預覽後別人報了數：長按也不送
const c = await openFinish();
before = writes();
await tapPreview(c);
await c.waitForSelector(card);
reportedOutput = 925;
await hold(c);
await c.waitForTimeout(1200);
assert.deepEqual(writes(), before, "(8) reported total moved after preview: nothing is sent");
reportedOutput = 920;
await c.close();

// 9) 下方主按鈕同樣先出預覽
const d = await openFinish();
before = writes();
await d.locator("#reportForm .submit-report").click();
await d.waitForSelector(card);
await d.waitForTimeout(1000);
assert.deepEqual(writes(), before, "(9) the main button also previews first");
await d.close();

// 10) 有新增件數的完工不變：走原本的智慧預覽
const e = await openFinish({ qty: "930" });
before = writes();
await tapPreview(e);
await e.waitForSelector('#singleStationReportPanel [data-station-report-confirm="A04"]');
assert.equal(await e.locator(card).count(), 0, "(10) non-zero finish keeps the normal preview");
assert.equal(calls.commands.length, before[0] + 1);
assert.equal(calls.commands.at(-1).p_good_qty, 10);
assert.equal(calls.closeCommands.length, before[2]);
await e.close();

assert.deepEqual(errors, []);
console.log("PASS zero finish preview");
await browser.close();
await new Promise(resolve => server.close(resolve));
