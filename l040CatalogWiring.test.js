const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const appSource = fs.readFileSync(path.join(__dirname, "app.js"), "utf8");

function functionSource(name) {
  const start = appSource.search(new RegExp(`function\\s+${name}\\s*\\(`));
  assert.notEqual(start, -1, `${name} must exist`);
  const rest = appSource.slice(start);
  const next = rest.slice(1).search(/\n(?:async\s+)?function\s+\w+\s*\(/);
  return next === -1 ? rest : rest.slice(0, next + 1);
}

test("machine catalog snapshot reads only non-empty machine masters", () => {
  const source = functionSource("machtileMachineCatalogSnapshot");
  assert.match(source, /Array\.isArray\(state\.machineMasters\)/);
  assert.match(source, /state\.machineMasters\.length\s*\?\s*state\.machineMasters\s*:\s*null/);
  assert.doesNotMatch(source, /state\.machines/);
});

test("batch report passes the machine catalog snapshot as groupFor third argument", () => {
  const source = functionSource("machtileBatchGroupFor");
  assert.match(source, /\.groupFor\(\s*key\s*,\s*codes\s*,\s*machtileMachineCatalogSnapshot\(\)\s*\)/s);
});

test("TV wall passes the machine catalog snapshot to buildModel", () => {
  const source = functionSource("machtileTvBuildModel");
  assert.match(source, /\.buildModel\(\s*\{[\s\S]*?machineCatalog\s*:\s*machtileMachineCatalogSnapshot\(\)/);
});
