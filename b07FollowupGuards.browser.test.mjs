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
const official = "40a17624081a0d822544f60f273cca46f6d23264";
const start = "f7e96254934e1165d9745ba51df5895d4079c003";
const candidate = process.env.L202_RED === "1" ? start : "worktree";
let version = "worktree";
const assets = new Map();
function gitAsset(file) {
  const spec = version + ":" + file;
  if (!assets.has(spec)) assets.set(spec, execFileSync("git", ["show", spec], { cwd: root, maxBuffer: 8 * 1024 * 1024 }));
  return assets.get(spec);
}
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
    if (p.endsWith("/rpc/machtile_get_station_report_guard_config")) return json({ factory_synced: true, machine_code: machine, report_enabled: true, report_enabled_machines: { [machine]: true }, fail_reason_codes: ["尺寸不良", "材料不良", "其他"] });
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
      return json([{ id: id(801), ...[req.postDataJSON()].flat()[0] }]);
    }
    if (p.endsWith("/rpc/machtile_submit_station_command")) {
      const body = req.postDataJSON();
      calls.closes.push(body);
      return json({ command_uuid: body.p_command_uuid, command_type: "close", status: "applied" });
    }
    return json([]);
  }
  if (url.origin === base.slice(0, -1)) {
    if (version !== "worktree" && ["/app.js", "/i18n.js"].includes(url.pathname)) {
      return route.fulfill({ contentType: "text/javascript", body: gitAsset(url.pathname.slice(1)) });
    }
    if (serveBase && url.pathname === "/app.js") return route.fulfill({ contentType: "text/javascript", body: baseApp });
    if (url.pathname === "/config.js") return route.fulfill({ contentType: "text/javascript", body: `window.MACHTILE_CONFIG={authMode:"dev-nologin",supabaseUrl:"${fake}",supabaseAnonKey:"test",useSupabase:true,enableStationReport:true,stationReportMachines:["A01","B04","B07"],enableShortCompletion:true,enableFinishButton:true,enableFinishClose:true,finishCloseMachines:["A01","B04","B07"],shortCompletionMachines:["A01","B04","B07"],ownMachineBaselineGuardMachines:["B07"],reportTotalSemanticsEnabled:true,stationCommandMachines:["A01","B04","B07"],disableServiceWorker:true};` });
    return route.continue();
  }
  return route.abort();
});

// 開報工視窗、等基準讀完（成功＝ready、失敗＝error），回傳頁面
async function open(m, row, { stationRows = [], stationFails = false, completed = 0, direct = false } = {}) {
  machine = m; progressRow = row; legacyStationRows = stationRows; legacyStationFails = stationFails; appQtyCompleted = completed;
  for (const list of Object.values(calls)) list.length = 0;
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.goto(base, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => typeof machtileRenderSingleStationReport === "function");
  await page.waitForFunction(() => document.getElementById("dataSourceLabel")?.textContent.includes("Supabase"));
  page.errors = errors;
  if (direct) return page;
  await page.locator("[data-open-report]:visible").first().click();
  await page.locator('#reportForm [data-report-type="noon"]').click();
  await page.evaluate(async () => { config.reportTotalSemanticsEnabled = true; await machtileRefreshReportTotalState(selectedOrder); });
  return page;
}
const hint = async (page, total, fail) => {
  await page.locator("#completedQty").fill(String(total));
  if (fail) { await page.locator("[data-simple-report-defect]").check(); await page.locator("#defectQty").fill(String(fail)); }
  return page.locator("#simpleReportHint").innerText();
};
const calc = page => page.evaluate(() => { const c = reportCounterCalculation(); return { valid: c.valid, code: c.code, good: c.delta, baseline: c.baseline, message: c.message }; });

const B04 = { machine_code: "B04", process_order: 1, legacy_output: 108, legacy_fail: 0 };
const own = n => ({ machine_code: "B07", process_order: 1, legacy_output: n, legacy_fail: 0 });
const blockedText = /B07 這台這張單的已報數（108 件）跟 B04 的一模一樣/;

const station = (machine_code, legacy_output, legacy_fail = 0) => ({ machine_code, process_order: 1, legacy_output, legacy_fail });

