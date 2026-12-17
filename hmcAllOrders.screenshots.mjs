// B01／B02 全部掛單畫面：像真資料的截圖（給人看用，不是測試）。全程攔截假資料。
// 跑法：MACHTILE_SCREENSHOT_DIR=<資料夾> node hmcAllOrders.screenshots.mjs
import fs from "node:fs"; import path from "node:path"; import assert from "node:assert/strict";
import { appDir, cardOf, fill, idle, launch, makeBackend, open, openAction, openReportPage, pid, problems, rowOf, sendAll, sheet, toConfirm } from "./hmcAllOrdersFixture.mjs";
const out = process.env.MACHTILE_SCREENSHOT_DIR || path.join(appDir, ".e2e-out", "hmc-all-orders"); fs.mkdirSync(out, { recursive: true });
const browser = await launch(), yesterday = "2026-12-16", today = "2026-12-17";
const data = (at) => { const be = makeBackend({ at }); be.day.saved[yesterday] = { version: 1, ids: [be.of("DEMO-2612-0101"), be.of("DEMO-2612-0103")].map(pid) }; return be; };
const shot = async (page, name) => {
  const bad = await page.evaluate(() => {
    const root = document.querySelector("#machtileStationCmdSheet") || document.querySelector("#finishSheet.is-open") || (document.querySelector("#hmcAllOrdersSheet:not([hidden])")) || document.body;
    const gray = [...root.querySelectorAll("button")].filter((b) => b.getClientRects().length && getComputedStyle(b).backgroundColor === "rgb(239, 239, 239)").map((b) => b.textContent.trim());
    return { text: /undefined|NaN|\[object/.test(root.innerText), gray, wide: document.documentElement.scrollWidth > innerWidth, low: [...root.querySelectorAll("#hmcAllOrdersSheet button, #hmcAllOrdersSheet input:not([type=checkbox]), #hmcAllOrdersSheet select")].filter((e) => e.getClientRects().length && e.getBoundingClientRect().height < 44).map((e) => e.outerHTML.slice(0, 80)) };
  });
  assert.deepEqual(bad, { text: false, gray: [], wide: false, low: [] }, name);
  await page.screenshot({ path: path.join(out, `${name}.png`) }); console.log("SHOT", name);
};
const cardShot = async (page, code = "B01") => { await page.addStyleTag({ content: "#machtileSessionBadge{display:none!important}" }); return (await cardOf(page, code).screenshot()).toString("base64"); };

// 1 機台卡 改之前 vs 改後
{
  const before = await open(data(`${today}T08:10:00+08:00`), { base: "a8cc6dd", flag: null }), a = await cardShot(before.page); await before.close();
  const be = data(`${today}T13:30:00+08:00`); be.day.saved[today] = { version: 1, ids: [pid(be.of("DEMO-2612-0101"))] };
  const after = await open(be), b = await cardShot(after.page);
  const ctx = await browser.newContext({ viewport: { width: 800, height: 1280 } }), p = await ctx.newPage();
  await p.setContent(`<body style="margin:0;font-family:sans-serif;background:#edf1f5"><div style="display:flex;gap:16px;padding:12px;align-items:flex-start">${[["改之前", a], ["改後", b]].map(([t, x]) => `<div style="flex:1"><h2 style="margin:0 0 8px;font-size:24px">${t}</h2><img style="max-width:100%;max-height:1200px" src="data:image/png;base64,${x}"></div>`).join("")}</div>`);
  await p.screenshot({ path: path.join(out, "1-機台卡-改之前vs改後-800x1280.png") }); console.log("SHOT 1"); await ctx.close();
  // 2 交換盤
  await after.page.evaluate(() => document.querySelector("[data-hmc-pallet-strip]").scrollIntoView({ block: "start" })); await after.page.evaluate(() => scrollBy(0, -260));
  await shot(after.page, "2-交換盤-800x1280"); await after.close();
}
// 3 開新單
{
  const s = await open(data(`${today}T08:10:00+08:00`)); await openAction(s.page, "start"); await s.page.waitForTimeout(500); await shot(s.page, "3-開新單-800x1280");
  await s.page.locator("[data-hmcall-pool]").first().click(); await s.page.waitForTimeout(400); await shot(s.page, "3b-開新單-確認卡-800x1280");
  await s.page.locator("[data-station-cmd-close]").click(); await s.page.locator("[data-hmcall-close]").first().click();
  // 4 早上報工頁
  await openReportPage(s.page); await shot(s.page, "4-早上報工頁-800x1280"); await s.close();
}
// 5 報工填寫、6 確認、7 下班前確認
{
  const be = data(`${today}T16:50:00+08:00`); be.day.saved[today] = { version: 1, ids: ["DEMO-2612-0101", "DEMO-2612-0103", "DEMO-2612-0105"].map((wo) => pid(be.of(wo))) };
  const s = await open(be); await openReportPage(s.page);
  await fill(s.page, "DEMO-2612-0101", 108); await fill(s.page, "DEMO-2612-0102", 56); await fill(s.page, "DEMO-2612-0104", 150);
  await rowOf(s.page, "DEMO-2612-0102").locator("[data-hmcall-bad-toggle]").click(); await rowOf(s.page, "DEMO-2612-0102").locator("[data-hmcall-bad]").fill("2"); await rowOf(s.page, "DEMO-2612-0102").locator("[data-hmcall-reason]").selectOption("尺寸不良");
  await fill(s.page, "DEMO-2612-0105", 30);
  await s.page.evaluate(() => document.activeElement.blur()); await shot(s.page, "5-報工填寫-800x1280");
  await fill(s.page, "DEMO-2612-0104", 160); await toConfirm(s.page); await shot(s.page, "7-下班前確認-含提醒-800x1280"); await s.close();
}
{
  const s = await open(data(`${today}T08:10:00+08:00`)); await openReportPage(s.page);
  await fill(s.page, "DEMO-2612-0101", 108); await fill(s.page, "DEMO-2612-0103", 141); await fill(s.page, "DEMO-2612-0108", 33); await toConfirm(s.page); await shot(s.page, "6-報工確認-800x1280");
  await s.page.locator("[data-hmcall-submit]").click(); await s.page.waitForTimeout(100); await idle(s.page); await s.page.waitForTimeout(300); await shot(s.page, "6b-送完-800x1280"); await s.close();
}
// 8 停工、9 完工
{
  const s = await open(data(`${today}T16:50:00+08:00`)); await openAction(s.page, "stop"); await shot(s.page, "8-停工-800x1280"); await s.page.locator("[data-hmcall-close]").first().click();
  await openAction(s.page, "finish"); await shot(s.page, "9-完工-800x1280"); await s.page.locator('[data-hmcall-pick-row="DEMO-2612-0103"] [data-hmcall-pick]').click(); await s.page.waitForTimeout(1500); await shot(s.page, "9b-完工-填最後總數-800x1280"); await s.close();
}
// 390
{
  const s = await open(data(`${today}T08:10:00+08:00`), { viewport: { width: 390, height: 844 } }); await s.page.addStyleTag({ content: "#machtileSessionBadge{display:none!important}" });
  await cardOf(s.page).screenshot({ path: path.join(out, "10-機台卡-390.png") }); await openReportPage(s.page); await fill(s.page, "DEMO-2612-0101", 108); await shot(s.page, "11-報工頁-390"); await s.close();
  const v = await open(data(`${today}T08:10:00+08:00`), { viewport: { width: 390, height: 844 }, lang: "vi" }); await openReportPage(v.page); await fill(v.page, "DEMO-2612-0101", 108); await shot(v.page, "12-報工頁-越南文-390"); await v.page.locator("[data-hmcall-close]").first().click(); await v.page.addStyleTag({ content: "#machtileSessionBadge{display:none!important}" }); await cardOf(v.page).screenshot({ path: path.join(out, "13-機台卡-越南文-390.png") }); await v.close();
}
// 審查修正：結果不明鎖住、未歸入 5 件
{
  const be = makeBackend({ at: `${today}T16:50:00+08:00` }); const s = await open(be); await openReportPage(s.page);
  be.hooks.submit = (b, preview) => (!preview && b.p_expected_order_no === "DEMO-2612-0101" ? { abort: true } : null);
  await fill(s.page, "DEMO-2612-0101", 100); await sendAll(s.page); await shot(s.page, "14-結果不明鎖住-800x1280"); await s.close();
  const q = await open(makeBackend({ at: `${today}T16:50:00+08:00`, noOrderQty: 5 })); await q.page.locator('[data-hmcall-no-order-qty="ready"]').first().waitFor();
  await q.page.locator('[data-hmcall-no-order-qty="ready"]').first().scrollIntoViewIfNeeded(); await q.page.evaluate(() => scrollBy(0, -180));
  await shot(q.page, "15-未歸入數量5件-800x1280"); await q.close();
}
await browser.close();
assert.deepEqual(problems, []);
console.log("HMC_SCREENSHOTS_OK");
