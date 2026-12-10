// 上方「重新整理＋最後更新時間＋自動更新」＋新版本提示搬上方（config.enableDataRefreshControls）瀏覽器測試。
// 做法照 appUpdate.browser.test.mjs／machineDepartments.browser.test.mjs：真的 index.html＋app.js，假 Supabase，
// 全部後端請求攔截。跑法：node dataRefresh.browser.test.mjs（playwright 不在預設位置時設 MACHTILE_PLAYWRIGHT_MODULE）。
// 2026-12-04 第二輪追加：C 輕量更新（請求清單／不 renderAll／保留選取篩選捲動／失敗靜默／busy 丟棄）、
// B stationReportTerminalPollMs 接線。


import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const moduleUrl = process.env.MACHTILE_PLAYWRIGHT_MODULE
  ? pathToFileURL(process.env.MACHTILE_PLAYWRIGHT_MODULE).href : "playwright";
const imported = await import(moduleUrl);
const { chromium } = imported.default || imported;

const root = process.env.ROOT || path.dirname(fileURLToPath(import.meta.url));
const currentVersion = JSON.parse(await readFile(path.join(root,"version.json"), "utf8")).version;
const newerVersion = currentVersion.replace(/-r(\d+)$/i, (_, revision) => `-r${Number(revision) + 1}`);

// 靜態檔伺服器：version.json 可從測試裡改（/__version/<v>），其餘照磁片內容。
async function startFileServer() {
  let deployedVersion = currentVersion;
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, "http://localhost");
    if (url.pathname.startsWith("/__version/")) {
      deployedVersion = decodeURIComponent(url.pathname.slice("/__version/".length));
      res.writeHead(204).end();
      return;
    }
    if (url.pathname === "/version.json") {
      res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" });
      res.end(JSON.stringify({ version: deployedVersion }));
      return;
    }
    const relative = decodeURIComponent(url.pathname === "/" ? "/index.html" : url.pathname);
    const file = path.resolve(root, `.${relative}`);
    if (!file.startsWith(`${root}${path.sep}`)) { res.writeHead(403).end(); return; }
    try {
      const body = await readFile(file);
      const ext = path.extname(file);
      res.writeHead(200, { "content-type": ext === ".js" ? "text/javascript" : ext === ".css" ? "text/css" : ext === ".json" ? "application/json" : "text/html; charset=utf-8" });
      res.end(body);
    } catch { res.writeHead(404).end(); }
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return { server, origin: `http://127.0.0.1:${server.address().port}` };
}

const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const tenantId = id(1);
const encode = (x) => Buffer.from(JSON.stringify(x)).toString("base64url");
const metadataFor = (role) => ({ tenant_id: tenantId, role, ...(role === "admin" ? { platform_role: "super_admin" } : {}) });
const tokenFor = (role) => `${encode({ alg: "HS256" })}.${encode({ sub: id(10), email: `${role}@test.invalid`, exp: Math.floor(Date.now() / 1000) + 3600, role: "authenticated", app_metadata: metadataFor(role) })}.synthetic`;
const machines = [
  { machine_id: id(20), machine_code: "A01", machine_name: "A01", machine_type: "車床", department_name: "車床課", status: "idle", display_order: 1 },
  { machine_id: id(23), machine_code: "B03", machine_name: "B03", machine_type: "加工中心", department_name: "銑床課", status: "idle", display_order: 2 },
];
const defaultCards = () => ([
  { work_order_id: id(40), work_order_no: "TEST-LATHE", part_name: "LATHE PART", quantity: 10, due_date: "2026-12-01", status: "not_started",
    current_process_id: id(41), current_process_order: 1, current_process_name: "LATHE PROCESS", machine_code: "A01", machine_name: "A01", process_status: "pending", qty_completed: 0 },
  { work_order_id: id(42), work_order_no: "TEST-MILL", part_name: "MILL PART", quantity: 10, due_date: "2026-12-01", status: "not_started",
    current_process_id: id(43), current_process_order: 1, current_process_name: "MILL PROCESS", machine_code: "B03", machine_name: "B03", process_status: "pending", qty_completed: 0 },
]);

