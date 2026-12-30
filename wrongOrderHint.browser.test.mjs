import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const root = path.dirname(fileURLToPath(import.meta.url));
const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".webmanifest": "application/manifest+json" };
const gitShow = name => execFileSync("git", ["show", `7cdcc7c0f660dbb533b1f4ea5173a256b69b6a88:${name}`], { cwd: root, maxBuffer: 4 * 1024 * 1024 });
const baseline = new Map([
  ["index.html", gitShow("index.html")],
  ["app.js", gitShow("app.js")],
  ["version.json", gitShow("version.json")],   // 舊頁面要配舊版本檔，否則會跳「有新版」橫幅，不是功能差異
]);
const server = createServer(async (req, res) => {
  let pathname = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
  const useBaseline = pathname.startsWith("/baseline/");
  pathname = pathname.replace(/^\/(?:baseline|current)\//, "/");
  if (pathname.endsWith("/")) pathname += "index.html";
  const name = pathname.slice(1);
  try {
    const body = useBaseline && baseline.has(name) ? baseline.get(name) : await readFile(path.join(root, name));
    res.writeHead(200, { "Content-Type": types[path.extname(name)] || "application/octet-stream" }); res.end(body);
  } catch { res.writeHead(404); res.end("not found"); }
});
await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
const base = `http://127.0.0.1:${server.address().port}`;
const mod = process.env.MACHTILE_PLAYWRIGHT_MODULE ? pathToFileURL(process.env.MACHTILE_PLAYWRIGHT_MODULE).href : "playwright";
const pw = await import(mod), { chromium } = pw.default || pw;
const browser = await chromium.launch({ headless: true });
const FAKE = "https://wrong-order.test", T = "10000000-0000-4000-8000-000000000001";
const pid = n => `20000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const OLD_PID = pid(1), GOOD_PID = pid(2), BAD_PID = pid(3);
const b64 = o => Buffer.from(JSON.stringify(o)).toString("base64url");
const jwt = `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub: pid(90), email: "planner@test.invalid", exp: 1999999999, role: "authenticated", app_metadata: { tenant_id: T, role: "planner" } })}.sig`;
const cards = [
  { id: pid(101), tenant_id: T, work_order_no: "OLD-001", part_no: "PART-88", part_name: "Part 88", quantity: 100, due_date: "2026-12-31", status: "in_progress", work_order_status: "in_progress", current_process_id: OLD_PID, current_process_name: "車削", current_process_status: "pending", machine_name: "A01", qty_completed: 45, last_report_at: "2026-12-21T00:00:00Z" },
  { id: pid(102), tenant_id: T, work_order_no: "NEW-002", part_no: "PART-88", part_name: "Part 88", quantity: 100, due_date: "2026-12-31", status: "not_started", work_order_status: "not_started", current_process_id: GOOD_PID, current_process_name: "車削", current_process_status: "pending", machine_name: "", qty_completed: 0 },
  { id: pid(103), tenant_id: T, work_order_no: "NEW-003", part_no: "PART-88", part_name: "Part 88", quantity: 100, due_date: "2026-12-31", status: "not_started", work_order_status: "not_started", current_process_id: BAD_PID, current_process_name: "車削", current_process_status: "pending", machine_name: "", qty_completed: 0 },
];
const machine = { id: pid(201), machine_code: "A01", machine_name: "A01", name: "A01", machine_type: "lathe", department_name: "車床課", department_code: "LATHE", status: "idle", is_active: true };
const pool = [
  { source_key: "POOL-GOOD", work_order_no: "NEW-002", process_order: 2, operation_name: "車削", part_no: "PART-88", part_name: "Part 88", quantity: 100, department_code: "LATHE", eligible_machine_codes: ["A01"], source_status: "pending" },
  { source_key: "POOL-BAD", work_order_no: "NEW-003", process_order: 2, operation_name: "車削", part_no: "PART-88", part_name: "Part 88", quantity: 100, department_code: "LATHE", eligible_machine_codes: ["A02"], source_status: "pending" },
];

function config(flag, strict = true) { return `window.MACHTILE_CONFIG={authMode:"${strict ? "strict" : "demo"}",supabaseUrl:"${FAKE}",supabaseAnonKey:"anon",tenantId:"${T}",useSupabase:${strict},useTenantHeaderAuth:true,disableServiceWorker:true,wrongOrderHintEnabled:${flag},cardStepTotalEnabled:false,enableScheduleContracts:false,enableCalibrationGovernance:false,enableManufacturingQuoteTracking:false,useHmcWorklistSupabase:false,oauthEnabled:false,enableJevTriage:false,enableAccountDelete:false,enableFaceStatus:false,hmcFixedStagingEnabled:false,hmcDailyStartEnabled:true,hmcAllOrdersMachines:["A01"]};`; }

function backend() {
  const log = { requests: [], writes: [] };
  let eligibilityRevoked = false, eligibilityReadFailed = false;
  return { log, revokeEligibility() { eligibilityRevoked = true; }, failEligibilityRead() { eligibilityReadFailed = true; }, async handle(route) {
    const req = route.request(), url = new URL(req.url()), p = url.pathname, q = decodeURIComponent(url.search), method = req.method();
    log.requests.push(`${method} ${p}${url.search}`);
    const json = (status, body) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
    if (p === "/auth/v1/user") return json(200, { id: pid(90), email: "planner@test.invalid" });
    if (p.endsWith("/rpc/machine_department_context")) return json(200, { tenant_id: T, role: "planner", is_bridge: false, all_departments: true, department_codes: ["LATHE"] });
    if (p === "/rest/v1/v_work_order_cards") return json(200, cards);
    if (p === "/rest/v1/v_machine_management_cards") return json(200, [machine]);
    if (p === "/rest/v1/app_users") return json(200, [{ id: pid(91), auth_user_id: pid(90), name: "Planner", role: "planner" }]);
    if (p === "/rest/v1/work_order_processes" && (url.searchParams.get("select") || "").includes("work_orders!inner")) return json(200, [{ id: OLD_PID, tenant_id: T, process_order: 2, process_name: "車削", process_type: "machining", status: "pending", off_station_at: null, qty_completed: 45, queue_order: 1, created_at: "2026-12-20T00:00:00Z", actual_start_at: null, manufacture_ii_id: null, simulation_id: null, work_orders: { ...cards[0], legacy_mes_source: null, external_ref: null }, machines: { id: machine.id, machine_code: "A01" } }]);
    if (p === "/rest/v1/work_order_processes" && q.includes("id=in.(")) return json(200, [OLD_PID, GOOD_PID, BAD_PID].filter(id => q.includes(id)).map(id => ({ id, process_order: 2, process_type: "machining", actual_start_at: null })));
    if (p === "/rest/v1/rpc/batch_report_progress") return json(200, [{ process_id: OLD_PID, process_order: 2, qty_completed: 45, last_report_at: "2026-12-21T00:00:00Z" }]);
    if (p === "/rest/v1/rpc/card_step_total_progress") return json(200, [{ process_id: OLD_PID, total_output: 95, machine_output: 45, other_output: 50 }]);
    if (p === "/rest/v1/dispatch_pool_items") {
      if (q.includes("status=eq.waiting")) {
        if (eligibilityReadFailed) return json(503, { message: "dispatch pool unavailable" });
        return json(200, eligibilityRevoked ? pool.map(row => row.source_key === "POOL-GOOD" ? { ...row, eligible_machine_codes: ["A02"] } : row) : pool);
      }
      return json(200, []);
    }
    if (p.endsWith("/rpc/machine_queue_reorder")) {
      log.writes.push({ path: p, body: JSON.parse(req.postData() || "{}") });
      return json(200, null);
    }
    if (!['GET', 'HEAD'].includes(method) && /machtile_submit_station_(?:command|report)|field_report_upsert/.test(p)) log.writes.push({ path: p, body: JSON.parse(req.postData() || "{}") });
    if (p.startsWith("/rest/v1/rpc/")) return json(200, null);
    if (p.startsWith("/rest/v1/")) return json(200, []);
    return json(200, {});
  } };
}

async function strictFixture() {
  const api = backend(), context = await browser.newContext({ serviceWorkers: "block" });
  await context.addInitScript(token => sessionStorage.setItem("machtileAuthSession", JSON.stringify({ version: 1, accessToken: token, refreshToken: "", email: "planner@test.invalid", authMethod: "password", mode: "session", createdAt: Date.now(), rememberUntil: 0 })), jwt);
  await context.route("**/*", route => {
    const u = new URL(route.request().url());
    if (u.origin === FAKE) return api.handle(route);
    if (u.origin === base && u.pathname.endsWith("/config.js")) return route.fulfill({ status: 200, contentType: "text/javascript", body: config(true) });
    if (u.origin === base) return route.continue();
    return route.abort();
  });
  const page = await context.newPage(), errors = [];
  page.on("pageerror", error => errors.push(String(error)));
  page.on("dialog", dialog => dialog.accept());
  await page.goto(`${base}/current/`, { waitUntil: "domcontentloaded" });
  try {
    await page.waitForFunction(() => typeof machtileCommitCardSelection === "function" && Array.isArray(state?.assignedCardOrders)
      && state.assignedCardOrders.length > 0 && state.workOrders?.some(order => Array.isArray(order.eligibleMachineCodes)), null, { timeout: 60000 });
  } catch (error) {
    const diagnostic = await page.evaluate(() => ({ source: state?.source, workOrders: state?.workOrders?.map(x => ({ id: x.id, processId: x.processId, step: x.stationStep, eligible: x.eligibleMachineCodes })), assigned: state?.assignedCardOrders?.length,
      deferred: globalThis.machtileDeferredLoadsSettled, body: document.body?.innerText?.slice(0, 200) }));
    throw new Error(`${error.message}; diagnostic=${JSON.stringify(diagnostic)}; poolRequests=${api.log.requests.filter(x => x.includes("dispatch_pool"))}; pageerrors=${errors.join(" | ")}`);
  }
  return { api, context, page, errors };
}

// 只把網址上的發版字串（?v=20261227-app-xxx）換成同一個記號；有沒有帶 ?v=、檔名、順序、其他參數照原樣逐筆比
const sameVersion = (url) => url.replace(/([?&]v=)\d{8}-app-[\w-]+(?=&|$)/g, "$1<version>");
async function flagOffSnapshot(prefix) {
  const context = await browser.newContext({ serviceWorkers: "block" }), requests = [];
  await context.route("**/*", route => {
    const u = new URL(route.request().url());
    if (u.origin === base) {
      if (u.pathname.endsWith("/version.json")) u.searchParams.set("ts", "<cache-buster>");
      requests.push(`${route.request().method()} ${u.pathname.replace(/^\/(?:baseline|current)/, "")}${sameVersion(u.search)}`);
      if (u.pathname.endsWith("/config.js")) return route.fulfill({ status: 200, contentType: "text/javascript", body: config(false, false) });
      return route.continue();
    }
    return route.abort();
  });
  const page = await context.newPage();
  await page.goto(`${base}/${prefix}/`, { waitUntil: "networkidle" });
  await page.waitForFunction(() => Array.isArray(state?.machines) && state.machines.length > 0);
  const dom = await page.evaluate(() => [...document.body.querySelectorAll("*")].filter(el => !el.closest("#reportFailReason > *")).map(el => [el.tagName, el.id, el.className, [...el.attributes].filter(a => !["style", "aria-label"].includes(a.name)).map(a => {
    const value = a.name === "href" ? a.value.replace(/\/(?:baseline|current)\//, "/") : a.value;
    return `${a.name}=${value}`;
  }).sort()]));
  const coreLoaded = await page.evaluate(() => typeof globalThis.MachTileWrongOrderHintCore !== "undefined");
  await context.close();
  return { requests, dom: dom.map(([tag, id, name, attrs]) => [tag, id, name, attrs.map((a) => (/^(?:href|src)=/.test(a) ? sameVersion(a) : a))]), coreLoaded };
}

let passed = 0;
try {
  const { api, context, page, errors } = await strictFixture();
  const scenario = await page.evaluate(({ oldPid, goodPid, badPid }) => {
    const oldOrder = state.assignedCardOrders.find(x => x.processId === oldPid);
    const good = state.workOrders.find(x => x.processId === goodPid), bad = state.workOrders.find(x => x.processId === badPid);
    const machineCode = "A01", machine = machtileScheduleMachine(machineCode);
    machine.order = oldOrder; machine.orders = [oldOrder, good, bad];
    document.getElementById("machtileCardSelection")?.remove();
    const holder = document.createElement("div"); holder.id = "machtileCardSelection"; holder.dataset.pickOrder = "true"; holder.dataset.pending = "false";
    holder.innerHTML = '<div class="card-selection-panel"><div data-card-selection-error></div></div>'; document.body.appendChild(holder);
    const decision = machtileWrongOrderDecision(oldOrder, machineCode);
    if (decision.show) machtileShowWrongOrderHint(holder, machineCode, oldPid, oldOrder, decision);
    return { decision: { show: decision.show, reason: decision.reason, reported: decision.reported, lastReportedAt: machtileCardActivityOf(oldOrder)?.lastReportAt, ids: (decision.candidates || []).map(x => x.source.processId) }, goodEligible: good.eligibleMachineCodes, badEligible: bad.eligibleMachineCodes, machineCode };
  }, { oldPid: OLD_PID, goodPid: GOOD_PID, badPid: BAD_PID });
  assert.equal(scenario.decision.show, true, `真實載入後應顯示掛錯工單提醒: ${JSON.stringify(scenario.decision)}`);
  assert.deepEqual(scenario.goodEligible, ["A01"], "工單＋道次應把可做資格裝飾到未指派新單");
  assert.deepEqual(scenario.badEligible, ["A02"], "不可做資格也必須來自真實待做池回應");
  assert.deepEqual(scenario.decision.ids, [GOOD_PID], "只建議本機可做的新單");
  assert.equal(api.log.writes.length, 0, "提醒出現前不得寫入");
  await page.locator("[data-wrong-order-switch]").click();
  await page.waitForFunction(() => document.getElementById("machtileCardSelection") == null);
  const queueWrites = api.log.writes.filter(x => x.path.endsWith("/rpc/machine_queue_reorder"));
  assert.equal(queueWrites.length, 1, "真 App 流程只允許一次 queue 寫入");
  assert.equal(queueWrites[0].body.p_payload.process_ids[0], GOOD_PID, "queue 第一筆必須是建議的 chosen process id");
  assert.equal(api.log.writes.filter(x => /machtile_submit_station_(?:command|report)|field_report_upsert/.test(x.path)).length, 0, "不得呼叫 start/report RPC");
  assert.equal(errors.length, 0, errors.join(" | "));
  passed += 8; await context.close();

  const revoked = await strictFixture();
  await revoked.page.evaluate(({ oldPid, goodPid }) => {
    const oldOrder = state.assignedCardOrders.find(x => x.processId === oldPid);
    const good = state.workOrders.find(x => x.processId === goodPid), machineCode = "A01", machine = machtileScheduleMachine(machineCode);
    machine.order = oldOrder; machine.orders = [oldOrder, good];
    document.getElementById("machtileCardSelection")?.remove();
    const holder = document.createElement("div"); holder.id = "machtileCardSelection"; holder.dataset.pickOrder = "true"; holder.dataset.pending = "false";
    holder.innerHTML = '<div class="card-selection-panel"><div data-card-selection-error></div></div>'; document.body.appendChild(holder);
    machtileShowWrongOrderHint(holder, machineCode, oldPid, oldOrder, machtileWrongOrderDecision(oldOrder, machineCode));
  }, { oldPid: OLD_PID, goodPid: GOOD_PID });
  revoked.api.revokeEligibility();
  await revoked.page.locator("[data-wrong-order-switch]").click();
  await revoked.page.waitForFunction(() => document.querySelector("#machtileCardSelection")?.dataset.pending === "false" && document.querySelector("[data-card-selection-error]")?.textContent);
  assert.match(await revoked.page.locator("[data-card-selection-error]").textContent(), /回去重選/, "資格撤銷後須提示重選");
  assert.equal(revoked.api.log.writes.filter(x => x.path.endsWith("/rpc/machine_queue_reorder")).length, 0, "提示後資格撤銷不得寫 queue");
  assert.equal(revoked.errors.length, 0, revoked.errors.join(" | "));
  passed += 3; await revoked.context.close();

  const readFailed = await strictFixture();
  await readFailed.page.evaluate(({ oldPid, goodPid }) => {
    const oldOrder = state.assignedCardOrders.find(x => x.processId === oldPid);
    const good = state.workOrders.find(x => x.processId === goodPid), machineCode = "A01", machine = machtileScheduleMachine(machineCode);
    machine.order = oldOrder; machine.orders = [oldOrder, good];
    document.getElementById("machtileCardSelection")?.remove();
    const holder = document.createElement("div"); holder.id = "machtileCardSelection"; holder.dataset.pickOrder = "true"; holder.dataset.pending = "false";
    holder.innerHTML = '<div class="card-selection-panel"><div data-card-selection-error></div></div>'; document.body.appendChild(holder);
    machtileShowWrongOrderHint(holder, machineCode, oldPid, oldOrder, machtileWrongOrderDecision(oldOrder, machineCode));
  }, { oldPid: OLD_PID, goodPid: GOOD_PID });
  readFailed.api.failEligibilityRead();
  await readFailed.page.locator("[data-wrong-order-switch]").click();
  await readFailed.page.waitForFunction(() => document.querySelector("#machtileCardSelection")?.dataset.pending === "false" && document.querySelector("[data-card-selection-error]")?.textContent);
  assert.match(await readFailed.page.locator("[data-card-selection-error]").textContent(), /回去重選/, "資格讀取失敗後須提示重選");
  assert.equal(readFailed.api.log.writes.filter(x => x.path.endsWith("/rpc/machine_queue_reorder")).length, 0, "資格讀取失敗不得沿用舊資格寫 queue");
  assert.equal(readFailed.errors.length, 0, readFailed.errors.join(" | "));
  passed += 3; await readFailed.context.close();

  const [currentOff, baselineOff] = await Promise.all([flagOffSnapshot("current"), flagOffSnapshot("baseline")]);
  assert.equal(currentOff.coreLoaded, false, "旗標關不得載入 wrongOrderHintCore script");
  assert.deepEqual(currentOff.requests, baselineOff.requests, "旗標關請求清單須與本工作分支改版前 HEAD 相同");
  assert.deepEqual(currentOff.dom, baselineOff.dom, "旗標關 body DOM 須與本工作分支改版前 HEAD 相同");
  passed += 3;
  console.log(`wrongOrderHint.browser: ${passed}/17 PASS; real-load eligibility=2; queue writes=1; revoked eligibility queue writes=0; failed eligibility read queue writes=0; chosen process verified; start/report RPC=0; flag-off baseline=7cdcc7c`);
} finally { await browser.close(); server.close(); }
