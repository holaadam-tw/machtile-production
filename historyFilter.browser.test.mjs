// 紀錄查詢篩選（工單、機台、日期）的瀏覽器端到端測試，手機 390／平板直式 810／電腦 1440。
// 不碰任何真的後端：config.js 換成不存在的 *.supabase.co 子網域，請求全部在瀏覽器內攔下，
// 由假後端照 unified_event_list 的規則（from 含、to 不含、machine_id、work_order_id、event_kind、limit 上限 500）回應。
//
// 跑法：設 MACHTILE_PLAYWRIGHT_MODULE 後 node --test historyFilter.browser.test.mjs
//   截圖預設寫到 ./.e2e-out/history-filter/（不進版控），或用 MACHTILE_SCREENSHOT_DIR 指定。
import assert from "node:assert/strict";
import test from "node:test";
import { createServer } from "node:http";
import { readFile, mkdir } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const root = path.dirname(fileURLToPath(import.meta.url));
const outDir = process.env.MACHTILE_SCREENSHOT_DIR || path.join(root, ".e2e-out", "history-filter");
const pw = await import(process.env.MACHTILE_PLAYWRIGHT_MODULE ? pathToFileURL(process.env.MACHTILE_PLAYWRIGHT_MODULE).href : "playwright");
const { chromium } = pw.default || pw;
await mkdir(outDir, { recursive: true });

