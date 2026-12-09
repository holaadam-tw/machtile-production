const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = __dirname;
const keys = [
  "dispatch_command_pending_confirm", "station_cmd_start_title", "station_cmd_stop_title", "station_cmd_legacy_mes",
  "station_cmd_machine", "station_cmd_order_no", "station_cmd_part", "station_cmd_step_process", "station_cmd_step",
  "station_cmd_legacy_status", "station_cmd_other_orders_confirm", "station_cmd_factory_detail", "station_cmd_code",
  "batch_command_wait_confirm", "batch_command_waiting", "batch_command_missing_manufacture", "batch_command_service_unavailable",
  "batch_command_not_operator", "batch_command_machine_disabled", "batch_command_order_incomplete", "batch_command_cannot_resend",
  "batch_command_resending_same", "batch_command_confirm", "batch_command_resend_same", "batch_command_operable",
  "batch_select_operator", "batch_no_dispatch", "batch_reported", "batch_legacy_progress", "batch_legacy_no_settlement",
  "batch_reported_good", "batch_defect", "batch_ordered", "batch_status_running", "batch_status_stopped",
  "batch_status_not_started", "batch_daily_start", "batch_operator", "batch_current_defect",
];

function embedded() {
  const source = fs.readFileSync(path.join(root, "i18n.js"), "utf8");
  const context = { window: {}, console, CustomEvent: class {}, localStorage: { getItem: () => null, setItem() {} }, document: { documentElement: { setAttribute() {} }, dispatchEvent() {}, querySelectorAll: () => [], getElementById: () => null } };
  context.window = context;
  vm.runInNewContext(source, context);
  return context.MachTileI18n;
}

test("batch 4 has at most 40 synchronized Vietnamese draft keys without Han", () => {
  const zh = JSON.parse(fs.readFileSync(path.join(root, "locales/zh-Hant.json"), "utf8"));
  const vi = JSON.parse(fs.readFileSync(path.join(root, "locales/vi.json"), "utf8"));
  const i18n = embedded();
  assert.equal(keys.length, 39);
  assert.ok(keys.length <= 40);
  for (const key of keys) {
    assert.equal(i18n.dictionaries["zh-Hant"][key], zh[key]);
    assert.equal(i18n.dictionaries.vi[key], vi[key].value);
    assert.equal(vi[key]._draft, true);
    assert.doesNotMatch(vi[key].value, /\p{Script=Han}/u);
  }
});

test("batch 4 visible UI uses the new translation keys without touching update parsing", () => {
  const app = fs.readFileSync(path.join(root, "app.js"), "utf8");
  for (const key of keys) assert.match(app, new RegExp(`["']${key}["']`), `${key} not used by app.js`);
  assert.doesNotMatch(fs.readFileSync(path.join(root, "appUpdateCore.js"), "utf8"), /20261208-app-zh-p1-r4/);
});

test("r4 version, deployment sequence, and every index cache key are synchronized", () => {
  const version = JSON.parse(fs.readFileSync(path.join(root, "version.json"), "utf8"));
  const index = fs.readFileSync(path.join(root, "index.html"), "utf8");
  assert.deepEqual(version, { version: "20261209-capacity-cycle-history-r2", deploymentSequence: 20261209002 });
  assert.doesNotMatch(index, /20261208-app-zh-p1-r3/);
  assert.match(index, /<meta name="machtile-version" content="20261209-capacity-cycle-history-r2">/);
});

test("Traditional Chinese remains exact and interpolation is preserved", () => {
  const i18n = embedded();
  i18n.setLanguage("zh-Hant");
  assert.equal(i18n.t("dispatch_command_pending_confirm"), "這台有一筆指令還在等確認，請先處理那筆。");
  assert.equal(i18n.t("station_cmd_legacy_status"), "舊 MES 現況（派工橋同步的畫面資料）");
  assert.equal(i18n.t("batch_command_confirm", { action: "批次開工", machines: "A01、A02" }), "批次開工：A01、A02");
  assert.equal(i18n.t("batch_legacy_progress", { good: 12, fail: 1 }), "舊 MES 12／1");
});
