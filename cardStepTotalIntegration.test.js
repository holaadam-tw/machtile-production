"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");

const app = fs.readFileSync("app.js", "utf8");
const core = fs.readFileSync("batchReportCore.js", "utf8");

test("flag off neither calls the additive RPC nor changes the rendered card path", () => {
  assert.match(app, /if \(\(config\.cardStepTotalEnabled === true \|\| config\.wrongOrderHintEnabled === true\) && typeof core\.cardStepTotal === "function"\)/);
  assert.match(app, /config\.cardStepTotalEnabled === true && Number\.isFinite\(Number\(order\?\.progressSource\?\.cardStepTotal\?\.done\)\)/);
  assert.match(app, /: Number\(order\?\.done \|\| 0\)/);
});

test("card total is display-only and syncing keeps both notes", () => {
  assert.doesNotMatch(app, /order\.done\s*=\s*(?:stepTotal|cardDone|progress\.cardStepTotal)/);
  assert.match(core, /otherDone \+ machineDone/);
  assert.match(app, /return `\$\{splitNote\}<em class="machine-progress-source" data-card-qty-overlay="syncing"/);
});
