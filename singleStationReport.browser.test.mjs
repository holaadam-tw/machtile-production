import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile, mkdir } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const root = path.dirname(fileURLToPath(import.meta.url));
const shots = process.env.MACHTILE_SCREENSHOT_DIR || path.join(root, ".e2e-out", "single-station-report");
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
    if (url.pathname.endsWith("/production_reports") && req.method() === "POST") { calls.reports.push(req.postDataJSON()); return json([calls.reports.at(-1)]); }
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
await page.goto(base, { waitUntil: "domcontentloaded" });
await page.waitForFunction(() => typeof machtileRenderSingleStationReport === "function");
await page.waitForFunction(() => document.getElementById("dataSourceLabel")?.textContent.includes("Supabase"));
// Admin keeps the full smart-report detail (preview / hold confirm / reconcile) behind 技術細節.
await page.evaluate(() => { machtileAuthState.role = "admin"; });
await page.locator("[data-open-report]:visible").first().click();
const partNumberCard = await page.evaluate(() => {
  const machine = state.machines.find(item => String(item.code || item.name).toUpperCase() === "A04") || state.machines[0];
  const order = state.workOrders[0];
  const host = document.createElement("div");
  host.innerHTML = renderMachineCard({ ...machine, order });
  return { text: host.querySelector(".job-part-number")?.textContent || "", partNo: order?.partNo || "" };
});
assert.equal(partNumberCard.partNo, "GQ7Q", "fixture part_no is already present in card order data");
assert.match(partNumberCard.text, /GQ7Q/, "machine card renders the fixture part number");
assert.equal(await page.locator("#reportPartNo").innerText(), "GQ7Q", "routine report header shows the part number");
assert.equal(await page.evaluate(() => {
  const machine = state.machines.find(item => String(item.code || item.name).toUpperCase() === "A04") || state.machines[0];
  const host = document.createElement("div");
  host.innerHTML = renderMachineCard({ ...machine, order: { ...state.workOrders[0], partNo: "" } });
  return host.querySelectorAll(".job-part-number").length;
}), 0, "machine card hides the part-number line when part_no is empty");
await page.locator('#reportForm [data-report-type="noon"]').click();
assert.equal(await page.locator('#reportForm .report-type-tab[data-report-type="finish"]').count(), 0, "routine report has no finish tab");
await page.locator("#completedQty").fill("958");
await page.waitForFunction(() => document.querySelector("[data-simple-report-defect]"));
await page.locator("[data-simple-report-defect]").check();
await page.locator("#defectQty").fill("2");
await page.waitForFunction(() => document.querySelector('[data-station-report-preview="A04"]'));
assert.equal(await page.locator("[data-station-report-tech]").count(), 1, "admin view has the 技術細節 expander");
assert.equal(await page.locator('[data-station-report-preview="A04"]').isVisible(), false, "technical controls start collapsed for admin");
await page.locator("[data-station-report-tech] > summary").click();
assert.equal(await page.locator("#singleStationReportPanel .station-report-panel").isVisible(), true, "single-machine smart-report card remains visible by default");
assert.equal(await page.locator("#singleStationReportPanel [data-station-report-panel]").count(), 0, "batch-only collapsed-panel marker does not leak into the single-machine report card");
assert.equal(await page.locator("#reportFailReasonField").isHidden(), true, "A04 smart report does not show a duplicate general fail-reason field");
assert.equal(await page.locator('.station-report-reason:visible').count(), 1, "A04 with defects shows exactly one fail-reason field");

const routeState = await page.evaluate(() => ({ allowlisted: machtileSingleStationReportAllowlisted("A04"), active: machtileSingleStationReportActive(), panelHidden: document.querySelector("#singleStationReportPanel").hidden, submitHidden: document.querySelector("#reportForm .submit-report").hidden }));
assert.equal(routeState.submitHidden, false, `allowlisted station keeps the primary submit visible: ${JSON.stringify(routeState)}`);
assert.equal(await page.locator("#reportForm .submit-report").innerText(), "送出報工");
assert.match(await page.locator("#singleStationReportPanel").innerText(), /智慧報工/);
assert.equal(await page.locator('[data-station-report-reason="A04"]').isEnabled(), true, `${await page.locator("#singleStationReportPanel").innerText()}\n${requestUrls.filter(u => u.includes("work_order_processes")).join("\n")}`);
await page.evaluate(operatorId => {
  const list = document.createElement("div");
  list.id = "machtileOperatorList";
  list.innerHTML = `<input type="checkbox" value="${operatorId}" data-mapped="1">`;
  document.body.append(list);
}, id(901));
await page.locator('[data-station-report-reason="A04"]').selectOption("尺寸不良");
await page.locator("#reportForm .submit-report").click();
await page.waitForFunction(() => document.querySelector("#reportSubmitError")?.textContent.includes("請勾選實際操作的人員"));
assert.equal(calls.commands.length, 0, "smart preview rejects an unselected mapped operator");
assert.match(await page.locator("#singleStationReportPanel").innerText(), /請勾選實際操作的人員/);
assert.match(await page.locator("#toast").innerText(), /請勾選實際操作的人員/, "blocked smart report also shows a toast");
assert.match(await page.locator("#reportSubmitError").innerText(), /請勾選實際操作的人員/, "primary submit keeps validation visible");
await page.evaluate(() => {
  const input = document.querySelector('#machtileOperatorList input[type="checkbox"]');
  input.checked = true;
  input.dispatchEvent(new Event("change", { bubbles: true }));
});
await page.evaluate(secondOperatorId => {
  const second = document.createElement("input");
  second.type = "checkbox";
  second.value = secondOperatorId;
  second.dataset.mapped = "1";
  second.checked = true;
  document.getElementById("machtileOperatorList").append(second);
}, id(902));
await page.locator('#singleStationReportPanel [data-station-report-preview="A04"]').click();
assert.equal(calls.commands.length, 0, "lathe preview rejects multiple operators before any command is created");
assert.match(await page.locator("#singleStationReportPanel").innerText(), /車床報工一次只能選一位報工人員/);
await page.evaluate(() => document.querySelectorAll('#machtileOperatorList input[type="checkbox"]')[1].remove());
await page.evaluate(({ processId, workOrderId, tenantId, commandUuid }) => {
  localStorage.setItem("machtile.stationCmdStartBackfill.v1", JSON.stringify({
    [commandUuid]: { machineCode: "A04", snap: { qty: 10, processId, workOrderId, tenantId } },
  }));
}, { processId, workOrderId, tenantId, commandUuid: id(777) });
await page.locator("#reportForm .submit-report").click();
await page.waitForFunction(() => document.querySelector("#reportSubmitError")?.textContent.includes("這台還有報工在送出中"));
assert.equal(calls.commands.length + calls.reports.length, 0, "start-backfill queue blocks smart preview before every write");
await page.evaluate(() => localStorage.removeItem("machtile.stationCmdStartBackfill.v1"));
await page.evaluate(({ processId }) => {
  config.enableOutboxSubmit = true;
  machtileGetOutbox = async () => ({ outbox: { list: async () => [{ status: "pending", payload: { process_id: processId } }] } });
}, { processId });
await page.locator("#reportForm .submit-report").click();
await page.waitForFunction(() => document.querySelector("#reportSubmitError")?.textContent.includes("這台還有報工在送出中"));
assert.equal(calls.commands.length + calls.reports.length, 0, "pending outbox blocks smart preview before every write");
await page.evaluate(() => { config.enableOutboxSubmit = false; });
await page.evaluate(() => {
  const flow = machtileStationReportState(machtileBatchRow("A04"));
  flow.phase = "waiting-preview";
  flow.previewStartedAt = Date.now() - 5200;
  machtileRenderStationReportSurfaces();
});
assert.match(await page.locator("#singleStationReportPanel .station-report-preview-wait").innerText(), /工廠計算中…\s*5 秒/, "five-second preview wait stays visible at the primary action");
await page.evaluate(() => {
  const flow = machtileStationReportState(machtileBatchRow("A04"));
  flow.phase = "idle";
  flow.previewStartedAt = null;
  machtileRenderStationReportSurfaces();
});
await page.locator('#singleStationReportPanel [data-station-report-preview="A04"]').click();
await page.waitForTimeout(500);
assert.equal(await page.locator('#singleStationReportPanel [data-station-report-confirm="A04"]').count(), 1, `${await page.locator("#singleStationReportPanel").innerText()} calls=${JSON.stringify(calls.commands)}`);
assert.equal(calls.commands.length, 1, "preview creates one command");
assert.equal(await page.locator("#simpleReportSummary [data-report-limit-hint]").innerText(), "目前最多可報 80 件（上一道 A01 已報 100 件）", "unblocked preview keeps the old hint in the sheet");
assert.equal(await page.locator("[data-station-report-tech] [data-report-limit-hint]").innerText(), "目前最多可報 80 件（上一道 A01 已報 100 件）", "unblocked preview keeps the old hint in the tech panel");
assert.equal(calls.commands[0].p_preview, true);
assert.equal(calls.commands[0].p_good_qty, 38);
assert.equal(calls.commands[0].p_fail_qty, 2);
for (const field of ["p_backfill_qty", "p_counter_today_qty", "p_start_counter", "p_reported_before"]) {
  assert.equal(field in calls.commands[0], false, `flag off omits ${field} from the real APP RPC payload`);
}
assert.equal(calls.commands[0].p_fail_reason_code, "尺寸不良");
assert.deepEqual(await page.evaluate(() => machtileBatchRow("A04").stationReport.singleReport.operators), [id(901)], "selected mapped operator is frozen into the smart-report flow");
assert.equal(calls.reports.length, 0, "preview never records production report");

const previewUuid = calls.commands.at(-1).p_command_uuid;
await page.evaluate(() => {
  const flow = machtileStationReportState(machtileBatchRow("A04"));
  flow.phase = "preview-timeout";
  flow.previewStartedAt = Date.now() - 25000;
  flow.result = null;
  machtileRenderStationReportSurfaces();
});
assert.match(await page.locator("#singleStationReportPanel").innerText(), /工廠沒有回應，請再按一次送出/, "25-second preview timeout offers a retry in place");
assert.equal(await page.locator("#reportForm .submit-report").innerText(), "重新送出", "timeout turns the one primary button into the retry");
await page.evaluate(() => machtileStationReportRetryPreview("A04"));
await page.waitForFunction(() => document.querySelector('[data-station-report-confirm="A04"]'));
assert.equal(calls.commands.at(-1).p_command_uuid, previewUuid, "preview retry reuses the same idempotent command_uuid");

reportedOutput = 921;
freshReadEnabled = true;
const finalsBeforeChangedR = calls.commands.filter(command => !command.p_preview).length;
await page.evaluate(() => {
  config.reportTotalSemanticsEnabled = true;
  machtileStationReportState(machtileBatchRow("A04")).singleReport.previewReported = 920;
});
await page.evaluate(() => machtileStationReportSubmitFinal("A04"));
await page.waitForFunction(() => document.querySelector("#singleStationReportPanel")?.textContent.includes("已報數量已改變，請重新預覽"));
assert.equal(calls.commands.filter(command => !command.p_preview).length, finalsBeforeChangedR, "changed R after preview blocks final submit with zero writes");
reportedOutput = 920;
freshReadEnabled = false;
await page.evaluate(() => {
  config.reportTotalSemanticsEnabled = false;
  const flow = machtileStationReportState(machtileBatchRow("A04"));
  flow.phase = "idle";
  flow.error = "";
  machtileRenderStationReportSurfaces();
});
await page.locator('#singleStationReportPanel [data-station-report-preview="A04"]').click();
await page.waitForFunction(() => document.querySelector('[data-station-report-confirm="A04"]'));
await page.evaluate(() => { machtileStationReportState(machtileBatchRow("A04")).singleReport.overlayTotal = 960; });
await page.evaluate(processId => {
  window.__r3ImmediateCardProgress = [];
  const refresh = machtileRefreshCardSections;
  machtileRefreshCardSections = function () {
    const order = [...(state.workOrders || []), ...(state.assignedCardOrders || [])].find(item => item.processId === processId);
    const machine = state.machines.find(item => String(item.code || item.name).toUpperCase() === "A04") || state.machines[0];
    const host = document.createElement("div");
    host.innerHTML = renderMachineCard({ ...machine, order });
    window.__r3ImmediateCardProgress.push(host.querySelector(".machine-metrics strong")?.textContent || "");
    return refresh();
  };
}, processId);

const confirm = page.locator('#singleStationReportPanel [data-station-report-confirm="A04"]');
await confirm.dispatchEvent("pointerdown", { pointerType: "mouse", button: 0 });
assert.equal(await confirm.evaluate(button => button.classList.contains("is-holding")), true, "hold progress starts visibly");
await page.waitForTimeout(400);
await confirm.dispatchEvent("pointerup", { pointerType: "mouse", button: 0 });
await page.waitForTimeout(700);
assert.equal(calls.commands.filter(command => !command.p_preview).length, 0, "releasing before 0.8 seconds sends no report command");
assert.equal(await confirm.evaluate(button => button.classList.contains("is-holding")), false, "released hold clears its progress");
await confirm.dispatchEvent("pointerdown", { pointerType: "mouse", button: 0 });
finalSubmitDelayMs = 300;
await page.waitForTimeout(900);
assert.equal(calls.commands.filter(command => !command.p_preview).length, 1, "0.8-second hold sends one final report command");
const finalCommand = calls.commands.find(command => !command.p_preview);
assert.equal(finalCommand.p_preview, false);
assert.equal(finalCommand.p_good_qty, 38);
assert.equal(finalCommand.p_fail_qty, 2);
assert.equal("p_previous_outsource_receipt_qty" in finalCommand, false, "flag off: final RPC body has no receipt keys");
assert.equal("p_expected_doc4_fingerprint" in finalCommand, false, "flag off: final RPC body has no fingerprint key");
assert.equal(calls.commands.some(command => "p_previous_outsource_receipt_qty" in command), false, "flag off: no RPC body carries receipt keys");
assert.equal(await page.locator("#reportSheet").getAttribute("aria-hidden"), "false", "report sheet stays open while the Factory result is unknown");
await page.evaluate(() => { selectedOrder = { id: "OTHER-WO", processId: "other-process", machine: "A01" }; });
await page.waitForFunction(() => document.querySelector("#stationReportBackgroundStatus")?.textContent.includes("工廠已完成寫入"));
await page.waitForFunction(() => document.querySelector("#reportSheet")?.getAttribute("aria-hidden") === "true");
assert.match(await page.locator("#toast").innerText(), /報工成功：良品 38 件、不良 2 件/, "applied report gives the quantity toast");
assert.ok((await page.evaluate(() => window.__r3ImmediateCardProgress)).some(text => /960\/1000/.test(text)), "machine card progress updates immediately after success");
assert.equal(calls.reports.length, 1, "applied command records production_reports exactly once");
assert.equal(calls.reports[0].process_id, processId, "switching machines during background submit still records the originally submitted order");
assert.equal(calls.reports[0].completed_qty, 38);
assert.equal(calls.reports[0].defect_qty, 2);
assert.equal(calls.reports[0].report_payload.fail_reason_code, "尺寸不良", "A04 production report payload preserves the smart-report fail reason");
const happyUuid = finalCommand.p_command_uuid;
await page.evaluate(() => machtileRecordSingleStationProductionReport("A04", machtileBatchRow("A04").stationReport.args));
assert.equal(calls.reports.length, 1, "same successful command_uuid does not duplicate production_reports");
assert.equal(calls.reports[0].report_uuid, happyUuid);
assert.equal(await page.locator("#stationReportBackgroundStatus").isVisible(), true, "successful background status remains visible before its five-second timeout");
await page.waitForFunction(() => document.querySelector("#stationReportBackgroundStatus")?.hidden, null, { timeout: 6000 });
finalSubmitDelayMs = 0;
await page.screenshot({ path: path.join(shots, "20261013-single-station-smart-report-800px.png"), fullPage: true });

await page.close();
currentMachine = "A01";
const outsider = await context.newPage();
await outsider.goto(base, { waitUntil: "domcontentloaded" });
await outsider.waitForFunction(() => document.getElementById("dataSourceLabel")?.textContent.includes("Supabase"));
await outsider.locator("[data-open-report]:visible").first().click();
await outsider.locator('#reportForm [data-report-type="noon"]').click();
assert.equal(await outsider.locator("#reportForm .submit-report").isVisible(), true, "non-allowlisted station keeps legacy submit");
assert.equal(await outsider.locator("#singleStationReportPanel").isHidden(), true);
await outsider.locator("#completedQty").fill("958");
await outsider.locator("#defectQty").fill("0");
assert.equal(await outsider.locator("#reportFailReasonField").isHidden(), true, "zero defects hides the general fail-reason field");
assert.equal(Boolean(await outsider.evaluate(() => validateReportForm("noon"))), false, "zero defects needs no reason");
await outsider.locator("#defectQty").fill("3");
const generalReasonState = await outsider.evaluate(() => ({ hidden: document.querySelector("#reportFailReasonField").hidden, active: machtileSingleStationReportActive(), machineCode: machtileSingleStationReportState.machineCode, defect: document.querySelector("#defectQty").value, type: activeReportType }));
assert.equal(await outsider.locator("#reportFailReasonField").isVisible(), true, `non-smart machine with defects shows the fail-reason field: ${JSON.stringify(generalReasonState)}`);
assert.equal(await outsider.evaluate(() => validateReportForm("noon")), "有不良數時，需選擇不良原因");
await outsider.locator("#reportFailReason").selectOption("其他");
assert.match(await outsider.evaluate(() => validateReportForm("noon")), /備註必須填寫一句說明/);
await outsider.locator("#reportNote").fill("刀具撞傷");
assert.equal(Boolean(await outsider.evaluate(() => validateReportForm("noon"))), false);
assert.equal(await outsider.evaluate(() => buildReportPayload("noon").fail_reason_code), "其他", "non-smart report stores reason in report_payload");
await outsider.setViewportSize({ width: 390, height: 844 });
await outsider.evaluate(() => { document.documentElement.scrollLeft = 0; document.body.scrollLeft = 0; const layout = document.querySelector("#reportSheet .report-layout"); layout.scrollLeft = 0; layout.scrollTop = 0; });
await outsider.locator("#reportFailReasonField").scrollIntoViewIfNeeded();
await outsider.screenshot({ path: path.join(finishDialogShots, "defect-reason-mobile.png") });
await outsider.close();

