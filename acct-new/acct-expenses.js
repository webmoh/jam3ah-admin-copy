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
    // The category decides the Debit account; the Credit comes from the one Expense row.
    var lines = o.lines.map(function (l) { return { acct: l.acct, dr: l.dr, cr: l.cr }; });
    for (var i = 0; i < lines.length; i++) { if (lines[i].dr > 0) { lines[i].acct = S.catAccount(o.cat || 'Other'); break; } }
    var id = S.postOp('expense', { type: 'expense', ref: o.rid || '', label: 'Expense' }, o.date, 'Expense: ' + o.desc, lines);
    var x = { id: 'X-' + (S._ex++), date: o.date, cat: o.cat, desc: o.desc, amount: o.amount, from: o.from, fromRecurring: o.rid || null, invoice: !!o.invoice, entry: id };
    S.entries[S.entries.length - 1].src.label = 'Expense ' + x.id; S.entries[S.entries.length - 1].src.ref = x.id;
    S.expenses.unshift(x); return x;
  }
  function addModal(pre) {
    var date = h('input', { class: 'an-input', type: 'date', id: 'exDate', value: pre ? pre.date : S.TODAY });
    var cat = sel(CATS, pre ? pre.cat : CATS[0]), desc = h('input', { class: 'an-input wide', id: 'exDesc', value: pre ? pre.name : '' });
    var amt = h('input', { class: 'an-input num', id: 'exAmt', type: 'number', step: '0.001', value: pre ? pre.amount : '' });
    var pk = J.picker('expense', [0, 0]);
    function drSel() { return pk.el.querySelectorAll('select')[0]; }
    function applyCat() { var s = drSel(); if (s) s.value = S.catAccount(cat.value); }
    applyCat();
    function bindDr() { var s = drSel(); if (s && !s.__jmCatBound) { s.__jmCatBound = true; s.addEventListener('change', function () { S.catAcct[cat.value] = s.value; S.saveCatAcct(); }); } }
    bindDr();
    function upd() { var a = r3(parseFloat(amt.value)) || 0; pk.el.parentNode && pk.el.parentNode.replaceChild((pk = J.picker('expense', [a, a])).el, pk.el); applyCat(); bindDr(); }
    amt.addEventListener('input', function () { var a = r3(parseFloat(amt.value)) || 0; pk.set([a, a]); });
    cat.addEventListener('change', upd);
    var pkHost = h('div', {}, [pk.el]); var inv = h('input', { type: 'checkbox', id: 'exInv' }), err = h('div', { class: 'an-err' });
    var b = h('div'); [f('Date', date), f('Category', cat), f('Description', desc), f('Amount (KWD)', amt), pkHost, h('div', { class: 'an-field' }, [h('label', {}, [inv, ' Invoice attached (optional)'])]), err].forEach(function (x) { b.appendChild(x); });
    J.modal(pre ? 'Record recurring expense' : 'Add expense', b, [{ label: 'Cancel' }, { label: pre ? 'Confirm and record' : 'Add expense', cls: 'primary', fn: function () {
      var a = r3(parseFloat(amt.value)); if (!(a > 0) || !desc.value.trim() || !date.value) { err.textContent = 'Date, description and amount are required'; return false; }
      book({ date: date.value, cat: cat.value, desc: desc.value.trim(), amount: a, lines: pk.lines(), from: pk.lines().some(function (l) { return l.cr && /Cash/.test(l.acct); }) ? 'cash' : 'bank', invoice: inv.checked, rid: pre ? pre.id : '' });
      if (pre) S.recurring.filter(function (r) { return r.id === pre.id; })[0].lastRecorded = date.value.slice(0, 7);
      J.toast('Expense recorded'); S.emit();
    } }]);
  }
  // The expense form (manual p.557): category, description, frequency, cost and
  // the day it is due — a yearly one also has its month. Every field is required.
  function expenseForm(pre, close) {
    var cat = h('input', { class: 'an-input', id: 'rfCat', value: pre ? pre.cat : '', placeholder: 'Rent, Licences…' });
    var desc = h('input', { class: 'an-input wide', id: 'rfDesc', value: pre ? pre.name : '', placeholder: 'What the cost is' });
    var freq = h('select', { class: 'an-select', id: 'rfFreq' }, ['Monthly', 'Yearly'].map(function (f) { var o = h('option', { text: f }); if (pre && pre.freq === f) o.selected = true; return o; }));
    var cost = h('input', { class: 'an-input num', id: 'rfCost', type: 'number', step: '0.001', min: '0', value: pre ? pre.amount : '' });
    var day = h('input', { class: 'an-input num', id: 'rfDay', type: 'number', min: '1', max: '31', value: pre ? pre.day : '1' });
    var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    var month = h('select', { class: 'an-select', id: 'rfMonth' }, MONTHS.map(function (m, i) { var o = h('option', { value: String(i + 1), text: m }); if (pre && Number(pre.month) === i + 1) o.selected = true; return o; }));
    var monthRow = h('div', { class: 'an-field', id: 'rfMonthRow', style: freq.value === 'Yearly' ? '' : 'display:none' }, [h('label', { text: 'Due month' }), month]);
    freq.addEventListener('change', function () { monthRow.style.display = freq.value === 'Yearly' ? '' : 'none'; });
    var err = h('div', { class: 'an-err' });
    var b = h('div', {}, [h('div', { class: 'an-field' }, [h('label', { text: 'Category' }), cat]), h('div', { class: 'an-field' }, [h('label', { text: 'Description' }), desc]),
      h('div', { class: 'an-row2' }, [h('div', { class: 'an-field' }, [h('label', { text: 'Frequency' }), freq]), h('div', { class: 'an-field' }, [h('label', { text: 'Cost (KWD)' }), cost])]),
      h('div', { class: 'an-row2' }, [h('div', { class: 'an-field' }, [h('label', { text: 'Due day (1-31)' }), day]), monthRow]), err]);
    J.modal(pre ? 'Edit expense' : 'Add expense', b, [{ label: 'Cancel' }, { label: pre ? 'Save changes' : 'Add expense', cls: 'primary', fn: function () {
      var a = r3(parseFloat(cost.value)), d = parseInt(day.value, 10);
      if (!cat.value.trim() || !desc.value.trim() || !(a > 0) || !(d >= 1 && d <= 31)) { err.textContent = 'Every field is required: category, description, cost and due day.'; return false; }
      if (pre) { pre.cat = cat.value.trim(); pre.name = desc.value.trim(); pre.freq = freq.value; pre.amount = a; pre.day = d; if (freq.value === 'Yearly') pre.month = parseInt(month.value, 10); }
      else {
        S.recurring.push({ id: 'R-' + (S._rec = (S._rec || 3) + 1), cat: cat.value.trim(), name: desc.value.trim(), freq: freq.value, amount: a, day: d, month: freq.value === 'Yearly' ? parseInt(month.value, 10) : null, invoices: [], lastRecorded: '' });
      }
      J.toast(pre ? 'Expense saved' : 'Expense added'); S.emit();
    } }]);
  }

  // Make invoice (manual pp. 549-556): one occurrence becomes a money-out entry
  // with its invoice file, for the period it is made in.
  function invoiceModal(r) {
    var st = S.recState(r);
    var amt = h('input', { class: 'an-input num', id: 'invAmt', type: 'number', step: '0.001', min: '0', value: r.amount });
    var date = h('input', { class: 'an-input', id: 'invDate', type: 'date', value: S.TODAY });
    var from = h('select', { class: 'an-select', id: 'invFrom' }, [h('option', { value: '', text: 'Choose…' }), h('option', { value: 'Cash', text: 'Cash' }), h('option', { value: 'Bank', text: 'Bank' })]);
    var file = h('input', { class: 'an-input', id: 'invFile', placeholder: 'invoice.pdf' });
    var err = h('div', { class: 'an-err' });
    var b = h('div', {}, [h('p', { class: 'an-note', text: r.name + ' · ' + r.cat + ' · ' + r.freq + (r.freq === 'Yearly' ? ' (month ' + (r.month || 1) + ')' : '') + ' · due day ' + r.day + ' · next ' + st.next }),
      h('div', { class: 'an-row2' }, [h('div', { class: 'an-field' }, [h('label', { text: 'Amount (KWD)' }), amt]), h('div', { class: 'an-field' }, [h('label', { text: 'Date' }), date])]),
      h('div', { class: 'an-field' }, [h('label', { text: 'Paid from' }), from]),
      h('div', { class: 'an-field' }, [h('label', { text: 'Invoice file (optional)' }), file]), err]);
    J.modal('Make invoice', b, [{ label: 'Cancel' }, { label: 'Create invoice entry', cls: 'primary', fn: function () {
      var a = r3(parseFloat(amt.value));
      if (!(a > 0)) { err.textContent = 'Type the amount.'; return false; }
      if (!from.value) { err.textContent = 'Choose where the money went: Cash or Bank.'; return false; }
      var x = S.makeInvoice(r, { amount: a, date: date.value || S.TODAY, from: from.value, invoice: !!file.value.trim() });
      if (!x) { err.textContent = 'This expense cannot be invoiced.'; return false; }
      J.toast('Invoice ' + x.id + ' created — ' + S.periodLabel(x.date)); S.emit();
    } }]);
  }

  function expenseDetails(r) {
    var inv = (r.invoices || []).slice().reverse();
    var b = h('div', {}, [h('p', { class: 'an-note', text: r.cat + ' · ' + r.freq + (r.freq === 'Yearly' ? ' (month ' + (r.month || 1) + ')' : '') + ' · due day ' + r.day + ' · ' + money(r.amount) + ' KWD' }),
      h('h4', { style: 'margin:10px 0 6px;font-size:.8rem;color:#9BA3C2', text: 'Invoice history' }),
      inv.length ? h('table', { class: 'an-table' }, [h('thead', {}, [h('tr', {}, ['Date', 'Period', 'Amount', 'Recorded', 'File'].map(function (t) { return h('th', { text: t }); }))]),
        h('tbody', {}, inv.map(function (i) { var e = S.entry(i.entry); return h('tr', {}, [h('td', { text: i.date }), h('td', { text: i.period }), h('td', { class: 'an-num', text: money(i.amount) }), h('td', { text: e ? (e.void ? 'Voided' : (e.state === 'recorded' ? 'Recorded' : 'To review')) : '-' }), h('td', { text: i.invoice ? '📎 file' : '-' })]); }))])
        : h('div', { class: 'an-hint', text: 'No invoice made yet.' })]);
    J.modal(r.name, b, [{ label: 'Close' }]);
  }

  function render(el) {
    el.appendChild(h('div', { class: 'an-head' }, [h('h2', { text: 'Expenses' }), h('div', { class: 'an-actions' }, [
      inner === 'rec'
        ? h('button', { class: 'an-btn primary', id: 'btnAddRec', text: '+ Add recurring expense', onclick: function () { expenseForm(null); } })
        : h('button', { class: 'an-btn primary', id: 'btnAddExp', text: '+ Add expense', onclick: function () { addModal(null); } })])]));
    var tabs = h('div', { class: 'an-inner' });
    [['exp', 'Expenses'], ['rec', 'Recurring']].forEach(function (t) { tabs.appendChild(h('button', { class: 'an-chip' + (inner === t[0] ? ' active' : ''), 'data-inner': t[0], text: t[1], onclick: function () { inner = t[0]; S.emit(); } })); });
    el.appendChild(tabs);
    var tb = h('tbody'), table;
    if (inner === 'exp') {
      S.expenses.forEach(function (x) {
        var e = S.entry(x.entry);
        tb.appendChild(h('tr', { 'data-exp': x.id }, [h('td', { text: x.id }), h('td', { class: 'an-nowrap', text: x.date }), h('td', { text: x.cat }), h('td', { text: x.desc }), h('td', { class: 'an-num', text: money(x.amount) }), h('td', { text: x.from === 'cash' ? 'Cash' : 'Bank' }),
          h('td', { text: x.invoice ? 'Yes' : '-' }), h('td', {}, [e && e.void ? h('span', { class: 'an-badge bad', text: 'Voided' }) : h('button', { class: 'an-btn small danger', 'data-act': 'undo-exp', text: 'Void', onclick: function () { S.remove(x.entry, 'Expense ' + x.id + ' voided'); J.toast('Expense ' + x.id + ' voided'); S.emit(); } })])]));
      });
      table = h('table', { class: 'an-table', id: 'anExpenses' }, [h('thead', {}, [h('tr', {}, ['#', 'Date', 'Category', 'Description', 'Amount', 'Paid from', 'Invoice', ''].map(function (t, i) { return h('th', { class: i === 4 ? 'an-num' : '', text: t }); }))]), tb]);
    } else {
      S.recurring.forEach(function (r) {
        var st = S.recState(r);
        var badge = r.disabled ? h('span', { class: 'an-badge', text: 'Disabled' })
          : h('span', { class: 'an-badge ' + (st.due ? 'warn' : (st.invoiced ? 'ok' : '')), text: st.label });
        var acts = h('div', { class: 'an-btnrow' }, [
          h('button', { class: 'an-btn small primary', 'data-act': 'invoice', disabled: !!r.disabled, text: '🧾 Invoice', onclick: function () { invoiceModal(r); } }),
          h('button', { class: 'an-btn small', 'data-act': 'details', text: 'Details', onclick: function () { expenseDetails(r); } }),
          h('button', { class: 'an-btn small', 'data-act': 'edit', text: 'Edit', onclick: function () { expenseForm(r); } }),
          h('button', { class: 'an-btn small' + (r.disabled ? '' : ' danger'), 'data-act': 'toggle', text: r.disabled ? 'Enable' : 'Disable', onclick: function () {
            if (!r.disabled && !confirm('Disable this expense? It stops being due; its history is kept.')) return;
            r.disabled = !r.disabled; J.toast(r.disabled ? 'Expense disabled' : 'Expense enabled'); S.emit();
          } })
        ]);
        tb.appendChild(h('tr', { 'data-rec': r.id, class: r.disabled ? 'an-dim' : '' }, [h('td', { text: r.cat }), h('td', { text: r.name }), h('td', { class: 'an-num', text: money(r.amount) }),
          h('td', { text: r.freq === 'Yearly' ? 'Yearly · month ' + (r.month || 1) + ', day ' + r.day : 'Monthly · day ' + r.day }),
          h('td', {}, [badge, h('div', { class: 'an-hint', text: 'next ' + st.next })]), h('td', {}, [acts])]));
      });
      table = h('table', { class: 'an-table', id: 'anRecurring' }, [h('thead', {}, [h('tr', {}, ['Category', 'Item', 'Cost', 'Schedule', 'This period', ''].map(function (t, i) { return h('th', { class: i === 2 ? 'an-num' : '', text: t }); }))]), tb]);
    }
    el.appendChild(h('div', { class: 'an-tablewrap' }, [table]));
    el.appendChild(h('p', { class: 'an-note', text: inner === 'rec' ? 'This period reads Due when the due day has come and no invoice is made for it, and ✓ Invoiced once one is. The panel never sends a reminder — this column is the reminder. Invoices already made keep their own amount and period.' : 'Default account is Bank; you can pick Cash. Salaries are in Employees.' }));
  }
  J.register('expenses', { label: 'Expenses', render: render });
})();

