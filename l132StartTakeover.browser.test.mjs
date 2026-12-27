import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const root = path.dirname(fileURLToPath(import.meta.url));
const source = await readFile(fileURLToPath(import.meta.url), "utf8");
const forbidden = "machtile" + "(?:TakeoverSubmitCandidate|StationCmdOpen)";
assert.doesNotMatch(source, new RegExp(`(?:evaluate\\s*\\([^)]*=>[^)]*${forbidden}|function\\s+${forbidden}|${forbidden}\\s*=)`, "s"));
const draw = ["create" + "Element\\s*\\(\\s*[\\\"']button", "insert" + "AdjacentHTML", "inner" + "HTML\\s*="].join("|");
assert.doesNotMatch(source, new RegExp(draw), "test must not draw buttons");

const oldApp = process.env.L132_APP_VARIANT === "old"
  ? execFileSync("git", ["-C", root, "show", "7cdcc7c:app.js"], { maxBuffer: 16 * 1024 * 1024 }) : null;
const mime = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".webmanifest": "application/manifest+json" };
const server = createServer(async (req, res) => {
  if (req.method !== "GET") { res.writeHead(405); res.end(); return; }
  const u = new URL(req.url, "http://localhost");
  const file = path.resolve(root, `.${u.pathname === "/" ? "/index.html" : decodeURIComponent(u.pathname)}`);
  if (!file.startsWith(`${root}${path.sep}`)) { res.writeHead(403); res.end(); return; }
  try {
    const body = oldApp && path.basename(file) === "app.js" ? oldApp : await readFile(file);
    res.writeHead(200, { "Content-Type": mime[path.extname(file)] || "application/octet-stream" }); res.end(body);
  } catch { res.writeHead(404); res.end("not found"); }
});
await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
const base = `http://127.0.0.1:${server.address().port}`;
const moduleUrl = process.env.MACHTILE_PLAYWRIGHT_MODULE ? pathToFileURL(process.env.MACHTILE_PLAYWRIGHT_MODULE).href : "playwright";
const imported = await import(moduleUrl); const { chromium } = imported.default || imported;
const browser = await chromium.launch({ headless: true });

