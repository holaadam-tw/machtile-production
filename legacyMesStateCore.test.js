const assert = require("node:assert/strict");
const core = require("./legacyMesStateCore.js");

const now = Date.parse("2026-12-19T13:00:00+08:00");
assert.deepEqual(core.labelModel("running", "2026-12-19T12:55:00+08:00", now), {
  state: "running", label: "生產中", syncedTime: "12:55"
});
assert.deepEqual(core.labelModel("stopped", "2026-12-19T12:50:00+08:00", now), {
  state: "stopped", label: "停工", syncedTime: "12:50"
});
assert.equal(core.labelModel("running", "2026-12-19T12:49:59+08:00", now), null);
assert.equal(core.labelModel("running", null, now), null);
for (const value of [null, "", "unknown", "paused"]) {
  assert.equal(core.labelModel(value, "2026-12-19T12:55:00+08:00", now), null);
}
assert.equal(core.labelModel("running", "2026-12-19T13:02:00+08:00", now).state, "running");
assert.equal(core.labelModel("running", "2026-12-19T13:02:01+08:00", now), null);
console.log("PASS legacy MES state core: 10 assertions（新鮮／過期／欄位缺）");
