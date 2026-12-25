/* ═══════════════════════════════════════════════════════════════════════════
   paylockspanel.js — Accounting → Payment methods (Run 72, lane B, plan B4).

   The owner's switches for the ONLINE payment page: KNET, Credit card and Deema,
   each On or Off. Off removes that method's button from the payment page — on
   every unpaid link, including links already sent; a payment already started
   still finishes (D5: the return handler, the confirmation and the poller never
   read the switches). The server is the only judge (paylocks.js +
   routes/form.js): this page shows what GET /api/payment-methods says and asks
   PUT /api/payment-methods to change ONE method at a time (D8 — two people
   switching different methods at the same moment both stick).

   ── WHAT A SWITCH CAN AND CANNOT DO (D3) ──
   A switch can only REMOVE a method. The form service's own setting
   (PAYZAH_METHODS / the Deema keys) is the upper bound: a method that server does
   not offer stays off the page whatever its switch says — the row then says
   "Not offered by the payment page right now (server setting)", so a switch left
   On is explained rather than looking broken. `offered: null` means the payment
   page has not reported its setting yet (it does at its next restart).

   ── THE CONFIRMS (turning ON never asks) ──
   • normal — the method goes off the page, including on links already sent.
   • the LAST way to pay — every method a student could still see would be off:
     the page then shows "Payment is temporarily unavailable" and a WhatsApp button.
   • reviewer A3 — the last KNET/card method off while Deema stays on: Deema only
     takes amounts inside its range, so every link outside it (a 30-minute class is
     8.500 KWD) becomes unpayable although not every method is off. The confirm
     says so, and an amber line stays on the page while that is the state.

   ── WHO CALLS IN ──
   admin.js owns the Accounting sub-tabs: 'paylocks' is appended at the END of
   ACCT_TAB_ORDER (gated on payments OR accounting), admin.html carries the
   container #acct-paylocks > #payLocksRoot and this script, and loadAcctSubtab
   makes ONE call — `window.JamPayLocks && window.JamPayLocks.show()`. Everything
   else lives here (the acctsettings.js shape). Times are Kuwait time through
   window.KwTime (Run 68).

   ── XSS ──
   Every server string (labels, names, errors) reaches innerHTML through esc().

   The PURE layer has no DOM and is exported to Node for
   student-app/tests/run72-panel.test.js.
   ═══════════════════════════════════════════════════════════════════════════ */
