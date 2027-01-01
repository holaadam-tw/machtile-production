// L-194 不良分「已加工／未加工」每個入口實按、核對送出內容；L-193 剩幾件要扣不良。真 config.js＋有狀態假後端。
// 跑法：node defectKinds.browser.test.mjs [名稱含字]；MACHTILE_SCREENSHOT_DIR 有設就存截圖
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { cardOf, id, launch, makeBackend, open, openAction, openReportPage, pid, problems, rowOf, sendAll, sheet, squash, until } from "./hmcAllOrdersFixture.mjs";
const REASONS = ["尺寸不良", "外觀", "刀具崩", "試刀", "材料不良", "前一站做壞", "其他", "漏油"];
const only = process.argv[2] || "", shots = process.env.MACHTILE_SCREENSHOT_DIR || "";
if (shots) fs.mkdirSync(shots, { recursive: true });
const shot = (page, name) => (shots ? page.screenshot({ path: path.join(shots, `${name}.png`) }) : null);
const W = (n) => `DEMO-2612-${String(n).padStart(4, "0")}`;
// kinds＝false：雲端還沒更新，回的資料沒有 fail_unprocessed
// legacyFail：把舊 MES 已報不良改成這個值（null＝雲端沒給）；app＝舊 MES 還沒有這一道的資料，已報數只在 App
function backend({ kinds = true, seed = {}, at = "2026-12-17T16:50:00+08:00", legacyFail, missing = [], app = false } = {}) {
  const be = makeBackend({ at }); be.reasons = REASONS; be.stops = [];
  for (const [wo, value] of Object.entries(seed)) Object.assign(be.of(wo), value);
  if (missing.includes("A02")) be.orders.push({ ...be.of(W(901)), n: 40, mii: "MII-40", sim: "SIM-40", wo: W(902), machine: "A02", partNo: "QA-A02-1", reported: 10, fail: 0 });
  const apply = be.apply;
  be.apply = (body) => {
    const fresh = !be.cmds.has(body.p_command_uuid), out = apply(body);
    if (fresh && !body.p_preview && !body.p_command_type && out.status === "applied") { const o = be.find(body); o.failU = (o.failU || 0) + Number(body.p_fail_unprocessed_qty || 0); }
    return out;
  };
  be.hooks.any = (p, body) => {
    if (p === "/rpc/batch_report_progress") return { body: be.orders.filter((o) => body.p_process_ids.includes(pid(o))).map((o) => ({ process_id: pid(o), work_order_no: o.wo, machine_code: o.machine, process_order: o.sn,
      legacy_input: app ? null : 0, legacy_output: app ? null : o.reported, legacy_fail: app || missing.includes(o.machine) ? null : legacyFail === undefined ? o.fail : legacyFail, pending_output: 0, pending_fail: 0, pending_count: 0, last_report_at: o.lastReport, actual_start_at: o.started, legacy_updated_at: o.lastReport, legacy_snapshot_at: be.now(), legacy_synced_at: be.now(),
      ...(kinds ? { fail_unprocessed: o.failU || 0 } : {}) })) };
    if (["/rpc/takeover_candidates", "/station_stop_notes"].includes(p)) return { body: [] };
    if (missing.includes("A02") && p === "/v_machine_management_cards") return { body: ["A01", "A02"].map((code, i) => ({ id: be.machineId(code), machine_code: code, machine_name: code, machine_type: "車床", department_name: "車床課", status: "running", display_order: i + 1 })) };
    if (p === "/rpc/machtile_submit_stop_report") {
      be.stops.push(body);
      const o = be.live().find((x) => x.wo === body.p_order_no); Object.assign(o, { reported: o.reported + body.p_good_qty, fail: o.fail + body.p_fail_qty, status: "paused" });
      const row = { id: id(9900 + be.stops.length), command_uuid: body.p_command_uuid, command_type: "stop_report", machine_code: body.p_machine_code, expected_order_no: body.p_order_no, expected_index_sn: body.p_index_sn, status: "applied",
        requested_at: be.now(), claimed_at: be.now(), applied_at: be.now(), reject_code: null, reject_message: null, legacy_snapshot: {} };
      be.cmds.set(body.p_command_uuid, row); return { body: row };
    }
    return null;
  };
  return be;
}
await launch();
let pass = 0; const failed = [];
async function t(name, options, fn) {
  if (only && !name.includes(only)) return;
  problems.length = 0; const be = backend(options);
  const s = await open(be, { ...options.open, cfg: { reportDefectKindsEnabled: true, startBackfillEnabled: true, ...options.cfg } });
  try { await fn(s.page, be, s); assert.deepEqual(problems, []); pass += 1; console.log(`PASS ${name}`); }
  catch (error) { failed.push(name); console.log(`FAIL ${name}\n  ${error.stack}`); await s.page.screenshot({ path: path.join(shots || os.tmpdir(), `FAIL-${failed.length}.png`) }).catch(() => {}); } finally { await s.close(); }
}
const fillKinds = async (box, { p = "", rp = "", np = "", u = "", ru = "", nu = "" }) => {
  const field = (name) => box.locator(`[data-dk-field="${name}"]`);
  if (p !== "") { await field("processed").fill(String(p)); if (rp) await field("reasonProcessed").selectOption(rp); if (np) await field("noteProcessed").fill(np); }
  if (u !== "") { await field("unprocessed").fill(String(u)); if (ru) await field("reasonUnprocessed").selectOption(ru); if (nu) await field("noteUnprocessed").fill(nu); }
};
// 六種填法；每個入口都用同一組：增加 100 件（total＝已報＋100）
const CASES = [
  ["都 0", null, 100, { good: 100, fail: 0, reason: null, note: "" }],
  ["只有已加工", { p: 2, rp: "尺寸不良" }, 100, { good: 98, fail: 2, reason: "尺寸不良", note: "" }],
  ["只有未加工（總數沒增加）", { u: 3, ru: "材料不良" }, 0, { good: 0, fail: 3, reason: "材料不良", u: 3, ru: "材料不良", note: "" }],
  ["兩種都有", { p: 2, rp: "刀具崩", u: 3, ru: "前一站做壞" }, 100, { good: 98, fail: 5, reason: "刀具崩", u: 3, ru: "前一站做壞", note: "" }],
  ["其他自己填", { p: 2, rp: "其他", np: "夾具壓傷", u: 3, ru: "其他", nu: "砂孔" }, 100, { good: 98, fail: 5, reason: "其他", u: 3, ru: "其他", note: "已加工不良：夾具壓傷；未加工不良：砂孔" }],
];
const got = (body, noteKey = "p_report_note") => ({ good: body.p_good_qty, fail: body.p_fail_qty, reason: body.p_fail_reason_code ?? null,
  ...("p_fail_unprocessed_qty" in body ? { u: body.p_fail_unprocessed_qty, ru: body.p_fail_unprocessed_reason_code } : {}), note: body[noteKey] ?? "" });

