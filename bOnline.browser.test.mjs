// L-142 r4：B03–B07 四鈕、批次開工（依序一張一張送、每張等工廠結果）與今日報工。全程 fixture，0 正式連線。
// 跑法：node bOnline.browser.test.mjs [--mutation=名稱] [--only=案名開頭]；變異都改正式呼叫點，必須讓本測試變紅。
import assert from "node:assert/strict";
import { cardOf, launch, makeBackend, open, pid, problems, sheet, until } from "./hmcAllOrdersFixture.mjs";
const FLAG = ["B03", "B04", "B05", "B06", "B07"], AT = "2026-12-17T14:20:00+08:00";
const BASE = "5b3ef3a8ebe897551bd3c0b71b977a275d4c656d"; // 12/31 換成當時正式版，下次上線後要跟著換
const W = (n) => `DEMO-2612-${String(n).padStart(4, "0")}`;
const MUTATIONS = {
  // 依序送出改回同時送
  seq: [["  for (let i = 0; i < keys.length; i += 1) {\n    const key = keys[i], entry = st.batch.items[i];", "  await Promise.all(keys.map(async (_, i) => {\n    const key = keys[i], entry = st.batch.items[i];"],
    ["    if (result.tone !== \"bad\" || key.startsWith(\"pool:\")) st.actionSelected.delete(key);\n  }\n", "    if (result.tone !== \"bad\" || key.startsWith(\"pool:\")) st.actionSelected.delete(key);\n  }));\n"]],
  // 池單不等工廠確認接單就開工
  pool: [["return found && !context.pending && !context.stale && found.dispatchPoolStatus !== \"rejected\" ? found : null;", "return found && found.dispatchPoolStatus !== \"rejected\" ? found : null;"]],
  // 卡片拿掉「雲端說在做」的判斷
  running: [["return [...phases.running, ...phases.stopped, ...phases.unstarted].filter((order) => machtilePickStartedToday(code, order) || machtileHmcOrderPhase(order) === \"running\");", "return [...phases.running, ...phases.stopped, ...phases.unstarted].filter((order) => machtilePickStartedToday(code, order));"]],
  // 拿掉送出中的連點防護
  dbl: [["if (st.submitting || st.action !== \"start\") return;", "if (st.action !== \"start\") return;"]],
  // 繼續做的單數量共用第一格
  qty: [["const qty = st.actionQty.get(key);", "const qty = [...st.actionQty.values()][0];"]],
  // 開工／停工套用後的提示放回「（舊 MES）」
  mes: [["showToast(machtileHmcNoPalletOrders(code) ? `${code} ${view.title}` : `${code} ${view.title}（舊 MES）`);", "showToast(`${code} ${view.title}（舊 MES）`);"]],
  // 完工視窗預覽鈕放回舊 MES 字樣
  // r5 H1：關視窗時不停止排隊
  closeNoStop: [["if (st.batch && st.view === \"action\") { st.batch.closed = true; if (!st.batch.done) st.batch.stop = \"closed\"; }", "if (st.batch && st.view === \"action\") { st.batch.closed = true; }"]],
  // r5 H1：關視窗時把等工廠的那張當成未送、留著勾（會被重送）
  closeResend: [["if (end.handoff) return { tone: \"wait\", text: machtileHmcText(\"batch_handoff\"), uuid, stopRest: true };", "if (end.handoff) return { tone: \"cancel\", text: machtileHmcText(\"batch_cancelled\"), stopRest: true };"]],
  // r5 M1：送出回應斷線時不帶數量
  dropQty: [["onError: () => ({ recordExtra: resumed && qty !== \"\" && qty != null ? { dailyStart: machtileStationCmdDailyStartSnapshot(order, Number(qty), uuid, code) } : {} }) });", "onError: () => ({ recordExtra: {} }) });"]],
  // Genspark #1：三元寫反（B01/B02 會算 unknown）
  g1: [["const unknown = machtileHmcNoPalletOrders(code) ? phases.unstarted.filter((order) => machtileHmcOrderState(order) === \"unknown\").length : 0;", "const unknown = machtileHmcNoPalletOrders(code) ? 0 : phases.unstarted.filter((order) => machtileHmcOrderState(order) === \"unknown\").length;"]],
  // Genspark #2：沒開工的文案套到 B01/B02
  g2: [["const why = (empty) => lockText || (empty ? machtileHmcText(machtileHmcNoPalletOrders(code) ? \"no_started_today\" : \"no_running\") : \"\");", "const why = (empty) => lockText || (empty ? machtileHmcText(\"no_started_today\") : \"\");"]],
  // Genspark #3：拿掉送出前的擋
  g3: [["  if (block) { showToast(machtileHmcPlainReason(machtileDisplayText(block)), \"error\"); machtileRenderHmcAllOrders(); return; }\n", ""]],
  // Genspark #3：拿掉每張送出前的鎖檢查
  g3b: [["  if (lock) return { tone: \"bad\", text: machtileHmcPlainReason(machtileDisplayText(lock)) };\n", ""]],
  // Genspark #4：批次收尾中按別台沒提示
  g4: [["  if (st.submitting || st.entering) { if (!st.open && st.batch && !st.batch.done) showToast(machtileHmcText(\"sending_wait\")); return; }\n  const key = String(code || \"\").toUpperCase();\n  const { workDate }", "  if (st.submitting || st.entering) return;\n  const key = String(code || \"\").toUpperCase();\n  const { workDate }"]],
  // Genspark #5：拿掉 finally 收尾
  g5: [["  } catch (error) {\n    console.warn(\"hmc batch start stopped\", error);\n  } finally {\n    st.submitting = false; st.sentAny = true; st.batch.index = keys.length; st.batch.done = true;\n  }\n  machtileRenderHmcAllOrders();", "  } finally {}\n  st.submitting = false; st.sentAny = true; st.batch.index = keys.length; st.batch.done = true;\n  machtileRenderHmcAllOrders();"]],
  mes2: [["machtileTranslate(machtileHmcNoPalletOrders(code) ? \"station_report_preview_button_app\" : \"station_report_preview_button\")", "machtileTranslate(\"station_report_preview_button\")"]],
};
const mutationName = process.argv.find((x) => x.startsWith("--mutation="))?.split("=")[1] || "";
const mutation = mutationName ? (src) => {
  const changes = MUTATIONS[mutationName]; assert.ok(changes, `未知變異 ${mutationName}`);
  for (const [from, to] of changes) { assert.equal(src.split(from).length, 2, `正式呼叫點不存在：${from}`); src = src.replace(from, to); }
  return src;
} : null;
const only = process.argv.find((x) => x.startsWith("--only="))?.split("=")[1] || "";
const browser = await launch();
const opened = [];
async function start(be, options = {}) { const s = await open(be, { flag: FLAG, ...(mutation ? { patch: mutation } : {}), ...options }); opened.push(s); await watchToasts(s.page); return s; }
// 攔 showToast：開工／停工套用後的提示不可以有舊 MES
async function watchToasts(page) { await page.evaluate(() => { window.__toasts = []; const real = window.showToast; window.showToast = (message, ...rest) => { window.__toasts.push(String(message)); return real(message, ...rest); }; }); }
const toasts = (page) => page.evaluate(() => window.__toasts.slice());
const tones = (page) => page.evaluate(() => Object.fromEntries([...machtileHmcAllOrdersState.actionResults].map(([k, v]) => [k, v.tone])));
const head = (page) => page.evaluate(() => document.querySelector("#hmcAllOrdersSheet [data-hmcall-batch-head]")?.textContent || "");
const batchDone = (page) => page.waitForFunction(() => machtileHmcAllOrdersState.batch?.done === true && !machtileHmcAllOrdersState.submitting, null, { timeout: 90000 });
const keyOf = (page, wo) => page.evaluate((w) => `order:${machtileHmcAllOrderKey(machtileHmcAllOrderCandidates("B03").find((o) => o.id === w))}`, wo);
// B03 兩張昨天開工、昨晚停工（各自不同已報數）＋一張已派新單＋一張待做池；工廠照正式時序（先 pending、約 1.2 秒後套用、同台在途就拒絕）
function fixture(options = {}) {
  const be = makeBackend({ at: AT, factory: { lagMs: 1200 }, ...options });
  be.orders.filter((o) => o.machine === "B03").forEach((o, i) => { o.status = "paused"; o.started = "2026-12-16T02:00:00.000Z"; o.reported = 10 + i * 10; });
  be.add({ machine: "B03", wo: W(303), partNo: "QA-B03-3", part: "已派新單", status: "pending", started: null, reported: 0 });
  be.pool[0].eligible_machine_codes = ["B03"]; be.pool.splice(1);
  return be;
}
const openStart = async (page) => { await page.locator('[data-hmc-action="start"][data-hmc-machine="B03"]').click(); await sheet(page).locator("[data-hmcall-action-submit]").waitFor(); };
const check = (page, attr, wo) => sheet(page).locator(`[${attr}="${wo}"] [data-hmcall-action-check]`).check();
const uncheckContinue = async (page) => { const on = sheet(page).locator("[data-hmcall-continue] [data-hmcall-action-check]:checked"); while (await on.count()) { const before = await on.count(); await on.first().click(); await until(async () => (await on.count()) < before, "取消勾選"); } };
const cases = [];
const t = (name, fn) => { if (!only || name.startsWith(only)) cases.push({ name, fn }); };

