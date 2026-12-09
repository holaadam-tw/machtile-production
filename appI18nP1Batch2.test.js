const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = __dirname;
const keys = [
  "session_install_app", "tablet_station_available", "tablet_station_disabled",
  "tablet_station_processing", "tablet_station_pending", "tablet_station_demo_cnc",
  "tablet_station_empty", "tablet_work_planned", "tablet_work_completed",
  "tablet_work_remaining", "tablet_work_defect", "tablet_work_due",
  "tablet_work_view_detail", "dispatch_reported_qty", "dispatch_set_current_order",
  "dispatch_machine_processes", "dispatch_machine_processes_empty",
  "dispatch_unassigned_same_department", "dispatch_unassigned_rule",
  "dispatch_unassigned_empty", "schedule_position", "schedule_current_processing",
  "schedule_qty_due", "schedule_move_forward", "schedule_move_backward",
  "schedule_set_hold", "schedule_choose_assignment_for", "schedule_choose_machine",
  "schedule_assign_machine", "schedule_machine_empty", "schedule_edit_hint",
  "schedule_readonly_hint", "schedule_unassigned",
  "schedule_unassigned_orders", "schedule_drag_assign_suffix", "schedule_assign_first",
  "schedule_unassigned_empty",
];

function loadEmbeddedDictionaries() {
  const source = fs.readFileSync(path.join(root, "i18n.js"), "utf8");
  const context = { window: {}, console, CustomEvent: class {}, localStorage: { getItem: () => null, setItem() {} }, document: { documentElement: { setAttribute() {} }, dispatchEvent() {}, querySelectorAll: () => [], getElementById: () => null } };
  context.window = context;
  vm.runInNewContext(source, context);
  return context.MachTileI18n;
}

test("batch 2 dictionaries stay synchronized and Vietnamese drafts contain no Han characters", () => {
  const zh = JSON.parse(fs.readFileSync(path.join(root, "locales/zh-Hant.json"), "utf8"));
  const vi = JSON.parse(fs.readFileSync(path.join(root, "locales/vi.json"), "utf8"));
  const i18n = loadEmbeddedDictionaries();
  for (const key of keys) {
    assert.equal(i18n.dictionaries["zh-Hant"][key], zh[key], `${key} zh-Hant mismatch`);
    assert.equal(i18n.dictionaries.vi[key], vi[key].value, `${key} vi mismatch`);
    assert.equal(vi[key]._draft, true, `${key} must remain draft`);
    assert.doesNotMatch(vi[key].value, /\p{Script=Han}/u, `${key} Vietnamese contains Han characters`);
  }
});

test("source uses translation keys without changing required login controls or update parser", () => {
  const app = fs.readFileSync(path.join(root, "app.js"), "utf8");
  assert.match(app, /name="email" autocomplete="username" required/);
  assert.match(app, /name="password" autocomplete="current-password" required/);
  assert.match(app, /addEventListener\("invalid".*login_credentials_required/);
  assert.match(app, /addEventListener\("input".*setCustomValidity\(""\)/);
  for (const key of keys) assert.match(app, new RegExp(`machtileTranslate\\([\\s\\S]{0,80}["']${key}["']`), `${key} not used by app`);
  const updateCore = fs.readFileSync(path.join(root, "appUpdateCore.js"), "utf8");
  assert.equal(updateCore.includes("20261208-app-zh-p1-r2"), false);
});

test("version and index remain synchronized after the r3 release", () => {
  const version = JSON.parse(fs.readFileSync(path.join(root, "version.json"), "utf8"));
  const index = fs.readFileSync(path.join(root, "index.html"), "utf8");
  assert.deepEqual(version, { version: "20261209-capacity-cycle-history-r1", deploymentSequence: 20261209001 });
  assert.doesNotMatch(index, /20261208-app-zh-p1-r9/);
  assert.match(index, /<meta name="machtile-version" content="20261209-capacity-cycle-history-r1">/);
});
