// B03–B07 每日開工：旗標相容、running 每日開工、卡片收起、報工獨立與兩條變異。
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { cardOf, fill, idle, launch, makeBackend, open as rawOpen, openAction, openReportPage, problems, rowOf, sendAll, sheet, squash, until } from "./hmcAllOrdersFixture.mjs";

const BASE = process.env.MACHTILE_DAILY_START_BASE || "50f2a26d47ad18098ce335fadbc380db3c0f9a4c";
const MACHINE = "B03", FIRST = "DEMO-2612-0301", SECOND = "DEMO-2612-0302";
let mutation = null;
const opened = [];
const open = async (be, opts = {}) => { const result = await rawOpen(be, { flag: [MACHINE], ...(mutation ? { patch: mutation } : {}), ...opts }); opened.push(result); return result; };
const text = async (locator) => squash(await locator.innerText());
const check = (page, wo) => page.locator(`[data-hmcall-pick-row="${wo}"] [data-hmcall-action-check]`);
const tests = [];
const t = (name, fn) => tests.push({ name, fn });

t("旗標空：開工面板與送出維持基準逐位元相同", async () => {
  const run = async (base = "") => {
    const be = makeBackend(); const { page } = await open(be, { base, dailyStartFlag: [] });
    await openAction(page, "start", MACHINE);
    return { html: await sheet(page).evaluate((node) => node.outerHTML), commands: JSON.stringify(be.commands()) };
  };
  assert.deepEqual(await run(), await run(BASE));
});

t("旗標空：卡片按鈕維持基準逐位元相同", async () => {
  const run = async (base = "") => {
    const be = makeBackend(); const { page } = await open(be, { base, dailyStartFlag: [] });
    return cardOf(page, MACHINE).evaluate((node) => node.outerHTML);
  };
  assert.equal(await run(), await run(BASE));
});

t("A 機不在每日開工旗標：本機 start 列不合併且與基準逐位元相同", async () => {
  const run = async (base = "") => {
    const be = makeBackend(); const { page } = await open(be, { base, dailyStartFlag: [], cfg: { dailyStartWhenRunningEnabled: true } });
    return page.evaluate(() => {
      const order = { id: "A-LOCAL-ONLY", stationStep: 7, processId: "a-local-process" };
      state.localStationStartRows.push({ machine_code: "A01", command_type: "start", status: "applied", expected_order_no: order.id,
        expected_index_sn: order.stationStep, applied_at: new Date().toISOString() });
      return machtilePickStartedToday("A01", order);
    });
  };
  const current = await run();
  assert.equal(current, false, "A 機不可把本機 station start 當成今日已開工");
  assert.equal(current, await run(BASE), "旗標空的 A 機判定必須與 50f2a26 相同");
});

t("旗標含 B03：做中未開工可勾，送一筆與 A 機同形的 start 且不帶數量", async () => {
  const be = makeBackend(); const { page } = await open(be, { dailyStartFlag: [MACHINE] });
  assert.equal(await cardOf(page, MACHINE).locator('[data-hmc-action="start"]').count(), 1);
  await openAction(page, "start", MACHINE);
  assert.equal(await check(page, FIRST).isEnabled(), true);
  assert.match(await text(page.locator(`[data-hmcall-pick-row="${FIRST}"]`)), /今天還沒開工/);
  await check(page, FIRST).check();
  await page.locator("[data-hmcall-action-submit]").click();
  await until(() => be.commands("start").length === 1, "B03 start 指令");
  await idle(page);
  const payload = be.commands("start")[0];
  assert.equal(payload.p_machine_code, MACHINE);
  assert.equal(payload.p_expected_order_no, FIRST);
  assert.equal(payload.p_expected_index_sn, 1);
  assert.equal(payload.p_command_type, "start");
  assert.equal(Object.keys(payload).some((key) => /qty|quantity/i.test(key)), false, "每日開工不可帶數量");
  const expectedShape = ["p_command_type", "p_command_uuid", "p_expected_index_sn", "p_expected_order_no", "p_expected_part_no", "p_machine_code", "p_manufacture_ii_id"];
  assert.deepEqual(Object.keys(payload).filter((key) => key !== "rpc").sort(), expectedShape.sort());
});