currentMachine = "A04";
freshReadEnabled = true;
const finishValidation = await context.newPage();
await finishValidation.goto(base, { waitUntil: "domcontentloaded" });
await finishValidation.waitForFunction(() => document.getElementById("dataSourceLabel")?.textContent.includes("Supabase"));
await finishValidation.evaluate(() => { config.reportTotalSemanticsEnabled = true; });
await finishValidation.locator("[data-open-report]:visible").first().waitFor();
await finishValidation.waitForFunction(() => state.workOrders?.length && state.machines?.length);
await finishValidation.evaluate(() => {
  const machine = state.machines.find(item => String(item.code || item.name).toUpperCase() === "A04") || state.machines[0];
  machine.order = state.workOrders[0];
  state.assignedCardOrders = [state.workOrders[0]];
  document.querySelector("#workOrderGrid").innerHTML = renderMachineCard(machine);
});
assert.equal(await finishValidation.locator('[data-open-report-type="finish"]:visible').count(), 1, "enabled finish flag shows one machine-card finish button");
assert.equal(await finishValidation.locator('[data-open-report-type="finish"]:visible').innerText(), "完工");
await finishValidation.locator('[data-open-report-type="finish"]:visible').click();
await finishValidation.waitForFunction(() => document.querySelector("#completedQty")?.value === "920");
assert.equal(await finishValidation.locator("#completedQty").inputValue(), "920", "first finish open after page load prefills the fresh reported machine total");
await finishValidation.evaluate(() => closeReport());
await finishValidation.locator('.machine-report-button:not([disabled]):visible').click();
assert.equal(await finishValidation.locator('.report-type-tab[data-report-type="noon"]').getAttribute("class").then(value => value.includes("active")), true, "machine-card report button opens directly on routine report");
assert.equal(await finishValidation.locator("#completedQty").inputValue(), "0", "routine report keeps today's zero default");
await finishValidation.evaluate(() => closeReport());
await finishValidation.locator('[data-open-report-type="finish"]:visible').click();
await finishValidation.waitForFunction(() => document.querySelector("#completedQty")?.value === "920");
assert.equal(await finishValidation.locator("#completedQty").inputValue(), "920", "finish open after routine report prefills the fresh reported machine total");
const finishOpenState = await finishValidation.evaluate(() => ({ finishOpen: document.querySelector("#finishSheet")?.classList.contains("is-open"), reportOpen: document.querySelector("#reportSheet")?.classList.contains("is-open"), activeReportType, formHost: document.querySelector("#reportForm")?.parentElement?.id, toast: document.querySelector("#toast")?.textContent, dataset: { ...document.querySelector('.machine-finish-button')?.dataset }, orders: machtileMachineCardOrders().map(o => ({ id: o.id, machine: o.machine, processId: o.processId })) }));
assert.equal(finishOpenState.finishOpen, true, `finish card button opens independent finish screen: ${JSON.stringify(finishOpenState)}`);
assert.equal(finishOpenState.reportOpen, false, "finish screen does not open the routine report sheet");
assert.equal(finishOpenState.activeReportType, "finish");
assert.equal(finishOpenState.formHost, "finishFormHost", "finish reuses the canonical report form and submit orchestration");
assert.equal(await finishValidation.locator("#finishPartNo").innerText(), "GQ7Q", "finish header shows the part number");
assert.equal(await finishValidation.locator("#completedQtyLabel").innerText(), "機台目前顯示總數（這張單）", "production finish screen labels the input as the machine total");
assert.equal(await finishValidation.locator("#finishReportedQty").innerText(), "已報 920 件", "finish screen reuses card progress as reported quantity");
assert.equal(await finishValidation.locator('[data-report-section="finish"] .radio-card').isHidden(), true, "overtime choice is hidden");
await finishValidation.evaluate(() => closeReport());
reportProgressDelayMs = 350;
await finishValidation.locator('[data-open-report-type="finish"]:visible').click();
await finishValidation.evaluate(() => closeReport());
await finishValidation.locator('.machine-report-button:not([disabled]):visible').click();
assert.equal(await finishValidation.locator("#completedQty").inputValue(), "0", "late finish refresh never fills a routine report");
await finishValidation.waitForTimeout(450);
assert.equal(await finishValidation.locator("#completedQty").inputValue(), "0", "late finish refresh remains isolated after it resolves");
await finishValidation.evaluate(() => closeReport());
await finishValidation.locator('.machine-report-button:not([disabled]):visible').click();
await finishValidation.evaluate(() => closeReport());
reportProgressDelayMs = 3000;
await finishValidation.locator('[data-open-report-type="finish"]:visible').click();
assert.equal(await finishValidation.locator("#completedQty").inputValue(), "", "finish stays empty while the fresh total is loading");
assert.equal(await finishValidation.locator("#reportForm .submit-report").isDisabled(), true, "finish submit is disabled while loading");
await finishValidation.waitForFunction(() => document.querySelector("#completedQty")?.value === "920");
assert.equal(await finishValidation.locator("#completedQty").inputValue(), "920", "finish receives its own delayed open-time total");
await finishValidation.evaluate(() => closeReport());
reportProgressDelayMs = 350;
await finishValidation.locator('[data-open-report-type="finish"]:visible').click();
await finishValidation.locator("#completedQty").fill("930");
await finishValidation.waitForTimeout(450);
assert.equal(await finishValidation.locator("#completedQty").inputValue(), "930", "operator-entered finish total is preserved when refresh resolves");
await finishValidation.evaluate(() => closeReport());
reportProgressDelayMs = 0;
reportProgressFails = true;
await finishValidation.locator('[data-open-report-type="finish"]:visible').click();
await finishValidation.waitForFunction(() => document.querySelector("#finishReportedQty")?.classList.contains("is-error"), null, { timeout: 5000 });
assert.equal(await finishValidation.locator("#completedQty").inputValue(), "", "failed finish refresh leaves the field empty");
assert.equal(await finishValidation.locator("#reportForm .submit-report").isDisabled(), true, "failed finish refresh disables submit");
assert.doesNotMatch(await finishValidation.locator("#finishReportedQty").innerText(), /已報\s+920/, "failed refresh does not show a stale reported total");
const writesBeforeEmptySubmit = calls.commands.length + calls.reports.length;
reportProgressFails = false;
await finishValidation.locator("#reportForm .submit-report").evaluate(button => { button.disabled = false; button.click(); });
await finishValidation.waitForFunction(() => document.querySelector("#reportSubmitError")?.textContent.includes("請輸入機台顯示總數"));
assert.equal(calls.commands.length + calls.reports.length, writesBeforeEmptySubmit, "empty finish is rejected before recovery refresh and sends nothing");
await finishValidation.evaluate(() => closeReport());
await finishValidation.reload({ waitUntil: "domcontentloaded" });
await finishValidation.waitForFunction(() => document.getElementById("dataSourceLabel")?.textContent.includes("Supabase"));
await finishValidation.waitForFunction(() => state.workOrders?.length && state.machines?.length);
await finishValidation.evaluate(() => {
  const machine = state.machines.find(item => String(item.code || item.name).toUpperCase() === "A04") || state.machines[0];
  machine.order = state.workOrders[0];
  state.assignedCardOrders = [state.workOrders[0]];
  document.querySelector("#workOrderGrid").innerHTML = renderMachineCard(machine);
});
await finishValidation.locator('[data-open-report-type="finish"]:visible').click();
await finishValidation.waitForFunction(() => document.querySelector("#completedQty")?.value === "920");
assert.equal(await finishValidation.locator("#completedQty").inputValue(), "920", "finish open after reload prefills the fresh reported machine total");
assert.match(await finishValidation.locator("#shortCompletionSection").innerText(), /80/, "short-completion prompt shows the actual plan gap");
await finishValidation.locator("#completedQty").fill("1000");
assert.equal(await finishValidation.locator("#shortCompletionSection").isHidden(), true, "total completed quantity at plan hides short completion");
assert.equal(await finishValidation.evaluate(() => {
  const shortCompletion = machtileShortCompletionValue(selectedOrder);
  const payload = machtileStationCmdCore.submitPayload({ commandUuid: crypto.randomUUID(), commandType: "close", machineCode: "A04", orderNo: "XX01202604140011", step: 2, expectedSimulationId: "Y011BG35APT0", shortCompletion });
  return Object.hasOwn(payload, "p_short_completion");
}), false, "full completion payload omits p_short_completion");
await finishValidation.locator("#completedQty").fill("950");
assert.equal(await finishValidation.locator("#shortCompletionSection").isVisible(), true, "total below plan shows short completion");
assert.match(await finishValidation.locator("#shortCompletionSection").innerText(), /50/, "short-completion prompt uses the current total's plan gap");
await finishValidation.locator('input[name="shortCompletionReason"][value="MATERIAL_SHORT"]').check();
await finishValidation.evaluate(() => machtileRenderShortCompletion(selectedOrder));
assert.equal(await finishValidation.locator('input[name="shortCompletionReason"][value="MATERIAL_SHORT"]').isChecked(), true, "rerender preserves the selected short-completion reason");
assert.equal(await finishValidation.locator('input[name="finishOvertime"][value="none"]').isChecked(), true, "hidden overtime field defaults to none");
await finishValidation.evaluate(operatorId => {
  const list = document.createElement("div");
  list.id = "machtileOperatorList";
  list.innerHTML = `<input type="checkbox" value="${operatorId}" data-mapped="1" checked>`;
  document.body.append(list);
}, id(901));
await finishValidation.locator("#completedQty").fill("919");
await finishValidation.locator("#defectQty").fill("0");
await finishValidation.waitForFunction(() => document.querySelector('[data-station-report-preview="A04"]'));
await finishValidation.locator("#finishSheet .finish-panel").screenshot({ path: path.join(shots, "20261015-app-finish-dialog-desktop.png") });
await finishValidation.setViewportSize({ width: 390, height: 1200 });
await finishValidation.locator("#finishSheet .finish-panel").screenshot({ path: path.join(shots, "20261015-app-finish-dialog-mobile.png") });
await finishValidation.setViewportSize({ width: 800, height: 1100 });
assert.equal(await finishValidation.locator('#singleStationReportPanel [data-station-report-preview="A04"]').isEnabled(), true, "total below reported remains clickable so validation can explain why submission is blocked");
const zeroCommandsBefore = calls.commands.length;
await finishValidation.locator("#reportForm .submit-report").click();
assert.equal(calls.commands.length, zeroCommandsBefore, "total below reported is blocked before creating a command");
assert.match(await finishValidation.locator("#reportSubmitError").innerText(), /總數不能小於已報的 920 件/, "quantity validation remains visible above submit");
assert.equal(await finishValidation.evaluate(() => document.activeElement?.id), "completedQty", "quantity validation scroll target receives focus");
await finishValidation.locator("#completedQty").fill("958");
await finishValidation.locator("#defectQty").fill("0");
const finishCommandsBefore = calls.commands.length;
await finishValidation.locator('#singleStationReportPanel [data-station-report-preview="A04"]').click();
await finishValidation.waitForFunction(() => document.querySelector('[data-station-report-confirm="A04"]'));
assert.equal(calls.commands.length, finishCommandsBefore + 1, "finish preview no longer requires an overtime choice");
assert.equal(await finishValidation.evaluate(() => machtileBatchRow("A04").stationReport.singleReport.reportPayload.finish_scope), "all");
assert.equal(await finishValidation.evaluate(() => machtileBatchRow("A04").stationReport.singleReport.reportPayload.overtime_plan), "");
assert.doesNotMatch(await finishValidation.evaluate(() => buildReportRemark("finish", "")), /一般下班 17:00/);
const finishConfirm = finishValidation.locator('#singleStationReportPanel [data-station-report-confirm="A04"]');
await finishConfirm.dispatchEvent("pointerdown", { pointerType: "mouse", button: 0 });
await finishValidation.waitForFunction(() => machtileBatchRow("A04").stationReport.close?.phase === "applied", null, { timeout: 10000 });
assert.equal(calls.closeCommands.length, 1, "finish applied submits exactly one close command");
assert.equal(calls.closeCommands[0].p_command_type, "close");
assert.equal(calls.closeCommands[0].p_expected_order_no, "XX01202604140011");
assert.equal(calls.closeCommands[0].p_expected_index_sn, 2);
assert.equal(calls.closeCommands[0].p_expected_simulation_id, "Y011BG35APT0");
assert.deepEqual(calls.closeCommands[0].p_short_completion, { reason_code: "MATERIAL_SHORT", note: "" }, "APP fixture uses the cloud RPC parameter and Factory JSON field names");
assert.equal(await finishValidation.locator("#finishSheet").getAttribute("aria-hidden"), "false", "successful finish stays open on the post-finish choice panel");
assert.equal(await finishValidation.locator("#finishSheet .finish-success-panel").isVisible(), true, "post-finish panel replaces the form");
assert.equal(await finishValidation.locator("#finishSheet [data-standard-finish-other]").isVisible(), true, "no claimable next step offers another order");
assert.equal(await finishValidation.locator("#finishSheet [data-standard-finish-skip]").isVisible(), true, "no claimable next step offers return home");
assert.equal(await finishValidation.locator("#finishSheet [data-standard-finish-claim]").count(), 0, "no claimable next step hides claim action");
assert.match(await finishValidation.locator("#stationReportBackgroundStatus").innerText(), /工廠已完成寫入/, "successful background finish shows a temporary completion status");
assert.equal(await finishValidation.evaluate(() => {
  const flow = machtileStationReportState(machtileBatchRow("A04"));
  flow.singleReport.shortCompletion = null;
  machtileFinishCloseSetResult("A04", { phase: "applied", warning: "Factory 原始警告" });
  return flow.close.message;
}), "Factory 原始警告", "non-short completion preserves Factory's original warning");
await finishValidation.close();

finishButtonEnabled = false;
const finishFlagOff = await context.newPage();
await finishFlagOff.goto(base, { waitUntil: "domcontentloaded" });
await finishFlagOff.waitForFunction(() => state.workOrders?.length && state.machines?.length);
await finishFlagOff.evaluate(() => {
  const machine = state.machines.find(item => String(item.code || item.name).toUpperCase() === "A04") || state.machines[0];
  machine.order = state.workOrders[0];
  state.assignedCardOrders = [state.workOrders[0]];
  document.querySelector("#workOrderGrid").innerHTML = renderMachineCard(machine);
});
assert.equal(await finishFlagOff.locator('.machine-finish-button').count(), 0, "disabled finish flag removes machine-card finish button");
await finishFlagOff.close();
finishButtonEnabled = true;

// d35 整合：#130 選工單／開工開關開＋雲端工序 paused（停工卡）→ 按「完工」走原本完工畫面，
// 實做<計畫時出 #131 短交對話框，送出的 close 指令帶 p_short_completion（沿用既有送出流程，不另寫）。
currentMachine = "A04"; pickStartEnabled = true; assignedPausedA04 = true; finishButtonEnabled = true;
const pausedFinish = await context.newPage();
await pausedFinish.goto(base, { waitUntil: "domcontentloaded" });
await pausedFinish.waitForFunction(() => document.getElementById("dataSourceLabel")?.textContent.includes("Supabase"));
await pausedFinish.waitForFunction(() => machtileCardOrderForMachine("A04")?.processStatus === "paused");
assert.ok(assignedQueries.at(-1).includes("status=in.(pending,running,abnormal,waiting_inspection,paused)"), "pick/start flag on → assigned-card query includes paused");
await pausedFinish.waitForFunction(() => machtileDeferredLoadsSettled === true, null, { timeout: 15000 });
// dev-nologin fixture has no session role; act as an operator (like stationCommand fixture) and reload through the normal loader.
await pausedFinish.evaluate(async () => { machtileAuthState.role = "operator"; await loadFromSupabase({ preserveDepartmentOnFailure: true }); deriveMachines(); renderAll(); });
assert.equal(await pausedFinish.evaluate(() => machtileStationCmd.availability), "ready", "operator session enables station commands");
assert.equal(await pausedFinish.evaluate(() => machtilePickStartPhase(state.machines.find(m => machtileStationCmdMachineCode(m) === "A04"), machtileCardOrderForMachine("A04"))), "stopped", "cloud paused → pick/start phase stopped");
const pausedCard = pausedFinish.locator("#workOrderGrid .machine-tile-card").filter({ has: pausedFinish.locator('.machine-finish-button[data-report-machine="A04"]') });
await pausedCard.first().waitFor();
assert.equal(await pausedCard.locator(".machine-report-button").count(), 0, "paused card hides routine report");
assert.equal(await pausedCard.locator('[data-station-cmd="start"]').count(), 1, "paused card shows 開工 (resume)");
const pausedFinishButton = pausedCard.locator('.machine-finish-button[data-open-report-type="finish"]');
assert.equal(await pausedFinishButton.count(), 1, "paused card keeps exactly one finish button");
assert.equal(await pausedFinishButton.isDisabled(), false, "paused card finish button is enabled");
const pausedCloseBefore = calls.closeCommands.length;
await pausedFinishButton.click();
await pausedFinish.waitForFunction(() => document.querySelector("#finishSheet")?.classList.contains("is-open"));
assert.equal(await pausedFinish.evaluate(() => ({ type: activeReportType, host: document.querySelector("#reportForm")?.parentElement?.id, report: document.querySelector("#reportSheet")?.classList.contains("is-open") })).then(v => JSON.stringify(v)),
  JSON.stringify({ type: "finish", host: "finishFormHost", report: false }), "paused finish opens the original finish screen (canonical form, not routine report)");
assert.equal(await pausedFinish.locator("#finishReportedQty").innerText(), "已報 920 件", "paused finish reuses reported quantity");
assert.equal(calls.closeCommands.length, pausedCloseBefore, "opening finish sends no command");
await pausedFinish.locator("#completedQty").fill("950");
await pausedFinish.locator("#defectQty").fill("0");
assert.equal(await pausedFinish.locator("#shortCompletionSection").isVisible(), true, "paused finish below plan shows the #131 short-completion dialog");
assert.match(await pausedFinish.locator("#shortCompletionSection").innerText(), /50/, "paused short-completion prompt shows the plan gap");
await pausedFinish.locator('input[name="shortCompletionReason"][value="MATERIAL_SHORT"]').check();
await pausedFinish.evaluate(operatorId => {
  const list = document.createElement("div");
  list.id = "machtileOperatorList";
  list.innerHTML = `<input type="checkbox" value="${operatorId}" data-mapped="1" checked>`;
  document.body.append(list);
}, id(901));
await pausedFinish.locator('#singleStationReportPanel [data-station-report-preview="A04"]').click();
await pausedFinish.waitForFunction(() => document.querySelector('[data-station-report-confirm="A04"]'));
await pausedFinish.locator('#singleStationReportPanel [data-station-report-confirm="A04"]').dispatchEvent("pointerdown", { pointerType: "mouse", button: 0 });
await pausedFinish.waitForFunction(() => machtileBatchRow("A04").stationReport.close?.phase === "applied", null, { timeout: 10000 });
assert.equal(calls.closeCommands.length, pausedCloseBefore + 1, "paused finish submits exactly one close command");
const pausedClose = calls.closeCommands.at(-1);
assert.equal(pausedClose.p_command_type, "close");
assert.equal(pausedClose.p_machine_code, "A04");
assert.equal(pausedClose.p_expected_order_no, "XX01202604140011");
assert.equal(pausedClose.p_expected_index_sn, 2);
assert.equal(pausedClose.p_expected_simulation_id, "Y011BG35APT0");
assert.deepEqual(pausedClose.p_short_completion, { reason_code: "MATERIAL_SHORT", note: "" }, "paused-card finish sends p_short_completion through the existing close submit");
await pausedFinish.close();
pickStartEnabled = false; assignedPausedA04 = false;
console.log("PASS paused-card finish → short completion → p_short_completion");

