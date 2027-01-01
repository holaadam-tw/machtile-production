(function (root) {
  "use strict";

  const STORAGE_KEY = "machtile.language";
  const DEFAULT_LANGUAGE = "zh-Hant";
  const SUPPORTED_LANGUAGES = [DEFAULT_LANGUAGE, "vi"];
  const warned = new Set();

  const dictionaries = {
    "zh-Hant": {
      // 管理員切換視角＋新增機台卡
      opnav_label: "常用工具",
      opnav_history: "紀錄查詢",
      opnav_tv: "現場電視",
      opnav_reports: "營運分析",
      opnav_guide: "使用說明",
      viewas_label: "視角",
      viewas_admin: "管理員",
      viewas_planner: "生管",
      viewas_lathe: "作業員・車床課",
      viewas_mill: "作業員・銑床課",
      viewas_assembly: "作業員・組裝",
      viewas_banner: "預覽中：{{view}}（只能看，不能送出）",
      viewas_exit: "回到管理員",
      viewas_blocked: "預覽模式不能送出",
      viewas_leave: "預覽中不能離開這一頁，請先按「回到管理員」",
      viewas_close_first: "請先關閉視窗或清掉還沒送的數字，再切換視角",
      viewas_waiting: "還有資料在處理，完成後自動切換",
      viewas_busy: "還有資料沒送完或在等工廠回應，請稍後再切換視角",
      viewas_load_failed: "資料讀取失敗，請稍後再試",
      machine_add_card: "＋ 新增機台",
      part_number: "料號",
      card_step_total_split: "這台 {{machine}}・其他機台 {{other}}",
      report_applied_success: "報工成功：良品 {{good}} 件",
      report_applied_success_with_defect: "報工成功：良品 {{good}} 件、不良 {{fail}} 件",
      app_update_available: "有新版本",
      app_update_button: "更新",
      data_refresh_button: "重新整理",
      data_refresh_running: "更新中…",
      station_report_busy_feedback: "處理中，請稍候",
      data_refresh_busy: "有視窗開著或資料處理中，先不重新整理",
      data_refresh_failed: "重新整理失敗，請稍後再試",
      data_refresh_last_updated: "最後更新 {{time}}",
      data_refresh_never: "尚未更新",
      data_refresh_auto_failed: "自動更新失敗，請按重新整理",
      admin_drawer_version: "版本 {{version}}",
      outsource_receipt_question: "上一道〈{{step}}〉委外還沒收貨，回來幾件？",
      outsource_receipt_material_question: "上一道『{{step}}（{{vendor}}）』的素材收到了嗎？",
      outsource_receipt_material_question_qty: "上一道『{{step}}（{{vendor}}）』的素材 {{qty}} 件收到了嗎？",
      outsource_receipt_count_question: "上一道『{{step}}（{{vendor}}）』委外回來幾件？",
      outsource_receipt_multi_step: "連續 {{count}} 道委外，每一道都會收這個數量",
      outsource_receipt_received: "收到了，送出報工",
      outsource_receipt_received_next: "收到了，下一步長按確認",
      sticky_pick_missing: "原本那張已不在，請重新選",
      sticky_pick_missing_detail: "原本選的是 {{order}} 第 {{step}} 道，可能已完工、換道次或暫停。選好下面一張才可以報工。",
      sticky_pick_unread: "工單清單還沒讀到，請稍候或按重新整理",
      card_process_read_warning: "讀不到最新第幾道，先不要開工或報工，等一下會自動重讀",
      sticky_pick_choose: "選這張",
      sticky_pick_first: "這台掛了 {{count}} 張單，請先選現在做哪張",
      sticky_pick_other_reported: "{{order}} 是 {{at}} 選的，之後 {{other}} 有報工，現在做哪張？",
      sticky_pick_other_started: "{{order}} 是 {{at}} 選的，之後 {{other}} 有開工，現在做哪張？",
      sticky_pick_queue_changed: "{{order}} 是 {{at}} 選的，生管已把 {{other}} 改排第一，現在做哪張？",
      sticky_pick_new_day: "{{order}} 是 {{at}} 選的，已經換一天，今天做哪張？",
      sticky_pick_rule: "選好之前，報工、開工、停工、完工都不能按。",
      sticky_pick_checking: "正在確認這台現在做哪張，請稍候",
      sticky_pick_block: "{{machine}} 還沒選好現在做哪張單，沒有送出。請先到機台卡片選一張。",
      sticky_pick_report_changed: "這台已改選別張（{{order}}），這張報工沒有送出。請關掉，從機台卡片重新打開。",
      sticky_pick_command_changed: "這台已改選別張，沒有送出。請關掉，從機台卡片重新按。",
      sticky_pick_batch: "請先選現在做哪張",
      sticky_pick_note: "選好的單會留在這台平板；別張有新的報工、生管改排或換一天，會請你再選一次。",
      sticky_pick_other_user: "這張是上一位登入的人選的；要做別張請在下面切換。",
      sticky_pick_expired: "原本選的單需要重新確認",
      sticky_pick_expired_activity: "這張是 {{date}} 選的，之後 {{order}} 有開工或報工，現在做哪張？",
      sticky_pick_expired_schedule: "這張是 {{date}} 選的，生管已改排第一張，現在做哪張？",
      sticky_pick_expired_day: "這張是 {{date}} 選的，已換了工作日，現在做哪張？",
      report_sheet_left_not_sent: "{{machine}} 的 {{order}} 這筆沒有送出，請回 {{machine}} 再按一次送出。",
      report_entry_changed_resend: "數字改過了，請再確認後送出。",
      outsource_receipt_preview_title: "只是預覽，還沒有送出",
      outsource_receipt_preview_note: "送出時會一併收貨 {{qty}} 件（會先問你收到了沒）。",
      outsource_receipt_preview_note_count: "送出時會先問委外實際回來幾件，再一併收貨。",
      outsource_receipt_stale: "委外單剛被別人改過，請重新預覽",
      outsource_receipt_previous_step: "上一道",
      outsource_receipt_doc4: "委外單：{{numbers}}",
      outsource_receipt_quantity: "實際回來件數",
      outsource_receipt_note: "填實際回來的件數，系統會先收貨再報工",
      outsource_receipt_confirm: "確認收貨並報工",
      outsource_receipt_range: "請輸入 1 到 {{max}} 件。",
      outsource_receipt_cancelled: "已取消；本次沒有代收貨或報工。",
      missing_doc4_defer_message: "上一道{{step}}（廠商）沒有委外單。按「先報工、通知生管補單」會照常報工，但不會自動扣料；生管會在 Factory 收到待補清單。",
      missing_doc4_defer_confirm: "先報工、通知生管補單",
      missing_doc4_defer_cancel: "取消",
      report_limit_available_station: "目前最多可報 {{available}} 件（上一道 {{station}} 已報 {{reported}} 件）",
      report_limit_wait_station: "等 {{station}} 報工後才能報",
      report_limit_available_outsource: "目前最多可報 {{available}} 件（上一道委外 {{step}} 已收貨 {{reported}} 件）",
      report_limit_wait_outsource: "等委外收貨後才能報",
      report_first_step_overrun: "這次比開單數量多 {{n}} 件（開單 {{order}} 件）。第一道不限數量，可以直接送出。",
      over_previous_title: "這次比上一站多報 {{count}} 件，請選原因", over_previous_choose: "多報原因", over_previous_f01: "F01 漏報／晚報", over_previous_retest: "同一台重測", over_previous_other: "其他", over_previous_other_label: "請填其他原因（至少 4 字）", over_previous_other_short: "請選原因；其他原因至少填 4 個字。", over_previous_submit: "確認並送出",
      outsource_receipt_not_expected: "現況已更新，不需要代收貨；系統會重新送出報工。",
      simple_report_baseline_line: "這次加 {{added}} 件（這台這張單已報 {{from}} → {{to}} 件）", own_baseline_unavailable: "讀不到 {{machine}} 這台這張單的已報數，先不能報工；請稍後重新整理，一直不行請找生管", own_baseline_other_machine: "{{machine}} 這台還沒有這張單的資料（{{other}} 已報 {{done}} 件）。請等 1～2 分鐘重新整理，一直不行請找生管，先不要報工", simple_report_summary: "這次報：{{process}}（第 {{step}} 道）・已報 {{reported}}", simple_report_summary_nostep: "這次報：{{process}}・已報 {{reported}}", simple_report_summary_fail: "這次報：{{process}}（第 {{step}} 道）・已報 {{reported}}（含不良 {{fail}}）", simple_report_summary_nostep_fail: "這次報：{{process}}・已報 {{reported}}（含不良 {{fail}}）", simple_report_flow_open: "▸流程", simple_report_flow_close: "▾流程", simple_report_total_label: "機台目前總數（這張單）", simple_report_total_label_defect: "機台目前總數（這張單，含不良）", simple_report_defect_qty: "這次不良幾件", simple_report_reason: "原因", simple_report_old_order_note: "請寫一句為什麼報這張單", simple_report_hint: "這次良品 {{good}} 件、不良 {{bad}} 件", simple_report_hint_waiting: "填機台數字後，這裡會顯示這次良品幾件", simple_report_hint_invalid: "機台數字不對，請確認是這張單的數字", simple_report_operator: "報工人：", simple_report_operator_starter: "（開工的人）", simple_report_operator_none: "未選報工人", simple_report_change_operator: "換人", simple_report_change_operator_done: "收起", simple_report_waiting: "工廠計算中… {{seconds}} 秒", simple_report_sending: "送出中，請稍候…", simple_report_sending_button: "送出中…", simple_report_resubmit: "重新送出", simple_report_fix_qty: "改數量", simple_report_ack_submit: "確認沒錯，送出", simple_report_cancelled: "已取消，沒有收貨也沒有報工。", simple_report_timeout: "工廠沒有回應，請再按一次送出。", simple_report_unconfirmed: "上一筆還沒確認有沒有報進去，請先不要重送，請通知主管。", simple_report_done: "上一筆已報工完成。", simple_report_tech: "技術細節", simple_block_qty_exceeds: "這次數量比可以報的還多，請確認機台數字是這張單的。", simple_block_qty_max: "這一道最多只能報 {{n}} 件（目前填 {{entered}} 件）。請改成 {{n}} 件以內再送出；機台上真的做比較多，請告訴生管。", simple_block_stock_short: "素材庫存不夠，沒有報進去，請通知生管。", simple_block_not_started: "這台還沒開工，請先按開工再報工。", simple_block_closed: "這一道已經結束，不能再報，請通知生管。", simple_block_data: "這張工單的資料有問題，系統擋下來了，再按也報不進去。請通知生管處理。", simple_block_changed: "工單剛有變動，請再按一次送出。", simple_block_reason_required: "有不良品時，請選不良原因。", simple_block_note_required: "請寫一句原因再送出。", simple_block_qty_invalid: "數量不對，請確認機台數字。", simple_block_disabled: "這台目前不能用平板報工，請通知主管。", simple_block_receipt: "上一道委外還沒收貨，沒有報進去，請通知生管。", simple_block_unavailable: "平板報工暫時不能用，請通知主管。", simple_block_generic: "這次沒有報進去，請通知主管。", simple_soft_old_order: "同一個料號已經有比較新的工單。確定要報這張，請寫一句原因再按送出。", simple_soft_high_fail: "這次不良比較多，數字沒錯就再按一次送出。", simple_soft_exceeds_order: "這次會超過工單數量，數字沒錯就再按一次送出。", simple_soft_duplicate: "這個數字跟剛剛報的一樣，確定是新做的就再按一次送出。", simple_soft_auto_pull: "這次會自動先領素材，數字沒錯就再按一次送出。", simple_soft_receipt: "上一道委外還沒確認收貨，數字沒錯就再按一次送出。", simple_soft_generic: "請確認數字沒錯，再按一次送出。",
      batch_total_label: "機台目前總數", batch_added_qty: "本次增加 +{{quantity}} 件", batch_added_split: "這次良品 {{good}} 件、不良 {{fail}} 件", batch_added_waiting: "輸入後顯示本次增加", batch_total_below_reported: "總數不能少於已報 {{reported}} 件", batch_defect_toggle: "有不良品", batch_technical_details: "技術資訊", batch_submit_all: "一次全部送出", batch_submit_all_count: "一次全部送出（{{count}} 台）", batch_report_hint: "只要填<strong>機台目前顯示數</strong>，系統自動算這次增加；有不良再勾「有不良品」。完工請在機台卡上按。",
      start_backfill_confirm: "機台顯示 {{machine}} 件、系統只記 {{reported}} 件。按確認開工會同時補報 {{gap}} 件（算前一班未報）",
      start_backfill_button: "確認開工並補報 {{gap}} 件",
      start_backfill_edit: "回去改數字",
      start_backfill_unavailable: "暫時無法核對本道累計已報數量；本次只開工、不自動補報，請改按「報工」。",
      start_qty_prefilled: "已帶出系統已報 {{reported}} 件（含不良）。跟機台一樣就直接確認，不一樣再改",
      start_qty_less_warning: "機台數字比系統少，請確認機台上是這張單的數字",
      start_backfill_rejected: "開工未套用，差額沒有補報；請改按報工。",
      start_backfill_blocked: "開工補報被系統擋下，已取消自動補報；請直接按「報工」，照畫面指示處理（例如確認收貨）。",
      start_backfill_failed: "開工已套用，但補報尚未完成；請改按報工並告知主管。",
      start_backfill_success: "{{machine}} 已補報 {{quantity}} 件",
      start_reject_station_not_set: "這台還沒掛上工單，請找生管在 Factory 設定後再按開工。",
      start_reject_generic: "{{title}}：{{reason}}",
      start_reject_detail: "工廠說明：{{detail}}",
      hmc_pallet_report_title_draft: "正式多盤報工",
      hmc_pallet_report_hint_draft: "每盤／每工件各自填本日累計，系統只送出增加量。",
      hmc_pallet_report_submit_draft: "送出逐盤正式報工",
      hmc_pallet_report_noon_draft: "中午報工（不下盤）",
      hmc_pallet_report_finish_all_draft: "全部完成換線",
      hmc_pallet_report_finish_partial_draft: "部分完成換線",
      takeover_stop_title: "確認停工", takeover_stop_qty_question_total: "這一道目前良品總數（含已報 {{done}} 件）", takeover_good_qty_total: "良品（這一道目前總數）", takeover_machine_total: "機台目前總數（這張單，含不良）", takeover_this_fail_qty: "這次不良幾件", takeover_stop_qty_question_machine: "填機台上這張單目前的總數（系統已報 {{done}} 件，含不良）", takeover_fail_qty_total: "不良（這一道目前總數）", takeover_fail_qty_unreported: "不良（還沒報的件數）", takeover_stop_add_qty: "這次會新增：良品 {{good}} 件、不良 {{fail}} 件", takeover_stop_add_qty_waiting: "填完數量後會顯示這次新增件數", takeover_stop_total_less_than_done: "總數不能少於已報 {{done}} 件", takeover_stop_fail_total_less_than_done: "不良總數不能少於已報 {{done}} 件", takeover_stop_progress_unavailable: "讀不到這一道的最新進度，請重新整理後再試", takeover_stop_report_pending: "剛報的還在處理，請稍後再停工", takeover_stop_dup_question: "這個數量跟剛才報的很像，確定是另外做的嗎？", takeover_stop_dup_confirm: "確定送出", takeover_stop_dup_edit: "改數量", takeover_stop_ack_question: "{{reason}} 數量沒錯才確認停工。", takeover_stop_ack_confirm: "數量沒錯，確認停工", takeover_stop_ack_edit: "回去改數量", takeover_stop_dup_ack_unsupported: "伺服器還不能接受「確定送出」，請按「改數量」重新填（沒有就填 0）或找生管", takeover_stop_ack_unsupported: "雲端尚未更新，這次無法確認停工。請按「回去改數量」，或找生管協助；不要重複按確認。",
      takeover_stop_total_below_baseline: "機台數字比系統少，請確認是這張單的數字", takeover_stop_fail_done_unknown: "暫時無法核對已報不良數，請稍後再按", takeover_stop_fail_exceeds_added: "不良數比這次多出來的件數還多，請確認",
      takeover_good_qty: "良品", takeover_fail_qty: "不良", takeover_reason: "停工原因", takeover_allow_question: "允許其他機台接手？", takeover_missing_required: "請完成紅框標示的必填問題", start_qty_gap_warning: "機台顯示 {{machine}} 件、系統只記 {{reported}} 件，有 {{gap}} 件還沒報；停工或完工時填總數會自動補上", overtime_continue_question: "{{shiftEnd}} 之後有沒有繼續加工？", overtime_start_question: "請確認加班起點（HH:MM）", overtime_time_invalid: "加班起點格式不正確，請用 HH:MM",
      takeover_must_tap: "請親自按是或否", takeover_note: "說明", takeover_confirm_stop: "確認停工", takeover_stop_sent: "停工已送出", takeover_stop_waiting: "已送出，等待工廠確認",
      takeover_new_order: "開工新訂單", takeover_old_order: "接手舊的工單", takeover_new_order_help: "從現有待做池選擇新訂單。", takeover_continue_new: "繼續開工新訂單",
      takeover_step: "第 {{step}} 道", takeover_done_remaining: "已做 {{done}}／剩下 {{remaining}}", takeover_take: "接手", takeover_idle_action: "接手停工單", takeover_none: "目前沒有可接手的停工單",
      takeover_sending: "傳送中…", takeover_sent: "已送出，等待工廠確認", takeover_send_failed: "送出失敗，請稍後再試", takeover_stop_report_rejected_generic: "這次停工沒有成功，件數沒有送出，請重新整理後再試，仍不行請找生管",
      takeover_reject_stale: "這筆停工單已失效，請重新整理後選其他工單", takeover_reject_revoked: "原機台已完工，不能再接手", takeover_reject_takeover_not_allowed: "這張停工單不允許別台接手",
      yes: "是", no: "否", cancel: "取消", loading: "讀取中…",
      takeover_confirm_message: "從 {{source}} 接手 {{order}} 第 {{step}} 道；{{source}} 已做 {{done}}，{{target}} 接手剩下 {{remaining}}。確定接手？",
      takeover_taken_notice: "{{order}} 已由 {{machine}} 接手（{{who}}、{{time}}）",
      language_label: "語言",
      language_zh_hant: "繁中",
      language_vi: "Tiếng Việt",
      wrong_order_hint_title: "這張工單可能不是現在該做的",
      wrong_order_hint_progress: "整道已報 {{done}} / {{total}}，剩 {{remaining}} 件",
      wrong_order_hint_over: "整道已超過 {{count}} 件",
      wrong_order_hint_has_new: "有同料號、同一道且可在這台做的新單。",
      wrong_order_hint_no_new: "這張已經一段時間沒有報工，請確認是否選錯。",
      wrong_order_hint_switch: "改做新單",
      wrong_order_hint_reselect: "回去重選",
      wrong_order_confirming: "確認中",
      wrong_order_changed_not_sent: "這張單的狀況剛剛變了，沒有送出，請重新確認後再按。",
      wrong_order_hint_keep: "還是做這張",
      wrong_order_hint_note: "只切換選擇，不會自動開工、報工或更動舊單。",
      login_title: "MachTile 統一登入",
      login_checking: "正在檢查登入狀態…",
      login_redirect_hint: "已登入會直接進入，未登入會前往統一登入。",
      login_production_environment: "MachTile 正式環境",
      login_config_missing_title: "尚未設定連線參數",
      login_config_missing_body: "strict 模式需要 Supabase URL 與 anon key 才能登入。請確認 config.js。",
      login_incomplete_title: "登入尚未完成",
      login_incomplete_body: "請重新回到統一登入中心；這次不會使用或保存另一組密碼。",
      login_use_sso: "使用 MachTile 統一登入",
      login_use_password_fallback: "改用原帳密備援",
      login_required_title: "請先登入",
      login_required_body: "此環境所有讀寫都需要帳號（排程／主管／站別共用帳號）。",
      login_account_label: "帳號（工號或 Email）",
      login_password_label: "密碼",
      login_remember_device: "記住此裝置 7 天",
      login_remember_device_hint: "僅限個人電腦；現場共用電腦請勿勾選，關閉分頁後即需重新登入。",
      login_signing_in: "登入中…",
      login_submit: "登入",
      login_success: "登入成功",
      login_failed: "登入失敗，請再試一次。",
      login_http_failed: "{{status}} 登入失敗",
      login_invalid_credentials: "帳號或密碼錯誤",
      login_email_not_confirmed: "帳號尚未完成驗證，請聯絡管理員。",
      login_user_banned: "此帳號已停用，請聯絡管理員。",
      login_rate_limited: "嘗試太多次，請稍後再試。",
      login_network_error: "網路連線失敗，請檢查連線後再試。",
      login_unknown_error: "登入失敗（代碼 {{code}}）",
      login_session_expired: "登入已過期，請重新登入。",
      login_sso_access_denied: "登入授權已取消，尚未登入 MachTile。",
      login_sso_state_mismatch: "登入驗證碼不一致，已安全中止；請重新登入。",
      login_sso_expired: "登入流程已逾時，請重新登入。",
      login_sso_missing: "找不到登入驗證資料，請重新登入。",
      login_sso_malformed: "登入驗證資料格式不正確，已安全中止。",
      login_sso_exchange_failed: "統一登入暫時無法完成，請稍後重試。",
      login_sso_exchange_timeout: "統一登入等候逾時，請重新登入。",
      login_sso_incomplete: "統一登入未完成，請重新登入。",
      login_system_access_denied: "此帳號未開通本系統的使用權限，請聯絡管理員。",
      login_show_password: "顯示密碼",
      login_hide_password: "隱藏密碼",
      login_connection_not_configured: "尚未設定 Supabase 連線參數，無法登入。",
      login_credentials_required: "請輸入帳號與密碼。",
      login_sso_connecting: "正在連線統一登入…",
      login_sso_progress_hint: "驗證完成後會自動回到 {{product}}，請勿重複點擊或重新整理。",
      login_sso_handoff_complete: "登入完成，請回到 MachTile App",
      login_sso_handoff_close_hint: "可以關閉這個視窗（左上角 ✕），回到桌面上的 MachTile App 繼續使用。",
      login_sso_handoff_stay: "在這個視窗繼續使用",
      login_sso_handoff_delivered: "已交給 MachTile App，可以關閉這個視窗",
      login_sso_handoff_already_used: "這次登入已交給 MachTile App；如需在此使用請重新登入。",
      login_sso_waiting: "等待登入完成…",
      login_sso_waiting_hint: "在登入頁完成後，關閉登入視窗回到這裡就會自動登入。",
      login_sso_retry: "重新前往統一登入",
      login_sso_redirecting: "正在前往統一登入…",
      login_sso_verifying: "正在驗證登入身分…",
      session_account_menu: "帳號選單",
      session_install_app: "安裝 App",
      session_signed_in: "已登入",
      feedback_department_access_submit_failed: "課別權限確認失敗，本次未送出；已保留表單，請重試。",
      feedback_machine_list_load_failed_disabled: "機台清單讀取失敗，已停用機台操作；請重新整理。",
      feedback_process_route_stale: "製程路線尚未驗證，請重新整理。",
      feedback_process_route_load_failed: "製程路線讀取失敗；不顯示舊資料，請重新整理。",
      feedback_preplan_success: "已預排下一站（不寫舊 MES）",
      feedback_preplan_refresh_failed: "已預排，但畫面更新失敗；請重新整理確認，不要重送。",
      feedback_preplan_failed: "預排未完成：{{error}}。重新載入可確認目前指派。",
      feedback_retry: "請重試",
      feedback_schedule_updated: "排程已更新",
      feedback_schedule_update_failed_detail: "排程更新失敗：{{error}}",
      feedback_station_network_checking: "上次送出時網路斷了，正在確認有沒有送到",
      feedback_resend_same: "用同一筆重送",
      feedback_sending: "送出中…",
      feedback_resend: "重送",
      feedback_not_this_order: "不是這張單",
      feedback_previous_submit_uncertain: "上次送出時網路斷了，不知道有沒有送到。按「重送」會用同一筆指令，不會重複。",
      feedback_command_not_returned: "伺服器沒有回傳這筆指令，結果未確認",
      feedback_command_poll_timeout: "目前查不到這筆（已等 30 秒、查了 3 次）。可以按「重送」，會用同一筆指令，不會重複。",
      feedback_outbox_failed: "送失敗 {{count}} 筆，點擊重試",
      feedback_reported_quantity_changed: "已報數量已改變，請重新預覽後再送出",
      tablet_station_available: "可使用",
      tablet_station_disabled: "未啟用",
      tablet_station_processing: "加工中",
      tablet_station_pending: "待處理",
      tablet_station_demo_cnc: "目前測試用 CNC 工站",
      tablet_station_empty: "目前沒有可用的示範工站。",
      tablet_work_planned: "計畫數",
      tablet_work_completed: "已完成",
      tablet_work_remaining: "剩餘",
      tablet_work_defect: "不良",
      tablet_work_due: "交期 {{date}}",
      tablet_work_view_detail: "查看工單明細",
      session_switch_system: "切換系統",
      session_logout: "登出",
      session_logging_out: "登出中...",
      monitor_title: "機台即時狀態",
      field_report: "現場回報",
      batch_department_denied: "此帳號沒有這個課別的報工權限",
      report: "報工",
      start_work: "開工",
      overtime_start_work: "加班開工",
      pending_claim_start_label: "接單處理中，工廠確認後才能開工（約 1 分鐘）",
      pending_claim_reject_text: "工廠還在處理接單，請稍候再按開工",
      pending_claim_stale_hint: "接單仍未套用，請找生管確認；你可再次嘗試開工",
      pending_claim_slow_hint: "仍在等工廠確認，請按重新整理或找生管",
      process_route_unavailable: "製程路線讀取失敗，稍後自動重試",
      card_qty_syncing: "剛報工，同步中",
      card_qty_sync_slow: "同步較慢，請稍後重新整理",
      start_unconfirmed_retry: "上次開工尚未確認，請確認後再按",
      stop_work: "停工",
      stop_work_pause: "暫停", takeover_stop_title_pause: "確認暫停", takeover_confirm_stop_pause: "確認暫停",
      batch_command_title: "批次開工／停工",
      batch_start: "批次開工",
      batch_stop: "批次停工",
      batch_command_none: "請至少勾選一台可操作的機台",
      batch_command_no_orders: "此課別目前沒有可操作的工單",
      batch_command_sending: "逐台送出中…",
      dispatch_command_pending_confirm: "這台有一筆指令還在等確認，請先處理那筆。",
      station_cmd_start_title: "舊 MES 開工（會先出確認卡）", station_cmd_stop_title: "舊 MES 停工（會先出確認卡）", station_cmd_legacy_mes: "舊 MES",
      station_cmd_machine: "機台", station_cmd_order_no: "工單號", station_cmd_part: "料號／品名", station_cmd_step_process: "第幾道／工序", station_cmd_step: "第幾道",
      station_cmd_legacy_status: "舊 MES 目前的狀況（僅供參考）", station_cmd_other_orders_confirm: "；請確認你現在做的就是上面這張。",
      station_cmd_factory_detail: "工廠說明：", station_cmd_code: "代碼",
      batch_command_wait_confirm: "等待確認（可用同一筆重送）", batch_command_waiting: "指令等待中", batch_command_missing_manufacture: "缺少 ManufactureII Id",
      batch_command_service_unavailable: "開停工服務目前不可用", batch_command_not_operator: "此帳號不可操作", batch_command_machine_disabled: "此機台未開放", batch_command_order_incomplete: "工單資料不完整",
      batch_command_cannot_resend: "這筆指令不能重送", batch_command_resending_same: "使用同一筆指令重送中…", batch_command_confirm: "{{action}}：{{machines}}", batch_command_resend_same: "用同一筆重送", batch_command_operable: "可操作",
      batch_select_operator: "— 選報工人 —", batch_no_dispatch: "目前沒有派工", batch_reported: "已報", batch_legacy_progress: "舊 MES {{good}}／{{fail}}", batch_legacy_no_settlement: "舊 MES 尚無結算",
      batch_reported_good: "已報 良", batch_defect: "不良", batch_ordered: "訂", batch_status_running: "運轉中", batch_status_stopped: "停工", batch_status_not_started: "未開工", batch_daily_start: "今日開工", batch_operator: "報工人", batch_current_defect: "這次不良",
      report_form_start_hint: "第一次開始加工，完成首件檢查並建立預估工期基準", report_form_work_total: "工件總數", report_form_cycle_excludes_load: "不含上下料", report_form_program_upload: "CNC 程式上傳",
      report_form_estimate_hint: "輸入工件總數與 cycle time 後，系統會估算每日產能與完工天數。", report_form_first_article: "首件檢查表", report_form_first_article_size: "主要尺寸符合圖面", report_form_first_article_surface: "外觀 / 毛邊確認", report_form_first_article_tool: "刀具與程式版本確認",
      report_form_report_hint: "照機台計數器填累計數量，先預覽再確認", report_form_counter_progress_hint: "系統會用累計數量判斷進度。", report_form_finish_hint: "加工當日最後一筆回報", report_form_abnormal_hint: "有異常才建立，照片選填",
      report_form_total_label: "機台目前顯示總數（這張單）", report_form_qty_help: "報工請照機台計數器填累計數量", report_form_counter_initial: "累計 -｜上次 -｜這次 -", report_form_manual_baseline: "手填基準", report_form_defect_qty: "這次不良數",
      station_report_route_summary: "第 {{current}}／共 {{total}} 道・本道累計已報 {{reported}}／{{quantity}} 件", station_report_no_data: "無資料", station_report_order_qty_no_data: "工單量無資料", station_report_hold_soft_confirm: "長按 0.8 秒確認照送（{{guard}}）", station_report_send_new_id: "照送（使用新識別碼）", station_report_over_order_detail: "超過工單量：工單 {{order}}、已報 {{reported}}、這次 {{requested}}、多 {{over}} 件", station_report_exceeds_order_detail: "超過工單量：工單 {{order}}、其他機台已報 {{other}}、這台最多填到 {{max}}（你填 {{entered}}）。請確認機台總數是不是從這張單開始算。", station_report_exceeds_order_hint: "這台最多 {{max}}", station_report_over_previous_detail: "比上一道多 {{previousOver}} 件", station_report_confirm_over_order: "確認要報", station_report_back_edit_qty: "回去改數量", station_report_query_original: "查詢原報工狀態",
      card_order_no_activity: "沒有活動紀錄", card_order_last_activity: "最後活動 {{time}}", card_order_currently_shown: "目前顯示", card_order_switch_display: "切換顯示", card_order_manual_switch: "手動切換中", card_order_queue_display_note: "依排程第①張顯示；B 機切換後會記住", card_order_activity_display_note: "依最近活動自動挑選；B 機切換後會記住", card_order_reassigned_display_note: "同工單已改設到這一道", card_order_restore_auto: "恢復自動",
      dispatch_return_reason_prompt: "請輸入退回池子的原因（1–500 字）", dispatch_return_reason_invalid: "請填寫 1–500 字退回原因。", dispatch_return_success: "已退回池子，可由其他合格空閒機台重新接單。", card_selection_machine_load_failed: "機台資料讀取失敗，請重新整理後再選工單", card_selection_saved_current_order: "已儲存 {{machine}} 目前工單：{{order}} N{{step}}",
      finish_close_pending_title: "關站中…", finish_close_pending_message: "完工報工已成功，正在請 Factory 關閉舊 MES 工站。", finish_close_failed_title: "關站未完成", finish_close_failed_message: "完工報工已成功；{{error}}",
      machine_card_maintenance: "維修中", machine_card_idle: "空閒", machine_card_idle_advice: "目前空閒，可安排新工單。", machine_card_check_status_advice: "請先確認機台狀態，再調整派工順序。", machine_filter_empty: "沒有符合條件的機台", machine_filter_adjust: "請調整課別或狀態篩選。",
      machine_card_program_aria: "CNC 程式：{{program}}", machine_card_program: "CNC 程式", machine_card_program_details: "點擊看細節", machine_card_program_uploader: "上傳人", machine_card_program_uploaded_at: "上傳時間", machine_card_program_version: "版本", machine_card_program_filename: "檔名", machine_card_program_compare: "版本比較", machine_card_program_diff: "較 {{version}} 有差異", machine_card_program_same: "與上版相同",
      station_report_interface_unavailable: "智慧報工介面尚未載入。", station_report_result_unconfirmed: "套用結果仍未確認；請勿重送，先查詢原識別碼。", station_report_data_incomplete: "報工資料不完整。", station_report_identity_incomplete: "工序識別資料不完整；已阻擋正式送出。", station_report_pending_submit: "這台還有報工在送出中，請等它送完再報", station_report_factory_write_unconfirmed: "工廠寫入結果未確認：{{error}}。請勿重複報工並通知主管。", station_report_querying_original: "正在查詢原報工識別碼…",
      report_guard_reported_unavailable_full: "讀不到已報數，請重新整理；本次未送出任何報工。", report_guard_loading: "正在載入智慧報工設定…", report_guard_load_failed: "無法載入智慧報工設定；已擋下送出，請重新載入設定後再試。", report_guard_order_incomplete: "工單資料不完整；已阻擋智慧報工。",
      batch_added_waiting: "輸入後顯示本次增加", batch_added_qty: "本次增加 +{{quantity}} 件", batch_start_source_last_report: "上次報工", batch_start_source_device_ledger: "本機上次報工", batch_start_source_process: "開工", batch_daily_submit_count: "送出今日開工（{{count}} 台）", batch_order_aria: "{{code}} 工單",
      batch_pending_title_stale: "超過 2 小時還沒寫回舊 MES，請通知管理者確認", batch_pending_title_waiting: "App 已送出、回寫橋還沒寫回舊 MES", batch_pending_qty: "含待回寫 {{output}}／{{fail}}", batch_pending_stale_suffix: "（逾 2 小時，請通知管理者）", batch_work_time_from: "工時從 {{time}} 起算（{{source}}）",
      batch_guard_not_enabled: "此機台還沒有開放智慧報工。", batch_needs_confirmation: "需要確認", batch_daily_intro: "勾選要記下<strong>今日開工</strong>的機台，一次送出＝每台各記一筆開工。", batch_report_type_daily: "今日開工", batch_switch_group_aria: "切換報工組", batch_operator_apply_all: "報工人全部套用",
      batch_demo_no_write: "示範模式：不會寫入任何資料。", batch_settings_unavailable: "智慧報工設定尚未同步；本功能目前關閉。", batch_no_legacy_operators: "還沒有任何人員對照到舊 MES 工號，請管理者先補上工號對照。", batch_sent: "✓ 已送出", batch_confirmation_required: "需要確認：{{message}}", batch_preview_requires_confirmation: "預覽要求確認", batch_preview_failed: "智慧報工預覽失敗，請在下方確認。 ",
      batch_enabled_unknown: "無法確認哪些機台已啟用智慧報工；本次未送出任何報工。請重新整理設定後再試。", batch_settings_unconfirmed: "報工設定尚未確認，本次沒有送出。", batch_invalid_count: "有 {{count}} 台要先修正（紅字），全部都還沒送出。", batch_no_start_selected: "沒有勾選要開工的機台。", batch_no_report_rows: "沒有要送的機台（累計數與不良皆空白）。",
      pool_replace_stopped_button: "改掛此單（不關站）", pool_replace_current: "目前掛：{{order}}{{step}}", pool_replace_next: "將改掛：{{order}}{{step}}", pool_replace_unchanged: "原工單不會關站、不會入庫、數量不變。", pool_secure_command_unavailable: "這台平板無法建立安全指令。", pool_replace_sent_auto_start: "改掛指令已送出，工廠確認後會自動開工。", common_not_provided: "未提供", pool_replace_step_suffix: " 第 {{step}} 道", common_just_now: "剛剛",
      station_cmd_old_tablet: "這台平板太舊，不能用 App 開工／停工，請改用電子紙", station_cmd_daily_start_intro: "今天這台還沒記今日開工：照機台計數器填，按確認會一起記下來（只記錄，不改舊 MES）。", station_cmd_daily_resend: "重送今日開工（數量 {{quantity}}）", station_cmd_saving: "儲存中…", station_cmd_recorded: "已記錄", station_cmd_daily_qty_status: "今日開工數量 {{quantity}}：{{status}}",
      report_unassigned_entry: "未排機不產生報工入口，請先指派實際機台", report_process_moved: "這道工序已不在此機台，請重新整理後再報工", sticky_report_pick_machine: "請先點機台卡片上的「報工」，才知道要報哪一台、哪一張單。", sticky_report_not_card_order: "{{machine}} 卡片上現在是 {{order}}，不是這一張。要報這張，請先在機台卡片上選它，再按報工。", report_order_left_machine: "這張單已經不在這台，請重新選工單。這次沒有送出；請關掉這個畫面、按「重新整理」，再從卡片選單。", report_step_read_failed: "工序資料讀取失敗，請重新整理。讀到之前先不能送出。", report_step_reading: "工序資料還在讀取，請稍等再送出。", report_bound_step_gone: "這個報工畫面原本那一道已不在這台，先不能送出。請關掉這個畫面，重新點卡片上的報工。", batch_step_changed_refill: "{{code}} 的卡片已換到{{step}}，剛才填的數字是舊那一道的，已清掉，請重新填。", report_order_unassigned: "這張工單尚未指派機台，不能開啟報工入口", report_part_unassigned: "尚未指派工單", report_pending_assignment: "待指派",
      machine_detail_unassigned: "目前沒有指派工單",
      report_recovery_not_sent: "上一筆沒有送到工廠，按『重送同一筆』", report_recovery_checking: "正在查證上一筆報工…", report_recovery_order_changed: "工單已切換；請勿重送上一筆報工。", report_ack_other_order: "剛才那筆是工單 {{order}} 的，還沒有送出。要報那張，請回到那張單重新填。", report_ack_step_unread: "工序資料還沒讀到，這筆還沒有送出。請重新整理後再報。", report_recovery_offline: "網路不通，恢復後按重送同一筆", report_recovery_online: "網路已恢復，請按重送同一筆",
      report_followup_record_unconfirmed: "舊 MES 已套用，但 App 報工紀錄未確認：{{message}}。請勿重送數量。", report_followup_failed: "舊 MES 結果已回來，但 App 後續紀錄失敗：{{message}}。請勿重送數量。", report_original_processing: "原報工仍在處理；請勿建立第二筆。", report_original_unconfirmed: "仍無法確認原報工狀態，請勿重送。{{message}}",
      pause_order_unassigned: "此機台尚未指派工單，無法暫停加工。", pause_reason_prompt: "請輸入暫停原因，例如：換刀、待料、量測、機台異音", pause_marked: "已標記暫停加工", pause_queued: "已排入待送：暫停加工，連線後自動送出", pause_written: "已寫入 Supabase：暫停加工", pause_failed: "暫停失敗：{{message}}",
      report_submit_order_unassigned: "此機台尚未指派工單，請先由主管排入工單。", report_submit_total_required: "請輸入機台顯示總數。", report_guard_not_loaded: "智慧報工設定尚未載入；本次未送出任何報工。", report_demo_sent: "已送出示範{{label}}{{quantity}}", report_queued: "已排入待送{{label}}{{quantity}}，連線後自動送出", report_written: "已寫入 Supabase {{label}}{{quantity}}{{file}}", report_failed: "回報失敗：{{message}}", report_qr_unassigned: "未排機沒有報工 QR，請先在工單指派實際機台", report_result_quantity: "：良品 {{good}} 件，不良 {{bad}} 件", report_result_attachment: "，附件 {{count}} 個", report_result_attachment_pending: "，附件待補",
      lathe_single_operator_draft: "車床報工一次只能選一位報工人員，請取消其他人員後再送出。",
      select_work_order: "選擇工單",
      details: "完整單",
      hmc_pallet_title: "1號盤～6號盤",
      hmc_pallet_number: "{{number}}號盤",
      hmc_pallet_inferred: "推算",
      hmc_pallet_inferred_note: "依固定工件料號推算",
      hmc_pallet_not_configured: "尚未登錄",
      hmc_pallet_unmatched: "未對應盤號",
      hmc_pallet_loading: "正在讀取固定工件設定…",
      hmc_pallet_read_error: "固定工件設定暫時讀不到",
      hmc_pallet_strip_title: "交換盤",
      hmc_pallet_strip_hint: "點盤號查看內容，再點一次收合",
      hmc_pallet_strip_has_order: "有工單",
      hmc_pallet_strip_empty: "空盤",
      hmc_pallet_strip_empty_detail: "這個交換盤目前沒有工單。",
      hmc_pallet_strip_inferred: "盤號由固定工件資料推算",
      hmc_pallet_strip_stale: "資料可能已過期",
      hmc_pallet_strip_part_name: "品名",
      hmc_pallet_strip_work_order: "工單號",
      hmc_pallet_strip_process: "製程",
      hmc_pallet_strip_last_activity: "最後活動",
      hmc_pallet_strip_current: "目前顯示",
      hmc_pallet_strip_switch: "切換顯示",
      hmc_pallet_strip_manual: "手動切換中",
      hmc_pallet_strip_restore_auto: "恢復自動",
      hmc_pallet_strip_no_order: "沒有工單",
      hmc_pallet_strip_order_count: "{{count}} 張",
      hmc_pallet_strip_shared: "與盤 {{number}} 一起",
      hmc_pallet_strip_other: "其他 {{count}}",
      hmc_doing_legend: "在做／可做未做／無單在做",
      hmc_doing_chip_on: "在做",
      hmc_doing_chip_no_order: "無單在做",
      hmc_doing_pill_on: "在做",
      hmc_doing_pill_no_order: "無單在做",
      hmc_doing_pill_idle: "沒在做",
      hmc_doing_idle_mold: "模具在做 {{part}}",
      hmc_doing_reason_shared_mold_on_other: "共用模具在做別的料號",
      hmc_doing_reason_waiting_material: "等料",
      hmc_doing_reason_waiting_program: "等程式",
      hmc_doing_reason_waiting_inspection: "等檢驗",
      hmc_doing_reason_other: "其他",
      hmc_doing_btn_start: "在做",
      hmc_doing_btn_mark_start: "標示在做",
      hmc_doing_other_expand: "其他可做的工件 {{count}} 項",
      hmc_doing_other_collapse: "收起其他可做的工件 {{count}} 項",
      hmc_doing_btn_stop: "改成沒在做",
      hmc_doing_btn_idle: "沒在做",
      hmc_doing_reason_label: "沒在做的原因",
      hmc_doing_reason_text_ph: "原因說明（選「其他」必填）",
      hmc_doing_btn_confirm: "確定",
      hmc_doing_btn_cancel: "取消",
      hmc_doing_saved: "已更新",
      hmc_merge_pending: "待歸入 {{count}} 件", hmc_merge_button: "生管歸入", hmc_merge_title: "無單在做歸入工單", hmc_merge_choose_capture: "選一筆待歸入資料", hmc_merge_machine: "機台", hmc_merge_pallet: "盤號", hmc_merge_part: "料號", hmc_merge_total: "機台顯示總數 TOTAL", hmc_merge_captured: "抄錄時間", hmc_merge_choose_order: "選工單／工序", hmc_merge_choose_operators: "選作業員（至少 1 位）", hmc_merge_submit: "確認歸入", hmc_merge_no_orders: "沒有符合此機台、料號且未結案的工單／工序。", hmc_merge_no_operators: "讀不到可用的作業員名單。", hmc_merge_err_order_required: "請先選工單／工序。", hmc_merge_err_operator_required: "請至少選 1 位作業員。", hmc_merge_success: "已送工廠套用，套用完成後才算入報工。", hmc_merge_nothing: "目前沒有可歸入的數量。", hmc_merge_err_work_order_closed: "工單或工序已結案，請改選未結案工單。", hmc_merge_err_multiple_totals: "同一台同料號有多筆總數，請先處理。", hmc_merge_err_total_below: "機台總數低於工單已報數，沒有歸入；請核對數字。", hmc_merge_err_sync_pending: "上一筆歸入仍在等工廠套用，請稍後再查，不要重送。", hmc_merge_err_operator_too_many: "作業員最多 10 位。", hmc_merge_err_operator_not_found: "有作業員找不到帳號，請重新選擇。", hmc_merge_err_operator_inactive: "有作業員帳號已停用，請重新選擇。", hmc_merge_err_operator_legacy_missing: "有作業員尚未設定舊 MES 工號，請找管理員。", hmc_merge_err_operator_legacy_invalid: "有作業員的舊 MES 工號格式不正確，請找管理員。", hmc_merge_err_planner: "只有生管、主管或管理員可以歸入。", hmc_merge_err_work_order_not_found: "找不到工單，請重新選擇。", hmc_merge_err_process_not_found: "找不到工序，請重新選擇。", hmc_merge_err_part_mismatch: "工單料號與抄錄料號不同，不能歸入。", hmc_merge_err_machine_mismatch: "工序機台不同，不能歸入。", hmc_merge_err_department: "機台部門已停用，請找管理員。", hmc_merge_err_target: "工序缺少舊 MES 報工資料，請找生管處理。", hmc_merge_err_legacy_progress_missing: "這道工序在舊 MES 還沒有進度資料，暫時不能歸入，請找生管／管理員。", hmc_merge_err_capture_missing: "這筆待歸入資料已不存在，請重新整理。", hmc_merge_err_capture_superseded: "這筆總數已被新資料取代，請重新整理。", hmc_merge_err_conflict: "同一識別碼的內容不同，請重新整理後再試。", hmc_merge_err_in_flight: "這台已有指令在處理，請稍後再試。", hmc_merge_err_tenant: "工廠帳號目前停用，請找管理員。", hmc_merge_err_auth: "登入已失效，請重新登入。", hmc_merge_err_invalid: "送出資料格式不正確，請重新整理。", hmc_merge_err_load: "讀不到工單或作業員名單，請稍後再試。", hmc_merge_err_generic: "沒有送出成功；請檢查連線後再按一次（會沿用同一識別碼）。",
      hmc_doing_err_offline: "連不上，沒改成",
      hmc_doing_choose_part: "做哪個料號？",
      hmc_doing_switch_confirm: "{{other}} 會自動改成沒在做（原因：模具換去做 {{part}}），確定？",
      hmc_doing_switch_confirm_generic: "同模具正在做的另一個料號會自動改成沒在做，確定換？",
      hmc_doing_err_shared_mold: "共用模具正在做另一個料號，沒改成。請先讓另一盤改成沒在做。",
      hmc_doing_err_machine: "這台機器不是你的課別，沒改成",
      hmc_doing_err_bridge: "這個帳號不能改，沒改成",
      hmc_doing_err_disabled: "帳號已停用，沒改成",
      hmc_doing_err_role: "這個帳號沒有權限，沒改成",
      hmc_doing_err_auth: "請重新登入，沒改成",
      hmc_doing_err_conflict: "這次操作和先前的衝突，請重按一次",
      hmc_doing_err_reason_text: "選「其他」要寫原因說明",
      hmc_doing_err_reason: "請選沒在做的原因",
      hmc_doing_err_part: "這個工件缺料號，沒改成",
      hmc_doing_err_generic: "沒改成，請稍後再試",
      machine_details: "機台詳情",
      machine_status: "機台 · {{status}}",
      work_order_status: "工單 · {{status}}",
      current_work_order: "目前工單",
      no_work_order: "無工單指派中",
      can_assign_work_order: "可安排新工單",
      check_machine_status: "請確認機台狀態",
      progress: "完成進度",
      due_date: "交期",
      order_detail_route_title: "這張單的流程",
      order_detail_route_count: "共 {{count}} 道、點開看完整路線",
      order_detail_current_process: "目前製程",
      order_detail_priority: "優先級",
      order_detail_inspection: "品檢",
      order_detail_reports_title: "這張單的報工紀錄",
      order_detail_report_count: "{{count}} 筆（最多 20 筆）",
      order_detail_no_data: "無資料",
      order_detail_time: "時間",
      order_detail_machine: "機台",
      order_detail_person: "人",
      order_detail_quantity: "件數", order_detail_day_total: "當日累計",
      order_detail_source: "來源",
      order_detail_source_tablet: "平板",
      order_detail_qty_value: "良品 {{good}} · 不良 {{bad}}",
      order_detail_completed: "完成",
      order_detail_planned: "計畫",
      outsource_status_summary: "委外：{{vendor}} 送 {{sent}}／回 {{returned}}（未回 {{unconfirmed}}）",
      outsource_status_vendor_missing: "廠商無資料",
      outsource_status_closed_without_receipt: "已關閉未收貨 {{quantity}}",
      outsource_status_sent_date: "送出日 {{date}}",
      outsource_status_stock_deduction: "會自動扣倉庫料",
      order_detail_route_restricted: "此角色不顯示完整製程路線（由管理者／主管／排程在「製程路線顯示」設定）。",
      order_detail_role_setting: "依角色設定",
      order_detail_drawing_no: "圖號",
      order_detail_unassigned: "未排機",
      order_detail_not_reported: "尚未回報",
      order_detail_completion_rate: "完成率",
      order_detail_progress_value: "{{done}} / {{total}} 件",
      order_detail_progress_aria: "工單完成進度 {{percent}}%",
      order_detail_inspection_required: "需要品檢",
      order_detail_inspection_not_required: "未要求",
      order_detail_program_title: "程式與加工基準",
      order_detail_history_summary: "近 {{years}} 年 {{runs}} 次",
      order_detail_current_program: "目前 CNC 程式",
      order_detail_hash: "雜湊",
      order_detail_previous_version: "上次版本",
      order_detail_no_history_version: "無歷史版本",
      order_detail_changed_lines: "{{count}} 行差異",
      order_detail_pure_cycle: "純加工時間",
      order_detail_excludes_handling: "不含上下料",
      order_detail_baseline: "標準基準",
      order_detail_pending_baseline: "待建立",
      order_detail_daily_capacity: "每日可加工",
      order_detail_pieces: "{{count}} 件",
      order_detail_daily_capacity_note: "以 8 小時純加工估算",
      order_detail_estimated_duration: "預估工期",
      order_detail_days: "{{count}} 天",
      order_detail_duration_note: "未含上下料與等待",
      unassigned: "未派工",
      report_entry_advice: "報工入口與建議",
      assignment_help: "指派說明",
      open_report_page: "開啟報工頁",
      handling_advice: "處理建議",
      dispatch_pool_same_department: "待做池（同課）",
      dispatch_pool_count: "待做池：目前 {{count}} 張可接",
      dispatch_pool_title: "待做池",
      close: "關閉",
      // B01／B02 全部掛單畫面
      hmcall_pallet: "盤 {{n}}",
      hmcall_order_qty: "工單量 {{total}}",
      hmcall_order_qty_label: "工單量",
      hmcall_reported: "已報 {{done}} / 工單量 {{total}}",
      hmcall_over: "超量 +{{n}}",
      hmcall_day_rolled: "已經換到新的一天，請重新勾「今天白天做」。",
      hmcall_day_saved: "「今天白天做」已存好。",
      hmcall_day_conflict: "別台平板剛存過白天安排（{{list}}）。你的勾選還沒存；確定要用你的，請再按一次。",
      hmcall_none: "沒有",
      hmcall_day_save_failed: "「今天白天做」沒存進去，請再按一次。報工不受影響。",
      hmcall_sent_added: "✓ 已送出 +{{n}}",
      hmcall_resolved_added: "上次報工已經進去（＋{{n}} 件）",
      hmcall_applied_followup_skipped: "報工已進去，但這張還沒關站，請找主管或重新按完工",
      hmcall_uncertain: "還不知道有沒有送成功，請按「再查一次」，不要重報。",
      hmcall_left: "這張單已經不在這台機台，沒有送出。",
      hmcall_loading: "讀取中…",
      hmcall_no_baseline: "讀不到這張單的已報數，先不能送；其他張不受影響。",
      hmcall_total_first: "請先填機台總數",
      hmcall_integer: "請填 0 以上的整數",
      hmcall_below: "比已報的 {{n}} 還少，請再看一次機台數字",
      hmcall_zero: "沒有增加",
      hmcall_reason_first: "請選不良原因",
      hmcall_added: "這次 +{{n}}",
      hmcall_added_bad: "這次 +{{n}}（良品 {{good}}、不良 {{bad}}）",
      hmcall_sending_wait: "正在送出，請等一下再關。",
      hmcall_not_ready: "這台現在不能報工，請重新整理；還是不行請找主管。",
      hmcall_load_failed: "讀取失敗，請關掉再打開。",
      hmcall_day_unreadable: "讀不到白天安排",
      hmcall_reload: "重新讀取",
      hmcall_day_loading: "讀取白天安排…",
      hmcall_day_hint: "右邊勾選今天白天要做的；已帶入上次的勾選。",
      hmcall_day_hint_saved: "右邊勾選今天白天要做的；今天已存過，可以再改。",
      hmcall_day_saved_count: "今天白天做：{{n}} 張",
      hmcall_day_not_saved: "今天還沒存白天安排",
      hmcall_day_edit: "修改今天白天做的",
      hmcall_day_tag: "今天白天做",
      hmcall_check_again: "再查一次",
      hmcall_save_failed: "無法先把這筆報工安全存到平板，因此沒有送出。請檢查瀏覽器儲存空間後再試。",
      hmcall_saved_broken: "平板上次保存的報工資料已損壞；為避免重複報工，這台目前鎖住，請找主管處理。",
      hmcall_other_sender: "上次由另一位人員送出；可以查結果，但不可用目前身分重送。",
      hmcall_sender_missing: "拿不到目前登入者身分，因此沒有送出。請重新登入後再試。",
      hmcall_checking_previous: "正在確認上次的報工",
      hmcall_no_order_quantity: "還有 {{n}} 件沒歸入工單，請找生管",
      hmcall_no_order_unreadable: "讀不到未歸入數量",
      hmcall_bad: "不良數",
      hmcall_reason: "不良原因",
      hmcall_choose_reason: "請選原因",
      hmcall_total_night: "昨晚做到（機台總數）",
      hmcall_total_now: "機台目前顯示的總數",
      hmcall_bad_toggle: "＋有不良",
      hmcall_sending: "送出中…",
      hmcall_submit: "全部送出（{{n}} 張）",
      hmcall_submit_day: "存今天白天做的",
      hmcall_operator: "報工人員",
      hmcall_choose_operator: "請選報工人員",
      hmcall_unstarted: "還有 {{n}} 張已掛上但還沒開工，請按「開新單」",
      hmcall_stopped: "還有 {{n}} 張停工中，要報工請先按「開新單」繼續做",
      hmcall_report_title: "{{code}} 報工",
      hmcall_report_hint: "照機台上的總數填；沒填的不會送出。",
      hmcall_no_running: "現在沒有開工中的工單",
      hmcall_confirm_title: "{{code}} 確認報工",
      hmcall_confirm_sub: "共 {{n}} 張，報工人員：{{name}}",
      hmcall_confirm: "確認送出（{{n}} 張）",
      hmcall_confirm_bad: "良品 {{good}}、不良 {{bad}}",
      hmcall_confirm_total: "機台總數 {{n}}",
      hmcall_confirm_day: "今天白天做：{{list}}",
      hmcall_confirm_guard: "確認照這個數量送出（{{guard}}）",
      hmcall_reminder: "今天白天做，但沒有增加：{{list}}",
      hmcall_skipped: "這幾張有問題，這次不會送：{{list}}",
      hmcall_back: "回去修改",
      hmcall_no_reply: "工廠沒有回應，這張還沒送出，請再按一次。",
      hmcall_changed: "剛剛有人報過這張（已報 {{before}} → {{after}}），沒有送出；請看新的數字再送。",
      hmcall_changed_generic: "資料剛剛變了，這張沒有送出，請再按一次。",
      hmcall_uncertain_offline: "網路不通，還查不到結果；請等一下再按「再查一次」，不要重報。",
      hmcall_uncertain_left: "查不到這筆，而且這張單已經不在這台；請找主管核對，不要重報。",
      hmcall_check_number: "數字請再確認一次，這張還沒送出。",
      hmcall_nothing: "沒有可以送的數量",
      hmcall_progress: "送出中 {{i}} / {{n}}",
      hmcall_all_sent: "{{n}} 張都送出成功",
      hmcall_some_failed: "成功 {{ok}} 張，還有 {{bad}} 張沒完成，請看紅字",
      hmcall_cmd_pending: "上一個動作（{{order}}）還在等工廠回覆，請稍等",
      hmcall_cmd_unavailable: "現在不能操作，請重新整理後再試",
      hmcall_due: "交期 {{date}}",
      hmcall_claim_start: "接單並開工",
      hmcall_later: "同一張單後面還有：{{list}}",
      hmcall_search_none: "找不到符合的單",
      hmcall_pool_empty: "目前沒有可接的單",
      hmcall_tag_claiming: "接單確認中",
      hmcall_tag_stopped: "停工中",
      hmcall_tag_unstarted: "還沒開工",
      hmcall_resume: "繼續做",
      hmcall_start_only: "開工",
      hmcall_start: "開新單",
      hmcall_report: "報工",
      hmcall_stop: "停工",
      hmcall_finish: "完工",
      hmcall_attached: "已掛在這台的單",
      hmcall_attached_none: "沒有等開工的單",
      hmcall_pool: "待做池可接的單",
      hmcall_start_title: "{{code}} 開新單",
      hmcall_stop_title: "{{code}} 停工：選一張",
      hmcall_finish_title: "{{code}} 完工：選一張",
      hmcall_start_hint: "只會開你點的那一張，其他張照常做。",
      hmcall_start_action: "開工",
      hmcall_start_batch_title: "{{code}} 開工",
      hmcall_start_batch_hint: "勾選要開工的單，按下面一次送出",
      hmcall_continue_orders: "繼續做的單",
      hmcall_continue_none: "沒有可繼續做的單",
      hmcall_add_orders: "加新單",
      hmcall_takeover_orders: "別台停工、可以接手的單",
      hmcall_takeover_from: "{{machine}} 停工",
      hmcall_takeover_error: "讀不到可接手的單，請關掉再開一次",
      hmcall_takeover_lost: "這張剛被別台接走、或已經不是停工中，沒有送出；清單已重新讀取。",
      hmcall_takeover_busy: "這張已經有人在接手，或這台還有一筆在等工廠，沒有送出；清單已重新讀取。",
      hmcall_takeover_not_eligible: "這台不在這張單的可做機台名單，不能接手；要改請找生管。",
      hmcall_takeover_not_allowed: "這張停工時選了「不允許別台接手」，不能接手。",
      hmcall_takeover_not_applied: "原機台的停工還在等工廠確認，請稍後再按一次接手。",
      hmcall_takeover_disabled: "接手功能目前沒有開放，請找生管。",
      hmcall_takeover_no_right: "你的帳號不能操作這台機台，請找生管。",
      hmcall_takeover_done: "已接手 {{order}}",
      hmcall_takeover_done_hint: "還沒開工；要做請按「開工」，在「加新單」勾這張。",
      hmcall_takeover_failed: "沒有接手 {{order}}",
      hmcall_stop_reported_changed: "這張單的已報數剛剛變了（{{from}} → {{to}} 件），還沒有送出；請核對機台總數和這次不良，再按一次確認。",
      hmcall_doing: "做中",
      hmcall_not_started_today: "今天還沒開工",
      hmcall_started_today: "今天已開工",
      hmcall_machine_total: "機台目前總數",
      hmcall_machine_total_required: "請填這張的機台目前總數",
      hmcall_start_n: "開工 {{n}} 張",
      hmcall_start_n_backfill: "開工 {{n}} 張並補報 {{gap}} 件",
      hmcall_start_success: "開工成功",
      hmcall_start_failed: "開工失敗",
      hmcall_start_failed_reason: "開工失敗：{{reason}}",
      hmcall_starting_n: "開工中 {{i}}/{{n}}",
      hmcall_batch_queued: "排隊中",
      hmcall_batch_claiming: "接單中…",
      hmcall_batch_claim_waiting: "已接單，等工廠確認接單…",
      hmcall_batch_claim_unconfirmed: "待確認：還不知道有沒有接到單，這張沒有開工。請重新整理後再看。",
      hmcall_batch_claim_rejected: "工廠退回這次接單，這張沒有開工。",
      hmcall_batch_wait_previous: "等上一筆指令有結果…",
      hmcall_batch_wait_factory: "已送出，等工廠確認…",
      hmcall_batch_start_unconfirmed: "待確認：還不知道有沒有開工，請不要重按，稍後重新整理看這張。",
      hmcall_batch_already_running: "開工成功（這張本來就在做）",
      hmcall_batch_done: "完成：成功 {{ok}} 張、失敗 {{bad}} 張、待確認 {{wait}} 張",
      hmcall_batch_done_cancel: "、未送 {{n}} 張",
      hmcall_batch_cancelled: "未送（已取消）",
      hmcall_batch_cancelled_noreply: "未送：工廠沒回應，稍後再按",
      hmcall_batch_claimed_cancel: "已接單，開工未送（已取消）",
      hmcall_batch_handoff: "已送出，等工廠確認（結果會顯示在卡片上，請不要重按）",
      hmcall_batch_card: "開工：{{list}}",
      hmcall_batch_card_ok: "{{n}} 張成功",
      hmcall_batch_card_wait: "{{n}} 張等工廠確認",
      hmcall_batch_card_bad: "{{n}} 張失敗",
      hmcall_batch_card_cancel: "{{n}} 張未送（已取消）",
      hmcall_batch_card_cancel_noreply: "{{n}} 張未送（工廠沒回應，稍後再按）",
      hmcall_no_started_today: "今天還沒開工，請先按開工",
      hmcall_stop_hint: "停工＝暫停，單還掛在機台上；只停你點的那一張。",
      hmcall_finish_hint: "只會完工你點的那一張，會先請你填最後總數。",
      hmcall_pool_gone: "這張剛剛被接走了，請選別張",
      hmcall_claiming: "接單中…",
      hmcall_claim_uncertain: "還不知道有沒有接到單，請再按一次確認（不會重複接單）。",
      hmcall_claim_waiting: "已接單，等工廠確認後開工…",
      hmcall_claimed_not_started: "已接單、還沒開工",
      hmcall_today: "今天",
      hmcall_yesterday: "昨天",
      hmcall_last_report: "最後報工 {{time}}",
      hmcall_last_report_added: "（+{{n}}）",
      hmcall_shown: "上面顯示中",
      hmcall_show_this: "看這張",
      hmcall_chip_has: "有工單",
      hmcall_chip_empty: "空盤",
      hmcall_other_pallet: "其他",
      hmcall_orders_n: "{{n}} 張",
      hmcall_pallet_no_order: "這一盤現在沒有工單",
      hmcall_idle_parts: "沒有工單的工件 {{n}} 項",
      hmcall_why_not_started: "目前掛著的單都還沒開工，請先按「開新單」。",
      hmcall_why_no_order: "這台現在沒有工單，請先按「開新單」。",
      hmcall_state_running: "生產中",
      hmcall_state_stopped: "停工中",
      hmcall_state_unstarted: "還沒開工",
      hmcall_state_unknown: "開工狀態以舊 MES 為準",
      hmcall_sum_running: "生產中 {{n}} 張",
      hmcall_sum_stopped: "停工 {{n}} 張",
      hmcall_sum_unstarted: "還沒開工 {{n}} 張",
      hmcall_sum_unknown: "{{n}} 張以舊 MES 為準",
      hmcall_machine_unknown: "以舊 MES 為準",
      hmcall_state_changed: "這張單的狀態剛剛變了，沒有送出；請關掉，看新的狀態再按一次。",
      hmcall_already_running_title: "這張已經在做",
      hmcall_already_running: "舊 MES 已經開工，不用再開一次；現在可以直接按「報工」。",
      hmcall_unknown_wait: "還有 {{n}} 張的開工狀態以舊 MES 為準；要在這裡報工，請先按「開新單」把那張開工。",
      hmcall_why_legacy: "開工狀態以舊 MES 為準；要在這裡報工，請先按「開新單」把那張開工，已經在做也沒關係。",
      hmcall_multi_title: "同時做 {{n}} 張",
      hmcall_route_prev: "上一道",
      hmcall_route_now: "這一道",
      hmcall_route_next: "下一道",
      hmcall_route_none: "沒有了",
      hmcall_route_open: "共 {{n}} 道，點這張看完整路線",
      hmcall_route_aria: "看完整路線",
      hmcall_more: "這張的加工時間、程式",
      hmcall_fix_this: "這張接錯或要換道次",
      claim: "接單",
      claiming: "接單中…",
      claim_processing: "接單處理中",
      claim_success: "接單成功，工單已進入這台機台。",
      pool_step_badge: "第 {{step}} 道",
      dispatch_reported_qty: "已報 {{done}} / {{total}}",
      dispatch_set_current_order: "設為目前工單",
      dispatch_machine_processes: "這台身上的工序",
      dispatch_machine_processes_empty: "這台沒有未完成的工序。",
      dispatch_unassigned_same_department: "未排機（同課）",
      dispatch_unassigned_rule: "依機台課別與工序名稱判斷；委外、已完成及課別不明的工序不列入。",
      dispatch_unassigned_empty: "沒有同課可派的未排機工序。",
      schedule_position: "第 {{position}} 順位",
      schedule_current_processing: "▶ 目前加工",
      schedule_qty_due: "{{done}}/{{total}} 件 · 交期 {{date}}",
      schedule_move_forward: "往前排",
      schedule_move_backward: "往後排",
      schedule_set_hold: "設定停等",
      schedule_choose_assignment_for: "選擇 {{order}} 的指派機台",
      schedule_choose_machine: "選擇機台",
      schedule_assign_machine: "指派機台",
      schedule_machine_empty: "沒有工單；從下方「未排機」拖卡片過來＝派給這台機",
      schedule_edit_hint: "第 ① 張會同步為監控頁的目前工單。桌機可拖拉；手機請在未排機工單使用「指派機台」。維修與停用機台不可接受派工。",
      schedule_readonly_hint: "唯讀檢視：點機台卡看派工順序；調整需要排程以上權限。",
      schedule_unassigned: "未排機",
      schedule_unassigned_orders: "還沒派機台的工單",
      schedule_drag_assign_suffix: "；拖到上面的機台卡＝派機",
      schedule_assign_first: "先指派機台",
      schedule_unassigned_empty: "沒有未排機的工單",
      pool_later_summary: "同單後面還有 {{count}} 道（{{steps}}）",
      pool_previous_machine: "上一道 N{{step}} 由 {{machine}} 在做，已報 {{count}} 件",
      pool_claim_confirm_title: "你要接的是 第 {{step}} 道 {{process}}",
      pool_claim_confirm: "確認接單",
      pool_claim_previous_zero: "上一道 N{{previous}} 還沒有報工，你要接的是 N{{step}}，確定嗎？",
      pool_claim_previous_reported: "上一道已報 {{count}} 件，這一道最多可做 {{count}} 件",
      part_number_value: "料號 {{part}}",
      release_claim: "釋放接單",
      release_claiming: "釋放中…",
      release_claim_success: "已釋放接單，這張單可重新接單。",
      pool_return: "退回池子",
      pool_load_error: "待做池讀取失敗，請重新整理。",
      pool_refreshing: "更新中…",
      pool_refresh_failed_stale: "清單可能不是最新（更新失敗，可再按一次）",
      pool_empty: "目前沒有同課待接的工序。",
      pool_syncing_after_finish: "剛完工，工單同步中，約 {{seconds}} 秒後自動重新整理。",
      pool_sync_slow_after_finish: "剛完工，工單同步時間較久，請稍後重新開啟選單。",
      pool_department_missing: "這台沒有設定車床課／銑床課，不列待做池。",
      pool_note: "生管放進池子、還沒派機台的工序，依緊急程度 → 交期 → 系統預計開始時間排序；空閒、在可做清單、並已開放接單的機台才能接單。",
      data_time: "資料時間 {{time}}",
      quantity_due_aps: "數量 {{quantity}} · 交期 {{due}} · APS 預計開始 {{start}}",
      eligible_machines: "可做機台 {{machines}}",
      not_in_list: "（{{machine}} 不在清單）",
      returned_waiting_claim: "退回待接",
      pool_return_factory_note: "已派到工廠，退回請找生管（Factory 總覽）",
      work_start_first: "首次開工",
      daily_start: "今日開工",
      finish_work: "完工",
      finish_button: "完工",
      finish_screen_eyebrow: "完工回報",
      finish_screen_title: "完工",
      finish_screen_hint: "填寫良品與不良數；有不良時必須選擇原因。",
      finish_total_good: "這一道總完成數（良品）",
      report_validation_total_required: "請填寫工件總數。",
      report_validation_cycle_required: "請填寫 cycle time。",
      report_validation_first_article_required: "請完成首次開工首件檢查表。",
      report_validation_machine_qty_required: "請填寫目前機台已加工數量。",
      report_validation_qty_nonnegative: "良品與這次不良數不可小於 0。",
      report_validation_reported_loading: "正在讀取已報數，請稍候。",
      report_validation_reported_unavailable: "讀不到已報數，請重新整理。",
      report_validation_baseline_loading: "正在讀取今天的機台計數基準，請稍候。",
      report_validation_baseline_unavailable: "讀不到今天的機台計數基準，請確認連線後重開報工。",
      station_report_select_defect_reason: "選不良原因",
      station_report_operator_unselected: "未選報工人",
      station_report_confirmation_info: "報工確認資訊",
      station_report_order_suffix: "工單尾碼",
      station_report_step: "第 {{step}} 道・{{process}}",
      station_report_confirmation_qty: "本次良 {{good}}／不良 {{bad}}；目前可報 {{available}}",
      station_report_available_qty: "目前可報 {{quantity}} 件",
      station_report_predicted_issue_qty: "預估先領 {{quantity}} 件",
      station_report_time_limit_qty: "工時上限約 {{quantity}} 件（{{source}}{{estimate}}）",
      station_report_estimated_suffix: "，估計",
      station_report_previous_step: "查看製程路線，先報第 {{step}} 道",
      station_report_hold_confirm: "長按 0.8 秒確認報工",
      station_report_edit_repreview: "修改數量並重新預覽",
      station_report_preview_guard_incomplete: "預覽資料不完整；已擋下，沒有送出，請重新預覽。",
      station_report_soft_preview_incomplete: "預覽資料不完整；已擋下，沒有送出，請重新預覽。",
      station_report_preview_invalid: "預覽資料不完整；已阻擋正式送出。",
      station_report_confirmation_blocked: "已阻擋確認送出；可修改數量後重新預覽。",
      zero_finish_preview_title: "預覽：還沒送出",
      zero_finish_preview_body: "這次沒有新增數量，確認後只會把這一道完工。",
      zero_finish_preview_total: "完工後總數：良品 {{good}}、不良 {{fail}}",
      zero_finish_preview_gap: "比計畫少 {{quantity}} 件",
      zero_finish_preview_reason: "原因：{{reason}}",
      zero_finish_hold_confirm: "長按 0.8 秒確認完工",
      zero_finish_back: "返回修改",
      station_report_next_clear: "下一筆（清空數量）",
      station_report_context_incomplete: "這張單的舊 MES 資料不完整，暫時不能用智慧報工，請通知生管。",
      station_report_preview_hint: "送出前會先由套用端唯讀預覽；預覽完成以前不會建立正式報工。",
      station_report_factory_calculating: "工廠計算中… {{seconds}} 秒",
      station_report_factory_no_response: "工廠沒有回應，可再按一次",
      station_report_retry: "再按一次",
      station_report_resend_same: "重送同一筆",
      station_report_aria_label: "{{code}} 智慧報工",
      station_report_title: "智慧報工",
      station_report_preview_confirm: "套用端預覽 → 確認",
      station_report_defect_reason_required: "不良原因（有不良時必選）",
      station_report_old_order_note: "備註（舊單確認時必填）",
      station_report_preview_button: "先預覽，不寫入舊 MES",
      station_report_preview_button_app: "先預覽，確認後才送出",
      finish_reported_qty: "已報 {{quantity}} 件",
      finish_total_help: "填這一道從頭到尾的良品總數；系統只補報尚未回報的差額。",
      counter_qty_help: "報工請照機台計數器填累計數量",
      finish_work_hint: "開啟完工回報；目前不直接關閉舊 MES 工站",
      card_machining_fee: "加工費 {{fee}} 元", card_machining_fee_formula: "{{minutes}} 分 × {{rate}} 元 ＝ {{raw}} 元，進位到 {{fee}} 元", card_daily_value: "每日產值約 {{value}} 元", card_shift_estimate: "{{hours}}小時 {{qty}} 件", card_shift_value: "{{hours}}小時產值約 {{value}} 元", card_actual_compare: "{{date}} 實際 {{actual}} 件／理論 {{theory}} 件，達成 {{pct}}%", card_actual_today_running: "今天已報 {{actual}} 件（還在做）", card_actual_today: "今天已報 {{actual}} 件（新工序）", card_actual_new_none: "新工序，還沒有報工", card_actual_value: "實際產值約 {{value}} 元",
      card_finish_recorded: "完工已記錄", card_finish_close_pending: "關站處理中…", card_finish_close_confirm: "完工已記錄，關站還沒完成：請再按『完工』，跳出確認後按『確認，仍要關站』", card_finish_close_rejected: "關站沒成功：{{reason}}，請再按完工",
      finish_work_close_hint: "完工報工成功後，會接著關閉舊 MES 工站並讓下一道進池", finish_close_applied: "已關站", finish_close_processing: "處理中",
      finish_close_overlay_wait: "關站中，請稍等（約 5 秒）",
      finish_close_overlay_done: "✔ 已關站",
      finish_close_applied_short: "少 {{quantity}} 件，已關站並依實做數入庫",
      finish_close_applied_detail: "完工報工已保留；舊 MES 已關站。",
      finish_close_rejected_title: "關站未完成",
      station_close_already_closed_title: "先前已關站",
      station_close_already_closed_fallback: "這一道先前已經關站完成，不用再關。請重新整理畫面。",
      card_finish_close_already_closed: "先前已關站，不用再關",
      finish_close_zero_reported: "這一道還沒有報工數量，不能完工關站；請先報工",
      finish_close_lock_timeout: "這次沒有關成（系統忙），可以再按一次",
      finish_close_still_running: "這筆仍在生產中，沒有關站；請先停工再試。",
      finish_close_unknown: "完工報工已成功，但關站未完成；請核對舊 MES 狀態。", finish_close_confirm_previous: "確認，仍要關站", finish_close_confirm_sending: "正在確認關站…", finish_close_confirm_sending_detail: "已確認仍要關站，正在請工廠處理。", finish_close_confirm_cancelled: "已取消關站", finish_close_confirm_cancelled_detail: "這次沒有再送關站指令。",
      short_completion_question: "實做數少於計畫（差 {{quantity}} 件）：短交完工？",
      short_completion_material: "材料短少",
      short_completion_scrap: "報廢",
      short_completion_none: "不短交（選填）",
      short_completion_other: "其他",
      short_completion_note: "請說明原因（最多 500 字）",
      short_completion_reason_required: "請選擇短交原因。",
      short_completion_other_note_required: "選擇其他時必須填寫說明（最多 500 字）。",
      short_completion_disabled: "短交完工尚未開放，未關站。",
      short_completion_not_needed: "實做數未少於計畫，不需短交完工。",
      short_completion_reason_invalid: "短交原因或說明不符合規則，未關站。",
      short_completion_warning: "下一道已有人接，數量未調整，請通知生管。",
      close_short_guard_title: "這張還有 {{quantity}} 件沒做完",
      close_short_guard_step_full: "這台做了 {{own}} 件，加上別台這一道已經做滿",
      close_short_guard_title_unknown: "這張還沒做完",
      close_short_guard_body: "按完工＝這台這一道結束，別台不能接手。要讓別台接著做，請按「只停工」。",
      close_short_guard_stop: "只停工（讓別台接）",
      close_short_guard_stop_no_takeover: "只停工",
      close_short_guard_finish: "確定完工",
      close_short_guard_cancel: "返回修改數量",
      close_short_guard_need_reason: "數量少於工單量：請選短交原因後再送出。",
      close_short_guard_no_stop: "這台卡片上沒有「停工」鍵，請回卡片按停工或找主管。",
      standard_finish_same_title: "下一道可在這台接著做",
      standard_finish_same_body: "下一道 {{name}}（{{class}}）已可接單。",
      standard_finish_other_title: "下一道交給其他課別",
      standard_finish_other_body: "下一道 {{name}}（{{class}}）不在這台加工。",
      standard_finish_outsource_title: "下一道為委外加工",
      standard_finish_outsource_body: "下一道 {{name}} 將交由委外流程處理。",
      standard_finish_last_title: "這是最後一道",
      standard_finish_last_body: "此工單的所有加工步驟已完成。",
      standard_finish_qty: "可做 {{available}}／計畫 {{plan}} 件",
      standard_finish_claim: "接下一道",
      standard_finish_claiming: "正在請工廠派到這台…",
      standard_finish_claim_pending: "接單中…",
      standard_finish_claim_success: "接單成功，可以直接開工。",
      standard_finish_claim_step_success: "接單成功：第 {{step}} 道",
      finish_success_title: "✅ 完工成功",
      finish_success_detail: "第 {{step}} 道 {{process}} / 本道累計 {{quantity}} 件",
      finish_success_next: "下一道：第 {{step}} 道 {{name}}，可做 {{quantity}} 件",
      standard_finish_combo_title: "接下一道並開工",
      standard_finish_combo_question: "第 {{done}} 道已完工。要接第 {{next}} 道（共 {{total}} 道，可做 {{available}} 件）並馬上開工嗎？",
      standard_finish_combo_claim_start: "接並開工",
      standard_finish_combo_claim_only: "只接，稍後開工",
      standard_finish_combo_decline: "不接",
      standard_finish_combo_zero: "上一道良品數為 0，可接不可報。",
      standard_finish_combo_success: "已接單並開工。",
      standard_finish_combo_start_failed: "已接單，開工未成功，請按開工",
      standard_finish_combo_sync_failed: "已接單，但工單狀態尚未同步，請按開工。",
      standard_finish_retry: "重試接單",
      standard_finish_network_error: "連線中斷，尚未確認是否接單；請重試。",
      standard_finish_already_claimed_machine: "下一道已由 {{machine}} 接走，請選其他工單。",
      standard_finish_already_claimed: "下一道已被其他機台接走，請選其他工單。",
      standard_finish_not_eligible: "這台機不能接這一道，請選其他工單。",
      standard_finish_stale: "下一道資料已更新，請重新完工或選其他工單。",
      standard_finish_disabled: "接下一道功能尚未開放，請選其他工單。",
      standard_finish_claim_failed: "接下一道失敗，請選其他工單。",
      standard_finish_sync_pending: "同步中，請稍後",
      takeover_sync_pending: "已接手，資料同步中，請稍候幾秒再看",
      pick_order: "選工單",
      pick_order_new: "新工單",
      pick_order_old: "舊工單",
      pick_order_note: "選了只是把單掛到這台，還沒開始；要開始做請再按「開工」。",
      pick_order_none: "目前沒有可做的工單",
      pick_order_search_placeholder: "搜尋工單號／料號／品名",
      pick_order_search_count: "符合 {{matches}}／全部 {{total}} 張",
      pick_order_search_none: "找不到符合的工單",
      pick_order_search_clear: "清除",
      replace_stopped_sent_press_start: "已改掛，請按開工",
      pick_order_confirm: "把 {{order}} 第 {{step}} 道掛到 {{machine}}？（掛上後要再按開工才算開始）",
      standard_finish_start: "開工",
      standard_finish_other_order: "選其他工單",
      standard_finish_skip: "先不接，回首頁",
      abnormal_report: "異常回報",
      inspection_status_loading: "檢驗狀態讀取中",
      inspection_status_error: "檢驗狀態讀取失敗",
      inspection_status_missing: "今日未檢驗",
      inspection_status_skipped: "今日免檢",
      inspection_status_fail: "今日檢驗異常 {{time}}",
      inspection_status_pass: "今日已檢驗 {{time}}",
      inspection_status_open_abnormal: "前往異常回報",
      machine_current_counter: "機台目前累計數",
      machine_order_total: "機台目前顯示總數（這張單）",
      report_total_preview_plain: "系統已報 {{reported}} → 送出後 = {{total}}；這次良品 {{good}} 件、不良 {{fail}} 件",
      report_total_preview: "系統已報 {{reported}} → 送出後 = {{total}}；這次良品 {{good}} 件、不良 {{fail}} 件（良品其中 {{backfill}} 件是前一班未報）",
      report_total_unavailable: "暫時無法核對已報數量，請稍後再按",
      counter_zero_report: "本次增加 0 件，不需報工。",
      good_quantity: "良品數",
      counter_preview: "累計 {{current}}｜上次 {{baseline}}｜這次 {{delta}}{{message}}",
      counter_loading: "正在讀取今天的機台計數基準…",
      counter_load_error: "讀不到今天的機台計數基準，請確認連線後重開報工。",
      counter_current_required: "請填寫機台目前累計數。",
      counter_baseline_required: "今天尚無開工或報工基準；請先按開工，或手填基準。",
      counter_non_positive: "機台累計 {{current}} 必須大於上次 {{baseline}}；這次差額需大於 0。",
      counter_rate_warning: "照工時這段時間最多約 {{max}} 件，你報 {{quantity}} 件，請確認",
      report_qty_sanity_confirm: "這張單 {{total}} 件，你填完會變 {{after}} 件，確定沒打錯？",
      report_qty_jump_confirm: "這次加 {{quantity}} 件，比預估多很多，確定是這張單的數字？",
      home_overtime_title: "今晚已有動作的機台",
      home_overtime_note: "加班不需開工，報工後才會出現。",
      home_overtime_empty: "目前沒有 17:30 以後有實際動作的機台。",
      overtime_start_active: "加班開工中 {{time}} 起",
      counter_manual_help: "今天找不到開工或報工基準。請先按開工；若現場已有紙本基準，可手填並隨本次報工記錄。",
      fail_reason_group_processed: "已加工（這台做壞的）",
      fail_reason_group_unprocessed: "未加工（來的時候就壞）",
      fail_reason_note_first: "請寫原因",
      fail_reason_stop_note: "（不良原因選「其他」，請在這裡寫原因）",
      defect_kind_processed: "已加工不良（含在機台總數內）",
      defect_kind_unprocessed: "未加工不良（不含在機台總數內）",
      defect_kind_reason: "原因",
      defect_kind_reason_pick: "選擇原因",
      defect_kind_other: "其他（自己填）",
      defect_kind_note: "自己填原因",
      defect_kind_sum_good: "良品 {{good}} = 機台總數 {{total}} − 已報 {{done}}{{note}} − 已加工不良 {{processed}}",
      defect_kind_sum_done_note: "（另有未加工不良 {{n}} 不在總數內）",
      defect_kind_sum_bad: "不良共 {{bad}}：已加工 {{processed}}、未加工 {{unprocessed}}（未加工不扣良品）",
      defect_kind_reported: "其中未加工不良 {{n}}",
      defect_kind_total_label: "機台目前總數（這張單，含已加工不良）",
      defect_kind_exceeds_added: "已加工不良比這次多出來的件數還多，請確認",
      defect_kind_unknown: "讀不到已報的未加工不良件數，有不良時先不能送出，請找生管",
      defect_kind_mismatch: "已報的未加工不良比已報不良還多，資料對不上，先不能報工，請找生管",
      defect_kind_err_integer: "不良數要填整數",
      defect_kind_err_reason_processed: "請選已加工不良的原因",
      defect_kind_err_note_processed: "請寫已加工不良的原因",
      defect_kind_err_reason_unprocessed: "請選未加工不良的原因",
      defect_kind_err_note_unprocessed: "請寫未加工不良的原因",
      defect_kind_confirm_split: "（已加工 {{processed}}、未加工 {{unprocessed}}）",
      op_rej_invalid_stop_reason: "這個停工原因還沒啟用，這次沒有停工，件數也沒有送出。請改選別的原因再送。",
      report_fail_reason_label: "不良原因（有不良時必選）",
      report_fail_reason_placeholder: "選擇不良原因",
      report_fail_reason_required: "有不良數時，需選擇不良原因",
      report_fail_reason_other_note_required: "選擇其他不良原因時，備註必須填寫一句說明",
      report_fail_reason_note_label: "其他原因說明",
      required: "必填",
      optional: "選填",
      submit_report: "送出報工",
      preview_and_submit: "預覽並送出",
      reload_guard_config: "重新載入設定",
      pause_work: "暫停加工",
      open_camera: "開啟相機拍照",
      no_photo: "尚未拍照",
      common_timeout: "連線逾時，請稍後重試。",
      common_error: "發生錯誤，請稍後重試。",
      // 組裝站平板報工（assemblyReport.js，owner 2026-10-31）
      asm_title: "組裝站報工",
      asm_short_question: "這張單還差 {{short}} 個沒組（工單 {{planned}}、已做 {{done}}），確定要短交完工？請選原因。",
      asm_short_submit: "確定短交完工",
      asm_short_not_enabled: "這張單還差 {{short}} 個；這一站還沒開放短交完工，請組滿或找生管。",
      asm_err_short_reason_required: "短交完工要選原因。",
      asm_err_short_note_required: "選「其他」要寫一句說明。",
      asm_err_progress_unknown: "已報數量暫時讀不到，沒辦法確認有沒有做滿；請按重新整理再完工。",
      asm_entry: "組裝報工（{{stations}}）",
      asm_flag_off: "組裝站平板報工尚未開放。",
      asm_hint: "站上每一張單各自按：開工 → 報工（這次完成幾件）→ 完工。同一次可勾好幾位報工人。",
      asm_demo: "示範模式：不會寫入任何資料。",
      asm_refresh: "重新整理",
      asm_load_failed: "讀取失敗",
      asm_role_note: "報工要用作業員帳號登入；這個帳號只能看。",
      asm_no_operators: "還沒有任何人員對照到舊 MES 工號，請管理者先補上工號對照。",
      asm_order_count: "站上目前 {{count}} 張單",
      asm_no_orders: "站上目前沒有派工的單。",
      asm_line_all: "全部",
      asm_line_valve: "閥件測試",
      asm_line_pump: "幫浦測試",
      asm_line_other: "未分類",
      asm_state_running: "生產中",
      asm_state_stopped: "停工",
      asm_state_notStarted: "未開工",
      asm_step: "第 {{step}} 道",
      asm_reported: "已報 良 {{good}}・不良 {{fail}}／訂 {{total}}",
      asm_missing_identity: "缺舊 MES 對照（{{fields}}），這張單先不能在平板操作，請通知管理者。",
      asm_report_closed: "工廠尚未開放這一站的平板報工。",
      asm_report_unavailable: "報工設定還沒同步，暫時不能報工。",
      asm_start: "開工",
      asm_start_confirm: "確認開工",
      asm_report: "報工",
      asm_finish: "完工",
      asm_close_disabled_last_station: "最後一道：完工關站請找生管在舊 MES 處理",
      asm_good_label: "這次完成幾件（良品）",
      asm_bad_label: "這次不良幾件",
      asm_finish_question: "{{order}} 在這一站全部做完了？最後這次有做的件數一起填（沒有就留空）。",
      asm_finish_good_label: "最後這次完成幾件（良品，沒有就留空）",
      asm_operators_label: "報工人（可複選，每人選自己的名字）",
      asm_me: "我",
      asm_submit: "送出報工",
      asm_finish_submit: "確認完工關站",
      asm_sending: "送出中，請稍候…",
      asm_previewing: "工廠核對中…",
      asm_writing: "工廠寫入中…",
      asm_closing: "關站中…",
      asm_result_unknown: "結果還沒回來，請不要重按，請看電子紙或問生管。",
      asm_pending_report: "這張單還有報工在送出中，請等它送完再報。",
      asm_needs_confirm: "需要確認，請看上面的提示。",
      asm_ack_confirm: "確認沒錯，送出",
      asm_ack_cancelled: "已取消，這次沒有報工。",
      asm_report_failed: "沒有報進去：",
      reported_baseline_changed: "已報數量已變更，請重新整理後再報工",
      asm_applied: "✓ 已報工：良品 {{good}}、不良 {{bad}}（報工人：{{names}}）",
      asm_applied_late: "舊 MES 已記這筆報工（回報太晚），不要再按；請看電子紙或問生管確認。",
      asm_record_unconfirmed: "（App 紀錄還沒確認，請勿重送數量）",
      asm_closed: "已完工關站。",
      asm_close_failed: "關站沒有完成：",
      asm_err_qty_invalid: "數量要是 0 以上的整數。",
      asm_err_qty_required: "請填這次完成幾件（或不良幾件）。",
      asm_err_reason_required: "有不良品時，請選不良原因。",
      asm_err_note_required: "請寫一句原因再送出。",
      asm_err_note_too_long: "說明不可超過 500 字。",
      asm_err_operator_required: "請勾選報工人（至少一位）。",
      asm_err_operator_too_many: "報工人最多 10 位。",
      asm_block_qty_exceeds: "這次數量比可以報的還多，請確認件數。",
      asm_block_qty_invalid: "數量不對，請確認件數。",
      asm_block_not_started: "這張單還沒開工，請先按開工再報工。",
      login_timeout: "登入流程已逾時，請重新登入。",
      // 接錯了，退回（return_claim，P2；config.enableReturnClaim）
      return_claim_button: "接錯了，退回",
      return_claim_title: "確認退回這張單",
      return_claim_explain_pool: "這張單會回到待做池，別人可以再接。",
      return_claim_explain_machine: "這台機台會變成沒有工單。",
      return_claim_explain_no_report: "不會報工，也不會記任何數量。",
      return_claim_on_behalf: "你是用管理員／生管身分代退，這筆會記成你按的。",
      return_claim_field_machine: "機台",
      return_claim_field_order: "工單號",
      return_claim_field_step: "第幾道／工序",
      return_claim_step_value: "第 {{step}} 道",
      return_claim_reason_label: "退回原因（必填）",
      return_claim_reason_required: "代退要寫原因，請填一句話。",
      return_claim_reason_too_long: "原因太長了，最多 500 個字。",
      return_claim_confirm: "確認退回",
      return_claim_close: "關閉",
      return_claim_close_later: "先關掉（結果會顯示在卡片上）",
      return_claim_checking: "正在確認這張單的最新狀況…",
      return_claim_fresh_changed: "這張單的狀況變了（已開工、已有報工，或已經不在這台），不能退回。請重新整理畫面。",
      return_claim_fresh_failed: "讀不到這張單的最新資料，現在不能退回。請檢查網路後重新整理畫面。",
      return_claim_sending: "送出中…",
      return_claim_waiting: "已送出，等工廠處理。請稍等，不要重按。",
      return_claim_processing: "工廠處理中，請稍等。",
      return_claim_card_pending: "退回中，等工廠處理…",
      return_claim_card_slow: "退回送出很久還沒有結果，請問生管。",
      return_claim_uncertain: "網路不穩，還不知道有沒有送到。按「用同一筆重送」不會重複退回。",
      return_claim_card_uncertain: "退回：上次送出時網路斷了，正在確認有沒有送到。",
      return_claim_not_found: "目前查不到這筆退回，這張單還在這台。要退回請按「用同一筆重送」，不會重複。",
      return_claim_resend: "用同一筆重送",
      return_claim_dismiss: "不退了",
      return_claim_applied: "已退回待做池，這台現在沒有工單。",
      return_claim_applied_reconciled: "已把這張單退回待做池；這台機台目前掛的工單沒有動。",
      return_claim_old_tablet: "這台平板太舊，不能用這個功能，請找生管。",
      return_claim_err_login: "登入已過期，請重新登入。",
      return_claim_err_role: "這個帳號不能退回接單，請用作業員、生管或管理員帳號。",
      return_claim_err_account: "你的帳號資料還沒設定好，不能退回。請找管理員。",
      return_claim_err_admin_disabled: "管理員／生管代退還沒開放，請找管理員。",
      return_claim_err_card_data: "卡片上的工單資料不完整，請重新整理畫面；還是不行請找生管。",
      return_claim_err_conflict: "這筆退回跟剛才送出的內容不一樣，沒有送出。請關掉、重新整理畫面後再看。",
      return_claim_err_not_open: "退回功能還沒開放，請找生管幫你處理。",
      return_claim_err_station_not_open: "這台機台還沒開放退回，請找生管幫你處理。",
      return_claim_err_stale: "畫面上的工單資料跟系統不一樣了，沒有退回。請重新整理畫面。",
      return_claim_err_machine_not_allowed: "你的帳號不能操作這台機台（課別不符），請找生管。",
      return_claim_err_no_claim: "這張單已經不在接單狀態（可能已經退回了）。請重新整理畫面。",
      return_claim_err_not_owner: "這張單不是你接的，你不能退回。請找接單的人或生管。",
      return_claim_err_claim_not_applied: "接單還沒被工廠確認，現在不能退回。請等一兩分鐘再試。",
      return_claim_err_started: "這張單已經開工或已有報工，不能退回。要換單請找生管。",
      return_claim_err_in_flight: "這台還有一筆指令在等工廠處理，等它有結果再試。",
      return_claim_err_inconsistent: "舊 MES 的資料對不起來，系統不敢退回。請找生管處理。",
      return_claim_err_pool_missing: "工廠找不到這張待做單，沒有退回。請找生管。",
      return_claim_err_stale_command: "工廠太晚處理，這次沒有退回，工單還在這台。需要的話請再按一次。",
      return_claim_err_expired: "超過 10 分鐘工廠都沒有接手，這次沒有退回，工單還在這台。需要的話請再按一次。",
      return_claim_err_released: "主管取消了這筆退回，有沒有退成不確定。請重新整理畫面看這台的工單，或問生管。",
      return_claim_busy: "這台有一筆「退回接單」還在等工廠處理，等它有結果再操作。",
      return_claim_err_busy_retry: "工廠系統剛好在忙，這次沒有退回，工單還在這台。請等一下再按一次。",
      return_claim_err_internal_retry: "工廠處理時出了問題，這次沒有退回，工單還在這台。請過幾分鐘再試一次；還是不行請找生管。",
      return_claim_err_outcome_unknown: "工廠那邊的結果不確定：這張單可能已經退回，也可能還在這台。請重新整理畫面看這台現在掛哪張單；看不出來請問生管。",
      return_claim_err_factory_problem: "工廠系統那邊有問題，這次沒有退回，工單還在這台。請找生管處理。",
      return_claim_err_generic: "沒有退回成功。請重新整理畫面確認這台的工單；還是不對請找生管。",
      // 換道次（switch step；config.enableSwitchStep，而且 enableReturnClaim 也要開）
      switch_step_button: "換道次",
      switch_step_title: "換道次：{{order}}",
      switch_step_current: "現在掛的：{{step}}",
      switch_step_choose: "要換成哪一道？（只列待做池裡這張單、這台可以接的道次）",
      switch_step_quantity: "{{quantity}} 件",
      switch_step_confirm: "換成第 {{to}} 道",
      switch_step_confirm_none: "請先選要換成哪一道",
      switch_step_explain_return: "現在這一道（第 {{from}} 道）會退回待做池，別人可以再接。",
      switch_step_explain_claim: "你選的那一道會掛到這台機台。",
      switch_step_checking: "正在讀最新的待做池…",
      switch_step_pool_failed: "讀不到最新的待做池，現在不能換道次。請檢查網路後重新整理畫面。",
      switch_step_no_other: "待做池裡現在沒有這張單、這台可以接的其他道次，不能換。",
      switch_step_progress_return: "換道次處理中（1／2）：正在把第 {{from}} 道退回待做池，等工廠處理。請稍等，不要重按。",
      switch_step_progress_claim: "換道次處理中（2／2）：第 {{from}} 道已退回，正在接第 {{to}} 道…",
      switch_step_card_pending: "換道次處理中，等工廠處理…",
      switch_step_busy: "這台正在「換道次」，等它有結果再操作。",
      switch_step_done: "已換成第 {{to}} 道。原本的第 {{from}} 道已退回待做池。",
      switch_step_not_switched: "沒有換道次，這台還是原本的第 {{from}} 道。",
      switch_step_stopped_unsure: "換道次停下來了，沒有幫你接第 {{to}} 道。",
      switch_step_stopped_uncertain: "換道次先停下來：還不知道退回有沒有成功，所以沒有幫你接第 {{to}} 道。等退回有結果後，請到「選工單」自己接。",
      switch_step_stopped_after_return: "換道次之前已經停下來，系統沒有自動接第 {{to}} 道。請到「選工單」自己接。",
      switch_step_claim_failed: "原本那一道已經退回待做池，這台現在沒有工單；第 {{to}} 道沒有接成功（{{reason}}）。請到「選工單」重新接。",
      switch_step_claim_failed_reconciled: "原本那一道已經退回待做池，這台機台目前掛的工單沒有動；第 {{to}} 道沒有接成功（{{reason}}）。請到「選工單」重新接。",
      switch_step_claim_uncertain: "原本那一道已經退回待做池；第 {{to}} 道不確定有沒有接到（網路不穩）。請重新整理畫面看這台現在掛哪張單；沒有的話請到「選工單」重新接。",
      switch_step_claimed_refresh_failed: "已換成第 {{to}} 道（原本的第 {{from}} 道已退回待做池），但畫面沒有更新成功。請重新整理畫面。",
      switch_step_reason_taken: "已經被別台接走",
      switch_step_reason_not_in_pool: "待做池裡已經沒有這一道",
      switch_step_reason_not_eligible: "這台不能做這一道",
      switch_step_reason_machine_busy: "系統上這台還有未完成的工單",
      switch_step_reason_pool_unread: "讀不到最新的待做池",
      switch_step_reason_late: "工廠回覆太慢，系統沒有自動接",
      switch_step_reason_unknown_mode: "工廠的回覆系統看不懂，沒有自動接",
      switch_step_reason_login: "登入已失效",
      switch_step_reason_not_open: "接單功能還沒開放",
      switch_step_reason_busy: "另一筆接單正在處理",
      switch_step_reason_generic: "系統沒有接成功",
      switch_step_reason_machine_not_idle: "系統上這台不是空閒狀態",
      // 換道次（switch step，第 2 階段：已開工、還沒報工；config.enableSwitchStepStarted）
      switch_step_started_button: "換道次",
      switch_step_started_title: "換道次：{{order}}",
      switch_step_started_current: "現在掛的：{{step}}（已開工、還沒報工）",
      switch_step_started_choose: "要換成哪一道？（同一張工單、還沒做完、沒有掛在別台的道次）",
      switch_step_started_tag_pool: "待做池",
      switch_step_started_tag_unpooled: "不在待做池",
      switch_step_started_confirm_text: "這台現在做的是 {{order}} 第 {{from}} 道（已開工、還沒報工）。要換成第 {{to}} 道嗎？",
      switch_step_started_explain_stop: "系統會：① 第 {{from}} 道停工，不記任何數量；② 第 {{from}} 道退回待做池。",
      switch_step_started_explain_set: "③ 你選的那一道設到這台。換好後請再按「開工」。",
      switch_step_started_confirm: "換成第 {{to}} 道",
      switch_step_started_confirm_none: "請先選要換成哪一道",
      switch_step_started_sending: "送出中…",
      switch_step_started_checking: "正在讀這台和這張單最新的資料…",
      switch_step_started_fresh_changed: "這台的工單或道次已經變了，不能換。請重新整理畫面。",
      switch_step_started_fresh_failed: "讀不到這台最新的資料，現在不能換道次。請檢查網路後重新整理畫面。",
      switch_step_started_list_failed: "讀不到這張單的其他道次，現在不能換。請檢查網路後重新整理畫面。",
      switch_step_started_read_failed: "讀取失敗，請再試一次。",
      switch_step_started_no_other: "這張單現在沒有可以換過去的道次（都做完了、在別台，或不在待做池）。請找生管。",
      switch_step_started_on_behalf: "你是用管理員／生管身分代換道次，這筆會記成你按的。",
      switch_step_started_reason_label: "換道次原因（必填）",
      switch_step_started_reason_required: "請寫換道次的原因。",
      switch_step_started_reason_too_long: "原因最多 500 字。",
      switch_step_started_progress: "換道次處理中，等工廠處理（約 10–30 秒）。請不要重按。",
      switch_step_started_card_pending: "換道次處理中（第 {{from}} 道 → 第 {{to}} 道），等工廠處理…",
      switch_step_started_busy: "這台正在「換道次」，等它有結果再操作。",
      switch_step_started_waiting: "已送出，等工廠接手…",
      switch_step_started_processing: "工廠處理中…",
      switch_step_started_done: "已換成第 {{to}} 道，請按「開工」開始做。第 {{from}} 道已退回待做池，沒有記任何數量。",
      switch_step_started_done_plain: "已換成第 {{to}} 道，請按「開工」開始做。第 {{from}} 道沒有記任何數量。",
      switch_step_started_unpooled_notice: "注意：第 {{from}} 道現在不在任何機台、也不在待做池。請生管用「設定到這台」重新安排。",
      switch_step_started_unpooled_card: "待安排：{{order}} 第 {{from}} 道現在不在任何機台、也不在待做池（{{machine}} 換成第 {{to}} 道時撤下）。請生管用「設定到這台」重新安排。",
      switch_step_started_unpooled_dismiss: "已安排，收起",
      switch_step_started_uncertain: "換道次不確定有沒有送到（網路不穩），系統會繼續確認。要再送請按「用同一筆重送」，不會換兩次。",
      switch_step_started_not_found: "查不到這筆換道次，應該沒有送到；這台還是第 {{from}} 道。可以用同一筆重送，或收起。",
      switch_step_started_resend: "用同一筆重送",
      switch_step_started_dismiss: "收起",
      switch_step_started_old_tablet: "這台平板的瀏覽器太舊，不能換道次。請找生管。",
      switch_step_started_unsure: "換道次結果還不確定。請重新整理，看這台現在掛第幾道；不要重按。",
      switch_step_started_err_login: "登入已過期，沒有換。請重新登入。",
      switch_step_started_err_role: "這個帳號不能換道次。",
      switch_step_started_err_account: "帳號資料不完整（例如沒有舊 MES 工號），不能換道次。請找生管。",
      switch_step_started_err_admin_disabled: "管理員／生管代換道次還沒開放。",
      switch_step_started_err_card_data: "畫面上的資料不完整，沒有送出，這台沒有變。請重新整理畫面。",
      switch_step_started_err_conflict: "這筆換道次的內容跟之前送的不一樣，沒有送出。請重新整理畫面。",
      switch_step_started_err_not_open: "換道次（已開工）還沒開放，沒有換。這台還是第 {{from}} 道。",
      switch_step_started_err_stale: "這台的工單或道次已經變了，沒有換。請重新整理畫面。",
      switch_step_started_err_machine_not_allowed: "你沒有這台機台的權限，沒有換。",
      switch_step_started_err_not_owner: "第 {{from}} 道不是你接的，不能換。請找接單的人或生管。",
      switch_step_started_err_claim_not_applied: "第 {{from}} 道的接單工廠還沒確認，沒有換。請等一下再按一次。",
      switch_step_started_err_no_pool_record: "系統找不到第 {{from}} 道是從待做池哪一筆接的，不能直接換。這台還是第 {{from}} 道。請找生管。",
      switch_step_started_err_reported: "第 {{from}} 道已經有報工數量，不能直接換道次。請找生管處理（報工修正）。",
      switch_step_started_err_source_state: "第 {{from}} 道現在的狀態不能換（例如已完工或待檢），沒有換。請找生管。",
      switch_step_started_err_target_gone: "第 {{to}} 道已經不在待做池或找不到，沒有換。這台還是第 {{from}} 道。請重新整理畫面再選。",
      switch_step_started_err_target_taken: "第 {{to}} 道已經在別台機台上或被別台接走，沒有換。這台還是第 {{from}} 道，狀態沒有變。",
      switch_step_started_err_target_taken_on: "第 {{to}} 道已經在 {{machine}} 上或被 {{machine}} 接走，沒有換。這台還是第 {{from}} 道，狀態沒有變。",
      switch_step_started_err_target_not_here: "第 {{to}} 道不能設到這台（排程或機台不符），沒有換。這台還是第 {{from}} 道。",
      switch_step_started_err_target_closed: "第 {{to}} 道已經關站，沒有換。這台還是第 {{from}} 道。",
      switch_step_started_err_busy: "這台正在處理另一筆指令，請稍後再試。",
      switch_step_started_err_before_claim: "第 {{from}} 道在這次接單之前就開過工，不能直接換。請找生管。",
      switch_step_started_err_not_operator: "你不在這台的作業人員名單上，不能換道次。請找這台的作業員或生管。",
      switch_step_started_err_state: "這台的狀態不明（例如干涉停工），沒有換。請找生管。",
      switch_step_started_err_target_not_pooled: "第 {{to}} 道不在待做池，作業員不能自己設到這台，沒有換。請找生管。",
      switch_step_started_err_source_not_pooled: "第 {{from}} 道是生管設定到這台的（不是從待做池接的），作業員不能自己換，沒有換。請找生管。",
      switch_step_started_err_inconsistent: "工廠的資料對不起來，沒有換。這台還是第 {{from}} 道。請找生管。",
      switch_step_started_err_busy_retry: "工廠系統剛好在忙，沒有換，這台還是第 {{from}} 道。請等一下再按一次。",
      switch_step_started_err_internal_retry: "工廠處理時出了問題，沒有換，這台還是第 {{from}} 道。請過幾分鐘再試一次；還是不行請找生管。",
      switch_step_started_err_factory_problem: "工廠系統那邊有問題，沒有換，這台還是第 {{from}} 道。請找生管。",
      switch_step_started_err_expired: "工廠太久沒有處理，這次沒有換，這台還是第 {{from}} 道。需要的話請再按一次。",
      switch_step_started_err_released: "主管取消了這筆換道次，結果不確定。請重新整理畫面看這台掛第幾道；不要重按。",
      switch_step_started_err_generic: "沒有換成功。請重新整理畫面看這台現在掛第幾道；還是不對請找生管。",
      prev_block_qty_station: "卡在上一道 {{station}}（第 {{index}} 道，{{step}}）：還差 {{short}} 件。請找 {{station}} 先報工；{{station}} 已做完沒報，請找生管。",
      prev_block_qty_station_noshort: "卡在上一道 {{station}}（第 {{index}} 道，{{step}}）。請找 {{station}} 先報工；{{station}} 已做完沒報，請找生管。",
      prev_block_qty_outsource: "卡在上一道委外（第 {{index}} 道，{{step}}，廠商 {{vendor}}）：還沒收貨。請找生管確認收貨。",
      prev_block_qty_index: "卡在上一道（第 {{index}} 道）還沒報夠。請找生管。",
      prev_block_close_station: "上一道 {{station}}（第 {{index}} 道）還沒關站。請找 {{station}} 關站，或找生管。",
      prev_block_close_generic: "上一道還沒關站。請找生管。",
      prev_block_receipt: "上一道委外（{{step}}，廠商 {{vendor}}）還沒收貨。請找生管確認收貨。",
      prev_block_notify: "通知生管",
      prev_block_notify_sending: "通知中…",
      prev_block_notify_sent: "已通知生管，生管會在管理頁看到。",
      prev_block_notify_already: "剛剛已經通知過了，生管會看到。",
      prev_block_notify_failed: "通知沒送出，請直接找生管。",
      prev_block_notify_unavailable: "通知功能還沒開好，請直接找生管。",
      prev_block_notify_not_allowed: "這台不在你的課別，請直接找生管。",
      prev_block_board_title: "上一道卡住（作業員通知）",
      prev_block_board_empty: "目前沒有作業員通知。",
      prev_block_board_unavailable: "讀不到作業員通知。",
      prev_block_board_row: "{{machine}} 工單 {{order}} 第 {{step}} 道",
      prev_block_board_count: "通知 {{count}} 次・最近 {{time}}",
      prev_block_board_resolve: "已處理",
      legacy_report_blocked_not_open: "這台還沒開放 APP 報工，請照舊用舊 MES。",
      legacy_report_blocked: "這台已改用智慧報工；智慧報工現在不能用，所以沒有送出。請找生管。",
      // 換道次（switch step，第 3 階段：數量一起搬；config.enableSwitchStepMove）
      switch_step_move_button: "換道次（數量一起搬）",
      switch_step_move_title: "換道次（數量一起搬）：{{order}}",
      switch_step_move_current: "現在掛的：{{step}}（已經報過工）",
      switch_step_move_choose: "要換成哪一道？（同一張工單、還沒做完、沒有掛在別台的道次）",
      switch_step_move_checking: "正在讀這台和這張單最新的資料…",
      switch_step_move_preview_button: "先看會怎麼搬（不會改任何東西）",
      switch_step_move_preview_again: "再看一次會怎麼搬",
      switch_step_move_previewing: "正在請工廠算第 {{from}} 道 → 第 {{to}} 道會怎麼搬（只是算，不會改任何東西）…",
      switch_step_move_previewing_short: "工廠計算中…",
      switch_step_move_confirm: "這台目前是 {{order}} 第 {{from}} 道，已報 良品 {{good}}／不良 {{fail}}（{{count}} 筆）。要換成第 {{to}} 道，數量一起搬過去嗎？",
      switch_step_move_explain: "系統會：① 第 {{from}} 道這 {{count}} 筆報工改成 0（領料、結算一起退回）；② 第 {{to}} 道掛到這台並補報 良品 {{good}}／不良 {{fail}}；③ 停工，請再按「開工」。全部成功才會改，失敗就完全不變。",
      switch_step_move_target_info: "第 {{to}} 道換好後：已報 {{targetBefore}} → {{targetAfter}}（上一道可用 {{available}}）",
      switch_step_move_target_info_first: "第 {{to}} 道換好後：已報 {{targetBefore}} → {{targetAfter}}（工單量 {{qty}}）",
      switch_step_move_rule_first: "數量規則：第一道不限數量；補報後超過工單量 {{qty}} 要勾選確認。",
      switch_step_move_rule_next: "數量規則：第 {{to}} 道補報後不能超過上一道良品（含上一道關站餘料，現在可用 {{available}}）；不會從倉庫先領料。",
      switch_step_move_overrun_ack: "第一道補報後會超過工單量 {{qty}}，確定要搬？（勾選才可送出）",
      switch_step_move_nothing: "第 {{from}} 道沒有可以搬的數量（淨數量 0），只會換道次。",
      switch_step_move_plan_title: "工廠會這樣改（細節）",
      switch_step_move_submit: "確定搬到第 {{to}} 道",
      switch_step_move_repick: "改選別道",
      switch_step_move_sending: "處理中，約 30 秒",
      switch_step_move_progress: "處理中，約 30 秒。請不要重按。",
      switch_step_move_card_pending: "換道次處理中（第 {{from}} 道 → 第 {{to}} 道，良品 {{good}}／不良 {{fail}} 一起搬），等工廠處理…",
      switch_step_move_busy: "這台正在「換道次（數量一起搬）」，等它有結果再操作。",
      switch_step_move_waiting: "已送出，等工廠接手…",
      switch_step_move_processing: "工廠處理中…",
      switch_step_move_done: "已換成第 {{to}} 道，搬了 良品 {{good}}／不良 {{fail}}。第 {{from}} 道已改成 0、退回待做池。請按「開工」。",
      switch_step_move_done_already: "這台已經是第 {{to}} 道（之前那一次已經搬過數量，這次沒有再搬）。請按「開工」。",
      switch_step_move_unsure: "結果不確定，請重新整理看這台掛第幾道、數字是多少；不要重按。",
      switch_step_move_uncertain: "不確定有沒有送到（網路不穩），系統會繼續確認。要再送請按「用同一筆重送」，不會搬兩次。",
      switch_step_move_not_found: "查不到這筆換道次，應該沒有送到；這台還是第 {{from}} 道，數字沒有變。可以用同一筆重送，或收起。",
      switch_step_move_resend: "用同一筆重送",
      switch_step_move_dismiss: "收起",
      switch_step_move_old_tablet: "這台平板的瀏覽器太舊，不能換道次。請找生管。",
      switch_step_move_fresh_changed: "這台的工單或道次已經變了。",
      switch_step_move_fresh_failed: "讀不到這台最新的資料。",
      switch_step_move_list_failed: "讀不到這張單的其他道次。",
      switch_step_move_read_failed: "讀取失敗。",
      switch_step_move_no_other: "這張單現在沒有可以換過去的道次（都做完了、在別台，或不在待做池）。",
      switch_step_move_tail_planner: "沒有換，這台還是第 {{from}} 道，數字沒有變；請找生管。",
      switch_step_move_tail_retry: "沒有換，這台還是第 {{from}} 道，數字沒有變；請等一下再按一次。",
      switch_step_move_tail_reload: "沒有換，這台還是第 {{from}} 道，數字沒有變；請重新整理畫面。",
      switch_step_move_tail_repreview: "沒有換，這台還是第 {{from}} 道，數字沒有變；請重新打開「換道次（數量一起搬）」再看一次會怎麼搬。",
      switch_step_move_tail_login: "沒有換，這台還是第 {{from}} 道，數字沒有變；請重新登入。",
      switch_step_move_why_disabled: "這台的「數量一起搬」工廠還沒開放。",
      switch_step_move_why_mixed_history: "第 {{from}} 道在這次接單之前就有報工（或別台也有數量），不能整批搬。",
      switch_step_move_why_qty_changed: "第 {{from}} 道的數量剛剛變了（有人報工或修正），跟剛剛看到的不一樣。",
      switch_step_move_why_downstream_used: "第 {{from}} 道的數量已經被下一道拿去用了（或下一道已經報工、先領）。",
      switch_step_move_why_source_closed: "第 {{from}} 道已經關站。",
      switch_step_move_why_last_step: "第 {{from}} 道是最後一道，已經開了完工入庫單。",
      switch_step_move_why_stock_confirmed: "這幾筆報工開的先領單已經確認扣庫存。",
      switch_step_move_why_ac01: "這幾筆報工從上一道關站餘料領了料（入庫後再領出），系統還不能自動退回。",
      switch_step_move_why_reserved: "這張單有計畫保留量。",
      switch_step_move_why_outsource_doc: "下一道的委外單已經確認（或要整張作廢）。",
      switch_step_move_why_deferred_material: "第 {{from}} 道有延後領料的紀錄。",
      switch_step_move_why_ambiguous: "報工紀錄分不清楚（例如 30 秒內有別筆報工、刀具紀錄對不上）。",
      switch_step_move_why_not_engine: "這些數量是 CNC 自動回寫的，不是報工畫面報的。",
      switch_step_move_why_order_closed: "這張工單已經結案或暫結。",
      switch_step_move_why_target_short: "第 {{to}} 道的上一道良品不夠（或要從倉庫先領料），補報不上去。",
      switch_step_move_why_too_many_reports: "第 {{from}} 道的報工筆數太多，平板一次搬不了。",
      switch_step_move_why_plan_refused: "報工修正不能自動退回這幾筆報工。",
      switch_step_move_why_exceeds_order_qty: "補報後會超過工單量，但沒有勾選確認。",
      switch_step_move_why_report_engine_failed: "第 {{to}} 道補報時舊 MES 報工出錯。",
      switch_step_move_why_login: "登入已過期。",
      switch_step_move_why_role: "這個帳號不能換道次。",
      switch_step_move_why_account: "帳號資料不完整（例如沒有舊 MES 工號）。",
      switch_step_move_why_admin_disabled: "管理員／生管代換道次還沒開放。",
      switch_step_move_why_card_data: "畫面上的資料不完整，沒有送出。",
      switch_step_move_why_conflict: "這筆的內容跟之前送的不一樣。",
      switch_step_move_why_not_open: "換道次（數量一起搬）還沒開放。",
      switch_step_move_why_stale: "這台的工單或道次已經變了。",
      switch_step_move_why_reason_required: "管理員／生管要寫換道次原因（最多 500 字）。",
      switch_step_move_why_machine_not_allowed: "你沒有這台機台的權限。",
      switch_step_move_why_not_owner: "第 {{from}} 道不是你接的。",
      switch_step_move_why_claim_not_applied: "第 {{from}} 道的接單工廠還沒確認。",
      switch_step_move_why_no_pool_record: "系統找不到第 {{from}} 道是從待做池哪一筆接的。",
      switch_step_move_why_has_reports: "雲端還沒開放「數量一起搬」，有報工的道次不能換。",
      switch_step_move_why_source_state: "第 {{from}} 道現在的狀態不能換（例如已完工或待檢）。",
      switch_step_move_why_target_gone: "第 {{to}} 道已經不在待做池或找不到。",
      switch_step_move_why_target_taken: "第 {{to}} 道已經在別台機台上或被別台接走。",
      switch_step_move_why_target_taken_on: "第 {{to}} 道已經在 {{machine}} 上或被 {{machine}} 接走。",
      switch_step_move_why_target_not_here: "第 {{to}} 道不能設到這台（排程或機台不符）。",
      switch_step_move_why_target_closed: "第 {{to}} 道已經關站。",
      switch_step_move_why_busy: "這台正在處理另一筆指令。",
      switch_step_move_why_before_claim: "第 {{from}} 道在這次接單之前就開過工。",
      switch_step_move_why_not_operator: "你不在這台的作業人員名單上。",
      switch_step_move_why_state: "這台的狀態不明（例如干涉停工）。",
      switch_step_move_why_target_not_pooled: "第 {{to}} 道不在待做池，作業員不能自己設到這台。",
      switch_step_move_why_source_not_pooled: "第 {{from}} 道是生管設定到這台的（不是從待做池接的），作業員不能自己換。",
      switch_step_move_why_inconsistent: "工廠的資料對不起來。",
      switch_step_move_why_factory_busy: "工廠系統剛好在忙。",
      switch_step_move_why_internal: "工廠處理時出了問題。",
      switch_step_move_why_factory_problem: "工廠系統那邊有問題。",
      switch_step_move_why_expired: "工廠太久沒有處理。",
      switch_step_move_why_generic: "工廠沒有換成功。",
      switch_step_move_why_preview_unsent: "會怎麼搬沒有算出來（網路不穩，可能沒送到）。",
      switch_step_move_why_preview_invalid: "工廠回來的計算結果看不懂。",
      switch_step_move_why_preview_timeout: "工廠太久沒有算出會怎麼搬。",
      asm_err_operator_list_invalid: "報工人名單有問題，請重新勾選報工人再送。",
      asm_err_operator_list_too_long: "報工人太多：連登入的人最多 10 位，工號合起來也不能太長。請少勾幾位再送。",
      asm_err_operator_list_member_not_found: "勾選的報工人裡有人找不到帳號（可能不是這間工廠的人），請重新勾選或找主管。",
      asm_err_operator_list_member_inactive: "勾選的報工人裡有人帳號已停用，請拿掉他或找主管。",
      asm_err_operator_list_member_legacy_missing: "勾選的報工人裡有人沒有對照舊 MES 工號，請找主管設定。",
      asm_err_operator_list_member_legacy_invalid: "勾選的報工人裡有人的舊 MES 工號格式不對，請找主管修正。",
      asm_err_operator_legacy_invalid: "你自己的舊 MES 工號格式不對，不能多人報工，請找主管修正。",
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
      field_report_enter: "進入現場報工",
      op_start_first_disabled: "首次開工（未啟用）",
      op_daily_start_disabled: "今日開工（未啟用）",
      field_report_form_title: "現場報工表單",
      hmc_wo_suggest_loading: "正在載入工單清單...",
      hmc_wo_suggest_load_failed: "工單清單載入失敗；仍可手動輸入，或重新整理再試。",
      hmc_wo_suggest_not_found: "工單管理裡找不到；可直接手動輸入。",
      hmc_pallet_report_title: "多盤多工件報工",
      hmc_pallet_report_action_label: "報工方式",
      hmc_pallet_report_action_help: "全部完成：數量達計畫後完成該工序並下盤。部分完成：只下盤換線，工序保持進行中。兩種都不會關閉整台機器。",
      hmc_pallet_report_min_input: "請至少替一個工件輸入高於今日已存的累計數，或填本次不良數。",
      hmc_pallet_report_done: "已建立 {{count}} 筆正式報工；良品 {{good}}、不良 {{bad}}。",
      hmc_pallet_report_failed: "多盤報工失敗。",
      card_step_data_incomplete: "工序的工單或機台資料不完整",
      card_process_list_fallback: "工序清單讀取失敗，暫以工單目前道顯示",
      card_overqty_tip: "已報良品 {{done}}，訂單數量 {{total}}",
      takeover_use_plain_pause: "改用一般暫停",
      takeover_use_plain_stop: "改用一般停工",
      takeover_missing_simid_pause: "缺少 simulationId，請改用一般暫停。",
      takeover_missing_simid_stop: "缺少 simulationId，請改用一般停工。",
      station_report_not_ready: "智慧報工資料尚未就緒",
      order_detail_loading: "載入工單明細中...",
      op_report_pending_badge: "報工待送 {{count}} 筆",
      station_report_result_pending: "智慧報工結果仍待確認；不要重送相同數量。",
      batch_legacy_progress_unavailable: "舊 MES 進度暫時讀不到（已報顯示「—」），仍可報工。",
      batch_details_baseline: "上次 {{baseline}}｜累計差 {{delta}}",
      batch_details_shift: "本班開工→停工累計 {{minutes}} 分（來源 station_commands）",
      batch_daily_machine_title: "{{machine}} 今日開工",
      batch_report_summary_line: "累計 {{qty}}／良 {{good}}／不良 {{bad}}{{finish}}",
      card_ct_need_daily_start: "這張單在 App 上還沒有開工或報工紀錄，請先送「今日開工」再填時間。",
      op_dismiss: "知道了",
      op_result_ok_prefix: "成功：",
      op_result_fail_prefix: "失敗：",
      op_unknown_error: "未知錯誤",
      op_cmd_confirm_start: "確認開工",
      op_cmd_confirm_stop: "確認停工",
      op_cmd_confirm_pause: "確認暫停",
      op_cmd_confirm_close: "確認關站",
      op_cmd_confirm_claim_next: "確認接下一道",
      op_cmd_not_this_order: "現在做的不是這張？請找生管在舊 MES 換單。App 第一階段不會幫你換單。",
      op_cmd_admin_line2: "你不在機台旁，請先確認現場狀況",
      op_cmd_admin_self: "你是管理員，這筆會記成你按的",
      op_cmd_admin_named: "你是管理員 {{name}}，這筆會記成你按的",
      op_cmd_step_n: "第 {{n}} 道",
      op_cmd_other_orders_n: "這台還掛 {{n}} 張別的單",
      op_daily_label: "機台目前加工數量（填機台螢幕上的總數）",
      op_daily_empty: "請填寫目前機台已加工數量。",
      op_daily_invalid: "機台目前加工數量要填 0 或正整數。",
      op_daily_failed: "今日開工數量沒存到，請到報工→今日開工補填",
      op_daily_queued: "今日開工數量已排入待送，連線後會自動送出，請不要再補填",
      op_daily_exists: "今天這道已經有今日開工紀錄，這次的數量沒有再記",
      op_daily_unconfirmed: "今日開工可能已送出，請稍等卡片底部更新；若 2 分鐘後仍顯示未開工再補填",
      op_daily_absent: "查過了，伺服器沒有這筆今日開工。按「重送今日開工」會用同一筆送出，不會重複",
      op_daily_retry: "暫時查不到伺服器，今日開工數量先存在這台平板，會自動再試；請不要補填",
      op_daily_already: "今天已有今日開工紀錄",
      op_daily_unreadable: "暫時查不到伺服器今天的紀錄，請稍後再送",
      op_daily_blocked_qty: "今日開工已排入待送（數量 {{qty}}），不用再填",
      op_cmd_stale: "畫面上的工單資料已經過時（這一道不在這台、道次變了或已結束），請重新整理畫面再按。",
      wall_t001: "總機台",
      wall_t002: "加工中",
      wall_t003: "空閒",
      wall_t004: "暫停",
      wall_t005: "維修／停用",
      wall_t006: "今日未開工",
      wall_t007: "今日未報工",
      wall_t008: "未收工（可能加班）",
      wall_t009: "有工單、今天沒開工",
      wall_t010: "08:30 起計算",
      wall_t011: "缺中午或收工報工",
      wall_t012: "缺中午報工",
      wall_t013: "13:00 起計算",
      wall_t014: "17:15–20:45 還沒收工",
      wall_t015: "只在 17:15–20:45 計算",
      wall_t016: "讀不到今日報工",
      wall_t017: "篩選中・再點一次恢復",
      wall_t018: "全部狀態",
      wall_t019: "可能延誤",
      wall_t020: "已延誤",
      wall_t021: "異常",
      wall_t022: "待品檢",
      wall_t023: "今日到期",
      wall_t024: "未排機",
      wall_t025: "未回報",
      wall_t026: "正常",
      wall_t027: "維修",
      wall_t028: "停用",
      wall_t029: "全部",
      wall_t030: "車床課",
      wall_t031: "銑床課",
      wall_t032: "未設定課別",
      wall_t033: "全部銑床",
      wall_t034: "單盤單工件",
      wall_t035: "多盤多工件",
      wall_t036: "車床",
      wall_t037: "銑床",
      wall_t038: "五軸",
      wall_t039: "鋸料",
      wall_t040: "機台",
      wall_t041: "臥式加工中心",
      wall_t042: "車床報工（A01–A05）",
      wall_t043: "銑床報工（B03–B07）",
      wall_t044: "監控",
      wall_t045: "排程",
      wall_t046: "待處理",
      wall_t047: "分析",
      wall_t048: "報工",
      wall_t049: "估價",
      wall_t050: "更多",
      wall_t051: "估時／估價",
      wall_t052: "G-code 與 3D",
      wall_t053: "工單",
      wall_t054: "建立與維護",
      wall_t055: "品檢",
      wall_t056: "待檢與判定",
      wall_t057: "管理",
      wall_t058: "更多設定",
      wall_t059: "未指定客戶",
      wall_t060: "製程路線尚未驗證",
      wall_t061: "待上傳",
      wall_t062: "同上版",
      wall_t063: "已上傳",
      wall_t064: "機台加工時間",
      wall_t065: "未填",
      wall_t066: "點這裡填",
      wall_t067: "點這裡修改",
      wall_t068: "基準差異",
      wall_t069: "還沒有比較",
      wall_t070: "以前填不到 2 次",
      wall_t071: "和以前一樣",
      wall_t072: "今日",
      wall_t073: "今日尚未開工",
      wall_t074: "含舊 MES",
      wall_t075: "每日達成",
      wall_t076: "每日估算",
      wall_t077: "尚未回報",
      wall_p01: "已上傳 {{v}}",
      wall_p02: "⚠ 慢 {{n}}%",
      wall_p03: "慢 {{n}}%",
      wall_p04: "快 {{n}}%",
      wall_p05: "以前 {{v}}／件",
      wall_p06: "逾期 +{{n}}",
      wall_p07: "今日已完工 {{t}}",
      wall_p08: "今日已開工 {{t}}・{{name}}",
      wall_p09: "今日已開工 {{t}}",
      wall_p10: "含舊 MES・待回寫 {{n}}",
      wall_x_fab: "+ 回報",
      wall_x_ai: "AI 客服",
      wall_x_tab_schedule: "排程",
      wall_x_nodata: "舊 MES 尚無資料",
      simple_report_preview_offline: "沒有網路，這筆還沒報進去，請再按一次。",
      op_notify_planner_suffix: "請通知生管。",
      offline_banner: "網路斷線，畫面資料可能不是最新",
      station_cmd_daily_tip: "這格只記錄，不會報工。機台上已加工、但上面「舊 MES 已報」較少的差額，請開工後按「報工」填機台顯示的這張單總數。",
      op_unit_piece: "件",
      op_sr_verdict_ok: "數量可以送出，按送出才會記錄。",
      op_sr_verdict_no: "這個數量目前不能送出；尚未記錄。",
      op_sr_title_ok: "預覽完成・尚未報工",
      op_sr_title_soft: "預覽需要明確確認",
      op_sr_title_blocked: "預覽被擋下",
      op_sr_title_invalid: "預覽資料不完整",
      op_sr_msg_invalid: "預覽資料不完整，無法確認數量能不能送；已擋下，沒有送出，請重新預覽。",
      op_sr_cond: "報工條件需確認",
      op_sr_title_rejected: "預覽未通過",
      op_sr_title_expired: "預覽已過期",
      op_sr_msg_reopen: "請重新預覽後再送。",
      op_cmd_legacy_no_number: "舊 MES 報工數字暫時讀不到",
      op_cmd_legacy_none: "最近一次同步裡，這一道還沒有舊 MES 報工數字",
      op_cmd_legacy_bridge: "開工中／停工中的狀態還沒有同步過來；按確認後工廠會再核對一次",
      op_cmd_legacy_step: "{{stamp}}顯示：舊 MES 這台掛的是這張單的第 {{step}} 道；按確認後工廠會再核對一次",
      op_cmd_legacy_output: "{{stamp}}顯示：舊 MES 已報 良品 {{good}}、不良 {{bad}}",
      op_cmd_legacy_last: "舊 MES 最後報工：{{time}}",
      op_cmd_stamp: "最近一次同步（{{at}}）",
      op_cmd_time_unknown: "時間不明",
      op_cmd_pending_title: "工廠處理中…",
      op_cmd_waiting_title: "等待工廠套用…",
      op_cmd_pending_text: "工廠已收到，正在核對舊 MES。請稍等，不要重按。",
      op_cmd_waiting_text: "已送出，等工廠接手。請稍等，不要重按。",
      op_cmd_done_start: "已開工",
      op_cmd_done_stop: "已停工",
      op_cmd_done_close: "已關站",
      op_cmd_done_claim_next: "已接下一道",
      op_cmd_done_other: "已套用",
      op_cmd_old_start: "舊 MES 已開工。",
      op_cmd_old_stop: "舊 MES 已停工。",
      op_cmd_old_close: "舊 MES 已關站。",
      op_cmd_net_uncertain: "網路不穩，還不知道有沒有送到。按「重送」會用同一筆指令，不會重複開工／停工。",
      op_cmd_login_expired: "登入已過期或沒有權限，請重新登入。",
      op_cmd_send_failed: "送出失敗，請稍後再試或找生管。",
      op_cmd_send_failed_prefix: "送出失敗：",
      op_pm_abnormal_note_ph: "例如：刀具磨耗偏快，已通知主管確認",
      op_report_type_aria: "回報類型",
      op_report_abnormal_btn: "回報異常",
      op_noon_no_cycle_baseline: "尚未建立 cycle time 基準，主管需用人工判斷是否加班。",
      op_start_photo_label: "開啟相機拍開工照片",
      op_unit_minute: "分",
      op_unit_second: "秒",
      op_unit_second_per_piece: "秒 / 件",
      // 紀錄查詢篩選
      history_filter_order: "工單",
      history_filter_order_hint: "輸入部分工單號",
      history_filter_machine: "機台",
      history_machine_all: "全部機台",
      history_filter_from: "起日",
      history_filter_to: "迄日",
      history_presets: "日期快捷",
      history_preset_today: "今天",
      history_preset_yesterday: "昨天",
      history_preset_last7: "近 7 天",
      history_clear: "清除篩選",
      history_search: "在結果中搜尋",
      history_search_hint: "品號、人員或關鍵字",
      history_note: "缺事件時間、寫入時間或操作員的舊資料會顯示「未提供」，不以推測值補齊。",
      history_tabs: "紀錄類型",
      history_tab_all: "全部",
      history_tab_production: "生產事件",
      history_tab_system: "系統操作",
      history_title_all: "全部紀錄",
      history_count: "符合 {{count}} 筆",
      history_count_capped: "超過 {{limit}} 筆",
      history_capped: "符合的紀錄太多，只顯示前 {{limit}} 筆（最新的）。請縮小日期或加條件。",
      history_scan_capped: "符合的工單太多，只比對了最新 {{limit}} 筆紀錄，更舊的沒有列出。請多打幾碼工單號或縮小日期。",
      history_system_note: "部分系統操作沒有記工單或機台，用這兩個條件時不會列出。",
      history_loading: "紀錄讀取中…",
      history_range_invalid: "起日不能晚於迄日，請重新選日期。",
      history_offline: "網路斷線，紀錄沒有讀到。請確認網路後按「重試」。",
      history_timeout: "讀取逾時，請按「重試」或縮小日期範圍。",
      history_failed: "紀錄讀取失敗，請按「重試」。",
      history_retry: "重試",
      history_empty_filtered: "目前篩選條件沒有紀錄。",
      history_empty_system: "目前沒有系統修改事件；不以生產摘要冒充稽核紀錄。",
      history_no_order: "找不到符合的工單，或不在你可以看的範圍。",
      history_export: "依篩選匯出",
      history_export_wait: "紀錄還沒讀好，請稍後再匯出",
      history_exported: "已依目前篩選匯出 {{count}} 筆",
      history_type_work_start: "開工",
      history_type_daily_start: "今日開工",
      history_type_report: "報工",
      history_type_afternoon: "下午盤點",
      history_type_finish: "完工",
      history_type_abnormal: "異常",
      history_type_pause: "暫停",
      history_type_abnormal_event: "異常事件",
      history_type_schedule_input: "標準工時更新",
      history_type_schedule_override: "主管修正工時",
      history_type_schedule_clear: "撤銷工時修正",
      history_type_schedule_hold: "排程停等",
      history_type_schedule_release: "解除排程停等",
      history_summary_report: "現場報工",
      history_qty_good: "良品",
      history_qty_bad: "不良",
      history_meta: "事件 {{event}} · 寫入 {{written}} · 現場 {{operator}} · 修改人 {{modifier}} · 來源 {{source}}",
      history_col_kind: "類型",
      history_col_type: "事件類別",
      history_col_order: "工單",
      history_col_part: "品號／工件",
      history_col_machine: "機台",
      history_col_title: "摘要",
      history_col_event: "事件時間",
      history_col_written: "系統寫入時間",
      history_col_operator: "現場操作員",
      history_col_modifier: "系統修改人",
      history_col_change: "修改前／後",
      history_col_reason: "原因",
      history_col_source: "資料來源",
      history_col_source_id: "來源編號",
      op_rej_replace_stopped_forbidden: "只有管理員或經理可以改掛已停機工單。",
      op_rej_replace_stopped_not_stopped: "機台必須先停機，才能改掛工單。",
      op_rej_replace_stopped_already_reported: "這張單已有報工，請先處理。",
      op_rej_order_mismatch: "舊 MES 這台現在不是這張工單（或不是這一道）。請找生管確認；App 不會幫你換單。",
      op_rej_station_not_set: "舊 MES 這台還沒設定工單，請找生管。",
      op_rej_operator_not_set: "舊 MES 這台還沒設定好作業員，請找生管。",
      op_rej_already_running: "舊 MES 這台已經是開工中，不用再開工。",
      op_rej_already_stopped: "舊 MES 這台已經是停工中（或還沒開工），不用再停工。",
      op_rej_rms_unavailable: "工廠的機台服務沒有回應，請找生管確認舊 MES 狀態。",
      op_rej_aps_sim_not_found: "舊 MES 找不到這張單的排程資料，請找生管。",
      op_rej_stale_command: "太久沒套用，舊 MES 沒動，請重按",
      op_rej_legacy_applied_late: "舊 MES 已經改了，但回報太晚；不要再按，請看機台電子紙或問生管核對",
      op_rej_need_paused: "這張單暫停中，請問生管",
      op_rej_operator_list_too_long: "這台的作業員名單太長，請生管先整理名單",
      op_rej_legacy_partial_write: "舊 MES 已經改了一部分，請看機台電子紙或問生管核對",
      op_rej_order_changed_during_apply: "套用時機台上的單剛好被換了，舊 MES 已經改了，請問生管核對",
      op_rej_manual_released: "主管已取消這筆；舊 MES 是否已改變不確定，請先看機台電子紙或問生管，再決定要不要重按",
      op_rej_expired: "超過 10 分鐘工廠都沒有接手，這次沒有生效（舊 MES 沒動）。要的話請重新按一次。",
      op_rej_outcome_unknown: "舊 MES 有沒有改不確定，請先看機台電子紙或問生管核對，再決定要不要重按",
      op_rej_internal_error: "工廠套用時出錯，舊 MES 有沒有改不確定，請先看機台電子紙或問生管核對，再決定要不要重按",
      op_rej_zero_reported: "這一道還沒有報工數量，不能完工關站；請先報工",
      op_rej_lock_timeout: "這次沒有關成（系統忙），可以再按一次",
      op_rej_still_running: "這筆仍在生產中，沒有關站；請先停工再試。",
      op_rej_already_closed: "這一道先前已經關站完成，不用再關。請重新整理畫面。",
      op_rej_admin_legacy_id_missing: "管理員帳號還沒對應舊 MES 工號，請找 Claude 設定",
      op_rej_admin_submit_disabled: "管理員開工／停工尚未開放",
      op_rej_admin_submit_disabled_pause: "管理員開工／暫停尚未開放",
      op_rej_already_stopped_pause: "舊 MES 這台已經是暫停中（或還沒開工），不用再暫停。",
      op_rej_still_running_pause: "這筆仍在生產中，沒有關站；請先暫停再試。",
      op_rejt_stale_command: "已作廢",
      op_rejt_manual_released: "主管已取消",
      op_rejt_legacy_applied_late: "舊 MES 已改（回報太晚）",
      op_rejt_legacy_partial_write: "舊 MES 已改一部分",
      op_rejt_order_changed_during_apply: "舊 MES 已改（單剛好被換）",
      op_rejt_outcome_unknown: "結果不確定",
      op_rejt_already_closed: "先前已關站",
      op_rej_untouched: "舊 MES 沒有套用這次指令。",
      op_rej_unknown_text: "沒有完成，舊 MES 狀態請核對",
      op_rejt_unknown: "結果待核對",
      op_rejt_expired: "已過期",
      op_rejt_close_confirm: "關站前請確認",
      op_rejt_no_start: "沒有開工",
      op_rejt_no_stop: "沒有停工",
      op_rejt_no_pause: "沒有暫停",
      op_rejt_no_close: "沒有關站",
      op_rejt_no_claim_next: "沒有接下一道",
      op_cmd_done_pause: "已暫停",
      op_cmd_old_pause: "舊 MES 已暫停。"
    },
    vi: {
      // _draft
      opnav_label: "Công cụ thường dùng",
      opnav_history: "Tra cứu lịch sử",
      opnav_tv: "TV xưởng",
      opnav_reports: "Phân tích vận hành",
      opnav_guide: "Hướng dẫn sử dụng",
      viewas_label: "Góc nhìn",
      viewas_admin: "Quản trị viên",
      viewas_planner: "Quản lý sản xuất",
      viewas_lathe: "Công nhân · Bộ phận tiện",
      viewas_mill: "Công nhân · Bộ phận phay",
      viewas_assembly: "Công nhân · Lắp ráp",
      viewas_banner: "Đang xem thử: {{view}} (chỉ xem, không gửi được)",
      viewas_exit: "Về quản trị viên",
      viewas_blocked: "Chế độ xem thử không gửi được",
      viewas_leave: "Đang xem thử, không rời trang được; hãy bấm “Về quản trị viên” trước",
      viewas_close_first: "Hãy đóng cửa sổ hoặc xóa số chưa gửi rồi mới đổi góc nhìn",
      viewas_waiting: "Đang xử lý dữ liệu; xong sẽ tự đổi góc nhìn",
      viewas_busy: "Còn dữ liệu chưa gửi xong hoặc đang chờ nhà máy; hãy đổi góc nhìn sau",
      viewas_load_failed: "Không đọc được dữ liệu, hãy thử lại sau",
      machine_add_card: "＋ Thêm máy",
      part_number: "Mã linh kiện",
      card_step_total_split: "Máy này {{machine}}・máy khác {{other}}", // _draft
      report_applied_success: "Báo công thành công: {{good}} hàng tốt",
      report_applied_success_with_defect: "Báo công thành công: {{good}} hàng tốt, {{fail}} hàng lỗi",
      missing_doc4_defer_message: "Công đoạn trước {{step}} (nhà cung cấp) chưa có phiếu thuê ngoài. Bấm “Báo công trước, báo kế hoạch bổ sung phiếu” để báo công như bình thường nhưng không tự động trừ vật liệu; bộ phận kế hoạch sẽ nhận danh sách cần bổ sung trong Factory.",
      missing_doc4_defer_confirm: "Báo công trước, báo kế hoạch bổ sung phiếu",
      missing_doc4_defer_cancel: "Hủy",
      over_previous_title: "Lần này báo nhiều hơn công đoạn trước {{count}} sản phẩm, vui lòng chọn lý do", over_previous_choose: "Lý do báo nhiều hơn", over_previous_f01: "F01 báo thiếu / báo trễ", over_previous_retest: "Kiểm tra lại trên cùng máy", over_previous_other: "Khác", over_previous_other_label: "Nhập lý do khác (ít nhất 4 ký tự)", over_previous_other_short: "Vui lòng chọn lý do; lý do khác phải có ít nhất 4 ký tự.", over_previous_submit: "Xác nhận và gửi",
      app_update_available: "Có phiên bản mới",
      app_update_button: "Cập nhật",
      // ⚠️ 草稿翻譯（越南文需人工校對）：2026-12-04 上方重新整理／最後更新時間（dataRefreshCore）新增字串。
      data_refresh_button: "Làm mới",
      data_refresh_running: "Đang cập nhật…",
      station_report_busy_feedback: "Đang xử lý, vui lòng chờ",
      data_refresh_busy: "Đang có cửa sổ mở hoặc dữ liệu đang xử lý; tạm chưa làm mới",
      data_refresh_failed: "Làm mới không thành công; vui lòng thử lại sau",
      data_refresh_last_updated: "Cập nhật lần cuối {{time}}",
      data_refresh_never: "Chưa cập nhật",
      data_refresh_auto_failed: "Tự động cập nhật thất bại, vui lòng nhấn Làm mới",
      admin_drawer_version: "Phiên bản {{version}}",
      outsource_receipt_question: "Công đoạn trước 〈{{step}}〉 thuê ngoài chưa nhận hàng. Đã về bao nhiêu sản phẩm?",
      outsource_receipt_material_question: "Đã nhận vật liệu từ công đoạn trước “{{step}}（{{vendor}}）” chưa?",
      outsource_receipt_material_question_qty: "Đã nhận {{qty}} sản phẩm vật liệu từ công đoạn trước “{{step}}（{{vendor}}）” chưa?",
      outsource_receipt_count_question: "Công đoạn trước “{{step}}（{{vendor}}）” thuê ngoài đã về bao nhiêu sản phẩm?",
      outsource_receipt_multi_step: "Có {{count}} công đoạn thuê ngoài liên tiếp; mỗi công đoạn sẽ nhận cùng số lượng này",
      outsource_receipt_received: "Đã nhận, gửi báo công",
      outsource_receipt_received_next: "Đã nhận, tiếp theo nhấn giữ để xác nhận",
      sticky_pick_missing: "Đơn đã chọn không còn, vui lòng chọn lại", // _draft
      sticky_pick_missing_detail: "Đơn đã chọn là {{order}} công đoạn {{step}}, có thể đã hoàn thành, đổi công đoạn hoặc tạm dừng. Hãy chọn một đơn bên dưới rồi mới báo cáo.", // _draft
      sticky_pick_unread: "Chưa đọc được danh sách đơn, vui lòng chờ hoặc tải lại", // _draft
      card_process_read_warning: "Không đọc được công đoạn mới nhất. Tạm thời đừng bắt đầu hoặc báo công; hệ thống sẽ tự đọc lại sau.", // _draft
      sticky_pick_choose: "Chọn đơn này", // _draft
      sticky_pick_first: "Máy này có {{count}} đơn, hãy chọn đơn đang làm", // _draft
      sticky_pick_other_reported: "{{order}} được chọn lúc {{at}}, sau đó {{other}} đã có báo công. Hiện đang làm đơn nào?", // _draft
      sticky_pick_other_started: "{{order}} được chọn lúc {{at}}, sau đó {{other}} đã bắt đầu. Hiện đang làm đơn nào?", // _draft
      sticky_pick_queue_changed: "{{order}} được chọn lúc {{at}}, kế hoạch đã xếp {{other}} lên đầu. Hiện đang làm đơn nào?", // _draft
      sticky_pick_new_day: "{{order}} được chọn lúc {{at}}, đã sang ngày mới. Hôm nay làm đơn nào?", // _draft
      sticky_pick_rule: "Chưa chọn thì chưa thể báo công, bắt đầu, dừng hoặc hoàn thành.", // _draft
      sticky_pick_checking: "Đang kiểm tra máy này làm đơn nào, vui lòng chờ", // _draft
      sticky_pick_block: "{{machine}} chưa chọn đơn đang làm nên chưa gửi. Hãy chọn một đơn trên thẻ máy.", // _draft
      sticky_pick_report_changed: "Máy này đã đổi sang đơn khác ({{order}}), báo công này chưa gửi. Hãy đóng và mở lại từ thẻ máy.", // _draft
      sticky_pick_command_changed: "Máy này đã đổi sang đơn khác nên chưa gửi. Hãy đóng và bấm lại từ thẻ máy.", // _draft
      sticky_pick_batch: "Hãy chọn đơn đang làm", // _draft
      sticky_pick_note: "Đơn đã chọn được giữ trên máy tính bảng này; khi đơn khác có báo công mới, kế hoạch đổi thứ tự hoặc sang ngày mới, bạn sẽ được hỏi lại.", // _draft
      sticky_pick_other_user: "Đơn này do người đăng nhập trước chọn; nếu làm đơn khác, hãy chuyển ở bên dưới.", // _draft
      sticky_pick_expired: "Cần xác nhận lại lệnh đã chọn", // _draft
      sticky_pick_expired_activity: "Lệnh này được chọn ngày {{date}}; sau đó {{order}} đã khởi công hoặc báo công. Hiện đang làm lệnh nào?", // _draft
      sticky_pick_expired_schedule: "Lệnh này được chọn ngày {{date}}; điều độ đã đổi lệnh đầu tiên. Hiện đang làm lệnh nào?", // _draft
      sticky_pick_expired_day: "Lệnh này được chọn ngày {{date}}; đã sang ngày làm việc mới. Hiện đang làm lệnh nào?", // _draft
      report_sheet_left_not_sent: "Lần báo của {{machine}}, đơn {{order}} chưa được gửi; hãy quay lại {{machine}} và bấm gửi lại.", // _draft
      report_entry_changed_resend: "Số đã được sửa; hãy kiểm tra lại rồi gửi.", // _draft
      outsource_receipt_preview_title: "Chỉ xem trước, chưa gửi",
      outsource_receipt_preview_note: "Khi gửi sẽ đồng thời nhận {{qty}} sản phẩm (sẽ hỏi bạn đã nhận chưa).",
      outsource_receipt_preview_note_count: "Khi gửi sẽ hỏi số lượng thực tế đã về, rồi đồng thời nhận hàng.",
      outsource_receipt_stale: "Phiếu thuê ngoài vừa được người khác thay đổi; vui lòng xem trước lại",
      outsource_receipt_previous_step: "công đoạn trước",
      outsource_receipt_doc4: "Phiếu thuê ngoài: {{numbers}}",
      outsource_receipt_quantity: "Số lượng thực tế đã về",
      outsource_receipt_note: "Nhập số lượng thực tế đã về; hệ thống sẽ nhận hàng trước rồi mới báo công",
      outsource_receipt_confirm: "Xác nhận nhận hàng và báo công",
      outsource_receipt_range: "Vui lòng nhập từ 1 đến {{max}} sản phẩm.",
      outsource_receipt_cancelled: "Đã hủy; lần này chưa nhận hàng hộ và chưa báo công.",
      outsource_receipt_not_expected: "Trạng thái đã cập nhật, không cần nhận hàng hộ; hệ thống sẽ gửi lại báo công.",
      report_limit_available_station: "Hiện có thể báo tối đa {{available}} sản phẩm (công đoạn trước {{station}} đã báo {{reported}} sản phẩm)", report_limit_wait_station: "Chỉ có thể báo sau khi {{station}} báo công", report_limit_available_outsource: "Hiện có thể báo tối đa {{available}} sản phẩm (công đoạn gia công ngoài {{step}} đã nhận {{reported}} sản phẩm)", report_limit_wait_outsource: "Chỉ có thể báo sau khi đã nhận hàng gia công ngoài",
      report_first_step_overrun: "Lần này nhiều hơn số lượng trên phiếu {{n}} sản phẩm (phiếu {{order}} sản phẩm). Công đoạn đầu tiên không giới hạn số lượng, có thể gửi luôn.",
      simple_report_baseline_line: "Lần này thêm {{added}} cái (máy này, đơn này đã báo {{from}} → {{to}} cái)", own_baseline_unavailable: "Không đọc được số đã báo của máy {{machine}} cho đơn này, tạm thời chưa báo được. Vui lòng tải lại sau, nếu vẫn không được hãy báo bộ phận kế hoạch", own_baseline_other_machine: "Máy {{machine}} chưa có dữ liệu của đơn này ({{other}} đã báo {{done}} cái). Vui lòng chờ 1-2 phút rồi tải lại; nếu vẫn không được hãy báo bộ phận kế hoạch, đừng báo công", simple_report_summary: "Lần này báo: {{process}} (công đoạn {{step}}) · Đã báo {{reported}}", simple_report_summary_nostep: "Lần này báo: {{process}} · Đã báo {{reported}}", simple_report_summary_fail: "Lần này báo: {{process}} (công đoạn {{step}}) · Đã báo {{reported}} (gồm {{fail}} hàng lỗi)", simple_report_summary_nostep_fail: "Lần này báo: {{process}} · Đã báo {{reported}} (gồm {{fail}} hàng lỗi)", simple_report_flow_open: "▸Quy trình", simple_report_flow_close: "▾Quy trình", simple_report_total_label: "Tổng số hiện tại trên máy (phiếu này)", simple_report_total_label_defect: "Tổng số hiện tại trên máy (phiếu này, gồm hàng lỗi)", simple_report_defect_qty: "Lần này bao nhiêu hàng lỗi", simple_report_reason: "Lý do", simple_report_old_order_note: "Hãy ghi một câu lý do báo phiếu này", simple_report_hint: "Lần này hàng tốt {{good}}, hàng lỗi {{bad}}", simple_report_hint_waiting: "Nhập số trên máy, ở đây sẽ hiện số hàng tốt lần này", simple_report_hint_invalid: "Số trên máy không đúng; hãy kiểm tra đây là số của phiếu này", simple_report_operator: "Người báo: ", simple_report_operator_starter: " (người bắt đầu)", simple_report_operator_none: "Chưa chọn người báo", simple_report_change_operator: "Đổi người", simple_report_change_operator_done: "Thu gọn", simple_report_waiting: "Nhà máy đang tính… {{seconds}} giây", simple_report_sending: "Đang gửi, vui lòng chờ…", simple_report_sending_button: "Đang gửi…", simple_report_resubmit: "Gửi lại", simple_report_fix_qty: "Sửa số lượng", simple_report_ack_submit: "Đã kiểm tra đúng, gửi", simple_report_cancelled: "Đã hủy, chưa nhận hàng và chưa báo công.", simple_report_timeout: "Nhà máy không phản hồi, hãy bấm gửi lại.", simple_report_unconfirmed: "Chưa xác nhận lần trước đã báo được chưa; đừng gửi lại, hãy báo quản lý.", simple_report_done: "Lần trước đã báo công xong.", simple_report_tech: "Chi tiết kỹ thuật", simple_block_qty_exceeds: "Số lượng lần này nhiều hơn số được báo; hãy kiểm tra số trên máy là của phiếu này.", simple_block_qty_max: "Công đoạn này chỉ báo được tối đa {{n}} sản phẩm (đang nhập {{entered}} sản phẩm). Hãy sửa thành {{n}} trở xuống rồi gửi; nếu trên máy thật sự làm nhiều hơn, hãy báo bộ phận kế hoạch.", simple_block_stock_short: "Không đủ phôi trong kho nên chưa báo được; hãy báo bộ phận kế hoạch.", simple_block_not_started: "Máy này chưa bắt đầu; hãy bấm bắt đầu rồi mới báo công.", simple_block_closed: "Công đoạn này đã kết thúc, không báo thêm được; hãy báo bộ phận kế hoạch.", simple_block_data: "Dữ liệu của lệnh sản xuất này có vấn đề nên hệ thống đã chặn, bấm lại cũng không báo được. Hãy báo bộ phận kế hoạch xử lý.", simple_block_changed: "Phiếu vừa thay đổi; hãy bấm gửi lại.", simple_block_reason_required: "Khi có hàng lỗi, hãy chọn lý do lỗi.", simple_block_note_required: "Hãy ghi một câu lý do rồi gửi.", simple_block_qty_invalid: "Số lượng không đúng; hãy kiểm tra số trên máy.", simple_block_disabled: "Máy này hiện không báo công bằng máy tính bảng được; hãy báo quản lý.", simple_block_receipt: "Công đoạn thuê ngoài trước chưa nhận hàng nên chưa báo được; hãy báo bộ phận kế hoạch.", simple_block_unavailable: "Báo công bằng máy tính bảng tạm thời không dùng được; hãy báo quản lý.", simple_block_generic: "Lần này chưa báo được; hãy báo quản lý.", simple_soft_old_order: "Mã hàng này đã có phiếu mới hơn. Nếu chắc chắn báo phiếu này, hãy ghi lý do rồi bấm gửi.", simple_soft_high_fail: "Lần này hàng lỗi nhiều; nếu số đúng hãy bấm gửi lại.", simple_soft_exceeds_order: "Lần này vượt số lượng phiếu; nếu số đúng hãy bấm gửi lại.", simple_soft_duplicate: "Số này giống lần vừa báo; nếu chắc là làm mới hãy bấm gửi lại.", simple_soft_auto_pull: "Lần này sẽ tự động lĩnh phôi trước; nếu số đúng hãy bấm gửi lại.", simple_soft_receipt: "Công đoạn thuê ngoài trước chưa xác nhận nhận hàng; nếu số đúng hãy bấm gửi lại.", simple_soft_generic: "Hãy kiểm tra số đúng rồi bấm gửi lại.",
      batch_total_label: "Tổng số hiện tại trên máy", batch_added_qty: "Lần này tăng +{{quantity}} sản phẩm", batch_added_split: "Lần này {{good}} hàng tốt, {{fail}} hàng lỗi", batch_added_waiting: "Nhập số để xem lượng tăng lần này", batch_total_below_reported: "Tổng số không được nhỏ hơn {{reported}} sản phẩm đã báo", batch_defect_toggle: "Có hàng lỗi", batch_technical_details: "Thông tin kỹ thuật", batch_submit_all: "Gửi tất cả một lần", batch_submit_all_count: "Gửi tất cả một lần ({{count}} máy)", batch_report_hint: "Chỉ cần nhập <strong>số hiện tại trên máy</strong>; hệ thống tự tính lượng tăng. Nếu có hàng lỗi, hãy chọn “Có hàng lỗi”. Hoàn tất công việc trên thẻ máy.",
      start_backfill_confirm: "Máy hiển thị {{machine}} sản phẩm, hệ thống chỉ ghi {{reported}}. Khi xác nhận bắt đầu, hệ thống sẽ báo bù {{gap}} sản phẩm (tính cho ca trước chưa báo)",
      start_backfill_button: "Xác nhận bắt đầu và báo bù {{gap}}",
      start_backfill_edit: "Quay lại sửa số lượng",
      start_backfill_unavailable: "Tạm thời không thể đối chiếu tổng số đã báo của công đoạn này; lần này chỉ bắt đầu, không tự động báo bù. Hãy dùng nút báo sản lượng.", /* _draft */
      start_qty_prefilled: "Đã điền sẵn {{reported}} cái hệ thống đã báo (gồm hàng lỗi). Nếu giống trên máy thì xác nhận, khác thì sửa", // _draft
      start_qty_less_warning: "Số trên máy thấp hơn hệ thống; hãy xác nhận đây là số của đúng phiếu này",
      start_backfill_rejected: "Lệnh bắt đầu không được áp dụng nên chưa báo bù; hãy dùng nút báo sản lượng.",
      start_backfill_blocked: "Báo bù khi bắt đầu bị hệ thống chặn, đã hủy báo bù tự động; hãy bấm nút báo sản lượng và làm theo hướng dẫn trên màn hình.", /* _draft */
      start_backfill_failed: "Đã bắt đầu nhưng chưa hoàn tất báo bù; hãy báo sản lượng và báo quản lý.", /* _draft */
      start_backfill_success: "{{machine}} đã báo bù {{quantity}} sản phẩm", /* _draft */
      start_reject_station_not_set: "Máy này chưa được gán phiếu, hãy nhờ quản lý sản xuất cài đặt trên Factory rồi mới bấm Bắt đầu.", /* _draft */
      start_reject_generic: "{{title}}: {{reason}}", /* _draft */
      start_reject_detail: "Nhà máy ghi chú: {{detail}}", /* _draft */
      hmc_pallet_report_title_draft: "Báo cáo sản lượng nhiều pallet", /* _draft */
      hmc_pallet_report_hint_draft: "Nhập lũy kế trong ngày cho từng pallet và từng chi tiết; hệ thống chỉ gửi phần tăng thêm.", /* _draft */
      hmc_pallet_report_submit_draft: "Gửi báo cáo theo từng pallet", /* _draft */
      hmc_pallet_report_noon_draft: "Báo cáo buổi trưa (không tháo pallet)", /* _draft */
      hmc_pallet_report_finish_all_draft: "Hoàn tất toàn bộ và đổi chuyền", /* _draft */
      hmc_pallet_report_finish_partial_draft: "Hoàn tất một phần và đổi chuyền", /* _draft */
      takeover_stop_title: "Xác nhận dừng máy", takeover_stop_qty_question_total: "Tổng số hàng tốt hiện tại của công đoạn này (bao gồm {{done}} cái đã báo)", takeover_good_qty_total: "Hàng tốt (tổng hiện tại của công đoạn)", takeover_machine_total: "Tổng số hiện trên máy (đơn này, gồm hàng lỗi)", takeover_this_fail_qty: "Lần này bao nhiêu hàng lỗi", takeover_stop_qty_question_machine: "Nhập tổng số hiện trên máy của đơn này (hệ thống đã báo {{done}} cái, gồm hàng lỗi)", takeover_fail_qty_total: "Hàng lỗi (tổng hiện tại của công đoạn)", takeover_fail_qty_unreported: "Hàng lỗi (số chưa báo)", takeover_stop_add_qty: "Lần này sẽ thêm: {{good}} hàng tốt, {{fail}} hàng lỗi", takeover_stop_add_qty_waiting: "Sau khi nhập số lượng sẽ hiển thị số được thêm lần này", takeover_stop_total_less_than_done: "Tổng số không được nhỏ hơn {{done}} cái đã báo", takeover_stop_fail_total_less_than_done: "Tổng hàng lỗi không được nhỏ hơn {{done}} cái đã báo", takeover_stop_progress_unavailable: "Không đọc được tiến độ mới nhất của công đoạn này. Vui lòng tải lại rồi thử lại", takeover_stop_report_pending: "Báo cáo vừa gửi vẫn đang được xử lý. Vui lòng chờ rồi mới dừng máy", takeover_stop_dup_question: "Số lượng này giống với lần vừa báo, có chắc là làm thêm riêng không?", takeover_stop_dup_confirm: "Xác nhận gửi", takeover_stop_dup_edit: "Sửa số lượng", takeover_stop_ack_question: "{{reason}} Chỉ xác nhận dừng máy khi số lượng đúng.", takeover_stop_ack_confirm: "Số lượng đúng, xác nhận dừng", takeover_stop_ack_edit: "Quay lại sửa số lượng", takeover_stop_dup_ack_unsupported: "Máy chủ chưa nhận được \"Xác nhận gửi\", vui lòng bấm \"Sửa số lượng\" để nhập lại (không có thì điền 0) hoặc báo bộ phận kế hoạch", takeover_stop_ack_unsupported: "Đám mây chưa được cập nhật nên chưa thể xác nhận dừng máy. Hãy quay lại sửa số lượng hoặc báo bộ phận kế hoạch; đừng bấm xác nhận liên tục.", /* _draft */
      takeover_stop_total_below_baseline: "Số trên máy nhỏ hơn số của hệ thống; hãy kiểm tra đây có đúng là số của lệnh này không", takeover_stop_fail_done_unknown: "Tạm thời chưa đối chiếu được số hàng lỗi đã báo; hãy thử lại sau", takeover_stop_fail_exceeds_added: "Số hàng lỗi lớn hơn số sản phẩm tăng thêm lần này; hãy kiểm tra", /* _draft */
      takeover_good_qty: "Hàng tốt", takeover_fail_qty: "Hàng lỗi", takeover_reason: "Lý do dừng", takeover_allow_question: "Cho phép máy khác tiếp nhận?", takeover_missing_required: "Vui lòng hoàn tất các mục bắt buộc được đánh dấu đỏ", start_qty_gap_warning: "Máy hiển thị {{machine}} sản phẩm, hệ thống chỉ ghi {{reported}}, còn {{gap}} sản phẩm chưa báo; nhập tổng số khi dừng hoặc hoàn tất sẽ tự động bù", overtime_continue_question: "Sau {{shiftEnd}} có tiếp tục gia công không?", overtime_start_question: "Xác nhận giờ bắt đầu tăng ca (HH:MM)", overtime_time_invalid: "Giờ bắt đầu tăng ca không hợp lệ, vui lòng dùng HH:MM", /* _draft */
      takeover_must_tap: "Vui lòng tự chọn Có hoặc Không", takeover_note: "Ghi chú", takeover_confirm_stop: "Xác nhận dừng", takeover_stop_sent: "Đã gửi lệnh dừng", takeover_stop_waiting: "Đã gửi, đang chờ nhà máy xác nhận",
      takeover_new_order: "Mở đơn hàng mới", takeover_old_order: "Tiếp nhận lệnh cũ", takeover_new_order_help: "Chọn đơn hàng mới trong danh sách chờ.", takeover_continue_new: "Tiếp tục mở đơn mới",
      takeover_step: "Công đoạn {{step}}", takeover_done_remaining: "Đã làm {{done}}／còn {{remaining}}", takeover_take: "Tiếp nhận", takeover_idle_action: "Tiếp nhận lệnh đã dừng", takeover_none: "Hiện không có lệnh đã dừng có thể tiếp nhận", /* _draft */
      takeover_sending: "Đang gửi…", takeover_sent: "Đã gửi, đang chờ nhà máy xác nhận", takeover_send_failed: "Gửi thất bại, vui lòng thử lại", takeover_stop_report_rejected_generic: "Dừng máy chưa thành công, số lượng chưa được gửi. Vui lòng tải lại rồi thử lại; nếu vẫn lỗi hãy báo bộ phận kế hoạch", /* _draft */
      takeover_reject_stale: "Phiếu dừng máy này đã hết hiệu lực. Hãy tải lại và chọn phiếu khác", takeover_reject_revoked: "Máy ban đầu đã hoàn thành, không thể tiếp quản nữa", takeover_reject_takeover_not_allowed: "Phiếu dừng máy này không cho phép máy khác tiếp quản", /* _draft */
      yes: "Có", no: "Không", cancel: "Hủy", loading: "Đang tải…",
      takeover_confirm_message: "Tiếp nhận {{order}}, công đoạn {{step}} từ {{source}}; {{source}} đã làm {{done}}, {{target}} tiếp tục {{remaining}} còn lại. Xác nhận tiếp nhận?",
      takeover_taken_notice: "{{order}} đã được {{machine}} tiếp nhận ({{who}}, {{time}})",
      language_label: "Ngôn ngữ",
      language_zh_hant: "繁中",
      language_vi: "Tiếng Việt",
      wrong_order_hint_title: "Có thể đây không phải lệnh cần làm lúc này", // _draft
      wrong_order_hint_progress: "Cả công đoạn đã báo {{done}} / {{total}}, còn {{remaining}} sản phẩm", // _draft
      wrong_order_hint_over: "Cả công đoạn đã vượt {{count}} sản phẩm", // _draft
      wrong_order_hint_has_new: "Có lệnh mới cùng mã hàng, cùng công đoạn và máy này có thể làm.", // _draft
      wrong_order_hint_no_new: "Lệnh này đã lâu chưa báo công. Vui lòng kiểm tra có chọn nhầm không.", // _draft
      wrong_order_hint_switch: "Chuyển sang lệnh mới", // _draft
      wrong_order_hint_reselect: "Quay lại chọn", // _draft
      wrong_order_confirming: "Đang xác nhận", // _draft
      wrong_order_changed_not_sent: "Tình trạng lệnh vừa thay đổi nên chưa gửi. Vui lòng kiểm tra rồi bấm lại.", // _draft
      wrong_order_hint_keep: "Vẫn làm lệnh này", // _draft
      wrong_order_hint_note: "Chỉ đổi lựa chọn; không tự khởi công, báo công hay sửa lệnh cũ.", // _draft
      login_title: "Đăng nhập hợp nhất MachTile",
      login_checking: "Đang kiểm tra trạng thái đăng nhập…",
      login_redirect_hint: "Nếu đã đăng nhập, bạn sẽ vào thẳng hệ thống; nếu chưa, hệ thống sẽ chuyển đến trang đăng nhập.",
      login_production_environment: "Môi trường chính thức MachTile",
      login_config_missing_title: "Chưa thiết lập kết nối",
      login_config_missing_body: "Chế độ strict cần Supabase URL và anon key. Vui lòng kiểm tra config.js.",
      login_incomplete_title: "Đăng nhập chưa hoàn tất",
      login_incomplete_body: "Vui lòng quay lại trung tâm đăng nhập chung; hệ thống không dùng hoặc lưu mật khẩu khác.",
      login_use_sso: "Đăng nhập chung MachTile",
      login_use_password_fallback: "Dùng tài khoản và mật khẩu dự phòng",
      login_required_title: "Vui lòng đăng nhập",
      login_required_body: "Mọi thao tác đọc và ghi đều cần tài khoản (kế hoạch, quản lý hoặc tài khoản dùng chung tại trạm).",
      login_account_label: "Tài khoản (mã nhân viên hoặc Email)",
      login_password_label: "Mật khẩu",
      login_remember_device: "Ghi nhớ thiết bị này 7 ngày",
      login_remember_device_hint: "Chỉ dùng trên máy cá nhân; không chọn trên máy dùng chung tại xưởng.",
      login_signing_in: "Đang đăng nhập…",
      login_submit: "Đăng nhập",
      login_success: "Đăng nhập thành công",
      login_failed: "Đăng nhập thất bại, vui lòng thử lại.",
      login_http_failed: "Đăng nhập thất bại (HTTP {{status}})", // _draft
      login_invalid_credentials: "Tài khoản hoặc mật khẩu không đúng", // _draft
      login_email_not_confirmed: "Tài khoản chưa được xác minh; vui lòng liên hệ quản lý.", // _draft
      login_user_banned: "Tài khoản này đã bị vô hiệu hóa; vui lòng liên hệ quản lý.", // _draft
      login_rate_limited: "Đã thử quá nhiều lần; vui lòng thử lại sau.", // _draft
      login_network_error: "Không thể kết nối mạng; hãy kiểm tra kết nối rồi thử lại.", // _draft
      login_unknown_error: "Đăng nhập thất bại (mã {{code}})", // _draft
      login_session_expired: "Phiên đăng nhập đã hết hạn; vui lòng đăng nhập lại.", // _draft
      login_sso_access_denied: "Đã hủy cấp quyền đăng nhập; bạn chưa đăng nhập MachTile.", // _draft
      login_sso_state_mismatch: "Mã xác minh đăng nhập không khớp; quy trình đã dừng an toàn. Vui lòng đăng nhập lại.", // _draft
      login_sso_expired: "Quy trình đăng nhập đã hết thời gian; vui lòng đăng nhập lại.", // _draft
      login_sso_missing: "Không tìm thấy dữ liệu xác minh đăng nhập; vui lòng đăng nhập lại.", // _draft
      login_sso_malformed: "Dữ liệu xác minh đăng nhập không đúng định dạng; quy trình đã dừng an toàn.", // _draft
      login_sso_exchange_failed: "Tạm thời không thể hoàn tất đăng nhập tập trung; vui lòng thử lại sau.", // _draft
      login_sso_exchange_timeout: "Đăng nhập tập trung đã hết thời gian chờ; vui lòng đăng nhập lại.", // _draft
      login_sso_incomplete: "Đăng nhập tập trung chưa hoàn tất; vui lòng đăng nhập lại.", // _draft
      login_system_access_denied: "Tài khoản này chưa được cấp quyền sử dụng hệ thống; vui lòng liên hệ quản lý.", // _draft
      login_show_password: "Hiện mật khẩu", // _draft
      login_hide_password: "Ẩn mật khẩu", // _draft
      login_connection_not_configured: "Chưa thiết lập thông số kết nối Supabase nên không thể đăng nhập.", // _draft
      login_credentials_required: "Vui lòng nhập tài khoản và mật khẩu.", // _draft
      login_sso_connecting: "Đang kết nối đăng nhập hợp nhất…", // _draft
      login_sso_progress_hint: "Sau khi xác minh, hệ thống sẽ tự động quay lại {{product}}; vui lòng không bấm lại hoặc tải lại trang.", // _draft
      login_sso_handoff_complete: "Đăng nhập hoàn tất, vui lòng quay lại MachTile App", // _draft
      login_sso_handoff_close_hint: "Bạn có thể đóng cửa sổ này (dấu ✕ ở góc trên bên trái) rồi quay lại MachTile App trên màn hình chính để tiếp tục.", // _draft
      login_sso_handoff_stay: "Tiếp tục sử dụng trong cửa sổ này", // _draft
      login_sso_handoff_delivered: "Đã chuyển sang MachTile App; bạn có thể đóng cửa sổ này", // _draft
      login_sso_handoff_already_used: "Lần đăng nhập này đã được chuyển sang MachTile App; nếu muốn dùng tại đây, vui lòng đăng nhập lại.", // _draft
      login_sso_waiting: "Đang chờ đăng nhập hoàn tất…", // _draft
      login_sso_waiting_hint: "Sau khi hoàn tất ở trang đăng nhập, hãy đóng cửa sổ đăng nhập và quay lại đây; hệ thống sẽ tự động đăng nhập.", // _draft
      login_sso_retry: "Mở lại đăng nhập hợp nhất", // _draft
      login_sso_redirecting: "Đang chuyển đến đăng nhập hợp nhất…", // _draft
      login_sso_verifying: "Đang xác minh danh tính đăng nhập…", // _draft
      session_account_menu: "Trình đơn tài khoản", // _draft
      session_install_app: "Cài đặt App", // _draft
      session_signed_in: "Đã đăng nhập", // _draft
      feedback_department_access_submit_failed: "Không thể xác nhận quyền bộ phận nên chưa gửi; biểu mẫu đã được giữ lại, vui lòng thử lại.", // _draft
      feedback_machine_list_load_failed_disabled: "Không tải được danh sách máy; thao tác máy đã bị tắt, vui lòng làm mới.", // _draft
      feedback_process_route_stale: "Quy trình chưa được xác minh, vui lòng làm mới.", // _draft
      feedback_process_route_load_failed: "Không tải được quy trình; dữ liệu cũ không được hiển thị, vui lòng làm mới.", // _draft
      feedback_preplan_success: "Đã xếp trước trạm tiếp theo (không ghi vào MES cũ)", // _draft
      feedback_preplan_refresh_failed: "Đã xếp trước nhưng cập nhật màn hình thất bại; vui lòng làm mới để xác nhận, không gửi lại.", // _draft
      feedback_preplan_failed: "Chưa xếp trước xong: {{error}}. Tải lại để xác nhận phân công hiện tại.", // _draft
      feedback_retry: "Vui lòng thử lại", // _draft
      feedback_schedule_updated: "Đã cập nhật lịch", // _draft
      feedback_schedule_update_failed_detail: "Cập nhật lịch thất bại: {{error}}", // _draft
      feedback_station_network_checking: "Mạng bị ngắt khi gửi lần trước, đang kiểm tra đã nhận được chưa", // _draft
      feedback_resend_same: "Gửi lại cùng lệnh", // _draft
      feedback_sending: "Đang gửi…", // _draft
      feedback_resend: "Gửi lại", // _draft
      feedback_not_this_order: "Không phải lệnh này", // _draft
      feedback_previous_submit_uncertain: "Mạng bị ngắt khi gửi lần trước nên chưa biết đã nhận được chưa. Nhấn “Gửi lại” sẽ dùng cùng lệnh và không tạo bản trùng.", // _draft
      feedback_command_not_returned: "Máy chủ không trả về lệnh này; kết quả chưa được xác nhận", // _draft
      feedback_command_poll_timeout: "Hiện chưa tìm thấy lệnh này (đã chờ 30 giây và kiểm tra 3 lần). Có thể nhấn “Gửi lại”; hệ thống sẽ dùng cùng lệnh và không tạo bản trùng.", // _draft
      feedback_outbox_failed: "Gửi thất bại {{count}} mục, nhấn để thử lại", // _draft
      feedback_reported_quantity_changed: "Số lượng đã báo đã thay đổi, vui lòng xem trước lại rồi gửi", // _draft
      tablet_station_available: "Có thể sử dụng", // _draft
      tablet_station_disabled: "Chưa bật", // _draft
      tablet_station_processing: "Đang gia công", // _draft
      tablet_station_pending: "Chờ xử lý", // _draft
      tablet_station_demo_cnc: "Trạm CNC hiện dùng để thử nghiệm", // _draft
      tablet_station_empty: "Hiện không có trạm mẫu khả dụng.", // _draft
      tablet_work_planned: "Số lượng kế hoạch", // _draft
      tablet_work_completed: "Đã hoàn thành", // _draft
      tablet_work_remaining: "Còn lại", // _draft
      tablet_work_defect: "Lỗi", // _draft
      tablet_work_due: "Hạn giao {{date}}", // _draft
      tablet_work_view_detail: "Xem chi tiết lệnh sản xuất", // _draft
      session_switch_system: "Chuyển hệ thống", // _draft
      session_logout: "Đăng xuất", // _draft
      session_logging_out: "Đang đăng xuất...", // _draft
      monitor_title: "Trạng thái máy theo thời gian thực",
      field_report: "Báo cáo tại hiện trường",
      batch_department_denied: "Tài khoản này không có quyền báo cáo cho bộ phận này", // _draft
      report: "Báo cáo",
      start_work: "Bắt đầu",
      overtime_start_work: "Bắt đầu tăng ca",
      pending_claim_start_label: "Đang xử lý nhận việc; chỉ bắt đầu sau khi nhà máy xác nhận (khoảng 1 phút)", // _draft
      pending_claim_reject_text: "Nhà máy vẫn đang xử lý nhận việc; vui lòng chờ rồi bấm bắt đầu lại", // _draft
      pending_claim_stale_hint: "Lệnh vẫn chưa được áp dụng; vui lòng nhờ điều độ xác nhận. Bạn có thể thử bắt đầu lại.", // _draft
      pending_claim_slow_hint: "Vẫn đang chờ nhà máy xác nhận; vui lòng bấm làm mới hoặc nhờ điều độ", // _draft
      process_route_unavailable: "Không đọc được tuyến công đoạn; hệ thống sẽ tự thử lại sau", // _draft
      card_qty_syncing: "Vừa báo công, đang đồng bộ",
      card_qty_sync_slow: "Đồng bộ chậm, vui lòng tải lại sau",
      start_unconfirmed_retry: "Lần mở máy trước chưa được xác nhận, vui lòng kiểm tra rồi bấm lại",
      stop_work: "Dừng máy",
      stop_work_pause: "Tạm dừng", takeover_stop_title_pause: "Xác nhận tạm dừng", takeover_confirm_stop_pause: "Xác nhận tạm dừng",
      batch_command_title: "Bắt đầu / dừng hàng loạt", // _draft
      batch_start: "Bắt đầu hàng loạt", // _draft
      batch_stop: "Dừng hàng loạt", // _draft
      batch_command_none: "Vui lòng chọn ít nhất một máy có thể thao tác", // _draft
      batch_command_no_orders: "Hiện không có lệnh sản xuất có thể thao tác trong bộ phận này", // _draft
      batch_command_sending: "Đang gửi lần lượt…", // _draft
      dispatch_command_pending_confirm: "Máy này có một lệnh đang chờ xác nhận; vui lòng xử lý lệnh đó trước.", // _draft
      station_cmd_start_title: "Bắt đầu MES cũ (sẽ hiện thẻ xác nhận)", station_cmd_stop_title: "Dừng MES cũ (sẽ hiện thẻ xác nhận)", station_cmd_legacy_mes: "MES cũ", // _draft
      station_cmd_machine: "Máy", station_cmd_order_no: "Mã lệnh sản xuất", station_cmd_part: "Mã hàng / tên hàng", station_cmd_step_process: "Công đoạn / quy trình", station_cmd_step: "Công đoạn", // _draft
      station_cmd_legacy_status: "Tình trạng MES cũ hiện tại (chỉ để tham khảo)", station_cmd_other_orders_confirm: "; hãy xác nhận bạn đang làm đúng phiếu ở trên.", // _draft
      station_cmd_factory_detail: "Nhà máy ghi chú: ", station_cmd_code: "Mã", // _draft
      batch_command_wait_confirm: "Đang chờ xác nhận (có thể gửi lại cùng lệnh)", batch_command_waiting: "Lệnh đang chờ", batch_command_missing_manufacture: "Thiếu ManufactureII Id", // _draft
      batch_command_service_unavailable: "Dịch vụ bắt đầu / dừng hiện không khả dụng", batch_command_not_operator: "Tài khoản này không được thao tác", batch_command_machine_disabled: "Máy này chưa được mở", batch_command_order_incomplete: "Dữ liệu lệnh sản xuất không đầy đủ", // _draft
      batch_command_cannot_resend: "Không thể gửi lại lệnh này", batch_command_resending_same: "Đang gửi lại cùng lệnh…", batch_command_confirm: "{{action}}: {{machines}}", batch_command_resend_same: "Gửi lại cùng lệnh", batch_command_operable: "Có thể thao tác", // _draft
      batch_select_operator: "— Chọn người báo công —", batch_no_dispatch: "Hiện chưa có lệnh được phân", batch_reported: "Đã báo", batch_legacy_progress: "MES cũ {{good}} / {{fail}}", batch_legacy_no_settlement: "MES cũ chưa có kết toán", // _draft
      batch_reported_good: "Đã báo đạt", batch_defect: "Lỗi", batch_ordered: "Đặt", batch_status_running: "Đang chạy", batch_status_stopped: "Đã dừng", batch_status_not_started: "Chưa bắt đầu", batch_daily_start: "Bắt đầu hôm nay", batch_operator: "Người báo công", batch_current_defect: "Lỗi lần này", // _draft
      report_form_start_hint: "Bắt đầu gia công lần đầu, hoàn tất kiểm tra sản phẩm đầu tiên và lập mốc ước tính tiến độ", report_form_work_total: "Tổng số sản phẩm", report_form_cycle_excludes_load: "Không gồm thời gian gá và tháo", report_form_program_upload: "Tải chương trình CNC lên", // _draft
      report_form_estimate_hint: "Sau khi nhập tổng số sản phẩm và cycle time, hệ thống sẽ ước tính năng suất mỗi ngày và số ngày hoàn thành.", report_form_first_article: "Phiếu kiểm tra sản phẩm đầu tiên", report_form_first_article_size: "Kích thước chính phù hợp bản vẽ", report_form_first_article_surface: "Kiểm tra bề mặt / ba via", report_form_first_article_tool: "Kiểm tra dao và phiên bản chương trình", // _draft
      report_form_report_hint: "Nhập số tích lũy theo bộ đếm của máy, xem trước rồi xác nhận", report_form_counter_progress_hint: "Hệ thống dùng số tích lũy để xác định tiến độ.", report_form_finish_hint: "Lần báo cuối trong ngày gia công", report_form_abnormal_hint: "Chỉ tạo khi có bất thường; ảnh không bắt buộc", // _draft
      report_form_total_label: "Tổng số hiện đang hiển thị trên máy (phiếu này)", report_form_qty_help: "Khi báo công, nhập số tích lũy theo bộ đếm của máy", report_form_counter_initial: "Tích lũy -｜Lần trước -｜Lần này -", report_form_manual_baseline: "Mốc nhập tay", report_form_defect_qty: "Số hàng lỗi lần này", // _draft
      station_report_route_summary: "Công đoạn {{current}} / {{total}} · Công đoạn này đã báo tích lũy {{reported}} / {{quantity}} sản phẩm", station_report_no_data: "Không có dữ liệu", station_report_order_qty_no_data: "Không có số lượng lệnh sản xuất", station_report_hold_soft_confirm: "Nhấn giữ 0,8 giây để xác nhận vẫn gửi ({{guard}})", station_report_send_new_id: "Vẫn gửi (dùng mã nhận dạng mới)", station_report_over_order_detail: "Vượt số lượng lệnh sản xuất: lệnh {{order}}, đã báo {{reported}}, lần này {{requested}}, vượt {{over}} sản phẩm", station_report_exceeds_order_detail: "Vượt số lượng lệnh sản xuất: lệnh {{order}}, các máy khác đã báo {{other}}, máy này được nhập tối đa đến {{max}} (bạn nhập {{entered}}). Hãy xác nhận tổng số trên máy có bắt đầu tính từ lệnh này không.", station_report_exceeds_order_hint: "Máy này tối đa {{max}}", station_report_over_previous_detail: "Nhiều hơn công đoạn trước {{previousOver}} sản phẩm", station_report_confirm_over_order: "Xác nhận báo", station_report_back_edit_qty: "Quay lại sửa số lượng", station_report_query_original: "Kiểm tra trạng thái báo công ban đầu", // _draft
      card_order_no_activity: "Không có hoạt động", card_order_last_activity: "Hoạt động cuối {{time}}", card_order_currently_shown: "Đang hiển thị", card_order_switch_display: "Chuyển hiển thị", card_order_manual_switch: "Đang chuyển thủ công", card_order_queue_display_note: "Hiển thị lệnh đầu tiên theo lịch; máy B sẽ ghi nhớ sau khi chuyển", card_order_activity_display_note: "Tự chọn theo hoạt động gần nhất; máy B sẽ ghi nhớ sau khi chuyển", card_order_reassigned_display_note: "Lệnh này đã được chuyển sang công đoạn này", card_order_restore_auto: "Khôi phục tự động", // _draft
      dispatch_return_reason_prompt: "Nhập lý do trả về hàng chờ (1–500 ký tự)", dispatch_return_reason_invalid: "Vui lòng nhập lý do trả về dài 1–500 ký tự.", dispatch_return_success: "Đã trả về hàng chờ; máy rảnh đủ điều kiện khác có thể nhận lại.", card_selection_machine_load_failed: "Không tải được dữ liệu máy; hãy tải lại rồi chọn lệnh sản xuất.", card_selection_saved_current_order: "Đã lưu lệnh hiện tại của {{machine}}: {{order}} N{{step}}", // _draft
      finish_close_pending_title: "Đang đóng công đoạn…", finish_close_pending_message: "Báo hoàn tất đã thành công; đang yêu cầu Factory đóng công đoạn MES cũ.", finish_close_failed_title: "Chưa đóng xong công đoạn", finish_close_failed_message: "Báo hoàn tất đã thành công; {{error}}", // _draft
      machine_card_maintenance: "Đang bảo trì", machine_card_idle: "Đang rảnh", machine_card_idle_advice: "Máy đang rảnh, có thể xếp lệnh mới.", machine_card_check_status_advice: "Hãy kiểm tra trạng thái máy rồi điều chỉnh thứ tự phân công.", machine_filter_empty: "Không có máy phù hợp điều kiện", machine_filter_adjust: "Hãy điều chỉnh bộ lọc bộ phận hoặc trạng thái.", // _draft
      machine_card_program_aria: "Chương trình CNC: {{program}}", machine_card_program: "Chương trình CNC", machine_card_program_details: "Bấm để xem chi tiết", machine_card_program_uploader: "Người tải lên", machine_card_program_uploaded_at: "Thời gian tải lên", machine_card_program_version: "Phiên bản", machine_card_program_filename: "Tên tệp", machine_card_program_compare: "So sánh phiên bản", machine_card_program_diff: "Khác với {{version}}", machine_card_program_same: "Giống phiên bản trước", // _draft
      station_report_interface_unavailable: "Giao diện báo công thông minh chưa được tải.", station_report_result_unconfirmed: "Kết quả áp dụng vẫn chưa được xác nhận; không gửi lại, hãy kiểm tra mã ban đầu.", station_report_data_incomplete: "Dữ liệu báo công chưa đầy đủ.", station_report_identity_incomplete: "Dữ liệu nhận dạng công đoạn chưa đầy đủ; đã chặn gửi chính thức.", station_report_pending_submit: "Máy này đang gửi một báo công; hãy chờ gửi xong rồi báo tiếp.", station_report_factory_write_unconfirmed: "Chưa xác nhận kết quả ghi tại nhà máy: {{error}}. Không báo lại và hãy báo quản lý.", station_report_querying_original: "Đang kiểm tra mã báo công ban đầu…", // _draft
      report_guard_reported_unavailable_full: "Không đọc được số lượng đã báo; hãy tải lại. Chưa gửi báo công nào trong lần này.", report_guard_loading: "Đang tải kiểm tra báo công thông minh…", report_guard_load_failed: "Không tải được kiểm tra báo công thông minh; đã chặn gửi. Hãy tải lại cài đặt rồi thử lại.", report_guard_order_incomplete: "Dữ liệu lệnh sản xuất chưa đầy đủ; đã chặn báo công thông minh.", // _draft
      batch_added_waiting: "Nhập số để hiển thị lượng tăng lần này", batch_added_qty: "Lần này tăng +{{quantity}} sản phẩm", batch_start_source_last_report: "Báo công trước", batch_start_source_device_ledger: "Báo công trước trên thiết bị này", batch_start_source_process: "Bắt đầu", batch_daily_submit_count: "Gửi bắt đầu hôm nay ({{count}} máy)", batch_order_aria: "Lệnh sản xuất của {{code}}", // _draft
      batch_pending_title_stale: "Quá 2 giờ vẫn chưa ghi về MES cũ; hãy báo quản lý kiểm tra", batch_pending_title_waiting: "App đã gửi; cầu nối ghi về MES cũ chưa hoàn tất", batch_pending_qty: "Chờ ghi về {{output}}／{{fail}}", batch_pending_stale_suffix: "(quá 2 giờ, hãy báo quản lý)", batch_work_time_from: "Thời gian làm việc tính từ {{time}} ({{source}})", // _draft
      batch_guard_not_enabled: "Máy này chưa được mở báo công thông minh.", batch_needs_confirmation: "Cần xác nhận", batch_daily_intro: "Chọn các máy cần ghi <strong>bắt đầu hôm nay</strong>; gửi một lần sẽ ghi một bản bắt đầu cho mỗi máy.", batch_report_type_daily: "Bắt đầu hôm nay", batch_switch_group_aria: "Chuyển nhóm báo công", batch_operator_apply_all: "Áp dụng người báo công cho tất cả", // _draft
      batch_demo_no_write: "Chế độ minh họa: không ghi dữ liệu.", batch_settings_unavailable: "Cài đặt báo công thông minh chưa đồng bộ; chức năng hiện đang tắt.", batch_no_legacy_operators: "Chưa có nhân viên nào được liên kết với mã nhân viên MES cũ; quản lý cần bổ sung liên kết trước.", batch_sent: "✓ Đã gửi", batch_confirmation_required: "Cần xác nhận: {{message}}", batch_preview_requires_confirmation: "Bản xem trước yêu cầu xác nhận", batch_preview_failed: "Xem trước báo công thông minh thất bại; hãy kiểm tra bên dưới. ", // _draft
      batch_enabled_unknown: "Không xác định được máy nào đã bật báo công thông minh; chưa gửi báo công nào. Hãy tải lại cài đặt rồi thử lại.", batch_settings_unconfirmed: "Cài đặt báo công chưa được xác nhận; lần này chưa gửi.", batch_invalid_count: "Có {{count}} máy cần sửa trước (chữ đỏ); tất cả vẫn chưa được gửi.", batch_no_start_selected: "Chưa chọn máy cần bắt đầu.", batch_no_report_rows: "Không có máy để gửi (tổng tích lũy và số lỗi đều trống).", // _draft
      pool_replace_stopped_button: "Đổi sang lệnh này (không đóng trạm)", pool_replace_current: "Đang gắn: {{order}}{{step}}", pool_replace_next: "Sẽ đổi sang: {{order}}{{step}}", pool_replace_unchanged: "Lệnh cũ sẽ không đóng trạm, không nhập kho và số lượng không đổi.", pool_secure_command_unavailable: "Máy tính bảng này không thể tạo lệnh an toàn.", pool_replace_sent_auto_start: "Đã gửi lệnh đổi; máy sẽ tự bắt đầu sau khi nhà máy xác nhận.", common_not_provided: "Không được cung cấp", pool_replace_step_suffix: " công đoạn {{step}}", common_just_now: "Vừa xong", // _draft
      station_cmd_old_tablet: "Máy tính bảng này quá cũ để bắt đầu hoặc dừng bằng App; hãy dùng bảng điện tử.", station_cmd_daily_start_intro: "Máy này chưa ghi bắt đầu hôm nay: nhập theo bộ đếm của máy; khi xác nhận sẽ ghi cùng lúc (chỉ ghi nhận, không đổi MES cũ).", station_cmd_daily_resend: "Gửi lại bắt đầu hôm nay (số lượng {{quantity}})", station_cmd_saving: "Đang lưu…", station_cmd_recorded: "Đã ghi", station_cmd_daily_qty_status: "Số lượng bắt đầu hôm nay {{quantity}}: {{status}}", // _draft
      report_unassigned_entry: "Máy chưa phân công không có lối vào báo công; hãy phân công máy thực tế trước.", report_process_moved: "Công đoạn này không còn ở máy này; hãy tải lại rồi báo công.", sticky_report_pick_machine: "Hãy bấm \"Báo công\" trên thẻ máy trước để biết báo cho máy nào, đơn nào.", sticky_report_not_card_order: "Thẻ máy {{machine}} hiện đang là {{order}}, không phải đơn này. Muốn báo đơn này, hãy chọn nó trên thẻ máy trước rồi bấm báo công.", report_order_left_machine: "Đơn này không còn ở máy này, hãy chọn lại đơn. Lần này chưa gửi; hãy đóng màn hình này, bấm \"Làm mới\" rồi chọn đơn từ thẻ máy.", report_step_read_failed: "Không đọc được dữ liệu công đoạn, hãy làm mới. Chưa thể gửi cho đến khi đọc được.", report_step_reading: "Đang đọc dữ liệu công đoạn, hãy chờ một chút rồi gửi.", report_bound_step_gone: "Công đoạn đang mở trên màn hình này không còn ở máy này nên chưa thể gửi. Hãy đóng màn hình này rồi bấm báo công lại trên thẻ máy.", batch_step_changed_refill: "Thẻ máy {{code}} đã chuyển sang {{step}}. Số vừa nhập thuộc công đoạn cũ nên đã bị xóa; hãy nhập lại.", report_order_unassigned: "Lệnh sản xuất này chưa được phân công máy nên không thể mở báo công.", report_part_unassigned: "Chưa phân công lệnh sản xuất", report_pending_assignment: "Chờ phân công", // _draft
      machine_detail_unassigned: "Hiện chưa phân công lệnh sản xuất", /* _draft */
      report_recovery_not_sent: "Báo công trước chưa đến nhà máy; hãy bấm nút gửi lại cùng lệnh", report_recovery_checking: "Đang kiểm tra báo công trước…", report_recovery_order_changed: "Lệnh sản xuất đã đổi; không gửi lại báo công trước.", report_ack_other_order: "Báo công vừa rồi là của lệnh {{order}}, chưa được gửi. Muốn báo lệnh đó, hãy mở lại lệnh đó và nhập lại.", report_ack_step_unread: "Chưa đọc được dữ liệu công đoạn, báo công này chưa được gửi. Hãy tải lại trang rồi báo lại.", report_recovery_offline: "Mất mạng; khi có mạng hãy bấm gửi lại cùng lệnh", report_recovery_online: "Mạng đã khôi phục; hãy bấm gửi lại cùng lệnh", /* _draft */
      report_followup_record_unconfirmed: "MES cũ đã áp dụng nhưng chưa xác nhận được bản ghi báo công của App: {{message}}. Không gửi lại số lượng.", report_followup_failed: "Đã có kết quả từ MES cũ nhưng ghi nhận tiếp theo của App thất bại: {{message}}. Không gửi lại số lượng.", report_original_processing: "Báo công ban đầu vẫn đang xử lý; không tạo bản thứ hai.", report_original_unconfirmed: "Vẫn chưa xác nhận được trạng thái báo công ban đầu; không gửi lại. {{message}}", /* _draft */
      pause_order_unassigned: "Máy này chưa được phân công lệnh sản xuất nên không thể tạm dừng gia công.", pause_reason_prompt: "Nhập lý do tạm dừng, ví dụ: thay dao, chờ vật liệu, đo kiểm, tiếng máy bất thường", pause_marked: "Đã đánh dấu tạm dừng gia công", pause_queued: "Đã xếp chờ gửi: tạm dừng gia công; sẽ tự gửi khi có mạng", pause_written: "Đã ghi vào Supabase: tạm dừng gia công", pause_failed: "Tạm dừng thất bại: {{message}}", // _draft
      report_submit_order_unassigned: "Máy này chưa được phân công lệnh sản xuất; hãy nhờ quản lý xếp lệnh trước.", report_submit_total_required: "Hãy nhập tổng số hiển thị trên máy.", report_guard_not_loaded: "Kiểm tra báo công thông minh chưa tải; lần này chưa gửi báo công nào.", report_demo_sent: "Đã gửi bản mô phỏng {{label}}{{quantity}}", report_queued: "Đã xếp chờ gửi {{label}}{{quantity}}; sẽ tự gửi khi có mạng", report_written: "Đã ghi vào Supabase {{label}}{{quantity}}{{file}}", report_failed: "Báo thất bại: {{message}}", report_qr_unassigned: "Máy chưa phân công không có QR báo công; hãy phân công máy thực tế trong lệnh sản xuất.", report_result_quantity: ": hàng tốt {{good}} sản phẩm, hàng lỗi {{bad}} sản phẩm", report_result_attachment: ", {{count}} tệp đính kèm", report_result_attachment_pending: ", tệp đính kèm đang chờ bổ sung", // _draft
      lathe_single_operator_draft: "Báo cáo máy tiện chỉ được chọn một người vận hành. Vui lòng bỏ chọn những người khác rồi gửi lại.", // _draft
      select_work_order: "Chọn lệnh sản xuất",
      details: "Xem đầy đủ",
      hmc_pallet_title: "Pallet 1–6", // _draft
      hmc_pallet_number: "Pallet {{number}}", // _draft
      hmc_pallet_inferred: "Suy đoán", // _draft
      hmc_pallet_inferred_note: "Suy đoán theo mã chi tiết cố định", // _draft
      hmc_pallet_not_configured: "Chưa đăng ký", // _draft
      hmc_pallet_unmatched: "Chưa khớp số pallet", // _draft
      hmc_pallet_loading: "Đang đọc cấu hình chi tiết cố định…", // _draft
      hmc_pallet_read_error: "Tạm thời không đọc được cấu hình chi tiết cố định", // _draft
      hmc_pallet_strip_title: "Pallet", // _draft
      hmc_pallet_strip_hint: "Chạm số pallet để xem; chạm lại để thu gọn", // _draft
      hmc_pallet_strip_has_order: "Có lệnh", // _draft
      hmc_pallet_strip_empty: "Trống", // _draft
      hmc_pallet_strip_empty_detail: "Pallet này hiện không có lệnh sản xuất.", // _draft
      hmc_pallet_strip_inferred: "Số pallet được suy đoán từ dữ liệu chi tiết cố định", // _draft
      hmc_pallet_strip_stale: "Dữ liệu có thể đã cũ", // _draft
      hmc_pallet_strip_part_name: "Tên chi tiết", // _draft
      hmc_pallet_strip_work_order: "Số lệnh", // _draft
      hmc_pallet_strip_process: "Công đoạn", // _draft
      hmc_pallet_strip_last_activity: "Hoạt động gần nhất", // _draft
      hmc_pallet_strip_current: "Đang hiển thị", // _draft
      hmc_pallet_strip_switch: "Chuyển hiển thị", // _draft
      hmc_pallet_strip_manual: "Đang chuyển thủ công", // _draft
      hmc_pallet_strip_restore_auto: "Khôi phục tự động", // _draft
      hmc_pallet_strip_no_order: "Không có lệnh", // _draft
      hmc_pallet_strip_order_count: "{{count}} lệnh", // _draft
      hmc_pallet_strip_shared: "Cùng pallet {{number}}", // _draft
      hmc_pallet_strip_other: "Khác {{count}}", // _draft
      hmc_doing_legend: "Đang làm / Có thể làm chưa làm / Đang làm không có lệnh", // _draft
      hmc_doing_chip_on: "Đang làm", // _draft
      hmc_doing_chip_no_order: "Không lệnh", // _draft
      hmc_doing_pill_on: "Đang làm", // _draft
      hmc_doing_pill_no_order: "Đang làm, chưa có lệnh", // _draft
      hmc_doing_pill_idle: "Không làm", // _draft
      hmc_doing_idle_mold: "Khuôn đang làm {{part}}", // _draft
      hmc_doing_reason_shared_mold_on_other: "Khuôn chung đang làm mã khác", // _draft
      hmc_doing_reason_waiting_material: "Chờ vật liệu", // _draft
      hmc_doing_reason_waiting_program: "Chờ chương trình", // _draft
      hmc_doing_reason_waiting_inspection: "Chờ kiểm tra", // _draft
      hmc_doing_reason_other: "Khác", // _draft
      hmc_doing_btn_start: "Đang làm", // _draft
      hmc_doing_btn_mark_start: "Đánh dấu đang làm", // _draft
      hmc_doing_other_expand: "Các chi tiết khác có thể làm: {{count}}", // _draft
      hmc_doing_other_collapse: "Thu gọn các chi tiết khác: {{count}}", // _draft
      hmc_doing_btn_stop: "Đổi thành không làm", // _draft
      hmc_doing_btn_idle: "Không làm", // _draft
      hmc_doing_reason_label: "Lý do không làm", // _draft
      hmc_doing_reason_text_ph: "Mô tả lý do (bắt buộc nếu chọn Khác)", // _draft
      hmc_doing_btn_confirm: "Xác nhận", // _draft
      hmc_doing_btn_cancel: "Hủy", // _draft
      hmc_doing_saved: "Đã cập nhật", // _draft
      hmc_merge_pending: "Chờ nhập {{count}} sản phẩm", hmc_merge_button: "Kế hoạch nhập", hmc_merge_title: "Nhập tổng không có lệnh vào lệnh sản xuất", hmc_merge_choose_capture: "Chọn một dữ liệu đang chờ nhập", hmc_merge_machine: "Máy", hmc_merge_pallet: "Mâm", hmc_merge_part: "Mã hàng", hmc_merge_total: "Tổng hiển thị trên máy TOTAL", hmc_merge_captured: "Thời gian ghi", hmc_merge_choose_order: "Chọn lệnh／công đoạn", hmc_merge_choose_operators: "Chọn người vận hành (ít nhất 1)", hmc_merge_submit: "Xác nhận nhập", hmc_merge_no_orders: "Không có lệnh/công đoạn phù hợp chưa đóng.", hmc_merge_no_operators: "Không đọc được danh sách người vận hành.", hmc_merge_err_order_required: "Hãy chọn lệnh/công đoạn.", hmc_merge_err_operator_required: "Hãy chọn ít nhất 1 người vận hành.", hmc_merge_success: "Đã gửi cho nhà máy áp dụng; chỉ tính báo công sau khi áp dụng xong.", hmc_merge_nothing: "Hiện không có số lượng để nhập.", hmc_merge_err_work_order_closed: "Lệnh hoặc công đoạn đã đóng; hãy chọn lệnh chưa đóng.", hmc_merge_err_multiple_totals: "Cùng máy và mã hàng có nhiều tổng; hãy xử lý trước.", hmc_merge_err_total_below: "Tổng máy thấp hơn số đã báo; hãy kiểm tra.", hmc_merge_err_sync_pending: "Lần nhập trước đang chờ nhà máy áp dụng; đừng gửi lại.", hmc_merge_err_operator_too_many: "Tối đa 10 người vận hành.", hmc_merge_err_operator_not_found: "Không tìm thấy tài khoản người vận hành.", hmc_merge_err_operator_inactive: "Có tài khoản người vận hành đã khóa.", hmc_merge_err_operator_legacy_missing: "Có người chưa có mã MES cũ.", hmc_merge_err_operator_legacy_invalid: "Có mã MES cũ không hợp lệ.", hmc_merge_err_planner: "Chỉ kế hoạch, quản lý hoặc quản trị được nhập.", hmc_merge_err_work_order_not_found: "Không tìm thấy lệnh sản xuất.", hmc_merge_err_process_not_found: "Không tìm thấy công đoạn.", hmc_merge_err_part_mismatch: "Mã hàng không khớp.", hmc_merge_err_machine_mismatch: "Máy của công đoạn không khớp.", hmc_merge_err_department: "Bộ phận máy đã ngừng hoạt động.", hmc_merge_err_target: "Công đoạn thiếu dữ liệu báo MES cũ.", hmc_merge_err_legacy_progress_missing: "Công đoạn này chưa có dữ liệu tiến độ trong MES cũ nên tạm thời chưa thể nhập; hãy liên hệ kế hoạch hoặc quản trị viên.", hmc_merge_err_capture_missing: "Dữ liệu chờ nhập không còn; hãy tải lại.", hmc_merge_err_capture_superseded: "Tổng này đã được dữ liệu mới thay thế.", hmc_merge_err_conflict: "Nội dung của cùng mã nhận dạng khác nhau.", hmc_merge_err_in_flight: "Máy đang xử lý lệnh khác.", hmc_merge_err_tenant: "Tài khoản nhà máy đã ngừng hoạt động.", hmc_merge_err_auth: "Phiên đăng nhập hết hạn.", hmc_merge_err_invalid: "Dữ liệu gửi không hợp lệ.", hmc_merge_err_load: "Không đọc được lệnh hoặc người vận hành.", hmc_merge_err_generic: "Gửi không thành công; kiểm tra mạng rồi bấm lại (giữ cùng mã nhận dạng).", // _draft
      hmc_doing_err_offline: "Không kết nối được, chưa đổi", // _draft
      hmc_doing_choose_part: "Làm mã nào?", // _draft
      hmc_doing_switch_confirm: "{{other}} sẽ tự đổi thành không làm (lý do: khuôn chuyển sang làm {{part}}), xác nhận?", // _draft
      hmc_doing_switch_confirm_generic: "Mã khác đang làm trên cùng khuôn sẽ tự đổi thành không làm, xác nhận đổi?", // _draft
      hmc_doing_err_shared_mold: "Khuôn chung đang làm mã khác, chưa đổi. Hãy đổi pallet kia thành không làm trước.", // _draft
      hmc_doing_err_machine: "Máy này không thuộc bộ phận của bạn, chưa đổi", // _draft
      hmc_doing_err_bridge: "Tài khoản này không được đổi, chưa đổi", // _draft
      hmc_doing_err_disabled: "Tài khoản đã bị khóa, chưa đổi", // _draft
      hmc_doing_err_role: "Tài khoản này không có quyền, chưa đổi", // _draft
      hmc_doing_err_auth: "Vui lòng đăng nhập lại, chưa đổi", // _draft
      hmc_doing_err_conflict: "Thao tác xung đột với lần trước, vui lòng bấm lại", // _draft
      hmc_doing_err_reason_text: "Chọn Khác phải ghi lý do", // _draft
      hmc_doing_err_reason: "Vui lòng chọn lý do không làm", // _draft
      hmc_doing_err_part: "Chi tiết này thiếu mã, chưa đổi", // _draft
      hmc_doing_err_generic: "Chưa đổi, vui lòng thử lại sau", // _draft
      machine_details: "Chi tiết máy",
      machine_status: "Máy · {{status}}",
      work_order_status: "Lệnh · {{status}}",
      current_work_order: "Lệnh hiện tại",
      no_work_order: "Chưa có lệnh được giao",
      can_assign_work_order: "Có thể giao lệnh mới",
      check_machine_status: "Vui lòng kiểm tra trạng thái máy",
      progress: "Tiến độ hoàn thành",
      due_date: "Hạn giao",
      order_detail_route_title: "Quy trình của lệnh này",
      order_detail_route_count: "Tổng {{count}} công đoạn · mở để xem toàn bộ quy trình",
      order_detail_current_process: "Công đoạn hiện tại",
      order_detail_priority: "Mức ưu tiên",
      order_detail_inspection: "Kiểm tra chất lượng",
      order_detail_reports_title: "Lịch sử báo cáo của lệnh này",
      order_detail_report_count: "{{count}} mục (tối đa 20)",
      order_detail_no_data: "Không có dữ liệu",
      order_detail_time: "Thời gian",
      order_detail_machine: "Máy",
      order_detail_person: "Người",
      order_detail_quantity: "Số lượng", order_detail_day_total: "Lũy kế trong ngày",
      order_detail_source: "Nguồn",
      order_detail_source_tablet: "Máy tính bảng",
      order_detail_qty_value: "Tốt {{good}} · Lỗi {{bad}}",
      order_detail_completed: "Hoàn thành",
      order_detail_planned: "Kế hoạch",
      outsource_status_summary: "Gia công ngoài: {{vendor}} gửi {{sent}} / nhận {{returned}} (chưa nhận {{unconfirmed}})",
      outsource_status_vendor_missing: "Không có dữ liệu nhà cung cấp",
      outsource_status_closed_without_receipt: "Đã đóng, chưa nhận {{quantity}}",
      outsource_status_sent_date: "Ngày gửi {{date}}",
      outsource_status_stock_deduction: "Sẽ tự động trừ vật liệu trong kho",
      order_detail_route_restricted: "Vai trò này không hiển thị toàn bộ quy trình (do quản trị viên, quản lý hoặc điều độ thiết lập trong “Hiển thị quy trình”).",
      order_detail_role_setting: "Theo cài đặt vai trò",
      order_detail_drawing_no: "Số bản vẽ",
      order_detail_unassigned: "Chưa xếp máy",
      order_detail_not_reported: "Chưa báo cáo",
      order_detail_completion_rate: "Tỷ lệ hoàn thành",
      order_detail_progress_value: "{{done}} / {{total}} sản phẩm",
      order_detail_progress_aria: "Tiến độ hoàn thành lệnh {{percent}}%",
      order_detail_inspection_required: "Cần kiểm tra chất lượng",
      order_detail_inspection_not_required: "Không yêu cầu",
      order_detail_program_title: "Chương trình và chuẩn gia công",
      order_detail_history_summary: "{{runs}} lần trong {{years}} năm gần đây",
      order_detail_current_program: "Chương trình CNC hiện tại",
      order_detail_hash: "Mã băm",
      order_detail_previous_version: "Phiên bản trước",
      order_detail_no_history_version: "Không có phiên bản lịch sử",
      order_detail_changed_lines: "Khác {{count}} dòng",
      order_detail_pure_cycle: "Thời gian gia công thuần",
      order_detail_excludes_handling: "Không gồm thời gian gá và tháo phôi",
      order_detail_baseline: "Chuẩn tiêu chuẩn",
      order_detail_pending_baseline: "Chờ thiết lập",
      order_detail_daily_capacity: "Sản lượng mỗi ngày",
      order_detail_pieces: "{{count}} sản phẩm",
      order_detail_daily_capacity_note: "Ước tính theo 8 giờ gia công thuần",
      order_detail_estimated_duration: "Thời gian dự kiến",
      order_detail_days: "{{count}} ngày",
      order_detail_duration_note: "Không gồm thời gian gá, tháo phôi và chờ đợi",
      unassigned: "Chưa giao máy",
      report_entry_advice: "Lối vào báo cáo và gợi ý",
      assignment_help: "Hướng dẫn giao việc",
      open_report_page: "Mở trang báo cáo",
      handling_advice: "Gợi ý xử lý",
      dispatch_pool_same_department: "Danh sách chờ (cùng bộ phận)",
      dispatch_pool_count: "Danh sách chờ: hiện có {{count}} phiếu có thể nhận",
      dispatch_pool_title: "Danh sách chờ",
      close: "Đóng",
      // B01／B02 全部掛單畫面
      hmcall_pallet: "Pallet {{n}}", // _draft
      hmcall_order_qty: "SL đơn {{total}}", // _draft
      hmcall_order_qty_label: "Số lượng đơn", // _draft
      hmcall_reported: "Đã báo {{done}} / SL đơn {{total}}", // _draft
      hmcall_over: "Vượt +{{n}}", // _draft
      hmcall_day_rolled: "Đã sang ngày mới, hãy chọn lại \"Làm ban ngày hôm nay\".", // _draft
      hmcall_day_saved: "Đã lưu \"Làm ban ngày hôm nay\".", // _draft
      hmcall_day_conflict: "Máy tính bảng khác vừa lưu kế hoạch ban ngày ({{list}}). Lựa chọn của bạn chưa lưu; nếu vẫn dùng của bạn, hãy bấm lại.", // _draft
      hmcall_none: "không có", // _draft
      hmcall_day_save_failed: "Chưa lưu được \"Làm ban ngày hôm nay\", hãy bấm lại. Báo công không bị ảnh hưởng.", // _draft
      hmcall_sent_added: "✓ Đã gửi +{{n}}", // _draft
      hmcall_resolved_added: "Báo công lần trước đã được ghi nhận (+{{n}} sản phẩm)", // _draft
      hmcall_applied_followup_skipped: "Báo công đã được ghi nhận nhưng lệnh này chưa đóng trạm. Hãy liên hệ quản lý hoặc nhấn Hoàn thành lại.", // _draft
      hmcall_uncertain: "Chưa biết đã gửi thành công chưa. Hãy bấm \"Kiểm tra lại\", đừng báo lại.", // _draft
      hmcall_left: "Đơn này không còn ở máy này, chưa gửi.", // _draft
      hmcall_loading: "Đang đọc…", // _draft
      hmcall_no_baseline: "Không đọc được số đã báo của đơn này nên chưa gửi được; các đơn khác không ảnh hưởng.", // _draft
      hmcall_total_first: "Hãy nhập tổng số trên máy trước", // _draft
      hmcall_integer: "Hãy nhập số nguyên từ 0 trở lên", // _draft
      hmcall_below: "Ít hơn số đã báo {{n}}, hãy xem lại số trên máy", // _draft
      hmcall_zero: "Không tăng", // _draft
      hmcall_reason_first: "Hãy chọn nguyên nhân lỗi", // _draft
      hmcall_added: "Lần này +{{n}}", // _draft
      hmcall_added_bad: "Lần này +{{n}} (đạt {{good}}, lỗi {{bad}})", // _draft
      hmcall_sending_wait: "Đang gửi, vui lòng chờ rồi hãy đóng.", // _draft
      hmcall_not_ready: "Máy này hiện chưa báo công được, hãy tải lại; nếu vẫn không được hãy gọi quản lý.", // _draft
      hmcall_load_failed: "Đọc thất bại, hãy đóng rồi mở lại.", // _draft
      hmcall_day_unreadable: "Không đọc được kế hoạch ban ngày", // _draft
      hmcall_reload: "Đọc lại", // _draft
      hmcall_day_loading: "Đang đọc kế hoạch ban ngày…", // _draft
      hmcall_day_hint: "Chọn bên phải các đơn làm ban ngày hôm nay; đã điền sẵn theo lần trước.", // _draft
      hmcall_day_hint_saved: "Chọn bên phải các đơn làm ban ngày hôm nay; hôm nay đã lưu, vẫn sửa được.", // _draft
      hmcall_day_saved_count: "Làm ban ngày hôm nay: {{n}} đơn", // _draft
      hmcall_day_not_saved: "Hôm nay chưa lưu kế hoạch ban ngày", // _draft
      hmcall_day_edit: "Sửa đơn làm ban ngày hôm nay", // _draft
      hmcall_day_tag: "Làm ban ngày hôm nay", // _draft
      hmcall_check_again: "Kiểm tra lại", // _draft
      hmcall_save_failed: "Không thể lưu an toàn báo công này trên máy tính bảng nên chưa gửi. Hãy kiểm tra bộ nhớ trình duyệt rồi thử lại.", // _draft
      hmcall_saved_broken: "Dữ liệu báo công đã lưu trên máy tính bảng bị hỏng; máy này đang bị khóa để tránh báo trùng. Hãy liên hệ quản lý.", // _draft
      hmcall_other_sender: "Lần trước do người khác gửi; có thể kiểm tra kết quả nhưng không được gửi lại bằng tài khoản hiện tại.", // _draft
      hmcall_sender_missing: "Không lấy được danh tính người đang đăng nhập nên chưa gửi. Hãy đăng nhập lại rồi thử.", // _draft
      hmcall_checking_previous: "Đang xác nhận lần báo công trước", // _draft
      hmcall_no_order_quantity: "Còn {{n}} sản phẩm chưa được đưa vào lệnh sản xuất, hãy liên hệ bộ phận kế hoạch.", // _draft
      hmcall_no_order_unreadable: "Không đọc được số lượng chưa đưa vào lệnh sản xuất.", // _draft
      hmcall_bad: "Số lỗi", // _draft
      hmcall_reason: "Nguyên nhân lỗi", // _draft
      hmcall_choose_reason: "Chọn nguyên nhân", // _draft
      hmcall_total_night: "Đêm qua làm đến (tổng trên máy)", // _draft
      hmcall_total_now: "Tổng số máy đang hiển thị", // _draft
      hmcall_bad_toggle: "+ Có lỗi", // _draft
      hmcall_sending: "Đang gửi…", // _draft
      hmcall_submit: "Gửi tất cả ({{n}} đơn)", // _draft
      hmcall_submit_day: "Lưu đơn làm ban ngày hôm nay", // _draft
      hmcall_operator: "Người báo công", // _draft
      hmcall_choose_operator: "Chọn người báo công", // _draft
      hmcall_unstarted: "Còn {{n}} đơn đã gắn nhưng chưa bắt đầu, hãy bấm \"Mở đơn mới\"", // _draft
      hmcall_stopped: "Còn {{n}} đơn đang dừng, muốn báo công hãy bấm \"Mở đơn mới\" để làm tiếp", // _draft
      hmcall_report_title: "{{code}} Báo công", // _draft
      hmcall_report_hint: "Nhập theo tổng số trên máy; đơn không nhập sẽ không gửi.", // _draft
      hmcall_no_running: "Hiện không có đơn đang làm", // _draft
      hmcall_confirm_title: "{{code}} Xác nhận báo công", // _draft
      hmcall_confirm_sub: "Tổng {{n}} đơn, người báo công: {{name}}", // _draft
      hmcall_confirm: "Xác nhận gửi ({{n}} đơn)", // _draft
      hmcall_confirm_bad: "Đạt {{good}}, lỗi {{bad}}", // _draft
      hmcall_confirm_total: "Tổng trên máy {{n}}", // _draft
      hmcall_confirm_day: "Làm ban ngày hôm nay: {{list}}", // _draft
      hmcall_confirm_guard: "Xác nhận gửi theo số này ({{guard}})", // _draft
      hmcall_reminder: "Làm ban ngày hôm nay nhưng không tăng: {{list}}", // _draft
      hmcall_skipped: "Các đơn này có vấn đề, lần này không gửi: {{list}}", // _draft
      hmcall_back: "Quay lại sửa", // _draft
      hmcall_no_reply: "Nhà máy chưa phản hồi, đơn này chưa gửi, hãy bấm lại.", // _draft
      hmcall_changed: "Vừa có người báo đơn này (đã báo {{before}} → {{after}}), chưa gửi; hãy xem số mới rồi gửi lại.", // _draft
      hmcall_changed_generic: "Dữ liệu vừa thay đổi, đơn này chưa gửi, hãy bấm lại.", // _draft
      hmcall_uncertain_offline: "Mất mạng, chưa kiểm tra được kết quả; hãy chờ rồi bấm \"Kiểm tra lại\", đừng báo lại.", // _draft
      hmcall_uncertain_left: "Không tìm thấy lần gửi này và đơn không còn ở máy; hãy nhờ quản lý đối chiếu, đừng báo lại.", // _draft
      hmcall_check_number: "Hãy kiểm tra lại số, đơn này chưa gửi.", // _draft
      hmcall_nothing: "Không có số lượng để gửi", // _draft
      hmcall_progress: "Đang gửi {{i}} / {{n}}", // _draft
      hmcall_all_sent: "Đã gửi thành công cả {{n}} đơn", // _draft
      hmcall_some_failed: "Thành công {{ok}} đơn, còn {{bad}} đơn chưa xong, hãy xem chữ đỏ", // _draft
      hmcall_cmd_pending: "Thao tác trước ({{order}}) đang chờ nhà máy trả lời, vui lòng chờ", // _draft
      hmcall_cmd_unavailable: "Hiện chưa thao tác được, hãy tải lại rồi thử", // _draft
      hmcall_due: "Hạn {{date}}", // _draft
      hmcall_claim_start: "Nhận đơn và bắt đầu", // _draft
      hmcall_later: "Cùng đơn còn các công đoạn sau: {{list}}", // _draft
      hmcall_search_none: "Không tìm thấy đơn phù hợp", // _draft
      hmcall_pool_empty: "Hiện không có đơn để nhận", // _draft
      hmcall_tag_claiming: "Đang xác nhận nhận đơn", // _draft
      hmcall_tag_stopped: "Đang dừng", // _draft
      hmcall_tag_unstarted: "Chưa bắt đầu", // _draft
      hmcall_resume: "Làm tiếp", // _draft
      hmcall_start_only: "Bắt đầu", // _draft
      hmcall_start: "Mở đơn mới", // _draft
      hmcall_report: "Báo công", // _draft
      hmcall_stop: "Dừng", // _draft
      hmcall_finish: "Hoàn thành", // _draft
      hmcall_attached: "Đơn đã gắn ở máy này", // _draft
      hmcall_attached_none: "Không có đơn chờ bắt đầu", // _draft
      hmcall_pool: "Đơn có thể nhận trong danh sách chờ", // _draft
      hmcall_start_title: "{{code}} Mở đơn mới", // _draft
      hmcall_stop_title: "{{code}} Dừng: chọn một đơn", // _draft
      hmcall_finish_title: "{{code}} Hoàn thành: chọn một đơn", // _draft
      hmcall_start_hint: "Chỉ bắt đầu đơn bạn chọn, các đơn khác vẫn làm bình thường.", // _draft
      hmcall_start_action: "Bắt đầu", // _draft
      hmcall_start_batch_title: "{{code}} Bắt đầu", // _draft
      hmcall_start_batch_hint: "Chọn các đơn cần bắt đầu, rồi bấm nút bên dưới để gửi một lần.", // _draft
      hmcall_continue_orders: "Đơn tiếp tục làm", // _draft
      hmcall_continue_none: "Không có đơn để tiếp tục", // _draft
      hmcall_add_orders: "Thêm đơn mới", // _draft
      hmcall_takeover_orders: "Đơn máy khác đã dừng, có thể tiếp nhận", // _draft
      hmcall_takeover_from: "{{machine}} đã dừng", // _draft
      hmcall_takeover_error: "Không đọc được đơn tiếp nhận, hãy đóng rồi mở lại", // _draft
      hmcall_takeover_lost: "Đơn này vừa được máy khác tiếp nhận hoặc không còn ở trạng thái dừng, chưa gửi; danh sách đã được tải lại.", // _draft
      hmcall_takeover_busy: "Đơn này đang có người tiếp nhận, hoặc máy này còn một lệnh đang chờ nhà máy, chưa gửi; danh sách đã được tải lại.", // _draft
      hmcall_takeover_not_eligible: "Máy này không nằm trong danh sách máy được làm đơn này, không thể tiếp nhận; cần đổi hãy báo bộ phận kế hoạch.", // _draft
      hmcall_takeover_not_allowed: "Khi dừng, đơn này đã chọn không cho máy khác tiếp nhận.", // _draft
      hmcall_takeover_not_applied: "Lệnh dừng của máy ban đầu còn đang chờ nhà máy xác nhận, vui lòng bấm tiếp nhận lại sau.", // _draft
      hmcall_takeover_disabled: "Chức năng tiếp nhận hiện chưa mở, hãy báo bộ phận kế hoạch.", // _draft
      hmcall_takeover_no_right: "Tài khoản của bạn không được thao tác máy này, hãy báo bộ phận kế hoạch.", // _draft
      hmcall_takeover_done: "Đã tiếp nhận {{order}}", // _draft
      hmcall_takeover_done_hint: "Chưa bắt đầu; muốn làm hãy bấm “Bắt đầu” và chọn đơn này trong “Thêm đơn mới”.", // _draft
      hmcall_takeover_failed: "Chưa tiếp nhận {{order}}", // _draft
      hmcall_stop_reported_changed: "Số đã báo của đơn này vừa thay đổi ({{from}} → {{to}} cái), chưa gửi; hãy kiểm tra lại tổng số trên máy và số hàng lỗi lần này rồi bấm xác nhận lại.", // _draft
      hmcall_doing: "Đang làm", // _draft
      hmcall_not_started_today: "Hôm nay chưa bắt đầu", // _draft
      hmcall_started_today: "Hôm nay đã bắt đầu", // _draft
      hmcall_machine_total: "Tổng hiện tại trên máy", // _draft
      hmcall_machine_total_required: "Hãy nhập tổng hiện tại của đơn này", // _draft
      hmcall_start_n: "Bắt đầu {{n}} đơn", // _draft
      hmcall_start_n_backfill: "Bắt đầu {{n}} đơn và báo bù {{gap}} cái", // _draft
      hmcall_start_success: "Bắt đầu thành công", // _draft
      hmcall_start_failed: "Bắt đầu thất bại", // _draft
      hmcall_start_failed_reason: "Bắt đầu thất bại: {{reason}}", // _draft
      hmcall_starting_n: "Đang bắt đầu {{i}}/{{n}}", // _draft
      hmcall_batch_queued: "Đang chờ lượt", // _draft
      hmcall_batch_claiming: "Đang nhận đơn…", // _draft
      hmcall_batch_claim_waiting: "Đã nhận đơn, chờ xưởng xác nhận…", // _draft
      hmcall_batch_claim_unconfirmed: "Chờ xác nhận: chưa biết đã nhận được đơn chưa, đơn này chưa bắt đầu. Hãy tải lại rồi xem.", // _draft
      hmcall_batch_claim_rejected: "Xưởng từ chối lần nhận đơn này, đơn chưa bắt đầu.", // _draft
      hmcall_batch_wait_previous: "Đang chờ lệnh trước có kết quả…", // _draft
      hmcall_batch_wait_factory: "Đã gửi, chờ xưởng xác nhận…", // _draft
      hmcall_batch_start_unconfirmed: "Chờ xác nhận: chưa biết đã bắt đầu chưa, đừng bấm lại; lát nữa tải lại để xem đơn này.", // _draft
      hmcall_batch_already_running: "Bắt đầu thành công (đơn này vốn đang làm)", // _draft
      hmcall_batch_done: "Xong: thành công {{ok}}, thất bại {{bad}}, chờ xác nhận {{wait}}", // _draft
      hmcall_batch_done_cancel: ", chưa gửi {{n}}", // _draft
      hmcall_batch_cancelled: "Chưa gửi (đã hủy)", // _draft
      hmcall_batch_cancelled_noreply: "Chưa gửi: xưởng không phản hồi, lát nữa bấm lại", // _draft
      hmcall_batch_claimed_cancel: "Đã nhận đơn, chưa gửi lệnh bắt đầu (đã hủy)", // _draft
      hmcall_batch_handoff: "Đã gửi, chờ xưởng xác nhận (kết quả hiện trên thẻ, đừng bấm lại)", // _draft
      hmcall_batch_card: "Bắt đầu: {{list}}", // _draft
      hmcall_batch_card_ok: "{{n}} đơn thành công", // _draft
      hmcall_batch_card_wait: "{{n}} đơn chờ xưởng xác nhận", // _draft
      hmcall_batch_card_bad: "{{n}} đơn thất bại", // _draft
      hmcall_batch_card_cancel: "{{n}} đơn chưa gửi (đã hủy)", // _draft
      hmcall_batch_card_cancel_noreply: "{{n}} đơn chưa gửi (xưởng không phản hồi)", // _draft
      hmcall_no_started_today: "Hôm nay chưa bắt đầu, hãy bấm Bắt đầu", // _draft
      hmcall_stop_hint: "Dừng = tạm dừng, đơn vẫn gắn ở máy; chỉ dừng đơn bạn chọn.", // _draft
      hmcall_finish_hint: "Chỉ hoàn thành đơn bạn chọn, sẽ yêu cầu nhập tổng số cuối cùng trước.", // _draft
      hmcall_pool_gone: "Đơn này vừa được nhận, hãy chọn đơn khác", // _draft
      hmcall_claiming: "Đang nhận đơn…", // _draft
      hmcall_claim_uncertain: "Chưa biết đã nhận được đơn chưa, hãy bấm lại để kiểm tra (không nhận trùng).", // _draft
      hmcall_claim_waiting: "Đã nhận đơn, chờ nhà máy xác nhận rồi bắt đầu…", // _draft
      hmcall_claimed_not_started: "Đã nhận đơn, chưa bắt đầu", // _draft
      hmcall_today: "hôm nay", // _draft
      hmcall_yesterday: "hôm qua", // _draft
      hmcall_last_report: "Báo công lần cuối {{time}}", // _draft
      hmcall_last_report_added: " (+{{n}})", // _draft
      hmcall_shown: "Đang hiển thị ở trên", // _draft
      hmcall_show_this: "Xem đơn này", // _draft
      hmcall_chip_has: "Có đơn", // _draft
      hmcall_chip_empty: "Trống", // _draft
      hmcall_other_pallet: "Khác", // _draft
      hmcall_orders_n: "{{n}} đơn", // _draft
      hmcall_pallet_no_order: "Pallet này hiện không có đơn", // _draft
      hmcall_idle_parts: "{{n}} chi tiết không có đơn", // _draft
      hmcall_why_not_started: "Các đơn đang gắn đều chưa bắt đầu, hãy bấm \"Mở đơn mới\" trước.", // _draft
      hmcall_why_no_order: "Máy này hiện không có đơn, hãy bấm \"Mở đơn mới\" trước.", // _draft
      hmcall_state_running: "Đang làm", // _draft
      hmcall_state_stopped: "Đang dừng", // _draft
      hmcall_state_unstarted: "Chưa bắt đầu", // _draft
      hmcall_state_unknown: "Trạng thái xem ở MES cũ", // _draft
      hmcall_sum_running: "Đang làm {{n}} đơn", // _draft
      hmcall_sum_stopped: "Đang dừng {{n}} đơn", // _draft
      hmcall_sum_unstarted: "Chưa bắt đầu {{n}} đơn", // _draft
      hmcall_sum_unknown: "{{n}} đơn xem ở MES cũ", // _draft
      hmcall_machine_unknown: "xem ở MES cũ", // _draft
      hmcall_state_changed: "Trạng thái đơn này vừa thay đổi, chưa gửi; hãy đóng lại, xem trạng thái mới rồi bấm lại.", // _draft
      hmcall_already_running_title: "Đơn này đang làm", // _draft
      hmcall_already_running: "MES cũ đã bắt đầu, không cần bắt đầu lại; bây giờ có thể báo sản lượng.", // _draft
      hmcall_unknown_wait: "Còn {{n}} đơn có trạng thái theo MES cũ; muốn báo sản lượng ở đây, hãy bấm \"Mở đơn mới\" để bắt đầu đơn đó.", // _draft
      hmcall_why_legacy: "Trạng thái theo MES cũ; muốn báo sản lượng ở đây, hãy bấm \"Mở đơn mới\" để bắt đầu đơn đó, dù đang làm cũng không sao.", // _draft
      hmcall_multi_title: "Làm cùng lúc {{n}} đơn", // _draft
      hmcall_route_prev: "Công đoạn trước", // _draft
      hmcall_route_now: "Công đoạn này", // _draft
      hmcall_route_next: "Công đoạn sau", // _draft
      hmcall_route_none: "Không còn", // _draft
      hmcall_route_open: "Tổng {{n}} công đoạn, bấm để xem toàn bộ", // _draft
      hmcall_route_aria: "Xem toàn bộ công đoạn", // _draft
      hmcall_more: "Thời gian gia công, chương trình của đơn này", // _draft
      hmcall_fix_this: "Nhận nhầm hoặc đổi công đoạn", // _draft
      claim: "Nhận việc",
      claiming: "Đang nhận việc…",
      claim_processing: "Đang xử lý nhận việc",
      claim_success: "Nhận việc thành công. Lệnh đã được đưa vào máy này.",
      pool_step_badge: "Công đoạn {{step}}", // _draft
      dispatch_reported_qty: "Đã báo {{done}} / {{total}}", // _draft
      dispatch_set_current_order: "Đặt làm lệnh hiện tại", // _draft
      dispatch_machine_processes: "Công đoạn trên máy này", // _draft
      dispatch_machine_processes_empty: "Máy này không có công đoạn chưa hoàn thành.", // _draft
      dispatch_unassigned_same_department: "Chưa xếp máy (cùng bộ phận)", // _draft
      dispatch_unassigned_rule: "Xác định theo bộ phận máy và tên công đoạn; không liệt kê công đoạn gia công ngoài, đã hoàn thành hoặc chưa rõ bộ phận.", // _draft
      dispatch_unassigned_empty: "Không có công đoạn chưa xếp máy nào cùng bộ phận để phân công.", // _draft
      schedule_position: "Vị trí thứ {{position}}", // _draft
      schedule_current_processing: "▶ Đang gia công", // _draft
      schedule_qty_due: "{{done}}/{{total}} sản phẩm · Hạn giao {{date}}", // _draft
      schedule_move_forward: "Xếp lên trước", // _draft
      schedule_move_backward: "Xếp ra sau", // _draft
      schedule_set_hold: "Đặt chờ", // _draft
      schedule_choose_assignment_for: "Chọn máy phân công cho {{order}}", // _draft
      schedule_choose_machine: "Chọn máy", // _draft
      schedule_assign_machine: "Phân công máy", // _draft
      schedule_machine_empty: "Không có lệnh; kéo thẻ từ mục “Chưa xếp máy” bên dưới vào để phân công cho máy này", // _draft
      schedule_edit_hint: "Thẻ thứ ① sẽ được đồng bộ làm lệnh hiện tại trên trang giám sát. Trên máy tính có thể kéo thả; trên điện thoại hãy dùng “Phân công máy” trong lệnh chưa xếp máy. Máy đang bảo trì hoặc đã tắt không thể nhận việc.", // _draft
      schedule_readonly_hint: "Chế độ chỉ xem: bấm thẻ máy để xem thứ tự phân công; cần quyền điều độ trở lên để điều chỉnh.", // _draft
      schedule_unassigned: "Chưa xếp máy", // _draft
      schedule_unassigned_orders: "Lệnh chưa được phân công máy", // _draft
      schedule_drag_assign_suffix: "; kéo vào thẻ máy phía trên để phân công", // _draft
      schedule_assign_first: "Hãy phân công máy trước", // _draft
      schedule_unassigned_empty: "Không có lệnh chưa xếp máy", // _draft
      pool_later_summary: "Cùng lệnh còn {{count}} công đoạn sau（{{steps}}）", // _draft
      pool_previous_machine: "Công đoạn trước N{{step}} đang được làm tại {{machine}}, đã báo {{count}} sản phẩm", // _draft
      pool_claim_confirm_title: "Bạn sắp nhận công đoạn {{step}} {{process}}", // _draft
      pool_claim_confirm: "Xác nhận nhận việc", // _draft
      pool_claim_previous_zero: "Công đoạn trước N{{previous}} chưa báo sản lượng; bạn đang nhận N{{step}}, xác nhận?", // _draft
      pool_claim_previous_reported: "Công đoạn trước đã báo {{count}} sản phẩm; công đoạn này làm tối đa {{count}} sản phẩm", // _draft
      part_number_value: "Mã chi tiết {{part}}", // _draft
      release_claim: "Giải phóng nhận việc",
      release_claiming: "Đang giải phóng…",
      release_claim_success: "Đã giải phóng nhận việc; phiếu này có thể được nhận lại.",
      pool_return: "Trả về danh sách chờ", // _draft
      pool_load_error: "Không tải được danh sách chờ. Vui lòng làm mới.",
      pool_refreshing: "Đang cập nhật…",
      pool_refresh_failed_stale: "Danh sách có thể chưa mới nhất (cập nhật thất bại, hãy thử mở lại).",
      pool_empty: "Hiện không có công đoạn chờ nhận trong cùng bộ phận.",
      pool_syncing_after_finish: "Vừa hoàn công, đang đồng bộ lệnh, khoảng {{seconds}} giây nữa sẽ tự làm mới.",
      pool_sync_slow_after_finish: "Vừa hoàn công, đồng bộ lệnh đang chậm, vui lòng mở lại danh sách sau.",
      pool_department_missing: "Máy này chưa được gán bộ phận tiện/phay nên không hiển thị danh sách chờ.",
      pool_note: "Các công đoạn do điều độ đưa vào danh sách nhưng chưa giao máy được sắp theo mức khẩn cấp → hạn giao → thời gian bắt đầu dự kiến của hệ thống; chỉ máy đang rảnh, đủ điều kiện và đã được mở nhận việc mới có thể nhận việc.",
      data_time: "Thời gian dữ liệu {{time}}",
      quantity_due_aps: "Số lượng {{quantity}} · Hạn giao {{due}} · APS dự kiến bắt đầu {{start}}",
      eligible_machines: "Máy phù hợp {{machines}}",
      not_in_list: "（{{machine}} không có trong danh sách）",
      returned_waiting_claim: "Trả lại, chờ nhận",
      pool_return_factory_note: "Đã giao đến nhà máy; muốn trả lại, vui lòng liên hệ bộ phận kế hoạch (Tổng quan Factory)", // _draft
      work_start_first: "Bắt đầu lần đầu",
      daily_start: "Bắt đầu hôm nay",
      finish_work: "Hoàn tất",
      finish_button: "Hoàn tất",
      finish_screen_eyebrow: "Báo cáo hoàn tất", // _draft
      finish_screen_title: "Hoàn tất", // _draft
      finish_screen_hint: "Nhập số lượng đạt và lỗi; khi có sản phẩm lỗi phải chọn nguyên nhân.", // _draft
      finish_total_good: "Tổng số hoàn thành của công đoạn này (đạt)", // _draft
      report_validation_total_required: "Vui lòng nhập tổng số sản phẩm.", // _draft
      report_validation_cycle_required: "Vui lòng nhập thời gian chu kỳ.", // _draft
      report_validation_first_article_required: "Vui lòng hoàn thành bảng kiểm sản phẩm đầu tiên khi bắt đầu.", // _draft
      report_validation_machine_qty_required: "Vui lòng nhập số lượng máy đã gia công hiện tại.", // _draft
      report_validation_qty_nonnegative: "Số lượng đạt và số lỗi lần này không được nhỏ hơn 0.", // _draft
      report_validation_reported_loading: "Đang đọc số lượng đã báo, vui lòng chờ.", // _draft
      report_validation_reported_unavailable: "Không đọc được số lượng đã báo, vui lòng tải lại.", // _draft
      report_validation_baseline_loading: "Đang đọc mốc bộ đếm máy hôm nay, vui lòng chờ.", // _draft
      report_validation_baseline_unavailable: "Không đọc được mốc bộ đếm máy hôm nay; hãy kiểm tra kết nối rồi mở lại báo công.", // _draft
      station_report_select_defect_reason: "Chọn nguyên nhân lỗi", // _draft
      station_report_operator_unselected: "Chưa chọn người báo công", // _draft
      station_report_confirmation_info: "Thông tin xác nhận báo công", // _draft
      station_report_order_suffix: "Đuôi mã lệnh sản xuất", // _draft
      station_report_step: "Công đoạn {{step}} · {{process}}", // _draft
      station_report_confirmation_qty: "Lần này đạt {{good}} / lỗi {{bad}}; hiện có thể báo {{available}}", // _draft
      station_report_available_qty: "Hiện có thể báo {{quantity}} sản phẩm", // _draft
      station_report_predicted_issue_qty: "Dự kiến lĩnh trước {{quantity}} sản phẩm", // _draft
      station_report_time_limit_qty: "Giới hạn theo thời gian khoảng {{quantity}} sản phẩm ({{source}}{{estimate}})", // _draft
      station_report_estimated_suffix: ", ước tính", // _draft
      station_report_previous_step: "Xem tuyến công đoạn và báo công đoạn {{step}} trước", // _draft
      station_report_hold_confirm: "Nhấn giữ 0,8 giây để xác nhận báo công", // _draft
      station_report_edit_repreview: "Sửa số lượng và xem trước lại", // _draft
      station_report_preview_guard_incomplete: "Dữ liệu xem trước không đầy đủ; đã chặn, chưa gửi. Hãy xem trước lại.", // _draft
      station_report_soft_preview_incomplete: "Dữ liệu xem trước không đầy đủ; đã chặn, chưa gửi. Hãy xem trước lại.", // _draft
      station_report_preview_invalid: "Dữ liệu xem trước không đầy đủ; đã chặn gửi chính thức.", // _draft
      station_report_confirmation_blocked: "Đã chặn gửi xác nhận; có thể sửa số lượng rồi xem trước lại.", // _draft
      zero_finish_preview_title: "Xem trước: chưa gửi", // _draft
      zero_finish_preview_body: "Lần này không thêm số lượng; xác nhận sẽ chỉ hoàn tất công đoạn này.", // _draft
      zero_finish_preview_total: "Tổng sau hoàn tất: đạt {{good}}, lỗi {{fail}}", // _draft
      zero_finish_preview_gap: "Ít hơn kế hoạch {{quantity}} sản phẩm", // _draft
      zero_finish_preview_reason: "Lý do: {{reason}}", // _draft
      zero_finish_hold_confirm: "Nhấn giữ 0,8 giây để xác nhận hoàn tất", // _draft
      zero_finish_back: "Quay lại sửa", // _draft
      station_report_next_clear: "Mục tiếp theo (xóa số lượng)", // _draft
      station_report_context_incomplete: "Dữ liệu MES cũ của lệnh này không đầy đủ nên tạm thời không thể báo công thông minh; vui lòng báo cho điều độ.", // _draft
      station_report_preview_hint: "Trước khi gửi, hệ thống áp dụng sẽ chỉ xem trước; chưa hoàn tất xem trước thì chưa tạo báo công chính thức.", // _draft
      station_report_factory_calculating: "Nhà máy đang tính… {{seconds}} giây", // _draft
      station_report_factory_no_response: "Nhà máy chưa phản hồi; có thể bấm lại", // _draft
      station_report_retry: "Bấm lại", // _draft
      station_report_resend_same: "Gửi lại cùng bản ghi", // _draft
      station_report_aria_label: "Báo công thông minh {{code}}", // _draft
      station_report_title: "Báo công thông minh", // _draft
      station_report_preview_confirm: "Xem trước ở hệ thống áp dụng → Xác nhận", // _draft
      station_report_defect_reason_required: "Nguyên nhân lỗi (bắt buộc khi có lỗi)", // _draft
      station_report_old_order_note: "Ghi chú (bắt buộc khi xác nhận lệnh cũ)", // _draft
      station_report_preview_button: "Xem trước trước, không ghi vào MES cũ", // _draft
      station_report_preview_button_app: "Xem trước, chỉ gửi sau khi xác nhận", // _draft
      finish_reported_qty: "Đã báo {{quantity}} sản phẩm", // _draft
      finish_total_help: "Nhập tổng số sản phẩm đạt của toàn bộ công đoạn; hệ thống chỉ báo bổ sung phần chênh lệch chưa báo.", // _draft
      counter_qty_help: "Khi báo cáo, hãy nhập số tích lũy trên bộ đếm máy", // _draft
      finish_work_hint: "Mở báo cáo hoàn tất; hiện chưa đóng công đoạn MES cũ trực tiếp", // _draft
      card_machining_fee: "Phí gia công NT${{fee}}", card_machining_fee_formula: "{{minutes}} phút × NT${{rate}} = NT${{raw}}, làm tròn lên NT${{fee}}", card_daily_value: "Giá trị/ngày khoảng NT${{value}}", card_shift_estimate: "{{hours}} giờ: {{qty}} chiếc", card_shift_value: "Giá trị {{hours}} giờ khoảng NT${{value}}", card_actual_compare: "{{date}} thực tế {{actual}} / lý thuyết {{theory}} chiếc, đạt {{pct}}%", card_actual_today_running: "Hôm nay đã báo {{actual}} chiếc (đang làm)", card_actual_today: "Hôm nay đã báo {{actual}} chiếc (công đoạn mới)", card_actual_new_none: "Công đoạn mới, chưa có báo công", card_actual_value: "Giá trị thực tế khoảng NT${{value}}", // _draft
      card_finish_recorded: "Đã ghi nhận hoàn tất", card_finish_close_pending: "Đang xử lý đóng công đoạn…", card_finish_close_confirm: "Đã ghi nhận hoàn tất nhưng chưa đóng xong công đoạn. Hãy bấm ‘Hoàn tất’ lần nữa, rồi khi hộp xác nhận hiện ra hãy chọn ‘Xác nhận, vẫn đóng công đoạn’.", card_finish_close_rejected: "Đóng công đoạn không thành công: {{reason}}. Hãy bấm Hoàn tất lần nữa.", // _draft
      finish_work_close_hint: "Sau khi báo hoàn tất thành công, hệ thống sẽ đóng công đoạn MES cũ và đưa công đoạn tiếp theo vào danh sách.", finish_close_applied: "Đã đóng công đoạn", finish_close_processing: "Đang xử lý", // _draft
      finish_close_overlay_wait: "Đang đóng công đoạn, vui lòng đợi (khoảng 5 giây)", // _draft
      finish_close_overlay_done: "✔ Đã đóng công đoạn", // _draft
      finish_close_applied_short: "Thiếu {{quantity}} sản phẩm, đã đóng công đoạn và nhập kho theo số thực làm", // _draft
      finish_close_applied_detail: "Báo cáo hoàn tất đã được lưu; công đoạn MES cũ đã đóng.", // _draft
      finish_close_rejected_title: "Chưa đóng được công đoạn", // _draft
      station_close_already_closed_title: "Công đoạn đã được đóng từ trước", // _draft: 待確認
      station_close_already_closed_fallback: "Công đoạn này đã được đóng xong từ trước, không cần đóng lại. Vui lòng tải lại màn hình.", // _draft: 待確認
      card_finish_close_already_closed: "Đã đóng từ trước, không cần đóng lại", // _draft: 待確認
      finish_close_zero_reported: "Công đoạn này chưa có số lượng báo cáo nên chưa thể hoàn tất và đóng công đoạn; vui lòng báo cáo trước.", // _draft
      finish_close_lock_timeout: "Lần này chưa đóng được vì hệ thống đang bận; bạn có thể bấm lại.", // _draft
      finish_close_still_running: "Mục này vẫn đang sản xuất nên chưa đóng công đoạn; vui lòng dừng máy rồi thử lại.", // _draft
      finish_close_unknown: "Báo cáo hoàn tất đã thành công nhưng chưa đóng được công đoạn; vui lòng kiểm tra trạng thái MES cũ.", finish_close_confirm_previous: "Xác nhận, vẫn đóng công đoạn", finish_close_confirm_sending: "Đang xác nhận đóng công đoạn…", finish_close_confirm_sending_detail: "Đã xác nhận vẫn đóng công đoạn; đang chờ nhà máy xử lý.", finish_close_confirm_cancelled: "Đã hủy đóng công đoạn", finish_close_confirm_cancelled_detail: "Lần này không gửi lại lệnh đóng công đoạn.", // _draft
      short_completion_question: "Số thực tế ít hơn kế hoạch (thiếu {{quantity}} sản phẩm): hoàn tất giao thiếu?", // _draft
      short_completion_material: "Thiếu vật liệu", // _draft
      short_completion_scrap: "Phế phẩm", // _draft
      short_completion_none: "Không thiếu hàng (tùy chọn)", // _draft
      short_completion_other: "Khác", // _draft
      short_completion_note: "Vui lòng ghi lý do (tối đa 500 ký tự)", // _draft
      short_completion_reason_required: "Vui lòng chọn lý do giao thiếu.", // _draft
      short_completion_other_note_required: "Khi chọn Khác, phải nhập mô tả (tối đa 500 ký tự).", // _draft
      short_completion_disabled: "Chức năng hoàn tất giao thiếu chưa được bật; công đoạn chưa đóng.", // _draft
      short_completion_not_needed: "Số thực tế không ít hơn kế hoạch; không cần giao thiếu.", // _draft
      short_completion_reason_invalid: "Lý do hoặc mô tả giao thiếu không hợp lệ; công đoạn chưa đóng.", // _draft
      short_completion_warning: "Công đoạn tiếp theo đã được nhận; số lượng chưa điều chỉnh. Vui lòng báo kế hoạch sản xuất.", // _draft
      close_short_guard_title: "Lệnh này còn {{quantity}} sản phẩm chưa làm xong", // _draft
      close_short_guard_step_full: "Máy này đã làm {{own}} sản phẩm. Tính cả các máy khác, công đoạn này đã đủ số lượng.", // _draft
      close_short_guard_title_unknown: "Lệnh này vẫn chưa làm xong", // _draft
      close_short_guard_body: "Bấm Hoàn tất = kết thúc công đoạn này trên máy này; máy khác không thể tiếp quản. Muốn máy khác làm tiếp, hãy bấm “Chỉ dừng máy”.", // _draft
      close_short_guard_stop: "Chỉ dừng máy (để máy khác tiếp quản)", // _draft
      close_short_guard_stop_no_takeover: "Chỉ dừng máy", // _draft
      close_short_guard_finish: "Xác nhận hoàn tất", // _draft
      close_short_guard_cancel: "Quay lại sửa số lượng", // _draft
      close_short_guard_need_reason: "Số lượng ít hơn lệnh sản xuất: vui lòng chọn lý do giao thiếu rồi gửi lại.", // _draft
      close_short_guard_no_stop: "Thẻ máy này không có nút “Dừng máy”; hãy quay lại thẻ máy bấm Dừng máy hoặc báo quản lý.", // _draft
      standard_finish_same_title: "Có thể tiếp tục công đoạn kế tiếp trên máy này",
      standard_finish_same_body: "Công đoạn kế tiếp {{name}} ({{class}}) đã sẵn sàng để nhận.",
      standard_finish_other_title: "Công đoạn kế tiếp thuộc bộ phận khác",
      standard_finish_other_body: "Công đoạn kế tiếp {{name}} ({{class}}) không được gia công trên máy này.",
      standard_finish_outsource_title: "Công đoạn kế tiếp là gia công ngoài",
      standard_finish_outsource_body: "Công đoạn kế tiếp {{name}} sẽ được xử lý theo quy trình gia công ngoài.",
      standard_finish_last_title: "Đây là công đoạn cuối",
      standard_finish_last_body: "Tất cả các công đoạn của lệnh sản xuất này đã hoàn tất.",
      standard_finish_qty: "Có thể làm {{available}} / kế hoạch {{plan}} sản phẩm",
      standard_finish_claim: "Nhận công đoạn kế tiếp",
      standard_finish_claiming: "Đang yêu cầu nhà máy giao cho máy này…",
      standard_finish_claim_pending: "Đang nhận việc…", // _draft
      standard_finish_claim_success: "Đã nhận việc; có thể bắt đầu ngay.",
      standard_finish_claim_step_success: "Đã nhận công đoạn {{step}} thành công.", // _draft
      finish_success_title: "✅ Hoàn tất thành công", // _draft
      finish_success_detail: "Công đoạn {{step}} {{process}} / Tổng công đoạn này {{quantity}} sản phẩm", // _draft
      finish_success_next: "Công đoạn tiếp theo: công đoạn {{step}} {{name}}, có thể làm {{quantity}} sản phẩm", // _draft
      standard_finish_combo_title: "Nhận công đoạn kế tiếp và bắt đầu",
      standard_finish_combo_question: "Công đoạn {{done}} đã hoàn tất. Nhận công đoạn {{next}} (tổng {{total}} công đoạn, có thể làm {{available}} sản phẩm) và bắt đầu ngay?",
      standard_finish_combo_claim_start: "Nhận và bắt đầu",
      standard_finish_combo_claim_only: "Chỉ nhận, bắt đầu sau",
      standard_finish_combo_decline: "Không nhận",
      standard_finish_combo_zero: "Số lượng đạt của công đoạn trước là 0; có thể nhận nhưng không thể báo sản lượng.",
      standard_finish_combo_success: "Đã nhận việc và bắt đầu.",
      standard_finish_combo_start_failed: "Đã nhận việc nhưng chưa bắt đầu thành công; vui lòng bấm Bắt đầu",
      standard_finish_combo_sync_failed: "Đã nhận việc nhưng trạng thái lệnh chưa đồng bộ; vui lòng bấm Bắt đầu.",
      standard_finish_retry: "Thử nhận lại",
      standard_finish_network_error: "Mất kết nối; chưa xác nhận được việc nhận đơn. Vui lòng thử lại.",
      standard_finish_already_claimed_machine: "Công đoạn kế tiếp đã được máy {{machine}} nhận; vui lòng chọn lệnh khác.", // _draft
      standard_finish_already_claimed: "Công đoạn kế tiếp đã được máy khác nhận; vui lòng chọn lệnh khác.", // _draft
      standard_finish_not_eligible: "Máy này không thể nhận công đoạn này; vui lòng chọn lệnh khác.", // _draft
      standard_finish_stale: "Dữ liệu công đoạn kế tiếp đã thay đổi; vui lòng hoàn tất lại hoặc chọn lệnh khác.", // _draft
      standard_finish_disabled: "Chức năng nhận công đoạn kế tiếp chưa được mở; vui lòng chọn lệnh khác.", // _draft
      standard_finish_claim_failed: "Không thể nhận công đoạn kế tiếp; vui lòng chọn lệnh khác.", // _draft
      standard_finish_sync_pending: "Đang đồng bộ, vui lòng đợi", // _draft
      takeover_sync_pending: "Đã tiếp nhận, dữ liệu đang đồng bộ, vui lòng đợi vài giây rồi xem lại", // _draft
      pick_order: "Chọn lệnh", // _draft
      pick_order_new: "Lệnh mới", // _draft
      pick_order_old: "Lệnh cũ", // _draft
      pick_order_note: "Chọn lệnh chỉ gắn lệnh vào máy này, chưa bắt đầu; muốn bắt đầu làm hãy bấm “Bắt đầu”.", // _draft
      pick_order_none: "Hiện không có lệnh nào để làm", // _draft
      pick_order_search_placeholder: "Tìm số lệnh / mã hàng / tên hàng", // _draft
      pick_order_search_count: "Phù hợp {{matches}} / tổng {{total}} phiếu", // _draft
      pick_order_search_none: "Không tìm thấy lệnh phù hợp", // _draft
      pick_order_search_clear: "Xóa", // _draft
      replace_stopped_sent_press_start: "Đã đổi lệnh, vui lòng bấm Bắt đầu", // _draft
      pick_order_confirm: "Gắn lệnh {{order}} công đoạn {{step}} vào máy {{machine}}? (Sau khi gắn phải bấm “Bắt đầu” mới tính là bắt đầu)", // _draft
      standard_finish_start: "Bắt đầu",
      standard_finish_other_order: "Chọn lệnh khác",
      standard_finish_skip: "Chưa nhận, về trang chủ", // _draft
      abnormal_report: "Báo cáo bất thường",
      inspection_status_loading: "Đang tải trạng thái kiểm tra", // _draft
      inspection_status_error: "Không thể tải trạng thái kiểm tra", // _draft
      inspection_status_missing: "Hôm nay chưa kiểm tra", // _draft
      inspection_status_skipped: "Hôm nay được miễn kiểm tra", // _draft
      inspection_status_fail: "Kiểm tra hôm nay bất thường {{time}}", // _draft
      inspection_status_pass: "Hôm nay đã kiểm tra {{time}}", // _draft
      inspection_status_open_abnormal: "Mở báo cáo bất thường", // _draft
      machine_current_counter: "Số tích lũy hiện tại của máy",
      machine_order_total: "Tổng số hiện đang hiển thị trên máy (đơn này)",
      report_total_preview_plain: "Hệ thống đã báo {{reported}} → sau khi gửi = {{total}}; lần này {{good}} hàng tốt, {{fail}} hàng lỗi",
      report_total_preview: "Hệ thống đã báo {{reported}} → sau khi gửi = {{total}}; lần này {{good}} hàng tốt, {{fail}} hàng lỗi (trong số hàng tốt có {{backfill}} sản phẩm ca trước chưa báo)",
      report_total_unavailable: "Tạm thời không thể đối chiếu số lượng đã báo, vui lòng bấm lại sau",
      counter_zero_report: "Lần này tăng 0 sản phẩm, không cần báo.",
      good_quantity: "Số lượng đạt",
      counter_preview: "Tích lũy {{current}}｜Lần trước {{baseline}}｜Lần này {{delta}}{{message}}",
      counter_loading: "Đang đọc mốc bộ đếm máy hôm nay…",
      counter_load_error: "Không đọc được mốc bộ đếm máy hôm nay. Vui lòng kiểm tra kết nối rồi mở lại báo cáo.",
      counter_current_required: "Vui lòng nhập số tích lũy hiện tại của máy.",
      counter_baseline_required: "Hôm nay chưa có mốc bắt đầu hoặc báo cáo; hãy bấm bắt đầu hoặc nhập mốc thủ công.",
      counter_non_positive: "Số tích lũy {{current}} phải lớn hơn lần trước {{baseline}}; chênh lệch lần này phải lớn hơn 0.",
      counter_rate_warning: "Theo thời gian gia công, khoảng này tối đa khoảng {{max}} sản phẩm; bạn báo {{quantity}} sản phẩm, vui lòng kiểm tra",
      report_qty_sanity_confirm: "Lệnh này có {{total}} sản phẩm, sau khi bạn điền sẽ thành {{after}} sản phẩm. Bạn chắc là không gõ nhầm chứ?",
      report_qty_jump_confirm: "Lần này thêm {{quantity}} sản phẩm, nhiều hơn dự kiến rất nhiều. Bạn có chắc đây là số của lệnh này không?",
      home_overtime_title: "Máy đã có thao tác tối nay",
      home_overtime_note: "Tăng ca không cần bấm bắt đầu; máy sẽ xuất hiện sau khi báo công.",
      home_overtime_empty: "Hiện không có máy có thao tác thực tế sau 17:30.",
      overtime_start_active: "Đang làm tăng ca từ {{time}}",
      counter_manual_help: "Không tìm thấy mốc bắt đầu hoặc báo cáo hôm nay. Hãy bấm bắt đầu trước; nếu hiện trường có mốc trên giấy, có thể nhập tay và lưu cùng báo cáo này.",
      fail_reason_group_processed: "Lỗi sau khi gia công (máy này làm hỏng)", // _draft
      fail_reason_group_unprocessed: "Lỗi chưa gia công (hỏng từ trước)", // _draft
      fail_reason_note_first: "Hãy ghi lý do", // _draft
      fail_reason_stop_note: "(Đã chọn lý do lỗi \"Khác\", hãy ghi lý do ở đây)", // _draft
      defect_kind_processed: "Lỗi đã gia công (ĐÃ tính trong tổng số máy)", // _draft
      defect_kind_unprocessed: "Lỗi chưa gia công (KHÔNG tính trong tổng số máy)", // _draft
      defect_kind_reason: "Lý do", // _draft
      defect_kind_reason_pick: "Chọn lý do", // _draft
      defect_kind_other: "Khác (tự ghi)", // _draft
      defect_kind_note: "Tự ghi lý do", // _draft
      defect_kind_sum_good: "Hàng đạt {{good}} = Tổng máy {{total}} − đã báo {{done}}{{note}} − lỗi đã gia công {{processed}}", // _draft
      defect_kind_sum_done_note: " (ngoài ra {{n}} lỗi chưa gia công không tính trong tổng)", // _draft
      defect_kind_sum_bad: "Tổng lỗi {{bad}}: đã gia công {{processed}}, chưa gia công {{unprocessed}} (lỗi chưa gia công không trừ vào hàng đạt)", // _draft
      defect_kind_reported: "Trong đó lỗi chưa gia công {{n}}", // _draft
      defect_kind_total_label: "Tổng số hiện tại trên máy (phiếu này, gồm lỗi đã gia công)", // _draft
      defect_kind_exceeds_added: "Số lỗi đã gia công nhiều hơn số tăng thêm lần này, hãy kiểm tra", // _draft
      defect_kind_unknown: "Không đọc được số lỗi chưa gia công đã báo; khi có hàng lỗi thì tạm thời chưa gửi được, hãy báo bộ phận kế hoạch", // _draft
      defect_kind_mismatch: "Số lỗi chưa gia công đã báo nhiều hơn tổng lỗi đã báo, dữ liệu không khớp; tạm thời chưa báo được, hãy báo bộ phận kế hoạch", // _draft
      defect_kind_err_integer: "Số lỗi phải là số nguyên", // _draft
      defect_kind_err_reason_processed: "Hãy chọn lý do lỗi đã gia công", // _draft
      defect_kind_err_note_processed: "Hãy ghi lý do lỗi đã gia công", // _draft
      defect_kind_err_reason_unprocessed: "Hãy chọn lý do lỗi chưa gia công", // _draft
      defect_kind_err_note_unprocessed: "Hãy ghi lý do lỗi chưa gia công", // _draft
      defect_kind_confirm_split: " (đã gia công {{processed}}, chưa gia công {{unprocessed}})", // _draft
      op_rej_invalid_stop_reason: "Lý do dừng máy này chưa được bật; lần này chưa dừng máy và số lượng cũng chưa được gửi. Hãy chọn lý do khác rồi gửi lại.", // _draft
      report_fail_reason_label: "Lý do lỗi (bắt buộc khi có sản phẩm lỗi)", // _draft
      report_fail_reason_placeholder: "Chọn lý do lỗi", // _draft
      report_fail_reason_required: "Khi có số lượng lỗi, phải chọn lý do lỗi.", // _draft
      report_fail_reason_other_note_required: "Khi chọn Khác, phải ghi một câu giải thích trong phần ghi chú.", // _draft
      report_fail_reason_note_label: "Giải thích lý do khác", // _draft
      required: "Bắt buộc",
      optional: "Không bắt buộc",
      submit_report: "Gửi báo công", // _draft
      preview_and_submit: "Xem trước và gửi",
      reload_guard_config: "Tải lại cấu hình",
      pause_work: "Tạm dừng gia công",
      open_camera: "Mở camera chụp ảnh",
      no_photo: "Chưa chụp ảnh",
      common_timeout: "Kết nối quá thời gian. Vui lòng thử lại sau.",
      common_error: "Đã xảy ra lỗi. Vui lòng thử lại sau.",
      asm_title: "Báo công trạm lắp ráp",
      asm_short_question: "Phiếu này còn thiếu {{short}} cái chưa lắp (phiếu {{planned}}, đã làm {{done}}). Chắc chắn hoàn thành thiếu? Hãy chọn lý do.",
      asm_short_submit: "Xác nhận hoàn thành thiếu",
      asm_short_not_enabled: "Phiếu này còn thiếu {{short}} cái; trạm này chưa mở hoàn thành thiếu, hãy lắp đủ hoặc báo kế hoạch.",
      asm_err_short_reason_required: "Hoàn thành thiếu phải chọn lý do.",
      asm_err_short_note_required: "Chọn “Khác” phải ghi một câu giải thích.",
      asm_err_progress_unknown: "Tạm thời không đọc được số đã báo nên chưa xác nhận đủ số; hãy tải lại rồi hoàn thành.",
      asm_entry: "Báo công lắp ráp ({{stations}})",
      asm_flag_off: "Báo công trạm lắp ráp bằng máy tính bảng chưa mở.",
      asm_hint: "Mỗi phiếu trên trạm bấm riêng: Bắt đầu → Báo công (lần này làm xong bao nhiêu) → Hoàn thành. Có thể chọn nhiều người báo công.",
      asm_demo: "Chế độ demo: không ghi dữ liệu nào.",
      asm_refresh: "Tải lại",
      asm_load_failed: "Đọc dữ liệu thất bại",
      asm_role_note: "Báo công cần đăng nhập bằng tài khoản công nhân; tài khoản này chỉ xem.",
      asm_no_operators: "Chưa có nhân viên nào được liên kết mã MES cũ; hãy nhờ quản lý thêm liên kết mã nhân viên.",
      asm_order_count: "Trên trạm hiện có {{count}} phiếu",
      asm_no_orders: "Trên trạm hiện không có phiếu được giao.",
      asm_line_all: "Tất cả",
      asm_line_valve: "Kiểm tra van",
      asm_line_pump: "Kiểm tra bơm",
      asm_line_other: "Chưa phân loại",
      asm_state_running: "Đang sản xuất",
      asm_state_stopped: "Tạm dừng",
      asm_state_notStarted: "Chưa bắt đầu",
      asm_step: "Công đoạn {{step}}",
      asm_reported: "Đã báo tốt {{good}} · lỗi {{fail}} / đặt {{total}}",
      asm_missing_identity: "Thiếu liên kết MES cũ ({{fields}}); phiếu này tạm chưa thao tác trên máy tính bảng được, hãy báo quản lý.",
      asm_report_closed: "Nhà máy chưa mở báo công bằng máy tính bảng cho trạm này.",
      asm_report_unavailable: "Cài đặt báo công chưa đồng bộ, tạm thời chưa báo công được.",
      asm_start: "Bắt đầu",
      asm_start_confirm: "Xác nhận bắt đầu",
      asm_report: "Báo công",
      asm_finish: "Hoàn thành",
      asm_close_disabled_last_station: "Công đoạn cuối: hãy nhờ bộ phận kế hoạch đóng trạm trong MES cũ.", // _draft: 待確認
      asm_good_label: "Lần này làm xong bao nhiêu (hàng tốt)",
      asm_bad_label: "Lần này bao nhiêu hàng lỗi",
      asm_finish_question: "{{order}} đã làm xong hết ở trạm này? Điền luôn số làm lần cuối (không có thì để trống).",
      asm_finish_good_label: "Lần cuối làm xong bao nhiêu (hàng tốt, không có thì để trống)",
      asm_operators_label: "Người báo công (chọn nhiều được, mỗi người chọn tên mình)",
      asm_me: "Tôi",
      asm_submit: "Gửi báo công",
      asm_finish_submit: "Xác nhận hoàn thành và đóng trạm",
      asm_sending: "Đang gửi, vui lòng chờ…",
      asm_previewing: "Nhà máy đang kiểm tra…",
      asm_writing: "Nhà máy đang ghi…",
      asm_closing: "Đang đóng trạm…",
      asm_result_unknown: "Chưa có kết quả; đừng bấm lại, hãy xem giấy điện tử hoặc hỏi bộ phận kế hoạch.",
      asm_pending_report: "Phiếu này còn báo công đang gửi; hãy chờ gửi xong rồi báo.",
      asm_needs_confirm: "Cần xác nhận, hãy xem thông báo bên trên.",
      asm_ack_confirm: "Đã kiểm tra đúng, gửi",
      asm_ack_cancelled: "Đã hủy, lần này chưa báo công.",
      asm_report_failed: "Chưa báo được: ",
      reported_baseline_changed: "Số lượng đã báo đã thay đổi, hãy làm mới rồi báo công lại",
      asm_applied: "✓ Đã báo công: tốt {{good}}, lỗi {{bad}} (người báo: {{names}})",
      asm_applied_late: "MES cũ đã ghi lần báo này (phản hồi chậm); đừng bấm lại, hãy xem giấy điện tử hoặc hỏi kế hoạch.",
      asm_record_unconfirmed: "(Bản ghi App chưa xác nhận; đừng gửi lại số lượng)",
      asm_closed: "Đã hoàn thành và đóng trạm.",
      asm_close_failed: "Chưa đóng trạm được: ",
      asm_err_qty_invalid: "Số lượng phải là số nguyên từ 0 trở lên.",
      asm_err_qty_required: "Hãy điền số làm xong lần này (hoặc số hàng lỗi).",
      asm_err_reason_required: "Khi có hàng lỗi, hãy chọn lý do lỗi.",
      asm_err_note_required: "Hãy ghi một câu lý do rồi gửi.",
      asm_err_note_too_long: "Ghi chú không quá 500 ký tự.",
      asm_err_operator_required: "Hãy chọn người báo công (ít nhất một người).",
      asm_err_operator_too_many: "Tối đa 10 người báo công.",
      asm_block_qty_exceeds: "Số lượng lần này nhiều hơn số được báo; hãy kiểm tra lại.",
      asm_block_qty_invalid: "Số lượng không đúng; hãy kiểm tra lại.",
      asm_block_not_started: "Phiếu này chưa bắt đầu; hãy bấm Bắt đầu rồi mới báo công.",
      login_timeout: "Quá thời gian đăng nhập. Vui lòng đăng nhập lại.",
      return_claim_button: "Nhận nhầm, trả lại", // _draft
      return_claim_title: "Xác nhận trả lại phiếu này", // _draft
      return_claim_explain_pool: "Phiếu này sẽ quay về danh sách chờ làm, người khác có thể nhận.", // _draft
      return_claim_explain_machine: "Máy này sẽ không còn phiếu nào.", // _draft
      return_claim_explain_no_report: "Không báo công và không ghi số lượng nào.", // _draft
      return_claim_on_behalf: "Bạn đang trả thay với quyền quản trị／kế hoạch; thao tác này sẽ ghi tên bạn.", // _draft
      return_claim_field_machine: "Máy", // _draft
      return_claim_field_order: "Số phiếu", // _draft
      return_claim_field_step: "Công đoạn", // _draft
      return_claim_step_value: "Công đoạn {{step}}", // _draft
      return_claim_reason_label: "Lý do trả lại (bắt buộc)", // _draft
      return_claim_reason_required: "Trả thay phải ghi lý do; hãy ghi một câu.", // _draft
      return_claim_reason_too_long: "Lý do quá dài, tối đa 500 ký tự.", // _draft
      return_claim_confirm: "Xác nhận trả lại", // _draft
      return_claim_close: "Đóng", // _draft
      return_claim_close_later: "Đóng trước (kết quả sẽ hiện trên thẻ máy)", // _draft
      return_claim_checking: "Đang kiểm tra tình trạng mới nhất của phiếu…", // _draft
      return_claim_fresh_changed: "Tình trạng phiếu đã thay đổi (đã bắt đầu, đã có báo công, hoặc không còn ở máy này) nên không trả lại được. Hãy tải lại màn hình.", // _draft
      return_claim_fresh_failed: "Không đọc được dữ liệu mới nhất của phiếu nên chưa trả lại được. Hãy kiểm tra mạng rồi tải lại màn hình.", // _draft
      return_claim_sending: "Đang gửi…", // _draft
      return_claim_waiting: "Đã gửi, đang chờ nhà máy xử lý. Vui lòng chờ, đừng bấm lại.", // _draft
      return_claim_processing: "Nhà máy đang xử lý, vui lòng chờ.", // _draft
      return_claim_card_pending: "Đang trả lại, chờ nhà máy xử lý…", // _draft
      return_claim_card_slow: "Đã gửi trả lại khá lâu mà chưa có kết quả; hãy hỏi bộ phận kế hoạch.", // _draft
      return_claim_uncertain: "Mạng không ổn định, chưa biết đã gửi được chưa. Bấm “Gửi lại cùng lệnh” sẽ không trả lại hai lần.", // _draft
      return_claim_card_uncertain: "Trả lại: lần gửi trước bị mất mạng, đang kiểm tra đã gửi được chưa.", // _draft
      return_claim_not_found: "Hiện không tìm thấy lệnh trả lại này, phiếu vẫn ở máy này. Muốn trả lại hãy bấm “Gửi lại cùng lệnh”; sẽ không bị trùng.", // _draft
      return_claim_resend: "Gửi lại cùng lệnh", // _draft
      return_claim_dismiss: "Không trả nữa", // _draft
      return_claim_applied: "Đã trả về danh sách chờ làm; máy này hiện không có phiếu.", // _draft
      return_claim_applied_reconciled: "Đã trả phiếu này về danh sách chờ làm; phiếu đang gắn trên máy này không thay đổi.", // _draft
      return_claim_old_tablet: "Máy tính bảng này quá cũ nên không dùng được chức năng này; hãy báo bộ phận kế hoạch.", // _draft
      return_claim_err_login: "Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại.", // _draft
      return_claim_err_role: "Tài khoản này không trả lại phiếu được; hãy dùng tài khoản công nhân, kế hoạch hoặc quản trị.", // _draft
      return_claim_err_account: "Tài khoản của bạn chưa được thiết lập đầy đủ nên không trả lại được. Hãy báo quản trị viên.", // _draft
      return_claim_err_admin_disabled: "Chức năng trả thay của quản trị／kế hoạch chưa mở; hãy báo quản trị viên.", // _draft
      return_claim_err_card_data: "Dữ liệu phiếu trên thẻ máy chưa đầy đủ; hãy tải lại màn hình, nếu vẫn lỗi hãy báo bộ phận kế hoạch.", // _draft
      return_claim_err_conflict: "Lệnh trả lại này khác với nội dung vừa gửi nên chưa được gửi. Hãy đóng lại, tải lại màn hình rồi xem lại.", // _draft
      return_claim_err_not_open: "Chức năng trả lại chưa mở; hãy nhờ bộ phận kế hoạch xử lý.", // _draft
      return_claim_err_station_not_open: "Máy này chưa mở chức năng trả lại; hãy nhờ bộ phận kế hoạch xử lý.", // _draft
      return_claim_err_stale: "Dữ liệu phiếu trên màn hình không còn khớp với hệ thống nên chưa trả lại. Hãy tải lại màn hình.", // _draft
      return_claim_err_machine_not_allowed: "Tài khoản của bạn không được thao tác máy này (khác bộ phận); hãy báo bộ phận kế hoạch.", // _draft
      return_claim_err_no_claim: "Phiếu này không còn ở trạng thái đã nhận (có thể đã được trả lại). Hãy tải lại màn hình.", // _draft
      return_claim_err_not_owner: "Phiếu này không phải do bạn nhận nên bạn không trả lại được. Hãy tìm người đã nhận hoặc bộ phận kế hoạch.", // _draft
      return_claim_err_claim_not_applied: "Việc nhận phiếu chưa được nhà máy xác nhận nên chưa trả lại được. Hãy chờ một hai phút rồi thử lại.", // _draft
      return_claim_err_started: "Phiếu này đã bắt đầu hoặc đã có báo công nên không trả lại được. Muốn đổi phiếu hãy báo bộ phận kế hoạch.", // _draft
      return_claim_err_in_flight: "Máy này còn một lệnh đang chờ nhà máy xử lý; hãy chờ có kết quả rồi thử lại.", // _draft
      return_claim_err_inconsistent: "Dữ liệu trên MES cũ không khớp nên hệ thống không dám trả lại. Hãy nhờ bộ phận kế hoạch xử lý.", // _draft
      return_claim_err_pool_missing: "Nhà máy không tìm thấy phiếu chờ làm này nên chưa trả lại. Hãy báo bộ phận kế hoạch.", // _draft
      return_claim_err_stale_command: "Nhà máy xử lý quá muộn nên lần này chưa trả lại, phiếu vẫn ở máy này. Nếu cần hãy bấm lại một lần.", // _draft
      return_claim_err_expired: "Quá 10 phút nhà máy vẫn chưa tiếp nhận nên lần này chưa trả lại, phiếu vẫn ở máy này. Nếu cần hãy bấm lại một lần.", // _draft
      return_claim_err_released: "Quản lý đã hủy lệnh trả lại này, chưa chắc đã trả được hay chưa. Hãy tải lại màn hình để xem phiếu của máy, hoặc hỏi bộ phận kế hoạch.", // _draft
      return_claim_busy: "Máy này có một lệnh trả lại phiếu đang chờ nhà máy xử lý; hãy chờ có kết quả rồi thao tác.", // _draft
      return_claim_err_busy_retry: "Hệ thống nhà máy đang bận nên lần này chưa trả lại, phiếu vẫn ở máy này. Hãy chờ một chút rồi bấm lại.", // _draft
      return_claim_err_internal_retry: "Nhà máy xử lý bị lỗi nên lần này chưa trả lại, phiếu vẫn ở máy này. Vài phút nữa hãy thử lại; nếu vẫn không được hãy báo bộ phận kế hoạch.", // _draft
      return_claim_err_outcome_unknown: "Chưa chắc kết quả ở nhà máy: phiếu này có thể đã được trả lại, cũng có thể vẫn ở máy này. Hãy tải lại màn hình để xem máy đang gắn phiếu nào; nếu không rõ hãy hỏi bộ phận kế hoạch.", // _draft
      return_claim_err_factory_problem: "Hệ thống nhà máy có vấn đề nên lần này chưa trả lại, phiếu vẫn ở máy này. Hãy nhờ bộ phận kế hoạch xử lý.", // _draft
      return_claim_err_generic: "Chưa trả lại được. Hãy tải lại màn hình để kiểm tra phiếu của máy; nếu vẫn không đúng hãy báo bộ phận kế hoạch.", // _draft
      switch_step_button: "Đổi công đoạn", // _draft
      switch_step_title: "Đổi công đoạn: {{order}}", // _draft
      switch_step_current: "Đang gắn: {{step}}", // _draft
      switch_step_choose: "Đổi sang công đoạn nào? (chỉ liệt kê các công đoạn của lệnh này trong danh sách chờ mà máy này nhận được)", // _draft
      switch_step_quantity: "{{quantity}} sản phẩm", // _draft
      switch_step_confirm: "Đổi sang công đoạn {{to}}", // _draft
      switch_step_confirm_none: "Hãy chọn công đoạn muốn đổi sang", // _draft
      switch_step_explain_return: "Công đoạn hiện tại (công đoạn {{from}}) sẽ được trả về danh sách chờ, người khác có thể nhận.", // _draft
      switch_step_explain_claim: "Công đoạn bạn chọn sẽ được gắn vào máy này.", // _draft
      switch_step_checking: "Đang đọc danh sách chờ mới nhất…", // _draft
      switch_step_pool_failed: "Không đọc được danh sách chờ mới nhất nên chưa thể đổi công đoạn. Hãy kiểm tra mạng rồi tải lại màn hình.", // _draft
      switch_step_no_other: "Trong danh sách chờ hiện không có công đoạn nào khác của lệnh này mà máy này nhận được, nên không đổi được.", // _draft
      switch_step_progress_return: "Đang đổi công đoạn (1/2): đang trả công đoạn {{from}} về danh sách chờ, chờ nhà máy xử lý. Vui lòng chờ, đừng bấm nhiều lần.", // _draft
      switch_step_progress_claim: "Đang đổi công đoạn (2/2): công đoạn {{from}} đã được trả lại, đang nhận công đoạn {{to}}…", // _draft
      switch_step_card_pending: "Đang đổi công đoạn, chờ nhà máy xử lý…", // _draft
      switch_step_busy: "Máy này đang đổi công đoạn; hãy chờ có kết quả rồi thao tác.", // _draft
      switch_step_done: "Đã đổi sang công đoạn {{to}}. Công đoạn {{from}} ban đầu đã được trả về danh sách chờ.", // _draft
      switch_step_not_switched: "Chưa đổi công đoạn, máy này vẫn giữ công đoạn {{from}} ban đầu.", // _draft
      switch_step_stopped_unsure: "Việc đổi công đoạn đã dừng, hệ thống chưa nhận công đoạn {{to}} cho bạn.", // _draft
      switch_step_stopped_uncertain: "Tạm dừng đổi công đoạn: chưa biết việc trả lại có thành công không nên hệ thống chưa nhận công đoạn {{to}} cho bạn. Khi việc trả lại có kết quả, hãy vào «Chọn lệnh» để tự nhận.", // _draft
      switch_step_stopped_after_return: "Việc đổi công đoạn đã dừng từ trước nên hệ thống không tự nhận công đoạn {{to}}. Hãy vào «Chọn lệnh» để tự nhận.", // _draft
      switch_step_claim_failed: "Công đoạn ban đầu đã được trả về danh sách chờ, máy này hiện không có lệnh; chưa nhận được công đoạn {{to}} ({{reason}}). Hãy vào «Chọn lệnh» để nhận lại.", // _draft
      switch_step_claim_failed_reconciled: "Công đoạn ban đầu đã được trả về danh sách chờ, lệnh đang gắn trên máy này không bị thay đổi; chưa nhận được công đoạn {{to}} ({{reason}}). Hãy vào «Chọn lệnh» để nhận lại.", // _draft
      switch_step_claim_uncertain: "Công đoạn ban đầu đã được trả về danh sách chờ; chưa chắc đã nhận được công đoạn {{to}} hay chưa (mạng không ổn định). Hãy tải lại màn hình để xem máy đang gắn lệnh nào; nếu chưa có, hãy vào «Chọn lệnh» để nhận lại.", // _draft
      switch_step_claimed_refresh_failed: "Đã đổi sang công đoạn {{to}} (công đoạn {{from}} ban đầu đã được trả về danh sách chờ), nhưng màn hình chưa cập nhật được. Hãy tải lại màn hình.", // _draft
      switch_step_reason_taken: "máy khác đã nhận mất", // _draft
      switch_step_reason_not_in_pool: "công đoạn này không còn trong danh sách chờ", // _draft
      switch_step_reason_not_eligible: "máy này không làm được công đoạn này", // _draft
      switch_step_reason_machine_busy: "trên hệ thống máy này vẫn còn lệnh chưa xong", // _draft
      switch_step_reason_pool_unread: "không đọc được danh sách chờ mới nhất", // _draft
      switch_step_reason_late: "nhà máy phản hồi quá chậm nên hệ thống không tự nhận", // _draft
      switch_step_reason_unknown_mode: "hệ thống không hiểu phản hồi của nhà máy nên không tự nhận", // _draft
      switch_step_reason_login: "phiên đăng nhập đã hết hạn", // _draft
      switch_step_reason_not_open: "chức năng nhận lệnh chưa được mở", // _draft
      switch_step_reason_busy: "một lệnh nhận khác đang được xử lý", // _draft
      switch_step_reason_generic: "hệ thống chưa nhận được", // _draft
      switch_step_reason_machine_not_idle: "trên hệ thống máy này không ở trạng thái rảnh", // _draft
      // 換道次（switch step，第 2 階段：已開工）
      switch_step_started_button: "Đổi công đoạn", // _draft
      switch_step_started_title: "Đổi công đoạn: {{order}}", // _draft
      switch_step_started_current: "Đang gán: {{step}} (đã bắt đầu, chưa báo sản lượng)", // _draft
      switch_step_started_choose: "Đổi sang công đoạn nào? (cùng phiếu, chưa làm xong, không gán ở máy khác)", // _draft
      switch_step_started_tag_pool: "Kho chờ làm", // _draft
      switch_step_started_tag_unpooled: "Không có trong kho chờ làm", // _draft
      switch_step_started_confirm_text: "Máy này đang làm {{order}} công đoạn {{from}} (đã bắt đầu, chưa báo sản lượng). Đổi sang công đoạn {{to}}?", // _draft
      switch_step_started_explain_stop: "Hệ thống sẽ: ① dừng công đoạn {{from}}, không ghi số lượng nào; ② trả công đoạn {{from}} về kho chờ làm.", // _draft
      switch_step_started_explain_set: "③ Gán công đoạn bạn chọn vào máy này. Đổi xong hãy bấm “Bắt đầu”.", // _draft
      switch_step_started_confirm: "Đổi sang công đoạn {{to}}", // _draft
      switch_step_started_confirm_none: "Hãy chọn công đoạn cần đổi sang", // _draft
      switch_step_started_sending: "Đang gửi…", // _draft
      switch_step_started_checking: "Đang đọc dữ liệu mới nhất của máy và phiếu này…", // _draft
      switch_step_started_fresh_changed: "Phiếu hoặc công đoạn của máy này đã thay đổi, không thể đổi. Hãy tải lại màn hình.", // _draft
      switch_step_started_fresh_failed: "Không đọc được dữ liệu mới nhất của máy này nên chưa thể đổi công đoạn. Hãy kiểm tra mạng rồi tải lại màn hình.", // _draft
      switch_step_started_list_failed: "Không đọc được các công đoạn khác của phiếu này nên chưa thể đổi. Hãy kiểm tra mạng rồi tải lại màn hình.", // _draft
      switch_step_started_read_failed: "Đọc dữ liệu thất bại, hãy thử lại.", // _draft
      switch_step_started_no_other: "Phiếu này hiện không có công đoạn nào để đổi sang (đã xong, ở máy khác hoặc không có trong kho chờ làm). Hãy báo bộ phận kế hoạch.", // _draft
      switch_step_started_on_behalf: "Bạn đang đổi công đoạn thay với quyền quản trị／kế hoạch; thao tác này sẽ ghi tên bạn.", // _draft
      switch_step_started_reason_label: "Lý do đổi công đoạn (bắt buộc)", // _draft
      switch_step_started_reason_required: "Hãy ghi lý do đổi công đoạn.", // _draft
      switch_step_started_reason_too_long: "Lý do tối đa 500 ký tự.", // _draft
      switch_step_started_progress: "Đang đổi công đoạn, chờ nhà máy xử lý (khoảng 10–30 giây). Đừng bấm lại.", // _draft
      switch_step_started_card_pending: "Đang đổi công đoạn ({{from}} → {{to}}), chờ nhà máy xử lý…", // _draft
      switch_step_started_busy: "Máy này đang đổi công đoạn; hãy chờ có kết quả rồi thao tác.", // _draft
      switch_step_started_waiting: "Đã gửi, chờ nhà máy tiếp nhận…", // _draft
      switch_step_started_processing: "Nhà máy đang xử lý…", // _draft
      switch_step_started_done: "Đã đổi sang công đoạn {{to}}, hãy bấm “Bắt đầu” để làm. Công đoạn {{from}} đã trả về kho chờ làm, không ghi số lượng nào.", // _draft
      switch_step_started_done_plain: "Đã đổi sang công đoạn {{to}}, hãy bấm “Bắt đầu” để làm. Công đoạn {{from}} không ghi số lượng nào.", // _draft
      switch_step_started_unpooled_notice: "Lưu ý: công đoạn {{from}} hiện không ở máy nào và cũng không có trong kho chờ làm. Bộ phận kế hoạch hãy dùng “Gán vào máy này” để sắp xếp lại.", // _draft
      switch_step_started_unpooled_card: "Cần sắp xếp: {{order}} công đoạn {{from}} hiện không ở máy nào và không có trong kho chờ làm (gỡ ra khi {{machine}} đổi sang công đoạn {{to}}). Bộ phận kế hoạch hãy dùng “Gán vào máy này” để sắp xếp lại.", // _draft
      switch_step_started_unpooled_dismiss: "Đã sắp xếp, ẩn đi", // _draft
      switch_step_started_uncertain: "Chưa chắc lệnh đổi công đoạn đã gửi được chưa (mạng chập chờn), hệ thống sẽ tiếp tục kiểm tra. Muốn gửi lại hãy bấm “Gửi lại cùng lệnh”, sẽ không đổi hai lần.", // _draft
      switch_step_started_not_found: "Không tìm thấy lệnh đổi công đoạn này, có lẽ chưa gửi được; máy vẫn ở công đoạn {{from}}. Có thể gửi lại cùng lệnh hoặc ẩn đi.", // _draft
      switch_step_started_resend: "Gửi lại cùng lệnh", // _draft
      switch_step_started_dismiss: "Ẩn đi", // _draft
      switch_step_started_old_tablet: "Trình duyệt của máy tính bảng này quá cũ, không thể đổi công đoạn. Hãy báo bộ phận kế hoạch.", // _draft
      switch_step_started_unsure: "Kết quả đổi công đoạn chưa chắc chắn. Hãy tải lại để xem máy đang ở công đoạn nào; đừng bấm lại.", // _draft
      switch_step_started_err_login: "Phiên đăng nhập đã hết hạn nên chưa đổi. Hãy đăng nhập lại.", // _draft
      switch_step_started_err_role: "Tài khoản này không thể đổi công đoạn.", // _draft
      switch_step_started_err_account: "Dữ liệu tài khoản chưa đủ (ví dụ thiếu mã nhân viên MES cũ), không thể đổi công đoạn. Hãy báo bộ phận kế hoạch.", // _draft
      switch_step_started_err_admin_disabled: "Chức năng quản trị／kế hoạch đổi công đoạn thay chưa được mở.", // _draft
      switch_step_started_err_card_data: "Dữ liệu trên màn hình chưa đủ nên chưa gửi, máy không thay đổi. Hãy tải lại màn hình.", // _draft
      switch_step_started_err_conflict: "Nội dung lệnh đổi công đoạn khác với lần gửi trước nên chưa gửi. Hãy tải lại màn hình.", // _draft
      switch_step_started_err_not_open: "Chức năng đổi công đoạn (đã bắt đầu) chưa được mở nên chưa đổi. Máy vẫn ở công đoạn {{from}}.", // _draft
      switch_step_started_err_stale: "Phiếu hoặc công đoạn của máy này đã thay đổi nên chưa đổi. Hãy tải lại màn hình.", // _draft
      switch_step_started_err_machine_not_allowed: "Bạn không có quyền với máy này nên chưa đổi.", // _draft
      switch_step_started_err_not_owner: "Công đoạn {{from}} không phải do bạn nhận nên không thể đổi. Hãy báo người đã nhận hoặc bộ phận kế hoạch.", // _draft
      switch_step_started_err_claim_not_applied: "Nhà máy chưa xác nhận việc nhận công đoạn {{from}} nên chưa đổi. Hãy chờ một chút rồi bấm lại.", // _draft
      switch_step_started_err_no_pool_record: "Hệ thống không tìm thấy công đoạn {{from}} được nhận từ dòng nào của kho chờ làm nên không thể đổi trực tiếp. Máy vẫn ở công đoạn {{from}}. Hãy báo bộ phận kế hoạch.", // _draft
      switch_step_started_err_reported: "Công đoạn {{from}} đã có số lượng báo, không thể đổi công đoạn trực tiếp. Hãy báo bộ phận kế hoạch xử lý (sửa báo sản lượng).", // _draft
      switch_step_started_err_source_state: "Trạng thái hiện tại của công đoạn {{from}} không cho đổi (ví dụ đã hoàn thành hoặc chờ kiểm), chưa đổi. Hãy báo bộ phận kế hoạch.", // _draft
      switch_step_started_err_target_gone: "Công đoạn {{to}} không còn trong kho chờ làm hoặc không tìm thấy nên chưa đổi. Máy vẫn ở công đoạn {{from}}. Hãy tải lại màn hình rồi chọn lại.", // _draft
      switch_step_started_err_target_taken: "Công đoạn {{to}} đã ở máy khác hoặc đã bị máy khác nhận nên chưa đổi. Máy vẫn ở công đoạn {{from}}, trạng thái không đổi.", // _draft
      switch_step_started_err_target_taken_on: "Công đoạn {{to}} đã ở máy {{machine}} hoặc đã bị máy {{machine}} nhận nên chưa đổi. Máy vẫn ở công đoạn {{from}}, trạng thái không đổi.", // _draft
      switch_step_started_err_target_not_here: "Không thể gán công đoạn {{to}} vào máy này (lịch hoặc máy không khớp) nên chưa đổi. Máy vẫn ở công đoạn {{from}}.", // _draft
      switch_step_started_err_target_closed: "Công đoạn {{to}} đã đóng trạm nên chưa đổi. Máy vẫn ở công đoạn {{from}}.", // _draft
      switch_step_started_err_busy: "Máy này đang xử lý một lệnh khác, hãy thử lại sau.", // _draft
      switch_step_started_err_before_claim: "Công đoạn {{from}} đã từng bắt đầu trước lần nhận này nên không thể đổi trực tiếp. Hãy báo bộ phận kế hoạch.", // _draft
      switch_step_started_err_not_operator: "Bạn không có trong danh sách người vận hành của máy này nên không thể đổi công đoạn. Hãy báo người vận hành máy này hoặc bộ phận kế hoạch.", // _draft
      switch_step_started_err_state: "Trạng thái của máy này không rõ (ví dụ dừng do can thiệp) nên chưa đổi. Hãy báo bộ phận kế hoạch.", // _draft
      switch_step_started_err_target_not_pooled: "Công đoạn {{to}} không có trong kho chờ làm, người vận hành không thể tự gán vào máy này nên chưa đổi. Hãy báo bộ phận kế hoạch.", // _draft
      switch_step_started_err_source_not_pooled: "Công đoạn {{from}} do bộ phận kế hoạch gán vào máy này (không nhận từ kho chờ làm), người vận hành không thể tự đổi nên chưa đổi. Hãy báo bộ phận kế hoạch.", // _draft
      switch_step_started_err_inconsistent: "Dữ liệu nhà máy không khớp nên chưa đổi. Máy vẫn ở công đoạn {{from}}. Hãy báo bộ phận kế hoạch.", // _draft
      switch_step_started_err_busy_retry: "Hệ thống nhà máy đang bận nên chưa đổi, máy vẫn ở công đoạn {{from}}. Hãy chờ một chút rồi bấm lại.", // _draft
      switch_step_started_err_internal_retry: "Nhà máy gặp sự cố khi xử lý nên chưa đổi, máy vẫn ở công đoạn {{from}}. Hãy thử lại sau vài phút; nếu vẫn không được hãy báo bộ phận kế hoạch.", // _draft
      switch_step_started_err_factory_problem: "Hệ thống nhà máy có vấn đề nên chưa đổi, máy vẫn ở công đoạn {{from}}. Hãy báo bộ phận kế hoạch.", // _draft
      switch_step_started_err_expired: "Nhà máy quá lâu chưa xử lý nên lần này chưa đổi, máy vẫn ở công đoạn {{from}}. Nếu cần hãy bấm lại một lần.", // _draft
      switch_step_started_err_released: "Quản lý đã hủy lệnh đổi công đoạn này, kết quả chưa chắc chắn. Hãy tải lại màn hình để xem máy đang ở công đoạn nào; đừng bấm lại.", // _draft
      switch_step_started_err_generic: "Chưa đổi được. Hãy tải lại màn hình để xem máy đang ở công đoạn nào; nếu vẫn sai hãy báo bộ phận kế hoạch.", // _draft,
      prev_block_qty_station: "Đang chờ công đoạn trước {{station}} (công đoạn {{index}}, {{step}}): còn thiếu {{short}} sản phẩm. Hãy nhờ {{station}} báo công trước; nếu {{station}} đã làm xong mà chưa báo, hãy báo bộ phận kế hoạch.",
      prev_block_qty_station_noshort: "Đang chờ công đoạn trước {{station}} (công đoạn {{index}}, {{step}}). Hãy nhờ {{station}} báo công trước; nếu {{station}} đã làm xong mà chưa báo, hãy báo bộ phận kế hoạch.",
      prev_block_qty_outsource: "Đang chờ công đoạn thuê ngoài trước (công đoạn {{index}}, {{step}}, nhà cung cấp {{vendor}}): chưa nhận hàng. Hãy báo bộ phận kế hoạch xác nhận nhận hàng.",
      prev_block_qty_index: "Công đoạn trước (công đoạn {{index}}) chưa báo đủ. Hãy báo bộ phận kế hoạch.",
      prev_block_close_station: "Công đoạn trước {{station}} (công đoạn {{index}}) chưa đóng trạm. Hãy nhờ {{station}} đóng trạm hoặc báo bộ phận kế hoạch.",
      prev_block_close_generic: "Công đoạn trước chưa đóng trạm. Hãy báo bộ phận kế hoạch.",
      prev_block_receipt: "Công đoạn thuê ngoài trước ({{step}}, nhà cung cấp {{vendor}}) chưa nhận hàng. Hãy báo bộ phận kế hoạch xác nhận nhận hàng.",
      prev_block_notify: "Báo bộ phận kế hoạch",
      prev_block_notify_sending: "Đang báo…",
      prev_block_notify_sent: "Đã báo bộ phận kế hoạch; họ sẽ thấy trên trang quản lý.",
      prev_block_notify_already: "Vừa báo rồi; bộ phận kế hoạch sẽ thấy.",
      prev_block_notify_failed: "Chưa gửi được; hãy báo trực tiếp bộ phận kế hoạch.",
      prev_block_notify_unavailable: "Chức năng báo chưa sẵn sàng; hãy báo trực tiếp bộ phận kế hoạch.",
      prev_block_notify_not_allowed: "Máy này không thuộc bộ phận của bạn; hãy báo trực tiếp bộ phận kế hoạch.",
      prev_block_board_title: "Bị kẹt ở công đoạn trước (công nhân báo)",
      prev_block_board_empty: "Hiện không có thông báo nào.",
      prev_block_board_unavailable: "Không đọc được thông báo.",
      prev_block_board_row: "{{machine}} lệnh {{order}} công đoạn {{step}}",
      prev_block_board_count: "Đã báo {{count}} lần・gần nhất {{time}}",
      prev_block_board_resolve: "Đã xử lý",
      legacy_report_blocked_not_open: "Máy này chưa mở báo công trên APP; hãy báo trên MES cũ như trước.", // _draft
      legacy_report_blocked: "Máy này đã chuyển sang báo công thông minh; hiện không dùng được nên chưa gửi. Hãy báo bộ phận kế hoạch.",
      switch_step_move_button: "Đổi công đoạn (chuyển cả số lượng)", // _draft
      switch_step_move_title: "Đổi công đoạn (chuyển cả số lượng): {{order}}", // _draft
      switch_step_move_current: "Đang gắn: {{step}} (đã báo sản lượng)", // _draft
      switch_step_move_choose: "Đổi sang công đoạn nào? (cùng lệnh sản xuất, chưa xong, không gắn ở máy khác)", // _draft
      switch_step_move_checking: "Đang đọc dữ liệu mới nhất của máy và lệnh này…", // _draft
      switch_step_move_preview_button: "Xem trước sẽ chuyển thế nào (không thay đổi gì)", // _draft
      switch_step_move_preview_again: "Xem lại sẽ chuyển thế nào", // _draft
      switch_step_move_previewing: "Đang nhờ nhà máy tính việc chuyển công đoạn {{from}} → {{to}} (chỉ tính, không thay đổi gì)…", // _draft
      switch_step_move_previewing_short: "Nhà máy đang tính…", // _draft
      switch_step_move_confirm: "Máy này đang làm {{order}} công đoạn {{from}}, đã báo Tốt {{good}} / Lỗi {{fail}} ({{count}} lần). Đổi sang công đoạn {{to}} và chuyển cả số lượng sang?", // _draft
      switch_step_move_explain: "Hệ thống sẽ: ① đổi {{count}} lần báo của công đoạn {{from}} thành 0 (lĩnh liệu, kết toán trả lại cùng lúc); ② gắn công đoạn {{to}} vào máy này và báo bù Tốt {{good}} / Lỗi {{fail}}; ③ dừng máy, hãy bấm lại “Bắt đầu”. Chỉ thay đổi khi tất cả thành công; nếu lỗi thì không có gì thay đổi.", // _draft
      switch_step_move_target_info: "Sau khi đổi, công đoạn {{to}}: đã báo {{targetBefore}} → {{targetAfter}} (công đoạn trước còn dùng được {{available}})", // _draft
      switch_step_move_target_info_first: "Sau khi đổi, công đoạn {{to}}: đã báo {{targetBefore}} → {{targetAfter}} (số lượng lệnh {{qty}})", // _draft
      switch_step_move_rule_first: "Quy tắc số lượng: công đoạn đầu không giới hạn; nếu sau khi báo bù vượt số lượng lệnh {{qty}} thì phải đánh dấu xác nhận.", // _draft
      switch_step_move_rule_next: "Quy tắc số lượng: sau khi báo bù, công đoạn {{to}} không được vượt hàng tốt của công đoạn trước (gồm phần dư khi đóng trạm, hiện dùng được {{available}}); không lĩnh trước từ kho.", // _draft
      switch_step_move_overrun_ack: "Sau khi báo bù, công đoạn đầu sẽ vượt số lượng lệnh {{qty}}. Chắc chắn chuyển? (phải đánh dấu mới gửi được)", // _draft
      switch_step_move_nothing: "Công đoạn {{from}} không có số lượng để chuyển (số lượng thực 0), chỉ đổi công đoạn.", // _draft
      switch_step_move_plan_title: "Nhà máy sẽ thay đổi như sau (chi tiết)", // _draft
      switch_step_move_submit: "Xác nhận chuyển sang công đoạn {{to}}", // _draft
      switch_step_move_repick: "Chọn công đoạn khác", // _draft
      switch_step_move_sending: "Đang xử lý, khoảng 30 giây", // _draft
      switch_step_move_progress: "Đang xử lý, khoảng 30 giây. Đừng bấm lại.", // _draft
      switch_step_move_card_pending: "Đang đổi công đoạn ({{from}} → {{to}}, chuyển cả Tốt {{good}} / Lỗi {{fail}}), chờ nhà máy xử lý…", // _draft
      switch_step_move_busy: "Máy này đang “đổi công đoạn (chuyển cả số lượng)”, chờ có kết quả rồi hãy thao tác.", // _draft
      switch_step_move_waiting: "Đã gửi, chờ nhà máy tiếp nhận…", // _draft
      switch_step_move_processing: "Nhà máy đang xử lý…", // _draft
      switch_step_move_done: "Đã đổi sang công đoạn {{to}}, đã chuyển Tốt {{good}} / Lỗi {{fail}}. Công đoạn {{from}} đã về 0 và trả về kho chờ làm. Hãy bấm “Bắt đầu”.", // _draft
      switch_step_move_done_already: "Máy này đã ở công đoạn {{to}} (lần trước đã chuyển số lượng, lần này không chuyển nữa). Hãy bấm “Bắt đầu”.", // _draft
      switch_step_move_unsure: "Kết quả chưa chắc chắn. Hãy tải lại màn hình để xem máy đang ở công đoạn nào và số lượng bao nhiêu; đừng bấm lại.", // _draft
      switch_step_move_uncertain: "Chưa chắc đã gửi được (mạng không ổn định), hệ thống sẽ tiếp tục kiểm tra. Muốn gửi lại hãy bấm “Gửi lại cùng lệnh”, sẽ không chuyển hai lần.", // _draft
      switch_step_move_not_found: "Không tìm thấy lệnh đổi công đoạn này, có lẽ chưa gửi được; máy vẫn ở công đoạn {{from}}, số lượng không đổi. Có thể gửi lại cùng lệnh hoặc đóng lại.", // _draft
      switch_step_move_resend: "Gửi lại cùng lệnh", // _draft
      switch_step_move_dismiss: "Đóng lại", // _draft
      switch_step_move_old_tablet: "Trình duyệt của máy tính bảng này quá cũ, không thể đổi công đoạn. Hãy báo bộ phận kế hoạch.", // _draft
      switch_step_move_fresh_changed: "Lệnh sản xuất hoặc công đoạn của máy này đã thay đổi.", // _draft
      switch_step_move_fresh_failed: "Không đọc được dữ liệu mới nhất của máy này.", // _draft
      switch_step_move_list_failed: "Không đọc được các công đoạn khác của lệnh này.", // _draft
      switch_step_move_read_failed: "Đọc dữ liệu thất bại.", // _draft
      switch_step_move_no_other: "Lệnh này hiện không có công đoạn nào để đổi sang (đã xong, ở máy khác hoặc không có trong kho chờ làm).", // _draft
      switch_step_move_tail_planner: "Chưa đổi, máy vẫn ở công đoạn {{from}}, số lượng không đổi; hãy báo bộ phận kế hoạch.", // _draft
      switch_step_move_tail_retry: "Chưa đổi, máy vẫn ở công đoạn {{from}}, số lượng không đổi; hãy chờ một chút rồi bấm lại.", // _draft
      switch_step_move_tail_reload: "Chưa đổi, máy vẫn ở công đoạn {{from}}, số lượng không đổi; hãy tải lại màn hình.", // _draft
      switch_step_move_tail_repreview: "Chưa đổi, máy vẫn ở công đoạn {{from}}, số lượng không đổi; hãy mở lại “Đổi công đoạn (chuyển cả số lượng)” để xem lại.", // _draft
      switch_step_move_tail_login: "Chưa đổi, máy vẫn ở công đoạn {{from}}, số lượng không đổi; hãy đăng nhập lại.", // _draft
      switch_step_move_why_disabled: "Nhà máy chưa mở chức năng “chuyển cả số lượng” cho máy này.", // _draft
      switch_step_move_why_mixed_history: "Công đoạn {{from}} đã có báo sản lượng trước lần nhận lệnh này (hoặc máy khác cũng có số lượng), không thể chuyển cả lô.", // _draft
      switch_step_move_why_qty_changed: "Số lượng của công đoạn {{from}} vừa thay đổi (có người báo hoặc sửa), khác với lúc vừa xem.", // _draft
      switch_step_move_why_downstream_used: "Số lượng của công đoạn {{from}} đã được công đoạn sau lấy dùng (hoặc công đoạn sau đã báo, đã lĩnh trước).", // _draft
      switch_step_move_why_source_closed: "Công đoạn {{from}} đã đóng trạm.", // _draft
      switch_step_move_why_last_step: "Công đoạn {{from}} là công đoạn cuối, đã lập phiếu nhập kho thành phẩm.", // _draft
      switch_step_move_why_stock_confirmed: "Phiếu lĩnh trước của các lần báo này đã được xác nhận trừ tồn kho.", // _draft
      switch_step_move_why_ac01: "Các lần báo này đã lĩnh liệu từ phần dư khi đóng trạm của công đoạn trước (nhập kho rồi lĩnh ra), hệ thống chưa thể tự trả lại.", // _draft
      switch_step_move_why_reserved: "Lệnh này có số lượng giữ lại theo kế hoạch.", // _draft
      switch_step_move_why_outsource_doc: "Phiếu gia công ngoài của công đoạn sau đã xác nhận (hoặc phải hủy cả phiếu).", // _draft
      switch_step_move_why_deferred_material: "Công đoạn {{from}} có ghi nhận lĩnh liệu trễ.", // _draft
      switch_step_move_why_ambiguous: "Không phân biệt rõ được các lần báo (ví dụ có lần báo khác trong 30 giây, ghi nhận dao cụ không khớp).", // _draft
      switch_step_move_why_not_engine: "Số lượng này do CNC tự ghi về, không phải báo từ màn hình báo sản lượng.", // _draft
      switch_step_move_why_order_closed: "Lệnh sản xuất này đã kết thúc hoặc tạm kết.", // _draft
      switch_step_move_why_target_short: "Hàng tốt của công đoạn trước công đoạn {{to}} không đủ (hoặc phải lĩnh trước từ kho), không báo bù được.", // _draft
      switch_step_move_why_too_many_reports: "Công đoạn {{from}} có quá nhiều lần báo, máy tính bảng không chuyển một lần được.", // _draft
      switch_step_move_why_plan_refused: "Chức năng sửa báo sản lượng không thể tự trả lại các lần báo này.", // _draft
      switch_step_move_why_exceeds_order_qty: "Sau khi báo bù sẽ vượt số lượng lệnh nhưng chưa đánh dấu xác nhận.", // _draft
      switch_step_move_why_report_engine_failed: "Khi báo bù công đoạn {{to}}, phần báo sản lượng của MES cũ bị lỗi.", // _draft
      switch_step_move_why_login: "Phiên đăng nhập đã hết hạn.", // _draft
      switch_step_move_why_role: "Tài khoản này không được đổi công đoạn.", // _draft
      switch_step_move_why_account: "Thông tin tài khoản chưa đủ (ví dụ chưa có mã nhân viên MES cũ).", // _draft
      switch_step_move_why_admin_disabled: "Chức năng quản lý / kế hoạch đổi công đoạn thay chưa được mở.", // _draft
      switch_step_move_why_card_data: "Dữ liệu trên màn hình chưa đủ, chưa gửi.", // _draft
      switch_step_move_why_conflict: "Nội dung lệnh này khác với lần gửi trước.", // _draft
      switch_step_move_why_not_open: "Chức năng đổi công đoạn (chuyển cả số lượng) chưa được mở.", // _draft
      switch_step_move_why_stale: "Lệnh sản xuất hoặc công đoạn của máy này đã thay đổi.", // _draft
      switch_step_move_why_reason_required: "Quản lý / kế hoạch phải ghi lý do đổi công đoạn (tối đa 500 ký tự).", // _draft
      switch_step_move_why_machine_not_allowed: "Bạn không có quyền với máy này.", // _draft
      switch_step_move_why_not_owner: "Công đoạn {{from}} không phải do bạn nhận.", // _draft
      switch_step_move_why_claim_not_applied: "Việc nhận công đoạn {{from}} chưa được nhà máy xác nhận.", // _draft
      switch_step_move_why_no_pool_record: "Hệ thống không tìm thấy công đoạn {{from}} được nhận từ dòng nào trong kho chờ làm.", // _draft
      switch_step_move_why_has_reports: "Hệ thống đám mây chưa mở “chuyển cả số lượng”, công đoạn đã có báo không đổi được.", // _draft
      switch_step_move_why_source_state: "Trạng thái hiện tại của công đoạn {{from}} không cho đổi (ví dụ đã xong hoặc chờ kiểm).", // _draft
      switch_step_move_why_target_gone: "Công đoạn {{to}} không còn trong kho chờ làm hoặc không tìm thấy.", // _draft
      switch_step_move_why_target_taken: "Công đoạn {{to}} đã ở máy khác hoặc bị máy khác nhận.", // _draft
      switch_step_move_why_target_taken_on: "Công đoạn {{to}} đã ở máy {{machine}} hoặc bị máy {{machine}} nhận.", // _draft
      switch_step_move_why_target_not_here: "Công đoạn {{to}} không gắn được vào máy này (lịch hoặc máy không khớp).", // _draft
      switch_step_move_why_target_closed: "Công đoạn {{to}} đã đóng trạm.", // _draft
      switch_step_move_why_busy: "Máy này đang xử lý một lệnh khác.", // _draft
      switch_step_move_why_before_claim: "Công đoạn {{from}} đã bắt đầu trước lần nhận lệnh này.", // _draft
      switch_step_move_why_not_operator: "Bạn không có trong danh sách người vận hành của máy này.", // _draft
      switch_step_move_why_state: "Trạng thái máy không rõ (ví dụ dừng do can thiệp).", // _draft
      switch_step_move_why_target_not_pooled: "Công đoạn {{to}} không có trong kho chờ làm, người vận hành không tự gắn vào máy này được.", // _draft
      switch_step_move_why_source_not_pooled: "Công đoạn {{from}} do kế hoạch gắn vào máy này (không nhận từ kho chờ làm), người vận hành không tự đổi được.", // _draft
      switch_step_move_why_inconsistent: "Dữ liệu của nhà máy không khớp.", // _draft
      switch_step_move_why_factory_busy: "Hệ thống nhà máy đang bận.", // _draft
      switch_step_move_why_internal: "Nhà máy gặp sự cố khi xử lý.", // _draft
      switch_step_move_why_factory_problem: "Hệ thống nhà máy có vấn đề.", // _draft
      switch_step_move_why_expired: "Nhà máy quá lâu chưa xử lý.", // _draft
      switch_step_move_why_generic: "Nhà máy chưa đổi thành công.", // _draft
      switch_step_move_why_preview_unsent: "Chưa tính được việc chuyển (mạng không ổn định, có thể chưa gửi được).", // _draft
      switch_step_move_why_preview_invalid: "Không hiểu được kết quả tính nhà máy gửi về.", // _draft
      switch_step_move_why_preview_timeout: "Nhà máy quá lâu chưa tính xong việc chuyển.", // _draft
      asm_err_operator_list_invalid: "Danh sách người báo công có lỗi; hãy chọn lại người báo công rồi gửi.",
      asm_err_operator_list_too_long: "Quá nhiều người báo công: tính cả người đăng nhập tối đa 10 người, mã nhân viên ghép lại cũng không được quá dài. Hãy bớt người rồi gửi.",
      asm_err_operator_list_member_not_found: "Có người được chọn không tìm thấy tài khoản (có thể không thuộc nhà máy này); hãy chọn lại hoặc báo quản lý.",
      asm_err_operator_list_member_inactive: "Có người được chọn đã bị khóa tài khoản; hãy bỏ chọn hoặc báo quản lý.",
      asm_err_operator_list_member_legacy_missing: "Có người được chọn chưa có mã nhân viên MES cũ; hãy báo quản lý cài đặt.",
      asm_err_operator_list_member_legacy_invalid: "Có người được chọn có mã nhân viên MES cũ sai định dạng; hãy báo quản lý sửa.",
      asm_err_operator_legacy_invalid: "Mã nhân viên MES cũ của bạn sai định dạng nên không báo công nhiều người được; hãy báo quản lý sửa.",
      op_afternoon_tab: "Kiểm tra 4:30", // _draft
      op_afternoon_title: "Kiểm tra 4:30 chiều", // _draft
      op_afternoon_desc: "Quy trình cũ: không nhập số lượng, chỉ xác nhận bất thường và nhu cầu tăng ca", // _draft
      op_afternoon_checklist: "Bảng kiểm tra buổi chiều", // _draft
      op_pm_tool_ok: "Tình trạng dao cụ bình thường", // _draft
      op_pm_dimension_ok: "Kích thước kiểm tra mẫu bình thường", // _draft
      op_pm_schedule_reported: "Đã báo tiến độ cho quản lý", // _draft
      op_pm_abnormal_question: "Có bất thường không", // _draft
      op_pm_no_abnormal: "Không bất thường", // _draft
      op_pm_has_abnormal: "Có bất thường", // _draft
      op_pm_abnormal_note: "Ghi chú bất thường", // _draft
      op_pm_abnormal_note_hint: "Chỉ điền khi có bất thường", // _draft
      op_overtime_plan: "Xác nhận kế hoạch tăng ca", // _draft
      op_overtime_undecided: "Chưa quyết định", // _draft
      op_overtime_none: "Không tăng ca", // _draft
      op_overtime_1730: "Tăng ca đến 17:30", // _draft
      op_overtime_2030: "Tăng ca đến 20:30", // _draft
      op_submit_first_start: "Tạo mốc bắt đầu lần đầu", // _draft
      op_submit_daily_start: "Gửi bắt đầu hôm nay", // _draft
      op_submit_report: "Gửi báo công", // _draft
      op_submit_afternoon: "Gửi kiểm tra buổi chiều", // _draft
      op_submit_finish: "Gửi báo hoàn thành", // _draft
      op_submit_abnormal: "Gửi báo bất thường", // _draft
      op_camera_taken: "Đã chụp ảnh: {{name}}", // _draft
      op_camera_use: "Dùng ảnh này", // _draft
      op_camera_starting: "Đang bật camera", // _draft
      op_operator_title: "Người thao tác", // _draft
      op_operator_unmapped: "(chưa đối chiếu mã nhân viên)", // _draft
      op_operator_none_mapped: "Chưa có ai được đối chiếu với mã nhân viên SoftNet; hãy nhờ quản lý bổ sung đối chiếu mã.", // _draft
      op_operator_confirm: "Vui lòng xác nhận người thực tế thao tác; có thể chọn nhiều người.", // _draft
      op_operator_station_login: "Thiết bị này đăng nhập bằng tài khoản trạm; hãy chọn người thực tế thao tác (ít nhất một người) mới gửi được.", // _draft
      op_operator_pick_one: "Vui lòng chọn người thực tế thao tác (ít nhất một người).", // _draft
      op_operator_none_mapped_block: "Những người đã chọn đều chưa được đối chiếu với mã nhân viên SoftNet, nên giá trị sản lượng sẽ không tính cho ai. Hãy chọn người đã đối chiếu, hoặc nhờ quản lý bổ sung đối chiếu mã.", // _draft
      op_block_process_incomplete: "Dữ liệu nhận dạng công đoạn chưa đầy đủ; đã chặn việc gửi chính thức.", // _draft
      op_block_smart_not_loaded: "Báo công thông minh chưa tải xong, vui lòng tải lại trang rồi thử lại.", // _draft
      op_block_smart_no_legacy: "Báo công thông minh thiếu dữ liệu đối chiếu MES cũ, lần này chưa gửi; vui lòng tải lại trang hoặc báo quản lý.", // _draft
      op_block_smart_backend: "Hệ thống phía sau của báo công thông minh chưa đồng bộ; chưa tạo báo công chính thức.", // _draft
      op_factory_written: "Nhà máy đã ghi xong", // _draft
      op_factory_write_failed: "Nhà máy ghi dữ liệu thất bại, đừng báo công lại và hãy báo quản lý.", // _draft
      op_fresh_read_failed: "Không đọc được dữ liệu lệnh sản xuất mới nhất, vui lòng tải lại màn hình rồi bấm lại.", // _draft
      field_report_enter: "Vào báo công tại hiện trường", // _draft
      op_start_first_disabled: "Bắt đầu lần đầu (chưa bật)", // _draft
      op_daily_start_disabled: "Bắt đầu hôm nay (chưa bật)", // _draft
      field_report_form_title: "Biểu mẫu báo công tại hiện trường", // _draft
      hmc_wo_suggest_loading: "Đang tải danh sách đơn…", // _draft
      hmc_wo_suggest_load_failed: "Tải danh sách đơn thất bại; vẫn nhập tay được, hoặc tải lại rồi thử.", // _draft
      hmc_wo_suggest_not_found: "Không tìm thấy trong quản lý đơn; có thể nhập tay luôn.", // _draft
      hmc_pallet_report_title: "Báo công nhiều pallet・nhiều chi tiết", // _draft
      hmc_pallet_report_action_label: "Cách báo công", // _draft
      hmc_pallet_report_action_help: "Hoàn tất toàn bộ: đạt đủ số kế hoạch thì hoàn thành công đoạn và tháo pallet. Hoàn tất một phần: chỉ tháo pallet đổi chuyền, công đoạn vẫn đang làm. Cả hai đều không tắt cả máy.", // _draft
      hmc_pallet_report_min_input: "Hãy nhập cho ít nhất một chi tiết số lũy kế cao hơn số đã lưu hôm nay, hoặc điền số lỗi lần này.", // _draft
      hmc_pallet_report_done: "Đã tạo {{count}} bản báo công; đạt {{good}}, lỗi {{bad}}.", // _draft
      hmc_pallet_report_failed: "Báo công nhiều pallet thất bại.", // _draft
      card_step_data_incomplete: "Dữ liệu lệnh hoặc máy của công đoạn chưa đầy đủ", // _draft
      card_process_list_fallback: "Không đọc được danh sách công đoạn, tạm hiển thị theo công đoạn hiện tại của lệnh", // _draft
      card_overqty_tip: "Đã báo đạt {{done}}／SL đơn {{total}}", // _draft
      takeover_use_plain_pause: "Dùng tạm dừng thường?", // _draft
      takeover_use_plain_stop: "Dùng dừng máy thường?", // _draft
      takeover_missing_simid_pause: "Thiếu simulationId, hãy dùng tạm dừng thường?", // _draft
      takeover_missing_simid_stop: "Thiếu simulationId, hãy dùng dừng máy thường?", // _draft
      station_report_not_ready: "Dữ liệu báo công thông minh chưa sẵn sàng", // _draft
      order_detail_loading: "Đang tải chi tiết lệnh sản xuất…", // _draft
      op_report_pending_badge: "Báo công chờ gửi: {{count}} bản", // _draft
      station_report_result_pending: "Kết quả báo công thông minh vẫn chờ xác nhận; đừng gửi lại cùng số lượng.", // _draft
      batch_legacy_progress_unavailable: "Tạm thời không đọc được tiến độ MES cũ (đã báo hiện「—」), vẫn báo công được.", // _draft
      batch_details_baseline: "Lần trước {{baseline}}｜Chênh lệch lũy kế {{delta}}", // _draft
      batch_details_shift: "Tổng bắt đầu→dừng của ca này {{minutes}} phút (nguồn station_commands)", // _draft
      batch_daily_machine_title: "{{machine}} Bắt đầu hôm nay", // _draft
      batch_report_summary_line: "Lũy kế {{qty}}／đạt {{good}}／lỗi {{bad}}{{finish}}", // _draft
      card_ct_need_daily_start: "Đơn này trên App chưa có bản ghi bắt đầu hoặc báo công nào; hãy gửi「Bắt đầu hôm nay」trước rồi mới nhập thời gian.", // _draft
      op_dismiss: "Đã hiểu", // _draft
      op_result_ok_prefix: "Thành công: ", // _draft
      op_result_fail_prefix: "Thất bại: ", // _draft
      op_unknown_error: "Lỗi không xác định", // _draft
      op_cmd_confirm_start: "Xác nhận bắt đầu", // _draft
      op_cmd_confirm_stop: "Xác nhận dừng", // _draft
      op_cmd_confirm_pause: "Xác nhận tạm dừng", // _draft
      op_cmd_confirm_close: "Xác nhận đóng công đoạn", // _draft
      op_cmd_confirm_claim_next: "Xác nhận nhận công đoạn tiếp theo", // _draft
      op_cmd_not_this_order: "Đang làm không phải lệnh này? Hãy nhờ quản lý sản xuất đổi lệnh trong MES cũ. Giai đoạn một của App không đổi lệnh giúp bạn.", // _draft
      op_cmd_admin_line2: "Bạn không đứng cạnh máy, hãy xác nhận tình hình hiện trường trước", // _draft
      op_cmd_admin_self: "Bạn là quản trị viên, thao tác này sẽ được ghi là do bạn bấm", // _draft
      op_cmd_admin_named: "Bạn là quản trị viên {{name}}, thao tác này sẽ được ghi là do bạn bấm", // _draft
      op_cmd_step_n: "Công đoạn {{n}}", // _draft
      op_cmd_other_orders_n: "Máy này còn gắn {{n}} lệnh khác", // _draft
      op_daily_label: "Số lượng máy đang gia công (nhập TỔNG số hiển thị trên màn hình máy)", // _draft
      op_daily_empty: "Vui lòng nhập số lượng máy đã gia công hiện tại.", // _draft
      op_daily_invalid: "Số lượng gia công hiện tại của máy phải là 0 hoặc số nguyên dương.", // _draft
      op_daily_failed: "Số lượng bắt đầu hôm nay chưa được lưu, vui lòng vào Báo công → Bắt đầu hôm nay để nhập bổ sung", // _draft
      op_daily_queued: "Số lượng bắt đầu hôm nay đã xếp hàng chờ gửi, sẽ tự gửi khi có mạng, vui lòng không nhập lại", // _draft
      op_daily_exists: "Công đoạn này hôm nay đã có ghi nhận bắt đầu, số lượng lần này không ghi thêm", // _draft
      op_daily_unconfirmed: "Bắt đầu hôm nay có thể đã được gửi, vui lòng đợi phần cuối thẻ cập nhật; nếu sau 2 phút vẫn hiện chưa bắt đầu thì nhập bổ sung", // _draft
      op_daily_absent: "Đã kiểm tra, máy chủ chưa có bản ghi bắt đầu hôm nay. Bấm \"Gửi lại bắt đầu hôm nay\" sẽ gửi cùng một bản ghi, không bị trùng", // _draft
      op_daily_retry: "Tạm thời không kiểm tra được máy chủ, số lượng bắt đầu hôm nay được lưu trên máy tính bảng này và sẽ tự thử lại; vui lòng không nhập lại", // _draft
      op_daily_already: "Hôm nay đã có ghi nhận bắt đầu", // _draft
      op_daily_unreadable: "Tạm thời không đọc được bản ghi hôm nay trên máy chủ, vui lòng gửi lại sau", // _draft
      op_daily_blocked_qty: "Bắt đầu hôm nay đã xếp hàng chờ gửi (số lượng {{qty}}), không cần nhập lại", // _draft
      op_cmd_stale: "Dữ liệu lệnh trên màn hình đã cũ (công đoạn này không còn ở máy này, đã đổi công đoạn hoặc đã kết thúc), vui lòng tải lại màn hình rồi bấm lại.", // _draft
      wall_t001: "Tổng số máy",
      wall_t002: "Đang gia công", // _draft
      wall_t003: "Nhàn rỗi", // _draft
      wall_t004: "Tạm dừng", // _draft
      wall_t005: "Bảo trì / ngừng dùng", // _draft
      wall_t006: "Hôm nay chưa bắt đầu", // _draft
      wall_t007: "Hôm nay chưa báo công", // _draft
      wall_t008: "Chưa kết thúc (có thể tăng ca)", // _draft
      wall_t009: "Có lệnh nhưng hôm nay chưa bắt đầu", // _draft
      wall_t010: "Tính từ 08:30", // _draft
      wall_t011: "Thiếu báo công buổi trưa hoặc kết thúc", // _draft
      wall_t012: "Thiếu báo công buổi trưa", // _draft
      wall_t013: "Tính từ 13:00", // _draft
      wall_t014: "17:15–20:45 chưa kết thúc", // _draft
      wall_t015: "Chỉ tính trong 17:15–20:45", // _draft
      wall_t016: "Không đọc được báo công hôm nay", // _draft
      wall_t017: "Đang lọc · bấm lần nữa để bỏ lọc", // _draft
      wall_t018: "Tất cả trạng thái", // _draft
      wall_t019: "Có thể trễ", // _draft
      wall_t020: "Đã trễ", // _draft
      wall_t021: "Bất thường", // _draft
      wall_t022: "Chờ kiểm", // _draft
      wall_t023: "Đến hạn hôm nay", // _draft
      wall_t024: "Chưa xếp máy", // _draft
      wall_t025: "Chưa báo cáo", // _draft
      wall_t026: "Bình thường", // _draft
      wall_t027: "Bảo trì", // _draft
      wall_t028: "Ngừng dùng", // _draft
      wall_t029: "Tất cả", // _draft
      wall_t030: "Tổ máy tiện", // _draft
      wall_t031: "Tổ máy phay", // _draft
      wall_t032: "Chưa đặt tổ", // _draft
      wall_t033: "Tất cả máy phay", // _draft
      wall_t034: "Một pallet một chi tiết", // _draft
      wall_t035: "Nhiều pallet nhiều chi tiết", // _draft
      wall_t036: "Máy tiện", // _draft
      wall_t037: "Máy phay", // _draft
      wall_t038: "5 trục", // _draft
      wall_t039: "Cưa phôi", // _draft
      wall_t040: "Máy", // _draft
      wall_t041: "Trung tâm gia công ngang", // _draft
      wall_t042: "Báo công máy tiện (A01–A05)", // _draft
      wall_t043: "Báo công máy phay (B03–B07)", // _draft
      wall_t044: "Giám sát", // _draft
      wall_t045: "Lịch sản xuất", // _draft
      wall_t046: "Cần xử lý", // _draft
      wall_t047: "Phân tích", // _draft
      wall_t048: "Báo công", // _draft
      wall_t049: "Báo giá", // _draft
      wall_t050: "Thêm", // _draft
      wall_t051: "Ước thời gian / báo giá", // _draft
      wall_t052: "G-code và 3D", // _draft
      wall_t053: "Lệnh sản xuất", // _draft
      wall_t054: "Tạo và bảo trì", // _draft
      wall_t055: "Kiểm tra chất lượng", // _draft
      wall_t056: "Chờ kiểm và phán định", // _draft
      wall_t057: "Quản lý", // _draft
      wall_t058: "Cài đặt khác", // _draft
      wall_t059: "Chưa chỉ định khách hàng", // _draft
      wall_t060: "Lộ trình công đoạn chưa được xác minh", // _draft
      wall_t061: "Chờ tải lên", // _draft
      wall_t062: "Giống bản trước", // _draft
      wall_t063: "Đã tải lên", // _draft
      wall_t064: "Thời gian gia công máy", // _draft
      wall_t065: "Chưa điền", // _draft
      wall_t066: "Bấm vào đây để điền", // _draft
      wall_t067: "Bấm vào đây để sửa", // _draft
      wall_t068: "Chênh lệch chuẩn", // _draft
      wall_t069: "Chưa có so sánh", // _draft
      wall_t070: "Trước đây điền chưa đủ 2 lần", // _draft
      wall_t071: "Giống trước đây", // _draft
      wall_t072: "Hôm nay", // _draft
      wall_t073: "Hôm nay chưa bắt đầu", // _draft
      wall_t074: "Gồm MES cũ", // _draft
      wall_t075: "Đạt hằng ngày", // _draft
      wall_t076: "Ước tính hằng ngày", // _draft
      wall_t077: "Chưa báo cáo", // _draft
      wall_p01: "Đã tải lên {{v}}", // _draft
      wall_p02: "⚠ Chậm {{n}}%", // _draft
      wall_p03: "Chậm {{n}}%", // _draft
      wall_p04: "Nhanh {{n}}%", // _draft
      wall_p05: "Trước đây {{v}}/sản phẩm", // _draft
      wall_p06: "Trễ +{{n}}", // _draft
      wall_p07: "Hôm nay đã hoàn tất {{t}}", // _draft
      wall_p08: "Hôm nay đã bắt đầu {{t}} · {{name}}", // _draft
      wall_p09: "Hôm nay đã bắt đầu {{t}}", // _draft
      wall_p10: "Gồm MES cũ · chờ ghi lại {{n}}", // _draft
      wall_x_fab: "+ Báo cáo", // _draft
      wall_x_ai: "AI hỗ trợ", // _draft
      wall_x_tab_schedule: "Lịch", // _draft
      wall_x_nodata: "MES cũ chưa có dữ liệu", // _draft
      simple_report_preview_offline: "Không có mạng, lần báo này chưa được ghi nhận; hãy bấm lại một lần nữa.", // _draft
      op_notify_planner_suffix: "Hãy báo bộ phận kế hoạch.", // _draft
      offline_banner: "Mất kết nối mạng, dữ liệu trên màn hình có thể không phải mới nhất.", // _draft
      station_cmd_daily_tip: "Ô này chỉ ghi nhận, không báo cáo sản lượng. Nếu máy đã gia công nhiều hơn số \"MES cũ đã báo\", hãy bấm \"Báo cáo\" sau khi bắt đầu và nhập TỔNG số hiển thị trên máy.", // _draft
      op_unit_piece: "sản phẩm", // _draft
      op_sr_verdict_ok: "Số lượng có thể gửi; bấm gửi thì mới được ghi nhận.", // _draft
      op_sr_verdict_no: "Số lượng này hiện chưa gửi được; chưa được ghi nhận.", // _draft
      op_sr_title_ok: "Đã xem trước · chưa báo công", // _draft
      op_sr_title_soft: "Bản xem trước cần bạn xác nhận rõ", // _draft
      op_sr_title_blocked: "Bản xem trước bị chặn", // _draft
      op_sr_title_invalid: "Dữ liệu xem trước không đầy đủ", // _draft
      op_sr_msg_invalid: "Dữ liệu xem trước không đầy đủ, không xác nhận được số lượng có gửi được không; đã chặn, chưa gửi. Hãy xem trước lại.", // _draft
      op_sr_cond: "Cần xác nhận điều kiện báo công", // _draft
      op_sr_title_rejected: "Xem trước không đạt", // _draft
      op_sr_title_expired: "Bản xem trước đã hết hạn", // _draft
      op_sr_msg_reopen: "Hãy xem trước lại rồi gửi.", // _draft
      op_cmd_legacy_no_number: "Tạm thời không đọc được số báo công của MES cũ", // _draft
      op_cmd_legacy_none: "Trong lần đồng bộ gần nhất, công đoạn này chưa có số báo công của MES cũ", // _draft
      op_cmd_legacy_bridge: "Trạng thái đang chạy / đang dừng chưa được đồng bộ về; sau khi bạn bấm xác nhận, nhà máy sẽ đối chiếu lại một lần", // _draft
      op_cmd_legacy_step: "{{stamp}} hiển thị: MES cũ gắn máy này với công đoạn {{step}} của lệnh này; sau khi bạn bấm xác nhận, nhà máy sẽ đối chiếu lại một lần", // _draft
      op_cmd_legacy_output: "{{stamp}} hiển thị: MES cũ đã báo đạt {{good}}, lỗi {{bad}}", // _draft
      op_cmd_legacy_last: "Báo công cuối của MES cũ: {{time}}", // _draft
      op_cmd_stamp: "Lần đồng bộ gần nhất ({{at}})", // _draft
      op_cmd_time_unknown: "không rõ giờ", // _draft
      op_cmd_pending_title: "Nhà máy đang xử lý…", // _draft
      op_cmd_waiting_title: "Đang chờ nhà máy áp dụng…", // _draft
      op_cmd_pending_text: "Nhà máy đã nhận, đang đối chiếu MES cũ. Vui lòng đợi, đừng bấm lại.", // _draft
      op_cmd_waiting_text: "Đã gửi, đang chờ nhà máy tiếp nhận. Vui lòng đợi, đừng bấm lại.", // _draft
      op_cmd_done_start: "Đã bắt đầu", // _draft
      op_cmd_done_stop: "Đã dừng", // _draft
      op_cmd_done_close: "Đã đóng công đoạn", // _draft
      op_cmd_done_claim_next: "Đã nhận công đoạn tiếp theo", // _draft
      op_cmd_done_other: "Đã áp dụng", // _draft
      op_cmd_old_start: "MES cũ đã bắt đầu.", // _draft
      op_cmd_old_stop: "MES cũ đã dừng.", // _draft
      op_cmd_old_close: "MES cũ đã đóng công đoạn.", // _draft
      op_cmd_net_uncertain: "Mạng không ổn định, chưa biết đã gửi tới chưa. Bấm \"Gửi lại\" sẽ dùng cùng một lệnh, không bắt đầu / dừng trùng.", // _draft
      op_cmd_login_expired: "Đăng nhập đã hết hạn hoặc không có quyền, vui lòng đăng nhập lại.", // _draft
      op_cmd_send_failed: "Gửi thất bại, vui lòng thử lại sau hoặc tìm quản lý sản xuất.", // _draft
      op_cmd_send_failed_prefix: "Gửi thất bại: ", // _draft
      op_pm_abnormal_note_ph: "Ví dụ: dao cụ mòn nhanh, đã báo quản lý xác nhận", // _draft
      op_report_type_aria: "Loại báo cáo", // _draft
      op_rej_replace_stopped_forbidden: "Chỉ quản trị viên hoặc quản lý mới được đổi lệnh cho máy đã dừng.", // _draft
      op_rej_replace_stopped_not_stopped: "Máy phải dừng trước thì mới đổi lệnh được.", // _draft
      op_rej_replace_stopped_already_reported: "Lệnh này đã có báo công, vui lòng xử lý trước.", // _draft
      op_rej_order_mismatch: "MES cũ hiện không gắn máy này với lệnh này (hoặc không phải công đoạn này). Vui lòng tìm quản lý sản xuất xác nhận; App sẽ không tự đổi lệnh cho bạn.", // _draft
      op_rej_station_not_set: "MES cũ chưa cài lệnh cho máy này, vui lòng tìm quản lý sản xuất.", // _draft
      op_rej_operator_not_set: "MES cũ chưa cài xong người vận hành cho máy này, vui lòng tìm quản lý sản xuất.", // _draft
      op_rej_already_running: "MES cũ cho thấy máy này đang chạy rồi, không cần bắt đầu lại.", // _draft
      op_rej_already_stopped: "MES cũ cho thấy máy này đang dừng (hoặc chưa bắt đầu), không cần dừng nữa.", // _draft
      op_rej_rms_unavailable: "Dịch vụ máy của nhà máy không phản hồi, vui lòng tìm quản lý sản xuất kiểm tra trạng thái MES cũ.", // _draft
      op_rej_aps_sim_not_found: "MES cũ không tìm thấy dữ liệu lịch sản xuất của lệnh này, vui lòng tìm quản lý sản xuất.", // _draft
      op_rej_stale_command: "Quá lâu không được áp dụng, MES cũ không thay đổi, vui lòng bấm lại.", // _draft
      op_rej_legacy_applied_late: "MES cũ ĐÃ thay đổi nhưng báo về quá muộn; ĐỪNG bấm lại, hãy xem bảng điện tử trên máy hoặc hỏi quản lý sản xuất để đối chiếu.", // _draft
      op_rej_need_paused: "Lệnh này đang tạm dừng, vui lòng hỏi quản lý sản xuất.", // _draft
      op_rej_operator_list_too_long: "Danh sách người vận hành của máy này quá dài, nhờ quản lý sản xuất sắp xếp lại danh sách trước.", // _draft
      op_rej_legacy_partial_write: "MES cũ ĐÃ thay đổi một phần, vui lòng xem bảng điện tử trên máy hoặc hỏi quản lý sản xuất để đối chiếu.", // _draft
      op_rej_order_changed_during_apply: "Khi áp dụng, lệnh trên máy vừa bị đổi và MES cũ ĐÃ thay đổi, vui lòng hỏi quản lý sản xuất để đối chiếu.", // _draft
      op_rej_manual_released: "Quản lý đã hủy lệnh này; KHÔNG chắc MES cũ đã thay đổi hay chưa. Vui lòng xem bảng điện tử trên máy hoặc hỏi quản lý sản xuất trước, rồi mới quyết định có bấm lại hay không.", // _draft
      op_rej_expired: "Quá 10 phút nhà máy không tiếp nhận, lần này không có hiệu lực (MES cũ không thay đổi). Nếu cần, vui lòng bấm lại một lần.", // _draft
      op_rej_outcome_unknown: "KHÔNG chắc MES cũ đã thay đổi hay chưa. Vui lòng xem bảng điện tử trên máy hoặc hỏi quản lý sản xuất để đối chiếu trước, rồi mới quyết định có bấm lại hay không.", // _draft
      op_rej_internal_error: "Nhà máy gặp lỗi khi áp dụng, KHÔNG chắc MES cũ đã thay đổi hay chưa. Vui lòng xem bảng điện tử trên máy hoặc hỏi quản lý sản xuất để đối chiếu trước, rồi mới quyết định có bấm lại hay không.", // _draft
      op_rej_zero_reported: "Công đoạn này chưa có số lượng báo công, không thể hoàn thành và đóng công đoạn; vui lòng báo công trước.", // _draft
      op_rej_lock_timeout: "Lần này chưa đóng được (hệ thống đang bận), có thể bấm lại một lần.", // _draft
      op_rej_still_running: "Lệnh này vẫn đang sản xuất, chưa đóng công đoạn; vui lòng dừng trước rồi thử lại.", // _draft
      op_rej_already_closed: "Công đoạn này trước đó đã đóng xong, không cần đóng nữa. Vui lòng tải lại màn hình.", // _draft
      op_rej_admin_legacy_id_missing: "Tài khoản quản trị chưa được gán mã nhân viên MES cũ, vui lòng tìm Claude để cài đặt.", // _draft
      op_rej_admin_submit_disabled: "Chức năng bắt đầu / dừng cho quản trị viên chưa được mở.", // _draft
      op_rej_admin_submit_disabled_pause: "Chức năng bắt đầu / tạm dừng cho quản trị viên chưa được mở.", // _draft
      op_rej_already_stopped_pause: "MES cũ cho thấy máy này đang tạm dừng (hoặc chưa bắt đầu), không cần tạm dừng nữa.", // _draft
      op_rej_still_running_pause: "Lệnh này vẫn đang sản xuất, chưa đóng công đoạn; vui lòng tạm dừng trước rồi thử lại.", // _draft
      op_rejt_stale_command: "Đã hủy bỏ", // _draft
      op_rejt_manual_released: "Quản lý đã hủy", // _draft
      op_rejt_legacy_applied_late: "MES cũ đã thay đổi (báo về quá muộn)", // _draft
      op_rejt_legacy_partial_write: "MES cũ đã thay đổi một phần", // _draft
      op_rejt_order_changed_during_apply: "MES cũ đã thay đổi (lệnh vừa bị đổi)", // _draft
      op_rejt_outcome_unknown: "Kết quả không chắc chắn", // _draft
      op_rejt_already_closed: "Trước đó đã đóng công đoạn", // _draft
      op_rej_untouched: "MES cũ không áp dụng lệnh lần này.", // _draft
      op_rej_unknown_text: "Chưa hoàn thành, vui lòng đối chiếu trạng thái MES cũ.", // _draft
      op_rejt_unknown: "Kết quả cần đối chiếu", // _draft
      op_rejt_expired: "Đã hết hạn", // _draft
      op_rejt_close_confirm: "Xác nhận trước khi đóng công đoạn", // _draft
      op_rejt_no_start: "Không bắt đầu được", // _draft
      op_rejt_no_stop: "Không dừng được", // _draft
      op_rejt_no_pause: "Không tạm dừng được", // _draft
      op_rejt_no_close: "Không đóng được công đoạn", // _draft
      op_rejt_no_claim_next: "Không nhận được công đoạn tiếp theo", // _draft
      op_cmd_done_pause: "Đã tạm dừng", // _draft
      op_cmd_old_pause: "MES cũ đã tạm dừng.", // _draft
      op_report_abnormal_btn: "Báo bất thường", // _draft
      op_noon_no_cycle_baseline: "Chưa có mốc cycle time; quản lý cần tự đánh giá có tăng ca hay không.", // _draft
      op_start_photo_label: "Mở camera chụp ảnh bắt đầu", // _draft
      op_unit_minute: "phút", // _draft
      op_unit_second: "giây", // _draft
      op_unit_second_per_piece: "giây / cái", // _draft
      history_filter_order: "Lệnh sản xuất", // _draft
      history_filter_order_hint: "Một phần số", // _draft
      history_filter_machine: "Máy", // _draft
      history_machine_all: "Tất cả máy", // _draft
      history_filter_from: "Từ ngày", // _draft
      history_filter_to: "Đến ngày", // _draft
      history_presets: "Chọn nhanh ngày", // _draft
      history_preset_today: "Hôm nay", // _draft
      history_preset_yesterday: "Hôm qua", // _draft
      history_preset_last7: "7 ngày gần đây", // _draft
      history_clear: "Xóa bộ lọc", // _draft
      history_search: "Tìm trong kết quả", // _draft
      history_search_hint: "Mã hàng, người hoặc từ khóa", // _draft
      history_note: "Dữ liệu cũ thiếu thời gian hoặc người thao tác sẽ được ghi là chưa có, không tự suy đoán.", // _draft
      history_tabs: "Loại lịch sử", // _draft
      history_tab_all: "Tất cả", // _draft
      history_tab_production: "Sự kiện sản xuất", // _draft
      history_tab_system: "Thao tác hệ thống", // _draft
      history_title_all: "Tất cả lịch sử", // _draft
      history_count: "Khớp {{count}} mục", // _draft
      history_count_capped: "Hơn {{limit}} mục", // _draft
      history_capped: "Quá nhiều kết quả, chỉ hiển thị {{limit}} mục đầu (mới nhất). Hãy thu hẹp ngày hoặc thêm điều kiện.", // _draft
      history_scan_capped: "Quá nhiều lệnh khớp, chỉ đối chiếu {{limit}} mục mới nhất; mục cũ hơn không được liệt kê. Hãy nhập thêm số lệnh hoặc thu hẹp ngày.", // _draft
      history_system_note: "Một số thao tác hệ thống không ghi lệnh hoặc máy nên không hiện khi lọc theo hai mục này.", // _draft
      history_loading: "Đang tải lịch sử…", // _draft
      history_range_invalid: "Từ ngày không được sau đến ngày; vui lòng chọn lại.", // _draft
      history_offline: "Mất kết nối mạng, chưa tải được lịch sử. Kiểm tra mạng rồi nhấn 「Thử lại」.", // _draft
      history_timeout: "Hết thời gian chờ; nhấn 「Thử lại」 hoặc thu hẹp khoảng ngày.", // _draft
      history_failed: "Tải lịch sử thất bại; vui lòng nhấn 「Thử lại」.", // _draft
      history_retry: "Thử lại", // _draft
      history_empty_filtered: "Không có lịch sử phù hợp với điều kiện lọc.", // _draft
      history_empty_system: "Hiện không có thao tác hệ thống nào.", // _draft
      history_no_order: "Không tìm thấy lệnh phù hợp, hoặc ngoài phạm vi bạn được xem.", // _draft
      history_export: "Xuất theo bộ lọc", // _draft
      history_export_wait: "Lịch sử chưa tải xong, vui lòng xuất sau", // _draft
      history_exported: "Đã xuất {{count}} mục theo bộ lọc", // _draft
      history_type_work_start: "Bắt đầu", // _draft
      history_type_daily_start: "Bắt đầu hôm nay", // _draft
      history_type_report: "Báo công", // _draft
      history_type_afternoon: "Kiểm tra buổi chiều", // _draft
      history_type_finish: "Hoàn thành", // _draft
      history_type_abnormal: "Bất thường", // _draft
      history_type_pause: "Tạm dừng", // _draft
      history_type_abnormal_event: "Sự cố bất thường", // _draft
      history_type_schedule_input: "Cập nhật giờ chuẩn", // _draft
      history_type_schedule_override: "Quản lý sửa giờ công", // _draft
      history_type_schedule_clear: "Hủy sửa giờ công", // _draft
      history_type_schedule_hold: "Tạm giữ lịch", // _draft
      history_type_schedule_release: "Bỏ tạm giữ lịch", // _draft
      history_summary_report: "Báo công tại xưởng", // _draft
      history_qty_good: "Hàng tốt", // _draft
      history_qty_bad: "Hàng lỗi", // _draft
      history_meta: "Sự kiện {{event}} · Ghi {{written}} · Người làm {{operator}} · Người sửa {{modifier}} · Nguồn {{source}}", // _draft
      history_col_kind: "Loại", // _draft
      history_col_type: "Loại sự kiện", // _draft
      history_col_order: "Lệnh sản xuất", // _draft
      history_col_part: "Mã hàng / chi tiết", // _draft
      history_col_machine: "Máy", // _draft
      history_col_title: "Tóm tắt", // _draft
      history_col_event: "Thời gian sự kiện", // _draft
      history_col_written: "Thời gian ghi hệ thống", // _draft
      history_col_operator: "Người thao tác", // _draft
      history_col_modifier: "Người sửa trên hệ thống", // _draft
      history_col_change: "Trước / sau khi sửa", // _draft
      history_col_reason: "Lý do", // _draft
      history_col_source: "Nguồn dữ liệu", // _draft
      history_col_source_id: "Mã nguồn", // _draft
    }
  };

  function storedLanguage() {
    try {
      const value = root.localStorage && root.localStorage.getItem(STORAGE_KEY);
      return SUPPORTED_LANGUAGES.includes(value) ? value : DEFAULT_LANGUAGE;
    } catch (_) { return DEFAULT_LANGUAGE; }
  }

  let language = storedLanguage();

  function interpolate(value, params) {
    return String(value).replace(/\{\{([a-zA-Z0-9_]+)\}\}/g, (_, key) => (
      Object.prototype.hasOwnProperty.call(params || {}, key) ? String(params[key]) : `{{${key}}}`
    ));
  }

  function t(key, params) {
    let value = dictionaries[language] && dictionaries[language][key];
    if (value == null) {
      value = dictionaries[DEFAULT_LANGUAGE][key];
      if (!warned.has(key)) {
        warned.add(key);
        if (root.console && typeof root.console.warn === "function") root.console.warn(`[i18n] Missing ${language} translation: ${key}; using zh-Hant.`);
      }
    }
    if (value == null) {
      if (!warned.has(`unknown:${key}`)) {
        warned.add(`unknown:${key}`);
        if (root.console && typeof root.console.warn === "function") root.console.warn(`[i18n] Unknown translation key: ${key}.`);
      }
      return key;
    }
    return interpolate(value, params || {});
  }

  function applyDocument(doc) {
    if (!doc) return;
    doc.documentElement.lang = language;
    doc.querySelectorAll("[data-i18n]").forEach((node) => { node.textContent = t(node.dataset.i18n); });
    doc.querySelectorAll("[data-i18n-aria-label]").forEach((node) => { node.setAttribute("aria-label", t(node.dataset.i18nAriaLabel)); });
    const select = doc.getElementById("machtileLanguageSelect");
    if (select) select.value = language;
  }

  function setLanguage(next, options) {
    if (!SUPPORTED_LANGUAGES.includes(next)) return false;
    language = next;
    try { if (root.localStorage) root.localStorage.setItem(STORAGE_KEY, next); } catch (_) { /* storage unavailable */ }
    applyDocument(root.document);
    if (options && options.reload && root.location && typeof root.location.reload === "function") root.location.reload();
    return true;
  }

  const api = { t, setLanguage, getLanguage: () => language, applyDocument, dictionaries, STORAGE_KEY, DEFAULT_LANGUAGE };
  root.MachTileI18n = api;
  root.machtileT = t;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root.document) {
    if (root.document.readyState === "loading") root.document.addEventListener("DOMContentLoaded", () => applyDocument(root.document), { once: true });
    else applyDocument(root.document);
  }
})(typeof window !== "undefined" ? window : globalThis);