async function legacySuite() {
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
      reportTotalState.reported, machtileFinishGoodTotal().counted, machtileFinishGapState?.other,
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
  await page.waitForFunction(() => machtileFinishGapState?.other === 40);
  await releaseRead(page);
  assert.match(await gapText(page), /差 129 件/, "L10 同 processId 舊物件回覆丟掉");
  legacyStationRows = other108;
  for (let i = 0; i < 2; i++) {
    await refresh(page);
    await page.waitForFunction(() => machtileFinishGapState?.other === 108);
    assert.match(await gapText(page), /差 61 件/, "L10 只扣一次");
  }
  await holdRead(page);
  await page.evaluate(newId => { selectedOrder = { ...selectedOrder, processId: newId }; }, id(302));
  await releaseRead(page);
  assert.equal(await page.evaluate(() => "otherReported" in reportTotalState || "other" in machtileFinishGapState), false, "L16 物件沒換但工序變了也丟掉");
  await page.evaluate(processId => { selectedOrder = { ...selectedOrder, processId }; }, processId);
  await holdRead(page);
  await page.evaluate(newId => {
    setSelectedOrder({ ...selectedOrder, id: "NEW", processId: newId });
  }, id(302));
  assert.equal(await page.locator("[data-short-completion-gap]").textContent(), "", "L16 新單 idle 不留舊差額");
  legacyStationRows = [];
  await refresh(page);
  await page.waitForFunction(() => machtileFinishGapState?.other === 0);
  await page.locator("#completedQty").fill("50");
  await releaseRead(page);
  assert.match(await gapText(page), /差 169 件/, "L16 換單");
  assert.equal(await page.evaluate(() => machtileFinishGapState?.other), 0);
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
      return { runs: window.gapWatch.runs, rows: window.gapWatch.rows, same: window.gapWatch.ready === machtileFinishGapState };
    });
    assert.deepEqual(seen, { runs: 1, rows: options.stationRows, same: true }, name + " 別台回覆已處理完，且仍是同一份狀態");
    text = await gapText(page);
    // 收齊所有缺值案例，差額錯誤也要繼續驗證可以送出。
    const actual = text.match(/差 -?\d+ 件/)?.[0];
    const written = await page.evaluate(() => "otherReported" in reportTotalState || "other" in machtileFinishGapState);
    if (actual !== expectedGap || written) invalidResults.push({ name, actual, expectedGap, written });
  } else {
    assert.match(text, expectedGap, name);
  }
  if (name.startsWith("L14")) {
    assert.equal(await page.evaluate(() => "otherReported" in reportTotalState || "other" in machtileFinishGapState), false, name);
  }
  const readCount = calls.reads.length;
  await previewFinish(page);
  await page.locator('#singleStationReportPanel [data-station-report-confirm="B04"]').dispatchEvent("pointerdown", { pointerType: "mouse", button: 0 });
  await page.waitForFunction(() => machtileBatchRow("B04").stationReport.close?.phase === "applied", null, { timeout: 10000 });
  if (hold) await releaseRead(page);
  assert.equal(calls.reads.length, readCount + (serveBase ? 0 : 1), name + " 按預覽只多讀一次、不重試");
  assert.deepEqual(calls.commands.map(c => [c.p_preview, c.p_good_qty, c.p_fail_qty]), [[true, 50, 0], [false, 50, 0]], name);
  assert.equal(calls.reports.length, 1);
  assert.equal(calls.closes.length, 1);
  assert.deepEqual(calls.closes[0].p_short_completion, { reason_code: "MATERIAL_SHORT", note: "" });
  assert.deepEqual(page.errors, []);
  await page.close();
  return verifyPayload(name);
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
  ["R02 不良缺欄", [{ machine_code: "B07", process_order: 1, legacy_output: 100 }]],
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
assert.deepEqual(invalidResults, [], "別台缺值時不寫入別台件數，仍可送出");

