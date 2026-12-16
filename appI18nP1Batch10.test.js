const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = __dirname;
const app = fs.readFileSync(path.join(root, "app.js"), "utf8").replace(/\r\n/g, "\n");
const i18nSource = fs.readFileSync(path.join(root, "i18n.js"), "utf8");
const classificationKeys = [
  ["feedback_reported_quantity_changed", "simple_block_changed"],
  ["report_followup_record_unconfirmed", "simple_report_unconfirmed"],
  ["report_followup_failed", "simple_report_unconfirmed"],
  ["station_report_result_unconfirmed", "simple_report_unconfirmed"],
  ["report_original_unconfirmed", "simple_report_unconfirmed"],
  ["report_guard_not_loaded", "simple_block_unavailable"],
  ["station_report_data_incomplete", "simple_block_unavailable"],
];
const fragmentKeys = [
  "common_not_provided", "pool_replace_step_suffix", "common_just_now",
  "report_result_quantity", "report_result_attachment", "report_result_attachment_pending",
];

function embeddedI18n() {
  const context = { window: {}, console, CustomEvent: class {}, localStorage: { getItem: () => null, setItem() {} }, document: { documentElement: { setAttribute() {} }, dispatchEvent() {}, querySelectorAll: () => [], getElementById: () => null } };
  context.window = context;
  vm.runInNewContext(i18nSource, context);
  return context.MachTileI18n;
}

function currentClassifier(i18n) {
  const start = app.indexOf("function machtileSimpleReportPlainError(");
  const end = app.indexOf("\n}\n", start) + 3;
  assert.ok(start >= 0 && end > start, "classifier source must be extractable");
  const displayStart = app.indexOf("const MACHTILE_DISPLAY_TEXT_KEYS");
  const displayEnd = app.indexOf("document.getElementById(\"machtileLanguageSelect\")", displayStart);
  assert.ok(displayStart >= 0 && displayEnd > displayStart, "display-text source must be extractable");
  return vm.runInNewContext(`${app.slice(displayStart, displayEnd)}\n${app.slice(start, end)}\nmachtileSimpleReportPlainError`, {
    machtileTranslate: (key, params) => i18n.t(key, params),
  });
}

function oldClassifier(message, translate) {
  const text = String(message || "");
  if (/已報數量已改變|委外單剛被別人改過/.test(text)) return translate("simple_block_changed");
  if (/仍待確認|不要重送|請勿重送|未確認|仍無法確認/.test(text)) return translate("simple_report_unconfirmed");
  if (/後端尚未同步|尚未載入|舊 MES|guard|套用端|資料不完整/.test(text)) return translate("simple_block_unavailable");
  return text;
}

test("Traditional Chinese classifier is byte-for-byte equivalent to the old function for 36 inputs", () => {
  const i18n = embeddedI18n();
  i18n.setLanguage("zh-Hant");
  const classify = currentClassifier(i18n);
  const samples = [
    "", "未知錯誤", "網路中斷", "逾時", "權限不足", "工單不存在",
    "已報數量已改變", "已報數量已改變，請重新預覽", "委外單剛被別人改過", "前綴：委外單剛被別人改過",
    "仍待確認", "結果仍待確認，請稍後", "不要重送", "請不要重送這一筆", "請勿重送", "請勿重送數量",
    "未確認", "App 報工紀錄未確認", "仍無法確認", "仍無法確認原報工狀態",
    "後端尚未同步", "智慧報工後端尚未同步；未建立正式報工。", "尚未載入", "智慧報工 guard 尚未載入",
    "舊 MES 回傳失敗", "guard missing", "套用端沒有回應", "報工資料不完整",
    "暫時無法核對已報數量，請稍後再按", "工序識別資料不完整；已阻擋正式送出。",
    "已報數量已變更，請重新整理後再報工", "原報工仍在處理；請勿建立第二筆。",
    "正在查詢原報工識別碼…", "這台還有報工在送出中，請等它送完再報",
    "委外單已更新", "資料完整但服務忙碌",
  ];
  assert.ok(samples.length >= 30);
  for (const sample of samples) {
    assert.equal(classify(sample), oldClassifier(sample, (key) => i18n.t(key)), sample);
  }
  assert.match(app.slice(app.indexOf("function machtileSimpleReportPlainError("), app.indexOf("const marker", app.indexOf("function machtileSimpleReportPlainError("))),
    /if \(\/已報數量已改變\|委外單剛被別人改過\/\.test\(text\)\)[\s\S]*if \(\/仍待確認\|不要重送\|請勿重送\|未確認\|仍無法確認\/\.test\(text\)\)[\s\S]*if \(\/後端尚未同步\|尚未載入\|舊 MES\|guard\|套用端\|資料不完整\/\.test\(text\)\)/);
});

test("all seven App-translated Vietnamese errors map to their existing categories", () => {
  const i18n = embeddedI18n();
  i18n.setLanguage("vi");
  const classify = currentClassifier(i18n);
  for (const [key, category] of classificationKeys) {
    const message = i18n.t(key, { message: "TIMEOUT-42" });
    assert.equal(classify(message), i18n.t(category), `${key} must map to ${category}`);
  }
});

test("batch 10 fragment keys stay synchronized, exact in zh-Hant, and draft without Han in vi", () => {
  const zh = JSON.parse(fs.readFileSync(path.join(root, "locales/zh-Hant.json"), "utf8"));
  const vi = JSON.parse(fs.readFileSync(path.join(root, "locales/vi.json"), "utf8"));
  const i18n = embeddedI18n();
  for (const key of fragmentKeys) {
    assert.equal(i18n.dictionaries["zh-Hant"][key], zh[key]);
    assert.equal(i18n.dictionaries.vi[key], vi[key].value);
    assert.equal(vi[key]._draft, true);
    assert.doesNotMatch(vi[key].value, /\p{Script=Han}/u);
  }
  i18n.setLanguage("zh-Hant");
  assert.equal(i18n.t("common_not_provided"), "未提供");
  assert.equal(i18n.t("pool_replace_step_suffix", { step: 3 }), " 第 3 道");
  assert.equal(i18n.t("common_just_now"), "剛剛");
  assert.equal(i18n.t("report_result_quantity", { good: 8, bad: 2 }), "：良品 8 件，不良 2 件");
  assert.equal(i18n.t("report_result_attachment", { count: 4 }), "，附件 4 個");
  assert.equal(i18n.t("report_result_attachment_pending"), "，附件待補");
});

test("r10 version, sequence, cache keys, and protected updater are synchronized", () => {
  const version = JSON.parse(fs.readFileSync(path.join(root, "version.json"), "utf8"));
  const index = fs.readFileSync(path.join(root, "index.html"), "utf8");
  assert.ok(Number.isInteger(version.deploymentSequence));
  assert.equal(index.match(/<meta name="machtile-version" content="([^"]+)">/)?.[1], version.version);
  assert.doesNotMatch(index, /20261208-app-zh-p1-r9/);
  assert.doesNotMatch(fs.readFileSync(path.join(root, "appUpdateCore.js"), "utf8"), /20261214-b07-r1/);
});
