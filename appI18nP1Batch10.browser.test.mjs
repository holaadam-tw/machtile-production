import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const root = path.dirname(fileURLToPath(import.meta.url));
const moduleUrl = process.env.MACHTILE_PLAYWRIGHT_MODULE ? pathToFileURL(process.env.MACHTILE_PLAYWRIGHT_MODULE).href : "playwright";
const { chromium } = (await import(moduleUrl)).default || await import(moduleUrl);

test("batch 10 Vietnamese error categories and fragments render in Chromium", async (t) => {
  const server = createServer(async (req, res) => {
    const pathname = new URL(req.url, "http://localhost").pathname;
    const relative = decodeURIComponent(pathname === "/" ? "/index.html" : pathname);
    if (relative === "/config.js") {
      res.writeHead(200, { "content-type": "text/javascript; charset=utf-8" });
      res.end('window.MACHTILE_CONFIG={authMode:"dev",useSupabase:false,disableServiceWorker:true,oauthEnabled:false,hmcFixedStagingEnabled:false};');
      return;
    }
    try {
      const body = await readFile(path.join(root, relative));
      res.writeHead(200, { "content-type": path.extname(relative) === ".js" ? "text/javascript; charset=utf-8" : "text/html; charset=utf-8" });
      res.end(body);
    } catch { res.writeHead(404); res.end("not found"); }
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const browser = await chromium.launch({ headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.addInitScript(() => localStorage.setItem("machtile.language", "vi"));
  await page.goto(`http://127.0.0.1:${server.address().port}/`, { waitUntil: "domcontentloaded" });

  const results = await page.evaluate(() => {
    const pairs = [
      ["feedback_reported_quantity_changed", "simple_block_changed"],
      ["report_followup_record_unconfirmed", "simple_report_unconfirmed"],
      ["report_followup_failed", "simple_report_unconfirmed"],
      ["station_report_result_unconfirmed", "simple_report_unconfirmed"],
      ["report_original_unconfirmed", "simple_report_unconfirmed"],
      ["report_guard_not_loaded", "simple_block_unavailable"],
      ["station_report_data_incomplete", "simple_block_unavailable"],
    ];
    return {
      categories: pairs.map(([key, category]) => ({ key, actual: machtileSimpleReportPlainError(window.MachTileI18n.t(key, { message: "TIMEOUT-42" })), expected: window.MachTileI18n.t(category) })),
      fragments: [
        window.MachTileI18n.t("common_not_provided"),
        window.MachTileI18n.t("pool_replace_step_suffix", { step: 3 }),
        window.MachTileI18n.t("common_just_now"),
        window.MachTileI18n.t("report_result_quantity", { good: 8, bad: 2 }),
        window.MachTileI18n.t("report_result_attachment", { count: 4 }),
        window.MachTileI18n.t("report_result_attachment_pending"),
      ],
    };
  });
  for (const row of results.categories) assert.equal(row.actual, row.expected, row.key);
  for (const text of results.fragments) assert.doesNotMatch(text, /\p{Script=Han}/u);
});
