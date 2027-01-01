// B01／B02 全部掛單畫面的瀏覽器測試共用假後端（有狀態；真 config.js 只換連線目標與旗標）。
// 全部請求都被攔截；單號、人名都是編的。料號取自本 repo config.js 既有的 hmcPalletMap。
import childProcess from "node:child_process"; import fs from "node:fs"; import path from "node:path"; import { fileURLToPath, pathToFileURL } from "node:url";
export const appDir = path.dirname(fileURLToPath(import.meta.url));
const FAKE = "https://qa-fake-supabase.test", T = "11111111-1111-4111-8111-111111111111", ALL = ["A01", "B01", "B02", "B03", "B04", "B05", "B06", "B07"];
const ORIGIN = "https://app.machtile.com";
// Owner 建議值；正式 config.js 要等截圖確認後才套用。
export const SUGGESTED_HMC_DAILY_START_MACHINES = ["B01", "B02"];
export const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
export const pid = (o) => id(300 + o.n);
export const user = { id: id(901), name: "展示作業員", legacy_user_id: "QA-0001" };
const types = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json" };
const b64 = (v) => Buffer.from(JSON.stringify(v)).toString("base64url");
const row = (machine, wo, partNo, part, sn, process, planned, reported, status, extra = {}) => ({ machine, wo, partNo, part, sn, process, planned, reported, fail: 0, status, ...extra });
const H = (hours) => ({ hoursAgo: hours });
// 六盤、8 張掛單：6 張開工中（含一張超量、一張兩盤共用）、1 張停工中、1 張還沒開工
const seed = () => [
  row("B01", "DEMO-2612-0101", "BG-03-01", "BG-03本體", 2, "臥式加工", 200, 96, "running", H(2)),
  row("B01", "DEMO-2612-0102", "SF-03-01", "SF-03本體", 1, "臥式加工", 135, 42, "running", H(3)),
  row("B01", "DEMO-2612-0103", "CPDG-06-01", "CPDG-06本體", 2, "臥式加工", 300, 120, "running", H(4)),
  row("B01", "DEMO-2612-0104", "DSHG-04-01", "DSHG-04中座體(小流量)", 1, "臥式加工", 150, 158, "running", H(20)),
  row("B01", "DEMO-2612-0105", "HCG-06-01", "HCG-06本體", 3, "臥式加工", 90, 30, "running", H(5)),
  row("B01", "DEMO-2612-0106", "AR16-R01-01", "AR16/AR22泵浦本體", 1, "臥式加工", 60, 12, "paused", H(30)),
  row("B01", "DEMO-2612-0107", "MPW-01-01", "MPW-01本體", 1, "臥式加工", 500, 0, "pending", { started: null }),
  row("B01", "DEMO-2612-0108", "MCA-06-01", "MCA-06本體", 2, "臥式加工", 80, 20, "running", H(6)),
  row("B03", "DEMO-2612-0301", "QA-B03-1", "展示件甲", 1, "銑床加工", 100, 10, "running", H(2)),
  row("B03", "DEMO-2612-0302", "QA-B03-2", "展示件乙", 1, "銑床加工", 100, 20, "running", H(6)),
  row("B04", "DEMO-2612-0401", "QA-B04-1", "展示件丁", 1, "銑床加工", 100, 10, "running", H(2)),
  row("B05", "DEMO-2612-0501", "QA-B05-1", "展示件戊", 1, "銑床加工", 100, 10, "running", H(2)),
  row("B06", "DEMO-2612-0601", "QA-B06-1", "展示件己", 1, "銑床加工", 100, 10, "running", H(2)),
  row("B07", "DEMO-2612-0701", "QA-B07-1", "展示件庚", 1, "銑床加工", 100, 10, "running", H(2)),
  row("A01", "DEMO-2612-0901", "QA-A01-1", "展示件丙", 2, "車床加工", 400, 150, "running", H(2)),
];
const poolSeed = () => [
  { wo: "DEMO-2612-0201", partNo: "SKF-03-01", part: "SKF-03本體", sn: 1, qty: 240, due: "2026-12-24" },
  { wo: "DEMO-2612-0202", partNo: "HG-06-01", part: "HG-06本體", sn: 2, qty: 160, due: "2026-12-28" },
  { wo: "DEMO-2612-0202", partNo: "HG-06-01", part: "HG-06本體", sn: 3, qty: 160, due: "2026-12-28" },
  { wo: "DEMO-2612-0203", partNo: "THF-06-01", part: "THF-06本體", sn: 1, qty: 75, due: "2027-01-08" },
  { wo: "DEMO-2612-0204", partNo: "BG-06-01", part: "BG-06本體", sn: 1, qty: 320, due: "2027-01-15" },
];