t("a 一次送 4 張：依序送、每張等工廠結果、不撞在途、數量各自記、池單接一次、連按只送一次", async () => {
  const be = fixture(), { page } = await start(be);
  const labels = await cardOf(page, "B03").locator(".hmcall-action").allTextContents();
  assert.deepEqual(labels, ["開工", "報工", "停工", "完工"]);
  for (const code of FLAG) assert.doesNotMatch(await cardOf(page, code).innerText(), /舊 MES|MES cũ|\bMES\b/i, `${code} 卡片不得出現 MES 字樣`);
  await openStart(page);
  assert.match(await sheet(page).innerText(), /勾選要開工的單，按下面一次送出/);
  assert.match(await sheet(page).innerText(), /繼續做的單[\s\S]*加新單[\s\S]*待做池可接的單/);
  const qty = sheet(page).locator("[data-hmcall-action-qty]"); assert.equal(await qty.count(), 2);
  await qty.nth(0).fill("18"); await qty.nth(1).fill("27");
  await check(page, "data-hmcall-pick-row", W(303)); await check(page, "data-hmcall-pool-row", W(201));
  assert.equal(await sheet(page).locator("[data-hmcall-action-submit]").innerText(), "開工 4 張並補報 15 件");
  // 畫面上的進度字一路記下來（頁面內 MutationObserver），結束後再比
  await page.evaluate(() => { window.__heads = []; new MutationObserver(() => { const text = document.querySelector("#hmcAllOrdersSheet [data-hmcall-batch-head]")?.textContent || ""; if (text && window.__heads.at(-1) !== text) window.__heads.push(text); }).observe(document.body, { subtree: true, childList: true, characterData: true }); });
  await page.evaluate(() => { void machtileHmcSubmitBatchStart(); void machtileHmcSubmitBatchStart(); });
  await batchDone(page);
  assert.deepEqual(be.inflightRejects.map((x) => x.p_expected_order_no), [], "同一台不可同時有兩筆在途（正式會回 MACHINE_COMMAND_IN_FLIGHT）");
  assert.deepEqual(be.commands("start").map((x) => x.p_expected_order_no), [W(301), W(302), W(303), W(201)], "依序一張一張送、連按只送一次");
  const heads = await page.evaluate(() => window.__heads);
  assert.deepEqual(heads.filter((x) => /^開工中/.test(x)), ["開工中 1/4", "開工中 2/4", "開工中 3/4", "開工中 4/4"], "進度一張一張走");
  assert.equal(be.claims.length, 1, "池單只接一次");
  assert.equal(be.commands("report").length, 0, "續做總數不補報工");
  for (const n of [301, 302, 303, 201]) assert.equal(be.of(W(n)).status, "running", `${W(n)} 開工`);
  assert.deepEqual(Object.values(await tones(page)).filter((tone) => tone !== "ok"), [], "四張都成功");
  assert.match(await head(page), /完成：成功 4 張、失敗 0 張、待確認 0 張/);
  await until(() => be.appRecords.length === 2, "兩張續做各自記錄數量");
  const qtyOf = Object.fromEntries(be.appRecords.map((x) => [x.process_id, x.report_payload.machine_qty]));
  assert.deepEqual([qtyOf[pid(be.of(W(301)))], qtyOf[pid(be.of(W(302)))]], [18, 27], "每張帶自己的數量");
  assert.equal(await sheet(page).locator("[data-hmcall-action-submit]").isDisabled(), true, "成功送出的清單不可再送");
  await page.evaluate(() => machtileHmcSubmitBatchStart());
  assert.equal(be.commands("start").length, 4, "送完再按不重送");
  const shown = await toasts(page); assert.ok(shown.some((x) => /^B03 已開工$/.test(x)), `有開工提示：${JSON.stringify(shown)}`);
  assert.deepEqual(shown.filter((x) => /舊 MES|MES cũ/.test(x)), [], "開工提示不可有舊 MES");
  assert.doesNotMatch(await sheet(page).innerText(), /舊 MES|MES cũ/);
  assert.doesNotMatch(await cardOf(page, "B03").innerText(), /舊 MES|MES cũ/, "開工後卡片底部也不可有舊 MES");
});