// ---- 完工防呆（owner 2026-12-02「完工防呆照建議」）：A05 把暫停誤按成完工 ----
// 實做（已報良品＋這次）＜工單量 → 送出前先問「還差 N 件…還要做請按停工」；改按停工＝不送完工、開停工確認卡；
// 確定完工＝接既有短交完工（沒選原因先擋）；數量足夠不跳；旗標關不跳。
async function openGuardFinishPage(flags) {
  closeShortGuardFlags = flags;
  currentMachine = "A04"; pickStartEnabled = false; assignedPausedA04 = false; finishButtonEnabled = true;
  const guardPage = await context.newPage();
  guardPage.on("pageerror", error => errors.push(`close-short-guard: ${error.message}`));
  await guardPage.goto(base, { waitUntil: "domcontentloaded" });
  await guardPage.waitForFunction(() => document.getElementById("dataSourceLabel")?.textContent.includes("Supabase"));
  await guardPage.waitForFunction(() => state.workOrders?.length && state.machines?.length);
  await guardPage.waitForFunction(() => machtileDeferredLoadsSettled === true, null, { timeout: 15000 });
  await guardPage.evaluate(async () => { machtileAuthState.role = "operator"; await loadFromSupabase({ preserveDepartmentOnFailure: true }); deriveMachines(); renderAll(); });
  return guardPage;
}
async function renderGuardCard(guardPage) {
  await guardPage.evaluate(() => {
    const machine = state.machines.find(item => String(item.code || item.name).toUpperCase() === "A04") || state.machines[0];
    // 卡片「停工」鍵要有舊 MES 道次（派工橋同步的工序都有）；這個 fixture 的工單列沒帶，補上第 2 道
    state.workOrders[0].stationStep = state.workOrders[0].stationStep || 2;
    machine.order = state.workOrders[0];
    state.assignedCardOrders = [state.workOrders[0]];
    document.querySelector("#workOrderGrid").innerHTML = renderMachineCard(machine);
  });
}
async function openGuardFinish(guardPage, total) {
  await renderGuardCard(guardPage);
  await guardPage.locator('#workOrderGrid .machine-finish-button[data-report-machine="A04"]').first().click();
  await guardPage.waitForFunction(() => document.querySelector("#finishSheet")?.classList.contains("is-open"));
  await guardPage.waitForFunction(() => document.querySelector("#completedQty")?.value === "920");
  await guardPage.evaluate(operatorId => {
    document.getElementById("machtileOperatorList")?.remove();
    const list = document.createElement("div");
    list.id = "machtileOperatorList";
    list.innerHTML = `<input type="checkbox" value="${operatorId}" data-mapped="1" checked>`;
    document.body.append(list);
  }, id(901));
  await guardPage.locator("#completedQty").fill(String(total));
  await guardPage.locator("#defectQty").fill("0");
  await guardPage.waitForFunction(() => document.querySelector('#singleStationReportPanel [data-station-report-preview="A04"]'));
}
async function resetGuardFinish(guardPage) {
  await guardPage.evaluate(() => {
    const flow = machtileStationReportState(machtileBatchRow("A04"));
    Object.assign(flow, { phase: "idle", result: null, preview: null, args: null, error: "", close: null, singleReport: null });
    if (typeof machtileStationCmdCloseSheet === "function") machtileStationCmdCloseSheet();
    document.getElementById("machtileStationCmdSheet")?.remove();
    if (document.querySelector("#finishSheet")?.classList.contains("is-open")) closeReport();
  });
}
const guardDialog = "#machtileCloseShortGuard";
const guardWriteCount = () => calls.commands.length + calls.reports.length + calls.closeCommands.length;

// (1) 短少 → 跳確認；(2) 改按停工 → 完工畫面關掉、開停工確認卡、零寫入
const guardOn = await openGuardFinishPage('enableCloseShortGuard:true,closeShortGuardMachines:["A04"],');
assert.equal(await guardOn.evaluate(() => machtileCloseShortGuardEnabled("A04")), true, "flag on enables the guard for A04");
assert.equal(await guardOn.evaluate(() => machtileCloseShortGuardEnabled("A05")), false, "machine not listed stays off");
assert.deepEqual(await guardOn.evaluate(() => {
  const saved = config.closeShortGuardMachines;
  config.closeShortGuardMachines = ["A05", "B03", "B04", "B05", "B06"];
  const out = Object.fromEntries(["A04", "A05", "B01", "B02", "B03", "B04", "B05", "B06"].map(code => [code, machtileCloseShortGuardEnabled(code)]));
  config.closeShortGuardMachines = saved;
  return out;
}), { A04: false, A05: true, B01: false, B02: false, B03: true, B04: true, B05: true, B06: true }, "production list enables B03-B06 only (not HMC B01/B02)");
// B 機前道只做 552 / 工單量 1000：只問一次，確定完工後不再重問，原因選好可送
assert.deepEqual(await guardOn.evaluate(() => {
  const c = MachTileCloseShortGuardCore;
  const first = c.decide({ reportType: "finish", planned: 1000, total: 552 });
  const afterAck = c.decide({ reportType: "finish", planned: 1000, total: 552, acked: true, shortCompletionEnabled: true });
  const withReason = c.decide({ reportType: "finish", planned: 1000, total: 552, acked: true, reasonSelected: true, shortCompletionEnabled: true });
  return [first.action, first.gap, afterAck.action, withReason.action];
}), ["ask", 448, "need_reason", "proceed"], "552/1000 asks once, then reason, then submit");
await openGuardFinish(guardOn, 950);
let guardWrites = guardWriteCount();
await guardOn.locator("#reportForm .submit-report").click();
await guardOn.locator(guardDialog).waitFor();
assert.equal(await guardOn.locator(`${guardDialog} [data-close-short-guard-title]`).innerText(), "這張還有 50 件沒做完", "short finish asks with the plan gap");
assert.match(await guardOn.locator(`${guardDialog} [data-close-short-guard-body]`).innerText(), /別台不能接手/);
assert.equal(await guardOn.locator(`${guardDialog} [data-close-short-guard-choice="stop"]`).innerText(), "只停工");
assert.equal(await guardOn.locator(`${guardDialog} [data-close-short-guard-choice="finish"]`).innerText(), "確定完工");
assert.equal(guardWriteCount(), guardWrites, "guard dialog shows before any command or report");
await guardOn.locator(`${guardDialog} [data-close-short-guard-choice="stop"]`).click();
await guardOn.waitForFunction(() => !document.querySelector("#finishSheet")?.classList.contains("is-open"));
await guardOn.locator("#machtileStationCmdSheet").waitFor({ timeout: 5000 });
assert.equal(await guardOn.evaluate(() => machtileStationCmd.sheet?.type), "stop", "改按停工 opens the same stop confirmation as the card stop button");
assert.equal(await guardOn.locator(guardDialog).count(), 0, "guard dialog is gone after choosing stop");
await guardOn.waitForTimeout(300);
assert.equal(guardWriteCount(), guardWrites, "改按停工 sends no finish, report or close");
console.log("PASS close-short guard: short → dialog; 改按停工 → stop sheet, zero writes");
await resetGuardFinish(guardOn);

// (3) 數量足夠 → 不跳，照原流程預覽
await openGuardFinish(guardOn, 1000);
guardWrites = calls.commands.length;
await guardOn.locator('#singleStationReportPanel [data-station-report-preview="A04"]').click();
await guardOn.waitForFunction(() => document.querySelector('#singleStationReportPanel [data-station-report-confirm="A04"]'));
assert.equal(await guardOn.locator(guardDialog).count(), 0, "enough quantity never shows the guard");
assert.equal(calls.commands.length, guardWrites + 1, "enough quantity previews normally");
console.log("PASS close-short guard: enough quantity → no dialog");
await resetGuardFinish(guardOn);

// (5) 背景預覽後長按送出（final 階段）也要問；返回＝不送；確定完工沒原因＝退回重新預覽
await openGuardFinish(guardOn, 950);
await guardOn.evaluate(() => { config.enableCloseShortGuard = false; });
await guardOn.locator('#singleStationReportPanel [data-station-report-preview="A04"]').click();
await guardOn.waitForFunction(() => document.querySelector('#singleStationReportPanel [data-station-report-confirm="A04"]'));
await guardOn.evaluate(() => { config.enableCloseShortGuard = true; });
guardWrites = guardWriteCount();
await guardOn.locator('#singleStationReportPanel [data-station-report-confirm="A04"]').dispatchEvent("pointerdown", { pointerType: "mouse", button: 0 });
await guardOn.locator(guardDialog).waitFor({ timeout: 5000 });
await guardOn.locator(`${guardDialog} [data-close-short-guard-choice="cancel"]`).click();
await guardOn.waitForTimeout(300);
assert.equal(guardWriteCount(), guardWrites, "final-stage guard cancel sends nothing");
await guardOn.locator('#singleStationReportPanel [data-station-report-confirm="A04"]').dispatchEvent("pointerdown", { pointerType: "mouse", button: 0 });
await guardOn.locator(guardDialog).waitFor({ timeout: 5000 });
await guardOn.locator(`${guardDialog} [data-close-short-guard-choice="finish"]`).click();
await guardOn.waitForFunction(() => machtileBatchRow("A04").stationReport.phase === "blocked");
assert.match(await guardOn.evaluate(() => machtileBatchRow("A04").stationReport.error), /請選短交原因/, "final-stage 確定完工 without reason asks for the short reason and drops the preview");
assert.equal(guardWriteCount(), guardWrites, "final-stage need-reason sends nothing");
console.log("PASS close-short guard: final (after background preview) asks too; cancel / need-reason send nothing");
await resetGuardFinish(guardOn);

// (5) P2 回歸：A 單選了短交原因 → 關掉 → 再開另一張（新畫面）不足量 → 不可沿用舊原因，必須再跳確認
await openGuardFinish(guardOn, 950);
guardWrites = guardWriteCount();
await guardOn.locator('#singleStationReportPanel [data-station-report-preview="A04"]').click();
await guardOn.locator(guardDialog).waitFor();
await guardOn.locator(`${guardDialog} [data-close-short-guard-choice="finish"]`).click();
await guardOn.waitForFunction(() => document.querySelector("#reportSubmitError")?.textContent.includes("請選短交原因"));
await guardOn.locator('input[name="shortCompletionReason"][value="SCRAP"]').check();
assert.equal(await guardOn.evaluate(() => machtileCloseShortGuardReasonSelected(selectedOrder)), true, "reason chosen on this sheet counts");
assert.equal(await guardOn.evaluate(() => { const o = { ...selectedOrder, processId: "other-process" }; return machtileCloseShortGuardReasonSelected(o); }), false, "a different process does not inherit the reason");
await guardOn.locator('input[name="shortCompletionReason"][value="SCRAP"]').check();
await resetGuardFinish(guardOn);
await openGuardFinish(guardOn, 950);
assert.equal(await guardOn.evaluate(() => machtileCloseShortGuardReasonSelected(selectedOrder)), false, "new sheet does not inherit the previous order's reason");
guardWrites = guardWriteCount();
await guardOn.locator('#singleStationReportPanel [data-station-report-preview="A04"]').click();
await guardOn.locator(guardDialog).waitFor();
assert.equal(guardWriteCount(), guardWrites, "second order is asked again before any write");
await guardOn.locator(`${guardDialog} [data-close-short-guard-choice="cancel"]`).click();
await resetGuardFinish(guardOn);
console.log("PASS close-short guard: reason chosen on order A does not bypass the guard on the next sheet");
// (4) 確定完工 → 接既有短交完工：沒選原因先擋；選原因後同一數量不重問 → close 帶 p_short_completion
await openGuardFinish(guardOn, 950);
guardWrites = guardWriteCount();
await guardOn.locator('#singleStationReportPanel [data-station-report-preview="A04"]').click();
await guardOn.locator(guardDialog).waitFor();
await guardOn.locator(`${guardDialog} [data-close-short-guard-choice="finish"]`).click();
await guardOn.waitForFunction(() => document.querySelector("#reportSubmitError")?.textContent.includes("請選短交原因"));
assert.equal(await guardOn.locator("#shortCompletionSection").isVisible(), true, "確定完工 leads to the existing short-completion reasons");
assert.equal(guardWriteCount(), guardWrites, "確定完工 without a reason sends nothing");
await guardOn.locator('input[name="shortCompletionReason"][value="MATERIAL_SHORT"]').check();
const guardCloseBefore = calls.closeCommands.length;
await guardOn.locator('#singleStationReportPanel [data-station-report-preview="A04"]').click();
await guardOn.waitForFunction(() => document.querySelector('#singleStationReportPanel [data-station-report-confirm="A04"]'));
assert.equal(await guardOn.locator(guardDialog).count(), 0, "after 確定完工 + reason the same quantity is not asked again");
await guardOn.locator('#singleStationReportPanel [data-station-report-confirm="A04"]').dispatchEvent("pointerdown", { pointerType: "mouse", button: 0 });
await guardOn.waitForFunction(() => machtileBatchRow("A04").stationReport.close?.phase === "applied", null, { timeout: 10000 });
assert.equal(await guardOn.locator(guardDialog).count(), 0, "final send after acknowledgement does not ask again");
assert.equal(calls.closeCommands.length, guardCloseBefore + 1, "確定完工 + reason closes exactly once");
assert.deepEqual(calls.closeCommands.at(-1).p_short_completion, { reason_code: "MATERIAL_SHORT", note: "" }, "確定完工 goes through the existing short completion payload");
console.log("PASS close-short guard: 確定完工 → short-completion reason → close with p_short_completion");
// 越南文：每個防呆字串都有翻譯
const guardViText = await guardOn.evaluate(() => {
  const before = document.documentElement.lang;
  MachTileI18n.setLanguage("vi");
  const texts = Object.values(MachTileCloseShortGuardCore.KEYS).map(key => machtileTranslate(key, { quantity: 50 }));
  MachTileI18n.setLanguage(before && before.startsWith("vi") ? "vi" : "zh-Hant");
  return texts;
});
assert.ok(guardViText.every(text => text && !/[一-鿿]/.test(text)), `guard texts translated to Vietnamese: ${guardViText.join(" | ")}`);
await guardOn.close();

// (6) 旗標關 → 不跳（短少照舊直接預覽）
const guardOff = await openGuardFinishPage("");
await openGuardFinish(guardOff, 950);
guardWrites = calls.commands.length;
await guardOff.locator('#singleStationReportPanel [data-station-report-preview="A04"]').click();
await guardOff.waitForFunction(() => document.querySelector('#singleStationReportPanel [data-station-report-confirm="A04"]'));
assert.equal(await guardOff.locator(guardDialog).count(), 0, "flag off never shows the guard");
assert.equal(calls.commands.length, guardWrites + 1, "flag off short finish previews exactly as before");
await resetGuardFinish(guardOff);
await guardOff.close();
closeShortGuardFlags = "";
console.log("PASS close-short guard: flag off → no dialog (unchanged)");

currentMachine = "A04"; guardEnabled = false;
const disabledGuard = await context.newPage();
await disabledGuard.goto(base, { waitUntil: "domcontentloaded" });
await disabledGuard.waitForFunction(() => document.getElementById("dataSourceLabel")?.textContent.includes("Supabase"));
await disabledGuard.locator("[data-open-report]:visible").first().click();
await disabledGuard.locator('#reportForm [data-report-type="noon"]').click();
await disabledGuard.waitForFunction(() => !document.querySelector("#reportForm .submit-report").hidden);
assert.equal(await disabledGuard.locator("#reportForm .submit-report").isVisible(), true, "loaded runtime kill switch restores legacy submit");
await disabledGuard.close();

guardEnabled = true; finalSubmitFails = true; reconciledCommand = null;
const reconcile = await context.newPage();
await reconcile.goto(base, { waitUntil: "domcontentloaded" });
await reconcile.waitForFunction(() => document.getElementById("dataSourceLabel")?.textContent.includes("Supabase"));
await reconcile.evaluate(() => { machtileAuthState.role = "admin"; });
await reconcile.locator("[data-open-report]:visible").first().click();
await reconcile.locator('#reportForm [data-report-type="noon"]').click();
await reconcile.locator("#completedQty").fill("958");
await reconcile.waitForFunction(() => document.querySelector("[data-simple-report-defect]"));
await reconcile.locator("[data-simple-report-defect]").check();
await reconcile.locator("#defectQty").fill("2");
await reconcile.waitForFunction(() => document.querySelector('[data-station-report-preview="A04"]'));
await reconcile.locator("[data-station-report-tech] > summary").click();
await reconcile.locator('[data-station-report-reason="A04"]').selectOption("尺寸不良");
await reconcile.locator('[data-station-report-preview="A04"]').click();
await reconcile.waitForFunction(() => document.querySelector('[data-station-report-confirm="A04"]'));
const reconcileConfirm = reconcile.locator('#singleStationReportPanel [data-station-report-confirm="A04"]');
await reconcileConfirm.dispatchEvent("pointerdown", { pointerType: "mouse", button: 0 });
await reconcile.waitForFunction(() => document.querySelector('#stationReportBackgroundStatus.is-error:not([hidden])'), null, { timeout: 5000 });
assert.match(await reconcile.locator("#stationReportBackgroundStatus").innerText(), /套用結果尚未確認|response lost|請勿重送/, "background failure remains as a visible red persistent warning");
assert.equal(await reconcile.locator("[data-station-report-background-dismiss]").innerText(), "知道了", "background failure offers an explicit dismiss action");
await reconcile.locator("[data-station-report-background-dismiss]").click();
assert.equal(await reconcile.locator("#stationReportBackgroundStatus").isHidden(), true, "知道了 closes the persistent red warning");
const reconcileReportsBefore = calls.reports.length;
const reconcileCommandsBefore = calls.commands.length;
await reconcile.evaluate(() => machtileStationReportReconcile("A04"));
await reconcile.waitForFunction(() => machtileBatchRow("A04").stationProductionReportUuid === machtileBatchRow("A04").stationReport.args.p_command_uuid);
assert.equal(calls.commands.length, reconcileCommandsBefore, "reconcile reads by UUID without resending command");
assert.equal(calls.reports.length, reconcileReportsBefore + 1, "reconcile applied records production_reports once");
const reconcileUuid = reconciledCommand.command_uuid;
assert.equal(calls.reports.at(-1).report_uuid, reconcileUuid);
await reconcile.evaluate(() => machtileStationReportReconcile("A04"));
assert.equal(calls.reports.length, reconcileReportsBefore + 1, "repeated reconcile with same command_uuid stays idempotent");
await reconcile.close();
finalSubmitFails = false;

// Flag OFF + Factory asks for a receipt (real previewed/allowed:false shape): no dialog, behaviour unchanged.
outsourceReceiptEnabled = false; outsourceReceiptRequired = true; reconciledCommand = null;
async function openReceiptPage() {
  const receiptPage = await context.newPage();
  receiptPage.on("pageerror", error => errors.push(error.message));
  await receiptPage.goto(base, { waitUntil: "domcontentloaded" });
  await receiptPage.waitForFunction(() => document.getElementById("dataSourceLabel")?.textContent.includes("Supabase"));
  await receiptPage.evaluate(() => { machtileAuthState.role = "admin"; });
  await receiptPage.locator("[data-open-report]:visible").first().click();
  await receiptPage.locator('#reportForm [data-report-type="noon"]').click();
  await receiptPage.locator("#completedQty").fill("958");
  // 有不良品 is unchecked in the simple view, so the defect field stays 0 and hidden.
  await receiptPage.evaluate(operatorId => {
    const list = document.createElement("div"); list.id = "machtileOperatorList";
    list.innerHTML = `<input type="checkbox" value="${operatorId}" data-mapped="1" checked>`; document.body.append(list);
  }, id(901));
  await receiptPage.waitForFunction(() => document.querySelector('[data-station-report-preview="A04"]'));
  await receiptPage.locator("[data-station-report-tech] > summary").click();
  return receiptPage;
}
const holdConfirm = async (receiptPage) => {
  await receiptPage.locator('#singleStationReportPanel [data-station-report-confirm="A04"]').dispatchEvent("pointerdown", { pointerType: "mouse", button: 0 });
};
const flagOff = await openReceiptPage();
const flagOffBefore = calls.commands.length;
await flagOff.locator('[data-station-report-preview="A04"]').click();
await flagOff.waitForFunction(() => document.querySelector("#singleStationReportPanel")?.textContent.includes("預覽被擋下"));
await flagOff.waitForTimeout(300);
assert.equal(await flagOff.locator("#machtileOutsourceReceiptDialog").count(), 0, "flag off: real receipt preview never opens the dialog");
assert.equal(calls.commands.length, flagOffBefore + 1, "flag off: exactly one preview, nothing re-sent");
assert.equal("p_previous_outsource_receipt_qty" in calls.commands[flagOffBefore], false, "flag off: preview RPC body has no receipt keys");
assert.equal(await flagOff.locator('[data-station-report-confirm="A04"]').count(), 0, "flag off: blocked preview offers no confirm");
await flagOff.close();

