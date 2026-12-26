/* ═══════════════════════════════════════════════════════════════════════════
   acct-paylinks.js — Accounting → Payment links. KEPT AS TODAY, plus 3 buttons.
   The list, columns, filters and statuses are today's. Do NOT rebuild them.
   Added (owner, 2026-11-30): per-row Refund, "+ Add Wamd payment", and
   "Mark payout received". The amount on a link is the GROSS amount, before the
   gateway takes its fee; the fee is booked when the payout reaches the bank.

   Entries written here (Dr / Cr):
   • Link paid (already automatic today)  Dr Gateway (uncleared) / Cr Student credit balances 2100
   • Payout received   Dr Bank (received) + Dr Gateway fee expense / Cr Gateway (uncleared)
   • Wamd payment      Dr Bank (received) + Dr Gateway fee expense / Cr Student credit balances 2100
   • Refund            Dr Student credit balances 2100 / Cr Bank (or Gateway uncleared if no payout yet)
                       + if the class was completed: Dr Revenue / Cr 2100 (separate entry)
   • A refund never touches teacher dues. Cancelling a teacher bill is a separate action in Payable.
   Refunds can be partial. The gateway fee is never returned.
   ═══════════════════════════════════════════════════════════════════════════ */
(function () {
  var J = window.JamAcctNew, S = J.store, U = J.util, h = U.h, A = U.A, money = U.money, r3 = U.r3;
  var statusFilter = 'All Statuses', purposeFilter = 'All purposes', searchQ = '';

  function up(gw) { return gw === 'Deema' ? A.deema : A.payzah; }
  function field(label, input, hint) { return h('div', { class: 'an-field' }, [h('label', { text: label }), input, hint ? h('div', { class: 'an-hint', text: hint }) : null]); }

  function refundModal(p) {
    var left = r3(p.amount - p.refunded), amt = h('input', { class: 'an-input num', type: 'number', step: '0.001', min: '0', max: left, value: left, id: 'rfAmount' });
    var completed = h('input', { type: 'checkbox', id: 'rfCompleted', checked: !!(p.lec && (S.lectures.filter(function (l) { return l.n === p.lec; })[0] || {}).rec.student) });
    var err = h('div', { class: 'an-err' }), body = h('div');
    body.appendChild(h('p', { class: 'an-note', text: p.title + ' / ' + p.customer + ' / gross ' + money(p.amount) + ' KWD / already refunded ' + money(p.refunded) }));
    var pkR = J.picker('refund', [left, left], p.payout ? null : { 1: up(p.gw) }), pkV = J.picker('refund_rev', [0, 0]);
    function updR() { var a = r3(parseFloat(amt.value)) || 0; pkR.set([a, a]); pkV.set(completed.checked ? [a, a] : [0, 0]); }
    amt.addEventListener('input', updR);
    body.appendChild(field('Refund amount (KWD, partial allowed)', amt, 'The gateway fee is not returned. The company bears it.'));
    body.appendChild(h('div', { class: 'an-field' }, [h('label', {}, [completed, ' The class was already completed (revenue is booked): also refund the revenue']), h('div', { class: 'an-hint', text: 'This adds a separate revenue entry (Dr Revenue / Cr Student credit balances).' })]));
    body.appendChild(h('p', { class: 'an-note', text: 'A customer refund does not touch teacher dues. A teacher bill is cancelled separately in Payable → Invoices.' }));
    var tb = h('div');
    body.appendChild(pkR.el); body.appendChild(pkV.el); completed.addEventListener('change', updR); updR(); body.appendChild(err);
    J.modal('Refund to customer', body, [{ label: 'Close' }, { label: 'Refund', cls: 'primary', fn: function () {
      var a = r3(parseFloat(amt.value));
      if (!(a > 0) || a > left + 0.0005) { err.textContent = 'Amount must be between 0.001 and ' + money(left); return false; }
      var src = { type: 'refund', ref: p.id, label: 'Refund (' + p.id + ')' };
            var e1 = S.postOp('refund', src, S.TODAY, 'Refund to ' + p.customer, pkR.lines());
      var e2 = null;
      if (completed.checked) e2 = S.postOp('refund_rev', src, S.TODAY, 'Revenue refund (' + p.customer + ')', pkV.lines());
      p.refunded = r3(p.refunded + a); if (!p.payout) p.refUncl = r3((p.refUncl || 0) + a);
      (p.refunds = p.refunds || []).push({ a: a, e1: e1, e2: e2 });
      // the money came back, so the commission it earned goes back with it
      S.reverseCommission(p.by || 'Staff A', a, { type: 'commission', ref: p.id, label: 'Payment link ' + p.id }, 'refund on ' + p.id);
      J.toast('Refund of ' + money(a) + ' booked'); S.emit();
    } }]);
  }

  function wamdModal() {
    var cust = h('input', { class: 'an-input wide', placeholder: 'Student name', id: 'wmCustomer' });
    var gross = h('input', { class: 'an-input num', type: 'number', step: '0.001', min: '0', id: 'wmGross' });
    var date = h('input', { class: 'an-input', type: 'date', value: S.TODAY, id: 'wmDate' });
    var ref = h('input', { class: 'an-input wide', placeholder: 'Bank statement line', id: 'wmRef' });
    var pk = J.picker('wamd', [0, 0, 0]), prev = pk.el, err = h('div', { class: 'an-err' });
    var rate = S.feeFor('Wamd', 'Every payment');
    function upd() { var g = r3(parseFloat(gross.value)); if (!(g > 0)) { pk.set([0, 0, 0]); return; } var f = S.fee('Wamd', 'Every payment', g); pk.set([r3(g - f), f, g]); }
    gross.addEventListener('input', upd);
    var body = h('div'); body.appendChild(field('Student', cust)); body.appendChild(field('Amount on the statement before fee (KWD)', gross, 'Wamd fee is fixed in Settings: ' + rate.pct + '% + ' + money(rate.fixed) + ' KWD.'));
    body.appendChild(field('Statement date', date)); body.appendChild(field('Reference', ref)); body.appendChild(prev); body.appendChild(err);
    J.modal('Add Wamd payment (from bank statement)', body, [{ label: 'Cancel' }, { label: 'Add payment', cls: 'primary', fn: function () {
      var g = r3(parseFloat(gross.value)); if (!cust.value.trim() || !(g > 0)) { err.textContent = 'Student and amount are required'; return false; }
      var f = S.fee('Wamd', 'Every payment', g), id = 'PL-W' + (S.links.length + 1);
      var p = { id: id, title: 'Wamd payment' + (ref.value ? ' / ' + ref.value : ''), customer: cust.value.trim(), purpose: 'Custom', amount: g, status: 'Paid', gw: 'Wamd', method: 'Every payment', date: date.value, payout: true, refunded: 0, manual: true };
      p.eCollect = S.postOp('wamd', { type: 'wamd', ref: id, label: 'Wamd payment ' + id }, date.value, 'Wamd payment from ' + p.customer, pk.lines());
      S.links.unshift(p); J.toast('Wamd payment added'); S.emit();
    } }]);
  }

  // Cancelling a link that was never paid — the platform's own rule: nothing is
  // written while a link is unpaid, so cancelling moves no money and no hours.
  function cancelModal(p) {
    var why = h('input', { class: 'an-input wide', placeholder: 'Why is it being cancelled?', id: 'plCancelWhy' });
    var body = h('div');
    body.appendChild(h('p', { class: 'an-note', text: p.id + ' / ' + p.title + ' / ' + p.customer + ' / ' + money(p.amount) + ' KWD — not paid yet.' }));
    body.appendChild(h('p', { class: 'an-note', text: 'Nothing is written in the books while a link is unpaid, so cancelling it moves no money, no hours and no balance. The link stays in this list as Cancelled.' }));
    body.appendChild(field('Reason', why));
    J.modal('Cancel this payment link?', body, [{ label: 'Keep it' }, { label: 'Cancel link', cls: 'primary', fn: function () {
      p.status = 'Cancelled';
      p.cancelledWhy = why.value.trim();
      p.cancelledOn = S.TODAY;
      if (p.lec) {
        var l = S.lectures.filter(function (x) { return x.n === p.lec; })[0];
        if (l && !l.paidBy) { l.pay = 'Unpaid — link cancelled'; l.link = null; }
      }
      J.toast('Link ' + p.id + ' cancelled — nothing was written');
      S.emit();
    } }]);
  }

  function payoutModal() {
    var gw = h('select', { class: 'an-select', id: 'poGw' }, [h('option', { text: 'Payzah' }), h('option', { text: 'Deema' })]);
    var list = h('div'), recv = h('input', { class: 'an-input num', type: 'number', step: '0.001', id: 'poRecv' });
    var date = h('input', { class: 'an-input', type: 'date', value: S.TODAY, id: 'poDate' }), prev = h('div'), pkHost = h('div'), pk = J.picker('payout_Payzah', [0, 0, 0]), err = h('div', { class: 'an-err' }), boxes = [];
    pkHost.appendChild(pk.el);
    function sel() { return boxes.filter(function (b) { return b.el.checked; }).map(function (b) { return b.p; }); }
    function calc() {
      var ps = sel(), gross = 0, exp = 0; ps.forEach(function (p) { var g = r3(p.amount - (p.refUncl || 0)); gross += g; exp += g - S.fee(p.gw, p.method, p.amount); });
      gross = r3(gross); exp = r3(exp); prev.innerHTML = '';
      if (!ps.length) { pk.set([0, 0, 0]); return; }
      if (document.activeElement !== recv && !recv._touched) recv.value = exp;
      var got = r3(parseFloat(recv.value) || 0);
      prev.appendChild(h('div', { class: 'an-hint', text: 'Expected from rates: ' + money(exp) + ' KWD. Fee booked = gross - received = ' + money(gross - got) + ' KWD.' + (Math.abs(got - exp) > 0.0005 ? ' (Differs from the rate-based fee by ' + money(Math.abs(got - exp)) + '.)' : '') }));
      pk.set([got, r3(gross - got), gross]);
    }
    function fill() {
      list.innerHTML = ''; boxes = []; recv._touched = false; pk = J.picker('payout_' + gw.value, [0, 0, 0]); pkHost.innerHTML = ''; pkHost.appendChild(pk.el);
      var ps = S.links.filter(function (p) { return p.status === 'Paid' && !p.payout && p.gw === gw.value; });
      if (!ps.length) list.appendChild(h('div', { class: 'an-hint', text: 'No paid ' + gw.value + ' links waiting for a payout.' }));
      ps.forEach(function (p) { var c = h('input', { type: 'checkbox', checked: true, 'data-link': p.id }); c.addEventListener('change', calc); boxes.push({ el: c, p: p });
        list.appendChild(h('div', {}, [c, ' ' + p.id + ' / ' + p.customer + ' / ' + money(p.amount) + ' KWD'])); });
      calc();
    }
    gw.addEventListener('change', fill); recv.addEventListener('input', function () { recv._touched = true; calc(); });
    var body = h('div'); body.appendChild(field('Gateway', gw)); body.appendChild(field('Links in this payout', list)); body.appendChild(field('Amount received in the bank (KWD)', recv)); body.appendChild(field('Date', date)); body.appendChild(prev); body.appendChild(pkHost); body.appendChild(err);
    fill();
    J.modal('Mark payout received', body, [{ label: 'Cancel' }, { label: 'Record payout', cls: 'primary', fn: function () {
      var ps = sel(); if (!ps.length) { err.textContent = 'Select at least one link'; return false; }
      var gross = 0; ps.forEach(function (p) { gross += r3(p.amount - (p.refUncl || 0)); }); gross = r3(gross); var got = r3(parseFloat(recv.value));
      if (!(got > 0) || got > gross) { err.textContent = 'Received must be above 0 and not above ' + money(gross); return false; }
      var id = S.postOp('payout_' + gw.value, { type: 'payout', ref: ps.map(function (p) { return p.id; }).join(','), label: 'Payout (' + ps.map(function (p) { return p.id; }).join(', ') + ')' }, date.value, gw.value + ' payout received',
        pk.lines());
      ps.forEach(function (p) { p.payout = true; p.ePayout = id; });
      J.toast('Payout recorded, bank +' + money(got)); S.emit();
    } }]);
  }

  function undoPayout(id) { S.remove(id, 'Payout undone'); S.links.forEach(function (p) { if (p.ePayout === id) { p.payout = false; p.ePayout = null; } }); S.emit(); }
  function undoWamd(p) { if (p.refunded) { J.toast('Undo its refunds first'); return; } S.remove(p.eCollect, 'Wamd payment undone'); S.links.splice(S.links.indexOf(p), 1); S.emit(); }
  function undoRefund(p, r) { S.remove(r.e1, 'Refund undone'); if (r.e2) S.remove(r.e2, 'Revenue refund undone'); p.refunded = r3(p.refunded - r.a); if (!p.payout) p.refUncl = r3((p.refUncl || 0) - r.a); p.refunds.splice(p.refunds.indexOf(r), 1); S.emit(); }

  // A class paid by its link — the owner's rule (2026-12-26). Every step is
  // written where it lands, and the five steps are listed back on this screen.
  // Every active link is marked paid from here — a class link, a bundle link or a
  // top-up — and the gateway is chosen on the link itself (review 2026-12-26).
  function askPaid(p) {
    var gw = h('select', { class: 'an-select', id: 'mpGw' }, [h('option', { value: 'Payzah', text: 'Payzah' }), h('option', { value: 'Deema', text: 'Deema' })]);
    gw.value = p.gw || 'Payzah';
    var meth = h('select', { class: 'an-select', id: 'mpMethod' }, ['KNET', 'Card', 'Every payment'].map(function (x) { return h('option', { value: x, text: x }); }));
    meth.value = p.method || (gw.value === 'Deema' ? 'Every payment' : 'KNET');
    var info = h('p', { class: 'an-note' });
    function fee() {
      var f = S.fee(gw.value, meth.value, p.amount);
      info.textContent = p.id + ' / ' + p.customer + ' / ' + money(p.amount) + ' KWD — ' + gw.value + ' ' + meth.value + ' — the gateway fee is ' + money(f) + ' KWD, so ' + money(r3(p.amount - f)) + ' reaches the bank.';
    }
    gw.addEventListener('change', function () { meth.value = gw.value === 'Deema' ? 'Every payment' : 'KNET'; fee(); });
    meth.addEventListener('change', fee);
    fee();
    var body = h('div', {}, [
      h('div', { class: 'an-field' }, [h('label', { text: 'Gateway' }), gw]),
      h('div', { class: 'an-field' }, [h('label', { text: 'Method' }), meth]),
      info]);
    J.modal('Mark ' + p.id + ' paid', body, [{ label: 'Close' }, { label: 'Mark paid', cls: 'primary', fn: function () {
      p.gw = gw.value; p.method = meth.value;
      markPaid(p);
    } }]);
  }

  function markPaid(p) {
    var l = S.lectures.filter(function (x) { return x.n === p.lec; })[0];
    var r = S.payLink(p);
    if (r.blocked === 'not-on-bundle') {
      S.lastPay = { link: p.id, blocked: true, lec: p.lec, steps: [
        { k: 'Not on a bundle', t: 'Class #' + p.lec + ' has no bundle, so there are no hours to grant. Open question for the owner: where do the hours come from for a class that is not on a bundle?' }] };
      J.toast('Class #' + p.lec + ' is not on a bundle — nothing was changed');
      S.emit(); return;
    }
    var steps = [];
    steps.push({ k: '1. Money in', t: 'Entry ' + r.entry + ' — Dr ' + (p.gw === 'Deema' ? A.deema : A.payzah) + ' / Cr ' + A.stud + ' ' + money(p.amount) + ' KWD, source Payment link ' + p.id });
    if (r.paid) steps.push({ k: '2. Class paid', t: 'Class #' + p.lec + ' is now Paid ' + money(p.amount) + ' (Lectures, Payment column)' });
    if (r.granted) steps.push({ k: '3. Hours granted', t: '+' + r.granted.hours + ' h on ' + r.granted.bundle + ' to ' + r.granted.customer + ' — grant ' + r.granted.id + ', on the customer’s balance card' });
    if (r.used) steps.push({ k: '4. Hours used', t: '−' + (l ? l.hours : '') + ' h on ' + (l ? l.bundle : '') + ' — the class is done, so its hours leave the balance' });
    else if (l && l.bundle) steps.push({ k: '4. Hours used', t: 'Waiting: the class is ' + l.status + ', its hours leave the balance when it is done' });
    if (r.student) steps.push({ k: '5. Student pressed', t: 'Revenue booked by itself — entry ' + r.student + ', Lectures #' + p.lec + ' shows Student ✓' });
    S.lastPay = { link: p.id, lec: p.lec, steps: steps };
    J.toast('Link ' + p.id + ' paid — 5 steps written');
    S.emit();
  }

  // + New payment link — the price comes from Pricing (bundles and class prices),
  // the only price page; the link grants its bundle's hours when it is paid.
  function customers() {
    var seen = {}, out = [];
    S.lectures.forEach(function (l) { if (l.student && !seen[l.student]) { seen[l.student] = 1; out.push(l.student); } });
    S.links.forEach(function (p) { if (p.customer && !seen[p.customer]) { seen[p.customer] = 1; out.push(p.customer); } });
    return out.sort();
  }
  function newLinkModal() {
    var bundles = S.bundles.filter(function (b) { return b.active !== false; });
    var purpose = h('select', { class: 'an-select', id: 'nlPurpose' }, [h('option', { value: 'Bundle', text: 'Bundle' }), h('option', { value: 'Extra time', text: 'Extra time' }), h('option', { value: 'Custom', text: 'Custom amount' })]);
    var bundle = h('select', { class: 'an-select', id: 'nlBundle' }, bundles.map(function (b) { return h('option', { value: b.name, text: b.name + ' — ' + b.hours + ' h — ' + money(b.price) + ' KWD' }); }));
    var cust = h('select', { class: 'an-select', id: 'nlCust' }, customers().map(function (n) { return h('option', { value: n, text: n }); }));
    var amount = h('input', { class: 'an-input num', type: 'number', step: '0.001', min: '0' });
    var discType = h('select', { class: 'an-select', id: 'nlDiscType' }, [h('option', { value: '%', text: '%' }), h('option', { value: 'KWD', text: 'KWD' })]);
    var discVal = h('input', { class: 'an-input num', type: 'number', step: '0.001', min: '0', id: 'nlDisc', value: (S.pricing.discount && S.pricing.discount.value) || '' });
    if (S.pricing.discount && S.pricing.discount.type) discType.value = S.pricing.discount.type;
    var perH = h('div', { class: 'an-hint' }), err = h('div', { class: 'an-err' });
    function bundleOf() { return bundles.filter(function (b) { return b.name === bundle.value; })[0]; }
    var bundleRow = h('div', { class: 'an-field' }, [h('label', { text: 'Bundle (from Pricing)' }), bundle]);
    function sync() {
      var b = bundleOf(), show = purpose.value === 'Bundle';
      bundleRow.style.display = show ? '' : 'none';
      if (show && b) { amount.value = b.price; perH.textContent = b.hours + ' h · ' + r3(b.price / b.hours).toFixed(3) + ' KWD/h — the price on Pricing'; }
      else perH.textContent = purpose.value === 'Extra time' ? 'The amount is typed here; the class price per extra hour is on Pricing.' : 'Type the amount.';
    }
    purpose.addEventListener('change', sync); bundle.addEventListener('change', sync); sync();
    var body = h('div', {}, [h('p', { class: 'an-note', text: 'Prices come from Pricing, nowhere else. A bundle link grants its hours when it is paid; the class then takes them when it is done.' }),
      h('div', { class: 'an-field' }, [h('label', { text: 'What is it for?' }), purpose]), bundleRow, perH,
      h('div', { class: 'an-field' }, [h('label', { text: 'Student' }), cust]),
      h('div', { class: 'an-field' }, [h('label', { text: 'Price (KWD)' }), amount]),
      h('div', { class: 'an-field' }, [h('label', { text: 'Discount for this student' }), h('div', { class: 'an-btnrow' }, [discType, discVal]), h('div', { class: 'an-hint', text: 'A percentage or a fixed amount off the price. The price on Pricing is the starting discount.' })]), err]);
    J.modal('+ New payment link', body, [{ label: 'Cancel' }, { label: 'Create link', cls: 'primary', fn: function () {
      var a = r3(parseFloat(amount.value));
      if (!(a > 0)) { err.textContent = 'Type the amount.'; return false; }
      var b = bundleOf(), p = purpose.value;
      var dv = r3(parseFloat(discVal.value) || 0);
      var off = discType.value === 'KWD' ? Math.min(dv, a) : r3(a * dv / 100);
      var net = r3(a - off);
      var link = { id: 'PL-' + (S._pl = (S._pl || 300) + 1), title: (p === 'Bundle' && b ? b.name : p) + ' — ' + cust.value, customer: cust.value, purpose: p, amount: net, gross: a, disc: dv, discType: discType.value, status: 'Active', gw: '', method: '', date: S.TODAY, payout: false, refunded: 0 };
      if (p === 'Bundle' && b) link.grant = { customer: cust.value, bundle: b.name, hours: b.hours, what: b.name + ' bundle — ' + Number(b.hours).toFixed(1) + ' h' };
      S.links.unshift(link);
      S.log('Payment link created', link.id + ' · ' + link.title + ' · ' + money(net) + (off ? ' (discount ' + money(off) + ')' : ''), 'Payment links');
      J.toast('Link ' + link.id + ' created for ' + money(net) + ' KWD' + (off ? ', discount ' + money(off) : '')); S.emit();
    } }]);
  }

  function render(el) {
    el.appendChild(h('div', { class: 'an-actions', style: 'margin-bottom:10px' }, [
      h('button', { class: 'an-btn primary', id: 'btnNewLink', text: '+ New payment link', onclick: newLinkModal }),
      h('button', { class: 'an-btn primary', id: 'btnWamd', text: '+ Add Wamd payment', onclick: wamdModal }),
      h('button', { class: 'an-btn primary', id: 'btnPayout', text: 'Mark payout received', onclick: payoutModal })]));
    if (S.lastPay) {
      var lp = h('div', { class: 'an-card', id: 'anLastPay' }, [h('h3', { text: 'Last link paid — ' + S.lastPay.link + (S.lastPay.lec ? ' (class #' + S.lastPay.lec + ')' : '') })]);
      S.lastPay.steps.forEach(function (st) {
        lp.appendChild(h('div', { class: 'an-btnrow', style: 'margin:4px 0;align-items:flex-start' }, [
          h('span', { class: 'an-badge ' + (S.lastPay.blocked ? 'warn' : 'ok'), text: st.k }),
          h('span', { style: 'font-size:.82rem;line-height:1.5', text: st.t })]));
      });
      el.appendChild(lp);
    }
    el.appendChild(h('p', { class: 'an-note', text: 'Replica of today’s list (search, two filters, Export, same columns). NEW: Mark paid on an active class link (runs the paid-class flow), Refund on each paid row, + Add Wamd payment, Mark payout received. User decision: this is the ONLY place a payout is recorded. Ledger → Settlements no longer has “+ Record a settlement”. “+ Payment link” sits in the Accounting header, as today.' }));
    var q = h('input', { class: 'an-input wide', id: 'plSearch', placeholder: 'Search by title, customer, or number…', value: searchQ });
    q.addEventListener('input', function () { searchQ = q.value; S.emit(); var n = document.getElementById('plSearch'); if (n) { n.focus(); n.setSelectionRange(n.value.length, n.value.length); } });
    var st = h('select', { class: 'an-select', id: 'plStatus' }, ['All Statuses', 'Active', 'Paid', 'Cancelled', 'Expired', 'Needs review'].map(function (o) { var e = h('option', { text: o }); if (o === statusFilter) e.selected = true; return e; }));
    st.addEventListener('change', function () { statusFilter = st.value; S.emit(); });
    var pu = h('select', { class: 'an-select', id: 'plPurpose' }, ['All purposes', 'Custom', 'Bundle', 'Session', 'Extra time'].map(function (o) { var e = h('option', { text: o }); if (o === purposeFilter) e.selected = true; return e; }));
    pu.addEventListener('change', function () { purposeFilter = pu.value; S.emit(); });
    el.appendChild(h('div', { class: 'an-filters' }, [q, st, pu]));
    var tb = h('tbody');
    S.links.filter(function (p) {
      return (statusFilter === 'All Statuses' || p.status === statusFilter) && (purposeFilter === 'All purposes' || p.purpose === purposeFilter) &&
        (!searchQ || (p.title + ' ' + p.customer + ' ' + p.id).toLowerCase().indexOf(searchQ.toLowerCase()) >= 0);
    }).forEach(function (p) {
      var cls = p.status === 'Paid' ? 'ok' : p.status === 'Active' ? 'info' : 'bad';
      var acts = h('div', { class: 'an-btnrow' });
      if (p.status === 'Active') acts.appendChild(h('button', { class: 'an-btn small', 'data-act': 'mark-paid', 'data-link': p.id, text: 'Mark paid', onclick: function () { askPaid(p); } }));
      if (p.status === 'Active') acts.appendChild(h('button', { class: 'an-btn small danger', 'data-act': 'cancel', 'data-link': p.id, text: 'Cancel', onclick: function () { cancelModal(p); } }));
      if (p.status === 'Paid') acts.appendChild(h('button', { class: 'an-btn small', 'data-act': 'refund', 'data-link': p.id, disabled: p.refunded >= p.amount, text: 'Refund', onclick: function () { refundModal(p); } }));
      if (p.manual) acts.appendChild(h('button', { class: 'an-btn small danger', 'data-act': 'undo-wamd', text: 'Undo', onclick: function () { undoWamd(p); } }));
      var rowEl = h('tr', { 'data-link': p.id, style: 'cursor:pointer' }, [
        h('td', { class: 'an-nowrap', text: p.date }), h('td', {}, [h('strong', { text: p.title }), h('div', { class: 'an-hint', text: p.id })]), h('td', { class: 'an-num', text: money(p.amount) + ' KWD' }), h('td', { text: p.customer }),
        h('td', {}, [h('div', { text: p.purpose }), h('div', { class: 'an-hint', text: p.purpose === 'Extra time' ? '+60 min' : (p.gw || '') })]),
        h('td', {}, [h('span', { class: 'an-badge ' + cls, text: p.status }), p.part ? h('span', { class: 'an-badge info', style: 'margin-left:4px', text: p.part }) : null, ' ', p.status === 'Paid' ? h('span', { class: 'an-badge ' + (p.payout ? 'ok' : 'warn'), text: p.payout ? 'In bank' : 'Waiting for payout' }) : null]),
        h('td', { text: p.by || 'Staff A' }), h('td', { class: 'an-num', text: p.refunded ? money(p.refunded) : '-' }), h('td', {}, [acts])]);
      rowEl.addEventListener('click', function (e) {
        if (e.target && e.target.closest && e.target.closest('button')) return;
        linkDetail(p);
      });
      tb.appendChild(rowEl);
    });
    el.appendChild(h('div', { class: 'an-tablewrap' }, [h('table', { class: 'an-table', id: 'anLinks' }, [h('thead', {}, [h('tr', {}, ['DATE', 'TITLE', 'AMOUNT', 'CUSTOMER', 'PURPOSE', 'STATUS', 'BY', 'REFUNDED (NEW)', ''].map(function (t, i) { return h('th', { class: i === 2 || i === 7 ? 'an-num' : '', text: t }); }))]), tb])]));

    // money actions log with undo
    var items = [];
    S.links.forEach(function (p) { (p.refunds || []).forEach(function (r) { items.push({ k: 'Refund', t: p.id + ' / ' + money(r.a) + ' KWD', f: function () { undoRefund(p, r); } }); }); });
    var seen = {}; S.links.forEach(function (p) { if (p.ePayout && !seen[p.ePayout]) { seen[p.ePayout] = 1; var e = S.entry(p.ePayout); items.push({ k: 'Payout', t: e.src.label + ' / ' + e.date, f: function () { undoPayout(p.ePayout); } }); } });
    var card = h('div', { class: 'an-card', id: 'anMoneyLog' }, [h('h3', { text: 'Refunds and payouts recorded (undo deletes the entry and writes the Audit log)' })]);
    if (!items.length) card.appendChild(h('div', { class: 'an-hint', text: 'Nothing yet.' }));
    items.forEach(function (i) { card.appendChild(h('div', { class: 'an-btnrow', style: 'margin:4px 0' }, [h('span', { class: 'an-badge', text: i.k }), h('span', { text: i.t }), h('button', { class: 'an-btn small danger', 'data-act': 'undo-money', text: 'Undo', onclick: i.f })])); });
    el.appendChild(card);
  }
  // The row detail, section for section what the live panel shows when a payment
  // link row is opened there: TITLE, AMOUNT, PURPOSE, CUSTOMER, LINK, EXPIRES,
  // ATTEMPTS, CREATED, the "cannot be changed" note, SEND IT TO THE CUSTOMER,
  // Re-issue / Cancel, CHANGE EXPIRY, INTERNAL NOTE, PAYMENT ATTEMPTS, ACTIVITY.
  function linkDetail(p) {
    function row(label, value) {
      return h('div', { class: 'an-field' }, [h('label', { text: label }), h('div', { text: value })]);
    }
    function d3(s) {
      if (!s) return '';
      var m = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      var d = new Date(String(s).slice(0, 10) + 'T12:00:00');
      if (isNaN(d.getTime())) return String(s);
      return d.getDate() + ' ' + m[d.getMonth()] + ' ' + d.getFullYear();
    }
    function expiresOf() {
      if (p.expires) return p.expires;
      if (p.expiryNever) return 'Never';
      var d = new Date((p.date || S.TODAY) + 'T12:00:00');
      d.setDate(d.getDate() + 30);
      return d3(d.toISOString().slice(0, 10));
    }
    var linkUrl = 'https://my.jam3ah.net/pay/' + (p.id || '').replace(/[^A-Za-z0-9]/g, '');
    var attempts = p.attempts || 0;
    var copyBtn = h('button', { class: 'an-btn small', text: 'Copy', onclick: function () {
      try { navigator.clipboard.writeText(linkUrl); J.toast('Link copied'); } catch (e) { J.toast(linkUrl); }
    } });
    var note = h('textarea', { class: 'an-input', style: 'width:100%;min-height:56px', text: p.note || '' });
    var expirySel = h('select', { class: 'an-select' }, [['7', 'In 7 days'], ['30', 'In 30 days'], ['90', 'In 90 days'], ['0', 'Never']].map(function (o) { return h('option', { text: o[1], value: o[0] }); }));
    var expiryHint = h('p', { class: 'an-hint', text: 'Counted from now — currently expires ' + expiresOf() + '.' });
    var updateExpiryBtn = h('button', { class: 'an-btn small', text: 'Update expiry', onclick: function () {
      var v = parseInt(expirySel.value, 10);
      if (!v) { p.expiryNever = true; p.expires = null; }
      else { var d = new Date(S.TODAY + 'T12:00:00'); d.setDate(d.getDate() + v); p.expires = d.toISOString().slice(0, 10); p.expiryNever = false; }
      expiryHint.textContent = 'Counted from now — currently expires ' + expiresOf() + '.';
      J.toast('Expiry updated'); S.emit();
    } });

    var body = h('div', {}, [
      h('div', { class: 'an-field' }, [h('label', { text: 'TITLE' }), h('div', {}, [h('strong', { text: p.title }), h('span', { class: 'an-badge ' + (p.status === 'Paid' ? 'ok' : p.status === 'Active' ? 'info' : 'bad'), style: 'margin-left:8px', text: p.status })])]),
      row('AMOUNT', money(p.amount) + ' KWD'),
      row('PURPOSE', p.purpose + (p.gw ? ' — ' + p.gw : '') + (p.lec ? ' · class #' + p.lec : '')),
      row('CUSTOMER', p.customer),
      h('div', { class: 'an-field' }, [h('label', { text: 'LINK' }), h('div', { class: 'an-btnrow', style: 'align-items:center' }, [h('span', { class: 'an-mono', text: linkUrl }), copyBtn])]),
      row('EXPIRES', expiresOf()),
      row('ATTEMPTS', String(attempts)),
      row('CREATED', (p.by || 'Staff A') + ' · ' + d3(p.date)),
      h('p', { class: 'an-note', text: 'The title and amount can’t be changed — re-issue the link (or cancel it and create a new one) instead.' }),
      h('div', { class: 'an-field' }, [h('label', { text: 'SEND IT TO THE CUSTOMER' }), h('div', { class: 'an-btnrow' }, [
        h('button', { class: 'an-btn small', text: '💬 English', onclick: function () { J.toast('Opens WhatsApp with the English message'); } }),
        h('button', { class: 'an-btn small', text: '💬 العربية', onclick: function () { J.toast('Opens WhatsApp with the Arabic message'); } }),
        h('button', { class: 'an-btn small', text: 'Re-issue link', onclick: function () { J.toast('Demo: a re-issued link replaces this one'); } }),
        p.status === 'Active' ? h('button', { class: 'an-btn small danger', text: 'Cancel link', onclick: function () { closeDetail(); cancelModal(p); } }) : null])]),
      h('div', { class: 'an-field' }, [h('label', { text: 'CHANGE EXPIRY' }), h('div', { class: 'an-btnrow', style: 'align-items:center' }, [expirySel, updateExpiryBtn]), expiryHint]),
      h('div', { class: 'an-field' }, [h('label', { text: 'INTERNAL NOTE' }), note,
        h('button', { class: 'an-btn small', style: 'margin-top:6px', text: 'Save note', onclick: function () { p.note = note.value; J.toast('Note saved'); S.emit(); } })]),
      h('div', { class: 'an-field' }, [h('label', { text: 'PAYMENT ATTEMPTS' }),
        attempts ? h('div', { text: attempts + ' attempt(s)' }) : h('p', { class: 'an-hint', text: 'No payment attempts yet — nobody has pressed “Pay now” on the link.' })]),
      h('div', { class: 'an-field' }, [h('label', { text: 'ACTIVITY' }),
        h('div', {}, [h('div', { class: 'an-hint', text: '💳 ' + (p.by || 'Staff A') + ' · ' + d3(p.date) }),
          h('div', { text: 'Payment link created — ' + p.title + ', ' + money(p.amount) + ' KWD' })].concat((p.refunds || []).map(function (r) {
            return h('div', { text: '↩ Refund ' + money(r.a) + ' KWD' });
          })).concat(p.payout ? [h('div', { text: '🏦 Payout received — in the bank' })] : []))])
    ]);
    var closeDetail = J.modal('Payment link ' + p.id, body, [{ label: 'Close' }]);
  }

  J.register('paylinks', { label: 'Payment links', tag: 'AS IS + 3 buttons', render: render });
})();


