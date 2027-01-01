// B01／B02 全部掛單畫面（hmcAllOrdersMachines）：真 config.js＋有狀態假後端，逐項驗「送了幾次、送給哪一張、送什麼」。
// 跑法：設 MACHTILE_PLAYWRIGHT_MODULE 後 node hmcAllOrders.browser.test.mjs [名稱關鍵字]
//       node hmcAllOrders.browser.test.mjs --mutate   ＝逐一拿掉關鍵防護，確認對應的測試會紅
// 逐字比對的基準＝環境變數 MACHTILE_FLAG_OFF_BASE（預設 a8cc6dd，這個功能之前的版本）。
import assert from "node:assert/strict";
import { cardOf, fill, id, idle, launch, makeBackend, open as rawOpen, openAction, openReportPage, pid, problems, rowOf, sendAll, sheet, squash, toConfirm, until } from "./hmcAllOrdersFixture.mjs";
const BASE = process.env.MACHTILE_FLAG_OFF_BASE || "5b3ef3a8ebe897551bd3c0b71b977a275d4c656d"; // 12/31 換成當時正式版，下次上線後要跟著換
const W = (n) => `DEMO-2612-${String(n).padStart(4, "0")}`;
const MORNING = "2026-12-17T08:10:00+08:00", EVENING = "2026-12-17T16:50:00+08:00";
let mutation = null;
const opened = [];
const open = async (be, opts = {}) => { const s = await rawOpen(be, { ...(mutation ? { patch: mutation } : {}), ...opts }); opened.push(s); return s; };
const tests = [];
const t = (name, fn) => tests.push({ name, fn });
const text = async (loc) => squash(await loc.innerText());
const finalsOf = (be) => be.finals().map((c) => [c.p_machine_code, c.p_expected_order_no, c.p_expected_index_sn, c.p_good_qty, c.p_fail_qty]);
const submitBtn = (page) => page.locator("#hmcAllOrdersSheet [data-hmcall-submit]");
const status = (page, wo) => rowOf(page, wo).locator("[data-hmcall-status]").innerText();
const refresh = (page) => page.evaluate(async () => { await machtileHmcReloadOrders(); });
const hardReload = async (page) => {
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => document.querySelectorAll("#workOrderGrid article.machine-tile-card").length > 0, null, { timeout: 60000 });
  await page.waitForTimeout(1200);
};
const reopen = async (page) => { await page.locator("#hmcAllOrdersSheet [data-hmcall-close]").first().click(); await page.waitForTimeout(700); await openReportPage(page); };
const cmdSheet = (page) => page.locator("#machtileStationCmdSheet");
const confirmCmd = (page) => cmdSheet(page).locator("[data-station-cmd-confirm]");
const DAILY = "[data-station-cmd-daily-qty]";
const allRunning = (be) => { be.hmc().forEach((o) => { o.status = "running"; o.started ||= be.now(); }); };
const pick = (page, wo) => page.locator(`[data-hmcall-pick-row="${wo}"] [data-hmcall-pick]`);
const poolRow = (page, wo) => page.locator(`[data-hmcall-pool-row="${wo}"] [data-hmcall-pool]`);
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

async function recoveredFinishScenario(kind, reportType = "finish") {
  const at = kind === "隔天" ? "2026-12-18T08:10:00+08:00" : MORNING;
  const be = makeBackend({ at });
  const { page } = await open(be, { cfg: { enableFinishClose: true, finishCloseMachines: ["B01"] } });
  const target = be.of(W(101));
  const current = await page.evaluate(() => machtileAuthState.appUserId);
  const savedOrder = await page.evaluate(() => ({ ...machtileHmcAllOrderCandidates("B01").find((order) => order.id === "DEMO-2612-0101") }));
  const commandUuid = "91111111-2222-4333-8444-555555555551";
  const args = { p_preview: false, p_command_uuid: commandUuid, p_machine_code: "B01", p_expected_order_no: target.wo,
    p_expected_index_sn: target.sn, p_expected_part_no: target.partNo, p_manufacture_ii_id: target.mii,
    p_expected_simulation_id: target.sim, p_good_qty: 4, p_fail_qty: 0 };
  be.log.push({ rpc: "machtile_submit_station_report", ...args });
  be.cmds.set(commandUuid, { command_uuid: commandUuid, command_type: "report", machine_code: "B01", status: "applied",
    expected_order_no: target.wo, expected_index_sn: target.sn, expected_part_no: target.partNo, applied_at: be.now() });
  target.reported = 100;
  const savedWorkDate = kind === "隔天" ? "2026-12-17" : "2026-12-17";
  const sender = kind === "送出人空白" ? "" : kind === "換人" ? id(999) : current;
  await page.evaluate(({ processId, order, args: savedArgs, senderAppUserId, workDate, reportType }) => {
    const key = `machtile.hmcReportPending.v1:${MACHTILE_CONFIG.tenantId}:B01`;
    localStorage.setItem(key, JSON.stringify({ version: 1, records: [{ machineCode: "B01", processId, rowKey: `${processId}:${order.id}:${order.stationStep}`,
      order, args: savedArgs, hmcRecord: null, singleReport: reportType === "finish" ? { reportType: "finish", reportPayload: {}, operators: [] } : null, close: null,
      operatorId: "", senderAppUserId, tenantId: MACHTILE_CONFIG.tenantId, savedAt: new Date().toISOString(), workDate, done: 96, fail: 0 }] }));
  }, { processId: pid(target), order: savedOrder, args, senderAppUserId: sender, workDate: savedWorkDate, reportType });
  if (kind === "機台已換單") target.machine = "B02";
  await hardReload(page); await openReportPage(page); await idle(page);
  if (kind === "同人同日同單") await until(() => be.appRecords.length === 1 && be.commands("close").length === 1, "同人同日同單完成補紀錄與關站");
  else await page.waitForTimeout(500);
  const row = rowOf(page, W(101));
  const invalid = kind !== "同人同日同單";
  assert.equal(be.commands("close").length, invalid ? 0 : 1, `${kind} 關站指令`);
  assert.equal(be.appRecords.length, invalid ? 0 : 1, `${kind} 補 App 紀錄`);
  assert.equal(be.finals().length, 1, `${kind} 正式報工只一次`);
  assert.equal(await page.evaluate(() => localStorage.getItem(`machtile.hmcReportPending.v1:${MACHTILE_CONFIG.tenantId}:B01`)), null, `${kind} 報工鎖已清`);
  assert.match(await status(page, W(101)), /上次報工已經進去（＋4 件）/);
  if (invalid && reportType === "finish") assert.match(await text(row), /報工已進去，但這張還沒關站，請找主管或重新按完工/);
  if (reportType !== "finish") { assert.doesNotMatch(await text(row), /關站|按完工/, "一般報工不可叫人去按完工"); return; }
  if (invalid) {
    await sheet(page).locator("[data-hmcall-close]").first().click();
    const finishMachine = kind === "機台已換單" ? "B02" : "B01";
    await openAction(page, "finish", finishMachine); await pick(page, W(101)).click(); await page.waitForTimeout(300);
  }
  assert.equal(be.finals().length, 1, `${kind} 再按完工不重報相同數量`);
}

