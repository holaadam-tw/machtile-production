const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = __dirname;
const app = fs.readFileSync(path.join(root, "app.js"), "utf8").replace(/\r\n/g, "\n");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8").replace(/\r\n/g, "\n");
const i18nSource = fs.readFileSync(path.join(root, "i18n.js"), "utf8");
const counter = require("./reportCounterCore.js");
const HAN = /[一-鿿]/;

function embeddedI18n() {
  const context = { console, CustomEvent: class {}, localStorage: { getItem: () => null, setItem() {} } };
  context.window = context;
  vm.runInNewContext(i18nSource, context);
  return context.MachTileI18n;
}
function displayText(i18n) {
  const start = app.indexOf("const MACHTILE_DISPLAY_TEXT_KEYS");
  const end = app.indexOf("document.getElementById(\"machtileLanguageSelect\")", start);
  const code = `const machtileTranslate = (key, params) => i18n.t(key, params) || key;\n${app.slice(start, end)}\n({ machtileDisplayText })`;
  return vm.runInNewContext(code, { i18n }).machtileDisplayText;
}

const KEYS = ["op_report_abnormal_btn", "op_noon_no_cycle_baseline", "op_start_photo_label", "op_unit_minute", "op_unit_second", "op_unit_second_per_piece"];

test("B14 keys: zh literal exact, vi present, draft, Chinese-free", () => {
  const i18n = embeddedI18n();
  const zh = { op_report_abnormal_btn: "回報異常", op_noon_no_cycle_baseline: "尚未建立 cycle time 基準，主管需用人工判斷是否加班。", op_start_photo_label: "開啟相機拍開工照片", op_unit_minute: "分", op_unit_second: "秒", op_unit_second_per_piece: "秒 / 件" };
  for (const key of KEYS) {
    assert.equal(i18n.dictionaries["zh-Hant"][key], zh[key], key);
    assert.equal(typeof i18n.dictionaries.vi[key], "string", key);
    assert.doesNotMatch(i18n.dictionaries.vi[key], HAN, key);
    assert.match(i18nSource, new RegExp(`${key}: "[^\\n]*", // _draft`), `${key} _draft`);
  }
});

test("counter-below message: core string unchanged (matching safe), displayed through dictionary", () => {
  const r = counter.totalSemantics(130, 140, 150);
  assert.equal(r.code, "TOTAL_BELOW_REPORTED");
  assert.equal(r.message, "機台數字比系統少，請確認是這張單的數字");
  const i18n = embeddedI18n();
  const display = displayText(i18n);
  i18n.setLanguage("zh-Hant");
  assert.equal(display(r.message), r.message);
  i18n.setLanguage("vi");
  assert.doesNotMatch(display(r.message), HAN);
  assert.notEqual(display(r.message), r.message);
  // 其他擋下句不在字典內：原樣（不破壞）
  assert.equal(display("不良數比這次多出來的件數還多，請確認"), "不良數比這次多出來的件數還多，請確認");
  // 顯示點都過 display，判斷仍用 code
  for (const needle of ["machtileDisplayText(result.message)", "machtileDisplayText(counter?.message)", "machtileDisplayText(counterResult.message)", "machtileDisplayText(model.counter.message)"]) assert.ok(app.includes(needle), needle);
});

test("index.html keeps the zh literals; abnormal button and start form wired for vi", () => {
  assert.match(html, /data-report-type="abnormal" data-i18n="op_report_abnormal_btn">回報異常<\/button>/);
  for (const lit of ["開啟相機拍開工照片", "<small>必填</small>", "<small class=\"opt\">選填</small>", "<span>分</span>", "<span>秒 / 件</span>", "placeholder=\"分\"", "placeholder=\"秒\""]) assert.ok(html.includes(lit), lit);
  for (const needle of ['"op_start_photo_label"', 'label[for="cycleMinutes"] small', 'label[for="programUpload"] small', '"op_unit_second_per_piece"', 'machtileTranslate("op_noon_no_cycle_baseline")']) assert.ok(app.includes(needle), needle);
});
