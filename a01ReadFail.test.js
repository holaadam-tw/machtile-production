// A01–A05：報工視窗開著時，逐道清單讀取失敗不可誤判成「已不在這台」而擋報工；確定讀到且找不到才擋。
const test = require("node:test"); const assert = require("node:assert"); const fs = require("fs"); const vm = require("vm");
const src = fs.readFileSync(__dirname + "/app.js", "utf8").replace(/\r\n/g, "\n");
const pick = (name) => { const i = src.indexOf(`function ${name}(`); assert.ok(i > 0, name); return src.slice(i, src.indexOf("\n}\n", i) + 2); };
function run(assigned, error, works = []) {
  const ctx = { state: { assignedCardOrders: assigned, cardProcessError: error, workOrders: works }, machtileReportSheetOpenToken: {}, document: { querySelector: () => ({}) }, machtileReportStaleProcessId: "", machtileTranslate: (k) => k, selectedOrder: null };
  vm.createContext(ctx); vm.runInContext(pick("machtileRebindLatheStep") + "\n" + pick("machtileReportStaleMessage"), ctx);
  ctx.bound = { id: "WO1", processId: "P5" }; const kept = vm.runInContext("machtileRebindLatheStep(bound)", ctx);
  return { kept, msg: vm.runInContext("machtileReportStaleMessage(bound)", ctx) };
}
test("讀取失敗：保留原道次、不擋", () => { const r = run(null, "工序清單讀取失敗", [{ id: "WO1", processId: "P3" }]); assert.equal(r.kept.processId, "P5"); assert.equal(r.msg, ""); });
test("確定讀到、這一道不在：照樣擋", () => { assert.equal(run([{ id: "WO1", processId: "P3" }], "").msg, "report_bound_step_gone"); });
test("確定讀到、這一道還在：不擋", () => { const r = run([{ id: "WO1", processId: "P5" }], ""); assert.equal(r.msg, ""); assert.equal(r.kept.processId, "P5"); });
