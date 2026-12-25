/* acct-expenses.js — Accounting → Expenses. Two inner tabs: Expenses | Recurring.
   Expenses are typed by hand (+ Add expense). Recurring items have a Record
   button that asks you to confirm the date. Only the CURRENT period (2026-11)
   can show "Due". Salaries are not here any more: they live in Employees.
   Entry: Dr Expenses / Cr Bank (default) or Cash (your choice). Invoice optional.
   Undo deletes the entry and writes the Audit log. */
(function () {
  var J = window.JamAcctNew, S = J.store, U = J.util, h = U.h, A = U.A, money = U.money, r3 = U.r3, inner = 'exp';
  var CATS = S.CATS;
  function f(l, i) { return h('div', { class: 'an-field' }, [h('label', { text: l }), i]); }
  function sel(opts, v) { return h('select', { class: 'an-select' }, opts.map(function (o) { var e = h('option', { text: o }); if (o === v) e.selected = true; return e; })); }

  function book(o, close) {
    var id = S.post({ type: 'expense', ref: o.rid || '', label: 'Expense' }, o.date, 'Expense: ' + o.desc, o.lines);
    var x = { id: 'X-' + (S._ex++), date: o.date, cat: o.cat, desc: o.desc, amount: o.amount, from: o.from, fromRecurring: o.rid || null, invoice: !!o.invoice, entry: id };
    S.entries[S.entries.length - 1].src.label = 'Expense ' + x.id; S.entries[S.entries.length - 1].src.ref = x.id;
    S.expenses.unshift(x); return x;
  }
  function addModal(pre) {
    var date = h('input', { class: 'an-input', type: 'date', id: 'exDate', value: pre ? pre.date : S.TODAY });
    var cat = sel(CATS, pre ? pre.cat : CATS[0]), desc = h('input', { class: 'an-input wide', id: 'exDesc', value: pre ? pre.name : '' });
    var amt = h('input', { class: 'an-input num', id: 'exAmt', type: 'number', step: '0.001', value: pre ? pre.amount : '' });
    var pk = J.picker('expense_' + cat.value, [0, 0]); function upd() { var a = r3(parseFloat(amt.value)) || 0; pk.el.parentNode && pk.el.parentNode.replaceChild((pk = J.picker('expense_' + cat.value, [a, a])).el, pk.el); } amt.addEventListener('input', function () { var a = r3(parseFloat(amt.value)) || 0; pk.set([a, a]); }); cat.addEventListener('change', upd); var pkHost = h('div', {}, [pk.el]); var inv = h('input', { type: 'checkbox', id: 'exInv' }), err = h('div', { class: 'an-err' });
    var b = h('div'); [f('Date', date), f('Category', cat), f('Description', desc), f('Amount (KWD)', amt), pkHost, h('div', { class: 'an-field' }, [h('label', {}, [inv, ' Invoice attached (optional)'])]), err].forEach(function (x) { b.appendChild(x); });
    J.modal(pre ? 'Record recurring expense' : 'Add expense', b, [{ label: 'Cancel' }, { label: pre ? 'Confirm and record' : 'Add expense', cls: 'primary', fn: function () {
      var a = r3(parseFloat(amt.value)); if (!(a > 0) || !desc.value.trim() || !date.value) { err.textContent = 'Date, description and amount are required'; return false; }
      book({ date: date.value, cat: cat.value, desc: desc.value.trim(), amount: a, lines: pk.lines(), from: pk.lines().some(function (l) { return l.cr && /Cash/.test(l.acct); }) ? 'cash' : 'bank', invoice: inv.checked, rid: pre ? pre.id : '' });
      if (pre) S.recurring.filter(function (r) { return r.id === pre.id; })[0].lastRecorded = date.value.slice(0, 7);
      J.toast('Expense recorded'); S.emit();
    } }]);
  }
  function render(el) {
    el.appendChild(h('div', { class: 'an-head' }, [h('h2', { text: 'Expenses' }), h('div', { class: 'an-actions' }, [h('button', { class: 'an-btn primary', id: 'btnAddExp', text: '+ Add expense', onclick: function () { addModal(null); } })])]));
    var tabs = h('div', { class: 'an-inner' });
    [['exp', 'Expenses'], ['rec', 'Recurring']].forEach(function (t) { tabs.appendChild(h('button', { class: 'an-chip' + (inner === t[0] ? ' active' : ''), 'data-inner': t[0], text: t[1], onclick: function () { inner = t[0]; S.emit(); } })); });
    el.appendChild(tabs);
    var tb = h('tbody'), table;
    if (inner === 'exp') {
      S.expenses.forEach(function (x) {
        tb.appendChild(h('tr', { 'data-exp': x.id }, [h('td', { text: x.id }), h('td', { class: 'an-nowrap', text: x.date }), h('td', { text: x.cat }), h('td', { text: x.desc }), h('td', { class: 'an-num', text: money(x.amount) }), h('td', { text: x.from === 'cash' ? 'Cash' : 'Bank' }),
          h('td', { text: x.invoice ? 'Yes' : '-' }), h('td', {}, [h('button', { class: 'an-btn small danger', 'data-act': 'undo-exp', text: 'Undo', onclick: function () { S.remove(x.entry, 'Expense ' + x.id + ' undone'); S.expenses.splice(S.expenses.indexOf(x), 1); var r = S.recurring.filter(function (r) { return r.id === x.fromRecurring; })[0]; if (r) r.lastRecorded = ''; S.emit(); } })])]));
      });
      table = h('table', { class: 'an-table', id: 'anExpenses' }, [h('thead', {}, [h('tr', {}, ['#', 'Date', 'Category', 'Description', 'Amount', 'Paid from', 'Invoice', ''].map(function (t, i) { return h('th', { class: i === 4 ? 'an-num' : '', text: t }); }))]), tb]);
    } else {
      S.recurring.forEach(function (r) {
        var due = r.lastRecorded !== S.TODAY.slice(0, 7);
        tb.appendChild(h('tr', { 'data-rec': r.id }, [h('td', { text: r.cat }), h('td', { text: r.name }), h('td', { class: 'an-num', text: money(r.amount) }), h('td', { text: r.freq + ', day ' + r.day }),
          h('td', {}, [h('span', { class: 'an-badge ' + (due ? 'warn' : 'ok'), text: due ? 'Due' : 'Recorded ' + r.lastRecorded })]),
          h('td', {}, [h('button', { class: 'an-btn small', 'data-act': 'record', disabled: !due, text: 'Record', onclick: function () { addModal({ id: r.id, name: r.name, cat: r.cat, amount: r.amount, date: S.TODAY.slice(0, 8) + ('0' + r.day).slice(-2) }); } })])]));
      });
      table = h('table', { class: 'an-table', id: 'anRecurring' }, [h('thead', {}, [h('tr', {}, ['Category', 'Item', 'Amount', 'Schedule', 'This period (2026-11)', ''].map(function (t, i) { return h('th', { class: i === 2 ? 'an-num' : '', text: t }); }))]), tb]);
    }
    el.appendChild(h('div', { class: 'an-tablewrap' }, [table]));
    el.appendChild(h('p', { class: 'an-note', text: inner === 'rec' ? 'Record asks you to confirm the date, then books Dr Expenses / Cr Bank. Salaries are in Employees.' : 'Default account is Bank; you can pick Cash. Salaries are in Employees.' }));
  }
  J.register('expenses', { label: 'Expenses', render: render });
})();

