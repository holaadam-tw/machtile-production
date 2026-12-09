// 純邏輯測試，無相依：repo 根目錄執行 `node cardEstimateCore.test.js`
const c = require("./cardEstimateCore.js");
let pass = 0, fail = 0;
const eq = (name, got, want) => {
  const g = JSON.stringify(got), w = JSON.stringify(want);
  if (g === w) { pass++; console.log("  PASS " + name); }
  else { fail++; console.log("  FAIL " + name + "\n        got  " + g + "\n        want " + w); }
};

console.log("== 常數 ==");
eq("一天可加工 430 分", c.WORK_MINUTES_PER_DAY, 430);
eq("預設上下料：車床 60、銑床 180、臥式 180（待拍板）", [c.DEFAULT_LOAD_UNLOAD_SECONDS.lathe, c.DEFAULT_LOAD_UNLOAD_SECONDS.mill, c.DEFAULT_LOAD_UNLOAD_SECONDS.hmc], [60, 180, 180]);
eq("至少 3 筆才採用實績", c.MIN_SAMPLES, 3);

console.log("== 車床／銑床判斷 ==");
eq("正式庫「車床」→ lathe", c.machineKind({ type: "車床" }), "lathe");
eq("正式庫「加工中心」→ mill", c.machineKind({ type: "加工中心" }), "mill");
eq("正式庫「臥式加工中心」→ hmc", c.machineKind({ type: "臥式加工中心" }), "hmc");
eq("「銑床」→ mill", c.machineKind({ type: "銑床" }), "mill");
eq("「五軸」→ mill", c.machineKind({ type: "五軸" }), "mill");
eq("「車銑複合」→ lathe", c.machineKind({ type: "車銑複合" }), "lathe");
eq("英文 lathe／mill", [c.machineKind({ type: "lathe" }), c.machineKind({ type: "milling" })], ["lathe", "mill"]);
eq("機型 other＋課別 車床課 → lathe", c.machineKind({ type: "other", department: "車床課" }), "lathe");
eq("機型 other＋課別 銑床課 → mill", c.machineKind({ type: "other", department: "銑床課" }), "mill");
eq("名稱帶 HMC → hmc", c.machineKind({ type: "other", name: "HMC-01" }), "hmc");
eq("view 欄位名稱（machine_type／department_name）也可以", c.machineKind({ machine_type: "加工中心", department_name: "" }), "mill");
eq("分不出來 → unknown", c.machineKind({ type: "外包站" }), "unknown");
eq("空值 → unknown", c.machineKind(null), "unknown");
eq("unknown 預設上下料用銑床值 180", c.defaultLoadUnloadSeconds("unknown"), 180);

console.log("== productKey ==");
eq("圖號優先", c.productKey({ drawingNo: "dwg-1", partNo: "P-1", partName: "本體", processName: "車削" }), "DWG-1|車削");
eq("沒圖號用品號（正式庫 73/74 張單只有品號）", c.productKey({ drawingNo: null, partNo: "MPW-01-03", partName: "止油閥座", processName: "車削" }), "MPW-01-03|車削");
eq("「-」當沒有，退到品名", c.productKey({ drawingNo: "-", partNo: "", partName: "止油閥座", processName: "車削" }), "止油閥座|車削");
eq("沒有工序名稱 → null", c.productKey({ partNo: "X", processName: "" }), null);
eq("沒有任何品項 → null", c.productKey({ processName: "車削" }), null);

console.log("== median ==");
eq("奇數個", c.median([5, 1, 3]), 3);
eq("偶數個取中間兩個平均", c.median([4, 1, 3, 2]), 2.5);
eq("空 → null", c.median([]), null);
eq("中位數不被離群值拉走（平均會是 1020）", c.median([60, 70, 80, 90, 4800]), 80);

