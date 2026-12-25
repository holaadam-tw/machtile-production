const assert = require("node:assert/strict");
const { decide, eligibleCandidates, DAY_MS } = require("./wrongOrderHintCore.js");
const now = Date.parse("2026-12-22T08:00:00+08:00"), current = { workOrderId: "OLD", partNo: "P1", processKey: "2" };
const next = { workOrderId: "NEW", partNo: "P1", processKey: "2", eligible: true };
const base = { reportedTotal: 95, orderQty: 100, now, lastReportedAt: now - DAY_MS, current };
const cases = [
  ["A否+B1是", { ...base, reportedTotal: 89, candidates: [next] }, false, "not_near_full"],
  ["A否+B2是", { ...base, reportedTotal: 89, lastReportedAt: now - 8 * DAY_MS }, false, "not_near_full"],
  ["正常收尾", base, false, "normal_finishing"], ["A+B1", { ...base, candidates: [next] }, true, "near_full_with_candidate"],
  ["A+B2", { ...base, lastReportedAt: now - 7 * DAY_MS }, true, "near_full_stale"], ["超量", { ...base, reportedTotal: 103, candidates: [next] }, true, "over"],
  ["同班確認", { ...base, candidates: [next], acknowledgedThisShift: true }, false, "acknowledged_this_shift"],
  ["未知合計", { ...base, reportedTotal: null, candidates: [next] }, false, "unknown_quantity"], ["未知時間", { ...base, lastReportedAt: null }, false, "unknown_time_without_candidate"],
];
for (const [name, input, show, reason] of cases) { const result = decide(input); assert.equal(result.show, show, name); assert.equal(result.reason, reason, name); }
assert.deepEqual(eligibleCandidates([next, { ...next, workOrderId: "P2", partNo: "P2" }, { ...next, workOrderId: "S3", processKey: "3" }, { ...next, workOrderId: "NO", eligible: false }, { ...next, workOrderId: "DONE", completed: true }, { ...next, workOrderId: "CANCEL", cancelled: true }], current).map((x) => x.workOrderId), ["NEW"]);
assert.deepEqual(eligibleCandidates([{ ...next, workOrderId: "UNKNOWN", eligible: undefined }, { ...next, workOrderId: "SAME_DEPT_WRONG_MACHINE", eligible: false }], current), [], "能力未知或本機不合格都排除");
console.log("wrongOrderHintCore: 11/11 PASS");