t("b 一張被工廠拒絕：寫出原因、不提舊 MES，後面照送", async () => {
  const be = fixture(); be.hooks.submit = (b) => b.p_command_type === "start" && b.p_expected_order_no === W(301)
    ? { row: { status: "rejected", reject_code: "ORDER_MISMATCH", reject_message: "測試拒絕" } } : null;
  const { page } = await start(be); await openStart(page);
  const qty = sheet(page).locator("[data-hmcall-action-qty]"); await qty.nth(0).fill("18"); await qty.nth(1).fill("27");
  await sheet(page).locator("[data-hmcall-action-submit]").click(); await batchDone(page);
  assert.deepEqual(be.commands("start").map((x) => x.p_expected_order_no), [W(301), W(302)]);
  const text = await sheet(page).innerText(); assert.match(text, /開工失敗：[^\n]*測試拒絕/); assert.doesNotMatch(text, /舊 MES|MES cũ/);
  assert.equal(be.of(W(302)).status, "running");
  assert.deepEqual(await tones(page), { [await keyOf(page, W(301))]: "bad", [await keyOf(page, W(302))]: "ok" });
  assert.match(await head(page), /成功 1 張、失敗 1 張/);
});

// 池單：接單後工廠還沒確認（claimed）＝不可開工。等查過 4 輪仍是 claimed，開工指令必須是 0；確認後才送
async function poolWaitsForAck(claimHook) {
  const be = fixture(); be.ackClaims = false; if (claimHook) be.hooks.claim = claimHook;
  const { page } = await start(be); await openStart(page); await uncheckContinue(page);
  await check(page, "data-hmcall-pool-row", W(201));
  await sheet(page).locator("[data-hmcall-action-submit]").click();
  await until(() => be.claims.length === 1 && be.pool[0].status === "claimed", "接單已套用、工廠還沒確認");
  const polls = () => be.requests.filter((r) => r.startsWith("GET /dispatch_pool_items")).length, seen = polls();
  await until(() => polls() >= seen + 4, "等待期間至少再查 4 次接單狀態");
  assert.equal(be.commands("start").length, 0, "工廠還沒確認接單，不可開工");
  assert.match(await sheet(page).innerText(), /等工廠確認接單/);
  be.pool[0].status = "acknowledged";
  await batchDone(page);
  assert.deepEqual(be.commands("start").map((x) => x.p_expected_order_no), [W(201)], "確認後才開工");
  assert.equal(be.claims.length, 1, "不重接");
  assert.match(await head(page), /成功 1 張/);
}
t("c 池單等工廠確認接單才開工", () => poolWaitsForAck(null));
t("c2 接單回應斷線（其實已接到）：回查到後一樣等確認才開工", () => poolWaitsForAck(() => ({ abort: true, apply: true })));
t("c3 接單回應斷線、回查不到：標待確認、不再接、不開工", async () => {
  const be = fixture(); be.hooks.claim = () => ({ abort: true });
  const { page } = await start(be); await openStart(page); await uncheckContinue(page);
  await check(page, "data-hmcall-pool-row", W(201)); await sheet(page).locator("[data-hmcall-action-submit]").click(); await batchDone(page);
  assert.equal(be.claims.length, 1); assert.equal(be.commands("start").length, 0);
  assert.match(await sheet(page).innerText(), /待確認：還不知道有沒有接到單/); assert.match(await head(page), /待確認 1 張/);
});

