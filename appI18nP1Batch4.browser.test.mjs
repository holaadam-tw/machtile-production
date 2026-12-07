import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const root = path.dirname(fileURLToPath(import.meta.url));
const moduleUrl = process.env.MACHTILE_PLAYWRIGHT_MODULE ? pathToFileURL(process.env.MACHTILE_PLAYWRIGHT_MODULE).href : "playwright";
const { chromium } = (await import(moduleUrl)).default || await import(moduleUrl);
const keys = ["dispatch_command_pending_confirm","station_cmd_start_title","station_cmd_stop_title","station_cmd_legacy_status","station_cmd_other_orders_confirm","batch_command_wait_confirm","batch_command_service_unavailable","batch_command_confirm","batch_command_resend_same","batch_select_operator","batch_no_dispatch","batch_reported_good","batch_status_running","batch_daily_start","batch_operator","batch_current_defect"];

test("batch 4 confirmation and batch-report text switches language in Chromium", async (t) => {
  const server = createServer(async (req, res) => {
    const pathname = new URL(req.url, "http://localhost").pathname;
    const relative = decodeURIComponent(pathname === "/" ? "/index.html" : pathname);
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
  const vi = await page.evaluate((items) => items.map((key) => window.MachTileI18n.t(key, { action: "Bắt đầu", machines: "A01, A02" })), keys);
  for (const value of vi) assert.doesNotMatch(value, /\p{Script=Han}/u);
  await page.evaluate(() => window.MachTileI18n.setLanguage("zh-Hant"));
  assert.equal(await page.evaluate(() => window.MachTileI18n.t("batch_command_confirm", { action: "批次停工", machines: "A01、A02" })), "批次停工：A01、A02");
  assert.equal(await page.evaluate(() => window.MachTileI18n.t("station_cmd_other_orders_confirm")), "；請確認你現在做的就是上面這張。");
});
