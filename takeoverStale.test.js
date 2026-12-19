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
    && note.part_no && ended.expected_part_no && ended.expected_part_no === note.part_no
    && note.simulation_id && ended.expected_simulation_id && ended.expected_simulation_id === note.simulation_id);
}

test("only a certainly identical operation is hidden", () => {
  const note = { tenant_id: "t1", order_no: "WO-1", index_sn: 5, part_no: "P-1", simulation_id: "S-1", stopped_at: 100 };
  const close = { tenant_id: "t1", command_type: "close", status: "applied", applied_at: 101,
    expected_order_no: "WO-1", expected_index_sn: 5, expected_part_no: "P-1", expected_simulation_id: "S-1" };
  assert.equal(hiddenByAppliedClose(note, [close]), true);
  assert.equal(hiddenByAppliedClose(note, [{ ...close, tenant_id: "t2" }]), false);
  assert.equal(hiddenByAppliedClose(note, [{ ...close, expected_order_no: "OTHER" }]), false);
  assert.equal(hiddenByAppliedClose(note, [{ ...close, expected_index_sn: 6 }]), false);
  assert.equal(hiddenByAppliedClose(note, [{ ...close, status: "rejected" }]), false);
});

test("same order and step remain visible when part differs or either identity is empty", () => {
  const note = { tenant_id: "t1", order_no: "WO-1", index_sn: 5, part_no: "P-1", simulation_id: "S-1", stopped_at: 100 };
  const close = { tenant_id: "t1", command_type: "close", status: "applied", applied_at: 101,
    expected_order_no: "WO-1", expected_index_sn: 5, expected_part_no: "P-2", expected_simulation_id: "S-1" };
  assert.equal(hiddenByAppliedClose(note, [close]), false, "different part must not hide");
  assert.equal(hiddenByAppliedClose({ ...note, part_no: "" }, [{ ...close, expected_part_no: "P-1" }]), false);
  assert.equal(hiddenByAppliedClose({ ...note, simulation_id: "" }, [{ ...close, expected_part_no: "P-1" }]), false);
  assert.equal(hiddenByAppliedClose(note, [{ ...close, expected_part_no: "P-1", expected_simulation_id: "" }]), false);
});

test("candidate SQL uses tenant, part and two non-empty simulation ids", () => {
  const sql = fs.readFileSync(migrationPath, "utf8");
  assert.match(sql, /ended\.tenant_id=n\.tenant_id/i);
  assert.match(sql, /c\.tenant_id=n\.tenant_id/i);
  assert.match(sql, /origin\.tenant_id=n\.tenant_id/i);
  assert.match(sql, /ended\.expected_part_no[\s\S]*n\.part_no[\s\S]*btrim\(ended\.expected_part_no\)=btrim\(n\.part_no\)/i);
  assert.match(sql, /nullif\(btrim\(ended\.expected_simulation_id\),''\) is not null/i);
  assert.doesNotMatch(sql, /ended\.machine_code\s*=\s*n\.source_machine/i);
});

test("REVOKED rejection only records rejected and never mutates the stop note", () => {
  const sql = fs.readFileSync(migrationPath, "utf8");
  assert.match(sql, /reject_code=case when p_status='rejected' then p_reject_code end/i);
  assert.doesNotMatch(sql, /p_reject_code\s*=\s*'REVOKED'/i);
  assert.doesNotMatch(sql, /set status\s*=\s*'revoked'/i);
  assert.doesNotMatch(sql, /takeover_stop_note_revoked/i);
});

test("localized takeover codes and missing-key behavior are stable", () => {
  for (const language of ["zh-Hant", "vi"]) {
    i18n.setLanguage(language);
    for (const code of ["STALE", "REVOKED", "TAKEOVER_NOT_ALLOWED"])
      assert.notEqual(i18n.t(`takeover_reject_${code.toLowerCase()}`), `takeover_reject_${code.toLowerCase()}`);
  }
  i18n.setLanguage("zh-Hant");
  assert.equal(i18n.t("takeover_reject_takeover_not_allowed"), "這張停工單不允許別台接手");
  assert.equal(i18n.t("takeover_intentionally_missing_key"), "takeover_intentionally_missing_key");
});

test("known translation wins and only takeover factory rejection is truncated", () => {
  assert.equal(core.resultText({ phase: "rejected", code: "STALE", rejectMessage: "factory" }, i18n.t), i18n.t("takeover_reject_stale"));
  assert.equal(core.resultText({ phase: "rejected", code: "NEW_CODE", rejectMessage: "x".repeat(150) }, i18n.t), "x".repeat(120));
  const app = fs.readFileSync(require.resolve("./app.js"), "utf8");
  const calls = app.match(/machtileStationCmdAttachRejectMessage\(view,\s*row,\s*(?:commandType|current\.commandType)\);/g) || [];
  assert.equal(calls.length, 3);
  assert.match(app, /function machtileStationCmdAttachRejectMessage[\s\S]*\["start", "takeover"\]\.includes\(commandType\)[\s\S]*\.slice\(0,\s*120\)/);
  assert.match(app, /resultText\(view,\s*machtileTranslate\)/);
});

test("SQL safety contract has delimiters, timeouts, drift gate and rollback warning", () => {
  const sql = fs.readFileSync(migrationPath, "utf8");
  const rollback = fs.readFileSync(migrationPath.replace(/\.sql$/, ".rollback.sql"), "utf8");
  assert.equal((sql.match(/end \$function\$;/g) || []).length, 2);
  assert.match(sql, /set local lock_timeout\s*=\s*'5s'/i);
  assert.match(sql, /set local statement_timeout/i);
  assert.match(sql, /v_expected constant text := 'TODO_FILL_BEFORE_APPLY'/i);
  assert.match(sql, /if v_expected = 'TODO_FILL_BEFORE_APPLY'[\s\S]*raise exception/i);
  assert.match(sql, /md5\(pg_get_functiondef\(/i);
  assert.match(rollback, /only restores function definitions; it does not restore data/i);
  assert.match(rollback, /^--[\s\S]*begin;[\s\S]*commit;\s*$/m);
});
