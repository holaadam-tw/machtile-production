const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = __dirname;
const keys = [
  "feedback_department_access_submit_failed", "feedback_machine_list_load_failed_disabled",
  "feedback_process_route_stale", "feedback_process_route_load_failed", "feedback_preplan_success",
  "feedback_preplan_refresh_failed", "feedback_preplan_failed", "feedback_retry",
  "feedback_schedule_updated", "feedback_schedule_update_failed_detail",
  "feedback_station_network_checking", "feedback_resend_same", "feedback_sending",
  "feedback_resend", "feedback_not_this_order", "feedback_previous_submit_uncertain",
  "feedback_command_not_returned", "feedback_command_poll_timeout", "feedback_outbox_failed",
  "feedback_reported_quantity_changed",
];

function embedded() {
  const source = fs.readFileSync(path.join(root, "i18n.js"), "utf8");
  const context = { window: {}, console, CustomEvent: class {}, localStorage: { getItem: () => null, setItem() {} }, document: { documentElement: { setAttribute() {} }, dispatchEvent() {}, querySelectorAll: () => [], getElementById: () => null } };
  context.window = context;
  vm.runInNewContext(source, context);
  return context.MachTileI18n;
}

test("batch 3 feedback dictionaries are synchronized and Vietnamese drafts contain no Han", () => {
  const zh = JSON.parse(fs.readFileSync(path.join(root, "locales/zh-Hant.json"), "utf8"));
  const vi = JSON.parse(fs.readFileSync(path.join(root, "locales/vi.json"), "utf8"));
  const i18n = embedded();
  for (const key of keys) {
    assert.equal(i18n.dictionaries["zh-Hant"][key], zh[key]);
    assert.equal(i18n.dictionaries.vi[key], vi[key].value);
    assert.equal(vi[key]._draft, true);
    assert.doesNotMatch(vi[key].value, /\p{Script=Han}/u);
  }
});

test("batch 3 keys are used by the UI and protected update parsing is untouched", () => {
  const app = fs.readFileSync(path.join(root, "app.js"), "utf8");
  for (const key of keys) assert.match(app, new RegExp(`machtileTranslate\\([\\s\\S]{0,120}["']${key}["']`), `${key} not used`);
  assert.doesNotMatch(fs.readFileSync(path.join(root, "appUpdateCore.js"), "utf8"), /20261208-app-zh-p1-r3/);
});

test("r3 version, deployment sequence, and every index cache key are synchronized", () => {
  const version = JSON.parse(fs.readFileSync(path.join(root, "version.json"), "utf8"));
  const index = fs.readFileSync(path.join(root, "index.html"), "utf8");
  assert.deepEqual(version, { version: "20261210-card-actual-early-days-r1", deploymentSequence: 20261210001 });
  assert.doesNotMatch(index, /20261208-app-zh-p1-r2/);
  assert.match(index, /<meta name="machtile-version" content="20261210-card-actual-early-days-r1">/);
});

test("Traditional Chinese fixed text and server detail interpolation stay unchanged", () => {
  const i18n = embedded();
  i18n.setLanguage("zh-Hant");
  assert.equal(i18n.t("feedback_previous_submit_uncertain"), "上次送出時網路斷了，不知道有沒有送到。按「重送」會用同一筆指令，不會重複。");
  assert.equal(i18n.t("feedback_schedule_update_failed_detail", { error: "E42 原始訊息" }), "排程更新失敗：E42 原始訊息");
  assert.equal(i18n.t("feedback_outbox_failed", { count: 3 }), "送失敗 3 筆，點擊重試");
});
