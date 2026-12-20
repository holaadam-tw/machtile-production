// 完工防呆（closeShortGuardCore.js）純邏輯＋config／i18n／index.html 接線測試。不連任何後端。
// `node --test closeShortGuardCore.test.js`
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const core = require("./closeShortGuardCore.js");
const i18n = require("./i18n.js");

const zh = JSON.parse(fs.readFileSync(path.join(__dirname, "locales/zh-Hant.json"), "utf8"));
const vi = JSON.parse(fs.readFileSync(path.join(__dirname, "locales/vi.json"), "utf8"));
const app = fs.readFileSync(path.join(__dirname, "app.js"), "utf8");
const html = fs.readFileSync(path.join(__dirname, "index.html"), "utf8");

test("new-environment defaults stay off; production config keeps the owner-approved A05 + B01-B07 rollout", () => {
  const example = fs.readFileSync(path.join(__dirname, "config.example.js"), "utf8");
  assert.match(example, /\r?\n\s*enableCloseShortGuard: false,/, "config.example.js safe flag default");
  assert.match(example, /\r?\n\s*closeShortGuardMachines: \[\],/, "config.example.js safe machine default");

  // Owner enabled A05 on 2026-12-03; this checks the deliberate production rollout without redefining it as the default.
  const production = fs.readFileSync(path.join(__dirname, "config.js"), "utf8");
  assert.match(production, /\r?\n\s*enableCloseShortGuard: true,/, "config.js production flag");
  assert.match(production, /\r?\n\s*closeShortGuardMachines: \["A05", "B01", "B02", "B03", "B04", "B05", "B06", "B07"\],/, "config.js production machine rollout");
});

test("enabledFor needs the flag AND the machine in the list (fail closed)", () => {
  assert.equal(core.enabledFor({}, "A05"), false);
  assert.equal(core.enabledFor({ enableCloseShortGuard: true }, "A05"), false, "empty list = off");
  assert.equal(core.enabledFor({ enableCloseShortGuard: "true", closeShortGuardMachines: ["A05"] }, "A05"), false, "only boolean true");
  assert.equal(core.enabledFor({ enableCloseShortGuard: false, closeShortGuardMachines: ["A05"] }, "A05"), false);
  assert.equal(core.enabledFor({ enableCloseShortGuard: true, closeShortGuardMachines: ["A05"] }, " a05 "), true);
  assert.equal(core.enabledFor({ enableCloseShortGuard: true, closeShortGuardMachines: "A01, A05" }, "A05"), true);
  assert.equal(core.enabledFor({ enableCloseShortGuard: true, closeShortGuardMachines: ["A05"] }, "A04"), false);
  assert.equal(core.enabledFor({ enableCloseShortGuard: true, closeShortGuardMachines: ["*"] }, "B03"), true);
  assert.equal(core.enabledFor({ enableCloseShortGuard: true, closeShortGuardMachines: ["*"] }, ""), false);
});

test("short finish asks with the gap; enough / not finish / unknown quantity proceed", () => {
  assert.deepEqual(core.decide({ reportType: "finish", planned: 1000, total: 950 }), { action: "ask", why: "short", gap: 50 });
  assert.equal(core.decide({ reportType: "finish", planned: 1000, total: 1000 }).action, "proceed");
  assert.equal(core.decide({ reportType: "finish", planned: 1000, total: 1003 }).action, "proceed");
  assert.equal(core.decide({ reportType: "noon", planned: 1000, total: 10 }).action, "proceed", "routine report never asks");
  assert.equal(core.decide({ reportType: "finish", planned: 0, total: 10 }).action, "proceed", "no plan = cannot judge");
  assert.equal(core.decide({ reportType: "finish", planned: 1000, total: undefined }).action, "proceed", "unreadable total = existing validation decides");
  // A05 case: nothing new this time (total = already reported) still asks
  assert.deepEqual(core.decide({ reportType: "finish", planned: 161, total: 120 }), { action: "ask", why: "short", gap: 41 });
});