// opts.at＝畫面上的時間（ISO，台灣時間）；假後端用同一個時鐘
// factory＝{ lagMs }：開／停工指令照正式時序——送出先回 pending，過 lagMs 後（App 輪詢時）工廠才套用；
// 同一台還有 pending／claimed 就回 400 MACHINE_COMMAND_IN_FLIGHT（正式 uq_station_commands_inflight_machine）。沒給＝舊行為（送出就套用）
export function makeBackend({ at = "2026-12-17T08:10:00+08:00", role = "operator", day = {}, reasons = ["尺寸不良", "其他"], noOrderQty = 0, factory = null } = {}) {
  const shift = { ms: Date.parse(at) - Date.now() };
  const clock = () => Date.now() + shift.ms, now = () => new Date(clock()).toISOString(), ago = (h) => new Date(clock() - h * 3600000).toISOString();
  let n = 0;
  const orders = seed().map((o) => ({ n: (n += 1), off: false, mii: `MII-${n}`, sim: `SIM-${n}`, started: o.started === null ? null : ago(26), lastReport: o.reported ? ago(o.hoursAgo) : null, ...o, ...(o.started === null ? { started: null } : {}) }));
  const pool = poolSeed().map((p, i) => ({ source_key: `DEMO-KEY-${i + 1}`, work_order_no: p.wo, process_order: p.sn, operation_name: "臥式加工", part_no: p.partNo, part_name: p.part, quantity: p.qty, due_date: p.due, planned_start: null,
    urgency: null, department_code: "MILL", eligible_machine_codes: ["B01", "B02"], source_status: "waiting", synced_at: now(), status: "waiting" }));
  const be = { orders, pool, clock, now, shift, role, cmds: new Map(), log: [], claims: [], appRecords: [], other: [], history: [], today: [], requests: [], reasons, noOrderQty,
    day: { version: 0, saved: {}, missing: false, sets: [], uuids: new Map(), ...day },
    hooks: {},            // 測試用：submit(body, isPreview) → 可回 {abort}／{status, body}／{apply:false, row}
    ackClaims: true,      // 接單後工廠是否馬上確認
    factory: factory ? { lagMs: 1500, ...factory } : null, factoryQueue: [], inflightRejects: [] };
  // 工廠套用到期的指令（App 查指令狀態時觸發）；hold＝先全部壓著
  be.factoryTick = () => {
    if (!be.factory) return;
    for (const job of [...be.factoryQueue]) {
      if (be.factory.hold || Date.now() < job.dueAt) continue;
      be.factoryQueue.splice(be.factoryQueue.indexOf(job), 1); be.cmds.delete(job.body.p_command_uuid);
      const out = job.hook?.row ? { ...be.apply({ ...job.body, p_preview: true }), ...job.hook.row, command_type: job.body.p_command_type } : be.apply(job.body);
      out.requested_at = job.row.requested_at; be.cmds.set(job.body.p_command_uuid, out); job.done = out;
    }
  };
  be.factoryRelease = () => { const job = be.factoryQueue[0]; if (job) job.dueAt = 0; };
  const live = () => orders.filter((o) => !o.off);
  const find = (b) => live().find((o) => o.wo === b.p_expected_order_no && o.sn === Number(b.p_expected_index_sn) && o.machine === b.p_machine_code);
  be.machineId = (code) => id(200 + ALL.indexOf(code));
  const machine = (code) => ({ id: id(200 + ALL.indexOf(code)), machine_code: code, machine_name: code, machine_type: /^B0[12]$/.test(code) ? "HMC 臥式加工中心" : /^A/.test(code) ? "車床" : "銑床", department_name: /^A/.test(code) ? "車床課" : "銑床課",
    status: live().some((o) => o.machine === code && o.status === "running") ? "running" : "idle", display_order: ALL.indexOf(code) + 1 });
  const proc = (o) => ({ id: pid(o), tenant_id: T, legacy_index_sn: o.sn, process_order: o.sn, process_name: o.process, process_type: "cnc", status: o.status, off_station_at: o.off ? now() : null, qty_completed: o.reported, qty_defect: o.fail, queue_order: o.queue ?? null,
    actual_start_at: o.started, manufacture_ii_id: o.mii, simulation_id: o.sim, work_order_id: id(100 + (o.woN || o.n)),
    work_orders: { id: id(100 + (o.woN || o.n)), work_order_no: o.wo, part_no: o.partNo, part_name: o.part, quantity: o.planned, due_date: o.due || "2026-12-30", status: "in_progress", legacy_mes_source: o.sourceKey ? "dispatch_pool" : null, external_ref: o.sourceKey || null }, machines: machine(o.machine) });
  be.guard = (code, hard, message, extra = {}) => ({ status: "previewed", allowed: !hard && !code, hard, guard_code: code, message, available: 9999, shown_at: now(), legacy_snapshot: { report: { guard: { code, hard, message, Details: { available: 9999, ...extra } } } }, ...extra });
  be.apply = (b) => {   // 工廠端：認不出單就退、不會亂套；同一個編號只套一次
    if (be.cmds.has(b.p_command_uuid)) return be.cmds.get(b.p_command_uuid);
    const o = find(b), type = b.p_command_type || "report";
    const out = { id: id(9000 + be.cmds.size), command_uuid: b.p_command_uuid, command_type: b.p_preview ? "report_preview" : type, machine_code: b.p_machine_code, expected_order_no: b.p_expected_order_no, expected_index_sn: b.p_expected_index_sn, expected_part_no: b.p_expected_part_no,
      manufacture_ii_id: b.p_manufacture_ii_id, expected_simulation_id: b.p_expected_simulation_id, status: "applied", requested_at: now(), claimed_at: now(), applied_at: now(), reject_code: null, reject_message: null, legacy_snapshot: {} };
    be.cmds.set(b.p_command_uuid, out);
    if (!o || (b.p_manufacture_ii_id && b.p_manufacture_ii_id !== o.mii)) return Object.assign(out, { status: "rejected", reject_code: "ORDER_MISMATCH", reject_message: "單不對" });
    if (b.p_preview) return Object.assign(out, { status: "previewed", applied_at: null, preview_result: { ...be.guard("", false, ""), allowed: true } });
    if (type === "start") { o.status = "running"; o.started = now(); } else if (type === "stop") o.status = "paused";
    else if (type === "report") { o.reported += Number(b.p_good_qty); o.fail += Number(b.p_fail_qty || 0); o.lastReport = now(); }
    else if (type === "close") { o.off = true; o.status = "completed"; }
    if (["start", "stop"].includes(type)) be.history.push(out);
    return out;
  };
  Object.assign(be, { live, find, of: (wo, sn) => orders.find((o) => o.wo === wo && (!sn || o.sn === sn)), hmc: () => live().filter((o) => o.machine === "B01"),
    finals: () => be.log.filter((c) => c.rpc === "machtile_submit_station_report" && !c.p_preview), previews: () => be.log.filter((c) => c.p_preview), commands: (type) => be.log.filter((c) => c.p_command_type && (!type || c.p_command_type === type)),
    add: (o) => { n += 1; const full = { n, off: false, mii: `MII-${n}`, sim: `SIM-${n}`, fail: 0, reported: 0, status: "running", started: ago(5), lastReport: null, process: "臥式加工", machine: "B01", sn: 1, planned: 100, ...o }; orders.push(full); return full; } });
  be.handle = async (route) => {
    const req = route.request(), u = new URL(req.url()), p = u.pathname.replace("/rest/v1", ""), q = decodeURIComponent(u.search);
    const json = (b, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(b) });
    const body = req.method() === "POST" ? JSON.parse(req.postData() || "{}") : {};
    be.requests.push(`${req.method()} ${p}${q}`);
    const special = await be.hooks.any?.(p, body, q);
    if (special?.abort) return route.abort("internetdisconnected");
    if (special) return json(special.body, special.status || 200);
    if (p.startsWith("/auth/")) return json({ id: id(801) });
    if (p === "/rpc/machine_department_context") return json({ tenant_id: T, role, is_bridge: false, all_departments: true, department_codes: ["MILL", "LATHE"] });
    if (p === "/rpc/machtile_get_station_report_guard_config") return json({ factory_synced: true, machine_code: body.p_machine_code, report_enabled: true, report_enabled_machines: { [body.p_machine_code]: true }, fail_reason_codes: be.reasons });
    if (p === "/rpc/hmc_day_plan_read") {
      if (be.day.missing) return json({ code: "PGRST202", message: "Could not find the function" }, 404);
      const saved = be.day.saved[body.p_work_date], earlier = Object.keys(be.day.saved).filter((d) => d < body.p_work_date).sort().pop();
      return json({ machine_code: body.p_machine_code, work_date: body.p_work_date, saved: Boolean(saved), version: saved?.version || 0, process_ids: saved?.ids || [], previous_process_ids: earlier ? be.day.saved[earlier].ids : [] });
    }
    if (p === "/rpc/hmc_day_plan_set") {
      const d = body.p_payload; be.day.sets.push(d);
      if (be.day.fail) return json({ message: "simulated" }, 500);
      if (be.day.uuids.has(d.command_uuid)) return json(be.day.uuids.get(d.command_uuid));
      const current = be.day.saved[d.work_date]?.version || 0;
      if (current !== d.expected_version) return json({ code: "P0001", message: "VERSION_CONFLICT" }, 400);
      be.day.saved[d.work_date] = { version: current + 1, ids: d.lines.map((l) => l.process_id) };
      const out = { version: current + 1 }; be.day.uuids.set(d.command_uuid, out); return json(out);
    }
    if (p === "/rpc/hmc_pallet_doing_read") {
      if (be.noOrderQty === "error") return json({ message: "simulated" }, 500);
      return json({ machine_code: body.p_machine_code, pallets: [], pending_unmerged_count: be.noOrderQty, pending_no_order: [] });
    }
    if (p === "/rpc/machtile_submit_station_command" && be.factory) {
      be.log.push({ rpc: p.slice(5), ...body });
      if (be.cmds.has(body.p_command_uuid)) return json(be.cmds.get(body.p_command_uuid));
      if ([...be.cmds.values()].some((c) => c.machine_code === body.p_machine_code && ["pending", "claimed"].includes(c.status))) {
        be.inflightRejects.push(body); return json({ code: "P0001", message: "MACHINE_COMMAND_IN_FLIGHT", details: null, hint: null }, 400);
      }
      const hook = await be.hooks.submit?.(body, false);
      if (hook?.status) return json(hook.body, hook.status);
      const row = { id: id(9000 + be.cmds.size), command_uuid: body.p_command_uuid, command_type: body.p_command_type, machine_code: body.p_machine_code, expected_order_no: body.p_expected_order_no, expected_index_sn: body.p_expected_index_sn,
        expected_part_no: body.p_expected_part_no, manufacture_ii_id: body.p_manufacture_ii_id, status: "pending", requested_at: now(), claimed_at: null, applied_at: null, reject_code: null, reject_message: null, legacy_snapshot: {} };
      be.cmds.set(body.p_command_uuid, row); be.factoryQueue.push({ body, hook, row, dueAt: Date.now() + be.factory.lagMs });
      if (hook?.abort) return route.abort("internetdisconnected");
      return json(row);
    }
    if (p === "/rpc/machtile_submit_station_command" || p === "/rpc/machtile_submit_station_report") {
      be.log.push({ rpc: p.slice(5), ...body });
      const hook = await be.hooks.submit?.(body, body.p_preview === true);
      if (hook?.abort) { if (hook.apply) be.apply(body); return route.abort("internetdisconnected"); }
      if (hook?.status) return json(hook.body, hook.status);
      if (hook?.row) { const out = { ...be.apply({ ...body, p_preview: true }), ...hook.row, command_type: body.p_preview ? "report_preview" : body.p_command_type || "report" }; be.cmds.set(body.p_command_uuid, out); return json(out); }
      return json(be.apply(body));
    }
    if (p === "/rpc/dispatch_pool_claim") {
      be.claims.push(body);
      const hook = await be.hooks.claim?.(body);
      const item = be.pool.find((x) => x.source_key === body.p_source_key);
      const claim = () => { if (!item || item.status !== "waiting") return false; item.status = be.ackClaims ? "acknowledged" : "claimed"; be.add({ wo: item.work_order_no, partNo: item.part_no, part: item.part_name, sn: item.process_order, planned: item.quantity, machine: body.p_machine_code, status: "pending", started: null, sourceKey: item.source_key, reported: hook?.reported || 0 }); return true; };
      if (hook?.abort) { if (hook.apply) claim(); return route.abort("internetdisconnected"); }
      if (hook?.status) return json(hook.body, hook.status);
      return claim() ? json({ ok: true }) : json({ code: "P0001", message: "POOL_ITEM_NOT_WAITING" }, 400);
    }
    if (p === "/rpc/field_report_upsert") {
      be.appRecords.push(body.p_payload);
      if (body.p_payload?.process_id) be.today.unshift({ ...body.p_payload, operator_ids: [user.id], created_at: now() });
      return json({ inserted: true, report_id: id(7000 + be.appRecords.length) });
    }
    if (p === "/dispatch_pool_items") {
      const keys = q.match(/source_key=in\.\(([^)]*)\)/);
      return json(keys ? be.pool.filter((x) => keys[1].includes(`"${x.source_key}"`)) : be.pool.filter((x) => x.status === "waiting"));
    }
    if (p === "/station_commands") {
      be.factoryTick();
      const m = q.match(/command_uuid=eq\.([0-9a-f-]+)/);
      if (m) return json(be.cmds.has(m[1]) ? [be.cmds.get(m[1])] : []);
      if (/select=machine_code,command_type/.test(q) || q.includes("command_type=in.(start")) return json(be.history);
      return json([]);
    }
    if (p === "/v_work_order_cards") return json(live().filter((o, i, all) => all.findIndex((x) => x.wo === o.wo) === i).map((o) => ({ id: id(100 + (o.woN || o.n)), tenant_id: T, work_order_no: o.wo, part_no: o.partNo, part_name: o.part, quantity: o.planned, due_date: o.due || "2026-12-30", priority: "normal", work_order_status: "in_progress",
      customer_name: "展示客戶", current_process_id: pid(o), current_process_name: o.process, current_process_status: o.status, machine_name: o.machine, qty_completed: o.reported, qty_defect: o.fail, progress_percent: 0, last_report_at: o.lastReport, current_process_off_station: false })));
    if (p === "/work_orders" && q.includes("work_order_processes(")) {
      const wos = [...new Set(live().map((o) => o.wo))].filter((wo) => q.includes(`"${wo}"`));
      return json(wos.map((wo) => { const mine = live().filter((o) => o.wo === wo), o = mine[0]; return { id: id(100 + (o.woN || o.n)), work_order_no: wo, quantity: o.planned, work_order_processes: [
        { id: id(3000 + o.n * 10), machine_id: null, process_order: 0, process_name: o.prev || "素材備料", process_type: "manual", status: "completed", qty_completed: o.planned, qty_defect: 0 },
        ...mine.map((x) => ({ id: pid(x), machine_id: id(200 + ALL.indexOf(x.machine)), process_order: x.sn, process_name: x.process, process_type: "cnc", status: x.status, qty_completed: x.reported, qty_defect: x.fail })),
        { id: id(3005 + o.n * 10), machine_id: null, process_order: 90, process_name: o.next || "檢驗入庫", process_type: "manual", status: "pending", qty_completed: 0, qty_defect: 0 }] }; }));
    }
    if (p === "/v_machine_management_cards") return json(ALL.map(machine));
    if (p === "/app_users") return json([user]);
    if (p === "/work_order_processes") {
      const eq = q.match(/[?&]id=eq\.([0-9a-f-]+)/), inn = q.match(/[?&]id=in\.\(([^)]*)\)/), st = q.match(/[?&]status=in\.\(([^)]*)\)/), w = q.match(/work_order_id=eq\.([0-9a-f-]+)/);
      let rows = orders;
      if (eq) rows = rows.filter((o) => pid(o) === eq[1]); else if (inn) rows = rows.filter((o) => inn[1].includes(pid(o))); else if (w) rows = rows.filter((o) => id(100 + (o.woN || o.n)) === w[1]); else rows = live();
      if (st) rows = rows.filter((o) => st[1].split(",").includes(o.status));
      const flow = w ? rows.flatMap((o) => [{ ...proc(o), id: id(3000 + o.n * 10), process_order: 0, legacy_index_sn: 0, process_name: "素材備料", process_type: "manual", status: "completed", manufacture_ii_id: null, machines: null }, proc(o),
        { ...proc(o), id: id(3005 + o.n * 10), process_order: o.sn + 1, legacy_index_sn: o.sn + 1, process_name: "檢驗入庫", process_type: "manual", status: "pending", actual_start_at: null, qty_completed: 0, machines: null }]) : rows.map(proc);
      return json(flow);
    }
    if (p === "/rpc/batch_report_progress") return json(orders.filter((o) => (body.p_process_ids || []).includes(pid(o)) && !(be.blind || []).includes(o.wo)).map((o) => ({ process_id: pid(o), work_order_no: o.wo, machine_code: o.machine, process_order: o.sn, legacy_output: o.reported, legacy_fail: o.fail, ...(be.kinds ? { fail_unprocessed: o.failU || 0 } : {}), pending_output: 0, pending_fail: 0, pending_count: 0,
      last_report_at: o.lastReport, actual_start_at: o.started, legacy_updated_at: o.lastReport, legacy_snapshot_at: now(), legacy_synced_at: now() })));
    if (p === "/legacy_station_progress" && q.includes("legacy_display_state")) return be.legacyStateHang ? undefined : be.legacyStateFail ? json({ message: "column does not exist" }, 400) : json(live().map((o) => ({ work_order_no: o.wo, machine_code: o.machine, process_order: o.sn + (be.legacyStateStepShift || 0), legacy_display_state: o.legacyMesState ?? null, legacy_synced_at: o.legacyMesStateSyncedAt ?? null })));
    if (p === "/legacy_station_progress") return json(live().map((o) => ({ machine_code: o.machine, process_order: o.sn, legacy_output: o.reported, legacy_fail: o.fail, work_order_no: o.wo, legacy_updated_at: o.lastReport, legacy_snapshot_at: now() })));
    if (p === "/production_reports" && req.method() === "GET") return json(be.today);
    if (!["GET", "HEAD", "OPTIONS"].includes(req.method()) && !/takeover_candidates|held_pool|snapshot|_list|_read|preview/.test(p)) be.other.push(p);
    return json([]);
  };
  return be;
}

