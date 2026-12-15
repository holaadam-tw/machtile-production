import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const root = path.dirname(fileURLToPath(import.meta.url));
const moduleUrl = process.env.MACHTILE_PLAYWRIGHT_MODULE ? pathToFileURL(process.env.MACHTILE_PLAYWRIGHT_MODULE).href : "playwright";
const imported = await import(moduleUrl);
const { chromium } = imported.default || imported;
const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".json": "application/json", ".css": "text/css; charset=utf-8", ".webmanifest": "application/manifest+json" };
const server = createServer(async (req, res) => {
  try {
    const pathname = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
    if (pathname === "/config.js") {
      res.writeHead(200, { "content-type": types[".js"] });
      res.end('window.MACHTILE_CONFIG={authMode:"dev",useSupabase:false,disableServiceWorker:true,oauthEnabled:false,enableStationReport:true,enableReportUncertainRecover:true,reportTotalSemanticsEnabled:true};');
      return;
    }
    const rel = pathname === "/" ? "index.html" : pathname.slice(1);
    const file = path.resolve(root, rel);
    if (!file.startsWith(root + path.sep)) throw new Error("outside root");
    const body = await readFile(file);
    res.writeHead(200, { "content-type": types[path.extname(rel)] || "application/octet-stream" }); res.end(body);
  } catch { res.writeHead(404).end(); }
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const base = `http://127.0.0.1:${server.address().port}/`;
const fake = "https://reply-lost.invalid";
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

const backend = { mode: "", rows: new Map(), attempts: [], accepted: [], progressGood: 40, progressFail: 2 };
const blocked = [];
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ serviceWorkers: "block" });
await context.route("**/*", async (route) => {
  const request = route.request(); const url = new URL(request.url());
  if (url.origin === new URL(base).origin) return route.continue();
  if (url.origin !== fake) { blocked.push(request.url()); return route.abort(); }
  const json = (body) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
  if (url.pathname.endsWith("/station_commands")) {
    const uuid = (url.searchParams.get("command_uuid") || "").replace(/^eq\./, "");
    const row = backend.rows.get(uuid);
    return json(row ? [row] : []);
  }
  if (url.pathname.endsWith("/rpc/batch_report_progress")) return json([{ process_id: id(301), legacy_output: backend.progressGood, legacy_fail: backend.progressFail, pending_output: 0, pending_fail: 0, pending_count: 0 }]);
  if (url.pathname.endsWith("/rpc/machtile_submit_station_report")) {
    const body = request.postDataJSON(); backend.attempts.push(structuredClone(body));
    if (backend.mode === "lost-applied" || backend.mode === "lost-pending") {
      const status = backend.mode === "lost-applied" ? "applied" : "pending";
      backend.rows.set(body.p_command_uuid, { command_uuid: body.p_command_uuid, command_type: "report", status });
      backend.accepted.push(structuredClone(body)); backend.mode = `after-${status}`;
      return route.abort("connectionreset");
    }
    if (backend.mode === "lost-absent") { backend.mode = "after-absent"; return route.abort("connectionreset"); }
    backend.rows.set(body.p_command_uuid, { command_uuid: body.p_command_uuid, command_type: "report", status: "applied" });
    backend.accepted.push(structuredClone(body));
    return json([backend.rows.get(body.p_command_uuid)]);
  }
  return json([]);
});

const page = await context.newPage();
await page.goto(base, { waitUntil: "domcontentloaded" });
await page.waitForFunction(() => typeof machtileStationReportSendFinal === "function" && window.MachTileStationReportCore);
await page.evaluate((origin) => {
  config.supabaseUrl = origin; config.supabaseAnonKey = "test"; config.useSupabase = true; config.enableReportUncertainRecover = true;
}, fake);