console.log("== perPieceSeconds ==");
const t0 = "2026-10-02T00:00:00.000Z";
const at = (sec) => new Date(Date.parse(t0) + sec * 1000).toISOString();
eq("10 件 1000 秒 → 100 秒／件", c.perPieceSeconds({ completed_qty: 8, defect_qty: 2, started_at: t0, ended_at: at(1000) }), 100);
eq("沒數量 → null", c.perPieceSeconds({ completed_qty: 0, defect_qty: 0, started_at: t0, ended_at: at(1000) }), null);
eq("沒開始時間 → null", c.perPieceSeconds({ completed_qty: 3, started_at: null, ended_at: at(1000) }), null);
eq("時間倒退 → null", c.perPieceSeconds({ completed_qty: 3, started_at: at(10), ended_at: t0 }), null);
eq("每件超過 1 小時 → null（跨夜）", c.perPieceSeconds({ completed_qty: 2, started_at: t0, ended_at: at(2 * 3601) }), null);
eq("剛好 1 小時 → 收", c.perPieceSeconds({ completed_qty: 1, started_at: t0, ended_at: at(3600) }), 3600);

console.log("== buildLoadUnloadStats ==");
{
  const keys = new Map([["pA", "MPW-01-03|車削"], ["pB", "MPW-01-03|車削"], ["pC", "OTHER|銑削"]]);
  const rows = [
    // pA：先填機台加工時間 100 秒（0/0 只改時間），之後三次報工
    { process_id: "pA", created_at: "2026-10-01T01:00:00Z", completed_qty: 0, defect_qty: 0, cycle_time_seconds: 100, started_at: t0, ended_at: t0 },
    { process_id: "pA", created_at: "2026-10-01T02:00:00Z", completed_qty: 10, defect_qty: 0, started_at: t0, ended_at: at(10 * 180) },   // 180/件 → 上下料 80
    { process_id: "pA", created_at: "2026-10-01T03:00:00Z", completed_qty: 9, defect_qty: 1, started_at: t0, ended_at: at(10 * 190) },    // 190/件 → 90
    { process_id: "pA", created_at: "2026-10-01T04:00:00Z", completed_qty: 2, defect_qty: 0, started_at: t0, ended_at: at(2 * 3000) },    // 3000/件 → 2900（跨午休，中位數會忽略）
    // pB：另一張單同產品同工序；機台加工時間後來改成 150
    { process_id: "pB", created_at: "2026-10-02T01:00:00Z", completed_qty: 5, defect_qty: 0, cycle_time_seconds: 150, started_at: t0, ended_at: at(5 * 220) }, // 220 → 70
    { process_id: "pB", created_at: "2026-10-02T02:00:00Z", completed_qty: 5, defect_qty: 0, started_at: t0, ended_at: at(5 * 120) },    // 120 < 150 → 推算 < 0，整筆排除
    { process_id: "pB", created_at: "2026-10-02T03:00:00Z", completed_qty: 1, defect_qty: 0, started_at: t0, ended_at: at(4000) },        // 每件 > 1 小時，排除
    // pC：沒填機台加工時間 → 只有實際每件時間，沒有上下料樣本
    { process_id: "pC", created_at: "2026-10-02T02:00:00Z", completed_qty: 4, defect_qty: 0, started_at: t0, ended_at: at(4 * 300) },
    // 不認得的工序（不在 key 表）→ 不算
    { process_id: "pZ", created_at: "2026-10-02T02:00:00Z", completed_qty: 4, defect_qty: 0, cycle_time_seconds: 10, started_at: t0, ended_at: at(400) },
  ];
  const stats = c.buildLoadUnloadStats(rows, keys);
  const s = stats.get("MPW-01-03|車削");
  eq("跨工單累積（pA＋pB 同一個 key）", s.loadUnloadSamples.slice().sort((a, b) => a - b), [70, 80, 90, 2900]);
  eq("當時的機台加工時間：pB 用 150，不是 pA 的 100", s.loadUnloadSamples.includes(70), true);
  eq("實際每件時間樣本（推算 < 0、> 1 小時的整筆不算）", s.perPieceSamples.slice().sort((a, b) => a - b), [180, 190, 220, 3000]);
  eq("排除 2 筆（< 0、> 1 小時）", s.excluded, 2);
  eq("沒填機台加工時間 → 沒有上下料樣本", stats.get("OTHER|銑削").loadUnloadSamples, []);
  eq("沒填機台加工時間 → 仍有實際每件時間", stats.get("OTHER|銑削").perPieceSamples, [300]);
  eq("不認得的工序不進統計", stats.size, 2);
  eq("keyOfProcess 也可以是物件", c.buildLoadUnloadStats(rows, { pC: "K" }).get("K").perPieceSamples, [300]);
  eq("keyOfProcess 也可以是函式", c.buildLoadUnloadStats(rows, (pid) => (pid === "pC" ? "K" : null)).size, 1);
  eq("報工順序亂也照 created_at 算當時的時間", c.buildLoadUnloadStats(rows.slice().reverse(), keys).get("MPW-01-03|車削").loadUnloadSamples.slice().sort((a, b) => a - b), [70, 80, 90, 2900]);

  console.log("== resolveLoadUnload ==");
  // 實績校正只用在非車床（車床上下料固定 1 分鐘，owner 2026-12-08）
  const r = c.resolveLoadUnload({ kind: "mill", stats: s });
  eq("≥ 3 筆 → 實績中位數（(80+90)/2＝85），不是平均（785）", [r.source, r.seconds, r.samples], ["actual", 85, 4]);
  eq("實際每件時間中位數 (190+220)/2＝205", r.actualPerPieceSec, 205);
  eq("標籤：實績", c.loadUnloadLabel(r), "上下料 1分25秒（實績 4 次）");
  const few = c.resolveLoadUnload({ kind: "mill", stats: { loadUnloadSamples: [80, 90], perPieceSamples: [180, 190] } });
  eq("只有 2 筆 → 用預設 銑床 180", [few.source, few.seconds, few.samples], ["default", 180, 2]);
  eq("樣本不足（< 3 筆）時不給實際每件時間（卡片不顯示實際約 N 個／天，owner 2026-10-02）", few.actualPerPieceSec, null);
  eq("標籤：預設", c.loadUnloadLabel(few), "上下料 3分（預設）");
  eq("車床：上下料固定 1 分鐘、不用實績", [c.resolveLoadUnload({ kind: "lathe", stats: s }).source, c.resolveLoadUnload({ kind: "lathe", stats: s }).seconds], ["fixed", 60]);
  const none = c.resolveLoadUnload({ kind: "mill", stats: null });
  eq("沒有樣本 → 銑床預設 180", [none.source, none.seconds, none.actualPerPieceSec, none.actualSamples], ["default", 180, null, 0]);
  eq("臥式 → 180（暫同銑床）", c.resolveLoadUnload({ kind: "hmc" }).seconds, 180);
  eq("不認得的 kind → unknown 180", [c.resolveLoadUnload({ kind: "weird" }).kind, c.resolveLoadUnload({ kind: "weird" }).seconds], ["unknown", 180]);
}

