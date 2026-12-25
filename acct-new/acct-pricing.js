/* acct-pricing.js — Accounting → Pricing. Two inner tabs, both editable.
   1. Class prices: by group size (first hour / additional hour) and packages.
   2. Teacher rates: per teacher per group size, KWD per hour. Paid IN FULL; the
      old "10% commission" flag is ignored. New rates apply from the moment they
      are saved (past classes are not recalculated; Lectures rows read the new
      numbers next time they are shown). Fake numbers. */
(function () {
  var J = window.JamAcctNew, S = J.store, U = J.util, h = U.h, r3 = U.r3, tab = 'class', draft = null;
  function numIn(v, cb, id) { var i = h('input', { class: 'an-input num', type: 'number', step: '0.001', min: 0, value: v == null ? '' : v, id: id }); i.addEventListener('input', function () { cb(i.value === '' ? null : parseFloat(i.value)); }); return i; }
  function render(el) {
    el.appendChild(h('div', { class: 'an-head' }, [h('h2', { text: 'Pricing' })]));
    var tabs = h('div', { class: 'an-inner' });
    [['class', 'Class prices'], ['teach', 'Teacher rates']].forEach(function (t) { tabs.appendChild(h('button', { class: 'an-chip' + (tab === t[0] ? ' active' : ''), 'data-inner': t[0], text: t[1], onclick: function () { tab = t[0]; draft = null; S.emit(); } })); });
    el.appendChild(tabs);
    if (!draft) draft = JSON.parse(JSON.stringify({ g: S.pricing.groups, p: S.pricing.packages, t: S.teachers }));
    var tb = h('tbody'), table;
    if (tab === 'class') {
      draft.g.forEach(function (g) { tb.appendChild(h('tr', {}, [h('td', { text: g.size }), h('td', { class: 'an-num' }, [numIn(g.first, function (v) { g.first = v; })]), h('td', { class: 'an-num' }, [numIn(g.add, function (v) { g.add = v; })])])); });
      table = h('table', { class: 'an-table', id: 'anPriceGroups' }, [h('thead', {}, [h('tr', {}, ['Group size', 'First hour (KWD)', 'Each additional hour (KWD)'].map(function (x, i) { return h('th', { class: i ? 'an-num' : '', text: x }); }))]), tb]);
      var pb = h('tbody'); draft.p.forEach(function (p) { pb.appendChild(h('tr', {}, [h('td', { text: p.name }), h('td', { class: 'an-num', text: p.hours + ' h' }), h('td', { class: 'an-num' }, [numIn(p.price, function (v) { p.price = v; })])])); });
      el.appendChild(h('div', { class: 'an-tablewrap' }, [table]));
      el.appendChild(h('div', { class: 'an-tablewrap' }, [h('table', { class: 'an-table', id: 'anPricePkg' }, [h('thead', {}, [h('tr', {}, ['Package', 'Hours', 'Price (KWD)'].map(function (x, i) { return h('th', { class: i ? 'an-num' : '', text: x }); }))]), pb])]));
    } else {
      draft.t.forEach(function (t) { var tr = h('tr', { 'data-teacher': t.id }, [h('td', { text: t.name })]); t.rates.forEach(function (r, i) { tr.appendChild(h('td', { class: 'an-num' }, [numIn(r, function (v) { t.rates[i] = v; })])); });
        if (t.rates.every(function (r) { return r == null; })) tr.appendChild(h('td', {}, [h('span', { class: 'an-badge warn', text: 'No rates yet' })])); else tr.appendChild(h('td')); tb.appendChild(tr); });
      el.appendChild(h('div', { class: 'an-tablewrap' }, [h('table', { class: 'an-table', id: 'anRates' }, [h('thead', {}, [h('tr', {}, ['Teacher'].concat(S.pricing.groups.map(function (g) { return g.size; })).concat(['']).map(function (x, i) { return h('th', { class: i && i < 6 ? 'an-num' : '', text: x }); }))]), tb])]));
      el.appendChild(h('p', { class: 'an-note', text: 'KWD per hour, paid in full. The 10% commission flag is ignored.' }));
    }
    el.appendChild(h('div', { class: 'an-btnrow' }, [h('button', { class: 'an-btn primary', id: 'btnSavePrice', text: 'Save', onclick: function () {
      S.pricing.groups = draft.g; S.pricing.packages = draft.p; S.teachers = draft.t; draft = null;
      S.lectures.forEach(function (l) { if (!l.rec.student && !l.imported) l.price = S.classPrice(l.g, l.hours); if (!l.rec.teacher && !l.imported) l.tamt = S.teacherAmount(l.tid, l.g, l.hours); });
      J.toast('Saved. New rates apply from now.'); S.emit(); } }), h('button', { class: 'an-btn', text: 'Discard changes', onclick: function () { draft = null; S.emit(); } })]));
    el.appendChild(h('p', { class: 'an-note', text: 'New prices and rates apply from the moment you save. Recorded classes keep their numbers.' }));
  }
  J.register('pricing', { label: 'Pricing', render: render });
})();