t("d 昨天開工、今天還在做：卡片報工／停工／完工可按、報工清單列得到；今天開工的也列", async () => {
  const be = makeBackend({ at: AT });
  for (const n of [301, 302]) { const o = be.of(W(n)); be.today.push({ id: `today-${n}`, process_id: pid(o), report_type: "dailyStart", completed_qty: o.reported, report_payload: { machine_qty: o.reported }, created_at: "2026-12-17T02:00:00.000Z", ended_at: "2026-12-17T02:00:00.000Z" }); }
  be.add({ machine: "B03", wo: W(303), partNo: "QA-B03-3", part: "昨單", status: "running", started: "2026-12-16T02:00:00.000Z" });
  const { page } = await start(be);
  // B04 只有一張昨天開工、雲端仍在做、今天沒有開工紀錄
  for (const [kind, button] of [["report", page.locator('[data-hmc-all-open="B04"]')], ["stop", page.locator('[data-hmc-action="stop"][data-hmc-machine="B04"]')], ["finish", page.locator('[data-hmc-action="finish"][data-hmc-machine="B04"]')]])
    assert.equal(await button.isEnabled(), true, `B04 ${kind} 可按`);
  await page.evaluate(() => machtileOpenHmcAllOrders("B03")); await page.waitForFunction(() => machtileHmcAllOrdersState.open && !machtileHmcAllOrdersState.loading);
  assert.deepEqual((await sheet(page).locator("[data-hmcall-order]").evaluateAll((els) => els.map((e) => e.dataset.hmcallOrder))).sort(), [W(301), W(302), W(303)].sort(), "列今天開工或目前仍在做");
  assert.doesNotMatch(`${await cardOf(page, "B03").innerText()}\n${await sheet(page).innerText()}`, /舊 MES|以舊 MES 為準|舊 MES 目前的狀況/);
});

