import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const root = path.dirname(fileURLToPath(import.meta.url));
const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".webmanifest": "application/manifest+json" };
const server = createServer(async (req, res) => {
  let pathname = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
  if (pathname.endsWith("/")) pathname += "index.html";
  const file = path.join(root, pathname);
  if (!file.startsWith(root)) { res.writeHead(403); res.end(); return; }
  try { const body = await readFile(file); res.writeHead(200, { "Content-Type": types[path.extname(file)] || "application/octet-stream" }); res.end(body); }
  catch { res.writeHead(404); res.end("not found"); }
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const base = `http://127.0.0.1:${server.address().port}/`;
const mod = process.env.MACHTILE_PLAYWRIGHT_MODULE ? pathToFileURL(process.env.MACHTILE_PLAYWRIGHT_MODULE).href : "playwright";
const pw = await import(mod), { chromium } = pw.default || pw;
const browser = await chromium.launch({ headless: true });
let passed = 0;

async function fixture(flag = true) {
  const context = await browser.newContext({ serviceWorkers: "block" });
  const requests = [];
  await context.route("**/*", async (route) => {
    const req = route.request(), url = new URL(req.url());
    requests.push({ method: req.method(), path: url.pathname, body: req.postData() || "" });
    if (url.origin === new URL(base).origin && url.pathname.endsWith("/config.js")) return route.fulfill({ status: 200, contentType: "text/javascript", body: `window.MACHTILE_CONFIG={useSupabase:false,disableServiceWorker:true,wrongOrderHintEnabled:${flag},cardStepTotalEnabled:false,hmcDailyStartEnabled:true,hmcAllOrdersMachines:["A01"]};` });
    if (url.origin === new URL(base).origin) return route.continue();
    return route.abort();
  });
  const page = await context.newPage(), errors = [];
  page.on("pageerror", error => errors.push(String(error)));
  page.on("dialog", dialog => dialog.dismiss());
  await page.goto(base, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => typeof machtileWrongOrderDecision === "function" && typeof machtileCommitCardSelection === "function");
  await page.waitForFunction(() => Array.isArray(state?.machines) && state.machines.length > 0);
  return { context, page, requests, errors };
}

async function installScenario(page, { totalDone = 95, cardDone = 95, candidateCodes = ["A01"], includeTotal = true } = {}) {
  return page.evaluate(({ totalDone, cardDone, candidateCodes, includeTotal }) => {
    const machine = state.machines[0], machineCode = String(machine.code || machine.name), pid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
    const common = { partNo: "PART-88", part: "Part 88", process: "車削", stationStep: 2, processType: "machining", total: 100, machine: machine.name, workStatus: "pending", processStatus: "pending" };
    const oldOrder = { ...common, id: "OLD-001", processId: pid(1), done: totalDone, progressSource: includeTotal ? { cardStepTotal: { done: cardDone, machineDone: totalDone, otherDone: cardDone - totalDone } } : { done: totalDone } };
    const newOrder = { ...common, id: "NEW-002", processId: pid(2), done: 0, eligibleMachineCodes: candidateCodes.map(code => code === "CURRENT" ? machineCode.toUpperCase() : code) };
    state.assignedCardOrders = [oldOrder, newOrder]; state.workOrders = [oldOrder, newOrder]; machine.order = oldOrder; machine.orders = [oldOrder, newOrder];
    document.getElementById("machtileCardSelection")?.remove();
    const holder = document.createElement("div"); holder.id = "machtileCardSelection"; holder.dataset.pickOrder = "true"; holder.dataset.pending = "false";
    holder.innerHTML = '<div class="card-selection-panel"><div data-card-selection-error></div></div>'; document.body.appendChild(holder);
    window.__wrongOrderChosen = [];
    machtileCommitCardSelection = async (code, processId, options = {}) => { window.__wrongOrderChosen.push({ code, processId, confirmed: options.wrongOrderConfirmed === true }); };
    return { machineCode, oldId: oldOrder.processId, newId: newOrder.processId, decision: machtileWrongOrderDecision(oldOrder, machineCode) };
  }, { totalDone, cardDone, candidateCodes, includeTotal });
}

try {
  {
    const { context, page, requests, errors } = await fixture(true);
    const scenario = await installScenario(page, { totalDone: 45, cardDone: 95, candidateCodes: ["CURRENT"] });
    assert.equal(scenario.decision.show, true, "同一道兩台合計 95/100 應提醒");
    assert.equal(scenario.decision.reported, 95, "A 條件必須採整道合計，不可採本機 45");
    assert.equal(scenario.decision.candidates[0].source.processId, scenario.newId, "建議候選為實際新單 process id");
    assert.equal(requests.filter(r => !["GET", "HEAD"].includes(r.method)).length, 0, "提醒出現前後不得寫入");
    await page.evaluate(({ machineCode, oldId }) => { const order = state.assignedCardOrders.find(item => item.processId === oldId); machtileShowWrongOrderHint(document.getElementById("machtileCardSelection"), machineCode, oldId, order, machtileWrongOrderDecision(order, machineCode)); }, scenario);
    await page.locator("[data-wrong-order-switch]").click();
    await page.waitForFunction(() => window.__wrongOrderChosen.length === 1);
    const chosen = await page.evaluate(() => window.__wrongOrderChosen);
    assert.deepEqual(chosen, [{ code: scenario.machineCode, processId: scenario.newId, confirmed: true }], "按改做新單只執行一次選單切換，且實際 chosen process id 正確");
    assert.equal(requests.filter(r => /machtile_submit_station_(command|report)|field_report_upsert/.test(r.path)).length, 0, "不得呼叫 start/report RPC");
    assert.equal(errors.length, 0, errors.join(" | "));
    passed += 4; await context.close();
  }
  {
    const { context, page } = await fixture(true);
    assert.equal((await installScenario(page, { includeTotal: false })).decision.show, false, "整道 RPC 失敗／值取不到須 fail closed");
    assert.equal((await installScenario(page, { candidateCodes: ["OTHER-MACHINE"] })).decision.show, false, "同課但本機不合格不得當候選");
    passed += 2; await context.close();
  }
  {
    const { context, page, requests } = await fixture(false);
    const scenario = await installScenario(page);
    assert.equal(scenario.decision.reason, "flag_off", "旗標關時行為維持基線");
    assert.equal(await page.locator("[data-wrong-order-hint]").count(), 0, "新 script 載入但旗標關不增加畫面");
    assert.equal(await page.evaluate(() => config.hmcDailyStartEnabled === true && config.hmcAllOrdersMachines.includes("A01")), true, "hmcDailyStart／hmcAllOrders 可共存");
    assert.equal(requests.filter(r => !["GET", "HEAD"].includes(r.method)).length, 0, "旗標關不得寫入");
    passed += 4; await context.close();
  }
  console.log(`wrongOrderHint.browser: ${passed}/10 PASS; app.js loaded; writes-before-hint=0; chosen process verified; start/report RPC=0`);
} finally { await browser.close(); server.close(); }
