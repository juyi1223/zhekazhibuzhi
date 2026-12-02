/*
 * 《这卡办得值不值》计算模型测试
 * 运行：node test/calc.test.js        （零依赖）
 * 指定随机种子：node test/calc.test.js 12345
 *
 * 分 12 组：
 *   A 常量与取整工具        B 三个基准用例（含手算过程）   C 各卡型细节
 *   D 结论灯规则与临界值    E 输入校验                     F 边界情况
 *   G 显示格式              H 办卡前不变量（随机）         I 办卡后（固定“今天”）
 *   J 办卡后不变量（随机）  K 反推法：要回本至少多久去一次（排在 H 之后运行）
 *   L 评分（加分制）
 */
'use strict';
const C = require('../js/calc.js');

// ───────────────────────── 迷你测试框架 ─────────────────────────
let passed = 0, failed = 0, assertions = 0;
const failures = [];
let currentGroup = '';
const groupStats = {};
function group(name) { currentGroup = name; groupStats[name] = { pass: 0, fail: 0 }; }
function test(name, fn) {
  try { fn(); passed++; groupStats[currentGroup].pass++; }
  catch (e) {
    failed++; groupStats[currentGroup].fail++;
    failures.push(`[${currentGroup}] ${name}\n      ${e && e.stack ? e.stack.split('\n').slice(0, 3).join('\n      ') : e}`);
  }
}
function fail(msg) { throw new Error(msg); }
function ok(cond, msg) { assertions++; if (!cond) fail(msg || '条件不成立'); }
function eq(actual, expected, msg) {
  assertions++;
  if (!Object.is(actual, expected)) fail(`${msg || ''} 期望 ${JSON.stringify(expected)}，实际 ${JSON.stringify(actual)}`);
}
function near(actual, expected, eps, msg) {
  assertions++;
  if (eps === undefined) eps = 1e-9;
  if (typeof actual !== 'number' || !isFinite(actual) || Math.abs(actual - expected) > eps * Math.max(1, Math.abs(expected))) {
    fail(`${msg || ''} 期望约 ${expected}，实际 ${actual}`);
  }
}
function deepEq(a, b, msg) {
  assertions++;
  const sa = JSON.stringify(a), sb = JSON.stringify(b);
  if (sa !== sb) fail(`${msg || ''}\n      期望 ${sb}\n      实际 ${sa}`);
}
/** 递归检查：所有数字都是有限数（没有 NaN、Infinity） */
function allFinite(obj, path) {
  path = path || 'result';
  if (typeof obj === 'number') { assertions++; if (!isFinite(obj)) fail(`${path} = ${obj}（出现 NaN/Infinity）`); return; }
  if (obj && typeof obj === 'object') for (const key of Object.keys(obj)) allFinite(obj[key], path + '.' + key);
}
const isInt = (x) => typeof x === 'number' && Number.isInteger(x);

