"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const core = require("./batchReportCore.js");

const local = { done: 9, legacyKnown: true, source: "legacy" };
test("0 + 108 and 9 + 205 use whole-step totals", () => {
assert.deepEqual(core.cardStepTotal(local, { total_output: 214, machine_output: 9, other_output: 205 }), {
  done: 214, machineDone: 9, otherDone: 205, split: true,
});
assert.deepEqual(core.cardStepTotal({ ...local, done: 0 }, { total_output: 108, machine_output: 0, other_output: 108 }), {
  done: 108, machineDone: 0, otherDone: 108, split: true,
});
});
test("single-machine, missing RPC, and deduplicated pending stay stable", () => {
assert.deepEqual(core.cardStepTotal(local, { total_output: 9, machine_output: 9, other_output: 0 }), {
  done: 9, machineDone: 9, otherDone: 0, split: false,
});
assert.equal(core.cardStepTotal(local, null), null, "RPC failure/absence keeps the legacy card path");
assert.deepEqual(core.cardStepTotal(local, { total_output: 214, machine_output: 9, other_output: 205, pending_output: 9 }), {
  done: 214, machineDone: 9, otherDone: 205, split: true,
}, "server total already includes deduplicated pending reports; client must not add it again");
});
test("instant overlay replaces only this machine in the card total", () => {
  const source = { total_output: 214, machine_output: 9, other_output: 205 };
  assert.deepEqual(core.cardStepTotal(local, source, 12), {
    done: 217, machineDone: 12, otherDone: 205, split: true,
  });
  assert.equal(local.done, 9, "card-only total must not mutate the report/order quantity");
  assert.deepEqual(source, { total_output: 214, machine_output: 9, other_output: 205 });
});

test("no legacy data on any machine keeps the original card number", () => {
  const core = require("./batchReportCore.js");
  const row = { total_output: 0, machine_output: 0, other_output: 0 };
  assert.equal(core.cardStepTotal({ done: 5, legacyKnown: false }, row), null);
  assert.equal(core.cardStepTotal({ done: 0, legacyKnown: false }, { total_output: 108, machine_output: 0, other_output: 108 }).done, 108);
});
