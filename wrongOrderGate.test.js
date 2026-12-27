// L-132 r3：共用鎖（一台一把）＋必傳 isStillWanted。真的執行 app.js 裡那一段，不是只比文字。
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const source = fs.readFileSync(path.join(__dirname, "app.js"), "utf8").replace(/\r\n/g, "\n");
const from = source.indexOf("const MACHTILE_WRONG_ORDER_PREFLIGHT_TIMEOUT_MS");
const to = source.indexOf("function machtileShowWrongOrderHint(");
assert.ok(from > 0 && to > from, "shared gate block exists");
const block = source.slice(from, to);
const tick = () => new Promise((resolve) => setImmediate(resolve));
const deferred = () => { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; };

function gate({ flag = true } = {}) {
  const screen = {}, buttons = [], toasts = [], warnings = [];
  const context = vm.createContext({
    config: { wrongOrderHintEnabled: flag }, state: { workOrders: [], assignedCardOrders: [] }, setTimeout, clearTimeout,
    document: { body: {}, getElementById: (id) => screen[id] || null, querySelector: () => null, querySelectorAll: () => buttons },
    MutationObserver: class { observe() {} disconnect() {} },
    console: { warn: (...args) => warnings.push(args.map(String).join(" ")) }, showToast: (text) => toasts.push(text), machtileTranslate: (key) => key,
    machtileStationCmd: { sheet: null }, machtileReturnClaim: { sheet: null }, machtileReportSheetOpenToken: "", machtileAuthState: { userId: "u" },
    machtileHmcAllOrdersState: { open: false }, CSS: { escape: (value) => value },
  });
  vm.runInContext(`${block}
    var hydrate = async () => {}, show = false, ask = async () => true;
    machtileWrongOrderHydrate = (orders) => hydrate(orders);
    machtileWrongOrderDecision = () => ({ show });
    machtileWrongOrderAsk = (...args) => ask(...args);`, context);
  context.state.workOrders.push({ processId: "P1", id: "W1", progressSource: { cardStepTotal: { done: 95 } } }, { processId: "P2", id: "W2", progressSource: { cardStepTotal: { done: 95 } } });
  const run = (options, send) => context.machtileConfirmWrongOrderBeforeAction({ entry: "t", machineCode: "A01", candidate: { processId: "P1" }, isStillWanted: () => true, ...options }, send);
  return { context, screen, buttons, toasts, warnings, run };
}

test("沒傳、丟例外、回傳不是 true：都不送，而且鎖有放開", async () => {
  for (const isStillWanted of [undefined, null, () => { throw new Error("boom"); }, () => false, () => undefined, () => 1, () => "true", async () => true]) {
    const g = gate(); let sent = 0;
    const result = await g.run({ isStillWanted }, async () => { sent += 1; });
    assert.equal(result.ok, false, String(isStillWanted)); assert.equal(sent, 0, String(isStillWanted));
    assert.equal((await g.run({}, async () => { sent += 1; })).ok, true, "可以再按一次"); assert.equal(sent, 1);
  }
});

test("等待前就上鎖：同單、不同單連點只送一筆、只問一次；別台不受影響", async () => {
  const g = gate(), wait = deferred(), sent = []; let asked = 0;
  g.context.hydrate = () => wait.promise; g.context.show = true; g.context.ask = async () => { asked += 1; return true; };
  const first = g.run({}, async () => sent.push("P1"));
  assert.equal((await g.run({}, async () => sent.push("dup"))).reason, "busy");
  assert.equal((await g.run({ candidate: { processId: "P2" }, machineCode: " a01 " }, async () => sent.push("other"))).reason, "busy");
  wait.resolve(); await first;
  assert.deepEqual(sent, ["P1"]); assert.equal(asked, 1);
});

test("鎖持有到送出結束，送出丟例外也會放開", async () => {
  const g = gate(), rpc = deferred();
  const first = g.run({}, () => rpc.promise); await tick(); await tick();
  assert.equal((await g.run({}, async () => assert.fail("must not send"))).reason, "busy");
  rpc.reject(new Error("network")); await assert.rejects(first, /network/);
  assert.equal((await g.run({}, async () => "again")).value, "again");
});