// ---------------- 報工一頁 ----------------
t("a 8 張單填 3 張＝只送 3 筆，單號／道次／數量／工序／編號都對", async () => {
  const be = makeBackend({ at: EVENING }); allRunning(be); const { page } = await open(be);
  await openReportPage(page);
  assert.equal(await sheet(page).locator("[data-hmcall-row]").count(), 8);
  await fill(page, W(101), 108); await fill(page, W(103), 121); await fill(page, W(108), 33);
  assert.equal(await status(page, W(101)), "這次 +12"); assert.equal(await text(submitBtn(page)), "全部送出（3 張）");
  await toConfirm(page);
  assert.equal(be.log.length, 0, "確認頁之前不送任何東西");
  assert.equal(await sheet(page).locator("[data-hmcall-confirm-row]").count(), 3);
  assert.deepEqual(await sheet(page).locator(".hmcall-plus b").allInnerTexts(), ["+12", "+1", "+13"]);
  await submitBtn(page).click(); await page.waitForTimeout(100); await idle(page);
  assert.deepEqual(finalsOf(be), [["B01", W(101), 2, 12, 0], ["B01", W(103), 2, 1, 0], ["B01", W(108), 2, 13, 0]]);
  assert.equal(be.previews().length, 3);
  const finals = be.finals(); assert.equal(new Set(finals.map((c) => c.p_command_uuid)).size, 3); finals.forEach((c) => assert.match(c.p_command_uuid, uuid));
  assert.deepEqual(finals.map((c) => c.p_manufacture_ii_id), [101, 103, 108].map((n) => be.of(W(n)).mii), "報到自己那一道");
  assert.deepEqual(finals.map((c) => [c.p_expected_reported_good, c.p_expected_reported_fail].map((v) => v ?? null)), [[96, 0], [120, 0], [20, 0]], "送出時帶自己那張的已報數當基準");
  await until(() => be.appRecords.filter((r) => r.report_type === "noon").length === 3, "App 報工紀錄三筆");
  assert.deepEqual(be.appRecords.map((r) => [r.process_id, Number(r.completed_qty), Number(r.defect_qty)]), [[pid(be.of(W(101))), 12, 0], [pid(be.of(W(103))), 1, 0], [pid(be.of(W(108))), 13, 0]]);
  be.appRecords.forEach((r) => assert.ok(JSON.stringify(r).includes(id(901)), "報工人員有帶"));
  assert.equal(await status(page, W(101)), "✓ 已送出 +12"); assert.equal(be.of(W(101)).reported, 108);
});
t("b 空白與 +0 不預覽、不送", async () => {
  const be = makeBackend({ at: EVENING }); const { page } = await open(be); await openReportPage(page);
  await fill(page, W(101), 96); assert.equal(await status(page, W(101)), "沒有增加"); assert.ok(await submitBtn(page).isDisabled());
  await fill(page, W(102), 43); await sendAll(page);
  assert.deepEqual(finalsOf(be), [["B01", W(102), 1, 1, 0]]); assert.equal(be.previews().length, 1);
});
t("c 少於已報只擋那一列", async () => {
  const be = makeBackend({ at: EVENING }); const { page } = await open(be); await openReportPage(page);
  await fill(page, W(101), 90); await fill(page, W(102), 50);
  assert.match(await status(page, W(101)), /比已報的 96 還少/); assert.match(await rowOf(page, W(101)).getAttribute("class"), /is-error/);
  assert.equal(await text(submitBtn(page)), "全部送出（1 張）"); await toConfirm(page); assert.match(await text(sheet(page).locator("[data-hmcall-skipped]")), /BG-03本體/);
  await submitBtn(page).click(); await page.waitForTimeout(100); await idle(page);
  assert.deepEqual(finalsOf(be), [["B01", W(102), 1, 8, 0]]);
});
t("d1 第 2 張送出斷線（沒進去）：其他照送；再查一次＝同編號同內容重送，成功的不再送", async () => {
  const be = makeBackend({ at: EVENING }); const { page } = await open(be); await openReportPage(page);
  let cut = true; be.hooks.submit = (b, preview) => (!preview && cut && b.p_expected_order_no === W(102) ? { abort: true } : null);
  await fill(page, W(101), 97); await fill(page, W(102), 45); await fill(page, W(103), 122); await sendAll(page);
  assert.deepEqual([101, 102, 103].map((n) => be.of(W(n)).reported), [97, 42, 122]);
  assert.match(await rowOf(page, W(102)).getAttribute("class"), /is-uncertain/); assert.ok(await rowOf(page, W(102)).locator("[data-hmcall-total]").isDisabled(), "結果不明：數字鎖住");
  assert.match(await text(sheet(page).locator("[data-hmcall-notice]")), /成功 2 張，還有 1 張/);
  const first = be.finals().filter((c) => c.p_expected_order_no === W(102)); cut = false;
  await sheet(page).locator("[data-hmcall-close]").first().click(); await openAction(page, "finish"); await pick(page, W(102)).click(); await page.waitForTimeout(300); assert.equal(await page.locator("#finishSheet.is-open").count(), 0, "結果不明的單不能從完工再報一次");
  await reopen(page); assert.match(await rowOf(page, W(102)).getAttribute("class"), /is-uncertain/, "關掉重開還是結果不明，不會變成可以重報");
  await rowOf(page, W(102)).locator("[data-hmcall-resolve]").click(); await page.waitForTimeout(100); await idle(page);
  const mine = be.finals().filter((c) => c.p_expected_order_no === W(102));
  assert.ok(mine.length > first.length); assert.equal(new Set(mine.map((c) => c.p_command_uuid)).size, 1, "同一個編號"); assert.equal(new Set(mine.map((c) => JSON.stringify(c))).size, 1, "同一份內容");
  assert.deepEqual([101, 102, 103].map((n) => be.of(W(n)).reported), [97, 45, 122]);
  assert.equal(be.finals().filter((c) => c.p_expected_order_no !== W(102)).length, 2, "已成功的沒有再送");
  assert.match(await status(page, W(102)), /已送出 \+3/);
});
t("d2 第 2 張其實有進去（只是沒回覆）：再查一次＝查到就算，不重送", async () => {
  const be = makeBackend({ at: EVENING }); const { page } = await open(be); await openReportPage(page);
  be.hooks.submit = (b, preview) => { if (preview || b.p_expected_order_no !== W(102)) return null; be.blockRead = true; return { abort: true, apply: true }; };
  be.hooks.any = (p, _body, q) => (p === "/station_commands" && q.includes("command_uuid=eq.") && be.blockRead ? { abort: true } : null);
  await fill(page, W(101), 97); await fill(page, W(102), 45); await sendAll(page);
  assert.match(await rowOf(page, W(102)).getAttribute("class"), /is-uncertain/); be.blockRead = false; const at = be.finals().length;
  await rowOf(page, W(102)).locator("[data-hmcall-resolve]").click(); await page.waitForTimeout(100); await idle(page);
  assert.equal(be.finals().length, at, "沒有再送"); assert.equal(be.of(W(102)).reported, 45); assert.match(await status(page, W(102)), /上次報工已經進去（＋3 件）/);
  await until(() => be.appRecords.filter((r) => r.process_id === pid(be.of(W(102)))).length === 1, "App 紀錄補上一筆");
});
t("d4 正式已套用但斷線→page.reload→舊已報數：自動按原編號確認，實際只寫一次", async () => {
  const be = makeBackend({ at: EVENING }); const { page } = await open(be); await openReportPage(page);
  be.hooks.submit = (b, preview) => { if (!preview && b.p_expected_order_no === W(101)) { be.blockRead = true; return { abort: true, apply: true }; } return null; };
  be.hooks.any = (p) => (p === "/station_commands" && be.blockRead ? { abort: true } : null);
  await fill(page, W(101), 100); await sendAll(page); const first = be.finals()[0]; assert.ok(first);
  be.of(W(101)).reported = 96; be.blockRead = false; be.requests.length = 0; await hardReload(page); await openReportPage(page); await idle(page);
  await page.waitForTimeout(1200); assert.equal(be.finals().length, 1); assert.equal(be.cmds.size >= 2, true);
  assert.match(await status(page, W(101)), /上次報工已經進去（＋4 件）/); assert.equal(be.of(W(101)).reported, 96, "進度回應仍是舊值也以指令終態算完成"); assert.ok(be.requests.some((r) => r.includes(first.p_command_uuid)), "重新打開自動用原編號查一次");
});
t("r1 換人：reload 查到 applied 只解鎖，不補紀錄、不關站", async () => recoveredFinishScenario("換人"));
t("r2 隔天：reload 查到 applied 只解鎖，不補紀錄、不關站", async () => recoveredFinishScenario("隔天"));
t("r3 機台已換單：reload 查到 applied 只解鎖，不補紀錄、不關站", async () => recoveredFinishScenario("機台已換單"));
t("r4 送出人空白：reload 查到 applied 只解鎖，不補紀錄、不關站", async () => recoveredFinishScenario("送出人空白"));
t("r5 同人同日同單：reload 查到 applied 仍補紀錄並自動關站", async () => recoveredFinishScenario("同人同日同單"));
t("r6 一般報工換人：只解鎖，不可提示去按完工", async () => recoveredFinishScenario("換人", "noon"));
t("d5 正式未套用→page.reload→查明後同編號重送", async () => {
  const be = makeBackend({ at: EVENING }); const { page } = await open(be); await openReportPage(page); let cut = true;
  be.hooks.submit = (b, preview) => (!preview && cut && b.p_expected_order_no === W(101) ? { abort: true } : null);
  await fill(page, W(101), 100); await sendAll(page); const original = be.finals()[0].p_command_uuid;
  await hardReload(page); await openReportPage(page); assert.match(await rowOf(page, W(101)).getAttribute("class"), /is-uncertain/);
  cut = false; await rowOf(page, W(101)).locator("[data-hmcall-resolve]").click(); await idle(page);
  assert.equal(new Set(be.finals().map((x) => x.p_command_uuid)).size, 1); assert.equal(be.finals().at(-1).p_command_uuid, original); assert.equal(be.of(W(101)).reported, 100);
});
t("d6 查不到結果：page.reload 三次仍鎖；換人不可重送", async () => {
  const be = makeBackend({ at: EVENING }); const { page } = await open(be); await openReportPage(page);
  be.hooks.submit = (b, preview) => (!preview && b.p_expected_order_no === W(101) ? { abort: true } : null);
  be.hooks.any = (p, _body, q) => (p === "/station_commands" && q.includes("command_uuid=eq.") ? { abort: true } : null);
  await fill(page, W(101), 100); await sendAll(page);
  for (let i = 0; i < 3; i += 1) { await hardReload(page); await openReportPage(page); assert.match(await rowOf(page, W(101)).getAttribute("class"), /is-uncertain/); }
  be.hooks.any = null; await page.evaluate(() => { machtileAuthState.appUserId = "00000000-0000-4000-8000-000000009999"; }); const before = be.finals().length;
  await rowOf(page, W(101)).locator("[data-hmcall-resolve]").click(); await idle(page); assert.equal(be.finals().length, before); assert.match(await status(page, W(101)), /另一位/);
});
t("d7 localStorage 寫入失敗＝0 筆正式送出；保存資料損壞＝鎖住", async () => {
  const be = makeBackend({ at: EVENING }); const { page } = await open(be); await openReportPage(page);
  await page.evaluate(() => { const real = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (k.startsWith("machtile.hmcReportPending")) throw new Error("quota"); return real.call(this, k, v); }; });
  await fill(page, W(101), 100); await sendAll(page); assert.equal(be.finals().length, 0); assert.match(await text(rowOf(page, W(101))), /無法先把這筆報工安全存到平板/);
  await hardReload(page); await page.evaluate(() => { const tenant = MACHTILE_CONFIG.tenantId; localStorage.setItem(`machtile.hmcReportPending.v1:${tenant}:B01`, "{broken"); });
  await hardReload(page); await openReportPage(page); assert.ok(await sheet(page).locator("[data-hmcall-pending-corrupt]").isVisible()); assert.ok(await submitBtn(page).isDisabled());
});
t("d8 兩張結果不明 reload 依序查：第一張晚回、各列不串單，查詢中不能送別張", async () => {
  const be = makeBackend({ at: EVENING }); const { page } = await open(be); await openReportPage(page); const lost = new Map();
  be.hooks.submit = (b, preview) => { if (preview || ![W(101), W(102)].includes(b.p_expected_order_no)) return null; lost.set(b.p_expected_order_no, b.p_command_uuid); return { abort: true, apply: b.p_expected_order_no === W(101) }; };
  be.hooks.any = (p, _body, q) => (p === "/station_commands" && q.includes("command_uuid=eq.") ? { abort: true } : null);
  await fill(page, W(101), 100); await fill(page, W(102), 45); await sendAll(page); assert.equal(lost.size, 2);
  let active = 0, peak = 0, first = true; be.hooks.submit = null;
  be.hooks.any = async (p, _body, q) => {
    if (p !== "/station_commands" || !q.includes("command_uuid=eq.")) return null;
    active += 1; peak = Math.max(peak, active); if (first) { first = false; await new Promise((r) => setTimeout(r, 500)); }
    const command = [...lost.values()].find((u) => q.includes(u)); const result = command === lost.get(W(101)) ? [be.cmds.get(command)] : [];
    active -= 1; return { body: result };
  };
  await hardReload(page); await page.evaluate(() => { window.__hmcOpening = machtileOpenHmcAllOrders("B01"); });
  await page.waitForFunction(() => machtileHmcAllOrdersState.resolving); assert.equal(await text(submitBtn(page)), "正在確認上次的報工"); assert.ok(await submitBtn(page).isDisabled());
  await page.evaluate(() => document.querySelector("[data-hmcall-submit]")?.click()); assert.equal(be.finals().length, 2, "自動查詢中沒有送出別張"); await page.evaluate(() => window.__hmcOpening); await idle(page);
  assert.equal(peak, 1, "同時只有一個查詢"); assert.match(await status(page, W(101)), /上次報工已經進去（＋4 件）/); assert.match(await status(page, W(102)), /還不知道/);
  assert.equal(await rowOf(page, W(101)).locator("[data-hmcall-total]").inputValue(), ""); assert.equal(await rowOf(page, W(102)).locator("[data-hmcall-total]").inputValue(), "");
  await fill(page, W(103), 122); await sendAll(page); assert.equal(be.finals().filter((x) => x.p_expected_order_no === W(103)).length, 1, "查完才可送其他列");
});
t("d9 送出人空白 0 筆；還原送出人空白只能查；查詢逾時會解鎖", async () => {
  const be = makeBackend({ at: EVENING }); const { page } = await open(be, { cfg: { hmcPendingResolveTimeoutMs: 100 } }); await openReportPage(page);
  await page.evaluate(() => { machtileAuthState.appUserId = ""; }); await fill(page, W(101), 100); await sendAll(page); assert.equal(be.finals().length, 0); assert.match(await text(rowOf(page, W(101))), /拿不到目前登入者身分/);
  await page.evaluate(([process, order]) => { const key = `machtile.hmcReportPending.v1:${MACHTILE_CONFIG.tenantId}:B01`; localStorage.setItem(key, JSON.stringify({ version: 1, records: [{ machineCode: "B01", processId: process, rowKey: `${process}:${order.id}:2`, order, args: { p_preview: false, p_command_uuid: "11111111-2222-4333-8444-555555555557", p_machine_code: "B01", p_expected_order_no: order.id }, senderAppUserId: "", done: 96, fail: 0 }] })); }, [pid(be.of(W(101))), { id: W(101), processId: pid(be.of(W(101))), stationStep: 2, machine: "B01" }]);
  be.hooks.any = async (p, _body, q) => { if (p === "/station_commands" && q.includes("11111111-2222-4333-8444-555555555557")) return new Promise(() => {}); return null; };
  await hardReload(page); await openReportPage(page); await idle(page); assert.equal(be.finals().length, 0); assert.match(await status(page, W(101)), /網路不通/); assert.equal(await page.evaluate(() => machtileHmcAllOrdersState.entering || machtileHmcAllOrdersState.submitting), false);
  await page.evaluate(() => { machtileAuthState.appUserId = ""; }); await rowOf(page, W(101)).locator("[data-hmcall-resolve]").click(); await idle(page); assert.equal(be.finals().length, 0, "空白送出人與目前登入者都不可重送");
  await fill(page, W(102), 45); assert.ok(await submitBtn(page).isEnabled(), "逾時後可操作其他列");
});
t("d3 第 2 張被工廠明確擋下：只有那列紅字；改數字重送只送那一張", async () => {
  const be = makeBackend({ at: EVENING }); const { page } = await open(be); await openReportPage(page);
  let bad = true; be.hooks.submit = (b, preview) => (preview && bad && b.p_expected_order_no === W(102) ? { row: { status: "previewed", preview_result: be.guard("QTY_EXCEEDS_AVAILABLE", true, "只夠再報 2 件", { available: 2, tol: 0, requested: 3 }) } } : null);
  await fill(page, W(101), 97); await fill(page, W(102), 45); await fill(page, W(103), 122); await sendAll(page);
  assert.deepEqual(finalsOf(be).map((c) => c[1]), [W(101), W(103)]); assert.ok(await rowOf(page, W(102)).locator("[data-hmcall-row-error]").isVisible()); bad = false;
  await fill(page, W(102), 44); await sendAll(page);
  assert.deepEqual(finalsOf(be).map((c) => [c[1], c[3]]), [[W(101), 1], [W(103), 2], [W(102), 2]]);
});
t("e 開著時重新整理＋生管改排序＋一張離開：數字留在原單，離開的擋下", async () => {
  const be = makeBackend({ at: EVENING }); const { page } = await open(be); await openReportPage(page);
  const keys = () => sheet(page).locator("[data-hmcall-row]").evaluateAll((els) => els.map((e) => e.dataset.hmcallOrder)); const before = await keys();
  await fill(page, W(101), 100); await fill(page, W(102), 50); await fill(page, W(103), 130);
  be.orders.reverse(); be.of(W(103)).queue = 1; be.of(W(101)).queue = 9; be.of(W(102)).machine = "B02";
  be.add({ wo: W(150), partNo: "BG-06-01", part: "BG-06本體", planned: 50, reported: 5, lastReport: be.now() });
  await refresh(page); await page.evaluate(() => { machtileHmcSyncRows("B01"); machtileRenderHmcAllOrders(); });
  assert.deepEqual(await keys(), [...before, W(150)], "順序不動，新單接最後");
  assert.deepEqual(await Promise.all([101, 102, 103].map((n) => rowOf(page, W(n)).locator("[data-hmcall-total]").inputValue())), ["100", "50", "130"]);
  assert.match(await status(page, W(102)), /已經不在這台機台/); await sendAll(page);
  assert.deepEqual(finalsOf(be), [["B01", W(101), 2, 4, 0], ["B01", W(103), 2, 10, 0]]); assert.equal(be.of(W(102)).reported, 42);
});
t("e2 確認頁開著才被移走：那一張 0 筆，其他照送", async () => {
  const be = makeBackend({ at: EVENING }); const { page } = await open(be); await openReportPage(page);
  await fill(page, W(101), 100); await fill(page, W(102), 50); await toConfirm(page); be.of(W(101)).machine = "B02";
  await submitBtn(page).click(); await page.waitForTimeout(100); await idle(page);
  assert.deepEqual(finalsOf(be), [["B01", W(102), 1, 8, 0]]); assert.equal(be.previews().length, 1); assert.match(await status(page, W(101)), /已經不在這台機台/);
});
t("e3 確認後別台平板先報了：擋下、不重複計數，改用新基準再送", async () => {
  const be = makeBackend({ at: EVENING }); const { page } = await open(be); await openReportPage(page);
  await fill(page, W(101), 108); await toConfirm(page); be.of(W(101)).reported = 108;
  await submitBtn(page).click(); await page.waitForTimeout(100); await idle(page);
  assert.equal(be.finals().length, 0); assert.match(await text(rowOf(page, W(101))), /剛剛有人報過這張（已報 96 → 108）/); assert.equal(await status(page, W(101)), "沒有增加");
  await fill(page, W(101), 110); await sendAll(page); assert.deepEqual(finalsOf(be), [["B01", W(101), 2, 2, 0]]); assert.equal(be.of(W(101)).reported, 110);
});
t("f 讀不到已報數只擋那一列，不當 0、不拿別張的", async () => {
  const be = makeBackend({ at: EVENING }); be.blind = [W(101)]; const { page } = await open(be); await openReportPage(page);
  await fill(page, W(101), 108); await fill(page, W(102), 50);
  assert.match(await rowOf(page, W(101)).getAttribute("class"), /is-error/); assert.match(await text(rowOf(page, W(101))), /已報 —/);
  await sendAll(page); assert.deepEqual(finalsOf(be), [["B01", W(102), 1, 8, 0]]);
});
t("g 連按送出、連按確認都只送一次", async () => {
  const be = makeBackend({ at: EVENING }); const { page } = await open(be); await openReportPage(page); await fill(page, W(101), 100); await fill(page, W(102), 50);
  await page.evaluate(() => { const b = document.querySelector("[data-hmcall-submit]"); b.click(); b.click(); b.click(); }); await page.waitForFunction(() => machtileHmcAllOrdersState.confirm && !machtileHmcAllOrdersState.entering);
  assert.equal(be.log.length, 0);
  await page.evaluate(() => { for (let i = 0; i < 4; i += 1) document.querySelector("[data-hmcall-submit]").click(); void machtileSubmitHmcAllOrders(); }); await page.waitForTimeout(100); await idle(page);
  assert.equal(be.finals().length, 2); assert.equal(be.previews().length, 2); await page.evaluate(() => machtileSubmitHmcAllOrders()); await idle(page); assert.equal(be.finals().length, 2, "送完再按也不會再送");
});
t("h 同一張單兩道同時在這台：各算各的", async () => {
  const be = makeBackend({ at: EVENING }); const one = be.of(W(101)); be.add({ wo: W(101), woN: one.n, partNo: one.partNo, part: one.part, sn: 3, planned: 200, reported: 40, lastReport: be.now() });
  const { page } = await open(be); await openReportPage(page); const rows = rowOf(page, W(101)); assert.equal(await rows.count(), 2);
  for (const [step, value] of [[2, 100], [3, 45]]) await rows.filter({ hasText: `第 ${step} 道` }).locator("[data-hmcall-total]").fill(String(value));
  await sendAll(page); assert.deepEqual(finalsOf(be).sort((a, b) => a[2] - b[2]), [["B01", W(101), 2, 4, 0], ["B01", W(101), 3, 5, 0]]);
  assert.deepEqual(be.appRecords.map((r) => r.process_id).sort(), [pid(one), pid(be.of(W(101), 3))].sort());
});
t("t 不良：要選原因；良品＝增加量扣不良；收起不良就不帶", async () => {
  const be = makeBackend({ at: EVENING }); const { page } = await open(be, { cfg: { reportDefectKindsEnabled: false } }); await openReportPage(page); const row = rowOf(page, W(101));
  await row.locator("[data-hmcall-bad-toggle]").click(); await row.locator("[data-hmcall-total]").fill("108"); await row.locator("[data-hmcall-bad]").fill("2");
  assert.match(await status(page, W(101)), /請選不良原因/); assert.ok(await submitBtn(page).isDisabled()); await row.locator("[data-hmcall-reason]").selectOption("尺寸不良");
  await rowOf(page, W(102)).locator("[data-hmcall-bad-toggle]").click(); await rowOf(page, W(102)).locator("[data-hmcall-bad]").fill("3"); await rowOf(page, W(102)).locator("[data-hmcall-bad-toggle]").click(); await fill(page, W(102), 45);
  await sendAll(page); assert.deepEqual(finalsOf(be), [["B01", W(101), 2, 10, 2], ["B01", W(102), 1, 3, 0]]); assert.deepEqual(be.finals().map((c) => c.p_fail_reason_code ?? null), ["尺寸不良", null]);
});
t("t2 超過工單量：工廠要再確認時只有那列出確認鍵，按了才送且帶確認碼", async () => {
  const be = makeBackend({ at: EVENING }); const { page } = await open(be); await openReportPage(page);
  let loseAck = true, blockRead = false; be.hooks.submit = (b, preview) => {
    if (preview && b.p_expected_order_no === W(104) && !(b.p_acks || []).includes("EXCEEDS_ORDER_QTY")) return { row: { status: "previewed", preview_result: be.guard("EXCEEDS_ORDER_QTY", false, "超過工單量") } };
    if (!preview && loseAck && (b.p_acks || []).includes("EXCEEDS_ORDER_QTY")) { blockRead = true; return { abort: true, apply: true }; } return null;
  }; be.hooks.any = (p) => (p === "/station_commands" && blockRead ? { abort: true } : null);
  await fill(page, W(104), 160); await fill(page, W(101), 97); await sendAll(page);
  assert.deepEqual(finalsOf(be).map((c) => c[1]), [W(101)]); assert.equal(await sheet(page).locator("[data-hmcall-ack]").count(), 1);
  await rowOf(page, W(104)).locator("[data-hmcall-ack]").click(); await page.waitForTimeout(100); await idle(page);
  assert.equal(be.of(W(104)).reported, 160); loseAck = false; blockRead = false; await hardReload(page); await openReportPage(page); await idle(page);
  assert.deepEqual(finalsOf(be), [["B01", W(101), 2, 1, 0], ["B01", W(104), 1, 2, 0]]); assert.ok((be.finals()[1].p_acks || []).includes("EXCEEDS_ORDER_QTY")); assert.match(await status(page, W(104)), /上次報工已經進去（＋2 件）/); assert.equal(be.finals().filter((x) => x.p_expected_order_no === W(104)).length, 1);
});
t("t2b 超過前一道再確認後已套用但斷線：reload 只寫一次", async () => {
  const be = makeBackend({ at: EVENING }); const { page } = await open(be, { cfg: { enableOverPreviousReasonPrompt: true } }); await openReportPage(page); let blockRead = false;
  be.hooks.submit = (b, preview) => {
    if (preview && b.p_expected_order_no === W(101) && !(b.p_acks || []).includes("QTY_OVER_PREVIOUS_WITH_REASON")) return { row: { status: "previewed", preview_result: be.guard("QTY_OVER_PREVIOUS_WITH_REASON", false, "超過前一道", { over_previous_qty: 4 }) } };
    if (!preview && (b.p_acks || []).includes("QTY_OVER_PREVIOUS_WITH_REASON")) { blockRead = true; return { abort: true, apply: true }; } return null;
  }; be.hooks.any = (p) => (p === "/station_commands" && blockRead ? { abort: true } : null);
  await fill(page, W(101), 100); await sendAll(page); await rowOf(page, W(101)).locator("[data-hmcall-ack]").click();
  const reason = page.locator("[data-over-previous-dialog]"); await reason.waitFor(); await reason.locator('input[value="F01 漏報／晚報"]').check(); await reason.locator('button[type="submit"]').click(); await idle(page);
  assert.equal(be.of(W(101)).reported, 100); blockRead = false; await hardReload(page); await openReportPage(page); await idle(page);
  assert.equal(be.finals().filter((x) => x.p_expected_order_no === W(101)).length, 1); assert.match(await status(page, W(101)), /上次報工已經進去（＋4 件）/);
});
t("t3 數字大得離譜先問一次，按取消＝那列不送", async () => {
  const be = makeBackend({ at: EVENING }); const s = await open(be); const { page } = s; await openReportPage(page); page.answer = false;
  await fill(page, W(101), 9700); await fill(page, W(102), 45); await toConfirm(page); assert.equal(s.dialogs.length, 1); assert.match(s.dialogs[0], /BG-03本體（DEMO-2612-0101）/);
  await submitBtn(page).click(); await page.waitForTimeout(100); await idle(page); assert.deepEqual(finalsOf(be), [["B01", W(102), 1, 3, 0]]); assert.match(await text(rowOf(page, W(101))), /數字請再確認一次/);
});
t("t4 昨天開工今天沒按開工也能報；停工中、沒開工的不列，頁尾寫清楚", async () => {
  const be = makeBackend({ at: EVENING }); const { page } = await open(be); await openReportPage(page);
  assert.equal(be.today.length, 0); assert.equal(await rowOf(page, W(106)).count(), 0); assert.equal(await rowOf(page, W(107)).count(), 0);
  assert.equal(await text(sheet(page).locator("[data-hmcall-unstarted]")), "還有 1 張已掛上但還沒開工，請按「開新單」"); await fill(page, W(108), 21); await sendAll(page); assert.equal(be.finals().length, 1);
});
t("t5 同一張單一天報兩次：早上 +5、下午 +8，不擋也不重複算", async () => {
  const be = makeBackend({ at: MORNING }); const { page } = await open(be); await openReportPage(page); await fill(page, W(101), 101); await sendAll(page); assert.equal(await status(page, W(101)), "✓ 已送出 +5");
  await page.evaluate((ms) => { window.__shift = ms; }, be.shift.ms += 9 * 3600000); await reopen(page);
  assert.equal(await rowOf(page, W(101)).locator("[data-hmcall-total]").inputValue(), ""); assert.match(await text(rowOf(page, W(101))), /已報 101/); await fill(page, W(101), 109); await sendAll(page);
  assert.deepEqual(finalsOf(be).map((c) => c[3]), [5, 8]); assert.equal(be.of(W(101)).reported, 109); assert.equal(new Set(be.finals().map((c) => c.p_command_uuid)).size, 2);
});
t("t6 委外還沒收貨：沿用既有收貨確認框，確認後只送那一張", async () => {
  const be = makeBackend({ at: EVENING }); const { page } = await open(be); await openReportPage(page);
  const code = "PREV_OUTSOURCE_RECEIPT_REQUIRED";
  be.hooks.submit = (b, preview) => (preview && b.p_expected_order_no === W(101) && b.p_previous_outsource_receipt_qty == null ? { row: { status: "previewed", preview_result: { ...be.guard(code, true, "請確認原料委外已收貨。", { available: 0 }), available: 0,
    previous_outsource_step_name: "素材外包", previous_outsource_doc4_numbers: ["D4-DEMO"], outsource_unconfirmed_qty: 12, expected_doc4_fingerprint: "9".repeat(64), receipt_mode: "material_confirm", receipt_required_qty: 12, receipt_steps: [{ index_sn: 1, process_name: "素材外包", vendor_name: "展示廠商", unconfirmed_qty: 12 }] } } } : null);
  await fill(page, W(101), 108); await fill(page, W(102), 45); await toConfirm(page); await submitBtn(page).click();
  const dialog = page.locator("#machtileOutsourceReceiptDialog .outsource-receipt-dialog");
  await dialog.waitFor({ timeout: 10000 }); assert.match(await text(dialog), /BG-03本體（DEMO-2612-0101）/, "看得出是哪一張");
  {
    assert.ok(await dialog.evaluate((el) => { const r = el.getBoundingClientRect(); const top = document.elementFromPoint(r.left + r.width / 2, r.top + 20); return el.contains(top) || el.parentElement.contains(top); }), "收貨框在最上層，按得到");
    await page.locator("[data-outsource-receipt-confirm]").first().click();
  }
  await idle(page); const receipts = be.log.filter((c) => c.p_previous_outsource_receipt_qty != null);
  assert.ok(receipts.length >= 1 && receipts.every((c) => c.p_expected_order_no === W(101)), "收貨只帶在那一張"); assert.deepEqual(finalsOf(be), [["B01", W(101), 2, 12, 0], ["B01", W(102), 1, 3, 0]]);
});

