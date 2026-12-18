import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile, mkdir } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const root = path.dirname(fileURLToPath(import.meta.url));
const shots = "D:/04_SoftNet/ops/codex-inbox/20261218-1500-l147-red/shots";
const mime = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json" };
await mkdir(shots, { recursive: true });
const server = createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  if (url.pathname === "/config.js") {
    res.writeHead(200, { "Content-Type": mime[".js"] });
    res.end('window.MACHTILE_CONFIG={authMode:"dev-nologin",useSupabase:false,disableServiceWorker:true};');
    return;
  }
  const file = path.resolve(root, `.${decodeURIComponent(url.pathname === "/" ? "/index.html" : url.pathname)}`);
  if (!file.startsWith(root + path.sep)) { res.writeHead(403); res.end(); return; }
  try { const body = await readFile(file); res.writeHead(200, { "Content-Type": mime[path.extname(file)] || "application/octet-stream" }); res.end(body); }
  catch { res.writeHead(404); res.end(); }
});
await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
const base = `http://127.0.0.1:${server.address().port}/`;
const spec = pathToFileURL(process.env.MACHTILE_PLAYWRIGHT_MODULE).href;
const imported = await import(spec); const { chromium } = imported.default || imported;
const browser = await chromium.launch({ headless: true });

async function fixture({ reported, planned, allowTakeover = false, width = 820, guardEnabled = true }) {
  const page = await browser.newPage({ viewport: { width, height: 1180 }, locale: "zh-TW" });
  page.setDefaultTimeout(5000);
  await page.goto(base);
  await page.waitForSelector("#workOrderGrid .machine-tile-card");
  const setup = await page.evaluate(({ reported, planned, allowTakeover, guardEnabled }) => {
    const machine = state.machines.find(item => String(item.code || item.name).toUpperCase() === "A01") || state.machines[0];
    machine.code = "A01"; machine.name = "A01";
    const order = machine.order || state.workOrders.find(item => item.machine === machine.name) || state.workOrders[0];
    order.machine = "A01"; order.total = planned; order.done = reported; order.stationStep = Number(order.stationStep || 1);
    machine.order = order;
    config.enableFinishButton = true; config.enableTakeover = true; config.takeoverMachines = ["A01"];
    config.enableCloseShortGuard = guardEnabled; config.closeShortGuardMachines = ["A01"];
    machtileTakeover.availability = "ready";
    machtileTakeover.latestStops = new Map(allowTakeover ? [["A01", { source_machine: "A01", order_no: order.id, index_sn: order.stationStep, allow_takeover: true }]] : []);
    window.__l147 = { stop: 0, close: 0 };
    machtileCloseShortGuardGoStop = () => { window.__l147.stop += 1; };
    openFinishReport = () => { window.__l147.close += 1; };
    renderAll();
    return { id: order.id, processId: order.processId };
  }, { reported, planned, allowTakeover, guardEnabled });
  const card = page.locator('.machine-tile-card').filter({ has: page.locator('h2', { hasText: "A01" }) }).first();
  const finish = card.locator('.machine-finish-button');
  await finish.waitFor();
  return { page, card, finish, setup };
}

test("有剩量會先跳窗；只停工走 stop，不走 close；確定完工走原 close 流程", async () => {
  const first = await fixture({ reported: 72, planned: 100, allowTakeover: true });
  await first.finish.click();
  const dialog = first.page.locator("#machtileCloseShortGuard");
  await dialog.waitFor();
  assert.equal(await dialog.locator("h2").innerText(), "這張還有 28 件沒做完");
  assert.match(await dialog.innerText(), /別台不能接手/);
  assert.equal(await dialog.locator('[data-close-short-guard-choice="cancel"]').innerText(), "返回修改數量", "18: real cancel button is restored");
  const finishStyle = await dialog.locator('[data-close-short-guard-choice="finish"]').evaluate((button) => {
    const style = getComputedStyle(button);
    return { color: style.color, borderColor: style.borderColor, backgroundColor: style.backgroundColor };
  });
  assert.deepEqual(finishStyle, { color: "rgb(255, 61, 61)", borderColor: "rgb(255, 61, 61)", backgroundColor: "rgb(255, 255, 255)" }, "確定完工 uses the existing red danger color on a white background");
  await first.page.screenshot({ path: path.join(shots, "01-A01-有剩量且允許接手-820.png") });
  await dialog.locator('[data-close-short-guard-choice="stop"]').click();
  assert.deepEqual(await first.page.evaluate(() => window.__l147), { stop: 1, close: 0 });
  await first.page.close();

  const second = await fixture({ reported: 80, planned: 100 });
  await second.finish.click(); await second.page.locator("#machtileCloseShortGuard").waitFor();
  assert.equal(await second.page.locator('[data-close-short-guard-choice="stop"]').innerText(), "只停工", "28: no takeover permission must not promise takeover");
  await second.page.screenshot({ path: path.join(shots, "02-A01-只有剩量-820.png") });
  await second.page.locator('[data-close-short-guard-choice="finish"]').click();
  assert.deepEqual(await second.page.evaluate(() => window.__l147), { stop: 0, close: 1 });
  await second.page.close();
});

