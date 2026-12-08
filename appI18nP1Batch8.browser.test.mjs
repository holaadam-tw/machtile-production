import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const root = path.dirname(fileURLToPath(import.meta.url));
const moduleUrl = process.env.MACHTILE_PLAYWRIGHT_MODULE ? pathToFileURL(process.env.MACHTILE_PLAYWRIGHT_MODULE).href : "playwright";
const { chromium } = (await import(moduleUrl)).default || await import(moduleUrl);

test("batch 8 pool, start and report feedback translations render in Chromium", async (t) => {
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
  const rendered = await page.evaluate(() => ({
    replace: window.MachTileI18n.t("pool_replace_stopped_button"),
    current: window.MachTileI18n.t("pool_replace_current", { order: "WO-8", step: " N3" }),
    resend: window.MachTileI18n.t("station_cmd_daily_resend", { quantity: 12 }),
    pause: window.MachTileI18n.t("pause_failed", { message: "timeout" }),
    report: window.MachTileI18n.t("report_guard_not_loaded"),
  }));
  assert.deepEqual(rendered, {
    replace: "Đổi sang lệnh này (không đóng trạm)",
    current: "Đang gắn: WO-8 N3",
    resend: "Gửi lại bắt đầu hôm nay (số lượng 12)",
    pause: "Tạm dừng thất bại: timeout",
    report: "Kiểm tra báo công thông minh chưa tải; lần này chưa gửi báo công nào.",
  });
  for (const text of Object.values(rendered)) assert.doesNotMatch(text, /\p{Script=Han}/u);
  await page.evaluate(() => window.MachTileI18n.setLanguage("zh-Hant"));
  assert.equal(await page.evaluate(() => window.MachTileI18n.t("station_cmd_daily_qty_status", { quantity: 12, status: "已記錄" })), "今日開工數量 12：已記錄");
});
