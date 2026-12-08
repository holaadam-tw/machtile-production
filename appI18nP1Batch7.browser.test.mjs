import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const root = path.dirname(fileURLToPath(import.meta.url));
const moduleUrl = process.env.MACHTILE_PLAYWRIGHT_MODULE ? pathToFileURL(process.env.MACHTILE_PLAYWRIGHT_MODULE).href : "playwright";
const { chromium } = (await import(moduleUrl)).default || await import(moduleUrl);

test("batch 7 report guard and batch feedback translations render in Chromium", async (t) => {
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
  const rendered = await page.evaluate(() => {
    const node = document.createElement("div");
    node.innerHTML = window.MachTileI18n.t("batch_daily_intro");
    document.body.append(node);
    return {
      guard: window.MachTileI18n.t("report_guard_load_failed"),
      submit: window.MachTileI18n.t("batch_daily_submit_count", { count: 4 }),
      pending: window.MachTileI18n.t("batch_pending_qty", { output: 3, fail: 1 }),
      intro: node.textContent,
      strong: node.querySelector("strong")?.textContent,
    };
  });
  assert.deepEqual(rendered, {
    guard: "Không tải được kiểm tra báo công thông minh; đã chặn gửi. Hãy tải lại cài đặt rồi thử lại.",
    submit: "Gửi bắt đầu hôm nay (4 máy)",
    pending: "Chờ ghi về 3／1",
    intro: "Chọn các máy cần ghi bắt đầu hôm nay; gửi một lần sẽ ghi một bản bắt đầu cho mỗi máy.",
    strong: "bắt đầu hôm nay",
  });
  for (const text of Object.values(rendered)) assert.doesNotMatch(text, /\p{Script=Han}/u);
  await page.evaluate(() => window.MachTileI18n.setLanguage("zh-Hant"));
  assert.equal(await page.evaluate(() => window.MachTileI18n.t("batch_invalid_count", { count: 2 })), "有 2 台要先修正（紅字），全部都還沒送出。");
});
