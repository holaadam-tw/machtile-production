// B 機「現在做哪張單」的有效期（stickyCardPickMachines）：手動選的單什麼時候作廢、作廢後選好前不能寫入。
// 真 config.js（只換連線目標）＋有狀態假後端，完全不連正式站。每個情境都驗「沒選前 0 筆、選了就報到那張」。
// 跑法：設 MACHTILE_PLAYWRIGHT_MODULE 後 node cardPickExpiry.browser.test.mjs [情境關鍵字]
import assert from "node:assert/strict"; import fs from "node:fs"; import path from "node:path"; import { fileURLToPath, pathToFileURL } from "node:url";
const appDir = path.dirname(fileURLToPath(import.meta.url)), mode = "expiry", ALL = ["A01", "B01", "B02", "B03", "B04", "B05", "B06", "B07"];
const shots = process.env.MACHTILE_SCREENSHOT_DIR || path.join(appDir, ".e2e-out", "sticky-pick"); fs.mkdirSync(shots, { recursive: true });
const pw = await import(pathToFileURL(process.env.MACHTILE_PLAYWRIGHT_MODULE).href);
const browser = await (pw.chromium || pw.default.chromium).launch({ headless: true });
const types = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json" };
const FAKE = "https://qa-fake-supabase.test", T = "11111111-1111-4111-8111-111111111111";
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const user = { id: id(901), name: "qa-bot 演練員", legacy_user_id: "QA-0001" };
const b64 = (v) => Buffer.from(JSON.stringify(v)).toString("base64url");
const token = `${b64({ alg: "HS256" })}.${b64({ sub: id(801), exp: Math.floor(Date.now() / 1000) + 7200, app_metadata: { tenant_id: T, role: "operator" } })}.sig`;
const SEED = Object.fromEntries(ALL.map((c) => [c, /^B0[12]$/.test(c) ? [`QA-${c}-1`, `QA-${c}-2`, `QA-${c}-3`] : [`QA-${c}-1`, `QA-${c}-2`]]));
function makeBackend() {
  const be = { net: "", upsertDown: false, stationStartReads: 0, stationStartDown: false }; let n = 0; const orders = [], cmds = new Map(), log = [], appRecords = [], other = [], history = [], today = [];
  for (const [code, parts] of Object.entries(SEED)) parts.forEach((part, i) => { n += 1; orders.push({ n, machine: code, wo: `XX01202612${code[0] === "A" ? 9 : 0}${code[2]}000${i + 1}`, sn: 2, planned: 40 + i * 10, reported: 0, fail: 0, part, mii: `MII-${code}-${i}`, sim: `SIM${code}${i}`, status: "pending", off: false, started: null }); });
  const now = () => new Date().toISOString(), live = () => orders.filter((o) => !o.off), find = (b) => live().find((o) => o.wo === b.p_expected_order_no && o.sn === Number(b.p_expected_index_sn) && o.machine === b.p_machine_code);
  const machine = (code) => { const r = live().filter((o) => o.machine === code); return { id: id(200 + ALL.indexOf(code)), machine_code: code, machine_name: code, machine_type: /^B0[12]$/.test(code) ? "HMC 臥式加工中心" : /^A/.test(code) ? "車床" : "銑床", department_name: /^A/.test(code) ? "車床課" : "銑床課", status: r.some((o) => o.status === "running") ? "running" : "idle", display_order: ALL.indexOf(code) + 1 }; };
  const proc = (o) => ({ id: id(300 + o.n), tenant_id: T, legacy_index_sn: o.sn, process_order: o.sn, process_name: `加工${o.sn}`, process_type: "cnc", status: o.status, off_station_at: o.off ? now() : null, qty_completed: o.reported, qty_defect: o.fail, queue_order: o.queue ?? null, actual_start_at: o.started, manufacture_ii_id: o.mii, simulation_id: o.sim, work_order_id: id(100 + o.n),
    work_orders: { id: id(100 + o.n), work_order_no: o.wo, part_no: o.part, part_name: `演練件 ${o.part}`, quantity: o.planned, due_date: "2026-12-30", status: "in_progress", legacy_mes_source: null, external_ref: null }, machines: machine(o.machine) });
  function apply(b, rpc) { // 工廠端：認不出單就退、不會亂套
    const o = find(b), type = b.p_command_type || "report", row = { id: id(9000 + cmds.size), command_uuid: b.p_command_uuid, command_type: b.p_preview ? "report_preview" : type, machine_code: b.p_machine_code, expected_order_no: b.p_expected_order_no, expected_index_sn: b.p_expected_index_sn, expected_part_no: b.p_expected_part_no, manufacture_ii_id: b.p_manufacture_ii_id, expected_simulation_id: b.p_expected_simulation_id, status: "applied", requested_at: now(), claimed_at: now(), applied_at: now(), reject_code: null, reject_message: null, legacy_snapshot: {} };
    cmds.set(b.p_command_uuid, row);
    if (type === "claim_next") {
      const prev = orders.find((x) => x.wo === b.p_expected_order_no && x.pool === b.p_pool_item_id);
      if (!prev) return Object.assign(row, { status: "rejected", reject_code: "ORDER_MISMATCH", reject_message: JSON.stringify(b) });
      n += 1; orders.push({ ...prev, n, sn: prev.sn + 1, reported: 0, fail: 0, mii: `${prev.mii}-n`, sim: `${prev.sim}N`, status: "pending", off: false, started: null, pool: null });
      row.legacy_snapshot = { claim_next: { pool_item_id: b.p_pool_item_id, machine_code: prev.machine, order_no: prev.wo, index_sn: prev.sn + 1, claimed: true, can_start: true, manufacture_ii_id: `${prev.mii}-n` } }; return row;
    }
    if (!o || (b.p_manufacture_ii_id && b.p_manufacture_ii_id !== o.mii)) return Object.assign(row, { status: "rejected", reject_code: "ORDER_MISMATCH", reject_message: "單不對" });
    if (b.p_preview) return Object.assign(row, { status: "previewed", preview_result: { status: "previewed", allowed: true, hard: false, guard_code: "", available: 9999, shown_at: now(), legacy_snapshot: { report: { guard: { code: "", hard: false, message: "", Details: { available: 9999 } } } } } });
    if (type === "start") { o.status = "running"; o.started ||= now(); } else if (type === "stop") o.status = "paused";
    else if (type === "report") { o.reported += Number(b.p_good_qty); o.fail += Number(b.p_fail_qty || 0); }
    else if (type === "close") { o.off = true; o.status = "completed"; o.pool = id(6000 + o.n); row.legacy_snapshot = { next_step: { case: "same_class_here", next_index_sn: o.sn + 1, next_name: `加工${o.sn + 1}`, class_name: "銑床", can_claim_here: true, pool_item_id: o.pool, available_qty: o.reported, plan_qty: o.planned } }; }
    if (["start", "stop"].includes(type)) history.push(row); return row;
  }
  Object.assign(be, { orders, log, appRecords, other, live, history });
  be.handle = async (route) => {
    const req = route.request(), u = new URL(req.url()), p = u.pathname.replace("/rest/v1", ""), q = decodeURIComponent(u.search), json = (b) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(b) });
    const body = req.method() === "POST" ? JSON.parse(req.postData() || "{}") : {};
    if (p.startsWith("/auth/")) return json({ id: id(801) });
    if (p === "/rpc/machine_department_context") return json({ tenant_id: T, role: "operator", is_bridge: false, all_departments: true, department_codes: ["MILL"] });
    if (p === "/rpc/machtile_get_station_report_guard_config") return json({ factory_synced: true, machine_code: body.p_machine_code, report_enabled: true, report_enabled_machines: { [body.p_machine_code]: true }, fail_reason_codes: ["尺寸不良", "其他"] });
    if (p === "/rpc/hmc_pallet_doing_read") return json({ machine_code: body.p_machine_code || "B01", require_planner_confirm: true, pending_unmerged_count: 0, pending_no_order: [], worklists: [], pallets: [] });
    if (p === "/rpc/machtile_submit_station_command" || p === "/rpc/machtile_submit_station_report") { if (!body.p_preview) log.push({ rpc: p.slice(5), ...body }); if (!body.p_preview && be.net === "down") { return route.abort("internetdisconnected"); } return json(apply(body)); }
    if (p === "/rpc/field_report_upsert") { if (be.upsertDown) return route.abort("internetdisconnected"); appRecords.push(body.p_payload); if (body.p_payload?.process_id) today.unshift({ ...body.p_payload, operator_ids: [user.id], created_at: now() }); return json({ inserted: true, report_id: id(7000 + appRecords.length) }); }
    if (p === "/station_commands") { const m = q.match(/command_uuid=eq\.([0-9a-f-]+)/); if (m) return json(cmds.has(m[1]) ? [cmds.get(m[1])] : []);
      if (q.includes("command_type=in.(start)")) { be.stationStartReads += 1; if (be.stationStartDown) return route.abort("internetdisconnected"); }
      if (/select=machine_code,command_type/.test(q) || q.includes("command_type=in.(start,stop)")) return json(history); return json([]); }
    if (p === "/v_work_order_cards") return json(live().map((o) => ({ id: id(100 + o.n), tenant_id: T, work_order_no: o.wo, part_no: o.part, part_name: `演練件 ${o.part}`, quantity: o.planned, due_date: "2026-12-30", priority: "normal", work_order_status: "in_progress", current_process_id: id(300 + o.n), current_process_name: `加工${o.sn}`, current_process_status: o.status, machine_name: o.machine, qty_completed: o.reported, qty_defect: o.fail, progress_percent: 0, last_report_at: null, current_process_off_station: false })));
    if (p === "/v_machine_management_cards") return json(ALL.map(machine));
    if (p === "/app_users") return json([user]);
    if (p === "/work_order_processes") {
      const eq = q.match(/[?&]id=eq\.([0-9a-f-]+)/), inn = q.match(/[?&]id=in\.\(([^)]*)\)/), st = q.match(/[?&]status=in\.\(([^)]*)\)/), w = q.match(/work_order_id=eq\.([0-9a-f-]+)/);
      let rows = orders; if (eq) rows = rows.filter((o) => id(300 + o.n) === eq[1]); else if (inn) rows = rows.filter((o) => inn[1].includes(id(300 + o.n))); else if (w) rows = rows.filter((o) => id(100 + o.n) === w[1]); else rows = live();
      if (st) rows = rows.filter((o) => st[1].split(",").includes(o.status)); return json(rows.map(proc));
    }
    if (p === "/rpc/batch_report_progress") return json(live().map((o) => ({ process_id: id(300 + o.n), legacy_output: o.reported, legacy_fail: o.fail, last_report_at: o.lastReport || null, actual_start_at: o.started })));
    if (p === "/legacy_station_progress") return json(live().map((o) => ({ machine_code: o.machine, process_order: o.sn, legacy_output: o.reported, legacy_fail: o.fail, work_order_no: o.wo, legacy_updated_at: now(), legacy_snapshot_at: now() })));
    if (p === "/production_reports" && req.method() === "GET") return json(today);
    if (!["GET", "HEAD", "OPTIONS"].includes(req.method()) && !/takeover_candidates|held_pool|snapshot|_list|preview/.test(p)) other.push(p);
    return json([]);
  };
  return be;
}
const pageErrors = [];
async function open(prepare, cfg = {}) {
  const be = makeBackend(); for (const o of be.live()) { o.status = "running"; o.started = "2026-12-01T00:00:00Z"; } prepare?.(be); const context = await browser.newContext({ serviceWorkers: "block", viewport: { width: 900, height: 1200 }, timezoneId: "Asia/Taipei", locale: "zh-TW" }); context.setDefaultTimeout(20000);
  await context.addInitScript((t) => { if (location.hostname === "app.machtile.com") sessionStorage.setItem("machtileAuthSession", JSON.stringify({ version: 1, accessToken: t, refreshToken: "", mode: "session", createdAt: Date.now(), expiresAt: Date.now() + 7200000 })); }, token);
  const over = { supabaseUrl: FAKE, supabaseAnonKey: "test", tenantId: T, disableServiceWorker: true, hmcAllOrdersMachines: [], takeoverMachines: ["A01", "A02", "A03", "A04", "A05"], ...cfg };
  await context.route("**/*", (route) => {
    const u = new URL(route.request().url()); if (u.origin === FAKE) return be.handle(route);
    const name = u.pathname === "/" ? "index.html" : u.pathname.slice(1), f = path.resolve(appDir, name);
    if (u.hostname !== "app.machtile.com" || !f.startsWith(appDir) || !fs.existsSync(f)) return route.abort();
    let b = fs.readFileSync(f); if (name === "config.js") b = `${b}\n;for(const k of ["stationCommandMachines","finishCloseMachines","shortCompletionMachines","closeShortGuardMachines","standardFinishFlowMachines","pausedResumeMachines","stickyCardPickMachines","stationReportMachines"])window.MACHTILE_CONFIG[k]=[...new Set([...window.MACHTILE_CONFIG[k],"B01","B02"])];Object.assign(window.MACHTILE_CONFIG,${JSON.stringify(over)});`;
    return route.fulfill({ status: 200, contentType: `${types[path.extname(f)] || "application/octet-stream"}; charset=utf-8`, body: b });
  });
  const page = await context.newPage(); page.on("pageerror", (e) => pageErrors.push(e.message)); page.on("dialog", (d) => { console.log("DIALOG", d.message()); d.accept(); });
  const load = async () => { await page.goto("https://app.machtile.com/", { waitUntil: "domcontentloaded" }); await page.waitForFunction(() => document.getElementById("dataSourceLabel")?.textContent.includes("Supabase 已連線"), null, { timeout: 60000 }); await page.waitForTimeout(2000); };
    await load(); return { page, be, load, close: () => context.close() };
}
const squash = (s) => String(s || "").replace(/\s+/g, " ").trim();
const cardOf = (page, code) => page.locator("article.machine-tile-card").filter({ has: page.getByRole("heading", { name: new RegExp(`^${code}(?:\\s|$)`) }) }).first();
async function hold(page, code) { await page.waitForTimeout(400); const b = page.locator(`[data-station-report-confirm="${code}"]`).first(); if (!(await b.isVisible().catch(() => false))) return false; await b.dispatchEvent("pointerdown", { button: 0, pointerId: 1, isPrimary: true }); await page.waitForTimeout(1300); await b.dispatchEvent("pointerup", { button: 0, pointerId: 1 }).catch(() => {}); return true; }
async function until(page, fn, label, ms = 25000) { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return; await page.waitForTimeout(250); } await page.screenshot({ path: path.join(shots, `FAIL-${label.replace(/[^\w一-龥-]/g, "_")}.png`), fullPage: false }); throw new Error(`等不到：${label}`); }
const shown = async (page, code) => ((await cardOf(page, code).innerText()).match(/XX01\d+/) || [])[0];
const id3 = (o) => id(300 + o.n), mineOf = (be, code) => be.live().filter((o) => o.machine === code), later = (ms = 0) => new Date(Date.now() + ms).toISOString();
const panel = (page, code) => cardOf(page, code).locator("[data-card-pick-missing]");
const ENABLED = ".machine-report-button:enabled, .machine-finish-button:enabled, [data-station-cmd]:enabled";
const choose = async (page, code, o) => { await panel(page, code).locator(`[data-card-pick-key="${id3(o)}"]`).click(); await page.waitForTimeout(500); assert.equal(await shown(page, code), o.wo, "選好就是那張"); };
const switchTo = async (page, code, o) => { await page.evaluate(([c, k]) => machtileSetCardPick(c, k), [code, id3(o)]); await page.waitForTimeout(400); assert.equal(await shown(page, code), o.wo); };
// 選好前：沒有一顆會寫入的鍵能按；QR、直接呼叫、批次頁都擋；0 筆
async function locked(s, code, reason, label) {
  const { page, be } = s, at = be.log.length, rec = be.appRecords.length;
  assert.equal(await panel(page, code).count(), 1, `${label}：要請人選`);
  const text = squash(await panel(page, code).innerText()); assert.match(text, reason, `${label}：原因寫清楚`);
  assert.ok(await panel(page, code).locator("strong").first().evaluate((e) => parseFloat(getComputedStyle(e).fontSize)) >= 20, "原因是大字");
  assert.equal(await cardOf(page, code).locator(ENABLED).count(), 0, `${label}：選好前不能按`);
  for (const type of ["noon", "finish", "dailyStart", "abnormal"]) { await page.evaluate(([c, t]) => (t === "finish" ? openFinishReport("", { machine: c }) : openReport("", { machine: c, reportType: t })), [code, type]); assert.equal(await page.locator("#reportSheet.is-open, #finishSheet.is-open").count(), 0, `${label}：${type} 擋住`); }
  for (const type of ["start", "stop"]) { await page.evaluate(([t, c]) => machtileStationCmdOpen(t, c), [type, code]); await page.waitForTimeout(150); assert.equal(await page.locator("#machtileStationCmdSheet [data-station-cmd-confirm]:visible").count(), 0, `${label}：${type} 擋住`); }
  const wo = mineOf(be, code)[0].wo; await page.evaluate(([w]) => openReport(w, { reportType: "noon" }), [wo]); assert.equal(await page.locator("#reportSheet.is-open").count(), 0, `${label}：從工單進來也擋`);
  assert.equal(await page.evaluate((c) => machtileBatchSelectedOrder(c), code), null, "批次頁不拿別張當預設");
  assert.equal(be.log.length, at); assert.equal(be.appRecords.length, rec); await cardOf(page, code).screenshot({ path: path.join(shots, `${code}-${label}.png`) });
}
async function fill(s, o, add) { const { page } = s; await cardOf(page, o.machine).locator(".machine-report-button").click(); await page.waitForTimeout(1500); await page.locator("#completedQty").fill(String(o.reported + o.fail + add)); await page.waitForTimeout(1200); }
async function send(s, code, done, ms = 30000) { const { page } = s; await page.locator("#reportForm .submit-report").first().click(); const t = Date.now(); while (Date.now() - t < ms) { if (await done()) return true; await hold(page, code); await page.waitForTimeout(250); } return false; }
async function report(s, o, add) {
  const { page, be } = s, at = be.log.length; await fill(s, o, add); assert.ok(await send(s, o.machine, () => be.log.length > at), "送得出去"); await page.waitForTimeout(2500);
  assert.equal(be.log.length, at + 1, "只有一筆"); const b = be.log.at(-1); assert.deepEqual([b.p_machine_code, b.p_expected_order_no, Number(b.p_expected_index_sn), Number(b.p_good_qty)], [o.machine, o.wo, o.sn, add], "報到選的那張"); o.lastReport = later();
  await page.evaluate(() => closeReport()).catch(() => {}); await page.waitForTimeout(300);
}
const reload = async (page) => { await page.evaluate(async () => { await loadFromSupabase(); renderAll(); await machtileBackgroundLoadPromise; }); await page.waitForTimeout(500); };
const waitAutoRefresh = async (page, previous) => until(page, () => page.evaluate((old) => MachTileDataRefresh.state.lastSuccessAt > old, previous), "automatic refresh", 45000);
const B = ["B01", "B02", "B03", "B04", "B05", "B06", "B07"];
const cases = {
  "r7 automatic refresh invalidates sticky picks and preserves open input": async () => {
    const s = await open(null, { autoDataRefreshMs: 4000 }), { page, be } = s;
    try {
      const auto = async (mutate) => { const previous = await page.evaluate(() => MachTileDataRefresh.state.lastSuccessAt); mutate(); await waitAutoRefresh(page, previous); await page.waitForTimeout(500); };
      const [b01a, b01b] = mineOf(be, "B01"); await switchTo(page, "B01", b01a); await auto(() => { b01b.lastReport = later(1000); }); await locked(s, "B01", /B01/, "auto other report");
      const [b03a, b03b] = mineOf(be, "B03"); await switchTo(page, "B03", b03a); await auto(() => { be.history.push({ machine_code: "B03", command_type: "start", status: "applied", expected_order_no: b03b.wo, expected_index_sn: b03b.sn, applied_at: later(1000) }); }); await locked(s, "B03", /B03/, "auto other start");
      const startsBeforeFailure = await page.evaluate(() => state.dailyStationStartRows.filter((row) => row.command_type === "start").length); be.stationStartDown = true; await auto(() => {}); assert.equal(await page.evaluate(() => state.dailyStationStartRows.filter((row) => row.command_type === "start").length), startsBeforeFailure, "failed start refresh preserves old rows"); be.stationStartDown = false;
      await choose(page, "B03", b03a); await report(s, b03a, 2); const previousOwn = await page.evaluate(() => MachTileDataRefresh.state.lastSuccessAt); await waitAutoRefresh(page, previousOwn); assert.equal(await panel(page, "B03").count(), 0, "own report must not invalidate");
      const [b04a, b04b] = mineOf(be, "B04"); await switchTo(page, "B04", b04a); await fill(s, b04a, 7); await auto(() => { b04b.lastReport = later(1000); }); assert.equal(await page.locator("#reportSheet.is-open").count(), 1, "refresh keeps report sheet open"); assert.equal(await page.locator("#completedQty").inputValue(), String(b04a.reported + b04a.fail + 7), "refresh keeps typed quantity"); assert.equal(await send(s, "B04", () => be.log.some((x) => x.p_machine_code === "B04"), 5000), false, "stale open sheet sends zero rows"); assert.equal(be.log.filter((x) => x.p_machine_code === "B04").length, 0);
      const b07 = mineOf(be, "B07"); b07[1].off = true; await reload(page); const one = b07[0]; const beforeSingle = await page.evaluate(() => MachTileDataRefresh.state.lastSuccessAt); one.lastReport = later(1000); await waitAutoRefresh(page, beforeSingle); assert.equal(await panel(page, "B07").count(), 0, "single card remains usable");
      const [a01a, a01b] = mineOf(be, "A01"); await switchTo(page, "A01", a01a); const beforeA = await page.evaluate(() => MachTileDataRefresh.state.lastSuccessAt); a01b.lastReport = later(1000); await waitAutoRefresh(page, beforeA); assert.equal(await panel(page, "A01").count(), 0); assert.equal(await shown(page, "A01"), a01a.wo);
    } finally { await s.close(); }
  },
  "r7 A-only automatic refresh adds no start-history request": async () => {
    const s = await open(null, { autoDataRefreshMs: 4000, stickyCardPickMachines: ["A01"] });
    try { const before = await s.page.evaluate(() => MachTileDataRefresh.state.lastSuccessAt); const reads = s.be.stationStartReads; await waitAutoRefresh(s.page, before); assert.equal(s.be.stationStartReads, reads); } finally { await s.close(); }
  },
  "r9 A01 open report keeps r4 busy behavior": async () => {
    const s = await open(null, { autoDataRefreshMs: 4000 }), { page, be } = s;
    try {
      const [a01] = mineOf(be, "A01");
      await fill(s, a01, 6);
      const selected = await page.evaluate(() => selectedOrder?.processId || "");
      const before = await page.evaluate(() => MachTileDataRefresh.state.lastSuccessAt);
      a01.off = true;
      await page.waitForTimeout(7000);
      assert.equal(await page.evaluate(() => MachTileDataRefresh.state.lastSuccessAt), before, "A01 open sheet keeps automatic refresh busy");
      assert.equal(await page.evaluate(() => selectedOrder?.processId || ""), selected, "A01 sheet remains bound to the opened process");
      assert.equal(await page.locator("#completedQty").inputValue(), "6", "A01 typed quantity remains visible");
    } finally { await s.close(); }
  },
  "r9 B01 B03 B04 stale open report stays bound and explains zero writes": async () => {
    const s = await open(null, { autoDataRefreshMs: 4000 }), { page, be } = s;
    try {
      for (const code of ["B01", "B03", "B04"]) {
        const [order] = mineOf(be, code);
        await switchTo(page, code, order);
        await fill(s, order, 6);
        const processId = await page.evaluate(() => selectedOrder?.processId || "");
        const before = await page.evaluate(() => MachTileDataRefresh.state.lastSuccessAt);
        order.off = true;
        await waitAutoRefresh(page, before);
        assert.equal(await page.evaluate(() => selectedOrder?.processId || ""), processId, `${code} remains bound to opened process`);
        assert.equal(await page.locator("#completedQty").inputValue(), "6", `${code} typed quantity remains visible`);
        const writes = be.log.length;
        assert.equal(await send(s, code, () => be.log.length > writes, 3000), false, `${code} stale sheet writes zero rows`);
        assert.equal(be.log.length, writes, `${code} emitted no station report`);
        assert.match(squash(await page.locator("#reportSheet").innerText()), /這張單已經不在這台，請重新選工單/);
        await page.evaluate(() => closeReport());
        const remaining = mineOf(be, code)[0];
        await choose(page, code, remaining);
        await report(s, remaining, 1);
      }
    } finally { await s.close(); }
  },
  "換平板：掛兩張以上要人選，選了報到那張": async () => {
    const s = await open(); try { for (const c of B) { const o = mineOf(s.be, c).at(-1); await locked(s, c, /掛了 [23] 張單，請先選現在做哪張/, "換平板"); await choose(s.page, c, o); await report(s, o, 2); await s.load(); assert.equal(await shown(s.page, c), o.wo, "選過就記住、自己報的不會叫人重選"); } } finally { await s.close(); } },
  "只有一張：照常，不多一步": async () => {
    const s = await open((be) => { for (const c of B) for (const o of mineOf(be, c).slice(1)) o.off = true; });
    try { for (const c of ["B01", "B03", "B07"]) { const o = mineOf(s.be, c)[0]; assert.equal(await panel(s.page, c).count(), 0); await report(s, o, 1); } const c = "B03"; await s.page.evaluate(() => { const k = "machtile.stickyCardPick.v1", a = JSON.parse(localStorage.getItem(k) || "{}"); for (const p of Object.values(a)) p.at -= 3 * 86400000; localStorage.setItem(k, JSON.stringify(a)); }); await s.load(); assert.equal(await panel(s.page, c).count(), 0, "跨日但只有一張"); } finally { await s.close(); } },
  "別台平板報了另一張": async () => {
    const s = await open(); try { for (const c of B) { const [a, b] = mineOf(s.be, c); await switchTo(s.page, c, a); b.lastReport = later(1000); await s.load(); await locked(s, c, new RegExp(`之後 ${b.wo}.*有報工.*現在做哪張`), "別台報工"); await s.load(); assert.equal(await panel(s.page, c).count(), 1, "再重新整理還是要選"); await choose(s.page, c, b); await report(s, b, 3); await s.load(); assert.equal(await shown(s.page, c), b.wo); } } finally { await s.close(); } },
  "別台平板開工另一張": async () => {
    const s = await open(); try { const c = "B04", [a, b] = mineOf(s.be, c); await switchTo(s.page, c, a); s.be.history.push({ machine_code: c, command_type: "start", status: "applied", expected_order_no: b.wo, expected_index_sn: b.sn, applied_at: later(1000) }); await s.load(); await locked(s, c, new RegExp(`之後 ${b.wo}.*有開工`), "別台開工"); await choose(s.page, c, a); await report(s, a, 1); await s.load(); assert.equal(await shown(s.page, c), a.wo, "看過又選回 A，就不再問"); } finally { await s.close(); } },
  "生管改排第一張": async () => {
    const s = await open((be) => { for (const o of be.live()) o.queue = o.n; }); try { for (const c of ["B01", "B05"]) { const [a, b] = mineOf(s.be, c); await locked(s, c, /請先選現在做哪張/, "有排程也要選"); await choose(s.page, c, a); await s.load(); assert.equal(await shown(s.page, c), a.wo); b.queue = 0.5; await s.load(); await locked(s, c, new RegExp(`生管.*${b.wo}`), "改排第一張"); await choose(s.page, c, a); await s.load(); assert.equal(await shown(s.page, c), a.wo, "選過就不再問"); await report(s, a, 2); } } finally { await s.close(); } },
  "跨日": async () => {
    const s = await open(); try { const c = "B03", [a] = mineOf(s.be, c); await switchTo(s.page, c, a); await s.page.evaluate(() => { const k = "machtile.stickyCardPick.v1", v = JSON.parse(localStorage.getItem(k)); for (const p of Object.values(v)) p.at -= 86400000; localStorage.setItem(k, JSON.stringify(v)); }); await s.load(); await locked(s, c, /已經換一天/, "跨日"); await choose(s.page, c, a); await report(s, a, 2); } finally { await s.close(); } },
  "自己在這台平板報 B 再切回 A：不用重選": async () => {
    const s = await open(); try { const c = "B06", [a, b] = mineOf(s.be, c); await switchTo(s.page, c, b); await report(s, b, 4); await switchTo(s.page, c, a); await s.load(); assert.equal(await panel(s.page, c).count(), 0); assert.equal(await shown(s.page, c), a.wo); } finally { await s.close(); } },
  "已開著的報工視窗中途換單": async () => {
    const s = await open(), { page, be } = s; try { const c = "B03", [a, b] = mineOf(be, c);
      await switchTo(page, c, a); await fill(s, a, 5); b.lastReport = later(1000); await reload(page);
      assert.equal(await panel(page, c).count(), 1); assert.equal(await send(s, c, () => be.log.length > 0, 5000), false, "別台報了 B → 開著的 A 不送"); assert.match(squash(await page.locator("#reportSheet").innerText()), /還沒選好現在做哪張/); await page.screenshot({ path: path.join(shots, "視窗中途-別台報工.png") });
      await page.evaluate(() => closeReport()); await choose(page, c, a); await fill(s, a, 5); await switchTo(page, c, b);
      assert.equal(await send(s, c, () => be.log.length > 0, 5000), false, "中途改選 B → 開著的 A 不送"); assert.match(squash(await page.locator("#reportSheet").innerText()), /已改選別張/); await page.screenshot({ path: path.join(shots, "視窗中途-改選.png") });
      await page.evaluate(() => closeReport()); await report(s, b, 1); } finally { await s.close(); } },
  "停工視窗開著時別台報了另一張": async () => {
    const s = await open(), { page, be } = s; try { const c = "B05", [a, b] = mineOf(be, c); be.history.push({ machine_code: c, command_type: "start", status: "applied", expected_order_no: a.wo, expected_index_sn: a.sn, applied_at: later(-60000) }); await s.load(); await choose(page, c, a); await cardOf(page, c).locator('[data-station-cmd="stop"]').first().click(); await until(page, () => page.locator("#machtileStationCmdSheet [data-station-cmd-confirm]").isEnabled(), "停工可按"); b.lastReport = later(1000); await reload(page); const x = page.locator("#machtileStationCmdSheet [data-station-cmd-confirm]"); if (await x.count()) await x.click({ timeout: 3000 }).catch(() => {}); await page.waitForTimeout(1500); assert.deepEqual(be.log, []); } finally { await s.close(); } },
  "批次報工": async () => {
    const s = await open(), { page, be } = s; try { const c = "B04", [a, b] = mineOf(be, c); for (const x of ["B03", "B05", "B06", "B07"]) await switchTo(page, x, mineOf(be, x)[0]);
      await page.evaluate(() => { switchView("batchMill"); }).catch(() => {}); await page.evaluate(() => machtileLoadBatchReport("mill")).catch((e) => console.log("load", e.message)); await page.waitForTimeout(2500);
      const sel = page.locator(`[data-batch-order="${c}"]`).first(); assert.equal(await sel.inputValue(), "", "沒有預設"); const cur = page.locator(`[data-batch-current="${c}"]`).first(); if (await cur.isEnabled().catch(() => false)) await cur.fill("7"); await page.locator("[data-batch-submit]:visible").first().click({ timeout: 2000 }).catch(() => {}); await page.waitForTimeout(1500); assert.deepEqual(be.log, [], "沒選前 0 筆");
      await sel.selectOption(id3(b)); await page.waitForTimeout(500); assert.equal(await shown(page, c).catch(() => b.wo), b.wo); await page.locator(`[data-batch-current="${c}"]`).first().fill("7"); await page.waitForTimeout(400);
      a.lastReport = later(1000); await reload(page); await page.waitForTimeout(500); await page.locator("[data-batch-submit]:visible").first().click({ timeout: 2000 }).catch(() => {}); await page.waitForTimeout(2500); assert.deepEqual(be.log, [], "填到一半別台報了 A → 先重選、0 筆"); assert.match(squash(await page.locator(`[data-batch-row="${c}"]`).first().innerText()), /B04 還沒選好現在做哪張單/); await page.locator(`[data-batch-row="${c}"]`).first().scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(shots, "批次-要重選.png") });
      await page.locator(`[data-batch-order="${c}"]`).first().selectOption(id3(b)); await page.waitForTimeout(400); await page.locator(`[data-batch-current="${c}"]`).first().fill("7"); await page.waitForTimeout(400); await page.locator("[data-batch-submit]:visible").first().click(); await until(page, () => be.log.length > 0, "批次送出"); await page.waitForTimeout(2500);
      assert.equal(be.log.length, 1); assert.deepEqual([be.log[0].p_machine_code, be.log[0].p_expected_order_no, Number(be.log[0].p_good_qty)], [c, b.wo, 7]); } finally { await s.close(); } },
  "斷線重送：仍是原本那張、同一個編號": async () => {
    const s = await open(null, { enableReportUncertainRecover: true }), { page, be } = s; try { const c = "B07", [a, b] = mineOf(be, c); await switchTo(page, c, a);
      be.net = "down"; await fill(s, a, 6); assert.ok(await send(s, c, () => be.log.length > 0), "送出但斷線"); await page.waitForTimeout(1500); const first = be.log[0]; be.net = "";
      b.lastReport = later(1000); await reload(page); assert.equal(await panel(page, c).count(), 1);
      await until(page, async () => { await page.evaluate((m) => { const f = machtileStationReportState(machtileBatchRow(m)); if (f.phase === "recovery-ready") return machtileResendUncertainReport(m); return machtileRecoverUncertainReport(m); }, c).catch(() => {}); return be.log.length > 1; }, "重送", 45000); await page.waitForTimeout(2500);
      for (const x of be.log) assert.deepEqual([x.p_command_uuid, x.p_expected_order_no, Number(x.p_good_qty)], [first.p_command_uuid, a.wo, 6]); assert.equal(a.reported, 6); assert.equal(b.reported, 0); } finally { await s.close(); } },
  "這台平板完工關站後只剩一張：照常顯示，不多問": async () => {
    const s = await open(), { page, be } = s; try { const c = "B06", [a, b] = mineOf(be, c); await switchTo(page, c, a); a.reported = a.planned - 1; await s.load(); await cardOf(page, c).locator(".machine-finish-button").click(); await page.waitForTimeout(1500); await page.locator("#completedQty").fill(String(a.planned)); await page.waitForTimeout(1200); await send(s, c, async () => { const x = page.locator("[data-finish-close-confirm]").first(); if (await x.isVisible().catch(() => false)) await x.click(); return a.off; }, 40000); assert.equal(a.off, true); await page.waitForTimeout(2500); await s.load(); assert.equal(await panel(page, c).count(), 0); assert.equal(await shown(page, c), b.wo); } finally { await s.close(); } },
  "停工斷線重送：仍是原本那張，而且不會把作廢的單又記回來": async () => {
    const s = await open(), { page, be } = s; try { const c = "B04", [a, b] = mineOf(be, c); be.history.push({ machine_code: c, command_type: "start", status: "applied", expected_order_no: a.wo, expected_index_sn: a.sn, applied_at: later(-60000) }); await s.load(); await choose(page, c, a); be.net = "down"; await cardOf(page, c).locator('[data-station-cmd="stop"]').first().click(); const x = page.locator("#machtileStationCmdSheet [data-station-cmd-confirm]"); await until(page, () => x.isEnabled(), "停工可按"); await x.click(); await until(page, () => be.log.length > 0, "停工送出"); await page.waitForTimeout(1500); be.net = ""; b.lastReport = later(1000); await reload(page);
      await page.evaluate(() => machtileStationCmdClose?.(true)).catch(() => {}); await page.evaluate((m) => machtileStationCmdOpenRetry(m), c); await page.waitForTimeout(600); await page.locator("#machtileStationCmdSheet [data-station-cmd-confirm]").click(); await until(page, () => be.log.length > 1, "重送"); await page.waitForTimeout(1500);
      for (const r of be.log) assert.deepEqual([r.p_command_uuid, r.p_expected_order_no, r.p_command_type], [be.log[0].p_command_uuid, a.wo, "stop"]); await s.load(); assert.equal(await panel(page, c).count(), 1, "還是要重選"); } finally { await s.close(); } },
  "離線排隊的 APP 紀錄：換單後補送仍是原本那張": async () => {
    const s = await open(), { page, be } = s; try { const c = "B03", [a, b] = mineOf(be, c); await switchTo(page, c, a); be.upsertDown = true; await report(s, a, 3); await switchTo(page, c, b); be.upsertDown = false; await until(page, async () => { await page.evaluate(async () => { const x = await machtileGetOutbox(); for (const r of await x.outbox.pending()) if (r.next_attempt_at > Date.now()) return; await x.outbox.flush(); }); return be.appRecords.length > 0; }, "補送", 60000); assert.deepEqual(be.appRecords.map((x) => [x.process_id, Number(x.completed_qty)]), [[id3(a), 3]]); } finally { await s.close(); } },
  "A 車床掛兩張：不請人選、不記": async () => {
    const s = await open(), { page, be } = s; try { const [a, b] = mineOf(be, "A01"); assert.equal(await panel(page, "A01").count(), 0); assert.ok(await shown(page, "A01")); await switchTo(page, "A01", a); b.lastReport = later(1000); await reload(page); assert.equal(await panel(page, "A01").count(), 0); assert.equal(await shown(page, "A01"), a.wo, "A 機切換照舊"); assert.doesNotMatch(await page.evaluate(() => localStorage.getItem("machtile.stickyCardPick.v1") || ""), /A01/); } finally { await s.close(); } },
};
let bad = 0; const want = process.argv[2];
for (const [name, run] of Object.entries(cases)) { if (want && !name.includes(want)) continue; try { await run(); console.log(`PASS ${name}`); } catch (e) { bad += 1; console.log(`FAIL ${name}: ${String(e.message).slice(0, 400)}\n  ${(e.stack || "").split("\n").filter((l) => l.includes("cardPickExpiry")).slice(0, 3).join("\n  ")}`); } }
console.log("pageErrors", JSON.stringify(pageErrors)); await browser.close(); console.log(bad || pageErrors.length ? `${bad} FAILED` : "ALL PASS"); process.exit(bad || pageErrors.length ? 1 : 0);