console.log("== dailyEstimate（公式）==");
eq("車床：430 分 ÷（95 秒＋60 秒）＝ 166", c.dailyEstimate(95, 60), 166);
eq("銑床：430 分 ÷（600 秒＋180 秒）＝ 33", c.dailyEstimate(600, 180), 33);
eq("上下料 0 ＝ 舊公式（430 分 ÷ 機台時間）", c.dailyEstimate(95, 0), 271);
eq("可傳入別的分鐘數（中午 210）", c.dailyEstimate(95, 60, c.NOON_MINUTES), 81);
eq("沒有機台加工時間 → null", [c.dailyEstimate(0, 60), c.dailyEstimate(null, 60), c.dailyEstimate("x", 60)], [null, null, null]);
eq("很慢也至少 1 件", c.dailyEstimate(40000, 180), 1);
eq("上下料負值當 0", c.dailyEstimate(95, -10), 271);
eq("實際約 N 個／天＝430 分 ÷ 實際每件時間", c.actualDailyEstimate(190), 135);
eq("沒有實際樣本 → null", c.actualDailyEstimate(null), null);

console.log("== formatDuration ==");
eq("80 秒", c.formatDuration(80), "1分20秒");
eq("60 秒", c.formatDuration(60), "1分");
eq("45 秒", c.formatDuration(45), "45秒");
eq("無效 → -", [c.formatDuration(null), c.formatDuration("x"), c.formatDuration(-1)], ["-", "-", "-"]);