// 可复现的随机数（mulberry32）
const SEED = process.argv[2] ? Number(process.argv[2]) : 20261207;
function makeRng(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rnd = makeRng(SEED);
const randInt = (lo, hi) => lo + Math.floor(rnd() * (hi - lo + 1));
const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
const logUniform = (lo, hi) => Math.exp(Math.log(lo) + rnd() * (Math.log(hi) - Math.log(lo)));
const round2 = (x) => Math.round(x * 100) / 100;

const M = C.DAYS_PER_MONTH;              // 30.44
const W1 = C.perWeek(1), W2 = C.perWeek(2), W3 = C.perWeek(3);
const MON1 = C.perMonth(1);
const before = (x) => C.analyzeBefore(x);
const R = (x) => { const r = C.analyzeBefore(x); if (!r.ok) fail('意外的校验错误：' + JSON.stringify(r.errors)); return r.result; };
const LIGHT_RANK = { green: 0, yellow: 1, red: 2 };
const TOL = 1e-9;

// ════════════════════════ A 常量与取整工具 ════════════════════════
group('A 常量与取整工具');
test('时间单位', () => {
  eq(C.DAYS_PER_MONTH, 30.44); eq(C.DAYS_PER_WEEK, 7);
  near(C.DAYS_PER_YEAR, 365.28); near(C.YELLOW_THRESHOLD_DAYS, 365.28); near(C.TWO_MONTHS_DAYS, 60.88);
  eq(C.MIN_DAYS_FOR_FREQ, 14);
});
test('频率与时长换算', () => {
  near(C.perWeek(2), 2 / 7); near(C.perMonth(1), 1 / 30.44);
  near(C.months(6), 182.64); near(C.years(1), 365.28);
  near(C.FREQ_PRESETS.w3, 3 / 7); near(C.FREQ_PRESETS.w2, 2 / 7); near(C.FREQ_PRESETS.w1, 1 / 7);
  near(C.FREQ_PRESETS.biweekly, 1 / 14); near(C.FREQ_PRESETS.monthly, 1 / 30.44); near(C.FREQ_PRESETS.bimonthly, 1 / 60.88);
});
test('floorSafe / ceilSafe 抵抗浮点误差', () => {
  // 2.1/0.3 在浮点里是 7.000000000000001，普通 ceil 会得 8
  eq(Math.ceil(2.1 / 0.3), 8, '（确认浮点陷阱确实存在）');
  eq(C.ceilSafe(2.1 / 0.3), 7);
  eq(C.ceilSafe(0.27 / 0.09), 3);
  eq(C.ceilSafe(0.7 / 0.1), 7);
  eq(C.ceilSafe(29.776), 30);
  eq(C.ceilSafe(30), 30);
  eq(C.floorSafe(0.9999999999999), 1, '近似 1 要算 1');
  eq(C.floorSafe(C.TWO_MONTHS_DAYS * C.FREQ_PRESETS.bimonthly), 1);
  eq(C.floorSafe(104.366), 104);
  eq(C.floorSafe(0), 0); eq(C.ceilSafe(0), 0);
  eq(C.floorSafe(2.5), 2); eq(C.ceilSafe(2.5), 3);
});
test('日期解析与格式化', () => {
  eq(C.parseDate('1970-01-01'), 0);
  eq(C.parseDate('2026-12-01') - C.parseDate('2026-09-01'), 91);
  eq(C.parseDate('2024-03-01') - C.parseDate('2024-02-28'), 2, '闰年 2 月 29 日');
  eq(C.parseDate('2026-02-30'), null); eq(C.parseDate('2026-13-01'), null); eq(C.parseDate('2026-00-10'), null);
  eq(C.parseDate('2026/12/01'), null); eq(C.parseDate('20261201'), null); eq(C.parseDate(''), null);
  eq(C.parseDate(null), null); eq(C.parseDate(20261201), null); eq(C.parseDate('2026-1-1'), null);
  eq(C.parseDate(' 2026-12-01 '), C.parseDate('2026-12-01'), '首尾空格可以容忍');
  eq(C.formatDate(C.parseDate('2026-12-01')), '2026-12-01');
  eq(C.addDays('2026-08-01', 182), '2027-01-30');
  eq(C.addDays('2026-12-31', 1), '2027-01-01');
  eq(C.addDays('bad', 1), null);
});

// ════════════════════════ B 三个基准用例 ════════════════════════
group('B 基准用例');

/*
 * 例 1 理发储值卡：实付 P=3000，赠送 G=1000，平时单次价 u=60，每月 1 次（f = 1/30.44 次/天），不打折，无有效期
 *   每次扣款      = u × d = 60 × 1 = 60 元
 *   总额度        = P + G = 4000 元
 *   N（不取整）   = 4000 ÷ 60 = 66.67 次 → 向下取整 N = 66 次
 *   尾差          = 4000 − 66 × 60 = 40 元（不够剪一次，单独报告）
 *   有效期        = 无 → 时间上不封顶 → k = N = 66 次（次数先用完）
 *   真实单次成本  = 3000 ÷ 66 = 45.45 元（≈ 平时价的 7.6 折）
 *   回本次数      = ⌈3000 ÷ 60⌉ = 50 次
 *   回本线        = 50 ÷ f = 50 × 30.44 = 1522 天 = 50 个月 → “4 年 2 个月”
 *   50 ≤ 66 能回本，但 1522 天 > 365.28 天 → 🟡
 *   全程对比      = 60 × 66 − 3000 = +960 元（省）
 *   用完时间      = 66 ÷ f = 66 × 30.44 = 2009.04 天 = 66 个月 → “5 年 6 个月”
 *   只坚持两个月  = 2 个月 = 60.88 天 × (1/30.44) = 2 次 → k₂ = 2，单次 1500 元，对比 120 − 3000 = −2880
 *   赠送          = 先扣本金：第 ⌊3000÷60⌋+1 = 51 次起才用到赠送；去满 66 次赠送才全部到手；能用到 66×60−3000 = 960 元
 *   设计方案.md 写的是 k=66.7、45 元、5 年 7 个月：那是“次数不取整”的口径；这里次数向下取整，所以 66 次、45.5 元、5 年 6 个月。
 */
const EX1 = { type: 'stored', P: 3000, G: 1000, u: 60, f: MON1 };
test('例 1 理发储值卡：次数、单次成本', () => {
  const r = R(EX1);
  eq(r.N, 66); eq(r.k, 66); eq(r.limitedBy, 'count'); eq(r.wasted, 0); eq(r.capByTime, null); eq(r.W, null);
  near(r.stored.charge, 60); near(r.stored.Nraw, 4000 / 60); near(r.stored.leftover, 40);
  near(r.unitCost, 3000 / 66); near(r.unitCost, 45.4545, 1e-5);
  near(r.effectiveDiscount, 0.757575, 1e-5);
  eq(C.fmt.money(r.unitCost), '45.5'); eq(C.fmt.discount(r.effectiveDiscount), '7.6 折');
});
test('例 1 理发储值卡：回本与结论灯', () => {
  const r = R(EX1);
  eq(r.paybackCount, 50); near(r.paybackDays, 1522); eq(C.fmt.duration(r.paybackDays), '4 年 2 个月');
  eq(r.canPayBack, true); eq(r.light, 'yellow'); eq(r.lightReason, 'slowPayBack');
  near(r.diffFull, 960); eq(r.lossFull, 0);
  near(r.endDays, 2009.04); eq(r.endReason, 'usedUp'); eq(C.fmt.duration(r.endDays), '5 年 6 个月');
  near(r.lastVisitDays, 2009.04);
});
test('例 1 理发储值卡：两个月情景与赠送', () => {
  const r = R(EX1);
  eq(r.k2, 2); near(r.unitCost2, 1500); near(r.diff2, -2880);
  eq(r.stored.giftStartVisit, 51); eq(r.stored.giftFullVisits, 66); near(r.stored.giftFullDays, 2009.04);
  eq(r.stored.giftFullWithinValidity, true); near(r.stored.giftUsable, 960);
  near(r.stored.balanceAtEnd, 40); eq(r.stored.expiredBalance, 0);
  near(r.priceMultiple, 50); near(r.trialCost3, 180); eq(r.leftoverCausesRed, false);
});

/*
 * 例 2 健身年卡（期限卡）：P=3000，u=50，每周 2 次（f = 2/7），期限 12 个月 = 365.28 天
 *   N             = 不限
 *   f × W         = 2/7 × 365.28 = 104.37 → 向下取整 k = 104 次（时间先到）
 *   真实单次成本  = 3000 ÷ 104 = 28.85 元
 *   回本次数      = ⌈3000 ÷ 50⌉ = 60 次
 *   回本线        = 60 ÷ (2/7) = 210 天 = 6.9 个月 → 显示“7 个月”
 *   60 ≤ 104 且 210 ≤ 365.28 → 🟢
 *   全程对比      = 50 × 104 − 3000 = +2200 元
 *   到期          = 365.28 天 → “1 年”
 *   只坚持两个月  = 60.88 × 2/7 = 17.39 → k₂ = 17，单次 3000 ÷ 17 = 176.47 元，对比 850 − 3000 = −2150
 *   与设计方案.md 一致（104 次、28.8 元、6.9 个月、176 元）。
 */
const EX2 = { type: 'period', P: 3000, u: 50, f: W2, validityDays: C.months(12) };
test('例 2 健身年卡：次数、单次成本', () => {
  const r = R(EX2);
  eq(r.N, null); eq(r.unlimited, true); eq(r.capByTime, 104); eq(r.k, 104); eq(r.limitedBy, 'time'); eq(r.wasted, null);
  near(r.unitCost, 3000 / 104); eq(C.fmt.money(r.unitCost), '28.8');
  near(r.W, 365.28);
});
test('例 2 健身年卡：回本与结论灯', () => {
  const r = R(EX2);
  eq(r.paybackCount, 60); near(r.paybackDays, 210); eq(C.fmt.monthsNum(r.paybackDays), '6.9'); eq(C.fmt.duration(r.paybackDays), '7 个月');
  eq(r.canPayBack, true); eq(r.light, 'green');
  near(r.diffFull, 2200);
  near(r.endDays, 365.28); eq(r.endReason, 'expired'); eq(C.fmt.duration(r.endDays), '1 年');
  near(r.lastVisitDays, 364);
});
test('例 2 健身年卡：只坚持两个月', () => {
  const r = R(EX2);
  eq(r.k2, 17); near(r.unitCost2, 3000 / 17); eq(C.fmt.money(r.unitCost2), '176'); near(r.diff2, -2150);
  eq(r.stored, null); eq(r.countInfo, null);
});

/*
 * 例 3 私教课包（次卡）：P=14888，付费 38 节，无赠送，u=500，每周 1 节（f = 1/7），有效期 6 个月 = 182.64 天
 *   N             = 38 节
 *   f × W         = 182.64 ÷ 7 = 26.09 → 26 节；k = min(38, 26) = 26 节（时间先到）
 *   作废          = 38 − 26 = 12 节
 *   真实单次成本  = 14888 ÷ 26 = 572.62 元（比平时价 500 还贵，相当于 11.5 折）
 *   卡面单价      = 14888 ÷ 38 = 391.79 元
 *   回本次数      = ⌈14888 ÷ 500⌉ = ⌈29.776⌉ = 30 节
 *   30 > 26 → 🔴 按这个频率注定亏：500 × 26 − 14888 = −1888 元
 *   回本线        = 30 × 7 = 210 天 = 6.9 个月（已超过 6 个月有效期）
 *   到期          = 用完需 38 × 7 = 266 天 > 182.64 → 182.64 天到期 → “6 个月”
 *   只坚持两个月  = 60.88 ÷ 7 = 8.70 → 8 节，单次 1861 元，对比 4000 − 14888 = −10888
 *   设计方案.md 的回本线写 6.85 个月 = 29.776 周（不取整）；这里回本次数向上取整为 30 节，所以是 6.9 个月。
 */
const EX3 = { type: 'count', P: 14888, paidCount: 38, u: 500, f: W1, validityDays: C.months(6) };
test('例 3 私教课包：次数、作废、单次成本', () => {
  const r = R(EX3);
  eq(r.N, 38); eq(r.capByTime, 26); eq(r.k, 26); eq(r.limitedBy, 'time'); eq(r.wasted, 12);
  near(r.unitCost, 14888 / 26); eq(C.fmt.money(r.unitCost), '573');
  near(r.effectiveDiscount, 14888 / 26 / 500); eq(C.fmt.discount(r.effectiveDiscount), '11.5 折');
  near(r.countInfo.pricePerPaid, 14888 / 38); near(r.countInfo.pricePerAll, 14888 / 38);
});
test('例 3 私教课包：回本与结论灯', () => {
  const r = R(EX3);
  eq(r.paybackCount, 30); near(r.paybackDays, 210); eq(C.fmt.monthsNum(r.paybackDays), '6.9');
  eq(r.canPayBack, false); eq(r.light, 'red'); eq(r.lightReason, 'cannotPayBack');
  near(r.diffFull, -1888); near(r.lossFull, 1888);
  near(r.endDays, 182.64); eq(r.endReason, 'expired'); eq(C.fmt.duration(r.endDays), '6 个月');
});
test('例 3 私教课包：只坚持两个月', () => {
  const r = R(EX3);
  eq(r.k2, 8); near(r.unitCost2, 1861); near(r.diff2, -10888);
});

// ════════════════════════ C 各卡型细节 ════════════════════════
group('C 卡型细节');
test('储值卡：会员折扣与赠送叠加', () => {
  // 充 3000 送 1000，会员 8 折，u=60：每次扣 48；N = 4000/48 = 83.33 → 83；尾差 4000 − 83×48 = 16
  // 回本次数仍按平时价算：⌈3000/60⌉ = 50；单次成本 3000/83 = 36.14
  const r = R({ type: 'stored', P: 3000, G: 1000, d: 0.8, u: 60, f: W1 });
  near(r.stored.charge, 48); eq(r.N, 83); eq(r.k, 83); near(r.stored.leftover, 16);
  near(r.unitCost, 3000 / 83); eq(r.paybackCount, 50); near(r.paybackDays, 350); eq(r.light, 'green');
  near(r.diffFull, 60 * 83 - 3000);
  eq(r.stored.giftStartVisit, 63, '3000/48 = 62.5 → 第 63 次开始用到赠送');
  near(r.stored.leftoverAsVisits, 16 / 48);
});
test('储值卡：只有折扣、没有赠送', () => {
  // 充 2000 打 9 折，u=100：每次扣 90，N = 22.2 → 22，尾差 20；回本 20 次
  const r = R({ type: 'stored', P: 2000, d: 0.9, u: 100, f: W1 });
  eq(r.N, 22); near(r.stored.leftover, 20); eq(r.paybackCount, 20); eq(r.light, 'green');
  eq(r.stored.giftStartVisit, null); eq(r.stored.giftFullVisits, null); eq(r.stored.giftFullDays, null);
  eq(r.stored.giftFullWithinValidity, null); eq(r.stored.giftUsable, 0);
});
test('储值卡：有效期先到，余额作废', () => {
  // 充 3000 送 1000，u=60，每月 1 次，有效期 2 年 = 730.56 天：f×W = 24 次 < N=66
  // k = 24；到期时卡里还剩 4000 − 24×60 = 2560 元作废；赠送一分没用到（24×60 = 1440 < 3000）
  const r = R({ type: 'stored', P: 3000, G: 1000, u: 60, f: MON1, validityDays: C.months(24) });
  eq(r.capByTime, 24); eq(r.k, 24); eq(r.limitedBy, 'time'); eq(r.wasted, 42);
  near(r.stored.balanceAtEnd, 2560); near(r.stored.expiredBalance, 2560);
  eq(r.stored.giftFullWithinValidity, false); near(r.stored.giftUsable, 0);
  eq(r.paybackCount, 50); eq(r.light, 'red'); near(r.diffFull, 1440 - 3000);
  near(r.endDays, C.months(24)); eq(r.endReason, 'expired');
  eq(r.leftoverCausesRed, false, '这是到期作废，不是尾差');
});
test('储值卡：赠送部分到手', () => {
  // P=1000，G=500，u=50，每周 2 次，有效期 3 个月 = 91.32 天 → f×W = 26.09 → 26 次；N = 30
  // 用掉 26×50 = 1300 元，其中本金 1000、赠送 300 → giftUsable = 300
  const r = R({ type: 'stored', P: 1000, G: 500, u: 50, f: W2, validityDays: C.months(3) });
  eq(r.N, 30); eq(r.k, 26); near(r.stored.giftUsable, 300); eq(r.stored.giftFullWithinValidity, false);
  near(r.stored.expiredBalance, 200);
});
test('储值卡：不送不打折，且金额不是单次价的整数倍 → 红灯但只差尾差', () => {
  // P=1000，u=60：N = 16，尾差 40；回本要 ⌈1000/60⌉ = 17 次 > 16 → 红灯，少的正好是尾差 40 元
  const x = before({ type: 'stored', P: 1000, u: 60, f: W1 });
  const r = x.result;
  eq(r.k, 16); eq(r.paybackCount, 17); eq(r.light, 'red'); near(r.diffFull, -40); near(r.stored.leftover, 40);
  eq(r.leftoverCausesRed, true);
  ok(x.warnings.some(w => w.code === 'storedNoBenefit'));
});
test('储值卡：不送不打折，金额是整数倍 → 刚好持平', () => {
  const r = R({ type: 'stored', P: 1200, u: 60, f: W1 });
  eq(r.k, 20); eq(r.paybackCount, 20); eq(r.canPayBack, true); near(r.diffFull, 0); eq(r.light, 'green');
});
test('次卡：同项目赠送计入次数', () => {
  // 5999 元 50 节送 10 节，u=268，每周 1 次，有效期 1 年 = 365.28 天 → f×W = 52.18 → 52 次；N = 60
  // k = 52；作废 8 节；单次 5999/52 = 115.37；回本 ⌈5999/268⌉ = ⌈22.38⌉ = 23 次；回本线 161 天
  const r = R({ type: 'count', P: 5999, paidCount: 50, giftCount: 10, u: 268, f: W1, validityDays: C.months(12) });
  eq(r.N, 60); eq(r.capByTime, 52); eq(r.k, 52); eq(r.wasted, 8); near(r.unitCost, 5999 / 52);
  eq(r.paybackCount, 23); near(r.paybackDays, 161); eq(r.light, 'green');
  near(r.countInfo.pricePerPaid, 5999 / 50); near(r.countInfo.pricePerAll, 5999 / 60);
});
test('次卡：没有有效期 → 全部用得完', () => {
  const r = R({ type: 'count', P: 1000, paidCount: 10, u: 120, f: C.FREQ_PRESETS.biweekly });
  eq(r.k, 10); eq(r.limitedBy, 'count'); eq(r.wasted, 0); near(r.endDays, 140); eq(r.endReason, 'usedUp');
  eq(r.paybackCount, 9); near(r.paybackDays, 126); eq(r.light, 'green'); eq(r.W, null); eq(r.capByTime, null);
});
test('次卡：次数恰好等于有效期内能去的次数', () => {
  // 每月 1 次、有效期 24 个月、24 节：两种上限同时到 → 算“用完”，不作废
  const r = R({ type: 'count', P: 2000, paidCount: 24, u: 100, f: MON1, validityDays: C.months(24) });
  eq(r.k, 24); eq(r.wasted, 0); eq(r.limitedBy, 'count'); eq(r.endReason, 'usedUp'); near(r.endDays, C.months(24));
});
test('期限卡：月卡', () => {
  // 月卡 148 元，u=15，每周 3 次：f×W = 3/7 × 30.44 = 13.05 → 13 次；单次 11.38；回本 ⌈148/15⌉ = 10 次 → 23.3 天
  const r = R({ type: 'period', P: 148, u: 15, f: W3, validityDays: C.months(1) });
  eq(r.k, 13); near(r.unitCost, 148 / 13); eq(r.paybackCount, 10); near(r.paybackDays, 70 / 3);
  eq(r.light, 'green'); eq(r.k2, 13, '两个月比卡期还长，k₂ = k'); near(r.unitCost2, r.unitCost);
  eq(C.fmt.duration(r.paybackDays), '3 周');
});
test('期限卡：有效期按天输入', () => {
  const r = R({ type: 'period', P: 70, u: 15, f: W3, validityDays: 7 });
  eq(r.k, 3); eq(r.paybackCount, 5); eq(r.light, 'red'); near(r.diffFull, 45 - 70);
});

// ════════════════════════ D 结论灯规则与临界值 ════════════════════════
group('D 结论灯');
test('红灯：频率为 0', () => {
  const r = R({ type: 'period', P: 100, u: 50, f: 0, validityDays: 30 });
  eq(r.light, 'red'); eq(r.lightReason, 'zeroFrequency'); eq(r.k, 0); eq(r.canPayBack, false);
});
test('回本次数 = k 时能回本（不是红灯）；= k+1 时红灯', () => {
  // 期限卡 W = 70 天，每周 1 次 → k = 10
  const ok10 = R({ type: 'period', P: 1000, u: 100, f: W1, validityDays: 70 });  // 回本 10 次
  eq(ok10.k, 10); eq(ok10.paybackCount, 10); eq(ok10.canPayBack, true); eq(ok10.light, 'green'); near(ok10.diffFull, 0);
  const red11 = R({ type: 'period', P: 1001, u: 100, f: W1, validityDays: 70 }); // 回本 11 次
  eq(red11.paybackCount, 11); eq(red11.light, 'red'); near(red11.diffFull, -1);
});
test('回本线恰好 12 个月 → 绿灯；多一次 → 黄灯', () => {
  // 每月 1 次，回本 12 次 → 12 × 30.44 = 365.28 天，正好等于门槛（规则是“> 12 个月”才黄）
  const g = R({ type: 'period', P: 1200, u: 100, f: MON1, validityDays: C.months(24) });
  eq(g.paybackCount, 12); near(g.paybackDays, 365.28); eq(g.light, 'green');
  const y = R({ type: 'period', P: 1201, u: 100, f: MON1, validityDays: C.months(24) });
  eq(y.paybackCount, 13); eq(y.light, 'yellow');
});
test('回本线“数学上恰好 12 个月、浮点上多出 1e-13 天”仍算绿灯', () => {
  // f = 3 次 / 365.28 天，回本 3 次：3 ÷ f 在浮点里是 365.2800000000001，比门槛多一点点尾数
  const f = 3 / C.YELLOW_THRESHOLD_DAYS;
  ok(3 / f > C.YELLOW_THRESHOLD_DAYS, '（确认浮点尾数确实存在）');
  const r = R({ type: 'period', P: 300, u: 100, f, validityDays: C.months(24) });
  eq(r.paybackCount, 3); eq(r.light, 'green');
});
test('能回本但要很久 → 黄灯', () => {
  const r = R({ type: 'stored', P: 5000, G: 3000, u: 100, f: C.FREQ_PRESETS.bimonthly });
  eq(r.paybackCount, 50); near(r.paybackDays, 50 * 60.88); eq(r.light, 'yellow');
});
test('红灯时全程对比一定是亏；绿/黄灯时一定不亏', () => {
  for (const x of [EX1, EX2, EX3]) {
    const r = R(x);
    if (r.light === 'red') ok(r.diffFull < 0); else ok(r.diffFull >= 0);
  }
});

// ════════════════════════ E 输入校验 ════════════════════════
group('E 输入校验');
const BASE = {
  stored: { type: 'stored', P: 3000, G: 1000, d: 0.9, u: 60, f: W1, validityDays: 365 },
  count: { type: 'count', P: 2000, paidCount: 20, giftCount: 2, u: 120, f: W1, validityDays: 180 },
  period: { type: 'period', P: 3000, u: 50, f: W2, validityDays: 365 }
};
function expectError(input, field, msgPart) {
  const x = before(input);
  eq(x.ok, false, `应当报错（${field}）`);
  eq(x.result, null, '出错时不给结果');
  ok(x.errors.length > 0, '错误列表不能为空');
  ok(x.errors.some(e => e.field === field), `应有 ${field} 的错误，实际 ${JSON.stringify(x.errors)}`);
  for (const e of x.errors) ok(typeof e.message === 'string' && e.message.length > 0, '每条错误都有文字说明');
  if (msgPart) ok(x.errors.some(e => e.field === field && e.message.indexOf(msgPart) >= 0), `错误文案应包含“${msgPart}”，实际 ${JSON.stringify(x.errors)}`);
}
const BAD_REQUIRED = [
  [undefined, '没填'], [null, '没填'], ['', '没填'], ['   ', '没填'],
  ['abc', '必须是数字'], [NaN, '必须是数字'], [Infinity, '必须是数字'], [-Infinity, '必须是数字'], ['Infinity', '必须是数字'],
  [true, '必须是数字'], [{}, '必须是数字'], [[], '必须是数字'], ['3000元', '必须是数字'], ['1,000', '必须是数字']
];
for (const field of ['P', 'u', 'f']) {
  for (const type of C.TYPES) {
    test(`${type}：${field} 缺失或非数字都报错`, () => {
      for (const [v, part] of BAD_REQUIRED) expectError(Object.assign({}, BASE[type], { [field]: v }), field, part);
    });
  }
}
test('P、u 为 0 或负数报错，文案区分“必须大于 0”和“不能是负数”', () => {
  for (const type of C.TYPES) for (const field of ['P', 'u']) {
    expectError(Object.assign({}, BASE[type], { [field]: 0 }), field, '必须大于 0');
    expectError(Object.assign({}, BASE[type], { [field]: -0 }), field, '必须大于 0');
    expectError(Object.assign({}, BASE[type], { [field]: -5 }), field, '不能是负数');
    expectError(Object.assign({}, BASE[type], { [field]: '-5' }), field, '不能是负数');
  }
});
test('频率：负数、超过每天 5 次报错；0 合法但给警告', () => {
  expectError(Object.assign({}, BASE.period, { f: -0.1 }), 'f', '不能是负数');
  expectError(Object.assign({}, BASE.period, { f: 5.01 }), 'f', '太大');
  const x = before(Object.assign({}, BASE.period, { f: 0 }));
  eq(x.ok, true); ok(x.warnings.some(w => w.code === 'zeroFrequency'));
  eq(before(Object.assign({}, BASE.period, { f: 5 })).ok, true, '每天 5 次是上限，本身合法');
});
test('金额上限', () => {
  eq(before(Object.assign({}, BASE.period, { P: 1e8 })).ok, true);
  expectError(Object.assign({}, BASE.period, { P: 1e8 + 1 }), 'P', '太大');
  expectError(Object.assign({}, BASE.period, { u: 1e6 + 1 }), 'u', '太大');
  expectError(Object.assign({}, BASE.stored, { G: 1e8 + 1 }), 'G', '太大');
  expectError(Object.assign({}, BASE.count, { paidCount: 1e5 + 1 }), 'paidCount', '太大');
  expectError(Object.assign({}, BASE.period, { validityDays: 100 * 366 + 1 }), 'validityDays', '太大');
});
test('会员折扣必须在 (0, 1]', () => {
  for (const d of [0, -0.5, 1.01, 8, 85, '8折', 'abc', NaN, Infinity]) expectError(Object.assign({}, BASE.stored, { d }), 'd');
  expectError(Object.assign({}, BASE.stored, { d: 8 }), 'd', '0.8');
  expectError(Object.assign({}, BASE.stored, { d: 0 }), 'd', '必须大于 0');
  for (const d of [1, 0.01, 0.85, '0.8', ' 0.8 ']) eq(before(Object.assign({}, BASE.stored, { d })).ok, true, `d=${d} 合法`);
});
test('会员折扣、赠送留空 = 默认值（不打折、不送）', () => {
  for (const blank of [undefined, null, '', '  ']) {
    const r = R(Object.assign({}, BASE.stored, { d: blank, G: blank }));
    eq(r.input.d, 1); eq(r.input.G, 0);
  }
});
test('赠送金额不能是负数或非数字', () => {
  expectError(Object.assign({}, BASE.stored, { G: -1 }), 'G', '不能是负数');
  expectError(Object.assign({}, BASE.stored, { G: 'abc' }), 'G', '必须是数字');
  eq(before(Object.assign({}, BASE.stored, { G: 0 })).ok, true);
});
test('次卡：付费次数必须是正整数，赠送次数必须是非负整数', () => {
  for (const v of [0, -1, 2.5, '2.5', '', null, undefined, 'x']) expectError(Object.assign({}, BASE.count, { paidCount: v }), 'paidCount');
  expectError(Object.assign({}, BASE.count, { paidCount: 2.5 }), 'paidCount', '整数');
  for (const v of [-1, 1.5, 'x']) expectError(Object.assign({}, BASE.count, { giftCount: v }), 'giftCount');
  eq(R(Object.assign({}, BASE.count, { giftCount: '' })).input.giftCount, 0);
  eq(R(Object.assign({}, BASE.count, { paidCount: '20' })).input.paidCount, 20);
});
test('有效期为 0：报错并说明“没有有效期请留空”（包括赠送次数 > 0 的情况）', () => {
  expectError(Object.assign({}, BASE.count, { giftCount: 5, validityDays: 0 }), 'validityDays', '没有有效期请留空');
  expectError(Object.assign({}, BASE.stored, { validityDays: 0 }), 'validityDays', '没有有效期请留空');
  expectError(Object.assign({}, BASE.stored, { validityDays: '0' }), 'validityDays', '没有有效期请留空');
  expectError(Object.assign({}, BASE.period, { validityDays: 0 }), 'validityDays', '期限必须大于 0');
  expectError(Object.assign({}, BASE.count, { validityDays: -30 }), 'validityDays', '不能是负数');
});
test('有效期留空：储值卡和次卡合法（无有效期），期限卡报错', () => {
  for (const blank of [undefined, null, '']) {
    eq(R(Object.assign({}, BASE.stored, { validityDays: blank })).W, null);
    eq(R(Object.assign({}, BASE.count, { validityDays: blank })).W, null);
    expectError(Object.assign({}, BASE.period, { validityDays: blank }), 'validityDays', '没填');
  }
});
test('卡型不对报错', () => {
  for (const t of [undefined, '', 'annual', 'STORED', 1]) expectError(Object.assign({}, BASE.period, { type: t }), 'type');
});
test('整个输入不是对象', () => {
  for (const x of [undefined, null, 0, 'stored', 42]) {
    const r = before(x);
    eq(r.ok, false); eq(r.result, null); ok(r.errors.length > 0);
  }
});
test('多处错误一次全部报出', () => {
  const x = before({ type: 'count', P: -1, u: 'x', f: -1, paidCount: 0, giftCount: -2, validityDays: 0 });
  eq(x.ok, false);
  const fields = x.errors.map(e => e.field).sort();
  deepEq(fields, ['P', 'f', 'giftCount', 'paidCount', 'u', 'validityDays']);
});
test('数字字符串可以用（表单读出来的都是字符串）', () => {
  const r = R({ type: 'stored', P: ' 3000 ', G: '1000', u: '60', f: String(MON1), d: '1' });
  eq(r.k, 66); near(r.unitCost, 3000 / 66);
  eq(R({ type: 'period', P: '3e3', u: '50', f: W2, validityDays: '365.28' }).k, 104);
});
test('警告：卡里的钱不够扣一次', () => {
  const x = before({ type: 'stored', P: 50, u: 60, f: W1 });
  eq(x.ok, true); ok(x.warnings.some(w => w.code === 'storedTooSmall'));
  eq(x.result.k, 0); eq(x.result.unitCost, null); eq(x.result.light, 'red');
});
test('警告：次卡全部用完每次也比平时单次价贵', () => {
  const x = before({ type: 'count', P: 1000, paidCount: 5, u: 150, f: W1 });
  ok(x.warnings.some(w => w.code === 'countPricierThanSingle'));
  ok(!before(BASE.count).warnings.some(w => w.code === 'countPricierThanSingle'));
});

// ════════════════════════ F 边界情况 ════════════════════════
group('F 边界情况');
test('频率 0、无有效期的储值卡：永远用不完，不出现 NaN/Infinity', () => {
  const r = R({ type: 'stored', P: 3000, G: 1000, u: 60, f: 0 });
  eq(r.k, 0); eq(r.unitCost, null); eq(r.effectiveDiscount, null); eq(r.paybackDays, null);
  eq(r.endDays, null); eq(r.endReason, 'never'); eq(r.lastVisitDays, null); eq(r.limitedBy, 'never');
  eq(r.k2, 0); eq(r.unitCost2, null); near(r.diffFull, -3000); near(r.diff2, -3000);
  eq(r.stored.giftFullDays, null); eq(r.stored.giftFullWithinValidity, false);
  eq(r.wasted, 66, '一次不去，66 次全部作废');
  eq(r.light, 'red'); allFinite(r);
});
test('频率 0、有有效期：到期结束', () => {
  const r = R({ type: 'count', P: 1000, paidCount: 10, u: 120, f: 0, validityDays: 90 });
  eq(r.k, 0); eq(r.endDays, 90); eq(r.endReason, 'expired'); eq(r.wasted, 10); eq(r.capByTime, 0); allFinite(r);
});
test('有效期太短，一次都去不了', () => {
  // 每月 1 次，有效期 7 天 → f×W = 0.23 → 0 次
  const r = R({ type: 'period', P: 70, u: 15, f: MON1, validityDays: 7 });
  eq(r.k, 0); eq(r.unitCost, null); eq(r.light, 'red'); eq(r.lightReason, 'cannotPayBack'); allFinite(r);
});
test('两月 1 次：两个月情景正好 1 次（浮点边界）', () => {
  const r = R({ type: 'period', P: 500, u: 100, f: C.FREQ_PRESETS.bimonthly, validityDays: C.months(12) });
  eq(r.k2, 1); eq(r.k, 6); near(r.unitCost2, 500);
});
test('浮点陷阱：P=2.1，u=0.3 → 回本 7 次而不是 8 次', () => {
  const r = R({ type: 'period', P: 2.1, u: 0.3, f: W3, validityDays: 365 });
  eq(r.paybackCount, 7);
});
test('极大合法输入不溢出', () => {
  const r = R({ type: 'stored', P: 1e8, G: 1e8, d: 0.01, u: 0.01, f: 5 });
  allFinite(r); ok(isInt(r.k)); ok(r.k > 0);
  const r2 = R({ type: 'count', P: 1e8, paidCount: 1e5, giftCount: 1e5, u: 1e6, f: 1e-6, validityDays: 100 * 366 });
  allFinite(r2); eq(r2.k, 0);
});
test('极小频率、极小价格', () => {
  const r = R({ type: 'stored', P: 0.01, u: 0.01, f: 1e-9 });
  eq(r.k, 1); eq(r.paybackCount, 1); allFinite(r); eq(r.light, 'yellow', '要 10 亿天才去一次，回本线远超 12 个月');
});
test('输入对象不被修改', () => {
  const inp = Object.assign({}, BASE.stored);
  const copy = JSON.stringify(inp);
  before(inp);
  eq(JSON.stringify(inp), copy);
});
test('同样输入两次结果完全相同（纯函数）', () => {
  deepEq(before(EX3), before(EX3));
});

// ════════════════════════ G 显示格式 ════════════════════════
group('G 显示格式');
test('时长：X 年 X 个月；不足 1 个月显示周；不足 1 周显示天', () => {
  const cases = [
    [0, '0 天'], [0.5, '不到 1 天'], [3, '3 天'], [6.4, '6 天'], [7, '1 周'], [10, '1 周'], [11, '2 周'],
    [23.33, '3 周'], [30, '4 周'], [30.43, '4 周'], [30.44, '1 个月'], [45, '1 个月'], [46, '2 个月'],
    [182.64, '6 个月'], [210, '7 个月'], [365.28, '1 年'], [380, '1 年'], [400, '1 年 1 个月'],
    [1522, '4 年 2 个月'], [2009.04, '5 年 6 个月'], [3652.8, '10 年'],
    [null, '—'], [undefined, '—'], [NaN, '—'], [Infinity, '—'], [-1, '—']
  ];
  for (const [d, s] of cases) eq(C.fmt.duration(d), s, `duration(${d})`);
});
test('金额：≥100 取整，<100 保留 1 位小数', () => {
  const cases = [
    [45.4545, '45.5'], [28.846, '28.8'], [572.615, '573'], [176.47, '176'], [2200, '2200'], [-1888, '-1888'],
    [0, '0'], [-0.04, '0'], [40, '40'], [99.96, '100'], [100.4, '100'], [3.333, '3.3'], [-2.25, '-2.2'],
    [null, '—'], [NaN, '—'], [Infinity, '—']
  ];
  for (const [x, s] of cases) eq(C.fmt.money(x), s, `money(${x})`);
});
test('频率、折扣、百分比、月数', () => {
  eq(C.fmt.freq(W2), '每周 2 次'); eq(C.fmt.freq(W1), '每周 1 次'); eq(C.fmt.freq(MON1), '每月 1 次');
  eq(C.fmt.freq(C.FREQ_PRESETS.biweekly), '每月 2.2 次'); eq(C.fmt.freq(5 / 91), '每月 1.7 次');
  eq(C.fmt.freq(0), '一次都不去'); eq(C.fmt.freq(null), '—'); eq(C.fmt.freq(W3), '每周 3 次');
  eq(C.fmt.discount(0.757575), '7.6 折'); eq(C.fmt.discount(1), '10 折'); eq(C.fmt.discount(null), '—');
  eq(C.fmt.percent(1 / 12), '8%'); eq(C.fmt.percent(1.2), '120%'); eq(C.fmt.percent(null), '—');
  eq(C.fmt.monthsNum(210), '6.9'); eq(C.fmt.monthsNum(null), '—');
  eq(C.fmt.num(1.25, 1), '1.3'); eq(C.fmt.num(2, 2), '2'); eq(C.fmt.num(-0.001, 1), '0');
});

// ════════════════════════ H 办卡前不变量（随机） ════════════════════════
group('H 办卡前不变量');
const FREQS = [W3, W2, W1, C.FREQ_PRESETS.biweekly, MON1, C.FREQ_PRESETS.bimonthly];
function randFreq() {
  const roll = rnd();
  if (roll < 0.6) return pick(FREQS);
  if (roll < 0.65) return 0;
  return logUniform(1e-4, 2);
}
function randValidity() {
  const roll = rnd();
  if (roll < 0.4) return C.months(pick([1, 3, 6, 12, 24, 36]));
  return round2(logUniform(1, 3650));
}
function randCard(forceType) {
  const type = forceType || pick(C.TYPES);
  const P = rnd() < 0.5 ? randInt(1, 20000) : round2(logUniform(0.5, 1e6));
  const u = rnd() < 0.5 ? randInt(1, 800) : Math.max(0.1, Math.round(logUniform(0.1, 5000) * 10) / 10);
  const card = { type, P, u, f: randFreq() };
  if (type === 'period' || rnd() < 0.5) card.validityDays = randValidity();
  if (type === 'stored') {
    if (rnd() < 0.6) card.G = rnd() < 0.5 ? round2(P * pick([0.1, 0.2, 0.3, 0.5, 1])) : round2(rnd() * P);
    if (rnd() < 0.5) card.d = pick([0.5, 0.7, 0.75, 0.8, 0.85, 0.88, 0.9, 0.95, 1, round2(0.3 + rnd() * 0.7)]);
  }
  if (type === 'count') {
    card.paidCount = randInt(1, 200);
    if (rnd() < 0.5) card.giftCount = randInt(0, 50);
  }
  return card;
}
/** 独立重写一遍 k 的计算，当“参照答案” */
function oracleK(c) {
  const d = c.d === undefined ? 1 : c.d, G = c.G || 0;
  let N = Infinity;
  if (c.type === 'stored') N = Math.floor((c.P + G) / (c.u * d) + 1e-9 * Math.max(1, (c.P + G) / (c.u * d)));
  if (c.type === 'count') N = c.paidCount + (c.giftCount || 0);
  let T;
  if (c.f === 0) T = 0;
  else if (c.validityDays === undefined) T = Infinity;
  else { const x = c.f * c.validityDays; T = Math.floor(x + 1e-9 * Math.max(1, x)); }
  return Math.min(N, T);
}
const N_RANDOM = 20000;
const randomCards = [];
for (let i = 0; i < N_RANDOM; i++) randomCards.push(randCard());

test(`随机 ${N_RANDOM} 张卡：每个结果都满足全部不变量`, () => {
  for (const c of randomCards) {
    const x = before(c);
    if (!x.ok) fail('随机合法输入被拒：' + JSON.stringify(c) + JSON.stringify(x.errors));
    const r = x.result;
    const where = ' @ ' + JSON.stringify(c);
    allFinite(r);
    // 次数
    ok(isInt(r.k) && r.k >= 0, 'k 是非负整数' + where);
    eq(r.k, oracleK(c), 'k 与参照答案一致' + where);
    if (r.N !== null) { ok(r.k <= r.N, 'k ≤ N' + where); eq(r.wasted, r.N - r.k, '作废 = N − k' + where); ok(r.wasted >= 0); }
    if (c.f === 0) eq(r.k, 0, 'f=0 → k=0' + where);
    if (r.W !== null && c.f > 0) ok(r.k <= c.f * r.W + TOL * Math.max(1, c.f * r.W), 'k ≤ f×W' + where);
    if (r.W !== null && c.f > 0) ok(r.k + 1 > c.f * r.W - TOL * Math.max(1, c.f * r.W) || r.k === r.N, 'k 不会比 f×W 少一整次以上（除非被 N 限住）' + where);
    if (r.W === null && c.f > 0 && r.N !== null) eq(r.k, r.N, '无有效期且会去 → k = N' + where);
    // 单次成本
    if (r.k > 0) near(r.unitCost * r.k, c.P, 1e-9, '单次成本 × k = P' + where);
    else eq(r.unitCost, null, 'k=0 → 单次成本为空' + where);
    // 回本次数：最小的 n 使 n×u ≥ P
    ok(isInt(r.paybackCount) && r.paybackCount >= 1, '回本次数是正整数' + where);
    ok(r.paybackCount * c.u >= c.P * (1 - 1e-9), '回本次数 × u ≥ P' + where);
    ok((r.paybackCount - 1) * c.u < c.P * (1 + 1e-9), '(回本次数 − 1) × u < P' + where);
    if (c.f > 0) near(r.paybackDays, r.paybackCount / c.f, 1e-12, '回本线 = 回本次数 ÷ f' + where);
    else eq(r.paybackDays, null);
    // 结论灯与能否回本一致
    eq(r.canPayBack, c.f > 0 && r.paybackCount <= r.k, 'canPayBack 定义' + where);
    eq(r.light === 'red', !r.canPayBack, '红灯 ⇔ 不能回本' + where);
    if (r.light === 'green') ok(r.paybackDays <= C.YELLOW_THRESHOLD_DAYS * (1 + 1e-9), '绿灯 → 回本线 ≤ 12 个月' + where);
    if (r.light === 'yellow') ok(r.paybackDays > C.YELLOW_THRESHOLD_DAYS, '黄灯 → 回本线 > 12 个月' + where);
    ok(['green', 'yellow', 'red'].indexOf(r.light) >= 0);
    // 全程对比的符号与灯一致
    near(r.diffFull, c.u * r.k - c.P, 1e-9, '全程对比 = u×k − P' + where);
    if (r.canPayBack) ok(r.diffFull >= -1e-6, '能回本 → 不亏' + where);
    else ok(r.diffFull < 0, '不能回本 → 一定亏' + where);
    eq(r.lossFull, r.diffFull < 0 ? -r.diffFull : 0);
    if (r.canPayBack) ok(r.effectiveDiscount <= 1 + 1e-9, '能回本 → 单次成本 ≤ 平时价' + where);
    // 两个月情景
    ok(isInt(r.k2) && r.k2 >= 0 && r.k2 <= r.k, '0 ≤ k₂ ≤ k' + where);
    if (c.f > 0) ok(r.k2 <= c.f * C.TWO_MONTHS_DAYS + 1e-6, 'k₂ ≤ 两个月能去的次数' + where);
    if (r.k2 > 0) ok(r.unitCost2 >= r.unitCost * (1 - 1e-12), '两个月单次成本 ≥ 全程单次成本' + where);
    ok(r.diff2 <= r.diffFull + 1e-6, '两个月对比 ≤ 全程对比' + where);
    // 时间
    if (c.type === 'period') near(r.endDays, r.W, 1e-12, '期限卡到期 = W' + where);
    if (r.endDays !== null && r.W !== null) ok(r.endDays <= r.W + 1e-9, '结束时间 ≤ 有效期' + where);
    if (r.endDays !== null && r.lastVisitDays !== null) ok(r.lastVisitDays <= r.endDays * (1 + 1e-9) + 1e-9, '最后一次 ≤ 结束' + where);
    if (r.endDays === null) ok(c.f === 0 && r.W === null, '只有“不去且无有效期”才永远不结束' + where);
    // 储值卡
    if (c.type === 'stored') {
      const s = r.stored, G = c.G || 0, d = c.d === undefined ? 1 : c.d;
      ok(s.leftover >= 0 && s.leftover < s.charge * (1 + 1e-9), '0 ≤ 尾差 < 每次扣款' + where);
      near(r.N * s.charge + s.leftover, c.P + G, 1e-9, 'N × 扣款 + 尾差 = 总额度' + where);
      ok(s.balanceAtEnd >= 0 && s.balanceAtEnd <= c.P + G + 1e-6, '结束余额在 0 和总额度之间' + where);
      ok(s.giftUsable >= 0 && s.giftUsable <= G + 1e-9, '赠送到手在 0 和 G 之间' + where);
      if (G === 0 && d === 1) ok(r.diffFull <= 1e-6, '不送不打折的储值卡永远不比按次付省' + where);
      if (r.leftoverCausesRed) ok(r.light === 'red' && r.limitedBy === 'count', '尾差红灯只发生在次数先用完的红灯' + where);
    }
  }
});

function cmpNullHigh(a, b) { // null 视为 +∞
  if (a === null && b === null) return 0;
  if (a === null) return 1; if (b === null) return -1;
  return a - b;
}
const N_PAIRS = 5000;
test(`频率上升：k 不降、单次成本不升、回本线不升、灯不变差（${N_PAIRS} 组）`, () => {
  for (let i = 0; i < N_PAIRS; i++) {
    const c = randCard();
    const c2 = Object.assign({}, c, { f: c.f + logUniform(1e-4, 1) });
    if (c2.f > 5) continue;
    const a = R(c), b = R(c2), w = ' @ ' + JSON.stringify([c, c2.f]);
    ok(b.k >= a.k, 'k 不降' + w);
    ok(cmpNullHigh(b.unitCost, a.unitCost) <= 1e-9, '单次成本不升' + w);
    ok(cmpNullHigh(b.paybackDays, a.paybackDays) <= 1e-9, '回本线不升' + w);
    ok(LIGHT_RANK[b.light] <= LIGHT_RANK[a.light], '灯不变差' + w);
    ok(b.k2 >= a.k2, 'k₂ 不降' + w);
  }
});
test(`单次价 u 上升：回本次数不升（所有卡型）；次卡/期限卡的灯不变差、全程对比不降（${N_PAIRS} 组）`, () => {
  for (let i = 0; i < N_PAIRS; i++) {
    const c = randCard();
    const c2 = Object.assign({}, c, { u: Math.min(1e6, c.u * (1 + logUniform(1e-3, 10))) });
    const a = R(c), b = R(c2), w = ' @ ' + JSON.stringify([c, c2.u]);
    ok(b.paybackCount <= a.paybackCount, '回本次数不升' + w);
    if (c.type !== 'stored') {
      ok(LIGHT_RANK[b.light] <= LIGHT_RANK[a.light], '灯不变差' + w);
      ok(b.diffFull >= a.diffFull - 1e-6, '全程对比不降' + w);
      eq(b.k, a.k, 'k 与 u 无关' + w);
    } else {
      ok(b.k <= a.k, '储值卡：单次价越高，同样的钱能用的次数越少' + w);
    }
  }
});
test(`有效期变长：k 不降、灯不变差（${N_PAIRS} 组）`, () => {
  for (let i = 0; i < N_PAIRS; i++) {
    const c = randCard();
    const W0 = c.validityDays === undefined ? randValidity() : c.validityDays;
    const ca = Object.assign({}, c, { validityDays: W0 });
    const cb = Object.assign({}, c, { validityDays: Math.min(36600, W0 * (1 + logUniform(1e-3, 5))) });
    const a = R(ca), b = R(cb), w = ' @ ' + JSON.stringify([ca, cb.validityDays]);
    ok(b.k >= a.k, 'k 不降' + w);
    ok(LIGHT_RANK[b.light] <= LIGHT_RANK[a.light], '灯不变差' + w);
    if (c.type !== 'period') { const nw = R(Object.assign({}, c, { validityDays: undefined })); ok(nw.k >= b.k, '没有有效期时 k 最大' + w); }
  }
});
test(`储值卡：赠送变多、折扣变深 → k 不降、灯不变差（${N_PAIRS} 组）`, () => {
  for (let i = 0; i < N_PAIRS; i++) {
    const c = randCard('stored');
    const G0 = c.G || 0, d0 = c.d === undefined ? 1 : c.d;
    const moreG = Object.assign({}, c, { G: G0 + round2(rnd() * c.P) + 0.01 });
    const deeper = Object.assign({}, c, { d: Math.max(0.01, round2(d0 * (0.5 + rnd() * 0.49))) });
    const a = R(c), b = R(moreG), e = R(deeper), w = ' @ ' + JSON.stringify(c);
    ok(b.k >= a.k, '赠送多 → k 不降' + w); ok(LIGHT_RANK[b.light] <= LIGHT_RANK[a.light], '赠送多 → 灯不变差' + w);
    ok(e.k >= a.k, '折扣深 → k 不降' + w); ok(LIGHT_RANK[e.light] <= LIGHT_RANK[a.light], '折扣深 → 灯不变差' + w);
    eq(b.paybackCount, a.paybackCount, '回本次数只看 P 和 u' + w);
  }
});
test(`次卡/期限卡：实付变多 → 回本次数不降、单次成本不降、灯不变好（${N_PAIRS} 组）`, () => {
  for (let i = 0; i < N_PAIRS; i++) {
    const c = randCard(pick(['count', 'period']));
    const c2 = Object.assign({}, c, { P: Math.min(1e8, round2(c.P * (1 + logUniform(1e-3, 5)))) });
    const a = R(c), b = R(c2), w = ' @ ' + JSON.stringify([c, c2.P]);
    ok(b.paybackCount >= a.paybackCount, '回本次数不降' + w);
    ok(cmpNullHigh(b.unitCost, a.unitCost) >= -1e-9, '单次成本不降' + w);
    ok(LIGHT_RANK[b.light] >= LIGHT_RANK[a.light], '灯不变好' + w);
    eq(b.k, a.k, 'k 与 P 无关' + w);
  }
});
test(`次卡：付费或赠送次数变多 → k 不降、单次成本不升（${N_PAIRS} 组）`, () => {
  for (let i = 0; i < N_PAIRS; i++) {
    const c = randCard('count');
    const c2 = Object.assign({}, c, { giftCount: (c.giftCount || 0) + randInt(1, 20) });
    const a = R(c), b = R(c2), w = ' @ ' + JSON.stringify(c);
    ok(b.k >= a.k, w); ok(cmpNullHigh(b.unitCost, a.unitCost) <= 1e-9, w);
  }
});
test(`金额整体放大（P、u、G 同乘 2 或 10）：次数、回本次数、灯都不变，单次成本同比放大（${N_PAIRS} 组）`, () => {
  for (let i = 0; i < N_PAIRS; i++) {
    const c = randCard();
    const lam = pick([2, 10]);
    const c2 = Object.assign({}, c, { P: c.P * lam, u: c.u * lam });
    if (c.G !== undefined) c2.G = c.G * lam;
    if (c2.P > 1e8 || c2.u > 1e6 || (c2.G || 0) > 1e8) continue;
    const a = R(c), b = R(c2), w = ' @ ' + JSON.stringify([c, lam]);
    eq(b.k, a.k, 'k 不变' + w); eq(b.paybackCount, a.paybackCount, '回本次数不变' + w); eq(b.light, a.light, '灯不变' + w);
    if (a.unitCost !== null) near(b.unitCost, a.unitCost * lam, 1e-9, '单次成本同比放大' + w);
  }
});
test('随机乱填（含各种非法值）：从不抛异常；成功时没有 NaN/Infinity，失败时有错误且无结果', () => {
  const POOL = [undefined, null, '', ' ', 'abc', NaN, Infinity, -Infinity, -1, -0, 0, 0.5, 1, 1.5, 7, 60, 3000, '3000', '0.8', true, false, {}, [], 1e9, 1e-12, '1e400'];
  const TYPES = ['stored', 'count', 'period', 'bogus', undefined];
  for (let i = 0; i < 20000; i++) {
    const c = { type: pick(TYPES) };
    for (const field of ['P', 'u', 'f', 'G', 'd', 'paidCount', 'giftCount', 'validityDays']) if (rnd() < 0.8) c[field] = pick(POOL);
    let x;
    try { x = before(c); } catch (e) { fail('抛出异常：' + e.message + ' @ ' + JSON.stringify(c)); }
    if (x.ok) {
      allFinite(x.result); ok(x.errors.length === 0);
      ok(isInt(x.result.k) && x.result.k >= 0);
    } else {
      ok(x.errors.length > 0 && x.result === null, '失败必须带错误' + JSON.stringify(c));
    }
  }
});

// ════════════════════════ I 办卡后（固定“今天”） ════════════════════════
group('K 反推法：要回本至少多久去一次');
/*
 * 回本期限 H：有有效期 = W；没有有效期 = 12 个月 = 365.28 天（“想在一年内回本”）
 * 最低回本频率 f_min = 回本次数 ÷ H；显示时向上取到 1 位小数
 * 能做到 = 卡上额度够回本（回本次数 ≤ N）且 ⌊f × H⌋ ≥ 回本次数（和 k 同一套取整）
 *
 * 例 1 理发储值卡：无有效期 → H = 365.28 天；回本 50 次
 *   f_min = 50 ÷ 365.28 = 0.1369 次/天 = 每周 0.958 次（不到 1 次）= 每月 50 ÷ 12 = 4.17 次 → “每月去 4.2 次”
 *   你填每月 1 次：⌊365.28 ÷ 30.44⌋ = 12 < 50 → 一年内做不到（与黄灯一致：回本线超过 12 个月）
 *   额度够：50 ≤ N = 66
 * 例 2 健身年卡：H = W = 365.28；回本 60 次
 *   f_min = 60 ÷ 365.28 × 7 = 每周 1.1498 次 → “每周去 1.2 次”
 *   你填每周 2 次：⌊104.37⌋ = 104 ≥ 60 → 做得到（绿灯）
 * 例 3 私教课包：H = W = 182.64；回本 30 节
 *   f_min = 30 ÷ 182.64 × 7 = 每周 1.1498 节 → “每周去 1.2 次”
 *   你填每周 1 节：⌊26.09⌋ = 26 < 30 → 做不到（红灯）；额度够：30 ≤ 38，所以问题出在频率，不在卡
 */
test('例 1 理发储值卡：一年内回本至少每月 4.2 次', () => {
  const m = R(EX1).minFreq;
  eq(m.horizonSource, 'oneYear'); near(m.horizonDays, 365.28); near(m.perDay, 50 / 365.28);
  near(m.perWeek, 50 * 7 / 365.28); near(m.perMonth, 50 / 12); eq(m.feasible, true); eq(m.meets, false); eq(m.tooHigh, false);
  near(m.gapPerDay, 1 / 30.44 - 50 / 365.28); near(m.fullUseValue, 3960);
  deepEq(C.fmt.minFreq(m.perDay), { unit: 'month', value: 4.2, text: '每月去 4.2 次' });
  eq(C.fmt.freqIn(MON1, 'month').text, '每月 1 次');
});
test('例 2 健身年卡：有效期内回本至少每周 1.2 次', () => {
  const m = R(EX2).minFreq;
  eq(m.horizonSource, 'expiry'); near(m.horizonDays, 365.28); near(m.perWeek, 60 * 7 / 365.28); near(m.perWeek, 1.1498, 1e-4);
  eq(m.feasible, true); eq(m.meets, true); ok(m.gapPerDay > 0); eq(m.fullUseValue, null, '期限卡不限次');
  deepEq(C.fmt.minFreq(m.perDay), { unit: 'week', value: 1.2, text: '每周去 1.2 次' });
  eq(C.fmt.freqIn(W2, 'week').text, '每周 2 次');
});
test('例 3 私教课包：有效期内回本至少每周 1.2 次，你填的每周 1 次不够', () => {
  const m = R(EX3).minFreq;
  eq(m.horizonSource, 'expiry'); near(m.horizonDays, 182.64); near(m.perWeek, 30 * 7 / 182.64);
  eq(m.feasible, true); eq(m.meets, false); near(m.gapPerDay, 1 / 7 - 30 / 182.64); near(m.fullUseValue, 19000);
  eq(C.fmt.minFreq(m.perDay).text, '每周去 1.2 次');
});
test('次卡：回本次数 > 总次数 → 全部用完也回不了本（频率再高也做不到）', () => {
  // 1000 元 5 节，u = 150：回本 ⌈6.67⌉ = 7 节 > 5 节；全部用完只值 750 元，每节 200 元比平时贵
  for (const f of [W1, W3, 5]) {
    const r = R({ type: 'count', P: 1000, paidCount: 5, u: 150, f, validityDays: 365 });
    eq(r.minFreq.feasible, false); eq(r.minFreq.meets, false); near(r.minFreq.fullUseValue, 750); eq(r.light, 'red');
    near(r.minFreq.perDay, 7 / 365, 1e-12, '原始要求照样给出');
  }
});
test('储值卡：折扣后可用额度不够回本 → 回不了本', () => {
  // 只有尾差的情形：充 1000 不送不打折、u = 60：能用 16 次只值 960 元，回本要 17 次
  const r = R({ type: 'stored', P: 1000, u: 60, f: W3 });
  eq(r.N, 16); eq(r.paybackCount, 17); eq(r.minFreq.feasible, false); eq(r.minFreq.meets, false); near(r.minFreq.fullUseValue, 960);
  // 有折扣就够：充 3000 打 8 折、u = 60：能用 62 次 ≥ 回本 50 次；每周 1 次一年 ⌊52.18⌋ = 52 ≥ 50
  const d = R({ type: 'stored', P: 3000, d: 0.8, u: 60, f: W1 });
  eq(d.N, 62); eq(d.minFreq.feasible, true); eq(d.minFreq.meets, true);
});
test('没有有效期的次卡也按一年算', () => {
  const r = R({ type: 'count', P: 1000, paidCount: 10, u: 120, f: C.FREQ_PRESETS.biweekly });
  eq(r.minFreq.horizonSource, 'oneYear'); near(r.minFreq.perDay, 9 / 365.28); eq(r.minFreq.meets, true); eq(r.light, 'green');
});
test('f_min 超过每天 1 次：标记现实中做不到', () => {
  // 30 天的卡 3000 元、u = 50：回本 60 次 → 每天 2 次
  const r = R({ type: 'period', P: 3000, u: 50, f: W3, validityDays: 30 });
  near(r.minFreq.perDay, 2); eq(r.minFreq.tooHigh, true); eq(r.minFreq.meets, false);
  deepEq(C.fmt.minFreq(r.minFreq.perDay), { unit: 'day', value: 2, text: '每天去 2 次' });
  // 极端：1 天的卡、回本 1 亿次
  const big = R({ type: 'period', P: 1e8, u: 1, f: 5, validityDays: 1 });
  near(big.minFreq.perDay, 1e8); eq(big.minFreq.tooHigh, true); allFinite(big);
  // 恰好每天 1 次不算“做不到”
  eq(R({ type: 'period', P: 300, u: 10, f: 1, validityDays: 30 }).minFreq.tooHigh, false);
});
test('边界：f 恰好等于 f_min → 做得到且不是红灯；略低一点 → 做不到且红灯', () => {
  // 70 天的卡回本 10 次：f_min = 10/70 = 每周 1 次
  const at = R({ type: 'period', P: 1000, u: 100, f: 10 / 70, validityDays: 70 });
  eq(at.minFreq.meets, true); eq(at.light, 'green');
  const below = R({ type: 'period', P: 1000, u: 100, f: 10 / 70 * 0.999, validityDays: 70 });
  eq(below.minFreq.meets, false); eq(below.light, 'red');
  // 浮点：f = 3 / 365.28，回本 3 次，W = 365.28：3 ÷ f 有浮点尾数也要判“做得到”
  const fl = R({ type: 'period', P: 300, u: 100, f: 3 / C.YELLOW_THRESHOLD_DAYS, validityDays: C.YELLOW_THRESHOLD_DAYS });
  eq(fl.minFreq.meets, true); eq(fl.light, 'green');
});
test('显示：最低频率选最好懂的单位，数值向上取 1 位小数', () => {
  const cases = [
    [2, 'day', 2, '每天去 2 次'], [1.01, 'day', 1.1, '每天去 1.1 次'], [1, 'week', 7, '每周去 7 次'],
    [1.2 / 7, 'week', 1.2, '每周去 1.2 次'], [1.21 / 7, 'week', 1.3, '每周去 1.3 次'], [1 / 7, 'week', 1, '每周去 1 次'],
    [50 / 365.28, 'month', 4.2, '每月去 4.2 次'], [1 / 30.44, 'month', 1, '每月去 1 次'],
    [1 / 45, 'interval', 45, '每 45 天去 1 次'], [1 / 365.28, 'interval', 365, '每 365 天去 1 次'], [1 / 45.9, 'interval', 45, '每 45 天去 1 次']
  ];
  for (const [pd, unit, value, text] of cases) deepEq(C.fmt.minFreq(pd), { unit, value, text }, `minFreq(${pd})`);
  for (const bad of [null, undefined, 0, -1, NaN, Infinity]) eq(C.fmt.minFreq(bad).text, '—');
  eq(C.fmt.freqIn(0, 'week').text, '一次都不去'); eq(C.fmt.freqIn(1 / 30.44, 'interval').text, '每 30.4 天去 1 次');
  eq(C.fmt.freqIn(2, 'day').text, '每天 2 次'); eq(C.fmt.freqIn(null, 'week').text, '—');
});
test(`随机 ${N_RANDOM} 张卡：反推法与结论灯一致`, () => {
  for (const c of randomCards) {
    const r = R(c), m = r.minFreq, w = ' @ ' + JSON.stringify(c);
    allFinite(m);
    near(m.perDay, r.paybackCount / m.horizonDays, 1e-12, 'f_min = 回本次数 ÷ H' + w);
    eq(m.horizonSource, r.W !== null ? 'expiry' : 'oneYear');
    eq(m.feasible, r.N === null || r.paybackCount <= r.N, '额度够 ⇔ 回本次数 ≤ N' + w);
    if (r.W !== null) eq(m.meets, r.light !== 'red', '有有效期：做得到 ⇔ 不是红灯' + w);
    else eq(m.meets, r.light === 'green', '没有有效期：一年内做得到 ⇔ 绿灯' + w);
    if (m.meets) ok(c.f >= m.perDay * (1 - 1e-9), '做得到 → f ≥ f_min' + w);
    if (m.feasible && !m.meets) ok(c.f < m.perDay * (1 + 1e-9), '额度够但做不到 → f < f_min' + w);
    eq(m.tooHigh, m.perDay > 1);
    if (m.fullUseValue !== null) eq(m.feasible, m.fullUseValue >= c.P * (1 - 1e-9), '额度够 ⇔ 全部用完的价值 ≥ P' + w);
    const shown = C.fmt.minFreq(m.perDay);
    const back = { day: shown.value, week: shown.value / 7, month: shown.value / 30.44, interval: 1 / shown.value }[shown.unit];
    ok(back >= m.perDay * (1 - 1e-9), '显示的“至少”不低于真实要求' + w);
  }
});
test(`反推法单调性：P 升 f_min 不降；u 升 f_min 不升；有效期变长 f_min 不升（各 ${N_PAIRS} 组）`, () => {
  for (let i = 0; i < N_PAIRS; i++) {
    const c = randCard();
    const base = R(c).minFreq.perDay, w = ' @ ' + JSON.stringify(c);
    const pUp = Object.assign({}, c, { P: Math.min(1e8, round2(c.P * (1 + logUniform(1e-3, 5)))) });
    ok(R(pUp).minFreq.perDay >= base * (1 - 1e-12), 'P 升 f_min 不降' + w);
    const uUp = Object.assign({}, c, { u: Math.min(1e6, c.u * (1 + logUniform(1e-3, 10))) });
    ok(R(uUp).minFreq.perDay <= base * (1 + 1e-12), 'u 升 f_min 不升' + w);
    if (c.validityDays !== undefined) {
      const wUp = Object.assign({}, c, { validityDays: Math.min(36600, c.validityDays * (1 + logUniform(1e-3, 5))) });
      ok(R(wUp).minFreq.perDay <= base * (1 + 1e-12), '有效期变长 f_min 不升' + w);
    }
    ok(R(Object.assign({}, c, { f: randFreq() })).minFreq.perDay === base, 'f_min 与用户填的频率无关' + w);
  }
});
test(`办卡当天：卡包里“回本还需每周去几次”= 办卡前的 f_min（${N_PAIRS} 组）`, () => {
  for (let i = 0; i < N_PAIRS; i++) {
    const c = randCard();
    const pre = R(c);
    const post = C.analyzeAfter(Object.assign({}, c, { startDate: '2026-12-01' }), [], '2026-12-01').result;
    const w = ' @ ' + JSON.stringify(c);
    eq(post.canStillPayBack, pre.minFreq.feasible, '额度够不够回本一致' + w);
    if (pre.minFreq.feasible) near(post.perWeekToPayBack, pre.minFreq.perWeek, 1e-9, '每周次数一致' + w);
    else eq(post.perWeekToPayBack, null);
    if (post.perWeekToPayBack !== null) eq(post.payBackTooHigh, post.perWeekToPayBack > 7);
  }
});

group('I 办卡后');
const TODAY = '2026-12-01';
const after = (card, ins, today) => C.analyzeAfter(card, ins, today === undefined ? TODAY : today);
const A = (card, ins, today) => { const x = after(card, ins, today); if (!x.ok) fail('意外错误 ' + JSON.stringify(x.errors)); allFinite(x.result); return x; };
const dates = (...ds) => ds.map(date => ({ date }));
const hasWarn = (x, code, count) => x.warnings.some(w => w.code === code && (count === undefined || w.count === count));

/*
 * 情形 A：健身年卡（期限卡）P=3000，u=50，估计每周 2 次，期限 365.28 天，2026-09-01 办卡；今天 2026-12-01
 *   已过天数      = 9/1→12/1 = 30+31+30 = 91 天
 *   打卡 5 次     → 已用价值 5×50 = 250；回本进度 250/3000 = 8.3%；还差 ⌈2750/50⌉ = 55 次
 *   累计单次成本  = 3000/5 = 600 元
 *   实际频率      = 5/91 次/天 = 每周 0.38 次（每月 1.7 次）；估计的 19%；按估计到今天应去 2/7×91 = 26 次
 *   剩余天数      = 365.28 − 91 = 274.28 天
 *   押在店里      = 3000 × 274.28/365.28 = 2252.63 元
 *   到期前按实际频率还能去 ⌊5/91 × 274.28⌋ = ⌊15.07⌋ = 15 次 < 55 → 到期回不了本
 *   要回本每周得去 55 ÷ (274.28/7) = 1.40 次
 *   最后能用的日期 = 9/1 + ⌈365.28⌉ − 1 = 9/1 + 365 天 = 2027-09-01
 */
const GYM = { type: 'period', P: 3000, u: 50, f: W2, validityDays: C.months(12), startDate: '2026-09-01' };
const GYM_IN = dates('2026-09-01', '2026-09-15', '2026-10-08', '2026-10-30', '2026-11-20');
test('A 健身年卡：已用、回本进度、累计单次成本', () => {
  const r = A(GYM, GYM_IN).result;
  eq(r.elapsedDays, 91); near(r.activeDays, 91); eq(r.usedCount, 5); near(r.usedValue, 250);
  near(r.paybackRatio, 250 / 3000); eq(C.fmt.percent(r.paybackRatio), '8%'); eq(r.paidBack, false);
  eq(r.paybackVisitsLeft, 55); near(r.cumulativeUnitCost, 600);
  eq(r.firstVisit, '2026-09-01'); eq(r.lastVisit, '2026-11-20'); eq(r.spent, null); eq(r.balance, null);
});
test('A 健身年卡：频率对比', () => {
  const r = A(GYM, GYM_IN).result;
  near(r.actualFreq, 5 / 91); eq(r.freqReliable, true); near(r.estimatedFreq, 2 / 7);
  near(r.freqRatio, (5 / 91) / (2 / 7)); near(r.expectedByNow, 26);
  eq(C.fmt.freq(r.actualFreq), '每月 1.7 次');
});
test('A 健身年卡：剩余、押在店里、预测', () => {
  const r = A(GYM, GYM_IN).result;
  near(r.remainingDays, 274.28); eq(r.remainingVisits, null, '期限卡不限次');
  near(r.locked, 3000 * 274.28 / 365.28); near(r.locked, 2252.628, 1e-6);
  eq(r.expired, false); eq(r.expiredLoss, 0); eq(r.expiryDate, '2027-09-01');
  eq(r.projSource, 'actual'); near(r.projFreq, 5 / 91);
  eq(r.visitsBeforeExpiry, 15); eq(r.canStillPayBack, true); eq(r.willPayBack, false); eq(r.daysToPayBack, null);
  near(r.perWeekToPayBack, 55 / (274.28 / 7)); eq(C.fmt.num(r.perWeekToPayBack, 1), '1.4');
  eq(r.perWeekToUseUp, null, '期限卡没有“用完”'); eq(r.daysToUseUp, null);
});

/*
 * 情形 B：理发储值卡 P=3000，G=1000，会员 8 折，u=60，估计每月 1 次，无有效期，2026-06-01 办卡；今天 2026-12-01
 *   已过天数   = 30+31+31+30+31+30 = 183 天
 *   每次默认扣 60×0.8 = 48；5 次打卡扣款 48、48、100（染发，自填）、48、"48"（字符串）
 *   已扣       = 292；余额 = 4000 − 292 = 3708；按默认扣款还能用 ⌊3708/48⌋ = ⌊77.25⌋ = 77 次
 *   已用价值   = 292 ÷ 0.8 = 365（把扣款按折扣折回平时价）
 *   回本进度   = 365/3000 = 12.2%；还差 ⌈2635/60⌉ = ⌈43.92⌉ = 44 次
 *   押在店里   = 3000 × 3708/4000 = 2781 元
 *   实际频率   = 5/183 次/天；对比估计 = (5/183)/(1/30.44) = 152.2/183 = 0.832
 *   无有效期   → 不算到期前次数；按实际频率用完还要 77 ÷ (5/183) = 2818.2 天
 */
const HAIR = { type: 'stored', P: 3000, G: 1000, d: 0.8, u: 60, f: MON1, startDate: '2026-06-01' };
const HAIR_IN = [{ date: '2026-06-01' }, { date: '2026-07-10' }, { date: '2026-08-20', charge: 100 }, { date: '2026-10-05' }, { date: '2026-11-28', charge: '48' }];
test('B 理发储值卡：扣款、余额、已用价值', () => {
  const x = A(HAIR, HAIR_IN), r = x.result;
  eq(r.elapsedDays, 183); eq(r.usedCount, 5); near(r.spent, 292); near(r.balance, 3708); near(r.totalBalance, 4000);
  eq(r.remainingVisits, 77); near(r.usedValue, 365); near(r.paybackRatio, 365 / 3000);
  eq(r.paybackVisitsLeft, 44); near(r.cumulativeUnitCost, 600); near(r.locked, 2781);
  eq(x.warnings.length, 0, JSON.stringify(x.warnings));
});
test('B 理发储值卡：无有效期的预测', () => {
  const r = A(HAIR, HAIR_IN).result;
  near(r.freqRatio, 152.2 / 183); eq(r.remainingDays, null); eq(r.expiryDate, null); eq(r.expired, false);
  eq(r.visitsBeforeExpiry, null); near(r.daysToUseUp, 77 * 183 / 5); eq(r.canStillPayBack, true); eq(r.willPayBack, true);
  near(r.daysToPayBack, 44 * 183 / 5, 1e-9, '还差 44 次 ÷ 实际频率 5/183');
  // 没有有效期：回本期限 = 办卡起一年（365.28 天），已过 183 天，还剩 182.28 天 = 26.04 周
  // 回本还需每周去 44 ÷ (182.28/7) = 1.69 次；没有有效期不算“用完还需每周几次”
  eq(r.payBackHorizon, 'oneYearFromStart'); near(r.payBackDaysLeft, 182.28);
  near(r.perWeekToPayBack, 44 / (182.28 / 7)); eq(C.fmt.num(r.perWeekToPayBack, 1), '1.7'); eq(r.payBackTooHigh, false);
  eq(r.perWeekToUseUp, null);
});
test('B 理发储值卡：办卡满一年还没回本 → 不再算“一年内回本每周几次”', () => {
  const r = A(Object.assign({}, HAIR, { startDate: '2025-11-01' }), dates('2025-11-05', '2026-03-01')).result;
  ok(r.elapsedDays > 365.28); eq(r.payBackDaysLeft, 0); eq(r.perWeekToPayBack, null); eq(r.paidBack, false); eq(r.payBackTooHigh, false);
});

/*
 * 情形 C：私教课包 P=14888，38 节，u=500，估计每周 1 节，有效期 182.64 天，2026-08-01 办卡；今天 2026-12-01
 *   已过天数  = 31+30+31+30 = 122 天；打卡 3 次
 *   已用价值  = 1500；进度 1500/14888 = 10.1%；还差 ⌈13388/500⌉ = ⌈26.78⌉ = 27 节
 *   累计单次  = 14888/3 = 4962.67 元
 *   剩余      = 35 节、182.64 − 122 = 60.64 天（= 8.663 周）
 *   押在店里  = 14888 × 35/38 = 13712.63 元
 *   实际频率  = 3/122；到期前还能去 ⌊3/122 × 60.64⌋ = ⌊1.49⌋ = 1 节
 *   要回本每周 27/8.663 = 3.12 节；要用完每周 35/8.663 = 4.04 节
 *   最后能用的日期 = 8/1 + 182 天 = 2027-01-30
 */
const PT = { type: 'count', P: 14888, paidCount: 38, u: 500, f: W1, validityDays: C.months(6), startDate: '2026-08-01' };
const PT_IN = dates('2026-08-01', '2026-08-20', '2026-09-10');
test('C 私教课包：进度、剩余、押在店里', () => {
  const r = A(PT, PT_IN).result;
  eq(r.elapsedDays, 122); eq(r.usedCount, 3); near(r.usedValue, 1500); near(r.paybackRatio, 1500 / 14888);
  eq(r.paybackVisitsLeft, 27); near(r.cumulativeUnitCost, 14888 / 3);
  eq(r.totalCount, 38); eq(r.remainingVisits, 35); near(r.remainingDays, 60.64);
  near(r.locked, 14888 * 35 / 38); near(r.locked, 13712.63, 1e-6); eq(r.expiryDate, '2027-01-30');
});
test('C 私教课包：按实际频率预测、每周需去几次', () => {
  const r = A(PT, PT_IN).result;
  near(r.actualFreq, 3 / 122); eq(r.visitsBeforeExpiry, 1); eq(r.canStillPayBack, true); eq(r.willPayBack, false);
  near(r.perWeekToPayBack, 27 / (60.64 / 7)); near(r.perWeekToUseUp, 35 / (60.64 / 7));
  eq(C.fmt.num(r.perWeekToPayBack, 1), '3.1'); eq(C.fmt.num(r.perWeekToUseUp, 1), '4');
});

/*
 * 情形 D：已到期的次卡 P=2000，10 节送 2 节，u=200，有效期 182.64 天，2026-03-01 办卡；今天 2026-12-01
 *   最后能用的日期 = 3/1 + 182 天 = 2026-08-30（偏移 0～182 天有效，182 < 182.64）
 *   打卡：3/1、4/1、5/1、8/29（偏移 181，有效）、8/31（偏移 183，到期后，不计）
 *   已用 4 节，价值 800，进度 40%；N = 12，剩 8 节随卡作废
 *   到期 → 押在店里 = 0；作废的实付本金 ≈ 2000 × 8/12 = 1333.33
 *   实际频率按卡“活着”的 182.64 天算：4/182.64
 */
const EXP = { type: 'count', P: 2000, paidCount: 10, giftCount: 2, u: 200, f: W1, validityDays: C.months(6), startDate: '2026-03-01' };
const EXP_IN = dates('2026-03-01', '2026-04-01', '2026-05-01', '2026-08-29', '2026-08-31');
test('D 已到期：到期后的打卡不计，押在店里归零，作废本金', () => {
  const x = A(EXP, EXP_IN), r = x.result;
  eq(r.expiryDate, '2026-08-30'); eq(r.expired, true); eq(r.elapsedDays, 275); near(r.activeDays, 182.64);
  eq(r.usedCount, 4); near(r.paybackRatio, 0.4); eq(r.paybackVisitsLeft, 6);
  eq(r.remainingVisits, 0); eq(r.remainingDays, 0); eq(r.locked, 0); near(r.expiredLoss, 2000 * 8 / 12);
  near(r.actualFreq, 4 / 182.64); eq(r.visitsBeforeExpiry, 0); eq(r.canStillPayBack, false); eq(r.willPayBack, false);
  eq(r.perWeekToPayBack, null); eq(r.perWeekToUseUp, null);
  ok(hasWarn(x, 'ignored_afterExpiry', 1));
});
test('D 到期当天边界：偏移 182 天（8/30）还能用', () => {
  const r = A(EXP, dates('2026-08-30')).result;
  eq(r.usedCount, 1);
});
test('D 有效期按整天填时的边界：30 天卡，第 29 天（偏移）能用，第 30 天不能用', () => {
  const card = { type: 'period', P: 148, u: 15, f: W3, validityDays: 30, startDate: '2026-10-01' };
  eq(A(card, dates('2026-10-30')).result.usedCount, 1, '偏移 29 天');
  eq(A(card, dates('2026-10-31')).result.usedCount, 0, '偏移 30 天 = 到期后');
  eq(A(card, []).result.expiryDate, '2026-10-30');
});
test('期限卡到期：押在店里归零', () => {
  const r = A(Object.assign({}, GYM, { startDate: '2025-01-01' }), dates('2025-01-02'), TODAY).result;
  eq(r.expired, true); eq(r.locked, 0); eq(r.remainingDays, 0); eq(r.visitsBeforeExpiry, 0);
});
test('储值卡到期：剩余余额折成的本金记为作废', () => {
  const card = { type: 'stored', P: 1000, G: 250, u: 50, f: W1, validityDays: 90, startDate: '2026-01-01' };
  const r = A(card, dates('2026-01-05', '2026-01-12')).result;
  // 余额 1250 − 100 = 1150；作废本金 = 1000 × 1150/1250 = 920
  eq(r.expired, true); eq(r.locked, 0); near(r.balance, 1150); near(r.expiredLoss, 920); eq(r.remainingVisits, 0);
});

/*
 * 情形 E：数据不足 2 周。月卡 P=300，u=30，估计每周 3 次，期限 30.44 天，2026-11-25 办卡；今天 12-01（6 天）
 *   打卡 2 次 → 实际频率 2/6 但标记“不足”，往后的预测改用估计频率 3/7
 *   剩余 24.44 天 → 还能去 ⌊3/7 × 24.44⌋ = ⌊10.47⌋ = 10 次；回本还差 ⌈240/30⌉ = 8 次 → 能回本
 *   押在店里 = 300 × 24.44/30.44 = 240.87
 */
test('E 数据不足 2 周：标记不足，预测改用估计频率', () => {
  const card = { type: 'period', P: 300, u: 30, f: W3, validityDays: C.months(1), startDate: '2026-11-25' };
  const r = A(card, dates('2026-11-25', '2026-11-27')).result;
  eq(r.elapsedDays, 6); near(r.actualFreq, 2 / 6); eq(r.freqReliable, false);
  eq(r.projSource, 'estimate'); near(r.projFreq, 3 / 7);
  near(r.remainingDays, 24.44); eq(r.visitsBeforeExpiry, 10); eq(r.paybackVisitsLeft, 8); eq(r.willPayBack, true);
  near(r.daysToPayBack, 8 * 7 / 3, 1e-9, '数据不足时按估计频率：8 ÷ (3/7)');
  near(r.locked, 300 * 24.44 / 30.44);
});
test('E 恰好 14 天：数据算够', () => {
  const card = { type: 'period', P: 300, u: 30, f: W3, validityDays: 60, startDate: '2026-11-17' };
  const r = A(card, dates('2026-11-17')).result;
  eq(r.elapsedDays, 14); eq(r.freqReliable, true); eq(r.projSource, 'actual');
  const r13 = A(Object.assign({}, card, { startDate: '2026-11-18' }), dates('2026-11-18')).result;
  eq(r13.freqReliable, false);
});
test('F 办卡当天、还没打卡：没有除以 0', () => {
  for (const card of [Object.assign({}, PT, { startDate: TODAY }), Object.assign({}, GYM, { startDate: TODAY }), Object.assign({}, HAIR, { startDate: TODAY })]) {
    const r = A(card, []).result;
    eq(r.elapsedDays, 0); eq(r.usedCount, 0); eq(r.actualFreq, null); eq(r.freqRatio, null); eq(r.cumulativeUnitCost, null);
    eq(r.freqReliable, false); near(r.locked, card.P); eq(r.paybackRatio, 0); eq(r.paidBack, false);
    eq(r.paybackVisitsLeft, C.ceilSafe(card.P / card.u)); eq(r.firstVisit, null);
  }
});
test('F 办卡当天打卡 1 次：已过 0 天也不出 Infinity', () => {
  const r = A(Object.assign({}, GYM, { startDate: TODAY }), dates(TODAY)).result;
  eq(r.usedCount, 1); eq(r.actualFreq, null); near(r.cumulativeUnitCost, 3000);
});
test('F 频率估计为 0：对比为空，不出 NaN', () => {
  const r = A(Object.assign({}, GYM, { f: 0 }), GYM_IN).result;
  eq(r.freqRatio, null); eq(r.expectedByNow, 0);
});
test('G 各种无效或越界的打卡记录：不计入并给出数量', () => {
  const card = { type: 'count', P: 300, paidCount: 3, u: 120, f: W1, startDate: '2026-11-01' };
  const ins = [
    { date: '2026-10-31' },               // 早于办卡
    { date: '2026-12-02' },               // 晚于今天
    { date: '2026-02-30' },               // 不存在的日期
    { date: '2026-11-05', charge: -5 },   // 扣款为负
    { date: '2026-11-06', charge: 'abc' },// 扣款不是数字
    null,                                 // 空记录
    { date: '2026-11-02' }, { date: '2026-11-03' },
    { date: '2026-11-03', charge: 50 },   // 同一天两次，合法；次卡的扣款被忽略
    { date: '2026-11-10' },               // 超过 3 次
    { date: '2026/11/11' }                // 日期格式不对
  ];
  const x = A(card, ins), r = x.result;
  eq(r.usedCount, 3); eq(r.remainingVisits, 0); eq(r.locked, 0); eq(r.expired, false);
  ok(hasWarn(x, 'ignored_beforeStart', 1)); ok(hasWarn(x, 'ignored_future', 1)); ok(hasWarn(x, 'ignored_invalid', 5));
  ok(hasWarn(x, 'ignored_overCount', 1)); ok(hasWarn(x, 'chargeIgnored', 1));
  eq(r.paidBack, true, '3×120 = 360 ≥ 300'); eq(r.paybackVisitsLeft, 0);
});
test('H 储值卡余额不够扣：卡里只扣剩下的钱（差额算现金补），余额为 0 后的打卡不计', () => {
  // P=100，u=60，每次扣 60：第 1 次后余额 40；第 2 次只能从卡里扣 40（另 20 元现金补），余额 0；第 3 次卡里没钱 → 不计
  const x = A({ type: 'stored', P: 100, u: 60, f: W1, startDate: '2026-11-01' }, dates('2026-11-02', '2026-11-09', '2026-11-16'));
  const r = x.result;
  eq(r.usedCount, 2); near(r.spent, 100); eq(r.balance, 0); eq(r.remainingVisits, 0); eq(r.locked, 0);
  near(r.usedValue, 100, 1e-9, '只算卡里付出的部分：60 + 40'); eq(r.paidBack, true);
  ok(hasWarn(x, 'partialCharge', 1)); ok(hasWarn(x, 'ignored_insufficientBalance', 1));
  // 只打 1 次：余额 40，押在店里 = 100 × 40/100 = 40
  const y = A({ type: 'stored', P: 100, u: 60, f: W1, startDate: '2026-11-01' }, dates('2026-11-02'));
  near(y.result.balance, 40); near(y.result.locked, 40); eq(y.result.remainingVisits, 0, '40 元不够默认扣一次');
});
test('I 已经回本：还差 0 次，不再计算每周需去', () => {
  const card = { type: 'period', P: 500, u: 50, f: W2, validityDays: C.months(12), startDate: '2026-10-01' };
  const ins = []; for (let i = 0; i < 12; i++) ins.push({ date: C.addDays('2026-10-01', i * 5) });
  const r = A(card, ins).result;
  eq(r.usedCount, 12); near(r.usedValue, 600); eq(r.paidBack, true); eq(r.paybackVisitsLeft, 0); near(r.paybackRatio, 1.2);
  eq(r.perWeekToPayBack, null); eq(r.willPayBack, true); eq(r.canStillPayBack, true); eq(r.daysToPayBack, 0);
});
test('I 回本的浮点边界：7 次 × 0.1 元 = 0.7 元也算回本', () => {
  const card = { type: 'period', P: 0.7, u: 0.1, f: W3, validityDays: 60, startDate: '2026-11-01' };
  const ins = []; for (let i = 0; i < 7; i++) ins.push({ date: C.addDays('2026-11-01', i) });
  const r = A(card, ins).result;
  eq(r.paidBack, true); eq(r.paybackVisitsLeft, 0);
});
test('J 打卡顺序无关', () => {
  const shuffled = [GYM_IN[3], GYM_IN[0], GYM_IN[4], GYM_IN[2], GYM_IN[1]];
  deepEq(A(GYM, shuffled), A(GYM, GYM_IN));
});
test('K 不读系统时间：同样的“今天”结果相同，换“今天”结果改变', () => {
  deepEq(A(GYM, GYM_IN, TODAY), A(GYM, GYM_IN, TODAY));
  const later = A(GYM, GYM_IN, '2027-03-01').result;
  ok(later.locked < A(GYM, GYM_IN).result.locked);
});
test('L 办卡后的错误输入', () => {
  const bad = [
    [Object.assign({}, GYM, { startDate: undefined }), GYM_IN, TODAY, 'startDate'],
    [Object.assign({}, GYM, { startDate: '2026-09-31' }), GYM_IN, TODAY, 'startDate'],
    [GYM, GYM_IN, '2026-08-31', 'today'],          // 今天早于办卡
    [GYM, GYM_IN, undefined, 'today'],
    [GYM, GYM_IN, '12/01/2026', 'today'],
    [GYM, 'not array', TODAY, 'checkins'],
    [GYM, { date: TODAY }, TODAY, 'checkins'],
    [Object.assign({}, GYM, { P: -1 }), GYM_IN, TODAY, 'P'],
    [Object.assign({}, GYM, { validityDays: '' }), GYM_IN, TODAY, 'validityDays']
  ];
  for (const [card, ins, today, field] of bad) {
    const x = C.analyzeAfter(card, ins, today);
    eq(x.ok, false, field); eq(x.result, null);
    ok(x.errors.some(e => e.field === field), `应有 ${field} 错误：${JSON.stringify(x.errors)}`);
  }
  for (const card of [null, undefined, 'x']) eq(C.analyzeAfter(card, [], TODAY).ok, false);
  eq(A(GYM, null).result.usedCount, 0, 'checkins 为 null 视为没有打卡');
  eq(A(GYM, undefined).result.usedCount, 0);
});
test('M 打卡记录数组不被修改', () => {
  const ins = JSON.parse(JSON.stringify(HAIR_IN));
  const before = JSON.stringify(ins);
  after(HAIR, ins);
  eq(JSON.stringify(ins), before);
});

// ════════════════════════ J 办卡后不变量（随机） ════════════════════════
group('J 办卡后不变量');
function randAfterCase() {
  const card = randCard();
  if (card.f > 1) card.f = pick(FREQS);
  const startOffset = randInt(0, 800);
  card.startDate = C.addDays(TODAY, -startOffset);
  const n = randInt(0, 40);
  const ins = [];
  for (let i = 0; i < n; i++) {
    const e = { date: C.addDays(TODAY, -randInt(-5, startOffset + 5)) };
    if (card.type === 'stored' && rnd() < 0.3) e.charge = round2(card.u * (0.2 + rnd() * 2));
    ins.push(e);
  }
  return { card, ins };
}
const N_AFTER = 3000;
test(`随机 ${N_AFTER} 张卡逐条加入打卡：押在店里在 [0, P] 且单调不增，进度单调不减，各项守恒`, () => {
  for (let t = 0; t < N_AFTER; t++) {
    const { card, ins } = randAfterCase();
    let prev = null;
    for (let i = 0; i <= ins.length; i++) {
      const x = after(card, ins.slice(0, i));
      if (!x.ok) fail('意外错误 ' + JSON.stringify(x.errors) + JSON.stringify(card));
      const r = x.result, w = ' @ ' + JSON.stringify({ card, n: i });
      allFinite(r);
      ok(r.locked >= 0 && r.locked <= card.P * (1 + 1e-12), '0 ≤ 押在店里 ≤ P' + w);
      ok(r.locked + r.expiredLoss <= card.P * (1 + 1e-9), '押在店里 + 作废 ≤ P' + w);
      ok(isInt(r.usedCount) && r.usedCount >= 0 && r.usedCount <= i, '已用次数是整数且不超过记录数' + w);
      near(r.paybackRatio, r.usedValue / card.P, 1e-12, '进度 = 已用价值 ÷ P' + w);
      ok(isInt(r.paybackVisitsLeft) && r.paybackVisitsLeft >= 0, w);
      if (!r.paidBack) {
        ok(r.paybackVisitsLeft * card.u >= (card.P - r.usedValue) * (1 - 1e-9), '还差次数够回本' + w);
        ok((r.paybackVisitsLeft - 1) * card.u < (card.P - r.usedValue) * (1 + 1e-9) + 1e-9, '还差次数是最少的' + w);
      } else eq(r.paybackVisitsLeft, 0);
      if (card.type === 'count') {
        ok(r.usedCount <= r.totalCount, '次卡：已用 ≤ 总次数' + w);
        if (!r.expired) eq(r.remainingVisits + r.usedCount, r.totalCount, '次卡：剩余 + 已用 = 总次数' + w);
      }
      if (card.type === 'stored') {
        near(r.balance + r.spent, r.totalBalance, 1e-9, '储值卡：余额 + 已扣 = 总额度' + w);
        ok(r.balance >= 0, '余额不为负' + w);
      }
      if (r.remainingDays !== null) ok(r.remainingDays >= 0, w);
      if (r.visitsBeforeExpiry !== null) ok(isInt(r.visitsBeforeExpiry) && r.visitsBeforeExpiry >= 0, w);
      if (r.perWeekToPayBack !== null) ok(r.perWeekToPayBack > 0, w);
      eq(r.daysToPayBack === null, !r.willPayBack, '能回本才有“还要多久回本”' + w);
      if (r.daysToPayBack !== null && r.remainingDays !== null) ok(r.daysToPayBack <= r.remainingDays + 1e-6 || r.paidBack, '有有效期的卡，预测回本时间不晚于到期' + w);
      if (prev) {
        ok(r.locked <= prev.locked + 1e-9, '多一条打卡，押在店里不增' + w);
        // 储值卡例外：补录一条更早的打卡，可能让后面某次变成“卡里已没钱”而不计，次数可以减少；但已扣金额和进度不会减少
        const appendedIsLatest = ins.slice(0, i - 1).every(e => C.parseDate(e.date) === null || C.parseDate(ins[i - 1].date) === null || C.parseDate(e.date) <= C.parseDate(ins[i - 1].date));
        if (card.type !== 'stored' || appendedIsLatest) ok(r.usedCount >= prev.usedCount, '已用次数不减' + w);
        ok(r.usedCount <= prev.usedCount + 1, '一条打卡最多加 1 次' + w);
        if (card.type === 'stored') ok(r.spent >= prev.spent - 1e-9, '储值卡：已扣金额不减' + w);
        ok(r.paybackRatio >= prev.paybackRatio - 1e-12, '回本进度不减' + w);
        ok(r.paybackVisitsLeft <= prev.paybackVisitsLeft, '还差次数不增' + w);
      }
      prev = r;
    }
  }
});
test(`随机：“今天”往后推，押在店里不增（${N_AFTER} 组）`, () => {
  for (let t = 0; t < N_AFTER; t++) {
    const { card } = randAfterCase();
    const ins = randAfterCase().ins.filter(e => C.parseDate(e.date) <= C.parseDate(TODAY));   // 只用今天及以前的打卡
    const a = after(card, ins, TODAY).result;
    const b = after(card, ins, C.addDays(TODAY, randInt(1, 400))).result;
    ok(b.locked <= a.locked + 1e-9, '押在店里不增 @ ' + JSON.stringify(card));
    ok(b.usedCount === a.usedCount, '没有新打卡，已用次数不变');
  }
});
test(`随机：打卡顺序打乱结果不变（不含自填扣款，${N_AFTER} 组）`, () => {
  for (let t = 0; t < N_AFTER; t++) {
    const { card, ins } = randAfterCase();
    const plain = ins.map(e => ({ date: e.date }));
    const shuffled = plain.slice().sort(() => rnd() - 0.5);
    deepEq(after(card, shuffled), after(card, plain), JSON.stringify(card));
  }
});
test('办卡前后一致：严格按估计频率打卡到期满，已用次数与办卡前的 k 相差不超过 1 次', () => {
  let checked = 0;
  for (let t = 0; t < 3000; t++) {
    const card = randCard(pick(['count', 'period', 'stored']));
    card.f = pick(FREQS);
    if (card.validityDays === undefined || card.validityDays > 2000) card.validityDays = C.months(pick([1, 3, 6, 12]));
    if (card.type === 'stored') delete card.d;   // 统一按默认扣款
    const pre = R(card);
    if (pre.k > 400) continue;
    card.startDate = '2026-01-01';
    const ins = [];
    for (let i = 1; i <= pre.k + 5; i++) ins.push({ date: C.addDays(card.startDate, Math.round(i / card.f)) });
    const r = after(card, ins, C.addDays(card.startDate, Math.ceil(card.validityDays) + 10)).result;
    ok(Math.abs(r.usedCount - pre.k) <= 1, `办卡后 ${r.usedCount} 次 vs 办卡前 k=${pre.k} @ ` + JSON.stringify(card));
    checked++;
  }
  ok(checked > 1000, '有效样本足够多');
});
test('随机乱填打卡记录：从不抛异常、没有 NaN', () => {
  const POOL = [undefined, null, '', 'x', '2026-11-30', '2026-02-29', '2026-12-31', 5, {}, [], '2026-11-15 '];
  const CH = [undefined, null, '', 'x', -1, 0, 30, '30', NaN, Infinity, 1e7];
  for (let t = 0; t < 3000; t++) {
    const card = Object.assign(randCard(), { startDate: pick(['2026-06-01', '2026-11-30', TODAY]) });
    const ins = [];
    for (let i = randInt(0, 10); i > 0; i--) ins.push(rnd() < 0.1 ? pick(POOL) : { date: pick(POOL), charge: pick(CH) });
    let x;
    try { x = after(card, ins); } catch (e) { fail('抛出异常 ' + e.message); }
    if (x.ok) allFinite(x.result); else ok(x.errors.length > 0);
  }
});

// ───────────────────────── L 评分（加分制） ─────────────────────────
group('L 评分');
global.window = global.window || {};
require('../js/config.js');
const CFG = global.window.APP_CONFIG;
const SGYM = { type: 'period', P: 3000, u: 50, f: C.FREQ_PRESETS.w2, validityDays: C.months(12) };
const SHAIR = { type: 'stored', P: 3000, G: 1000, u: 60, f: C.FREQ_PRESETS.monthly };
function score(card, opts) {
  const b = before(card); if (!b.ok) fail('卡片输入有误');
  return C.scoreCard(b.result, Object.assign({ dims: CFG.shopDims.gym }, opts || {}));
}
const sumItems = (s) => s.items.reduce((a, it) => a + it.points, 0);

test('健身算例：+40 −5 −8 −8 +8 +5 = +32，还行（手算）', () => {
  const x = score(SGYM, { commuteMin: 25, ratings: { shower: -1, clean: -1, crowd: 1, gear: 1 } });
  ok(x.ok);
  const s = x.score;
  deepEq(s.items.map((it) => it.points), [40, -5, -8, 8, -8, 5], "明细按配置顺序：钱、路、洗浴、人流、卫生、器械");
  eq(s.total, 32); eq(s.raw, 32); eq(s.capped, false); eq(s.tier, 'ok');
  eq(s.roadMinutesTotal, 104 * 2 * 25, '路上总分钟 = 104 次 × 往返 50 分钟');
});
test('同一张卡每周只去 0.5 次：回不了本，−48，先别办', () => {
  const s = score(Object.assign({}, SGYM, { f: 0.5 / 7 }), { commuteMin: 25, ratings: { shower: -1, clean: -1, crowd: 1, gear: 1 } }).score;
  eq(s.items[0].points, -40); eq(s.total, -48); eq(s.tier, 'no'); eq(s.capped, false);
});
test('回不了本 + 好店：原始分 +12，封顶 −1，仍是先别办', () => {
  const all = {}; CFG.shopDims.gym.forEach((d) => { all[d.key] = 1; });
  const s = score(Object.assign({}, SGYM, { f: 0.5 / 7 }), { commuteMin: 5, ratings: all }).score;
  eq(s.raw, -40 + 10 + 42); eq(s.total, -1); eq(s.capped, true); eq(s.tier, 'no');
});
test('理发储值卡基准：黄灯 +10，用完 5 年 6 个月再 −5，总分 +5，再想想', () => {
  const s = score(SHAIR, { dims: CFG.shopDims.hair }).score;
  deepEq(s.items.map((it) => it.key), ['yellow', 'longCard']);
  eq(s.total, 5); eq(s.tier, 'think');
  eq(s.roadMinutesTotal, null); eq(s.realCost, null);
});
test('什么都不填：只有钱的那一项', () => {
  const s = score(SGYM).score;
  eq(s.items.length, 1); eq(s.total, 40); eq(s.tier, 'ok');
});
test('通勤分档临界值', () => {
  const cases = [[0, 10], [5, 10], [10, 10], [10.5, 5], [20, 5], [20.01, -5], [40, -5], [40.5, -10], [600, -10], ['15', 5], [' 30 ', -5]];
  for (const [m, p] of cases) {
    const s = score(SGYM, { commuteMin: m }).score;
    const it = s.items.find((x) => x.group === 'road');
    eq(it.points, p, '单程 ' + m + ' 分钟');
  }
  for (const m of ['', null, undefined, '  ']) eq(score(SGYM, { commuteMin: m }).score.items.some((x) => x.group === 'road'), false, '不填不算分');
});
test('通勤输错：报错不出分', () => {
  for (const m of [-1, 601, 'abc', NaN, Infinity, {}]) {
    const x = score(SGYM, { commuteMin: m });
    eq(x.ok, false, String(m)); eq(x.errors[0].field, 'commuteMin');
  }
});
test('额外花费分档（平时 50 元）与真实花费', () => {
  const unit = 3000 / 104;
  const cases = [[0, 0], [8, 0], [10, 0], [10.01, -5], [25, -5], [25.01, -10], [500, -10]];
  for (const [e, p] of cases) {
    const s = score(SGYM, { extraPerVisit: e }).score;
    eq(s.items.find((x) => x.group === 'extra').points, p, '额外 ' + e + ' 元');
    near(s.realCost, unit + e, 1e-12, '真实花费');
    near(s.extraRatio, e / 50, 1e-12);
  }
  near(score(SGYM, { extraPerVisit: 8 }).score.realCost, 36.846, 1e-3, '28.8 + 8 ≈ 36.8');
});
test('额外花费输错：报错', () => {
  for (const e of [-0.01, 'x', 2e6]) eq(score(SGYM, { extraPerVisit: e }).ok, false, String(e));
});
test('一次都不去：真实花费为 null，路上 0 分钟，−40', () => {
  const s = score(Object.assign({}, SGYM, { f: 0 }), { commuteMin: 20, extraPerVisit: 5 }).score;
  eq(s.realCost, null); eq(s.roadMinutesTotal, 0); eq(s.items[0].points, -40); ok(s.total <= -1);
});
test('评价只接受 1 / 0 / −1，0 和不填不出现在明细里', () => {
  eq(score(SGYM, { ratings: { shower: 2 } }).ok, false);
  eq(score(SGYM, { ratings: { shower: '1' } }).ok, false);
  const s = score(SGYM, { ratings: { shower: 0, sell: null } }).score;
  eq(s.items.length, 1);
});
test('没有算账结果或维度配置有误：报错，不抛异常', () => {
  eq(C.scoreCard(null, {}).ok, false);
  eq(C.scoreCard({}, {}).ok, false);
  eq(score(SGYM, { dims: [{ key: 'x', name: 'x', points: 0, good: 'a', bad: 'b' }] }).ok, false);
  eq(score(SGYM, { dims: [{ key: 'x', name: 'x', points: -3, good: 'a', bad: 'b' }] }).ok, false);
});
test('分数档临界值', () => {
  // 直接用 dims 拼出指定总分：钱 +40（绿灯），再用一个自定义维度调到目标分
  for (const [target, tier] of [[60, 'great'], [59, 'ok'], [30, 'ok'], [29, 'think'], [0, 'think'], [-1, 'no'], [100, 'great']]) {
    const delta = target - 40;
    const dims = delta === 0 ? [] : [{ key: 'x', name: 'x', points: Math.abs(delta), good: 'g', bad: 'b' }];
    const s = score(SGYM, { dims, ratings: { x: delta > 0 ? 1 : -1 } }).score;
    eq(s.total, target); eq(s.tier, tier, '总分 ' + target);
  }
});
test('配置：8 个行业各 6 行，键不重复，分值为正整数，文案齐全，满分不超过 100', () => {
  eq(Object.keys(CFG.shopDims).length, 8);
  for (const cat of CFG.categories) {
    const dims = CFG.shopDims[cat.id];
    ok(Array.isArray(dims), cat.id + ' 有维度'); eq(dims.length, 6, cat.id);
    eq(new Set(dims.map((d) => d.key)).size, 6, cat.id + ' 键不重复');
    for (const d of dims) {
      ok(Number.isInteger(d.points) && d.points > 0, cat.id + '.' + d.key + ' 分值');
      ok(d.name && d.good && d.bad && d.good !== d.bad, cat.id + '.' + d.key + ' 文案');
    }
    const max = C.SCORE.money.green + C.SCORE.commute[0].points + dims.reduce((a, d) => a + d.points, 0);
    ok(max <= 100, cat.id + ' 满分 ' + max);
    ok(typeof CFG.extraHints[cat.id] === 'string' && CFG.extraHints[cat.id].length > 0, cat.id + ' 额外花费提示');
  }
  for (const k of ['great', 'ok', 'think', 'no']) ok(CFG.scoreTiers[k] && CFG.scoreTiers[k].name, k);
});
test('随机卡不变量：总分=明细之和（除红灯封顶）、红灯必是负分、分档一致、好评不降分', () => {
  const cats = CFG.categories.map((c) => c.id);
  let checked = 0;
  for (let t = 0; t < 20000; t++) {
    const b = before(randCard()); if (!b.ok) continue;
    const dims = CFG.shopDims[pick(cats)];
    const ratings = {}; dims.forEach((d) => { ratings[d.key] = pick([1, 0, -1, undefined]); });
    const opts = { dims, ratings };
    if (rnd() < 0.7) opts.commuteMin = rnd() < 0.5 ? randInt(0, 90) : round2(rnd() * 600);
    if (rnd() < 0.7) opts.extraPerVisit = round2(rnd() * b.result.input.u * 1.2);
    const x = C.scoreCard(b.result, opts);
    ok(x.ok, '合法输入一定出分');
    const s = x.score;
    allFinite(s);
    ok(Number.isInteger(s.total), '整数');
    eq(s.raw, sumItems(s), 'raw = 明细之和');
    if (b.result.light === 'red') { ok(s.total <= -1, '红灯 ≤ −1'); eq(s.tier, 'no'); eq(s.total, Math.min(s.raw, -1)); }
    else eq(s.total, s.raw);
    const expectTier = s.total >= 60 ? 'great' : s.total >= 30 ? 'ok' : s.total >= 0 ? 'think' : 'no';
    eq(s.tier, expectTier);
    eq(s.items[0].group, 'money');
    // 把一个“差”改成“好”：分数不降
    const badKey = dims.map((d) => d.key).find((k) => ratings[k] === -1);
    if (badKey) {
      const r2 = Object.assign({}, ratings, { [badKey]: 1 });
      const s2 = C.scoreCard(b.result, Object.assign({}, opts, { ratings: r2 })).score;
      ok(s2.total >= s.total, '好评不降分');
      if (b.result.light !== 'red') eq(s2.total - s.total, 2 * dims.find((d) => d.key === badKey).points);
    }
    if (opts.commuteMin !== undefined) eq(s.roadMinutesTotal, b.result.k * 2 * opts.commuteMin);
    checked++;
  }
  ok(checked > 10000, '有效样本足够多');
});

// ───────────────────────── 汇总 ─────────────────────────
console.log('');
for (const g of Object.keys(groupStats)) {
  const s = groupStats[g];
  console.log(`${s.fail ? '✗' : '✓'} ${g}：${s.pass} 通过${s.fail ? `，${s.fail} 失败` : ''}`);
}
console.log('');
if (failures.length) {
  console.log('失败明细：');
  for (const f of failures) console.log('  ✗ ' + f);
  console.log('');
}
console.log(`测试 ${passed + failed} 项：通过 ${passed}，失败 ${failed}；断言 ${assertions} 条；随机种子 ${SEED}`);
process.exit(failed ? 1 : 0);
