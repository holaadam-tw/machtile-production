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
  const code = `const machtileTranslate = (key, params) => i18n.t(key, params) || key;\n${app.slice(start, end)}\n({ machtileDisplayText, machtileDisplayParams })`;
  return vm.runInNewContext(code, { i18n });
}
const PAUSE = (s) => s.replace(/停工/g, "暫停");
const HAN = /[一-鿿]/;

test("B13 keys: zh literal present, vi present/_draft/Chinese-free", () => {
  const i18n = embeddedI18n();
  const keys = [...i18nSource.matchAll(/^\s+((?:op_rej_|op_rejt_|op_cmd_done_pause|op_cmd_old_pause)\w*): "/gm)].map((m) => m[1]);
  const uniq = [...new Set(keys)];
  assert.ok(uniq.length >= 45);
  for (const key of uniq) {
    const zh = i18n.dictionaries["zh-Hant"][key];
    const vi = i18n.dictionaries.vi[key];
    assert.equal(typeof zh, "string", key);
    assert.equal(typeof vi, "string", key);
    assert.doesNotMatch(vi, HAN, key);
    assert.match(i18nSource, new RegExp(`${key}: "[^\\n]*", // _draft`), `${key} _draft`);
  }
});

test("every REJECT_TEXT / REJECT_TITLE / fallback: zh verbatim, vi translated with no Chinese", () => {
  const i18n = embeddedI18n();
  const { machtileDisplayText: display } = displayTextFn(i18n);
  const samples = [
    ...Object.values(core.REJECT_TEXT), ...Object.values(core.REJECT_TITLE),
    "舊 MES 沒有套用這次指令。", "沒有完成，舊 MES 狀態請核對", "結果待核對", "已過期", "關站前請確認",
    "沒有開工", "沒有停工", "沒有暫停", "沒有關站", "沒有接下一道", "已暫停", "舊 MES 已暫停。",
    core.START_REJECT_STATION_NOT_SET_TEXT,
  ];
  for (const code of Object.keys(core.REJECT_TEXT)) {
    samples.push(PAUSE(core.REJECT_TEXT[code]));
    // 實際從 statusView 走一遍（拒絕行）
    const view = core.statusView({ status: "rejected", reject_code: code, command_type: "stop" }, "stop", 0, "B01");
    samples.push(view.title, view.text);
  }
  i18n.setLanguage("zh-Hant");
  for (const s of samples) assert.equal(display(s), s);
  i18n.setLanguage("vi");
  for (const s of samples) assert.doesNotMatch(display(s), HAN, s);
  assert.doesNotMatch(display(core.REJECT_TEXT.OUTCOME_UNKNOWN), HAN);
  i18n.setLanguage("zh-Hant");
});

test("every untouched/unknown code path through statusView has no Chinese in vi", () => {
  const i18n = embeddedI18n();
  const { machtileDisplayText: display } = displayTextFn(i18n);
  i18n.setLanguage("vi");
  const codes = [...core.LEGACY_UNTOUCHED_CODES, ...core.LEGACY_CHANGED_CODES, "SOME_NEW_CODE", "EXPIRED"];
  for (const type of ["start", "stop", "close", "claim_next"]) {
    for (const machine of ["A01", "B01"]) {
      for (const code of codes) {
        const status = code === "EXPIRED" ? "expired" : "rejected";
        const v = core.statusView({ status, reject_code: code, command_type: type }, type, 0, machine);
        assert.doesNotMatch(display(v.title), HAN, `${type}/${machine}/${code} title ${v.title}`);
        assert.doesNotMatch(display(v.text), HAN, `${type}/${machine}/${code} text ${v.text}`);
      }
    }
  }
  i18n.setLanguage("zh-Hant");
});

test("safety sentences keep their meaning in vi (uncertain/already-changed never read as 'no effect')", () => {
  const i18n = embeddedI18n();
  const { machtileDisplayText: display } = displayTextFn(i18n);
  i18n.setLanguage("vi");
  const T = core.REJECT_TEXT;
  // 不確定：必須有「KHÔNG chắc」＋對照／詢問，不可出現「không thay đổi」「không có hiệu lực」
  for (const code of ["OUTCOME_UNKNOWN", "INTERNAL_ERROR", "MANUAL_RELEASED"]) {
    const vi = display(T[code]);
    assert.match(vi, /KHÔNG chắc/, code);
    assert.match(vi, /quản lý sản xuất/, code);
    assert.doesNotMatch(vi, /không thay đổi|không có hiệu lực/, code);
  }
  // 舊 MES 已改：必須說「ĐÃ thay đổi」，LATE 另要「ĐỪNG bấm lại」
  for (const code of ["LEGACY_APPLIED_LATE", "LEGACY_PARTIAL_WRITE", "ORDER_CHANGED_DURING_APPLY"]) {
    const vi = display(T[code]);
    assert.match(vi, /ĐÃ thay đổi/, code);
    assert.match(vi, /quản lý sản xuất/, code);
    assert.doesNotMatch(vi, /không thay đổi|không có hiệu lực/, code);
  }
  assert.match(display(T.LEGACY_APPLIED_LATE), /ĐỪNG bấm lại/);
  assert.match(display(T.LEGACY_PARTIAL_WRITE), /một phần/);
  // 舊 MES 沒動：必須明說「không thay đổi」
  assert.match(display(T.STALE_COMMAND), /không thay đổi/);
  assert.match(display(T.EXPIRED), /MES cũ không thay đổi/);
  assert.match(display("舊 MES 沒有套用這次指令。"), /không áp dụng/);
  // 標題
  assert.match(display(core.REJECT_TITLE.OUTCOME_UNKNOWN), /không chắc chắn/);
  assert.match(display(core.REJECT_TITLE.LEGACY_APPLIED_LATE), /đã thay đổi/);
  i18n.setLanguage("zh-Hant");
});

test("startReject notice params are translated at the display site; core strings and matching untouched", () => {
  const i18n = embeddedI18n();
  const { machtileDisplayParams } = displayTextFn(i18n);
  i18n.setLanguage("vi");
  const p = machtileDisplayParams({ title: "沒有開工", reason: core.REJECT_TEXT.ALREADY_RUNNING });
  assert.doesNotMatch(p.title + p.reason, HAN);
  assert.doesNotMatch(i18n.t("start_reject_generic", p), HAN);
  i18n.setLanguage("zh-Hant");
  const z = machtileDisplayParams({ title: "沒有開工", reason: "x" });
  assert.equal(z.title, "沒有開工");
  const coreSrc = fs.readFileSync(path.join(root, "stationCommandCore.js"), "utf8");
  assert.ok(coreSrc.includes('const UNTOUCHED_FALLBACK_TEXT = "舊 MES 沒有套用這次指令。";'));
  assert.ok(coreSrc.includes('const UNKNOWN_CODE_TEXT = "沒有完成，舊 MES 狀態請核對";'));
  assert.ok(coreSrc.includes('LEGACY_APPLIED_LATE: "舊 MES 已經改了，但回報太晚；不要再按，請看機台電子紙或問生管核對",'));
  assert.ok(app.includes("machtileTranslate(notice.key, machtileDisplayParams(notice.params))"));
});
