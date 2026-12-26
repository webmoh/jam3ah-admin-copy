/* acct-pricing.js — Accounting → Pricing. Three inner tabs.
   1. Class prices — the platform's own table: first hour / each additional hour for
      1, 2, 3, 4 and 5+ students, plus the packages. Editable, saved with Save pricing.
      5+ prices are PER STUDENT. A change affects future bookings only.
   2. Teacher rates — READ ONLY. A teacher's pay is set on his own profile
      (Teachers → the teacher → Edit → Hourly rate) in one of two modes: one rate for
      any class, or a rate per bundle on top of a normal rate. This tab lists every
      teacher so the numbers can be read in one place; it never writes. Fake numbers. */
(function () {
  var J = window.JamAcctNew, S = J.store, U = J.util, h = U.h, r3 = U.r3, tab = 'class', draft = null;
  var bundles = null, bDraft = null;

  function numIn(v, cb, id) {
    var i = h('input', { class: 'an-input num', type: 'number', step: '0.001', min: 0, value: v == null ? '' : v, id: id });
    i.addEventListener('input', function () { cb(i.value === '' ? null : parseFloat(i.value)); });
    return i;
  }
  function kwd(n) { return n == null ? '—' : Number(n).toFixed(3); }
  function modeLabel(t) {
    return t.mode === 'bundle' ? 'Depends on the bundle' : 'Same for any group size';
  }
  function rateText(t) {
    if (t.hourly == null) return '—';
    if (t.mode !== 'bundle') return kwd(t.hourly) + ' KWD/h';
    var parts = Object.keys(t.bundle || {}).map(function (k) { return k.replace('Package ', '') + ' ' + kwd(t.bundle[k]); });
    return kwd(t.hourly) + ' normal' + (parts.length ? ' · ' + parts.join(' · ') : '');
  }
  function hasRate(t) { return t.hourly != null; }

  function render(el) {
    el.appendChild(h('div', { class: 'an-head' }, [h('h2', { text: 'Pricing' })]));
    var tabs = h('div', { class: 'an-inner' });
    [['class', 'Class prices'], ['teach', 'Teacher rates'], ['subs', 'Subscriptions']].forEach(function (t) {
      tabs.appendChild(h('button', {
        class: 'an-chip' + (tab === t[0] ? ' active' : ''), 'data-inner': t[0], text: t[1],
        onclick: function () { tab = t[0]; draft = null; if (t[0] !== 'subs') bDraft = null; S.emit(); }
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
    } else if (tab === 'teach') {
      var rt = h('tbody');
      S.teachers.forEach(function (t) {
        var tr = h('tr', { 'data-teacher': t.id }, [
          h('td', {}, [h('strong', { text: t.name })]),
          h('td', { text: modeLabel(t) }),
          h('td', { class: 'an-num', style: 'white-space:normal;max-width:380px', text: rateText(t) }),
          h('td', { class: 'an-num', text: t.since || '—' })
        ]);
        if (!hasRate(t)) tr.appendChild(h('td', {}, [h('span', { class: 'an-badge warn', text: 'No rate yet' })]));
        else tr.appendChild(h('td'));
        rt.appendChild(tr);
      });
      el.appendChild(h('div', { class: 'an-tablewrap' }, [h('table', { class: 'an-table', id: 'anTeacherRates' }, [
        h('thead', {}, [h('tr', {}, ['Teacher', 'How he is paid', 'Rate (KWD / hour)', 'Since', ''].map(function (x, i) { return h('th', { class: (i >= 2 && i <= 3) ? 'an-num' : '', text: x }); }))]),
        rt])]));
      el.appendChild(h('p', { class: 'an-note', text: 'Read only. A teacher\'s rate is set on his own profile — Teachers → the teacher → Edit → Hourly rate — in one of two modes: one rate for any class, or a rate per bundle on top of a normal rate for the classes no bundle pays for. A change counts from its start date: each class is paid at the terms in force when it started.' }));

    } else {
      if (bundles === null) {
        fetchBundles();
        el.appendChild(h('p', { class: 'an-note', text: 'Loading bundles…' }));
        return;
      }
      if (!bDraft) bDraft = bundles.map(function (b) {
        return { id: b.id, name: b.name, hours: b.hours, price: b.price, active: b.active !== false };
      });
      el.appendChild(h('div', { class: 'an-btnrow', style: 'margin-bottom:10px' }, [
        h('button', { class: 'an-btn primary', id: 'btnNewBundle', text: '+ New bundle', onclick: function () {
          bDraft.push({ id: null, name: '', hours: null, price: null, active: true });
          S.emit();
        } }),
        h('button', { class: 'an-btn primary', id: 'btnSaveBundles', text: 'Save changes', onclick: saveBundles }),
        h('button', { class: 'an-btn', text: 'Discard changes', onclick: function () { bDraft = null; S.emit(); } })
      ]));

      var btb = h('tbody');
      bDraft.forEach(function (b) {
        var perHour = (b.price != null && b.hours) ? (b.price / b.hours) : null;
        var nameIn = h('input', { class: 'an-input wide', type: 'text', value: b.name || '', placeholder: 'Bundle name' });
        nameIn.addEventListener('input', function () { b.name = nameIn.value; });
        var hoursIn = numIn(b.hours, function (v) { b.hours = v; });
        var priceIn = numIn(b.price, function (v) { b.price = v; });
        var perCell = h('td', { class: 'an-num', text: perHour == null ? '—' : kwd(perHour) });
        hoursIn.addEventListener('input', function () {
          perCell.textContent = (b.price != null && b.hours) ? kwd(b.price / b.hours) : '—';
        });
        priceIn.addEventListener('input', function () {
          perCell.textContent = (b.price != null && b.hours) ? kwd(b.price / b.hours) : '—';
        });
        btb.appendChild(h('tr', { 'data-bundle': b.id == null ? 'new' : b.id }, [
          h('td', { style: 'min-width:180px' }, [nameIn]),
          h('td', { class: 'an-num' }, [hoursIn]),
          h('td', { class: 'an-num' }, [priceIn]),
          perCell,
          h('td', {}, [h('span', { class: 'an-badge ' + (b.active ? 'ok' : ''), text: b.active ? 'Active' : 'Disabled' })]),
          h('td', {}, [
            h('button', { class: 'an-btn', text: b.active ? 'Disable' : 'Enable', onclick: function () { b.active = !b.active; S.emit(); } }),
            b.id == null ? h('button', { class: 'an-btn', style: 'margin-left:6px', text: 'Remove', onclick: function () {
              bDraft = bDraft.filter(function (x) { return x !== b; }); S.emit();
            } }) : null
          ])
        ]));
      });

      el.appendChild(h('div', { class: 'an-tablewrap' }, [h('table', { class: 'an-table', id: 'anBundles' }, [
        h('thead', {}, [h('tr', {}, ['Bundle', 'Hours', 'Price (KWD)', 'Per hour', 'Status', ''].map(function (x, i) {
          return h('th', { class: (i >= 1 && i <= 3) ? 'an-num' : '', text: x });
        }))]),
        btb])]));
      el.appendChild(h('p', { class: 'an-note', text: 'The catalogue every grant form, payment link and booking form sells from: a name, a number of hours and a price. A bundle is never deleted — disable the ones you no longer sell; students who hold it keep their hours. Price per hour (price ÷ hours) is what extra hours and top-ups of that bundle cost. A new price applies to grants made from now on — grants already made keep the hours and price they were given.' }));
    }
  }

  function fetchBundles() {
    if (bundles !== null) return;
    bundles = [];
    fetch('/api/bundles', { credentials: 'include' }).then(function (r) { return r.json(); }).then(function (d) {
      var list = Array.isArray(d) ? d : (d.bundles || d.items || []);
      bundles = list.map(function (b) {
        var price = b.price_kwd != null ? b.price_kwd : b.price;
        return { id: b.id, name: b.name, hours: b.hours == null ? null : Number(b.hours), price: price == null ? null : Number(price), active: b.active !== false };
      });
      bDraft = null;
      S.emit();
    }).catch(function () { bundles = []; bDraft = null; S.emit(); });
  }

  function saveBundles() {
    if (!bDraft) return;
    var jobs = bDraft.map(function (b) {
      var body = { name: (b.name || '').trim(), hours: b.hours == null ? null : Number(b.hours), price_kwd: b.price == null ? null : Number(b.price), active: b.active !== false };
      if (b.id == null) {
        return fetch('/api/bundles', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      }
      return fetch('/api/bundles/' + b.id, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    });
    Promise.all(jobs).then(function () {
      bundles = null; bDraft = null;
      J.toast('Saved. New bundle prices apply to grants made from now on.');
      fetchBundles();
    }).catch(function () { J.toast('Could not save the bundles.'); });
  }

  J.register('pricing', { label: 'Pricing', render: render });
})();