for (const [name, stationRows, expectedGap, expectedOther] of [
  ["R10 明確零", [station("B07", 100, 0)], "差 69 件", 100],
  ["R11 良品加不良", [station("B07", 100, 8)], "差 61 件", 108],
  ["R12 本台缺值", [station("B04", 0, null), station("B07", 100, 8)], "差 61 件", 108],
  ["R13 別道次缺值", [{ ...station("B03", 60, null), process_order: 2 }, station("B07", 100, 8)], "差 61 件", 108],
  ["R14 別張單缺值", [{ ...station("B03", 60, null), work_order_no: "OTHER" }, station("B07", 100, 8)], "差 61 件", 108],
]) {
  const page = await open("B04", { legacy_output: 0 }, { stationRows });
  assert.equal((await gap(page, 50)).match(/差 -?\d+ 件/)?.[0], expectedGap, name);
  assert.equal(await page.evaluate(() => machtileFinishGapState?.other), expectedOther, name);
  await page.close();
}

}

function verifyPayload(name) {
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
// ⑨ 從完工頁進入。只攔假後端已回來的那筆讀取，等處理它的 Promise 完成才讀畫面。
const guarded = ["A05", "B01", "B02", "B03", "B04", "B05", "B06", "B07"];
const counts = () => [calls.commands.length, calls.reports.length, calls.closes.length];
const noSend = () => assert.deepEqual(counts(), [0, 0, 0], "不存在預覽指令、報工、關站");
const guard = "#machtileCloseShortGuard";
const zeroView = "#singleStationReportPanel [data-zero-finish-preview]";
const firstGap = "[data-short-completion-gap]";
const readScreen = page => page.evaluate(([form, dialog, preview]) => ({
  form: document.querySelector(form).innerText,
  title: document.querySelector(dialog + " h2")?.innerText ?? null,
  zero: document.querySelector(preview)?.innerText ?? null,
}), [firstGap, guard, zeroView]);

async function openCase(page, hold, swap) {
  await page.evaluate(({ guarded, WO, hold, swap }) => {
    const machines = ["A01", ...guarded];
    Object.assign(config, { enableCloseShortGuard: true, closeShortGuardMachines: guarded,
      enableStandardFinishFlow: true, standardFinishFlowMachines: machines, reportBackgroundPreviewEnabled: true,
      reportDefectKindsEnabled: true, stationReportMachines: machines, finishCloseMachines: machines,
      shortCompletionMachines: machines, stationCommandMachines: machines });
    let held = hold;
    const gate = new Promise(resolve => { window.release = () => { held = false; resolve(); }; });
    const fetchRows = supabaseFetch;
    window.events = [];
    window.guardResults = [];
    const guardRead = machtileOwnMachineBaselineGuard;
    machtileOwnMachineBaselineGuard = async (...args) => {
      const phase = window.phase;
      const result = await guardRead(...args);
      if (args[0]?.machine === "B07") guardResults.push({ phase, result });
      return result;
    };
    window.phase = "open";
    supabaseFetch = async (path, ...args) => {
      if (!path.startsWith("legacy_station_progress?") || !path.includes("&process_order=")) return fetchRows(path, ...args);
      const event = { phase: window.phase, path };
      events.push(event);
      try { event.rows = await fetchRows(path, ...args); }
      catch (e) { event.failed = true; throw e; }
      if (held && (!swap || event === events[0])) await gate;
      return event.rows;
    };
    window.gapTasks = [];
    if (typeof machtileRefreshFinishGap === "function") {
      const original = machtileRefreshFinishGap;
      machtileRefreshFinishGap = (...args) => {
        const task = original(...args);
        gapTasks.push(task);
        return task;
      };
    }
    openFinishReport(WO);
  }, { guarded, WO, hold, swap });
  await page.waitForFunction(() => activeReportType === "finish" && reportTotalState.status === "ready" && machtileSingleStationReportActive());
  if (version !== official) {
    await page.waitForFunction(() => window.gapTasks.length && (window.events[0]?.rows || window.events[0]?.failed));
    if (!hold) await page.evaluate(() => gapTasks[0]);
  }
  await page.evaluate(operator => {
    const list = document.createElement("div");
    list.id = "machtileOperatorList";
    list.innerHTML = `<input type="checkbox" value="${operator}" data-mapped="1" checked>`;
    document.body.append(list);
  }, id(901));
}

async function runCase(test, rev) {
  version = rev;
  const { name, code = "B04", reported = 0, total = 50, hold, edit, defects, swap, down } = test;
  const rows = test.rows || [station(code === "B07" ? "B04" : "B07", 100, 8)];
  const page = await open(code, { legacy_output: reported, legacy_fail: 0, fail_unprocessed: 0 },
    { direct: true, stationRows: rows, stationFails: down });
  page.setDefaultTimeout(7000);
  const label = name + " " + rev.slice(0, 9);
  const release = () => page.evaluate(async () => { window.release(); await Promise.all(gapTasks); });
  const input = page.locator("#finishSheet #completedQty");
  const preview = page.locator("#singleStationReportPanel [data-station-report-preview]");
  const dialog = page.locator(guard);
  const reason = page.locator('input[name="shortCompletionReason"][value="MATERIAL_SHORT"]');
  const changePhase = phase => page.evaluate(value => { window.phase = value; }, phase);
  const zero = reported === total;
  const ask = guarded.includes(code) && !test.preselect;
  const screens = {};
  const behavior = {};
  try {
    await openCase(page, hold, swap);
    assert.deepEqual(await page.evaluate(() => [selectedOrder.id, selectedOrder.stationStep, selectedOrder.machine, reportTotalState.reported]), [WO, 1, code, reported]);
    await input.fill(String(total));
    if (defects) {
      const field = key => page.locator(`#defectKindsField [data-dk-field="${key}"]`);
      await field("processed").fill("2");
      await field("reasonProcessed").selectOption("尺寸不良");
      await field("unprocessed").fill("3");
      await field("reasonUnprocessed").selectOption("材料不良");
    }
    assert.ok(await page.locator("#shortCompletionSection").isVisible());
    assert.equal(await dialog.count(), 0);
    assert.equal(await page.locator(zeroView).count(), 0);
    screens.open = await readScreen(page);
    noSend();
    if (swap) {
      legacyStationRows = [station("B03", 36, 4)];
      if (swap === "step") legacyStationRows[0].process_order = 2;
      const next = await page.evaluate(({ swap, pid }) => {
        const token = machtileReportSheetOpenToken;
        const order = { ...selectedOrder };
        if (swap === "step") order.stationStep = 2;
        if (swap === "order") order.id = "XX01202609170005";
        if (swap !== "reopen") order.processId = pid;
        closeReport();
        state.workOrders = [order];
        openFinishReport(order.id);
        return [token !== machtileReportSheetOpenToken, selectedOrder.id, selectedOrder.stationStep];
      }, { swap, pid: id(302) });
      assert.deepEqual(next, [true, swap === "order" ? "XX01202609170005" : WO, swap === "step" ? 2 : 1]);
      await page.waitForFunction(() => reportTotalState.status === "ready" && machtileSingleStationReportActive());
      if (rev !== official) {
        await page.evaluate(() => gapTasks[1]);
        assert.equal(calls.reads.length, 2);
        assert.deepEqual(calls.reads[1][1], { select: "machine_code,process_order,legacy_output,legacy_fail",
          work_order_no: "eq." + next[1], process_order: "eq." + next[2] });
      }
      await input.fill("50");
      screens.fresh = await readScreen(page);
      await release();
      screens.after = await readScreen(page);
      noSend();
      assert.equal(await dialog.count(), 0);
      assert.equal(await page.locator(zeroView).count(), 0);
      return { screens, behavior, payload: { commands: [], reports: [], closes: [] } };
    }
    const quantity = await page.evaluate(() => machtileFinishGoodTotal());
    assert.deepEqual(quantity, { planned: 219, total: total - (defects ? 2 : 0), counted: total + (defects ? 3 : 0) });
    if (ask) {
      await changePhase("ask");
      await preview.click();
      await dialog.waitFor({ state: "visible" });
      const node = await dialog.elementHandle();
      const buttons = dialog.locator("button");
      behavior.buttons = await buttons.evaluateAll(list => list.map(b => [b.dataset.closeShortGuardChoice, b.innerText, b.disabled]));
      assert.deepEqual(behavior.buttons.map(b => b[0]), ["stop", "finish", "cancel"]);
      screens.ask = await readScreen(page);
      if (hold && !zero) await release();
      screens.dialog = await readScreen(page);
      assert.ok(await node.evaluate(el => el === document.querySelector("#machtileCloseShortGuard")));
      assert.deepEqual(await buttons.evaluateAll(list => list.map(b => [b.dataset.closeShortGuardChoice, b.innerText, b.disabled])), behavior.buttons);
      noSend();
      const choice = edit ? "cancel" : "finish";
      await dialog.locator(`[data-close-short-guard-choice="${choice}"]`).click();
      await dialog.waitFor({ state: "detached" });
      if (edit) await input.fill("51");
      else {
        await page.locator("#reportSubmitError").waitFor({ state: "visible" });
        assert.match(await page.locator("#reportSubmitError").innerText(), /請選短交原因/);
      }
      behavior.choice = choice;
      behavior.error = await page.locator("#reportSubmitError:visible").allInnerTexts();
      if (edit) assert.deepEqual(behavior.error, []);
      screens.back = await readScreen(page);
      noSend();
    }
    await changePhase("preview");
    if (guarded.includes(code)) await reason.check();
    else assert.equal(await reason.isChecked(), false);
    await preview.click();
    const confirm = page.locator(zero ? "#singleStationReportPanel [data-zero-finish-confirm]" : "#singleStationReportPanel [data-station-report-confirm]");
    await confirm.waitFor({ state: "visible" });
    assert.equal(await dialog.count(), 0, "不存在額外確認窗");
    assert.equal(await page.locator(zeroView).count(), zero ? 1 : 0);
    assert.deepEqual(counts(), [zero ? 0 : 1, 0, 0]);
    screens.preview = await readScreen(page);
    if (zero && hold) await release();
    screens.after = await readScreen(page);
    assert.equal(await dialog.count(), 0);
    assert.doesNotMatch(await page.locator("#singleStationReportPanel").innerText(), zero ? /差 -?\d+ 件/ : /比計畫少 -?\d+ 件|差 -?\d+ 件/);
    assert.deepEqual(counts(), [zero ? 0 : 1, 0, 0]);
    console.log(label, "畫面", JSON.stringify(screens), "行為", JSON.stringify(behavior), "長按前", counts());
    await changePhase("confirm");
    await confirm.dispatchEvent("pointerdown", { pointerType: "mouse", button: 0 });
    await page.waitForFunction(code => machtileBatchRow(code).stationReport.close?.phase === "applied", code, { timeout: 12000 });
    assert.deepEqual(counts(), [zero ? 0 : 2, 1, 1]);
    assert.equal(await dialog.count(), 0);
    const report = [calls.reports[0]].flat()[0];
    const amounts = [(edit ? 51 : total) - reported - (defects ? 2 : 0), defects ? 5 : 0];
    assert.deepEqual([report.completed_qty, report.defect_qty], amounts);
    if (guarded.includes(code)) assert.deepEqual(calls.closes[0].p_short_completion, { reason_code: "MATERIAL_SHORT", note: "" });
    let payload;
    if (zero) {
      payload = structuredClone({ commands: calls.commands, reports: calls.reports, closes: calls.closes });
      const finish = [payload.reports[0]].flat()[0];
      const close = payload.closes[0];
      assert.notEqual(finish.report_uuid, close.p_command_uuid);
      for (const uuid of [finish.report_uuid, close.p_command_uuid]) assert.match(uuid, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
      finish.report_uuid = "report";
      close.p_command_uuid = "close";
    } else {
      assert.deepEqual(calls.commands.map(c => [c.p_preview, c.p_good_qty, c.p_fail_qty]), [[true, ...amounts], [false, ...amounts]]);
      payload = verifyPayload(label);
    }
    const events = await page.evaluate(() => window.events);
    if (code === "B07") {
      assert.ok(events.length && events[0].phase === "open" && events.some(e => e.phase === "preview"));
      const results = await page.evaluate(() => window.guardResults);
      assert.deepEqual(results.map(r => r.phase), ["open", "ask", "preview", "confirm"]);
      const gapReads = await page.evaluate(() => gapTasks.length);
      assert.equal(gapReads, rev === official ? 0 : events.filter(e => e.phase !== "confirm").length / 2 + events.filter(e => e.phase === "confirm").length - 1, "差額每次各讀一次");
      assert.equal(calls.reads.length, events.length);
      assert.equal(events.length, results.length + gapReads);
      behavior.guardReads = { results };
    } else {
      assert.deepEqual(events.filter(e => e.phase !== "confirm").map(e => e.phase), rev === official ? [] : ["open", ...(ask ? ["ask"] : []), "preview"], "開表單一次、每按一次預覽一次");
      if (rev !== official) {
        if (down) assert.ok(events[0].failed);
        else assert.deepEqual(events[0].rows, rows);
      }
    }
    console.log(label, "逐欄", JSON.stringify(payload));
    return { behavior, screens, payload };
  } finally {
    console.log(label, new Date().toISOString(), "攔截", JSON.stringify(await page.evaluate(() => window.events)), "筆數", counts(), "頁面錯誤", page.errors);
    await page.close();
    assert.deepEqual(page.errors, []);
  }
}

// 一般預覽本來就沒有第二個差額。零新增預覽、表單和送出前視窗逐一核對。
function checkScreens(test, screens, reference) {
  const { total = 50, defects, hold, edit, name } = test;
  const ownGap = 219 - total - (defects ? 3 : 0);
  for (const [step, screen] of Object.entries(screens)) {
    const pending = hold && (step === "open" || step === "ask" || (step === "preview" && test.reported === total));
    const edited = edit && ["back", "preview", "after"].includes(step);
    const want = ((reference && test.code !== "B07") || pending ? ownGap : test.gap) - (edited ? 1 : 0);
    const guardGap = reference ? ownGap : want;
    const title = guardGap > 0 ? `這張還有 ${guardGap} 件沒做完` : `這台做了 ${total} 件，加上別台這一道已經做滿`;
    assert.equal(screen.title, ["ask", "dialog"].includes(step) ? title : null, name + " " + step + " 確認窗");
    assert.equal(screen.zero !== null, (test.reported === total && ["preview", "after"].includes(step)), name + " " + step + " 零預覽存在性");
    if (screen.zero !== null) assert.deepEqual(screen.zero.match(/比計畫少 -?\d+ 件/g) || [], want > 0 ? [`比計畫少 ${want} 件`] : [], name + " " + step + " 預覽");
    assert.deepEqual(screen.form.match(/差 -?\d+ 件/g) || [], want > 0 ? [`差 ${want} 件`] : [], name + " " + step + " 表單");
    if (want <= 0) assert.equal(screen.form, "");
  }
}
// ⑩ 開表單後別台又報工（或第二次讀不到）：按預覽後，表單、確認窗、零新增預覽都要用這次讀到的。
const row = code => code === "B07" ? "B04" : "B07";
async function changedCase({ name, code, first, next, reload, total = 111, reported = 0, gap, after = gap }) {
  version = candidate;
  const load = value => { legacyStationFails = value === "down"; legacyStationRows = Array.isArray(value) ? value.map(([m, g, f]) => station(m, g, f)) : []; };
  const page = await open(code, { legacy_output: reported, legacy_fail: 0, fail_unprocessed: 0 }, { direct: true, stationRows: [] });
  try {
    load(first);
    await openCase(page, false);
    await page.locator("#finishSheet #completedQty").fill(String(total));
    const before = (await readScreen(page)).form;
    load(next);
    await page.locator("#singleStationReportPanel [data-station-report-preview]").click();
    await page.locator(guard).waitFor({ state: "visible" });
    await page.evaluate(() => Promise.all(gapTasks));
    const ask = await readScreen(page);
    console.log("CHANGED", code, name, JSON.stringify({ before, ask }));
    assert.deepEqual(ask.form.match(/差 -?\d+ 件/g) || [], gap > 0 ? [`差 ${gap} 件`] : [], name + " 表單");
    assert.equal(ask.title, gap > 0 ? `這張還有 ${gap} 件沒做完` : `這台做了 ${total} 件，加上別台這一道已經做滿`, name + " 確認窗");
    noSend();
    if (reported === total) {
      await page.locator(guard + ' [data-close-short-guard-choice="finish"]').click();
      await page.locator('input[name="shortCompletionReason"][value="MATERIAL_SHORT"]').check();
      await page.locator("#singleStationReportPanel [data-station-report-preview]").click();
      await page.locator(zeroView).waitFor({ state: "visible" });
      await page.evaluate(() => Promise.all(gapTasks));
      assert.deepEqual((await readScreen(page)).zero.match(/比計畫少 -?\d+ 件/g) || [], gap > 0 ? [`比計畫少 ${gap} 件`] : [], name + " 零新增預覽");
      noSend();
    }
    // 重讀還沒回來時，舊差額不可以留在畫面上（表單和零新增預覽卡都要看）；填的數量、原因、按鍵要留著。
    if (reload) load(reload);
    const loading = await page.evaluate(([selector, zeroSelector]) => {
      machtileCloseShortGuardState.open?.("cancel");
      const card = document.querySelector(zeroSelector);
      const keep = () => JSON.stringify([document.querySelector("#finishSheet #completedQty").value,
        document.querySelector('input[name="shortCompletionReason"]:checked')?.value, card?.isConnected, card?.querySelectorAll("button").length]);
      const had = keep();
      const task = machtileRefreshReportTotalState(selectedOrder);
      const now = { state: reportTotalState.status, form: document.querySelector(selector).innerText, zero: card ? card.innerText : null, kept: keep() === had };
      return task.then(() => Promise.all(gapTasks)).then(() => now);
    }, [firstGap, zeroView]);
    console.log("RELOAD", code, name, JSON.stringify(loading));
    assert.equal(loading.state, "loading", name + " 真的在重讀");
    assert.equal(loading.form, "", name + " 重讀中不留舊差額");
    assert.equal(loading.zero !== null, reported === total, name + " 零新增預覽卡在不在");
    if (loading.zero !== null) assert.doesNotMatch(loading.zero, /比計畫少/, name + " 重讀中零新增預覽不留舊差額");
    assert.equal(loading.kept, true, name + " 重讀中數量、原因、按鍵不變");
    const done = await readScreen(page);
    assert.deepEqual(done.form.match(/差 -?\d+ 件/g) || [], after > 0 ? [`差 ${after} 件`] : [], name + " 重讀完");
    if (reported === total) assert.deepEqual(done.zero.match(/比計畫少 -?\d+ 件/g) || [], after > 0 ? [`比計畫少 ${after} 件`] : [], name + " 重讀完零新增預覽");
    noSend();
    assert.deepEqual(page.errors, []);
  } finally { legacyStationFails = false; await page.close(); }
}
async function changedSuite() {
  let failed = 0, done = 0;
  for (const code of ["B04", "B07"]) {
    const m = row(code);
    for (const test of [
      { name: "變多到做滿", first: [[m, 36, 4]], next: [[m, 100, 8]], gap: 0 },
      { name: "變少", first: [[m, 100, 8]], next: [[m, 36, 4]], gap: 68 },
      { name: "第二次讀不到", first: [[m, 100, 8]], next: "down", gap: 108 },
      { name: "第一次讀不到", first: "down", next: [[m, 100, 8]], gap: 0 },
      { name: "沒變", first: [[m, 100, 8]], next: [[m, 100, 8]], gap: 0 },
      { name: "第二次缺不良", first: [[m, 100, 8]], next: [[m, 100, 8], ["B05", 3, null]], total: 108, gap: 111 },
      { name: "零新增變少", first: [[m, 36, 4]], next: [[m, 40, 4]], total: 30, reported: 30, gap: 145 },
      { name: "零新增重讀又變少", first: [[m, 36, 4]], next: [[m, 36, 4]], reload: [[m, 100, 8]], total: 30, reported: 30, gap: 149, after: 81 },
      { name: "零新增重讀讀不到", first: [[m, 36, 4]], next: [[m, 36, 4]], reload: "down", total: 30, reported: 30, gap: 149, after: 189 },
      { name: "一般重讀又變少", first: [[m, 36, 4]], next: [[m, 36, 4]], reload: [[m, 100, 8]], total: 50, gap: 129, after: 61 },
    ].filter(x => !process.env.L202_CASE || x.name.includes(process.env.L202_CASE))) {
      done++;
      try { await changedCase({ ...test, code }); console.log("PASS", code, test.name); }
      catch (error) { failed++; console.log("FAIL", code, test.name, error.message.split("\n")[0]); }
    }
  }
  console.log("CHANGED TOTAL", done, "FAIL", failed);
  assert.equal(failed, 0);
}
async function oneSourceSuite() {
  const pair = [station("B05", 38, 3), station("B06", 59, 7)];
  const cases = [
    { name: "先預覽後回覆", total: 30, reported: 30, gap: 81, hold: true, preselect: true },
    { name: "先回覆後預覽", total: 30, reported: 30, gap: 81, preselect: true },
    { name: "新增零件含確認窗", total: 30, reported: 30, gap: 81 },
    { name: "確認窗填50", gap: 61 },
    { name: "確認窗填111", total: 111, gap: 0 },
    { name: "確認窗填112", total: 112, gap: -1 },
    { name: "確認窗開著才回覆", hold: true, gap: 61 },
    { name: "晚到後取消改51", hold: true, edit: true, gap: 61 },
    { name: "兩台", rows: pair, gap: 62 },
    { name: "兩種不良", defects: true, gap: 58 },
    { name: "排除本台", rows: [station("B04", 30, 2), ...pair], gap: 62 },
    { name: "零良品", rows: [station("B05", 0, 3), pair[1]], gap: 100 },
    { name: "晚到做滿", total: 111, hold: true, gap: 0 },
    { name: "零新增做滿", reported: 111, total: 111, gap: 0 },
    { name: "零預覽晚到做滿", reported: 111, total: 111, gap: 0, hold: true, preselect: true },
    { name: "零新增超量", reported: 112, total: 112, gap: -1 },
    ...[["讀取503", []], ["缺良品", [{ machine_code: "B07", process_order: 1, legacy_fail: 8 }]],
      ["缺不良", [{ machine_code: "B07", process_order: 1, legacy_output: 100 }]], ["沒有別台", []], ["其中一台缺值", [pair[0], station("B06", 59, null)]]]
      .flatMap(([name, rows]) => [0, 50].map(reported => ({ name: name + (reported ? "零新增" : ""), reported, rows, down: name === "讀取503", gap: 169 }))),
    ...[["換單", "order"], ["換道", "step"], ["同單同道重開", "reopen"]].map(([name, swap]) => ({ name, swap, hold: true, gap: 129 })),
    { name: "B07守門503", code: "B07", down: true, gap: 169 },
    { name: "B07守門空列", code: "B07", rows: [], gap: 169 },
    ...["A01", ...guarded.filter(code => code !== "B04")].map(code => ({ name: code, code, gap: 61 })),
  ];
  let failed = 0;
  console.log("Chromium", browser.version(), base, "dev-nologin", official, candidate);
  for (const test of cases.filter((_, i) => !process.env.L202_SHARD || i % 3 === Number(process.env.L202_SHARD))) {
    try {
      console.log("CASE", JSON.stringify(test));
      const ref = await runCase(test, official);
      const actual = await runCase(test, candidate);
      console.log(test.name, "40a1762", JSON.stringify(ref.screens), candidate.slice(0, 9), JSON.stringify(actual.screens));
      assert.deepEqual(actual.payload, ref.payload);
      assert.deepEqual(actual.behavior, ref.behavior);
      console.log("EQUAL", test.name, "逐欄、按鍵、原因、守門", JSON.stringify(actual.behavior));
      checkScreens(test, ref.screens, true);
      checkScreens(test, actual.screens, false);
      console.log("PASS", test.name);
    } catch (error) {
      failed++;
      console.log("FAIL", test.name, "預期", test.edit ? 60 : test.gap, "實際", JSON.stringify(error.actual), error.message.split("\n")[0]);
      console.log(error.stack);
    }
  }
  console.log("TOTAL", cases.length, "PASS", cases.length - failed, "FAIL", failed);
  assert.equal(failed, 0);
}

try {
  if (!process.env.L202_ONLY) {
    await legacySuite();
    console.log("PASS legacy ① ③ L01–L20 R01–R14");
  }
  serveBase = false;
  const part = process.env.L202_PART;
  if (!part || part === "changed") await changedSuite();
  if (!part || part === "one") await oneSourceSuite();
} finally {
  await browser.close();
  server.close();
  console.log("browser closed");
}
console.log("b07FollowupGuards browser test passed");
