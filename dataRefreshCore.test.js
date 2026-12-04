const test = require("node:test");
const assert = require("node:assert/strict");
const core = require("./dataRefreshCore.js");

const IDLE = { enabled: true, intervalMs: 60_000, visible: true, source: "supabase", signedIn: true,
  tv: false, inFlight: false, busy: false, lastSuccessAt: 1_000_000, now: 1_060_000 };

test("shouldAutoRefresh runs when every gate passes and the interval elapsed", () => {
  assert.equal(core.shouldAutoRefresh(IDLE), true);
  assert.equal(core.shouldAutoRefresh({ ...IDLE, now: IDLE.lastSuccessAt + core.STALE_AFTER_MS }), true, "long overdue still runs");
});

test("shouldAutoRefresh fails on any single violated gate", () => {
  const cases = [
    { enabled: false }, { enabled: undefined },
    { intervalMs: 0 }, { intervalMs: NaN }, { intervalMs: -1000 },
    { visible: false }, { source: "mock" }, { source: "" },
    { signedIn: false }, { tv: true }, { inFlight: true }, { busy: true },
  ];
  for (const patch of cases) {
    assert.equal(core.shouldAutoRefresh({ ...IDLE, ...patch }), false, JSON.stringify(patch));
  }
});

test("shouldAutoRefresh waits the whole interval and needs a first success", () => {
  assert.equal(core.shouldAutoRefresh({ ...IDLE, now: IDLE.lastSuccessAt + 59_999 }), false, "one ms early must not run");
  assert.equal(core.shouldAutoRefresh({ ...IDLE, lastSuccessAt: 0 }), false, "no success yet");
  assert.equal(core.shouldAutoRefresh({ ...IDLE, lastSuccessAt: Number.NaN }), false, "invalid timestamp");
});

test("shouldRefreshOnVisible needs a 30s gap plus the same gates", () => {
  assert.equal(core.shouldRefreshOnVisible({ ...IDLE, now: IDLE.lastSuccessAt + 30_000 }), true);
  assert.equal(core.shouldRefreshOnVisible({ ...IDLE, now: IDLE.lastSuccessAt + 29_999 }), false);
  assert.equal(core.shouldRefreshOnVisible({ ...IDLE, now: IDLE.lastSuccessAt + 30_000, busy: true }), false);
  assert.equal(core.shouldRefreshOnVisible({ ...IDLE, now: IDLE.lastSuccessAt + 30_000, visible: false }), false);
  assert.equal(core.shouldRefreshOnVisible({ ...IDLE, intervalMs: 120_000, now: IDLE.lastSuccessAt + 35_000 }), true,
    "visible-return uses the 30s gap, not the full interval");
  assert.equal(core.shouldRefreshOnVisible({ ...IDLE, intervalMs: 0, now: IDLE.lastSuccessAt + 60_000 }), false,
    "manual-only mode (0) never auto refreshes, even on visible");
  assert.equal(core.shouldRefreshOnVisible({ ...IDLE, lastSuccessAt: 0, now: 5_000_000 }), false);
});

test("nextDelayMs lands on the due moment, re-checks while blocked, waits an interval before first success", () => {
  assert.equal(core.nextDelayMs({ intervalMs: 60_000, lastSuccessAt: 1_000, now: 1_000 }), 60_000);
  assert.equal(core.nextDelayMs({ intervalMs: 60_000, lastSuccessAt: 1_000, now: 31_000 }), 30_000);
  assert.equal(core.nextDelayMs({ intervalMs: 60_000, lastSuccessAt: 1_000, now: 61_000 }), core.BLOCKED_RETRY_MS);
  assert.equal(core.nextDelayMs({ intervalMs: 60_000, lastSuccessAt: 1_000, now: 999_000 }), core.BLOCKED_RETRY_MS,
    "long overdue keeps a bounded re-check cadence");
  assert.equal(core.nextDelayMs({ intervalMs: 1_200, lastSuccessAt: 1_000, now: 5_000 }), 1_200,
    "short intervals re-check at their own cadence");
  assert.equal(core.nextDelayMs({ intervalMs: 60_000, lastSuccessAt: 0, now: 1_000 }), 60_000, "never loaded: wait one interval");
  assert.equal(core.nextDelayMs({ intervalMs: 60_000, lastSuccessAt: 1_000, now: 60_500 }), core.MIN_TIMER_MS, "sub-second remainder floors at 1s");
  assert.equal(core.nextDelayMs({ intervalMs: 0, lastSuccessAt: 1_000, now: 1_000 }), 0, "manual-only mode schedules nothing");
});

