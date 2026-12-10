// [followup 1211] 守門盲區（本台列誤帶整道）＋完工表單「還差幾件」扣別台已報。
// 原檔頭：B07（新機台，計數器從 0）接手 B04 已報 108 的單：本台基準＝本台已報，不是整道。
// 全部 mock，不連雲端／工廠。涵蓋：B07 0→111 報 111、分次 60 再 111、B04 同台續報不變、超過 111、讀不到分台資料。
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const root = path.dirname(fileURLToPath(import.meta.url));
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
const fake = "https://b07-baseline.test";
const id = n => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const tenantId = id(1), workOrderId = id(101), processId = id(301);
const WO = "XX01202609170004";
const previewResult = {
  status: "previewed", allowed: true, guard_code: null, hard: false, message: "可送出",
  available: 111, supply: 219, done_c: 0, prev_index_sn: 0, prev_kind: "NONE", predicted_ac03_qty: 0,
  order_qty: 219, order_start: "2026-12-01", shown_at: "2026-12-11T01:00:00.000Z",
  legacy_snapshot: { report: { guard: { code: "", hard: false, message: "可送出", Details: { available: 111, supply: 219, done_c: 0, order_start: "2026-12-01", effective_need: 219 } } } },
};
const calls = { commands: [] };
// 每個情境改這些：目前機台、batch_report_progress 回的列（null＝回空陣列，讀不到本台列）、其他機台列、讀失敗開關
let machine = "B07";
let progressRow = null;
let legacyStationRows = [];
let legacyStationFails = false;
let appQtyCompleted = 0;

const browser = await chromium.launch(process.env.MACHTILE_CHROMIUM_EXECUTABLE ? { executablePath: process.env.MACHTILE_CHROMIUM_EXECUTABLE } : {});
const context = await browser.newContext({ viewport: { width: Number(process.env.VIEW_W || 800), height: 1100 }, serviceWorkers: "block" });
await context.route("**/*", async route => {
  const req = route.request(); const url = new URL(req.url());
  if (url.origin === fake) {
    const json = body => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
    const p = url.pathname;
    if (p.endsWith("/rpc/machtile_get_station_report_guard_config")) return json({ factory_synced: true, machine_code: machine, report_enabled: true, report_enabled_machines: { [machine]: true }, fail_reason_codes: ["尺寸不良", "其他"] });
    if (p.endsWith("/v_work_order_cards")) return json([{ id: workOrderId, tenant_id: tenantId, work_order_no: WO, part_no: "GQ7Q", part_name: "試點件", quantity: 219, due_date: "2026-12-20", priority: "normal", work_order_status: "in_progress", current_process_id: processId, current_process_name: "銑床", current_process_status: "running", machine_name: machine, qty_completed: appQtyCompleted, qty_defect: 0, progress_percent: 0, last_report_at: "2026-12-10T03:00:00Z", current_process_off_station: false }]);
    if (p.endsWith("/v_machine_management_cards")) return json([{ id: id(201), machine_code: machine, machine_name: machine, machine_type: "銑床", status: "running", display_order: 1 }]);
    if (p.endsWith("/work_order_processes") && url.searchParams.get("select")?.includes("legacy_index_sn")) return json([{ id: processId, legacy_index_sn: 1, manufacture_ii_id: "MII-42", simulation_id: "Y011BG35APT0", work_orders: { part_no: "GQ7Q" } }]);
    if (p.endsWith("/work_order_processes") && url.searchParams.get("select")?.includes("qty_completed") && !url.searchParams.get("select")?.includes("machines!")) return json([{ id: processId, qty_completed: appQtyCompleted, qty_defect: 0 }]);
    if (p.endsWith("/app_users")) return json([{ id: id(901), name: "試點員", legacy_user_id: "TEST-001" }]);
    if (p.endsWith("/legacy_station_progress")) {
      if (legacyStationFails) return route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ message: "down" }) });
      return json(legacyStationRows);
    }
    if (p.endsWith("/rpc/batch_report_progress")) {
      return json(progressRow ? [{ process_id: processId, work_order_no: WO, process_order: 1, machine_code: machine, pending_output: 0, pending_fail: 0, pending_count: 0, last_report_at: "2026-12-10T03:00:00Z", actual_start_at: "2026-12-10T00:00:00Z", legacy_fail: 0, ...progressRow }] : []);
    }
    if (p.endsWith("/production_reports") && req.method() === "GET" && url.searchParams.get("select") === "report_type,report_payload,created_at") return json([]);
    if (p.endsWith("/rpc/machtile_submit_station_report")) {
      const body = req.postDataJSON(); calls.commands.push(body);
      return json(body.p_preview
        ? { command_uuid: body.p_command_uuid, command_type: "report_preview", status: "previewed", preview_result: { ...previewResult, command_uuid: body.p_command_uuid } }
        : { command_uuid: body.p_command_uuid, command_type: "report", status: "applied", good_qty: body.p_good_qty, fail_qty: body.p_fail_qty });
    }
    if (p.endsWith("/production_reports") && req.method() === "POST") return json([req.postDataJSON()]);
    return json([]);
  }
  if (url.origin === base.slice(0, -1)) {
    if (url.pathname === "/config.js") return route.fulfill({ contentType: "text/javascript", body: `window.MACHTILE_CONFIG={authMode:"dev-nologin",supabaseUrl:"${fake}",supabaseAnonKey:"test",useSupabase:true,enableStationReport:true,stationReportMachines:["B04","B07"],enableShortCompletion:true,enableFinishButton:true,enableFinishClose:true,finishCloseMachines:["B04","B07"],shortCompletionMachines:["B04","B07"],ownMachineBaselineGuardMachines:["B07"],reportTotalSemanticsEnabled:true,stationCommandMachines:["B04","B07"],disableServiceWorker:true};` });
    return route.continue();
  }
  return route.abort();
});