// ---------------- 停工／完工／開新單 ----------------
t("k 完工選第 3 張：只報、只關那一張；回報工頁其他列的數字還在", async () => {
  const be = makeBackend({ at: EVENING }); const { page } = await open(be); await openReportPage(page); await fill(page, W(101), 108); await fill(page, W(102), 50);
  await sheet(page).locator("[data-hmcall-close]").first().click(); await openAction(page, "finish"); await pick(page, W(103)).click(); await page.locator("#finishSheet.is-open").waitFor();
  assert.match(await text(page.locator("#finishSheet")), /DEMO-2612-0103/); await page.waitForTimeout(800); await page.locator("#completedQty").fill("300"); await page.waitForTimeout(800);
  await page.locator("#reportForm .submit-report").first().click(); await hold(page, () => be.commands("close").length > 0);
  assert.deepEqual(finalsOf(be), [["B01", W(103), 2, 180, 0]]); assert.deepEqual(be.commands().map((c) => [c.p_command_type, c.p_machine_code, c.p_expected_order_no, c.p_expected_index_sn]), [["close", "B01", W(103), 2]]);
  assert.deepEqual(be.hmc().filter((o) => o.off).map((o) => o.wo), []); assert.equal(be.of(W(103)).off, true); assert.equal(be.of(W(101)).off, false);
  await page.waitForTimeout(1500); await page.evaluate(() => { closeReport(); document.querySelectorAll("#machtileStandardFinish,.standard-finish-overlay").forEach((e) => e.remove()); }); await refresh(page);
  await page.evaluate(() => machtileOpenHmcAllOrders("B01")); await page.waitForFunction(() => !machtileHmcAllOrdersState.loading);
  assert.equal(await rowOf(page, W(101)).locator("[data-hmcall-total]").inputValue(), "108"); assert.equal(await rowOf(page, W(102)).locator("[data-hmcall-total]").inputValue(), "50"); await sendAll(page);
  assert.deepEqual(finalsOf(be).slice(1), [["B01", W(101), 2, 12, 0], ["B01", W(102), 1, 8, 0]]);
});
t("k2 完工視窗換一張單，不會帶著上一張的數字或結果", async () => {
  const be = makeBackend({ at: EVENING }); const { page } = await open(be); await openAction(page, "finish"); await pick(page, W(103)).click(); await page.waitForTimeout(800); await page.locator("#completedQty").fill("222"); await page.waitForTimeout(900);
  await page.evaluate(() => closeReport()); await openAction(page, "finish"); await pick(page, W(105)).click(); await page.waitForTimeout(800);
  assert.match(await text(page.locator("#finishSheet")), /DEMO-2612-0105/); assert.equal(await page.locator("#completedQty").inputValue(), "30"); assert.equal(be.finals().length, 0);
});
t("k3 完工短交改按停工：停剛點的第 3 張，別張 0 指令", async () => {
  const be = makeBackend({ at: EVENING }); const { page } = await open(be); await openAction(page, "finish"); await pick(page, W(103)).click(); await page.waitForTimeout(800);
  await page.locator("#completedQty").fill("121"); await page.waitForTimeout(700); await page.locator("#reportForm .submit-report").first().click();
  const guard = page.locator('[data-close-short-guard-choice="stop"]'); await guard.waitFor(); await guard.click();
  await until(() => confirmCmd(page).isEnabled(), "短交轉停工確認卡"); await confirmCmd(page).click(); await until(() => be.commands("stop").length === 1, "短交停工指令");
  assert.deepEqual(be.commands("stop").map((c) => [c.p_expected_order_no, c.p_expected_index_sn]), [[W(103), 2]]); assert.equal(be.commands("stop").filter((c) => c.p_expected_order_no !== W(103)).length, 0);
});
t("k4 完工報最後數已套用但斷線：reload 後再完工不會重送同一筆", async () => {
  const be = makeBackend({ at: EVENING }); const { page } = await open(be); let blockRead = false;
  be.hooks.submit = (b, preview) => { if (!preview && b.p_expected_order_no === W(103)) { blockRead = true; return { abort: true, apply: true }; } return null; };
  be.hooks.any = (p) => (p === "/station_commands" && blockRead ? { abort: true } : null);
  await openAction(page, "finish"); await pick(page, W(103)).click(); await page.waitForTimeout(800); await page.locator("#completedQty").fill("300"); await page.waitForTimeout(700); await page.locator("#reportForm .submit-report").first().click(); await hold(page, () => be.finals().length === 1);
  blockRead = false; await hardReload(page); await openReportPage(page); await idle(page); await until(() => be.of(W(103)).off, "補做完工關單", 20000);
  const count = be.finals().filter((x) => x.p_expected_order_no === W(103)).length; await page.evaluate(() => machtileHmcAllOrdersClose()); await refresh(page); await openAction(page, "finish"); assert.equal(await pick(page, W(103)).count(), 0, "已完工不再出現在可完工清單"); assert.equal(be.finals().filter((x) => x.p_expected_order_no === W(103)).length, count);
});
t("l 停工只停選的那一張", async () => {
  const be = makeBackend({ at: EVENING }); const { page } = await open(be); await openAction(page, "stop"); assert.equal(await page.locator("[data-hmcall-pick]").count(), 6); await pick(page, W(105)).click(); await until(() => confirmCmd(page).isEnabled(), "停工確認卡");
  assert.match(await text(cmdSheet(page)), /DEMO-2612-0105/); await confirmCmd(page).click(); await until(() => be.commands("stop").length === 1, "送出停工"); await page.waitForTimeout(500);
  assert.deepEqual(be.commands().map((c) => [c.p_command_type, c.p_machine_code, c.p_expected_order_no, c.p_expected_index_sn, c.p_manufacture_ii_id]), [["stop", "B01", W(105), 3, be.of(W(105)).mii]]);
  assert.deepEqual(be.hmc().filter((o) => o.status === "paused").map((o) => o.wo).sort(), [W(105), W(106)].sort()); assert.equal(be.finals().length, 0);
});
t("l2 停工清單開著時重新整理改排序：還是停那一張；被移走就 0 寫入", async () => {
  const be = makeBackend({ at: EVENING }); const { page } = await open(be); await openAction(page, "stop"); be.orders.reverse(); await refresh(page); await pick(page, W(102)).click(); await until(() => confirmCmd(page).isEnabled(), "確認卡");
  be.of(W(102)).machine = "B02"; await confirmCmd(page).click(); await page.waitForTimeout(800); assert.equal(be.commands().length, 0, "單已被移走＝不送"); assert.match(await text(cmdSheet(page)), /不在這台/);
  await cmdSheet(page).locator("[data-station-cmd-close]").click(); await pick(page, W(101)).click(); await until(() => confirmCmd(page).isEnabled(), "確認卡"); await confirmCmd(page).click(); await until(() => be.commands().length === 1, "停工"); assert.equal(be.commands()[0].p_expected_order_no, W(101));
});
t("m 待做池：一張確認卡＝接單 1 次＋開工 1 次，都是同一張；別張 0 指令", async () => {
  const be = makeBackend({ at: MORNING }); const { page } = await open(be); await openAction(page, "start"); await poolRow(page, W(201)).click();
  const card = await text(cmdSheet(page)); for (const need of [/DEMO-2612-0201/, /SKF-03-01/, /第 1 道/, /240/]) assert.match(card, need); assert.equal(be.claims.length, 0, "確認前不接單");
  await page.locator(DAILY).fill("0"); await confirmCmd(page).click(); await until(() => be.commands().length === 1, "開工送出", 30000); await page.waitForTimeout(800);
  assert.deepEqual(be.claims, [{ p_source_key: "DEMO-KEY-1", p_machine_code: "B01" }], "沒有帶換下別張"); const o = be.of(W(201));
  assert.deepEqual(be.commands().map((c) => [c.p_command_type, c.p_machine_code, c.p_expected_order_no, c.p_expected_index_sn, c.p_manufacture_ii_id]), [["start", "B01", W(201), 1, o.mii]]);
  assert.equal(o.status, "running"); assert.equal(be.of(W(101)).status, "running"); assert.equal(be.of(W(106)).status, "paused"); assert.equal(be.finals().length, 0);
  await until(() => be.appRecords.length === 1, "今日開工一筆"); assert.deepEqual([be.appRecords[0].report_type, be.appRecords[0].process_id], ["dailyStart", pid(o)]);
});
t("m2 工廠還沒確認接單就不開工；先關掉視窗＝只接單，不會在背後開工", async () => {
  const be = makeBackend({ at: MORNING }); be.ackClaims = false; const { page } = await open(be); await openAction(page, "start"); await poolRow(page, W(203)).click(); await page.locator(DAILY).fill("0"); await confirmCmd(page).click();
  await until(async () => /等工廠確認/.test(await text(cmdSheet(page)).catch(() => "")), "等確認中"); await page.waitForTimeout(900); assert.equal(be.commands().length, 0);
  await cmdSheet(page).locator("[data-station-cmd-close]").click(); be.pool.find((x) => x.work_order_no === W(203)).status = "acknowledged"; await page.waitForTimeout(1500);
  assert.equal(be.commands().length, 0); assert.equal(be.claims.length, 1); await refresh(page); await page.evaluate(() => machtileRenderHmcAllOrders());
  assert.match(await text(page.locator(`[data-hmcall-pick-row="${W(203)}"]`)), /還沒開工/);
});
t("n 接單成功、開工被拒：顯示已接單還沒開工，重試只開工、不再接", async () => {
  const be = makeBackend({ at: MORNING }); const { page } = await open(be); let bad = true; be.hooks.submit = (b) => (b.p_command_type === "start" && bad ? { status: 400, body: { code: "P0001", message: "COMMAND_LOCKED" } } : null);
  await openAction(page, "start"); await poolRow(page, W(201)).click(); await page.locator(DAILY).fill("0"); await confirmCmd(page).click(); await until(async () => /已接單、還沒開工/.test(await text(cmdSheet(page)).catch(() => "")), "提示", 30000);
  assert.equal(be.claims.length, 1); assert.equal(be.of(W(201)).status, "pending"); bad = false; await page.locator(DAILY).fill("0"); await confirmCmd(page).click(); await until(() => be.of(W(201)).status === "running" || be.claims.length > 1, "重試開工");
  assert.equal(be.claims.length, 1, "沒有再接一次"); assert.equal(be.commands("start").filter((c) => c.p_expected_order_no === W(201)).length, be.commands().length);
});
t("n2 開工送出時斷線：重試用同一個編號；接單只有一次", async () => {
  const be = makeBackend({ at: MORNING }); const { page } = await open(be); let cut = true; be.hooks.submit = (b) => (b.p_command_type === "start" && cut ? { abort: true } : null);
  await openAction(page, "start"); await poolRow(page, W(201)).click(); await page.locator(DAILY).fill("0"); await confirmCmd(page).click(); await until(async () => /已接單、還沒開工/.test(await text(cmdSheet(page)).catch(() => "")), "提示", 30000); cut = false;
  if (await page.locator(DAILY).count()) await page.locator(DAILY).fill("0"); await confirmCmd(page).click(); await until(() => be.of(W(201)).status === "running", "重試開工"); assert.equal(new Set(be.commands("start").map((c) => c.p_command_uuid)).size, 1); assert.equal(be.claims.length, 1);
});
t("n3 接單沒收到回覆但其實接到了：再按一次先查，不重複接", async () => {
  const be = makeBackend({ at: MORNING }); const { page } = await open(be); be.hooks.claim = () => ({ abort: true, apply: true });
  await openAction(page, "start"); await poolRow(page, W(201)).click(); await page.locator(DAILY).fill("0"); await confirmCmd(page).click(); await until(async () => /還不知道有沒有接到單/.test(await text(cmdSheet(page)).catch(() => "")), "提示");
  assert.equal(be.commands().length, 0); await page.locator(DAILY).fill("0"); await confirmCmd(page).click(); await until(() => be.of(W(201)).status === "running" || be.claims.length > 1, "開工", 30000); assert.equal(be.claims.length, 1, "沒有再接一次");
});
t("n4 被別台先接走：說明清楚，0 開工", async () => {
  const be = makeBackend({ at: MORNING }); const { page } = await open(be); await openAction(page, "start"); await poolRow(page, W(201)).click(); be.pool[0].status = "claimed"; await page.locator(DAILY).fill("0"); await confirmCmd(page).click();
  await until(async () => /已被別台接走/.test(await text(cmdSheet(page)).catch(() => "")), "提示"); assert.ok(await confirmCmd(page).isDisabled()); assert.equal(be.commands().length, 0); assert.equal(be.claims.length, 1);
});
t("o 停工中的單按繼續做：開工那一張，不接單", async () => {
  const be = makeBackend({ at: MORNING }); const { page } = await open(be); await openAction(page, "start"); assert.match(await text(page.locator(`[data-hmcall-pick-row="${W(106)}"]`)), /停工中.*繼續做/); await pick(page, W(106)).click(); await until(() => confirmCmd(page).isEnabled(), "確認卡");
  if (await page.locator(DAILY).count()) await page.locator(DAILY).fill("12"); await confirmCmd(page).click(); await until(() => be.commands().length === 1, "開工"); await page.waitForTimeout(500);
  assert.deepEqual(be.commands().map((c) => [c.p_command_type, c.p_expected_order_no, c.p_expected_index_sn]), [["start", W(106), 1]]); assert.equal(be.claims.length, 0); assert.equal(be.of(W(106)).status, "running"); assert.equal(be.of(W(107)).status, "pending");
});
t("p 開工、停工、接單確認連按都只送一次", async () => {
  const be = makeBackend({ at: MORNING }); const { page } = await open(be); const mash = () => page.evaluate(() => { for (let i = 0; i < 5; i += 1) document.querySelector("#machtileStationCmdSheet [data-station-cmd-confirm]")?.click(); });
  await openAction(page, "start"); await poolRow(page, W(201)).click(); await page.locator(DAILY).fill("0"); await mash(); await until(() => be.of(W(201))?.status === "running", "開工", 30000); await page.waitForTimeout(800); assert.equal(be.claims.length, 1); assert.equal(be.commands().length, 1);
  await cmdSheet(page).locator("[data-station-cmd-close]").click(); await page.evaluate(() => machtileHmcAllOrdersClose()); await openAction(page, "stop"); await page.evaluate((wo) => { const b = document.querySelector(`[data-hmcall-pick-row="${wo}"] [data-hmcall-pick]`); b.click(); b.click(); }, W(101)); await until(() => confirmCmd(page).isEnabled(), "停工卡"); await mash(); await until(() => be.commands("stop").length > 0, "停工"); await page.waitForTimeout(800); assert.equal(be.commands("stop").length, 1);
});
t("q 開工時補報差額：只補一次、補到那一張；報工頁基準跟著更新，不重複計數", async () => {
  const be = makeBackend({ at: MORNING }); const { page } = await open(be); await openAction(page, "start"); await pick(page, W(106)).click(); await until(() => confirmCmd(page).isEnabled(), "確認卡"); await page.locator(DAILY).fill("15"); await page.waitForTimeout(200);
  assert.match(await text(cmdSheet(page)), /補報/); await confirmCmd(page).click(); await until(() => be.finals().length === 1, "補報", 30000); await page.waitForTimeout(2500);
  assert.deepEqual(finalsOf(be), [["B01", W(106), 1, 3, 0]]); assert.equal(be.of(W(106)).reported, 15); await page.evaluate(() => { machtileStationCmdCloseSheet(); machtileHmcAllOrdersClose(); }); await refresh(page); await openReportPage(page);
  assert.match(await text(rowOf(page, W(106))), /已報 15/); await fill(page, W(106), 15); assert.equal(await status(page, W(106)), "沒有增加"); await fill(page, W(106), 17); await sendAll(page); assert.deepEqual(finalsOf(be).map((c) => c[3]), [3, 2]); assert.equal(be.of(W(106)).reported, 17);
});
t("q2 補報送到一半重新整理：用開工那一張的工序補，不會補到卡片上顯示的別張", async () => {
  const be = makeBackend({ at: MORNING }); const { page } = await open(be); const o = be.of(W(105));
  await page.evaluate(([process]) => { const order = machtileHmcAllOrderCandidates("B01").find((x) => x.processId === process); machtileStartBackfillEnqueue("11111111-2222-4333-8444-555555555555", "B01", machtileStationCmdDailyStartSnapshot(order, 133, "11111111-2222-4333-8444-555555555555", "B01")); void machtileStartBackfillResolve("11111111-2222-4333-8444-555555555555"); }, [pid(o)]);
  await until(() => be.finals().length >= 1, "補報", 20000); await page.waitForTimeout(1500); assert.deepEqual(finalsOf(be), [["B01", W(105), 3, 103, 0]]); assert.equal(o.reported, 133);
});

