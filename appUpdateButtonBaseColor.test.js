// 新版本提示「更新」鈕（卡片預設樣式，非上方列版）不得用未定義的 CSS 變數：
// var(--primary) 未定義 → 背景透明、白字落在淡底上看不見。要用 :root 有定義的 --brand-blue。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const css = fs.readFileSync(path.join(__dirname, "styles.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const defined = new Set([...css.matchAll(/(--[\w-]+)\s*:/g)].map(m => m[1]));
const block = sel => { const m = css.match(new RegExp(sel.replace(/[.[\]]/g, "\\$&") + "\\s*\\{([^}]*)\\}")); assert.ok(m, `找不到 ${sel}`); return m[1]; };

test("更新鈕背景用 --brand-blue 且該變數有定義", () => {
  const body = block(".app-update-card button");
  assert.match(body, /background:\s*var\(--brand-blue\)/);
  assert.ok(defined.has("--brand-blue"));
  assert.doesNotMatch(body, /var\(--primary\)/);
});

test("更新卡片與已知可見處不再引用未定義變數（無備援值者）", () => {
  const bad = [...css.matchAll(/var\((--[\w-]+)\s*\)/g)].map(m => m[1]).filter(v => !defined.has(v) && v !== "--shadow-soft");
  assert.deepEqual([...new Set(bad)], []);
});

test("版本號已隨 CSS 變動而更新（避免舊快取）", () => {
  const v = JSON.parse(fs.readFileSync(path.join(__dirname, "version.json"), "utf8")).version;
  const html = fs.readFileSync(path.join(__dirname, "index.html"), "utf8");
  assert.ok(html.includes(`styles.css?v=${v}`));
});