// 開報工視窗、等基準讀完（成功＝ready、失敗＝error），回傳頁面
async function open(m, row, { stationRows = [], stationFails = false, completed = 0 } = {}) {
  machine = m; progressRow = row; legacyStationRows = stationRows; legacyStationFails = stationFails; appQtyCompleted = completed;
  calls.commands.length = 0;
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.goto(base, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => typeof machtileRenderSingleStationReport === "function");
  await page.waitForFunction(() => document.getElementById("dataSourceLabel")?.textContent.includes("Supabase"));
  await page.locator("[data-open-report]:visible").first().click();
  await page.locator('#reportForm [data-report-type="noon"]').click();
  await page.evaluate(async () => { config.reportTotalSemanticsEnabled = true; await machtileRefreshReportTotalState(selectedOrder); });
  page.errors = errors;
  return page;
}
const hint = async (page, total, fail) => {
  await page.locator("#completedQty").fill(String(total));
  if (fail) { await page.locator("[data-simple-report-defect]").check(); await page.locator("#defectQty").fill(String(fail)); }
  return page.locator("#simpleReportHint").innerText();
};
const calc = page => page.evaluate(() => { const c = reportCounterCalculation(); return { valid: c.valid, code: c.code, good: c.delta, baseline: c.baseline, message: c.message }; });

const B04 = { machine_code: "B04", process_order: 1, legacy_output: 108 };
const own = n => ({ machine_code: "B07", process_order: 1, legacy_output: n });
const blockedText = /B07 這台這張單的已報數（108 件）跟 B04 的一模一樣/;

// ① 盲區：B07 本台列誤帶整道 108（跟 B04 一樣）→ 填 111 擋下並說白話，不送命令
{
  const page = await open("B07", { legacy_output: 108 }, { stationRows: [B04, own(108)] });
  assert.match(await hint(page, 111), blockedText, "本台 108＝B04 108 → 擋");
  assert.equal((await calc(page)).valid, false);
  assert.equal(calls.commands.length, 0);
  await page.close();
  // 別台合計相等也擋：B04 60＋B05 48＝108
  const sum = await open("B07", { legacy_output: 108 }, { stationRows: [{ machine_code: "B04", process_order: 1, legacy_output: 60 }, { machine_code: "B05", process_order: 1, legacy_output: 48 }, own(108)] });
  assert.match(await hint(sum, 111), /B07 這台這張單的已報數（108 件）跟 B04 的一模一樣/, "合計相等也擋");
  await sum.close();
}