t("一台兩張單批次開工 X、Y 都成功後兩列都是今天已開工", async () => {
  const be = makeBackend(); const { page } = await open(be, { dailyStartFlag: [MACHINE] });
  await openAction(page, "start", MACHINE);
  await check(page, FIRST).check();
  await check(page, SECOND).check();
  await page.locator("[data-hmcall-action-submit]").click();
  await until(() => be.commands("start").length === 2, "B03 兩筆 start 指令");
  await idle(page);
  for (const wo of [FIRST, SECOND]) {
    assert.equal(await check(page, wo).isDisabled(), true);
    assert.match(await text(page.locator(`[data-hmcall-pick-row="${wo}"]`)), /今天已開工/);
  }
});

t("今天已開工：running 列不可勾且全部開過後卡片開工鈕仍保留", async () => {
  const be = makeBackend();
  for (const wo of [FIRST, SECOND]) {
    const order = be.of(wo); be.history.push({ command_type: "start", status: "applied", machine_code: MACHINE, expected_order_no: wo, expected_index_sn: order.sn, applied_at: be.now() });
  }
  const { page } = await open(be, { dailyStartFlag: [MACHINE], cfg: { dailyStartButtonInstantHideEnabled: true } });
  await page.waitForFunction(() => state.dailyStationStartRows.filter((row) => row.machine_code === "B03" && row.command_type === "start").length === 2);
  await page.evaluate(() => renderWorkOrders());
  const diagnostic = await page.evaluate(() => { const phases = machtileHmcOrdersByPhase("B03"); return { counts: Object.fromEntries(Object.entries(phases).map(([key, rows]) => [key, rows.length])), needs: phases.running.map((order) => [order.id, machtilePickStartedToday("B03", order), machtileHmcNeedsDailyStart("B03", order)]), instant: config.dailyStartButtonInstantHideEnabled }; });
  assert.equal(await cardOf(page, MACHINE).locator('[data-hmc-action="start"]').count(), 1, JSON.stringify(diagnostic));
  await openAction(page, "start", MACHINE);
  for (const wo of [FIRST, SECOND]) {
    assert.equal(await check(page, wo).isDisabled(), true);
    assert.match(await text(page.locator(`[data-hmcall-pick-row="${wo}"]`)), /今天已開工/);
  }
});

t("今天開過後停工：仍列入報工清單，卡片報工／停工／完工可按", async () => {
  const be = makeBackend();
  const order = be.of(FIRST); order.status = "paused";
  be.history.push({ command_type: "start", status: "applied", machine_code: MACHINE, expected_order_no: FIRST,
    expected_index_sn: order.sn, applied_at: be.now() });
  const { page } = await open(be, { dailyStartFlag: [MACHINE], cfg: { enableFinishButton: true, stationReportMachines: [MACHINE] } });
  await page.waitForFunction(() => state.dailyStationStartRows.some((row) => row.machine_code === "B03" && row.command_type === "start"));
  await page.evaluate(() => renderWorkOrders());
  const card = cardOf(page, MACHINE);
  assert.deepEqual(await card.locator('[data-hmc-all-open],[data-hmc-action="stop"],[data-hmc-action="finish"]').evaluateAll((nodes) => nodes.map((node) => [node.dataset.hmcAllOpen ? "report" : node.dataset.hmcAction, node.disabled])),
    [["report", false], ["stop", false], ["finish", false]]);
  await openReportPage(page, MACHINE);
  assert.equal(await rowOf(page, FIRST).count(), 1, "停工中的今日已開工單仍須出現在報工清單");
});

t("後端 rejected ALREADY_RUNNING：畫面鎖定該列且不得重複送出", async () => {
  const be = makeBackend();
  be.hooks.submit = (body) => body.p_command_type === "start" ? { row: { status: "rejected", reject_code: "ALREADY_RUNNING", reject_message: "already running", applied_at: null } } : null;
  const { page } = await open(be, { dailyStartFlag: [MACHINE] });
  await openAction(page, "start", MACHINE);
  await check(page, FIRST).check();
  await page.locator("[data-hmcall-action-submit]").click();
  await until(() => be.commands("start").length === 1, "ALREADY_RUNNING start 指令");
  await idle(page);
  assert.match(await text(page.locator(`[data-hmcall-pick-row="${FIRST}"]`)), /開工成功（這張本來就在做）/);
  await page.locator("[data-hmcall-action-submit]").click({ force: true });
  await page.waitForTimeout(300);
  assert.equal(be.commands("start").length, 1, "終態 ALREADY_RUNNING 不可再次送出");
});

