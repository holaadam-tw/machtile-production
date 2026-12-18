const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const core = require("./takeoverCore.js");
const i18n = require("./i18n.js");

const migrationPath = path.join(__dirname, "docs/sql/20261218090000_takeover_stale_guard.sql");

function hiddenByAppliedClose(note, commands) {
  return commands.some((ended) => ended.tenant_id === note.tenant_id && ended.command_type === "close"
    && ended.status === "applied" && ended.applied_at > note.stopped_at
    && ended.expected_order_no === note.order_no && ended.expected_index_sn === note.index_sn
    && (!note.simulation_id || ended.expected_simulation_id === note.simulation_id));
}

test("ghost candidates are hidden while a normal stopped note remains visible", () => {
  const note = { tenant_id: "t1", source_machine: "A01", order_no: "WO-1", index_sn: 5, stopped_at: 100 };
  assert.equal(hiddenByAppliedClose(note, []), false, "normal stopped note remains listed");
  assert.equal(hiddenByAppliedClose(note, [{ tenant_id: "t1", command_type: "close", status: "applied",
    applied_at: 101, machine_code: "A01", expected_order_no: "OTHER", expected_index_sn: 1 }]), false,
  "later close on the source machine but another order must remain visible");
  assert.equal(hiddenByAppliedClose(note, [{ tenant_id: "t1", command_type: "close", status: "applied",
    applied_at: 101, machine_code: "A04", expected_order_no: "WO-1", expected_index_sn: 5 }]), true,
  "a close that ended the same operation hides the ghost");
  assert.equal(hiddenByAppliedClose(note, [{ tenant_id: "t1", command_type: "close", status: "rejected",
    applied_at: 101, machine_code: "A01", expected_order_no: "WO-1", expected_index_sn: 5 }]), false,
  "a rejected close cannot hide a valid candidate");
});

test("candidate migration does not use machine identity to hide another order", () => {
  const sql = fs.readFileSync(migrationPath, "utf8");
  assert.match(sql, /not exists\s*\(\s*select 1 from public\.station_commands ended/si);
  assert.match(sql, /ended\.command_type\s*=\s*'close'/i);
  assert.match(sql, /ended\.status\s*=\s*'applied'/i);
  assert.match(sql, /ended\.applied_at\s*>\s*n\.stopped_at/i);
  assert.doesNotMatch(sql, /ended\.machine_code\s*=\s*n\.source_machine/i);
});

test("candidate migration hides a stop when another close ended the same operation", () => {
  const sql = fs.readFileSync(migrationPath, "utf8");
  assert.match(sql, /ended\.expected_order_no\s*=\s*n\.order_no/i);
  assert.match(sql, /ended\.expected_index_sn\s*=\s*n\.index_sn/i);
  assert.match(sql, /ended\.expected_simulation_id/i);
  assert.match(sql, /ended\.tenant_id\s*=\s*n\.tenant_id/i);
});

test("candidate migration keeps STALE notes and invalidates only REVOKED takeover rejects", () => {
  const sql = fs.readFileSync(migrationPath, "utf8");
  assert.match(sql, /n\.status\s*=\s*'stopped'/i);
  assert.match(sql, /p_status\s*=\s*'rejected'[\s\S]*p_reject_code\s*=\s*'REVOKED'/i);
  assert.doesNotMatch(sql, /p_reject_code\s+in\s*\([^)]*'STALE'/i);
  assert.match(sql, /update public\.station_stop_notes[\s\S]*set status\s*=\s*'revoked'/i);
  assert.match(sql, /where id\s*=\s*c\.stop_note_id[\s\S]*status\s*=\s*'stopped'/i);
});

test("STALE, REVOKED and NOT_ALLOWED have Chinese and Vietnamese operator text", () => {
  for (const language of ["zh-Hant", "vi"]) {
    i18n.setLanguage(language);
    for (const code of ["STALE", "REVOKED", "NOT_ALLOWED"])
      assert.notEqual(i18n.t(`takeover_reject_${code.toLowerCase()}`), `takeover_reject_${code.toLowerCase()}`);
  }
  i18n.setLanguage("zh-Hant");
  assert.match(i18n.t("takeover_reject_not_allowed"), /不允許/);
  assert.doesNotMatch(i18n.t("takeover_reject_not_allowed"), /生管.*收回/);
});

test("known code translation wins; unknown reject_message is a 120-character fallback", () => {
  const view = { phase: "rejected", code: "STALE", rejectMessage: "這筆停工單已失效（原機台已關站）。" };
  assert.equal(core.resultText(view, i18n.t), i18n.t("takeover_reject_stale"));
  assert.equal(core.resultText({ phase: "rejected", code: "NEW_CODE", rejectMessage: "x".repeat(150) }, i18n.t), "x".repeat(120));
});

test("APP carries reject_message at submit, realtime and polling takeover call sites", () => {
  const app = fs.readFileSync(require.resolve("./app.js"), "utf8");
  const calls = app.match(/machtileStationCmdAttachRejectMessage\(view,\s*row,\s*(?:commandType|current\.commandType)\);/g) || [];
  assert.equal(calls.length, 3);
  assert.doesNotMatch(app, /if\s*\(false\)[^\n]*machtileStationCmdAttachRejectMessage/);
  assert.match(app, /function machtileStationCmdAttachRejectMessage[\s\S]*\.slice\(0,\s*120\)/);
  assert.match(app, /resultText\(view,\s*machtileTranslate\)/);
});

test("SQL safety contract has delimiters, timeouts, locks, row checks, audit and rollback transaction", () => {
  const sql = fs.readFileSync(migrationPath, "utf8");
  const rollback = fs.readFileSync(migrationPath.replace(/\.sql$/, ".rollback.sql"), "utf8");
  assert.equal((sql.match(/end \$function\$;/g) || []).length, 2);
  assert.match(sql, /set local lock_timeout\s*=\s*'5s'/i);
  assert.match(sql, /set local statement_timeout/i);
  assert.match(sql, /select \* into n[\s\S]*for update[\s\S]*update public\.station_stop_notes/i);
  assert.match(sql, /get diagnostics v_rows\s*=\s*row_count/i);
  assert.match(sql, /station_command\.takeover_stop_note_revoked/);
  assert.match(rollback, /^begin;[\s\S]*commit;\s*$/m);
});