// ---- 各入口怎麼按 ----
const simple = async (page, code, total, dk) => {
  await cardOf(page, code).locator('[data-report-type="noon"]').first().click(); await page.locator("#completedQty").waitFor(); await page.waitForFunction(() => reportTotalState.status === "ready");
  await page.locator("#completedQty").fill(String(total));
  if (dk) { await page.locator("[data-simple-report-defect]").check(); await fillKinds(page.locator("#defectKindsField"), dk); }
};
const submitForm = async (page, be, n) => { await page.waitForTimeout(400); await page.locator("#reportForm .submit-report").click(); await until(() => be.finals().length === n, "單台送出"); await page.waitForTimeout(500); };
const ENTRIES = {
  "全部掛單卡 B01": { wo: W(101), run: async (page, be, total, dk) => {
    await openReportPage(page); const row = rowOf(page, W(101)); await row.locator("[data-hmcall-total]").fill(String(total));
    if (dk) { await row.locator("[data-hmcall-bad-toggle]").click(); await fillKinds(row, dk); }
    if (dk?.u && dk?.p && dk.np) await shot(page, "zh-全部掛單卡-B01"); await sendAll(page); return be.finals().at(-1); } },
  "單台簡易 A01": { wo: W(901), run: async (page, be, total, dk) => { const n = be.finals().length + 1; await simple(page, "A01", total, dk); if (dk?.np) { await page.locator("#defectKindsField").scrollIntoViewIfNeeded(); await shot(page, "zh-單台簡易-A01"); } await submitForm(page, be, n); return be.finals().at(-1); } },
  "批次 A01": { wo: W(901), run: async (page, be, total, dk) => {
    await page.evaluate(() => switchView("batchLathe")); const row = page.locator('[data-batch-root="lathe"] [data-batch-row="A01"]'); await row.locator("[data-batch-current]").waitFor();
    await page.waitForFunction(() => !document.querySelector('[data-batch-root="lathe"] [data-batch-refresh]')?.disabled && machtileBatchState.stationReportSettings.status === "loaded");
    await row.locator("[data-batch-operator]").selectOption({ index: 1 }); await row.locator("[data-batch-current]").fill(String(total));
    if (dk) { await row.locator("[data-batch-defect-toggle]").check(); await fillKinds(row, dk); if (dk.np) await shot(page, "zh-批次-A01"); }
    const n = be.finals().length + 1; await page.locator('[data-batch-root="lathe"] [data-batch-submit]').click(); await until(() => be.finals().length === n, "批次送出"); await page.waitForTimeout(500); return be.finals().at(-1); } },
  "停工報工 A01": { wo: W(901), note: "p_stop_note", run: async (page, be, total, dk) => {
    await cardOf(page, "A01").locator('[data-station-cmd="stop"]').click(); const form = page.locator("#machtileTakeoverSheet"); await form.locator("[data-takeover-good]").waitFor(); await page.waitForTimeout(300);
    await form.locator("[data-takeover-good]").fill(String(total)); await fillKinds(form, dk || { p: 0, u: 0 });
    await form.locator('[data-takeover-reason="RUSH_ORDER"]').click(); await form.locator('[data-takeover-allow="yes"]').click(); if (dk?.np) await shot(page, "zh-停工報工-A01");
    await form.locator("[data-takeover-stop-confirm]").click(); await until(() => be.stops.length === 1, "停工送出"); return be.stops[0]; } },
};
// L-202：批次頁 A02 有單、但讀不到已報不良
for (const both of [false, true]) await t(`批次｜L-202 A02 讀不到已報不良、${both ? "A02 也有填＝整批擋下並寫明 A02" : "A02 空白＝A01 照樣送"}`, { missing: ["A02"], seed: { [W(901)]: { reported: 98, fail: 5, failU: 0 } } }, async (page, be) => {
  await page.evaluate(() => switchView("batchLathe")); const row = (code) => page.locator(`[data-batch-root="lathe"] [data-batch-row="${code}"]`); await row("A01").locator("[data-batch-current]").waitFor();
  await page.waitForFunction(() => !document.querySelector('[data-batch-root="lathe"] [data-batch-refresh]')?.disabled && machtileBatchState.stationReportSettings.status === "loaded");
  assert.ok(await page.evaluate(() => machtileBatchSelectedOrder("A02")?.processId), "A02 真的有選到單");
  for (const code of both ? ["A01", "A02"] : ["A01"]) { await row(code).locator("[data-batch-operator]").selectOption({ index: 1 }); await row(code).locator("[data-batch-current]").fill(code === "A01" ? "150" : "9000"); }
  await page.locator('[data-batch-root="lathe"] [data-batch-submit]').click();
  if (!both) { await until(() => be.finals().length === 1, "A01 送出"); await page.waitForTimeout(500); assert.deepEqual(be.finals().map((x) => got(x)), [{ good: 47, fail: 0, reason: null, note: "" }]); return; }
  await page.waitForFunction(() => /A02：暫時無法核對已報數量/.test(document.body.innerText)); await page.waitForTimeout(1000); assert.equal(be.finals().length, 0, "0 送出");
});
const stopOneField = async (page, be, total) => {
  await cardOf(page, "A01").locator('[data-station-cmd="stop"]').click(); const form = page.locator("#machtileTakeoverSheet"); await form.locator("[data-takeover-fail]").fill("0"); await form.locator("[data-takeover-good]").fill(String(total));
  await form.locator('[data-takeover-reason="RUSH_ORDER"]').click(); await form.locator('[data-takeover-allow="yes"]').click(); await form.locator("[data-takeover-stop-confirm]").click(); await until(() => be.stops.length === 1, "停工送出"); return be.stops[0];
};
for (const [entry, { wo, note, run }] of Object.entries(ENTRIES)) {
  for (const [label, dk, add, want] of CASES) await t(`${entry}｜${label}`, {}, async (page, be) => {
    const before = be.of(wo).reported; assert.deepEqual(got(await run(page, be, before + add, dk), note), want);
    if (!note) { const preview = be.previews().at(-1); if (preview) assert.deepEqual(got(preview), want, "預覽跟正式帶一樣的值"); }
  });
  // 上次機台總數 100：良 98、不良 5（未加工 3）→ 機台到 150，沒有新不良 → 良品加 50（不是 47）
  await t(`${entry}｜接續報工`, { seed: { [wo]: { reported: 98, fail: 5, failU: 3 } } }, async (page, be) => {
    assert.deepEqual(got(await run(page, be, 150, null), note), { good: 50, fail: 0, reason: null, note: "" });
  });
  await t(`${entry}｜雲端沒回新欄位、已有不良就擋`, { kinds: false, seed: { [wo]: { reported: 98, fail: 5 } } }, async (page, be) => {
    const attempt = run(page, be, 150, null).catch((error) => error);
    await Promise.race([attempt, page.waitForTimeout(6000)]);
    assert.equal(be.finals().length + be.stops.length, 0, "0 送出");
    assert.match(squash(await page.locator("body").innerText()), /讀不到已報的未加工不良件數/); await page.evaluate(() => 0); void attempt;
  });
  // L-202：已報 98＋5（都是已加工）→ 機台到 150 正確是良品 47；已報不良當 0 會算成 52
  for (const [label, legacyFail] of [["讀不到就擋", null], ["讀得到就算對", undefined]]) for (const kindsOn of [true, false]) await t(`${entry}｜L-202 已報不良${label}${kindsOn ? "" : "（一格不良）"}`,
    { cfg: { reportDefectKindsEnabled: kindsOn }, legacyFail, seed: { [wo]: { reported: 98, fail: 5, failU: 0 } } }, async (page, be) => {
      const sent = () => [...be.finals(), ...be.stops].map((row) => got(row, note));
      const attempt = (kindsOn || !entry.startsWith("停工") ? run(page, be, 150, null) : stopOneField(page, be, 150)).catch((error) => error);
      if (legacyFail === undefined) { await attempt; assert.deepEqual(sent(), [{ good: 47, fail: 0, reason: null, note: "" }]); return; }
      await Promise.race([attempt, page.waitForTimeout(6000)]);
      assert.deepEqual(sent(), [], "0 送出"); assert.match(squash(await page.locator("body").innerText()), /讀不到|無法核對/); void attempt;
    });
  // 舊 MES 還沒有這一道的資料、只有一格不良：App 已報不良 5 件分不出有沒有進過機台（47 或 52）→ 擋下不猜；已報不良 0 就照算
  for (const fail of [5, 0]) await t(`${entry}｜L-202 舊 MES 還沒資料、App 已報不良 ${fail}（一格不良）`, { app: true, cfg: { reportDefectKindsEnabled: false }, seed: { [wo]: { reported: 98, fail } } }, async (page, be) => {
    const attempt = (entry.startsWith("停工") ? stopOneField(page, be, 150) : run(page, be, 150, null)).catch((error) => error);
    if (!fail) { const row = await attempt; assert.deepEqual(got(row, note), { good: 52, fail: 0, reason: null, note: "" }); return; }
    await Promise.race([attempt, page.waitForTimeout(6000)]);
    assert.equal(be.finals().length + be.stops.length, 0, "0 送出"); assert.match(squash(await page.locator("body").innerText()), /讀不到|無法核對/); void attempt;
  });
  // 旗標關：雲端有沒有新欄位，畫面都沒有新格子，全部不良照舊從總數扣
  await t(`${entry}｜旗標關＝照舊`, { cfg: { reportDefectKindsEnabled: false }, seed: { [wo]: { reported: 98, fail: 5, failU: 3 } } }, async (page, be) => {
    if (entry.startsWith("停工")) {
      await cardOf(page, "A01").locator('[data-station-cmd="stop"]').click(); const form = page.locator("#machtileTakeoverSheet"); await form.locator("[data-takeover-fail]").fill("0"); await form.locator("[data-takeover-good]").fill("150");
      await form.locator('[data-takeover-reason="RUSH_ORDER"]').click(); await form.locator('[data-takeover-allow="yes"]').click(); await form.locator("[data-takeover-stop-confirm]").click(); await until(() => be.stops.length === 1, "停工");
      assert.deepEqual(got(be.stops[0], note), { good: 47, fail: 0, reason: null, note: "" });
    } else assert.deepEqual(got(await run(page, be, 150, null), note), { good: 47, fail: 0, reason: null, note: "" });
    assert.equal(await page.locator("[data-defect-kinds]").count(), 0);
  });
}
// 旗標關：每個入口開畫面、勾不良、填 100＋2，畫面與送出內容跟改之前的版本逐字相同
if (!only || "旗標關逐字相同".includes(only)) {
  const BASE = process.env.MACHTILE_L194_BASE || "dd3ccd1ad1052d9c12b81bc6f43a9a96a48a3190", squeeze = (text) => text.replace(/[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/g, "UUID").replace(/2026-12-17T[\d:.]+(Z|\+00:00)/g, "TIME").replace(/\d{8}-app-l\d+-r\d+/g, "VER").replace(/\d+ ?秒/g, "秒");
  const OPEN = {
    hmc: async (page) => { await openReportPage(page); const row = rowOf(page, W(101)); await row.locator("[data-hmcall-bad-toggle]").click(); await row.locator("[data-hmcall-total]").fill("198"); await row.locator("[data-hmcall-bad]").fill("2"); await row.locator("[data-hmcall-reason]").selectOption("外觀"); return sheet(page); },
    single: async (page) => { await simple(page, "A01", 250, null); await page.locator("[data-simple-report-defect]").check(); await page.locator("#defectQty").fill("2"); await page.waitForTimeout(500); await page.locator('#reportForm select:visible').last().selectOption("外觀"); return page.locator("#reportForm"); },
    stop: async (page) => { await cardOf(page, "A01").locator('[data-station-cmd="stop"]').click(); const form = page.locator("#machtileTakeoverSheet"); await form.locator("[data-takeover-good]").fill("250"); await form.locator("[data-takeover-fail]").fill("2"); await form.locator("[data-takeover-fail-reason]").selectOption("外觀");
      await form.locator('[data-takeover-reason="RUSH_ORDER"]').click(); await form.locator('[data-takeover-allow="yes"]').click(); return form; },
    batch: async (page) => { await page.evaluate(() => switchView("batchLathe")); const row = page.locator('[data-batch-root="lathe"] [data-batch-row="A01"]'); await row.locator("[data-batch-current]").waitFor(); await page.waitForFunction(() => !document.querySelector('[data-batch-root="lathe"] [data-batch-refresh]')?.disabled && machtileBatchState.stationReportSettings.status === "loaded");
      await row.locator("[data-batch-operator]").selectOption({ index: 1 }); await row.locator("[data-batch-current]").fill("250"); await row.locator("[data-batch-defect-toggle]").check(); await row.locator("[data-batch-bad]").fill("2"); await row.locator("[data-batch-reason]").selectOption("外觀"); return row; } };
  const SEND = { hmc: sendAll, single: (page) => page.locator("#reportForm .submit-report").click(), stop: (page) => page.locator("[data-takeover-stop-confirm]").click(), batch: (page) => page.locator('[data-batch-root="lathe"] [data-batch-submit]').click() };
  const record = async (base, entry) => {
    const be = backend(), s = await open(be, { base, cfg: { reportDefectKindsEnabled: false } });
    try { const root = await OPEN[entry](s.page); await s.page.waitForTimeout(1500); const html = await root.evaluate((e) => e.outerHTML); await SEND[entry](s.page); await until(() => be.finals().length + be.stops.length === 1, `${entry} 送出`); await s.page.waitForTimeout(800);
      return { html: squeeze(html), sent: squeeze(JSON.stringify([be.log, be.stops, be.appRecords])) }; } finally { await s.close(); }
  };
  for (const entry of Object.keys(OPEN)) try { const before = await record(BASE, entry), after = await record("", entry); assert.equal(after.sent, before.sent, "送出內容"); assert.equal(after.html, before.html, "畫面"); pass += 1; console.log(`PASS 旗標關逐字相同 ${entry}`); }
    catch (error) { failed.push(entry); console.log(`FAIL 旗標關逐字相同 ${entry}\n  ${error.stack}`); }
}
await t("連報兩次：先報兩種不良，再接著報，良品不少算", {}, async (page, be) => {
  await simple(page, "A01", 250, { p: 2, rp: "外觀", u: 3, ru: "材料不良" }); await submitForm(page, be, 1); assert.equal(be.finals()[0].p_good_qty, 98);
  await page.evaluate(() => closeReport()); await page.waitForTimeout(500);
  await simple(page, "A01", 300, null); await submitForm(page, be, 2); assert.deepEqual(got(be.finals()[1]), { good: 50, fail: 0, reason: null, note: "" });
  const saved = be.appRecords.filter((r) => r.report_payload); assert.deepEqual([saved[0].defect_qty, saved[0].report_payload.fail_unprocessed_qty], [5, 3]);
});
await t("沒選原因、其他沒寫字都不能送", {}, async (page, be) => {
  await openReportPage(page); const row = rowOf(page, W(101)), can = () => sheet(page).locator("[data-hmcall-submit]").isEnabled();
  await row.locator("[data-hmcall-total]").fill("196"); await row.locator("[data-hmcall-bad-toggle]").click();
  await fillKinds(row, { p: 1 }); assert.equal(await can(), false); await fillKinds(row, { p: 1, rp: "其他" }); assert.equal(await can(), false); await fillKinds(row, { p: 1, rp: "其他", np: "  " }); assert.equal(await can(), false);
  await fillKinds(row, { p: 1, rp: "外觀", u: 1 }); assert.equal(await can(), false); await fillKinds(row, { u: 1, ru: "材料不良" }); assert.equal(await can(), true);
  await row.locator("[data-hmcall-bad-toggle]").click(); await sendAll(page); assert.deepEqual(got(be.finals()[0]), { good: 100, fail: 0, reason: null, note: "" }, "收起不良＝全部清掉");
});
await t("單台：沒選原因按送出＝0 送出並說明", {}, async (page, be) => {
  await simple(page, "A01", 250, { u: 3 }); await page.locator("#reportForm .submit-report").click(); await page.waitForTimeout(800);
  assert.equal(be.log.length, 0); assert.match(squash(await page.locator("body").innerText()), /請選未加工不良的原因/);
});
await t("原因只列工廠同步清單有的（正式目前沒有「前一站做壞」）", {}, async (page, be) => {
  be.reasons = ["尺寸不良", "材料不良", "其他"]; await page.reload({ waitUntil: "domcontentloaded" }); await page.waitForFunction(() => document.querySelectorAll("#workOrderGrid article.machine-tile-card").length > 0 && machtileStationCmd.availability === "ready"); await page.waitForTimeout(1200);
  const list = (root, name) => root.locator(`[data-dk-field="${name}"] option`).evaluateAll((all) => all.map((o) => o.value));
  await openReportPage(page); const row = rowOf(page, W(101)); await row.locator("[data-hmcall-bad-toggle]").click();
  assert.deepEqual([await list(row, "reasonProcessed"), await list(row, "reasonUnprocessed")], [["", "尺寸不良", "其他"], ["", "材料不良", "其他"]]); await page.evaluate(() => machtileHmcAllOrdersClose());
  await simple(page, "A01", 250, { u: 1 }); assert.deepEqual(await list(page.locator("#defectKindsField"), "reasonUnprocessed"), ["", "材料不良", "其他"]);
});
await t("批次只寫 APP 紀錄的路徑（沒走工廠指令）：payload 帶未加工件數與原因", { cfg: { enableStationReport: false } }, async (page, be) => {
  await page.evaluate(() => { config.enableStationReport = false; delete config.fieldReportBlockedMachines; switchView("batchLathe"); }); const row = page.locator('[data-batch-root="lathe"] [data-batch-row="A01"]'); await row.locator("[data-batch-current]").waitFor();
  await page.waitForFunction(() => !document.querySelector('[data-batch-root="lathe"] [data-batch-refresh]')?.disabled);
  await row.locator("[data-batch-operator]").selectOption({ index: 1 }); await row.locator("[data-batch-current]").fill("250"); await row.locator("[data-batch-defect-toggle]").check();
  await fillKinds(row, { p: 2, rp: "外觀", u: 3 }); await page.locator('[data-batch-root="lathe"] [data-batch-submit]').evaluate((b) => b.click()); await page.waitForTimeout(600); assert.equal(be.appRecords.length, 0, "沒選未加工原因不送");
  await fillKinds(row, { u: 3, ru: "材料不良" }); await page.locator('[data-batch-root="lathe"] [data-batch-submit]').click(); await until(() => be.appRecords.length === 1, "寫 APP 紀錄");
  const r = be.appRecords[0]; assert.equal(be.finals().length, 0); assert.deepEqual([r.completed_qty, r.defect_qty, r.report_payload.fail_reason_code, r.report_payload.fail_unprocessed_qty, r.report_payload.fail_unprocessed_reason_code], [98, 5, "外觀", 3, "材料不良"]);
});
await t("原因分兩格、組裝原因不出現；打字游標不跳", {}, async (page) => {
  await openReportPage(page); const row = rowOf(page, W(101)); await row.locator("[data-hmcall-bad-toggle]").click(); await fillKinds(row, { p: 1, rp: "其他", u: 1 });
  const list = (name) => row.locator(`[data-dk-field="${name}"] option`).evaluateAll((all) => all.map((o) => o.value));
  assert.deepEqual(await list("reasonProcessed"), ["", "尺寸不良", "外觀", "刀具崩", "試刀", "其他"]); assert.deepEqual(await list("reasonUnprocessed"), ["", "材料不良", "前一站做壞", "其他"]);
  await row.locator('[data-dk-field="noteProcessed"]').click(); await page.keyboard.type("abc def"); assert.equal(await row.locator('[data-dk-field="noteProcessed"]').inputValue(), "abc def");
});
for (const [name, kinds, want] of [["開工補報：基準扣掉未加工（98＋5−3＝100）", true, 50], ["開工補報：雲端沒回新欄位就不補報", false, null]]) {
  await t(name, { kinds, at: "2026-12-17T08:10:00+08:00", seed: { [W(301)]: { reported: 98, fail: 5, failU: 3 }, [W(302)]: { off: true } }, open: { flag: ["B01", "B02"] }, cfg: { multiStationMachines: [] } }, async (page, be) => {
    await cardOf(page, "B03").locator('[data-station-cmd="start"]').first().click(); const box = page.locator("#machtileStationCmdSheet"); const field = box.locator("[data-station-cmd-daily-qty]"); await field.waitFor(); await page.waitForTimeout(800); await field.fill("150"); await page.waitForTimeout(500);
    const text = squash(await box.innerText()); const confirm = box.locator("[data-station-cmd-confirm]"), label = await confirm.innerText();
    if (want) { assert.match(text, /補報 50 件/); await confirm.click(); await until(() => be.finals().length === 1, "補報送出"); assert.deepEqual(got(be.finals()[0]).good, 50); }
    else { assert.doesNotMatch(text + label, /補報 \d+ 件/); if (await confirm.isEnabled()) await confirm.click(); await page.waitForTimeout(2500); assert.equal(be.finals().length, 0); }
  });
}
// 平板包審查必修 1：B03–B07 一次開工多張的畫面要跟 A 機同一個基準（良 98＋不良 5−未加工 3＝100），按鈕寫幾件就送幾件
for (const [name, kinds, total, want] of [["102 → 補 2", true, "102", 2], ["150 → 補 50", true, "150", 50], ["100 → 不補", true, "", 0], ["雲端沒回未加工件數 → 不補、照樣能開工", false, "150", null]]) {
  await t(`B03 多張開工：${name}`, { kinds, at: "2026-12-17T08:10:00+08:00", seed: { [W(301)]: { reported: 98, fail: 5, failU: 3, status: "paused" }, [W(302)]: { off: true } }, open: { flag: ["B01", "B02", "B03", "B04", "B05", "B06", "B07"], dailyStartFlag: ["B03", "B04", "B05", "B06", "B07"] } }, async (page, be) => {
    await page.locator('[data-hmc-action="start"][data-hmc-machine="B03"]').click(); const submit = sheet(page).locator("[data-hmcall-action-submit]"); await submit.waitFor();
    const qty = sheet(page).locator("[data-hmcall-action-qty]"); await until(() => qty.count().then((n) => n === 1), "只有一張續做單"); await page.waitForTimeout(1500);
    assert.equal(await qty.inputValue(), kinds ? "100" : "", "先帶出的機台總數");
    if (total) await qty.fill(total); await page.waitForTimeout(300);
    const label = squash(await submit.innerText()); assert.equal(label, want ? `開工 1 張並補報 ${want} 件` : "開工 1 張"); assert.doesNotMatch(squash(await sheet(page).innerText()), /比系統少/);
    await submit.click(); await until(() => be.commands("start").length === 1, "開工");
    if (want) { await until(() => be.finals().length === 1, "補報送出", 30000); assert.deepEqual([be.finals()[0].p_good_qty, be.finals()[0].p_fail_qty], [want, 0], "送出的件數＝按鈕寫的件數"); }
    await page.waitForTimeout(want ? 1500 : 4000); assert.equal(be.finals().length, want ? 1 : 0); assert.equal(be.of(W(301)).status, "running");
  });
}
// 必修 3：雲端名單還沒有「換機台」時，A、B 都要說清楚沒停工、沒送件數，不能叫人去查工單資料
await t("停工原因還沒啟用：A 機說清楚沒停工", {}, async (page, be) => {
  const base = be.hooks.any; be.hooks.any = async (p, body, q) => (p === "/rpc/machtile_submit_stop_report" ? (be.stops.push(body), { status: 400, body: { code: "P0001", message: "INVALID_STOP_REASON" } }) : base(p, body, q));
  await cardOf(page, "A01").locator('[data-station-cmd="stop"]').click(); const form = page.locator("#machtileTakeoverSheet"); await form.locator("[data-takeover-good]").fill("250"); await fillKinds(form, { p: 0, u: 0 });
  await form.locator('[data-takeover-reason="MACHINE_CHANGE"]').click(); await form.locator('[data-takeover-allow="yes"]').click(); await form.locator("[data-takeover-stop-confirm]").click(); await until(() => be.stops.length === 1, "送過一次"); await page.waitForTimeout(800);
  assert.equal(be.stops[0].p_stop_reason_code, "MACHINE_CHANGE"); assert.match(squash(await form.innerText()), /這個停工原因還沒啟用，這次沒有停工，件數也沒有送出/); assert.doesNotMatch(await form.innerText(), /INVALID_STOP_REASON|工單資料不完整/); assert.equal(be.of(W(901)).status, "running");
});
await t("組裝 E–H 維持原樣", {}, async (page) => { for (const [code, on] of [["F01", false], ["H01", false], ["A05", true], ["B07", true], ["C05", true]]) assert.equal(await page.evaluate((c) => machtileDefectKindsOn(c), code), on, code); });
// L-193（旗標關也要對）：A05 實例 良 413＋不良 1、工單 414
for (const on of [false, true]) await t(`L-193 完工：良 413＋不良 1／工單 414 不再說還有 1 件（旗標${on ? "開" : "關"}）`, { cfg: { enableCloseShortGuard: true, closeShortGuardMachines: ["A01"], shortCompletionMachines: ["A01"], reportDefectKindsEnabled: on }, seed: { [W(901)]: { planned: 414, reported: 413, fail: 1 } } }, async (page) => {
  await cardOf(page, "A01").locator('[data-open-report-type="finish"]').click(); await page.waitForTimeout(2500);
  const text = squash(await page.locator("body").innerText()); if (on) await shot(page, "zh-L193-完工-413加1");
  assert.doesNotMatch(text, /還有 1 件|差 1 件|剩下 1 件/); assert.equal(await page.locator("#reportForm").isVisible(), true);
});
await t("L-193 完工：真的還差（良 400＋不良 4／414）→ 說 10 件，不是 14", { cfg: { enableCloseShortGuard: true, closeShortGuardMachines: ["A01"], shortCompletionMachines: ["A01"], reportDefectKindsEnabled: false }, seed: { [W(901)]: { planned: 414, reported: 400, fail: 4 } } }, async (page) => {
  await cardOf(page, "A01").locator('[data-open-report-type="finish"]').click(); await page.waitForTimeout(2500); const text = squash(await page.locator("body").innerText()); await shot(page, "zh-L193-完工-還差10"); assert.match(text, /這張還有 10 件沒做完/); assert.doesNotMatch(text, /(?<!\d)14 件/);
});
await t("完工畫面：兩種不良（含其他自己填）送出內容", {}, async (page, be) => {
  await cardOf(page, "A01").locator('[data-open-report-type="finish"]').click(); const ask = page.getByText("還是要完工").first(); await page.waitForTimeout(1500); if (await ask.isVisible()) await ask.click();
  await page.waitForFunction(() => reportTotalState.status === "ready"); await page.locator("#completedQty").fill("400"); await fillKinds(page.locator("#defectKindsField"), { p: 2, rp: "外觀", u: 3, ru: "其他", nu: "砂孔" });
  assert.equal(await page.locator("#defectQty").isVisible(), false); assert.equal(await page.locator("#reportFailReason").isVisible(), false); const reason = page.locator('input[name="shortCompletionReason"][value="MATERIAL_SHORT"]'); if (await reason.isVisible()) await reason.check();
  await shot(page, "zh-完工-A01"); await page.locator("#reportForm .submit-report").click(); await until(() => be.previews().length === 1, "完工預覽");
  await page.waitForTimeout(1500); await page.evaluate(() => machtileStationReportSubmitFinal("A01")); await until(() => be.finals().length === 1, "完工送出");
  for (const body of [be.previews()[0], be.finals()[0]]) assert.deepEqual(got(body), { good: 248, fail: 5, reason: "外觀", u: 3, ru: "其他", note: "未加工不良：砂孔" });
});
await t("L-193 接手清單剩下幾件扣不良、不小於 0", { cfg: { reportDefectKindsEnabled: false } }, async (page) => {
  const left = (good, fail, total) => page.evaluate(([g, f, q]) => { const o = { total: q, done: g, progressSource: { legacyKnown: true, legacyOutput: g, pendingOutput: 0, totalFail: f } }; return Math.max(0, q - machtileOrderCountedDone(o)); }, [good, fail, total]);
  assert.deepEqual([await left(413, 1, 414), await left(98, 5, 200), await left(414, 3, 414)], [0, 97, 0]);
});
for (const [entry, code] of [["全部掛單卡", "B01"], ["單台", "A01"], ["停工", "A01"]]) await t(`越南文 ${entry}`, { open: { lang: "vi" } }, async (page) => {
  const dk = { p: 2, rp: "其他", np: "kẹp", u: 3, ru: "材料不良" }; let box;
  if (entry === "全部掛單卡") { await openReportPage(page); box = rowOf(page, W(101)); await box.locator("[data-hmcall-total]").fill("196"); await box.locator("[data-hmcall-bad-toggle]").click(); }
  else if (entry === "單台") { await simple(page, code, 250, null); await page.locator("[data-simple-report-defect]").check(); box = page.locator("#defectKindsField"); }
  else { await cardOf(page, code).locator('[data-station-cmd="stop"]').click(); box = page.locator("#machtileTakeoverSheet"); await box.locator("[data-takeover-good]").fill("250"); }
  await fillKinds(box, dk); await page.waitForTimeout(500); await box.locator("[data-dk-sum]").scrollIntoViewIfNeeded(); await shot(page, `vi-${entry}`);
  const text = squash(await box.locator("[data-defect-kinds]").evaluate((e) => [...e.querySelectorAll("span,p")].map((x) => x.textContent).join(" ")));
  assert.match(text, /Tổng lỗi 5: đã gia công 2, chưa gia công 3/); assert.doesNotMatch(text, /[一-鿿]|defect_kind/);
});
console.log(`${failed.length ? "FAILED" : "DEFECT_KINDS_OK"} ${pass} 過／${failed.length} 失敗`); process.exit(failed.length ? 1 : 0);
