import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";

const require = createRequire(import.meta.url);
function loadPlaywright() {
  for (const id of ["playwright", "playwright-core", process.env.PLAYWRIGHT_CORE_PATH].filter(Boolean)) {
    try { return require(id); } catch { /* try the next configured location */ }
  }
  throw new Error("Playwright is required; set PLAYWRIGHT_CORE_PATH when it is not installed locally");
}
const { chromium } = loadPlaywright();
const appSource = await readFile(new URL("./app.js", import.meta.url), "utf8");
const assemblySource = await readFile(new URL("./assemblyReport.js", import.meta.url), "utf8");
const helperSource = appSource.slice(appSource.indexOf("function machtileReportedBaselineFields"), appSource.indexOf("// 開工補報比的是機台計數"));
const baseInput = { machineCode: "A04", expectedOrderNo: "WO-1", expectedIndexSn: 2, expectedPartNo: "P-1",
  manufactureIiId: "MII-1", expectedSimulationId: "SIM-1", goodQty: 2, failQty: 0, failReasonCode: null };
const mainKeys = ["p_acks", "p_client_guard_snapshot", "p_command_uuid", "p_expected_index_sn", "p_expected_order_no",
  "p_expected_part_no", "p_expected_simulation_id", "p_fail_qty", "p_fail_reason_code", "p_good_qty",
  "p_machine_code", "p_manufacture_ii_id", "p_preview", "p_report_note"];

test("browser: flag-off args keep origin/main key set on all four report routes", async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.addScriptTag({ path: new URL("./stationReportCore.js", import.meta.url).pathname.replace(/^\/(.:)/, "$1") });
    const payloads = await page.evaluate(({ input }) => ["single", "batch", "start-backfill", "assembly"].map((route, index) => ({
      route, args: MachTileStationReportCore.buildSubmitArgs({ ...input, sendReportedBaseline: false, expectedReportedGood: 7,
        expectedReportedFail: 1 }, `${index + 1}1111111-1111-4111-8111-111111111111`, false),
    })), { input: baseInput });
    for (const { route, args } of payloads) {
      assert.deepEqual(Object.keys(args).sort(), mainKeys, route);
      assert.equal("p_expected_reported_good" in args, false, route);
      assert.equal("p_expected_reported_fail" in args, false, route);
    }
  } finally { await browser.close(); }
});

test("browser: baseline helper prioritizes preview, falls back safely, and omits unknown/negative pairs", async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    const results = await page.evaluate(({ source }) => {
      const run = ({ freshGood, freshFail, shown, flow }) => {
        const config = { sendReportedBaseline: true };
        const machtileBatchState = { freshReportedByProcess: new Map(), freshFailReportedByProcess: new Map(), progressByProcess: new Map([["p1", {}]]) };
        if (freshGood !== undefined) machtileBatchState.freshReportedByProcess.set("p1", freshGood);
        if (freshFail !== undefined) machtileBatchState.freshFailReportedByProcess.set("p1", freshFail);
        const machtileBatchCore = () => ({ displayProgress: () => shown });
        return Function("config", "machtileBatchState", "machtileBatchCore", `${source}; return machtileReportedBaselineFields`)(
          config, machtileBatchState, machtileBatchCore)({ processId: "p1" }, flow);
      };
      return {
        preview: run({ freshGood: 8, freshFail: 2, shown: null, flow: { singleReport: { previewReported: 7, previewFailReported: 1 } } }),
        fallback: run({ shown: { available: true, legacyKnown: true, totalOutput: 9, totalFail: 3 } }),
        legacyUnknown: run({ shown: { available: true, legacyKnown: false, totalOutput: 9, totalFail: 3 } }),
        negative: run({ freshGood: -1, freshFail: 0, shown: null }),
      };
    }, { source: helperSource });
    assert.deepEqual(results.preview, { sendReportedBaseline: true, expectedReportedGood: 7, expectedReportedFail: 1 });
    assert.deepEqual(results.fallback, { sendReportedBaseline: true, expectedReportedGood: 9, expectedReportedFail: 3 });
    assert.deepEqual(results.legacyUnknown, {});
    assert.deepEqual(results.negative, {});
  } finally { await browser.close(); }
});

test("browser wiring: all report routes and background rejection are connected", () => {
  assert.match(appSource, /\.\.\.machtileReportedBaselineFields\(order, flow\)/);
  assert.match(appSource, /sendReportedBaseline: config\.sendReportedBaseline === true, expectedReportedGood: totals\.goodDone/);
  assert.match(assemblySource, /\.\.\.machtileAsmReportedBaseline\(processId\)/);
  assert.match(appSource, /if \(options\.background\) machtileSetStationReportBackgroundStatus\(machtileTranslate\("reported_baseline_changed"\), \{ error: true \}\)/);
});
