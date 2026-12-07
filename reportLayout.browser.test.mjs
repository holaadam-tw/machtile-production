import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { pathToFileURL } from "node:url";

const moduleSpecifier = process.env.MACHTILE_PLAYWRIGHT_MODULE
  ? pathToFileURL(process.env.MACHTILE_PLAYWRIGHT_MODULE).href
  : "playwright";
const { chromium } = await import(moduleSpecifier);

const mutation = /@media \(max-width: 840px\)\s*\{\s*\.report-layout\s*\{\s*grid-template-columns:\s*minmax\(0, 1fr\);\s*\}\s*\}/;
let css = await readFile(new URL("./styles.css", import.meta.url), "utf8");
if (process.env.MACHTILE_MUTATE_REPORT_LAYOUT === "1") {
  assert.match(css, mutation, "mutation target must exist");
  css = css.replace(mutation, "");
}

const labels = {
  zh: ["機台 A04", "工單 WO-C004", "良品數量", "送出報工"],
  vi: ["Máy A04", "Lệnh sản xuất WO-C004", "Số lượng đạt", "Gửi báo cáo sản xuất"],
};

function markup(language) {
  const [machine, order, quantity, submit] = labels[language];
  return `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1">
    <div class="sheet report-sheet is-open">
      <section class="sheet-panel report-panel">
        <header class="sheet-header"><h2>${submit}</h2></header>
        <div class="report-layout">
          <aside class="report-machine-card"><div class="machine-line"><strong>${machine}</strong></div><div class="report-job"><strong>${order}</strong></div></aside>
          <form class="report-form"><div class="report-type-tabs"><button type="button">${submit}</button><button type="button">${quantity}</button><button type="button">${order}</button></div><label><span class="field-label">${quantity}</span><input value="12345"></label><div class="report-actions"><button type="button">${submit}</button></div></form>
        </div>
      </section>
    </div>`;
}

test("tablet report form stays inside the viewport and desktop layout is unchanged", async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    for (const language of ["zh", "vi"]) {
      for (const width of [768, 820, 912, 1024]) {
        await page.setViewportSize({ width, height: Math.round(width * 4 / 3) });
        await page.setContent(markup(language));
        await page.addStyleTag({ content: css });
        const measurement = await page.locator(".report-layout").evaluate((layout) => {
          const form = layout.querySelector(".report-form");
          const rect = form.getBoundingClientRect();
          return {
            columns: getComputedStyle(layout).gridTemplateColumns.split(" ").filter(Boolean).length,
            right: rect.right,
            viewport: window.innerWidth,
          };
        });
        assert.ok(measurement.right <= measurement.viewport + 0.5, `${language} ${width}px form right ${measurement.right} must be within viewport ${measurement.viewport}`);
        assert.equal(measurement.columns, width <= 840 ? 1 : 2, `${language} ${width}px column count`);
      }
    }
  } finally {
    await browser.close();
  }
});