const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".png": "image/png" };
const server = createServer(async (req, res) => {
  let p = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
  if (p.endsWith("/")) p += "index.html";
  const file = path.join(root, p);
  if (!file.startsWith(root)) { res.writeHead(403); res.end(); return; }
  try { const body = await readFile(file); res.writeHead(200, { "Content-Type": types[path.extname(file)] || "application/octet-stream" }); res.end(body); }
  catch { res.writeHead(404); res.end("not found"); }
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${server.address().port}/`;

const FAKE = "https://e2efakeprojectzzzzzz.supabase.co";
const T = "11111111-1111-4111-8111-111111111111";
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const NOW = new Date("2026-12-15T11:30:00+08:00").getTime();   // 固定時間：2026-12-15 11:30（台灣）
const users = [{ id: id(901), name: "王小明", legacy_user_id: "1080301", auth: id(801) }, { id: id(902), name: "李大華", legacy_user_id: "1021101" }];
const machines = ["A01", "A02", "B03"].map((code, i) => ({ id: id(200 + i), machine_code: code, machine_name: code, machine_type: code[0] === "A" ? "車床" : "加工中心", location: { A01: "小瀧澤" }[code] || "", status: "idle", display_order: i, department_name: code[0] === "A" ? "車床課" : "銑床課" }));

// 工單：1、2 在卡片上；3 已結案（不在卡片）；100–139 是同一字首 ZZ 的 40 張
const orders = [
  { id: id(101), work_order_no: "XX01202612100001", part_name: "閥體" },
  { id: id(102), work_order_no: "XX01202612100002", part_name: "幫浦蓋" },
  { id: id(103), work_order_no: "XX01202610050009", part_name: "已結案軸套" },
  ...Array.from({ length: 40 }, (_, i) => ({ id: id(1100 + i), work_order_no: `ZZ0120261201${String(i).padStart(4, "0")}`, part_name: `批量件${i}` })),
];
const cards = orders.slice(0, 2).map((order, i) => ({
  ...order, tenant_id: T, customer_name: "測試客戶", drawing_no: `DWG-${i}`, quantity: 400, due_date: "2026-12-30", priority: "normal", work_order_status: "in_progress",
  current_process_id: id(301 + i), current_process_name: "車削", current_process_status: "running", machine_name: ["A01", "A02"][i], qty_completed: 0, qty_defect: 0, progress_percent: 0,
  last_report_at: null, open_risk_level: null, current_process_off_station: false,
}));
let seq = 5000;
const ev = (order, machine, at, remark, kind = "production_event") => ({
  id: id(seq++), event_kind: kind, event_type: kind === "system_audit" ? "work_order_updated" : "noon", event_at: new Date(at).toISOString(), written_at: new Date(at).toISOString(),
  operator_user_id: users[1].id, actor_user_id: users[1].id, work_order_id: order && id(order), process_id: null, machine_id: machine === null ? null : id(200 + machine),
  before_data: null, after_data: { completed_qty: 5, defect_qty: 0 }, reason: remark, source_system: "machtile", source_event_id: "", summary: "現場報工",
});
const events = [
  ev(101, 0, "2026-12-15T00:00:00+08:00", "今天第一秒"),
  ev(101, 0, "2026-12-14T23:59:59+08:00", "昨天最後一秒"),
  ev(102, 1, "2026-12-15T09:00:00+08:00", "今天A02"),
  ev(102, 0, "2026-12-14T09:00:00+08:00", "昨天A01幫浦"),
  ev(101, null, "2026-12-13T09:00:00+08:00", "改交期", "system_audit"),
  // 360 筆把舊紀錄擠出「最近 300 筆」
  ...Array.from({ length: 360 }, (_, i) => ev(1100 + (i % 40), 2, NOW - 86400000 * 2 - i * 60000, `批量${i}`)),
  ev(103, 1, "2026-10-06T10:00:00+08:00", "十月舊紀錄"),
].sort((a, b) => Date.parse(b.event_at) - Date.parse(a.event_at));

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const jwt = (role) => `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub: users[0].auth, email: "op@test.invalid", exp: Math.floor(NOW / 1000) + 36000, role: "authenticated", app_metadata: { tenant_id: T, role } })}.sig`;
const testConfig = `window.MACHTILE_CONFIG = { authMode: "strict", supabaseUrl: "${FAKE}", supabaseAnonKey: "anon-test-key-for-e2e-only", tenantId: "${T}",
  useSupabase: true, useTenantHeaderAuth: true, enableFileUpload: false, enableScheduleContracts: false, oauthEnabled: false, disableServiceWorker: true, hmcFixedStagingEnabled: false };`;

function likeToRegExp(pattern) {
  let out = "";
  for (let i = 0; i < pattern.length; i++) {
    const c = pattern[i];
    if (c === "\\") out += pattern[++i].replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    else if (c === "%" || c === "*") out += ".*";
    else if (c === "_") out += ".";
    else out += c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }
  return new RegExp(`^${out}$`, "i");
}

async function open(browser, viewport, { role = "admin", lang = "zh-Hant" } = {}) {
  const ctl = { rpc: [], paths: [], mode: "ok", delay: () => 0, extra: [] };
  const context = await browser.newContext({ viewport, serviceWorkers: "block", hasTouch: viewport.width < 1000, timezoneId: "America/New_York" }); // 裝置時區故意不是台灣
  await context.addInitScript(([token, language, now]) => {
    const RealDate = Date, skew = now - RealDate.now();
    window.Date = class extends RealDate { constructor(...a) { if (a.length) super(...a); else super(RealDate.now() + skew); } static now() { return RealDate.now() + skew; } };
    localStorage.setItem("machtile.language", language);
    sessionStorage.setItem("machtileAuthSession", JSON.stringify({ version: 1, accessToken: token, refreshToken: "", email: "op@test.invalid", authMethod: "password", mode: "session", createdAt: now, rememberUntil: 0 }));
  }, [jwt(role), lang, NOW]);
  await context.route("**/*", async (route) => {
    const req = route.request(), url = new URL(req.url()), p = url.pathname, q = url.searchParams;
    if (req.url().startsWith(base)) return p.endsWith("/config.js") ? route.fulfill({ status: 200, contentType: "text/javascript", body: testConfig }) : route.continue();
    if (!req.url().startsWith(FAKE)) return route.abort();
    const json = (status, body) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) }).catch(() => {});
    ctl.paths.push(`${req.method()} ${p}${url.search}`);
    if (p.startsWith("/auth/v1/user")) return json(200, { id: users[0].auth, email: "op@test.invalid" });
    if (p.endsWith("/v_work_order_cards")) return json(200, cards);
    if (p.endsWith("/v_machine_management_cards")) return json(200, machines);
    if (p.endsWith("/app_users")) return json(200, q.get("auth_user_id") ? [{ id: users[0].id, name: users[0].name }] : users.map(({ auth, ...u }) => u));
    if (p.endsWith("/work_orders")) {
      const like = q.get("work_order_no"), ids = q.get("id");
      if (like?.startsWith("ilike.")) { const re = likeToRegExp(like.slice(6)); return json(200, orders.filter((o) => re.test(o.work_order_no)).slice(0, Number(q.get("limit")))); }
      if (ids?.startsWith("in.(")) return json(200, orders.filter((o) => ids.includes(o.id)));
      return json(200, []);
    }
    if (p.endsWith("/rpc/machine_department_context")) return json(200, { tenant_id: T, role, is_bridge: false, all_departments: true, department_codes: ["LATHE", "MILL"] });
    if (p.endsWith("/rpc/unified_event_list")) {
      const body = JSON.parse(req.postData()).p_payload;
      ctl.rpc.push(body);
      const wait = ctl.delay(body);
      if (ctl.mode === "offline") return route.abort("internetdisconnected");
      if (wait) await new Promise((r) => setTimeout(r, wait));
      if (ctl.mode === "fail") return json(500, { message: "simulated outage" });
      const manager = ["admin", "owner", "manager"].includes(role);   // 權限在伺服器端決定
      const items = [...ctl.extra, ...events].filter((e) => (manager || e.event_kind === "production_event")
        && (!body.from || Date.parse(e.event_at) >= Date.parse(body.from)) && (!body.to || Date.parse(e.event_at) < Date.parse(body.to))
        && (!body.machine_id || e.machine_id === body.machine_id) && (!body.work_order_id || e.work_order_id === body.work_order_id)
        && (!body.event_kind || e.event_kind === body.event_kind)).slice(0, Math.min(body.limit ?? 100, 500));
      return json(200, { items, count: items.length });
    }
    if (p.startsWith("/rest/v1/rpc/")) return json(200, null);
    return json(200, []);
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => { if (!String(e).includes("CATALOG_ENDPOINT_INVALID")) errors.push(String(e)); });
  await page.goto(`${base}?view=history`, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => document.getElementById("historyView")?.classList.contains("is-active") && document.querySelectorAll("#historyTimeline .history-row").length > 0, null, { timeout: 25000 });
  await page.waitForTimeout(1200);   // 等背景載入造成的重畫跑完
  ctl.settle = async () => { await page.waitForTimeout(500); await page.waitForFunction(() => !document.querySelector('[data-history-state="loading"]'), null, { timeout: 10000 }); };
  ctl.rows = () => page.locator("#historyTimeline .history-row").count();
  ctl.text = () => page.locator("#historyTimeline").innerText();
  ctl.count = () => page.locator("#historyResultCount").innerText();
  ctl.shot = (name) => page.screenshot({ path: path.join(outDir, `${name}.png`), fullPage: false });
  return { page, ctl, context, errors };
}

const browser = await chromium.launch();
test.after(async () => { await browser.close(); server.close(); });

test("work order, machine and date are queried on the server and can be combined", async () => {
  const { page, ctl, context, errors } = await open(browser, { width: 1440, height: 900 });
  assert.equal(await ctl.rows(), 300);
  assert.equal(await ctl.count(), "超過 300 筆");
  assert.match(await page.locator("#historyNotice").innerText(), /只顯示前 300 筆/);
  assert.doesNotMatch(await ctl.text(), /十月舊紀錄/, "the old record is outside the latest 300");

  // 已結案、在 300 筆之外的舊紀錄，用部分工單號（小寫）找得到，而且顯示得出工單號與品名
  await page.locator("#historyFilterOrder").fill("xx0120261005");
  await ctl.settle();
  assert.equal(await ctl.count(), "符合 1 筆");
  assert.match(await ctl.text(), /十月舊紀錄/);
  assert.match(await ctl.text(), /XX01202610050009 · 已結案軸套/);
  assert.equal(ctl.rpc.at(-1).work_order_id, id(103));

  // 今天／昨天以台灣時間切日（瀏覽器時區是紐約）
  await page.locator("[data-history-clear]").click();
  await page.locator('[data-history-preset="today"]').click();
  await ctl.settle();
  assert.equal(await page.locator("#historyFilterFrom").inputValue(), "2026-12-15");
  assert.match(await ctl.text(), /今天第一秒/);
  assert.doesNotMatch(await ctl.text(), /昨天最後一秒/);
  assert.equal(await ctl.count(), "符合 2 筆");
  await page.locator('[data-history-preset="yesterday"]').click();
  await ctl.settle();
  assert.match(await ctl.text(), /昨天最後一秒/);
  assert.doesNotMatch(await ctl.text(), /今天第一秒/);

  // 三個條件一起
  await page.locator("#historyFilterMachine").selectOption({ label: "A01 小瀧澤" });
  await page.locator("#historyFilterOrder").fill("2612100002");
  await ctl.settle();
  assert.deepEqual(ctl.rpc.at(-1), { from: "2026-12-14T00:00:00+08:00", to: "2026-12-15T00:00:00+08:00", machine_id: id(200), work_order_id: id(102), limit: 301 });
  assert.equal(await ctl.count(), "符合 1 筆");
  assert.match(await ctl.text(), /昨天A01幫浦/);
  await ctl.shot("desktop-1440-combined");

  // 清除＝回到全部
  await page.locator("[data-history-clear]").click();
  await ctl.settle();
  assert.equal(await page.locator("#historyFilterOrder").inputValue(), "");
  assert.equal(await page.locator("#historyFilterMachine").inputValue(), "");
  assert.equal(await page.locator("#historyFilterTo").inputValue(), "");
  assert.equal(await ctl.rows(), 300);
  assert.deepEqual(ctl.rpc.at(-1), { limit: 301 });

  // 只讀：紀錄頁沒有送出唯讀 RPC 以外的寫入
  assert.ok(ctl.paths.every((line) => /^(GET|HEAD|OPTIONS) /.test(line) || line.startsWith("POST /rest/v1/rpc/")), ctl.paths.filter((l) => !l.startsWith("GET")).join("\n"));
  assert.deepEqual(errors, []);
  await context.close();
});

test("many matching work orders, no match, reversed range and injection text", async () => {
  const { page, ctl, context, errors } = await open(browser, { width: 810, height: 1080 });
  const before = ctl.rpc.length;
  await page.locator("#historyFilterOrder").fill("ZZ01");
  await ctl.settle();
  assert.equal(ctl.rpc.length, before + 1, "40 orders are one scan, not 40 queries");
  assert.equal(await ctl.rows(), 300);
  await ctl.shot("tablet-810-capped");

  for (const text of ["%", "*", "_", "&select=*", "');drop table--"]) {
    await page.locator("#historyFilterOrder").fill(text);
    await ctl.settle();
    assert.match(await ctl.text(), text === "*" ? /沒有紀錄/ : /找不到符合的工單/, text);   // * 會先當任一字查再逐字比對
    const query = new URL(`http://x${ctl.paths.filter((line) => line.includes("ilike")).at(-1).slice(4)}`).searchParams;
    assert.deepEqual([...query.keys()], ["select", "work_order_no", "order", "limit"]);
  }
  await page.locator("[data-history-clear]").click();
  await ctl.settle();
  const calls = ctl.rpc.length;
  await page.locator("#historyFilterTo").fill("2026-12-01");
  await ctl.settle();
  await page.locator("#historyFilterFrom").fill("2026-12-10");
  await ctl.settle();
  assert.match(await ctl.text(), /起日不能晚於迄日/);
  assert.equal(ctl.rpc.length, calls + 1, "the reversed range is not sent");
  assert.deepEqual(errors, []);
  await context.close();
});

