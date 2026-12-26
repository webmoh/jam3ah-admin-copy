/* appt-class-actions.js — DEMO PRESENTATION ONLY.

   Owner decision (2026-12-26): Cancel, No-show and Extra time belong on the
   appointment itself, in Appointments. Lectures only reads the status and shows
   the badges, the amounts and the entries. The panel's own admin.js is not edited:
   this block is added when the appointment window opens, and the panel's own
   buttons for the same three things are hidden while it is open.

   The accounting class of an appointment is the class with the same number:
   appointment #5 is class #3005 (the demo's short label). */
(function () {
    'use strict';

    var CSS = [
        '.jm-ca{margin:10px 0 14px;padding:11px 13px;border:1px solid rgba(155,163,194,.18);border-radius:10px;background:rgba(10,13,26,.4)}',
        '.jm-ca h5{margin:0 0 6px;font-size:.72rem;letter-spacing:.04em;text-transform:uppercase;color:#636D8C;font-weight:600}',
        '.jm-ca-line{font-size:.82rem;color:#C7CCE0;margin:0 0 8px;line-height:1.5}',
        '.jm-ca-b{font-size:.7rem;padding:1px 8px;border-radius:999px;margin-left:6px;white-space:nowrap}',
        '.jm-ca-b.sched{background:rgba(96,165,250,.16);color:#93C5FD}',
        '.jm-ca-b.ok{background:rgba(52,211,153,.14);color:#34D399}',
        '.jm-ca-b.bad{background:rgba(248,113,113,.16);color:#F87171}',
        '.jm-ca-actions{display:flex;gap:8px;flex-wrap:wrap}',
        '.jm-ca-btn{font-size:.78rem;padding:5px 12px;border-radius:8px;border:1px solid rgba(155,163,194,.22);background:transparent;color:#C7CCE0;cursor:pointer}',
        '.jm-ca-btn.danger{border-color:rgba(239,65,54,.4);background:rgba(239,65,54,.12);color:#F87171}',
        '.jm-ca-btn.primary{border-color:rgba(123,128,212,.5);background:rgba(123,128,212,.18);color:#DCDDFF}',
        '.jm-ca-hidden{display:none !important}',
        '.jm-ca-note{font-size:.74rem;color:#636D8C;margin:6px 0 0}',
        '.jm-ca-lock{font-size:.76rem;color:#FBBF24;margin:0 0 8px}',
        '.jm-ca-btn[disabled]{opacity:.45;cursor:not-allowed}'
    ].join('\n');
    var st = document.createElement('style');
    st.textContent = CSS;
    document.head.appendChild(st);

    function S() { return window.JamAcctNew && window.JamAcctNew.store; }
    function J() { return window.JamAcctNew; }
    function money(n) { return Number(n).toFixed(3); }
    function h1(n) { return Number(n).toFixed(1); }
    function r3(n) { return Math.round((+n || 0) * 1000) / 1000; }

    // The owner's lock rule: once a class is worked on in Accounting (Teacher,
    // Student or Ignore), nothing on the appointment may change it until that work
    // is undone in Lectures.
    function locked(l) { return !!(l.rec.teacher || l.rec.student || l.rec.ignore); }

    function detailId() {
        var m = document.getElementById('apptDetailModal');
        if (!m || !m.classList.contains('active')) return null;
        return m.dataset.recordId || null;
    }
    function classFor(id) {
        var s = S(); if (!s || !id) return null;
        var n = 3000 + Number(id);
        return s.lectures.filter(function (l) { return l.n === n; })[0] || null;
    }

    // ── cancel / no-show ───────────────────────────────────────────────────────
    var MONEY = [
        ['hours', 'Give credit hours', 'Free hours on the student\u2019s balance, up to the class length. No money is written to the ledger.'],
        ['credit', 'Keep as money credit', 'The money stays the student\u2019s, held as a credit for a later class. Nothing is written.'],
        ['refund', 'Refund', 'The money goes back to the student \u2014 written in Entries as a refund of the student\u2019s credit.'],
        ['keep', 'Nothing', 'Jam3ah keeps the money \u2014 no credit, no refund, and it becomes revenue.']
    ];
    var LABEL = { hours: 'hours instead', credit: 'money credit', refund: 'refunded', keep: 'kept by Jam3ah' };

    function el(tag, attrs, kids) {
        var e = document.createElement(tag);
        if (attrs) Object.keys(attrs).forEach(function (k) {
            if (k === 'text') e.textContent = attrs[k];
            else if (k === 'class') e.className = attrs[k];
            else if (typeof attrs[k] === 'function') e[k] = attrs[k];
            else if (attrs[k] === true) e.setAttribute(k, '');
            else e.setAttribute(k, attrs[k]);
        });
        (kids || []).forEach(function (k) { if (k) e.appendChild(k); });
        return e;
    }

    function cancelModal(l, isNoShow) {
        var s = S(), paid = s.paidAmountOf(l);
        var choice = paid > 0 ? 'hours' : null;
        var box = el('div', {});
        box.appendChild(el('p', { class: 'an-note', text: isNoShow
            ? 'A no-show is a cancelled class that notified nobody. No hours leave the balance and the teacher is not paid.'
            : 'No hours leave the balance and the teacher is not paid for a cancelled class.' }));
        box.appendChild(el('p', { class: 'an-note', text: paid > 0
            ? 'This class was paid ' + money(paid) + '. Where does that money go?'
            : 'Nothing was paid on this class, so there is no money to settle.' }));
        var wrap = el('div', { class: 'an-src' });
        if (paid > 0) {
            MONEY.forEach(function (c) {
                var input = el('input', { type: 'radio', name: 'jmCmMoney', value: c[0] });
                input.checked = choice === c[0];
                var opt = el('label', { class: 'an-src-opt' + (choice === c[0] ? ' picked' : '') }, [input,
                    el('div', {}, [el('strong', { text: c[1] }), el('div', { class: 'an-hint', text: c[2] })])]);
                input.addEventListener('change', function () {
                    choice = c[0];
                    [].forEach.call(wrap.children, function (x) { x.classList.remove('picked'); });
                    opt.classList.add('picked');
                    var row = document.getElementById('jmCmAmtRow');
                    if (row) row.style.display = c[0] === 'refund' ? '' : 'none';
                });
                wrap.appendChild(opt);
            });
            box.appendChild(wrap);
        }
        var amtIn = el('input', { class: 'an-input', type: 'number', min: '0', step: '0.001', value: String(paid), id: 'jmCmAmt' });
        var amtRow = el('label', { class: 'an-field', id: 'jmCmAmtRow', style: paid > 0 ? '' : 'display:none' }, [
            el('span', { text: 'Refund amount (KWD)' }), amtIn,
            el('span', { class: 'an-hint', text: 'Prefilled with what the class was paid. Lower it when only part is given back.' })]);
        var payT = el('input', { type: 'checkbox', id: 'jmCp' });
        payT.disabled = isNoShow;
        var tAmtIn = el('input', { class: 'an-input', type: 'number', min: '0', step: '0.001', value: String(r3(l.tamt || 0)), id: 'jmCpAmt' });
        tAmtIn.disabled = true;
        var tAmtRow = el('label', { class: 'an-field', id: 'jmCpAmtRow', style: 'display:none' }, [
            el('span', { text: 'Teacher amount (KWD)' }), tAmtIn,
            el('span', { class: 'an-hint', text: 'Prefilled with the class\u2019s teacher amount. Change it to the figure agreed with the teacher.' })]);
        payT.addEventListener('change', function () {
            tAmtRow.style.display = payT.checked ? '' : 'none';
            tAmtIn.disabled = !payT.checked;
        });
        box.appendChild(el('label', { class: 'an-src-opt' + (isNoShow ? ' an-dim' : '') }, [payT,
            el('div', {}, [el('strong', { text: 'Pay the teacher for this class' }),
                el('div', { class: 'an-hint', text: isNoShow ? 'A no-show never pays the teacher.' : 'Jam3ah\u2019s rule: a class the student cancelled after paying does pay the teacher.' })])]));
        box.appendChild(tAmtRow);
        box.appendChild(amtRow);
        J().modal(isNoShow ? 'No-show: class #' + l.n : 'Cancel class #' + l.n, box, [
            { label: 'Back' },
            { label: isNoShow ? 'Mark no-show' : 'Cancel class', cls: 'primary', fn: function () {
                var tAmt = parseFloat((document.getElementById('jmCpAmt') || {}).value);
                if (payT.checked && !(tAmt >= 0)) { J().toast('Type the teacher amount'); return false; }
                var give = parseFloat((document.getElementById('jmCmAmt') || {}).value);
                if (paid > 0 && choice === 'refund' && !(give >= 0)) { J().toast('Type the refund amount'); return false; }
                var r = s.cancelClass(l.n, { noShow: isNoShow, payTeacher: !!payT.checked, teacherAmount: tAmt });
                if (!r) { J().toast('This class cannot be cancelled'); return; }
                if (r.blocked) { J().toast('The teacher bill on this class is already paid in Payable. Undo that transfer first.'); return; }
                if (paid > 0) s.settleCancelled(l, choice, choice === 'refund' ? give : null);
                J().toast('Class #' + l.n + (isNoShow ? ' marked as a no-show' : ' cancelled') + (paid > 0 ? ' — money: ' + choice : ''));
                s.emit();
            } }
        ]);
    }

    // ── extra time ─────────────────────────────────────────────────────────────
    function extraModal(l) {
        var s = S();
        var def = s.extraCharge(l, 30);
        var box = el('div', {});
        box.appendChild(el('p', { class: 'an-note', text: 'Minutes on top of the booked length (' + l.hours + ' h). The charge is priced from the prices stored when the class was booked.' }));
        var minIn = el('input', { class: 'an-input', type: 'number', min: '5', step: '5', value: '30', id: 'jmXtMin' });
        var amtIn = el('input', { class: 'an-input', type: 'number', min: '0', step: '0.001', value: String(def), id: 'jmXtAmt' });
        box.appendChild(el('div', { class: 'an-row2' }, [
            el('label', {}, [el('span', { text: 'Extra minutes' }), minIn]),
            el('label', {}, [el('span', { text: 'Charge (KWD)' }), amtIn])]));
        var how = el('select', { class: 'an-select', id: 'jmXtHow' });
        [['bundle', 'No charge (bundle) \u2014 the student\u2019s hours pay for it'], ['cash', 'Collected now (proof)'], ['deema', 'Paid by Deema'], ['wamd', 'Paid by Wamd'], ['link', 'Send a payment link']].forEach(function (o) {
            how.appendChild(el('option', { value: o[0], text: o[1] }));
        });
        how.value = def > 0 ? 'cash' : 'bundle';
        box.appendChild(el('label', { class: 'an-field' }, [el('span', { text: 'How is it paid?' }), how]));
        var into = el('select', { class: 'an-select', id: 'jmXtInto' });
        into.appendChild(el('option', { value: 'Cash', text: 'Cash' }));
        into.appendChild(el('option', { value: 'Bank', text: 'Bank' }));
        var proof = el('input', { class: 'an-input', id: 'jmXtProof', placeholder: 'receipt.pdf' });
        var ref = el('input', { class: 'an-input', id: 'jmXtRef' });
        var intoRow = el('div', { class: 'an-row2', id: 'jmXtIntoRow' }, [
            el('label', {}, [el('span', { text: 'Received into' }), into]),
            el('label', {}, [el('span', { text: 'Payment proof (file name)' }), proof])]);
        var refLabel = el('span', { text: 'Deema order number' });
        var refRow = el('label', { class: 'an-field', id: 'jmXtRefRow' }, [refLabel, ref]);
        box.appendChild(intoRow);
        box.appendChild(refRow);
        function paint() {
            var m = how.value;
            amtIn.disabled = m === 'bundle';
            intoRow.style.display = m === 'cash' ? '' : 'none';
            refRow.style.display = (m === 'deema' || m === 'wamd') ? '' : 'none';
            refLabel.textContent = m === 'wamd' ? 'Wamd reference (optional)' : 'Deema order number';
            ref.placeholder = m === 'wamd' ? 'optional' : 'required';
        }
        how.addEventListener('change', paint);
        paint();
        J().modal('Extra time: class #' + l.n, box, [
            { label: 'Back' },
            { label: 'Add extra time', cls: 'primary', fn: function () {
                var min = parseInt(minIn.value, 10);
                if (!(min > 0)) { J().toast('Type the extra minutes'); return false; }
                var amt = parseFloat(amtIn.value);
                if (how.value !== 'bundle' && !(amt > 0)) { J().toast('Type the charge, or choose No charge (bundle)'); return false; }
                if (how.value === 'deema' && !ref.value.trim()) { J().toast('Type the Deema order number'); return false; }
                if (how.value === 'cash' && !proof.value.trim()) { J().toast('Type the proof file name'); return false; }
                var r = s.extraTime(l.n, { minutes: min, mode: how.value, amount: amt, into: into.value, proof: proof.value.trim(), ref: ref.value.trim() });
                if (!r) { J().toast('This class cannot take extra time'); return; }
                J().toast('Class #' + l.n + ': +' + min + ' min' + (how.value === 'bundle' ? ' \u2014 the student\u2019s hours pay for it' : (how.value === 'link' ? ' \u2014 payment link ' + r.link : ' \u2014 ' + money(amt) + ' recorded')));
                s.emit();
            } }
        ]);
    }

    function badge(text, kind) { return el('span', { class: 'jm-ca-b ' + (kind || ''), text: text }); }

    function build(l) {
        var s = S();
        var host = el('div', { class: 'jm-ca', id: 'jmClassActions' });
        host.appendChild(el('h5', { text: 'Class in Accounting' }));
        var line = el('div', { class: 'jm-ca-line' });
        line.appendChild(document.createTextNode('#' + l.n + ' · ' + l.student + ' · ' + l.hours + ' h'));
        line.appendChild(badge(l.noShow ? 'No-show' : l.status, l.status === 'Completed' ? 'ok' : (l.status === 'Cancelled' ? 'bad' : 'sched')));
        if (l.cancelMoney) line.appendChild(badge(LABEL[l.cancelMoney] + (l.cancelMoney !== 'hours' ? ' ' + money(l.cancelAmount != null ? l.cancelAmount : s.paidAmountOf(l)) : ''), 'bad'));
        if (l.extraMin) line.appendChild(badge('+' + l.extraMin + ' min' + (l.extraCharge > 0 ? ' · ' + money(l.extraCharge) : ''), 'sched'));
        host.appendChild(line);
        var lock = locked(l);
        if (lock) {
            host.appendChild(el('p', { class: 'jm-ca-lock', text: 'Locked from Accounting — class #' + l.n + ' is already worked on in Lectures. Press Undo or Ignore there first.' }));
        }
        var acts = el('div', { class: 'jm-ca-actions' });
        var lockTitle = 'Locked from Accounting: undo the work on class #' + l.n + ' in Lectures first';
        function mk(cls, text, fn) {
            var b = el('button', { class: 'jm-ca-btn ' + cls, type: 'button', text: text, onclick: fn });
            if (lock) { b.disabled = true; b.title = lockTitle; }
            return b;
        }
        if (l.status === 'Scheduled') {
            acts.appendChild(mk('danger', 'Cancel', function () { cancelModal(l, false); }));
            acts.appendChild(mk('', 'No-show', function () { cancelModal(l, true); }));
        }
        if (l.status === 'Scheduled' || l.status === 'Completed') {
            acts.appendChild(mk('primary', '+ Extra time', function () { extraModal(l); }));
        }
        if (l.status === 'Cancelled') {
            acts.appendChild(mk('', 'Undo cancel', function () { s.undoCancel(l.n); J().toast('Class #' + l.n + ' is back'); s.emit(); }));
        }
        host.appendChild(acts);
        host.appendChild(el('p', { class: 'jm-ca-note', text: 'No hours leave the balance for a cancelled class or a no-show, and the teacher is not paid. The money of a paid class is settled here, and Lectures shows the result.' }));
        return host;
    }

    // The panel's own buttons for these three things step aside while ours are shown.
    function hideVendorButtons() {
        var body = document.getElementById('apptDetailBody');
        if (!body) return;
        [].forEach.call(body.querySelectorAll('button'), function (b) {
            if (b.closest('#jmClassActions')) return;
            var t = (b.textContent || '').trim().toLowerCase();
            if (/extra time|cancel appointment|mark no-show|no-show/.test(t)) b.classList.add('jm-ca-hidden');
        });
    }

    function paint() {
        var id = detailId();
        var host = document.getElementById('jmClassActions');
        if (!id) { if (host) host.remove(); return; }
        var l = classFor(id);
        var body = document.getElementById('apptDetailBody');
        if (!body) return;
        if (!l) {
            if (host) host.remove();
            return;
        }
        var fresh = build(l);
        if (host) host.parentNode.replaceChild(fresh, host);
        else body.insertBefore(fresh, body.firstChild);
        hideVendorButtons();
    }

    function start() {
        paint();
        new MutationObserver(function () {
            if (window.__jmCaPending) return;
            window.__jmCaPending = setTimeout(function () { window.__jmCaPending = null; paint(); }, 140);
        }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
    else start();
})();
