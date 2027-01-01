// L-138：B03–B07（沒有交換盤）也用「全部掛單」畫面。真 config.js＋有狀態假後端。
// 跑法：node bMultiOrders.browser.test.mjs [名稱開頭]；--mutate＝逐一拿掉防護要會紅；--shots＝只拍截圖
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { appDir, cardOf, fill, idle, launch, makeBackend, open as rawOpen, openAction, openReportPage, pid, problems, rowOf, sendAll, sheet, squash, until } from "./hmcAllOrdersFixture.mjs";

const FLAG = ["B03", "B04", "B05", "B06", "B07"];
const BASE = process.env.MACHTILE_FLAG_OFF_BASE || "5b3ef3a8ebe897551bd3c0b71b977a275d4c656d"; // 12/31 換成當時正式版，下次上線後要跟著換
const W = (n) => `DEMO-2612-${String(n).padStart(4, "0")}`;
const EVENING = "2026-12-17T16:50:00+08:00";
let mutation = null;
const opened = [];
const start = async (be, options = {}) => {
  // L-142 r2：報工只列今天 APP 開工過的單；舊 L-138 報工案例補上明確的今日開工 fixture。
  for (const order of be.live().filter((o) => FLAG.includes(o.machine) && ["running", "paused"].includes(o.status))) {
    if (!be.today.some((r) => r.process_id === pid(order) && r.report_type === "dailyStart")) be.today.push({ id: `l142-${order.n}`, process_id: pid(order), report_type: "dailyStart", completed_qty: order.reported, report_payload: { machine_qty: order.reported }, created_at: be.now(), ended_at: be.now() });
  }
  const value = await rawOpen(be, { flag: FLAG, ...(mutation ? { patch: mutation } : {}), ...options }); opened.push(value); return value;
};
const tests = [];
const replacedByL142 = new Map([
  ["e", "L-142 規則 1：不再顯示「以舊 MES 為準」；B03–B07 不出現舊 MES 由 bOnline a／f 與本檔 s、q 守"],
]);
const t = (name, fn) => { const key = name.split(" ")[0]; if (replacedByL142.has(key)) console.log(`SKIP ${key}：${replacedByL142.get(key)}`); else tests.push({ name, fn }); };
const finals = (be) => be.finals().map((r) => [r.p_machine_code, r.p_expected_order_no, r.p_expected_index_sn, r.p_good_qty]);
const commands = (be, type) => be.commands(type).map((c) => [c.p_command_type, c.p_machine_code, c.p_expected_order_no, c.p_expected_index_sn]);
const strip = (page, code, wo) => cardOf(page, code).locator(`[data-hmcall-strip-order="${wo}"]`);
const stripText = async (page, code, wo) => squash(await strip(page, code, wo).innerText());
const pick = (page, wo) => page.locator(`[data-hmcall-pick-row="${wo}"] [data-hmcall-pick]`);
const cmd = (page) => page.locator("#machtileStationCmdSheet");
const confirm = async (page) => { const button = cmd(page).locator("[data-station-cmd-confirm]"); await button.waitFor(); await page.waitForFunction(() => document.querySelector("#machtileStationCmdSheet [data-station-cmd-confirm]")?.disabled === false); await button.click(); await page.waitForTimeout(900); };
const footer = async (page, code) => squash(await cardOf(page, code).locator("footer.machine-tile-footer > span").first().innerText());
const pill = async (page, code) => squash(await cardOf(page, code).locator(".machine-header-actions .status-pill").first().innerText());
const refresh = (page) => page.evaluate(() => machtileHmcReloadOrders());
const closeSheet = (page) => sheet(page).locator("[data-hmcall-close]").first().click();
const reload = async (page) => { await page.reload({ waitUntil: "domcontentloaded" }); await page.waitForFunction(() => document.querySelectorAll("#workOrderGrid article.machine-tile-card").length > 0, null, { timeout: 60000 }); await page.waitForTimeout(1200); };
const html = (page, code) => cardOf(page, code).evaluate((e) => e.outerHTML);
async function hold(page, code, done, ms = 40000) { const at = Date.now(); while (Date.now() - at < ms) { if (await done()) return; const b = page.locator(`[data-station-report-confirm="${code}"]`).first(); if (await b.isVisible().catch(() => false)) { await b.dispatchEvent("pointerdown", { button: 0, pointerId: 1, isPrimary: true }); await page.waitForTimeout(1300); await b.dispatchEvent("pointerup", { button: 0, pointerId: 1 }).catch(() => {}); } await page.waitForTimeout(250); } throw new Error("完工送不出去"); }

// 兩張故意用不同的值：路線、進度、交期、狀態都不一樣
const different = (be) => {
  Object.assign(be.of(W(301)), { part: "平蓋大孔", prev: "素材備料甲", next: "平磨", due: "2026-12-30", planned: 100, reported: 10 });
  Object.assign(be.of(W(302)), { part: "平蓋小孔", prev: "車床加工乙", next: "檢驗入庫乙", due: "2026-12-12", planned: 240, reported: 60, status: "paused" });
  return be;
};
const legacyOnly = (be, ...list) => { list.forEach((n) => Object.assign(be.of(W(n)), { status: "pending", started: null, reported: 0, lastReport: null })); return be; };
const b06Two = (be) => { be.add({ machine: "B06", wo: W(602), partNo: "QA-B06-2", part: "展示件辛", process: "銑床加工", planned: 80, reported: 20 }); return be; };

