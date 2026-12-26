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
            '<h5>Payment source *</h5>' +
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
