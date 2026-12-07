(function (root) {
  "use strict";

  const CODE_TO_KEY = Object.freeze({
    invalid_credentials: "login_invalid_credentials",
    email_not_confirmed: "login_email_not_confirmed",
    user_banned: "login_user_banned",
    over_request_rate_limit: "login_rate_limited",
  });

  const MESSAGE_TO_CODE = Object.freeze({
    "invalid login credentials": "invalid_credentials",
    "email not confirmed": "email_not_confirmed",
    "user is banned": "user_banned",
    "too many requests": "over_request_rate_limit",
    "request rate limit reached": "over_request_rate_limit",
  });

  function cleanCode(value) {
    return String(value || "").trim().toLowerCase().replace(/[^a-z0-9_-]/g, "_").slice(0, 80);
  }

  function serverMessage(payload) {
    return String(payload?.error_description || payload?.msg || payload?.message || "").trim();
  }

  function classify(payload = {}, status = 0) {
    const explicitCode = cleanCode(payload?.error_code || payload?.code);
    if (CODE_TO_KEY[explicitCode]) return { key: CODE_TO_KEY[explicitCode], code: explicitCode };
    if (Number(status) === 429) return { key: "login_rate_limited", code: explicitCode || "http_429" };

    const message = serverMessage(payload).toLowerCase();
    const matchedCode = MESSAGE_TO_CODE[message]
      || Object.keys(MESSAGE_TO_CODE).find((known) => message.includes(known));
    if (matchedCode) {
      const code = MESSAGE_TO_CODE[matchedCode] || matchedCode;
      return { key: CODE_TO_KEY[code], code };
    }

    return {
      key: "login_unknown_error",
      code: explicitCode || (Number(status) ? `http_${Number(status)}` : "unknown"),
    };
  }

  function translate(payload, status, translate) {
    const result = classify(payload, status);
    return translate(result.key, { code: result.code, status: Number(status) || 0 });
  }

  const api = { CODE_TO_KEY, classify, serverMessage, translate };
  root.MachTileAuthErrorCore = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
