const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const core = require("./viewAsCore.js");

const BASE = "https://project.supabase.co";
const OPTIONS = { supabaseUrl: BASE, oauthTokenEndpoint: `${BASE}/auth/v1/oauth/token`, baseHref: "https://app.machtile.com/" };
const judge = (input, init) => core.classify(core.requestOf(input, init), OPTIONS);
const APP_READS = ["machine_department_context", "batch_report_progress", "card_step_total_progress", "attention_case_snapshot", "cnc_calibration_snapshot", "hmc_runtime_snapshot",
  "schedule_calendar_snapshot", "schedule_preview", "unified_event_list", "manufacturing_quote_tracking_snapshot", "machtile_held_pool_claims"];
const VERIFIED_READS = ["takeover_candidates", "hmc_pallet_doing_read", "hmc_pallet_card_read", "machtile_get_machine_capabilities",
  "machtile_get_station_report_guard_config", "machtile_prev_step_block_notices"];
const ALLOWED = [...APP_READS, ...VERIFIED_READS];

test("白名單剛好是這十六支", () => {
  assert.equal(new Set(ALLOWED).size, 17);
  assert.deepEqual([...core.READ_RPCS].sort(), [...ALLOWED].sort());
  for (const name of ALLOWED) assert.deepEqual(judge(`${BASE}/rest/v1/rpc/${name}`, { method: "POST" }), { allow: true, write: false }, name);
});

test("名稱要完全相等：會寫入的 machtile_upsert_station_report_guard_config 與相似名稱都擋", () => {
  const near = ["machtile_upsert_station_report_guard_config", "machtile_set_station_report_guard_config", "station_report_guard_config"];
  for (const name of ALLOWED) near.push(`${name}_x`, `x_${name}`, name.slice(0, -1), name.toUpperCase(), `${name}/`, `${name}%20`,
    `${name}/machtile_upsert_station_report_guard_config`, `machtile_upsert_station_report_guard_config?x=${name}`, `machtile_upsert_station_report_guard_config#${name}`);
  for (const name of near) assert.deepEqual(judge(`${BASE}/rest/v1/rpc/${name}`, { method: "POST" }), { allow: false, write: true }, name);
});

// 兩份清單改了一邊就會紅：app.js 的 readOnlyRpc＝一般模式判斷「不用先載入課別」，這裡的白名單＝預覽中可送出。
test("白名單與 app.js 的 readOnlyRpc 一致：只多課別身分與六支已確認的讀取", () => {
  const app = fs.readFileSync(path.join(__dirname, "app.js"), "utf8");
  const found = [...app.matchAll(/const readOnlyRpc = new Set\(\[([^\]]*)\]\)/g)];
  assert.equal(found.length, 1, "app.js 的 readOnlyRpc 應該剛好一份");
  const listed = [...found[0][1].matchAll(/"([^"]+)"/g)].map((match) => match[1]);
  assert.equal(listed.length, 10);
  assert.deepEqual([...listed, "machine_department_context", ...VERIFIED_READS].sort(), [...core.READ_RPCS].sort());
});

