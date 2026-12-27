import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { launch, makeBackend, open, openAction, problems, until } from "./hmcAllOrdersFixture.mjs";

const self = await readFile(fileURLToPath(import.meta.url), "utf8");
const actionName = "machtile" + "(?:HmcBatchStartOne|HmcSubmitBatchStart|HmcClaimThenStart|StationCmdOpen)";
assert.doesNotMatch(self, new RegExp(`(?:evaluate\\s*\\([^)]*=>[^)]*${actionName}|function\\s+${actionName}|${actionName}\\s*=)`, "s"), "test must not invoke, wrap, or replace action functions");
const drawPattern = ["create" + "Element\\s*\\(\\s*[\\\"']button", "insert" + "AdjacentHTML", "inner" + "HTML\\s*="].join("|");
assert.doesNotMatch(self, new RegExp(drawPattern), "test must not draw buttons");

const W = n => `DEMO-2612-${String(n).padStart(4, "0")}`;
const cfg = flag => ({ wrongOrderHintEnabled: flag, wrongOrderHintRemainingQty: 5, wrongOrderHintRemainingPercent: 5, wrongOrderHintStaleDays: 7 });
const hint = page => page.locator("[data-wrong-order-hint]");
const batchSubmit = page => page.locator("#hmcAllOrdersSheet [data-hmcall-action-submit]");
const batchCheck = (page, wo = W(101)) => page.locator(`[data-hmcall-pick-row="${wo}"] [data-hmcall-action-check]`);
const poolButton = (page, wo = W(201)) => page.locator(`[data-hmcall-pool-row="${wo}"] [data-hmcall-pool]`);
const cmdConfirm = page => page.locator("#machtileStationCmdSheet [data-station-cmd-confirm]");
const commands = be => be.commands("start");
const warnMessages = [];

function prepare(be, { done = 195 } = {}) {
  const pool = be.pool[0];
  const current = be.of(W(101));
  Object.assign(current, { reported: done, partNo: pool.part_no, sn: pool.process_order, process: pool.operation_name });
  current.lastReport = be.now();
  const newer = be.of(W(102));
  newer.partNo = current.partNo;
  newer.sn = current.sn;
  newer.process = current.process;
  Object.assign(be.pool[1], { work_order_no: newer.wo, process_order: newer.sn, part_no: newer.partNo, part_name: newer.part });
  be.add({ wo: pool.work_order_no, partNo: pool.part_no, part: pool.part_name, sn: pool.process_order, process: pool.operation_name, planned: pool.quantity, reported: done, machine: "", status: "pending", started: null, lastReport: new Date(be.clock() - 8 * 86400000).toISOString() });
}

async function scenario({ flag = true, done = null, delay = 0, fail = 0, throwRead = false, single = false } = {}) {
  const be = makeBackend();
  const effectiveDone = done ?? (single ? 235 : 195);
  prepare(be, { done: effectiveDone });
  const opened = await open(be, { cfg: cfg(flag), dailyStartFlag: ["B01", "B02"] });
  const { page } = opened;
  page.on("console", message => { if (message.type() === "warning") warnMessages.push(message.text()); });
  const prior = be.hooks.any;
  be.hooks.any = async (p, body, query) => {
    if (p === "/rpc/card_step_total_progress") {
      if (delay) await new Promise(resolve => setTimeout(resolve, delay));
      if (throwRead) return { abort: true };
      if (fail) return { status: fail, body: { message: "simulated quantity read failure" } };
      return { body: (body.p_process_ids || []).map(process_id => ({ process_id, total_output: effectiveDone, machine_output: effectiveDone, other_output: 0 })) };
    }
    return prior?.(p, body, query);
  };
  await page.evaluate(() => { for (const order of [...state.workOrders, ...state.assignedCardOrders]) delete order.progressSource?.cardStepTotal; });
  await openAction(page, "start", "B01");
  if (single) await poolButton(page, W(201)).click();
  else { await batchCheck(page).check(); }
  return { ...opened, page, be };
}

