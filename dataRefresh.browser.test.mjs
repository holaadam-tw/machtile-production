// 上方「重新整理＋最後更新時間＋自動更新」＋新版本提示搬上方（config.enableDataRefreshControls）瀏覽器測試。
// 做法照 appUpdate.browser.test.mjs／machineDepartments.browser.test.mjs：真的 index.html＋app.js，假 Supabase，
// 全部後端請求攔截。跑法：node dataRefresh.browser.test.mjs（playwright 不在預設位置時設 MACHTILE_PLAYWRIGHT_MODULE）。
// 2026-12-04 第二輪追加：C 輕量更新（請求清單／不 renderAll／保留選取篩選捲動／失敗靜默／busy 丟棄）、
// B stationReportTerminalPollMs 接線。
import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const root = path.dirname(fileURLToPath(import.meta.url));
const moduleUrl = process.env.MACHTILE_PLAYWRIGHT_MODULE
  ? pathToFileURL(process.env.MACHTILE_PLAYWRIGHT_MODULE).href : "playwright";
const imported = await import(moduleUrl);
const { chromium } = imported.default || imported;

const currentVersion = JSON.parse(await readFile(new URL("./version.json", import.meta.url), "utf8")).version;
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
const metadata = { tenant_id: tenantId, role: "admin" };
const token = `${encode({ alg: "HS256" })}.${encode({ sub: id(10), email: "admin@test.invalid", exp: Math.floor(Date.now() / 1000) + 3600, role: "authenticated", app_metadata: metadata })}.synthetic`;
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
async function openApp(browser, fileOrigin, configOverride, fixture = makeFixture()) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: "block" });
  await context.addInitScript((value) => sessionStorage.setItem("machtileAuthSession", JSON.stringify({ version: 1, accessToken: value, refreshToken: "", email: "admin@test.invalid", authMethod: "password", mode: "session", createdAt: Date.now(), rememberUntil: 0 })), token);
  const counters = { cardHits: 0, fakeRequests: [] };
  const fake = "https://data-refresh-fixture.test";
  await context.route("**/*", async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const json = (x) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(x) });
    if (url.origin === fake) {
      counters.fakeRequests.push(`${req.method()} ${url.pathname}`);
      const p = url.pathname;
      if (p === "/auth/v1/user") return json({ id: id(10), email: "admin@test.invalid", app_metadata: metadata });
      if (p === "/rest/v1/rpc/machine_department_context") {
        if (fixture.deptContextFail) return route.fulfill({ status: 500, contentType: "application/json", body: '{"message":"fixture department context failure"}' });
      }
      if (p === "/rest/v1/rpc/machine_department_context") return json({ tenant_id: tenantId, role: "admin", is_bridge: false, all_departments: true, department_codes: ["LATHE", "MILL"] });
      if (p === "/rest/v1/app_users") return json([{ id: id(11), name: "TEST ADMIN", account: "admin@test.invalid", role: "admin", is_active: true }]);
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
  const page = await context.newPage();
  await page.goto(`${fileOrigin}/`, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => document.getElementById("dataSourceLabel")?.textContent.includes("Supabase"));
  return { context, page, counters, fixture };
}

test("flag off: no new topbar elements, no extra timers or requests, update card stays bottom-right", async (t) => {
  const { server, origin } = await startFileServer();
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const browser = await chromium.launch({ headless: true });
  t.after(() => browser.close());

  const { context, page, counters } = await openApp(browser, origin, {});
  t.after(() => context.close());
  await page.waitForFunction(() => Boolean(window.MachTileDataRefresh));

  assert.equal(await page.evaluate(() => document.getElementById("machtileDataRefreshBtn")), null, "no refresh button");
  assert.equal(await page.evaluate(() => document.getElementById("machtileDataRefreshedAt")), null, "no timestamp");
  assert.equal(await page.evaluate(() => document.querySelector(".topbar-actions #appUpdateCard")), null, "update card not moved");
  assert.equal(await page.evaluate(() => document.getElementById("appUpdateCard")?.parentElement === document.body), true, "update card still in body");
  assert.deepEqual(await page.evaluate(() => ({ started: window.MachTileDataRefresh.state.started, autoTimer: window.MachTileDataRefresh.state.autoTimer, staleTimer: window.MachTileDataRefresh.state.staleTimer })),
    { started: false, autoTimer: null, staleTimer: null }, "controls never started");
  assert.ok(await page.evaluate(() => window.MachTileDataRefresh.state.lastSuccessAt > 0), "initial success still recorded (time only)");

  // 旗標關：一段時間內不再重抓主資料（v_work_order_cards 只有初次載入那一次；
  // app 現況沒有任何計時器會重讀這個 view，所以重複讀取＝這個功能外洩）。
  await page.waitForTimeout(400);
  const cardHitsBefore = counters.cardHits;
  await page.waitForTimeout(1800);
  assert.equal(counters.cardHits, cardHitsBefore, "no extra card reads with the flag off");

  // 新版本提示照舊出現在右下角（fixed、不進上方列）。
  await page.request.get(`${origin}/__version/${encodeURIComponent(newerVersion)}`);
  await page.evaluate(() => window.MachTileAppUpdate.check());
  await page.locator("#appUpdateCard").waitFor({ state: "visible" });
  assert.equal(await page.evaluate(() => document.getElementById("appUpdateCard")?.closest(".topbar-actions")), null, "prompt stays out of the topbar");
  assert.equal(await page.evaluate(() => getComputedStyle(document.getElementById("appUpdateCard")).position), "fixed", "prompt keeps its fixed bottom-right placement");
});

