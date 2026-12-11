const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = __dirname;
const app = fs.readFileSync(path.join(root, "app.js"), "utf8").replace(/\r\n/g, "\n");
const i18nSource = fs.readFileSync(path.join(root, "i18n.js"), "utf8");
const core = require("./stationCommandCore.js");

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

const NEW_KEYS = [...i18nSource.matchAll(/^\s+((?:op_cmd_|op_daily_|op_pm_abnormal_note_ph|op_report_type_aria)\w*): "/gm)].map((m) => m[1]);

test("B12 keys: zh literal present, vi present/_draft/Chinese-free", () => {
  const i18n = embeddedI18n();
  const keys = [...new Set(NEW_KEYS)];
  assert.ok(keys.length >= 45);
  for (const key of keys) {
    const zh = i18n.dictionaries["zh-Hant"][key];
    const vi = i18n.dictionaries.vi[key];
    assert.equal(typeof zh, "string", key);
    assert.equal(typeof vi, "string", key);
    assert.notEqual(vi, zh, key);
    assert.doesNotMatch(vi, /[一-鿿]/, key);
    assert.match(i18nSource, new RegExp(`${key}: "[^\\n]*", // _draft`), `${key} _draft`);
  }
});

test("core-produced sheet texts: zh unchanged, vi fully translated (no Chinese left)", () => {
  const i18n = embeddedI18n();
  const display = displayTextFn(i18n);
  const model = core.confirmModel({ commandType: "start", machineCode: "A01", order: { id: "WO1", stationStep: 2 }, fresh: { ok: true, partNo: "P" }, legacy: { legacy_snapshot_at: null, legacy_output: 5, legacy_fail: 1 }, otherOrderCount: 2, nowMs: Date.now(), actorRole: "admin", actorName: "Wang" });
  const stopModel = core.confirmModel({ commandType: "stop", machineCode: "A01", order: { id: "WO1", stationStep: 2 }, fresh: { ok: true } });
  const closeModel = core.confirmModel({ commandType: "close", machineCode: "A01", order: { id: "WO1", stationStep: 2 }, fresh: { ok: true }, legacyError: true });
  const noLegacy = core.confirmModel({ commandType: "start", machineCode: "A01", order: { id: "WO1", stationStep: 2 }, fresh: { ok: true } });
  const samples = [
    model.title, model.confirmLabel, model.stepLabel, model.otherOrders, model.notThisOrder, ...model.adminLines, ...model.legacyLines,
    stopModel.title, closeModel.title, ...closeModel.legacyLines, ...noLegacy.legacyLines,
    core.DAILY_START_FIELD_LABEL, core.DAILY_START_EMPTY_TEXT, core.DAILY_START_INVALID_TEXT, core.DAILY_START_FAILED_TEXT,
    core.DAILY_START_QUEUED_TEXT, core.DAILY_START_EXISTS_TEXT, core.DAILY_START_UNCONFIRMED_TEXT, core.DAILY_START_ABSENT_TEXT,
    core.DAILY_START_RETRY_TEXT, core.DAILY_START_ALREADY_TEXT, core.DAILY_START_UNREADABLE_TEXT, core.dailyStartBlockedText(7),
  ];
  i18n.setLanguage("zh-Hant");
  for (const s of samples) assert.equal(display(s), s);
  i18n.setLanguage("vi");
  for (const s of samples) assert.doesNotMatch(display(s), /[一-鿿]/, s);
  assert.equal(display("確認開工"), "Xác nhận bắt đầu");
  assert.equal(display("確認暫停"), "Xác nhận tạm dừng");
  assert.equal(display("第 2 道"), "Công đoạn 2");
  assert.equal(display("這台還掛 3 張別的單"), "Máy này còn gắn 3 lệnh khác");
  assert.match(display(core.dailyStartBlockedText(7)), /\(số lượng 7\)/);
  assert.match(display("最近一次同步（時間不明）顯示：舊 MES 已報 良品 5、不良 1"), /^Lần đồng bộ gần nhất \(không rõ giờ\) hiển thị: MES cũ đã báo đạt 5, lỗi 1$/);
  assert.equal(display("送出失敗：後端原文"), "Gửi thất bại: 後端原文");
  assert.equal(display("其他沒對照的中文"), "其他沒對照的中文");
  assert.equal(display("工廠已完成寫入"), "Nhà máy đã ghi xong");
  i18n.setLanguage("zh-Hant");
});

test("source strings and matching logic untouched; only display sites translate", () => {
  const coreSrc = fs.readFileSync(path.join(root, "stationCommandCore.js"), "utf8");
  assert.ok(coreSrc.includes('title: type ? `確認${pauseAware(type, machineCode)}` : ""'));
  assert.ok(coreSrc.includes('const DAILY_START_FIELD_LABEL = "機台目前加工數量（填機台螢幕上的總數）";'));
  assert.ok(app.includes('machtileSetStationReportBackgroundStatus("工廠已完成寫入"'));
  for (const site of [
    "escapeHtml(machtileDisplayText(model.title))",
    "escapeHtml(machtileDisplayText(model.confirmLabel))",
    "escapeHtml(machtileDisplayText(model.notThisOrder))",
    "escapeHtml(machtileDisplayText(model.otherOrders))",
    "escapeHtml(machtileDisplayText(line))",
    "escapeHtml(machtileDisplayText(sheet.errorText))",
    "escapeHtml(machtileDisplayText(view.title))",
    "escapeHtml(machtileDisplayText(view.text))",
    "escapeHtml(machtileDisplayText(core.DAILY_START_FIELD_LABEL))",
    "escapeHtml(machtileDisplayText(ds.error))",
    "escapeHtml(machtileDisplayText(core.DAILY_START_ABSENT_TEXT))",
    "showToast(machtileDisplayText(toast))",
    'escapeHtml(machtileTranslate("required"))',
  ]) assert.ok(app.includes(site), site);
  // 比對邏輯不碰
  assert.match(app, /\/目前機台已加工數量\/\.test\(message\)/);
});

test("4:30 tab: required marks, placeholder and tab aria-label are translated at apply time", () => {
  assert.ok(app.includes(`text('[data-report-section="afternoonCheck"] .checklist-card strong small', "required");`));
  assert.ok(app.includes(`text('[data-report-section="afternoonCheck"] .radio-card .field-label small', "required");`));
  assert.ok(app.includes('pmNote.placeholder = machtileTranslate("op_pm_abnormal_note_ph")'));
  const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
  assert.ok(html.includes("<strong>下午檢查表 <small>必填</small></strong>"));
  assert.ok(html.includes('placeholder="例如：刀具磨耗偏快，已通知主管確認"'));
});
