/* acct-entries.js — Accounting → Entries. READ-ONLY journal.
   Every entry shows the operation that created it, with a link that opens that
   operation (Lectures row, payment link, expense, transfer) where it is edited
   or undone. There are no Add / Edit / Delete buttons here. Newest first. */
(function () {
  var J = window.JamAcctNew, S = J.store, U = J.util, h = U.h, money = U.money, r3 = U.r3;
  var TAB = { lecture: 'lectures', link: 'paylinks', refund: 'paylinks', payout: 'paylinks', wamd: 'paylinks', expense: 'expenses', transfer: 'payable', billcancel: 'payable' };
  var q = '', type = 'all', inner = 'journal', draft = null;
  // The owner (2026-12-26) edits the mapping rows and adds his own: a new operation
  // with the accounts it posts to. A mapping he added can be renamed or removed;
  // the ones the panel needs cannot.
  function addOperation() {
    var name = h('input', { class: 'an-input wide', id: 'opName', placeholder: 'What is the operation?' });
    var accts = S.coa.filter(function (c) { return !c.inactive; }).map(function (c) { return c.full; });
    var dr = h('select', { class: 'an-select', id: 'opDr' }, accts.map(function (a) { return h('option', { value: a, text: a }); }));
    var cr = h('select', { class: 'an-select', id: 'opCr' }, accts.map(function (a) { return h('option', { value: a, text: a }); }));
    var err = h('div', { class: 'an-err' });
    var body = h('div', {}, [h('p', { class: 'an-note', text: 'A new operation with its two accounts. It then appears here like the others, and its accounts can be changed any time.' }),
      h('div', { class: 'an-field' }, [h('label', { text: 'Operation' }), name]),
      h('div', { class: 'an-row2' }, [h('div', { class: 'an-field' }, [h('label', { text: 'Debit account' }), dr]), h('div', { class: 'an-field' }, [h('label', { text: 'Credit account' }), cr])]), err]);
    J.modal('+ Add an operation', body, [{ label: 'Cancel' }, { label: 'Add operation', cls: 'primary', fn: function () {
      var n = name.value.trim();
      if (!n) { err.textContent = 'Type what the operation is.'; return false; }
      var key = 'custom_' + (S._op = (S._op || 0) + 1);
      S.OPS[key] = { label: n, sides: ['Dr', 'Cr'], names: ['Debit', 'Credit'], custom: true };
      S.def[key] = [dr.value, cr.value];
      draft = null;
      S.log('Default accounts changed', 'Operation added: ' + n, 'Entries');
      J.toast('Operation added'); S.emit();
    } }]);
  }
  function removeOperation(k) {
    delete S.OPS[k]; delete S.def[k]; draft = null;
    S.log('Default accounts changed', 'Operation removed: ' + k, 'Entries');
    J.toast('Operation removed'); S.emit();
  }

  function defaults(el) {
    if (!draft) { draft = {}; Object.keys(S.def).forEach(function (k) { draft[k] = S.def[k].slice(); }); }
    el.appendChild(h('p', { class: 'an-note', text: 'Every operation the books post by themselves is already a row here — nobody adds those, and they cannot be deleted, because an entry that posts itself must always know its accounts. Set the account on each line; a change applies to NEW entries only and old entries never change. The rows you add are yours: keep them, book them, delete them.' }));
    var tb = h('tbody');
    Object.keys(S.OPS).forEach(function (k) {
      var op = S.OPS[k];
      if (op.noEntry) {
        tb.appendChild(h('tr', { 'data-op': k }, [
          h('td', { class: 'an-nowrap' }, [h('span', { text: op.label }), h('span', { class: 'an-badge', text: 'No entry', style: 'margin-left:6px' })]),
          h('td', {}, [h('span', { class: 'an-note', style: 'margin:0', text: 'The hours move on the student\u2019s balance; the books write nothing.' })])]));
        return;
      }
      var cell = h('div', {});
      function keep() {
        if (!S.customOps[k]) return;
        S.customOps[k].sides = op.sides.slice();
        S.customOps[k].names = op.names.slice();
        S.customOps[k].accts = draft[k].slice();
        S.saveCustomOps();
      }
      op.sides.forEach(function (side, i) {
        var sel = h('select', { class: 'an-select', 'data-op': k, 'data-line': i, style: 'max-width:260px' });
        S.coa.forEach(function (c) { var o = h('option', { text: c.full, value: c.full }); if (c.full === draft[k][i]) o.selected = true; sel.appendChild(o); });
        sel.addEventListener('change', function () { draft[k][i] = sel.value; keep(); });
        var row = h('div', { class: 'an-btnrow', style: 'margin:3px 0;align-items:center' });
        if (op.auto) {
          row.appendChild(h('span', { class: 'an-badge ' + (side === 'Dr' ? 'info' : ''), text: side }));
          row.appendChild(h('span', { style: 'min-width:150px', text: op.names[i] }));
        } else {
          var sideSel = h('select', { class: 'an-select', style: 'max-width:74px' });
          ['Dr', 'Cr'].forEach(function (s) { var o = h('option', { text: s, value: s }); if (s === side) o.selected = true; sideSel.appendChild(o); });
          sideSel.addEventListener('change', function () { op.sides[i] = sideSel.value; keep(); });
          var nameI = h('input', { class: 'an-input', value: op.names[i] || '', placeholder: 'What the line is', style: 'max-width:160px' });
          nameI.addEventListener('input', function () { op.names[i] = nameI.value; });
          nameI.addEventListener('blur', function () { keep(); });
          row.appendChild(sideSel);
          row.appendChild(nameI);
        }
        row.appendChild(sel);
        if (!op.auto) row.appendChild(h('button', { class: 'an-btn small', text: '\u00d7', title: 'Remove this line', onclick: function () {
          if (op.sides.length <= 2) { J.toast('An entry needs at least one Debit line and one Credit line'); return; }
          op.sides.splice(i, 1); op.names.splice(i, 1); draft[k].splice(i, 1);
          keep();
          J.toast('Line removed'); S.emit();
        } }));
        cell.appendChild(row);
      });
      if (!op.auto) cell.appendChild(h('button', { class: 'an-btn small', text: '+ Add a line', style: 'margin-top:4px', onclick: function () {
        var nextSide = op.sides.filter(function (s) { return s === 'Dr'; }).length > op.sides.filter(function (s) { return s === 'Cr'; }).length ? 'Cr' : 'Dr';
        op.sides.push(nextSide);
        op.names.push(nextSide === 'Cr' ? 'Credit line' : 'Debit line');
        draft[k].push(nextSide === 'Cr' ? '1020 Bank' : '1010 Cash');
        keep();
        S.emit();
      } }));

      // An automatic operation can carry extra lines of the owner's own: a percentage
      // of the entry (the default) or a fixed figure. The counterpart is widened by
      // the same amount when the entry is posted, so it always balances.
      if (op.auto) {
        var extras = S.defExtra[k] || (S.defExtra[k] = []);
        extras.forEach(function (x, xi) {
          var sideSel = h('select', { class: 'an-select', style: 'max-width:74px' });
          ['Dr', 'Cr'].forEach(function (s) { var o = h('option', { text: s, value: s }); if (s === x.side) o.selected = true; sideSel.appendChild(o); });
          sideSel.addEventListener('change', function () { x.side = sideSel.value; S.saveDefExtras(); });
          var nameI = h('input', { class: 'an-input', value: x.name || '', placeholder: 'What the line is', style: 'max-width:150px' });
          nameI.addEventListener('input', function () { x.name = nameI.value; });
          nameI.addEventListener('blur', function () { S.saveDefExtras(); });
          var acctSel = h('select', { class: 'an-select', style: 'max-width:230px' });
          S.coa.forEach(function (c) { var o = h('option', { text: c.full, value: c.full }); if (c.full === x.acct) o.selected = true; acctSel.appendChild(o); });
          acctSel.addEventListener('change', function () { x.acct = acctSel.value; S.saveDefExtras(); });
          var typeSel = h('select', { class: 'an-select', style: 'max-width:110px' });
          [['pct', '% of the entry'], ['fixed', 'Fixed KWD']].forEach(function (t) { var o = h('option', { text: t[1], value: t[0] }); if ((x.type || 'pct') === t[0]) o.selected = true; typeSel.appendChild(o); });
          typeSel.addEventListener('change', function () { x.type = typeSel.value; S.saveDefExtras(); });
          var valI = h('input', { class: 'an-input', type: 'number', step: '0.001', min: '0', value: x.value != null ? x.value : '', style: 'max-width:90px' });
          valI.addEventListener('input', function () { x.value = parseFloat(valI.value); S.saveDefExtras(); });
          cell.appendChild(h('div', { class: 'an-btnrow', style: 'margin:3px 0;align-items:center;border-left:3px solid #7C6CF6;padding-left:6px' }, [
            sideSel, nameI, acctSel, typeSel, valI,
            h('button', { class: 'an-btn small', text: '\u00d7', title: 'Remove this extra line', onclick: function () {
              extras.splice(xi, 1); S.saveDefExtras(); J.toast('Extra line removed'); S.emit();
            } })]));
        });
        cell.appendChild(h('div', { class: 'an-btnrow', style: 'margin-top:4px;align-items:center' }, [
          h('button', { class: 'an-btn small', text: '+ Add a line', onclick: function () {
            extras.push({ side: 'Dr', name: 'Extra line', acct: S.coa[0] ? S.coa[0].full : '', type: 'pct', value: 0 });
            S.saveDefExtras(); S.emit();
          } }),
          h('span', { class: 'an-note', style: 'margin:0 0 0 8px', text: 'An extra line rides on every entry this operation posts; the other side grows with it.' })]));
      }
      var nameCell = h('td', { class: 'an-nowrap' }, [
        h('span', { text: op.label }),
        h('span', { class: 'an-badge ' + (op.auto ? '' : 'info'), text: op.auto ? 'Automatic' : 'Yours', style: 'margin-left:6px' })]);
      if (!op.auto) {
        nameCell.appendChild(h('button', { class: 'an-btn small', text: 'Book', style: 'margin-left:8px', onclick: function () { bookCustom(k); } }));
        nameCell.appendChild(h('button', { class: 'an-btn small danger', text: 'Delete', style: 'margin-left:4px', onclick: function () { deleteOpModal(k); } }));
      }
      tb.appendChild(h('tr', { 'data-op': k }, [nameCell, h('td', {}, [cell])]));
    });
    el.appendChild(h('div', { class: 'an-tablewrap' }, [h('table', { class: 'an-table', id: 'anDefaults' }, [h('thead', {}, [h('tr', {}, [h('th', { text: 'Operation' }), h('th', { text: 'Default accounts' })])]), tb])]));
    var errBox = h('div', { class: 'an-err', id: 'defErr', style: 'display:none;margin:8px 0' });
    el.appendChild(errBox);
    function showErr(msgs) {
      errBox.innerHTML = '';
      msgs.forEach(function (m) { errBox.appendChild(h('div', { text: m })); });
      errBox.style.display = msgs.length ? '' : 'none';
    }
    // An entry with one side is not an entry: every operation needs at least one
    // Debit line and one Credit line (owner 2026-12-26). Nothing is saved until it has.
    function lineProblems() {
      var out = [];
      Object.keys(S.OPS).forEach(function (k) {
        var op = S.OPS[k];
        if (op.noEntry) return;
        var dr = op.sides.filter(function (s) { return s === 'Dr'; }).length;
        var cr = op.sides.filter(function (s) { return s === 'Cr'; }).length;
        if (!dr) out.push('"' + op.label + '" has no Debit line \u2014 add one.');
        if (!cr) out.push('"' + op.label + '" has no Credit line \u2014 add one.');
      });
      return out;
    }
    el.appendChild(h('div', { class: 'an-btnrow' }, [
      h('button', { class: 'an-btn primary', id: 'btnSaveDefaults', text: 'Save default accounts', onclick: function () {
        var problems = lineProblems();
        if (problems.length) { showErr(problems); J.toast('Not saved: ' + problems[0]); return; }
        Object.keys(draft).forEach(function (k) { S.def[k] = draft[k].slice(); if (S.customOps[k]) S.customOps[k].accts = draft[k].slice(); });
        showErr([]); S.saveCustomOps(); draft = null; S.log('Default accounts changed', 'Applies to new entries only', 'Entries'); J.toast('Saved. New entries use these accounts.'); S.emit();
      } }),
      h('button', { class: 'an-btn', text: 'Discard changes', onclick: function () { draft = null; S.emit(); } }),
      h('button', { class: 'an-btn', id: 'btnAddOp', text: '+ Add an operation', onclick: function () { addOpModal(); } })]));
  }

  function addOpModal() {
    var label = h('input', { class: 'an-input wide', id: 'newOpLabel', placeholder: 'e.g. Bank charges' });
    var lines = h('div', {});
    var rows = [];
    function addLine(side, name) {
      var sideS = h('select', { class: 'an-select' });
      ['Dr', 'Cr'].forEach(function (s) { var o = h('option', { text: s, value: s }); if (s === side) o.selected = true; sideS.appendChild(o); });
      var nameI = h('input', { class: 'an-input', value: name || '', placeholder: 'What the line is', style: 'max-width:170px' });
      var acctS = h('select', { class: 'an-select', style: 'max-width:260px' });
      S.coa.filter(function (c) { return !c.inactive; }).forEach(function (c) { acctS.appendChild(h('option', { text: c.full, value: c.full })); });
      var want = side === 'Cr' ? '1020 Bank' : '1010 Cash';
      if ([...acctS.options].some(function (o) { return o.value === want; })) acctS.value = want;
      var r = h('div', { class: 'an-btnrow', style: 'margin:4px 0;align-items:center' }, [sideS, nameI, acctS]);
      rows.push({ sideS: sideS, nameI: nameI, acctS: acctS });
      lines.appendChild(r);
    }
    addLine('Dr', 'Expense');
    addLine('Cr', 'Paid from');
    var body = h('div', {}, [
      h('p', { class: 'an-note', text: 'An operation of your own: name it, give it its lines, then press Book on its row whenever you need it.' }),
      h('div', { class: 'an-field' }, [h('label', { text: 'Operation name' }), label]),
      h('div', { class: 'an-field' }, [h('label', { text: 'Lines' }), lines]),
      h('button', { class: 'an-btn small', text: '+ Add a line', onclick: function () { addLine('Dr', ''); } })]);
    J.modal('Add an operation', body, [{ label: 'Cancel' }, { label: 'Add operation', cls: 'primary', fn: function () {
      if (!label.value.trim()) { J.toast('Give the operation a name'); return false; }
      var sides = [], names = [], accts = [];
      rows.forEach(function (r) { sides.push(r.sideS.value); names.push(r.nameI.value.trim() || 'Line'); accts.push(r.acctS.value); });
      if (sides.indexOf('Dr') < 0) { J.toast('Add a Debit line before saving'); return false; }
      if (sides.indexOf('Cr') < 0) { J.toast('Add a Credit line before saving'); return false; }
      S.addCustomOp(label.value.trim(), sides, names, accts);
      draft = null; J.toast('Operation added'); S.emit();
    } }]);
  }

  function deleteOpModal(k) {
    var op = S.OPS[k];
    var body = h('div', {}, [h('p', { class: 'an-note', text: 'Delete "' + op.label + '" and its ' + op.sides.length + ' lines? Entries already booked with it stay in the journal.' })]);
    J.modal('Delete operation', body, [{ label: 'Cancel' }, { label: 'Delete', cls: 'primary', fn: function () {
      S.removeCustomOp(k); draft = null; J.toast('Operation deleted'); S.emit();
    } }]);
  }

  function bookCustom(k) {
    var op = S.OPS[k];
    var date = h('input', { class: 'an-input', type: 'date', value: S.TODAY });
    var memo = h('input', { class: 'an-input wide', value: op.label });
    var err = h('div', { class: 'an-err', style: 'display:none' });
    var sumDr = h('strong', { text: '0.000' });
    var sumCr = h('strong', { text: '0.000' });
    var rows = [];
    var linesBox = h('div', {});
    op.sides.forEach(function (side, i) {
      var amt = h('input', { class: 'an-input', type: 'number', step: '0.001', min: '0', style: 'max-width:120px', placeholder: '0.000' });
      amt.addEventListener('input', paint);
      rows.push({ side: side, amt: amt });
      linesBox.appendChild(h('div', { class: 'an-btnrow', style: 'margin:4px 0;align-items:center' }, [
        h('span', { class: 'an-badge ' + (side === 'Dr' ? 'info' : ''), text: side }),
        h('span', { style: 'min-width:130px', text: op.names[i] }),
        h('span', { class: 'an-note', style: 'margin:0;min-width:180px', text: S.def[k][i] || '' }),
        amt]));
    });
    function totals() {
      var d = 0, c = 0;
      rows.forEach(function (r) { var v = r3(parseFloat(r.amt.value)); if (r.side === 'Dr') d += v; else c += v; });
      return { d: r3(d), c: r3(c) };
    }
    function paint() {
      var t = totals();
      sumDr.textContent = money(t.d);
      sumCr.textContent = money(t.c);
      if (Math.abs(t.d - t.c) <= 0.0005 && t.d > 0) { err.style.display = 'none'; }
      else if (t.d > 0 || t.c > 0) {
        err.style.display = '';
        err.textContent = Math.abs(t.d - t.c) <= 0.0005 ? '' : 'Debit ' + money(t.d) + ' does not equal Credit ' + money(t.c) + ' \u2014 the entry must balance.';
      }
    }
    var body = h('div', {}, [
      h('p', { class: 'an-note', text: 'Type the amount on each line. The two sides must add up to the same figure.' }),
      linesBox,
      h('div', { class: 'an-btnrow', style: 'margin:6px 0' }, [h('span', { text: 'Debit ' }), sumDr, h('span', { text: '   \u00b7   Credit ' }), sumCr]),
      err,
      h('div', { class: 'an-field' }, [h('label', { text: 'Date' }), date]),
      h('div', { class: 'an-field' }, [h('label', { text: 'Memo' }), memo])]);
    J.modal('Book ' + op.label, body, [{ label: 'Cancel' }, { label: 'Book entry', cls: 'primary', fn: function () {
      var t = totals();
      if (t.d <= 0 && t.c <= 0) { err.style.display = ''; err.textContent = 'Type the amounts first.'; return false; }
      if (Math.abs(t.d - t.c) > 0.0005) { err.style.display = ''; err.textContent = 'Debit ' + money(t.d) + ' does not equal Credit ' + money(t.c) + ' \u2014 the entry must balance.'; return false; }
      var fixed = [];
      op.sides.forEach(function (side, i) {
        var v = r3(parseFloat(rows[i].amt.value));
        if (v > 0) { var l = { acct: S.def[k][i] }; l[side === 'Dr' ? 'dr' : 'cr'] = v; fixed.push(l); }
      });
      S.post({ type: 'manual', ref: '', label: op.label }, date.value || S.TODAY, memo.value || op.label, fixed);
      J.toast('Entry booked'); S.emit();
    } }]);
  }

  function voidModal(e) {
    var why = h('input', { class: 'an-input wide', id: 'vdWhy', placeholder: 'Why is this entry voided?' });
    var b = h('div', {}, [h('p', { class: 'an-note', text: 'Voiding keeps the row, struck through, with your reason \u2014 nothing is deleted. The figures stop counting it.' }), h('div', { class: 'an-field' }, [h('label', { text: 'Reason' }), why])]);
    J.modal('Void entry ' + e.id, b, [{ label: 'Back' }, { label: 'Void entry', cls: 'primary', fn: function () {
      if (!why.value.trim()) { J.toast('Type the reason'); return false; }
      S.remove(e.id, why.value.trim()); J.toast('Entry ' + e.id + ' voided'); S.emit();
    } }]);
  }

  // + Add entry (manual pp. 521-526, 543-544): income needs a receipt, a Deema
  // order number or a Wamd transfer, and money says where it is; a one-off expense
  // needs a file or a note. Deema is for money coming in only.
  function addEntryModal() {
    var kind = 'in';
    var name = h('input', { class: 'an-input wide', id: 'aeName', placeholder: 'What was the money for?' });
    var amt = h('input', { class: 'an-input num', id: 'aeAmt', type: 'number', step: '0.001', min: '0' });
    var how = h('select', { class: 'an-select', id: 'aeHow' }, [h('option', { value: 'receipt', text: 'Receipt / proof' }), h('option', { value: 'deema', text: 'Deema (order number)' }), h('option', { value: 'wamd', text: 'Wamd (bank transfer)' })]);
    var proof = h('input', { class: 'an-input', id: 'aeProof', placeholder: 'receipt.pdf' });
    var ref = h('input', { class: 'an-input', id: 'aeRef', placeholder: 'Order number' });
    var into = h('select', { class: 'an-select', id: 'aeInto' }, [h('option', { value: '', text: 'Choose\u2026' }), h('option', { value: 'Cash', text: 'Cash' }), h('option', { value: 'Bank', text: 'Bank' })]);
    var note = h('input', { class: 'an-input wide', id: 'aeNote', placeholder: 'Note (optional)' });
    var date = h('input', { class: 'an-input', id: 'aeDate', type: 'date', value: S.TODAY });
    var err = h('div', { class: 'an-err' });
    var howRow = h('div', { class: 'an-field' }, [h('label', { text: 'How did this money arrive?' }), how]);
    var proofLabel = h('label', { text: 'Receipt / proof (file name)' });
    var intoLabel = h('label', { text: 'Received into' });
    var refLabel = h('label', { text: 'Deema order number' });
    var proofRow = h('div', { class: 'an-field' }, [proofLabel, proof]);
    var refRow = h('div', { class: 'an-field', id: 'aeRefRow', style: 'display:none' }, [refLabel, ref]);
    var intoRow = h('div', { class: 'an-field' }, [intoLabel, into]);
    var kindRow = h('div', { class: 'an-btnrow' });
    ['in', 'out'].forEach(function (k) {
      var b = h('button', { class: 'an-chip' + (k === 'in' ? ' active' : ''), 'data-kind': k, text: k === 'in' ? 'Money in (income)' : 'Money out (one-off expense)' });
      b.addEventListener('click', function () {
        kind = k;
        [].forEach.call(kindRow.children, function (x) { x.classList.remove('active'); });
        b.classList.add('active');
        howRow.style.display = k === 'in' ? '' : 'none';
        intoLabel.textContent = k === 'in' ? 'Received into' : 'Paid from';
        proofLabel.textContent = k === 'in' ? 'Receipt / proof (file name)' : 'Invoice file (optional)';
        sync();
      });
      kindRow.appendChild(b);
    });
    function sync() {
      var hw = how.value;
      proofRow.style.display = kind === 'in' ? (hw === 'receipt' ? '' : 'none') : '';
      refRow.style.display = kind === 'in' && hw !== 'receipt' ? '' : 'none';
      refLabel.textContent = hw === 'wamd' ? 'Wamd reference (optional)' : 'Deema order number';
      intoRow.style.display = kind === 'in' && hw !== 'receipt' ? 'none' : '';
    }
    how.addEventListener('change', sync);
    sync();
    var body = h('div', {}, [kindRow, h('div', { class: 'an-field' }, [h('label', { text: 'Name' }), name]),
      h('div', { class: 'an-row2' }, [h('div', { class: 'an-field' }, [h('label', { text: 'Amount (KWD)' }), amt]), h('div', { class: 'an-field' }, [h('label', { text: 'Date' }), date])]),
      howRow, proofRow, refRow, intoRow, h('div', { class: 'an-field' }, [h('label', { text: 'Note' }), note]), err]);
    J.modal('Add entry', body, [{ label: 'Cancel' }, { label: 'Add entry', cls: 'primary', fn: function () {
      var a = r3(parseFloat(amt.value));
      if (!name.value.trim()) { err.textContent = 'Type what the money was for.'; return false; }
      if (!(a > 0)) { err.textContent = 'Type the amount.'; return false; }
      if (kind === 'in' && how.value === 'receipt' && !proof.value.trim()) { err.textContent = 'Attach the receipt/proof file, or record it as a Deema payment with its order number or as a Wamd transfer.'; return false; }
      if (kind === 'in' && how.value === 'deema' && !ref.value.trim()) { err.textContent = 'Type the Deema order number.'; return false; }
      if ((kind === 'in' && how.value === 'receipt') || kind === 'out') { if (!into.value) { err.textContent = 'Choose where the money went: Cash or Bank.'; return false; } }
      if (kind === 'out' && !proof.value.trim() && !note.value.trim()) { err.textContent = 'A one-off expense needs a file or a note.'; return false; }
      var e = S.addManual({ kind: kind, name: name.value, amount: a, how: kind === 'in' ? how.value : null, into: kind === 'in' && how.value !== 'receipt' ? 'Bank' : into.value, proof: proof.value.trim(), ref: ref.value.trim(), note: note.value.trim(), date: date.value || S.TODAY });
      if (!e) { err.textContent = 'This entry cannot be saved as it is.'; return false; }
      J.toast('Entry ' + e.id + ' added \u2014 To review'); S.emit();
    } }]);
  }

  function render(el) {
    el.appendChild(h('div', { class: 'an-head' }, [h('h2', { text: 'Entries' }),
      h('div', { class: 'an-actions' }, inner === 'journal' ? [h('button', { class: 'an-btn primary', id: 'btnAddEntry', text: '+ Add entry', onclick: function () { addEntryModal(); } })] : []),
      h('span', { class: 'an-note', style: 'margin:0', text: inner === 'journal' ? 'Every row starts To review; Record says you have checked it against the bank or the receipt. An entry is never deleted \u2014 a wrong one is voided with a reason and stays, marked.' : '' })]));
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
      var acts = h('div', { class: 'an-btnrow' }, [
        e.void ? null : h('button', { class: 'an-btn small', 'data-act': e.state === 'recorded' ? 'unrecord' : 'record', text: e.state === 'recorded' ? 'Un-record' : 'Record', onclick: function () {
          if (e.state === 'recorded') S.unrecord(e.id); else S.record(e.id);
          J.toast(e.state === 'recorded' ? 'Entry ' + e.id + ' back to review' : 'Entry ' + e.id + ' recorded'); S.emit();
        } }),
        e.void ? null : h('button', { class: 'an-btn small danger', 'data-act': 'void', text: 'Void', onclick: function () { voidModal(e); } })
      ]);
      var stateBadge = e.void ? h('span', { class: 'an-badge bad', title: 'Voided: ' + e.void.why, text: 'Voided' })
        : h('span', { class: 'an-badge ' + (e.state === 'recorded' ? 'ok' : 'warn'), text: e.state === 'recorded' ? 'Recorded' : 'To review' });
      tb.appendChild(h('tr', { 'data-entry': e.id, class: e.void ? 'an-dim' : '' }, [h('td', { class: 'an-nowrap', text: e.id }), h('td', { class: 'an-nowrap', text: e.date }), h('td', {}, [h('div', { text: e.memo }), e.void ? h('div', { class: 'an-hint', text: 'Voided: ' + e.void.why }) : null]), h('td', {}, [lines]), h('td', {}, [go]), h('td', {}, [stateBadge]), h('td', {}, [acts])]));
    });
    el.appendChild(h('div', { class: 'an-tablewrap' }, [h('table', { class: 'an-table', id: 'anEntries' }, [h('thead', {}, [h('tr', {}, ['Entry', 'Date', 'Memo', 'Lines', 'Source', 'Status', ''].map(function (t) { return h('th', { text: t }); }))]), tb])]));
  }
  J.register('entries', { label: 'Entries', tag: 'Default accounts', render: render });
})();

