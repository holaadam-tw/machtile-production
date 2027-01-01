// [followup 1211] 完工表單（守門盲區不擋，見 app.js 註解）＋完工表單「還差幾件」扣別台已報。
// 原檔頭：B07（新機台，計數器從 0）接手 B04 已報 108 的單：本台基準＝本台已報，不是整道。
// 全部 mock，不連雲端／工廠。涵蓋：B07 0→111 報 111、分次 60 再 111、B04 同台續報不變、超過 111、讀不到分台資料。
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const root = path.dirname(fileURLToPath(import.meta.url));
// L-202：直接從指定版本讀入記憶體，紅測與逐欄比較都不切換工作樹。
const baseApp = execFileSync("git", ["show", "5e9ddb7e1031fee580466e3ddf5ea94f370e935b:app.js"], { cwd: root, maxBuffer: 8 * 1024 * 1024 });
let serveBase = process.env.L202_BASE === "1";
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
const calls = { commands: [], reports: [], closes: [], reads: [] };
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
      if (url.searchParams.has("process_order")) calls.reads.push([req.method(), Object.fromEntries(url.searchParams)]);
      if (legacyStationFails) return route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ message: "down" }) });
      return json(legacyStationRows);
    }
    if (p.endsWith("/rpc/batch_report_progress")) {
      return json(progressRow ? [{ process_id: req.postDataJSON().p_process_ids[0], work_order_no: WO, process_order: 1, machine_code: machine, pending_output: 0, pending_fail: 0, pending_count: 0, last_report_at: "2026-12-10T03:00:00Z", actual_start_at: "2026-12-10T00:00:00Z", legacy_fail: 0, ...progressRow }] : []);
    }
    if (p.endsWith("/production_reports") && req.method() === "GET" && url.searchParams.get("select") === "report_type,report_payload,created_at") return json([]);
    if (p.endsWith("/rpc/machtile_submit_station_report")) {
      const body = req.postDataJSON(); calls.commands.push(body);
      return json(body.p_preview
        ? { command_uuid: body.p_command_uuid, command_type: "report_preview", status: "previewed", preview_result: { ...previewResult, command_uuid: body.p_command_uuid } }
        : { command_uuid: body.p_command_uuid, command_type: "report", status: "applied", good_qty: body.p_good_qty, fail_qty: body.p_fail_qty });
    }
    if (p.endsWith("/production_reports") && req.method() === "POST") {
      calls.reports.push(req.postDataJSON());
      return json([req.postDataJSON()]);
    }
    if (p.endsWith("/rpc/machtile_submit_station_command")) {
      const body = req.postDataJSON();
      calls.closes.push(body);
      return json({ command_uuid: body.p_command_uuid, command_type: "close", status: "applied" });
    }
    return json([]);
  }
  if (url.origin === base.slice(0, -1)) {
    if (serveBase && url.pathname === "/app.js") return route.fulfill({ contentType: "text/javascript", body: baseApp });
    if (url.pathname === "/config.js") return route.fulfill({ contentType: "text/javascript", body: `window.MACHTILE_CONFIG={authMode:"dev-nologin",supabaseUrl:"${fake}",supabaseAnonKey:"test",useSupabase:true,enableStationReport:true,stationReportMachines:["A01","B04","B07"],enableShortCompletion:true,enableFinishButton:true,enableFinishClose:true,finishCloseMachines:["A01","B04","B07"],shortCompletionMachines:["A01","B04","B07"],ownMachineBaselineGuardMachines:["B07"],reportTotalSemanticsEnabled:true,stationCommandMachines:["A01","B04","B07"],disableServiceWorker:true};` });
    return route.continue();
  }
  return route.abort();
});