// fixture：每個測試自己的卡片資料（可改 part_name 證明重畫）＋可控開關：
//   cardsFailOnce＝下一次 v_work_order_cards 回 500；cardsDelayMs＝v_work_order_cards 刻意延遲；
//   第三輪（HIGH-1 夾具）：poolStatusRows＝dispatch_pool_items?source_key=in.(…) 的回列（接單待工廠確認＝claimed）；
//   heldClaimsRows＝rpc/machtile_held_pool_claims 的回列（order.heldPoolKey）；machineTimeRows＝工作紀錄的
//   cycle_time_seconds（order.pureCycleSec／machineTimeSource／baselineCycleSec）；workOrderParts＝work_orders 的
//   圖號／品號（order.drawingNo／partNo）。null＝走通用空回應（跟第三輪之前一樣）。
const makeFixture = () => ({ cards: defaultCards(), cardsFailOnce: 0, cardsDelayMs: 0, poolStatusFail: false, heldClaimsFail: false, deptContextFail: false,
  poolStatusRows: null, heldClaimsRows: null, machineTimeRows: null, workOrderParts: null });

// 假 Supabase：只在 config.js 換成測試旗標，其他後端回應照 machineDepartments.browser.test.mjs 的最小組合。
async function openApp(browser, fileOrigin, configOverride, fixture = makeFixture(), role = "operator") {
  const metadata = metadataFor(role), token = tokenFor(role);
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: "block" });
  await context.addInitScript(([value, role]) => sessionStorage.setItem("machtileAuthSession", JSON.stringify({ version: 1, accessToken: value, refreshToken: "", email: `${role}@test.invalid`, authMethod: "password", mode: "session", createdAt: Date.now(), rememberUntil: 0 })), [token, role]);
  const counters = { cardHits: 0, fakeRequests: [] };
  const fake = "https://data-refresh-fixture.test";
  await context.route("**/*", async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const json = (x) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(x) });
    if (url.origin === fake) {
      counters.fakeRequests.push(`${req.method()} ${url.pathname}`);
      const p = url.pathname;
      if (p === "/auth/v1/user") return json({ id: id(10), email: `${role}@test.invalid`, app_metadata: metadata });
      if (p === "/rest/v1/rpc/machine_department_context") {
        if (fixture.deptContextFail) return route.fulfill({ status: 500, contentType: "application/json", body: '{"message":"fixture department context failure"}' });
      }
      if (p === "/rest/v1/rpc/machine_department_context") return json({ tenant_id: tenantId, role, is_bridge: false, all_departments: role === "admin", department_codes: ["LATHE", "MILL"] });
      if (p === "/rest/v1/app_users") return json([{ id: id(11), name: "TEST ADMIN", account: `${role}@test.invalid`, role, is_active: true }]);
      if (p === "/rest/v1/v_work_order_cards") {
        counters.cardHits += 1;
        if (fixture.cardsDelayMs > 0) await new Promise((resolve) => setTimeout(resolve, fixture.cardsDelayMs));
        if (fixture.cardsFailOnce > 0) { fixture.cardsFailOnce -= 1; return route.fulfill({ status: 500, contentType: "application/json", body: '{"message":"fixture failure"}' }); }
        return json(fixture.cards);
      }
      if (p === "/rest/v1/work_order_processes" && (url.searchParams.get("select") || "").includes("work_orders!inner")) {
        return json(fixture.cards.map((c) => ({ id: c.current_process_id, tenant_id: tenantId, process_order: 1, process_name: c.current_process_name, status: "pending", process_type: "cnc", qty_completed: 0,
          work_orders: { id: c.work_order_id, work_order_no: c.work_order_no, quantity: c.quantity, part_name: c.part_name, status: "not_started", due_date: c.due_date,
            ...(c.legacy_mes_source ? { legacy_mes_source: c.legacy_mes_source } : {}), ...(c.external_ref ? { external_ref: c.external_ref } : {}) },
          machines: machines.find((m) => m.machine_code === c.machine_code) })));
      }
      if (p === "/rest/v1/v_machine_management_cards") return json(machines);
      if (p === "/rest/v1/machine_departments") return json([{ id: id(30), name: "車床課", department_code: "LATHE" }, { id: id(31), name: "銑床課", department_code: "MILL" }]);
      if (p === "/rest/v1/cnc_programs") return json([]); // 主要讀取（第一張卡片前就 await），不能被次要閘門吊住
      // HIGH-1 夾具：card-details 次要工作讀的池列狀態／接單鍵／機台時間／圖號品號（null＝通用空回應，行為同第三輪之前）。
      if (p === "/rest/v1/dispatch_pool_items" && url.searchParams.get("source_key")) {
        if (fixture.poolStatusFail) return route.fulfill({ status: 500, contentType: "application/json", body: '{"message":"fixture pool status failure"}' });
        return json(fixture.poolStatusRows || []);
      }
      if (p === "/rest/v1/rpc/machtile_held_pool_claims") {
        if (fixture.heldClaimsFail) return route.fulfill({ status: 500, contentType: "application/json", body: '{"message":"fixture held-key failure"}' });
        return json(fixture.heldClaimsRows || []);
      }
      if (p === "/rest/v1/production_reports" && url.searchParams.get("select") === "process_id,cycle_time_seconds,created_at") return json(fixture.machineTimeRows || []);
      if (p === "/rest/v1/work_orders" && (url.searchParams.get("select") || "").startsWith("id,drawing_no,part_no,part_name")) return json(fixture.workOrderParts || []);
      if (p === "/rest/v1/rpc/batch_report_progress") return json([]);
      if (p.startsWith("/rest/v1/rpc/")) return json(null);
      if (req.method() === "GET") return json([]);
      throw new Error(`Unexpected fake write ${req.method()} ${p}`);
    }
    if (url.origin === fileOrigin && req.method() === "GET" && url.pathname === "/config.js") {
      return route.fulfill({ contentType: "text/javascript", body: `window.MACHTILE_CONFIG=${JSON.stringify({
        authMode: "strict", supabaseUrl: fake, supabaseAnonKey: "synthetic-public-key", tenantId: tenantId,
        useSupabase: true, useTenantHeaderAuth: false, oauthEnabled: false, disableServiceWorker: true,
        enableScheduleContracts: false, enableCalibrationGovernance: false, enableManufacturingQuoteTracking: false,
        useHmcWorklistSupabase: false, hmcFixedStagingEnabled: false, enableJevTriage: false, ...configOverride })};` });
    }
    return route.continue();
  });
  const page = await context.newPage(); page.on("console", (m) => process.env.DBG && console.log("console:", m.text().slice(0,200))); page.on("pageerror", (e) => process.env.DBG && console.log("pageerror:", String(e).slice(0,300)));
  await page.goto(`${fileOrigin}/`, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => document.getElementById("dataSourceLabel")?.textContent.includes("Supabase"));
  return { context, page, counters, fixture };
}
const { server, origin } = await startFileServer();
const browser = await chromium.launch({ headless: true });
let passed = 0; const failures = [];
const check = (cond, msg) => { if (cond) passed += 1; else failures.push(msg); };
const outDir = process.env.TOPBAR_SHOTS;