test("讀數量之後、使用者回答之後，各重查一次", async () => {
  for (const stage of ["hydrate", "ask"]) {
    const g = gate(); let wanted = true, sent = 0, asked = 0; g.context.show = true;
    g.context.hydrate = async () => { if (stage === "hydrate") wanted = false; };
    g.context.ask = async () => { asked += 1; wanted = false; return true; };
    assert.equal((await g.run({ isStillWanted: () => wanted }, async () => { sent += 1; })).reason, "not_wanted");
    assert.equal(sent, 0); assert.equal(asked, stage === "hydrate" ? 0 : 1, "已經不要了就不再跳提醒");
    assert.ok(g.toasts.includes("wrong_order_changed_not_sent"));
  }
});

test("讀數量失敗：照樣放行，但仍要通過重查", async () => {
  const g = gate(); let wanted = true, sent = 0; g.context.hydrate = async () => { throw new Error("503"); };
  assert.equal((await g.run({}, async () => { sent += 1; })).ok, true); assert.equal(sent, 1);
  g.context.hydrate = async () => { wanted = false; throw new Error("503"); };
  assert.equal((await g.run({ isStillWanted: () => wanted }, async () => { sent += 1; })).ok, false); assert.equal(sent, 1);
});

test("選回去重選：不送、可再按", async () => {
  const g = gate(); g.context.show = true; g.context.ask = async () => false;
  assert.equal((await g.run({}, async () => assert.fail("must not send"))).reason, "reselect");
  g.context.ask = async () => true; assert.equal((await g.run({}, async () => 1)).value, 1);
});

test("等待中關窗：舊的不送；馬上再按可以接手，而且只送新的", async () => {
  const g = gate(), waits = [deferred(), deferred()], sent = []; let n = 0;
  g.context.hydrate = () => waits[n++].promise;
  g.screen.machtileCardSelection = { old: true };
  const first = g.run({}, async () => sent.push("old"));
  g.screen.machtileCardSelection = { fresh: true };
  const second = g.run({}, async () => sent.push("new"));
  waits[1].resolve(); assert.equal((await second).ok, true);
  g.screen.machtileCardSelection = null;
  waits[0].resolve(); assert.equal((await first).ok, false);
  assert.deepEqual(sent, ["new"]);
});

test("等待中去按別台：前一台作廢，不會之後自己冒出來", async () => {
  const g = gate(), wait = deferred(), sent = [];
  g.context.hydrate = (orders) => (orders[0].processId === "P1" ? wait.promise : Promise.resolve());
  const first = g.run({}, async () => sent.push("A01"));
  await g.run({ machineCode: "A02", candidate: { processId: "P2" } }, async () => sent.push("A02"));
  wait.resolve(); assert.equal((await first).ok, false); assert.deepEqual(sent, ["A02"]);
});

test("送出途中視窗可關（pause）：關了就不能 resume，鎖可被接手", async () => {
  const g = gate(), wait = deferred(); let resumed = null; g.screen.machtileTakeoverSheet = {};
  const first = g.run({ candidate: null }, async (lock) => { lock.pause(); await wait.promise; resumed = lock.resume(); });
  assert.equal((await g.run({ candidate: null }, async () => assert.fail("still wanted"))).reason, "busy");
  g.screen.machtileTakeoverSheet = null;
  assert.equal((await g.run({ candidate: null }, async () => "ok")).value, "ok");
  g.screen.machtileTakeoverSheet = null; wait.resolve(); await first; assert.equal(resumed, false);
});

test("沿用外層的鎖（整批逐張）：不自鎖、不提早放，仍必傳檢查", async () => {
  const g = gate();
  await g.run({ candidate: null }, async (lock) => {
    assert.equal((await g.run({ lock })).ok, true);
    assert.equal((await g.run({ lock, isStillWanted: undefined })).reason, "no_check");
    assert.equal((await g.run({ lock, isStillWanted: () => false })).reason, "not_wanted");
    assert.equal((await g.run({}, async () => assert.fail("outer still holds"))).reason, "busy");
  });
  assert.equal((await g.run({}, async () => 1)).value, 1);
});

