// Production config template for the MachTile strict UI track (Gate P / P2).
// Copy to config.js on the production host and fill the production project
// values (the project itself is created in Gate P / P3). The anon key is the
// public API key only — production grants it ZERO table/RPC access (P1 strict
// bundle); every read/write goes through the signed-in session Bearer.
// Never put service-role or other privileged keys here.
window.MACHTILE_CONFIG = {
  cardStepTotalEnabled: false,
  // Enable only after machtile_submit_station_report has both expected reported parameters.
  sendReportedBaseline: false,
  enableReportUncertainRecover: false,
  enableOverPreviousReasonPrompt: false,
  enableHmcNoOrderMerge: false,
  hmcNoOrderMergeMachines: ["B01", "B02"],
  cardQtyInstantEnabled: false,
  // 委外送回狀態條；雲端欄位、橋同步與瀏覽器驗證完成前保持 false。
  enableOutsourceStatusStrip: false,
  orderDetailSimplifyEnabled: false,
  cardCycleTimeWithoutStartEnabled: false,
  dailyStartButtonInstantHideEnabled: false,
  hmcDailyStartMachines: [],
  overtimeStartButtonEnabled: false,
  overtimePromptEnabled: false,
  overtimeNoStartEnabled: false,
  shiftEndTime: "17:00",
  overtimeStartTime: "17:30", // Must match Factory OvertimeStartTime.
  enableTakeover: false,
  takeoverMachines: [],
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
  pickStartFlowMachines: [],
  // 暫停接回（只收雲端 paused 的工序、出「開工／完工」；不開選工單／接手）。空陣列＝跟以前一樣。
  pausedResumeMachines: [],
  stickyCardPickMachines: [],
  // Strict mode: app-level login gate before any route; planner/supervisor/
  // station accounts per Gate P P_AUTH_MODEL=AllAuthenticated.
  authMode: "strict",
  supabaseUrl: "https://YOUR_PRODUCTION_PROJECT_REF.supabase.co",
  supabaseAnonKey: "YOUR_PRODUCTION_SUPABASE_ANON_KEY",
  tenantId: "YOUR_PRODUCTION_TENANT_ID",
  reportAttachmentBucket: "machtile-report-files",
  enableFileUpload: true,
  fieldReportBaseUrl: "https://your-production-host.example.com/",
  useQueryRoutesForFieldReports: true,
  // Compare-only cloud capability read; legacy decisions always win.
  enableMachineCapabilityDualRead: false,
  useTenantHeaderAuth: true,
  useSupabase: false,
  useHmcWorklistSupabase: true,
  // Keep closed until the dispatch-pool RUNBOOK gates pass. First pilot: ["A01", "A03"].
  dispatchPoolMachines: [],
  enableStandardFinishFlow: false,
  standardFinishFlowMachines: [],
  enableScheduleContracts: false,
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
};
