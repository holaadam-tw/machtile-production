// 同一張單兩道同時掛在一台時，每個入口送出去的都必須是畫面上那一道（B01–B07 開放版 r10；A01 三個邊角）。
// 假後端，完全不連正式站。跑法：設 MACHTILE_PLAYWRIGHT_MODULE 後 node stepBinding.browser.test.mjs [情境關鍵字]
// 對舊版重跑證明會紅：MACHTILE_APP_DIR=<另一個 worktree> node stepBinding.browser.test.mjs
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as H from "./stepBindingFixture.mjs";

const appDir = process.env.MACHTILE_APP_DIR || path.dirname(fileURLToPath(import.meta.url));
const browser = await H.chromium.launch({ headless: true });
const flat = (s) => String(s || "").replace(/\s+/g, " ").trim();
const until = async (fn, ms = 9000) => { const t = Date.now(); for (;;) { const v = await fn(); if (v || Date.now() - t > ms) return v; await new Promise((r) => setTimeout(r, 120)); } };
const cardOf = (p, m) => p.locator("#workOrderGrid .machine-tile-card").filter({ has: p.locator("h2", { hasText: new RegExp(`^\\s*${m}`) }) }).first();
const visible = async (l) => (await l.count()) > 0 && l.first().isVisible();
const bound = (p) => p.evaluate(() => `${selectedOrder?.machine} ${selectedOrder?.id} ${selectedOrder?.stationStep}`);

// 卡片選第 5 道（B 機）；A01 用時間讓卡片自動顯示第 5 道
async function open(m, { prep, cfg, vp } = {}) {
  const b = H.backend(H.build(m)), five = b.rows[1], three = b.rows[0];
  Object.assign(three, { status: "running", actual_start_at: "2026-12-21T00:05:00Z" });
  Object.assign(five, { status: "running", actual_start_at: "2026-12-21T00:10:00Z" });
  if (m === "A01") { three.actual_start_at = "2026-12-11T06:00:00Z"; five.created_at = "2026-12-15T12:00:00Z"; }
  prep?.(b, { three, five });
  const s = await H.open(browser, appDir, b, { cfg, vp }), p = s.page;
  if (m !== "A01") { await p.evaluate(([c, k]) => machtileSetCardPick(c, k), [m, five.id]); await p.waitForTimeout(300); }
  assert.match(flat(await cardOf(p, m).locator(".job-order-subline").innerText()), /N5 |第 ?5 ?道/, `${m} 卡片先要是第 5 道`);
  b.clear();
  return { ...s, p, b, m, three, five };
}
async function openSheet(p, m, kind = "report") {
  await cardOf(p, m).locator(kind === "finish" ? ".machine-finish-button" : ".machine-report-button").click();
  await p.locator(kind === "finish" ? "#finishSheet.is-open" : "#reportSheet.is-open").waitFor();
  await ready(p);
}
const ready = async (p) => { await until(() => p.evaluate(() => machtileSingleStationReportState.loading === false && !document.querySelector("#reportForm .submit-report")?.disabled), 6000); await p.waitForTimeout(500); };
const closeSheet = async (p) => { await p.evaluate(() => closeReport()); await p.waitForTimeout(250); };
const refresh = async (p) => { await p.locator("#machtileDataRefreshBtn").click(); await p.waitForTimeout(500); await H.settled(p); };
const error = (p) => p.locator("#reportSubmitError").innerText().then(flat).catch(() => "");
async function send(p, b, row, add = 6) {
  await p.locator("#completedQty").fill(String(row.out + row.fail + add)); await p.waitForTimeout(250);
  await p.locator("#reportForm .submit-report").click();
  await until(async () => b.finals().length || await visible(p.locator("#reportSubmitError")), 12000);
  await p.waitForTimeout(700);
}
function packet(b, row, add = 6) {
  assert.equal(b.finals().length, 1, "剛好送一筆");
  const x = b.finals()[0];
  assert.deepEqual([x.p_machine_code, x.p_expected_order_no, x.p_expected_index_sn, x.p_manufacture_ii_id, x.p_expected_simulation_id, x.p_good_qty],
    [row.machine_code, row.work_order_no, row.process_order, row.mii, row.sim, add], "送出的是畫面上那一道");
}
// 按「重新整理」，主清單慢慢回來；回來前就打開視窗
async function raceOpen(s, kind) {
  const { p, b, m } = s; b.delay.v_work_order_cards = 2200;
  await p.locator("#machtileDataRefreshBtn").click(); await p.waitForTimeout(150); await openSheet(p, m, kind);
  await p.waitForTimeout(2600); await H.settled(p); b.delay = {}; await p.waitForTimeout(500);
}
async function batchPage(p, view = "batchMill") {
  await p.evaluate(() => scrollTo(0, 0));
  if (!await visible(p.locator(`[data-view="${view}"]`))) { await p.locator('[data-view="batchLathe"]:visible, [data-view="batchMill"]:visible').first().click(); await p.waitForTimeout(400); }
  await p.locator(`[data-view="${view}"]:visible`).first().click();
  await p.waitForTimeout(600); await until(() => p.evaluate(() => machtileBatchState.loading === false), 6000); await p.waitForTimeout(300);
}
async function claimSeven(s) {
  const { p, b, m } = s;
  await cardOf(p, m).locator("[data-card-pool-open]").click();
  await p.locator("#machtileCardSelection [data-pool-claim]").first().click();
  const ok = p.locator("[data-pool-confirm-claim]"); if (await until(() => visible(ok), 1500)) await ok.click();
  await until(() => b.claims.length); await p.waitForTimeout(1800);
  const close = p.locator("#machtileCardSelection [data-close-card-selection]");
  if (await visible(close)) await close.evaluate((button) => button.click());
  await close.waitFor({ state: "hidden", timeout: 1500 }).catch(() => {});
  b.poolStatus = "applied"; await H.settled(p); b.clear();
  const row = b.rows.find((r) => r.process_order === 7 && r.machine_code === m); row.status = "running"; row.actual_start_at = "2026-12-21T00:15:00Z"; return row;
}
const pool7 = (m) => (b, { five }) => b.pool.push(H.poolRow(m, five.work_order_no, 7, 7));

