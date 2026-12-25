/* ═══════════════════════════════════════════════════════════════════════════
   promo.js — Accounting → Promo codes, and the customer page's Referral line
   (Run 74, lane E3, plan §3.3).

   THE OWNER'S FEATURE: a promo code is a word a student types on the payment
   page of an unpaid link, and the price drops by its percentage; each student
   also has his own referral code (JR…) — a friend who uses it gets a discount on
   his first class, and once the friend's payment is KEPT the student earns a
   discount on his next class. Jam3ah absorbs every discount; the teacher is paid
   his full rate (the Run 36 rule). Nothing here changes a price: a code moves a
   price only on the payment page (promo.applyCode, E1). This page reads and
   manages:
     1. the two switches and four numbers (GET/PUT /api/promo/settings);
     2. the codes (GET/POST /api/promo/codes, GET/PATCH /api/promo/codes/:id) —
        "+ New code", Edit, Disable / Enable, a code's detail with every use;
     3. the referrals (GET /api/promo/referrals, POST …/:id/disable);
     4. the customer page's Referral line (GET/POST /api/customers/:id/referral,
        PATCH /api/promo/referral-codes/:customerId).

   ── WHO SEES WHAT (auth.PERMISSION_MAP, Run 74 §6) ──
   The sub-tab: ANY OF accounting | payments (admin.js ACCT_TAB_AREA). Every WRITE
   is `accounting` — a payments-only account reads the codes, their uses and the
   referrals (to tell why a link's amount changed) and gets NO New / Edit /
   Disable / Enable button and read-only switches. The server refuses those
   writes anyway; hiding them is so nobody presses a door into a 403.
   The customer page's Referral line: `customers` (the code is an identifier, the
   counts are counts — no KWD). Its Disable code / Enable code door needs
   `accounting` as well.

   ── EVERY PAYLOAD KEY, RENDERED OR EXPLAINED ──
   Settings: every key is a control, plus "Last changed by … · …".
   A code: code, pct, applies_to, valid_until, max_uses, once_per_student,
   first_class_only, restricted (+ restricted_count and the detail's customers),
   active, note, uses {reserved, used, released}, discount_given_kwd,
   created_by_name/at, updated_by_name/at — all on the list or the detail; `id` is
   the handle the detail and the PATCH use.
   A use (detail): customer_name (a link to the customer page when the account may
   open it), link_title (a link to the payment link likewise), kind, appointment
   {short_label, starts_at} (a link to the class), pct, base_kwd, amount_kwd,
   final_kwd, state, discount_given_kwd, teacher_cost_kwd + share_after_kwd ("Jam3ah
   keeps"; "unknown" when null on a live class use — M10 said out loud), created_at,
   removed_at. `id`, `customer_id`, `payment_link_id` are the handles of those links.
   A referral: code, referrer, friend, created_at, friend_pct, reward_pct,
   appointment, friend_state, reward_state, disabled_at/by_name/reason — all shown;
   `id` is the handle of the Disable door.
   The customer page: code, disabled, friends_paid, friends_waiting,
   rewards_available — all shown.

   ── THE NUMBERS (contract §5.3) ──
   "Discount given" is the server's DISCOUNT_GIVEN_SQL (RB5): USED uses only, ONE
   carrying row each — never what the student saw at apply time, never a link plus
   its grant. This page shows the server's figure; it adds nothing up itself
   except the per-code total the server already sent.

   ── WHO CALLS IN ──
   admin.js owns the Accounting sub-tabs: 'promo' is appended at the END of
   ACCT_TAB_ORDER, admin.html carries #acct-promo > #promoRoot and this script, and
   loadAcctSubtab makes ONE call — `window.JamPromo && window.JamPromo.show()`.
   The customer page is OBSERVED (the tags.js way — no admin.js edit): a
   MutationObserver on #custDetailBody (childList, NO subtree) notices each render
   of the page, reads the customer id off #custTagsSlot[data-customer-id] (Run 36's
   seam) and appends ONE row, #custReferralRow, into the page's first
   .detail-grid. Appending into the grid is a SUBTREE change of #custDetailBody, so
   it wakes neither this observer nor tags.js's (both watch childList only) — no
   loop; the insert is idempotent besides (same customer id → nothing to do).

   ── XSS ──
   Every server string (codes, names, notes, titles, reasons, errors) reaches
   innerHTML through esc(); attribute values through esc() too (it escapes quotes).
   The PURE layer has no DOM and is exported to Node for
   student-app/tests/run74-panel.test.js.
   ═══════════════════════════════════════════════════════════════════════════ */
