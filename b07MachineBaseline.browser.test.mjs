// B07（新機台，計數器從 0）接手 B04 已報 108 的單：本台基準＝本台已報，不是整道。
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
const context = await browser.newContext({ viewport: { width: 800, height: 1100 }, serviceWorkers: "block" });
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
    if (url.pathname === "/config.js") return route.fulfill({ contentType: "text/javascript", body: `window.MACHTILE_CONFIG={authMode:"dev-nologin",supabaseUrl:"${fake}",supabaseAnonKey:"test",useSupabase:true,enableStationReport:true,stationReportMachines:["B04","B07"],ownMachineBaselineGuardMachines:["B07"],reportTotalSemanticsEnabled:true,stationCommandMachines:["B04","B07"],disableServiceWorker:true};` });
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

// ① B07 新機台：本台列 legacy_output=0（派工橋對掛上的機台補 0），B04 的 108 不在本台基準 → 填 111 報 111
{
  const page = await open("B07", { legacy_output: 0 }, { stationRows: [{ machine_code: "B04", process_order: 1, legacy_output: 108 }] });
  assert.equal(await hint(page, 111), "這次良品 111 件、不良 0 件", "B07 從 0 做完 111，填機台顯示 111 就報 111");
  assert.match(await page.locator("#simpleReportSummary [data-simple-report-baseline]").innerText(), /^這次加 111 件（這台這張單已報 0 → 111 件）$/, "確認文字：這次加 111、本台 0 → 111");
  assert.equal((await calc(page)).baseline, 0);
  // 真的送出：預覽 command 帶 111
  await page.locator("#reportForm .submit-report").click();
  await page.waitForFunction(() => document.querySelector("#stationReportBackgroundStatus")?.textContent.includes("工廠已完成寫入"), null, { timeout: 8000 }).catch(() => {});
  assert.ok(calls.commands.length >= 1, "預覽已送出");
  assert.equal(calls.commands[0].p_good_qty, 111, "preview 命令良品＝111（不是 3）");
  assert.equal(calls.commands[0].p_fail_qty, 0);
  assert.deepEqual(page.errors, []);
  await page.close();
}

// ② 分次：B07 先報 60（本台列 60）再填 111 → 這次 51；填 60 以下被擋（本台已報 60）
{
  const page = await open("B07", { legacy_output: 60 }, { stationRows: [{ machine_code: "B04", process_order: 1, legacy_output: 108 }, { machine_code: "B07", process_order: 1, legacy_output: 60 }] });
  assert.equal(await hint(page, 111), "這次良品 51 件、不良 0 件", "分次：60 之後填 111 → 51");
  assert.match(await page.locator("#simpleReportSummary [data-simple-report-baseline]").innerText(), /這次加 51 件（這台這張單已報 60 → 111 件）/);
  assert.equal(await hint(page, 59), "機台數字比系統少，請確認是這張單的數字", "低於本台已報仍擋");
  await page.close();
  const first = await open("B07", { legacy_output: 0 });
  assert.equal(await hint(first, 60), "這次良品 60 件、不良 0 件", "第一次：0 → 60");
  await first.close();
}

// ③ B04 同台續報：行為不變（基準＝B04 本台 108；填 108 以上才過，填 219 → 111）
{
  const page = await open("B04", { legacy_output: 108 });
  assert.equal(await hint(page, 219), "這次良品 111 件、不良 0 件", "B04 同台一直做：總數 219 − 已報 108 ＝ 111");
  assert.equal(await hint(page, 107), "機台數字比系統少，請確認是這張單的數字", "B04 低於已報 108 仍擋");
  assert.equal(await hint(page, 110), "這次良品 2 件、不良 0 件");
  assert.equal(await page.locator("#simpleReportSummary [data-simple-report-baseline]").innerText(), "這次加 2 件（這台這張單已報 108 → 110 件）");
  await page.close();
}

// ④ 超過 111：本台算得出的剩餘是 219 − 108 之外的事（工廠 guard 擋），APP 這邊仍照本台差額算出 112，不低估、不吞數
{
  const page = await open("B07", { legacy_output: 0 }, { stationRows: [{ machine_code: "B04", process_order: 1, legacy_output: 108 }] });
  assert.equal(await hint(page, 112), "這次良品 112 件、不良 0 件", "超過 111 一樣照實算，交給既有跳量確認／工廠 guard");
  await page.close();
}

// ⑤ 讀不到分台資料（本台沒有自己的列 → source=app）
{
  // B04 在同道已報 108 → 擋，說明白
  const blocked = await open("B07", null, { stationRows: [{ machine_code: "B04", process_order: 1, legacy_output: 108 }], completed: 0 });
  // RPC 回空列＝讀不到本台進度
  assert.match(await hint(blocked, 111), /暫時無法核對|讀不到/, "RPC 沒有本台列＝不猜、不給報");
  assert.equal((await calc(blocked)).valid, false);
  await blocked.close();
  const noRow = await open("B07", { legacy_output: null }, { stationRows: [{ machine_code: "B04", process_order: 1, legacy_output: 108 }], completed: 0 });
  const text = await hint(noRow, 111);
  assert.match(text, /B07 這台還沒有這張單的資料（B04 已報 108 件）/, "本台沒有自己的列、別台已報 108 → 明確擋下並說明");
  assert.equal((await calc(noRow)).valid, false, "不給報");
  assert.equal(calls.commands.length, 0, "沒送任何命令");
  await noRow.close();
  // 分台表讀失敗 → 擋
  const failed = await open("B07", { legacy_output: null }, { stationFails: true });
  assert.match(await hint(failed, 111), /讀不到 B07 這台這張單的已報數/, "分台資料讀失敗 → 擋並說明");
  await failed.close();
  // 沒有別台已報、本台沒有列（全新單）→ 照舊放行（基準＝App 整道 0）
  const fresh = await open("B07", { legacy_output: null }, { stationRows: [], completed: 0 });
  assert.equal(await hint(fresh, 111), "這次良品 111 件、不良 0 件", "全新單沒有任何已報＝放行");
  await fresh.close();
  // 非守門機台（B04）沒有自己的列：完全照舊（不查分台表、不擋）
  const legacyBehavior = await open("B04", { legacy_output: null }, { stationRows: [{ machine_code: "B07", process_order: 1, legacy_output: 5 }], completed: 108 });
  assert.equal(await hint(legacyBehavior, 111), "這次良品 3 件、不良 0 件", "非守門機台維持原行為（App 基準 108）");
  await legacyBehavior.close();
}

await browser.close();
server.close();
console.log("b07MachineBaseline browser test passed");