test("flag on: manual refresh keeps filters/scroll/view, auto refresh respects busy, stale flips, update prompt moves to the topbar", async (t) => {
  const { server, origin } = await startFileServer();
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const browser = await chromium.launch({ headless: true });
  t.after(() => browser.close());

  const { context, page, counters } = await openApp(browser, origin, { enableDataRefreshControls: true, autoDataRefreshMs: 1200 });
  t.after(() => context.close());

  // 上方列最前面＝重新整理鈕，旁邊＝最後更新時間。
  assert.equal(await page.evaluate(() => document.querySelector(".topbar-actions")?.firstElementChild?.id), "machtileDataRefreshBtn", "refresh button is the first topbar action");
  const stampText = await page.evaluate(() => {
    const stamp = document.getElementById("machtileDataRefreshedAt");
    return { hidden: stamp?.hidden, text: stamp?.textContent || "", stale: stamp?.classList.contains("is-stale") };
  });
  assert.equal(stampText.hidden, false, "timestamp visible after first load");
  assert.match(stampText.text, /最後更新 \d{2}:\d{2}/, "timestamp shows 最後更新 HH:MM");
  assert.equal(stampText.stale, false, "fresh load is not stale");

  // 手動重新整理：篩選（銑床課）、捲動位置、目前分頁都保留。
  await page.locator('#departmentChips [data-department="銑床課"]').click();
  await page.waitForFunction(() => document.querySelector('.department-chip[data-department="銑床課"]')?.classList.contains("active"));
  // 把自動排程推遠，確保接下來計數到的是手動那一次。
  await page.evaluate(() => { window.MachTileDataRefresh.state.lastSuccessAt = Date.now(); });
  const hitsBeforeClick = counters.cardHits;
  // 用程式點擊（不讓 Playwright 的自動捲動干擾捲動位置斷言），點完立刻捲到 400px 再等載入完成。
  await page.evaluate(() => {
    document.body.style.minHeight = "3000px";
    document.getElementById("machtileDataRefreshBtn").click();
    window.scrollTo(0, 400);
  });
  await page.waitForFunction(() => !document.getElementById("machtileDataRefreshBtn").disabled);
  assert.ok(counters.cardHits >= hitsBeforeClick + 1, "manual click re-reads v_work_order_cards");
  assert.equal(await page.evaluate(() => document.querySelector('.department-chip[data-department="銑床課"]')?.classList.contains("active")), true, "department filter preserved");
  assert.equal(await page.evaluate(() => Math.abs(window.scrollY - 400) <= 2), true, `scroll position preserved (got ${await page.evaluate(() => window.scrollY)})`);
  assert.equal(await page.evaluate(() => document.getElementById("dashboardView")?.classList.contains("is-active")), true, "current view preserved");
  assert.equal(await page.evaluate(() => document.getElementById("machtileDataRefreshBtn")?.classList.contains("is-running")), false, "spinner cleared after completion");

  // busy（表單開著、有未送出的數字）→ 自動更新不發請求。
  await page.evaluate(() => {
    const holder = document.createElement("div");
    holder.id = "data-refresh-busy-fixture";
    holder.innerHTML = '<div role="dialog"><input type="number" value="5"></div>';
    document.body.appendChild(holder);
  });
  assert.equal(await page.evaluate(() => window.MachTileAppUpdate.isBusy()), true, "fixture registers as busy");
  await page.waitForTimeout(300);
  const hitsBeforeBusy = counters.cardHits;
  await page.waitForTimeout(3200);   // auto interval 1200ms → 至少兩個 tick 落在這段
  assert.equal(counters.cardHits, hitsBeforeBusy, "auto refresh must not fetch while busy");
  // busy 解除 → 自動更新恢復（retry ≤ interval）。
  await page.evaluate(() => document.getElementById("data-refresh-busy-fixture").remove());
  await page.waitForTimeout(2600);
  assert.ok(counters.cardHits > hitsBeforeBusy, "auto refresh resumes after the busy state clears");

  // stale：把上次成功時間改成 6 分鐘前 → is-stale；拉回現在 → 解除。（先凍結自動更新，隔離斷言）
  await page.evaluate(() => {
    window.MachTileDataRefresh.state.inFlight = true;   // shouldAutoRefresh 與 run 進入點都會擋
    window.MachTileDataRefresh.state.lastSuccessAt = Date.now() - 6 * 60 * 1000;
    window.MachTileDataRefresh.renderStamp();
  });
  assert.equal(await page.evaluate(() => document.getElementById("machtileDataRefreshedAt")?.classList.contains("is-stale")), true, "6 minutes old turns stale");
  await page.evaluate(() => {
    window.MachTileDataRefresh.state.lastSuccessAt = Date.now();
    window.MachTileDataRefresh.renderStamp();
  });
  assert.equal(await page.evaluate(() => document.getElementById("machtileDataRefreshedAt")?.classList.contains("is-stale")), false, "fresh timestamp clears stale");
  await page.evaluate(() => { window.MachTileDataRefresh.state.inFlight = false; });

  // 管理抽屜顯示目前版本（meta machtile-version）。
  await page.locator("#adminDrawerBtn").click();
  await page.waitForFunction(() => !document.getElementById("adminDrawer").hidden);
  const drawerText = await page.evaluate(() => document.getElementById("adminDrawer").innerText);
  const metaVersion = await page.evaluate(() => document.querySelector('meta[name="machtile-version"]')?.content || "");
  assert.match(drawerText, /版本/, "admin drawer shows a version line");
  assert.ok(drawerText.includes(metaVersion), "admin drawer shows the deployed version value");

  // 新版本提示出現在上方列（不再是右下角 fixed）。
  await page.request.get(`${origin}/__version/${encodeURIComponent(newerVersion)}`);
  await page.evaluate(() => window.MachTileAppUpdate.check());
  await page.locator("#appUpdateCard").waitFor({ state: "visible" });
  assert.equal(await page.evaluate(() => Boolean(document.getElementById("appUpdateCard")?.closest(".topbar-actions"))), true, "prompt lives in the topbar");
  assert.equal(await page.evaluate(() => getComputedStyle(document.getElementById("appUpdateCard")).position), "static", "prompt is no longer fixed bottom-right");
  assert.equal(await page.evaluate(() => document.getElementById("appUpdateCard")?.querySelector("#appUpdateButton") ? true : false), true, "same update button element and its listener survive the move");
});

// ============================================================================================
// owner 2026-12-04 第二輪：C 輕量更新、A 套用後先畫卡片、B 報工輪詢間隔讀設定。
// ============================================================================================

