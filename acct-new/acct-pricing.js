/* acct-pricing.js — Accounting → Pricing. Two inner tabs.
   1. Class prices — the platform's own table: first hour / each additional hour for
      1, 2, 3, 4 and 5+ students, plus the packages. Editable, saved with Save pricing.
      5+ prices are PER STUDENT. A change affects future bookings only.
   2. Teacher rates — READ ONLY. A teacher's pay is set on his own profile
      (Teachers → the teacher → Edit → Hourly rate): one rate, a rate per class size,
      or a rate per bundle, with the real "org takes 10% of monthly earnings" flag and
      a start date. This tab lists every teacher so the numbers can be read in one
      place; it never writes. Fake numbers. */
(function () {
  var J = window.JamAcctNew, S = J.store, U = J.util, h = U.h, r3 = U.r3, tab = 'class', draft = null;

  function numIn(v, cb, id) {
    var i = h('input', { class: 'an-input num', type: 'number', step: '0.001', min: 0, value: v == null ? '' : v, id: id });
    i.addEventListener('input', function () { cb(i.value === '' ? null : parseFloat(i.value)); });
    return i;
  }
  function kwd(n) { return n == null ? '—' : Number(n).toFixed(3); }
  function modeLabel(t) {
    return t.mode === 'hourly' ? 'Same for any group size'
      : t.mode === 'bundle' ? 'Depends on the bundle'
        : 'Depends on group size';
  }
  function rateText(t) {
    if (t.mode === 'hourly') return t.hourly == null ? '—' : kwd(t.hourly) + ' KWD/h';
    if (t.mode === 'bundle') {
      var parts = Object.keys(t.bundle || {}).map(function (k) { return k.replace('Package ', '') + ' ' + kwd(t.bundle[k]); });
      return (t.hourly == null ? '—' : kwd(t.hourly) + ' normal') + (parts.length ? ' · ' + parts.join(' · ') : '');
    }
    if (!t.rates || t.rates.every(function (r) { return r == null; })) return '—';
    return ['1', '2', '3', '4', '5+'].map(function (lb, i) { return lb + ': ' + kwd(t.rates[i]); }).join(' · ') + ' KWD/h';
  }
  function hasRate(t) {
    if (t.mode === 'hourly' || t.mode === 'bundle') return t.hourly != null;
    return (t.rates || []).some(function (r) { return r != null; });
  }

  function render(el) {
    el.appendChild(h('div', { class: 'an-head' }, [h('h2', { text: 'Pricing' })]));
    var tabs = h('div', { class: 'an-inner' });
    [['class', 'Class prices'], ['teach', 'Teacher rates']].forEach(function (t) {
      tabs.appendChild(h('button', {
        class: 'an-chip' + (tab === t[0] ? ' active' : ''), 'data-inner': t[0], text: t[1],
        onclick: function () { tab = t[0]; draft = null; S.emit(); }
      }));
    });
    el.appendChild(tabs);

    if (tab === 'class') {
      if (!draft) draft = JSON.parse(JSON.stringify({ g: S.pricing.groups, p: S.pricing.packages }));
      var tb = h('tbody');
      draft.g.forEach(function (g) {
        tb.appendChild(h('tr', {}, [
          h('td', { text: g.size }),
          h('td', { class: 'an-num' }, [numIn(g.first, function (v) { g.first = v; })]),
          h('td', { class: 'an-num' }, [numIn(g.add, function (v) { g.add = v; })])
        ]));
      });
      el.appendChild(h('div', { class: 'an-tablewrap' }, [h('table', { class: 'an-table', id: 'anPriceGroups' }, [
        h('thead', {}, [h('tr', {}, ['Group size', 'First hour (KWD)', 'Each additional hour (KWD)'].map(function (x, i) { return h('th', { class: i ? 'an-num' : '', text: x }); }))]),
        tb])]));
      var pb = h('tbody');
      draft.p.forEach(function (p) {
        pb.appendChild(h('tr', {}, [
          h('td', { text: p.name }),
          h('td', { class: 'an-num', text: p.hours + ' h' }),
          h('td', { class: 'an-num' }, [numIn(p.price, function (v) { p.price = v; })])
        ]));
      });
      el.appendChild(h('div', { class: 'an-tablewrap' }, [h('table', { class: 'an-table', id: 'anPricePkg' }, [
        h('thead', {}, [h('tr', {}, ['Package', 'Hours', 'Price (KWD)'].map(function (x, i) { return h('th', { class: i ? 'an-num' : '', text: x }); }))]),
        pb])]));
      el.appendChild(h('div', { class: 'an-btnrow' }, [
        h('button', { class: 'an-btn primary', id: 'btnSavePrice', text: 'Save pricing', onclick: function () {
          S.pricing.groups = draft.g; S.pricing.packages = draft.p; draft = null;
          S.lectures.forEach(function (l) {
            if (!l.rec.student && !l.imported) l.price = S.classPrice(l.g, l.hours);
            if (!l.rec.teacher && !l.imported) l.tamt = S.teacherAmount(l.tid, l.g, l.hours);
          });
          J.toast('Saved. New prices apply to future bookings only.'); S.emit();
        } }),
        h('button', { class: 'an-btn', text: 'Discard changes', onclick: function () { draft = null; S.emit(); } })
      ]));
      el.appendChild(h('p', { class: 'an-note', text: '5+ prices are per student: a five-student class collects the price five times. A class under an hour is charged by the minute at the first-hour price. A change here affects classes booked from now on only — every class keeps the prices it was booked at.' }));
    } else {
      var rt = h('tbody');
      S.teachers.forEach(function (t) {
        var tr = h('tr', { 'data-teacher': t.id }, [
          h('td', {}, [h('strong', { text: t.name })]),
          h('td', { text: modeLabel(t) }),
          h('td', { class: 'an-num', style: 'white-space:normal;max-width:360px', text: rateText(t) }),
          h('td', { class: 'an-num', text: t.cut ? 'Yes — org takes 10%' : 'No' }),
          h('td', { class: 'an-num', text: t.since || '—' })
        ]);
        if (!hasRate(t)) tr.appendChild(h('td', {}, [h('span', { class: 'an-badge warn', text: 'No rate yet' })]));
        else tr.appendChild(h('td'));
        rt.appendChild(tr);
      });
      el.appendChild(h('div', { class: 'an-tablewrap' }, [h('table', { class: 'an-table', id: 'anTeacherRates' }, [
        h('thead', {}, [h('tr', {}, ['Teacher', 'How he is paid', 'Rate (KWD / hour)', '10% cut', 'Since', ''].map(function (x, i) { return h('th', { class: (i >= 2 && i <= 4) ? 'an-num' : '', text: x }); }))]),
        rt])]));
      el.appendChild(h('p', { class: 'an-note', text: 'Read only. A teacher\'s rate is set on his own profile — Teachers → the teacher → Edit → Hourly rate — in one of three modes: one rate for any class, a rate per class size (5+ is a flat hourly rate), or a rate per bundle on top of a normal rate. A change counts from its start date: each class is paid at the terms in force when it started.' }));
      el.appendChild(h('p', { class: 'an-note', text: 'The 10% cut is taken on the teacher\'s monthly gross in Payroll, not on a single class.' }));
    }
  }

  J.register('pricing', { label: 'Pricing', render: render });
})();
