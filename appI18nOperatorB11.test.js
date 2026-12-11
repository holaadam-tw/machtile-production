const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = __dirname;
const app = fs.readFileSync(path.join(root, "app.js"), "utf8").replace(/\r\n/g, "\n");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8").replace(/\r\n/g, "\n");
const i18nSource = fs.readFileSync(path.join(root, "i18n.js"), "utf8");

const KEYS = {
  op_afternoon_tab: "4:30 檢查",
  op_afternoon_title: "下午 4:30 檢查",
  op_afternoon_desc: "舊流程：不填數量，只確認異常與加班需求",
  op_afternoon_checklist: "下午檢查表",
  op_pm_tool_ok: "刀具狀態正常",
  op_pm_dimension_ok: "抽檢尺寸正常",
  op_pm_schedule_reported: "進度已回報主管",
  op_pm_abnormal_question: "是否異常",
  op_pm_no_abnormal: "無異常",
  op_pm_has_abnormal: "有異常",
  op_pm_abnormal_note: "異常備註",
  op_pm_abnormal_note_hint: "有異常才填",
  op_overtime_plan: "加班安排確認",
  op_overtime_undecided: "尚未決定",
  op_overtime_none: "不加班",
  op_overtime_1730: "加班到 17:30",
  op_overtime_2030: "加班到 20:30",
  op_submit_first_start: "建立首次開工基準",
  op_submit_daily_start: "送出今日開工",
  op_submit_report: "送出報工",
  op_submit_afternoon: "送出下午檢查",
  op_submit_finish: "送出完工回報",
  op_submit_abnormal: "送出異常通報",
  op_camera_taken: "已拍照：{{name}}",
  op_camera_use: "拍照使用",
  op_camera_starting: "相機啟動中",
};

function embeddedI18n() {
  const context = { console, CustomEvent: class {}, localStorage: { getItem: () => null, setItem() {} } };
  context.window = context;
  vm.runInNewContext(i18nSource, context);
  return context.MachTileI18n;
}

test("operator B-rollout strings: zh-Hant literals unchanged, Vietnamese present and different", () => {
  const i18n = embeddedI18n();
  assert.ok(Object.keys(KEYS).length <= 30);
  for (const [key, zh] of Object.entries(KEYS)) {
    assert.equal(i18n.dictionaries["zh-Hant"][key], zh, `${key} zh-Hant literal`);
    const vi = i18n.dictionaries.vi[key];
    assert.equal(typeof vi, "string", `${key} vi`);
    assert.notEqual(vi, zh, `${key} translated`);
    assert.doesNotMatch(vi, /[一-鿿]/, `${key} has no Chinese`);
  }
  i18n.setLanguage("vi");
  assert.equal(i18n.t("op_camera_taken", { name: "a.jpg" }), "Đã chụp ảnh: a.jpg");
  i18n.setLanguage("zh-Hant");
  assert.equal(i18n.t("op_camera_taken", { name: "a.jpg" }), "已拍照：a.jpg");
});

test("4:30 check markup and app.js use translation keys; Chinese fallback text left intact", () => {
  assert.match(html, /data-i18n="op_afternoon_tab">4:30 檢查</);
  assert.match(html, /data-i18n="op_afternoon_title">下午 4:30 檢查</);
  assert.match(html, /data-i18n="op_afternoon_desc">舊流程/);
  for (const k of ["op_overtime_undecided", "op_overtime_none", "op_overtime_1730", "op_overtime_2030"]) assert.ok(html.includes(`data-i18n="${k}"`), k);
  // 寫進備註的 meta.label 仍是中文；只有畫面顯示改走翻譯
  assert.match(app, /afternoonCheck: \{\n    label: "下午 4:30 檢查",/);
  assert.match(app, /submitButton\.textContent = machtileTranslate\(meta\.submitKey\)/);
  for (const k of Object.keys(KEYS).filter((x) => x.startsWith("op_submit_"))) assert.ok(app.includes(`submitKey: "${k}"`), k);
  assert.match(app, /label: toastLabel,/);
  for (const k of ["op_pm_tool_ok", "op_pm_abnormal_note_hint", "op_overtime_plan", "op_afternoon_checklist"]) assert.ok(app.includes(`"${k}"`), k);
  assert.ok(app.includes('machtileTranslate("op_camera_taken"'));
});