async function clickBatch(page, times = 1) {
  for (let i = 0; i < times; i += 1) await batchSubmit(page).click({ force: i > 0 }).catch(() => {});
}
async function clickSingle(page, times = 1) {
  const daily = page.locator("#machtileStationCmdSheet [data-station-cmd-daily-qty]");
  if (await daily.count()) await daily.fill("0");
  for (let i = 0; i < times; i += 1) await cmdConfirm(page).click({ force: i > 0 }).catch(() => {});
}
async function waitSent(be, n = 1) { await until(() => commands(be).length >= n, `${n} start request`, 20000); }
async function close(opened) { await opened.close(); }
async function reopenBoth(page) {
  for (const code of ["B01", "B02"]) {
    if (await page.locator("#hmcAllOrdersSheet [data-hmcall-close]").count()) await page.locator("#hmcAllOrdersSheet [data-hmcall-close]").first().click().catch(() => {});
    if (await page.locator("#machtileStationCmdSheet [data-station-cmd-close]").count()) await page.locator("#machtileStationCmdSheet [data-station-cmd-close]").click().catch(() => {});
    await openAction(page, "start", code);
    await page.locator("#hmcAllOrdersSheet .hmcall-sheet").waitFor();
  }
}

const tests = [];
const test = (name, fn) => tests.push({ name, fn });

test("batch hint reselect sends zero", async () => {
  const s = await scenario(); try { await clickBatch(s.page); await hint(s.page).waitFor(); await hint(s.page).locator("[data-wrong-order-switch],[data-wrong-order-reselect]").first().click(); await s.page.waitForTimeout(250); assert.equal(commands(s.be).length, 0); } finally { await close(s); }
});
test("batch hint continue sends exactly one batch", async () => {
  const s = await scenario(); try { await clickBatch(s.page); await hint(s.page).waitFor(); await hint(s.page).locator("[data-wrong-order-keep]").click(); await waitSent(s.be); assert.equal(commands(s.be).length, 1); } finally { await close(s); }
});
test("batch below thresholds has no hint and sends one", async () => {
  const s = await scenario({ done: 189 }); try { await clickBatch(s.page); await waitSent(s.be); assert.equal(await hint(s.page).count(), 0); assert.equal(commands(s.be).length, 1); } finally { await close(s); }
});
test("batch flag off has no hint and sends one", async () => {
  const s = await scenario({ flag: false }); try { await clickBatch(s.page); await waitSent(s.be); assert.equal(await hint(s.page).count(), 0); assert.equal(commands(s.be).length, 1); } finally { await close(s); }
});
for (const [label, options] of [["503", { fail: 503 }], ["timeout", { delay: 3300 }], ["exception", { throwRead: true }]]) test(`batch ${label} fail-open warns and sends one`, async () => {
  const before = warnMessages.length, s = await scenario(options); try { await clickBatch(s.page); await waitSent(s.be); assert.equal(commands(s.be).length, 1); assert.ok(warnMessages.length > before, "console.warn expected"); await reopenBoth(s.page); } finally { await close(s); }
});
test("batch delayed quantity read double click sends one batch", async () => {
  const s = await scenario({ delay: 700, done: 189 }); try { await batchSubmit(s.page).evaluate(el => { el.click(); el.click(); }); await waitSent(s.be); await s.page.waitForTimeout(1000); assert.equal(commands(s.be).length, 1); await reopenBoth(s.page); } finally { await close(s); }
});
test("batch close during delayed read sends zero and B01/B02 remain openable", async () => {
  const s = await scenario({ delay: 700 }); try { await clickBatch(s.page); await s.page.locator("#hmcAllOrdersSheet [data-hmcall-close]").last().click(); await s.page.waitForTimeout(1100); assert.equal(commands(s.be).length, 0); await reopenBoth(s.page); } finally { await close(s); }
});
test("batch close during delayed read then reopen and submit sends only the new batch", async () => {
  const s = await scenario({ delay: 700, done: 189 }); try {
    await clickBatch(s.page);
    await s.page.locator("#hmcAllOrdersSheet [data-hmcall-close]").last().click();
    await openAction(s.page, "start", "B01");
    await batchCheck(s.page).check();
    await clickBatch(s.page);
    await waitSent(s.be);
    await s.page.waitForTimeout(1100);
    assert.equal(commands(s.be).length, 1);
  } finally { await close(s); }
});
test("batch retry after a rejected batch can be closed during delayed read", async () => {
  const s = await scenario({ delay: 700, done: 189 }); try {
    const prior = s.be.hooks.any; let submits = 0;
    s.be.hooks.any = async (p, body, query) => {
      if (p === "/rpc/machtile_submit_station_command") { submits += 1; return { status: 400, body: { message: "SIMULATED_REJECT" } }; }
      return prior?.(p, body, query);
    };
    await clickBatch(s.page);
    await until(() => submits === 1, "first batch rejected", 20000);
    await s.page.waitForTimeout(500);
    if (!await batchCheck(s.page).isChecked()) await batchCheck(s.page).check();
    await s.page.evaluate(() => { for (const order of [...state.workOrders, ...state.assignedCardOrders]) delete order.progressSource?.cardStepTotal; });
    await batchSubmit(s.page).click();
    await s.page.locator("#hmcAllOrdersSheet [data-hmcall-close]").last().click();
    await s.page.waitForTimeout(200);
    assert.equal(await s.page.locator("#hmcAllOrdersSheet .hmcall-sheet").isVisible().catch(() => false), false, "sheet closes during preflight");
    await s.page.waitForTimeout(1100);
    assert.equal(submits, 1, "the cancelled retry never sends");
    await reopenBoth(s.page);
  } finally { await close(s); }
});
test("batch machine switch during delayed read sends zero", async () => {
  const s = await scenario({ delay: 700 }); try { await clickBatch(s.page); await s.page.locator("#hmcAllOrdersSheet [data-hmcall-close]").last().click(); await openAction(s.page, "start", "B02"); await s.page.waitForTimeout(1100); assert.equal(commands(s.be).length, 0); await reopenBoth(s.page); } finally { await close(s); }
});
test("batch selection change during delayed read sends zero", async () => {
  const s = await scenario({ delay: 700 }); try { await clickBatch(s.page); await batchCheck(s.page).evaluate(el => { el.disabled = false; el.click(); }); await s.page.waitForTimeout(1100); assert.equal(commands(s.be).length, 0); await reopenBoth(s.page); } finally { await close(s); }
});
test("batch candidate disappears during delayed read sends zero", async () => {
  const s = await scenario({ delay: 700 }); try { await clickBatch(s.page); s.be.of(W(101)).off = true; await s.page.reload({ waitUntil: "domcontentloaded" }); await s.page.waitForTimeout(1200); assert.equal(commands(s.be).length, 0); await reopenBoth(s.page); } finally { await close(s); }
});