// ---------------- 三個小洞 ----------------
const CLOSED = { stationReportMachines: ["A01"], stationCommandMachines: ["A01", "B02", "B03"] };
t("r1 報工沒開放：開工補報不送、紀錄留著、畫面有說明", async () => {
  const be = makeBackend({ at: MORNING }); const { page } = await open(be, { cfg: { stationReportMachines: ["A01"] } }); const o = be.of(W(105));
  const kept = await page.evaluate(async ([process]) => { const order = machtileHmcAllOrderCandidates("B01").find((x) => x.processId === process); const u = "11111111-2222-4333-8444-555555555556"; machtileStartBackfillEnqueue(u, "B01", machtileStationCmdDailyStartSnapshot(order, 33, u, "B01")); await machtileStartBackfillResolve(u); return { kept: Boolean(machtileStartBackfillQueueRead()[u]), toast: document.querySelector("#toast")?.textContent || "", want: machtileTranslate("legacy_report_blocked_not_open") }; }, [pid(o)]);
  assert.equal(kept.kept, true); assert.equal(kept.toast, kept.want); assert.equal(be.log.length, 0); assert.equal(be.appRecords.length, 0);
});
t("r2 報工沒開放：按今日開工直接顯示還沒開放、不開報工畫面、0 寫入；開放的機台照開；機台 QR 網址不會送出任何東西", async () => {
  const daily = (page, machine) => page.evaluate((m) => { openReport("", { machine: m, reportType: "dailyStart" }); return { toast: document.querySelector("#toast")?.textContent || "", want: machtileTranslate("legacy_report_blocked_not_open"), open: Boolean(document.querySelector("#reportSheet.is-open")) }; }, machine);
  const be = makeBackend({ at: MORNING }); const { page } = await open(be, { cfg: CLOSED, flag: null });
  const closed = await daily(page, "B01"); assert.equal(closed.toast, closed.want); assert.equal(closed.open, false); assert.equal((await daily(page, "A01")).open, true, "A01 照開"); assert.equal(be.appRecords.length + be.log.length, 0);
  // 現況：機台 QR（/m/report?machine=…）打開的是不會送出的預覽頁，走不到今日開工；這次沒有改它
  const qr = makeBackend({ at: MORNING }); await open(qr, { cfg: CLOSED, flag: null, ready: "route", route: "/?route=/m/report&machine=B01&type=dailyStart" }); assert.equal(qr.appRecords.length + qr.log.length + qr.claims.length, 0);
});
t("r3 沒開放站別指令的機台：待做池不出「換下停工單」", async () => {
  const run = async (cfg) => { const be = makeBackend({ at: MORNING, role: "admin" }); be.orders.filter((o) => o.machine === "B03").forEach((o) => { o.status = "paused"; }); be.pool.forEach((p) => { p.eligible_machine_codes = ["B03"]; }); const { page } = await open(be, { cfg, flag: null });
    return page.evaluate(() => { const machine = machtileStationCmdMachineByCode("B03"); machine.status = "paused"; machine.order = machtileMachineCardOrders().find((o) => o.machine === "B03"); const item = machtileDispatchPoolState.items[0]; return machtileDispatchPoolRowMarkup({ ...item, eligibleHere: true }, machine); }); };
  const opened3 = await run({ multiStationMachines: [] }), closed3 = await run({ multiStationMachines: [], stationCommandMachines: ["A01"] });
  const replace = /data-pool-replace|replace-stopped|換下/; assert.match(opened3, replace); assert.doesNotMatch(closed3, replace);
});