t("a B03 兩張各填各的總數一次送：單號、道次、數量正確；沒有交換盤與白天計畫請求", async () => {
  const be = makeBackend({ at: EVENING }); const exchange = [];   // 這幾支是 POST，機台在 body；B01／B02 自己原本就會讀，不算
  be.hooks.any = (p, body) => { if (/hmc_day_plan|hmc_pallet_doing/.test(p)) exchange.push(String(body.p_machine_code || body.p_payload?.machine_code || "?")); return null; };
  const { page } = await start(be); await openReportPage(page, "B03");
  assert.equal(await sheet(page).locator("[data-hmcall-row]").count(), 2);
  await fill(page, W(301), 12); await fill(page, W(302), 23); await sendAll(page);
  assert.deepEqual(finals(be), [["B03", W(301), 1, 2], ["B03", W(302), 1, 3]]);
  assert.deepEqual(exchange.filter((code) => !["B01", "B02"].includes(code)), []);
  for (const place of [cardOf(page, "B03"), sheet(page)]) assert.doesNotMatch(await place.innerText(), /今天做哪張|選這張|今天白天做|交換盤|盤 \d/);   // B01／B02 沒開旗標，照舊會有
});
t("b 一張失敗不影響另一張", async () => {
  const be = makeBackend({ at: EVENING }); const { page } = await start(be); await openReportPage(page, "B03");
  be.hooks.submit = (b) => (b.p_expected_order_no === W(301) ? { row: { status: "rejected", reject_code: "LEGACY_REJECTED", reject_message: "測試擋下" } } : null);
  await fill(page, W(301), 12); await fill(page, W(302), 23); await sendAll(page);
  assert.deepEqual(finals(be).filter((x) => x[1] === W(302)), [["B03", W(302), 1, 3]]); assert.equal(be.of(W(301)).reported, 10); assert.equal(be.of(W(302)).reported, 23);
});
t("c 兩張的狀態、路線、進度、交期各自正確；上方寫同時做 2 張；完整路線開對張", async () => {
  const be = different(makeBackend()); const { page } = await start(be); const card = cardOf(page, "B03");
  const top = squash(await card.locator(".machine-job-strip").innerText()); assert.match(top, /同時做 2 張/); assert.doesNotMatch(top, /DEMO|平蓋/);
  const one = await stripText(page, "B03", W(301)), two = await stripText(page, "B03", W(302));
  assert.match(one, /生產中.*已報 10 \/ 工單量 100 10%.*上一道 ✓ 素材備料甲.*這一道 N1 銑床加工.*下一道 N90 平磨.*12\/30（D-13）/);
  assert.match(two, /停工中.*已報 60 \/ 工單量 240 25%.*上一道 ✓ 車床加工乙.*下一道 N90 檢驗入庫乙.*12\/12（逾期 \+5）/);
  assert.doesNotMatch(one, /車床加工乙|檢驗入庫乙|12\/12|停工中/); assert.doesNotMatch(two, /素材備料甲|平磨|12\/30|生產中/);
  assert.equal(await footer(page, "B03"), "生產中 1 張・停工 1 張"); assert.match(await pill(page, "B03"), /加工中/);
  assert.equal(await card.locator(":scope > .machine-metrics, :scope > .cycle-mini-grid, :scope > .machine-program-details, :scope > .process-flow").count(), 0, "單張欄位不可留在框外");
  await strip(page, "B03", W(302)).locator("[data-flow-open]").click(); assert.match(await page.locator("#machtileFullProcessFlow").innerText(), /DEMO-2612-0302[\s\S]*車床加工乙/); await page.locator("[data-close-flow]").first().click();
  const more = strip(page, "B03", W(302)).locator("[data-hmcall-more]"); await more.locator(":scope > summary").click(); assert.match(await more.innerText(), /機台加工時間[\s\S]*CNC/);
  await page.waitForTimeout(100); await page.evaluate(() => renderWorkOrders()); assert.equal(await more.evaluate((e) => e.open), true, "重畫後維持展開"); assert.equal(await strip(page, "B03", W(301)).locator("[data-hmcall-more]").evaluate((e) => e.open), false);
});
t("d 機台上方跟各張一致：全停工＝暫停；其中一張在做＝加工中", async () => {
  const be = different(makeBackend()); be.of(W(301)).status = "paused"; const { page } = await start(be);
  assert.match(await pill(page, "B03"), /暫停/); assert.equal(await footer(page, "B03"), "停工 2 張");
  for (const [run, stop] of [[302, 301], [301, 302]]) {
    be.of(W(run)).status = "running"; be.of(W(stop)).status = "paused"; await refresh(page);
    assert.match(await pill(page, "B03"), /加工中/); assert.equal(await footer(page, "B03"), "生產中 1 張・停工 1 張");
  }
});
t("e 只有舊 MES 開工（pending、已報 0、沒開工時間）：寫以舊 MES 為準，不寫尚未開工／空閒", async () => {
  const be = legacyOnly(makeBackend(), 301, 302, 701); const { page } = await start(be);
  for (const code of ["B03", "B07"]) {
    const all = squash(await cardOf(page, code).innerText()); assert.doesNotMatch(all, /尚未開工|還沒開工|空閒|加工中/, code);
    assert.equal(await footer(page, code), "開工狀態以舊 MES 為準"); assert.match(await pill(page, code), /以舊 MES 為準/);
  }
  assert.equal(await cardOf(page, "B03").locator('[data-hmcall-state="unknown"]').count(), 2);
  assert.match(squash(await cardOf(page, "B07").locator('.process-flow [aria-current="step"]').innerText()), /以舊 MES 為準/, "單張的路線這一道也不可寫未開始");
  assert.match(squash(await cardOf(page, "B03").locator("[data-hmcall-why]").innerText()), /請先按「開新單」/);
  assert.equal(await cardOf(page, "B03").locator('[data-hmc-action="start"]').isEnabled(), true);
});
t("e2 已報大於 0 但仍 pending（L-142：當成做中）：不寫舊 MES、寫生產中、列進報工照樣可以報", async () => {
  const be = makeBackend({ at: EVENING }); Object.assign(be.of(W(301)), { status: "pending", started: null }); const { page } = await start(be);
  for (const n of [301, 302]) { assert.doesNotMatch(await stripText(page, "B03", W(n)), /舊 MES|以舊 MES 為準/); assert.match(await stripText(page, "B03", W(n)), /生產中/, String(n)); }
  await openReportPage(page, "B03"); assert.equal(await rowOf(page, W(301)).count(), 1, "雲端 pending、已報>0 也列進報工");
  await fill(page, W(301), 12); await sendAll(page); assert.deepEqual(finals(be), [["B03", W(301), 1, 2]]);
});
t("f 工廠回已在做：該張視為已送出，重新整理後可報工", async () => {
  const be = legacyOnly(makeBackend({ at: EVENING, role: "admin" }), 301, 302); const { page } = await start(be);
  be.hooks.submit = (b) => (b.p_command_type === "start" ? { row: { status: "rejected", reject_code: "ALREADY_RUNNING", reject_message: "already running" } } : null);
  await openAction(page, "start", "B03"); const checks = sheet(page).locator("[data-hmcall-action-check]"); await checks.nth(0).check(); await sheet(page).locator("[data-hmcall-action-submit]").click();
  await until(() => be.commands("start").length === 1, "已在做回覆"); assert.match(await sheet(page).innerText(), /開工成功/);
  assert.deepEqual(commands(be), [["start", "B03", W(301), 1]]);
  await reload(page); await openReportPage(page, "B03"); assert.equal(await rowOf(page, W(301)).count(), 1);
  await fill(page, W(301), 5); await sendAll(page); assert.deepEqual(finals(be), [["B03", W(301), 1, 5]]);
});
t("g 預排（沒有掛機台編號、pending、0）：卡片列為還沒開工、開工視窗列在加新單、報工不列；只有預排的機台不拿它當生產中", async () => {
  const be = makeBackend({ at: EVENING }); be.add({ machine: "B03", wo: W(390), part: "只是預排", process: "銑床加工", sn: 4, mii: null, status: "pending", started: null });
  be.add({ machine: "B04", wo: W(490), part: "只是預排", process: "銑床加工", sn: 4, mii: null, status: "pending", started: null }); be.of(W(401)).off = true;
  const { page } = await start(be); assert.equal(await strip(page, "B03", W(390)).count(), 1); assert.doesNotMatch(await stripText(page, "B03", W(390)), /生產中|舊 MES/);
  const b04 = squash(await cardOf(page, "B04").innerText()); assert.doesNotMatch(b04, /生產中|加工中|舊 MES/, "只有預排的機台不可寫成在做");
  assert.equal(await page.locator('[data-hmc-all-open="B04"]').isDisabled(), true, "B04 今天沒開工：報工鈕停用");
  await openAction(page, "start", "B03"); assert.equal(await sheet(page).locator(`[data-hmcall-attached] [data-hmcall-pick-row="${W(390)}"] [data-hmcall-action-check]`).isEnabled(), true, "預排列在加新單、可勾");
  assert.equal(await sheet(page).locator(`[data-hmcall-continue] [data-hmcall-pick-row="${W(390)}"]`).count(), 0); await closeSheet(page);
  await openReportPage(page, "B03"); assert.equal(await rowOf(page, W(390)).count(), 0, "預排沒開工不列進報工");
});
t("h 只有一張可選直接進確認；剛看過別台也不會找錯機台", async () => {
  const be = different(makeBackend()); const { page } = await start(be);
  await openReportPage(page, "B06"); await closeSheet(page);
  await openAction(page, "stop", "B03"); await page.waitForTimeout(400); assert.equal(await cmd(page).count(), 1); assert.match(await cmd(page).innerText(), /DEMO-2612-0301/); await confirm(page);
  assert.deepEqual(commands(be), [["stop", "B03", W(301), 1]]);
});
t("i 兩張都在做：停工先點名，只停點的那一張", async () => {
  const be = makeBackend(); const { page } = await start(be); await openAction(page, "stop", "B03"); assert.equal(await cmd(page).count(), 0);
  await pick(page, W(302)).click(); await confirm(page); assert.deepEqual(commands(be), [["stop", "B03", W(302), 1]]); assert.equal(be.of(W(301)).status, "running");
});
t("i2 這台開了換機台功能也不可改停卡片上那張", async () => {
  const be = makeBackend(); const { page } = await start(be); await page.evaluate(() => { config.takeoverMachines = ["B03"]; machtileTakeover.availability = "ready"; });
  assert.equal(await page.evaluate(() => machtileTakeoverActive("B03")), true, "測試前提：換機台功能真的開著");
  const other = await page.evaluate(() => machtileHmcAllOrderCandidates("B03").find((o) => o.processId !== machtileCardOrderForMachine("B03").processId).id);
  // L-180：開了換機台的 B 機，停工改用填數量的停工表單；表單一定是點的那一張（送出內容在 hmcTakeover.browser.test.mjs 驗）
  await openAction(page, "stop", "B03"); await pick(page, other).click(); const form = page.locator("#machtileTakeoverSheet [data-takeover-stop-order]"); await form.waitFor(); assert.ok((await form.innerText()).includes(other)); assert.equal(await cmd(page).count(), 0); assert.deepEqual(commands(be), []);
});
t("j 停工確認開著時單被移走：0 送出", async () => {
  const be = different(makeBackend()); const { page } = await start(be); await openAction(page, "stop", "B03"); await cmd(page).waitFor(); await page.waitForTimeout(500); be.of(W(301)).machine = "B04"; await confirm(page);
  assert.deepEqual(commands(be), []); assert.match(await cmd(page).innerText(), /不在/);
});
t("j2 停工確認開著時別台已停工：擋下並提示，0 送出", async () => {
  const be = different(makeBackend()); const { page } = await start(be); await openAction(page, "stop", "B03"); await cmd(page).waitFor(); await page.waitForTimeout(500); be.of(W(301)).status = "paused"; await confirm(page);
  assert.deepEqual(commands(be), []); assert.match(await cmd(page).innerText(), /狀態剛剛變了/);
});
t("j3 點名清單開著時那張已被停工：不開確認畫面", async () => {
  const be = makeBackend(); const { page } = await start(be); await openAction(page, "stop", "B03");
  await page.evaluate(() => { machtileMachineCardOrders().find((o) => o.id === "DEMO-2612-0302").processStatus = "paused"; }); await pick(page, W(302)).click(); await page.waitForTimeout(500);
  assert.equal(await cmd(page).count(), 0); assert.deepEqual(commands(be), []);
});
const pickRows = async (page, kind, code = "B03") => { await openAction(page, kind, code); await page.waitForTimeout(400); const list = await sheet(page).locator("[data-hmcall-pick-row]").evaluateAll((e) => e.map((x) => x.dataset.hmcallPickRow)); await closeSheet(page); return list.sort(); };
const unchangedRow = (status, code = null) => ({ row: { status, reject_code: code, reject_message: code } });   // 工廠有回結果，但雲端工序狀態沒有跟著變（舊 MES 的真實樣子）
const blindReported = (be) => { Object.assign(be.of(W(301)), { status: "pending", started: null, planned: 125, reported: 46 }); Object.assign(be.of(W(302)), { status: "pending", started: null, planned: 125, reported: 7 }); return be; };
t("q 工廠回已在做之後、雲端仍 pending：本機記得在做，重新整理後報工／停工／完工照樣可按；不寫舊 MES", async () => {
  const be = legacyOnly(makeBackend({ at: EVENING, role: "admin" }), 301, 302); const { page } = await start(be);
  be.hooks.submit = (b) => (b.p_command_type === "start" ? unchangedRow("rejected", "ALREADY_RUNNING") : null);
  await openAction(page, "start", "B03"); await sheet(page).locator(`[data-hmcall-pick-row="${W(302)}"] [data-hmcall-action-check]`).check(); await sheet(page).locator("[data-hmcall-action-submit]").click();
  await page.waitForFunction(() => machtileHmcAllOrdersState.batch?.done === true); assert.match(await sheet(page).innerText(), /開工成功（這張本來就在做）/); assert.deepEqual(commands(be), [["start", "B03", W(302), 1]]);
  await reload(page);
  assert.doesNotMatch(squash(await cardOf(page, "B03").innerText()), /舊 MES/); assert.doesNotMatch(await pill(page, "B03"), /舊 MES/);
  assert.equal(await page.locator('[data-hmc-all-open="B03"]').isEnabled(), true);
  for (const kind of ["stop", "finish"]) assert.equal(await page.locator(`[data-hmc-action="${kind}"][data-hmc-machine="B03"]`).isEnabled(), true, kind);
  await openReportPage(page, "B03"); assert.equal(await rowOf(page, W(302)).count(), 1); assert.equal(await rowOf(page, W(301)).count(), 0, "沒開工的不列"); await closeSheet(page);
  await openAction(page, "stop", "B03"); await cmd(page).waitFor(); assert.match(await cmd(page).innerText(), /DEMO-2612-0302/, "本機記得工廠說過在做的那張可以停工");
});
t("q2 已報大於 0 的 pending 單（L-142 規則改變：當成做中）：寫生產中、開工視窗是做中不能勾；報工／停工／完工可按", async () => {
  const be = blindReported(makeBackend({ at: EVENING, role: "admin" })); const { page } = await start(be);
  for (const n of [301, 302]) { assert.match(await stripText(page, "B03", W(n)), /生產中/); assert.doesNotMatch(await stripText(page, "B03", W(n)), /舊 MES/); }
  assert.equal(await cardOf(page, "B03").locator("[data-hmcall-why]").count(), 0);
  for (const kind of ["stop", "finish"]) assert.deepEqual(await pickRows(page, kind), [W(301), W(302)], kind);
  await openAction(page, "start", "B03");
  for (const n of [301, 302]) { const row = sheet(page).locator(`[data-hmcall-continue] [data-hmcall-pick-row="${W(n)}"]`); assert.match(squash(await row.innerText()), /做中/); assert.equal(await row.locator("[data-hmcall-action-check]").isDisabled(), true, `${W(n)} 不能勾`); }
  await closeSheet(page); await openReportPage(page, "B03"); await fill(page, W(301), 50); await fill(page, W(302), 9); await sendAll(page); assert.deepEqual(finals(be), [["B03", W(301), 1, 4], ["B03", W(302), 1, 2]]);
});
t("r 待做池載入掛住：已派單開工仍可送，不會自動送池單", async () => {
  const be = different(makeBackend({ role: "admin" })); const { page } = await start(be); be.hooks.any = (p) => (p === "/dispatch_pool_items" ? new Promise(() => {}) : null);
  await openAction(page, "start", "B03"); assert.equal(await sheet(page).isVisible(), true); const qty = sheet(page).locator("[data-hmcall-action-qty]"); await qty.fill("22");
  await sheet(page).locator("[data-hmcall-action-submit]").click(); await until(() => be.commands("start").length === 1, "已派單送出");
  assert.deepEqual(commands(be), [["start", "B03", W(302), 1]]); assert.equal(be.claims.length, 0, "不可自動送池單");
});
t("r2 B03 載入掛住時 B04 不受影響，之後也不會自己跳出 B03 的畫面", async () => {
  const be = different(makeBackend({ role: "admin" })); const { page } = await start(be); be.hooks.any = (p) => (p === "/dispatch_pool_items" ? new Promise(() => {}) : null);
  await openAction(page, "start", "B03"); assert.equal(await sheet(page).isVisible(), true); await closeSheet(page); await openAction(page, "stop", "B04"); await cmd(page).waitFor({ timeout: 2000 }); assert.match(await cmd(page).innerText(), /DEMO-2612-0401/);
  await confirm(page); assert.deepEqual(commands(be), [["stop", "B04", W(401), 1]]); await page.evaluate(() => machtileStationCmdCloseSheet()); await page.waitForTimeout(5500); assert.equal(await cmd(page).count(), 0); assert.equal(await sheet(page).isVisible().catch(() => false), false);
});
t("s 越南文：B07 卡片、開工視窗、B03 卡片都沒有 MES cũ／舊 MES（已報 0 與已報過都一樣）", async () => {
  for (const reported of [0, 10]) {
    const be = legacyOnly(makeBackend(), 701, 301); be.of(W(701)).reported = reported; const { page } = await start(be, { lang: "vi" });
    for (const code of ["B07", "B03"]) assert.doesNotMatch(squash(await cardOf(page, code).innerText()), /MES cũ|舊 MES/, `${code} ${reported}`);
    assert.doesNotMatch(squash(await cardOf(page, "B07").locator('.process-flow [aria-current="step"]').innerText()), /MES cũ|xem ở/);
    await openAction(page, "start", "B07"); const text = squash(await sheet(page).innerText()); assert.match(text, /Bắt đầu/); assert.doesNotMatch(text, /MES cũ|舊 MES/, `開工視窗 ${reported}`); await closeSheet(page);
  }
});
t("u 掛機台編號空的：已報過、雲端說在做或停工中、預排都列在卡片；報工只列做中或今天開工的", async () => {
  const be = makeBackend(); const add = (n, extra) => be.add({ machine: "B03", wo: W(n), part: `編號空${n}`, process: "銑床加工", mii: null, started: null, ...extra });
  add(391, { status: "pending", reported: 5 }); add(392, { status: "running" }); add(393, { status: "paused" }); add(394, { status: "pending" });
  const { page } = await start(be); for (const n of [391, 392, 393, 394]) assert.equal(await strip(page, "B03", W(n)).count(), 1, String(n));
  await openReportPage(page, "B03"); for (const [n, count] of [[391, 1], [392, 1], [393, 1], [394, 0]]) assert.equal(await rowOf(page, W(n)).count(), count, `報工 ${n}`);
});
t("v 雲端 pending 只改卡片上的字：機台狀態、空閒篩選照原本判斷，不會變成未回報機台；不寫舊 MES", async () => {
  const be = legacyOnly(makeBackend(), 301, 302); const { page } = await start(be); assert.doesNotMatch(await pill(page, "B03"), /舊 MES/); assert.match(await pill(page, "B03"), /空閒/);
  assert.deepEqual(await page.evaluate(() => { const m = state.machines.find((x) => x.name === "B03"); return [m.status, matchesStatusFilter(m, "空閒"), machineAdminMeta(m).status.label === statusMeta.idle.label]; }), ["idle", true, true]);
});
t("w 今天在 APP 開過工、雲端仍 pending：底部寫今日已開工、報工鈕可按，不同時寫「今天還沒開工」", async () => {
  const be = legacyOnly(makeBackend(), 701); be.today.push({ id: "t1", process_id: pid(be.of(W(701))), report_type: "dailyStart", completed_qty: 0, defect_qty: 0, operator_ids: [], created_at: be.now(), started_at: be.now() });
  const { page } = await start(be); assert.equal(await page.evaluate(() => [...machtileCardState.today.values()].some((x) => x.type !== "finish")), true, "測試前提：今天有開工紀錄");
  assert.match(await footer(page, "B07"), /今日已開工/); const all = squash(await cardOf(page, "B07").innerText()); assert.doesNotMatch(all, /今天還沒開工|舊 MES/);
  assert.equal(await page.locator('[data-hmc-all-open="B07"]').isEnabled(), true);
});
const openFinish = async (page) => { await openAction(page, "finish", "B03"); await pick(page, W(302)).click(); await page.locator("#finishSheet.is-open").waitFor(); assert.match(await page.locator("#finishSheet").innerText(), /DEMO-2612-0302/); await page.waitForTimeout(800); await page.locator("#completedQty").fill("100"); await page.waitForTimeout(800); };
t("k 完工只報、只關點的那一張", async () => {
  const be = makeBackend({ at: EVENING }); const { page } = await start(be); await openFinish(page); await page.locator("#reportForm .submit-report").first().click(); await hold(page, "B03", () => be.commands("close").length > 0);
  assert.deepEqual(finals(be), [["B03", W(302), 1, 80]]); assert.deepEqual(commands(be), [["close", "B03", W(302), 1]]); assert.equal(be.of(W(301)).off, false);
});
t("k2 完工開著時那張被移走：0 送出", async () => {
  const be = makeBackend({ at: EVENING }); const { page } = await start(be); await openFinish(page); be.of(W(302)).machine = "B04"; await page.locator("#reportForm .submit-report").first().click(); await page.waitForTimeout(2500);
  assert.deepEqual(finals(be), []); assert.deepEqual(commands(be), []);
});
t("k3 完工開著時那張被別台停工：擋下並提示，0 送出", async () => {
  const be = makeBackend({ at: EVENING }); const { page } = await start(be); await openFinish(page); be.of(W(302)).status = "paused"; await page.locator("#reportForm .submit-report").first().click(); await page.waitForTimeout(2500);
  assert.deepEqual(finals(be), []); assert.deepEqual(commands(be), []); assert.match(await page.locator("#finishSheet").innerText(), /狀態剛剛變了/);
});
t("k4 完工預覽後、長按確認前才被停工：最後一關也擋", async () => {
  const be = makeBackend({ at: EVENING }); const { page } = await start(be); await openFinish(page); await page.locator("#reportForm .submit-report").first().click();
  await page.locator('[data-station-report-confirm="B03"]').first().waitFor({ timeout: 20000 }); be.of(W(302)).status = "paused";
  await hold(page, "B03", async () => be.finals().length > 0 || /狀態剛剛變了/.test(await page.locator("#finishSheet").innerText())); assert.deepEqual(finals(be), []); assert.deepEqual(commands(be), []);
});
t("l B06 兩張其中一張已套用但斷線：重新整理後查原編號，不重送；另一張照送", async () => {
  const be = b06Two(makeBackend({ at: EVENING })); const { page } = await start(be); await openReportPage(page, "B06");
  be.hooks.submit = (b, preview) => { if (!preview && b.p_expected_order_no === W(601)) { be.blockRead = true; return { abort: true, apply: true }; } return null; };
  be.hooks.any = (p, body, q) => (p === "/station_commands" && be.blockRead && be.finals().some((x) => x.p_expected_order_no === W(601) && q.includes(x.p_command_uuid)) ? { abort: true } : null);
  await fill(page, W(601), 15); await fill(page, W(602), 27); await sendAll(page);
  const first = be.finals().find((x) => x.p_expected_order_no === W(601)); assert.ok(first); assert.equal(be.finals().length, 2);
  be.blockRead = false; be.requests.length = 0; await reload(page); await openReportPage(page, "B06"); await idle(page); await page.waitForTimeout(1200);
  assert.deepEqual(finals(be).sort(), [["B06", W(601), 1, 5], ["B06", W(602), 1, 7]]); assert.equal(be.of(W(601)).reported, 15); assert.equal(be.of(W(602)).reported, 27);
  assert.ok(be.requests.some((x) => x.includes(first.p_command_uuid)), "用原編號查"); assert.match(await rowOf(page, W(601)).innerText(), /上次報工已經進去（＋5 件）/);
});
t("m B07 單張維持原來版面：目前工單、路線、進度、程式都在；底部寫狀態", async () => {
  const be = makeBackend(); const { page } = await start(be); const card = cardOf(page, "B07"); const all = squash(await card.innerText());
  assert.match(all, /目前工單 DEMO-2612-0701 · 展示件庚/); assert.doesNotMatch(all, /同時做|尚未開工/); assert.equal(await card.locator(".process-flow").count(), 1); assert.equal(await card.locator(".machine-metrics").count(), 1); assert.equal(await card.locator(".machine-program-details").count(), 1);
  assert.match(await footer(page, "B07"), /今日已開工/); await openAction(page, "stop", "B07"); await cmd(page).waitFor(); assert.match(await cmd(page).innerText(), /DEMO-2612-0701/);
});
t("n B01 旗標開也維持原路：停工先點名，不走直達", async () => {
  const be = makeBackend(); be.orders.filter((o) => o.machine === "B01" && o.wo !== W(101)).forEach((o) => { o.off = true; }); const { page } = await start(be, { flag: ["B01", "B02", ...FLAG] });
  await openAction(page, "stop", "B01"); assert.equal(await sheet(page).isVisible(), true); assert.equal(await cmd(page).count(), 0); assert.equal(await pick(page, W(101)).count(), 1);
});
t("o 旗標全關整頁、只開 B03 時其他台，都跟底版逐字相同", async () => {
  const grid = async (opts) => { const s = await start(makeBackend(), opts); await s.page.waitForTimeout(600); return s; };
  const before = await grid({ flag: null, base: BASE, patch: null }), off = await grid({ flag: null }), only = await grid({ flag: ["B03"] });
  const whole = (s) => s.page.locator("#workOrderGrid").evaluate((e) => e.outerHTML); assert.equal(await whole(off) === await whole(before), true, "旗標全關整頁逐字不變");
  for (const code of ["A01", "B01", "B02", "B04", "B05", "B06", "B07"]) assert.equal(await html(only.page, code) === await html(before.page, code), true, `${code} 逐字不變`);
  assert.equal(await html(only.page, "B03") === await html(before.page, "B03"), false, "B03 應該有變（確認比對真的有作用）");
});
t("z 正式設定原樣：B03 用新畫面、B04–B07 也用；B01／B02 開放後走六塊盤全部掛單畫面（L-136）", async () => {
  const { page } = await start(makeBackend(), { liveConfig: true });
  assert.deepEqual(await page.evaluate(() => [...config.hmcAllOrdersMachines]), ["B01", "B02", ...FLAG]); assert.equal(await page.evaluate(() => config.cardStepTotalEnabled), true);
  assert.equal(await cardOf(page, "B03").locator("[data-hmcall-strip-order]").count() >= 2, true);
  for (const code of FLAG) assert.equal(await cardOf(page, code).locator("[data-hmcall-orders]").count(), 1, code);
  for (const code of ["B01", "B02"]) {
    const card = cardOf(page, code); assert.equal(await card.count(), 1, code);
    // 六塊盤走交換盤卡片，不出 B03–B07 的 [data-hmcall-orders] 列表（app.js machtileHmcNoPalletOrders 排除 B01/B02）；整台報工頁入口剛好一個
    assert.equal(await card.locator("[data-hmcall-orders]").count(), 0, `${code} 不出 B03–B07 的列表`);
    assert.equal(await card.locator(`[data-hmc-all-open="${code}"]`).count(), 1, `${code} 整台報工頁入口`);
    for (const kind of ["start", "stop"]) assert.equal(await card.locator(`[data-hmc-action="${kind}"][data-hmc-machine="${code}"]`).count(), 1, `${code} ${kind}`);
    assert.equal(await card.locator(".machine-report-button,.machine-finish-button").count(), 0, `${code} 沒有單張報工／完工鈕`);   // 盤號條的「看這張」(data-card-pick) 是原本就有的查看鈕，不算
    assert.doesNotMatch(await card.innerText(), /請先選現在做哪張/, `${code} 沒有 sticky「先選現在做哪張」紅框`);
  }
  // sticky 讓位：B01/B02 在 stickyCardPickMachines 也不走「先選現在做哪張」；只拿掉 hmcAll 就會走（回滾要九份一起拿）
  assert.deepEqual(await page.evaluate(() => ["B01", "B02", "B03"].map((c) => [config.stickyCardPickMachines.includes(c), machtileStickyPickEnabled(c), machtileStickyBindEnabled(c)])), [[true, false, true], [true, false, true], [true, false, true]]);
  assert.equal(await page.evaluate(() => { const keep = config.hmcAllOrdersMachines; config.hmcAllOrdersMachines = keep.filter((c) => c !== "B01"); try { return machtileStickyPickEnabled("B01"); } finally { config.hmcAllOrdersMachines = keep; } }), true);
  // 六塊盤同掛多張：B01 整台報工頁一次列出全部掛單（假後端 B01 掛多張）
  await page.locator('[data-hmc-all-open="B01"]').click();
  await page.waitForFunction(() => !machtileHmcAllOrdersState.loading && machtileHmcAllOrdersState.open, null, { timeout: 15000 });
  assert.equal(await sheet(page).locator("[data-hmcall-row]").count() >= 2, true, "B01 報工頁列出 2 張以上");
});
t("p 800 與 390：不超寬、捲到底時四顆鈕不被浮動列蓋住（中、越）", async () => {
  for (const viewport of [{ width: 800, height: 1280 }, { width: 390, height: 844 }]) for (const lang of ["", "vi"]) {
    const be = b06Two(different(makeBackend())); const { page } = await start(be, { viewport, lang });
    const wide = await page.evaluate(() => [...document.querySelectorAll("[data-hmcall-orders] *")].filter((e) => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== "inline").map((e) => e.className)); assert.deepEqual(wide, [], `${viewport.width}${lang}`);
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight)); await page.waitForTimeout(300);
    const covered = await page.evaluate(() => { const card = [...document.querySelectorAll("#workOrderGrid article.machine-tile-card")].filter((e) => e.querySelector("[data-hmcall-orders]")).at(-1);
      return [...card.querySelectorAll(".hmcall-action")].filter((b) => { const r = b.getBoundingClientRect(); return [[r.left + 6, r.top + 6], [r.right - 6, r.bottom - 6]].some(([x, y]) => document.elementFromPoint(x, y) !== b); }).map((b) => b.textContent); });
    assert.deepEqual(covered, [], `${viewport.width}${lang} 被蓋住`);
  }
});

