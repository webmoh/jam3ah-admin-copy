/* ═══════════════════════════════════════════════════════════════════════════
   acct-lectures.js — Accounting → Lectures (NEW). Fake data.
   Same list as Appointments, plus Teacher / Student / Ignore per row.

   Owner's rules (WhatsApp 2026-11-30):
   • Teacher  = books the teacher's dues for the class, then goes inactive.
   • Student  = books the revenue (at base price, discount as its own line),
                then goes inactive.
   • Ignore   = books nothing, row status Done.
   • Teacher + Student both done → Done. Pressing Teacher or Student makes
     Ignore inactive. Undo is allowed and DELETES the entry (Audit log keeps who/when).
   • A row worked on here is LOCKED in Appointments (whole class, first press).
   • Class price, discount and teacher amount are editable before pressing.
   • Every entry is dated by the class date. CRM-imported classes: no actions.
   ═══════════════════════════════════════════════════════════════════════════ */
(function () {
  var J = window.JamAcctNew, S = J.store, U = J.util, h = U.h, A = U.A, money = U.money, r3 = U.r3;
  var filter = 'all';

  function status(l) {
    if (l.imported) return h('span', { class: 'an-badge', text: 'Imported' });
    // A class that is not happening has nothing pending: the Class column already
    // says Cancelled or No-show.
    if (l.status === 'Cancelled') return h('span', { class: 'an-hint', text: '\u2014' });
    if (l.rec.ignore || (l.rec.teacher && l.rec.student)) return h('span', { class: 'an-badge ok', text: 'Done' });
    return h('span', { class: 'an-badge warn', text: 'Pending' });
  }
  function net(l) { return r3(l.price * (1 - (l.disc || 0) / 100)); }
  function discAmt(l) { return r3(l.price - net(l)); }

  function pressStudent(l) {
    if (!(l.price > 0)) { J.toast('Enter the class price first'); return; }
    var n = net(l), d = discAmt(l);
    J.bookModal({ title: 'Book revenue: class #' + l.n, key: 'student', amounts: [n, d, l.price], note: l.student + ' / dated ' + l.date + ' (class date)', onConfirm: function (lines) {
      l.rec.student = S.post({ type: 'lecture', ref: l.n, label: 'Lectures #' + l.n }, l.date, 'Class #' + l.n + ' revenue (' + l.student + ')', lines);
      J.toast('Revenue booked, dated ' + l.date); S.emit(); } });
  }
  function pressTeacher(l) {
    if (!(l.tamt > 0)) { J.toast('Enter the teacher amount first'); return; }
    J.bookModal({ title: 'Book teacher bill: class #' + l.n, key: 'teacher', amounts: [l.tamt, l.tamt], note: l.teacher + ' / dated ' + l.date + ' (class date)', onConfirm: function (lines) {
      var id = S.post({ type: 'lecture', ref: l.n, label: 'Lectures #' + l.n }, l.date, 'Class #' + l.n + ' teacher bill (' + l.teacher + ')', lines);
      l.rec.teacher = id;
      S.bills.push({ id: 'B-' + (S._bill++), lec: l.n, tid: l.tid, lesson: 'Class #' + l.n + ' ' + l.student, date: l.date, amount: l.tamt, paid: 0, entry: id, basis: l.basis, hours: l.hours });
      J.toast('Teacher bill booked, dated ' + l.date); S.emit(); } });
  }
  function undo(l, what) {
    if (what === 'ignore') { l.rec.ignore = false; S.log('Ignore removed', 'Class #' + l.n, 'Lectures #' + l.n); S.emit(); return; }
    if (what === 'teacher') {
      var b = S.bills.filter(function (x) { return x.lec === l.n; })[0];
      if (b && b.paid > 0) { J.toast('This bill is already paid in Payable. Undo that transfer first.'); return; }
      if (b) { if (b.eCancel) S.remove(b.eCancel, 'Teacher bill removed with undo'); S.bills.splice(S.bills.indexOf(b), 1); }
    }
    S.remove(l.rec[what], 'Undo ' + what + ' on class #' + l.n);
    l.rec[what] = null; S.emit();
  }

  // ── a class that does not happen ────────────────────────────────────────────
  // Manual p.226: a cancelled class uses no hours and pays no teacher, and the
  // money of a paid one is settled with four answers. p.135: a no-show is a
  // cancelled class that notified nobody.
  var MONEY = [
    ['hours', 'Give credit hours', 'Free hours on the student\u2019s balance, up to the class length. No money is written to the ledger.'],
    ['credit', 'Keep as money credit', 'The money stays the student\u2019s, held as a credit for a later class. Nothing is written.'],
    ['refund', 'Refund', 'The money goes back to the student \u2014 written in Entries as a refund of the student\u2019s credit.'],
    ['keep', 'Nothing', 'Jam3ah keeps the money \u2014 no credit, no refund, and it becomes revenue.']
  ];

  function cancelModal(l, isNoShow) {
    var paid = S.paidAmountOf(l);
    var choice = paid > 0 ? 'hours' : null;
    var box = h('div', {}, [
      h('p', { class: 'an-note', text: isNoShow
        ? 'A no-show is a cancelled class that notified nobody. No hours leave the balance and the teacher is not paid.'
        : 'No hours leave the balance and the teacher is not paid for a cancelled class.' }),
      h('p', { class: 'an-note', text: paid > 0
        ? 'This class was paid ' + money(paid) + '. Where does that money go?'
        : 'Nothing was paid on this class, so there is no money to settle.' })
    ]);
    if (paid > 0) {
      var wrap = h('div', { class: 'an-src' });
      MONEY.forEach(function (c) {
        var id = 'cm-' + l.n + '-' + c[0];
        var opt = h('label', { class: 'an-src-opt' + (choice === c[0] ? ' picked' : '') }, [
          h('input', { type: 'radio', name: 'cmMoney', value: c[0], id: id, checked: choice === c[0] }),
          h('div', {}, [h('strong', { text: c[1] }), h('div', { class: 'an-hint', text: c[2] })])
        ]);
        opt.querySelector('input').addEventListener('change', function () {
          choice = c[0];
          [].forEach.call(wrap.children, function (x) { x.classList.remove('picked'); });
          opt.classList.add('picked');
        });
        wrap.appendChild(opt);
      });
      box.appendChild(wrap);
    }
    var payT = h('input', { type: 'checkbox', id: 'cp-' + l.n, disabled: isNoShow });
    var payTRow = h('label', { class: 'an-src-opt' + (isNoShow ? ' an-dim' : '') }, [payT,
      h('div', {}, [h('strong', { text: 'Pay the teacher for this class' }),
        h('div', { class: 'an-hint', text: isNoShow ? 'A no-show never pays the teacher.' : 'Jam3ah\u2019s rule: a class the student cancelled after paying does pay the teacher.' })])]);
    box.appendChild(payTRow);
    J.modal(isNoShow ? 'No-show: class #' + l.n : 'Cancel class #' + l.n, box, [
      { label: 'Back' },
      { label: isNoShow ? 'Mark no-show' : 'Cancel class', cls: 'primary', fn: function () {
          if (paid > 0 && !choice) { J.toast('Pick where the money goes first'); return false; }
          var r = S.cancelClass(l.n, { noShow: isNoShow, payTeacher: !!(payT && payT.checked) });
          if (!r) { J.toast('This class cannot be cancelled'); return; }
          if (r.blocked) { J.toast('The teacher bill on this class is already paid in Payable. Undo that transfer first.'); return; }
          if (paid > 0) S.settleCancelled(l, choice);
          J.toast('Class #' + l.n + (isNoShow ? ' marked as a no-show' : ' cancelled') + (paid > 0 ? ' — money: ' + choice : ''));
          S.emit();
        } }
    ]);
  }

  function undoCancel(l) {
    S.undoCancel(l.n);
    J.toast('Class #' + l.n + ' is back on the list');
    S.emit();
  }

  var MONEY_LABEL = { hours: 'hours instead', credit: 'money credit', refund: 'refunded', keep: 'kept by Jam3ah' };

  function num(l, key, disabled) {
    var i = h('input', { class: 'an-input num', type: 'number', step: '0.001', min: '0', value: l[key] == null ? '' : l[key], disabled: disabled, 'aria-label': key });
    i.addEventListener('input', function () { l[key] = i.value === '' ? null : parseFloat(i.value); var c = document.getElementById('an-net-' + l.n); if (c) c.textContent = money(net(l)); });
    return i;
  }

  function row(l) {
    var rec = l.rec, any = rec.teacher || rec.student || rec.ignore, ok = l.status === 'Completed' && !l.imported;
    var tr = h('tr', { 'data-lec': l.n, class: l.imported ? 'an-dim' : '' });
    function td(k, c) { tr.appendChild(h('td', { class: c || '' }, [k])); }
    td(h('strong', { text: '#' + l.n }), 'an-nowrap');
    td(l.student); td(l.teacher);
    td(l.date + ' ' + l.time, 'an-nowrap');
    td(l.g + (l.g === 1 ? ' student' : ' students') + ', ' + l.hours + ' h', 'an-nowrap');
    td(h('span', { class: 'an-badge' + (l.status === 'Completed' ? ' ok' : l.status === 'Cancelled' ? ' bad' : ' info'), text: l.noShow ? 'No-show' : l.status }));
    td(h('span', { class: 'an-nowrap' }, [l.pay,
      l.source === 'balance' ? h('span', { class: 'an-badge info', style: 'margin-left:6px', title: 'Paid from the balance — ' + l.bundle, text: 'balance · ' + String(l.bundle || '').replace('Package ', '') }) : null,
      l.source === 'link' && !l.paidBy ? h('span', { class: 'an-badge warn', style: 'margin-left:6px', title: 'Waiting for payment link ' + (l.link || ''), text: 'link ' + (l.link || '') }) : null,
      l.paidBy ? h('span', { class: 'an-badge ok', style: 'margin-left:6px', title: 'Paid by payment link ' + l.paidBy, text: 'by link' }) : null,
      l.hoursUsed ? h('span', { class: 'an-badge', style: 'margin-left:6px', title: 'Its hours have left the balance', text: '−' + l.hours + ' h' }) : null
    ]), 'an-nowrap');
    if (l.imported) {
      tr.appendChild(h('td', { colspan: 6, class: 'an-nowrap' }, [h('span', { class: 'an-badge', text: 'CRM-imported, no money: no actions' })]));
      return tr;
    }
    td(num(l, 'price', !!rec.student || !ok), 'an-num');
    td(h('span', {}, [num(l, 'disc', !!rec.student || !ok), ' %']), 'an-num');
    td(h('span', { id: 'an-net-' + l.n, class: 'an-mono', text: money(net(l)) }), 'an-num');
    td(h('div', {}, [num(l, 'tamt', !!rec.teacher || !ok),
      h('div', { class: 'an-hint', style: 'font-size:.7rem;color:' + (l.tid === 't3' && l.tamt == null ? '#FBBF24' : '#636D8C'), text: l.tid === 't3' && l.tamt == null ? 'rate not set, type it' : (l.basis || '') })]), 'an-num');
    var acts = h('div', { class: 'an-btnrow' });
    acts.appendChild(h('button', { class: 'an-btn small', 'data-act': 'teacher', disabled: !ok || !!rec.teacher || rec.ignore, text: rec.teacher ? 'Teacher ✓' : 'Teacher', onclick: function () { pressTeacher(l); } }));
    if (rec.teacher) acts.appendChild(h('button', { class: 'an-btn small danger', 'data-act': 'undo-teacher', text: 'Undo', onclick: function () { undo(l, 'teacher'); } }));
    acts.appendChild(h('button', { class: 'an-btn small', 'data-act': 'student', disabled: !ok || !!rec.student || rec.ignore, text: rec.student ? 'Student ✓' : 'Student', onclick: function () { pressStudent(l); } }));
    if (rec.autoStudent) acts.appendChild(h('span', { class: 'an-hint', style: 'font-size:.7rem;align-self:center', text: 'pressed by the link' }));
    if (l.status === 'Scheduled' && !l.imported) {
      acts.appendChild(h('button', { class: 'an-btn small', 'data-act': 'complete', title: 'The class happened: its hours leave the balance', text: 'Done', onclick: function () {
        var c = S.completeClass(l.n);
        if (c) { J.toast('Class #' + l.n + ' done' + (c.hoursUsed ? ' — ' + l.hours + ' h left ' + String(l.bundle || '').replace('Package ', '') : '')); }
        S.emit();
      } }));
      acts.appendChild(h('button', { class: 'an-btn small danger', 'data-act': 'cancel', title: 'The class is not happening: no hours, no teacher pay', text: 'Cancel', onclick: function () { cancelModal(l, false); } }));
      acts.appendChild(h('button', { class: 'an-btn small', 'data-act': 'noshow', title: 'The student did not attend: a cancelled class that notified nobody', text: 'No-show', onclick: function () { cancelModal(l, true); } }));
    }
    if (l.status === 'Cancelled' && !l.imported) acts.appendChild(h('button', { class: 'an-btn small', 'data-act': 'undo-cancel', text: 'Undo', onclick: function () { undoCancel(l); } }));
    if (rec.student) acts.appendChild(h('button', { class: 'an-btn small danger', 'data-act': 'undo-student', text: 'Undo', onclick: function () { undo(l, 'student'); } }));
    acts.appendChild(h('button', { class: 'an-btn small', 'data-act': 'ignore', disabled: !!(rec.teacher || rec.student) || rec.ignore, text: rec.ignore ? 'Ignored' : 'Ignore', onclick: function () { rec.ignore = true; S.log('Ignore', 'Class #' + l.n, 'Lectures #' + l.n); S.emit(); } }));
    if (rec.ignore) acts.appendChild(h('button', { class: 'an-btn small danger', 'data-act': 'undo-ignore', text: 'Undo', onclick: function () { undo(l, 'ignore'); } }));
    td(acts);
    td(h('span', {}, [status(l),
      l.cancelMoney ? h('span', { class: 'an-badge warn', style: 'margin-left:4px', title: 'Where the money of this cancelled class went', text: MONEY_LABEL[l.cancelMoney] + (l.cancelMoney !== 'hours' ? ' ' + money(S.paidAmountOf(l)) : '') }) : null,
      l.hoursPending ? h('span', { class: 'an-badge info', style: 'margin-left:4px', title: 'The link granted the bundle; the class hours leave the balance when the class is done', text: 'hours wait for the class' }) : null]));
    tr.lastChild.appendChild(document.createTextNode(' '));
    if (any) tr.lastChild.appendChild(h('span', { class: 'an-badge info an-lock', title: 'Locked in Appointments while anything is recorded here', text: 'locked in Appointments' }));
    return tr;
  }

  function render(el) {
    el.appendChild(h('div', { class: 'an-head' }, [h('h2', { text: 'Lectures' }),
      h('div', { class: 'an-actions' }, [
        h('button', { class: 'an-btn primary', id: 'btnNewClass', text: '+ New class', onclick: function () { J.newClassModal(); } }),
        h('span', { class: 'an-note', style: 'margin:0', text: 'Same list as Appointments. Revenue and teacher dues are booked here, by you, after the class.' })])]));
    var fl = h('div', { class: 'an-filters' });
    [['all', 'All'], ['upcoming', 'Upcoming'], ['past', 'Past'], ['pending', 'Pending']].forEach(function (f) {
      fl.appendChild(h('button', { class: 'an-chip' + (filter === f[0] ? ' active' : ''), text: f[1], onclick: function () { filter = f[0]; S.emit(); } }));
    });
    el.appendChild(fl);
    var rows = S.lectures.slice().sort(function (a, b) { return a.date < b.date ? 1 : -1; }).filter(function (l) {
      if (filter === 'upcoming') return l.date > S.TODAY;
      if (filter === 'past') return l.date <= S.TODAY;
      if (filter === 'pending') return !l.imported && !(l.rec.ignore || (l.rec.teacher && l.rec.student));
      return true;
    });
    var heads = ['#', 'Student', 'Teacher', 'When', 'Group', 'Class', 'Payment', 'Class price', 'Discount', 'Student pays', 'Teacher amount', 'Actions', 'Status'];
    var tb = h('tbody');
    rows.forEach(function (l) { tb.appendChild(row(l)); });
    el.appendChild(h('div', { class: 'an-tablewrap' }, [h('table', { class: 'an-table', id: 'anLectures' }, [
      h('thead', {}, [h('tr', {}, heads.map(function (t, i) { return h('th', { class: i >= 7 && i <= 10 ? 'an-num' : '', text: t }); }))]), tb])]));
    el.appendChild(h('p', { class: 'an-note', text: 'Revenue is booked at the class price. The discount is its own line (Sales discounts). The teacher is paid in full. Teacher and Student buttons work on completed classes; Ignore also works on scheduled and cancelled ones. (Assumption: you only book a class after it is completed.) A class paid by its payment link shows Paid with a “by link” badge, and its Student button is already pressed. Cancel or No-show on a class that is not happening: no hours leave the balance and the teacher is not paid; if it was paid, you pick where the money goes (credit hours, money credit, refund, or Jam3ah keeps it).' }));
  }
  J.register('lectures', { label: 'Lectures', tag: 'NEW', render: render });
})();

/* The new-class form lives in its own file; loaded from here so index.html needs
   no extra tag. */
(function () {
  if (document.querySelector('script[src^="/acct-new/acct-newclass.js"]')) return;
  var s = document.createElement('script');
  s.src = '/acct-new/acct-newclass.js?v=2';
  document.head.appendChild(s);
})();
