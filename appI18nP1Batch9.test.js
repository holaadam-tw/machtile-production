const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = __dirname;
const keys = [
  "machine_detail_unassigned", "takeover_stop_total_below_baseline", "takeover_stop_fail_done_unknown", "takeover_stop_fail_exceeds_added",
  "start_backfill_success", "report_recovery_not_sent", "report_recovery_checking", "report_recovery_order_changed", "report_recovery_offline", "report_recovery_online",
  "report_followup_record_unconfirmed", "report_followup_failed", "report_original_processing", "report_original_unconfirmed",
];

function embedded() {
  const source = fs.readFileSync(path.join(root, "i18n.js"), "utf8");
  const context = { window: {}, console, CustomEvent: class {}, localStorage: { getItem: () => null, setItem() {} }, document: { documentElement: { setAttribute() {} }, dispatchEvent() {}, querySelectorAll: () => [], getElementById: () => null } };
  context.window = context;
  vm.runInNewContext(source, context);
  return context.MachTileI18n;
}

test("batch 9 has at most 40 synchronized Vietnamese draft sentences without Han", () => {
  const zh = JSON.parse(fs.readFileSync(path.join(root, "locales/zh-Hant.json"), "utf8"));
  const vi = JSON.parse(fs.readFileSync(path.join(root, "locales/vi.json"), "utf8"));
  const i18n = embedded();
  assert.equal(keys.length, 14);
  assert.ok(keys.length <= 40);
  for (const key of keys) {
    assert.equal(i18n.dictionaries["zh-Hant"][key], zh[key], `${key} zh-Hant mismatch`);
    assert.equal(i18n.dictionaries.vi[key], vi[key].value, `${key} vi mismatch`);
    assert.equal(vi[key]._draft, true, `${key} must remain draft`);
    assert.doesNotMatch(vi[key].value, /\p{Script=Han}/u, `${key} Vietnamese contains Han`);
  }
});

test("batch 9 operator-visible UI uses translation keys", () => {
  const app = fs.readFileSync(path.join(root, "app.js"), "utf8");
  for (const key of keys) assert.match(app, new RegExp(`["']${key}["']`), `${key} not used by app.js`);
  assert.doesNotMatch(fs.readFileSync(path.join(root, "appUpdateCore.js"), "utf8"), /20261209-capacity-cycle-history-r2/);
});

test("batch 9 Traditional Chinese remains exact and interpolation is preserved", () => {
  const i18n = embedded();
  i18n.setLanguage("zh-Hant");
  assert.equal(i18n.t("start_backfill_success", { machine: "B03", quantity: 8 }), "B03 已補報 8 件");
  assert.equal(i18n.t("report_followup_failed", { message: "逾時" }), "舊 MES 結果已回來，但 App 後續紀錄失敗：逾時。請勿重送數量。");
  assert.equal(i18n.t("report_original_unconfirmed", { message: "網路錯誤" }), "仍無法確認原報工狀態，請勿重送。網路錯誤");
});

test("r9 version, deployment sequence, and index cache keys are synchronized", () => {
  const version = JSON.parse(fs.readFileSync(path.join(root, "version.json"), "utf8"));
  const index = fs.readFileSync(path.join(root, "index.html"), "utf8");
  assert.deepEqual(version, { version: "20261209-capacity-cycle-history-r2", deploymentSequence: 20261209002 });
  assert.match(index, /<meta name="machtile-version" content="20261209-capacity-cycle-history-r2">/);
  assert.doesNotMatch(index, /20261208-app-zh-p1-r8/);
});