test("a full 500-row scan is announced, alone or together with the 300-row limit", async () => {
  const { page, ctl, context, errors } = await open(browser, { width: 810, height: 1080 });
  const notice = page.locator("#historyNotice");
  const filler = (length) => Array.from({ length }, () => ev(101, 0, NOW - 1000, "灌水"));

  // 掃描滿 500 筆，但符合的不到 300 筆：只有掃描提示
  ctl.extra = filler(480);
  await page.locator("#historyFilterOrder").fill("ZZ01");
  await ctl.settle();
  assert.equal(ctl.rpc.at(-1).limit, 500);
  assert.match(await notice.innerText(), /只比對了最新 500 筆/);
  assert.doesNotMatch(await notice.innerText(), /只顯示前 300 筆/);

  // 掃描滿 500 筆，符合的也超過 300 筆：兩個提示都要在
  ctl.extra = filler(140);
  await page.locator("#historyFilterOrder").fill("ZZ012");
  await ctl.settle();
  assert.equal(await ctl.rows(), 300);
  assert.match(await notice.innerText(), /只顯示前 300 筆/);
  assert.match(await notice.innerText(), /只比對了最新 500 筆/);
  await ctl.shot("tablet-810-both-limits");
  assert.deepEqual(errors, []);
  await context.close();
});

