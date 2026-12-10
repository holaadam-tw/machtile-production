// 管理員「切換視角」（owner 2026-12-09）：只能看、不能送出。
//
// 必須是 index.html 第一支載入的外部 script：它包住 window.fetch／XMLHttpRequest／sendBeacon，
// 之後任何模組（supabase-js、HMC、outbox、Edge Function…）就算在載入時把 fetch 參照抓走，抓到的也是包過的。
// 沒在預覽時完全放行；預覽中 fail-closed：只准 GET／HEAD 與 READ_RPCS 這十支 POST 讀取 rpc，其餘一律不送出網路。
(function attachMachTileViewAs(root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root && root.document) root.MachTileViewAs = api.install(root);
})(typeof window !== "undefined" ? window : null, function createMachTileViewAs() {
  "use strict";

  const VIEWS = Object.freeze({
    planner: Object.freeze({ role: "planner", departments: Object.freeze(["LATHE", "MILL"]), machines: null, labelKey: "viewas_planner" }),
    lathe: Object.freeze({ role: "operator", departments: Object.freeze(["LATHE"]), machines: null, labelKey: "viewas_lathe" }),
    mill: Object.freeze({ role: "operator", departments: Object.freeze(["MILL"]), machines: null, labelKey: "viewas_mill" }),
    // 系統課別只有 LATHE／MILL，沒有組裝 → 用機台代號篩選
    assembly: Object.freeze({ role: "operator", departments: Object.freeze([]), machines: Object.freeze(["F01", "G01", "H01"]), labelKey: "viewas_assembly" }),
  });

  // 確定不改資料的 POST rpc。新增前要先看 SQL；不可改成黑名單。
  const READ_RPCS = new Set(["machine_department_context", "batch_report_progress", "attention_case_snapshot",
    "cnc_calibration_snapshot", "hmc_runtime_snapshot", "schedule_calendar_snapshot", "schedule_preview",
    "unified_event_list", "manufacturing_quote_tracking_snapshot", "machtile_held_pool_claims"]);
  // 畫面會自動呼叫、名字像讀取但還沒看過 SQL：照擋，只是不跳「不能送出」提示（不是使用者按的）。
  const SILENT_RPCS = new Set(["takeover_candidates", "hmc_pallet_doing_read", "hmc_pallet_card_read",
    "machtile_get_machine_capabilities", "machtile_get_station_report_guard_config", "machtile_prev_step_block_notices"]);
  // 預覽中只准寫登入狀態與語言；其餘（待送指令、開工佇列、草稿…）一律不動，離開預覽重新載入後原樣還在。
  const STORAGE_KEYS = new Set(["machtileAuthSession", "machtileRememberedAuthSession", "machtile.language", "machtile.app-update.reload.v1"]);

  class PreviewBlockedError extends Error {
    constructor(message) { super(message); this.name = "MachTilePreviewBlockedError"; this.code = "PREVIEW_READ_ONLY"; }
  }

  function canSwitch(role) { return String(role || "").toLowerCase() === "admin"; }

  function accessFor(key, real) {
    const view = VIEWS[key];
    return { tenant_id: real?.tenant_id || "", role: view.role, is_bridge: false,
      all_departments: view.role !== "operator", department_codes: [...view.departments] };
  }

  function requestOf(input, init) {
    const isRequest = Boolean(input && typeof input === "object" && typeof input.url === "string" && "method" in input);
    const method = init && init.method !== undefined ? init.method : isRequest ? input.method : "GET";
    return { method: String(method).toUpperCase(), url: isRequest ? input.url : String(input), body: init ? init.body : undefined };
  }

  // 回傳 { allow, write, silent }。write＝會改資料（或不確定），進預覽前要等它做完。
  function classify(request, { supabaseUrl = "", oauthTokenEndpoint = "", baseHref = "" } = {}) {
    const pass = { allow: true, write: false, silent: false };
    const deny = { allow: false, write: true, silent: false };
    if (request.method === "GET" || request.method === "HEAD") return pass;
    if (request.method !== "POST") return deny;
    let url, api;
    try { url = new URL(request.url, baseHref || undefined); api = new URL(supabaseUrl); } catch { return deny; }
    if (url.username || url.password) return deny;
    // 登入 token 更新要放行：一小時到期不更新就會被踢回登入頁，而且它不動任何業務資料。
    // 只認 refresh_token；密碼登入、換 code、登出等其他 auth 呼叫照擋。
    const refresh = (params) => params.getAll("grant_type").join() === "refresh_token";
    if (url.origin === api.origin && url.pathname === "/auth/v1/token" && refresh(url.searchParams)) return pass;
    if (oauthTokenEndpoint) {
      let token = null;
      try { token = new URL(oauthTokenEndpoint, baseHref || undefined); } catch { /* 設定錯＝不放行 */ }
      const body = typeof request.body === "string" || request.body instanceof URLSearchParams ? new URLSearchParams(request.body) : null;
      if (token && body && url.href === token.href && refresh(body)) return pass;
    }
    const prefix = "/rest/v1/rpc/";
    if (url.origin !== api.origin || !url.pathname.startsWith(prefix)) return deny;
    const name = url.pathname.slice(prefix.length);
    if (READ_RPCS.has(name)) return pass;
    return { ...deny, silent: SILENT_RPCS.has(name) };
  }

  function install(win) {
    let current = null;
    let onBlocked = null;
    let leaving = false;
    let writes = 0;
    let lastWriteAt = 0;
    const text = (key) => {
      const value = win.MachTileI18n?.t?.(key);
      return value && value !== key ? value : "預覽模式不能送出";
    };
    const options = () => ({ supabaseUrl: win.MACHTILE_CONFIG?.supabaseUrl, oauthTokenEndpoint: win.MACHTILE_CONFIG?.oauthTokenEndpoint,
      baseHref: win.document.baseURI || win.location.href });
    const notify = (key) => { try { onBlocked?.(text(key)); } catch { /* 提示失敗也不能放行 */ } };
    const blocked = (silent) => {
      if (!silent) notify("viewas_blocked");
      return new PreviewBlockedError(text("viewas_blocked"));
    };
    const judge = (request) => { try { return classify(request(), options()); } catch { return { allow: false, write: true, silent: false }; } };
    const trackWrite = () => {
      writes += 1;
      let done = false;
      return () => { if (done) return; done = true; writes -= 1; lastWriteAt = Date.now(); };
    };

    function wrapFetch(native) {
      const guarded = function fetch(input, init) {
        const verdict = judge(() => requestOf(input, init));
        if (current && !verdict.allow) return Promise.reject(blocked(verdict.silent));
        const pending = native.apply(win, arguments);
        if (verdict.write) { const done = trackWrite(); Promise.resolve(pending).then(done, done); }
        return pending;
      };
      guarded.__machtileViewAs = true;
      return guarded;
    }
    const ensureFetch = () => { if (typeof win.fetch === "function" && !win.fetch.__machtileViewAs) win.fetch = wrapFetch(win.fetch); };
    ensureFetch();

    const later = win.fetchLater;
    if (typeof later === "function") {
      win.fetchLater = function fetchLater(input, init) {
        if (current && !judge(() => requestOf(input, init)).allow) throw blocked(false);
        return later.apply(win, arguments);
      };
    }

    const xhr = win.XMLHttpRequest && win.XMLHttpRequest.prototype;
    if (xhr) {
      const requests = new WeakMap();
      const { open, send } = xhr;
      xhr.open = function (method, url) {
        requests.set(this, { method: String(method).toUpperCase(), url: String(url) });
        return open.apply(this, arguments);
      };
      xhr.send = function (body) {
        const verdict = judge(() => ({ ...(requests.get(this) || { method: "UNKNOWN", url: "" }), body }));
        if (current && !verdict.allow) throw blocked(verdict.silent);
        if (verdict.write) this.addEventListener("loadend", trackWrite(), { once: true });
        return send.apply(this, arguments);
      };
    }

    const nav = win.Navigator && win.Navigator.prototype;
    if (nav && typeof nav.sendBeacon === "function") {
      const beacon = nav.sendBeacon;
      nav.sendBeacon = function () {
        if (current) { blocked(false); return false; }
        return beacon.apply(this, arguments);
      };
    }

    // 原生表單 POST（不經 fetch）
    win.document.addEventListener("submit", (event) => {
      if (!current || event.defaultPrevented) return;
      if (String(event.submitter?.getAttribute?.("formmethod") || event.target?.getAttribute?.("method") || "get").toLowerCase() !== "post") return;
      event.preventDefault();
      blocked(false);
    });
    const form = win.HTMLFormElement && win.HTMLFormElement.prototype;
    if (form) {
      const { submit } = form;
      form.submit = function () {
        if (current && String(this.getAttribute("method") || "get").toLowerCase() === "post") { blocked(false); return undefined; }
        return submit.apply(this, arguments);
      };
    }

    const storage = win.Storage && win.Storage.prototype;
    if (storage) {
      const { setItem, removeItem, clear } = storage;
      storage.setItem = function (key) { return !current || STORAGE_KEYS.has(String(key)) ? setItem.apply(this, arguments) : undefined; };
      storage.removeItem = function (key) { return !current || STORAGE_KEYS.has(String(key)) ? removeItem.apply(this, arguments) : undefined; };
      storage.clear = function () { return current ? undefined : clear.apply(this, arguments); };
    }

    // 視角只在這一頁的記憶體：換頁／開新分頁會變回真的管理員、可以送出，畫面卻不會提醒，
    // 所以預覽中不准換頁（重新整理照准＝回到管理員）。
    const refuseLeave = (event) => { event.preventDefault(); notify("viewas_leave"); };
    if (win.navigation && typeof win.navigation.addEventListener === "function") {
      win.navigation.addEventListener("navigate", (event) => {
        if (!current || leaving || !event.cancelable || event.navigationType === "reload"
          || event.downloadRequest != null || event.destination?.sameDocument) return;
        refuseLeave(event);
      });
    }
    win.document.addEventListener("click", (event) => {
      const link = current && event.target?.closest?.("a[href]");
      if (!link || link.hasAttribute("download")) return;
      const target = String(link.target || "").toLowerCase();
      if (event.ctrlKey || event.metaKey || event.shiftKey || (target && target !== "_self")) { event.stopPropagation(); refuseLeave(event); }
    }, true);

    if (typeof win.open === "function") {
      const { open } = win;
      win.open = function () {
        if (current) { notify("viewas_leave"); return null; }
        return open.apply(win, arguments);
      };
    }

    return Object.freeze({
      VIEWS,
      canSwitch,
      accessFor,
      active: () => current !== null,
      view: () => (current ? VIEWS[current] : null),
      viewKey: () => current,
      // 寫入都做完、而且安靜 1.5 秒（多步驟寫入中間的空檔）才算閒置
      idle: () => writes === 0 && Date.now() - lastWriteAt > 1500,
      // 真實角色由 app.js 的 machtileEnterViewAs 檢查；這裡再擋一次
      enter(key, actualRole) {
        if (!Object.prototype.hasOwnProperty.call(VIEWS, key) || !canSwitch(actualRole)) return false;
        ensureFetch();
        current = key;
        return true;
      },
      leave() { current = null; },
      // 重新載入離開：擋寫一直維持到頁面真的卸載
      reload() { leaving = true; win.location.reload(); },
      onBlocked(handler) { onBlocked = handler; },
    });
  }

  return { VIEWS, READ_RPCS, SILENT_RPCS, PreviewBlockedError, canSwitch, accessFor, requestOf, classify, install };
});