const API = "https://l132-three.invalid", TENANT = "10000000-0000-4000-8000-000000000001";
const id = n => `20000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const USER = id(90), APP_USER = id(91), A01 = id(201), A02 = id(202), OLD = id(1), NEWER = id(2);
const enc = value => Buffer.from(JSON.stringify(value)).toString("base64url");
const token = `${enc({ alg: "HS256", typ: "JWT" })}.${enc({ sub: USER, email: "operator@test.invalid", exp: 1999999999, role: "authenticated", app_metadata: { tenant_id: TENANT, role: "operator" } })}.sig`;
const machine = code => ({ id: code === "A01" ? A01 : A02, machine_code: code, machine_name: code, name: code, machine_type: "lathe", department_name: "車床課", department_code: "LATHE", status: "idle", is_active: true });
const card = (processId, no, machineName = "") => ({ id: id(100 + Number(processId.slice(-2))), tenant_id: TENANT, work_order_no: no, part_no: "PART-88", part_name: "Part 88", quantity: 100, due_date: "2026-12-31", status: "not_started", work_order_status: "in_progress", current_process_id: processId, current_process_name: "車削", current_process_status: "pending", machine_name: machineName, qty_completed: 95, last_report_at: "2026-12-19T00:00:00Z" });
const pool = { source_key: "POOL-NEW", work_order_no: "NEW-002", process_order: 2, operation_name: "車削", part_no: "PART-88", part_name: "Part 88", quantity: 100, department_code: "LATHE", eligible_machine_codes: ["A01"], source_status: "pending", status: "waiting" };
const takeover = { id: id(701), order_no: "OLD-001", index_sn: 2, source_machine: "A02", stopped_by_name: "Operator", stopped_at: "2026-12-27T01:00:00Z", reason_code: "RUSH_ORDER", note: "", good_qty: 95, fail_qty: 0 };

function cfg(flag) { return `window.MACHTILE_CONFIG={authMode:"strict",supabaseUrl:"${API}",supabaseAnonKey:"anon",tenantId:"${TENANT}",useSupabase:true,useTenantHeaderAuth:true,disableServiceWorker:true,wrongOrderHintEnabled:${flag},cardStepTotalEnabled:true,enableScheduleContracts:false,enableCalibrationGovernance:false,enableManufacturingQuoteTracking:false,useHmcWorklistSupabase:false,oauthEnabled:false,enableJevTriage:false,enableAccountDelete:false,enableFaceStatus:false,hmcFixedStagingEnabled:false,stationCommandMachines:["A01"],enableTakeover:true,takeoverMachines:["A01"],enablePickStartFlow:true,pickStartFlowMachines:["A01"],enableStandardFinishFlow:true,standardFinishFlowMachines:["A01"],enableFinishButton:true,enableFinishClose:true,finishCloseMachines:["A01"],enableStationReport:true,stationReportMachines:["A01"],dispatchPoolMachines:["A01"]};`; }

function backend({ entry, readMode = "ok", below = false } = {}) {
  const log = { requests: [], writes: [] };
  const cards = entry === "takeover" ? [card(OLD, "OLD-001", "A02"), card(NEWER, "NEW-002", "")]
    : [card(OLD, "OLD-001", "A01"), card(NEWER, "NEW-002", "")];
  const be = { log, async handle(route) {
    const req = route.request(), u = new URL(req.url()), p = u.pathname, q = decodeURIComponent(u.search), method = req.method();
    log.requests.push(`${method} ${p}${u.search}`);
    const json = (status, body) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
    if (p === "/auth/v1/user") return json(200, { id: USER, email: "operator@test.invalid" });
    if (p.endsWith("/rpc/machine_department_context")) return json(200, { tenant_id: TENANT, role: "operator", is_bridge: false, all_departments: false, department_codes: ["LATHE"] });
    if (p === "/rest/v1/v_work_order_cards") return json(200, cards);
    if (p === "/rest/v1/v_machine_management_cards") return json(200, [machine("A01"), machine("A02")]);
    if (p === "/rest/v1/app_users") return json(200, [{ id: APP_USER, auth_user_id: USER, name: "Operator", role: "operator" }]);
    if (p === "/rest/v1/work_order_processes" && (u.searchParams.get("select") || "").includes("work_orders!inner")) {
      if (entry === "takeover") return json(200, []);
      return json(200, [{ id: OLD, tenant_id: TENANT, process_order: 2, process_name: "車削", process_type: "machining", status: "pending", off_station_at: null, qty_completed: 95, queue_order: 1, created_at: "2026-12-20T00:00:00Z", actual_start_at: null, manufacture_ii_id: null, simulation_id: null, work_orders: { id: id(801), work_order_no: "OLD-001", part_no: "PART-88", part_name: "Part 88", quantity: 100, due_date: "2026-12-31", status: "in_progress", legacy_mes_source: null, external_ref: null }, machines: { id: A01, machine_code: "A01" } }]);
    }
    if (p === "/rest/v1/work_order_processes" && q.includes("id=eq.")) return json(200, [{ id: OLD, process_order: 2, process_name: "車削", status: "pending", off_station_at: null, qty_completed: 95, work_orders: { id: id(801), work_order_no: "OLD-001", part_no: "PART-88", part_name: "Part 88", status: "in_progress" }, machines: { machine_code: entry === "takeover" ? "A02" : "A01" } }]);
    if (p === "/rest/v1/work_order_processes" && q.includes("id=in.(")) {
      if (readMode === "503") return json(503, { message: "quantity unavailable" });
      if (readMode === "timeout") { await new Promise(resolve => setTimeout(resolve, 3400)); }
      return json(200, [OLD, NEWER].filter(x => q.includes(x)).map(x => ({ id: x, process_order: 2, process_type: "machining", actual_start_at: null })));
    }
    if (p === "/rest/v1/rpc/batch_report_progress") return json(200, [{ process_id: OLD, process_order: 2, qty_completed: below ? 94 : 95, last_report_at: "2026-12-19T00:00:00Z" }]);
    if (p === "/rest/v1/rpc/card_step_total_progress") {
      if (readMode === "503") return json(503, { message: "quantity unavailable" });
      if (readMode === "timeout") await new Promise(resolve => setTimeout(resolve, 3400));
      return json(200, [{ process_id: OLD, total_output: below ? 94 : 95, machine_output: below ? 94 : 95, other_output: 0 }]);
    }
    if (p === "/rest/v1/dispatch_pool_items") return q.includes("status=eq.waiting") ? json(200, [pool]) : json(200, []);
    if (p === "/rest/v1/rpc/takeover_candidates") return json(200, [takeover]);
    if (p === "/rest/v1/legacy_station_progress") return json(200, []);
    if (p === "/rest/v1/production_reports" && q.includes("report_type=in.(dailyStart")) return json(200, [{ process_id: OLD, report_type: "dailyStart", created_at: new Date().toISOString(), started_at: null, ended_at: new Date().toISOString(), completed_qty: 0, defect_qty: 0, user_id: APP_USER, operator_ids: [APP_USER] }]);
    if (p === "/rest/v1/station_commands") return json(200, []);
    if (!["GET", "HEAD"].includes(method)) log.writes.push({ path: p, body: req.postDataJSON?.() || req.postData() });
    if (p === "/rest/v1/rpc/machtile_submit_station_command" || p === "/rest/v1/rpc/machtile_submit_takeover") {
      const body = req.postDataJSON(); return json(200, { command_uuid: body.p_command_uuid || body.p_payload?.command_uuid, command_type: body.p_command_type || "takeover", status: "pending" });
    }
    if (p.startsWith("/rest/v1/rpc/")) return json(200, null);
    if (p.startsWith("/rest/v1/")) return json(200, []);
    return json(200, {});
  } };
  return be;
}

async function openPage(options) {
  const api = backend(options), context = await browser.newContext({ serviceWorkers: "block" });
  await context.addInitScript(({ token }) => sessionStorage.setItem("machtileAuthSession", JSON.stringify({ version: 1, accessToken: token, refreshToken: "", email: "operator@test.invalid", authMethod: "password", mode: "session", createdAt: Date.now(), rememberUntil: 0 })), { token });
  await context.route("**/*", route => {
    const u = new URL(route.request().url());
    if (u.origin === API) return api.handle(route);
    if (u.origin === base && u.pathname.endsWith("/config.js")) return route.fulfill({ status: 200, contentType: "text/javascript", body: cfg(options.flag !== false) });
    if (u.origin === base) return route.continue();
    return route.abort("blockedbyclient");
  });
  const page = await context.newPage(), errors = [], warnings = [];
  page.on("pageerror", e => errors.push(String(e))); page.on("console", m => { if (m.type() === "warning") warnings.push(m.text()); });
  page.on("dialog", d => d.accept());
  await page.goto(base, { waitUntil: "domcontentloaded" });
  try {
    await page.waitForFunction(() => document.querySelectorAll("#workOrderGrid .machine-tile-card").length > 0, null, { timeout: 30000 });
  } catch (error) {
    const diagnostic = await page.evaluate(() => ({ source: globalThis.state?.source, body: document.body?.innerText?.slice(0, 1200), cards: document.querySelectorAll("#workOrderGrid .machine-tile-card").length }));
    throw new Error(`${error.message}; diagnostic=${JSON.stringify(diagnostic)}; requests=${api.log.requests.slice(-40).join(" | ")}; pageErrors=${errors.join(" | ")}`);
  }
  await page.waitForTimeout(800);
  return { api, context, page, errors, warnings };
}

const writeFor = (api, entry) => api.log.writes.filter(x => entry === "takeover" ? x.path.endsWith("/machtile_submit_takeover") : x.path.endsWith("/machtile_submit_station_command") && (entry !== "finish" || x.body?.p_command_type === "claim_next"));
async function prepare(fx, entry, twice = false) {
  const { page } = fx;
  if (entry === "start") {
    const button = page.locator('#workOrderGrid [data-station-cmd="start"][data-station-cmd-machine="A01"]'); await button.waitFor(); if (twice) await button.dblclick(); else await button.click(); return;
  }
  if (entry === "takeover") {
    await page.locator('#workOrderGrid [data-pick-order-open][data-station-cmd-machine="A01"]').click();
    await page.locator('[data-pick-tab="old"]').click();
    const button = page.locator('[data-takeover-candidate]'); await button.waitFor(); if (twice) await button.dblclick(); else await button.click(); return;
  }
  throw new Error(`unknown entry ${entry}`);
}
async function finishSubmit(page, entry, twice = false) {
  if (entry !== "start") return;
  const button = page.locator("#machtileStationCmdSheet [data-station-cmd-confirm]"); await button.waitFor();
  if (twice) await button.dblclick(); else await button.click();
}

let passed = 0;
async function scenario(entry, kind) {
  const options = { entry, flag: kind !== "flag-off", below: kind === "below", readMode: kind === "503" ? "503" : kind === "timeout" ? "timeout" : "ok" };
  const fx = await openPage(options);
  try {
    await prepare(fx, entry, kind === "double");
    if (kind === "reselect" || kind === "continue") {
      await fx.page.locator("[data-wrong-order-hint]").waitFor({ timeout: 7000 });
      await fx.page.locator(kind === "reselect" ? "[data-wrong-order-switch], [data-wrong-order-reselect]" : "[data-wrong-order-keep]").click();
      if (kind === "reselect") { await fx.page.waitForTimeout(150); assert.equal(writeFor(fx.api, entry).length, 0); }
      else { await finishSubmit(fx.page, entry); await fx.page.waitForTimeout(1200); assert.equal(writeFor(fx.api, entry).length, 1, `${entry}/${kind}: writes=${JSON.stringify(fx.api.log.writes)} requests=${fx.api.log.requests.slice(-15).join(" | ")}`); }
    } else {
      await fx.page.waitForTimeout(kind === "timeout" ? 3800 : 300);
      if (kind === "double") {
        await fx.page.locator("[data-wrong-order-hint]").waitFor({ timeout: 7000 });
        await fx.page.locator("[data-wrong-order-keep]").click();
      } else assert.equal(await fx.page.locator("[data-wrong-order-hint]").count(), 0, `${entry}/${kind}: no hint expected`);
      await finishSubmit(fx.page, entry);
      await fx.page.waitForTimeout(350);
      assert.equal(writeFor(fx.api, entry).length, 1, `${entry}/${kind}: exactly one write`);
      if (["503", "timeout"].includes(kind)) assert.ok(fx.warnings.some(x => x.includes("wrong-order")), `${entry}/${kind}: console.warn required`);
    }
    assert.deepEqual(fx.errors, [], fx.errors.join(" | ")); passed++;
  } finally { await fx.context.close(); }
}

try {
  const entries = process.env.L132_ENTRY ? [process.env.L132_ENTRY] : ["start", "takeover"];
  for (const entry of entries) {
    for (const kind of ["reselect", "continue", "below", "flag-off", "503", "timeout", "double"]) await scenario(entry, kind);
    console.log(`${entry}: 7/7 PASS`);
  }
  console.log(`l132 start/takeover: ${passed}/${entries.length * 7} PASS; variant=${process.env.L132_APP_VARIANT || "tested"}`);
} finally { await browser.close(); server.close(); }