async function runLost(machine, mode, { batch = false } = {}) {
  backend.mode = mode; backend.rows.clear(); backend.attempts.length = 0; backend.accepted.length = 0;
  const uuid = id(machine === "B03" ? 703 : 701);
  const result = await page.evaluate(async ({ machine, uuid, batch }) => {
    const order = { id: `WO-${machine}`, processId: "00000000-0000-4000-8000-000000000301", machine, stationStep: 1 };
    const args = { p_command_uuid: uuid, p_preview: false, p_machine_code: machine, p_expected_order_no: order.id, p_expected_index_sn: 1,
      p_expected_part_no: "PART-X", p_manufacture_ii_id: "MII-X", p_expected_simulation_id: "SIM-X", p_good_qty: 5, p_fail_qty: 0,
      p_expected_reported_good: 40, p_expected_reported_fail: 2 };
    const flow = { args: structuredClone(args), preview: { command_uuid: "preview" }, phase: "previewed", finalOrder: order,
      batchOrder: batch ? order : null, singleReport: batch ? null : { overlayTotal: 47 } };
    const row = { good: 5, bad: 0, stationReport: flow };
    machtileBatchRow = () => row; machtileStationReportOrderForCode = () => order; machtileRenderStationReportSurfaces = () => {};
    machtileStationReportWait = async () => {}; machtileRecordSingleStationProductionReport = async () => {};
    machtileFinishCloseAfterAppliedReport = async () => {}; machtileSingleStationReportAppliedUi = () => {}; machtileRefreshCardAfterReportApplied = () => {};
    await machtileStationReportSendFinal(machine, args, { order });
    const afterFirst = flow.phase;
    // This is the same action reached by pressing the recovery control after a lost final reply.
    const pressedAgain = await machtileResendUncertainReport(machine);
    return { afterFirst, afterSecond: flow.phase, pressedAgain, uuid: flow.args.p_command_uuid };
  }, { machine, uuid, batch });
  return { result, attempts: structuredClone(backend.attempts), accepted: structuredClone(backend.accepted) };
}

let assertions = 0;
for (const machine of ["B03", "A01"]) {
  const applied = await runLost(machine, "lost-applied");
  assert.equal(applied.accepted.length, 1, `${machine} applied lost reply must not create a second formal report`); assertions += 1;
  assert.equal(new Set(applied.accepted.map((x) => x.p_command_uuid)).size, 1); assertions += 1;

  const pending = await runLost(machine, "lost-pending");
  assert.equal(pending.accepted.length, 1, `${machine} pending lost reply must not create a second formal report`); assertions += 1;
  assert.equal(pending.attempts.length, 1, `${machine} pending command is only queried, not submitted again`); assertions += 1;

  const absent = await runLost(machine, "lost-absent");
  assert.equal(absent.accepted.length, 1, `${machine} backend-missed request is submitted once on retry`); assertions += 1;
  assert.equal(absent.attempts.length, 2, `${machine} has one disconnected attempt and one accepted retry`); assertions += 1;
  assert.equal(absent.attempts[0].p_command_uuid, absent.attempts[1].p_command_uuid, `${machine} retry preserves UUID`); assertions += 1;
}

const batchApplied = await runLost("A01", "lost-applied", { batch: true });
assert.equal(batchApplied.accepted.length, 1, "batch-page applied lost reply creates no second formal report"); assertions += 1;

// Closing and reopening after refreshed progress yields zero delta, so the UI has no formal report to send.
const reopen = await page.evaluate(() => MachTileReportCounterCore.totalSemantics(47, 45, 40, { failDone: 2, fail: 0 }));
assert.equal(reopen.delta, 0, "reopened sheet with the same total has no quantity to send"); assertions += 1;

// Characterisation requested by the packet: if progress still says 40/2, a newly opened flow can build a new UUID.
// Do not change submit logic here; preserve the exact old/new UUID and baseline pair as decision evidence.
const lagPacket = await page.evaluate(({ oldUuid, newUuid }) => {
  const form = { machineCode: "A01", expectedOrderNo: "WO-A01", expectedIndexSn: 1, expectedPartNo: "PART-X",
    manufactureIiId: "MII-X", expectedSimulationId: "SIM-X", goodQty: 5, failQty: 0, failReasonCode: null,
    sendReportedBaseline: true, expectedReportedGood: 40, expectedReportedFail: 2 };
  return { oldUuid, newUuid, baselineGood: 40, baselineFail: 2,
    packet: MachTileStationReportCore.buildSubmitArgs(form, newUuid, false, []) };
}, { oldUuid: id(701), newUuid: id(702) });
assert.equal(lagPacket.packet.p_expected_reported_good, 40); assertions += 1;
assert.equal(lagPacket.packet.p_expected_reported_fail, 2); assertions += 1;
assert.notEqual(lagPacket.oldUuid, lagPacket.packet.p_command_uuid); assertions += 1;

assert.deepEqual(blocked, [], `all non-local formal URLs must be intercepted: ${JSON.stringify(blocked)}`); assertions += 1;
console.log(`PASS report reply lost browser: ${assertions} assertions`);
console.log(`PENDING_DECISION ${JSON.stringify(lagPacket)}`);

await page.close(); await context.close(); await browser.close(); await new Promise((resolve) => server.close(resolve));