// C：輕量更新只發主卡片必要讀取＋卡片已報數量（≤11 個請求）、不呼叫 renderAll
//（沒有 quality_checks／rpc/unified_event_list）、不重設 selectedOrder（用「被選的單在新資料裡消失」證明：
//  renderAll 會把它換成第一張，輕量更新必須原樣保留）、篩選／捲動保留；失敗靜默不動畫面；
// 進行中變 busy → 結果回來整批丟棄。
test("light refresh: 6 card reads only, no renderAll side effects, keeps selection/filter/scroll; silent failure; busy discards the result", async (t) => {
  const { server, origin } = await startFileServer();
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const browser = await chromium.launch({ headless: true });
  t.after(() => browser.close());

  // autoDataRefreshMs: 0＝手動 only，隔離斷言（輕量更新直接用 runLight 觸發）。
  const { context, page, counters, fixture } = await openApp(browser, origin, { enableDataRefreshControls: true, autoDataRefreshMs: 0 });
  t.after(() => context.close());
  await page.waitForFunction(() => Boolean(window.MachTileDataRefresh));
  await page.waitForFunction(() => document.getElementById("dataSourceLabel")?.textContent.includes("已連線"), null, { timeout: 10_000 })
    .catch(() => {});   // 開機次要讀取收尾（等不到也不影響下面的視窗計數：以標記切窗）

  // 準備：選一張「等等會從新資料消失」的單（TEST-LATHE）、開著銑床課篩選、捲到 400px。
  await page.evaluate(() => {
    setSelectedOrder(machtileMachineCardOrders().find((order) => order.id === "TEST-LATHE"));
  });
  await page.locator('#departmentChips [data-department="銑床課"]').click();
  await page.waitForFunction(() => document.querySelector('.department-chip[data-department="銑床課"]')?.classList.contains("active"));
  await page.evaluate(() => { document.body.style.minHeight = "3000px"; window.scrollTo(0, 400); });

  // 新資料：TEST-LATHE 消失、TEST-MILL 換品名（輕量更新後卡片牆只剩 B03 那張、顯示新品名）。
  fixture.cards = [structuredClone(fixture.cards[1])];
  fixture.cards[0].part_name = "MILL PART LIGHT";

  await page.waitForTimeout(300);   // 讓開機次要讀取的收尾畫面（settled 後的區塊重畫）先發完，請求視窗才乾淨
  const mark = counters.fakeRequests.length;
  assert.equal(await page.evaluate(() => window.MachTileDataRefresh.runLight()), true, "light refresh applies");
  await page.waitForFunction(() => document.getElementById("workOrderGrid")?.innerText.includes("MILL PART LIGHT"), null, { timeout: 5000 });

  const windowPaths = counters.fakeRequests.slice(mark).map((entry) => entry.split(" ")[1]);
  assert.ok(windowPaths.length > 0, "the light refresh issued requests");
  assert.ok(windowPaths.length <= 11, `light refresh stays within the request cap (got ${windowPaths.length}: ${windowPaths.join(", ")})`);
  const allowed = new Set(["/rest/v1/rpc/machine_department_context", "/rest/v1/v_work_order_cards", "/rest/v1/v_machine_management_cards",
    "/rest/v1/cnc_programs", "/rest/v1/work_order_processes", "/rest/v1/rpc/batch_report_progress"]);
  for (const path of windowPaths) assert.ok(allowed.has(path), `light refresh only reads card-wall sources; unexpected ${path}`);
  for (const forbidden of ["/rest/v1/quality_checks", "/rest/v1/rpc/unified_event_list", "/rest/v1/dispatch_pool_items", "/rest/v1/rpc/schedule_preview"]) {
    assert.ok(!windowPaths.includes(forbidden), `light refresh must not trigger renderAll reads (${forbidden})`);
  }
  assert.deepEqual([...new Set(windowPaths)].sort(), [...allowed].sort(), "this fixture hits exactly the six documented reads");

  // 選中的工序已從新資料消失：不可保留可送出的舊物件；清掉 selectedOrder（畫面欄位不靠 renderAll 重設）。
  assert.equal(await page.evaluate(() => selectedOrder), null, "removed selection is cleared instead of retaining a stale report target");
  assert.equal(await page.evaluate(() => document.querySelector('.department-chip[data-department="銑床課"]')?.classList.contains("active")), true, "department filter preserved");
  assert.equal(await page.evaluate(() => Math.abs(window.scrollY - 400) <= 2), true, `scroll preserved (got ${await page.evaluate(() => window.scrollY)})`);
  assert.equal(await page.evaluate(() => document.getElementById("dashboardView")?.classList.contains("is-active")), true, "current view preserved");

  // 失敗：下一次 v_work_order_cards 回 500 → 靜默捨棄（畫面保留、lastSuccessAt 不動、時間戳不變新）。
  fixture.cardsFailOnce = 1;
  fixture.cards = fixture.cards.map((card) => ({ ...card, part_name: "MILL PART BROKEN" }));
  const lastSuccessBefore = await page.evaluate(() => window.MachTileDataRefresh.state.lastSuccessAt);
  assert.equal(await page.evaluate(() => window.MachTileDataRefresh.runLight()), false, "failed light refresh reports false");
  assert.equal(await page.evaluate(() => document.getElementById("workOrderGrid")?.innerText.includes("MILL PART LIGHT")), true, "last paint kept after failure");
  assert.equal(await page.evaluate(() => document.getElementById("workOrderGrid")?.innerText.includes("MILL PART BROKEN")), false, "failed data never painted");
  assert.equal(await page.evaluate(() => window.MachTileDataRefresh.state.lastSuccessAt), lastSuccessBefore, "timestamp not marked on failure");

  // busy：讀取在飛時使用者開始操作 → 結果回來整批丟棄（不重畫正在操作的畫面）；busy 解除後下一次照常套用。
  fixture.cardsDelayMs = 800;
  fixture.cards = fixture.cards.map((card) => ({ ...card, part_name: "MILL PART BUSY" }));
  const inFlight = page.evaluate(() => window.MachTileDataRefresh.runLight());
  await page.waitForTimeout(250);
  await page.evaluate(() => {
    const holder = document.createElement("div");
    holder.id = "data-refresh-light-busy-fixture";
    holder.innerHTML = '<div role="dialog"><input type="number" value="5"></div>';
    document.body.appendChild(holder);
  });
  assert.equal(await inFlight, false, "result discarded when the app turned busy mid-flight");
  assert.equal(await page.evaluate(() => document.getElementById("workOrderGrid")?.innerText.includes("MILL PART BUSY")), false, "busy screen was not repainted");
  await page.evaluate(() => document.getElementById("data-refresh-light-busy-fixture").remove());
  fixture.cardsDelayMs = 0;
  assert.equal(await page.evaluate(() => window.MachTileDataRefresh.runLight()), true, "next light refresh applies once the app is idle");
  await page.waitForFunction(() => document.getElementById("workOrderGrid")?.innerText.includes("MILL PART BUSY"), null, { timeout: 5000 });
});

// B：config.stationReportTerminalPollMs 進到 app 的等待計畫（合法值照用、非法值退 2000；總時間不變）。
test("stationReportTerminalPollMs wiring: legal values pass through, illegal values fall back to 2000ms", async (t) => {
  const { server, origin } = await startFileServer();
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const browser = await chromium.launch({ headless: true });
  t.after(() => browser.close());

  {
    const { context, page } = await openApp(browser, origin, { stationReportTerminalPollMs: 500 });
    t.after(() => context.close());
    assert.deepEqual(await page.evaluate(() => machtileStationReportTerminalPoll(180000)), { intervalMs: 500, maxAttempts: 360 }, "500ms → 180s window keeps 360 attempts");
    assert.deepEqual(await page.evaluate(() => machtileStationReportTerminalPoll(20000)), { intervalMs: 500, maxAttempts: 40 }, "500ms → 20s preview window keeps 40 attempts");
  }
  {
    const { context, page } = await openApp(browser, origin, { stationReportTerminalPollMs: 1000 });
    t.after(() => context.close());
    assert.deepEqual(await page.evaluate(() => machtileStationReportTerminalPoll(180000)), { intervalMs: 1000, maxAttempts: 180 });
  }
  {
    const { context, page } = await openApp(browser, origin, {});
    t.after(() => context.close());
    assert.deepEqual(await page.evaluate(() => machtileStationReportTerminalPoll(180000)), { intervalMs: 2000, maxAttempts: 90 }, "shipped default 2000 keeps the original 90-attempt plan");
  }
  {
    const { context, page } = await openApp(browser, origin, { stationReportTerminalPollMs: "nope" });
    t.after(() => context.close());
    assert.deepEqual(await page.evaluate(() => machtileStationReportTerminalPoll(180000)), { intervalMs: 2000, maxAttempts: 90 }, "illegal value falls back to the 2000ms plan");
    assert.deepEqual(await page.evaluate(() => machtileStationReportTerminalPoll(20000)), { intervalMs: 2000, maxAttempts: 10 });
  }
});

// ============================================================================================
// 2026-12-04 第三輪（獨立審查 HIGH-1／MED-1）：輕量更新保留次要工作補在卡片上的欄位；
// 旗標開關都不改動新版本提示的 busy 閘門（machtileAppIsBusy 與主線一字不差）。
// ============================================================================================

