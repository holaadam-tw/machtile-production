// L-170：B03–B07 卡片底部「今日已開工 時間・姓名｜原本的張數狀態」。
// node l170BCardStarted.browser.test.mjs [--base]（--base＝用改前的 app.js 跑，要看到紅）[--shots]
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { cardOf, id, idle, launch, makeBackend, open as rawOpen, openAction, problems, squash, until, user } from "./hmcAllOrdersFixture.mjs";

const BASE = process.env.MACHTILE_L170_BASE || "6d27eb219acad13248d296be5ed5022ed2f89d8e";
const useBase = process.argv.includes("--base");
const AT = "2026-12-28T10:10:00+08:00", LIVE = ["B03", "B04", "B05", "B06", "B07"], ALL_B = ["B01", "B02", ...LIVE];
const FIRST = "DEMO-2612-0301", SECOND = "DEMO-2612-0302";
const opened = [];
const open = async (be, opts = {}) => {
  const result = await rawOpen(be, { flag: ALL_B, dailyStartFlag: LIVE, ...(useBase ? { base: BASE } : {}), ...opts });
  opened.push(result); return result;
};
const backend = (opts = {}) => makeBackend({ at: AT, ...opts });
const cmd = (be, wo, hm, { type = "start", who = user.id, day = "2026-12-28" } = {}) => {
  const o = be.of(wo);
  be.history.push({ machine_code: o.machine, command_type: type, status: "applied", expected_order_no: wo, expected_index_sn: o.sn, applied_at: new Date(`${day}T${hm}+08:00`).toISOString(), operator_app_user_id: who });
};
const status = (page, code = "B03") => cardOf(page, code).locator("footer.machine-tile-footer > :first-child");
const text = async (page, code) => squash(await status(page, code).innerText());
const html = (page, code) => status(page, code).evaluate((node) => node.outerHTML);
const reload = (page) => page.evaluate(async () => { try { await machtileLoadOvertimeStartSegments(new Date()); } catch { /* 讀失敗也重畫，同每分鐘那一輪 */ } renderWorkOrders(); });
const failStarts = (be) => { be.hooks.any = (p, body, q) => (p === "/station_commands" && q.includes("select=machine_code,command_type") ? { status: 500, body: { message: "simulated" } } : null); };
const tests = []; const t = (name, fn) => tests.push({ name, fn });