console.log("== 今日開工狀態 ==");
{
  // 現在＝台灣 2026-10-02 10:00（UTC 02:00）
  const now = Date.parse("2026-10-02T02:00:00Z");
  eq("今天 00:00（台灣）", c.todayStartIso(now), "2026-10-01T16:00:00.000Z");
  const rows = [
    { process_id: "p1", report_type: "dailyStart", ended_at: "2026-10-02T00:05:00Z", created_at: "2026-10-02T00:05:01Z", operator_ids: ["u1"], user_id: "u9" }, // 08:05
    { process_id: "p2", report_type: "dailyStart", ended_at: "2026-10-02T00:10:00Z", created_at: "2026-10-02T00:10:01Z", user_id: "u2" },
    { process_id: "p2", report_type: "finish", ended_at: "2026-10-02T09:00:00Z", created_at: "2026-10-02T09:00:01Z", user_id: "u2" },                    // 17:00
    { process_id: "p3", report_type: "dailyStart", ended_at: "2026-10-01T15:59:00Z", created_at: "2026-10-01T15:59:01Z", user_id: "u3" },                // 昨天 23:59
    { process_id: "p4", report_type: "noon", ended_at: "2026-10-02T04:00:00Z", created_at: "2026-10-02T04:00:01Z", user_id: "u4" },                      // 中午報工不算
    { process_id: "p5", report_type: "dailyStart", ended_at: null, created_at: "2026-10-02T00:30:00Z", user_id: "u5" },                                  // 沒 ended_at 用 created_at
  ];
  const m = c.todayStatusByProcess(rows, now);
  const names = { u1: "王小明", u2: "李大華", u5: "陳一" };
  const label = (pid) => c.todayStatusLabel(m.get(pid), (id) => names[id]);
  eq("開工：時間＋報工人（operator_ids 第一位優先）", label("p1"), { tone: "started", text: "今日已開工 08:05・王小明" });
  eq("同一道先開工後完工 → 取最新：完工 17:00", label("p2"), { tone: "finished", text: "今日已完工 17:00" });
  eq("昨天的開工不算 → 今日尚未開工", label("p3"), { tone: "none", text: "今日尚未開工" });
  eq("中午報工不算", m.has("p4"), false);
  eq("沒有 ended_at 用 created_at（08:30）", label("p5"), { tone: "started", text: "今日已開工 08:30・陳一" });
  eq("找不到姓名 → 只顯示時間", c.todayStatusLabel(m.get("p1"), () => ""), { tone: "started", text: "今日已開工 08:05" });
  eq("報工順序亂也取最新", c.todayStatusLabel(c.todayStatusByProcess(rows.slice().reverse(), now).get("p2")).tone, "finished");
}

