// L-183：不良原因分「已加工／未加工」、「其他」可自己填。真 config.js＋有狀態假後端。
import assert from "node:assert/strict";
import { launch, makeBackend, open, openReportPage, problems, rowOf, sendAll, sheet } from "./hmcAllOrdersFixture.mjs";
const W = (n) => `DEMO-2612-${String(n).padStart(4, "0")}`;
const ASSEMBLY = ["漏油", "壓力不足／保壓不良", "作動不順／卡住", "異音", "組裝錯誤（漏裝、裝反）"];
const ALL = ["尺寸不良", "外觀", "刀具崩", "試刀", "材料不良", "前一站做壞", "其他", ...ASSEMBLY];
const shape = (select) => select.evaluate((s) => [...s.children].map((c) => (c.tagName === "OPTGROUP" ? [c.label, ...[...c.children].map((o) => o.value)] : c.value)));
const browser = await launch();
let pass = 0; const failed = [];
async function t(name, reasons, options, fn) {
  problems.length = 0; const be = makeBackend({ at: "2026-12-17T16:50:00+08:00" }); be.reasons = reasons; const s = await open(be, { ...options, cfg: { reportDefectKindsEnabled: false } });   // 這支驗舊的一格；兩格的同一組題在 defectKinds.browser.test.mjs
  try { await openReportPage(s.page); await fn(s.page, be, rowOf(s.page, W(101))); assert.deepEqual(problems, []); pass += 1; console.log(`PASS ${name}`); }
  catch (error) { failed.push(name); console.log(`FAIL ${name}\n  ${error.stack}`); } finally { await s.close(); }
}
const bad = async (row) => { await row.locator("[data-hmcall-bad-toggle]").click(); await row.locator("[data-hmcall-total]").fill("108"); await row.locator("[data-hmcall-bad]").fill("2"); };
const note = (row) => row.locator("[data-hmcall-reason-note]");
const status = (row) => row.locator("[data-hmcall-status]").innerText();
const canSend = (page) => sheet(page).locator("[data-hmcall-submit]").isEnabled();

await t("a 加工機台分兩組，組裝測試用的原因不出現", ALL, {}, async (page, be, row) => {
  await bad(row); assert.deepEqual(await shape(row.locator("[data-hmcall-reason]")), ["", ["已加工（這台做壞的）", "尺寸不良", "外觀", "刀具崩", "試刀"], ["未加工（來的時候就壞）", "材料不良", "前一站做壞"], "其他"]);
});
await t("b 工廠還沒開「前一站做壞」就不出現；工廠新加、不認得的原因照樣列出", ["尺寸不良", "材料不良", "新原因", "其他"], {}, async (page, be, row) => {
  await bad(row); assert.deepEqual(await shape(row.locator("[data-hmcall-reason]")), ["", ["已加工（這台做壞的）", "尺寸不良"], ["未加工（來的時候就壞）", "材料不良"], "新原因", "其他"]);
});
await t("c 其他：沒寫、只打空白都不能送；寫了才送，字有帶到", ALL, {}, async (page, be, row) => {
  await bad(row); assert.equal(await note(row).count(), 0); await row.locator("[data-hmcall-reason]").selectOption("其他");
  assert.match(await status(row), /請寫原因/); assert.equal(await canSend(page), false); await note(row).fill("   "); assert.equal(await canSend(page), false);
  await note(row).fill("夾具壓傷"); assert.equal(await canSend(page), true); await sendAll(page);
  assert.deepEqual(be.finals().map((c) => [c.p_good_qty, c.p_fail_qty, c.p_fail_reason_code, c.p_report_note]), [[10, 2, "其他", "夾具壓傷"]]);
});
await t("d 寫完改選別的原因：填寫欄收起、寫的字不跟著送", ALL, {}, async (page, be, row) => {
  await bad(row); await row.locator("[data-hmcall-reason]").selectOption("其他"); await note(row).fill("寫錯了"); await row.locator("[data-hmcall-reason]").selectOption("前一站做壞");
  assert.equal(await note(row).count(), 0); await sendAll(page); const [c] = be.finals(); assert.equal(c.p_fail_reason_code, "前一站做壞"); assert.equal(c.p_report_note ?? "", "");
});
await t("e 收起不良：原因和寫的字都清掉", ALL, {}, async (page, be, row) => {
  await bad(row); await row.locator("[data-hmcall-reason]").selectOption("其他"); await note(row).fill("不該送"); await row.locator("[data-hmcall-bad-toggle]").click();
  await sendAll(page); const [c] = be.finals(); assert.deepEqual([c.p_good_qty, c.p_fail_qty, c.p_fail_reason_code ?? null, c.p_report_note ?? ""], [12, 0, null, ""]);
});
await t("f 打字時不重畫（游標不跳）；別張單不受影響", ALL, {}, async (page, be, row) => {
  await bad(row); await row.locator("[data-hmcall-reason]").selectOption("其他"); await note(row).click(); await page.keyboard.type("abc def"); assert.equal(await note(row).inputValue(), "abc def");
  assert.equal(await rowOf(page, W(102)).locator("[data-hmcall-reason-note]").count(), 0);
});
await t("g 越南文有字、不漏代號", ALL, { lang: "vi" }, async (page, be, row) => {
  await bad(row); const got = await shape(row.locator("[data-hmcall-reason]")); assert.match(got[1][0], /gia công/); await row.locator("[data-hmcall-reason]").selectOption("其他"); assert.doesNotMatch(await status(row), /fail_reason|請/);
});
await t("h 組裝、測試機台仍看得到漏油那幾個；加工機台不會", ALL, {}, async (page) => {
  const has = (code) => page.evaluate(([list, c]) => machtileFailReasonOptionsHtml(list, "", "x", c).includes("漏油"), [ALL, code]);
  for (const c of ["G01", "H01", "F01"]) assert.equal(await has(c), true, c); for (const c of ["A01", "A05", "B01", "B07", "C05"]) assert.equal(await has(c), false, c);
});
await browser.close();
console.log(`${failed.length ? "FAILED" : "DEFECT_REASONS_OK"} ${pass} 過／${failed.length} 失敗`); process.exit(failed.length ? 1 : 0);