// Flag ON, real preview shape → material dialog → preview with receipt → final carries qty+fingerprint once.
outsourceReceiptEnabled = true; outsourceReceiptRequired = true; receiptFingerprint = "a".repeat(64); reconciledCommand = null;
const receiptDialog = await openReceiptPage();
const receiptCallsBefore = calls.commands.length;
const receiptReportsBefore = calls.reports.length;
await receiptDialog.locator("#reportForm .submit-report").click();
await receiptDialog.waitForSelector("#machtileOutsourceReceiptDialog", { timeout: 5000 }).catch(() => null);
assert.equal(await receiptDialog.locator("#machtileOutsourceReceiptDialog").count(), 1,
  `receipt dialog missing; calls=${JSON.stringify(calls.commands.slice(receiptCallsBefore))}; errors=${JSON.stringify(errors)}; panel=${await receiptDialog.locator("#singleStationReportPanel").innerText()}`);
assert.equal(calls.commands[receiptCallsBefore].p_previous_outsource_receipt_qty, null, "first preview sends receipt qty NULL");
assert.equal(calls.commands[receiptCallsBefore].p_expected_doc4_fingerprint, null, "first preview sends fingerprint NULL");
assert.match(await receiptDialog.locator("#outsourceReceiptTitle").innerText(), /上一道『素材外包（路線甲廠）』的素材 12 件收到了嗎？/);
assert.equal(await receiptDialog.locator("[data-outsource-receipt-qty]").count(), 0, "material confirmation has no quantity input");
assert.match(await receiptDialog.locator(".outsource-receipt-doc4").innerText(), /D4-20261031-01/, "doc4 numbers come from previous_outsource_doc4_numbers");
await receiptDialog.locator("[data-outsource-receipt-confirm]").click();
// 2026-12-15 owner：「收到了」＝收貨＋報工一次送出，不再停在「長按確認」。
await receiptDialog.waitForFunction(() => document.querySelector("#stationReportBackgroundStatus")?.textContent.includes("工廠已完成寫入"), null, { timeout: 5000 });
assert.equal(calls.commands[receiptCallsBefore + 1].p_preview, true);
assert.equal(calls.commands[receiptCallsBefore + 1].p_previous_outsource_receipt_qty, 12, "material confirmation submits required qty exactly");
assert.equal(calls.commands[receiptCallsBefore + 1].p_expected_doc4_fingerprint, "a".repeat(64), "fingerprint is returned verbatim");
assert.notEqual(calls.commands[receiptCallsBefore + 1].p_command_uuid, calls.commands[receiptCallsBefore].p_command_uuid);
const receiptFinals = calls.commands.slice(receiptCallsBefore).filter(command => !command.p_preview);
assert.equal(receiptFinals.length, 1, "exactly one final command");
assert.equal(receiptFinals[0].p_previous_outsource_receipt_qty, 12, "final carries the confirmed receipt qty");
assert.equal(receiptFinals[0].p_expected_doc4_fingerprint, "a".repeat(64), "final carries the confirmed fingerprint");
assert.equal(await receiptDialog.locator("#machtileOutsourceReceiptDialog").count(), 0, "operator is not asked a second time");
assert.equal(calls.reports.length, receiptReportsBefore + 1, "applied final records production_reports once");
assert.equal(calls.reports.at(-1).report_uuid, receiptFinals[0].p_command_uuid);
await receiptDialog.close();

// Final rejected STALE → fresh preview (receipt NULL) → dialog again → preview with new fingerprint →
// final re-sent with a NEW uuid; App production_reports uses the applied command uuid.
outsourceReceiptRequired = true; receiptFingerprint = "a".repeat(64); finalStaleOnce = true;
const stale = await openReceiptPage();
const staleBefore = calls.commands.length;
const staleReportsBefore = calls.reports.length;
await stale.locator("#reportForm .submit-report").click();
await stale.waitForSelector("#machtileOutsourceReceiptDialog", { timeout: 5000 });
await stale.locator("[data-outsource-receipt-confirm]").click();
await stale.waitForSelector("#machtileOutsourceReceiptDialog", { state: "detached", timeout: 5000 });
await stale.waitForSelector("#machtileOutsourceReceiptDialog", { timeout: 5000 });
const staleSent = calls.commands.slice(staleBefore);
assert.equal(staleSent.length, 4, `preview, receipt preview, stale final, fresh preview: ${JSON.stringify(staleSent.map(c => [c.p_preview, c.p_previous_outsource_receipt_qty]))}`);
assert.equal(staleSent[2].p_preview, false);
assert.equal(staleSent[3].p_preview, true, "STALE final re-runs a fresh PREVIEW");
assert.equal(staleSent[3].p_previous_outsource_receipt_qty, null, "fresh preview sends receipt NULL");
assert.equal(staleSent[3].p_expected_doc4_fingerprint, null);
assert.equal(staleSent[3].p_client_guard_snapshot, null, "fresh preview has no stale client snapshot");
assert.equal(await stale.locator("#machtileOutsourceReceiptDialog").count(), 1, "dialog shown again after STALE");
await stale.locator("[data-outsource-receipt-confirm]").click();
await stale.waitForFunction(() => document.querySelector("#stationReportBackgroundStatus")?.textContent.includes("工廠已完成寫入"), null, { timeout: 5000 });
const staleAll = calls.commands.slice(staleBefore);
assert.equal(staleAll.length, 6, "then receipt preview + final re-send");
assert.equal(staleAll[4].p_preview, true);
assert.equal(staleAll[4].p_expected_doc4_fingerprint, "e".repeat(64), "re-confirmed against the new fingerprint");
assert.equal(staleAll[5].p_preview, false);
assert.equal(staleAll[5].p_previous_outsource_receipt_qty, 12);
assert.equal(staleAll[5].p_expected_doc4_fingerprint, "e".repeat(64));
assert.notEqual(staleAll[5].p_command_uuid, staleAll[2].p_command_uuid, "re-sent final uses a new uuid");
assert.equal(staleAll[5].p_client_guard_snapshot.preview_command_uuid, staleAll[4].p_command_uuid, "re-sent final binds the fresh preview");
assert.equal(calls.reports.length, staleReportsBefore + 1, "only the applied final is recorded");
assert.equal(calls.reports.at(-1).report_uuid, staleAll[5].p_command_uuid, "recorded report uuid = applied command uuid");
assert.equal(calls.reports.at(-1).report_payload.station_command_uuid, staleAll[5].p_command_uuid);
assert.equal(await stale.evaluate(() => machtileBatchRow("A04").stationReport.args.p_command_uuid), staleAll[5].p_command_uuid);
await stale.close();

// Final rejected REQUIRED (real failure_detail shape) → count dialog → final re-submit; record uses the new uuid.
outsourceReceiptRequired = false; finalRequiredOnce = true;
const finalAsk = await openReceiptPage();
const finalAskBefore = calls.commands.length;
const finalAskReportsBefore = calls.reports.length;
await finalAsk.locator('[data-station-report-preview="A04"]').click();
await finalAsk.waitForFunction(() => document.querySelector('[data-station-report-confirm="A04"]'));
assert.equal(await finalAsk.locator("#machtileOutsourceReceiptDialog").count(), 0);
await holdConfirm(finalAsk);
await finalAsk.waitForSelector("#machtileOutsourceReceiptDialog", { timeout: 5000 });
assert.match(await finalAsk.locator("#outsourceReceiptTitle").innerText(), /上一道『研磨（丙廠）』委外回來幾件？/);
await finalAsk.locator("[data-outsource-receipt-qty]").fill("5");
await finalAsk.locator("[data-outsource-receipt-confirm]").click();
await finalAsk.waitForFunction(() => document.querySelector("#stationReportBackgroundStatus")?.textContent.includes("工廠已完成寫入"), null, { timeout: 5000 });
const finalAskSent = calls.commands.slice(finalAskBefore).filter(command => !command.p_preview);
assert.equal(finalAskSent.length, 2);
assert.equal(finalAskSent[1].p_previous_outsource_receipt_qty, 5);
assert.equal(finalAskSent[1].p_expected_doc4_fingerprint, "f".repeat(64));
assert.equal(calls.reports.length, finalAskReportsBefore + 1);
assert.equal(calls.reports.at(-1).report_uuid, finalAskSent[1].p_command_uuid, "recorded report uuid = applied (re-submitted) command uuid");
assert.notEqual(calls.reports.at(-1).report_uuid, finalAskSent[0].p_command_uuid);
await finalAsk.close();

// F6: replacing an open dialog settles the earlier promise instead of leaving it pending.
const superseded = await context.newPage();
await superseded.goto(base, { waitUntil: "domcontentloaded" });
await superseded.waitForFunction(() => typeof machtileAskOutsourceReceipt === "function");
const supersededResult = await superseded.evaluate(async () => {
  const snapshot = { receiptMode: "count", receiptRequiredQty: 3, unconfirmedQty: 3, previousStepName: "", doc4Numbers: [], expectedDoc4Fingerprint: "c".repeat(64), receiptSteps: [] };
  const first = machtileAskOutsourceReceipt(snapshot);
  const second = machtileAskOutsourceReceipt(snapshot);
  const firstValue = await Promise.race([first, new Promise(resolve => setTimeout(() => resolve("pending"), 500))]);
  const count = document.querySelectorAll("#machtileOutsourceReceiptDialog").length;
  document.querySelector("[data-outsource-receipt-cancel]").click();
  return { first: firstValue, second: await second, count };
});
assert.deepEqual(supersededResult, { first: { superseded: true }, second: null, count: 1 });
await superseded.close();
outsourceReceiptEnabled = false; finalStaleOnce = false; finalRequiredOnce = false;
const countDialog = await context.newPage();
await countDialog.goto(base, { waitUntil: "domcontentloaded" });
await countDialog.evaluate(() => { void machtileAskOutsourceReceipt({ receiptMode: "count", receiptRequiredQty: 6, unconfirmedQty: 6,
  previousStepName: "", doc4Numbers: [], expectedDoc4Fingerprint: "b".repeat(64), receiptSteps: [
    { indexSn: 1, processName: "熱處理", vendorName: "乙廠", unconfirmedQty: 6 },
    { indexSn: 2, processName: "研磨", vendorName: "丙廠", unconfirmedQty: 6 },
  ] }); });
assert.match(await countDialog.locator("#outsourceReceiptTitle").innerText(), /上一道『研磨（丙廠）』委外回來幾件？/);
assert.equal(await countDialog.locator("[data-outsource-receipt-qty]").inputValue(), "6");
assert.match(await countDialog.locator(".outsource-receipt-note").innerText(), /連續 2 道委外，每一道都會收這個數量/);
await countDialog.locator("[data-outsource-receipt-cancel]").click();
await countDialog.close();
console.log("PASS material/count outsource receipt dialogs → preview success");


// ---- 單台報工簡化（owner 2026-10-31「單台報工簡化 照圖做」）：作業員畫面 ----
const implShots = path.join(shots, "impl-final");
await mkdir(implShots, { recursive: true });
currentMachine = "A04"; guardFails = false; guardEnabled = true; outsourceReceiptEnabled = false; outsourceReceiptRequired = false;
finalStaleOnce = false; finalRequiredOnce = false; finalSubmitFails = false; reconciledCommand = null; starterUserId = id(902);
async function openOperatorPage() {
  const op = await context.newPage();
  // L-195：假雲端查不到指令編號，前面分頁留下的「待補紀錄」會一直背景查詢，干擾「完全沒有請求」的檢查
  await op.addInitScript(() => localStorage.removeItem("machtile.stationReportRecords.v1"));
  op.on("pageerror", error => errors.push(error.message));
  await op.setViewportSize({ width: 800, height: 1200 });
  await op.goto(base, { waitUntil: "domcontentloaded" });
  await op.waitForFunction(() => document.getElementById("dataSourceLabel")?.textContent.includes("Supabase"));
  await op.evaluate(() => { machtileAuthState.role = "operator"; });
  await op.locator("[data-open-report]:visible").first().click();
  await op.locator('#reportForm [data-report-type="noon"]').click();
  await op.waitForFunction(() => document.querySelector("#reportForm.is-simple-report") && machtileSingleStationReportState.starterLoaded);
  // Strict-mode 操作人員 section stand-in (dev-nologin never renders it): two mapped people, none pre-checked.
  await op.evaluate(([a, b]) => {
    const section = document.createElement("section");
    section.id = "machtileOperatorSection";
    section.className = "report-section";
    section.innerHTML = `<div class="report-section-head"><strong>操作人員</strong></div><div class="checklist-card" id="machtileOperatorList"><label><input type="checkbox" value="${a}" data-mapped="1"> 試點員</label><label><input type="checkbox" value="${b}" data-mapped="1"> 陳柏叡</label></div>`;
    const form = document.getElementById("reportForm");
    form.insertBefore(section, form.querySelector('label[for="reportNote"]'));
    machtileApplySimpleReportChrome();
  }, [id(901), id(902)]);
  await op.locator("#completedQty").fill("958");
  return op;
}
const sheetShot = async (op, name) => {
  await op.evaluate(() => { const layout = document.querySelector("#reportSheet .report-layout"); if (layout) layout.scrollTop = 0; });
  await op.locator("#reportSheet .report-panel").screenshot({ path: path.join(implShots, name) });
};

// APP batch 2：停打 800ms 背景預覽；只保留最新 fingerprint，按送出只再送 final；旗標關維持舊流程。
// 電腦忙時 1.1 秒不一定夠：先等到出現第一筆，再照原本的時間等，確認沒有第二筆。
const waitFirstPreview = async (op, from) => {
  for (let i = 0; i < 80 && !calls.commands.slice(from).some(c => c.p_preview); i++) await op.waitForTimeout(100);
  await op.waitForTimeout(1100);
};
const bg = await openOperatorPage();
await bg.evaluate(() => { config.reportBackgroundPreviewEnabled = true; });
const bgBusyAt = calls.commands.length;
await bg.evaluate(() => { machtileStationCmd.pending.A04 = { commandType: "start" }; });
await bg.locator("#completedQty").fill("958");
await bg.waitForTimeout(1100);
assert.equal(calls.commands.length, bgBusyAt, "background preview waits while this tablet has another command pending for the machine");
await bg.evaluate(() => { delete machtileStationCmd.pending.A04; });
const bgBefore = calls.commands.length;
await bg.locator("#completedQty").fill("959");
await waitFirstPreview(bg, bgBefore);
assert.equal(calls.commands.slice(bgBefore).filter(c => c.p_preview).length, 1, "background typing debounce sends exactly one preview");
await bg.locator("#completedQty").fill("959");
await bg.waitForTimeout(100);
await bg.locator("#completedQty").fill("960");
const bgChangedAt = calls.commands.length;
  await waitFirstPreview(bg, bgChangedAt);
  assert.equal(calls.commands.slice(bgChangedAt).filter(c => c.p_preview).length, 1, "changed value discards/queues stale work and previews only the latest value");
  const bgCappedAt = calls.commands.length;
  await bg.locator("#completedQty").fill("961");
  await bg.waitForTimeout(1100);
  assert.equal(calls.commands.length, bgCappedAt, "a report form sends at most two background previews");
  const bgSubmitAt = calls.commands.length;
  await bg.locator("#reportForm .submit-report").click();
  await bg.waitForFunction(() => document.querySelector("#stationReportBackgroundStatus")?.textContent.includes("工廠已完成寫入"), null, { timeout: 8000 });
  assert.deepEqual(calls.commands.slice(bgSubmitAt).map(c => c.p_preview), [true, false], "after the background cap, submit performs the current preview and final");
await bg.close();

// M3：背景預覽不得清掉既有的「請勿重送」或 submit-path blocked guard。
const bgGuard = await openOperatorPage();
await bgGuard.evaluate(() => {
  config.reportBackgroundPreviewEnabled = true;
  const flow = machtileStationReportState(machtileBatchRow("A04"));
  flow.phase = "blocked";
  flow.args = { p_command_uuid: "guard-submit-uuid" };
  flow.error = "舊 MES 已套用但 App 後續紀錄失敗：請勿重送數量";
  machtileRenderStationReportSurfaces();
});
const guardCallsAt = calls.commands.length;
await bgGuard.locator("#completedQty").fill("962");
await bgGuard.waitForTimeout(1100);
assert.equal(calls.commands.length, guardCallsAt, "background preview does not run over an existing do-not-resend guard");
assert.deepEqual(await bgGuard.evaluate(() => { const f = machtileStationReportState(machtileBatchRow("A04")); return [f.phase, f.args?.p_command_uuid, f.error]; }),
  ["blocked", "guard-submit-uuid", "舊 MES 已套用但 App 後續紀錄失敗：請勿重送數量"], "retyping preserves the existing submit-path warning and args");
await bgGuard.close();

// L1：背景 await 期間關閉／切到完工，舊 noon run 必須失去 owner，不能走 zero-finish 真實寫入。
const bgOwner = await openOperatorPage();
await bgOwner.evaluate(() => {
  config.reportBackgroundPreviewEnabled = true;
  window.__savedHasPendingReport = machtileHasPendingReport;
  window.__pendingGate = new Promise((resolve) => { window.__releasePendingGate = resolve; });
  machtileHasPendingReport = async () => window.__pendingGate;
  const fingerprint = machtileBackgroundPreviewFingerprint();
  window.__staleBackgroundRun = machtileRunBackgroundPreview(fingerprint);
});
await bgOwner.waitForTimeout(100);
const ownerWritesAt = calls.reports.length + calls.closeCommands.length;
await bgOwner.evaluate(() => closeReport());
await bgOwner.evaluate(() => {
  const machine = state.machines.find(item => String(item.code || item.name).toUpperCase() === "A04") || state.machines[0];
  machine.order = state.workOrders[0];
  state.assignedCardOrders = [state.workOrders[0]];
  document.querySelector("#workOrderGrid").innerHTML = renderMachineCard(machine);
});
await bgOwner.locator('[data-open-report-type="finish"]:visible').click();
await bgOwner.waitForFunction(() => document.querySelector("#completedQty")?.value === "920");
await bgOwner.locator("#completedQty").fill("920");
await bgOwner.evaluate(() => {
  window.__zeroFinishBranchEntries = 0;
  window.__savedRefreshReportTotalState = machtileRefreshReportTotalState;
  machtileRefreshReportTotalState = (...args) => { window.__zeroFinishBranchEntries += 1; return window.__savedRefreshReportTotalState(...args); };
  window.__releasePendingGate(false);
});
await bgOwner.evaluate(async () => { await window.__staleBackgroundRun; machtileHasPendingReport = window.__savedHasPendingReport; });
assert.equal(await bgOwner.evaluate(() => window.__zeroFinishBranchEntries), 0, "stale noon background run never enters the zero-finish branch after the real card opens finish");
assert.equal(calls.reports.length + calls.closeCommands.length, ownerWritesAt, "stale background run cannot reach zero-finish real writes without a submit tap");
await bgOwner.close();

const bgOff = await openOperatorPage();
await bgOff.evaluate(() => {
  config.reportBackgroundPreviewEnabled = false;
  clearTimeout(machtileBackgroundPreview.timer);
  machtileInvalidateBackgroundPreview();
});
const bgOffAt = calls.commands.length;
await bgOff.locator("#completedQty").fill("959");
await bgOff.waitForTimeout(1100);
assert.equal(calls.commands.length, bgOffAt, "background preview flag off preserves old no-preview-before-submit behavior");
await bgOff.close();