// LOW-3（2026-12-04 第三輪）：上一次嘗試是「請求失敗」（其後沒有成功過）→ 下一次退回一個完整 interval；
// 「被 busy／隱藏擋住」（沒有失敗紀錄）維持既有 15 秒有界短重試。
test("nextDelayMs backs off a full interval after a request failure, while busy-blocked keeps the short retry", () => {
  // 請求失敗：從失敗那一刻起等一個 interval（不是 15 秒）。
  assert.equal(core.nextDelayMs({ intervalMs: 120_000, lastSuccessAt: 1_000_000, lastFailureAt: 1_060_000, now: 1_060_000 }), 120_000,
    "a fresh failure waits one full interval before the next attempt");
  assert.equal(core.nextDelayMs({ intervalMs: 120_000, lastSuccessAt: 1_000_000, lastFailureAt: 1_060_000, now: 1_100_000 }), 80_000,
    "mid-backoff keeps waiting until failure+interval");
  assert.equal(core.nextDelayMs({ intervalMs: 120_000, lastSuccessAt: 1_000_000, lastFailureAt: 1_060_000, now: 1_060_500 }), 119_500,
    "the backoff counts from the failure, not from the stale success");
  assert.equal(core.nextDelayMs({ intervalMs: 10_000, lastSuccessAt: 1_000, lastFailureAt: 5_000, now: 5_000 }), 10_000,
    "short intervals back off at their own length");
  // 退避窗口已過（沒有新失敗、也沒有成功）→ 回到有界短重試（同 busy-block），不比 15 秒更密。
  assert.equal(core.nextDelayMs({ intervalMs: 120_000, lastSuccessAt: 1_000_000, lastFailureAt: 1_060_000, now: 1_200_000 }), core.BLOCKED_RETRY_MS,
    "past the backoff window the bounded re-check cadence resumes");
  // 成功之後（app 會把 lastFailureAt 清 0；這裡也防禦「失敗比成功舊」的輸入）→ 正常排程，不受失敗影響。
  assert.equal(core.nextDelayMs({ intervalMs: 120_000, lastSuccessAt: 1_060_000, lastFailureAt: 0, now: 1_060_000 }), 120_000,
    "a cleared failure record schedules normally");
  assert.equal(core.nextDelayMs({ intervalMs: 120_000, lastSuccessAt: 2_000_000, lastFailureAt: 1_060_000, now: 2_060_000 }), 60_000,
    "a failure older than the last success is ignored (scheduling counts from the success)");
  // 沒帶 lastFailureAt（舊呼叫方式）→ 行為與第三輪之前完全相同。
  assert.equal(core.nextDelayMs({ intervalMs: 60_000, lastSuccessAt: 1_000, now: 61_000 }), core.BLOCKED_RETRY_MS,
    "omitting lastFailureAt keeps the pre-LOW-3 behavior");
  // 被 busy 擋住（單純沒有成功、也沒有失敗）→ 既有 15 秒短重試不變。
  assert.equal(core.nextDelayMs({ intervalMs: 120_000, lastSuccessAt: 1_000_000, now: 1_200_000 }), core.BLOCKED_RETRY_MS,
    "busy-blocked (no failure) still re-checks at the bounded cadence");
});

test("isStale flips exactly five minutes after the last success", () => {
  assert.equal(core.isStale(1_000_000, 1_000_000 + core.STALE_AFTER_MS - 1), false);
  assert.equal(core.isStale(1_000_000, 1_000_000 + core.STALE_AFTER_MS), true);
  assert.equal(core.isStale(0, 5_000_000), false, "never loaded is not stale");
  assert.equal(core.isStale(Number.NaN, 5_000_000), false);
});

test("formatTime prints Asia/Taipei HH:MM and blanks invalid input", () => {
  assert.equal(core.formatTime(Date.UTC(2026, 11, 4, 0, 5)), "08:05");
  assert.equal(core.formatTime(Date.UTC(2026, 11, 4, 15, 59)), "23:59");
  assert.equal(core.formatTime(Date.UTC(2026, 11, 3, 16, 0)), "00:00");
  assert.equal(core.formatTime(0), "");
  assert.equal(core.formatTime(-1), "");
  assert.equal(core.formatTime(Number.NaN), "");
});

// owner 2026-12-04 第二輪：autoDataRefreshMs 預設改 120000（2 分鐘，畫面開著才跑）。
// interval 對 core 是參數（不設預設），這組測試把正式預設值當參數釘住行為。
test("the shipped 120000ms interval drives ticks exactly every two minutes", () => {
  const DEFAULT_INTERVAL_MS = 120_000;
  assert.equal(core.shouldAutoRefresh({ ...IDLE, intervalMs: DEFAULT_INTERVAL_MS, now: IDLE.lastSuccessAt + 119_999 }), false, "one ms early must not run");
  assert.equal(core.shouldAutoRefresh({ ...IDLE, intervalMs: DEFAULT_INTERVAL_MS, now: IDLE.lastSuccessAt + 120_000 }), true, "fires at the two-minute mark");
  assert.equal(core.shouldAutoRefresh({ ...IDLE, intervalMs: DEFAULT_INTERVAL_MS, now: IDLE.lastSuccessAt + 600_000 }), true, "long overdue still runs");
  assert.equal(core.nextDelayMs({ intervalMs: DEFAULT_INTERVAL_MS, lastSuccessAt: 1_000, now: 1_000 }), 120_000, "schedules the next tick one interval out");
  assert.equal(core.nextDelayMs({ intervalMs: DEFAULT_INTERVAL_MS, lastSuccessAt: 1_000, now: 121_000 }), core.BLOCKED_RETRY_MS,
    "overdue but blocked (hidden/busy) re-checks at the bounded cadence, not the full interval");
  assert.equal(core.shouldRefreshOnVisible({ ...IDLE, intervalMs: DEFAULT_INTERVAL_MS, now: IDLE.lastSuccessAt + 30_000 }), true,
    "returning to a visible tab after 30s refreshes without waiting the full two minutes");
});
