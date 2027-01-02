const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

function freshI18n() {
  delete require.cache[require.resolve("./i18n.js")];
  delete global.MachTileI18n;
  delete global.machtileT;
  global.localStorage = {
    values: new Map(),
    getItem(key) { return this.values.get(key) || null; },
    setItem(key, value) { this.values.set(key, value); }
  };
  return require("./i18n.js");
}

test("falls back to zh-Hant and warns only once", () => {
  const i18n = freshI18n();
  const warnings = [];
  const original = console.warn;
  console.warn = (message) => warnings.push(message);
  try {
    i18n.setLanguage("vi");
    delete i18n.dictionaries.vi.report;
    assert.equal(i18n.t("report"), "報工");
    assert.equal(i18n.t("report"), "報工");
    assert.equal(warnings.length, 1);
  } finally { console.warn = original; }
});

test("interpolates named parameters", () => {
  const i18n = freshI18n();
  assert.equal(i18n.t("dispatch_pool_count", { count: 3 }), "待做池：目前 3 張可接");
});

test("reported baseline changed message exists in Chinese and Vietnamese", () => {
  const i18n = freshI18n();
  assert.equal(i18n.dictionaries["zh-Hant"].reported_baseline_changed, "已報數量已變更，請重新整理後再報工");
  assert.match(i18n.dictionaries.vi.reported_baseline_changed, /thay đổi/);
});

