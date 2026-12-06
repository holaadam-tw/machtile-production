import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require("playwright")); }
catch { try { ({ chromium } = require("playwright-core")); } catch { chromium = null; } }
if (!chromium && process.env.PLAYWRIGHT_CORE_PATH) {
  try { ({ chromium } = require(process.env.PLAYWRIGHT_CORE_PATH)); } catch { chromium = null; }
}

test("browser: single and batch final payloads carry the reported baseline pair", { skip: !chromium }, async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.addScriptTag({ path: new URL("./stationReportCore.js", import.meta.url).pathname.replace(/^\/(.:)/, "$1") });
    const payloads = await page.evaluate(() => {
      const input = { machineCode: "A04", expectedOrderNo: "WO-1", expectedIndexSn: 2, expectedPartNo: "P-1",
        manufactureIiId: "MII-1", expectedSimulationId: "SIM-1", goodQty: 2, failQty: 0, failReasonCode: null,
        sendReportedBaseline: true, expectedReportedGood: 7, expectedReportedFail: 1 };
      return ["single", "batch"].map((route, index) => ({ route, args: MachTileStationReportCore.buildSubmitArgs(input,
        `${index + 1}1111111-1111-4111-8111-111111111111`, false) }));
    });
    for (const payload of payloads) {
      assert.equal(payload.args.p_expected_reported_good, 7, payload.route);
      assert.equal(payload.args.p_expected_reported_fail, 1, payload.route);
    }
  } finally { await browser.close(); }
});
