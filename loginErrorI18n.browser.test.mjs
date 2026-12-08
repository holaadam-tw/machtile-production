import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const root = path.dirname(fileURLToPath(import.meta.url));
const moduleUrl = process.env.MACHTILE_PLAYWRIGHT_MODULE
  ? pathToFileURL(process.env.MACHTILE_PLAYWRIGHT_MODULE).href : "playwright";
const playwright = await import(moduleUrl);
const { chromium } = playwright.default || playwright;
const fakeSupabase = "https://fake-auth.test";

test("invalid_credentials is localized in zh-Hant and Vietnamese login gates", async (t) => {
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, "http://localhost");
    const relative = decodeURIComponent(url.pathname === "/" ? "/index.html" : url.pathname);
    if (relative === "/config.js") {
      res.writeHead(200, { "content-type": "text/javascript; charset=utf-8" });
      res.end(`window.MACHTILE_CONFIG={authMode:"strict",useSupabase:true,supabaseUrl:"${fakeSupabase}",supabaseAnonKey:"fixture-public",oauthEnabled:false,disableServiceWorker:true,hmcFixedStagingEnabled:false};`);
      return;
    }
    const file = path.join(root, relative);
    if (!file.startsWith(root)) { res.writeHead(403); res.end(); return; }
    try {
      const body = await readFile(file);
      const ext = path.extname(file);
      res.writeHead(200, { "content-type": ext === ".js" ? "text/javascript; charset=utf-8" : ext === ".css" ? "text/css; charset=utf-8" : "text/html; charset=utf-8" });
      res.end(body);
    } catch { res.writeHead(404); res.end("not found"); }
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const browser = await chromium.launch({ headless: true });
  t.after(() => browser.close());

  let tokenPosts = 0;
  for (const [language, expected] of [["zh-Hant", "帳號或密碼錯誤"], ["vi", "Tài khoản hoặc mật khẩu không đúng"]]) {
    const context = await browser.newContext({ serviceWorkers: "block" });
    await context.addInitScript((lang) => localStorage.setItem("machtile.language", lang), language);
    await context.route("**/*", async (route) => {
      const req = route.request();
      const url = new URL(req.url());
      if (url.origin === fakeSupabase && url.pathname === "/auth/v1/token" && req.method() === "POST") {
        tokenPosts++;
        return route.fulfill({ status: 400, contentType: "application/json", body: JSON.stringify({ error_code: "invalid_credentials", msg: "Invalid login credentials" }) });
      }
      if (url.hostname === "127.0.0.1") return route.continue();
      return route.abort();
    });
    const page = await context.newPage();
    await page.goto(`http://127.0.0.1:${server.address().port}/`, { waitUntil: "domcontentloaded" });
    const form = page.locator("[data-machtile-login-form]");
    await form.locator('[name="email"]').fill("operator");
    await form.locator('[name="password"]').fill("wrong-password");
    await form.locator('button[type="submit"]').click();
    const error = page.locator(".machtile-login-error");
    await assert.doesNotReject(() => error.waitFor({ state: "visible" }));
    assert.equal((await error.innerText()).trim(), expected);
    assert.doesNotMatch(await error.innerText(), /Invalid login credentials/i);
    await context.close();
  }
  assert.equal(tokenPosts, 2);
});

test("empty credentials, password toggle and expired session stay localized", async (t) => {
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, "http://localhost");
    const relative = decodeURIComponent(url.pathname === "/" ? "/index.html" : url.pathname);
    if (relative === "/config.js") {
      res.writeHead(200, { "content-type": "text/javascript; charset=utf-8" });
      res.end(`window.MACHTILE_CONFIG={authMode:"strict",useSupabase:true,supabaseUrl:"${fakeSupabase}",supabaseAnonKey:"fixture-public",oauthEnabled:false,disableServiceWorker:true,hmcFixedStagingEnabled:false};`);
      return;
    }
    const file = path.join(root, relative);
    if (!file.startsWith(root)) { res.writeHead(403); res.end(); return; }
    try {
      const body = await readFile(file);
      const ext = path.extname(file);
      res.writeHead(200, { "content-type": ext === ".js" ? "text/javascript; charset=utf-8" : ext === ".css" ? "text/css; charset=utf-8" : "text/html; charset=utf-8" });
      res.end(body);
    } catch { res.writeHead(404); res.end("not found"); }
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const browser = await chromium.launch({ headless: true });
  t.after(() => browser.close());

  for (const scenario of [
    { language: "zh-Hant", required: "請輸入帳號與密碼。", expired: "登入已過期，請重新登入。", show: "顯示密碼", hide: "隱藏密碼" },
    { language: "vi", required: "Vui lòng nhập tài khoản và mật khẩu.", expired: "Phiên đăng nhập đã hết hạn; vui lòng đăng nhập lại.", show: "Hiện mật khẩu", hide: "Ẩn mật khẩu" },
  ]) {
    const context = await browser.newContext({ serviceWorkers: "block" });
    await context.addInitScript((lang) => localStorage.setItem("machtile.language", lang), scenario.language);
    await context.route("**/*", (route) => new URL(route.request().url()).hostname === "127.0.0.1" ? route.continue() : route.abort());
    const page = await context.newPage();
    await page.goto(`http://127.0.0.1:${server.address().port}/`, { waitUntil: "domcontentloaded" });

    const toggle = page.locator("[data-pw-toggle]");
    assert.equal(await toggle.getAttribute("aria-label"), scenario.show);
    await toggle.click();
    assert.equal(await toggle.getAttribute("aria-label"), scenario.hide);

    const email = page.locator('[data-machtile-login-form] input[name="email"]');
    const password = page.locator('[data-machtile-login-form] input[name="password"]');
    await page.locator('[data-machtile-login-form] button[type="submit"]').click();
    assert.equal(await email.evaluate((input) => input.validationMessage), scenario.required);
    assert.equal(await email.getAttribute("required"), "");
    await email.fill("operator");
    assert.equal(await email.evaluate((input) => input.validationMessage), "");
    await page.locator('[data-machtile-login-form] button[type="submit"]').click();
    assert.equal(await password.evaluate((input) => input.validationMessage), scenario.required);
    assert.equal(await password.getAttribute("required"), "");

    await page.locator("[data-machtile-login-form] input").evaluateAll((inputs) => inputs.forEach((input) => { input.setCustomValidity(""); input.removeAttribute("required"); }));
    await email.fill("");
    await page.locator('[data-machtile-login-form] button[type="submit"]').click();
    assert.equal((await page.locator(".machtile-login-error").innerText()).trim(), scenario.required);

    await page.evaluate(() => machtileHandleUnauthorized());
    assert.equal((await page.locator(".machtile-login-error").innerText()).trim(), scenario.expired);
    if (scenario.language === "vi") {
      assert.doesNotMatch(await page.locator("#machtileLoginGate").innerText(), /\p{Script=Han}/u);
    }
    await context.close();
  }
});