(function (root) {
    'use strict';

    // ═══════════════════════════ the pure layer ═══════════════════════════
    const METHOD_IDS = ['knet', 'card', 'deema'];
    const FALLBACK_LABEL = { knet: 'KNET', card: 'Credit card', deema: 'Deema' };
    // The methods the PAYZAH gateway carries (Deema is its own gateway).
    const PAYZAH_IDS = ['knet', 'card'];
    const UNAVAILABLE = '“Payment is temporarily unavailable”';
    const COPY = {
        title: 'Online payment methods',
        lead: 'Turn a method off to stop students paying with it on the payment page — on every unpaid link, including links already sent. A payment already started still finishes.',
        // R24: the switches govern the ONLINE page only — say so beside the lead.
        manual: 'Payments recorded by hand — cash, Deema at the office, Wamd — are not affected.',
        offeredYes: 'Offered by the payment page',
        offeredNo: 'Not offered by the payment page right now (server setting)',
        offeredUnknown: 'Unknown until the payment page restarts',
        allOff: 'Students cannot pay online right now.',
        broken: 'The saved setting could not be read — every method counts as On. Save any switch to repair it.',
        loadFail: 'Could not load the payment methods.',
        saveFail: 'The change could not be saved.',
        neverChanged: 'No switch has been changed yet.',
        noHistory: 'No changes yet.',
        historyTitle: 'History',
        confirmOff: 'Turn it off',
        confirmKeep: 'Keep it on',
    };

    function esc(s) {
        if (s == null) return '';
        return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    }
    // '1000.000' → '1,000.000' (integer fils, thousands) — the server's own figure.
    function fmtKwd(v) {
        if (v === null || v === undefined || v === '' || isNaN(Number(v))) return '';
        const f = Math.round(Number(v) * 1000);
        const abs = Math.abs(f);
        const whole = String(Math.floor(abs / 1000)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
        return (f < 0 ? '−' : '') + whole + '.' + String(abs % 1000).padStart(3, '0');
    }
    // The server's methods, in the server's order; an unknown id is shown too
    // (with its own label) rather than dropped.
    function methodsOf(state) {
        const list = state && Array.isArray(state.methods) ? state.methods : [];
        return list.filter(m => m && typeof m.id === 'string');
    }
    function labelOf(m) { return (m && (m.label || FALLBACK_LABEL[m.id] || m.id)) || ''; }
    function findMethod(state, id) { return methodsOf(state).find(m => m.id === id) || null; }
    // Could a student still see this method on the page? Off = no; not offered by
    // the server = no; offered UNKNOWN counts as yes (the server's all_off rule).
    function liveOn(m) { return !!m && m.locked !== true && m.offered !== false; }
    // The state as it would be after switching `method` to `locked` (null = as is).
    function methodsAfter(state, method, locked) {
        return methodsOf(state).map(m => (method && m.id === method ? Object.assign({}, m, { locked: locked === true }) : m));
    }
    // Every method a student could see would be off (= the server's `all_off`).
    function allOffAfter(state, method, locked) {
        return methodsAfter(state, method, locked).every(m => !liveOn(m));
    }
    // Deema is the only way left (A3): no KNET/card method live, Deema live.
    function deemaOnlyAfter(state, method, locked) {
        const after = methodsAfter(state, method, locked);
        const payzahLive = after.some(m => PAYZAH_IDS.indexOf(m.id) >= 0 && liveOn(m));
        const deema = after.find(m => m.id === 'deema');
        return !payzahLive && liveOn(deema);
    }
    function rangeOf(state) { const d = findMethod(state, 'deema'); return (d && d.range) || null; }
    // "under 10.000 KWD (or over 1,000.000 KWD)" — from the payment page's own record (A3c).
    function rangeWords(range) {
        const lo = range && fmtKwd(range.min_kwd);
        const hi = range && fmtKwd(range.max_kwd);
        if (lo && hi) return `under ${lo} KWD (or over ${hi} KWD)`;
        if (lo) return `under ${lo} KWD`;
        if (hi) return `over ${hi} KWD`;
        return 'outside the amounts Deema accepts';
    }
    function rangeText(range) {
        const lo = range && fmtKwd(range.min_kwd);
        const hi = range && fmtKwd(range.max_kwd);
        return lo && hi ? `Only for amounts from ${lo} to ${hi} KWD` : '';
    }
    function offeredLine(m) {
        if (m && m.offered === true) return { kind: 'yes', text: COPY.offeredYes };
        if (m && m.offered === false) return { kind: 'no', text: COPY.offeredNo };
        return { kind: 'unknown', text: COPY.offeredUnknown };
    }
    // One row per method, as the page draws it.
    function rowsOf(state) {
        return methodsOf(state).map(m => {
            const on = m.locked !== true;
            const off = offeredLine(m);
            return {
                id: m.id,
                label: labelOf(m),
                on,
                stateWord: on ? 'On' : 'Off',
                offeredKind: off.kind,
                offeredText: off.text,
                rangeText: m.id === 'deema' ? rangeText(m.range) : '',
            };
        });
    }
    // The question asked BEFORE a switch goes off — null when no question is due
    // (turning ON never asks; nor does a method that is already off).
    function confirmText(state, method, locked) {
        if (locked !== true) return null;
        const m = findMethod(state, method);
        if (!m || m.locked === true) return null;
        const label = labelOf(m);
        // Verifier F1: the danger sentence only when THIS switch takes the last live method away.
        if (liveOn(m) && allOffAfter(state, method, true)) {
            return `Turn off ${label}? It is the last way to pay online that is still on. Students will see ${UNAVAILABLE} and a WhatsApp button instead of any payment button — including on links already sent.`;
        }
        // Checker LOW-1: a method the payment page does not offer is not on any student's page now.
        if (m.offered === false) {
            return `Turn off ${label}? The payment page does not offer it at the moment, so students see no change. It stays off if it is offered later.`;
        }
        let t = `Turn off ${label}? Students will no longer see it on the payment page — including on links already sent. A payment already started still finishes.`;
        // A3 (a): this switch is the one that leaves Deema alone on the page.
        if (PAYZAH_IDS.indexOf(method) >= 0 && deemaOnlyAfter(state, method, true) && !deemaOnlyAfter(state, null, null)) {
            t += ` Links ${rangeWords(rangeOf(state))} will show ${UNAVAILABLE}.`;
        }
        return t;
    }
    // The confirm that warns of a page with no payment button at all is red.
    function confirmIsDanger(state, method) { const m = findMethod(state, method); return liveOn(m) && allOffAfter(state, method, true); }
    // A3 (b): the amber line while Deema is the only method a student can see.
    function amberText(state) {
        if (!state || state.all_off === true || !deemaOnlyAfter(state, null, null)) return '';
        return `Only Deema is on: links ${rangeWords(rangeOf(state))} show ${UNAVAILABLE} and a WhatsApp button.`;
    }
    function lastChangedText(state, fmt) {
        if (!state || !state.updated_at) return COPY.neverChanged;
        return `Last changed by ${state.updated_by_name || 'someone'} · ${fmt(state.updated_at)}`;
    }
    function historyLines(state, fmt) {
        const list = state && Array.isArray(state.history) ? state.history.slice(0, 50) : [];
        return list.map(h => {
            const m = findMethod(state, h.method);
            const label = m ? labelOf(m) : (FALLBACK_LABEL[h.method] || h.method || '');
            return `${label} turned ${h.locked ? 'off' : 'on'} by ${h.by_name || 'someone'} · ${fmt(h.at)}`;
        });
    }

    // ── the page (strings only; every server string through esc) ──
    function rowHtml(row, model) {
        const busy = !!(model.busy && model.busy[row.id]);
        const pending = model.pending && Object.prototype.hasOwnProperty.call(model.pending, row.id) ? model.pending[row.id] : null;
        const on = pending === null ? row.on : pending !== true;   // a save on its way shows its target
        const confirming = model.confirming === row.id ? (model.confirmText || '') : '';
        const err = (model.errors && model.errors[row.id]) || '';
        const labelId = 'plk-label-' + row.id;
        return `<div class="paylocks-row${on ? '' : ' is-off'}" data-method="${esc(row.id)}">
            <div class="paylocks-main">
                <div class="paylocks-text">
                    <div class="paylocks-label" id="${esc(labelId)}">${esc(row.label)}</div>
                    <div class="paylocks-sub${row.offeredKind === 'yes' ? '' : ' paylocks-sub-muted'}">${esc(row.offeredText)}</div>
                    ${row.rangeText ? `<div class="paylocks-sub">${esc(row.rangeText)}</div>` : ''}
                </div>
                <div class="paylocks-control">
                    <span class="paylocks-state" aria-hidden="true">${on ? 'On' : 'Off'}</span>
                    <button type="button" class="notifprefs-switch paylocks-switch" role="switch" aria-checked="${on ? 'true' : 'false'}"
                        aria-labelledby="${esc(labelId)}" data-pl-method="${esc(row.id)}"${busy || confirming ? ' disabled' : ''}><span class="notifprefs-knob" aria-hidden="true"></span></button>
                </div>
            </div>
            ${confirming ? `<div class="paylocks-confirm${model.confirmDanger ? ' paylocks-confirm-danger' : ''}" role="alertdialog" aria-label="${esc('Turn off ' + row.label)}">
                <p>${esc(confirming)}</p>
                <div class="paylocks-confirm-actions">
                    <button type="button" class="action-btn delete-btn" data-pl-act="confirm" data-pl-method="${esc(row.id)}">${esc(COPY.confirmOff)}</button>
                    <button type="button" class="action-btn" data-pl-act="cancel">${esc(COPY.confirmKeep)}</button>
                </div></div>` : ''}
            ${err ? `<p class="ledger-error paylocks-error" role="alert">${esc(err)}</p>` : ''}
        </div>`;
    }
    function pageHtml(model, fmt) {
        if (model.error) return `<section class="ledger-sec-body paylocks-page"><p class="ledger-error">${esc(model.error)}</p></section>`;
        if (!model.data) return '<div class="loading-state ledger-loading"><div class="loading-spinner"></div><p>Loading the payment methods…</p></div>';
        const st = model.data;
        const amber = amberText(st);
        const hist = historyLines(st, fmt);
        return `<section class="ledger-sec-body paylocks-page">
            <div class="ledger-card paylocks-intro"><h3 class="ledger-h3">${esc(COPY.title)}</h3>
                <p>${esc(COPY.lead)}</p>
                <p class="paylocks-meta">${esc(COPY.manual)}</p>
                ${st.all_off === true ? `<p class="paylocks-alert paylocks-alert-red" role="alert">${esc(COPY.allOff)}</p>` : ''}
                ${st.broken === true ? `<p class="paylocks-alert paylocks-alert-red" role="alert">${esc(COPY.broken)}</p>` : ''}
                ${amber ? `<p class="paylocks-alert paylocks-alert-amber" role="status">${esc(amber)}</p>` : ''}
            </div>
            <div class="paylocks-list">${rowsOf(st).map(r => rowHtml(r, model)).join('')}</div>
            <p class="paylocks-meta">${esc(lastChangedText(st, fmt))}</p>
            ${st.env_recorded_at ? `<p class="paylocks-meta">What the payment page offers, as it last reported · ${esc(fmt(st.env_recorded_at))}</p>` : ''}
            <h3 class="ledger-h3 paylocks-history-title">${esc(COPY.historyTitle)}</h3>
            ${hist.length ? `<ul class="paylocks-history">${hist.map(h => `<li>${esc(h)}</li>`).join('')}</ul>` : `<p class="ledger-muted">${esc(COPY.noHistory)}</p>`}
        </section>`;
    }

    const PURE = {
        METHOD_IDS, PAYZAH_IDS, COPY, esc, fmtKwd, methodsOf, labelOf, liveOn, rowsOf, offeredLine, rangeText, rangeWords,
        confirmText, confirmIsDanger, allOffAfter, deemaOnlyAfter, amberText, lastChangedText, historyLines, rowHtml, pageHtml,
    };
    if (typeof module !== 'undefined' && module.exports && typeof window === 'undefined') { module.exports = PURE; return; }

    // ══════════════════════════════ the DOM layer ══════════════════════════════
    const window_ = root;
    const document_ = root.document;
    if (!document_ || window_.JamPayLocks) return;
    const $ = (id) => document_.getElementById(id);
    const model = { data: null, error: null, busy: {}, pending: {}, errors: {}, confirming: null, confirmText: '', confirmDanger: false };
    let wired = null;
    let loadGen = 0;

    function fmt(iso) {
        const K = window_.KwTime;
        if (!iso) return '';
        return K && typeof K.fmt === 'function'
            ? K.fmt(iso, { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
            : String(iso);
    }
    function gotoLogin() {
        const here = window_.location.pathname + window_.location.search;
        const next = here && here !== '/' ? '?next=' + encodeURIComponent(here) : '';
        window_.location.href = '/login' + next;
    }
    async function call(method, url, body) {
        const opts = { method, headers: {} };
        if (body !== undefined) { opts.headers['Content-Type'] = 'application/json'; opts.body = JSON.stringify(body); }
        const res = await fetch(url, opts);
        if (res.status === 401) { gotoLogin(); throw new Error('unauthorized'); }
        let json = null;
        try { json = await res.json(); } catch (_) { /* not JSON */ }
        return { ok: res.ok, status: res.status, json };
    }
    const errOf = (r, fallback) => (r && r.json && r.json.error) || fallback;
    function toast(message, kind) {
        const host = $('toastHost');
        if (!host) return;
        const el = document_.createElement('div');
        el.className = 'toast' + (kind ? ' toast-' + kind : '');
        el.textContent = message;
        el.addEventListener('click', () => el.remove());
        host.appendChild(el);
        while (host.children.length > 3) host.removeChild(host.firstChild);
        window_.requestAnimationFrame(() => el.classList.add('show'));
        setTimeout(() => { el.classList.remove('show'); setTimeout(() => { if (el.parentNode) el.remove(); }, 300); }, 5200);
    }
    // THE innerHTML sink: every caller passes pageHtml's output (esc()'d).
    function paint(el, html) { if (el) el.innerHTML = html; }

    function host() {
        let h = $('payLocksRoot');
        if (!h) {
            const sub = $('acct-paylocks');
            if (!sub) return null;
            h = document_.createElement('div');
            h.className = 'paylocks-root';
            h.id = 'payLocksRoot';
            sub.appendChild(h);
        }
        if (wired !== h) {
            h.addEventListener('click', onClick);
            h.addEventListener('keydown', onKey);
            wired = h;
        }
        return h;
    }
    function render() { const h = host(); if (h) paint(h, pageHtml(model, fmt)); }
    function focusIn(sel) { const h = host(); const el = h && h.querySelector(sel); if (el) { try { el.focus({ preventScroll: true }); } catch (_) { el.focus(); } } }
    const cssq = (v) => (window_.CSS && typeof window_.CSS.escape === 'function' ? window_.CSS.escape(String(v)) : String(v).replace(/[^\w-]/g, ''));
    function focusSwitch(method) { focusIn(`.paylocks-switch[data-pl-method="${cssq(method)}"]`); }

    // A later answer never loses to an earlier one: a PUT's answer is applied only
    // when it is at least as new as what is on screen (two switches flipped quickly
    // can answer out of order — the server holds both changes, D8).
    function newer(next) {
        const cur = model.data && model.data.updated_at;
        const nx = next && next.updated_at;
        return !cur || !nx || String(nx) >= String(cur);
    }
    async function load() {
        const gen = ++loadGen;
        model.error = null;
        if (!model.data) render();
        let r = null;
        try { r = await call('GET', '/api/payment-methods'); } catch (e) { if (e && e.message === 'unauthorized') return; }
        if (gen !== loadGen) return;
        if (!r || !r.ok || !r.json || !Array.isArray(r.json.methods)) {
            model.error = errOf(r, COPY.loadFail);
            model.data = null;
            render();
            return;
        }
        model.data = r.json;
        render();
    }
    async function show() {
        if (!host()) return;
        model.confirming = null;
        model.errors = {};
        await load();
    }

    async function save(method, locked) {
        if (model.busy[method]) return;
        const m = model.data && methodsOf(model.data).find(x => x.id === method);
        const label = m ? labelOf(m) : (FALLBACK_LABEL[method] || method);
        model.busy[method] = true;
        model.pending[method] = locked;
        model.errors[method] = '';
        model.confirming = null;
        render();
        let r = null;
        try { r = await call('PUT', '/api/payment-methods', { method, locked }); } catch (e) { if (e && e.message === 'unauthorized') return; }
        model.busy[method] = false;
        delete model.pending[method];
        if (!r || !r.ok || !r.json || !Array.isArray(r.json.methods)) {
            // The server's own sentence; the switch goes back to what is saved.
            model.errors[method] = errOf(r, COPY.saveFail);
            render();
            focusSwitch(method);
            return;
        }
        loadGen += 1;   // an older GET still on its way must not paint over this answer
        if (newer(r.json)) model.data = r.json;
        render();
        focusSwitch(method);
        toast(locked ? `${label} is off on the payment page.` : `${label} is on again.`);
    }

    function onClick(ev) {
        const act = ev.target.closest('[data-pl-act]');
        if (act) {
            if (act.dataset.plAct === 'cancel') {
                const back = model.confirming;
                model.confirming = null;
                render();
                if (back) focusSwitch(back);
            } else if (act.dataset.plAct === 'confirm') {
                save(act.dataset.plMethod, true);
            }
            return;
        }
        const sw = ev.target.closest('.paylocks-switch');
        if (!sw || sw.disabled || !model.data) return;
        const method = sw.dataset.plMethod;
        const m = methodsOf(model.data).find(x => x.id === method);
        if (!m) return;
        const wantLocked = m.locked !== true;
        if (!wantLocked) { save(method, false); return; }   // turning ON never asks
        const text = confirmText(model.data, method, true);
        if (!text) { save(method, true); return; }
        model.confirming = method;
        model.confirmText = text;
        model.confirmDanger = confirmIsDanger(model.data, method);
        model.errors[method] = '';
        render();
        // The SAFE answer has the focus: Enter keeps the method on.
        focusIn('[data-pl-act="cancel"]');
    }
    function onKey(ev) {
        if (ev.key !== 'Escape' || !model.confirming) return;
        ev.stopPropagation();
        const back = model.confirming;
        model.confirming = null;
        render();
        focusSwitch(back);
    }

    function init() {
        // deferred or not: if admin.js already opened this sub-tab before this file
        // ran, catch up now (the acctsettings.js / ledger.js precedent).
        const sub = $('acct-paylocks');
        const view = $('view-accounting');
        if (sub && sub.classList.contains('active') && view && view.classList.contains('active')) show();
    }
    window_.JamPayLocks = {
        show() { show(); },
        _model: model,
    };
    if (document_.readyState === 'loading') document_.addEventListener('DOMContentLoaded', init); else init();
})(typeof window !== 'undefined' ? window : globalThis);
