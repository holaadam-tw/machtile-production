import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const root = path.dirname(fileURLToPath(import.meta.url));
const moduleSpec = process.env.MACHTILE_PLAYWRIGHT_MODULE ? pathToFileURL(process.env.MACHTILE_PLAYWRIGHT_MODULE).href : "playwright";
const imported = await import(moduleSpec);
const { chromium } = imported.default || imported;
const mime = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json" };
const server = createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  const file = path.resolve(root, `.${decodeURIComponent(url.pathname === "/" ? "/index.html" : url.pathname)}`);
  if (!file.startsWith(root + path.sep)) { res.writeHead(403); res.end(); return; }
  try { const body = await readFile(file); res.writeHead(200, { "Content-Type": mime[path.extname(file)] || "application/octet-stream" }); res.end(body); }
  catch { res.writeHead(404); res.end(); }
});
await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
const base = `http://127.0.0.1:${server.address().port}/`;
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 900, height: 900 }, serviceWorkers: "block" });
await context.route("**/config.js*", route => route.fulfill({ contentType: "text/javascript", body: "window.MACHTILE_CONFIG={useSupabase:false,disableServiceWorker:true,reportQtyJumpWarnEnabled:false,homeOvertimeCardEnabled:false};" }));
const page = await context.newPage();
const errors = [];
page.on("pageerror", error => errors.push(error.message));
await page.goto(base, { waitUntil: "domcontentloaded" });
await page.waitForFunction(() => document.querySelectorAll("#workOrderGrid article").length > 0);
let checks = 0;
function check(value, label) { assert.ok(value, label); checks++; console.log(`PASS ${label}`); }


const run = (fn, arg) => page.evaluate(fn, arg);
await run(() => {
  config.enableQtySanityConfirm = undefined;
  config.reportQtyJumpWarnEnabled = false;
  const order = state.workOrders[0];
  selectedOrder = order;
  order.total = 562;
  activeReportType = "noon";
  window.__prompts = [];
  window.__answer = true;
  window.confirm = (text) => { window.__prompts.push(text); return window.__answer; };
  window.__setup = (reported, failReported, ready = true) => {
    reportTotalState = { status: ready ? "ready" : "error", reported, failReported, start: null, processId: String(order.processId || "") };
    document.getElementById("defectQty").value = "";
  };
  window.__ask = (delta, bad = "") => {
    window.__prompts = [];
    document.getElementById("defectQty").value = String(bad);
    const ok = machtileConfirmReportQtyJump({ valid: true, delta });
    return { ok, prompts: window.__prompts.slice() };
  };
});
const ask = (delta, bad) => run(([d, b]) => window.__ask(d, b), [delta, bad ?? ""]);
const setup = (...args) => run((a) => window.__setup(...a), args);

await setup(0, 0);
let r = await ask(4777);
check(r.prompts.length === 1 && r.prompts[0] === "這張單 562 件，你填完會變 4777 件，確定沒打錯？", "562 typed 4777 asks once with exact Chinese text");
check(r.ok === true, "confirm yes lets submission continue");
await run(() => { window.__answer = false; });
check((await ask(4777)).ok === false, "confirm no blocks submission");
await run(() => { window.__answer = true; });
check((await ask(700)).prompts.length === 0, "562 typed 700 does not ask");
check((await ask(843)).prompts.length === 0 && (await ask(844)).prompts.length === 1, "1.5x boundary: 843 silent, 844 asks");
await setup(600, 0);
check((await ask(4177)).prompts.length === 1, "already reported over the order still asks");
await setup(300, 20);
r = await ask(4400, 57);
check(r.prompts.length === 1 && r.prompts[0].includes("變 4777 件"), "cumulative = reported + failReported + good + defect (no double counting)");
await setup(0, 0, false);
check((await ask(4777)).prompts.length === 0, "unreadable reported stays silent");
await setup(0, 0);
await run(() => { state.workOrders[0].total = 0; });
check((await ask(4777)).prompts.length === 0, "unreadable order quantity stays silent");
await run(() => { state.workOrders[0].total = 562; });
// no dependency on start time or cycle time: cycle 0, no activity
await run(() => { config.reportQtyJumpWarnEnabled = true; document.getElementById("cycleMinutes").value = "0"; document.getElementById("cycleSeconds").value = "0"; });
check((await ask(4777)).prompts.length === 1, "asks without start time or cycle time");
// jump warning also true -> only one prompt
await run(() => {
  const order = state.workOrders[0];
  order.pureCycleSec = 60;
  document.getElementById("cycleMinutes").value = "1";
  document.getElementById("cycleSeconds").value = "0";
  machtileCardPickState.activityByKey.set(MachTileCardActiveOrderCore.orderKey(order), { actualStartAt: new Date(Date.now() - 600000).toISOString() });
});
r = await ask(4777);
check(r.prompts.length === 1 && r.prompts[0].includes("562"), "jump warning and sanity both true prompts only once");
r = await ask(300);
check(r.prompts.length === 1 && r.prompts[0].includes("這次加"), "ordinary jump warning still works alone");
await run(() => { config.enableQtySanityConfirm = false; });
r = await ask(4777);
check(r.prompts.length === 1 && r.prompts[0].includes("這次加"), "flag false turns sanity off (jump warning remains)");
await run(() => { config.enableQtySanityConfirm = true; config.reportQtyJumpWarnEnabled = false; });
await run(() => { window.__origViewAs = window.machtileViewAsActive; window.machtileViewAsActive = () => true; });
check((await ask(4777)).prompts.length === 0, "view-as (admin preview) never prompts");
await run(() => { window.machtileViewAsActive = window.__origViewAs; });
check((await ask(4777)).prompts.length === 1, "prompt returns after view-as ends");
// ---- 本地確認通過 → 送出預帶 EXCEEDS_ORDER_QTY（避免伺服器旗標開時問第二次）----
const acksFor = (good, bad = 0) => run(([g, b]) => machtileQtySanityAcks(state.workOrders[0], g, b), [good, bad]);
await setup(0, 0);
await run(() => { window.__answer = true; });
await ask(4777);
check(JSON.stringify(await acksFor(4777)) === '["EXCEEDS_ORDER_QTY"]', "confirmed absurd qty pre-attaches EXCEEDS_ORDER_QTY");
check((await acksFor(4776)).length === 0 && (await acksFor(4777, 3)).length === 0, "changed qty after confirm carries no ack");
await ask(300);
check((await acksFor(4777)).length === 0 && (await acksFor(300)).length === 0, "no local confirm (normal qty) carries no ack");
await run(() => { window.__answer = false; });
await ask(4777);
check((await acksFor(4777)).length === 0, "declined confirm carries no ack");
await run(() => { window.__answer = true; config.enableQtySanityConfirm = false; });
await ask(4777);
check((await acksFor(4777)).length === 0, "flag false carries no ack");
await run(() => { config.enableQtySanityConfirm = true; window.machtileViewAsActive = () => true; });
await ask(4777);
check((await acksFor(4777)).length === 0, "view-as carries no ack");
await run(() => { window.machtileViewAsActive = window.__origViewAs; });
await ask(4777);
check((await run(() => {
  const core = machtileStationReportCore();
  const row = { good: 4777, bad: 0 };
  const form = { ...machtileStationReportContext(state.workOrders[0], "B03") || {}, goodQty: 4777, failQty: 0, failReasonCode: null, reportNote: null,
    acks: machtileQtySanityAcks(state.workOrders[0], row.good, row.bad), clientGuardSnapshot: null };
  return form.acks.join(",");
})) === "EXCEEDS_ORDER_QTY", "ack list is exactly EXCEEDS_ORDER_QTY (other ack codes untouched)");

