import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { SUGGESTED_HMC_DAILY_START_MACHINES as DAILY, cardOf, fill, idle, launch, makeBackend, open, openAction, openReportPage, problems, sendAll, sheet, squash, until } from "./hmcAllOrdersFixture.mjs";

const MACHINE = "B01";
const FIRST = "DEMO-2612-0101";
const SECOND = "DEMO-2612-0102";
const opened = [];
const tests = [];
const t = (name, fn) => tests.push({ name, fn });
const startCheck = (page, wo) => page.locator(`[data-hmcall-pick-row="${wo}"] [data-hmcall-action-check]`);
const text = async (locator) => squash(await locator.innerText());
const start = async (be, options = {}) => { const result = await open(be, { dailyStartFlag: DAILY, ...options }); opened.push(result); return result; };

t("fixture 建議值只新增 B01/B02，正式 config 不動", async () => {
  assert.deepEqual(DAILY, ["B01", "B02"]);
  const source = fs.readFileSync("config.js", "utf8");
  assert.match(source, /hmcDailyStartMachines:\s*\["B03",\s*"B04",\s*"B05",\s*"B06",\s*"B07"\]/);
  assert.doesNotMatch(source, /hmcDailyStartMachines:\s*\[[^\]]*"B01"/);
});

t("B01 開新單列出今日未開工，可多選且不填機台數字", async () => {
  const be = makeBackend();
  const already = be.of(SECOND);
  be.history.push({ command_type: "start", status: "applied", machine_code: MACHINE, expected_order_no: SECOND, expected_index_sn: already.sn, applied_at: be.now() });
  const { page } = await start(be);
  await openAction(page, "start", MACHINE);
  assert.equal(await startCheck(page, FIRST).isEnabled(), true);
  assert.equal(await startCheck(page, SECOND).isDisabled(), true);
  assert.match(await text(page.locator(`[data-hmcall-pick-row="${SECOND}"]`)), /今天已開工/);
  assert.equal(await sheet(page).locator("[data-hmcall-action-qty]").count(), 0, "早上開工不出現機台數字欄");
  await startCheck(page, FIRST).check();
  assert.equal(await text(page.locator("[data-hmcall-action-submit]")), "開工 1 張");
});

t("B02 在同一建議名單也使用相同早上開工勾選", async () => {
  const be = makeBackend(); be.of(FIRST).machine = "B02";
  const { page } = await start(be);
  await openAction(page, "start", "B02");
  assert.equal(await startCheck(page, FIRST).isEnabled(), true);
  assert.equal(await sheet(page).locator("[data-hmcall-action-qty]").count(), 0);
});

t("B01 送出沿用 start；ALREADY_RUNNING 是零寫入 applied", async () => {
  const be = makeBackend();
  be.hooks.submit = (body) => body.p_command_type === "start" ? { row: { status: "rejected", reject_code: "ALREADY_RUNNING", reject_message: "already running", applied_at: null } } : null;
  const { page } = await start(be);
  await openAction(page, "start", MACHINE);
  await startCheck(page, FIRST).check();
  await page.locator("[data-hmcall-action-submit]").click();
  await until(() => be.commands("start").length === 1, "B01 start 送出");
  await idle(page);
  const payload = be.commands("start")[0];
  assert.equal(payload.p_command_type, "start");
  assert.equal(payload.p_machine_code, MACHINE);
  assert.equal(payload.p_expected_order_no, FIRST);
  assert.equal(Object.keys(payload).some((key) => /qty|quantity/i.test(key)), false);
  assert.equal(be.history.filter((row) => row.status === "applied").length, 0);
  assert.match(await text(page.locator(`[data-hmcall-pick-row="${FIRST}"]`)), /本來就在做/);
});

t("B01 沒按早上開工仍可報工", async () => {
  const be = makeBackend(); const { page } = await start(be);
  await openReportPage(page, MACHINE);
  await fill(page, FIRST, 97); await sendAll(page);
  assert.equal(be.commands("start").length, 0);
  assert.equal(be.finals().length, 1);
  assert.equal(be.finals()[0].p_expected_order_no, FIRST);
});

t("hmc_day_plan 未安裝時安靜隱藏，其他讀取錯誤仍顯示", async () => {
  const missing = makeBackend({ day: { missing: true } }); const one = await start(missing);
  await one.page.waitForFunction(() => machtileHmcDay("B01").status === "unavailable");
  await one.page.evaluate(() => renderWorkOrders());
  assert.equal(await one.page.locator("[data-hmcall-strip-day-error]").count(), 0);
  assert.doesNotMatch(await text(cardOf(one.page, MACHINE)), /讀不到白天安排/);

  const failed = makeBackend(); failed.hooks.any = (p) => p === "/rpc/hmc_day_plan_read" ? { status: 500, body: { message: "simulated network failure" } } : null;
  const two = await start(failed);
  await two.page.waitForFunction(() => machtileHmcDay("B01").status === "error");
  await two.page.evaluate(() => renderWorkOrders());
  assert.equal(await two.page.locator("[data-hmcall-strip-day-error]").count(), 1);
});

t("名單外 A 機與 B03–B07 卡片逐位元不變", async () => {
  const snapshot = async (dailyStartFlag) => {
    const be = makeBackend(); const result = await open(be, { dailyStartFlag }); opened.push(result);
    return result.page.locator("article.machine-tile-card").evaluateAll((cards) => cards.filter((card) => /^(A01|B0[3-7])(?:\s|$)/.test(card.querySelector("h2,h3")?.textContent?.trim() || "")).map((card) => card.outerHTML));
  };
  assert.deepEqual(await snapshot(DAILY), await snapshot([]));
});

await launch();
let passed = 0; const failed = [];
for (const test of tests) {
  problems.length = 0;
  try { await test.fn(); assert.deepEqual(problems, []); passed += 1; console.log(`PASS ${test.name}`); }
  catch (error) { failed.push(test.name); console.error(`FAIL ${test.name}\n${error.stack || error}`); }
  finally { await Promise.all(opened.splice(0).map((item) => item.close())); }
}

if (!failed.length && process.argv.includes("--shots")) {
  const out = path.resolve("shots"); fs.mkdirSync(out, { recursive: true });
  const be = makeBackend({ day: { missing: true } }); const result = await start(be, { viewport: { width: 900, height: 1400 } }); const { page } = result;
  await openAction(page, "start", MACHINE);
  await startCheck(page, FIRST).check(); await startCheck(page, SECOND).check();
  await sheet(page).screenshot({ path: path.join(out, "B01-早上開工-勾選.png") });
  await page.locator("[data-hmcall-action-submit]").click();
  await until(() => be.commands("start").length === 2, "兩張 start 送出"); await idle(page);
  await sheet(page).screenshot({ path: path.join(out, "B01-早上開工-送出後.png") });
  await page.locator("[data-hmcall-close]").first().click(); await page.waitForTimeout(300);
  await page.evaluate(() => renderWorkOrders());
  assert.equal(await cardOf(page, MACHINE).locator('[data-hmc-action="start"]').count(), 1, "全部開完仍保留開新單");
  assert.doesNotMatch(await text(cardOf(page, MACHINE)), /今日尚未開工|讀不到白天安排/);
  await cardOf(page, MACHINE).screenshot({ path: path.join(out, "B01-早上開工-全部完成-仍有開新單.png") });
}
console.log(`${failed.length ? "FAILED" : "B0102_DAILY_START_PASS"} ${passed} 通過、${failed.length} 失敗`);
process.exit(failed.length ? 1 : 0);
