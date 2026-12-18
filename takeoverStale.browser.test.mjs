import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath, pathToFileURL } from "node:url";

const moduleUrl = process.env.MACHTILE_PLAYWRIGHT_MODULE
  ? pathToFileURL(process.env.MACHTILE_PLAYWRIGHT_MODULE).href : "playwright";
const playwright = await import(moduleUrl);
const { chromium } = playwright.default || playwright;

test("browser shows three localized takeover errors and uses factory text only for unknown codes", async (t) => {
  const browser = await chromium.launch({ headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.setContent("<!doctype html><html><body></body></html>");
  await page.addScriptTag({ path: fileURLToPath(new URL("./i18n.js", import.meta.url)) });
  await page.addScriptTag({ path: fileURLToPath(new URL("./takeoverCore.js", import.meta.url)) });
  const observed = await page.evaluate(() => {
    const output = {};
    for (const language of ["zh-Hant", "vi"]) {
      MachTileI18n.setLanguage(language);
      output[language] = ["STALE", "REVOKED", "TAKEOVER_NOT_ALLOWED"].map((code) =>
        MachTileTakeoverCore.resultText({ phase: "rejected", code }, MachTileI18n.t));
    }
    output.known = MachTileTakeoverCore.resultText(
      { phase: "rejected", code: "STALE", rejectMessage: "工廠指定訊息" }, MachTileI18n.t);
    output.factory = MachTileTakeoverCore.resultText(
      { phase: "rejected", code: "UNKNOWN_FACTORY", rejectMessage: "工廠指定訊息" }, MachTileI18n.t);
    return output;
  });
  assert.equal(observed.factory, "工廠指定訊息");
  assert.notEqual(observed.known, "工廠指定訊息");
  assert.equal(observed["zh-Hant"].length, 3);
  assert.equal(observed.vi.length, 3);
  for (const text of [...observed["zh-Hant"], ...observed.vi]) assert.doesNotMatch(text, /\b(STALE|REVOKED|TAKEOVER_NOT_ALLOWED)\b/);
  assert.equal(observed["zh-Hant"][2], "這張停工單不允許別台接手");
  assert.match(observed["zh-Hant"][1], /原機台已完工/);
  assert.match(observed.vi[1], /đã hoàn thành/);
});
