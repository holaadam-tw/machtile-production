import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdir, readFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));
const assetRoot = here;
const testedAppPath = path.join(here, "app.js");
const source = await readFile(fileURLToPath(import.meta.url), "utf8");
const banned = [
  "force" + "\\s*:\\s*true",
  "dispatch" + "Event\\s*\\(",
  "evaluate\\s*\\([^)]*=>[^)]*(?:machtile|openFinishReport|\\bstate\\b|\\bconfig\\b)",
  "(?:hidden|style(?:\\.[A-Za-z]+)?)\\s*=",
  "create" + "Element\\s*\\(\\s*['\"]button",
  "insert" + "AdjacentHTML",
];
for (const pattern of banned) assert.doesNotMatch(source, new RegExp(pattern, "s"), `forbidden test technique: ${pattern}`);

const oldVariant = process.env.L132_APP_VARIANT === "old";
const appBody = oldVariant
  ? execFileSync("git", ["-C", here, "show", "7cdcc7c:app.js"], { maxBuffer: 32 * 1024 * 1024 })
  : await readFile(testedAppPath);
const mime = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".webmanifest": "application/manifest+json" };
const server = createServer(async (req, res) => {
  if (req.method !== "GET") { res.writeHead(405); res.end(); return; }
  const url = new URL(req.url, "http://localhost");
  const rel = decodeURIComponent(url.pathname === "/" ? "/index.html" : url.pathname);
  const file = path.resolve(assetRoot, `.${rel}`);
  if (!file.startsWith(`${assetRoot}${path.sep}`)) { res.writeHead(403); res.end(); return; }
  try {
    const body = path.basename(file) === "app.js" ? appBody : await readFile(file);
    res.writeHead(200, { "Content-Type": mime[path.extname(file)] || "application/octet-stream" }); res.end(body);
  } catch { res.writeHead(404); res.end("not found"); }
});
await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
const base = `http://127.0.0.1:${server.address().port}`;
const moduleUrl = process.env.MACHTILE_PLAYWRIGHT_MODULE ? pathToFileURL(process.env.MACHTILE_PLAYWRIGHT_MODULE).href : "playwright";
const imported = await import(moduleUrl); const { chromium } = imported.default || imported;
const browser = await chromium.launch({ headless: true });

