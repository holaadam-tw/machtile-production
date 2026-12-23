// Monitor 機台卡片「目前工單」挑最近有活動的那張＋「這台還掛 N 張」——瀏覽器端到端測試（Playwright，手機＋平板）。
// 不會碰任何真的後端：config.js 換成指向假專案網域的測試設定，所有 Supabase 請求由這支腳本攔截、用假資料回應；
// 其他對外請求一律擋掉並記錄（最後斷言一次都沒有打到正式專案）。
// 假資料＝2026-10-02 正式庫唯讀實查的 B04／B06 狀態（單號、品名、舊 MES 結算時間、工序更新時間照抄；id 換成假的）。
//
// 跑法（playwright 不是這個 repo 的相依）：
//   npm i --no-save playwright@1.63.0 && npx playwright install chromium
//   node cardPick.browser.test.mjs            （截圖寫到 ./.e2e-out/card-pick/，不進版控）
//   或 MACHTILE_PLAYWRIGHT_MODULE=<已安裝的 playwright/index.js 路徑> node cardPick.browser.test.mjs
import { createServer } from "node:http";
import { readFile, mkdir } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";
import { assignedCardFixture } from './assignedCardFixture.mjs';

const root = path.dirname(fileURLToPath(import.meta.url));
const outDir = process.env.CARD_PICK_E2E_OUT || path.join(root, ".e2e-out", "card-pick");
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

// ---------- fixtures（2026-10-02 正式庫實查）----------
const FAKE = "https://e2ecardpickzzzzzzzzz.supabase.co";
const T = "11111111-1111-4111-8111-111111111111";
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const now = Date.now();

const users = [
  { id: id(901), name: "王小明", legacy_user_id: "1080301", auth: id(801) },
  { id: id(902), name: "李大華", legacy_user_id: "1021101" },
];
// n → 工序 id＝id(300+n)、工單 id＝id(100+n)
const card = (n, wo, part, machine, due, qty, extra = {}) => ({
  id: id(100 + n), tenant_id: T, work_order_no: wo, customer_name: "測試客戶", part_name: part, drawing_no: null,
  quantity: qty, due_date: due, priority: "normal", work_order_status: "not_started",
  current_process_id: id(300 + n), current_process_name: "加工製程", current_process_status: "pending",
  machine_name: machine, qty_completed: 0, qty_defect: 0, progress_percent: 0,
  last_report_at: null, open_risk_level: null, current_process_off_station: false, ...extra,
});
const cards = [
  card(1, "XX01202609020008", "MPW-01止油閥座", "A01", "2026-09-30", 5000),
  // B04：3 張在站。原本（交期最早）＝A37九孔座；今天真正在做的是 CPDF-16本體（舊 MES 10-02 16:14）
  card(41, "XX01202604140005", "A37九孔座", "B04", "2026-04-30", 165),
  card(42, "XX01202606030002", "P08九孔座-AR齒 (素材用AR16-R01-04-N)", "B04", "2026-06-30", 300),
  card(43, "XX01202609170004", "CPDF-16本體", "B04", "2026-10-31", 219),
  // B06：原本＝CPDG-10平蓋(小孔)；今天 16:16 開工的是 CRG-10本體（工序 10-02 16:19 更新）
  card(61, "XX01202609030001", "CPDG-10平蓋(小孔)", "B06", "2026-10-31", 343),
  card(62, "XX01202609030002", "CPDG-10平蓋(大孔)", "B06", "2026-10-31", 343),
  card(63, "XX01202609290017", "CRG-10本體(新型)(大孔)", "B06", "2026-11-30", 62),
];
const machines = ["A01", "A02", "A03", "A04", "A05", "B01", "B02", "B03", "B04", "B05", "B06"].map((code, i) => ({
  id: id(200 + i), machine_code: code, machine_name: code, machine_type: code.startsWith("A") ? "車床" : (code === "B01" || code === "B02" ? "臥式加工中心" : "加工中心"),
  location: "", status: "idle", display_order: i,
}));
const wop = {
  [id(301)]: { process_order: 3, actual_start_at: null, updated_at: "2026-09-11T00:34:40Z" },
  // A37 的 updated_at 故意設成今天（模擬派工橋同步碰過）：updated_at 不算活動，仍不能被選上
  [id(341)]: { process_order: 7, actual_start_at: null, updated_at: "2026-10-02T09:30:00Z" },
  [id(342)]: { process_order: 7, actual_start_at: null, updated_at: "2026-09-01T01:20:06Z" },
  [id(343)]: { process_order: 1, actual_start_at: null, updated_at: "2026-09-17T08:13:45Z" },
  [id(361)]: { process_order: 1, actual_start_at: null, updated_at: "2026-09-07T06:28:05Z" },
  [id(362)]: { process_order: 1, actual_start_at: null, updated_at: "2026-09-07T06:28:05Z" },
  [id(363)]: { process_order: 1, actual_start_at: null, updated_at: "2026-10-02T08:19:55Z" },
};
const legacy = [
  { work_order_no: "XX01202609020008", machine_code: "A01", process_order: 3, legacy_output: 3440, legacy_updated_at: "2026-09-30T08:36:40Z" },
  { work_order_no: "XX01202604140005", machine_code: "B04", process_order: 7, legacy_output: 55, legacy_updated_at: "2026-08-27T08:08:13Z" },
  { work_order_no: "XX01202606030002", machine_code: "B04", process_order: 7, legacy_output: 120, legacy_updated_at: "2026-09-07T08:12:33Z" },
  { work_order_no: "XX01202609170004", machine_code: "B04", process_order: 1, legacy_output: 96, legacy_updated_at: "2026-10-02T08:14:47Z" },
  { work_order_no: "XX01202609030001", machine_code: "B06", process_order: 1, legacy_output: 0, legacy_updated_at: "2026-09-07T08:13:37Z" },
  { work_order_no: "XX01202609030002", machine_code: "B06", process_order: 1, legacy_output: 0, legacy_updated_at: "2026-09-07T08:13:48Z" },
  { work_order_no: "XX01202609290017", machine_code: "B06", process_order: 1, legacy_output: 0, legacy_updated_at: "2026-10-02T08:16:24Z" },
];
const cardByPid = Object.fromEntries(cards.map((c) => [c.current_process_id, c]));
// batch_report_progress：同一張單同機台同步序的舊 MES 數字（照後端 join 規則）
function progressRow(pid, { cardByPid, wop, legacy }) {
  const c = cardByPid[pid];
  const step = wop[pid]?.process_order;
  const lp = legacy.find((r) => r.work_order_no === c.work_order_no && r.machine_code === c.machine_name && r.process_order === step) || null;
  return {
    process_id: pid, work_order_no: c.work_order_no, machine_code: c.machine_name, process_order: step,
    legacy_input: lp ? lp.legacy_output : null, legacy_output: lp ? lp.legacy_output : null, legacy_fail: lp ? 0 : null,
    legacy_updated_at: lp ? lp.legacy_updated_at : null, legacy_snapshot_at: lp ? lp.legacy_updated_at : null, legacy_synced_at: lp ? lp.legacy_updated_at : null,
    pending_output: 0, pending_fail: 0, pending_count: 0, oldest_pending_at: null, last_report_at: null, actual_start_at: wop[pid]?.actual_start_at || null,
  };
}

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const jwt = `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub: users[0].auth, email: "op@test.invalid", exp: Math.floor(now / 1000) + 3600, role: "authenticated", app_metadata: { tenant_id: T, role: "operator" } })}.sig`;
const testConfig = `window.MACHTILE_CONFIG = {
  authMode: "strict", supabaseUrl: "${FAKE}", supabaseAnonKey: "anon-test-key-for-e2e-only", tenantId: "${T}",
  useSupabase: true, useTenantHeaderAuth: true, enableOutboxSubmit: true, enableFileUpload: false,
  enableScheduleContracts: false, enableCalibrationGovernance: false, enableManufacturingQuoteTracking: false,
  useHmcWorklistSupabase: false, oauthEnabled: false, enableJevTriage: false, enableAccountDelete: false,
  enableFaceStatus: false, faceAdminUrl: "", disableServiceWorker: true, hmcFixedStagingEnabled: false,
  hmcAllOrdersMachines: [],
};`;

