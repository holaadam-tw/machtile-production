// A01-A05: a failed per-step read is unknown, not proof that the bound step left the machine.
const test = require("node:test"); const assert = require("node:assert"); const fs = require("fs"); const vm = require("vm");
const src = fs.readFileSync(__dirname + "/app.js", "utf8").replace(/\r\n/g, "\n");
const pick = (name) => { const i = src.indexOf(`function ${name}(`); assert.ok(i > 0, name); let open = src.indexOf("{", i), depth = 0; for (let p = open; p < src.length; p += 1) { if (src[p] === "{") depth += 1; else if (src[p] === "}" && --depth === 0) return src.slice(i, p + 1); } throw new Error(name); };
function run(assigned, error, works = []) {
  const withMachine = (rows) => Array.isArray(rows) ? rows.map((row) => ({ machine: "A01", ...row })) : rows;
  const ctx = { state: { assignedCardOrders: withMachine(assigned), cardProcessError: error, workOrders: withMachine(works) }, machtileReportSheetOpenToken: {}, document: { querySelector: () => ({}) }, machtileReportStaleProcessId: "", machtileReportStaleUnread: false, machtileStickyPickEnabled: () => false, machtileTranslate: (k) => k, selectedOrder: null };
  vm.createContext(ctx); vm.runInContext(pick("machtileRebindLatheStep") + "\n" + pick("machtileReportStaleMessage"), ctx);
  ctx.bound = { id: "WO1", processId: "P5", machine: "A01" }; const kept = vm.runInContext("machtileRebindLatheStep(bound)", ctx);
  return { kept, msg: vm.runInContext("machtileReportStaleMessage(bound)", ctx) };
}
test("讀取失敗：保留原道次、不擋", () => { const r = run(null, "工序清單讀取失敗", [{ id: "WO1", processId: "P3" }]); assert.equal(r.kept.processId, "P5"); assert.equal(r.msg, ""); });
test("確定讀到、這一道不在：照樣擋", () => { assert.equal(run([{ id: "WO1", processId: "P3" }], "").msg, "report_bound_step_gone"); });
test("確定讀到、這一道還在：不擋", () => { const r = run([{ id: "WO1", processId: "P5" }], ""); assert.equal(r.msg, ""); assert.equal(r.kept.processId, "P5"); });
test("恢復後發現換道：保留舊綁定並擋送出，要求重開視窗", () => {
  const body = pick("machtileRebindOpenReportAfterProcessRecovery");
  assert.doesNotMatch(body, /selectedOrder\s*=\s*rebound/);
  assert.match(body, /machtileReportStaleProcessId\s*=\s*String\(selectedOrder\.processId/);
  assert.match(pick("machtileReportStaleMessage"), /report_bound_step_gone/);
});
