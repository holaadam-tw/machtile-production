import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const root = path.dirname(fileURLToPath(import.meta.url));
const moduleUrl = process.env.MACHTILE_PLAYWRIGHT_MODULE ? pathToFileURL(process.env.MACHTILE_PLAYWRIGHT_MODULE).href : "playwright";
const { chromium } = (await import(moduleUrl)).default || await import(moduleUrl);

test("batch 6 machine-card and finish feedback translations render in Chromium", async (t) => {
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
  const vi = await page.evaluate(() => [
    window.MachTileI18n.t("machine_card_idle"),
    window.MachTileI18n.t("machine_card_program_diff", { version: "V2" }),
    window.MachTileI18n.t("finish_close_pending_message"),
    window.MachTileI18n.t("station_report_pending_submit"),
  ]);
  assert.deepEqual(vi, ["Đang rảnh", "Khác với V2", "Báo hoàn tất đã thành công; đang yêu cầu Factory đóng công đoạn MES cũ.", "Máy này đang gửi một báo công; hãy chờ gửi xong rồi báo tiếp."]);
  for (const text of vi) assert.doesNotMatch(text, /\p{Script=Han}/u);
  await page.evaluate(() => window.MachTileI18n.setLanguage("zh-Hant"));
  assert.equal(await page.evaluate(() => window.MachTileI18n.t("finish_close_failed_message", { error: "逾時" })), "完工報工已成功；逾時");
});
