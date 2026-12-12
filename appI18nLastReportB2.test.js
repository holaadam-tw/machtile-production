const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const appSource = fs.readFileSync(path.join(__dirname, "app.js"), "utf8");
const i18n = require("./i18n.js");
const KEYS = ["common_minutes_ago", "common_hours_ago", "common_days_ago", "card_last_report_title", "order_detail_not_reported"];

test("last-report batch2 keys exist in zh-Hant and vi without Han text in Vietnamese", () => {
  for (const key of KEYS) {
    assert.ok(i18n.dictionaries["zh-Hant"][key], `${key} zh-Hant`);
    assert.ok(i18n.dictionaries.vi[key], `${key} vi`);
    assert.doesNotMatch(i18n.dictionaries.vi[key], /\p{Script=Han}/u, `${key} vi has no Han`);
  }
  const zh = JSON.parse(fs.readFileSync(path.join(__dirname, "locales/zh-Hant.json"), "utf8"));
  const vi = JSON.parse(fs.readFileSync(path.join(__dirname, "locales/vi.json"), "utf8"));
  for (const key of KEYS.filter((k) => k !== "order_detail_not_reported")) {
    assert.equal(zh[key], i18n.dictionaries["zh-Hant"][key]);
    assert.equal(vi[key].value, i18n.dictionaries.vi[key]);
    assert.equal(vi[key]._draft, true);
  }
});

test("data sentinel stays Chinese; only display sites translate the last-report text", () => {
  assert.match(appSource, /order\.lastReport === "尚未回報"/);
  assert.match(appSource, /"尚未回報": "order_detail_not_reported"/);
  assert.match(appSource, /\[\/\^\(\\d\+\) 分鐘前\$\/, "common_minutes_ago", \["n"\]\]/);
  assert.match(appSource, /\[\/\^\(\\d\+\) 小時前\$\/, "common_hours_ago", \["n"\]\]/);
  assert.match(appSource, /\[\/\^\(\\d\+\) 天前\$\/, "common_days_ago", \["n"\]\]/);
  const fn = appSource.slice(appSource.indexOf("function machtileCardFooterStatus"));
  const head = fn.slice(0, fn.indexOf("function ", 10));
  assert.match(head, /machtileDisplayText\(order\?\.lastReport \|\| machine\?\.note \|\| "尚未回報"\)/);
  assert.match(head, /card_last_report_title/);
  assert.doesNotMatch(head, /title="最後回報：/);
});