// ① 一般報工：沒有智慧報工字樣、一行摘要、大總數、良品提示、報工人＝開工的人、一顆送出鈕
const op = await openOperatorPage();
const formText = await op.locator("#reportForm").innerText();
assert.doesNotMatch(formText, /智慧報工|套用端預覽|送出前會先由套用端|guard|先預覽，不寫入|查詢報工狀態|技術細節/, `operator view has no technical wording: ${formText}`);
assert.match(await op.locator("[data-simple-report-summary]").innerText(), /^這次報：車床（第 \d+ 道）・已報 920$|^這次報：車床・已報 920$/, "one summary line: process, step, reported");
assert.equal(await op.locator("[data-simple-report-flow-strip]").count(), 0, "process flow strip is collapsed by default");
await op.locator("[data-simple-report-flow]").click();
assert.equal(await op.locator("[data-simple-report-flow-strip]").isVisible(), true, "▸流程 expands the existing process-flow strip");
await op.locator("[data-simple-report-flow]").click();
assert.equal(await op.locator("[data-simple-report-flow-strip]").count(), 0, "▾流程 collapses it again");
assert.equal(await op.locator("#completedQtyLabel").innerText(), "機台目前總數（這張單）");
assert.equal(await op.locator("#simpleReportHint").innerText(), "這次良品 38 件、不良 0 件", "live hint comes from the existing counter calculation");
assert.equal(await op.locator("#defectQty").isVisible(), false, "defect quantity stays behind 有不良品");
assert.equal(await op.locator("#reportNote").isVisible(), false, "general note is hidden for operators");
assert.equal(await op.locator("#reportCounterPreview").isVisible(), false, "technical counter line is hidden for operators");
assert.deepEqual(await op.evaluate(() => [...document.querySelectorAll('#machtileOperatorList input:checked')].map(i => i.value)), [id(902)], "報工人 defaults to today's starter");
assert.equal(await op.locator("#simpleReportOperator").innerText().then(t => t.replace(/\s+/g, "")), "報工人：陳柏叡（開工的人）換人");
assert.equal(await op.locator("#machtileOperatorSection").isVisible(), false, "operator checklist hides behind 換人");
await op.locator("[data-simple-report-change-operator]").click();
assert.equal(await op.locator("#machtileOperatorSection").isVisible(), true, "換人 reveals the existing operator checklist");
await op.locator("[data-simple-report-change-operator]").click();
assert.equal(await op.locator("#machtileOperatorSection").isVisible(), false);
assert.equal(await op.locator('#reportSheet [data-station-report-preview]').count(), 0, "operators never see 先預覽");
assert.equal(await op.locator('#reportSheet [data-station-report-reconcile]').count(), 0, "operators never see 查詢報工狀態");
assert.equal(await op.locator("[data-station-report-tech]").count(), 0, "operators have no 技術細節");
assert.equal(await op.locator("#reportForm button.submit-report:visible").count(), 1);
assert.equal(await op.locator("#reportForm .submit-report").innerText(), "送出報工", "one primary button 送出報工");
await sheetShot(op, "01-operator-normal.png");

// ② 有不良品：標籤含不良、不良幾件＋原因、提示同步
await op.locator("[data-simple-report-defect]").check();
assert.equal(await op.locator("#completedQtyLabel").innerText(), "機台目前總數（這張單，含不良）");
assert.equal(await op.locator("#defectQty").isVisible(), true);
assert.equal(await op.locator("#defectQtyLabelText").innerText(), "這次不良幾件");
await op.locator("#defectQty").fill("1");
await op.locator('#simpleReportReason [data-station-report-reason="A04"]').selectOption("尺寸不良");
assert.match(await op.locator("#simpleReportHint").innerText(), /^這次良品 \d+ 件、不良 1 件$/, "hint shows this time's good / defect from the calculation");
assert.equal(await op.locator(".station-report-reason:visible").count(), 1, "exactly one reason field");
await op.locator('#simpleReportReason [data-station-report-reason="A04"]').selectOption("其他");
assert.equal(await op.locator('#simpleReportReason [data-station-report-note="A04"]').isVisible(), true, "其他 asks for a one-line note");
await op.locator('#simpleReportReason [data-station-report-reason="A04"]').selectOption("尺寸不良");
await op.locator("[data-simple-report-defect]").uncheck();
assert.equal(await op.locator("#defectQty").inputValue(), "0", "unchecking 有不良品 clears the defect quantity");
assert.equal(await op.evaluate(() => machtileBatchRow("A04").failReasonCode), "", "and its reason");
assert.equal(await op.locator("#simpleReportHint").innerText(), "這次良品 38 件、不良 0 件");

// Production runs reportTotalSemanticsEnabled=true: the hint reads the same totalSemantics result.
freshReadEnabled = true;
await op.evaluate(async () => { config.reportTotalSemanticsEnabled = true; await machtileRefreshReportTotalState(selectedOrder); });
await op.locator("#completedQty").fill("900");
assert.equal(await op.locator("#simpleReportHint.is-error").count(), 1, "total below reported turns the hint into one plain warning");
assert.equal(await op.locator("#simpleReportHint").innerText(), "機台數字比系統少，請確認是這張單的數字", "plain sentence from the existing calculation");
await op.locator("#completedQty").fill("958");
assert.equal(await op.locator("#simpleReportHint").innerText(), "這次良品 38 件、不良 0 件", "total semantics: 958 − 已報 920 = 38");
await op.evaluate(() => { config.reportTotalSemanticsEnabled = false; });
freshReadEnabled = false;
// One button: preview → final in one press, payload unchanged.
const oneBefore = calls.commands.length;
const oneReportsBefore = calls.reports.length;
await op.locator("#reportForm .submit-report").click();
await op.waitForFunction(() => document.querySelector("#stationReportBackgroundStatus")?.textContent.includes("工廠已完成寫入"), null, { timeout: 8000 });
const oneSent = calls.commands.slice(oneBefore);
assert.deepEqual(oneSent.map(c => c.p_preview), [true, false], "one press = existing preview then final");
assert.equal(oneSent[1].p_good_qty, 38); assert.equal(oneSent[1].p_fail_qty, 0);
assert.equal(oneSent[1].p_client_guard_snapshot.preview_command_uuid, oneSent[0].p_command_uuid, "final binds the preview just made");
assert.equal(calls.reports.length, oneReportsBefore + 1, "applied final records production_reports once");
assert.deepEqual(await op.evaluate(() => machtileBatchRow("A04").stationReport.singleReport.operators), [id(902)], "report credited to the starter");
assert.equal(await op.locator("#reportSheet").getAttribute("aria-hidden"), "true", "sheet closes while the factory writes");
await op.close();

// ③ 代收貨對話框（真實 previewed 形狀）→ 取消 → 灰字＋重新送出 → 再送 → 收到了 → 正式送出帶收貨量
outsourceReceiptEnabled = true; outsourceReceiptRequired = true; receiptFingerprint = "a".repeat(64);
const rc = await openOperatorPage();
const rcBefore = calls.commands.length;
await rc.locator("#reportForm .submit-report").click();
await rc.waitForSelector("#machtileOutsourceReceiptDialog", { timeout: 5000 });
assert.match(await rc.locator("#outsourceReceiptTitle").innerText(), /上一道『素材外包（路線甲廠）』的素材 12 件收到了嗎？/);
await rc.screenshot({ path: path.join(implShots, "03-operator-receipt-dialog.png") });
await rc.locator("[data-outsource-receipt-cancel]").click();
await rc.waitForFunction(() => document.querySelector('[data-simple-report-status="muted"]'));
assert.equal(await rc.locator('[data-simple-report-status="muted"]').innerText(), "已取消，沒有收貨也沒有報工。");
assert.equal(await rc.locator("#reportForm .submit-report").innerText(), "重新送出");
assert.equal(await rc.locator('.station-report-simple-status.is-error:visible, #reportSubmitError:visible, #singleStationReportPanel .batch-notice.is-error:visible').count(), 0, "cancel shows no red box");
assert.deepEqual(calls.commands.slice(rcBefore).map(c => c.p_preview), [true], "cancel: only the first preview, nothing written");
await sheetShot(rc, "04-operator-cancelled.png");
outsourceReceiptRequired = true;
await rc.locator("#reportForm .submit-report").click();
await rc.waitForSelector("#machtileOutsourceReceiptDialog", { timeout: 5000 });
await rc.locator("[data-outsource-receipt-confirm]").click();
await rc.waitForFunction(() => document.querySelector("#stationReportBackgroundStatus")?.textContent.includes("工廠已完成寫入"), null, { timeout: 8000 });
const rcSent = calls.commands.slice(rcBefore);
assert.deepEqual(rcSent.map(c => [c.p_preview, c.p_previous_outsource_receipt_qty]), [[true, null], [true, null], [true, 12], [false, 12]], "re-send: preview → dialog → receipt preview → final with receipt");
assert.equal(rcSent[3].p_expected_doc4_fingerprint, "a".repeat(64));
assert.equal(await rc.locator("#machtileOutsourceReceiptDialog").count(), 0, "dialog asked only once per press");
await rc.close();
outsourceReceiptRequired = false;

// ③b 2026-12-15 owner：打字時不跳框、按「送出報工」才跳、「收到了，送出報工」一次完成收貨＋報工。
// 旗標照正式設定（背景預覽開、總數語意開）；假後端跟真的 Factory 一樣，沒帶收貨數就一直要求。
const receiptShots = path.join(shots, "receipt-one-tap");
await mkdir(receiptShots, { recursive: true });
outsourceReceiptSticky = true; freshReadEnabled = true; noStartCounter = true;
const receiptBox = "#machtileOutsourceReceiptDialog";
const openOneTap = async () => {
  const p = await openOperatorPage();
  await p.evaluate(async () => { config.reportTotalSemanticsEnabled = true; config.reportBackgroundPreviewEnabled = true; await machtileRefreshReportTotalState(selectedOrder); });
  await p.locator("#completedQty").fill("");
  return p;
};
const since = (from) => calls.commands.slice(from).map(c => [c.p_preview, c.p_previous_outsource_receipt_qty]);
const doneBanner = (p) => p.waitForFunction(() => document.querySelector("#stationReportBackgroundStatus:not([hidden])")?.textContent.includes("工廠已完成寫入"), null, { timeout: 8000 });

const tap = await openOneTap();
let tapAt = calls.commands.length;
let tapReports = calls.reports.length;
await tap.locator("#completedQty").fill("958");
await tap.waitForTimeout(1600);
assert.deepEqual(since(tapAt), [[true, null]], "typing: one background preview, no receipt, no final");
assert.equal(await tap.locator(receiptBox).count(), 0, "(1) typing / background preview never opens the receipt dialog");
assert.equal(await tap.locator("[data-simple-report-status]").count(), 0, "background receipt answer leaves no red sentence on the form");
assert.equal(await tap.locator("#reportForm .submit-report").innerText(), "送出報工");
assert.equal(await tap.locator("#reportForm .submit-report").isEnabled(), true);
await tap.screenshot({ path: path.join(receiptShots, "01-typed-no-dialog.png") });
await tap.locator("#reportForm .submit-report").click();
await tap.waitForSelector(receiptBox, { timeout: 5000 });
assert.equal(await tap.locator("#outsourceReceiptTitle").innerText(), "上一道『素材外包（路線甲廠）』的素材 12 件收到了嗎？", "(5) quantity = receipt_required_qty");
assert.equal(await tap.locator("[data-outsource-receipt-confirm]").innerText(), "收到了，送出報工", "(6) button says what it does");
await tap.screenshot({ path: path.join(receiptShots, "02-dialog-after-submit.png") });
await tap.locator("[data-outsource-receipt-cancel]").click();
await tap.waitForFunction(() => document.querySelector('[data-simple-report-status="muted"]'));
await tap.waitForTimeout(1300);
assert.deepEqual(since(tapAt), [[true, null], [true, null]], "(4) cancel: previews only, no receipt and no report");
assert.equal(calls.reports.length, tapReports, "(4) cancel records nothing");
assert.equal(await tap.locator("#completedQty").inputValue(), "958", "(4) cancel keeps the number");
assert.equal(await tap.locator("#reportSheet").getAttribute("aria-hidden"), "false", "(4) cancel stays on the form");
assert.equal(await tap.locator("#stationReportBackgroundStatus:visible").count(), 0, "(4) no sent-looking banner");
assert.equal(await tap.locator(receiptBox).count(), 0);
await tap.screenshot({ path: path.join(receiptShots, "03-after-cancel.png") });
// (3)+(7) 再送 → 一次按完；連點「收到了」＋再按 Enter 送表單也只有一筆正式報工
tapAt = calls.commands.length;
await tap.locator("#reportForm .submit-report").click();
await tap.waitForSelector(receiptBox, { timeout: 5000 });
await tap.evaluate(() => {
  const yes = document.querySelector("[data-outsource-receipt-confirm]");
  yes.click(); yes.click();
  document.getElementById("reportForm").requestSubmit();
});
await doneBanner(tap);
await tap.screenshot({ path: path.join(receiptShots, "04-one-tap-done.png") });
await tap.waitForTimeout(1200);
assert.deepEqual(since(tapAt), [[true, null], [true, 12], [false, 12]], "(3)(7) one tap = receipt + report, exactly one final even when tapped twice");
const tapFinal = calls.commands.at(-1);
assert.equal(tapFinal.p_good_qty, 38); assert.equal(tapFinal.p_expected_doc4_fingerprint, "a".repeat(64));
assert.equal(tapFinal.p_client_guard_snapshot.preview_command_uuid, calls.commands.at(-2).p_command_uuid, "final binds the receipt preview");
assert.equal(calls.reports.length, tapReports + 1, "App record written once");
await tap.close();

// (2) 打完馬上按（背景預覽正在路上）：這一下不可被吃掉，仍只按一次就跳框
for (const wait of [300, 900]) {
  const quick = await openOneTap();
  reportProgressDelayMs = 400;
  await quick.locator("#completedQty").fill("958");
  await quick.waitForTimeout(wait);
  tapAt = calls.commands.length;
  await quick.evaluate(() => document.getElementById("reportForm").requestSubmit());
  await quick.waitForSelector(receiptBox, { timeout: 6000 });
  await quick.locator("[data-outsource-receipt-confirm]").click();
  await doneBanner(quick);
  reportProgressDelayMs = 0;
  assert.equal(calls.commands.slice(tapAt).filter(c => !c.p_preview).length, 1, `(2) submit ${wait} ms after typing: one press → dialog → one final`);
  await quick.close();
}

// r3-1 背景預覽在路上時按送出、又想改數字：欄位鎖住並顯示「送出中」，一次按完，送的是按下當時的數字
const lockNum = await openOneTap();
reportProgressDelayMs = 700;
await lockNum.locator("#completedQty").fill("958");
await lockNum.waitForTimeout(900);
assert.equal(await lockNum.evaluate(() => machtileBackgroundPreview.inFlight), true, "r3-1 background preview is on its way");
tapAt = calls.commands.length;
await lockNum.evaluate(() => document.getElementById("reportForm").requestSubmit());
assert.equal(await lockNum.locator("#completedQty").evaluate((el) => el.readOnly), true, "r3-1 number locked at once");
await lockNum.locator("#completedQty").focus();
await lockNum.keyboard.type("77");
await lockNum.evaluate(() => { const b = document.querySelector('.stepper button[data-step="completedQty"][data-delta="1"]').getBoundingClientRect(); window.__hit = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2)?.dataset?.step || ""; });
assert.equal(await lockNum.evaluate(() => window.__hit), "", "r3-1 +/- cannot be tapped");
assert.equal(await lockNum.locator("#completedQty").inputValue(), "958");
assert.match(await lockNum.locator("#reportForm .submit-report").innerText(), /送出中/);
await lockNum.screenshot({ path: path.join(receiptShots, "11-sending-locked.png") });
await lockNum.waitForSelector(receiptBox, { timeout: 8000 });
await lockNum.locator("[data-outsource-receipt-confirm]").click();
await doneBanner(lockNum);
reportProgressDelayMs = 0;
assert.deepEqual(calls.commands.slice(tapAt).filter(c => !c.p_preview).map(c => c.p_good_qty), [38], "r3-1 one press, one final, the number on screen");
await lockNum.close();

// r3-2 跳框期間數字被改（觸控碰不到，用程式改）→ 0 筆送出、白話請再確認；再按一次送新數字
const edited = await openOneTap();
await edited.locator("#completedQty").fill("958");
await edited.waitForTimeout(1600);
await edited.locator("#reportForm .submit-report").click();
await edited.waitForSelector(receiptBox, { timeout: 5000 });
tapAt = calls.commands.length;
await edited.evaluate(() => { const q = document.getElementById("completedQty"); q.value = "960"; q.dispatchEvent(new Event("input", { bubbles: true })); });
await edited.locator("[data-outsource-receipt-confirm]").click();
await edited.waitForFunction(() => document.querySelector("[data-simple-report-status]")?.textContent.includes("數字改過了，請再確認後送出"), null, { timeout: 5000 });
assert.doesNotMatch(await edited.locator("#reportForm").innerText(), /上一筆還沒確認/);
assert.equal(calls.commands.length, tapAt, "r3-2 nothing sent");
assert.equal(await edited.locator("#completedQty").evaluate((el) => el.readOnly), false, "r3-2 unlocked again");
await edited.screenshot({ path: path.join(receiptShots, "12-number-changed.png") });
await edited.locator("#reportForm .submit-report").click();
await edited.waitForSelector(receiptBox, { timeout: 5000 });
await edited.locator("[data-outsource-receipt-confirm]").click();
await doneBanner(edited);
assert.deepEqual(calls.commands.slice(tapAt).filter(c => !c.p_preview).map(c => c.p_good_qty), [40], "r3-2 second press sends the new number once");
await edited.close();

// r3-3 關報工畫面 → 收貨框一起關、0 筆；預覽還在等時關掉 → 之後也不會冒出框；別頁（批次／組裝）的框不受影響
for (const early of [false, true]) {
  const shut = await openOneTap();
  await shut.locator("#completedQty").fill("958");
  await shut.waitForTimeout(1600);
  tapAt = calls.commands.length;
  if (early) reportProgressDelayMs = 700;
  await shut.locator("#reportForm .submit-report").click();
  if (early) await shut.waitForTimeout(150); else await shut.waitForSelector(receiptBox, { timeout: 5000 });
  await shut.evaluate(() => closeReport());
  assert.equal(await shut.locator(receiptBox).count(), 0, "r3-3 dialog closes with the sheet");
  await shut.waitForTimeout(early ? 3500 : 1000);
  reportProgressDelayMs = 0;
  assert.equal(await shut.locator(receiptBox).count(), 0, "r3-3 no dialog pops up after the sheet is closed");
  assert.equal(calls.commands.slice(tapAt).filter(c => !c.p_preview || c.p_previous_outsource_receipt_qty).length, 0, "r3-3 nothing received or reported");
  assert.equal(await shut.evaluate(() => machtileSimpleReportSubmitInFlight || machtileSimpleReportPrimaryInFlight || document.getElementById("completedQty").readOnly), false);
  if (!early) {
    const kept = await shut.evaluate(() => {
      void machtileAskOutsourceReceipt({ receiptMode: "material_confirm", receiptRequiredQty: 5, doc4Numbers: [], receiptSteps: [] });
      closeReport();
      const still = document.querySelectorAll("#machtileOutsourceReceiptDialog").length;
      document.querySelector("[data-outsource-receipt-cancel]").click();
      return still;
    });
    assert.equal(kept, 1, "r3-3 another page's dialog is not closed by closeReport");
  }
  await shut.close();
}

// r4 等待時改開另一張報工：舊的 0 筆、提示寫明哪台哪張沒送出（重讀已報數／等預覽兩個時間點）
for (const wait of [100, 1000]) {
  const moved = await openOneTap();
  await moved.locator("#completedQty").fill("958");
  await moved.waitForTimeout(1600);
  tapAt = calls.commands.length; reportProgressDelayMs = 700;
  await moved.locator("#reportForm .submit-report").click();
  await moved.waitForTimeout(wait);
  await moved.evaluate(() => { const o = selectedOrder; closeReport(); openReport(o.id, { machine: o.machine, reportType: "noon" }); });
  await moved.waitForFunction(() => /A04 的 XX01202604140011 這筆沒有送出，請回 A04 再按一次送出/.test(document.querySelector("#stationReportBackgroundStatus:not([hidden])")?.textContent || ""), null, { timeout: 9000 });
  await moved.waitForTimeout(800); reportProgressDelayMs = 0;
  assert.equal(calls.commands.slice(tapAt).filter(c => !c.p_preview || c.p_previous_outsource_receipt_qty).length, 0, `r4 switched after ${wait} ms: nothing sent`);
  assert.equal(await moved.locator(receiptBox).count(), 0);
  await moved.close();
}