(function (root) {
    'use strict';

    // ═══════════════════════════ the pure layer ═══════════════════════════
    const APPLIES_LABEL = { classes: 'Classes', bundles: 'Bundles', both: 'Classes and bundles' };
    const USE_STATE = {
        used: { label: 'Used', cls: 'promo-chip-used' },
        reserved: { label: 'Reserved', cls: 'promo-chip-reserved' },
        released: { label: 'Released', cls: 'promo-chip-released' },
    };
    const FRIEND_STATE = {
        waiting: { label: 'Waiting for payment', cls: 'promo-chip-reserved' },
        paid: { label: 'Paid', cls: 'promo-chip-used' },
        refunded: { label: 'Refunded', cls: 'promo-chip-refunded' },
        released: { label: 'Released', cls: 'promo-chip-released' },
    };
    const REWARD_STATE = {
        available: { label: 'Available', cls: 'promo-chip-used' },
        reserved: { label: 'Reserved', cls: 'promo-chip-reserved' },
        used: { label: 'Used', cls: 'promo-chip-done' },
        none: { label: '—', cls: '' },
    };
    const CODE_FILTERS = [['all', 'All codes'], ['active', 'Active'], ['disabled', 'Disabled']];
    const REF_FILTERS = [['all', 'All referrals'], ['waiting', 'Waiting for payment'], ['earned', 'Earned a reward'], ['disabled', 'Disabled']];
    const NOTE_MAX = 500;     // promo.js NOTE_MAX
    const REASON_MIN = 3;     // promo.js validReason
    const REASON_MAX = 300;
    const COPY = {
        intro: 'A promo code is a word a student types on the payment page of an unpaid link — the price drops by its percentage. '
            + 'Each student also has his own referral code (it starts with JR): a friend who uses it gets a discount on his first class, '
            + 'and once the friend\'s payment is kept the student earns a discount on his next class. '
            + 'Jam3ah absorbs every discount — the teacher is paid his full rate.',
        promoSwitch: 'Promo codes on the payment page',
        promoSwitchSub: 'Off: the payment page does not accept promo codes. A code already on an unpaid link stays.',
        refSwitch: 'Referrals',
        refSwitchSub: 'Off: the payment page does not accept referral codes, and students are not given a code to share. A reward a student already earned can still be used.',
        numbersNote: 'A change counts for codes typed from now on — a discount already applied keeps its figure.',
        readOnly: 'Only an account with Accounting can change these.',
        neverChanged: 'Not changed yet — both switches start off.',
        disableCodeText: 'Students can no longer apply it. A code already on an unpaid link stays — re-issue that link at the full price to remove it.',
        // Plan §3.3, verbatim — the door that exists (Re-issue) is named.
        disableRefText: 'The referrer will not get a reward for this friend. A discount already on the friend\'s unpaid link stays — re-issue that link at the full price to remove it.',
        codeLocked: 'The code text cannot change once the code has been used — create a new code instead.',
        stateHelp: 'Reserved: on an unpaid link, or on a class still waiting for its payment. Used: paid. Released: removed by the student, or the link was re-issued at another amount, cancelled or expired before payment — it no longer counts toward a limit.',
        givenHelp: 'Discount given counts paid uses only, read from the class or the bundle that carries the discount.',
        unknownHelp: 'Teacher cost “unknown”: the teacher has no rate, so what Jam3ah keeps on that class cannot be shown.',
        loadFail: 'Could not load the promo codes.',
    };

    function esc(s) {
        if (s == null) return '';
        return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    }
    // 13.6 → '13.600' (integer fils, thousands separator) — the panel's KWD shape.
    function fmtKwd(v) {
        if (v === null || v === undefined || v === '' || isNaN(Number(v))) return '';
        const f = Math.round(Number(v) * 1000);
        const abs = Math.abs(f);
        const whole = String(Math.floor(abs / 1000)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
        return (f < 0 ? '−' : '') + whole + '.' + String(abs % 1000).padStart(3, '0');
    }
    // 20 → '20', 12.5 → '12.5' (no trailing zeros — the discount line's shape).
    function fmtPct(v) {
        const n = Number(v);
        if (!Number.isFinite(n)) return '';
        return String(Math.round(n * 100) / 100);
    }
    const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    // 'YYYY-MM-DD' (a calendar day, already Kuwait) → '24 Mar 2027'.
    function fmtYmd(s) {
        const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || ''));
        if (!m) return '';
        return `${Number(m[3])} ${MONTHS[Number(m[2]) - 1] || ''} ${m[1]}`;
    }
    function appliesLabel(a) { return APPLIES_LABEL[a] || String(a || ''); }
    function usesTotal(c) {
        const u = (c && c.uses) || {};
        return Number(u.reserved || 0) + Number(u.used || 0) + Number(u.released || 0);
    }
    // The code's status, as a person reads it. `todayYmd` = today in Kuwait time
    // (valid_until is the LAST valid day — still valid on that day).
    function codeStatus(c, todayYmd) {
        if (!c) return { key: 'unknown', label: '' };
        if (c.active !== true) return { key: 'disabled', label: 'Disabled' };
        if (c.valid_until && todayYmd && todayYmd > c.valid_until) return { key: 'expired', label: 'Expired' };
        const u = c.uses || {};
        const live = Number(u.reserved || 0) + Number(u.used || 0);
        if (c.max_uses !== null && c.max_uses !== undefined && live >= Number(c.max_uses)) return { key: 'usedup', label: 'Used up' };
        return { key: 'active', label: 'Active' };
    }
    // "2 reserved · 6 used / 10" — the plan's reserved / used / limit.
    function usesText(c) {
        const u = (c && c.uses) || {};
        const lim = c && c.max_uses !== null && c.max_uses !== undefined ? ` / limit ${c.max_uses}` : ' / no limit';
        return `${Number(u.reserved || 0)} reserved · ${Number(u.used || 0)} used${lim}`;
    }
    function releasedText(c) {
        const n = Number(((c && c.uses) || {}).released || 0);
        return n > 0 ? `${n} released` : '';
    }
    function validUntilText(c) { return c && c.valid_until ? `Until ${fmtYmd(c.valid_until)}` : 'No expiry'; }
    function ruleTags(c) {
        const out = [];
        if (c && c.restricted) out.push(`Only ${Number(c.restricted_count || 0)} student${Number(c.restricted_count) === 1 ? '' : 's'}`);
        if (c && c.once_per_student) out.push('Once per student');
        if (c && c.first_class_only) out.push('First class only');
        return out;
    }
    // A use's teacher cost / "Jam3ah keeps" cell. A bundle has no teacher cost; a
    // released use's carrying snapshot is gone (nothing to show); a LIVE class use
    // with null = the payee has no rate → "unknown" (M10 — said out loud).
    function useCostText(u, key) {
        if (!u) return '—';
        if (u.kind === 'bundle') return '—';
        if (u.state === 'released') return '—';
        const v = u[key];
        return v === null || v === undefined ? 'unknown' : `${fmtKwd(v)} KWD`;
    }
    function useFiguresText(u) {
        return `${fmtPct(u.pct)}%: ${fmtKwd(u.base_kwd)} → ${fmtKwd(u.final_kwd)} KWD (−${fmtKwd(u.amount_kwd)})`;
    }
    function chipHtml(map, key) {
        const s = map[key];
        if (!s) return `<span class="promo-chip">${esc(key || '')}</span>`;
        if (!s.cls) return `<span class="ledger-muted">${esc(s.label)}</span>`;
        return `<span class="promo-chip ${s.cls}">${esc(s.label)}</span>`;
    }
    function lastChangedText(s, fmt) {
        if (!s || !s.updated_at) return COPY.neverChanged;
        return `Last changed by ${s.updated_by_name || 'someone'} · ${fmt(s.updated_at)}`;
    }
    // The settings form → the PUT body. '' means "clear" (null); everything else is
    // sent as typed — promo.js validates (and says what is wrong in its own words).
    function numbersBody(form) {
        const out = {};
        ['promo_default_pct', 'friend_pct', 'referrer_pct', 'referral_max_rewards'].forEach((k) => {
            const v = form && form[k] !== undefined && form[k] !== null ? String(form[k]).trim() : '';
            out[k] = v === '' ? null : v;
        });
        return out;
    }
    function numberValue(v) { return v === null || v === undefined ? '' : String(v); }
    // The code form → the POST / PATCH body. On an edit only the fields that
    // changed are sent (the code text, notably, must not be sent once used).
    function codeBody(form, original) {
        const full = {
            code: String(form.code || '').trim(),
            pct: String(form.pct || '').trim(),
            applies_to: form.applies_to || 'classes',
            valid_until: form.valid_until ? String(form.valid_until) : null,
            max_uses: String(form.max_uses || '').trim() === '' ? null : String(form.max_uses).trim(),
            once_per_student: form.once_per_student === true,
            first_class_only: form.applies_to === 'bundles' ? false : form.first_class_only === true,
            note: String(form.note || '').trim(),
            customer_ids: (form.customers || []).map((c) => c.id),
        };
        if (!original) return full;
        const out = {};
        const same = (a, b) => String(a === null || a === undefined ? '' : a) === String(b === null || b === undefined ? '' : b);
        if (full.code !== original.code) out.code = full.code;
        if (Number(full.pct) !== Number(original.pct) || full.pct === '') out.pct = full.pct;
        if (full.applies_to !== original.applies_to) out.applies_to = full.applies_to;
        if (!same(full.valid_until, original.valid_until)) out.valid_until = full.valid_until;
        if (!same(full.max_uses, original.max_uses)) out.max_uses = full.max_uses;
        if (full.once_per_student !== original.once_per_student) out.once_per_student = full.once_per_student;
        if (full.first_class_only !== original.first_class_only) out.first_class_only = full.first_class_only;
        if (full.note !== (original.note || '')) out.note = full.note;
        const before = ((form.originalCustomers || []).map((c) => c.id)).slice().sort().join(',');
        if (full.customer_ids.slice().sort().join(',') !== before) out.customer_ids = full.customer_ids;
        return out;
    }
    function referralCountsText(r) {
        return `Friends paid: ${Number(r.friends_paid || 0)} · waiting: ${Number(r.friends_waiting || 0)} · rewards available: ${Number(r.rewards_available || 0)}`;
    }

    // ── the page (strings only) ──
    function switchHtml(id, label, sub, on, enabled, err) {
        return `<div class="promo-switch-row">
            <div class="promo-switch-text"><div class="promo-switch-label" id="promoLbl-${id}">${esc(label)}</div>
                <div class="ledger-muted">${esc(sub)}</div></div>
            <div class="promo-switch-ctl"><span class="paylocks-state" aria-hidden="true">${on ? 'On' : 'Off'}</span>
                <button type="button" class="notifprefs-switch promo-switch" role="switch" aria-checked="${on ? 'true' : 'false'}"
                    aria-labelledby="promoLbl-${id}" data-pr-switch="${id}"${enabled ? '' : ' disabled'}><span class="notifprefs-knob" aria-hidden="true"></span></button></div>
            ${err ? `<p class="ledger-error promo-row-error" role="alert">${esc(err)}</p>` : ''}
        </div>`;
    }
    function settingsHtml(m, fmt) {
        if (m.settingsError) return `<div class="ledger-card"><p class="ledger-error">${esc(m.settingsError)}</p></div>`;
        const s = m.settings;
        if (!s) return '<div class="ledger-card"><p class="ledger-muted">Loading the settings…</p></div>';
        const w = m.canWrite;
        const pend = m.switchPending || {};
        const val = (k) => (Object.prototype.hasOwnProperty.call(pend, k) ? pend[k] : s[k]) === true;
        const f = m.form || {};
        const field = (k, label, hint, attrs) => `<label class="ledger-field promo-num-field"><span>${esc(label)}</span>
            <input type="text" class="filter-input no-icon promo-num-input" data-pr-num="${k}" value="${esc(f[k] !== undefined ? f[k] : numberValue(s[k]))}"
                inputmode="${attrs.mode}" autocomplete="off" placeholder="${esc(attrs.ph)}"${w ? '' : ' disabled'}>
            <span class="promo-field-hint">${esc(hint)}</span></label>`;
        return `<div class="ledger-card promo-settings" id="promoSettings">
            <h3 class="ledger-h3">Promo codes and referrals</h3>
            <p class="ledger-muted promo-intro">${esc(COPY.intro)}</p>
            ${switchHtml('promo_enabled', COPY.promoSwitch, COPY.promoSwitchSub, val('promo_enabled'), w && !m.switchBusy, (m.switchErrors || {}).promo_enabled)}
            ${switchHtml('referral_enabled', COPY.refSwitch, COPY.refSwitchSub, val('referral_enabled'), w && !m.switchBusy, (m.switchErrors || {}).referral_enabled)}
            <div class="ledger-filters promo-numbers">
                ${field('promo_default_pct', 'Default % for a new code', 'Fills the % of “+ New code”. Empty: none.', { mode: 'decimal', ph: 'e.g. 10' })}
                ${field('friend_pct', 'Friend\'s discount (%)', 'Off the friend\'s first class.', { mode: 'decimal', ph: 'e.g. 10' })}
                ${field('referrer_pct', 'Referrer\'s reward (%)', 'Off the referrer\'s next class, once the friend\'s payment is kept.', { mode: 'decimal', ph: 'e.g. 5' })}
                ${field('referral_max_rewards', 'Most rewards per student', 'Empty: no limit.', { mode: 'numeric', ph: 'No limit' })}
            </div>
            <p class="ledger-muted">${esc(COPY.numbersNote)}</p>
            ${w ? `<div class="ledger-actions"><button type="button" class="action-btn gdrive-btn" data-pr-act="save-numbers" id="promoSaveNumbers"${m.numbersBusy ? ' disabled' : ''}>${m.numbersBusy ? 'Saving…' : 'Save the numbers'}</button></div>`
                : `<p class="ledger-muted promo-readonly">${esc(COPY.readOnly)}</p>`}
            ${m.numbersError ? `<p class="ledger-error" role="alert" id="promoNumbersError">${esc(m.numbersError)}</p>` : ''}
            <p class="ledger-muted promo-meta" id="promoLastChanged">${esc(lastChangedText(s, fmt))}</p>
        </div>`;
    }
    function filterSelectHtml(id, list, cur, label) {
        return `<label class="ledger-field"><span>${esc(label)}</span><select class="filter-select" id="${id}" data-pr-filter="${id}">${list.map(([v, l]) =>
            `<option value="${esc(v)}"${v === cur ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></label>`;
    }
    function codesHtml(m) {
        const w = m.canWrite;
        let body;
        if (m.codesError) body = `<p class="ledger-error">${esc(m.codesError)}</p>`;
        else if (!m.codes) body = '<p class="ledger-muted">Loading the codes…</p>';
        else if (!m.codes.length) {
            body = `<div class="ledger-empty"><p class="empty-title">${m.codeFilter === 'all' ? 'No promo codes yet' : 'No codes match this filter'}</p>
                <p class="empty-text">${m.codeFilter === 'all' ? esc(w ? 'Create one with “+ New code”. Students can type it on the payment page once promo codes are switched on.' : 'An account with Accounting creates the codes.') : ''}</p></div>`;
        } else {
            const rows = m.codes.map((c) => {
                const st = codeStatus(c, m.todayYmd);
                const tags = ruleTags(c);
                const rel = releasedText(c);
                const acts = w ? `<button type="button" class="action-btn ledger-small" data-pr-act="edit-code" data-id="${esc(c.id)}">Edit</button>
                    ${c.active ? `<button type="button" class="action-btn ledger-small disconnect-btn" data-pr-act="disable-code" data-id="${esc(c.id)}">Disable</button>`
                        : `<button type="button" class="action-btn ledger-small" data-pr-act="enable-code" data-id="${esc(c.id)}">Enable</button>`}` : '';
                return `<tr class="promo-code-row${c.active ? '' : ' ledger-inactive'}" data-code-id="${esc(c.id)}">
                    <td class="promo-code-cell ledger-stack-full"><button type="button" class="ledger-linkbtn promo-code-name" data-pr-act="open-code" data-id="${esc(c.id)}">${esc(c.code)}</button>
                        ${tags.length ? `<div class="promo-tags">${tags.map((t) => `<span class="ledger-tag">${esc(t)}</span>`).join('')}</div>` : ''}
                        ${c.note ? `<div class="ledger-row-note">${esc(c.note)}</div>` : ''}</td>
                    <td class="ledger-nowrap" data-label="Discount">${esc(fmtPct(c.pct))}%</td>
                    <td data-label="Applies to">${esc(appliesLabel(c.applies_to))}</td>
                    <td class="ledger-nowrap" data-label="Valid">${esc(validUntilText(c))}</td>
                    <td data-label="Uses"><div class="promo-cell">${esc(usesText(c))}${rel ? `<div class="ledger-row-note">${esc(rel)}</div>` : ''}</div></td>
                    <td class="ledger-num ledger-nowrap" data-label="Discount given">${esc(fmtKwd(c.discount_given_kwd))} KWD</td>
                    <td data-label="Status"><span class="ledger-tag${st.key === 'active' ? ' ledger-tag-live' : ' ledger-tag-off'}">${esc(st.label)}</span></td>
                    ${w ? `<td class="ledger-acts">${acts}</td>` : ''}
                </tr>`;
            }).join('');
            body = `<div class="ledger-table-wrap"><table class="ledger-table ledger-stack promo-table" id="promoCodesTable">
                <thead><tr><th>Code</th><th>%</th><th>Applies to</th><th>Valid</th><th>Uses</th><th class="ledger-num">Discount given</th><th>Status</th>${w ? '<th></th>' : ''}</tr></thead>
                <tbody>${rows}</tbody></table></div>`;
        }
        return `<div class="ledger-card promo-codes" id="promoCodes">
            <div class="ledger-sec-bar"><h3 class="ledger-h3">Codes</h3>
                <div class="ledger-filters">${filterSelectHtml('promoCodeFilter', CODE_FILTERS, m.codeFilter, 'Show')}
                ${w ? '<button type="button" class="action-btn gdrive-btn" data-pr-act="new-code" id="promoNewCode">+ New code</button>' : ''}</div></div>
            <p class="ledger-muted">${esc(COPY.givenHelp)}</p>
            ${body}
        </div>`;
    }
    function personHtml(p, href) {
        const name = p && p.name ? p.name : '—';
        return href && p && p.id ? `<a class="ledger-appt" href="${esc(href(p.id))}">${esc(name)}</a>` : esc(name);
    }
    function classRefHtml(a, fmt, apptHref) {
        if (!a) return '<span class="ledger-muted">—</span>';
        // The "#1042" label is the server's (routes/promo.js → shortid.apptLabel →
        // `short_label`); the panel never builds one (run43-foundation §6).
        const label = `${a.short_label || 'Class'}${a.starts_at ? ' · ' + fmt(a.starts_at) : ''}`;
        return apptHref ? `<a class="ledger-appt" href="${esc(apptHref(a.id))}">${esc(label)}</a>` : esc(label);
    }
    function referralsHtml(m, fmt, links) {
        const w = m.canWrite;
        let body;
        if (m.refError) body = `<p class="ledger-error">${esc(m.refError)}</p>`;
        else if (!m.referrals) body = '<p class="ledger-muted">Loading the referrals…</p>';
        else if (!m.referrals.length) {
            body = `<div class="ledger-empty"><p class="empty-title">${m.refFilter === 'all' ? 'No referrals yet' : 'No referrals match this filter'}</p>
                <p class="empty-text">${m.refFilter === 'all' ? 'A referral appears here when a friend types a student\'s referral code on his payment page.' : ''}</p></div>`;
        } else {
            const rows = m.referrals.map((r) => {
                const disabled = !!r.disabled_at;
                const act = w && !disabled ? `<button type="button" class="action-btn ledger-small disconnect-btn" data-pr-act="disable-ref" data-id="${esc(r.id)}">Disable referral</button>` : '';
                return `<tr class="${disabled ? 'ledger-inactive' : ''}" data-ref-id="${esc(r.id)}">
                    <td class="ledger-nowrap" data-label="Date">${esc(fmt(r.created_at))}</td>
                    <td data-label="Referrer">${personHtml(r.referrer, links.customer)}</td>
                    <td data-label="Friend"><div class="promo-cell">${personHtml(r.friend, links.customer)}<div class="ledger-row-note">${esc(fmtPct(r.friend_pct))}% off the first class</div></div></td>
                    <td class="ledger-nowrap" data-label="Code"><span class="ledger-mono">${esc(r.code)}</span></td>
                    <td class="ledger-nowrap" data-label="Friend's class">${classRefHtml(r.appointment, fmt, links.appt)}</td>
                    <td data-label="Friend's payment">${chipHtml(FRIEND_STATE, r.friend_state)}</td>
                    <td data-label="Reward"><div class="promo-cell">${chipHtml(REWARD_STATE, r.reward_state)}${r.reward_pct !== null && r.reward_pct !== undefined ? `<div class="ledger-row-note">${esc(fmtPct(r.reward_pct))}% for the referrer</div>` : ''}</div></td>
                    ${w ? `<td class="ledger-acts">${act}</td>` : ''}
                </tr>${disabled ? `<tr class="promo-ref-note ledger-inactive"><td colspan="${w ? 8 : 7}" class="ledger-stack-full"><span class="ledger-tag ledger-tag-off">Disabled</span>
                    <span class="ledger-row-note promo-inline-note">${esc(`${r.disabled_by_name || 'Someone'} · ${fmt(r.disabled_at)}${r.disabled_reason ? ' — “' + r.disabled_reason + '”' : ''} · the referrer gets no reward for this friend`)}</span></td></tr>` : ''}`;
            }).join('');
            body = `<div class="ledger-table-wrap"><table class="ledger-table ledger-stack promo-table" id="promoRefTable">
                <thead><tr><th>Date</th><th>Referrer</th><th>Friend</th><th>Code</th><th>Friend's class</th><th>Friend's payment</th><th>Reward</th>${w ? '<th></th>' : ''}</tr></thead>
                <tbody>${rows}</tbody></table></div>`;
        }
        return `<div class="ledger-card promo-referrals" id="promoReferrals">
            <div class="ledger-sec-bar"><h3 class="ledger-h3">Referrals</h3>
                <div class="ledger-filters">${filterSelectHtml('promoRefFilter', REF_FILTERS, m.refFilter, 'Show')}</div></div>
            <p class="ledger-muted">The friend's payment: <strong>Waiting for payment</strong> — on an unpaid link; <strong>Paid</strong> — kept, so the referrer earned his reward; <strong>Refunded</strong> — the class was cancelled and its money refunded or turned into credit or hours, so no reward; <strong>Released</strong> — removed or never paid.</p>
            ${body}
        </div>`;
    }
    function pageHtml(m, fmt, links) {
        if (m.fatal) return `<section class="ledger-sec-body promo-page"><p class="ledger-error">${esc(m.fatal)}</p></section>`;
        return `<section class="ledger-sec-body promo-page">${settingsHtml(m, fmt)}${codesHtml(m)}${referralsHtml(m, fmt, links)}</section>`;
    }

    // The code detail (modal body).
    function codeDetailHtml(d, m, fmt, links) {
        const c = d.code;
        const st = codeStatus(c, m.todayYmd);
        const row = (k, v) => `<div class="ledger-meta-row"><div class="ledger-meta-k">${esc(k)}</div><div>${v}</div></div>`;
        const students = (d.customers || []).length
            ? (d.customers || []).map((x) => `${personHtml(x, links.customer)}${x.phone_tail ? ` <span class="ledger-muted">•••${esc(x.phone_tail)}</span>` : ''}`).join(' · ')
            : '<span class="ledger-muted">Any student</span>';
        const uses = (d.redemptions || []).map((u) => {
            const forHtml = u.kind === 'session'
                ? `Class ${classRefHtml(u.appointment, fmt, links.appt)}`
                : 'Bundle';
            const title = u.link_title ? (links.paylink && u.payment_link_id
                ? `<a class="ledger-appt" href="${esc(links.paylink(u.payment_link_id))}">${esc(u.link_title)}</a>` : esc(u.link_title)) : '';
            return `<tr>
                <td data-label="Applied"><div class="promo-cell">${esc(fmt(u.created_at))}${u.removed_at ? `<div class="ledger-row-note">Removed · ${esc(fmt(u.removed_at))}</div>` : ''}</div></td>
                <td data-label="Student">${personHtml({ id: u.customer_id, name: u.customer_name }, links.customer)}</td>
                <td data-label="For"><div class="promo-cell">${forHtml}${title ? `<div class="ledger-row-note">${title}</div>` : ''}</div></td>
                <td data-label="State">${chipHtml(USE_STATE, u.state)}</td>
                <td data-label="Price">${esc(useFiguresText(u))}</td>
                <td class="ledger-num ledger-nowrap" data-label="Discount given">${esc(fmtKwd(u.discount_given_kwd))} KWD</td>
                <td class="ledger-nowrap" data-label="Teacher cost">${esc(useCostText(u, 'teacher_cost_kwd'))}</td>
                <td class="ledger-nowrap" data-label="Jam3ah keeps">${esc(useCostText(u, 'share_after_kwd'))}</td>
            </tr>`;
        }).join('');
        const usesBlock = (d.redemptions || []).length
            ? `<div class="ledger-table-wrap"><table class="ledger-table ledger-stack promo-table" id="promoUsesTable">
                <thead><tr><th>Applied</th><th>Student</th><th>For</th><th>State</th><th>Price</th><th class="ledger-num">Discount given</th><th>Teacher cost</th><th>Jam3ah keeps</th></tr></thead>
                <tbody>${uses}</tbody></table></div>`
            : '<p class="ledger-muted">No student has applied this code yet.</p>';
        return `<div class="promo-detail">
            <div class="ledger-meta">
                ${row('Status', `<span class="ledger-tag${st.key === 'active' ? ' ledger-tag-live' : ' ledger-tag-off'}">${esc(st.label)}</span>`)}
                ${row('Discount', `${esc(fmtPct(c.pct))}%`)}
                ${row('Applies to', esc(appliesLabel(c.applies_to)))}
                ${row('Last valid day', c.valid_until ? `${esc(fmtYmd(c.valid_until))} <span class="ledger-muted">(Kuwait time)</span>` : '<span class="ledger-muted">No expiry</span>')}
                ${row('Most uses', c.max_uses !== null && c.max_uses !== undefined ? esc(String(c.max_uses)) : '<span class="ledger-muted">No limit</span>')}
                ${row('Once per student', c.once_per_student ? 'Yes' : 'No')}
                ${row('First class only', c.first_class_only ? 'Yes' : 'No')}
                ${row('Students', students)}
                ${row('Uses', `${esc(usesText(c))}${releasedText(c) ? ` · ${esc(releasedText(c))}` : ''}`)}
                ${row('Discount given', `${esc(fmtKwd(c.discount_given_kwd))} KWD`)}
                ${row('Note', c.note ? esc(c.note) : '<span class="ledger-muted">—</span>')}
                ${row('Created', esc(`${c.created_by_name || '—'} · ${fmt(c.created_at)}`))}
                ${row('Last changed', c.updated_at ? esc(`${c.updated_by_name || '—'} · ${fmt(c.updated_at)}`) : '<span class="ledger-muted">Never</span>')}
            </div>
            <h4 class="ledger-h4">Uses</h4>
            <p class="ledger-muted">${esc(COPY.stateHelp)}</p>
            <p class="ledger-muted">${esc(COPY.unknownHelp)}</p>
            ${usesBlock}
        </div>`;
    }
    // The code form (modal body). `f` = the form state.
    function codeFormHtml(f) {
        const locked = !!f.textLocked;
        const chips = (f.customers || []).map((c) => `<span class="ledger-active-chip promo-cust-chip">${esc(c.name || '—')}${c.phone_tail ? ` <span class="ledger-muted">•••${esc(c.phone_tail)}</span>` : ''}
            <button type="button" class="ledger-chip-x" data-pr-act="cust-remove" data-id="${esc(c.id)}" aria-label="${esc('Remove ' + (c.name || 'student'))}">✕</button></span>`).join('');
        const results = (f.searchResults || []).filter((c) => !(f.customers || []).some((x) => x.id === c.id));
        return `<div class="promo-form">
            <label class="ledger-field ledger-field-block"><span>Code *</span>
                <input type="text" class="filter-input no-icon promo-code-input" id="promoFormCode" value="${esc(f.code || '')}" maxlength="40" autocomplete="off" spellcheck="false" placeholder="e.g. RAMADAN20"${locked ? ' disabled' : ''}>
                <span class="promo-field-hint">${esc(locked ? COPY.codeLocked : 'Letters and digits, 3 to 24 (spaces and hyphens are dropped). It cannot start with JR — that is the shape of a student\'s referral code.')}</span></label>
            <div class="ledger-filters">
                <label class="ledger-field"><span>Discount (%) *</span>
                    <input type="text" class="filter-input no-icon promo-num-input" id="promoFormPct" value="${esc(f.pct || '')}" inputmode="decimal" autocomplete="off" placeholder="e.g. 20"></label>
                <label class="ledger-field"><span>Applies to</span>
                    <select class="filter-select" id="promoFormApplies">${['classes', 'bundles', 'both'].map((a) => `<option value="${a}"${f.applies_to === a ? ' selected' : ''}>${esc(APPLIES_LABEL[a])}</option>`).join('')}</select></label>
                <label class="ledger-field"><span>Last valid day</span>
                    <input type="date" class="filter-input filter-date" id="promoFormUntil" value="${esc(f.valid_until || '')}"></label>
                <label class="ledger-field"><span>Most uses</span>
                    <input type="text" class="filter-input no-icon promo-num-input" id="promoFormMax" value="${esc(f.max_uses || '')}" inputmode="numeric" autocomplete="off" placeholder="No limit"></label>
            </div>
            <p class="promo-field-hint">The last valid day is in Kuwait time (empty: no expiry). Most uses counts reserved and paid uses (empty: no limit).</p>
            <label class="promo-check"><input type="checkbox" id="promoFormOnce"${f.once_per_student ? ' checked' : ''}> Once per student</label>
            <label class="promo-check"><input type="checkbox" id="promoFormFirst"${f.first_class_only && f.applies_to !== 'bundles' ? ' checked' : ''}${f.applies_to === 'bundles' ? ' disabled' : ''}> First class only <span class="ledger-muted">(classes — a student with an earlier class, imported ones included, is refused)</span></label>
            <div class="ledger-field ledger-field-block promo-cust-picker"><span>Only these students</span>
                <div class="ledger-active promo-cust-chips" id="promoFormChips">${chips || '<span class="ledger-muted">Any student</span>'}</div>
                <input type="search" class="filter-input no-icon" id="promoFormSearch" value="${esc(f.search || '')}" autocomplete="off" placeholder="Search a student by name or phone (2+ characters)">
                ${results.length ? `<div class="promo-cust-results" id="promoFormResults">${results.map((c) => `<button type="button" class="action-btn ledger-small" data-pr-act="cust-add" data-id="${esc(c.id)}">+ ${esc(c.name || '—')}${c.phone_tail ? ` •••${esc(c.phone_tail)}` : ''}</button>`).join('')}</div>`
                    : (f.search && String(f.search).trim().length >= 2 && f.searched ? '<p class="ledger-muted">No student found.</p>' : '')}
                <span class="promo-field-hint">Empty: any student may use the code. A student not on the list is told the code is not valid — exactly as for a made-up code.</span></div>
            <label class="ledger-field ledger-field-block"><span>Note</span>
                <textarea class="filter-input no-icon ledger-textarea" id="promoFormNote" maxlength="${NOTE_MAX}" rows="2" placeholder="For staff only">${esc(f.note || '')}</textarea></label>
            <p class="ledger-error" id="promoFormError" role="alert">${esc(f.error || '')}</p>
        </div>`;
    }

    // The customer page's Referral value. `canDisable` = the account holds
    // `accounting` (PATCH /api/promo/referral-codes is accounting-only). No KWD —
    // a `customers`-only account reads it (plan §6).
    function referralRowHtml(st, canDisable) {
        if (st.error) return `<span class="ledger-muted">${esc(st.error)}</span>`;
        if (!st.data) return '<span class="ledger-muted">Loading…</span>';
        const d = st.data;
        if (!d.code) {
            return `<span class="ledger-muted">No referral code yet.</span>
                <button type="button" class="action-btn ledger-small" data-prc="create">Create code</button>`;
        }
        const disabledTag = d.disabled ? ' <span class="ledger-tag ledger-tag-off">Disabled — new friends cannot use it</span>' : '';
        let door = '';
        if (canDisable) {
            if (st.confirming) {
                door = `<div class="promo-cust-disable">
                    <label class="ledger-field ledger-field-block"><span>Why is this code being disabled? *</span>
                        <input type="text" class="filter-input no-icon" id="promoCustReason" maxlength="${REASON_MAX}" autocomplete="off" placeholder="e.g. shared on a public forum"></label>
                    <p class="ledger-muted">New friends can no longer use it. Rewards it already earned stay usable.</p>
                    <div class="ledger-actions"><button type="button" class="action-btn disconnect-btn ledger-small" data-prc="disable-go">Disable the code</button>
                        <button type="button" class="action-btn ledger-small" data-prc="disable-cancel">Cancel</button></div>
                    ${st.actError ? `<p class="ledger-error" role="alert">${esc(st.actError)}</p>` : ''}</div>`;
            } else {
                door = d.disabled
                    ? '<button type="button" class="action-btn ledger-small" data-prc="enable">Enable code</button>'
                    : '<button type="button" class="action-btn ledger-small disconnect-btn" data-prc="disable">Disable code</button>';
            }
        }
        return `<span class="promo-cust-code"><code class="ledger-mono">${esc(d.code)}</code>
            <button type="button" class="action-btn copy-btn ledger-small" data-prc="copy">Copy</button>${disabledTag}</span>
            <div class="ledger-row-note">${esc(referralCountsText(d))}</div>
            ${door ? `<div class="promo-cust-door">${door}</div>` : ''}
            ${!st.confirming && st.actError ? `<p class="ledger-error" role="alert">${esc(st.actError)}</p>` : ''}`;
    }
    const PURE = {
        APPLIES_LABEL, USE_STATE, FRIEND_STATE, REWARD_STATE, CODE_FILTERS, REF_FILTERS, COPY,
        esc, fmtKwd, fmtPct, fmtYmd, appliesLabel, usesTotal, codeStatus, usesText, releasedText, validUntilText,
        ruleTags, useCostText, useFiguresText, chipHtml, lastChangedText, numbersBody, codeBody, referralCountsText,
        settingsHtml, codesHtml, referralsHtml, pageHtml, codeDetailHtml, codeFormHtml, referralRowHtml,
    };
    if (typeof module !== 'undefined' && module.exports && typeof window === 'undefined') { module.exports = PURE; return; }

    // ══════════════════════════════ the DOM layer ══════════════════════════════
    const window_ = root;
    const document_ = root.document;
    if (!document_ || window_.JamPromo) return;
    const $ = (id) => document_.getElementById(id);

    const model = {
        me: null, canRead: false, canWrite: false, fatal: null, todayYmd: '',
        settings: null, settingsError: null, form: {}, switchBusy: false, switchPending: {}, switchErrors: {},
        numbersBusy: false, numbersError: '',
        codes: null, codesError: null, codeFilter: 'all',
        referrals: null, refError: null, refFilter: 'all',
    };
    let wired = null;
    let loadGen = 0;
    let meLoad = null;

    function fmt(iso) {
        const K = window_.KwTime;
        if (!iso) return '';
        return K && typeof K.fmt === 'function'
            ? K.fmt(iso, { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
            : String(iso);
    }
    function todayYmd() {
        const K = window_.KwTime;
        return K && typeof K.todayYmd === 'function' ? K.todayYmd() : new Date().toISOString().slice(0, 10);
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
    // THE innerHTML sink: every caller passes markup built above (esc()'d).
    function paint(el, html) { if (el) el.innerHTML = html; }

    function hasArea(a) {
        const me = model.me;
        if (!me) return false;
        if (me.full_access === true) return true;
        return Array.isArray(me.areas) && me.areas.indexOf(a) >= 0;
    }
    // Links to the panel's own deep links (admin.js runDeepLinks), offered only
    // where the account may open them (DEEPLINK_AREA) — a link that only answers
    // "you do not have access" is a door that looks dead.
    function links() {
        return {
            customer: hasArea('customers') ? (id) => '/?customer=' + encodeURIComponent(id) : null,
            appt: hasArea('appointments') ? (id) => '/?appt=' + encodeURIComponent(id) : null,
            paylink: hasArea('payments') ? (id) => '/?paylink=' + encodeURIComponent(id) : null,
        };
    }
    function loadMe() {
        if (meLoad) return meLoad;
        meLoad = (async () => {
            let r = null;
            try { r = await call('GET', '/api/admin/me'); } catch (e) { meLoad = null; return false; }
            if (!r || !r.ok || !r.json) { meLoad = null; return false; }
            model.me = r.json;
            model.canRead = hasArea('accounting') || hasArea('payments');
            model.canWrite = hasArea('accounting');
            return true;
        })();
        return meLoad;
    }

    function host() {
        let h = $('promoRoot');
        if (!h) {
            const sub = $('acct-promo');
            if (!sub) return null;
            h = document_.createElement('div');
            h.className = 'promo-root';
            h.id = 'promoRoot';
            sub.appendChild(h);
        }
        if (wired !== h) {
            h.addEventListener('click', onClick);
            h.addEventListener('change', onChange);
            h.addEventListener('input', onInput);
            wired = h;
        }
        return h;
    }
    function render() {
        const h = host();
        if (!h) return;
        model.todayYmd = todayYmd();
        // Keep a half-typed number across a re-render (switch answers re-render the card).
        paint(h, pageHtml(model, fmt, links()));
    }

    async function loadSettings(gen) {
        let r = null;
        try { r = await call('GET', '/api/promo/settings'); } catch (e) { return; }
        if (gen !== loadGen) return;
        if (!r || !r.ok || !r.json) { model.settingsError = errOf(r, 'Could not load the settings.'); model.settings = null; return; }
        model.settingsError = null;
        model.settings = r.json;
    }
    async function loadCodes(gen) {
        let r = null;
        try { r = await call('GET', '/api/promo/codes?status=' + encodeURIComponent(model.codeFilter)); } catch (e) { return; }
        if (gen !== loadGen) return;
        if (!r || !r.ok || !r.json || !Array.isArray(r.json.codes)) { model.codesError = errOf(r, 'Could not load the codes.'); model.codes = null; return; }
        model.codesError = null;
        model.codes = r.json.codes;
    }
    async function loadReferrals(gen) {
        let r = null;
        try { r = await call('GET', '/api/promo/referrals?status=' + encodeURIComponent(model.refFilter)); } catch (e) { return; }
        if (gen !== loadGen) return;
        if (!r || !r.ok || !r.json || !Array.isArray(r.json.referrals)) { model.refError = errOf(r, 'Could not load the referrals.'); model.referrals = null; return; }
        model.refError = null;
        model.referrals = r.json.referrals;
    }
    async function load() {
        const gen = ++loadGen;
        render();
        const ok = await loadMe();
        if (gen !== loadGen) return;
        if (!ok) { model.fatal = COPY.loadFail; render(); return; }
        model.fatal = null;
        if (!model.canRead) { model.fatal = 'This account cannot see the promo codes.'; render(); return; }
        await Promise.all([loadSettings(gen), loadCodes(gen), loadReferrals(gen)]);
        if (gen !== loadGen) return;
        render();
    }
    async function show() {
        if (!host()) return;
        model.switchErrors = {};
        model.numbersError = '';
        model.form = {};
        await load();
    }

    // ── the switches (each saves at once; a refusal puts the switch back) ──
    async function flipSwitch(key) {
        if (!model.canWrite || model.switchBusy || !model.settings) return;
        const want = model.settings[key] !== true;
        model.switchBusy = true;
        model.switchPending = { [key]: want };
        model.switchErrors = {};
        render();
        let r = null;
        try { r = await call('PUT', '/api/promo/settings', { [key]: want }); } catch (e) { model.switchBusy = false; return; }
        model.switchBusy = false;
        model.switchPending = {};
        if (!r || !r.ok || !r.json) {
            model.switchErrors = { [key]: errOf(r, 'The change could not be saved.') };
            render();
            focusIn(`[data-pr-switch="${key}"]`);
            return;
        }
        model.settings = r.json;
        render();
        focusIn(`[data-pr-switch="${key}"]`);
        const label = key === 'promo_enabled' ? 'Promo codes' : 'Referrals';
        toast(`${label} ${want ? 'on' : 'off'}.`);
    }
    async function saveNumbers() {
        if (!model.canWrite || model.numbersBusy || !model.settings) return;
        const form = {};
        ['promo_default_pct', 'friend_pct', 'referrer_pct', 'referral_max_rewards'].forEach((k) => {
            form[k] = model.form[k] !== undefined ? model.form[k] : numberValue(model.settings[k]);
        });
        model.numbersBusy = true;
        model.numbersError = '';
        render();
        let r = null;
        try { r = await call('PUT', '/api/promo/settings', numbersBody(form)); } catch (e) { model.numbersBusy = false; return; }
        model.numbersBusy = false;
        if (!r || !r.ok || !r.json) {
            model.numbersError = errOf(r, 'The numbers could not be saved.');
            render();
            return;
        }
        model.settings = r.json;
        model.form = {};
        render();
        toast('Saved.');
    }

    function focusIn(sel) {
        const h = host();
        const el = h && h.querySelector(sel);
        if (el) { try { el.focus({ preventScroll: true }); } catch (_) { el.focus(); } }
    }
    function findCode(id) { return (model.codes || []).find((c) => c.id === id) || null; }

    function onClick(ev) {
        const sw = ev.target.closest('[data-pr-switch]');
        if (sw) { if (!sw.disabled) flipSwitch(sw.dataset.prSwitch); return; }
        const a = ev.target.closest('[data-pr-act]');
        if (!a) return;
        const act = a.dataset.prAct;
        const id = a.dataset.id;
        if (act === 'save-numbers') saveNumbers();
        else if (act === 'new-code') openCodeForm(null);
        else if (act === 'open-code') openCodeDetail(id);
        else if (act === 'edit-code') openCodeForm(id);
        else if (act === 'disable-code') confirmDisableCode(findCode(id));
        else if (act === 'enable-code') setCodeActive(id, true);
        else if (act === 'disable-ref') openDisableReferral(id);
    }
    function onChange(ev) {
        const f = ev.target.closest('[data-pr-filter]');
        if (!f) return;
        if (f.id === 'promoCodeFilter') { model.codeFilter = f.value; model.codes = null; reloadPart('codes'); }
        else if (f.id === 'promoRefFilter') { model.refFilter = f.value; model.referrals = null; reloadPart('referrals'); }
    }
    function onInput(ev) {
        const n = ev.target.closest('[data-pr-num]');
        if (n) model.form[n.dataset.prNum] = n.value;
    }
    async function reloadPart(which) {
        const gen = loadGen;
        render();
        if (which === 'codes') await loadCodes(gen); else await loadReferrals(gen);
        if (gen !== loadGen) return;
        render();
    }

    // ══════════════════════════ the modal (one, reused) ══════════════════════════
    // Appended LAST in <body>, so it paints above the panel (equal z-index, later in
    // DOM order — the tags.js precedent). Its class is `.modal-overlay`, so the
    // live lists pause while it is open (admin.js LIVE_BLOCKERS). admin.js's own
    // Escape chain does not know it, so this file listens in the CAPTURE phase and
    // stops the key while the modal is open (the Run 16 "Escape closed the wrong
    // window" defect).
    let modal = null;
    let modalCtx = null;   // { kind: 'detail'|'form'|'disable-code'|'disable-ref', … }
    const CLOSE_SVG = '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>';
    function ensureModal() {
        if (modal) return modal;
        modal = document_.createElement('div');
        modal.className = 'modal-overlay';
        modal.id = 'promoModal';
        paint(modal, '<div class="modal-content detail-modal-content promo-modal-content" role="dialog" aria-modal="true" aria-labelledby="promoModalTitle">'
            + '<div class="detail-header"><h2 class="modal-title" id="promoModalTitle"></h2>'
            + `<button type="button" class="modal-close" id="promoModalClose" aria-label="Close">${CLOSE_SVG}</button></div>`
            + '<div class="detail-body" id="promoModalBody"></div>'
            + '<div class="detail-footer" id="promoModalFooter"></div></div>');
        document_.body.appendChild(modal);
        modal.addEventListener('click', (e) => { if (e.target === modal) closeModal(); });
        $('promoModalClose').addEventListener('click', closeModal);
        modal.addEventListener('click', onModalClick);
        modal.addEventListener('input', onModalInput);
        modal.addEventListener('change', onModalChange);
        return modal;
    }
    function modalOpen() { return !!(modal && modal.classList.contains('active')); }
    function openModal(title, bodyHtml, footHtml, ctx) {
        ensureModal();
        modalCtx = ctx;
        $('promoModalTitle').textContent = title;
        paint($('promoModalBody'), bodyHtml);
        paint($('promoModalFooter'), footHtml);
        modal.classList.add('active');
    }
    function closeModal() {
        if (modal) modal.classList.remove('active');
        modalCtx = null;
        clearTimeout(searchTimer);
    }
    document_.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && modalOpen()) { e.stopPropagation(); e.preventDefault(); closeModal(); }
    }, true);
    function modalError(msg) { const el = $('promoFormError'); if (el) el.textContent = msg || ''; }
    function setBusy(btnId, busy, label) {
        const b = $(btnId);
        if (!b) return;
        b.disabled = !!busy;
        if (label) b.textContent = label;
    }

    // ── the code detail ──
    async function openCodeDetail(id) {
        const c = findCode(id);
        openModal(c ? `Promo code ${c.code}` : 'Promo code', '<p class="ledger-muted">Loading…</p>', '<span></span><button type="button" class="modal-btn" data-pr-m="close">Close</button>', { kind: 'detail', id });
        let r = null;
        try { r = await call('GET', '/api/promo/codes/' + encodeURIComponent(id)); } catch (e) { return; }
        if (!modalCtx || modalCtx.kind !== 'detail' || modalCtx.id !== id) return;
        if (!r || !r.ok || !r.json || !r.json.code) {
            paint($('promoModalBody'), `<p class="ledger-error">${esc(errOf(r, 'Could not load the code.'))}</p>`);
            return;
        }
        const d = r.json;
        modalCtx.detail = d;
        model.todayYmd = todayYmd();
        $('promoModalTitle').textContent = `Promo code ${d.code.code}`;
        paint($('promoModalBody'), codeDetailHtml(d, model, fmt, links()));
        const w = model.canWrite;
        paint($('promoModalFooter'), (w ? `<div class="ledger-actions"><button type="button" class="action-btn" data-pr-m="edit">Edit</button>
            ${d.code.active ? '<button type="button" class="action-btn disconnect-btn" data-pr-m="disable">Disable</button>' : '<button type="button" class="action-btn" data-pr-m="enable">Enable</button>'}</div>` : '<span></span>')
            + '<button type="button" class="modal-btn" data-pr-m="close">Close</button>');
    }

    // ── the code form (create / edit) ──
    let searchTimer = null;
    let searchGen = 0;
    async function openCodeForm(id) {
        if (!model.canWrite) return;
        const f = { error: '', search: '', searchResults: [], searched: false, customers: [], originalCustomers: [] };
        let original = null;
        if (id) {
            let r = null;
            try { r = await call('GET', '/api/promo/codes/' + encodeURIComponent(id)); } catch (e) { return; }
            if (!r || !r.ok || !r.json || !r.json.code) { toast(errOf(r, 'Could not load the code.'), 'warn'); return; }
            original = r.json.code;
            Object.assign(f, {
                code: original.code, pct: fmtPct(original.pct), applies_to: original.applies_to,
                valid_until: original.valid_until || '', max_uses: original.max_uses === null ? '' : String(original.max_uses),
                once_per_student: original.once_per_student, first_class_only: original.first_class_only, note: original.note || '',
                customers: (r.json.customers || []).slice(), originalCustomers: (r.json.customers || []).slice(),
                textLocked: usesTotal(original) > 0,
            });
        } else {
            const d = model.settings && model.settings.promo_default_pct;
            Object.assign(f, { code: '', pct: d === null || d === undefined ? '' : fmtPct(d), applies_to: 'classes', valid_until: '', max_uses: '',
                once_per_student: false, first_class_only: false, note: '' });
        }
        openModal(original ? `Edit ${original.code}` : 'New promo code', codeFormHtml(f),
            `<button type="button" class="modal-btn" data-pr-m="close">Cancel</button>
             <button type="button" class="action-btn gdrive-btn" id="promoFormSave" data-pr-m="save-code">${original ? 'Save' : 'Create the code'}</button>`,
            { kind: 'form', id: id || null, original, form: f });
        const first = $(original && f.textLocked ? 'promoFormPct' : 'promoFormCode');
        if (first) { try { first.focus({ preventScroll: true }); } catch (_) { first.focus(); } }
    }
    // Read the inputs back into the form state (the chips/results live in state).
    function readForm() {
        const f = modalCtx && modalCtx.form;
        if (!f) return null;
        const v = (id) => { const el = $(id); return el ? el.value : ''; };
        f.code = f.textLocked ? f.code : v('promoFormCode');
        f.pct = v('promoFormPct');
        f.applies_to = v('promoFormApplies') || 'classes';
        f.valid_until = v('promoFormUntil');
        f.max_uses = v('promoFormMax');
        f.once_per_student = !!($('promoFormOnce') && $('promoFormOnce').checked);
        f.first_class_only = f.applies_to !== 'bundles' && !!($('promoFormFirst') && $('promoFormFirst').checked);
        f.note = v('promoFormNote');
        f.search = v('promoFormSearch');
        return f;
    }
    function repaintForm(focusId) {
        const f = modalCtx && modalCtx.form;
        if (!f) return;
        paint($('promoModalBody'), codeFormHtml(f));
        if (focusId) {
            const el = $(focusId);
            if (el) {
                try { el.focus({ preventScroll: true }); } catch (_) { el.focus(); }
                if (focusId === 'promoFormSearch' && typeof el.setSelectionRange === 'function') { const n = el.value.length; try { el.setSelectionRange(n, n); } catch (_) { /* search inputs */ } }
            }
        }
    }
    function scheduleSearch() {
        clearTimeout(searchTimer);
        searchTimer = setTimeout(runSearch, 250);
    }
    async function runSearch() {
        const ctx = modalCtx;
        const f = ctx && ctx.form;
        if (!f) return;
        const q = String(f.search || '').trim();
        const gen = ++searchGen;
        if (q.length < 2) { f.searchResults = []; f.searched = false; readForm(); repaintForm('promoFormSearch'); return; }
        let r = null;
        try { r = await call('GET', '/api/promo/customer-search?q=' + encodeURIComponent(q)); } catch (e) { return; }
        if (gen !== searchGen || modalCtx !== ctx) return;
        readForm();
        f.searchResults = r && r.ok && r.json && Array.isArray(r.json.customers) ? r.json.customers : [];
        f.searched = true;
        if (!(r && r.ok)) f.error = errOf(r, 'The search failed.');
        repaintForm('promoFormSearch');
    }
    async function saveCode() {
        const ctx = modalCtx;
        const f = readForm();
        if (!f || ctx.busy) return;
        const body = codeBody(f, ctx.original);
        if (ctx.original && !Object.keys(body).length) { closeModal(); return; }
        ctx.busy = true;
        setBusy('promoFormSave', true, 'Saving…');
        modalError('');
        let r = null;
        try {
            r = ctx.original
                ? await call('PATCH', '/api/promo/codes/' + encodeURIComponent(ctx.id), body)
                : await call('POST', '/api/promo/codes', body);
        } catch (e) { ctx.busy = false; return; }
        ctx.busy = false;
        if (modalCtx !== ctx) return;
        if (!r || !r.ok || !r.json || !r.json.code) {
            setBusy('promoFormSave', false, ctx.original ? 'Save' : 'Create the code');
            f.error = errOf(r, 'The code could not be saved.');
            modalError(f.error);
            return;
        }
        closeModal();
        toast(ctx.original ? `Saved ${r.json.code.code}.` : `Created ${r.json.code.code}.`);
        reloadPart('codes');
    }

    // ── disable / enable a code ──
    function confirmDisableCode(c) {
        if (!c || !model.canWrite) return;
        openModal(`Disable ${c.code}?`, `<p>${esc(COPY.disableCodeText)}</p><p class="ledger-error" id="promoFormError" role="alert"></p>`,
            `<button type="button" class="modal-btn" data-pr-m="close">Keep it</button>
             <button type="button" class="action-btn disconnect-btn" id="promoDisableGo" data-pr-m="disable-go">Disable the code</button>`,
            { kind: 'disable-code', id: c.id, code: c.code });
        const k = modal.querySelector('[data-pr-m="close"]');
        if (k) k.focus();
    }
    async function setCodeActive(id, active) {
        if (!model.canWrite) return;
        let r = null;
        try { r = await call('PATCH', '/api/promo/codes/' + encodeURIComponent(id), { active }); } catch (e) { return; }
        if (!r || !r.ok || !r.json || !r.json.code) {
            if (modalOpen() && $('promoFormError')) modalError(errOf(r, 'The change could not be saved.'));
            else toast(errOf(r, 'The change could not be saved.'), 'warn');
            return false;
        }
        toast(active ? `${r.json.code.code} is active again.` : `${r.json.code.code} is disabled.`);
        reloadPart('codes');
        return true;
    }

    // ── disable a referral (reason required) ──
    function openDisableReferral(id) {
        const r = (model.referrals || []).find((x) => x.id === id);
        if (!r || !model.canWrite) return;
        const who = `${r.referrer && r.referrer.name ? r.referrer.name : 'A student'} referred ${r.friend && r.friend.name ? r.friend.name : 'a friend'} with code ${r.code}.`;
        openModal('Disable this referral?', `<p>${esc(who)}</p><p>${esc(COPY.disableRefText)}</p>
            <label class="ledger-field ledger-field-block"><span>Reason *</span>
                <textarea class="filter-input no-icon ledger-textarea" id="promoRefReason" rows="2" maxlength="${REASON_MAX}" placeholder="e.g. the same household"></textarea></label>
            <p class="ledger-error" id="promoFormError" role="alert"></p>`,
            `<button type="button" class="modal-btn" data-pr-m="close">Cancel</button>
             <button type="button" class="action-btn disconnect-btn" id="promoRefGo" data-pr-m="disable-ref-go">Disable the referral</button>`,
            { kind: 'disable-ref', id });
        const t = $('promoRefReason');
        if (t) t.focus();
    }
    async function disableReferralGo() {
        const ctx = modalCtx;
        if (!ctx || ctx.busy) return;
        const reason = ($('promoRefReason') && $('promoRefReason').value || '').trim();
        if (reason.length < REASON_MIN) { modalError(`Write a reason (${REASON_MIN} to ${REASON_MAX} characters).`); return; }
        ctx.busy = true;
        setBusy('promoRefGo', true, 'Disabling…');
        let r = null;
        try { r = await call('POST', '/api/promo/referrals/' + encodeURIComponent(ctx.id) + '/disable', { reason }); } catch (e) { ctx.busy = false; return; }
        ctx.busy = false;
        if (modalCtx !== ctx) return;
        if (!r || !r.ok) { setBusy('promoRefGo', false, 'Disable the referral'); modalError(errOf(r, 'The referral could not be disabled.')); return; }
        closeModal();
        toast('Referral disabled — no reward for this friend.');
        reloadPart('referrals');
    }

    function onModalClick(ev) {
        const ctx = modalCtx;
        const b = ev.target.closest('[data-pr-m],[data-pr-act]');
        if (!b || !ctx) return;
        const m = b.dataset.prM;
        if (m === 'close') { closeModal(); return; }
        if (m === 'save-code') { saveCode(); return; }
        if (m === 'edit') { const id = ctx.id; closeModal(); openCodeForm(id); return; }
        if (m === 'disable') { const c = ctx.detail && ctx.detail.code; closeModal(); confirmDisableCode(c); return; }
        if (m === 'enable') { const id = ctx.id; setCodeActive(id, true).then((ok) => { if (ok) closeModal(); }); return; }
        if (m === 'disable-go') {
            if (ctx.busy) return;
            ctx.busy = true;
            setBusy('promoDisableGo', true, 'Disabling…');
            setCodeActive(ctx.id, false).then((ok) => {
                ctx.busy = false;
                if (ok) closeModal(); else setBusy('promoDisableGo', false, 'Disable the code');
            });
            return;
        }
        if (m === 'disable-ref-go') { disableReferralGo(); return; }
        const act = b.dataset.prAct;
        if (ctx.kind === 'form' && (act === 'cust-add' || act === 'cust-remove')) {
            const f = readForm();
            if (act === 'cust-add') {
                const c = (f.searchResults || []).find((x) => x.id === b.dataset.id);
                if (c && !f.customers.some((x) => x.id === c.id)) f.customers.push(c);
            } else {
                f.customers = f.customers.filter((x) => x.id !== b.dataset.id);
            }
            repaintForm('promoFormSearch');
        }
    }
    function onModalInput(ev) {
        if (!modalCtx || modalCtx.kind !== 'form') return;
        if (ev.target.id === 'promoFormSearch') { modalCtx.form.search = ev.target.value; scheduleSearch(); }
    }
    function onModalChange(ev) {
        if (!modalCtx || modalCtx.kind !== 'form') return;
        if (ev.target.id === 'promoFormApplies') {
            // "First class only" belongs to classes — the box goes grey for a
            // bundles-only code (the server refuses the pair, FIRST_BUNDLES_ERR).
            readForm();
            repaintForm('promoFormApplies');
        }
    }

    // ══════════════════════ the customer page's Referral line ══════════════════════
    let custObs = null;
    let custScheduled = false;
    function custSchedule() {
        if (custScheduled) return;
        custScheduled = true;
        const run = () => { custScheduled = false; ensureReferralRow(); };
        if (typeof window_.requestAnimationFrame === 'function' && !document_.hidden) window_.requestAnimationFrame(run);
        else setTimeout(run, 0);
    }
    const custState = { id: null, data: null, error: null, confirming: false, actError: '', busy: false, gen: 0 };
    function paintReferralRow() {
        const row = $('custReferralRow');
        if (!row || row.dataset.customerId !== custState.id) return;
        paint(row.querySelector('.detail-value'), referralRowHtml(custState, hasArea('accounting')));
    }
    async function ensureReferralRow() {
        const body = $('custDetailBody');
        const slot = $('custTagsSlot');
        if (!body || !slot || !body.contains(slot)) return;
        const id = slot.dataset.customerId || '';
        if (!id) return;
        const grid = body.querySelector('.detail-grid');
        if (!grid) return;
        const existing = $('custReferralRow');
        if (existing && grid.contains(existing) && existing.dataset.customerId === id) return;
        const ok = await loadMe();
        if (!ok || !hasArea('customers')) return;
        // The page may have been re-rendered while /api/admin/me answered.
        if ($('custReferralRow') && $('custReferralRow').dataset.customerId === id && grid.isConnected) return;
        if (!grid.isConnected) { custSchedule(); return; }
        const row = document_.createElement('div');
        row.className = 'detail-row promo-cust-row';
        row.id = 'custReferralRow';
        row.dataset.customerId = id;
        paint(row, '<div class="detail-label">Referral</div><div class="detail-value"></div>');
        grid.appendChild(row);
        row.addEventListener('click', onCustClick);
        Object.assign(custState, { id, data: null, error: null, confirming: false, actError: '', busy: false });
        paintReferralRow();
        loadReferralRow(id);
    }
    async function loadReferralRow(id) {
        const gen = ++custState.gen;
        let r = null;
        try { r = await call('GET', '/api/customers/' + encodeURIComponent(id) + '/referral'); } catch (e) { return; }
        if (gen !== custState.gen || custState.id !== id) return;
        if (!r || !r.ok || !r.json) { custState.error = errOf(r, 'Could not load the referral code.'); custState.data = null; }
        else { custState.error = null; custState.data = r.json; }
        paintReferralRow();
    }
    async function copyText(text) {
        try {
            if (window_.navigator.clipboard && typeof window_.navigator.clipboard.writeText === 'function') {
                await window_.navigator.clipboard.writeText(text);
                return true;
            }
        } catch (_) { /* fall through */ }
        try {
            const ta = document_.createElement('textarea');
            ta.value = text;
            ta.setAttribute('readonly', '');
            ta.style.position = 'fixed';
            ta.style.opacity = '0';
            document_.body.appendChild(ta);
            ta.select();
            const ok = document_.execCommand('copy');
            ta.remove();
            return ok;
        } catch (_) { return false; }
    }
    async function onCustClick(ev) {
        const b = ev.target.closest('[data-prc]');
        if (!b || custState.busy) return;
        const id = custState.id;
        const act = b.dataset.prc;
        if (act === 'copy') {
            const code = custState.data && custState.data.code;
            if (!code) return;
            toast((await copyText(code)) ? `Copied ${code}.` : `Could not copy — the code is ${code}.`);
            return;
        }
        if (act === 'disable') { custState.confirming = true; custState.actError = ''; paintReferralRow(); const i = $('promoCustReason'); if (i) i.focus(); return; }
        if (act === 'disable-cancel') { custState.confirming = false; custState.actError = ''; paintReferralRow(); return; }
        custState.busy = true;
        custState.actError = '';
        let r = null;
        try {
            if (act === 'create') r = await call('POST', '/api/customers/' + encodeURIComponent(id) + '/referral');
            else if (act === 'enable') r = await call('PATCH', '/api/promo/referral-codes/' + encodeURIComponent(id), { disabled: false });
            else if (act === 'disable-go') {
                const reason = ($('promoCustReason') && $('promoCustReason').value || '').trim();
                if (reason.length < REASON_MIN) { custState.busy = false; custState.actError = `Write a reason (${REASON_MIN} to ${REASON_MAX} characters).`; paintReferralRow(); return; }
                r = await call('PATCH', '/api/promo/referral-codes/' + encodeURIComponent(id), { disabled: true, reason });
            } else { custState.busy = false; return; }
        } catch (e) { custState.busy = false; return; }
        custState.busy = false;
        if (custState.id !== id) return;
        if (!r || !r.ok) { custState.actError = errOf(r, 'The change could not be saved.'); paintReferralRow(); return; }
        custState.confirming = false;
        toast(act === 'create' ? `Referral code ${r.json && r.json.code ? r.json.code : ''} created.` : act === 'enable' ? 'Referral code enabled.' : 'Referral code disabled.');
        loadReferralRow(id);
    }
    function mountCustomerObserver() {
        const body = $('custDetailBody');
        if (!body || custObs) return;
        custObs = new window_.MutationObserver(custSchedule);
        custObs.observe(body, { childList: true });
        custSchedule();
    }

    function init() {
        mountCustomerObserver();
        // deferred or not: if admin.js already opened this sub-tab before this file
        // ran, catch up now (the paylockspanel.js / acctsettings.js precedent).
        const sub = $('acct-promo');
        const view = $('view-accounting');
        if (sub && sub.classList.contains('active') && view && view.classList.contains('active')) show();
    }
    window_.JamPromo = {
        show() { show(); },
        _model: model,
    };
    if (document_.readyState === 'loading') document_.addEventListener('DOMContentLoaded', init); else init();
})(typeof window !== 'undefined' ? window : globalThis);
