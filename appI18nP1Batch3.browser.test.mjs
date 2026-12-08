import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const root = path.dirname(fileURLToPath(import.meta.url));
const moduleUrl = process.env.MACHTILE_PLAYWRIGHT_MODULE ? pathToFileURL(process.env.MACHTILE_PLAYWRIGHT_MODULE).href : "playwright";
const { chromium } = (await import(moduleUrl)).default || await import(moduleUrl);
const keys = ["feedback_department_access_submit_failed","feedback_machine_list_load_failed_disabled","feedback_process_route_stale","feedback_process_route_load_failed","feedback_preplan_success","feedback_preplan_refresh_failed","feedback_preplan_failed","feedback_retry","feedback_schedule_updated","feedback_schedule_update_failed_detail","feedback_station_network_checking","feedback_resend_same","feedback_sending","feedback_resend","feedback_not_this_order","feedback_previous_submit_uncertain","feedback_command_not_returned","feedback_command_poll_timeout","feedback_outbox_failed","feedback_reported_quantity_changed"];

test("batch 3 feedback renders Vietnamese without Han and preserves zh-Hant", async (t) => {
  const server = createServer(async (req, res) => {
    const relative = decodeURIComponent(new URL(req.url, "http://localhost").pathname === "/" ? "/index.html" : new URL(req.url, "http://localhost").pathname);
    if (relative === "/config.js") { res.writeHead(200, { "content-type": "text/javascript; charset=utf-8" }); res.end('window.MACHTILE_CONFIG={authMode:"dev",useSupabase:false,disableServiceWorker:true,oauthEnabled:false,hmcFixedStagingEnabled:false};'); return; }
    try { const body = await readFile(path.join(root, relative)); res.writeHead(200, { "content-type": path.extname(relative) === ".js" ? "text/javascript; charset=utf-8" : "text/html; charset=utf-8" }); res.end(body); }
    catch { res.writeHead(404); res.end("not found"); }
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const browser = await chromium.launch({ headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.addInitScript(() => localStorage.setItem("machtile.language", "vi"));
  await page.goto(`http://127.0.0.1:${server.address().port}/`, { waitUntil: "domcontentloaded" });
  const vi = await page.evaluate((items) => items.map((key) => window.MachTileI18n.t(key, { error: "E42", count: 3 })), keys);
  for (const value of vi) assert.doesNotMatch(value, /\p{Script=Han}/u);
  await page.evaluate(() => window.MachTileI18n.setLanguage("zh-Hant"));
  assert.equal(await page.evaluate(() => window.MachTileI18n.t("feedback_reported_quantity_changed")), "已報數量已改變，請重新預覽後再送出");
  assert.equal(await page.evaluate(() => window.MachTileI18n.t("feedback_schedule_update_failed_detail", { error: "E42 原始訊息" })), "排程更新失敗：E42 原始訊息");
});