test("app 裡出現的每一支 rpc：不在白名單就擋", () => {
  const files = ["app.js", "assemblyReport.js", "stationReportCore.js", "stationCommandCore.js", "returnClaimCore.js", "switchStepCore.js", "prevStepNotifyCore.js", "outbox/sender-supabase.mjs"];
  const source = files.map((file) => fs.readFileSync(path.join(__dirname, file), "utf8")).join("\n");
  const names = new Set([...source.matchAll(/rpc\/([a-z][a-z0-9_]+)/g), ...source.matchAll(/_RPC\s*[:=]\s*["']([a-z0-9_]+)["']/g),
    ...source.matchAll(/hmcDevAnonRpcFetch\(\s*["']([a-z0-9_]+)["']/g)].map((match) => match[1]));
  assert.ok(names.size > 40, `expected to find the app's rpc names, got ${names.size}`);
  for (const name of names) assert.equal(judge(`${BASE}/rest/v1/rpc/${name}`, { method: "POST" }).allow, ALLOWED.includes(name), name);
});

test("GET／HEAD 放行；其他方法不論大小寫都擋", () => {
  for (const method of ["GET", "get", "HEAD", "head", undefined]) assert.equal(judge(`${BASE}/rest/v1/machines`, { method }).allow, true, String(method));
  for (const method of ["PATCH", "patch", "PUT", "DELETE", "delete", "OPTIONS", "QUERY", "", " POST", null]) {
    assert.equal(judge(`${BASE}/rest/v1/rpc/batch_report_progress`, { method }).allow, false, String(method));
  }
});

test("繞法一律擋：大小寫、查詢字串、路徑花樣、別的網域、Request 物件", () => {
  const bad = [
    `${BASE}/rest/v1/production_reports`, `${BASE}/rest/v1/rpc/machine_upsert`,
    `${BASE}/rest/v1/rpc/machine_upsert?x=rpc/batch_report_progress`, `${BASE}/rest/v1/rpc/machine_upsert#batch_report_progress`,
    `${BASE}/rest/v1/rpc/BATCH_REPORT_PROGRESS`, `${BASE}/REST/v1/rpc/batch_report_progress`, `${BASE}/rest/v1/rpc/batch_report_progress/`,
    `${BASE}/rest/v1/rpc/batch_report_progress/../machine_upsert`, `${BASE}/rest/v1/rpc/%62atch_report_progress`, `${BASE}//rest/v1/rpc/batch_report_progress`,
    `${BASE}/functions/v1/am-create-user`, `${BASE}/functions/v1/rest/v1/rpc/batch_report_progress`, `${BASE}/storage/v1/object/machtile-report-files/x.jpg`,
    `https://evil.example/rest/v1/rpc/batch_report_progress`, `https://project.supabase.co.evil.example/rest/v1/rpc/batch_report_progress`,
    `https://u:p@project.supabase.co/rest/v1/rpc/batch_report_progress`, `http://project.supabase.co/rest/v1/rpc/batch_report_progress`,
    `/rest/v1/rpc/batch_report_progress`, `rpc/batch_report_progress`, "", "::::",
  ];
  for (const url of bad) for (const method of ["POST", "post", "Post"]) assert.equal(judge(url, { method }).allow, false, `${method} ${url}`);
  for (const url of [`${BASE}/rest/v1/rpc/batch_report_progress?select=*`, new URL(`${BASE}/rest/v1/rpc/batch_report_progress`)]) {
    assert.equal(judge(url, { method: "post" }).allow, true);
  }
  assert.equal(judge(new Request(`${BASE}/rest/v1/rpc/machine_upsert`, { method: "POST", body: "{}" })).allow, false);
  assert.equal(judge(new Request(`${BASE}/rest/v1/rpc/batch_report_progress`, { method: "POST", body: "{}" })).allow, true);
  assert.equal(judge(new Request(`${BASE}/rest/v1/rpc/machine_upsert`), { method: "POST" }).allow, false, "init 的 method 蓋過 Request");
  assert.equal(judge(new Request(`${BASE}/rest/v1/rpc/machine_upsert`, { method: "DELETE" }), { method: undefined }).allow, false);
  assert.equal(core.classify({ method: "POST", url: `${BASE}/rest/v1/rpc/batch_report_progress` }, {}).allow, false, "沒有 supabaseUrl 設定＝擋");
});

test("登入 token 更新放行，其他登入呼叫照擋", () => {
  assert.equal(judge(`${BASE}/auth/v1/token?grant_type=refresh_token`, { method: "POST" }).allow, true);
  assert.equal(judge(OPTIONS.oauthTokenEndpoint, { method: "POST", body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: "x" }) }).allow, true);
  assert.equal(judge(OPTIONS.oauthTokenEndpoint, { method: "POST", body: "grant_type=refresh_token&refresh_token=x" }).allow, true);
  for (const [url, body] of [
    [`${BASE}/auth/v1/token?grant_type=password`], [`${BASE}/auth/v1/token`], [`${BASE}/auth/v1/token?grant_type=refresh_token&grant_type=password`],
    [`${BASE}/auth/v1/logout?scope=local`], [`${BASE}/auth/v1/user`], [OPTIONS.oauthTokenEndpoint, "grant_type=authorization_code&code=x"],
    [OPTIONS.oauthTokenEndpoint], [`${OPTIONS.oauthTokenEndpoint}?a=1`, "grant_type=refresh_token"], ["https://evil.example/auth/v1/token?grant_type=refresh_token"],
  ]) assert.equal(judge(url, { method: "POST", body }).allow, false, `${url} ${body}`);
});

function fakeWindow() {
  const sent = [];
  const listeners = {};
  class XMLHttpRequest { open() {} send() { sent.push("xhr"); } addEventListener() {} }
  class Navigator { sendBeacon() { sent.push("beacon"); return true; } }
  class Storage { constructor() { this.map = new Map(); } getItem(k) { return this.map.get(k) ?? null; } setItem(k, v) { this.map.set(k, v); } removeItem(k) { this.map.delete(k); } clear() { this.map.clear(); } }
  const win = {
    sent, listeners, XMLHttpRequest, Navigator, Storage, reloads: 0,
    MACHTILE_CONFIG: { supabaseUrl: BASE },
    document: { baseURI: "https://app.machtile.com/", addEventListener: (type, fn) => { (listeners[type] ||= []).push(fn); } },
    location: { href: "https://app.machtile.com/", reload() { win.reloads += 1; } },
    fetch(input) { sent.push(String(input.url || input)); return Promise.resolve({ ok: true }); },
  };
  return win;
}

test("只有真管理員能啟用；未知視角不行", () => {
  const api = core.install(fakeWindow());
  for (const role of ["operator", "planner", "manager", "", null, undefined, "administrator"]) assert.equal(api.enter("lathe", role), false, String(role));
  assert.equal(api.active(), false);
  for (const key of ["admin", "", "__proto__", "constructor", "toString"]) assert.equal(api.enter(key, "admin"), false, key);
  assert.equal(api.enter("lathe", "ADMIN"), true);
  assert.equal(api.view().role, "operator");
});

test("載入時就被抓走的 fetch 參照、XHR、sendBeacon 在預覽中都真的沒送出；離開後恢復", async () => {
  const win = fakeWindow();
  const api = core.install(win);
  const messages = [];
  api.onBlocked((message) => messages.push(message));
  const captured = win.fetch;                       // 模組載入時抓走
  const write = `${BASE}/rest/v1/rpc/machine_upsert`;
  await captured(write, { method: "POST" });
  assert.equal(win.sent.length, 1, "沒預覽時照送");
  api.enter("planner", "admin");
  win.sent.length = 0;
  await assert.rejects(captured(write, { method: "POST" }), { name: "MachTilePreviewBlockedError", code: "PREVIEW_READ_ONLY", message: "預覽模式不能送出" });
  await assert.rejects(win.fetch({ get url() { throw new Error("trap"); }, method: "POST" }), { code: "PREVIEW_READ_ONLY" });
  await assert.rejects(win.fetch(write, { get method() { throw new Error("trap"); } }), { code: "PREVIEW_READ_ONLY" });
  const xhr = new win.XMLHttpRequest();
  xhr.open("post", write);
  assert.throws(() => xhr.send("{}"), { code: "PREVIEW_READ_ONLY" });
  assert.throws(() => new win.XMLHttpRequest().send(), { code: "PREVIEW_READ_ONLY" });
  assert.equal(new win.Navigator().sendBeacon(write, "{}"), false);
  assert.deepEqual(win.sent, []);
  assert.ok(messages.length >= 3);
  const before = messages.length;
  await captured(`${BASE}/rest/v1/rpc/hmc_pallet_card_read`, { method: "POST" });
  assert.equal(messages.length, before, "白名單讀取放行、不跳提示");
  assert.deepEqual(win.sent.splice(0), [`${BASE}/rest/v1/rpc/hmc_pallet_card_read`]);
  const read = new win.XMLHttpRequest();
  read.open("GET", "/x"); read.send();
  await captured(`${BASE}/rest/v1/machines`);
  assert.deepEqual(win.sent, ["xhr", `${BASE}/rest/v1/machines`]);
  win.fetch = () => { win.sent.push("replaced"); return Promise.resolve({}); };
  assert.equal(api.enter("lathe", "admin"), true);
  await assert.rejects(win.fetch(write, { method: "POST" }), { code: "PREVIEW_READ_ONLY" }, "fetch 被換掉，下一次進預覽會重新包住");
  api.leave();
  await captured(write, { method: "POST" });
  assert.equal(win.sent.at(-1), write);
});

test("預覽中暫存凍結：只准登入狀態與語言，離開後恢復", () => {
  const win = fakeWindow();
  const api = core.install(win);
  const storage = new win.Storage();
  storage.setItem("machtile.stationCmdDailyStart.v1", "queue");
  api.enter("mill", "admin");
  storage.setItem("machtile.stationCmdDailyStart.v1", "changed");
  storage.removeItem("machtile.stationCmdDailyStart.v1");
  storage.clear();
  storage.setItem("machtileAuthSession", "token");
  assert.equal(storage.getItem("machtile.stationCmdDailyStart.v1"), "queue");
  assert.equal(storage.getItem("machtileAuthSession"), "token");
  api.leave();
  storage.removeItem("machtile.stationCmdDailyStart.v1");
  assert.equal(storage.getItem("machtile.stationCmdDailyStart.v1"), null);
});

test("寫入沒做完不算閒置；重新載入離開時擋寫不放開", async () => {
  const win = fakeWindow();
  let finish;
  win.fetch = () => new Promise((resolve) => { finish = resolve; });
  const api = core.install(win);
  assert.equal(api.idle(), true);
  const pending = win.fetch(`${BASE}/rest/v1/rpc/machine_upsert`, { method: "POST" });
  assert.equal(api.idle(), false);
  finish({ ok: true });
  await pending;
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(api.idle(), false, "剛做完還要再安靜一下");
  api.enter("lathe", "admin");
  api.reload();
  assert.equal(win.reloads, 1);
  await assert.rejects(win.fetch(`${BASE}/rest/v1/rpc/machine_upsert`, { method: "POST" }), { code: "PREVIEW_READ_ONLY" });
});

test("五視角的假課別", () => {
  const real = { tenant_id: "t", role: "admin", is_bridge: true, all_departments: true, department_codes: ["LATHE", "MILL"] };
  assert.deepEqual(core.accessFor("planner", real), { tenant_id: "t", role: "planner", is_bridge: false, all_departments: true, department_codes: ["LATHE", "MILL"] });
  assert.deepEqual(core.accessFor("lathe", real), { tenant_id: "t", role: "operator", is_bridge: false, all_departments: false, department_codes: ["LATHE"] });
  assert.deepEqual(core.accessFor("mill", real), { tenant_id: "t", role: "operator", is_bridge: false, all_departments: false, department_codes: ["MILL"] });
  assert.deepEqual(core.accessFor("assembly", real), { tenant_id: "t", role: "operator", is_bridge: false, all_departments: false, department_codes: [] });
  assert.deepEqual(core.VIEWS.assembly.machines, ["F01", "G01", "H01"]);
});

test("viewAsCore 是 index.html 第一支外部 script（早於任何會抓 fetch 的模組）", () => {
  const html = fs.readFileSync(path.join(__dirname, "index.html"), "utf8");
  assert.match(html.match(/<script src="([^"]+)"/)[1], /^\.\/viewAsCore\.js\?v=/);
});

test("app.js 只剩身分本身直接讀登入角色；畫面判斷都走 Ui 入口", () => {
  const app = fs.readFileSync(path.join(__dirname, "app.js"), "utf8");
  const raw = app.split(/\r?\n/).filter((line) => /machtileAuthState\.role\b/.test(line)).map((line) => line.trim());
  assert.equal(raw.length, 7, raw.join("\n"));
  assert.doesNotMatch(app, /machtile\.operatorPreview/, "不再記住視角");
});
