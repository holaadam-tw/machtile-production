// 純邏輯測試，無相依：repo 根目錄執行 `node b07Machine.test.js`
// B07（永進 146、加工中心、多工站、非 HMC）與 B03–B06 同待遇；雲端還沒建 B07 列時畫面必須跟現在一樣。
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const batch = require("./batchReportCore.js");
const tv = require("./tvWallCore.js");
const station = require("./stationCommandCore.js");

const cfg = fs.readFileSync("./config.js", "utf8");
const listOf = (key) => {
  const m = cfg.match(new RegExp(`\\b${key}:\\s*\\[([^\\]]*)\\]`));
  assert.ok(m, `config.js 找不到 ${key}`);
  return m[1].match(/"[^"]+"/g).map((s) => s.slice(1, -1));
};
for (const key of ["stationCommandMachines", "dispatchPoolMachines", "multiStationMachines", "finishCloseMachines",
  "shortCompletionMachines", "closeShortGuardMachines", "standardFinishFlowMachines", "stationReportMachines"]) {
  assert.ok(listOf(key).includes("B07"), `${key} 要含 B07`);
  assert.ok(listOf(key).includes("B06"), `${key} 仍含 B06`);
}
assert.deepEqual(listOf("hmcPalletCardMachines"), ["B01", "B02"], "B07 不是 HMC");

assert.ok(batch.GROUPS.mill.machines.includes("B07"), "銑床批次報工含 B07");
assert.equal(station.isMultiStation("B07"), true);
assert.equal(station.enabledForMachine(station.parseFlag("*"), "b07"), true);

// 電視牆：有 B07 列 → 第 7 格；沒 B07 列 → 跟現在一樣（6 格、沒有空卡）
const codes = (model) => model.lines.find((l) => l.key === "mill").machines.map((m) => m.code);
const mk = (list) => new Map(list.map((code) => [code, { code, key: code, found: true, order: null, processIds: [] }]));
const base = ["A01", "A02", "A03", "A04", "A05", "B01", "B02", "B03", "B04", "B05", "B06"];
const nowMs = Date.parse("2026-12-11T10:00:00+08:00");
assert.deepEqual(codes(tv.buildModel({ machinesByCode: mk(base), nowMs })), ["B01", "B02", "B03", "B04", "B05", "B06"], "沒 B07 列：不多出空卡");
assert.deepEqual(codes(tv.buildModel({ machinesByCode: new Map(), nowMs })), ["B01", "B02", "B03", "B04", "B05", "B06"], "完全沒資料：照舊 6 格");
const withB07 = tv.buildModel({ machinesByCode: mk([...base, "B07"]), nowMs });
assert.deepEqual(codes(withB07), ["B01", "B02", "B03", "B04", "B05", "B06", "B07"], "有 B07 列：第 7 格");
assert.equal(withB07.lines.find((l) => l.key === "mill").machines[6].found, true);
console.log("PASS B07 machine wiring and optional TV cell");

// 批次報工群組：沒有 B07 機台列＝與加 B07 之前（origin/main）完全相同（同樣 4 台、同一個物件）
const bcore = require("./batchReportCore.js");
const original = ["B03", "B04", "B05", "B06"];
assert.deepEqual(bcore.groupFor("mill", ["A01", "B03", "B04", "B05", "B06"]).machines, original, "沒 B07 列：銑床批次報工仍是 4 列");
assert.deepEqual(bcore.groupFor("mill", []).machines, original, "完全沒有機台資料：不憑空多出 B07");
assert.deepEqual(bcore.groupFor("mill", new Set(["B03", "B04", "B05", "B06", "B07"])).machines, [...original, "B07"], "有 B07 列：第 5 列");
assert.deepEqual(bcore.groupFor("mill", ["b07", "B03"]).machines, [...original, "B07"], "代號大小寫不拘");
assert.equal(bcore.groupFor("mill"), bcore.GROUPS.mill, "不給可用清單時回傳原物件");
assert.equal(bcore.groupFor("lathe", []), bcore.GROUPS.lathe, "車床群組不受影響");
console.log("PASS B07 optional batch-report row");