// HIGH-1：一張卡處於「已接單、工廠未確認」（dispatchPoolStatus="claimed"）→ 整包載入後開工被擋；
// 之後 runLight() 只能換新物件、不能把 claimed／heldPoolKey／機台時間／圖號品號洗掉——開工仍然被擋。
const POOL_KEY = "01|TESTNEED0001|TEST-SIM-1";
const claimedCardSnapshot = () => {
  const order = machtileMachineCardOrders().find((o) => o.id === "TEST-LATHE");
  return {
    found: Boolean(order),
    dispatchPoolStatus: order?.dispatchPoolStatus,
    heldPoolKey: order?.heldPoolKey,
    pureCycleSec: order?.pureCycleSec,
    machineTimeSource: order?.machineTimeSource,
    baselineCycleSec: order?.baselineCycleSec,
    drawingNo: order?.drawingNo,
    partNo: order?.partNo,
    stationStep: order?.stationStep,
    processType: order?.processType,
    pending: machtilePoolClaimContext("A01", order).pending,
    startDisabled: document.querySelector('[data-station-cmd="start"][data-station-cmd-machine="A01"]')?.disabled === true,
    returnButton: document.querySelectorAll(`.machine-tile-card [data-return-claim-open="A01"]`).length,
  };
};
test("light refresh keeps the claimed-pool lock, held pool key and machine times on cards (HIGH-1)", async (t) => {
  const { server, origin } = await startFileServer();
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const browser = await chromium.launch({ headless: true });
  t.after(() => browser.close());

  const fixture = makeFixture();
  fixture.cards[0].legacy_mes_source = "dispatch_pool";   // TEST-LATHE 是從待做池接來的單
  fixture.cards[0].external_ref = POOL_KEY;
  fixture.poolStatusRows = [{ source_key: POOL_KEY, status: "claimed" }];   // 工廠還沒確認
  fixture.heldClaimsRows = [{ machine_code: "A01", work_order_no: "TEST-LATHE", process_order: 1, source_key: POOL_KEY, claimed_at: "2026-12-04T00:00:00Z" }];
  // 三筆循環秒數：最新一筆 123 秒；之前兩筆（111＋222）平均 167 當基準。
  fixture.machineTimeRows = [
    { process_id: id(41), cycle_time_seconds: 111, created_at: "2026-12-01T01:00:00Z" },
    { process_id: id(41), cycle_time_seconds: 222, created_at: "2026-12-01T02:00:00Z" },
    { process_id: id(41), cycle_time_seconds: 123, created_at: "2026-12-01T03:00:00Z" },
  ];
  fixture.workOrderParts = [{ id: id(40), drawing_no: "DWG-LATHE", part_no: "PART-LATHE" }];
  const { context, page } = await openApp(browser, origin, { enableDataRefreshControls: true, autoDataRefreshMs: 0,
    stationCommandMachines: ["A01"], enableReturnClaim: true }, fixture);
  t.after(() => context.close());
  await page.waitForFunction(() => document.getElementById("dataSourceLabel")?.textContent.includes("已連線"), null, { timeout: 10_000 });

  // 整包載入（含 card-details 次要工作）收尾後：claimed 鎖生效、開工被擋、退回鈕在、機器時間已補。
  const before = await page.evaluate(claimedCardSnapshot);
  assert.equal(before.found, true, "TEST-LATHE is on a machine card");
  assert.equal(before.dispatchPoolStatus, "claimed", "pool status landed on the assigned card order");
  assert.equal(before.pending, true, "pending claim context is engaged");
  assert.equal(before.startDisabled, true, "start button is locked while the factory has not confirmed the claim");
  assert.equal(before.heldPoolKey, POOL_KEY, "held pool key landed");
  assert.equal(before.returnButton, 1, "return-to-pool control is shown");
  assert.equal(before.pureCycleSec, 123, "machine time from reports landed");
  assert.equal(before.machineTimeSource, "report", "machine time source is the report read");
  assert.equal(before.baselineCycleSec, 167, "cycle baseline from the two earlier reports landed");
  assert.equal(before.drawingNo, "DWG-LATHE", "drawing number from work_orders landed");
  assert.equal(before.partNo, "PART-LATHE", "part number from work_orders landed");

  // 輕量更新：同一道工序、換品名（證明真的換了新物件並重畫），次要欄位必須原值保留。
  fixture.cards[0].part_name = "LATHE PART LIGHT";
  assert.equal(await page.evaluate(() => window.MachTileDataRefresh.runLight()), true, "light refresh applies");
  await page.waitForFunction(() => document.getElementById("workOrderGrid")?.innerText.includes("LATHE PART LIGHT"), null, { timeout: 5000 });

  const after = await page.evaluate(claimedCardSnapshot);
  assert.equal(after.dispatchPoolStatus, "claimed", "HIGH-1: claimed pool status survives the light refresh");
  assert.equal(after.pending, true, "HIGH-1: the pending-claim context still engages");
  assert.equal(after.startDisabled, true, "HIGH-1: start stays locked after the light refresh");
  assert.equal(after.heldPoolKey, POOL_KEY, "HIGH-1: held pool key survives the light refresh");
  assert.equal(after.returnButton, 1, "HIGH-1: the return-to-pool control stays visible");
  assert.equal(after.pureCycleSec, 123, "HIGH-1: report machine time survives the light refresh");
  assert.equal(after.machineTimeSource, "report", "HIGH-1: machine time source survives the light refresh");
  assert.equal(after.baselineCycleSec, 167, "HIGH-1: cycle baseline survives the light refresh");
  assert.equal(after.drawingNo, "DWG-LATHE", "HIGH-1: drawing number survives the light refresh");
  assert.equal(after.partNo, "PART-LATHE", "HIGH-1: part number survives the light refresh");
  assert.equal(after.stationStep, 1, "station step stays on the card");
  assert.equal(after.processType, "cnc", "process type stays on the card");
});

// 第四輪：輕量更新遇到這台平板沒看過的新已指派卡（別台平板剛從待做池接的單）→ 補讀接單狀態，鎖才會在這台生效。
const newClaimedCard = () => ({ work_order_id: id(40), work_order_no: "TEST-LATHE", part_name: "LATHE PART", quantity: 10, due_date: "2026-12-01", status: "not_started",
  current_process_id: id(41), current_process_order: 1, current_process_name: "LATHE PROCESS", machine_code: "A01", machine_name: "A01", process_status: "pending", qty_completed: 0,
  legacy_mes_source: "dispatch_pool", external_ref: POOL_KEY });
