/* ═══════════════════════════════════════════════════════════════════════════
   acct-misc.js — Employees, Ledger, Reports: REPLICAS of today's live tabs.
   DEVELOPER: these three tabs stay AS TODAY. Keep the existing code untouched.
   This file only copies what the live panel shows, read view-only on 2026-11-30,
   so the owner can see the whole Accounting section in one preview.
   Anything the live panel hides is marked "not captured": the real code stays.
   NEW on top of today (marked NEW): Audit log rows for Undo / bill cancel /
   Default accounts changes. Names and figures are fake.
   ═══════════════════════════════════════════════════════════════════════════ */
(function () {
  var J = window.JamAcctNew, S = J.store, U = J.util, h = U.h, money = U.money;
  var ledgerTab = 'accounts', repKind = 'audit', repAction = 'All actions';
  var ACTIONS = ['All actions', 'Class changed', 'Entry changed', 'Teacher rate changed', 'Month closed', 'Month reopened', 'Journal entry posted', 'Journal entry reversed', 'Pay adjustment added', 'Pay adjustment voided', 'Money account changed', 'Fee rate added', 'Fee rate voided', 'Settlement recorded', 'Settlement voided', 'Books set up', 'Books reset', 'Held item decided', 'Breaker cleared', 'Backup restored', 'Money records flushed', 'Credit applied to a class', 'Credit returned from a class', 'Payment plan changed', 'Payment kept as credit', 'Invoices issued'];
  var ABOUT = ['Anything', 'Class', 'Money entry', 'Refund', 'Teacher transfer', 'Staff salary transfer', 'Teacher', 'Pay adjustment', 'Month', 'Journal entry', 'Fee rate', 'Settlement', 'The books', 'Captured payment'];
  function sel(opts, v, id) { var s = h('select', { class: 'an-select', id: id }); opts.forEach(function (o) { var e = h('option', { text: o }); if (o === v) e.selected = true; s.appendChild(e); }); return s; }
  function lab(t, el) { return h('div', { class: 'an-field', style: 'margin:0' }, [h('label', { text: t }), el]); }
  function notice(extra) {
    return h('div', { class: 'an-card', style: 'display:flex;justify-content:space-between;gap:16px;align-items:center' }, [h('div', {}, [h('strong', { text: 'The books are not set up yet' + (extra || '.') }),
      h('div', { class: 'an-note', style: 'margin:4px 0 0', text: 'Nothing is posted and no figure anywhere in the panel changes until an owner account sets them up from Odoo’s closing balances.' })]), h('span', { class: 'an-hint', text: 'Only an owner account can set up the books.' })]);
  }

  function renameAcct(a) {
    var n = h('input', { class: 'an-input wide', id: 'rnName', value: a.name }), b = h('div', {}, [h('div', { class: 'an-field' }, [h('label', { text: 'Account name' }), n]), h('p', { class: 'an-note', text: 'The number and the entries stay as they are. Only the name changes. It is written to the Audit log.' })]);
    J.modal('Rename account ' + a.code, b, [{ label: 'Cancel' }, { label: 'Rename', cls: 'primary', fn: function () { var v = n.value.trim(); if (!v) return false; var old = a.full; a.name = v; a.full = a.code + ' ' + v;
      S.entries.forEach(function (e) { e.lines.forEach(function (l) { if (l.acct === old) l.acct = a.full; }); });
      Object.keys(S.def).forEach(function (k) { S.def[k] = S.def[k].map(function (x) { return x === old ? a.full : x; }); });
      S.log('Money account changed', 'Renamed ' + old + ' to ' + a.full, 'Ledger'); J.toast('Renamed'); S.emit(); } }]);
  }
  function delAcct(a) {
    if (S.entries.some(function (e) { return e.lines.some(function (l) { return l.acct === a.full; }); })) { J.toast('This account has entries, so it cannot be deleted'); return; }
    S.coa.splice(S.coa.indexOf(a), 1);
    Object.keys(S.def).forEach(function (k) { if (S.def[k].indexOf(a.full) >= 0) S.def[k] = S.def[k].map(function (x) { return x === a.full ? '' : x; }); });
    S.log('Money account changed', 'Account deleted (no entries): ' + a.full, 'Ledger'); J.toast('Account deleted'); S.emit();
  }
  // ── Employees (as today) ──
  J.register('employees', { label: 'Employees', tag: 'AS IS', render: function (el) {
    el.appendChild(h('div', { class: 'an-filters' }, [h('input', { class: 'an-input', type: 'date', 'aria-label': 'Month' }), sel(['Active', 'All'], 'Active', 'empStatus')]));
    el.appendChild(h('div', { class: 'an-keep', style: 'text-align:center;padding:48px' }, [h('div', { style: 'font-weight:700;color:var(--text-primary)', text: 'No employees' }), h('div', { text: 'Use “+ Add employee” to record someone on a monthly salary.' })]));
    el.appendChild(h('p', { class: 'an-note', text: 'Replica of today. Not captured: the Add employee form and what a salary row looks like (today’s list is empty). The developer keeps the real code. NEW: salary lines that used to be recurring expenses are created here.' }));
  } });

  // ── audit table (shared by Ledger → Audit log and Reports → Audit log) ──
  function auditTable(filter) {
    var rows = [{ when: '30 Nov 2026, 14:26', who: 'Staff A', what: 'Pay adjustment voided', about: 'Teacher One · November 2026', amt: '6.300 KWD → Not counted', why: 'The cancelled-class money decision was undone — Refund' },
      { when: '30 Nov 2026, 12:36', who: 'Staff B', what: 'Pay adjustment added', about: 'Teacher One · November 2026', amt: 'Not counted → 6.300 KWD', why: 'Paid for cancelled class #2049 — the student cancelled after paying' }];
    S.audit.forEach(function (a) { rows.unshift({ when: a.at, who: a.by, what: a.action, about: a.src + (a.entry ? ' · ' + a.entry : ''), amt: a.memo, why: a.why, isNew: true }); });
    var tb = h('tbody');
    rows.filter(function (r) { return filter === 'All actions' || r.what === filter; }).forEach(function (r) {
      tb.appendChild(h('tr', { class: r.isNew ? 'an-hl' : '' }, [h('td', { class: 'an-nowrap', text: r.when }), h('td', {}, [h('span', { class: 'an-badge info', text: r.who }), ' ', h('span', { class: 'an-badge', text: 'Staff' })]),
        h('td', {}, [h('strong', { text: r.what }), ' ', h('span', { class: 'an-badge info', text: r.about }), r.isNew ? h('span', { class: 'an-badge warn', style: 'margin-left:6px', text: 'NEW' }) : null, h('div', { class: 'an-hint', text: (r.amt ? 'AMOUNT  ' + r.amt : '') }), r.why ? h('div', { class: 'an-hint', style: 'font-style:italic', text: '“' + r.why + '”' }) : null])]));
    });
    return h('div', { class: 'an-tablewrap' }, [h('table', { class: 'an-table', id: 'anAudit' }, [h('thead', {}, [h('tr', {}, ['WHEN (KUWAIT)', 'WHO', 'WHAT CHANGED'].map(function (t) { return h('th', { text: t }); }))]), tb])]);
  }

  // ── Ledger (as today: Accounts, Health, Settlements, Audit log) ──
  J.register('ledger', { label: 'Ledger', tag: 'AS IS', render: function (el) {
    el.appendChild(notice());
    var sub = h('div', { class: 'an-filters' });
    [['accounts', 'Accounts'], ['health', 'Health'], ['settle', 'Settlements'], ['audit', 'Audit log']].forEach(function (t) { sub.appendChild(h('button', { class: 'an-chip' + (ledgerTab === t[0] ? ' active' : ''), 'data-sub': t[0], text: t[1], onclick: function () { ledgerTab = t[0]; S.emit(); } })); });
    el.appendChild(sub);
    if (ledgerTab === 'accounts') {
      var TYPES = ['Asset', 'Liability', 'Equity', 'Revenue', 'Expense'];
      el.appendChild(h('div', { class: 'an-head' }, [h('span', { class: 'an-note', style: 'margin:0', text: 'Balances appear once the books are set up. You can add a bank or cash account now, before the opening balances are entered.' }),
        h('div', { class: 'an-actions' }, [h('button', { class: 'an-btn primary', id: 'btnAddAccount', text: '+ Add account', onclick: function () {
          var code = h('input', { class: 'an-input', id: 'acCode' }), name = h('input', { class: 'an-input wide', id: 'acName' });
          var type = h('select', { class: 'an-select', id: 'acType' }, [h('option', { value: '', text: 'Choose type' })].concat(TYPES.map(function (t) { return h('option', { text: t }); })));
          var err = h('div', { class: 'an-err' }), b = h('div');
          [['Account number', code], ['Account name', name], ['Account type', type]].forEach(function (p) { b.appendChild(h('div', { class: 'an-field' }, [h('label', { text: p[0] }), p[1]])); }); b.appendChild(err);
          J.modal('Add account', b, [{ label: 'Cancel' }, { label: 'Add account', cls: 'primary', fn: function () {
            var c = code.value.trim(), n = name.value.trim();
            if (!c || !n || !type.value) { err.textContent = 'Account number, name and type are required'; return false; }
            if (S.coa.some(function (x) { return x.code === c; })) { err.textContent = 'This account number already exists'; return false; }
            S.coa.push({ code: c, name: n, full: c + ' ' + n, type: type.value, ar: '', system: false });
            S.log('Money account changed', 'Account added: ' + c + ' ' + n + ' (' + type.value + ')', 'Ledger'); J.toast('Account added'); S.emit(); } }]);
        } })])]));
      var tb = h('tbody');
      S.coa.slice().sort(function (a, b) { return a.code < b.code ? -1 : 1; }).forEach(function (a) {
        var bal = S.balance(a.full);
        tb.appendChild(h('tr', { 'data-acct': a.code }, [h('td', { class: 'an-mono', text: a.code }), h('td', {}, [h('div', { text: a.name }), h('div', { class: 'an-hint', text: a.ar || '' })]), h('td', { text: a.type }),
          h('td', { class: 'an-num', text: bal === 0 ? '—' : money(bal) }), h('td', {}, [a.system ? h('span', { class: 'an-badge info', text: 'System' }) : null, ' ', h('button', { class: 'an-btn small', 'data-act': 'rename', text: 'Rename', onclick: function () { renameAcct(a); } }), ' ',
          (function () { var used = S.entries.some(function (e) { return e.lines.some(function (l) { return l.acct === a.full; }); });
            return h('button', { class: 'an-btn small danger', 'data-act': 'delete', disabled: used || a.system, title: a.system ? 'System accounts cannot be deleted (assumption)' : used ? 'This account has entries, so it cannot be deleted' : 'No entries yet', text: 'Delete', onclick: function () { delAcct(a); } }); })()])]));
      });
      el.appendChild(h('div', { class: 'an-tablewrap' }, [h('table', { class: 'an-table', id: 'anBalances' }, [h('thead', {}, [h('tr', {}, ['CODE', 'NAME', 'TYPE', 'BALANCE (KWD)', ''].map(function (x, i) { return h('th', { class: i === 3 ? 'an-num' : '', text: x }); }))]), tb])]));
      el.appendChild(h('p', { class: 'an-note', text: 'Today the live panel shows “—” for every balance because the books are not set up. Rule (user): accounts can be added and renamed. An account with any entry cannot be deleted; Delete works only on accounts with no entries (system accounts: never, my assumption). Rename keeps the number and the entries. This preview shows real-looking balances from its fake entries so the Default accounts can be judged.' }));
    } else if (ledgerTab === 'health') {
      el.appendChild(h('div', { class: 'an-strip' }, [
        h('div', { class: 'an-stat' }, [h('span', { text: 'BOOKS' }), h('b', { text: 'Not set up' }), h('span', { text: 'Nothing is posted until an owner account sets the books up.' })]),
        h('div', { class: 'an-stat' }, [h('span', { text: 'INTEGRITY GUARDS' }), h('b', { style: 'color:var(--success-color)', text: '✓ All present' }), h('span', { text: 'The database refuses an unbalanced or edited entry.' })]),
        h('div', { class: 'an-stat' }, [h('span', { text: 'RULES VERSION' }), h('b', { text: '5' }), h('span', { text: 'The rule book this server posts with.' })])]));
      el.appendChild(h('p', { class: 'an-note', text: 'Drift, the last sync, held items and the checks start once the books are set up. (Not captured: those panels, hidden today.)' }));
    } else if (ledgerTab === 'settle') {
      el.appendChild(h('div', { class: 'an-card' }, [h('p', { style: 'margin:0 0 8px' }, [h('strong', { text: 'A settlement is a gateway’s transfer to the bank. ' }), 'It is recorded in Payment links with “Mark payout received”; the difference from the estimated fees is booked to Payment gateway fees (5200). This list only shows them.']), h('p', { style: 'margin:0', text: 'The books are not set up yet, so no balance is shown here. Settlements dated before the books’ start date belong in Odoo — its opening figures already count them.' })]));
      el.appendChild(h('div', { class: 'an-head' }, [lab('GATEWAY', sel(['Payzah', 'Deema'], 'Payzah', 'stGw')), h('span', { class: 'an-hint', text: 'NEW: “+ Record a settlement” is removed here (user decision). Use Payment links → Mark payout received.' })]));
      var seen = {}, rows = [];
      S.links.forEach(function (p) { if (p.ePayout && !seen[p.ePayout]) { seen[p.ePayout] = 1; var e = S.entry(p.ePayout); rows.push([e.date, e.src.label, 'Booked']); } });
      if (!rows.length) el.appendChild(h('div', { class: 'an-keep', style: 'text-align:center' }, [h('strong', { text: 'No Payzah settlements yet' }), h('div', { text: 'Mark a payout received in Payment links when Payzah’s transfer reaches the bank.' })]));
      else el.appendChild(h('div', { class: 'an-tablewrap' }, [h('table', { class: 'an-table', id: 'anSettle' }, [h('thead', {}, [h('tr', {}, ['DATE', 'PAYOUT', 'STATUS'].map(function (t) { return h('th', { text: t }); }))]), h('tbody', {}, rows.map(function (r) { return h('tr', {}, r.map(function (c) { return h('td', { text: c }); })); }))])]));
    } else {
      el.appendChild(h('div', { class: 'an-card' }, [h('strong', { text: 'The financial audit log. ' }), 'Every change to a money fact — who made it, when, what it was before and after, and why. Rows are never edited or removed, not even by a backup restore or a money flush.']));
      var act = sel(ACTIONS, repAction, 'adAction'); act.addEventListener('change', function () { repAction = act.value; S.emit(); });
      el.appendChild(h('div', { class: 'an-filters' }, [lab('FROM', h('input', { class: 'an-input', type: 'date' })), lab('TO', h('input', { class: 'an-input', type: 'date' })), lab('ACTION', act), lab('ABOUT', sel(ABOUT, 'Anything', 'adAbout'))]));
      el.appendChild(auditTable(repAction));
    }
  } });

  // ── Reports (as today) ──
  J.register('reports', { label: 'Reports', tag: 'AS IS', render: function (el) {
    el.appendChild(h('div', { class: 'an-card' }, [h('strong', { text: 'The books are not set up yet — reports start on 1 November 2026.' }), h('div', { class: 'an-note', style: 'margin:4px 0 0', text: 'Until then only the Audit log can be opened — it records changes to money facts from the release day.' })]));
    var G = [['STATEMENTS', ['Profit and loss', 'Balance sheet', 'Trial balance', 'Account statement', 'General journal']], ['MONEY IN AND OUT', ['Daily collection', 'Payments by method', 'Refunds']], ['STUDENTS', ['Student balances', 'Receivables aging']], ['TEACHERS', ['Teacher pay and payables', 'Teacher payout schedule']], ['CONTROL', ['Monthly close', 'Audit log', 'Tax']]];
    G.forEach(function (g) {
      var row = h('div', { class: 'an-filters', style: 'align-items:center' }, [h('span', { class: 'an-hint', style: 'min-width:130px', text: g[0] })]);
      g[1].forEach(function (n) { var on = n === 'Audit log'; row.appendChild(h('button', { class: 'an-chip' + (on ? ' active' : ''), 'data-report': n, disabled: !on, text: n, style: on ? '' : 'opacity:.4' })); });
      el.appendChild(row);
    });
    el.appendChild(h('div', { class: 'an-filters' }, [lab('PERIOD', sel(['This month', 'Last month', 'This year', 'Custom'], 'This month', 'rpPeriod')), lab('FROM', h('input', { class: 'an-input', type: 'date', value: '2026-11-01' })), lab('TO', h('input', { class: 'an-input', type: 'date', value: '2026-11-30' })),
      lab('ACTION', sel(ACTIONS, 'All actions', 'rpAction')), lab('PERSON', sel(['Anyone', 'Staff A', 'Staff B'], 'Anyone', 'rpPerson')), lab('ABOUT', sel(ABOUT, 'Anything', 'rpAbout')), h('button', { class: 'an-btn', text: '↻ Refresh', onclick: function () { J.toast('As today'); } })]));
    el.appendChild(h('div', { class: 'an-card' }, [h('div', { class: 'an-head' }, [h('div', {}, [h('div', { class: 'an-hint', text: 'CONTROL' }), h('h3', { style: 'margin:0', text: 'Audit log' }), h('div', { class: 'an-hint', text: '1 Nov 2026 – 30 Nov 2026' })]), h('button', { class: 'an-btn', text: '⬇ Export ▾', onclick: function () { J.toast('As today'); } })]), auditTable('All actions')]));
    el.appendChild(h('p', { class: 'an-note', text: 'Replica of today. Tax stays as a reserve (user decision): the pill is kept, greyed like today, nothing is built behind it. Not captured: the output of every other report (greyed out on the live site until the books are set up), Tax included. The developer keeps the real code for all of them.' }));
  } });
})();