test("按鈕：處理中變灰＋確認中；重畫的新按鈕也是；結束後還原", async () => {
  const g = gate(), wait = deferred(); g.context.hydrate = () => wait.promise;
  const button = (id, disabled = false) => ({ dataset: { poolMachine: "A01" }, disabled, textContent: "接", hasAttribute: () => false, closest: () => null, matches: (selector) => selector === id });
  const pressed = button("one"), other = button("two"), blocked = button("one", true);
  g.buttons.push(pressed, other, blocked);
  const first = g.run({ pressed: "one" }, async () => {});
  assert.deepEqual([pressed.disabled, pressed.textContent, other.disabled, other.textContent, blocked.textContent], [true, "wrong_order_confirming", true, "接", "接"]);
  const redrawn = button("one"); g.buttons.splice(0, 1, redrawn); g.context.machtileWrongOrderPaint();
  assert.deepEqual([redrawn.disabled, redrawn.textContent], [true, "wrong_order_confirming"]);
  wait.resolve(); await first;
  assert.deepEqual([redrawn.disabled, redrawn.textContent, other.disabled, blocked.disabled], [false, "接", false, true]);
});

test("開關關：直接送、不檢查、不上鎖、不碰按鈕", async () => {
  const g = gate({ flag: false }); let sent = 0; g.context.hydrate = async () => assert.fail("no read");
  g.context.document.querySelectorAll = () => assert.fail("no paint");
  await Promise.all([g.run({ isStillWanted: undefined }, async (lock) => { assert.equal(lock, null); sent += 1; }), g.run({}, async () => { sent += 1; })]);
  assert.equal(sent, 2);
});