const newCardConfig = { enableDataRefreshControls: true, autoDataRefreshMs: 0, stationCommandMachines: ["A01"], enableReturnClaim: true };
async function openWithoutLathe(browser, origin, fixture) {
  fixture.cards = fixture.cards.filter((c) => c.work_order_no !== "TEST-LATHE");   // 整包載入時沒有這張卡
  const opened = await openApp(browser, origin, newCardConfig, fixture);
  await opened.page.waitForFunction(() => document.getElementById("dataSourceLabel")?.textContent.includes("已連線"), null, { timeout: 10_000 });
  return opened;
}
test("light refresh re-reads the claim status for a card this tablet has never seen (round 4)", async (t) => {
  const { server, origin } = await startFileServer();
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const browser = await chromium.launch({ headless: true });
  t.after(() => browser.close());
  const fixture = makeFixture();
  fixture.poolStatusRows = [{ source_key: POOL_KEY, status: "claimed" }];
  fixture.heldClaimsRows = [{ machine_code: "A01", work_order_no: "TEST-LATHE", process_order: 1, source_key: POOL_KEY, claimed_at: "2026-12-04T00:00:00Z" }];
  const { context, page, counters } = await openWithoutLathe(browser, origin, fixture);
  t.after(() => context.close());
  assert.equal((await page.evaluate(claimedCardSnapshot)).found, false, "the full load did not have this card");

  fixture.cards.unshift(newClaimedCard());   // 別台平板剛接的單，Factory 還沒確認
  const before = counters.fakeRequests.length;
  assert.equal(await page.evaluate(() => window.MachTileDataRefresh.runLight()), true, "light refresh applies");
  await page.waitForFunction(() => document.getElementById("workOrderGrid")?.innerText.includes("LATHE PART"), null, { timeout: 5000 });
  const poolReads = counters.fakeRequests.slice(before).filter((r) => r.includes("dispatch_pool_items"));
  assert.ok(poolReads.length >= 1, "light refresh re-read dispatch_pool_items for the new card");
  const after = await page.evaluate(claimedCardSnapshot);
  assert.equal(after.dispatchPoolStatus, "claimed", "new card carries the claimed status");
  assert.equal(after.pending, true, "pending-claim context engaged");
  assert.equal(after.startDisabled, true, "start is locked on the new card");
});

test("light refresh does not read dispatch_pool_items (or the held-claims RPC) when no card carries a pool key (round 5)", async (t) => {
  const { server, origin } = await startFileServer();
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const browser = await chromium.launch({ headless: true });
  t.after(() => browser.close());
  const fixture = makeFixture();   // 預設兩張卡都不是從待做池接來的（沒有 legacy_mes_source／external_ref）
  const { context, page, counters } = await openApp(browser, origin, { enableDataRefreshControls: true, autoDataRefreshMs: 0, stationCommandMachines: ["A01"] }, fixture);
  t.after(() => context.close());
  await page.waitForFunction(() => document.getElementById("dataSourceLabel")?.textContent.includes("已連線"), null, { timeout: 10_000 });
  fixture.cards[1].part_name = "MILL PART NOKEY";
  const before = counters.fakeRequests.length;
  assert.equal(await page.evaluate(() => window.MachTileDataRefresh.runLight()), true, "light refresh applies");
  await page.waitForFunction(() => document.getElementById("workOrderGrid")?.innerText.includes("MILL PART NOKEY"), null, { timeout: 5000 });
  const extra = counters.fakeRequests.slice(before).filter((r) => r.includes("dispatch_pool_items") || r.includes("machtile_held_pool_claims"));
  assert.deepEqual(extra, [], "no pool status / held-claims request without any pool-keyed card");
});

test("light refresh fails closed when the claim status read fails: state is never swapped, screen unchanged, next round locks (round 5)", async (t) => {
  const { server, origin } = await startFileServer();
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const browser = await chromium.launch({ headless: true });
  t.after(() => browser.close());
  const fixture = makeFixture();
  fixture.poolStatusRows = [{ source_key: POOL_KEY, status: "claimed" }];
  const { context, page } = await openWithoutLathe(browser, origin, fixture);
  t.after(() => context.close());
  await page.evaluate(() => { window.__stateBefore = { workOrders: state.workOrders, assigned: state.assignedCardOrders }; });
  fixture.cards.unshift(newClaimedCard());
  fixture.cards.find((c) => c.work_order_no === "TEST-MILL").part_name = "MILL PART AFTER FAIL";
  fixture.poolStatusFail = true;
  assert.equal(await page.evaluate(() => window.MachTileDataRefresh.runLight()), false, "read failure = this light refresh failed");
  assert.deepEqual(await page.evaluate(() => ({ same: state.workOrders === window.__stateBefore.workOrders && state.assignedCardOrders === window.__stateBefore.assigned })), { same: true }, "state was never swapped (no swap-then-rollback window)");
  assert.equal(await page.evaluate(() => /LATHE PART|AFTER FAIL/.test(document.getElementById("workOrderGrid")?.innerText || "")), false, "the screen did not change");
  fixture.poolStatusFail = false;
  assert.equal(await page.evaluate(() => window.MachTileDataRefresh.runLight()), true, "next light refresh succeeds");
  const ok = await page.evaluate(claimedCardSnapshot);
  assert.equal(ok.dispatchPoolStatus, "claimed");
  assert.equal(ok.startDisabled, true);
});

// 第五輪 MED-A：同一道工序（同 processId）在兩次輕量更新之間被退回池子、改由別台機台接走——
// 池狀態與接單鍵必須用這次新讀到的值，不能從舊機台的物件搬過來。
test("light refresh: the same process re-claimed on another machine gets the new pool status and held key (MED-A)", async (t) => {
  const { server, origin } = await startFileServer();
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const browser = await chromium.launch({ headless: true });
  t.after(() => browser.close());
  const fixture = makeFixture();
  const OLD_KEY = "01|TESTNEED0001|TEST-OLD-1";
  fixture.cards = [{ ...newClaimedCard(), machine_code: "B03", machine_name: "B03", external_ref: OLD_KEY }];   // P 一開始在 B03
  fixture.poolStatusRows = [{ source_key: OLD_KEY, status: "gone" }];
  fixture.heldClaimsRows = [{ machine_code: "B03", work_order_no: "TEST-LATHE", process_order: 1, source_key: OLD_KEY, claimed_at: "2026-12-04T00:00:00Z" }];
  const { context, page } = await openApp(browser, origin, { ...newCardConfig, stationCommandMachines: ["A01", "B03"] }, fixture);
  t.after(() => context.close());
  await page.waitForFunction(() => document.getElementById("dataSourceLabel")?.textContent.includes("已連線"), null, { timeout: 10_000 });
  const first = await page.evaluate(claimedCardSnapshot);
  assert.equal(first.dispatchPoolStatus, "gone", "full load: P on B03 is factory-confirmed");

  // 退回池子、改由 A01 接走：同 processId、新的池列鍵、狀態 claimed
  fixture.cards = [newClaimedCard()];
  fixture.poolStatusRows = [{ source_key: POOL_KEY, status: "claimed" }];
  fixture.heldClaimsRows = [{ machine_code: "A01", work_order_no: "TEST-LATHE", process_order: 1, source_key: POOL_KEY, claimed_at: "2026-12-04T01:00:00Z" }];
  assert.equal(await page.evaluate(() => window.MachTileDataRefresh.runLight()), true, "light refresh applies");
  const after = await page.evaluate(claimedCardSnapshot);
  assert.equal(after.dispatchPoolStatus, "claimed", "MED-A: status comes from the fresh read, not the old machine's object");
  assert.equal(after.startDisabled, true, "MED-A: start is locked on the new machine");
  assert.equal(after.heldPoolKey, POOL_KEY, "MED-A: held key is the new claim's key, not the old machine's");
});