test("a slow old answer never replaces a newer one; background redraw keeps typing intact", async () => {
  const { page, ctl, context, errors } = await open(browser, { width: 1440, height: 900 });
  ctl.delay = (body) => (body.machine_id === id(201) ? 1500 : 0);
  await page.locator("#historyFilterMachine").selectOption({ label: "A02" });
  await page.waitForTimeout(100);
  assert.match(await ctl.text(), /紀錄讀取中/, "old rows are gone while the new condition loads");
  await page.locator("#historyFilterMachine").selectOption({ label: "A01 小瀧澤" });
  await ctl.settle();
  const shown = await ctl.text();
  assert.match(shown, /今天第一秒/);
  await page.waitForTimeout(1800);
  assert.equal(await ctl.text(), shown);

  await page.locator("#historyFilterOrder").click();
  await page.keyboard.type("XX0120");
  await page.evaluate(() => renderAll());
  await page.keyboard.type("261210");
  assert.equal(await page.locator("#historyFilterOrder").inputValue(), "XX0120261210");
  await ctl.settle();
  assert.equal(await ctl.count(), "符合 3 筆");
  assert.deepEqual(errors, []);
  await context.close();
});

test("failure, offline and retry are explained and never look like 'no records'", async () => {
  const { page, ctl, context, errors } = await open(browser, { width: 390, height: 844 });
  ctl.mode = "fail";
  await page.locator('[data-history-preset="today"]').click();
  await ctl.settle();
  assert.match(await ctl.text(), /紀錄讀取失敗/);
  assert.equal(await ctl.count(), "");
  ctl.mode = "offline";
  await page.locator("[data-history-retry]").click();
  await ctl.settle();
  assert.match(await ctl.text(), /網路斷線/);
  await page.locator("#historyTimeline").scrollIntoViewIfNeeded();
  await ctl.shot("phone-390-offline");
  ctl.mode = "ok";
  await page.locator("[data-history-retry]").click();
  await ctl.settle();
  assert.equal(await ctl.count(), "符合 2 筆");
  await page.locator("#historyFilterFrom").fill("2026-11-01");
  await page.locator("#historyFilterTo").fill("2026-11-01");
  await ctl.settle();
  assert.match(await ctl.text(), /目前篩選條件沒有紀錄/);
  assert.deepEqual(errors, []);
  await context.close();
});

