// closeShortGuardCore.js — 完工防呆（owner 2026-12-02「完工防呆照建議」）。
//
// 事故：A05 作業員把「暫停」誤按成「完工」，該道被關站、平板找不到單。
// 規則：平板按「完工」送出時，若這張單這道的實做（已報良品＋這次良品）＜工單量，先跳確認：
//   「還差 N 件，確定這台不再做這張單了嗎？還要做請按『停工』」
//   兩個按鈕：「改按停工」（關掉完工畫面、直接帶到停工流程）／「確定完工」（仍短少 → 接既有短交完工要原因）。
//   數量足夠（≥ 工單量）不跳；已經在短交區選好原因＝作業員是故意短交，不再跳。
// 旗標（預設關；關＝畫面與行為跟以前一模一樣，一行都不多跑）：
//   config.enableCloseShortGuard   true 才啟用
//   config.closeShortGuardMachines 機台清單（["A05"]、"A01,A05"、["*"]＝全部）；空＝全部關閉（fail closed）
// DOM 與送出流程留在 app.js；這裡只做可測的決策。畫面文字一律回 i18n key（i18n.js 與 locales/*.json 都要有）。
(function attachMachTileCloseShortGuardCore(root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MachTileCloseShortGuardCore = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function createMachTileCloseShortGuardCore() {
  "use strict";

  const CHOICES = Object.freeze(["stop", "finish", "cancel"]);

  function normCode(value) {
    return String(value ?? "").trim().toUpperCase();
  }

  function machineList(value) {
    const items = Array.isArray(value) ? value : typeof value === "string" ? value.split(",") : [];
    return items.map(normCode).filter(Boolean);
  }

  // 這台有沒有開完工防呆（旗標＋機台清單，兩個都要）
  function enabledFor(config, machineCode) {
    if (!config || config.enableCloseShortGuard !== true) return false;
    const code = normCode(machineCode);
    if (!code) return false;
    const list = machineList(config.closeShortGuardMachines);
    return list.includes("*") || list.includes(code);
  }

  // 同一個完工畫面、同一台、同一道、同一個實做數只問一次（「確定完工」後去選原因再送，不再重問）
  function ackKey({ token, machineCode, processId, total } = {}) {
    return [String(token ?? ""), normCode(machineCode), String(processId ?? ""), String(Number(total))].join("|");
  }

  // 送出完工前的決定：
  //   proceed     照原流程送（不是完工／數量讀不到／數量足夠／已選短交原因／已確認且這台沒開短交）
  //   ask         跳確認（還差 gap 件）
  //   need_reason 已按過「確定完工」、這台有短交完工、但還沒選原因 → 擋下、帶到短交原因
  function decide({ reportType, planned, total, reasonSelected = false, acked = false, shortCompletionEnabled = false } = {}) {
    if (reportType !== "finish") return { action: "proceed", why: "not_finish", gap: 0 };
    const plan = Number(planned);
    const done = Number(total);
    if (!Number.isFinite(plan) || plan <= 0 || !Number.isFinite(done)) return { action: "proceed", why: "unknown_qty", gap: 0 };
    if (done >= plan) return { action: "proceed", why: "enough", gap: 0 };
    const gap = plan - done;
    if (reasonSelected) return { action: "proceed", why: "reason_selected", gap };
    if (acked) return shortCompletionEnabled ? { action: "need_reason", why: "acked", gap } : { action: "proceed", why: "acked", gap };
    return { action: "ask", why: "short", gap };
  }

  // 作業員在確認卡上的選擇 →
  //   stop        關掉完工畫面、打開停工流程（不送任何完工）
  //   cancel      回完工畫面（不送）
  //   proceed     確定完工且不需要原因（這台沒開短交，或已選原因）→ 照原流程送
  //   need_reason 確定完工、這台有短交完工、還沒選原因 → 擋下、帶到短交原因
  function afterChoice({ choice, shortCompletionEnabled = false, reasonSelected = false } = {}) {
    if (choice === "stop") return { action: "stop" };
    if (choice !== "finish") return { action: "cancel" };
    if (shortCompletionEnabled && !reasonSelected) return { action: "need_reason" };
    return { action: "proceed" };
  }

  function entryDecision({ takeoverEnabled = false, allowTakeover = false, planned, reported } = {}) {
    if (!takeoverEnabled) return { action: "proceed", why: "not_takeover", gap: null };
    const plan = Number(planned);
    const done = Number(reported);
    const known = planned !== null && planned !== undefined && planned !== ""
      && reported !== null && reported !== undefined && reported !== ""
      && Number.isFinite(plan) && plan > 0 && Number.isFinite(done) && done >= 0;
    const gap = known && done < plan ? plan - done : null;
    if (known && done >= plan) return { action: "proceed", why: "enough", gap: null };
    if (allowTakeover || gap !== null) return { action: "ask", why: allowTakeover ? "allow_takeover" : "remaining", gap };
    return { action: "proceed", why: known ? "enough" : "unknown_qty", gap: null };
  }

  const KEYS = Object.freeze({
    title: "close_short_guard_title",
    titleUnknown: "close_short_guard_title_unknown",
    body: "close_short_guard_body",
    stop: "close_short_guard_stop",
    stopNoTakeover: "close_short_guard_stop_no_takeover",
    finish: "close_short_guard_finish",
    cancel: "close_short_guard_cancel",
    needReason: "close_short_guard_need_reason",
    noStop: "close_short_guard_no_stop",
  });

  return Object.freeze({ CHOICES, KEYS, enabledFor, ackKey, decide, afterChoice, entryDecision });
});