// ---------------- 機台卡 ----------------
t("s 四顆鈕的順序與文字；沒有張數、沒有更多、沒有多盤盤點連結、沒有紅框", async () => {
  const be = makeBackend({ at: EVENING }); const { page } = await open(be); const card = cardOf(page), all = await text(card);
  assert.deepEqual(await card.locator(".hmcall-action").allInnerTexts(), ["開新單", "報工", "停工", "完工"]); assert.doesNotMatch(all, /多盤多工件每日盤點|更多|請先選現在做哪張|undefined/);
  const box = await card.locator(".hmcall-action").evaluateAll((els) => els.map((e) => [e.getBoundingClientRect().width, e.getBoundingClientRect().height])); assert.ok(box.every(([w, h]) => h >= 44 && w >= 44)); assert.ok(box[1][0] > Math.max(box[0][0], box[2][0], box[3][0]), "報工最大");
  assert.equal(await card.locator("[data-station-cmd],[data-open-report-type],.machine-report-button").count(), 0, "沒有直接寫 APP 自動挑那張的鍵");
  assert.equal(await page.evaluate(() => typeof hmcReportRouteUrl), "function", "舊路由還在");
});
t("s2 沒單的機台：三顆不能按且寫原因，開新單可按；一張單也是四顆", async () => {
  const be = makeBackend({ at: EVENING }); be.add({ wo: W(160), machine: "B02", partNo: "EDG-01-01", part: "EDG-01本體", reported: 3, lastReport: be.now() }); const { page } = await open(be);
  assert.equal(await cardOf(page, "B02").locator(".hmcall-action:enabled").count(), 4); be.of(W(160)).off = true; await refresh(page); const card = cardOf(page, "B02"); assert.deepEqual(await card.locator(".hmcall-action:enabled").allInnerTexts(), ["開新單"]); assert.match(await text(card.locator("[data-hmcall-why]")), /沒有工單，請先按「開新單」/);
});
t("s3 沒權限的角色看不到鈕；報工沒開放的機台不出報工／完工", async () => {
  const viewer = await open(makeBackend({ at: EVENING, role: "viewer" }), { ready: "" }); assert.equal(await cardOf(viewer.page).locator('[data-hmc-action="start"],[data-hmc-action="stop"]').count(), 0);
  const off = await open(makeBackend({ at: EVENING }), { cfg: { stationReportMachines: ["A01"] } }); assert.deepEqual(await cardOf(off.page).locator(".hmcall-action").allInnerTexts(), ["開新單", "停工"]);
});
t("s4 沒帶工序的報工入口（QR、+回報）在 B01 開整台報工頁，不會默默報到自動挑的那張", async () => {
  const be = makeBackend({ at: EVENING }); const { page } = await open(be); for (const type of ["noon", "finish"]) { await page.evaluate((x) => (x === "finish" ? openFinishReport("", { machine: "B01" }) : openReport("", { machine: "B01", reportType: x })), type); await page.waitForTimeout(400); assert.equal(await sheet(page).isVisible(), true); assert.equal(await page.locator("#reportSheet.is-open,#finishSheet.is-open").count(), 0); await page.evaluate(() => machtileHmcAllOrdersClose()); }
  assert.equal(be.log.length, 0);
});

