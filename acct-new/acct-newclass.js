/* acct-newclass.js — Accounting → Lectures → "+ New class".

   Owner's rule (2026-12-26): a class cannot be saved until it says how it is paid.
     • From balance — pick a bundle the student still holds hours on; the class
       takes its hours from THAT bundle when the class is done.
     • New payment link — pick a bundle and a payment link is made for it; once it
       is paid, the class runs the paid-link flow (money in, class Paid, hours
       granted, Student pressed).
   Not enough hours on the chosen bundle is a warning, not a block: the balance is
   allowed to go below zero, the panel says so before you save. Fake numbers. */
(function () {
  var J = window.JamAcctNew, S = J.store, U = J.util, h = U.h, money = U.money, r3 = U.r3;
  var CUST = [];


  var css = document.createElement('style');
  css.textContent = [
    '.an-grid2{display:grid;grid-template-columns:1fr 1fr;gap:10px}',
    '.an-grid3{display:grid;grid-template-columns:1fr 1fr 1fr;gap:10px}',
    '.an-srcbox{margin-top:6px;display:flex;flex-direction:column;gap:8px}',
    '.an-src{border:1px solid rgba(155,163,194,.16);border-radius:10px;padding:10px 12px;background:rgba(10,13,26,.35)}',
    '.an-src.active{border-color:rgba(123,128,212,.65);background:rgba(123,128,212,.10)}',
    '.an-src.off{opacity:.55}',
    '.an-src-head{display:flex;align-items:center;gap:8px;font-size:.85rem}',
    '.an-src-list{margin:8px 0 0 22px;display:flex;flex-direction:column;gap:6px}',
    '.an-src-opt{display:flex;align-items:center;gap:10px;font-size:.82rem;cursor:pointer;padding:3px 0}',
    '.an-src-opt.picked{color:var(--text-primary,#F1F3F9)}',
    '.an-src-opt .an-hint{margin-left:auto}',
    '.an-btn[disabled]{opacity:.45;cursor:not-allowed}'
  ].join('\n');
  document.head.appendChild(css);

  function loadCust(cb) {
    if (CUST.length) { cb(); return; }
    fetch('/api/customers').then(function (r) { return r.json(); }).then(function (d) {
      CUST = (Array.isArray(d) ? d : (d.customers || [])).map(function (c) { return c.name; });
      cb();
    }).catch(function () { CUST = ['Student A', 'Student B', 'Student C']; cb(); });
  }

  function field(label, input, hint) {
    return h('div', { class: 'an-field' }, [h('label', { text: label }), input, hint ? h('div', { class: 'an-hint', text: hint }) : null]);
  }

  function open() {
    loadCust(function () {
      var state = { student: CUST[0], tid: S.teachers[0].id, date: S.TODAY, time: '18:00', g: 1, hours: 1, price: null, source: null, bundle: null,
        students: [{ name: CUST[0], price: null, disc: 0, discType: '%' }] };
      var err = h('div', { class: 'an-err' });
      var body = h('div');

      // ── who / when / how much ──
      var stu = h('select', { class: 'an-select', id: 'ncStudent' }, CUST.map(function (n) { return h('option', { text: n }); }));
      stu.addEventListener('change', function () { state.student = stu.value; state.source = null; state.bundle = null; drawSources(); });
      var tea = h('select', { class: 'an-select', id: 'ncTeacher' }, S.teachers.map(function (t) { return h('option', { value: t.id, text: t.name }); }));
      tea.addEventListener('change', function () { state.tid = tea.value; });
      var date = h('input', { class: 'an-input', type: 'date', value: S.TODAY, id: 'ncDate' });
      date.addEventListener('input', function () { state.date = date.value; });
      var time = h('input', { class: 'an-input', type: 'time', value: '18:00', id: 'ncTime' });
      time.addEventListener('input', function () { state.time = time.value; });
      var grp = h('select', { class: 'an-select', id: 'ncGroup' }, [1, 2, 3, 4, 5].map(function (n) { return h('option', { value: n, text: n + (n === 1 ? ' student' : ' students') }); }));
      var hrs = h('input', { class: 'an-input num', type: 'number', step: '0.5', min: '0.5', value: '1', id: 'ncHours' });
      var price = h('input', { class: 'an-input num', type: 'number', step: '0.001', min: '0', id: 'ncPrice' });
      function syncPrice() { state.price = S.classPrice(state.g, state.hours); price.value = state.price; state.students.forEach(function (s) { s.price = state.price; }); if (typeof drawStudents === 'function') drawStudents(); drawSources(); }
      grp.addEventListener('change', function () { state.g = parseInt(grp.value, 10); syncPrice(); });
      hrs.addEventListener('input', function () { state.hours = parseFloat(hrs.value) || 1; syncPrice(); });
      price.addEventListener('input', function () { state.price = parseFloat(price.value) || 0; state.students.forEach(function (s) { s.price = state.price; }); if (typeof drawStudents === 'function') drawStudents(); });

      // Every student on the class is charged on his own: his own price and his own
      // discount (owner, 2026-12-26). The class price is what each of them starts from.
      var stuList = h('div', { id: 'ncStuList' });
      function drawStudents() {
        stuList.innerHTML = '';
        state.students.forEach(function (s, i) {
          var nm = h('select', { class: 'an-select', 'data-stu': i }, CUST.map(function (n) { var o = h('option', { value: n, text: n }); if (n === s.name) o.selected = true; return o; }));
          nm.addEventListener('change', function () { s.name = nm.value; if (i === 0) { state.student = s.name; state.source = null; state.bundle = null; drawSources(); } });
          var pr = h('input', { class: 'an-input num', type: 'number', step: '0.001', min: '0', value: s.price == null ? (state.price || '') : s.price, 'data-price': i });
          pr.addEventListener('input', function () { s.price = parseFloat(pr.value) || 0; paintNet(); });
          var dt = h('select', { class: 'an-select', 'data-dtype': i }, ['%', 'KWD'].map(function (x) { var o = h('option', { value: x, text: x }); if (x === (s.discType || '%')) o.selected = true; return o; }));
          dt.addEventListener('change', function () { s.discType = dt.value; paintNet(); });
          var dv = h('input', { class: 'an-input num', type: 'number', step: '0.001', min: '0', value: s.disc || '', 'data-disc': i });
          dv.addEventListener('input', function () { s.disc = parseFloat(dv.value) || 0; paintNet(); });
          var net = h('span', { class: 'an-hint', 'data-net': i });
          var row = h('div', { class: 'an-grid4', style: 'align-items:end;margin-bottom:6px' }, [field('Student ' + (i + 1), nm), field('Price (KWD)', pr), field('Discount', h('div', { class: 'an-btnrow' }, [dt, dv])), h('div', {}, [h('div', { class: 'an-hint', text: 'Pays' }), net])]);
          if (state.students.length > 1) row.appendChild(h('button', { class: 'an-btn small', text: 'Remove', onclick: function () { state.students.splice(i, 1); drawStudents(); } }));
          stuList.appendChild(row);
        });
        stuList.appendChild(h('button', { class: 'an-btn small', id: 'ncAddStudent', text: '+ Add another student', onclick: function () {
          state.students.push({ name: CUST[0], price: state.price, disc: 0, discType: '%' }); drawStudents();
        } }));
        paintNet();
      }
      function paintNet() {
        state.students.forEach(function (s, i) {
          var p = s.price == null ? (state.price || 0) : s.price;
          var off = s.discType === 'KWD' ? Math.min(s.disc || 0, p) : r3(p * (s.disc || 0) / 100);
          var el = stuList.querySelector('[data-net="' + i + '"]');
          if (el) el.textContent = money(r3(p - off)) + ' KWD' + (off ? ' (discount ' + money(r3(off)) + ')' : '');
        });
      }
      body.appendChild(h('div', { class: 'an-grid2' }, [field('Students', h('div', {}, [stuList])), field('Teacher', tea)]));
      body.appendChild(h('div', { class: 'an-grid2' }, [field('Date', date), field('Time', time)]));
      body.appendChild(h('div', { class: 'an-grid3' }, [field('Group (informational — the price is the same)', grp), field('Hours', hrs), field('Class price per student (KWD)', price)]));

      // ── payment source (required) ──
      var srcHost = h('div', { class: 'an-srcbox', id: 'ncSources' });
      body.appendChild(h('div', { class: 'an-field' }, [
        h('label', { text: 'Payment source *' }),
        h('div', { class: 'an-hint', text: 'A class cannot be saved until it says how it is paid.' }),
        srcHost
      ]));

      drawStudents();
      var saveBtn;
      function chosen() { return !!state.source && (state.source === 'link' || !!state.bundle); }

      function drawSources() {
        srcHost.innerHTML = '';
        var bundles = S.bundles.filter(function (b) { return b.active !== false; });
        // From balance
        var held = bundles.map(function (b) { return { b: b, left: S.hoursLeft(state.student, b.name) }; });
        // Manual-credit hours have no bundle: they sit in Normal hours (manual p.406).
        var normalLeft = S.hoursLeft(state.student, 'Normal hours');
        if (normalLeft > 0) held.push({ b: { id: 'normal', name: 'Normal hours', hours: 1, price: 0 }, left: normalLeft, normal: true });
        var anyHeld = held.filter(function (x) { return x.left > 0; });
        var balCard = h('div', { class: 'an-src' + (state.source === 'balance' ? ' active' : '') + (anyHeld.length ? '' : ' off') });
        balCard.appendChild(h('div', { class: 'an-src-head' }, [
          h('input', { type: 'radio', name: 'ncSrc', value: 'balance', disabled: !anyHeld.length, checked: state.source === 'balance', 'data-src': 'balance' }),
          h('strong', { text: 'From balance' }),
          h('span', { class: 'an-hint', style: 'margin-left:8px', text: anyHeld.length ? 'Hours the student already holds' : 'This student holds no hours — use a new payment link' })
        ]));
        if (anyHeld.length) {
          var list = h('div', { class: 'an-src-list' });
          anyHeld.forEach(function (x) {
            var id = 'ncBal-' + x.b.id;
            var row = h('label', { class: 'an-src-opt' + (state.source === 'balance' && state.bundle === x.b.name ? ' picked' : '') }, [
              h('input', { type: 'radio', name: 'ncBundle', value: x.b.name, id: id, checked: state.source === 'balance' && state.bundle === x.b.name }),
              h('span', { text: x.b.name + ' — ' + x.left.toFixed(1) + ' h left' + (x.normal ? '' : ' · ' + r3(x.b.price / x.b.hours).toFixed(3) + ' KWD/h') })
            ]);
            row.querySelector('input').addEventListener('change', function () { state.source = 'balance'; state.bundle = x.b.name; drawSources(); });
            list.appendChild(row);
          });
          balCard.appendChild(list);
        }
        balCard.querySelector('[data-src="balance"]').addEventListener('change', function () {
          if (!anyHeld.length) return;
          state.source = 'balance';
          if (!state.bundle) state.bundle = anyHeld[0].b.name;
          drawSources();
        });
        srcHost.appendChild(balCard);

        // New payment link
        var linkCard = h('div', { class: 'an-src' + (state.source === 'link' ? ' active' : '') });
        linkCard.appendChild(h('div', { class: 'an-src-head' }, [
          h('input', { type: 'radio', name: 'ncSrc', value: 'link', checked: state.source === 'link', 'data-src': 'link' }),
          h('strong', { text: 'New payment link' }),
          h('span', { class: 'an-hint', style: 'margin-left:8px', text: 'A link is made for the bundle you pick' })
        ]));
        var pick = h('select', { class: 'an-select', id: 'ncLinkBundle' }, bundles.map(function (b) {
          var o = h('option', { value: b.name, text: b.name + ' — ' + b.hours + ' h — ' + money(b.price) + ' KWD' });
          if (state.bundle === b.name) o.selected = true;
          return o;
        }));
        pick.addEventListener('change', function () { state.source = 'link'; state.bundle = pick.value; drawSources(); });
        linkCard.appendChild(h('div', { class: 'an-src-list' }, [pick]));
        linkCard.querySelector('[data-src="link"]').addEventListener('change', function () {
          state.source = 'link';
          if (!state.bundle) state.bundle = pick.value;
          drawSources();
        });
        srcHost.appendChild(linkCard);

        // the arithmetic the choice implies
        var note = h('div', { class: 'an-hint', id: 'ncSrcNote', style: 'margin-top:8px' });
        if (state.source === 'balance' && state.bundle) {
          var left = S.hoursLeft(state.student, state.bundle);
          var after = r3(left - state.hours);
          if (after < 0) {
            note.appendChild(h('span', { class: 'an-badge warn', text: 'Not enough hours' }));
            note.appendChild(document.createTextNode(' ' + state.bundle + ' has ' + left.toFixed(1) + ' h left and the class takes ' + state.hours + ' h — the balance would go to ' + after.toFixed(1) + ' h.'));
          } else {
            note.appendChild(h('span', { class: 'an-badge ok', text: 'Covered by the balance' }));
            note.appendChild(document.createTextNode(' ' + state.bundle + ': ' + left.toFixed(1) + ' h left, ' + state.hours + ' h taken when the class is done → ' + after.toFixed(1) + ' h left.'));
          }
        } else if (state.source === 'link' && state.bundle) {
          var bd = S.bundle(state.bundle);
          note.appendChild(h('span', { class: 'an-badge info', text: 'Payment link' }));
          note.appendChild(document.createTextNode(' A link for ' + state.bundle + ' at ' + money(bd ? bd.price : 0) + ' KWD. When it is paid the class turns Paid, ' + (bd ? bd.hours : 0) + ' h are granted, and the class takes its ' + state.hours + ' h when it is done.'));
        } else {
          note.appendChild(h('span', { class: 'an-badge warn', text: 'Required' }));
          note.appendChild(document.createTextNode(' Choose a payment source — the class cannot be saved without one.'));
        }
        srcHost.appendChild(note);

        if (saveBtn) {
          saveBtn.disabled = !chosen();
          saveBtn.title = chosen() ? '' : 'Choose how this class is paid';
        }
        err.textContent = chosen() ? '' : 'Payment source is required.';
      }

      // ── modal ──
      var back = h('div', { class: 'an-modalback' });
      saveBtn = h('button', { class: 'an-btn primary', id: 'ncSave', text: 'Save class', disabled: true, onclick: function () {
        if (!chosen()) { err.textContent = 'Payment source is required.'; return; }
        var l = S.newClass({ student: state.student, students: state.students, tid: state.tid, date: state.date, time: state.time, g: state.g, hours: state.hours, price: state.price, source: state.source, bundle: state.bundle });
        back.remove();
        J.toast('Class #' + l.n + ' saved — ' + (state.source === 'balance' ? 'paid from ' + state.bundle : 'payment link ' + l.link));
        S.emit();
      } });
      back.appendChild(h('div', { class: 'an-modal', role: 'dialog' }, [
        h('h3', { text: 'New class' }),
        body,
        err,
        h('div', { class: 'an-foot' }, [h('button', { class: 'an-btn', text: 'Cancel', onclick: function () { back.remove(); } }), saveBtn])
      ]));
      document.body.appendChild(back);
      syncPrice();
    });
  }

  J.newClassModal = open;
})();