t("e A01、B01、B02 跟底版逐字不變（測試旗標與正式設定各比一次；正式設定再比 A01 開工／停工確認卡）", async () => {
  for (const liveConfig of [false, true]) {
    const base = await start(makeBackend({ at: AT }), { flag: liveConfig ? FLAG : null, base: BASE, patch: null, liveConfig });
    const now = await start(makeBackend({ at: AT }), { liveConfig });
    for (const code of ["A01", "B01", "B02"]) assert.equal(await cardOf(now.page, code).evaluate((e) => e.outerHTML), await cardOf(base.page, code).evaluate((e) => e.outerHTML), `${code} 逐字不變（liveConfig=${liveConfig}）`);
    await base.close(); await now.close();
  }
  // 正式設定：A01 開工（先停工）、停工（在做）確認卡文字逐字相同（A 機照舊寫舊 MES，不動）
  for (const [kind, status] of [["start", "paused"], ["stop", "running"]]) {
    const texts = [];
    for (const options of [{ base: BASE, patch: null }, {}]) {
      const be = makeBackend({ at: AT }); be.of("DEMO-2612-0901").status = status;
      const s = await start(be, { liveConfig: true, ...options });
      await cardOf(s.page, "A01").locator(`[data-station-cmd="${kind}"]`).click();
      // 開工＝確認卡；停工＝停工報數卡（takeover-panel）。等卡片畫好、讀完資料（有單號）再讀字
      const panel = s.page.locator(".station-cmd-panel").first(); await panel.waitFor();
      await s.page.waitForFunction(() => (!machtileStationCmd.sheet || !machtileStationCmd.sheet.loading) && /DEMO-2612-0901/.test(document.querySelector(".station-cmd-panel")?.innerText || ""));
      texts.push(await panel.innerText()); await s.close();
    }
    assert.ok(texts[0] && texts[1], `A01 ${kind} 視窗：兩邊都要有東西`);
    assert.equal(texts[1], texts[0], `A01 ${kind} 視窗逐字不變`);
  }
});

t("f 停工、完工視窗與停工提示沒有舊 MES", async () => {
  const be = makeBackend({ at: AT }); for (const n of [301, 302]) { const o = be.of(W(n)); be.today.push({ id: `window-${n}`, process_id: pid(o), report_type: "dailyStart", completed_qty: o.reported, report_payload: { machine_qty: o.reported }, created_at: be.now(), ended_at: be.now() }); }
  const { page } = await start(be);
  await page.locator('[data-hmc-action="stop"][data-hmc-machine="B03"]').click();
  await sheet(page).locator(`[data-hmcall-pick-row="${W(301)}"] [data-hmcall-pick]`).click();
  const cmd = page.locator("#machtileStationCmdSheet"); await cmd.waitFor(); assert.doesNotMatch(await cmd.innerText(), /舊 MES|MES cũ/);
  await page.waitForFunction(() => document.querySelector("#machtileStationCmdSheet [data-station-cmd-confirm]")?.disabled === false);
  await cmd.locator("[data-station-cmd-confirm]").click();
  await until(async () => (await toasts(page)).some((x) => /^B03 /.test(x)), "停工套用提示");
  assert.deepEqual((await toasts(page)).filter((x) => /舊 MES|MES cũ/.test(x)), [], "停工提示不可有舊 MES");
  assert.equal(be.of(W(301)).status, "paused");
  await page.evaluate(() => machtileStationCmdCloseSheet());
  if (await sheet(page).isVisible()) await sheet(page).locator("[data-hmcall-close]").first().click();
  await page.locator('[data-hmc-action="finish"][data-hmc-machine="B03"]').click();
  await sheet(page).locator(`[data-hmcall-pick-row="${W(302)}"] [data-hmcall-pick]`).click();
  await page.locator("#finishSheet.is-open").waitFor();
  await page.locator("#finishSheet [data-station-report-preview]").first().waitFor();   // 預覽鈕是非同步畫的：等它出現再讀字
  assert.doesNotMatch(await page.locator("#finishSheet").innerText(), /舊 MES|MES cũ/);
});