test("an operator still cannot see system operations", async () => {
  const { page, ctl, context } = await open(browser, { width: 390, height: 844 }, { role: "operator" });
  await page.locator("#historyFilterOrder").fill("XX01202612100001");
  await ctl.settle();
  assert.equal(await ctl.count(), "符合 2 筆");
  assert.doesNotMatch(await ctl.text(), /改交期/);
  await page.locator('[data-history-tab="系統操作"]').click();
  await ctl.settle();
  assert.equal(await ctl.rows(), 0);
  assert.equal(ctl.rpc.at(-1).event_kind, "system_audit");
  await context.close();
});

// 每筆報工要看得到良品／不良；0 和「沒有資料」要分得清楚；內部編號只在匯出檔
test("quantities are on the row, zero differs from missing, and internal ids are only in the export", async () => {
  const uuid = "e84c0631-ec16-49b6-8ff7-db7014e68f81";
  const report = (order, machine, at, after_data, rest = {}) => ({ ...ev(order, machine, at, ""), after_data, ...rest });
  const extra = [
    report(101, 0, "2026-12-15T11:20:00+08:00", { completed_qty: 4, defect_qty: 0 }, { source_event_id: uuid }),
    report(102, 1, "2026-12-15T11:10:00+08:00", { completed_qty: 0, defect_qty: 3 }, { event_type: "finish" }),
    report(102, 1, "2026-12-15T11:05:00+08:00", { completed_qty: 1234, defect_qty: null }),
    report(101, 0, "2026-12-15T11:00:00+08:00", null),
    report(101, 0, "2026-12-15T10:00:00+08:00", { completed_qty: 0, defect_qty: 0 }, { event_type: "dailyStart" }),
  ];
  for (const [name, viewport] of [["tablet-810", { width: 810, height: 1080 }], ["phone-390", { width: 390, height: 844 }]]) {
    for (const lang of ["zh-Hant", "vi"]) {
      const { page, ctl, context, errors } = await open(browser, viewport, { lang });
      ctl.extra = extra;
      await page.locator('[data-history-preset="today"]').click();
      await ctl.settle();
      assert.equal(await ctl.rows(), 7);
      await page.locator("#historyTimeline").evaluate((el) => scrollTo(0, el.getBoundingClientRect().top + scrollY - 90));
      await ctl.shot(`qty-${name}-${lang}`);

      const row = (index) => page.locator("#historyTimeline .history-row").nth(index);
      const qty = async (index) => (await row(index).locator(".history-qty > span").allInnerTexts()).map((text) => text.replace(/\s+/g, " ").trim());
      const [good, bad, none] = lang === "vi" ? ["Hàng tốt", "Hàng lỗi", "Không được cung cấp"] : ["良品", "不良", "未提供"];
      assert.deepEqual(await qty(0), [`${good} 4`, `${bad} 0`]);
      assert.deepEqual(await qty(1), [`${good} 0`, `${bad} 3`]);
      assert.deepEqual(await qty(2), [`${good} 1,234`, `${bad} ${none}`]);
      assert.deepEqual(await qty(3), [`${good} ${none}`, `${bad} ${none}`]);
      assert.deepEqual(await qty(4), [], "a start record has no quantity");
      assert.equal(await row(2).locator(".history-qty .is-missing").count(), 1);
      assert.equal(await row(0).locator(".history-qty .is-missing").count(), 0);
      assert.ok(await row(0).locator(".history-qty b").first().evaluate((el) => parseFloat(getComputedStyle(el).fontSize)) >= 20);

      const shown = await ctl.text();
      assert.doesNotMatch(shown, /[0-9a-f]{8}-[0-9a-f]{4}-/i, "no uuid in the list");
      assert.doesNotMatch(shown, /中午盤點/);
      const kinds = await page.locator("#historyTimeline .history-kind").allInnerTexts();
      assert.match(kinds[0], lang === "vi" ? /Báo công/ : /報工/);
      if (lang === "vi") assert.doesNotMatch(kinds.join(), /[一-鿿]/);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false);
      const spill = await page.locator("#historyTimeline .history-row").evaluateAll((rows) => rows.filter((el) => el.scrollWidth > el.clientWidth + 1).length);
      assert.equal(spill, 0);

      const [download] = await Promise.all([page.waitForEvent("download"), page.locator("[data-history-export]").click()]);
      const csv = (await readFile(await download.path(), "utf8")).replace(/^\uFEFF/, "").split("\r\n").map((line) => line.split(","));
      const at = (label) => { const index = csv[0].indexOf(label); assert.ok(index >= 0, `${label} in ${csv[0]}`); return index; };
      assert.equal(csv[0].length, 16);
      assert.ok(csv.slice(1).every((line) => line.length === 16 || line.join().includes('"')));
      assert.equal(csv[1][at(good)], "4");
      assert.equal(csv[1][at(bad)], "0");
      assert.equal(csv[2][at(good)], "0");
      assert.equal(csv[3][at(good)], "1234");
      assert.equal(csv[3][at(bad)], none);
      assert.equal(csv[5][at(good)], "");
      assert.equal(csv[1][15], uuid);
      if (lang === "vi") assert.doesNotMatch(csv[0].join(), /[一-鿿]/);
      assert.deepEqual(errors, []);
      await context.close();
    }
  }
});