const swap = (from, to) => (src) => { assert.equal(src.split(from).length, 2, `找不到要拿掉的防護：${from.slice(0, 60)}`); return src.replace(from, () => to); };
const BLIND = "if (!machtileHmcCloudBlind(order)) return machtileHmcOrderPhase(order);", CANSTART = '!== "running" || machtileHmcCloudBlind(order);';
const MUTATIONS = [
  ["沒交換盤仍讀白天計畫", "a ", swap("const day = machtileHmcHasExchangePallet(key) ? machtileHmcDayLoad(key, { force: true }) : Promise.resolve();", "const day = machtileHmcDayLoad(key, { force: true });")],
  ["多張仍走單張版面", "c ", swap("const hmcMulti = hmcCount > 1;", "const hmcMulti = false;")],
  ["路線混用第一張", "c ", swap("const route = machtileProcessFlows.get(order.id);\n  const list", "const route = machtileProcessFlows.get(machtileHmcAllOrderCandidates(order.machine)[0].id);\n  const list")],
  ["展開狀態不保留", "c ", swap("machtileHmcOrderMoreOpen.add(key); else", "void 0; else")],
  ["機台上方只看第一張", "d ", (src) => swap("machtileHmcOrdersMachineStatus(machine) || status;", "status;")(swap('  if (hmcStatus && hmcStatus !== "stale") return hmcStatus;', "  ")(src))],
  ["底部照舊寫今日尚未開工", "e ", swap("${hmcNoPallet ? machtileHmcFooterStatus(order, machine, hmcCount) : machtileCardFooterStatus(order, machine)}", "${machtileCardFooterStatus(order, machine)}")],
  ["看不到狀態就當沒開工", "e ", swap('return claim.pending || claim.stale ? "unstarted" : "unknown";', 'return "unstarted";')],
  ["單張路線仍寫未開始", "e ", swap('hmcNoPallet ? machtileHmcSingleFlowMarkup(order, { level: flowLevel, machine }) : ', "")],
  ["已報過就當生產中", "e2", swap(BLIND, BLIND.replace("!machtileHmcCloudBlind(order)", "!machtileHmcCloudBlind(order) || Number(order.done) > 0"))],
  ["本機記錄就寫生產中", "q ", swap(BLIND, BLIND.replace("!machtileHmcCloudBlind(order)", "!machtileHmcCloudBlind(order) || machtileHmcLegacyRunning(order)"))],
  ["看不到狀態的從開新單拿掉（本機記錄）", "q ", swap(CANSTART, '!== "running";')],
  ["看不到狀態的從開新單拿掉（已報過）", "q2", swap(CANSTART, '!== "running";')],
  ["點名防呆不認看不到狀態的", "q2", swap('kind === "start" ? !machtileHmcCanStart(order)', 'kind === "start" ? phase === "running"')],
  ["待做池不限時等待", "r 待", swap("timer = setTimeout(resolve, MACHTILE_HMC_POOL_WAIT_MS);", "timer = 0;")],
  ["載入中再按沒反應", "r 待", swap('{ showToast(machtileHmcText("loading")); return; }', "return;")],
  ["一台載入中鎖住全部", "r2", swap("machtileHmcDirectBusy.has(key)", "machtileHmcDirectBusy.size")],
  ["等完自己跳出舊機台畫面", "r2", swap("    if (seq !== machtileHmcDirectSeq) return;", "    ")],
  ["越南文單張路線照舊寫", "s ", swap('return order && machtileHmcOrderState(order) === "unknown"\n    ?', "return false\n    ?")],
  ["路線只認中文未開始", "s ", swap('<i[^>]*><\\/i>)[^<]*(?=', '<i[^>]*><\\/i>)未開始(?=')],
  ["編號空就不列", "u ", swap('  if (Number(order.done || 0) > 0 || ["running", "paused"]', '  if (false && ["running", "paused"]')],
  ["看不到狀態寫進機台狀態", "v ", swap('if (hmcStatus && hmcStatus !== "stale")', "if (hmcStatus)")],
  ["單張底部寫今日已開工", "w ", swap(" && !blindStarted)", ")")],
  ["頁尾不留空間", "p ", swap('holder.classList.toggle("has-hmcall-orders"', 'holder.classList.toggle("removed-by-test"')],
  ["工廠回已在做當成失敗", "f ", swap('view?.code === "ALREADY_RUNNING" && machtileHmcNoPalletOrders(code);', "false;")],
  ["已在做不記住", "f ", swap('return machtileHmcLegacyRunning(order) ? "running" : "unstarted";', 'return "unstarted";')],
  ["預排當成掛單（卡片清單）", "g ", swap(".filter((order) => machtileIsCardCandidateOrder(order) && machtileHmcReallyAttached(order));\n}", ".filter((order) => machtileIsCardCandidateOrder(order));\n}")],
  ["預排當成目前工單", "g ", swap(".filter((order) => machtileIsCardCandidateOrder(order) && machtileHmcReallyAttached(order)).forEach", ".filter(machtileIsCardCandidateOrder).forEach")],
  ["預排進批次報工", "g ", swap(".candidateOrdersForMachine(machtileMachineCardOrders(), code).filter(machtileHmcReallyAttached)", ".candidateOrdersForMachine(machtileMachineCardOrders(), code)")],
  ["直達不換機台", "h ", swap("  if (st.machineCode !== key) { st.rows.clear(); st.orderKeys = []; st.machineCode = key; }   // machtileHmcPick", "  // machtileHmcPick")],
  ["換機台功能改停卡片那張", "i2", swap("await machtileTakeoverOpenStop(code, returnFocus, boundOrder); return;", "await machtileTakeoverOpenStop(code, returnFocus, machtileCardOrderForMachine(code)); return;")],
  ["停工送出前不查還在不在", "j 停", swap("const left = await machtileHmcCommandLeft(sheet)", "const left = await Promise.resolve(false)")],
  ["停工送出前不比狀態", "j2", swap('return machtileHmcStateChanged(sheet.hmcOpenState, seen.status) ? "changed" : false;', "return false;")],
  ["點名清單不比狀態", "j3", swap('if (machtileHmcNoPalletOrders(code) && (kind === "stop"', 'if (false && (kind === "stop"')],
  ["完工送出前不比狀態（第一關）", "k3", swap("const changed = !left && machtileHmcFinishStateChanged(order, seen.status);", "const changed = false;")],
  ["完工送出前不比狀態（最後一關）", "k4", swap("const changed = !left && !options.batch && machtileHmcFinishStateChanged(order, seen.status);", "const changed = false;")],
  ["重新整理不還原結果不明", "l ", swap("  const pendingRows = machtileHmcPendingRestore(key);", "  const pendingRows = [];")],
  ["B01 也走直達", "n ", swap("else if (machtileHmcNoPalletOrders(opener.dataset.hmcMachine)) void", "else if (true) void")],
];