t("g 送出中關視窗：等工廠的那張交給卡片繼續等（不重送）、排隊的停下留著勾，卡片寫結果", async () => {
  const be = fixture(); be.factory.hold = true;
  const { page } = await start(be); await openStart(page);
  const qty = sheet(page).locator("[data-hmcall-action-qty]"); await qty.nth(0).fill("18"); await qty.nth(1).fill("27");
  await check(page, "data-hmcall-pick-row", W(303));
  await sheet(page).locator("[data-hmcall-action-submit]").click();
  await until(() => be.commands("start").length === 1 && be.factoryQueue.length === 1, "第 1 張送出、工廠還沒套用");
  await until(async () => /已送出，等工廠確認/.test(await sheet(page).innerText()), "第 1 張在等工廠");
  await sheet(page).locator("[data-hmcall-close]").first().click();
  await page.waitForFunction(() => !machtileHmcAllOrdersState.open, null, { timeout: 3000 });   // 送出中也關得掉
  await page.waitForFunction(() => machtileHmcAllOrdersState.batch?.done === true && !machtileHmcAllOrdersState.submitting, null, { timeout: 5000 });
  const k1 = await keyOf(page, W(301)), k2 = await keyOf(page, W(302)), k3 = await keyOf(page, W(303));
  assert.deepEqual(await tones(page), { [k1]: "wait", [k2]: "cancel", [k3]: "cancel" });
  assert.deepEqual(await page.evaluate(() => [...machtileHmcAllOrdersState.actionSelected].sort()), [k2, k3].sort(), "等工廠的那張不在勾選裡；沒送的留著勾");
  const summary = () => cardOf(page, "B03").locator("[data-hmcall-batch-summary]");
  assert.equal(await summary().innerText(), "開工：1 張等工廠確認、2 張未送（已取消）");
  assert.equal(await page.evaluate(() => machtileStationCmd.pending.B03?.lastStatus), "pending", "那張交給 r21 追蹤");
  be.factory.hold = false;   // 工廠恢復：第 1 張套用
  await until(async () => (await summary().innerText().catch(() => "")) === "開工：1 張成功、2 張未送（已取消）", "卡片結果跟著工廠結果更新", 30000);
  assert.equal(be.commands("start").length, 1, "關掉後不再送、也不重送"); assert.deepEqual(be.inflightRejects, []);
  assert.equal(be.of(W(301)).status, "running"); assert.equal(be.of(W(302)).status, "paused"); assert.equal(be.of(W(303)).status, "pending");
  await until(() => be.appRecords.length === 1, "第 1 張數量有記"); assert.equal(be.appRecords[0].report_payload.machine_qty, 18);
  assert.doesNotMatch(await cardOf(page, "B03").innerText(), /舊 MES|MES cũ/, "卡片不可有舊 MES");
  if (process.env.MACHTILE_R5_SHOT) {
    await page.addStyleTag({ content: "#machtileSessionBadge,#toast,.toast{display:none!important}" });
    const foot = cardOf(page, "B03").locator(".machine-tile-actions.is-hmcall"); await foot.scrollIntoViewIfNeeded(); await page.evaluate(() => scrollBy(0, 200));
    await page.screenshot({ path: process.env.MACHTILE_R5_SHOT });
  }
});

