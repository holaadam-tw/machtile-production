const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = __dirname;
const keys = [
  "report_form_start_hint", "report_form_work_total", "report_form_cycle_excludes_load", "report_form_program_upload",
  "report_form_estimate_hint", "report_form_first_article", "report_form_first_article_size", "report_form_first_article_surface",
  "report_form_first_article_tool", "report_form_report_hint", "report_form_counter_progress_hint", "report_form_finish_hint",
  "report_form_abnormal_hint", "report_form_total_label", "report_form_qty_help", "report_form_counter_initial", "report_form_manual_baseline",
  "report_form_defect_qty", "station_report_route_summary", "station_report_no_data", "station_report_order_qty_no_data",
  "station_report_hold_soft_confirm", "station_report_send_new_id", "station_report_query_original",
];

function embedded() {
  const source = fs.readFileSync(path.join(root, "i18n.js"), "utf8");
  const context = { window: {}, console, CustomEvent: class {}, localStorage: { getItem: () => null, setItem() {} }, document: { documentElement: { setAttribute() {} }, dispatchEvent() {}, querySelectorAll: () => [], getElementById: () => null } };
  context.window = context;
  vm.runInNewContext(source, context);
  return context.MachTileI18n;
}

test("batch 5 has at most 40 synchronized Vietnamese draft keys without Han", () => {
  const zh = JSON.parse(fs.readFileSync(path.join(root, "locales/zh-Hant.json"), "utf8"));
  const vi = JSON.parse(fs.readFileSync(path.join(root, "locales/vi.json"), "utf8"));
  const i18n = embedded();
  assert.equal(keys.length, 24);
  assert.ok(keys.length <= 40);
  for (const key of keys) {
    assert.equal(i18n.dictionaries["zh-Hant"][key], zh[key]);
    assert.equal(i18n.dictionaries.vi[key], vi[key].value);
    assert.equal(vi[key]._draft, true);
    assert.doesNotMatch(vi[key].value, /\p{Script=Han}/u);
  }
});

test("batch 5 form and preview/result UI use translation keys", () => {
  const app = fs.readFileSync(path.join(root, "app.js"), "utf8");
  const index = fs.readFileSync(path.join(root, "index.html"), "utf8");
  for (const key of keys.filter((key) => key.startsWith("report_form_"))) assert.match(index + app, new RegExp(`["']${key}["']`), `${key} not used`);
  for (const key of keys.filter((key) => key.startsWith("station_report_"))) assert.match(app, new RegExp(`["']${key}["']`), `${key} not used`);
  assert.match(app, /counter_rate_warning/);
  assert.doesNotMatch(fs.readFileSync(path.join(root, "appUpdateCore.js"), "utf8"), /20261209-capacity-cycle-history-r2/);
});

test("r6 version, deployment sequence, and index cache keys are synchronized", () => {
  const version = JSON.parse(fs.readFileSync(path.join(root, "version.json"), "utf8"));
  const index = fs.readFileSync(path.join(root, "index.html"), "utf8");
  assert.deepEqual(version, { version: "20261209-capacity-cycle-history-r2", deploymentSequence: 20261209002 });
  assert.doesNotMatch(index, /20261208-app-zh-p1-r4/);
  assert.match(index, /<meta name="machtile-version" content="20261209-capacity-cycle-history-r2">/);
});

test("Traditional Chinese remains exact and preview interpolation is preserved", () => {
  const i18n = embedded();
  i18n.setLanguage("zh-Hant");
  assert.equal(i18n.t("report_form_report_hint"), "照機台計數器填累計數量，先預覽再確認");
  assert.equal(i18n.t("report_form_qty_help"), "報工請照機台計數器填累計數量");
  assert.equal(i18n.t("station_report_route_summary", { current: 2, total: 4, reported: 12, quantity: 20 }), "第 2／共 4 道・本道累計已報 12／20 件");
  assert.equal(i18n.t("station_report_hold_soft_confirm", { guard: "數量偏高" }), "長按 0.8 秒確認照送（數量偏高）");
});
