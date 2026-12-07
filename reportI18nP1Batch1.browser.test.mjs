import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

const playwrightModule = process.env.MACHTILE_PLAYWRIGHT_MODULE;
if (!playwrightModule) throw new Error("MACHTILE_PLAYWRIGHT_MODULE is required");
const playwright = await import(pathToFileURL(playwrightModule).href);
const { chromium } = playwright.default || playwright;
const i18nSource = await readFile(new URL("./i18n.js", import.meta.url), "utf8");

test("Vietnamese report batch renders without Han text and zh-Hant remains exact", async (t) => {
  const server = http.createServer((req, res) => {
    if (req.url === "/i18n.js") {
      res.writeHead(200, { "content-type": "text/javascript; charset=utf-8" });
      res.end(i18nSource);
      return;
    }
    res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    res.end('<!doctype html><meta charset="utf-8"><form id="reportBatch"></form><script src="/i18n.js"></script>');
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const browser = await chromium.launch({ headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.goto(`http://127.0.0.1:${server.address().port}/`);

  const keys = [
    "report_validation_total_required", "report_validation_qty_nonnegative",
    "station_report_confirmation_info", "station_report_confirmation_qty",
    "station_report_hold_confirm", "station_report_edit_repreview",
    "station_report_preview_hint", "station_report_factory_calculating",
    "station_report_factory_no_response", "station_report_title",
    "station_report_preview_confirm", "station_report_defect_reason_required",
    "station_report_preview_button"
  ];
  const vi = await page.evaluate((selected) => {
    MachTileI18n.setLanguage("vi");
    const host = document.querySelector("#reportBatch");
    host.textContent = selected.map((key) => MachTileI18n.t(key, {
      good: 3, bad: 1, available: 8, seconds: 12
    })).join("\n");
    return host.textContent;
  }, keys);
  assert.doesNotMatch(vi, /\p{Script=Han}/u);
  assert.match(vi, /Nhấn giữ 0,8 giây/);

  const zh = await page.evaluate(() => {
    MachTileI18n.setLanguage("zh-Hant");
    return [
      MachTileI18n.t("report_validation_total_required"),
      MachTileI18n.t("station_report_confirmation_qty", { good: 3, bad: 1, available: 8 }),
      MachTileI18n.t("station_report_preview_button")
    ];
  });
  assert.deepEqual(zh, ["請填寫工件總數。", "本次良 3／不良 1；目前可報 8", "先預覽，不寫入舊 MES"]);
});
