// Monitor 機台卡片：點「機台加工時間」直接填、今日開工狀態、每日估算（上下料）——瀏覽器端到端測試（Playwright，手機＋平板）。
// 不會碰任何真的後端：config.js 換成指向假專案網域（e2ecardestimatezzzzz.supabase.co）的測試設定，所有 Supabase 請求由這支腳本攔截、
// 用假資料回應；其他對外請求一律擋掉並記錄（最後斷言一次都沒有打到正式專案）。
//
// 跑法（playwright 不是這個 repo 的相依）：
//   npm i --no-save playwright@1.63.0 && npx playwright install chromium
//   node cardEstimate.browser.test.mjs            （截圖寫到 ./.e2e-out/card-estimate/，不進版控）
//   或 MACHTILE_PLAYWRIGHT_MODULE=<已安裝的 playwright/index.js 路徑> node cardEstimate.browser.test.mjs
import { createServer } from "node:http";
import { readFile, mkdir } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";
import { assignedCardFixture } from './assignedCardFixture.mjs';

const root = path.dirname(fileURLToPath(import.meta.url));
const outDir = process.env.CARD_E2E_OUT || path.join(root, ".e2e-out", "card-estimate");
const modSpec = process.env.MACHTILE_PLAYWRIGHT_MODULE ? pathToFileURL(process.env.MACHTILE_PLAYWRIGHT_MODULE).href : "playwright";
const pw = await import(modSpec);
const { chromium, devices } = pw.default || pw;

let pass = 0, fail = 0;
function ok(cond, name, extra = "") {
  if (cond) { pass++; console.log("  PASS " + name); }
  else { fail++; console.log("  FAIL " + name + (extra ? "\n        " + extra : "")); }
}