// 每一個呼叫位置：都傳 isStillWanted，而且在共用函式之前沒有任何等待
const callSites = [
  ["machtileClaimDispatchPool", ["pool_claim"]], ["machtileReplaceStoppedDispatchPool", ["pool_replace_stopped"]],
  ["machtileTakeoverSubmitCandidate", ["takeover"]], ["machtileStandardFinishClaim", ["finish_next"]], ["machtileStationCmdOpen", ["start_card"]],
  ["machtileStationCmdSubmit", ["start_submit"]], ["machtileHmcBatchStartOne", ["hmc_batch_pool", "hmc_batch_order"]],
  ["machtileHmcSubmitBatchStart", ["hmc_batch"]], ["machtileHmcClaimThenStart", ["hmc_single"]],
];
test("每個入口都走共用函式並傳 isStillWanted", () => {
  const found = [];
  for (const [name, entries] of callSites) {
    const start = source.indexOf(`async function ${name}(`); assert.ok(start > 0, name);
    const text = source.slice(start, source.indexOf("\n}\n", start));
    const calls = text.split("await machtileConfirmWrongOrderBeforeAction(").slice(1);
    assert.equal(calls.length, entries.length, `${name} call count`);
    calls.forEach((call, index) => {
      assert.ok(call.includes(`entry: "${entries[index]}"`), `${name}: ${entries[index]}`);
      assert.match(call, /isStillWanted:? ?/, `${name} passes isStillWanted`); found.push(entries[index]);
    });
    if (name !== "machtileHmcBatchStartOne") {   // 整批逐張用外層已經上好的鎖
      const before = text.slice(0, text.indexOf("await machtileConfirmWrongOrderBeforeAction(")).replace(/if \(machtileTakeoverActive\(code\) && type === "stop"[^\n]*\n/, "");
      assert.doesNotMatch(before.replace(/\/\/[^\n]*/g, ""), /\bawait\b/, `${name}: no wait before the lock`);
    }
  }
  const total = source.split("machtileConfirmWrongOrderBeforeAction(").length - 2;   // 扣掉定義本身
  assert.equal(total, found.length, "沒有漏列的呼叫位置");
});

const functionSource = (name) => { const start = source.search(new RegExp(`(?:async )?function ${name}\\(`)); assert.ok(start > 0, name); return source.slice(start, source.indexOf("\n}\n", start) + 2); };

// 接單成功後等工廠確認：登入失效／換人（卡片還開著、resume 是 false）→ 卡片要能關、不可停在送出中
test("HMC 單張：接單後鎖不能繼續時，卡片離開送出中並說明已接單未開工；卡片已關則不動", async () => {
  for (const open of [true, false]) {
    let confirms = 0, resumes = 0;
    const order = { id: "W1", stationStep: 2, dispatchPoolStatus: "accepted" };
    const sheet = { code: "B01", type: "start", phase: "confirm", order, fields: { orderNo: "W1", step: 2 }, dailyStart: null, hmcClaim: { sourceKey: "S", claimed: true, uncertain: false, running: false, waiting: false, ready: false } };
    const context = vm.createContext({ console, setTimeout, sheet, config: {}, MACHTILE_PENDING_CLAIM_MAX_MS: 1000, document: { querySelector: () => null },
      machtileStationCmd: { sheet }, machtileHmcText: (key) => key, machtileStationCmdRenderSheet() {}, machtileHmcClaimQtyOk: () => true,
      machtileHmcFindClaimed: () => order, machtilePoolClaimContext: () => ({ pending: false, stale: false }), machtileStationCmdConfirm: () => { confirms += 1; } });
    vm.runInContext(functionSource("machtileHmcClaimThenStartSend"), context);
    await context.machtileHmcClaimThenStartSend(sheet, { pause() { if (!open) context.machtileStationCmd.sheet = null; }, resume() { resumes += 1; return false; } });
    assert.equal(confirms, 0, "不可開工"); assert.equal(sheet.hmcClaim.running, false);
    if (open) assert.deepEqual([sheet.phase, sheet.errorText, sheet.canRetry, resumes], ["sendError", "claimed_not_started", true, 1]);
  }
});

// 剛完工：這台自己由忙變閒不算狀況變了；其他任何變動照擋
test("完工後接下一張：只放行自己剛完工的忙→閒", async () => {
  const item = { work_order_no: "W1", process_order: 3, source_status: "pending", eligible_machine_codes: ["A01"] };
  const finished = { id: "W1", stationStep: 2 }, other = { id: "W9", stationStep: 1 };
  const run = async (before, after) => {
    const close = { identity: { orderNo: "W1", partNo: "P", indexSn: 2 }, nextStep: { case: "same_class_here", canClaimHere: true, poolItemId: "S", nextIndexSn: 3 }, claim: null };
    const flow = { close }; let live = { item, status: "running", order: finished, ...before }, wanted;
    const context = vm.createContext({ config: { wrongOrderHintEnabled: true }, machtileBatchRow: () => ({}), machtileStationReportState: () => flow, machtileStandardFinishEnabled: () => true,
      machtileStationCmdMachineByCode: () => ({ status: live.status, order: live.order }), machtileStandardFinishClaimSend() {},
      machtileWrongOrderPoolState: () => (live.item ? JSON.stringify([live.item.work_order_no, live.item.process_order, live.item.source_status, live.item.eligible_machine_codes, live.status === "idle" && !live.order]) : ""),
      machtileConfirmWrongOrderBeforeAction: async (options) => { live = { ...live, ...after }; if (after.replaceClose) flow.close = { ...close }; wanted = options.isStillWanted(); } });
    vm.runInContext(functionSource("machtileStandardFinishClaim"), context);
    await context.machtileStandardFinishClaim("A01"); return wanted;
  };
  const idle = { status: "idle", order: null };
  assert.equal(await run({}, {}), true, "沒變");
  assert.equal(await run({}, idle), true, "自己剛完工的單離開、變閒");
  assert.equal(await run({ order: null }, idle), true, "單先離開、狀態晚一點才變閒");
  assert.equal(await run(idle, { status: "running", order: other }), false, "閒→被別張佔走");
  assert.equal(await run({ order: other }, idle), false, "原本在做別張");
  assert.equal(await run({ status: "maintenance", order: null }, idle), false, "維修→閒不是完工造成");
  assert.equal(await run({}, { ...idle, item: null }), false, "單被拿走");
  for (const change of [{ work_order_no: "W2" }, { process_order: 4 }, { source_status: "returned" }, { eligible_machine_codes: ["A02"] }]) assert.equal(await run({}, { ...idle, item: { ...item, ...change } }), false, JSON.stringify(change));
  assert.equal(await run({}, { ...idle, replaceClose: true }), false, "完工結果已換");
});