// (7) 帶收貨的預覽沒回覆（20 秒逾時）→ 再按一次沿用同一個 command_uuid，然後只送一筆正式報工、不再問一次
const slow = await openOneTap();
await slow.locator("#completedQty").fill("958");
await slow.waitForTimeout(1600);
tapAt = calls.commands.length;
receiptPreviewNoAnswer = true;
await slow.locator("#reportForm .submit-report").click();
await slow.waitForSelector(receiptBox, { timeout: 5000 });
await slow.locator("[data-outsource-receipt-confirm]").click();
await slow.waitForFunction(() => machtileStationReportState(machtileBatchRow("A04")).phase === "preview-timeout", null, { timeout: 40000 });
assert.equal(calls.commands.slice(tapAt).filter(c => !c.p_preview).length, 0, "timeout: nothing written");
await slow.waitForFunction(() => !document.querySelector("#reportForm .submit-report").disabled);
await slow.locator("#reportForm .submit-report").click();
await doneBanner(slow);
const slowSent = calls.commands.slice(tapAt);
assert.deepEqual(slowSent.map(c => [c.p_preview, c.p_previous_outsource_receipt_qty]), [[true, null], [true, 12], [true, 12], [false, 12]]);
assert.equal(slowSent[2].p_command_uuid, slowSent[1].p_command_uuid, "(7) timeout retry reuses the same command_uuid"); reconciledCommand = null;
await slow.close();

// (7) 正式送出後回應遺失 → 不重送、不再收貨
const lost = await openOneTap();
await lost.locator("#completedQty").fill("958");
await lost.waitForTimeout(1600);
tapAt = calls.commands.length; finalSubmitFails = true;
await lost.locator("#reportForm .submit-report").click();
await lost.waitForSelector(receiptBox, { timeout: 5000 });
await lost.locator("[data-outsource-receipt-confirm]").click();
await lost.waitForFunction(() => document.querySelector('[data-simple-report-status="error"]')?.textContent.includes("不要重送"), null, { timeout: 8000 });
await lost.locator("#reportForm .submit-report").click();
await lost.waitForTimeout(1200);
assert.deepEqual(since(tapAt), [[true, null], [true, 12], [false, 12]], "(7) lost response: pressing again never sends a second final or receipt");
finalSubmitFails = false; reconciledCommand = null;
await lost.close();

// (8) 帶收貨的預覽還要求軟性確認（超量）→ 不自動送，仍要作業員再確認一次，且確認後帶 ack＋收貨數
const soft = await openOneTap();
await soft.locator("#completedQty").fill("958");
await soft.waitForTimeout(1600);
tapAt = calls.commands.length; previewSoftCode = "EXCEEDS_ORDER_QTY";
await soft.locator("#reportForm .submit-report").click();
await soft.waitForSelector(receiptBox, { timeout: 5000 });
await soft.locator("[data-outsource-receipt-confirm]").click();
await soft.waitForFunction(() => document.querySelector("#reportForm .submit-report")?.textContent.includes("確認要報"), null, { timeout: 5000 });
await soft.waitForTimeout(600);
assert.deepEqual(since(tapAt), [[true, null], [true, 12]], "(8) soft guard after the receipt still waits for its own confirmation");
assert.equal(await soft.locator('[data-simple-report-status="warning"]').innerText(), "超過工單量：工單 1073、已報 1073、這次 1、多 1 件");
assert.equal(await soft.locator('[data-station-report-cancel-preview="A04"]:visible').innerText(), "回去改數量");
await soft.setViewportSize({ width: 390, height: 844 });
await soft.screenshot({ path: path.join(receiptShots, "l110-over-order-390.png"), fullPage: true });
await soft.setViewportSize({ width: 1024, height: 768 });
await soft.screenshot({ path: path.join(receiptShots, "l110-over-order-tablet.png"), fullPage: true });
await soft.locator("#reportForm .submit-report").click();
await soft.waitForFunction(() => machtileStationReportState(machtileBatchRow("A04")).result?.status === "applied", null, { timeout: 8000 });
assert.deepEqual(since(tapAt), [[true, null], [true, 12], [false, 12]]);
assert.deepEqual(calls.commands.at(-1).p_acks, ["EXCEEDS_ORDER_QTY"]);
previewSoftCode = "";
await soft.close();

// 管理員「先預覽」：一般報工／完工／批次面板都不跳代收貨框、全程 0 筆正式送出
const peekWrites = () => [calls.commands.filter(c => !c.p_preview).length, calls.reports.length, calls.closeCommands.length];
const peekCheck = async (p, scope, label) => {
  const before = peekWrites(); const at = calls.commands.length;
  await p.locator(`${scope} [data-station-report-preview="A04"]`).click();
  await p.locator(`${scope} [data-receipt-preview-note]`).waitFor({ timeout: 5000 });
  assert.match(await p.locator(`${scope} [data-receipt-preview-note]`).innerText(), /只是預覽，還沒有送出[\s\S]*送出時會一併收貨 12 件/, label);
  await p.waitForTimeout(1500);
  assert.equal(await p.locator(receiptBox).count(), 0, `${label}: no receipt dialog`);
  assert.equal(await p.locator(`${scope} [data-station-report-confirm="A04"]`).count(), 0, `${label}: nothing to confirm`);
  assert.deepEqual(since(at), [[true, null]], `${label}: exactly one preview`);
  assert.deepEqual(peekWrites(), before, `${label}: 0 final / report / close`);
};
const peek = await openOneTap();
await peek.evaluate(() => { config.reportBackgroundPreviewEnabled = false; machtileAuthState.role = "admin"; machtileRenderStationReportSurfaces(); });
await peek.locator("#completedQty").fill("958");
await peek.locator("#singleStationReportPanel [data-station-report-tech] > summary").click();
await peekCheck(peek, "#singleStationReportPanel", "admin routine preview");
await peek.screenshot({ path: path.join(receiptShots, "09-admin-preview-only.png") });
// 預覽後自己按「送出報工」才跳框
await peek.locator("#reportForm .submit-report").click();
await peek.waitForSelector(receiptBox, { timeout: 5000 });
await peek.locator("[data-outsource-receipt-cancel]").click();
await peek.waitForTimeout(300);
// 「先預覽」逾時後按重試，也只是預覽
await peek.evaluate(async () => {
  const flow = machtileStationReportState(machtileBatchRow("A04"));
  flow.phase = "idle"; flow.error = ""; flow.receiptCancelled = false; flow.result = null;
  await machtileStationReportSubmitPreview("A04", { previewOnly: true });
  flow.phase = "preview-timeout"; flow.result = null; flow.preview = null;
});
const retryWrites = peekWrites();
await peek.evaluate(() => machtileStationReportRetryPreview("A04"));
await peek.waitForTimeout(500);
assert.equal(await peek.locator(receiptBox).count(), 0, "preview-only retry never opens the dialog");
assert.deepEqual(peekWrites(), retryWrites);
await peek.close();
const peekFinish = await openGuardFinishPage("");
await openGuardFinish(peekFinish, 1000);
await peekCheck(peekFinish, "#singleStationReportPanel", "finish preview");
await peekFinish.screenshot({ path: path.join(receiptShots, "10-finish-preview-only.png") });
await peekFinish.close();

// 已報數剛被別人改過 → 系統自己重新預覽：不可自己跳代收貨框；作業員再按一次才問
const changed = await openOneTap();
await changed.locator("#completedQty").fill("958");
await changed.waitForTimeout(1600);
tapAt = calls.commands.length; finalBaselineOnce = true;
await changed.locator("#reportForm .submit-report").click();
await changed.waitForSelector(receiptBox, { timeout: 5000 });
await changed.locator("[data-outsource-receipt-confirm]").click();
await changed.waitForFunction(() => !machtileSimpleReportSubmitInFlight && machtileStationReportState(machtileBatchRow("A04")).error, null, { timeout: 8000 });
await changed.waitForTimeout(800);
assert.equal(await changed.locator(receiptBox).count(), 0, "system re-preview never opens the dialog by itself");
assert.deepEqual(since(tapAt), [[true, null], [true, 12], [false, 12], [true, null]]);
await changed.locator("#reportForm .submit-report").click();
await changed.waitForSelector(receiptBox, { timeout: 5000 });
await changed.locator("[data-outsource-receipt-confirm]").click();
await doneBanner(changed);
assert.deepEqual(since(tapAt).slice(4), [[true, null], [true, 12], [false, 12]]);
await changed.close();

// (9) 完工：完工防呆＋短交原因照問；代收貨框按「收到了，送出報工」後不用再長按，報工＋關站各一次
const finishTap = await openGuardFinishPage('enableCloseShortGuard:true,closeShortGuardMachines:["A04"],');
await finishTap.evaluate(() => { config.reportTotalSemanticsEnabled = true; });
await openGuardFinish(finishTap, 950);
tapAt = calls.commands.length; tapReports = calls.reports.length;
let tapCloses = calls.closeCommands.length;
const finishSubmit = finishTap.locator("#reportForm .submit-report");
await finishSubmit.click();
await finishTap.locator(guardDialog).waitFor();
assert.equal(await finishTap.locator(receiptBox).count(), 0);
assert.equal(calls.commands.length, tapAt, "(8) 完工防呆 is asked before anything is sent");
await finishTap.locator(`${guardDialog} [data-close-short-guard-choice="finish"]`).click();
await finishTap.waitForFunction(() => document.querySelector("#reportSubmitError")?.textContent.includes("請選短交原因"));
await finishTap.locator('input[name="shortCompletionReason"][value="MATERIAL_SHORT"]').check();
await finishSubmit.click();
await finishTap.waitForSelector(receiptBox, { timeout: 5000 });
assert.match(await finishTap.locator("#outsourceReceiptTitle").innerText(), /素材 12 件收到了嗎？/);
await finishTap.screenshot({ path: path.join(receiptShots, "06-finish-dialog.png") });
await finishTap.locator("[data-outsource-receipt-cancel]").click();
await finishTap.waitForTimeout(800);
assert.deepEqual(since(tapAt), [[true, null]], "(4)(9) finish cancel: nothing received or reported");
assert.equal(calls.reports.length, tapReports); assert.equal(calls.closeCommands.length, tapCloses);
assert.equal(await finishTap.locator("#completedQty").inputValue(), "950");
assert.equal(await finishTap.locator("#finishSheet.is-open").count(), 1);
assert.match(await finishTap.locator("#singleStationReportPanel").innerText(), /已取消；本次沒有代收貨或報工/);
await finishTap.screenshot({ path: path.join(receiptShots, "07-finish-after-cancel.png") });
tapAt = calls.commands.length;
await finishSubmit.click();
await finishTap.waitForSelector(receiptBox, { timeout: 5000 });
assert.equal(await finishTap.locator("[data-outsource-receipt-confirm]").innerText(), "收到了，下一步長按確認", "finish: the button does not promise a send");
await finishTap.locator("[data-outsource-receipt-confirm]").click();
const finishHold = finishTap.locator('#singleStationReportPanel [data-station-report-confirm="A04"]');
await finishHold.waitFor({ timeout: 5000 });
await finishTap.waitForTimeout(1200);
assert.deepEqual(since(tapAt), [[true, null], [true, 12]], "(8)(9) finish: after the receipt box the hold confirmation is still required");
assert.equal(calls.closeCommands.length, tapCloses);
await finishHold.scrollIntoViewIfNeeded();
await finishTap.screenshot({ path: path.join(receiptShots, "08-finish-hold-still-required.png") });
reportProgressDelayMs = 900;   // 送出前重讀已報數要等網路：這段時間再送一次也只能有一筆
await finishHold.dispatchEvent("pointerdown", { pointerType: "mouse", button: 0 });
await finishTap.waitForTimeout(1000);
await finishTap.evaluate(() => machtileStationReportSubmitFinal("A04"));
await finishTap.waitForFunction(() => machtileBatchRow("A04").stationReport.close?.phase === "applied", null, { timeout: 12000 });
reportProgressDelayMs = 0;
assert.deepEqual(since(tapAt), [[true, null], [true, 12], [false, 12]], "(9) finish: hold sends exactly one final with the receipt");
assert.equal(calls.reports.length, tapReports + 1); assert.equal(calls.closeCommands.length, tapCloses + 1, "(9) closes once");
assert.deepEqual(calls.closeCommands.at(-1).p_short_completion, { reason_code: "MATERIAL_SHORT", note: "" }, "(8) short completion reason still travels");
assert.equal(await finishTap.locator(guardDialog).count(), 0);
await finishTap.close();
// (10) 沒有委外 → 完工照舊停在「長按確認」，零差異
outsourceReceiptSticky = false;
const plainFinish = await openGuardFinishPage('enableCloseShortGuard:true,closeShortGuardMachines:["A04"],');
await openGuardFinish(plainFinish, 1000);
tapAt = calls.commands.length;
await plainFinish.locator("#reportForm .submit-report").click();
await plainFinish.waitForFunction(() => document.querySelector('#singleStationReportPanel [data-station-report-confirm="A04"]'));
await plainFinish.waitForTimeout(600);
assert.deepEqual(since(tapAt), [[true, null]], "(10) no outsource: finish still waits for the hold confirmation");
assert.equal(await plainFinish.locator(receiptBox).count(), 0);
await plainFinish.close();
closeShortGuardFlags = "";

// 越南文標題／按鈕，與沒有有效件數時不顯示數字（不猜）
const words = await openOperatorPage();
const wordOut = await words.evaluate(() => {
  const snap = (qty) => ({ receiptMode: "material_confirm", receiptRequiredQty: qty, unconfirmedQty: qty, previousStepName: "", doc4Numbers: [], expectedDoc4Fingerprint: "a".repeat(64), receiptSteps: [{ processName: "P", vendorName: "V" }] });
  const read = (qty) => { void machtileAskOutsourceReceipt(snap(qty)); const out = [document.getElementById("outsourceReceiptTitle").textContent, document.querySelector("[data-outsource-receipt-confirm]").textContent]; document.querySelector("[data-outsource-receipt-cancel]").click(); return out; };
  const noQty = read(undefined);
  MachTileI18n.setLanguage("vi"); const vi = read(100); MachTileI18n.setLanguage("zh-Hant");
  return { noQty, vi };
});
assert.equal(wordOut.noQty[0], "上一道『P（V）』的素材收到了嗎？", "(5) no number → none shown");
assert.match(wordOut.vi[0], /100/); assert.doesNotMatch(wordOut.vi.join(""), /[一-鿿]/);
await words.close();
console.log("PASS receipt one tap: typing silent, submit asks, one tap sends, cancel safe, finish same");
outsourceReceiptEnabled = false; outsourceReceiptSticky = false; freshReadEnabled = false; noStartCounter = false;

// ② 有不良品（正式環境總數語意）：機台 761、已報 750、這次不良 1 → 良品 10、不良 1；一顆鈕送出照新公式。
// F1：按下後預覽前重讀已報不良變 5 → 一顆鈕流程送出的是重算後的良品 5，不是畫面上的舊 10。
reportedOutput = 750; reportedFail = 0; freshReadEnabled = true; noStartCounter = true;
const dt = await openOperatorPage();
await dt.evaluate(async () => { config.reportTotalSemanticsEnabled = true; await machtileRefreshReportTotalState(selectedOrder); });
await dt.waitForFunction(() => reportTotalState.status === "ready" && reportTotalState.reported === 750 && reportTotalState.failReported === 0);
await dt.locator("#completedQty").fill("761");
await dt.locator("[data-simple-report-defect]").check();
await dt.locator("#defectQty").fill("1");
await dt.locator('#simpleReportReason [data-station-report-reason="A04"]').selectOption("尺寸不良");
assert.equal(await dt.locator("#completedQtyLabel").innerText(), "機台目前總數（這張單，含不良）");
assert.equal(await dt.locator("#simpleReportHint").innerText(), "這次良品 10 件、不良 1 件", "761 − 750 − 1 = 10 good");
assert.match(await dt.locator("[data-simple-report-summary]").innerText(), /已報 750$/, "defect 0 → 已報 750 (no 含不良 part)");
await sheetShot(dt, "02-operator-defect.png");
const dtBefore = calls.commands.length;
await dt.locator("#reportForm .submit-report").click();
await dt.waitForFunction(() => document.querySelector("#stationReportBackgroundStatus")?.textContent.includes("工廠已完成寫入"), null, { timeout: 8000 });
const dtSent = calls.commands.slice(dtBefore);
assert.deepEqual(dtSent.map(c => [c.p_preview, c.p_good_qty, c.p_fail_qty, c.p_fail_reason_code]), [[true, 10, 1, "尺寸不良"], [false, 10, 1, "尺寸不良"]], "one button sends good 10 / fail 1 (defect-aware)");
await dt.close();
const dt2 = await openOperatorPage();
await dt2.evaluate(async () => { config.reportTotalSemanticsEnabled = true; await machtileRefreshReportTotalState(selectedOrder); });
await dt2.waitForFunction(() => reportTotalState.status === "ready" && reportTotalState.failReported === 0);
await dt2.locator("#completedQty").fill("761");
await dt2.locator("[data-simple-report-defect]").check();
await dt2.locator("#defectQty").fill("1");
await dt2.locator('#simpleReportReason [data-station-report-reason="A04"]').selectOption("尺寸不良");
assert.equal(await dt2.locator("#simpleReportHint").innerText(), "這次良品 10 件、不良 1 件");
reportedFail = 5;
await dt2.evaluate(() => machtileRefreshReportTotalState(selectedOrder));
await dt2.waitForFunction(() => reportTotalState.failReported === 5);
assert.match(await dt2.locator("[data-simple-report-summary]").innerText(), /已報 755（含不良 5）$/, "reported good 750 + defect 5 → 已報 755（含不良 5）");
await dt2.evaluate(() => { reportTotalState = { ...reportTotalState, failReported: null }; machtileRenderSingleStationReport(); });
assert.match(await dt2.locator("[data-simple-report-summary]").innerText(), /已報 750$/, "failDone unknown → reported good as before");
reportedFail = 0;
await dt2.evaluate(() => machtileRefreshReportTotalState(selectedOrder));
await dt2.waitForFunction(() => reportTotalState.failReported === 0);
reportedFail = 5;   // someone else's defects landed after the screen was drawn
const dt2Before = calls.commands.length;
await dt2.locator("#reportForm .submit-report").click();
await dt2.waitForFunction(() => document.querySelector("#stationReportBackgroundStatus")?.textContent.includes("工廠已完成寫入"), null, { timeout: 8000 });
const dt2Sent = calls.commands.slice(dt2Before);
assert.deepEqual(dt2Sent.map(c => [c.p_preview, c.p_good_qty, c.p_fail_qty]), [[true, 5, 1], [false, 5, 1]], "F1 in the one-button flow: fresh reread → good 5 (761 − 750 − 5 − 1), never the stale 10");
await dt2.close();
reportedOutput = 920; reportedFail = 0; freshReadEnabled = false; noStartCounter = false;

// L3 #1：連點兩下（含 Enter 再送一次）只能有一條寫入鏈：一筆預覽、最多一筆正式送出。
const dbl = await openOperatorPage();
const dblBefore = calls.commands.length;
await dbl.evaluate(() => {
  const form = document.getElementById("reportForm");
  const button = form.querySelector(".submit-report");
  button.click();
  button.click();
  form.requestSubmit();
});
assert.equal(await dbl.locator("#reportForm .submit-report").isDisabled(), true, "button is disabled synchronously after the first tap");
await dbl.waitForFunction(() => document.querySelector("#stationReportBackgroundStatus")?.textContent.includes("工廠已完成寫入"), null, { timeout: 8000 });
await dbl.waitForTimeout(1500);
const dblSent = calls.commands.slice(dblBefore);
assert.equal(dblSent.filter(c => c.p_preview).length, 1, `double tap → exactly one preview: ${JSON.stringify(dblSent.map(c => c.p_preview))}`);
assert.ok(dblSent.filter(c => !c.p_preview).length <= 1, "double tap → at most one final");
await dbl.close();

