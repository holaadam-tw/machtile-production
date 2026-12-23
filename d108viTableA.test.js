const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const appSource = fs.readFileSync(path.join(__dirname, "app.js"), "utf8");
const i18nSource = fs.readFileSync(path.join(__dirname, "i18n.js"), "utf8");
const { dictionaries } = require("./i18n.js");

const tableAWiring = [
  [1, "work_start_first", /label:\s*machtileTranslate\("work_start_first"\)/],
  [2, "daily_start", /label:\s*machtileTranslate\("daily_start"\)/],
  [3, "op_submit_report", /submitLabel:\s*machtileTranslate\("op_submit_report"\)/],
  [4, "op_submit_finish", /submitLabel:\s*machtileTranslate\("op_submit_finish"\)/],
  [5, "field_report_enter", /reportWorkUrl[\s\S]{0,300}machtileTranslate\("field_report_enter"\)/],
  [6, "op_start_first_disabled", /machtileTranslate\("op_start_first_disabled"\)/],
  [7, "op_daily_start_disabled", /machtileTranslate\("op_daily_start_disabled"\)/],
  [8, "field_report_form_title", /reportWorkTitle[\s\S]{0,100}machtileTranslate\("field_report_form_title"\)/],
  [9, "hmc_wo_suggest_loading", /machtileTranslate\("hmc_wo_suggest_loading"\)/],
  [10, "hmc_wo_suggest_load_failed", /machtileTranslate\("hmc_wo_suggest_load_failed"\)/],
  [11, "hmc_wo_suggest_not_found", /machtileTranslate\("hmc_wo_suggest_not_found"\)/],
  [12, "hmc_pallet_report_title", /hmcReportTitle[\s\S]{0,100}machtileTranslate\("hmc_pallet_report_title"\)/],
  [13, "hmc_pallet_report_action_label/help", /machtileTranslate\("hmc_pallet_report_action_label"\)[\s\S]{0,800}machtileTranslate\("hmc_pallet_report_action_help"\)/],
  [14, "hmc_pallet_report_min_input/done/failed", /machtileTranslate\("hmc_pallet_report_min_input"\)[\s\S]{0,1800}machtileTranslate\("hmc_pallet_report_done"[\s\S]{0,600}machtileTranslate\("hmc_pallet_report_failed"\)/],
  [15, "card_step_data_incomplete", /throw new Error\(machtileTranslate\("card_step_data_incomplete"\)\)/],
  [16, "card_process_list_fallback", /cardProcessError\s*=\s*machtileTranslate\("card_process_list_fallback"\)/],
  [17, "card_overqty_tip", /machtileTranslate\("card_overqty_tip",\s*\{ done: info\.done, total: info\.total \}\)/],
  [18, "takeover_use_plain_pause/stop", /machtileTranslate\(stopPause \? "takeover_use_plain_pause" : "takeover_use_plain_stop"\)/],
  [19, "takeover_missing_simid_pause/stop", /machtileTranslate\(machtileStopIsPause\(code\) \? "takeover_missing_simid_pause" : "takeover_missing_simid_stop"\)/],
  [20, "op_fresh_read_failed", /text:\s*machtileTranslate\("op_fresh_read_failed"\)/],
  [21, "station_report_not_ready", /throw new Error\(machtileTranslate\("station_report_not_ready"\)\)/],
  [22, "order_detail_loading", /detailContent[\s\S]{0,150}machtileTranslate\("order_detail_loading"\)/],
  [23, "order_detail_progress_aria", /aria-label="\$\{escapeHtml\(machtileTranslate\("order_detail_progress_aria", \{ percent \}\)\)\}"/],
  [24, "work_start_first", /data-open-report-type="workStart"[\s\S]{0,250}machtileTranslate\("work_start_first"\)/],
  [25, "daily_start", /data-open-report-type="dailyStart"[\s\S]{0,250}machtileTranslate\("daily_start"\)/],
  [26, "op_report_pending_badge", /machtileTranslate\("op_report_pending_badge", \{ count: pendingCount \}\)/],
  [27, "station_report_result_pending", /MACHTILE_STATION_REPORT_RESULT\s*=\s*machtileTranslate\("station_report_result_pending"\)/],
  [28, "op_block_smart_not_loaded", /block\(machtileTranslate\("op_block_smart_not_loaded"\)\)/],
  [29, "op_block_smart_no_legacy", /block\(machtileTranslate\("op_block_smart_no_legacy"\)\)/],
  [30, "op_factory_write_failed", /flow\.error \|\| machtileTranslate\("op_factory_write_failed"\)/],
  [31, "batch_legacy_progress_unavailable", /error:\s*machtileTranslate\("batch_legacy_progress_unavailable"\)/],
  [32, "batch_details_baseline/shift", /machtileTranslate\("batch_details_baseline"[\s\S]{0,500}machtileTranslate\("batch_details_shift"/],
  [33, "batch_daily_machine_title", /machtileTranslate\("batch_daily_machine_title", \{ machine: machineText \}\)/],
  [34, "batch_report_summary_line", /machtileTranslate\("batch_report_summary_line", \{ qty:/],
  [35, "card_ct_need_daily_start", /ed\.error\s*=\s*machtileTranslate\("card_ct_need_daily_start"\)/],
];

const newValues = {
  field_report_enter: ["進入現場報工", "Vào báo công tại hiện trường"],
  op_start_first_disabled: ["首次開工（未啟用）", "Bắt đầu lần đầu (chưa bật)"],
  op_daily_start_disabled: ["今日開工（未啟用）", "Bắt đầu hôm nay (chưa bật)"],
  field_report_form_title: ["現場報工表單", "Biểu mẫu báo công tại hiện trường"],
  hmc_wo_suggest_loading: ["正在載入工單清單...", "Đang tải danh sách đơn…"],
  hmc_wo_suggest_load_failed: ["工單清單載入失敗；仍可手動輸入，或重新整理再試。", "Tải danh sách đơn thất bại; vẫn nhập tay được, hoặc tải lại rồi thử."],
  hmc_wo_suggest_not_found: ["工單管理裡找不到；可直接手動輸入。", "Không tìm thấy trong quản lý đơn; có thể nhập tay luôn."],
  hmc_pallet_report_title: ["多盤多工件報工", "Báo công nhiều pallet・nhiều chi tiết"],
  hmc_pallet_report_action_label: ["報工方式", "Cách báo công"],
  hmc_pallet_report_action_help: ["全部完成：數量達計畫後完成該工序並下盤。部分完成：只下盤換線，工序保持進行中。兩種都不會關閉整台機器。", "Hoàn tất toàn bộ: đạt đủ số kế hoạch thì hoàn thành công đoạn và tháo pallet. Hoàn tất một phần: chỉ tháo pallet đổi chuyền, công đoạn vẫn đang làm. Cả hai đều không tắt cả máy."],
  hmc_pallet_report_min_input: ["請至少替一個工件輸入高於今日已存的累計數，或填本次不良數。", "Hãy nhập cho ít nhất một chi tiết số lũy kế cao hơn số đã lưu hôm nay, hoặc điền số lỗi lần này."],
  hmc_pallet_report_done: ["已建立 {{count}} 筆正式報工；良品 {{good}}、不良 {{bad}}。", "Đã tạo {{count}} bản báo công; đạt {{good}}, lỗi {{bad}}."],
  hmc_pallet_report_failed: ["多盤報工失敗。", "Báo công nhiều pallet thất bại."],
  card_step_data_incomplete: ["工序的工單或機台資料不完整", "Dữ liệu lệnh hoặc máy của công đoạn chưa đầy đủ"],
  card_process_list_fallback: ["工序清單讀取失敗，暫以工單目前道顯示", "Không đọc được danh sách công đoạn, tạm hiển thị theo công đoạn hiện tại của lệnh"],
  card_overqty_tip: ["已報良品 {{done}}，訂單數量 {{total}}", "Đã báo đạt {{done}}／SL đơn {{total}}"],
  takeover_use_plain_pause: ["改用一般暫停", "Dùng tạm dừng thường?"],
  takeover_use_plain_stop: ["改用一般停工", "Dùng dừng máy thường?"],
  takeover_missing_simid_pause: ["缺少 simulationId，請改用一般暫停。", "Thiếu simulationId, hãy dùng tạm dừng thường?"],
  takeover_missing_simid_stop: ["缺少 simulationId，請改用一般停工。", "Thiếu simulationId, hãy dùng dừng máy thường?"],
  station_report_not_ready: ["智慧報工資料尚未就緒", "Dữ liệu báo công thông minh chưa sẵn sàng"],
  order_detail_loading: ["載入工單明細中...", "Đang tải chi tiết lệnh sản xuất…"],
  op_report_pending_badge: ["報工待送 {{count}} 筆", "Báo công chờ gửi: {{count}} bản"],
  station_report_result_pending: ["智慧報工結果仍待確認；不要重送相同數量。", "Kết quả báo công thông minh vẫn chờ xác nhận; đừng gửi lại cùng số lượng."],
  batch_legacy_progress_unavailable: ["舊 MES 進度暫時讀不到（已報顯示「—」），仍可報工。", "Tạm thời không đọc được tiến độ MES cũ (đã báo hiện「—」), vẫn báo công được."],
  batch_details_baseline: ["上次 {{baseline}}｜累計差 {{delta}}", "Lần trước {{baseline}}｜Chênh lệch lũy kế {{delta}}"],
  batch_details_shift: ["本班開工→停工累計 {{minutes}} 分（來源 station_commands）", "Tổng bắt đầu→dừng của ca này {{minutes}} phút (nguồn station_commands)"],
  batch_daily_machine_title: ["{{machine}} 今日開工", "{{machine}} Bắt đầu hôm nay"],
  batch_report_summary_line: ["累計 {{qty}}／良 {{good}}／不良 {{bad}}{{finish}}", "Lũy kế {{qty}}／đạt {{good}}／lỗi {{bad}}{{finish}}"],
  card_ct_need_daily_start: ["這張單在 App 上還沒有開工或報工紀錄，請先送「今日開工」再填時間。", "Đơn này trên App chưa có bản ghi bắt đầu hoặc báo công nào; hãy gửi「Bắt đầu hôm nay」trước rồi mới nhập thời gian."],
};

test("all 35 Table A items are wired to i18n keys", () => {
  assert.equal(tableAWiring.length, 35);
  for (const [number, key, pattern] of tableAWiring) {
    assert.match(appSource, pattern, `Table A #${number} must use ${key}`);
  }
});

test("all new keys preserve exact zh-Hant copy and carry the reviewed vi draft", () => {
  for (const [key, [zh, vi]] of Object.entries(newValues)) {
    assert.equal(dictionaries["zh-Hant"][key], zh, `${key} zh-Hant`);
    assert.equal(dictionaries.vi[key], vi, `${key} vi`);
  }
  assert.equal(dictionaries.vi.submit_report, "Gửi báo công");
  assert.equal(dictionaries.vi.op_submit_report, "Gửi báo công");
});

test("new Vietnamese entries remain visibly marked as draft in source", () => {
  for (const key of Object.keys(newValues)) {
    assert.match(i18nSource, new RegExp(`\\b${key}: [^\\n]+// _draft`), `${key} should be _draft`);
  }
});

test("asset version is consistent for d108", () => {
  const html = fs.readFileSync(path.join(__dirname, "index.html"), "utf8");
  const versions = [...html.matchAll(/202612\d{2}-app-d\d+-r\d+/g)].map((match) => match[0]);
  assert.ok(versions.length > 1);
  assert.deepEqual([...new Set(versions)], ["20261223-app-d108-r1"]);
});
