/*
 * 横向比较用的真实卡样本（只上线的理发、健身两类）。
 * 来源：资料/kimi-6-理发卡样本.md、资料/kimi-7-健身卡样本.md（编号 id 的数字 = 原表编号）。
 * 金额、折扣、次数按来源原文；“每次多少钱”“相当于几折”是我们自己算的，不是来源原文。
 * 页面上不显示店名，只显示“城市 · 店的类型 · 年份”，并附原文链接。
 * 这些只是公开报道、投诉和门店价目里出现过的卡，不代表全国行情，也不表示现在还能办。
 *
 * 字段：
 *   group   比较组：hairStored 理发储值卡｜hairCount 理发次卡｜gymMonth 月卡｜gymQuarter 季卡｜
 *           gymHalf 半年卡｜gymYear 年卡｜gymTwoYear 两年卡｜gymPT 私教课包
 *   P       实付（元）；G 赠送金额（元）；d 会员折扣（0.38 = 3.8 折）；count 总次数/节数；months 期限（月）
 *   store   仅健身：budget 平价·社区健身房（社区、公益、市民健身驿站）｜commercial 商业健身房（连锁、24 小时、综合馆）
 *   place   城市；desc 店的类型（不含店名）；year 年份；src 来源类型；url 原文；note 口径说明（可选）
 */