t("h 開工送出回應斷線（工廠其實收到）：之後查到套用，數量照樣記", async () => {
  const be = fixture(); let cut = true;
  be.hooks.submit = (b) => (b.p_command_type === "start" && cut ? ((cut = false), { abort: true }) : null);
  const { page } = await start(be); await openStart(page); await uncheckContinue(page);
  await check(page, "data-hmcall-pick-row", W(301));
  await sheet(page).locator(`[data-hmcall-pick-row="${W(301)}"] [data-hmcall-action-qty]`).fill("18");
  await sheet(page).locator("[data-hmcall-action-submit]").click(); await batchDone(page);
  assert.equal(be.commands("start").length, 1, "不重送"); assert.equal(be.of(W(301)).status, "running");
  assert.deepEqual(Object.values(await tones(page)), ["ok"]);
  await until(() => be.appRecords.length === 1, "斷線那張的今日開工數量");
  assert.equal(be.appRecords[0].process_id, pid(be.of(W(301)))); assert.equal(be.appRecords[0].report_payload.machine_qty, 18);
});

// ---- Genspark 審查（r6）回歸 ----
// B01／B02 開全部掛單畫面時（測試旗標含 B01、B02）：沒有開工中的單、或有「看不到狀態」的單，卡片與報工畫面都要跟底版（正式版）逐字相同
t("i B01、B02 沒有開工中的單／有看不到狀態的單：卡片與報工畫面跟底版（正式版）逐字相同（Genspark #1 #2）", async () => {
  const flag = ["B01", "B02", ...FLAG];
  const seed = () => { const be = makeBackend({ at: AT }); be.orders.filter((o) => o.machine === "B01").forEach((o) => { o.status = "paused"; });
    for (const n of [111, 112]) be.add({ machine: "B01", wo: W(n), partNo: `QA-B01-${n}`, part: "未開工單", status: "pending", started: null, reported: 0 });
    return be; };
  for (const blind of [false, true]) {
    const shots = [];
    for (const options of [{ base: BASE, patch: null }, {}]) {
      const s = await start(seed(), { flag, ...options });
      // blind＝把「看不到狀態」強制打開（r22 已拿掉這條路，但 B01/B02 在 r21 一律不算 unknown；畫面不可因此改變）
      if (blind) await s.page.evaluate(() => { window.machtileHmcCloudBlind = () => true; renderWorkOrders(); });
      const cards = [];
      for (const code of ["B01", "B02"]) cards.push(await cardOf(s.page, code).evaluate((e) => e.outerHTML));
      await s.page.evaluate(() => machtileOpenHmcAllOrders("B01")); await s.page.waitForFunction(() => machtileHmcAllOrdersState.open && !machtileHmcAllOrdersState.loading);
      shots.push({ cards, report: await sheet(s.page).evaluate((e) => e.innerHTML) }); await s.close();
    }
    for (const shot of shots) assert.ok(shot.report.includes("data-hmcall") && shot.cards.every((card) => card.length > 200), "B01、B02：兩邊都要有東西");
    assert.equal(shots[1].cards[0], shots[0].cards[0], `B01 卡片逐字不變（blind=${blind}）`);
    assert.equal(shots[1].cards[1], shots[0].cards[1], `B02 卡片逐字不變（blind=${blind}）`);
    assert.equal(shots[1].report, shots[0].report, `B01 報工畫面逐字不變（blind=${blind}）`);
  }
});

t("j 被擋（退回／換道鎖著）時，預選的停工單不可批次送出；送到一半才鎖住的那張也不送（Genspark #3）", async () => {
  const be = fixture(), { page } = await start(be); await openStart(page);
  const qty = sheet(page).locator("[data-hmcall-action-qty]"); await qty.nth(0).fill("18"); await qty.nth(1).fill("27");
  await page.evaluate(() => { window.__realLock = window.machtileReturnClaimBlockMessage; window.machtileReturnClaimBlockMessage = (c) => (c === "B03" ? "測試：退回處理中" : window.__realLock(c)); machtileRenderHmcAllOrders(); });
  assert.equal(await sheet(page).locator("[data-hmcall-action-submit]").isDisabled(), true, "被擋時開工鈕要反灰");
  await page.evaluate(() => machtileHmcSubmitBatchStart()); await page.waitForTimeout(1500);
  assert.equal(be.commands("start").length, 0, "被擋時一張都不可送");
  assert.equal(await page.evaluate(() => machtileHmcAllOrdersState.batch), null, "被擋時不可開始批次");
  assert.equal(await page.evaluate(() => machtileHmcAllOrdersState.submitting), false);
  // 送到一半才鎖：第 1 張成功後才鎖住 → 第 2 張不送、標失敗
  await page.evaluate(() => { window.machtileReturnClaimBlockMessage = (c) => (c === "B03" && [...machtileHmcAllOrdersState.actionResults.values()].some((r) => r.tone === "ok") ? "測試：退回處理中" : window.__realLock(c)); machtileRenderHmcAllOrders(); });
  await sheet(page).locator("[data-hmcall-action-submit]").click(); await batchDone(page);
  assert.deepEqual(be.commands("start").map((x) => x.p_expected_order_no), [W(301)], "鎖住之後不再送");
  assert.deepEqual(await tones(page), { [await keyOf(page, W(301))]: "ok", [await keyOf(page, W(302))]: "bad" });
  assert.match(await sheet(page).innerText(), /測試：退回處理中/);
});

