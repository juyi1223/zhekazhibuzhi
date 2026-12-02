/*
 * 《这卡办得值不值》计算模型
 *
 * - 纯函数：不碰页面（DOM），不读系统时间，不联网，没有第三方依赖。
 * - 浏览器里用 <script src="js/calc.js"> 加载后得到全局 CardCalc；
 *   Node 里用 require('./js/calc.js')。
 * - 内部时间单位一律是“天”；1 个月 = 30.44 天，1 周 = 7 天，1 年 = 12 个月 = 365.28 天。
 * - 频率 f 的内部单位是“次/天”（每周 2 次 = 2/7）。
 * - 计算全程用原值，只有 fmt.* 显示函数才四舍五入。
 * - 输出里不会出现 NaN / Infinity：没有意义的数一律给 null，并配一个说明用的标记。
 *
 * 公式与口径的白话说明见 docs/模型说明.md。
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.CardCalc = api;
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ───────────────────────── 常量 ─────────────────────────
  var DAYS_PER_WEEK = 7;
  var DAYS_PER_MONTH = 30.44;
  var DAYS_PER_YEAR = 12 * DAYS_PER_MONTH;          // 365.28
  var YELLOW_THRESHOLD_DAYS = 12 * DAYS_PER_MONTH;  // 回本线超过 12 个月 → 黄灯
  var TWO_MONTHS_DAYS = 2 * DAYS_PER_MONTH;         // “只坚持前两个月”
  var MIN_DAYS_FOR_FREQ = 14;                       // 实际频率至少要 2 周数据

  // 输入上限：超过视为输错（也保证所有中间结果是有限数）
  var LIMITS = {
    money: 1e8,        // 实付、赠送：1 亿元
    price: 1e6,        // 单次价、单次扣款：100 万元
    count: 1e5,        // 次数：10 万次
    days: 100 * 366,   // 有效期：100 年
    perDay: 5          // 频率：每天 5 次
  };

  var TYPES = ['stored', 'count', 'period'];

  // 频率预设（文字标签在 js/config.js 里）
  var FREQ_PRESETS = {
    w3: 3 / DAYS_PER_WEEK,
    w2: 2 / DAYS_PER_WEEK,
    w1: 1 / DAYS_PER_WEEK,
    biweekly: 1 / (2 * DAYS_PER_WEEK),
    monthly: 1 / DAYS_PER_MONTH,
    bimonthly: 1 / (2 * DAYS_PER_MONTH)
  };

  function perWeek(n) { return n / DAYS_PER_WEEK; }
  function perMonth(n) { return n / DAYS_PER_MONTH; }
  function months(n) { return n * DAYS_PER_MONTH; }
  function years(n) { return n * DAYS_PER_YEAR; }

  // ───────────────────────── 取整工具 ─────────────────────────
  // 浮点误差防护：1.1/0.1 = 11.000000000000002，直接 ceil 会得 12；
  // 1/60.88*60.88 可能是 0.9999999999，直接 floor 会得 0。
  function tol(x) { return 1e-9 * Math.max(1, Math.abs(x)); }
  function floorSafe(x) { return Math.floor(x + tol(x)); }
  function ceilSafe(x) { var r = Math.ceil(x - tol(x)); return r === 0 ? 0 : r; }   // 避免返回 -0
  function clamp(x, lo, hi) { return Math.min(hi, Math.max(lo, x)); }
  // 消掉 1e-12 级别的浮点尾巴，避免出现 -0.0000000001 元
  function cleanZero(x) { return Math.abs(x) < 1e-7 ? 0 : x; }

  // ───────────────────────── 输入读取与校验 ─────────────────────────
  function isBlank(raw) {
    return raw === undefined || raw === null || (typeof raw === 'string' && raw.trim() === '');
  }

  /**
   * 读一个数字字段。
   * opts: { label, required, def, positive, nonNegative, integer, max, maxText }
   * 出错时把 {field, message} 推入 errors，返回 undefined。
   */
  function readNumber(src, field, opts, errors) {
    var raw = src ? src[field] : undefined;
    var label = opts.label;
    if (isBlank(raw)) {
      if (opts.required) { errors.push({ field: field, message: label + '没填' }); return undefined; }
      return opts.def;
    }
    var v;
    if (typeof raw === 'number') v = raw;
    else if (typeof raw === 'string') v = Number(raw.trim());
    else { errors.push({ field: field, message: label + '必须是数字' }); return undefined; }
    if (!isFinite(v)) { errors.push({ field: field, message: label + '必须是数字' }); return undefined; }
    if (opts.integer && Math.floor(v) !== v) {
      errors.push({ field: field, message: label + '必须是整数' }); return undefined;
    }
    if (opts.positive && !(v > 0)) {
      errors.push({ field: field, message: label + (v < 0 ? '不能是负数' : '必须大于 0') }); return undefined;
    }
    if (opts.nonNegative && v < 0) {
      errors.push({ field: field, message: label + '不能是负数' }); return undefined;
    }
    if (opts.max !== undefined && v > opts.max) {
      errors.push({ field: field, message: label + '太大了，' + (opts.maxText || ('上限是 ' + opts.max)) }); return undefined;
    }
    return v;
  }

  /**
   * 校验并规范化一张卡的输入。
   * 输入字段：
   *   type        'stored' 储值卡 | 'count' 次卡/课包 | 'period' 期限卡
   *   P           实付本金（元，>0）
   *   u           平时单次价（元，>0）：同一家店、同一项目、不办卡时会付的价
   *   f           频率（次/天，≥0）
   *   G           储值卡赠送金额（元，≥0，默认 0）
   *   d           储值卡会员折扣（0<d≤1，默认 1 = 不打折；8 折填 0.8）
   *   paidCount   次卡付费次数（正整数）
   *   giftCount   次卡同项目赠送次数（非负整数，默认 0；不同项目的赠品不要填进来）
   *   validityDays 有效期（天，>0）。储值卡/次卡可留空 = 没有有效期；期限卡必填
   * 返回 { ok, errors, warnings, card }
   */
  function normalizeCard(input) {
    var errors = [];
    var warnings = [];
    if (!input || typeof input !== 'object') {
      return { ok: false, errors: [{ field: 'type', message: '没有卡的信息' }], warnings: warnings, card: null };
    }
    var type = input.type;
    if (TYPES.indexOf(type) < 0) {
      errors.push({ field: 'type', message: '卡型只能是储值卡、次卡/课包或期限卡' });
    }
    var P = readNumber(input, 'P', { label: '实付金额', required: true, positive: true, max: LIMITS.money, maxText: '上限 1 亿元' }, errors);
    var u = readNumber(input, 'u', { label: '平时单次价', required: true, positive: true, max: LIMITS.price, maxText: '上限 100 万元' }, errors);
    var f = readNumber(input, 'f', { label: '频率', required: true, nonNegative: true, max: LIMITS.perDay, maxText: '上限每天 5 次' }, errors);
    var validity = readNumber(input, 'validityDays', {
      label: '有效期', required: type === 'period', def: null, positive: true, max: LIMITS.days, maxText: '上限 100 年'
    }, errors);
    // 有效期填 0：positive 已报错，这里把文案说得更明白
    if (!isBlank(input.validityDays) && Number(input.validityDays) === 0) {
      var last = errors[errors.length - 1];
      if (last && last.field === 'validityDays') {
        last.message = type === 'period' ? '期限必须大于 0' : '有效期必须大于 0；没有有效期请留空';
      }
    }

    var card = { type: type, P: P, u: u, f: f, validityDays: validity === undefined ? null : validity };

    if (type === 'stored') {
      card.G = readNumber(input, 'G', { label: '赠送金额', def: 0, nonNegative: true, max: LIMITS.money, maxText: '上限 1 亿元' }, errors);
      card.d = readNumber(input, 'd', { label: '会员折扣', def: 1, positive: true }, errors);
      if (card.d !== undefined && card.d > 1) {
        errors.push({ field: 'd', message: '会员折扣要在 0 到 1 之间（8 折填 0.8；不打折留空或填 1）' });
        card.d = undefined;
      }
      if (P !== undefined && u !== undefined && card.d !== undefined && card.G !== undefined) {
        if (u * card.d > P + card.G) {
          warnings.push({ code: 'storedTooSmall', message: '卡里的钱连一次都不够扣' });
        }
        if (card.G === 0 && card.d === 1) {
          warnings.push({ code: 'storedNoBenefit', message: '这张卡既不送钱也不打折：最好的情况也只是和按次付持平' });
        }
      }
    } else if (type === 'count') {
      card.paidCount = readNumber(input, 'paidCount', { label: '付费次数', required: true, positive: true, integer: true, max: LIMITS.count, maxText: '上限 10 万次' }, errors);
      card.giftCount = readNumber(input, 'giftCount', { label: '赠送次数', def: 0, nonNegative: true, integer: true, max: LIMITS.count, maxText: '上限 10 万次' }, errors);
      if (P !== undefined && u !== undefined && card.paidCount !== undefined && card.giftCount !== undefined) {
        var perSession = P / (card.paidCount + card.giftCount);
        if (perSession > u) {
          warnings.push({ code: 'countPricierThanSingle', message: '就算全部用完，卡上每次也要 ' + fmt.money(perSession) + ' 元，比平时单次价还贵' });
        }
      }
    } else if (type === 'period') {
      // 期限卡不限次数，没有其它字段
    }

    if (f === 0) {
      warnings.push({ code: 'zeroFrequency', message: '频率是 0：一次都不去，任何卡都回不了本' });
    }

    var ok = errors.length === 0;
    return { ok: ok, errors: errors, warnings: warnings, card: ok ? card : null };
  }

  // ───────────────────────── 办卡前 ─────────────────────────
  /**
   * 办卡前算账。返回 { ok, errors, warnings, result }。
   * result 里所有“没有意义”的量为 null（例如一次都用不上时的单次成本）。
   */
  function analyzeBefore(input) {
    var norm = normalizeCard(input);
    if (!norm.ok) return { ok: false, errors: norm.errors, warnings: norm.warnings, result: null };
    var c = norm.card;
    var P = c.P, u = c.u, f = c.f, type = c.type;
    var hasExpiry = c.validityDays !== null;
    var W = hasExpiry ? c.validityDays : Infinity;   // 内部可以是 Infinity，输出时转 null

    // 1. 数量上限 N
    var N, Nraw = null, charge = null, leftover = null;
    if (type === 'stored') {
      charge = u * c.d;                              // 每次从卡里扣的钱
      Nraw = (P + c.G) / charge;                     // 不取整的次数
      N = floorSafe(Nraw);                           // 次数向下取整
      leftover = cleanZero((P + c.G) - N * charge);  // 最后剩下、不够扣一次的钱
    } else if (type === 'count') {
      N = c.paidCount + c.giftCount;
    } else {
      N = Infinity;                                  // 期限卡不限次
    }

    // 2. 时间上限内能去几次：f × W 向下取整
    var capByTime;
    if (f === 0) capByTime = 0;
    else if (!hasExpiry) capByTime = Infinity;
    else capByTime = floorSafe(f * W);

    // 3. 有效期内可用次数 k
    var k = Math.min(N, capByTime);                  // 期限卡必有有效期，所以 k 一定有限
    var limitedBy;                                   // 'count' 次数先用完 / 'time' 先到期 / 'never' 根本不去
    if (f === 0) limitedBy = 'never';
    else if (N <= capByTime) limitedBy = 'count';
    else limitedBy = 'time';

    var wasted = isFinite(N) ? N - k : null;         // 白白作废的次数

    // 4. 真实单次成本
    var unitCost = k > 0 ? P / k : null;
    var effectiveDiscount = unitCost !== null ? unitCost / u : null;   // 相当于平时价的几折

    // 5. 回本
    var paybackCount = ceilSafe(P / u);              // 去满几次才回本
    var paybackDays = f > 0 ? paybackCount / f : null;
    var canPayBack = f > 0 && paybackCount <= k;
    var diffFull = cleanZero(u * k - P);              // 正 = 比按次付省，负 = 多花

    // 6. 卡什么时候结束（用完或到期，哪个先到）
    var endDays, endReason;
    if (type === 'period') {
      endDays = W; endReason = 'expired';
    } else {
      var useUpDays = f > 0 ? N / f : Infinity;
      if (isFinite(useUpDays) && useUpDays <= W + tol(W)) { endDays = Math.min(useUpDays, W); endReason = 'usedUp'; }
      else if (hasExpiry) { endDays = W; endReason = 'expired'; }
      else { endDays = null; endReason = 'never'; }   // 不去、又没有有效期：永远用不完
    }
    var lastVisitDays = k > 0 ? k / f : null;        // 第 k 次大约在第几天

    // 7. 只坚持前两个月
    var cap2 = f > 0 ? floorSafe(f * TWO_MONTHS_DAYS) : 0;
    var k2 = Math.min(k, cap2);
    var unitCost2 = k2 > 0 ? P / k2 : null;
    var diff2 = cleanZero(u * k2 - P);

    // 8. 储值卡：赠送什么时候真正到手、有效期结束时卡里还剩多少
    var stored = null;
    if (type === 'stored') {
      var balanceAtEnd = cleanZero((P + c.G) - k * charge);
      var giftUsable = clamp(cleanZero(k * charge - P), 0, c.G);   // 按“先扣本金、后扣赠送”
      stored = {
        charge: charge,
        Nraw: Nraw,
        leftover: leftover,                          // 用满 N 次后剩下、不够扣一次的钱
        leftoverAsVisits: leftover / charge,         // 相当于几分之几次
        balanceAtEnd: balanceAtEnd,                  // 卡结束时卡里还剩的钱（尾差或到期作废）
        expiredBalance: limitedBy === 'time' ? balanceAtEnd : 0,
        giftStartVisit: c.G > 0 ? floorSafe(P / charge) + 1 : null,   // 从第几次起开始用到赠送的钱
        giftFullVisits: c.G > 0 ? N : null,          // 去满几次赠送才全部到手
        giftFullDays: c.G > 0 && f > 0 ? N / f : null,
        giftFullWithinValidity: c.G > 0 ? (f > 0 && N <= capByTime) : null,
        giftUsable: giftUsable                       // 按你的频率，赠送能用到的部分
      };
    }

    // 9. 次卡：卡面单价
    var countInfo = null;
    if (type === 'count') {
      countInfo = {
        pricePerPaid: P / c.paidCount,               // 只按付费次数摊
        pricePerAll: P / N                           // 连赠送一起摊（全部用完时）
      };
    }

    // 10. 结论灯
    var light, lightReason;
    if (f === 0) { light = 'red'; lightReason = 'zeroFrequency'; }
    else if (paybackCount > k) { light = 'red'; lightReason = 'cannotPayBack'; }
    // 恰好 12 个月算绿灯；加容差，免得 12 ÷ (1/30.44) 和 12 × 30.44 的浮点尾数不同而误判
    else if (paybackDays > YELLOW_THRESHOLD_DAYS + tol(YELLOW_THRESHOLD_DAYS)) { light = 'yellow'; lightReason = 'slowPayBack'; }
    else { light = 'green'; lightReason = 'ok'; }

    // 储值卡特例：红灯只因为“最后剩的零钱不够扣一次”。
    // 如果把这笔尾差按平时价算作可用价值（leftover ÷ d），就不亏了。
    var leftoverCausesRed = false;
    if (type === 'stored' && light === 'red' && f > 0 && limitedBy === 'count') {
      leftoverCausesRed = u * k + leftover / c.d >= P - tol(P);
    }

    // 11. 反推法：要回本，至少多久去一次（不依赖用户估计的 f）
    //   回本期限 H：有有效期 = W；没有有效期 = 12 个月（和黄灯门槛一致，“想在一年内回本”）
    //   最低回本频率 f_min = 回本次数 ÷ H（次/天）
    //   能做到 = 和 k 用同一套取整：⌊f × H⌋ ≥ 回本次数，且卡上额度够回本
    var H = hasExpiry ? W : YELLOW_THRESHOLD_DAYS;
    var minPerDay = paybackCount / H;
    var feasible = paybackCount <= N;                // 次卡/储值卡：全部用完够不够回本；期限卡总是够
    var meetsMin = feasible && f > 0 && floorSafe(f * H) >= paybackCount;
    var minFreq = {
      horizonDays: H,
      horizonSource: hasExpiry ? 'expiry' : 'oneYear',
      perDay: minPerDay,                             // 不管额度够不够都给出原始要求，便于比较
      perWeek: minPerDay * DAYS_PER_WEEK,
      perMonth: minPerDay * DAYS_PER_MONTH,
      feasible: feasible,
      meets: meetsMin,
      gapPerDay: f - minPerDay,                      // 正 = 你填的频率比要求高
      tooHigh: minPerDay > 1,                        // 每天要去不止 1 次：现实中基本做不到
      fullUseValue: isFinite(N) ? u * N : null       // 全部用完按平时价值多少钱（不够 P 就回不了本）
    };

    return {
      ok: true,
      errors: [],
      warnings: norm.warnings,
      result: {
        type: type,
        input: c,
        N: isFinite(N) ? N : null,
        unlimited: !isFinite(N),
        W: hasExpiry ? W : null,
        capByTime: isFinite(capByTime) ? capByTime : null,
        k: k,
        limitedBy: limitedBy,
        wasted: wasted,
        unitCost: unitCost,
        effectiveDiscount: effectiveDiscount,
        priceMultiple: P / u,                        // 实付是单次价的几倍
        trialCost3: 3 * u,                           // 先按次来 3 次的钱
        paybackCount: paybackCount,
        paybackDays: paybackDays,
        canPayBack: canPayBack,
        diffFull: diffFull,
        lossFull: diffFull < 0 ? -diffFull : 0,
        endDays: endDays,
        endReason: endReason,
        lastVisitDays: lastVisitDays,
        k2: k2,
        unitCost2: unitCost2,
        diff2: diff2,
        stored: stored,
        countInfo: countInfo,
        light: light,
        lightReason: lightReason,
        leftoverCausesRed: leftoverCausesRed,
        minFreq: minFreq
      }
    };
  }

  // ───────────────────────── 评分（加分制） ─────────────────────────
  // 规则白话版见 docs/评分表.md。从 0 分起算，好的加分、差的扣分，可以是负分。
  // 分值是产品取舍，不是调查测出来的；所以每一条加减都放进 items，页面逐条列出。
  var SCORE = {
    money: { green: 40, yellow: 10, red: -40 },
    longCardDays: 5 * DAYS_PER_YEAR,   // 卡要 5 年以上才用完
    longCardPoints: -5,
    redCap: -1,                        // 回不了本：总分最高 -1（档位一定是 blood 血亏卡）
    commute: [                         // 单程分钟：≤ max 取对应分值
      { max: 10, points: 10 },
      { max: 20, points: 5 },
      { max: 40, points: -5 },
      { max: Infinity, points: -10 }
    ],
    commuteMax: 600,                   // 单程上限 10 小时，超过视为输错
    extra: [                           // 额外花费占平时单次价的比例：> min 取对应分值（从大到小判断）
      { min: 0.5, points: -10 },
      { min: 0.2, points: -5 }
    ],
    // 7 档（v3）。回不了本（红灯）一律是 redTier，不看分数；其余按总分 ≥ min 落档（从高到低判断）。
    // 中文档名、梗文案在 js/config.js 的 scoreTiers 里，这里只给 key。
    redTier: 'blood',                  // 血亏卡：回不了本
    tiers: [
      { key: 'master', min: 70 },      // 这卡办得明白：≥ 70
      { key: 'rich', min: 55 },        // 赚麻了卡：55–69
      { key: 'tasty', min: 40 },       // 真香卡：40–54
      { key: 'small', min: 20 },       // 小赚卡：20–39
      { key: 'meh', min: 0 },          // 白忙卡：0–19
      { key: 'lose', min: -Infinity }  // 亏一点卡：能回本但总分 < 0
    ],
    tierOrder: ['master', 'rich', 'tasty', 'small', 'meh', 'lose', 'blood']   // 从好到差
  };

  /** 总分 + 结论灯 → 档位 key。红灯（回不了本）一律 'blood'，不看分数。 */
  function tierOf(total, light) {
    if (light === 'red') return SCORE.redTier;
    for (var i = 0; i < SCORE.tiers.length; i++) if (total >= SCORE.tiers[i].min) return SCORE.tiers[i].key;
    return 'lose';
  }

  function isNonEmptyString(s) { return typeof s === 'string' && s.trim() !== ''; }

  /**
   * 校验选择题配置和答案。合法时返回 [{ q, opt }]（只含答了的题，按题目顺序）；有错时推入 errors。
   * questions: [{ key, title, options: [{ key, label, points }] }]
   * answers:   { 题key: 选项key }；不填（undefined / null / 空字符串）= 跳过；不认识的题 key 忽略
   */
  function readAnswers(questions, answers, errors) {
    var picked = [];
    if (questions === undefined || questions === null) questions = [];
    if (!Array.isArray(questions)) { errors.push({ field: 'questions', message: '评价题的配置有误' }); return picked; }
    if (answers === undefined || answers === null) answers = {};
    if (typeof answers !== 'object' || Array.isArray(answers)) { errors.push({ field: 'answers', message: '评价题的答案格式不对' }); return picked; }
    var seenQ = {};
    questions.forEach(function (q, qi) {
      var qKey = q && isNonEmptyString(q.key) ? q.key : String(qi);
      var field = 'questions.' + qKey;
      var title = q && isNonEmptyString(q.title) ? q.title : '第 ' + (qi + 1) + ' 道评价题';
      if (!q || typeof q !== 'object' || !isNonEmptyString(q.key) || !isNonEmptyString(q.title)) {
        errors.push({ field: field, message: title + '的配置有误（缺题目名或编号）' }); return;
      }
      if (Object.prototype.hasOwnProperty.call(seenQ, q.key)) { errors.push({ field: field, message: '「' + title + '」的编号重复了' }); return; }
      seenQ[q.key] = true;
      if (!Array.isArray(q.options) || q.options.length === 0) { errors.push({ field: field, message: '「' + title + '」没有选项' }); return; }
      var seenO = {}, bad = false;
      q.options.forEach(function (o) {
        if (!o || typeof o !== 'object' || !isNonEmptyString(o.key) || !isNonEmptyString(o.label) ||
            typeof o.points !== 'number' || !isFinite(o.points) || Object.prototype.hasOwnProperty.call(seenO, o.key)) { bad = true; return; }
        seenO[o.key] = true;
      });
      if (bad) { errors.push({ field: field, message: '「' + title + '」的选项配置有误（选项缺文字、分值不是数字或编号重复）' }); return; }
      var a = Object.prototype.hasOwnProperty.call(answers, q.key) ? answers[q.key] : undefined;
      if (isBlank(a)) return;                                    // 没答 = 跳过，不加不减
      if (typeof a !== 'string') { errors.push({ field: 'answers.' + q.key, message: '「' + title + '」的答案不在选项里' }); return; }
      var opt = null;
      for (var i = 0; i < q.options.length; i++) if (q.options[i].key === a) { opt = q.options[i]; break; }
      if (!opt) { errors.push({ field: 'answers.' + q.key, message: '「' + title + '」的答案不在选项里' }); return; }
      picked.push({ q: q, opt: opt });
    });
    return picked;
  }

  /**
   * 给“这张卡对你值不值”打分。
   * before: analyzeBefore(...).result
   * opts: {
   *   commuteMin    单程几分钟（选填，≥0）。页面的 4 个按钮传代表分钟 5 / 15 / 30 / 60，也可以自己填
   *   commuteLabel  通勤按钮的文字（选填，如“🚶 下楼就到”）。有它时明细写“🚶 下楼就到（约 5 分钟）”，
   *                 没有时写“单程 5 分钟”；只有它、没有分钟数时不出这一条
   *   extraPerVisit 每去一次卡钱以外多花多少元（选填，≥0）
   *   questions     v3 选择题 [{ key, title, options: [{ key, label, points }] }]，points 可正可负可 0
   *   answers       { 题key: 选项key }；不填 = 跳过（不加不减，也不出明细）
   *   dims          旧版 6 行好/差（其他行业还在用）[{ key, name, points, good, bad }]，points 为正数
   *   ratings       { 维度key: 1 好 | -1 差 | 0 或不填 = 不清楚 }
   *   （questions 和 dims 可以同时传，都计入）
   * }
   * 返回 { ok, errors, score }。score.items 是逐条加减明细：{ group, key, label, points }；
   * 选择题的明细另带 question（题目）和 option（选项 key），0 分的选项也出明细。
   * score.tier 见 SCORE.tiers / SCORE.redTier。
   */
  function scoreCard(before, opts) {
    opts = opts || {};
    var errors = [];
    if (!before || typeof before !== 'object' || typeof before.k !== 'number') {
      return { ok: false, errors: [{ field: 'before', message: '还没有算账结果' }], score: null };
    }
    var commute = readNumber(opts, 'commuteMin', { label: '单程时间', def: null, nonNegative: true, max: SCORE.commuteMax, maxText: '上限 600 分钟' }, errors);
    var extra = readNumber(opts, 'extraPerVisit', { label: '额外花费', def: null, nonNegative: true, max: LIMITS.price, maxText: '上限 100 万元' }, errors);
    var dims = Array.isArray(opts.dims) ? opts.dims : [];
    var ratings = opts.ratings || {};
    dims.forEach(function (d) {
      var r = ratings[d.key];
      if (r !== undefined && r !== null && r !== 0 && r !== 1 && r !== -1) {
        errors.push({ field: 'ratings.' + d.key, message: d.name + '只能选好、不清楚或差' });
      }
      if (!(typeof d.points === 'number' && d.points > 0 && isFinite(d.points))) {
        errors.push({ field: 'dims.' + d.key, message: d.name + '的分值配置有误' });
      }
    });
    var picked = readAnswers(opts.questions, opts.answers, errors);
    var commuteLabel = null;
    if (!isBlank(opts.commuteLabel)) {
      if (typeof opts.commuteLabel !== 'string') errors.push({ field: 'commuteLabel', message: '通勤按钮的文字格式不对' });
      else commuteLabel = opts.commuteLabel.trim();
    }
    if (errors.length) return { ok: false, errors: errors, score: null };

    var items = [];
    var u = before.input.u;

    // 1. 钱：能不能回本（和结论灯同一口径）
    var light = before.light;
    items.push({ group: 'money', key: light, label: light === 'green' ? '一年内能回本' : light === 'yellow' ? '能回本，但要超过一年' : '按你填的次数回不了本', points: SCORE.money[light] });
    if (before.endDays !== null && before.endDays > SCORE.longCardDays + tol(SCORE.longCardDays)) {
      items.push({ group: 'money', key: 'longCard', label: '卡要 5 年以上才用完', points: SCORE.longCardPoints });
    }

    // 2. 路上多久
    var roadMinutesTotal = null;
    if (commute !== null && commute !== undefined) {
      var cp = 0;
      for (var i = 0; i < SCORE.commute.length; i++) {
        if (commute <= SCORE.commute[i].max + tol(SCORE.commute[i].max)) { cp = SCORE.commute[i].points; break; }
      }
      var minText = fmt.num(commute, 0);
      items.push({ group: 'road', key: 'commute', label: commuteLabel ? commuteLabel + '（约 ' + minText + ' 分钟）' : '单程 ' + minText + ' 分钟', points: cp });
      roadMinutesTotal = before.k * 2 * commute;
    }

    // 3. 每次额外花费
    var extraRatio = null, realCost = null;
    if (extra !== null && extra !== undefined) {
      extraRatio = extra / u;
      var ep = 0;
      for (var j = 0; j < SCORE.extra.length; j++) {
        if (extraRatio > SCORE.extra[j].min + tol(SCORE.extra[j].min)) { ep = SCORE.extra[j].points; break; }
      }
      items.push({ group: 'extra', key: 'extra', label: '每次额外花 ' + fmt.money(extra) + ' 元（平时单价的 ' + fmt.percent(extraRatio) + '）', points: ep });
      realCost = before.unitCost !== null ? before.unitCost + extra : null;
    }

    // 4. 这家店怎么样
    dims.forEach(function (d) {
      var r = ratings[d.key];
      if (r === 1) items.push({ group: 'shop', key: d.key, label: d.good, points: d.points });
      else if (r === -1) items.push({ group: 'shop', key: d.key, label: d.bad, points: -d.points });
    });
    // 选择题：答了就出一条明细（0 分也出，方便页面列出用户选了什么）
    picked.forEach(function (p) {
      items.push({ group: 'shop', key: p.q.key, label: p.opt.label, points: p.opt.points + 0, question: p.q.title, option: p.opt.key });   // + 0 把 -0 变成 0
    });

    var raw = cleanZero(items.reduce(function (s, it) { return s + it.points; }, 0));
    var capped = light === 'red' && raw > SCORE.redCap;
    var total = capped ? SCORE.redCap : raw;

    return {
      ok: true,
      errors: [],
      score: {
        total: total,
        raw: raw,
        capped: capped,
        tier: tierOf(total, light),
        items: items,
        commuteMin: commute === undefined ? null : commute,
        roadMinutesTotal: roadMinutesTotal,
        extraPerVisit: extra === undefined ? null : extra,
        extraRatio: extraRatio,
        realCost: realCost
      }
    };
  }

  // ───────────────────────── 横向比较：和同类真实卡比价格 ─────────────────────────
  // 不说“市场均价”，也不出平均数：只看“同组样本里有多少张比你贵”。和评分 v3 无关，单独显示。
  // 样本数据在 js/samples.js（APP_SAMPLES.samples），口径见 docs/模型说明.md 第 13 节。
  var COMPARE = {
    verdicts: [                        // share = 比你贵的占比（相等算半张）；≥ min 落在该结论（从高到低判断）
      { key: 'bigWin', min: 0.8 },     // 大赚
      { key: 'win', min: 0.6 },        // 赚了
      { key: 'even', min: 0.4 },       // 差不多
      { key: 'smallLoss', min: 0.2 },  // 小亏
      { key: 'loss', min: -Infinity }  // 亏了
    ],
    verdictOrder: ['bigWin', 'win', 'even', 'smallLoss', 'loss'],   // 从好到差
    fewBelow: 5,                       // 比较样本 < 5 张：标“样本少，仅供参考”
    storeMin: 4,                       // 健身按店型过滤后至少要剩 4 张，否则用全组
    stores: ['budget', 'commercial'],
    hairWindow: { lo: 0.5, hi: 2 },    // 理发储值卡：只和充值金额在你 0.5～2 倍（含边界）的比
    hairMinN: 5,                       // 窗口内不足 5 张时，改取充值金额最接近的 5 张
    ptMinPerVisit: 100,                // 健身次卡每次 ≥ 100 元当私教课包
    monthTolerance: 0.1,               // 期限卡月数和 1/3/6/12/24 相差不超过 10% 才归组
    periodGroups: [
      { key: 'gymMonth', months: 1 },
      { key: 'gymQuarter', months: 3 },
      { key: 'gymHalf', months: 6 },
      { key: 'gymYear', months: 12 },
      { key: 'gymTwoYear', months: 24 }
    ],
    nearestCount: 3
  };

  function verdictOf(share) {
    for (var i = 0; i < COMPARE.verdicts.length; i++) {
      if (share >= COMPARE.verdicts[i].min - 1e-12) return COMPARE.verdicts[i].key;
    }
    return 'loss';
  }
  function sameNum(a, b) { return Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b)); }
  /** id 自然排序：H4 在 H30 前（字母部分按字典序，数字部分按大小） */
  function idCompare(a, b) {
    var ra = /^(\D*)(\d*)(.*)$/.exec(String(a)), rb = /^(\D*)(\d*)(.*)$/.exec(String(b));
    if (ra[1] !== rb[1]) return ra[1] < rb[1] ? -1 : 1;
    var na = ra[2] === '' ? -1 : Number(ra[2]), nb = rb[2] === '' ? -1 : Number(rb[2]);
    if (na !== nb) return na - nb;
    return ra[3] < rb[3] ? -1 : ra[3] > rb[3] ? 1 : 0;
  }
  function posNum(x) { return typeof x === 'number' && isFinite(x) && x > 0; }
  function sampleMetric(s, kind) {
    if (!s || typeof s !== 'object' || !posNum(s.P)) return null;
    var v = null;
    if (kind === 'discount') {
      var G = s.G === undefined || s.G === null ? 0 : s.G, d = s.d === undefined || s.d === null ? 1 : s.d;
      if (typeof G === 'number' && isFinite(G) && G >= 0 && posNum(d) && d <= 1) v = s.P / (s.P + G) * d;
    } else if (kind === 'perVisit') {
      if (posNum(s.count)) v = s.P / s.count;
    } else if (kind === 'perMonth') {
      if (posNum(s.months)) v = s.P / s.months;
    } else {
      v = s.P;
    }
    return v !== null && isFinite(v) ? v : null;
  }

  /**
   * 横向比较。
   * before:  analyzeBefore(...).result
   * samples: APP_SAMPLES.samples
   * opts:    { categoryId: 'hair' | 'gym', store: 'budget' | 'commercial' | null（只对健身有用） }
   * 返回 { ok, errors, available, reason, group, metricKind, mine, n, cheaperCount, pricierCount, equalCount,
   *        share, verdict, few, filteredByStore, storeFallback, items, nearest, min, max, windowFallback, pWindow }
   * 指标越小越便宜；cheaperCount = 指标严格比你高（比你贵）的样本数。
   */
  function compareCard(before, samples, opts) {
    opts = opts || {};
    var errors = [];
    if (!before || typeof before !== 'object' || !before.input || typeof before.input !== 'object' || TYPES.indexOf(before.type) < 0) {
      errors.push({ field: 'before', message: '还没有算账结果' });
    }
    var cat = opts.categoryId;
    if (cat !== 'hair' && cat !== 'gym') errors.push({ field: 'categoryId', message: '横向比较只支持理发和健身' });
    if (!Array.isArray(samples)) errors.push({ field: 'samples', message: '没有样本数据' });
    var store = isBlank(opts.store) ? null : opts.store;
    if (cat === 'gym' && store !== null && COMPARE.stores.indexOf(store) < 0) {
      errors.push({ field: 'store', message: '店的类型只能是平价·社区健身房或商业健身房' });
    }
    if (errors.length) return { ok: false, errors: errors, available: false };
    if (cat === 'hair') store = null;                // 理发不分店型

    var c = before.input, type = before.type;
    function unavailable(reason, group) {
      return { ok: true, errors: [], available: false, reason: reason, group: group || null };
    }

    // 1. 选组、算你的指标
    var group = null, kind = null, mine = null, pool = null, windowFallback = false, pWindow = null;
    if (cat === 'hair' && type === 'stored') {
      group = 'hairStored'; kind = 'discount';
      mine = c.P / (c.P + (c.G || 0)) * (c.d === undefined || c.d === null ? 1 : c.d);
    } else if (cat === 'hair' && type === 'count') {
      group = 'hairCount'; kind = 'perVisit';
      mine = c.P / (c.paidCount + (c.giftCount || 0));
    } else if (cat === 'gym' && type === 'period') {
      var m = c.validityDays / DAYS_PER_MONTH;
      for (var gi = 0; gi < COMPARE.periodGroups.length; gi++) {
        var pg = COMPARE.periodGroups[gi];
        if (Math.abs(m - pg.months) <= COMPARE.monthTolerance * pg.months + 1e-9) { group = pg.key; break; }
      }
      if (group) { kind = 'total'; mine = c.P; }
      else {
        group = 'gymPerMonth'; kind = 'perMonth'; mine = c.P / m;
        var periodKeys = COMPARE.periodGroups.map(function (g) { return g.key; });
        pool = samples.filter(function (s) { return s && periodKeys.indexOf(s.group) >= 0; });
      }
    } else if (cat === 'gym' && type === 'count') {
      var pv = c.P / (c.paidCount + (c.giftCount || 0));
      if (pv < COMPARE.ptMinPerVisit) return unavailable('普通次卡样本不够');
      group = 'gymPT'; kind = 'perVisit'; mine = pv;
    } else {
      var typeName = { stored: '储值卡', count: '次卡', period: '期限卡' }[type];
      return unavailable((cat === 'hair' ? '理发' : '健身') + typeName + '还没有同类样本');
    }
    if (!pool) pool = samples.filter(function (s) { return s && s.group === group; });

    // 2. 算样本指标，去掉数据不全的
    pool = pool.map(function (s) { return { s: s, v: sampleMetric(s, kind) }; }).filter(function (x) { return x.v !== null; });

    // 3. 健身：按店型过滤（够 4 张才用）
    var filteredByStore = false, storeFallback = false;
    if (cat === 'gym' && store !== null) {
      var same = pool.filter(function (x) { return x.s.store === store; });
      if (same.length >= COMPARE.storeMin) { pool = same; filteredByStore = true; }
      else storeFallback = true;
    }

    // 4. 理发储值卡：只和充值金额相近的比
    if (group === 'hairStored') {
      var lo = c.P * COMPARE.hairWindow.lo, hi = c.P * COMPARE.hairWindow.hi;
      pWindow = { lo: lo, hi: hi };
      var inWin = pool.filter(function (x) { return x.s.P >= lo - tol(lo) && x.s.P <= hi + tol(hi); });
      if (inWin.length >= COMPARE.hairMinN) pool = inWin;
      else {
        windowFallback = true;
        pool = pool.slice().sort(function (a, b) {
          var da = Math.abs(Math.log(c.P / a.s.P)), db = Math.abs(Math.log(c.P / b.s.P));
          return Math.abs(da - db) > 1e-12 ? da - db : idCompare(a.s.id, b.s.id);
        }).slice(0, COMPARE.hairMinN);
      }
    }

    var n = pool.length;
    if (n === 0) return unavailable((cat === 'hair' ? '理发' : '健身') + '这种卡还没有同类样本', group);

    // 5. 数一数
    var higher = 0, lower = 0, equal = 0;
    pool.forEach(function (x) {
      if (sameNum(x.v, mine)) equal++;
      else if (x.v > mine) higher++;
      else lower++;
    });
    var share = (higher + 0.5 * equal) / n;
    var items = pool.slice().sort(function (a, b) { return sameNum(a.v, b.v) ? idCompare(a.s.id, b.s.id) : a.v - b.v; })
      .map(function (x) { var it = { id: x.s.id, metric: x.v }; for (var k in x.s) if (Object.prototype.hasOwnProperty.call(x.s, k) && k !== 'id') it[k] = x.s[k]; return it; });
    var nearest = items.slice().sort(function (a, b) {
      var da = Math.abs(a.metric - mine), db = Math.abs(b.metric - mine);
      return Math.abs(da - db) > 1e-9 * Math.max(1, Math.abs(mine)) ? da - db : idCompare(a.id, b.id);
    }).slice(0, COMPARE.nearestCount);

    return {
      ok: true,
      errors: [],
      available: true,
      group: group,
      metricKind: kind,
      mine: mine,
      n: n,
      cheaperCount: higher,                          // 比你贵的（指标严格比你高）
      pricierCount: lower,                           // 比你便宜的（指标严格比你低）
      equalCount: equal,
      share: share,
      verdict: verdictOf(share),
      few: n < COMPARE.fewBelow,
      filteredByStore: filteredByStore,
      storeFallback: storeFallback,
      windowFallback: windowFallback,                // 理发储值卡：窗口内不足 5 张，改用充值金额最接近的 5 张
      pWindow: pWindow,                              // 理发储值卡：充值金额窗口 { lo, hi }
      items: items,
      nearest: nearest,
      min: items[0].metric,
      max: items[items.length - 1].metric
    };
  }

  // ───────────────────────── 日期 ─────────────────────────
  var DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
  /** 'YYYY-MM-DD' → 从 1970-01-01 起的天数（整数）；格式或日期不合法返回 null。按 UTC 算，避开时区和夏令时。 */
  function parseDate(s) {
    if (typeof s !== 'string') return null;
    var m = DATE_RE.exec(s.trim());
    if (!m) return null;
    var y = +m[1], mo = +m[2], d = +m[3];
    if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
    var t = Date.UTC(y, mo - 1, d);
    var back = new Date(t);
    if (back.getUTCFullYear() !== y || back.getUTCMonth() !== mo - 1 || back.getUTCDate() !== d) return null; // 2 月 30 日之类
    return Math.round(t / 86400000);
  }
  function formatDate(dayIndex) {
    var dt = new Date(dayIndex * 86400000);
    var mm = dt.getUTCMonth() + 1, dd = dt.getUTCDate();
    return dt.getUTCFullYear() + '-' + (mm < 10 ? '0' : '') + mm + '-' + (dd < 10 ? '0' : '') + dd;
  }
  function addDays(dateStr, n) {
    var d = parseDate(dateStr);
    return d === null ? null : formatDate(d + n);
  }

  // ───────────────────────── 办卡后 ─────────────────────────
  /**
   * 办卡后对账。
   * card：normalizeCard 的输入字段 + startDate（'YYYY-MM-DD'，办卡当天）
   * checkins：[{ date: 'YYYY-MM-DD', charge?: 本次实际扣款（只对储值卡有意义） }]
   * today：'YYYY-MM-DD'，由调用方传入（函数内部不读系统时间）
   * 返回 { ok, errors, warnings, result }
   */
  function analyzeAfter(card, checkins, today) {
    var norm = normalizeCard(card);
    var errors = norm.errors.slice();
    var warnings = norm.warnings.filter(function (w) { return w.code !== 'zeroFrequency'; });
    var startDay = card && typeof card === 'object' ? parseDate(card.startDate) : null;
    if (startDay === null) errors.push({ field: 'startDate', message: '办卡日期没填或格式不对（应为 2026-12-01 这样）' });
    var todayDay = parseDate(today);
    if (todayDay === null) errors.push({ field: 'today', message: '今天的日期格式不对' });
    if (startDay !== null && todayDay !== null && todayDay < startDay) {
      errors.push({ field: 'today', message: '今天早于办卡日期' });
    }
    if (checkins === undefined || checkins === null) checkins = [];
    if (!Array.isArray(checkins)) errors.push({ field: 'checkins', message: '打卡记录格式不对' });
    if (errors.length) return { ok: false, errors: errors, warnings: warnings, result: null };

    var c = norm.card;
    var P = c.P, u = c.u, type = c.type;
    var hasExpiry = c.validityDays !== null;
    var W = hasExpiry ? c.validityDays : Infinity;
    var elapsedDays = todayDay - startDay;
    var expired = hasExpiry && elapsedDays >= W;
    var activeDays = Math.min(elapsedDays, W);       // 卡“活着”的天数，用来算实际频率

    // 总额度
    var charge = type === 'stored' ? u * c.d : null;
    var totalBalance = type === 'stored' ? P + c.G : null;
    var N = type === 'count' ? c.paidCount + c.giftCount : null;

    // 校验并按日期排序打卡记录
    var list = [];
    var ignored = { invalid: 0, beforeStart: 0, future: 0, afterExpiry: 0, overCount: 0, insufficientBalance: 0 };
    var chargeIgnored = 0, partialCharge = 0;
    for (var i = 0; i < checkins.length; i++) {
      var ci = checkins[i];
      var day = ci && typeof ci === 'object' ? parseDate(ci.date) : null;
      if (day === null) { ignored.invalid++; continue; }
      var chg = null;
      if (ci.charge !== undefined && ci.charge !== null && !(typeof ci.charge === 'string' && ci.charge.trim() === '')) {
        var cv = typeof ci.charge === 'number' ? ci.charge : (typeof ci.charge === 'string' ? Number(ci.charge.trim()) : NaN);
        if (!isFinite(cv) || cv <= 0 || cv > LIMITS.price) { ignored.invalid++; continue; }
        if (type === 'stored') chg = cv; else chargeIgnored++;
      }
      list.push({ day: day, charge: chg, idx: i });
    }
    list.sort(function (a, b) { return a.day - b.day || a.idx - b.idx; });

    var used = 0, usedValue = 0, spent = 0, firstDay = null, lastDay = null;
    for (var j = 0; j < list.length; j++) {
      var e = list[j];
      if (e.day < startDay) { ignored.beforeStart++; continue; }
      if (e.day > todayDay) { ignored.future++; continue; }
      if (hasExpiry && e.day - startDay >= W) { ignored.afterExpiry++; continue; }
      if (type === 'stored') {
        var thisCharge = e.charge !== null ? e.charge : charge;
        var left = cleanZero(totalBalance - spent);
        if (left <= 0) { ignored.insufficientBalance++; continue; }   // 卡里已经没钱了
        if (thisCharge > left + tol(totalBalance)) { partialCharge++; thisCharge = left; }   // 只扣剩下的，差额算现金补
        spent += thisCharge;
        usedValue += thisCharge / c.d;               // 按平时价折回去：扣 48 元、打 8 折 = 60 元的服务
      } else if (type === 'count') {
        if (used >= N) { ignored.overCount++; continue; }
        usedValue += u;
      } else {
        usedValue += u;
      }
      used++;
      if (firstDay === null) firstDay = e.day;
      lastDay = e.day;
    }
    var ignoredMsg = {
      invalid: '条打卡记录格式不对（日期或扣款），没有计入',
      beforeStart: '条打卡早于办卡日期，没有计入',
      future: '条打卡晚于今天，没有计入',
      afterExpiry: '条打卡在卡到期之后，没有计入',
      overCount: '条打卡超出卡上总次数，没有计入（续卡请另建一张卡）',
      insufficientBalance: '条打卡时卡里已经没钱了，没有计入（续充请另建一张卡）'
    };
    Object.keys(ignored).forEach(function (key) {
      if (ignored[key]) warnings.push({ code: 'ignored_' + key, count: ignored[key], message: ignored[key] + ' ' + ignoredMsg[key] });
    });
    if (partialCharge) warnings.push({ code: 'partialCharge', count: partialCharge, message: partialCharge + ' 次打卡时余额不够，只从卡里扣了剩下的钱（差额当作现金补）' });
    if (chargeIgnored) warnings.push({ code: 'chargeIgnored', count: chargeIgnored, message: '次卡和期限卡按次计算，填写的扣款金额没有使用' });

    usedValue = cleanZero(usedValue);

    // 回本进度
    var paybackRatio = usedValue / P;
    var paidBack = usedValue >= P - tol(P);
    var paybackVisitsLeft = paidBack ? 0 : ceilSafe((P - usedValue) / u);
    var cumulativeUnitCost = used > 0 ? P / used : null;

    // 剩余
    var balance = null, remainingVisits;           // remainingVisits = 卡上还能用的次数（期限卡为 null = 不限）
    if (type === 'stored') {
      balance = cleanZero(totalBalance - spent);
      remainingVisits = floorSafe(balance / charge);
    } else if (type === 'count') {
      remainingVisits = N - used;
    } else {
      remainingVisits = null;
    }
    var remainingDays = hasExpiry ? Math.max(0, W - elapsedDays) : null;
    if (expired) remainingVisits = 0;              // 到期后什么都用不了

    // 押在店里的实付本金（按比例估算）
    var locked;
    var expiredLoss = 0;                             // 到期作废的那部分实付本金（估算）
    if (type === 'stored') {
      var share = P * balance / totalBalance;
      if (expired) { expiredLoss = share; locked = 0; } else locked = share;
    } else if (type === 'count') {
      var shareC = P * (N - used) / N;
      if (expired) { expiredLoss = shareC; locked = 0; } else locked = shareC;
    } else {
      locked = expired ? 0 : P * remainingDays / W;
    }
    locked = clamp(cleanZero(locked), 0, P);
    expiredLoss = clamp(cleanZero(expiredLoss), 0, P);

    // 实际频率
    var actualFreq = activeDays > 0 ? used / activeDays : null;
    var freqReliable = activeDays >= MIN_DAYS_FOR_FREQ;
    var freqRatio = (actualFreq !== null && c.f > 0) ? actualFreq / c.f : null;
    var expectedByNow = c.f * activeDays;            // 按办卡时估计的频率，到今天应该去了几次

    // 往后预测：数据够 2 周用实际频率，否则先用办卡时估计的频率
    var projFreq = freqReliable ? actualFreq : c.f;
    var projSource = freqReliable ? 'actual' : 'estimate';
    var cap = remainingVisits === null ? Infinity : remainingVisits;
    var visitsBeforeExpiry = null;                   // 到期前按该频率还能去几次
    if (hasExpiry) visitsBeforeExpiry = expired ? 0 : Math.min(cap, floorSafe(projFreq * remainingDays));
    var daysToUseUp = null;                          // 没有有效期的卡：按该频率还要多久用完
    if (!hasExpiry && isFinite(cap) && projFreq > 0) daysToUseUp = cap / projFreq;

    var canStillPayBack = paidBack || (!expired && paybackVisitsLeft <= cap);
    var willPayBack;                                 // 按预测频率，最终能不能回本
    if (paidBack) willPayBack = true;
    else if (!canStillPayBack) willPayBack = false;
    else if (hasExpiry) willPayBack = visitsBeforeExpiry >= paybackVisitsLeft;
    else willPayBack = projFreq > 0;

    var daysToPayBack = null;                        // 按预测频率，还要多久回本（回不了本为 null）
    if (paidBack) daysToPayBack = 0;
    else if (willPayBack && projFreq > 0) daysToPayBack = paybackVisitsLeft / projFreq;

    var weeksLeft = hasExpiry && remainingDays > 0 ? remainingDays / DAYS_PER_WEEK : null;
    // 回本还需每周去几次：口径和办卡前的反推法一致 = 剩余回本次数 ÷ 剩余回本期限
    //   有有效期：剩余期限 = 剩余天数；没有有效期：剩余期限 = 办卡起一年内还剩的天数
    var payBackHorizon = hasExpiry ? 'expiry' : 'oneYearFromStart';
    var payBackDaysLeft = hasExpiry ? remainingDays : Math.max(0, YELLOW_THRESHOLD_DAYS - elapsedDays);
    var perWeekToPayBack = (!paidBack && canStillPayBack && payBackDaysLeft > 0) ? paybackVisitsLeft / (payBackDaysLeft / DAYS_PER_WEEK) : null;
    var payBackTooHigh = perWeekToPayBack !== null && perWeekToPayBack > DAYS_PER_WEEK;   // 每天去都不够
    var perWeekToUseUp = (weeksLeft !== null && isFinite(cap)) ? cap / weeksLeft : null;

    return {
      ok: true,
      errors: [],
      warnings: warnings,
      result: {
        type: type,
        input: c,
        startDate: formatDate(startDay),
        today: formatDate(todayDay),
        elapsedDays: elapsedDays,
        activeDays: activeDays,
        expiryDate: hasExpiry ? formatDate(startDay + ceilSafe(W) - 1) : null,   // 最后一天能用的日期
        expired: expired,
        usedCount: used,
        firstVisit: firstDay === null ? null : formatDate(firstDay),
        lastVisit: lastDay === null ? null : formatDate(lastDay),
        usedValue: usedValue,
        spent: type === 'stored' ? cleanZero(spent) : null,
        paybackRatio: paybackRatio,
        paidBack: paidBack,
        paybackVisitsLeft: paybackVisitsLeft,
        cumulativeUnitCost: cumulativeUnitCost,
        balance: balance,
        totalBalance: totalBalance,
        totalCount: N,
        remainingVisits: remainingVisits,
        remainingDays: remainingDays,
        locked: locked,
        expiredLoss: expiredLoss,
        actualFreq: actualFreq,
        freqReliable: freqReliable,
        estimatedFreq: c.f,
        freqRatio: freqRatio,
        expectedByNow: expectedByNow,
        projFreq: projFreq,
        projSource: projSource,
        visitsBeforeExpiry: visitsBeforeExpiry,
        daysToUseUp: daysToUseUp,
        canStillPayBack: canStillPayBack,
        willPayBack: willPayBack,
        daysToPayBack: daysToPayBack,
        perWeekToPayBack: perWeekToPayBack,
        payBackHorizon: payBackHorizon,
        payBackDaysLeft: payBackDaysLeft,
        payBackTooHigh: payBackTooHigh,
        perWeekToUseUp: perWeekToUseUp
      }
    };
  }

  // ───────────────────────── 显示格式（只在这里四舍五入） ─────────────────────────
  function trimZero(s) { return s.indexOf('.') >= 0 ? s.replace(/\.?0+$/, '') : s; }
  var fmt = {
    /** 金额：绝对值 ≥ 100 取整，否则保留 1 位小数（去掉多余的 .0） */
    money: function (x) {
      if (x === null || x === undefined || !isFinite(x)) return '—';
      var r = Math.abs(x) >= 100 ? Math.round(x).toString() : trimZero((Math.round(x * 10) / 10).toFixed(1));
      return r === '-0' ? '0' : r;
    },
    /** 一般数字：保留 n 位小数 */
    num: function (x, n) {
      if (x === null || x === undefined || !isFinite(x)) return '—';
      var p = Math.pow(10, n === undefined ? 1 : n);
      var r = trimZero((Math.round(x * p) / p).toFixed(n === undefined ? 1 : n));
      return r === '-0' ? '0' : r;
    },
    /** 天数 → “X 年 X 个月”；不足 1 个月显示周；不足 1 周显示天 */
    duration: function (days) {
      if (days === null || days === undefined || !isFinite(days) || days < 0) return '—';
      if (days < 1) return days === 0 ? '0 天' : '不到 1 天';
      if (days < DAYS_PER_WEEK) return Math.round(days) + ' 天';
      if (days < DAYS_PER_MONTH) {
        return Math.round(days / DAYS_PER_WEEK) + ' 周';   // 7～30.4 天 → 1～4 周
      }
      var totalMonths = Math.round(days / DAYS_PER_MONTH);
      var y = Math.floor(totalMonths / 12), m = totalMonths % 12;
      if (y === 0) return m + ' 个月';
      return m === 0 ? y + ' 年' : y + ' 年 ' + m + ' 个月';
    },
    /** 天数 → 个月（1 位小数），用于计算过程 */
    monthsNum: function (days) { return days === null || days === undefined ? '—' : fmt.num(days / DAYS_PER_MONTH, 1); },
    /** 频率（次/天）→ “每周 X 次”；每周不到 1 次时改说“每月 X 次” */
    freq: function (perDay) {
      if (perDay === null || perDay === undefined || !isFinite(perDay)) return '—';
      if (perDay === 0) return '一次都不去';
      var w = perDay * DAYS_PER_WEEK;
      if (w >= 0.95) return '每周 ' + fmt.num(w, 1) + ' 次';
      return '每月 ' + fmt.num(perDay * DAYS_PER_MONTH, 1) + ' 次';
    },
    /**
     * 最低频率（次/天）→ 选最好懂的说法，数值向上取到 1 位小数（“至少”要保守）：
     *   每天不止 1 次 → “每天去 X 次”；每周 ≥ 1 次 → “每周去 X 次”；每月 ≥ 1 次 → “每月去 X 次”；
     *   再少 → “每 X 天去 1 次”（X 向下取整，同样保守）
     * 返回 { unit: 'day'|'week'|'month'|'interval', value, text }
     */
    minFreq: function (perDay) {
      if (perDay === null || perDay === undefined || !isFinite(perDay) || perDay <= 0) return { unit: null, value: null, text: '—' };
      function up1(x) { return Math.ceil(x * 10 - tol(x * 10)) / 10; }
      if (perDay > 1) { var vd = up1(perDay); return { unit: 'day', value: vd, text: '每天去 ' + fmt.num(vd, 1) + ' 次' }; }
      var w = perDay * DAYS_PER_WEEK;
      if (w >= 1) { var vw = up1(w); return { unit: 'week', value: vw, text: '每周去 ' + fmt.num(vw, 1) + ' 次' }; }
      var m = perDay * DAYS_PER_MONTH;
      if (m >= 1) { var vm = up1(m); return { unit: 'month', value: vm, text: '每月去 ' + fmt.num(vm, 1) + ' 次' }; }
      var gap = Math.max(1, floorSafe(1 / perDay));
      return { unit: 'interval', value: gap, text: '每 ' + gap + ' 天去 1 次' };
    },
    /** 把频率（次/天）写成指定单位，供和最低频率对比；返回 { value, text } */
    freqIn: function (perDay, unit) {
      if (perDay === null || perDay === undefined || !isFinite(perDay)) return { value: null, text: '—' };
      if (perDay === 0) return { value: 0, text: '一次都不去' };
      var r = function (x) { return Math.round(x * 10) / 10; };
      if (unit === 'day') return { value: r(perDay), text: '每天 ' + fmt.num(perDay, 1) + ' 次' };
      if (unit === 'week') return { value: r(perDay * DAYS_PER_WEEK), text: '每周 ' + fmt.num(perDay * DAYS_PER_WEEK, 1) + ' 次' };
      if (unit === 'month') return { value: r(perDay * DAYS_PER_MONTH), text: '每月 ' + fmt.num(perDay * DAYS_PER_MONTH, 1) + ' 次' };
      return { value: r(1 / perDay), text: '每 ' + fmt.num(1 / perDay, 1) + ' 天去 1 次' };
    },
    percent: function (r) { return r === null || r === undefined || !isFinite(r) ? '—' : Math.round(r * 100) + '%'; },
    /** 折扣：0.758 → “7.6 折” */
    discount: function (r) { return r === null || r === undefined || !isFinite(r) ? '—' : fmt.num(r * 10, 1) + ' 折'; }
  };

  return {
    DAYS_PER_WEEK: DAYS_PER_WEEK,
    DAYS_PER_MONTH: DAYS_PER_MONTH,
    DAYS_PER_YEAR: DAYS_PER_YEAR,
    YELLOW_THRESHOLD_DAYS: YELLOW_THRESHOLD_DAYS,
    TWO_MONTHS_DAYS: TWO_MONTHS_DAYS,
    MIN_DAYS_FOR_FREQ: MIN_DAYS_FOR_FREQ,
    LIMITS: LIMITS,
    TYPES: TYPES,
    FREQ_PRESETS: FREQ_PRESETS,
    perWeek: perWeek,
    perMonth: perMonth,
    months: months,
    years: years,
    floorSafe: floorSafe,
    ceilSafe: ceilSafe,
    normalizeCard: normalizeCard,
    analyzeBefore: analyzeBefore,
    analyzeAfter: analyzeAfter,
    SCORE: SCORE,
    scoreCard: scoreCard,
    scoreTier: tierOf,
    COMPARE: COMPARE,
    compareCard: compareCard,
    compareVerdict: verdictOf,
    parseDate: parseDate,
    formatDate: formatDate,
    addDays: addDays,
    fmt: fmt
  };
}));
