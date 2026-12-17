import fs from "node:fs";
import path from "node:path";
import { appDir, cardOf, launch, makeBackend, open, openAction, openReportPage, pid, problems, until } from "./hmcAllOrdersFixture.mjs";

const out = process.env.MACHTILE_SCREENSHOT_DIR || path.join(appDir, ".e2e-out", "b-online");
fs.mkdirSync(out, { recursive: true });
const browser = await launch();
const at = "2026-12-17T14:20:00+08:00";
function data(options = {}) {
  const be = makeBackend({ at, ...options });
  be.orders.filter((o) => o.machine === "B03").forEach((o, i) => { o.status = "paused"; o.started = "2026-12-16T08:00:00.000Z"; o.reported = 10 + i * 10; });
  be.add({ wo: "DEMO-2612-0303", partNo: "QA-B03-3", part: "展示件新單", sn: 1, machine: "B03", status: "pending", started: null, reported: 0 });
  be.pool[0].eligible_machine_codes = ["B03"];
  be.pool.splice(1);
  return be;
}
async function save(page, name, width) {
  await page.addStyleTag({ content: "#machtileSessionBadge{display:none!important}" });
  const wide = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
  if (wide) throw new Error(`${name}: horizontal overflow`);
  await page.screenshot({ path: path.join(out, `${name}-${width}x1280.png`) });
}
async function frameActions(page, width) {
  const actions = cardOf(page, "B03").locator(".machine-tile-actions.is-hmcall");
  await actions.scrollIntoViewIfNeeded();
  await page.evaluate(() => scrollBy(0, 90));
  const buttons = actions.locator(".hmcall-action");
  if (await buttons.count() !== 4) throw new Error("s1: expected four action buttons");
  const boxes = await buttons.evaluateAll((els) => els.map((el) => {
    const r = el.getBoundingClientRect();
    const point = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return { top: r.top, bottom: r.bottom, visible: r.top >= 0 && r.bottom <= innerHeight, uncovered: point === el || el.contains(point) };
  }));
  if (boxes.some((box) => !box.visible || !box.uncovered)) throw new Error(`s1-${width}: action buttons hidden or covered: ${JSON.stringify(boxes)}`);
}
for (const width of [800, 390]) {
  {
    const s = await open(data(), { flag: ["B03", "B04", "B05", "B06", "B07"], viewport: { width, height: 1280 } });
    await frameActions(s.page, width);
    await save(s.page, "s1-B03-card", width); await s.close();
  }
  {
    const s = await open(data(), { flag: ["B03", "B04", "B05", "B06", "B07"], viewport: { width, height: 1280 } });
    await openAction(s.page, "start", "B03");
    const qty = s.page.locator("[data-hmcall-action-qty]"); await qty.nth(0).fill("18"); await qty.nth(1).fill("27");
    await s.page.locator('[data-hmcall-pick-row="DEMO-2612-0303"] [data-hmcall-action-check]').check();
    await save(s.page, "s2-B03-start", width); await s.close();
  }
  {
    // r4：按「開工 3 張」後依序送；第 1 張工廠已套用、第 2 張等工廠時的畫面（開工中 2/3）
    const be = data({ factory: { lagMs: 600000 } });
    const s = await open(be, { flag: ["B03", "B04", "B05", "B06", "B07"], viewport: { width, height: 1280 } });
    await openAction(s.page, "start", "B03");
    const qty = s.page.locator("[data-hmcall-action-qty]"); await qty.nth(0).fill("18"); await qty.nth(1).fill("27");
    await s.page.locator('[data-hmcall-pick-row="DEMO-2612-0303"] [data-hmcall-action-check]').check();
    if (await s.page.locator("[data-hmcall-action-submit]").innerText() !== "開工 3 張") throw new Error("s2b: wrong submit label");
    await s.page.locator("[data-hmcall-action-submit]").click();
    await until(() => be.commands("start").length === 1, "s2b 第 1 張送出");
    be.factoryRelease();
    await until(() => be.commands("start").length === 2, "s2b 第 2 張送出", 30000);
    await s.page.waitForFunction(() => document.querySelector("#hmcAllOrdersSheet [data-hmcall-batch-head]")?.textContent === "開工中 2/3" && document.querySelector("#hmcAllOrdersSheet [data-hmcall-action-submit]")?.textContent === "開工中 2/3");
    await s.page.evaluate(() => document.querySelector("#hmcAllOrdersSheet [data-hmcall-batch-progress]")?.scrollIntoView({ block: "start" }));
    await save(s.page, "s2-B03-start-progress", width); await s.close();
  }
  {
    const be = data();
    for (const wo of ["DEMO-2612-0301", "DEMO-2612-0302"]) {
      const o = be.of(wo); o.status = "running";
      be.today.push({ id: `today-${wo}`, process_id: pid(o), report_type: "dailyStart", completed_qty: o.reported, report_payload: { machine_qty: o.reported }, created_at: "2026-12-17T02:00:00.000Z", ended_at: "2026-12-17T02:00:00.000Z" });
    }
    const s = await open(be, { flag: ["B03", "B04", "B05", "B06", "B07"], viewport: { width, height: 1280 } });
    await s.page.evaluate(() => machtileOpenHmcAllOrders("B03"));
    await s.page.waitForFunction(() => machtileHmcAllOrdersState.open && !machtileHmcAllOrdersState.loading);
    await s.page.locator('[data-hmcall-order="DEMO-2612-0301"] [data-hmcall-total]').fill("18");
    await s.page.locator('[data-hmcall-order="DEMO-2612-0302"] [data-hmcall-total]').fill("27");
    await save(s.page, "s3-B03-report", width); await s.close();
  }
  {
    const be = data();
    for (const wo of ["DEMO-2612-0301", "DEMO-2612-0302"]) {
      const o = be.of(wo); o.status = "running"; o.started = "2026-12-17T02:00:00.000Z";
      be.today.push({ id: `afternoon-${wo}`, process_id: pid(o), report_type: "dailyStart", completed_qty: o.reported, report_payload: { machine_qty: o.reported }, created_at: "2026-12-17T02:00:00.000Z", ended_at: "2026-12-17T02:00:00.000Z" });
    }
    const s = await open(be, { flag: ["B03", "B04", "B05", "B06", "B07"], viewport: { width, height: 1280 } });
    await openAction(s.page, "start", "B03");
    const running = s.page.locator("[data-hmcall-continue] [data-hmcall-action-check]:disabled");
    if (await running.count() !== 2) throw new Error("s4: expected two non-selectable running orders");
    await s.page.locator('[data-hmcall-pick-row="DEMO-2612-0303"] [data-hmcall-action-check]').check();
    if (await s.page.locator("[data-hmcall-action-submit]").innerText() !== "開工 1 張") throw new Error("s4: wrong submit label");
    await save(s.page, "s4-B03-afternoon-start", width); await s.close();
  }
}
await browser.close();
if (problems.length) throw new Error(problems.join("\n"));
console.log("B_ONLINE_SHOTS_OK");