test("simplified order detail has complete matching Chinese and Vietnamese translations", () => {
  const i18n = freshI18n();
  const source = fs.readFileSync(path.join(__dirname, "app.js"), "utf8");
  const keys = [...new Set([
    ...[...source.matchAll(/machtileTranslate\("(order_detail_[^"]+)"/g)].map((match) => match[1]),
    "order_detail_inspection_required", "order_detail_inspection_not_required"
  ])];
  assert.ok(keys.length >= 40, "test must cover every simplified-detail translation key");
  for (const key of keys) {
    assert.equal(typeof i18n.dictionaries["zh-Hant"][key], "string", `${key} zh-Hant`);
    assert.equal(typeof i18n.dictionaries.vi[key], "string", `${key} vi`);
    assert.notEqual(i18n.dictionaries.vi[key], i18n.dictionaries["zh-Hant"][key], `${key} is translated`);
  }
  i18n.setLanguage("vi");
  assert.equal(i18n.t("order_detail_progress_value", { done: 12, total: 40 }), "12 / 40 sản phẩm");
  assert.equal(i18n.t("order_detail_qty_value", { good: 12, bad: 1 }), "Tốt 12 · Lỗi 1");
});

test("switches language, persists per device and rejects unsupported values", () => {
  const i18n = freshI18n();
  assert.equal(i18n.getLanguage(), "zh-Hant");
  assert.equal(i18n.setLanguage("vi"), true);
  assert.equal(i18n.t("report"), "Báo cáo");
  assert.equal(global.localStorage.getItem(i18n.STORAGE_KEY), "vi");
  assert.equal(i18n.setLanguage("en"), false);
  assert.equal(i18n.getLanguage(), "vi");
  i18n.setLanguage("zh-Hant");
  assert.equal(i18n.t("report"), "報工");
});

test("instant quantity and start timeout copy exists in both languages", () => {
  const i18n = freshI18n();
  assert.equal(i18n.t("overtime_start_work"), "加班開工");
  assert.equal(i18n.t("card_qty_syncing"), "剛報工，同步中");
  assert.equal(i18n.t("card_qty_sync_slow"), "同步較慢，請稍後重新整理");
  assert.equal(i18n.t("start_unconfirmed_retry"), "上次開工尚未確認，請確認後再按");
  i18n.setLanguage("vi");
  assert.equal(i18n.t("overtime_start_work"), "Bắt đầu tăng ca");
  assert.equal(i18n.t("card_qty_syncing"), "Vừa báo công, đang đồng bộ");
  assert.equal(i18n.t("card_qty_sync_slow"), "Đồng bộ chậm, vui lòng tải lại sau");
  assert.match(i18n.t("start_unconfirmed_retry"), /chưa được xác nhận/);
});

test("locale files have matching keys and every Vietnamese entry is marked draft", () => {
  const i18n = freshI18n();
  const zh = JSON.parse(fs.readFileSync(path.join(__dirname, "locales/zh-Hant.json"), "utf8"));
  const vi = JSON.parse(fs.readFileSync(path.join(__dirname, "locales/vi.json"), "utf8"));
  assert.deepEqual(Object.keys(vi).sort(), Object.keys(zh).sort());
  for (const [key, value] of Object.entries(zh)) {
    assert.equal(i18n.dictionaries["zh-Hant"][key], value, `${key} zh-Hant embedded dictionary`);
    assert.equal(i18n.dictionaries.vi[key], vi[key].value, `${key} vi embedded dictionary`);
  }
  Object.values(vi).forEach((entry) => {
    assert.equal(entry._draft, true);
    assert.equal(typeof entry.value, "string");
    assert.ok(entry.value.length > 0);
  });
  assert.equal(i18n.dictionaries["zh-Hant"].close_short_guard_title_unknown, "這張還沒做完");
  assert.match(i18n.dictionaries.vi.close_short_guard_title_unknown, /chưa làm xong/);
});

test("L-202 完工防呆整道做滿，兩種語言都帶本台做掉的量", () => {
  const i18n = freshI18n();
  const key = "close_short_guard_step_full";
  assert.equal(i18n.t(key, { own: 111 }), "這台做了 111 件，加上別台這一道已經做滿");
  i18n.setLanguage("vi");
  assert.match(i18n.t(key, { own: 112 }), /^Máy này đã làm 112 sản phẩm.*đã đủ số lượng\.$/);
});

test("UI fix: preview-offline sentence exists in zh/vi and verdict wording has no engineer words", () => {
  const i18n = freshI18n();
  assert.equal(i18n.dictionaries["zh-Hant"].simple_report_preview_offline, "沒有網路，這筆還沒報進去，請再按一次。");
  assert.ok(i18n.dictionaries.vi.simple_report_preview_offline.length > 10);
  assert.doesNotMatch(i18n.dictionaries.vi.simple_report_preview_offline, /[一-鿿]/);
  assert.ok(i18n.dictionaries["zh-Hant"].simple_block_receipt.includes("委外還沒收貨"));
  const core = require("./stationReportCore.js");
  const src = require("node:fs").readFileSync(require("node:path").join(__dirname, "stationReportCore.js"), "utf8");
  assert.doesNotMatch(src.match(/const verdict = [^\n]*/)[0], /guard|舊 MES/);
  assert.equal(core.operatorMessageKey("PREV_OUTSOURCE_NOT_RECEIVED"), "simple_block_receipt");
});

test("UI fix: offline banner and pool note have zh/vi and no engineering words", () => {
  const i18n = freshI18n();
  assert.equal(i18n.dictionaries["zh-Hant"].offline_banner, "網路斷線，畫面資料可能不是最新");
  assert.doesNotMatch(i18n.dictionaries.vi.offline_banner, /[\u4e00-\u9fff]/);
  for (const lang of ["zh-Hant", "vi"]) {
    assert.doesNotMatch(i18n.dictionaries[lang].pool_note, /pilot|APS/);
    assert.doesNotMatch(i18n.dictionaries[lang].station_cmd_legacy_status, /派工橋|cầu điều/);
  }
  assert.ok(i18n.dictionaries["zh-Hant"].op_notify_planner_suffix.includes("生管"));
});

test("UI fix: daily-start field says machine-screen total (no 今日) and has the one-line tip in zh/vi", () => {
  const i18n = freshI18n();
  assert.equal(i18n.dictionaries["zh-Hant"].op_daily_label, "機台目前加工數量（填機台螢幕上的總數）");
  assert.doesNotMatch(i18n.dictionaries["zh-Hant"].op_daily_label, /今日/);
  assert.doesNotMatch(i18n.dictionaries.vi.op_daily_label, /hôm nay/i);
  assert.match(i18n.dictionaries["zh-Hant"].station_cmd_daily_tip, /這格只記錄，不會報工/);
  assert.match(i18n.dictionaries.vi.station_cmd_daily_tip, /TỔNG/);
  assert.doesNotMatch(i18n.dictionaries.vi.station_cmd_daily_tip, /[\u4e00-\u9fff]/);
});