t("報工不需要先開工", async () => {
  const be = makeBackend(); const { page } = await open(be, { dailyStartFlag: [MACHINE] });
  assert.equal(be.history.length, 0);
  await openReportPage(page, MACHINE);
  await fill(page, FIRST, 11); await sendAll(page);
  assert.equal(be.commands("start").length, 0);
  assert.equal(be.finals().length, 1);
  assert.equal(be.finals()[0].p_expected_order_no, FIRST);
});

const swap = (from, to) => (source) => { assert.equal(source.split(from).length, 2, `找不到變異錨點：${from}`); return source.replace(from, to); };
const mutations = [
  ["拿掉全部已開工仍保留入口", "今天已開工", swap('const buttons = [command ? button("start", why(false), act("start")) : "",', 'const hideFinishedDailyStart = machtileHmcDailyStartEnabled(code) && config.dailyStartButtonInstantHideEnabled === true && phases.running.length > 0 && !phases.running.some((order) => machtileHmcNeedsDailyStart(code, order)) && !phases.stopped.length && !phases.unstarted.length;\n  const buttons = [command && !hideFinishedDailyStart ? button("start", why(false), act("start")) : "",')],
  ["移除 running 每日開工資格", "旗標含 B03", swap('const dailyStart = kind === "running" && machtileHmcDailyStartEnabled(code);', 'const dailyStart = false;')],
];

await launch();
const mutate = process.argv.includes("--mutate");
const takeShots = process.argv.includes("--shots");
let passed = 0; const failed = [];
const run = async (fn) => { problems.length = 0; try { await fn(); assert.deepEqual(problems, []); } finally { await Promise.all(opened.splice(0).map((item) => item.close())); } };
if (mutate) {
  for (const [name, prefix, patch] of mutations) {
    mutation = patch; const target = tests.find((test) => test.name.startsWith(prefix)); let red = false;
    try { await run(target.fn); } catch { red = true; }
    if (red) { passed += 1; console.log(`RED-OK ${name}`); } else failed.push(name);
  }
} else {
  for (const test of tests) {
    try { await run(test.fn); passed += 1; console.log(`PASS ${test.name}`); } catch (error) { failed.push(test.name); console.error(`FAIL ${test.name}\n${error.stack || error}`); }
  }
}
if (!failed.length && takeShots) {
  const out = process.env.MACHTILE_SCREENSHOT_DIR || path.resolve("shots"); fs.mkdirSync(out, { recursive: true });
  for (const [name, dailyStartFlag] of [["B03-每日開工-旗標關", []], ["B03-每日開工-旗標開", [MACHINE]]]) {
    const be = makeBackend(); const result = await open(be, { dailyStartFlag, viewport: { width: 800, height: 1280 } });
    await openAction(result.page, "start", MACHINE); await result.page.locator("#hmcAllOrdersSheet").screenshot({ path: path.join(out, `${name}.png`) });
  }
  const be = makeBackend();
  for (const wo of [FIRST, SECOND]) {
    const order = be.of(wo); be.history.push({ command_type: "start", status: "applied", machine_code: MACHINE, expected_order_no: wo, expected_index_sn: order.sn, applied_at: be.now() });
  }
  const result = await open(be, { dailyStartFlag: [MACHINE], cfg: { dailyStartButtonInstantHideEnabled: true }, viewport: { width: 800, height: 1280 } });
  await result.page.waitForFunction(() => state.dailyStationStartRows.filter((row) => row.machine_code === "B03" && row.command_type === "start").length === 2);
  await result.page.evaluate(() => renderWorkOrders());
  await cardOf(result.page, MACHINE).screenshot({ path: path.join(out, "B03-全部今天已開工-開工鈕仍在.png") });
  await openAction(result.page, "start", MACHINE);
  await result.page.locator("#hmcAllOrdersSheet").screenshot({ path: path.join(out, "B03-全部今天已開工-面板可接新單.png") });
}
console.log(`${failed.length ? "FAILED" : "HMC_DAILY_START_PASS"} ${passed} 通過、${failed.length} 失敗`);
process.exit(failed.length ? 1 : 0);