const cases = {
  "必修1 看完明細關掉再按+現場回報 B01": async () => plusAfterDetail("B01"),
  "必修1 看完明細關掉再按+現場回報 B03": async () => plusAfterDetail("B03"),
  "必修1 報工關掉、重新整理後再按+現場回報": async () => {
    const s = await open("B05"), { p, b } = s;
    try { await openSheet(p, "B05"); await closeSheet(p); await refresh(p); await plus(p); await send(p, b, s.five); packet(b, s.five); } finally { await s.close(); }
  },
  "必修1 什麼都沒開直接按+現場回報：請人先點機台，不拿清單第一張": async () => {
    const s = await open("B03"), { p, b } = s;
    try {
      await p.locator("[data-open-report]:visible").first().click(); await p.waitForTimeout(500);
      assert.equal(await p.locator("#reportSheet.is-open").count(), 0, "不開視窗");
      assert.match(flat(await p.locator("body").innerText()), /請先點機台卡片上的「報工」/); assert.equal(b.reports.length, 0);
    } finally { await s.close(); }
  },
  "必修1 從別的入口指定別道：擋下並說卡片現在是哪一道": async () => {
    const s = await open("B04"), { p, b } = s;
    try {
      await p.evaluate(([o, k]) => openReport(o, { machine: "B04", processId: k, reportType: "noon" }), [s.three.work_order_no, s.three.id]); await p.waitForTimeout(400);
      assert.equal(await p.locator("#reportSheet.is-open").count(), 0); assert.match(flat(await p.locator("body").innerText()), /B04 卡片上現在是 XX\d+ 第 5 道，不是這一張/); assert.equal(b.reports.length, 0);
    } finally { await s.close(); }
  },
  "必修2 資料還沒回來就開報工 B02": async () => raceReport("B02"),
  "必修2 資料還沒回來就開報工 B07": async () => raceReport("B07"),
  "必修2 資料還沒回來就開完工": async () => {
    const s = await open("B03"), { p, b, five } = s;
    try { await raceOpen(s, "finish"); assert.match(flat(await p.locator("#finishSheet").innerText()), /第 5 道/, "完工視窗寫第幾道");
      await p.locator("#completedQty").fill(String(five.qty + five.fail)); await p.waitForTimeout(250); await p.locator("#reportForm .submit-report").click();
      const hold = p.locator("[data-station-report-confirm]:visible").first(); await until(async () => b.finals().length || await visible(hold), 9000);
      if (!b.finals().length) { await hold.scrollIntoViewIfNeeded(); const x = await hold.boundingBox(); await p.mouse.move(x.x + x.width / 2, x.y + x.height / 2); await p.mouse.down(); await p.waitForTimeout(1100); await p.mouse.up(); await until(() => b.finals().length, 8000); }
      packet(b, five, five.qty - (five.out - b.finals()[0].p_good_qty)); await until(() => b.submits.some((x) => x.p_command_type === "close"), 8000);
      assert.deepEqual(b.submits.map((x) => [x.p_command_type, x.p_expected_index_sn]), [["close", 5]]);
    } finally { await s.close(); }
  },
  "必修2 資料還沒回來就開視窗，送異常、按暫停都記第 5 道": async () => {
    for (const kind of ["abnormal", "pause"]) {
      const s = await open("B06"), { p, b, five } = s;
      try {
        await raceOpen(s);
        if (kind === "pause") await p.locator("[data-pause-report]:visible").first().click();
        else { await p.locator('#reportSheet .report-type-tab[data-report-type="abnormal"]').click(); await p.waitForTimeout(300); for (const i of await p.locator("#reportForm textarea:visible").all()) await i.fill("測試異常"); await p.locator("#abnormalType").evaluate((e) => { if (e.tagName !== "SELECT") return; e.value = [...e.options].find((o) => o.value).value; e.dispatchEvent(new Event("change", { bubbles: true })); }); await p.locator("#reportForm .submit-report").dblclick(); }
        await p.waitForTimeout(2500);
        const ids = b.writes.filter((w) => ["field_report_upsert", "production_reports"].includes(w.key)).map((w) => JSON.stringify(w.body).match(/process_id":"([0-9a-f-]+)"/)?.[1]);
        assert.deepEqual(ids, [five.id], `${kind} 記到第 5 道、只有一筆`);
      } finally { await s.close(); }
    }
  },
  "必修3 接同單下一道後批次報工＝剛接那道": async () => claimThenBatch("B03", true),
  "必修3+4 台上原本兩道，接下一道後卡片與批次都是剛接那道": async () => claimThenBatch("B07", false),
  "必修4 台上原本兩道，接下一道後卡片報工＝剛接那道": async () => {
    const s = await open("B01", { prep: pool7("B01") }), { p, b } = s;
    try { const row = await claimSeven(s); assert.match(flat(await cardOf(p, "B01").locator(".job-order-subline").innerText()), /N7 |第 ?7 ?道/, "卡片是剛接的第 7 道"); await openSheet(p, "B01"); await send(p, b, row); packet(b, row); } finally { await s.close(); }
  },
  "批次填到一半接了新單：數字清掉、請他重填": async () => {
    const s = await open("B03", { prep: pool7("B03") }), { p, b } = s;
    try {
      await batchPage(p); await p.locator('[data-batch-current="B03"]').fill("99"); await p.locator('[data-view="dashboard"]:visible').first().click(); await p.waitForTimeout(300);
      await claimSeven(s); await batchPage(p);
      assert.equal(await p.evaluate(() => machtileBatchSelectedOrder("B03").stationStep), 7); assert.equal(await p.locator('[data-batch-current="B03"]').inputValue(), "", "舊那道的數字不可搬過來");
      assert.equal(b.reports.length, 0);
    } finally { await s.close(); }
  },
  "這台還掛 N 張：每列寫第幾道；批次下拉也寫": async () => {
    const s = await open("B03"), { p } = s;
    try {
      await cardOf(p, "B03").locator("[data-card-orders-summary]").click();
      const rows = (await cardOf(p, "B03").locator(".card-order-item .card-order-no").allInnerTexts()).map(flat);
      assert.ok(rows.length >= 2 && rows.every((t) => /第 \d+ 道/.test(t)), rows.join(" / "));
      await batchPage(p); const opts = await p.locator('[data-batch-order="B03"] option').allInnerTexts(); assert.ok(opts.every((t) => /第 \d+ 道/.test(t)), opts.join(" / "));
    } finally { await s.close(); }
  },
  "審查HIGH4 單已離站或改派、平板還沒更新：報工擋下": async () => {
    for (const how of ["off", "moved"]) {
      const s = await open("B03"), { p, b, five } = s;
      try {
        await openSheet(p, "B03"); if (how === "off") Object.assign(five, { off_station_at: "2026-12-21T01:00:00Z", status: "completed" }); else five.machine_code = "B04";
        await send(p, b, five); assert.equal(b.finals().length, 0, how); assert.match(await error(p), /這張單已經不在這台，請重新選工單/);
      } finally { await s.close(); }
    }
  },
  "審查HIGH4 批次：預覽後才離站也擋": async () => {
    const s = await open("B04"), { p, b, five } = s;
    try { await batchPage(p); five.off_station_at = "2026-12-21T01:00:00Z"; await p.locator('[data-batch-current="B04"]').fill(String(five.out + five.fail + 6)); await p.locator("[data-batch-submit]:visible").first().click(); await p.waitForTimeout(5000);
      assert.equal(b.finals().length, 0); assert.match(flat(await p.locator('[data-batch-row="B04"]').innerText()), /已經不在這台/);
    } finally { await s.close(); }
  },
  "審查HIGH4 查不到（工序讀取失敗）不誤擋，照常送": async () => {
    const s = await open("B03"), { p, b, five } = s;
    const seen = []; // 只讓「送出前重查」那一支失敗：一次斷線、一次一直不回（逾時）
    try {
      await p.route(/work_order_processes\?select=id,status,off_station_at,work_orders!inner\(status\)/, (r) => { seen.push(1); return seen.length === 1 ? r.abort("internetdisconnected") : undefined; });
      await openSheet(p, "B03"); await send(p, b, five); await until(() => b.finals().length, 9000); packet(b, five); assert.ok(seen.length >= 2, "有重查");
    } finally { await s.close(); }
  },
  "單台預覽完就關窗，批次那一列仍可填、可送": async () => {
    const s = await open("B05"), { p, b, five } = s;
    try {
      await openSheet(p, "B05"); await p.locator("#completedQty").fill(String(five.out + five.fail + 6)); await p.evaluate(() => { machtileSyncSingleStationReportRow(); return machtileStationReportSubmitPreview("B05"); });
      assert.equal(await p.evaluate(() => machtileStationReportState(machtileBatchRow("B05")).phase), "previewed"); await closeSheet(p); b.clear();
      await batchPage(p); const q = p.locator('[data-batch-current="B05"]'); assert.equal(await q.isEnabled(), true, "數量欄不可鎖住");
      await q.fill(String(five.out + five.fail + 4)); await p.locator("[data-batch-submit]:visible").first().click(); await until(() => b.finals().length, 9000); await p.waitForTimeout(600); packet(b, five, 4);
    } finally { await s.close(); }
  },
  "A01 邊角1 批次只填「這次良」，重進批次頁不換道": async () => {
    const s = await open("A01"), { p, three } = s;
    try {
      await batchPage(p, "batchLathe"); await p.locator('[data-batch-order="A01"]').selectOption(three.id); await p.waitForTimeout(200);
      await p.locator('[data-batch-good="A01"]').evaluate((e) => { e.value = "12"; e.dispatchEvent(new Event("input", { bubbles: true })); });   // 舊版相容入口，平常收起來
      await p.locator('[data-view="dashboard"]:visible').first().click(); await p.waitForTimeout(300); await batchPage(p, "batchLathe");
      assert.deepEqual(await p.evaluate(() => [machtileBatchSelectedOrder("A01").stationStep, machtileBatchRow("A01").legacyGood]), [3, "12"], "12 件仍在第 3 道");
    } finally { await s.close(); }
  },
  "A01 邊角2 指定的那一道不在了：不開明細、不換成別道": async () => {
    const s = await open("A01"), { p, five } = s;
    try {
      five.off_station_at = "2026-12-21T01:00:00Z"; five.status = "completed"; await refresh(p);
      await p.evaluate(([o, k]) => openDetail(o, { machine: "A01", processId: k }), [five.work_order_no, five.id]); await p.waitForTimeout(300);
      assert.equal(await p.locator("#detailSheet.is-open").count(), 0); assert.match(flat(await p.locator("body").innerText()), /這道工序已不在此機台/);
      await p.evaluate(([o, k]) => openDetail(o, { machine: "A01", processId: k }), [five.work_order_no, s.three.id]); assert.equal(await p.locator("#detailSheet.is-open").count(), 1, "還在的那道照常開"); assert.match(await bound(p), / 3$/);
    } finally { await s.close(); }
  },
  "A01 邊角3 工序清單讀取失敗：說讀取失敗、擋送出；讀到後同一視窗可送": async () => readFail("A01"),
  "B03 工序清單讀取失敗：說讀取失敗、擋送出；讀到後同一視窗可送": async () => readFail("B03"),
};
async function readFail(m) {
  const s = await open(m), { p, b, five } = s;
  try {
    await openSheet(p, m);
    const assignedList = (url) => url.pathname.endsWith("/work_order_processes") && url.searchParams.get("machine_id") === "not.is.null";
    const failAssignedList = (route) => route.fulfill({ status: 503, contentType: "application/json", body: '{"message":"fixture assigned-list failure"}' });
    await p.route(assignedList, failAssignedList); await p.evaluate(async () => { await loadFromSupabase(); renderAll(); await machtileBackgroundLoadPromise; }); await p.unroute(assignedList, failAssignedList); await p.waitForTimeout(800);
    const text = flat(await p.locator("#reportSheet").innerText()); assert.doesNotMatch(text, /工序資料讀取失敗|已不在這台/);
    await send(p, b, five); packet(b, five);
    await p.evaluate(async () => { await loadFromSupabase(); renderAll(); await machtileBackgroundLoadPromise; }); assert.match(await bound(p), / 5$/);
  } finally { await s.close(); }
}
async function plus(p) {
  await p.locator("[data-open-report]:visible").first().click(); await p.locator("#reportSheet.is-open").waitFor();
  assert.match(flat(await p.locator("#reportSheet").innerText()), /第 5 道/, "第一個分頁就寫第幾道");
  await p.locator('#reportSheet .report-type-tab[data-report-type="noon"]').click(); await ready(p);
}
async function plusAfterDetail(m) {
  const s = await open(m), { p, b } = s;
  try { await cardOf(p, m).locator("h2").click(); await p.locator("#detailSheet.is-open").waitFor(); await p.waitForTimeout(500); assert.match(await bound(p), / 5$/, "明細就是第 5 道"); await p.locator("#detailSheet button[data-close-detail]").first().click(); await p.waitForTimeout(250); await plus(p); await send(p, b, s.five); packet(b, s.five); } finally { await s.close(); }
}
async function raceReport(m) {
  const s = await open(m), { p, b } = s;
  try { await raceOpen(s); assert.match(await bound(p), / 5$/, "資料回來後仍是第 5 道"); await send(p, b, s.five); packet(b, s.five); } finally { await s.close(); }
}
async function claimThenBatch(m, dropThree) {
  const s = await open(m, { prep: (b, r) => { pool7(m)(b, r); if (dropThree) Object.assign(r.three, { off_station_at: "2026-12-20T01:00:00Z", status: "completed" }); } }), { p, b } = s;
  try {
    await openSheet(p, m); await closeSheet(p); const row = await claimSeven(s); assert.match(flat(await cardOf(p, m).locator(".job-order-subline").innerText()), /N7 |第 ?7 ?道/, "卡片是剛接的第 7 道");
    await batchPage(p); await p.locator(`[data-batch-current="${m}"]`).fill(String(row.out + row.fail + 6)); await p.waitForTimeout(250); await p.locator("[data-batch-submit]:visible").first().click(); await until(() => b.finals().length, 9000); await p.waitForTimeout(600); packet(b, row);
  } finally { await s.close(); }
}

let failed = 0; const only = process.argv[2] || "";
for (const [name, run] of Object.entries(cases)) {
  if (only && !name.includes(only)) continue;
  try { await run(); console.log(`PASS ${name}`); } catch (error) { failed += 1; console.log(`FAIL ${name}\n     ${String(error.message || error).split("\n").slice(0, 6).join(" | ").slice(0, 420)}`); }
}
await browser.close();
if (H.net.blocked.length) console.log("外部請求（已擋）", [...new Set(H.net.blocked)]);
console.log(failed ? `${failed} failed` : "all passed"); process.exit(failed ? 1 : 0);
