// L-195：平板「完工＋數量」一次做完：報工指令 1 筆、報工紀錄 1 筆而且編號相同、關站成功（或正確擋下）。
// 假後端照工廠規則：同一台同時只收一筆在途指令（409）、報工非同步套用、關站短交判斷照 MachTileShortCompletion.Decide。
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile, mkdir } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const root = process.env.L195_APP_ROOT || path.dirname(fileURLToPath(import.meta.url));
const shots = process.env.MACHTILE_SCREENSHOT_DIR ? path.join(process.env.MACHTILE_SCREENSHOT_DIR, "finish-report-once") : "";
if (shots) await mkdir(shots, { recursive: true });
const imported = await import(process.env.MACHTILE_PLAYWRIGHT_MODULE ? pathToFileURL(process.env.MACHTILE_PLAYWRIGHT_MODULE).href : "playwright");
const { chromium } = imported.default || imported;
const mime = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json" };
const server = createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  const file = path.resolve(root, `.${decodeURIComponent(url.pathname === "/" ? "/index.html" : url.pathname)}`);
  if (!file.startsWith(path.resolve(root) + path.sep)) { res.writeHead(403); res.end(); return; }
  try { const body = await readFile(file); res.writeHead(200, { "Content-Type": mime[path.extname(file)] || "application/octet-stream" }); res.end(body); }
  catch { res.writeHead(404); res.end(); }
});
await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
const base = `http://127.0.0.1:${server.address().port}/`;
const fake = "https://finish-once.test";
const id = n => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const tenantId = id(1), workOrderId = id(101), processId = id(301);
const ORDER = "XX01202609290017", ORDER2 = "XX01202612010002";
const browser = await chromium.launch(process.env.MACHTILE_CHROMIUM_EXECUTABLE ? { executablePath: process.env.MACHTILE_CHROMIUM_EXECUTABLE } : {});
const only = process.env.L195_ONLY || "";
const failures = [];
let passed = 0;