for (const flag of [true, false]) {
  for (const role of ["operator", "admin"]) {
    for (const lang of ["zh-Hant", "vi"]) for (const withUpdate of flag ? [false, true] : [false]) {
      const { context, page } = await openApp(browser, origin, flag ? { enableDataRefreshControls: true, autoDataRefreshMs: 0 } : {}, makeFixture(), role);
      await page.evaluate((l) => localStorage.setItem("machtile.language", l), lang);
      await page.reload({ waitUntil: "domcontentloaded" });
      await page.waitForFunction(() => document.getElementById("dataSourceLabel")?.textContent.includes("Supabase"));
      await page.waitForTimeout(2500);
      if (withUpdate) {   // 新版本提示（旗標開才會搬進上方列）出現時，列不可再把東西擠出視窗
        await page.request.get(`${origin}/__version/${encodeURIComponent(newerVersion)}`);
        await page.evaluate(() => window.MachTileAppUpdate.check());
        await page.locator("#appUpdateCard").waitFor({ state: "visible" });
      }
      for (const width of [390, 414, 430, 720, 768, 820, 1101, 1150, 1280]) {

        await page.setViewportSize({ width, height: 800 });
        await page.waitForTimeout(300);
        // 旗標關＝刻意不改（手機版舊排版本來就擠，不在本 PR 範圍）；手機寬度只驗旗標開
        if (!flag && width <= 720) continue;
        const tag = `flag=${flag} role=${role} ${lang} ${width}${withUpdate ? " +update" : ""}`;
        const r = await page.evaluate(({ flag, role, withUpdate }) => {
          const vw = innerWidth;
          const probe = (sel, mustShow) => {
            const el = document.querySelector(sel);
            if (!el) return { sel, missing: true, mustShow };
            const cs = getComputedStyle(el);
            const rect = el.getBoundingClientRect();
            const shown = cs.display !== "none" && cs.visibility !== "hidden" && rect.width > 0 && rect.height > 0;
            let hit = false;
            if (shown) {
              const target = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
              hit = !!target && (el === target || el.contains(target) || target.contains(el));
            }
            return { sel, shown, mustShow, left: rect.left, right: rect.right, w: rect.width, h: rect.height, hit, vw };
          };
          return {
            scrollW: document.documentElement.scrollWidth, vw,
            items: [probe("#machtileLanguageSelect", true), ...(withUpdate ? [probe("#appUpdateButton", true)] : []), probe("#adminDrawerBtn", role === "admin"),
              ...(flag ? [probe("#machtileDataRefreshBtn", true), probe("#machtileDataRefreshedAt", true)] : [])],
          };
        }, { flag, role, withUpdate });
        // 登入徽章（手機右上圓鈕）不可蓋住上方列的任何按鈕
        const ov = await page.evaluate(() => {
          const t = document.querySelector(".machtile-session-badge .machtile-session-toggle");
          if (!t || getComputedStyle(t).display === "none") return [];
          const a = t.getBoundingClientRect(), hits = [];
          for (const el of document.querySelectorAll(".topbar-actions button, .topbar-actions select, .topbar-actions .topbar-refreshed-at")) {
            const cs = getComputedStyle(el); const b = el.getBoundingClientRect();
            if (cs.display === "none" || b.width === 0) continue;
            if (a.left < b.right - 1 && a.right > b.left + 1 && a.top < b.bottom - 1 && a.bottom > b.top + 1) hits.push(el.id || el.className || el.tagName);
          }
          return hits;
        });
        check(ov.length === 0, `${tag}: session badge overlaps ${ov.join(",")}`);
        check(r.scrollW <= r.vw + 1, `${tag}: horizontal scroll ${r.scrollW}>${r.vw}`);
        for (const it of r.items) {
          if (it.missing || !it.shown) { check(!it.mustShow, `${tag}: ${it.sel} ${it.missing ? "missing" : "not displayed"}`); continue; }
          check(it.left >= -0.5 && it.right <= it.vw + 0.5, `${tag}: ${it.sel} outside viewport [${Math.round(it.left)}-${Math.round(it.right)}]`);
          check(it.hit, `${tag}: ${it.sel} not clickable (elementFromPoint)`);
          if (flag && width <= 1100 && it.sel !== "#machtileDataRefreshedAt") check(it.h >= 39.5, `${tag}: ${it.sel} touch height ${Math.round(it.h)} < 40`);
          if (flag && width <= 1100 && it.sel === "#adminDrawerBtn") check(it.w >= 39.5, `${tag}: ${it.sel} touch width ${Math.round(it.w)} < 40`);
        }
        if (outDir && role === "admin") await page.screenshot({ path: path.join(outDir, `test-flag${flag ? 1 : 0}-${lang}-${width}.png`), clip: { x: 0, y: 0, width, height: 160 } });
      }
      await context.close();
    }
  }
}
await browser.close(); server.close();
if (failures.length) { console.error(`FAIL ${failures.length} / ${passed + failures.length}`); for (const f of failures) console.error(" - " + f); process.exit(1); }
console.log(`topbarFit: ${passed} assertions passed`);