(function (root, factory) {
  var data = factory();
  if (typeof module === 'object' && module.exports) module.exports = data;
  else root.APP_SAMPLES = data;
}(typeof self !== 'undefined' ? self : this, function () {
  var U = {
    whNews: 'https://news.qq.com/rain/a/20240425A012HS00',
    csNews: 'https://m.voc.com.cn/xhn/news/201909/15121444.html',
    dg: 'https://view.inews.qq.com/a/20260313A04R8900',
    zb: 'https://zibo.sdnews.com.cn/fzzx/202403/t20240322_4367671.htm',
    sz3: 'https://post.m.smzdm.com/p/ak8426ke/',
    zz: 'https://post.m.smzdm.com/p/apqv5mqx/',
    sh: 'https://www.shobserver.cn/wx/detail.do?id=972519',
    wy: 'http://www.news.cn/fashion/20250318/4da5960b72f44aa58ac7ad4b715f1539/c.html',
    hzBx: 'https://hznews.hangzhou.com.cn/jingji/content/2024-05/09/content_8726718.htm',
    gzTmt: 'https://www.tmtpost.com/7554088.html',
    gzSohu: 'https://www.sohu.com/a/1101434439_121690814',
    cs: 'https://hunan.voc.com.cn/mobile/news/202309/22629592.html',
    jn: 'https://news.qq.com/rain/a/20240305A05HXZ00',
    huz: 'https://www.163.com/dy/article/J0UOR2J80513D77H.html',
    wz: 'http://www.ouhai.gov.cn/art/2024/12/2/art_1248637_59168649.html',
    cd: 'https://m.thecover.cn/news_details.html?eid=QOslJpbhZMuH90qSdq8Jkw==',
    szLmj: 'https://www.xfb315.com/tousu/97429007',
    cdCourt: 'https://www.hunantoday.cn/news/xhn/202311/18990370.html'
  };

  var samples = [
    // ── 理发储值卡：比“相当于几折”= 实付 ÷（实付 + 赠送）× 会员折扣，越低越划算 ──
    { id: 'H1',  group: 'hairStored', P: 100,   G: 0,   d: 0.5,  place: '武汉', desc: '连锁理发店', year: 2024, src: '新闻', url: U.whNews },
    { id: 'H2',  group: 'hairStored', P: 1000,  G: 0,   d: 0.6,  place: '武汉', desc: '品牌连锁理发店', year: 2024, src: '新闻', url: U.whNews },
    { id: 'H3',  group: 'hairStored', P: 2000,  G: 0,   d: 0.5,  place: '武汉', desc: '品牌连锁理发店', year: 2024, src: '新闻', url: U.whNews },
    { id: 'H4',  group: 'hairStored', P: 3000,  G: 0,   d: 0.38, place: '武汉', desc: '品牌连锁理发店', year: 2024, src: '新闻', url: U.whNews },
    { id: 'H11', group: 'hairStored', P: 3088,  G: 0,   d: 0.5,  place: '合肥肥西县', desc: '美容美发店', year: 2024, src: '新闻', url: 'https://www.163.com/dy/article/J23O09MC053469LG.html' },
    { id: 'H13', group: 'hairStored', P: 500,   G: 0,   d: 0.7,  place: '长沙', desc: '美容美发连锁店', year: 2019, src: '新闻', url: U.csNews },
    { id: 'H14', group: 'hairStored', P: 1000,  G: 0,   d: 0.6,  place: '长沙', desc: '美容美发连锁店', year: 2019, src: '新闻', url: U.csNews },
    { id: 'H15', group: 'hairStored', P: 1500,  G: 0,   d: 0.5,  place: '长沙', desc: '美容美发连锁店', year: 2019, src: '新闻', url: U.csNews },
    { id: 'H19', group: 'hairStored', P: 100,   G: 0,   d: 0.5,  place: '西宁', desc: '社区理发店', year: 2025, src: '新闻', url: 'https://finance.sina.cn/2025-06-20/detail-infarwyw6824400.d.html?vt=4&cid=76675&node_id=76675' },
    { id: 'H23', group: 'hairStored', P: 1000,  G: 0,   d: 0.6,  place: '宁波', desc: '家附近理发店', year: 2023, src: '消费者发帖', url: 'https://bbs.cnool.net/10820544.html' },
    { id: 'H26', group: 'hairStored', P: 1000,  G: 500, d: 1,    place: '淄博沂源县', desc: '县城理发店', year: 2024, src: '新闻', url: U.zb },
    { id: 'H27', group: 'hairStored', P: 500,   G: 200, d: 1,    place: '淄博沂源县', desc: '县城理发店', year: 2024, src: '新闻', url: U.zb },
    { id: 'H28', group: 'hairStored', P: 1000,  G: 0,   d: 0.7,  place: '东莞', desc: '美发护肤店（门店价目）', year: 2026, src: '门店价目', url: U.dg },
    { id: 'H29', group: 'hairStored', P: 2000,  G: 0,   d: 0.6,  place: '东莞', desc: '美发护肤店（门店价目）', year: 2026, src: '门店价目', url: U.dg },
    { id: 'H30', group: 'hairStored', P: 3000,  G: 0,   d: 0.5,  place: '东莞', desc: '美发护肤店（门店价目）', year: 2026, src: '门店价目', url: U.dg },
    { id: 'H31', group: 'hairStored', P: 6000,  G: 0,   d: 0.38, place: '东莞', desc: '美发护肤店（门店价目）', year: 2026, src: '门店价目', url: U.dg },
    { id: 'H32', group: 'hairStored', P: 20000, G: 0,   d: 0.3,  place: '东莞', desc: '美发护肤店（门店价目）', year: 2026, src: '门店价目', url: U.dg },
    { id: 'H33', group: 'hairStored', P: 80000, G: 0,   d: 0.3,  place: '东莞', desc: '美发护肤店（门店价目）', year: 2026, src: '门店价目', url: U.dg },
    { id: 'H48', group: 'hairStored', P: 500,   G: 0,   d: 0.7,  place: '北京', desc: '理发店', year: 2022, src: '新闻', url: 'http://paper.people.com.cn/rmrbhwb/html/2022-07/18/content_25929315.htm' },
    { id: 'H51', group: 'hairStored', P: 1000,  G: 0,   d: 0.5,  place: '北京', desc: '连锁美容美发店', year: 2024, src: '投诉平台', url: 'https://tousu.sina.cn/complaint/view/17377634485' },

    // ── 理发次卡：比“每次多少钱”= 实付 ÷ 次数 ──
    { id: 'H8',  group: 'hairCount', P: 199,  count: 5,  place: '长沙', desc: '儿童理发店', year: 2023, src: '投诉平台转述', url: 'https://hunan.sina.cn/tousu/2023-09-26/detail-imznztrz1086083.d.html?oid=62&vt=4' },
    { id: 'H9',  group: 'hairCount', P: 39.9, count: 2,  place: '深圳', desc: '美发沙龙（体验卡）', year: 2024, src: '新闻', url: 'http://www.news.cn/20241114/a1bf6d47b9bf4c31a4e23e976db2bb33/c.html', note: '含洗剪吹 2 次，是引流体验卡' },
    { id: 'H10', group: 'hairCount', P: 38,   count: 5,  place: '合肥肥西县', desc: '美容美发店', year: 2024, src: '新闻', url: 'https://www.163.com/dy/article/J23O09MC053469LG.html' },
    { id: 'H12', group: 'hairCount', P: 48,   count: 4,  place: '长沙', desc: '美容美发连锁店', year: 2019, src: '新闻', url: U.csNews },
    { id: 'H18', group: 'hairCount', P: 36.9, count: 3,  place: '厦门', desc: '快剪店', year: 2025, src: '新闻', url: 'https://www.xmnn.cn/news/xmxw/202504/t20250425_311134.html' },
    { id: 'H20', group: 'hairCount', P: 300,  count: 12, place: '苏州', desc: '社区连锁店（老人儿童卡）', year: 2026, src: '消费者发帖', url: U.sz3 },
    { id: 'H21', group: 'hairCount', P: 300,  count: 10, place: '苏州', desc: '社区连锁店（男士卡）', year: 2026, src: '消费者发帖', url: U.sz3 },
    { id: 'H22', group: 'hairCount', P: 350,  count: 10, place: '苏州', desc: '社区连锁店（女士卡）', year: 2026, src: '消费者发帖', url: U.sz3 },
    { id: 'H24', group: 'hairCount', P: 100,  count: 10, place: '许昌', desc: '理发店', year: 2024, src: '新闻', url: 'https://m.gmw.cn/2024-01/17/content_1303633648.htm' },
    { id: 'H52', group: 'hairCount', P: 150,  count: 5,  place: '未披露', desc: '社区男士理发店', year: 2026, src: '消费者发帖', url: 'https://www.huxiu.com/article/4834413.html' },
    { id: 'H53', group: 'hairCount', P: 199,  count: 10, place: '株洲', desc: '理发店', year: 2026, src: '文章转述网友', url: U.zz },
    { id: 'H54', group: 'hairCount', P: 200,  count: 8,  place: '株洲', desc: '理发店（续卡）', year: 2026, src: '文章转述网友', url: U.zz },

    // ── 健身月卡 ──
    { id: 'G2',  group: 'gymMonth', P: 189, months: 1, store: 'commercial', place: '上海', desc: '24 小时无人健身房', year: 2025, src: '门店价目', url: U.sh },
    { id: 'G5',  group: 'gymMonth', P: 99,  months: 1, store: 'budget', place: '上海', desc: '市民健身驿站', year: 2025, src: '公开价目', url: U.sh },
    { id: 'G8',  group: 'gymMonth', P: 99,  months: 1, store: 'budget', place: '上海', desc: '社区市民健身中心', year: 2025, src: '新闻', url: U.wy },
    { id: 'G17', group: 'gymMonth', P: 99,  months: 1, store: 'budget', place: '杭州', desc: '社区百姓健身房', year: 2024, src: '门店价目', url: U.hzBx },
    { id: 'G24', group: 'gymMonth', P: 259, months: 1, store: 'commercial', place: '广州', desc: '24 小时连锁健身房', year: 2025, src: '行业媒体', url: U.gzTmt },
    { id: 'G25', group: 'gymMonth', P: 99,  months: 1, store: 'budget', place: '广州', desc: '平价综合运动空间', year: 2026, src: '自媒体转述', url: U.gzSohu },
    { id: 'G47', group: 'gymMonth', P: 199, months: 1, store: 'commercial', place: '济南', desc: '24 小时连锁健身房（连续包月）', year: 2024, src: '门店价格', url: U.jn },
    { id: 'G50', group: 'gymMonth', P: 159, months: 1, store: 'commercial', place: '济南', desc: '24 小时连锁健身房（连续包月）', year: 2024, src: '门店价格', url: U.jn },
    { id: 'G53', group: 'gymMonth', P: 120, months: 1, store: 'budget', place: '湖州', desc: '社区小健身房', year: 2024, src: '自媒体转述', url: U.huz },

    // ── 健身季卡 ──
    { id: 'G9',  group: 'gymQuarter', P: 269, months: 3, store: 'budget', place: '上海', desc: '社区市民健身中心', year: 2025, src: '新闻', url: U.wy },
    { id: 'G18', group: 'gymQuarter', P: 228, months: 3, store: 'budget', place: '杭州', desc: '社区百姓健身房', year: 2024, src: '门店价目', url: U.hzBx },
    { id: 'G32', group: 'gymQuarter', P: 800, months: 3, store: 'commercial', place: '长沙', desc: '游泳健身综合馆', year: 2023, src: '会员口述', url: U.cs },
    { id: 'G48', group: 'gymQuarter', P: 463, months: 3, store: 'commercial', place: '济南', desc: '24 小时连锁健身房（连续包季）', year: 2024, src: '门店价格', url: U.jn },
    { id: 'G51', group: 'gymQuarter', P: 364, months: 3, store: 'commercial', place: '济南', desc: '24 小时连锁健身房（连续包季）', year: 2024, src: '门店价格', url: U.jn },
    { id: 'G54', group: 'gymQuarter', P: 260, months: 3, store: 'budget', place: '湖州', desc: '社区小健身房', year: 2024, src: '自媒体转述', url: U.huz },

    // ── 健身半年卡 ──
    { id: 'G36', group: 'gymHalf', P: 1588, months: 6, store: 'commercial', place: '北京', desc: '大型连锁健身房', year: 2024, src: '投诉平台', url: 'https://tousu.sina.com.cn/complaint/view/17371150576/' },
    { id: 'G55', group: 'gymHalf', P: 400,  months: 6, store: 'budget', place: '湖州', desc: '社区小健身房', year: 2024, src: '自媒体转述', url: U.huz },

    // ── 健身年卡 ──
    { id: 'G10', group: 'gymYear', P: 999,  months: 12, store: 'budget', place: '上海', desc: '社区市民健身中心', year: 2025, src: '新闻', url: U.wy },
    { id: 'G15', group: 'gymYear', P: 6880, months: 12, store: 'commercial', place: '上海', desc: '大型综合健身房', year: 2025, src: '记者暗访报价', url: 'https://m.gmw.cn/toutiao/2025-03/14/content_1303991319.htm', note: '暗访报价，不一定是成交价' },
    { id: 'G19', group: 'gymYear', P: 499,  months: 12, store: 'budget', place: '杭州', desc: '社区百姓健身房', year: 2024, src: '门店价目', url: U.hzBx },
    { id: 'G26', group: 'gymYear', P: 380,  months: 12, store: 'budget', place: '广州', desc: '平价综合运动空间', year: 2026, src: '自媒体转述', url: U.gzSohu },
    { id: 'G28', group: 'gymYear', P: 2388, months: 12, store: 'commercial', place: '深圳', desc: '大型连锁健身房（续费）', year: 2024, src: '投诉平台', url: U.szLmj },
    { id: 'G30', group: 'gymYear', P: 1580, months: 12, store: 'commercial', place: '成都', desc: '大型连锁健身房', year: 2025, src: '新闻', url: U.cd },
    { id: 'G33', group: 'gymYear', P: 1580, months: 12, store: 'commercial', place: '长沙', desc: '游泳健身综合馆', year: 2023, src: '会员口述', url: U.cs },
    { id: 'G46', group: 'gymYear', P: 899,  months: 12, store: 'budget', place: '九江湖口县', desc: '县体育中心健身房', year: 2022, src: '政府公开方案', url: 'https://www.hukou.gov.cn/jytyj/fdzdgknr/wthd_175557/202209/t20220914_5699535.html' },
    { id: 'G49', group: 'gymYear', P: 1990, months: 12, store: 'commercial', place: '济南', desc: '24 小时连锁健身房', year: 2024, src: '门店价格', url: U.jn },
    { id: 'G52', group: 'gymYear', P: 1588, months: 12, store: 'commercial', place: '济南', desc: '24 小时连锁健身房', year: 2024, src: '门店价格', url: U.jn },
    { id: 'G56', group: 'gymYear', P: 700,  months: 12, store: 'budget', place: '湖州', desc: '社区小健身房', year: 2024, src: '自媒体转述', url: U.huz },
    { id: 'G59', group: 'gymYear', P: 365,  months: 12, store: 'budget', place: '温州', desc: '社区百姓健身房', year: 2024, src: '政府公开信息', url: U.wz },

    // ── 健身两年卡 ──
    { id: 'G27', group: 'gymTwoYear', P: 2880, months: 24, store: 'commercial', place: '广州', desc: '大型连锁健身房', year: 2023, src: '消费者口述', url: 'https://epaper.oeeee.com/epaper/G/html/2023-07/07/content_12179.htm' },
    { id: 'G34', group: 'gymTwoYear', P: 1780, months: 24, store: 'commercial', place: '长沙', desc: '游泳健身综合馆', year: 2023, src: '会员口述', url: U.cs },

    // ── 私教课包：比“每节多少钱”= 实付 ÷ 节数 ──
    { id: 'G29', group: 'gymPT', P: 8800,  count: 22, store: 'commercial', place: '深圳', desc: '大型连锁健身房', year: 2024, src: '投诉平台', url: U.szLmj },
    { id: 'G31', group: 'gymPT', P: 11111, count: 22, store: 'commercial', place: '成都', desc: '大型连锁健身房', year: 2025, src: '合同照片', url: U.cd },
    { id: 'G35', group: 'gymPT', P: 5000,  count: 23, store: 'commercial', place: '北京', desc: '健身中心', year: 2026, src: '法院案例', url: 'https://china.cnr.cn/gdgg/20260821/t20260821_527785800.shtml' },
    { id: 'G37', group: 'gymPT', P: 4200,  count: 12, store: 'commercial', place: '北京', desc: '大型连锁健身房', year: 2024, src: '投诉平台', url: 'https://tousu.sina.com.cn/complaint/view/17371150576/' },
    { id: 'G38', group: 'gymPT', P: 4000,  count: 10, store: 'commercial', place: '北京', desc: '健身房', year: 2024, src: '法院案例', url: 'http://society.people.com.cn/n1/2024/1105/c1008-40354571.html' },
    { id: 'G39', group: 'gymPT', P: 4000,  count: 22, store: 'commercial', place: '宣城旌德县', desc: '健身俱乐部', year: 2024, src: '法院案例', url: 'http://ahxczy.ahcourt.gov.cn/article/detail/2024/11/id/8186120.shtml' },
    { id: 'G41', group: 'gymPT', P: 3360,  count: 12, store: 'commercial', place: '常德', desc: '健身游泳场馆', year: 2023, src: '法院案例', url: U.cdCourt },
    { id: 'G43', group: 'gymPT', P: 15000, count: 60, store: 'commercial', place: '未披露', desc: '健身房', year: 2025, src: '消协案例', url: 'https://web.315cc.com.cn/315cc/single/43/56627.html' }
  ];

  // 没收进来的样本和原因（写一页纸、答评委问题时用）
  var excluded = [
    '理发 #5：只写“500 元起充”，没有折扣。',
    '理发 #6：指定发型师的专属造型卡（4 次 1566 元），不是普通剪发。',
    '理发 #7：次数没写。',
    '理发 #16、#17：写的是“充值返利”，不清楚返到哪里，无法折算。',
    '理发 #25：送的是洗发水，数量不明。',
    '理发 #34—#38：综合卡，可用项目没写，不一定能剪发。',
    '理发 #39—#44：续充档，不是第一次办卡的价格。',
    '理发 #45：固定会员价，没有折扣数。',
    '理发 #46、#47：服务项目没披露；#47 还是店员说的“原价”。',
    '理发 #49、#50：没有折扣也没有次数。',
    '健身 #1、#3、#4、#6、#7、#16、#20、#21、#22、#57、#60：单次票、按小时付费、体验价或新人价，不是预付卡。',
    '健身 #11：私教包月，节数没写。',
    '健身 #12—#14：团课储值卡，只有 3 张，不够比。',
    '健身 #23：周卡只有 1 张。',
    '健身 #40：学生暑期卡，不是普通会籍。',
    '健身 #42：私教卡总节数没写。',
    '健身 #44、#45：瑜伽普拉提工作室的小班课和私教，不算健身房私教。',
    '健身 #58：普通次卡只有 1 张，不够比。'
  ];

  return { samples: samples, excluded: excluded };
}));
