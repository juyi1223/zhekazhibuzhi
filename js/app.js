/*
 * 页面逻辑：切屏、表单、结果页、卡包、打卡。
 * 所有计算都交给 CardCalc（js/calc.js），这里只负责读表单和把结果写成文字。
 * “今天”只在这里读一次系统日期，再作为参数传给计算函数。
 */
(function () {
  'use strict';
  var C = window.CardCalc, CFG = window.APP_CONFIG, S = window.CardStore, fmt = C.fmt;
  var M = C.DAYS_PER_MONTH;

  var state = { cat: null, type: null, freqKey: null, tricks: {}, ratings: {}, answers: {}, commuteLabel: null, store: null, lastCompare: null, lastInput: null, lastRes: null, lastScore: null };

  // ───────── 小工具 ─────────
  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s === undefined || s === null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function fill(tpl, ctx) {
    return tpl.replace(/\{(\w+)\}/g, function (m, k) { return ctx[k] !== undefined && ctx[k] !== null ? ctx[k] : m; });
  }
  function todayStr() {
    var d = new Date();
    var mm = d.getMonth() + 1, dd = d.getDate();
    return d.getFullYear() + '-' + (mm < 10 ? '0' : '') + mm + '-' + (dd < 10 ? '0' : '') + dd;
  }
  function n2(x) { return fmt.num(x, 2); }
  function catById(id) { for (var i = 0; i < CFG.categories.length; i++) if (CFG.categories[i].id === id) return CFG.categories[i]; return CFG.categories[0]; }
  function toast(msg) {
    var t = document.createElement('div'); t.className = 'toast'; t.textContent = msg;
    document.body.appendChild(t); setTimeout(function () { t.remove(); }, 1800);
  }
  function el(tag, attrs, html) {
    var e = document.createElement(tag);
    if (attrs) for (var k in attrs) e.setAttribute(k, attrs[k]);
    if (html !== undefined) e.innerHTML = html;
    return e;
  }

  // ───────── 切屏 ─────────
  function show(name) {
    ['cat', 'form', 'result', 'wallet'].forEach(function (s) { $('screen-' + s).hidden = s !== name; });
    var navKey = name === 'wallet' ? 'wallet' : 'cat';
    Array.prototype.forEach.call(document.querySelectorAll('.nav'), function (b) { b.classList.toggle('active', b.getAttribute('data-go') === navKey); });
    if (name === 'wallet') renderWallet();
    window.scrollTo(0, 0);
  }
  document.addEventListener('click', function (e) {
    var t = e.target.closest('[data-go]');
    if (t) show(t.getAttribute('data-go'));
  });

  // ───────── 第 1 屏：类目 ─────────
  function buildCategories() {
    var grid = $('cat-grid');
    // 只显示已上线（live）的类目；其他类目的配置保留，留到决赛
    CFG.categories.filter(function (c) { return c.live; }).forEach(function (cat) {
      var b = el('button', { type: 'button' }, esc(cat.icon + ' ' + cat.name));
      b.addEventListener('click', function () { selectCategory(cat); });
      grid.appendChild(b);
    });
  }
  function selectCategory(cat) {
    var changed = !state.cat || state.cat.id !== cat.id;
    state.cat = cat;
    $('form-cat').textContent = cat.icon + ' ' + cat.name;
    Array.prototype.forEach.call(document.querySelectorAll('.unit-text'), function (s) { s.textContent = cat.unit; });
    buildPriceChips(cat);
    $('store-field').hidden = cat.id !== 'gym';
    if (changed) { setType(cat.type); buildShop(cat); state.store = null; activate($('store-chips'), null); }
    show('form');
  }

  // ───────── 第 2 屏：填卡 ─────────
  function chip(label, onClick) {
    var b = el('button', { type: 'button', 'class': 'chip' }, esc(label));
    b.addEventListener('click', function () { onClick(b); });
    return b;
  }
  function activate(container, btn) {
    Array.prototype.forEach.call(container.querySelectorAll('.chip'), function (x) { x.classList.toggle('active', x === btn); });
  }
  function buildTypeTabs() {
    var box = $('type-tabs');
    Object.keys(CFG.cardTypes).forEach(function (t) {
      var b = chip(CFG.cardTypes[t].name, function () { setType(t); });
      b.setAttribute('data-type', t);
      box.appendChild(b);
    });
  }
  function setType(t) {
    state.type = t;
    Array.prototype.forEach.call($('type-tabs').querySelectorAll('.chip'), function (b) { b.classList.toggle('active', b.getAttribute('data-type') === t); });
    $('type-desc').textContent = CFG.cardTypes[t].desc;
    Array.prototype.forEach.call(document.querySelectorAll('[data-for]'), function (f) { f.hidden = f.getAttribute('data-for') !== t; });
    if (t === 'period') {
      $('validity-label').textContent = '期限（必填）';
      $('validity-hint').textContent = '月卡选 1 个月，季卡 3 个月，年卡 1 年。';
    } else {
      $('validity-label').textContent = '有效期';
      $('validity-hint').textContent = '没有有效期就空着。';
    }
  }
  function buildPriceChips(cat) {
    var box = $('price-quick'), box2 = $('price-quick2');
    box.innerHTML = ''; box2.innerHTML = '';
    cat.prices.forEach(function (p) { box.appendChild(chip(p + ' 元', function () { $('in-u').value = p; markBad('in-u', false); })); });
    if (cat.prices2) {
      box2.appendChild(el('span', { 'class': 'chip-label' }, esc(cat.prices2.label) + '：'));
      cat.prices2.values.forEach(function (p) { box2.appendChild(chip(p + ' 元', function () { $('in-u').value = p; markBad('in-u', false); })); });
    }
    $('price-hint').textContent = CFG.priceHint + '按钮只是输入捷径，不代表行情。';
  }
  function buildValidityChips() {
    var box = $('validity-quick');
    CFG.validityQuick.forEach(function (q) {
      box.appendChild(chip(q.label, function (b) {
        if (q.months % 12 === 0) { $('in-W').value = q.months / 12; $('in-Wunit').value = 'year'; }
        else { $('in-W').value = q.months; $('in-Wunit').value = 'month'; }
        markBad('in-W', false);
      }));
    });
  }
  function buildFreqChips() {
    var box = $('freq-chips');
    CFG.freqs.forEach(function (q) {
      var b = chip(q.label, function (btn) {
        state.freqKey = q.key; $('in-fcustom').value = ''; activate(box, btn);
      });
      b.setAttribute('data-freq', q.key);
      box.appendChild(b);
    });
    $('in-fcustom').addEventListener('input', function () {
      state.freqKey = this.value.trim() === '' ? null : 'custom';
      activate(box, null);
    });
    $('freq-hint').textContent = CFG.freqHint;
  }
  function buildTricks() {
    var box = $('trick-list');
    CFG.tricksBefore.forEach(function (t) {
      var lab = el('label', { 'class': 'trick' });
      var cb = el('input', { type: 'checkbox' });
      cb.addEventListener('change', function () { state.tricks[t.id] = cb.checked; });
      lab.appendChild(cb);
      lab.appendChild(el('span', null, esc(t.icon + ' ' + t.name) + '<small>' + esc(t.quote) + '</small>'));
      box.appendChild(lab);
    });
  }

  // 这家店怎么样：通勤、额外花费、6 行好/不清楚/差
  // 健身：哪类健身房（只用于横向比较）；再点一次 = 取消
  function buildStoreChips() {
    var box = $('store-chips');
    CFG.storeTypes.forEach(function (o) {
      var b = chip(o.label, function (btn) {
        var same = state.store === o.key;
        state.store = same ? null : o.key;
        activate(box, same ? null : btn);
      });
      b.appendChild(el('small', null, esc(o.sub)));
      box.appendChild(b);
    });
  }

  // 通勤：4 个大白话按钮（传代表分钟 + 按钮文字），也可以自己填分钟
  function buildCommuteChips() {
    var box = $('commute-quick');
    CFG.commuteOptions.forEach(function (o) {
      var b = chip(o.label, function (btn) {
        var same = state.commuteLabel === o.label;
        activate(box, same ? null : btn);
        state.commuteLabel = same ? null : o.label;
        $('in-commute').value = same ? '' : o.min;
        markBad('in-commute', false);
      });
      b.appendChild(el('small', null, esc(o.sub)));
      box.appendChild(b);
    });
    $('in-commute').addEventListener('input', function () { state.commuteLabel = null; activate(box, null); });
    $('commute-hint').textContent = CFG.commuteHint;
  }
  function buildShop(cat) {
    state.ratings = {};
    state.answers = {};
    $('extra-hint').textContent = '想想这些：' + CFG.extraHints.all + '、' + (CFG.extraHints[cat.id] || '') + '。只填你自己会花的，加起来写一个数。';
    var list = $('dim-list');
    list.innerHTML = '';
    // 已上线的类目：大白话选择题；再点一次已选的选项 = 取消（跳过）
    var qs = CFG.shopQuestions[cat.id];
    if (qs) {
      qs.forEach(function (q) {
        var row = el('div', { 'class': 'dim q' });
        row.appendChild(el('div', { 'class': 'dim-name' }, esc(q.title)));
        var box = el('div', { 'class': 'chips' });
        q.options.forEach(function (o) {
          box.appendChild(chip(o.label, function (btn) {
            var same = state.answers[q.key] === o.key;
            if (same) delete state.answers[q.key]; else state.answers[q.key] = o.key;
            activate(box, same ? null : btn);
          }));
        });
        row.appendChild(box);
        list.appendChild(row);
      });
      return;
    }
    (CFG.shopDims[cat.id] || []).forEach(function (d) {
      var row = el('div', { 'class': 'dim' });
      row.appendChild(el('div', { 'class': 'dim-name' }, esc(d.name)));
      var box = el('div', { 'class': 'chips' });
      // 选项里不显示分值，免得影响用户判断；分值只在结果页的明细里出现
      [[1, '👍 ' + d.good, 'good'], [0, '不清楚', 'unknown'], [-1, '👎 ' + d.bad, 'bad']].forEach(function (o) {
        var b = chip(o[1], function (btn) { state.ratings[d.key] = o[0]; activate(box, btn); });
        b.classList.add(o[2]);
        if (o[0] === 0) b.classList.add('active');
        box.appendChild(b);
      });
      row.appendChild(box);
      list.appendChild(row);
    });
  }

  var FIELD_INPUT = { P: 'in-P', u: 'in-u', G: 'in-G', d: 'in-d', paidCount: 'in-paid', giftCount: 'in-gift', validityDays: 'in-W', f: 'in-fcustom', commuteMin: 'in-commute', extraPerVisit: 'in-extra' };
  function markBad(id, bad) { var e = $(id); if (e) e.classList.toggle('bad', !!bad); }

  /** 读表单 → calc 的输入。字符串原样交给 calc 校验；只有“折”和单位换算在这里做。 */
  function readForm() {
    var uiErrors = [];
    var input = { type: state.type, P: $('in-P').value, u: $('in-u').value };
    // 频率
    if (state.freqKey && state.freqKey !== 'custom') input.f = C.FREQ_PRESETS[state.freqKey];
    else {
      var raw = $('in-fcustom').value.trim();
      if (raw === '') input.f = '';
      else { var n = Number(raw); input.f = isFinite(n) ? n / 7 : raw; }
    }
    // 有效期（换算成天）
    var wRaw = $('in-W').value.trim(), unit = $('in-Wunit').value;
    if (wRaw === '') input.validityDays = null;
    else {
      var w = Number(wRaw);
      if (!isFinite(w)) input.validityDays = wRaw;   // 交给 calc 报“必须是数字”
      else input.validityDays = unit === 'month' ? C.months(w) : unit === 'year' ? C.years(w) : w;
    }
    if (state.type === 'stored') {
      input.G = $('in-G').value;
      var dRaw = $('in-d').value.trim();
      if (dRaw !== '') {
        var dz = Number(dRaw);
        if (!isFinite(dz) || dz <= 0 || dz > 10) uiErrors.push({ field: 'd', message: '会员折扣填 0～10 之间的数：8 折填 8，85 折填 8.5，不打折空着' });
        else input.d = dz / 10;
      }
    }
    if (state.type === 'count') { input.paidCount = $('in-paid').value; input.giftCount = $('in-gift').value; }
    return { input: input, uiErrors: uiErrors };
  }

  function onCalc() {
    var rf = readForm();
    var res = C.analyzeBefore(rf.input);
    var errors = rf.uiErrors.concat(res.errors);
    var sc = null;
    if (res.ok) {
      sc = C.scoreCard(res.result, {
        commuteMin: $('in-commute').value, extraPerVisit: $('in-extra').value,
        commuteLabel: state.commuteLabel || undefined,
        questions: CFG.shopQuestions[state.cat.id] || [], answers: state.answers,
        dims: CFG.shopQuestions[state.cat.id] ? [] : (CFG.shopDims[state.cat.id] || []), ratings: state.ratings
      });
      errors = errors.concat(sc.errors);
    }
    Object.keys(FIELD_INPUT).forEach(function (f) { markBad(FIELD_INPUT[f], false); });
    var box = $('form-errors');
    if (errors.length) {
      errors.forEach(function (e) { markBad(FIELD_INPUT[e.field], true); });
      box.innerHTML = '<b>还差一点：</b><ul>' + errors.map(function (e) { return '<li>' + esc(e.message) + '</li>'; }).join('') + '</ul>';
      box.hidden = false;
      box.scrollIntoView({ block: 'center' });
      return;
    }
    box.hidden = true;
    state.lastInput = rf.input;
    state.lastRes = res;
    state.lastScore = sc.score;
    state.lastCompare = null;
    if (typeof C.compareCard === 'function' && window.APP_SAMPLES) {
      var cmp = C.compareCard(res.result, window.APP_SAMPLES.samples, { categoryId: state.cat.id, store: state.cat.id === 'gym' ? state.store : null });
      if (cmp && cmp.ok) state.lastCompare = cmp;
    }
    renderResult(res);
    $('save-name').value = state.cat.name + CFG.cardTypes[state.type].name;
    $('save-date').value = todayStr();
    show('result');
  }

  // ───────── 第 3 屏：结果 ─────────
  function freqLabel(f) {
    if (state.freqKey && state.freqKey !== 'custom') {
      for (var i = 0; i < CFG.freqs.length; i++) if (CFG.freqs[i].key === state.freqKey) return CFG.freqs[i].label;
    }
    return fmt.freq(f);
  }

  function buildContext(r) {
    var c = r.input, cat = state.cat;
    return {
      P: fmt.money(c.P), u: fmt.money(c.u), G: c.G !== undefined ? fmt.money(c.G) : '', N: r.N, k: r.k, wasted: r.wasted,
      unitShort: cat.unitShort, unit: cat.unit,
      discount: fmt.discount(r.effectiveDiscount), multiple: fmt.num(r.priceMultiple, 1), trial3: fmt.money(r.trialCost3),
      c2: fmt.money(r.unitCost2), k2: r.k2, loss: fmt.money(r.lossFull), save: fmt.money(r.diffFull),
      paybackTime: fmt.duration(r.paybackDays), endTime: fmt.duration(r.endDays),
      endWord: r.endReason === 'usedUp' ? '用完' : '到期',
      leftover: r.stored ? fmt.money(r.stored.leftover) : '',
      giftTime: r.stored ? fmt.duration(r.stored.giftFullDays) : '',
      gift: c.giftCount, paid: c.paidCount
    };
  }

  function headline(r, ctx) {
    var H = CFG.headlines, key;
    if (r.lightReason === 'zeroFrequency') key = 'zeroFrequency';
    else if (r.light === 'red' && r.leftoverCausesRed) key = 'leftoverRed';
    else if (r.light === 'red') key = 'cannotPayBack';
    else if (r.light === 'yellow') key = 'slowPayBack';
    else key = 'ok';
    var s = fill(H[key], ctx);
    if (r.endDays !== null && r.endDays > 30 * C.DAYS_PER_YEAR) s += '；' + fill(H.longLock, ctx);
    return s;
  }

  function lightWhy(r) {
    var pm = fmt.num(r.paybackDays / M, 1);
    if (r.lightReason === 'zeroFrequency') return '频率是 0，一次都用不上。';
    if (r.lightReason === 'cannotPayBack') return '回本要去 ' + r.paybackCount + ' 次 > 有效期内能用 ' + r.k + ' 次。';
    if (r.lightReason === 'slowPayBack') return '能回本（' + r.paybackCount + ' 次 ≤ ' + r.k + ' 次），但回本线约 ' + pm + ' 个月 > 12 个月。';
    return '能回本（' + r.paybackCount + ' 次 ≤ ' + r.k + ' 次），回本线约 ' + pm + ' 个月 ≤ 12 个月。';
  }

  function debunkText(t, r, ctx) {
    var c = r.input, v;
    switch (t.id) {
      case 'gift':
        if (r.type === 'stored') v = c.G > 0 ? 'storedGift' : 'storedNoGift';
        else if (r.type === 'count' && c.giftCount > 0) v = 'countGift';
        else v = 'other';
        break;
      case 'anchor': v = r.k > 0 ? 'normal' : 'none'; break;
      case 'size': v = r.type === 'period' ? 'period' : (r.wasted > 0 ? 'wasted' : 'normal'); break;
      case 'annual': v = r.k2 > 0 ? 'normal' : 'none'; break;
      default: v = 'normal';
    }
    return fill(t.debunk[v], ctx);
  }

  /** 反推法一句话：“要回本，你至少每周去 X 次（你填的是 Y 次，够/不够）” */
  function minFreqLine(r, ctx) {
    var m = r.minFreq, T = CFG.minFreq, c = r.input;
    if (!m.feasible) {
      if (r.type === 'count') return fill(T.infeasibleCount, Object.assign({}, ctx, { perAll: fmt.money(r.countInfo.pricePerAll) }));
      return fill(T.infeasibleStored, Object.assign({}, ctx, { fullValue: fmt.money(m.fullUseValue), short: fmt.money(c.P - m.fullUseValue) }));
    }
    var shown = fmt.minFreq(m.perDay);
    var yours = fmt.freqIn(c.f, shown.unit);
    var gap;
    if (shown.unit === 'interval' || c.f === 0) gap = m.meets ? T.enough : T.notEnough;
    else {
      var d = Math.round((yours.value - shown.value) * 10) / 10;
      if (m.meets) gap = d > 0 ? fill(T.more, { gap: fmt.num(d, 1) }) : T.enough;
      else gap = d < 0 ? fill(T.less, { gap: fmt.num(-d, 1) }) : T.notEnough;
    }
    var s = fill(T.line, {
      prefix: m.horizonSource === 'expiry' ? T.prefixExpiry : T.prefixOneYear,
      min: shown.text, yours: yours.text, gap: gap
    });
    if (m.tooHigh) s += T.tooHigh;
    return s;
  }
  function minFreqHtml(r, ctx) {
    return '<b>' + esc(minFreqLine(r, ctx)) + '</b><br><span class="hint">' + esc(CFG.minFreq.note) + '</span>';
  }

  function step(title, formula, result) {
    return '<li><b>' + esc(title) + '</b>' + (formula ? '<span class="f">' + esc(formula) + '</span>' : '：') + (result ? esc(result) : '') + '</li>';
  }

  function processSteps(r) {
    var c = r.input, cat = state.cat, s = [], us = cat.unitShort;
    var gap = c.f > 0 ? 1 / c.f : null;   // 平均每隔几天去一次
    s.push(step('频率 f', freqLabel(c.f) + ' = 每周 ' + n2(c.f * 7) + ' 次 = 每天 ' + fmt.num(c.f, 4) + ' 次' + (gap ? '，即平均每 ' + n2(gap) + ' 天去一次' : ''), '（内部按天算；1 个月 = 30.44 天，1 年 = 12 个月）'));
    if (r.type === 'stored') {
      s.push(step('每次从卡里扣', '平时单次价 × 折扣 = ' + n2(c.u) + ' × ' + n2(c.d), '= ' + n2(r.stored.charge) + ' 元'));
      s.push(step('卡里总额度', '实付 + 赠送 = ' + n2(c.P) + ' + ' + n2(c.G), '= ' + n2(c.P + c.G) + ' 元'));
      s.push(step('能扣几次 N（向下取整）', '⌊总额度 ÷ 每次扣款⌋ = ⌊' + n2(c.P + c.G) + ' ÷ ' + n2(r.stored.charge) + '⌋ = ⌊' + n2(r.stored.Nraw) + '⌋',
        '= ' + r.N + ' 次；最后剩 ' + n2(r.stored.leftover) + ' 元，不够扣一次（单独列出，不算进次数）'));
    } else if (r.type === 'count') {
      s.push(step('卡上总次数 N', '付费 + 同项目赠送 = ' + c.paidCount + ' + ' + c.giftCount, '= ' + r.N + ' ' + us));
      s.push(step('卡面单价', '实付 ÷ 付费次数 = ' + n2(c.P) + ' ÷ ' + c.paidCount, '= ' + n2(r.countInfo.pricePerPaid) + ' 元（全部用完、连赠送一起摊是 ' + n2(r.countInfo.pricePerAll) + ' 元）'));
    } else {
      s.push(step('卡上总次数 N', '期限卡不限次', 'N = 不限'));
    }
    if (r.W !== null) {
      s.push(step('有效期 W', '', n2(r.W) + ' 天 ≈ ' + fmt.monthsNum(r.W) + ' 个月'));
      s.push(step('有效期内按你的频率能去（向下取整）', '⌊f × W⌋ = ⌊' + fmt.num(c.f, 4) + ' × ' + n2(r.W) + '⌋ = ⌊' + n2(c.f * r.W) + '⌋', '= ' + r.capByTime + ' 次'));
    } else {
      s.push(step('有效期 W', '', '没有有效期，时间上不封顶'));
    }
    var lim = r.limitedBy === 'count' ? '（次数先用完）' : r.limitedBy === 'time' ? '（有效期先到）' : '（一次都不去）';
    s.push(step('有效期内可用次数 k', 'min(N, 有效期内能去的次数) = min(' + (r.N === null ? '不限' : r.N) + ', ' + (r.capByTime === null ? '不限' : r.capByTime) + ')', '= ' + r.k + ' ' + us + ' ' + lim));
    if (r.wasted !== null) s.push(step('白白作废', 'N − k = ' + r.N + ' − ' + r.k, '= ' + r.wasted + ' ' + us));
    if (r.k > 0) {
      s.push(step('真实单次成本', '实付 ÷ k = ' + n2(c.P) + ' ÷ ' + r.k, '= ' + n2(r.unitCost) + ' 元'));
      s.push(step('相当于平时价的几折', '单次成本 ÷ 平时单次价 = ' + n2(r.unitCost) + ' ÷ ' + n2(c.u), '= ' + fmt.num(r.effectiveDiscount, 3) + ' → ' + fmt.discount(r.effectiveDiscount)));
    } else {
      s.push(step('真实单次成本', 'k = 0', '一次都用不上，没有单次成本'));
    }
    s.push(step('回本次数（向上取整）', '⌈实付 ÷ 平时单次价⌉ = ⌈' + n2(c.P) + ' ÷ ' + n2(c.u) + '⌉ = ⌈' + n2(c.P / c.u) + '⌉', '= ' + r.paybackCount + ' 次'));
    if (r.paybackDays !== null) {
      s.push(step('回本线', '回本次数 ÷ f = 回本次数 × 每次间隔 = ' + r.paybackCount + ' × ' + n2(gap) + ' 天', '= ' + n2(r.paybackDays) + ' 天 ≈ ' + fmt.monthsNum(r.paybackDays) + ' 个月（' + fmt.duration(r.paybackDays) + '）'));
    } else {
      s.push(step('回本线', '频率为 0', '永远到不了'));
    }
    s.push(step('能否回本', '回本次数 ' + r.paybackCount + (r.canPayBack ? ' ≤ ' : ' > ') + 'k ' + r.k, r.canPayBack ? '能回本' : '回不了本'));
    var m = r.minFreq, shown = fmt.minFreq(m.perDay);
    s.push(step('反推：回本期限 H', m.horizonSource === 'expiry' ? '有有效期，H = W' : '没有有效期，按“一年内回本”算，H = 12 个月',
      '= ' + n2(m.horizonDays) + ' 天'));
    s.push(step('反推：最低回本频率 f_min（不用你估计的频率）', '回本次数 ÷ H = ' + r.paybackCount + ' ÷ ' + n2(m.horizonDays) + ' = 每天 ' + fmt.num(m.perDay, 4) +
      ' 次 = 每周 ' + n2(m.perWeek) + ' 次 = 每月 ' + n2(m.perMonth) + ' 次', '→ 至少' + shown.text + '（“至少”向上取 1 位小数）' + (m.tooHigh ? '；每天不止 1 次，现实中基本做不到' : '')));
    if (r.N !== null) {
      s.push(step('反推：卡上额度够不够回本', '回本次数 ' + r.paybackCount + (m.feasible ? ' ≤ ' : ' > ') + 'N ' + r.N + '；全部用完按平时价值 ' + n2(c.u) + ' × ' + r.N + ' = ' + n2(m.fullUseValue) + ' 元',
        m.feasible ? '够' : '不够：频率再高也回不了本'));
    }
    s.push(step('反推：你填的频率做不做得到', '⌊f × H⌋ = ⌊' + fmt.num(c.f, 4) + ' × ' + n2(m.horizonDays) + '⌋ = ' + (c.f > 0 ? C.floorSafe(c.f * m.horizonDays) : 0) + ' 次，对比回本次数 ' + r.paybackCount,
      m.meets ? '做得到' : '做不到' + (m.feasible ? '' : '（额度不够）')));
    s.push(step('全程对比（正数省，负数多花）', '平时单次价 × k − 实付 = ' + n2(c.u) + ' × ' + r.k + ' − ' + n2(c.P), '= ' + n2(r.diffFull) + ' 元'));
    if (r.type === 'period') {
      s.push(step('到期', '期限卡到期 = W', n2(r.endDays) + ' 天（' + fmt.duration(r.endDays) + '）'));
    } else if (r.endReason === 'never') {
      s.push(step('用完 / 到期', '不去、又没有有效期', '永远用不完'));
    } else {
      var useUp = c.f > 0 ? r.N + ' × ' + n2(gap) + ' = ' + n2(r.N / c.f) + ' 天' : '永远';
      s.push(step('用完 / 到期（取先到的）', '用完要 N ÷ f = ' + useUp + '；到期 = ' + (r.W === null ? '无' : n2(r.W) + ' 天'),
        '= ' + n2(r.endDays) + ' 天（' + fmt.duration(r.endDays) + '，' + (r.endReason === 'usedUp' ? '先用完' : '先到期') + '）'));
    }
    s.push(step('只坚持前两个月：能去几次', '两个月 = 60.88 天；min(k, ⌊f × 60.88⌋) = min(' + r.k + ', ' + (c.f > 0 ? C.floorSafe(c.f * C.TWO_MONTHS_DAYS) : 0) + ')', '= ' + r.k2 + ' 次'));
    s.push(step('只坚持前两个月：单次成本', r.k2 > 0 ? '实付 ÷ k₂ = ' + n2(c.P) + ' ÷ ' + r.k2 : 'k₂ = 0', r.k2 > 0 ? '= ' + n2(r.unitCost2) + ' 元' : '一次都去不了'));
    s.push(step('只坚持前两个月：对比', '平时单次价 × k₂ − 实付 = ' + n2(c.u) + ' × ' + r.k2 + ' − ' + n2(c.P), '= ' + n2(r.diff2) + ' 元'));
    if (r.stored && c.G > 0) {
      s.push(step('赠送什么时候真正到手', '假设先扣本金、后扣赠送：⌊实付 ÷ 每次扣款⌋ + 1 = ⌊' + n2(c.P) + ' ÷ ' + n2(r.stored.charge) + '⌋ + 1',
        '= 第 ' + r.stored.giftStartVisit + ' 次起才用到送的钱；去满 N = ' + r.N + ' 次' + (r.stored.giftFullDays !== null ? '（约 ' + fmt.duration(r.stored.giftFullDays) + '）' : '') + '才全部到手；按你的频率，能用到的赠送 = ' + n2(r.stored.giftUsable) + ' 元'));
    }
    if (r.stored && r.stored.expiredBalance > 0) {
      s.push(step('到期时卡里还剩', '总额度 − k × 每次扣款', '= ' + n2(r.stored.expiredBalance) + ' 元（到期作废，含赠送部分）'));
    }
    var L = CFG.lights[r.light];
    s.push(step('结论灯', L.emoji + ' ' + L.name + '：' + L.rule, lightWhy(r)));
    return '<ol class="steps">' + s.join('') + '</ol>';
  }

  function signed(p) { return p > 0 ? '+' + p : p < 0 ? '−' + (-p) : '0'; }
  function hoursText(min) {
    if (min < 60) return fmt.num(min, 0) + ' 分钟';
    return fmt.num(min / 60, 0) + ' 小时';
  }
  function equivLines(s, r) {
    var E = CFG.equivalents, out = [];
    if (r.diffFull !== null && r.diffFull !== undefined && r.k > 0) {
      var d = r.diffFull, e = d < 0 ? E.loss : E.save, n = Math.floor(Math.abs(d) / e.price);
      if (n >= 1) out.push(fill(e.tpl, { money: '<b>' + esc(fmt.money(Math.abs(d))) + '</b>', n: '<b>' + n + '</b>' }));
    }
    if (s.roadMinutesTotal !== null && r.k > 0) {
      var ep = Math.floor(s.roadMinutesTotal / E.road.minutes);
      var txt = fill(E.road.tpl, { hours: '<b>' + esc(hoursText(s.roadMinutesTotal)) + '</b>', n: '<b>' + ep + '</b>' });
      out.push(ep >= 1 ? txt : '用完这张卡，路上来回一共 <b>' + esc(hoursText(s.roadMinutesTotal)) + '</b>');
    }
    if (s.realCost !== null) out.push('每次真实花费 <b>' + esc(fmt.money(s.realCost)) + ' 元</b>（卡钱 ' + esc(fmt.money(r.unitCost)) + ' + 额外 ' + esc(fmt.money(s.extraPerVisit)) + '）');
    return out;
  }
  function quipLines(s) {
    var Q = CFG.quips, out = [];
    if (s.items.some(function (it) { return it.key === 'longCard'; })) out.push(Q.longCard);
    if (s.commuteMin !== null && s.commuteMin > 40) out.push(Q.far);
    if (s.extraRatio !== null && s.extraRatio > 0.5) out.push(Q.extraHalf);
    if (s.commuteMin !== null && s.commuteMin <= 10) out.push(Q.near);
    var pool = Q[state.cat.id];
    if (pool && pool.length) out.push(pool[Math.floor(Math.random() * pool.length)]);
    return out.slice(0, 2);
  }
  function scoreHtml(s, r) {
    if (!s) return '';
    var T = CFG.scoreTiers[s.tier] || { emoji: '', name: s.tier, line: '' };
    var h = '<div class="score ' + esc(s.tier) + '"><div class="s-top"><span class="s-emoji">' + T.emoji + '</span><span class="s-tier">' + esc(T.name) + '</span><span class="s-num">' + esc(signed(s.total)) + ' 分</span></div>' +
      '<div class="s-line">' + esc(T.line) + '</div>';
    var q = quipLines(s);
    if (q.length) h += '<ul class="quips">' + q.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>';
    h += '</div>';
    var lines = equivLines(s, r);
    if (lines.length) h += '<div class="box equiv">' + lines.map(function (x) { return '<p>' + x + '</p>'; }).join('') + '</div>';
    h += '<details><summary>分数怎么来的</summary><ul class="items">' + s.items.map(function (it) {
      return '<li><span class="pts ' + (it.points > 0 ? 'pos' : it.points < 0 ? 'neg' : '') + '">' + esc(signed(it.points)) + '</span><span>' + esc(it.label) + '</span></li>';
    }).join('') + '<li><span class="pts">=</span><span><b>' + esc(signed(s.raw)) + '</b>' + (s.capped ? '，回不了本，封顶 ' + esc(signed(s.total)) : '') + '</span></li></ul>';
    if (s.capped) h += '<p class="hint">' + esc(CFG.scoreCapNote) + '</p>';
    if (!s.items.some(function (it) { return it.group !== 'money'; })) h += '<p class="hint">“这家店怎么样”一项都没填，分数只看钱。点“改一改数字”回去填几项，分数更像你的真实处境。</p>';
    h += '<p class="hint">' + esc(CFG.scoreNote) + '</p><p class="hint">分数档：' +
      CFG.tierOrder.map(function (k) { var t = CFG.scoreTiers[k]; return t.emoji + t.name + ' ' + t.range; }).join('；') + '</p></details>';
    return h;
  }

  // ───────── 横向比较：和同类真实卡比价格 ─────────
  function metricText(kind, group, x) {
    if (kind === 'discount') return '相当于 ' + fmt.num(x * 10, 2) + ' 折';
    if (kind === 'perMonth') return '折合每月 ' + fmt.money(x) + ' 元';
    if (kind === 'perVisit') return (group === 'gymPT' ? '每节 ' : '每次 ') + fmt.money(x) + ' 元';
    return fmt.money(x) + ' 元';
  }
  function sampleLine(it, kind, group) {
    var extra = '';
    if (group === 'hairStored') extra = '（充 ' + fmt.money(it.P) + (it.G ? ' 送 ' + fmt.money(it.G) : '') + (it.d && it.d < 1 ? ' 打 ' + fmt.num(it.d * 10, 2) + ' 折' : '') + '）';
    else if (it.count) extra = '（' + fmt.money(it.P) + ' 元 ' + it.count + (group === 'gymPT' ? ' 节' : ' 次') + '）';
    else if (kind === 'perMonth') extra = '（' + fmt.money(it.P) + ' 元 ' + it.months + ' 个月）';
    return '<b>' + esc(metricText(kind, group, it.metric)) + '</b>' + esc(extra) + ' · ' + esc(it.place + ' · ' + it.desc + ' · ' + it.year) +
      (it.note ? ' <small>' + esc(it.note) + '</small>' : '') +
      ' <a href="' + esc(it.url) + '" target="_blank" rel="noopener noreferrer">原文</a>';
  }
  function compareHtml(c) {
    if (!c) return '';
    var h = '<div class="box compare"><h3>和真实的卡比一比</h3>';
    if (!c.available) return h + '<p class="hint">' + esc(c.reason || '还没有同类样本') + '</p></div>';
    var V = CFG.compareVerdicts[c.verdict] || { emoji: '', name: c.verdict, line: '' };
    var groupName = CFG.compareGroups[c.group] || '同类卡';
    h += '<div class="verdict ' + esc(c.verdict) + '"><span class="v-emoji">' + V.emoji + '</span><span class="v-name">' + esc(V.name) + '</span><span class="v-line">' + esc(V.line) + '</span></div>';
    h += '<p>你这张卡 <b>' + esc(metricText(c.metricKind, c.group, c.mine)) + '</b>。和 ' + c.n + ' 张真实的' + esc(groupName) + '比：比 <b>' + c.cheaperCount + '</b> 张便宜，比 <b>' + c.pricierCount + '</b> 张贵' +
      (c.equalCount ? '，' + c.equalCount + ' 张一样' : '') + '。</p>';
    var notes = [];
    if (c.filteredByStore) notes.push('只和同类健身房比（' + (state.store === 'budget' ? '平价社区' : '商业') + '）。');
    if (c.storeFallback) notes.push('同类健身房的样本不够 4 张，改成和全部样本比。');
    if (c.few) notes.push('样本少于 5 张，仅供参考。');
    if (notes.length) h += '<p class="hint">' + esc(notes.join('')) + '</p>';
    // 位置条：按排名等距排开（不按金额比例，免得一张特别贵的把其他点挤在一起）
    var pts = c.items.map(function (it) { return { m: it.metric, me: false }; });
    var ins = 0; while (ins < pts.length && pts[ins].m < c.mine) ins++;
    var eq = ins; while (eq < pts.length && pts[eq].m === c.mine) eq++;
    pts.splice(Math.floor((ins + eq) / 2), 0, { m: c.mine, me: true });
    var N = pts.length;
    h += '<div class="strip"><div class="track">' + pts.map(function (p, i) {
      var left = N === 1 ? 50 : (i / (N - 1)) * 100;
      return '<span class="dot' + (p.me ? ' me' : '') + '" style="left:' + left.toFixed(2) + '%"' + (p.me ? ' title="你这张"' : '') + '></span>';
    }).join('') + '</div><div class="ends"><span>便宜 ' + esc(metricText(c.metricKind, c.group, c.min)) + '</span><span>贵 ' + esc(metricText(c.metricKind, c.group, c.max)) + '</span></div></div>';
    h += '<p class="hint">红点是你这张卡，灰点是真实样本，从便宜排到贵。</p>';
    h += '<p><b>和你最接近的几张：</b></p><ul class="samples">' + c.nearest.map(function (it) { return '<li>' + sampleLine(it, c.metricKind, c.group) + '</li>'; }).join('') + '</ul>';
    h += '<details><summary>全部 ' + c.n + ' 张，从便宜到贵</summary><ul class="samples">' + c.items.map(function (it) { return '<li>' + sampleLine(it, c.metricKind, c.group) + '</li>'; }).join('') + '</ul></details>';
    h += '<p class="hint">' + esc(CFG.compareNote) + '</p></div>';
    return h;
  }

  function renderResult(res) {
    var r = res.result, c = r.input, ctx = buildContext(r), cat = state.cat, us = cat.unitShort;
    var L = CFG.lights[r.light];
    var h = [];
    h.push('<p class="hint">' + esc(cat.icon + ' ' + cat.name + ' · ' + CFG.cardTypes[r.type].name + ' · 实付 ' + fmt.money(c.P) + ' 元 · 平时 ' + fmt.money(c.u) + ' 元/' + us + ' · ' + freqLabel(c.f)) + '</p>');
    h.push(scoreHtml(state.lastScore, r));
    h.push(compareHtml(state.lastCompare));
    h.push('<div class="light ' + r.light + '">' + L.emoji + ' ' + esc(L.name) + '<span class="why">' + esc(lightWhy(r)) + '</span></div>');
    h.push('<p class="headline">' + esc(headline(r, ctx)) + '</p>');

    // 三个关键数字
    var k1 = r.unitCost !== null ? fmt.money(r.unitCost) + ' 元' : '用不上';
    var k1s = r.unitCost !== null ? '平时 ' + fmt.money(c.u) + ' 元，相当于 ' + fmt.discount(r.effectiveDiscount) : '有效期内一次都去不了';
    var k2v = r.canPayBack ? fmt.duration(r.paybackDays) : '回不了本';
    var k2s = r.canPayBack ? '去满 ' + r.paybackCount + ' ' + us + '才不亏' : '要去 ' + r.paybackCount + ' ' + us + '，只能去 ' + r.k + ' ' + us;
    var k3l = r.type === 'period' ? '到期' : r.endReason === 'usedUp' ? '用完要' : r.endReason === 'expired' ? '到期' : '用完要';
    var k3v = r.endReason === 'never' ? '永远' : fmt.duration(r.endDays);
    var k3s = '';
    if (r.type === 'stored' && r.stored.leftover > 0 && r.limitedBy === 'count') k3s = '最后剩 ' + fmt.money(r.stored.leftover) + ' 元不够' + cat.unit;
    else if (r.type === 'stored' && r.stored.expiredBalance > 0) k3s = '到期还剩 ' + fmt.money(r.stored.expiredBalance) + ' 元作废';
    else if (r.wasted > 0) k3s = '作废 ' + r.wasted + ' ' + us;
    else k3s = '期间能去 ' + r.k + ' ' + us;
    h.push('<div class="keys">' +
      '<div><div class="k-label">真实单次成本</div><div class="k-value">' + esc(k1) + '</div><div class="k-sub">' + esc(k1s) + '</div></div>' +
      '<div><div class="k-label">回本线</div><div class="k-value">' + esc(k2v) + '</div><div class="k-sub">' + esc(k2s) + '</div></div>' +
      '<div><div class="k-label">' + esc(k3l) + '</div><div class="k-value">' + esc(k3v) + '</div><div class="k-sub">' + esc(k3s) + '</div></div>' +
      '</div>');

    // 反推法：要回本至少多久去一次
    h.push('<div class="box minfreq">' + minFreqHtml(r, ctx) + '</div>');

    // 两种情景
    function diffText(d) { return d >= 0 ? '比按次付省 ' + fmt.money(d) + ' 元' : '比按次付多花 ' + fmt.money(-d) + ' 元'; }
    h.push('<h3>两种情景</h3><div class="scen">' +
      '<div><b>按你的频率坚持到底</b>去 ' + r.k + ' ' + us + (r.unitCost !== null ? '，每次 ' + fmt.money(r.unitCost) + ' 元' : '') + '<br>' + diffText(r.diffFull) + '</div>' +
      '<div><b>只坚持前两个月</b>去 ' + r.k2 + ' ' + us + (r.unitCost2 !== null ? '，每次 ' + fmt.money(r.unitCost2) + ' 元' : '') + '<br>' + diffText(r.diff2) + '</div>' +
      '</div>');

    // 储值卡补充
    if (r.type === 'stored') {
      var extra = [];
      if (c.G > 0) {
        extra.push('送的 ' + fmt.money(c.G) + ' 元：从第 ' + r.stored.giftStartVisit + ' 次起才开始用到，去满 ' + r.N + ' 次（约 ' + fmt.duration(r.stored.giftFullDays) + '）才全部到手' +
          (r.stored.giftFullWithinValidity ? '。' : '；按你的频率有效期内只能用到 ' + fmt.money(r.stored.giftUsable) + ' 元。'));
      }
      if (r.stored.leftover > 0) extra.push('用满 ' + r.N + ' 次后卡里剩 ' + fmt.money(r.stored.leftover) + ' 元，不够' + cat.unit + '：通常要再充值或换便宜项目才用得掉。');
      if (r.leftoverCausesRed) extra.push('红灯里“多花”的钱正是这笔尾差；如果你会再充值或拿它抵别的项目，就不算亏，但钱会继续押在店里。');
      if (extra.length) h.push('<div class="box">' + extra.map(function (x) { return '<p>' + esc(x) + '</p>'; }).join('') + '</div>');
    }

    // 警告
    var warns = res.warnings.filter(function (w) { return w.code !== 'zeroFrequency'; });
    if (warns.length) h.push('<div class="warn">' + warns.map(function (w) { return '⚠️ ' + esc(w.message); }).join('<br>') + '</div>');

    // 话术拆穿
    var picked = CFG.tricksBefore.filter(function (t) { return state.tricks[t.id]; });
    if (picked.length) {
      h.push('<h3>商家说的话，用你的数字拆一下</h3>');
      picked.forEach(function (t) {
        h.push('<div class="debunk"><b>' + esc(t.icon + ' ' + t.name) + '</b><small>' + esc(t.quote + ' —— ' + t.distort) + '</small>' + esc(debunkText(t, r, ctx)) + '</div>');
      });
    }

    // 计算过程（默认展开）
    h.push('<details open><summary>完整计算过程</summary>' + processSteps(r) + '</details>');

    // 结论灯规则
    h.push('<details open><summary>结论灯规则</summary><ul>' +
      ['red', 'yellow', 'green'].map(function (k) { var x = CFG.lights[k]; return '<li>' + x.emoji + ' ' + esc(x.name + '：' + x.rule) + '</li>'; }).join('') +
      '</ul><p class="hint">' + esc(CFG.lightNote) + '</p></details>');

    // 理性提示
    h.push('<div class="tips"><b>理性提示</b><ul>' + CFG.tips.map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') + '</ul>' + esc(CFG.disclaimer) + '</div>');
    $('result-body').innerHTML = h.join('');
  }

  function onSave() {
    var name = $('save-name').value.trim() || state.cat.name;
    var date = $('save-date').value;
    if (C.parseDate(date) === null) { toast('办卡日期不对'); return; }
    if (C.parseDate(date) > C.parseDate(todayStr())) { toast('办卡日期不能晚于今天'); return; }
    var inp = state.lastRes.result.input;
    var card = {
      name: name, categoryId: state.cat.id, startDate: date, createdAt: todayStr(), checkins: [],
      freqLabel: freqLabel(inp.f),
      input: { type: inp.type, P: inp.P, u: inp.u, f: inp.f, G: inp.G, d: inp.d, paidCount: inp.paidCount, giftCount: inp.giftCount, validityDays: inp.validityDays }
    };
    S.addCard(card);
    toast('已存进卡包');
    show('wallet');
  }

  // ───────── 卡包 ─────────
  function afterOf(card, today) {
    return C.analyzeAfter(Object.assign({}, card.input, { startDate: card.startDate }), card.checkins, today);
  }

  function kv(rows) {
    return '<table class="kv">' + rows.filter(Boolean).map(function (r) { return '<tr><td>' + esc(r[0]) + '</td><td>' + esc(r[1]) + '</td></tr>'; }).join('') + '</table>';
  }

  function afterDetails(card, r, cat) {
    var c = r.input, us = cat.unitShort, rows = [];
    rows.push(['办卡日期', r.startDate + '，已过 ' + r.elapsedDays + ' 天（' + fmt.duration(r.elapsedDays) + '）']);
    rows.push(['卡', CFG.cardTypes[c.type].name + '：实付 ' + fmt.money(c.P) + ' 元' + (c.type === 'stored' && c.G > 0 ? '，赠送 ' + fmt.money(c.G) + ' 元' : '') +
      (c.type === 'stored' && c.d < 1 ? '，' + fmt.discount(c.d) : '') + (c.type === 'count' ? '，' + c.paidCount + ' + 赠 ' + c.giftCount + ' ' + us : '') +
      '；平时 ' + fmt.money(c.u) + ' 元/' + us]);
    rows.push(['已用', r.usedCount + ' ' + us + (r.firstVisit ? '（' + r.firstVisit + ' ～ ' + r.lastVisit + '）' : '')]);
    rows.push(['已用价值', (c.type === 'stored' ? '已扣 ' + n2(r.spent) + ' 元 ÷ 折扣 ' + n2(c.d) : r.usedCount + ' × ' + n2(c.u)) + ' = ' + n2(r.usedValue) + ' 元']);
    rows.push(['回本进度', '已用价值 ÷ 实付 = ' + n2(r.usedValue) + ' ÷ ' + n2(c.P) + ' = ' + fmt.percent(r.paybackRatio) + (r.paidBack ? '，已回本' : '，再去 ' + r.paybackVisitsLeft + ' ' + us + '回本')]);
    rows.push(['累计真实单次成本', r.cumulativeUnitCost === null ? '还没去过' : '实付 ÷ 已用次数 = ' + n2(c.P) + ' ÷ ' + r.usedCount + ' = ' + n2(r.cumulativeUnitCost) + ' 元/' + us]);
    if (c.type === 'stored') rows.push(['卡里余额', n2(r.balance) + ' 元（本金和赠送混在一起），按每次 ' + n2(c.u * c.d) + ' 元还能用 ' + r.remainingVisits + ' 次']);
    if (c.type === 'count') rows.push(['剩余次数', r.remainingVisits + ' / ' + r.totalCount + ' ' + us]);
    if (c.type === 'period') rows.push(['剩余次数', '不限次']);
    rows.push(['剩余天数', r.remainingDays === null ? '没有有效期' : n2(r.remainingDays) + ' 天（' + fmt.duration(r.remainingDays) + '，最后一天 ' + r.expiryDate + '）']);
    var lockF = c.type === 'stored' ? '实付 × 余额 ÷ 总额度 = ' + n2(c.P) + ' × ' + n2(r.balance) + ' ÷ ' + n2(r.totalBalance)
      : c.type === 'count' ? '实付 × 剩余次数 ÷ 总次数 = ' + n2(c.P) + ' × ' + r.remainingVisits + ' ÷ ' + r.totalCount
        : '实付 × 剩余天数 ÷ 总天数 = ' + n2(c.P) + ' × ' + n2(r.remainingDays) + ' ÷ ' + n2(c.validityDays);
    rows.push(['押在店里的实付本金（估算）', r.expired ? '已到期：0 元；作废的本金约 ' + n2(r.expiredLoss) + ' 元' : lockF + ' = ' + n2(r.locked) + ' 元']);
    rows.push(['实际频率', r.actualFreq === null ? '还没有数据' : fmt.freq(r.actualFreq) + '（' + r.usedCount + ' 次 ÷ ' + n2(r.activeDays) + ' 天）' + (r.freqReliable ? '' : '；数据不足 2 周，仅供参考')]);
    rows.push(['估计 vs 实际', '办卡时估计 ' + (card.freqLabel || fmt.freq(r.estimatedFreq)) +
      (r.freqReliable && r.freqRatio !== null ? '，实际是估计的 ' + fmt.percent(r.freqRatio) : '，满 2 周后再比较') +
      '；按估计到今天应去 ' + fmt.num(r.expectedByNow, 1) + ' 次，实际 ' + r.usedCount + ' 次']);
    var src = r.projSource === 'actual' ? '按实际频率' : '数据不足，先按估计频率';
    if (r.visitsBeforeExpiry !== null) rows.push(['到期前还能去', src + '：' + r.visitsBeforeExpiry + ' ' + us]);
    if (r.daysToUseUp !== null) rows.push(['还要多久用完', src + '：约 ' + fmt.duration(r.daysToUseUp)]);
    rows.push(['能不能回本', r.paidBack ? '已回本' : !r.canStillPayBack ? '剩下的额度已经不够回本' : (r.willPayBack ? src + '能回本，大约还要 ' + fmt.duration(r.daysToPayBack) : (r.remainingDays !== null ? src + '到期前回不了本' : src + '（频率为 0）永远回不了本'))]);
    if (r.perWeekToPayBack !== null) {
      rows.push([r.payBackHorizon === 'expiry' ? '要在到期前回本' : '想在办卡一年内回本',
        '还差 ' + r.paybackVisitsLeft + ' ' + us + '，剩下 ' + fmt.duration(r.payBackDaysLeft) + '里每周得去 ' + fmt.num(r.perWeekToPayBack, 1) + ' 次' +
        (r.payBackTooHigh ? '（每天去都不够，基本做不到）' : '')]);
    } else if (!r.paidBack && r.payBackHorizon === 'oneYearFromStart' && r.payBackDaysLeft === 0 && r.canStillPayBack) {
      rows.push(['想在办卡一年内回本', '已经办卡满一年，没能在一年内回本']);
    }
    if (r.perWeekToUseUp !== null) rows.push(['要用完', '剩下 ' + fmt.duration(r.remainingDays) + '里每周得去 ' + fmt.num(r.perWeekToUseUp, 1) + ' 次']);
    return kv(rows);
  }

  function renderWallet() {
    $('wallet-note').textContent = CFG.walletNote;
    var today = todayStr();
    var data = S.load();
    var list = $('wallet-list');
    list.innerHTML = '';
    var totalLocked = 0;
    if (!data.cards.length) list.innerHTML = '<p class="hint">卡包是空的。算完账点“存进卡包”，或者先加一张演示卡看看。</p>';
    data.cards.forEach(function (card) {
      var cat = catById(card.categoryId);
      var res = afterOf(card, today);
      var box = el('div', { 'class': 'wcard' });
      if (!res.ok) {
        box.innerHTML = '<h3>' + esc(cat.icon + ' ' + card.name) + '</h3><div class="errors">' + res.errors.map(function (e) { return esc(e.message); }).join('<br>') + '</div>';
        box.appendChild(deleteBtn(card));
        list.appendChild(box);
        return;
      }
      var r = res.result;
      totalLocked += r.locked;
      var pct = Math.min(100, Math.round(r.paybackRatio * 100));
      var html = '<h3>' + esc(cat.icon + ' ' + card.name) + ' <small>' + esc(CFG.cardTypes[card.input.type].name) + '</small></h3>' +
        '<div class="big">' + (r.expired ? '已到期，作废约 ' + fmt.money(r.expiredLoss) + ' 元' : '押在店里约 ' + fmt.money(r.locked) + ' 元') + '</div>' +
        '<progress max="100" value="' + pct + '"></progress>' +
        '<div>回本 ' + fmt.percent(r.paybackRatio) + (r.paidBack ? '，已回本 ✓' : '，再去 ' + r.paybackVisitsLeft + ' ' + cat.unitShort) +
        (r.remainingDays !== null && !r.expired ? '；还剩 ' + fmt.duration(r.remainingDays) : '') + '</div>';
      box.innerHTML = html;

      // 打卡行
      var row = el('div', { 'class': 'row' });
      var dIn = el('input', { type: 'date', value: today, 'class': 'short', style: 'width:auto' });
      row.appendChild(dIn);
      var cIn = null;
      if (card.input.type === 'stored') {
        cIn = el('input', { inputmode: 'decimal', 'class': 'short', placeholder: '扣 ' + fmt.money(card.input.u * card.input.d) });
        row.appendChild(cIn);
      }
      var go = el('button', { type: 'button' }, '✅ 去了，打卡');
      go.addEventListener('click', function () {
        var date = dIn.value;
        if (C.parseDate(date) === null) { toast('日期不对'); return; }
        var entry = { date: date };
        if (cIn && cIn.value.trim() !== '') {
          var v = Number(cIn.value.trim());
          if (!isFinite(v) || v <= 0) { toast('扣款要填正数'); return; }
          entry.charge = v;
        }
        S.updateCard(card.id, function (cd) { cd.checkins.push(entry); });
        toast('已打卡 ' + date);
        renderWallet();
      });
      row.appendChild(go);
      box.appendChild(row);
      if (cIn) box.appendChild(el('p', { 'class': 'hint' }, '储值卡可填本次实际扣款；空着按“平时单次价 × 折扣”扣。'));

      if (res.warnings.length) box.appendChild(el('div', { 'class': 'warn' }, res.warnings.map(function (w) { return '⚠️ ' + esc(w.message); }).join('<br>')));

      var det = el('details', { open: '' }, '<summary>全部结果</summary>' + afterDetails(card, r, cat));
      box.appendChild(det);

      // 打卡记录
      var rec = el('details', null, '<summary>打卡记录（' + card.checkins.length + ' 条）</summary>');
      var ul = el('ul', { 'class': 'checkins' });
      card.checkins.map(function (e, i) { return { e: e, i: i }; })
        .sort(function (a, b) { return a.e.date < b.e.date ? -1 : a.e.date > b.e.date ? 1 : a.i - b.i; })
        .forEach(function (x) {
          var li = el('li', null, esc(x.e.date) + (x.e.charge !== undefined ? '，扣 ' + esc(fmt.money(x.e.charge)) + ' 元' : '') + ' ');
          var del = el('button', { type: 'button', 'class': 'small' }, '删除');
          del.addEventListener('click', function () {
            S.updateCard(card.id, function (cd) { cd.checkins.splice(x.i, 1); });
            renderWallet();
          });
          li.appendChild(del);
          ul.appendChild(li);
        });
      rec.appendChild(ul);
      box.appendChild(rec);
      box.appendChild(deleteBtn(card));
      list.appendChild(box);
    });
    $('wallet-summary').innerHTML = data.cards.length
      ? '<div class="box">' + data.cards.length + ' 张卡，合计押在店里约 <b>' + fmt.money(totalLocked) + ' 元</b>（按比例估算的实付本金）</div>' : '';
  }

  function deleteBtn(card) {
    var b = el('button', { type: 'button', 'class': 'small' }, '删除这张卡');
    b.addEventListener('click', function () {
      if (window.confirm('删除“' + card.name + '”和它的全部打卡记录？删除后找不回来。')) { S.removeCard(card.id); renderWallet(); }
    });
    return b;
  }

  function addDemo() {
    var d = CFG.demoCard, today = todayStr();
    var start = C.addDays(today, -d.startDaysAgo);
    var card = {
      name: d.name, categoryId: d.categoryId, startDate: start, createdAt: today,
      freqLabel: CFG.freqs.filter(function (f) { return f.key === d.input.freqKey; })[0].label,
      input: { type: d.input.type, P: d.input.P, u: d.input.u, f: C.FREQ_PRESETS[d.input.freqKey], validityDays: C.months(d.input.validityMonths) },
      checkins: d.checkinDaysAfterStart.map(function (n) { return { date: C.addDays(start, n) }; })
    };
    S.addCard(card);
    toast('已添加演示卡：办卡 3 个月、打卡 5 次');
    renderWallet();
  }

  // ───────── 启动 ─────────
  function init() {
    document.title = CFG.appName;
    buildCategories(); buildTypeTabs(); buildValidityChips(); buildFreqChips(); buildTricks(); buildCommuteChips(); buildStoreChips();
    $('btn-calc').addEventListener('click', onCalc);
    $('btn-save').addEventListener('click', onSave);
    $('btn-back-form').addEventListener('click', function () { show('form'); });
    $('btn-demo').addEventListener('click', addDemo);
    Object.keys(FIELD_INPUT).forEach(function (f) { var e = $(FIELD_INPUT[f]); if (e) e.addEventListener('input', function () { markBad(FIELD_INPUT[f], false); }); });
    show('cat');
  }
  init();
})();