test("takeover card entry asks for remaining work or latest allow-takeover stop", () => {
  assert.deepEqual(core.entryDecision({ takeoverEnabled: true, planned: 100, reported: 72 }), { action: "ask", why: "remaining", gap: 28 });
  assert.deepEqual(core.entryDecision({ takeoverEnabled: true, allowTakeover: true, planned: undefined, reported: undefined }), { action: "ask", why: "allow_takeover", gap: null });
  assert.deepEqual(core.entryDecision({ takeoverEnabled: true, allowTakeover: true, planned: 100, reported: null }), { action: "ask", why: "allow_takeover", gap: null });
  assert.deepEqual(core.entryDecision({ takeoverEnabled: true, allowTakeover: true, planned: 100, reported: 100 }), { action: "proceed", why: "enough", gap: null });
  assert.equal(core.entryDecision({ takeoverEnabled: true, planned: 100, reported: 100 }).action, "proceed");
  assert.equal(core.entryDecision({ takeoverEnabled: false, allowTakeover: true, planned: 100, reported: 72 }).action, "proceed");
});

test("deliberate short (reason already chosen) and acknowledged quantity do not ask again", () => {
  assert.equal(core.decide({ reportType: "finish", planned: 1000, total: 950, reasonSelected: true }).action, "proceed");
  assert.equal(core.decide({ reportType: "finish", planned: 1000, total: 950, acked: true, shortCompletionEnabled: false }).action, "proceed");
  assert.equal(core.decide({ reportType: "finish", planned: 1000, total: 950, acked: true, shortCompletionEnabled: true }).action, "need_reason",
    "acknowledged but short completion needs a reason before sending");
});

test("dialog choices: 改按停工 → stop; 確定完工 → short-completion reason when needed; anything else cancels", () => {
  assert.deepEqual(core.afterChoice({ choice: "stop", shortCompletionEnabled: true }), { action: "stop" });
  assert.deepEqual(core.afterChoice({ choice: "finish", shortCompletionEnabled: true, reasonSelected: false }), { action: "need_reason" });
  assert.deepEqual(core.afterChoice({ choice: "finish", shortCompletionEnabled: true, reasonSelected: true }), { action: "proceed" });
  assert.deepEqual(core.afterChoice({ choice: "finish", shortCompletionEnabled: false }), { action: "proceed" });
  assert.deepEqual(core.afterChoice({ choice: "cancel" }), { action: "cancel" });
  assert.deepEqual(core.afterChoice({}), { action: "cancel" });
});

test("ackKey changes with sheet, machine, step and quantity", () => {
  const base = { token: "t1", machineCode: "a05", processId: "p1", total: 950 };
  assert.equal(core.ackKey(base), core.ackKey({ ...base, machineCode: "A05" }));
  for (const change of [{ token: "t2" }, { machineCode: "A04" }, { processId: "p2" }, { total: 951 }]) {
    assert.notEqual(core.ackKey(base), core.ackKey({ ...base, ...change }), JSON.stringify(change));
  }
});

test("every guard text exists in Chinese and Vietnamese in i18n.js", () => {
  for (const key of Object.values(core.KEYS)) {
    i18n.setLanguage("zh-Hant");
    const zhText = i18n.t(key, { quantity: 50 });
    i18n.setLanguage("vi");
    const viText = i18n.t(key, { quantity: 50 });
    assert.notEqual(zhText, key);
    assert.notEqual(viText, zhText, `${key} has a Vietnamese translation`);
  }
  i18n.setLanguage("zh-Hant");
  assert.equal(i18n.t(core.KEYS.title, { quantity: 50 }), "這張還有 50 件沒做完");
  assert.match(i18n.t(core.KEYS.body), /別台不能接手/);
  assert.equal(i18n.t(core.KEYS.stop), "只停工（讓別台接）");
  assert.equal(i18n.t(core.KEYS.finish), "確定完工");
});

