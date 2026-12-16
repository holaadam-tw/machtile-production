const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const core = require("./historyFilterCore.js");
const i18n = require("./i18n.js");

const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const event = (n, order, at = "2026-12-15T02:00:00Z") => ({ id: uuid(n), event_kind: "production_event", event_type: "noon", work_order_id: order, event_at: at, written_at: at });

test("dates are cut at Taiwan midnight and the end date is inclusive", () => {
  assert.deepEqual(core.dateBounds("2026-12-14", "2026-12-15"), { from: "2026-12-14T00:00:00+08:00", to: "2026-12-16T00:00:00+08:00" });
  assert.equal(core.dateBounds("", "2026-12-31").to, "2027-01-01T00:00:00+08:00");
  assert.equal(core.dateBounds("", "2028-02-28").to, "2028-02-29T00:00:00+08:00");
  assert.deepEqual(core.dateBounds("2026-02-30", "x'; drop"), {});
  assert.deepEqual(core.dateBounds("0002-12-15", ""), {}, "year still being typed is not a date");
  assert.equal(core.isRangeInvalid("2026-12-15", "2026-12-14"), true);
  assert.equal(core.isRangeInvalid("2026-12-15", "2026-12-15"), false);
});

test("presets cross month and year boundaries; last7 includes today", () => {
  assert.deepEqual(core.presetRange("yesterday", "2027-01-01"), { from: "2026-12-31", to: "2026-12-31" });
  assert.deepEqual(core.presetRange("last7", "2026-12-03"), { from: "2026-11-27", to: "2026-12-03" });
  assert.equal(core.presetOf("2026-11-27", "2026-12-03", "2026-12-03"), "last7");
  assert.equal(core.presetOf("", "", "2026-12-03"), "");
});

test("work order text cannot add query parameters or act as a wildcard", () => {
  const url = new URL(`https://x.invalid/rest/v1/${core.orderSearchPath("a%_\\*&select=*#,)or(id.gt.0")}`);
  assert.deepEqual([...url.searchParams.keys()], ["select", "work_order_no", "order", "limit"]);
  assert.equal(url.searchParams.get("select"), "id,work_order_no,part_name");
  assert.equal(url.searchParams.get("work_order_no"), "ilike.%A\\%\\_\\\\_&SELECT=_#,)OR(ID.GT.0%");
  assert.equal(url.hash, "");
  assert.equal(core.normalizeOrderQuery(" ｘｘ０１ 2026 "), "XX012026");
  assert.equal(core.normalizeOrderQuery("9".repeat(99)).length, core.MAX_QUERY_LENGTH);
  assert.equal(core.matchesOrder("XX01202612", "xx*12"), false, "* is literal, not a wildcard");
});

test("only UUIDs reach the machine filter and the id lookup", () => {
  assert.deepEqual(core.basePayload({ machineId: "B01", eventKind: "" }), {});
  assert.deepEqual(core.basePayload({ machineId: uuid(1), eventKind: "system_audit" }), { event_kind: "system_audit", machine_id: uuid(1) });
  assert.deepEqual(core.orderLookupPaths(["1) or (1", null]), []);
  assert.equal(core.orderLookupPaths(Array.from({ length: 101 }, (_, i) => uuid(i))).length, 2);
});

test("no filter: asks for one extra row so exactly 300 is not reported as truncated", async () => {
  for (const [available, overLimit, shown] of [[300, false, 300], [301, true, 300]]) {
    const calls = [];
    const result = await core.fetchEvents({ order: "" }, {
      rest: async () => [], list: async (payload) => { calls.push(payload); return Array.from({ length: available }, (_, i) => event(i, uuid(9))); },
    });
    assert.deepEqual(calls, [{ limit: 301 }]);
    assert.equal(result.items.length, shown);
    assert.equal(result.overLimit, overLimit);
    assert.equal(result.scanLimited, false);
  }
});

test("few matching work orders: each is queried on the server and merged newest first", async () => {
  const payloads = [];
  const result = await core.fetchEvents({ order: "a", machineId: uuid(7), from: "2026-12-15", to: "2026-12-15" }, {
    rest: async () => [{ id: uuid(1), work_order_no: "A1" }, { id: uuid(2), work_order_no: "A2" }],
    list: async (payload) => {
      payloads.push(payload);
      return payload.work_order_id === uuid(1) ? [event(11, uuid(1), "2026-12-15T01:00:00Z")] : [event(12, uuid(2), "2026-12-15T03:00:00Z"), event(12, uuid(2), "2026-12-15T03:00:00Z")];
    },
  });
  assert.deepEqual(payloads.map((p) => p.work_order_id), [uuid(1), uuid(2)]);
  for (const p of payloads) {
    assert.equal(p.machine_id, uuid(7));
    assert.equal(p.from, "2026-12-15T00:00:00+08:00");
    assert.equal(p.to, "2026-12-16T00:00:00+08:00");
  }
  assert.deepEqual(result.items.map((item) => item.id), [uuid(12), uuid(11)]);
});

