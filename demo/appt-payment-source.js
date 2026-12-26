/* appt-payment-source.js — DEMO PRESENTATION ONLY.

   Owner decision (2026-12-26): the class form must say how the class is paid
   before it can be saved — the same rule the redesign's own form follows. This
   puts that step into the panel's ORIGINAL Appointments form (the vendor modal
   #apptFormModal), which is not edited here: the block is added when the window
   opens, the Create button stays disabled until a source is picked, and the
   choice travels with the appointment record.

   Remove the one <script> tag that loads this file and the form is the vendor's
   own again. */
(function () {
    'use strict';

    var CSS = [
        '.jm-ps{margin:6px 0 12px;padding:10px 12px;border:1px solid rgba(155,163,194,.18);border-radius:10px;background:rgba(10,13,26,.35)}',
        '.jm-ps h5{margin:0 0 4px;font-size:.72rem;letter-spacing:.04em;text-transform:uppercase;color:#636D8C;font-weight:600}',
        '.jm-ps .jm-ps-hint{font-size:.74rem;color:#636D8C;margin:0 0 8px}',
        '.jm-ps-opt{display:flex;align-items:center;gap:8px;font-size:.82rem;color:#C7CCE0;padding:4px 0}',
        '.jm-ps-opt select{background:#151A30;border:1px solid rgba(155,163,194,.2);color:#F1F3F9;border-radius:6px;padding:5px 8px;font-size:.8rem}',
        '.jm-ps-msg{font-size:.75rem;margin:6px 0 0}',
        '.jm-ps-msg.bad{color:#FBBF24}',
        '.jm-ps-msg.ok{color:#4ADE80}',
        '.jm-ps-locked{opacity:.5 !important;cursor:not-allowed !important}'
    ].join('\n');

    var style = document.createElement('style');
    style.textContent = CSS;
    document.head.appendChild(style);

    var state = { source: null, bundle: null, student: '' };

    function S() { return window.JamAcctNew && window.JamAcctNew.store; }
    function bundles() {
        var s = S();
        return (s && s.bundles) || [{ name: 'Quick support', hours: 2, price: 32 }, { name: 'Focus', hours: 4, price: 62 }, { name: 'Progress', hours: 8, price: 120 }, { name: 'Custom plan', hours: 20, price: 250 }];
    }
    function hoursLeft(name, bundle) {
        var s = S();
        return (s && s.hoursLeft) ? s.hoursLeft(name, bundle) : 0;
    }
    function studentFromForm() {
        var chip = document.getElementById('apptReqChipText');
        if (chip && chip.offsetParent !== null && chip.textContent.trim()) return chip.textContent.trim().split('\n')[0];
        var cust = document.getElementById('apptCustChipText');
        if (cust && cust.offsetParent !== null && cust.textContent.trim()) return cust.textContent.trim().split('\n')[0];
        var manual = document.getElementById('apptClientName');
        if (manual && manual.offsetParent !== null && manual.value.trim()) return manual.value.trim();
        return '';
    }

    function money(n) { return Number(n).toFixed(3); }
    function r2(n) { return Math.round(n * 100) / 100; }
    function hoursNow() {
        var d = document.getElementById('apptDuration');
        if (!d) return 1;
        var v = d.value;
        if (/custom/i.test(v)) { var c = document.getElementById('apptDurationCustom'); var n = c ? parseFloat(c.value) : NaN; return n > 0 ? r2(n / 60) : 1; }
        var m = parseFloat(v);
        return m > 0 ? r2(m / 60) : 1;
    }
    function studentsNow() {
        var out = [];
        var first = studentFromForm();
        if (first) out.push(first);
        var rows = document.getElementById('apptExtraRows');
        if (rows) {
            [].forEach.call(rows.children, function (row, i) {
                var inp = row.querySelector('input[type="text"], input:not([type])');
                var nm = inp && inp.value ? inp.value.trim() : '';
                out.push(nm || ('Student ' + (i + 2)));
            });
        }
        return out;
    }
    // Single hours: the first hour and each additional hour, straight from Pricing.
    function singlePrice(hours) {
        var s = S();
        if (s && s.classPrice) return s.classPrice(1, hours);
        return 17 + Math.max(0, hours - 1) * 15;
    }
    function singleHours() {
        var i = document.getElementById('jmPsSingleHours');
        var h = i ? parseFloat(i.value) : 1;
        return h > 0 ? h : 1;
    }

    function build() {
        var host = document.createElement('div');
        host.className = 'jm-ps';
        host.id = 'jmPaySource';
        host.innerHTML =
            '<p class="jm-ps-hint">Each student is charged on his own: his own price and his own discount. The class charge and the Jam3ah discount are gone.</p>' +
            '<div id="jmPsRows"></div>' +
            '<div class="jm-ps-hint" style="margin:10px 0 4px;text-transform:uppercase;letter-spacing:.04em;font-weight:600">How it is paid *</div>' +
            '<p class="jm-ps-hint">A class cannot be saved until it says how it is paid.</p>' +
            '<label class="jm-ps-opt"><input type="radio" name="jmPs" value="balance"> From balance — ' +
            '<select id="jmPsBalance" disabled></select></label>' +
            '<label class="jm-ps-opt"><input type="radio" name="jmPs" value="link"> New payment link — ' +
            '<select id="jmPsLink"></select></label>' +
            '<label class="jm-ps-opt" id="jmPsSingleRow" style="display:none">Hours on the link ' +
            '<input id="jmPsSingleHours" type="number" min="0.5" step="0.5" value="1" style="width:70px">' +
            '<span class="jm-ps-hint" id="jmPsSinglePrice" style="margin:0"></span></label>' +
            '<p class="jm-ps-msg bad" id="jmPsMsg">Payment source is required.</p>';
        return host;
    }

    function refreshOptions(host) {
        state.student = studentFromForm();
        var balSel = host.querySelector('#jmPsBalance');
        var linkSel = host.querySelector('#jmPsLink');
        var held = bundles().filter(function (b) { return state.student && hoursLeft(state.student, b.name) > 0; });
        balSel.innerHTML = '';
        if (!state.student) {
            balSel.innerHTML = '<option value="">Pick the student first</option>';
        } else if (!held.length) {
            balSel.innerHTML = '<option value="">No hours on any bundle</option>';
        } else {
            held.forEach(function (b) {
                var o = document.createElement('option');
                o.value = b.name;
                o.textContent = b.name + ' — ' + hoursLeft(state.student, b.name).toFixed(1) + ' h left';
                balSel.appendChild(o);
            });
        }
        var balRadio = host.querySelector('input[value="balance"]');
        balRadio.disabled = !held.length;

        linkSel.innerHTML = '';
        bundles().forEach(function (b) {
            var o = document.createElement('option');
            o.value = b.name;
            o.textContent = b.name + ' — ' + b.hours + ' h — ' + money(b.price) + ' KWD';
            linkSel.appendChild(o);
        });
        var single = document.createElement('option');
        single.value = '__single';
        single.textContent = 'Single hours — ' + money(singlePrice(1)) + ' first hour, ' + money(singlePrice(2) - singlePrice(1)) + ' each additional';
        linkSel.appendChild(single);
    }

    function drawPrices(host) {
        var box = host.querySelector('#jmPsRows');
        if (!box) return;
        var names = studentsNow();
        var base = singlePrice(hoursNow());
        if (!names.length) { box.innerHTML = '<p class="jm-ps-msg bad" style="margin:0">Pick the student first.</p>'; state.students = []; return; }
        if (!state.students || state.students.length !== names.length) {
            state.students = names.map(function (n, i) {
                var old = (state.students || [])[i];
                return { name: n, price: old && old.price != null ? old.price : base, disc: old ? old.disc : 0, discType: old ? old.discType : '%' };
            });
        } else { state.students.forEach(function (s, i) { s.name = names[i]; }); }
        box.innerHTML = '';
        state.students.forEach(function (s, i) {
            var row = document.createElement('div');
            row.style.cssText = 'display:flex;gap:8px;align-items:center;margin:4px 0;font-size:.8rem;color:#C7CCE0';
            var nm = document.createElement('span'); nm.style.cssText = 'min-width:110px'; nm.textContent = s.name;
            var pr = document.createElement('input');
            pr.type = 'number'; pr.step = '0.001'; pr.min = '0'; pr.value = s.price;
            pr.style.cssText = 'width:80px;background:#151A30;border:1px solid rgba(155,163,194,.2);color:#F1F3F9;border-radius:6px;padding:4px 6px';
            pr.addEventListener('input', function () { s.price = parseFloat(pr.value) || 0; paintNet(); });
            var dt = document.createElement('select');
            dt.style.cssText = 'background:#151A30;border:1px solid rgba(155,163,194,.2);color:#F1F3F9;border-radius:6px;padding:4px 6px';
            ['%', 'KWD'].forEach(function (x) { var o = document.createElement('option'); o.value = x; o.textContent = x; if (x === s.discType) o.selected = true; dt.appendChild(o); });
            dt.addEventListener('change', function () { s.discType = dt.value; paintNet(); });
            var dv = document.createElement('input');
            dv.type = 'number'; dv.step = '0.001'; dv.min = '0'; dv.value = s.disc || '';
            dv.style.cssText = 'width:70px;background:#151A30;border:1px solid rgba(155,163,194,.2);color:#F1F3F9;border-radius:6px;padding:4px 6px';
            dv.addEventListener('input', function () { s.disc = parseFloat(dv.value) || 0; paintNet(); });
            var net = document.createElement('span'); net.setAttribute('data-net', String(i)); net.style.cssText = 'color:#4ADE80';
            row.appendChild(nm); row.appendChild(pr); row.appendChild(dt); row.appendChild(dv); row.appendChild(net);
            box.appendChild(row);
        });
        paintNet();
        function paintNet() {
            state.students.forEach(function (s, i) {
                var off = s.discType === 'KWD' ? Math.min(s.disc || 0, s.price) : (s.price * (s.disc || 0) / 100);
                var el = box.querySelector('[data-net="' + i + '"]');
                if (el) el.textContent = money(s.price - off) + ' KWD' + (off > 0 ? ' (−' + money(off) + ')' : '');
            });
        }
    }

    function setMsg(host) {
        var msg = host.querySelector('#jmPsMsg');
        var ok = !!state.source;
        msg.className = 'jm-ps-msg ' + (ok ? 'ok' : 'bad');
        if (!ok) { msg.textContent = 'Payment source is required.'; return; }
        if (state.source === 'balance') {
            var left = hoursLeft(state.student, state.bundle);
            msg.textContent = 'From ' + state.bundle + ' — ' + left.toFixed(1) + ' h left; the hours leave the balance when the class is done.';
        } else if (state.bundle === '__single') {
            var h = singleHours();
            msg.textContent = 'A payment link for ' + h + ' single hour' + (h === 1 ? '' : 's') + ' — ' + money(singlePrice(h)) + ' KWD (' + money(singlePrice(1)) + ' first hour, ' + money(singlePrice(2) - singlePrice(1)) + ' each additional).';
        } else {
            var b = bundles().filter(function (x) { return x.name === state.bundle; })[0];
            msg.textContent = 'A payment link for ' + state.bundle + (b ? ' (' + money(b.price) + ' KWD)' : '') + ' will be made with the class.';
        }
    }

    function lock(host, isNew) {
        var btn = document.getElementById('apptFormSubmit');
        if (!btn) return;
        if (!isNew) return;                       // editing an existing appointment is not blocked
        btn.disabled = !state.source;
        btn.title = state.source ? '' : 'Choose how this class is paid';
        btn.style.opacity = state.source ? '' : '.5';
        btn.style.cursor = state.source ? '' : 'not-allowed';
    }

    function guardSubmit(host) {
        var btn = document.getElementById('apptFormSubmit');
        if (!btn || btn.__jmPsGuard) return;
        btn.__jmPsGuard = true;
        btn.addEventListener('click', function (e) {
            if (!state.source && isNewForm()) {
                e.preventDefault();
                e.stopImmediatePropagation();
                var msg = host.querySelector('#jmPsMsg');
                if (msg) { msg.className = 'jm-ps-msg bad'; msg.textContent = 'Payment source is required.'; }
                host.scrollIntoView({ block: 'center' });
            }
        }, true);
    }

    function wire(host) {
        host.querySelectorAll('input[name="jmPs"]').forEach(function (r) {
            r.addEventListener('change', function () {
                state.source = r.value;
                state.bundle = r.value === 'balance' ? host.querySelector('#jmPsBalance').value : host.querySelector('#jmPsLink').value;
                setMsg(host); lock(host, true);
            });
        });
        host.querySelector('#jmPsBalance').addEventListener('change', function (e) {
            state.bundle = e.target.value; state.source = 'balance'; setMsg(host); lock(host, true);
            host.querySelector('input[value="balance"]').checked = true;
        });
        host.querySelector('#jmPsLink').addEventListener('change', function (e) {
            state.bundle = e.target.value; state.source = 'link'; setMsg(host); lock(host, true);
            host.querySelector('input[value="link"]').checked = true;
            singleRow(host);
        });
        var sh = host.querySelector('#jmPsSingleHours');
        if (sh) sh.addEventListener('input', function () { setMsg(host); singleRow(host); });
    }

    function singleRow(host) {
        var row = host.querySelector('#jmPsSingleRow');
        if (!row) return;
        var on = state.source === 'link' && state.bundle === '__single';
        row.style.display = on ? 'flex' : 'none';
        var p = host.querySelector('#jmPsSinglePrice');
        if (p && on) p.textContent = ' = ' + money(singlePrice(singleHours())) + ' KWD';
    }

    function isNewForm() {
        var t = document.getElementById('apptFormTitle');
        return !t || /new/i.test(t.textContent);
    }

    function paint() {
        var modal = document.getElementById('apptFormModal');
        var body = document.getElementById('apptFormBody');
        if (!modal || !body) return;
        var open = modal.classList.contains('active');
        var host = document.getElementById('jmPaySource');
        if (!open) {
            if (host) host.remove();
            state = { source: null, bundle: null, student: '' };
            return;
        }
        if (!host) {
            host = build();
            var err = document.getElementById('apptFormError');
            if (err && err.parentNode === body) body.insertBefore(host, err);
            else body.appendChild(host);
            wire(host);
            guardSubmit(host);
            refreshOptions(host);
            setMsg(host);
            singleRow(host);
            lock(host, isNewForm());
        } else {
            // the student may have been picked after the block was drawn
            var name = studentFromForm();
            if (name !== state.student) { refreshOptions(host); setMsg(host); singleRow(host); }
        }
        if (isNewForm()) {
            ['apptQuoteLine', 'apptChargeToggle', 'apptCustomWrap', 'apptDiscountWrap'].forEach(function (id) {
                var el = document.getElementById(id);
                if (el && el.style.display !== 'none') el.style.display = 'none';
            });
        }
        var payField = document.getElementById('apptPayField');
        if (payField && host && host.parentNode !== payField) {
            var anchorEl = document.getElementById('apptCustomWrap') || document.getElementById('apptChargeToggle');
            if (anchorEl && anchorEl.parentNode === payField) payField.insertBefore(host, anchorEl);
            else payField.appendChild(host);
        }
        if (host) drawPrices(host);
        var sb = document.getElementById('apptFormSubmit');
        if (sb) {
            var locked = !state.source && isNewForm();
            sb.classList.toggle('jm-ps-locked', locked);
            sb.title = locked ? 'Choose how this class is paid' : '';
        }
    }

    // The choice travels with the appointment the panel creates.
    var realFetch = window.fetch ? window.fetch.bind(window) : null;
    if (realFetch) {
        window.fetch = function (input, init) {
            try {
                var url = typeof input === 'string' ? input : (input && input.url) || '';
                var method = (init && init.method ? String(init.method) : 'GET').toUpperCase();
                if (/\/api\/appointments(\?|$)/.test(url) && method === 'POST' && init && typeof init.body === 'string' && state.source) {
                    var b = JSON.parse(init.body);
                    b.payment_source = state.source;
                    b.payment_bundle = state.bundle;
                    if (state.bundle === '__single') { b.payment_hours = singleHours(); b.payment_amount = singlePrice(singleHours()); }
                    b.payment_students = (state.students || []).map(function (s) {
                        var off = s.discType === 'KWD' ? Math.min(s.disc || 0, s.price) : (s.price * (s.disc || 0) / 100);
                        return { name: s.name, price: s.price, discount: s.disc || 0, discount_type: s.discType, net: Math.round((s.price - off) * 1000) / 1000 };
                    });
                    b.payment_total = Math.round((state.students || []).reduce(function (t, s) {
                        var off = s.discType === 'KWD' ? Math.min(s.disc || 0, s.price) : (s.price * (s.disc || 0) / 100);
                        return t + (s.price - off);
                    }, 0) * 1000) / 1000;
                    init = Object.assign({}, init, { body: JSON.stringify(b) });
                }
            } catch (e) {}
            return realFetch(input, init);
        };
    }

    function start() {
        paint();
        new MutationObserver(function () {
            if (window.__jmPsPending) return;
            window.__jmPsPending = setTimeout(function () { window.__jmPsPending = null; paint(); }, 120);
        }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style'] });
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
    else start();
})();
