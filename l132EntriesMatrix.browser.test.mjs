// L-132 r3 測試表：每個會跳「選錯工單提醒」的呼叫位置 × 每種情況。
// 規則：每格開新頁、只用真的滑鼠按畫面上的鈕；判定只看攔截到的送單請求（筆數＋內容）與畫面上的提醒數；沒列名的請求一律算失敗。
// 不呼叫、不改寫、不讀取 App 內部函式或狀態。整張表跑完才印結果，一格失敗不影響別格。
// 列代號 extra＝表外加測（換掉停工單共用鎖、登入失效關卡、完工後清單重讀）
// 用法：node l132EntriesMatrix.browser.test.mjs [--row=代號,代號] [--col=代號,代號] [--off-only] [--no-off]
import { launch, makeBackend, open, problems, pid, id, user, until } from "./hmcAllOrdersFixture.mjs";

const BASELINE = "5b3ef3a8ebe897551bd3c0b71b977a275d4c656d"; // 12/31 換成當時正式版，下次上線後要跟著換（開關關閉時的比對基準）
const READ_DELAY = 700;
const args = Object.fromEntries(process.argv.slice(2).map((a) => { const [k, v = "1"] = a.replace(/^--/, "").split("="); return [k, v]; }));
const pick = (key) => (args[key] ? new Set(args[key].split(",")) : null);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const need = (ok, text) => { if (!ok) throw new Error(text); };

// ---------- 攔截：已知讀取／已知寫入；其他一律算問題 ----------
const READ_GET = ["/v_work_order_cards", "/v_machine_management_cards", "/app_users", "/work_order_processes", "/work_orders", "/dispatch_pool_items", "/station_commands",
  "/legacy_station_progress", "/production_reports", "/auth/v1/user", "/factories", "/cnc_programs", "/line_notification_log", "/quality_checks", "/tenant_display_settings",
  "/stop_reason_policy", "/station_stop_notes", "/process_schedule_inputs", "/process_schedule_overrides", "/process_schedule_holds", "/process_assignment_events", "/work_order_route_steps"];
const READ_RPC = ["machine_department_context", "machtile_get_station_report_guard_config", "batch_report_progress", "card_step_total_progress", "takeover_candidates",
  "hmc_day_plan_read", "hmc_pallet_doing_read", "unified_event_list", "attention_case_snapshot", "hmc_runtime_snapshot", "schedule_preview", "schedule_calendar_snapshot",
  "machtile_prev_step_block_notices"];
const WRITE = {
  dispatch_pool_claim: (b) => `接單 ${b.p_source_key}@${b.p_machine_code}`,
  machtile_submit_station_command: (b) => `${{ start: "開工", stop: "停工", close: "關站", claim_next: "接下一張" }[b.p_command_type] || b.p_command_type} ${b.p_expected_order_no}/${b.p_expected_index_sn}@${b.p_machine_code}`,
  machtile_submit_takeover: (b) => { const x = b.p_payload || b; return `接手 ${x.p_stop_note_id || x.stop_note_id}@${x.p_machine_code || x.machine_code}`; },
  machtile_submit_station_report: (b) => `${b.p_preview ? "報工預覽" : "報工"} ${b.p_expected_order_no}@${b.p_machine_code}`,
  machtile_submit_replace_stopped_command: (b) => `換掉停工單 ${b.p_expected_order_no}/${b.p_expected_index_sn}@${b.p_machine_code}`,
  machine_queue_reorder: (b) => `設為目前 ${(b.p_payload?.process_ids || [])[0]}`,
  field_report_upsert: (b) => `今日開工 ${b.p_payload?.process_id}`,
};
const unknownAll = new Set();
const A02_CARD = { id: id(199), machine_code: "A02", machine_name: "A02", machine_type: "車床", department_name: "車床課", status: "idle", display_order: 1.5 };

