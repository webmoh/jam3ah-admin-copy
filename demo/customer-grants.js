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
        '.jm-g-note{font-size:.72rem;color:#636D8C;margin:8px 0 0}',
        '.jm-g-modes{display:flex;gap:6px;flex-wrap:wrap}',
        '.jm-g-mode{font-size:.74rem;padding:5px 10px;border-radius:999px;border:1px solid rgba(155,163,194,.25);background:transparent;color:#C7CCE0;cursor:pointer}',
        '.jm-g-mode.picked{background:rgba(123,128,212,.25);border-color:rgba(123,128,212,.6);color:#E6E7FF}'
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
                    '<td>' + esc(g.bundle) + (g.mode === 'topup' ? ' <span class="jm-g-tag">Top-up</span>' : '') + '</td>' +
                    '<td class="jm-num">' + h1(g.hours) + ' h' + (g.extra > 0 && g.mode === 'bundle' ? ' <span style="color:#636D8C">(' + h1(g.hours - g.extra) + ' + ' + h1(g.extra) + ' extra)</span>' : '') + '</td>' +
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

    // The platform's grant form has three things to give and five ways to pay
    // (manual pp. 473-475): a bundle (with optional extra hours), a top-up of a
    // bundle the student already holds at that bundle's price per hour (p.474),
    // or a manual credit of hours with no bundle at all. A paid grant writes the
    // money into Accounting → Entries. A free one is not silent: it is a 100%
    // discount, so the books carry Dr 4800 Discounts / Cr 2100 Student credit
    // for what the hours are worth (owner 2026-12-26).
    function grantModal(id) {
        var bundles = bundleList();
        var cust = nameOf(id);
        var S = store();
        var held = bundles.filter(function (b) {
            return rowsFor(id).some(function (g) { return g.status !== 'Void' && g.bundle === b.name; });
        });
        var mode = 'bundle';
        var body =
            '<div class="jm-g-field"><label>What are you giving?</label><div class="jm-g-modes">' +
              '<button type="button" class="jm-g-mode picked" data-mode="bundle">Bundle</button>' +
              '<button type="button" class="jm-g-mode" data-mode="topup">Top-up (extra hours)</button>' +
              '<button type="button" class="jm-g-mode" data-mode="manual">Manual credit</button>' +
            '</div></div>' +
            '<div class="jm-g-field" data-w="bundle"><label>Bundle</label><select data-f="bundle"></select></div>' +
            '<div class="jm-g-row">' +
              '<div class="jm-g-field" style="flex:1"><label data-f="hoursLabel">Extra hours (optional)</label><input data-f="hours" type="number" step="0.5" min="0"></div>' +
              '<div class="jm-g-field" style="flex:1"><label>Price (KWD)</label><input data-f="price" type="number" step="0.001" min="0"></div>' +
            '</div>' +
            '<p class="jm-g-note" data-f="line"></p>' +
            '<div class="jm-g-field"><label>Payment</label><select data-f="paid"><option value="Paid">Paid</option><option value="Free">Free</option></select></div>' +
            '<div data-w="pay">' +
              '<div class="jm-g-field"><label>How did this money arrive?</label><select data-f="how">' +
                '<option value="receipt">Receipt / proof</option>' +
                '<option value="deema">Deema order number</option>' +
                '<option value="wamd">Wamd bank transfer</option>' +
                '<option value="link">Send a payment link</option>' +
              '</select></div>' +
              '<div class="jm-g-field" data-w="proof"><label>Payment proof (file name)</label><input data-f="proof" type="text" placeholder="receipt.pdf"></div>' +
              '<div class="jm-g-field" data-w="into"><label>Received into</label><select data-f="into"><option value="Cash">Cash</option><option value="Bank">Bank</option></select></div>' +
              '<div class="jm-g-field" data-w="deema" style="display:none"><label>Deema order number</label><input data-f="deema" type="text" placeholder="3 to 64 characters"></div>' +
              '<div class="jm-g-field" data-w="wamd" style="display:none"><label>Wamd reference (optional)</label><input data-f="wamd" type="text"></div>' +
            '</div>' +
            '<div class="jm-g-field"><label>Recorded by</label><input data-f="by" type="text" value="Staff A"></div>';
        modal('Grant to this student', body, function (back) {
            var q = function (k) { return back.querySelector('[data-f="' + k + '"]'); };
            var paid = q('paid').value === 'Paid';
            var how = q('how').value;
            var by = q('by').value.trim() || 'Staff A';
            var hours = parseFloat(q('hours').value) || 0;
            var price = parseFloat(q('price').value);
            var bundleName, what, extra = 0, label;
            if (mode === 'manual') {
                if (!(hours > 0)) { alert('Type how many hours to give.'); return false; }
                bundleName = 'Manual credit';
                label = 'Manual credit';
                what = 'Manual credit — ' + h1(hours) + ' h';
                if (!(price >= 0)) price = 0;
            } else {
                var list = (mode === 'topup' ? held : bundles);
                var b = list[parseInt(q('bundle').value, 10)] || list[0];
                if (!b) { alert(mode === 'topup' ? 'This student holds no bundle. Grant a bundle first, or give a manual credit.' : 'No bundle in the catalogue.'); return false; }
                bundleName = b.name;
                label = b.name;
                if (mode === 'topup') {
                    if (!(hours > 0)) { alert('Type how many hours to add.'); return false; }
                    extra = hours;
                    what = b.name + ' top-up — ' + h1(hours) + ' h';
                } else {
                    extra = hours > 0 ? hours : 0;
                    hours = b.hours + extra;
                    what = b.name + ' bundle — ' + h1(hours) + ' h' + (extra ? ' (' + h1(b.hours) + ' h + ' + h1(extra) + ' h extra)' : '');
                }
                if (!(price >= 0)) price = b.price + extra * (b.hours > 0 ? b.price / b.hours : 0);
            }
            if (paid && how === 'deema' && !q('deema').value.trim()) { alert('Type the Deema order number.'); return false; }
            if (paid && how === 'receipt' && !q('proof').value.trim()) { alert('Attach the receipt: type the proof file name.'); return false; }
            if (paid && !(price > 0)) { alert('Type what the student paid.'); return false; }
            if (!paid && !(price > 0)) { alert('Type what these hours are worth. A free grant is booked as a 100% discount, so the books need its value.'); return false; }
            var value = price > 0 ? price : 0;
            var g = {
                id: 'S-' + (++seq), bundle: label, hours: hours, extra: extra,
                paid: paid ? 'Paid' : 'Free', price: paid ? price : 0,
                proof: paid && how === 'receipt' ? (q('proof').value.trim() || '—') : '—',
                by: paid && how === 'link' ? '—' : by, date: todayLabel(), status: 'Active',
                mode: mode, how: paid ? how : null
            };
            rowsFor(id).unshift(g);
            var S2 = store();
            if (S2) {
                S2.grants = S2.grants || [];
                S2.grants.push({ id: g.id, customer: cust, bundle: bundleName, hours: hours, price: paid ? price : 0, date: new Date().toISOString().slice(0, 10), link: null, kind: mode, extra: extra });
                S2.moves = S2.moves || [];
                S2.moves.push({ customer: cust, date: new Date().toISOString().slice(0, 10), what: what, pool: poolKey(bundleName), h: hours, k: paid ? price : 0, kind: 'credit', ref: g.id });
                // A paid grant writes the money into Entries; a free one writes nothing (p.473).
                if (paid) {
                    if (how === 'link') {
                        var link = {
                            id: 'PL-' + (S2._pl = (S2._pl || 300) + 1), title: label + (mode === 'topup' ? ' top-up' : ' bundle') + ' — ' + cust,
                            customer: cust, purpose: mode === 'manual' ? 'Custom' : 'Bundle', amount: price, status: 'Active', gw: '', method: '', date: new Date().toISOString().slice(0, 10),
                            payout: false, refunded: 0,
                            grant: { customer: cust, bundle: bundleName, hours: hours, what: what }
                        };
                        S2.links.unshift(link);
                        g.proof = 'link ' + link.id;
                        g.link = link.id;
                        repaint(id);
                        return;
                    }
                    var U = window.JamAcctNew.util, A = U.A;
                    var acct = how === 'deema' ? A.deema : (how === 'wamd' ? A.bank : (q('into').value === 'Bank' ? A.bank : A.cash));
                    var memo = mode === 'manual'
                        ? 'Manual credit — ' + h1(hours) + ' h (' + cust + ')'
                        : (mode === 'topup' ? 'Top-up — ' : 'Bundle — ') + label + ' (' + cust + ')';
                    if (how === 'deema') memo += ' · Deema ' + q('deema').value.trim();
                    if (how === 'wamd' && q('wamd').value.trim()) memo += ' · Wamd ' + q('wamd').value.trim();
                    var eid = S2.postOp('topup', { type: 'link', ref: g.id, label: 'Grant ' + g.id }, new Date().toISOString().slice(0, 10), memo, [{ acct: acct, dr: price }, { acct: A.stud, cr: price }]);
                    g.entry = eid;
                    // the money is in, so the recorder's commission is earned now
                    if (by) S2.accrueCommission(by, price, { type: 'commission', ref: g.id, label: 'Grant ' + g.id }, mode === 'manual' ? 'manual credit' : label);
                } else {
                    var U2 = window.JamAcctNew.util, A2 = U2.A;
                    var memoF = (mode === 'manual' ? 'Free manual credit — ' + h1(hours) + ' h'
                        : (mode === 'topup' ? 'Free top-up — ' : 'Free bundle — ') + label + ' — ' + h1(hours) + ' h') +
                        ' (' + cust + ') · 100% discount';
                    g.value = value;
                    var fid = S2.postOp('free_grant', { type: 'link', ref: g.id, label: 'Grant ' + g.id }, new Date().toISOString().slice(0, 10), memoF, [{ acct: A2.disc, dr: value }, { acct: A2.stud, cr: value }]);
                    g.entry = fid;
                }
            }
            repaint(id);
        }, 'Save grant');
        var back = document.querySelector('.jm-g-modal:last-of-type');
        var q = function (k) { return back.querySelector('[data-f="' + k + '"]'); };
        function fillBundles() {
            var list = (mode === 'topup' ? held : bundles);
            q('bundle').innerHTML = list.length
                ? list.map(function (b, i) { return '<option value="' + i + '">' + esc(b.name) + ' — ' + b.hours + ' h — ' + f3(b.price) + ' KWD' + (b.hours > 0 ? ' · ' + f3(b.price / b.hours) + '/h' : '') + '</option>'; }).join('')
                : '<option value="">' + (mode === 'topup' ? 'This student holds no bundle' : 'No bundles') + '</option>';
            recalc();
        }
        function recalc() {
            var list = (mode === 'topup' ? held : bundles);
            var b = list[parseInt(q('bundle').value, 10)] || list[0];
            var h = parseFloat(q('hours').value) || 0;
            if (mode === 'manual') {
                q('hoursLabel').textContent = 'Hours';
                if (q('price').value === '') q('price').value = '';
                q('line').textContent = h > 0 ? h1(h) + ' h on the student\\u2019s balance, no bundle.' : 'Hours with no bundle.';
                return;
            }
            if (!b) { q('line').textContent = mode === 'topup' ? 'This student holds no bundle — grant one first, or give a manual credit.' : ''; return; }
            var rate = b.hours > 0 ? b.price / b.hours : 0;
            if (mode === 'topup') {
                q('hoursLabel').textContent = 'Extra hours';
                q('line').textContent = h > 0 ? h1(h) + ' h × ' + f3(rate) + '/h = ' + f3(h * rate) + ' KWD' : 'Hours added to ' + b.name + ' at ' + f3(rate) + '/h.';
                q('price').value = h > 0 ? f3(h * rate) : '';
            } else {
                q('hoursLabel').textContent = 'Extra hours (optional)';
                q('line').textContent = h1(b.hours) + ' h + ' + h1(h) + ' h extra = ' + h1(b.hours + h) + ' h · ' + f3(b.price + h * rate) + ' KWD';
                q('price').value = f3(b.price + h * rate);
            }
        }
        function syncPay() {
            var paid = q('paid').value === 'Paid';
            back.querySelector('[data-w="pay"]').style.display = paid ? '' : 'none';
            var how = q('how').value;
            back.querySelector('[data-w="proof"]').style.display = paid && how === 'receipt' ? '' : 'none';
            back.querySelector('[data-w="into"]').style.display = paid && how === 'receipt' ? '' : 'none';
            back.querySelector('[data-w="deema"]').style.display = paid && how === 'deema' ? '' : 'none';
            back.querySelector('[data-w="wamd"]').style.display = paid && how === 'wamd' ? '' : 'none';
        }
        [].forEach.call(back.querySelectorAll('.jm-g-mode'), function (btn) {
            btn.addEventListener('click', function () {
                mode = btn.getAttribute('data-mode');
                [].forEach.call(back.querySelectorAll('.jm-g-mode'), function (x) { x.classList.remove('picked'); });
                btn.classList.add('picked');
                back.querySelector('[data-w="bundle"]').style.display = mode === 'manual' ? 'none' : '';
                q('price').value = '';
                q('hours').value = '';
                fillBundles();
            });
        });
        q('bundle').addEventListener('change', recalc);
        q('hours').addEventListener('input', recalc);
        q('paid').addEventListener('change', syncPay);
        q('how').addEventListener('change', syncPay);
        fillBundles();
        syncPay();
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
                // A free grant that is voided takes its 100% discount back with it:
                // no hours left on the balance means nothing left to discount.
                if (g.paid === 'Free' && g.value > 0) {
                    var U3 = window.JamAcctNew.util, A3 = U3.A;
                    S2.postOp('free_grant', { type: 'link', ref: g.id, label: 'Grant ' + g.id }, new Date().toISOString().slice(0, 10),
                        'Free grant ' + g.id + ' voided — discount reversed (' + nameOf(id) + ')',
                        [{ acct: A3.stud, dr: g.value }, { acct: A3.disc, cr: g.value }]);
                }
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