// order＝工單量、planned＝工廠這一道的計畫量（扣前面不良）、good／fail＝已報
async function scenario(name, opts, run) {
  if (only && !name.includes(only)) return;
  const s = { order: 62, planned: 62, good: 0, fail: 0, soft: false, applyMs: 1200, closeRejectOnce: "", dropFinalReply: false, guardChangedOnce: false, ...opts };
  const db = { good: s.good, fail: s.fail, commands: new Map(), finals: [], refused: [], records: new Map(), recordPosts: 0, closes: [], closed: false, shortLog: [] };
  const context = await browser.newContext({ viewport: { width: 800, height: 1200 }, serviceWorkers: "block" });
  const errors = [];
  const inflight = () => [...db.commands.values()].some(c => c.status === "pending");
  await context.route("**/*", async route => {
    const req = route.request(); const url = new URL(req.url()); const p = url.pathname;
    const json = (body, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
    if (url.origin === base.slice(0, -1)) {
      if (p === "/config.js") return route.fulfill({ contentType: "text/javascript", body: `window.MACHTILE_CONFIG=${JSON.stringify({ authMode: "dev-nologin", supabaseUrl: fake, supabaseAnonKey: "test", useSupabase: true, enableStationReport: true, stationReportMachines: ["A04", "A05"], reportTotalSemanticsEnabled: true, sendReportedBaseline: true, stationReportTerminalPollMs: 500, enableFinishButton: true, enableFinishClose: true, finishCloseMachines: ["A04", "A05"], enableShortCompletion: true, shortCompletionMachines: ["A04", "A05"], enableCloseShortGuard: true, closeShortGuardMachines: ["A04"], stationCommandMachines: ["A04", "A05"], enableOutboxSubmit: true, disableServiceWorker: true })};` });
      return route.continue();
    }
    if (url.origin !== fake) return route.abort();
    const select = url.searchParams.get("select") || "";
    if (p.endsWith("/rpc/machtile_get_station_report_guard_config")) return json({ factory_synced: true, machine_code: "A04", report_enabled: true, report_enabled_machines: { A04: true }, fail_reason_codes: ["尺寸不良", "其他"] });
    if (p.endsWith("/v_work_order_cards")) return json([{ id: workOrderId, tenant_id: tenantId, work_order_no: ORDER, part_no: "CRG-10-01", part_name: "測試件", quantity: s.order, due_date: "2026-12-31", priority: "normal", work_order_status: "in_progress", current_process_id: processId, current_process_name: "車床", current_process_status: "running", machine_name: "A04", qty_completed: db.good, qty_defect: db.fail, progress_percent: 10, current_process_off_station: false },
      ...(s.second ? [{ id: id(102), tenant_id: tenantId, work_order_id: id(102), work_order_no: ORDER2, part_no: "CRG-20-01", part_name: "另一張", quantity: 40, due_date: "2026-12-31", priority: "normal", work_order_status: "in_progress", current_process_id: id(302), current_process_name: "車床", current_process_status: "running", machine_name: s.second, qty_completed: 5, qty_defect: 0, progress_percent: 10, current_process_off_station: false }] : [])]);
    if (p.endsWith("/v_machine_management_cards")) return json([{ id: id(201), machine_code: "A04", machine_name: "A04", machine_type: "車床", status: "running", display_order: 1 }, ...(s.second === "A05" ? [{ id: id(202), machine_code: "A05", machine_name: "A05", machine_type: "車床", status: "running", display_order: 2 }] : [])]);
    if (p.endsWith("/work_order_processes") && select.includes("legacy_index_sn")) return json([{ id: processId, legacy_index_sn: 2, manufacture_ii_id: null, simulation_id: "Y011E721YVTU", work_orders: { part_no: "CRG-10-01" } }, ...(s.second ? [{ id: id(302), legacy_index_sn: 2, manufacture_ii_id: null, simulation_id: "Y011E721ZZZZ", work_orders: { part_no: "CRG-20-01" } }] : [])]);
    if (p.endsWith("/work_order_processes") && select.includes("qty_completed") && !select.includes("machines!")) return json([{ id: processId, qty_completed: db.good, qty_defect: db.fail }, ...(s.second ? [{ id: id(302), qty_completed: 5, qty_defect: 0 }] : [])]);
    if (p.endsWith("/app_users")) return json([{ id: id(901), name: "測試員", legacy_user_id: "TEST-001" }]);
    if (p.endsWith("/rpc/batch_report_progress")) return json([{ process_id: processId, legacy_output: db.good, legacy_fail: db.fail, pending_output: 0, pending_fail: 0, pending_count: 0, last_report_at: "2026-12-30T03:00:00Z", actual_start_at: "2026-12-30T00:00:00Z" }, ...(s.second ? [{ process_id: id(302), legacy_output: 5, legacy_fail: 0, pending_output: 0, pending_fail: 0, pending_count: 0, last_report_at: "2026-12-30T03:00:00Z", actual_start_at: "2026-12-30T00:00:00Z" }] : [])]);
    if (p.endsWith("/production_reports") && req.method() === "GET") return json(select === "report_type,report_payload,created_at" ? [{ report_type: "dailyStart", created_at: "2026-12-30T00:00:00Z", report_payload: { machine_qty: 0 } }] : []);
    if (p.endsWith("/rpc/field_report_upsert")) {
      const body = req.postDataJSON(); db.recordPosts += 1;
      const uuid = body.p_report_uuid; const inserted = !db.records.has(uuid);
      if (s.recordFailOnce) { s.recordFailOnce = false; return json({ message: "temporary" }, 503); }
      if (inserted) db.records.set(uuid, body.p_payload);
      return json({ report_id: id(800 + db.records.size), inserted });
    }
    if (p.endsWith("/rpc/machtile_submit_station_report")) {
      const b = req.postDataJSON();
      const details = { available: 9999, supply: 9999, done_c: db.good + db.fail, order_qty: s.order, effective_need: s.planned };
      if (b.p_preview) {
        const soft = s.soft && !(b.p_acks || []).includes("EXCEEDS_ORDER_QTY");
        const code = soft ? "EXCEEDS_ORDER_QTY" : "";
        return json({ command_uuid: b.p_command_uuid, command_type: "report_preview", status: "previewed", preview_result: { command_uuid: b.p_command_uuid, status: "previewed", allowed: !soft, hard: false, guard_code: code || null, message: soft ? "超過工單量" : "可送出", available: 9999, supply: 9999, done_c: details.done_c, order_qty: s.order, legacy_snapshot: { report: { guard: { code, hard: false, message: "", Details: details } } } } });
      }
      if (db.commands.has(b.p_command_uuid)) return json(db.commands.get(b.p_command_uuid));
      if (inflight()) { db.refused.push(b.p_command_uuid); return json({ code: "23505", message: "COMMAND_IN_FLIGHT: uq_station_commands_inflight_machine" }, 409); }
      if (b.p_expected_reported_good !== undefined && (b.p_expected_reported_good !== db.good || b.p_expected_reported_fail !== db.fail)) return json({ code: "P0001", message: "REPORTED_BASELINE_CHANGED" }, 409);
      const row = { command_uuid: b.p_command_uuid, command_type: "report", status: "pending", good_qty: b.p_good_qty, fail_qty: b.p_fail_qty, reject_code: null, legacy_snapshot: null };
      db.commands.set(row.command_uuid, row); db.finals.push(b);
      setTimeout(() => {
        if (s.guardChangedOnce) { s.guardChangedOnce = false; Object.assign(row, { status: "rejected", reject_code: "GUARD_STATE_CHANGED", reject_message: "狀況已改變" }); return; }
        row.status = "applied"; db.good += b.p_good_qty; db.fail += b.p_fail_qty;
      }, s.applyMs);
      if (s.dropFinalReply) { s.dropFinalReply = false; return route.abort("connectionreset"); }
      return json(row);
    }
    if (p.endsWith("/rpc/machtile_submit_station_command")) {
      const b = req.postDataJSON(); db.closes.push(b);
      const row = { command_uuid: b.p_command_uuid, command_type: "close", status: "pending", reject_code: null, reject_message: null, legacy_snapshot: null };
      db.commands.set(row.command_uuid, row);
      const reason = b.p_short_completion?.reason_code || "";
      const settle = () => {
        if (s.closeRejectOnce) { const code = s.closeRejectOnce; s.closeRejectOnce = ""; Object.assign(row, { status: "rejected", reject_code: code, reject_message: "關站失敗" }); return; }
        if (db.closed) { Object.assign(row, { status: "rejected", reject_code: "ALREADY_CLOSED", reject_message: "已關站" }); return; }
        if (reason && db.good >= s.planned) { Object.assign(row, { status: "rejected", reject_code: "SHORT_COMPLETION_NOT_NEEDED", reject_message: "實做良品量已達計畫量，不需要短交完工。" }); return; }
        db.closed = true; if (reason) db.shortLog.push(reason);
        Object.assign(row, { status: "applied", applied_at: new Date().toISOString(), legacy_snapshot: { ShortQty: Math.max(0, s.planned - db.good) } });
      };
      if (s.closeImmediate) settle(); else setTimeout(settle, 400);
      return json(row);
    }
    if (p.endsWith("/station_commands") && req.method() === "GET") {
      const uuid = (url.searchParams.get("command_uuid") || "").replace(/^eq\./, "");
      return json(uuid && db.commands.has(uuid) ? [db.commands.get(uuid)] : []);
    }
    if (p.endsWith("/production_reports")) { db.recordPosts += 1; const b = [req.postDataJSON()].flat()[0]; db.records.set(b.report_uuid, b); return json([{ id: id(799), ...b }]); }
    return json([]);
  });
  const load = async () => {
    const page = await context.newPage();
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(base, { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => document.getElementById("dataSourceLabel")?.textContent.includes("Supabase"));
    await page.waitForFunction(() => state.workOrders?.length && state.machines?.length);
    return page;
  };
  const openFinish = async page => {
    await page.evaluate(uid => {
      const machine = state.machines[0]; machine.order = state.workOrders[0]; state.assignedCardOrders = [state.workOrders[0]];
      document.querySelector("#workOrderGrid").innerHTML = renderMachineCard(machine);
      if (!document.getElementById("machtileOperatorList")) {
        const list = document.createElement("div"); list.id = "machtileOperatorList";
        list.innerHTML = `<input type="checkbox" value="${uid}" data-mapped="1" checked>`; document.body.append(list);
      }
    }, id(901));
    await page.locator('[data-open-report-type="finish"]:visible').click();
    await page.waitForFunction(v => document.querySelector("#completedQty")?.value === v, String(db.good + db.fail), { timeout: 20000 });
    await page.waitForSelector('#singleStationReportPanel [data-station-report-preview="A04"]');
  };
  const reasonVisible = page => page.evaluate(() => { const el = document.getElementById("shortCompletionSection"); return Boolean(el && !el.hidden); });
  const fill = async (page, total, bad = 0) => {
    await page.locator("#completedQty").fill(String(total));
    await page.locator("#defectQty").fill(String(bad));
    if (bad) await page.locator("[data-station-report-reason]:visible, #reportFailReason:visible, #failReasonCode:visible").first().selectOption("尺寸不良");
  };
  const preview = page => page.locator("#reportForm .submit-report").click();   // 作業員按的那顆大鈕
  const holdSel = '#singleStationReportPanel [data-station-report-confirm="A04"], #singleStationReportPanel [data-station-report-preview-ack="A04"], #singleStationReportPanel [data-zero-finish-confirm="A04"]';
  const hold = async page => {
    await page.waitForSelector(holdSel);
    await page.locator(holdSel).first().dispatchEvent("pointerdown", { pointerType: "mouse", button: 0 });
    await page.waitForTimeout(900);
    await page.evaluate(() => document.dispatchEvent(new PointerEvent("pointerup", { bubbles: true })));
  };
  const until = async (test, ms = 15000) => { const end = Date.now() + ms; while (Date.now() < end) { if (test()) return true; await new Promise(r => setTimeout(r, 50)); } return false; };
  // 每個情境都核對：有數量的報工指令、報工紀錄各 1 筆，而且編號是真的套用的那一筆
  const once = (good, bad, label = "") => {
    const applied = [...db.commands.values()].filter(c => c.command_type === "report" && c.status === "applied");
    assert.equal(applied.length, 1, `${label} exactly one applied report command`);
    const quantity = [...db.records].filter(([, r]) => Number(r.completed_qty) + Number(r.defect_qty) > 0);
    assert.deepEqual(quantity.map(([uuid, r]) => [uuid, r.report_payload?.station_command_uuid, r.completed_qty, r.defect_qty]),
      [[applied[0].command_uuid, applied[0].command_uuid, good, bad]], `${label} exactly one record, under the applied command uuid`);
  };
  try {
    await run({ s, db, load, openFinish, fill, preview, hold, until, once, reasonVisible, holdSel });
    assert.deepEqual(errors, [], "no page error");
    passed += 1; console.log(`ok ${name}`);
  } catch (error) { failures.push(name); console.log(`FAIL ${name}: ${error.message.split("\n").slice(0, 14).join(" | ")}\n  db=${JSON.stringify({ finals: db.finals.map(f => f.p_command_uuid), refused: db.refused, records: [...db.records.keys()], closes: db.closes.map(c => c.p_short_completion ?? null), closed: db.closed, good: db.good, fail: db.fail })}`); }
  finally { await context.close(); }
}

// 直接按完工一次做完（單純流程）
const straight = ({ total, bad = 0, good, reason = "", shot = "" }) => async t => {
  const page = await t.load(); await t.openFinish(page); await t.fill(page, total, bad);
  assert.equal(await t.reasonVisible(page), Boolean(reason), "short reason is asked only when really short");
  if (reason) await page.locator(`input[name="shortCompletionReason"][value="${reason}"]`).check();
  if (shots && shot) await page.screenshot({ path: path.join(shots, `${shot}.png`) });
  await t.preview(page); await t.hold(page);
  assert.equal(await t.until(() => t.db.closed), true, "station closed");
  await page.waitForTimeout(300);
  t.once(good, bad); assert.equal(t.db.closes.length, 1, "one close command");
  assert.deepEqual(t.db.shortLog, reason ? [reason] : []);
};
await scenario("full-all-good", { order: 62, planned: 62, good: 10 }, straight({ total: 62, good: 52 }));
await scenario("full-with-defect-A02", { order: 62, planned: 61, good: 10, soft: true }, straight({ total: 62, bad: 1, good: 51, shot: "a02-full-with-defect" }));
await scenario("full-with-defect-A05", { order: 414, planned: 414, good: 400 }, straight({ total: 414, bad: 1, good: 13 }));
await scenario("really-short", { order: 62, planned: 62, good: 10 }, straight({ total: 50, good: 40, reason: "MATERIAL_SHORT" }));
await scenario("over-order", { order: 62, planned: 62, good: 10, soft: true }, straight({ total: 64, good: 54 }));

// A02 重現：軟提醒長按兩次。第二次被伺服器擋掉（沒有這筆指令），紀錄不可以改用第二次的編號
await scenario("soft-ack-held-twice", { order: 62, planned: 61, good: 10, soft: true, applyMs: 4000 }, async t => {
  const page = await t.load(); await t.openFinish(page); await t.fill(page, 62, 1);
  if (await t.reasonVisible(page)) await page.locator('input[name="shortCompletionReason"][value="SCRAP"]').check();
  await t.preview(page); await t.hold(page);
  assert.equal(await t.until(() => t.db.finals.length === 1), true);
  await page.waitForTimeout(300);
  if (await page.locator(t.holdSel).count()) await t.hold(page);
  assert.equal(await t.until(() => t.db.records.size > 0), true, "record written");
  assert.equal(await t.until(() => t.db.closed), true, "station closed");
  t.once(51, 1); assert.deepEqual(t.db.refused, [], "no second report command leaves the tablet");
});

// 工廠狀況改變的軟拒絕 → 再次確認（新編號）；紀錄用真的套用的那一筆
await scenario("guard-state-changed-resend", { order: 62, planned: 62, good: 10, guardChangedOnce: true }, async t => {
  const page = await t.load(); await t.openFinish(page); await t.fill(page, 62);
  await t.preview(page); await t.hold(page);
  const ack = page.locator('#singleStationReportPanel [data-station-report-ack="A04"]');
  await ack.waitFor(); await ack.evaluate(b => { b.click(); b.click(); });
  assert.equal(await t.until(() => t.db.closed), true, "station closed");
  await page.waitForTimeout(300);
  t.once(52, 0); assert.equal(t.db.finals.length, 2); assert.deepEqual(t.db.refused, []);
});

// 短交原因已帶出去、工廠說不用短交（前面工序有不良，平板算不到）→ 只重送一般關站，數量不動
for (const closeImmediate of [false, true]) await scenario(`reason-not-needed-${closeImmediate ? "immediate" : "polled"}`, { order: 62, planned: 61, good: 10, closeImmediate }, async t => {
  const page = await t.load(); await t.openFinish(page); await t.fill(page, 61);
  assert.equal(await t.reasonVisible(page), true);
  await page.locator('input[name="shortCompletionReason"][value="SCRAP"]').check();
  await t.preview(page); await t.hold(page);
  assert.equal(await t.until(() => t.db.closed), true, "ordinary close follows by itself");
  await page.waitForTimeout(600);
  t.once(51, 0);
  assert.deepEqual(t.db.closes.map(c => c.p_short_completion?.reason_code || null), ["SCRAP", null]);
  assert.notEqual(t.db.closes[0].p_command_uuid, t.db.closes[1].p_command_uuid);
  await page.waitForFunction(() => machtileStationReportState(machtileBatchRow("A04")).close?.phase === "applied", null, { timeout: 20000 });
});

// 關站失敗後再按完工：數量不可再加一次
await scenario("close-failed-then-finish-again", { order: 62, planned: 61, good: 10, soft: true, closeRejectOnce: "LOCK_TIMEOUT" }, async t => {
  const page = await t.load(); await t.openFinish(page); await t.fill(page, 62, 1);
  await t.preview(page); await t.hold(page);
  assert.equal(await t.until(() => t.db.closes.length === 1 && t.db.records.size === 1), true);
  await page.waitForTimeout(1500);
  assert.equal(t.db.closed, false);
  await page.evaluate(() => closeReport());
  await t.openFinish(page);
  assert.equal(await t.reasonVisible(page), false);
  await t.preview(page); await t.hold(page);
  assert.equal(await t.until(() => t.db.closed), true, "second press closes the station");
  await page.waitForTimeout(300);
  t.once(51, 1); assert.equal(t.db.finals.length, 1, "no second report command");
  assert.deepEqual([t.db.good, t.db.fail], [61, 1]);
});

// 送出後重新整理：那筆紀錄要補得回來、只有一筆；再按完工只關站
await scenario("reload-while-waiting", { order: 62, planned: 62, good: 10, applyMs: 2500 }, async t => {
  const page = await t.load(); await t.openFinish(page); await t.fill(page, 62);
  await t.preview(page); await t.hold(page);
  assert.equal(await t.until(() => t.db.finals.length === 1), true);
  await page.close();
  const again = await t.load();
  assert.equal(await t.until(() => t.db.records.size === 1, 20000), true, "record is written after reload");
  t.once(52, 0, "after reload");
  await t.openFinish(again); await t.preview(again); await t.hold(again);
  assert.equal(await t.until(() => t.db.closed), true);
  await again.waitForTimeout(300);
  t.once(52, 0, "after second press"); assert.equal(t.db.finals.length, 1);
  assert.equal(await again.evaluate(() => localStorage.getItem("machtile.stationReportRecords.v1")), null, "nothing left to resume");
});

// 正式送出後回應斷線：查不到結果時不可寫出別的編號；重新整理後補回同一筆
await scenario("reply-lost-then-reload", { order: 62, planned: 62, good: 10, dropFinalReply: true, applyMs: 300 }, async t => {
  const page = await t.load(); await t.openFinish(page); await t.fill(page, 62);
  await t.preview(page); await t.hold(page);
  assert.equal(await t.until(() => t.db.good === 62), true);
  await page.waitForTimeout(800); await page.close();
  const again = await t.load();
  assert.equal(await t.until(() => t.db.records.size === 1, 20000), true, "record is written after reload");
  t.once(52, 0); await again.close();
});

// 等結果時換了畫面：紀錄一定寫在原本那張單（獨立審查 A1 的反例）
const switching = then => async t => {
  const page = await t.load(); await t.openFinish(page); await t.fill(page, 64);
  await t.preview(page); await t.hold(page);
  assert.equal(await t.until(() => t.db.finals.length === 1), true, "report sent");
  await page.evaluate(() => closeReport());
  if (then) {
    await page.evaluate(orderNo => {
      const order = state.workOrders.find(o => o.id === orderNo); const machine = state.machines.find(m => (m.code || m.id || m.name) === order.machine) || state.machines[0];
      machine.order = order; state.assignedCardOrders = [order];
      document.querySelector("#workOrderGrid").innerHTML = renderMachineCard(machine);
    }, ORDER2);
    // 開另一張的完工畫面（跟卡片按鈕走同一支函式）
    const opened = await page.evaluate(([orderNo, processId]) => { const order = state.workOrders.find(o => o.id === orderNo);
      openFinishReport(orderNo, { machine: order.machine, processId });
      return { sel: selectedOrder?.id, single: machtileSingleStationReportState.machineCode, toast: document.querySelector("#toast")?.textContent }; }, [ORDER2, id(302)]);
    assert.equal(opened.sel, ORDER2, `other order opened ${JSON.stringify(opened)}`);
  }
  assert.equal(await t.until(() => t.db.records.size > 0, 20000), true, "record written");
  await page.waitForTimeout(500);
  t.once(54, 0);
  assert.equal([...t.db.records.values()][0].process_id, processId, "record belongs to the submitted order");
};
await scenario("ack-then-close-sheet", { order: 62, planned: 62, good: 10, soft: true, applyMs: 4000 }, switching(false));
await scenario("ack-then-other-order-same-machine", { order: 62, planned: 62, good: 10, soft: true, applyMs: 6000, second: "A04" }, switching(true));
await scenario("ack-then-other-machine", { order: 62, planned: 62, good: 10, soft: true, applyMs: 6000, second: "A05" }, switching(true));

// 提醒還沒按就換到同台另一張（獨立審查 M1 的反例）：在乙單按下去，一筆都不可以送出
const openSecond = page => page.evaluate(([orderNo, processId]) => { closeReport();
  const order = state.workOrders.find(o => o.id === orderNo), machine = state.machines.find(m => (m.code || m.id || m.name) === order.machine) || state.machines[0];
  machine.order = order; state.assignedCardOrders = [order]; openFinishReport(orderNo, { machine: order.machine, processId }); }, [ORDER2, id(302)]);
await scenario("preview-ack-pressed-on-other-order", { order: 62, planned: 61, good: 10, soft: true, second: "A04" }, async t => {
  const page = await t.load(); await t.openFinish(page); await t.fill(page, 64);
  await t.preview(page); await page.waitForSelector(t.holdSel);
  await openSecond(page); await page.waitForTimeout(500);
  if (await page.locator(t.holdSel).count()) await t.hold(page);
  await page.waitForTimeout(2500);
  assert.equal(t.db.finals.length, 0, "nothing sent"); assert.equal(t.db.records.size, 0); assert.equal(t.db.closes.length, 0);
});
await scenario("reject-ack-pressed-on-other-order", { order: 62, planned: 62, good: 10, guardChangedOnce: true, second: "A04" }, async t => {
  const page = await t.load(); await t.openFinish(page); await t.fill(page, 62);
  await t.preview(page); await t.hold(page);
  await page.locator('#singleStationReportPanel [data-station-report-ack="A04"]').waitFor();
  await openSecond(page); await page.waitForTimeout(500);
  const ack = page.locator('#singleStationReportPanel [data-station-report-ack="A04"]');
  if (await ack.count()) { await ack.click(); assert.match(await page.locator("#singleStationReportPanel").innerText(), new RegExp(ORDER), "tells which order was not sent"); }
  await page.waitForTimeout(2500);
  assert.equal(t.db.finals.length, 1, "not sent again"); assert.equal(t.db.records.size, 0); assert.equal(t.db.closes.length, 0);
});

// 很久以前送出、後來才知道「不需要短交」→ 不替人關站；剛送的照舊自動改送（獨立審查 A2 的反例）
for (const [label, ageMs, expected] of [["20h", 20 * 3600e3, 0], ["6min", 6 * 60e3, 0], ["1min", 60e3, 1]]) await scenario(`late-not-needed-${label}`, { order: 62, planned: 61, good: 61 }, async t => {
  const page = await t.load(); await t.openFinish(page);
  const close = await page.evaluate(async age => {
    const record = { commandUuid: crypto.randomUUID(), commandType: "close", machineCode: "A04", orderNo: "XX01202609290017", step: 2, partNo: "CRG-10-01", manufactureIiId: null,
      expectedSimulationId: "Y011E721YVTU", shortCompletion: { reason_code: "SCRAP", note: "" }, startedAt: Date.now() - age, finishCloseReportCommandUuid: crypto.randomUUID() };
    machtileFinishCloseSetResult("A04", { phase: "rejected", code: "SHORT_COMPLETION_NOT_NEEDED", terminal: true }, record);
    machtileFinishCloseRetryOrdinary("A04", { phase: "rejected", code: "SHORT_COMPLETION_NOT_NEEDED" }, record);
    await new Promise(r => setTimeout(r, 1500));
    return machtileStationReportState(machtileBatchRow("A04")).close;
  }, ageMs);
  assert.equal(t.db.closes.length, expected);
  if (!expected) { assert.equal(close.phase, "rejected"); assert.ok(close.message, "reason stays on screen"); assert.equal(t.db.closed, false); }
});

// 昨天的報工今天補寫 → 日期算昨天
await scenario("resume-uses-report-day", { order: 62, planned: 62, good: 10, applyMs: 2000 }, async t => {
  const page = await t.load(); await t.openFinish(page); await t.fill(page, 62);
  await t.preview(page); await t.hold(page);
  assert.equal(await t.until(() => t.db.finals.length === 1), true);
  const day = await page.evaluate(() => { const k = "machtile.stationReportRecords.v1", all = JSON.parse(localStorage.getItem(k)); const at = Date.now() - 24 * 3600e3;
    for (const r of Object.values(all)) r.savedAt = at; localStorage.setItem(k, JSON.stringify(all)); return machtileFactoryDateIso(at); });
  await page.close(); await t.load();
  assert.equal(await t.until(() => t.db.records.size === 1, 20000), true);
  t.once(52, 0); assert.equal([...t.db.records.values()][0].report_date, day);
});

// 平板整天不重新整理：這一筆沒寫成，同一頁自己補，而且只有一筆
await scenario("same-page-resume", { order: 62, planned: 62, good: 10, applyMs: 300 }, async t => {
  const page = await t.load(); await t.openFinish(page);
  await page.evaluate(() => { const real = window.setTimeout; window.setTimeout = (fn, ms, ...a) => real(fn, ms === 90000 ? 4000 : ms, ...a);
    window.machtileRecordSingleStationProductionReport = async () => { throw new Error("temporary"); }; });
  await t.fill(page, 62); await t.preview(page); await t.hold(page);
  assert.equal(await t.until(() => t.db.good === 62), true);
  assert.equal(t.db.records.size, 0, "first write failed");
  assert.equal(await t.until(() => t.db.records.size === 1, 20000), true, "written later without reload");
  await page.waitForTimeout(500); t.once(52, 0);
  assert.equal(await page.evaluate(() => localStorage.getItem("machtile.stationReportRecords.v1")), null);
});

// 紀錄未確認時，下方橫幅不可以同時說「已完成寫入」
await scenario("unconfirmed-banner", {}, async t => {
  const page = await t.load(); await t.openFinish(page);
  const text = await page.evaluate(async () => {
    const order = machtileSingleStationReportOrder("A04"); const flow = machtileStationReportState(machtileBatchRow("A04"));
    flow.result = { command_uuid: "11111111-1111-4111-8111-111111111111", command_type: "report", status: "applied", good_qty: 5, fail_qty: 0 };
    await machtileStationReportFinalizeApplied("A04", { p_command_uuid: "22222222-2222-4222-8222-222222222222", p_good_qty: 5, p_fail_qty: 0 }, { order });
    return document.getElementById("stationReportBackgroundStatus")?.textContent || "";
  });
  assert.match(text, /請勿重送數量/); assert.doesNotMatch(text, /已完成寫入/); assert.equal(t.db.records.size, 0);
});

// 指令編號對不上（不知道是哪一筆）→ 不寫任何有數量的紀錄
await scenario("unknown-command-writes-nothing", {}, async t => {
  const page = await t.load(); await t.openFinish(page);
  const error = await page.evaluate(async () => {
    const order = machtileSingleStationReportOrder("A04"); const flow = machtileStationReportState(machtileBatchRow("A04"));
    flow.result = { command_uuid: "11111111-1111-4111-8111-111111111111", command_type: "report", status: "applied", good_qty: 5, fail_qty: 0 };
    await machtileRecordSingleStationProductionReport("A04", { p_command_uuid: "22222222-2222-4222-8222-222222222222", p_good_qty: 5, p_fail_qty: 0 }, order);
    return flow.error;
  });
  await page.waitForTimeout(500);
  assert.equal(t.db.records.size, 0); assert.match(error, /請勿重送數量/);
});

await browser.close();
await new Promise(resolve => server.close(resolve));
console.log(`finishReportOnce: ${passed} passed, ${failures.length} failed`);
assert.deepEqual(failures, []);