// ---------- fake backend ----------
// opts.noActivity：活動時間全部讀不到（work_order_processes／legacy_station_progress 500、進度 RPC 500）→ 退回原本規則
// opts.appReport：{ pid: ISO }＝這道工序 App 報工的最後時間
function makeBackend(opts = {}) {
  const activeCards = opts.cards || cards, activeWop = opts.wop || wop, activeLegacy = opts.legacy || legacy;
  const activeByPid = opts.cards ? Object.fromEntries(activeCards.map((c) => [c.current_process_id, c])) : cardByPid;
  const b = { commands: new Map(), calls: [], inserted: new Map(), writes: [], reads: [] };
  b.handle = async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const p = url.pathname;
    const q = decodeURIComponent(url.search);
    const method = req.method();
    const json = (status, body) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
    if (p.startsWith("/auth/v1/user")) return json(200, { id: users[0].auth, email: "op@test.invalid" });
    if (p === "/rest/v1/rpc/machine_department_context") return json(200, { tenant_id: T, role: opts.role || "planner", is_bridge: false, all_departments: true, department_codes: ["LATHE", "MILL"] });
    // 寫入紀錄：除了讀用的 RPC 以外，任何 POST／PATCH／DELETE 都記下來（切換卡片不可以有任何一筆）
    // 讀用的 RPC（快照／清單／進度）不算寫入
    const readRpc = /^\/rest\/v1\/rpc\/(machine_department_context|batch_report_progress|[a-z_]+_snapshot|[a-z_]+_list)$/.test(p);
    if (method !== "GET" && method !== "HEAD" && !readRpc) b.writes.push(`${method} ${p}`);
    // opts.smart：智慧報工＋完工關站。關站時那一道真的離站（opts.cards 拿掉）；opts.closeStatus 可改成 pending／rejected
    if (opts.smart) {
      const body = JSON.parse(req.postData() || "{}");
      const at = new Date().toISOString();
      const one = p === "/rest/v1/work_order_processes" && (url.searchParams.get("id") || "").startsWith("eq.") ? url.searchParams.get("id").slice(3) : "";
      if (p === "/rest/v1/work_order_processes" && (url.searchParams.get("select") || "").includes("legacy_index_sn,manufacture_ii_id")) return json(200, activeCards.filter((c) => q.includes(c.current_process_id))
        .map((c) => ({ id: c.current_process_id, legacy_index_sn: activeWop[c.current_process_id].process_order, manufacture_ii_id: null, simulation_id: `SIM-${activeWop[c.current_process_id].process_order}`, work_orders: { part_no: c.part_no } })));
      if (one && (url.searchParams.get("select") || "").includes("qty_completed") && !(url.searchParams.get("select") || "").includes("work_orders")) return json(200, [{ id: one, qty_completed: 0, qty_defect: 0 }]);
      if (p.endsWith("/machtile_get_station_report_guard_config")) return json(200, { factory_synced: true, machine_code: body.p_machine_code, report_enabled_machines: { A01: true, A02: true }, report_enabled: true, fail_reason_codes: ["其他"] });
      if (p.endsWith("/machtile_submit_station_report")) {
        opts.smart.push([body.p_preview ? "preview" : "report", body.p_machine_code, body.p_expected_order_no, body.p_expected_index_sn]);
        const row = { command_uuid: body.p_command_uuid, requested_at: at, machine_code: body.p_machine_code, expected_order_no: body.p_expected_order_no, expected_index_sn: body.p_expected_index_sn,
          ...(body.p_preview ? { command_type: "report_preview", status: "previewed", preview_result: { status: "previewed", allowed: true, hard: false, guard_code: "", available: 9999, shown_at: at, legacy_snapshot: { report: { guard: { code: "", hard: false, message: "", Details: { available: 9999 } } } } } }
            : { command_type: "report", status: "applied", applied_at: at }) };
        b.commands.set(row.command_uuid, row);
        return json(200, row);
      }
      if (p.endsWith("/machtile_submit_station_command")) {
        opts.smart.push([body.p_command_type, body.p_machine_code, body.p_expected_order_no, body.p_expected_index_sn]);
        const row = { command_uuid: body.p_command_uuid, command_type: body.p_command_type, machine_code: body.p_machine_code, expected_order_no: body.p_expected_order_no, expected_index_sn: body.p_expected_index_sn, expected_part_no: body.p_expected_part_no, status: "pending", requested_at: at };
        b.commands.set(row.command_uuid, row);
        const gone = activeCards.findIndex((c) => c.machine_name === body.p_machine_code && c.work_order_no === body.p_expected_order_no && activeWop[c.current_process_id]?.process_order === body.p_expected_index_sn);
        if (gone >= 0) activeCards.splice(gone, 1);
        return json(200, row);
      }
      if (p === "/rest/v1/station_commands") {
        const uuid = (url.searchParams.get("command_uuid") || "").slice(3);
        if (!uuid) return json(200, []);
        const row = b.commands.get(uuid);
        if (row?.command_type === "close") return json(200, [{ ...row, status: opts.closeStatus || "applied", ...(opts.closeStatus === "pending" ? {} : opts.closeStatus === "rejected" ? { reject_code: "LOCK_TIMEOUT", reject_message: "busy" } : { applied_at: at }) }]);
        return json(200, row ? [row] : []);
      }
    }
    if (p === "/rest/v1/v_work_order_cards") return json(200, opts.viewCards || activeCards);
    if (p === "/rest/v1/v_machine_management_cards") return json(200, machines);
    if (p === "/rest/v1/app_users") {
      if (url.searchParams.get("auth_user_id")) return json(200, [{ id: users[0].id, name: users[0].name }]);
      return json(200, users.map(({ auth, ...u }) => u));
    }
    if (p === "/rest/v1/work_order_processes") {
      if ((url.searchParams.get('select') || '').includes('work_orders!inner')) return json(200, assignedCardFixture(activeCards, machines, activeWop));
      if (q.includes("queue_order=not.is.null")) return json(200, []);
      const m = q.match(/id=in\.\(([^)]*)\)/);
      if (m && q.includes("actual_start_at")) {
        b.reads.push("wop");
        if (q.includes("updated_at")) b.reads.push("wop-asked-updated_at");
        if (opts.noActivity || b.fail) return json(500, { message: "simulated outage" });
        return json(200, m[1].split(",").filter((pid) => activeWop[pid]).map((pid) => ({ id: pid, ...activeWop[pid] })));
      }
      return json(200, []);
    }
    if (p === "/rest/v1/legacy_station_progress") {
      b.reads.push("legacy");
      if (opts.noActivity || b.fail) return json(500, { message: "simulated outage" });
      const m = q.match(/work_order_no=in\.\(([^)]*)\)/);
      const wanted = m ? m[1].split(",").map((s) => s.replace(/"/g, "")) : [];
      return json(200, activeLegacy.filter((r) => wanted.includes(r.work_order_no)).map(({ legacy_output, ...r }) => r));
    }
    if (p === "/rest/v1/rpc/batch_report_progress") {
      b.reads.push("progress");
      if (opts.noActivity || b.fail) return json(500, { message: "simulated outage" });
      const body = JSON.parse(req.postData() || "{}");
      return json(200, (body.p_process_ids || []).filter((pid) => activeByPid[pid]).map((pid) => {
        const row = progressRow(pid, { cardByPid: activeByPid, wop: activeWop, legacy: activeLegacy });
        if (opts.appReport && opts.appReport[pid]) row.last_report_at = opts.appReport[pid];
        return row;
      }));
    }
    if (p === "/rest/v1/rpc/field_report_upsert") {
      const body = JSON.parse(req.postData() || "{}");
      b.calls.push(body);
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
async function newPage(browser, device, backend) {
  const context = await browser.newContext({ ...device, serviceWorkers: "block" });
  await context.addInitScript(([token]) => {
    try {
      sessionStorage.setItem("machtileAuthSession", JSON.stringify({ version: 1, accessToken: token, refreshToken: "", email: "op@test.invalid", authMethod: "password", mode: "session", createdAt: Date.now(), rememberUntil: 0 }));
    } catch {}
  }, [jwt]);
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
  page.on("pageerror", (e) => errors.push(String(e)));
  return { context, page, errors };
}

async function waitLoaded(page) {
  await page.goto(base, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => document.getElementById("dataSourceLabel")?.textContent.includes("Supabase"), null, { timeout: 20000 });
  await page.waitForFunction(() => document.querySelectorAll("#workOrderGrid .machine-tile-card").length > 0, null, { timeout: 20000 });
}

const cardOf = (page, code) => page.locator("#workOrderGrid .machine-tile-card").filter({ has: page.locator("h2", { hasText: code }) }).first();
const shownOn = async (page, code) => (await cardOf(page, code).locator(".job-order-highlight").innerText()).trim();
const realErrors = (errors) => errors.filter((e) => !e.includes("CATALOG_ENDPOINT_INVALID"));

await mkdir(outDir, { recursive: true });
const browser = await chromium.launch(process.env.MACHTILE_CHROMIUM_EXECUTABLE ? { executablePath: process.env.MACHTILE_CHROMIUM_EXECUTABLE } : {});

// ================= 手機：B04／B06 挑最近活動、還掛 N 張、切換、報工預設 =================
console.log("== 手機（Pixel 7）：正式庫 10-02 狀態 ==");
{
  const be = makeBackend();
  const { context, page, errors } = await newPage(browser, devices["Pixel 7"], be);
  await waitLoaded(page);
  console.log("-- 挑最近活動的那張 --");
  ok((await shownOn(page, "B04")).startsWith("XX01202609170004 · CPDF-16本體"), "B04 卡片＝CPDF-16本體（舊 MES 10-02 16:14），不是 4 月的 A37九孔座", await shownOn(page, "B04"));
  ok((await shownOn(page, "B06")).startsWith("XX01202609290017 · CRG-10本體"), "B06 卡片＝CRG-10本體（舊 MES 10-02 16:16），不是 CPDG-10平蓋(小孔)", await shownOn(page, "B06"));
  ok((await shownOn(page, "A01")).startsWith("XX01202609020008"), "A01 只有一張 → 照舊");
  ok(be.reads.includes("wop") && be.reads.includes("legacy"), "有讀開工時間與舊 MES 結算時間（只讀）");
  ok(!be.reads.includes("wop-asked-updated_at"), "不再讀 work_order_processes.updated_at");
  ok(be.reads.filter((r) => r === "progress").length === 1, `進度 RPC 只查一次（卡片完成數與挑單共用，${be.reads.filter((r) => r === "progress").length} 次）`);
  ok((await cardOf(page, "B04").locator(".machine-metrics").innerText()).includes("96/219"), "B04 完成進度跟著那張單（舊 MES 96／219）", await cardOf(page, "B04").locator(".machine-metrics").innerText());

  console.log("-- 這台還掛 N 張 --");
  const sumB04 = cardOf(page, "B04").locator("[data-card-orders-summary]");
  ok((await sumB04.innerText()).trim() === "這台還掛 2 張", "B04：這台還掛 2 張", await sumB04.innerText());
  ok((await cardOf(page, "B06").locator("[data-card-orders-summary]").innerText()).trim() === "這台還掛 2 張", "B06：這台還掛 2 張");
  ok(await cardOf(page, "A01").locator("[data-card-orders]").count() === 0, "A01 只有一張 → 不顯示「還掛」");
  ok(await cardOf(page, "A02").locator("[data-card-orders]").count() === 0, "A02 沒有單 → 不顯示");
  await sumB04.click();
  const items = cardOf(page, "B04").locator(".card-order-item");
  ok(await items.count() === 3, "點開：B04 全部 3 張在站單", String(await items.count()));
  const listText = await cardOf(page, "B04").locator(".card-order-list").innerText();
  // 2026-10-02 清單改版：品名當標題 → 單號（灰色小字）→ 進度「96/219（44%）」→ 最後活動相對時間＋來源小色塊；完整時間放在 title
  ok(/CPDF-16本體[\s\S]*目前顯示[\s\S]*XX01202609170004[\s\S]*96\/219（44%）[\s\S]*最後活動[\s\S]*舊 MES/.test(listText), "第一列：品名、目前顯示、單號、進度（百分比）、最後活動、來源", listText);
  ok(!listText.includes("顯示中") && !listText.includes("改顯示這張"), "舊字樣「顯示中」「改顯示這張」不再出現", listText);
  const rowInfo = await items.evaluateAll((els) => els.map((el) => ({
    key: el.dataset.cardOrderKey,
    part: el.querySelector(".card-order-part")?.textContent.trim(),
    no: el.querySelector(".card-order-no")?.textContent.trim(),
    qty: el.querySelector(".card-order-qty")?.textContent.trim(),
    title: el.querySelector("[data-card-order-activity]")?.getAttribute("title") || "",
    when: el.querySelector(".card-order-when")?.textContent.trim() || "",
    src: el.querySelector("[data-card-order-src]")?.dataset.cardOrderSrc || "",
    srcText: el.querySelector("[data-card-order-src]")?.textContent.trim() || "",
    badge: el.querySelector(".card-order-shown")?.textContent.trim() || "",
    pick: el.querySelector(".card-order-pick")?.textContent.trim() || "",
  })));
  ok(JSON.stringify(rowInfo.map((r) => [r.part, r.no, r.qty])) === JSON.stringify([["CPDF-16本體", "XX01202609170004 · 第 1 道", "96/219（44%）"], ["P08九孔座-AR齒 (素材用AR16-R01-04-N)", "XX01202606030002 · 第 7 道", "120/300（40%）"], ["A37九孔座", "XX01202604140005 · 第 7 道", "55/165（33%）"]]), "三張依最近活動排序；品名、單號＋第幾道、進度（百分比）各自正確", JSON.stringify(rowInfo));
  ok(rowInfo[0].title === "最後活動 10/02 16:14（舊 MES 報工）" && rowInfo[1].title === "最後活動 09/07 16:12（舊 MES 報工）" && rowInfo[2].title === "最後活動 08/27 16:08（舊 MES 報工）", "完整最後活動時間（台灣時間）放在 title", JSON.stringify(rowInfo.map((r) => r.title)));
  const expectWhen = await page.evaluate(() => ["2026-10-02T08:14:47Z", "2026-09-07T08:12:33Z", "2026-08-27T08:08:13Z"].map((t) => `最後活動 ${machtileCardActiveCore.relativeActivityText(t)}`));
  ok(JSON.stringify(rowInfo.map((r) => r.when)) === JSON.stringify(expectWhen), "最後活動改成相對時間（例：3 小時前／昨天 16:57）", JSON.stringify(rowInfo.map((r) => r.when)));
  ok(rowInfo.every((r) => r.src === "legacy" && r.srcText === "舊 MES"), "來源小色塊：舊 MES", JSON.stringify(rowInfo.map((r) => r.srcText)));
  ok(rowInfo[0].badge === "目前顯示" && rowInfo[0].pick === "" && rowInfo.slice(1).every((r) => r.badge === "" && r.pick === "切換顯示"), "目前顯示那列只有「目前顯示」小標、沒有切換按鈕；其他列「切換顯示」", JSON.stringify(rowInfo.map((r) => [r.badge, r.pick])));
  const look = await cardOf(page, "B04").evaluate((card) => {
    const cs = (el) => getComputedStyle(el);
    const shown = card.querySelector(".card-order-item.is-shown");
    const other = card.querySelector(".card-order-item:not(.is-shown)");
    const badge = shown.querySelector(".card-order-shown");
    const pick = other.querySelector(".card-order-pick");
    const src = other.querySelector(".card-order-src");
    return {
      shownBg: cs(shown).backgroundColor, shownLeft: cs(shown).borderLeftWidth, shownLeftColor: cs(shown).borderLeftColor,
      otherBg: cs(other).backgroundColor, otherLeft: cs(other).borderLeftWidth,
      badgeBg: cs(badge).backgroundColor, badgeFg: cs(badge).color,
      partSize: parseFloat(cs(other.querySelector(".card-order-part")).fontSize), partWeight: Number(cs(other.querySelector(".card-order-part")).fontWeight),
      noSize: parseFloat(cs(other.querySelector(".card-order-no")).fontSize), noColor: cs(other.querySelector(".card-order-no")).color,
      pickBorder: cs(pick).borderTopWidth, pickBg: cs(pick).backgroundColor, pickH: pick.getBoundingClientRect().height,
      srcBg: cs(src).backgroundColor,
      bar: !!other.querySelector(".card-order-progress .card-order-bar .progress-fill"),
      note: card.querySelector(".card-order-note").textContent.trim(),
    };
  });
  ok(look.shownBg === "rgb(234, 243, 255)" && look.shownLeft === "4px" && look.shownLeftColor === "rgb(0, 103, 255)", "目前顯示那列：淡藍底＋左側 4px 藍條", JSON.stringify(look));
  ok(look.otherBg === "rgb(255, 255, 255)" && look.otherLeft === "1px", "其他列：白底、一般框線");
  ok(look.badgeBg === "rgb(0, 103, 255)" && look.badgeFg === "rgb(255, 255, 255)", "「目前顯示」藍底白字小標", JSON.stringify(look));
  ok(look.partSize > look.noSize && look.partWeight >= 700 && look.noColor === "rgb(102, 112, 133)", "品名放大加粗；單號小一號、灰色", JSON.stringify(look));
  ok(look.pickBorder === "1px" && look.pickBg === "rgb(255, 255, 255)" && look.pickH >= 32 && look.pickH <= 40, "「切換顯示」細框次要按鈕（不再是大藍框）", JSON.stringify(look));
  ok(look.srcBg === "rgb(238, 242, 246)", "舊 MES 來源色塊＝灰", look.srcBg);
  ok(look.bar, "每列有細進度條");
  ok(look.note === "依最近活動自動挑選；B 機切換後會記住", "說明正確寫明 B 機切換後會記住", look.note);
  ok(!(await page.locator("#detailSheet").evaluate((e) => e.classList.contains("is-open"))), "點「還掛」不會打開工單明細");
  await cardOf(page, "B04").scrollIntoViewIfNeeded();
  await cardOf(page, "B04").screenshot({ path: path.join(outDir, "01-phone-b04-list.png") });

  console.log("-- 報工預設＝卡片那張 --");
  await cardOf(page, "B04").locator(".machine-report-button").click();
  await page.locator("#reportSheet.is-open").waitFor();
  ok((await page.locator("#reportWorkNo").innerText()).trim() === "XX01202609170004", "B04 卡片「回報」→ 報工單號＝CPDF-16本體", await page.locator("#reportWorkNo").innerText());
  ok(await page.evaluate(() => selectedOrder?.processId) === id(343), "報工的工序＝CPDF-16 那道");
  await page.evaluate(() => closeReport());
  await page.evaluate(() => openReport("", { machine: "B04", reportType: "dailyStart" }));
  ok((await page.locator("#reportWorkNo").innerText()).trim() === "XX01202609170004", "只帶機台（機台 QR 路徑）→ 也是卡片那張（原本會挑交期最早的 A37）", await page.locator("#reportWorkNo").innerText());
  await page.evaluate(() => closeReport());

  console.log("-- 切換卡片顯示（只改畫面）--");
  const writesBefore = be.writes.length;
  await cardOf(page, "B04").locator('[data-card-pick-key="' + id(341) + '"]').click();
  ok((await shownOn(page, "B04")).startsWith("XX01202604140005 · A37九孔座"), "切到 A37 → 卡片顯示 A37九孔座", await shownOn(page, "B04"));
  ok((await cardOf(page, "B04").locator("[data-card-orders-summary]").innerText()).replace(/\s+/g, "") === "這台還掛2張手動切換中", "標示手動切換中（同一行）", await cardOf(page, "B04").locator("[data-card-orders-summary]").innerText());
  ok((await cardOf(page, "B04").locator(".machine-metrics").innerText()).includes("55/165"), "進度跟著換成 55／165");
  ok(be.writes.length === writesBefore, "切換沒有任何寫入請求", be.writes.slice(writesBefore).join(" | "));
  await cardOf(page, "B04").locator(".machine-report-button").click();
  await page.locator("#reportSheet.is-open").waitFor();
  ok((await page.locator("#reportWorkNo").innerText()).trim() === "XX01202604140005", "切換後「回報」→ 報到畫面上顯示的 A37（看到哪張報哪張）");
  await page.evaluate(() => closeReport());
  // 2026-10-02 起展開／收起會記住：切換後重畫仍維持展開，不用再點一次
  ok(await cardOf(page, "B04").locator("[data-card-orders]").evaluate((el) => el.open), "切換後清單仍展開");
  await cardOf(page, "B04").screenshot({ path: path.join(outDir, "02-phone-b04-switched.png") });
  const switched = await cardOf(page, "B04").evaluate((card) => ({
    shown: card.querySelector(".card-order-item.is-shown .card-order-part")?.textContent.trim(),
    badges: card.querySelectorAll(".card-order-shown").length,
    picks: [...card.querySelectorAll(".card-order-pick")].map((b) => b.textContent.trim()),
    auto: card.querySelector(".card-order-note .card-order-auto")?.textContent.trim() || "",
  }));
  ok(switched.shown === "A37九孔座" && switched.badges === 1 && switched.picks.length === 2 && switched.picks.every((t) => t === "切換顯示"), "切換後「目前顯示」移到 A37，其他兩列「切換顯示」", JSON.stringify(switched));
  ok(switched.auto === "恢復自動", "手動切換中 → 說明那行有「恢復自動」");
  await cardOf(page, "B04").locator(".card-order-auto").click();
  ok((await shownOn(page, "B04")).startsWith("XX01202609170004"), "恢復自動 → 回到 CPDF-16本體");
  ok(await cardOf(page, "B04").locator(".card-order-auto").count() === 0, "恢復自動後按鈕消失");
  ok(be.writes.length === writesBefore, "恢復自動也沒有寫入");
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  ok(overflow <= 1, `手機沒有橫向捲動（${overflow}px）`);
  await page.screenshot({ path: path.join(outDir, "03-phone-monitor.png"), fullPage: true });

  console.log("-- 批次報工預設＝卡片那張，送出報到對的單 --");
  await page.locator('.mobile-tab[data-view="batchLathe"]').click();
  await page.locator('[data-batch-root="lathe"] .batch-switch-btn[data-view="batchMill"]').click();
  const mill = page.locator('[data-batch-root="mill"]');
  await mill.locator('[data-batch-row="B04"]').waitFor();
  await page.waitForFunction(() => !document.querySelector('[data-batch-root="mill"] [data-batch-refresh]')?.disabled);
  ok(await mill.locator('[data-batch-order="B04"] option').count() === 3, "B04 下拉選單本來就能選同機台的 3 張單");
  ok(await mill.locator('[data-batch-order="B04"]').inputValue() === id(343), "B04 預設＝CPDF-16（跟卡片一致）", await mill.locator('[data-batch-order="B04"]').inputValue());
  ok(await mill.locator('[data-batch-order="B06"]').inputValue() === id(363), "B06 預設＝CRG-10本體（跟卡片一致）", await mill.locator('[data-batch-order="B06"]').inputValue());
  await mill.locator('[data-batch-mode="dailyStart"]').click();
  for (const code of ["B03", "B05", "B06"]) {
    const box = mill.locator(`[data-batch-select="${code}"]`);
    if (await box.count() && await box.isEnabled() && await box.isChecked()) await box.uncheck();
  }
  ok(await mill.locator("[data-batch-first-article]").count() === 0, "今日開工已不要求首件檢查（首件在首次開工）");
  await page.screenshot({ path: path.join(outDir, "04-phone-mill-default.png"), fullPage: true });
  await mill.locator("[data-batch-submit]").click();
  for (let i = 0; i < 80 && be.calls.length === 0; i++) await page.waitForTimeout(100);
  await page.waitForTimeout(300);
  ok(be.calls.length === 1, `只送 B04 一台（${be.calls.length}）`);
  ok(be.calls[0]?.p_payload?.process_id === id(343) && be.calls[0]?.p_payload?.work_order_id === id(143), "批次今日開工報在 CPDF-16 那道（不是 A37）", JSON.stringify(be.calls[0]?.p_payload || {}).slice(0, 200));
  ok(realErrors(errors).length === 0, "頁面沒有 JS 錯誤", realErrors(errors).join(" | "));
  await context.close();
}

// ================= 批次：填到一半卡片換張，送出仍是填的那張 =================
console.log("== 批次：開始填之後卡片切換 → 這一列不會偷偷換單 ==");
{
  const be = makeBackend({ appReport: { [id(343)]: new Date(now - 30 * 60000).toISOString() } });
  const { context, page, errors } = await newPage(browser, devices["Pixel 7"], be);
  await waitLoaded(page);
  ok((await shownOn(page, "B04")).startsWith("XX01202609170004"), "App 30 分鐘前報過 CPDF-16 → B04 卡片＝CPDF-16");
  await page.evaluate(() => switchView("batchMill"));
  const mill = page.locator('[data-batch-root="mill"]');
  await mill.locator('[data-batch-row="B04"]').waitFor();
  await page.waitForFunction(() => !document.querySelector('[data-batch-root="mill"] [data-batch-refresh]')?.disabled);
  // 中午報工：在 B04 這一列填良品＝開始填 → 這一列固定成畫面上的 CPDF-16
  ok(await mill.locator('[data-batch-order="B04"]').inputValue() === id(343), "B04 預設＝CPDF-16");
  await mill.locator('[data-batch-row="B04"] [data-batch-good]').fill("3");
  await page.evaluate((key) => machtileSetCardPick("B04", key), id(342));   // 別的畫面把卡片切到 P08
  ok((await page.evaluate(() => machtileCardOrderForMachine("B04")?.id)) === "XX01202606030002", "卡片已切到 P08");
  ok(await mill.locator('[data-batch-order="B04"]').inputValue() === id(343), "批次這一列仍是填的時候看到的 CPDF-16", await mill.locator('[data-batch-order="B04"]').inputValue());
  ok(await mill.locator('[data-batch-row="B04"] [data-batch-good]').inputValue() === "3", "填的數字還在");
  // 簡化版：沒有今日開工紀錄時報工人留空要自己選（owner 10/31 核准）；選登入者＝舊版預設的同一人，payload 不變
  await mill.locator('[data-batch-operator="B04"]').selectOption(users[0].id);
  ok(await mill.locator('[data-batch-order="B04"]').inputValue() === id(343), "選報工人後這一列仍是 CPDF-16");
  await mill.locator("[data-batch-submit]").click();
  for (let i = 0; i < 80 && be.calls.length === 0; i++) await page.waitForTimeout(100);
  await page.waitForTimeout(300);
  ok(be.calls.length === 1 && be.calls[0]?.p_payload?.process_id === id(343) && be.calls[0]?.p_payload?.completed_qty === 3, "送出報在 CPDF-16、良品 3（不會報到錯的單）", JSON.stringify(be.calls.map((c) => [c.p_payload?.process_id, c.p_payload?.completed_qty])));
  ok(realErrors(errors).length === 0, "沒有 JS 錯誤", realErrors(errors).join(" | "));
  await context.close();
}

// ================= 沒有活動時間 → 退回原本規則 =================
console.log("== 活動時間全部讀不到 → 退回原本的規則（交期最早），頁面不壞 ==");
{
  const be = makeBackend({ noActivity: true });
  const { context, page, errors } = await newPage(browser, devices["Pixel 7"], be);
  await waitLoaded(page);
  ok((await shownOn(page, "B04")).startsWith("XX01202604140005 · A37九孔座"), "B04 退回原本規則 → A37九孔座（交期 04-30 最早）", await shownOn(page, "B04"));
  ok((await shownOn(page, "B06")).startsWith("XX01202609030001 · CPDG-10平蓋(小孔)"), "B06 退回原本規則 → CPDG-10平蓋(小孔)", await shownOn(page, "B06"));
  ok((await cardOf(page, "B04").locator("[data-card-orders-summary]").innerText()).trim() === "這台還掛 2 張", "仍顯示這台還掛 2 張");
  await cardOf(page, "B04").locator("[data-card-orders-summary]").click();
  ok((await cardOf(page, "B04").locator(".card-order-list").innerText()).includes("沒有活動紀錄"), "清單標示沒有活動紀錄");
  const idle = await cardOf(page, "B04").locator(".card-order-item").evaluateAll((els) => els.map((el) => ({ shown: el.classList.contains("is-shown"), opacity: Number(getComputedStyle(el).opacity), text: el.querySelector("[data-card-order-activity]")?.textContent.trim() })));
  ok(idle.every((r) => r.text === "沒有活動紀錄"), "每列都寫「沒有活動紀錄」", JSON.stringify(idle));
  ok(idle.filter((r) => !r.shown).every((r) => r.opacity < 1) && idle.filter((r) => r.shown).every((r) => r.opacity === 1), "沒有活動紀錄的其他列整列變淡（目前顯示那列不變淡）", JSON.stringify(idle));
  await page.evaluate(() => openReport("", { machine: "B04", reportType: "dailyStart" }));
  ok((await page.locator("#reportWorkNo").innerText()).trim() === "XX01202604140005", "報工預設也跟卡片一致（A37）");
  ok(realErrors(errors).length === 0, "頁面沒有 JS 錯誤", realErrors(errors).join(" | "));
  await page.evaluate(() => closeReport());
  await cardOf(page, "B04").screenshot({ path: path.join(outDir, "05-phone-b04-fallback.png") });
  await context.close();
}

// ================= L-100：記住的 B 機工單何時必須重選 =================
console.log("== L-100：同台至少兩張時，跨工作日／別張新活動／生管改排才要求重選 ==");
for (const scenario of [
  { name: "別張有新報工", kind: "activity", field: "lastReportAt" },
  { name: "別張有新開工", kind: "activity", field: "actualStartAt" },
  { name: "跨工作日", kind: "day" },
  { name: "生管改排第一張", kind: "schedule" },
]) {
  const be = makeBackend();
  const { context, page, errors } = await newPage(browser, { ...devices["iPad (gen 7)"], defaultBrowserType: undefined }, be);
  await waitLoaded(page);
  await page.evaluate(({ chosen, other, scenario }) => {
    config.stickyCardPickMachines = ["B04"];
    const orders = machtileStickyOrders("B04");
    machtileStickyPickSetOrder("B04", orders.find((order) => order.processId === chosen));
    const pin = machtileStickyPickRead("B04");
    if (scenario.kind === "activity") {
      const base = Number(pin.seen?.[other]) || Number(pin.at);
      machtileCardPickState.activityByKey.set(other, { lastReportAt: null, actualStartAt: null, legacyUpdatedAt: null, [scenario.field]: new Date(base + 1000).toISOString() });
    }
    if (scenario.kind === "day") machtileStickyPickWrite("B04", { ...pin, at: Date.now() - 3 * 86400000 }, { keep: true });
    if (scenario.kind === "schedule") machtileScheduleState.queueOrderByProcess.set(other, 1);
    deriveMachines(); renderWorkOrders();
  }, { chosen: id(342), other: id(341), scenario });
  const stale = cardOf(page, "B04").locator("[data-card-pick-missing]");
  ok(await stale.count() === 1, `${scenario.name}：要求重選`, await cardOf(page, "B04").innerText());
  ok(await cardOf(page, "B04").locator(".machine-report-button,.machine-command-button").count() === 0, `${scenario.name}：重選前隱藏報工／開停工按鈕`);
  await stale.locator(`[data-card-pick-key="${id(341)}"]`).click();
  ok((await shownOn(page, "B04")).startsWith("XX01202604140005"), `${scenario.name}：重選後顯示所選工單`, await shownOn(page, "B04"));
  await page.evaluate(() => openReport("", { machine: "B04", reportType: "dailyStart" }));
  ok((await page.locator("#reportWorkNo").innerText()).trim() === "XX01202604140005", `${scenario.name}：重選後報工畫面鎖定所選單號`, await page.locator("#reportWorkNo").innerText());
  ok(be.writes.length === 0, `${scenario.name}：測試過程沒有後端寫入`, be.writes.join(" | "));
  ok(realErrors(errors).length === 0, `${scenario.name}：沒有 JS 錯誤`, realErrors(errors).join(" | "));
  await context.close();
}

{
  const be = makeBackend({ cards: cards.filter((row) => row.machine_name !== "B04" || row.current_process_id === id(341)) });
  const { context, page, errors } = await newPage(browser, devices["Pixel 7"], be);
  await waitLoaded(page);
  await page.evaluate(() => { config.stickyCardPickMachines = ["B04"]; deriveMachines(); renderWorkOrders(); });
  ok(await cardOf(page, "B04").locator("[data-card-pick-missing]").count() === 0, "B04 單張：不因跨日或排程欄位變動要求重選");
  ok(realErrors(errors).length === 0, "B04 單張案例沒有 JS 錯誤", realErrors(errors).join(" | "));
  await context.close();
}

// ================= 窄手機 360px：不橫向捲動、品名換行不截斷 =================
console.log("== 窄手機（360px）：清單不橫向捲動、長品名換行 ==");
{
  const be = makeBackend();
  const { context, page, errors } = await newPage(browser, { ...devices["Pixel 7"], viewport: { width: 360, height: 780 }, screen: { width: 360, height: 780 } }, be);
  await waitLoaded(page);
  await cardOf(page, "B04").locator("[data-card-orders-summary]").click();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  ok(overflow <= 1, `360px 沒有橫向捲動（${overflow}px）`);
  const fit = await cardOf(page, "B04").locator(".card-order-item").evaluateAll((els) => els.map((el) => {
    const li = el.getBoundingClientRect();
    const inside = [...el.querySelectorAll("*")].every((n) => { const r = n.getBoundingClientRect(); return r.width === 0 || (r.left >= li.left - 0.5 && r.right <= li.right + 0.5); });
    const part = el.querySelector(".card-order-part");
    const cs = getComputedStyle(part);
    return { text: part.textContent.trim(), inside, clipped: part.scrollWidth > part.clientWidth + 1 || cs.textOverflow === "ellipsis" || cs.whiteSpace === "nowrap", lines: Math.round(part.getBoundingClientRect().height / parseFloat(cs.lineHeight)) };
  }));
  ok(fit.every((r) => r.inside && !r.clipped), "每列內容都在框內、品名沒有被截斷", JSON.stringify(fit));
  const longName = fit.find((r) => r.text.startsWith("P08九孔座"));
  ok(longName && longName.lines >= 2, "長品名（P08九孔座-AR齒 (素材用AR16-R01-04-N)）換行顯示", JSON.stringify(longName));
  await cardOf(page, "B04").locator("[data-card-orders]").screenshot({ path: path.join(outDir, "08-phone360-b04-list.png") });
  ok(be.writes.length === 0, "沒有任何寫入請求", be.writes.join(" | "));
  ok(realErrors(errors).length === 0, "沒有 JS 錯誤", realErrors(errors).join(" | "));
  await context.close();
}

// ================= 平板 =================
console.log("== 平板（iPad 810×1080）==");
{
  const be = makeBackend();
  const { context, page, errors } = await newPage(browser, { ...devices["iPad (gen 7)"], defaultBrowserType: undefined }, be);
  await waitLoaded(page);
  await cardOf(page, "B06").locator("[data-card-orders-summary]").click();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  ok(overflow <= 1, `平板沒有橫向捲動（${overflow}px）`);
  const listText = await cardOf(page, "B06").locator(".card-order-list").innerText();
  ok(/^CRG-10本體\(新型\)\(大孔\)[\s\S]*目前顯示[\s\S]*XX01202609290017/.test(listText.trim()), "B06 清單第一列＝CRG-10本體（目前顯示）", listText);
  ok(await cardOf(page, "B06").locator(".card-order-item").first().locator("[data-card-order-activity]").getAttribute("title") === "最後活動 10/02 16:16（舊 MES 報工）", "B06 第一列最後活動 10/02 16:16（舊 MES）");
  const hit = await cardOf(page, "B06").locator(".card-order-pick").first().evaluate((btn) => { const r = btn.getBoundingClientRect(); const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return btn.contains(top) && r.height >= 32 && btn.textContent.trim() === "切換顯示"; });
  ok(hit, "平板：「切換顯示」按得到（沒有被蓋住、夠高）");
  await cardOf(page, "B06").scrollIntoViewIfNeeded();
  await cardOf(page, "B06").screenshot({ path: path.join(outDir, "06-tablet-b06-list.png") });
  await page.screenshot({ path: path.join(outDir, "07-tablet-monitor.png"), fullPage: false });
  ok(be.writes.length === 0, "整個過程沒有任何寫入請求", be.writes.join(" | "));
  ok(realErrors(errors).length === 0, "平板沒有 JS 錯誤", realErrors(errors).join(" | "));
  await context.close();
}

console.log("== L-113：A01 同一張工單改設到第 5 道（真資料時間）==");
{
  const WO = "XX01202609020009", P3 = id(813), P5 = id(815);
  const l113 = (extra = {}) => ({
    cards: [card(511, WO, "L113", "A01", "2026-12-31", 1073, { current_process_id: P3, current_process_name: "CNC車床加工", current_process_status: "running" }),
      card(512, WO, "L113", "A01", "2026-12-31", 1073, { current_process_id: P5, current_process_name: "CNC車床(精車)" })],
    wop: { [P3]: { process_order: 3, queue_order: 1, created_at: "2026-09-09T08:18:33Z", actual_start_at: "2026-12-11T06:48:50Z" },
      [P5]: { process_order: 5, queue_order: null, created_at: "2026-12-15T12:38:32Z", actual_start_at: null } },
    legacy: [], role: "operator", ...extra });
  // 每次重畫卡片牆都記下 A01 顯示第幾道
  const watch = (page) => page.evaluate(() => {
    window.__steps = [];
    const original = renderWorkOrders;
    renderWorkOrders = (...args) => { const out = original(...args); window.__steps.push(machtileCardOrderForMachine("A01")?.stationStep ?? null); return out; };
  });
  const stepOf = (page) => page.evaluate(() => machtileCardOrderForMachine("A01")?.stationStep);
  const be = makeBackend(l113());
  const { context, page, errors } = await newPage(browser, devices["Pixel 7"], be);
  await waitLoaded(page);
  ok(await stepOf(page) === 5, "A01 初載顯示第 5 道", String(await stepOf(page)));
  await watch(page);
  await page.evaluate(async () => { await loadFromSupabase({ deferSecondary: true }); await machtileBackgroundLoadPromise; });
  await page.evaluate(async () => { config.enableDataRefreshControls = true; await machtileLightRefreshCards({ automatic: true }); });
  const steps = await page.evaluate(() => window.__steps);
  ok(steps.length >= 2 && steps.every((n) => n === 5), "整包重讀＋自動更新，每次重畫都是第 5 道", JSON.stringify(steps));
  be.fail = true;
  await page.evaluate(async () => { await loadFromSupabase(); deriveMachines(); renderWorkOrders(); });
  ok(await stepOf(page) === 5, "活動資料全部讀取失敗 → 仍第 5 道", String(await stepOf(page)));
  be.fail = false;
  await cardOf(page, "A01").locator("[data-card-orders-summary]").click();
  const list = await cardOf(page, "A01").locator(".card-order-list").innerText();
  ok(list.includes("第 3 道") && list.includes("第 5 道"), "「這台還掛」每列寫第幾道", list);
  ok((await cardOf(page, "A01").locator(".card-order-note").innerText()).includes("同工單已改設到這一道"), "說明＝同工單已改設到這一道");
  await cardOf(page, "A01").locator(`[data-card-pick-key="${P3}"]`).click();
  ok(await stepOf(page) === 3, "手動切換到第 3 道優先");
  await cardOf(page, "A01").locator(".card-order-auto").click();
  ok(await stepOf(page) === 5, "恢復自動 → 第 5 道");
  ok(be.writes.length === 0, "沒有任何寫入", be.writes.join(" | "));
  ok(realErrors(errors).length === 0, "沒有 JS 錯誤", realErrors(errors).join(" | "));
  await context.close();

  for (const [name, options, want] of [
    ["第 5 道建立後第 3 道又有 App 報工 → 第 3 道", { appReport: { [P3]: "2026-12-15T13:00:00Z" } }, 3],
    ["第 5 道建立前的第 3 道報工不算 → 第 5 道", { appReport: { [P3]: "2026-12-15T12:00:00Z" } }, 5],
    ["後一道早就建立（情況 C）→ 開工中的前一道", { late: "2026-10-20T03:18:30Z" }, 3],
  ]) {
    const opts = l113(options);
    if (options.late) opts.wop[P5].created_at = options.late;
    const one = await newPage(browser, devices["Pixel 7"], makeBackend(opts));
    await waitLoaded(one.page);
    ok(await stepOf(one.page) === want, name, String(await stepOf(one.page)));
    await one.context.close();
  }

  console.log("-- 預排下一張單把第 5 道補成 queue=2 --");
  for (const [name, start, want] of [["第 5 道已開工", "2026-12-16T01:00:00Z", 5], ["第 5 道未開工", null, 3]]) {
    const opts = l113();
    opts.wop[P5].actual_start_at = start;
    const one = await newPage(browser, devices["Pixel 7"], makeBackend(opts));
    await waitLoaded(one.page);
    ok(await stepOf(one.page) === 5, `${name}、還沒有順序 → 第 5 道`);
    opts.wop[P5].queue_order = 2;
    opts.cards.push(card(513, "XX01202612160001", "NEXT", "A01", "2026-12-31", 10, { current_process_id: id(816) }));
    opts.wop[id(816)] = { process_order: 1, queue_order: 3, created_at: "2026-12-16T02:00:00Z", actual_start_at: null };
    await one.page.evaluate(async () => { config.enableDataRefreshControls = true; await machtileLightRefreshCards({ automatic: true }); });
    ok(await stepOf(one.page) === want, `${name}、queue=2，自動更新後 → 第 ${want} 道`, String(await stepOf(one.page)));
    await one.page.evaluate(async () => { await loadFromSupabase(); deriveMachines(); renderAll(); });
    ok(await stepOf(one.page) === want, `${name}、queue=2，整包重讀後 → 第 ${want} 道`, String(await stepOf(one.page)));
    await one.context.close();
  }

  console.log("-- 明細 → 今日開工：綁卡片目前那一道 --");
  for (const [name, manual, pid, step] of [["自動第 5 道", false, P5, 5], ["手動切到第 3 道", true, P3, 3]]) {
    const opts = l113();
    // 真的 view 一張單只給一道（進行中優先＝第 3 道）
    opts.viewCards = [opts.cards[0]];
    const back = makeBackend(opts);
    const one = await newPage(browser, devices["Pixel 7"], back);
    const p = one.page;
    await waitLoaded(p);
    if (manual) {
      await cardOf(p, "A01").locator("[data-card-orders-summary]").click();
      await cardOf(p, "A01").locator(`[data-card-pick-key="${P3}"]`).click();
    }
    // 跟正式設定一樣：開了卡片開工的機台，「今日開工」會轉成「報工」
    await p.evaluate(() => { config.stationCommandMachines = ["A01"]; });
    await p.evaluate(() => document.querySelector('#workOrderGrid [data-detail="XX01202609020009"] h2').click());
    await p.locator('#detailContent [data-open-report-type="dailyStart"]').click();
    await p.locator("#reportSheet.is-open").waitFor();
    const bound = () => p.evaluate(() => [selectedOrder?.processId, selectedOrder?.stationStep]);
    ok(JSON.stringify(await bound()) === JSON.stringify([pid, step]), `${name}：報工視窗綁第 ${step} 道`, JSON.stringify(await bound()));
    const stepText = await p.locator("#reportStep").count() ? await p.locator("#reportStep").innerText() : "";
    ok(stepText.includes(`第 ${step} 道`), `${name}：報工視窗寫第 ${step} 道`, stepText);
    await p.evaluate(() => renderAll());
    ok((await bound())[0] === pid, `${name}：視窗開著時整頁重畫，仍綁第 ${step} 道`, JSON.stringify(await bound()));
    await p.evaluate(() => { window.confirm = () => true; });
    await p.locator("#completedQty").fill("3");
    for (const input of await p.locator("#reportForm input:visible").all()) if (/^(number|text)$/.test(await input.getAttribute("type") || "text") && !(await input.inputValue())) await input.fill("0");
    const operator = p.locator("#reportForm label", { hasText: "王小明" }).locator("input");
    if (!(await operator.isChecked())) await operator.check({ force: true });
    await p.locator("#reportForm button[type=submit]").click();
    for (let i = 0; i < 50 && back.inserted.size === 0; i++) await p.waitForTimeout(100);
    const sent = [...back.inserted.values()].map((x) => [x.report_type, x.process_id]);
    ok(sent.length === 1 && sent[0][0] === "noon" && sent[0][1] === pid, `${name}：送出的報工掛在第 ${step} 道`, JSON.stringify(sent.length ? sent : (await p.locator("#reportSheet").innerText()).slice(-300)));
    await p.evaluate(() => closeReport());
    await p.evaluate(() => { closeDetail(); openReport("", { machine: "A01", reportType: "dailyStart" }); });
    ok((await bound())[0] === pid, `${name}：只帶機台開報工也是第 ${step} 道`, JSON.stringify(await bound()));
    await p.evaluate(() => { closeReport(); openReport("XX01202609020009", { machine: "A01", reportType: "dailyStart" }); });
    ok((await bound())[0] === pid, `${name}：帶機台＋單號也是第 ${step} 道`, JSON.stringify(await bound()));
    await p.evaluate(() => { closeReport(); openReport("XX01202609020009", { reportType: "dailyStart" }); });
    ok((await bound())[0] === pid, `${name}：只帶單號也是第 ${step} 道`, JSON.stringify(await bound()));
    await p.evaluate(() => { closeReport(); openReport("XX01202609020009", { machine: "A01", processId: "00000000-0000-4000-8000-000000009999", reportType: "dailyStart" }); });
    ok(!(await p.locator("#reportSheet").evaluate((e) => e.classList.contains("is-open"))), `${name}：找不到指定那一道 → 不開視窗、不改綁別道`);
    ok(realErrors(one.errors).length === 0, `${name}：沒有 JS 錯誤`, realErrors(one.errors).join(" | "));
    await one.context.close();
  }

  console.log("-- 批次頁：以卡片那一道為準，寫第幾道 --");
  {
    const opts = l113(); opts.wop[P5].actual_start_at = "2026-12-15T12:50:00Z";
    const back = makeBackend(opts);
    const one = await newPage(browser, devices["Pixel 7"], back);
    const p = one.page;
    await waitLoaded(p);
    await p.evaluate(() => { window.__confirms = []; window.confirm = (text) => { window.__confirms.push(text); return true; }; });
    const pick = (key) => p.evaluate((k) => document.querySelector(`#workOrderGrid [data-card-pick-key="${k}"]`).click(), key);
    const auto = () => p.evaluate(() => document.querySelector("#workOrderGrid .card-order-auto").click());
    const chosen = () => p.evaluate(() => machtileBatchSelectedOrder("A01")?.processId);
    await pick(P3);
    // 單台報工看過第 3 道會把道次記在批次列
    await p.evaluate(() => { machtileBatchRow("A01").processId = selectedOrder?.processId || ""; openReport("XX01202609020009", { machine: "A01", processId: machtileCardOrderForMachine("A01").processId, reportType: "noon" }); machtileBatchRow("A01").processId = selectedOrder.processId; closeReport(); });
    ok(await chosen() === P3, "手動第 3 道：批次也是第 3 道");
    await auto();
    ok(await chosen() === P5, "恢復自動：批次跟著回第 5 道", await chosen());
    await p.evaluate(() => { switchView("batchLathe"); });
    await p.waitForTimeout(600);
    const options = (await p.locator('[data-batch-order="A01"] option').allInnerTexts()).join(" | ");
    ok(options.includes("第 3 道") && options.includes("第 5 道"), "下拉寫第幾道", options);
    // 填到一半卡片換道：清掉、不送、不搬到另一道
    await p.evaluate(() => { const i = document.querySelector('[data-batch-current="A01"]'); i.value = "7"; i.dispatchEvent(new Event("input", { bubbles: true })); });
    ok(await p.evaluate(() => machtileBatchRow("A01").current) === "7", "填數字會留著");
    await pick(P3);
    const moved = await p.evaluate(async () => { await machtileSubmitBatchReport(); return { current: machtileBatchRow("A01").current, toast: document.querySelector("#toast")?.textContent || "" }; });
    ok(back.inserted.size === 0 && moved.current === "" && await chosen() === P3, "填一半卡片換道 → 清掉、不送出", JSON.stringify(moved));
    await auto();
    // 在批次頁自己選第 3 道 → 照選的送；封包、確認框都是第 3 道
    for (const [pid, step, qty] of [[P3, 3, "5"], [P5, 5, "6"]]) {
      await p.evaluate(async ([id]) => {
        await machtileLoadBatchReport("lathe");
        const s = document.querySelector('[data-batch-order="A01"]'); s.value = id; s.dispatchEvent(new Event("change", { bubbles: true }));
        machtileBatchRow("A01").operatorId = machtileBatchState.users[0].id; machtileBatchState.counterBaselineByProcess.set(id, { qty: 0, source: "report" });
      }, [pid]);
      await p.evaluate(([q]) => { const i = document.querySelector('[data-batch-current="A01"]'); i.value = q; i.dispatchEvent(new Event("input", { bubbles: true })); }, [qty]);
      const before = back.inserted.size;
      // 送出途中卡片換道（另一道），封包仍是按下當時那一道
      await p.evaluate(async ([other]) => {
        const run = machtileSubmitBatchReport();
        machtileCardPickState.overrideByMachine.set("A01", other); deriveMachines();
        await run;
        machtileCardPickState.overrideByMachine.delete("A01"); deriveMachines();
      }, [pid === P3 ? P5 : P3]);
      const sent = [...back.inserted.values()].slice(before).map((x) => x.process_id);
      const text = (await p.evaluate(() => window.__confirms.at(-1))) || "";
      ok(sent.length === 1 && sent[0] === pid, `批次選第 ${step} 道 → 送第 ${step} 道（途中卡片換道也不變）`, JSON.stringify([sent, await p.evaluate(() => [machtileBatchRow("A01").error, machtileBatchState.formError])]));
      ok(text.includes(`A01（第 ${step} 道）`), `確認框寫第 ${step} 道`, text);
    }
    const commands = await p.evaluate(async () => {
      const real = machtileBatchCommandChoice, send = machtileBatchSendStationCommand; const out = [];
      machtileBatchCommandChoice = () => ({ eligible: true, checked: true, reason: "" });
      machtileBatchSendStationCommand = async (code, type) => { out.push([type, code, machtileBatchSelectedOrder(code).stationStep]); return { view: { title: "ok" } }; };
      for (const type of ["start", "stop"]) { machtileBatchState.commandType = type; machtileBatchState.commandSelected = new Set(["A01"]); await machtileSubmitBatchStationCommands(); }
      machtileBatchCommandChoice = real; machtileBatchSendStationCommand = send;
      return { out, text: window.__confirms.slice(-2) };
    });
    ok(JSON.stringify(commands.out) === JSON.stringify([["start", "A01", 5], ["stop", "A01", 5]]), "批次開工／停工都是第 5 道", JSON.stringify(commands.out));
    ok(commands.text.every((text) => text.includes("A01（第 5 道）")), "批次開工／停工確認框寫第 5 道", commands.text.join(" | "));
    ok(realErrors(one.errors).length === 0, "批次：沒有 JS 錯誤", realErrors(one.errors).join(" | "));
    await one.context.close();
  }

  console.log("-- 報工視窗開著時整包重讀：不換道；那一道不見了就擋送出 --");
  {
    const opts = l113();
    const five = opts.cards.find((c) => c.current_process_id === P5);
    opts.viewCards = [opts.cards.find((c) => c.current_process_id === P3)];
    const back = makeBackend(opts);
    const one = await newPage(browser, devices["Pixel 7"], back);
    const p = one.page;
    await waitLoaded(p);
    const bound = () => p.evaluate(() => selectedOrder?.processId);
    const reload = () => p.evaluate(async () => { await loadFromSupabase(); deriveMachines(); renderAll(); });
    await p.evaluate((pid) => openReport("XX01202609020009", { machine: "A01", processId: pid, reportType: "noon" }), P5);
    await reload();
    ok(await bound() === P5, "整包重讀後仍綁第 5 道", String(await bound()));
    opts.cards.splice(opts.cards.indexOf(five), 1);
    await reload();
    ok(await bound() === P5, "第 5 道不見了：保留原綁定，不換成第 3 道", String(await bound()));
    ok((await p.locator("#reportStep").innerText()).includes("已不在這台"), "視窗寫白話原因");
    const tries = await p.evaluate(async () => {
      window.prompt = () => "測試"; window.confirm = () => true;
      const out = [];
      await handlePauseReport(); out.push(document.querySelector("#reportSubmitError")?.textContent || "");
      for (const type of ["abnormal", "noon", "finish"]) {
        setReportType(type); machtileClearReportSubmitError();
        document.querySelector("#reportForm").dispatchEvent(new Event("submit", { cancelable: true }));
        await new Promise((done) => setTimeout(done, 400));
        out.push(document.querySelector("#reportSubmitError")?.textContent || "");
      }
      return out;
    });
    ok(tries.length === 4 && tries.every((text) => text.includes("已不在這台")), "暫停／異常／報工／完工都擋並寫原因", JSON.stringify(tries));
    ok(back.inserted.size === 0 && back.writes.length === 0, "沒有任何寫入", back.writes.join(" | "));
    await p.evaluate(() => { closeReport(); document.querySelector("#workOrderGrid")?.scrollIntoView(); openReport("", { machine: "A01", reportType: "noon" }); });
    ok(await bound() === P3 && !(await p.locator("#reportStep").innerText()).includes("已不在"), "關掉重開 → 卡片目前那一道，可正常報工");
    ok(realErrors(one.errors).length === 0, "重讀：沒有 JS 錯誤", realErrors(one.errors).join(" | "));
    await one.context.close();
  }

  console.log("-- 同單只有一道：不標、不帶新屬性，批次照舊 --");
  {
    const opts = l113();
    opts.cards.splice(opts.cards.findIndex((c) => c.current_process_id === P5), 1);
    const back = makeBackend(opts);
    const one = await newPage(browser, devices["Pixel 7"], back);
    const p = one.page;
    await waitLoaded(p);
    ok(await cardOf(p, "A01").evaluate((e) => !e.outerHTML.includes("data-detail-process")), "卡片沒有多帶屬性");
    await p.evaluate(() => { window.__confirms = []; window.confirm = (text) => { window.__confirms.push(text); return true; }; switchView("batchLathe"); });
    await p.waitForTimeout(600);
    await p.evaluate(async () => {
      machtileBatchRow("A01").operatorId = machtileBatchState.users[0].id; machtileBatchState.counterBaselineByProcess.set(machtileBatchSelectedOrder("A01").processId, { qty: 0, source: "report" });
      const i = document.querySelector('[data-batch-current="A01"]'); i.value = "5"; i.dispatchEvent(new Event("input", { bubbles: true }));
      await machtileSubmitBatchReport();
    });
    const sent = [...back.inserted.values()].map((x) => x.process_id);
    ok(sent.length === 1 && sent[0] === P3, "批次送唯一那一道", JSON.stringify(sent));
    ok(!(await p.evaluate(() => window.__confirms.join(""))).includes("道）"), "確認框文字照舊", await p.evaluate(() => window.__confirms.join("")));
    await one.context.close();
  }

  console.log("-- 完工關站後：自己關的不提示「已不在這台」；別人關的、關站失敗、還沒結果照舊 --");
  {
    const GONE = "已不在這台";
    const open = async (machine, closeStatus = "") => {
      const opts = l113({ smart: [], closeStatus });
      if (machine === "A02") { opts.cards.splice(0, 1); opts.cards[0].machine_name = "A02"; }
      opts.wop[P5].actual_start_at = "2026-12-15T12:50:00Z";
      opts.cards.forEach((c) => { c.part_no = "L113-PART"; });
      Object.keys(opts.wop).forEach((pid) => { opts.wop[pid].simulation_id = `SIM-${opts.wop[pid].process_order}`; });
      const one = await newPage(browser, devices["Pixel 7"], makeBackend(opts));
      const p = one.page;
      await waitLoaded(p);
      await p.evaluate(() => {
        const flags = { stationCommandMachines: ["A01", "A02"], enableFinishButton: true, enableFinishClose: true, finishCloseMachines: ["A01", "A02"], enableStandardFinishFlow: true,
          standardFinishFlowMachines: ["A01", "A02"], enableStationReport: true, stationReportMachines: ["A01", "A02"], reportTotalSemanticsEnabled: true, stationReportTerminalPollMs: 100 };
        Object.assign(config, flags); Object.assign(window.MACHTILE_CONFIG, flags);
        window.confirm = () => true;
      });
      await p.evaluate(([code, pid]) => openFinishReport("XX01202609020009", { machine: code, processId: pid }), [machine, P5]);
      await p.waitForFunction(() => machtileSingleStationReportActive() && reportTotalState.status === "ready", null, { timeout: 8000 });
      await p.waitForFunction((pid) => machtileBatchState.stationReportIdentityByProcess.has(pid), P5, { timeout: 8000 });
      const reload = () => p.evaluate(async () => { await loadFromSupabase(); deriveMachines(); renderAll(); });
      const finish = async () => {
        await p.evaluate(() => {
          const q = document.querySelector("#completedQty"); q.value = "1073"; q.dispatchEvent(new Event("input", { bubbles: true }));
        });
        const code = machine;
        await p.evaluate(async (c) => {
          await machtileStationReportSubmitPreview(c);
          await machtileStationReportSubmitFinal(c);
        }, code);
      };
      const text = () => p.evaluate(() => [...document.querySelectorAll("#finishStep, #reportStep")].map((e) => e.textContent).join("|"));
      const phase = (want) => p.waitForFunction(([c, w]) => machtileStationReportState(machtileBatchRow(c)).close?.phase === w, [machine, want], { timeout: 15000 }).then(() => true, () => false);
      return { ...one, p, opts, reload, finish, text, phase };
    };
    const step5 = (machine) => JSON.stringify(["preview", "report", "close"].map((kind) => [kind, machine, "XX01202609020009", 5]));
    for (const machine of ["A01", "A02"]) {
      const t = await open(machine);
      await t.finish();
      ok(await t.phase("applied"), `${machine}：完工關站成功`, JSON.stringify([t.opts.smart, await t.p.evaluate((c) => { const f = machtileStationReportState(machtileBatchRow(c)); return [f.phase, f.error, f.close]; }, machine)]));
      await t.reload();
      const text = await t.text();
      ok(!text.includes(GONE) && text.includes("第 5 道"), `${machine}：關站成功、重讀後沒有「先不能送出」，仍寫第 5 道`, text);
      ok((await t.p.locator("#finishSheet").innerText()).includes("完工成功"), `${machine}：畫面是完工成功`);
      ok(JSON.stringify(t.opts.smart) === step5(machine), `${machine}：預覽、報工、關站都是第 5 道`, JSON.stringify(t.opts.smart));
      if (machine === "A01") await t.p.screenshot({ path: path.join(outDir, "A01-finish-applied.png") });
      ok(realErrors(t.errors).length === 0, `${machine}：沒有 JS 錯誤`, realErrors(t.errors).join(" | "));
      await t.context.close();
    }
    {
      const t = await open("A01", "pending");
      await t.finish();
      ok(await t.phase("pending"), "關站還沒結果");
      await t.reload();
      ok((await t.text()).includes(GONE), "關站還沒結果、那一道先離站 → 照舊提示", await t.text());
      t.opts.closeStatus = "";
      ok(await t.phase("applied"), "結果回來：關站成功");
      const text = await t.text();
      ok(!text.includes(GONE) && text.includes("第 5 道"), "結果回來後提示收掉，改回第 5 道", text);
      await t.context.close();
    }
    {
      const t = await open("A01", "rejected");
      await t.finish();
      ok(await t.phase("rejected"), "關站被拒");
      await t.reload();
      ok((await t.text()).includes(GONE), "關站失敗、那一道不在 → 照舊提示", await t.text());
      await t.context.close();
    }
    {
      const t = await open("A01");
      t.opts.cards.splice(t.opts.cards.findIndex((c) => c.current_process_id === P5), 1);
      await t.reload();
      ok((await t.text()).includes(GONE), "別人關掉 → 提示", await t.text());
      t.opts.smart.length = 0;
      await t.finish();
      await t.p.evaluate(() => document.querySelector("#reportForm").dispatchEvent(new Event("submit", { cancelable: true })));
      await t.p.waitForTimeout(500);
      ok(t.opts.smart.length === 0, "別人關掉 → 擋住，沒有送出任何報工或關站", JSON.stringify(t.opts.smart));
      ok((await t.p.evaluate(() => document.querySelector("#reportSubmitError")?.textContent || "")).includes(GONE), "別人關掉 → 按送出會寫原因");
      await t.context.close();
    }
  }
}

await browser.close();
server.close();

const prodHits = blocked.filter((u) => u.includes("muditjubqflrqofbkmav") || u.includes("machtile.com") || (u.includes("supabase.co") && !u.startsWith(FAKE)));
ok(prodHits.length === 0, "沒有任何請求打到正式後端／正式網域", prodHits.join(" "));
console.log(`  (blocked external requests: ${blocked.length}${blocked.length ? " e.g. " + [...new Set(blocked.map((u) => new URL(u).host))].join(",") : ""})`);
console.log(`\n${pass} passed, ${fail} failed  (screenshots: ${outDir})`);
process.exit(fail ? 1 : 0);