test("layout: phone, tablet and desktop in both languages have no overflow and no covered control", async () => {
  for (const [name, viewport] of [["phone-390", { width: 390, height: 844 }], ["tablet-810", { width: 810, height: 1080 }], ["desktop-1440", { width: 1440, height: 900 }]]) {
    for (const lang of ["zh-Hant", "vi"]) {
      const { page, ctl, context, errors } = await open(browser, viewport, { lang });
      await page.locator('[data-history-preset="last7"]').click();
      await ctl.settle();
      await page.evaluate(() => scrollTo(0, 0));
      const problems = await page.evaluate(() => {
        const out = [];
        if (document.documentElement.scrollWidth > innerWidth + 1) out.push(`page overflow ${document.documentElement.scrollWidth}`);
        for (const el of document.querySelectorAll("#historyView [data-history-export], .history-tools input, .history-tools select, .history-tools button")) {
          el.scrollIntoView({ block: "center" });
          const box = el.getBoundingClientRect();
          const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
          if (!hit || !(el === hit || el.contains(hit))) out.push(`covered: ${el.id || el.textContent}`);
          if (el.scrollWidth > el.clientWidth + 1 && el.tagName === "BUTTON") out.push(`clipped: ${el.textContent}`);
        }
        scrollTo(0, 0);
        return out;
      });
      assert.deepEqual(problems, [], `${name} ${lang}`);
      if (lang === "vi") assert.doesNotMatch((await page.locator(".history-tools").innerText()).replace(/小瀧澤/g, ""), /[一-鿿]/);
      await ctl.shot(`${name}-${lang}`);
      assert.deepEqual(errors, []);
      await context.close();
    }
  }
});
