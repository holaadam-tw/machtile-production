import assert from "node:assert/strict";
import childProcess from "node:child_process";
import fs from "node:fs";

const run = (command) => childProcess.execFileSync("git", command, { encoding: "utf8" }).trim();
let base = process.env.ASSET_VERSION_BASE || "origin/pr-105-head";
try { run(["rev-parse", "--verify", base]); }
catch {
  base = run(["merge-base", "HEAD", "origin/main"]);
}

const currentHtml = fs.readFileSync(new URL("./index.html", import.meta.url), "utf8");
const deployedVersion = JSON.parse(fs.readFileSync(new URL("./version.json", import.meta.url), "utf8")).version;
const baseHtml = run(["show", `${base}:index.html`]);
const changed = new Set(run(["diff", "--name-only", base, "--"]).split(/\r?\n/).filter(Boolean));
const versionMap = (html) => new Map([...html.matchAll(/(?:src|href)=["']\.\/([^"'?]+)\?v=([^"']+)/g)].map((match) => [match[1], match[2]]));
const currentVersions = versionMap(currentHtml);
const baseVersions = versionMap(baseHtml);
const changedAssets = [...changed].filter((file) => currentVersions.has(file) && baseVersions.has(file));
const metaVersion = currentHtml.match(/<meta\s+name=["']machtile-version["']\s+content=["']([^"']+)["']/i)?.[1];
const allAssetVersions = new Set(currentVersions.values());

assert.equal(allAssetVersions.size, 1, `all index.html ?v= values must match; found: ${[...allAssetVersions].join(", ")}`);
assert.equal(metaVersion, deployedVersion, "index.html machtile-version meta must match version.json");
assert.equal([...allAssetVersions][0], deployedVersion, "all index.html ?v= values must match version.json");

// 沒有任何帶 ?v= 的資產相對 base 變動（例如只改測試的 PR）→「改了就要換版號」規則自然成立；上面三條一致性斷言仍照常檢查
if (changedAssets.length === 0) console.log(`SKIP changed-asset bump check: no versioned asset changed since ${base}`);
for (const file of changedAssets) {
  assert.notEqual(currentVersions.get(file), baseVersions.get(file), `${file} changed, so its index.html ?v= must change`);
}
console.log(`PASS asset cache versions and deployed version agree (${deployedVersion}); changed: ${changedAssets.join(", ")}`);
