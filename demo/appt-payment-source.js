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
 '.jm-ps-l3{display:flex;gap:8px;align-items:center;font-size:.78rem;color:#C7CCE0;margin-top:5px;padding-left:66px;flex-wrap:wrap}',
 '.jm-ps-l3 input[type=text]{min-width:170px}',
 '.jm-ps-l3 input[type=file]{font-size:.72rem;max-width:210px}',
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
 '<p class="jm-ps-hint">Each student on this appointment is charged on his own: his own price, his own discount, and his own way of paying — from his balance, a payment link, cash or bank, Deema or Wamd.</p>' +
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
 add('cash', 'Collected in cash');
 add('bank', 'Collected in bank');
 add('deema', 'Paid by Deema');
 add('wamd', 'Paid by Wamd');
 sel.value = s.src || '';
 sel.addEventListener('change', function () {
 s.src = sel.value;
 var parts = sel.value.split(':');
 s.kind = parts[0] || '';
 s.bundle = parts[1] || '';
 syncRow(host, s);
 paintAmt(host, s);
 setMsg(host);
 syncVendorMoney();
 lock(host);
 });
 return sel;
 }

 function paintAmt(host, s) {
 var el = host.querySelector('[data-amt="' + s.idx + '"]');
 if (!el) return;
 if (s.kind === 'bal') el.textContent = money(netOf(s)) + ' KWD leaves his ' + s.bundle + ' balance';
 else if (s.kind === 'cash' || s.kind === 'bank') el.textContent = money(netOf(s)) + ' KWD collected in ' + s.kind;
 else if (s.kind === 'deema') el.textContent = money(netOf(s)) + ' KWD paid by Deema';
 else if (s.kind === 'wamd') el.textContent = money(netOf(s)) + ' KWD paid by Wamd';
 else if (s.bundle === '__single') el.textContent = 'Link for ' + money(singlePrice(s.hours || 1)) + ' KWD';
 else if (s.kind === 'link') {
 var b = bundles().filter(function (x) { return x.name === s.bundle; })[0];
 el.textContent = 'Link for ' + (b ? money(b.price) + ' KWD' : '');
 } else el.textContent = '';
 }

 function syncRow(host, s) {
 var single = s.bundle === '__single';
 var hr = host.querySelector('[data-hours="' + s.idx + '"]');
 if (hr) hr.style.display = single ? '' : 'none';
 var hl = host.querySelector('[data-hourslbl="' + s.idx + '"]');
 if (hl) hl.style.display = single ? '' : 'none';
 var l3 = host.querySelector('[data-l3="' + s.idx + '"]');
 var needRef = s.kind === 'deema' || s.kind === 'wamd';
 var needProof = s.kind === 'cash' || s.kind === 'bank';
 if (l3) l3.style.display = (needRef || needProof) ? 'flex' : 'none';
 var rb = host.querySelector('[data-refwrap="' + s.idx + '"]');
 if (rb) rb.style.display = needRef ? 'flex' : 'none';
 var rl = host.querySelector('[data-reflbl="' + s.idx + '"]');
 if (rl) rl.textContent = s.kind === 'wamd' ? 'Wamd reference' : 'Deema order number *';
 var pb = host.querySelector('[data-proofwrap="' + s.idx + '"]');
 if (pb) pb.style.display = needProof ? 'flex' : 'none';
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

 var l3 = document.createElement('div');
 l3.className = 'jm-ps-l3';
 l3.setAttribute('data-l3', String(s.idx));
 l3.style.display = 'none';
 var refWrap = document.createElement('span');
 refWrap.style.cssText = 'display:none;gap:6px;align-items:center';
 refWrap.setAttribute('data-refwrap', String(s.idx));
 var rl = document.createElement('span'); rl.className = 'jm-ps-lbl'; rl.setAttribute('data-reflbl', String(s.idx)); rl.textContent = 'Deema order number *';
 var ri = document.createElement('input');
 ri.type = 'text'; ri.placeholder = 'e.g. DM-104822'; ri.value = s.ref || '';
 ri.addEventListener('input', function () { s.ref = ri.value.trim(); setMsg(host); lock(host); });
 refWrap.appendChild(rl); refWrap.appendChild(ri);
 var proofWrap = document.createElement('span');
 proofWrap.style.cssText = 'display:none;gap:6px;align-items:center';
 proofWrap.setAttribute('data-proofwrap', String(s.idx));
 var pl = document.createElement('span'); pl.className = 'jm-ps-lbl'; pl.textContent = 'Proof';
 var pi = document.createElement('input');
 pi.type = 'file'; pi.accept = '.pdf,.jpg,.jpeg,.png,.webp';
 pi.addEventListener('change', function () { s.proof = !!(pi.files && pi.files.length); paintAmt(host, s); });
 proofWrap.appendChild(pl); proofWrap.appendChild(pi);
 l3.appendChild(refWrap); l3.appendChild(proofWrap);

 row.appendChild(l1); row.appendChild(l2); row.appendChild(l3);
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
 return { idx: i, name: n, price: o && o.price != null ? o.price : base, disc: o ? o.disc : 0, discType: o ? o.discType : '%', src: o ? o.src : '', kind: o ? o.kind : '', bundle: o ? o.bundle : '', hours: o ? o.hours : 1, ref: o ? o.ref : '', proof: o ? o.proof : false };
 });
 state.key = key;
 box.innerHTML = '';
 state.students.forEach(function (s) { box.appendChild(rowFor(host, s)); });
 state.students.forEach(function (s) { paintNet(host, s); paintAmt(host, s); syncRow(host, s); });
 } else {
 state.students.forEach(function (s) { s.name = names[s.idx]; paintNet(host, s); });
 }
 }

 var MANUAL = ['cash', 'bank', 'deema', 'wamd'];
 function ready() {
 return state.students.length > 0 && state.students.every(function (s) {
 if (!s.kind) return false;
 if (s.kind === 'deema') return !!s.ref;
 if (MANUAL.indexOf(s.kind) > -1) return true;
 return !!s.bundle;
 });
 }

 // The vendor keeps its own "Received into" (Cash/Bank) on the create form. It is
 // hidden — the panel is the ONE place the money is chosen — and this keeps the
 // vendor's value in step with the rows, so Create is never refused for a field
 // nobody can see. The books never read this: 1010 / 1020 / 1120 come from the row.
 function vendorWord(kind) {
 if (kind === 'cash') return 'cash';
 if (kind === 'bank' || kind === 'wamd' || kind === 'deema') return 'bank';
 return '';
 }
 function syncVendorMoney() {
 var el = document.getElementById('apptMoneyAcct');
 if (!el) return;
 var st = state.students || [];
 var kind = '';
 for (var i = 0; i < st.length; i++) {
 var w = vendorWord(st[i].kind);
 if (w) { kind = w; break; }
 }
 el.dataset.value = kind;
 [].forEach.call(el.querySelectorAll('[data-moneyacct]'), function (b) {
 var on = !!kind && b.dataset.moneyacct === kind;
 b.classList.toggle('active', on);
 b.setAttribute('aria-pressed', on ? 'true' : 'false');
 });
 }

 function setMsg(host) {
 var msg = host.querySelector('#jmPsMsg');
 if (!msg) return;
 if (!state.students.length) { msg.className = 'jm-ps-msg bad'; msg.textContent = 'Pick the student first.'; return; }
 var noSrc = [], noRef = [];
 state.students.forEach(function (s) {
 if (!s.kind || (MANUAL.indexOf(s.kind) === -1 && !s.bundle)) { noSrc.push(s.name); return; }
 if (s.kind === 'deema' && !s.ref) noRef.push(s.name + ' needs the Deema order number');

 });
 if (noSrc.length) { msg.className = 'jm-ps-msg bad'; msg.textContent = 'Pick how ' + noSrc.join(' and ') + ' pays.'; return; }
 if (noRef.length) { msg.className = 'jm-ps-msg bad'; msg.textContent = noRef.join(', ') + '.'; return; }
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
 ['apptQuoteLine', 'apptChargeToggle', 'apptCustomWrap', 'apptDiscountWrap', 'apptBalanceChip', 'apptGrantField', 'apptCollectToggle', 'apptCreditBox', 'apptLinkOpts', 'apptWhoPaysField', 'apptSplitCheck', 'apptSplitWrap', 'apptDeemaWrap', 'apptProofWrap', 'apptMoneyAcctField'].forEach(function (id) {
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
 syncVendorMoney();
 lock(host);
 var sb = document.getElementById('apptFormSubmit');
 if (sb) {
 var locked = !ready() && isNewForm();
 sb.classList.toggle('jm-ps-locked', locked);
 sb.title = locked ? 'Pick how each student pays' : '';
 }
 }

 // The rows travel with the appointment the panel creates.
 // The vendor's create is MULTIPART (FormData), not JSON — so the rows ride as
 // three extra form fields, and the class is written only after the server
 // accepted the booking.
 var realFetch = window.fetch ? window.fetch.bind(window) : null;

 function pad2(n) { return (n < 10 ? '0' : '') + n; }
 // Kuwait wall time (the panel's own KwTime): the class must show the same clock
 // the booking form shows, whatever the browser's zone is.
 function kwParts(iso) {
 var ms = iso ? new Date(iso).getTime() : Date.now();
 if (isNaN(ms)) ms = Date.now();
 if (window.KwTime && window.KwTime.toInput) {
 var v = window.KwTime.toInput(ms);
 if (v) return { date: v.slice(0, 10), time: v.slice(11, 16) };
 }
 var d = new Date(ms + 180 * 60000);
 return { date: d.toISOString().slice(0, 10), time: d.toISOString().slice(11, 16) };
 }
 function storeTeacher(name) {
 var S2 = window.JamAcctNew && window.JamAcctNew.store;
 var list = (S2 && S2.teachers) || [];
 var want = String(name || '').split(' \u2014 ')[0].split(' - ')[0].replace(/\s+/g, ' ').trim();
 var hit = list.filter(function (t) { return t.name.toLowerCase() === want.toLowerCase(); })[0];
 if (!hit) hit = list.filter(function (t) { return want && t.name.toLowerCase().indexOf(want.toLowerCase()) === 0; })[0];
 return hit || list[0] || { id: 't1', name: 'Teacher One' };
 }
 function teacherPick() {
 var t = document.getElementById('apptTeacher');
 var raw = (t && t.selectedIndex > -1) ? cleanName(t.options[t.selectedIndex].textContent) : 'Teacher One';
 return { id: t ? t.value : '', name: raw || 'Teacher One' };
 }
 function rowsNow() {
 drawPrices(document.getElementById('jmPaySource'));
 return (state.students || []).map(function (s) {
 var link = s.kind === 'link';
 var amount = link ? (s.bundle === '__single' ? singlePrice(s.hours || 1) : ((bundles().filter(function (x) { return x.name === s.bundle; })[0] || {}).price || 0)) : netOf(s);
 return { name: s.name, price: s.price, discount: s.disc || 0, discount_type: s.discType, net: netOf(s),
 payment_source: s.kind, payment_bundle: s.bundle || null,
 payment_hours: link && s.bundle === '__single' ? (s.hours || 1) : null,
 payment_amount: r3(amount), payment_ref: s.ref || null, payment_proof: !!s.proof };
 });
 }

 if (realFetch) {
 window.fetch = function (input, init) {
 var url = typeof input === 'string' ? input : (input && input.url) || '';
 var method = (init && init.method ? String(init.method) : 'GET').toUpperCase();
 var isCreate = /\/api\/appointments(\?|$)/.test(url) && method === 'POST';
 if (isCreate) {
 window.__jmLastAppt = null;
 try {
 var rows = rowsNow();
 if (rows.length) {
 var total = r3(rows.reduce(function (t, s) { return t + s.net; }, 0));
 var srcMode = rows.every(function (s) { return s.payment_source === 'balance'; }) ? 'balance' : 'per_student';
 var meta = { rows: rows, total: total, source: srcMode };
 if (init && typeof FormData !== 'undefined' && init.body instanceof FormData) {
 init.body.append('payment_students', JSON.stringify(rows));
 init.body.append('payment_total', String(total));
 init.body.append('payment_source', srcMode);
 meta.starts_at = init.body.get('starts_at');
 meta.duration_min = init.body.get('duration_min');
 } else if (init && typeof init.body === 'string') {
 var b = JSON.parse(init.body);
 b.payment_students = rows; b.payment_total = total; b.payment_source = srcMode;
 init = Object.assign({}, init, { body: JSON.stringify(b) });
 meta.starts_at = b.starts_at; meta.duration_min = b.duration_min;
 } else { meta = null; }
 if (meta) { var tp = teacherPick(); meta.teacher_id = tp.id; meta.teacher_name = tp.name; window.__jmLastAppt = meta; }
 }
 } catch (e) { if (window.console) console.error('[jm] payment rows attach failed', e); }
 }
 var out = realFetch(input, init);
 // Owner (2026-12-26): the appointment the panel just created IS a class — it goes
 // into Lectures at once, and money that arrived by cash, bank, Deema or Wamd is
 // booked where it landed. A balance or a link books nothing here.
 try {
 if (isCreate && window.__jmLastAppt) {
 var meta2 = window.__jmLastAppt; window.__jmLastAppt = null;
 out.then(function (res) {
 if (!res || !res.ok) return;
 try {
 var S2 = window.JamAcctNew && window.JamAcctNew.store;
 if (!S2) return;
 var st = meta2.rows || [];
 if (!st.length) return;
 var first = st[0] || {};
 var when = kwParts(meta2.starts_at);
 var hours = meta2.duration_min ? r2(Number(meta2.duration_min) / 60) : 1;
 var n = 3000;
 (S2.lectures || []).forEach(function (x) { var v = Number(x && x.n) || 0; if (v > n) n = v; });
 n = n + 1;
 var tt = storeTeacher(meta2.teacher_name);
 var lec = { n: n, student: first.name || 'Student', teacher: tt.name, tid: tt.id,
 date: when.date, time: when.time, g: st.length || 1, hours: hours,
 status: 'Scheduled', pay: 'Unpaid', disc: 0, bundle: first.payment_bundle || null,
 students: st.map(function (s) { return { name: s.name, price: s.price, disc: s.discount || 0, discType: s.discount_type || '%' }; }),
 rec: { teacher: null, student: null, ignore: false } };
 lec.price = S2.priceFor(lec);
 var tb2 = S2.teacherBasis(lec.tid, lec.hours, lec.bundle);
 lec.tamt = tb2.rate == null ? null : r3(tb2.rate * lec.hours);
 lec.basis = tb2.text;
 S2.lectures.push(lec);
 st.forEach(function (s) {
 var kind = s.payment_source, amt = s.net || s.payment_amount || 0;
 if (!(amt > 0)) return;
 if (kind === 'cash' || kind === 'bank' || kind === 'deema' || kind === 'wamd') {
 var where = kind === 'deema' ? '1120 Deema (uncleared)' : '1020 Bank';
 if (kind === 'cash') where = '1010 Cash';
 var lines = [{ acct: where, dr: amt }, { acct: '2100 Student credit balances', cr: amt }];
 if (kind === 'wamd') {
 var f = S2.fee('Wamd', 'Every payment', amt);
 if (f > 0) lines = [{ acct: '1020 Bank', dr: r3(amt - f) }, { acct: '5200 Payment gateway fees', dr: f }, { acct: '2100 Student credit balances', cr: amt }];
 }
 S2.postOp('topup', { type: 'lecture', ref: n, label: 'Appointment #' + n }, S2.TODAY,
 'Collected at booking — ' + s.name + ' — class #' + n + ' (' + kind + ')', lines);
 if (s.payment_ref) lec['pay' + kind] = s.payment_ref;
 }
 });
 S2.log('Class added from Appointments', 'Class #' + n + ' · ' + lec.student, 'Lectures #' + n);
 S2.emit();
 // The booking landed, so the vendor's catch-all note is not true: the demo API
 // answers with the bare record, the panel reads `data.appointment.id` and throws
 // after the appointment was already created.
 setTimeout(function () {
 var fe = document.getElementById('apptFormError');
 if (fe && /Failed to save appointment/i.test(fe.textContent || '')) fe.textContent = '';
 }, 400);
 } catch (e) { if (window.console) console.error('[jm] appointment → class failed', e); }
 }).catch(function () {});
 }
 } catch (e) {}
 return out;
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

