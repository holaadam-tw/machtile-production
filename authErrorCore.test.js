const test = require("node:test");
const assert = require("node:assert/strict");
const core = require("./authErrorCore.js");
const i18n = require("./i18n.js");

const cases = [
  [{ error_code: "invalid_credentials", msg: "Invalid login credentials" }, 400, "login_invalid_credentials"],
  [{ code: "email_not_confirmed" }, 400, "login_email_not_confirmed"],
  [{ error_code: "user_banned" }, 400, "login_user_banned"],
  [{ code: "over_request_rate_limit" }, 400, "login_rate_limited"],
  [{ code: "new_rate_code", msg: "unrelated" }, 429, "login_rate_limited"],
  [{ msg: "Invalid login credentials" }, 400, "login_invalid_credentials"],
];

test("auth errors map by code, then status, then known English message", () => {
  for (const [payload, status, key] of cases) assert.equal(core.classify(payload, status).key, key);
  assert.equal(core.classify({ error_code: "user_banned", msg: "Invalid login credentials" }, 400).key, "login_user_banned");
  assert.equal(core.classify({ error_code: "future_code", msg: "Invalid login credentials" }, 400).key, "login_invalid_credentials");
});

test("unknown errors use a sanitized generic code and never expose the server message", () => {
  const payload = { error_code: "Future Code!", msg: "Internal English details" };
  const classified = core.classify(payload, 418);
  assert.deepEqual(classified, { key: "login_unknown_error", code: "future_code_" });
  for (const language of ["zh-Hant", "vi"]) {
    i18n.setLanguage(language);
    const text = core.translate(payload, 418, i18n.t);
    assert.match(text, /future_code_/);
    assert.doesNotMatch(text, /Internal English details|Invalid login credentials/i);
  }
});

test("known errors render localized text in both supported languages", () => {
  const payload = { error_code: "invalid_credentials", msg: "Invalid login credentials" };
  const expected = { "zh-Hant": "帳號或密碼錯誤", vi: "Tài khoản hoặc mật khẩu không đúng" };
  for (const [language, localized] of Object.entries(expected)) {
    i18n.setLanguage(language);
    const text = core.translate(payload, 400, i18n.t);
    assert.equal(text, localized);
    assert.doesNotMatch(text, /Invalid login credentials/i);
  }
});