let browser = null;
export async function launch() {
  const pw = await import(pathToFileURL(process.env.MACHTILE_PLAYWRIGHT_MODULE || "D:/04_SoftNet/temp-playwright-deps-20261008/node_modules/playwright/index.mjs").href);
  browser = await (pw.chromium || pw.default.chromium).launch({ headless: true });
  return browser;
}
export const problems = [];   // 頁面錯誤、打到外面的請求：最後一定要是空的
// base＝git 版本（例：父 commit）：app.js／i18n.js／styles.css／index.html 用那一版的內容，拿來做逐字比對
export async function open(be, { cfg = {}, flag = ["B01", "B02"], dailyStartFlag = [], viewport = { width: 800, height: 1280 }, lang = "", base = "", patch = null, ready = "ready", route: entry = "/", liveConfig = false } = {}) {
  const context = await browser.newContext({ serviceWorkers: "block", viewport, timezoneId: "Asia/Taipei", locale: "zh-TW" });
  context.setDefaultTimeout(15000);
  const token = `${b64({ alg: "HS256" })}.${b64({ sub: id(801), exp: Math.floor(be.clock() / 1000) + 86400 * 3, app_metadata: { tenant_id: T, role: be.role } })}.sig`;
  await context.addInitScript(([t, shiftMs, language]) => {
    const Real = Date; const now = () => Real.now() + (window.__shift ?? shiftMs);
    window.Date = class extends Real { constructor(...a) { if (a.length) super(...a); else super(now()); } static now() { return now(); } };
    if (location.hostname !== "app.machtile.com") return;
    if (language) localStorage.setItem("machtile.language", language);
    sessionStorage.setItem("machtileAuthSession", JSON.stringify({ version: 1, accessToken: t, refreshToken: "", mode: "session", createdAt: Date.now(), expiresAt: Date.now() + 86400000 * 2 }));
  }, [token, be.shift.ms, lang]);
  const over = { supabaseUrl: FAKE, supabaseAnonKey: "test", tenantId: T, disableServiceWorker: true, hmcClaimPollMs: 150, stationReportTerminalPollMs: 500, autoDataRefreshMs: 0, ...(liveConfig ? {} : { hmcAllOrdersMachines: flag || [], hmcDailyStartMachines: dailyStartFlag || [],
    takeoverMachines: ["A01", "A02", "A03", "A04", "A05"] }), ...cfg };   // 換機台名單也由情境自己指定（B03–B07 開著的情境在 hmcTakeover.browser.test.mjs）
  // 情境自己指定名單，不跟著正式 config.js 的開放進度走：B01/B02 一律當已開放，flag 沒給＝關。要測正式設定本身用 liveConfig。
  const openB12 = liveConfig ? "" : `for(const k of ["stationCommandMachines","finishCloseMachines","shortCompletionMachines","closeShortGuardMachines","standardFinishFlowMachines","pausedResumeMachines","stickyCardPickMachines","stationReportMachines"])window.MACHTILE_CONFIG[k]=[...new Set([...window.MACHTILE_CONFIG[k],"B01","B02"])];`;
  await context.route("**/*", (route) => {
    const u = new URL(route.request().url());
    if (u.origin === new URL(over.supabaseUrl).origin) return be.handle(route);   // 情境可換假網址（登入流程會檢查網址格式），一樣全部進假後端
    const name = u.pathname === "/" || u.pathname.startsWith("/m/") ? "index.html" : u.pathname.replace(/^\/(m\/)?/, ""), f = path.resolve(appDir, name);
    if (u.origin !== ORIGIN || !f.startsWith(appDir)) { if (!/fonts\.|cdn\./.test(u.hostname)) problems.push(`外連 ${u.origin}`); return route.abort(); }
    if (!fs.existsSync(f)) return route.fulfill({ status: 404, body: "" });
    let b = base && ["index.html", "app.js", "i18n.js", "styles.css"].includes(name) ? childProcess.execFileSync("git", ["show", `${base}:${name}`], { cwd: appDir, maxBuffer: 32 * 1024 * 1024 }) : fs.readFileSync(f);
    if (base && ["index.html", "app.js", "i18n.js"].includes(name)) b = Buffer.from(b.toString().replaceAll("B03–B06", "B03–B07"));
    if (name === "config.js") b = `${b}\n;${openB12}Object.assign(window.MACHTILE_CONFIG,${JSON.stringify(over)});`;
    if (name === "app.js" && patch) b = patch(b.toString("utf8").replace(/\r\n/g, "\n"));
    return route.fulfill({ status: 200, contentType: `${types[path.extname(f)] || "application/octet-stream"}; charset=utf-8`, body: b });
  });
  const page = await context.newPage();
  const dialogs = [];
  page.on("pageerror", (e) => problems.push(`頁面錯誤 ${e.message}`));
  page.on("dialog", (d) => { dialogs.push(d.message()); void (page.answer === false ? d.dismiss() : d.accept()); });
  const load = async () => {
    await page.goto(`${ORIGIN}${entry}`, { waitUntil: "domcontentloaded" });
    if (ready === "route") { await page.waitForFunction(() => document.body.classList.contains("report-work-route-mode"), null, { timeout: 60000 }); await page.waitForTimeout(1500); return; }
    await page.waitForFunction((want) => document.querySelectorAll("#workOrderGrid article.machine-tile-card").length > 0 && typeof machtileStationCmd !== "undefined" && (!want || machtileStationCmd.availability === want), ready, { timeout: 60000 });
    // 今天的紀錄還沒讀完時，開工確認卡（跟原本一樣）不問今日開工數量；測試要等它讀完才穩
    await page.waitForFunction(() => machtileCardState.todayStatus === "ok", null, { timeout: 20000 }).catch(() => {});
    await page.waitForTimeout(1200);
  };
  await load();
  return { page, be, load, dialogs, close: () => context.close() };
}
export const cardOf = (page, code = "B01") => page.locator("article.machine-tile-card").filter({ has: page.getByRole("heading", { name: new RegExp(`^${code}(?:\\s|$)`) }) }).first();
export const sheet = (page) => page.locator("#hmcAllOrdersSheet");
export const rowOf = (page, wo) => page.locator(`#hmcAllOrdersSheet [data-hmcall-order="${wo}"]`);
export async function openReportPage(page, code = "B01") {
  await page.locator(`[data-hmc-all-open="${code}"]`).click();
  await page.waitForFunction(() => !machtileHmcAllOrdersState.loading && machtileHmcAllOrdersState.open, null, { timeout: 15000 });
}
export const openAction = async (page, kind, code = "B01") => { await page.locator(`[data-hmc-action="${kind}"][data-hmc-machine="${code}"]`).click(); await page.waitForTimeout(400); };
export const fill = (page, wo, value) => rowOf(page, wo).locator("[data-hmcall-total]").fill(String(value));
export const idle = (page) => page.waitForFunction(() => !machtileHmcAllOrdersState.submitting && !machtileHmcAllOrdersState.entering, null, { timeout: 30000 });
export async function toConfirm(page) { await page.locator("#hmcAllOrdersSheet [data-hmcall-submit]").click(); await page.waitForFunction(() => machtileHmcAllOrdersState.confirm && !machtileHmcAllOrdersState.entering, null, { timeout: 15000 }); }
export async function sendAll(page) { await toConfirm(page); await page.locator("#hmcAllOrdersSheet [data-hmcall-submit]").click(); await page.waitForTimeout(100); await idle(page); }
export async function until(fn, label, ms = 20000) { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return; await new Promise((r) => setTimeout(r, 100)); } throw new Error(`等不到：${label}`); }
export const squash = (s) => String(s || "").replace(/\s+/g, " ").trim();
