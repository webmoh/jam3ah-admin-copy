/* appt-payment-source.js — DEMO PRESENTATION ONLY.

 Owner decision (2026-12-26): the appointment form must say how each student
 pays before the appointment can be saved, and that belongs in ONE section with
 the price: one row per student carrying his own price, his own discount, the
 net he pays, and his own payment source (his balance, or a payment link).
 There is no class-level charge any more — the vendor's single class charge,
 custom amount and Jam3ah discount are hidden on the new-appointment form.

 The vendor modal #apptFormModal is not edited: the block is added when the
 window opens, the Create button stays disabled until every student has a
 source, and the rows travel with the appointment record.

 Remove the one tag that loads this file and the form is the vendor's own again. */
(function () {
 'use strict';

 var CSS = [
 '.jm-ps{margin:6px 0 12px;padding:10px 12px;border:1px solid rgba(155,163,194,.18);border-radius:10px;background:rgba(10,13,26,.35)}',
 '.jm-ps h5{margin:0 0 4px;font-size:.72rem;letter-spacing:.04em;text-transform:uppercase;color:#636D8C;font-weight:600}',
 '.jm-ps .jm-ps-hint{font-size:.74rem;color:#636D8C;margin:0 0 8px}',
 '.jm-ps-row{padding:7px 0;border-top:1px solid rgba(155,163,194,.12)}',
 '.jm-ps-row:first-of-type{border-top:0}',
 '.jm-ps-l1{display:flex;gap:8px;align-items:center;font-size:.8rem;color:#C7CCE0;flex-wrap:wrap}',
 '.jm-ps-l2{display:flex;gap:8px;align-items:center;font-size:.8rem;color:#C7CCE0;flex-wrap:wrap}',
 '.jm-ps-l2{margin-top:5px}',
 '.jm-ps-name{min-width:104px;font-weight:600;color:#F1F3F9}',
 '.jm-ps-lbl{font-size:.72rem;color:#636D8C;min-width:58px}',
 '.jm-ps select,.jm-ps input{background:#151A30;border:1px solid rgba(155,163,194,.2);color:#F1F3F9;border-radius:6px;padding:4px 6px;font-size:.78rem}',
 '.jm-ps input[type=number]{width:74px}',
 '.jm-ps select.jm-ps-src{min-width:210px;max-width:100%}',
 '.jm-ps .jm-net{color:#4ADE80;flex-basis:100%;padding-left:66px}',
 '.jm-ps .jm-ps-amt{color:#9BA3C2;font-size:.74rem;white-space:nowrap;flex-basis:100%;padding-left:66px}',
 '.jm-ps-msg{font-size:.75rem;margin:8px 0 0}',
 '.jm-ps-msg.bad{color:#FBBF24}',
 '.jm-ps-msg.ok{color:#4ADE80}',
 '.jm-ps-locked{opacity:.5 !important;cursor:not-allowed !important}'
 ].join('\n');

 var style = document.createElement('style');
 style.textContent = CSS;
 document.head.appendChild(style);

 var state = { students: [], key: '' };

 function S() { return window.JamAcctNew && window.JamAcctNew.store; }
 function bundles() {
 var s = S();
 return (s && s.bundles) || [{ name: 'Quick support', hours: 2, price: 32 }, { name: 'Focus', hours: 4, price: 62 }, { name: 'Progress', hours: 8, price: 120 }, { name: 'Custom plan', hours: 20, price: 250 }];
 }
 function hoursLeft(name, bundle) {
 var s = S();
 return (s && s.hoursLeft) ? s.hoursLeft(name, bundle) : 0;
 }
 function cleanName(t) {
 if (!t) return '';
 return String(t).split('\n')[0].split(' \u00b7 ')[0].replace(/\s+/g, ' ').trim();
 }
 function studentFromForm() {
 var chip = document.getElementById('apptReqChipText');
 if (chip && chip.offsetParent !== null && cleanName(chip.textContent)) return cleanName(chip.textContent);
 var cust = document.getElementById('apptCustChipText');
 if (cust && cust.offsetParent !== null && cleanName(cust.textContent)) return cleanName(cust.textContent);
 var manual = document.getElementById('apptClientName');
 if (manual && manual.offsetParent !== null && manual.value.trim()) return cleanName(manual.value);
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
 function netOf(s) {
 var off = s.discType === 'KWD' ? Math.min(s.disc || 0, s.price) : (s.price * (s.disc || 0) / 100);
 return r3(s.price - off);
 }
 function r3(n) { return Math.round(n * 1000) / 1000; }

 function build() {
 var host = document.createElement('div');
 host.className = 'jm-ps';
 host.id = 'jmPaySource';
 host.innerHTML =
 '<h5>Price and payment — per student *</h5>' +
 '<p class="jm-ps-hint">Each student on this appointment is charged on his own: his own price, his own discount, and his own way of paying.</p>' +
 '<div id="jmPsRows"></div>' +
 '<p class="jm-ps-msg bad" id="jmPsMsg">Pick how each student pays.</p>';
 return host;
 }

 function srcOptions(host, s) {
 var sel = document.createElement('select');
 sel.className = 'jm-ps-src';
 function add(v, label) { var o = document.createElement('option'); o.value = v; o.textContent = label; sel.appendChild(o); }
 add('', '— choose —');
 bundles().forEach(function (b) {
 var left = s.name ? hoursLeft(s.name, b.name) : 0;
 if (left > 0) add('bal:' + b.name, 'From his balance — ' + b.name + ' (' + left.toFixed(1) + ' h left)');
 });
 bundles().forEach(function (b) {
 add('link:' + b.name, 'Payment link — ' + b.name + ' ' + b.hours + ' h ' + money(b.price));
 });
 add('link:__single', 'Payment link — single hours (' + money(singlePrice(1)) + ' first, ' + money(singlePrice(2) - singlePrice(1)) + ' after)');
 sel.value = s.src || '';
 sel.addEventListener('change', function () {
 s.src = sel.value;
 var parts = sel.value.split(':');
 s.kind = parts[0] || '';
 s.bundle = parts[1] || '';
 var hr = host.querySelector('[data-hours="' + s.idx + '"]');
 if (hr) hr.style.display = s.bundle === '__single' ? '' : 'none';
 var hl = host.querySelector('[data-hourslbl="' + s.idx + '"]');
 if (hl) hl.style.display = s.bundle === '__single' ? '' : 'none';
 paintAmt(host, s);
 setMsg(host);
 lock(host);
 });
 return sel;
 }

 function paintAmt(host, s) {
 var el = host.querySelector('[data-amt="' + s.idx + '"]');
 if (!el) return;
 if (s.kind === 'bal') el.textContent = money(netOf(s)) + ' KWD leaves his ' + s.bundle + ' balance';
 else if (s.bundle === '__single') el.textContent = 'Link for ' + money(singlePrice(s.hours || 1)) + ' KWD';
 else if (s.kind === 'link') {
 var b = bundles().filter(function (x) { return x.name === s.bundle; })[0];
 el.textContent = 'Link for ' + (b ? money(b.price) + ' KWD' : '');
 } else el.textContent = '';
 }

 function rowFor(host, s) {
 var row = document.createElement('div');
 row.className = 'jm-ps-row';

 var l1 = document.createElement('div');
 l1.className = 'jm-ps-l1';
 var nm = document.createElement('span'); nm.className = 'jm-ps-name'; nm.textContent = s.name;
 var pr = document.createElement('input');
 pr.type = 'text'; pr.inputMode = 'decimal'; pr.value = money(s.price);
 pr.title = 'Price';
 pr.style.width = '82px';
 pr.addEventListener('input', function () { var n = parseFloat(pr.value); s.price = isFinite(n) ? n : 0; paintNet(host, s); paintAmt(host, s); });
 pr.addEventListener('blur', function () { pr.value = money(s.price); });
 var dt = document.createElement('select');
 ['%', 'KWD'].forEach(function (x) { var o = document.createElement('option'); o.value = x; o.textContent = x; if (x === s.discType) o.selected = true; dt.appendChild(o); });
 dt.addEventListener('change', function () { s.discType = dt.value; paintNet(host, s); paintAmt(host, s); });
 var dv = document.createElement('input');
 dv.type = 'number'; dv.step = '0.001'; dv.min = '0'; dv.value = s.disc || '';
 dv.title = 'Discount';
 dv.addEventListener('input', function () { s.disc = parseFloat(dv.value) || 0; paintNet(host, s); paintAmt(host, s); });
 var net = document.createElement('span'); net.className = 'jm-net'; net.setAttribute('data-net', String(s.idx));
 l1.appendChild(nm); l1.appendChild(pr); l1.appendChild(dt); l1.appendChild(dv); l1.appendChild(net);

 var l2 = document.createElement('div');
 l2.className = 'jm-ps-l2';
 var lbl = document.createElement('span'); lbl.className = 'jm-ps-lbl'; lbl.textContent = 'How paid';
 var sel = srcOptions(host, s);
 l2.appendChild(lbl); l2.appendChild(sel);
 var hLbl = document.createElement('span'); hLbl.className = 'jm-ps-lbl'; hLbl.textContent = 'Hours';
 hLbl.setAttribute('data-hourslbl', String(s.idx));
 hLbl.style.display = s.bundle === '__single' ? '' : 'none';
 var hr = document.createElement('input');
 hr.type = 'number'; hr.step = '0.5'; hr.min = '0.5'; hr.value = s.hours || 1;
 hr.setAttribute('data-hours', String(s.idx));
 hr.title = 'Hours on the link';
 hr.style.display = s.bundle === '__single' ? '' : 'none';
 hr.addEventListener('input', function () { s.hours = parseFloat(hr.value) || 1; paintAmt(host, s); });
 l2.appendChild(hLbl); l2.appendChild(hr);
 var amt = document.createElement('span'); amt.className = 'jm-ps-amt'; amt.setAttribute('data-amt', String(s.idx));
 l2.appendChild(amt);

 row.appendChild(l1); row.appendChild(l2);
 return row;
 }

 function paintNet(host, s) {
 var el = host.querySelector('[data-net="' + s.idx + '"]');
 if (!el) return;
 var off = s.discType === 'KWD' ? Math.min(s.disc || 0, s.price) : (s.price * (s.disc || 0) / 100);
 el.textContent = money(netOf(s)) + ' KWD' + (off > 0 ? ' (−' + money(off) + ')' : '');
 }

 function drawPrices(host) {
 var box = host.querySelector('#jmPsRows');
 if (!box) return;
 var names = studentsNow();
 if (!names.length) {
 box.innerHTML = '<p class="jm-ps-hint">Pick the student first.</p>';
 state.students = []; state.key = ''; return;
 }
 var key = names.join('|');
 var base = singlePrice(hoursNow());
 if (key !== state.key) {
 var old = state.students || [];
 state.students = names.map(function (n, i) {
 var o = old[i];
 return { idx: i, name: n, price: o && o.price != null ? o.price : base, disc: o ? o.disc : 0, discType: o ? o.discType : '%', src: o ? o.src : '', kind: o ? o.kind : '', bundle: o ? o.bundle : '', hours: o ? o.hours : 1 };
 });
 state.key = key;
 box.innerHTML = '';
 state.students.forEach(function (s) { box.appendChild(rowFor(host, s)); });
 state.students.forEach(function (s) { paintNet(host, s); paintAmt(host, s); });
 } else {
 state.students.forEach(function (s) { s.name = names[s.idx]; paintNet(host, s); });
 }
 }

 function ready() {
 return state.students.length > 0 && state.students.every(function (s) { return s.kind && s.bundle; });
 }

 function setMsg(host) {
 var msg = host.querySelector('#jmPsMsg');
 if (!msg) return;
 if (!state.students.length) { msg.className = 'jm-ps-msg bad'; msg.textContent = 'Pick the student first.'; return; }
 var missing = state.students.filter(function (s) { return !(s.kind && s.bundle); }).map(function (s) { return s.name; });
 if (missing.length) { msg.className = 'jm-ps-msg bad'; msg.textContent = 'Pick how ' + missing.join(' and ') + ' pays.'; return; }
 msg.className = 'jm-ps-msg ok';
 msg.textContent = 'Every student has a way to pay.';
 }

 function lock(host) {
 var btn = document.getElementById('apptFormSubmit');
 if (!btn) return;
 if (!isNewForm()) return; // editing an existing appointment is not blocked
 var ok = ready();
 btn.disabled = !ok;
 btn.title = ok ? '' : 'Pick how each student pays';
 btn.style.opacity = ok ? '' : '.5';
 btn.style.cursor = ok ? '' : 'not-allowed';
 }

 function guardSubmit(host) {
 var btn = document.getElementById('apptFormSubmit');
 if (!btn || btn.__jmPsGuard) return;
 btn.__jmPsGuard = true;
 btn.addEventListener('click', function (e) {
 if (!ready() && isNewForm()) {
 e.preventDefault();
 e.stopImmediatePropagation();
 var msg = host.querySelector('#jmPsMsg');
 if (msg) { msg.className = 'jm-ps-msg bad'; msg.textContent = 'Pick how each student pays.'; }
 host.scrollIntoView({ block: 'center' });
 }
 }, true);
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
 state = { students: [], key: '' };
 return;
 }
 if (!host) {
 host = build();
 var err = document.getElementById('apptFormError');
 if (err && err.parentNode === body) body.insertBefore(host, err);
 else body.appendChild(host);
 guardSubmit(host);
 }
 if (isNewForm()) {
 ['apptQuoteLine', 'apptChargeToggle', 'apptCustomWrap', 'apptDiscountWrap'].forEach(function (id) {
 var el = document.getElementById(id);
 if (el && el.style.display !== 'none') el.style.display = 'none';
 });
 }
 var payField = document.getElementById('apptPayField');
 if (payField && host.parentNode !== payField) {
 var anchorEl = document.getElementById('apptCustomWrap') || document.getElementById('apptChargeToggle');
 if (anchorEl && anchorEl.parentNode === payField) payField.insertBefore(host, anchorEl);
 else payField.appendChild(host);
 }
 drawPrices(host);
 setMsg(host);
 lock(host);
 var sb = document.getElementById('apptFormSubmit');
 if (sb) {
 var locked = !ready() && isNewForm();
 sb.classList.toggle('jm-ps-locked', locked);
 sb.title = locked ? 'Pick how each student pays' : '';
 }
 }

 // The rows travel with the appointment the panel creates.
 var realFetch = window.fetch ? window.fetch.bind(window) : null;
 if (realFetch) {
 window.fetch = function (input, init) {
 try {
 var url = typeof input === 'string' ? input : (input && input.url) || '';
 var method = (init && init.method ? String(init.method) : 'GET').toUpperCase();
 if (/\/api\/appointments(\?|$)/.test(url) && method === 'POST' && init && typeof init.body === 'string' && state.students.length) {
 var b = JSON.parse(init.body);
 b.payment_students = state.students.map(function (s) {
 var link = s.kind === 'link';
 var amount = link ? (s.bundle === '__single' ? singlePrice(s.hours || 1) : ((bundles().filter(function (x) { return x.name === s.bundle; })[0] || {}).price || 0)) : netOf(s);
 return { name: s.name, price: s.price, discount: s.disc || 0, discount_type: s.discType, net: netOf(s), payment_source: s.kind, payment_bundle: s.bundle, payment_hours: link && s.bundle === '__single' ? (s.hours || 1) : null, payment_amount: r3(amount) };
 });
 b.payment_total = r3(state.students.reduce(function (t, s) { return t + netOf(s); }, 0));
 b.payment_source = state.students.every(function (s) { return s.kind === 'balance'; }) ? 'balance' : 'per_student';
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
 window.__jmPsPending = setTimeout(function () { window.__jmPsPending = null; paint(); }, 150);
 }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style'] });
 }

 if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
 else start();
})();