async function shots() {
  const dir = path.join(appDir, "screenshots"); fs.mkdirSync(dir, { recursive: true });
  // 單張卡片的圖先藏浮動列（另有一張照實拍整個畫面）
  const card = async (page, code, name) => { await page.addStyleTag({ content: ".machtile-session-badge,#aiSupportFab,.mobile-tabbar,.mobile-fab,nav{visibility:hidden!important}" }); await cardOf(page, code).screenshot({ path: path.join(dir, name) }); };
  const names = (be) => { different(be); Object.assign(be.of(W(301)), { partNo: "CPDG-10-05" }); Object.assign(be.of(W(302)), { partNo: "CPDG-10-06" }); return b06Two(be); };
  for (const [width, height] of [[800, 1280], [390, 844]]) {
    const tag = width === 800 ? "800x1280" : "390"; const viewport = { width, height };
    const one = await start(names(makeBackend({ at: EVENING })), { viewport });
    await one.page.locator('[data-hmc-all-open="B03"]').evaluate((e) => e.scrollIntoView({ block: "center" })); await one.page.waitForTimeout(300); await one.page.screenshot({ path: path.join(dir, `r2-01b-B03-實際畫面含浮動列-${tag}.png`) });
    await card(one.page, "B03", `r2-01-B03-一做一停-${tag}.png`); await card(one.page, "B07", `r2-04-B07-單張-${tag}.png`); await card(one.page, "B06", `r2-05-B06-兩張-${tag}.png`);
    const be = names(makeBackend({ at: EVENING })); be.of(W(302)).status = "running"; const two = await start(be, { viewport });
    await openReportPage(two.page, "B03"); await fill(two.page, W(301), 12); await fill(two.page, W(302), 63); await two.page.screenshot({ path: path.join(dir, `r2-02-B03-報工-${tag}.png`) }); await closeSheet(two.page);
    await openAction(two.page, "stop", "B03"); await two.page.screenshot({ path: path.join(dir, `r2-03-B03-停工點名-${tag}.png`) });
    const three = await start(legacyOnly(names(makeBackend({ at: EVENING })), 301, 302), { viewport }); await card(three.page, "B03", `r2-06-B03-只有舊MES開工-${tag}.png`);
    const four = blindReported(makeBackend({ at: "2026-12-18T08:00:00+08:00" })); [301, 302].forEach((n) => Object.assign(four.of(W(n)), { lastReport: "2026-12-17T16:40:00+08:00", due: "2026-12-30" })); Object.assign(four.of(W(301)), { partNo: "CPDG-10-05", part: "平蓋大孔" }); Object.assign(four.of(W(302)), { partNo: "CPDG-10-06", part: "平蓋小孔" });
    await card((await start(four, { viewport })).page, "B03", `r3-01-B03-已報過但舊MES開工-${tag}.png`);
    await Promise.all(opened.splice(0).map((s) => s.close()));
  }
}

