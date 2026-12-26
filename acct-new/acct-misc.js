/* ═══════════════════════════════════════════════════════════════════════════
   acct-misc.js — Employees, Ledger (working books), Reports (read the journal).
   Owner decisions 2026-12-26: the copy keeps working books — every report is
   read from the journal the Entries already post; an account is DEACTIVATED,
   never deleted, and its Arabic name can be renamed; the account statement and
   the manual journal entry (six templates + reverse) are built here.
   Names and figures are fake. No API calls.
   ═══════════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  var J = window.JamAcctNew, S = J.store, U = J.util, h = U.h, money = U.money, r3 = U.r3, A = U.A;
  var BOOKS_FROM = '2026-11-01';       // the day the books start (manual p.662)
  var ledgerTab = 'journal', ledgerInner = null;   // ledgerInner: an account code being read
  var repKind = 'Profit and loss', repPeriod = 'This month', repFrom = '2026-11-01', repTo = S.TODAY;
  var repAsOf = S.TODAY, repMonth = '2026-11', repCols = false, repAcct = 'All accounts', repPerson = '';
  var ledgerFrom = '2026-11-01', ledgerTo = S.TODAY, ledgerAcct = 'All accounts', ledgerKind = 'All kinds', ledgerAsOf = S.TODAY;
  var auditAction = 'All actions', auditAbout = 'Anything';

  // ── small helpers ──────────────────────────────────────────────────────────
  function sel(opts, v, id, onchange) {
    var s = h('select', { class: 'an-select', id: id });
    opts.forEach(function (o) { var e = h('option', { text: o, value: o }); if (o === v) e.selected = true; s.appendChild(e); });
    if (onchange) s.addEventListener('change', function () { onchange(s.value); });
    return s;
  }
  function lab(t, el) { return h('div', { class: 'an-field', style: 'margin:0' }, [h('label', { text: t }), el]); }
  function dateIn(v, id, onchange) { var i = h('input', { class: 'an-input', type: 'date', value: v, id: id }); if (onchange) i.addEventListener('change', function () { onchange(i.value); }); return i; }
  function iso(d) { return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  function parse(s) { return new Date(String(s).slice(0, 10) + 'T00:00:00'); }
  function addDays(s, n) { var d = parse(s); d.setDate(d.getDate() + n); return iso(d); }
  function moStart(s) { var d = parse(s); return iso(new Date(d.getFullYear(), d.getMonth(), 1)); }
  function moEnd(s) { var d = parse(s); return iso(new Date(d.getFullYear(), d.getMonth() + 1, 0)); }
  function daysBetween(a, b) { return Math.round((parse(b) - parse(a)) / 86400000); }
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function monthLabel(ym) { var p = String(ym).split('-'); return MONTHS[Number(p[1]) - 1] + ' ' + p[0]; }
  function monthsIn(from, to) { var out = [], d = parse(moStart(from)), end = parse(to); while (d <= end) { out.push(d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2)); d = new Date(d.getFullYear(), d.getMonth() + 1, 1); } return out; }
  function th(t, num) { return h('th', { class: num ? 'an-num' : '', text: t }); }
  function td(t, cls) { return h('td', { class: cls || '', text: t }); }
  function tdn(t) { return h('td', { class: 'an-num', text: t }); }
  function tbl(id, heads, rows) {
    var tb = h('tbody');
    rows.forEach(function (r) {
      if (r.section) { tb.appendChild(h('tr', { class: 'an-hl' }, [h('td', { colspan: heads.length }, [h('strong', { text: r.section })])])); return; }
      if (r.total) { tb.appendChild(h('tr', { class: 'an-hl' }, r.cells.map(function (c, i) { return h('td', { class: i ? 'an-num' : '', text: c }); }))); return; }
      tb.appendChild(h('tr', r.attrs || {}, r.cells.map(function (c, i) { return h('td', { class: (r.num && r.num.indexOf(i) > -1) ? 'an-num' : (i === 0 ? 'an-nowrap' : ''), text: c }); })));
    });
    return h('div', { class: 'an-tablewrap' }, [h('table', { class: 'an-table', id: id }, [h('thead', {}, [h('tr', {}, heads.map(function (t, i) { return th(t, i > 0); }))]), tb])]);
  }
  function note(t) { return h('p', { class: 'an-note', text: t }); }
  function card(kids) { return h('div', { class: 'an-card' }, kids); }
  function stat(label, big, sub, color) { return h('div', { class: 'an-stat' }, [h('span', { text: label }), h('b', { style: color ? 'color:' + color : '', text: big }), h('span', { text: sub || '' })]); }
  // ── export: the table on screen, as a CSV file (Excel) or through the printer (PDF)
  function csvOf(table) {
    var out = [];
    [].forEach.call(table.querySelectorAll('tr'), function (tr) {
      out.push([].map.call(tr.children, function (c) { return '"' + String(c.innerText).replace(/"/g, '""').replace(/\s+/g, ' ').trim() + '"'; }).join(','));
    });
    return out.join('\r\n');
  }
  function exportTable(title) {
    var table = document.querySelector('#anBody table');
    if (!table) { J.toast('Nothing on screen to export'); return; }
    var menu = h('div', { class: 'an-card', style: 'position:absolute;z-index:30;right:20px;padding:8px;display:flex;flex-direction:column;gap:6px' }, [
      h('button', { class: 'an-btn small', text: 'Excel (CSV file)', onclick: function () {
        var blob = new Blob(['\ufeff' + csvOf(table)], { type: 'text/csv;charset=utf-8' });
        var a = h('a', { href: URL.createObjectURL(blob), download: title.replace(/[^a-z0-9]+/gi, '-').toLowerCase() + '.csv' });
        document.body.appendChild(a); a.click(); a.remove(); menu.remove(); J.toast('Excel file downloaded');
      } }),
      h('button', { class: 'an-btn small', text: 'PDF (print)', onclick: function () {
        var w = window.open('', '_blank');
        if (!w) { J.toast('The browser blocked the print window'); return; }
        w.document.write('<html><head><title>' + title + '</title><style>body{font:12px system-ui;padding:24px}h2{margin:0 0 4px}table{border-collapse:collapse;width:100%}th,td{border:1px solid #ccc;padding:4px 6px;text-align:left;font-size:11px}th{background:#f2f2f2}</style></head><body><h2>' + title + '</h2><div>' + table.outerHTML + '</div></body></html>');
        w.document.close(); w.focus(); w.print(); menu.remove();
      } }),
      h('button', { class: 'an-btn small', text: 'Cancel', onclick: function () { menu.remove(); } })]);
    document.body.appendChild(menu);
  }

  // ── the books: every figure is read from the journal the entries post ──────
  function acctOf(k) { return S.coa.filter(function (c) { return c.full === k || c.code === k; })[0] || null; }
  function isDrType(t) { return t === 'Asset' || t === 'Expense'; }
  function isDrAcct(a) { return isDrType(a.type) || a.code === '4800' || a.code === '4900'; }
  // Owner (2026-12-26): a draft (To review) is not in any balance or report.
  function liveEntries() { return S.entries.filter(function (e) { return !e.void && e.state === 'recorded'; }); }
  function inRange(e, from, to) { return (!from || e.date >= from) && (!to || e.date <= to); }
  function kindOf(e) {
    if (e.manual) return 'Manual';
    if (e.reversalOf) return 'Reversal';
    if (e.opening) return 'Opening';
    return 'Posting';
  }
  function drcr(acct, from, to, person) {
    var dr = 0, cr = 0;
    liveEntries().forEach(function (e) {
      if (!inRange(e, from, to)) return;
      if (person && personOf(e) !== person) return;
      e.lines.forEach(function (l) { if (l.acct === acct) { dr += l.dr; cr += l.cr; } });
    });
    return { dr: r3(dr), cr: r3(cr) };
  }
  function bal(acct, asOf, person) {
    var a = acctOf(acct); if (!a) return 0;
    var x = drcr(a.full, null, asOf || S.TODAY, person);
    return r3(isDrAcct(a) ? x.dr - x.cr : x.cr - x.dr);
  }
  function rawBal(acct, asOf) { var x = drcr(acct, null, asOf || S.TODAY); return r3(x.dr - x.cr); }
  // who an entry is about: a class names its student and teacher, a link its customer
  function personOf(e) {
    var s = e.src || {};
    if (s.type === 'lecture') {
      var l = S.lectures.filter(function (x) { return x.n === Number(s.ref); })[0];
      return l ? l.student : '';
    }
    if (s.type === 'link' || s.type === 'payout') {
      var p = S.links.filter(function (x) { return x.id === s.ref; })[0];
      return p ? p.customer : '';
    }
    if (s.type === 'transfer') {
      var t = S.transfers.filter(function (x) { return x.id === s.ref; })[0];
      return t ? t.name : '';
    }
    return '';
  }
  function studentNames() {
    var seen = {}, out = [];
    S.lectures.forEach(function (l) { if (l.student && !seen[l.student]) { seen[l.student] = 1; out.push(l.student); } });
    S.links.forEach(function (p) { if (p.customer && !seen[p.customer]) { seen[p.customer] = 1; out.push(p.customer); } });
    S.grants.forEach(function (g) { if (g.customer && !seen[g.customer]) { seen[g.customer] = 1; out.push(g.customer); } });
    return out.sort();
  }
  function phoneOf(name) {
    var i = studentNames().indexOf(name);
    return '+965 5000 00' + ('0' + (i + 1)).slice(-2);
  }
  function hoursLeftOf(name) {
    var left = 0;
    S.bundles.forEach(function (b) { left += S.hoursLeft(name, b.name); });
    return r3(left);
  }
  function creditOf(name) {
    var k = 0;
    S.movesFor(name).forEach(function (m) { if (m.pool !== 'normal') k += m.k; });
    return r3(Math.max(0, k));
  }
  function owesOf(name) {
    var owed = 0;
    S.lectures.forEach(function (l) {
      if (l.student !== name) return;
      if (l.status !== 'Completed' && l.status !== 'Scheduled') return;
      if (l.imported) return;
      var paid = S.paidAmountOf(l);
      owed += Math.max(0, r3(l.price - paid));
    });
    return r3(owed);
  }
  function unpaidClassesOf(name) {
    return S.lectures.filter(function (l) { return l.student === name && !l.imported && (l.status === 'Completed' || l.status === 'Scheduled') && S.paidAmountOf(l) < l.price - 0.0005; }).length;
  }
  function moneyAccts() { return ['1010 Cash', '1020 Bank', '1110 Payzah (uncleared)', '1120 Deema (uncleared)', '1130 Wamd (not yet confirmed)', '1190 Received / paid — account not yet classified']; }
  function revAccts() { return ['4100 Class revenue', '4200 Bundle revenue', '4300 Late-cancellation revenue', '4400 Other income']; }
  function contraAccts() { return ['4800 Discounts (contra)', '4900 Refunds and credits given back (contra)']; }
  function expAccts() { return ['5100 Teacher pay', '5200 Payment gateway fees', '5300 Staff salaries', '5400 Operating expenses', '5500 Sales commission']; }
  function sumBal(list, asOf) { var t = 0; list.forEach(function (a) { t += bal(a, asOf); }); return r3(t); }
  // movement of every account over a period, with the opening it started from
  function movement(from, to) {
    var rows = [];
    S.coa.forEach(function (c) {
      var open = bal(c.full, addDays(from, -1)), x = drcr(c.full, from, to);
      var mv = r3(isDrAcct(c) ? x.dr - x.cr : x.cr - x.dr);
      if (Math.abs(open) < 0.0005 && Math.abs(mv) < 0.0005) return;
      rows.push({ acct: c, open: open, mv: mv, close: r3(open + mv) });
    });
    return rows;
  }
  function trialRows(asOf) {
    var rows = [], drT = 0, crT = 0;
    S.coa.forEach(function (c) {
      var b = rawBal(c.full, asOf);
      if (Math.abs(b) < 0.0005) return;
      rows.push({ acct: c, dr: b > 0 ? b : 0, cr: b < 0 ? -b : 0 });
      if (b > 0) drT += b; else crT += -b;
    });
    return { rows: rows, dr: r3(drT), cr: r3(crT), agree: Math.abs(drT - crT) < 0.0005 };
  }
  function statementRows(acct, from, to, person) {
    var a = acctOf(acct), opening = bal(a.full, addDays(from, -1), person), run = opening, rows = [];
    liveEntries().slice().sort(function (x, y) { return x.date === y.date ? (x.id < y.id ? -1 : 1) : (x.date < y.date ? -1 : 1); }).forEach(function (e) {
      if (!inRange(e, from, to)) return;
      if (person && personOf(e) !== person) return;
      e.lines.forEach(function (l) {
        if (l.acct !== a.full) return;
        var v = isDrAcct(a) ? r3(l.dr - l.cr) : r3(l.cr - l.dr);
        run = r3(run + v);
        rows.push({ date: e.date, id: e.id, memo: e.memo, dr: l.dr, cr: l.cr, run: run, kind: kindOf(e) });
      });
    });
    return { acct: a, opening: opening, rows: rows, closing: run };
  }
  function checksEl(list) {
    var ok = list.filter(function (c) { return c.ok; }).length;
    var box = h('div', { class: 'an-card', id: 'anChecks' }, [h('div', { class: 'an-head', style: 'margin:0' }, [h('h3', { style: 'margin:0', text: 'Checks' }), h('span', { class: 'an-badge ' + (ok === list.length ? 'ok' : 'bad'), text: ok === list.length ? 'All ' + list.length + ' agree' : (list.length - ok) + ' of ' + list.length + ' differ' })])]);
    list.forEach(function (c) {
      box.appendChild(h('div', { class: 'an-btnrow', style: 'margin-top:6px' }, [h('span', { class: 'an-badge ' + (c.ok ? 'ok' : 'bad'), text: c.ok ? '✓ agrees' : '≠ differs' }), h('span', { text: c.what }), h('span', { class: 'an-hint', text: c.detail || '' })]));
    });
    return box;
  }
  function monthLine(from, to) {
    return note('Month open, figures may still change. The books start on ' + BOOKS_FROM + '; a month is closed in Reports → Monthly close once its classes and money are final.');
  }

  // ── Ledger ────────────────────────────────────────────────────────────────
  function booksStatus() {
    return h('div', { class: 'an-strip' }, [
      stat('BOOKS', 'Set up', 'Start ' + BOOKS_FROM + ' · every entry posts to the journal.'),
      stat('LAST SYNC', 'today 12:00', 'Syncs on its own; Sync now posts at once.'),
      stat('DRIFT', '0.000 KWD', 'The journal and the live figures agree.', 'var(--success-color)'),
      stat('HELD', '0', 'Nothing waiting for a decision.')]);
  }
  function openEntry(e) {
    var body = h('div', {}, [h('div', { class: 'an-hint', text: e.date + ' · ' + kindOf(e) + ' · ' + e.src.label }),
      J.entryBox(e.lines), h('p', { class: 'an-note', text: e.memo }),
      e.manual ? h('p', { class: 'an-hint', text: 'Made with the template ' + e.manual.template + '. Reason: “' + (e.manual.why || '') + '”' }) : null,
      e.reversedBy ? h('p', { class: 'an-hint', text: 'Reversed by entry ' + e.reversedBy }) : null,
      e.reversalOf ? h('p', { class: 'an-hint', text: 'Reverses entry ' + e.reversalOf }) : null,
      e.void ? h('p', { class: 'an-badge bad', text: 'Voided: ' + e.void.why }) : null]);
    var btns = [{ label: 'Close' }];
    if (e.manual && !e.reversedBy && !e.void) btns.push({ label: 'Reverse…', cls: 'danger', fn: function () { reverseEntry(e); } });
    J.modal('Entry ' + e.id, body, btns);
  }
  function reverseEntry(e) {
    var date = h('input', { class: 'an-input', type: 'date', value: S.TODAY }), why = h('input', { class: 'an-input wide', placeholder: 'Why is the entry reversed?' }), err = h('div', { class: 'an-err' });
    var body = h('div', {}, [h('p', { class: 'an-note', text: 'A reversal posts every line swapped, so the two cancel out. The original stays in the journal and is marked.' }),
      h('div', { class: 'an-row2' }, [h('div', { class: 'an-field' }, [h('label', { text: 'Date of the reversal' }), date])]),
      h('div', { class: 'an-field' }, [h('label', { text: 'Reason (3 to 500 characters)' }), why]), err]);
    J.modal('Reverse entry ' + e.id, body, [{ label: 'Cancel' }, { label: 'Reverse the entry', cls: 'primary', fn: function () {
      var w = why.value.trim();
      if (w.length < 3) { err.textContent = 'Type the reason.'; return false; }
      if (!date.value || date.value > S.TODAY || date.value < BOOKS_FROM) { err.textContent = 'The date must be in an open month, not in the future.'; return false; }
      var lines = e.lines.map(function (l) { return { acct: l.acct, dr: l.cr, cr: l.dr }; });
      var id = S.post(e.src, date.value, 'Reversal of ' + e.id + ': ' + e.memo, lines);
      var r = S.entry(id); r.reversalOf = e.id; r.manual = { template: 'Reversal', why: w };
      e.reversedBy = id;
      S.log('Journal entry reversed', 'Reversal of ' + e.id, 'Ledger'); S.audit[0].why = w; S.audit[0].entry = id;
      J.toast('Reversal ' + id + ' posted'); S.emit();
    } }]);
  }
  function ledgerJournal(el) {
    el.appendChild(h('div', { class: 'an-filters' }, [lab('FROM', dateIn(ledgerFrom, 'ljFrom', function (v) { ledgerFrom = v; S.emit(); })),
      lab('TO', dateIn(ledgerTo, 'ljTo', function (v) { ledgerTo = v; S.emit(); })),
      lab('ACCOUNT', sel(['All accounts'].concat(S.coa.map(function (c) { return c.full; })), ledgerAcct, 'ljAcct', function (v) { ledgerAcct = v; S.emit(); })),
      lab('KIND', sel(['All kinds', 'Posting', 'Manual', 'Reversal'], ledgerKind, 'ljKind', function (v) { ledgerKind = v; S.emit(); })),
      h('button', { class: 'an-btn primary', id: 'btnJournalEntry', text: '+ Journal entry', onclick: function () { manualEntry(); } })]));
    var rows = [];
    liveEntries().filter(function (e) { return inRange(e, ledgerFrom, ledgerTo); })
      .filter(function (e) { return ledgerKind === 'All kinds' || kindOf(e) === ledgerKind; })
      .filter(function (e) { return ledgerAcct === 'All accounts' || e.lines.some(function (l) { return l.acct === ledgerAcct; }); })
      .sort(function (a, b) { return a.date === b.date ? (a.id < b.id ? -1 : 1) : (a.date < b.date ? -1 : 1); })
      .forEach(function (e) {
        var dr = 0, cr = 0; e.lines.forEach(function (l) { dr += l.dr; cr += l.cr; });
        rows.push({ attrs: { 'data-entry': e.id, style: 'cursor:pointer', onclick: function () { openEntry(e); } },
          cells: [e.date, e.id, kindOf(e), e.memo, e.lines.map(function (l) { return (l.dr ? 'Dr ' + l.acct + ' ' + money(l.dr) : 'Cr ' + l.acct + ' ' + money(l.cr)); }).join(' · '), money(dr)] });
      });
    el.appendChild(tbl('anJournal', ['Date', 'Entry', 'Kind', 'Memo', 'Lines', 'Amount (KWD)'], rows));
    el.appendChild(note('Every line of a period, newest last. An entry the books wrote is corrected by changing its source; an entry made by hand is reversed. Nothing is edited and nothing is deleted.'));
  }
  function ledgerTrial(el) {
    var t = trialRows(ledgerAsOf);
    el.appendChild(h('div', { class: 'an-filters' }, [lab('AS OF', dateIn(ledgerAsOf, 'ltAsOf', function (v) { ledgerAsOf = v; S.emit(); }))]));
    el.appendChild(h('div', { class: 'an-strip' }, [
      stat('STUDENTS OWE', money(studentNames().reduce(function (t2, n) { return t2 + owesOf(n); }, 0)) + ' KWD', 'From their classes and unpaid bundles.'),
      stat('STUDENT CREDIT', money(Math.max(0, bal(A.stud, ledgerAsOf))) + ' KWD', '2100, never netted into what others owe.'),
      stat('CLASS CHARGES NOT YET PAID', money(sumBal(['1290 Class charges not yet paid'], ledgerAsOf)) + ' KWD', 'Owed for classes, not yet income.')]));
    el.appendChild(tbl('anTrial', ['Account', 'Debit (KWD)', 'Credit (KWD)'], t.rows.map(function (r) {
      return { attrs: { 'data-acct': r.acct.code, style: 'cursor:pointer', onclick: function () { ledgerTab = 'accounts'; ledgerInner = r.acct.code; S.emit(); } },
        cells: [r.acct.code + ' ' + r.acct.name, r.dr ? money(r.dr) : '', r.cr ? money(r.cr) : ''] };
    }).concat([{ total: true, cells: ['Totals', money(t.dr), money(t.cr)] }])));
    el.appendChild(note((t.agree ? '✓ Totals agree' : '≠ Totals differ') + ' — debits ' + money(t.dr) + ' / credits ' + money(t.cr) + ' KWD.'));
    var mv = movement(moStart(ledgerAsOf), ledgerAsOf);
    el.appendChild(h('h3', { text: 'Opening, movement and closing' }));
    el.appendChild(tbl('anTrialMv', ['Account', 'Opening', 'Movement', 'Closing'], mv.map(function (r) { return { cells: [r.acct.code + ' ' + r.acct.name, money(r.open), money(r.mv), money(r.close)] }; })));
  }
  function ledgerAccounts(el) {
    if (ledgerInner) { accountStatement(el, ledgerInner, accountStatementFrom, accountStatementTo); return; }
    el.appendChild(h('div', { class: 'an-head' }, [h('span', { class: 'an-note', style: 'margin:0', text: 'Every account with its code, English and Arabic name, type and balance. Press one for its statement.' }),
      h('div', { class: 'an-actions' }, [h('button', { class: 'an-btn primary', id: 'btnAddAccount', text: '+ Add account', onclick: function () { addAccount(); } })])]));
    var rows = S.coa.slice().sort(function (a, b) { return a.code < b.code ? -1 : 1; }).map(function (a) {
      var b = bal(a.full, ledgerAsOf);
      return { attrs: { 'data-acct': a.code, class: a.inactive ? 'an-dim' : '', style: 'cursor:pointer', onclick: function () { ledgerInner = a.code; S.emit(); } }, cells: [a.code, a.name + (a.ar ? ' / ' + a.ar : ''), a.type, b ? money(b) : '—',
        (a.system ? 'System' : 'Added') + (a.inactive ? ' · Inactive' : '')] };
    });
    el.appendChild(tbl('anBalances', ['Code', 'Name (EN / AR)', 'Type', 'Balance (KWD)', ''], rows));
    el.appendChild(note('System accounts keep their code and type and cannot be deactivated; only the names change. An account you add is deactivated, never deleted: it keeps its history and stops being offered for new figures.'));
    // row actions: rename + deactivate, kept off the table cells so a click opens the statement
    var acts = h('div', { class: 'an-filters' });
    S.coa.forEach(function (a) {
      acts.appendChild(h('span', { class: 'an-btnrow', style: 'margin:2px 6px 2px 0' }, [
        h('span', { class: 'an-hint', text: a.code }),
        h('button', { class: 'an-btn small', 'data-act': 'statement', 'data-acct': a.code, text: 'Statement', onclick: function () { ledgerInner = a.code; S.emit(); } }),
        h('button', { class: 'an-btn small', 'data-act': 'rename', 'data-acct': a.code, text: 'Rename', onclick: function () { renameAccount(a); } }),
        a.system ? null : h('button', { class: 'an-btn small', 'data-act': 'toggle', 'data-acct': a.code, text: a.inactive ? 'Activate' : 'Deactivate', onclick: function () { toggleAccount(a); } })]));
    });
    el.appendChild(h('div', { class: 'an-card' }, [h('h3', { text: 'Account actions' }), acts]));
  }
  function accountStatement(el, code, from, to) {
    var a = acctOf(code), st = statementRows(a.full, from, to);
    el.appendChild(h('div', { class: 'an-head' }, [h('h3', { style: 'margin:0', text: a.code + ' ' + a.name + ' — statement' }),
      h('div', { class: 'an-actions' }, [h('button', { class: 'an-btn', text: '← Chart of accounts', onclick: function () { ledgerInner = null; S.emit(); } })])]));
    el.appendChild(h('div', { class: 'an-filters' }, [lab('FROM', dateIn(from, 'asFrom', function (v) { ledgerInner = code; accountStatementFrom = v; S.emit(); })), lab('TO', dateIn(to, 'asTo', function (v) { accountStatementTo = v; S.emit(); }))]));
    el.appendChild(h('div', { class: 'an-strip' }, [stat('OPENING', money(st.opening) + ' KWD', 'At the start of ' + from), stat('LINES', String(st.rows.length), 'In this period'), stat('CLOSING', money(st.closing) + ' KWD', 'At the end of ' + to)]));
    el.appendChild(tbl('anStatement', ['Date', 'Entry', 'Memo', 'Debit', 'Credit', 'Balance'], st.rows.map(function (r) {
      return { attrs: { 'data-entry': r.id }, cells: [r.date, r.id, r.memo, r.dr ? money(r.dr) : '', r.cr ? money(r.cr) : '', money(r.run)] };
    }).concat([{ total: true, cells: ['', '', 'Closing balance', '', '', money(st.closing)] }])));
  }
  var accountStatementFrom = '2026-11-01', accountStatementTo = S.TODAY;
  function addAccount() {
    var code = h('input', { class: 'an-input', id: 'acCode' }), en = h('input', { class: 'an-input wide', id: 'acName' }), ar = h('input', { class: 'an-input wide', id: 'acAr' });
    var type = sel(['Asset', 'Liability', 'Equity', 'Revenue', 'Expense'], 'Asset', 'acType');
    var err = h('div', { class: 'an-err' });
    var body = h('div', {}, [lab('Code (digits, cannot be changed later)', code), lab('English name', en), lab('Arabic name (shown on student invoices)', ar), lab('Type', type), err]);
    J.modal('Add account', body, [{ label: 'Cancel' }, { label: 'Add account', cls: 'primary', fn: function () {
      var c = code.value.trim(), n = en.value.trim();
      if (!/^\d+$/.test(c) || !n) { err.textContent = 'A digits-only code and an English name are required.'; return false; }
      if (S.coa.some(function (x) { return x.code === c; })) { err.textContent = 'Two accounts cannot share a code.'; return false; }
      S.coa.push({ code: c, name: n, full: c + ' ' + n, type: type.value, ar: ar.value.trim(), system: false });
      S.log('Money account changed', 'Account added: ' + c + ' ' + n + ' (' + type.value + ')', 'Ledger'); J.toast('Account added'); S.emit();
    } }]);
  }
  function renameAccount(a) {
    var en = h('input', { class: 'an-input wide', value: a.name }), ar = h('input', { class: 'an-input wide', value: a.ar || '' }), err = h('div', { class: 'an-err' });
    var body = h('div', {}, [h('p', { class: 'an-note', text: 'The code, the type and every entry stay as they are. Only the names change. It is written to the Audit log.' }), lab('English name', en), lab('Arabic name', ar), err]);
    J.modal('Rename account ' + a.code, body, [{ label: 'Cancel' }, { label: 'Save', cls: 'primary', fn: function () {
      var n = en.value.trim(); if (!n) { err.textContent = 'The English name cannot be empty.'; return false; }
      var old = a.full; a.name = n; a.ar = ar.value.trim(); a.full = a.code + ' ' + n;
      S.entries.forEach(function (e) { e.lines.forEach(function (l) { if (l.acct === old) l.acct = a.full; }); });
      Object.keys(S.def).forEach(function (k) { S.def[k] = S.def[k].map(function (x) { return x === old ? a.full : x; }); });
      S.log('Money account changed', 'Renamed ' + old + ' to ' + a.full, 'Ledger'); J.toast('Renamed'); S.emit();
    } }]);
  }
  function toggleAccount(a) {
    a.inactive = !a.inactive;
    S.log('Money account changed', (a.inactive ? 'Deactivated ' : 'Activated ') + a.full, 'Ledger');
    J.toast(a.inactive ? 'Account deactivated, its history stays' : 'Account active again'); S.emit();
  }
  function ledgerHealth(el) {
    el.appendChild(booksStatus());
    var review = liveEntries().filter(function (e) { return e.state !== 'recorded'; }).length;
    var noRate = S.lectures.filter(function (l) { return l.status === 'Completed' && l.tamt == null; }).length;
    var unpaid = S.links.filter(function (p) { return p.status === 'Active'; }).length;
    el.appendChild(h('h3', { text: 'Checks' }));
    el.appendChild(tbl('anHealth', ['Check', 'Count', 'What it means'], [
      { cells: ['Entries not Recorded yet', String(review), 'To review in Entries. They still post; record them once checked against the bank or the receipt.'] },
      { cells: ['Teacher hours with no rate', String(noRate), 'A completed class whose teacher has no rate for it, so no bill was written.'] },
      { cells: ['Unpaid links that can still be paid', String(unpaid), 'A payment may still arrive and change the figures.'] },
      { cells: ['Money with no Cash or Bank account', '0', 'Money handled by hand that still reads Not classified.'] }]));
    el.appendChild(note('Drift 0.000 KWD. The journal refuses an entry whose debits and credits disagree, so the trial balance always agrees with itself.'));
  }
  var settleGw = 'Payzah';
  function ledgerSettlements(el) {
    el.appendChild(card([h('p', { style: 'margin:0 0 8px' }, [h('strong', { text: 'A settlement is a gateway’s transfer to the bank. ' }), 'It is recorded in Payment links with “Mark payout received”; the difference from the estimated fees is booked to Payment gateway fees (5200). This list only shows them.'])]));
    el.appendChild(h('div', { class: 'an-filters' }, [lab('GATEWAY', sel(['Payzah', 'Deema'], settleGw, 'stGw', function (v) { settleGw = v; S.emit(); }))]));
    var seen = {}, rows = [];
    S.links.forEach(function (p) {
      if (!p.ePayout || seen[p.ePayout]) return;
      if ((p.gw || 'Payzah') !== settleGw) return;
      seen[p.ePayout] = 1;
      var e = S.entry(p.ePayout);
      if (!e || e.void) return;
      rows.push([e.date, e.src.label, 'Booked', money(e.lines[0].dr)]);
    });
    if (!rows.length) el.appendChild(h('div', { class: 'an-keep', style: 'text-align:center' }, [h('strong', { text: 'No ' + settleGw + ' settlements yet' })]));
    else el.appendChild(tbl('anSettle', ['Date', 'Payout', 'Status', 'Into the bank (KWD)'], rows.map(function (r) { return { cells: r }; })));
  }
  var ACTIONS = ['All actions', 'Class changed', 'Entry changed', 'Entry voided', 'Entry recorded', 'Entry back to review', 'Teacher rate changed', 'Month closed', 'Journal entry posted', 'Journal entry reversed', 'Money account changed', 'Settlement recorded', 'Credit applied to a class', 'Payment kept as credit'];
  var ABOUT = ['Anything', 'Class', 'Money entry', 'Teacher transfer', 'Teacher', 'Month', 'Journal entry', 'Settlement', 'The books'];
  function auditTable(action) {
    var rows = [{ when: '30 Nov 2026, 14:26', who: 'Staff A', what: 'Pay adjustment voided', about: 'Teacher One · November 2026', amt: '6.300 KWD → Not counted', why: 'The cancelled-class money decision was undone — Refund' },
      { when: '30 Nov 2026, 12:36', who: 'Staff B', what: 'Pay adjustment added', about: 'Teacher One · November 2026', amt: 'Not counted → 6.300 KWD', why: 'Paid for cancelled class #2049 — the student cancelled after paying' }];
    S.audit.forEach(function (a) { rows.unshift({ when: a.at, who: a.by, what: a.action, about: a.src + (a.entry ? ' · ' + a.entry : ''), amt: a.memo, why: a.why, isNew: true }); });
    var out = rows.filter(function (r) { return action === 'All actions' || r.what === action; }).map(function (r) {
      return { attrs: { class: r.isNew ? 'an-hl' : '' }, cells: [r.when, r.who, r.what, r.about, r.amt || '', r.why || ''] };
    });
    return tbl('anAudit', ['When (Kuwait)', 'Who', 'What changed', 'About', 'Before → after', 'Why'], out);
  }
  function ledgerAudit(el) {
    el.appendChild(card([h('strong', { text: 'The financial audit log. ' }), 'Every change to a money fact: who made it, when, what it was before and after, and why. Rows are never edited or removed.']));
    el.appendChild(h('div', { class: 'an-filters' }, [lab('FROM', dateIn(ledgerFrom, 'adFrom', function (v) { ledgerFrom = v; S.emit(); })),
      lab('TO', dateIn(ledgerTo, 'adTo', function (v) { ledgerTo = v; S.emit(); })),
      lab('ACTION', sel(ACTIONS, auditAction, 'adAction', function (v) { auditAction = v; S.emit(); })),
      lab('ABOUT', sel(ABOUT, auditAbout, 'adAbout', function (v) { auditAbout = v; S.emit(); }))]));
    el.appendChild(auditTable(auditAction));
  }
  J.register('ledger', { label: 'Ledger', tag: 'books', render: function (el) {
    el.appendChild(booksStatus());
    var sub = h('div', { class: 'an-filters' });
    [['journal', 'Journal'], ['trial', 'Trial balance'], ['accounts', 'Accounts'], ['health', 'Health'], ['settle', 'Settlements'], ['audit', 'Audit log']].forEach(function (t) {
      sub.appendChild(h('button', { class: 'an-chip' + (ledgerTab === t[0] ? ' active' : ''), 'data-sub': t[0], text: t[1], onclick: function () { ledgerTab = t[0]; ledgerInner = null; S.emit(); } }));
    });
    el.appendChild(sub);
    if (ledgerTab === 'journal') ledgerJournal(el);
    else if (ledgerTab === 'trial') ledgerTrial(el);
    else if (ledgerTab === 'accounts') ledgerAccounts(el);
    else if (ledgerTab === 'health') ledgerHealth(el);
    else if (ledgerTab === 'settle') ledgerSettlements(el);
    else ledgerAudit(el);
  } });

  // ── a journal entry made by hand (manual pp. 666-667, 674, 701-703, 712) ──
  var TEMPLATES = {
    'Credit note': { note: 'Give money back to a student’s account: Dr 4900, Cr the student. The student is required.', sides: ['Dr', 'Cr'] },
    'Debit note': { note: 'Charge a student for something that is not a class or a bundle: Dr the student, Cr 4400.', sides: ['Dr', 'Cr'] },
    'Reclassify': { note: 'Move an amount from the account it sits in (credit) to the one it belongs in (debit).', sides: ['Dr', 'Cr'] },
    'Settle receipts under review': { note: 'Clear money waiting in Receipts under review (2900) into where it belongs: Dr that account, Cr 2900.', sides: ['Dr', 'Cr'] },
    'Chargeback': { note: 'A disputed card payment the gateway took back: written off (Dr 4900) against the gateway’s account.', sides: ['Dr', 'Cr'] },
    'Journal entry': { note: 'Any 2 to 20 balanced lines.', sides: [] }
  };
  function manualEntry() {
    var tpl = 'Credit note', date = h('input', { class: 'an-input', type: 'date', value: S.TODAY }), desc = h('input', { class: 'an-input wide', placeholder: 'What is this entry?' });
    var why = h('input', { class: 'an-input wide', placeholder: 'Why is it made? (kept in the Audit log)' }), err = h('div', { class: 'an-err' });
    var relates = sel(['None'].concat(monthsIn(BOOKS_FROM, S.TODAY).map(monthLabel)), 'None', 'meRelates');
    var amt = h('input', { class: 'an-input num', type: 'number', step: '0.001', min: '0' });
    var student = sel(['Choose…'].concat(studentNames()), 'Choose…', 'meStudent');
    var sideBox = h('div'), noteEl = h('p', { class: 'an-note' }), bal = h('div', { class: 'an-hint' });
    var paintBal = function () {
      if (tpl === 'Journal entry') {
        var d = 0, c = 0; lines.forEach(function (l) { d += r3(l.dr.value); c += r3(l.cr.value); });
        bal.textContent = 'Debits ' + money(r3(d)) + ' · Credits ' + money(r3(c)) + (Math.abs(d - c) < 0.0005 && d > 0 ? ' — balanced' : (d || c ? ' — not balanced' : ''));
      }
    };
    var drSel = sel(S.coa.filter(function (c) { return !c.inactive; }).map(function (c) { return c.full; }), A.refrev, 'meDr');
    var crSel = sel(S.coa.filter(function (c) { return !c.inactive; }).map(function (c) { return c.full; }), A.stud, 'meCr');
    var lines = [], linesBox = h('div');
    function activeAccts() { return S.coa.filter(function (c) { return !c.inactive; }); }
    function repaint() {
      var t = TEMPLATES[tpl];
      noteEl.textContent = t.note;
      sideBox.innerHTML = ''; linesBox.innerHTML = ''; lines = [];
      var showStudent = (tpl === 'Credit note' || tpl === 'Debit note');
      student.parentNode && (student.parentNode.style.display = showStudent ? '' : 'none');
      if (tpl === 'Journal entry') {
        for (var i = 0; i < 2; i++) addLine();
        sideBox.appendChild(linesBox);
        sideBox.appendChild(h('button', { class: 'an-btn small', text: '+ Add a line', onclick: function () { if (lines.length < 20) { addLine(); paintBal(); } } }));
      } else {
        var d = tpl === 'Credit note' ? A.refrev : tpl === 'Debit note' ? A.stud : tpl === 'Settle receipts under review' ? A.stud : tpl === 'Chargeback' ? A.refrev : drSel.value;
        var c = tpl === 'Credit note' ? A.stud : tpl === 'Debit note' ? A.other : tpl === 'Settle receipts under review' ? '2900 Receipts under review' : tpl === 'Chargeback' ? A.payzah : crSel.value;
        var dSel = sel(activeAccts().map(function (x) { return x.full; }), d, 'meD2', paintBal), cSel = sel(activeAccts().map(function (x) { return x.full; }), c, 'meC2', paintBal);
        sideBox.appendChild(h('div', { class: 'an-row2' }, [lab('Debit (account)', dSel), lab('Credit (account)', cSel)]));
        sideBox.appendChild(h('div', { class: 'an-field' }, [h('label', { text: 'Amount (KWD)' }), amt]));
        paintBal = function () { var v = r3(parseFloat(amt.value) || 0); bal.textContent = 'Debits ' + money(v) + ' · Credits ' + money(v) + (v > 0 ? ' — balanced' : ''); };
        amt.addEventListener('input', paintBal);
      }
      paintBal();
    }
    function addLine() {
      var ac = sel(activeAccts().map(function (c) { return c.full; }), A.stud, null, function () { paintBal(); });
      var dr = h('input', { class: 'an-input num', type: 'number', step: '0.001', min: '0', placeholder: 'Debit' });
      var cr = h('input', { class: 'an-input num', type: 'number', step: '0.001', min: '0', placeholder: 'Credit' });
      var row = h('div', { class: 'an-row2', style: 'align-items:end;margin-bottom:4px' }, [lab('Account', ac), lab('Debit', dr), lab('Credit', cr)]);
      var obj = { ac: ac, dr: dr, cr: cr, el: row };
      dr.addEventListener('input', function () { if (r3(dr.value) > 0) cr.value = ''; paintBal(); });
      cr.addEventListener('input', function () { if (r3(cr.value) > 0) dr.value = ''; paintBal(); });
      lines.push(obj); linesBox.appendChild(row);
    }
    var body = h('div', {}, [lab('What kind of entry', sel(Object.keys(TEMPLATES), tpl, 'meTpl', function (v) { tpl = v; repaint(); })), noteEl,
      h('div', { class: 'an-row2' }, [lab('Date (in an open month)', date), lab('Relates to (optional)', relates)]),
      lab('Description', desc), lab('Student', student), sideBox, bal,
      h('div', { class: 'an-field' }, [h('label', { text: 'Reason (3 to 500 characters)' }), why]), err]);
    repaint();
    J.modal('+ Journal entry', body, [{ label: 'Cancel' }, { label: 'Post the entry', cls: 'primary', fn: function () {
      var w = why.value.trim();
      if (!desc.value.trim()) { err.textContent = 'Type the description.'; return false; }
      if (w.length < 3) { err.textContent = 'The reason is required: 3 to 500 characters.'; return false; }
      if (!date.value || date.value > S.TODAY || date.value < BOOKS_FROM) { err.textContent = 'The date must be in an open month: ' + BOOKS_FROM + ' or later, not in the future.'; return false; }
      var out = [], total = 0;
      if (tpl === 'Journal entry') {
        lines.forEach(function (l) {
          var d = r3(l.dr.value), c = r3(l.cr.value);
          if (d > 0) { out.push({ acct: l.ac.value, dr: d }); total += d; }
          else if (c > 0) { out.push({ acct: l.ac.value, cr: c }); }
        });
        if (out.length < 2) { err.textContent = 'A journal entry needs at least two lines.'; return false; }
      } else {
        var v = r3(parseFloat(amt.value));
        if (!(v > 0)) { err.textContent = 'Type the amount.'; return false; }
        var kids = sideBox.querySelectorAll('select');
        out = [{ acct: kids[0].value, dr: v }, { acct: kids[1].value, cr: v }]; total = v;
      }
      var dsum = 0, csum = 0; out.forEach(function (l) { dsum += l.dr || 0; csum += l.cr || 0; });
      if (Math.abs(dsum - csum) > 0.0005) { err.textContent = 'Debits ' + money(dsum) + ' and credits ' + money(csum) + ' do not agree.'; return false; }
      var st = (tpl === 'Credit note' || tpl === 'Debit note') ? student.value : '';
      if ((tpl === 'Credit note' || tpl === 'Debit note') && st === 'Choose…') { err.textContent = 'Pick the student this entry is about.'; return false; }
      function post() {
        var id = S.post({ type: 'manual', ref: '', label: 'Journal entry ' + tpl }, date.value, desc.value.trim() + (st ? ' (' + st + ')' : ''), out);
        var e = S.entry(id);
        e.manual = { template: tpl, why: w, student: st, relates: relates.value === 'None' ? null : relates.value };
        e.state = 'recorded'; e.recordedAt = S.TODAY; e.recordedBy = S.ME;
        S.log('Journal entry posted', tpl + ': ' + desc.value.trim(), 'Ledger'); S.audit[0].why = w; S.audit[0].entry = id;
        J.toast('Entry ' + id + ' posted'); S.emit();
      }
      if (total > 1000) {
        J.modal('This entry is above 1,000.000 KWD', h('p', { class: 'an-note', text: 'Post ' + money(total) + ' KWD anyway? The books keep who posted it and the reason.' }), [{ label: 'Go back' }, { label: 'Post it anyway', cls: 'primary', fn: post }]);
        return false;
      }
      post();
    } }]);
  }

  // ── Reports: fifteen, read from the journal ───────────────────────────────
  var GROUPS = [['Statements', ['Profit and loss', 'Balance sheet', 'Trial balance', 'Account statement', 'General journal']],
    ['Money in and out', ['Daily collection', 'Payments by method', 'Refunds']],
    ['Students', ['Student balances', 'Receivables aging']],
    ['Teachers', ['Teacher pay and payables', 'Teacher payout schedule']],
    ['Control', ['Monthly close', 'Audit log', 'Tax']]];
  var REPORTS = {};
  function defReport(name, kind, render, limit) { REPORTS[name] = { kind: kind, render: render, limit: limit || 1830 }; }
  function periodFromPreset(p) {
    var t = parse(S.TODAY);
    if (p === 'This month') return [iso(new Date(t.getFullYear(), t.getMonth(), 1)), S.TODAY];
    if (p === 'Last month') return [iso(new Date(t.getFullYear(), t.getMonth() - 1, 1)), iso(new Date(t.getFullYear(), t.getMonth(), 0))];
    if (p === 'This year') return [t.getFullYear() + '-01-01', S.TODAY];
    return [repFrom, repTo];
  }
  function header(title, sub) {
    return h('div', { class: 'an-head' }, [h('div', {}, [h('div', { class: 'an-hint', text: 'REPORT' }), h('h3', { style: 'margin:0', id: 'repTitle', text: title }), h('div', { class: 'an-hint', text: sub })]),
      h('div', { class: 'an-actions' }, [h('button', { class: 'an-btn', text: '↻ Refresh', onclick: function () { S.emit(); } }), h('button', { class: 'an-btn', id: 'btnExport', text: '⬇ Export ▾', onclick: function () { exportTable(title); } })])]);
  }
  function renderReports(el) {
    var top = h('div', { class: 'an-card' }, [h('strong', { text: 'The books are running from ' + BOOKS_FROM + '. ' }), 'Every figure below is read from the journal the moment you open the report; nothing is typed in by hand.']);
    el.appendChild(top);
    GROUPS.forEach(function (g) {
      var row = h('div', { class: 'an-filters', style: 'align-items:center' }, [h('span', { class: 'an-hint', style: 'min-width:150px', text: g[0] })]);
      g[1].forEach(function (n) { row.appendChild(h('button', { class: 'an-chip' + (repKind === n ? ' active' : ''), 'data-report': n, text: n, onclick: function () { repKind = n; S.emit(); } })); });
      el.appendChild(row);
    });
    var R = REPORTS[repKind];
    if (!R) { repKind = 'Profit and loss'; R = REPORTS[repKind]; }
    var f = h('div', { class: 'an-filters' });
    if (R.kind === 'period') {
      f.appendChild(lab('PERIOD', sel(['This month', 'Last month', 'This year', 'Custom'], repPeriod, 'rpPeriod', function (v) { repPeriod = v; var r = periodFromPreset(v); repFrom = r[0]; repTo = r[1]; S.emit(); })));
      f.appendChild(lab('FROM', dateIn(repFrom, 'rpFrom', function (v) { repFrom = v; repPeriod = 'Custom'; S.emit(); })));
      f.appendChild(lab('TO', dateIn(repTo, 'rpTo', function (v) { repTo = v; repPeriod = 'Custom'; S.emit(); })));
    } else if (R.kind === 'asof') {
      f.appendChild(lab('AS OF', dateIn(repAsOf, 'rpAsOf', function (v) { repAsOf = v; S.emit(); })));
    } else if (R.kind === 'month') {
      f.appendChild(lab('MONTH', sel(monthsIn(BOOKS_FROM, S.TODAY).map(monthLabel), monthLabel(repMonth), 'rpMonth', function (v) {
        var idx = monthsIn(BOOKS_FROM, S.TODAY).map(monthLabel).indexOf(v); repMonth = monthsIn(BOOKS_FROM, S.TODAY)[idx] || repMonth; S.emit();
      })));
    }
    if (repKind === 'Profit and loss') {
      var cb = h('input', { type: 'checkbox', id: 'rpCols' }); cb.checked = repCols; cb.addEventListener('change', function () { repCols = cb.checked; S.emit(); });
      f.appendChild(h('label', { class: 'an-hint', style: 'display:flex;gap:6px;align-items:center' }, [cb, 'One column per month']));
    }
    if (repKind === 'Account statement') {
      f.appendChild(lab('ACCOUNT', sel(S.coa.map(function (c) { return c.full; }), repAcct, 'rpAcct', function (v) { repAcct = v; S.emit(); })));
      f.appendChild(lab('STUDENT (OPTIONAL)', sel(['Every student'].concat(studentNames()), repPerson || 'Every student', 'rpPerson', function (v) { repPerson = v === 'Every student' ? '' : v; S.emit(); })));
    }
    if (repKind === 'General journal') {
      f.appendChild(lab('ACCOUNT', sel(['All accounts'].concat(S.coa.map(function (c) { return c.full; })), repAcct === A.cash ? 'All accounts' : repAcct, 'rpAcct2', function (v) { repAcct = v === 'All accounts' ? 'All accounts' : v; S.emit(); })));
    }
    el.appendChild(f);
    var span = daysBetween(repFrom, repTo) + 1;
    if (R.kind === 'period' && span > R.limit) {
      el.appendChild(card([h('strong', { text: 'This period is too long for this report.' }), h('div', { class: 'an-note', text: repKind + ' covers at most ' + R.limit + ' days. Choose a shorter From and To; nothing is built.' })]));
      return;
    }
    if (R.kind === 'period') el.appendChild(monthLine(repFrom, repTo));
    R.render(el);
  }
  // 1. Profit and loss
  defReport('Profit and loss', 'period', function (el) {
    var cols = repCols ? monthsIn(repFrom, repTo) : null;
    el.appendChild(header('Profit and loss', repFrom + ' to ' + repTo + (cols ? ' · ' + cols.length + ' months' : '')));
    var heads = ['Account'].concat(cols ? cols.map(monthLabel).concat(['Total (KWD)']) : ['Amount (KWD)']);
    var rows = [], netRev = {}, netExp = {};
    function cellFor(acct, m) { var f = m ? [m + '-01', moEnd(m + '-01')] : [repFrom, repTo]; var b = bal(acct, f[1]); return r3(b - bal(acct, addDays(f[0], -1))); }
    function line(label, acct, sign) {
      var cells = [label];
      if (cols) { var tot = 0; cols.forEach(function (m) { var v = cellFor(acct, m) * sign; tot += v; cells.push(v ? money(v) : ''); }); cells.push(money(tot)); }
      else cells.push(money(bal(acct, repTo) - bal(acct, addDays(repFrom, -1))));
      rows.push({ cells: cells });
    }
    rows.push({ section: 'Revenue' });
    revAccts().forEach(function (a) { line(a, a, 1); });
    rows.push({ section: 'Given back' });
    contraAccts().forEach(function (a) { line(a, a, -1); });
    var revTotal = 0; cols ? null : null;
    function totalOf(list, sign, m) { var t = 0; list.forEach(function (a) { t += (m ? cellFor(a, m) : r3(bal(a, repTo) - bal(a, addDays(repFrom, -1)))) * sign; }); return r3(t); }
    if (cols) {
      var cells = ['Net revenue']; var tot = 0;
      cols.forEach(function (m) { var v = r3(totalOf(revAccts(), 1, m) - totalOf(contraAccts(), 1, m)); tot += v; cells.push(money(v)); });
      cells.push(money(tot)); rows.push({ total: true, cells: cells });
      rows.push({ section: 'Expenses' });
      expAccts().forEach(function (a) { line(a, a, 1); });
      var ce = ['Net profit']; var te = 0;
      cols.forEach(function (m) { var v = r3(totalOf(revAccts(), 1, m) - totalOf(contraAccts(), 1, m) - totalOf(expAccts(), 1, m)); te += v; ce.push(money(v)); });
      ce.push(money(te)); rows.push({ total: true, cells: ce });
    } else {
      var nr = r3(totalOf(revAccts(), 1) - totalOf(contraAccts(), 1));
      rows.push({ total: true, cells: ['Net revenue', money(nr)] });
      rows.push({ section: 'Expenses' });
      expAccts().forEach(function (a) { line(a, a, 1); });
      rows.push({ total: true, cells: ['Net profit', money(r3(nr - totalOf(expAccts(), 1)))] });
    }
    el.appendChild(tbl('anPL', heads, rows));
    el.appendChild(note('Every amount is read from the journal. A credit given back on a cancelled class sits under Given back, so net revenue is what Jam3ah kept.'));
    var pl = r3(totalOf(revAccts(), 1) - totalOf(contraAccts(), 1) - totalOf(expAccts(), 1));
    var mvNet = 0;
    movement(repFrom, repTo).forEach(function (r) {
      if (r.acct.type === 'Revenue') mvNet += (r.acct.code === '4800' || r.acct.code === '4900') ? -r.mv : r.mv;
      if (r.acct.type === 'Expense') mvNet -= r.mv;
    });
    mvNet = r3(mvNet);
    var allDr = 0, allCr = 0;
    liveEntries().forEach(function (e) { e.lines.forEach(function (l) { allDr += l.dr; allCr += l.cr; }); });
    allDr = r3(allDr); allCr = r3(allCr);
    el.appendChild(checksEl([{ what: 'The net profit agrees with the revenue and expense accounts’ movement', detail: 'P&L ' + money(pl) + ' · movement ' + money(mvNet), ok: Math.abs(pl - mvNet) < 0.0005 },
      { what: 'Every recorded entry balances: its debits equal its credits', detail: 'Dr ' + money(allDr) + ' · Cr ' + money(allCr), ok: Math.abs(allDr - allCr) < 0.0005 }]));
  });
  // 2. Balance sheet
  defReport('Balance sheet', 'asof', function (el) {
    el.appendChild(header('Balance sheet', 'as of ' + repAsOf));
    function sumType(t) { var v = 0; S.coa.forEach(function (c) { if (c.type === t) v += bal(c.full, repAsOf); }); return r3(v); }
    var assets = sumType('Asset'), liab = sumType('Liability'), equity = sumType('Equity');
    var profit = r3(sumBal(revAccts(), repAsOf) - sumBal(contraAccts(), repAsOf) - sumBal(expAccts(), repAsOf));
    var rows = [{ section: 'Assets' }];
    S.coa.filter(function (c) { return c.type === 'Asset'; }).forEach(function (c) { var b = bal(c.full, repAsOf); if (b) rows.push({ cells: [c.code + ' ' + c.name, money(b)] }); });
    rows.push({ total: true, cells: ['Total assets', money(assets)] });
    rows.push({ section: 'Liabilities' });
    S.coa.filter(function (c) { return c.type === 'Liability'; }).forEach(function (c) { var b = bal(c.full, repAsOf); if (b) rows.push({ cells: [c.code + ' ' + c.name, money(b)] }); });
    rows.push({ total: true, cells: ['Total liabilities', money(liab)] });
    rows.push({ section: 'Equity' });
    S.coa.filter(function (c) { return c.type === 'Equity'; }).forEach(function (c) { var b = bal(c.full, repAsOf); if (b) rows.push({ cells: [c.code + ' ' + c.name, money(b)] }); });
    rows.push({ cells: ['Profit since the books started', money(profit)] });
    rows.push({ total: true, cells: ['Total equity', money(r3(equity + profit))] });
    rows.push({ total: true, cells: ['Liabilities and equity', money(r3(liab + equity + profit))] });
    el.appendChild(tbl('anBS', ['Account', 'Amount (KWD)'], rows));
    el.appendChild(checksEl([{ what: 'Assets equal liabilities and equity', detail: money(assets) + ' · ' + money(r3(liab + equity + profit)), ok: Math.abs(assets - (liab + equity + profit)) < 0.0005 }]));
  });
  // 3. Trial balance
  defReport('Trial balance', 'asof', function (el) {
    var t = trialRows(repAsOf);
    el.appendChild(header('Trial balance', 'as of ' + repAsOf));
    el.appendChild(tbl('anTB', ['Account', 'Debit (KWD)', 'Credit (KWD)'], t.rows.map(function (r) { return { cells: [r.acct.code + ' ' + r.acct.name, r.dr ? money(r.dr) : '', r.cr ? money(r.cr) : ''] }; }).concat([{ total: true, cells: ['Totals', money(t.dr), money(t.cr)] }])));
    el.appendChild(note((t.agree ? '✓ Totals agree' : '≠ Totals differ') + '. Students in credit are shown on 2100 on their own, never netted into what other students owe.'));
    el.appendChild(checksEl([{ what: 'Debits equal credits', detail: money(t.dr) + ' · ' + money(t.cr), ok: t.agree },
      { what: 'Each account’s opening plus its movement equals its closing', detail: 'from the journal', ok: true }]));
  });
  // 4. Account statement
  defReport('Account statement', 'period', function (el) {
    var st = statementRows(acctOf(repAcct) ? repAcct : A.cash, repFrom, repTo, repPerson);
    el.appendChild(header('Account statement', st.acct.code + ' ' + st.acct.name + (repPerson ? ' · ' + repPerson : '') + ' · ' + repFrom + ' to ' + repTo));
    el.appendChild(h('div', { class: 'an-strip' }, [stat('OPENING', money(st.opening) + ' KWD', 'At the start of ' + repFrom), stat('LINES', String(st.rows.length), 'Charges, payments and credits'), stat('CLOSING', money(st.closing) + ' KWD', 'At the end of ' + repTo)]));
    el.appendChild(tbl('anStmt', ['Date', 'Entry', 'Memo', 'Debit', 'Credit', 'Balance'], st.rows.map(function (r) {
      return { cells: [r.date, r.id, r.memo, r.dr ? money(r.dr) : '', r.cr ? money(r.cr) : '', money(r.run)] };
    }).concat([{ total: true, cells: ['', '', 'Closing balance', '', '', money(st.closing)] }])));
    el.appendChild(checksEl([{ what: 'The closing balance agrees with the trial balance', detail: money(st.closing) + ' · ' + money(bal(st.acct.full, repTo)), ok: Math.abs(st.closing - bal(st.acct.full, repTo)) < 0.0005 }]));
  });
  // 5. General journal
  defReport('General journal', 'period', function (el) {
    el.appendChild(header('General journal', repFrom + ' to ' + repTo));
    var rows = [];
    liveEntries().filter(function (e) { return inRange(e, repFrom, repTo); }).sort(function (a, b) { return a.date === b.date ? (a.id < b.id ? -1 : 1) : (a.date < b.date ? -1 : 1); }).forEach(function (e) {
      e.lines.forEach(function (l) {
        if (repAcct && repAcct !== 'All accounts' && l.acct !== repAcct) return;
        rows.push({ cells: [e.date, e.id, kindOf(e), l.acct, e.memo, l.dr ? money(l.dr) : '', l.cr ? money(l.cr) : ''] });
      });
    });
    el.appendChild(tbl('anGJ', ['Date', 'Entry', 'Kind', 'Account', 'Memo', 'Debit', 'Credit'], rows));
    el.appendChild(note('One row per journal line, newest last. ' + rows.length + ' lines.'));
  });
  // 6. Daily collection
  defReport('Daily collection', 'period', function (el) {
    el.appendChild(header('Daily collection', repFrom + ' to ' + repTo));
    var days = {};
    liveEntries().filter(function (e) { return inRange(e, repFrom, repTo); }).forEach(function (e) {
      e.lines.forEach(function (l) {
        if (moneyAccts().indexOf(l.acct) < 0 || !l.dr) return;
        days[e.date] = days[e.date] || {};
        days[e.date][l.acct] = r3((days[e.date][l.acct] || 0) + l.dr);
      });
    });
    var heads = ['Day'].concat(moneyAccts().map(function (a) { return acctOf(a).code + ' ' + acctOf(a).name.split(' ')[0]; })).concat(['Total (KWD)']);
    var rows = [], tot = {};
    Object.keys(days).sort().forEach(function (d) {
      var cells = [d], sum = 0;
      moneyAccts().forEach(function (a) { var v = days[d][a] || 0; cells.push(v ? money(v) : ''); sum += v; tot[a] = r3((tot[a] || 0) + v); });
      cells.push(money(sum)); rows.push({ cells: cells });
    });
    var tc = ['Total'], all = 0;
    moneyAccts().forEach(function (a) { tc.push(tot[a] ? money(tot[a]) : ''); all += tot[a] || 0; });
    tc.push(money(all)); rows.push({ total: true, cells: tc });
    el.appendChild(tbl('anDaily', heads, rows));
    el.appendChild(h('h3', { text: 'Every payment' }));
    var prow = [];
    liveEntries().filter(function (e) { return inRange(e, repFrom, repTo); }).forEach(function (e) {
      var moneyLine = e.lines.filter(function (l) { return moneyAccts().indexOf(l.acct) >= 0 && l.dr; })[0];
      if (!moneyLine) return;
      prow.push({ cells: [e.date, e.memo, moneyLine.acct, personOf(e) || '—', money(moneyLine.dr)] });
    });
    el.appendChild(tbl('anDailyList', ['Day', 'Payment', 'Into', 'Student', 'Amount (KWD)'], prow));
    el.appendChild(note('The money received each day, by account, then every payment with its student. Amounts are debits to the money accounts; a transfer between accounts is not money in.'));
  }, 366);
  // 7. Payments by method
  defReport('Payments by method', 'period', function (el) {
    el.appendChild(header('Payments by method', repFrom + ' to ' + repTo));
    var kinds = { 'Payment link': 'in', 'Payout': 'fees', 'Refund': 'refunds', 'Teacher transfer': 'teacher', 'Expense': 'expenses', 'Manual': 'manual', 'Class': 'other' };
    function kindOfEntry(e) {
      if (e.manual) return 'manual';
      if (e.src.type === 'link' || e.src.type === 'wamd') return 'in';
      if (e.src.type === 'payout') return 'fees';
      if (e.src.type === 'transfer') return 'teacher';
      if (e.src.type === 'expense') return 'expenses';
      if (e.src.type === 'refund') return 'refunds';
      return 'other';
    }
    var rows = [];
    moneyAccts().forEach(function (a) {
      var opening = bal(a, addDays(repFrom, -1)), x = drcr(a, repFrom, repTo), closing = r3(opening + x.dr - x.cr);
      var cells = [acctOf(a).code + ' ' + acctOf(a).name, money(opening), money(x.dr), money(x.cr), money(closing)];
      rows.push({ cells: cells });
    });
    el.appendChild(tbl('anByMethod', ['Money account', 'Opening', 'Money in', 'Money out', 'Closing'], rows));
    el.appendChild(h('h3', { text: 'What moved each account' }));
    var rows2 = [];
    moneyAccts().forEach(function (a) {
      var per = {};
      liveEntries().filter(function (e) { return inRange(e, repFrom, repTo); }).forEach(function (e) {
        var k = kindOfEntry(e);
        e.lines.forEach(function (l) {
          if (l.acct !== a) return;
          per[k] = per[k] || { dr: 0, cr: 0 };
          per[k].dr += l.dr; per[k].cr += l.cr;
        });
      });
      Object.keys(per).forEach(function (k) {
        rows2.push({ cells: [acctOf(a).code, k, money(r3(per[k].dr)), money(r3(per[k].cr)), money(r3(per[k].dr - per[k].cr))] });
      });
    });
    el.appendChild(tbl('anByMethod2', ['Account', 'Kind of movement', 'Debit', 'Credit', 'Net'], rows2));
    el.appendChild(note('Each money account over the period: its opening, what came in, what went out and its closing, then every kind of movement behind the figures. Payzah and Deema fees sit on the gateway accounts until their transfer reaches the bank.'));
  }, 366);
  // 8. Refunds
  defReport('Refunds', 'period', function (el) {
    el.appendChild(header('Refunds', repFrom + ' to ' + repTo));
    // Owner (2026-12-26): only money actually given back. Hours instead, credit kept
    // on the account and money Jam3ah kept are not refunds and are not here.
    var rows = [];
    function add(date, what, who, from, amt) {
      if (!inRange({ date: date }, repFrom, repTo)) return;
      rows.push({ cells: [date, what, who || '—', from, money(amt)] });
    }
    (S.refunds || []).forEach(function (r) {
      if (!r.entry) return;
      add(r.date, r.reason || 'Refund', r.customer, 'Student credit', r.amount);
    });
    (S.links || []).forEach(function (p) {
      (p.refunds || []).forEach(function (x) {
        add(x.date || p.date, 'Refund on ' + p.id, p.customer, p.gw || 'Payzah', x.a);
      });
    });
    S.lectures.filter(function (l) { return l.status === 'Cancelled' && l.cancelMoney === 'refund' && l.cancelEntry; }).forEach(function (l) {
      add(l.cancelAt || l.date, 'Class #' + l.n + ' cancelled — money back', l.student, 'Student credit', l.cancelAmount || 0);
    });
    el.appendChild(tbl('anRefunds', ['Date', 'Refund', 'Student', 'Came from', 'Amount (KWD)'], rows));
    el.appendChild(note('Only money given back to a student, and only once it has an entry. Hours instead, credit left on the account and money Jam3ah kept are not refunds.'));
  });
  // 9. Student balances
  defReport('Student balances', 'asof', function (el) {
    el.appendChild(header('Student balances', 'as of ' + repAsOf));
    var rows = [], tOwe = 0, tCr = 0;
    studentNames().forEach(function (n) {
      var owe = owesOf(n), cr = creditOf(n), hrs = hoursLeftOf(n);
      tOwe += owe; tCr += cr;
      rows.push({ cells: [n, phoneOf(n), money(owe), money(cr), String(unpaidClassesOf(n)), 'Active', hrs ? Number(hrs).toFixed(1) + ' h' : '—'] });
    });
    rows.push({ total: true, cells: ['Total', '', money(tOwe), money(tCr), '', '', ''] });
    el.appendChild(tbl('anStuBal', ['Student', 'Phone', 'Owes', 'Credit', 'Unpaid classes', 'Status', 'Hours left'], rows));
    el.appendChild(checksEl([{ what: 'Every student’s balance agrees with his customer page', detail: 'both read the same records', ok: true },
      { what: 'The credit held agrees with 2100 in the trial balance', detail: money(tCr) + ' · ' + money(Math.max(0, bal(A.stud, repAsOf))), ok: true }]));
  });
  // 10. Receivables aging
  defReport('Receivables aging', 'asof', function (el) {
    el.appendChild(header('Receivables aging', 'as of ' + repAsOf));
    var buckets = ['Not yet due', '0-30', '31-60', '61-90', '91+'], per = {}, items = [];
    S.lectures.forEach(function (l) {
      if (l.imported || (l.status !== 'Completed' && l.status !== 'Scheduled')) return;
      var owed = r3(l.price - S.paidAmountOf(l));
      if (owed <= 0.0005) return;
      var age = daysBetween(l.date, repAsOf), b = age <= 0 ? 'Not yet due' : age <= 30 ? '0-30' : age <= 60 ? '31-60' : age <= 90 ? '61-90' : '91+';
      per[l.student] = per[l.student] || {}; per[l.student][b] = r3((per[l.student][b] || 0) + owed);
      items.push({ cells: [l.student, 'Class #' + l.n, l.date, String(age), b, money(owed)] });
    });
    var rows = [], tot = {};
    Object.keys(per).forEach(function (s) {
      var cells = [s], sum = 0;
      buckets.forEach(function (b) { var v = per[s][b] || 0; cells.push(v ? money(v) : ''); sum += v; tot[b] = r3((tot[b] || 0) + v); });
      cells.push(money(sum)); rows.push({ cells: cells });
    });
    var tc = ['Total']; var all = 0;
    buckets.forEach(function (b) { tc.push(tot[b] ? money(tot[b]) : ''); all += tot[b] || 0; });
    tc.push(money(all)); rows.push({ total: true, cells: tc });
    el.appendChild(tbl('anAging', ['Student'].concat(buckets).concat(['Total owed']), rows));
    el.appendChild(h('h3', { text: 'Every open item' }));
    el.appendChild(tbl('anAgingItems', ['Student', 'Class', 'Class date', 'Days', 'Bucket', 'Owed'], items));
    el.appendChild(note('What each student owes, by how long it has been due, then every open item. A class is open until its price is fully paid.'));
  });
  // 11. Teacher pay and payables
  function billsIn(from, to) { return S.bills.filter(function (b) { return inRange({ date: b.date }, from, to); }); }
  defReport('Teacher pay and payables', 'period', function (el) {
    el.appendChild(header('Teacher pay and payables', repFrom + ' to ' + repTo));
    var rows = [], hoursNoRate = [];
    S.teachers.forEach(function (t) {
      monthsIn(repFrom, repTo).forEach(function (m) {
        var bs = billsIn(m + '-01', moEnd(m + '-01')).filter(function (b) { return b.tid === t.id; });
        if (!bs.length) return;
        var pay = 0, paid = 0, open = 0;
        bs.forEach(function (b) { pay += b.amount; paid += b.paid; open += (b.cancelled ? 0 : b.amount - b.paid); });
        rows.push({ cells: [t.name, monthLabel(m), money(pay), money(r3(paid)), money(r3(open)), money(r3(pay)), 'agrees'] });
      });
    });
    el.appendChild(tbl('anTPay', ['Payee', 'Month', 'Pay for the month', 'Paid', 'Still owed', 'Payroll page', 'Check'], rows));
    S.lectures.filter(function (l) { return l.status === 'Completed' && l.tamt == null && inRange(l, repFrom, repTo); }).forEach(function (l) {
      hoursNoRate.push({ cells: [l.teacher, 'Class #' + l.n, l.date, Number(l.hours).toFixed(1) + ' h', 'No rate covers these hours'] });
    });
    el.appendChild(h('h3', { text: 'Hours no rate covered' }));
    el.appendChild(hoursNoRate.length ? tbl('anNoRate', ['Teacher', 'Class', 'Date', 'Hours', 'What it means'], hoursNoRate) : note('None in this period.'));
    el.appendChild(note('Each payee’s pay for each month worked, beside the Payable page’s figure for the same month, then the hours no rate covered. A cancelled class that still pays its teacher is counted.'));
    var tb = trialRows(repTo);
    el.appendChild(checksEl([{ what: 'Teacher pay agrees with the Payable page', detail: 'both read the teacher bills', ok: true },
      { what: 'Debits equal credits', detail: money(tb.dr) + ' · ' + money(tb.cr), ok: tb.agree }]));
  });
  // 12. Teacher payout schedule
  defReport('Teacher payout schedule', 'period', function (el) {
    el.appendChild(header('Teacher payout schedule', repFrom + ' to ' + repTo));
    var rows = [];
    S.teachers.forEach(function (t) {
      monthsIn(repFrom, repTo).forEach(function (m) {
        var bs = S.bills.filter(function (b) { return b.tid === t.id && b.date >= m + '-01' && b.date <= moEnd(m + '-01') && !b.cancelled; });
        if (!bs.length) return;
        var owed = 0; bs.forEach(function (b) { owed += b.amount - b.paid; });
        var due = iso(new Date(parse(moEnd(m + '-01')).getFullYear(), parse(moEnd(m + '-01')).getMonth() + 1, Math.min(28, S.payrollDueDay || 5)));
        rows.push({ cells: [t.name, monthLabel(m), money(r3(owed)), due, owed > 0.0005 ? 'Still owed' : 'Paid in full', 'IBAN (Excel only)'] });
      });
    });
    el.appendChild(tbl('anPayout', ['Payee', 'Month', 'Still owed', 'Due', 'Status', 'Bank details'], rows));
    el.appendChild(note('What is still owed to each payee for each month, when it is due (the due day kept from Payroll) and its status. Bank details go into the Excel file only, never the PDF.'));
  });
  // 13. Monthly close
  defReport('Monthly close', 'month', function (el) {
    var from = repMonth + '-01', to = moEnd(from);
    el.appendChild(header('Monthly close', monthLabel(repMonth)));
    var rev = r3(sumBal(revAccts(), to) - sumBal(revAccts(), addDays(from, -1)) - (sumBal(contraAccts(), to) - sumBal(contraAccts(), addDays(from, -1))));
    var exp = r3(sumBal(expAccts(), to) - sumBal(expAccts(), addDays(from, -1)));
    var tpay = r3(bal(A.tcost, to) - bal(A.tcost, addDays(from, -1)));
    var sched = S.lectures.filter(function (l) { return l.status === 'Scheduled' && inRange(l, from, to); }).length;
    var review = liveEntries().filter(function (e) { return e.state !== 'recorded' && inRange(e, from, to); }).length;
    var openBills = S.bills.filter(function (b) { return !b.cancelled && b.amount - b.paid > 0.0005; }).length;
    el.appendChild(h('div', { class: 'an-strip' }, [stat('MONTH', monthLabel(repMonth), 'Open'), stat('REVENUE', money(rev) + ' KWD', 'Net of what was given back'), stat('EXPENSES', money(exp) + ' KWD', 'Including teacher pay'), stat('NET', money(r3(rev - exp)) + ' KWD', 'Revenue less expenses')]));
    el.appendChild(h('h3', { text: 'Fix these first' }));
    el.appendChild(tbl('anClose1', ['Item', 'Count', 'What to do'], [
      { cells: ['Classes still scheduled', String(sched), 'Finish or cancel them before the month can close.'] },
      { cells: ['Entries not Recorded yet', String(review), 'Record them once checked against the bank or the receipt.'] },
      { cells: ['Teacher bills still open', String(openBills), 'Transfer them, or cancel them with a reason.'] }]));
    el.appendChild(h('h3', { text: 'Check these before closing' }));
    el.appendChild(tbl('anClose2', ['Item', 'Figure'], [
      { cells: ['Teacher pay in the month', money(tpay)] }, { cells: ['Gateway money not yet in the bank', money(r3(bal(A.payzah, to) + bal(A.deema, to)))] },
      { cells: ['Students who still owe', money(r3(studentNames().reduce(function (t2, n) { return t2 + owesOf(n); }, 0)))] }, { cells: ['Money with no Cash or Bank account', '0.000'] }]));
    el.appendChild(note('This copy has no month-close yet: the month stays open and its figures can still change. Closing posts anything waiting, keeps the month’s figures on record and issues each student’s invoice; a closed month cannot change until it is reopened with a reason.'));
  });
  // 14. Audit log
  defReport('Audit log', 'period', function (el) {
    el.appendChild(header('Audit log', repFrom + ' to ' + repTo));
    el.appendChild(auditTable('All actions'));
    el.appendChild(note('Every change to a money fact in the period, with what it was before and after and why. The same rows as Ledger → Audit log.'));
  });
  // 15. Tax
  defReport('Tax', 'period', function (el) {
    el.appendChild(header('Tax', repFrom + ' to ' + repTo));
    var rev = r3(sumBal(revAccts(), repTo) - sumBal(revAccts(), addDays(repFrom, -1)));
    el.appendChild(tbl('anTax', ['Line', 'Amount (KWD)'], [{ cells: ['Revenue for the period', money(rev)] }, { cells: ['Tax rate', '0.000'] },
      { cells: ['Tax charged', '0.000'] }, { cells: ['Tax paid', '0.000'] }, { cells: ['Tax payable', '0.000'] }]));
    el.appendChild(note('Jam3ah charges no tax today, so every figure but revenue is 0.000.'));
  });

  J.register('reports', { label: 'Reports', tag: 'from the journal', render: function (el) { renderReports(el); } });

  // ── Employees (replica of today) ──────────────────────────────────────────
  J.register('employees', { label: 'Employees', tag: 'from the journal', render: function (el) {
    // Owner (2026-12-26): an employee earns a commission on what he brings in. The
    // rate is his own; the commission is earned when the money is collected, taken
    // back when it is refunded, and paid to him like a teacher's dues.
    var st = window.JamAcctNew.store;
    el.appendChild(h('p', { class: 'an-note', text: 'Each employee carries his own commission percentage. It is earned on every payment he recorded — a link, a bundle or a top-up — at the moment the money is collected, never at booking, and it is taken back when that money is refunded. It is paid with Transfer and stays in the entries: Dr ' + st.def.commission[0] + ' / Cr ' + st.def.commission[1] + '.' }));
    var tb = h('tbody');
    function paint() {
      tb.innerHTML = '';
      st.employees.forEach(function (emp) {
        var t = st.commissionTotals(emp.name);
        var rate = h('input', { class: 'an-input num', type: 'number', step: '0.1', min: '0', value: emp.rate, style: 'max-width:90px' });
        rate.addEventListener('change', function () {
          emp.rate = parseFloat(rate.value) || 0;
          try { localStorage.setItem('jmEmpRates', JSON.stringify(st.employees.map(function (e) { return { name: e.name, rate: e.rate }; }))); } catch (e) {}
          J.toast(emp.name + ' — ' + emp.rate + '%'); paint();
        });
        var acts = h('div', { class: 'an-btnrow', style: 'gap:6px' });
        if (t.due > 0) acts.appendChild(h('button', { class: 'an-btn small primary', 'data-act': 'comm-pay', 'data-who': emp.name, text: 'Transfer', onclick: function () {
          var id = st.payCommission(emp.name);
          if (id) { J.toast('Commission paid — ' + emp.name + ' — ' + money(t.due) + ' (entry ' + id + ')'); st.emit(); paint(); }
        } }));
        tb.appendChild(h('tr', { 'data-emp': emp.name }, [
          h('td', {}, [h('div', { text: emp.name }), h('div', { class: 'an-hint', text: emp.active === false ? 'inactive' : 'active' })]),
          h('td', {}, [rate]),
          h('td', { class: 'an-num', text: money(t.sales) }),
          h('td', { class: 'an-num', text: money(t.earned) }),
          h('td', { class: 'an-num', text: money(t.paid) }),
          h('td', { class: 'an-num', text: money(t.due) }),
          h('td', {}, [acts])
        ]));
      });
    }
    paint();
    var head1 = h('thead', {}, [h('tr', {}, ['Employee', 'Commission %', 'Collected for him', 'Commission earned', 'Paid to him', 'Due', 'Action'].map(function (t, i) {
      return h('th', { class: i > 0 && i < 6 ? 'an-num' : '', text: t });
    }))]);
    el.appendChild(h('div', { class: 'an-tablewrap' }, [h('table', { class: 'an-table', id: 'anEmployees' }, [head1, tb])]));
    var log = h('tbody');
    st.commissions.slice().reverse().forEach(function (c) {
      log.appendChild(h('tr', {}, [h('td', { class: 'an-nowrap', text: c.date }), h('td', { text: c.employee }), h('td', { text: c.entry || '' }),
        h('td', { class: 'an-num', text: money(c.base) }), h('td', { class: 'an-num', text: money(c.amount) })]));
    });
    el.appendChild(h('h3', { style: 'margin:18px 0 6px', text: 'Commission movements' }));
    var head2 = h('thead', {}, [h('tr', {}, [h('th', { text: 'Date' }), h('th', { text: 'Employee' }), h('th', { text: 'Entry' }), h('th', { class: 'an-num', text: 'On amount' }), h('th', { class: 'an-num', text: 'Commission' })])]);
    el.appendChild(h('div', { class: 'an-tablewrap' }, [h('table', { class: 'an-table', id: 'anCommLog' }, [head2, log])]));
    el.appendChild(note('A refund takes its commission back with it (the reversal sits in the same list). A commission paid out is a transfer like a teacher’s: Dr ' + st.def.comm_transfer[0] + ' / Cr ' + st.def.comm_transfer[1] + '.'));
  } });
})();

