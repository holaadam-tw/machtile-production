// historyFilterCore.js — 「紀錄查詢」篩選（工單、機台、日期）的純邏輯，只讀。
//
// 篩選一律交給伺服器現有的唯讀 RPC unified_event_list（from／to／machine_id／work_order_id），
// 權限（公司、課別、系統操作只給主管）全由伺服器決定，這裡不放寬也不補資料。
// 該 RPC 只收單一工單 UUID，所以「部分工單號」先用 work_orders（RLS）查出工單，再決定查法，見 planWorkOrders。
(function attachMachTileHistoryFilterCore(root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MachTileHistoryFilterCore = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function createMachTileHistoryFilterCore() {
  "use strict";

  const DISPLAY_LIMIT = 300;       // 畫面最多顯示幾筆；向伺服器多要 1 筆，才分得出「剛好 300」和「超過 300」
  const SERVER_MAX = 500;          // unified_event_list 單次上限
  const MAX_DIRECT_ORDERS = 10;    // 符合的工單不超過這個數＝逐張查；超過＝查一次最新紀錄再比對工單號
  const MAX_QUERY_LENGTH = 40;
  const PRESETS = Object.freeze(["today", "yesterday", "last7"]);
  const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
  const DATE = /^(2\d{3})-(\d{2})-(\d{2})$/;   // 年份要 2000 以後：桌機逐字打年份時會先出現 0002 年

  const isUuid = (value) => UUID.test(String(value ?? ""));

  // 全形轉半形、去空白、轉大寫、限長
  function normalizeOrderQuery(value) {
    return String(value ?? "").normalize("NFKC").replace(/\s+/g, "").toUpperCase().slice(0, MAX_QUERY_LENGTH);
  }

  function matchesOrder(orderNo, query) {
    const needle = normalizeOrderQuery(query);
    return !needle || normalizeOrderQuery(orderNo).includes(needle);
  }

  // PostgREST ilike：\ % _ 用反斜線跳脫；* 在 PostgREST 一律等於 %、無法跳脫，改成 _（任一字），
  // 查回來再用 matchesOrder 逐字比對。整段最後 encodeURIComponent，& = # 等不會變成新的查詢參數。
  function orderSearchPath(query, limit = MAX_DIRECT_ORDERS + 1) {
    const pattern = normalizeOrderQuery(query).replace(/[\\%_]/g, "\\$&").replace(/\*/g, "_");
    return `work_orders?select=id,work_order_no,part_name&work_order_no=ilike.${encodeURIComponent(`%${pattern}%`)}&order=created_at.desc&limit=${limit}`;
  }

  function orderLookupPaths(ids, size = 100) {
    const unique = [...new Set(ids.filter(isUuid).map(String))];
    const paths = [];
    for (let at = 0; at < unique.length; at += size) {
      paths.push(`work_orders?select=id,work_order_no,part_name&id=in.(${unique.slice(at, at + size).join(",")})`);
    }
    return paths;
  }

  function isDate(value) {
    const match = DATE.exec(String(value ?? ""));
    if (!match) return false;
    const date = new Date(Date.UTC(+match[1], +match[2] - 1, +match[3]));
    return date.getUTCMonth() === +match[2] - 1 && date.getUTCDate() === +match[3];
  }

  function addDays(day, count) {
    const [year, month, date] = day.split("-").map(Number);
    return new Date(Date.UTC(year, month - 1, date + count)).toISOString().slice(0, 10);
  }

  function presetRange(preset, today) {
    if (preset === "today") return { from: today, to: today };
    if (preset === "yesterday") return { from: addDays(today, -1), to: addDays(today, -1) };
    if (preset === "last7") return { from: addDays(today, -6), to: today };
    return { from: "", to: "" };
  }

  function presetOf(from, to, today) {
    return PRESETS.find((preset) => {
      const range = presetRange(preset, today);
      return range.from === from && range.to === to;
    }) || "";
  }

  // 台灣時間切日（固定 +08:00）。伺服器是 event_at >= from 且 < to，所以迄日送隔天 00:00。
  function dateBounds(from, to) {
    const bounds = {};
    if (isDate(from)) bounds.from = `${from}T00:00:00+08:00`;
    if (isDate(to)) bounds.to = `${addDays(to, 1)}T00:00:00+08:00`;
    return bounds;
  }

  const isRangeInvalid = (from, to) => isDate(from) && isDate(to) && from > to;

  function basePayload(filters) {
    const payload = dateBounds(filters.from, filters.to);
    if (filters.eventKind) payload.event_kind = filters.eventKind;
    if (isUuid(filters.machineId)) payload.machine_id = filters.machineId;
    return payload;
  }

  // 良品／不良件數，只認伺服器給的值：null＝這種紀錄沒有件數（例如開工），欄位是 null＝該有但沒給，畫面寫「未提供」。
  const REPORT_TYPES = new Set(["noon", "finish", "production_report"]);
  function quantityOf(value) {
    if (typeof value !== "number" && (typeof value !== "string" || !value.trim())) return null;
    const number = Number(value);
    return Number.isFinite(number) ? number : null;
  }
  function eventQuantities(item) {
    if (item?.event_kind === "system_audit") return null;
    const good = quantityOf(item?.after_data?.completed_qty);
    const bad = quantityOf(item?.after_data?.defect_qty);
    // 開工、異常等紀錄的件數欄是資料庫預設的 0，不是報了 0 件；真的有件數才顯示
    return REPORT_TYPES.has(item?.event_type) || good || bad ? { good, bad } : null;
  }

  // 多次查詢合併：去重、依伺服器同樣的順序（事件時間、寫入時間新到舊）
  function mergeItems(lists) {
    const seen = new Set();
    const time = (value) => Date.parse(value) || 0;
    return lists.flat().filter((item) => {
      const key = `${item.event_kind}|${item.event_type}|${item.id}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    }).sort((a, b) => time(b.event_at) - time(a.event_at) || time(b.written_at) - time(a.written_at));
  }

  // 依條件查紀錄。rest(path) 與 list(payload) 由 app.js 提供（都只讀）。
  // 兩種上限各自回報，可能同時成立：overLimit＝超過顯示上限；scanLimited＝符合的工單太多，只比對了最新 500 筆紀錄。
  async function fetchEvents(filters, { rest, list, knownOrderIds = new Set() }) {
    const base = basePayload(filters);
    const orderInfo = new Map();
    const remember = (rows) => (Array.isArray(rows) ? rows : []).forEach((row) => orderInfo.set(String(row.id), row));
    const lookup = async (ids) => (await Promise.all(orderLookupPaths(ids.filter((id) => id && !orderInfo.has(String(id)))).map((path) => rest(path)))).forEach(remember);
    const limit = DISPLAY_LIMIT + 1;
    let items;
    let overLimit = false;
    let scanLimited = false;

    if (filters.order) {
      const found = await rest(orderSearchPath(filters.order));
      const raw = Array.isArray(found) ? found : [];
      const orders = raw.filter((row) => matchesOrder(row.work_order_no, filters.order));
      remember(orders);
      // 用 raw 判斷滿額：逐字比對會刷掉萬用字元誤中的列，滿額時不能當成「只有這幾張」
      if (raw.length <= MAX_DIRECT_ORDERS) {
        if (!orders.length) return { items: [], orderInfo, overLimit, scanLimited, noOrder: true };
        items = mergeItems(await Promise.all(orders.map((order) => list({ ...base, work_order_id: order.id, limit }))));
      } else {
        const scanned = await list({ ...base, limit: SERVER_MAX });
        await lookup(scanned.map((item) => item.work_order_id));
        items = scanned.filter((item) => orderInfo.has(String(item.work_order_id))
          && matchesOrder(orderInfo.get(String(item.work_order_id)).work_order_no, filters.order));
        scanLimited = scanned.length >= SERVER_MAX;
      }
    } else {
      items = await list({ ...base, limit });
    }
    if (items.length > DISPLAY_LIMIT) {
      items = items.slice(0, DISPLAY_LIMIT);
      overLimit = true;
    }
    if (!filters.order) {
      // 已結案的單不在卡片清單裡，補查工單號；查不到只影響顯示（照舊顯示「-」），不算整頁失敗
      try { await lookup(items.map((item) => item.work_order_id).filter((id) => !knownOrderIds.has(String(id)))); } catch { /* 顯示「-」 */ }
    }
    return { items, orderInfo, overLimit, scanLimited, noOrder: false };
  }

  return {
    DISPLAY_LIMIT, SERVER_MAX, MAX_DIRECT_ORDERS, MAX_QUERY_LENGTH, PRESETS,
    isUuid, isDate, normalizeOrderQuery, matchesOrder, orderSearchPath, orderLookupPaths,
    addDays, presetRange, presetOf, dateBounds, isRangeInvalid, basePayload, eventQuantities, mergeItems, fetchEvents,
  };
});