test("wiring: script loaded before app.js; guard runs at form submit, preview and final; flag-off short-circuits", () => {
  const coreAt = html.indexOf('src="./closeShortGuardCore.js?v=');
  const appAt = html.indexOf('src="./app.js?v=');
  assert.ok(coreAt > 0 && coreAt < appAt, "closeShortGuardCore.js is loaded before app.js");
  assert.match(app, /async function machtileCloseShortGuardCheck\(code, order = selectedOrder\) \{\r?\n\s*if \(!machtileCloseShortGuardEnabled\(code\)\) return "proceed";/);
  assert.equal((app.match(/machtileCloseShortGuardCheck\(/g) || []).length, 4, "definition + form submit + preview + final");
  assert.match(app, /!options\.background && activeReportType === "finish" && \(await machtileCloseShortGuardCheck\(code, order\)\) !== "proceed"/,
    "background previews never ask");
});

test("wiring: selected short reason is bound to sheet token + process (P2: no inheriting the previous order's reason)", () => {
  assert.match(app, /machtileCloseShortGuardReasonScope\(order\)\s*\{\s*return `\$\{machtileReportSheetOpenToken\}\|\$\{order\?\.processId \?\? ""\}`/);
  assert.match(app, /reasonScope !== machtileCloseShortGuardReasonScope\(order\)/);
  assert.match(app, /reasonScope = radio\.value \? machtileCloseShortGuardReasonScope\(selectedOrder\) : ""/);
});

// ---- B01–B07 rollout (2026-12-21) ----
const prodConfig = { enableCloseShortGuard: true, closeShortGuardMachines: ["A05", "B01", "B02", "B03", "B04", "B05", "B06", "B07"] };

test("B01-B07 enabled with A05; other machines (A01-A04, F01, G01) stay off", () => {
  for (const code of ["A05", "B01", "B02", "B03", "B04", "B05", "B06", "B07", " b04 "]) assert.equal(core.enabledFor(prodConfig, code), true, code);
  for (const code of ["A01", "A04", "F01", "G01", "", null]) assert.equal(core.enabledFor(prodConfig, code), false, String(code));
});

test("B scenario: previous step only 552 of 1000 — asks once per sheet, never loops, never dead-ends", () => {
  const base = { reportType: "finish", planned: 1000, total: 552 };
  // 1) first press: ask (short by 448)
  assert.deepEqual(core.decide(base), { action: "ask", why: "short", gap: 448 });
  // 2) cancel is recoverable: nothing acked, asks again next press (no state lost)
  assert.deepEqual(core.afterChoice({ choice: "cancel" }), { action: "cancel" });
  assert.equal(core.decide(base).action, "ask");
  // 3) B has short completion on: confirm -> need reason; ack key then stops re-asking
  assert.deepEqual(core.afterChoice({ choice: "finish", shortCompletionEnabled: true }), { action: "need_reason" });
  const key = core.ackKey({ token: "t", machineCode: "B04", processId: "p2", total: 552 });
  assert.equal(core.decide({ ...base, acked: true, shortCompletionEnabled: true }).action, "need_reason");
  // 4) reason selected -> proceed (submit allowed), and still proceed on repeat
  assert.equal(core.decide({ ...base, acked: true, reasonSelected: true, shortCompletionEnabled: true }).action, "proceed");
  assert.equal(core.decide({ ...base, reasonSelected: true, shortCompletionEnabled: true }).action, "proceed");
  assert.equal(typeof key, "string");
  // 5) quantity reaches plan -> no ask at all
  assert.equal(core.decide({ ...base, total: 1000 }).action, "proceed");
});

test("B04/B05 multi-card: ack is per machine and per step; one card's ack never silences another", () => {
  const a = { token: "t", machineCode: "B04", processId: "p2", total: 552 };
  for (const change of [{ machineCode: "B05" }, { processId: "p3" }, { token: "t2" }, { total: 553 }]) {
    assert.notEqual(core.ackKey(a), core.ackKey({ ...a, ...change }), JSON.stringify(change));
  }
  assert.equal(core.ackKey(a), core.ackKey({ ...a, machineCode: " b04 " }));
});

test("production B01-B07 all have short completion + finish-close (guard's confirm path can submit)", () => {
  const production = fs.readFileSync(path.join(__dirname, "config.js"), "utf8");
  const listOf = (name) => (production.match(new RegExp(`${name}: \\[([^\\]]*)\\]`)) || [])[1] || "";
  for (const name of ["shortCompletionMachines", "finishCloseMachines", "closeShortGuardMachines", "standardFinishFlowMachines", "stationReportMachines"]) {
    for (const code of ["B01", "B02", "B07", "B03", "B04", "B05", "B06"]) assert.match(listOf(name), new RegExp(`"${code}"`), `${name} ${code}`);
  }
  assert.match(production, /\r?\n\s*enableShortCompletion: true,/);
});
