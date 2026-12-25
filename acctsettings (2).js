/* ═══════════════════════════════════════════════════════════════════════════
   acctsettings.js — Accounting → Settings (Run 47, E4b): gateway fee rates.

   The owner types what Payzah and Deema charge; there is NO hardcoded rate and
   no row means no fee (plan §2.3, A3 / O5). A rate is never edited or deleted:
   a change is a new row from a date, a mistake is voided with a reason. The
   books book the fee as an expense on every gateway payment from the rate's
   date (R10) and true it up when a settlement is recorded (R14 — Ledger →
   Settlements). Served by /api/ledger/fee-rates (routes/ledger.js, E3), every
   row `accounting` (planning/run47-contract.md §6 rows 8–10, §10.3).

   ── WHO CALLS IN ──
   admin.js owns the Accounting sub-tabs: E4a appends 'acctsettings' at the END
   of ACCT_TAB_ORDER (gated on `accounting`), adds the container
   #acct-acctsettings and this script to admin.html, and makes ONE call —
   `window.JamAcctSettings && window.JamAcctSettings.show()` — from
   loadAcctSubtab (contract §11.8). Everything else lives here. Its styles live
   in ledger.css (already linked by admin.html — a new stylesheet would need an
   admin.html edit that is not this file's to make).

   ── WHAT THE SCREEN SAYS, AND WHY ──
   • The rate IN EFFECT per gateway / method today, from the server's
     `in_effect` (never worked out here): a method-specific rate beats "Any
     method"; with neither, no fee is booked.
   • A rate that starts before the books' start date asks first (amendment A2):
     the books never book a fee on money from before their start — that money's
     fees are in Odoo's figures — so the operator is told so before saving.
   • Every refusal is the server's own sentence, shown verbatim; the few the
     panel checks first use the SAME sentence (contract §10.3).

   ── XSS ──
   Every server string reaches innerHTML through esc().

   The PURE layer has no DOM and is exported to Node for
   student-app/tests/run47-ledgerui.test.js.
   ═══════════════════════════════════════════════════════════════════════════ */