// 第五輪「多鎖」：舊的 claimed 不能一直沿用——工廠確認後下一輪輕量更新就要解鎖。
test("light refresh: a claim the factory has since confirmed unlocks the card (stale lock)", async (t) => {
  const { server, origin } = await startFileServer();
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const browser = await chromium.launch({ headless: true });
  t.after(() => browser.close());
  const fixture = makeFixture();
  fixture.cards[0] = newClaimedCard();
  fixture.poolStatusRows = [{ source_key: POOL_KEY, status: "claimed" }];
  const { context, page } = await openApp(browser, origin, newCardConfig, fixture);
  t.after(() => context.close());
  await page.waitForFunction(() => document.getElementById("dataSourceLabel")?.textContent.includes("已連線"), null, { timeout: 10_000 });
  assert.equal((await page.evaluate(claimedCardSnapshot)).startDisabled, true, "locked while claimed");
  fixture.poolStatusRows = [{ source_key: POOL_KEY, status: "gone" }];
  assert.equal(await page.evaluate(() => window.MachTileDataRefresh.runLight()), true, "light refresh applies");
  const after = await page.evaluate(claimedCardSnapshot);
  assert.equal(after.dispatchPoolStatus, "gone", "status follows the fresh read");
  assert.equal(after.startDisabled, false, "lock released once the factory confirmed");
});

test("light refresh LOWs: rejected claim bookkeeping runs after swap; held-key failure stays local", async (t) => {
  const { server, origin } = await startFileServer();
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const browser = await chromium.launch({ headless: true });
  t.after(() => browser.close());
  const fixture = makeFixture();
  fixture.cards[0].legacy_mes_source = "dispatch_pool";
  fixture.cards[0].external_ref = POOL_KEY;
  fixture.poolStatusRows = [{ source_key: POOL_KEY, status: "rejected" }];
  fixture.heldClaimsFail = true;
  const { context, page } = await openApp(browser, origin, newCardConfig, fixture);
  t.after(() => context.close());
  await page.waitForFunction(() => document.getElementById("dataSourceLabel")?.textContent.includes("已連線"), null, { timeout: 10_000 });
  const result = await page.evaluate(async () => {
    machtileRecentPoolClaims.set("A01", { sourceKey: "stale", at: Date.now() });
    const oldAssigned = state.assignedCardOrders;
    const originalSync = machtileSyncPendingClaimPoll;
    const calls = [];
    let keptAtFirstSync = null;
    machtileSyncPendingClaimPoll = function () {
      calls.push(state.assignedCardOrders === oldAssigned ? "old" : "new");
      if (keptAtFirstSync === null) keptAtFirstSync = machtileRecentPoolClaims.has("A01");
      return originalSync();
    };
    try {
      const applied = await window.MachTileDataRefresh.runLight();
      const order = machtileMachineCardOrders().find((item) => item.id === "TEST-LATHE");
      return { applied, recentClaimKept: machtileRecentPoolClaims.has("A01"), keptAtFirstSync, calls, heldPoolKey: order?.heldPoolKey };
    } finally { machtileSyncPendingClaimPoll = originalSync; }
  });
  assert.equal(result.applied, true, "held-key RPC failure does not fail the whole refresh");
  assert.equal(result.heldPoolKey, "", "held-key failure hides return/switch controls safely");
  assert.equal(result.recentClaimKept, false, "rejected status clears the recent-claim guard after the swap");
  assert.equal(result.keptAtFirstSync, false, "recent-claim guard is cleared before pending-claim polling is re-synced");
  assert.ok(!result.calls.includes("old"), "staging never re-syncs pending-claim polling against the old state");
  assert.deepEqual(result.calls, ["new"], "pending-claim polling is reconciled exactly once, after the atomic swap");
});

test("three consecutive automatic failures add the red recovery instruction and success clears it", async (t) => {
  const { server, origin } = await startFileServer();
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const browser = await chromium.launch({ headless: true });
  t.after(() => browser.close());
  const fixture = makeFixture();
  const { context, page } = await openApp(browser, origin, { enableDataRefreshControls: true, autoDataRefreshMs: 0 }, fixture);
  t.after(() => context.close());
  await page.waitForFunction(() => document.getElementById("dataSourceLabel")?.textContent.includes("已連線"), null, { timeout: 10_000 });
  fixture.cardsFailOnce = 3;
  for (let i = 0; i < 3; i += 1) assert.equal(await page.evaluate(() => window.MachTileDataRefresh.runLight({ automatic: true })), false);
  assert.deepEqual(await page.evaluate(() => ({
    count: window.MachTileDataRefresh.state.consecutiveAutoFailures,
    red: document.getElementById("machtileDataRefreshedAt")?.classList.contains("is-auto-failed"),
    text: document.getElementById("machtileDataRefreshedAt")?.textContent,
  })), { count: 3, red: true, text: await page.evaluate(() => `${machtileDataRefreshStampText(machtileDataRefresh.lastSuccessAt)} · ${machtileTranslate("data_refresh_auto_failed")}`) });
  assert.equal(await page.evaluate(() => window.MachTileDataRefresh.runLight({ automatic: true })), true);
  assert.equal(await page.evaluate(() => document.getElementById("machtileDataRefreshedAt")?.classList.contains("is-auto-failed")), false, "success clears the warning");
});

test("single-card report progress refresh does not advance the full-refresh timestamp", async (t) => {
  const { server, origin } = await startFileServer();
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const browser = await chromium.launch({ headless: true });
  t.after(() => browser.close());
  const fixture = makeFixture();
  const { context, page } = await openApp(browser, origin, { enableDataRefreshControls: true, autoDataRefreshMs: 0 }, fixture);
  t.after(() => context.close());
  await page.waitForFunction(() => document.getElementById("dataSourceLabel")?.textContent.includes("已連線"), null, { timeout: 10_000 });
  const before = await page.evaluate(() => window.MachTileDataRefresh.state.lastSuccessAt);
  await page.evaluate(() => machtileRefreshCardAfterReportApplied("test-low-single-card"));
  await page.waitForFunction(() => machtileCardRefreshAfterReport.inFlight === false);
  assert.equal(await page.evaluate(() => window.MachTileDataRefresh.state.lastSuccessAt), before);
});

test("batch report schedules exactly one follow-up when its first light refresh is busy-discarded", async (t) => {
  const { server, origin } = await startFileServer();
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const browser = await chromium.launch({ headless: true });
  t.after(() => browser.close());
  const { context, page } = await openApp(browser, origin, { enableDataRefreshControls: true, autoDataRefreshMs: 0 });
  t.after(() => context.close());
  await page.waitForFunction(() => document.getElementById("dataSourceLabel")?.textContent.includes("已連線"), null, { timeout: 10_000 });
  const calls = await page.evaluate(async () => {
    const original = machtileLightRefreshCards;
    let count = 0;
    machtileLightRefreshCards = async () => { count += 1; return count !== 1; };
    try {
      machtileLightRefreshAfterBatchReport();
      await new Promise((resolve) => setTimeout(resolve, 30));
      return count;
    } finally { machtileLightRefreshCards = original; }
  });
  assert.equal(calls, 2, "one discarded attempt plus one explicit follow-up");
});