// Acknowledgements are scoped to the work order, process, and current Taipei day.
const rollover = await run(() => {
  const order = state.workOrders[0];
  const original = { id: order.id, processId: order.processId };
  const realFactoryDateIso = machtileFactoryDateIso;
  let today = "2026-12-20";
  machtileFactoryDateIso = () => today;
  window.__answer = true;
  window.__prompts = [];
  const first = machtileConfirmReportQtyJump({ valid: true, delta: 4777 });
  window.__prompts = [];
  const sameDay = machtileConfirmReportQtyJump({ valid: true, delta: 4777 });
  const sameDayPrompts = window.__prompts.length;
  const sameDayAck = machtileQtySanityAcks(order, 4777).length === 1;
  today = "2026-12-21";
  const nextDayAckGone = machtileQtySanityAcks(order, 4777).length === 0;
  window.__answer = false;
  window.__prompts = [];
  let sent = 0;
  if (machtileConfirmReportQtyJump({ valid: true, delta: 4777 })) sent += 1;
  const nextDayPrompts = window.__prompts.length;
  const staleAckCleared = machtileQtySanityAcks(order, 4777).length === 0;
  window.__answer = true;
  order.id = `${original.id}-OTHER`;
  window.__prompts = [];
  machtileConfirmReportQtyJump({ valid: true, delta: 4777 });
  const otherOrderPrompts = window.__prompts.length;
  order.id = original.id;
  order.processId = original.processId;
  machtileFactoryDateIso = realFactoryDateIso;
  return { first, sameDay, sameDayAck, nextDayAckGone, sameDayPrompts, nextDayPrompts, sent, staleAckCleared, otherOrderPrompts };
});
check(rollover.first && rollover.sameDay && rollover.sameDayPrompts === 1, "every submission with an outrageous total asks, even the same quantity on the same day");
check(rollover.nextDayPrompts === 1 && rollover.sent === 0 && rollover.staleAckCleared, "next Taipei day asks again, sends zero when declined, and clears stale ack");
check(rollover.sameDayAck && rollover.nextDayAckGone, "yesterday's confirmation is not attached to today's request");
check(rollover.otherOrderPrompts === 1, "different work order with same process and quantity asks again");
const vi = await run(() => { localStorage.setItem("machtile.language", "vi"); return machtileTranslate("report_qty_sanity_confirm", { total: 562, after: 4777 }); });
check(typeof vi === "string" && vi.length > 0 && vi.includes("562") && vi.includes("4777"), "key resolves with both quantities");
const src = await run(async () => (await (await fetch("./app.js")).text()));
const batchBody = src.slice(src.indexOf("async function machtileSubmitBatchReport"), src.indexOf("async function machtileSubmitBatchReport") + 9000);
check(batchBody.includes("machtileQtySanityRecord(model.order, v.good, v.bad, confirmed)"), "batch records the local confirm for acks");
check(batchBody.includes("machtileQtySanityWarning") && batchBody.indexOf("machtileQtySanityWarning") < batchBody.indexOf("送出 ${toSend.length} 台"), "batch submit asks before the generic batch confirm");
check(errors.length === 0, `no browser errors: ${errors.join(" | ")}`);
console.log(`QTY_SANITY_BROWSER_PASS checks=${checks}`);
await context.close();
await browser.close();
await new Promise(resolve => server.close(resolve));