(function (root) {
    'use strict';

    // ═══════════════════════════ the pure layer ═══════════════════════════
    const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    const ORG_TZ = 'Asia/Kuwait';   // = ledger.js / admin.js CAL_ORG_TZ: no endpoint reports ADMIN_TIMEZONE

    function esc(s) {
        if (s == null) return '';
        return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    }
    function isNum(n) { return n !== null && n !== undefined && n !== '' && !isNaN(Number(n)); }
    // ⚠ A TWIN of ledger.js's fmtKwd (integer fils, thousands, a real minus,
    // "—" for nothing). The two files load independently, so neither can borrow
    // the other's; run47-ledgerui.test.js runs both over the same inputs.
    function fmtKwd(n) {
        if (!isNum(n)) return '—';
        const f = Math.round(Number(n) * 1000);
        const abs = Math.abs(f);
        const whole = Math.floor(abs / 1000);
        const frac = String(abs % 1000).padStart(3, '0');
        const w = String(whole).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
        return (f < 0 ? '−' : '') + w + '.' + frac;
    }
    // '2.500' → '2.5', '0' → '0', '12.125' → '12.125' — a percentage as typed.
    function fmtPct(n) {
        if (!isNum(n)) return '—';
        return String(Math.round(Number(n) * 1000) / 1000);
    }
    // '2026-11-01' → '1 November 2026' — read off the string, never through a Date.
    function ymdLong(s) {
        const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s || ''));
        if (!m) return s ? String(s) : '—';
        return `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]} ${m[1]}`;
    }
    function orgYmd(d) {
        try {
            return new Intl.DateTimeFormat('en-CA', { timeZone: ORG_TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d || new Date());
        } catch (_) {
            const x = d || new Date();
            return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
        }
    }
    function tsLabel(iso) {
        if (!iso) return '—';
        const d = new Date(iso);
        if (isNaN(d.getTime())) return String(iso);
        try {
            return new Intl.DateTimeFormat('en-GB', {
                timeZone: ORG_TZ, day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false,
            }).format(d);
        } catch (_) { return d.toISOString(); }
    }

    // ── the vocabulary (= paymethods.GATEWAYS / GATEWAY_LABEL; the methods are
    // the plan's §2.3: Payzah `knet` | `card` | `any`, Deema `any` only) ──
    const GATEWAYS = ['payzah', 'deema'];
    const GATEWAY_LABEL = { payzah: 'Payzah', deema: 'Deema' };
    const METHODS_FOR = { payzah: ['knet', 'card', 'any'], deema: ['any'] };
    const METHOD_LABEL = { knet: 'KNET', card: 'Card', any: 'Any method' };
    function methodLabel(gateway, method) {
        // Deema has one rate for every payment — "Any method" would suggest a choice it does not have.
        if (gateway === 'deema' && method === 'any') return 'Every payment';
        return METHOD_LABEL[method] || String(method || '');
    }

    const COPY_INTRO = 'Fees are booked as an expense on each payment from its date and corrected when you record a settlement. Nothing is booked until you add a rate.';
    const COPY_RULE = 'A KNET or Card rate wins over “Any method” for its own payments. Payzah’s all-methods page does not report the method used, so those payments take the “Any method” rate.';
    // Amendment A2 — the backdating question (contract §10.4, verbatim).
    function backdateSentence(cutoverYmd) {
        return `This rate starts before the books' start date (${ymdLong(cutoverYmd)}). It applies only to payments from that date on — fees on earlier payments are in Odoo's figures.`;
    }
    // The server's own refusals (contract §10.3), verbatim.
    const RATE_ERR = {
        gateway: 'Unknown gateway.',
        deemaAny: 'Deema has one rate for every payment — choose "any".',
        fixed: 'The fixed fee must be 0–100 KWD.',
        pct: 'The percentage must be 0–100.',
        date: 'effective_from must look like YYYY-MM-DD.',
    };
    // as built by E3 (ledger/fees.js), beyond the contract's list — the same words
    const VOID_REASON_NEEDED = 'A reason is required.';
    const METHOD_NEEDED = 'Choose the payment method: any, KNET or card.';

    // "0.250 KWD" · "2.5%" · "0.250 KWD + 2.5%" · "No fee".
    function feeText(fixed, pct) {
        const f = isNum(fixed) ? Math.round(Number(fixed) * 1000) : 0;
        const p = isNum(pct) ? Math.round(Number(pct) * 1000) : 0;
        const parts = [];
        if (f) parts.push(`${fmtKwd(f / 1000)} KWD`);
        if (p) parts.push(`${fmtPct(p / 1000)}%`);
        return parts.length ? parts.join(' + ') : 'No fee';
    }
    // At most three decimals (the column is NUMERIC(10,3) / (6,3)), 0–100, no sign.
    function parseRateNumber(raw) {
        const s = String(raw == null ? '' : raw).trim().replace(/,/g, '');
        if (s === '') return { empty: true, value: 0 };
        if (!/^\d+(?:\.\d{1,3})?$/.test(s)) return { error: true };
        const v = Number(s);
        return v > 100 ? { error: true } : { value: v };
    }
    // The form → { error, body, backdated } — the server's checks in its order.
    // An empty fixed fee or percentage means 0 (a rate may be only one of them).
    function checkRateForm(form, cutoverYmd) {
        const f = form || {};
        const gateway = String(f.gateway || '');
        if (!GATEWAYS.includes(gateway)) return { error: RATE_ERR.gateway };
        const method = String(f.method || '');
        if (gateway === 'deema' && method !== 'any') return { error: RATE_ERR.deemaAny };
        if (!METHODS_FOR[gateway].includes(method)) return { error: METHOD_NEEDED };   // unreachable from the form's own list
        const fixed = parseRateNumber(f.fixed);
        if (fixed.error) return { error: RATE_ERR.fixed };
        const pct = parseRateNumber(f.pct);
        if (pct.error) return { error: RATE_ERR.pct };
        const from = String(f.effective_from || '');
        if (!/^\d{4}-\d{2}-\d{2}$/.test(from)) return { error: RATE_ERR.date };
        const body = { gateway, method, fixed_kwd: fixed.value, pct: pct.value, effective_from: from, note: String(f.note || '').trim() };
        return { error: null, body, backdated: !!(cutoverYmd && from < String(cutoverYmd)) };
    }

    // ── renderers (pure: model → HTML) ──
    // model = { data: GET /api/ledger/fee-rates, error, todayYmd, form, voiding, voidReason }
    function rateById(data, id) { return ((data && data.rates) || []).find((r) => r.id === id) || null; }
    function inEffectHtml(model) {
        const d = model.data || {};
        const rows = (d.in_effect || []).map((x) => {
            const r = x.rate_id ? rateById(d, x.rate_id) : null;
            // `source` (E3, additive): 'any' = this method has no rate of its own and
            // the gateway's "Any method" rate prices it — say so, or the row reads
            // as a KNET rate the owner never typed.
            const via = x.rate_id && x.source === 'any' && x.method !== 'any' ? ' <span class="ledger-muted">(the “Any method” rate)</span>' : '';
            const fee = x.rate_id ? `<strong>${esc(feeText(x.fixed_kwd, x.pct))}</strong>${via}` : '<span class="ledger-muted">No rate — no fee is booked</span>';
            return `<tr data-ineffect="${esc(x.gateway)}:${esc(x.method)}">
                <td data-label="Gateway">${esc(GATEWAY_LABEL[x.gateway] || x.gateway)}</td>
                <td data-label="Method">${esc(methodLabel(x.gateway, x.method))}</td>
                <td data-label="Fee per payment" class="ledger-nowrap">${fee}</td>
                <td data-label="Since" class="ledger-nowrap">${r ? esc(ymdLong(r.effective_from)) : '<span class="ledger-muted">—</span>'}</td></tr>`;
        }).join('');
        return `<div class="ledger-table-wrap"><table class="ledger-table ledger-stack" id="acctFeeInEffect">
            <thead><tr><th>Gateway</th><th>Method</th><th>Fee per payment</th><th>Since</th></tr></thead>
            <tbody>${rows || '<tr><td colspan="4" class="ledger-muted">No gateways.</td></tr>'}</tbody></table></div>`;
    }
    // Newest start first; a voided row stays listed (never deleted).
    function sortedRates(data) {
        return ((data && data.rates) || []).slice().sort((a, b) => {
            if (a.effective_from !== b.effective_from) return a.effective_from < b.effective_from ? 1 : -1;
            return String(a.created_at || '') < String(b.created_at || '') ? 1 : -1;
        });
    }
    function rateStatus(r, data, todayYmd) {
        if (r.voided) return '<span class="ledger-tag ledger-tag-off">Voided</span>';
        if (((data && data.in_effect) || []).some((x) => x.rate_id === r.id)) return '<span class="ledger-tag ledger-tag-live">In effect</span>';
        if (todayYmd && r.effective_from > todayYmd) return '<span class="ledger-tag">Starts later</span>';
        return '<span class="ledger-tag ledger-tag-off">Replaced</span>';
    }
    function historyHtml(model) {
        const d = model.data || {};
        const list = sortedRates(d);
        if (!list.length) return '<div class="ledger-empty"><p class="empty-title">No rates yet</p><p class="empty-text">Until a rate is added, no gateway fee is booked.</p></div>';
        const rows = list.map((r) => {
            const voiding = model.voiding === r.id;
            const act = r.voided
                ? `<div class="ledger-row-note">“${esc(r.void_reason || '')}”${r.voided_by_name ? ` — ${esc(r.voided_by_name)}` : ''}</div>`
                : voiding ? '' : `<button type="button" class="action-btn ledger-small" data-acs-act="void-open" data-id="${esc(r.id)}">Void…</button>`;
            const main = `<tr class="${r.voided ? 'ledger-inactive' : ''}" data-rate-id="${esc(r.id)}">
                <td class="ledger-nowrap" data-label="Starts">${esc(ymdLong(r.effective_from))}</td>
                <td data-label="Gateway · method">${esc(GATEWAY_LABEL[r.gateway] || r.gateway)} · ${esc(methodLabel(r.gateway, r.method))}</td>
                <td class="ledger-nowrap" data-label="Fee">${esc(feeText(r.fixed_kwd, r.pct))}</td>
                <td class="ledger-desc ledger-stack-full">${r.note ? esc(r.note) : '<span class="ledger-muted">No note</span>'}<div class="ledger-row-note">Added by ${esc(r.created_by_name || '—')} · ${esc(tsLabel(r.created_at))} (Kuwait)</div></td>
                <td class="ledger-acts" data-label="Status">${rateStatus(r, d, model.todayYmd)} ${act}</td></tr>`;
            if (!voiding) return main;
            return `${main}<tr class="acs-void-row"><td colspan="5" class="ledger-stack-full">
                <label class="ledger-field ledger-field-block"><span>Why is this rate being voided? *</span><input type="text" class="filter-input no-icon" data-acs-void="${esc(r.id)}" value="${esc((model.voidReason || {})[r.id] || '')}" maxlength="500" autocomplete="off"></label>
                <p class="ledger-muted">Fees already booked with it are worked out again from the rate that applies without it.</p>
                <div class="ledger-actions"><button type="button" class="action-btn disconnect-btn" data-acs-act="void-go" data-id="${esc(r.id)}">Void the rate</button><button type="button" class="action-btn" data-acs-act="void-cancel">Cancel</button></div>
                <p class="ledger-error" data-acs-void-error="${esc(r.id)}"></p></td></tr>`;
        }).join('');
        return `<div class="ledger-table-wrap"><table class="ledger-table ledger-stack" id="acctFeeHistory">
            <thead><tr><th>Starts</th><th>Gateway · method</th><th>Fee</th><th>Note</th><th></th></tr></thead>
            <tbody>${rows}</tbody></table></div>`;
    }
    function formHtml(model) {
        const f = model.form;
        if (!f) return '';
        const methods = METHODS_FOR[f.gateway] || ['any'];
        return `<div class="ledger-card" id="acctFeeForm"><h3 class="ledger-h3">Add a rate</h3>
            <p class="ledger-muted">The fee on a payment is the fixed part plus the percentage of its amount. Leave either at 0. A new rate replaces the old one from its start date; earlier payments keep the earlier rate.</p>
            <div class="ledger-filters">
                <label class="ledger-field"><span>Gateway *</span><select class="filter-select" data-acs-f="gateway">${GATEWAYS.map((g) => `<option value="${g}"${f.gateway === g ? ' selected' : ''}>${esc(GATEWAY_LABEL[g])}</option>`).join('')}</select></label>
                <label class="ledger-field"><span>Method *</span><select class="filter-select" data-acs-f="method"${methods.length < 2 ? ' disabled' : ''}>${methods.map((m) => `<option value="${m}"${f.method === m ? ' selected' : ''}>${esc(methodLabel(f.gateway, m))}</option>`).join('')}</select></label>
                <label class="ledger-field"><span>Fixed fee (KWD)</span><input type="text" class="filter-input no-icon ledger-amt-input" data-acs-f="fixed" value="${esc(f.fixed || '')}" placeholder="0.000" inputmode="decimal" autocomplete="off"></label>
                <label class="ledger-field"><span>Percentage (%)</span><input type="text" class="filter-input no-icon ledger-amt-input" data-acs-f="pct" value="${esc(f.pct || '')}" placeholder="0" inputmode="decimal" autocomplete="off"></label>
                <label class="ledger-field"><span>Starts on *</span><input type="date" class="filter-input filter-date" data-acs-f="effective_from" value="${esc(f.effective_from || '')}"></label>
            </div>
            <label class="ledger-field ledger-field-block"><span>Note</span><input type="text" class="filter-input no-icon" data-acs-f="note" value="${esc(f.note || '')}" maxlength="500" autocomplete="off" placeholder="e.g. Payzah’s November price list"></label>
            <p class="ledger-muted" id="acctFeePreview">${esc(`${GATEWAY_LABEL[f.gateway] || ''} · ${methodLabel(f.gateway, f.method)}: ${feeText(parseRateNumber(f.fixed).value, parseRateNumber(f.pct).value)} on each payment.`)}</p>
            <div id="acctFeeConfirm">${f.confirming ? confirmHtml(model) : ''}</div>
            <p class="ledger-error" id="acctFeeError">${esc(f.error || '')}</p>
            <div class="ledger-actions"><button type="button" class="action-btn gdrive-btn" data-acs-act="save" id="acctFeeSave"${f.busy ? ' disabled' : ''}>${f.busy ? 'Saving…' : 'Add the rate'}</button>
                <button type="button" class="action-btn" data-acs-act="form-cancel">Cancel</button></div></div>`;
    }
    function confirmHtml(model) {
        const cut = model.data && model.data.cutover_date;
        return `<div class="ledger-confirm-row" id="acctFeeConfirmRow"><span>${esc(backdateSentence(cut))}</span>
            <button type="button" class="action-btn gdrive-btn" data-acs-act="confirm-yes">Add it anyway</button>
            <button type="button" class="action-btn" data-acs-act="confirm-no">Change the date</button></div>`;
    }
    function pageHtml(model) {
        if (model.error) return `<section class="ledger-sec-body"><p class="ledger-error">${esc(model.error)}</p></section>`;
        if (!model.data) return '<div class="loading-state ledger-loading"><div class="loading-spinner"></div><p>Loading the fee rates…</p></div>';
        const cut = model.data.cutover_date;
        return `<section class="ledger-sec-body acs-root-body">
            <div class="ledger-card ledger-intro" id="acctFeeIntro"><h3 class="ledger-h3">Gateway fees</h3>
                <p>${esc(COPY_INTRO)}</p><p class="ledger-muted">${esc(COPY_RULE)}</p>
                ${cut ? `<p class="ledger-muted">The books started ${esc(ymdLong(cut))}: a rate never books a fee on money from before that date — those fees are in Odoo’s figures.</p>` : ''}</div>
            ${formHtml(model)}
            <div class="ledger-sec-bar"><h3 class="ledger-h3">In effect today</h3>${model.form ? '' : '<button type="button" class="action-btn gdrive-btn" data-acs-act="add">+ Add rate</button>'}</div>
            ${inEffectHtml(model)}
            <h3 class="ledger-h3">History</h3>
            ${historyHtml(model)}
        </section>`;
    }
    function blankForm(todayYmd) {
        return { gateway: 'payzah', method: 'knet', fixed: '', pct: '', effective_from: todayYmd || '', note: '', confirming: false, busy: false, error: '' };
    }

    const PURE = {
        GATEWAYS, GATEWAY_LABEL, METHODS_FOR, METHOD_LABEL, RATE_ERR, COPY_INTRO, COPY_RULE, VOID_REASON_NEEDED,
        esc, fmtKwd, fmtPct, ymdLong, orgYmd, methodLabel, backdateSentence, feeText, parseRateNumber, checkRateForm,
        inEffectHtml, historyHtml, formHtml, confirmHtml, pageHtml, blankForm, sortedRates,
    };
    if (typeof module !== 'undefined' && module.exports && typeof window === 'undefined') { module.exports = PURE; return; }

    // ══════════════════════════════ the DOM layer ══════════════════════════════
    const window_ = root;
    const document_ = root.document;
    if (!document_ || window_.JamAcctSettings) return;
    const $ = (id) => document_.getElementById(id);
    const model = { data: null, error: null, todayYmd: orgYmd(new Date()), form: null, voiding: null, voidReason: {} };
    let wired = null;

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
    function onErr(err) { if (err && err.message !== 'unauthorized') toast('Could not reach the server.', 'warn'); }
    // THE innerHTML sink: every caller passes a renderer's output (esc()'d) or a fixed string.
    function paint(el, html) { if (el) el.innerHTML = html; }

    // The one host: #acctSettingsRoot if admin.html carries it, else created
    // inside E4a's #acct-acctsettings. Listeners are attached once.
    function host() {
        let h = $('acctSettingsRoot');
        if (!h) {
            const sub = $('acct-acctsettings');
            if (!sub) return null;
            h = document_.createElement('div');
            h.className = 'ledger-root acs-root';
            h.id = 'acctSettingsRoot';
            sub.appendChild(h);
        }
        if (wired !== h) {
            h.addEventListener('click', onClick);
            h.addEventListener('input', onInput);
            h.addEventListener('change', onInput);
            wired = h;
        }
        return h;
    }
    function render() { const h = host(); if (h) paint(h, pageHtml(model)); }

    async function load() {
        model.error = null;
        const first = !model.data;
        if (first) render();
        const r = await call('GET', '/api/ledger/fee-rates');
        if (!r.ok) { model.error = errOf(r, 'Could not load the fee rates.'); model.data = null; render(); return; }
        model.data = r.json || { rates: [], in_effect: [], cutover_date: null };
        render();
    }
    async function show() {
        model.todayYmd = orgYmd(new Date());
        if (!host()) return;
        await load();
    }

    function refreshPreview() {
        const f = model.form; if (!f) return;
        const el = $('acctFeePreview');
        if (el) el.textContent = `${GATEWAY_LABEL[f.gateway] || ''} · ${methodLabel(f.gateway, f.method)}: ${feeText(parseRateNumber(f.fixed).value, parseRateNumber(f.pct).value)} on each payment.`;
        if (f.confirming) { f.confirming = false; paint($('acctFeeConfirm'), ''); }
        if (f.error) { f.error = ''; const e = $('acctFeeError'); if (e) e.textContent = ''; }
    }
    async function save(confirmed) {
        const f = model.form;
        if (!f || f.busy) return;
        const c = checkRateForm(f, model.data && model.data.cutover_date);
        const errEl = $('acctFeeError');
        if (c.error) { f.error = c.error; if (errEl) errEl.textContent = c.error; return; }
        if (c.backdated && !confirmed) { f.confirming = true; paint($('acctFeeConfirm'), confirmHtml(model)); return; }
        f.confirming = false; paint($('acctFeeConfirm'), '');
        f.busy = true;
        const btn = $('acctFeeSave'); if (btn) { btn.disabled = true; btn.textContent = 'Saving…'; }
        let r = null;
        try { r = await call('POST', '/api/ledger/fee-rates', c.body); } catch (e) { onErr(e); }
        f.busy = false;
        if (model.form !== f) return;
        if (btn) { btn.disabled = false; btn.textContent = 'Add the rate'; }
        if (!r || !r.ok) {
            f.error = errOf(r, 'The rate could not be added.');
            const e = $('acctFeeError'); if (e) e.textContent = f.error; else toast(f.error, 'warn');
            return;
        }
        model.form = null;
        toast('Rate added.');
        await load().catch(onErr);
    }
    async function doVoid(id, btn) {
        const reason = String((model.voidReason || {})[id] || '').trim();
        const errEl = () => document_.querySelector(`[data-acs-void-error="${CSS.escape(id)}"]`);
        if (!reason) { const e = errEl(); if (e) e.textContent = VOID_REASON_NEEDED; return; }
        if (btn) btn.disabled = true;
        let r = null;
        try { r = await call('POST', `/api/ledger/fee-rates/${encodeURIComponent(id)}/void`, { reason }); } catch (e) { onErr(e); }
        if (btn) btn.disabled = false;
        if (!r || !r.ok) {
            const msg = errOf(r, 'The rate could not be voided.');
            if (r && r.status === 409) { toast(msg, 'warn'); model.voiding = null; await load().catch(onErr); return; }
            const e = errEl(); if (e) e.textContent = msg; else toast(msg, 'warn');
            return;
        }
        model.voiding = null; delete model.voidReason[id];
        toast('Rate voided.');
        await load().catch(onErr);
    }

    function onClick(ev) {
        const t = ev.target.closest('[data-acs-act]');
        if (!t) return;
        const act = t.dataset.acsAct;
        if (act === 'add') { model.form = blankForm(model.todayYmd); render(); const g = document_.querySelector('[data-acs-f="fixed"]'); if (g) g.focus(); }
        else if (act === 'form-cancel') { model.form = null; render(); }
        else if (act === 'save') save(false);
        else if (act === 'confirm-yes') save(true);
        else if (act === 'confirm-no') {
            if (model.form) model.form.confirming = false;
            paint($('acctFeeConfirm'), '');
            const d = document_.querySelector('[data-acs-f="effective_from"]'); if (d) d.focus();
        } else if (act === 'void-open') {
            model.voiding = t.dataset.id; render();
            const i = document_.querySelector(`[data-acs-void="${CSS.escape(t.dataset.id)}"]`); if (i) i.focus();
        } else if (act === 'void-cancel') { model.voiding = null; render(); }
        else if (act === 'void-go') doVoid(t.dataset.id, t);
    }
    function onInput(ev) {
        const t = ev.target;
        if (t.dataset.acsVoid !== undefined) {
            model.voidReason[t.dataset.acsVoid] = t.value;
            const e = document_.querySelector(`[data-acs-void-error="${CSS.escape(t.dataset.acsVoid)}"]`); if (e) e.textContent = '';
            return;
        }
        const k = t.dataset.acsF;
        const f = model.form;
        if (!k || !f) return;
        if (k === 'gateway') {
            if (ev.type !== 'change' || f.gateway === t.value) return;
            f.gateway = t.value;
            if (!(METHODS_FOR[f.gateway] || []).includes(f.method)) f.method = METHODS_FOR[f.gateway][0];
            render();   // the method list depends on the gateway
            return;
        }
        if (k === 'method' && ev.type !== 'change') return;
        f[k] = t.value;
        refreshPreview();
    }

    function init() {
        // deferred or not: if admin.js already opened this sub-tab before this
        // file ran, catch up now (the ledger.js precedent).
        const sub = $('acct-acctsettings');
        const view = $('view-accounting');
        if (sub && sub.classList.contains('active') && view && view.classList.contains('active')) show().catch(onErr);
    }
    window_.JamAcctSettings = {
        show() { show().catch(onErr); },
        _model: model,
    };
    if (document_.readyState === 'loading') document_.addEventListener('DOMContentLoaded', init); else init();
})(typeof window !== 'undefined' ? window : globalThis);