function intercept(be, world) {
  const original = be.handle;
  const net = { writes: [], requests: [], unknown: [], waves: 0, lastWave: 0, gates: {}, holdRead: null, armed: false };
  be.handle = async (route) => {
    const req = route.request(), url = new URL(req.url()), method = req.method(), p = url.pathname.replace("/rest/v1", ""), q = decodeURIComponent(url.search);
    const json = (body, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
    const rpc = p.startsWith("/rpc/") ? p.slice(5) : "";
    let body = {};
    try { body = method === "POST" ? JSON.parse(req.postData() || "{}") : {}; } catch { net.unknown.push(`${method} ${p}（內容不是 JSON）`); }
    net.requests.push({ method, p, q, body });
    if ((net.expired || net.expiredOn) && method === "POST" && p === "/auth/v1/token" && q.includes("grant_type=password")) { net.expired = false; net.expiredOn = ""; return json({ access_token: net.token, refresh_token: "", expires_in: 86400, user: { id: id(801) } }); }
    net.token = (req.headers().authorization || "").replace(/^Bearer /, "") || net.token;
    if (rpc && WRITE[rpc] && method === "POST") net.writes.push({ sig: WRITE[rpc](body), rpc, body, waves: net.waves });
    else if (!(rpc ? method === "POST" && READ_RPC.includes(rpc) : method === "GET" && READ_GET.includes(p))) {
      net.unknown.push(`${method} ${p}`); unknownAll.add(`${method} ${p}${q}`);
      return json({ message: "UNKNOWN_REQUEST_IN_TEST" }, 501);
    }
    if (rpc === "card_step_total_progress" || rpc === "batch_report_progress") {
      const ids = body.p_process_ids || [];
      if (net.armed && ids.length && ids.length <= 2 && ids.every((x) => world.targets.includes(x))) {
        if (Date.now() - net.lastWave > 120) net.waves += 1;      // 同一次等待會同時發數量＋活動時間兩個讀取
        net.lastWave = Date.now();
        await sleep(READ_DELAY);
        if (net.holdRead) await net.holdRead;                     // 等測試真的按完那一下才回，不靠運氣
      }
      // 開畫面時的預讀沒有拿到這幾張的數量（雲端當下回不全），所以按下去才要現讀＝會有等待
      if (rpc === "card_step_total_progress") return json(ids.filter((x) => !world.targets.includes(x) || (!world.noQty && (net.armed || world.preload))).map((process_id) => ({ process_id, total_output: world.done, machine_output: 0, other_output: world.done })));
    }
    if (net.expired || p === net.expiredOn) return json({ code: "PGRST301", message: "JWT expired" }, 401);      // 登入失效：之後每個請求都被拒
    if (net.gates[p]) await net.gates[p].promise;
    if (net.slowWrites && WRITE[rpc]) await sleep(READ_DELAY);
    if (p === "/v_machine_management_cards") {
      const rows = [];
      await original({ request: () => req, fulfill: async (r) => { rows.push(...JSON.parse(r.body)); } });
      return json([...rows, A02_CARD].map((m) => (world.stopped && m.machine_code === world.machine ? { ...m, status: "paused" } : m)));
    }
    if (rpc === "takeover_candidates") return json((world.candidates || []).filter((c) => !c.gone && c.source_machine !== body.p_machine_code));
    if (rpc === "machtile_submit_takeover") return json({ command_uuid: body.p_command_uuid, command_type: "takeover", status: "pending" });
    if (rpc === "machine_queue_reorder") return json(null);
    if (rpc === "machtile_submit_replace_stopped_command") return json({ command_uuid: body.p_command_uuid, command_type: "claim_next", machine_code: body.p_machine_code, status: "pending" });
    return original(route);
  };
  net.gate = (path) => {
    let open; const promise = new Promise((r) => { open = r; });
    net.gates[path] = { promise, release: () => { delete net.gates[path]; open(); } };
    return net.gates[path];
  };
  return net;
}

// ---------- 假資料：O＝已掛在這台、還沒開工；P＝待做池；都同料號同道次，數量接近做完（near）時才會跳提醒 ----------
const LATHE = { process: "車床加工", partNo: "QA-L132-A", part: "展示件L" }, MILL = { process: "臥式加工", partNo: "QA-L132-B", part: "展示件M" };
const poolItem = (be, key, o, codes, due) => ({ source_key: key, work_order_no: o.wo, process_order: o.sn, operation_name: o.process, part_no: o.partNo, part_name: o.part, quantity: 100, due_date: due, planned_start: null,
  urgency: null, department_code: codes[0].startsWith("A") ? "LATHE" : "MILL", eligible_machine_codes: codes, source_status: "waiting", synced_at: be.now(), status: "waiting" });
function makeWorld({ machine, other, near, role = "operator", hang = 0, pool = true, extra }) {
  const be = makeBackend({ role }), kind = machine.startsWith("A") ? LATHE : MILL;
  const world = { be, machine, other, done: near ? 97 : 40, targets: [], O: [], P: [] };
  const waiting = { sn: 2, planned: 100, status: "pending", started: null, ...kind };
  for (const o of be.orders) if (["A01", machine, other].includes(o.machine)) o.off = true;
  for (let i = 0; i < hang; i += 1) world.O.push(be.add({ ...waiting, wo: `QA-O${i + 1}`, machine, queue: i + 1 }));
  be.pool.splice(0);
  if (pool) for (const n of [1, 2]) {
    world.P.push(be.add({ ...waiting, wo: `QA-P${n}`, machine: "" }));
    be.pool.push(poolItem(be, `KEY-P${n}`, world.P[n - 1], [machine, other], `2026-12-2${n}`));
  }
  // 雲端已有這道工序：接單＝同一道工序掛上機台（工序編號不變）。沒有的（uncloud）走共用假後端：接單後才出現
  be.hooks.claim = async (b) => {
    const item = be.pool.find((x) => x.source_key === b.p_source_key), o = world.P.find((x) => x.wo === item?.work_order_no);
    if (!o || o.off || item.status !== "waiting") return null;
    item.status = "acknowledged"; Object.assign(o, { machine: b.p_machine_code, sourceKey: item.source_key });
    return { status: 200, body: { ok: true } };
  };
  extra?.(world);
  world.targets.push(...[...world.O, ...world.P].map(pid));
  return world;
}

// ---------- 畫面操作 ----------
const HINT = "[data-wrong-order-hint]", KEEP = `${HINT} [data-wrong-order-keep]`, BACK = `${HINT} [data-wrong-order-switch], ${HINT} [data-wrong-order-reselect]`;
const CONFIRM = "#machtileStationCmdSheet [data-station-cmd-confirm]", SHEET_X = "#machtileStationCmdSheet [data-station-cmd-close]", DAILY = "#machtileStationCmdSheet [data-station-cmd-daily-qty]";
const PANEL_X = "#machtileCardSelection [data-close-card-selection]", HMC_X = "#hmcAllOrdersSheet .hmcall-foot [data-hmcall-close]", REFRESH = "#machtileDataRefreshBtn";
const cardButton = (machine, attr) => `#workOrderGrid [${attr}][data-station-cmd-machine="${machine}"]`;
// 必按：找不到或按不到就讓這格失敗（playwright 會確認鈕在最上層、可按）
const click = (fx, sel) => fx.page.locator(sel).first().click({ timeout: 8000 });
// 再按一次：照人手直接點鈕的位置；鈕變灰、被蓋住或不見＝這一下沒有作用（這正是保護生效）
async function tap(fx, sel) {
  const target = fx.page.locator(sel).first();
  if (!await target.count()) return false;
  await target.scrollIntoViewIfNeeded({ timeout: 500 }).catch(() => {});
  const box = await target.boundingBox({ timeout: 500 }).catch(() => null);
  if (!box) return false;
  await fx.page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  return true;
}
const seen = (fx, sel) => fx.page.locator(sel).first().isVisible().catch(() => false);
async function fillDaily(fx) {
  const box = fx.page.locator(DAILY);
  if (await box.count() && await box.isEditable({ timeout: 500 }).catch(() => false) && !await box.inputValue()) await box.fill("0");
}
async function confirmStart(fx) {
  const button = fx.page.locator(CONFIRM);
  if (!await button.count() || !await button.isEnabled({ timeout: 500 }).catch(() => false)) return false;
  await fillDaily(fx);
  return tap(fx, CONFIRM);
}

// ---------- 清單重整 ----------
// 待做池：打開畫面時本來就會重讀待做池，讓那次回覆慢到、等待中才落地，而且那張已被別台接走
const poolGone = {
  before: (fx) => { fx.gate = fx.net.gate("/dispatch_pool_items"); },
  land: async (fx) => { fx.world.be.pool[0].status = "claimed"; fx.world.P[0].off = true; fx.gate.release(); },
};
// 已掛的單：先按上方「重新整理」，回覆在等待中才落地，那張已不在這台
const hungGone = {
  before: async (fx) => { fx.gate = fx.net.gate("/v_work_order_cards"); await click(fx, REFRESH); await sleep(300); },
  land: async (fx) => { (fx.world.O[0] || fx.world.P[0]).off = true; fx.gate.release(); },
};

// ---------- 呼叫位置（行號＝基底 934a5d9 的 app.js） ----------
const START = (wo, m) => `開工 ${wo}/2@${m}`;
const poolRow = {
  id: "pool", name: "1 待做池接單（14434）",
  world: (near) => makeWorld({ machine: "A01", other: "A02", near }),
  open: (fx, m = "A01") => click(fx, cardButton(m, "data-pick-order-open")),
  press: async (fx, n) => { await click(fx, `[data-pool-claim="KEY-P${n}"]`); await click(fx, "[data-pool-confirm-claim]"); },
  again: async (fx, n) => { await tap(fx, `[data-pool-claim="KEY-P${n}"]`); await sleep(60); await tap(fx, "[data-pool-confirm-claim]"); },
  busy: '[data-pool-claim="KEY-P1"]',
  expect: () => ["接單 KEY-P1@A01"],
  close: (fx) => click(fx, PANEL_X),
  refresh: poolGone,
};
const hmcOpen = (own) => async (fx, m = own) => {
  await click(fx, `[data-hmc-action="start"][data-hmc-machine="${m}"]`);
  await fx.page.locator("#hmcAllOrdersSheet .hmcall-sheet").waitFor(); await sleep(300);
};
const single = {
  id: "single", name: "2 HMC 單張接單（23208）",
  world: (near) => makeWorld({ machine: "B01", other: "B02", near }),
  open: hmcOpen("B01"),
  press: async (fx, n) => { await click(fx, `[data-hmcall-pool="KEY-P${n}"]`); await fx.page.locator(CONFIRM).waitFor(); await fillDaily(fx); await click(fx, CONFIRM); },
  again: async (fx, n) => {
    if (n === 1) { await tap(fx, CONFIRM); return; }
    await tap(fx, SHEET_X); await sleep(60); await tap(fx, `[data-hmcall-pool="KEY-P${n}"]`); await sleep(60); await fillDaily(fx); await tap(fx, CONFIRM);
  },
  // 確認卡蓋住整個畫面：要按另一張一定得先取消第一張，所以第一張不可送、第二張最多做一次
  differentIsSwitch: { never: "KEY-P1@", atMost: ["接單 KEY-P2@B01", START("QA-P2", "B01")] },
  busy: CONFIRM,
  expect: () => ["接單 KEY-P1@B01", START("QA-P1", "B01")],
  cancelRead: (fx) => click(fx, SHEET_X),
  close: async (fx) => { await click(fx, SHEET_X); await click(fx, HMC_X); },
  refresh: poolGone,
};
const batch = (key) => {
  const label = (n) => (key === "order" ? `[data-hmcall-pick-row="QA-O${n}"] .hmcall-select` : `[data-hmcall-pool-row="QA-P${n}"] .hmcall-select`);
  return {
    world: (near) => makeWorld({ machine: "B03", other: "B04", near, hang: key === "order" ? 2 : 0 }),
    open: hmcOpen("B03"),
    press: async (fx, n) => { if (!await fx.page.locator(`${label(n)} input`).isChecked()) await click(fx, label(n)); await click(fx, "[data-hmcall-action-submit]"); },
    pickBoth: async (fx) => { await click(fx, label(1)); await click(fx, label(2)); },      // 照勾選順序送：先第一張
    again: async (fx, n) => { if (n === 2) { await tap(fx, label(1)); await tap(fx, label(2)); } await tap(fx, "[data-hmcall-action-submit]"); },
    busy: "[data-hmcall-action-submit]",
    expect: () => (key === "order" ? [START("QA-O1", "B03")] : ["接單 KEY-P1@B03", START("QA-P1", "B03")]),
    close: (fx) => click(fx, HMC_X),
    everyWait: true,
    switchTo: async (fx) => { await tap(fx, `[data-hmc-action="start"][data-hmc-machine="B04"]`); await sleep(400); },      // 前一批還沒收尾時 App 可以先不開 B04，只要不送 B03
    refresh: key === "order" ? hungGone : poolGone,
  };
};
const batchPool = { id: "batch-pool", name: "3a HMC 整批：待做池的單（22960）", ...batch("pool") };
const batchOrder = { id: "batch-order", name: "3b HMC 整批：已掛的單（23007）", ...batch("order") };

const CLAIM_NEXT = '#finishSheet [data-standard-finish-claim="A01"]';
const finishNext = {
  id: "finish-next", name: "4 完工後接下一張（18095）",
  world: (near) => makeWorld({ machine: "A01", other: "A02", near, pool: false, extra: (w) => {
    const { be } = w, waiting = { planned: 100, status: "pending", started: null, ...LATHE, sn: 3 };
    const cur = w.cur = be.add({ ...LATHE, wo: "QA-F1", sn: 2, planned: 100, reported: 95, status: "running", machine: "A01", queue: 1, lastReport: be.now() });
    w.next = be.add({ ...waiting, wo: "QA-F1", machine: "A01", queue: 2, woN: cur.n });
    const another = be.add({ ...waiting, wo: "QA-C1", machine: "" });          // 同料號同道次的另一張：讓提醒有「有新單」的理由
    be.pool.push(poolItem(be, "KEY-NEXT", w.next, ["A01"], "2026-12-21"), poolItem(be, "KEY-C1", another, ["A01"], "2026-12-22"));
    w.targets.push(pid(w.next));
    be.hooks.submit = async (b, preview) => {
      if (preview || !["close", "claim_next"].includes(b.p_command_type)) return null;
      const body = { command_uuid: b.p_command_uuid, command_type: b.p_command_type, machine_code: b.p_machine_code, status: "applied", reject_code: null, reject_message: null,
        legacy_snapshot: b.p_command_type === "close"
          ? { next_step: { case: "same_class_here", next_index_sn: 3, next_name: "精加工", class_name: "LATHE", can_claim_here: true, pool_item_id: "KEY-NEXT", available_qty: 100, plan_qty: 100, total_steps: 3 } }
          : { claim_next: { order_no: "QA-F1", index_sn: 3, claimed_machine_code: "A01", can_start: true } } };
      be.cmds.set(b.p_command_uuid, body);
      return { status: 200, body };
    };
  } }),
  async open(fx) {
    const { page } = fx;
    await click(fx, '#workOrderGrid .machine-finish-button[data-report-machine="A01"]');
    await page.locator("#finishSheet.is-open").waitFor();
    await page.locator("#completedQty").fill("100"); if (await page.locator("#defectQty").isVisible()) await page.locator("#defectQty").fill("0");
    const operator = page.locator(`#reportForm input[type="checkbox"][value="${user.id}"]`); if (await operator.count()) await operator.check();
    await sleep(800); await click(fx, "#reportForm .submit-report");
    const ok = page.locator('#singleStationReportPanel [data-station-report-confirm="A01"]'); await ok.waitFor({ timeout: 12000 });
    fx.beforeClaim?.();
    await ok.click({ delay: 950 });          // 長按 0.8 秒確認
    await page.locator(CLAIM_NEXT).waitFor({ timeout: 15000 }); await sleep(600);
  },
  press: (fx) => click(fx, CLAIM_NEXT),
  again: (fx) => tap(fx, CLAIM_NEXT),
  busy: CLAIM_NEXT,
  expect: () => ["接下一張 QA-F1/3@A01"],
  close: (fx) => click(fx, "#finishSheet button[data-close-finish]"),
  switchTo: (fx) => click(fx, cardButton("A02", "data-pick-order-open")),
  na: { "double-diff": "完工後畫面只給一張「下一張」，沒有第二張可以按" },
  // 完工套用後 App 會自己重讀待做池；讓那次回覆在等待中才落地，下一張已被別台接走
  refresh: { before: (fx) => { fx.beforeClaim = () => { fx.gate = fx.net.gate("/dispatch_pool_items"); }; },
    land: async (fx) => { fx.world.be.pool[0].status = "claimed"; fx.world.next.off = true; fx.gate.release(); } },
};
const startA = {
  id: "start-card", name: "5a 開工卡：A 機機台卡（18491）",
  world: (near) => makeWorld({ machine: "A01", other: "A02", near, hang: 2, extra: (w) => {
    w.targets.push(pid(w.be.add({ wo: "QA-X1", sn: 2, planned: 100, status: "pending", started: null, machine: "A02", ...LATHE }))); } }),
  open: async () => {},
  press: (fx) => click(fx, cardButton("A01", 'data-station-cmd="start"')),
  again: async (fx, n) => {
    if (n === 2) { await click(fx, '[data-card-orders="A01"] summary'); await click(fx, '[data-card-orders="A01"] [data-card-pick]'); }      // 卡片「這台還掛 1 張」→ 切到第二張
    await tap(fx, cardButton("A01", 'data-station-cmd="start"'));
  },
  busy: cardButton("A01", 'data-station-cmd="start"'),
  finish: confirmStart,
  expect: () => [START("QA-O1", "A01")],
  oneOf: [START("QA-O1", "A01"), START("QA-O2", "A01")],          // 人已把卡片切到第二張：送其中一張、或都不送都行，兩張都送才錯
  na: { close: "按下開工到確認卡出現之間沒有視窗可關（視窗版見 5b）" },
  switchTo: async (fx) => { await sleep(400); await click(fx, cardButton("A02", 'data-station-cmd="start"')); },      // 隔一下才去按 A02：A01 的確認卡若照樣跳出來，人按得到
  switchAllowed: [START("QA-X1", "A02")],
  refresh: hungGone,
};
const pickStart = (n) => `[data-hmcall-pick-row="QA-O${n}"] [data-hmcall-pick="start"]`;
const startB = {
  id: "start-hmc", name: "5b 開工卡：B01 視窗裡已掛的單（18491）",
  world: (near) => makeWorld({ machine: "B01", other: "B02", near, hang: 2 }),
  open: hmcOpen("B01"),
  press: (fx, n) => click(fx, pickStart(n)),
  again: (fx, n) => tap(fx, pickStart(n)),
  busy: pickStart(1),
  finish: confirmStart,
  expect: () => [START("QA-O1", "B01")],
  close: (fx) => click(fx, HMC_X),
  refresh: hungGone,
};
const NOTE = (n) => id(700 + n), candidate = (n) => `[data-takeover-candidate="${NOTE(n)}"]`;
const takeover = {
  id: "takeover", name: "6 接手（17497）",
  world: (near) => makeWorld({ machine: "A01", other: "A02", near, extra: (w) => {
    const old = [1, 2].map((n) => w.be.add({ wo: `QA-T${n}`, sn: 2, planned: 100, status: "paused", started: null, machine: n === 1 ? "B05" : "B06", ...LATHE }));
    w.candidates = old.map((o, i) => ({ id: NOTE(i + 1), order_no: o.wo, index_sn: 2, source_machine: o.machine, stopped_by_name: "展示", stopped_at: w.be.now(), reason_code: "RUSH_ORDER", note: "", good_qty: 40, fail_qty: 0 }));
    w.targets.push(...old.map(pid)); } }),
  open: async (fx, m = "A01") => { await click(fx, cardButton(m, "data-pick-order-open")); await click(fx, '[data-pick-tab="old"]'); },
  press: (fx, n) => click(fx, candidate(n)),
  again: (fx, n) => tap(fx, candidate(n)),
  busy: candidate(1),
  expect: () => [`接手 ${NOTE(1)}@A01`],
  close: (fx) => click(fx, PANEL_X),
  // 舊工單清單只在打開畫面時讀一次；要看到新清單就是關掉再開
  refresh: { before: () => {}, land: async (fx) => { fx.world.candidates[0].gone = true; await click(fx, PANEL_X); await takeover.open(fx); } },
};
// 14756 不讀數量（同步）：唯一的等待是「提醒開著等人回答」；數量來自開畫面時的讀取
const select = (fx, n) => `[data-card-select-process="${pid(fx.world.P[n - 1])}"]`;
const setCurrent = {
  id: "set-current", name: "7 選工單「設為目前工單」（14756）", noRead: true,
  world: (near) => makeWorld({ machine: "A01", other: "A02", near, role: "admin", extra: (w) => {
    for (const o of w.P) Object.assign(o, { reported: w.done, lastReport: new Date(w.be.clock() - 8 * 86400000).toISOString() });      // 太久沒報：沒有建議新單，提醒只給「回去重選／仍要做這張」
    for (const x of w.be.pool) x.eligible_machine_codes = ["A05"];
    w.preload = true; } }),
  cfg: { cardStepTotalEnabled: true, hmcFixedStagingEnabled: false },
  open: (fx, m = "A01") => click(fx, cardButton(m, "data-pick-order-open")),
  press: (fx, n) => click(fx, select(fx, n)),
  again: (fx, n) => tap(fx, select(fx, n)),
  expect: (fx) => [`設為目前 ${pid(fx.world.P[0])}`],
  close: (fx) => click(fx, PANEL_X),
  refresh: hungGone,
  na: { busy: "這條路沒有讀數量的等待，提醒同步跳出，沒有「確認中」階段" },
};
const ROWS = [poolRow, single, batchPool, batchOrder, finishNext, startA, startB, takeover, setCurrent];
const COLS = [["double-same", "連點同單"], ["double-diff", "連點不同單"], ["cancel", "等待中取消"], ["close", "等待中關窗"], ["switch", "等待中換機台"], ["refresh", "等待中單被拿掉"],
  ["normal", "正常送一次"], ["retry", "取消後再按"], ["busy", "加測：鈕變灰"]];

// ---------- 跑一格 ----------
async function start(row, { near = false, flag = true, base = "", uncloud = false, noQty = false } = {}) {
  const world = row.world(near);
  world.noQty = noQty;                          // 數量一直讀不到：不擋現場，但每張送出前仍要重查還要不要做
  if (uncloud) world.P[0].off = true;          // 待做池有、雲端還沒有這道工序：接單後才會出現
  const net = intercept(world.be, world);
  problems.length = 0;
  const opened = await open(world.be, { cfg: { wrongOrderHintEnabled: flag, wrongOrderHintRemainingQty: 5, wrongOrderHintRemainingPercent: 5, wrongOrderHintStaleDays: 7, ...row.cfg },
    flag: ["B01", "B02", "B03", "B04"], dailyStartFlag: ["B01", "B02", "B03", "B04"], viewport: { width: 1000, height: 1400 }, base });
  return { ...opened, world, net, row, from: 0, mark: 0, hints: 0, confirmed: false };
}
const sigs = (fx) => fx.net.writes.slice(fx.from).filter((w) => w.rpc !== "field_report_upsert").map((w) => w.sig);
async function waitBusy(fx, n = 1) {
  if (fx.row.noRead) await fx.page.locator(HINT).waitFor({ timeout: 6000 });
  else await until(() => fx.net.waves >= n, `第 ${n} 次讀數量（沒有進入等待，這格沒測到東西）`, 6000);
}
// 等待中做一件事：讀取的回覆會等這件事做完才放行；做之前如果已經送出＝時機不對，這格不算數
async function during(fx, action, sent = 0) {
  need(sent === null || sigs(fx).length === sent, `動作前就已送出：${sigs(fx)}`);
  if (fx.row.noRead) { await action(); return; }
  let release; const t = Date.now(); fx.net.holdRead = new Promise((r) => { release = r; });
  try { await action(); } finally { fx.net.holdRead = null; release(); }
  need(Date.now() - t < 2300, `等待中的動作花了 ${Date.now() - t}ms，超過 App 3 秒讀取上限，這格時機不算數`);
}
// 同一個提醒按 5 次「仍要做這張」都收不掉（例：單已不在，畫面改顯示錯誤）就停手，看有沒有送出。
// 之後畫面跳什麼就照正常人按：提醒→仍要做這張；確認卡→確認。直到安靜
async function settle(fx, { keep = true, quiet = 1800 } = {}) {
  const limit = Date.now() + 20000;
  let last = Date.now(), count = 0, open = 0, taps = 0;
  while (Date.now() - last < quiet) {
    need(Date.now() < limit, `20 秒還靜不下來（提醒一直重跳？累計 ${fx.hints} 次），已送 ${JSON.stringify(sigs(fx))}`);
    const n = await fx.page.locator(HINT).count();
    if (n > open) { fx.hints += n - open; last = Date.now(); taps = 0; }
    open = n;
    if (n && keep && taps < 5) { taps += 1; await sleep(80); if (await tap(fx, KEEP)) { await sleep(120); last = Date.now(); open = Math.min(open, await fx.page.locator(HINT).count()); } }
    else if (!n && fx.row.finish && !fx.confirmed && await fx.row.finish(fx)) { fx.confirmed = true; last = Date.now(); }
    if (sigs(fx).length !== count) { count = sigs(fx).length; last = Date.now(); }
    await sleep(60);
  }
}
const same = (fx, wanted, text) => { const got = sigs(fx); need(JSON.stringify(got) === JSON.stringify(wanted), `${text}：應送 ${wanted.length} 筆 ${JSON.stringify(wanted)}，實送 ${got.length} 筆 ${JSON.stringify(got)}`); };
async function withPage(row, opts, text, fn, before) {
  const fx = await start(row, opts);
  let bad = [];
  try {
    await before?.(fx); await row.open(fx);
    Object.assign(fx.net, { armed: true, waves: 0, lastWave: 0 }); fx.from = fx.net.writes.length; fx.mark = fx.net.requests.length;
    if (opts.both) await row.pickBoth(fx);
    await row.press(fx, 1);
    await fn(fx);
    bad = [...problems, ...fx.net.unknown.map((x) => `未知請求 ${x}`)];
  } finally { await fx.close(); }
  if (opts.expires) bad = bad.filter((x) => x.startsWith("未知請求"));
  need(!bad.length, `${text}：${bad.join("；")}`);
}
async function cancelHint(fx) {
  await fx.page.locator(HINT).waitFor({ timeout: 8000 });
  need(!sigs(fx).length, `提醒還沒回答就送出：${sigs(fx)}`);
  await click(fx, BACK); await settle(fx, { keep: false, quiet: 1500 });
  same(fx, [], "提醒按回去重選");
}
async function double(row, n) {
  for (const near of row.noRead ? [true] : [false, true]) await withPage(row, { near }, "連點", async (fx) => {
    const text = near ? "會跳提醒的單" : "不會跳提醒的單", rule = n === 2 ? row.differentIsSwitch : null;
    await waitBusy(fx);
    await during(fx, async () => { await row.again(fx, n); await sleep(60); if (n === 1) await row.again(fx, n); await sleep(60); });
    await settle(fx);
    const got = sigs(fx);
    if (rule) {
      need(!got.some((s) => s.includes(rule.never)), `${text}：已取消的第一張仍送出 ${JSON.stringify(got)}`);
      need(!got.length || JSON.stringify(got) === JSON.stringify(rule.atMost), `${text}：第二張送出內容不對 ${JSON.stringify(got)}`);
    } else if (n === 2 && row.oneOf) need(got.length <= 1 && got.every((s) => row.oneOf.includes(s)), `${text}：最多送 1 筆，實送 ${got.length} 筆 ${JSON.stringify(got)}`);
    else same(fx, row.expect(fx), text);
    need(fx.hints <= 1, `${text}：提醒開了 ${fx.hints} 個`);
  });
}
async function leave(row, act, text, allowed = []) {
  if (!row.everyWait) {
    await withPage(row, { near: Boolean(row.noRead) }, text, async (fx) => {
      await waitBusy(fx); await during(fx, () => act(fx)); await settle(fx);
      const got = sigs(fx).filter((s) => !allowed.includes(s));
      need(!got.length, `等待中${text}：應送 0 筆，實送 ${got.length} 筆 ${JSON.stringify(got)}`);
    });
    return "";
  }
  // 整批：每一段等待都要試。數量讀得到時只等一次；讀不到時每張送出前會再讀一次；勾兩張時第一張送完、第二張等待中離開
  const bad = [], waits = [];
  const attempt = async (label, opts, k) => {
    let reached = true;
    try {
      await withPage(row, opts, label, async (fx) => {
        await waitBusy(fx);
        if (k > 1) { await until(() => fx.net.waves >= k || sigs(fx).length, "下一段等待或送出", 8000); if (fx.net.waves < k) { reached = false; return; } }
        await during(fx, () => act(fx)); await settle(fx);
        const got = sigs(fx); need(!got.length, `應送 0 筆，實送 ${got.length} 筆 ${JSON.stringify(got)}`);
      });
      if (reached) waits.push(label);
    } catch (e) { bad.push(`${label}${text}：${e.message}`); }
    return reached;
  };
  await attempt("數量讀得到、第 1 段等待", {}, 1);
  for (let k = 1; k <= 3 && await attempt(`數量讀不到、第 ${k} 段等待`, { noQty: true }, k); k += 1);
  let second = true;
  try {
    await withPage(row, { noQty: true, both: true }, "勾兩張", async (fx) => {
      const first = row.expect(fx), last = first[first.length - 1];
      await until(() => sigs(fx).includes(last), "第一張送出", 15000);
      const from = fx.net.writes.slice(fx.from).find((w) => w.sig === last).waves; await until(() => fx.net.waves > from || sigs(fx).length > first.length, "第二張的等待或送出", 8000);
      if (fx.net.waves === from) { second = false; return; }
      await during(fx, () => act(fx), first.length); await settle(fx);
      const got = sigs(fx); need(got.length === first.length, `離開後不可再送後面的張，實送 ${JSON.stringify(got)}`);
    });
    if (second) waits.push("勾兩張、第二張等待");
  } catch (e) { bad.push(`勾兩張、第二張等待中${text}：${e.message}`); }
  need(!bad.length, bad.join("；"));
  return `測到：${waits.join("、")}${second ? "" : "；勾兩張時這一版第二張沒有等待，沒測到"}`;
}
const CELLS = {
  "double-same": (row) => double(row, 1),
  "double-diff": (row) => double(row, 2),
  async cancel(row) {
    if (row.cancelRead) await withPage(row, {}, "讀數量中按取消", async (fx) => { await waitBusy(fx); await during(fx, () => row.cancelRead(fx)); await settle(fx); same(fx, [], "讀數量中按取消"); });
    await withPage(row, { near: true }, "提醒按回去重選", cancelHint);
  },
  close: (row) => leave(row, (fx) => row.close(fx), "關窗"),
  switch: (row) => leave(row, async (fx) => { if (row.close) await row.close(fx); await (row.switchTo ? row.switchTo(fx) : row.open(fx, fx.world.other)); }, "換機台", row.switchAllowed),
  refresh: (row) => withPage(row, { near: Boolean(row.noRead) }, "單被拿掉", async (fx) => {
    await waitBusy(fx); await during(fx, async () => { await row.refresh.land(fx); await sleep(900); }); await settle(fx); same(fx, [], "單被拿掉");
  }, row.refresh.before),
  async normal(row) {
    await withPage(row, { near: true }, "正常送一次", async (fx) => {
      await fx.page.locator(HINT).waitFor({ timeout: 8000 }); need(!sigs(fx).length, `提醒前就送出：${sigs(fx)}`);
      await settle(fx, { quiet: 2500 }); same(fx, row.expect(fx), "正常送一次"); need(fx.hints === 1, `提醒應 1 次，實 ${fx.hints} 次`);
    });
    // 約定 H：接單前查不到數量的單，不可以接完單才跳提醒
    if (row === batchPool || row === single) await withPage(row, { near: true, uncloud: true }, "雲端還沒有的單", async (fx) => {
      await settle(fx, { quiet: 2500 }); need(!fx.hints, `雲端還沒有的單：先接單才跳提醒（${fx.hints} 次），已送 ${JSON.stringify(sigs(fx))}`); same(fx, row.expect(fx), "雲端還沒有的單");
    });
  },
  async retry(row) {
    const again = async (fx) => {
      fx.confirmed = false;
      if (row !== finishNext) { for (const x of [SHEET_X, HMC_X, PANEL_X]) if (await seen(fx, x)) await click(fx, x); await row.open(fx); }     // 收乾淨，照平常從頭再按一次
      await row.press(fx, 1); await settle(fx, { quiet: 2500 }); same(fx, row.expect(fx), "取消後再按");
    };
    if (row.cancelRead) await withPage(row, {}, "讀數量中取消後再按", async (fx) => { await waitBusy(fx); await during(fx, () => row.cancelRead(fx)); await settle(fx, { quiet: 1500 }); same(fx, [], "讀數量中取消當下"); await again(fx); });
    await withPage(row, { near: true }, "取消後再按", async (fx) => { await cancelHint(fx); await again(fx); });
  },
  // 約定 E：等待中鈕要變灰、寫「確認中」；回去重選後不可停在「確認中」
  busy: (row) => withPage(row, { near: true }, "鈕變灰", async (fx) => {
    const button = fx.page.locator(row.busy).first(), look = async () => ({ 灰: await button.isDisabled({ timeout: 1000 }).catch(() => "鈕不在畫面上"), 字: (await button.innerText({ timeout: 1000 }).catch(() => "")).trim() });
    let waiting;
    await waitBusy(fx); await during(fx, async () => { await sleep(150); waiting = await look(); });
    await cancelHint(fx);
    const after = await look();
    need(waiting.灰 === true && waiting.字.includes("確認中"), `等待中鈕應變灰寫「確認中」，實際 ${JSON.stringify(waiting)}`);
    need(!after.字.includes("確認中"), `取消後鈕沒恢復：${JSON.stringify(after)}`);
  }),
};

// ---------- 開關關閉：同一套按法在目前版本與 origin/main 各跑一次，請求要相同 ----------
const scrub = (value) => JSON.stringify(value).replace(/[0-9a-f]{8}-[0-9a-f]{4}-[48][0-9a-f]{3}-[89ab][0-9a-f]{3}-(?!0000)[0-9a-f]{12}/g, "<uuid>").replace(/20\d\d-\d\d-\d\dT[\d:.]+(?:Z|[+-]\d\d:\d\d)/g, "<時間>");
async function offRun(row, base, twice = false) {
  let out;
  await withPage(row, { near: true, flag: false, base }, `開關關閉 ${base || "目前版本"}`, async (fx) => {
    if (twice) await row.again(fx, 1);
    await settle(fx, { quiet: 2500 }); need(fx.hints === 0, "開關關閉不該有提醒");
    if (!twice) same(fx, row.expect(fx), `開關關閉 ${base || "目前版本"}`);
    const reads = fx.net.requests.slice(fx.mark).filter((r) => !WRITE[r.p.slice(5)]).map((r) => scrub([r.method, r.p, r.q, r.body]));
    out = { writes: fx.net.writes.slice(fx.from).map((w) => scrub([w.rpc, w.body])), reads: [...new Set(reads)].sort() };      // 輪詢次數會隨時間多一兩次，所以讀取比種類、寫入比順序與內容
  });
  return out;
}
async function offCell(row) {
  const main = await offRun(row, BASELINE), now = await offRun(row, "");
  need(main.reads.length && now.reads.length, `讀取是空的，不能算相同（底版 ${main.reads.length} 種、目前 ${now.reads.length} 種）`);
  need(main.writes.length && now.writes.length, `寫入是空的，不能算相同（底版 ${main.writes.length} 筆、目前 ${now.writes.length} 筆）`);
  need(JSON.stringify(now.writes) === JSON.stringify(main.writes), `寫入不同：${main.writes.map((w, i) => (w === now.writes[i] ? "" : `第 ${i + 1} 筆 main=${w} 目前=${now.writes[i]}`)).filter(Boolean).join("；")}（main ${main.writes.length} 筆、目前 ${now.writes.length} 筆）`);
  const more = now.reads.filter((x) => !main.reads.includes(x)), less = main.reads.filter((x) => !now.reads.includes(x));
  need(!more.length && !less.length, `讀取不同：多 ${more}；少 ${less}`);
  const main2 = await offRun(row, BASELINE, true), now2 = await offRun(row, "", true);
  need(now2.writes.length <= main2.writes.length, `連點保護變弱：main 送 ${main2.writes.length} 筆，目前 ${now2.writes.length} 筆 ${now2.writes}`);
  return `按一次：寫 ${now.writes.length} 筆、讀 ${now.reads.length} 種，相同；連點：main 寫 ${main2.writes.length} 筆、目前 ${now2.writes.length} 筆`;
}

// ---------- 換掉停工單（data-pool-replace-stopped）：不跳提醒，只跟其他入口共用同一台的鎖 ----------
const replaceButton = (n) => `[data-pool-replace-stopped="KEY-P${n}"]`;
const replaceRow = (machine) => ({
  id: "replace", name: "換掉停工單",
  world: () => makeWorld({ machine, other: machine === "A01" ? "A02" : "B06", near: false, role: "admin", extra: (w) => {
    w.stopped = w.be.add({ wo: "QA-S1", sn: 2, planned: 100, status: "pending", started: null, machine, queue: 1, ...(machine === "A01" ? LATHE : MILL) }); w.targets.push(pid(w.stopped)); } }),
  // 正式設定下，停工中的機台卡片不出「選擇工單」，這顆鈕平常走不到；關掉「選工單／開工分開」、機台主檔狀態＝暫停時才按得到
  cfg: { hmcFixedStagingEnabled: false, pickStartFlowMachines: [], pausedResumeMachines: [], stickyCardPickMachines: [] },
  open: async () => {}, press: async () => {}, finish: confirmStart,
});
const openPanel = (fx, m) => click(fx, `[data-card-select-open="${m}"]`);
const replaceCell = (machine, fn) => () => withPage(replaceRow(machine), {}, "換掉停工單", async (fx) => { fx.net.slowWrites = true; await fn(fx); need(!fx.hints, `換掉停工單不該跳提醒（${fx.hints} 次）`); });
const REPLACED = (n, m) => `換掉停工單 QA-P${n}/2@${m}`;
// 完工套用後 App 自己重讀工單卡；讓那次回覆在等待中才落地：剛完工那張離開、這台由「生產中」變「閒置」
const finishedReload = (fx) => { fx.beforeClaim = () => {
  const gates = ["/v_work_order_cards", "/v_machine_management_cards"].map((p) => fx.net.gate(p)); fx.gate = { release: () => gates.forEach((g) => g.release()) }; }; };
const EXTRA = [
  ["r-normal", "換掉停工單｜正常送一次、不跳提醒", replaceCell("A01", async (fx) => { await openPanel(fx, "A01"); await click(fx, replaceButton(1)); await settle(fx); same(fx, [REPLACED(1, "A01")], "正常送一次"); })],
  ["r-same", "換掉停工單｜連點同一張", replaceCell("A01", async (fx) => { await openPanel(fx, "A01"); await click(fx, replaceButton(1)); await tap(fx, replaceButton(1)); await tap(fx, replaceButton(1)); await settle(fx); same(fx, [REPLACED(1, "A01")], "連點同一張"); })],
  ["r-diff", "換掉停工單｜連點不同張", replaceCell("A01", async (fx) => { await openPanel(fx, "A01"); await click(fx, replaceButton(1)); await tap(fx, replaceButton(2)); await settle(fx); same(fx, [REPLACED(1, "A01")], "連點不同張"); })],
  ["r-start", "換掉停工單｜開工讀數量中，再按換掉停工單", replaceCell("A01", async (fx) => {
    await click(fx, cardButton("A01", 'data-station-cmd="start"')); await waitBusy(fx);
    await during(fx, async () => { await openPanel(fx, "A01"); await fx.page.locator(replaceButton(1)).waitFor({ timeout: 1500 }); await tap(fx, replaceButton(1)); }, null);
    await settle(fx, { quiet: 2500 }); const got = sigs(fx);
    need(got.length === 1 && [START("QA-S1", "A01"), REPLACED(1, "A01")].includes(got[0]), `兩個入口合計應送 1 筆，實送 ${got.length} 筆 ${JSON.stringify(got)}`); })],
  ["r-claim-first", "換掉停工單｜接單讀數量中，再按換掉停工單", replaceCell("B05", async (fx) => {
    await openPanel(fx, "B05"); await fx.page.locator(replaceButton(2)).waitFor(); await poolRow.press(fx, 1); await waitBusy(fx); await during(fx, () => tap(fx, replaceButton(2)), null);
    await settle(fx, { quiet: 2500 }); same(fx, ["接單 KEY-P1@B05"], "先接單、再換掉停工單"); })],
  ["r-replace-first", "換掉停工單｜換掉停工單送出中，再按接單", replaceCell("B05", async (fx) => {
    await openPanel(fx, "B05"); await click(fx, replaceButton(1)); await poolRow.again(fx, 2);
    await settle(fx, { quiet: 2500 }); same(fx, [REPLACED(1, "B05")], "先換掉停工單、再接單"); })],
  ...[["single-expired", "全部讀取都被拒", (net) => { net.expired = true; }], ["single-expired-mid", "清單已讀到、同一批的指令讀取才被拒", (net) => { net.expiredOn = "/station_commands"; }]].map(([col, how, expire]) => [col, `HMC 單張｜接到單後登入失效（${how}），重新登入後確認卡要關得掉`, () => withPage({ ...single, cfg: { oauthEnabled: false, supabaseUrl: "https://qafakenotrealproject.supabase.co", supabaseAnonKey: "test-only-not-a-real-key" } }, { expires: true }, "登入失效", async (fx) => {
    const { page } = fx, gate = page.locator("#machtileLoginGate");
    await until(() => sigs(fx).length, "接單送出", 8000); expire(fx.net);          // 接單已被收下，之後才失效
    await gate.locator("form").waitFor({ timeout: 12000 });
    await sleep(4000);          // 登出期間讓「等工廠確認」那幾次重讀先跑完，再重新登入（時間固定，不靠運氣）
    await gate.locator('[name="email"]').fill("operator"); await gate.locator('[name="password"]').fill("test-only"); await gate.locator('button[type="submit"]').click();
    await gate.waitFor({ state: "detached", timeout: 10000 }).catch(async () => { throw new Error(`重新登入後遮罩沒收：${(await gate.innerText()).replace(/\s+/g, " ").slice(0, 300)}｜${fx.net.requests.slice(-6).map((r) => r.method + r.p).join(",")}`); }); await sleep(3000);
    if (await seen(fx, SHEET_X)) {
      need(await page.locator(SHEET_X).first().isEnabled(), `重新登入 3 秒後，確認卡的關閉鈕仍是灰的；卡片：${(await page.locator("#machtileStationCmdSheet").innerText()).replace(/\s+/g, " ").slice(0, 160)}`);
      await click(fx, SHEET_X); await sleep(500); need(!await page.locator("#machtileStationCmdSheet").count(), "按了關閉，確認卡還在");
    }
    same(fx, ["接單 KEY-P1@B01"], "只接單、不可在背後開工"); })]),
  ["finish-reload", "完工後接下一張｜等待中清單重讀（上一張已關站、下一張仍在待做池），按一次就要接到", () => withPage(finishNext, {}, "清單重讀", async (fx) => {
    await waitBusy(fx); await during(fx, async () => { Object.assign(fx.world.next, { machine: "" }); fx.world.cur.off = true; fx.gate.release(); await sleep(900); });
    await settle(fx, { quiet: 2500 }); same(fx, finishNext.expect(fx), "清單重讀後按一次"); }, finishedReload)],
  ["finish-reloaded", "完工後接下一張｜清單先重讀完再按，按一次就要接到", () => withPage({ ...finishNext, press: async (fx) => {
    Object.assign(fx.world.next, { machine: "" }); fx.world.cur.off = true; fx.gate.release(); await sleep(1500); await click(fx, CLAIM_NEXT); } }, {}, "重讀完再按", async (fx) => {
    await settle(fx, { quiet: 2500 }); same(fx, finishNext.expect(fx), "重讀完再按一次"); }, finishedReload)],
];

// ---------- 主程式 ----------
await launch();
const rows = ROWS.filter((r) => !pick("row") || pick("row").has(r.id)), cols = args["off-only"] ? [] : COLS.filter(([c]) => !pick("col") || pick("col").has(c));
if (!args["no-off"] && !pick("col")) cols.push(["off", "開關關閉＝main"]);
const results = [];
for (const row of rows) for (const [col, label] of cols) {
  const t = Date.now(); let r;
  if (row.na?.[col]) r = { mark: "－", note: `不適用：${row.na[col]}` };
  else try { r = { mark: "綠", note: (await (col === "off" ? offCell(row) : CELLS[col](row))) || "" }; }
  catch (e) { r = { mark: "紅", note: String(e.message || e).replace(/\s+/g, " ").slice(0, 1500) }; }
  results.push({ row, col, ...r });
  console.log(`${r.mark}｜${row.name}｜${label}${r.note ? `｜${r.note}` : ""}（${((Date.now() - t) / 1000).toFixed(1)}s）`);
}
if (!args["off-only"] && (!pick("row") || pick("row").has("extra"))) for (const [col, label, run] of EXTRA.filter(([c]) => !pick("col") || pick("col").has(c))) {
  let r; try { await run(); r = { mark: "綠", note: "" }; } catch (e) { r = { mark: "紅", note: String(e.message || e).replace(/\s+/g, " ").slice(0, 600) }; }
  results.push({ row: "extra", col, ...r });
  console.log(`${r.mark}｜${label}${r.note ? `｜${r.note}` : ""}`);
}
console.log(`\n| 呼叫位置 | ${cols.map(([, l]) => l).join(" | ")} |\n|---|${cols.map(() => "---").join("|")}|`);
for (const row of rows) console.log(`| ${row.name} | ${cols.map(([c]) => results.find((r) => r.row === row && r.col === c).mark).join(" | ")} |`);
const count = (mark) => results.filter((r) => r.mark === mark).length;
if (unknownAll.size) console.log(`未知請求：\n${[...unknownAll].join("\n")}`);
const code = count("紅") || !results.length ? 1 : 0;
console.log(`\n綠 ${count("綠")}、紅 ${count("紅")}、不適用 ${count("－")}；結束碼 ${code}`);
process.exit(code);