console.log(`\n${pass} passed, ${fail} failed`);
// ---- 加工費／每日產值（owner 2026-12-08）----
{
  const c = require("./cardEstimateCore.js");
  const assert = require("node:assert/strict");
  assert.deepEqual(c.machiningFee(160, "lathe"), { minutes: 3, rate: 6, raw: 18, fee: 20 }); // A01 2分40秒 → 20 元
  assert.equal(c.machiningFee(435, "lathe").fee, 50); // 7分15秒 → 8 分 48 → 50
  assert.equal(c.machiningFee(450, "lathe").fee, 50); // 7分30秒
  assert.equal(c.machiningFee(120, "lathe").fee, 15); // 剛好 2 分 → 12 → 15（owner：12 最多進位到 15）
  assert.equal(c.machiningFee(400, "lathe").fee, 45); // 6分40秒 → 7 分 → 42 → 45
  assert.equal(c.machiningFee(600, "lathe").fee, 60); // 10 分 → 60（剛好整 5 不再進位）
  assert.equal(c.machiningFee(160, "mill"), null);    // 銑床還沒單價
  assert.equal(c.machiningFee(null, "lathe"), null);
  assert.equal(c.machiningFee(0, "lathe"), null);
  assert.equal(c.dailyProductionValue(59, 20), 1180);
  assert.equal(c.dailyProductionValue(null, 20), null);
  assert.equal(c.dailyProductionValue(59, null), null);
  console.log("machiningFee / dailyProductionValue OK");
  // 實績上下料偏長（正式 A01 12/08：機台 160 秒、實際每件 380／425／447／509 → 上下料中位數 276 秒 > 2×60）→ 用預設
  const reps = [380, 425, 447, 509].map((per, i) => ({ process_id: "p", created_at: `2026-12-0${i + 2}T00:00:00Z`, cycle_time_seconds: i === 0 ? 160 : null, completed_qty: 10, defect_qty: 0, started_at: "2026-12-01T00:00:00Z", ended_at: new Date(Date.parse("2026-12-01T00:00:00Z") + per * 10000).toISOString() }));
  const st = c.buildLoadUnloadStats(reps, () => "K");
  const lu = c.resolveLoadUnload({ kind: "lathe", stats: st.get("K") });
  // 車床上下料固定 1 分鐘（owner 12/08），不用實績
  const luMill = c.resolveLoadUnload({ kind: "mill", stats: { loadUnloadSamples: [400, 500, 600], perPieceSamples: [] } });
  assert.equal(luMill.source, "outlier"); assert.equal(luMill.seconds, 180); assert.equal(luMill.actualSeconds, 500);
  assert.equal(lu.source, "fixed"); assert.equal(lu.seconds, 60);
  assert.equal(c.dailyEstimate(160, lu.seconds), 117);   // 25800 ÷ (160+60)

  assert.equal(c.loadUnloadLabel(lu), "上下料 1分");
  assert.deepEqual(c.shiftEstimates(160, 60, "lathe"), [{ hours: 8, qty: 130 }, { hours: 11, qty: 180 }]); // A01：28800÷220、39600÷220
  assert.deepEqual(c.shiftEstimates(435, 60, "lathe"), [{ hours: 8, qty: 58 }, { hours: 11, qty: 80 }]);  // A02
  assert.equal(c.shiftEstimates(600, 180, "mill"), null);
  console.log("outlier load/unload OK");
  // ---- 車床 660 分＋實際＝每天實報件數平均（owner 2026-12-08）----
  assert.equal(c.workMinutesFor("lathe"), 660);
  assert.equal(c.workMinutesFor("mill"), 430);
  assert.equal(c.dailyEstimate(160, 60, c.workMinutesFor("lathe")), 180); // A01 39600 ÷ 220
  assert.equal(c.dailyEstimate(435, 60, c.workMinutesFor("lathe")), 80);  // A02 39600 ÷ 495（實際 63–84）
  assert.equal(c.dailyEstimate(1140, 60, c.workMinutesFor("lathe")), 33); // A05 39600 ÷ 1200（實際 25–31）
  // 正式 A01 CRG-03-01 報工（台灣時間）：12/04 10:27 起 1＋49＋27＝77、12/07 70＋37＝107 → 平均 92
  const tw = (s) => new Date(`${s}+08:00`).toISOString();
  const a01 = [
    ["2026-12-04T10:27:54", "2026-12-04T10:28:32", 1], ["2026-12-04T10:28:32", "2026-12-04T16:33:11", 49], ["2026-12-04T16:33:11", "2026-12-04T20:22:13", 27],
    ["2026-12-07T08:17:42", "2026-12-07T16:33:26", 70], ["2026-12-07T16:33:26", "2026-12-07T20:27:58", 37],
    // 下午才開工的日子不算整天
    ["2026-12-05T13:00:00", "2026-12-05T20:00:00", 20],
    // 今天還沒做完不算
    ["2026-12-08T08:10:00", "2026-12-08T12:00:00", 30],
  ].map(([s, e, q]) => ({ process_id: "p1", started_at: tw(s), ended_at: tw(e), completed_qty: q, defect_qty: 0 }));
  const now = Date.parse(tw("2026-12-08T16:00:00"));
  const da = c.buildDailyActualStats(a01, () => "CRG|N2", now).get("CRG|N2");
  assert.deepEqual(da.days, [{ date: "2026-12-04", qty: 77 }, { date: "2026-12-07", qty: 107 }]);
  assert.equal(da.average, 92);
  assert.equal(da.singleDay, false);
  assert.equal(da.todayQty, 30); // 今天不併入平均
  // 只有 1 個整天：可顯示平均，但明確標記為單日
  const oneDay = c.buildDailyActualStats(a01.slice(3, 5), () => "K", now).get("K");
  assert.equal(oneDay.average, 107);
  assert.equal(oneDay.singleDay, true);
  assert.equal(oneDay.todayQty, 0);
  // 0 個整天、今天有量：只有 todayQty，不產生平均或達成率
  const todayOnly = c.buildDailyActualStats(a01.slice(6), () => "K", now).get("K");
  assert.deepEqual(todayOnly.days, []);
  assert.equal(todayOnly.average, null);
  assert.equal(todayOnly.singleDay, false);
  assert.equal(todayOnly.todayQty, 30);
  // 0 個整天且今天 0：沒有虛構的 0 平均
  assert.equal(c.buildDailyActualStats([], () => "K", now).get("K"), undefined);
  // 台灣午夜邊界：23:59:59 是歷史日，00:00:00 起只算 todayQty
  const midnight = c.buildDailyActualStats([
    { process_id: "p1", started_at: tw("2026-12-07T08:00:00"), ended_at: tw("2026-12-07T23:59:59"), completed_qty: 11, defect_qty: 1 },
    { process_id: "p1", started_at: tw("2026-12-08T00:00:00"), ended_at: tw("2026-12-08T00:00:00"), completed_qty: 7, defect_qty: 1 },
  ], () => "MIDNIGHT", Date.parse(tw("2026-12-08T00:00:01"))).get("MIDNIGHT");
  assert.deepEqual(midnight.days, [{ date: "2026-12-07", qty: 12 }]);
  assert.equal(midnight.average, 12);
  assert.equal(midnight.singleDay, true);
  assert.equal(midnight.todayQty, 8);
  // 超過 14 天的不算
  assert.equal(c.buildDailyActualStats(a01, () => "K", Date.parse(tw("2026-12-30T16:00:00"))).get("K"), undefined);
  console.log("lathe 660 / daily actual OK");
}

