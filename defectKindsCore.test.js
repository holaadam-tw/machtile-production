// L-194 不良分「已加工／未加工」＋ L-193 剩幾件要扣不良：純算式。
const test = require("node:test");
const assert = require("node:assert/strict");
const counter = require("./reportCounterCore.js");
const batch = require("./batchReportCore.js");
const station = require("./stationReportCore.js");
const takeover = require("./takeoverCore.js");
const wrongOrder = require("./wrongOrderHintCore.js");
const analytics = require("./analyticsCore.js");
const kinds = (total, good, { failDone = 0, done = 0, processed = 0, unprocessed = 0 } = {}) =>
  counter.totalSemantics(total, good, null, { failDone, fail: processed + unprocessed, kinds: true, failUnprocessedDone: done, failUnprocessed: unprocessed });

test("總數 100、已加工 2、未加工 3 → 良品 98、不良 5", () => {
  const r = kinds(100, 0, { processed: 2, unprocessed: 3 });
  assert.deepEqual([r.valid, r.good, r.fail, r.failUnprocessed], [true, 98, 5, 3]);
});
test("接續：上次總數 100（良 98、不良 5、未加工 3）後機台到 150 → 良品加 50，不是 47", () => {
  const r = kinds(150, 98, { failDone: 5, done: 3 });
  assert.deepEqual([r.valid, r.good, r.fail], [true, 50, 0]);
});
test("只有未加工、總數沒增加 → 良品 0、不良 N，可以送", () => {
  const r = kinds(100, 98, { failDone: 5, done: 3, unprocessed: 4 });
  assert.deepEqual([r.valid, r.good, r.fail], [true, 0, 4]);
  assert.equal(r.reports.length, 1);
});
test("已加工比多出來的還多就擋；未加工不受這條限制", () => {
  assert.equal(kinds(101, 100, { processed: 2 }).code, "FAIL_EXCEEDS_ADDED");
  assert.equal(kinds(101, 100, { processed: 1, unprocessed: 9 }).valid, true);
});
test("雲端沒給已報未加工：有不良（已報或這次）就擋，不當 0；完全沒不良照常", () => {
  assert.equal(kinds(150, 98, { failDone: 5, done: null }).code, "FAIL_KIND_UNKNOWN");
  assert.equal(kinds(150, 98, { failDone: 0, done: null, processed: 1 }).code, "FAIL_KIND_UNKNOWN");
  assert.equal(kinds(150, 98, { failDone: 0, done: null }).good, 52);
  assert.equal(kinds(150, 98, { failDone: 2, done: 3 }).code, "FAIL_KIND_MISMATCH");
});
test("沒開分兩種＝跟以前一樣，全部不良都從總數扣，也不多帶欄位", () => {
  const r = counter.totalSemantics(100, 0, null, { failDone: 0, fail: 5 });
  assert.equal(r.good, 95);
  assert.equal("failUnprocessed" in r, false);
});
test("splitDefects：合計、主原因、說明前綴", () => {
  const both = counter.splitDefects({ processed: "2", unprocessed: "3", reasonProcessed: "其他", reasonUnprocessed: "其他", noteProcessed: "夾傷", noteUnprocessed: "砂孔", note: "一般備註" });
  assert.deepEqual([both.bad, both.failReasonCode, both.failUnprocessedReasonCode, both.reportNote, both.error], ["5", "其他", "其他", "已加工不良：夾傷；未加工不良：砂孔；一般備註", ""]);
  const only = counter.splitDefects({ unprocessed: "3", reasonUnprocessed: "材料不良", reasonProcessed: "外觀" });
  assert.deepEqual([only.bad, only.failReasonCode, only.failUnprocessedReasonCode, only.reportNote], ["3", "材料不良", "材料不良", ""]);
  assert.equal(counter.splitDefects({ processed: "1" }).error, "reason_processed");
  assert.equal(counter.splitDefects({ unprocessed: "1", reasonUnprocessed: "其他", noteUnprocessed: "  " }).error, "note_unprocessed");
  assert.equal(counter.splitDefects({ processed: "1.5" }).error, "integer");
  assert.equal(counter.splitDefects({}).bad, "");
});
test("送出參數：未加工 0 件不帶新參數；有才帶", () => {
  const input = { machineCode: "A04", expectedOrderNo: "WO-1", expectedIndexSn: 2, expectedPartNo: "P-1", manufactureIiId: "M", expectedSimulationId: "S", goodQty: 98, failQty: 5, failReasonCode: "尺寸不良" };
  const uuid = "11111111-1111-4111-8111-111111111111";
  const args = station.buildSubmitArgs({ ...input, defectKinds: true, failUnprocessedQty: 3, failUnprocessedReasonCode: "材料不良" }, uuid, true);
  assert.deepEqual([args.p_fail_qty, args.p_fail_reason_code, args.p_fail_unprocessed_qty, args.p_fail_unprocessed_reason_code], [5, "尺寸不良", 3, "材料不良"]);
  for (const extra of [{}, { defectKinds: true, failUnprocessedQty: 0 }, { failUnprocessedQty: 3, failUnprocessedReasonCode: "材料不良" }]) {
    assert.equal(Object.keys(station.buildSubmitArgs({ ...input, ...extra }, uuid, true)).some((k) => k.includes("unprocessed")), false);
  }
  assert.throws(() => station.buildSubmitArgs({ ...input, defectKinds: true, failUnprocessedQty: 6, failUnprocessedReasonCode: "材料不良" }, uuid, true));
  assert.throws(() => station.buildSubmitArgs({ ...input, defectKinds: true, failUnprocessedQty: 3 }, uuid, true));
});
test("停工：同一條算式與參數", () => {
  const totals = { goodDone: 98, failDone: 5, failUnprocessed: 3, machineTotal: true, kinds: true };
  const form = { good_qty: "150", fail_qty: "3", fail_unprocessed_qty: 1, fail_reason_code: "外觀", fail_unprocessed_reason_code: "材料不良", fail_kinds_note: "", note: "停", reason_code: "RUSH_ORDER", allow_takeover: true, allow_takeover_touched: true };
  assert.deepEqual(takeover.stopDeltas(form, totals), { good: 48, fail: 3, failUnprocessed: 1 });
  const p = takeover.stopReportPayload({ form, totals });
  assert.deepEqual([p.p_good_qty, p.p_fail_qty, p.p_fail_unprocessed_qty, p.p_fail_unprocessed_reason_code], [48, 3, 1, "材料不良"]);
  assert.equal(takeover.validateStop(form, undefined, { ...totals, failUnprocessed: null }).errors.fail_qty, "fail_kind_unknown");
  const old = takeover.stopReportPayload({ form, totals: { ...totals, kinds: undefined } });
  assert.equal(old.p_good_qty, 44); assert.equal("p_fail_unprocessed_qty" in old, false);
});
test("batch_report_progress 的 fail_unprocessed：有就讀、沒有就不知道", () => {
  const row = { process_id: "p", legacy_output: 98, legacy_fail: 5, pending_output: 0, pending_fail: 0, pending_count: 0 };
  assert.equal(batch.displayProgress({ ...row, fail_unprocessed: 3 }).totalFailUnprocessed, 3);
  assert.equal("totalFailUnprocessed" in batch.displayProgress(row), false);
});
test("只寫 production_reports 的批次路徑：未加工要在 0..這次不良、要有原因", () => {
  const row = { counter: counter.totalSemantics(100, 0, null, { failDone: 0, fail: 2 }), bad: "2", failReasonCode: "外觀", defectKinds: true, badUnprocessed: "3", failUnprocessedReasonCode: "材料不良", order: { processId: "p", workOrderId: "w" }, operatorId: "u" };
  assert.match(batch.validateRow(row).error, /未加工不良件數不正確/);
  assert.match(batch.validateRow({ ...row, badUnprocessed: "1", failUnprocessedReasonCode: "" }).error, /未加工不良的原因/);
  assert.doesNotMatch(batch.validateRow({ ...row, badUnprocessed: "1" }).error || "", /未加工/);
});
test("L-193 還剩幾件＝工單−良−全部不良，不小於 0；剛報完的機台總數已含不良，不重複扣", () => {
  assert.equal(counter.countedDone({ good: 413, fail: 1, counted: 413 }), 414);
  assert.equal(counter.countedDone({ good: 413, fail: 1, counted: 414 }), 414);
  const step = { total_output: 413, machine_output: 413, other_output: 0, total_fail: 1 };
  assert.equal(batch.cardStepTotal({ legacyKnown: true }, step).counted, 414);
  assert.equal(batch.cardStepTotal({ legacyKnown: true }, step, 414).counted, 414);
  assert.equal("counted" in batch.cardStepTotal({ legacyKnown: true }, { ...step, total_fail: 0 }), false);
  const now = Date.now(), base = { reportedTotal: 413, orderQty: 414, now, lastReportedAt: now, candidates: [], current: { workOrderId: "W", partNo: "P", processKey: "1" } };
  assert.equal(wrongOrder.decide(base).remaining, 1);
  assert.equal(wrongOrder.decide({ ...base, countedTotal: 414 }).remaining, 0);
  assert.equal(wrongOrder.decide({ ...base, countedTotal: 420 }).remaining, 0);
  assert.equal(wrongOrder.decide({ ...base, reportedTotal: 420, countedTotal: 421 }).remaining, -6);
  const due = { processId: "p1", workOrderNo: "W", total: 414, done: 413, dueDate: "2026-10-03", estimateDaily: 10 };
  const risk = (order) => analytics.dueRisk({ orders: [order], reports: [], nowMs: Date.parse("2026-10-02T09:00:00+08:00") }).excludedOver;
  assert.deepEqual([risk(due), risk({ ...due, counted: 414 })], [0, 1]);
});