t("兩張只開一張：以機台為單位顯示今天第一次的時間和人", async () => {
  const be = backend(); cmd(be, SECOND, "08:36:55");
  const { page } = await open(be);
  assert.equal(await text(page), "今日已開工 08:36・展示作業員｜生產中 2 張");
});
t("停工再開、換人再開：仍是今天第一次；昨天的不算", async () => {
  const be = backend();
  cmd(be, FIRST, "07:55:00", { day: "2026-12-27", who: id(902) }); cmd(be, FIRST, "13:00:00", { who: id(902) });
  cmd(be, FIRST, "08:40:00", { type: "stop" }); cmd(be, FIRST, "08:36:55");
  const { page } = await open(be);
  assert.equal(await text(page), "今日已開工 08:36・展示作業員｜生產中 2 張");
});
t("今天沒開工：今日尚未開工，後面接張數狀態", async () => {
  const be = backend(); cmd(be, FIRST, "08:36:00", { day: "2026-12-27" });
  const { page } = await open(be);
  assert.equal(await text(page), "今日尚未開工｜生產中 2 張");
  assert.equal(await text(page, "B04"), "今日尚未開工｜生產中 1 張");
});
t("姓名查不到：只顯示時間，不顯示代號", async () => {
  const be = backend(); cmd(be, FIRST, "08:36:00", { who: id(999) }); cmd(be, "DEMO-2612-0401", "08:37:00", { who: null });
  const { page } = await open(be);
  assert.equal(await text(page), "今日已開工 08:36｜生產中 2 張");
  assert.equal(await text(page, "B04"), "今日已開工 08:37｜生產中 1 張");
});
t("一開始就讀失敗：維持改前的顯示", async () => {
  const be = backend(); cmd(be, FIRST, "08:36:00"); failStarts(be);
  const { page } = await open(be);
  assert.equal(await text(page), "生產中 2 張");
  const old = backend(); failStarts(old);
  const { page: before } = await open(old, { base: BASE });
  assert.equal(await html(page), await html(before));
});
t("讀到以後才斷線：不再說尚未開工；已知開工的照留", async () => {
  const be = backend(); cmd(be, "DEMO-2612-0401", "08:37:00");
  const { page } = await open(be);
  assert.match(await text(page), /^今日尚未開工｜/);
  failStarts(be); await reload(page);
  assert.equal(await text(page), "生產中 2 張");
  assert.equal(await text(page, "B04"), "今日已開工 08:37・展示作業員｜生產中 1 張");
});
t("跨午夜沒重新整理：不留昨天的時間，也不先說尚未開工；讀到新的一天才說", async () => {
  const be = backend(); cmd(be, FIRST, "08:36:00");
  const { page } = await open(be);
  assert.match(await text(page), /^今日已開工 08:36/);
  await page.evaluate(([at, shift]) => { window.__shift = shift + Date.parse(at) - Date.now(); renderWorkOrders(); }, ["2026-12-29T00:05:00+08:00", be.shift.ms]);
  assert.equal(await text(page), "生產中 2 張");
  await reload(page);
  assert.equal(await text(page), "今日尚未開工｜生產中 2 張");
});
t("本機剛按、伺服器還沒列出：先顯示時間；同步後以伺服器時間和人為準", async () => {
  const be = backend(); const { page } = await open(be);
  be.hooks.any = (p, body, q) => (p === "/station_commands" && q.includes("select=machine_code,command_type") ? { body: [] } : null);
  await openAction(page, "start", "B03");
  await page.locator(`[data-hmcall-pick-row="${FIRST}"] [data-hmcall-action-check]`).check();
  await page.locator("[data-hmcall-action-submit]").click();
  await until(() => be.commands("start").length === 1, "start 指令"); await idle(page);
  await page.evaluate(() => renderWorkOrders());
  assert.match(await text(page), /^今日已開工 10:1\d｜生產中 2 張$/);
  be.history.length = 0; cmd(be, FIRST, "10:09:00"); be.hooks.any = null; await reload(page);
  assert.equal(await text(page), "今日已開工 10:09・展示作業員｜生產中 2 張");
  assert.equal(be.commands().length, 1, "不可多送指令");
});
t("只有一張且今天已完工：開工後面照原本寫已完工", async () => {
  const be = backend(); cmd(be, "DEMO-2612-0401", "08:37:00");
  const { page } = await open(be);
  await page.evaluate(() => { const o = state.machines.find((m) => m.name === "B04").order; machtileCardState.today.set(String(o.processId), { type: "finish", time: "09:50" }); renderWorkOrders(); });
  assert.equal(await text(page, "B04"), "今日已開工 08:37・展示作業員｜今日已完工 09:50");
});
t("B01、B02、A01 底部與改前逐字相同，而且不多打請求", async () => {
  const run = async (base) => {
    const be = backend(); for (const wo of [FIRST, "DEMO-2612-0101", "DEMO-2612-0901"]) cmd(be, wo, "08:36:00");
    const { page } = await rawOpen(be, { flag: ALL_B, dailyStartFlag: LIVE, base }).then((r) => { opened.push(r); return r; });
    const cards = {}; for (const code of ["A01", "B01", "B02"]) cards[code] = await html(page, code);
    return { cards, reads: be.requests.filter((x) => x.includes("/station_commands")).length, users: be.requests.filter((x) => x.includes("/app_users")).length, writes: be.other };
  };
  assert.deepEqual(await run(""), await run(BASE));
});
t("旗標沒含 B03：底部與改前逐字相同", async () => {
  const run = async (base) => { const be = backend(); cmd(be, FIRST, "08:36:00"); const r = await rawOpen(be, { flag: ALL_B, dailyStartFlag: ["B04"], base }); opened.push(r); return html(r.page, "B03"); };
  assert.equal(await run(""), await run(BASE));
});
t("越南文：開工、尚未開工都有翻", async () => {
  const be = backend(); cmd(be, FIRST, "08:36:00");
  const { page } = await open(be, { lang: "vi" });
  assert.match(await text(page), /^Hôm nay đã bắt đầu 08:36 · 展示作業員｜/);
  assert.doesNotMatch(await text(page), /今日|開工|生產中/);
  const none = await text(page, "B04");
  assert.match(none, /｜/); assert.doesNotMatch(none, /今日|開工|生產中/);
});
t("姓名含 HTML：當文字顯示", async () => {
  const be = backend(); cmd(be, FIRST, "08:36:00");
  const { page } = await open(be);
  await page.evaluate((uid) => { machtileCardState.userNames.set(uid, '<img src=x onerror="window.__xss=1">'); renderWorkOrders(); }, user.id);
  assert.match(await text(page), /<img src=x/);
  assert.equal(await status(page).locator("img").count(), 0);
  assert.equal(await page.evaluate(() => window.__xss), undefined);
});
t("手機 360 寬、長姓名：不超出卡片", async () => {
  for (const lang of ["", "vi"]) {
    const be = backend(); cmd(be, FIRST, "08:36:00");
    const { page } = await open(be, { viewport: { width: 360, height: 780 }, lang });
    await page.evaluate((uid) => { machtileCardState.userNames.set(uid, "NGUYỄN THỊ PHƯƠNG THẢO (阿璋阿璋阿璋)"); renderWorkOrders(); }, user.id);
    const box = await status(page).evaluate((node) => { const a = node.getBoundingClientRect(), b = node.closest("article").getBoundingClientRect(); return { inside: a.left >= b.left && a.right <= b.right, over: node.scrollWidth - node.clientWidth, h: a.height }; });
    assert.equal(box.inside, true); assert.ok(box.over <= 0, `超出 ${box.over}px`); assert.ok(box.h < 90, `高 ${box.h}`);
    if (!lang) assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), true);
  }
});