const browser = await launch();
const args = process.argv.slice(2), mutate = args.includes("--mutate"), only = args.filter((a) => !a.startsWith("--")).join(" ");
const run = async (fn) => { problems.length = 0; try { await fn(); assert.deepEqual(problems, [], "沒有頁面錯誤、沒有外連"); } finally { await Promise.all(opened.splice(0).map((s) => s.close().catch(() => {}))); } };
let pass = 0; const failed = [];
if (args.includes("--shots")) { await shots(); pass = 1; console.log("截圖完成"); } else if (mutate) {
  for (const [name, test, patch] of MUTATIONS.filter((m) => m[0].includes(only))) {
    const target = tests.find((x) => x.name.startsWith(test)); assert.ok(target, test); let red = ""; mutation = patch;
    try { await run(target.fn); } catch (error) { red = String(error.message).split("\n")[0]; }
    if (red && !/找不到要拿掉的防護/.test(red)) { pass += 1; console.log(`RED-OK ${name} → 「${target.name.slice(0, 20)}」：${red.slice(0, 110)}`); } else { failed.push(name); console.log(`NOT-RED ${name} ${red}`); }
  }
} else for (const { name, fn } of tests.filter((x) => x.name.startsWith(only))) {
  try { await run(fn); pass += 1; console.log(`PASS ${name}`); } catch (error) { failed.push(name); console.log(`FAIL ${name}\n     ${String(error.stack || error).split("\n").slice(0, 12).join("\n     ")}`); }
}
await browser.close();
console.log(`${failed.length ? "FAILED" : "BMULTI_ORDERS_OK"} ${pass} 過／${failed.length} 失敗${failed.length ? `：${failed.join("、")}` : ""}`);
process.exit(failed.length ? 1 : 0);
