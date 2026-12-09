const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = __dirname;
const keys = [
  "report_validation_reported_loading", "report_guard_reported_unavailable_full", "report_guard_loading", "report_guard_load_failed", "report_guard_order_incomplete",
  "batch_added_waiting", "batch_total_below_reported", "batch_added_qty",
  "batch_start_source_last_report", "batch_start_source_device_ledger", "batch_start_source_process", "batch_daily_submit_count", "batch_order_aria",
  "batch_pending_title_stale", "batch_pending_title_waiting", "batch_pending_qty", "batch_pending_stale_suffix", "batch_work_time_from",
  "batch_guard_not_enabled", "batch_needs_confirmation", "batch_daily_intro", "batch_report_type_daily", "batch_switch_group_aria", "batch_operator_apply_all",
  "loading", "asm_refresh", "batch_demo_no_write", "batch_settings_unavailable", "batch_no_legacy_operators", "simple_report_sending_button",
  "batch_sent", "batch_confirmation_required", "batch_preview_requires_confirmation", "batch_preview_failed", "batch_enabled_unknown", "batch_settings_unconfirmed",
  "batch_invalid_count", "batch_no_start_selected", "batch_no_report_rows", "report",
];

function embedded() {
  const source = fs.readFileSync(path.join(root, "i18n.js"), "utf8");
  const context = { window: {}, console, CustomEvent: class {}, localStorage: { getItem: () => null, setItem() {} }, document: { documentElement: { setAttribute() {} }, dispatchEvent() {}, querySelectorAll: () => [], getElementById: () => null } };
  context.window = context;
  vm.runInNewContext(source, context);
  return context.MachTileI18n;
}

test("batch 7 has exactly 40 synchronized Vietnamese draft sentences without Han", () => {
  const zh = JSON.parse(fs.readFileSync(path.join(root, "locales/zh-Hant.json"), "utf8"));
  const vi = JSON.parse(fs.readFileSync(path.join(root, "locales/vi.json"), "utf8"));
  const i18n = embedded();
  assert.equal(keys.length, 40);
  for (const key of keys) {
    assert.equal(i18n.dictionaries["zh-Hant"][key], zh[key], `${key} zh-Hant mismatch`);
    assert.equal(i18n.dictionaries.vi[key], vi[key].value, `${key} vi mismatch`);
    assert.equal(vi[key]._draft, true, `${key} must remain draft`);
    assert.doesNotMatch(vi[key].value, /\p{Script=Han}/u, `${key} Vietnamese contains Han`);
  }
});

test("batch 7 visible report and batch UI uses translation keys", () => {
  const app = fs.readFileSync(path.join(root, "app.js"), "utf8");
  for (const key of keys) assert.match(app, new RegExp(`["']${key}["']`), `${key} not used by app.js`);
  assert.doesNotMatch(fs.readFileSync(path.join(root, "appUpdateCore.js"), "utf8"), /20261209-capacity-cycle-history-r2/);
});

test("batch 7 Traditional Chinese remains exact and interpolation is preserved", () => {
  const i18n = embedded();
  i18n.setLanguage("zh-Hant");
  assert.equal(i18n.t("report_guard_reported_unavailable_full"), "讀不到已報數，請重新整理；本次未送出任何報工。");
  assert.equal(i18n.t("batch_daily_submit_count", { count: 4 }), "送出今日開工（4 台）");
  assert.equal(i18n.t("batch_pending_qty", { output: 3, fail: 1 }), "含待回寫 3／1");
  assert.equal(i18n.t("batch_confirmation_required", { message: "數量異常" }), "需要確認：數量異常");
});

test("r8 version, deployment sequence, and index cache keys are synchronized", () => {
  const version = JSON.parse(fs.readFileSync(path.join(root, "version.json"), "utf8"));
  const index = fs.readFileSync(path.join(root, "index.html"), "utf8");
  assert.deepEqual(version, { version: "20261209-capacity-cycle-history-r2", deploymentSequence: 20261209002 });
  assert.match(index, /<meta name="machtile-version" content="20261209-capacity-cycle-history-r2">/);
  assert.doesNotMatch(index, /20261208-app-zh-p1-r6/);
});
