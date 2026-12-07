const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const appSource = fs.readFileSync(path.join(__dirname, "app.js"), "utf8");
const i18n = require("./i18n.js");

function functionSource(name) {
  const start = appSource.search(new RegExp(`(?:async\\s+)?function\\s+${name}\\s*\\(`));
  assert.notEqual(start, -1, `${name} must exist`);
  const rest = appSource.slice(start);
  const next = rest.slice(1).search(/\n(?:async\s+)?function\s+\w+\s*\(/);
  return next === -1 ? rest : rest.slice(0, next + 1);
}

test("operator login and newly added C-line feedback do not render hard-coded Chinese", () => {
  const names = [
    "machtileRenderLoginGate",
    "machtileDataRefreshRun",
    "machtileDataRefreshRenderStamp",
  ];
  const allow = [
    // data-i18n fallback is replaced immediately by machtileTranslate; it is kept for no-script/source readability.
    { text: "重新整理", reason: "data-i18n fallback inside machtileDataRefreshEnsureTopbarUi" },
  ];
  const offenders = [];
  for (const name of names) {
    const source = functionSource(name).replace(/^\s*\/\/.*$/gm, "");
    for (const [index, line] of source.split(/\r?\n/).entries()) {
      const code = line.replace(/\/\/.*$/, "");
      if (/\p{Script=Han}/u.test(code) && !allow.some((item) => code.includes(item.text))) {
        offenders.push(`${name}:${index + 1}: ${code.trim()}`);
      }
    }
  }
  assert.deepEqual(offenders, [], `hard-coded operator Chinese:\n${offenders.join("\n")}`);
  assert.match(appSource, /machtileStationReportBusyFeedback\s*=\s*\(\)\s*=>\s*showToast\(machtileTranslate\("station_report_busy_feedback"\)\)/);
});

test("Vietnamese locale has no Chinese except the intentional language-name option", () => {
  const vi = JSON.parse(fs.readFileSync(path.join(__dirname, "locales/vi.json"), "utf8"));
  const offenders = Object.entries(vi)
    .filter(([key, entry]) => key !== "language_zh_hant" && /\p{Script=Han}/u.test(entry.value))
    .map(([key]) => key);
  assert.deepEqual(offenders, []);
});

test("operator report reject codes always resolve to translated plain-language keys", () => {
  const core = require("./stationReportCore.js");
  const codes = new Set([...core.HARD_REJECTS, ...core.SOFT_REJECTS, "REPORTED_BASELINE_CHANGED", "ZERO_REPORTED"]);
  for (const code of codes) {
    if (code === "REPORTED_BASELINE_CHANGED") {
      assert.equal(typeof i18n.dictionaries.vi.reported_baseline_changed, "string");
      continue;
    }
    const key = core.operatorMessageKey(code, core.SOFT_REJECTS.includes(code));
    assert.equal(typeof i18n.dictionaries["zh-Hant"][key], "string", `${code} zh-Hant -> ${key}`);
    assert.equal(typeof i18n.dictionaries.vi[key], "string", `${code} vi -> ${key}`);
    assert.doesNotMatch(i18n.dictionaries.vi[key], /\p{Script=Han}/u, `${code} Vietnamese`);
  }
});
