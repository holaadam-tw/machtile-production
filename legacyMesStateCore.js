(function attachMachTileLegacyMesStateCore(root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MachTileLegacyMesStateCore = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function createMachTileLegacyMesStateCore() {
  "use strict";
  const FRESH_MS = 10 * 60 * 1000;
  const CLOCK_SKEW_MS = 2 * 60 * 1000; // 平板時鐘比雲端慢一點時照樣顯示
  const LABELS = Object.freeze({ running: "生產中", stopped: "停工" });
  function labelModel(value, syncedAt, nowMs = Date.now()) {
    const state = typeof value === "string" ? value.trim().toLowerCase() : "";
    const syncedMs = typeof syncedAt === "string" && syncedAt.trim() ? Date.parse(syncedAt) : NaN;
    const ageMs = Number(nowMs) - syncedMs;
    if (!Object.prototype.hasOwnProperty.call(LABELS, state)
      || !Number.isFinite(syncedMs) || !Number.isFinite(ageMs) || ageMs < -CLOCK_SKEW_MS || ageMs > FRESH_MS) return null;
    const syncedTime = new Date(syncedMs).toLocaleTimeString("zh-TW", {
      timeZone: "Asia/Taipei", hour: "2-digit", minute: "2-digit", hour12: false
    });
    return { state, label: LABELS[state], syncedTime };
  }
  return Object.freeze({ FRESH_MS, CLOCK_SKEW_MS, labelModel });
});
