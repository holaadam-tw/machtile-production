// L-195：同一台換單後，上一張留下的按鈕不可以把上一張送出、紀錄不可以掛到別張（獨立審查 M1／R1／R2 的反例）。
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";
const here = path.dirname(fileURLToPath(import.meta.url));
const { chromium } = await import(pathToFileURL(process.env.MACHTILE_PLAYWRIGHT_MODULE).href).then(m => m.default || m);
let root = process.env.L195_APP_ROOT || here;
const setRoot = v => { root = path.join(here, v); };
const mime = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json" };
const server = createServer(async (req, res) => {
  const u = new URL(req.url, "http://localhost"); const p = u.pathname === "/" ? "/index.html" : decodeURIComponent(u.pathname);
  try { let b = await readFile(path.join(root, p));
    if (p === "/app.js") { let t = b.toString("utf8"); for (const [a, c] of [["function machtileActualRole() {","function machtileActualRole() { return \"operator\";"], ...patches]) { assert.ok(t.includes(a), "patch " + a); t = t.replace(a, c); } b = t; }
    if (p === "/config.js") b = b.toString("utf8") + `\nObject.assign(window.MACHTILE_CONFIG,{authMode:"dev-nologin",oauthEnabled:false,supabaseUrl:"${fake}",supabaseAnonKey:"test",useTenantHeaderAuth:false,disableServiceWorker:true,autoDataRefreshMs:0,tenantId:"${id(1)}"});`;
    res.writeHead(200, { "Content-Type": mime[path.extname(p)] || "application/octet-stream", "Cache-Control": "no-store" }); res.end(b); }
  catch (e) { res.writeHead(404); res.end(); }
});
let patches = [];
const id = n => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const fake = "https://rev.test";
await new Promise(r => server.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${server.address().port}/`;
const REPORT_PARAMS = "p_command_uuid p_preview p_machine_code p_expected_order_no p_expected_index_sn p_expected_part_no p_manufacture_ii_id p_expected_simulation_id p_good_qty p_fail_qty p_fail_reason_code p_report_note p_acks p_client_guard_snapshot p_previous_outsource_receipt_qty p_expected_doc4_fingerprint p_operator_app_user_ids p_expected_reported_good p_expected_reported_fail".split(" ");
const browser = await chromium.launch();
const O = { A: { no: "XX01202609290017", wo: id(101), pr: id(301), sim: "SIMA", part: "CRG-10-01" }, B: { no: "XX01202612010002", wo: id(102), pr: id(302), sim: "SIMB", part: "CRG-20-01" } };
let pass = 0; const bad = [];
async function scenario(name, opts, run) {
  if (process.env.ONLY && !process.env.ONLY.split(",").some(x => name.startsWith(x))) return;
  patches = opts.patches || []; 
  const s = { m: "A02", soft: false, applyMs: 1000, syncMs: 600000, total: 62, planned: 61, good: 10, ...opts };
  const db = { mes: { A: { g: s.good, f: 0, u: [], closed: false }, B: { g: 5, f: 0, u: [], closed: false } }, cmds: new Map(), finals: [], closes: [], refused: [], records: new Map(), badParams: [], net: true, log: [] };
  db.synced = structuredClone(db.mes);
  const sync = k => setTimeout(() => { db.synced[k] = structuredClone(db.mes[k]); }, s.syncMs);
  const keyOf = no => no === O.A.no ? "A" : "B";
  const prog = k => { const l = db.synced[k]; const pend = [...db.records.values()].filter(r => r.process_id === O[k].pr && !l.u.includes(r.report_uuid));
    const g = pend.reduce((a, r) => a + r.completed_qty, 0), f = pend.reduce((a, r) => a + r.defect_qty, 0);
    return { process_id: O[k].pr, machine_code: s.m, legacy_output: l.g, legacy_fail: l.f, fail_unprocessed: 0, pending_output: g, pending_fail: f, pending_count: pend.filter(r => r.completed_qty + r.defect_qty > 0).length, last_report_at: "2026-12-30T03:00:00Z", actual_start_at: "2026-12-30T00:00:00Z" }; };
  const context = await browser.newContext({ viewport: { width: 800, height: 1200 }, serviceWorkers: "block" });
  const errors = [];
  await context.route("**/*", async route => {
    const req = route.request(), url = new URL(req.url()), p = url.pathname;
    if (url.origin === base.slice(0, -1)) return route.continue();
    if (url.origin !== fake) return route.abort();
    const json = (b, st = 200) => route.fulfill({ status: st, contentType: "application/json", body: JSON.stringify(b) });
    if (!db.net) return route.abort("internetdisconnected");
    const sel = url.searchParams.get("select") || "";
    const ks = ["A", "B"];
    if (p.endsWith("/rpc/machtile_get_station_report_guard_config")) { const mc = String(Object.values(req.postDataJSON() || {})[0] || s.m).toUpperCase(); return json({ factory_synced: true, machine_code: mc, report_enabled: mc === s.m, report_enabled_machines: { [s.m]: true }, fail_reason_codes: ["尺寸不良", "其他"] }); }
    if (p.endsWith("/v_work_order_cards")) return json(ks.map(k => ({ id: O[k].wo, tenant_id: id(1), work_order_id: O[k].wo, work_order_no: O[k].no, part_no: O[k].part, part_name: "測試" + k, quantity: k === "A" ? s.total : 40, due_date: "2026-12-31", priority: "normal", work_order_status: "in_progress", current_process_id: O[k].pr, current_process_name: "車床", current_process_status: "running", machine_name: s.m, qty_completed: db.synced[k].g, qty_defect: db.synced[k].f, progress_percent: 10, current_process_off_station: false })));
    if (p.endsWith("/v_machine_management_cards")) return json([{ id: id(201), machine_code: s.m, machine_name: s.m, machine_type: "車床", status: "running", display_order: 1 }]);
    if (p.endsWith("/work_order_processes") && sel.includes("legacy_index_sn")) return json(ks.map(k => ({ id: O[k].pr, legacy_index_sn: 2, manufacture_ii_id: null, simulation_id: O[k].sim, work_orders: { part_no: O[k].part } })));
    if (p.endsWith("/work_order_processes") && sel.includes("qty_completed") && !sel.includes("machines!")) return json(ks.map(k => ({ id: O[k].pr, qty_completed: db.synced[k].g, qty_defect: db.synced[k].f })).filter(r => !url.searchParams.get("id") || url.searchParams.get("id").includes(r.id)));
    if (p.endsWith("/app_users")) return json([{ id: id(901), name: "測試員", legacy_user_id: "T1" }]);
    if (p.endsWith("/rpc/batch_report_progress")) return json((req.postDataJSON().p_process_ids || []).map(x => x === O.B.pr ? prog("B") : prog("A")));
    if (p.endsWith("/production_reports") && req.method() === "GET") return json(sel === "report_type,report_payload,created_at" ? [{ report_type: "dailyStart", created_at: "2026-12-30T00:00:00Z", report_payload: { machine_qty: 0 } }] : []);
    if (p.endsWith("/rpc/field_report_upsert")) { const b = req.postDataJSON(); if (s.recordDelay) await new Promise(r => setTimeout(r, s.recordDelay)); const ins = !db.records.has(b.p_report_uuid); if (ins) db.records.set(b.p_report_uuid, { ...b.p_payload, report_uuid: b.p_report_uuid }); return json({ report_id: id(800 + db.records.size), inserted: ins }); }
    if (p.endsWith("/rpc/machtile_submit_station_report")) {
      const b = req.postDataJSON(); const unknown = Object.keys(b).filter(k => !REPORT_PARAMS.includes(k));
      if (unknown.length) { db.badParams.push(...unknown); return json({ code: "PGRST202", message: "no function" }, 404); }
      const k = keyOf(b.p_expected_order_no);
      if (b.p_preview && s.receipt && k === "A" && b.p_previous_outsource_receipt_qty == null) { const code = "PREV_OUTSOURCE_RECEIPT_REQUIRED"; const g = { code, hard: true, message: "上一道委外還沒收貨" };
        return json([{ command_uuid: b.p_command_uuid, command_type: "report_preview", status: "previewed", reject_code: null, reject_message: null, legacy_snapshot: null, preview_result: { status: "previewed", allowed: false, hard: true, guard_code: code, message: g.message, legacy_snapshot: { report: { guard: g } }, expected_doc4_fingerprint: "9".repeat(64), receipt_mode: "material_confirm", receipt_required_qty: 30, receipt_steps: [{ index_sn: 1, process_name: "素材外包", vendor_name: "甲廠", unconfirmed_qty: 30 }] } }]); }
      if (b.p_preview) { const soft = s.soft && k === (s.softK || "A") && !(b.p_acks || []).includes("EXCEEDS_ORDER_QTY"); const code = soft ? "EXCEEDS_ORDER_QTY" : "";
        return json({ command_uuid: b.p_command_uuid, command_type: "report_preview", status: "previewed", preview_result: { command_uuid: b.p_command_uuid, status: "previewed", allowed: !soft, hard: false, guard_code: code || null, message: "", available: 9999, supply: 9999, done_c: db.mes[k].g + db.mes[k].f, order_qty: s.total, legacy_snapshot: { report: { guard: { code, hard: false, message: "", Details: { available: 9999, supply: 9999, done_c: db.mes[k].g + db.mes[k].f, order_qty: s.total, effective_need: s.planned } } } } } }); }
      if (s.loseRequest) { s.loseRequest = false; db.log.push("lost-request"); return route.abort("connectionreset"); }
      if (db.cmds.has(b.p_command_uuid)) return json(db.cmds.get(b.p_command_uuid));
      if ([...db.cmds.values()].some(c => c.status === "pending")) { db.refused.push(b.p_command_uuid); return json({ code: "P0001", message: "MACHINE_COMMAND_IN_FLIGHT" }, 409); }
      const row = { command_uuid: b.p_command_uuid, command_type: "report", status: "pending", good_qty: b.p_good_qty, fail_qty: b.p_fail_qty, order: k, reject_code: null, legacy_snapshot: null };
      db.cmds.set(row.command_uuid, row); db.finals.push(b);
      setTimeout(() => {
        const e = db.mes[k];
        if (s.rejectOnce) { row.reject_code = s.rejectOnce; row.reject_message = "狀況已改變"; row.status = "rejected"; s.rejectOnce = ""; return; }
        const ack = b.p_acks || [];
        const soft = c => { row.reject_code = c; row.reject_message = c; row.status = "rejected"; db.log.push("工廠軟提醒 " + c); };
        if (e.u.some(u => { const x = db.cmds.get(u); return x.good_qty === b.p_good_qty && x.fail_qty === b.p_fail_qty; }) && !ack.includes("DUPLICATE_SUSPECTED")) return soft("DUPLICATE_SUSPECTED");
        if (b.p_client_guard_snapshot && e.g + e.f > b.p_client_guard_snapshot.done_c && !ack.includes("GUARD_STATE_CHANGED")) return soft("GUARD_STATE_CHANGED");
        if (b.p_expected_reported_good === undefined) db.log.push("這筆沒帶已報基準");
        if (b.p_expected_reported_good !== undefined && (b.p_expected_reported_good !== e.g || b.p_expected_reported_fail !== e.f)) { row.reject_code = "REPORTED_BASELINE_CHANGED"; row.status = "rejected"; return; }
        e.g += b.p_good_qty; e.f += b.p_fail_qty; e.u.push(b.p_command_uuid); row.status = "applied"; sync(k);
      }, s.applyMs);
      if (s.loseReply) { s.loseReply = false; return route.abort("connectionreset"); }
      return json(row);
    }
    if (p.endsWith("/rpc/machtile_submit_station_command")) {
      const b = req.postDataJSON(); db.closes.push({ ...b, k: keyOf(b.p_expected_order_no) });
      const row = { command_uuid: b.p_command_uuid, command_type: "close", status: "pending", reject_code: null, reject_message: null, legacy_snapshot: null }; db.cmds.set(row.command_uuid, row);
      setTimeout(() => { const e = db.mes[keyOf(b.p_expected_order_no)];
        if (e.closed) Object.assign(row, { status: "rejected", reject_code: "ALREADY_CLOSED" });
        else if (b.p_short_completion && e.g >= s.planned) Object.assign(row, { status: "rejected", reject_code: "SHORT_COMPLETION_NOT_NEEDED" });
        else { e.closed = true; Object.assign(row, { status: "applied", applied_at: new Date().toISOString(), legacy_snapshot: { ShortQty: 0 } }); } }, 400);
      return json(row);
    }
    if (p.endsWith("/station_commands") && req.method() === "GET") {
      const u = (url.searchParams.get("command_uuid") || "").replace(/^eq\./, "");
      if (u) return json(db.cmds.has(u) ? [db.cmds.get(u)] : (s.preset?.[u] ? [s.preset[u]] : []));
      if (url.search.includes("command_type=eq.report")) { const no = (url.searchParams.get("expected_order_no") || "").replace(/^eq\./, ""); return json([...db.cmds.values()].filter(c => c.command_type === "report" && c.status === "pending" && c.order === keyOf(no)).slice(0, 1)); }
      return json([]);
    }
    return json([]);
  });
  const load = async (page) => { if (process.env.DBG) console.log("load"); page ||= await context.newPage(); page.on("pageerror", e => errors.push(e.message)); page.on("dialog", d => d.accept().catch(() => {}));
    await page.goto(base, { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => document.getElementById("dataSourceLabel")?.textContent.includes("Supabase") && state.workOrders?.length && state.machines?.length, null, { timeout: 40000 }); return page; };
  const open = async (page, k = "A") => {
    if (process.env.DBG) console.log("open", k);
    await page.evaluate(([uid, no]) => { const order = state.workOrders.find(o => o.id === no); const machine = state.machines.find(m => (m.code || m.name) === order.machine) || state.machines[0]; machine.order = order; state.assignedCardOrders = [order];
      if (!document.getElementById("machtileOperatorList")) { const l = document.createElement("div"); l.id = "machtileOperatorList"; l.innerHTML = `<input type="checkbox" value="${uid}" data-mapped="1" checked>`; document.body.append(l); }
    }, [id(901), O[k].no]);
    const sel = await page.evaluate(([no, m, pr]) => { openFinishReport(no, { machine: m, processId: pr }); return selectedOrder?.id; }, [O[k].no, s.m, O[k].pr]);
    assert.equal(sel, O[k].no, "opened " + sel);
    await page.waitForFunction(() => { window.__d = [document.querySelector("#completedQty")?.value, machtileSingleStationReportState.loading, JSON.stringify(machtileBatchState.stationReportSettings), JSON.stringify(reportTotalState), activeReportType]; return true; }); if (process.env.DBG) { await wait(6000); console.log(await page.evaluate(() => [document.querySelector("#completedQty")?.value, machtileSingleStationReportState.loading, JSON.stringify(machtileBatchState.stationReportSettings), JSON.stringify(reportTotalState), activeReportType])); }
    await page.waitForFunction(() => document.querySelector("#completedQty")?.value !== "" && !machtileSingleStationReportState.loading && machtileBatchState.stationReportSettings.status === "loaded", null, { timeout: 20000 });
  };
  const fill = async (page, total, b = 0) => { if (process.env.DBG) console.log("fill"); await page.locator("#completedQty").fill(String(total)); 
    if (await page.locator("#defectQty").isVisible()) { await page.locator("#defectQty").fill(String(b)); if (b) await page.locator("[data-station-report-reason]:visible, #reportFailReason:visible").first().selectOption("尺寸不良"); }
    else { // L-194 兩格不良：都當已加工
      const open = page.locator("[data-simple-report-defect]"), one = (n) => page.locator(`#defectKindsField [data-dk-field="${n}"]`);
      const toggled = (await open.count()) > 0; // 沒有「有不良」勾選框的畫面，兩格直接開著
      if (toggled && b && !(await open.isChecked())) await open.check();
      if (!toggled || await open.isChecked()) { await one("processed").fill(String(b)); if (b) await one("reasonProcessed").selectOption("尺寸不良"); }
    }
    const r = page.locator('input[name="shortCompletionReason"][value="SCRAP"]'); if (await r.isVisible().catch(() => false)) { await r.check(); db.log.push("asked-reason"); } };
  const big = page => page.locator("#reportForm .submit-report").click();
  const hs = ["confirm", "preview-ack"].map(x => `#singleStationReportPanel [data-station-report-${x}="${s.m}"]`).concat(`#singleStationReportPanel [data-zero-finish-confirm="${s.m}"]`).join(",");
  const hold = async (page, ms = 15000) => { if (process.env.DBG) console.log("hold"); await page.waitForSelector(hs, { timeout: ms }); await page.locator(hs).first().dispatchEvent("pointerdown", { pointerType: "mouse", button: 0 }); await page.waitForTimeout(850); await page.evaluate(() => document.dispatchEvent(new PointerEvent("pointerup", { bubbles: true }))); };
  const until = async (f, ms = 20000) => { const e = Date.now() + ms; while (Date.now() < e) { if (await f()) return true; await new Promise(r => setTimeout(r, 60)); } return false; };
  const applied = k => [...db.cmds.values()].filter(c => c.command_type === "report" && c.status === "applied" && c.order === k);
  const recs = k => [...db.records.values()].filter(r => r.process_id === O[k].pr && r.completed_qty + r.defect_qty > 0);
  const err = page => page.evaluate(() => [machtileStationReportState(machtileBatchRow(machtileSingleStationReportState.machineCode)).phase, machtileStationReportState(machtileBatchRow(machtileSingleStationReportState.machineCode)).error, document.getElementById("reportSubmitError")?.textContent]).catch(() => null);
  const dump = () => ({ applied: ks2(applied), recs: ks2(recs), uuidMatch: ["A", "B"].map(k => recs(k).every(r => applied(k).some(a => a.command_uuid === r.report_uuid))), mes: { A: [db.mes.A.g, db.mes.A.f, db.mes.A.closed], B: [db.mes.B.g, db.mes.B.f, db.mes.B.closed] }, finals: db.finals.length, refused: db.refused.length, closes: db.closes.map(c => c.k + ":" + (c.p_short_completion?.reason_code || "-")), log: db.log, badParams: db.badParams });
  const ks2 = f => ({ A: f("A").length, B: f("B").length });
  try { await run({ s, db, context, load, open, fill, big, hold, until, applied, recs, err, dump }); assert.deepEqual(errors, []); assert.deepEqual(db.badParams, []); pass++; console.log("ok   " + name + " " + JSON.stringify(dump())); }
  catch (e) { bad.push(name); console.log("FAIL " + name + ": " + e.message.split("\n").slice(0, 8).join(" | ") + "\n     " + JSON.stringify(dump()) + JSON.stringify(errors)); }
  finally { await context.close(); }
}
const one = (t, k, g, f) => { assert.equal(t.applied(k).length, 1, k + " 指令一筆"); const r = t.recs(k); assert.equal(r.length, 1, k + " 紀錄一筆"); assert.deepEqual([r[0].completed_qty, r[0].defect_qty, r[0].report_uuid], [g, f, t.applied(k)[0].command_uuid]); };
const wait = ms => new Promise(r => setTimeout(r, ms));

