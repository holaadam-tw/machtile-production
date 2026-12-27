const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const source = fs.readFileSync("app.js", "utf8");

function body(name, next) {
  const start = source.search(new RegExp(`(?:async )?function ${name}\\b`));
  const tail = start < 0 ? "" : source.slice(start + 1);
  const nextOffset = next ? tail.search(new RegExp(`(?:async )?function ${next}\\b`)) : -1;
  const end = nextOffset >= 0 ? start + 1 + nextOffset : source.length;
  assert.ok(start >= 0 && end > start, `${name} exists`);
  return source.slice(start, end);
}

const entries = [
  ["machtileClaimDispatchPool", "machtileReplaceStoppedDispatchPool", "rpc/dispatch_pool_claim"],
  ["machtileTakeoverSubmitCandidate", "machtileTakeoverRefreshAfterApplied", "machtileStationCmdRunSubmission"],
  ["machtileStationCmdOpen", "machtileStationCmdOpenRetry", "core.newUuid"],
  ["machtileHmcClaimThenStart", null, "rpc/dispatch_pool_claim"],
  ["machtileHmcBatchStartOne", "machtileHmcSubmitBatchStart", "rpc/dispatch_pool_claim"],
  ["machtileStandardFinishClaim", "machtileFinishCloseAfterAppliedReport", "machtileStationCmdRunSubmission"],
];

for (const [name, next, write] of entries) test(`${name}: preflight is before its first write`, () => {
  const text = body(name, next);
  const guard = text.indexOf("machtileConfirmWrongOrderBeforeAction");
  assert.ok(guard >= 0, "shared guard is present");
  assert.ok(guard < text.indexOf(write), "guard precedes write/RPC preparation");
});

test("shared preflight is flag-off transparent and fail-open", () => {
  const text = body("machtileConfirmWrongOrderBeforeAction", "machtileClaimDispatchPool");
  assert.match(text, /wrongOrderHintEnabled !== true\) return true/);
  assert.match(text, /console\.warn\("wrong-order preflight failed; continuing"/);
  assert.match(text, /catch \(error\).*return true/s);
});

test("entry awaits are guarded by the enabled flag", () => {
  for (const [name, next] of entries) {
    const text = body(name, next);
    assert.match(text, /wrongOrderHintEnabled === true && !await machtileConfirmWrongOrderBeforeAction/, `${name} has no flag-off await`);
  }
});

test("shared preflight locks by machine/source and always releases", () => {
  const text = body("machtileConfirmWrongOrderBeforeAction", "machtileShowWrongOrderHint");
  assert.match(text, /machtileWrongOrderPreflightLocks\.has\(lockKey\)/);
  assert.match(text, /finally \{ machtileWrongOrderPreflightLocks\.delete\(lockKey\); \}/);
});

test("preflight dialog settles on own buttons, Escape, and removal without document delegation", () => {
  const text = body("machtileWrongOrderAsk", "machtileConfirmWrongOrderBeforeAction");
  assert.match(text, /event\.stopPropagation\(\)/);
  assert.match(text, /event\.key === "Escape"/);
  assert.match(text, /MutationObserver/);
  assert.match(text, /if \(!holder\.isConnected\) finish\(false\)/);
});

test("quantity hydration is one batch RPC with a three-second ceiling", () => {
  const text = body("machtileWrongOrderHydrate", "machtileConfirmWrongOrderBeforeAction");
  assert.match(text, /p_process_ids: ids/);
  assert.match(text, /Promise\.race/);
  assert.match(source, /MACHTILE_WRONG_ORDER_PREFLIGHT_TIMEOUT_MS = 3000/);
  assert.match(text, /rpc\/batch_report_progress/);
  assert.match(text, /legacy_station_progress/);
  assert.match(text, /Promise\.allSettled/);
});
