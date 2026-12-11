import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const appRoot = path.dirname(fileURLToPath(import.meta.url));
const iterations = 10;
const pw = await import(pathToFileURL(process.env.MACHTILE_PLAYWRIGHT_MODULE).href);
const { chromium } = pw.default || pw;
const mime = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8" };
const server = createServer(async (req, res) => {
  const pathname = new URL(req.url, "http://localhost").pathname;
  const file = path.resolve(appRoot, `.${decodeURIComponent(pathname === "/" ? "/index.html" : pathname)}`);
  if (!file.startsWith(path.resolve(appRoot) + path.sep)) { res.writeHead(403); return res.end(); }
  try { const body = await readFile(file); res.writeHead(200, { "Content-Type": mime[path.extname(file)] || "application/octet-stream" }); res.end(body); }
  catch { res.writeHead(404); res.end(); }
});
await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
const base = `http://127.0.0.1:${server.address().port}`;
const fakeOrigin = "https://preview-race-fixture.invalid";
const id = n => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const tenantId = id(1), orderId = id(101), processId = id(304), userId = id(901);
const results = [];
const blockedExternal = [];
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

const browser = await chromium.launch(process.env.MACHTILE_CHROMIUM_EXECUTABLE ? { executablePath: process.env.MACHTILE_CHROMIUM_EXECUTABLE } : {});
try {
  for (const role of ["admin", "manager"]) {
    for (let iteration = 1; iteration <= iterations; iteration += 1) {
      let previewRequests = 0;
      let pendingOnce = role === "admin" && iteration === 1;
      let pendingOutcome = "success";
      const context = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: "block" });
      await context.route("**/*", async route => {
        const req = route.request();
        const url = new URL(req.url());
        const p = url.pathname;
        const json = (body, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
        if (url.origin === base) {
          if (p === "/config.js") return route.fulfill({ status: 200, contentType: "text/javascript", body: `window.MACHTILE_CONFIG={authMode:"dev-nologin",supabaseUrl:"${fakeOrigin}",supabaseAnonKey:"test",useSupabase:true,enableStationReport:true,stationReportMachines:["A04"],reportTotalSemanticsEnabled:false,enableOutboxSubmit:false,disableServiceWorker:true};` });
          return route.continue();
        }
        if (url.origin !== fakeOrigin) { blockedExternal.push(req.url()); return route.abort(); }
        if (p.endsWith("/rpc/machtile_get_station_report_guard_config")) return json({ factory_synced: true, machine_code: "A04", report_enabled: true, report_enabled_machines: { A04: true }, fail_reason_codes: ["other"] });
        if (p.endsWith("/v_work_order_cards")) return json([{ id: orderId, tenant_id: tenantId, work_order_no: "WO-RACE", part_no: "RACE", part_name: "preview race", quantity: 1000, due_date: "2026-12-31", priority: "normal", work_order_status: "in_progress", current_process_id: processId, current_process_name: "CNC", current_process_status: "running", machine_name: "A04", qty_completed: 920, qty_defect: 0, progress_percent: 92, current_process_off_station: false }]);
        if (p.endsWith("/v_machine_management_cards")) return json([{ id: id(201), machine_code: "A04", machine_name: "A04", machine_type: "CNC", status: "running", display_order: 1 }]);
        if (p.endsWith("/work_order_processes") && (url.searchParams.get("select") || "").includes("legacy_index_sn")) return json([{ id: processId, legacy_index_sn: 1, manufacture_ii_id: "MII-RACE", simulation_id: "SIM-RACE", work_orders: { part_no: "RACE" } }]);
        if (p.endsWith("/work_order_processes") && (url.searchParams.get("select") || "").includes("machines!")) return json([{ id: processId, tenant_id: tenantId, process_order: 1, process_name: "CNC", process_type: "cnc", status: "running", qty_completed: 920, manufacture_ii_id: "MII-RACE", simulation_id: "SIM-RACE", work_orders: { id: orderId, work_order_no: "WO-RACE", part_no: "RACE", part_name: "preview race", quantity: 1000, due_date: "2026-12-31", status: "in_progress" }, machines: { id: id(201), machine_code: "A04" } }]);
        if (p.endsWith("/work_order_processes") && (url.searchParams.get("select") || "").includes("qty_completed")) return json([{ id: processId, qty_completed: 920, qty_defect: 0 }]);
        if (p.endsWith("/app_users")) return json([{ id: userId, name: "Race Operator", legacy_user_id: "TEST-001" }]);
        if (p.endsWith("/rpc/batch_report_progress")) return json([{ process_id: processId, legacy_output: 920, legacy_fail: 0, pending_output: 0, pending_fail: 0, pending_count: 0, last_report_at: "2026-12-08T00:00:00Z", actual_start_at: "2026-12-08T00:00:00Z" }]);
        if (p.endsWith("/production_reports") && req.method() === "GET") return json([{ process_id: processId, report_type: "dailyStart", report_payload: { machine_qty: 920 }, user_id: userId, operator_ids: [userId], created_at: "2026-12-08T00:00:00Z" }]);
        if (p.endsWith("/station_commands") && req.method() === "GET") {
          if ((url.searchParams.get("status") || "").includes("pending")) {
            if (pendingOnce) { pendingOnce = false; return json([{ command_uuid: id(777), status: "pending" }]); }
            if (pendingOutcome === "exception") { pendingOutcome = "success"; return route.abort("connectionreset"); }
            return json([]);
          }
          return json([{ machine_code: "A04", command_type: "start", status: "applied", requested_at: "2026-12-08T00:00:00Z", applied_at: "2026-12-08T00:00:00Z" }]);
        }
        if (p.endsWith("/rpc/machtile_submit_station_report")) {
          const body = req.postDataJSON();
          if (body.p_preview) previewRequests += 1;
          await sleep(350);
          return json({ command_uuid: body.p_command_uuid, command_type: "report_preview", status: "previewed", preview_result: { command_uuid: body.p_command_uuid, status: "previewed", allowed: true, hard: false, guard_code: null, message: "ok", available: 999, legacy_snapshot: { report: { guard: { code: "", hard: false, message: "ok", Details: { available: 999 } } } } } });
        }
        if (p.includes("/rest/v1/") || p.includes("/auth/v1/")) return json([]);
        return json({});
      });
      const page = await context.newPage();
      await page.goto(base, { waitUntil: "domcontentloaded" });
      await page.waitForFunction(() => document.getElementById("dataSourceLabel")?.textContent.includes("Supabase"));
      if (role === "admin" && iteration === 1) {
        assert.deepEqual(
          await page.evaluate(() => [machtileStationReportPreviewLockKey("a04"), machtileStationReportPreviewLockKey("A04 ")]),
          ["A04", "A04"],
          "trimmed case variants must share one preview-entry lock key",
        );
      }
      await page.evaluate(r => { machtileAuthState.role = r; }, role);
      await page.locator("[data-open-report]:visible").first().click();
      await page.locator('#reportForm [data-report-type="noon"]').click();
      await page.locator("#completedQty").fill("930");
      await page.waitForFunction(() => document.querySelector('#singleStationReportPanel [data-station-report-preview="A04"]'));
      await page.evaluate(operatorId => {
        document.getElementById("machtileOperatorList")?.remove();
        const list = document.createElement("div"); list.id = "machtileOperatorList";
        list.innerHTML = `<input type="checkbox" value="${operatorId}" data-mapped="1" checked>`;
        document.body.append(list);
        list.querySelector("input").dispatchEvent(new Event("change", { bubbles: true }));
      }, userId);
      const button = page.locator('#singleStationReportPanel [data-station-report-preview="A04"]');
      if (!(await button.isVisible())) await page.locator("[data-station-report-tech] summary").click();
      if (role === "admin" && iteration === 1) {
        await button.click();
        await page.waitForFunction(() => Boolean(machtileStationReportState(machtileBatchRow("A04")).error));
        assert.equal(previewRequests, 0, "pending-report validation must return before the preview RPC");
        assert.equal(await button.isEnabled(), true, "the lock must release after a blocked validation result");
      }
      const clicks = [button.click({ timeout: 2000 }), button.click({ timeout: 2000 })];
      const clickResults = await Promise.allSettled(clicks);
      await page.waitForTimeout(900);
      results.push({ role, iteration, previewRequests, clickResults: clickResults.map(x => x.status), phase: await page.evaluate(() => machtileStationReportState(machtileBatchRow("A04")).phase) });
      if (role === "admin" && iteration === 1) {
        const flowState = () => page.evaluate(() => {
          const flow = machtileStationReportState(machtileBatchRow("A04"));
          const retryButton = document.querySelector('#singleStationReportPanel [data-station-report-preview="A04"]');
          return { phase: flow.phase, error: flow.error, disabled: retryButton?.disabled };
        });
        assert.deepEqual(await flowState(), { phase: "previewed", error: "", disabled: true }, "a blocked second click must not leave a residual flow error");

        const resetPreview = () => page.evaluate(() => {
          const flow = machtileStationReportState(machtileBatchRow("A04"));
          flow.phase = "idle";
          flow.preview = null;
          flow.result = null;
          machtileRenderStationReportSurfaces();
        });
        await resetPreview();
        assert.equal((await flowState()).disabled, false, "the preview button must become available again after leaving the completed preview state");

        await button.click();
        await page.waitForFunction(() => machtileStationReportState(machtileBatchRow("A04")).phase === "submitting-preview");
        await page.waitForFunction(() => machtileStationReportState(machtileBatchRow("A04")).phase === "previewed");
        assert.equal(previewRequests, 2, "the lock must release after success so preview can be clicked again");

        await resetPreview();
        pendingOutcome = "exception";
        await button.click();
        await page.waitForFunction(() => Boolean(machtileStationReportState(machtileBatchRow("A04")).error));
        assert.equal(previewRequests, 2, "a pending-check exception must return before the preview RPC");
        assert.equal((await flowState()).disabled, false, "the button must recover after an exception before submission");
        await button.click();
        await page.waitForFunction(() => machtileStationReportState(machtileBatchRow("A04")).phase === "submitting-preview");
        await page.waitForFunction(() => machtileStationReportState(machtileBatchRow("A04")).phase === "previewed");
        assert.equal(previewRequests, 3, "the finally path must release the lock after an exception");
      }
      await context.close();
    }
  }
  assert.deepEqual(blockedExternal, [], "zero non-local requests attempted");
} finally {
  await browser.close();
  await new Promise(resolve => server.close(resolve));
}
assert.equal(results.length, 20, "admin and manager each ran 10 iterations");
assert.ok(results.every(row => row.previewRequests === 1), "every rapid double click must create exactly one preview RPC");
console.log(JSON.stringify({ distribution: Object.fromEntries(["admin", "manager"].map(role => [role, results.filter(x => x.role === role).reduce((m, x) => ({ ...m, [x.previewRequests]: (m[x.previewRequests] || 0) + 1 }), {})])), blockedExternal }));