test("沒剩量不跳窗，直接走原完工流程", async () => {
  const ready = await fixture({ reported: 100, planned: 100 });
  await ready.finish.click();
  await ready.page.waitForTimeout(100);
  assert.equal(await ready.page.locator("#machtileCloseShortGuard").count(), 0);
  assert.deepEqual(await ready.page.evaluate(() => window.__l147), { stop: 0, close: 1 });
  await ready.page.screenshot({ path: path.join(shots, "03-A01-沒剩量不跳-820.png") });
  await ready.page.close();
});

test("21/22: 旗標關完全不跳；守門例外 fail-open；連點只開一個流程", async () => {
  const off = await fixture({ reported: 72, planned: 100, guardEnabled: false });
  await off.finish.click();
  await off.page.waitForTimeout(100);
  assert.equal(await off.page.locator("#machtileCloseShortGuard").count(), 0);
  assert.deepEqual(await off.page.evaluate(() => window.__l147), { stop: 0, close: 1 });
  await off.page.close();

  const broken = await fixture({ reported: 72, planned: 100 });
  await broken.page.evaluate(() => { machtileCloseShortGuardEntryOrder = () => { throw new Error("L147 probe"); }; });
  await broken.finish.click();
  await broken.page.waitForTimeout(100);
  assert.deepEqual(await broken.page.evaluate(() => window.__l147), { stop: 0, close: 1 }, "22: guard errors fail open");
  await broken.page.close();

  const rapid = await fixture({ reported: 72, planned: 100 });
  await rapid.finish.dispatchEvent("click");
  await rapid.finish.dispatchEvent("click");
  await rapid.page.locator("#machtileCloseShortGuard").waitFor();
  assert.equal(await rapid.page.locator("#machtileCloseShortGuard").count(), 1, "22: double click opens one dialog");
  await rapid.page.locator('[data-close-short-guard-choice="cancel"]').click();
  await rapid.page.close();
});

test("19: 入口確認只略過再問一次，短交原因判定仍執行", async () => {
  const source = await readFile(path.join(root, "app.js"), "utf8");
  assert.match(source, /acked: machtileCloseShortGuardState\.ack === key, shortCompletionEnabled/);
  assert.match(source, /if \(decision\.action === "need_reason"\) return needReason\(\);/);
  assert.doesNotMatch(source, /EntryProcess[\s\S]{0,300}return "proceed"/);
});

test("三種情境另拍 1280 寬截圖", async () => {
  for (const scenario of [
    { reported: 72, planned: 100, allowTakeover: true, file: "01-A01-有剩量且允許接手-1280.png", dialog: true },
    { reported: 80, planned: 100, file: "02-A01-只有剩量-1280.png", dialog: true },
    { reported: 100, planned: 100, file: "03-A01-沒剩量不跳-1280.png", dialog: false },
  ]) {
    const item = await fixture({ ...scenario, width: 1280 });
    await item.finish.click();
    if (scenario.dialog) await item.page.locator("#machtileCloseShortGuard").waitFor();
    else await item.page.waitForTimeout(100);
    await item.page.screenshot({ path: path.join(shots, scenario.file) });
    await item.page.close();
  }
});

test.after(async () => { await browser.close(); await new Promise(resolve => server.close(resolve)); });
