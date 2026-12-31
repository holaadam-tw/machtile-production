(function attachWrongOrderHintCore(root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.MachTileWrongOrderHintCore = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function createWrongOrderHintCore() {
  "use strict";
  const DAY_MS = 86400000;
  const DEFAULTS = Object.freeze({ remainingQty: 5, remainingPercent: 5, staleDays: 7 });
  const number = (value) => typeof value === "number" && Number.isFinite(value) ? value : null;
  const text = (value) => String(value ?? "").trim();
  const time = (value) => { if (value === null || value === undefined || value === "") return null; const parsed = value instanceof Date ? value.getTime() : typeof value === "number" ? value : Date.parse(value); return Number.isFinite(parsed) ? parsed : null; };
  function eligibleCandidates(candidates, current) {
    const currentId = text(current?.workOrderId), partNo = text(current?.partNo), processKey = text(current?.processKey);
    if (!partNo || !processKey) return [];
    return (Array.isArray(candidates) ? candidates : []).filter((item) => item?.eligible === true && item.completed !== true && item.cancelled !== true
      && text(item.workOrderId) && text(item.workOrderId) !== currentId && text(item.partNo) === partNo && text(item.processKey) === processKey);
  }
  const no = (reason, extra = {}) => ({ show: false, reason, candidates: [], ...extra });
  function decide(input = {}) {
    if (input.acknowledgedThisShift === true) return no("acknowledged_this_shift");
    const reported = number(input.reportedTotal), orderQty = number(input.orderQty);
    if (reported === null || orderQty === null || orderQty <= 0) return no("unknown_quantity");
    const rule = { remainingQty: number(input.settings?.remainingQty) ?? DEFAULTS.remainingQty, remainingPercent: number(input.settings?.remainingPercent) ?? DEFAULTS.remainingPercent, staleDays: number(input.settings?.staleDays) ?? DEFAULTS.staleDays };
    // L-193：還剩幾件要扣掉不良（countedTotal＝良品＋全部不良；沒給＝照良品），沒超報時不小於 0
    const counted = Math.max(reported, number(input.countedTotal) ?? reported);
    const remaining = reported > orderQty ? orderQty - reported : Math.max(0, orderQty - counted), remainingPercent = remaining / orderQty * 100;
    if (!(remaining <= rule.remainingQty || remainingPercent <= rule.remainingPercent)) return no("not_near_full", { reported, orderQty, remaining, remainingPercent });
    const candidates = eligibleCandidates(input.candidates, input.current), now = time(input.now), last = time(input.lastReportedAt);
    const stale = now !== null && last !== null && now >= last && now - last >= rule.staleDays * DAY_MS;
    if (!candidates.length && !stale) return no(last === null ? "unknown_time_without_candidate" : "normal_finishing", { reported, orderQty, remaining, remainingPercent });
    return { show: true, reason: reported > orderQty ? "over" : candidates.length ? "near_full_with_candidate" : "near_full_stale", candidates, reported, orderQty, remaining, remainingPercent, overBy: Math.max(0, reported - orderQty) };
  }
  return Object.freeze({ DAY_MS, DEFAULTS, eligibleCandidates, decide });
});
