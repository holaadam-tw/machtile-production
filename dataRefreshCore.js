// dataRefreshCore.js — 上方「重新整理＋最後更新時間＋自動更新」的純邏輯（owner 2026-12-04「重新整理和更新提示一起做」）。
//
// 與 appUpdateCore.js 同款 UMD：瀏覽器掛 window.MachTileDataRefreshCore、node 用 module.exports（單元測試）。
// 這支檔案沒有任何 I/O、DOM 或計時器；取時間、發請求、動 DOM 都在 app.js。
// 時間顯示跟 tvWallCore.js 同一套 Asia/Taipei（固定 +8h，無日光節約）口徑。
//
// owner 2026-12-04 第二輪定案：平時不主動更新；只在 ①剛登入 ②畫面開著有人看時每 2 分鐘（可調，
// config.autoDataRefreshMs 預設 120000＝120 秒）③送出數字之後 更新；分頁在背景不更新。
// 定時／回到可見走 app.js 的「輕量更新」（machtileLightRefreshCards，只補卡片牆），不是這支 core 的職責。
(function (root, factory) {
  const api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.MachTileDataRefreshCore = api;
})(typeof window !== "undefined" ? window : globalThis, function () {
  "use strict";

  const TZ_OFFSET_MS = 8 * 60 * 60 * 1000;   // Asia/Taipei
  const STALE_AFTER_MS = 5 * 60 * 1000;      // 超過 5 分鐘沒有成功載入 → is-stale
  const STALE_RECHECK_MS = 30 * 1000;        // 每 30 秒重算 stale（只改 class，不發請求）
  const VISIBLE_MIN_GAP_MS = 30 * 1000;      // visibilitychange 回到可見：距上次成功 ≥30 秒才補跑一次
  const MIN_TIMER_MS = 1000;                 // 排程下限（避免太密的 timeout）
  const BLOCKED_RETRY_MS = 15 * 1000;        // 到期但條件不滿足（分頁隱藏／busy）時的重新檢查間隔

  const pad2 = (value) => String(value).padStart(2, "0");

  // 台灣時間 HH:MM；讀不到（0／NaN／負數）→ 空字串
  function formatTime(ms) {
    if (!Number.isFinite(ms) || ms <= 0) return "";
    const d = new Date(ms + TZ_OFFSET_MS);
    return `${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}`;
  }

  function intervalEnabled(intervalMs) {
    return Number.isFinite(Number(intervalMs)) && Number(intervalMs) > 0;
  }

  // 自動更新的共同閘門（shouldAutoRefresh 與 shouldRefreshOnVisible 都要全過）：
  // 旗標開、間隔 > 0（0＝只留手動鈕）、文件可見、真資料來源、已登入、非 TV 頁、沒有另一個重抓在飛、不在 busy 狀態。
  function gatesOk({ enabled, intervalMs, visible, source, signedIn, tv, inFlight, busy } = {}) {
    return enabled === true
      && intervalEnabled(intervalMs)
      && visible === true
      && source === "supabase"
      && signedIn === true
      && tv !== true
      && inFlight !== true
      && busy !== true;
  }

  // 定時自動更新：閘門全過，而且距上次成功載入已經過了 intervalMs。
  // 還沒有成功載入過（lastSuccessAt 0／NaN）→ 不跑（等初次載入完成）。
  function shouldAutoRefresh({ lastSuccessAt, now = Date.now(), ...gates } = {}) {
    if (!gatesOk(gates)) return false;
    const last = Number(lastSuccessAt);
    if (!Number.isFinite(last) || last <= 0) return false;
    return now - last >= Number(gates.intervalMs);
  }

  // visibilitychange 回到可見：閘門全過，而且距上次成功 ≥30 秒（跟 intervalMs 取法無關；仍需 intervalMs > 0＝自動有開）。
  function shouldRefreshOnVisible({ lastSuccessAt, now = Date.now(), minGapMs = VISIBLE_MIN_GAP_MS, ...gates } = {}) {
    if (!gatesOk(gates)) return false;
    const last = Number(lastSuccessAt);
    if (!Number.isFinite(last) || last <= 0) return false;
    return now - last >= Math.max(1, Number(minGapMs) || VISIBLE_MIN_GAP_MS);
  }

  // 下一次檢查的延遲：還沒到期 → 剛好到到期那一刻；到期但被擋（隱藏／busy）→ min(interval, 15s) 再檢查一次；
  // 從未成功載入 → 先等一個 interval。app.js 用 setTimeout 排這個延遲，每次狀態變動重排。
  // LOW-3（2026-12-04 第三輪）：上一次嘗試是「請求失敗」（lastFailureAt 在 lastSuccessAt 之後、其後沒有成功過）
  // → 從失敗那一刻起退回一個完整 interval 再試——斷網時不要每 15 秒打一次。「被 busy／隱藏擋住」不是失敗，
  // 不會設 lastFailureAt，維持下面的有界短重試；退避窗口已過（期間沒有新失敗）也回到有界短重試。
  function nextDelayMs({ intervalMs, lastSuccessAt, lastFailureAt = 0, now = Date.now() } = {}) {
    const interval = Number(intervalMs);
    if (!intervalEnabled(interval)) return 0;
    const failure = Number(lastFailureAt);
    const last = Number(lastSuccessAt);
    if (Number.isFinite(failure) && failure > 0 && (!(last > 0) || failure > last)) {
      const backoff = failure + interval - now;
      if (backoff > 0) return Math.max(MIN_TIMER_MS, backoff);
    }
    if (!Number.isFinite(last) || last <= 0) return interval;
    const remaining = last + interval - now;
    if (remaining > 0) return Math.max(MIN_TIMER_MS, remaining);
    return Math.max(MIN_TIMER_MS, Math.min(interval, BLOCKED_RETRY_MS));
  }

  // 超過 5 分鐘沒有成功載入 → true；還沒成功載入過 → false（時間戳顯示「尚未更新」，不標紅）。
  function isStale(lastSuccessAt, now = Date.now()) {
    const last = Number(lastSuccessAt);
    if (!Number.isFinite(last) || last <= 0) return false;
    return now - last >= STALE_AFTER_MS;
  }

  return { TZ_OFFSET_MS, STALE_AFTER_MS, STALE_RECHECK_MS, VISIBLE_MIN_GAP_MS, MIN_TIMER_MS, BLOCKED_RETRY_MS,
    formatTime, intervalEnabled, gatesOk, shouldAutoRefresh, shouldRefreshOnVisible, nextDelayMs, isStale };
});