await launch();
let passed = 0; const failed = [];
for (const test of tests) {
  problems.length = 0;
  try { await test.fn(); assert.deepEqual(problems, []); passed += 1; console.log(`PASS ${test.name}`); }
  catch (error) { failed.push(test.name); console.error(`FAIL ${test.name}\n  ${String(error.message).slice(0, 400)}`); }
  finally { await Promise.all(opened.splice(0).map((item) => item.close())); }
}
if (process.argv.includes("--shots")) {
  const out = process.env.MACHTILE_SCREENSHOT_DIR || path.resolve("shots"); fs.mkdirSync(out, { recursive: true });
  for (const [name, base, width, started] of [["B03-改前", BASE, 800, true], ["B03-改後", "", 800, true], ["B03-改後-尚未開工", "", 800, false], ["B03-改後-手機360", "", 360, true]]) {
    const be = backend(); if (started) cmd(be, FIRST, "08:36:55");
    const result = await rawOpen(be, { flag: ALL_B, dailyStartFlag: LIVE, base, viewport: { width, height: 1280 } });
    await result.page.evaluate((uid) => { machtileCardState.userNames.set(uid, "艾特魯(阿璋)"); renderWorkOrders(); }, user.id);
    await cardOf(result.page, "B03").screenshot({ path: path.join(out, `${name}.png`) }); await result.close();
  }
}
console.log(`${failed.length ? "FAILED" : "L170_PASS"} ${passed} 通過、${failed.length} 失敗`);
process.exit(failed.length ? 1 : 0);