// ---------------- 盤號 ----------------
t("u1 盤號：一盤、共用兩盤、對不到＝沒標籤；照盤號排，對不到的最後", async () => {
  const be = makeBackend({ at: EVENING }); allRunning(be); be.add({ wo: W(170), partNo: "QA-NO-MAP", part: "展示件丁", reported: 1, lastReport: be.now() }); const { page } = await open(be, { viewport: { width: 390, height: 844 } }); await openReportPage(page);
  const rows = await sheet(page).locator("[data-hmcall-row]").evaluateAll((els) => els.map((e) => [e.dataset.hmcallOrder.slice(-4), e.querySelector(".hmcall-pallet")?.textContent || ""]));
  assert.deepEqual(rows, [["0101", "盤 1"], ["0102", "盤 1"], ["0103", "盤 2"], ["0107", "盤 2·5"], ["0104", "盤 3"], ["0105", "盤 4"], ["0106", "盤 5"], ["0108", "盤 6"], ["0170", ""]]);
  assert.ok(await sheet(page).locator(".hmcall-pallet").evaluateAll((els) => els.every((e) => e.scrollWidth <= e.clientWidth + 1 && e.getBoundingClientRect().right <= innerWidth)), "390 不截斷");
});
t("u2 停工、完工、開新單用同一個盤號；越南文標籤", async () => {
  const be = makeBackend({ at: EVENING }); const { page } = await open(be, { lang: "vi" }); for (const kind of ["stop", "finish"]) { await openAction(page, kind); assert.match(await text(page.locator(`[data-hmcall-pick-row="${W(105)}"]`)), /Pallet 4/); await page.evaluate(() => machtileHmcAllOrdersClose()); }
  await openAction(page, "start"); assert.match(await text(page.locator(`[data-hmcall-pick-row="${W(107)}"]`)), /Pallet 2·5/); assert.match(await text(page.locator(`[data-hmcall-pool-row="${W(201)}"]`)), /Pallet 1/); await page.evaluate(() => machtileHmcAllOrdersClose()); await openReportPage(page); assert.match(await text(rowOf(page, W(107)).or(rowOf(page, W(101))).first()), /Pallet 1/);
  assert.doesNotMatch(await sheet(page).innerText(), /hmcall_|undefined|[報完停]工/);
});
t("u3 沒設定盤號對照＝完全沒有標籤，不猜", async () => {
  const be = makeBackend({ at: EVENING }); const { page } = await open(be, { cfg: { hmcPalletMap: {} } }); await openReportPage(page); assert.equal(await sheet(page).locator("[data-hmcall-row]").count(), 6); assert.equal(await sheet(page).locator(".hmcall-pallet").count(), 0);
});

// ---------------- 交換盤精簡 ----------------
t("v1 交換盤：沒有在做／沒在做字樣與開關，只讀未歸入數量；顏色照規定", async () => {
  const be = makeBackend({ at: EVENING }); be.of(W(108)).off = true; const { page } = await open(be); await page.waitForTimeout(800); const strip = page.locator('[data-hmc-pallet-strip="B01"]');
  assert.doesNotMatch(await strip.innerText(), /在做|歸入工單|切換/); assert.equal(await page.locator(".doing-pill,.doing-dot,.doing-actions,[data-hmc-doing-legend],[data-hmc-merge-open]").count(), 0); assert.ok(be.requests.some((r) => /hmc_pallet_doing_read/.test(r))); assert.equal(be.requests.filter((r) => /hmc_pallet_doing_set|no_order_quantity_merge/.test(r)).length, 0);
  const css = await strip.locator(".hmcall-chip").evaluateAll((els) => els.map((e) => { const c = getComputedStyle(e); return { no: e.dataset.hmcStripChip, bg: c.backgroundColor, border: c.borderTopStyle, color: c.borderTopColor, mark: Boolean(e.querySelector("em")), cls: e.className }; }));
  assert.ok(css.every((c) => c.bg === "rgb(255, 255, 255)" && !/is-active/.test(c.cls)), "沒有藍底"); assert.equal(css[5].border, "dashed", "空盤虛線"); assert.deepEqual(css.filter((c) => c.mark).map((c) => c.no), ["3"], "超量驚嘆號"); assert.equal(css[0].color, "rgb(21, 128, 61)", "打開的綠框");
});
t("v4 未歸入數量 0／5／讀不到三種畫面", async () => {
  const zero = await open(makeBackend({ at: EVENING, noOrderQty: 0 })); assert.equal(await cardOf(zero.page).locator("[data-hmcall-no-order-qty]").count(), 0);
  const five = await open(makeBackend({ at: EVENING, noOrderQty: 5 })); const qty = cardOf(five.page).locator('[data-hmcall-no-order-qty="ready"]'); await qty.waitFor(); assert.equal(await text(qty), "還有 5 件沒歸入工單，請找生管");
  const bad = await open(makeBackend({ at: EVENING, noOrderQty: "error" })); const err = cardOf(bad.page).locator('[data-hmcall-no-order-qty="error"]'); await err.waitFor(); assert.equal(await text(err), "讀不到未歸入數量");
});
t("v2 預設開第一個有單的盤；人點過就照人選的；收合的無單工件重新整理後維持", async () => {
  const be = makeBackend({ at: EVENING }); be.of(W(101)).off = true; be.of(W(102)).off = true; const { page } = await open(be); const strip = page.locator('[data-hmc-pallet-strip="B01"]'); const openNo = () => strip.locator(".is-open").getAttribute("data-hmc-strip-chip"); assert.equal(await openNo(), "2");
  await strip.locator('[data-hmc-strip-chip="4"]').click(); assert.equal(await openNo(), "4"); assert.match(await text(strip.locator("[data-hmc-strip-panel]")), /HCG-06本體.*已報 30 \/ 工單量 90 33%.*最後報工 今天 11:50/);
  assert.equal(await strip.locator(".hmcall-idle").count(), 0); await strip.locator("[data-hmcall-idle-toggle]").click(); assert.match(await text(strip.locator(".hmcall-idle")), /CPDG-03/); await refresh(page); assert.equal(await openNo(), "4"); assert.equal(await strip.locator(".hmcall-idle").count(), 1);
});
t("v3 最後報工：＋N 只有讀得到同一筆才寫，讀不到只寫時間", async () => {
  const be = makeBackend({ at: EVENING }); const { page } = await open(be); await openReportPage(page); await fill(page, W(101), 108); await sendAll(page); await page.evaluate(() => machtileHmcAllOrdersClose()); await until(() => be.today.length === 1, "今天紀錄"); be.of(W(101)).lastReport = be.today[0].ended_at || be.today[0].created_at; await page.waitForTimeout(600);
  await page.evaluate(() => { machtileCardState.todayLoadedAt = 0; }); await refresh(page); await page.waitForTimeout(800); const rows = page.locator('[data-hmc-pallet-strip="B01"] [data-hmcall-last-report]'); const lines = (await rows.allInnerTexts()).map(squash); assert.match(lines[0], /^最後報工 今天 16:\d\d（\+12）$/); assert.equal(lines[1], "最後報工 今天 13:50");
});