// L3 #2：預覽後改了不良數 → 正式送出擋下（零寫入），要重新預覽。
const bad = await openOperatorPage();
await bad.locator("[data-simple-report-defect]").check();
await bad.locator("#defectQty").fill("1");
await bad.locator('#simpleReportReason [data-station-report-reason="A04"]').selectOption("尺寸不良");
await bad.evaluate(() => machtileStationReportSubmitPreview("A04"));
await bad.waitForFunction(() => machtileStationReportState(machtileBatchRow("A04")).phase === "previewed");
assert.equal(await bad.evaluate(() => machtileStationReportState(machtileBatchRow("A04")).args.p_fail_qty), 1);
await bad.locator("#defectQty").fill("2");
const badFinals = calls.commands.filter(c => !c.p_preview).length;
await bad.evaluate(() => machtileStationReportSubmitFinal("A04"));
assert.equal(calls.commands.filter(c => !c.p_preview).length, badFinals, "changed defects after preview → no final");
assert.equal(await bad.evaluate(() => machtileStationReportState(machtileBatchRow("A04")).preview), null, "changed defects discard the stale preview immediately");
await bad.close();

// Missing DOC4 defer ack: flag off is the old blocked behavior with no dialog or final request.
previewSoftCode = "PREV_OUTSOURCE_DOC_MISSING_DEFER";
missingDoc4AckEnabled = false;
const doc4Off = await openOperatorPage();
const doc4OffBefore = calls.commands.length;
await doc4Off.locator("#reportForm .submit-report").click();
await doc4Off.waitForFunction(() => document.querySelector('[data-simple-report-status="error"]'));
assert.equal(await doc4Off.locator("#machtileMissingDoc4DeferDialog").count(), 0, "flag off creates no confirmation DOM");
assert.deepEqual(calls.commands.slice(doc4OffBefore).map(c => c.p_preview), [true], "flag off sends preview only");
await doc4Off.close();

// Flag on: preview shows the plain-language confirmation; cancel sends nothing, confirm retries with the Factory ack.
missingDoc4AckEnabled = true;
const doc4On = await openOperatorPage();
const doc4OnBefore = calls.commands.length;
await doc4On.locator("#reportForm .submit-report").click();
await doc4On.waitForFunction(() => document.querySelector('[data-simple-report-status="warning"]'));
assert.equal(await doc4On.evaluate(() => machtileStationReportResultCard(machtileBatchRow("A04").stationReport.result).missingDoc4Defer), true);
assert.match(await doc4On.locator('[data-simple-report-status="warning"]').innerText(), /上一道協力研磨（廠商）沒有委外單/);
assert.match(await doc4On.locator('[data-simple-report-status="warning"]').innerText(), /不會自動扣料/);
assert.equal(await doc4On.locator("#reportForm .submit-report").innerText(), "先報工、通知生管補單");
assert.equal(await doc4On.locator('[data-station-report-cancel-preview="A04"]:visible').first().innerText(), "取消");
await doc4On.screenshot({ path: path.join(shots, "20261104-missing-doc4-defer-confirm.png"), fullPage: true });
await doc4On.locator('[data-station-report-cancel-preview="A04"]:visible').first().click();
assert.equal(calls.commands.length, doc4OnBefore + 1, "cancel sends no final request");
await doc4On.locator("#reportForm .submit-report").click();
await doc4On.waitForFunction(() => document.querySelector('[data-simple-report-status="warning"]'));
await doc4On.waitForFunction(() => !machtileSimpleReportPrimaryInFlight);
await doc4On.locator("#reportForm .submit-report").click();
await doc4On.waitForFunction(() => machtileBatchRow("A04").stationReport.result?.status === "applied", null, { timeout: 8000 });
const doc4Sent = calls.commands.slice(doc4OnBefore);
assert.deepEqual(doc4Sent.map(c => c.p_preview), [true, true, false], "cancelled preview is discarded; confirm sends one final request after a fresh preview");
assert.deepEqual(doc4Sent[2].p_acks, ["PREV_OUTSOURCE_DOC_MISSING_DEFER"], "confirm carries the exact Factory ack code");
assert.equal(doc4Sent[2].p_client_guard_snapshot.preview_command_uuid, doc4Sent[1].p_command_uuid, "ack retry is pinned to the fresh preview snapshot");
const terminalKinds = await doc4On.evaluate(() => ({
  rejected: MachTileStationReportCore.resultCard({ command_type: "report", status: "rejected", reject_code: "STATION_NOT_STARTED", reject_message: "尚未開工" }, { enableMissingDoc4DeferAck: true }).kind,
  expired: MachTileStationReportCore.resultCard({ command_type: "report", status: "expired" }, { enableMissingDoc4DeferAck: true }).kind,
}));
assert.deepEqual(terminalKinds, { rejected: "hard", expired: "hard" }, "flag on does not change existing rejected/expired handling");
await doc4On.close();
previewSoftCode = "";
missingDoc4AckEnabled = false;
console.log("PASS missing DOC4 defer: flag off DOM, flag on dialog, cancel, ack retry, terminal handling");

// L3 #3：舊單確認（OLD_ORDER_NEWER_OPEN）沒寫原因 → 留在確認狀態、提示寫原因，不重新預覽；寫了才送出。
previewSoftCode = "OLD_ORDER_NEWER_OPEN";
const old = await openOperatorPage();
const oldBefore = calls.commands.length;
await old.locator("#reportForm .submit-report").click();
await old.waitForFunction(() => document.querySelector('[data-simple-report-status="warning"]'));
assert.match(await old.locator('[data-simple-report-status="warning"]').innerText(), /同一個料號已經有比較新的工單/);
assert.equal(await old.locator("#reportSheet").getAttribute("aria-hidden"), "false", "ack-needed preview keeps the report sheet open");
assert.equal(await old.locator("#reportForm .submit-report").innerText(), "確認沒錯，送出");
assert.equal(await old.locator('#simpleReportReason [data-station-report-note="A04"]').isVisible(), true, "old-order note field is shown");
await old.locator("#reportForm .submit-report").click();
await old.waitForFunction(() => document.querySelector("#reportSubmitError")?.textContent.includes("請寫一句原因再送出"));
assert.equal(calls.commands.length, oldBefore + 1, "missing note → no fresh preview, no final");
assert.equal(await old.locator("#reportForm .submit-report").innerText(), "確認沒錯，送出", "stays in the soft-confirm state");
await old.locator('#simpleReportReason [data-station-report-note="A04"]').fill("舊單補報");
await old.locator("#reportForm .submit-report").click();
await old.waitForFunction(() => machtileBatchRow("A04").stationReport.result?.status === "applied", null, { timeout: 8000 });
const oldSent = calls.commands.slice(oldBefore);
assert.deepEqual(oldSent.map(c => c.p_preview), [true, false], "note given → one ack final, no second preview");
assert.ok(oldSent[1].p_acks.includes("OLD_ORDER_NEWER_OPEN"));
assert.equal(oldSent[1].p_report_note, "舊單補報");
await old.close();
previewSoftCode = "";
console.log("PASS L3: double tap single chain, defect change blocks final, old-order note keeps soft state");

// Owner 2026-11-13：第一道超過開單數量 → Factory 直接放行（旗標 ReportFirstStepOverrunAllowedEnabled），
// 平板只多一行不擋人的提醒：同一顆送出鈕、沒有確認、送出的內容跟平常一字不差。
const overrunText = "這次比開單數量多 2 件（開單 1000 件）。第一道不限數量，可以直接送出。";
const plainRun = await openOperatorPage();
const plainBefore = calls.commands.length;
await plainRun.locator("#reportForm .submit-report").click();
await plainRun.waitForFunction(() => document.querySelector("#stationReportBackgroundStatus")?.textContent.includes("工廠已完成寫入"), null, { timeout: 8000 });
const plainSent = calls.commands.slice(plainBefore);
await plainRun.close();
previewFirstStepOverrun = true;
const ov = await openOperatorPage();
// In the sheet: a preview that stays on screen shows the one reminder line; button text unchanged.
await ov.evaluate(() => machtileStationReportSubmitPreview("A04"));
await ov.waitForFunction(() => machtileStationReportState(machtileBatchRow("A04")).phase === "previewed");
assert.equal(await ov.locator("#reportSheet [data-first-step-overrun-notice]:visible").count(), 1, "exactly one visible overrun reminder in the sheet");
assert.equal(await ov.locator("#reportSheet [data-first-step-overrun-notice]:visible").innerText(), overrunText);
assert.equal(await ov.locator("#reportForm .submit-report").innerText(), "送出報工", "submit button unchanged");
assert.equal(await ov.locator("#reportForm .submit-report").isDisabled(), false, "reminder does not block");
assert.equal(await ov.locator('.station-report-simple-status.is-error:visible, #reportSubmitError:visible, #singleStationReportPanel .batch-notice.is-error:visible').count(), 0, "no red box");
await sheetShot(ov, "08-operator-first-step-overrun.png");
await ov.close();
const ov2 = await openOperatorPage();
const ovBefore = calls.commands.length;
await ov2.locator("#reportForm .submit-report").click();
await ov2.waitForFunction(() => document.querySelector("#stationReportBackgroundStatus")?.textContent.includes("工廠已完成寫入"), null, { timeout: 8000 });
const ovSent = calls.commands.slice(ovBefore);
assert.deepEqual(ovSent.map(c => c.p_preview), [true, false], "one press = preview then final, no extra confirm");
const shapeOf = (c) => ({ ...c, p_command_uuid: "*", p_client_guard_snapshot: c.p_client_guard_snapshot ? { ...c.p_client_guard_snapshot, preview_command_uuid: "*", shown_at: "*" } : c.p_client_guard_snapshot });
assert.deepEqual(ovSent.map(shapeOf), plainSent.map(shapeOf), "what is sent is identical to a normal report");
assert.equal(await ov2.locator("#stationReportBackgroundStatus [data-station-report-background-message]").innerText(), "工廠已完成寫入");
assert.equal(await ov2.locator("#stationReportBackgroundStatus [data-station-report-background-note]").innerText(), overrunText, "banner keeps the reminder after the sheet closes");
await ov2.locator("#stationReportBackgroundStatus").screenshot({ path: path.join(implShots, "09-banner-first-step-overrun.png") });
previewFirstStepOverrun = false;
// Next normal report on the same page: the reminder line is gone, banner DOM back to the old shape.
await ov2.locator("[data-open-report]:visible").first().click();
await ov2.locator('#reportForm [data-report-type="noon"]').click();
await ov2.waitForFunction(() => document.querySelector("#reportForm.is-simple-report"));
await ov2.locator("#completedQty").fill("958");
assert.equal(await ov2.locator("[data-first-step-overrun-notice]").count(), 0, "no reminder without the preview keys");
await ov2.locator("#reportForm .submit-report").click();
await ov2.waitForFunction(() => {
  const el = document.querySelector("#stationReportBackgroundStatus");
  return el?.textContent.includes("工廠已完成寫入") && !el.querySelector("[data-station-report-background-note]");
}, null, { timeout: 8000 });
await ov2.close();
console.log("PASS first-step overrun: one non-blocking reminder (sheet + banner), same button, same payload");

// ④ 被擋：只有一句白話（說出這一格最多填幾件）、沒有技術數字、沒有重複紅框；管理員在技術細節看得到可報數
// Owner 2026-11-13（A03 163 vs 161）：硬擋數量 → 主按鈕「改數量」只帶回數量欄、不送任何東西。
previewBlockedCode = "QTY_EXCEEDS_AVAILABLE";
const bl = await openOperatorPage();
const blBefore = calls.commands.length;
await bl.locator("#reportForm .submit-report").click();
await bl.waitForFunction(() => document.querySelector('[data-simple-report-status="error"]'));
assert.equal(calls.commands.slice(blBefore).filter(c => !c.p_preview).length, 0, "blocked preview never sends a final");
assert.equal(await bl.locator("#reportSheet").getAttribute("aria-hidden"), "false", "refused preview keeps the report sheet open with its reason");
// 958 on the machine, 920 already reported → 38 this time, only 30 left → the field may hold at most 950.
const qtyMaxText = "這一道最多只能報 950 件（目前填 958 件）。請改成 950 件以內再送出；機台上真的做比較多，請告訴生管。";
assert.equal(await bl.locator('[data-simple-report-status="error"]').innerText(), qtyMaxText);
// Coordinator 2026-11-13: non-first step with a previous station — when the max sentence shows, the old
// 「目前最多可報 30 件（上一道 A01 已報 100 件）」 hint is hidden so the operator sees one number only.
assert.equal(await bl.locator("#reportSheet [data-report-limit-hint]").count(), 0, "blocked + max sentence → old per-report hint hidden in the sheet");
assert.equal(await bl.locator("[data-report-limit-hint]:visible").count(), 0, "and nowhere visible");
assert.equal(await bl.locator("#reportSheet").innerText().then(t => /目前最多可報/.test(t)), false, "no 目前最多可報 anywhere in the sheet");
const blText = await bl.locator("#singleStationReportPanel").innerText();
assert.doesNotMatch(blText, /可報|先領|guard|QTY_EXCEEDS|30/, `no technical numbers for operators: ${blText}`);
assert.equal(await bl.locator('.station-report-simple-status.is-error:visible, #reportSubmitError:visible, #singleStationReportPanel .batch-notice.is-error:visible').count(), 1, "exactly one red sentence");
assert.equal(await bl.locator("#reportForm .submit-report").innerText(), "改數量", "hard quantity reject: no resubmission button");
await sheetShot(bl, "05-operator-blocked.png");
const blRequests = requestUrls.length;
const blCommands = calls.commands.length;
await bl.locator("#completedQty").blur();
await bl.locator("#reportForm .submit-report").click();
await bl.waitForTimeout(400);
await bl.locator("#reportForm .submit-report").press("Enter");
await bl.waitForTimeout(400);
assert.equal(calls.commands.length, blCommands, "改數量 sends no command");
assert.equal(requestUrls.length, blRequests, `改數量 makes no request at all: ${requestUrls.slice(blRequests).join(" | ")}`);
assert.equal(await bl.evaluate(() => document.activeElement?.id), "completedQty", "改數量 returns focus to the quantity field");
assert.equal(await bl.locator("#reportForm .submit-report").innerText(), "改數量");
// Operator changes the number → the button is a normal retry again and the sentence follows the field.
await bl.locator("#completedQty").fill("950");
assert.equal(await bl.locator("#reportForm .submit-report").innerText(), "重新送出", "after editing the quantity the retry is back");
assert.equal(await bl.locator('[data-simple-report-status="error"]').innerText(),
  "這一道最多只能報 950 件（目前填 950 件）。請改成 950 件以內再送出；機台上真的做比較多，請告訴生管。");
await bl.locator("#reportForm .submit-report").click();
await bl.waitForFunction((n) => machtileStationReportState(machtileBatchRow("A04")).phase === "previewed"
  && machtileStationReportState(machtileBatchRow("A04")).args?.p_good_qty === 30, null, { timeout: 8000 });
assert.deepEqual(calls.commands.slice(blCommands).map(c => [c.p_preview, c.p_good_qty]), [[true, 30]], "edited quantity → one new preview, nothing else");
await bl.locator("#completedQty").fill("958");
await bl.evaluate(() => { machtileStationReportState(machtileBatchRow("A04")).phase = "idle"; machtileStationReportState(machtileBatchRow("A04")).result = null; machtileRenderSingleStationReport(); });
await bl.locator("#reportForm .submit-report").click();
await bl.waitForFunction(() => document.querySelector("#reportForm .submit-report")?.textContent === "改數量");
await bl.evaluate(() => { machtileAuthState.role = "admin"; machtileRenderSingleStationReport(); });
assert.equal(await bl.locator("[data-station-report-tech]").count(), 1, "admin keeps 技術細節");
await bl.locator("[data-station-report-tech] > summary").click();
assert.equal(await bl.locator("#reportSheet [data-report-limit-hint]").count(), 0, "admin tech panel also drops the old hint while the max sentence shows");
const adminText = await bl.locator("[data-station-report-tech]").innerText();
assert.match(adminText, /目前可報 30 件/, "admin sees the technical available quantity");
assert.match(adminText, /預估先領 38 件/);
assert.equal(await bl.locator('#singleStationReportPanel [data-station-report-preview="A04"]').isVisible(), true, "admin keeps 先預覽");
assert.equal(await bl.locator('[data-simple-report-status="error"]').innerText(), qtyMaxText, "admin still gets the same plain sentence on top");
await sheetShot(bl, "06-admin-view.png");
await bl.locator("[data-station-report-tech]").screenshot({ path: path.join(implShots, "07-admin-tech-details.png") });
await bl.close();
// Missing number in the preview → today's sentence, but still 改數量 and still no resubmission.
previewBlockedNoNumber = true;
const bn = await openOperatorPage();
await bn.locator("#reportForm .submit-report").click();
await bn.waitForFunction(() => document.querySelector('[data-simple-report-status="error"]'));
assert.equal(await bn.locator('[data-simple-report-status="error"]').innerText(), "這次數量比可以報的還多，請確認機台數字是這張單的。", "no number → fallback sentence");
assert.equal(await bn.locator("#reportForm .submit-report").innerText(), "改數量");
const bnCommands = calls.commands.length;
await bn.locator("#reportForm .submit-report").click();
await bn.waitForTimeout(400);
assert.equal(calls.commands.length, bnCommands, "fallback 改數量 also sends nothing");
assert.equal(await bn.evaluate(() => document.activeElement?.id), "completedQty");
await bn.close();
previewBlockedNoNumber = false;
console.log("PASS hard QTY_EXCEEDS_AVAILABLE: max number + 改數量 (no send), edit → 重新送出, missing number → fallback");
// ---- 上一道擋住（owner 2026-11-14「照建議」；prevStepNotifyCore.js）----
// ① 旗標全關：被上一道擋也不多任何東西、不打任何新 RPC
previewBlockedCode = "QTY_EXCEEDS_AVAILABLE"; currentMachine = "A04";
const psOff = await openOperatorPage();
await psOff.locator("#reportForm .submit-report").click();
await psOff.waitForFunction(() => document.querySelector('[data-simple-report-status="error"]'));
assert.equal(await psOff.locator("[data-prev-step-block]").count(), 0, "flags off: no prev-step block");
assert.equal(requestUrls.filter(u => /prev_step_block/.test(u)).length, 0, "flags off: no prev-step RPC");
await psOff.close();
// ② enablePrevStepNotify：一句白話（卡在 A01 第 1 道、差 8 件、找誰）＋「通知生管」→ 一次 RPC，payload 照雲端合約
prevStepFlags = "enablePrevStepNotify:true,";
const psOn = await openOperatorPage();
const psCommands = calls.commands.length;
await psOn.locator("#reportForm .submit-report").click();
await psOn.waitForFunction(() => document.querySelector("#singleStationReportPanel [data-prev-step-block]"));
assert.equal(await psOn.locator("[data-prev-step-block]:visible").count(), 1, "operator sees exactly one prev-step block");
const psText = await psOn.locator("#singleStationReportPanel [data-prev-step-block-text]").innerText();
assert.equal(psText, "卡在上一道 A01（第 1 道，車床）：還差 8 件。請找 A01 先報工；A01 已做完沒報，請找生管。", psText);
assert.equal(await psOn.locator('[data-simple-report-status="error"]').count(), 1, "the original plain sentence stays");
await sheetShot(psOn, "20-prev-step-block.png");
await psOn.locator("#singleStationReportPanel [data-prev-step-notify]").click();
await psOn.waitForFunction(() => document.querySelector('#singleStationReportPanel [data-prev-step-notify-status="sent"]'));
assert.equal(await psOn.locator("#singleStationReportPanel [data-prev-step-notify-status]").innerText(), "已通知生管，生管會在管理頁看到。");
assert.equal(await psOn.locator("[data-prev-step-notify]").count(), 0, "button gone after a successful notice (every surface)");
assert.equal(calls.prevStepNotify.length, 1, "exactly one notify RPC");
const psPayload = calls.prevStepNotify[0].p_payload;
assert.deepEqual({ ...psPayload, message: undefined }, { machine_code: "A04", work_order_no: "XX01202604140011", process_order: 2, reason_code: "QTY_EXCEEDS_AVAILABLE",
  blocking_machine_code: "A01", blocking_process_order: 1, blocking_step_name: "車床", blocking_vendor_name: null, short_qty: 8, message: undefined }, JSON.stringify(psPayload));
