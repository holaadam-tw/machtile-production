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

test("new-environment defaults stay off; production config keeps the owner-approved A05 rollout", () => {
  const example = fs.readFileSync(path.join(__dirname, "config.example.js"), "utf8");
  assert.match(example, /\r?\n\s*enableCloseShortGuard: false,/, "config.example.js safe flag default");
  assert.match(example, /\r?\n\s*closeShortGuardMachines: \[\],/, "config.example.js safe machine default");

  // Owner enabled A05 on 2026-12-03; this checks the deliberate production rollout without redefining it as the default.
  const production = fs.readFileSync(path.join(__dirname, "config.js"), "utf8");
  assert.match(production, /\r?\n\s*enableCloseShortGuard: true,/, "config.js production flag");
  assert.match(production, /\r?\n\s*closeShortGuardMachines: \["A05"\],/, "config.js production machine rollout");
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

test("every guard text exists in zh-Hant and Vietnamese (i18n.js and locales)", () => {
  for (const key of Object.values(core.KEYS)) {
    assert.ok(zh[key], `zh-Hant.json ${key}`);
    assert.ok(vi[key]?.value && vi[key]._draft === true, `vi.json ${key}`);
    i18n.setLanguage("zh-Hant");
    const zhText = i18n.t(key, { quantity: 50 });
    i18n.setLanguage("vi");
    const viText = i18n.t(key, { quantity: 50 });
    assert.notEqual(zhText, key);
    assert.notEqual(viText, zhText, `${key} has a Vietnamese translation`);
  }
  i18n.setLanguage("zh-Hant");
  assert.equal(i18n.t(core.KEYS.title, { quantity: 50 }), "還差 50 件，確定這台不再做這張單了嗎？");
  assert.match(i18n.t(core.KEYS.body), /還要做請按「停工」/);
  assert.equal(i18n.t(core.KEYS.stop), "改按停工");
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
