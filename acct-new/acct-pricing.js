/* acct-pricing.js — Accounting → Pricing. ONE page, three sections, top to bottom:
   1. Bundles — the catalogue every class, payment link and grant sells from.
   2. Class prices — the platform's own table: first hour / each additional hour
      for 1, 2, 3, 4 and 5+ students (5+ is per student).
   3. Teacher rates — READ ONLY. A teacher's pay is set on his own profile.
   Owner (2026-12-26): the bundles and the class prices live on this one page, and
   this page is the only place the class form and the payment link form read their
   prices from. No separate Subscriptions page. Fake numbers, no API calls. */
(function () {
  var J = window.JamAcctNew, S = J.store, U = J.util, h = U.h, r3 = U.r3, money = U.money;
  var draft = null, bDraft = null, discDraft = null;

  function sel(opts, v, id, onchange) {
    var s = h('select', { class: 'an-select', id: id });
    opts.forEach(function (o) { var e = h('option', { text: o, value: o }); if (o === v) e.selected = true; s.appendChild(e); });
    if (onchange) s.addEventListener('change', function () { onchange(s.value); });
    return s;
  }
  function lab(t, el) { return h('div', { class: 'an-field', style: 'margin:0' }, [h('label', { text: t }), el]); }

  function numIn(v, cb, id) {
    var i = h('input', { class: 'an-input num', type: 'number', step: '0.001', min: 0, value: v == null ? '' : v, id: id });
    i.addEventListener('input', function () { cb(i.value === '' ? null : parseFloat(i.value)); });
    return i;
  }
  function kwd(n) { return n == null ? '—' : Number(n).toFixed(3); }
  function modeLabel(t) { return t.mode === 'bundle' ? 'Depends on the bundle' : 'Same for any group size'; }
  function rateText(t) {
    if (t.hourly == null) return '—';
    if (t.mode !== 'bundle') return kwd(t.hourly) + ' KWD/h';
    var parts = Object.keys(t.bundle || {}).map(function (k) { return k.replace('Package ', '') + ' ' + kwd(t.bundle[k]); });
    return kwd(t.hourly) + ' normal' + (parts.length ? ' · ' + parts.join(' · ') : '');
  }
  function hasRate(t) { return t.hourly != null; }

  function bundlesSection(el) {
    if (!bDraft) bDraft = S.bundles.map(function (b) { return { id: b.id, name: b.name, hours: b.hours, price: b.price, active: b.active !== false }; });
    el.appendChild(h('div', { class: 'an-head' }, [h('h3', { style: 'margin:0', text: 'Bundles' }),
      h('div', { class: 'an-actions' }, [
        h('button', { class: 'an-btn primary', id: 'btnNewBundle', text: '+ New bundle', onclick: function () { bDraft.push({ id: null, name: '', hours: null, price: null, active: true }); S.emit(); } }),
        h('button', { class: 'an-btn primary', id: 'btnSaveBundles', text: 'Save bundles', onclick: saveBundles }),
        h('button', { class: 'an-btn', text: 'Discard', onclick: function () { bDraft = null; S.emit(); } })])]));
    var tb = h('tbody');
    bDraft.forEach(function (b) {
      var nameIn = h('input', { class: 'an-input wide', type: 'text', value: b.name || '', placeholder: 'Bundle name' });
      nameIn.addEventListener('input', function () { b.name = nameIn.value; });
      var hoursIn = numIn(b.hours, function (v) { b.hours = v; });
      var priceIn = numIn(b.price, function (v) { b.price = v; });
      var perCell = h('td', { class: 'an-num', text: (b.price != null && b.hours) ? kwd(b.price / b.hours) : '—' });
      function paintPer() { perCell.textContent = (b.price != null && b.hours) ? kwd(b.price / b.hours) : '—'; }
      hoursIn.addEventListener('input', paintPer); priceIn.addEventListener('input', paintPer);
      tb.appendChild(h('tr', { 'data-bundle': b.id == null ? 'new' : b.id }, [
        h('td', { style: 'min-width:180px' }, [nameIn]),
        h('td', { class: 'an-num' }, [hoursIn]),
        h('td', { class: 'an-num' }, [priceIn]),
        perCell,
        h('td', {}, [h('span', { class: 'an-badge ' + (b.active ? 'ok' : ''), text: b.active ? 'Active' : 'Disabled' })]),
        h('td', {}, [
          h('button', { class: 'an-btn', text: b.active ? 'Disable' : 'Enable', onclick: function () { b.active = !b.active; S.emit(); } }),
          b.id == null ? h('button', { class: 'an-btn', style: 'margin-left:6px', text: 'Remove', onclick: function () { bDraft = bDraft.filter(function (x) { return x !== b; }); S.emit(); } }) : null])]));
    });
    el.appendChild(h('div', { class: 'an-tablewrap' }, [h('table', { class: 'an-table', id: 'anBundles' }, [
      h('thead', {}, [h('tr', {}, ['Bundle', 'Hours', 'Price (KWD)', 'Per hour', 'Status', ''].map(function (x, i) { return h('th', { class: (i >= 1 && i <= 3) ? 'an-num' : '', text: x }); }))]), tb])]));
    el.appendChild(h('p', { class: 'an-note', text: 'The catalogue the class form and the payment link form sell from: a name, a number of hours and a price. Price per hour (price ÷ hours) is what extra hours and top-ups of that bundle cost. A bundle is never deleted — disable the ones you no longer sell; students who hold it keep their hours. A new price applies to grants made from now on.' }));
  }

  // The single-hour price, kept inside the packages: first hour 17.000, each
  // additional hour in the same class 15.000, fixed whatever the number of students
  // (owner, 2026-12-26). A class can also be sold with a discount: a percentage or
  // a fixed amount off, per student.
  function classSection(el) {
    if (!draft) draft = JSON.parse(JSON.stringify(S.pricing.groups));
    if (!S.pricing.discount) S.pricing.discount = { type: '%', value: 0 };
    if (!discDraft) discDraft = { type: S.pricing.discount.type, value: S.pricing.discount.value };
    var g = draft[0];
    el.appendChild(h('div', { class: 'an-head' }, [h('h3', { style: 'margin:0', text: 'Single hours — the price of one class' }),
      h('div', { class: 'an-actions' }, [
        h('button', { class: 'an-btn primary', id: 'btnSavePrice', text: 'Save class prices', onclick: function () {
          var f = g.first, a = g.add;
          draft.forEach(function (row) { row.first = f; row.add = a; });
          S.pricing.groups = draft; S.pricing.discount = { type: discDraft.type, value: r3(discDraft.value || 0) }; draft = null; discDraft = null;
          S.lectures.forEach(function (l) {
            if (!l.rec.student && !l.imported) l.price = S.classPrice(l.g, l.hours);
            if (!l.rec.teacher && !l.imported) l.tamt = S.teacherAmount(l.tid, l.g, l.hours);
          });
          J.toast('Saved. New prices apply to future bookings only.'); S.emit();
        } }),
        h('button', { class: 'an-btn', text: 'Discard', onclick: function () { draft = null; discDraft = null; S.emit(); } })])]));
    var tb = h('tbody');
    tb.appendChild(h('tr', {}, [h('td', { text: 'Any class, any number of students' }),
      h('td', { class: 'an-num' }, [numIn(g.first, function (v) { g.first = v; })]),
      h('td', { class: 'an-num' }, [numIn(g.add, function (v) { g.add = v; })])]));
    el.appendChild(h('div', { class: 'an-tablewrap' }, [h('table', { class: 'an-table', id: 'anPriceGroups' }, [
      h('thead', {}, [h('tr', {}, ['Class', 'First hour (KWD)', 'Each additional hour (KWD)'].map(function (x, i) { return h('th', { class: i ? 'an-num' : '', text: x }); }))]), tb])]));
    el.appendChild(h('p', { class: 'an-note', text: 'The price of a class is its first hour plus each additional hour in the same class: 17.000 + 15.000 = 32.000 for two hours. It is the same for every class, whatever the number of students: each student is charged his own price in the accounts.' }));

    // Discount — a percentage or a fixed amount, set here and changed per student.
    el.appendChild(h('h3', { style: 'margin:18px 0 8px', text: 'Discount' }));
    var dType = sel(['%', 'KWD'], discDraft.type, 'discType', function (v) { discDraft.type = v; S.emit(); });
    var dVal = numIn(discDraft.value, function (v) { discDraft.value = v; });
    var sample = S.classPrice(1, 1);
    var off = discDraft.type === 'KWD' ? Math.min(discDraft.value || 0, sample) : r3(sample * (discDraft.value || 0) / 100);
    el.appendChild(h('div', { class: 'an-filters' }, [lab('DISCOUNT ON A CLASS', dType), lab('VALUE', dVal),
      h('span', { class: 'an-hint', text: 'A one-hour class of ' + money(sample) + ' becomes ' + money(r3(sample - off)) + ' KWD' })]));
    el.appendChild(h('p', { class: 'an-note', text: 'This is the discount the class form and the payment link form start from; it can be changed for one student without touching it. A percentage comes off the student\'s own price; a fixed amount comes off the same way. In the accounts the discount is its own line (Dr 4800 Discounts), so revenue stays the full price and the discount is visible as a cost of selling.' }));
  }

  function teacherSection(el) {
    el.appendChild(h('h3', { style: 'margin:24px 0 8px', text: 'Teacher rates' }));
    var rt = h('tbody');
    S.teachers.forEach(function (t) {
      var tr = h('tr', { 'data-teacher': t.id }, [h('td', {}, [h('strong', { text: t.name })]), h('td', { text: modeLabel(t) }),
        h('td', { class: 'an-num', style: 'white-space:normal;max-width:380px', text: rateText(t) }), h('td', { class: 'an-num', text: t.since || '—' })]);
      tr.appendChild(hasRate(t) ? h('td') : h('td', {}, [h('span', { class: 'an-badge warn', text: 'No rate yet' })]));
      rt.appendChild(tr);
    });
    el.appendChild(h('div', { class: 'an-tablewrap' }, [h('table', { class: 'an-table', id: 'anTeacherRates' }, [
      h('thead', {}, [h('tr', {}, ['Teacher', 'How he is paid', 'Rate (KWD / hour)', 'Since', ''].map(function (x, i) { return h('th', { class: (i >= 2 && i <= 3) ? 'an-num' : '', text: x }); }))]), rt])]));
    el.appendChild(h('p', { class: 'an-note', text: 'Read only. A teacher’s rate is set on his own profile — Teachers → the teacher → Edit → Hourly rate — in one of two modes: one rate for any class, or a rate per bundle on top of a normal rate for the classes no bundle pays for. A change counts from its start date.' }));
  }

  function saveBundles() {
    if (!bDraft) return;
    for (var i = 0; i < bDraft.length; i++) {
      var b = bDraft[i];
      if (!String(b.name || '').trim()) { J.toast('Every bundle needs a name'); return; }
      if (!(b.hours > 0)) { J.toast('Every bundle needs its hours'); return; }
      if (!(b.price >= 0)) { J.toast('Every bundle needs its price'); return; }
    }
    var next = 1;
    S.bundles.forEach(function (b) { if (Number(b.id) >= next) next = Number(b.id) + 1; });
    S.bundles = bDraft.map(function (b) {
      return { id: b.id == null ? next++ : b.id, name: String(b.name).trim(), hours: Number(b.hours), price: r3(b.price), active: b.active !== false };
    });
    bDraft = null;
    J.toast('Saved. New bundle prices apply to grants made from now on.');
    S.emit();
  }

  function render(el) {
    el.appendChild(h('div', { class: 'an-head' }, [h('h2', { text: 'Pricing' }), h('span', { class: 'an-note', style: 'margin:0', text: 'One page for every price: the packages, the single-hour price inside them, and the discount. The class form and the payment link form read their prices from here, nowhere else.' })]));
    bundlesSection(el);
    classSection(el);
    teacherSection(el);
  }
  J.register('pricing', { label: 'Pricing', render: render });
})();