const API = "https://l132-finish-next.invalid";
const id = n => `30000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const TENANT = id(1), WORK_ORDER = id(101), PROCESS = id(301), USER = id(901), MACHINE = id(201);
const NEXT_PROCESS = id(302);
const pool = { source_key: "POOL-NEXT", work_order_no: "L132-REAL-001", process_order: 3, operation_name: "精加工", part_no: "PART-L132", part_name: "L132", quantity: 100, department_code: "LATHE", eligible_machine_codes: ["A01"], source_status: "pending", status: "waiting" };
const preview = { status: "previewed", allowed: true, guard_code: null, hard: false, message: "可送出", available: 100, supply: 100, done_c: 95, prev_index_sn: 1, prev_kind: "INHOUSE", predicted_ac03_qty: 95, order_qty: 100, order_start: "2026-12-01", shown_at: "2026-12-27T04:00:00.000Z", legacy_snapshot: { report: { guard: { code: "", hard: false, message: "可送出", Details: { available: 100, supply: 100, done_c: 95 } } } } };

function config(flag) {
  return `window.MACHTILE_CONFIG={authMode:"dev-nologin",supabaseUrl:"${API}",supabaseAnonKey:"anon",tenantId:"${TENANT}",useSupabase:true,disableServiceWorker:true,wrongOrderHintEnabled:${flag},wrongOrderHintRemainingQty:5,wrongOrderHintRemainingPercent:5,wrongOrderHintStaleDays:7,cardStepTotalEnabled:true,enableScheduleContracts:false,enableCalibrationGovernance:false,enableManufacturingQuoteTracking:false,useHmcWorklistSupabase:false,enableJevTriage:false,enableAccountDelete:false,enableFaceStatus:false,hmcFixedStagingEnabled:false,enableFinishButton:true,enableFinishClose:true,finishCloseMachines:["A01"],enableStandardFinishFlow:true,standardFinishFlowMachines:["A01"],enableStationReport:true,stationReportMachines:["A01"],stationCommandMachines:["A01"],dispatchPoolMachines:["A01"],enableShortCompletion:false};`;
}

function backend({ readMode = "ok", below = false } = {}) {
  const log = { requests: [], reportWrites: [], closeWrites: [], claimWrites: [] };
  let closeCommand = null, claimPhase = false;
  const handle = async route => {
    const req = route.request(), url = new URL(req.url()), p = url.pathname, q = decodeURIComponent(url.search), method = req.method();
    log.requests.push(`${method} ${p}${url.search}`);
    const json = (body, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
    if (p.endsWith("/rpc/machtile_get_station_report_guard_config")) return json({ factory_synced: true, machine_code: "A01", report_enabled: true, report_enabled_machines: { A01: true }, fail_reason_codes: ["加工不良"] });
    if (p.endsWith("/v_work_order_cards")) return json([{ id: WORK_ORDER, tenant_id: TENANT, work_order_no: "L132-REAL-001", part_no: "PART-L132", part_name: "L132", quantity: 100, due_date: "2026-12-31", priority: "normal", work_order_status: "in_progress", current_process_id: PROCESS, current_process_name: "車床", current_process_status: "running", machine_name: "A01", qty_completed: 95, qty_defect: 0, progress_percent: 95, last_report_at: "2026-12-19T00:00:00Z", current_process_off_station: false }]);
    if (p.endsWith("/v_machine_management_cards")) return json([{ id: MACHINE, machine_code: "A01", machine_name: "A01", machine_type: "lathe", department_name: "車床", department_code: "LATHE", status: "running", display_order: 1, is_active: true }]);
    if (p.endsWith("/app_users")) return json([{ id: USER, name: "Operator", legacy_user_id: "TEST-001" }]);
    if (p.endsWith("/work_order_processes") && (url.searchParams.get("select") || "").includes("legacy_index_sn")) return json([{ id: PROCESS, legacy_index_sn: 2, manufacture_ii_id: "MII-L132", simulation_id: "SIM-L132", work_orders: { part_no: "PART-L132" } }]);
    if (p.endsWith("/work_order_processes") && (url.searchParams.get("select") || "").includes("machines!work_order_processes_machine_id_fkey")) return json([
      { id: PROCESS, tenant_id: TENANT, process_order: 2, process_name: "車床", process_type: "machining", status: "running", off_station_at: null, qty_completed: 95, queue_order: 1, manufacture_ii_id: "MII-L132", simulation_id: "SIM-L132", work_orders: { id: WORK_ORDER, work_order_no: "L132-REAL-001", part_no: "PART-L132", part_name: "L132", quantity: 100, due_date: "2026-12-31", status: "in_progress", legacy_mes_source: null, external_ref: null }, machines: { id: MACHINE, machine_code: "A01" } },
      { id: NEXT_PROCESS, tenant_id: TENANT, process_order: 3, process_name: "精加工", process_type: "machining", status: "pending", off_station_at: null, qty_completed: 95, queue_order: 2, manufacture_ii_id: "MII-L132", simulation_id: "SIM-L132-NEXT", work_orders: { id: WORK_ORDER, work_order_no: "L132-REAL-001", part_no: "PART-L132", part_name: "L132", quantity: 100, due_date: "2026-12-31", status: "in_progress", legacy_mes_source: null, external_ref: null }, machines: { id: MACHINE, machine_code: "A01" } }
    ]);
    if (p.endsWith("/production_reports") && method === "GET") return json([]);
    if (p.endsWith("/rpc/batch_report_progress")) {
      if (claimPhase && readMode === "503") return json({ message: "quantity unavailable" }, 503);
      if (claimPhase && readMode === "timeout") await new Promise(resolve => setTimeout(resolve, 3400));
      const ids = !claimPhase && ["503", "timeout"].includes(readMode) ? [PROCESS] : [PROCESS, NEXT_PROCESS];
      return json(ids.map((process_id, index) => ({ process_id, process_order: process_id === PROCESS ? 2 : 3, legacy_output: below ? 94 : 95, legacy_fail: 0, pending_output: 0, pending_fail: 0, pending_count: 0, last_report_at: "2026-12-19T00:00:00Z", actual_start_at: "2026-12-18T00:00:00Z" })));
    }
    if (p.endsWith("/rpc/card_step_total_progress")) {
      if (claimPhase && readMode === "503") return json({ message: "quantity unavailable" }, 503);
      if (claimPhase && readMode === "timeout") await new Promise(resolve => setTimeout(resolve, 3400));
      const ids = !claimPhase && ["503", "timeout"].includes(readMode) ? [PROCESS] : [PROCESS, NEXT_PROCESS];
      return json(ids.map(process_id => ({ process_id, total_output: below ? 94 : 95, machine_output: below ? 94 : 95, other_output: 0 })));
    }
    if (p.endsWith("/legacy_station_progress")) return json([]);
    if (p.endsWith("/dispatch_pool_items")) return q.includes("status=eq.waiting") ? json([pool]) : json([]);
    if (p.endsWith("/rpc/machtile_submit_station_report")) {
      const body = req.postDataJSON(); log.reportWrites.push(body);
      return json(body.p_preview
        ? { command_uuid: body.p_command_uuid, command_type: "report_preview", status: "previewed", preview_result: { ...preview, command_uuid: body.p_command_uuid } }
        : { command_uuid: body.p_command_uuid, command_type: "report", status: "applied", good_qty: body.p_good_qty, fail_qty: body.p_fail_qty });
    }
    if (p.endsWith("/rpc/machtile_submit_station_command")) {
      const body = req.postDataJSON();
      if (body.p_command_type === "claim_next") {
        log.claimWrites.push(body);
        return json({ command_uuid: body.p_command_uuid, command_type: "claim_next", status: "applied", legacy_snapshot: { claim_next: { order_no: "L132-REAL-001", index_sn: 3, claimed_machine_code: "A01", can_start: true } } });
      }
      log.closeWrites.push(body);
      claimPhase = true;
      closeCommand = { command_uuid: body.p_command_uuid, command_type: "close", status: "applied", reject_code: null, reject_message: null, legacy_snapshot: { next_step: { case: "same_class_here", next_index_sn: 3, next_name: "精加工", class_name: "LATHE", can_claim_here: true, pool_item_id: "POOL-NEXT", available_qty: 100, plan_qty: 100, total_steps: 3 } } };
      return json(closeCommand);
    }
    if (p.endsWith("/station_commands") && method === "GET") return json(closeCommand ? [closeCommand] : []);
    if (p.startsWith("/rest/v1/rpc/")) return json(null);
    if (p.startsWith("/rest/v1/")) return json([]);
    return json({});
  };
  return { log, handle };
}

async function openScenario(options) {
  const be = backend(options);
  const context = await browser.newContext({ viewport: { width: 390, height: 1100 }, serviceWorkers: "block" });
  await context.route("**/*", route => {
    const url = new URL(route.request().url());
    if (url.origin === API) return be.handle(route);
    if (url.origin === base && url.pathname === "/config.js") return route.fulfill({ status: 200, contentType: "text/javascript", body: config(options.flag !== false) });
    if (url.origin === base) return route.continue();
    return route.abort("blockedbyclient");
  });
  const page = await context.newPage(), errors = [], warnings = [];
  page.on("pageerror", error => errors.push(String(error)));
  page.on("console", msg => { if (msg.type() === "warning") warnings.push(msg.text()); });
  await page.goto(base, { waitUntil: "domcontentloaded" });
  const finish = page.locator('#workOrderGrid .machine-finish-button[data-report-machine="A01"]');
  await finish.waitFor({ timeout: 30000 });
  await finish.click();
  await page.locator("#finishSheet.is-open").waitFor();
  await page.locator("#completedQty").fill("100");
  if (await page.locator("#defectQty").isVisible()) await page.locator("#defectQty").fill("0");
  const operator = page.locator('#reportForm input[type="checkbox"][value="' + USER + '"]');
  if (await operator.count()) await operator.check();
  const submit = page.locator("#reportForm .submit-report");
  await page.waitForTimeout(800);
  if (!await submit.isEnabled()) {
    const panelText = await page.locator("#finishSheet").innerText();
    const errorText = await page.locator("#reportSubmitError").innerText().catch(() => "");
    throw new Error(`finish submit stayed disabled; error=${errorText}; panel=${panelText}; requests=${be.log.requests.slice(-40).join(" | ")}`);
  }
  await submit.click();
  const confirm = page.locator('#singleStationReportPanel [data-station-report-confirm="A01"]');
  await confirm.waitFor({ timeout: 10000 });
  await confirm.click({ delay: 900 });
  const claim = page.locator('#finishSheet [data-standard-finish-claim="A01"]');
  try { await claim.waitFor({ timeout: 15000 }); }
  catch (error) {
    const panelText = await page.locator("#finishSheet").innerText().catch(() => "missing");
    throw new Error(`claim entry did not appear after UI finish; panel=${panelText}; reportWrites=${JSON.stringify(be.log.reportWrites)}; closeWrites=${JSON.stringify(be.log.closeWrites)}; requests=${be.log.requests.slice(-50).join(" | ")}; cause=${error.message}`);
  }
  assert.equal(be.log.reportWrites.filter(x => !x.p_preview).length, 1, "real finish report final write reached");
  assert.equal(be.log.closeWrites.length, 1, "finish close applied before claim entry appeared");
  return { be, context, page, errors, warnings, claim };
}

async function topAtCenter(page, selector) {
  return page.locator(selector).evaluate(el => {
    const box = el.getBoundingClientRect();
    const top = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
    const hint = el.closest("[data-wrong-order-hint]");
    const overlay = el.closest("[data-wrong-order-preflight]");
    const finish = document.getElementById("finishSheet");
    return { topmost: top === el || el.contains(top), topTag: top?.tagName || "", buttonZ: getComputedStyle(el).zIndex,
      hintZ: hint ? getComputedStyle(hint).zIndex : "missing", overlayZ: overlay ? getComputedStyle(overlay).zIndex : "missing",
      finishZ: finish ? getComputedStyle(finish).zIndex : "missing" };
  });
}

let passed = 0;
async function run(kind) {
  const fx = await openScenario({ flag: kind !== "flag-off", below: kind === "below", readMode: kind === "503" ? "503" : kind === "timeout" ? "timeout" : "ok" });
  try {
    const claimWasVisible = await fx.claim.isVisible();
    if (kind === "double") await Promise.allSettled([fx.claim.click(), fx.claim.click()]); else await fx.claim.click();
    const hint = fx.page.locator("[data-wrong-order-hint]");
    if (oldVariant) {
      await fx.page.waitForTimeout(500);
      console.log(`OLD reached real claim entry: report-final=${fx.be.log.reportWrites.filter(x => !x.p_preview).length} close=${fx.be.log.closeWrites.length} claim-button-visible-before-click=${claimWasVisible} hint-after-click=${await hint.count()}`);
      assert.equal(await hint.count(), 1, "OLD_VARIANT_NO_HINT_AT_REAL_CLAIM_ENTRY");
    }
    if (["reselect", "continue", "double"].includes(kind)) {
      await hint.waitFor({ timeout: 7000 });
      const back = "[data-wrong-order-switch], [data-wrong-order-reselect]";
      const keep = "[data-wrong-order-keep]";
      const backHit = await topAtCenter(fx.page, back), keepHit = await topAtCenter(fx.page, keep);
      assert.equal(backHit.topmost, true, `${kind}: reselect center must be topmost; ${JSON.stringify(backHit)}`);
      assert.equal(keepHit.topmost, true, `${kind}: continue center must be topmost; ${JSON.stringify(keepHit)}`);
      if (kind === "continue") {
        console.log(`LAYER_MEASURE ${JSON.stringify({ reselect: backHit, keep: keepHit })}`);
        await mkdir(path.join(here, ".e2e-out"), { recursive: true });
        await fx.page.screenshot({ path: path.join(here, ".e2e-out", "l132FinishNext.mobile-390.png"), fullPage: true });
      }
      await fx.page.locator(kind === "reselect" ? back : keep).click();
      await fx.page.waitForTimeout(500);
      assert.equal(fx.be.log.claimWrites.length, kind === "reselect" ? 0 : 1, `${kind}: claim write count`);
    } else {
      await fx.page.waitForTimeout(kind === "timeout" ? 3800 : 500);
      assert.equal(await hint.count(), 0, `${kind}: no hint expected`);
      assert.equal(fx.be.log.claimWrites.length, 1, `${kind}: claim write count`);
      if (["503", "timeout"].includes(kind)) assert.ok(fx.warnings.some(x => x.includes("wrong-order")), `${kind}: console.warn required; ${fx.warnings.join(" | ")}`);
    }
    assert.deepEqual(fx.errors, [], fx.errors.join(" | "));
    passed += 1;
    console.log(`PASS ${kind}: report-final=1 close=1 claim=${fx.be.log.claimWrites.length}`);
  } finally { await fx.context.close(); }
}

try {
  const kinds = oldVariant ? ["continue"] : ["reselect", "continue", "below", "flag-off", "503", "timeout", "double"];
  for (const kind of kinds) await run(kind);
  console.log(`l132 finish-next real flow: ${passed}/${kinds.length} PASS; variant=${oldVariant ? "old-7cdcc7c" : "tested"}`);
} finally { await browser.close(); server.close(); }
