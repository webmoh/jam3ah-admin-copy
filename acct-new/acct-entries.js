/* acct-entries.js — Accounting → Entries. READ-ONLY journal.
   Every entry shows the operation that created it, with a link that opens that
   operation (Lectures row, payment link, expense, transfer) where it is edited
   or undone. There are no Add / Edit / Delete buttons here. Newest first. */
(function () {
  var J = window.JamAcctNew, S = J.store, U = J.util, h = U.h, money = U.money;
  var TAB = { lecture: 'lectures', link: 'paylinks', refund: 'paylinks', payout: 'paylinks', wamd: 'paylinks', expense: 'expenses', transfer: 'payable', billcancel: 'payable' };
  var q = '', type = 'all', inner = 'journal', draft = null;
  function defaults(el) {
    if (!draft) { draft = {}; Object.keys(S.def).forEach(function (k) { draft[k] = S.def[k].slice(); }); }
    el.appendChild(h('p', { class: 'an-note', text: 'The main account for every operation. A change applies to NEW entries only; old entries never change. Each booking dialog shows these accounts and lets you change one for that entry only.' }));
    var tb = h('tbody');
    Object.keys(S.OPS).forEach(function (k) {
      var op = S.OPS[k], cell = h('div', {});
      op.sides.forEach(function (side, i) {
        var sel = h('select', { class: 'an-select', 'data-op': k, 'data-line': i, style: 'max-width:260px' });
        S.coa.forEach(function (c) { var o = h('option', { text: c.full, value: c.full }); if (c.full === draft[k][i]) o.selected = true; sel.appendChild(o); });
        sel.addEventListener('change', function () { draft[k][i] = sel.value; });
        cell.appendChild(h('div', { class: 'an-btnrow', style: 'margin:3px 0' }, [h('span', { class: 'an-badge ' + (side === 'Dr' ? 'info' : ''), text: side }), h('span', { style: 'min-width:150px', text: op.names[i] }), sel]));
      });
      tb.appendChild(h('tr', { 'data-op': k }, [h('td', { class: 'an-nowrap', text: op.label }), h('td', {}, [cell])]));
    });
    el.appendChild(h('div', { class: 'an-tablewrap' }, [h('table', { class: 'an-table', id: 'anDefaults' }, [h('thead', {}, [h('tr', {}, [h('th', { text: 'Operation' }), h('th', { text: 'Default accounts' })])]), tb])]));
    el.appendChild(h('div', { class: 'an-btnrow' }, [h('button', { class: 'an-btn primary', id: 'btnSaveDefaults', text: 'Save default accounts', onclick: function () {
      Object.keys(draft).forEach(function (k) { S.def[k] = draft[k].slice(); }); draft = null; S.log('Default accounts changed', 'Applies to new entries only', 'Entries'); J.toast('Saved. New entries use these accounts.'); S.emit(); } }),
      h('button', { class: 'an-btn', text: 'Discard changes', onclick: function () { draft = null; S.emit(); } })]));
  }
  function render(el) {
    el.appendChild(h('div', { class: 'an-head' }, [h('h2', { text: 'Entries' }), h('span', { class: 'an-note', style: 'margin:0', text: inner === 'journal' ? 'Read-only. To change an entry, open its source and edit or undo it there.' : '' })]));
    var tabs = h('div', { class: 'an-inner' });
    [['journal', 'Journal'], ['defaults', 'Default accounts']].forEach(function (t) { tabs.appendChild(h('button', { class: 'an-chip' + (inner === t[0] ? ' active' : ''), 'data-inner': t[0], text: t[1], onclick: function () { inner = t[0]; draft = null; S.emit(); } })); });
    el.appendChild(tabs);
    if (inner === 'defaults') { defaults(el); return; }
    var f = h('div', { class: 'an-filters' });
    var inp = h('input', { class: 'an-input wide', placeholder: 'Search memo or account', value: q, id: 'enQ' });
    inp.addEventListener('change', function () { q = inp.value; S.emit(); });
    f.appendChild(inp);
    ['all', 'lecture', 'link', 'payout', 'wamd', 'refund', 'expense', 'transfer', 'billcancel'].forEach(function (t) { f.appendChild(h('button', { class: 'an-chip' + (type === t ? ' active' : ''), text: t === 'all' ? 'All' : t, onclick: function () { type = t; S.emit(); } })); });
    el.appendChild(f);
    var tb = h('tbody');
    S.entries.slice().sort(function (a, b) { return a.date === b.date ? (a.id < b.id ? 1 : -1) : (a.date < b.date ? 1 : -1); }).filter(function (e) {
      return (type === 'all' || e.src.type === type) && (!q || (e.memo + e.lines.map(function (l) { return l.acct; }).join(' ')).toLowerCase().indexOf(q.toLowerCase()) >= 0);
    }).forEach(function (e) {
      var lines = h('div', {}, e.lines.map(function (l) { return h('div', { class: 'an-mono' + (l.cr ? ' an-hl' : ''), text: (l.dr ? 'Dr  ' + l.acct + '  ' + money(l.dr) : 'Cr  ' + l.acct + '  ' + money(l.cr)) }); }));
      var go = h('a', { href: '#', style: 'color:var(--accent-light);text-decoration:underline', 'data-src': e.src.type, text: e.src.label + ' ↗', onclick: function (ev) { ev.preventDefault(); J.go(TAB[e.src.type] || 'paylinks', e.src.ref); } });
      tb.appendChild(h('tr', { 'data-entry': e.id }, [h('td', { class: 'an-nowrap', text: e.id }), h('td', { class: 'an-nowrap', text: e.date }), h('td', { text: e.memo }), h('td', {}, [lines]), h('td', {}, [go])]));
    });
    el.appendChild(h('div', { class: 'an-tablewrap' }, [h('table', { class: 'an-table', id: 'anEntries' }, [h('thead', {}, [h('tr', {}, ['Entry', 'Date', 'Memo', 'Lines', 'Source (open to edit)'].map(function (t) { return h('th', { text: t }); }))]), tb])]));
  }
  J.register('entries', { label: 'Entries', tag: 'Default accounts', render: render });
})();