// 開報工視窗、等基準讀完（成功＝ready、失敗＝error），回傳頁面
async function open(m, row, { stationRows = [], stationFails = false, completed = 0 } = {}) {
  machine = m; progressRow = row; legacyStationRows = stationRows; legacyStationFails = stationFails; appQtyCompleted = completed;
  for (const list of Object.values(calls)) list.length = 0;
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

// ①（已移除擋下）：B07 分次報到剛好等於 B04 的 108 → 不可被擋（App 分不出「橋複製整道」與「自己分次報到 108」）
{
  const page = await open("B07", { legacy_output: 108 }, { stationRows: [B04, own(108)] });
  const text = await hint(page, 111);
  assert.equal(text, "這次良品 3 件、不良 0 件", "本台 108＝B04 108：放行（已知盲區改由雲端唯讀確認 B07 列＝0）");
  assert.equal((await calc(page)).valid, true);
  await page.close();
  // 停工路徑（machtileTakeoverStopFreshTotals→machtileFreshReportedTotals）不受影響：不丟錯、並帶出別台合計
  const stop = await open("B07", { legacy_output: 108 }, { stationRows: [B04, own(108)] });
  const totals = await stop.evaluate(() => machtileFreshReportedTotals(selectedOrder));
  assert.equal(totals.goodDone, 108); assert.equal(totals.otherDone, 108);
  await stop.close();
  // 不擋的其他情況
  const one = await open("B07", { legacy_output: 1 }, { stationRows: [B04, own(1)] });
  assert.equal(await hint(one, 111), "這次良品 110 件、不良 0 件");
  await one.close();
  const down = await open("B07", { legacy_output: 108 }, { stationFails: true });
  assert.equal(await hint(down, 111), "這次良品 3 件、不良 0 件", "legacy 路徑讀不到分台表＝原行為");
  await down.close();
  const b04 = await open("B04", { legacy_output: 108 }, { stationRows: [B04, own(108)] });
  assert.equal(await hint(b04, 219), "這次良品 111 件、不良 0 件", "B04 不受影響");
  const b04Totals = await b04.evaluate(() => machtileFreshReportedTotals(selectedOrder));
  assert.equal("otherDone" in b04Totals, false, "非守門機台物件跟以前一樣");
  await b04.close();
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
  // 別台＋本台 ≥ 計畫：不顯示「差 N 件」（差 ≤0）
  const full = await open("B07", { legacy_output: 0 }, { stationRows: [B04, own(0)] });
  const fullText = await gap(full, 111);
  assert.doesNotMatch(fullText, /差 -?\d+ 件/, "湊滿整道不顯示差 N 件");
  assert.doesNotMatch(await gap(full, 150), /差 -/, "超過也不出現負數");
  await full.close();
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

// ④ L-202：先一次收齊換機台的差額錯誤，避免第一個斷言遮住其餘四個。
const station = (machine_code, legacy_output, legacy_fail = 0) => ({ machine_code, process_order: 1, legacy_output, legacy_fail });
const other108 = [station("B07", 108)];
const gapText = page => page.locator("#shortCompletionSection").innerText();
const wrongGaps = [];
for (const [name, code, stationRows, total, expected] of [
  ["L01", "B04", other108, 0, "差 111 件"],
  ["L02", "B04", other108, 50, "差 61 件"],
  ["L03", "B04", [station("B07", 100, 8)], 50, "差 61 件"],
  ["L04", "B04", [station("B07", 60), station("B03", 48)], 50, "差 61 件"],
  ["L13", "A01", [station("A02", 108)], 50, "差 61 件"],
]) {
  const page = await open(code, { legacy_output: 0 }, { stationRows });
  assert.deepEqual(await page.evaluate(() => [selectedOrder.machine, selectedOrder.id, selectedOrder.stationStep]), [code, WO, 1]);
  // 既有 open 用工單清單，另核正式逐工序卡片的對應，道次刻意不同。
  const assigned = await page.evaluate(({ code, processId, WO }) => {
    const card = machtileAssignedCardProcess({
      id: processId, status: "running", process_order: 3, process_name: code === "A01" ? "車床" : "銑床",
      work_orders: { work_order_no: WO, status: "in_progress", quantity: 219 }, machines: { machine_code: code },
    });
    return [card.machine, card.id, card.stationStep];
  }, { code, processId, WO });
  assert.deepEqual(assigned, [code, WO, 3]);
  const actual = (await gap(page, total)).match(/差 -?\d+ 件/)?.[0];
  if (actual !== expected) wrongGaps.push({ name, code, actual, expected });
  await page.close();
}
assert.deepEqual(wrongGaps, [], "L-202 換機台完工差額");


// ⑤ 整道滿量、單台累計、同時做、自身列與零列。
for (const [name, reported, stationRows, total, expected, delta] of [
  ["L05a", 0, other108, 111, null, 111],
  ["L05b", 0, other108, 112, null, 112],
  ["L06", 30, [station("B04", 30), ...other108], 50, "差 61 件", 20],
  ["L07", 30, [station("B04", 30), station("B07", 40)], 50, "差 129 件", 20],
  ["L11a", 0, [], 50, "差 169 件", 50],
  ["L11b", 0, [station("B07", 0, 0)], 50, "差 169 件", 50],
  ["L12", 30, [station("B04", 30)], 50, "差 169 件", 20],
]) {
  const page = await open("B04", { legacy_output: reported }, { stationRows });
  if (expected === null) {
    // 短交區不單列別台件數，先在同一張表單驗證扣掉 108 件後只差 1 件。
    assert.match(await gap(page, 110), /差 1 件/, name);
    await page.locator("#completedQty").fill(String(total));
    assert.deepEqual(await page.evaluate(() => [
      reportTotalState.reported, machtileFinishGoodTotal().counted, reportTotalState.otherReported,
    ]), [0, total, 108], name);
    assert.ok(await page.locator("#completedQty").isVisible(), name);
    assert.equal(await page.locator("#completedQty").inputValue(), String(total), name);
    const preview = page.locator("#reportCounterPreview");
    assert.ok(await preview.isVisible(), name);
    assert.ok((await preview.innerText()).includes(`這次良品 ${delta} 件、不良 0 件`), name);
    const reason = page.locator('#shortCompletionSection input[name="shortCompletionReason"][value="MATERIAL_SHORT"]');
    assert.ok(await reason.isVisible(), name + " 材料短少可見");
    assert.match(await gapText(page), /材料短少/, name);
    assert.ok(await reason.isEnabled(), name);
    await reason.check();
    assert.ok(await reason.isChecked(), name);
    assert.equal(await page.locator("#shortCompletionSection [data-short-completion-gap]").textContent(), "", name);
  } else {
    await gap(page, total);
  }
  assert.equal(await page.locator("#shortCompletionSection").isVisible(), true, name + " 本台仍需選短交原因");
  const text = (await gapText(page)).replace(/\s+/g, " ");
  assert.equal(text.match(/差 -?\d+ 件/)?.[0] ?? null, expected, name);
  assert.equal((await calc(page)).good, delta, name);
  await page.close();
}

// L08、L17：記錄每次 refresh 發起的查詢，連名單外、無效鍵也檢查。
const refresh = page => page.evaluate(() => machtileRefreshReportTotalState(selectedOrder));
{
  const page = await open("B04", { legacy_output: 0 }, { stationRows: other108 });
  await gap(page, 50);
  assert.deepEqual(calls.reads.at(-1), ["GET", {
    select: "machine_code,process_order,legacy_output,legacy_fail", work_order_no: "eq." + WO, process_order: "eq.1",
  }], "L08");
  await page.evaluate(() => {
    const original = supabaseFetch;
    window.queries = [];
    supabaseFetch = (path, ...args) => {
      if (path.startsWith("legacy_station_progress?")) window.queries.push(path);
      return original(path, ...args);
    };
  });
  const queryFor = overrides => page.evaluate(async overrides => {
    window.queries.length = 0;
    const state = await machtileRefreshReportTotalState({ ...selectedOrder, ...overrides });
    if (state?.status !== "ready") throw Error("缺本台資料");
    return window.queries;
  }, overrides);
  for (const machine of ["A01","A02","A03","A04","A05","B01","B02","B03","B04","B05","B06"]) {
    assert.deepEqual(await queryFor({ machine, id: "WO&2", stationStep: 3 }), [
      "legacy_station_progress?select=machine_code,process_order,legacy_output,legacy_fail&work_order_no=eq.WO%262&process_order=eq.3",
    ], "L08 " + machine);
  }
  for (const machine of ["F01", "B08", "E01", "G01", "H01", "OUTSOURCE", "A06", "B00"]) {
    assert.deepEqual(await queryFor({ machine }), [], "L17 " + machine);
  }
  for (const invalid of [{ id: " " }, { id: null }, ...["", null, 0, -1, 1.5, "x"].map(stationStep => ({ stationStep }))]) {
    assert.deepEqual(await queryFor(invalid), [], "L08 無效條件 " + JSON.stringify(invalid));
  }
  await page.close();
}

// ⑥ 用可釋放的回覆控制先後順序。真正的 mock GET 已完成，頁面仍在等該筆結果。
async function holdRead(page) {
  await page.evaluate(() => {
    const original = supabaseFetch;
    const gate = new Promise(resolve => { window.releaseRead = resolve; });
    window.heldRead = false;
    supabaseFetch = async (path, ...args) => {
      if (!path.startsWith("legacy_station_progress?select=machine_code,process_order,legacy_output,legacy_fail&")) return original(path, ...args);
      supabaseFetch = original;
      const rows = await original(path, ...args);
      window.heldRead = true;
      await gate;
      return rows;
    };
  });
  await refresh(page);
  await page.waitForFunction(() => window.heldRead);
}
const releaseRead = page => page.evaluate(async () => {
  window.releaseRead();
  await new Promise(resolve => setTimeout(resolve, 0));
});
{
  const page = await open("B04", { legacy_output: 0 }, { stationRows: other108 });
  await gap(page, 50);
  await holdRead(page);
  assert.match(await gapText(page), /差 169 件/, "L15 等待時回到本台");
  await page.locator("#completedQty").fill("51");
  assert.match(await gapText(page), /差 168 件/);
  await page.locator("#completedQty").fill("50");
  const reason = page.locator('input[name="shortCompletionReason"][value="OTHER"]');
  await reason.check();
  await page.locator("#shortCompletionNote").fill("保留原因");
  await page.waitForTimeout(3200);
  assert.match(await gapText(page), /差 169 件/);
  await releaseRead(page);
  assert.match(await gapText(page), /差 61 件/, "L15 慢回仍更新");
  assert.ok(await reason.isChecked());
  assert.equal(await page.locator("#shortCompletionNote").inputValue(), "保留原因");

  await holdRead(page);
  legacyStationRows = [station("B07", 40)];
  await refresh(page);
  await page.waitForFunction(() => reportTotalState.otherReported === 40);
  await releaseRead(page);
  assert.match(await gapText(page), /差 129 件/, "L10 同 processId 舊物件回覆丟掉");
  legacyStationRows = other108;
  for (let i = 0; i < 2; i++) {
    await refresh(page);
    await page.waitForFunction(() => reportTotalState.otherReported === 108);
    assert.match(await gapText(page), /差 61 件/, "L10 只扣一次");
  }
  await holdRead(page);
  await page.evaluate(newId => { selectedOrder = { ...selectedOrder, processId: newId }; }, id(302));
  await releaseRead(page);
  assert.equal(await page.evaluate(() => "otherReported" in reportTotalState), false, "L16 物件沒換但工序變了也丟掉");
  await page.evaluate(processId => { selectedOrder = { ...selectedOrder, processId }; }, processId);
  await holdRead(page);
  await page.evaluate(newId => {
    setSelectedOrder({ ...selectedOrder, id: "NEW", processId: newId });
  }, id(302));
  assert.equal(await page.locator("[data-short-completion-gap]").textContent(), "", "L16 新單 idle 不留舊差額");
  legacyStationRows = [];
  await refresh(page);
  await page.waitForFunction(() => reportTotalState.otherReported === 0);
  await page.locator("#completedQty").fill("50");
  await releaseRead(page);
  assert.match(await gapText(page), /差 169 件/, "L16 換單");
  assert.equal(await page.evaluate(() => reportTotalState.otherReported), 0);
  await page.close();
}

// ⑦ 操作原有預覽、長按確認、關站，所有寫入都攔在假後端。
async function previewFinish(page) {
  await page.evaluate(operator => {
    const list = document.createElement("div");
    list.id = "machtileOperatorList";
    list.innerHTML = `<input type="checkbox" value="${operator}" data-mapped="1" checked>`;
    document.body.append(list);
  }, id(901));
  await page.locator('input[name="shortCompletionReason"][value="MATERIAL_SHORT"]').check();
  await page.locator('#singleStationReportPanel [data-station-report-preview="B04"]').click();
}
{
  const page = await open("B04", { legacy_output: 0 }, { stationRows: other108 });
  assert.match(await gap(page, 0), /差 111 件/);
  await previewFinish(page);
  const view = page.locator('#singleStationReportPanel [data-zero-finish-preview="B04"]');
  assert.match(await view.innerText(), /比計畫少 111 件/, "L19 新增 0 件預覽");
  assert.match(await gapText(page), /差 111 件/);
  assert.equal(calls.commands.length + calls.reports.length + calls.closes.length, 0);
  await page.close();
}

// 記下別台差額查詢的結束時間、實際收到的列，以及它要寫入的狀態物件；delayMs 讓回覆晚到。
const watchGap = (page, delayMs) => page.evaluate(wait => {
  const watch = window.gapWatch = { runs: 0, rows: null, ready: null, done: null };
  const originalFetch = supabaseFetch;
  supabaseFetch = async (path, ...args) => {
    const rows = await originalFetch(path, ...args);
    if (!path.startsWith("legacy_station_progress?select=machine_code,process_order,legacy_output,legacy_fail&")) return rows;
    watch.rows = structuredClone(rows);
    await new Promise(resolve => setTimeout(resolve, wait));
    return rows;
  };
  const originalRefresh = machtileRefreshFinishGap;
  machtileRefreshFinishGap = (order, ready) => {
    watch.runs += 1;
    watch.ready = ready;
    return watch.done = originalRefresh(order, ready);
  };
}, delayMs);

async function submit50(name, options, expectedGap, hold = false) {
  const page = await open("B04", { legacy_output: 0 }, options);
  // 開頁時背景那次刷新在電腦忙的時候會晚到；等查詢次數 1 秒沒再增加，才開始數這一題的。
  for (let seen = -1; seen !== calls.reads.length;) { seen = calls.reads.length; await page.waitForTimeout(1000); }
  const before = calls.reads.length;
  if (options.unreadable) await watchGap(page, options.delayMs || 0);
  let text = await gap(page, 50);
  assert.equal(calls.reads.length - before, 1, name + " 每次重讀只查一次");
  if (hold) await holdRead(page);
  if (options.unreadable) {
    // 等別台那筆回覆真的處理完再看畫面，否則「還沒回來」也會被當成「有擋下缺值」。
    const seen = await page.evaluate(async () => {
      await window.gapWatch.done;
      return { runs: window.gapWatch.runs, rows: window.gapWatch.rows, same: window.gapWatch.ready === reportTotalState };
    });
    assert.deepEqual(seen, { runs: 1, rows: options.stationRows, same: true }, name + " 別台回覆已處理完，且仍是同一份狀態");
    text = await gapText(page);
    // 收齊所有缺值案例，差額錯誤也要繼續驗證可以送出。
    const actual = text.match(/差 -?\d+ 件/)?.[0];
    const written = await page.evaluate(() => "otherReported" in reportTotalState);
    if (actual !== expectedGap || written) invalidResults.push({ name, actual, expectedGap, written });
  } else {
    assert.match(text, expectedGap, name);
  }
  if (name.startsWith("L14")) {
    assert.equal(await page.evaluate(() => "otherReported" in reportTotalState), false, name);
  }
  const readCount = calls.reads.length;
  await previewFinish(page);
  await page.locator('#singleStationReportPanel [data-station-report-confirm="B04"]').dispatchEvent("pointerdown", { pointerType: "mouse", button: 0 });
  await page.waitForFunction(() => machtileBatchRow("B04").stationReport.close?.phase === "applied", null, { timeout: 10000 });
  if (hold) await releaseRead(page);
  assert.equal(calls.reads.length, readCount, name + " 不重試");
  assert.deepEqual(calls.commands.map(c => [c.p_preview, c.p_good_qty, c.p_fail_qty]), [[true, 50, 0], [false, 50, 0]], name);
  assert.equal(calls.reports.length, 1);
  assert.equal(calls.closes.length, 1);
  assert.deepEqual(calls.closes[0].p_short_completion, { reason_code: "MATERIAL_SHORT", note: "" });
  assert.deepEqual(page.errors, []);
  await page.close();
  const { commands, reports, closes } = structuredClone(calls);
  // 保留編號間的參照關係，日期與假預覽時間也照比。
  const [preview, final] = commands;
  const ids = {
    preview: preview.p_command_uuid,
    previewRef: final.p_client_guard_snapshot?.preview_command_uuid,
    final: final.p_command_uuid,
    report: reports[0].report_uuid,
    reportRef: reports[0].report_payload?.station_command_uuid,
    close: closes[0].p_command_uuid,
  };
  for (const [field, uuid] of Object.entries(ids)) {
    assert.match(uuid, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i, name + " " + field);
  }
  assert.equal(new Set([ids.preview, ids.final, ids.close]).size, 3, name + " 三次指令各有編號");
  assert.equal(final.p_client_guard_snapshot.preview_command_uuid, preview.p_command_uuid);
  assert.equal(reports[0].report_uuid, final.p_command_uuid);
  assert.equal(reports[0].report_payload.station_command_uuid, final.p_command_uuid);
  final.p_client_guard_snapshot.preview_command_uuid = preview.p_command_uuid = "preview";
  reports[0].report_uuid = reports[0].report_payload.station_command_uuid = final.p_command_uuid = "report";
  closes[0].p_command_uuid = "close";
  return { commands, reports, closes };
}
const testBase = serveBase;
serveBase = true;
const reference = await submit50("BASE", { stationRows: other108 }, /差 61 件/);
serveBase = testBase;
assert.deepEqual(await submit50("L20", { stationRows: other108 }, /差 61 件/), reference);
assert.deepEqual(await submit50("L09", { stationRows: [] }, /差 169 件/), reference);
assert.deepEqual(await submit50("L14a", { stationFails: true }, /差 169 件/), reference);
assert.deepEqual(await submit50("L14b", { stationRows: { error: "bad shape" } }, /差 169 件/), reference);
assert.deepEqual(await submit50("L15", { stationRows: other108 }, /差 61 件/, true), reference);

// ⑧ L-202 r2：別台有任一個數字不可信，就跟讀取失敗一樣，只顯示本台差額。
const invalidResults = [];
for (const [name, stationRows] of [
  ["R01 不良 null", [station("B07", 100, null)]],
  ["R02 不良缺欄", [own(100)]],
  ["R03 不良 abc", [station("B07", 100, "abc")]],
  ["R04 不良負數", [station("B07", 100, -1)]],
  ["R05 良品缺欄", [{ machine_code: "B07", process_order: 1, legacy_fail: 8 }]],
  ["R06 第二台不良 null", [station("B03", 60), station("B07", 48, null)]],
  ["R07 良品 null", [station("B07", null, 8)]],
  ["R08 良品小數", [station("B07", 100.5, 8)]],
  ["R09 不良小數", [station("B07", 100, 0.5)]],
]) {
  for (const delayMs of [0, 450]) {
    const label = `${name}，回覆晚 ${delayMs} 毫秒`;
    assert.deepEqual(await submit50(label, { stationRows, unreadable: true, delayMs }, "差 169 件"), reference, label);
  }
}
assert.deepEqual(invalidResults, [], "別台缺值時不寫入 otherReported，仍可送出");

for (const [name, stationRows, expectedGap, expectedOther] of [
  ["R10 明確零", [station("B07", 100, 0)], "差 69 件", 100],
  ["R11 良品加不良", [station("B07", 100, 8)], "差 61 件", 108],
  ["R12 本台缺值", [station("B04", 0, null), station("B07", 100, 8)], "差 61 件", 108],
  ["R13 別道次缺值", [{ ...station("B03", 60, null), process_order: 2 }, station("B07", 100, 8)], "差 61 件", 108],
  ["R14 別張單缺值", [{ ...station("B03", 60, null), work_order_no: "OTHER" }, station("B07", 100, 8)], "差 61 件", 108],
]) {
  const page = await open("B04", { legacy_output: 0 }, { stationRows });
  assert.equal((await gap(page, 50)).match(/差 -?\d+ 件/)?.[0], expectedGap, name);
  assert.equal(await page.evaluate(() => reportTotalState.otherReported), expectedOther, name);
  await page.close();
}

await browser.close();
server.close();
console.log("b07FollowupGuards browser test passed");
