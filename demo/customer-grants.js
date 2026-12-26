/* customer-grants.js — DEMO PRESENTATION ONLY.

   Owner decision (2026-12-26): the general Subscriptions list has no place of its
   own — every grant belongs to the student, so it is shown on the student's own
   profile (Customers → the student). The bundle catalogue stays where it moved:
   Accounting → Pricing → Subscriptions.

   This block adds, inside the customer window:
     • a "Bundle grants" table — bundle, hours, paid, price, proof, who recorded
       it, date, status — the same columns the general list had;
     • "+ Grant bundle" on the profile itself;
     • Void on each grant, which takes its hours out of the balance (the balance
       card reads the movements written here).

   It writes into JamAcctNew.store.moves, the same list the paid-link flow uses,
   so the balance card and this table can never disagree. Remove the one <script>
   tag that loads this file and the window is back to the vendor's own layout. */
(function () {
    'use strict';

    // customer id → the grants already recorded for him (the demo's own history)
    var GRANTS = {
        1: [
            { id: 'S-101', bundle: 'Manual credit', hours: 6.0, paid: 'Paid', price: 90.000, proof: '📎 Proof', by: 'Lamiaa', date: '16 Oct 2026', status: 'Active' },
            { id: 'S-102', bundle: 'Quick support', hours: 2.0, paid: 'Paid', price: 32.000, proof: '—', by: '—', date: '19 Oct 2026', status: 'Active' },
            { id: 'S-103', bundle: 'Manual credit', hours: 5.0, paid: 'Paid', price: 75.000, proof: '📎 Proof', by: 'Lamiaa', date: '18 Nov 2026', status: 'Active' },
            { id: 'S-104', bundle: 'Focus', hours: 2.0, paid: 'Paid', price: 24.500, proof: '—', by: '—', date: '24 Nov 2026', status: 'Active' },
            { id: 'S-105', bundle: 'Manual credit', hours: 4.0, paid: 'Paid', price: 60.000, proof: '📎 Proof', by: 'Lamiaa', date: '09 Dec 2026', status: 'Active' },
            { id: 'S-106', bundle: 'Quick support', hours: 3.0, paid: 'Paid', price: 48.000, proof: '—', by: '—', date: '23 Dec 2026', status: 'Active' }
        ],
        2: [
            { id: 'S-201', bundle: 'Focus', hours: 4.0, paid: 'Paid', price: 62.000, proof: '—', by: '—', date: '14 Sept 2026', status: 'Active' }
        ],
        4: [
            { id: 'S-401', bundle: 'Progress', hours: 8.0, paid: 'Paid', price: 120.000, proof: '—', by: '—', date: '19 Oct 2026', status: 'Active' },
            { id: 'S-402', bundle: 'Manual credit', hours: 3.0, paid: 'Free', price: 0.000, proof: '—', by: 'Abdullah', date: '21 Nov 2026', status: 'Active' }
        ]
    };
    var seq = 500;
    var CUST = [];

    function f3(n) { return Number(n).toFixed(3); }
    function h1(n) { return Number(n).toFixed(1); }
    function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
    function store() { return window.JamAcctNew && window.JamAcctNew.store; }
    function bundleList() {
        var S = store();
        return (S && S.bundles) || [{ name: 'Quick support', hours: 2, price: 32 }, { name: 'Focus', hours: 4, price: 62 }, { name: 'Progress', hours: 8, price: 120 }, { name: 'Custom plan', hours: 20, price: 250 }];
    }
    function poolKey(name) {
        var n = String(name).toLowerCase();
        if (n.indexOf('quick') === 0) return 'quick';
        if (n.indexOf('focus') === 0) return 'focus';
        if (n.indexOf('progress') === 0) return 'progress';
        if (n.indexOf('custom') === 0) return 'custom';
        return 'normal';
    }
    function todayLabel() {
        var d = new Date();
        var m = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getMonth()];
        return ('0' + d.getDate()).slice(-2) + ' ' + m + ' ' + d.getFullYear();
    }

    var css = document.createElement('style');
    css.textContent = [
        '.jm-g-card{margin:0 0 18px;padding:14px 16px;border:1px solid rgba(155,163,194,.14);border-radius:12px;background:rgba(16,20,40,.55)}',
        '.jm-g-head{display:flex;align-items:center;justify-content:space-between;gap:10px;margin:0 0 10px}',
        '.jm-g-head h4{margin:0;font-size:.7rem;letter-spacing:.04em;text-transform:uppercase;color:var(--text-muted,#636D8C);font-weight:500}',
        '.jm-g-wrap{overflow-x:auto}',
        '.jm-g-table{width:100%;border-collapse:collapse;font-size:.74rem;table-layout:auto}',
        '.jm-g-table th{text-align:left;font-weight:500;color:var(--text-muted,#636D8C);font-size:.6rem;text-transform:uppercase;letter-spacing:.03em;padding:5px 4px;border-bottom:1px solid rgba(155,163,194,.12);white-space:nowrap}',
        '.jm-g-table td{padding:5px 4px;border-bottom:1px solid rgba(155,163,194,.07);color:var(--text-secondary,#C7CCE0);vertical-align:middle}',
        '.jm-g-table td:first-child{white-space:normal;min-width:64px;max-width:110px;line-height:1.3}',
        '.jm-g-table td.jm-date{white-space:normal;font-size:.7rem;line-height:1.2}',
        '.jm-g-table td.jm-num{text-align:right;font-variant-numeric:tabular-nums}',
        '.jm-g-tag{font-size:.66rem;padding:1px 6px;border-radius:999px;background:rgba(155,163,194,.15);color:var(--text-secondary,#9BA3C2)}',
        '.jm-g-void{font-size:.7rem;padding:3px 8px;border-radius:6px;border:1px solid rgba(239,65,54,.4);background:rgba(239,65,54,.12);color:#F87171;cursor:pointer}',
        '.jm-g-add{font-size:.75rem;padding:5px 10px;border-radius:8px;border:1px solid rgba(123,128,212,.5);background:rgba(123,128,212,.18);color:#C7C9F5;cursor:pointer}',
        '.jm-g-voided{opacity:.55;text-decoration:line-through}',
        '.jm-g-empty{font-size:.8rem;color:var(--text-muted,#636D8C)}',
        '.jm-g-modal{position:fixed;inset:0;background:rgba(4,6,16,.72);display:flex;align-items:center;justify-content:center;z-index:9999}',
        '.jm-g-box{width:min(460px,92vw);background:#0F1326;border:1px solid rgba(155,163,194,.18);border-radius:12px;padding:16px 18px}',
        '.jm-g-box h3{margin:0 0 12px;font-size:.95rem;color:#F1F3F9}',
        '.jm-g-field{display:flex;flex-direction:column;gap:5px;margin:0 0 10px}',
        '.jm-g-field label{font-size:.72rem;color:#9BA3C2}',
        '.jm-g-field input,.jm-g-field select{background:#151A30;border:1px solid rgba(155,163,194,.2);color:#F1F3F9;border-radius:6px;padding:6px 8px;font-size:.85rem}',
        '.jm-g-row{display:flex;gap:8px}',
        '.jm-g-foot{display:flex;justify-content:flex-end;gap:8px;margin-top:12px}',
        '.jm-g-btn{padding:6px 12px;border-radius:8px;border:1px solid rgba(155,163,194,.2);background:transparent;color:#C7CCE0;cursor:pointer;font-size:.8rem}',
        '.jm-g-btn.primary{background:#5B61C9;border-color:#5B61C9;color:#fff}',
        '.jm-g-note{font-size:.72rem;color:#636D8C;margin:8px 0 0}'
    ].join('\n');
    document.head.appendChild(css);

    function rowsFor(id) {
        if (!GRANTS[id]) GRANTS[id] = [];
        return GRANTS[id];
    }

    function card(id) {
        var el = document.createElement('div');
        el.className = 'jm-g-card';
        el.setAttribute('data-grants-for', String(id));
        var rows = rowsFor(id);
        var html = '<div class="jm-g-head"><h4>Bundle grants</h4><button class="jm-g-add" type="button">+ Grant bundle</button></div>';
        if (!rows.length) {
            html += '<div class="jm-g-empty">No bundles granted yet.</div>';
        } else {
            html += '<div class="jm-g-wrap"><table class="jm-g-table"><thead><tr>' +
                ['Bundle', 'Hours', 'Paid', 'Price', 'Proof', 'By', 'Date', 'Status', ''].map(function (t, i) {
                    return '<th' + (i === 1 || i === 3 ? ' style="text-align:right"' : '') + '>' + t + '</th>';
                }).join('') + '</tr></thead><tbody>';
            rows.forEach(function (g) {
                var voided = g.status === 'Void';
                html += '<tr' + (voided ? ' class="jm-g-voided"' : '') + ' data-grant="' + g.id + '">' +
                    '<td>' + esc(g.bundle) + '</td>' +
                    '<td class="jm-num">' + h1(g.hours) + ' h</td>' +
                    '<td><span class="jm-g-tag">' + esc(g.paid) + '</span></td>' +
                    '<td class="jm-num">' + f3(g.price) + '</td>' +
                    '<td>' + (g.proof && g.proof !== '—' ? '<a href="#" onclick="return false" style="color:#8B90D8">' + esc(g.proof) + '</a>' : '—') + '</td>' +
                    '<td>' + esc(g.by || '—') + '</td>' +
                    '<td class="jm-date">' + esc(g.date) + '</td>' +
                    '<td><span class="jm-g-tag" style="' + (voided ? 'color:#F87171' : '') + '">' + esc(g.status) + '</span></td>' +
                    '<td>' + (voided ? '' : '<button class="jm-g-void" type="button" data-void="' + g.id + '">Void</button>') + '</td></tr>';
            });
            html += '</tbody></table></div>';
        }
        html += '<p class="jm-g-note">Voiding a grant takes its hours out of the balance and keeps the row, struck through. The money of a paid grant stays in Accounting — record a refund in Refunds if it is given back.</p>';
        el.innerHTML = html;

        el.querySelector('.jm-g-add').addEventListener('click', function () { grantModal(id); });
        Array.prototype.forEach.call(el.querySelectorAll('[data-void]'), function (b) {
            b.addEventListener('click', function () { voidModal(id, b.getAttribute('data-void')); });
        });
        return el;
    }

    function modal(title, bodyHtml, onOk, okLabel) {
        var back = document.createElement('div');
        back.className = 'jm-g-modal';
        back.innerHTML = '<div class="jm-g-box"><h3>' + esc(title) + '</h3>' + bodyHtml +
            '<div class="jm-g-foot"><button class="jm-g-btn" type="button" data-x="cancel">Cancel</button>' +
            '<button class="jm-g-btn primary" type="button" data-x="ok">' + esc(okLabel || 'Save') + '</button></div></div>';
        document.body.appendChild(back);
        function close() { back.remove(); }
        back.querySelector('[data-x="cancel"]').addEventListener('click', close);
        back.querySelector('[data-x="ok"]').addEventListener('click', function () { if (onOk(back) !== false) close(); });
        return close;
    }

    function grantModal(id) {
        var bundles = bundleList();
        var opts = bundles.map(function (b, i) { return '<option value="' + i + '">' + esc(b.name) + ' — ' + b.hours + ' h — ' + f3(b.price) + ' KWD</option>'; }).join('');
        var body = '<div class="jm-g-field"><label>Bundle</label><select data-f="bundle">' + opts + '</select></div>' +
            '<div class="jm-g-row"><div class="jm-g-field" style="flex:1"><label>Hours</label><input data-f="hours" type="number" step="0.5" min="0"></div>' +
            '<div class="jm-g-field" style="flex:1"><label>Price (KWD)</label><input data-f="price" type="number" step="0.001" min="0"></div></div>' +
            '<div class="jm-g-field"><label>Paid</label><select data-f="paid"><option value="Paid">Paid</option><option value="Free">Free</option></select></div>' +
            '<div class="jm-g-field"><label>Proof (file name, optional)</label><input data-f="proof" type="text" placeholder="—"></div>' +
            '<div class="jm-g-field"><label>Recorded by</label><input data-f="by" type="text" value="Staff A"></div>';
        var close = modal('Grant a bundle to this student', body, function (back) {
            var sel = back.querySelector('[data-f="bundle"]');
            var b = bundles[parseInt(sel.value, 10)] || bundles[0];
            var hours = parseFloat(back.querySelector('[data-f="hours"]').value);
            var price = parseFloat(back.querySelector('[data-f="price"]').value);
            var paid = back.querySelector('[data-f="paid"]').value;
            var proof = back.querySelector('[data-f="proof"]').value.trim();
            var by = back.querySelector('[data-f="by"]').value.trim() || 'Staff A';
            if (!(hours > 0)) { hours = b.hours; }
            if (!(price >= 0)) { price = b.price; }
            var g = { id: 'S-' + (++seq), bundle: b.name, hours: hours, paid: paid, price: price, proof: proof || '—', by: by, date: todayLabel(), status: 'Active' };
            rowsFor(id).unshift(g);
            var S = store();
            if (S) {
                S.grants = S.grants || [];
                S.grants.push({ id: g.id, customer: nameOf(id), bundle: g.bundle, hours: hours, price: price, date: new Date().toISOString().slice(0, 10), link: null });
                S.moves = S.moves || [];
                S.moves.push({ customer: nameOf(id), date: new Date().toISOString().slice(0, 10), what: g.bundle + ' bundle — ' + h1(hours) + ' h', pool: poolKey(g.bundle), h: hours, k: price, kind: 'credit', ref: g.id });
            }
            repaint(id);
        }, 'Grant');
        // prefill from the first bundle
        var back = document.querySelector('.jm-g-modal:last-of-type');
        var set = function () {
            var b = bundles[parseInt(back.querySelector('[data-f="bundle"]').value, 10)] || bundles[0];
            back.querySelector('[data-f="hours"]').value = b.hours;
            back.querySelector('[data-f="price"]').value = b.price;
        };
        back.querySelector('[data-f="bundle"]').addEventListener('change', set);
        set();
    }

    function voidModal(id, grantId) {
        var g = rowsFor(id).filter(function (x) { return x.id === grantId; })[0];
        if (!g) return;
        var body = '<p style="font-size:.85rem;color:#C7CCE0;line-height:1.6">Void <b>' + esc(g.bundle) + '</b> — ' + h1(g.hours) + ' h. Its hours leave the balance now. If the student already used them, the balance goes below zero. The money stays in Accounting.</p>' +
            '<div class="jm-g-field"><label>Reason</label><input data-f="why" type="text" placeholder="Why is it being voided?"></div>';
        modal('Void this grant?', body, function (back) {
            g.status = 'Void';
            g.why = back.querySelector('[data-f="why"]').value.trim();
            var S = store();
            if (S) {
                S.moves = S.moves || [];
                S.moves.push({ customer: nameOf(id), date: new Date().toISOString().slice(0, 10), what: 'Void — ' + g.bundle + ' — ' + h1(g.hours) + ' h', pool: poolKey(g.bundle), h: -g.hours, k: -g.price, kind: 'void', ref: g.id });
            }
            repaint(id);
        }, 'Void grant');
    }

    function nameOf(id) {
        var c = CUST.filter(function (x) { return String(x.id) === String(id); })[0];
        return c ? c.name : '';
    }

    function repaint(id) {
        var body = document.getElementById('custDetailBody');
        if (!body) return;
        var old = body.querySelector('.jm-g-card');
        var fresh = card(id);
        if (old) old.parentNode.replaceChild(fresh, old);
        else {
            var bal = body.querySelector('.jm-bal-card');
            if (bal && bal.nextSibling) body.insertBefore(fresh, bal.nextSibling);
            else if (bal) body.appendChild(fresh);
            else body.insertBefore(fresh, body.firstChild);
        }
        // the balance card repaints itself from the store on the next mutation
    }

    function paint() {
        var modalEl = document.getElementById('customerDetailModal');
        if (!modalEl || !modalEl.classList.contains('active')) return;
        var body = document.getElementById('custDetailBody');
        if (!body) return;
        var id = modalEl.dataset.recordId;
        if (!id) return;
        var existing = body.querySelector('.jm-g-card');
        if (existing && existing.getAttribute('data-grants-for') === String(id)) return;
        if (existing) existing.remove();
        var el = card(id);
        var bal = body.querySelector('.jm-bal-card');
        if (bal && bal.nextSibling) body.insertBefore(el, bal.nextSibling);
        else if (bal) body.appendChild(el);
        else body.insertBefore(el, body.firstChild);
    }

    function start() {
        try { fetch('/api/customers').then(function (r) { return r.json(); }).then(function (d) { CUST = Array.isArray(d) ? d : (d.customers || []); }).catch(function () {}); } catch (e) {}
        paint();
        new MutationObserver(function () {
            if (window.__jmGrantPending) return;
            window.__jmGrantPending = setTimeout(function () { window.__jmGrantPending = null; paint(); }, 140);
        }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'data-record-id'] });
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
    else start();
})();