// MED-1：塞一筆 pending 指令（最後看到的伺服器狀態 claimed）→ 新版本提示的閘門（MachTileAppUpdate.isBusy）
// 在旗標全關時必須跟主線一樣是 false；旗標開時資料更新仍把這筆當 busy（手動更新被擋、不發讀取）。
test("pending factory command: app-update busy gate stays mainline while data refresh treats it as busy (MED-1)", async (t) => {
  const { server, origin } = await startFileServer();
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const browser = await chromium.launch({ headless: true });
  t.after(() => browser.close());

  // 旗標全關（enableDataRefreshControls 未開）＋ pending 指令 → isBusy() 與主線相同（false）。
  {
    const { context, page } = await openApp(browser, origin, { stationCommandMachines: ["A01"] });
    t.after(() => context.close());
    await page.waitForFunction(() => document.getElementById("dataSourceLabel")?.textContent.includes("已連線"), null, { timeout: 10_000 });
    await page.evaluate(() => {
      machtileStationCmd.pending.A01 = { commandUuid: "00000000-0000-4000-8000-0000000000aa", commandType: "start",
        machineCode: "A01", orderNo: "TEST-LATHE", step: 1, startedAt: Date.now(), lastStatus: "claimed" };
    });
    assert.equal(await page.evaluate(() => window.MachTileAppUpdate.isBusy()), false,
      "flag off + pending command: the app-update gate matches mainline (not busy)");
  }

  // 旗標開：同一筆 pending 指令 → 新版本閘門仍同主線（false），但資料更新視為 busy（run 被擋、零卡片讀取）。
  {
    const { context, page, counters } = await openApp(browser, origin, { enableDataRefreshControls: true, autoDataRefreshMs: 0, stationCommandMachines: ["A01"] });
    t.after(() => context.close());
    await page.waitForFunction(() => document.getElementById("dataSourceLabel")?.textContent.includes("已連線"), null, { timeout: 10_000 });
    await page.evaluate(() => {
      machtileStationCmd.pending.A01 = { commandUuid: "00000000-0000-4000-8000-0000000000ab", commandType: "start",
        machineCode: "A01", orderNo: "TEST-LATHE", step: 1, startedAt: Date.now(), lastStatus: "claimed" };
    });
    assert.equal(await page.evaluate(() => window.MachTileAppUpdate.isBusy()), false,
      "flag on + pending command: the app-update gate still matches mainline");
    const hits = counters.cardHits;
    assert.equal(await page.evaluate(() => window.MachTileDataRefresh.run()), false,
      "flag on + pending command: data refresh still treats the pending command as busy");
    assert.equal(counters.cardHits, hits, "no card read was issued while the command is pending");
  }
});

test("flag on: topbar row height stays identical before / during / after a manual refresh", async (t) => {
  const { server, origin } = await startFileServer();
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const browser = await chromium.launch({ headless: true });
  t.after(() => browser.close());
  const fixture = makeFixture();
  const { context, page } = await openApp(browser, origin, { enableDataRefreshControls: true, autoDataRefreshMs: 0 }, fixture);
  t.after(() => context.close());
  await page.waitForFunction(() => /\d{2}:\d{2}/.test(document.getElementById("machtileDataRefreshedAt")?.textContent || ""), null, { timeout: 10_000 });
  const measure = () => page.evaluate(() => {
    const r = (el) => el?.getBoundingClientRect().height;
    return { topbar: r(document.querySelector(".topbar")), actions: r(document.querySelector(".topbar-actions")),
      button: r(document.getElementById("machtileDataRefreshBtn")), running: document.getElementById("machtileDataRefreshBtn").classList.contains("is-running") };
  });
  const before = await measure();
  assert.equal(before.running, false);
  // 讓「重新整理中」維持一段時間，並在每個 animation frame 記錄高度（含完成後的幾個 frame）。
  fixture.cardsDelayMs = 600;
  await page.evaluate(() => {
    window.__rowHeights = [];
    const tick = () => {
      window.__rowHeights.push({ t: document.querySelector(".topbar").getBoundingClientRect().height, running: document.getElementById("machtileDataRefreshBtn").classList.contains("is-running") });
      window.__rowRaf = requestAnimationFrame(tick);
    };
    tick();
    document.getElementById("machtileDataRefreshBtn").click();
  });
  await page.waitForFunction(() => window.__rowHeights.some((s) => s.running), null, { timeout: 5000 });
  await page.waitForFunction(() => window.__rowHeights.some((s) => s.running) && !document.getElementById("machtileDataRefreshBtn").disabled, null, { timeout: 10_000 });
  await page.waitForTimeout(300);
  const during = await page.evaluate(() => window.__rowHeights.filter((s) => s.running).map((s) => s.t));
  const after = await measure();
  const all = await page.evaluate(() => { cancelAnimationFrame(window.__rowRaf); return window.__rowHeights.map((s) => s.t); });
  assert.ok(during.length > 0, "sampled at least one frame while running");
  assert.deepEqual([...new Set([before.topbar, ...all, after.topbar])], [before.topbar], `topbar height constant across refresh (heights seen: ${[...new Set(all)].join(",")})`);
  assert.equal(after.button, before.button, "refresh button height unchanged");
  assert.equal(after.actions, before.actions, "topbar-actions height unchanged");
});

