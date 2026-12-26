/* acct-refunds.js — the Refunds tab (owner 2026-12-26).

   One place for every refund: the money a student gets back after a class is
   cancelled, a no-show, a duplicate payment, or a refund made on a payment link.
   A refund that a screen decided lands here as "awaiting record" and Record writes
   its entry; a refund made on a payment link already wrote its entry, so it shows
   as recorded with the entry open to look at.

   The panel only reads the store the rest of the redesign writes, and it mounts
   into the shell's own #view-refunds — admin.js is never edited. Remove the one
   <script> tag that loads this file and the tab is the vendor's own again. */
(function () {
    'use strict';

    var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

    function S() { return window.JamAcctNew && window.JamAcctNew.store; }
    function money(n) { return (Math.round((+n || 0) * 1000) / 1000).toFixed(3); }
    function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
    function dLabel(iso) {
        var p = String(iso || '').split('-');
        if (p.length < 3) return iso || '';
        return Number(p[2]) + ' ' + (MON[Number(p[1]) - 1] || '') + ' ' + p[0];
    }
    function h(tag, attrs, kids) {
        var el = document.createElement(tag);
        if (attrs) Object.keys(attrs).forEach(function (k) {
            if (k === 'class') el.className = attrs[k];
            else if (k === 'text') el.textContent = attrs[k];
            else if (k === 'html') el.innerHTML = attrs[k];
            else if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), attrs[k]);
            else el.setAttribute(k, attrs[k]);
        });
        (kids || []).forEach(function (c) { if (c) el.appendChild(c); });
        return el;
    }
    function entryOf(id) {
        var st = S();
        return (st.entries || []).filter(function (e) { return e.id === id; })[0] || null;
    }

    // ── every refund in the copy, from the records the other screens keep ──────
    function rows() {
        var st = S();
        if (!st) return [];
        var out = [];
        // 1. a refund made on a payment link (it wrote its entry when it was made)
        (st.links || []).forEach(function (p) {
            (p.refunds || []).forEach(function (r, i) {
                out.push({
                    key: 'PL|' + p.id + '|' + i, kind: 'link',
                    customer: p.customer, lec: p.lec || null, linkId: p.id,
                    classText: p.lec ? '#' + p.lec : (p.title || p.id),
                    amount: r.a, gross: p.amount,
                    reason: 'Refund on payment link ' + p.id,
                    date: r.date || p.date, by: r.by || p.by || 'Staff A',
                    entry: r.e1 || null
                });
            });
        });
        // 2. a cancelled class or a no-show whose money went back
        (st.lectures || []).forEach(function (l) {
            if (l.cancelMoney !== 'refund') return;
            out.push({
                key: 'CL|' + l.n, kind: 'class',
                customer: l.student, lec: l.n, classText: '#' + l.n,
                amount: l.cancelAmount != null ? l.cancelAmount : 0,
                gross: st.paidAmountOf ? st.paidAmountOf(l) : null,
                reason: (l.noShow ? 'No-show' : 'Class cancelled') + ' — money back to the student',
                date: l.cancelAt || l.date, by: 'Staff A',
                entry: l.cancelEntry || null
            });
        });
        // 3. a duplicate payment, and anything else the store recorded by itself
        (st.refunds || []).forEach(function (r) {
            // a class refund is shown from the class itself, so it is not listed twice
            if (r.source === 'class') return;
            out.push({
                key: r.key, kind: r.source || 'duplicate',
                customer: r.customer, lec: r.lec || null,
                classText: r.lec ? '#' + r.lec : '—',
                amount: r.amount, gross: r.gross,
                reason: r.reason, date: r.date, by: r.by,
                entry: r.entry || null
            });
        });
        return out.sort(function (a, b) { return String(b.date).localeCompare(String(a.date)); });
    }

    function record(row) {
        var st = S();
        if (!st || row.entry) return;
        if (!(row.amount > 0)) { toast('This refund has no amount to book.'); return; }
        // The money leaves the account it is sitting in: the bank when the payout has
        // already reached it, otherwise the gateway that collected it — the same pair
        // the Refund button on Payment links uses (review 2026-12-26).
        var outAcct = st.def.refund[1];
        if (row.kind === 'link' && row.linkId) {
            var p = (st.links || []).filter(function (x) { return x.id === row.linkId; })[0];
            if (p && !p.payout) outAcct = (p.gw === 'Deema' ? st.A.deema : st.A.payzah);
        }
        var id = st.postOp('refund', { type: 'refund', ref: row.lec || row.key, label: 'Refund ' + (row.lec ? '#' + row.lec : row.key) },
            st.TODAY, 'Refund recorded — ' + row.customer + (row.lec ? ' — class #' + row.lec : '') + ' (' + row.reason + ')',
            [{ acct: st.def.refund[0], dr: row.amount }, { acct: outAcct, cr: row.amount }]);
        if (row.kind === 'class') {
            var l = st.lectures.filter(function (x) { return x.n === row.lec; })[0];
            if (l) { l.cancelEntry = id; l.refundRow = null; }
        }
        var r = st.refundRow(row.key) ||
            (st.refunds || []).filter(function (x) { return x.source === 'class' && x.lec === row.lec; })[0];
        if (r) { r.entry = id; r.date = st.TODAY; }
        if (st.emit) st.emit();
        toast('Entry ' + id + ' written — Dr ' + st.def.refund[0].split(' ')[0] + ' / Cr ' + st.def.refund[1].split(' ')[0] + ' ' + money(row.amount));
        render();
    }

    function toast(msg) {
        var t = document.getElementById('anRfToast');
        if (!t) {
            t = h('div', { id: 'anRfToast', style: 'position:fixed;right:22px;bottom:22px;z-index:60;background:var(--bg-card,#151a2d);border:1px solid var(--border-default,#2a3150);border-radius:10px;padding:10px 14px;font-size:.85rem;color:var(--text-primary,#e8ebf5);box-shadow:0 8px 24px rgba(0,0,0,.4)' });
            document.body.appendChild(t);
        }
        t.textContent = msg;
        t.style.display = '';
        clearTimeout(t._h);
        t._h = setTimeout(function () { t.style.display = 'none'; }, 4200);
    }

    function entryModal(id) {
        var e = entryOf(id);
        var back = h('div', { style: 'position:fixed;inset:0;background:rgba(6,9,20,.72);z-index:70;display:flex;align-items:center;justify-content:center' });
        var box = h('div', { class: 'an-card', style: 'width:min(560px,92vw);padding:18px 20px' });
        box.appendChild(h('div', { class: 'an-head', style: 'margin:0 0 8px' }, [h('h3', { style: 'margin:0', text: 'Entry ' + id })]));
        if (!e) box.appendChild(h('p', { class: 'an-note', text: 'This entry is not in the books.' }));
        else {
            box.appendChild(h('p', { class: 'an-hint', text: dLabel(e.date) + ' · ' + e.memo + (e.void ? ' · voided' : '') }));
            var tb = h('tbody');
            (e.lines || []).forEach(function (l) {
                tb.appendChild(h('tr', {}, [h('td', { text: l.acct }), h('td', { class: 'an-num', text: l.dr ? money(l.dr) : '' }), h('td', { class: 'an-num', text: l.cr ? money(l.cr) : '' })]));
            });
            box.appendChild(h('div', { class: 'an-tablewrap' }, [h('table', { class: 'an-table' }, [
                h('thead', {}, [h('tr', {}, [h('th', { text: 'Account' }), h('th', { class: 'an-num', text: 'Dr' }), h('th', { class: 'an-num', text: 'Cr' })])]), tb])]));
        }
        box.appendChild(h('div', { class: 'an-btnrow', style: 'justify-content:flex-end;margin-top:12px' }, [
            h('button', { class: 'an-btn', text: 'Close', onclick: function () { back.remove(); } })]));
        back.appendChild(box);
        back.addEventListener('click', function (ev) { if (ev.target === back) back.remove(); });
        document.body.appendChild(back);
    }

    // ── the tab itself ────────────────────────────────────────────────────────
    var filter = 'awaiting';
    var q = '';

    function card(label, value, note) {
        return h('div', { class: 'an-card', style: 'flex:1 1 0;min-width:170px;padding:14px 16px' }, [
            h('div', { style: 'font-size:1.5rem;font-weight:600;color:var(--text-primary,#e8ebf5)', text: value }),
            h('div', { style: 'font-size:.72rem;letter-spacing:.06em;text-transform:uppercase;color:var(--text-muted,#8b93ad);margin-top:4px', text: label }),
            note ? h('div', { class: 'an-hint', style: 'margin-top:4px', text: note }) : null
        ]);
    }

    function render() {
        var root = document.getElementById('acctRefundsRoot');
        var st = S();
        if (!root || !st) return;
        var all = rows();
        var awaiting = all.filter(function (r) { return !r.entry; });
        var recorded = all.filter(function (r) { return !!r.entry; });
        var mon = String(st.TODAY || '').slice(0, 7);
        var recMonth = recorded.filter(function (r) { return String(r.date).slice(0, 7) === mon; });
        var sum = function (list) { return list.reduce(function (a, r) { return a + (+r.amount || 0); }, 0); };

        root.innerHTML = '';
        var wrap = h('div', { class: 'an-root', id: 'anRfWrap' });

        wrap.appendChild(h('div', { class: 'an-head' }, [
            h('h2', { text: 'Refunds' }),
            h('div', { class: 'an-actions' }, [h('span', { class: 'an-hint', text: 'Every refund in one place — from a payment link, a cancelled class, a no-show or a duplicate payment.' })])
        ]));

        wrap.appendChild(h('div', { class: 'an-btnrow', style: 'gap:12px;align-items:stretch;margin-bottom:12px' }, [
            card('Awaiting record', String(awaiting.length), money(sum(awaiting)) + ' KWD to book'),
            card('Recorded this month', String(recMonth.length), money(sum(recMonth)) + ' KWD'),
            card('KWD awaiting', money(sum(awaiting)), 'no entry written yet'),
            card('KWD refunded in ' + (MON[Number(mon.slice(5, 7)) - 1] || ''), money(sum(recMonth)), 'entries in the books')
        ]));

        var chips = h('div', { class: 'an-btnrow', style: 'gap:6px;margin-bottom:10px' });
        [['awaiting', 'Awaiting record'], ['recorded', 'Recorded'], ['all', 'All']].forEach(function (f) {
            chips.appendChild(h('button', {
                class: 'an-btn small' + (filter === f[0] ? ' primary' : ''), 'data-rf-filter': f[0], text: f[1],
                onclick: function () { filter = f[0]; render(); }
            }));
        });
        var search = h('input', { class: 'an-input', id: 'anRfSearch', placeholder: 'Search by customer, class or reason…', value: q, style: 'max-width:340px;margin-left:8px' });
        search.addEventListener('input', function () { q = search.value; paintRows(); });
        chips.appendChild(search);
        wrap.appendChild(chips);

        var tb = h('tbody', { id: 'anRfBody' });
        var table = h('div', { class: 'an-tablewrap' }, [h('table', { class: 'an-table', id: 'anRefunds' }, [
            h('thead', {}, [h('tr', {}, ['Customer', 'Class', 'Amount (KWD)', 'Reason', 'Date', 'By', 'Status', 'Action'].map(function (t, i) {
                return h('th', { class: i > 1 && i < 5 ? 'an-num' : '', text: t });
            }))]), tb])]);
        wrap.appendChild(table);

        wrap.appendChild(h('p', { class: 'an-note', text: 'Record writes the entry and nothing else: Dr ' + st.def.refund[0] + ' · Cr ' + st.def.refund[1] + ', dated the day it is recorded. The money itself leaves through the gateway or the bank — the copy does not send it. A refund on a payment link already wrote its entry when it was made, so it reads Recorded with the entry number; the class keeps its refunded badge in Lectures.' }));

        root.appendChild(wrap);

        function paintRows() {
            tb.innerHTML = '';
            var list = all.filter(function (r) {
                if (filter === 'awaiting' && r.entry) return false;
                if (filter === 'recorded' && !r.entry) return false;
                if (!q) return true;
                var s = (r.customer + ' ' + r.classText + ' ' + r.reason + ' ' + r.by + ' ' + r.date).toLowerCase();
                return s.indexOf(q.toLowerCase()) > -1;
            });
            if (!list.length) {
                tb.appendChild(h('tr', {}, [h('td', { colspan: 8, class: 'an-hint', text: filter === 'awaiting' ? 'Nothing is waiting for an entry.' : 'No refund here.' })]));
                return;
            }
            list.forEach(function (r) {
                var part = (r.gross && r.amount < r.gross) ? ' of ' + money(r.gross) : '';
                var acts = h('div', { class: 'an-btnrow', style: 'gap:6px' });
                if (r.entry) {
                    acts.appendChild(h('button', { class: 'an-btn small', text: 'View entry', 'data-act': 'view', onclick: function () { entryModal(r.entry); } }));
                } else {
                    acts.appendChild(h('button', { class: 'an-btn small primary', text: 'Record', 'data-act': 'record', onclick: function () { record(r); } }));
                }
                tb.appendChild(h('tr', { 'data-refund': r.key }, [
                    h('td', {}, [h('div', { text: r.customer }), h('div', { class: 'an-hint', text: r.kind === 'link' ? 'payment link' : r.kind === 'duplicate' ? 'duplicate payment' : 'class' })]),
                    h('td', { class: 'an-nowrap', text: r.classText }),
                    h('td', { class: 'an-num', text: money(r.amount) + part }),
                    h('td', { text: r.reason }),
                    h('td', { class: 'an-num an-nowrap', text: dLabel(r.date) }),
                    h('td', { text: r.by || '—' }),
                    h('td', {}, [r.entry ? h('span', { class: 'an-badge ok', text: 'Recorded · ' + r.entry }) : h('span', { class: 'an-badge warn', text: 'Awaiting record' })]),
                    h('td', {}, [acts])
                ]));
            });
        }
        paintRows();
    }

    // The shell prints one page header for every section (title, "+ Add refund",
    // Export). The panel carries its own, so the vendor's is hidden while the
    // Refunds tab is open and put back the moment another section opens.
    function syncHeader() {
        var v = document.getElementById('view-refunds');
        var hd = document.querySelector('.admin-header');
        if (!v || !hd) return;
        if (v.classList.contains('active')) {
            if (hd.style.display !== 'none') { hd.style.display = 'none'; hd.setAttribute('data-rf-hidden', '1'); }
        } else if (hd.getAttribute('data-rf-hidden') === '1') {
            hd.style.display = '';
            hd.removeAttribute('data-rf-hidden');
        }
    }

    // ── mounting ──────────────────────────────────────────────────────────────
    function mount() {
        var v = document.getElementById('view-refunds');
        if (!v || !S()) return false;
        var host = document.getElementById('acctRefundsRoot');
        if (!host) {
            host = h('div', { id: 'acctRefundsRoot' });
            v.appendChild(host);
            v.setAttribute('data-refunds-new', '1');
            // the vendor's own Refunds screen is retired under ours
            [].forEach.call(v.children, function (c) { if (c !== host) c.style.display = 'none'; });
        }
        render();
        return true;
    }

    function start() {
        var st = S();
        if (st && st.on) st.on(function () { if (document.getElementById('acctRefundsRoot')) render(); });
        mount();
        syncHeader();
        // the shell paints its views late; keep the panel on top of whatever it draws
        new MutationObserver(function () {
            var v = document.getElementById('view-refunds');
            if (!v) return;
            var host = document.getElementById('acctRefundsRoot');
            if (!host) { mount(); return; }
            [].forEach.call(v.children, function (c) { if (c !== host && c.style.display !== 'none') c.style.display = 'none'; });
            syncHeader();
            if (v.classList.contains('active') && !host._painted) { host._painted = true; render(); }
        }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
        document.addEventListener('click', function (ev) {
            var a = ev.target.closest && ev.target.closest('[data-view="refunds"], a[href="#refunds"]');
            if (a) setTimeout(mount, 120);
        }, true);
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
    else start();
})();