const root2 = '[data-batch-root="lathe"]';
const batchOpen = async (p, k) => { await p.evaluate(() => { state.assignedCardOrders = state.workOrders; switchView("batchLathe"); }); await p.waitForFunction(() => machtileBatchState.loading === false && machtileBatchState.stationReportIdentityByProcess.size > 0, null, { timeout: 20000 }); await wait(800);
  const sel = p.locator(`${root2} [data-batch-order="A02"]`); await sel.selectOption(O[k].pr); };
const batchSend = async (p, total) => { await p.locator(`${root2} [data-batch-operator="A02"]`).selectOption(id(901)); await p.locator(`${root2} [data-batch-current="A02"]`).fill(String(total)); const c = p.locator(`${root2} [data-batch-select="A02"]`); if (await c.count() && !(await c.isChecked())) await c.check(); await p.locator(`${root2} [data-batch-submit]`).click(); };
const st = p => p.evaluate(() => { const f = machtileStationReportState(machtileBatchRow("A02")); return [f.phase, f.error, selectedOrder?.id?.slice(-4), machtileBatchSelectedOrder("A02")?.id?.slice(-4)]; });
const holdB = async p => { const h = p.locator(`${root2} [data-station-report-preview-ack="A02"]`); await h.waitFor({ timeout: 10000 }); await wait(1500); await h.dispatchEvent("pointerdown", { pointerType: "mouse", button: 0 }); await wait(850); await p.evaluate(() => document.dispatchEvent(new PointerEvent("pointerup", { bubbles: true }))); };
for (const [k, tot] of [["B", 40], ["A", 62]]) await scenario(`N1 批次頁選${k}單、跳提醒、在同一列長按確認`, { soft: true, softK: k }, async t => {
  const p = await t.load(); t.db.log.push(await st(p)); await batchOpen(p, k); await batchSend(p, tot); await holdB(p); await wait(5000); t.db.log.push(await st(p));
  assert.equal(t.applied(k).length, 1, "同一張單的確認要送得出去"); assert.equal(t.recs(k).length, 1, "紀錄寫在同一張單"); assert.equal(t.recs(k === "A" ? "B" : "A").length, 0);
});
await scenario("N1c 批次頁選B單、工廠退回要再確認、按再次確認", { rejectOnce: "GUARD_STATE_CHANGED" }, async t => {
  const p = await t.load(); await batchOpen(p, "B"); await batchSend(p, 40); const a = p.locator(`${root2} [data-station-report-ack="A02"]`); await a.waitFor({ timeout: 12000 }); await a.click(); await wait(5000); t.db.log.push(await st(p));
  assert.equal(t.applied("B").length, 1); assert.equal(t.recs("B").length, 1); assert.equal(t.recs("A").length, 0);
});
await scenario("N2 甲單一般預覽（沒提醒）沒按，開乙單直接長按", {}, async t => {
  const p = await t.load(); await t.open(p); await t.fill(p, 62, 0); await t.big(p); await p.waitForSelector('#singleStationReportPanel [data-station-report-confirm="A02"]');
  await p.evaluate(() => closeReport()); await t.open(p, "B"); await wait(500); t.db.log.push("乙單有鈕 " + await p.locator('#singleStationReportPanel [data-station-report-confirm="A02"]').count());
  await t.hold(p, 3000).catch(() => t.db.log.push("沒有鈕")); await wait(3000); t.db.log.push(await st(p)); assert.equal(t.db.finals.length, 0); assert.equal(t.db.records.size, 0);
});
await scenario("N2b 同上但乙單把數字改成剛好同件數52", {}, async t => {
  const p = await t.load(); await t.open(p); await t.fill(p, 62, 0); await t.big(p); await p.waitForSelector('#singleStationReportPanel [data-station-report-confirm="A02"]');
  await p.evaluate(() => closeReport()); await t.open(p, "B"); await p.evaluate(() => { document.querySelector("#completedQty").value = "57"; updateReportCounterPreview(); machtileRenderSingleStationReport(); });
  t.db.log.push("乙單有鈕 " + await p.locator('#singleStationReportPanel [data-station-report-confirm="A02"]').count()); await t.hold(p, 3000).catch(() => t.db.log.push("沒有鈕")); await wait(3000); t.db.log.push(await st(p)); assert.equal(t.applied("A").length, 0);
});
await scenario("N3 甲單0件完工預覽沒按，開乙單長按", {}, async t => {
  const p = await t.load(); await t.open(p); await t.big(p); await p.waitForSelector('#singleStationReportPanel [data-zero-finish-confirm="A02"]');
  await p.evaluate(() => closeReport()); await t.open(p, "B"); await wait(500); t.db.log.push("乙單有鈕 " + await p.locator('[data-zero-finish-confirm="A02"]').count()); await t.hold(p, 3000).catch(() => t.db.log.push("沒有鈕")); await wait(3000); t.db.log.push(await st(p));
  assert.equal(t.db.records.size, 0); assert.equal(t.db.closes.length, 0);
});
await scenario("N4 同一張單：提醒後關掉再開，直接長按", { soft: true }, async t => {
  const p = await t.load(); await t.open(p); await t.fill(p, 62, 1); await t.big(p); await p.waitForSelector('#singleStationReportPanel [data-station-report-preview-ack="A02"]'); await p.evaluate(() => closeReport()); await t.open(p); await wait(500);
  t.db.log.push("卡片寫 " + (await p.locator("#singleStationReportPanel .station-report-confirm-card").innerText()).replace(/\s+/g, " ")); await t.hold(p); await t.until(() => t.db.mes.A.closed, 8000); await wait(800); t.db.log.push(await st(p)); one(t, "A", 51, 1);
});
await scenario("N5 同一張單：提醒後重新讀資料，再長按", { soft: true }, async t => {
  const p = await t.load(); await t.open(p); await t.fill(p, 62, 1); await t.big(p); await p.waitForSelector('#singleStationReportPanel [data-station-report-preview-ack="A02"]');
  await p.evaluate(async () => { await loadFromSupabase(); renderAll(); }); await wait(1500); await t.hold(p); await t.until(() => t.db.mes.A.closed, 8000); await wait(800); t.db.log.push(await st(p)); one(t, "A", 51, 1);
});
await scenario("N6 同一張單：道次對照讀不到時長按", { soft: true }, async t => {
  const p = await t.load(); await t.open(p); await t.fill(p, 62, 1); await t.big(p); await p.waitForSelector('#singleStationReportPanel [data-station-report-preview-ack="A02"]');
  await p.evaluate(() => { machtileBatchState.stationReportIdentityByProcess = new Map(); }); await t.hold(p); await wait(3000); const [, message] = await st(p);
  assert.equal(t.db.finals.length, 0); assert.match(message, /工序資料還沒讀到/);
});
await scenario("N7 同一張單選好不良原因後重新讀資料、重畫，原因要留著", {}, async t => {
  const p = await t.load(); await t.open(p, "B"); await t.fill(p, 40, 1); const r = () => p.evaluate(() => machtileBatchRow("A02").failReasonCode);
  if (await p.locator("#defectKindsField [data-dk-field]").count()) { // 兩格不良：重讀＝總數跟不良整張清掉（一格版也清總數）→ 不能直接送；重填後送出的件數、原因要對
    const total = () => p.locator("#completedQty").inputValue(); assert.equal(await total(), "40", "重讀前真的有填");
    await p.evaluate(async () => { renderAll(); machtileRenderStationReportSurfaces(); await loadFromSupabase(); machtileRenderStationReportSurfaces(); }); await wait(1500);
    assert.equal(await total(), "", "重讀後總數清空"); await t.big(p); await wait(2500); assert.equal(t.db.finals.length, 0, "沒重填不能送");
    await t.fill(p, 40, 1); await t.big(p); await t.hold(p); await t.until(() => t.applied("B").length === 1); assert.equal(t.db.finals.length, 1);
    assert.deepEqual([t.db.finals[0].p_good_qty, t.db.finals[0].p_fail_qty, t.db.finals[0].p_fail_reason_code], [34, 1, "尺寸不良"]); return;
  }
  const got = [await r()]; await p.evaluate(async () => { renderAll(); machtileRenderStationReportSurfaces(); await loadFromSupabase(); machtileRenderStationReportSurfaces(); }); await wait(1500); got.push(await r()); await p.evaluate(() => switchView("batchLathe")); await wait(2500); got.push(await r()); t.db.log.push(got);
  assert.deepEqual(got, Array(3).fill("尺寸不良"));
});
await scenario("N8 批次頁先填乙單原因，再開甲單單張，回批次", {}, async t => {
  const p = await t.load(); await t.open(p, "A"); await t.fill(p, 62, 1); await p.evaluate(() => closeReport()); await batchOpen(p, "B"); await p.evaluate(() => switchView("dashboard")); await t.open(p, "B"); await t.fill(p, 40, 0); await t.big(p); await t.hold(p, 6000).catch(() => t.db.log.push("乙單沒有鈕")); await t.until(() => t.db.mes.B.closed, 6000); t.db.log.push(await t.err(p)); one(t, "B", 35, 0);
});
await scenario("N9 甲單正式送出沒到雲端，開乙單按畫面上的重送", { loseRequest: true }, async t => {
  const p = await t.load(); await t.open(p); await t.fill(p, 62, 1); await t.big(p); await t.hold(p); await t.until(() => t.db.log.includes("lost-request")); await wait(1500); await p.evaluate(() => closeReport()); await t.open(p, "B"); await wait(500);
  const b = p.locator("[data-station-report-recovery-resend]:visible"); t.db.log.push("乙單畫面重送鈕 " + await b.count(), (await p.locator("#singleStationReportPanel").innerText()).replace(/\s+/g, " ").slice(0, 260)); if (await b.count()) { await b.first().click(); await wait(4000); } t.db.log.push(await st(p));
  assert.equal(t.recs("B").length, 0);
});
for (const how of ["不換單", "換乙單"]) await scenario("N10 甲單已進工廠但回應掉了，按查詢原報工狀態：" + how, { loseReply: true }, async t => {
  const p = await t.load(); await t.open(p); await t.fill(p, 62, 1); await t.big(p); await t.hold(p); assert.ok(await t.until(() => t.applied("A").length === 1)); await wait(1500); await p.evaluate(() => closeReport()); await t.open(p, how === "換乙單" ? "B" : "A"); await wait(500);
  const b = p.locator('#singleStationReportPanel [data-station-report-reconcile="A02"]'); t.db.log.push("查詢鈕 " + await b.count()); if (await b.count()) await b.click(); await wait(4000); t.db.log.push(await st(p));
  const wrong = t.recs("B").length; if (wrong) { await t.load(p); await wait(8000); t.db.log.push("重整後紀錄 甲" + t.recs("A").length + " 乙" + t.recs("B").length); } assert.equal(wrong, 0, "甲單紀錄寫到乙單"); await t.load(p); await t.until(() => t.recs("A").length === 1, 12000); t.db.log.push("重整後"); one(t, "A", 51, 1);
});
await scenario("N1d 批次頁選B單提醒，被清掉後照字重填重送一次", { soft: true, softK: "B" }, async t => {
  const p = await t.load(); await batchOpen(p, "B"); for (let i = 0; i < 3 && !t.applied("B").length; i++) { await batchSend(p, 40); await holdB(p); await wait(4000); t.db.log.push((await st(p))[1] || "ok"); } assert.equal(t.applied("B").length, 1); assert.equal(t.recs("B").length, 1);
});
await scenario("N11 批次頁乙單提醒沒按，開甲單單張按下去", { soft: true, softK: "B" }, async t => {
  const p = await t.load(); await batchOpen(p, "B"); await batchSend(p, 40); await p.locator(`${root2} [data-station-report-preview-ack="A02"]`).waitFor(); await t.open(p, "A"); await wait(500); const n = await p.locator('#singleStationReportPanel [data-station-report-preview-ack="A02"]').count(); t.db.log.push("甲單畫面有鈕 " + n); if (n) await t.hold(p); await wait(3500); t.db.log.push(await st(p)); assert.equal(t.db.finals.length, 0); assert.equal(t.db.records.size, 0);
});
await scenario("N13 甲單跳代收貨框沒按，關掉改開乙單", { receipt: true }, async t => {
  const p = await t.load(); await t.open(p); await t.fill(p, 62, 0); await t.big(p); await p.locator("#machtileOutsourceReceiptDialog").waitFor({ timeout: 10000 }); t.db.log.push("框有出現");
  await p.evaluate(() => closeReport()); await t.open(p, "B"); await wait(1500); t.db.log.push("乙單畫面框數 " + await p.locator("#machtileOutsourceReceiptDialog:visible .outsource-receipt-dialog").count(), await st(p)); await t.hold(p, 2000).catch(() => t.db.log.push("沒有長按鈕")); await wait(2000); assert.equal(t.db.finals.length, 0); assert.equal(t.db.records.size, 0);
});
await scenario("N14 批次頁乙單提醒後同一列改選甲單再按確認", { soft: true, softK: "B" }, async t => {
  const p = await t.load(); await batchOpen(p, "B"); await batchSend(p, 40); await p.locator(`${root2} [data-station-report-preview-ack="A02"]`).waitFor();
  await p.locator(`${root2} [data-batch-order="A02"]`).selectOption(O.A.pr); await wait(500);
  const h = p.locator(`${root2} [data-station-report-preview-ack="A02"]`); if (await h.count()) await holdB(p); await wait(2500); t.db.log.push(await st(p));
  assert.equal(t.db.finals.length, 0); assert.equal(t.db.records.size, 0);
});
await scenario("S2 換人登入、雲端還沒同步、同數量再報一次、提醒都按確認", { soft: true }, async t => {
  const p = await t.load(); const u = id(700); t.db.cmds.set(u, { command_uuid: u, command_type: "report", status: "applied", good_qty: 51, fail_qty: 1, order: "A" });
  Object.assign(t.db.mes.A, { g: 61, f: 1, u: [u] });   // 前一個人已報 51/1；雲端還停在 10/0
  await t.open(p); await t.fill(p, 62, 1); await t.big(p); await t.hold(p); await wait(3000);
  for (let i = 0; i < 3; i++) { const a = p.locator('#singleStationReportPanel [data-station-report-ack="A02"]'); if (!await a.isVisible().catch(() => false)) break; t.db.log.push("再次確認 " + (i + 1)); await a.click(); await wait(3000); }
  t.db.log.push(await st(p)); assert.ok(t.db.finals.length >= 1, "有送到工廠"); assert.deepEqual([t.db.mes.A.g, t.db.mes.A.f], [61, 1], "不可以重複算"); assert.equal(t.db.records.size, 0);
  assert.equal([...t.db.cmds.values()].at(-1).reject_code, "REPORTED_BASELINE_CHANGED");
});
await browser.close(); server.close(); console.log(`${pass} ok, ${bad.length} FAIL: ${bad.join("；")}`); process.exit(bad.length ? 1 : 0);
