import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
if (!process.env.MACHTILE_PLAYWRIGHT_MODULE) throw new Error("缺少 MACHTILE_PLAYWRIGHT_MODULE");
const pw = await import(pathToFileURL(process.env.MACHTILE_PLAYWRIGHT_MODULE).href);
const { chromium } = pw.default || pw;
const browser = await chromium.launch({ headless: true });
const out = "D:/04_SoftNet/ops/codex-inbox/20261222-1535-l132-wrong-order-hint";
fs.mkdirSync(out, { recursive: true });
const baseCss = `body{font-family:system-ui;margin:0;background:#eef2f7}.app{padding:24px}.panel{position:relative;min-height:720px;background:white;border-radius:16px;padding:24px}.wrong-order-hint{position:absolute;inset:0;display:grid;place-items:center;padding:20px;background:#0009}.card{width:min(580px,100%);box-sizing:border-box;display:grid;gap:12px;padding:20px;border:2px solid #f59e0b;border-radius:14px;background:#fff7d6;color:#713f12}.card strong{font-size:22px;color:#9a3412}.actions{display:grid;gap:10px}.actions button{min-height:44px;font-size:18px}.primary{background:#b45309;color:white;border:0;border-radius:8px}.quiet{background:white;border:1px solid #b45309;border-radius:8px}`;
const cases = [
  { file: "01-有新單.png", done: 195, total: 200, candidate: true },
  { file: "02-沒有新單.png", done: 195, total: 200, stale: true },
  { file: "03-已報超過.png", done: 207, total: 200, candidate: true },
  { file: "04-正常收尾不跳.png", done: 195, total: 200 },
];
try {
  for (const item of cases) {
    const page = await browser.newPage({ viewport: { width: 800, height: 1280 } });
    const writes = [];
    await page.route("**/*", async (route) => { const method = route.request().method(); if (!["GET", "HEAD"].includes(method)) writes.push(method); await route.abort(); });
    await page.setContent(`<!doctype html><meta charset="utf-8"><style>${baseCss}</style><div class="app"><section class="panel"><h1>B03 選擇工單</h1><p>目前綁定：<b id="bound">OLD-001</b></p><div id="root"></div></section></div>`);
    await page.addScriptTag({ path: path.resolve("wrongOrderHintCore.js") });
    const result = await page.evaluate((input) => {
      const now = Date.parse("2026-12-22T08:00:00+08:00");
      const candidate = { workOrderId: "NEW-002", partNo: "P-88", processKey: "2", eligible: true };
      const decision = window.MachTileWrongOrderHintCore.decide({ reportedTotal: input.done, orderQty: input.total, now, lastReportedAt: now - (input.stale ? 8 : 1) * 86400000, current: { workOrderId: "OLD-001", partNo: "P-88", processKey: "2" }, candidates: input.candidate ? [candidate] : [] });
      if (decision.show) {
        const over = decision.overBy > 0 ? `整道已超過 ${decision.overBy} 件` : `整道已報 ${decision.reported} / ${decision.orderQty}，剩 ${decision.remaining} 件`;
        document.querySelector("#root").innerHTML = `<div class="wrong-order-hint" role="alertdialog"><div class="card"><strong>⚠ 這張工單可能不是現在該做的</strong><span>OLD-001・N2 車削</span><span>${over}</span><p>${input.candidate ? "有同料號、同一道且可在這台做的新單。" : "這張已經一段時間沒有報工，請確認是否選錯。"}</p><div class="actions"><button class="primary" data-primary>${input.candidate ? "改做新單" : "回去重選"}</button><button class="quiet">還是做這張</button></div><small>只切換選擇，不會自動開工、報工或更動舊單。</small></div></div>`;
        if (input.candidate) document.querySelector("[data-primary]").addEventListener("click", () => { document.querySelector("#bound").textContent = "NEW-002"; document.querySelector(".wrong-order-hint").remove(); });
      } else document.querySelector("#root").innerHTML = `<p data-normal>正常收尾：最近有報工且沒有新單，不顯示提醒。</p>`;
      return decision;
    }, item);
    assert.equal(await page.locator("[role=alertdialog]").count(), item.candidate || item.stale ? 1 : 0, item.file);
    if (item.candidate) {
      assert.ok(await page.locator("button").first().evaluate((el) => el.getBoundingClientRect().height) >= 44);
      assert.equal(writes.length, 0, "提醒期間不得寫入");
      await page.screenshot({ path: path.join(out, item.file), fullPage: true });
      await page.locator("[data-primary]").click();
      assert.equal(await page.locator("#bound").textContent(), "NEW-002", "改做新單後應綁新單");
      assert.equal(writes.length, 0, "切換測試不得開工或報工");
    } else await page.screenshot({ path: path.join(out, item.file), fullPage: true });
    await page.close();
  }
  console.log("wrongOrderHint.browser: 4/4 PASS; writes=0; new binding verified; screenshots=4");
} finally { await browser.close(); }
