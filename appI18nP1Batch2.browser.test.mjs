import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const root = path.dirname(fileURLToPath(import.meta.url));
const moduleUrl = process.env.MACHTILE_PLAYWRIGHT_MODULE ? pathToFileURL(process.env.MACHTILE_PLAYWRIGHT_MODULE).href : "playwright";
const playwright = await import(moduleUrl);
const { chromium } = playwright.default || playwright;
const keys = ["session_install_app", "tablet_station_available", "tablet_station_disabled", "tablet_station_processing", "tablet_station_pending", "tablet_station_demo_cnc", "tablet_station_empty", "tablet_work_planned", "tablet_work_completed", "tablet_work_remaining", "tablet_work_defect", "tablet_work_due", "tablet_work_view_detail", "dispatch_reported_qty", "dispatch_set_current_order", "dispatch_machine_processes", "dispatch_machine_processes_empty", "dispatch_unassigned_same_department", "dispatch_unassigned_rule", "dispatch_unassigned_empty", "schedule_position", "schedule_current_processing", "schedule_qty_due", "schedule_move_forward", "schedule_move_backward", "schedule_set_hold", "schedule_choose_assignment_for", "schedule_choose_machine", "schedule_assign_machine", "schedule_machine_empty", "schedule_edit_hint", "schedule_readonly_hint", "schedule_unassigned", "schedule_unassigned_orders", "schedule_drag_assign_suffix", "schedule_assign_first", "schedule_unassigned_empty"];

test("batch 2 operator strings render Vietnamese without Han and preserve Traditional Chinese", async (t) => {
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, "http://localhost");
    const relative = decodeURIComponent(url.pathname === "/" ? "/index.html" : url.pathname);
    if (relative === "/config.js") { res.writeHead(200, { "content-type": "text/javascript; charset=utf-8" }); res.end('window.MACHTILE_CONFIG={authMode:"dev",useSupabase:false,disableServiceWorker:true,oauthEnabled:false,hmcFixedStagingEnabled:false};'); return; }
    const file = path.join(root, relative);
    if (!file.startsWith(root)) { res.writeHead(403); res.end(); return; }
    try { const body = await readFile(file); res.writeHead(200, { "content-type": path.extname(file) === ".js" ? "text/javascript; charset=utf-8" : "text/html; charset=utf-8" }); res.end(body); }
    catch { res.writeHead(404); res.end("not found"); }
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const browser = await chromium.launch({ headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.addInitScript(() => { if (!localStorage.getItem("machtile.language")) localStorage.setItem("machtile.language", "vi"); });
  await page.goto(`http://127.0.0.1:${server.address().port}/`, { waitUntil: "domcontentloaded" });
  const vi = await page.evaluate((batchKeys) => batchKeys.map((key) => window.MachTileI18n.t(key, { date: "2026-12-08", done: 1, total: 2, position: 1, order: "WO-1" })), keys);
  for (const value of vi) assert.doesNotMatch(value, /\p{Script=Han}/u);
  await page.evaluate(() => localStorage.setItem("machtile.language", "zh-Hant"));
  await page.reload({ waitUntil: "domcontentloaded" });
  assert.equal(await page.evaluate(() => window.MachTileI18n.t("tablet_work_view_detail")), "查看工單明細");
  assert.equal(await page.evaluate(() => window.MachTileI18n.t("schedule_qty_due", { done: 1, total: 2, date: "2026-12-08" })), "1/2 件 · 交期 2026-12-08");
});
