import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const root = path.dirname(fileURLToPath(import.meta.url));
const moduleUrl = process.env.MACHTILE_PLAYWRIGHT_MODULE ? pathToFileURL(process.env.MACHTILE_PLAYWRIGHT_MODULE).href : "playwright";
const { chromium } = (await import(moduleUrl)).default || await import(moduleUrl);

test("batch 5 report form and preview text switch language in Chromium", async (t) => {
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
  assert.match(await page.locator('[data-report-section="workStart"] .report-section-head span').textContent(), /Bắt đầu gia công/);
  assert.match(await page.locator("#reportQtyHelp").textContent(), /bộ đếm của máy/);
  assert.match(await page.locator('label[for="workTotalQty"]').textContent(), /Tổng số sản phẩm/);
  assert.match(await page.locator('.checklist-card label').first().textContent(), /Kích thước chính/);
  assert.match(await page.locator('[data-report-section="finish"] .report-section-head span').textContent(), /Lần báo cuối/);
  assert.match(await page.locator('[data-report-section="abnormal"] .report-section-head span').textContent(), /Chỉ tạo khi/);
  assert.doesNotMatch(await page.locator("#reportCounterPreview").textContent(), /\p{Script=Han}/u);
  assert.doesNotMatch(await page.evaluate(() => window.MachTileI18n.t("counter_rate_warning", { max: 10, quantity: 20 })), /\p{Script=Han}/u);
  assert.doesNotMatch(await page.evaluate(() => window.MachTileI18n.t("station_report_route_summary", { current: 2, total: 4, reported: 12, quantity: 20 })), /\p{Script=Han}/u);
  await page.evaluate(() => { window.MachTileI18n.setLanguage("zh-Hant"); window.machtileApplyReportFormTranslations(); });
  assert.equal(await page.locator("#reportQtyHelp").textContent(), "報工請照機台計數器填累計數量");
  assert.equal(await page.evaluate(() => window.MachTileI18n.t("station_report_route_summary", { current: 2, total: 4, reported: 12, quantity: 20 })), "第 2／共 4 道・本道累計已報 12／20 件");
});
