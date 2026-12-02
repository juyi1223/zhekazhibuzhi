/*
 * 文案与类目配置：所有给用户看的固定文字都放这里，改文案不用动逻辑。
 * 模板里的 {名字} 会被 app.js 换成用户自己的数字。
 * 吐槽原则：只调侃卡和商家套路，不调侃用户本人。
 */
window.APP_CONFIG = {
  appName: '这卡办得值不值',
  tagline: '办卡前算账，办卡后对账',

  // 8 个类目：默认卡型、计量单位、快捷价格（只是输入捷径，不代表行情）
  // live: true 的才在首页显示；其他 6 类配置保留，留到决赛再上线。
  // 理发、健身的快捷价格参考 资料/kimi-6、kimi-7 的真实样本。
  categories: [
    { id: 'hair',    icon: '💇', name: '理发',       live: true, type: 'stored', unit: '剪一次',   unitShort: '次', prices: [15, 30, 40, 60, 90, 130] },
    { id: 'beauty',  icon: '💅', name: '美容美甲',   type: 'stored', unit: '做一次',   unitShort: '次', prices: [50, 100, 200, 400] },
    { id: 'gym',     icon: '🏋️', name: '健身',       live: true, type: 'period', unit: '去一次',   unitShort: '次', prices: [10, 20, 30, 50, 100], prices2: { label: '私教一节', values: [200, 300, 400, 600] } },
    { id: 'yoga',    icon: '🧘', name: '瑜伽普拉提', type: 'count',  unit: '上一节',   unitShort: '节', prices: [80, 150, 250, 400, 600] },
    { id: 'swim',    icon: '🏊', name: '游泳',       type: 'count',  unit: '游一次',   unitShort: '次', prices: [30, 40, 60, 90] },
    { id: 'carwash', icon: '🚗', name: '洗车',       type: 'stored', unit: '洗一次',   unitShort: '次', prices: [15, 30, 45, 60] },
    { id: 'laundry', icon: '👕', name: '洗衣',       type: 'stored', unit: '送洗一次', unitShort: '次', prices: [30, 50, 80, 120] },
    { id: 'class',   icon: '📚', name: '培训课',     type: 'count',  unit: '上一节',   unitShort: '节', prices: [100, 150, 300, 500] }
  ],

  // ── 评分（加分制，规则见 docs/评分表.md；分值逻辑在 calc.js 的 SCORE） ──
  // 每个行业 6 行，每行：好 +points / 不清楚 0 / 差 −points。文案来自 资料/kimi-4、kimi-5。
  shopDims: {
    hair: [
      { key: 'sell',    name: '推销', points: 10, good: '只剪头，不围着推办卡', bad: '还没坐下，就推烫染、推办卡' },
      { key: 'talk',    name: '沟通', points: 8,  good: '能复述我要的样子', bad: '说了要求，结果“随意发挥”' },
      { key: 'result',  name: '效果', points: 8,  good: '剪完嘴角比 AK 还难压', bad: '又赌输了' },
      { key: 'price',   name: '价格', points: 5,  good: '先报总价，没有隐藏收费', bad: '洗剪吹拆开收，毛巾都另算' },
      { key: 'works',   name: '作品', points: 3,  good: '看过他本人剪的真实作品', bad: '只有网图，看不到真实作品' },
      { key: 'wait',    name: '等待', points: 3,  good: '到店就能剪', bad: '等位等很久' }
    ],
    beauty: [
      { key: 'price',   name: '价格', points: 10, good: '拿图先报整手总价', bad: '只报“多少起”，做完才知道多少' },
      { key: 'clean',   name: '消毒', points: 8,  good: '工具当面消毒或一次性', bad: '工具混用，湿巾一擦了事' },
      { key: 'skill',   name: '手艺', points: 8,  good: '甲型修得好，和图对得上', bad: '实物和图片两回事' },
      { key: 'comfort', name: '舒适', points: 5,  good: '打磨轻，不疼', bad: '去死皮出血、打磨疼' },
      { key: 'after',   name: '售后', points: 5,  good: '起翘脱落免费修补', bad: '出了问题只推“下次再做”' },
      { key: 'card',    name: '用卡', points: 3,  good: '哪项都能扣卡，过节不加钱', bad: '节日费另收，好多项目不能扣卡' }
    ],
    gym: [
      { key: 'sell',    name: '推销', points: 10, good: '没人跟着推私教', bad: '一直被推销私教' },
      { key: 'shower',  name: '洗浴', points: 8,  good: '有浴室，练完能洗', bad: '没浴室，只能回家洗' },
      { key: 'crowd',   name: '人流', points: 8,  good: '人不多，来了就能练', bad: '高峰期器械要排队' },
      { key: 'clean',   name: '卫生', points: 8,  good: '器械有人擦，没怪味', bad: '味道大，器械黏糊糊' },
      { key: 'gear',    name: '器械', points: 5,  good: '器械新、够用', bad: '器械旧，坏了没人修' },
      { key: 'coach',   name: '指导', points: 3,  good: '新手有人教', bad: '新手来了没人管' }
    ],
    yoga: [
      { key: 'sell',    name: '推销', points: 10, good: '先让我试团课，不急着推', bad: '一节体验课，就推大课包' },
      { key: 'cue',     name: '讲解', points: 8,  good: '口令听得懂，知道哪里发力', bad: '口令听不懂，找不到发力点' },
      { key: 'teach',   name: '上课', points: 8,  good: '老师盯着纠正动作', bad: '聊天、按摩占了一大半' },
      { key: 'open',    name: '开课', points: 5,  good: '约了就能上', bad: '人不够就不开课' },
      { key: 'price',   name: '价格', points: 5,  good: '价格写明，不砍也一样', bad: '报价一路跳水，像买菜砍价' },
      { key: 'gear',    name: '器械', points: 3,  good: '核心床顺滑', bad: '弹簧卡顿' }
    ],
    swim: [
      { key: 'water',   name: '水质', points: 10, good: '水清，看得到池底', bad: '有漂浮物，池底看不清' },
      { key: 'crowd',   name: '人流', points: 8,  good: '泳道能游开', bad: '高峰期在“下饺子”' },
      { key: 'locker',  name: '更衣室', points: 8, good: '干净，敢光脚踩', bad: '地面脏，不敢光脚踩' },
      { key: 'smell',   name: '气味', points: 5,  good: '淡淡氯味', bad: '刺鼻，眼睛难受' },
      { key: 'facility',name: '设施', points: 3,  good: '储物柜、淋浴都好用', bad: '储物柜坏、淋浴不好用' },
      { key: 'rules',   name: '规则', points: 3,  good: '不限时，陪同不另收', bad: '洗澡也算时间，陪同也要票' }
    ],
    carwash: [
      { key: 'scope',   name: '范围', points: 8,  good: '普洗也擦内饰', bad: '只冲外面，“里面给钱也不刷”' },
      { key: 'steady',  name: '稳定', points: 8,  good: '每次都一样干净', bad: '这次干净，下次敷衍' },
      { key: 'queue',   name: '排队', points: 8,  good: '到店就洗', bad: '排队比洗车还久' },
      { key: 'member',  name: '会员', points: 5,  good: '节假日会员价照常用', bad: '节假日要补差价' },
      { key: 'addon',   name: '加项', points: 5,  good: '加项都先问我', bad: '精洗、杀菌默认勾上' },
      { key: 'model',   name: '车型', points: 3,  good: '车型价格写清楚', bad: '结账才说 SUV 要加价' }
    ],
    laundry: [
      { key: 'comp',    name: '赔偿', points: 10, good: '洗坏、丢件怎么赔写清楚', bad: '出了事说不清怎么赔' },
      { key: 'check',   name: '收衣', points: 8,  good: '逐件检查，记下原有污渍', bad: '收了就走，不检查' },
      { key: 'redo',    name: '返工', points: 5,  good: '洗不净免费返工', bad: '洗不净只能认' },
      { key: 'price',   name: '加价', points: 5,  good: '特殊面料先报价', bad: '取衣时才说另收钱' },
      { key: 'time',    name: '时效', points: 5,  good: '按说好的时间取', bad: '等了很久才拿到' },
      { key: 'where',   name: '去向', points: 3,  good: '知道衣服在哪洗', bad: '取送后不知道送去哪洗' }
    ],
    class: [
      { key: 'teacher', name: '老师', points: 10, good: '真人老师，不常换', bad: '老师常换，或者放录播' },
      { key: 'interest',name: '兴趣', points: 10, good: '孩子试完还想去', bad: '孩子只是冲着小礼物开心' },
      { key: 'sell',    name: '推销', points: 8,  good: '不急着推大课包', bad: '一试听就推大课包' },
      { key: 'qa',      name: '答疑', points: 5,  good: '课后有人答疑', bad: '课后找不到人' },
      { key: 'fees',    name: '收费', points: 5,  good: '费用一次说清', bad: '考级、服装、材料另收' },
      { key: 'size',    name: '班额', points: 3,  good: '老师照顾得到', bad: '班太大，老师顾不过来' }
    ]
  },
  // 额外消费提示：只列项目，不给金额（资料里没有可靠的统一价）
  extraHints: {
    all: '路费（打车、地铁、停车）',
    hair: '剪后再洗、毛巾费、护理加项',
    beauty: '卸甲、延长、钻饰、节日费',
    gym: '饮料、烤肠、蛋白粉、毛巾',
    yoga: '防滑袜、租垫子、饮料',
    swim: '泳帽、储物柜、陪同票',
    carwash: '吸尘、洗脚垫、SUV 加价',
    laundry: '特殊面料、去渍、上门取送',
    class: '材料费、考级费、服装（一学期一交的，平摊到每节）'
  },
  // ── 已上线的两类：每行业 2 道大白话选择题（分值用户 2026-12-02 确认，规则见 docs/评分表.md v3） ──
  // 选项上不显示分值，免得影响判断；分值只在结果页明细里出现。
  shopQuestions: {
    hair: [
      { key: 'barber', title: '你和这位理发师', options: [
        { key: 'years',  label: '剪了好几年，懂我', points: 15 },
        { key: 'fewx',   label: '剪过一两次，还行', points: 0 },
        { key: 'first',  label: '第一次见', points: 0 },
        { key: 'hat',    label: '上次剪完想戴帽子', points: -15 }
      ] },
      { key: 'seat', title: '坐下以后', options: [
        { key: 'quiet',  label: '安静剪完', points: 10 },
        { key: 'ask',    label: '问了一句要不要烫', points: 0 },
        { key: 'push',   label: '从洗头推到结账', points: -10 }
      ] }
    ],
    gym: [
      { key: 'rack', title: '晚上 8 点的深蹲架', options: [
        { key: 'free',   label: '随便用', points: 15 },
        { key: 'wait',   label: '等一会儿', points: 0 },
        { key: 'queue',  label: '排队像食堂打饭', points: -15 }
      ] },
      { key: 'coach', title: '教练对你', options: [
        { key: 'none',   label: '没人打扰', points: 10 },
        { key: 'ask',    label: '偶尔问一句私教', points: 0 },
        { key: 'follow', label: '从进门跟到更衣室', points: -10 }
      ] }
    ]
  },

  // 通勤：4 个大白话按钮，min 是传给 calc 的代表分钟（落在对应门槛内），也可以自己填分钟
  commuteOptions: [
    { label: '🚶 下楼就到', sub: '10 分钟内', min: 5 },
    { label: '🚲 骑车一会儿', sub: '20 分钟内', min: 15 },
    { label: '🚇 要坐地铁／开车', sub: '40 分钟内', min: 30 },
    { label: '🗺️ 跨半个城', sub: '更远', min: 60 }
  ],
  commuteQuick: [5, 10, 15, 20, 30, 45, 60],
  commuteHint: '按单程算，堵车、等车都算进去。路费请算进下面的“额外花费”。',

  // 7 档（key 由 calc.js 给出）
  scoreTiers: {
    master: { emoji: '🏆', name: '这卡办得明白', range: '70 分以上', line: '账算清了、路不远、坑都躲开了。' },
    rich:   { emoji: '🤑', name: '赚麻了卡', range: '55 – 69 分', line: '每去一次都在赚，商家可能比你还心疼。' },
    tasty:  { emoji: '😋', name: '真香卡', range: '40 – 54 分', line: '去得勤、离得近，这卡确实划算。' },
    small:  { emoji: '🙂', name: '小赚卡', range: '20 – 39 分', line: '整体还算划算，图个方便。' },
    meh:    { emoji: '😐', name: '白忙卡', range: '0 – 19 分', line: '好的坏的抵一抵，办不办差别不大。' },
    lose:   { emoji: '🫠', name: '亏一点卡', range: '能回本但负分', line: '钱能回本，但路程、额外花费或店里的体验把分拉成了负数。' },
    blood:  { emoji: '🩸', name: '血亏卡', range: '回不了本', line: '按你去的次数，这钱有一截会留在店里。' }
  },
  tierOrder: ['master', 'rich', 'tasty', 'small', 'meh', 'lose', 'blood'],

  // 把钱和时间换成生活里的东西（结果页一句话；单价写在页面上）
  equivalents: {
    loss: { item: '烤肠', unit: '根', price: 5, tpl: '按你的频率坚持到底，比每次现付多花 {money} 元，够买 {n} 根烤肠（按 5 元一根算）' },
    save: { item: '奶茶', unit: '杯', price: 15, tpl: '按你的频率坚持到底，比每次现付省 {money} 元，够喝 {n} 杯奶茶（按 15 元一杯算）' },
    road: { minutes: 45, tpl: '用完这张卡，路上来回一共 {hours}，够刷完 {n} 集电视剧（按一集 45 分钟算）' }
  },

  // ── 横向比较：和同类真实卡比价格（样本在 js/samples.js，计算在 calc.js 的 compareCard） ──
  storeTypes: [
    { key: 'budget', label: '🏘️ 平价社区健身房', sub: '社区、公益、市民健身驿站' },
    { key: 'commercial', label: '🏢 商业健身房', sub: '连锁、24 小时、综合馆' }
  ],
  compareVerdicts: {
    bigWin:    { emoji: '🎉', name: '大赚', line: '在同类卡里，几乎是最便宜的一档。' },
    win:       { emoji: '👍', name: '赚了', line: '在同类卡里偏便宜。' },
    even:      { emoji: '🤝', name: '差不多', line: '在同类卡里不贵也不便宜。' },
    smallLoss: { emoji: '😬', name: '小亏', line: '在同类卡里偏贵。' },
    loss:      { emoji: '💸', name: '亏了', line: '在同类卡里，几乎是最贵的一档。' }
  },
  compareGroups: {
    hairStored: '充值金额差不多的理发储值卡',
    hairCount: '理发次卡',
    gymMonth: '健身月卡', gymQuarter: '健身季卡', gymHalf: '健身半年卡', gymYear: '健身年卡', gymTwoYear: '健身两年卡',
    gymPerMonth: '健身期限卡（折合每月）',
    gymPT: '私教课包'
  },
  compareNote: '样本来自新闻报道、投诉平台、法院案例和门店价目，是我们收集到的真实卡，不代表全国行情，也不表示现在还能按这个价办。页面不显示店名。',

  // 结果卡片上的一句点评：按情况触发，最多显示 2 句（行业那句来自真实案例，写成“有人遇到过”）
  quips: {
    far: '卡办在远处，最后用不完的往往不是钱，是腿。',
    near: '近就是最大的优惠。',
    extraHalf: '卡里的钱是门票，店里的钱才是主菜。',
    longCard: '这卡比很多手机都活得久。',
    hair: [
      '进理发店是一场豪赌，这张卡是赌注。',
      '有人遇到过：过年前两周，旧会员卡突然不能用了，新办的卡倒可以。',
      '有人遇到过：店换了老板，要再充一笔才能接着按会员价剪。'
    ],
    gym: [
      '卡在包里不会自己练。',
      '有人遇到过：“就差你这一单业绩”——私教课先别急着买。',
      '有人遇到过：店换了名字，剩下的私教课要再交钱才能上。'
    ]
  },
  scoreNote: '从 0 分起算：好的加分，差的扣分。分值是我们定的取舍，不是调查测出来的，所以每一条加减都列出来了。这是“这张卡对你值不值”的分，不是给商家打分。',
  scoreCapNote: '回不了本的卡，总分最高 −1 分：店再好，回不了本也不该办。',

  cardTypes: {
    stored: { name: '储值卡', desc: '先充钱，每次从卡里扣' },
    count:  { name: '次卡/课包', desc: '买固定次数或节数' },
    period: { name: '期限卡', desc: '月卡、季卡、年卡，期限内不限次' }
  },

  // 频率按钮（数值在 calc.js 的 FREQ_PRESETS）
  freqs: [
    { key: 'w3', label: '每周 3 次' },
    { key: 'w2', label: '每周 2 次' },
    { key: 'w1', label: '每周 1 次' },
    { key: 'biweekly', label: '两周 1 次' },
    { key: 'monthly', label: '每月 1 次' },
    { key: 'bimonthly', label: '两月 1 次' }
  ],
  freqHint: '按过去一个月的真实情况选，不按“打算”。',
  priceHint: '填这家店、这个项目、你不办卡时会付的价（不是体验价、首单价、团购价）。',
  validityQuick: [
    { label: '1 个月', months: 1 }, { label: '3 个月', months: 3 }, { label: '6 个月', months: 6 },
    { label: '1 年', months: 12 }, { label: '2 年', months: 24 }
  ],

  // 结论灯（规则原文会显示在页面上）
  lights: {
    red:    { emoji: '🔴', name: '红灯', rule: '回本次数 > 有效期内能用的次数（包括一次都不去）' },
    yellow: { emoji: '🟡', name: '黄灯', rule: '能回本，但回本线超过 12 个月' },
    green:  { emoji: '🟢', name: '绿灯', rule: '其余情况：有效期内能回本，且 12 个月内回本' }
  },
  lightNote: '灯只看你填的数字能不能回本、要多久回本，不评价这家店靠不靠谱，也不预测会不会关门。',

  // 大字一句话（按情况选一句）
  headlines: {
    zeroFrequency: '一次都不去，这张卡就是给店里的无息借款',
    cannotPayBack: '按这个频率，{endWord}前都回不了本：比按次付多花 {loss} 元',
    leftoverRed: '不送也不打折的卡，最好也就和按次付打平；最后剩的 {leftover} 元还得再充值才用得掉',
    slowPayBack: '能回本，但要熬 {paybackTime}——这家店也得撑那么久',
    ok: '按你的频率，{paybackTime}后开始比按次付省钱，全程省 {save} 元',
    longLock: '用完要 {endTime}，比房贷还长'          // 结束时间超过 30 年时追加
  },

  // 反推法：要回本，至少多久去一次（不依赖你估计的频率）
  minFreq: {
    prefixExpiry: '要在有效期内回本',
    prefixOneYear: '想在一年内回本',
    line: '{prefix}，你至少得{min}（你填的是{yours}，{gap}）。',
    more: '够了，多 {gap} 次',
    less: '不够，少 {gap} 次',
    enough: '够了',
    notEnough: '不够',
    infeasibleCount: '就算 {N} {unitShort}全部用完也回不了本：全部用完每{unitShort} {perAll} 元，比平时 {u} 元还贵。',
    infeasibleStored: '就算把卡里的钱全部用完（{N} 次，按平时价只值 {fullValue} 元）也回不了本，比实付少 {short} 元。',
    tooHigh: '相当于每天都得去不止 1 次，现实中基本做不到。',
    note: '这个数不靠你估计的频率，只看实付、平时单次价和期限；做不做得到，你自己最清楚。'
  },

  // 办卡前听到的话术（6 个），拆穿文案用用户自己的数字
  tricksBefore: [
    {
      id: 'gift', icon: '💰', name: '充多少送多少',
      quote: '“充3000送1000”“充五千送三千”',
      distort: '让额度看起来更大',
      debunk: {
        storedGift: '送的 {G} 元，要你去满 {N} 次（按你的频率约 {giftTime}）才真正到手；退卡、转店时赠送的部分常常不算。',
        storedNoGift: '这张卡其实什么都没送，只是先把钱押过去。',
        countGift: '送的 {gift} {unitShort}排在付费的 {paid} {unitShort}后面；按你的频率，有效期内一共只用得完 {k} {unitShort}。退卡、转店时赠送的常常不算。',
        other: '送的东西只有真去用了才值钱：按你的频率，这张卡一共能用 {k} 次。'
      }
    },
    {
      id: 'anchor', icon: '🏷️', name: '原价 / 会员价 / 首单折扣',
      quote: '“原价1299秒杀299”“会员价七折”“这次免单”',
      distort: '抬高参照价',
      debunk: {
        normal: '按你平时付的 {u} 元算，这张卡实际是 {discount}；为了这次优惠，你先押了 {P} 元，是单次价的 {multiple} 倍。',
        none: '按你的频率这张卡一次都用不上；为了这次优惠，你先押了 {P} 元，是单次价的 {multiple} 倍。'
      }
    },
    {
      id: 'urgency', icon: '⏰', name: '今天最后一天 / 名额只剩几个',
      quote: '“今天最后一天”“还剩三个名额”“每次都是最后一个班”',
      distort: '不给你算账的时间',
      debunk: { normal: '你已经花 1 分钟算完了；这句话的有效期，比这张卡短多了。' }
    },
    {
      id: 'size', icon: '📦', name: '买大还是买小',
      quote: '“买20节还是60节？”“最少买15节试试”',
      distort: '把“要不要”换成“买多少”',
      debunk: {
        wasted: '按你的频率，有效期内只用得完 {k} {unitShort}；买 {N} {unitShort}会白白作废 {wasted} {unitShort}。',
        normal: '按你的频率，有效期内只用得完 {k} {unitShort}。',
        period: '期限卡不限次，但按你的频率整张卡一共也就去 {k} 次。'
      }
    },
    {
      id: 'anxiety', icon: '😰', name: '焦虑 / 专业权威',
      quote: '“烂脸预警”“18岁就要抗初老”“我怎么给您制定计划”',
      distort: '用情绪替代计算',
      debunk: { normal: '真想试，先按次来 3 次，只要 {trial3} 元。' }
    },
    {
      id: 'annual', icon: '🗓️', name: '年卡更划算 / 每天只要几块',
      quote: '“十年通相当于每年8000”“随便约”',
      distort: '高估未来的自己',
      debunk: {
        normal: '如果只坚持前两个月，每次 {c2} 元（去 {k2} {unitShort}）。',
        none: '如果只坚持前两个月，按这个频率一次都去不了，{P} 元全押在店里。'
      }
    }
  ],

  // 办卡后的话术（2 个，原型暂未接入页面，留给卡包后续使用）
  tricksAfter: [
    { id: 'renew', icon: '🔁', name: '续充 / 升级 / 续会籍', quote: '“再充3000才能继续享折扣”“续会籍才能上剩余私教课”', debunk: '用你的实际频率重算：再充一次，钱押在店里的时间从 {X} 延长到 {Y}。' },
    { id: 'transfer', icon: '🏚️', name: '换老板 / 转店 / 再充值激活', quote: '“只接手店面没接手会员”“旧课按1∶1买新课才能激活”', debunk: '记入卡片的事件记录，并重算押在店里的钱。' }
  ],

  // 底部理性提示（常识，不作法律结论）
  tips: [
    '优先短期卡或按次付费。',
    '办卡前留意商家是否有资金监管。',
    '保留合同和付款凭证。',
    '遇到纠纷可以拨打 12315 或在网上投诉。'
  ],
  disclaimer: '本页只按你自己填的数字做加减乘除：不联网、不调用 AI、不判断商家靠不靠谱，也不是法律或理财建议。',
  walletNote: '卡包数据只存在这台手机的这个浏览器里，清除浏览器数据会一起清掉。',

  demoCard: {
    name: '健身年卡（演示）', categoryId: 'gym',
    input: { type: 'period', P: 3000, u: 50, freqKey: 'w2', validityMonths: 12 },
    startDaysAgo: 91, checkinDaysAfterStart: [0, 14, 37, 59, 80]
  }
};
