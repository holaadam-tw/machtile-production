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

function stripLineComment(line) {
  let quote = "";
  let escaped = false;
  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (quote && char === "\\") {
      escaped = true;
      continue;
    }
    if (quote) {
      if (char === quote) quote = "";
      continue;
    }
    if (char === '"' || char === "'" || char === "`") {
      quote = char;
      continue;
    }
    if (char === "/" && line[index + 1] === "/") return line.slice(0, index);
  }
  return line;
}

test("line-comment stripping preserves URL strings so later Chinese is detected", () => {
  const source = 'const message = "https://example.com/path" + "登入失敗"; // comment';
  const code = stripLineComment(source);
  assert.match(code, /https:\/\/example\.com\/path/);
  assert.match(code, /\p{Script=Han}/u);
  assert.doesNotMatch(code, /comment/);
});

test("login HTTP failures use the localized auth error mapper without exposing server text", () => {
  const source = functionSource("machtileLogin");
  assert.match(source, /MachTileAuthErrorCore\??\.translate\(payload, response\.status, machtileTranslate\) \?\? machtileTranslate\("login_failed"\)/);
  assert.doesNotMatch(source, /throw new Error\(payload\.(?:error_description|msg|message)/);
});

test("operator login and newly added C-line feedback do not render hard-coded Chinese", () => {
  const names = [
    "machtileEnforceCentralAccess",
    "machtilePasswordField",
    "machtileLogin",
    "machtileRenderOauthProgress",
    "machtileRenderOauthHandedOff",
    "machtileRenderOauthWaiting",
    "machtileBeginOauthSignIn",
    "machtileTryOauthSignIn",
    "machtileRenderLoginGate",
    "machtileEnsureSessionBadge",
    "machtileDataRefreshRun",
    "machtileDataRefreshRenderStamp",
  ];
  const allow = [
    // data-i18n fallback is replaced immediately by machtileTranslate; it is kept for no-script/source readability.
    { text: "重新整理", reason: "data-i18n fallback inside machtileDataRefreshEnsureTopbarUi" },
    // PWA install is not a login/session action; it shares the compact account-menu container only.
    { text: "安裝 App", reason: "PWA install button is outside this login i18n task" },
  ];
  const offenders = [];
  for (const name of names) {
    const source = functionSource(name).replace(/^\s*\/\/.*$/gm, "");
    for (const [index, line] of source.split(/\r?\n/).entries()) {
      const code = stripLineComment(line);
      if (/\p{Script=Han}/u.test(code) && !allow.some((item) => code.includes(item.text))) {
        offenders.push(`${name}:${index + 1}: ${code.trim()}`);
      }
    }
  }
  assert.deepEqual(offenders, [], `hard-coded operator Chinese:\n${offenders.join("\n")}`);
  assert.match(appSource, /machtileStationReportBusyFeedback\s*=\s*\(\)\s*=>\s*showToast\(machtileTranslate\("station_report_busy_feedback"\)\)/);
});

test("password toggle and login/session boundary contain no hard-coded Chinese UI copy", () => {
  const boundary = [
    appSource.slice(
      appSource.indexOf("function machtileEnforceCentralAccess"),
      appSource.indexOf("const machtileStrictErrorMessages"),
    ),
    appSource.slice(
      appSource.indexOf("function machtileEnsureSessionBadge"),
      appSource.indexOf("// the topbar carried hardcoded prototype branding"),
    ),
  ].join("\n");
  const offenders = boundary.split(/\r?\n/)
    .map(stripLineComment)
    .filter((line) => /\p{Script=Han}/u.test(line) && !line.includes("安裝 App"));
  assert.deepEqual(offenders, [], `hard-coded login/session Chinese:\n${offenders.join("\n")}`);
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