test("single hint reselect sends zero", async () => {
  const s = await scenario({ single: true }); try { await clickSingle(s.page); await hint(s.page).waitFor(); await hint(s.page).locator("[data-wrong-order-switch],[data-wrong-order-reselect]").first().click(); await s.page.waitForTimeout(250); assert.equal(commands(s.be).length, 0); assert.equal(s.be.claims.length, 0); } finally { await close(s); }
});
test("single hint continue sends exactly one", async () => {
  const s = await scenario({ single: true }); try { await clickSingle(s.page); await hint(s.page).waitFor(); await hint(s.page).locator("[data-wrong-order-keep]").click(); await waitSent(s.be); assert.equal(commands(s.be).length, 1); assert.equal(s.be.claims.length, 1); } finally { await close(s); }
});
test("single below thresholds has no hint and sends one", async () => {
  const s = await scenario({ single: true, done: 189 }); try { await clickSingle(s.page); await waitSent(s.be); assert.equal(await hint(s.page).count(), 0); assert.equal(commands(s.be).length, 1); } finally { await close(s); }
});
test("single flag off has no hint and sends one", async () => {
  const s = await scenario({ single: true, flag: false }); try { await clickSingle(s.page); await waitSent(s.be); assert.equal(await hint(s.page).count(), 0); assert.equal(commands(s.be).length, 1); } finally { await close(s); }
});
for (const [label, options] of [["503", { fail: 503 }], ["timeout", { delay: 3300 }]]) test(`single ${label} fail-open warns and sends one`, async () => {
  const before = warnMessages.length, s = await scenario({ ...options, single: true }); try { await clickSingle(s.page); await waitSent(s.be); assert.equal(commands(s.be).length, 1); assert.ok(warnMessages.length > before, "console.warn expected"); } finally { await close(s); }
});
test("single confirm double click sends one", async () => {
  const s = await scenario({ single: true, flag: false }); try { await clickSingle(s.page, 2); await waitSent(s.be); await s.page.waitForTimeout(500); assert.equal(commands(s.be).length, 1); assert.equal(s.be.claims.length, 1); } finally { await close(s); }
});

await launch();
const only = process.argv.slice(2).join(" ");
let pass = 0; const failed = [];
for (const entry of tests.filter(x => !only || x.name.includes(only))) {
  problems.length = 0;
  try { await entry.fn(); assert.deepEqual(problems, [], "no page errors or external network"); pass += 1; console.log(`PASS ${entry.name}`); }
  catch (error) { failed.push(entry.name); console.log(`FAIL ${entry.name}\n${String(error.stack || error)}`); }
}
console.log(`${failed.length ? "FAILED" : "L132_HMC_BUTTONS_PASS"} ${pass}/${pass + failed.length}${failed.length ? ` failed: ${failed.join(" | ")}` : ""}`);
process.exit(failed.length ? 1 : 0);
