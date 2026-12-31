// Stage-2 station report command contract (stage2-report/03).
// This module only builds/verifies the APP boundary. It never writes directly
// to production_reports and never treats a preview as an applied report.
(function attachMachTileStationReportCore(root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MachTileStationReportCore = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function createMachTileStationReportCore() {
  "use strict";

  const FAIL_REASON_DEFAULTS = Object.freeze(["尺寸不良", "外觀", "刀具崩", "試刀", "材料不良", "其他"]);
  const ALLOWED_ACKS = Object.freeze([
    "PREV_OUTSOURCE_UNCONFIRMED", "AUTO_PULL_ACK", "OLD_ORDER_NEWER_OPEN",
    "HIGH_FAIL_RATIO", "FAIL_ONLY", "EXCEEDS_ORDER_QTY", "DUPLICATE_SUSPECTED",
    "GUARD_STATE_CHANGED", "PREV_OUTSOURCE_DOC_MISSING_DEFER",
  ]);
  const HARD_REJECTS = Object.freeze([
    "QTY_EXCEEDS_AVAILABLE", "AUTO_PULL_WOULD_GO_NEGATIVE", "REPORT_NOTE_REQUIRED",
    "INVALID_REPORT_QTY", "FAIL_REASON_REQUIRED", "INVALID_FAIL_REASON", "INVALID_ACK",
    "INVALID_GUARD_SNAPSHOT", "REPORT_DISABLED", "STATION_NOT_STARTED", "ITEM_CLOSED",
    "LEGACY_STATE_INCONSISTENT", "REPORT_ENGINE_FAILED", "TX_PROMOTION_BLOCKED", "LEDGER_CONFLICT",
    "STALE_COMMAND", "ORDER_MISMATCH", "PART_NO_MISMATCH", "INVALID_FINISH_STATUS",
  ]);
  const SOFT_REJECTS = Object.freeze([
    "PREV_OUTSOURCE_UNCONFIRMED", "AUTO_PULL_ACK", "OLD_ORDER_NEWER_OPEN", "HIGH_FAIL_RATIO",
    "FAIL_ONLY", "EXCEEDS_ORDER_QTY", "DUPLICATE_SUSPECTED", "GUARD_STATE_CHANGED",
    "QTY_OVER_PREVIOUS_WITH_REASON",
  ]);
  const MISSING_DOC4_DEFER_ACK = "PREV_OUTSOURCE_DOC_MISSING_DEFER";
  const GUARD_LABELS = Object.freeze({
    PREV_OUTSOURCE_UNCONFIRMED: "上一道委外尚未確認收貨",
    AUTO_PULL_ACK: "本次將產生先領倉量單",
    OLD_ORDER_NEWER_OPEN: "同料號已有較新工單",
    HIGH_FAIL_RATIO: "本次不良比例較高",
    QTY_EXCEEDS_AVAILABLE: "本次數量超過可報數",
    QTY_OVER_PREVIOUS_WITH_REASON: "本次數量比上一站多",
  });
  const OVER_PREVIOUS_ACK = "QTY_OVER_PREVIOUS_WITH_REASON";
  const OVER_PREVIOUS_FIXED_REASONS = Object.freeze(["F01 漏報／晚報", "同一台重測"]);

  // 報工等結果的輪詢間隔（owner 2026-12-04 第二輪：寫死的 2 秒改成可調，合法 500–5000，非法值退回 2000）。
  // app.js 用 config.stationReportTerminalPollMs 餵這裡；waitForTerminal 的預設值維持 2000＝非法值的退回值。
  const TERMINAL_POLL_DEFAULT_MS = 2000;
  const TERMINAL_POLL_MIN_MS = 500;
  const TERMINAL_POLL_MAX_MS = 5000;
  function terminalPollMs(value) {
    const pollMs = Number(value);
    return Number.isFinite(pollMs) && pollMs >= TERMINAL_POLL_MIN_MS && pollMs <= TERMINAL_POLL_MAX_MS
      ? pollMs
      : TERMINAL_POLL_DEFAULT_MS;
  }
  // 逾時總時間不變的等待計畫：間隔縮短＝輪詢次數變多（maxAttempts＝ceil(總時間/間隔)）。
  // 例：180000ms 逾時在 2000ms 時是 90 次（原本寫死的 90）、1000ms 時 180 次、500ms 時 360 次。
  function terminalPollPlan(pollMs, totalTimeoutMs) {
    const intervalMs = terminalPollMs(pollMs);
    const total = Number(totalTimeoutMs);
    const maxAttempts = Number.isFinite(total) && total > 0
      ? Math.max(1, Math.ceil(total / intervalMs))
      : Infinity;
    return { intervalMs, maxAttempts };
  }
  function softRejectEnabled(code, options = {}) {
    return (SOFT_REJECTS.includes(code) && (code !== OVER_PREVIOUS_ACK || options.enableOverPreviousReasonPrompt === true)) ||
      (options.enableMissingDoc4DeferAck === true && code === MISSING_DOC4_DEFER_ACK);
  }
  function overPreviousReportNote(value) {
    const note = String(value || "").trim();
    if (OVER_PREVIOUS_FIXED_REASONS.includes(note)) return note;
    if (note.startsWith("其他：") && [...note.slice(3).trim()].length >= 4) return `其他：${note.slice(3).trim()}`;
    throw new ContractError("QTY_OVER_PREVIOUS_REASON_REQUIRED", "請選擇多報原因；其他原因至少填 4 個字。");
  }
  function guardMessage(code, message, fallback = "請聯絡管理員。") {
    const text = typeof message === "string" ? message.trim() : "";
    return text && text !== code ? text : GUARD_LABELS[code] || fallback;
  }
  const REPORT_SELECT = "command_uuid,command_type,status,good_qty,fail_qty,preview_result,reject_code,reject_message,legacy_snapshot,requested_at";
  const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  const DOC4_FINGERPRINT_RE = /^[0-9a-f]{64}$/i;
  const OUTSOURCE_RECEIPT_CODES = Object.freeze([
    "PREV_OUTSOURCE_RECEIPT_REQUIRED", "PREV_OUTSOURCE_RECEIPT_QTY_INVALID",
    "PREV_OUTSOURCE_RECEIPT_STALE", "PREV_OUTSOURCE_RECEIPT_NOT_EXPECTED",
  ]);

  class ContractError extends Error {
    constructor(code, message) { super(message); this.name = "StationReportContractError"; this.code = code; }
  }

  function isPlainObject(value) {
    if (!value || typeof value !== "object" || Array.isArray(value)) return false;
    const proto = Object.getPrototypeOf(value);
    return proto === Object.prototype || proto === null;
  }

  function jsonBytes(value) {
    const json = JSON.stringify(value);
    if (typeof TextEncoder === "function") return new TextEncoder().encode(json).length;
    return unescape(encodeURIComponent(json)).length;
  }

  function reportMachineEnabled(reportEnabledMachines, machineCode) {
    if (!isPlainObject(reportEnabledMachines)) return false;
    const code = String(machineCode || "").trim().toUpperCase();
    return Boolean(code && reportEnabledMachines[code] === true);
  }

  function isGuardConfig(value, machineCode) {
    const code = String(machineCode || "").trim().toUpperCase();
    return isPlainObject(value) && value.factory_synced === true && String(value.machine_code || "").trim() === code &&
      isPlainObject(value.report_enabled_machines) && typeof value.report_enabled === "boolean" &&
      value.report_enabled === (value.report_enabled_machines[code] === true) &&
      Array.isArray(value.fail_reason_codes) && value.fail_reason_codes.length > 0 &&
      value.fail_reason_codes.every((reason) => typeof reason === "string" && reason.trim().length > 0);
  }

  function guardConfigReportEnabled(value, machineCode) {
    return isGuardConfig(value, machineCode) && value.report_enabled === true;
  }

  function legacyIdentityFromProjection(row) {
    if (!isPlainObject(row) || !Number.isInteger(row.legacy_index_sn) || row.legacy_index_sn < 1 ||
        (row.manufacture_ii_id != null && (typeof row.manufacture_ii_id !== "string" || !row.manufacture_ii_id.trim() || row.manufacture_ii_id.length > 100)) ||
        typeof row.simulation_id !== "string" || !row.simulation_id.trim() || row.simulation_id.length > 20) {
      throw new ContractError("REPORT_CONTEXT_REQUIRED", "舊 MES IndexSN、ManufactureII Id 或 SimulationId 不完整；已阻擋送出。");
    }
    return {
      expectedIndexSn: row.legacy_index_sn,
      manufactureIiId: row.manufacture_ii_id == null ? null : row.manufacture_ii_id.trim(),
      expectedSimulationId: row.simulation_id.trim(),
    };
  }

  function positiveSeconds(value) {
    const seconds = Number(value);
    return Number.isFinite(seconds) && seconds > 0 ? seconds : null;
  }

  // Factory's preview is authoritative. The existing cloud-synced process value is
  // only a fallback when the applier has not returned FWC/IQR timing yet.
  function previewCycleTime(previewResult, fallbackSeconds = null) {
    const rate = isPlainObject(previewResult?.rate_check) ? previewResult.rate_check : {};
    const owner = positiveSeconds(rate.FWC_OwnerCycleSeconds ?? rate.fwc_owner_cycle_seconds ?? previewResult?.FWC_OwnerCycleSeconds);
    if (owner) return { seconds: owner, source: "FWC_OwnerCycleSeconds", estimated: false };
    const iqr = positiveSeconds(rate.iqr_cycle_seconds ?? rate.IQRCycleSeconds ?? previewResult?.iqr_cycle_seconds);
    if (iqr) return { seconds: iqr, source: "IQR 實測估計", estimated: true };
    const fallback = positiveSeconds(fallbackSeconds);
    return fallback ? { seconds: fallback, source: "既有同步工時", estimated: true } : null;
  }

  function rateReasonableness({ previewResult, fallbackSeconds = null, startedAt, serverNow, reportedQty } = {}) {
    const cycle = previewCycleTime(previewResult, fallbackSeconds);
    const startMs = Date.parse(startedAt);
    const nowMs = Date.parse(serverNow);
    const qty = Number(reportedQty);
    if (!cycle || !Number.isFinite(startMs) || !Number.isFinite(nowMs) || nowMs < startMs ||
        !Number.isInteger(qty) || qty < 0) return null;
    const maxQty = Math.floor((nowMs - startMs) / 1000 / cycle.seconds);
    return {
      maxQty,
      reportedQty: qty,
      cycleSeconds: cycle.seconds,
      source: cycle.source,
      estimated: cycle.estimated,
      warn: qty > maxQty,
      message: qty > maxQty ? `照工時這段時間最多約 ${maxQty} 件，你報 ${qty} 件，請確認` : "",
    };
  }

  function validateReportInput(input, failReasonCodes = FAIL_REASON_DEFAULTS) {
    const x = input || {};
    const good = Number(x.goodQty);
    const fail = Number(x.failQty);
    if (!Number.isInteger(good) || !Number.isInteger(fail) || good < 0 || fail < 0 || good > 100000 || fail > 100000 || good + fail < 1) {
      throw new ContractError("INVALID_REPORT_QTY", "良品與不良品須為 0–100000 件，合計至少 1 件。");
    }
    const reasons = Array.isArray(failReasonCodes) ? failReasonCodes.filter((v) => typeof v === "string") : [];
    if (fail > 0 && (!x.failReasonCode || !reasons.includes(x.failReasonCode))) {
      throw new ContractError(x.failReasonCode ? "INVALID_FAIL_REASON" : "FAIL_REASON_REQUIRED", "請選擇有效的不良原因。");
    }
    if (fail === 0 && x.failReasonCode) throw new ContractError("INVALID_FAIL_REASON", "沒有不良品時不可帶不良原因。");
    const note = String(x.reportNote || "");
    if (note.length > 500) throw new ContractError("INVALID_REPORT_NOTE", "備註不可超過 500 字。");
    if (fail > 0 && x.failReasonCode === "其他" && !note.trim()) {
      throw new ContractError("REPORT_NOTE_REQUIRED", "選擇其他不良原因時，備註必須填寫一句說明。");
    }
    const acks = Array.isArray(x.acks) ? [...new Set(x.acks)] : [];
    if (acks.some((ack) => !ALLOWED_ACKS.includes(ack))) throw new ContractError("INVALID_ACK", "確認項目無效，請重新預覽。");
    if (acks.includes("OLD_ORDER_NEWER_OPEN") && !note.trim()) throw new ContractError("REPORT_NOTE_REQUIRED", "報在舊工單須填原因。");
    const snapshot = x.clientGuardSnapshot ?? null;
    if (snapshot !== null && (!isPlainObject(snapshot) || jsonBytes(snapshot) > 16 * 1024)) {
      throw new ContractError("INVALID_GUARD_SNAPSHOT", "報工預覽資料無效，請重新預覽。");
    }
    return { goodQty: good, failQty: fail, failReasonCode: fail > 0 ? x.failReasonCode : null, reportNote: note || null, acks, clientGuardSnapshot: snapshot };
  }

  function buildSubmitArgs(input, commandUuid, preview = false, failReasonCodes = FAIL_REASON_DEFAULTS) {
    const x = input || {};
    if (!UUID_RE.test(String(commandUuid || ""))) throw new ContractError("COMMAND_UUID_REQUIRED", "報工識別碼無效，請重新操作。");
    const machine = String(x.machineCode || "").trim().toUpperCase();
    const order = String(x.expectedOrderNo || "").trim();
    const part = x.expectedPartNo == null ? null : String(x.expectedPartNo).trim() || null;
    const mii = x.manufactureIiId == null ? null : String(x.manufactureIiId).trim() || null;
    const simulation = x.expectedSimulationId == null ? null : String(x.expectedSimulationId).trim() || null;
    const index = Number(x.expectedIndexSn);
    if (!machine || machine.length > 30 || !order || order.length > 100 || !Number.isInteger(index) || index < 1 ||
        (mii && mii.length > 100) || !simulation || simulation.length > 20 ||
        !part || part.length > 200) {
      throw new ContractError("REPORT_CONTEXT_REQUIRED", "工單、工序或機台資料不完整，無法送出智慧報工。");
    }
    const form = validateReportInput(x, failReasonCodes);
    const args = {
      p_command_uuid: commandUuid,
      p_preview: preview === true,
      p_machine_code: machine,
      p_expected_order_no: order,
      p_expected_index_sn: index,
      p_expected_part_no: part,
      p_manufacture_ii_id: mii,
      p_expected_simulation_id: simulation,
      p_good_qty: form.goodQty,
      p_fail_qty: form.failQty,
      p_fail_reason_code: form.failReasonCode,
      p_report_note: form.reportNote,
      p_acks: form.acks.length ? form.acks : null,
      p_client_guard_snapshot: form.clientGuardSnapshot,
    };
    // L-194：不良分兩種。p_fail_qty 仍是合計；只有「有不良」才多帶這兩個參數（沒不良時跟以前一模一樣）。
    if (x.defectKinds === true && form.failQty > 0) {
      const unprocessed = Number(x.failUnprocessedQty ?? 0);
      const reason = String(x.failUnprocessedReasonCode || "").trim();
      const known = Array.isArray(failReasonCodes) && failReasonCodes.includes(reason);
      if (!Number.isInteger(unprocessed) || unprocessed < 0 || unprocessed > form.failQty) throw new ContractError("INVALID_REPORT_QTY", "未加工不良件數不正確，請重新填寫。");
      if (unprocessed > 0 && !known) throw new ContractError(reason ? "INVALID_FAIL_REASON" : "FAIL_REASON_REQUIRED", "請選擇有效的不良原因。");
      if (unprocessed > 0) Object.assign(args, { p_fail_unprocessed_qty: unprocessed, p_fail_unprocessed_reason_code: reason });   // 0 件不帶：雲端舊版不認得這兩個參數
    }
    // The rollout flag deliberately owns the RPC shape. With the flag off these
    // keys do not exist, preserving the old request byte-for-byte.
    if (x.outsourceReceiptDialogEnabled === true) {
      const qty = x.previousOutsourceReceiptQty ?? null;
      const fingerprint = x.expectedDoc4Fingerprint ?? null;
      const paired = (qty === null) === (fingerprint === null);
      if (!paired || (qty !== null && (!Number.isInteger(qty) || qty < 1 || qty > 100000 ||
          typeof fingerprint !== "string" || !DOC4_FINGERPRINT_RE.test(fingerprint)))) {
        throw new ContractError("INVALID_OUTSOURCE_RECEIPT", "委外收貨數量或識別資料無效，請重新預覽。");
      }
      args.p_previous_outsource_receipt_qty = qty;
      args.p_expected_doc4_fingerprint = fingerprint === null ? null : fingerprint.toLowerCase();
    }
    // No metadata (total semantics off, batch path, invalid counter) = send nothing, same as flag off.
    // reported_before = machine-counter baseline (reported good + reported defect, owner 2026-10-31: the counter
    // includes defects), i.e. the value backfill_qty was measured from; equals reported good when no defects.
    // Consumers: only this RPC (gated by reportCounterMetaRpcEnabled, false in production today) and report_payload.
    if (x.reportCounterMetaRpcEnabled === true && x.reportCounterMeta) {
      const meta = x.reportCounterMeta;
      const fields = ["backfill_qty", "counter_today_qty", "start_counter", "reported_before"];
      for (const field of fields) {
        const value = meta[field] ?? null;
        if (value !== null && (!Number.isInteger(value) || value < 0)) {
          throw new ContractError("INVALID_REPORT_COUNTER_META", "報工計數器資料不完整。");
        }
        args[`p_${field}`] = value;
      }
      if (args.p_backfill_qty !== null && args.p_backfill_qty > form.goodQty) {
        throw new ContractError("INVALID_REPORT_COUNTER_META", "報工計數器資料不完整。");
      }
    }
    // The cloud RPC migration is deployed separately. Keep preview and flag-off payloads
    // byte-for-byte compatible; a final request gets the pair only when both displayed
    // reported totals are known non-negative integers.
    return preview === true ? args : withReportedBaseline(args, x);
  }

  function withReportedBaseline(args, baseline) {
    const good = baseline?.expectedReportedGood;
    const fail = baseline?.expectedReportedFail;
    if (baseline?.sendReportedBaseline !== true || !Number.isInteger(good) || good < 0 || !Number.isInteger(fail) || fail < 0) return args;
    return { ...args, p_expected_reported_good: good, p_expected_reported_fail: fail };
  }

  function findOutsourceReceiptSnapshot(value, depth = 0) {
    if (!isPlainObject(value) || depth > 6) return null;
    const hasNewContract = value.receipt_mode === "material_confirm" || value.receipt_mode === "count";
    // Two Factory shapes carry the same receipt facts (worktree wt-deploy40, SoftNet/SoftNetWebII/Services/StationCommands):
    // - preview_result, StationReportPreview.cs SerializePreviewResult :158-174
    //   previous_outsource_step_name / previous_outsource_doc4_numbers / outsource_unconfirmed_qty
    // - final reject legacy_snapshot.report.failure_detail, StationReportOutsourceReceipt.cs Validate :56-67
    //   merged by StationReportApplier.cs WithSnapshot :284-292: previous_step_name / doc4_numbers / unconfirmed_qty
    const qty = Number(hasNewContract ? value.receipt_required_qty : (value.unconfirmed_qty ?? value.outsource_unconfirmed_qty));
    const fingerprint = value.expected_doc4_fingerprint;
    if (Number.isInteger(qty) && qty > 0 && typeof fingerprint === "string" && DOC4_FINGERPRINT_RE.test(fingerprint)) {
      const numbers = value.doc4_numbers ?? value.previous_outsource_doc4_numbers ?? value.doc4_nos ?? value.doc4_ids ?? [];
      const steps = Array.isArray(value.receipt_steps) ? value.receipt_steps.filter(isPlainObject).map((step) => ({
        indexSn: Number(step.index_sn),
        processName: String(step.process_name || "").trim(),
        vendorName: String(step.vendor_name || "").trim(),
        unconfirmedQty: Number(step.unconfirmed_qty),
      })) : [];
      return {
        previousStepName: String(value.previous_step_name ?? value.previous_outsource_step_name ?? value.previous_process_name ?? value.step_name ?? "").trim(),
        doc4Numbers: Array.isArray(numbers) ? numbers.map(String) : (numbers == null ? [] : [String(numbers)]),
        unconfirmedQty: qty,
        receiptMode: hasNewContract ? value.receipt_mode : "legacy_count",
        receiptRequiredQty: qty,
        receiptSteps: steps,
        expectedDoc4Fingerprint: fingerprint.toLowerCase(),
      };
    }
    for (const child of Object.values(value)) {
      const found = findOutsourceReceiptSnapshot(child, depth + 1);
      if (found) return found;
    }
    return null;
  }

  // Factory never turns a PREVIEW receipt failure into a reject: StationReportPreview.Preview()
  // (StationReportPreview.cs :61-79) returns Status=previewed with preview_result.allowed=false,
  // hard=true, guard_code=<receipt code>; StationCommandSources.cs :155-176 writes that back with
  // p_reject_code=null and p_legacy_snapshot=null. Only the FINAL report (StationReportApplier.cs
  // :90-121, StationCommandModels.cs Reject :193) is status=rejected with reject_code=<receipt code>.
  function outsourceReceiptCode(command) {
    if (!isPlainObject(command)) return null;
    if (command.status === "previewed") {
      const result = command.preview_result;
      const code = isPlainObject(result) && result.allowed === false ? String(result.guard_code || "") : "";
      return OUTSOURCE_RECEIPT_CODES.includes(code)
        ? { code, message: typeof result.message === "string" ? result.message : "", source: "preview" } : null;
    }
    if (command.status === "rejected") {
      const code = String(command.reject_code || "");
      return OUTSOURCE_RECEIPT_CODES.includes(code)
        ? { code, message: typeof command.reject_message === "string" ? command.reject_message : "", source: "reject" } : null;
    }
    return null;
  }

  function outsourceReceiptAction(command, enabled) {
    if (enabled !== true) return { kind: "none" };
    const found = outsourceReceiptCode(command);
    if (!found) return { kind: "none" };
    const { code, source } = found;
    if (code === "PREV_OUTSOURCE_RECEIPT_NOT_EXPECTED") return { kind: "retry-without-receipt", code, source };
    // STALE needs no snapshot: a fresh preview re-reads the current facts. The final-side STALE thrown
    // inside the transaction (StationReportApplier.cs :119-121) carries no failure_detail at all.
    if (code === "PREV_OUTSOURCE_RECEIPT_STALE") return { kind: "refresh-preview", code, source };
    const snapshot = findOutsourceReceiptSnapshot(command);
    if (!snapshot) return { kind: "blocked", code, source, message: "委外收貨資料不完整，請重新預覽。" };
    return { kind: "ask", code, source, snapshot,
      message: code === "PREV_OUTSOURCE_RECEIPT_QTY_INVALID" ? guardMessage(code, found.message, "收貨數量無效，請重新輸入。") : "" };
  }

  function withOutsourceReceipt(previousArgs, quantity, fingerprint, nextCommandUuid) {
    if (!isPlainObject(previousArgs) || !("p_previous_outsource_receipt_qty" in previousArgs) ||
        !UUID_RE.test(String(nextCommandUuid || "")) || nextCommandUuid === previousArgs.p_command_uuid ||
        !Number.isInteger(quantity) || quantity < 1 || quantity > 100000 ||
        typeof fingerprint !== "string" || !DOC4_FINGERPRINT_RE.test(fingerprint)) {
      throw new ContractError("INVALID_OUTSOURCE_RECEIPT", "委外收貨數量或識別資料無效，請重新預覽。");
    }
    return { ...previousArgs, p_command_uuid: nextCommandUuid,
      p_previous_outsource_receipt_qty: quantity, p_expected_doc4_fingerprint: fingerprint.toLowerCase() };
  }

  function withoutOutsourceReceipt(previousArgs, nextCommandUuid) {
    if (!isPlainObject(previousArgs) || !("p_previous_outsource_receipt_qty" in previousArgs) ||
        !UUID_RE.test(String(nextCommandUuid || "")) || nextCommandUuid === previousArgs.p_command_uuid) {
      throw new ContractError("COMMAND_UUID_REQUIRED", "重新送出必須使用新的報工識別碼。");
    }
    return { ...previousArgs, p_command_uuid: nextCommandUuid,
      p_previous_outsource_receipt_qty: null, p_expected_doc4_fingerprint: null };
  }

  // A fresh read-only preview: no receipt, no client snapshot, no acks (same shape as buildSubmitArgs(..., true)).
  function refreshOutsourceReceiptPreview(previousArgs, nextCommandUuid) {
    return { ...withoutOutsourceReceipt(previousArgs, nextCommandUuid), p_preview: true, p_client_guard_snapshot: null, p_acks: null };
  }

  // The receipt the operator confirmed in the dialog for THIS allowed preview (args and command
  // must match), so the final report reuses it instead of asking a second time.
  function confirmedPreviewReceipt(previewArgs, previewCommand) {
    if (!isPlainObject(previewArgs) || previewArgs.p_preview !== true || !isPlainObject(previewCommand) ||
        previewCommand.command_type !== "report_preview" || previewCommand.status !== "previewed" ||
        previewCommand.command_uuid !== previewArgs.p_command_uuid ||
        previewCommand.preview_result?.allowed !== true) return null;
    const qty = previewArgs.p_previous_outsource_receipt_qty ?? null;
    const fingerprint = previewArgs.p_expected_doc4_fingerprint ?? null;
    if (qty === null && fingerprint === null) return null;
    if (!Number.isInteger(qty) || qty < 1 || qty > 100000 || typeof fingerprint !== "string" || !DOC4_FINGERPRINT_RE.test(fingerprint)) {
      throw new ContractError("INVALID_OUTSOURCE_RECEIPT", "委外收貨數量或識別資料無效，請重新預覽。");
    }
    return { previousOutsourceReceiptQty: qty, expectedDoc4Fingerprint: fingerprint };
  }

  // After a FINAL was rejected STALE: re-send the operator's original final with a new uuid, the
  // fresh preview's guard snapshot and the receipt confirmed against that fresh preview (or none).
  function finalAfterFreshPreview(finalArgs, previewArgs, previewCommand, nextCommandUuid) {
    if (!isPlainObject(finalArgs) || finalArgs.p_preview !== false || !("p_previous_outsource_receipt_qty" in finalArgs) ||
        !UUID_RE.test(String(nextCommandUuid || "")) || nextCommandUuid === finalArgs.p_command_uuid ||
        nextCommandUuid === previewArgs?.p_command_uuid) {
      throw new ContractError("COMMAND_UUID_REQUIRED", "重新送出必須使用新的報工識別碼。");
    }
    if (previewCommand?.preview_result?.allowed !== true) {
      throw new ContractError("PREVIEW_NOT_ALLOWED", "重新預覽未允許報工；請重新開啟報工確認。");
    }
    const snapshot = buildClientGuardSnapshot(previewCommand);
    const receipt = confirmedPreviewReceipt(previewArgs, previewCommand);
    return { ...finalArgs, p_command_uuid: nextCommandUuid, p_preview: false, p_acks: null, p_client_guard_snapshot: snapshot,
      p_previous_outsource_receipt_qty: receipt?.previousOutsourceReceiptQty ?? null,
      p_expected_doc4_fingerprint: receipt?.expectedDoc4Fingerprint ?? null };
  }

  function commandReadPath(commandUuid) {
    if (!UUID_RE.test(String(commandUuid || ""))) throw new ContractError("COMMAND_UUID_REQUIRED", "報工識別碼無效。");
    return `station_commands?select=${REPORT_SELECT}&command_uuid=eq.${encodeURIComponent(commandUuid)}&limit=1`;
  }

  function buildClientGuardSnapshot(previewCommand, options = {}) {
    const id = previewCommand?.command_uuid;
    const result = previewCommand?.preview_result;
    const legacy = result?.legacy_snapshot;
    const report = legacy?.report;
    const guard = report?.guard;
    const details = guard?.Details;
    const valueFields = ["available", "supply", "done_c", "prev_index_sn", "prev_kind", "predicted_ac03_qty", "order_qty", "order_start", "shown_at"];
    if (previewCommand?.command_type !== "report_preview" || previewCommand?.status !== "previewed" ||
        !UUID_RE.test(String(id || "")) || !isPlainObject(result) || result.status !== "previewed" ||
        typeof result.allowed !== "boolean" || typeof result.hard !== "boolean" || !isPlainObject(legacy) || !isPlainObject(report) ||
        !isPlainObject(guard) || !isPlainObject(details) || !Number.isInteger(result.available)) {
      throw new ContractError("PREVIEW_RESULT_INCOMPLETE", "預覽資料不完整；已擋下，沒有送出，請重新預覽。");
    }
    if (result.allowed !== (guard.code === "" || guard.code == null) ||
        (typeof guard.hard === "boolean" && guard.hard !== result.hard)) {
      throw new ContractError("PREVIEW_RESULT_INCOMPLETE", "預覽資料前後不一致；已擋下，沒有送出，請重新預覽。");
    }
    const guardCode = result.guard_code || guard.code || "";
    if (!result.allowed && (result.hard || !softRejectEnabled(guardCode, options))) {
      throw new ContractError(result.guard_code || guard.code || "PREVIEW_NOT_ALLOWED",
        result.message || guard.message || "這筆報工目前不能送出；已擋下，沒有送出。");
    }
    for (const key of valueFields) {
      const value = result[key];
      if (key === "available" && !Number.isInteger(value)) throw new ContractError("PREVIEW_RESULT_INCOMPLETE", "預覽缺少可報數量；已阻擋確認送出。");
      if (value != null && (key === "prev_kind" || key === "order_start" || key === "shown_at") && typeof value !== "string") {
        throw new ContractError("PREVIEW_RESULT_INCOMPLETE", `預覽 ${key} 格式不正確；已阻擋確認送出。`);
      }
      if (value != null && !["prev_kind", "order_start", "shown_at"].includes(key) && !Number.isInteger(value)) {
        throw new ContractError("PREVIEW_RESULT_INCOMPLETE", `預覽 ${key} 格式不正確；已阻擋確認送出。`);
      }
      if (Object.prototype.hasOwnProperty.call(details, key) && details[key] !== value) {
        throw new ContractError("PREVIEW_RESULT_MISMATCH", `預覽 ${key} 與明細不一致；已擋下，沒有送出，請重新預覽。`);
      }
    }
    if (!result.allowed && guardCode !== (guard.code || "")) throw new ContractError("PREVIEW_RESULT_MISMATCH", "預覽資料前後不一致；已擋下，沒有送出，請重新預覽。");
    return {
      source: "preview",
      preview_command_uuid: id,
      ...Object.fromEntries(valueFields.filter((key) => result[key] != null).map((key) => [key, result[key]])),
      shown_at: result.shown_at || new Date().toISOString(),
    };
  }

  function isTerminal(row) {
    if (!row || row.command_type === "report_preview") return row?.status === "previewed" || row?.status === "rejected" || row?.status === "expired";
    return row.status === "applied" || row.status === "rejected" || row.status === "expired";
  }

  // L-110: show only quantities returned by Factory. Missing fields stay hidden;
  // never reconstruct an overrun from local work-order or counter state.
  function orderQtyAckPrompt(value) {
    if (!isPlainObject(value)) return null;
    const source = isPlainObject(value.preview_result) ? value.preview_result : value;
    const code = source.guard_code || value.reject_code || source.code || source.legacy_snapshot?.report?.guard?.code || "";
    if (code !== "EXCEEDS_ORDER_QTY") return null;
    const details = source.legacy_snapshot?.report?.guard?.Details || source.legacy_snapshot?.report?.guard?.details || {};
    const pick = (...keys) => keys.map((key) => source[key] ?? details[key]).find(Number.isInteger);
    const prompt = {
      order: pick("order_qty", "effective_need", "last_step_baseline_qty"),
      reported: pick("already_reported", "done_c", "already_reported_good"),
      requested: pick("requested", "good_qty"),
      over: pick("over_order_qty", "last_step_over_qty"),
    };
    if (!Object.values(prompt).every((item) => Number.isInteger(item) && item >= 0)) return null;
    const previous = pick("last_step_baseline_qty");
    const after = prompt.reported + prompt.requested;
    if (Number.isInteger(previous) && previous >= 0 && after > previous && after <= prompt.order) prompt.previousOver = after - previous;
    return prompt;
  }

  // L-158: Factory is the only source of truth for this-machine limits. Newer
  // preview rows expose exceeds_order_qty directly; final rejects put it in the
  // legacy guard Details object. An incomplete/old payload deliberately stays
  // on the pre-L-158 rendering path.
  function exceedsOrderQtyDetails(value) {
    if (!isPlainObject(value)) return null;
    const source = isPlainObject(value.preview_result) ? value.preview_result : value;
    const guard = source.legacy_snapshot?.report?.guard || value.legacy_snapshot?.report?.guard;
    const code = source.guard_code || value.reject_code || source.code || guard?.code || "";
    if (code !== "EXCEEDS_ORDER_QTY") return null;
    const details = isPlainObject(guard?.Details) ? guard.Details : (isPlainObject(guard?.details) ? guard.details : {});
    const exceeds = isPlainObject(source.exceeds_order_qty) ? source.exceeds_order_qty
      : (isPlainObject(details.exceeds_order_qty) ? details.exceeds_order_qty : {});
    const keys = ["order_qty", "other_machines_reported", "this_machine_reported", "this_machine_entered", "this_report_increment", "this_machine_max_total"];
    const result = Object.fromEntries(keys.map((key) => [key, exceeds[key]]));
    return keys.every((key) => Number.isInteger(result[key]) && result[key] >= 0) ? result : null;
  }

  function resultCard(row, options = {}) {
    if (!row || typeof row !== "object") return { kind: "blocked", title: "讀取報工結果失敗", message: "請重新整理確認狀態；先不要重送。" };
    if (row.command_type === "report_preview") {
      if (row.status === "previewed") {
        const result = row.preview_result;
        const guard = result?.legacy_snapshot?.report?.guard;
        if (!isPlainObject(result) || typeof result.allowed !== "boolean") {
          return { kind: "preview-invalid", title: "預覽資料不完整", message: "預覽資料不完整，無法確認數量能不能送；已擋下，沒有送出，請重新預覽。" };
        }
        const code = result.guard_code || guard?.code || "";
        const isPreviewSoft = result.allowed === false && result.hard === false && softRejectEnabled(code, options);
        const verdict = result.allowed ? "數量可以送出，按送出才會記錄。" : "這個數量目前不能送出；尚未記錄。";
        return {
          kind: result.allowed ? "previewed" : isPreviewSoft ? "preview-soft" : "preview-blocked",
          title: result.allowed ? "預覽完成・尚未報工" : isPreviewSoft ? "預覽需要明確確認" : "預覽被擋下",
          message: [guardMessage(code, result.message || guard?.message, "報工條件需確認"), verdict].filter(Boolean).join(" "),
          messageParts: [guardMessage(code, result.message || guard?.message, "報工條件需確認"), verdict].filter(Boolean),
          guardCode: code,
          guardLabel: GUARD_LABELS[code] || "報工條件需確認",
          previousIndex: Number(guard?.prev_index_sn) || null,
          allowed: result.allowed,
          values: result,
          preview: result,
          reportLimitHint: reportLimitHint(result),
          missingDoc4Defer: code === MISSING_DOC4_DEFER_ACK,
          overrunNotice: firstStepOverrunNotice(result),
          exceedsOrderQty: exceedsOrderQtyDetails(result),
        };
      }
      if (row.status === "rejected") return { kind: "hard", title: "預覽未通過", message: guardMessage(row.reject_code, row.reject_message, "預覽遭拒。"), code: row.reject_code || "" };
      if (row.status === "expired") return { kind: "hard", title: "預覽已過期", message: "請重新預覽後再送。", code: "EXPIRED" };
      return { kind: "pending", title: "正在預覽", message: "等待套用端計算；舊 MES 尚未寫入。" };
    }
    if (row.status === "applied") return { kind: "applied", title: "報工完成", message: `已報工 ${Number(row.good_qty || 0)} 件（舊 MES 已更新）`, snapshot: row.legacy_snapshot || null };
    if (row.status === "rejected" && softRejectEnabled(row.reject_code, options)) return { kind: "soft", title: "需要再次確認", message: guardMessage(row.reject_code, row.reject_message, "此筆報工遇到軟性提醒。"), code: row.reject_code, guardLabel: GUARD_LABELS[row.reject_code] || "報工條件需確認", snapshot: row.legacy_snapshot || null, exceedsOrderQty: exceedsOrderQtyDetails(row) };
    if (row.status === "rejected" && row.reject_code === "LEGACY_APPLIED_LATE") return { kind: "applied-late", title: "舊 MES 已記錄，請勿重送", message: "舊 MES 已記這筆報工（回報太晚），不要再按；請到電子紙或 Factory 確認。", snapshot: row.legacy_snapshot || null };
    if (row.status === "rejected" && row.reject_code === "REPORTED_BASELINE_CHANGED") return { kind: "baseline-changed", title: "已報數量已變更", message: "已報數量已變更，請重新整理後再報工", code: row.reject_code };
    if (row.status === "rejected") return { kind: HARD_REJECTS.includes(row.reject_code) ? "hard" : "rejected", title: "報工未送入舊 MES", message: guardMessage(row.reject_code, row.reject_message), code: row.reject_code || "", previousIndex: Number(row.legacy_snapshot?.report?.guard?.prev_index_sn) || null };
    if (row.status === "expired") return { kind: "hard", title: "報工已過期，未套用", message: "這筆未寫入舊 MES。請重新確認現況後再送。", code: "EXPIRED" };
    return { kind: "pending", title: "等待套用端處理", message: "結果尚未確認；請勿重複建立報工。" };
  }

  function reportedBaselineChanged(value) {
    const fields = [value?.reject_code, value?.code, value?.details, value?.hint];
    if (fields.some((field) => field === "REPORTED_BASELINE_CHANGED")) return true;
    return fields.concat(value).some((field) =>
      /(^|[^A-Z_])REPORTED_BASELINE_CHANGED([^A-Z_]|$)/.test(String(field ?? "")));
  }

  function reportLimitHint(result) {
    if (!isPlainObject(result)) return null;
    const required = ["available", "previous_station_code", "previous_step_name", "previous_reported_good"];
    if (!required.every((key) => Object.prototype.hasOwnProperty.call(result, key))) return null;
    if (!Number.isInteger(result.available) || result.available < 0 ||
        !Number.isInteger(result.previous_reported_good) || result.previous_reported_good < 0) return null;
    const station = String(result.previous_station_code || "").trim();
    const step = String(result.previous_step_name || "").trim();
    if (station) {
      return result.available === 0
        ? { key: "report_limit_wait_station", params: { station } }
        : { key: "report_limit_available_station", params: { available: result.available, station, reported: result.previous_reported_good } };
    }
    if (step) {
      return result.available === 0
        ? { key: "report_limit_wait_outsource", params: { step } }
        : { key: "report_limit_available_outsource", params: { available: result.available, step, reported: result.previous_reported_good } };
    }
    return null;
  }

  // Owner 2026-11-13: the first route step has no quantity ceiling. With Factory
  // StationCommands:ReportFirstStepOverrunAllowedEnabled on, an allowed preview carries
  // legacy_snapshot.report.guard.Details.first_step_overrun=true plus over_order_qty /
  // overrun_order_qty (StationReportGuard.cs). Display-only reminder: it never blocks,
  // never adds an ack and never changes what is sent. Absent keys (older Factory) → null.
  function firstStepOverrunNotice(result) {
    if (!isPlainObject(result) || result.allowed !== true) return null;
    const details = result.legacy_snapshot?.report?.guard?.Details;
    if (!isPlainObject(details) || details.first_step_overrun !== true) return null;
    const over = details.over_order_qty;
    const order = details.overrun_order_qty;
    if (!Number.isInteger(over) || over <= 0 || !Number.isInteger(order) || order < 0) return null;
    return { key: "report_first_step_overrun", params: { n: over, order } };
  }

  // Owner 2026-11-13 (A03 163 vs 161): a HARD quantity reject cannot be fixed by sending again;
  // the operator must change the number. QTY_FIX_CODES = hard rejects whose only fix is the
  // quantity field. For QTY_EXCEEDS_AVAILABLE the preview carries the remaining quantity
  // (preview_result.available, also legacy_snapshot.report.guard.Details.available/tol); the
  // field shows a machine total, so the largest value the field may hold is
  // entered - requested + (available + tol), with requested = good + fail derived from the same
  // field. Missing/odd numbers → max null (caller keeps today's sentence). Read-only.
  const QTY_FIX_CODES = Object.freeze(["QTY_EXCEEDS_AVAILABLE", "INVALID_REPORT_QTY"]);
  function wholeNumber(value) {
    if (typeof value === "number") return Number.isInteger(value) ? value : null;
    const text = typeof value === "string" ? value.trim() : "";
    return /^\d+$/.test(text) ? Number(text) : null;
  }
  function quantityLimitBlock(row, { enteredQty, requestedQty } = {}) {
    if (!row || typeof row !== "object") return null;
    const card = resultCard(row);
    const code = card.guardCode || card.code || "";
    if (!["preview-blocked", "hard"].includes(card.kind) || !QTY_FIX_CODES.includes(code)) return null;
    const out = { code, max: null, entered: null };
    if (code !== "QTY_EXCEEDS_AVAILABLE") return out;
    const result = isPlainObject(row.preview_result) ? row.preview_result : null;
    const report = (result?.legacy_snapshot || row.legacy_snapshot)?.report;
    const details = report?.guard?.Details || report?.guard?.details;
    const available = [result?.available, details?.available, report?.available].find((value) => Number.isInteger(value));
    if (available === undefined) return out;
    const tol = Number.isInteger(details?.tol) && details.tol > 0 ? details.tol : 0;
    // Nothing left to report (previous step not reported yet, or already over): a smaller number cannot
    // fix it, so keep today's sentence and hint instead of suggesting a number.
    if (available + tol <= 0) return out;
    const entered = wholeNumber(enteredQty);
    const requested = wholeNumber(requestedQty);
    if (entered === null || requested === null || requested <= 0) return out;
    const max = entered - requested + available + tol;
    if (max < 0) return out;
    return { code, max, entered };
  }

  function retryWithAck(previousArgs, ack, nextCommandUuid, reportNote = previousArgs?.p_report_note, options = {}) {
    if (!UUID_RE.test(String(nextCommandUuid || "")) || nextCommandUuid === previousArgs?.p_command_uuid) {
      throw new ContractError("COMMAND_UUID_REQUIRED", "再次確認必須使用新的報工識別碼。");
    }
    if (!softRejectEnabled(ack, options)) throw new ContractError("INVALID_ACK", "此項目不能以再次確認略過。");
    if (ack === OVER_PREVIOUS_ACK) reportNote = overPreviousReportNote(reportNote);
    if (ack === "OLD_ORDER_NEWER_OPEN" && !String(reportNote || "").trim()) throw new ContractError("REPORT_NOTE_REQUIRED", "報在舊工單須填原因。");
    if (String(reportNote || "").length > 500) throw new ContractError("INVALID_REPORT_NOTE", "備註不可超過 500 字。");
    const acks = [...new Set([...(previousArgs.p_acks || []), ack])];
    return { ...previousArgs, p_command_uuid: nextCommandUuid, p_preview: false, p_report_note: reportNote || null, p_acks: acks };
  }

  function retryPreviewWithAck(previousArgs, previewCommand, ack, nextCommandUuid, reportNote = previousArgs?.p_report_note, options = {}) {
    const result = previewCommand?.preview_result;
    if (!isPlainObject(result) || result.allowed !== false || result.hard !== false ||
        (result.guard_code || result.legacy_snapshot?.report?.guard?.code) !== ack || !softRejectEnabled(ack, options)) {
      throw new ContractError("INVALID_ACK", "只有預覽明確標示可以確認的提醒，才能由使用者確認略過。");
    }
    const snapshot = buildClientGuardSnapshot(previewCommand, options);
    const retry = retryWithAck({ ...previousArgs, p_report_note: reportNote || null, p_client_guard_snapshot: snapshot }, ack, nextCommandUuid, reportNote, options);
    // The preview args never carry the pair. Without it the factory skips its "reported total changed" block (L-195 S2).
    return withReportedBaseline(retry, options.reportedBaseline);
  }

  // Operator view (owner 2026-10-31 單台報工簡化): one plain-language sentence per guard/reject
  // code. Returns an i18n key only; technical numbers stay in the admin 技術細節 view.
  const OPERATOR_MESSAGE_KEYS = Object.freeze({
    QTY_EXCEEDS_AVAILABLE: "simple_block_qty_exceeds",
    AUTO_PULL_WOULD_GO_NEGATIVE: "simple_block_stock_short",
    STATION_NOT_STARTED: "simple_block_not_started",
    ITEM_CLOSED: "simple_block_closed",
    INVALID_FINISH_STATUS: "simple_block_closed",
    ORDER_MISMATCH: "simple_block_changed",
    PART_NO_MISMATCH: "simple_block_changed",
    STALE_COMMAND: "simple_block_changed",
    LEGACY_STATE_INCONSISTENT: "simple_block_data",
    GUARD_STATE_CHANGED: "simple_block_changed",
    EXPIRED: "simple_block_changed",
    PREV_OUTSOURCE_RECEIPT_STALE: "simple_block_changed",
    FAIL_REASON_REQUIRED: "simple_block_reason_required",
    INVALID_FAIL_REASON: "simple_block_reason_required",
    REPORT_NOTE_REQUIRED: "simple_block_note_required",
    INVALID_REPORT_QTY: "simple_block_qty_invalid",
    REPORT_DISABLED: "simple_block_disabled",
    PREV_OUTSOURCE_NOT_RECEIVED: "simple_block_receipt",
    PREV_OUTSOURCE_RECEIPT_REQUIRED: "simple_block_receipt",
    PREV_OUTSOURCE_RECEIPT_QTY_INVALID: "simple_block_receipt",
    PREV_OUTSOURCE_UNCONFIRMED: "simple_block_receipt",
  });
  const OPERATOR_SOFT_KEYS = Object.freeze({
    OLD_ORDER_NEWER_OPEN: "simple_soft_old_order",
    HIGH_FAIL_RATIO: "simple_soft_high_fail",
    FAIL_ONLY: "simple_soft_high_fail",
    EXCEEDS_ORDER_QTY: "simple_soft_exceeds_order",
    DUPLICATE_SUSPECTED: "simple_soft_duplicate",
    AUTO_PULL_ACK: "simple_soft_auto_pull",
    PREV_OUTSOURCE_UNCONFIRMED: "simple_soft_receipt",
  });
  function operatorMessageKey(code, soft = false) {
    const key = String(code || "").trim();
    if (soft) return OPERATOR_SOFT_KEYS[key] || "simple_soft_generic";
    return OPERATOR_MESSAGE_KEYS[key] || "simple_block_generic";
  }

  function createClient({ request, delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms)) } = {}) {
    if (typeof request !== "function") throw new TypeError("request callback required");
    return {
      async submit(args) {
        try {
          return await request("rpc/machtile_submit_station_report", { method: "POST", body: JSON.stringify(args) });
        } catch (error) {
          const message = String(error?.message || error);
          if (/404|PGRST202|function .* not found|schema cache/i.test(message)) {
            throw new ContractError("STATION_REPORT_BACKEND_UNAVAILABLE", "智慧報工後端尚未同步；未建立報工，請稍後再試。 ");
          }
          throw error;
        }
      },
      async getGuardConfig(machineCode) {
        const code = String(machineCode || "").trim().toUpperCase();
        if (!code || code.length > 30) throw new ContractError("INVALID_MACHINE_CODE", "機台代碼無效。");
        return request("rpc/machtile_get_station_report_guard_config", {
          method: "POST",
          body: JSON.stringify({ p_machine_code: code }),
        });
      },
      async read(commandUuid) {
        const rows = await request(commandReadPath(commandUuid), { method: "GET" });
        if (!Array.isArray(rows) || rows.length !== 1) throw new ContractError("COMMAND_STATUS_UNAVAILABLE", "找不到唯一的報工狀態；請勿重送，先確認網路或聯絡管理員。");
        return rows[0];
      },
      async waitForTerminal(commandUuid, { signal, intervalMs = 2000, maxAttempts = Infinity } = {}) {
        for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
          if (signal?.aborted) throw new ContractError("POLL_CANCELLED", "已停止查詢；原報工狀態仍待確認，請勿重送。");
          const row = await this.read(commandUuid);
          if (isTerminal(row)) return row;
          await delay(intervalMs);
        }
        return this.read(commandUuid);
      },
    };
  }

  return Object.freeze({
    FAIL_REASON_DEFAULTS, ALLOWED_ACKS, HARD_REJECTS, SOFT_REJECTS, MISSING_DOC4_DEFER_ACK, REPORT_SELECT, OUTSOURCE_RECEIPT_CODES,
    OVER_PREVIOUS_ACK, OVER_PREVIOUS_FIXED_REASONS, softRejectEnabled, overPreviousReportNote,
    TERMINAL_POLL_DEFAULT_MS, TERMINAL_POLL_MIN_MS, TERMINAL_POLL_MAX_MS, terminalPollMs, terminalPollPlan,
    ContractError, isPlainObject, reportMachineEnabled, isGuardConfig, guardConfigReportEnabled, legacyIdentityFromProjection, previewCycleTime, rateReasonableness, validateReportInput, buildSubmitArgs,
    commandReadPath, buildClientGuardSnapshot, isTerminal, resultCard, reportedBaselineChanged, reportLimitHint, firstStepOverrunNotice, exceedsOrderQtyDetails, retryWithAck, retryPreviewWithAck,
    QTY_FIX_CODES, quantityLimitBlock, orderQtyAckPrompt,
    findOutsourceReceiptSnapshot, outsourceReceiptCode, outsourceReceiptAction, withOutsourceReceipt, withoutOutsourceReceipt,
    refreshOutsourceReceiptPreview, confirmedPreviewReceipt, finalAfterFreshPreview, createClient, operatorMessageKey,
  });
});
