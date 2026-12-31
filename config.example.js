// Copy this file to config.js and fill values for Supabase Cloud.
// Do not commit real service role keys into frontend code.
window.MACHTILE_CONFIG = {
  // L-133 舊 MES 開停狀態小標：雲端欄位與橋接完成實跑前保持關閉。
  enableLegacyMesStateLabel: false,
  wrongOrderHintEnabled: false,
  cardStepTotalEnabled: false,
  sendReportedBaseline: false,
  // 單站智慧報工：停止輸入約 800ms 後先在背景送預覽；不會自動送正式報工。
  reportBackgroundPreviewEnabled: true,
  cardQtyInstantEnabled: false,
  // 委外送回狀態條；雲端欄位、橋同步與瀏覽器驗證完成前保持 false。
  enableOutsourceStatusStrip: false,
  orderDetailSimplifyEnabled: false,
  cardCycleTimeWithoutStartEnabled: false,
  dailyStartButtonInstantHideEnabled: false,
  overtimeStartButtonEnabled: false,
  overtimePromptEnabled: false,
  overtimeNoStartEnabled: false,
  shiftEndTime: "17:00",
  overtimeStartTime: "17:30", // Must match Factory OvertimeStartTime.
  // "dev-nologin" (default when omitted) = public demo, fully anonymous.
  // "strict" = production: app-level login gate, all reads/writes use the
  // signed-in session. See config.production.example.js.
  authMode: "dev-nologin",
  // Enable only after registering this exact staging URL as a public OAuth
  // client redirect URI in Supabase. Never add a client secret here.
  oauthEnabled: false,
  oauthClientId: "YOUR_STAGING_PUBLIC_CLIENT_ID",
  oauthAuthorizationEndpoint: "https://YOUR_PROJECT_REF.supabase.co/auth/v1/oauth/authorize",
  oauthTokenEndpoint: "https://YOUR_PROJECT_REF.supabase.co/auth/v1/oauth/token",
  oauthRedirectUri: "https://staging.machtile.com/",
  oauthScope: "openid email profile",
  // Stage 2 central-access gate tag matched against app_metadata.systems
  // ("cloud" in production, "staging" on Cloud Staging).
  oauthSystemTag: "staging",
  supabaseUrl: "https://YOUR_PROJECT_REF.supabase.co",
  supabaseAnonKey: "YOUR_SUPABASE_ANON_KEY",
  tenantId: "00000000-0000-0000-0000-000000000001",
  reportAttachmentBucket: "machtile-report-files",
  enableFileUpload: true,
  // Optional. Set this to a phone-reachable URL for machine QR codes.
  // Examples:
  //   http://192.168.1.23:4173/
  //   https://dev.machtile.com/
  //   https://holaadam-tw.github.io/machtile-mini-mes/
  fieldReportBaseUrl: "",
  // 這些機台的「報工／完工」不准走舊路 field_report_upsert；留空＝照舊。
  fieldReportBlockedMachines: [],
  // Keep true for static hosts without SPA route fallback.
  // QR will use /?route=/m/report&machine=CNC-01 instead of /m/report?machine=CNC-01.
  useQueryRoutesForFieldReports: true,
  // Compare-only cloud capability read; legacy decisions always win.
  enableMachineCapabilityDualRead: false,
  useSupabase: false,
  // CNC field-report offline outbox (default false). true routes 現場報工
  // submit through the offline-first idempotent outbox seam (needs
  // migrations 202607110001–0003 on the target DB).
  enableOutboxSubmit: false,
  // Default off: recover uncertain final reports by read-first, same-UUID idempotent resend.
  enableReportUncertainRecover: false,
  reportAutoCloseOnSuccess: true,
  // 派工池接單：空陣列＝全部關；首波 pilot 可設 ["A01", "A03"]。
  dispatchPoolMachines: [],
  enableStandardFinishFlow: false,
  standardFinishFlowMachines: [],
  enableFinishClaimStartCombo: false,
  // 換機台第一版。RPC 尚未部署或探測失敗時，APP 會完整隱藏增強畫面。
  enableTakeover: false,
  takeoverMachines: [],
  // 選工單／開工分開：機台代號陣列；預設全關＝卡片照舊。
  enablePickStartFlow: false,
  startBackfillEnabled: false,
  reportTotalSemanticsEnabled: false,
  // L-194 不良分「已加工／未加工」兩格：要等雲端 fail_unprocessed 那包上線後才能開；關＝畫面與送出內容照舊。
  reportDefectKindsEnabled: false,
  reportCounterMetaRpcEnabled: false,
  outsourceReceiptDialogEnabled: false,
  enableMissingDoc4DeferAck: false,
  reportQtyJumpWarnEnabled: false,
  // 打錯數字防護：累計 > 工單量×1.5 且多 50 件以上，送出前問一次；改 false 一行關閉。
  enableQtySanityConfirm: true,
  homeOvertimeCardEnabled: false,
  overtimeStartCardEnabled: false,
  // HMC 卡片六盤料號推算；關閉時不讀固定工件資料、不改卡片 DOM。
  enableHmcPalletCard: false,
  enableHmcPalletStrip: false,
  hmcPalletCardMachines: ["B01", "B02"],
  enableHmcPalletDoing: false,
  hmcPalletDoingCompact: false,
  hmcPalletDoingMachines: ["B01", "B02"],
  enableHmcNoOrderMerge: false,
  hmcNoOrderMergeMachines: ["B01", "B02"],
  hmcPalletMap: {},
  pickStartFlowMachines: [],
  // 暫停接回（只收雲端 paused 的工序、出「開工／完工」；不開選工單／接手）。空陣列＝跟以前一樣。
  pausedResumeMachines: [],
  stickyCardPickMachines: [],
  // B01/B02: one page lists every assigned order; blank rows are not submitted.
  hmcAllOrdersMachines: [],
  hmcDailyStartMachines: [],
  finishClaimStartComboMachines: [],
  enableShortCompletion: false,
  enableOverPreviousReasonPrompt: false,
  shortCompletionMachines: [],
  // 完工防呆（owner 2026-12-02「完工防呆照建議」；closeShortGuardCore.js）：按完工送出時實做＜工單量 →
  // 先問「還差 N 件，確定這台不再做這張單了嗎？還要做請按停工」（改按停工／確定完工）。預設關；關＝零差異。
  enableCloseShortGuard: false,
  closeShortGuardMachines: [],
  // 組裝站平板報工（owner 2026-10-31 三週計畫）：false＝入口與畫面都不出現、不讀任何組裝資料。
  // 開之前要先有：派工橋同步這些站的工序（含 manufacture_ii_id）、雲端 machines 有這些站、Factory ReportPilotStations／
  // 站別目錄須為 MultiOrder 組裝站（不等於 CNC DispatchMulti）。assemblyStations 只接受 D01 D03 E01 F01 G01 H01；G01 依品名分閥件／幫浦測試。
  assemblyReportEnabled: false,
  assemblyStations: ["F01"],
  // 只有明列站別可從 App 完工關站；空或未設定＝全部關閉（fail closed）。
  assemblyCloseStations: [],
  // 依客戶開（owner 2026-10-31）：登入者 tenant_id 在這個清單裡才開；租戶不明或不在清單＝關。
  assemblyReportTenants: [],
  // 組裝站多人報工送雲端：true＝組裝站報工預覽／正式都帶 p_operator_app_user_ids（勾選的其他報工人 app_users id），
  // 雲端把登入者排第一、去重、最多 10 人，工廠寫 SI_Slect_OPNOs。必須等雲端 migration 20261101090000 套上才可開；
  // false＝送出內容跟今天一模一樣（CNC 機台永遠不帶）。
  assemblyMultiOperatorCommandEnabled: false,
  // owner 2026-10-31：組裝不會發現不良、測試台才會 → 只有這些站顯示「有不良品」，其他組裝站一律送不良 0。
  assemblyDefectStations: ["G01"],
  // 測試不良原因（之後設）：空＝用工廠同步的原因清單。自訂原因工廠 ReportFailReasonCodes 也要有，否則 guard 會擋。
  assemblyDefectReasons: [],
  // 完工時做的數量 < 工單數量 → 問「還差 N 個，確定短交？」＋原因；送出沿用 close 的 p_short_completion，
  // 需要該站列在 enableShortCompletion／shortCompletionMachines（工廠 ShortCompletionEnabled 也要開）。
  // Formal capacity calendar. Overtime and Saturday work must be appended as
  // approved `exceptions` entries; do not add a daily overtime shift.
  scheduleCalendar: {
    workdays: [1, 2, 3, 4, 5],
    holidays: [],
    shifts: [{
      label: "日班",
      startMinutes: 480,
      endMinutes: 1020,
      breakRanges: [{ startMinutes: 720, endMinutes: 780 }]
    }],
    exceptions: [],
    overtimeTemplate: { startMinutes: 1050, endMinutes: 1230 },
    sourceLabel: "正式班表：週一至週五 08:00–17:00；午休 12:00–13:00；加班需主管核准"
  },
  hmcScheduleProfiles: {
    B01: { palletCount: 6, spindleCapacity: 1, externalPrepAllowed: true },
    B02: { palletCount: 6, spindleCapacity: 1, externalPrepAllowed: true }
  },
  // Conservative estimator caps based on the YCM TCV2000A published feed
  // specification. A slower machine profile remains slower than these caps.
  gcodeEstimatorLimits: {
    rapidRateMmMin: 40000,
    maxFeedRateMmMin: 10000,
    reference: "YCM TCV2000A"
  },
  // Five valid same-program + same-machine estimated/actual pairs mark the
  // historical suggestion ready; the raw G-code estimate is still retained.
  gcodeCalibration: {
    minimumSamples: 5
  },
  // Optional G-code estimator v2 machine motion profiles. Keep this in
  // deployment config until the machine master schema owns these values.
  // Missing acceleration deliberately falls back to the v1 constant-speed model.
  gcodeMachineProfiles: {
    // "B01": {
    //   accelerationMmSec2: 1000,
    //   maxFeedRateMmMin: 10000,
    //   axes: {
    //     x: { maxRateMmMin: 30000, accelerationMmSec2: 900 },
    //     y: { maxRateMmMin: 30000, accelerationMmSec2: 900 },
    //     z: { maxRateMmMin: 24000, accelerationMmSec2: 700 }
    //   }
    // }
  },
  // Jev triage (2026-09-24): after an 異常 report the tablet asks the jev-triage Edge Function
  // for a SUGGESTION (who should look, how urgent) and shows it as a chip on the 紀錄 page.
  // Never notifies or assigns. Turn on only after `supabase functions deploy jev-triage`,
  // the AI_GATEWAY_API_KEY secret and migration 20260924143000 are in place.
  enableJevTriage: false,
  // 員工帳號管理 (2026-09-29): see config.js — delete + face counts need migration
  // 20260929120000 and the am-list-user-usage / am-delete-user functions first.
  enableAccountDelete: false,
  faceAdminUrl: "",
  // 人臉「已登記 N 張」獨立開關（不需 enableAccountDelete）；函式讀不到時顯示「—」。
  enableFaceStatus: true,
  // 上一道擋住（owner 2026-11-14「照建議」；prevStepNotifyCore.js）。預設都關。
  // enablePrevStepBlockHint：報工／關站被上一道擋時，多一句「卡在 A05（第 2 道）、請找 A05 或生管」。
  // enablePrevStepNotify：再加「通知生管」鍵＋提醒中心看板（生管以上）；開之前要先套雲端 migration 20261114170000。
  enablePrevStepBlockHint: false,
  enablePrevStepNotify: false,
  // A/B 機台已開智慧報工時，午報／完工不再退回直接寫 production_reports（只進雲端、不進舊 MES；REPORT #9）。預設關。
  hideLegacyReportForStationMachines: false,
  // 上方「重新整理＋最後更新時間＋自動更新」＋新版本提示搬上方列（owner 2026-12-04）。預設關：關＝零差異。
  enableDataRefreshControls: false,
  // 自動更新間隔（毫秒）。owner 2026-12-04 第二輪：畫面開著每 2 分鐘一次（輕量更新，只補卡片牆）；0＝只留手動鈕。
  autoDataRefreshMs: 120000,
  // 報工等結果的輪詢間隔（毫秒），合法 500–5000、非法退回 2000；逾時總時間不變。上線時改 1000。
  stationReportTerminalPollMs: 2000,
};
