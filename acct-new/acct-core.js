/* ═══════════════════════════════════════════════════════════════════════════
   acct-core.js — Accounting redesign: shell, fake data store, posting rules.
   DESIGN PREVIEW. No API calls. Every figure and name is made up.

   ── WHO CALLS IN ──
   Real panel: admin.js owns the Accounting sub-tabs (ACCT_TAB_ORDER) and would
   call `window.JamAcctNew.show(container)` when the Accounting view opens. Each
   tab lives in its own acct-<tab>.js and registers itself with
   JamAcctNew.register(key, {label, render}). Nothing else is global.

   ── THE ONE RULE EVERY SCREEN FOLLOWS ──
   Money rows are written ONLY through store.post() and removed ONLY through
   store.remove(). remove() DELETES the entry (no reversing entry, owner's rule)
   and writes who/when/why to the Audit log (Ledger → Audit log).
   Entries are dated by the CLASS date when they come from Lectures.
   ═══════════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  var TODAY = '2026-11-30';
  var ME = 'Admin (preview)';
  // Account names: read from the live chart of accounts (Ledger > Accounts), view only.
  var A = {
    cash: '1010 Cash', bank: '1020 Bank',
    payzah: '1110 Payzah (uncleared)', deema: '1120 Deema (uncleared)',
    stud: '2100 Student credit balances', tpay: '2200 Teacher payables',
    rev: '4100 Class revenue', disc: '4800 Discounts (contra)', refrev: '4900 Refunds and credits given back (contra)',
    tcost: '5100 Teacher pay', fee: '5200 Payment gateway fees', exp: '5400 Operating expenses',
    other: '4400 Other income', wamd: '1130 Wamd (not yet confirmed)',
    comm: '5500 Sales commission', spay: '2400 Staff payables' };


  function money(n) { return (Math.round((+n || 0) * 1000) / 1000).toFixed(3); }
  function r3(n) { return Math.round((+n || 0) * 1000) / 1000; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function h(tag, attrs, kids) {
    var e = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      var v = attrs[k];
      if (v == null || v === false) return;
      if (k === 'class') e.className = v;
      else if (k === 'text') e.textContent = v;
      else if (k === 'html') e.innerHTML = v;
      else if (k.indexOf('on') === 0) e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v === true ? '' : v);
    });
    (kids || []).forEach(function (c) { if (c != null) e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return e;
  }

  // ── seed data (fake) ────────────────────────────────────────────────────
  var store = {
    entries: [], audit: [], bills: [], transfers: [], expenses: [], _id: 1, _bill: 1, _tr: 1, _ex: 1,
    listeners: [],
    pricing: {
      bySize: false, // one price for every class size until the owner says otherwise
      groups: [ // size, first hour, additional hour (KWD)
        { size: '1 student', first: 17, add: 15 }, { size: '2 students', first: 30, add: 24 },
        { size: '3 students', first: 39, add: 33 }, { size: '4 students', first: 44, add: 40 },
        { size: '5+ students (per student)', first: 9, add: 10 }],
      packages: [
        { name: 'Package Focus', hours: 4, price: 62, active: true },
        { name: 'Package Progress', hours: 8, price: 120, active: true },
        { name: 'Package Quick support', hours: 2, price: 32, active: true },
        { name: 'Package Custom plan', hours: 20, price: 250, active: true }]
    },
    // How a teacher is paid lives on his profile in the real panel, in two modes:
    // one rate for any class, or a rate per bundle on top of a normal rate for the
    // classes no bundle pays for. (Owner decision: no per-group-size rates, no 10%.)
    teachers: [
      // Owner (2026-12-26): a class that is not on a bundle is paid like the student
      // side — the first hour at the first-hour rate, every hour after it at the
      // extra-hour rate. Both start at the Pricing page's single-hour figures.
      { id: 't1', name: 'Teacher One', mode: 'hourly', hourly: 9, first: 17, extra: 15, bundle: {}, since: '2026-10-04', from: '2026-09-22', until: '2027-09-22' },
      { id: 't2', name: 'Teacher Two', mode: 'hourly', hourly: 10, first: 17, extra: 15, bundle: {}, since: '2026-10-11', from: '2026-10-01', until: '2027-10-01' },
      { id: 't3', name: 'Teacher Three', mode: 'hourly', hourly: null, first: 17, extra: 15, bundle: {}, since: null, from: null, until: null },
      { id: 't4', name: 'Teacher Four', mode: 'bundle', hourly: 6.5, first: 17, extra: 15, bundle: { 'Package Quick support': 7.5, 'Package Focus': 7, 'Package Progress': 6.5, 'Package Custom plan': 6 }, since: '2026-11-02', from: null, until: null }],
    fees: [
      { gw: 'Payzah', method: 'KNET', pct: 1.0, fixed: 0.1 }, { gw: 'Payzah', method: 'Card', pct: 2.5, fixed: 0 },
      { gw: 'Payzah', method: 'Any method', pct: 1.5, fixed: 0 }, { gw: 'Deema', method: 'Every payment', pct: 3.0, fixed: 0 },
      { gw: 'Wamd', method: 'Every payment', pct: 1.0, fixed: 0 }],
    payrollDueDay: 5,
    lectures: [], links: [], recurring: [], employees: [], refunds: []
  };
  store.TODAY = TODAY; store.ME = ME; store.A = A;
  // The teacher form keeps the two rates; this brings back what was last saved.
  try {
    var _savedRates = JSON.parse(localStorage.getItem('jmTeacherHourRates') || '{}');
    store.teachers.forEach(function (t) {
      var s = _savedRates[t.name];
      if (!s) return;
      if (s.first != null) t.first = s.first;
      if (s.extra != null) t.extra = s.extra;
    });
  } catch (e) {}
  // Owner (2026-12-26): the audit log carries the time the action happened, not 12:00.
  function clockNow() {
    var d = new Date();
    return ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2);
  }
  store.clockNow = clockNow;
  store.on = function (f) { store.listeners.push(f); };
  store.emit = function () { if (store.watchStatuses) store.watchStatuses(); store.listeners.forEach(function (f) { f(); }); };
  store.feeFor = function (gw, method) {
    var r = store.fees.filter(function (x) { return x.gw === gw && x.method === method; })[0] ||
      store.fees.filter(function (x) { return x.gw === gw && (x.method === 'Any method' || x.method === 'Every payment'); })[0];
    return r || { pct: 0, fixed: 0 };
  };
  store.fee = function (gw, method, gross) { var r = store.feeFor(gw, method); return r3(gross * r.pct / 100 + r.fixed); };
  // Owner (2026-12-26): one price for every class — first hour 17.000, each
  // additional hour in the same class 15.000. Whether the price changes with the
  // number of students is still open, so the five group rows stay in the data and
  // pricing.bySize switches between them without touching anything else.
  store.classPrice = function (g, hours) {
    var p = store.pricing.bySize ? (store.pricing.groups[g - 1] || store.pricing.groups[0]) : store.pricing.groups[0];
    return r3(p.first + Math.max(0, hours - 1) * p.add);
  };
  // Owner (2026-12-26): a class on a bundle is priced from the bundle, not from the
  // 17/15 single-hour figures — the bundle's price ÷ its hours × the class hours
  // (Focus 62 ÷ 4 = 15.500/h, so a 2 h class is 31.000). 17/15 stays for the
  // classes that are not on a bundle.
  store.bundlePrice = function (bundleName, hours) {
    if (!bundleName) return null;
    // read the catalogue directly: this runs while the demo data is still being
    // built, before store.bundle() exists.
    var list = (store.bundles && store.bundles.length ? store.bundles : (store.pricing && store.pricing.packages) || []);
    var want = String(bundleName).toLowerCase().replace(/^package\s+/, '');
    var b = list.filter(function (x) {
      return String(x.name).toLowerCase().replace(/^package\s+/, '') === want;
    })[0];
    if (!b || !(b.hours > 0)) return null;
    return r3((b.price / b.hours) * Math.max(0, Number(hours) || 0));
  };
  store.priceFor = function (l) {
    if (!l) return 0;
    var bp = l.bundle ? store.bundlePrice(l.bundle, l.hours) : null;
    return bp != null ? bp : store.classPrice(l.g, l.hours);
  };
  // What this teacher is paid for one hour of a class, and where that number comes
  // from: his own rate — the single hourly rate, or the bundle's rate when the class
  // is on a bundle and he is paid by bundle. The teacher's bill in Lectures and his
  // dues in Payable are computed from exactly this.
  // Owner (2026-12-26, second decision): what a teacher is paid is the rate on HIS
  // profile — the bundle's rate when the class is on a bundle, his own hourly rate
  // otherwise. It is never the student's class price.
  store.teacherBasis = function (tid, hours, bundleName) {
    var t = store.teachers.filter(function (x) { return x.id === tid; })[0];
    if (!t) return { rate: null, text: 'no teacher' };
    var hh = Math.max(1, Number(hours) || 1);
    var rate = null, text = '';
    if (bundleName && t.bundle && t.bundle[bundleName] != null) {
      rate = t.bundle[bundleName];
      text = String(bundleName).replace('Package ', '') + ' ' + Number(rate).toFixed(3) + ' × ' + hh + ' h';
    } else if (t.hourly != null) {
      rate = t.hourly;
      text = 'his rate ' + Number(rate).toFixed(3) + ' × ' + hh + ' h';
    }
    if (rate == null) return { rate: null, text: 'no rate on his profile' };
    return { rate: r3(rate), amount: r3(rate * hh), text: text };
  };
  store.teacherRate = function (tid) { return store.teacherBasis(tid, 1).rate; };
  store.teacherAmount = function (tid, g, hours, bundleName) {
    var b = store.teacherBasis(tid, hours, bundleName);
    if (b.amount != null) return b.amount;
    return b.rate == null ? null : r3(b.rate * hours);
  };

  store.post = function (src, date, memo, lines) {
    // A line with nothing on it is not a line: a class with no discount must not
    // leave a 4800 row reading 0.000 in the journal (owner 2026-12-26).
    lines = lines.filter(function (l) { return Math.abs(l.dr || 0) >= 0.0005 || Math.abs(l.cr || 0) >= 0.0005; });
    var dr = 0, cr = 0; lines.forEach(function (l) { dr += l.dr || 0; cr += l.cr || 0; });
    if (Math.abs(dr - cr) > 0.0005) throw new Error('Entry not balanced: Dr ' + money(dr) + ' / Cr ' + money(cr));
    var e = { id: 'E-' + ('000' + store._id++).slice(-4), date: date, memo: memo, src: src, state: 'review', void: null, changes: [], lines: lines.map(function (l) { return { acct: l.acct, dr: r3(l.dr || 0), cr: r3(l.cr || 0) }; }) };
    store.entries.push(e); return e.id;
  };
  // Accounting has no delete (manual p.511): a wrong entry is voided with a reason
  // and the row stays, marked, so the history is complete.
  store.remove = function (id, why) {
    var e = store.entry(id);
    if (!e || e.void) return null;
    e.void = { at: TODAY, by: ME, why: why || '' };
    store.audit.unshift({ at: TODAY + ' ' + clockNow(), by: ME, action: 'Entry voided', entry: e.id, memo: e.memo, src: e.src.label, why: why || '' });
    // Owner (2026-12-26): voiding the entry that recorded a payout puts its links
    // back where they were — paid, the money not yet received — so the payout can be
    // recorded again with the right figure. No second step.
    if (e.src && e.src.type === 'payout') {
      var ids = String(e.src.ref || '').split(',').map(function (x) { return x.trim(); }).filter(Boolean);
      var back = [];
      store.links.forEach(function (p) {
        if (p.ePayout === id || ids.indexOf(p.id) > -1) { p.payout = false; p.ePayout = null; back.push(p.id); }
      });
      if (back.length) {
        store.audit.unshift({ at: TODAY + ' ' + clockNow(), by: ME, action: 'Payout entry voided — links back to paid, money not received', entry: e.id, memo: back.join(', '), src: e.src.label, why: why || '' });
      }
    }
    // Owner (2026-12-26): voiding a refund entry puts the refund back where it was,
    // the same way a voided payout does. A link's refunded figure returns to what it
    // was and its Refund button works again; a class goes back to "awaiting record"
    // so the refund can be recorded again; the student's credit counts again because
    // the entry no longer counts.
    if (e.src && e.src.type === 'refund') {
      var undone = [];
      store.links.forEach(function (p) {
        (p.refunds || []).slice().forEach(function (r) {
          if (r.e1 !== id && r.e2 !== id) return;
          p.refunded = r3(Math.max(0, (p.refunded || 0) - r.a));
          if (!p.payout) p.refUncl = r3(Math.max(0, (p.refUncl || 0) - r.a));
          p.refunds.splice(p.refunds.indexOf(r), 1);
          undone.push(p.id + ' ' + money(r.a));
        });
      });
      store.lectures.forEach(function (l) {
        if (l.cancelEntry === id) { l.cancelEntry = null; undone.push('class #' + l.n + ' awaiting record'); }
      });
      (store.refunds || []).forEach(function (r) {
        if (r.entry === id) { r.entry = null; r.date = TODAY; }
      });
      if (undone.length) {
        store.audit.unshift({ at: TODAY + ' ' + clockNow(), by: ME, action: 'Refund entry voided — the refund goes back', entry: id, memo: undone.join(', '), src: e.src.label, why: why || '' });
      }
    }
    return e;
  };
  // Owner (2026-12-26): an entry counts in a balance, a report or the ledger only
  // after Record. While it is To review it is a draft and nothing reads it.
  store.live = function () { return store.entries.filter(function (e) { return !e.void && e.state === 'recorded'; }); };
  store.pending = function () { return store.entries.filter(function (e) { return !e.void && e.state !== 'recorded'; }); };
  store.record = function (id) {
    var e = store.entry(id); if (!e || e.void) return null;
    e.state = 'recorded'; e.recordedAt = TODAY; e.recordedBy = ME;
    store.audit.unshift({ at: TODAY + ' ' + clockNow(), by: ME, action: 'Entry recorded', entry: e.id, memo: e.memo, src: e.src.label, why: '' });
    return e;
  };
  store.unrecord = function (id) {
    var e = store.entry(id); if (!e || e.void) return null;
    e.state = 'review'; e.recordedAt = null; e.recordedBy = null;
    store.audit.unshift({ at: TODAY + ' ' + clockNow(), by: ME, action: 'Entry back to review', entry: e.id, memo: e.memo, src: e.src.label, why: '' });
    return e;
  };
  store.log = function (action, memo, src) { store.audit.unshift({ at: TODAY + ' ' + clockNow(), by: ME, action: action, entry: '', memo: memo, src: src || '', why: '' }); };
  store.entry = function (id) { return store.entries.filter(function (e) { return e.id === id; })[0]; };
  store.balance = function (acct) { var b = 0; store.live().forEach(function (e) { e.lines.forEach(function (l) { if (l.acct === acct) b += l.dr - l.cr; }); }); return r3(b); };


  // ── entries typed by hand (manual pp. 521-526) ────────────────────────────
  // Income needs a receipt, a Deema order number or a Wamd transfer, and money
  // always says where it is (Received into / Paid from). An expense needs a file
  // or a note. Deema is for money coming in only.
  store.addManual = function (o) {
    o = o || {};
    var amt = r3(o.amount), date = o.date || TODAY;
    if (!(amt > 0) || !String(o.name || '').trim()) return null;
    var lines, label;
    if (o.kind === 'in') {
      if (!o.how) return null;
      if (o.how === 'receipt' && (!o.proof || !o.into)) return null;
      if (o.how === 'deema' && !o.ref) return null;
      var dr = o.how === 'deema' ? A.deema : (o.how === 'wamd' ? A.bank : (o.into === 'Cash' ? A.cash : A.bank));
      lines = [{ acct: dr, dr: amt }, { acct: A.other, cr: amt }];
      label = 'Manual income';
    } else {
      if (!o.into) return null;
      if (!o.proof && !String(o.note || '').trim()) return null;
      lines = [{ acct: A.exp, dr: amt }, { acct: o.into === 'Cash' ? A.cash : A.bank, cr: amt }];
      label = 'One-off expense';
    }
    var memo = (o.kind === 'in' ? 'Income: ' : 'One-off expense: ') + String(o.name).trim() +
      (o.how === 'deema' && o.ref ? ' · Deema ' + o.ref : '') + (o.how === 'wamd' && o.ref ? ' · Wamd ' + o.ref : '') +
      (o.note ? ' — ' + o.note : '');
    var id = store.post({ type: 'manual', ref: '', label: label }, date, memo, lines);
    var e = store.entry(id);
    e.src.ref = id;
    e.manual = { kind: o.kind, name: String(o.name).trim(), how: o.how || null, into: o.into || null, proof: o.proof || null, ref: o.ref || null, note: o.note || null };
    return e;
  };

  // ── recurring expenses (manual pp. 549-557) ────────────────────────────────
  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  store.periodLabel = function (date) {
    var d = new Date(String(date).slice(0, 10) + 'T00:00:00');
    return isNaN(d) ? String(date) : MONTHS[d.getMonth()] + ' ' + d.getFullYear();
  };
  function ymd(d) { return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  store.recState = function (r) {
    var today = new Date(TODAY + 'T00:00:00'), y = today.getFullYear(), mo = today.getMonth() + 1, day = today.getDate();
    var dueDay = Math.max(1, Math.min(31, r.day || 1));
    var inv = r.invoices || [];
    function inMonth(period, yy, mm) { return String(period) === yy + '-' + ('0' + mm).slice(-2); }
    if (r.freq === 'Yearly') {
      var dm = r.month || mo;
      var invoicedY = inv.some(function (i) { return String(i.period).slice(0, 4) === String(y) && Number(String(i.period).slice(5, 7)) === dm; });
      var due = (mo === dm && day >= dueDay && !invoicedY);
      var next = new Date(y, dm - 1, dueDay);
      if (next < today) next = new Date(y + 1, dm - 1, dueDay);
      return { due: due, invoiced: invoicedY, next: ymd(next), label: due ? 'Due' : (invoicedY ? '✓ Invoiced' : 'Due ' + MONTHS[dm - 1].slice(0, 3) + ' ' + ('0' + dueDay).slice(-2)) };
    }
    var invoicedM = inv.some(function (i) { return inMonth(i.period, y, mo); });
    var dueM = day >= dueDay && !invoicedM;
    var nx = new Date(y, mo - 1 + (day >= dueDay ? 1 : 0), dueDay);
    return { due: dueM, invoiced: invoicedM, next: ymd(nx), label: dueM ? 'Due' : (invoicedM ? '✓ Invoiced' : 'Due ' + ('0' + dueDay).slice(-2) + ' ' + MONTHS[nx.getMonth()].slice(0, 3)) };
  };
  store.makeInvoice = function (r, o) {
    o = o || {};
    if (!r || r.disabled) return null;
    var amt = r3(o.amount != null ? o.amount : r.amount);
    if (!(amt > 0)) return null;
    var date = o.date || TODAY, from = o.from === 'Cash' ? 'cash' : 'bank';
    var id = store.post({ type: 'expense', ref: r.id, label: 'Expense ' + r.id }, date, r.name + ' — ' + store.periodLabel(date), [{ acct: A.exp, dr: amt }, { acct: from === 'cash' ? A.cash : A.bank, cr: amt }]);
    var x = { id: 'X-' + (store._ex++), date: date, cat: r.cat, desc: r.name, amount: amt, from: from, fromRecurring: r.id, invoice: !!o.invoice, entry: id, period: String(date).slice(0, 7) };
    var e = store.entry(id);
    e.src.label = 'Expense ' + x.id; e.src.ref = x.id;
    store.expenses.unshift(x);
    r.invoices = r.invoices || [];
    r.invoices.push({ date: date, period: String(date).slice(0, 7), amount: amt, entry: id, invoice: !!o.invoice });
    r.lastRecorded = String(date).slice(0, 7);
    return x;
  };

  // ── chart of accounts + default accounts per operation ──────────────────
  var CHART = [
    ['1010','Cash','Asset','النقدية'],['1020','Bank','Asset','البنك'],['1110','Payzah (uncleared)','Asset','Payzah — غير مُسوّى'],['1120','Deema (uncleared)','Asset','Deema — غير مُسوّى'],
    ['1130','Wamd (not yet confirmed)','Asset','Wamd — غير مؤكَّد'],['1190','Received / paid — account not yet classified','Asset','مقبوضات/مدفوعات غير مصنّفة'],['1200','Student accounts','Asset','حسابات الطلاب'],
    ['1290','Class charges not yet paid','Asset','رسوم حصص لم تُدفع بعد'],['2100','Student credit balances','Liability','الأرصدة الدائنة للطلاب'],['2200','Teacher payables','Liability','مستحقات المدرسين'],
    ['2300','Tax payable','Liability','ضريبة مستحقة'],['2400','Staff payables','Liability','مستحقات الموظفين'],['2900','Receipts under review','Liability','مقبوضات قيد المراجعة'],['3100','Opening balance equity','Equity','حقوق ملكية افتتاحية'],
    ['4100','Class revenue','Revenue','إيراد الحصص'],['4200','Bundle revenue','Revenue','إيراد الباقات'],['4300','Late-cancellation revenue','Revenue','إيراد الإلغاء'],['4400','Other income','Revenue','إيرادات أخرى'],
    ['4800','Discounts (contra)','Revenue','الخصومات'],['4900','Refunds and credits given back (contra)','Revenue','المستردات والأرصدة المُعادة'],
    ['5100','Teacher pay','Expense','أجور المدرسين'],['5200','Payment gateway fees','Expense','رسوم بوابات الدفع'],['5300','Staff salaries','Expense','رواتب الموظفين'],['5400','Operating expenses','Expense','المصروفات التشغيلية'],['5500','Sales commission','Expense','عمولة المبيعات']];
  store.coa = CHART.map(function (r) { return { code: r[0], name: r[1], full: r[0] + ' ' + r[1], type: r[2], ar: r[3], system: true }; });
  store.CATS = ['Software subscription', 'Marketing', 'Office', 'Bank charges', 'Other'];
  // OPS: every operation that books an entry. sides/names describe its lines in order.
  store.OPS = {
    link_Payzah: { label: 'Link paid (Payzah)', sides: ['Dr', 'Cr'], names: ['Gateway (uncleared)', 'Student credit'] },
    link_Deema: { label: 'Link paid (Deema)', sides: ['Dr', 'Cr'], names: ['Gateway (uncleared)', 'Student credit'] },
    payout_Payzah: { label: 'Payout received (Payzah)', sides: ['Dr', 'Dr', 'Cr'], names: ['Bank (received)', 'Gateway fee', 'Gateway (uncleared)'] },
    payout_Deema: { label: 'Payout received (Deema)', sides: ['Dr', 'Dr', 'Cr'], names: ['Bank (received)', 'Gateway fee', 'Gateway (uncleared)'] },
    wamd: { label: 'Wamd payment', sides: ['Dr', 'Dr', 'Cr'], names: ['Bank (received)', 'Gateway fee', 'Student credit'] },
    student: { label: 'Lectures: Student (revenue)', sides: ['Dr', 'Dr', 'Cr'], names: ['Student credit', 'Sales discount', 'Revenue'] },
    teacher: { label: 'Lectures: Teacher (bill)', sides: ['Dr', 'Cr'], names: ['Teacher cost', 'Teacher payables'] },
    transfer: { label: 'Payable: teacher transfer', sides: ['Dr', 'Cr'], names: ['Teacher payables', 'Bank'] },
    refund: { label: 'Refund to customer', sides: ['Dr', 'Cr'], names: ['Student credit', 'Bank'] },
    bill_cancel: { label: 'Cancel teacher bill (reversing entry)', sides: ['Dr', 'Cr'], names: ['Teacher payables', 'Teacher cost'] },
    refund_rev: { label: 'Refund of revenue', sides: ['Dr', 'Cr'], names: ['Revenue', 'Student credit'] }
  };
  // Owner (2026-12-26): every operation the books post by themselves must already
  // be a row in Entries -> Default accounts — nobody should have to add it. These
  // are the ones the redesign posts automatically and the table did not carry yet.
  store.OPS.topup = { label: 'Top-up or grant paid in (cash / bank / Deema / Wamd)', sides: ['Dr', 'Cr'], names: ['Received into', 'Student credit'] };
  store.OPS.cancel_kept = { label: 'Class cancelled — money kept', sides: ['Dr', 'Cr'], names: ['Student credit', 'Revenue'] };
  store.OPS.extra_cash = { label: 'Extra time paid (cash / Deema / Wamd)', sides: ['Dr', 'Cr'], names: ['Received into', 'Revenue'] };
  store.OPS.extra_link = { label: 'Extra time paid by link', sides: ['Dr', 'Cr'], names: ['Gateway (uncleared)', 'Revenue'] };
  // Owner (2026-12-26): a free grant is not a silent move. It is a 100%
  // discount: the hours are valued at the bundle's price and the books carry
  // Dr 4800 Discounts / Cr 2100 Student credit. The class that later uses the
  // hours still earns its revenue gross, so the discount is counted once.
  store.OPS.free_grant = { label: 'Free grant (100% discount)', sides: ['Dr', 'Cr'], names: ['Discounts', 'Student credit'] };
  // Owner (2026-12-26): extra time that the student's own hours pay for moves the
  // balance and writes nothing — the row is here so the table is complete.
  store.OPS.extra_balance = { label: 'Extra time from the student\u2019s balance — no entry', sides: [], names: [], noEntry: true };
  // Owner (2026-12-26): a sales employee earns a commission on what he brought in.
  // It is earned when the money is collected, reversed when it is refunded, and it
  // sits as a liability until he is paid — the same shape as teacher dues.
  store.OPS.commission = { label: 'Sales commission earned', sides: ['Dr', 'Cr'], names: ['Sales commission', 'Staff payables'] };
  store.OPS.commission_rev = { label: 'Sales commission reversed (refund)', sides: ['Dr', 'Cr'], names: ['Staff payables', 'Sales commission'] };
  store.OPS.comm_transfer = { label: 'Commission paid to the employee', sides: ['Dr', 'Cr'], names: ['Staff payables', 'Bank'] };
  store.def = {
    link_Payzah: [A.payzah, A.stud], link_Deema: [A.deema, A.stud], payout_Payzah: [A.bank, A.fee, A.payzah], payout_Deema: [A.bank, A.fee, A.deema],
    wamd: [A.bank, A.fee, A.stud], student: [A.stud, A.disc, A.rev], teacher: [A.tcost, A.tpay], transfer: [A.tpay, A.bank], refund: [A.stud, A.bank], refund_rev: [A.refrev, A.stud], bill_cancel: [A.tpay, A.tcost],
    topup: [A.cash, A.stud], cancel_kept: [A.stud, A.rev], extra_cash: [A.cash, A.rev], extra_link: [A.payzah, A.rev], free_grant: [A.disc, A.stud], extra_balance: [], commission: [A.comm, A.spay], commission_rev: [A.spay, A.comm], comm_transfer: [A.spay, A.bank]
  };
  store.CATS.forEach(function (c) { store.OPS['expense_' + c] = { label: 'Expense: ' + c, sides: ['Dr', 'Cr'], names: ['Expense', 'Paid from'] }; store.def['expense_' + c] = [A.exp, A.bank]; });
  // Every operation above happens by itself, so every one of them is locked in the
  // Default accounts table. What the owner adds there is his own: kept in
  // localStorage so his rows survive a reload.
  Object.keys(store.OPS).forEach(function (k) { store.OPS[k].auto = true; });
  store.customOps = {};
  try { store.customOps = JSON.parse(localStorage.getItem('jmCustomOps') || '{}') || {}; } catch (e) { store.customOps = {}; }
  store.saveCustomOps = function () { try { localStorage.setItem('jmCustomOps', JSON.stringify(store.customOps)); } catch (e) {} };
  store.loadCustomOps = function () {
    Object.keys(store.customOps).forEach(function (k) {
      var o = store.customOps[k];
      store.OPS[k] = { label: o.label, sides: (o.sides || []).slice(), names: (o.names || []).slice(), auto: false };
      store.def[k] = (o.accts || []).slice();
    });
  };
  store.addCustomOp = function (label, sides, names, accts) {
    var k = 'own_' + (store._own = (store._own || 0) + 1) + '_' + Date.now().toString(36);
    store.customOps[k] = { label: label, sides: sides.slice(), names: names.slice(), accts: accts.slice() };
    store.OPS[k] = { label: label, sides: sides.slice(), names: names.slice(), auto: false };
    store.def[k] = accts.slice();
    store.saveCustomOps();
    return k;
  };
  store.removeCustomOp = function (k) {
    if (!store.customOps[k]) return false;
    delete store.customOps[k]; delete store.OPS[k]; delete store.def[k];
    store.saveCustomOps();
    return true;
  };
  store.loadCustomOps();

  // Owner (2026-12-26): an automatic operation can carry extra lines of the owner's
  // own. Their amount is a PERCENTAGE of the entry (the default) or a fixed figure,
  // and the biggest line on the other side absorbs them so the entry always balances.
  store.defExtra = {};
  try { store.defExtra = JSON.parse(localStorage.getItem('jmDefExtras') || '{}') || {}; } catch (e) { store.defExtra = {}; }
  store.saveDefExtras = function () { try { localStorage.setItem('jmDefExtras', JSON.stringify(store.defExtra)); } catch (e) {} };
  store.postOp = function (key, src, date, memo, lines) {
    var out = lines.map(function (l) { return { acct: l.acct, dr: l.dr || 0, cr: l.cr || 0 }; });
    var ex = (store.defExtra[key] || []).filter(function (x) { return x && x.acct && x.value != null; });
    if (ex.length) {
      var base = 0;
      out.forEach(function (l) { base += (l.dr || 0); });
      ex.forEach(function (x) {
        var amt = x.type === 'fixed' ? r3(Number(x.value) || 0) : r3(base * (Number(x.value) || 0) / 100);
        if (!(amt > 0)) return;
        var other = x.side === 'Dr' ? 'cr' : 'dr';
        var best = null;
        out.forEach(function (l) { if ((l[other] || 0) > 0 && (!best || l[other] > best[other])) best = l; });
        if (!best) return;
        out.push(x.side === 'Dr' ? { acct: x.acct, dr: amt, cr: 0 } : { acct: x.acct, dr: 0, cr: amt });
        best[other] = r3(best[other] + amt);
      });
    }
    return store.post(src, date, memo, out);
  };

  // lectures
  function lec(n, o) { o.n = n; o.rec = { teacher: null, student: null, ignore: false }; store.lectures.push(o); return o; }
  lec(3001, { student: 'Student A', teacher: 'Teacher One', tid: 't1', date: '2026-11-24', time: '18:00', g: 1, hours: 1, status: 'Completed', pay: 'Paid 17.000', disc: 0 });
  lec(3002, { student: 'Student B', teacher: 'Teacher One', tid: 't1', date: '2026-11-25', time: '20:00', g: 2, hours: 1.5, status: 'Completed', pay: 'Paid 37.800', disc: 10 });
  lec(3003, { student: 'Student C', teacher: 'Teacher Two', tid: 't2', date: '2026-11-26', time: '17:00', g: 1, hours: 2, status: 'Completed', pay: 'Paid 32.000', disc: 0 });
  lec(3004, { student: 'Student D', teacher: 'Teacher Three', tid: 't3', date: '2026-11-27', time: '19:00', g: 1, hours: 1, status: 'Completed', pay: 'Paid 17.000', disc: 0 });
  lec(3005, { student: 'Student E', teacher: 'Teacher Two', tid: 't2', date: '2026-12-01', time: '16:00', g: 1, hours: 1, status: 'Scheduled', pay: 'Unpaid', disc: 0 });
  lec(3006, { student: 'Student F', teacher: 'Teacher One', tid: 't1', date: '2026-11-28', time: '21:00', g: 1, hours: 1, status: 'Cancelled', pay: '-', disc: 0 });
  lec(3007, { student: 'Student G', teacher: 'Teacher Two', tid: 't2', date: '2026-07-09', time: '18:00', g: 1, hours: 2, status: 'Completed', pay: 'No money', disc: 0, imported: true });
  var done = lec(3000, { student: 'Student H', teacher: 'Teacher Two', tid: 't2', date: '2026-11-22', time: '19:00', g: 1, hours: 1, status: 'Completed', pay: 'Paid 17.000', disc: 0 });
  lec(3008, { student: 'Student A', teacher: 'Teacher Four', tid: 't4', date: '2026-12-02', time: '17:30', g: 1, hours: 2, bundle: 'Package Focus', status: 'Completed', pay: 'Unpaid', disc: 0 });
  store.lectures.forEach(function (l) {
    l.price = store.priceFor(l);
    var b = store.teacherBasis(l.tid, l.hours, l.bundle);
    l.tamt = b.rate == null ? null : r3(b.rate * l.hours);
    l.basis = b.text;
  });
  store.lectures[1].price = store.classPrice(2, 1.5);
  store.lectures.forEach(function (l) { l._seen = l.status; });
  // 3000 is already recorded (shows the Done + locked state)
  (function () {
    var src = { type: 'lecture', ref: 3000, label: 'Lectures #3000' };
    done.rec.student = store.post(src, done.date, 'Class #3000 revenue', [{ acct: A.stud, dr: 17 }, { acct: A.rev, cr: 17 }]);
    done.rec.teacher = store.post(src, done.date, 'Class #3000 teacher bill', [{ acct: A.tcost, dr: 10 }, { acct: A.tpay, cr: 10 }]);
    store.bills.push({ id: 'B-' + store._bill++, lec: 3000, tid: 't2', lesson: 'Class #3000 Student H', date: done.date, amount: 10, paid: 0, entry: done.rec.teacher });
  })();

  // payment links
  function link(o) { store.links.push(o); return o; }
  var p1 = link({ id: 'PL-101', title: 'Session #3001', customer: 'Student A', purpose: 'Session', amount: 17, status: 'Paid', gw: 'Payzah', method: 'KNET', date: '2026-11-24', payout: false, refunded: 0, lec: 3001 });
  var p2 = link({ id: 'PL-102', title: 'Session #3002', customer: 'Student B', purpose: 'Session', amount: 37.8, status: 'Paid', gw: 'Deema', method: 'Every payment', date: '2026-11-25', payout: false, refunded: 0, lec: 3002 });
  var p3 = link({ id: 'PL-103', title: 'Package Quick support', customer: 'Student I', purpose: 'Bundle', amount: 32, status: 'Paid', gw: 'Payzah', method: 'Card', date: '2026-11-20', payout: true, refunded: 0 });
  link({ id: 'PL-104', title: 'Extra time +30 min', customer: 'Student C', purpose: 'Extra time', amount: 8.5, status: 'Active', gw: '', method: '', date: '2026-11-29', payout: false, refunded: 0 });
  link({ id: 'PL-105', title: 'Custom amount', customer: 'Student J', purpose: 'Custom', amount: 10, status: 'Cancelled', gw: '', method: '', date: '2026-11-18', payout: false, refunded: 0 });
  link({ id: 'PL-106', title: 'Session #3009', customer: 'Student K', purpose: 'Session', amount: 20, status: 'Expired', gw: '', method: '', date: '2026-11-10', payout: false, refunded: 0 });
  link({ id: 'PL-107', title: 'Session #3010 part 1 of 2', customer: 'Student L', purpose: 'Session', amount: 15, status: 'Paid', gw: 'Payzah', method: 'KNET', date: '2026-11-27', payout: false, refunded: 0, part: 'Part 1 of 2' });
  link({ id: 'PL-108', title: 'Session #3010 part 2 of 2', customer: 'Student M', purpose: 'Session', amount: 15, status: 'Paid', gw: 'Payzah', method: 'KNET', date: '2026-11-27', payout: false, refunded: 0, part: 'Part 2 of 2' });
  store.links.forEach(function (p) {
    if (p.status !== 'Paid') return;
    var up = p.gw === 'Deema' ? A.deema : A.payzah, src = { type: 'link', ref: p.id, label: 'Payment link ' + p.id };
    p.eCollect = store.post(src, p.date, 'Link ' + p.id + ' paid (' + p.gw + ')', [{ acct: up, dr: p.amount }, { acct: A.stud, cr: p.amount }]);
  });
  (function () { // p3 payout already landed
    var fee = store.fee(p3.gw, p3.method, p3.amount);
    p3.ePayout = store.post({ type: 'payout', ref: p3.id, label: 'Payout (PL-103)' }, '2026-11-23', 'Payzah payout received',
      [{ acct: A.bank, dr: r3(p3.amount - fee) }, { acct: A.fee, dr: fee }, { acct: A.payzah, cr: p3.amount }]);
  })();

  link({ id: 'PL-109', title: 'Session #3008', customer: 'Student A', purpose: 'Session', amount: 62, status: 'Active', gw: '', method: '', date: '2026-11-30', payout: false, refunded: 0, lec: 3008 });
  link({ id: 'PL-110', title: 'Session #3005', customer: 'Student E', purpose: 'Session', amount: 17, status: 'Active', gw: '', method: '', date: '2026-11-30', payout: false, refunded: 0, lec: 3005 });


  // ── bundles, grants and the student's hours balance ─────────────────────
  // A bundle is a name, a number of hours and a price. Paying a class's link
  // grants the class's bundle to the student; the class then spends its hours.
  store.bundles = [
    { id: 1, name: 'Quick support', hours: 2, price: 32, active: true },
    { id: 2, name: 'Focus', hours: 4, price: 62, active: true },
    { id: 3, name: 'Progress', hours: 8, price: 120, active: true },
    { id: 4, name: 'Custom plan', hours: 20, price: 250, active: true }];
  store.bundle = function (name) {
    if (!name) return null;
    var want = String(name).replace(/^Package\s+/i, '').toLowerCase();
    return store.bundles.filter(function (b) { return b.name.toLowerCase() === want; })[0] || null;
  };
  store.poolKey = function (name) {
    var b = store.bundle(name); if (!b) return 'normal';
    var n = b.name.toLowerCase();
    if (n.indexOf('quick') === 0) return 'quick';
    if (n.indexOf('focus') === 0) return 'focus';
    if (n.indexOf('progress') === 0) return 'progress';
    return 'custom';
  };
  store.grants = [];   // one per paid bundle link: { id, customer, bundle, hours, price, date, link }
  // Refunds (owner 2026-12-26): the Refunds tab owns them. A refund that a screen
  // decides — a cancelled class, a no-show, a duplicate payment — lands here as
  // "awaiting record" and the Record button writes its entry. A refund made on a
  // payment link already wrote its entry, so it shows as recorded.
  store.addRefund = function (o) {
    store.refunds = store.refunds || [];
    var key = o.key || ('R-' + (store._ref = (store._ref || 0) + 1));
    store.refunds.push({
      key: key, customer: o.customer, lec: o.lec || null, amount: r3(o.amount || 0),
      gross: o.gross != null ? r3(o.gross) : null, reason: o.reason || '',
      date: o.date || TODAY, by: o.by || ME, entry: o.entry || null, source: o.source || 'class'
    });
    return key;
  };
  store.refundRow = function (key) {
    return (store.refunds || []).filter(function (r) { return r.key === key; })[0];
  };

  // Refunds the demo starts with (invented data, like everything else here): one
  // already recorded on a payment link, a class cancelled with the money given
  // back, a no-show refunded in full, and a duplicate payment — the last three
  // wait in the Refunds tab for the entry their Record button writes.
  (function () {
    var p3 = store.links.filter(function (x) { return x.id === 'PL-103'; })[0];
    var e0 = store.postOp('refund', { type: 'refund', ref: 'PL-103', label: 'Refund PL-103' }, '2026-11-18',
      'Refund recorded — Student I — duplicate bundle payment', [{ acct: A.stud, dr: 32 }, { acct: A.bank, cr: 32 }]);
    p3.refunded = 32; p3.refunds = [{ a: 32, e1: e0, date: '2026-11-18', by: 'Staff B' }];

    var c1 = store.lectures.filter(function (x) { return x.n === 3003; })[0];
    c1.status = 'Cancelled'; c1._seen = 'Cancelled'; c1.cancelWhy = 'Cancelled'; c1.cancelAt = '2026-11-25';
    c1.cancelMoney = 'refund'; c1.cancelAmount = 32;
    
    var c2 = store.lectures.filter(function (x) { return x.n === 3005; })[0];
    c2.status = 'Cancelled'; c2._seen = 'Cancelled'; c2.noShow = true; c2.cancelWhy = 'No-show'; c2.cancelAt = '2026-11-29';
    c2.pay = 'Paid 17.000'; c2.paidAmount = 17;
    c2.cancelMoney = 'refund'; c2.cancelAmount = 17;
    
    store.addRefund({ customer: 'Student M', lec: null, amount: 15, gross: 15, reason: 'Duplicate payment link (PL-108 after PL-107)', date: '2026-11-27', by: 'Staff A', source: 'duplicate' });
  })();
  store.moves = [];    // what moved the student's hours, in order: the customer card reads this
  store.grantBundle = function (customer, bundleName, linkId, date) {
    var b = store.bundle(bundleName); if (!b) return null;
    var g = { id: 'G-' + (store._grant = (store._grant || 0) + 1), customer: customer, bundle: b.name, hours: b.hours, price: b.price, date: date, link: linkId };
    store.grants.push(g);
    store.moves.push({ customer: customer, date: date, what: b.name + ' bundle — ' + Number(b.hours).toFixed(1) + ' h', pool: store.poolKey(b.name), h: b.hours, k: b.price, kind: 'credit', ref: linkId });
    return g;
  };
  store.useHours = function (customer, bundleName, hours, date, ref) {
    var b = store.bundle(bundleName);
    // Hours with no catalogue bundle (a manual credit) sit in Normal hours.
    if (!b) { store.moves.push({ customer: customer, date: date, what: 'Class ' + ref, pool: 'normal', h: -hours, k: 0, kind: 'class', ref: ref }); return null; }
    var per = r3(b.price / b.hours);
    store.moves.push({ customer: customer, date: date, what: 'Class ' + ref, pool: store.poolKey(b.name), h: -hours, k: -r3(per * hours), kind: 'class', ref: ref });
  };

  // Hours a student still holds on one bundle. The movements are the same ones the
  // customer card shows (demo layer exposes them as window.__jmBalance), so what the
  // class form offers is exactly what the profile says is left.
  store.movesFor = function (customer) {
    var m = (window.__jmBalance && window.__jmBalance.movesFor) ? window.__jmBalance.movesFor(customer) : null;
    return m || store.moves.filter(function (x) { return x.customer === customer; });
  };
  store.hoursLeft = function (customer, bundleName) {
    var pool = store.poolKey(bundleName), left = 0;
    store.movesFor(customer).forEach(function (m) { if (m.pool === pool) left += m.h; });
    return r3(left);
  };
  store.classes = function () { return store.lectures; };
  store.teacherName = function (tid) { var t = store.teachers.filter(function (x) { return x.id === tid; })[0]; return t ? t.name : ''; };

  // A new class. The owner's rule (2026-12-26): every class says how it is paid
  // before it is saved — from a bundle the student already holds, or with a new
  // payment link for a bundle.
  store.newClass = function (o) {
    var n = 3100 + (store._lec = (store._lec || 0) + 1);
    var l = {
      n: n, student: o.student, teacher: store.teacherName(o.tid), tid: o.tid,
      date: o.date, time: o.time, g: o.g, hours: o.hours, status: 'Scheduled', _seen: 'Scheduled',
      pay: 'Unpaid', disc: 0, bundle: o.bundle || null, source: o.source,
      rec: { teacher: null, student: null, ignore: false }
    };
    l.students = (o.students && o.students.length) ? o.students.map(function (s) {
      return { name: s.name, price: r3(s.price), disc: +s.disc || 0, discType: s.discType || '%', entry: null };
    }) : null;
    var priceEach = o.price != null ? o.price : (o.bundle ? (store.bundlePrice(o.bundle, o.hours) || store.classPrice(o.g, o.hours)) : store.classPrice(o.g, o.hours));
    l.price = l.students ? r3(l.students.reduce(function (t, s) { return t + r3(s.price); }, 0)) : priceEach;
    var b = store.teacherBasis(l.tid, l.hours, l.bundle);
    l.tamt = b.rate == null ? null : r3(b.rate * l.hours);
    l.basis = b.text;
    store.lectures.push(l);
    if (o.source === 'link') {
      var bd = store.bundle(o.bundle);
      var id = 'PL-' + (200 + store.links.length);
      var link = { id: id, title: 'Session #' + n, customer: o.student, purpose: 'Session', amount: bd ? bd.price : l.price, status: 'Active', gw: '', method: '', date: TODAY, payout: false, refunded: 0, lec: n };
      store.links.unshift(link);
      l.link = id;
      l.pay = 'Unpaid — link ' + id;
    }
    return l;
  };

  // The owner's rule (2026-12-26): the moment a class becomes Completed, its hour
  // leaves the student's balance and the Student button is pressed for it — the
  // revenue entry is written. Both hang off the status, not off the button, so any
  // path that completes a class does both.
  // A class can hold more than one student. Each student is charged on his own:
  // his own price, his own discount and his own revenue entry (owner 2026-12-26).
  store.studentsOf = function (l) {
    if (l.students && l.students.length) return l.students;
    return [{ name: l.student, price: l.price, disc: l.disc || 0, discType: '%', entry: l.rec ? l.rec.student : null }];
  };
  store.chargeFor = function (s) {
    var p = r3(s.price || 0), v = +s.disc || 0;
    var off = s.discType === 'KWD' ? Math.min(v, p) : r3(p * v / 100);
    return { gross: p, off: r3(off), net: r3(p - off) };
  };

  // One path books a class's revenue: an entry per student, each in his own name,
  // each remembered on that student so Undo can take them all back.
  store.bookStudents = function (l) {
    var posted = [];
    if (!l || l.imported || (l.rec && l.rec.ignore)) return posted;
    var rows = store.studentsOf(l);
    rows.forEach(function (s) {
      if (s.entry) return;
      var c2 = store.chargeFor(s);
      if (c2.gross <= 0) return;
      s.entry = store.postOp('student', { type: 'lecture', ref: l.n, label: 'Lectures #' + l.n }, l.date,
        'Class #' + l.n + ' revenue — ' + s.name,
        [{ acct: A.stud, dr: c2.net }, { acct: A.disc, dr: c2.off }, { acct: A.rev, cr: c2.gross }]);
      posted.push(s.entry);
    });
    l.rec.students = rows.map(function (s) { return s.entry; });
    l.rec.student = rows.length ? rows[0].entry : null;
    if (posted.length) l.rec.autoStudent = true;
    return posted;
  };
  store.unbookStudents = function (l, why) {
    var gone = [];
    store.studentsOf(l).forEach(function (s) {
      if (!s.entry) return;
      store.remove(s.entry, why || ('Undo revenue on class #' + l.n));
      gone.push(s.entry);
      s.entry = null;
    });
    if (l.rec) { l.rec.student = null; l.rec.students = []; l.rec.autoStudent = false; }
    return gone;
  };
  store.settleCompleted = function (l) {
    if (!l || l.status !== 'Completed' || l.imported) return [];
    var did = [];
    if (l.bundle && !l.hoursUsed && (l.source === 'balance' || l.paidBy)) {
      store.useHours(l.student, l.bundle, l.hours, l.date, l.n);
      l.hoursUsed = true;
      l.hoursPending = false;
      did.push('hours');
    }
    if (!l.rec.ignore) {
      var posted = store.bookStudents(l);
      if (posted.length) did.push('student');
    }
    // The owner's rule (2026-12-26): the teacher's due is calculated from the
    // completed classes at his rate, so the Teacher button is pressed at the same
    // moment the class completes. A teacher with no rate is left unpriced.
    if (!l.rec.teacher && !l.rec.ignore && l.tamt > 0) {
      var tb = store.postOp('teacher', { type: 'lecture', ref: l.n, label: 'Lectures #' + l.n }, l.date, 'Class #' + l.n + ' teacher bill (' + l.teacher + ')',
        [{ acct: A.tcost, dr: l.tamt }, { acct: A.tpay, cr: l.tamt }]);
      l.rec.teacher = tb;
      l.autoTeacher = true;
      store.bills.push({ id: 'B-' + (store._bill++), lec: l.n, tid: l.tid, lesson: 'Class #' + l.n + ' ' + l.student, date: l.date, amount: l.tamt, paid: 0, entry: tb, basis: l.basis, hours: l.hours });
      did.push('teacher');
    }
    return did;
  };

  // Every class remembers the status it was last seen with; a change to Completed
  // is settled once, whoever made it.
  store.watchStatuses = function () {
    store.lectures.forEach(function (l) {
      if (l._seen === undefined) { l._seen = l.status; return; }
      if (l._seen === l.status) return;
      var prev = l._seen;
      l._seen = l.status;
      if (l.status === 'Completed' && prev !== 'Completed') store.settleCompleted(l);
    });
  };

  store.setStatus = function (n, st) {
    var l = store.lectures.filter(function (x) { return x.n === n; })[0];
    if (!l || l.status === st) return null;
    l.status = st;
    l._seen = st;
    if (st === 'Completed') store.settleCompleted(l);
    return l;
  };

  // The class is done: its hours leave the bundle it was paid from and the Student
  // button is pressed (the status change does both).
  store.completeClass = function (n) {
    return store.setStatus(n, 'Completed');
  };

  // A class paid by a payment link. The owner's rule (2026-12-26):
  //   1. one money-in entry in Entries, source Payment link
  //   2. the class turns Paid
  //   3. the class's bundle is granted — its hours go to the student's balance
  //   4. once the class is done, its hours leave the balance
  //   5. the Student button in Lectures is pressed for you (revenue booked)
  // A class that is NOT on a bundle is an open question: nothing is guessed here.
  store.payLink = function (p) {
    var l = p.lec ? store.lectures.filter(function (x) { return x.n === p.lec; })[0] : null;
    var dupOf = (l && l.paidBy && l.paidBy !== p.id) ? l.paidBy : null;
    var res = { entry: null, paid: false, granted: null, used: false, student: null, blocked: null };
    if (l && !l.bundle) { res.blocked = 'not-on-bundle'; return res; }
    var up = p.gw === 'Deema' ? A.deema : A.payzah;
    p.gw = p.gw || 'Payzah'; p.method = p.method || 'KNET'; p.date = TODAY;
    p.status = 'Paid';
    var creditAcct = p.extra ? (store.def.extra_link[1] || A.rev) : A.stud;
    var debitAcct = p.extra ? (store.def.extra_link[0] || A.payzah) : null;
    p.eCollect = store.postOp(p.extra ? 'extra_link' : ('link_' + (p.gw || 'Payzah')), { type: 'link', ref: p.id, label: 'Payment link ' + p.id }, p.date, 'Link ' + p.id + ' paid (' + p.gw + ')' + (p.extra ? ' — extra time' : ''), [{ acct: (p.extra ? debitAcct : up), dr: p.amount }, { acct: creditAcct, cr: p.amount }]);
    res.entry = p.eCollect;
    // Owner (2026-12-26): the commission is on every collection — a class link, a
    // bundle, a top-up, extra time — so it is booked here, before any branch returns.
    res.commission = store.accrueCommission(p.by || 'Staff A', p.amount, { type: 'commission', ref: p.id, label: 'Payment link ' + p.id }, p.id);
    // A link for extra time pays for the minutes only (manual p.206).
    if (p.extra) { res.extra = true; return res; }
    // A bundle / top-up / manual-credit link grants the hours when it is paid.
    if (!l && p.grant) {
      var g = p.grant;
      store.moves.push({ customer: g.customer, date: p.date, what: g.what, pool: store.poolKey(g.bundle), h: g.hours, k: p.amount, kind: 'credit', ref: p.id });
      store.grants.push({ id: 'G-' + (store._grant = (store._grant || 0) + 1), customer: g.customer, bundle: g.bundle, hours: g.hours, price: p.amount, date: p.date, link: p.id });
      res.granted = p.id;
    }
    if (!l) return res;
    l.pay = 'Paid ' + money(p.amount); l.paidBy = p.id; l.paidAmount = p.amount; res.paid = true;

    // The class was already paid by another link: this second payment is a duplicate
    // and goes back, so it lands in Refunds waiting for its entry.
    if (dupOf) {
      res.refund = store.addRefund({
        customer: p.customer, lec: l.n, amount: p.amount, gross: p.amount,
        reason: 'Duplicate payment link (' + p.id + ' after ' + dupOf + ')', date: TODAY, by: ME, source: 'duplicate'
      });
    }
    res.granted = store.grantBundle(l.student, l.bundle, p.id, p.date);
    l.grant = res.granted ? res.granted.id : null;
    // Revenue is booked once, per student, when the class is done — never here as a
    // second whole-class entry (review 2026-12-26: a two-student class was booking 68
    // for a 34 class).
    if (l.status === 'Completed') { store.settleCompleted(l); res.used = !!l.hoursUsed; res.student = (l.rec.students || [])[0] || null; }
    else l.hoursPending = true;
    return res;
  };

  // ── a class that does not happen ───────────────────────────────────────────
  // Manual p.226 (Cancelled class money) and p.135 (no-show): a cancelled class
  // uses no hours and pays no teacher, and a no-show IS a cancelled class that
  // notified nobody. When the class was paid, the money is settled with one of
  // four answers: give credit hours, keep as money credit, refund, or nothing
  // (Jam3ah keeps the money).
  store.paidAmountOf = function (l) {
    if (!l) return 0;
    if (l.paidAmount != null) return r3(l.paidAmount);
    var m = /Paid\s+([\d.,]+)/.exec(l.pay || '');
    return m ? r3(parseFloat(m[1].replace(/,/g, ''))) : 0;
  };

  store.voidGrant = function (id, why) {
    var g = store.grants.filter(function (x) { return x.id === id; })[0];
    if (!g || g.voided) return null;
    g.voided = why;
    store.moves.push({ customer: g.customer, date: TODAY, what: g.bundle + ' bundle voided — ' + why, pool: store.poolKey(g.bundle), h: -g.hours, k: -g.price, kind: 'void', ref: g.id });
    return g;
  };
  store.restoreGrant = function (id) {
    var g = store.grants.filter(function (x) { return x.id === id; })[0];
    if (!g || !g.voided) return null;
    var why = g.voided; g.voided = null;
    store.moves.push({ customer: g.customer, date: TODAY, what: g.bundle + ' bundle restored', pool: store.poolKey(g.bundle), h: g.hours, k: g.price, kind: 'credit', ref: g.id });
    return g;
  };

  store.cancelClass = function (n, opts) {
    opts = opts || {};
    var l = store.lectures.filter(function (x) { return x.n === n; })[0];
    if (!l || l.status === 'Cancelled' || l.imported) return null;
    // Nothing is booked on a class that did not happen.
    store.unbookStudents(l, 'Class #' + n + ' cancelled');
    if (l.rec.teacher) {
      var b = store.bills.filter(function (x) { return x.lec === n; })[0];
      if (b && b.paid > 0) return { blocked: 'teacher-paid' };
      if (b) { if (b.eCancel) store.remove(b.eCancel, 'Class #' + n + ' cancelled'); store.bills.splice(store.bills.indexOf(b), 1); }
      store.remove(l.rec.teacher, 'Class #' + n + ' cancelled'); l.rec.teacher = null;
    }
    // Manual p.226: the teacher is not paid for a cancelled class — except when the
    // student cancelled after paying, Jam3ah's rule then pays him. A no-show never pays.
    if (opts.payTeacher && !opts.noShow && !l.rec.teacher) {
      // The amount is often an agreed figure with the teacher, so it is typed by
      // hand; it defaults to the class's own teacher amount.
      var tAmt = (opts.teacherAmount != null && opts.teacherAmount >= 0) ? r3(opts.teacherAmount) : r3(l.tamt || 0);
      if (tAmt > 0) {
        var tid = store.postOp('teacher', { type: 'lecture', ref: n, label: 'Lectures #' + n }, l.date, 'Class #' + n + ' teacher bill (' + l.teacher + ')',
          [{ acct: A.tcost, dr: tAmt }, { acct: A.tpay, cr: tAmt }]);
        l.rec.teacher = tid;
        l.cancelTeacherAmount = tAmt;
        l.cancelPaidTeacher = true;
        store.bills.push({ id: 'B-' + (store._bill++), lec: n, tid: l.tid, lesson: 'Class #' + n + ' ' + l.student, date: l.date, amount: tAmt, paid: 0, entry: tid, basis: l.basis, hours: l.hours, cancelled: true });
      }
    }
    l.status = 'Cancelled'; l._seen = 'Cancelled';
    l.noShow = !!opts.noShow;
    l.cancelWhy = opts.noShow ? 'No-show' : 'Cancelled';
    l.cancelAt = TODAY;
    l.hoursPending = false;
    store.log(l.cancelWhy, 'Class #' + n, 'Lectures #' + n);
    return l;
  };

  // Where the money of a cancelled, already-paid class goes.
  store.settleCancelled = function (l, choice, amount) {
    if (!l || l.status !== 'Cancelled' || l.cancelMoney) return null;
    var paid = store.paidAmountOf(l);
    // Owner (2026-12-26): money that never came in cannot be refunded. With nothing
    // collected the only answers are hours or a credit.
    if (choice === 'refund' && !(paid > 0)) choice = 'credit';
    // The owner (2026-12-26): the refund amount is typed by hand — a class is often
    // refunded in part, depending on why it was cancelled.
    var give = (amount != null && amount >= 0) ? r3(amount) : paid;
    var res = { choice: choice, entry: null, voided: null, granted: null };
    if (choice === 'hours') {
      // The money becomes hours: keep the hours the link granted, or grant them now.
      if (l.grant) { var g = store.grants.filter(function (x) { return x.id === l.grant; })[0]; if (g && g.voided) store.restoreGrant(l.grant); }
      else {
        var bn = l.bundle || (store.bundles.filter(function (x) { return x.active !== false; })[0] || {}).name;
        if (bn) { var ng = store.grantBundle(l.student, bn, 'cancel-' + l.n, TODAY); l.grant = ng ? ng.id : null; res.granted = ng; }
      }
    } else {
      // Any other answer: the hours the link granted go with the money.
      if (l.grant) res.voided = store.voidGrant(l.grant, 'Class #' + l.n + ' cancelled');
      if (choice === 'refund') {
        // The money goes back to the student here; the entry that says so is written
        // in Refunds, by Record, once it has been checked against the bank or gateway.
        res.refund = store.addRefund({
          customer: l.student, lec: l.n, amount: give, gross: paid,
          reason: (l.noShow ? 'No-show' : 'Class cancelled') + ' — money back to the student',
          date: TODAY, by: ME, source: 'class'
        });
        l.refundRow = res.refund;
      } else if (choice === 'keep') {
        res.entry = store.postOp('cancel_kept', { type: 'lecture', ref: l.n, label: 'Lectures #' + l.n }, TODAY, 'Class #' + l.n + ' cancelled — money kept (' + l.student + ')',
          [{ acct: store.def.cancel_kept[0], dr: paid }, { acct: store.def.cancel_kept[1], cr: paid }]);
      }
      // 'credit' writes nothing: the money stays on the student's account.
    }
    l.cancelMoney = choice;
    l.cancelAmount = give;
    l.cancelEntry = res.entry;
    l.cancelVoidedGrant = res.voided ? l.grant : null;
    return res;
  };

  store.undoCancel = function (n) {
    var l = store.lectures.filter(function (x) { return x.n === n; })[0];
    if (!l || l.status !== 'Cancelled') return null;
    if (l.refundRow) {
      store.refunds = (store.refunds || []).filter(function (r) { return r.key !== l.refundRow; });
      l.refundRow = null;
    }
    if (l.cancelEntry) { store.remove(l.cancelEntry, 'Cancel undone on class #' + n); l.cancelEntry = null; }
    if (l.cancelVoidedGrant) { store.restoreGrant(l.cancelVoidedGrant); l.cancelVoidedGrant = null; }
    if (l.cancelPaidTeacher) {
      var b = store.bills.filter(function (x) { return x.lec === n; })[0];
      if (b) { if (b.eCancel) store.remove(b.eCancel, 'Cancel undone on class #' + n); store.bills.splice(store.bills.indexOf(b), 1); }
      if (l.rec.teacher) { store.remove(l.rec.teacher, 'Cancel undone on class #' + n); l.rec.teacher = null; }
      l.cancelPaidTeacher = false;
    }
    if (l.cancelMoney === 'hours' && l.grant && l.grant.indexOf('cancel-') === 0) { store.voidGrant(l.grant, 'Cancel undone on class #' + n); l.grant = null; }
    l.status = 'Scheduled'; l._seen = 'Scheduled'; l.noShow = false; l.cancelMoney = null; l.cancelWhy = null; l.cancelAt = null;
    store.log('Cancel undone', 'Class #' + n, 'Lectures #' + n);
    return l;
  };

  // ── extra time on a class (manual pp. 203-207) ─────────────────────────────
  // The charge is priced from the prices stored when the class was booked (p.205).
  store.hourRate = function (bundleName) {
    var b = store.bundle(bundleName);
    return (b && b.hours > 0) ? r3(b.price / b.hours) : 0;
  };
  store.extraCharge = function (l, minutes) {
    if (!l || !(l.price > 0) || !(l.hours > 0) || !(minutes > 0)) return 0;
    return r3((l.price / (l.hours * 60)) * minutes);
  };

  store.extraTime = function (n, o) {
    o = o || {};
    var l = store.lectures.filter(function (x) { return x.n === n; })[0];
    if (!l || l.imported || l.status === 'Cancelled') return null;
    var min = Math.round(o.minutes || 0);
    if (!(min > 0)) return null;
    var res = { minutes: min, entry: null, hours: 0, link: null, amount: r3(o.amount || 0) };
    l.extraMin = (l.extraMin || 0) + min;
    if (o.mode === 'bundle') {
      // No charge: the student's hours pay for the extra minutes (p.207).
      var eh = r3(min / 60);
      l.hours = r3((l.hours || 0) + eh);
      res.hours = eh;
      if (l.hoursUsed) store.useHours(l.student, l.bundle || 'Normal hours', eh, l.date, l.n + ' extra');
      l.extraCharge = r3((l.extraCharge || 0));
    } else if (o.mode === 'link') {
      var amt = r3(o.amount || store.extraCharge(l, min));
      var p = { id: 'PL-' + (store._pl = (store._pl || 300) + 1), title: 'Extra time +' + min + ' min — class #' + n, customer: l.student, purpose: 'Extra time', amount: amt, status: 'Active', gw: '', method: '', date: TODAY, payout: false, refunded: 0, lec: n, extra: true };
      store.links.unshift(p);
      res.link = p.id; res.amount = amt;
      l.extraLink = p.id;
      l.extraCharge = r3((l.extraCharge || 0) + amt);
    } else if (o.amount > 0) {
      // Owner (2026-12-26): the money is booked where it actually went — cash, bank,
      // Deema or Wamd — not always to cash, and Wamd keeps its fee out of what it sends.
      var where = o.mode === 'deema' ? A.deema : (o.mode === 'wamd' ? A.bank : (o.into === 'Bank' ? A.bank : A.cash));
      var memo = 'Class #' + n + ' extra time ' + min + ' min (' + (o.mode === 'deema' ? 'Deema ' + (o.ref || '') : o.mode === 'wamd' ? 'Wamd' + (o.ref ? ' ' + o.ref : '') : (o.into || 'Cash')) + ')';
      var lines = [{ acct: where, dr: o.amount }, { acct: A.rev, cr: o.amount }];
      if (o.mode === 'wamd') {
        var wfee = store.fee('Wamd', 'Every payment', o.amount);
        if (wfee > 0) lines = [{ acct: A.bank, dr: r3(o.amount - wfee) }, { acct: A.fee, dr: wfee }, { acct: A.rev, cr: o.amount }];
      }
      res.entry = store.postOp('extra_cash', { type: 'lecture', ref: n, label: 'Lectures #' + n }, TODAY, memo, lines);
      l.extraCharge = r3((l.extraCharge || 0) + o.amount);
      l.extraProof = o.proof || null;
    }
    store.log('Extra time +' + min + ' min', 'Class #' + n, 'Lectures #' + n);
    return res;
  };

  // expenses and recurring, employees
  store.recurring = [
    { id: 'R-1', cat: 'Software subscription', name: 'Tool A subscription', amount: 61.79, day: 3, freq: 'Monthly', lastRecorded: '2026-11', invoices: [{ date: '2026-11-03', period: '2026-11', amount: 61.79, entry: '', invoice: true }] },
    { id: 'R-2', cat: 'Software subscription', name: 'Tool B subscription', amount: 6.8, day: 17, freq: 'Monthly', lastRecorded: '2026-10', invoices: [] },
    { id: 'R-3', cat: 'Software subscription', name: 'Domain renewal', amount: 12.0, day: 28, freq: 'Yearly', month: 12, lastRecorded: '2026-10', invoices: [] }];
  store.expenses.push({ id: 'X-' + store._ex++, date: '2026-11-03', cat: 'Software subscription', desc: 'Tool A subscription', amount: 61.79, from: 'bank', fromRecurring: 'R-1', invoice: true,
    entry: store.post({ type: 'expense', ref: 'R-1', label: 'Expense X-1' }, '2026-11-03', 'Expense: Tool A subscription', [{ acct: A.exp, dr: 61.79 }, { acct: A.bank, cr: 61.79 }]) });
  // Owner (2026-12-26): every employee can carry a commission percentage on what he
  // sells. The names match the ones the screens already record money under.
  store.employees = [
    { id: 'e1', name: 'Staff A', rate: 2, active: true },
    { id: 'e2', name: 'Staff B', rate: 1.5, active: true },
    { id: 'e3', name: 'Lamiaa', rate: 1, active: true }
  ];
  store.commissions = [];   // { employee, base, amount, entry, date, src }
  store.commPays = [];      // { employee, amount, entry, date }
  store.employee = function (name) {
    return store.employees.filter(function (e) { return e.name === name; })[0] || null;
  };
  store.commissionRate = function (name) { var e = store.employee(name); return e && e.active !== false ? (+e.rate || 0) : 0; };
  store.accrueCommission = function (by, base, src, memo, when) {
    var rate = store.commissionRate(by);
    if (!(rate > 0) || !(base > 0)) return null;
    var amt = r3(base * rate / 100);
    if (!(amt > 0)) return null;
    var day = when || TODAY;
    var id = store.postOp('commission', src, day, 'Commission — ' + by + ' — ' + (memo || '') + ' (' + rate + '% of ' + money(base) + ')',
      [{ acct: store.def.commission[0], dr: amt }, { acct: store.def.commission[1], cr: amt }]);
    store.commissions.push({ employee: by, base: base, amount: amt, entry: id, date: day, src: src });
    return id;
  };
  store.reverseCommission = function (by, base, src, memo, when) {
    var rate = store.commissionRate(by);
    if (!(rate > 0) || !(base > 0)) return null;
    // Owner (2026-12-26): only a commission that was actually booked can be taken
    // back — a refund of money that earned no commission reverses nothing.
    var ref = src && src.ref;
    var booked = r3((store.commissions || []).filter(function (x) {
      return x.employee === by && (!ref || (x.src && x.src.ref === ref));
    }).reduce(function (a, x) { return a + (+x.base || 0); }, 0));
    if (!(booked > 0)) return null;
    base = Math.min(base, booked);
    var amt = r3(base * rate / 100);
    if (!(amt > 0)) return null;
    var day = when || TODAY;
    var id = store.postOp('commission_rev', src, day, 'Commission reversed — ' + by + ' — ' + (memo || '') + ' (' + money(amt) + ')',
      [{ acct: store.def.commission_rev[0], dr: amt }, { acct: store.def.commission_rev[1], cr: amt }]);
    store.commissions.push({ employee: by, base: -base, amount: -amt, entry: id, date: day, src: src });
    return id;
  };
  store.commissionTotals = function (name) {
    var rows = store.commissions.filter(function (c) { return c.employee === name; });
    var paid = store.commPays.filter(function (p) { return p.employee === name; });
    var sum = function (list, k) { return r3(list.reduce(function (a, x) { return a + (+x[k] || 0); }, 0)); };
    var earned = sum(rows, 'amount');
    return { sales: sum(rows, 'base'), earned: earned, paid: sum(paid, 'amount'), due: r3(earned - sum(paid, 'amount')) };
  };
  store.payCommission = function (name, amount) {
    var t = store.commissionTotals(name);
    var amt = r3(amount != null ? amount : t.due);
    if (!(amt > 0) || amt > t.due + 0.0005) return null;
    var id = store.postOp('comm_transfer', { type: 'commission', ref: name, label: 'Commission ' + name }, TODAY,
      'Commission paid — ' + name, [{ acct: store.def.comm_transfer[0], dr: amt }, { acct: store.def.comm_transfer[1], cr: amt }]);
    store.commPays.push({ employee: name, amount: amt, entry: id, date: TODAY });
    return id;
  };

  // Every link already collected in this demo earns the commission of whoever
  // recorded it, on the day it was collected — the same call the live Mark paid uses.
  store.links.forEach(function (p) {
    if (p.status !== 'Paid' || p.refunded >= p.amount) return;
    store.accrueCommission(p.by || 'Staff A', r3(p.amount - (p.refunded || 0)), { type: 'commission', ref: p.id, label: 'Payment link ' + p.id }, p.id, p.date);
  });


  // ── shell ───────────────────────────────────────────────────────────────
  var tabs = [], current = 'paylinks', root = null, body = null;
  var api = {
    store: store, util: { money: money, r3: r3, esc: esc, h: h, A: A },
    register: function (key, def) { tabs.push({ key: key, def: def }); },
    go: function (key, focus) { current = key; api.focus = focus || null; render(); },
    toast: function (msg) { var t = h('div', { class: 'an-toast', text: msg }); document.body.appendChild(t); setTimeout(function () { t.remove(); }, 2600); },
    modal: function (title, bodyEl, buttons) {
      var back = h('div', { class: 'an-modalback' });
      function close() { back.remove(); }
      var foot = h('div', { class: 'an-foot' }, (buttons || []).map(function (b) {
        return h('button', { class: 'an-btn ' + (b.cls || ''), text: b.label, onclick: function () { if (b.fn) { var r = b.fn(close); if (r === false) return; } if (!b.keep) close(); } });
      }));
      back.appendChild(h('div', { class: 'an-modal', role: 'dialog' }, [h('h3', { text: title }), bodyEl, foot]));
      document.body.appendChild(back); return close;
    },

    // picker: the entry preview with an account select on every line, pre-filled from Default accounts.
    // set(amounts) updates the amounts (zero lines are hidden); lines() returns the lines to post.
    picker: function (key, amounts, overrides) {
      var op = store.OPS[key], accts = store.def[key].slice(), sels = [], rows = [], amtEls = [], cur = amounts || [];
      var box = h('div', { class: 'an-entrybox an-picker', 'data-op': key });
      op.sides.forEach(function (side, i) {
        var want = overrides && overrides[i] ? overrides[i] : accts[i];
        var sel = h('select', { class: 'an-select', 'data-line': i, style: 'max-width:230px;font-size:.75rem' });
        store.coa.filter(function (c) { return !c.inactive; }).forEach(function (c) { var o = h('option', { text: c.full, value: c.full }); if (c.full === want) o.selected = true; sel.appendChild(o); });
        var amt = h('span', { class: 'an-mono' });
        var row = h('div', { class: side === 'Cr' ? 'cr' : '' }, [h('span', { text: side + '  ' + op.names[i] }), sel, amt]);
        sels.push(sel); rows.push(row); amtEls.push(amt); box.appendChild(row);
      });
      function paint() { var any = false; rows.forEach(function (r, i) { var v = r3(cur[i] || 0); r.style.display = v > 0 ? '' : 'none'; if (v > 0) any = true; amtEls[i].textContent = money(v); }); box.style.display = any ? '' : 'none'; }
      paint();
      return { el: box, set: function (a) { cur = a; paint(); }, lines: function () {
        var out = []; op.sides.forEach(function (side, i) { var v = r3(cur[i] || 0); if (v > 0) { var l = { acct: sels[i].value }; l[side === 'Dr' ? 'dr' : 'cr'] = v; out.push(l); } }); return out; } };
    },
    bookModal: function (o) {
      var p = api.picker(o.key, o.amounts, o.overrides);
      var b = h('div', {}, [o.note ? h('p', { class: 'an-note', text: o.note }) : null, p.el, h('p', { class: 'an-note', text: 'Accounts come from Entries → Default accounts. Change one here for this entry only.' })]);
      api.modal(o.title, b, [{ label: 'Cancel' }, { label: 'Book entry', cls: 'primary', fn: function () { return o.onConfirm(p.lines()); } }]);
    },
    entryBox: function (lines) {
      return h('div', { class: 'an-entrybox' }, lines.map(function (l) {
        return h('div', { class: l.cr ? 'cr' : '' }, [h('span', { text: (l.cr ? 'Cr  ' : 'Dr  ') + l.acct }), h('span', { class: 'an-mono', text: money(l.dr || l.cr) })]);
      }));
    },
    show: function (container) {
      root = h('div', { class: 'an-root' }); container.innerHTML = ''; container.appendChild(root);
      store.on(render); render();
    }
  };
  // Owner (2026-12-26): no labels beside the tab names. The tags that said
  // "NEW" / "AS IS" / "from the journal" are gone for good.
  var CSS_NO_TAGS = '.an-tag{display:none !important}';
  var _noTags = document.createElement('style'); _noTags.textContent = CSS_NO_TAGS; document.head.appendChild(_noTags);
  // Everything the demo starts with has already been checked against the bank, so
  // it is Recorded; anything posted from here on starts To review, as the owner asked.
  store.entries.forEach(function (e) {
    if (e.recordedAt) return;
    e.state = 'recorded'; e.recordedAt = e.date; e.recordedBy = ME;
  });

  var ORDER = ['paylinks', 'lectures', 'entries', 'expenses', 'employees', 'payable', 'pricing', 'ledger', 'settings', 'reports'];
  function render() {
    if (!root) return;
    root.innerHTML = '';
    var bar = h('div', { class: 'an-subtabs', id: 'anTabs' });
    ORDER.forEach(function (k) {
      var t = tabs.filter(function (x) { return x.key === k; })[0]; if (!t) return;
      bar.appendChild(h('button', { class: 'an-subtab' + (k === current ? ' active' : ''), 'data-tab': k, onclick: function () { api.go(k); } },
        [t.def.label]));
    });
    // Owner (2026-12-26): each screen shows only its own action at the top.
    var HEAD = { paylinks: ['+ Payment link', '#btnNewLink'], entries: ['+ Add entry', '#btnAddEntry'], expenses: ['+ Add expense', '#btnAddExp'], employees: ['+ Add employee', ''] };
    var headActs = [];
    if (HEAD[current]) headActs.push(h('button', { class: 'an-btn primary', 'data-top': HEAD[current][0], text: HEAD[current][0], onclick: function () {
      var target = HEAD[current][1];
      if (target) { var b = document.querySelector(target); if (b) { b.click(); return; } }
      api.toast('As today: opens the existing form');
    } }));
    headActs.push(h('button', { class: 'an-btn', text: '⬇ Export ▾', onclick: function () { api.toast('As today'); } }));
    root.insertBefore(h('div', { class: 'an-head' }, [h('h2', { text: 'Accounting' }), h('div', { class: 'an-actions' }, headActs)]), null);
    root.appendChild(bar);
    var cur = tabs.filter(function (x) { return x.key === current; })[0];
    body = h('div', { id: 'anBody' }); root.appendChild(body);
    cur.def.render(body);
  }
  window.JamAcctNew = api;
})();

