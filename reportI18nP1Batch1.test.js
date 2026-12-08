const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const KEYS = [
  "report_validation_total_required", "report_validation_cycle_required",
  "report_validation_first_article_required", "report_validation_machine_qty_required",
  "report_validation_qty_nonnegative", "report_validation_reported_loading",
  "report_validation_reported_unavailable", "report_validation_baseline_loading",
  "report_validation_baseline_unavailable", "station_report_select_defect_reason",
  "station_report_operator_unselected", "station_report_confirmation_info",
  "station_report_order_suffix", "station_report_step", "station_report_confirmation_qty",
  "station_report_available_qty", "station_report_predicted_issue_qty",
  "station_report_time_limit_qty", "station_report_estimated_suffix",
  "station_report_previous_step", "station_report_hold_confirm",
  "station_report_edit_repreview", "station_report_preview_guard_incomplete",
  "station_report_soft_preview_incomplete", "station_report_preview_invalid",
  "station_report_confirmation_blocked", "station_report_next_clear",
  "station_report_context_incomplete", "station_report_preview_hint",
  "station_report_factory_calculating", "station_report_factory_no_response",
  "station_report_retry", "station_report_resend_same", "station_report_aria_label",
  "station_report_title", "station_report_preview_confirm",
  "station_report_defect_reason_required", "station_report_old_order_note",
  "station_report_preview_button"
];

test("P1 batch 1 has 39 synchronized draft translations without Han text in Vietnamese", () => {
  delete require.cache[require.resolve("./i18n.js")];
  global.localStorage = { getItem: () => null, setItem: () => {} };
  const i18n = require("./i18n.js");
  const zh = JSON.parse(fs.readFileSync(path.join(__dirname, "locales/zh-Hant.json"), "utf8"));
  const vi = JSON.parse(fs.readFileSync(path.join(__dirname, "locales/vi.json"), "utf8"));
  assert.equal(KEYS.length, 39);
  for (const key of KEYS) {
    assert.equal(i18n.dictionaries["zh-Hant"][key], zh[key], `${key} zh-Hant sync`);
    assert.equal(i18n.dictionaries.vi[key], vi[key]?.value, `${key} vi sync`);
    assert.equal(vi[key]?._draft, true, `${key} vi draft`);
    assert.doesNotMatch(vi[key].value, /\p{Script=Han}/u, `${key} vi has no Han text`);
  }
});

test("P1 batch 1 keeps representative Traditional Chinese UI copy byte-for-byte", () => {
  delete require.cache[require.resolve("./i18n.js")];
  global.localStorage = { getItem: () => null, setItem: () => {} };
  const i18n = require("./i18n.js");
  assert.equal(i18n.t("report_validation_total_required"), "請填寫工件總數。");
  assert.equal(i18n.t("station_report_confirmation_qty", { good: 3, bad: 1, available: 8 }), "本次良 3／不良 1；目前可報 8");
  assert.equal(i18n.t("station_report_factory_calculating", { seconds: 12 }), "工廠計算中… 12 秒");
  assert.equal(i18n.t("station_report_preview_button"), "先預覽，不寫入舊 MES");
});

test("P1 batch 1 source no longer carries the selected hardcoded UI literals", () => {
  const source = fs.readFileSync(path.join(__dirname, "app.js"), "utf8");
  for (const text of [
    'return "請填寫工件總數。"', 'return "良品與這次不良數不可小於 0。"',
    '>長按 0.8 秒確認報工<', '>先預覽，不寫入舊 MES<',
    '<strong>智慧報工</strong><span>套用端預覽 → 確認</span>'
  ]) assert.equal(source.includes(text), false, text);
});
