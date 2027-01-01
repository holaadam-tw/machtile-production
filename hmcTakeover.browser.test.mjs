// L-180：B03–B07 停工後，別台在「開工」清單直接接手。真 config.js＋有狀態假後端（停工、接手照雲端快照 2026-12-12 的規則擋）。
// 跑法：node hmcTakeover.browser.test.mjs [名稱開頭]；--mutate＝逐一拿掉防護要會紅；--shots＝只拍截圖
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { appDir, cardOf, id, launch, makeBackend, open as rawOpen, openAction, openReportPage, pid, problems, rowOf, sheet, squash, until } from "./hmcAllOrdersFixture.mjs";

const B = ["B03", "B04", "B05", "B06", "B07"], A = ["A01", "A02", "A03", "A04", "A05"], ALL_HMC = ["B01", "B02", ...B];
const BASE = process.env.MACHTILE_L180_BASE || "5b3ef3a8ebe897551bd3c0b71b977a275d4c656d";
const W = (n) => `DEMO-2612-${String(n).padStart(4, "0")}`;
// 不良分兩格：正式設定是開。兩種畫面都要跑：預設＝開；MACHTILE_TEST_KINDS=off＝舊的一格。
const KINDS = process.env.MACHTILE_TEST_KINDS !== "off";
let mutation = null;
const opened = [];
const start = async (be, { cfg = {}, ...options } = {}) => {
  be.kinds = KINDS;   // 雲端有給「已報不良裡幾件未加工」；沒給時畫面會擋住不送（defectKinds 測試另外驗）
  const value = await rawOpen(be, { flag: ALL_HMC, dailyStartFlag: B, ...(mutation ? { patch: mutation } : {}), ...options, cfg: { takeoverMachines: [...A, ...B], reportDefectKindsEnabled: KINDS, ...cfg } });
  opened.push(value);
  await value.page.waitForFunction(() => machtileTakeover.availability !== "probing" && machtileDeferredLoadsSettled === true);
  return value;
};
const tests = [];
const t = (name, fn) => tests.push({ name, fn });

// 停工／接手的雲端規則。be.auto＝工廠馬上套用；false＝先壓著，等 be.settle()
function backend(options) {
  const be = makeBackend(options); let seq = 0;
  Object.assign(be, { notes: [], stops: [], takes: [], auto: true, candidates: null, eligible: () => true, stopResult: null, takeResult: null, holdNotes: null });
  const stamp = () => new Date(be.clock()).toISOString();
  const bad = (message) => ({ status: 400, body: { code: "P0001", message, details: null, hint: null } });
  const order = (wo, sn) => be.live().find((o) => o.wo === wo && o.sn === Number(sn));
  const busy = (code) => [...be.cmds.values()].some((c) => c.machine_code === code && ["pending", "claimed"].includes(c.status));
  be.stopNote = (wo, extra = {}) => {
    const o = be.of(wo);
    const note = { id: id(5000 + (seq += 1)), order_no: wo, index_sn: o.sn, part_no: o.partNo, source_machine: o.machine, reason_code: "OTHER", allow_takeover: true, note: "", good_qty: 0, fail_qty: 0,
      stopped_by_name: "展示作業員", stopped_at: new Date(be.clock() - 600000).toISOString(), status: "stopped", ...extra };
    be.notes.push(note);
    if (o.machine === note.source_machine && !extra.status) o.status = "paused";
    return note;
  };
  be.settle = (reject = null) => {
    for (const row of be.cmds.values()) {
      if (!row.l180 || row.status !== "pending") continue;
      const code = reject || (row.command_type === "stop_report" ? be.stopResult?.(row) : be.takeResult?.(row));
      if (code) { Object.assign(row, { status: "rejected", reject_code: code, reject_message: "" }); continue; }
      const o = order(row.expected_order_no, row.expected_index_sn);
      Object.assign(row, { status: "applied", applied_at: stamp() });
      if (row.command_type === "stop_report") {
        Object.assign(o, { status: "paused", reported: o.reported + row.l180.p_good_qty, fail: o.fail + row.l180.p_fail_qty });
        be.stopNote(o.wo, { id: row.command_uuid, reason_code: row.l180.p_stop_reason_code, allow_takeover: row.l180.p_allow_takeover, good_qty: row.l180.p_good_qty, fail_qty: row.l180.p_fail_qty, stopped_at: row.requested_at });
      } else {
        Object.assign(be.notes.find((n) => n.id === row.l180.p_stop_note_id), { status: "taken", taken_by_machine: row.machine_code, taken_by_name: "接手的人", taken_at: stamp() });
        Object.assign(o, { machine: row.machine_code, status: "pending", mii: `${o.mii}-T` });   // 已報數、第一次開工時間都留著
      }
    }
  };
  const command = (type, body, wo, sn) => {
    const row = { id: id(9000 + be.cmds.size), command_uuid: body.p_command_uuid, command_type: type, machine_code: body.p_machine_code, expected_order_no: wo, expected_index_sn: Number(sn), status: "pending",
      requested_at: stamp(), claimed_at: null, applied_at: null, reject_code: null, reject_message: null, legacy_snapshot: {}, l180: body };
    be.cmds.set(body.p_command_uuid, row); return row;
  };
  be.hooks.any = async (p, body, q) => {
    if (p === "/rpc/takeover_candidates") {
      const custom = await be.candidates?.(body.p_machine_code); if (custom) return custom;
      return { body: be.notes.filter((n) => n.status === "stopped" && (n.source_machine === body.p_machine_code || (n.allow_takeover && be.eligible(body.p_machine_code, n)))) };
    }
    if (p === "/station_stop_notes") {
      if (be.holdNotes) await be.holdNotes;
      const by = (status, at) => be.notes.filter((n) => n.status === status).sort((a, b) => Date.parse(b[at]) - Date.parse(a[at]));
      return { body: q.includes("status=eq.taken") ? by("taken", "taken_at") : by("stopped", "stopped_at") };
    }
    if (p === "/rpc/machtile_submit_stop_report") {
      be.stops.push(body);
      if (!body.p_expected_simulation_id) return bad("SIMULATION_ID_REQUIRED");
      return busy(body.p_machine_code) ? bad("MACHINE_COMMAND_IN_FLIGHT") : { body: command("stop_report", body, body.p_order_no, body.p_index_sn) };
    }
    if (p === "/rpc/machtile_submit_takeover") {
      be.takes.push(body);
      const custom = await be.takeHook?.(body); if (custom) return custom;
      const note = be.notes.find((n) => n.id === body.p_stop_note_id);
      if (!note) return bad("STOP_NOTE_NOT_FOUND");
      if (note.status !== "stopped") return bad("STOP_NOTE_NOT_STOPPED");
      if (!be.eligible(body.p_machine_code, note)) return bad("MACHINE_NOT_ELIGIBLE");
      if (busy(body.p_machine_code)) return bad("ALREADY_CLAIMED");
      return { body: command("takeover", body, note.order_no, note.index_sn) };
    }
    if (p === "/station_commands" && be.auto) be.settle();
    return null;
  };
  // 今天早上每張都開過工（APP 有今日開工紀錄）：接手後不可以因為原機台開過工就當成這台開過
  for (const o of be.live().filter((x) => B.includes(x.machine))) be.today.push({ id: `l180-${o.n}`, process_id: pid(o), report_type: "dailyStart", completed_qty: o.reported, report_payload: { machine_qty: o.reported }, created_at: be.now(), ended_at: be.now() });
  return be;
}
const form = (page) => page.locator("#machtileTakeoverSheet");
const cmd = (page) => page.locator("#machtileStationCmdSheet");
const pick = (page, wo) => page.locator(`[data-hmcall-pick-row="${wo}"] [data-hmcall-pick]`);
const cand = (page, wo) => page.locator(`[data-hmcall-takeover-row="${wo}"] [data-hmcall-takeover]`);
const inGroup = (page, group, wo) => sheet(page).locator(`[data-hmcall-${group}] [data-hmcall-pick-row="${wo}"]`);
const watchToasts = (page) => page.evaluate(() => { window.__toasts = []; const old = window.showToast; window.showToast = (text, ...rest) => { window.__toasts.push(String(text)); return old(text, ...rest); }; });
const toasts = (page) => page.evaluate(() => (window.__toasts || []).join("\n"));
const closeList = (page) => page.evaluate(() => { if (machtileHmcAllOrdersState.open) machtileHmcAllOrdersClose(); });
const onMachine = (page, code, wo) => page.waitForFunction(([c, w]) => machtileHmcAllOrderCandidates(c).some((o) => o.id === w), [code, wo]);
const reload = async (page) => {
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => document.querySelectorAll("#workOrderGrid article.machine-tile-card").length > 0 && typeof machtileTakeover !== "undefined" && machtileTakeover.availability === "ready" && machtileDeferredLoadsSettled === true, null, { timeout: 60000 });
  await page.waitForTimeout(600);
};
const openStop = async (page, wo, code = "B03") => { await openAction(page, "stop", code); if (await sheet(page).isVisible()) await pick(page, wo).click(); await form(page).locator("[data-takeover-stop-order]").waitFor(); };
const fillStop = async (page, { total, bad = 0, allow = "yes" }) => {
  const f = form(page); await f.locator("[data-takeover-good]").fill(String(total)); if (await f.locator("[data-defect-kinds]").count()) { if (bad) await f.locator('[data-dk-field="processed"]').fill(String(bad)); } else await f.locator("[data-takeover-fail]").fill(String(bad));
  await f.locator('[data-takeover-reason="RUSH_ORDER"]').click(); await f.locator(`[data-takeover-allow="${allow}"]`).click();
};
const pickReason = (page, value) => form(page).locator("[data-dk-field=\"reasonProcessed\"], [data-takeover-fail-reason]").first().selectOption(value);
const send = (page) => form(page).locator("[data-takeover-stop-confirm]").click();
const openStart = async (page, code = "B06") => { await openAction(page, "start", code); await page.waitForFunction(() => !["loading", "idle"].includes(machtileHmcTakeoverState.status)); await page.waitForTimeout(150); };
const stopArgs = (b) => [b.p_machine_code, b.p_order_no, b.p_index_sn, b.p_part_no, b.p_manufacture_ii_id, b.p_expected_simulation_id, b.p_good_qty, b.p_fail_qty, b.p_allow_takeover];
const orderArgs = (be, wo, good, bad, allow = true) => { const o = be.of(wo); return [o.machine, o.wo, o.sn, o.partNo, o.mii, o.sim, good, bad, allow]; };