test("tablet widths: plant name / date never truncated, normal topbar height constant, real error path stays visible and clears", async (t) => {
  const { server, origin } = await startFileServer();
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const browser = await chromium.launch({ headless: true });
  t.after(() => browser.close());
  const fixture = makeFixture();
  const { context, page } = await openApp(browser, origin, { enableDataRefreshControls: true, autoDataRefreshMs: 0 }, fixture);
  t.after(() => context.close());
  await page.waitForFunction(() => /\d{2}:\d{2}/.test(document.getElementById("machtileDataRefreshedAt")?.textContent || ""), null, { timeout: 10_000 });
  await page.waitForFunction(() => document.getElementById("dataSourceLabel").textContent.trim() === "Supabase 已連線" && (document.getElementById("machtileDeferredLoadStatus")?.hidden ?? true), null, { timeout: 15_000 });
  // 按重新整理直到條件成立：輕量更新在整包載入／次要讀取尚未收尾時會被安全閘門擋下（見 app.js），所以只重按「按鈕」，不放寬任何斷言。
  const refreshUntil = async (predicate, message) => {
    const deadline = Date.now() + 15_000;
    for (;;) {
      await page.waitForFunction(() => !document.getElementById("machtileDataRefreshBtn").disabled && (document.getElementById("machtileDeferredLoadStatus")?.hidden ?? true), null, { timeout: 10_000 });
      await page.evaluate(() => document.getElementById("machtileDataRefreshBtn").click());
      try { await page.waitForFunction(predicate, null, { timeout: 2000 }); return; } catch { if (Date.now() > deadline) throw new Error(message); }
    }
  };
  const read = () => page.evaluate(() => {
    const label = document.getElementById("dataSourceLabel");
    const spans = ["plantName", "todayLabel"].map((id) => { const e = document.getElementById(id); return e.scrollWidth <= e.clientWidth; });
    const mr = document.querySelector(".plant-meta").getBoundingClientRect(); const d = document.getElementById("todayLabel").getBoundingClientRect();
    return { h: document.querySelector(".topbar").getBoundingClientRect().height, dateInside: d.width > 0 && d.left >= mr.left - 0.5 && d.right <= mr.right + 0.5, untruncated: spans, title: label.title, text: label.textContent, isError: label.classList.contains("is-error") };
  });
  for (const width of [768, 820, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    await page.waitForFunction(() => document.getElementById("machtileDeferredLoadStatus")?.hidden ?? true, null, { timeout: 15_000 });
    const heights = [];
    for (const text of ["Mock data", "Supabase 已連線", "正在補齊資料"]) {
      await page.evaluate((v) => { const l = document.getElementById("dataSourceLabel"); l.classList.remove("is-error"); l.textContent = v; }, text);
      const r = await read();
      assert.deepEqual(r.untruncated, [true, true], `${width}px: plantName/todayLabel not truncated (${text})`);
      assert.equal(r.dateInside, true, `${width}px: date visible inside plant-meta, not squeezed to 0 width (${text})`);
      heights.push(r.h);
    }
    assert.equal(new Set(heights).size, 1, `${width}px: topbar height constant across normal label texts (${heights})`);
  }
  // 錯誤狀態走 app.js 真路徑（正常狀態量完才做，避免錯誤／恢復後的整包載入橫幅干擾列高量測）
  for (const width of [768, 820, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    // 錯誤狀態走 app.js 真路徑：fixture 讓 rpc/machine_department_context 失敗，再按重新整理（輕量更新會 force 重讀）。
    fixture.deptContextFail = true;
    await refreshUntil(() => document.getElementById("dataSourceLabel").classList.contains("is-error"), `${width}px: error state never appeared`);
    const err = await page.evaluate(() => { const l = document.getElementById("dataSourceLabel"); const r = l.getBoundingClientRect(); const cs = getComputedStyle(l);
      return { text: l.textContent, title: l.title, full: l.scrollWidth <= l.clientWidth && l.scrollHeight <= l.clientHeight + 1, visible: r.height >= 15 && cs.visibility !== "hidden" && cs.display !== "none", rect: r.toJSON(), vw: innerWidth }; });
    assert.ok(err.text.includes("課別權限讀取失敗，已保留畫面；現場帳號送出前須重試確認。"), `${width}px: real error text shown (${err.text})`);
    assert.equal(err.title, err.text, `${width}px: title carries the full error text`);
    assert.ok(err.visible && err.full, `${width}px: error label fully visible, not ellipsized`);
    assert.ok(err.rect.right <= err.vw && err.rect.left >= 0, `${width}px: error label inside viewport`);
    // 恢復：後端好了再按一次，錯誤標記必須清掉（不再紅字、不再帶錯誤文字）。
    fixture.deptContextFail = false;
    await refreshUntil(() => !document.getElementById("dataSourceLabel").classList.contains("is-error"), `${width}px: error state never cleared`);
    const ok = await read();
    assert.equal(ok.isError, false, `${width}px: error class cleared after recovery`);
    assert.ok(!ok.text.includes("課別權限讀取失敗"), `${width}px: error text cleared after recovery (${ok.text})`);
  }
});

test("Vietnamese UI at 768/820: normal-state topbar text is not clipped vertically and row height stays constant across a refresh", async (t) => {
  const { server, origin } = await startFileServer();
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const browser = await chromium.launch({ headless: true });
  t.after(() => browser.close());
  const fixture = makeFixture();
  const { context, page } = await openApp(browser, origin, { enableDataRefreshControls: true, autoDataRefreshMs: 0 }, fixture);
  t.after(() => context.close());
  await page.evaluate(() => localStorage.setItem("machtile.language", "vi"));
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => /\d{2}:\d{2}/.test(document.getElementById("machtileDataRefreshedAt")?.textContent || ""), null, { timeout: 15_000 });
  // 正常（穩態）＝次要讀取補齊完成：資料來源標籤為「已連線」且補齊狀態列已藏起來。載入中／失敗重試列屬於另一個必須完整顯示的狀態，不在這裡量。
  await page.waitForFunction(() => document.getElementById("dataSourceLabel").textContent.trim() === "Supabase 已連線" && (document.getElementById("machtileDeferredLoadStatus")?.hidden ?? true), null, { timeout: 15_000 });
  const measure = () => page.evaluate(() => {
    const meta = document.querySelector(".plant-meta"); const mr = meta.getBoundingClientRect();
    const kids = [...meta.children].filter((e) => e.getBoundingClientRect().height > 0);
    return { topbar: document.querySelector(".topbar").getBoundingClientRect().height, meta: mr.height,
      metaClipped: meta.scrollHeight > meta.clientHeight + 1,
      kidsClipped: kids.map((e) => { const r = e.getBoundingClientRect(); return { id: e.id, outside: r.top < mr.top - 0.5 || r.bottom > mr.bottom + 0.5, vclip: e.scrollHeight > e.clientHeight + 1 }; }),
      topbarClipped: document.querySelector(".topbar").scrollHeight > document.querySelector(".topbar").clientHeight + 1,
      names: ["plantName", "todayLabel"].map((id) => { const e = document.getElementById(id); return e.scrollWidth <= e.clientWidth; }),
      label: document.getElementById("dataSourceLabel").textContent, dateInside: (() => { const d = document.getElementById("todayLabel").getBoundingClientRect(); return d.width > 0 && d.left >= mr.left - 0.5 && d.right <= mr.right + 0.5; })() };
  });
  for (const width of [768, 820]) {
    await page.setViewportSize({ width, height: 800 });
    const before = await measure();
    fixture.cardsDelayMs = 400;
    await clickAndWait();
    await page.waitForFunction(() => document.getElementById("dataSourceLabel").textContent.trim() === "Supabase 已連線" && (document.getElementById("machtileDeferredLoadStatus")?.hidden ?? true), null, { timeout: 15_000 });
    const after = await measure();
    for (const [name, m] of [["before", before], ["after", after]]) {
      assert.equal(m.metaClipped, false, `${width}px vi ${name}: plant-meta not vertically clipped (${JSON.stringify(m)})`);
      assert.equal(m.topbarClipped, false, `${width}px vi ${name}: topbar not vertically clipped`);
      for (const k of m.kidsClipped) { assert.equal(k.outside, false, `${width}px vi ${name}: ${k.id} inside plant-meta box`); assert.equal(k.vclip, false, `${width}px vi ${name}: ${k.id} text not clipped`); }
      assert.deepEqual(m.names, [true, true], `${width}px vi ${name}: plantName/todayLabel not truncated`);
      assert.equal(m.dateInside, true, `${width}px vi ${name}: date visible inside plant-meta (not squeezed to 0 width and clipped)`);
    }
    assert.equal(after.topbar, before.topbar, `${width}px vi: topbar height unchanged across refresh (${JSON.stringify([before,after])})`);
    assert.equal(after.meta, before.meta, `${width}px vi: plant-meta height unchanged across refresh`);
    fixture.cardsDelayMs = 0;
  }
  async function clickAndWait() {
    await page.waitForFunction(() => !document.getElementById("machtileDataRefreshBtn").disabled, null, { timeout: 10_000 });
    await page.evaluate(() => { window.__sawRun = false; const b = document.getElementById("machtileDataRefreshBtn"); new MutationObserver(() => { if (b.classList.contains("is-running")) window.__sawRun = true; }).observe(b, { attributes: true }); b.click(); });
    await page.waitForFunction(() => window.__sawRun, null, { timeout: 5000 });
    await page.waitForFunction(() => !document.getElementById("machtileDataRefreshBtn").classList.contains("is-running") && !document.getElementById("machtileDataRefreshBtn").disabled, null, { timeout: 10_000 });
  }
});