t("k 送出中關視窗、批次還在收尾時按別台：要有提示，不可沒反應（Genspark #4）", async () => {
  const be = fixture(); be.hooks.submit = async (b) => { if (b.p_command_type === "start") await new Promise((r) => setTimeout(r, 5000)); return null; };
  const { page } = await start(be); await openStart(page); await uncheckContinue(page);
  await check(page, "data-hmcall-pick-row", W(303)); await sheet(page).locator("[data-hmcall-action-submit]").click();
  await until(() => be.requests.some((r) => /rpc\/.*station_command/i.test(r)) || be.commands("start").length > 0, "開工送出中", 5000).catch(() => {});
  await until(async () => /已送出，等工廠確認/.test(await sheet(page).innerText()), "第 1 張送出中");
  await sheet(page).locator("[data-hmcall-close]").first().click();
  await page.waitForFunction(() => !machtileHmcAllOrdersState.open && machtileHmcAllOrdersState.submitting, null, { timeout: 3000 });
  const want = await page.evaluate(() => machtileHmcText("sending_wait"));
  await page.locator('[data-hmc-all-open="B04"]').click();
  await page.locator('[data-hmc-action="start"][data-hmc-machine="B04"]').click();
  await page.evaluate(() => machtileOpenHmcOrderAction("B04", "stop"));
  assert.equal((await toasts(page)).filter((x) => x === want).length, 3, `三個入口都要提示：${JSON.stringify(await toasts(page))}`);
  await page.waitForFunction(() => machtileHmcAllOrdersState.batch?.done === true && !machtileHmcAllOrdersState.submitting, null, { timeout: 15000 });
  await page.locator('[data-hmc-all-open="B04"]').click(); await page.waitForFunction(() => machtileHmcAllOrdersState.open && machtileHmcAllOrdersState.machineCode === "B04");
});

t("l 批次中畫面出錯：一定收尾（submitting 不卡住），別台視窗照樣打得開（Genspark #5）", async () => {
  const be = fixture(), { page } = await start(be); await openStart(page); await uncheckContinue(page);
  await check(page, "data-hmcall-pick-row", W(303));
  await page.evaluate(() => { const real = window.machtileRenderHmcAllOrders; let thrown = false; window.machtileRenderHmcAllOrders = (...a) => { if (!thrown && [...machtileHmcAllOrdersState.actionResults.values()].some((r) => r.tone === "ok")) { thrown = true; throw new Error("測試：畫面出錯"); } return real(...a); }; });
  await sheet(page).locator("[data-hmcall-action-submit]").click();
  await page.waitForFunction(() => machtileHmcAllOrdersState.batch?.done === true && !machtileHmcAllOrdersState.submitting, null, { timeout: 20000 });
  assert.equal(be.commands("start").length, 1);
  await sheet(page).locator("[data-hmcall-close]").first().click();
  await page.locator('[data-hmc-all-open="B04"]').click(); await page.waitForFunction(() => machtileHmcAllOrdersState.open && machtileHmcAllOrdersState.machineCode === "B04", null, { timeout: 5000 });
});

let failed = 0;
try {
  for (const c of cases) {
    const at = Date.now();
    try { await c.fn(); console.log(`PASS ${c.name}（${Math.round((Date.now() - at) / 100) / 10}s）`); }
    catch (error) { failed += 1; console.log(`FAIL ${c.name}\n  ${String(error?.message || error).split("\n").slice(0, 4).join("\n  ")}`); }
    finally { while (opened.length) await opened.pop().close().catch(() => {}); }
  }
} finally { await browser.close(); }
assert.deepEqual(problems, []);
console.log(`B_ONLINE ${cases.length - failed} 過／${failed} 失敗${mutationName ? `（變異 ${mutationName}）` : ""}`);
if (failed) process.exit(1);
console.log("B_ONLINE_BROWSER_OK");
