import assert from "node:assert/strict";
import { cardOf, launch, makeBackend, open, problems } from "./hmcAllOrdersFixture.mjs";

const browser = await launch();
let checks = 0;
const ok = (value, label) => { assert.ok(value, label); checks += 1; console.log(`PASS ${label}`); };
const clean = (html) => html.replace(/\s+/g, " ").trim();
try {
  const offData = makeBackend({ at: "2026-12-19T13:00:00+08:00" });
  const sample = offData.orders.find((order) => order.machine === "B03");
  sample.legacyMesState = "running";
  sample.legacyMesStateSyncedAt = "2026-12-19T12:55:00+08:00";
  const base = await open(offData, { flag: ["B03", "B04", "B05"], base: "HEAD", cfg: { enableLegacyMesStateLabel: false } });
  const current = await open(offData, { flag: ["B03", "B04", "B05"], cfg: { enableLegacyMesStateLabel: false } });
  ok(clean(await cardOf(current.page, "B03").innerHTML()) === clean(await cardOf(base.page, "B03").innerHTML()), "旗標關：B03 卡片 DOM 與基底完全相同");
  ok(await current.page.locator("[data-legacy-mes-state]").count() === 0, "旗標關：沒有舊 MES 小標");
  ok(!offData.requests.some((request) => request.includes("legacy_display_state")), "旗標關：不查尚未上線的雲端欄位");
  await base.close(); await current.close();

  const data = makeBackend({ at: "2026-12-19T13:00:00+08:00" });
  data.orders.forEach((order) => {
    if (order.machine === "B03") Object.assign(order, { legacyMesState: "running", legacyMesStateSyncedAt: "2026-12-19T12:55:00+08:00" });
    if (order.machine === "B04") Object.assign(order, { legacyMesState: "stopped", legacyMesStateSyncedAt: "2026-12-19T12:55:00+08:00" });
    if (order.machine === "B05") Object.assign(order, { legacyMesState: "running", legacyMesStateSyncedAt: null });
  });
  const stale = data.orders.find((order) => order.machine === "B05");
  Object.assign(stale, { legacyMesState: "running", legacyMesStateSyncedAt: "2026-12-19T12:49:59+08:00" });
  const on = await open(data, { flag: ["B03", "B04", "B05"], cfg: { enableLegacyMesStateLabel: true } });
  ok(data.requests.some((request) => request.includes("legacy_station_progress") && request.includes("legacy_display_state") && request.includes("legacy_synced_at")), "旗標開：從進度表讀舊 MES 狀態");
  ok(await cardOf(on.page, "B03").locator('[data-legacy-mes-state="running"]').count() === 2, "新鮮：B03 每張單顯示舊 MES 小標");
  ok((await cardOf(on.page, "B03").locator('[data-legacy-mes-state="running"]').first().innerText()) === "生產中（舊 MES 操作；12:55 同步）", "新鮮：顯示舊 MES 操作狀態與最後同步時間");
  ok((await cardOf(on.page, "B04").locator('[data-legacy-mes-state="stopped"]').first().innerText()) === "停工（舊 MES 操作；12:55 同步）", "新鮮：B04 顯示舊 MES 停工狀態");
  ok(await cardOf(on.page, "B05").locator("[data-legacy-mes-state]").count() === 0, "過期或欄位缺：不顯示");
  ok(await cardOf(on.page, "B03").locator(".hmcall-action").count() === 4, "小標不改四顆操作按鈕");
  await on.close();

  const excluded = makeBackend({ at: "2026-12-19T13:00:00+08:00" });
  excluded.orders.forEach((order) => Object.assign(order, { legacyMesState: "running", legacyMesStateSyncedAt: "2026-12-19T12:55:00+08:00" }));
  excluded.orders.find((order) => order.machine === "B01").machine = "B02";
  const b0102 = await open(excluded, { flag: ["B01", "B02", "B03"], cfg: { enableLegacyMesStateLabel: true } });
  for (const code of ["B01", "B02"]) {
    ok(excluded.orders.some((order) => order.machine === code) && await cardOf(b0102.page, code).count() > 0, `${code}：有單、有卡片`);
    ok(await cardOf(b0102.page, code).locator("[data-legacy-mes-state]").count() === 0, `${code}：不顯示舊 MES 小標`);
  }
  ok(await cardOf(b0102.page, "B03").locator("[data-legacy-mes-state]").count() > 0, "同時 B03 照常顯示");
  await b0102.close();

  for (const [label, extra] of [["雲端讀不到", { legacyStateFail: true }], ["雲端卡住不回", { legacyStateHang: true }], ["道次不同", { legacyStateStepShift: 1 }]]) {
    const failData = makeBackend({ at: "2026-12-19T13:00:00+08:00" });
    Object.assign(failData, extra);
    failData.orders.forEach((order) => Object.assign(order, { legacyMesState: "running", legacyMesStateSyncedAt: "2026-12-19T12:55:00+08:00" }));
    const failed = await open(failData, { flag: ["B03"], cfg: { enableLegacyMesStateLabel: true } });
    ok(await failed.page.locator("[data-legacy-mes-state]").count() === 0, `${label}：不顯示小標`);
    ok(await cardOf(failed.page, "B03").locator(".hmcall-action").count() === 4, `${label}：卡片與四顆按鈕照常`);
    await failed.close();
  }

  const mutationData = makeBackend({ at: "2026-12-19T13:00:00+08:00" });
  mutationData.orders.filter((order) => order.machine === "B03").forEach((order) => Object.assign(order, {
    legacyMesState: "running", legacyMesStateSyncedAt: "2026-12-19T12:55:00+08:00"
  }));
  const mutation = await open(mutationData, {
    flag: ["B03"], cfg: { enableLegacyMesStateLabel: true },
    patch: (source) => source.replaceAll("${machtileLegacyMesStateMarkup(order)}", "${\"\"}")
  });
  let mutationFailed = false;
  try { assert.equal(await cardOf(mutation.page, "B03").locator('[data-legacy-mes-state="running"]').count(), 2); }
  catch (error) { mutationFailed = true; console.log(`MUTATION_RED 正式 render 呼叫點移除 -> ${error.message.split("\n")[0]}`); }
  ok(mutationFailed, "正式 render 呼叫點拿掉時瀏覽器斷言會紅");
  await mutation.close();
  ok(problems.length === 0, "沒有頁面錯誤或外部連線");
} finally { await browser.close(); }
console.log(`PASS legacy MES browser: ${checks} assertions`);