test("no matching work order: no event query is sent at all", async () => {
  const result = await core.fetchEvents({ order: "zz" }, { rest: async () => [], list: async () => assert.fail("must not query events") });
  assert.equal(result.noOrder, true);
});

test("many matching work orders: one scan, compared by number, and truncation is reported", async () => {
  for (const [available, scanLimited] of [[40, false], [500, true]]) {
    const lists = [];
    const result = await core.fetchEvents({ order: "a" }, {
      rest: async (url) => url.includes("ilike")
        ? Array.from({ length: 11 }, (_, i) => ({ id: uuid(i), work_order_no: `A${i}` }))
        : [{ id: uuid(50), work_order_no: "A50" }, { id: uuid(51), work_order_no: "B51" }],
      list: async (payload) => { lists.push(payload); return Array.from({ length: available }, (_, i) => event(i, [uuid(50), uuid(51), null, uuid(3)][i % 4])); },
    });
    assert.deepEqual(lists, [{ limit: 500 }]);
    assert.equal(result.items.length, available / 2);
    assert.ok(result.items.every((item) => [uuid(50), uuid(3)].includes(item.work_order_id)));
    assert.equal(result.scanLimited, scanLimited);
    assert.equal(result.overLimit, false);
  }
});

test("a full scan with more than 300 matches reports both limits", async () => {
  const result = await core.fetchEvents({ order: "a" }, {
    rest: async () => Array.from({ length: 11 }, (_, i) => ({ id: uuid(i), work_order_no: `A${i}` })),
    list: async () => Array.from({ length: 500 }, (_, i) => event(i, i < 400 ? uuid(i % 11) : null)),
  });
  assert.equal(result.items.length, 300);
  assert.equal(result.overLimit, true);
  assert.equal(result.scanLimited, true);
});

test("a failed lookup fails a work-order search but only costs the label otherwise", async () => {
  const boom = async () => { throw new Error("500"); };
  await assert.rejects(core.fetchEvents({ order: "a" }, { rest: boom, list: async () => [] }), /500/);
  const result = await core.fetchEvents({ order: "" }, { rest: boom, list: async () => [event(1, uuid(1))] });
  assert.equal(result.items.length, 1);
});

test("eventQuantities keeps zero, missing and not-applicable apart", () => {
  const qty = (event_type, after_data, event_kind = "production_event") => core.eventQuantities({ event_kind, event_type, after_data });
  assert.deepEqual(qty("noon", { completed_qty: 4, defect_qty: 0 }), { good: 4, bad: 0 });
  assert.deepEqual(qty("finish", { completed_qty: 0, defect_qty: 0 }), { good: 0, bad: 0 });
  assert.deepEqual(qty("noon", { completed_qty: "12", defect_qty: null }), { good: 12, bad: null });
  for (const value of [undefined, null, "", " ", "abc", true, [], {}, NaN]) {
    assert.deepEqual(qty("noon", { completed_qty: value, defect_qty: 1 }), { good: null, bad: 1 }, String(value));
  }
  assert.deepEqual(qty("noon", null), { good: null, bad: null });
  assert.equal(qty("dailyStart", { completed_qty: 0, defect_qty: 0 }), null);
  assert.deepEqual(qty("dailyStart", { completed_qty: 2, defect_qty: 0 }), { good: 2, bad: 0 });
  assert.equal(qty("abnormal_event", { severity: "high" }), null);
  assert.equal(qty("noon", { completed_qty: 4 }, "system_audit"), null);
});

test("every history text exists in Chinese and Vietnamese, in i18n.js and the locale files", () => {
  const source = fs.readFileSync(path.join(__dirname, "app.js"), "utf8") + fs.readFileSync(path.join(__dirname, "index.html"), "utf8");
  const keys = new Set([...source.matchAll(/"(history_[a-z0-9_]+)"/g)].map((match) => match[1]));
  core.PRESETS.forEach((preset) => keys.add(`history_preset_${preset}`));
  assert.ok(keys.size >= 34, `found ${keys.size}`);
  const zh = JSON.parse(fs.readFileSync(path.join(__dirname, "locales/zh-Hant.json"), "utf8"));
  const vi = JSON.parse(fs.readFileSync(path.join(__dirname, "locales/vi.json"), "utf8"));
  for (const key of keys) {
    assert.ok(i18n.dictionaries["zh-Hant"][key], `zh ${key}`);
    assert.ok(i18n.dictionaries.vi[key], `vi ${key}`);
    assert.equal(zh[key], i18n.dictionaries["zh-Hant"][key]);
    assert.equal(vi[key].value, i18n.dictionaries.vi[key]);
  }
});
