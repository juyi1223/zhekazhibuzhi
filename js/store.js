/*
 * 卡包读写：只用本机浏览器的 localStorage，不上传任何地方。
 * 数据结构：{ version: 1, cards: [ { id, name, categoryId, input, startDate, checkins: [{ date, charge? }], createdAt } ] }
 * input 是 CardCalc.analyzeBefore / analyzeAfter 认识的字段（f 为“次/天”，validityDays 为天）。
 */
window.CardStore = (function () {
  var KEY = 'zkbdz.wallet.v1';
  var memory = null;   // localStorage 不可用（如无痕模式）时退回内存

  function empty() { return { version: 1, cards: [] }; }

  function load() {
    try {
      var raw = window.localStorage.getItem(KEY);
      if (!raw) return empty();
      var data = JSON.parse(raw);
      if (!data || !Array.isArray(data.cards)) return empty();
      return data;
    } catch (e) {
      return memory || empty();
    }
  }

  function save(data) {
    try { window.localStorage.setItem(KEY, JSON.stringify(data)); return true; }
    catch (e) { memory = data; return false; }
  }

  function newId() { return 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }

  function addCard(card) {
    var data = load();
    card.id = card.id || newId();
    card.checkins = card.checkins || [];
    data.cards.unshift(card);
    save(data);
    return card.id;
  }

  function updateCard(id, fn) {
    var data = load();
    for (var i = 0; i < data.cards.length; i++) {
      if (data.cards[i].id === id) { fn(data.cards[i]); save(data); return true; }
    }
    return false;
  }

  function removeCard(id) {
    var data = load();
    data.cards = data.cards.filter(function (c) { return c.id !== id; });
    save(data);
  }

  return { load: load, save: save, addCard: addCard, updateCard: updateCard, removeCard: removeCard };
})();