// ---------- static server for the repo ----------
const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".webmanifest": "application/manifest+json", ".png": "image/png", ".svg": "image/svg+xml" };
const server = createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  let p = decodeURIComponent(url.pathname);
  if (p.endsWith("/")) p += "index.html";
  const file = path.join(root, p);
  if (!file.startsWith(root)) { res.writeHead(403); res.end(); return; }
  try {
    const body = await readFile(file);
    res.writeHead(200, { "Content-Type": types[path.extname(file)] || "application/octet-stream" });
    res.end(body);
  } catch { res.writeHead(404); res.end("not found"); }
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${server.address().port}/`;

// ---------- fixtures ----------
// 假專案網域要長得像 *.supabase.co（HMC 品號目錄會檢查網址格式），但所有請求都被下面的 route 攔截，不會出網
const FAKE = "https://e2ecardestimatezzzzz.supabase.co";
const T = "11111111-1111-4111-8111-111111111111";
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const now = Date.now();
const ago = (min) => new Date(now - min * 60000).toISOString();
// 台灣「今天」幾點幾分 → ISO（台灣固定 +08:00）
const taipeiDate = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Taipei", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(now));
const todayAt = (hhmm) => new Date(`${taipeiDate}T${hhmm}:00+08:00`).toISOString();
const yesterdayAt = (hhmm) => new Date(Date.parse(todayAt(hhmm)) - 86400000).toISOString();

const users = [
  { id: id(901), name: "王小明", legacy_user_id: "1080301", auth: id(801) },   // the signed-in person
  { id: id(902), name: "李大華", legacy_user_id: "1021101" },
  { id: id(903), name: "B03站別", legacy_user_id: "" },
];
const card = (n, wo, machine, status, extra = {}) => ({
  id: id(100 + n), tenant_id: T, work_order_no: wo, customer_name: "測試客戶", part_name: `零件${n}`, drawing_no: null,
  quantity: 400, due_date: "2026-10-20", priority: "normal", work_order_status: "in_progress",
  current_process_id: id(300 + n), current_process_name: machine.startsWith("A") ? "車削" : "銑削",
  current_process_status: status, machine_name: machine, qty_completed: 0, qty_defect: 0, progress_percent: 0,
  last_report_at: ago(30), open_risk_level: null, current_process_off_station: false, ...extra,
});
const cards = [
  card(1, "XX01202609020008", "A01", "running"),
  card(2, "XX01202609160002", "A02", "pending", { last_report_at: null }),
  card(4, "XX01202604140011", "A04", "running"),
  card(6, "XX01202609170001", "B03", "running"),
  card(10, "XX01202609290004", "B01", "running"),
];
// 正式庫幾乎每張單只有品號、沒有圖號：v_work_order_cards 沒有 part_no → App 另外讀 work_orders 補
const partNo = { [id(101)]: "MPW-01-03", [id(102)]: "P16-R01-09", [id(104)]: "CPDG-03-01", [id(106)]: "DSHG-04-02", [id(110)]: "SBSG-03-01" };
const workOrders = cards.map((c) => ({ id: c.id, drawing_no: null, part_no: partNo[c.id], part_name: c.part_name }));
const machines = ["A01", "A02", "A03", "A04", "A05", "B01", "B02", "B03", "B04", "B05", "B06"].map((code, i) => ({
  id: id(200 + i), machine_code: code, machine_name: code, machine_type: code.startsWith("A") ? "車床" : (code === "B01" || code === "B02" ? "臥式加工中心" : "加工中心"),
  location: { A01: "小瀧澤", A02: "大瀧澤", B03: "大立" }[code] || "", status: "idle", display_order: i,
}));
const progress = {
  [id(301)]: { legacy_output: 110, legacy_fail: 1, pending_output: 0, pending_fail: 0, pending_count: 0, oldest_pending_at: null, last_report_at: ago(60), actual_start_at: ago(300), legacy_synced_at: ago(3) },
  [id(302)]: { legacy_output: null, legacy_fail: null, pending_output: 0, pending_fail: 0, pending_count: 0, oldest_pending_at: null, last_report_at: null, actual_start_at: null, legacy_synced_at: null },
  [id(304)]: { legacy_output: 0, legacy_fail: 0, pending_output: 0, pending_fail: 0, pending_count: 0, oldest_pending_at: null, last_report_at: ago(20), actual_start_at: ago(400), legacy_synced_at: ago(3) },
  [id(306)]: { legacy_output: 0, legacy_fail: 0, pending_output: 0, pending_fail: 0, pending_count: 0, oldest_pending_at: null, last_report_at: ago(15), actual_start_at: null, legacy_synced_at: ago(3) },
};
const t0 = "2026-09-20T00:00:00.000Z";
const after = (sec) => new Date(Date.parse(t0) + sec * 1000).toISOString();
const wop = (name) => ({ process_name: name });
const prodA01 = { drawing_no: null, part_no: "MPW-01-03", part_name: "零件1" };
// 機台加工時間（latestMachineTimeByProcess）：A01＝95 秒、A04＝100 秒、B03＝600 秒、B01＝300 秒
const machineTimeRows = [
  { process_id: id(301), cycle_time_seconds: 95, created_at: "2026-09-20T00:00:00Z" },
  { process_id: id(304), cycle_time_seconds: 100, created_at: "2026-09-20T00:00:00Z" },
  { process_id: id(306), cycle_time_seconds: 600, created_at: "2026-09-20T00:00:00Z" },
  { process_id: id(310), cycle_time_seconds: 300, created_at: "2026-09-20T00:00:00Z" },
];
// 上下料校正樣本：A01 這張單（機台 95 秒）＋同產品同工序、已完工的舊單 id(399)（機台 150 秒）
//   上下料樣本：65、105（A01）、110、2850（舊單，後者跨午休）→ 中位數 107.5 → 108 秒（1分48秒），實績 4 次
//   實際約 N 個／天（owner 12/08）：近 14 天整天開工日的每天實報件數平均——昨天 100＋前天 80 → 90（下面 recentDailyRows）
//   每日估算（owner 12/08）：車床上下料固定 1 分鐘 → 8 小時 28800 /（95＋60）＝ 185 件、11 小時 39600 / 155 ＝ 255 件
// A04：同產品只有 2 筆 → 用車床預設 60 秒；每日估算 39600/(100+60) = 247；昨天 1 個整天 196 件，今天 233 件不併入平均
const calibrationRows = [
  { process_id: id(301), machine_id: id(200), user_id: users[0].id, cycle_time_seconds: 95, created_at: "2026-09-20T00:00:00Z", completed_qty: 0, defect_qty: 0, started_at: t0, ended_at: t0, work_order_processes: wop("車削"), work_orders: prodA01 },
  { process_id: id(301), created_at: "2026-09-20T01:00:00Z", completed_qty: 10, defect_qty: 0, started_at: t0, ended_at: after(1600), work_order_processes: wop("車削"), work_orders: prodA01 },
  { process_id: id(301), created_at: "2026-09-20T02:00:00Z", completed_qty: 9, defect_qty: 1, started_at: t0, ended_at: after(2000), work_order_processes: wop("車削"), work_orders: prodA01 },
  { process_id: id(399), machine_id: id(202), user_id: null, cycle_time_seconds: 150, created_at: "2026-09-10T00:00:00Z", completed_qty: 5, defect_qty: 0, started_at: t0, ended_at: after(1300), work_order_processes: wop("車削"), work_orders: prodA01 },
  { process_id: id(399), created_at: "2026-09-10T01:00:00Z", completed_qty: 2, defect_qty: 0, started_at: t0, ended_at: after(6000), work_order_processes: wop("車削"), work_orders: prodA01 },
  // 每件 > 1 小時（跨夜）→ 排除
  { process_id: id(399), created_at: "2026-09-10T02:00:00Z", completed_qty: 1, defect_qty: 0, started_at: t0, ended_at: after(5000), work_order_processes: wop("車削"), work_orders: prodA01 },
  // 推算 < 0（每件 120 秒 < 機台 150 秒）→ 整筆排除
  { process_id: id(399), created_at: "2026-09-10T03:00:00Z", completed_qty: 5, defect_qty: 0, started_at: t0, ended_at: after(600), work_order_processes: wop("車削"), work_orders: prodA01 },
  { process_id: id(304), cycle_time_seconds: 100, created_at: "2026-09-20T00:00:00Z", completed_qty: 0, defect_qty: 0, started_at: t0, ended_at: t0, work_order_processes: wop("車削"), work_orders: { part_no: "CPDG-03-01", part_name: "零件4" } },
  { process_id: id(304), created_at: "2026-09-20T01:00:00Z", completed_qty: 4, defect_qty: 0, started_at: t0, ended_at: after(720), work_order_processes: wop("車削"), work_orders: { part_no: "CPDG-03-01", part_name: "零件4" } },
  { process_id: id(304), created_at: "2026-09-20T02:00:00Z", completed_qty: 5, defect_qty: 0, started_at: t0, ended_at: after(1000), work_order_processes: wop("車削"), work_orders: { part_no: "CPDG-03-01", part_name: "零件4" } },
];
// 同產品＋工序最新一次填 90 秒（A03），刻意與 A01 上方目前值 95 秒不同。
calibrationRows.push({ process_id: id(399), machine_id: id(202), user_id: null, cycle_time_seconds: 90, created_at: new Date(Date.parse(yesterdayAt("07:00")) - 2 * 86400000).toISOString(), completed_qty: 0, defect_qty: 0, started_at: t0, ended_at: t0, work_order_processes: wop("車削"), work_orders: prodA01 });
// 近兩天 A01 每天實報件數（只有 ended_at，不影響上下料樣本）→ 實際約 90 個／天
calibrationRows.push(
  { process_id: id(301), created_at: yesterdayAt("20:20"), ended_at: yesterdayAt("20:20"), completed_qty: 100, defect_qty: 0, work_order_processes: wop("車削"), work_orders: prodA01 },
  { process_id: id(301), created_at: new Date(Date.parse(yesterdayAt("20:20")) - 86400000).toISOString(), ended_at: new Date(Date.parse(yesterdayAt("20:20")) - 86400000).toISOString(), completed_qty: 80, defect_qty: 0, work_order_processes: wop("車削"), work_orders: prodA01 },
);
calibrationRows.push(
  { process_id: id(304), created_at: yesterdayAt("20:20"), started_at: yesterdayAt("08:44"), ended_at: yesterdayAt("20:20"), completed_qty: 196, defect_qty: 0, work_order_processes: wop("車削"), work_orders: { part_no: "CPDG-03-01", part_name: "零件4" } },
  { process_id: id(304), created_at: todayAt("16:00"), started_at: todayAt("08:03"), ended_at: todayAt("16:00"), completed_qty: 230, defect_qty: 3, work_order_processes: wop("車削"), work_orders: { part_no: "CPDG-03-01", part_name: "零件4" } },
);
// 今日開工狀態：A01 今天 08:05 王小明開工（operator_ids）；A04 今天 08:00 開工、17:00 收工；A02 昨天開工（不算）；B03 沒有
const todayRows = [
  { process_id: id(301), report_type: "dailyStart", ended_at: todayAt("08:05"), created_at: todayAt("08:05"), user_id: users[1].id, operator_ids: [users[0].id] },
  { process_id: id(304), report_type: "dailyStart", ended_at: todayAt("08:00"), created_at: todayAt("08:00"), user_id: users[1].id, operator_ids: [users[1].id] },
  { process_id: id(304), report_type: "finish", ended_at: todayAt("17:00"), created_at: todayAt("17:00"), user_id: users[1].id, operator_ids: [users[1].id] },
  { process_id: id(302), report_type: "dailyStart", ended_at: yesterdayAt("23:50"), created_at: yesterdayAt("23:50"), user_id: users[1].id, operator_ids: [users[1].id] },
];

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const jwt = `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub: users[0].auth, email: "op@test.invalid", exp: Math.floor(now / 1000) + 3600, role: "authenticated", app_metadata: { tenant_id: T, role: "operator" } })}.sig`;
// 加工費／每日產值只有管理員看得到（owner 2026-12-08）→ 另一顆 admin 身分的 token
const adminJwt = `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub: users[0].auth, email: "op@test.invalid", exp: Math.floor(now / 1000) + 3600, role: "authenticated", app_metadata: { tenant_id: T, role: "admin" } })}.sig`;
const testConfig = `window.MACHTILE_CONFIG = {
  authMode: "strict", supabaseUrl: "${FAKE}", supabaseAnonKey: "anon-test-key-for-e2e-only", tenantId: "${T}",
  useSupabase: true, useTenantHeaderAuth: true, enableOutboxSubmit: true, enableFileUpload: false,
  enableScheduleContracts: false, enableCalibrationGovernance: false, enableManufacturingQuoteTracking: false,
  useHmcWorklistSupabase: false, oauthEnabled: false, enableJevTriage: false, enableAccountDelete: false,
  enableFinishClose: true, finishCloseMachines: ["A04"], stationCommandMachines: ["A04"],
  enableFaceStatus: false, faceAdminUrl: "", disableServiceWorker: true, hmcFixedStagingEnabled: false,
};`;

// ---------- fake backend ----------
function makeBackend(opts = {}) {
  const b = { calls: [], inserted: new Map(), failNext: 0, reads: [] };
  b.closeRow = opts.closeRow || { command_uuid: id(880), command_type: "close", machine_code: "A04", expected_order_no: "XX01202604140011",
    expected_index_sn: 1, expected_part_no: "CPDG-03-01", status: "applied", requested_at: todayAt("17:01"), applied_at: todayAt("17:02"),
    legacy_snapshot: { kind: "close", Branch: "A", IndexSn: 1, OrderNo: "XX01202604140011", Warning: "", station: "A04", ShortQty: 0, SimSetOk: true, next_step: null, StockInQty: 10, OperateLogId: 9 } };
  b.handle = async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const p = url.pathname;
    const q = decodeURIComponent(url.search);
    const json = (status, body) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
    if (p.startsWith("/auth/v1/user")) return json(200, { id: users[0].auth, email: "op@test.invalid" });
    if (p === "/rest/v1/v_work_order_cards") return json(200, cards);
    if (p === '/rest/v1/work_order_processes' && (url.searchParams.get('select') || '').includes('work_orders!inner')) return json(200, assignedCardFixture(cards, machines));
    if (p === "/rest/v1/v_machine_management_cards") return json(200, machines);
    if (p === "/rest/v1/app_users") {
      const list = users.map(({ auth, ...u }) => (opts.actorUnmapped && u.id === users[0].id ? { ...u, name: opts.actorName || u.name, legacy_user_id: "" } : u));
      if (url.searchParams.get("auth_user_id")) return json(200, [{ id: users[0].id, name: opts.actorName || users[0].name }]);
      return json(200, list);
    }
    if (p === "/rest/v1/work_orders") {
      b.reads.push("work_orders");
      if (opts.failReads) return json(500, { message: "simulated outage" });
      return json(200, workOrders);
    }
    if (p === "/rest/v1/production_reports") {
      if (q.includes("report_type=in.(dailyStart,noon,finish)")) {
        b.reads.push("today");
        if (opts.failReads) return json(500, { message: "simulated outage" });
        return json(200, todayRows);
      }
      if (q.includes("or=(completed_qty.gt.0")) {
        b.reads.push("calibration");
        if (opts.failReads) return json(500, { message: "simulated outage" });
        return json(200, calibrationRows);
      }
      if (q.includes("cycle_time_seconds=not.is.null")) return json(200, machineTimeRows);
      return json(200, []);
    }
    if (p === "/rest/v1/station_commands") return json(200, q.includes("command_type.eq.close") ? [b.closeRow] : [{ command_uuid: b.closeRow.command_uuid }]);
    if (p === "/rest/v1/rpc/batch_report_progress") {
      const body = JSON.parse(req.postData() || "{}");
      return json(200, (body.p_process_ids || []).filter((pid) => progress[pid]).map((pid) => ({ process_id: pid, ...progress[pid] })));
    }
    if (p === "/rest/v1/rpc/field_report_upsert") {
      const body = JSON.parse(req.postData() || "{}");
      b.calls.push(body);
      if (b.failNext > 0) { b.failNext -= 1; return json(400, { message: "simulated permanent rejection" }); }
      if (b.inserted.has(body.p_report_uuid)) return json(200, { report_id: id(7000), inserted: false });
      b.inserted.set(body.p_report_uuid, body.p_payload);
      return json(200, { report_id: id(7000 + b.inserted.size), inserted: true });
    }
    if (p.startsWith("/rest/v1/rpc/")) return json(200, null);
    if (p.startsWith("/rest/v1/")) return json(200, []);
    return json(200, {});
  };
  return b;
}

const blocked = [];
async function newPage(browser, device, backend, token = jwt) {
  const context = await browser.newContext({ ...device, serviceWorkers: "block" });
  await context.addInitScript(([token]) => {
    try {
      sessionStorage.setItem("machtileAuthSession", JSON.stringify({ version: 1, accessToken: token, refreshToken: "", email: "op@test.invalid", authMethod: "password", mode: "session", createdAt: Date.now(), rememberUntil: 0 }));
    } catch {}
  }, [token]);
  await context.route("**/*", async (route) => {
    const u = route.request().url();
    if (u.startsWith(FAKE)) return backend.handle(route);
    if (u.startsWith(base)) {
      if (new URL(u).pathname.endsWith("/config.js")) return route.fulfill({ status: 200, contentType: "text/javascript", body: testConfig });
      return route.continue();
    }
    blocked.push(u);
    return route.abort();
  });
  const page = await context.newPage();
  page.on("dialog", (d) => d.accept());
  const errors = [];
  if (process.env.CARD_DEBUG) page.on("console", (m) => { if (m.type() !== "log") console.log("CONSOLE", m.type(), m.text().slice(0, 300)); });
  page.on("pageerror", (e) => { errors.push(String(e)); if (process.env.CARD_DEBUG) console.log("PAGEERROR", String(e)); });
  return { context, page, errors };
}

async function waitLoaded(page) {
  await page.goto(base, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => document.getElementById("dataSourceLabel")?.textContent.includes("Supabase"), null, { timeout: 20000 });
  // Login acceleration paints usable cards first, then atomically replaces the
  // card section after secondary timing/progress reads settle.
  await page.waitForTimeout(200);
  await page.waitForFunction(() => document.querySelector('#workOrderGrid .machine-tile-card h2')
    && [...document.querySelectorAll('#workOrderGrid .machine-tile-card')].some(card => card.querySelector('h2')?.textContent.includes('A01')
      && card.querySelector('.cycle-mini-grid')?.innerText.includes('1分35秒 / 件')), null, { timeout: 20000 });
  await page.waitForFunction(() => document.querySelectorAll("#workOrderGrid .machine-tile-card").length > 0, null, { timeout: 20000 }).catch(async (e) => {
    console.log("    cards never rendered:", await page.evaluate(() => JSON.stringify({ grid: document.getElementById("workOrderGrid")?.outerHTML.slice(0, 300), orders: state.workOrders.length,  machines: state.machines.length, src: state.source, dash: document.getElementById("dashboardView")?.innerText.slice(0, 400) })));
    throw e;
  });
}

const cardOf = (page, code) => page.locator("#workOrderGrid .machine-tile-card").filter({ has: page.locator("h2", { hasText: code }) }).first();
const realErrors = (errors) => errors.filter((e) => !e.includes("CATALOG_ENDPOINT_INVALID"));

await mkdir(outDir, { recursive: true });
const browser = await chromium.launch();

// ================= phone：估算＋今日狀態＋點卡片填時間 =================
console.log("== 手機（Pixel 7）==");
{
  const be = makeBackend();
  const { context, page, errors } = await newPage(browser, devices["Pixel 7"], be);
  await waitLoaded(page);
  const a01 = cardOf(page, "A01");
  // owner 2026-12-09 21:5x：每日達成搬到上排（.machine-metrics），下排＝加工時間｜基準差異｜交期 → 兩排一起讀
  const grid = async (code) => (await cardOf(page, code).locator(".machine-metrics").innerText()) + " | " + (await cardOf(page, code).locator(".cycle-mini-grid").innerText());

  console.log("-- 每日估算 --");
// 車床卡片（owner 2026-12-08 晚）：每日那格只放一行「實際 N 件／理論 N 件，達成 N%」＋紅綠燈；
//   實際＝昨天 100、前天 80 平均 90；理論＝11 小時 39600 ÷（95＋60）＝ 255 → 35%（紅）
// owner 2026-12-09 21:3x 照建議：卡片改顯示「最近一個整天」真實件數＋日期（昨天 100），不用平均 → 100／255 ＝ 39%（紅）
ok(/\d\d\/\d\d 實際 100 件／理論 255 件，達成 39%/.test(await grid("A01")) && !(await grid("A01")).includes("實際 90 件") && await cardOf(page, "A01").locator("[data-actual-compare=\"39\"].is-bad").count() === 1, "A01：最近整天 100／255 ＝ 39%（紅），不顯示平均 90", await grid("A01"));
const a01Daily = await cardOf(page, "A01").locator(".cycle-daily-estimate").innerText();
ok(!/8小時|11小時|上下料|實際約|產值|加工費/.test(await grid("A01")), "A01 卡片：8h／11h、上下料、實際約、加工費、產值都拿掉了", await grid("A01"));
// owner 2026-12-09 21:5x 照建議：基準差異保留一格；慢 >8% 紅字⚠；算不出來寫「還沒有比較」不放「-」
ok((await grid("A01")).includes("基準差異") && (await cardOf(page, "A01").locator(".cycle-mini-grid").innerText()).includes("交期") && (await cardOf(page, "A01").locator(".machine-metrics").innerText()).includes("每日達成"), "上排＝完成進度｜每日達成；下排有基準差異＋交期", await grid("A01"));
const baselineCells = await page.evaluate(() => ({
  slow: machtileCardBaselineCellHtml({ baselineCycleSec: 150 }, 12),
  slower: machtileCardBaselineCellHtml({ baselineCycleSec: 150 }, 5),
  faster: machtileCardBaselineCellHtml({ baselineCycleSec: 150 }, -10),
  same: machtileCardBaselineCellHtml({ baselineCycleSec: 150 }, 0),
  none: machtileCardBaselineCellHtml({}, null),
}));
ok(baselineCells.slow.includes("is-slow") && baselineCells.slow.includes("⚠ 慢 12%") && baselineCells.slow.includes("以前 2分30秒"), "慢 12% → 紅字⚠＋以前平均", baselineCells.slow);
ok(baselineCells.slower.includes("is-slower") && baselineCells.slower.includes("慢 5%") && !baselineCells.slower.includes("⚠"), "慢 5% → 黃字、沒有⚠", baselineCells.slower);
ok(baselineCells.faster.includes("快 10%") && baselineCells.same.includes("和以前一樣"), "快 10%／一樣", baselineCells.faster + baselineCells.same);
ok(baselineCells.none.includes("還沒有比較") && !/<strong[^>]*>-<\/strong>/.test(baselineCells.none), "算不出來 → 還沒有比較，不放「-」", baselineCells.none);
const a01TodayLines = (await cardOf(page, "A01").locator("[data-actual-today]").count()) ? 1 : 0;
ok(a01Daily.trim().split(/\n+/).filter(Boolean).length === 2 + a01TodayLines, "A01 每日那格：標題＋一行（今天有報才多一行灰字）", a01Daily);
ok(/\d\d\/\d\d 實際 196 件／理論 247 件，達成 79%/.test(await grid("A04")) && await cardOf(page, "A04").locator("[data-actual-compare=\"79\"].is-warn").count() === 1, "A04：只有 1 個整天 → 標 1 天並算 79%（黃）", await grid("A04"));
const earlyActualStates = await page.evaluate(() => {
  const machine = state.machines.find((m) => String(m.code || m.name).toUpperCase() === "A04");
  const order = machtileCardOrders().find((o) => String(o.machine || "").toUpperCase() === "A04");
  const profile = getProgramProfile(order);
  const key = machtileOrderProductKey(order);
  const saved = machtileCardState.dailyActualByKey;
  try {
    machtileCardState.dailyActualByKey = new Map([[key, { days: [], average: null, singleDay: false, todayQty: 41 }]]);
    const today = machtileCardActualCompareHtml(machtileLatheUtilization(machine, order, profile));
    machtileCardState.dailyActualByKey = new Map();
    const none = machtileCardActualCompareHtml(machtileLatheUtilization(machine, order, profile));
    return { today, none };
  } finally { machtileCardState.dailyActualByKey = saved; }
});
ok(earlyActualStates.today.includes("今天已報 41 件（新工序）") && !earlyActualStates.today.includes("%") && !earlyActualStates.today.includes("is-good") && !earlyActualStates.today.includes("is-warn") && !earlyActualStates.today.includes("is-bad"), "0 個整天、今天有量 → 灰字件數，不算達成率", earlyActualStates.today);
ok(earlyActualStates.none.includes("新工序，還沒有報工") && !earlyActualStates.none.includes("0%"), "0 個整天、今天也 0 → 灰字沒有報工，不顯示 0%", earlyActualStates.none);
ok(!(await grid("B03")).includes("達成"), "B03 銑床：不顯示實際對理論（目前只做車床）", await grid("B03"));
ok(!/8小時|11小時|上下料/.test(await grid("A04")), "A04 卡片：8h／11h、上下料都拿掉了", await grid("A04"));
  ok((await grid("B03")).match(/每日估算\s*\n?\s*33 件/) && (await grid("B03")).includes("上下料 3分（預設）"), "B03 銑床：25800 ÷（600＋180）＝ 33 件", await grid("B03"));
  ok(!(await grid("B03")).includes("實際約"), "B03 沒有實績樣本 → 不顯示實際約");
  // 審查 #253：銑床照舊顯示「實際約 N 個／天」（只有車床改成一行達成％）
  const millActual = await page.evaluate(() => {
    const order = state.workOrders.find((o) => String(o.machine || "").toUpperCase() === "B03") || machtileCardOrders().find((o) => String(o.machine || "").toUpperCase() === "B03");
    const key = machtileOrderProductKey(order);
    const saved = machtileCardState.dailyActualByKey;
    machtileCardState.dailyActualByKey = new Map([[key, { average: 33, days: [{ date: "2026-12-07", qty: 30 }, { date: "2026-12-06", qty: 36 }] }]]);
    try {
      const machine = state.machines.find((m) => String(m.code || m.name).toUpperCase() === "B03");
      return machtileCardDailyCell(machine, order, getProgramProfile(order), 33);
    } finally { machtileCardState.dailyActualByKey = saved; }
  });
  ok(millActual.includes("實際約 33 個／天（近 2 天平均）") && !millActual.includes("達成"), "B03 銑床有實績 → 照舊顯示實際約 33 個／天、沒有達成％", millActual);
  ok((await grid("B01")).match(/每日估算\s*\n?\s*53 件/) && (await grid("B01")).includes("上下料 3分（預設）"), "B01 臥式：暫用銑床 180 秒（25800 ÷ 480 ＝ 53）", await grid("B01"));
  ok((await grid("A02")).includes("未填") && (await grid("A02")).match(/每日達成\s*\n?\s*-/), "A02 沒填機台加工時間 → 每日達成「-」", await grid("A02"));
  ok(be.reads.includes("work_orders") && be.reads.includes("calibration"), "有讀品號與報工樣本（只讀）");
  ok(await page.locator("[data-machining-fee],[data-daily-value]").count() === 0, "作業員看不到加工費／每日產值（只給管理員）");

  console.log("-- 今日開工狀態 --");
  const foot = async (code) => cardOf(page, code).locator(".machine-tile-footer > span").first();
  ok((await (await foot("A01")).innerText()) === "今日已開工 08:05・王小明" && await (await foot("A01")).getAttribute("data-today-status") === "started", "A01：今日已開工 08:05・王小明（綠）", await (await foot("A01")).innerText());
  ok((await (await foot("A04")).innerText()) === "已關站" && await (await foot("A04")).getAttribute("data-today-status") === "closed", "A04：先開工後完工且關站套用 → 已關站", await (await foot("A04")).innerText());
  ok((await (await foot("B03")).innerText()) === "今日尚未開工" && await (await foot("B03")).getAttribute("data-today-status") === "none", "B03：今日尚未開工（灰）");
  ok((await (await foot("A02")).innerText()) === "今日尚未開工", "A02：昨天的開工不算");
  const colors = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll(".card-today-status")].map((e) => [e.dataset.todayStatus, getComputedStyle(e).color])));
  ok(colors.started === "rgb(21, 128, 61)" && colors.none === "rgb(115, 128, 149)", "顏色：開工綠、未開工灰", JSON.stringify(colors));

  console.log("-- 收工後關站狀態（正式欄位形狀＋重新整理）--");
  const closeStatus = async () => (await (await foot("A04")).innerText()).replace(/\s+/g, " ").trim();
  be.closeRow = { ...be.closeRow, status: "pending", applied_at: null, legacy_snapshot: null };
  await page.reload({ waitUntil: "domcontentloaded" }); await waitLoaded(page);
  ok((await closeStatus()).includes("完工已記錄 關站處理中"), "等待中：不再只顯示今日已完工", await closeStatus());
  be.closeRow = { ...be.closeRow, status: "rejected", reject_code: "PREVIOUS_STEP_OPEN", reject_message: "上一道仍開著",
    legacy_snapshot: { guard: { code: "PREVIOUS_STEP_OPEN", hard: false } } };
  await page.reload({ waitUntil: "domcontentloaded" }); await waitLoaded(page);
  const renderPurity = await page.evaluate(() => {
    const order = machtileCardOrders().find((item) => item.machine === "A04");
    const machine = machtileMachineForOrder(order);
    const flow = machtileStationReportState(machtileBatchRow("A04"));
    const before = JSON.stringify({ close: flow.close, pending: machtileStationCmd.pending });
    machtileCardFooterStatus(order, machine);
    return { before, after: JSON.stringify({ close: flow.close, pending: machtileStationCmd.pending }) };
  });
  ok((await closeStatus()).includes("完工已記錄，關站還沒完成") && await cardOf(page, "A04").locator("[data-finish-close-confirm]").count() === 0,
    "需確認：卡片只有指引文字、沒有送出按鈕", await closeStatus());
  ok(renderPurity.before === renderPurity.after, "卡片 render 不改 flow.close 或 station command pending", JSON.stringify(renderPurity));
  await cardOf(page, "A04").screenshot({ path: path.join(outDir, "06-close-needs-confirmation.png") });
  be.closeRow = { ...be.closeRow, reject_code: "LOCK_TIMEOUT", reject_message: "工廠系統忙碌", legacy_snapshot: null };
  await page.reload({ waitUntil: "domcontentloaded" }); await waitLoaded(page);
  ok((await closeStatus()).includes("關站沒成功：工廠系統忙碌") && await cardOf(page, "A04").locator("[data-finish-close-confirm]").count() === 0,
    "其他拒絕：白話原因且沒有確認按鈕", await closeStatus());
  be.closeRow = { ...be.closeRow, status: "applied", reject_code: null, reject_message: null, applied_at: todayAt("17:02"),
    legacy_snapshot: { kind: "close", Branch: "A", IndexSn: 1, OrderNo: "XX01202604140011", Warning: "", station: "A04", ShortQty: 0, SimSetOk: true, next_step: null, StockInQty: 10, OperateLogId: 9 } };
  await page.reload({ waitUntil: "domcontentloaded" }); await waitLoaded(page);
  ok((await closeStatus()) === "已關站", "applied：顯示關站已套用", await closeStatus());
  be.closeRow = { ...be.closeRow, status: "pending", applied_at: null, legacy_snapshot: null };
  await page.evaluate(() => localStorage.setItem("machtile.language", "vi"));
  await page.reload({ waitUntil: "domcontentloaded" }); await waitLoaded(page);
  const viClose = await closeStatus();
  ok(viClose.includes("Đã ghi nhận hoàn tất") && !viClose.includes("card_finish_"), "越南文重新整理後不露 key", viClose);
  await page.evaluate(() => localStorage.setItem("machtile.language", "zh-Hant"));
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  ok(overflow <= 1, `手機沒有橫向捲動（${overflow}px）`);
  await a01.scrollIntoViewIfNeeded();
  await a01.screenshot({ path: path.join(outDir, "01-phone-card-a01.png") });
  await page.screenshot({ path: path.join(outDir, "02-phone-monitor.png"), fullPage: true });

  console.log("-- 權限：不能報工的卡片不能開框 --");
  ok(await cardOf(page, "B01").locator("[data-card-ct-edit]").count() === 0, "B01 臥式多盤（卡片沒有「回報」鈕）→ 機台加工時間只讀");
  ok(await cardOf(page, "A01").locator("[data-card-ct-edit]").count() === 1, "A01 可報工 → 可以點");

  console.log("-- 點卡片填時間 --");
  await a01.locator("[data-card-ct-edit]").click();
  const sheet = page.locator("#cardMachineTimeSheet");
  await sheet.locator("[data-card-ct-save]:not([disabled])").waitFor({ timeout: 10000 });
  ok(await sheet.isVisible(), "點了跳出小框");
  ok(!(await page.locator("#detailSheet").evaluate((e) => e.classList.contains("is-open")).catch(() => false)), "不會順便打開工單明細");
  ok(await page.locator("#cardCtMinutes").inputValue() === "1" && await page.locator("#cardCtSeconds").inputValue() === "35", "預填目前的值 1 分 35 秒");
  ok((await sheet.innerText()).includes("報工人：王小明"), "報工人＝登入者");
  // 沒改就按儲存 → 不送
  await sheet.locator("[data-card-ct-save]").click();
  await page.waitForTimeout(200);
  ok(be.calls.length === 0 && (await sheet.locator("[data-card-ct-error]").innerText()).includes("一樣"), "時間沒變 → 不送、說明原因");
  await page.locator("#cardCtMinutes").fill("1");
  await page.locator("#cardCtSeconds").fill("40");
  ok(await sheet.locator("[data-card-ct-error]").count() === 0, "改了數字 → 上一次的紅字消失");
  await page.screenshot({ path: path.join(outDir, "03-phone-editor.png") });
  be.failNext = 1;   // 第一次伺服器拒收 → 再按一次要沿用同一個 report_uuid
  await sheet.locator("[data-card-ct-save]").click();
  await sheet.locator("[data-card-ct-error]").filter({ hasText: "拒收" }).waitFor({ timeout: 15000 });
  ok(be.calls.length === 1, "第一次送出被拒收", String(be.calls.length));
  ok(await sheet.isVisible(), "失敗時小框不關、保留輸入");
  await sheet.locator("[data-card-ct-save]").click();
  await page.waitForFunction(() => !document.getElementById("cardMachineTimeSheet")?.classList.contains("is-open"), null, { timeout: 15000 });
  ok(be.calls.length === 2 && be.calls[0].p_report_uuid === be.calls[1].p_report_uuid, "重按沿用同一個 report_uuid（冪等）");
  ok(be.inserted.size === 1, `後端只收到 1 筆（${be.inserted.size}）`);
  const sent = be.calls[1].p_payload;
  const last = progress[id(301)].last_report_at;
  ok(sent.completed_qty === 0 && sent.defect_qty === 0 && sent.cycle_time_seconds === 100, "0／0 報工，只帶 cycle_time_seconds＝100", JSON.stringify(sent));
  ok(sent.started_at === last && sent.ended_at === last, "started_at＝ended_at＝上一筆報工的時間（不推進起算點）", `${sent.started_at} / ${sent.ended_at} vs ${last}`);
  ok(sent.user_id === users[0].id && JSON.stringify(sent.operators) === JSON.stringify([users[0].id]), "報工人＝登入者（user_id、operators）");
  ok(sent.report_type === "noon" && sent.report_payload?.cycle_time_seconds === 100 && sent.process_id === id(301) && sent.work_order_id === id(101), "類型與工序正確");
  // PR #93 後批次報工改用累計數；卡片時間由專用 core 以同樣輸入重組比對。
  const expected = await page.evaluate(([s, uid]) => {
    const core = window.MachTileCardMachineTimeCore;
    const order = { workOrderId: s.work_order_id, processId: s.process_id, tenantId: s.tenant_id, processStatus: s.status_after_report, done: s.report_payload.machine_qty, total: s.report_payload.work_total_qty };
    const built = core.buildPayload({ order, actorAppUserId: uid, endedAt: new Date().toISOString(), startedAt: s.started_at,
      reportUuid: s.report_uuid, tenantId: s.tenant_id, cycleTimeSeconds: 100 });
    return { ...built.payload, operators: built.operators };
  }, [sent, users[0].id]);
  const norm = (o) => JSON.stringify(Object.keys(o).sort().reduce((a, k) => ({ ...a, [k]: o[k] }), {}));
  ok(norm(expected) === norm(sent), "payload 跟卡片時間專用 core 逐欄相同", `\n        card    ${norm(sent)}\n        expected ${norm(expected)}`);
  ok((await grid("A01")).includes("1分40秒"), "存完卡片立刻顯示新的值 1分40秒", await grid("A01"));
ok(/\D100\D[\s\S]*\D247\D[\s\S]*40%/.test(await grid("A01")) && await cardOf(page, "A01").locator("[data-actual-compare=\"40\"].is-bad").count() === 1, "達成率跟著更新：100 秒 → 理論 247、90／247 ＝ 36%（這位使用者是越南文，只比數字）", await grid("A01"));
  await cardOf(page, "A01").screenshot({ path: path.join(outDir, "04-phone-card-a01-saved.png") });

  console.log("-- 報工畫面的估算跟卡片一致 --");
  await cardOf(page, "A04").locator("[data-report]").click();
  await page.locator('[data-report-type="workStart"]:not([data-report])').click();
  await page.locator("#reportEstimate").waitFor();
  await page.waitForTimeout(300);
  const est = await page.locator("#reportEstimate").innerText();
ok(est.includes("每日約 247 件") && est.includes("上下料 1分"), "報工畫面 A04：每日約 247 件（11 小時，同卡片），並列出上下料", est);
  await page.screenshot({ path: path.join(outDir, "05-phone-report-estimate.png") });
  ok(realErrors(errors).length === 0, "頁面沒有 JS 錯誤（排除假網域觸發的 CATALOG_ENDPOINT_INVALID）", realErrors(errors).join(" | "));
  await context.close();
}

// ================= 沒有對照工號的登入者（例：系統管理者）：也能存，只記機台時間 =================
// 小框只送 0／0（只帶 cycle_time_seconds），回寫橋 SKIP_ZERO 不寫回舊 MES，所以不需要舊 MES 工號（owner 2026-10-02）。
console.log("== 登入者沒有對照舊 MES 工號（系統管理者）→ 也能存，報工人＝登入者 ==");
{
  const be = makeBackend({ actorUnmapped: true, actorName: "系統管理者" });
  const { context, page, errors } = await newPage(browser, devices["Pixel 7"], be);
  await waitLoaded(page);
  await cardOf(page, "A01").locator("[data-card-ct-edit]").click();
  const sheet = page.locator("#cardMachineTimeSheet");
  await sheet.locator("[data-card-ct-save]:not([disabled])").waitFor({ timeout: 10000 });
  const opText = await sheet.locator("[data-card-ct-operator]").innerText();
  ok(opText === "報工人：系統管理者（只記錄機台時間，不寫回舊 MES）", "中性說明：報工人＝系統管理者、只記錄機台時間", opText);
  ok(await sheet.locator("[data-card-ct-notice]").count() === 0 && !(await sheet.innerText()).includes("對照"), "不再出現「還沒對照舊 MES 工號」的擋人訊息");
  ok(!(await page.locator("#cardCtMinutes").isDisabled()) && !(await sheet.locator("[data-card-ct-save]").isDisabled()), "輸入框與儲存可以用");
  await page.locator("#cardCtMinutes").fill("1");
  await page.locator("#cardCtSeconds").fill("40");
  await page.screenshot({ path: path.join(outDir, "06-phone-editor-unmapped.png") });
  await sheet.locator("[data-card-ct-save]").click();
  await page.waitForFunction(() => !document.getElementById("cardMachineTimeSheet")?.classList.contains("is-open"), null, { timeout: 15000 });
  ok(be.calls.length === 1 && be.inserted.size === 1, `送出 1 筆（${be.calls.length}）`);
  const sent = be.calls[0]?.p_payload || {};
  const last = progress[id(301)].last_report_at;
  ok(sent.completed_qty === 0 && sent.defect_qty === 0 && sent.cycle_time_seconds === 100 && sent.report_payload?.cycle_time_seconds === 100, "0／0 報工，只帶 cycle_time_seconds＝100", JSON.stringify(sent));
  ok(sent.started_at === last && sent.ended_at === last, "started_at＝ended_at＝上一筆報工的時間");
  ok(sent.user_id === users[0].id && JSON.stringify(sent.operators) === JSON.stringify([users[0].id]), "報工人＝登入者本人（user_id、operators 都是 app_users.id）", JSON.stringify({ user_id: sent.user_id, operators: sent.operators }));
  ok(!users.some((u) => u.legacy_user_id && JSON.stringify(sent).includes(u.legacy_user_id)), "payload 裡沒有任何舊 MES 工號（不捏造）");
  const expected = await page.evaluate(([s, uid]) => {
    const core = window.MachTileCardMachineTimeCore;
    const order = { workOrderId: s.work_order_id, processId: s.process_id, tenantId: s.tenant_id, processStatus: s.status_after_report, done: s.report_payload.machine_qty, total: s.report_payload.work_total_qty };
    const built = core.buildPayload({ order, actorAppUserId: uid, endedAt: new Date().toISOString(), startedAt: s.started_at,
      reportUuid: s.report_uuid, tenantId: s.tenant_id, cycleTimeSeconds: 100 });
    return { ...built.payload, operators: built.operators };
  }, [sent, users[0].id]);
  const norm = (o) => JSON.stringify(Object.keys(o).sort().reduce((a, k) => ({ ...a, [k]: o[k] }), {}));
  ok(norm(expected) === norm(sent), "payload 跟卡片時間專用 core 逐欄相同", `
        card  ${norm(sent)}
        expected ${norm(expected)}`);
  ok((await cardOf(page, "A01").locator(".cycle-mini-grid").innerText()).includes("1分40秒"), "存完卡片顯示新的值 1分40秒");
  ok(realErrors(errors).length === 0, "沒有 JS 錯誤", realErrors(errors).join(" | "));
  await context.close();
}

// ================= 讀取失敗 → 退回原本的顯示 =================
console.log("== 讀取失敗 → 退回原本的顯示 ==");
{
  const be = makeBackend({ failReads: true });
  const { context, page, errors } = await newPage(browser, devices["Pixel 7"], be);
  await waitLoaded(page);
  const footA01 = await cardOf(page, "A01").locator(".machine-tile-footer > span").first().innerText();
  const footA02 = await cardOf(page, "A02").locator(".machine-tile-footer > span").first().innerText();
  ok(/^(?:30|31) 分鐘前$/.test(footA01), "A01 底部退回原本的「最後回報」（容許跨分鐘邊界）", footA01);
  ok(footA02 === "尚未回報", "A02 底部退回原本的「尚未回報」", footA02);
  ok(await page.locator(".card-today-status").count() === 0, "沒有任何今日狀態標籤");
  const g = await cardOf(page, "A01").locator(".machine-metrics").innerText();
ok(g.includes("新工序，還沒有報工") && !g.includes("0%"), "樣本讀不到 → 車床卡片寫新工序還沒有報工、不顯示 0%", g);
  ok(realErrors(errors).length === 0, "頁面沒有壞（沒有 JS 錯誤）", realErrors(errors).join(" | "));
  await page.screenshot({ path: path.join(outDir, "07-phone-read-failed.png"), fullPage: true });
  await context.close();
}

// ================= 平板 =================
console.log("== 平板（iPad 810×1080）==");
{
  const be = makeBackend();
  const { context, page, errors } = await newPage(browser, { ...devices["iPad (gen 7)"], defaultBrowserType: undefined }, be);
  await waitLoaded(page);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  ok(overflow <= 1, `平板沒有橫向捲動（${overflow}px）`);
  await page.screenshot({ path: path.join(outDir, "08-tablet-monitor.png"), fullPage: false });
  await cardOf(page, "B03").locator("[data-card-ct-edit]").click();
  await page.locator("#cardMachineTimeSheet [data-card-ct-save]:not([disabled])").waitFor({ timeout: 10000 });
  await page.locator("#cardCtMinutes").fill("9");
  await page.locator("#cardCtSeconds").fill("30");
  await page.screenshot({ path: path.join(outDir, "09-tablet-editor.png"), fullPage: false });
  const hit = await page.evaluate(() => { const r = (e) => e.getBoundingClientRect(); const save = document.querySelector("[data-card-ct-save]"); const b = r(save); const top = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); return save.contains(top); });
  ok(hit, "平板：儲存鈕沒有被登入徽章蓋住");
  await page.locator("#cardMachineTimeSheet [data-card-ct-save]").click();
  await page.waitForFunction(() => !document.getElementById("cardMachineTimeSheet")?.classList.contains("is-open"), null, { timeout: 15000 });
  const s = be.calls[0]?.p_payload;
  ok(s && s.cycle_time_seconds === 570 && s.completed_qty === 0 && s.started_at === progress[id(306)].last_report_at && s.ended_at === s.started_at, "B03：0／0、570 秒、起訖＝上一筆報工", JSON.stringify(s));
  const g = (await cardOf(page, "B03").locator(".cycle-mini-grid").innerText()) + " | " + (await cardOf(page, "B03").locator(".machine-metrics").innerText());
  ok(g.includes("9分30秒") && g.match(/每日估算\s*\n?\s*34 件/), "B03 卡片更新：25800 ÷（570＋180）＝ 34", g);
  await cardOf(page, "B03").screenshot({ path: path.join(outDir, "10-tablet-card-b03-saved.png") });
  ok(realErrors(errors).length === 0, "平板沒有 JS 錯誤", realErrors(errors).join(" | "));
  await context.close();
}

// ================= 管理員：分析頁「產能利用率」表（owner 2026-12-08 晚）=================
console.log("== 管理員（Pixel 7）：產能利用率表 ==");
{
  const be = makeBackend();
  const { context, page, errors } = await newPage(browser, devices["Pixel 7"], be, adminJwt);
  await waitLoaded(page);
  ok(await page.locator("#workOrderGrid [data-machining-fee],#workOrderGrid [data-daily-value],#workOrderGrid [data-actual-value]").count() === 0, "管理員的卡片也不再放加工費／產值（搬到表）");
  await page.evaluate(() => switchView("reports"));
  const table = page.locator('[data-analytics-section="capacity"]');
  await table.waitFor({ timeout: 15000 });
  const row = async (code) => (await table.locator(`[data-capacity-machine="${code}"]`).innerText()).replace(/\s+/g, " ");
  const codes = await table.locator("[data-capacity-machine]").evaluateAll((els) => els.map((e) => e.dataset.capacityMachine));
  ok(JSON.stringify(codes) === JSON.stringify(["A01", "A02", "A03", "A04", "A05"]), "只列車床 A01–A05", JSON.stringify(codes));
  const a01Machine = (await table.locator('[data-capacity-machine="A01"] td').first().innerText()).replace(/\s+/g, " ");
  ok(a01Machine.includes("MPW-01-03 零件1") && a01Machine.includes("車削"), "A01 機台欄顯示品號＋品名＋工序", a01Machine);
  const a01History = table.locator('[data-capacity-machine="A01"] + .capacity-history-row [data-capacity-history]');
  ok(!(await a01History.evaluate((el) => el.open)), "加工時間履歷預設收合");
  const historyText = ((await a01History.textContent()) || "").replace(/\s+/g, " ");
  ok(historyText.includes("A03") && historyText.includes("2分30秒") && historyText.includes("沒記錄") && historyText.includes("A01") && historyText.includes("1分35秒") && historyText.includes("王小明"), "同產品＋工序跨機台履歷顯示機台、秒數與可查到的填寫人", historyText);
  ok(historyText.includes("每天實際對照（今天不算）") && historyText.includes("無法判斷"), "展開區含近 14 天逐日對照；缺起訖不當 0", historyText);
  ok(historyText.includes("最新一次填的是 1分30秒（A03 機台），跟上面不同"), "最新填值與上方機台時間不同時顯示白話提示", historyText);
  ok(["日期", "機台", "實報件數", "實際每件", "當時填的時間", "加工時間＋上下料", "狀態"].every((label) => historyText.includes(label)), "逐日表有機台與當時填的時間欄", historyText);
  const formulaText = ((await table.locator(".analytics-formula").textContent()) || "").replace(/\s+/g, " ");
  ok(formulaText.includes("中間停機／空檔也會算進去，所以黃燈可能是停機不是時間填錯") && formulaText.includes("只看最近 3000 筆報工"), "公式說明交代空檔與 3000 筆上限", formulaText);
  // A01 95 秒 → 8h 185、11h 255、實際 90、35%；加工費 2 分 × 6 ＝ 12 → 15；產值 2,775／3,825／1,350
  ok(/1分35秒 185 件 255 件 90 件 35% 15 元 2,775 元 3,825 元 1,500 元 (—|[\d,]+ 元)$/.test(await row("A01")), "A01 一列：1分35秒、185、255、90、35%、15 元、2,775／3,825；最近整天產值 100×15＝1,500（owner 12/09 改最近整天）＋今天產值欄", await row("A01"));
  ok(await table.locator('[data-capacity-machine="A01"] [data-capacity-pct="35"].is-bad').count() === 1, "A01 達成 35% 紅色");
  ok((await table.locator('[data-capacity-machine="A01"] [data-capacity-fee]').getAttribute("title")) === "2 分 × 6 元 ＝ 12 元，進位到 15 元", "A01 加工費滑過看算法");
  // A04 100 秒 → 8h 180、11h 247、單日實際 196（1 天）→ 79%；產值 2,700／3,705／2,940
  ok(/1分40秒 180 件 247 件 196 件（1 天） 79% 15 元 2,700 元 3,705 元 2,940 元 (—|[\d,]+ 元)$/.test(await row("A04")), "A04：表格與卡片共用單日實際 196、79%，並標 1 天", await row("A04"));
  ok(await table.locator('[data-capacity-machine="A04"] [data-capacity-pct="79"].is-warn').count() === 1, "A04 表格單日達成 79% 黃燈");
  ok((await row("A02")).includes("未填") && !(await row("A02")).includes("0%"), "A02 沒填機台加工時間 → 未填、其他 —", await row("A02"));
  const total = (await table.locator("[data-capacity-total]").innerText()).replace(/\s+/g, " ");
  // 合計：8h 365、11h 502、實際 90＋196＝286、達成＝286 ÷ 502＝57%、產值 5,475／7,530／4,290
  ok(/全廠合計 365 件 502 件 286 件 57% 5,475 元 7,530 元 4,440 元/.test(total), "全廠合計：365／502／286／57%／5,475／7,530／最近整天 1,500＋2,940＝4,440", total);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  ok(overflow <= 1, `手機：表格自己橫向捲，頁面不橫向捲動（${overflow}px）`);
  await table.screenshot({ path: path.join(outDir, "11-admin-capacity-table.png") });
  ok(realErrors(errors).length === 0, "管理員頁沒有 JS 錯誤", realErrors(errors).join(" | "));
  await context.close();
}
{
  console.log("== 作業員：看不到產能利用率表 ==");
  const be = makeBackend();
  const { context, page } = await newPage(browser, devices["Pixel 7"], be);
  await waitLoaded(page);
  await page.evaluate(() => switchView("reports"));
  await page.waitForTimeout(500);
  ok(await page.locator('[data-analytics-section="capacity"]').count() === 0 && await page.locator('[data-capacity-history]').count() === 0, "非管理員沒有產能利用率表或履歷 DOM");
  await context.close();
}

await browser.close();
server.close();
const prodHits = blocked.filter((u) => u.includes("muditjubqflrqofbkmav") || u.includes("machtile.com") || (u.includes("supabase.co") && !u.startsWith(FAKE)));
ok(prodHits.length === 0, "沒有任何請求打到正式後端／正式網域", prodHits.join(" "));
console.log(`  (blocked external requests: ${blocked.length}${blocked.length ? " e.g. " + [...new Set(blocked.map((u) => new URL(u).host))].join(",") : ""})`);
console.log(`\n${pass} passed, ${fail} failed  (screenshots: ${outDir})`);
process.exit(fail ? 1 : 0);