// ② 反例：不可誤擋
{
  // B07 已報 1、B04 108 → 再報照常（111 → 這次 110）
  const one = await open("B07", { legacy_output: 1 }, { stationRows: [B04, own(1)] });
  assert.equal(await hint(one, 111), "這次良品 110 件、不良 0 件", "B07 已報 1 再報不擋");
  await one.close();
  // B07 已報 60（對不上 108）不擋（原有 ② 情境）
  const sixty = await open("B07", { legacy_output: 60 }, { stationRows: [B04, own(60)] });
  assert.equal(await hint(sixty, 111), "這次良品 51 件、不良 0 件");
  await sixty.close();
  // 單台做整道：只有 B07 自己 108 → 沒有別台已報，不擋
  const solo = await open("B07", { legacy_output: 108 }, { stationRows: [own(108)] });
  assert.equal(await hint(solo, 111), "這次良品 3 件、不良 0 件", "單台做整道不擋");
  await solo.close();
  // 非守門機台 B04 自己 108、B07 剛好也 108 → B04 完全不經過守門
  const b04 = await open("B04", { legacy_output: 108 }, { stationRows: [B04, own(108)] });
  assert.equal(await hint(b04, 219), "這次良品 111 件、不良 0 件", "B04 不受影響");
  await b04.close();
  // 分台表讀失敗但本台已有列（legacy）→ 沿用原行為放行
  const down = await open("B07", { legacy_output: 108 }, { stationFails: true });
  assert.equal(await hint(down, 111), "這次良品 3 件、不良 0 件", "legacy 路徑讀不到分台表＝原行為");
  await down.close();
}

// ③ 完工表單：短交「差幾件」換機台的道扣別台已報
const gap = async (page, total) => { await page.evaluate(() => setReportType("finish")); await page.evaluate(async () => { await machtileRefreshReportTotalState(selectedOrder); }); await page.waitForTimeout(300); await page.locator("#completedQty").fill(String(total)); return (await page.locator("#shortCompletionSection").innerText()).replace(/\s+/g, " "); };
{
  const page = await open("B07", { legacy_output: 0 }, { stationRows: [B04, own(0)] });
  const t0 = await gap(page, 0);
  assert.match(t0, /差 111 件/, "B07 0 件、B04 已報 108 → 整道還差 111（不是 219）"); assert.doesNotMatch(t0, /219/);
  assert.match(await gap(page, 50), /差 61 件/, "B07 做 50 → 還差 61");
  if (process.env.B07_FU_SHOTS) await page.locator("#reportForm").screenshot({ path: `${process.env.B07_FU_SHOTS}/finish-gap-${process.env.VIEW_W || 800}.png` });
  await page.close();
  // 沒有別台已報 → 照舊（219 − 本台）
  const solo = await open("B07", { legacy_output: 0 }, { stationRows: [own(0)] });
  assert.match(await gap(solo, 0), /差 219 件/, "沒有別台已報＝顯示不變");
  await solo.close();
  // B04（非守門）：照舊 219 − 150
  const b04 = await open("B04", { legacy_output: 108 }, { stationRows: [B04] });
  assert.match(await gap(b04, 150), /差 69 件/, "B04 顯示不變");
  await b04.close();
  // 送出語意不變：B07 total 0 < 219 仍顯示短交區（是否短交只看本台 total）
  const sem = await open("B07", { legacy_output: 0 }, { stationRows: [B04, own(0)] });
  await gap(sem, 0);
  assert.equal(await sem.locator("#shortCompletionSection").isVisible(), true);
  await sem.close();
}

await browser.close();
server.close();
console.log("b07FollowupGuards browser test passed");
