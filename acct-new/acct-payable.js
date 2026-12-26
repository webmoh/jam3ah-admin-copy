/* acct-payable.js — Accounting → Payable (REPLACES Payroll).
   One row per teacher: total of open bills, [Mark transfer], [Invoices].
   Bills come from Lectures → Teacher button (Dr Teacher cost / Cr 2200).
   Mark transfer: the full open amount is pre-filled and editable. A lower amount
   closes bills oldest first (the last one is part-paid). A higher amount is
   blocked. Date and reference are typed by hand. Entry: Dr 2200 Teacher payables
   / Cr Bank. Undo deletes the transfer entry, reopens the bills, writes the Audit
   log. Invoices → Cancel bill: books a REVERSING entry (Dr 2200 / Cr Teacher cost), needs a
   written reason, goes to the Audit log. Undo cancel deletes the reversing entry.
   The old Payroll settings (due day) are kept below. */
(function () {
  var J = window.JamAcctNew, S = J.store, U = J.util, h = U.h, A = U.A, money = U.money, r3 = U.r3;
  // extra fake bills so the tab has something to show
  [['t1', 3001, 'Student A', '2026-11-24', 9], ['t1', 3002, 'Student B', '2026-11-25', 12.75], ['t2', 3003, 'Student C', '2026-11-26', 20]].forEach(function (b) {
    var id = S.postOp('teacher', { type: 'lecture', ref: b[1], label: 'Lectures #' + b[1] }, b[3], 'Class #' + b[1] + ' teacher bill', [{ acct: A.tcost, dr: b[4] }, { acct: A.tpay, cr: b[4] }]);
    S.bills.push({ id: 'B-' + (S._bill++), lec: b[1], tid: b[0], lesson: 'Class #' + b[1] + ' ' + b[2], date: b[3], amount: b[4], paid: 0, entry: id });
    var l = S.lectures.filter(function (x) { return x.n === b[1]; })[0]; if (l) l.rec.teacher = id;
  });
  var shown = null;
  function open(tid) { return S.bills.filter(function (b) { return b.tid === tid && !b.cancelled && b.amount - b.paid > 0.0005; }).sort(function (a, b) { return a.date < b.date ? -1 : 1; }); }
  function owed(tid) { var t = 0; open(tid).forEach(function (b) { t += b.amount - b.paid; }); return r3(t); }
  function tname(id) { return S.teachers.filter(function (t) { return t.id === id; })[0].name; }

  function cancelBill(b) {
    var reason = h('input', { class: 'an-input wide', id: 'cbReason', placeholder: 'Why is this bill cancelled?' }), err = h('div', { class: 'an-err' });
    var pk = J.picker('bill_cancel', [b.amount, b.amount]);
    var body = h('div', {}, [h('p', { class: 'an-note', text: b.lesson + ' / bill ' + money(b.amount) + ' KWD. Books a REVERSING entry; the original entry stays.' }), h('div', { class: 'an-field' }, [h('label', { text: 'Reason (required)' }), reason]), pk.el, err]);
    J.modal('Cancel teacher bill', body, [{ label: 'Back' }, { label: 'Cancel bill', cls: 'danger', fn: function () {
      if (!reason.value.trim()) { err.textContent = 'A reason is required'; return false; }
      b.eCancel = S.postOp('bill_cancel', { type: 'billcancel', ref: b.id, label: 'Bill cancel ' + b.id }, S.TODAY, 'Cancelled teacher bill: ' + b.lesson + ' (' + reason.value.trim() + ')', pk.lines());
      b.cancelled = true; b.reason = reason.value.trim(); S.log('Teacher bill cancelled', b.lesson + ': ' + b.reason, 'Payable'); S.audit[0].why = b.reason; S.audit[0].entry = b.eCancel;
      J.toast('Bill cancelled, reversing entry booked'); S.emit();
    } }]);
  }

  function transfer(t) {
    var total = owed(t.id), amt = h('input', { class: 'an-input num', id: 'trAmt', type: 'number', step: '0.001', value: total });
    var date = h('input', { class: 'an-input', id: 'trDate', type: 'date', value: S.TODAY }), ref = h('input', { class: 'an-input wide', id: 'trRef', placeholder: 'Bank reference' });
    // The owner (2026-12-26): the transfer says where the money came from.
    var from = h('select', { class: 'an-select', id: 'trFrom' }, [h('option', { value: '', text: 'Choose…' }), h('option', { value: 'Cash', text: 'Cash' }), h('option', { value: 'Bank', text: 'Bank' })]);
    var err = h('div', { class: 'an-err' }), prev = h('div'), pk = J.picker('transfer', [0, 0]), pkHost = pk.el;
    function upd() { prev.innerHTML = ''; var a = r3(parseFloat(amt.value)); if (!(a > 0)) { pk.set([0, 0]); return; } pk.set([a, a]); var left = a, rows = [];
      open(t.id).forEach(function (b) { if (left <= 0) return; var need = r3(b.amount - b.paid), p = Math.min(need, left); left = r3(left - p); rows.push(b.lesson + ': ' + (p < need ? 'part ' : 'full ') + money(p)); });
      prev.appendChild(h('div', { class: 'an-hint', text: 'Closes oldest first: ' + rows.join(' / ') })); }
    amt.addEventListener('input', upd); upd();
    var b = h('div', {}, [h('p', { class: 'an-note', text: t.name + ' / open ' + money(total) + ' KWD' }),
      h('div', { class: 'an-field' }, [h('label', { text: 'Amount (KWD)' }), amt]), h('div', { class: 'an-field' }, [h('label', { text: 'Paid from' }), from]), h('div', { class: 'an-field' }, [h('label', { text: 'Transfer date' }), date]), h('div', { class: 'an-field' }, [h('label', { text: 'Reference' }), ref]), prev, pkHost, err]);
    J.modal('Mark transfer', b, [{ label: 'Cancel' }, { label: 'Record transfer', cls: 'primary', fn: function () {
      var a = r3(parseFloat(amt.value)); if (!(a > 0)) { err.textContent = 'Enter an amount'; return false; }
      if (a > total + 0.0005) { err.textContent = 'More than the open ' + money(total) + ' KWD. Not allowed.'; return false; }
      if (!from.value) { err.textContent = 'Choose where the money went: Cash or Bank.'; return false; }
      if (!date.value || !ref.value.trim()) { err.textContent = 'Date and reference are required'; return false; }
      var id = 'T-' + (S._tr++), alloc = [], left = a;
      open(t.id).forEach(function (bl) { if (left <= 0) return; var p = Math.min(r3(bl.amount - bl.paid), left); left = r3(left - p); bl.paid = r3(bl.paid + p); alloc.push({ bill: bl, amt: p }); });
      var acctOut = from.value === 'Cash' ? A.cash : A.bank;
      var lines = pk.lines().map(function (l) { return l.cr ? { acct: acctOut, cr: l.cr } : l; });
      var e = S.postOp('transfer', { type: 'transfer', ref: id, label: 'Transfer ' + id }, date.value, 'Teacher transfer: ' + t.name + ' / ' + from.value + ' / ' + ref.value.trim(), lines);
      S.transfers.unshift({ id: id, tid: t.id, name: t.name, amount: a, date: date.value, ref: ref.value.trim(), from: from.value, entry: e, alloc: alloc });
      J.toast('Transfer recorded'); S.emit();
    } }]);
  }
  function undo(x) { x.alloc.forEach(function (a) { a.bill.paid = r3(a.bill.paid - a.amt); }); S.remove(x.entry, 'Transfer ' + x.id + ' undone, bills reopened'); S.transfers.splice(S.transfers.indexOf(x), 1); S.emit(); }

  function render(el) {
    el.appendChild(h('div', { class: 'an-head' }, [h('h2', { text: 'Payable' }), h('span', { class: 'an-note', style: 'margin:0', text: 'Replaces Payroll. What we owe each teacher.' })]));
    var tb = h('tbody'), grand = 0;
    S.teachers.forEach(function (t) {
      var o = owed(t.id); grand += o;
      tb.appendChild(h('tr', { 'data-teacher': t.id }, [h('td', { text: t.name }), h('td', { class: 'an-num', text: String(open(t.id).length) }), h('td', { class: 'an-num', text: money(o) }),
        h('td', {}, [h('div', { class: 'an-btnrow' }, [h('button', { class: 'an-btn small primary', 'data-act': 'transfer', disabled: o <= 0, text: 'Mark transfer', onclick: function () { transfer(t); } }),
          h('button', { class: 'an-btn small', 'data-act': 'invoices', text: 'Invoices', onclick: function () { shown = shown === t.id ? null : t.id; S.emit(); } })])])]));
      if (shown === t.id) {
        var inb = h('tbody'); S.bills.filter(function (b) { return b.tid === t.id; }).forEach(function (b) { inb.appendChild(h('tr', {}, [h('td', { text: b.date }), h('td', { text: b.lesson }), h('td', { class: 'an-hint', text: b.basis || '' }), h('td', { class: 'an-num', text: money(b.amount) }), h('td', { class: 'an-num', text: money(b.paid) }), h('td', { class: 'an-num', text: b.cancelled ? '-' : money(b.amount - b.paid) }), h('td', {}, [b.cancelled ? h('span', {}, [h('span', { class: 'an-badge bad', text: 'Cancelled: ' + b.reason }), ' ', h('button', { class: 'an-btn small danger', 'data-act': 'undo-cancel', text: 'Undo cancel', onclick: function () { S.remove(b.eCancel, 'Cancel of bill ' + b.id + ' undone'); b.cancelled = false; b.eCancel = null; b.reason = ''; S.emit(); } })]) : h('button', { class: 'an-btn small', 'data-act': 'cancel-bill', 'data-bill': b.id, disabled: b.paid > 0, title: b.paid > 0 ? 'Part or fully paid: undo the transfer first' : '', text: 'Cancel bill', onclick: function () { cancelBill(b); } })])])); });
        tb.appendChild(h('tr', { class: 'an-hl', id: 'anBills' }, [h('td', { colspan: 4 }, [h('table', { class: 'an-table' }, [h('thead', {}, [h('tr', {}, ['Class date', 'Class', 'Rate used', 'Bill', 'Paid', 'Open', ''].map(function (x, i) { return h('th', { class: i > 2 ? 'an-num' : '', text: x }); }))]), inb])])]));
      }
    });
    el.appendChild(h('div', { class: 'an-strip' }, [h('div', { class: 'an-stat' }, [h('b', { id: 'anOwed', text: money(grand) + ' KWD' }), h('span', { text: 'Total open teacher bills' })])]));
    el.appendChild(h('div', { class: 'an-tablewrap' }, [h('table', { class: 'an-table', id: 'anPayable' }, [h('thead', {}, [h('tr', {}, ['Teacher', 'Open bills', 'Open amount (KWD)', ''].map(function (x, i) { return h('th', { class: i === 1 || i === 2 ? 'an-num' : '', text: x }); }))]), tb])]));
    var hb = h('tbody'); S.transfers.forEach(function (x) { hb.appendChild(h('tr', {}, [h('td', { text: x.id }), h('td', { text: x.date }), h('td', { text: x.name }), h('td', { class: 'an-num', text: money(x.amount) }), h('td', { text: x.from || '—' }), h('td', { text: x.ref }), h('td', {}, [h('button', { class: 'an-btn small danger', 'data-act': 'undo-transfer', text: 'Undo', onclick: function () { undo(x); } })])])); });
    el.appendChild(h('div', { class: 'an-card' }, [h('h3', { text: 'Transfers made' }), S.transfers.length ? h('table', { class: 'an-table', id: 'anTransfers' }, [h('thead', {}, [h('tr', {}, ['#', 'Date', 'Teacher', 'Amount', 'Paid from', 'Reference', ''].map(function (x, i) { return h('th', { class: i === 3 ? 'an-num' : '', text: x }); }))]), hb]) : h('div', { class: 'an-hint', text: 'None yet.' })]));
    var dd = h('input', { class: 'an-input num', type: 'number', min: 1, max: 28, value: S.payrollDueDay, id: 'dueDay' }); dd.addEventListener('change', function () { S.payrollDueDay = parseInt(dd.value, 10); });
    el.appendChild(h('div', { class: 'an-card' }, [h('h3', { text: 'Settings kept from Payroll' }), h('div', { class: 'an-field' }, [h('label', { text: 'Due day of month' }), dd])]));
  }
  J.register('payable', { label: 'Payable', tag: 'replaces Payroll', render: render });
})();