assert.match(psPayload.message, /^A04 XX01202604140011 第 2 道被擋：卡在上一道 A01/);
assert.equal(calls.commands.slice(psCommands).filter(c => !c.p_preview).length, 0, "notify never sends a report");
await psOn.close();
previewBlockedCode = "";
// ③ 管理頁看板（生管）：讀 RPC、顯示一行、按「已處理」→ resolve RPC、列消失；作業員看不到看板
prevStepBoardRows = [{ id: id(991), machine_code: "A03", work_order_no: "XX01202606120005", process_order: 3, reason_code: "PREVIOUS_STEP_OPEN",
  blocking_machine_code: "A05", blocking_process_order: 2, blocking_step_name: null, blocking_vendor_name: null, short_qty: null,
  message: "m", status: "open", notify_count: 2, first_notified_at: "2026-11-14T01:00:00Z", last_notified_at: "2026-11-14T02:00:00Z", resolved_at: null, resolution_note: null }];
const board = await context.newPage();
board.on("pageerror", error => errors.push(error.message));
await board.goto(base, { waitUntil: "domcontentloaded" });
await board.waitForFunction(() => document.getElementById("dataSourceLabel")?.textContent.includes("Supabase"));
await board.evaluate(() => { machtileAuthState.role = "operator"; renderAlerts(); });
assert.equal(await board.locator("#prevStepBoard").isHidden(), true, "operator: board stays hidden");
await board.evaluate(() => { machtileAuthState.role = "planner"; switchView("alerts"); renderAlerts(); });
await board.waitForFunction(() => document.querySelector("[data-prev-step-board-row]"));
const boardText = await board.locator("#prevStepBoard").innerText();
assert.match(boardText, /A03 工單 XX01202606120005 第 3 道/);
assert.match(boardText, /上一道 A05（第 2 道）還沒關站。請找 A05 關站，或找生管。/);
assert.match(boardText, /通知 2 次/);
await board.locator(`[data-prev-step-resolve="${id(991)}"]`).click();
await board.waitForFunction(() => document.querySelector('[data-prev-step-board-state="empty"]'));
assert.deepEqual(calls.prevStepResolve, [{ p_id: id(991), p_note: null }]);
await board.close();
prevStepBoardRows = [];
// ④ REPORT #9 hideLegacyReportForStationMachines：Factory 關掉這台智慧報工（guard report_enabled=false）時，
//    必須保留直接寫 production_reports 的唯一報工路徑。
prevStepFlags = "hideLegacyReportForStationMachines:true,"; guardEnabled = false;
const legacy = await context.newPage();
legacy.on("pageerror", error => errors.push(error.message));
await legacy.goto(base, { waitUntil: "domcontentloaded" });
await legacy.waitForFunction(() => document.getElementById("dataSourceLabel")?.textContent.includes("Supabase"));
await legacy.locator("[data-open-report]:visible").first().click();
await legacy.locator('#reportForm [data-report-type="noon"]').click();
await legacy.waitForFunction(() => !document.querySelector("#reportForm .submit-report").hidden);
await legacy.locator("#completedQty").fill("930");
const legacyReports = calls.reports.length;
await legacy.locator("#reportForm .submit-report").click();
for (let attempt = 0; attempt < 100 && calls.reports.length === legacyReports; attempt += 1) await legacy.waitForTimeout(50);
assert.equal(calls.reports.length, legacyReports + 1, "Factory-disabled smart report keeps the legacy production_reports POST");
await legacy.close();

// B 機退回洞 fieldReportBlockedMachines：工廠關掉或 APP 名單拿掉，都不可退回 field_report_upsert（0 筆）；今日開工照舊
prevStepFlags = 'fieldReportBlockedMachines:["A04"],';
for (const offList of [false, true]) {
  const hole = await context.newPage();
  hole.on("pageerror", error => errors.push(error.message));
  await hole.goto(base, { waitUntil: "domcontentloaded" });
  await hole.waitForFunction(() => document.getElementById("dataSourceLabel")?.textContent.includes("Supabase"));
  if (offList) await hole.evaluate(() => { config.stationReportMachines = ["A01"]; machtileRefreshCardSections(); });
  const holeCard = hole.locator("article.machine-tile-card").filter({ has: hole.getByRole("heading", { name: /^A04/ }) }).first();
  await holeCard.locator("[data-report-not-open], .machine-report-button").first().waitFor({ state: "attached", timeout: 8000 });
  assert.equal(await holeCard.locator("[data-report-not-open]").count() > 0, offList, "only a machine off the APP list shows the not-open note");
  if (offList) assert.equal(await holeCard.locator(".machine-report-button, .machine-finish-button").count(), 0, "report / finish keys are hidden when not opened");
  else assert.ok(await holeCard.locator(".machine-report-button").count() > 0, "still on the APP list: the key stays");
  await hole.locator("[data-open-report]:visible").first().click();
  await hole.locator('#reportForm [data-report-type="noon"]').click();
  await hole.waitForFunction(() => !document.querySelector("#reportForm .submit-report").hidden);
  if (!offList) await hole.waitForFunction(() => machtileBatchState.stationReportSettings.status === "loaded");
  await hole.locator("#completedQty").fill("930");
  const holeReports = calls.reports.length, holeCommands = calls.commands.length;
  await hole.locator("#reportForm .submit-report").click();
  await hole.waitForFunction((text) => document.getElementById("reportSubmitError")?.textContent.includes(text), offList ? "這台還沒開放 APP 報工，請照舊用舊 MES" : "智慧報工現在不能用", { timeout: 5000 });
  await hole.waitForTimeout(800);
  assert.deepEqual([calls.reports.length, calls.commands.length], [holeReports, holeCommands], "0 writes on the legacy path");
  assert.equal(await hole.evaluate(() => machtileLegacyReportBlocked("A04", "dailyStart")), false, "today-start is untouched");
  await hole.close();
}
prevStepFlags = "hideLegacyReportForStationMachines:true,";

// Factory 同步設定已載入且這台確實開啟智慧報工時，legacy helper 必須擋住直接 POST。
guardEnabled = true;
const smartLegacyBlocked = await context.newPage();
smartLegacyBlocked.on("pageerror", error => errors.push(error.message));
await smartLegacyBlocked.goto(base, { waitUntil: "domcontentloaded" });
await smartLegacyBlocked.waitForFunction(() => document.getElementById("dataSourceLabel")?.textContent.includes("Supabase"));
await smartLegacyBlocked.locator("[data-open-report]:visible").first().click();
await smartLegacyBlocked.locator('#reportForm [data-report-type="noon"]').click();
await smartLegacyBlocked.waitForFunction(() => machtileBatchState.stationReportSettings.status === "loaded");
const smartLegacyReports = calls.reports.length;
assert.equal(await smartLegacyBlocked.evaluate(() => machtileLegacyReportBlocked("A04", "noon")), true, "Factory-enabled smart report blocks the legacy path");
assert.equal(calls.reports.length, smartLegacyReports, "blocked legacy path does not POST production_reports");
await smartLegacyBlocked.close();
prevStepFlags = ""; guardEnabled = true;
console.log("PASS prev-step block: flags off unchanged; hint + 通知生管 payload; planner board + resolve; legacy fallback preserved unless Factory enables smart reporting (REPORT #9)");
previewBlockedCode = ""; starterUserId = null;
console.log("PASS single report simplified operator view (one button, receipt cancel, blocked, admin details)");

// Owner 2026-10-31: the machine counter includes defects. Total semantics on:
// good = machine total - (goodDone + failDone) - this-time defects.
currentMachine = "A04"; reportedOutput = 750; reportedFail = 0; freshReadEnabled = true; noStartCounter = true;
const defectTotal = await context.newPage();
defectTotal.on("pageerror", error => errors.push(error.message));
await defectTotal.goto(base, { waitUntil: "domcontentloaded" });
await defectTotal.waitForFunction(() => document.getElementById("dataSourceLabel")?.textContent.includes("Supabase"));
await defectTotal.evaluate(() => { config.reportTotalSemanticsEnabled = true; machtileAuthState.role = "admin"; });
await defectTotal.locator("[data-open-report]:visible").first().click();
await defectTotal.locator('#reportForm [data-report-type="noon"]').click();
await defectTotal.evaluate(() => machtileRefreshReportTotalState(selectedOrder));
await defectTotal.waitForFunction(() => reportTotalState.status === "ready" && reportTotalState.reported === 750 && reportTotalState.failReported === 0);
await defectTotal.locator("#completedQty").fill("761");
await defectTotal.waitForFunction(() => document.querySelector("[data-simple-report-defect]"));
await defectTotal.locator("[data-simple-report-defect]").check();
await defectTotal.locator("#defectQty").fill("1");
assert.equal(await defectTotal.locator("#simpleReportHint").innerText(), "這次良品 10 件、不良 1 件", "simplified operator hint uses the defect-aware result (761 − 750 − 1)");
assert.equal(await defectTotal.locator("#reportCounterPreview").textContent(), "系統已報 750 → 送出後 = 761；這次良品 10 件、不良 1 件", "live hint shows the good/defect split");
assert.deepEqual(await defectTotal.evaluate(() => { const r = reportCounterCalculation(); return { valid: r.valid, good: r.delta, fail: r.fail }; }), { valid: true, good: 10, fail: 1 }, "761 - 750 - 1 defect = 10 good");
const defectCommandsBefore = calls.commands.length;
await defectTotal.locator("[data-station-report-tech] > summary").click();
await defectTotal.locator('#simpleReportReason [data-station-report-reason="A04"]').selectOption("尺寸不良");
await defectTotal.locator('#singleStationReportPanel [data-station-report-preview="A04"]').click();
await defectTotal.waitForFunction(() => document.querySelector('#singleStationReportPanel [data-station-report-confirm="A04"]'));
const defectPreview = calls.commands.slice(defectCommandsBefore).find(command => command.p_preview);
assert.equal(defectPreview.p_good_qty, 10, "smart-report preview sends good 10, not 11");
assert.equal(defectPreview.p_fail_qty, 1);
// F1: the preview reread sees failDone 5 → good is recomputed from the fresh baseline, never the stale 10.
reportedFail = 5;
const staleCommandsBefore = calls.commands.length;
await defectTotal.evaluate(() => { const flow = machtileStationReportState(machtileBatchRow("A04")); flow.phase = "idle"; flow.preview = null; flow.result = null; flow.error = ""; });
await defectTotal.evaluate(() => machtileStationReportSubmitPreview("A04"));
const waitPreviewCommand = async (after) => {
  for (let i = 0; i < 100; i++) {
    const hit = calls.commands.slice(after).find(command => command.p_preview);
    if (hit) return hit;
    await defectTotal.waitForTimeout(50);
  }
  return null;
};
const freshPreview = await waitPreviewCommand(staleCommandsBefore);
assert.equal(freshPreview?.p_good_qty, 5, "preview after a fresh reread sends the fresh good 5 (761 - 750 - 5 - 1)");
assert.equal(await defectTotal.evaluate(() => machtileStationReportState(machtileBatchRow("A04")).singleReport.previewGood), 5);
reportedFail = 0;
await defectTotal.evaluate(() => machtileRefreshReportTotalState(selectedOrder));
await defectTotal.waitForFunction(() => reportTotalState.failReported === 0);
await defectTotal.evaluate(() => { const flow = machtileStationReportState(machtileBatchRow("A04")); flow.phase = "idle"; flow.preview = null; flow.result = null; flow.error = ""; });
await defectTotal.evaluate(() => machtileStationReportSubmitPreview("A04"));
await defectTotal.waitForFunction(() => document.querySelector('#singleStationReportPanel [data-station-report-confirm="A04"]'));
reportedFail = 5;
await defectTotal.evaluate(() => machtileRefreshReportTotalState(selectedOrder));
assert.equal(await defectTotal.locator("#reportCounterPreview").textContent(), "系統已報 755 → 送出後 = 761；這次良品 5 件、不良 1 件", "already-reported defects move the baseline");
assert.equal(await defectTotal.evaluate(() => reportCounterCalculation().delta), 5, "failDone 5 → good 5");
// The preview was taken with failDone 0; a final after failDone changed is blocked with zero writes.
const defectFinalsBefore = calls.commands.filter(command => !command.p_preview).length;
await defectTotal.evaluate(() => machtileStationReportSubmitFinal("A04"));
await defectTotal.waitForFunction(() => document.querySelector("#singleStationReportPanel")?.textContent.includes("已報數量已改變，請重新預覽"));
assert.equal(calls.commands.filter(command => !command.p_preview).length, defectFinalsBefore, "changed reported defects after preview blocks the final");
await defectTotal.evaluate(() => { const flow = machtileStationReportState(machtileBatchRow("A04")); flow.phase = "idle"; flow.error = ""; flow.preview = null; machtileRenderStationReportSurfaces(); });
await defectTotal.locator("#defectQty").fill("7");
assert.equal(await defectTotal.locator("#reportCounterPreview").textContent(), "不良數比這次多出來的件數還多，請確認", "this-time defects above the added parts are blocked");
assert.equal(await defectTotal.evaluate(() => validateReportForm("noon")), "不良數比這次多出來的件數還多，請確認");
await defectTotal.locator("#defectQty").fill("6");
assert.equal(await defectTotal.evaluate(() => validateReportForm("noon")), "", "fail-only (good 0, defect 6) is not blocked by the zero-report rule; factory FAIL_ONLY ack decides");
// failDone unknown (legacy progress has no reliable fail total)
await defectTotal.evaluate(() => { reportTotalState = { ...reportTotalState, failReported: null }; updateReportCounterPreview(); });
await defectTotal.locator("#defectQty").fill("0");
assert.equal(await defectTotal.locator("#reportCounterPreview").textContent(), "系統已報 750 → 送出後 = 761；這次良品 11 件、不良 0 件", "failDone unknown + fail 0 behaves as before");
await defectTotal.locator("#defectQty").fill("1");
assert.equal(await defectTotal.locator("#reportCounterPreview").textContent(), "暫時無法核對已報不良數，請稍後再按", "failDone unknown + fail > 0 fails closed");
assert.equal(await defectTotal.evaluate(() => validateReportForm("noon")), "暫時無法核對已報不良數，請稍後再按");
// F5 + F3: finish prefill = reported good + reported defect; short completion compares planned vs GOOD.
reportedFail = 5;
await defectTotal.evaluate(async () => { activeReportType = "finish"; setReportDefaults(selectedOrder); await machtileRefreshReportTotalState(selectedOrder, { prefill: true }); });
assert.equal(await defectTotal.locator("#completedQty").inputValue(), "755", "finish prefill = 750 good + 5 defect (machine total so far)");
await defectTotal.locator("#completedQty").fill("761");
await defectTotal.locator("#defectQty").fill("1");
const shortGap = await defectTotal.evaluate(() => ({ hidden: document.getElementById("shortCompletionSection")?.hidden, text: document.querySelector("[data-short-completion-gap]")?.textContent || "" }));
assert.equal(shortGap.hidden, false, "short completion shows when good total 755 < planned 1000");
assert.match(shortGap.text, /239/, `差幾件（L-193 不良也扣）= 1000 - 761 = 239: ${shortGap.text}`);
// 完工防呆在「機台總數含不良」語意下用同一個良品合計（已報良品＋這次良品）→ L-193：不良也扣，差 1000 − 761 = 239
const guardTotalSemantics = await defectTotal.evaluate(() => {
  const { planned, total } = machtileCloseShortGuardQuantities(selectedOrder);
  return MachTileCloseShortGuardCore.decide({ reportType: "finish", planned, total });
});
assert.deepEqual([guardTotalSemantics.action, guardTotalSemantics.gap], ["ask", 239], "close-short guard uses reported good + this-time good under total semantics");
await defectTotal.evaluate(() => { activeReportType = "noon"; });
await defectTotal.close();
reportedOutput = 920; reportedFail = 0; freshReadEnabled = false; noStartCounter = false;
console.log("PASS total semantics subtract reported and this-time defects from the machine total");

currentMachine = "A04"; guardFails = true;
const failedGuard = await context.newPage();
await failedGuard.goto(base, { waitUntil: "domcontentloaded" });
await failedGuard.waitForFunction(() => document.getElementById("dataSourceLabel")?.textContent.includes("Supabase"));
await failedGuard.locator("[data-open-report]:visible").first().click();
await failedGuard.locator('#reportForm [data-report-type="noon"]').click();
await failedGuard.waitForFunction(() => document.querySelector("#singleStationReportPanel")?.textContent.includes("智慧報工後端尚未同步"));
const failedState = await failedGuard.evaluate(() => ({ submitHidden: document.querySelector("#reportForm .submit-report").hidden, submitDisabled: document.querySelector("#reportForm .submit-report").disabled, panelHidden: document.querySelector("#singleStationReportPanel").hidden, allowlisted: machtileSingleStationReportAllowlisted("A04") }));
assert.equal(failedState.submitHidden, false, `guard failure keeps its disabled primary action visible: ${JSON.stringify(failedState)}`);
assert.equal(failedState.submitDisabled, true, "guard failure remains fail-closed");
assert.match(await failedGuard.locator("#reportSubmitError").innerText(), /智慧報工後端尚未同步/, "guard failure remains visible above submit");
assert.equal(await failedGuard.locator("[data-station-report-reload-guard]").innerText(), "重新載入設定");
guardFails = false;
await failedGuard.locator("[data-station-report-reload-guard]").click();
await failedGuard.waitForFunction(() => !document.querySelector("#reportForm .submit-report").disabled);
assert.equal(await failedGuard.locator("#reportForm .submit-report").innerText(), "送出報工", "guard reload restores the one primary action");

// C-068: a first final intent that lands while preview/final state is busy must not be silent.
// It is deliberately not queued: the busy guard must keep the final write count at zero.
const busyClick = await context.newPage();
await busyClick.goto(base, { waitUntil: "domcontentloaded" });
await busyClick.waitForFunction(() => document.getElementById("dataSourceLabel")?.textContent.includes("Supabase"));
const busyFinalsBefore = calls.commands.filter(command => !command.p_preview).length;
const busyFeedback = await busyClick.evaluate(async () => {
  const flow = machtileStationReportState(machtileBatchRow("A04"));
  Object.assign(flow, { phase: "submitting-preview", preview: null, result: null, error: "" });
  await machtileStationReportSubmitFinal("A04");
  return document.getElementById("toast")?.textContent || "";
});
assert.equal(busyFeedback, "處理中，請稍候", "busy first final click gives immediate operator feedback");
assert.equal(calls.commands.filter(command => !command.p_preview).length, busyFinalsBefore, "busy first click never queues or duplicates a final submit");
await busyClick.close();

assert.deepEqual(errors, []);
console.log("PASS single station smart report browser contract");
await browser.close();
await new Promise(resolve => server.close(resolve));
