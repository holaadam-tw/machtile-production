const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = __dirname;
const keys = [
  "pool_replace_stopped_button", "pool_replace_current", "pool_replace_next", "pool_replace_unchanged", "pool_secure_command_unavailable", "pool_replace_sent_auto_start",
  "station_cmd_old_tablet", "station_cmd_daily_start_intro", "station_cmd_daily_resend", "station_cmd_saving", "station_cmd_recorded", "station_cmd_daily_qty_status",
  "report_unassigned_entry", "report_process_moved", "report_order_unassigned", "report_part_unassigned", "report_pending_assignment",
  "pause_order_unassigned", "pause_reason_prompt", "pause_marked", "pause_queued", "pause_written", "pause_failed",
  "report_submit_order_unassigned", "report_submit_total_required", "report_guard_not_loaded", "report_demo_sent", "report_queued", "report_written", "report_failed", "report_qr_unassigned",
];

function embedded() {
  const source = fs.readFileSync(path.join(root, "i18n.js"), "utf8");
  const context = { window: {}, console, CustomEvent: class {}, localStorage: { getItem: () => null, setItem() {} }, document: { documentElement: { setAttribute() {} }, dispatchEvent() {}, querySelectorAll: () => [], getElementById: () => null } };
  context.window = context;
  vm.runInNewContext(source, context);
  return context.MachTileI18n;
}

test("batch 8 has at most 40 synchronized Vietnamese draft sentences without Han", () => {
  const zh = JSON.parse(fs.readFileSync(path.join(root, "locales/zh-Hant.json"), "utf8"));
  const vi = JSON.parse(fs.readFileSync(path.join(root, "locales/vi.json"), "utf8"));
  const i18n = embedded();
  assert.equal(keys.length, 31);
  assert.ok(keys.length <= 40);
  for (const key of keys) {
    assert.equal(i18n.dictionaries["zh-Hant"][key], zh[key], `${key} zh-Hant mismatch`);
    assert.equal(i18n.dictionaries.vi[key], vi[key].value, `${key} vi mismatch`);
    assert.equal(vi[key]._draft, true, `${key} must remain draft`);
    assert.doesNotMatch(vi[key].value, /\p{Script=Han}/u, `${key} Vietnamese contains Han`);
  }
});

test("batch 8 operator-visible UI uses translation keys", () => {
  const app = fs.readFileSync(path.join(root, "app.js"), "utf8");
  for (const key of keys) assert.match(app, new RegExp(`["']${key}["']`), `${key} not used by app.js`);
  assert.doesNotMatch(fs.readFileSync(path.join(root, "appUpdateCore.js"), "utf8"), /20261209-capacity-cycle-history-r2/);
});

test("batch 8 Traditional Chinese remains exact and interpolation is preserved", () => {
  const i18n = embedded();
  i18n.setLanguage("zh-Hant");
  assert.equal(i18n.t("pool_replace_current", { order: "WO-8", step: " 第 3 道" }), "目前掛：WO-8 第 3 道");
  assert.equal(i18n.t("station_cmd_daily_resend", { quantity: 12 }), "重送今日開工（數量 12）");
  assert.equal(i18n.t("pause_failed", { message: "逾時" }), "暫停失敗：逾時");
  assert.equal(i18n.t("report_written", { label: "報工", quantity: "：良品 2 件，不良 0 件", file: "" }), "已寫入 Supabase 報工：良品 2 件，不良 0 件");
});

test("r8 version, deployment sequence, and index cache keys are synchronized", () => {
  const version = JSON.parse(fs.readFileSync(path.join(root, "version.json"), "utf8"));
  const index = fs.readFileSync(path.join(root, "index.html"), "utf8");
  assert.deepEqual(version, { version: "20261209-capacity-cycle-history-r2", deploymentSequence: 20261209002 });
  assert.match(index, /<meta name="machtile-version" content="20261209-capacity-cycle-history-r2">/);
  assert.doesNotMatch(index, /20261208-app-zh-p1-r7/);
});
