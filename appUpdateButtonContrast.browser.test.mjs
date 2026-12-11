// 上方列「更新」鈕白字落在淡黃底（var(--primary) 沒定義→背景透明）：改深琥珀底後對比要 >= 4.5。
// 只載入 index.html＋styles.css（對外請求全部攔截），不啟動 app 流程。旗標關（無 is-topbar）的卡片按鈕用 --brand-blue。
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile, mkdir } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";
const root = path.dirname(fileURLToPath(import.meta.url));
const imported = await import(process.env.MACHTILE_PLAYWRIGHT_MODULE ? pathToFileURL(process.env.MACHTILE_PLAYWRIGHT_MODULE).href : "playwright");
const { chromium } = imported.default || imported;
const shots = process.env.B07_FU_SHOTS || "";
if (shots) await mkdir(shots, { recursive: true });
const mime = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8" };
const server = createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  const file = path.resolve(root, `.${decodeURIComponent(url.pathname === "/" ? "/index.html" : url.pathname)}`);
  if (!file.startsWith(root + path.sep)) { res.writeHead(403); res.end(); return; }
  try { const body = await readFile(file); res.writeHead(200, { "Content-Type": mime[path.extname(file)] || "application/octet-stream" }); res.end(body); }
  catch { res.writeHead(404); res.end(); }
});
await new Promise(r => server.listen(0, "127.0.0.1", r));
const origin = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch(process.env.MACHTILE_CHROMIUM_EXECUTABLE ? { executablePath: process.env.MACHTILE_CHROMIUM_EXECUTABLE } : {});
const lum = ([r, g, b]) => { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
const rgb = s => s.match(/[\d.]+/g).slice(0, 4).map(Number);
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
for (const width of [768, 820]) {
  const context = await browser.newContext({ viewport: { width, height: 900 }, serviceWorkers: "block" });
  await context.route("**/*", route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname === "/config.js") return route.fulfill({ contentType: "text/javascript", body: 'window.MACHTILE_CONFIG={authMode:"dev-nologin",useSupabase:false,disableServiceWorker:true};' });
    return route.continue();
  });
  const page = await context.newPage();
  await page.goto(origin + "/", { waitUntil: "domcontentloaded" });
  const read = () => page.evaluate(() => { const b = document.querySelector("#appUpdateButton"); const c = getComputedStyle(b); return { bg: c.backgroundColor, color: c.color, pill: getComputedStyle(document.querySelector("#appUpdateCard")).backgroundColor }; });
  // 旗標關：預設卡片按鈕（藍底白字）
  await page.evaluate(() => { document.querySelector("#appUpdateCard").hidden = false; });
  const off = await read();
  assert.equal(off.bg, "rgb(0, 103, 255)", `${width} 旗標關卡片按鈕改用 --brand-blue（原 --primary 未定義＝透明）`);
  assert.ok(contrast(rgb(off.color), rgb(off.bg)) >= 4.5, `${width} 旗標關白字／藍底對比要 >= 4.5`);
  // 旗標開（上方列）：深底白字
  await page.evaluate(() => { const card = document.querySelector("#appUpdateCard"); card.classList.add("is-topbar"); document.querySelector(".topbar")?.append(card); });
  const on = await read();
  const bg = rgb(on.bg), fg = rgb(on.color), pill = rgb(on.pill);
  assert.ok(bg[3] === undefined || bg[3] > 0, `${width} 按鈕背景不是透明：${on.bg}`);
  assert.ok(contrast(fg, bg) >= 4.5, `${width} 字／按鈕底對比 ${contrast(fg, bg).toFixed(2)} 要 >= 4.5`);
  assert.ok(contrast(bg, pill) >= 3, `${width} 按鈕底／淡黃底對比 ${contrast(bg, pill).toFixed(2)} 要 >= 3`);
  if (shots) await page.locator("#appUpdateCard").screenshot({ path: path.join(shots, `update-button-${width}.png`) });
  if (shots) await page.screenshot({ path: path.join(shots, `topbar-${width}.png`), clip: { x: 0, y: 0, width, height: 140 } });
  await context.close();
}
await browser.close(); server.close();
console.log("appUpdateButtonContrast browser test passed");
