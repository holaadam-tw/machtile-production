// 管理員切換視角＋新增機台卡：真的 index.html／app.js，假身分、假後端（所有網路都攔下來，不連任何正式站）。
// 跑法：設 MACHTILE_PLAYWRIGHT_MODULE 後 node viewAs.browser.test.mjs
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.dirname(fileURLToPath(import.meta.url));
const pw = await import(process.env.MACHTILE_PLAYWRIGHT_MODULE ? pathToFileURL(process.env.MACHTILE_PLAYWRIGHT_MODULE).href : "playwright");
const { chromium } = pw.default || pw;
const mime = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json" };
const server = createServer(async (req, res) => {
  const uri = new URL(req.url, "http://localhost");
  const file = path.resolve(root, "." + (uri.pathname === "/" ? "/index.html" : decodeURIComponent(uri.pathname)));
  if (!file.startsWith(root + path.sep) || file.includes(`${path.sep}.git`)) { res.writeHead(403); res.end(); return; }
  try { const body = await readFile(file); res.writeHead(200, { "Content-Type": mime[path.extname(file)] || "application/octet-stream" }); res.end(body); }
  catch { res.writeHead(404); res.end(); }
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const base = `http://127.0.0.1:${server.address().port}`;
const fake = "https://view-as-fixture.test";
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const tenant = id(1);
const encode = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
const tokenFor = (role) => `${encode({ alg: "HS256" })}.${encode({ sub: id(10), email: `${role}@test.invalid`, exp: Math.floor(Date.now() / 1000) + 3600, role: "authenticated", app_metadata: { tenant_id: tenant, role, platform_role: "super_admin" } })}.synthetic`;
const machines = [["A01", "車床", "車床課"], ["B03", "銑床", "銑床課"], ["F01", "組立", null], ["G01", "測試", null], ["H01", "包裝", null]]
  .map(([code, type, department], index) => ({ machine_id: id(20 + index), machine_code: code, machine_name: code, machine_type: type, department_name: department, status: "idle", display_order: index + 1 }));
const orders = machines.map((machine, index) => ({ work_order_id: id(40 + index), work_order_no: `WO-${machine.machine_code}`, part_name: `PART-${machine.machine_code}`, quantity: 10,
  due_date: "2026-12-31", status: "not_started", current_process_id: id(60 + index), current_process_order: 1, current_process_name: "加工", machine_code: machine.machine_code, machine_name: machine.machine_code, process_status: "pending", qty_completed: 0 }));
const READS = new Set(["machine_department_context", "batch_report_progress", "card_step_total_progress", "attention_case_snapshot", "cnc_calibration_snapshot", "hmc_runtime_snapshot",
  "schedule_calendar_snapshot", "schedule_preview", "unified_event_list", "manufacturing_quote_tracking_snapshot", "machtile_held_pool_claims", "takeover_candidates",
  "hmc_pallet_doing_read", "hmc_pallet_card_read", "machtile_get_machine_capabilities", "machtile_get_station_report_guard_config", "machtile_prev_step_block_notices"]);

let checks = 0;
const ok = (value, label) => { assert.ok(value, label); checks += 1; console.log(`PASS ${label}`); };
const eq = (actual, expected, label) => { assert.deepEqual(actual, expected, label); checks += 1; console.log(`PASS ${label}`); };
const browser = await chromium.launch();

async function open({ role = "admin", width = 1280, query = "", config = {}, dept = { all_departments: true, department_codes: ["LATHE", "MILL"] } } = {}) {
  const calls = [];           // 真的離開瀏覽器、打到假後端的請求
  const errors = [];
  const hold = { path: "", release: null };
  const context = await browser.newContext({ viewport: { width, height: 900 }, serviceWorkers: "block" });
  await context.addInitScript((token) => {
    if (!sessionStorage.getItem("machtileAuthSession")) sessionStorage.setItem("machtileAuthSession", JSON.stringify({ version: 1, accessToken: token, refreshToken: "refresh-1", email: "x@test.invalid", authMethod: "password", mode: "session", createdAt: Date.now(), rememberUntil: 0 }));
  }, tokenFor(role));
  await context.route("**/*", async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const json = (body, status = 200) => route.fulfill({ status, contentType: "application/json", headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" }, body: JSON.stringify(body) });
    if (url.origin === fake) {
      const p = url.pathname;
      if (req.method() !== "OPTIONS") calls.push(`${req.method()} ${p}${url.search}`);
      if (hold.path && p === hold.path) await new Promise((resolve) => { hold.release = resolve; });
      if (p === "/auth/v1/token") return json({ access_token: tokenFor(role), refresh_token: "refresh-2", expires_in: 3600 });
      if (p === "/rest/v1/rpc/machine_department_context") return json({ tenant_id: tenant, role, is_bridge: false, ...dept });
      if (p === "/rest/v1/app_users") return json([{ id: id(11), name: "測試者", account: "x", role, is_active: true, legacy_user_id: "1" }]);
      if (p === "/rest/v1/v_work_order_cards") return json(orders);
      if (p === "/rest/v1/work_order_processes" && (url.searchParams.get("select") || "").includes("work_orders!inner")) {
        return json(orders.map((c, index) => ({ id: c.current_process_id, tenant_id: tenant, process_order: 1, process_name: "加工", status: "pending", process_type: "cnc", qty_completed: 0,
          work_orders: { id: c.work_order_id, work_order_no: c.work_order_no, quantity: 10, part_name: c.part_name, status: "not_started", due_date: c.due_date }, machines: machines[index] })));
      }
      if (p === "/rest/v1/v_machine_management_cards") return json(machines);
      if (p === "/rest/v1/machine_departments") return json([{ id: id(30), name: "車床課", department_code: "LATHE" }]);
      if (p === "/rest/v1/rpc/field_report_upsert") return json({ inserted: true, report_id: id(77) });
      if (p === "/rest/v1/rpc/machine_upsert") return json({ action: "created" });
      if (p.startsWith("/rest/v1/rpc/")) return json([]);
      if (req.method() === "GET") return json([]);
      return json({});
    }
    if (url.origin === base && req.method() === "GET") {
      if (url.pathname === "/config.js") {
        return route.fulfill({ contentType: "text/javascript", body: `window.MACHTILE_CONFIG=${JSON.stringify({ authMode: "strict", supabaseUrl: fake, supabaseAnonKey: "synthetic", tenantId: tenant, useSupabase: true, useTenantHeaderAuth: false,
          useHmcWorklistSupabase: true, oauthEnabled: false, disableServiceWorker: true, hmcFixedStagingEnabled: false, enableOutboxSubmit: true, enableFileUpload: true,
          enableDataRefreshControls: true, stationCommandMachines: ["*"], enableTakeover: true, takeoverMachines: ["A01"], enableStationReport: true, stationReportMachines: ["A01", "B03"],
          assemblyReportEnabled: true, assemblyReportTenants: [tenant], assemblyStations: ["F01", "G01", "H01"], ...config })};` });
      }
      return route.continue();
    }
    calls.push(`OTHER ${req.method()} ${url.href}`);
    return route.abort();
  });
  const page = await context.newPage();
  page.on("pageerror", (error) => errors.push(error.message));
  const ready = async () => { await page.waitForFunction(() => document.getElementById("dataSourceLabel")?.textContent.includes("Supabase 已連線") && !document.getElementById("machtileLoginGate") && machtileDeferredLoadsSettled && state.machines.length > 0); };
  await page.goto(base + (query ? "?" + query : ""), { waitUntil: "domcontentloaded" });
  if (!query) await ready();
  const enter = async (key) => {
    await page.locator("#machtileViewAsSelect").selectOption(key);
    await page.waitForFunction((k) => MachTileViewAs.viewKey() === k, key, { timeout: 20000 });
    await ready();
  };
  return { context, page, calls, errors, ready, enter, hold };
}
const isWrite = (call) => !/^(GET|HEAD) /.test(call) && !READS.has(call.match(/^POST \/rest\/v1\/rpc\/([a-z_]+)/)?.[1]);
const cardCodes = (page) => page.evaluate(() => state.machines.map((machine) => machine.name));

try {
  // ── 五視角畫面 ──
  {
    const { context, page, calls, errors, ready, enter } = await open();
    ok(await page.locator("#machtileViewAs").isVisible(), "管理員看得到視角選單");
    eq(await page.locator("#machtileViewAsSelect option").allTextContents(), ["管理員", "生管", "作業員・車床課", "作業員・銑床課", "作業員・組裝"], "五個視角");
    ok(await page.locator("#operatorPreviewBanner").isHidden(), "沒預覽時沒有橫幅");
    eq(await page.locator("#workOrderGrid > *:last-child").getAttribute("data-machine-add"), "", "新增機台卡在最後一張");
    eq(await page.locator(".machine-add-card").evaluate((node) => getComputedStyle(node).borderStyle), "dashed", "新增機台卡是虛線");
    await page.locator("[data-machine-add]").click();
    await page.locator("#machtileMachineForm").waitFor();
    ok(true, "新增機台卡開既有新增機台模組");
    await page.evaluate(() => closeAdminModule());

    calls.length = 0;
    const shots = process.env.MACHTILE_SCREENSHOT_DIR;
    if (shots) await mkdir(shots, { recursive: true });
    for (const [key, label, machinesSeen, chips] of [
      ["planner", "生管", ["A01", "B03", "F01", "G01", "H01"], ["全部", "車床課", "銑床課"]],
      ["lathe", "作業員・車床課", ["A01"], ["車床課"]],
      ["mill", "作業員・銑床課", ["B03"], ["銑床課"]],
      ["assembly", "作業員・組裝", ["F01", "G01", "H01"], ["全部"]],
    ]) {
      await enter(key);
      eq((await page.locator("#operatorPreviewBanner strong").textContent()), `預覽中：${label}（只能看，不能送出）`, `${key}: 黃橫幅文字`);
      ok(await page.locator("[data-exit-operator-preview]").isVisible(), `${key}: 有回到管理員鈕`);
      eq(await cardCodes(page), machinesSeen, `${key}: 只看到該視角的機台`);
      eq(await page.locator("#departmentChips [data-department]").evaluateAll((nodes) => nodes.map((node) => node.dataset.department)), chips, `${key}: 課別籤`);
      ok(await page.evaluate((codes) => state.workOrders.every((order) => codes.includes(order.machine)), machinesSeen), `${key}: 工單也只剩這些機台`);
      eq(await page.locator("[data-machine-add]").count(), 0, `${key}: 沒有新增機台卡`);
      ok(await page.locator("#machtileViewAs").isVisible(), `${key}: 真管理員仍看得到選單`);
      eq(await page.evaluate(() => [machtileActualRole(), machtileUiRole(), machtileUiPlatformRole()]), ["admin", key === "planner" ? "planner" : "operator", ""], `${key}: 真實角色不變、畫面角色是該視角`);
      const operator = key !== "planner";
      eq(await page.locator("#adminDrawerBtn").isVisible(), !operator, `${key}: 管理選單鈕`);
      eq(await page.locator("[data-open-admin-drawer]:visible").count() > 0, !operator, `${key}: 管理入口`);
      await page.evaluate(() => machtileToggleAdminDrawer(true));
      eq(await page.locator("#adminDrawer").isVisible(), !operator, `${key}: 管理抽屜`);
      await page.evaluate(() => machtileToggleAdminDrawer(false));
      eq(await page.evaluate(() => machtileCanManageWorkOrders()), !operator, `${key}: 工單管理權限跟著視角`);
      eq(await page.evaluate(() => machtileCanManageCompany()), false, `${key}: 沒有公司資料權限`);
      eq(await page.locator("[data-monitor-batch-entry]:visible").evaluateAll((nodes) => nodes.map((node) => node.dataset.monitorBatchEntry)),
        { planner: ["lathe", "mill"], lathe: ["lathe"], mill: ["mill"], assembly: [] }[key], `${key}: 批次報工入口`);
      if (shots) await page.screenshot({ path: path.join(shots, `view-as-${key}.png`) });
      if (key === "assembly") {
        await page.locator("[data-assembly-entry]").click();
        await page.waitForFunction(() => /F01/.test(document.querySelector("[data-assembly-root]")?.textContent || "") && !machtileAsm.loading);
        eq(await page.locator("[data-asm-station]").evaluateAll((nodes) => nodes.map((node) => node.dataset.asmStation)), ["F01", "G01", "H01"], "組裝：報工頁三站");
        if (shots) await page.screenshot({ path: path.join(shots, "view-as-assembly-report.png") });
      }
      if (key === "lathe") {
        await page.evaluate(() => switchView("batchLathe"));
        await page.waitForTimeout(800);
        ok((await page.locator("#batchLatheView").innerText()).includes("A01"), "車床：批次報工頁畫得出來");
        ok(await page.locator("#batchMillView").evaluate((node) => { switchView("batchMill"); return !node.querySelector("[data-batch-machine]"); }), "車床：進不了銑床批次報工");
      }
    }
    eq(calls.filter(isWrite), [], "逛完五視角沒有任何寫入請求");
    eq(errors, [], "五視角都沒有畫面錯誤");

    // 重新整理＝回管理員
    await page.reload({ waitUntil: "domcontentloaded" });
    await ready();
    ok(await page.evaluate(() => !machtileViewAsActive() && machtileUiRole() === "admin"), "重新整理回到管理員");
    eq(await page.locator("#machtileViewAsSelect").inputValue(), "admin", "重新整理後選單是管理員");
    eq((await cardCodes(page)).length, 5, "重新整理後五台都在");
    // 登入失效 → 登入頁，再登入是管理員
    await enter("lathe");
    await Promise.all([page.waitForEvent("framenavigated"), page.evaluate(() => { machtileHandleUnauthorized(); })]);
    await page.waitForFunction(() => typeof machtileViewAsActive === "function");
    await ready();   // addInitScript 重新給登入＝重新登入
    ok(await page.evaluate(() => !machtileViewAsActive() && machtileUiRole() === "admin"), "登入失效再登入回到管理員");
    await context.close();
  }

  // ── 寫入全擋、讀取放行 ──
  {
    const { context, page, calls, errors, enter } = await open();
    await page.evaluate(() => { window.__captured = window.fetch; });
    await page.waitForFunction(() => machtileOutboxInstance);
    await enter("lathe");
    calls.length = 0;
    const source = (await Promise.all(["app.js", "assemblyReport.js", "stationReportCore.js", "stationCommandCore.js", "returnClaimCore.js", "switchStepCore.js", "prevStepNotifyCore.js"].map((file) => readFile(path.join(root, file), "utf8")))).join("\n");
    const rpcs = [...new Set([...source.matchAll(/rpc\/([a-z][a-z0-9_]+)/g), ...source.matchAll(/_RPC\s*[:=]\s*["']([a-z0-9_]+)["']/g),
      ...source.matchAll(/(?:hmcDevAnonRpcFetch|machtileFormalQuoteRpc|machtileScheduleRpcWrite)\(\s*["']([a-z0-9_]+)["']/g)].map((match) => match[1]))].filter((name) => !READS.has(name));
    ok(rpcs.length > 30, `列舉到 ${rpcs.length} 支非白名單 rpc`);
    const results = await page.evaluate(async ({ rpcs, fake }) => {
      const out = {};
      const run = async (name, fn) => { try { const value = await fn(); out[name] = value === false ? "blocked" : `SENT ${JSON.stringify(value)}`; } catch (error) { out[name] = error?.code === "PREVIEW_READ_ONLY" || /預覽模式不能送出/.test(error?.message || "") ? "blocked" : `ERR ${error?.message}`; } };
      const write = `${fake}/rest/v1/rpc/machine_upsert`;
      await run("rpc machtile_upsert_station_report_guard_config", () => supabaseFetch("rpc/machtile_upsert_station_report_guard_config", { method: "POST", body: "{}" }));
      for (const rpc of rpcs) await run(`rpc ${rpc}`, () => supabaseFetch(`rpc/${rpc}`, { method: "POST", body: "{}" }));
      for (const method of ["POST", "post", "PATCH", "patch", "PUT", "DELETE", "delete"]) await run(`table ${method}`, () => supabaseFetch("production_reports", { method, body: method.toLowerCase() === "delete" ? undefined : "{}" }));
      await run("rpc 加查詢字串", () => supabaseFetch("rpc/machine_upsert?x=rpc/batch_report_progress", { method: "POST", body: "{}" }));
      await run("HMC 直 fetch", () => hmcDevAnonRpcFetch("save_hmc_worklist_draft", {}));
      await run("報工照片 storage", () => uploadReportFile("r1", { file: new File(["x"], "x.jpg"), kind: "photo", label: "照片" }));
      await run("storage 直 fetch", () => fetch(storageObjectUrl("machtile-cnc-programs", "x.nc"), { method: "POST", body: "x" }));
      await run("Edge Function", () => amCallFunction("am-create-user", {}));
      await run("outbox sender", async () => { const mod = await import("./outbox/sender-supabase.mjs"); return mod.createPostgrestRpcCall({ baseUrl: fake, getHeaders: () => ({}) })("field_report_upsert", {}); });
      await run("先前抓走的 fetch", () => window.__captured(write, { method: "POST", body: "{}" }));
      await run("Request 物件", () => fetch(new Request(write, { method: "POST", body: "{}" })));
      await run("Request＋init 覆寫", () => fetch(new Request(write), { method: "DELETE" }));
      await run("URL 物件", () => fetch(new URL(write), { method: "POST" }));
      await run("別的網域", () => fetch("https://evil.example/rest/v1/rpc/batch_report_progress", { method: "POST" }));
      await run("XHR", () => new Promise((resolve, reject) => { const x = new XMLHttpRequest(); x.open("post", write); x.onload = () => resolve("sent"); x.onerror = () => reject(new Error("net")); x.send("{}"); }));
      await run("sendBeacon", () => navigator.sendBeacon(write, "{}"));
      await run("登出", () => fetch(`${fake}/auth/v1/logout?scope=local`, { method: "POST" }));
      await run("密碼登入", () => fetch(`${fake}/auth/v1/token?grant_type=password`, { method: "POST" }));
      const form = document.createElement("form"); form.method = "post"; form.action = write; document.body.append(form); form.submit(); form.requestSubmit(); form.remove();
      return out;
    }, { rpcs, fake });
    for (const [name, result] of Object.entries(results)) eq(result, "blocked", `擋下 ${name}`);
    await page.waitForTimeout(400);
    eq(calls.filter(isWrite), [], "以上全部真的沒有離開瀏覽器");
    ok(await page.evaluate(() => document.getElementById("toast").textContent === "預覽模式不能送出"), "有提示預覽模式不能送出");

    calls.length = 0;
    await page.evaluate(async (names) => { for (const name of names) await supabaseFetch(`rpc/${name}`, { method: "POST", body: "{}" }).catch(() => {}); await supabaseFetch("machines?select=id"); }, [...READS]);
    eq([...READS].filter((name) => !calls.some((call) => call.startsWith(`POST /rest/v1/rpc/${name}`))), [], "白名單十六支都送得出去");
    ok(calls.some((call) => call.startsWith("GET /rest/v1/machines")), "GET 送得出去");

    calls.length = 0;
    eq(await page.evaluate(() => machtileRefreshSession()), "ok", "預覽中登入 token 可以更新");
    ok(calls.includes("POST /auth/v1/token?grant_type=refresh_token"), "token 更新有送出");
    ok(await page.evaluate(() => machtileViewAsActive() && JSON.parse(sessionStorage.getItem("machtileAuthSession")).refreshToken === "refresh-2"), "新 token 有存下來、仍在預覽");

    // 站別指令被擋：不留「等確認」紀錄（否則離開預覽後會被當成真指令重送），暫存也不動
    const station = await page.evaluate(async () => {
      const before = JSON.stringify({ ...localStorage });
      localStorage.setItem("machtile.probe", "1");
      const result = await machtileStationCmdRunSubmission({ commandUuid: crypto.randomUUID(), commandType: "start", machineCode: "A01",
        fields: { orderNo: "WO-A01", step: 1, partNo: "P" }, recordFields: { orderNo: "WO-A01", step: 1 }, startedAt: Date.now() });
      return { ok: result.ok, retry: result.info?.retry, text: result.info?.text, pending: Object.keys(machtileStationCmd.pending), same: JSON.stringify({ ...localStorage }) === before };
    });
    eq(station, { ok: false, retry: false, text: "送出失敗：預覽模式不能送出", pending: [], same: true }, "開工指令被擋：講清楚沒送、沒有殘留");

    // 換頁會變回可送出的管理員 → 擋
    for (const go of ["location.href='./?view=history'", "window.open('./?x=1')"]) {
      await page.evaluate((code) => { const s = document.createElement("script"); s.textContent = code; document.body.append(s); }, go);
      await page.waitForTimeout(300);
    }
    await page.evaluate(() => { const a = document.createElement("a"); a.href = "./?x=2"; a.target = "_blank"; a.id = "newTab"; a.textContent = "x"; a.style.cssText = "position:fixed;top:200px;left:0;z-index:99999"; document.body.append(a); });
    await page.locator("#newTab").click();
    await page.waitForTimeout(300);
    ok(page.url() === `${base}/` && context.pages().length === 1 && await page.evaluate(() => machtileViewAsActive()), "預覽中不會被換頁帶離預覽");
    eq(errors, [], "寫入被擋沒有造成未處理的畫面錯誤");
    await context.close();
  }

  // ── outbox／暫存佇列進出預覽完整保留 ──
  {
    const { context, page, calls, ready, enter } = await open();
    await page.waitForFunction(() => machtileOutboxInstance);
    await page.evaluate(() => localStorage.setItem("machtile.stationCmdDailyStart.v1", JSON.stringify({ keep: { machineCode: "A01", createdAt: Date.now() } })));
    await enter("mill");
    const snapshot = () => page.evaluate(async () => {
      const { createIdbStore } = await import("./outbox/outbox-store-idb.mjs");
      return (await createIdbStore().all()).sort((a, b) => a.report_uuid.localeCompare(b.report_uuid));
    });
    // 繞過 app 直接放進同一個 IndexedDB＝「進預覽前就在排隊、現在到期該送」的真報工
    await page.evaluate(async ([pending, failed]) => {
      const { createIdbStore } = await import("./outbox/outbox-store-idb.mjs");
      const row = (report_uuid, status, extra) => ({ report_uuid, payload: { report_uuid, work_order_id: "w", process_id: "p", completed_qty: 3, defect_qty: 0 }, status, attempts: 2, created_at: 1, updated_at: 1, next_attempt_at: 1, last_error: "old", report_id: null, ...extra });
      const store = createIdbStore();
      await store.put(row(pending, "pending"));
      await store.put(row(failed, "failed", { next_attempt_at: null }));
    }, [id(901), id(902)]);
    const before = await snapshot();
    eq(before.length, 2, "佇列裡有一筆待送、一筆失敗");
    calls.length = 0;
    await page.evaluate(async () => { for (let i = 0; i < 5; i += 1) { window.dispatchEvent(new Event("online")); await machtileOutboxInstance.outbox.flush().catch(() => {}); } });
    await page.waitForTimeout(500);
    eq(await snapshot(), before, "預覽中 online／flush 後佇列一字不變（沒標失敗、沒丟、沒累計重試）");
    const attempts = await page.evaluate(async (failed) => {
      const tries = [
        () => machtileOutboxInstance.submitter.submit({ work_order_id: "w", process_id: "p", completed_qty: 9, defect_qty: 0 }, { operators: [] }),
        () => machtileOutboxInstance.outbox.enqueue({ completed_qty: 9 }),
        () => machtileOutboxInstance.outbox.requeue(failed),
        () => submitReport(9, 0, "x", "noon", { order: { ...state.workOrders[0] }, reportPayload: {}, operators: [], noFiles: true }),
      ];
      return Promise.all(tries.map((fn) => fn().then(() => "accepted", () => "blocked")));
    }, id(902));
    eq(attempts, ["blocked", "blocked", "blocked", "blocked"], "預覽中不能新增或重排 outbox");
    eq(await snapshot(), before, "預覽中沒有新報工進佇列");
    eq(calls.filter(isWrite), [], "預覽中佇列沒有送出任何請求");
    // 待在原頁等超過一輪 30 秒自動重送
    await page.evaluate(() => { for (let i = 1; i < 10; i += 1) window.dispatchEvent(new Event("focus")); });
    if (process.env.VIEWAS_SLOW !== "0") { await page.waitForTimeout(31000); eq(await snapshot(), before, "30 秒自動重送也不動佇列"); }
    eq(calls.filter(isWrite), [], "離開前仍沒有任何寫入");

    calls.length = 0;
    await Promise.all([page.waitForEvent("framenavigated"), page.locator("[data-exit-operator-preview]").click()]);
    await page.waitForFunction(() => typeof machtileViewAsActive === "function");
    await ready();
    ok(await page.evaluate(() => !machtileViewAsActive()), "按回到管理員離開預覽");
    eq(await cardCodes(page), ["A01", "B03", "F01", "G01", "H01"], "回管理員後重載全部機台，不殘留銑床課");
    await page.waitForFunction(async (key) => { const { createIdbStore } = await import("./outbox/outbox-store-idb.mjs"); return (await createIdbStore().get(key))?.status === "sent"; }, id(901));
    eq(calls.filter((call) => call.includes("field_report_upsert")).length, 1, "離開預覽後待送那筆照常送出一次");
    const after = (await snapshot()).find((row) => row.report_uuid === id(902));
    eq(after, before[1], "失敗那筆原樣保留");
    ok((await page.evaluate(() => localStorage.getItem("machtile.stationCmdDailyStart.v1"))).includes("keep"), "開工補報佇列原樣保留");
    await page.evaluate(() => supabaseFetch("rpc/machine_upsert", { method: "POST", body: "{}" }));
    ok(calls.some((call) => call.startsWith("POST /rest/v1/rpc/machine_upsert")), "回管理員後寫入恢復");
    await context.close();
  }

  // ── 進預覽當下還有寫入沒完成：不中斷、等它做完 ──
  {
    const { context, page, calls, hold } = await open();
    hold.path = "/rest/v1/rpc/machine_upsert";
    await page.evaluate(() => { window.__write = supabaseFetch("rpc/machine_upsert", { method: "POST", body: "{}" }); });
    await page.waitForTimeout(300);
    await page.locator("#machtileViewAsSelect").selectOption("lathe");
    await page.waitForTimeout(600);
    ok(await page.evaluate(() => !machtileViewAsActive()), "寫入還在送：先不進預覽");
    hold.release();
    hold.path = "";
    eq(await page.evaluate(() => window.__write), { action: "created" }, "原本的寫入正常完成");
    await page.waitForFunction(() => machtileViewAsActive(), null, { timeout: 20000 });
    eq(calls.filter((call) => call.includes("machine_upsert")).length, 1, "寫入只送一次，之後才進預覽");
    await context.close();
  }
  {
    const { context, page } = await open();
    await page.evaluate(() => document.body.insertAdjacentHTML("beforeend", '<div role="dialog" id="fakeDialog" style="position:fixed;bottom:0">表單</div>'));
    eq(await page.evaluate(() => machtileEnterViewAs("lathe")), false, "有視窗開著時不切換");
    await page.evaluate(() => document.getElementById("fakeDialog").remove());
    eq(await page.evaluate(() => machtileEnterViewAs("lathe")), true, "關掉視窗就能切換");
    await context.close();
  }

  // ── 非管理員 ──
  for (const role of ["operator", "planner", "manager"]) {
    const { context, page, calls } = await open({ role });
    eq(await page.locator("#machtileViewAs").count(), 0, `${role}: 看不到視角選單`);
    eq(await page.locator("[data-machine-add]").count(), 0, `${role}: 沒有新增機台卡`);
    const result = await page.evaluate(async () => {
      const direct = await machtileEnterViewAs("lathe");
      machtileSyncViewAsUi();
      await new Promise((resolve) => setTimeout(resolve, 200));
      return [direct, machtileViewAsActive(), MachTileViewAs.enter("lathe", machtileActualRole()), document.getElementById("operatorPreviewBanner").hidden];
    });
    eq(result, [false, false, false, true], `${role}: 硬改畫面也無法啟用`);
    await page.evaluate(() => fetch(`${config.supabaseUrl}/rest/v1/rpc/machine_upsert`, { method: "POST", body: "{}" }));
    ok(calls.some((call) => call.startsWith("POST /rest/v1/rpc/machine_upsert")), `${role}: 平常寫入不受影響`);
    await context.close();
  }

  // ── 2026-12-10：作業員的常用工具列真的打得開（真作業員＋預覽視角；現場電視帳號＝operator） ──
  for (const [width, tag] of [[1280, "desktop"], [390, "mobile"]]) {
    for (const mode of ["real", "preview"]) {
      const { context, page, calls, errors, enter } = await open(mode === "real" ? { role: "operator", dept: { all_departments: false, department_codes: ["LATHE"] }, width } : { width });
      if (mode === "preview") await enter("lathe");
      const drawerEntries = () => page.evaluate(() => [...document.querySelectorAll("[data-open-admin-drawer], #adminDrawerBtn")].filter((n) => n.getClientRects().length > 0).length);
      eq(await drawerEntries(), 0, `${tag} ${mode}: 沒有任何「管理」入口`);
      await page.locator('[data-op-quick="history"]').click();
      ok(await page.locator("#historyView.is-active").count() === 1, `${tag} ${mode}: 紀錄查詢打得開`);
      await page.locator('[data-op-quick="reports"]').click();
      ok(await page.locator("#reportsView.is-active").count() === 1, `${tag} ${mode}: 營運分析打得開`);
      await page.locator('[data-op-quick="tv"]').click();
      await page.waitForFunction(() => document.body.classList.contains("tv-mode") && new URLSearchParams(location.search).get("view") === "tv");
      ok(true, `${tag} ${mode}: 現場電視打得開（網址 ?view=tv）`);
      eq(errors, [], `${tag} ${mode}: 沒有 JS 錯誤`);
      eq(calls.filter((call) => /^OTHER/.test(call)).length, 0, `${tag} ${mode}: 沒有對外請求`);
      await context.close();
    }
  }
  // 深連結不受影響：作業員直接開 ?view=tv／?view=history 照常
  for (const [q, check] of [["view=tv", () => document.body.classList.contains("tv-mode")], ["view=history", () => document.getElementById("historyView")?.classList.contains("is-active")]]) {
    const { context, page } = await open({ role: "operator", dept: { all_departments: false, department_codes: ["LATHE"] }, query: q });
    await page.waitForFunction(check, null, { timeout: 15000 }).catch(() => {});
    ok(await page.evaluate(check), `作業員直接網址 ?${q} 照舊能進`);
    await context.close();
  }

  // ── 手機 ──
  {
    const { context, page, enter } = await open({ width: 390 });
    ok(await page.locator("#machtileViewAsSelect").isVisible(), "手機：管理員看得到選單");
    ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), "手機：選單沒有把頁面撐寬");
    await enter("lathe");
    ok(await page.locator("[data-exit-operator-preview]").isVisible(), "手機：橫幅看得到");
    if (process.env.MACHTILE_SCREENSHOT_DIR) await page.screenshot({ path: path.join(process.env.MACHTILE_SCREENSHOT_DIR, "view-as-mobile.png") });
    await context.close();
  }

  // ── 2026-12-10：車床／銑床課看不到「組裝報工」鈕（owner 12/10 定案：真作業員與作業員預覽視角都隱藏「管理」選單，常用四項改放外面工具列） ──
  {
    const menuVisible = (page) => page.evaluate(() => [document.getElementById("adminDrawerBtn"), ...document.querySelectorAll("[data-open-admin-drawer]")]
      .some((node) => node.getClientRects().length > 0));
    const quickVisible = (page) => page.evaluate(() => { const nav = document.getElementById("operatorQuickNav"); return Boolean(nav) && nav.getClientRects().length > 0 && !nav.hidden; });
    const asmShown = (page) => page.evaluate(() => [...document.querySelectorAll("[data-assembly-entry]")].some((node) => node.getClientRects().length > 0));
    const shotDir = process.env.MACHTILE_SCREENSHOT_DIR;
    const shoot = async (page, name) => { if (shotDir) { await mkdir(shotDir, { recursive: true }); await page.screenshot({ path: path.join(shotDir, name) }); } };
    for (const [width, tag] of [[1280, "desktop"], [390, "mobile"]]) {
      for (const [role, dept, label, menu, asm] of [
        ["operator", { all_departments: false, department_codes: ["LATHE"] }, "operator-lathe", false, false],
        ["operator", { all_departments: false, department_codes: ["MILL"] }, "operator-mill", false, false],
        ["operator", { all_departments: false, department_codes: ["ASSEMBLY"] }, "operator-assembly", false, true],
        ["operator", { all_departments: false, department_codes: ["LATHE", "ASSEMBLY"] }, "operator-multi-asm", false, true],
        ["operator", { all_departments: true, department_codes: ["LATHE", "MILL"] }, "operator-nodata", false, true],
        ["planner", { all_departments: true, department_codes: ["LATHE", "MILL"] }, "planner", true, true],
        ["manager", { all_departments: true, department_codes: ["LATHE", "MILL"] }, "manager", true, true],
        ["admin", { all_departments: true, department_codes: ["LATHE", "MILL"] }, "admin", true, true],
      ]) {
        const { context, page, calls } = await open({ role, dept, width });
        await page.waitForFunction(() => document.querySelector("[data-assembly-entry]"));
        eq(await menuVisible(page), menu, `${tag} ${label}: 管理選單 ${menu ? "看得到" : "看不到"}`);
        eq(await asmShown(page), asm, `${tag} ${label}: 組裝報工鈕 ${asm ? "看得到" : "看不到"}`);
        if (!menu) eq(await page.evaluate(() => { machtileToggleAdminDrawer(true); return document.getElementById("adminDrawer").hidden; }), true, `${tag} ${label}: 硬開抽屜也開不了`);
        eq(await quickVisible(page), !menu, `${tag} ${label}: 常用工具列 ${!menu ? "看得到" : "看不到"}`);
        if (!menu) {
          eq(await page.locator("#operatorQuickNav [data-op-quick]").evaluateAll((nodes) => nodes.map((n) => n.dataset.opQuick + ":" + (n.getClientRects().length > 0 && n.getBoundingClientRect().height >= 40))),
            ["history:true", "tv:true", "reports:true", "guide:true"], `${tag} ${label}: 四個入口都點得到`);
        }
        ok(await page.locator("#machtileLanguageSelect").isVisible(), `${tag} ${label}: 語言選單照常`);
        await shoot(page, `${tag}-${label}.png`);
        eq(calls.filter((call) => /^OTHER/.test(call)).length, 0, `${tag} ${label}: 沒有對外請求`);
        await context.close();
      }
    }
    // 管理員預覽：作業員視角藏管理、返回管理員永遠可用；組裝鈕跟視角
    for (const [width, tag] of [[1280, "desktop"], [390, "mobile"]]) {
      const { context, page, enter } = await open({ width });
      for (const [key, menu, asm] of [["lathe", false, false], ["mill", false, false], ["assembly", false, true], ["planner", true, true]]) {
        await enter(key);
        eq(await menuVisible(page), menu, `${tag} 預覽 ${key}: 管理選單 ${menu}`);
        eq(await quickVisible(page), !menu, `${tag} 預覽 ${key}: 常用工具列 ${!menu}`);
        eq(await asmShown(page), asm, `${tag} 預覽 ${key}: 組裝報工鈕 ${asm}`);
        ok(await page.locator("#machtileViewAsSelect").isVisible(), `${tag} 預覽 ${key}: 切換視角選單永遠可用`);
        ok(await page.locator("[data-exit-operator-preview]").isVisible(), `${tag} 預覽 ${key}: 返回管理員鈕可用`);
        await shoot(page, `${tag}-preview-${key}.png`);
      }
      await page.locator("[data-exit-operator-preview]").click();
      await page.waitForFunction(() => typeof MachTileViewAs !== "undefined" && !MachTileViewAs.active() && document.getElementById("dataSourceLabel")?.textContent.includes("Supabase 已連線"));
      await page.waitForFunction(() => document.getElementById("dataSourceLabel")?.textContent.includes("Supabase 已連線") && state.machines.length > 0);
      ok(await menuVisible(page), `${tag}: 返回管理員後管理選單回來`);
      ok(await asmShown(page), `${tag}: 返回管理員後組裝報工鈕在`);
      await context.close();
    }
  }
  console.log(`RESULT ${checks} PASS, 0 FAIL`);
} finally {
  await browser.close();
  server.close();
}