// ---------------- 今天白天做 ----------------
const ids = (be, ...ns) => ns.map((n) => pid(be.of(W(n)))).sort();
const tick = (page, wo) => rowOf(page, wo).locator("input[data-hmcall-day]");
t("w1 早上：帶入昨天存的；新掛的不勾、做完的不帶；跟報工一起存", async () => {
  const be = makeBackend({ at: MORNING }); be.day.saved["2026-12-16"] = { version: 3, ids: ids(be, 101, 103, 105) }; be.of(W(105)).off = true; be.add({ wo: W(180), partNo: "BG-06-01", part: "BG-06本體", reported: 2, lastReport: be.now() }); const { page } = await open(be); await openReportPage(page);
  assert.match(await text(rowOf(page, W(101))), /昨晚做到（機台總數）/); assert.deepEqual(await Promise.all([101, 102, 103, 180].map((n) => tick(page, W(n)).isChecked())), [true, false, true, false]); await tick(page, W(102)).check(); await tick(page, W(103)).uncheck(); await fill(page, W(101), 100); await sendAll(page);
  assert.equal(be.day.sets.length, 1); const d = be.day.sets[0]; assert.match(d.command_uuid, uuid); assert.deepEqual([d.machine_code, d.work_date, d.expected_version, d.lines.map((l) => [l.work_order_no, l.process_order])], ["B01", "2026-12-17", 0, [[W(101), 2], [W(102), 1]]]); assert.deepEqual(d.lines.map((l) => l.process_id), ids(be, 101, 102)); assert.deepEqual(finalsOf(be), [["B01", W(101), 2, 4, 0]]);
  await page.evaluate(() => machtileHmcAllOrdersClose()); await page.waitForTimeout(600); assert.equal(await page.locator("[data-hmcall-strip-daytag]").count(), 2, "盤列表有今天白天做標籤");
});
t("w2 只勾不報：按鈕寫存今天白天做的，0 筆報工", async () => {
  const be = makeBackend({ at: MORNING }); const { page } = await open(be); await openReportPage(page); assert.ok(await submitBtn(page).isDisabled()); await tick(page, W(104)).check(); assert.equal(await text(submitBtn(page)), "存今天白天做的"); await submitBtn(page).click(); await page.waitForTimeout(100); await idle(page);
  assert.equal(be.day.sets.length, 1); assert.equal(be.log.length, 0); assert.match(await text(sheet(page).locator("[data-hmcall-day-message]")), /已存好/);
});
t("w3 勾選存失敗、報工照送；報工失敗、勾選照存；各自顯示", async () => {
  const be = makeBackend({ at: MORNING, day: { fail: true } }); const { page } = await open(be); await openReportPage(page); await tick(page, W(101)).check(); await fill(page, W(101), 100); await sendAll(page); assert.equal(be.finals().length, 1); assert.match(await status(page, W(101)), /已送出/); assert.match(await text(sheet(page).locator("[data-hmcall-day-message]")), /沒存進去/);
  const first = be.day.sets[0].command_uuid; be.day.fail = false; await submitBtn(page).click(); await page.waitForTimeout(100); await idle(page); assert.equal(be.day.sets[1].command_uuid, first, "同一份內容重送＝同編號"); assert.match(await text(sheet(page).locator("[data-hmcall-day-message]")), /已存好/); assert.equal(be.finals().length, 1);
  const be2 = makeBackend({ at: MORNING }); const s2 = await open(be2); be2.hooks.submit = () => ({ status: 500, body: { message: "x" } }); await openReportPage(s2.page); await tick(s2.page, W(102)).check(); await fill(s2.page, W(101), 100); await sendAll(s2.page); assert.deepEqual(be2.day.saved["2026-12-17"].ids, ids(be2, 102)); assert.equal(be2.of(W(101)).reported, 96); assert.ok(await rowOf(s2.page, W(101)).locator("[data-hmcall-row-error]").isVisible());
});
t("w4 12 點切換：標題變回機台目前顯示的總數、勾選變唯讀；按修改才可改", async () => {
  const be = makeBackend({ at: "2026-12-17T11:59:00+08:00" }); be.day.saved["2026-12-17"] = { version: 1, ids: ids(be, 101) }; const { page } = await open(be); await openReportPage(page); assert.equal(await sheet(page).locator("input[data-hmcall-day]").count(), 6);
  await page.evaluate((ms) => { window.__shift = ms; }, be.shift.ms += 2 * 60000); await reopen(page); assert.match(await text(rowOf(page, W(101))), /機台目前顯示的總數/); assert.equal(await sheet(page).locator("input[data-hmcall-day]").count(), 0); assert.equal(await sheet(page).locator("[data-hmcall-daytag]").count(), 1);
  await sheet(page).locator("[data-hmcall-day-edit]").click(); await tick(page, W(102)).check(); await submitBtn(page).click(); await page.waitForTimeout(100); await idle(page); assert.deepEqual(be.day.saved["2026-12-17"], { version: 2, ids: ids(be, 101, 102) });
});
t("w5 夜班 05:30 算前一天；06:00 換日後重新帶入，不把昨天的當今天", async () => {
  const be = makeBackend({ at: "2026-12-18T05:30:00+08:00" }); be.day.saved["2026-12-17"] = { version: 1, ids: ids(be, 101, 102) }; const { page } = await open(be); assert.equal(await page.locator("[data-hmcall-strip-daytag]").count(), 2, "05:30 還是 12/17"); await openReportPage(page); assert.equal(await sheet(page).locator("input[data-hmcall-day]").count(), 0, "不是早上＝唯讀"); await fill(page, W(101), 99);
  await page.evaluate((ms) => { window.__shift = ms; }, be.shift.ms += 45 * 60000); await reopen(page); assert.equal(await rowOf(page, W(101)).locator("[data-hmcall-total]").inputValue(), "", "換日＝昨天沒送的數字不留"); assert.equal(await tick(page, W(101)).isChecked(), true); await page.evaluate(() => { machtileHmcAllOrdersClose(); renderWorkOrders(); }); await page.waitForTimeout(500); assert.equal(await page.locator("[data-hmcall-strip-daytag]").count(), 0, "今天還沒存＝沒有標籤");
  await openReportPage(page); await submitBtn(page).click(); await page.waitForTimeout(100); await idle(page); assert.equal(be.day.sets[0].work_date, "2026-12-18");
});
t("w6 兩台平板：晚存的被提醒、看得到對方勾了什麼；再按一次才用自己的", async () => {
  const be = makeBackend({ at: MORNING }); const { page } = await open(be); await openReportPage(page); be.day.saved["2026-12-17"] = { version: 1, ids: ids(be, 103) }; await tick(page, W(101)).check(); await submitBtn(page).click(); await page.waitForTimeout(100); await idle(page);
  assert.deepEqual(be.day.saved["2026-12-17"].ids, ids(be, 103), "沒有默默蓋掉"); assert.match(await text(sheet(page).locator("[data-hmcall-day-message]")), /別台平板剛存過白天安排（CPDG-06本體）/); assert.equal(await tick(page, W(101)).isChecked(), true); await submitBtn(page).click(); await page.waitForTimeout(100); await idle(page); assert.deepEqual(be.day.saved["2026-12-17"], { version: 2, ids: ids(be, 101) });
});
t("w7 下班前：白天要做卻沒增加的列出來提醒，不擋；沒勾的照樣可以報", async () => {
  const be = makeBackend({ at: EVENING }); be.day.saved["2026-12-17"] = { version: 1, ids: ids(be, 101, 103, 105) }; const { page } = await open(be); await openReportPage(page); await fill(page, W(101), 108); await fill(page, W(105), 30); await fill(page, W(102), 50); await toConfirm(page); assert.equal(await text(sheet(page).locator("[data-hmcall-reminder]")), "今天白天做，但沒有增加：CPDG-06本體、HCG-06本體"); await submitBtn(page).click(); await page.waitForTimeout(100); await idle(page); assert.deepEqual(finalsOf(be).map((c) => c[1]), [W(101), W(102)]); assert.equal(be.day.sets.length, 0);
});
t("w8 雲端還沒有這支 RPC：安靜隱藏白天安排，報工照常；不會當成沒勾", async () => {
  const be = makeBackend({ at: MORNING, day: { missing: true } }); const { page } = await open(be); await openReportPage(page); assert.equal(await sheet(page).locator("[data-hmcall-day-error]").count(), 0); assert.doesNotMatch(await text(sheet(page)), /讀不到白天安排/); assert.equal(await sheet(page).locator("input[data-hmcall-day]").count(), 0); await fill(page, W(101), 100); await sendAll(page); assert.equal(be.finals().length, 1); assert.equal(be.day.sets.length, 0);
});

// ---------------- 版面 ----------------
t("j 390 與 800：不超寬、按鈕輸入 ≥44、數字鍵盤、送出列貼底、無原生灰鈕（中、越）", async () => {
  for (const lang of ["", "vi"]) for (const viewport of [{ width: 390, height: 844 }, { width: 800, height: 1280 }]) {
    const be = makeBackend({ at: MORNING }); const { page } = await open(be, { viewport, lang }); await openReportPage(page); await rowOf(page, W(101)).locator("[data-hmcall-bad-toggle]").click();
    const check = () => page.evaluate(() => { const root = document.querySelector("#hmcAllOrdersSheet"); const seen = (e) => e.getClientRects().length > 0; const foot = root.querySelector(".hmcall-foot").getBoundingClientRect(), box = root.querySelector(".hmcall-sheet").getBoundingClientRect();
      return { wide: root.scrollWidth > innerWidth || [...root.querySelectorAll("*")].some((e) => seen(e) && e.getBoundingClientRect().right > innerWidth + 1), low: [...root.querySelectorAll("button,select,input:not([type=checkbox]),.hmcall-day")].filter((e) => seen(e) && e.getBoundingClientRect().height < 44).length, mode: [...root.querySelectorAll("input[type=number]")].every((e) => e.inputMode === "numeric"), gray: [...root.querySelectorAll("button")].filter((e) => getComputedStyle(e).backgroundColor === "rgb(239, 239, 239)").length, foot: Math.abs(foot.bottom - box.bottom) < 1 && foot.bottom <= innerHeight, junk: /undefined|hmcall_|NaN/.test(root.innerText) }; });
    const good = { wide: false, low: 0, mode: true, gray: 0, foot: true, junk: false }; assert.deepEqual(await check(), good, `報工 ${lang} ${viewport.width}`); await page.evaluate(() => machtileHmcAllOrdersClose());
    for (const kind of ["start", "stop", "finish"]) { await openAction(page, kind); assert.deepEqual(await check(), good, `${kind} ${lang} ${viewport.width}`); await page.evaluate(() => machtileHmcAllOrdersClose()); }
  }
});
t("x 待做池：搜尋、空的時候寫目前沒有可接的單", async () => {
  const be = makeBackend({ at: MORNING }); const { page } = await open(be); await openAction(page, "start"); assert.equal(await page.locator("[data-hmcall-pool-row]").count(), 4); const box = page.locator("[data-hmcall-search]"); await box.fill("thf"); assert.equal(await page.locator("[data-hmcall-pool-row]").count(), 1); await box.fill("zzz"); assert.match(await text(page.locator("[data-hmcall-pool-empty]")), /找不到/);
  await page.evaluate(() => machtileHmcAllOrdersClose()); be.pool.forEach((p) => { p.status = "claimed"; }); await openAction(page, "start"); await until(async () => (await text(page.locator("[data-hmcall-pool-list]"))) === "目前沒有可接的單", "空清單文字");
});

