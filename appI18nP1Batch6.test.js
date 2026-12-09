const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = __dirname;
const keys = [
  "card_order_no_activity", "card_order_last_activity", "card_order_currently_shown", "card_order_switch_display", "card_order_manual_switch", "card_order_queue_display_note", "card_order_activity_display_note", "card_order_restore_auto",
  "dispatch_return_reason_prompt", "dispatch_return_reason_invalid", "dispatch_return_success", "card_selection_machine_load_failed", "card_selection_saved_current_order",
  "finish_close_pending_title", "finish_close_pending_message", "finish_close_failed_title", "finish_close_failed_message",
  "machine_card_maintenance", "machine_card_idle", "machine_card_idle_advice", "machine_card_check_status_advice", "machine_filter_empty", "machine_filter_adjust",
  "machine_card_program_aria", "machine_card_program", "machine_card_program_details", "machine_card_program_uploader", "machine_card_program_uploaded_at", "machine_card_program_version", "machine_card_program_filename", "machine_card_program_compare", "machine_card_program_diff", "machine_card_program_same",
  "station_report_interface_unavailable", "station_report_result_unconfirmed", "station_report_data_incomplete", "station_report_identity_incomplete", "station_report_pending_submit", "station_report_factory_write_unconfirmed", "station_report_querying_original",
];

function embedded() {
  const source = fs.readFileSync(path.join(root, "i18n.js"), "utf8");
  const context = { window: {}, console, CustomEvent: class {}, localStorage: { getItem: () => null, setItem() {} }, document: { documentElement: { setAttribute() {} }, dispatchEvent() {}, querySelectorAll: () => [], getElementById: () => null } };
  context.window = context;
  vm.runInNewContext(source, context);
  return context.MachTileI18n;
}

test("batch 6 has at most 40 synchronized Vietnamese draft sentences without Han", () => {
  const zh = JSON.parse(fs.readFileSync(path.join(root, "locales/zh-Hant.json"), "utf8"));
  const vi = JSON.parse(fs.readFileSync(path.join(root, "locales/vi.json"), "utf8"));
  const i18n = embedded();
  assert.equal(keys.length, 40);
  assert.ok(keys.length <= 40);
  for (const key of keys) {
    assert.equal(i18n.dictionaries["zh-Hant"][key], zh[key]);
    assert.equal(i18n.dictionaries.vi[key], vi[key].value);
    assert.equal(vi[key]._draft, true);
    assert.doesNotMatch(vi[key].value, /\p{Script=Han}/u);
    assert.match(fs.readFileSync(path.join(root, "app.js"), "utf8"), new RegExp(`["']${key}["']`), `${key} not used`);
  }
});

test("batch 6 Traditional Chinese and interpolation remain exact", () => {
  const i18n = embedded();
  i18n.setLanguage("zh-Hant");
  assert.equal(i18n.t("card_order_last_activity", { time: "08:30（報工）" }), "最後活動 08:30（報工）");
  assert.equal(i18n.t("card_selection_saved_current_order", { machine: "A01", order: "WO-1", step: 20 }), "已儲存 A01 目前工單：WO-1 N20");
  assert.equal(i18n.t("machine_card_program_diff", { version: "V2" }), "較 V2 有差異");
  assert.equal(i18n.t("finish_close_failed_message", { error: "逾時" }), "完工報工已成功；逾時");
  assert.equal(i18n.t("station_report_factory_write_unconfirmed", { error: "逾時" }), "工廠寫入結果未確認：逾時。請勿重複報工並通知主管。");
});

test("r6 version and deployment sequence are synchronized without touching update parser", () => {
  const version = JSON.parse(fs.readFileSync(path.join(root, "version.json"), "utf8"));
  const index = fs.readFileSync(path.join(root, "index.html"), "utf8");
  assert.deepEqual(version, { version: "20261210-card-actual-early-days-r1", deploymentSequence: 20261210001 });
  assert.match(index, /<meta name="machtile-version" content="20261210-card-actual-early-days-r1">/);
  assert.doesNotMatch(index, /20261208-app-zh-p1-r5/);
  assert.doesNotMatch(fs.readFileSync(path.join(root, "appUpdateCore.js"), "utf8"), /20261210-card-actual-early-days-r1/);
});