test("stop form: both defect boxes empty means zero, garbage is still blocked", () => {
  const form = { good_qty: "50", fail_qty: "", reason_code: "SHIFT_END", allow_takeover: true, allow_takeover_touched: true };
  const totals = { goodDone: 40, failDone: 0, failUnprocessed: 0, machineTotal: true, kinds: true };
  assert.equal(takeover.validateStop(form, undefined, totals).errors.fail_qty, undefined);
  assert.deepEqual([takeover.stopPayload(form, totals).good_qty, takeover.stopPayload(form, totals).fail_qty], [10, 0]);
  assert.equal(takeover.validateStop({ ...form, fail_qty: "-1" }, undefined, totals).errors.fail_qty, "required_nonnegative_integer");
  assert.equal(takeover.validateStop(form, undefined, { ...totals, kinds: undefined }).errors.fail_qty, "required_nonnegative_integer", "flag off is unchanged");
});

test("stop note: the joined note is limited to what the cloud accepts", () => {
  const totals = { goodDone: 40, failDone: 0, failUnprocessed: 0, machineTotal: true, kinds: true };
  const form = (n) => ({ good_qty: "50", fail_qty: "1", fail_unprocessed_qty: 0, fail_reason_code: "其他", fail_kinds_note: "甲".repeat(200), note: "乙".repeat(n), reason_code: "SHIFT_END", allow_takeover: true, allow_takeover_touched: true });
  assert.equal(takeover.stopPayload(form(299), totals).note.length, 500);
  assert.equal(takeover.validateStop(form(299), undefined, totals).errors.note, undefined);
  assert.equal(takeover.validateStop(form(300), undefined, totals).errors.note, "note_too_long");
});

test("batch uuid: turning the flag on does not change the key while nothing is unprocessed", () => {
  const batch = require("./batchReportCore.js");
  const row = { machineCode: "A04", order: { processId: "p" }, legacyGood: 1, current: 3, bad: 0 };
  const saved = batch.ensureReportUuid(null, row, () => "u1");
  assert.equal(batch.ensureReportUuid(saved, { ...row, defectKinds: true, badUnprocessed: "0" }, () => "u2").reportUuid, "u1");
  assert.equal(batch.ensureReportUuid(saved, { ...row, defectKinds: true, badUnprocessed: "2" }, () => "u2").reportUuid, "u2");
});
