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
  op_operator_title: "操作人員",
  op_operator_unmapped: "（未對照工號）",
  op_operator_none_mapped: "還沒有任何人員對照到 SoftNet 工號，請管理者先補上工號對照。",
  op_operator_confirm: "請確認實際操作的人員；可複選。",
  op_operator_station_login: "此裝置以站別帳號登入，請勾選實際操作的人員（至少一位）才能送出。",
  op_operator_pick_one: "請勾選實際操作的人員（至少一位）。",
  op_operator_none_mapped_block: "勾選的人員都還沒對照到 SoftNet 工號，產值會歸不到人。請改選已對照的人員，或請管理者先補上工號對照。",
  op_block_process_incomplete: "工序識別資料不完整；已阻擋正式送出。",
  op_block_smart_not_loaded: "智慧報工尚未載入，請重新整理後再試。",
  op_block_smart_no_legacy: "智慧報工缺少舊 MES 對照資料，本次未送出；請重新整理或通知主管。",
  op_block_smart_backend: "智慧報工後端尚未同步；未建立正式報工。",
  op_factory_written: "工廠已完成寫入",
  op_factory_write_failed: "工廠寫入失敗，請勿重複報工並通知主管。",
  op_fresh_read_failed: "讀不到最新的工單資料，請重新整理畫面再按。",
  op_dismiss: "知道了",
  op_result_ok_prefix: "成功：",
  op_result_fail_prefix: "失敗：",
  op_unknown_error: "未知錯誤",
};

function embeddedI18n() {
  const context = { console, CustomEvent: class {}, localStorage: { getItem: () => null, setItem() {} } };
  context.window = context;
  vm.runInNewContext(i18nSource, context);
  return context.MachTileI18n;
}

function displayTextFn(i18n) {
  const start = app.indexOf("const MACHTILE_DISPLAY_TEXT_KEYS");
  const end = app.indexOf("document.getElementById(\"machtileLanguageSelect\")", start);
  assert.ok(start > 0 && end > start);
  const code = `const machtileTranslate = (key, params) => i18n.t(key, params) || key;\n${app.slice(start, end)}\nmachtileDisplayText`;
  return vm.runInNewContext(code, { i18n });
}

test("gap strings: zh-Hant literals unchanged, vi present, _draft-marked and Chinese-free", () => {
  const i18n = embeddedI18n();
  for (const [key, zh] of Object.entries(KEYS)) {
    assert.equal(i18n.dictionaries["zh-Hant"][key], zh, `${key} zh`);
    const vi = i18n.dictionaries.vi[key];
    assert.equal(typeof vi, "string", key);
    assert.notEqual(vi, zh);
    assert.doesNotMatch(vi, /[一-鿿]/, key);
    assert.match(i18nSource, new RegExp(`${key}: "[^\\n]*", // _draft`), `${key} marked _draft`);
  }
});

test("machtileDisplayText: zh unchanged, vi translated at display time only", () => {
  const i18n = embeddedI18n();
  const display = displayTextFn(i18n);
  const samples = ["工廠已完成寫入", "請勾選實際操作的人員（至少一位）。", "失敗：讀不到最新的工單資料，請重新整理畫面再按。", "成功：A01（開工）", "失敗：某後端原文", "其他沒對照的中文"];
  i18n.setLanguage("zh-Hant");
  for (const s of samples) assert.equal(display(s), s);
  i18n.setLanguage("vi");
  assert.equal(display("工廠已完成寫入"), "Nhà máy đã ghi xong");
  assert.equal(display("成功：A01（開工）"), "Thành công: A01（開工）");
  assert.equal(display("失敗：未知錯誤"), "Thất bại: Lỗi không xác định");
  assert.match(display("失敗：讀不到最新的工單資料，請重新整理畫面再按。"), /^Thất bại: Không đọc được/);
  assert.equal(display("其他沒對照的中文"), "其他沒對照的中文");
  i18n.setLanguage("zh-Hant");
});

test("source strings used for matching/logic are untouched; only display sites translate", () => {
  // 來源字串與比對邏輯不變
  for (const s of ["工廠已完成寫入", "工廠寫入失敗，請勿重複報工並通知主管。", "智慧報工尚未載入，請重新整理後再試。", "工序識別資料不完整；已阻擋正式送出。", "讀不到最新的工單資料，請重新整理畫面再按。"]) {
    assert.ok(app.includes(`"${s}"`), s);
  }
  assert.ok(app.includes("`成功：${view.title}"));
  assert.ok(app.includes("`失敗：${info.text || error.message || \"未知錯誤\"}`"));
  assert.ok(app.includes('return "請勾選實際操作的人員（至少一位）。";'));
  assert.match(app, /\/操作的人員\|工號\|只能選一位\/\.test\(message\)/);
  assert.match(app, /const field = target \|\| machtileReportValidationTarget\(message\);/);
  assert.ok(app.includes("/後端尚未同步|尚未載入|舊 MES|guard|套用端|資料不完整/.test(text)"));
  // 顯示處才翻
  assert.ok(app.includes("error.textContent = machtileDisplayText(message);"));
  assert.ok(app.includes("showToast(machtileDisplayText(message));"));
  assert.ok(app.includes("if (text) text.textContent = machtileDisplayText(message);"));
  assert.ok(app.includes("escapeHtml(machtileDisplayText(result.text))"));
  assert.ok(app.includes("escapeHtml(machtileDisplayText(sheet.fresh.text))"));
  assert.ok(app.includes('machtileTranslate("op_operator_title")'));
  assert.ok(app.includes('machtileTranslate("op_operator_unmapped")'));
  assert.ok(app.includes('replace("（未對照工號）", "")'));
  assert.match(html, /data-station-report-background-dismiss data-i18n="op_dismiss" hidden>知道了</);
});