// ---------------- 逐字相同 ----------------
// LINE 通知紀錄：原本的程式連續重畫兩次會各附加一段（先查有沒有、再等資料），兩版都可能出現，只比第一段
const dom = (page) => page.evaluate(() => { const body = document.body.cloneNode(true); body.querySelectorAll("script,#appUpdateCard").forEach((n) => n.remove()); [...body.querySelectorAll("#machtileNotifyLog")].slice(1).forEach((n) => n.remove()); return body.innerHTML.replace(/\n\s*\n/g, "\n").replace(/id="[^"]*-\d{10,}"/g, ""); });
const lines = (a, b) => { const x = a.split("\n"), y = b.split("\n"), i = x.findIndex((l, n) => l !== y[n]); return i < 0 ? "" : `第 ${i} 行\n新 ${x[i]?.slice(0, 300)}\n舊 ${y[i]?.slice(0, 300)}`; };
// L-147 c8a4e00 新增唯讀查詢，owner 12/18 同意上線；只放行 latestStops 這一個 GET。
const isL147LatestStopsRead = (request) => request.startsWith("GET /station_stop_notes?")
  && request.includes("select=order_no,index_sn,source_machine,allow_takeover,stopped_at,status")
  && request.includes("status=eq.stopped");
// 固定等 1 秒在電腦忙時會讀到還沒畫完的畫面（12/31 i2 假紅）：連續兩次一樣才算畫好；一直在變就直接失敗
async function settled(page, read, what) { let last = ""; for (let n = 0; n < 24; n += 1) { const now = await read(); if (now && now === last) return now; last = now; await page.waitForTimeout(400); } throw new Error(`${what}：畫面一直沒有穩定或是空的`); }
t("i 旗標關：整頁（卡片、批次頁）跟之前的版本逐字相同", async () => {
  const run = async (opts) => { const be = makeBackend({ at: EVENING }); const { page } = await open(be, { flag: null, ...opts }); await page.waitForTimeout(1200); const cards = await dom(page); await page.evaluate(() => machtileSetCardPick("B01", machtileMachineCardOrders().find((o) => o.machine === "B01").processId)); await page.waitForTimeout(500); const picked = await dom(page); await page.evaluate(() => openReport("", { machine: "B01", reportType: "noon" })); await page.waitForTimeout(1200); const sheetDom = await dom(page); await page.evaluate(() => { closeReport(); switchView("batchMill"); }); await page.waitForTimeout(1500); const batch = await dom(page); assert.match(batch, /DEMO-2612-030/); return [cards, picked, sheetDom, batch, be.requests.filter((r) => !r.includes("/line_notification_log") && !isL147LatestStopsRead(r)).map((r) => r.replace(/=gte\.[^&]*|cb=\d+/g, "")).sort().join("\n")]; };
  const before = await run({ base: BASE }), now = await run({}), empty = await run({ flag: [] }); assert.equal(before.length, 5); for (const i of [0, 1, 2, 3, 4]) { assert.ok(before[i] && now[i] && empty[i], `第 ${i} 項：兩邊都要有東西`); assert.equal(lines(now[i], before[i]), ""); assert.equal(lines(empty[i], before[i]), ""); }
});
t("i2 旗標開：A01 與 B03–B07 每台卡片、報工頁逐字相同；B03 指令相同", async () => {
  const unchanged = ["A01", "B03", "B04", "B05", "B06", "B07"];
  const run = async (opts) => { const be = makeBackend({ at: EVENING }); const { page } = await open(be, opts); await page.waitForTimeout(800); const out = []; for (const code of unchanged) out.push(await cardOf(page, code).evaluate((e) => e.outerHTML)); await page.evaluate(() => machtileSetCardPick("B03", machtileMachineCardOrders().find((o) => o.machine === "B03").processId)); await page.waitForTimeout(400); out.push(await cardOf(page, "B03").evaluate((e) => e.outerHTML));
    for (const code of unchanged) { await page.evaluate((c) => openReport("", { machine: c, reportType: "noon" }), code); await page.waitForTimeout(1000); out.push(await settled(page, () => page.locator("#reportSheet").evaluate((e) => e.outerHTML), `${code} 報工頁`)); await page.evaluate(() => closeReport()); }
    await page.evaluate(() => switchView("batchMill")); await page.waitForTimeout(1500); const batch = await page.locator("#batchMillView").innerHTML(); assert.match(batch, /DEMO-2612-030/); out.push(batch); await page.evaluate(() => switchView("dashboard"));
    await page.evaluate(() => machtileStationCmdOpen("stop", "B03")); await page.waitForTimeout(700); out.push(await cmdSheet(page).evaluate((e) => e.outerHTML)); await confirmCmd(page).click(); await page.waitForTimeout(700); out.push(JSON.stringify(be.commands().map(({ p_command_uuid, ...c }) => c))); return out; };
  const before = await run({ base: BASE, flag: null }), now = await run({}); assert.equal(now.length, before.length); assert.ok(now.length > 6 && [...now, ...before].every(Boolean), "兩邊都要有東西"); now.forEach((v, i) => assert.equal(lines(v, before[i]), "", `第 ${i} 項`)); assert.match(now.at(-1), /DEMO-2612-030/);
});

async function hold(page, done, ms = 40000) { const at = Date.now(); while (Date.now() - at < ms) { if (await done()) return; const b = page.locator('[data-station-report-confirm="B01"]').first(); if (await b.isVisible().catch(() => false)) { await b.dispatchEvent("pointerdown", { button: 0, pointerId: 1, isPrimary: true }); await page.waitForTimeout(1300); await b.dispatchEvent("pointerup", { button: 0, pointerId: 1 }).catch(() => {}); } await page.waitForTimeout(250); } throw new Error("完工送不出去"); }

// ---------------- 拿掉防護要會紅 ----------------
const swap = (from, to) => (src) => { assert.equal(src.split(from).length, 2, `找不到要拿掉的防護：${from.slice(0, 60)}`); return src.replace(from, () => to); };
const MUTATIONS = [
  ["綁單：清單改用位置而不是工序", "l2", swap('const order = machtileHmcAllOrderCandidates(code).find((item) => machtileHmcAllOrderKey(item) === key);', 'const order = machtileHmcAllOrderCandidates(code)[0];')],
  ["綁單：離開機台不檢查", "e2", swap('if (row.left || await machtileStickyStepLeft(row.hmcOrder)) {', 'if (false) {')],
  ["去重：拿掉同時只進一次", "g ", swap('if (st.entering || st.submitting) return;\n  if (machtileHmcMachineReportBusy(st.machineCode)) { showToast(machtileTranslate("station_report_busy_feedback")); return; }', '')],
  ["重複計數：送出前不重讀基準", "e3", swap('if (row.done !== expected.done || row.fail !== expected.fail) return', 'if (false) return')],
  ["重試同編號：重送換新編號", "d1", swap('await machtileStationReportSendFinal(code, args, { order: row.hmcOrder, autoCloseEligible: false });', 'await machtileStationReportSendFinal(code, { ...args, p_command_uuid: crypto.randomUUID() }, { order: row.hmcOrder, autoCloseEligible: false });')],
  ["正式送出唯一出口不先保存", "d7", swap('  try { machtileHmcPendingBeforeFinalSend(code, args, finalOrder, row); }', '  try { /* mutation: skip pending save */ }')],
  ["重新整理不還原結果不明", "d5", swap('  const pendingRows = machtileHmcPendingRestore(key);', '  const pendingRows = [];')],
  ["自動查詢改回並行", "d8", swap('      for (const row of pendingRows) {\n          if (resolveSeq !== st.resolveSeq || !st.open || st.machineCode !== key) break;\n          await machtileHmcResolveRow(key, row, { auto: true, resolveSeq });\n        }', '      await Promise.all(pendingRows.map((row) => machtileHmcResolveRow(key, row, { auto: true, resolveSeq })));')],
  ["空白送出人仍可正式送出", "d9", swap('  if (!senderAppUserId) throw new Error(machtileHmcText("sender_missing"));', '  /* mutation: allow missing sender */')],
  ["applied 換人仍做後續", "r1", swap('sender && current && sender === current && sameWorkDate && stillHere', 'sameWorkDate && stillHere')],
  ["一般報工也叫人按完工", "r6", swap('} else if (saved.singleReport?.reportType === "finish") {', "} else {")],
  ["applied 隔天仍做後續", "r2", swap('sender && current && sender === current && sameWorkDate && stillHere', 'sender && current && sender === current && stillHere')],
  ["applied 換單仍做後續", "r3", swap('sender && current && sender === current && sameWorkDate && stillHere', 'sender && current && sender === current && sameWorkDate')],
  ["applied 空白送出人仍做後續", "r4", swap('sender && current && sender === current && sameWorkDate && stillHere', 'sameWorkDate && stillHere')],
  ["applied 同人同日同單不再做後續", "r5", swap('if (sender && current && sender === current && sameWorkDate && stillHere) {', 'if (false) {')],
  ["短交改停工仍找舊按鈕", "k3", swap('  if (machtileHmcAllOrdersEnabled(machine) && order) {', '  if (false) {')],
  ["精簡交換盤不顯示未歸入數量", "v4", swap('return `${machtileHmcStripMarkup(machine, model)}${machtileHmcNoOrderQtyMarkup(machine)}`;', 'return machtileHmcStripMarkup(machine, model);')],
  ["接單後重試又接一次", "n 接單", swap('      if (sheet.hmcClaim?.claimed) {\n', '      if (sheet.hmcClaim?.claimed) { Object.assign(sheet.hmcClaim, { claimed: false, ready: false });\n')],
  ["接單結果不明不先查", "n3", swap('if (claim.uncertain && !claim.claimed) {', 'if (false) {')],
  ["補報：對到卡片上的別張", "q2", swap('machtileHmcAllOrderCandidates(item.machineCode).find((row) => String(row.processId) === String(item.snap.processId))', 'Object.assign(machtileHmcAllOrderCandidates(item.machineCode)[0], { processId: item.snap.processId })')],
  ["補報：忽略已經報過的數（重複計數）", "q 開工", swap('    const reportedBaseline = machtileStartBackfillBaseline(totals, item.machineCode);\n    if (reportedBaseline >=', '    const reportedBaseline = 0;\n    if (reportedBaseline >=')],
];

await launch();
const args = process.argv.slice(2), mutate = args.includes("--mutate"), only = args.filter((a) => a !== "--mutate").join(" ");
const run = async (fn) => { problems.length = 0; try { await fn(); assert.deepEqual(problems, [], "沒有頁面錯誤、沒有外連"); } finally { await Promise.all(opened.splice(0).map((s) => s.close().catch(() => {}))); } };
let pass = 0; const failed = [];
if (mutate) {
  for (const [name, test, patch] of MUTATIONS.filter((m) => m[0].includes(only))) {
    const target = tests.find((x) => x.name.startsWith(test)); assert.ok(target, test); let red = ""; mutation = patch;
    try { await run(target.fn); } catch (error) { red = String(error.message).split("\n")[0]; }
    if (red && !/找不到要拿掉的防護/.test(red)) { pass += 1; console.log(`RED-OK ${name} → 「${target.name.slice(0, 24)}」紅：${red.slice(0, 120)}`); } else { failed.push(name); console.log(`NOT-RED ${name} ${red}`); }
  }
} else {
  for (const { name, fn } of tests.filter((x) => x.name.includes(only))) {
    try { await run(fn); pass += 1; console.log(`PASS ${name}`); } catch (error) { failed.push(name); console.log(`FAIL ${name}\n     ${String(error.stack || error).split("\n").slice(0, 14).join("\n     ")}`); }
  }
}
console.log(`${failed.length ? "FAILED" : "HMC_ALL_ORDERS_PASS"} ${pass} 過／${failed.length} 失敗${failed.length ? `：${failed.join("、")}` : ""}`);
process.exit(failed.length ? 1 : 0);