{
  const keys = new Map([["p1", "PART|車削"], ["p2", "PART|車削"]]);
  const history = c.buildCycleTimeHistory([
    { process_id: "p2", machine_id: "A03", user_id: "u2", cycle_time_seconds: 450, created_at: "2026-12-03T01:00:00Z" },
    { process_id: "p1", machine_id: "A02", user_id: "u1", cycle_time_seconds: 435, created_at: "2026-12-01T01:00:00Z" },
    { process_id: "p1", machine_id: "A04", cycle_time_seconds: 400, created_at: "2026-12-02T01:00:00Z" },
  ], keys).get("PART|車削");
  eq("跨機台同產品履歷依時間排序", history.map((x) => [x.machineId, x.seconds]), [["A02", 435], ["A04", 400], ["A03", 450]]);
  eq("第一筆沒有差值", history[0].diffSeconds, null);
  eq("第二筆秒數差值", history[1].diffSeconds, -35);
  eq("第二筆百分比差值", Math.round(history[1].diffPercent * 100) / 100, -8.05);
  eq("第三筆秒數差值", history[2].diffSeconds, 50);
  eq("第三筆百分比差值", history[2].diffPercent, 12.5);
  console.log("cycle history sorting / delta OK");
}

{
  const tw = (s) => `${s}+08:00`;
  const keys = new Map([["equal", "EQUAL"], ["upper", "UPPER"], ["period", "PERIOD"], ["invalid", "INVALID"], ["parallel", "PARALLEL"], ["history", "HISTORY"], ["red", "RED"], ["yellow", "YELLOW"], ["today", "TODAY"], ["lunch", "LUNCH"], ["missingStart", "MISSING_START"], ["missingEnd", "MISSING_END"]]);
  const rows = [
    // 3600 / 12 = 300，恰好等於機台時間。
    { process_id: "equal", machine_id: "A01", completed_qty: 12, defect_qty: 0, started_at: tw("2026-12-01T08:00:00"), ended_at: tw("2026-12-01T09:00:00") },
    // 3600 / 15 = 240，恰好等於 (100 + 60) × 1.5。
    { process_id: "upper", machine_id: "A01", completed_qty: 15, defect_qty: 0, started_at: tw("2026-12-02T08:00:00"), ended_at: tw("2026-12-02T09:00:00") },
    { process_id: "period", machine_id: "A01", completed_qty: 10, defect_qty: 0, started_at: tw("2026-12-03T09:00:00"), ended_at: tw("2026-12-03T10:00:00") },
    { process_id: "period", machine_id: "A01", completed_qty: 12, defect_qty: 0, started_at: tw("2026-12-04T13:00:00"), ended_at: tw("2026-12-04T14:00:00") },
    { process_id: "invalid", machine_id: "A01", completed_qty: 2, defect_qty: 0, started_at: tw("2026-12-05T23:30:00"), ended_at: tw("2026-12-06T00:30:00") },
    { process_id: "invalid", machine_id: "A01", completed_qty: 2, defect_qty: 0, started_at: tw("2026-12-07T10:00:00"), ended_at: tw("2026-12-07T09:00:00") },
    { process_id: "parallel", machine_id: "A01", completed_qty: 10, defect_qty: 0, started_at: tw("2026-12-06T08:00:00"), ended_at: tw("2026-12-06T09:00:00") },
    { process_id: "parallel", machine_id: "A02", completed_qty: 20, defect_qty: 0, started_at: tw("2026-12-06T08:00:00"), ended_at: tw("2026-12-06T10:00:00") },
    { process_id: "history", machine_id: "A01", completed_qty: 10, defect_qty: 0, started_at: tw("2026-12-01T08:00:00"), ended_at: tw("2026-12-01T09:00:00") },
    { process_id: "history", machine_id: "A01", completed_qty: 24, defect_qty: 0, started_at: tw("2026-12-03T08:00:00"), ended_at: tw("2026-12-03T09:00:00") },
    { process_id: "red", machine_id: "A02", completed_qty: 12, defect_qty: 0, started_at: tw("2026-12-01T08:00:00"), ended_at: tw("2026-12-01T09:00:00") },
    { process_id: "yellow", machine_id: "A03", completed_qty: 10, defect_qty: 0, started_at: tw("2026-12-02T08:00:00"), ended_at: tw("2026-12-02T09:00:00") },
    { process_id: "today", machine_id: "A04", completed_qty: 99, defect_qty: 0, started_at: tw("2026-12-09T08:00:00"), ended_at: tw("2026-12-09T09:00:00") },
    // 橫跨午休共 5 小時，扣 1 小時後 / 40 = 360 秒。
    { process_id: "lunch", machine_id: "A05", completed_qty: 40, defect_qty: 0, started_at: tw("2026-12-05T10:00:00"), ended_at: tw("2026-12-05T15:00:00") },
    { process_id: "missingStart", machine_id: "A06", completed_qty: 5, defect_qty: 1, started_at: null, ended_at: tw("2026-12-06T09:00:00") },
    { process_id: "missingEnd", machine_id: "A07", completed_qty: 4, defect_qty: 1, started_at: tw("2026-12-07T08:00:00"), ended_at: null, created_at: tw("2026-12-07T09:00:00") },
  ];
  const h = (seconds, at) => ({ seconds, at, atMs: Date.parse(at) });
  const histories = new Map([
    ["EQUAL", [h(300, tw("2026-11-30T12:00:00"))]],
    ["UPPER", [h(100, tw("2026-11-30T12:00:00"))]],
    ["PERIOD", [h(200, tw("2026-11-30T12:00:00"))]],
    ["INVALID", [h(200, tw("2026-11-30T12:00:00"))]],
    ["PARALLEL", [h(200, tw("2026-11-30T12:00:00"))]],
    ["HISTORY", [h(100, tw("2026-12-02T12:00:00")), h(200, tw("2026-12-04T12:00:00"))]],
    ["RED", [h(400, tw("2026-11-30T12:00:00")), h(200, tw("2026-12-02T12:00:00"))]],
    ["YELLOW", [h(100, tw("2026-11-30T12:00:00")), h(500, tw("2026-12-03T12:00:00"))]],
    ["TODAY", [h(100, tw("2026-11-30T12:00:00"))]],
    ["LUNCH", [h(300, tw("2026-11-30T12:00:00"))]],
    ["MISSING_START", [h(200, tw("2026-11-30T12:00:00"))]],
    ["MISSING_END", [h(200, tw("2026-11-30T12:00:00"))]],
  ]);
  const checks = c.buildDailyCycleChecks(rows, keys, histories, Date.parse(tw("2026-12-09T16:00:00")));
  eq("慢很多門檻常數", c.CYCLE_CHECK_SLOW_FACTOR, 1.5);
  eq("等於機台時間仍合理", [checks.get("EQUAL")[0].actualSeconds, checks.get("EQUAL")[0].status], [300, "合理"]);
  eq("等於黃燈上限仍合理", [checks.get("UPPER")[0].actualSeconds, checks.get("UPPER")[0].status], [240, "合理"]);
  eq("只上午／只下午不扣午休", checks.get("PERIOD").map((x) => x.actualSeconds), [360, 300]);
  eq("跨日與 ended<started 都不當 0", checks.get("INVALID").map((x) => [x.actualSeconds, x.status]), [[null, "無法判斷"], [null, "無法判斷"]]);
  eq("同日兩台機分開", checks.get("PARALLEL").map((x) => [x.machineId, x.qty, x.actualSeconds]), [["A01", 10, 360], ["A02", 20, 360]]);
  eq("當時未填為灰", [checks.get("HISTORY")[0].cycleSeconds, checks.get("HISTORY")[0].tone, checks.get("HISTORY")[0].status], [null, "unknown", "無法判斷（當時未填）"]);
  eq("當天前改過值使用舊值", [checks.get("HISTORY")[1].cycleSeconds, checks.get("HISTORY")[1].actualSeconds], [100, 150]);
  eq("紅燈：實際每件小於當時機台時間", [checks.get("RED")[0].actualSeconds, checks.get("RED")[0].cycleSeconds, checks.get("RED")[0].status, checks.get("RED")[0].tone], [300, 400, "填的時間可能太長", "bad"]);
  eq("黃燈：實際每件大於（當時機台時間＋60）×1.5", [checks.get("YELLOW")[0].actualSeconds, checks.get("YELLOW")[0].cycleSeconds, checks.get("YELLOW")[0].status, checks.get("YELLOW")[0].tone], [360, 100, "實際慢很多（停機／等料／時間填太短？）", "warn"]);
  eq("今天不算", checks.has("TODAY"), false);
  eq("跨午休扣一小時", checks.get("LUNCH")[0].actualSeconds, 360);
  eq("缺開始時間為灰、不當 0", [checks.get("MISSING_START")[0].actualSeconds, checks.get("MISSING_START")[0].status, checks.get("MISSING_START")[0].tone, checks.get("MISSING_START")[0].qty], [null, "無法判斷", "unknown", 6]);
  eq("缺結束時間為灰、不當 0", [checks.get("MISSING_END")[0].actualSeconds, checks.get("MISSING_END")[0].status, checks.get("MISSING_END")[0].tone, checks.get("MISSING_END")[0].qty], [null, "無法判斷", "unknown", 5]);
  console.log("daily cycle checks boundaries / invalid ranges / machines / historical values OK");
}

process.exit(fail ? 1 : 0);