t("a 一台兩張停第二張：單號、道次、simulation、數量都是第二張；第一張不變", async () => {
  const be = backend(); const { page } = await start(be); const want = orderArgs(be, W(302), 5, 0);
  assert.notEqual(await page.evaluate(() => machtileCardOrderForMachine("B03").id), W(302), "測試前提：第二張不是卡片代表單");
  await openStop(page, W(302)); const text = squash(await form(page).innerText()); assert.match(text, /B03 · DEMO-2612-0302/); assert.match(text, /系統已報 20 件/); assert.doesNotMatch(text, /0301/);
  await fillStop(page, { total: 25 }); await send(page); await until(() => be.stops.length === 1, "送出停工");
  assert.deepEqual(stopArgs(be.stops[0]), want); await page.waitForTimeout(200); assert.equal(await sheet(page).isVisible(), false, "送出後點名清單收起來");
  await until(() => be.of(W(302)).status === "paused", "工廠套用"); assert.deepEqual([be.of(W(301)).status, be.of(W(301)).reported, be.of(W(302)).reported], ["running", 10, 25]);
  await page.waitForFunction(() => machtileHmcOrdersByPhase("B03").stopped.length === 1);
  assert.deepEqual(await page.evaluate(() => { const p = machtileHmcOrdersByPhase("B03"); return [p.running.map((o) => o.id), p.stopped.map((o) => o.id)]; }), [[W(301)], [W(302)]]);
  assert.equal(be.commands("stop").length, 0, "沒有另外送一般停工");
});
t("a2 連停兩張：第一張停好正在整包重讀時，第二張一樣是填數量的停工表單", async () => {
  const be = backend(); const { page } = await start(be); await openStop(page, W(302)); await fillStop(page, { total: 25 });
  let release; be.holdNotes = new Promise((r) => { release = r; }); await send(page); await page.waitForFunction(() => machtileTakeover.availability === "probing");
  await openAction(page, "stop", "B03"); if (await sheet(page).isVisible()) await pick(page, W(301)).click();
  await page.waitForTimeout(500); assert.equal(await cmd(page).count(), 0, "不可掉回一般暫停"); assert.match(await form(page).innerText(), /0301/);
  release(); be.holdNotes = null; await fillStop(page, { total: 12 }); await send(page); await until(() => be.stops.length === 2, "第二張"); assert.deepEqual(stopArgs(be.stops[1]), orderArgs(be, W(301), 2, 0));
});
t("b 停工表單開著時那張被移走：不送", async () => {
  const be = backend(); const { page } = await start(be); await openStop(page, W(302)); await fillStop(page, { total: 25 }); be.of(W(302)).machine = "B04"; await send(page); await page.waitForTimeout(900);
  assert.equal(be.stops.length, 0); assert.match(await form(page).locator("[data-takeover-error]").innerText(), /不在/);
});
t("b2 停工表單開著時那張被別台停掉：不送", async () => {
  const be = backend(); const { page } = await start(be); await openStop(page, W(302)); await fillStop(page, { total: 25 }); be.of(W(302)).status = "paused"; await send(page); await page.waitForTimeout(900);
  assert.equal(be.stops.length, 0); assert.match(await form(page).locator("[data-takeover-error]").innerText(), /狀態剛剛變了/);
});
t("b3 按下確認、還在核對時按取消：不送；停工連按兩下只送一筆", async () => {
  const be = backend(); const { page } = await start(be); await openStop(page, W(302)); await fillStop(page, { total: 25 });
  let release, checks = 0; const wait = new Promise((r) => { release = r; }), base = be.hooks.any;
  be.hooks.any = async (p, body, q) => { if (p === "/work_order_processes" && q.includes(`id=eq.${pid(be.of(W(302)))}`) && q.includes("work_orders!inner(status)")) { checks += 1; await wait; } return base(p, body, q); };
  await send(page); await until(() => checks === 1, "核對中"); await form(page).locator("[data-takeover-close]").click(); release(); await page.waitForTimeout(700); assert.equal(be.stops.length, 0); assert.equal(await form(page).count(), 0);
  be.hooks.any = base; await closeList(page); await openStop(page, W(302)); await fillStop(page, { total: 25 });
  await form(page).evaluate((e) => { e.querySelector("[data-takeover-stop-confirm]").click(); e.querySelector("[data-takeover-stop-confirm]")?.click(); });
  await until(() => be.stops.length > 0, "送出"); await page.waitForTimeout(700); assert.equal(be.stops.length, 1);
});
t("c 工廠說可能重複：重開的還是那一張、數量保留，確定後換新編號帶確認碼", async () => {
  const be = backend(); be.stopResult = (row) => (row.l180.p_acks ? null : "DUPLICATE_SUSPECTED"); const { page } = await start(be); await openStop(page, W(302)); await fillStop(page, { total: 25 }); await send(page);
  const again = form(page).locator("[data-takeover-dup-confirm]"); await again.waitFor(); assert.match(await form(page).innerText(), /DEMO-2612-0302/); assert.equal(await form(page).locator("[data-takeover-good]").inputValue(), "25");
  const want = orderArgs(be, W(302), 5, 0); await again.click(); await until(() => be.stops.length === 2, "再次確認");
  assert.deepEqual(stopArgs(be.stops[1]), want); assert.deepEqual(be.stops[1].p_acks, ["DUPLICATE_SUSPECTED"]); assert.notEqual(be.stops[1].p_command_uuid, be.stops[0].p_command_uuid);
  await until(() => be.of(W(302)).status === "paused", "套用"); assert.equal(be.of(W(301)).status, "running");
});
t("c2 送出後重新整理、工廠才退回：表單重開在那一張（重讀已報數），不是代表單", async () => {
  for (const code of ["DUPLICATE_SUSPECTED", "ORDER_CHANGED_DURING_APPLY"]) {
    const be = backend(); be.auto = false; const { page } = await start(be); await openStop(page, W(302)); await fillStop(page, { total: 25 }); await send(page); await until(() => be.stops.length === 1, "送出"); await page.waitForTimeout(300);
    await reload(page); await watchToasts(page); be.settle(code); await form(page).locator("[data-takeover-stop-order]").waitFor(); await page.waitForTimeout(300); const text = squash(await form(page).innerText());
    assert.match(text, /DEMO-2612-0302/, code); assert.match(text, /系統已報 20 件/); assert.equal(await form(page).locator("[data-takeover-good]").inputValue(), ""); assert.match(await toasts(page), /DEMO-2612-0302/); assert.doesNotMatch(text, /舊 MES/);
  }
});
t("c3 送出後重新整理、退回時那張已經不在這台：只說原因，不開別張的表單", async () => {
  const be = backend(); be.auto = false; const { page } = await start(be); await openStop(page, W(302)); await fillStop(page, { total: 25 }); await send(page); await until(() => be.stops.length === 1, "送出"); await page.waitForTimeout(300);
  be.of(W(302)).off = true; await reload(page); await watchToasts(page); be.settle("ORDER_MISMATCH"); await page.waitForFunction(() => window.__toasts.some((x) => x.includes("0302"))); await page.waitForTimeout(500);
  assert.equal(await form(page).count(), 0); assert.equal(await cmd(page).count(), 0);
});
t("d 改用一般暫停（沒有排程資料、工廠沒開接手）：停的還是那一張", async () => {
  const be = backend(); be.of(W(302)).sim = null; const { page } = await start(be); await openStop(page, W(302)); await form(page).locator("[data-takeover-legacy-stop]").click();
  const ok = cmd(page).locator("[data-station-cmd-confirm]:not([disabled])"); await ok.waitFor(); assert.match(await cmd(page).innerText(), /DEMO-2612-0302/); await ok.click(); await until(() => be.commands("stop").length === 1, "一般暫停");
  assert.deepEqual(be.commands("stop").map((c) => [c.p_machine_code, c.p_expected_order_no]), [["B03", W(302)]]); assert.equal(be.of(W(301)).status, "running");
  const off = backend(); off.stopResult = () => "TAKEOVER_DISABLED"; const two = await start(off); await openStop(two.page, W(302)); await fillStop(two.page, { total: 25 }); await send(two.page); await cmd(two.page).waitFor(); assert.match(await cmd(two.page).innerText(), /DEMO-2612-0302/);
});
t("e 整條路：B03 停第二張→B06 接手→出現在加新單（還沒開工、不能報工）→按開工；重新整理後一樣", async () => {
  const be = backend(); const { page, dialogs } = await start(be); await watchToasts(page); await openStop(page, W(302)); await fillStop(page, { total: 25 }); await send(page); await until(() => be.notes.length === 1, "停工套用"); await page.waitForTimeout(1500);
  await openStart(page); const row = squash(await page.locator(`[data-hmcall-takeover-row="${W(302)}"]`).innerText());
  for (const want of [/展示件乙 ?B03 停工/, /QA-B03-2 ?第 1 道 銑床加工/, /已報 25 \/ 工單量 100 ?25%/, /已做 25／剩下 75/, /換做急單/]) assert.match(row, want);
  await cand(page, W(302)).click(); await until(() => be.takes.length === 1, "送出接手"); assert.deepEqual(be.takes.map((x) => [x.p_machine_code, x.p_stop_note_id]), [["B06", be.notes[0].id]]); assert.ok(dialogs.some((x) => /從 B03 接手 DEMO-2612-0302/.test(x)));
  await onMachine(page, "B06", W(302)); assert.match(await toasts(page), /B06 已接手 DEMO-2612-0302：還沒開工/); assert.doesNotMatch(await toasts(page), /舊 MES/);
  const check = async (label) => {
    await closeList(page); const card = await cardOf(page, "B06").evaluate((e, wo) => [...e.querySelectorAll("*")].filter((x) => x.textContent.includes(wo) && x.textContent.includes("還沒開工") && !x.textContent.includes("0601")).map((x) => x.textContent).join("|"), W(302));
    assert.match(card, /還沒開工/, `${label}：卡片那一張`); assert.doesNotMatch(card, /今日已開工/, `${label}：原機台早上的開工不可寫成這台的`);
    await closeList(page); await openStart(page);
    assert.equal(await inGroup(page, "attached", W(302)).count(), 1, `${label}：在加新單`); assert.equal(await inGroup(page, "continue", W(302)).count(), 0, label);
    assert.equal(await inGroup(page, "attached", W(302)).locator("[data-hmcall-action-check]").isEnabled(), true, `${label}：可以勾`); assert.equal(await cand(page, W(302)).count(), 0, `${label}：不再列在可接手`);
    await closeList(page); await openReportPage(page, "B06"); assert.equal(await rowOf(page, W(302)).count(), 0, `${label}：還沒開工不列進報工`); await closeList(page);
  };
  await check("接手後"); await reload(page); await check("重新整理後");
  await openStart(page); await inGroup(page, "attached", W(302)).locator("[data-hmcall-action-check]").check(); await sheet(page).locator("[data-hmcall-action-submit]").click(); await until(() => be.commands("start").length === 1, "開工");
  assert.deepEqual(be.commands("start").map((c) => [c.p_machine_code, c.p_expected_order_no]), [["B06", W(302)]]); await page.waitForFunction(() => machtileHmcAllOrdersState.batch?.done === true); await closeList(page);
  const running = () => page.evaluate((wo) => machtileHmcOrdersByPhase("B06").running.some((o) => o.id === wo), W(302));
  await until(running, "開工後變做中"); await reload(page); assert.equal(await running(), true); await openReportPage(page, "B06"); assert.equal(await rowOf(page, W(302)).count(), 1, "開工後才列進報工");
  assert.equal(await page.locator("[data-hmcall-taken-notice]").count(), 0);
});
t("f 接手連按：只送一筆（掛錯單提醒開、關都一樣）；送出中按鈕鎖住", async () => {
  for (const wrongOrderHintEnabled of [true, false]) {
    const be = backend(); be.auto = false; be.stopNote(W(302)); const { page } = await start(be, { cfg: { wrongOrderHintEnabled } }); await openStart(page);
    let release; const wait = new Promise((r) => { release = r; }); be.takeHook = () => wait.then(() => null);
    await page.evaluate((wo) => { const press = () => document.querySelector(`[data-hmcall-takeover-row="${wo}"] [data-hmcall-takeover]`).click(); press(); press(); }, W(302));
    await until(() => be.takes.length > 0, "送出"); assert.equal(await cand(page, W(302)).isDisabled(), true); assert.equal(await cand(page, W(302)).innerText(), "傳送中…"); await page.waitForTimeout(400); release();
    await page.waitForFunction(() => machtileStationCmd.pending.B06?.commandType === "takeover"); await page.waitForTimeout(300);
    assert.equal(be.takes.length, 1, `提醒 ${wrongOrderHintEnabled}`); assert.equal(await sheet(page).isVisible(), false);
    // 已有在途指令：清單還看得到，但不能再按
    await openStart(page); assert.match(await sheet(page).locator("[data-hmcall-block]").innerText(), /DEMO-2612-0302/); assert.equal(await cand(page, W(302)).isDisabled(), true);
    assert.match(squash(await cardOf(page, "B06").locator("[data-station-cmd-status]").innerText()), /^接手：/);
  }
});
t("f2 確認視窗按取消：不送、按鈕放開", async () => {
  const be = backend(); be.stopNote(W(302)); const { page } = await start(be); page.answer = false; await openStart(page); await cand(page, W(302)).click(); await page.waitForTimeout(500);
  assert.equal(be.takes.length, 0); assert.equal(await cand(page, W(302)).isEnabled(), true); assert.equal(await cand(page, W(302)).innerText(), "接手");
});
t("g 雲端不收：白話說明、不露代碼、重讀清單、可以再按", async () => {
  for (const [code, want] of [["ALREADY_CLAIMED", /已經有人在接手/], ["MACHINE_NOT_ELIGIBLE", /不在這張單的可做機台名單/], ["STOP_NOTE_NOT_STOPPED", /剛被別台接走/], ["STOP_REPORT_NOT_APPLIED", /還在等工廠確認/], ["TAKEOVER_NOT_ALLOWED", /不允許別台接手/]]) {
    const be = backend(); const note = be.stopNote(W(302)); const { page } = await start(be); await watchToasts(page); await openStart(page);
    const reads = () => be.requests.filter((x) => x.includes("/rpc/takeover_candidates")).length, before = reads();
    be.takeHook = () => { if (code === "STOP_NOTE_NOT_STOPPED") note.status = "taken"; return { status: 400, body: { code: "P0001", message: code, details: null, hint: null } }; };
    await cand(page, W(302)).click(); await until(() => reads() > before, "重讀清單"); await page.waitForTimeout(400); const text = await toasts(page);
    assert.match(text, want, code); assert.doesNotMatch(text, /[A-Z]+_[A-Z]+|P0001/, code); assert.equal(be.takes.length, 1); assert.equal(await page.evaluate(() => machtileStationCmd.pending.B06 || null), null);
    if (code === "STOP_NOTE_NOT_STOPPED") assert.match(await sheet(page).locator("[data-hmcall-takeover-list]").innerText(), /目前沒有可接手/); else assert.equal(await cand(page, W(302)).isEnabled(), true);
  }
});
t("g2 工廠退回接手：卡片寫沒有接手和原因、不寫舊 MES；單還在原機台", async () => {
  const be = backend(); be.takeResult = () => "ALREADY_TAKEN"; be.stopNote(W(302)); const { page } = await start(be); await openStart(page); await cand(page, W(302)).click(); await page.waitForFunction(() => machtileStationCmd.lastResult.B06);
  const line = squash(await cardOf(page, "B06").locator("[data-station-cmd-status]").innerText()); assert.match(line, /沒有接手 DEMO-2612-0302：此工單已被其他機台接手/); assert.doesNotMatch(line, /舊 MES/);
  assert.equal(await page.evaluate((wo) => machtileHmcAllOrderCandidates("B06").some((o) => o.id === wo), W(302)), false);
});
t("g3 送出時斷線：不重送、不出「重送」鈕，查到結果照樣接上", async () => {
  const be = backend(); be.auto = false; be.stopNote(W(302)); const { page } = await start(be); await openStart(page); const base = be.hooks.any;
  be.hooks.any = async (p, body, q) => { const out = await base(p, body, q); return p === "/rpc/machtile_submit_takeover" ? { abort: true } : out; };
  await cand(page, W(302)).click(); await page.waitForFunction(() => machtileStationCmd.pending.B06); assert.equal(await page.evaluate(() => machtileStationCmd.pending.B06.unconfirmed), true); assert.equal(await cardOf(page, "B06").locator("[data-station-cmd-retry]").count(), 0);
  be.settle(); await onMachine(page, "B06", W(302)); assert.equal(be.takes.length, 1);
});
t("h 清單狀態：讀取中、讀不到、沒有；這台自己停的、原機台又開工的、不允許的都不列", async () => {
  const be = backend(); const { page } = await start(be); const list = () => sheet(page).locator("[data-hmcall-takeover-list]").innerText(); let release;
  be.candidates = () => new Promise((r) => { release = () => r({ body: [] }); }); await openAction(page, "start", "B06"); assert.match(await list(), /讀取中/); release(); await page.waitForFunction(() => machtileHmcTakeoverState.status === "ready"); await page.waitForTimeout(100); assert.match(await list(), /目前沒有可接手/);
  be.candidates = () => ({ status: 500, body: { message: "simulated" } }); await closeList(page); await openStart(page); assert.match(await list(), /讀不到可接手的單/); assert.equal(await sheet(page).locator("[data-hmcall-attached]").count(), 1, "其他區照常");
  be.candidates = null; be.stopNote(W(601)); be.stopNote(W(301), { allow_takeover: false }); be.stopNote(W(302)); be.stopNote(W(401)); be.of(W(401)).status = "running";
  be.history.push({ machine_code: "B04", command_type: "start", status: "applied", expected_order_no: W(401), expected_index_sn: 1, applied_at: be.now() });
  await closeList(page); await reload(page); await openStart(page); assert.deepEqual(await sheet(page).locator("[data-hmcall-takeover-row]").evaluateAll((e) => e.map((x) => x.dataset.hmcallTakeoverRow)), [W(302)]);
});
t("h2 清單還沒讀回來就換看別台：不會出現別台的名單", async () => {
  const be = backend(); be.stopNote(W(302)); be.eligible = (code) => code === "B06"; const { page } = await start(be); let release; be.candidates = (code) => (code === "B06" ? new Promise((r) => { release = () => r(null); }) : null);
  await openAction(page, "start", "B06"); await closeList(page); await openStart(page, "B05"); release(); await page.waitForTimeout(500); await page.evaluate(() => machtileRenderHmcAllOrders()); assert.equal(await cand(page, W(302)).count(), 0); assert.match(await sheet(page).locator("[data-hmcall-takeover-list]").innerText(), /目前沒有可接手/);
});
t("i 接手送出後重新整理，工廠才套用：單照樣出現在加新單", async () => {
  const be = backend(); be.auto = false; be.stopNote(W(302)); const { page } = await start(be); await openStart(page); await cand(page, W(302)).click(); await page.waitForFunction(() => machtileStationCmd.pending.B06); await page.waitForTimeout(300); await reload(page); be.settle();
  await onMachine(page, "B06", W(302)); await openStart(page); assert.equal(await inGroup(page, "attached", W(302)).count(), 1);
});
t("i2 又接回原機台：不會誤寫「已由別台接手」，原機台可以開工", async () => {
  const be = backend(); const ago = (ms) => new Date(be.clock() - ms).toISOString();
  be.stopNote(W(302), { status: "taken", taken_by_machine: "B06", taken_by_name: "甲", taken_at: ago(7200000) }); be.stopNote(W(302), { source_machine: "B06", status: "taken", taken_by_machine: "B03", taken_by_name: "乙", taken_at: ago(60000) }); be.of(W(302)).status = "pending"; be.of(W(302)).lastReport = ago(7300000);
  const { page } = await start(be); assert.equal(await page.locator("[data-hmcall-taken-notice]").count(), 0); await openStart(page, "B03"); assert.equal(await inGroup(page, "attached", W(302)).count(), 1);
});
t("k 被別台接走、這台畫面還沒更新：卡片寫出是哪一張、誰接走；另一張不寫", async () => {
  const be = backend(); be.stopNote(W(302), { status: "taken", taken_by_machine: "B06", taken_by_name: "接手的人", taken_at: be.now() }); be.of(W(302)).status = "paused"; const { page } = await start(be);
  const notice = cardOf(page, "B03").locator("[data-hmcall-taken-notice]"); assert.equal(await notice.count(), 1); assert.match(await notice.innerText(), /DEMO-2612-0302 已由 B06 接手（接手的人/);
});
t("k2 完工防呆看的是那一張的停工紀錄，不是這台最後停的那張", async () => {
  const be = backend(); be.stopNote(W(302), { stopped_at: new Date(be.clock() - 3600000).toISOString() }); be.stopNote(W(301), { allow_takeover: false }); const { page } = await start(be);
  assert.deepEqual(await page.evaluate(() => ["DEMO-2612-0301", "DEMO-2612-0302"].map((wo) => machtileCloseShortGuardEntryAllowTakeover("B03", machtileHmcAllOrderCandidates("B03").find((o) => o.id === wo)))), [false, true]);
});
t("m 完工第二張：入口不多一步；送出前的少交防呆選「只停工」→ 停的是同一張", async () => {
  const be = backend(); const { page } = await start(be); await openAction(page, "finish", "B03"); await pick(page, W(302)).click(); await page.locator("#finishSheet.is-open").waitFor();
  assert.equal(await page.locator("#machtileCloseShortGuard").count(), 0, "按完工不可先跳提示"); assert.equal(await page.evaluate(() => selectedOrder.id), W(302));
  await page.evaluate(() => { void machtileCloseShortGuardCheck("B03"); }); await page.locator('[data-close-short-guard-choice="stop"]').click(); await form(page).locator("[data-takeover-stop-order]").waitFor(); assert.match(await form(page).innerText(), /DEMO-2612-0302/);
  await fillStop(page, { total: 25 }); const want = orderArgs(be, W(302), 5, 0); await send(page); await until(() => be.stops.length === 1, "停工"); assert.deepEqual(stopArgs(be.stops[0]), want);
});
t("n 停工送出時斷線：雲端有收到就接上結果、沒收到就不會自己重送；都不出重送鈕、不碰第一張", async () => {
  for (const got of [true, false]) {
    const be = backend(); be.auto = false; const { page } = await start(be); await openStop(page, W(302)); await fillStop(page, { total: 25 }); const base = be.hooks.any; let tries = 0;
    be.hooks.any = async (p, body, q) => { if (p === "/rpc/machtile_submit_stop_report") { tries += 1; if (got) await base(p, body, q); return { abort: true }; } return base(p, body, q); };
    await send(page); await until(() => tries > 0, "送出"); await page.waitForTimeout(1500); assert.equal(new Set(be.stops.map((x) => x.p_command_uuid)).size <= 1, true); assert.equal(await cardOf(page, "B03").locator("[data-station-cmd-retry]").count(), 0);
    if (got) { be.settle(); await page.waitForFunction(() => machtileHmcOrdersByPhase("B03").stopped.length === 1); assert.deepEqual([be.of(W(302)).status, be.of(W(302)).reported], ["paused", 25]); }
    assert.deepEqual([be.of(W(301)).status, be.of(W(301)).reported], ["running", 10]);
  }
});
// L-183 起不良原因選單改成分組、多一行「其他要寫原因」：這兩處不比（defectReasons 測試另外驗），其餘照樣逐字比
const clean = (html) => html.replace(/(<select data-takeover-fail-reason="">)[\s\S]*?(<\/select>)/g, "$1$2").replace(/<span data-takeover-other-note[\s\S]*?<\/span>/g, "").replace(/\s+/g, " ");
const pages = async (options) => {
  const be = backend({ at: "2026-12-17T16:50:00+08:00" }); be.stopNote(W(302)); const { page } = await start(be, options); const out = {};
  for (const code of ["A01", ...ALL_HMC]) out[`卡片 ${code}`] = clean(await cardOf(page, code).evaluate((e) => e.outerHTML));
  for (const code of ALL_HMC) { await openAction(page, "start", code); await page.waitForTimeout(700); out[`開工 ${code}`] = clean(await sheet(page).innerHTML()); await closeList(page); }
  for (const [code, wo] of [["B01", W(102)], ["B03", W(301)]]) {
    await openAction(page, "stop", code); if (await sheet(page).isVisible()) await pick(page, wo).click(); await page.waitForTimeout(900);
    out[`停工 ${code}`] = clean(await page.evaluate(() => `${document.querySelector("#machtileStationCmdSheet")?.outerHTML || ""}|${document.querySelector("#machtileTakeoverSheet")?.outerHTML || ""}`));
    await page.evaluate(() => { machtileStationCmdCloseSheet(); machtileTakeoverClose(); }); await closeList(page);
  }
  await page.evaluate(() => machtileStationCmdOpen("stop", "A01")); await page.waitForTimeout(900); out["停工 A01"] = clean(await page.evaluate(() => document.querySelector("#machtileTakeoverSheet").outerHTML)); await page.evaluate(() => machtileTakeoverClose());
  out["名單讀取次數"] = be.requests.filter((x) => x.includes("/rpc/takeover_candidates")).length; return out;
};
t("j 名單只有 A 機：B03–B07、B01／B02、A01 的卡片、開工、停工畫面都跟 main 逐字相同，也不多讀名單", async () => {
  const cfg = { takeoverMachines: A, reportDefectKindsEnabled: false, cardStepTotalEnabled: false }, before = await pages({ cfg, base: BASE, patch: null }), now = await pages({ cfg });
  for (const key of Object.keys(before)) assert.equal(now[key] === before[key], true, `${key} 要跟 main 一樣`);
  assert.doesNotMatch(now["開工 B06"], /別台停工/);
});
t("j2 名單加了 B03–B07：B01／B02、A01 仍跟 main 逐字相同；B 機才有新區塊", async () => {
  const before = await pages({ cfg: { takeoverMachines: A, reportDefectKindsEnabled: false, cardStepTotalEnabled: false }, base: BASE, patch: null }), now = await pages({ cfg: { reportDefectKindsEnabled: false, cardStepTotalEnabled: false } });
  for (const key of Object.keys(before).filter((x) => /A01|B01|B02/.test(x))) assert.equal(now[key] === before[key], true, `${key} 要跟 main 一樣`);
  assert.match(now["開工 B06"], /別台停工、可以接手的單/); assert.match(now["停工 B03"], /takeover-panel/);
});
t("r 停工有不良：原因分已加工／未加工；選「其他」沒寫原因不送，寫了才送", async () => {
  const be = backend(); be.reasons = ["尺寸不良", "外觀", "刀具崩", "試刀", "材料不良", "前一站做壞", "漏油", "異音", "其他"]; const { page } = await start(be, { cfg: { reportDefectKindsEnabled: false } }); await openStop(page, W(302)); await fillStop(page, { total: 25, bad: 1 });
  await page.waitForFunction(() => /前一站做壞/.test(document.querySelector("[data-takeover-fail-reason]")?.innerHTML || ""), null, { timeout: 5000 });
  const f = form(page), groups = await f.locator("[data-takeover-fail-reason]").evaluate((s) => [...s.children].map((c) => c.tagName === "OPTGROUP" ? [...c.children].map((o) => o.value) : c.value));
  assert.deepEqual(groups, ["", ["尺寸不良", "外觀", "刀具崩", "試刀"], ["材料不良", "前一站做壞"], "其他"]);
  assert.equal(await f.locator("[data-takeover-other-note]").isVisible(), false); await f.locator("[data-takeover-fail-reason]").selectOption("其他"); assert.equal(await f.locator("[data-takeover-other-note]").isVisible(), true);
  const button = f.locator("[data-takeover-stop-confirm]"); if (await button.isEnabled()) await button.click(); await page.waitForTimeout(700); assert.equal(be.stops.length, 0, "沒寫原因不送");
  await f.locator("[data-takeover-note]").fill("夾具壓傷"); await send(page); await until(() => be.stops.length === 1, "寫了就送");
  assert.deepEqual([be.stops[0].p_good_qty, be.stops[0].p_fail_qty, be.stops[0].p_fail_reason_code, be.stops[0].p_stop_note], [4, 1, "其他", "夾具壓傷"]);
});
t("o 停工表單開著時別台平板剛報過這張：不送、換成新的已報數請人重看；再按才送，新增件數照新的算", async () => {
  const be = backend(); const { page } = await start(be); await openStop(page, W(302)); await fillStop(page, { total: 25 });
  const other = be.of(W(302)); other.reported += 3; await send(page); await until(async () => /已報數剛剛變了/.test(await form(page).innerText()), "提示已報數變了");
  const text = squash(await form(page).innerText()); assert.match(text, /20 → 23 件/); assert.match(text, /系統已報 23 件/); assert.match(text, /DEMO-2612-0302/); assert.equal(be.stops.length, 0, "還沒送");
  assert.equal(await form(page).locator("[data-takeover-good]").inputValue(), "25", "填的總數留著"); assert.equal(await form(page).locator("[data-takeover-legacy-stop]").count(), 0, "不引導一般暫停");
  const want = orderArgs(be, W(302), 2, 0); await send(page); await until(() => be.stops.length === 1, "看過再按"); assert.deepEqual(stopArgs(be.stops[0]), want);
});
t("o2 只有已報不良變了也不送；重讀不到、別台報工還在等工廠也不送", async () => {
  const be = backend(); const { page } = await start(be); await openStop(page, W(302)); await fillStop(page, { total: 25 });
  be.of(W(302)).fail += 1; await send(page); await until(async () => /20 → 21 件/.test(await form(page).innerText()), "不良變了"); assert.equal(be.stops.length, 0);
  be.blind = [W(302)]; await send(page); await page.waitForTimeout(900); assert.equal(be.stops.length, 0, "讀不到已報數"); assert.equal(await form(page).locator("[data-takeover-error]").isVisible(), true);
  be.blind = []; const base = be.hooks.any; be.hooks.any = (p, body, q) => (p === "/station_commands" && q.includes("command_type=eq.report") ? { body: [{ command_uuid: id(7777), status: "pending" }] } : base(p, body, q));
  await send(page); await page.waitForTimeout(900); assert.equal(be.stops.length, 0, "別台報工在途"); assert.equal(await form(page).locator("[data-takeover-error]").isVisible(), true);
  be.hooks.any = base; await send(page); await until(() => be.stops.length === 1, "恢復後可以送"); assert.deepEqual(stopArgs(be.stops[0]), orderArgs(be, W(302), 4, 0));
});
t("o3 正在問「不良偏高再確認」時已報數變了：不沿用那次確認，回到可以改數量；再送不帶確認碼", async () => {
  const be = backend(); be.stopResult = (row) => (row.l180.p_acks ? null : "HIGH_FAIL_RATIO"); const { page } = await start(be); await openStop(page, W(302)); await fillStop(page, { total: 23, bad: 1 });
  await pickReason(page, "尺寸不良"); await send(page); const again = form(page).locator("[data-takeover-dup-confirm]"); await again.waitFor();
  be.of(W(302)).reported += 1; await again.click(); await until(async () => /20 → 21 件/.test(await form(page).innerText()), "提示"); assert.equal(be.stops.length, 1); assert.equal(await again.count(), 0);
  assert.equal(await form(page).locator("[data-takeover-good]").getAttribute("readonly"), null); await send(page); await until(() => be.stops.length === 2, "重送"); assert.equal(be.stops[1].p_acks, undefined); assert.deepEqual([be.stops[1].p_good_qty, be.stops[1].p_fail_qty], [1, 1]);
  await again.waitFor(); await again.click(); await until(() => be.stops.length === 3, "確認"); assert.deepEqual(be.stops[2].p_acks, ["HIGH_FAIL_RATIO"]); await until(() => be.of(W(302)).status === "paused", "套用");
});
t("o4 重讀已報數時按取消：不送", async () => {
  const be = backend(); const { page } = await start(be); await openStop(page, W(302)); await fillStop(page, { total: 25 }); let reading = 0, release; const wait = new Promise((r) => { release = r; }), base = be.hooks.any;
  be.hooks.any = async (p, body, q) => { if (p === "/rpc/batch_report_progress" && body.p_process_ids.length === 1) { reading += 1; await wait; } return base(p, body, q); };
  await send(page); await until(() => reading === 1, "重讀中"); await page.evaluate(() => machtileTakeoverClose()); release(); await page.waitForTimeout(900); assert.equal(be.stops.length, 0);
});
t("o5 A 機停工照舊：送出前不多讀、照開表單時的已報數送", async () => {
  const be = backend(); const { page } = await start(be); await page.evaluate(() => machtileTakeoverOpenStop("A01", null)); await form(page).locator("[data-takeover-stop-order]").waitFor(); await fillStop(page, { total: 155 });
  be.of(W(901)).reported += 3; const reads = be.requests.filter((r) => /batch_report_progress/.test(r)).length; await send(page); await until(() => be.stops.length === 1, "A01 停工"); assert.equal(be.stops[0].p_good_qty, 5); assert.equal(be.requests.filter((r) => /batch_report_progress/.test(r)).length, reads);
});
t("p 剛接手、這台還沒有自己的已報列（正式的工序數量欄一律 0）：已報數是 0 或先擋住，不會是原機台的整道數量", async () => {
  const be = backend(), base = be.hooks.any, o = be.of(W(302)), mine = pid(o), moved = () => o.machine === "B06";
  be.hooks.any = async (p, body, q) => {   // 照正式：每張都回一列；剛換到 B06 的那張舊 MES 欄位是空的
    if (moved() && p === "/rpc/batch_report_progress") return { body: be.orders.filter((x) => body.p_process_ids.includes(pid(x))).map((x) => ({ process_id: pid(x), work_order_no: x.wo, machine_code: x.machine, process_order: x.sn, legacy_output: x === o ? null : x.reported, legacy_fail: x === o ? null : x.fail,
      pending_output: 0, pending_fail: 0, pending_count: 0, last_report_at: null, actual_start_at: x.started, legacy_updated_at: null, legacy_snapshot_at: x === o ? null : be.now(), legacy_synced_at: x === o ? null : be.now() })) };
    if (moved() && p === "/work_order_processes" && q.includes("select=id,qty_completed,qty_defect") && q.includes(mine)) return { body: [{ id: mine, qty_completed: 0, qty_defect: 0 }] };
    return base(p, body, q); };
  const { page } = await start(be); await openStop(page, W(302)); await fillStop(page, { total: 25 }); await send(page); await until(() => be.notes.length === 1, "停工套用"); await page.waitForTimeout(1200);
  await openStart(page); await cand(page, W(302)).click(); await onMachine(page, "B06", W(302)); await closeList(page);
  const read = () => page.evaluate(async (wo) => { const order = machtileHmcAllOrderCandidates("B06").find((x) => x.id === wo); try { return (await machtileFreshReportedTotals(order)).goodDone; } catch (error) { return "擋住"; } }, W(302));
  const now = await read(); assert.ok(now === 0 || now === "擋住", `剛接手：${now}`); await reload(page); assert.equal(await read(), 0, "重新整理後");
});
t("l 越南文：開工清單、錯誤提示都有越南文，沒有漏出中文或代號", async () => {
  const be = backend(); be.stopNote(W(302)); const { page } = await start(be, { lang: "vi" }); await openStart(page); const zone = await sheet(page).locator("[data-hmcall-takeover-list]").innerText();
  assert.match(squash(await sheet(page).innerText()), /Đơn máy khác đã dừng/i); assert.match(zone, /Tiếp nhận/); assert.doesNotMatch(zone, /停工|接手|剩下|hmcall_/);
  const missing = await page.evaluate(() => ["orders", "from", "error", "lost", "busy", "not_eligible", "not_allowed", "not_applied", "disabled", "no_right", "done", "done_hint", "failed"].filter((k) => /hmcall_|[\u4e00-\u9fff]|\{\{/.test(machtileHmcText(`takeover_${k}`, { machine: "B04", order: "X" }))));
  assert.deepEqual(missing, []);
});
t("z 正式 config.js：名單有的 B 機才開；B01／B02 永遠不出新區塊", async () => {
  const be = backend(); be.stopNote(W(302)); const value = await rawOpen(be, { liveConfig: true, ...(mutation ? { patch: mutation } : {}) }); opened.push(value); const { page } = value; await page.waitForFunction(() => machtileTakeover.availability === "ready");
  const list = await page.evaluate(() => [...config.takeoverMachines]); for (const code of A) assert.ok(list.includes(code)); for (const code of ["B01", "B02"]) assert.equal(list.includes(code), false);
  for (const code of ["B01", "B06"]) { await openAction(page, "start", code); await page.waitForTimeout(500); assert.equal(await sheet(page).locator("[data-hmcall-takeover-list]").count(), list.includes(code) ? 1 : 0, code); await closeList(page); }
});

const swap = (from, to) => (src) => { assert.equal(src.split(from).length, 2, `找不到要拿掉的防護：${from.slice(0, 60)}`); return src.replace(from, () => to); };
t("mill 銑床課帳號查 A01 回 NOT_ELIGIBLE：接手功能照開；總開關關掉或別的錯誤仍然關", async () => {
  for (const [message, want] of [["NOT_ELIGIBLE", "ready"], ["TAKEOVER_DISABLED", "off"], ["OPERATOR_REQUIRED", "missing"], ["MACHINE_NOT_ELIGIBLE", "missing"]]) {
    const be = backend(); be.candidates = (code) => code === "A01" ? { status: 400, body: { code: "P0001", message, details: null, hint: null } } : null;
    const { page } = await start(be);
    assert.deepEqual(await page.evaluate(() => [machtileTakeover.availability, machtileTakeoverActive("B04"), machtileTakeoverActive("B01")]), [want, want === "ready", false], message);
  }
});

const MUTATIONS = [
  ["銑床課查 A01 被拒就整個關掉", "mill", swap("if (/\\bNOT_ELIGIBLE\\b/i.test(String(error?.message || error))) return []; throw error;", "throw error;")],
  ["停工送出前不重讀已報數", "o ", swap("    try { fresh = machtileTakeoverStopTotals(await machtileTakeoverStopFreshTotals(code, viewState.order)); }", "    try { fresh = viewState.totals; }")],
  ["只比良品、不比不良", "o2", swap("viewState.totals.goodDone || fresh.failDone !== viewState.totals.failDone)) {", "viewState.totals.goodDone)) {")],
  ["重讀失敗照送", "o2", swap('catch (error) { notice = error?.message || machtileTranslate("takeover_stop_progress_unavailable"); }', "catch (error) { notice = \"\"; }")],
  ["數字變了還沿用舊確認", "o3", swap('Object.assign(viewState, { totals: fresh, confirmAcks: [], confirmText: "" });', "Object.assign(viewState, { totals: fresh });")],
  ["重讀時取消仍送", "o4", swap("    if (!holder.isConnected) return;\n    const counted", "    const counted")],
  ["停工改回卡片代表單", "a ", swap("  const order = boundOrder || machine?.order; if (!order) return;\n  const block = hmc", "  const order = machine?.order; if (!order) return;\n  const block = hmc")],
  ["重讀那幾秒掉回一般暫停", "a2", swap('(availability === "probing" && readyBefore && machtileHmcNoPalletOrders(code))', "false")],
  ["停工送出前不查還在不在", "b ", swap("const left = await machtileHmcCommandLeft({ code, order: viewState.order, hmcOpenState: viewState.hmcOpenState });", "const left = false;")],
  ["停工送出前不比狀態", "b2", swap("hmcOpenState: viewState.hmcOpenState });\n    if (!holder", "hmcOpenState: null });\n    if (!holder")],
  ["核對時取消仍送（兩道都拿掉）", "b3", (src) => swap("    if (!holder.isConnected) return;\n    const counted", "    const counted")(swap("    if (!holder.isConnected) return;   // 查的時候按了取消＝不送\n", "")(src))],
  ["重新整理後重開代表單", "c2", swap("  await machtileTakeoverOpenStop(code, null, order);\n", "  await machtileTakeoverOpenStop(code, null, machtileCardOrderForMachine(code));\n")],
  ["一般暫停停錯張", "d ", swap('machtileStationCmdOpen("stop", code, returnFocus, boundOrder, { legacyStop: true })', 'machtileStationCmdOpen("stop", code, returnFocus, null, { legacyStop: true })')],
  ["接手後當成做中", "e ", swap('  if (machtileHmcTakenNotStarted(order)) return "unstarted";\n', "")],
  ["接手後卡片寫成今日已開工", "e ", swap("machtileHmcTakenNotStarted(order) ? null : machtileCardState.today.get", "machtileCardState.today.get")],
  ["接手連按不擋", "f ", (src) => swap("|| view.sending || st.submitting || st.entering) return;", "|| st.submitting || st.entering) return;")(swap("${block || view.sending || machtileHmcAllOrdersState.submitting", "${block || machtileHmcAllOrdersState.submitting")(src))],
  ["候選不濾掉自己這台", "h 清", swap("toUpperCase() !== code && !machtileHmcTakeoverResumed(row));", "toUpperCase() && !machtileHmcTakeoverResumed(row));")],
  ["候選不濾掉原機台又開工的", "h 清", swap("!== code && !machtileHmcTakeoverResumed(row));", "!== code);")],
  ["慢回來的名單蓋到別台", "h2", (src) => { assert.equal(src.split("if (view.loadSeq !== seq) return;").length, 3); return src.replaceAll("if (view.loadSeq !== seq) return;", ""); }],
  ["拿掉名單判斷", "j ", swap("  return Boolean(machtileTakeoverCore?.enabledForMachine(config.enableTakeover === true, config.takeoverMachines, code));", "  return Boolean(machtileTakeoverCore);")],
];

async function shots() {
  const dir = process.env.MACHTILE_SCREENSHOT_DIR || path.join(appDir, "screenshots"); fs.mkdirSync(dir, { recursive: true });
  for (const [tag, viewport, lang] of [["820", { width: 820, height: 1180 }, ""], ["390", { width: 390, height: 844 }, ""], ["390-vi", { width: 390, height: 844 }, "vi"]]) {
    const be = backend(); const { page } = await start(be, { viewport, lang }); const shot = (name) => page.screenshot({ path: path.join(dir, `l180-${name}-${tag}.png`) });
    await openStop(page, W(302)); await shot("1-停工"); await page.evaluate(() => machtileTakeoverClose()); await closeList(page);
    be.stopNote(W(302)); await reload(page); await openStart(page); await shot("2-開工接手");
    await cand(page, W(302)).click(); await onMachine(page, "B06", W(302)); await closeList(page); await openStart(page); await shot("3-接手後加新單"); await closeList(page); await cardOf(page, "B06").screenshot({ path: path.join(dir, `l180-4-接手後卡片-${tag}.png`) });
  }
}

const browser = await launch();
const args = process.argv.slice(2), mutate = args.includes("--mutate"), only = args.filter((a) => !a.startsWith("--")).join(" ");
const run = async (fn) => { problems.length = 0; try { await fn(); assert.deepEqual(problems, [], "沒有頁面錯誤、沒有外連"); } finally { await Promise.all(opened.splice(0).map((s) => s.close().catch(() => {}))); } };
let pass = 0; const failed = [];
if (args.includes("--shots")) { await run(shots); pass = 1; console.log("截圖完成"); } else if (mutate) {
  for (const [name, target, patch] of MUTATIONS.filter((m) => m[0].includes(only))) {
    const found = tests.find((x) => x.name.startsWith(target)); assert.ok(found, target); let red = ""; mutation = patch;
    try { await run(found.fn); } catch (error) { red = String(error.message).split("\n")[0]; }
    if (red && !/找不到要拿掉的防護/.test(red)) { pass += 1; console.log(`RED-OK ${name} → 「${found.name.slice(0, 20)}」：${red.slice(0, 110)}`); } else { failed.push(name); console.log(`NOT-RED ${name} ${red}`); }
  }
} else for (const { name, fn } of tests.filter((x) => x.name.startsWith(only))) {
  try { await run(fn); pass += 1; console.log(`PASS ${name}`); } catch (error) { failed.push(name); console.log(`FAIL ${name}\n     ${String(error.stack || error).split("\n").slice(0, 12).join("\n     ")}`); }
}
await browser.close();
console.log(`${failed.length ? "FAILED" : "HMC_TAKEOVER_OK"} ${pass} 過／${failed.length} 失敗${failed.length ? `：${failed.join("、")}` : ""}`);
process.exit(failed.length ? 1 : 0);
