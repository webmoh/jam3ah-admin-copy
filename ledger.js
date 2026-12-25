/* ═══════════════════════════════════════════════════════════════════════════
   ledger.js — Accounting → Ledger (Run 46, E3): the double-entry books.

   Screens, in the order an accountant meets them:
     • Set up the books (FULL ACCESS ONLY, and only while the books are not set
       up): the 1 November 2026 cutover with Odoo's opening balances —
       start date → review → opening balances → Post (plan §A.9, AM26–AM28).
     • Journal (list + one entry, deep link /?journal=<entry id>),
     • Trial balance, • Accounts (the chart + one account's statement),
     • Health (drift, integrity guards, the breaker, counters, stuck events,
       Sync now, and — full access — Reset the books),
     • Held ("Recorded after setup, belongs before it" — AM5/AM19 decisions),
     • Run 48: Periods (close a month after a checklist; reopen the latest with a
       reason), "+ Journal entry" (the served templates; Reverse… on a hand-made
       entry) and the Audit log (fin_audit, formatted by field, never as JSON).
   Everything is served by /api/ledger/* (routes/ledger.js, E2), every row of it
   `accounting` (planning/run46-contract.md §5). This file only READS those
   payloads and POSTS what the operator decided; it computes no figure of the
   books itself. The two things it does work out — the per-row difference an
   Odoo figure makes, and the Opening balance equity line that follows from
   them — are previews; the server posts the real lines.

   ── DORMANT UNTIL THE WIZARD RUNS (plan §A.8, binding) ──
   Before the books are set up this tab says "The books are not set up yet."
   and shows NO figure that could read as live books: no journal, no trial
   balance, no drift, no balances in the chart. The status line, the nav and
   every section are driven from ONE flag — health.set_up — read by
   isSetUp(), so they cannot disagree with each other.

   ── WHY admin.js CALLS IN (two one-line hooks), and nothing else ──
   admin.js owns the Accounting sub-tabs (ACCT_TAB_ORDER / acctTabOk / the
   landing rule). It calls window.JamLedger.show() from loadAcctSubtab() and
   window.JamLedger.openEntry(id) from the /?journal= deep link. Everything
   else — the markup, the modal, the Escape handling — lives here. The one
   container it renders into is #ledgerRoot inside #acct-ledger (admin.html).

   ── ESCAPE + XSS ──
   One overlay (#ledgerModal) appended LAST in <body>, so it paints above the
   panel's own windows. admin.js's Escape chain does not know it, so Escape is
   handled here in the CAPTURE phase while it is open (the tags.js precedent).
   Every server string reaches innerHTML through esc() — names, titles,
   descriptions, reasons, error sentences. Server error sentences are shown
   VERBATIM (planning/run46-contract.md §5.2), never re-typed here.

   The PURE layer (formatters, the wizard's gate and body, every renderer) has
   no DOM and is exported to Node for student-app/tests/run46-panel.test.js.
   ═══════════════════════════════════════════════════════════════════════════ */
(function (root) {
    'use strict';

    // ═══════════════════════════ the pure layer ═══════════════════════════
    // ⚠ ADMIN_TIMEZONE is Asia/Kuwait and the panel has no endpoint that reports
    // it (admin.js CAL_ORG_TZ says the same). Every date the books carry is an
    // org-local calendar date; if ADMIN_TIMEZONE ever moves, this follows.
    const ORG_TZ = 'Asia/Kuwait';
    const CONFIRM_SETUP = 'SET UP THE BOOKS';
    const CONFIRM_RESET = 'RESET THE BOOKS';
    const NOT_SET_UP = 'The books are not set up yet.';
    const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    const MON3 = MONTHS.map((m) => m.slice(0, 3));

    function esc(s) {
        if (s == null) return '';
        return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    }
    function isNum(n) { return n !== null && n !== undefined && n !== '' && !isNaN(Number(n)); }
    // Integer fils — the contract's unit (§4.1). Never compare KWD floats.
    function toFils(n) { return Math.round(Number(n) * 1000); }
    // Health lists the newest 50 stuck events in full; stuck_total counts them all.
    function stuckTotal(h) {
        const listed = Array.isArray(h && h.stuck_events) ? h.stuck_events.length : 0;
        return Math.max(listed, isNum(h && h.stuck_total) ? Number(h.stuck_total) : 0);
    }
    // "1,234.500" · "−3.000" (a real minus sign) · "—" for nothing.
    function fmtKwd(n) {
        if (!isNum(n)) return '—';
        const f = toFils(n);
        const abs = Math.abs(f);
        const whole = Math.floor(abs / 1000);
        const frac = String(abs % 1000).padStart(3, '0');
        const w = String(whole).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
        return (f < 0 ? '−' : '') + w + '.' + frac;
    }
    // What a person typed into an amount box. Commas are thousands separators;
    // at most three decimals (the fils); a leading minus is allowed only where
    // the caller says so (a student may open in credit).
    function parseKwd(raw, allowNegative) {
        const s = String(raw == null ? '' : raw).trim().replace(/,/g, '').replace(/−/g, '-');
        if (!s) return { empty: true };
        const m = /^(-)?(\d+)(?:\.(\d{1,3}))?$/.exec(s);
        if (!m) return { error: 'Enter an amount in KWD, for example 3250.750.' };
        if (m[1] && !allowNegative) return { error: 'This amount cannot be negative.' };
        const fils = (Number(m[2]) * 1000 + Number((m[3] || '').padEnd(3, '0'))) * (m[1] ? -1 : 1);
        return { fils, kwd: fils / 1000 };
    }
    // '2026-11-03' → '03 Nov 2026' — read off the string, never through a Date
    // (a bare date parsed by Date is UTC midnight: the day before, west of Greenwich).
    function ymdLabel(s) {
        const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s || ''));
        if (!m) return s ? String(s) : '—';
        return `${m[3]} ${MON3[Number(m[2]) - 1]} ${m[1]}`;
    }
    // '2026-11-01' → '1 November 2026'
    function ymdLong(s) {
        const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s || ''));
        if (!m) return s ? String(s) : '—';
        return `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]} ${m[1]}`;
    }
    // '2026-09' → 'September 2026'
    function monthLabel(s) {
        const m = /^(\d{4})-(\d{2})$/.exec(String(s || ''));
        return m ? `${MONTHS[Number(m[2]) - 1]} ${m[1]}` : (s ? String(s) : '—');
    }
    // A timestamp, in Kuwait time, with the zone named only by the caller.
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
    // Today, org-local, zero-padded 'YYYY-MM-DD'.
    function orgYmd(d) {
        try {
            return new Intl.DateTimeFormat('en-CA', { timeZone: ORG_TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d || new Date());
        } catch (_) {
            const x = d || new Date();
            return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
        }
    }
    // AM27: the start date is the default (1 November 2026) or a LATER first of a
    // month — never later than today. The default is always offered, so a page
    // opened in October still shows the date the books will start (with Post
    // disabled — the server says when it may be pressed, not this list).
    function cutoverOptions(defaultYmd, todayYmd) {
        const m = /^(\d{4})-(\d{2})-01$/.exec(String(defaultYmd || ''));
        if (!m) return defaultYmd ? [String(defaultYmd)] : [];
        const out = [String(defaultYmd)];
        let y = Number(m[1]); let mo = Number(m[2]);
        for (let i = 0; i < 36; i++) {
            mo += 1; if (mo > 12) { mo = 1; y += 1; }
            const ymd = `${y}-${String(mo).padStart(2, '0')}-01`;
            if (!todayYmd || ymd > String(todayYmd)) break;
            out.push(ymd);
        }
        return out;
    }

    // ── ONE label per check (Run 47, E4b) ──
    // The set-up wizard's review kinds (ledger/cutover.js BLOCKING_KINDS +
    // INFO_KINDS) and Health's counters (ledger/health.js ANOMALY_KEYS) share
    // five keys, and until Run 47 each list typed its own copy of the label —
    // two of them had already drifted ("Cancelled-class decision does not match
    // its money" in the wizard, "Decision no longer matches the money" in
    // Health, for the same key). Every label now lives HERE, once; REVIEW_KINDS
    // and ANOMALIES only add their own context's help text and read the label
    // from this map. student-app/tests/run47-ledgerui.test.js pins that each
    // label string appears exactly once in this file and that the key sets equal
    // the server's enums.
    const CHECK_LABEL = {
        receipt_without_customer: 'Payment with no student',
        credit_without_charge: 'Credit with no matching charge',
        paid_grant_without_receipt: 'Paid bundle with no payment recorded',
        paid_beyond_price: 'Paid more than the class price',
        cancelled_holding_money: 'Cancelled class still holding money',
        cancelled_holding_money_undecided: 'Cancelled class holding money, not decided',
        cancelled_legacy: 'Cancelled before decisions existed',
        receipt_without_account: 'Payment with no account',
        decision_open_mismatch: 'Cancelled-class decision does not match its money',
        rateless_payee: 'Teacher with hours but no rate',
        group_payment_on_primary: 'Group payment on the wrong student',
        refund_beyond_income: 'Refund larger than the class’s income',
        provider_mismatch: 'Gateway disagrees with the method',
        collected_without_receipt: 'Collected with no receipt',
        paid_without_gateway_entry: 'Paid with no gateway entry',
        // Run 47 (plan §4 Health) — the four new counters.
        capture_outcome_unknown: 'Captured payment of unknown outcome',
        unapplied_captures: 'Duplicate or dead-link payment still held',
        wamd_unconfirmed: 'Wamd payment not confirmed',
        unclassified_after_cutover: 'Money with no Cash or Bank account',
        // Run 48 (plan §2.8) — the two new counters.
        rate_chain_broken: 'Teacher rate history out of order',
        changed_after_close: 'Changed after its month closed',
        // Run 49 (plan §2.6 + review amendment A10) — the two new counters.
        owes_beyond_classes: 'Student owes more than his unpaid classes',
        paid_with_outstanding: 'Marked paid with part of the price unpaid',
    };
    function checkLabel(k) { return CHECK_LABEL[k] || String(k || 'Item').replace(/_/g, ' '); }

    // ── the review kinds (contract §5.1; AM26 + AM28) ──
    // `blocking` here is only the FALLBACK when an item does not say — the
    // server's per-item `blocking` flag always wins.
    const REVIEW_KINDS = {
        receipt_without_customer: { label: CHECK_LABEL.receipt_without_customer, blocking: true,
            help: 'Money arrived but is not tied to any student. Link it in the panel first, or accept it with a reason.' },
        credit_without_charge: { label: CHECK_LABEL.credit_without_charge, blocking: true,
            help: 'A student paid for something no class or bundle charges for. Fix it in the panel (for example grant the bundle), or accept it with a reason.' },
        paid_grant_without_receipt: { label: CHECK_LABEL.paid_grant_without_receipt, blocking: true,
            help: 'A bundle was granted as paid but no money is recorded against it — it will open as money the student owes.' },
        paid_beyond_price: { label: CHECK_LABEL.paid_beyond_price, blocking: true,
            help: 'The extra stays on the student’s account as credit.' },
        cancelled_holding_money: { label: CHECK_LABEL.cancelled_holding_money, blocking: true,
            help: 'Decide it in the class (open it and use the cancelled-class money window), or accept it here with a reason.' },
        cancelled_legacy: { label: CHECK_LABEL.cancelled_legacy, blocking: true,
            help: 'This class was cancelled before the cancelled-class money window existed, so it cannot be decided there. Accept it with a reason naming what was done by hand — for example “1.5 h given back as credit on 13 Oct”.' },
        receipt_without_account: { label: CHECK_LABEL.receipt_without_account, blocking: false,
            help: 'For information: the opening cash, bank and gateway figures come from Odoo, so this changes nothing in the books.' },
        decision_open_mismatch: { label: CHECK_LABEL.decision_open_mismatch, blocking: true,
            help: 'The decision stored on this cancelled class no longer matches the money the class holds — usually after restoring an older backup. The books follow the decision but never move more than the class’s own income. If the decision names LESS than the class holds, only the decision’s figure moves; the rest stays where it already is — this class’s income (or the student’s own credit, if he paid more than the price) — and the student is not charged. If it names MORE, credit the decision gives back is given only up to the class’s income, and any amount it keeps (or turns into hours) beyond that income is taken from the student’s account — his balance drops by the difference. Open the class and undo / redo the decision, or accept it here with a reason.' },
        rateless_payee: { label: CHECK_LABEL.rateless_payee, blocking: false,
            help: 'For information: no pay is accrued for a teacher with no hourly rate. Set the rate on the teacher’s profile.' },
    };
    const REVIEW_ORDER = Object.keys(REVIEW_KINDS);
    function reviewKind(k) {
        return REVIEW_KINDS[k] || { label: checkLabel(k), blocking: true, help: '' };
    }
    function isBlocking(item) {
        if (item && typeof item.blocking === 'boolean') return item.blocking;
        return reviewKind(item && item.kind).blocking;
    }
    // Where the panel can open the thing a review item is about (the shipped
    // deep links; a type the panel has no door for gets no link).
    const LINK_URL = {
        payment_link: (id) => `/?paylink=${encodeURIComponent(id)}`,
        appointment: (id) => `/?appt=${encodeURIComponent(id)}`,
        customer: (id) => `/?customer=${encodeURIComponent(id)}`,
        refund: (id) => `/?refund=${encodeURIComponent(id)}`,
        teacher: (id) => `/?teacher=${encodeURIComponent(id)}`,
    };
    const LINK_LABEL = {
        payment_link: 'Open the payment link', appointment: 'Open the class', customer: 'Open the student',
        refund: 'Open the refund', teacher: 'Open the teacher',
    };
    // E2 as built: `entry` (a hand-recorded receipt — the panel has no deep link to
    // one, so no link) and `subscription` (a grant: it lives on its student's page,
    // so the item's customer is opened instead). A class link carries short_label.
    function linkFor(link, customer) {
        if (!link || !link.type || !link.id) return null;
        if (link.type === 'subscription') return customer && customer.id ? { url: LINK_URL.customer(customer.id), label: 'Open the student' } : null;
        if (!LINK_URL[link.type]) return null;
        const label = link.type === 'appointment' && link.short_label ? `Open class ${link.short_label}` : LINK_LABEL[link.type];
        return { url: LINK_URL[link.type](link.id), label };
    }

    // ── Health counters (contract §5.1 `anomalies`; AM17, AM26, AM30, AM13; Run 47 §4) ──
    // ANOMALY_KEYS is the display order and must equal ledger/health.js's
    // ANOMALY_KEYS as a set (pinned by an EXECUTED test — a list that must stay
    // in step with an enum is a test, not a note). The label comes from
    // CHECK_LABEL; only the Health-context help is written here.
    const ANOMALY_KEYS = [
        'credit_without_charge', 'receipt_without_customer', 'paid_beyond_price', 'cancelled_holding_money_undecided',
        'cancelled_legacy', 'decision_open_mismatch', 'group_payment_on_primary', 'refund_beyond_income', 'provider_mismatch',
        'collected_without_receipt', 'paid_without_gateway_entry',
        'capture_outcome_unknown', 'unapplied_captures', 'wamd_unconfirmed', 'unclassified_after_cutover',
        'rate_chain_broken', 'changed_after_close',
        'owes_beyond_classes', 'paid_with_outstanding',
    ];
    const ANOMALY_HELP = {
        credit_without_charge: 'Money a student paid that no class or bundle charges for.',
        receipt_without_customer: 'Parked in Receipts under review until it is tied to a student.',
        paid_beyond_price: 'The extra is the student’s credit.',
        cancelled_holding_money_undecided: 'Decide it in the class’s cancelled-class money window.',
        cancelled_legacy: 'Leaves this count once accepted at setup.',
        decision_open_mismatch: 'A decided class whose paid-minus-refunded money differs from what its decision left it holding (usually after a restore).',
        group_payment_on_primary: 'A participant paid, but the charge sits on the primary student.',
        refund_beyond_income: 'More was refunded than the class brought in.',
        provider_mismatch: 'The captured payment’s gateway differs from the method recorded on the entry.',
        collected_without_receipt: 'A class marked collected with no payment entry — it would read as owed for ever.',
        paid_without_gateway_entry: 'A class marked paid by the gateway with no ledger entry for that payment.',
        capture_outcome_unknown: 'A gateway captured money on a payment link, but the records cannot tell whether it paid the link or was a duplicate. Check the link in Payment links against the gateway’s report.',
        unapplied_captures: 'Money a gateway captured twice, or on a cancelled link, held as the student’s credit for more than 30 days. To return it, record a refund in Refunds without choosing a class.',
        wamd_unconfirmed: 'A Wamd transfer recorded more than 7 days ago that Accounting has not confirmed. Check the bank statement, then press Record on its entry.',
        unclassified_after_cutover: 'Money handled by hand on or after the books’ start that is still “Not classified”. Set where it went (Cash or Bank) on its entry, refund or transfer.',
        // Run 48 — ledger/health.js computes both (rates.rateCensus; periods.changedAfterCloseTotal).
        rate_chain_broken: 'Teachers whose dated rates have a gap, an overlap or two starting points — usually after restoring a backup. Their pay for the affected dates cannot be trusted until it is fixed.',
        changed_after_close: 'Entries posted after a month was closed that belong to it — dated in a later open month and marked “for <month>” in the Journal. Usually a payment that arrived late. See Periods.',
        // Run 49 — ledger/health.js computes both (plan §2.6; A10's deploy-overlap signal).
        owes_beyond_classes: 'Students whose account (1200) owes more than their classes not yet paid (1290) — they owe for something other than a class: an unpaid bundle, a debit note, or credit that was used twice. Open account 1200’s statement for the student to see which.',
        paid_with_outstanding: 'A class paid in parts, or partly from the student’s credit, that is marked Paid while part of its price is still unpaid — so the student can already join it. Usually a payment confirmed by a service still running the previous release during an update. Check the class’s payment links and collect the rest.',
    };
    const ANOMALIES = ANOMALY_KEYS.map((k) => [k, CHECK_LABEL[k], ANOMALY_HELP[k]]);
    // Run 47 (plan §4 AM5/AM19): four more held kinds — a gateway fee (R10), a
    // duplicate / dead-link capture (R12), a settlement (R14) and a Wamd
    // confirmation (R16). Without a label the card would print the raw kind.
    const HELD_KINDS = { receipt: 'Payment received', refund: 'Refund', payout: 'Teacher payout', emppay: 'Staff salary', expense: 'Expense',
        fee: 'Gateway fee', unapplied: 'Duplicate or dead-link payment', settlement: 'Gateway settlement', wamdok: 'Wamd confirmed in the bank' };
    const HELD_DECISION = { opening: 'Already in the opening balances', new: 'New money' };
    // Run 47 (amendment A2(d)) — Odoo's unsettled gateway money, GROSS.
    // A settlement (R14) credits the gateway's clearing account by gross minus
    // the fees the books booked, and a payment from before the books' start had
    // no fee booked (A2(a)) — so its opening figure must be what the gateway
    // still owes BEFORE fees. Typed net of fees, the clearing would keep a
    // permanent residue of those fees in an append-only book. Both rows are
    // shown even when the history computes nothing for them: Odoo holds this
    // figure whatever Jam3ah's history says.
    const GATEWAY_OPENING = [['1110', 'Payzah'], ['1120', 'Deema']];
    const GATEWAY_OPENING_HINT = 'Odoo’s unsettled gateway money, gross — money captured but not yet transferred to the bank, before fees. Leave a box empty to keep the history figure.';
    const ENTRY_KINDS = { posting: 'Posting', adjustment: 'Adjustment', reversal: 'Reversal', opening: 'Opening', manual: 'Manual' };
    const ACCOUNT_TYPES = [['asset', 'Asset'], ['liability', 'Liability'], ['equity', 'Equity'], ['revenue', 'Revenue'], ['expense', 'Expense']];
    const TYPE_LABEL = Object.fromEntries(ACCOUNT_TYPES);

    // ── the wizard model ──
    function blankWizard(defaultYmd) {
        return { cutoverDate: defaultYmd || '', review: {}, kinds: {}, students: {}, teachers: {}, accounts: {}, extraAccounts: [], extraStudents: [], confirm: '' };
    }
    // One review item is decided when it carries a reason AND was accepted —
    // individually, or (informational kinds only) by "accept all of this kind".
    function reviewDecided(wiz, item) {
        if (item && item.decided === true) return true;   // the server already holds a decision
        const r = wiz.review[item.id];
        if (r && r.accepted && String(r.note || '').trim()) return true;
        if (!isBlocking(item)) {
            const k = wiz.kinds[item.kind];
            if (k && k.accepted && String(k.note || '').trim()) return true;
        }
        return false;
    }
    function reviewCounts(cut, wiz) {
        const items = (cut && cut.review) || [];
        const blocking = items.filter(isBlocking);
        return { blocking: blocking.length, decided: blocking.filter((i) => reviewDecided(wiz, i)).length, info: items.length - blocking.length };
    }

    // FX-A (combined check C2 — the owner's 1 November set-up): EVERY student row
    // of step 3 — the history's (a non-zero 1200 / 1290) and the ones the owner
    // ADDED with "+ Another student" (any customer, found by name or phone: a
    // student whose Jam3ah balance is zero but whose Odoo figure is not, e.g. a
    // credit only Odoo holds). An added student's history is 0 / 0 — exactly what
    // the server computes for him (ledger/cutover.js computeOpening). ONE list,
    // read by the renderer, overridesFrom and the equity preview, so a figure on
    // screen is always the figure in the body (the Run 47 gateway lesson).
    function openingStudents(cut, wiz) {
        const op = (cut && cut.opening) || {};
        const out = []; const seen = new Set();
        for (const s of op.students || []) {
            const id = s.customer && s.customer.id;
            if (id) seen.add(id);
            out.push({ id, name: (s.customer && s.customer.name) || '', phone: '', accounts_1200_kwd: s.accounts_1200_kwd, unpaid_1290_kwd: s.unpaid_1290_kwd, extra: false });
        }
        for (const x of (wiz && wiz.extraStudents) || []) {
            if (!x || !x.id || seen.has(x.id)) continue;
            seen.add(x.id);
            out.push({ id: String(x.id), name: x.name || '', phone: x.phone || '', accounts_1200_kwd: 0, unpaid_1290_kwd: 0, extra: true });
        }
        return out;
    }
    // "+ Another student" — the search's results (a box under the Students table).
    // `listed` = the ids already on the table: picking one of them jumps to its row.
    function opFindResultsHtml(s, listed) {
        if (!s) return '';
        if (s.error) return `<p class="ledger-error">${esc(s.error)}</p>`;
        if (s.busy) return '<p class="ledger-muted">Searching…</p>';
        if (!s.results) return '';
        if (!s.results.length) return '<p class="ledger-muted">No student matches.</p>';
        const on = listed || new Set();
        return `<ul class="ledger-picker-list">${s.results.slice(0, 8).map((c) => `<li><button type="button" class="ledger-pick" data-ledger-act="op-student-add" data-id="${esc(c.id)}" data-name="${esc(c.name || '')}" data-phone="${esc(c.phone || '')}"><span>${esc(c.name || '(no name)')}</span>${c.phone ? ` <span class="ledger-muted">${esc(c.phone)}</span>` : ''}${on.has(c.id) ? ' <span class="ledger-muted">· already listed</span>' : ''}</button></li>`).join('')}</ul>`;
    }

    // The override rows the operator changed, as the contract's shapes. Only a
    // figure that DIFFERS from history (to the fils) is sent; an empty box keeps
    // history. Errors name the row so the page can point at it.
    function overridesFrom(cut, wiz) {
        const op = (cut && cut.opening) || {};
        const errors = [];
        const out = { students: [], teachers: [], accounts: [] };
        for (const s of openingStudents(cut, wiz)) {
            const id = s.id;
            const w = id ? wiz.students[id] : null;
            if (!w) continue;
            const p = parseKwd(w.balance, true);
            if (p.empty) continue;
            const who = s.name || 'a student';
            if (p.error) { errors.push(`${who}: ${p.error}`); continue; }
            if (p.fils === toFils(s.accounts_1200_kwd)) continue;
            if (!String(w.reason || '').trim()) { errors.push(`${who}: give a reason for changing the opening balance.`); continue; }
            out.students.push({ customer_id: id, balance_kwd: p.kwd, reason: String(w.reason).trim() });
        }
        for (const t of op.teachers || []) {
            const id = t.teacher && t.teacher.id;
            const w = id ? wiz.teachers[id] : null;
            if (!w) continue;
            const p = parseKwd(w.payable, false);
            if (p.empty) continue;
            const who = (t.teacher && t.teacher.name) || 'a teacher';
            if (p.error) { errors.push(`${who}: ${p.error}`); continue; }
            if (p.fils === toFils(t.computed_payable_kwd)) continue;
            out.teachers.push({ teacher_id: id, payable_kwd: p.kwd });
        }
        const computed = {};
        for (const a of op.accounts || []) computed[a.code] = a.computed_kwd;
        // Run 47 (A2(d)): the two gateway rows are ALWAYS on screen, even when the
        // history computes nothing for them — so a figure typed there must reach
        // the body exactly like a listed account's.
        const listed = (op.accounts || []).map((a) => a.code);
        const codes = listed.concat(GATEWAY_OPENING.map((g) => g[0]).filter((c) => !(c in computed)))
            .concat((wiz.extraAccounts || []).filter((c) => !(c in computed) && !GATEWAY_OPENING.some((g) => g[0] === c)));
        for (const code of codes) {
            const w = wiz.accounts[code];
            if (!w) continue;
            const p = parseKwd(w.balance, true);
            if (p.empty) continue;
            if (p.error) { errors.push(`Account ${code}: ${p.error}`); continue; }
            if (p.fils === toFils(computed[code] || 0)) continue;
            out.accounts.push({ code, balance_kwd: p.kwd });
        }
        return { overrides: out, errors };
    }

    // The Opening balance equity (3100) line the preview shows.
    // ⚠ CONVENTION (a named seam with E2): `equity_plug_kwd` is 3100's balance
    // from history with POSITIVE = CREDIT (3100 is credit-normal, like every
    // equity account). An override on a debit-normal account (Cash, a gateway,
    // a student's 1200) that raises it by Δ credits 3100 by Δ; one on a
    // credit-normal account (a teacher's 2200) that raises it by Δ debits 3100.
    function equityPreview(cut, wiz, accountsByCode) {
        const op = (cut && cut.opening) || {};
        const base = isNum(op.equity_plug_kwd) ? toFils(op.equity_plug_kwd) : null;
        const { overrides } = overridesFrom(cut, wiz);
        let change = 0;
        const st = {}; openingStudents(cut, wiz).forEach((s) => { if (s.id) st[s.id] = s; });
        const te = {}; (op.teachers || []).forEach((t) => { if (t.teacher) te[t.teacher.id] = t; });
        const ac = {}; (op.accounts || []).forEach((a) => { ac[a.code] = a; });
        for (const o of overrides.students) change += toFils(o.balance_kwd) - toFils(st[o.customer_id].accounts_1200_kwd);
        for (const o of overrides.teachers) change -= toFils(o.payable_kwd) - toFils(te[o.teacher_id].computed_payable_kwd);
        for (const o of overrides.accounts) {
            const d = toFils(o.balance_kwd) - toFils(ac[o.code] ? ac[o.code].computed_kwd : 0);
            const acc = accountsByCode && accountsByCode[o.code];
            change += (acc && acc.normal_side === 'credit') ? -d : d;
        }
        return { base, change, after: base === null ? null : base + change };
    }

    // The ONE gate on the Post button. The server decides the date (can_post —
    // ADMIN_TIMEZONE, AM27) and re-checks everything; this only refuses to
    // send what the server is certain to refuse.
    function postGate(cut, wiz) {
        const problems = [];
        if (!cut || cut.state !== 'not_set_up') problems.push('The books are already set up.');
        if (cut && cut.can_post !== true) problems.push(cut.can_post_reason || 'The books cannot be set up yet.');
        const c = reviewCounts(cut, wiz);
        if (c.decided < c.blocking) problems.push('Decide every review item first.');
        const { errors } = overridesFrom(cut, wiz);
        errors.forEach((e) => problems.push(e));
        if (String(wiz.confirm || '').trim() !== CONFIRM_SETUP) problems.push(`Type ${CONFIRM_SETUP} to confirm.`);
        return { ok: problems.length === 0, problems };
    }

    // POST /api/ledger/cutover — exactly the contract's body (§5.1).
    function cutoverBody(cut, wiz) {
        const review = [];
        for (const item of (cut && cut.review) || []) {
            const r = wiz.review[item.id];
            if (r && r.accepted && String(r.note || '').trim()) review.push({ id: item.id, decision: 'accept', note: String(r.note).trim() });
        }
        const acceptKind = [];
        for (const kind of Object.keys(wiz.kinds || {})) {
            const k = wiz.kinds[kind];
            const isInfo = ((cut && cut.review) || []).some((i) => i.kind === kind && !isBlocking(i));
            if (isInfo && k && k.accepted && String(k.note || '').trim()) acceptKind.push({ kind, note: String(k.note).trim() });
        }
        const body = {
            // the date the preview on screen was computed for (GET ?cutover_date=)
            cutover_date: (cut && cut.cutover_date) || wiz.cutoverDate || undefined,
            review, accept_kind: acceptKind,
            overrides: overridesFrom(cut, wiz).overrides,
            confirm: String(wiz.confirm || '').trim(),
        };
        return body;
    }

    // ════════════════════════════ renderers (pure: model → HTML) ════════════════════════════
    // `model` = { me, health, cutover, accounts, … } — whatever the page has loaded.
    function isSetUp(model) { return !!(model && model.health && model.health.set_up === true); }
    function isFull(model) { return !!(model && model.me && model.me.full_access === true); }

    // Run 47: Settlements is offered BEFORE and after set-up (plan §6 E4b 2) — a
    // gateway's transfer is a money fact whatever state the books are in; only
    // the clearing balances wait for the books. Appended last in both states so
    // every shipped section keeps its place.
    // Run 48: Periods (closing a month — only once the books are set up; before
    // that every month is "dormant" and there is nothing to close) and the Audit
    // log (BOTH states: rate changes and the other non-class actions are recorded
    // from release day, plan §2.7). Appended last again, so every shipped
    // section keeps its place.
    function navItems(model) {
        if (!model || !model.health) return [];
        if (!isSetUp(model)) {
            const out = [];
            if (isFull(model)) out.push(['setup', 'Set up the books']);
            out.push(['accounts', 'Accounts'], ['health', 'Health'], ['settlements', 'Settlements'], ['audit', 'Audit log']);
            return out;
        }
        const held = Number(model.health.held_count) || 0;
        // Run 49: Invoices (the students' monthly invoices, issued when a month
        // closes) — set-up only, like Periods: no month can close before. Appended
        // last, so every shipped section keeps its place.
        return [['journal', 'Journal'], ['trial', 'Trial balance'], ['accounts', 'Accounts'], ['health', 'Health'], ['held', held ? `Held (${held})` : 'Held'], ['settlements', 'Settlements'],
            ['periods', 'Periods'], ['audit', 'Audit log'], ['invoices', 'Invoices']];
    }
    function navHtml(model, active) {
        const items = navItems(model);
        if (!items.length) return '';
        return `<div class="ledger-nav" role="tablist" aria-label="Ledger sections">${items.map(([id, label]) =>
            `<button type="button" class="ledger-nav-btn${id === active ? ' active' : ''}" role="tab" aria-selected="${id === active}" data-ledger-sec="${id}">${esc(label)}</button>`).join('')}</div>`;
    }

    function stateLineHtml(model) {
        if (!model || !model.health) return '';
        const h = model.health;
        if (!isSetUp(model)) {
            const who = isFull(model)
                ? `<button type="button" class="action-btn gdrive-btn ledger-setup-go" data-ledger-sec="setup">Set up the books</button>`
                : '<span class="ledger-muted">Only an owner account can set up the books.</span>';
            return `<div class="ledger-banner ledger-banner-off" id="ledgerState">
                <div class="ledger-banner-text"><strong>${esc(NOT_SET_UP)}</strong>
                <span>Nothing is posted and no figure anywhere in the panel changes until an owner account sets them up from Odoo’s closing balances.</span></div>
                ${who}</div>`;
        }
        const warn = [];
        if (h.integrity && h.integrity.ok === false) warn.push('An integrity guard is missing — the ledger is paused. See Health.');
        if (h.breaker) warn.push('A sync was paused by the safety limit — review it in Health.');
        if (isNum(h.drift_kwd) && toFils(h.drift_kwd) !== 0) warn.push(`The journal is ${fmtKwd(Math.abs(h.drift_kwd))} KWD out of step with the live figures — see Health.`);
        const stuckN = stuckTotal(h);
        if (stuckN) warn.push(`${stuckN} event${stuckN === 1 ? '' : 's'} could not be posted — see Health.`);
        const parts = [`Books start <strong>${esc(ymdLong(h.cutover_date))}</strong>`];
        if (h.last_pass_at) parts.push(`last sync ${esc(tsLabel(h.last_pass_at))} (Kuwait)`);
        if (Number(h.held_count) > 0) parts.push(`${Number(h.held_count)} held to decide`);
        return `<div class="ledger-banner ${warn.length ? 'ledger-banner-warn' : 'ledger-banner-on'}" id="ledgerState">
            <div class="ledger-banner-text"><span>${parts.join(' · ')}</span>
            ${warn.map((w) => `<span class="ledger-warn-line">⚠ ${esc(w)}</span>`).join('')}</div></div>`;
    }

    // ── Journal ──
    function personChip(kind, obj) {
        if (!obj) return '';
        const name = obj.name == null ? '(removed)' : obj.name;
        return `<button type="button" class="ledger-chip" data-ledger-filter="${kind}" data-id="${esc(obj.id)}" data-name="${esc(name)}" title="Show only this ${kind === 'customer' ? 'student' : 'teacher'}’s entries">${esc(name)}</button>`;
    }
    function apptLink(a) {
        if (!a || !a.id) return '';
        const label = a.short_label || 'class';
        return `<a class="ledger-appt" href="/?appt=${encodeURIComponent(a.id)}" target="_blank" rel="noopener" title="Open the class in a new tab">${esc(label)}</a>`;
    }
    function journalFiltersHtml(f, accounts) {
        const accOpts = (accounts || []).map((a) => `<option value="${esc(a.code)}"${f.account === a.code ? ' selected' : ''}>${esc(a.code)} · ${esc(a.name_en)}</option>`).join('');
        const kindOpts = Object.keys(ENTRY_KINDS).map((k) => `<option value="${k}"${f.kind === k ? ' selected' : ''}>${ENTRY_KINDS[k]}</option>`).join('');
        // Student / teacher filters are set by tapping a name in an entry (an
        // accounting-only account may hold no `customers` area to search with);
        // the event key is its own text box, so it needs no chip.
        const chips = [];
        if (f.customer) chips.push(`<span class="ledger-active-chip">Student: ${esc(f.customerName || f.customer)} <button type="button" class="ledger-chip-x" data-ledger-clear="customer" aria-label="Remove the student filter">✕</button></span>`);
        if (f.teacher) chips.push(`<span class="ledger-active-chip">Teacher: ${esc(f.teacherName || f.teacher)} <button type="button" class="ledger-chip-x" data-ledger-clear="teacher" aria-label="Remove the teacher filter">✕</button></span>`);
        return `<div class="ledger-filters" id="ledgerJournalFilters">
            <label class="ledger-field"><span>From</span><input type="date" class="filter-input filter-date" data-ledger-jf="from" value="${esc(f.from || '')}"></label>
            <label class="ledger-field"><span>To</span><input type="date" class="filter-input filter-date" data-ledger-jf="to" value="${esc(f.to || '')}"></label>
            <label class="ledger-field"><span>Account</span><select class="filter-select" data-ledger-jf="account"><option value="">All accounts</option>${accOpts}</select></label>
            <label class="ledger-field"><span>Kind</span><select class="filter-select" data-ledger-jf="kind"><option value="">All kinds</option>${kindOpts}</select></label>
            <label class="ledger-field ledger-field-wide"><span>Event key</span><input type="text" class="filter-input no-icon" data-ledger-jf="event_key" placeholder="e.g. rcpt:… or chg:…" value="${esc(f.event_key || '')}" autocomplete="off" spellcheck="false"></label>
        </div>${chips.length ? `<div class="ledger-active">${chips.join('')}</div>` : ''}`;
    }
    function journalRowsHtml(entries) {
        return (entries || []).map((e) => `<tr class="ledger-row" data-ledger-entry="${esc(e.id)}" tabindex="0">
                <td class="ledger-nowrap">${esc(ymdLabel(e.entry_date))}<div class="ledger-row-note ledger-show-sm">#${esc(e.entry_no)}</div></td>
                <td class="ledger-nowrap ledger-num ledger-no ledger-hide-sm">#${esc(e.entry_no)}</td>
                <td class="ledger-desc">${esc(e.description)}${e.relates_to_period ? ` <span class="ledger-tag" title="A change dated in an open month that belongs to an earlier one">for ${esc(monthLabel(e.relates_to_period))}</span>` : ''}</td>
                <td class="ledger-nowrap ledger-hide-sm"><span class="ledger-kind ledger-kind-${esc(e.kind)}">${esc(ENTRY_KINDS[e.kind] || e.kind)}</span></td>
                <td class="ledger-nowrap ledger-num ledger-amount">${esc(fmtKwd(e.total_kwd))}</td>
            </tr>`).join('');
    }
    // The results only — repainted on every load WITHOUT touching the filter bar,
    // so a person typing an event key never loses the box under their cursor.
    function journalResultsHtml(model) {
        const j = model.journal || {};
        if (j.error) return `<p class="ledger-error">${esc(j.error)}</p>`;
        if (!j.loaded) return loadingHtml('Loading the journal…');
        if (!(j.entries || []).length) return `<div class="ledger-empty"><p class="empty-title">No entries</p><p class="empty-text">Nothing posted matches these filters.</p></div>`;
        return `<div class="ledger-table-wrap"><table class="ledger-table" id="ledgerJournalTable">
                <thead><tr><th class="ledger-col-date">Date</th><th class="ledger-hide-sm">No.</th><th>Description</th><th class="ledger-hide-sm">Kind</th><th class="ledger-num ledger-col-amt">Amount<span class="ledger-hide-sm"> (KWD)</span></th></tr></thead>
                <tbody>${journalRowsHtml(j.entries)}</tbody></table></div>
                ${j.next_cursor ? `<div class="ledger-more"><button type="button" class="action-btn" data-ledger-act="journal-more"${j.loadingMore ? ' disabled' : ''}>${j.loadingMore ? 'Loading…' : 'Load more'}</button></div>` : `<p class="ledger-muted ledger-end">${j.entries.length} entr${j.entries.length === 1 ? 'y' : 'ies'} — the end of the list.</p>`}`;
    }
    function journalHtml(model) {
        const j = model.journal || {};
        if (!isSetUp(model)) return notSetUpHtml(model);
        // Run 48: "+ Journal entry" opens the manual-journal form IN this section
        // (a page, like Settlements' form — a long form inside a modal is
        // unusable on a phone); the list returns with "← Journal".
        if (model.manual && model.manual.form) return manualFormHtml(model);
        return `<section class="ledger-sec-body"><div class="ledger-sec-bar"><p class="ledger-muted">Every entry in the books — posted by the rules, or made by hand. Tap one to see its lines.</p>
            <button type="button" class="action-btn gdrive-btn" data-ledger-act="manual-new">+ Journal entry</button></div>
            ${journalFiltersHtml(j.filters || {}, model.accounts)}<div id="ledgerJournalResults">${journalResultsHtml(model)}</div></section>`;
    }

    function entryHtml(e, ctx) {
        if (!e) return '';
        const lines = e.lines || [];
        let dr = 0; let cr = 0;
        lines.forEach((l) => { dr += toFils(l.debit_kwd || 0); cr += toFils(l.credit_kwd || 0); });
        const rows = lines.map((l) => {
            const dims = [];
            if (l.customer) dims.push(`<span class="ledger-dim"><span class="ledger-dim-k">Student</span> ${personChip('customer', l.customer)}</span>`);
            if (l.teacher) dims.push(`<span class="ledger-dim"><span class="ledger-dim-k">Teacher</span> ${personChip('teacher', l.teacher)}</span>`);
            if (l.appointment) dims.push(`<span class="ledger-dim"><span class="ledger-dim-k">Class</span> ${apptLink(l.appointment)}</span>`);
            if (l.category) dims.push(`<span class="ledger-dim"><span class="ledger-dim-k">Category</span> ${esc(l.category)}</span>`);
            if (l.memo) dims.push(`<span class="ledger-dim">${esc(l.memo)}</span>`);
            return `<tr>
                <td><span class="ledger-acct-code">${esc(l.account_code)}</span> <span class="ledger-acct-name">${esc(l.account_name)}</span>${dims.length ? `<div class="ledger-dims">${dims.join('')}</div>` : ''}</td>
                <td class="ledger-num ledger-nowrap">${toFils(l.debit_kwd || 0) ? esc(fmtKwd(l.debit_kwd)) : ''}</td>
                <td class="ledger-num ledger-nowrap">${toFils(l.credit_kwd || 0) ? esc(fmtKwd(l.credit_kwd)) : ''}</td>
            </tr>`;
        }).join('');
        const eventKeys = Array.from(new Set(lines.map((l) => l.event_key).filter(Boolean)));
        const meta = [
            ['Date', esc(ymdLabel(e.entry_date))],
            ['Month', esc(monthLabel(e.period))],
            ['Kind', esc(ENTRY_KINDS[e.kind] || e.kind)],
        ];
        if (e.relates_to_period) meta.push(['Belongs to', `${esc(monthLabel(e.relates_to_period))} <span class="ledger-muted">(that month was closed, so the change is dated in an open one)</span>`]);
        // Run 48: a hand-made entry names the template it was made with
        // (poster.postManual stores the template id as source_id).
        if (e.kind === 'manual' && e.source_id) {
            const tpl = ((ctx && ctx.templates) || []).find((t) => t.id === e.source_id);
            meta.push(['Made with', esc(tpl ? tpl.label : String(e.source_id).replace(/_/g, ' '))]);
        }
        if (e.reason) meta.push(['Reason', esc(e.reason)]);
        if (e.reverses_id) meta.push(['Reverses', `<button type="button" class="ledger-linkbtn" data-ledger-entry="${esc(e.reverses_id)}">the entry it undoes</button>`]);
        // Run 52: a hand-made entry that was already reversed names its reversal
        // (GET /api/ledger/journal/:id → reversed_by) — and offers no Reverse… (canReverse).
        if (e.reversed_by && e.reversed_by.id) meta.push(['Reversed by', `<button type="button" class="ledger-linkbtn" data-ledger-entry="${esc(e.reversed_by.id)}">entry #${esc(e.reversed_by.entry_no)}</button>`]);
        if (eventKeys.length) meta.push(['Event', eventKeys.map((k) => `<button type="button" class="ledger-linkbtn ledger-mono" data-ledger-event="${esc(k)}" title="Show every entry for this event">${esc(k)}</button>`).join(' ')]);
        meta.push(['Recorded', `${esc(e.created_by_name || 'System')} · ${esc(tsLabel(e.created_at))} (Kuwait)`]);
        const balanced = dr === cr;
        return `<div class="ledger-entry" data-entry-id="${esc(e.id)}">
            <p class="ledger-entry-desc">${esc(e.description)}</p>
            <div class="ledger-meta">${meta.map(([k, v]) => `<div class="ledger-meta-row"><span class="ledger-meta-k">${k}</span><span class="ledger-meta-v">${v}</span></div>`).join('')}</div>
            <div class="ledger-table-wrap"><table class="ledger-table ledger-lines" id="ledgerEntryLines">
                <thead><tr><th>Account</th><th class="ledger-num">Debit</th><th class="ledger-num">Credit</th></tr></thead>
                <tbody>${rows}</tbody>
                <tfoot><tr><td>${balanced ? '<span class="ledger-ok">✓ Balanced</span>' : '<span class="ledger-bad">⚠ Not balanced</span>'}</td>
                    <td class="ledger-num ledger-nowrap">${esc(fmtKwd(dr / 1000))}</td><td class="ledger-num ledger-nowrap">${esc(fmtKwd(cr / 1000))}</td></tr></tfoot>
            </table></div></div>`;
    }

    // ── Trial balance ──
    function trialHtml(model) {
        if (!isSetUp(model)) return notSetUpHtml(model);
        const t = model.trial || {};
        const head = `<div class="ledger-filters"><label class="ledger-field"><span>As of</span><input type="date" class="filter-input filter-date" data-ledger-tb="date" value="${esc(t.date || '')}"></label></div>`;
        if (t.error) return `<section class="ledger-sec-body">${head}<p class="ledger-error">${esc(t.error)}</p></section>`;
        if (!t.data) return `<section class="ledger-sec-body">${head}${loadingHtml('Working out the trial balance…')}</section>`;
        const d = t.data;
        // The note on 1200 follows the rows actually served: the plan presents
        // students in credit as their own 2100 row; if a payload ever nets them
        // into 1200, the note says so instead of pointing at a row that is not there.
        const split = d.students_split === true || (d.rows || []).some((r) => r.code === '2100');
        const rows = (d.rows || []).map((r) => {
            let note = '';
            if (r.code === '1290') note = '<div class="ledger-row-note">Class charges not yet paid — owed, not yet income</div>';
            else if (r.code === '1200') note = `<div class="ledger-row-note">${split ? 'Students who owe — students in credit (if any) are under 2100' : 'Net of students who owe and students in credit — see the split above'}</div>`;
            else if (r.code === '2100') note = '<div class="ledger-row-note">Students in credit — shown apart from 1200, never posted to</div>';
            return `<tr class="ledger-row" data-ledger-acct="${esc(r.code)}" tabindex="0">
                <td><span class="ledger-acct-code">${esc(r.code)}</span> <span class="ledger-acct-name">${esc(r.name_en)}</span>${note}</td>
                <td class="ledger-num ledger-nowrap">${toFils(r.debit_kwd || 0) ? esc(fmtKwd(r.debit_kwd)) : ''}</td>
                <td class="ledger-num ledger-nowrap">${toFils(r.credit_kwd || 0) ? esc(fmtKwd(r.credit_kwd)) : ''}</td></tr>`;
        }).join('');
        const tot = d.totals || {};
        const balanced = toFils(tot.debit_kwd) === toFils(tot.credit_kwd);
        const s = d.students || {};
        const studentsCard = `<div class="ledger-tiles ledger-tiles-3" id="ledgerTbStudents">
            ${tileHtml('Students who owe', `${fmtKwd(s.receivable_kwd)} KWD`, 'Student accounts (1200) with a debit balance.', null)}
            ${tileHtml('Credit students hold', `${fmtKwd(s.credit_balances_kwd)} KWD`, 'Shown as Student credit balances (2100).', null)}
            ${tileHtml('Class charges not yet paid', `${fmtKwd(s.unpaid_memo_kwd)} KWD`, 'Owed for classes and not yet income (1290).', null)}
        </div>`;
        return `<section class="ledger-sec-body">${head}
            ${d.syncing ? '<p class="ledger-note">Syncing — showing the last posted figures.</p>' : ''}
            ${studentsCard}
            <div class="ledger-table-wrap"><table class="ledger-table" id="ledgerTrialTable">
                <thead><tr><th>Account</th><th class="ledger-num">Debit (KWD)</th><th class="ledger-num">Credit (KWD)</th></tr></thead>
                <tbody>${rows || '<tr><td colspan="3" class="ledger-muted">No balances yet.</td></tr>'}</tbody>
                <tfoot><tr><td>${balanced ? '<span class="ledger-ok">✓ Totals agree</span>' : `<span class="ledger-bad">⚠ Out of balance by ${esc(fmtKwd(Math.abs(toFils(tot.debit_kwd) - toFils(tot.credit_kwd)) / 1000))} KWD</span>`}</td>
                    <td class="ledger-num ledger-nowrap ledger-total">${esc(fmtKwd(tot.debit_kwd))}</td><td class="ledger-num ledger-nowrap ledger-total">${esc(fmtKwd(tot.credit_kwd))}</td></tr></tfoot>
            </table></div>
            <p class="ledger-muted">As of the end of ${esc(ymdLong(d.date))}. Tap an account for its statement.</p>
        </section>`;
    }

    // ── Accounts (chart) + statement ──
    function accountsHtml(model) {
        const a = model.chart || {};
        if (a.statement) return statementHtml(model);
        const setUp = isSetUp(model);
        if (a.error) return `<section class="ledger-sec-body"><p class="ledger-error">${esc(a.error)}</p></section>`;
        if (!model.accounts) return `<section class="ledger-sec-body">${loadingHtml('Loading the chart of accounts…')}</section>`;
        const rows = model.accounts.map((acc) => `<tr class="ledger-row${acc.active === false ? ' ledger-inactive' : ''}" data-ledger-acct="${esc(acc.code)}" tabindex="0">
            <td class="ledger-nowrap ledger-acct-code" data-label="Code">${esc(acc.code)}</td>
            <td data-label="Name"><span class="ledger-name-pair"><span class="ledger-acct-name">${esc(acc.name_en)}</span>${acc.name_ar ? `<span class="ledger-ar" dir="rtl" lang="ar">${esc(acc.name_ar)}</span>` : ''}</span></td>
            <td class="ledger-nowrap" data-label="Type">${esc(TYPE_LABEL[acc.type] || acc.type)}</td>
            <td class="ledger-num ledger-nowrap" data-label="Balance (KWD)">${setUp ? esc(fmtKwd(acc.balance_kwd)) : '<span class="ledger-muted">—</span>'}</td>
            <td class="ledger-nowrap ledger-acts">${acc.system ? '<span class="ledger-tag">System</span>' : ''}${acc.active === false ? '<span class="ledger-tag ledger-tag-off">Inactive</span>' : ''}
                <button type="button" class="action-btn ledger-small" data-ledger-act="acct-rename" data-code="${esc(acc.code)}">Rename</button>${acc.system ? '' : `
                <button type="button" class="action-btn ledger-small" data-ledger-act="acct-toggle" data-code="${esc(acc.code)}">${acc.active === false ? 'Activate' : 'Deactivate'}</button>`}</td>
        </tr>`).join('');
        return `<section class="ledger-sec-body">
            <div class="ledger-sec-bar"><p class="ledger-muted">${setUp ? 'Balances as of now. Tap an account for its statement.' : 'Balances appear once the books are set up. You can add a bank or cash account now, before the opening balances are entered.'}</p>
                <button type="button" class="action-btn gdrive-btn" data-ledger-act="acct-add">+ Add account</button></div>
            <div class="ledger-table-wrap"><table class="ledger-table ledger-stack" id="ledgerAccountsTable">
                <thead><tr><th>Code</th><th>Name</th><th>Type</th><th class="ledger-num">Balance (KWD)</th><th></th></tr></thead>
                <tbody>${rows}</tbody></table></div>
        </section>`;
    }
    function statementHtml(model) {
        const st = model.chart.statement;
        const acc = (model.accounts || []).find((a) => a.code === st.code) || (st.data && st.data.account) || { code: st.code, name_en: '' };
        const chips = [];
        if (st.customer) chips.push(`<span class="ledger-active-chip">Student: ${esc(st.customerName || st.customer)} <button type="button" class="ledger-chip-x" data-ledger-st-clear="customer" aria-label="Remove the student filter">✕</button></span>`);
        if (st.teacher) chips.push(`<span class="ledger-active-chip">Teacher: ${esc(st.teacherName || st.teacher)} <button type="button" class="ledger-chip-x" data-ledger-st-clear="teacher" aria-label="Remove the teacher filter">✕</button></span>`);
        const head = `<div class="ledger-sec-bar"><button type="button" class="action-btn" data-ledger-act="statement-back">← Chart of accounts</button>
            <h3 class="ledger-h3"><span class="ledger-acct-code">${esc(acc.code)}</span> ${esc(acc.name_en)}</h3></div>
            <div class="ledger-filters">
                <label class="ledger-field"><span>From</span><input type="date" class="filter-input filter-date" data-ledger-st="from" value="${esc(st.from || '')}"></label>
                <label class="ledger-field"><span>To</span><input type="date" class="filter-input filter-date" data-ledger-st="to" value="${esc(st.to || '')}"></label>
            </div>${chips.length ? `<div class="ledger-active">${chips.join('')}</div>` : ''}`;
        if (!isSetUp(model)) return `<section class="ledger-sec-body">${head}${notSetUpHtml(model)}</section>`;
        if (st.error) return `<section class="ledger-sec-body">${head}<p class="ledger-error">${esc(st.error)}</p></section>`;
        if (!st.data) return `<section class="ledger-sec-body">${head}${loadingHtml('Loading the statement…')}</section>`;
        const d = st.data;
        const rows = (d.lines || []).map((l) => `<tr class="ledger-row" data-ledger-entry="${esc(l.entry_id)}" tabindex="0">
            <td class="ledger-nowrap" data-label="Date"><span>${esc(ymdLabel(l.entry_date))} <span class="ledger-row-note ledger-inline">#${esc(l.entry_no)}</span></span></td>
            <td class="ledger-desc ledger-stack-full">${esc(l.description)}${l.customer || l.teacher || l.appointment ? `<div class="ledger-dims">${l.customer ? personChip('customer', l.customer) : ''}${l.teacher ? ' ' + personChip('teacher', l.teacher) : ''}${l.appointment ? ' ' + apptLink(l.appointment) : ''}</div>` : ''}</td>
            <td class="ledger-num ledger-nowrap${toFils(l.debit_kwd || 0) ? '' : ' ledger-stack-empty'}" data-label="Debit">${toFils(l.debit_kwd || 0) ? esc(fmtKwd(l.debit_kwd)) : ''}</td>
            <td class="ledger-num ledger-nowrap${toFils(l.credit_kwd || 0) ? '' : ' ledger-stack-empty'}" data-label="Credit">${toFils(l.credit_kwd || 0) ? esc(fmtKwd(l.credit_kwd)) : ''}</td>
            <td class="ledger-num ledger-nowrap" data-label="Running">${esc(fmtKwd(l.running_kwd))}</td></tr>`).join('');
        // Fix round 4: a long statement is PAGED by the server — the closing below
        // always covers every line of the range (computed in SQL), the table shows
        // the first page.
        const cut = d.truncated ? `<p class="ledger-note" id="ledgerStatementTruncated">Showing the first ${esc(String((d.lines || []).length))} of ${esc(String(d.total_lines))} lines. The closing balance covers all of them — narrow the dates to see the rest.</p>` : '';
        return `<section class="ledger-sec-body">${head}
            ${d.syncing ? '<p class="ledger-note">Syncing — showing the last posted figures.</p>' : ''}${cut}
            <div class="ledger-table-wrap"><table class="ledger-table ledger-stack" id="ledgerStatementTable">
                <thead><tr><th>Date</th><th>Description</th><th class="ledger-num">Debit</th><th class="ledger-num">Credit</th><th class="ledger-num">Running</th></tr></thead>
                <tbody><tr class="ledger-subtotal"><td colspan="4" class="ledger-stack-full">Opening</td><td class="ledger-num ledger-nowrap" data-label="Running">${esc(fmtKwd(d.opening_kwd))}</td></tr>
                ${rows || '<tr><td colspan="5" class="ledger-muted">No lines in this period.</td></tr>'}
                <tr class="ledger-subtotal"><td colspan="4" class="ledger-stack-full">Closing</td><td class="ledger-num ledger-nowrap" data-label="Running">${esc(fmtKwd(d.closing_kwd))}</td></tr></tbody>
            </table></div><p class="ledger-muted">Amounts in KWD.</p></section>`;
    }

    // ── Health ──
    function tileHtml(label, value, sub, status) {
        const icon = status === 'ok' ? '✓ ' : status === 'warn' ? '⚠ ' : status === 'bad' ? '⚠ ' : '';
        return `<div class="ledger-tile${status ? ' ledger-tile-' + status : ''}"><span class="ledger-tile-label">${esc(label)}</span>
            <span class="ledger-tile-value">${status ? `<span class="ledger-tile-icon" aria-hidden="true">${icon}</span>` : ''}${esc(value)}</span>
            ${sub ? `<span class="ledger-tile-sub">${esc(sub)}</span>` : ''}</div>`;
    }
    function healthHtml(model) {
        const h = model.health;
        if (!h) return `<section class="ledger-sec-body">${loadingHtml('Loading health…')}</section>`;
        const rv = h.rules_version || {};
        const rulesSub = isNum(rv.code) && isNum(rv.stored) && Number(rv.code) < Number(rv.stored)
            ? 'This server runs older rules than the books — it posts nothing until it is updated.'
            : 'The rule book this server posts with.';
        const integ = h.integrity || { ok: true, missing: [] };
        const integTile = integ.ok === false
            ? tileHtml('Integrity guards', `${(integ.missing || []).length} missing`, 'An integrity guard is missing — the ledger is paused. See Health.', 'bad')
            : tileHtml('Integrity guards', 'All present', 'The database refuses an unbalanced or edited entry.', 'ok');
        const integList = integ.ok === false && (integ.missing || []).length
            ? `<div class="ledger-card ledger-card-bad" id="ledgerIntegrity"><h3 class="ledger-h3">⚠ The ledger is paused</h3>
                <p>These database guards are missing, so nothing posts, and the books cannot be set up or reset, until they are back. They return on the next restart once whatever blocked them is fixed — the service log names it.</p>
                <ul class="ledger-list">${integ.missing.map((m) => `<li><code>${esc(m.name)}</code> on ${esc(m.table)} (${esc(m.kind)})</li>`).join('')}</ul></div>` : '';
        const sync = `<button type="button" class="action-btn gdrive-btn" data-ledger-act="sync"${model.syncBusy ? ' disabled' : ''}>${model.syncBusy ? 'Syncing…' : 'Sync now'}</button>`;
        if (!isSetUp(model)) {
            return `<section class="ledger-sec-body">
                <div class="ledger-tiles">
                    ${tileHtml('Books', 'Not set up', 'Nothing is posted until an owner account sets the books up.', null)}
                    ${integTile}
                    ${tileHtml('Rules version', `${isNum(rv.code) ? rv.code : '—'}`, rulesSub, null)}
                </div>${integList}
                <p class="ledger-muted">Drift, the last sync, held items and the checks start once the books are set up.</p>
            </section>`;
        }
        const drift = isNum(h.drift_kwd) ? toFils(h.drift_kwd) : null;
        const tiles = [
            tileHtml('Books', `Started ${ymdLong(h.cutover_date)}`, 'Months before this are Odoo’s.', null),
            drift === null ? tileHtml('Drift', '—', '', null)
                : tileHtml('Drift', `${fmtKwd(drift / 1000)} KWD`, drift === 0 ? 'The journal and the live figures agree.' : 'Out of step — press Sync now; if it stays, the ledger needs review.', drift === 0 ? 'ok' : 'bad'),
            integTile,
            tileHtml('Last sync', h.last_pass_at ? tsLabel(h.last_pass_at) : 'Not yet', h.last_pass_at ? `Kuwait time · ${Number(h.last_pass_posted) || 0} posted in ${Number(h.last_pass_ms) || 0} ms` : '', h.last_pass_error ? 'warn' : null),
            tileHtml('Waiting to post', String(Number(h.pending_events) || 0), 'Events the next sync will post.', null),
            tileHtml('Held to decide', String(Number(h.held_count) || 0), 'Recorded after setup, belongs before it.', Number(h.held_count) ? 'warn' : null),
            tileHtml('Rules version', `${isNum(rv.code) ? rv.code : '—'} (books: ${isNum(rv.stored) ? rv.stored : '—'})`, rulesSub, isNum(rv.code) && isNum(rv.stored) && Number(rv.code) < Number(rv.stored) ? 'warn' : null),
            tileHtml('Changes to earlier events', String(Number(h.pre_cutover_deltas) || 0), 'Later changes posted for events before the books started.', null),
        ].join('');
        const lastErr = h.last_pass_error ? `<p class="ledger-error">Last sync stopped: ${esc(h.last_pass_error)}</p>` : '';
        let breaker = '';
        if (h.breaker) {
            // detail = { entries, largest_kwd, keys: [{ event_key, kind, total_kwd, description }] }
            // (E2: the 20 largest of what the pass wanted to post).
            const dt = (h.breaker.detail && typeof h.breaker.detail === 'object') ? h.breaker.detail : {};
            const keys = Array.isArray(dt.keys) ? dt.keys : [];
            const facts = [];
            if (isNum(dt.entries)) facts.push(`<li><strong>${esc(String(dt.entries))}</strong> ${Number(dt.entries) === 1 ? 'entry was' : 'entries were'} waiting to post</li>`);
            if (isNum(dt.largest_kwd)) facts.push(`<li>the largest: <strong>${esc(fmtKwd(dt.largest_kwd))} KWD</strong></li>`);
            const keyRows = keys.map((k) => `<tr><td class="ledger-desc">${esc(k.description || k.event_key)}<div class="ledger-row-note"><button type="button" class="ledger-linkbtn ledger-mono" data-ledger-event="${esc(k.event_key)}">${esc(k.event_key)}</button> · ${esc(ENTRY_KINDS[k.kind] || k.kind || '')}</div></td><td class="ledger-num ledger-nowrap">${esc(fmtKwd(k.total_kwd))}</td></tr>`).join('');
            const det = (facts.length ? `<ul class="ledger-list">${facts.join('')}</ul>` : '')
                + (keyRows ? `<p class="ledger-muted">${keys.length < Number(dt.entries) ? `The ${keys.length} largest:` : 'What it wanted to post:'}</p><div class="ledger-table-wrap"><table class="ledger-table" id="ledgerBreakerKeys"><thead><tr><th>Entry</th><th class="ledger-num">KWD</th></tr></thead><tbody>${keyRows}</tbody></table></div>` : '');
            breaker = `<div class="ledger-card ledger-card-bad" id="ledgerBreaker">
                <h3 class="ledger-h3">⚠ A sync is paused by the safety limit</h3>
                <p>A sync wanted to post more than the safety limit (over 50 entries, or a single change above 1,000.000 KWD), so it posted <strong>nothing</strong>. Check that the change is expected — a bulk import, a large correction — then continue.</p>
                <div class="ledger-meta"><div class="ledger-meta-row"><span class="ledger-meta-k">Paused</span><span class="ledger-meta-v">${esc(tsLabel(h.breaker.tripped_at))} (Kuwait)</span></div>
                ${h.breaker.note ? `<div class="ledger-meta-row"><span class="ledger-meta-k">Why</span><span class="ledger-meta-v">${esc(h.breaker.note)}</span></div>` : ''}</div>${det}
                <label class="ledger-field ledger-field-block"><span>What you checked (required)</span>
                    <textarea class="filter-input no-icon ledger-textarea" data-ledger-breaker-note rows="2" placeholder="e.g. Bulk import of October classes — expected">${esc(model.breakerNote || '')}</textarea></label>
                <div class="ledger-actions"><button type="button" class="action-btn gdrive-btn" data-ledger-act="breaker-continue"${model.syncBusy ? ' disabled' : ''}>Review and continue</button></div>
                <p class="ledger-error" id="ledgerBreakerError"></p>
            </div>`;
        }
        const stuck = (h.stuck_events || []);
        const stuckN = stuckTotal(h);
        const stuckHtml = stuckN ? `<div class="ledger-card ledger-card-warn"><h3 class="ledger-h3">⚠ ${stuckN} event${stuckN === 1 ? '' : 's'} could not be posted</h3>
            <p class="ledger-muted">The rest of each sync posted. These are retried every sync.${stuckN > stuck.length ? ` The newest ${stuck.length} are listed.` : ''}</p>
            <ul class="ledger-list">${stuck.map((s) => `<li><button type="button" class="ledger-linkbtn ledger-mono" data-ledger-event="${esc(s.event_key)}">${esc(s.event_key)}</button> — ${esc(s.error)} <span class="ledger-muted">${esc(tsLabel(s.at))}</span></li>`).join('')}</ul></div>` : '';
        const an = h.anomalies || {};
        const known = new Set(ANOMALIES.map((x) => x[0]));
        // A key the server adds before the panel learns it still SHOWS (never
        // hidden), under its raw words — the executed pin keeps that from
        // happening for the keys the server has today.
        const anomalyRows = ANOMALIES.map(([k, label, help]) => [k, label, help])
            .concat(Object.keys(an).filter((k) => !known.has(k)).map((k) => [k, checkLabel(k), '']))
            .map(([k, label, help]) => {
                const n = Number(an[k]) || 0;
                return `<tr class="${n ? 'ledger-anom-on' : ''}"><td>${n ? '⚠ ' : ''}<span class="ledger-anom-label">${esc(label)}</span><div class="ledger-row-note">${esc(help)}</div></td><td class="ledger-num ledger-nowrap">${n}</td></tr>`;
            }).join('');
        const si = model.setupInfo || null;   // GET /cutover when set up (E2): cutover_at/by, can_reset, the decided review
        const blocked = si && si.can_reset === false;
        const reset = isFull(model) ? `<div class="ledger-card ledger-card-danger">
            <h3 class="ledger-h3">Reset the books</h3>
            <p class="ledger-muted">Removes the opening entry and every posting and returns the books to “not set up”. Possible only while no month after the start has been closed. The money records themselves are not touched.</p>
            ${blocked && si.reset_block_reason ? `<p class="ledger-error">${esc(si.reset_block_reason)}</p>` : ''}
            <div class="ledger-actions"><button type="button" class="action-btn disconnect-btn" data-ledger-act="reset-open"${blocked ? ' disabled' : ''}>Reset the books…</button></div></div>` : '';
        const lastCleared = h.breaker_last_cleared && h.breaker_last_cleared.at
            ? `<p class="ledger-muted" id="ledgerBreakerCleared">Last continued past the safety limit ${esc(tsLabel(h.breaker_last_cleared.at))} (Kuwait)${h.breaker_last_cleared.note ? ` — “${esc(h.breaker_last_cleared.note)}”` : ''}.</p>` : '';
        const decidedRv = si && Array.isArray(si.review) ? si.review : [];
        const setupCard = si ? `<div class="ledger-card" id="ledgerSetupInfo"><h3 class="ledger-h3">The set-up</h3>
            <p>Set up ${si.cutover_at ? `on <strong>${esc(tsLabel(si.cutover_at))}</strong> (Kuwait)` : ''}${si.cutover_by_name ? ` by <strong>${esc(si.cutover_by_name)}</strong>` : ''} — the books start ${esc(ymdLong(si.cutover_date))}.</p>
            ${decidedRv.length ? `<details><summary class="ledger-muted">${decidedRv.length} review item${decidedRv.length === 1 ? ' was' : 's were'} accepted at set-up</summary><ul class="ledger-list">${decidedRv.map((r) => `<li>${esc(r.title || r.id)}${isNum(r.amount_kwd) ? ` — ${esc(fmtKwd(r.amount_kwd))} KWD` : ''} — “${esc(r.note || '')}”${r.decided_by_name ? ` (${esc(r.decided_by_name)})` : ''}</li>`).join('')}</ul></details>` : ''}</div>` : '';
        return `<section class="ledger-sec-body">
            <div class="ledger-sec-bar"><p class="ledger-muted">The books sync on their own every two minutes.</p>${sync}</div>
            <p class="ledger-note" id="ledgerSyncResult" hidden></p>
            ${breaker}
            <div class="ledger-tiles" id="ledgerHealthTiles">${tiles}</div>${integList}${lastErr}${lastCleared}
            ${stuckHtml}
            <div class="ledger-card"><h3 class="ledger-h3">Checks</h3>
                <div class="ledger-table-wrap"><table class="ledger-table" id="ledgerAnomalies"><thead><tr><th>What</th><th class="ledger-num">Count</th></tr></thead><tbody>${anomalyRows}</tbody></table></div></div>
            ${setupCard}
            ${reset}
        </section>`;
    }

    // ── Held (AM5 / AM19) ──
    function heldHtml(model) {
        if (!isSetUp(model)) return notSetUpHtml(model);
        const hd = model.held || {};
        const intro = `<div class="ledger-card ledger-intro"><p><strong>Recorded after setup, belongs before it.</strong> Money recorded after the books were set up but for a month before them. Nothing posts until you decide:</p>
            <ul class="ledger-list"><li><strong>${HELD_DECISION.opening}</strong> — Odoo’s opening figures already include it, so nothing is counted twice (for a student’s payment, only his account is brought in line).</li>
            <li><strong>${HELD_DECISION.new}</strong> — it was not in Odoo, so it posts like any other payment.</li></ul></div>`;
        const filter = `<div class="ledger-filters"><label class="ledger-field"><span>Show</span><select class="filter-select" data-ledger-held-filter>
            <option value="open"${hd.filter !== 'all' ? ' selected' : ''}>To decide</option><option value="all"${hd.filter === 'all' ? ' selected' : ''}>All</option></select></label></div>`;
        if (hd.error) return `<section class="ledger-sec-body">${intro}${filter}<p class="ledger-error">${esc(hd.error)}</p></section>`;
        if (!hd.items) return `<section class="ledger-sec-body">${intro}${filter}${loadingHtml('Loading held items…')}</section>`;
        const items = hd.items.filter((i) => hd.filter === 'all' || !i.decision);
        const cards = items.map((i) => {
            const decided = !!i.decision;
            const pending = hd.confirming && hd.confirming.id === i.id ? hd.confirming.decision : null;
            const actions = decided
                ? `<p class="ledger-decided">✓ ${esc(HELD_DECISION[i.decision] || i.decision)}${i.decided_by_name ? ` — ${esc(i.decided_by_name)}` : ''}${i.decided_at ? `, ${esc(tsLabel(i.decided_at))}` : ''}</p>${i.note ? `<p class="ledger-muted">“${esc(i.note)}”</p>` : ''}`
                : `<label class="ledger-field ledger-field-block"><span>Note (optional)</span><input type="text" class="filter-input no-icon" data-ledger-held-note="${esc(i.id)}" value="${esc((hd.notes || {})[i.id] || '')}" maxlength="500" autocomplete="off"></label>
                   ${pending ? `<div class="ledger-confirm-row"><span>Post as “${esc(HELD_DECISION[pending])}”? This cannot be changed afterwards.</span>
                        <button type="button" class="action-btn gdrive-btn" data-ledger-act="held-confirm" data-id="${esc(i.id)}">Confirm</button>
                        <button type="button" class="action-btn" data-ledger-act="held-cancel">Cancel</button></div>`
                    : `<div class="ledger-actions"><button type="button" class="action-btn" data-ledger-act="held-decide" data-id="${esc(i.id)}" data-decision="opening">${HELD_DECISION.opening}</button>
                        <button type="button" class="action-btn" data-ledger-act="held-decide" data-id="${esc(i.id)}" data-decision="new">${HELD_DECISION.new}</button></div>`}
                   <p class="ledger-error" data-ledger-held-error="${esc(i.id)}"></p>`;
            return `<div class="ledger-card ledger-held${decided ? ' ledger-held-done' : ''}" data-held-id="${esc(i.id)}">
                <div class="ledger-held-head"><span class="ledger-held-title">${esc(i.title)}</span><span class="ledger-amount ledger-nowrap">${esc(fmtKwd(i.amount_kwd))} KWD</span></div>
                <p class="ledger-muted">${esc(HELD_KINDS[i.kind] || i.kind)} · belongs to ${esc(monthLabel(i.belongs_to_period))} · ${i.recorded_at ? `recorded ${esc(tsLabel(i.recorded_at))}` : `found ${esc(tsLabel(i.detected_at))}`}${decided && i.still_held === false ? ' · <span class="ledger-tag ledger-tag-off" title="Its source changed since — the rule book no longer holds it">no longer held</span>' : ''}</p>
                ${actions}</div>`;
        }).join('');
        return `<section class="ledger-sec-body">${intro}${filter}${cards || `<div class="ledger-empty"><p class="empty-title">${hd.filter === 'all' ? 'Nothing held' : 'Nothing to decide'}</p><p class="empty-text">Money recorded after setup that belongs to a month before it waits here.</p></div>`}</section>`;
    }

    // ── Settlements (Run 47 — plan §2.3 / R14, amendments A2, A3, A9) ──
    // A gateway transfers what it captured, less its fees and less the refunds
    // paid from it. The accountant picks the ITEMS one transfer covers (every
    // receipt already carries the fee the books estimated for it, R10), types
    // what reached the bank, and the difference is the fee the estimate missed.
    // This file only PREVIEWS that arithmetic — the server computes the real
    // lines (R14) from the same items. The preview's inputs are the server's own
    // per-item figures: F is what the books BOOKED (A2(b)), so a payment from
    // before the books' start carries 0 and is never re-estimated here.
    const SETTLE_GATEWAYS = [['payzah', 'Payzah'], ['deema', 'Deema']];
    const SETTLE_LABEL = Object.fromEntries(SETTLE_GATEWAYS);
    const SETTLE_MAX_ITEMS = 500;
    // The server's own refusals (planning/run47-contract.md §10.3), mirrored
    // verbatim so the panel never says something the server would not.
    const SETTLE_ERR = {
        none: 'Pick the payments this transfer covers.',
        tooMany: 'Too many payments in one settlement (at most 500).',
        future: 'settled_on cannot be in the future.',
        net: 'The amount received must be a number of KWD.',
        overGross: 'The amount received cannot be more than the payments it settles.',
        // as built by E3 (ledger/fees.js) beyond the contract's list — the same words
        date: 'settled_on must look like YYYY-MM-DD.',
        reason: 'A reason is required.',
    };
    // Amendment A9 — a QUESTION, not a refusal: E26 (the gateway took less than
    // the estimate) is legitimate, and so is a capture still being confirmed.
    const SETTLE_CONFIRM_OVER = 'The amount received is more than these payments after estimated fees — a payment in this transfer may not be confirmed here yet (payments are re-checked every 10 minutes). Record it anyway?';
    const SETTLE_ITEM_KIND = { entry: 'Payment', attempt: 'Duplicate / dead-link capture', refund: 'Refund paid from the gateway' };
    function settleKey(it) { return `${it.type}:${it.id}`; }
    // Fix round (the verifier's MEDIUM, A2 / E27): the candidates carry NO default
    // lower bound — the first November transfer pays late-October captures that sit
    // in Odoo's unsettled figure. A payment dated BEFORE the books' start
    // (`before_books`) is listed UNTICKED: one Odoo already settled must never be
    // ticked by default, so the accountant ticks the ones this transfer covers.
    function settleDefaultPicks(items) {
        const sel = {};
        (items || []).forEach((it) => { if (!it.before_books) sel[settleKey(it)] = true; });
        return sel;
    }
    // What one item adds to the gross, in fils: a refund paid from the gateway
    // REDUCES what it transfers (plan P17) — negative whatever sign it arrives with.
    function settleItemFils(it) {
        const f = toFils((it && it.amount_kwd) || 0);
        return it && it.type === 'refund' ? -Math.abs(f) : f;
    }
    function settleFeeFils(it) { return it && it.type !== 'refund' ? toFils(it.estimated_fee_kwd || 0) : 0; }
    function settlementPreview(items, netRaw) {
        let gross = 0; let fees = 0;
        (items || []).forEach((it) => { gross += settleItemFils(it); fees += settleFeeFils(it); });
        const p = parseKwd(netRaw, false);
        const net = (p.empty || p.error) ? null : p.fils;
        return { count: (items || []).length, gross, fees, expected: gross - fees, net, diff: net === null ? null : gross - fees - net, netInvalid: !p.empty && !!p.error };
    }
    // The server's checks, in its order and with its sentences. `confirm` is A9.
    function settlementCheck(form, items, todayYmd) {
        const pv = settlementPreview(items, form && form.net);
        if (!pv.count) return { error: SETTLE_ERR.none, pv, confirm: false };
        if (pv.count > SETTLE_MAX_ITEMS) return { error: SETTLE_ERR.tooMany, pv, confirm: false };
        const on = String((form && form.settled_on) || '');
        if (!/^\d{4}-\d{2}-\d{2}$/.test(on)) return { error: SETTLE_ERR.date, pv, confirm: false };
        if (todayYmd && on > String(todayYmd)) return { error: SETTLE_ERR.future, pv, confirm: false };
        if (pv.net === null) return { error: SETTLE_ERR.net, pv, confirm: false };
        if (pv.net > pv.gross) return { error: SETTLE_ERR.overGross, pv, confirm: false };
        return { error: null, pv, confirm: pv.net > pv.expected };
    }
    // POST /api/ledger/settlements — exactly the contract's body.
    function settlementBody(form, items) {
        return {
            gateway: form.gateway, settled_on: form.settled_on, net_kwd: parseKwd(form.net, false).kwd,
            items: (items || []).map((it) => ({ type: it.type, id: it.id })),
            reference: String(form.reference || '').trim(), note: String(form.note || '').trim(),
        };
    }
    // The selected candidates, in the list's own order.
    function settleSelected(form) {
        const sel = (form && form.selected) || {};
        return ((form && form.items) || []).filter((it) => sel[settleKey(it)]);
    }
    function signedKwd(fils) { return (fils > 0 ? '+' : '') + fmtKwd(fils / 1000); }
    function settlePreviewHtml(pv, gatewayLabel) {
        const tiles = [
            tileHtml('Payments picked', `${fmtKwd(pv.gross / 1000)} KWD`, `${pv.count} item${pv.count === 1 ? '' : 's'} — refunds count against it.`, null),
            tileHtml('Fees the books estimated', `${fmtKwd(pv.fees / 1000)} KWD`, 'Booked to Payment gateway fees (5200) on each payment.', null),
            tileHtml('Expected in the bank', `${fmtKwd(pv.expected / 1000)} KWD`, 'Payments picked, less the estimated fees.', null),
        ];
        let line;
        if (pv.netInvalid) line = `<p class="ledger-error">${esc(SETTLE_ERR.net)}</p>`;
        else if (pv.net === null) line = '<p class="ledger-muted">Type the amount that reached the bank to see the difference.</p>';
        else if (pv.diff === 0) line = `<p class="ledger-ok">✓ The bank amount matches the estimate exactly — no fee difference to book.</p>`;
        else if (pv.diff > 0) line = `<p class="ledger-note">${esc(gatewayLabel)} kept <strong>${esc(fmtKwd(pv.diff / 1000))} KWD</strong> more in fees than the books estimated — it is booked to Payment gateway fees (5200) on the settlement date.</p>`;
        else line = `<p class="ledger-note">${esc(gatewayLabel)} kept <strong>${esc(fmtKwd(-pv.diff / 1000))} KWD</strong> less in fees than the books estimated — it is taken back from Payment gateway fees (5200) on the settlement date.</p>`;
        // A fee difference is the normal case (the estimate is an estimate) — no ⚠ for it.
        tiles.push(tileHtml('Difference', pv.diff === null ? '—' : `${signedKwd(pv.diff)} KWD`, 'Expected minus what reached the bank.', pv.diff === 0 ? 'ok' : null));
        return `<div class="ledger-tiles ledger-settle-tiles">${tiles.join('')}</div>${line}`;
    }
    function settleCandidateRowsHtml(form) {
        const sel = form.selected || {};
        return (form.items || []).map((it) => {
            const k = settleKey(it);
            const neg = it.type === 'refund';
            const who = it.customer && it.customer.name ? ` · ${esc(it.customer.name)}` : '';
            const ref = it.reference ? `<span class="ledger-mono">${esc(it.reference)}</span>` : '';
            const kind = (it.type === 'entry' ? '' : `<span class="ledger-tag${neg ? ' ledger-tag-off' : ''}">${esc(SETTLE_ITEM_KIND[it.type] || it.type)}</span> `)
                + (it.before_books ? '<span class="ledger-tag ledger-tag-off">Before the books</span> ' : '');
            return `<tr data-settle-item="${esc(k)}">
                <td class="ledger-settle-pick"><input type="checkbox" class="ledger-check" data-ledger-sitem="${esc(k)}"${sel[k] ? ' checked' : ''} aria-label="Include ${esc(it.title || 'this payment')}"></td>
                <td class="ledger-nowrap" data-label="Date">${esc(ymdLabel(it.date))}</td>
                <td class="ledger-desc ledger-stack-full">${kind}${esc(it.title || '')}${it.short_label ? ` <span class="ledger-row-note ledger-inline">${esc(it.short_label)}</span>` : ''}<div class="ledger-row-note">${ref}${who}</div></td>
                <td class="ledger-num ledger-nowrap" data-label="Amount (KWD)">${esc(fmtKwd(settleItemFils(it) / 1000))}</td>
                <td class="ledger-num ledger-nowrap${neg ? ' ledger-stack-empty' : ''}" data-label="Est. fee (KWD)">${neg ? '' : esc(fmtKwd(settleFeeFils(it) / 1000))}</td></tr>`;
        }).join('');
    }
    function settleCandidatesHtml(form) {
        if (form.loadError) return `<p class="ledger-error">${esc(form.loadError)}</p>`;
        if (!form.items) return loadingHtml('Finding the payments…');
        if (!form.items.length) return `<div class="ledger-empty"><p class="empty-title">Nothing to settle</p><p class="empty-text">No ${esc(SETTLE_LABEL[form.gateway] || '')} payment in these dates is waiting for a settlement.</p></div>`;
        const n = settleSelected(form).length;
        return `<div class="ledger-sec-bar"><p class="ledger-muted" id="ledgerSettleCount">${n} of ${form.items.length} picked</p>
                <div class="ledger-actions"><button type="button" class="action-btn ledger-small" data-ledger-act="settle-all">Pick all</button><button type="button" class="action-btn ledger-small" data-ledger-act="settle-none">Clear</button></div></div>
            <div class="ledger-table-wrap"><table class="ledger-table ledger-stack" id="ledgerSettleCandidates">
                <thead><tr><th><span class="ledger-sr">Pick</span></th><th>Date</th><th>Payment</th><th class="ledger-num">Amount (KWD)</th><th class="ledger-num">Est. fee (KWD)</th></tr></thead>
                <tbody>${settleCandidateRowsHtml(form)}</tbody></table></div>`;
    }
    function settlementFormHtml(model) {
        const form = model.settle.form;
        const gwBtns = SETTLE_GATEWAYS.map(([id, label]) => `<label class="ledger-seg${form.gateway === id ? ' active' : ''}"><input type="radio" name="ledgerSettleGw" value="${id}" data-ledger-sf="gateway"${form.gateway === id ? ' checked' : ''}> ${esc(label)}</label>`).join('');
        const setUp = isSetUp(model);
        const fromHint = setUp && model.health.cutover_date
            ? `Every payment waiting for a settlement, by default. Payments captured before the books’ start (${esc(ymdLong(model.health.cutover_date))}) that this transfer covers belong here too — they are listed unticked: tick them, they are in Odoo’s unsettled figure, with no fee estimated.`
            : 'Every payment waiting for a settlement, by default.';
        return `<section class="ledger-sec-body ledger-settle-form" id="ledgerSettleForm">
            <div class="ledger-sec-bar ledger-sec-bar-start"><button type="button" class="action-btn" data-ledger-act="settle-back">← Settlements</button>
                <h3 class="ledger-h3">Record a settlement</h3></div>
            <div class="ledger-card"><h3 class="ledger-h3"><span class="ledger-step">1</span> Which gateway, which payments</h3>
                <div class="ledger-segs" role="radiogroup" aria-label="Gateway">${gwBtns}</div>
                <div class="ledger-filters">
                    <label class="ledger-field"><span>Captured from</span><input type="date" class="filter-input filter-date" data-ledger-sf="from" value="${esc(form.from || '')}"></label>
                    <label class="ledger-field"><span>To</span><input type="date" class="filter-input filter-date" data-ledger-sf="to" value="${esc(form.to || '')}" max="${esc(model.todayYmd || '')}"></label>
                </div>
                <p class="ledger-muted">${fromHint} Untick anything this transfer did not include.</p>
                <div id="ledgerSettleCands">${settleCandidatesHtml(form)}</div></div>
            <div class="ledger-card"><h3 class="ledger-h3"><span class="ledger-step">2</span> What reached the bank</h3>
                <div class="ledger-filters">
                    <label class="ledger-field"><span>Received (KWD) *</span><input type="text" class="filter-input no-icon ledger-amt-input" data-ledger-sf="net" value="${esc(form.net || '')}" placeholder="0.000" autocomplete="off" inputmode="decimal"></label>
                    <label class="ledger-field"><span>Date received *</span><input type="date" class="filter-input filter-date" data-ledger-sf="settled_on" value="${esc(form.settled_on || '')}" max="${esc(model.todayYmd || '')}"></label>
                    <label class="ledger-field ledger-field-wide"><span>Bank reference</span><input type="text" class="filter-input no-icon" data-ledger-sf="reference" value="${esc(form.reference || '')}" maxlength="120" autocomplete="off" placeholder="e.g. TRX-8812"></label>
                </div>
                <label class="ledger-field ledger-field-block"><span>Note</span><input type="text" class="filter-input no-icon" data-ledger-sf="note" value="${esc(form.note || '')}" maxlength="500" autocomplete="off"></label>
                <div id="ledgerSettlePreview">${settlePreviewHtml(settlementPreview(settleSelected(form), form.net), SETTLE_LABEL[form.gateway] || 'The gateway')}</div>
                <div id="ledgerSettleConfirm"></div>
                <p class="ledger-error" id="ledgerSettleError">${esc(form.saveError || '')}</p>
                <div class="ledger-actions"><button type="button" class="action-btn gdrive-btn" id="ledgerSettleSave" data-ledger-act="settle-save"${form.busy ? ' disabled' : ''}>${form.busy ? 'Saving…' : 'Record the settlement'}</button></div>
            </div></section>`;
    }
    function settleConfirmHtml() {
        return `<div class="ledger-confirm-row" id="ledgerSettleConfirmRow"><span>${esc(SETTLE_CONFIRM_OVER)}</span>
            <button type="button" class="action-btn gdrive-btn" data-ledger-act="settle-confirm-yes">Record it anyway</button>
            <button type="button" class="action-btn" data-ledger-act="settle-confirm-no">Go back</button></div>`;
    }
    function settlementRowHtml(s, st) {
        const open = !!(st.expanded || {})[s.id];
        const diff = toFils(s.difference_kwd || 0);
        const status = s.voided ? `<span class="ledger-tag ledger-tag-off">Voided</span>` : '';
        const row = `<tr class="ledger-row${s.voided ? ' ledger-inactive' : ''}" data-ledger-act="settle-toggle" data-id="${esc(s.id)}" tabindex="0" aria-expanded="${open}">
            <td class="ledger-nowrap" data-label="Date">${esc(ymdLabel(s.settled_on))} ${status}</td>
            <td class="ledger-num ledger-nowrap" data-label="Received (KWD)"><span class="ledger-amount">${esc(fmtKwd(s.net_kwd))}</span></td>
            <td class="ledger-num ledger-nowrap" data-label="Payments (KWD)">${esc(fmtKwd(s.gross_kwd))}</td>
            <td class="ledger-num ledger-nowrap" data-label="Est. fees (KWD)">${esc(fmtKwd(s.estimated_fees_kwd))}</td>
            <td class="ledger-num ledger-nowrap" data-label="Difference (KWD)">${esc(signedKwd(diff))}</td>
            <td class="ledger-desc ledger-stack-full">${s.reference ? `<span class="ledger-mono">${esc(s.reference)}</span>` : '<span class="ledger-muted">No reference</span>'}<div class="ledger-row-note">${(s.items || []).length} item${(s.items || []).length === 1 ? '' : 's'} · ${open ? 'tap to close' : 'tap for the payments'}</div></td></tr>`;
        if (!open) return row;
        const items = (s.items || []).map((it) => `<tr><td class="ledger-nowrap" data-label="Date">${esc(ymdLabel(it.date))}</td>
            <td class="ledger-desc ledger-stack-full">${it.type === 'entry' ? '' : `<span class="ledger-tag ledger-tag-off">${esc(SETTLE_ITEM_KIND[it.type] || it.type)}</span> `}${esc(it.title || '')}${it.short_label ? ` <span class="ledger-row-note ledger-inline">${esc(it.short_label)}</span>` : ''}</td>
            <td class="ledger-num ledger-nowrap" data-label="Amount (KWD)">${esc(fmtKwd(settleItemFils(it) / 1000))}</td>
            <td class="ledger-num ledger-nowrap${it.type === 'refund' ? ' ledger-stack-empty' : ''}" data-label="Est. fee (KWD)">${it.type === 'refund' ? '' : esc(fmtKwd(settleFeeFils(it) / 1000))}</td></tr>`).join('');
        const voiding = st.voiding === s.id;
        const actions = s.voided
            ? `<p class="ledger-muted">Voided${s.voided_by_name ? ` by ${esc(s.voided_by_name)}` : ''}${s.voided_at ? ` · ${esc(tsLabel(s.voided_at))}` : ''}${s.void_reason ? ` — “${esc(s.void_reason)}”` : ''}. Its payments are free to settle again.</p>`
            : voiding
                ? `<div class="ledger-void-row"><label class="ledger-field ledger-field-block"><span>Why is this settlement being voided? *</span><input type="text" class="filter-input no-icon" data-ledger-svoid="${esc(s.id)}" value="${esc((st.voidReason || {})[s.id] || '')}" maxlength="500" autocomplete="off"></label>
                    <div class="ledger-actions"><button type="button" class="action-btn disconnect-btn" data-ledger-act="settle-void-go" data-id="${esc(s.id)}">Void the settlement</button><button type="button" class="action-btn" data-ledger-act="settle-void-cancel">Cancel</button></div>
                    <p class="ledger-error" data-ledger-svoid-error="${esc(s.id)}"></p></div>`
                : `<div class="ledger-actions"><button type="button" class="action-btn" data-ledger-act="settle-void-open" data-id="${esc(s.id)}">Void…</button></div>`;
        return `${row}<tr class="ledger-settle-detail"><td colspan="6" class="ledger-stack-full">
            <div class="ledger-meta">
                <div class="ledger-meta-row"><span class="ledger-meta-k">Recorded</span><span class="ledger-meta-v">${esc(s.created_by_name || '—')} · ${esc(tsLabel(s.created_at))} (Kuwait)</span></div>
                ${s.note ? `<div class="ledger-meta-row"><span class="ledger-meta-k">Note</span><span class="ledger-meta-v">${esc(s.note)}</span></div>` : ''}
            </div>
            <div class="ledger-table-wrap"><table class="ledger-table ledger-stack ledger-settle-items"><thead><tr><th>Date</th><th>Payment</th><th class="ledger-num">Amount (KWD)</th><th class="ledger-num">Est. fee (KWD)</th></tr></thead>
                <tbody>${items || '<tr><td colspan="4" class="ledger-muted">No items.</td></tr>'}</tbody></table></div>
            ${actions}</td></tr>`;
    }
    function settlementsHtml(model) {
        const st = model.settle || {};
        if (st.form) return settlementFormHtml(model);
        const setUp = isSetUp(model);
        const gw = st.gateway || 'payzah';
        const intro = `<div class="ledger-card ledger-intro"><p><strong>A settlement is a gateway’s transfer to the bank.</strong> Pick the payments it covers and type what arrived; the difference from the fees the books estimated is booked to Payment gateway fees (5200).</p>
            ${setUp ? '' : '<p class="ledger-muted" id="ledgerSettleNotSetUp">The books are not set up yet, so no balance is shown here. Settlements dated before the books’ start date belong in Odoo — its opening figures already count them.</p>'}</div>`;
        const d = st.data;
        const clearing = setUp && d && d.clearing ? `<div class="ledger-tiles ledger-tiles-3" id="ledgerClearing">
            ${tileHtml('Payzah — not yet transferred', `${fmtKwd(d.clearing.payzah_kwd)} KWD`, 'Captured, less estimated fees, refunds and settlements so far.', null)}
            ${tileHtml('Deema — not yet transferred', `${fmtKwd(d.clearing.deema_kwd)} KWD`, 'Captured, less estimated fees, refunds and settlements so far.', null)}</div>` : '';
        const bar = `<div class="ledger-sec-bar"><label class="ledger-field"><span>Gateway</span><select class="filter-select" data-ledger-sgw>${SETTLE_GATEWAYS.map(([id, label]) => `<option value="${id}"${gw === id ? ' selected' : ''}>${esc(label)}</option>`).join('')}</select></label>
            <button type="button" class="action-btn gdrive-btn" data-ledger-act="settle-new">+ Record a settlement</button></div>`;
        let list;
        if (st.error) list = `<p class="ledger-error">${esc(st.error)}</p>`;
        else if (!d) list = loadingHtml('Loading the settlements…');
        else if (!(d.settlements || []).length) list = `<div class="ledger-empty"><p class="empty-title">No ${esc(SETTLE_LABEL[gw])} settlements yet</p><p class="empty-text">Record one when ${esc(SETTLE_LABEL[gw])}’s transfer reaches the bank.</p></div>`;
        else {
            list = `<div class="ledger-table-wrap"><table class="ledger-table ledger-stack" id="ledgerSettlements">
                <thead><tr><th>Date</th><th class="ledger-num">Received (KWD)</th><th class="ledger-num">Payments (KWD)</th><th class="ledger-num">Est. fees (KWD)</th><th class="ledger-num">Difference (KWD)</th><th>Reference</th></tr></thead>
                <tbody>${d.settlements.map((s) => settlementRowHtml(s, st)).join('')}</tbody></table></div>`;
        }
        return `<section class="ledger-sec-body">${intro}${clearing}${bar}${list}</section>`;
    }

    // ── The setup wizard (full access, not set up) ──
    function wizardHtml(model) {
        const cut = model.cutover;
        const wiz = model.wizard;
        if (!isFull(model)) return `<section class="ledger-sec-body"><p class="ledger-error">Only an owner account can set up or reset the books.</p></section>`;
        if (model.cutoverError) return `<section class="ledger-sec-body"><p class="ledger-error">${esc(model.cutoverError)}</p></section>`;
        if (!cut || !wiz) return `<section class="ledger-sec-body">${loadingHtml('Reading the history…')}</section>`;
        if (cut.state !== 'not_set_up') return `<section class="ledger-sec-body"><p class="ledger-note">The books are set up.</p></section>`;
        const opts = cutoverOptions(model.cutoverDefault || cut.cutover_date, cut.today || model.todayYmd);
        const warnings = (cut.warnings || []).map((w) => `<p class="ledger-warn-line">⚠ ${esc(w)}</p>`).join('');
        const step1 = `<div class="ledger-card" id="ledgerWizStart"><h3 class="ledger-h3"><span class="ledger-step">1</span> When the books start</h3>
            ${warnings}
            <label class="ledger-field"><span>The books start on</span>
                <select class="filter-select" data-ledger-wiz="cutoverDate"${opts.length < 2 ? ' disabled' : ''}>${opts.map((o) => `<option value="${esc(o)}"${o === cut.cutover_date ? ' selected' : ''}>${esc(ymdLong(o))}</option>`).join('')}</select></label>
            <p class="ledger-muted">The opening balances are Odoo’s figures at the close of the day before. A later start date is possible only on the 1st of a month that has begun; picking one recomputes the figures below.</p></div>`;
        // review
        const items = cut.review || [];
        const blocking = items.filter(isBlocking);
        const info = items.filter((i) => !isBlocking(i));
        const byKind = (list) => {
            const g = {};
            list.forEach((i) => { (g[i.kind] = g[i.kind] || []).push(i); });
            return Object.keys(g).sort((a, b) => {
                const ia = REVIEW_ORDER.indexOf(a); const ib = REVIEW_ORDER.indexOf(b);
                return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
            }).map((k) => [k, g[k]]);
        };
        const itemHtml = (i) => {
            const r = wiz.review[i.id] || {};
            const serverDecided = i.decided === true;
            const accepted = serverDecided || !!(r.accepted && String(r.note || '').trim());
            const lk = linkFor(i.link, i.customer);
            const late = model.undecided && model.undecided.has(i.id) && !accepted;
            return `<div class="ledger-rv${accepted ? ' ledger-rv-done' : ''}${late ? ' ledger-rv-late' : ''}" data-rv-id="${esc(i.id)}">
                <div class="ledger-rv-head"><span class="ledger-rv-title">${esc(i.title)}</span>${isNum(i.amount_kwd) ? `<span class="ledger-amount ledger-nowrap">${esc(fmtKwd(i.amount_kwd))} KWD</span>` : isNum(i.hours) ? `<span class="ledger-amount ledger-nowrap">${esc(String(Number(i.hours)))} h</span>` : ''}</div>
                <div class="ledger-rv-meta">${i.customer ? `Student: <strong>${esc(i.customer.name)}</strong>` : '<span class="ledger-muted">No student</span>'}${lk ? ` · <a href="${esc(lk.url)}" target="_blank" rel="noopener">${esc(lk.label)} ↗</a>` : ''}</div>
                ${serverDecided
                    ? `<p class="ledger-decided">✓ Decided${i.note ? ` — “${esc(i.note)}”` : ''}</p>`
                    : accepted
                    ? `<p class="ledger-decided">✓ Accepted — “${esc(r.note)}” <button type="button" class="ledger-linkbtn" data-ledger-act="rv-undo" data-id="${esc(i.id)}">Change</button></p>`
                    : `<label class="ledger-field ledger-field-block"><span>Reason</span><textarea class="filter-input no-icon ledger-textarea" rows="2" data-ledger-rv-note="${esc(i.id)}" placeholder="What was done, or why it is right as it is">${esc(r.note || '')}</textarea></label>
                       <div class="ledger-actions"><button type="button" class="action-btn gdrive-btn" data-ledger-act="rv-accept" data-id="${esc(i.id)}">Accept</button></div>
                       <p class="ledger-error" data-ledger-rv-error="${esc(i.id)}">${late ? 'New since this page was opened — decide it before posting.' : ''}</p>`}
            </div>`;
        };
        const blockingHtml = byKind(blocking).map(([k, list]) => `<div class="ledger-rv-group" data-rv-kind="${esc(k)}">
            <h4 class="ledger-h4">${esc(reviewKind(k).label)} <span class="ledger-muted">(${list.length})</span></h4>
            <p class="ledger-muted">${esc(reviewKind(k).help)}</p>${list.length > 1 ? `<div class="ledger-actions"><button type="button" class="ledger-linkbtn" data-ledger-act="rv-same-reason" data-kind="${esc(k)}">Copy the first reason to all ${list.length}</button></div>` : ''}
            ${list.map(itemHtml).join('')}</div>`).join('');
        const infoHtml = byKind(info).map(([k, list]) => {
            const ka = wiz.kinds[k] || {};
            const accepted = !!(ka.accepted && String(ka.note || '').trim());
            return `<details class="ledger-rv-group ledger-rv-info" data-rv-kind="${esc(k)}"${(model.openKinds || {})[k] ? ' open' : ''}>
                <summary><span class="ledger-h4">${esc(reviewKind(k).label)} <span class="ledger-muted">(${list.length}) — for information, does not block Post</span></span>${accepted ? ' <span class="ledger-ok">✓ Accepted</span>' : ''}</summary>
                <p class="ledger-muted">${esc(reviewKind(k).help)}</p>
                <ul class="ledger-list">${list.map((i) => { const lk = linkFor(i.link, i.customer); return `<li>${esc(i.title)}${isNum(i.amount_kwd) ? ` — ${esc(fmtKwd(i.amount_kwd))} KWD` : ''}${isNum(i.hours) ? ` — ${esc(String(Number(i.hours)))} h` : ''}${i.customer ? ` · ${esc(i.customer.name)}` : ''}${lk ? ` · <a href="${esc(lk.url)}" target="_blank" rel="noopener">${esc(lk.label)} ↗</a>` : ''}</li>`; }).join('')}</ul>
                ${accepted ? `<p class="ledger-decided">✓ All ${list.length} accepted — “${esc(ka.note)}” <button type="button" class="ledger-linkbtn" data-ledger-act="kind-undo" data-kind="${esc(k)}">Change</button></p>`
                    : `<label class="ledger-field ledger-field-block"><span>One reason for all ${list.length} (optional)</span><input type="text" class="filter-input no-icon" data-ledger-kind-note="${esc(k)}" value="${esc(ka.note || '')}" maxlength="500" autocomplete="off" placeholder="e.g. Odoo holds the accounts"></label>
                       <div class="ledger-actions"><button type="button" class="action-btn" data-ledger-act="kind-accept" data-kind="${esc(k)}">Accept all ${list.length} with this reason</button></div>`}
            </details>`;
        }).join('');
        const counts = reviewCounts(cut, wiz);
        const step2 = `<div class="ledger-card" id="ledgerWizReview"><h3 class="ledger-h3"><span class="ledger-step">2</span> Review <span class="ledger-muted" id="ledgerReviewCount">${counts.decided} of ${counts.blocking} decided</span></h3>
            <p class="ledger-muted">Each item below would move a student’s balance or income. Fix it in the panel first (the link opens it in a new tab — this page keeps what you typed), or accept it with a reason.</p>
            ${blocking.length ? blockingHtml : '<p class="ledger-ok">✓ Nothing to review.</p>'}
            ${info.length ? `<div class="ledger-rv-infohead"><h4 class="ledger-h4">For information</h4></div>${infoHtml}` : ''}</div>`;
        // opening
        const op = cut.opening || {};
        const acctIndex = {}; (model.accounts || []).forEach((a) => { acctIndex[a.code] = a; });
        const isGw = (c) => GATEWAY_OPENING.some((g) => g[0] === c);
        const opAccts = (op.accounts || []).filter((a) => !isGw(a.code)).map((a) => ({ code: a.code, computed_kwd: a.computed_kwd, name_en: a.name_en }))
            .concat((wiz.extraAccounts || []).filter((c) => !isGw(c) && !(op.accounts || []).some((a) => a.code === c)).map((c) => ({ code: c, computed_kwd: 0, extra: true })));
        // Run 47 (A2(d)): Payzah and Deema in their own block, always present.
        const gwRows = GATEWAY_OPENING.map(([code, gw]) => {
            const hist = (op.accounts || []).find((a) => a.code === code);
            const acc = acctIndex[code] || {};
            const w = wiz.accounts[code] || {};
            return `<tr data-op-acct="${esc(code)}" data-op-gateway="${esc(gw.toLowerCase())}">
                <td data-label="Gateway"><span class="ledger-acct-code">${esc(code)}</span> <span class="ledger-acct-name">${esc(acc.name_en || (hist && hist.name_en) || gw)}</span></td>
                <td class="ledger-num ledger-nowrap" data-label="From history">${esc(fmtKwd(hist ? hist.computed_kwd : 0))}</td>
                <td data-label="Odoo unsettled (gross)"><input type="text" class="filter-input no-icon ledger-amt-input" data-ledger-op="acct" data-key="${esc(code)}" value="${esc(w.balance || '')}" placeholder="same as history" autocomplete="off" aria-label="${esc(gw)} — Odoo unsettled gateway money, gross"></td>
                <td class="ledger-num ledger-nowrap" data-label="Difference" data-ledger-diff="acct:${esc(code)}"></td></tr>`;
        }).join('');
        const acctRows = opAccts.map((a) => {
            const acc = acctIndex[a.code] || {};
            const w = wiz.accounts[a.code] || {};
            return `<tr data-op-acct="${esc(a.code)}">
                <td data-label="Account"><span class="ledger-acct-code">${esc(a.code)}</span> <span class="ledger-acct-name">${esc(acc.name_en || a.name_en || '')}</span></td>
                <td class="ledger-num ledger-nowrap" data-label="From history">${a.extra ? '<span class="ledger-muted">—</span>' : esc(fmtKwd(a.computed_kwd))}</td>
                <td data-label="Odoo / bank figure"><input type="text" class="filter-input no-icon ledger-amt-input" data-ledger-op="acct" data-key="${esc(a.code)}" value="${esc(w.balance || '')}" placeholder="${a.extra ? '0.000' : 'same as history'}" autocomplete="off"></td>
                <td class="ledger-num ledger-nowrap" data-label="Difference" data-ledger-diff="acct:${esc(a.code)}"></td></tr>`;
        }).join('');
        const addable = (model.accounts || []).filter((a) => a.active !== false && (a.type === 'asset' || a.type === 'liability')
            && !['1200', '1290', '2100', '2200'].includes(a.code) && !isGw(a.code) && !opAccts.some((x) => x.code === a.code));
        const teacherRows = (op.teachers || []).map((t) => {
            const id = t.teacher && t.teacher.id;
            const w = wiz.teachers[id] || {};
            return `<tr data-op-teacher="${esc(id)}">
                <td data-label="Teacher">${esc(t.teacher && t.teacher.name)}</td>
                <td class="ledger-num ledger-nowrap" data-label="Owed, from history">${esc(fmtKwd(t.computed_payable_kwd))}</td>
                <td data-label="Odoo figure"><input type="text" inputmode="decimal" class="filter-input no-icon ledger-amt-input" data-ledger-op="teacher" data-key="${esc(id)}" value="${esc(w.payable || '')}" placeholder="same as history" autocomplete="off"></td>
                <td class="ledger-num ledger-nowrap" data-label="Difference" data-ledger-diff="teacher:${esc(id)}"></td></tr>`;
        }).join('');
        // ⚠ No inputmode="decimal" on the student and account boxes: the iPhone's
        // decimal keypad has NO minus sign, and both can open negative (a student's
        // credit). The teacher box keeps it — a payable is never negative.
        const opStudents = openingStudents(cut, wiz);
        const studentRows = opStudents.map((s) => {
            const id = s.id;
            const w = wiz.students[id] || {};
            const name = s.name || '';
            // an ADDED student (FX-A): Jam3ah's history holds nothing for him — 0.000 / 0.000 —
            // and the row can be taken off again (nothing typed in it is sent then).
            return `<tr data-op-student="${esc(id)}" data-search="${esc(name.toLowerCase())}"${s.extra ? ' data-op-extra="1"' : ''}>
                <td data-label="Student">${s.extra ? `<span class="ledger-op-added">${esc(name)}${s.phone ? ` <span class="ledger-muted ledger-nowrap">${esc(s.phone)}</span>` : ''} <span class="ledger-muted">· added</span> <button type="button" class="ledger-linkbtn" data-ledger-act="op-student-remove" data-id="${esc(id)}" aria-label="Take ${esc(name || 'this student')} off the list">Remove</button></span>` : esc(name)}</td>
                <td class="ledger-num ledger-nowrap" data-label="Account (1200)">${esc(fmtKwd(s.accounts_1200_kwd))}</td>
                <td class="ledger-num ledger-nowrap" data-label="Classes not yet paid (1290)">${esc(fmtKwd(s.unpaid_1290_kwd))}</td>
                <td data-label="Opening balance"><input type="text" class="filter-input no-icon ledger-amt-input" data-ledger-op="student" data-key="${esc(id)}" value="${esc(w.balance || '')}" placeholder="${s.extra ? '0.000' : 'same'}" autocomplete="off"${s.extra ? ` aria-label="${esc(name || 'Student')} — opening balance from Odoo"` : ''}></td>
                <td data-label="Reason"><input type="text" class="filter-input no-icon" data-ledger-op="student-reason" data-key="${esc(id)}" value="${esc(w.reason || '')}" placeholder="needed if changed" maxlength="300" autocomplete="off"></td></tr>`;
        }).join('');
        const opListed = new Set(opStudents.map((s) => s.id).filter(Boolean));
        const opFind = model.opFind || null;
        const step3 = `<div class="ledger-card" id="ledgerWizOpening"><h3 class="ledger-h3"><span class="ledger-step">3</span> Opening balances from Odoo</h3>
            <h4 class="ledger-h4">Cash, bank and other accounts</h4>
            <p class="ledger-muted">Enter the figure from Odoo or the bank statement. An empty box keeps the history figure; any difference posts against Opening balance equity (3100).</p>
            <div class="ledger-table-wrap"><table class="ledger-table ledger-stack" id="ledgerOpAccounts"><thead><tr><th>Account</th><th class="ledger-num">From history</th><th>Odoo / bank figure</th><th class="ledger-num">Difference</th></tr></thead><tbody>${acctRows || '<tr><td colspan="4" class="ledger-muted">No accounts.</td></tr>'}</tbody></table></div>
            ${addable.length ? `<div class="ledger-actions"><select class="filter-select" data-ledger-add-acct><option value="">+ Another account…</option>${addable.map((a) => `<option value="${esc(a.code)}">${esc(a.code)} · ${esc(a.name_en)}</option>`).join('')}</select></div>` : ''}
            <h4 class="ledger-h4">Odoo unsettled gateway money (gross)</h4>
            <p class="ledger-muted" id="ledgerOpGatewaysHint">${esc(GATEWAY_OPENING_HINT)}</p>
            <div class="ledger-table-wrap"><table class="ledger-table ledger-stack" id="ledgerOpGateways"><thead><tr><th>Gateway</th><th class="ledger-num">From history</th><th>Odoo unsettled (gross)</th><th class="ledger-num">Difference</th></tr></thead><tbody>${gwRows}</tbody></table></div>
            <h4 class="ledger-h4">What Jam3ah owes each teacher</h4>
            <p class="ledger-muted">From history: each teacher’s payroll (net) for every month before the books start, minus every transfer recorded. Enter Odoo’s figure where it differs.</p>
            <div class="ledger-table-wrap"><table class="ledger-table ledger-stack" id="ledgerOpTeachers"><thead><tr><th>Teacher</th><th class="ledger-num">Owed, from history</th><th>Odoo figure</th><th class="ledger-num">Difference</th></tr></thead><tbody>${teacherRows || '<tr><td colspan="4" class="ledger-muted">No teacher is owed anything.</td></tr>'}</tbody></table></div>
            <h4 class="ledger-h4">Students</h4>
            <p class="ledger-muted">Each student’s account from history: what he owes (a negative figure is credit he holds), and the part that is classes not yet paid. Change a balance only to match Odoo, with a reason — it posts its own line against Opening balance equity.</p>
            <p class="ledger-note" id="ledgerOpStudentsTrap">⚠ Odoo’s figure already counts every payment Odoo has. If a payment of that student for a class before the books start is recorded in Jam3ah after you post, it waits in Held — and either decision there would credit him a second time. Keep his balance from history where you can; if you use Odoo’s figure, tell the accountant which students you changed.</p>
            ${opStudents.length > 8 ? `<div class="ledger-filters"><label class="ledger-field ledger-field-wide"><span>Find a student</span><input type="search" class="filter-input no-icon" data-ledger-student-search placeholder="Type a name" autocomplete="off"></label></div>` : ''}
            <div class="ledger-table-wrap"><table class="ledger-table ledger-stack" id="ledgerOpStudents"><thead><tr><th>Student</th><th class="ledger-num">Account (1200)</th><th class="ledger-num">Classes not yet paid (1290)</th><th>Opening balance</th><th>Reason</th></tr></thead><tbody>${studentRows || '<tr><td colspan="5" class="ledger-muted">No student has a balance.</td></tr>'}</tbody></table></div>
            <div class="ledger-picker ledger-op-find" id="ledgerOpFind"><label class="ledger-field ledger-field-wide"><span>+ Another student</span>
                <input type="search" class="filter-input no-icon" data-ledger-op-find value="${esc(opFind ? opFind.q : '')}" placeholder="Search any student by name or phone" autocomplete="off"></label>
                <p class="ledger-muted">A student whose balance in Jam3ah is zero is not listed above — find him here to enter Odoo’s figure.</p>
                <div class="ledger-picker-results" id="ledgerOpFindResults">${opFindResultsHtml(opFind, opListed)}</div></div>
            <div class="ledger-equity" id="ledgerEquity"></div></div>`;
        const step4 = `<div class="ledger-card" id="ledgerWizPost"><h3 class="ledger-h3"><span class="ledger-step">4</span> Post</h3>
            <p class="ledger-muted">Post writes one opening entry dated on the start date and then posts everything since. It cannot be edited afterwards — only reset while no month has been closed.</p>
            <ul class="ledger-gate" id="ledgerPostGate"></ul>
            <label class="ledger-field ledger-field-block"><span>Type <strong>${CONFIRM_SETUP}</strong> to confirm</span><input type="text" class="filter-input no-icon" data-ledger-wiz="confirm" value="${esc(wiz.confirm || '')}" autocomplete="off" spellcheck="false" autocapitalize="characters"></label>
            <div class="ledger-actions"><button type="button" class="action-btn gdrive-btn" id="ledgerPostBtn" data-ledger-act="post" disabled>Set up the books</button></div>
            <p class="ledger-error" id="ledgerPostError"></p></div>`;
        return `<section class="ledger-sec-body ledger-wiz">${step1}${step2}${step3}${step4}</section>`;
    }
    // The parts of the wizard that change while the operator types.
    function wizardDerived(model) {
        const cut = model.cutover; const wiz = model.wizard;
        const out = { diffs: {}, review: '', equity: '', gate: '', canPost: false };
        if (!cut || !wiz) return out;
        const op = cut.opening || {};
        const diff = (raw, base, allowNeg) => {
            const p = parseKwd(raw, allowNeg);
            if (p.empty) return '';
            if (p.error) return '<span class="ledger-bad">?</span>';
            const d = p.fils - toFils(base || 0);
            return d === 0 ? '<span class="ledger-muted">same</span>' : `<span class="${d > 0 ? 'ledger-up' : 'ledger-down'}">${d > 0 ? '+' : ''}${esc(fmtKwd(d / 1000))}</span>`;
        };
        (op.accounts || []).forEach((a) => { out.diffs['acct:' + a.code] = diff((wiz.accounts[a.code] || {}).balance, a.computed_kwd, true); });
        (wiz.extraAccounts || []).concat(GATEWAY_OPENING.map((g) => g[0])).forEach((c) => { if (!(('acct:' + c) in out.diffs)) out.diffs['acct:' + c] = diff((wiz.accounts[c] || {}).balance, 0, true); });
        (op.teachers || []).forEach((t) => { const id = t.teacher && t.teacher.id; out.diffs['teacher:' + id] = diff((wiz.teachers[id] || {}).payable, t.computed_payable_kwd, false); });
        const c = reviewCounts(cut, wiz);
        out.review = `${c.decided} of ${c.blocking} decided`;
        const eq = equityPreview(cut, wiz, model.accountsByCode);
        if (eq.base !== null) {
            const side = (f) => (f >= 0 ? `${fmtKwd(f / 1000)} credit` : `${fmtKwd(-f / 1000)} debit`);
            out.equity = `<span class="ledger-equity-k">Opening balance equity (3100)</span>
                <span>From history: <strong>${esc(side(eq.base))}</strong>${eq.change ? ` · your figures change it by <strong>${esc((eq.change > 0 ? '+' : '') + fmtKwd(eq.change / 1000))}</strong> · it opens at <strong>${esc(side(eq.after))}</strong>` : ''}</span>
                <span class="ledger-muted">The balancing figure: the history’s income and costs before the start, plus every difference you entered.</span>`;
        }
        const g = postGate(cut, wiz);
        out.canPost = g.ok;
        const checks = [
            [cut.can_post === true, cut.can_post === true ? `Today is on or after ${ymdLong(cut.cutover_date)}.` : (cut.can_post_reason || 'The books cannot be set up yet.')],
            [c.decided >= c.blocking, c.blocking ? `Review: ${c.decided} of ${c.blocking} decided.` : 'Review: nothing to decide.'],
        ];
        const ov = overridesFrom(cut, wiz);
        const nOv = ov.overrides.students.length + ov.overrides.teachers.length + ov.overrides.accounts.length;
        checks.push([ov.errors.length === 0, ov.errors.length ? ov.errors[0] : `Opening balances: ${nOv ? `${nOv} figure${nOv === 1 ? '' : 's'} from Odoo` : 'the history figures'}.`]);
        checks.push([String(wiz.confirm || '').trim() === CONFIRM_SETUP, `Type ${CONFIRM_SETUP} to confirm.`]);
        out.gate = checks.map(([okv, text]) => `<li class="${okv ? 'ledger-gate-ok' : 'ledger-gate-no'}">${okv ? '✓' : '✗'} ${esc(text)}</li>`).join('');
        return out;
    }

    // ══════════════════════ Run 48 — PERIODS: closing a month ══════════════════════
    // planning/plan-run48.md §2.3, §5.5, §6 E5b-1; the server is ledger/periods.js.
    // Closed months are a CONTIGUOUS run from the books' first month: only the
    // EARLIEST open month can be closed (the server's `next_closable`) and only the
    // LATEST closed one reopened (`last_closed`) — so the screen offers exactly one
    // Close and at most one Reopen, never a button on every month. The checklist's
    // sentences are the SERVER's, shown verbatim; this file only adds a short
    // heading per key. BLOCKER_LABEL / WARNING_LABEL are pinned EQUAL to
    // periods.BLOCKER_KEYS / WARNING_KEYS by an executed test
    // (student-app/tests/run48-ledgerui.test.js) — a key the server adds before the
    // panel learns it still shows, under its server sentence.
    const YMD_RE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
    const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
    const PERIOD_STATE = {
        open: { label: 'Open', cls: 'ledger-tag-open' },
        closed: { label: '🔒 Closed', cls: 'ledger-tag-closed' },
        odoo: { label: 'Before the books (Odoo)', cls: 'ledger-tag-off' },
        dormant: { label: 'Books not set up', cls: 'ledger-tag-off' },
    };
    const BLOCKER_LABEL = {
        not_set_up: 'The books are not set up',
        before_cutover: 'Before the books start',
        already_closed: 'Already closed',
        earlier_open: 'An earlier month is still open',
        not_ended: 'The month has not ended',
        integrity: 'An integrity guard is missing',
        breaker: 'Paused by the safety limit',
        stuck_events: 'Changes that could not be posted',
        drift: 'Changes still not in the journal',
        held_undecided: 'Held items to decide',
        scheduled_classes: 'Classes still scheduled',
        completed_cancel_undecided: 'Cancelled completed classes to decide',
    };
    // Three keys are the SAME check Health counts — they read CHECK_LABEL (one label
    // per check, the Run 47 rule); `rateless_payees` is the wizard's rateless_payee.
    const WARNING_LABEL = {
        unrecorded_entries: 'Entries not Recorded yet',
        rateless_payees: CHECK_LABEL.rateless_payee,
        gateway_uncleared: 'Gateway money not yet in the bank',
        length_reviews: 'Length checks waiting',
        cancelled_undecided: 'Cancelled classes holding money',
        review_account: 'Money in Receipts under review',
        receivables: 'Students who still owe',
        unpaid_classes: 'Classes not paid',
        possible_double_receipt: 'Possible double receipt',
        wamd_unconfirmed: CHECK_LABEL.wamd_unconfirmed,
        unapplied_captures: CHECK_LABEL.unapplied_captures,
        unclassified_after_cutover: CHECK_LABEL.unclassified_after_cutover,
        late_pool_moves: 'Unpaid links that can still move pay',
        // Run 49 (plan §2.7.1): closing the month issues each active student's invoice.
        invoices_to_issue: 'Invoices to issue',
    };
    const REOPEN_REASON_ERR = 'Reopening a month needs a reason (3–500 characters).';   // the server's sentence

    // Where a checklist item opens. The shipped deep links open in a NEW tab, so
    // the checklist stays where it is (fix it there, then "Check again"); the
    // ledger's own places (Held, Health, an account statement) close the window
    // and go there. An entry (the panel has no deep link to one) and a month get none.
    // An `event` item is a rule-book event: one that could not post or is still
    // waiting (stuck_events, drift) is Health's business; one that DID post (an
    // unclassified receipt) is found in the Journal by its event key.
    const EVENT_KEYS_FOR_HEALTH = new Set(['stuck_events', 'drift']);
    function checklistItemDoor(it, key) {
        if (!it || !it.type) return null;
        if (LINK_URL[it.type] && it.id) return { url: LINK_URL[it.type](it.id), label: LINK_LABEL[it.type] };
        if (it.type === 'held') return { sec: 'held', label: 'Go to Held' };
        if (it.type === 'account' && it.id) return { acct: String(it.id), label: 'Open its statement' };
        if (it.type === 'event' && it.id && !EVENT_KEYS_FOR_HEALTH.has(key)) return { event: String(it.id), label: 'Show it in the Journal' };
        if (it.type === 'event' || it.type === 'guard' || it.type === 'ledger') return { sec: 'health', label: 'Go to Health' };
        return null;
    }
    function checklistItemHtml(it, key) {
        const door = checklistItemDoor(it, key);
        let link = '';
        if (door && door.url) link = ` <a class="ledger-cl-link" href="${esc(door.url)}" target="_blank" rel="noopener">${esc(door.label)} ↗</a>`;
        else if (door && door.sec) link = ` <button type="button" class="ledger-linkbtn ledger-cl-link" data-ledger-go="${esc(door.sec)}">${esc(door.label)}</button>`;
        else if (door && door.acct) link = ` <button type="button" class="ledger-linkbtn ledger-cl-link" data-ledger-goacct="${esc(door.acct)}">${esc(door.label)}</button>`;
        else if (door && door.event) link = ` <button type="button" class="ledger-linkbtn ledger-cl-link" data-ledger-event="${esc(door.event)}">${esc(door.label)}</button>`;
        return `<li><span class="ledger-cl-name">${esc(it.label || '')}</span>${it.detail ? ` <span class="ledger-cl-detail">· ${esc(it.detail)}</span>` : ''}${link}</li>`;
    }
    function checklistEntryHtml(e, labels, cls) {
        const items = Array.isArray(e.items) ? e.items : [];
        const n = Number(e.count) || 0;
        const more = n > items.length ? `<li class="ledger-cl-more">…and ${n - items.length} more</li>` : '';
        return `<div class="ledger-cl-entry ${cls}" data-cl-key="${esc(e.key)}">
            <h4 class="ledger-h4">${esc(labels[e.key] || checkLabel(e.key))}${n > 1 ? ` <span class="ledger-muted">(${n})</span>` : ''}</h4>
            <p class="ledger-cl-title">${esc(e.title)}</p>
            ${items.length ? `<ul class="ledger-list ledger-cl-items">${items.map((it) => checklistItemHtml(it, e.key)).join('')}${more}</ul>` : ''}</div>`;
    }
    // The ONE gate on the Close button. The server re-checks everything under its
    // locks; this only refuses what the server is certain to refuse.
    function closeGate(cl, ui) {
        if (!cl) return { ok: false, why: '' };
        if ((cl.blockers || []).length || cl.can_close !== true) return { ok: false, why: 'Fix the items in red first.' };
        if ((cl.warnings || []).length && !(ui && ui.ack)) return { ok: false, why: 'Tick “I have read these warnings” first.' };
        return { ok: true, why: '' };
    }
    function plural(n, one, many) { return Number(n) === 1 ? one : many; }
    // What a close keeps (close_summary — plan §5.5, as built by ledger/periods.js
    // closeSummary): the trial balance at the month's end, the month's P&L, each
    // payee's net pay, the counts. Read-only history.
    function summaryHtml(s) {
        if (!s || typeof s !== 'object') return '';
        const tb = s.trial_balance || {};
        const pl = s.pnl || {};
        const agree = toFils(tb.debit_kwd) === toFils(tb.credit_kwd);
        const tiles = [
            tileHtml('Trial balance', `${fmtKwd(tb.debit_kwd)} KWD`, `${agree ? 'Debits and credits agree' : `Credits ${fmtKwd(tb.credit_kwd)} KWD — they do not agree`}${tb.date ? ` at the end of ${ymdLong(tb.date)}` : ''}.`, agree ? null : 'bad'),
            tileHtml('Revenue', `${fmtKwd(pl.revenue_kwd)} KWD`, 'Income dated in the month.', null),
            tileHtml('Expenses', `${fmtKwd(pl.expense_kwd)} KWD`, 'Costs dated in the month.', null),
            tileHtml('Net', `${fmtKwd(pl.net_kwd)} KWD`, 'Revenue less expenses.', null),
        ].join('');
        const byAcc = Array.isArray(pl.by_account) ? pl.by_account : [];
        const accTable = byAcc.length ? `<div class="ledger-table-wrap"><table class="ledger-table ledger-summary-table"><thead><tr><th>Account</th><th class="ledger-num">KWD</th></tr></thead><tbody>${byAcc.map((a) =>
            `<tr><td><span class="ledger-acct-code">${esc(a.code)}</span> <span class="ledger-acct-name">${esc(a.name || '')}</span></td><td class="ledger-num ledger-nowrap">${esc(fmtKwd(a.kwd))}</td></tr>`).join('')}</tbody></table></div>` : '';
        const pay = Array.isArray(s.payroll) ? s.payroll : [];
        const payTable = pay.length ? `<h4 class="ledger-h4">Teacher pay for the month</h4><div class="ledger-table-wrap"><table class="ledger-table ledger-summary-table"><thead><tr><th>Paid to</th><th class="ledger-num">Net (KWD)</th></tr></thead><tbody>${pay.map((p) =>
            `<tr><td>${esc((p.payee && p.payee.name) || '—')}</td><td class="ledger-num ledger-nowrap">${esc(fmtKwd(p.net_kwd))}</td></tr>`).join('')}</tbody></table></div>` : '';
        const c = s.counts || {};
        const counts = (isNum(c.classes_completed) || isNum(c.entries))
            ? `<p class="ledger-muted">${Number(c.classes_completed) || 0} completed ${plural(c.classes_completed, 'class', 'classes')} · ${Number(c.entries) || 0} journal ${plural(c.entries, 'entry', 'entries')} dated in the month.</p>` : '';
        return `<div class="ledger-summary"><div class="ledger-tiles ledger-summary-tiles">${tiles}</div>${accTable}${payTable}${counts}</div>`;
    }
    function monthCardHtml(m, p) {
        const st = PERIOD_STATE[m.state] || { label: String(m.state || ''), cls: 'ledger-tag-off' };
        const label = m.label || monthLabel(m.period);
        const meta = [];
        if (m.closed_at) {
            meta.push([m.state === 'closed' ? 'Closed' : 'Last closed', `${esc(tsLabel(m.closed_at))} (Kuwait)${m.closed_by_name ? ` · ${esc(m.closed_by_name)}` : ''}${Number(m.close_count) > 1 ? ` · closed ${Number(m.close_count)} times` : ''}`]);
            if (m.close_note) meta.push(['Note', esc(m.close_note)]);
        }
        if (m.reopened_at) {
            const before = m.state === 'closed' && m.closed_at && String(m.reopened_at) < String(m.closed_at);
            meta.push([before ? 'Reopened earlier' : 'Reopened', `${esc(tsLabel(m.reopened_at))} (Kuwait)${m.reopened_by_name ? ` · ${esc(m.reopened_by_name)}` : ''}${m.reopen_reason ? ` — “${esc(m.reopen_reason)}”` : ''}`]);
        }
        const cac = Number(m.changed_after_close) || 0;
        const cacHtml = cac ? `<p class="ledger-bad ledger-cac" data-period-cac="${esc(m.period)}">⚠ ${cac} journal ${plural(cac, 'entry was', 'entries were')} posted after ${esc(label)} closed that ${plural(cac, 'belongs', 'belong')} to it — dated in a later open month and marked “for ${esc(label)}” in the Journal.</p>` : '';
        const ack = Array.isArray(m.close_warnings) ? m.close_warnings : [];
        const ackHtml = m.state === 'closed' && ack.length ? `<details class="ledger-month-more"><summary class="ledger-muted">${ack.length} ${plural(ack.length, 'warning was', 'warnings were')} acknowledged at the close</summary>
            <ul class="ledger-list">${ack.map((w) => `<li>${esc(w.title || WARNING_LABEL[w.key] || w.key)}</li>`).join('')}</ul></details>` : '';
        const sumHtml = m.summary ? `<details class="ledger-month-more"><summary class="ledger-muted">${m.state === 'closed' ? 'Figures kept at the close' : 'Figures kept at the last close'}</summary>${summaryHtml(m.summary)}</details>` : '';
        const invHtml = periodInvoicesHtml(m);
        const acts = [];
        if (p && p.next_closable === m.period) acts.push(`<button type="button" class="action-btn gdrive-btn" data-ledger-act="period-close" data-period="${esc(m.period)}">Close ${esc(label)}…</button>`);
        if (p && p.last_closed === m.period) acts.push(`<button type="button" class="action-btn" data-ledger-act="period-reopen" data-period="${esc(m.period)}">Reopen ${esc(label)}…</button>`);
        return `<div class="ledger-card ledger-month ledger-month-${esc(m.state)}" data-period="${esc(m.period)}">
            <div class="ledger-month-head"><h3 class="ledger-h3">${esc(label)}</h3><span class="ledger-tag ${st.cls}">${esc(st.label)}</span></div>
            ${meta.length ? `<div class="ledger-meta">${meta.map(([k, v]) => `<div class="ledger-meta-row"><span class="ledger-meta-k">${k}</span><span class="ledger-meta-v">${v}</span></div>`).join('')}</div>` : ''}
            ${cacHtml}${invHtml}${ackHtml}${sumHtml}
            ${acts.length ? `<div class="ledger-actions">${acts.join('')}</div>` : ''}</div>`;
    }
    function periodsHtml(model) {
        if (!isSetUp(model)) return notSetUpHtml(model);
        const pd = model.periods || {};
        const d = pd.data || null;
        const intro = `<div class="ledger-card ledger-intro" id="ledgerPeriodsIntro"><p><strong>Close a month once its classes and money are final.</strong> A closed month cannot change — for anyone, full access included — until someone with Accounting reopens it, with a reason. A payment, a normal refund or a salary transfer that arrives later is still recorded: it is dated in an open month and names the closed one.</p>
            <p class="ledger-muted">Months close in order and reopen from the latest.${d && d.cutover_month ? ` Months before ${esc(monthLabel(d.cutover_month))} are Odoo’s — closed for good.` : ''}</p></div>`;
        if (pd.error) return `<section class="ledger-sec-body">${intro}<p class="ledger-error">${esc(pd.error)}</p></section>`;
        if (!d) return `<section class="ledger-sec-body">${intro}${loadingHtml('Loading the months…')}</section>`;
        if (d.set_up === false) return notSetUpHtml(model);
        const months = (d.months || []).slice().sort((a, b) => (a.period < b.period ? 1 : a.period > b.period ? -1 : 0));
        return `<section class="ledger-sec-body">${intro}<div class="ledger-months" id="ledgerMonths">${months.map((m) => monthCardHtml(m, d)).join('')
            || '<div class="ledger-empty"><p class="empty-title">No months yet</p></div>'}</div></section>`;
    }
    // The checklist window's body (GET …/checklist, plan §5.5).
    function checklistHtml(cl, ui) {
        if (!cl) return loadingHtml('Checking the month…');
        const u = ui || {};
        const label = cl.label || monthLabel(cl.period);
        const blockers = cl.blockers || [];
        const warnings = cl.warnings || [];
        const pending = Number(cl.pending_events) || 0;
        const parts = [`<p class="ledger-muted">Closing ${esc(label)} freezes its classes, money records, teacher rates and pay adjustments — for everyone, until it is reopened with a reason. Payments, normal refunds and salary transfers for ${esc(label)} can still be recorded afterwards; they are dated in an open month.</p>`];
        if (cl.syncing) parts.push('<p class="ledger-note">The books are syncing — this list may be a moment old. Press Check again in a moment.</p>');
        if (pending) parts.push(`<p class="ledger-note" id="ledgerClPending">${pending} ${plural(pending, 'change is', 'changes are')} waiting to post — the close posts ${plural(pending, 'it', 'them')} first.</p>`);
        if (blockers.length) parts.push(`<div class="ledger-card ledger-card-bad" id="ledgerClBlockers"><h3 class="ledger-h3">⚠ Fix ${plural(blockers.length, 'this', 'these')} first</h3>${blockers.map((b) => checklistEntryHtml(b, BLOCKER_LABEL, 'ledger-cl-blocker')).join('')}</div>`);
        if (warnings.length) {
            parts.push(`<div class="ledger-card ledger-card-warn" id="ledgerClWarnings"><h3 class="ledger-h3">Check ${plural(warnings.length, 'this', 'these')} before closing</h3>
                <p class="ledger-muted">${plural(warnings.length, 'It does', 'They do')} not stop the close — but once ${esc(label)} is closed, its classes and amounts can no longer be corrected inside ${esc(label)} itself.</p>
                ${warnings.map((w) => checklistEntryHtml(w, WARNING_LABEL, 'ledger-cl-warning')).join('')}</div>`);
        }
        if (!blockers.length && !warnings.length) parts.push(`<p class="ledger-ok" id="ledgerClClean">✓ Nothing to fix and nothing to check — ${esc(label)} is ready to close.</p>`);
        if (cl.summary_preview) parts.push(`<details class="ledger-card ledger-cl-summary"><summary class="ledger-h4">What the close will keep on record</summary>${summaryHtml(cl.summary_preview)}</details>`);
        if (!blockers.length && cl.can_close === true) {
            if (warnings.length) parts.push(`<label class="ledger-ack" for="ledgerClAck"><input type="checkbox" class="ledger-check" id="ledgerClAck" data-ledger-cl-ack${u.ack ? ' checked' : ''}><span>I have read these warnings</span></label>`);
            parts.push(`<label class="ledger-field ledger-field-block"><span>Note for the record (optional)</span><textarea class="filter-input no-icon ledger-textarea" id="ledgerClNote" data-ledger-cl-note rows="2" maxlength="500" placeholder="e.g. Checked against the bank statement">${esc(u.note || '')}</textarea></label>`);
        }
        parts.push(`<p class="ledger-error" id="ledgerClError">${esc(u.error || '')}</p>`);
        return `<div class="ledger-form ledger-checklist" data-period="${esc(cl.period)}">${parts.join('')}</div>`;
    }
    function checklistFooterHtml(cl, ui) {
        const label = cl ? (cl.label || monthLabel(cl.period)) : '';
        const g = closeGate(cl, ui);
        const busy = !!(ui && ui.busy);
        return `<button type="button" class="action-btn" data-ledger-act="cl-refresh"${busy ? ' disabled' : ''}>Check again</button>
            <span class="ledger-footer-gap"></span>
            <button type="button" class="modal-btn" data-ledger-act="modal-close">Cancel</button>
            <button type="button" class="action-btn gdrive-btn" id="ledgerClCloseBtn" data-ledger-act="cl-close"${!g.ok || busy ? ' disabled' : ''} title="${esc(g.why)}">${busy ? 'Closing…' : `Close ${esc(label)}`}</button>`;
    }
    // Reopening (the latest closed month only — the server's order rule). The
    // words say what reopening really does: amendment A13's "anyone with
    // Appointments can change it" is about reopening a CLASS (completed →
    // scheduled), NOT a month — a completed class in a reopened month is locked
    // again (books set up + completed + open month), so it would be false here.
    function reopenFormHtml(m) {
        const label = m.label || monthLabel(m.period);
        return `<div class="ledger-form" data-period="${esc(m.period)}">
            <p>Reopening ${esc(label)} lets its classes, money records, teacher rates and pay adjustments change again, until it is closed again.</p>
            <p>Completed classes stay locked: changing who taught one, when it started, who attended or its price still needs Accounting access and a reason.</p>
            <p class="ledger-muted">The reopen and its reason are kept in the audit log, and the figures kept at the last close stay on record.</p>
            <label class="ledger-field ledger-field-block"><span>Why is ${esc(label)} being reopened? *</span><textarea class="filter-input no-icon ledger-textarea" id="ledgerReopenReason" rows="2" maxlength="500" placeholder="e.g. A refund for #1042 was recorded in the wrong month"></textarea></label>
            <p class="add-admin-error" id="ledgerReopenError"></p></div>`;
    }
    function reopenReasonError(raw) {
        const r = String(raw == null ? '' : raw).trim();
        return r.length < 3 || r.length > 500 ? REOPEN_REASON_ERR : null;
    }

    // ══════════════════════ Run 48 — MANUAL JOURNALS ══════════════════════
    // planning/plan-run48.md §2.6, §5.5, §6 E5b-2; the server is ledger/manual.js.
    // The templates are SERVED (GET /api/ledger/manual/templates — the hrEval.js
    // precedent), so this form can never offer a shape the server does not know;
    // the server re-checks every rule and its refusals are shown verbatim. The
    // sentences below are the server's own, mirrored only where the panel can be
    // certain (a missing description, an unbalanced entry) — a round trip saved,
    // never a different answer.
    const MJ_ERR = {
        date: 'The date must look like YYYY-MM-DD.',
        future: 'A journal entry cannot be dated in the future.',
        description: 'Say what the entry is (a description).',
        reason: 'A journal entry needs a reason (3–500 characters). It is kept in the financial audit log.',
        lines: 'A journal entry has 2 to 20 lines.',
        side: 'Each line is a debit or a credit, more than 0.000 — not both.',
        sameAccount: 'The two lines are on the same account — nothing would move.',
        reference: 'A chargeback names the class or the payment link the money came from.',
        relatesShape: '"Relates to" must be a month (YYYY-MM).',
        relates: '"Relates to" cannot be later than the entry\'s own month.',
    };
    const MJ_REVERSE_REASON = 'Reversing an entry needs a reason (3–500 characters). It is kept in the financial audit log.';
    const MJ_MAX_LINES = 20;
    function blankMjLine() { return { account: '', debit: '', credit: '', customer: null, category: '', memo: '' }; }
    function blankManual(tplId, todayYmd) {
        return {
            tpl: tplId || 'credit_note', date: todayYmd || '', description: '', reason: '', relates: '', amount: '',
            debit: { account: '', customer: null, category: '' }, credit: { account: '', customer: null, category: '' },
            lines: [blankMjLine(), blankMjLine()], ref: null, refType: 'appointment', refQuery: '', refResults: null, refError: '',
            busy: false, error: '', confirmLarge: null, confirmed: false,
        };
    }
    function tplOf(templates, id) { return (templates || []).find((t) => t.id === id) || null; }
    function isTwoLine(tpl) { return !!(tpl && Array.isArray(tpl.lines) && tpl.lines.length); }
    function specSide(tpl, side) { return ((tpl && tpl.lines) || []).find((l) => l.side === side) || null; }
    function accountIndex(accounts) { const o = {}; (accounts || []).forEach((a) => { o[a.code] = a; }); return o; }
    function refusedCodes(refused) { return new Set((refused || []).map((r) => String(r.code))); }
    // The accounts a hand-made line may use: active, and not one the server refuses.
    function allowedAccounts(accounts, refused) {
        const no = refusedCodes(refused);
        return (accounts || []).filter((a) => a.active !== false && !no.has(String(a.code)));
    }
    // A two-line template's account on one side: fixed by the template, else the pick.
    function sideAccount(tpl, form, side) {
        const s = specSide(tpl, side);
        if (!s) return '';
        return s.fixed ? String(s.account) : String(((form && form[side]) || {}).account || '');
    }
    function sideOptions(tpl, side, accounts, refused) {
        const s = specSide(tpl, side);
        if (!s || s.fixed) return null;
        const allowed = allowedAccounts(accounts, refused);
        if (Array.isArray(s.accounts)) {
            const idx = accountIndex(allowed);
            return s.accounts.filter((c) => idx[c]).map((c) => idx[c]);
        }
        return allowed;
    }
    // A line on a student account names its student; one on a category account may carry a category.
    function needsStudent(acc, spec) { return !!((acc && acc.subledger === 'customer') || (spec && spec.customer === true)); }
    function isCategoryAccount(acc) { return !!(acc && acc.subledger === 'category'); }
    // The body's lines — exactly the contract's shape (plan §5.5).
    function manualLines(form, tpl, accounts) {
        const idx = accountIndex(accounts);
        if (isTwoLine(tpl)) {
            const p = parseKwd(form.amount, false);
            return ['debit', 'credit'].map((side) => {
                const code = sideAccount(tpl, form, side);
                const x = form[side] || {};
                const o = { account: code };
                o[`${side}_kwd`] = p.empty || p.error ? null : p.kwd;
                if (needsStudent(idx[code], specSide(tpl, side)) && x.customer) o.customer_id = x.customer.id;
                if (isCategoryAccount(idx[code]) && String(x.category || '').trim()) o.category = String(x.category).trim();
                return o;
            });
        }
        return (form.lines || []).map((l) => {
            const o = { account: String(l.account || '') };
            const d = parseKwd(l.debit, false);
            const c = parseKwd(l.credit, false);
            if (!d.empty && !d.error && d.fils) o.debit_kwd = d.kwd;
            if (!c.empty && !c.error && c.fils) o.credit_kwd = c.kwd;
            const acc = idx[o.account];
            if (needsStudent(acc, null) && l.customer) o.customer_id = l.customer.id;
            if (isCategoryAccount(acc) && String(l.category || '').trim()) o.category = String(l.category).trim();
            if (String(l.memo || '').trim()) o.memo = String(l.memo).trim();
            return o;
        });
    }
    // Debits and credits in fils, from what is typed (the live balance line).
    function manualTotals(form, tpl) {
        let dr = 0; let cr = 0; let error = null;
        if (isTwoLine(tpl)) {
            const p = parseKwd(form.amount, false);
            if (p.error) error = p.error; else if (!p.empty) { dr = p.fils; cr = p.fils; }
        } else {
            for (const l of form.lines || []) {
                const d = parseKwd(l.debit, false);
                const c = parseKwd(l.credit, false);
                if (d.error || c.error) { error = error || d.error || c.error; continue; }
                if (!d.empty) dr += d.fils;
                if (!c.empty) cr += c.fils;
            }
        }
        return { dr, cr, error };
    }
    function balanceLineHtml(t) {
        if (t.error) return `<span class="ledger-bad">${esc(t.error)}</span>`;
        if (!t.dr && !t.cr) return '<span class="ledger-muted">Type the amounts to see the balance.</span>';
        const figs = `Debits <strong>${esc(fmtKwd(t.dr / 1000))}</strong> · Credits <strong>${esc(fmtKwd(t.cr / 1000))}</strong>`;
        if (t.dr === t.cr) return `${figs} — <span class="ledger-ok">balanced</span>`;
        return `${figs} — <span class="ledger-bad">not balanced: ${t.dr > t.cr ? 'debits' : 'credits'} are ${esc(fmtKwd(Math.abs(t.dr - t.cr) / 1000))} more</span>`;
    }
    // The client-side gate: null, or the FIRST problem (the server's words where it has them).
    function manualCheck(form, tpl, ctx) {
        const c = ctx || {};
        if (!tpl) return 'Pick a template.';
        const date = String(form.date || '');
        if (!YMD_RE.test(date)) return MJ_ERR.date;
        if (c.todayYmd && date > c.todayYmd) return MJ_ERR.future;
        if (!String(form.description || '').trim()) return MJ_ERR.description;
        const idx = accountIndex(c.accounts);
        const studentErr = (code) => `A line on ${code} (${(idx[code] && idx[code].name_en) || 'Student accounts'}) needs the student it belongs to.`;
        if (isTwoLine(tpl)) {
            const p = parseKwd(form.amount, false);
            if (p.error) return p.error;
            if (p.empty || p.fils <= 0) return MJ_ERR.side;
            const codes = {};
            for (const side of ['debit', 'credit']) {
                const code = sideAccount(tpl, form, side);
                if (!code) return `Pick the account for the ${side} line.`;
                codes[side] = code;
                if (needsStudent(idx[code], specSide(tpl, side)) && !((form[side] || {}).customer)) return studentErr(code);
            }
            const dc = ((form.debit || {}).customer || {}).id || '';
            const cc = ((form.credit || {}).customer || {}).id || '';
            if (codes.debit === codes.credit && dc === cc) return MJ_ERR.sameAccount;
        } else {
            const lines = form.lines || [];
            if (lines.length < 2 || lines.length > MJ_MAX_LINES) return MJ_ERR.lines;
            for (const l of lines) {
                if (!l.account) return 'Pick the account on every line.';
                const d = parseKwd(l.debit, false);
                const cr = parseKwd(l.credit, false);
                if (d.error) return d.error;
                if (cr.error) return cr.error;
                const dPos = !d.empty && d.fils > 0;
                const cPos = !cr.empty && cr.fils > 0;
                if (dPos === cPos) return MJ_ERR.side;
                if (needsStudent(idx[l.account], null) && !l.customer) return studentErr(l.account);
            }
            const t = manualTotals(form, tpl);
            if (t.dr !== t.cr) return `The entry does not balance — debits ${fmtKwd(t.dr / 1000)} · credits ${fmtKwd(t.cr / 1000)}.`;
        }
        if ((tpl.needs || []).includes('reference') && !(form.ref && form.ref.id)) return MJ_ERR.reference;
        const rel = String(form.relates || '').trim();
        if (rel && !MONTH_RE.test(rel)) return MJ_ERR.relatesShape;
        if (rel && rel > date.slice(0, 7)) return MJ_ERR.relates;
        const r = String(form.reason || '').trim();
        if (r.length < 3 || r.length > 500) return MJ_ERR.reason;
        return null;
    }
    // POST /api/ledger/manual — exactly the contract's body (plan §5.5).
    function manualBody(form, tpl, accounts) {
        const rel = String(form.relates || '').trim();
        const body = {
            template: tpl.id, date: String(form.date || ''), description: String(form.description || '').trim(),
            reason: String(form.reason || '').trim(), relates_to_period: rel || null, confirm_large: form.confirmed === true,
            lines: manualLines(form, tpl, accounts),
        };
        if (form.ref && form.ref.type && form.ref.id) body.reference = { type: form.ref.type, id: form.ref.id };
        return body;
    }
    // A student picker (a 1200 line): the chip once picked, else a search box whose
    // results repaint on their own (the box is never repainted under the cursor).
    function pickerResultsHtml(s) {
        if (!s) return '';
        if (s.error) return `<p class="ledger-error">${esc(s.error)}</p>`;
        if (s.busy) return '<p class="ledger-muted">Searching…</p>';
        if (!s.results) return '';
        if (!s.results.length) return '<p class="ledger-muted">No student matches.</p>';
        return `<ul class="ledger-picker-list">${s.results.slice(0, 8).map((c) => `<li><button type="button" class="ledger-pick" data-ledger-act="mj-pick" data-key="${esc(s.key)}" data-id="${esc(c.id)}" data-name="${esc(c.name || '')}" data-phone="${esc(c.phone || '')}"><span>${esc(c.name || '(no name)')}</span>${c.phone ? ` <span class="ledger-muted">${esc(c.phone)}</span>` : ''}</button></li>`).join('')}</ul>`;
    }
    function pickerHtml(key, picked, search) {
        if (picked) {
            return `<div class="ledger-picker" data-mj-picker="${esc(key)}"><span class="ledger-active-chip">Student: ${esc(picked.name || picked.id)}${picked.phone ? ` <span class="ledger-muted">${esc(picked.phone)}</span>` : ''}
                <button type="button" class="ledger-chip-x" data-ledger-act="mj-unpick" data-key="${esc(key)}" aria-label="Choose another student">✕</button></span></div>`;
        }
        const s = search && search.key === key ? search : null;
        return `<div class="ledger-picker" data-mj-picker="${esc(key)}"><label class="ledger-field ledger-field-block"><span>Student *</span>
            <input type="search" class="filter-input no-icon" data-ledger-mj-find="${esc(key)}" value="${esc(s ? s.q : '')}" placeholder="Search by name or phone" autocomplete="off"></label>
            <div class="ledger-picker-results" data-mj-results="${esc(key)}">${pickerResultsHtml(s)}</div></div>`;
    }
    function mjSideHtml(tpl, form, side, accounts, refused, search) {
        const spec = specSide(tpl, side);
        if (!spec) return '';
        const x = form[side] || {};
        const code = sideAccount(tpl, form, side);
        const acc = accountIndex(accounts)[code];
        let accHtml;
        if (spec.fixed) accHtml = `<span class="ledger-acct-code">${esc(code)}</span> <span class="ledger-acct-name">${esc(acc ? acc.name_en : '')}</span>`;
        else {
            const opts = sideOptions(tpl, side, accounts, refused) || [];
            accHtml = `<select class="filter-select ledger-mj-acct-select" data-ledger-mj="${side}-account" aria-label="${side === 'debit' ? 'Debit' : 'Credit'} account"><option value="">Pick an account…</option>${opts.map((a) =>
                `<option value="${esc(a.code)}"${a.code === code ? ' selected' : ''}>${esc(a.code)} · ${esc(a.name_en || '')}</option>`).join('')}</select>`;
        }
        const stud = needsStudent(acc, spec) ? pickerHtml(side, x.customer, search) : '';
        const cat = isCategoryAccount(acc) ? `<label class="ledger-field ledger-field-block"><span>Category (optional)</span><input type="text" class="filter-input no-icon" data-ledger-mj="${side}-category" value="${esc(x.category || '')}" maxlength="120" autocomplete="off"></label>` : '';
        return `<div class="ledger-mj-side" data-mj-side="${side}"><span class="ledger-mj-dc">${side === 'debit' ? 'Debit' : 'Credit'}</span><div class="ledger-mj-acct">${accHtml}</div>${stud}${cat}</div>`;
    }
    function mjLinesTableHtml(form, accounts, refused, search) {
        const allowed = allowedAccounts(accounts, refused);
        const idx = accountIndex(accounts);
        const rows = (form.lines || []).map((l, i) => {
            const acc = idx[l.account];
            const opts = allowed.map((a) => `<option value="${esc(a.code)}"${a.code === l.account ? ' selected' : ''}>${esc(a.code)} · ${esc(a.name_en || '')}</option>`).join('');
            let extra = '';
            if (needsStudent(acc, null)) extra = pickerHtml(`l${i}`, l.customer, search);
            else if (isCategoryAccount(acc)) extra = `<label class="ledger-field ledger-field-block"><span>Category (optional)</span><input type="text" class="filter-input no-icon" data-ledger-mj-line="${i}" data-f="category" value="${esc(l.category || '')}" maxlength="120" autocomplete="off"></label>`;
            return `<tr data-mj-line="${i}">
                <td class="ledger-stack-full"><select class="filter-select ledger-mj-acct-select" data-ledger-mj-line="${i}" data-f="account" aria-label="Line ${i + 1} account"><option value="">Pick an account…</option>${opts}</select>${extra ? `<div class="ledger-mj-extra">${extra}</div>` : ''}</td>
                <td class="ledger-num" data-label="Debit (KWD)"><input type="text" class="filter-input no-icon ledger-amt-input" data-ledger-mj-line="${i}" data-f="debit" value="${esc(l.debit || '')}" placeholder="0.000" inputmode="decimal" autocomplete="off" aria-label="Line ${i + 1} debit"></td>
                <td class="ledger-num" data-label="Credit (KWD)"><input type="text" class="filter-input no-icon ledger-amt-input" data-ledger-mj-line="${i}" data-f="credit" value="${esc(l.credit || '')}" placeholder="0.000" inputmode="decimal" autocomplete="off" aria-label="Line ${i + 1} credit"></td>
                <td data-label="Memo"><input type="text" class="filter-input no-icon" data-ledger-mj-line="${i}" data-f="memo" value="${esc(l.memo || '')}" maxlength="300" autocomplete="off" aria-label="Line ${i + 1} memo"></td>
                <td class="ledger-acts">${(form.lines || []).length > 2 ? `<button type="button" class="action-btn ledger-small" data-ledger-act="mj-remove-line" data-i="${i}">Remove</button>` : ''}</td></tr>`;
        }).join('');
        return `<div class="ledger-table-wrap"><table class="ledger-table ledger-stack" id="ledgerMjLines"><thead><tr><th>Account</th><th class="ledger-num">Debit (KWD)</th><th class="ledger-num">Credit (KWD)</th><th>Memo</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>
            ${(form.lines || []).length < MJ_MAX_LINES ? '<div class="ledger-actions"><button type="button" class="action-btn" data-ledger-act="mj-add-line">+ Add a line</button></div>' : ''}`;
    }
    // The chargeback's reference (amendment A9): a class, or — for a bundle bought
    // with a link, which has no class — the payment link.
    function refLabelOfAppt(a) {
        if (!a) return '';
        const who = a.client_name || a.customer_name || a.student_name || '';
        // "#1042" is the SERVER's short_label (shortid.apptLabel — Run 43 I1: no surface builds it itself)
        return [a.short_label || 'Class', a.starts_at ? tsLabel(a.starts_at) : '', a.teacher_name || '', who].filter(Boolean).join(' · ');
    }
    function refLabelOfLink(l) {
        if (!l) return '';
        return [l.title || 'Payment link', isNum(l.amount_kwd) ? `${fmtKwd(l.amount_kwd)} KWD` : '', l.customer_name || ''].filter(Boolean).join(' · ');
    }
    function refResultsHtml(form) {
        if (form.refError) return `<p class="ledger-error">${esc(form.refError)}</p>`;
        if (form.refBusy) return '<p class="ledger-muted">Searching…</p>';
        if (!form.refResults) return '';
        if (!form.refResults.length) return `<p class="ledger-muted">${form.refType === 'payment_link' ? 'No paid payment link matches.' : 'No class has that number.'}</p>`;
        return `<ul class="ledger-picker-list">${form.refResults.slice(0, 8).map((r) => `<li><button type="button" class="ledger-pick" data-ledger-act="mj-ref-pick" data-id="${esc(r.id)}" data-label="${esc(r.label)}"><span>${esc(r.label)}</span></button></li>`).join('')}</ul>`;
    }
    function mjReferenceHtml(form, step) {
        const t = form.refType === 'payment_link' ? 'payment_link' : 'appointment';
        const segs = [['appointment', 'A class'], ['payment_link', 'A payment link']].map(([v, l]) =>
            `<label class="ledger-seg${t === v ? ' active' : ''}"><input type="radio" name="ledgerMjRefType" value="${v}" data-ledger-mj="refType"${t === v ? ' checked' : ''}> ${l}</label>`).join('');
        const body = form.ref
            ? `<div class="ledger-active"><span class="ledger-active-chip" id="ledgerMjRefChip">${esc(form.ref.label)} <button type="button" class="ledger-chip-x" data-ledger-act="mj-unref" aria-label="Choose another">✕</button></span></div>`
            : `<div class="ledger-segs" role="radiogroup" aria-label="What was charged back">${segs}</div>
               <div class="ledger-filters"><label class="ledger-field ledger-field-wide"><span>${t === 'appointment' ? 'Class number' : 'Find a paid payment link'}</span>
                   <input type="search" class="filter-input no-icon" data-ledger-mj-ref value="${esc(form.refQuery || '')}" placeholder="${t === 'appointment' ? 'e.g. #1042' : 'Title, student or phone'}" autocomplete="off"></label>
                   <button type="button" class="action-btn" data-ledger-act="mj-ref-find">Find</button></div>
               <div id="ledgerMjRefResults">${refResultsHtml(form)}</div>`;
        return `<div class="ledger-card" id="ledgerMjRef"><h3 class="ledger-h3"><span class="ledger-step">${step}</span> What was charged back *</h3>
            <p class="ledger-muted">The class the payment was for — or, for a bundle bought with a link, the payment link.</p>${body}</div>`;
    }
    function manualFormHtml(model) {
        const mj = model.manual || {};
        const form = mj.form;
        const head = `<div class="ledger-sec-bar ledger-sec-bar-start"><button type="button" class="action-btn" data-ledger-act="manual-back">← Journal</button><h3 class="ledger-h3">New journal entry</h3></div>`;
        if (mj.loadError) return `<section class="ledger-sec-body ledger-mj">${head}<p class="ledger-error">${esc(mj.loadError)}</p></section>`;
        if (!mj.templates || !model.accounts) return `<section class="ledger-sec-body ledger-mj">${head}${loadingHtml('Loading the templates…')}</section>`;
        const tpl = tplOf(mj.templates, form.tpl) || mj.templates[0];
        const tplSegs = mj.templates.map((t) => `<label class="ledger-seg${t.id === tpl.id ? ' active' : ''}"><input type="radio" name="ledgerMjTpl" value="${esc(t.id)}" data-ledger-mj="tpl"${t.id === tpl.id ? ' checked' : ''}> ${esc(t.label)}</label>`).join('');
        const today = model.todayYmd || '';
        const cutover = (model.health && model.health.cutover_date) || '';
        const refused = (mj.refused || []).length ? `<p class="ledger-muted" id="ledgerMjRefused">These accounts cannot take a journal line: ${(mj.refused || []).map((r) => `<span class="ledger-acct-code">${esc(r.code)}</span> — ${esc(r.why)}`).join(' · ')}.</p>` : '';
        const lines = isTwoLine(tpl)
            ? `${mjSideHtml(tpl, form, 'debit', model.accounts, mj.refused, mj.search)}${mjSideHtml(tpl, form, 'credit', model.accounts, mj.refused, mj.search)}
               <div class="ledger-filters"><label class="ledger-field"><span>Amount (KWD) *</span><input type="text" class="filter-input no-icon ledger-amt-input" data-ledger-mj="amount" value="${esc(form.amount || '')}" placeholder="0.000" inputmode="decimal" autocomplete="off"></label></div>`
            : mjLinesTableHtml(form, model.accounts, mj.refused, mj.search);
        const needsRef = (tpl.needs || []).includes('reference');
        const confirm = form.confirmLarge ? `<div class="ledger-confirm-row" id="ledgerMjConfirm"><span>${esc(form.confirmLarge)}</span>
            <button type="button" class="action-btn gdrive-btn" data-ledger-act="mj-confirm-yes">Post it anyway</button>
            <button type="button" class="action-btn" data-ledger-act="mj-confirm-no">Go back</button></div>` : '';
        return `<section class="ledger-sec-body ledger-mj" id="ledgerMjForm">${head}
            <div class="ledger-card"><h3 class="ledger-h3"><span class="ledger-step">1</span> What kind of entry</h3>
                <div class="ledger-segs" role="radiogroup" aria-label="Template">${tplSegs}</div>
                <p class="ledger-muted" id="ledgerMjHelp">${esc(tpl.help || '')}</p></div>
            <div class="ledger-card"><h3 class="ledger-h3"><span class="ledger-step">2</span> The entry</h3>
                <div class="ledger-filters">
                    <label class="ledger-field"><span>Date *</span><input type="date" class="filter-input filter-date" data-ledger-mj="date" value="${esc(form.date || '')}"${cutover ? ` min="${esc(cutover)}"` : ''}${today ? ` max="${esc(today)}"` : ''}></label>
                    <label class="ledger-field ledger-field-wide"><span>Description *</span><input type="text" class="filter-input no-icon" data-ledger-mj="description" value="${esc(form.description || '')}" maxlength="300" autocomplete="off" placeholder="What the entry is, as the journal will show it"></label>
                    <label class="ledger-field"><span>Relates to (optional)</span><input type="month" class="filter-input filter-date" data-ledger-mj="relates" value="${esc(form.relates || '')}"${form.date ? ` max="${esc(String(form.date).slice(0, 7))}"` : ''}></label>
                </div>
                <p class="ledger-muted">The date must be in an open month. “Relates to” names an earlier month this corrects — a closed one, or one before the books start.</p></div>
            <div class="ledger-card"><h3 class="ledger-h3"><span class="ledger-step">3</span> Lines</h3>${lines}
                <p class="ledger-mj-balance" id="ledgerMjBalance">${balanceLineHtml(manualTotals(form, tpl))}</p>${refused}</div>
            ${needsRef ? mjReferenceHtml(form, 4) : ''}
            <div class="ledger-card"><h3 class="ledger-h3"><span class="ledger-step">${needsRef ? 5 : 4}</span> Why</h3>
                <label class="ledger-field ledger-field-block"><span>Reason *</span><textarea class="filter-input no-icon ledger-textarea" data-ledger-mj="reason" rows="2" maxlength="500" placeholder="Kept in the financial audit log">${esc(form.reason || '')}</textarea></label>
                ${confirm}
                <p class="ledger-error" id="ledgerMjError">${esc(form.error || '')}</p>
                <div class="ledger-actions"><button type="button" class="action-btn gdrive-btn" id="ledgerMjPost" data-ledger-act="mj-post"${form.busy ? ' disabled' : ''}>${form.busy ? 'Posting…' : 'Post the entry'}</button></div></div>
        </section>`;
    }
    // Reverse… on a hand-made entry (kind 'manual' — the server refuses any other,
    // and refuses a second reversal naming the first). Run 52: not once it HAS been
    // reversed (the entry window's payload names the reversal as reversed_by).
    function canReverse(e) { return !!(e && e.kind === 'manual' && !e.reversed_by); }
    function reverseFormHtml(e, todayYmd) {
        return `<div class="ledger-card ledger-reverse" id="ledgerReverseBox"><h3 class="ledger-h3">Reverse entry #${esc(e.entry_no)}</h3>
            <p class="ledger-muted">Posts a new entry with every line swapped, so the two cancel out; this entry stays in the journal. An entry made by hand can be reversed once.</p>
            <div class="ledger-filters"><label class="ledger-field"><span>Date of the reversal</span><input type="date" class="filter-input filter-date" id="ledgerReverseDate" value="${esc(todayYmd || '')}"${todayYmd ? ` max="${esc(todayYmd)}"` : ''}></label></div>
            <label class="ledger-field ledger-field-block"><span>Reason *</span><textarea class="filter-input no-icon ledger-textarea" id="ledgerReverseReason" rows="2" maxlength="500" placeholder="e.g. Posted twice"></textarea></label>
            <p class="ledger-error" id="ledgerReverseError"></p></div>`;
    }
    function reverseReasonError(raw) {
        const r = String(raw == null ? '' : raw).trim();
        return r.length < 3 || r.length > 500 ? MJ_REVERSE_REASON : null;
    }

    // ══════════════════════ Run 48 — THE FINANCIAL AUDIT LOG ══════════════════════
    // planning/plan-run48.md §2.7, §5.5, §6 E5b-3; the server is ledger/audit.js list.
    // ⚠ old / new are JSON, and each is formatted BY FIELD — a KWD figure, a person,
    // an instant, a yes/no — never JSON.stringify on screen. The action labels are
    // the SERVER's (each row's action_label, and the served `actions` list for the
    // filter), so there is no second copy here to drift. AUDIT_FIELD_LABEL and
    // AUDIT_SUBJECTS are pinned by an executed census of every audit.record call
    // site's `field:` / `subject: { type:` literals (run48-ledgerui).
    const ACTOR_KIND_LABEL = { staff: 'Staff', accountant: 'Accountant', system: 'System' };
    const AUDIT_SUBJECTS = [
        ['appointment', 'Class'], ['entry', 'Money entry'], ['refund', 'Refund'], ['payout', 'Teacher transfer'],
        ['employee_payout', 'Staff salary transfer'], ['teacher', 'Teacher'], ['adjustment', 'Pay adjustment'], ['period', 'Month'],
        ['journal_entry', 'Journal entry'], ['fee_rate', 'Fee rate'], ['settlement', 'Settlement'], ['ledger', 'The books'],
        // Run 49: "Keep as the student's credit" on a duplicate / dead-link capture (routes/credit.js)
        ['payment_attempt', 'Captured payment'],
    ];
    const AUDIT_SUBJECT_LABEL = Object.fromEntries(AUDIT_SUBJECTS);
    const AUDIT_FIELD_LABEL = {
        // a class (ledger/finlock.js — §2.4.2, + A11's refund_factor)
        start: 'Start', duration: 'Length', extra_time: 'Extra time', teacher: 'Teacher', students: 'Students',
        charge: 'Price', status: 'Status', no_show: 'No-show', delete: 'Class', refund_factor: 'Teacher’s pay for the class',
        // an entry (Run 42's writer), a pay adjustment
        amount_kwd: 'Amount', charge_kwd: 'Class price',
        // a teacher's terms (rates.js changedFields)
        hourly_rate_kwd: 'Hourly rate', rate_tiers: 'Rates by group size', bundle_rates: 'Bundle rates', commission_10: '10% cut',
        // the rest
        money_account: 'Money account', voided: 'State', decision: 'Decision',
        // Run 49 — ledger/credit.js applyCreditTx / voidCreditTx (credit_apply / credit_void) and the
        // payment-plan endpoint (payment_plan); keep-credit (capture_keep_credit); the month close's
        // invoice issue (invoice_issue — the close's counts)
        credit_applied: 'Paid from the student’s credit', parts: 'Payment links',
        credit_kept: 'Kept as the student’s credit', invoices: 'Invoices',
    };
    const STATUS_WORD = { scheduled: 'Scheduled', completed: 'Completed', cancelled: 'Cancelled', open: 'Open', closed: 'Closed' };
    const CHARGE_STATE_WORD = { none: 'no charge', collected: 'collected', link: 'awaiting payment by link', paid: 'paid' };
    const NO_SHOW_WORD = { student: 'The student did not come', teacher: 'The teacher did not come' };
    const REFUND_FACTOR_WORD = { 1: 'Paid in full', 0.5: 'Paid half', 0: 'Not paid' };
    const TIER_KEYS = [['1', '1 student'], ['2', '2 students'], ['3', '3 students'], ['4', '4 students'], ['5plus', '5+']];
    // Keys of a whole-action row's object (a restore, a manual journal, a settlement …).
    const AUDIT_KEY_LABEL = {
        file_version: 'Backup version', era: 'Backup kind', rate_history: 'Rate history rows', rate_history_skipped: 'Rate history rows skipped',
        fin_audit_merged: 'Audit rows merged', entry_no: 'Entry', template: 'Template', date: 'Date', description: 'Description',
        relates_to_period: 'Relates to', reference: 'Reference', total_kwd: 'Total', lines: 'Lines', gateway: 'Gateway', method: 'Method',
        fixed_kwd: 'Fixed fee', pct: 'Percent', effective_from: 'From', settled_on: 'Settled on', net_kwd: 'Received', gross_kwd: 'Payments',
        estimated_fees_kwd: 'Estimated fees', difference_kwd: 'Difference', items: 'Items', cutover_date: 'Books start',
        opening_entry_no: 'Opening entry', baseline_rows: 'History rows', first_pass_posted: 'Entries posted', review_accepted: 'Review items accepted',
        tripped_at: 'Paused', note: 'Why', entries: 'Entries', baseline: 'History rows', held: 'Held items',
    };
    const AUDIT_SKIP_KEYS = new Set(['entry_id', 'detail', 'id']);
    // The reading order of a whole-action object (JSONB stores keys shortest-first,
    // which reads as noise: "Date · Lines · Entry …"); unknown keys follow, as stored.
    const AUDIT_KEY_ORDER = ['entry_no', 'opening_entry_no', 'template', 'cutover_date', 'date', 'settled_on', 'effective_from', 'description',
        'gateway', 'method', 'reference', 'relates_to_period', 'fixed_kwd', 'pct', 'net_kwd', 'gross_kwd', 'estimated_fees_kwd', 'difference_kwd',
        'total_kwd', 'items', 'lines'];
    const ISO_TS_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;
    function humanKey(k) { const s = String(k).replace(/_/g, ' '); return s.charAt(0).toUpperCase() + s.slice(1); }
    function hoursText(h) {
        const mins = Math.round(Number(h) * 60);
        return `${mins} min`;
    }
    function tiersText(t) {
        if (!t || typeof t !== 'object') return 'None';
        return TIER_KEYS.filter(([k]) => isNum(t[k])).map(([k, l]) => `${l} ${fmtKwd(t[k])}`).join(' · ') + ' KWD/h';
    }
    function bundleRatesText(b, names) {
        if (!b || typeof b !== 'object') return 'None';
        const keys = Object.keys(b);
        if (!keys.length) return 'None';
        return keys.map((id) => `${(names && names[id]) || 'a bundle'} ${fmtKwd(b[id])}`).join(' · ') + ' KWD/h';
    }
    function chargeText(c) {
        if (!c || typeof c !== 'object') return 'None';
        const parts = [isNum(c.charge_kwd) ? `${fmtKwd(c.charge_kwd)} KWD` : 'no price'];
        if (c.charge_state) parts.push(CHARGE_STATE_WORD[c.charge_state] || String(c.charge_state));
        if (c.charge_custom) parts.push('custom');
        if (isNum(c.discount_kwd) && toFils(c.discount_kwd)) parts.push(`discount ${fmtKwd(c.discount_kwd)}`);
        return parts.join(' · ');
    }
    function studentsText(s) {
        if (!s || typeof s !== 'object') return 'None';
        const ps = Array.isArray(s.participants) ? s.participants : [];
        const names = ps.map((p) => p && p.name).filter(Boolean);
        const n = 1 + ps.length;
        return `${n} ${plural(n, 'student', 'students')}${names.length ? ` (with ${names.join(', ')})` : ''}`;
    }
    function linesText(lines) {
        return (lines || []).map((l) => `${toFils(l.debit_kwd || 0) ? 'Dr' : 'Cr'} ${l.account} ${fmtKwd(toFils(l.debit_kwd || 0) ? l.debit_kwd : l.credit_kwd)}`).join(' · ');
    }
    // One scalar, read by its shape (a whole-action object's values).
    function scalarText(k, v, ctx) {
        if (v === null || v === undefined || v === '') return '—';
        if (typeof v === 'boolean') return v ? 'Yes' : 'No';
        if (/_kwd$/.test(k) && isNum(v)) return `${fmtKwd(v)} KWD`;
        if (/(^|_)no$/.test(k) && isNum(v)) return `#${v}`;
        if (k === 'pct' && isNum(v)) return `${v}%`;
        if (k === 'relates_to_period' || (typeof v === 'string' && MONTH_RE.test(v))) return monthLabel(v);
        if (k === 'template') { const t = ((ctx && ctx.templates) || []).find((x) => x.id === v); return t ? t.label : humanKey(v); }
        if (typeof v === 'string' && YMD_RE.test(v)) return ymdLong(v);
        if (typeof v === 'string' && ISO_TS_RE.test(v)) return `${tsLabel(v)} (Kuwait)`;
        if (typeof v === 'number') return String(v);
        if (typeof v === 'string') return v;
        if (Array.isArray(v)) return `${v.length} ${plural(v.length, 'item', 'items')}`;
        if (typeof v === 'object') {
            if (v.label) return String(v.label);
            if (v.name) return String(v.name);
            return objText(v, ctx);
        }
        return String(v);
    }
    function objText(o, ctx) {
        if (!o || typeof o !== 'object') return scalarText('', o, ctx);
        const rank = (k) => { const i = AUDIT_KEY_ORDER.indexOf(k); return i < 0 ? AUDIT_KEY_ORDER.length : i; };
        return Object.keys(o).filter((k) => !AUDIT_SKIP_KEYS.has(k) && !/_id$/.test(k) && o[k] !== null && o[k] !== undefined && o[k] !== '')
            .map((k, i) => [k, i]).sort((a, b) => (rank(a[0]) - rank(b[0])) || (a[1] - b[1])).map(([k]) => k)
            .map((k) => `${AUDIT_KEY_LABEL[k] || humanKey(k)}: ${k === 'lines' && Array.isArray(o[k]) ? linesText(o[k]) : scalarText(k, o[k], ctx)}`)
            .join(' · ');
    }
    // One field's value → plain text (the caller escapes it).
    function auditValueText(field, v, ctx) {
        if (field === 'delete') {
            if (v === null || v === undefined) return 'Deleted';
            const t = v.teacher && v.teacher.name ? ` · ${v.teacher.name}` : '';
            return `${STATUS_WORD[v.status] || v.status || 'A'} class${v.starts_at ? ` · ${tsLabel(v.starts_at)}` : ''}${t}`;
        }
        if (v === null || v === undefined || v === '') {
            if (field === 'amount_kwd') return 'Not counted';
            if (field === 'no_show') return 'None';
            // Run 49: before a credit is applied / after it is returned, the class
            // carries none of the student's credit (never "—", which reads as unknown).
            if (field === 'credit_applied') return 'None';
            return '—';
        }
        if (field === 'parts' && Array.isArray(v)) {
            // routes/credit.js: [] = credit covers the whole class (no link); one = a single link
            if (!v.length) return 'No link — the credit covers the class';
            if (v.length === 1) return `One link of ${fmtKwd(v[0])} KWD`;
            return `${v.length} parts: ${v.map((x) => fmtKwd(x)).join(' + ')} KWD`;
        }
        if (field === 'invoices' && typeof v === 'object') return invoiceCountsText(invoiceCounts({ invoices: v })) || 'No invoice issued';
        switch (field) {
        case 'amount_kwd': case 'charge_kwd': case 'hourly_rate_kwd': case 'credit_applied': case 'credit_kept': return `${fmtKwd(v)} KWD`;
        case 'commission_10': return v ? 'On' : 'Off';
        case 'rate_tiers': return tiersText(v);
        case 'bundle_rates': return bundleRatesText(v, ctx && ctx.bundleNames);
        case 'start': return `${tsLabel(v)} (Kuwait)`;
        case 'duration': return `${Number(v)} min`;
        case 'extra_time': return hoursText(v);
        case 'teacher': return (v && v.name) || 'A teacher';
        case 'students': return studentsText(v);
        case 'charge': return chargeText(v);
        case 'status': return STATUS_WORD[v] || String(v);
        case 'no_show': return NO_SHOW_WORD[v] || String(v);
        case 'refund_factor': return REFUND_FACTOR_WORD[Number(v)] || String(v);
        case 'voided': return v ? 'Voided' : 'In force';
        case 'decision': return HELD_DECISION[v] || String(v);
        case 'money_account': return String(v);
        default: return typeof v === 'object' ? objText(v, ctx) : scalarText(field, v, ctx);
        }
    }
    // Rows of one action share action_id and arrive together (newest first); a page
    // boundary can split one — grouping the LOADED rows mends that.
    function auditGroups(rows) {
        const out = [];
        for (const r of rows || []) {
            const last = out[out.length - 1];
            if (last && r.action_id && last.action_id === r.action_id) last.rows.push(r);
            else out.push({ action_id: r.action_id || r.id, head: r, rows: [r] });
        }
        return out;
    }
    function auditChangeHtml(r, ctx) {
        if (r.field) {
            const label = AUDIT_FIELD_LABEL[r.field] || humanKey(r.field);
            const from = auditValueText(r.field, r.old, ctx);
            const to = auditValueText(r.field, r.new, ctx);
            return `<div class="ledger-audit-change"><span class="ledger-audit-field">${esc(label)}</span> <span class="ledger-audit-old">${esc(from)}</span> <span class="ledger-audit-arrow" aria-label="to">→</span> <span class="ledger-audit-new">${esc(to)}</span></div>`;
        }
        const parts = [];
        if (r.old !== null && r.old !== undefined) parts.push(`<div class="ledger-audit-change"><span class="ledger-audit-field">Before</span> ${esc(objText(r.old, ctx))}</div>`);
        if (r.new !== null && r.new !== undefined) parts.push(`<div class="ledger-audit-change"><span class="ledger-audit-field">${r.old !== null && r.old !== undefined ? 'After' : 'Details'}</span> ${esc(objText(r.new, ctx))}</div>`);
        return parts.join('');
    }
    function auditSubjectHtml(s) {
        if (!s) return '';
        const label = s.label || AUDIT_SUBJECT_LABEL[s.type] || s.type || '';
        const chip = s.id
            ? `<button type="button" class="ledger-chip" data-ledger-afilter="subject" data-type="${esc(s.type)}" data-id="${esc(s.id)}" data-name="${esc(label)}" title="Show only the changes to this">${esc(label)}</button>`
            : `<span class="ledger-audit-subject">${esc(label)}</span>`;
        let open = '';
        if (s.id && LINK_URL[s.type]) open = ` <a class="ledger-appt" href="${esc(LINK_URL[s.type](s.id))}" target="_blank" rel="noopener" title="Open it in a new tab">Open ↗</a>`;
        else if (s.id && s.type === 'journal_entry') open = ` <button type="button" class="ledger-linkbtn" data-ledger-entry="${esc(s.id)}">Open</button>`;
        else if (s.type === 'period') open = ' <button type="button" class="ledger-linkbtn" data-ledger-sec="periods">Periods</button>';
        return chip + open;
    }
    function auditRowHtml(g, ctx) {
        const h = g.head;
        const actor = h.actor || {};
        const who = actor.id
            ? `<button type="button" class="ledger-chip" data-ledger-afilter="actor" data-id="${esc(actor.id)}" data-name="${esc(actor.name || '')}" title="Show only what this person did">${esc(actor.name || 'Someone')}</button>`
            : `<span class="ledger-audit-actor">${esc(actor.name || 'System')}</span>`;
        const kind = ACTOR_KIND_LABEL[h.actor_kind] ? `<span class="ledger-tag${h.actor_kind === 'accountant' ? '' : ' ledger-tag-off'}">${esc(ACTOR_KIND_LABEL[h.actor_kind])}</span>` : '';
        // the month it belongs to — not repeated when the subject IS that month
        const period = h.period && !(h.subject && h.subject.type === 'period') ? ` <span class="ledger-tag ledger-tag-off" title="The month this belongs to">${esc(monthLabel(h.period))}</span>` : '';
        const reason = String(h.reason || '').trim() ? `<div class="ledger-audit-reason">“${esc(h.reason)}”</div>` : '';
        return `<tr class="ledger-audit-row" data-audit-action="${esc(g.action_id)}">
            <td class="ledger-nowrap" data-label="When">${esc(tsLabel(h.at))}</td>
            <td data-label="Who"><span class="ledger-audit-who">${who} ${kind}</span></td>
            <td class="ledger-desc ledger-stack-full"><div class="ledger-audit-what"><strong>${esc(h.action_label || humanKey(h.action))}</strong> · ${auditSubjectHtml(h.subject)}${period}</div>
                ${g.rows.map((r) => auditChangeHtml(r, ctx)).join('')}${reason}</td></tr>`;
    }
    function auditFiltersHtml(f, actions) {
        const acts = (actions || []).map((a) => `<option value="${esc(a.id)}"${f.action === a.id ? ' selected' : ''}>${esc(a.label)}</option>`).join('');
        const subj = AUDIT_SUBJECTS.map(([v, l]) => `<option value="${v}"${f.subject_type === v ? ' selected' : ''}>${esc(l)}</option>`).join('');
        const chips = [];
        if (f.subject_id) chips.push(`<span class="ledger-active-chip">Only: ${esc(f.subjectName || f.subject_id)} <button type="button" class="ledger-chip-x" data-ledger-aclear="subject" aria-label="Remove the subject filter">✕</button></span>`);
        if (f.actor) chips.push(`<span class="ledger-active-chip">By: ${esc(f.actorName || f.actor)} <button type="button" class="ledger-chip-x" data-ledger-aclear="actor" aria-label="Remove the person filter">✕</button></span>`);
        return `<div class="ledger-filters" id="ledgerAuditFilters">
            <label class="ledger-field"><span>From</span><input type="date" class="filter-input filter-date" data-ledger-af="from" value="${esc(f.from || '')}"></label>
            <label class="ledger-field"><span>To</span><input type="date" class="filter-input filter-date" data-ledger-af="to" value="${esc(f.to || '')}"></label>
            <label class="ledger-field"><span>Action</span><select class="filter-select" data-ledger-af="action"><option value="">All actions</option>${acts}</select></label>
            <label class="ledger-field"><span>About</span><select class="filter-select" data-ledger-af="subject_type"${f.subject_id ? ' disabled' : ''}><option value="">Anything</option>${subj}</select></label>
        </div>${chips.length ? `<div class="ledger-active">${chips.join('')}</div>` : ''}`;
    }
    function auditQuery(f, cursor) {
        const p = new URLSearchParams();
        ['from', 'to', 'action', 'subject_type', 'subject_id', 'actor'].forEach((k) => { if (f && f[k]) p.set(k, f[k]); });
        if (cursor) p.set('cursor', cursor);
        p.set('limit', '100');
        return '/api/ledger/audit?' + p.toString();
    }
    function auditResultsHtml(model) {
        const a = model.audit || {};
        if (a.error) return `<p class="ledger-error">${esc(a.error)}</p>`;
        if (!a.loaded) return loadingHtml('Loading the audit log…');
        const rows = a.rows || [];
        const f = a.filters || {};
        const filtered = ['from', 'to', 'action', 'subject_type', 'subject_id', 'actor'].some((k) => f[k]);
        if (!rows.length) {
            return `<div class="ledger-empty"><p class="empty-title">${filtered ? 'Nothing matches' : 'Nothing recorded yet'}</p><p class="empty-text">${filtered
                ? 'No audit row matches these filters.'
                : 'Changes to money facts are recorded here — teacher rates, entry amounts, closing and reopening a month, journal entries made by hand, and (once the books are set up) changes to completed classes.'}</p></div>`;
        }
        const ctx = { bundleNames: a.bundleNames || {}, templates: (model.manual && model.manual.templates) || [] };
        const groups = auditGroups(rows);
        return `<div class="ledger-table-wrap"><table class="ledger-table ledger-stack" id="ledgerAuditTable">
                <thead><tr><th class="ledger-col-date">When (Kuwait)</th><th>Who</th><th>What changed</th></tr></thead>
                <tbody>${groups.map((g) => auditRowHtml(g, ctx)).join('')}</tbody></table></div>
            ${a.next_cursor ? `<div class="ledger-more"><button type="button" class="action-btn" data-ledger-act="audit-more"${a.loadingMore ? ' disabled' : ''}>${a.loadingMore ? 'Loading…' : 'Load more'}</button></div>`
                : `<p class="ledger-muted ledger-end">${groups.length} ${plural(groups.length, 'change', 'changes')} — the end of the log.</p>`}`;
    }
    function auditHtml(model) {
        const a = model.audit || {};
        return `<section class="ledger-sec-body"><div class="ledger-card ledger-intro"><p><strong>The financial audit log.</strong> Every change to a money fact — who made it, when, what it was before and after, and why. Rows are never edited or removed, not even by a backup restore or a money flush.</p></div>
            ${auditFiltersHtml(a.filters || {}, a.actions)}<div id="ledgerAuditResults">${auditResultsHtml(model)}</div></section>`;
    }

    function notSetUpHtml(model) {
        return `<section class="ledger-sec-body"><div class="ledger-empty"><p class="empty-title">${esc(NOT_SET_UP)}</p>
            <p class="empty-text">${isFull(model) ? 'Use “Set up the books” to start them from Odoo’s closing balances.' : 'An owner account sets them up from Odoo’s closing balances.'}</p></div></section>`;
    }
    function loadingHtml(text) {
        return `<div class="loading-state ledger-loading"><div class="loading-spinner"></div><p>${esc(text)}</p></div>`;
    }

    // Account modal bodies.
    function accountFormHtml(acc) {
        const isNew = !acc;
        return `<div class="ledger-form">
            ${isNew ? `<label class="ledger-field ledger-field-block"><span>Code *</span><input type="text" class="filter-input no-icon" id="ledgerAcctCode" maxlength="10" inputmode="numeric" autocomplete="off" placeholder="e.g. 1021"></label>
            <label class="ledger-field ledger-field-block"><span>Type *</span><select class="filter-select" id="ledgerAcctType">${ACCOUNT_TYPES.map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select></label>
            <p class="field-hint">Its normal side follows the type. A code cannot be changed later.</p>`
            : `<p class="ledger-muted">Code <strong>${esc(acc.code)}</strong>${acc.system ? ' · a system account — its code and type never change; your name is kept across restarts' : ''}.</p>`}
            <label class="ledger-field ledger-field-block"><span>English name *</span><input type="text" class="filter-input no-icon" id="ledgerAcctNameEn" maxlength="120" autocomplete="off" value="${esc(acc ? acc.name_en : '')}" placeholder="e.g. Bank — savings"></label>
            <label class="ledger-field ledger-field-block"><span>Arabic name</span><input type="text" class="filter-input no-icon" id="ledgerAcctNameAr" maxlength="120" autocomplete="off" dir="auto" value="${esc(acc ? acc.name_ar : '')}" placeholder="Shown on student invoices"></label>
            <p class="add-admin-error" id="ledgerAcctError"></p></div>`;
    }
    function resetFormHtml() {
        return `<div class="ledger-form"><p>This removes the opening entry and every posting, and the books return to “not set up”. The money records themselves — entries, payments, refunds, payroll — are not touched. You can set the books up again afterwards.</p>
            <label class="ledger-field ledger-field-block"><span>Reason *</span><textarea class="filter-input no-icon ledger-textarea" id="ledgerResetReason" rows="2" maxlength="500" placeholder="Why the books are being reset"></textarea></label>
            <label class="ledger-field ledger-field-block"><span>Type <strong>${CONFIRM_RESET}</strong> to confirm</span><input type="text" class="filter-input no-icon" id="ledgerResetConfirm" autocomplete="off" spellcheck="false" autocapitalize="characters"></label>
            <p class="add-admin-error" id="ledgerResetError"></p></div>`;
    }

    // ══════════════════════ Run 49 — THE STUDENTS' MONTHLY INVOICES ══════════════════════
    // planning/plan-run49.md §2.7, §5.5, §5.6, §6.2; the as-built seam is
    // planning/run49-contract.md. ONE invoice per student per month, issued INSIDE
    // the month close (ledger/invoices.js), append-only, re-issued under the SAME
    // number (a higher revision, "Revised") when a reopened month closes again, or
    // as a "Cancelled" revision when the student's activity in it is gone. This
    // file only READS GET /api/invoices (+ /:id) and links the PDF
    // (GET /api/invoices/:id/pdf/:lang, rendered on demand by ledger/invoicepdf.js).
    // It computes no figure of an invoice: the content is the server's FROZEN JSON
    // (§5.6), built from a closed month's journal.
    //
    // ⚠ The §5.6 enumerations are CLOSED sets. Every value is mapped below and
    // student-app/tests/run49-ledgerui.test.js pins each map's keys equal to the
    // contract's set (and to the server's own lists). A value the server adds
    // before the panel learns it still SHOWS, under its raw words — never hidden
    // (the Health precedent).
    //
    // ⚠ The PDFs are plain same-origin anchors (never `download`), so docview.js's
    // capture-phase listener can open them in its overlay inside the staff native
    // app — once its allow-list carries /api/invoices/<id>/pdf/<lang>. docview.js
    // is not this file's: until that line exists, a desktop browser opens a tab
    // (fine) and the staff app would leave the panel for the raw PDF (the Run 29
    // stranding) — a named seam, run49 E4b report.
    //
    // ⚠ A signed balance never reaches the screen bare (plan §2.1): "Owes 9.500",
    // "7.500 in credit", "Nothing owed". The activity table's running column is
    // the one exception — an account statement — and says what its sign means.
    const INV_LANGS = [['en', 'English'], ['ar', 'Arabic']];
    const INV_LANG_LABEL = Object.fromEntries(INV_LANGS);
    const INV_PAID_BY_LABEL = { money: 'Money', hours: 'From hours', group: 'Group class' };
    const INV_STATUS_LABEL = { completed: 'Completed', cancelled: 'Cancelled' };
    const INV_ROLE_LABEL = { booker: 'Booked it', participant: 'Group participant' };
    const INV_TYPE_LABEL = {
        charge: 'Class charge', extra: 'Extra time', payment: 'Payment', bundle: 'Bundle',
        refund: 'Refund to the student', credit_returned: 'Credit returned to the student', kept: 'Kept (late cancellation)',
        held_payment: 'Payment under review', adjustment: 'Adjustment',
    };
    // posting = the rule book's own entry (it reads as its type alone); adjustment /
    // reversal = a later change to it ("Correction — …", §5.6); manual = a journal
    // entry made by hand; an unknown kind is named in front of the type.
    const INV_KIND_LABEL = { posting: 'Posting', adjustment: 'Correction', reversal: 'Correction', manual: 'Made by hand' };
    const INV_METHOD_LABEL = { knet: 'KNET', card: 'Card', online: 'Online payment', deema: 'Deema', wamd: 'Wamd', cash: 'Cash', bank: 'Bank transfer' };
    // A refund's paid-from: the content carries the WORD of the refund's chart code
    // (ledger/invoices.js paidFromOf — 1010 cash · 1020 bank · 1110 payzah · 1120
    // deema · 1130 wamd), or null when the refund was never classified.
    const INV_PAID_FROM_LABEL = { payzah: 'Payzah', deema: 'Deema', wamd: 'Wamd', cash: 'Cash', bank: 'Bank' };
    function invWord(map, v) { return v === null || v === undefined || v === '' ? '' : (map[v] || humanKey(v)); }
    // A signed student balance (+ he owes, − in his favour) in words.
    function invBalanceText(kwd) {
        if (!isNum(kwd)) return '—';
        const f = toFils(kwd);
        if (f > 0) return `Owes ${fmtKwd(f / 1000)}`;
        if (f < 0) return `${fmtKwd(-f / 1000)} in credit`;
        return 'Nothing owed';
    }
    function invHours(h) {
        if (!isNum(h)) return '—';
        return `${Number(Number(h).toFixed(2))} h`;
    }
    function invoicePdfUrl(id, lang) { return `/api/invoices/${encodeURIComponent(id)}/pdf/${lang === 'ar' ? 'ar' : 'en'}`; }
    // The name the overlay shows and saves under: the server's own file name
    // (INV-2026-000123.pdf, "-R1" for a revision) plus the language, so the two
    // copies of one invoice never overwrite each other in Downloads.
    function invoiceFileName(inv, lang) {
        const rev = Number(inv && inv.revision) > 0 ? `-R${Number(inv.revision)}` : '';
        return `${(inv && inv.number) || 'invoice'}${rev}-${lang === 'ar' ? 'AR' : 'EN'}.pdf`;
    }
    // "Cancelled" wins over "Revised": a void revision IS a revision, and what the
    // student reads is that the invoice no longer stands.
    function invoiceChipsHtml(inv) {
        if (!inv) return '';
        if (inv.is_void === true) return '<span class="ledger-tag ledger-tag-void" title="This version cancels the invoice">Cancelled</span>';
        const rev = Number(inv.revision) || 0;
        return rev > 0 || inv.revised === true ? `<span class="ledger-tag ledger-tag-revised" title="Version ${rev + 1} — the month was closed again after a change">Revised</span>` : '';
    }
    // Both languages, ALWAYS in the same order (English · Arabic) so a column of
    // them reads straight down; the language the invoice was issued in — the
    // student's — is the filled one (plan §2.7.6: the app account's language at
    // issue, else the customer's invoice language, else Arabic).
    function invoiceDownloadsHtml(inv) {
        if (!inv || !inv.id) return '';
        return `<span class="ledger-inv-dl">${INV_LANGS.map(([l, word]) => {
            const mine = inv.lang === l;
            const title = `${inv.number || 'The invoice'} in ${word} (PDF)${mine ? ' — the language it was issued in' : ''}`;
            return `<a class="ledger-pdf${mine ? ' ledger-pdf-main' : ''}" href="${esc(invoicePdfUrl(inv.id, l))}" target="_blank" rel="noopener" data-docname="${esc(invoiceFileName(inv, l))}" title="${esc(title)}">${word}</a>`;
        }).join('')}</span>`;
    }
    function invoiceMatches(inv, q) {
        const s = String(q || '').trim().toLowerCase();
        if (!s) return true;
        return [inv && inv.number, inv && inv.customer && inv.customer.name].some((x) => String(x || '').toLowerCase().includes(s));
    }
    // The months that can carry invoices: every month closed at least once
    // (a reopened month keeps the invoices of its last close), newest first.
    function invoiceMonthOptions(periodsData, extra) {
        const ms = ((periodsData && periodsData.months) || []).filter((m) => m && (m.state === 'closed' || Number(m.close_count) > 0)).map((m) => m.period);
        if (extra && MONTH_RE.test(extra)) ms.push(extra);
        return Array.from(new Set(ms)).sort().reverse();
    }
    // What an accountant opens this for, right after a close: the latest closed month.
    function defaultInvoiceMonth(periodsData) {
        if (periodsData && periodsData.last_closed) return periodsData.last_closed;
        return invoiceMonthOptions(periodsData)[0] || '';
    }
    // The close's counts (plan §5.4; contract D9 keeps them in close_summary.invoices).
    function invoiceCounts(m) {
        const x = m && (m.invoices || (m.summary && m.summary.invoices));
        if (!x || typeof x !== 'object') return null;
        const n = (k) => Math.max(0, Number(x[k]) || 0);
        return { issued: n('issued'), revised: n('revised'), voided: n('voided'), unchanged: n('unchanged') };
    }
    function invoiceCountsText(c) {
        if (!c) return '';
        const parts = [];
        if (c.issued) parts.push(`${c.issued} ${plural(c.issued, 'invoice', 'invoices')} issued`);
        if (c.revised) parts.push(`${c.revised} revised`);
        if (c.voided) parts.push(`${c.voided} cancelled`);
        if (c.unchanged) parts.push(`${c.unchanged} unchanged`);
        return parts.join(' · ');
    }
    // A month card's line (Periods). A month closed before Run 49 carries no
    // counts and gets no line — no invoice was issued for it.
    function periodInvoicesHtml(m) {
        const c = invoiceCounts(m);
        if (!c) return '';
        const label = m.label || monthLabel(m.period);
        const again = m.state !== 'closed' || Number(m.close_count) > 1;
        const text = invoiceCountsText(c);
        if (!text) return `<p class="ledger-inv-line" data-period-invoices="${esc(m.period)}">${again ? 'At the last close, no' : 'No'} student had classes or money in ${esc(label)}, so no invoice was issued.</p>`;
        return `<p class="ledger-inv-line" data-period-invoices="${esc(m.period)}">${again ? 'Invoices at the last close: ' : ''}${esc(text)}. <button type="button" class="ledger-linkbtn" data-ledger-act="invoices-month" data-period="${esc(m.period)}">See ${esc(label)}’s invoices</button></p>`;
    }
    function invoiceFiltersHtml(iv, periodsData) {
        const opts = invoiceMonthOptions(periodsData, iv.period);
        return `<div class="ledger-filters" id="ledgerInvoiceFilters">
            <label class="ledger-field"><span>Month</span><select class="filter-select" data-ledger-if="period"><option value=""${iv.period ? '' : ' selected'}>All months</option>${opts.map((p) => `<option value="${esc(p)}"${iv.period === p ? ' selected' : ''}>${esc(monthLabel(p))}</option>`).join('')}</select></label>
            <label class="ledger-field ledger-field-wide"><span>Student or invoice no.</span><input type="search" class="filter-input no-icon" data-ledger-if="search" value="${esc(iv.search || '')}" placeholder="e.g. a name, or INV-2026-000123" autocomplete="off" spellcheck="false"></label>
        </div>`;
    }
    function invoiceRowsHtml(list) {
        return (list || []).map((inv) => {
            const cust = inv.customer || {};
            const chip = invoiceChipsHtml(inv);
            return `<tr class="ledger-row" data-ledger-invoice="${esc(inv.id)}" tabindex="0">
                <td class="ledger-nowrap" data-label="Invoice"><span class="ledger-inv-id"><span class="ledger-inv-no">${esc(inv.number)}</span>${chip ? ' ' + chip : ''}</span></td>
                <td class="ledger-desc" data-label="Student">${esc(cust.name == null ? '(removed)' : cust.name)}</td>
                <td class="ledger-nowrap" data-label="Month">${esc(monthLabel(inv.period))}</td>
                <td class="ledger-num ledger-nowrap" data-label="Charged">${esc(fmtKwd(inv.charged_kwd))}</td>
                <td class="ledger-num ledger-nowrap" data-label="Paid">${esc(fmtKwd(inv.paid_kwd))}</td>
                <td class="ledger-num ledger-nowrap" data-label="At month end">${esc(invBalanceText(inv.closing_kwd))}</td>
                <td class="ledger-nowrap ledger-inv-pdfcell" data-label="PDF">${invoiceDownloadsHtml(inv)}</td>
            </tr>`;
        }).join('');
    }
    // The results only — repainted on every keystroke in the search box WITHOUT
    // touching the filter bar (the journal's rule: never take the box from under
    // the cursor). The search is over the loaded month; the month is the query.
    function invoiceResultsHtml(model) {
        const iv = model.invoices || {};
        if (iv.error) return `<p class="ledger-error">${esc(iv.error)}</p>`;
        if (!iv.data) return loadingHtml('Loading the invoices…');
        const all = Array.isArray(iv.data.invoices) ? iv.data.invoices : [];
        const shown = all.filter((inv) => invoiceMatches(inv, iv.search));
        const month = iv.period ? monthLabel(iv.period) : '';
        if (!all.length) {
            const anyClosed = invoiceMonthOptions(model.periods && model.periods.data).length > 0;
            return `<div class="ledger-empty" id="ledgerInvoicesEmpty"><p class="empty-title">${iv.period ? `No invoices for ${esc(month)}` : 'No invoices yet'}</p>
                <p class="empty-text">${anyClosed
                    ? 'Only students with classes or money in a month get an invoice for it.'
                    : 'Invoices are issued when a month is closed — one for each student with classes or money in it.'}</p>
                ${anyClosed ? '' : '<div class="ledger-actions ledger-actions-center"><button type="button" class="action-btn" data-ledger-sec="periods">Go to Periods</button></div>'}</div>`;
        }
        if (!shown.length) return `<div class="ledger-empty"><p class="empty-title">Nothing matches</p><p class="empty-text">No invoice${month ? ` for ${esc(month)}` : ''} matches “${esc(String(iv.search || '').trim())}”.</p></div>`;
        const count = shown.length === all.length ? `${all.length} ${plural(all.length, 'invoice', 'invoices')}` : `${shown.length} of ${all.length} invoices`;
        return `<div class="ledger-table-wrap"><table class="ledger-table ledger-stack" id="ledgerInvoicesTable">
                <thead><tr><th>Invoice</th><th>Student</th><th>Month</th><th class="ledger-num">Charged</th><th class="ledger-num">Paid</th><th class="ledger-num">At month end</th><th>PDF</th></tr></thead>
                <tbody>${invoiceRowsHtml(shown)}</tbody></table></div>
            <p class="ledger-inv-note ledger-end">${esc(count)} · amounts in KWD · the latest version of each. Tap one for what it says.</p>`;
    }
    function invoicesHtml(model) {
        if (!isSetUp(model)) return notSetUpHtml(model);
        const iv = model.invoices || {};
        // A server that says the books are no longer set up (a reset since this page
        // loaded) still lists the invoices issued before — documents (A14); an empty
        // list then is the dormant card.
        if (iv.data && iv.data.set_up === false && !((iv.data.invoices || []).length)) return notSetUpHtml(model);
        const intro = `<div class="ledger-card ledger-intro" id="ledgerInvoicesIntro"><p><strong>Each student’s monthly invoice.</strong> Closing a month issues one for every student with classes or money in it, from that month’s journal; students read theirs in the Jam3ah app. An invoice is never edited: a month closed again after a change re-issues it under the same number, marked Revised.</p></div>`;
        // The month is chosen once the months are read (iv.period stays null until
        // then) — so the picker never flashes "All months" before the real default.
        if (iv.period === null || iv.period === undefined) return `<section class="ledger-sec-body">${intro}${iv.error ? `<p class="ledger-error">${esc(iv.error)}</p>` : loadingHtml('Loading the invoices…')}</section>`;
        return `<section class="ledger-sec-body">${intro}${invoiceFiltersHtml(iv, model.periods && model.periods.data)}<div id="ledgerInvoiceResults">${invoiceResultsHtml(model)}</div></section>`;
    }

    // ── one invoice (the modal) — GET /api/invoices/:id → { invoice: { …row, content }, revisions } ──
    function invClassesHtml(classes) {
        if (!classes.length) return '';
        const rows = classes.map((k) => {
            const money = k.paid_by === 'money';
            // A completed class booked by this student is the plain case; anything
            // else (cancelled, a group participant — or a value the panel does not
            // know yet) is chipped in words.
            const head = `${esc(k.short_label || 'Class')}${k.status && k.status !== 'completed' ? ` <span class="ledger-tag ledger-tag-void">${esc(invWord(INV_STATUS_LABEL, k.status))}</span>` : ''}${k.role && k.role !== 'booker' ? ` <span class="ledger-tag ledger-tag-off">${esc(invWord(INV_ROLE_LABEL, k.role))}</span>` : ''}`;
            const disc = money && isNum(k.discount_kwd) && toFils(k.discount_kwd) ? `<div class="ledger-inv-note">discount ${esc(fmtKwd(k.discount_kwd))}</div>` : '';
            const cell = (v, label) => (money ? `<td class="ledger-num ledger-nowrap" data-label="${label}">${esc(fmtKwd(v))}</td>` : `<td class="ledger-num ledger-nowrap ledger-stack-empty" data-label="${label}">—</td>`);
            // Each cell's content is ONE element: on a phone a stacked cell is a flex
            // row (label · value), and loose pieces would spread across it.
            return `<tr>
                <td class="ledger-nowrap" data-label="Date"><span>${esc(ymdLabel(k.date_ymd))}${k.start_hm ? ` <span class="ledger-inv-note ledger-inline">${esc(k.start_hm)}</span>` : ''}</span></td>
                <td data-label="Class"><span class="ledger-inv-cls">${head}<span class="ledger-inv-note ledger-inv-who">${esc([k.teacher, k.subject].filter(Boolean).join(' · '))}</span></span></td>
                <td class="ledger-num ledger-nowrap" data-label="Hours">${esc(invHours(k.hours))}</td>
                <td class="ledger-num ledger-nowrap" data-label="Price"><span>${money ? esc(fmtKwd(k.price_kwd)) + disc : `<span class="ledger-inv-note">${esc(invWord(INV_PAID_BY_LABEL, k.paid_by))}</span>`}</span></td>
                ${cell(k.paid_kwd, 'Paid')}${cell(k.credit_kwd, 'From credit')}${cell(k.owed_kwd, 'Still owed')}
            </tr>`;
        }).join('');
        return `<h4 class="ledger-h4">Classes this month</h4>
            <div class="ledger-table-wrap"><table class="ledger-table ledger-stack" id="ledgerInvClasses">
                <thead><tr><th>Date</th><th>Class</th><th class="ledger-num">Hours</th><th class="ledger-num">Price</th><th class="ledger-num">Paid</th><th class="ledger-num">From credit</th><th class="ledger-num">Still owed</th></tr></thead>
                <tbody>${rows}</tbody></table></div>`;
    }
    function invActivityText(a) {
        const type = invWord(INV_TYPE_LABEL, a.type) || 'Change';
        const kind = a.kind || 'posting';
        const head = kind === 'posting' ? type
            : kind === 'manual' ? `${type} (${INV_KIND_LABEL.manual.toLowerCase()})`
                : `${invWord(INV_KIND_LABEL, kind)} — ${type}`;
        return [head + (a.short_label ? ` ${a.short_label}` : ''), invWord(INV_METHOD_LABEL, a.method), a.detail || ''].filter(Boolean).join(' · ');
    }
    function invActivityHtml(c) {
        const act = Array.isArray(c.activity) ? c.activity : [];
        const awaiting = isNum(c.awaiting_confirmation_kwd) ? toFils(c.awaiting_confirmation_kwd) : 0;
        if (!act.length && !awaiting) return '';
        const sign = (kwd) => (isNum(kwd) && toFils(kwd) ? esc(fmtKwd(kwd)) : '');
        const rows = act.map((a) => `<tr>
                <td class="ledger-nowrap" data-label="Date"><span>${esc(ymdLabel(a.date_ymd))}${isNum(a.entry_no) ? ` <span class="ledger-inv-note ledger-inline">#${esc(a.entry_no)}</span>` : ''}</span></td>
                <td class="ledger-desc ledger-stack-full">${esc(invActivityText(a))}</td>
                <td class="ledger-num ledger-nowrap${isNum(a.charged_kwd) && toFils(a.charged_kwd) ? '' : ' ledger-stack-empty'}" data-label="Charged">${sign(a.charged_kwd)}</td>
                <td class="ledger-num ledger-nowrap${isNum(a.paid_kwd) && toFils(a.paid_kwd) ? '' : ' ledger-stack-empty'}" data-label="Paid">${sign(a.paid_kwd)}</td>
                <td class="ledger-num ledger-nowrap" data-label="Balance">${esc(fmtKwd(a.balance_kwd))}</td></tr>`).join('');
        // Plan §2.7.3 / amendment A4: a class the student was never shown is never
        // itemised — its lines are ONE unnamed row, here as on his PDF.
        // An ordinary row (not a subtotal), so on a phone its figures keep their labels.
        const awaitRow = awaiting ? `<tr class="ledger-inv-await" id="ledgerInvAwaiting">
                <td class="ledger-stack-empty" data-label="Date"></td>
                <td class="ledger-desc ledger-stack-full">Awaiting confirmation <span class="ledger-inv-note ledger-inline">— not yet confirmed by the teacher; the student sees only this line</span></td>
                <td class="ledger-num ledger-nowrap" data-label="Charged">${esc(fmtKwd(awaiting / 1000))}</td><td class="ledger-stack-empty" data-label="Paid"></td>
                <td class="ledger-num ledger-nowrap" data-label="Balance">${esc(fmtKwd(c.closing_kwd))}</td></tr>` : '';
        return `<h4 class="ledger-h4">Account activity</h4>
            <div class="ledger-table-wrap"><table class="ledger-table ledger-stack" id="ledgerInvActivity">
                <thead><tr><th>Date</th><th>What</th><th class="ledger-num">Charged</th><th class="ledger-num">Paid</th><th class="ledger-num">Balance</th></tr></thead>
                <tbody><tr class="ledger-subtotal"><td class="ledger-stack-full" colspan="4">Start of the month</td><td class="ledger-num ledger-nowrap" data-label="Balance">${esc(fmtKwd(c.opening_kwd))}</td></tr>
                ${rows}${awaitRow}</tbody></table></div>
            <p class="ledger-inv-note">Balance: a figure without a sign is what the student owes; “−” is money in the student’s favour.</p>`;
    }
    function invRefundsHtml(c) {
        const rf = Array.isArray(c.refunds) ? c.refunds : [];
        if (!rf.length) return '';
        return `<h4 class="ledger-h4">Refunds paid to the student</h4>
            <div class="ledger-table-wrap"><table class="ledger-table ledger-stack" id="ledgerInvRefunds">
                <thead><tr><th>Date</th><th>Class</th><th>Paid from</th><th class="ledger-num">Amount</th></tr></thead>
                <tbody>${rf.map((r) => `<tr><td class="ledger-nowrap" data-label="Date">${esc(ymdLabel(r.date_ymd))}</td><td data-label="Class">${esc(r.short_label || '—')}</td>
                    <td data-label="Paid from">${esc(invWord(INV_PAID_FROM_LABEL, r.paid_from) || 'Not classified')}</td><td class="ledger-num ledger-nowrap" data-label="Amount">${esc(fmtKwd(r.amount_kwd))}</td></tr>`).join('')}</tbody></table></div>`;
    }
    function invRevisionsHtml(inv, revisions) {
        const revs = (Array.isArray(revisions) ? revisions : []).slice().sort((a, b) => (Number(b.revision) || 0) - (Number(a.revision) || 0));
        if (revs.length < 2) return '';
        const rows = revs.map((r) => {
            const me = r.id === inv.id;
            const n = Number(r.revision) || 0;
            const stub = Object.assign({}, inv, { id: r.id, revision: n, is_void: r.is_void === true, revised: n > 0 });
            return `<tr${me ? ' class="ledger-inv-current"' : ''}>
                <td class="ledger-nowrap" data-label="Version">${n === 0 ? 'Original' : `Revision ${n}`} ${invoiceChipsHtml(stub)}${me ? ' <span class="ledger-tag ledger-tag-off">shown</span>' : ''}</td>
                <td data-label="Issued">${esc(tsLabel(r.issued_at))}${r.issued_by_name ? ` · ${esc(r.issued_by_name)}` : ''}</td>
                <td class="ledger-acts">${me ? '' : `<button type="button" class="action-btn ledger-small" data-ledger-act="invoice-open" data-id="${esc(r.id)}">View</button> `}${invoiceDownloadsHtml(stub)}</td></tr>`;
        }).join('');
        return `<h4 class="ledger-h4">Every version</h4>
            <p class="ledger-inv-note">Each close of a reopened month that changed this student’s month added a version. The student sees only the newest.</p>
            <div class="ledger-table-wrap"><table class="ledger-table ledger-stack" id="ledgerInvRevisions">
                <thead><tr><th>Version</th><th>Issued (Kuwait)</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>`;
    }
    function invoiceHtml(data) {
        const inv = data && data.invoice;
        if (!inv) return '';
        const c = inv.content && typeof inv.content === 'object' ? inv.content : {};
        const cust = c.customer || inv.customer || {};
        const custId = cust.id || (inv.customer && inv.customer.id) || null;
        const rev = Number(inv.revision) || 0;
        const chip = invoiceChipsHtml(inv);
        const meta = [
            ['Invoice no.', `<span class="ledger-inv-no">${esc(inv.number)}</span>${chip ? ' ' + chip : ''}${rev ? ` <span class="ledger-inv-note">revision ${rev}</span>` : ''}`],
            ['Month', esc(monthLabel(inv.period || c.period))],
            ['Student', `${esc(cust.name == null ? '(removed)' : cust.name)}${cust.phone ? ` · <span class="ledger-mono" dir="ltr">${esc(cust.phone)}</span>` : ''}${custId ? ` <a class="ledger-appt" href="${esc(LINK_URL.customer(custId))}" target="_blank" rel="noopener" title="Open the student in a new tab">Open the student ↗</a>` : ''}`],
            ['Issued', `${esc(tsLabel(inv.issued_at))} (Kuwait)${inv.issued_by_name ? ` · ${esc(inv.issued_by_name)}` : ''}`],
            ['Language', `${esc(INV_LANG_LABEL[inv.lang] || inv.lang || '—')} <span class="ledger-inv-note">· in the app, the student reads it in the app’s own language</span>`],
        ];
        if (c.books_start) meta.push(['Books start', esc(ymdLong(c.books_start))]);
        const banner = inv.is_void === true
            ? '<p class="ledger-note ledger-inv-banner" id="ledgerInvVoid">This version cancels the invoice: after a change in this month, the student no longer has classes or money in it. The number is kept and the student sees it as Cancelled.</p>'
            : (rev > 0 ? `<p class="ledger-note ledger-inv-banner" id="ledgerInvRevised">Revised: the month was reopened and closed again after a change to this student’s month. Same number; the student now sees this version.</p>` : '');
        const t = c.totals || {};
        // The two balances the month runs between, then what moved them.
        const balances = [
            tileHtml('Start of the month', invBalanceText(c.opening_kwd), '', null),
            tileHtml('End of the month', invBalanceText(c.closing_kwd), '', null),
        ].join('');
        // Run 49 F2: "Paid this month" is money the student paid (payments and captures
        // under review); what was credited to him WITHOUT paying — credit returned, a
        // charge cancelled or lowered, a credit note — is its own tile, shown when non-zero
        // (the PDF draws the same line by the same rule).
        const credited = toFils(t.credited_kwd) || 0;
        const tiles = [
            tileHtml('Charged this month', `${fmtKwd(t.charged_kwd)} KWD`, '', null),
            tileHtml('Paid this month', `${fmtKwd(t.paid_kwd)} KWD`, '', null),
            credited ? tileHtml('Credited to the account', `${fmtKwd(t.credited_kwd)} KWD`, 'Credit returned or a charge corrected — not money paid', null) : '',
            tileHtml('Used from credit', `${fmtKwd(t.credit_used_kwd)} KWD`, '', null),
            tileHtml('Refunded', `${fmtKwd(t.refunded_kwd)} KWD`, '', null),
        ].join('');
        const h = c.hours || {};
        const hours = isNum(h.used) || isNum(h.added) ? `<p class="ledger-muted" id="ledgerInvHours">Hours: ${esc(invHours(h.used || 0))} used from the student’s balance · ${esc(invHours(h.added || 0))} added this month.</p>` : '';
        const classes = Array.isArray(c.classes) ? c.classes : [];
        return `<div class="ledger-entry ledger-invoice" data-invoice-id="${esc(inv.id)}">
            ${banner}
            <div class="ledger-meta">${meta.map(([k, v]) => `<div class="ledger-meta-row"><span class="ledger-meta-k">${k}</span><span class="ledger-meta-v">${v}</span></div>`).join('')}</div>
            <div class="ledger-actions ledger-inv-open"><span class="ledger-inv-note">Open the PDF:</span> ${invoiceDownloadsHtml(inv)}</div>
            <div class="ledger-tiles ledger-inv-balances" id="ledgerInvBalances">${balances}</div>
            <div class="ledger-tiles ledger-summary-tiles" id="ledgerInvTiles">${tiles}</div>
            ${invClassesHtml(classes)}${invActivityHtml(c)}${invRefundsHtml(c)}${hours}
            ${invRevisionsHtml(inv, data.revisions)}
        </div>`;
    }

    const PURE = {
        ORG_TZ, CONFIRM_SETUP, CONFIRM_RESET, NOT_SET_UP, REVIEW_KINDS, ANOMALIES, HELD_KINDS, HELD_DECISION,
        esc, toFils, fmtKwd, parseKwd, ymdLabel, ymdLong, monthLabel, tsLabel, orgYmd, cutoverOptions,
        isBlocking, reviewDecided, reviewCounts, overridesFrom, equityPreview, postGate, cutoverBody, blankWizard, linkFor,
        openingStudents, opFindResultsHtml,
        isSetUp, navItems, navHtml, stateLineHtml, journalHtml, journalResultsHtml, entryHtml, trialHtml, accountsHtml, statementHtml,
        healthHtml, heldHtml, wizardHtml, wizardDerived, accountFormHtml, resetFormHtml,
        // Run 47 (E4b)
        CHECK_LABEL, ANOMALY_KEYS, ANOMALY_HELP, GATEWAY_OPENING, GATEWAY_OPENING_HINT, checkLabel,
        SETTLE_GATEWAYS, SETTLE_ERR, SETTLE_CONFIRM_OVER, SETTLE_MAX_ITEMS, settleKey, settleDefaultPicks, settleItemFils, settleFeeFils,
        settlementPreview, settlementCheck, settlementBody, settleSelected, settlePreviewHtml, settleCandidatesHtml,
        settlementFormHtml, settlementRowHtml, settlementsHtml, settleConfirmHtml,
        // Run 48 (E5b) — periods, the checklist, manual journals, reversal, the audit log
        PERIOD_STATE, BLOCKER_LABEL, WARNING_LABEL, REOPEN_REASON_ERR, checklistItemDoor, checklistHtml, checklistFooterHtml, closeGate,
        summaryHtml, monthCardHtml, periodsHtml, reopenFormHtml, reopenReasonError,
        MJ_ERR, MJ_REVERSE_REASON, blankManual, blankMjLine, tplOf, specSide, sideAccount, sideOptions, allowedAccounts, needsStudent,
        manualLines, manualTotals, balanceLineHtml, manualCheck, manualBody, manualFormHtml, pickerHtml, refLabelOfAppt, refLabelOfLink,
        canReverse, reverseFormHtml, reverseReasonError,
        ACTOR_KIND_LABEL, AUDIT_SUBJECTS, AUDIT_FIELD_LABEL, auditValueText, objText, auditGroups, auditChangeHtml, auditRowHtml,
        auditFiltersHtml, auditQuery, auditResultsHtml, auditHtml,
        // Run 49 (E4b) — the students' monthly invoices, the two Health counters, the close's invoice line
        INV_LANGS, INV_PAID_BY_LABEL, INV_STATUS_LABEL, INV_ROLE_LABEL, INV_TYPE_LABEL, INV_KIND_LABEL, INV_METHOD_LABEL, INV_PAID_FROM_LABEL,
        invBalanceText, invoicePdfUrl, invoiceFileName, invoiceChipsHtml, invoiceDownloadsHtml, invoiceMatches, invoiceMonthOptions,
        defaultInvoiceMonth, invoiceCounts, invoiceCountsText, periodInvoicesHtml, invoiceFiltersHtml, invoiceRowsHtml, invoiceResultsHtml,
        invoicesHtml, invActivityText, invoiceHtml,
    };
    if (typeof module !== 'undefined' && module.exports && typeof window === 'undefined') { module.exports = PURE; return; }

    // ══════════════════════════════ the DOM layer ══════════════════════════════
    const window_ = root;
    const document_ = root.document;
    if (!document_ || window_.JamLedger) return;

    const SECTION_KEY = 'ledgerSection.v1';
    const DRAFT_KEY = 'ledgerWizardDraft.v1';
    const $ = (id) => document_.getElementById(id);

    const model = {
        me: null, health: null, cutover: null, cutoverError: null, accounts: null, accountsByCode: {},
        wizard: null, todayYmd: orgYmd(new Date()),
        journal: { filters: {}, entries: [], next_cursor: null, loaded: false },
        trial: { date: '' }, chart: {}, held: { filter: 'open', notes: {} },
        syncBusy: false, breakerNote: '', openKinds: {},
        // Run 47: Ledger → Settlements (list per gateway; `form` = recording one)
        settle: { gateway: 'payzah', data: null, error: null, expanded: {}, voiding: null, voidReason: {}, form: null },
        // Run 48: Periods (the months), the open checklist window, a hand-made
        // journal entry (`form` = the page is open), the audit log.
        periods: { data: null, error: null },
        cl: null,
        manual: { templates: null, refused: [], loadError: null, form: null, search: null },
        audit: { filters: {}, rows: [], next_cursor: null, loaded: false, actions: [], bundleNames: null },
        // Run 49: Invoices — `period` null until the months are read (then the
        // latest closed month), '' = all months; `search` filters the loaded list.
        invoices: { period: null, search: '', data: null, error: null },
    };
    let section = null;
    let shown = false;

    function readSection() { try { return localStorage.getItem(SECTION_KEY) || null; } catch (_) { return null; } }
    function saveSection(s) { try { localStorage.setItem(SECTION_KEY, s); } catch (_) { /* private mode */ } }
    function saveDraft() {
        if (!model.wizard) return;
        try { localStorage.setItem(DRAFT_KEY, JSON.stringify(model.wizard)); } catch (_) { /* quota / private mode */ }
    }
    function readDraft() {
        try { const d = JSON.parse(localStorage.getItem(DRAFT_KEY)); return d && typeof d === 'object' ? d : null; } catch (_) { return null; }
    }
    function clearDraft() { try { localStorage.removeItem(DRAFT_KEY); } catch (_) { /* */ } }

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

    // The panel's toast host, the admin.js shape (cap of 3 so a burst never walls a control).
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

    // THE innerHTML sink for this file's page parts. Every caller passes a
    // renderer's output (which esc()'s every server string) or a fixed string.
    function paint(el, html) { if (el) el.innerHTML = html; }

    // ── the frame ──
    function frame() {
        const host = $('ledgerRoot');
        if (!host) return null;
        if (!host.querySelector('#ledgerStateSlot')) {
            paint(host, '<div id="ledgerStateSlot"></div><div id="ledgerNavSlot"></div><div id="ledgerSecSlot"></div>');
        }
        return host;
    }
    function defaultSection() {
        const items = navItems(model).map((x) => x[0]);
        const saved = readSection();
        if (saved && items.includes(saved)) return saved;
        if (!items.length) return null;
        if (!isSetUp(model)) return isFull(model) ? 'setup' : 'accounts';
        return 'journal';
    }
    function render() {
        if (!frame()) return;
        paint($('ledgerStateSlot'), stateLineHtml(model));
        const items = navItems(model).map((x) => x[0]);
        if (!section || !items.includes(section)) section = defaultSection();
        paint($('ledgerNavSlot'), navHtml(model, section));
        renderSection();
    }
    function renderSection() {
        const slot = $('ledgerSecSlot');
        if (!slot) return;
        let html = '';
        if (!model.health) html = model.healthError ? `<p class="ledger-error">${esc(model.healthError)}</p>` : loadingHtml('Loading the books…');
        else if (section === 'setup') html = wizardHtml(model);
        else if (section === 'journal') html = journalHtml(model);
        else if (section === 'trial') html = trialHtml(model);
        else if (section === 'accounts') html = accountsHtml(model);
        else if (section === 'health') html = model.healthBusy ? loadingHtml('Loading health…') : healthHtml(model);
        else if (section === 'held') html = heldHtml(model);
        else if (section === 'settlements') html = settlementsHtml(model);
        else if (section === 'periods') html = periodsHtml(model);
        else if (section === 'audit') html = auditHtml(model);
        else if (section === 'invoices') html = invoicesHtml(model);
        paint(slot, html);
        if (section === 'setup') refreshWizard();
    }
    function refreshWizard() {
        const d = wizardDerived(model);
        Object.keys(d.diffs).forEach((k) => {
            const el = document_.querySelector(`[data-ledger-diff="${CSS.escape(k)}"]`);
            if (el) el.innerHTML = d.diffs[k];
        });
        const rc = $('ledgerReviewCount'); if (rc) rc.textContent = d.review;
        const eq = $('ledgerEquity'); if (eq) eq.innerHTML = d.equity;
        const g = $('ledgerPostGate'); if (g) g.innerHTML = d.gate;
        const b = $('ledgerPostBtn'); if (b && !b.dataset.busy) b.disabled = !d.canPost;
    }

    // ── loading ──
    async function loadMe() {
        if (model.me) return;
        const r = await call('GET', '/api/admin/me');
        if (r.ok && r.json) model.me = r.json;
    }
    // Both return whether what is on screen is now out of date: a background
    // refresh re-renders ONLY then — re-painting identical markup would detach the
    // very button a quick operator is pressing (the click is lost).
    async function loadHealth() {
        const r = await call('GET', '/api/ledger/health');
        if (!r.ok) {
            const msg = errOf(r, 'Could not load the books.');
            const changed = model.healthError !== msg || model.health !== null;
            model.healthError = msg; model.health = null;
            return changed;
        }
        const changed = model.healthError !== null || JSON.stringify(model.health) !== JSON.stringify(r.json);
        model.healthError = null;
        model.health = r.json;
        return changed;
    }
    async function loadAccounts() {
        const r = await call('GET', '/api/ledger/accounts');
        if (!r.ok) { const changed = model.chart.error !== errOf(r, 'Could not load the chart of accounts.'); model.chart.error = errOf(r, 'Could not load the chart of accounts.'); return changed; }
        const list = (r.json && r.json.accounts) || [];
        const changed = !!model.chart.error || JSON.stringify(model.accounts) !== JSON.stringify(list);
        model.chart.error = null;
        model.accounts = list;
        model.accountsByCode = {};
        model.accounts.forEach((a) => { model.accountsByCode[a.code] = a; });
        return changed;
    }
    // The preview is computed FOR a start date (GET ?cutover_date=YYYY-MM-01 — E2):
    // the opening figures differ per date, so the page always shows the preview of
    // the date picked in step 1. The DEFAULT (1 Nov 2026) and the server's `today`
    // decide which dates may be picked.
    async function fetchCutover(dateYmd) {
        return call('GET', '/api/ledger/cutover' + (dateYmd ? `?cutover_date=${encodeURIComponent(dateYmd)}` : ''));
    }
    async function loadCutover() {
        model.cutover = null; model.cutoverError = null; model.undecided = null;
        let r = await fetchCutover(null);
        if (!r.ok) { model.cutoverError = errOf(r, 'Could not read the history.'); return; }
        if (r.json.state === 'not_set_up') model.cutoverDefault = r.json.cutover_date;
        const draft = readDraft();
        const w = blankWizard(r.json.cutover_date);
        if (draft) {
            w.kinds = draft.kinds || {};
            w.students = draft.students || {}; w.teachers = draft.teachers || {}; w.accounts = draft.accounts || {};
            w.extraAccounts = Array.isArray(draft.extraAccounts) ? draft.extraAccounts : [];
            w.extraStudents = Array.isArray(draft.extraStudents) ? draft.extraStudents.filter((x) => x && typeof x.id === 'string' && x.id) : [];
            w.review = draft.review || {};
            const opts = cutoverOptions(model.cutoverDefault || r.json.cutover_date, r.json.today || model.todayYmd);
            if (draft.cutoverDate && draft.cutoverDate !== r.json.cutover_date && opts.includes(draft.cutoverDate)) {
                const r2 = await fetchCutover(draft.cutoverDate);
                if (r2.ok) { r = r2; w.cutoverDate = draft.cutoverDate; }
            }
        }
        // a draft only keeps decisions for items that still exist (ids are stable: rv_<kind>_<source id>)
        const ids = new Set((r.json.review || []).map((i) => i.id));
        Object.keys(w.review).forEach((id) => { if (!ids.has(id)) delete w.review[id]; });
        model.cutover = r.json;
        model.wizard = w;
    }
    async function changeCutoverDate(ymd) {
        const wiz = model.wizard;
        if (!wiz) return;
        wiz.cutoverDate = ymd; saveDraft();
        const keep = model.cutover;
        model.cutover = null; renderSection();
        const r = await fetchCutover(ymd).catch((e) => { onErr(e); return null; });
        if (r && r.ok) model.cutover = r.json;
        else { model.cutover = keep; toast(errOf(r, 'Could not read the history for that date.'), 'warn'); }
        if (section === 'setup') renderSection();
    }
    function journalQuery(cursor) {
        const f = model.journal.filters || {};
        const p = new URLSearchParams();
        ['from', 'to', 'account', 'customer', 'teacher', 'kind', 'event_key'].forEach((k) => { if (f[k]) p.set(k, f[k]); });
        if (cursor) p.set('cursor', cursor);
        p.set('limit', '100');
        return '/api/ledger/journal?' + p.toString();
    }
    // Results only when the filter bar is on screen (see journalResultsHtml).
    function renderJournalResults() {
        // Run 48: while the journal-entry form is open the list is not on screen —
        // repainting the section would take the form from under the operator.
        if (model.manual.form) return;
        const box = $('ledgerJournalResults');
        if (box && section === 'journal') paint(box, journalResultsHtml(model)); else if (section === 'journal') renderSection();
    }
    async function loadJournal(more) {
        const j = model.journal;
        if (more) j.loadingMore = true; else { j.loaded = false; j.error = null; }
        renderJournalResults();
        const seq = (j.seq = (j.seq || 0) + 1);
        const r = await call('GET', journalQuery(more ? j.next_cursor : null));
        if (seq !== j.seq) return;   // a newer filter change won
        j.loadingMore = false;
        if (!r.ok) { j.error = errOf(r, 'Could not load the journal.'); j.loaded = true; renderJournalResults(); return; }
        const list = (r.json && r.json.entries) || [];
        j.entries = more ? j.entries.concat(list) : list;
        j.next_cursor = (r.json && r.json.next_cursor) || null;
        j.loaded = true;
        renderJournalResults();
    }
    async function loadTrial() {
        const t = model.trial;
        if (!t.date) t.date = orgYmd(new Date());
        t.data = null; t.error = null; renderSection();
        const r = await call('GET', '/api/ledger/trial-balance?date=' + encodeURIComponent(t.date));
        if (!r.ok) { t.error = errOf(r, 'Could not work out the trial balance.'); renderSection(); return; }
        t.data = r.json; renderSection();
    }
    async function loadStatement() {
        const st = model.chart.statement;
        if (!st) return;
        st.data = null; st.error = null; renderSection();
        const p = new URLSearchParams();
        ['from', 'to', 'customer', 'teacher'].forEach((k) => { if (st[k]) p.set(k, st[k]); });
        const r = await call('GET', `/api/ledger/accounts/${encodeURIComponent(st.code)}/statement?${p.toString()}`);
        if (model.chart.statement !== st) return;
        if (!r.ok) { st.error = errOf(r, 'Could not load the statement.'); renderSection(); return; }
        st.data = r.json; renderSection();
    }
    async function loadHeld() {
        const hd = model.held;
        hd.items = null; hd.error = null; renderSection();
        const r = await call('GET', '/api/ledger/held');
        if (!r.ok) { hd.error = errOf(r, 'Could not load held items.'); renderSection(); return; }
        hd.items = (r.json && r.json.items) || []; renderSection();
    }
    // ── Settlements (Run 47) ──
    async function loadSettlements() {
        const st = model.settle;
        st.error = null; st.data = null;
        if (section === 'settlements' && !st.form) renderSection();
        const seq = (st.seq = (st.seq || 0) + 1);
        const r = await call('GET', '/api/ledger/settlements?gateway=' + encodeURIComponent(st.gateway || 'payzah'));
        if (seq !== st.seq) return;   // a newer gateway pick won
        if (!r.ok) st.error = errOf(r, 'Could not load the settlements.');
        else st.data = r.json || { settlements: [] };
        if (section === 'settlements' && !st.form) renderSection();
    }
    function openSettleForm() {
        const st = model.settle;
        // No default lower bound (fix round, A2 / E27) — see settleDefaultPicks.
        st.form = {
            gateway: st.gateway || 'payzah', from: '', to: model.todayYmd, items: null, loadError: null, selected: {},
            net: '', settled_on: model.todayYmd, reference: '', note: '', confirming: false, busy: false, saveError: '',
        };
        renderSection();
        loadCandidates(false).catch(onErr);
    }
    // keepSelection: after a 409 the operator's own picks are kept (minus what
    // someone else just settled); a new gateway or date range picks everything
    // dated from the books' start on (settleDefaultPicks — earlier ones unticked).
    async function loadCandidates(keepSelection) {
        const form = model.settle.form;
        if (!form) return;
        const prev = form.selected || {};
        form.items = null; form.loadError = null;
        paintSettleCands();
        const seq = (form.seq = (form.seq || 0) + 1);
        const p = new URLSearchParams({ gateway: form.gateway });
        if (form.from) p.set('from', form.from);
        if (form.to) p.set('to', form.to);
        const r = await call('GET', '/api/ledger/settlements/candidates?' + p.toString());
        if (model.settle.form !== form || seq !== form.seq) return;
        if (!r.ok) { form.loadError = errOf(r, 'Could not find the payments.'); paintSettleCands(); return; }
        form.items = (r.json && r.json.items) || [];
        if (keepSelection) {
            form.selected = {};
            form.items.forEach((it) => { const k = settleKey(it); if (prev[k]) form.selected[k] = true; });
        } else form.selected = settleDefaultPicks(form.items);
        paintSettleCands();
    }
    function paintSettleCands() {
        const form = model.settle.form;
        const box = $('ledgerSettleCands');
        if (box && form) paint(box, settleCandidatesHtml(form));
        refreshSettlePreview();
    }
    // The parts of the form that change while the operator ticks and types —
    // never the inputs themselves (a repaint would take the box from under the cursor).
    function refreshSettlePreview() {
        const form = model.settle.form;
        if (!form) return;
        const box = $('ledgerSettlePreview');
        if (box) paint(box, settlePreviewHtml(settlementPreview(settleSelected(form), form.net), SETTLE_LABEL[form.gateway] || 'The gateway'));
        const n = $('ledgerSettleCount');
        if (n && form.items) n.textContent = `${settleSelected(form).length} of ${form.items.length} picked`;
        // A change after the A9 question was asked takes the question back.
        if (form.confirming) { form.confirming = false; paint($('ledgerSettleConfirm'), ''); }
    }
    function setSettleSaveBtn(busy) {
        const b = $('ledgerSettleSave');
        if (b) { b.disabled = !!busy; b.textContent = busy ? 'Saving…' : 'Record the settlement'; }
    }
    async function doSettleSave(confirmed) {
        const form = model.settle.form;
        if (!form || form.busy) return;
        const items = settleSelected(form);
        const c = settlementCheck(form, items, model.todayYmd);
        const errEl = $('ledgerSettleError');
        if (c.error) { form.saveError = c.error; if (errEl) errEl.textContent = c.error; return; }
        if (c.confirm && !confirmed) {
            form.confirming = true;
            paint($('ledgerSettleConfirm'), settleConfirmHtml());
            return;
        }
        form.saveError = ''; if (errEl) errEl.textContent = '';
        form.confirming = false; paint($('ledgerSettleConfirm'), '');
        form.busy = true; setSettleSaveBtn(true);
        let r = null;
        try { r = await call('POST', '/api/ledger/settlements', settlementBody(form, items)); } catch (e) { onErr(e); }
        form.busy = false;
        if (model.settle.form !== form) return;
        setSettleSaveBtn(false);
        if (!r || !r.ok) {
            const msg = errOf(r, 'The settlement could not be recorded.');
            form.saveError = msg;
            const el = $('ledgerSettleError');
            if (el) el.textContent = msg; else toast(msg, 'warn');
            // someone settled one of these (or it is held): re-read the list, keep the picks
            if (r && r.status === 409) loadCandidates(true).catch(onErr);
            return;
        }
        const s = r.json && r.json.settlement;
        model.settle.form = null;
        model.settle.gateway = form.gateway;
        model.settle.expanded = {};
        if (s && s.id) model.settle.expanded[s.id] = true;
        renderSection();
        toast('Settlement recorded.');
        loadSettlements().catch(onErr);
    }
    async function doSettleVoid(id, btn) {
        const st = model.settle;
        const reason = String((st.voidReason || {})[id] || '').trim();
        const errEl = () => document_.querySelector(`[data-ledger-svoid-error="${CSS.escape(id)}"]`);
        if (!reason) { const e = errEl(); if (e) e.textContent = SETTLE_ERR.reason; return; }
        if (btn) btn.disabled = true;
        let r = null;
        try { r = await call('POST', `/api/ledger/settlements/${encodeURIComponent(id)}/void`, { reason }); } catch (e) { onErr(e); }
        if (btn) btn.disabled = false;
        if (!r || !r.ok) {
            const msg = errOf(r, 'The settlement could not be voided.');
            if (r && r.status === 409) { toast(msg, 'warn'); st.voiding = null; loadSettlements().catch(onErr); return; }
            const e = errEl(); if (e) e.textContent = msg; else toast(msg, 'warn');
            return;
        }
        st.voiding = null; delete st.voidReason[id];
        toast('Settlement voided — its payments can be settled again.');
        loadSettlements().catch(onErr);
    }

    // ── Run 48: Periods ──
    async function loadPeriods() {
        const pd = model.periods;
        pd.error = null;
        if (section === 'periods' && !pd.data) renderSection();
        const seq = (pd.seq = (pd.seq || 0) + 1);
        const r = await call('GET', '/api/ledger/periods');
        if (seq !== pd.seq) return;
        if (!r.ok) { pd.error = errOf(r, 'Could not load the months.'); pd.data = null; } else pd.data = r.json || { months: [] };
        if (section === 'periods') renderSection();
    }
    function modalIs(kind) { const m = $('ledgerModal'); return !!(m && m.classList.contains('active') && m.dataset.ledgerModal === kind); }
    // The checklist window: its body and footer repaint together; the note the
    // operator is typing is kept across a repaint (it lives in the model).
    function paintChecklist() {
        const cl = model.cl;
        if (!cl || !modalIs('checklist')) return;
        const note = $('ledgerClNote');
        if (note) cl.ui.note = note.value;
        const shown = cl.data || { period: cl.period, label: monthLabel(cl.period) };
        $('ledgerModalTitle').textContent = `Close ${shown.label || monthLabel(cl.period)}`;
        paint($('ledgerModalBody'), checklistHtml(cl.data, cl.ui));
        paint($('ledgerModalFooter'), checklistFooterHtml(shown, cl.ui));
    }
    function paintChecklistFooter() {
        const cl = model.cl;
        if (!cl || !modalIs('checklist')) return;
        paint($('ledgerModalFooter'), checklistFooterHtml(cl.data || { period: cl.period, label: monthLabel(cl.period) }, cl.ui));
    }
    async function openChecklist(period) {
        model.cl = { period, data: null, ui: { ack: false, note: '', error: '', busy: false } };
        openModal('checklist', `Close ${monthLabel(period)}`, checklistHtml(null), '');
        paintChecklist();
        await refreshChecklist();
    }
    async function refreshChecklist() {
        const cl = model.cl;
        if (!cl) return;
        const r = await call('GET', `/api/ledger/periods/${encodeURIComponent(cl.period)}/checklist`).catch((e) => { onErr(e); return null; });
        if (model.cl !== cl) return;
        if (!r || !r.ok) { cl.ui.error = errOf(r, 'Could not check the month.'); paintChecklist(); return; }
        // A different list is a different question: the tick is taken back.
        if (!cl.data || cl.data.warnings_key !== r.json.warnings_key) cl.ui.ack = false;
        cl.data = r.json;
        cl.ui.error = '';
        paintChecklist();
    }
    async function doClose() {
        const cl = model.cl;
        if (!cl || !cl.data || cl.ui.busy) return;
        const note = $('ledgerClNote');
        if (note) cl.ui.note = note.value;
        const g = closeGate(cl.data, cl.ui);
        if (!g.ok) { cl.ui.error = g.why; paintChecklist(); return; }
        cl.ui.busy = true; cl.ui.error = '';
        paintChecklist();
        let r = null;
        try { r = await call('POST', `/api/ledger/periods/${encodeURIComponent(cl.period)}/close`, { warnings_key: cl.data.warnings_key, note: String(cl.ui.note || '').trim() }); } catch (e) { onErr(e); }
        cl.ui.busy = false;
        if (model.cl !== cl) return;
        if (!r || !r.ok) {
            const j = (r && r.json) || {};
            cl.ui.error = errOf(r, 'The month could not be closed.');
            // The server's own lists replace what is on screen (verbatim), and a
            // changed list takes the tick back — the operator reads it again.
            if (j.code === 'warnings_changed' && Array.isArray(j.warnings)) {
                cl.data = Object.assign({}, cl.data, { warnings: j.warnings, warnings_key: j.warnings_key });
                cl.ui.ack = false;
            } else if (j.code === 'blocked' && Array.isArray(j.blockers)) {
                cl.data = Object.assign({}, cl.data, { blockers: j.blockers, can_close: false });
            }
            if (modalIs('checklist')) paintChecklist(); else toast(cl.ui.error, 'warn');
            return;
        }
        model.cl = null;
        closeModal();
        // Run 49: the close issues the month's invoices in the same transaction —
        // say how many (the counts ride the closed month's row, plan §5.4 / D9).
        const invText = invoiceCountsText(invoiceCounts(r.json && r.json.period));
        toast(`${monthLabel(cl.period)} is closed.${invText ? ` ${invText}.` : ''}`);
        model.invoices.data = null;
        await loadHealth().catch(onErr);
        paint($('ledgerStateSlot'), stateLineHtml(model));
        loadPeriods().catch(onErr);
    }
    function openReopen(period) {
        const m = (((model.periods.data || {}).months) || []).find((x) => x.period === period) || { period, label: monthLabel(period) };
        const label = m.label || monthLabel(period);
        openModal('reopen', `Reopen ${label}`, reopenFormHtml(m),
            `<button type="button" class="modal-btn" data-ledger-act="modal-close">Cancel</button><button type="button" class="action-btn gdrive-btn" id="ledgerReopenBtn" data-ledger-act="reopen-go" data-period="${esc(period)}">Reopen ${esc(label)}</button>`);
    }
    async function doReopen(period, btn) {
        const reason = String(($('ledgerReopenReason') || {}).value || '');
        const errEl = $('ledgerReopenError');
        const bad = reopenReasonError(reason);
        if (bad) { if (errEl) errEl.textContent = bad; return; }
        if (btn) btn.disabled = true;
        let r = null;
        try { r = await call('POST', `/api/ledger/periods/${encodeURIComponent(period)}/reopen`, { reason: reason.trim() }); } catch (e) { onErr(e); }
        if (btn) btn.disabled = false;
        if (!r || !r.ok) { const msg = errOf(r, 'The month could not be reopened.'); if (errEl && modalIs('reopen')) errEl.textContent = msg; else toast(msg, 'warn'); return; }
        closeModal();
        toast(`${monthLabel(period)} is open again.`);
        await loadHealth().catch(onErr);
        paint($('ledgerStateSlot'), stateLineHtml(model));
        loadPeriods().catch(onErr);
    }

    // ── Run 48: manual journals ──
    async function loadTemplates() {
        const mj = model.manual;
        if (mj.templates) return true;
        const r = await call('GET', '/api/ledger/manual/templates');
        if (!r.ok) { mj.loadError = errOf(r, 'Could not load the templates.'); return false; }
        mj.templates = (r.json && r.json.templates) || [];
        mj.refused = (r.json && r.json.refused_accounts) || [];
        mj.loadError = null;
        return true;
    }
    async function ensureManualInputs() {
        await Promise.all([loadTemplates(), model.accounts ? null : loadAccounts()]);
        const mj = model.manual;
        if (mj.form && mj.templates && mj.templates.length && !tplOf(mj.templates, mj.form.tpl)) mj.form.tpl = mj.templates[0].id;
    }
    function openManualForm() {
        const mj = model.manual;
        mj.form = blankManual(mj.templates && mj.templates.length ? mj.templates[0].id : 'credit_note', model.todayYmd);
        mj.search = null;
        if (section !== 'journal') { section = 'journal'; saveSection(section); paint($('ledgerNavSlot'), navHtml(model, section)); }
        renderSection();
        ensureManualInputs().then(() => { if (section === 'journal' && mj.form) renderSection(); }).catch(onErr);
    }
    function closeManualForm() {
        model.manual.form = null; model.manual.search = null;
        renderSection();
        (model.accounts ? Promise.resolve() : loadAccounts()).then(() => loadJournal(false)).catch(onErr);
    }
    function mjTpl() { const mj = model.manual; return mj.form ? (tplOf(mj.templates, mj.form.tpl) || (mj.templates || [])[0] || null) : null; }
    // The parts of the form that change while the operator types — never the inputs.
    function refreshMjBalance() {
        const form = model.manual.form;
        const el = $('ledgerMjBalance');
        if (form && el) paint(el, balanceLineHtml(manualTotals(form, mjTpl())));
    }
    function clearMjError() {
        const form = model.manual.form;
        if (!form) return;
        if (form.error) { form.error = ''; const e = $('ledgerMjError'); if (e) e.textContent = ''; }
        // A change after the large-amount question was asked takes the question back.
        if (form.confirmLarge) { form.confirmLarge = null; form.confirmed = false; const c = $('ledgerMjConfirm'); if (c) c.remove(); }
    }
    let mjFindTimer = null;
    function paintPickerResults(key) {
        const box = document_.querySelector(`[data-mj-results="${CSS.escape(key)}"]`);
        if (box) paint(box, pickerResultsHtml(model.manual.search));
    }
    function mjFind(key, q) {
        const mj = model.manual;
        const text = String(q || '');
        const s = { key, q: text, results: null, busy: !!text.trim(), error: '' };
        mj.search = s;
        paintPickerResults(key);
        clearTimeout(mjFindTimer);
        if (!text.trim()) return;
        mjFindTimer = setTimeout(async () => {
            const r = await call('GET', '/api/customers?search=' + encodeURIComponent(text.trim())).catch((e) => { onErr(e); return null; });
            if (mj.search !== s) return;
            s.busy = false;
            if (!r || !r.ok) {
                s.error = r && r.status === 403
                    ? 'Finding a student needs access to Customers (or Payments, Subscriptions, Refunds or Appointments) — ask an administrator.'
                    : errOf(r, 'Could not search the students.');
            } else s.results = Array.isArray(r.json) ? r.json : [];
            paintPickerResults(key);
        }, 300);
    }
    function mjSetCustomer(key, cust) {
        const form = model.manual.form;
        if (!form) return;
        if (key === 'debit' || key === 'credit') form[key].customer = cust;
        else if (/^l\d+$/.test(key)) { const l = form.lines[Number(key.slice(1))]; if (l) l.customer = cust; }
        model.manual.search = null;
        clearMjError();
        renderSection();
        if (!cust) { const inp = document_.querySelector(`[data-ledger-mj-find="${CSS.escape(key)}"]`); if (inp) inp.focus(); }
    }
    // ── FX-A: "+ Another student" in the set-up wizard's step 3 ──
    let opFindTimer = null;
    function opFind(q) {
        const text = String(q || '');
        const s = { q: text, results: null, busy: !!text.trim(), error: '' };
        model.opFind = s;
        const paintFind = () => {
            const box = $('ledgerOpFindResults');
            if (box) paint(box, opFindResultsHtml(model.opFind, new Set(openingStudents(model.cutover, model.wizard).map((x) => x.id).filter(Boolean))));
        };
        paintFind();
        clearTimeout(opFindTimer);
        if (!text.trim()) return;
        opFindTimer = setTimeout(async () => {
            const r = await call('GET', '/api/customers?search=' + encodeURIComponent(text.trim())).catch((e) => { onErr(e); return null; });
            if (model.opFind !== s) return;
            s.busy = false;
            if (!r || !r.ok) s.error = errOf(r, 'Could not search the students.');
            else s.results = Array.isArray(r.json) ? r.json : [];
            paintFind();
        }, 300);
    }
    function focusOpStudent(id) {
        const row = document_.querySelector(`#ledgerOpStudents tr[data-op-student="${CSS.escape(id)}"]`);
        if (!row) return;
        row.hidden = false;   // a "Find a student" filter must not hide the row just picked
        const inp = row.querySelector('[data-ledger-op="student"]');
        if (row.scrollIntoView) row.scrollIntoView({ block: 'center' });
        if (inp) inp.focus();
    }
    function opAddStudent(cust) {
        const wiz = model.wizard;
        if (!wiz || !cust || !cust.id) return;
        const listed = openingStudents(model.cutover, wiz).some((x) => x.id === cust.id);
        if (!listed) wiz.extraStudents.push({ id: cust.id, name: cust.name || '', phone: cust.phone || '' });
        model.opFind = null;
        saveDraft();
        renderSection();
        focusOpStudent(cust.id);
    }
    function opRemoveStudent(id) {
        const wiz = model.wizard;
        if (!wiz || !id) return;
        wiz.extraStudents = (wiz.extraStudents || []).filter((x) => x.id !== id);
        delete wiz.students[id];   // a figure typed for him must not reach the body
        saveDraft();
        renderSection();
    }
    function paintRef() {
        const form = model.manual.form;
        const box = $('ledgerMjRefResults');
        if (form && box) paint(box, refResultsHtml(form));
    }
    async function mjRefFind() {
        const form = model.manual.form;
        if (!form) return;
        const q = String(form.refQuery || '').trim();
        const isLink = form.refType === 'payment_link';
        if (!q) { form.refError = isLink ? 'Type a title, a student or a phone number.' : 'Type the class number, for example #1042.'; form.refResults = null; paintRef(); return; }
        form.refBusy = true; form.refError = ''; form.refResults = null;
        paintRef();
        const url = isLink
            ? '/api/payment-links?status=paid&search=' + encodeURIComponent(q)
            : '/api/appointments?q=' + encodeURIComponent(/^\d+$/.test(q) ? `#${q}` : q);
        const r = await call('GET', url).catch((e) => { onErr(e); return null; });
        if (model.manual.form !== form) return;
        form.refBusy = false;
        if (!r || !r.ok) {
            form.refError = r && r.status === 403
                ? (isLink ? 'Finding a payment link needs access to Payments — ask an administrator.' : 'Finding a class needs access to Appointments, Payments or Refunds — ask an administrator.')
                : errOf(r, 'Could not search.');
        } else {
            const rows = Array.isArray(r.json) ? r.json : [];
            form.refResults = rows.map((x) => ({ id: x.id, label: isLink ? refLabelOfLink(x) : refLabelOfAppt(x) }));
        }
        paintRef();
    }
    async function doManualPost() {
        const mj = model.manual;
        const form = mj.form;
        const tpl = mjTpl();
        if (!form || form.busy || !tpl) return;
        const errEl = () => $('ledgerMjError');
        const bad = manualCheck(form, tpl, { accounts: model.accounts, todayYmd: model.todayYmd });
        if (bad) { form.error = bad; const e = errEl(); if (e) e.textContent = bad; return; }
        form.busy = true; form.error = '';
        const btn = $('ledgerMjPost');
        if (btn) { btn.disabled = true; btn.textContent = 'Posting…'; }
        let r = null;
        try { r = await call('POST', '/api/ledger/manual', manualBody(form, tpl, model.accounts)); } catch (e) { onErr(e); }
        form.busy = false;
        if (mj.form !== form) return;
        if (!r || !r.ok) {
            const j = (r && r.json) || {};
            if (r && r.status === 409 && j.code === 'confirm_large') {
                // the breaker's own limit, asked as a question (plan §2.6)
                form.confirmLarge = j.error || 'This entry is large. Confirm to post it.';
                renderSection();
                return;
            }
            form.confirmed = false;
            form.error = errOf(r, 'The entry could not be posted.');
            renderSection();
            return;
        }
        const entry = r.json && r.json.entry;
        mj.form = null; mj.search = null;
        toast(entry ? `Journal entry #${entry.entry_no} posted.` : 'Journal entry posted.');
        renderSection();
        (model.accounts ? Promise.resolve() : loadAccounts()).then(() => loadJournal(false)).catch(onErr);
        loadHealth().then(() => paint($('ledgerStateSlot'), stateLineHtml(model))).catch(onErr);
        if (entry && entry.id) openEntry(entry.id).catch(onErr);
    }
    // Reverse… inside the entry window (a manual entry only).
    function openReverse(id) {
        const e = model.openEntryData;
        if (!e || e.id !== id || !canReverse(e) || $('ledgerReverseBox')) return;
        const body = $('ledgerModalBody');
        if (body) body.insertAdjacentHTML('beforeend', reverseFormHtml(e, model.todayYmd));
        paint($('ledgerModalFooter'), `<button type="button" class="modal-btn" data-ledger-act="reverse-cancel">Cancel</button><button type="button" class="action-btn disconnect-btn" id="ledgerReverseBtn" data-ledger-act="reverse-go" data-id="${esc(e.id)}">Reverse the entry</button>`);
        const ta = $('ledgerReverseReason');
        if (ta) { try { ta.focus(); ta.scrollIntoView({ block: 'nearest' }); } catch (_) { /* */ } }
    }
    async function doReverse(id, btn) {
        const reason = String(($('ledgerReverseReason') || {}).value || '');
        const date = String(($('ledgerReverseDate') || {}).value || '');
        const errEl = $('ledgerReverseError');
        const bad = reverseReasonError(reason);
        if (bad) { if (errEl) errEl.textContent = bad; return; }
        if (btn) btn.disabled = true;
        let r = null;
        try { r = await call('POST', `/api/ledger/journal/${encodeURIComponent(id)}/reverse`, date ? { reason: reason.trim(), date } : { reason: reason.trim() }); } catch (e) { onErr(e); }
        if (btn) btn.disabled = false;
        if (!r || !r.ok) { const msg = errOf(r, 'The entry could not be reversed.'); const el = $('ledgerReverseError'); if (el) el.textContent = msg; else toast(msg, 'warn'); return; }
        const rev = r.json && r.json.entry;
        const orig = model.openEntryData;
        toast(rev ? `Entry #${orig ? orig.entry_no : ''} reversed by entry #${rev.entry_no}.` : 'Entry reversed.');
        if (section === 'journal' && !model.manual.form) loadJournal(false).catch(onErr);
        if (rev && rev.id) openEntry(rev.id).catch(onErr); else closeModal();
    }

    // ── Run 48: the audit log ──
    function renderAuditResults() {
        const box = $('ledgerAuditResults');
        if (box && section === 'audit') paint(box, auditResultsHtml(model)); else if (section === 'audit') renderSection();
    }
    async function loadAuditBundles() {
        const a = model.audit;
        if (a.bundleNames) return;
        a.bundleNames = {};
        // Best effort: a bundle rate names its bundle by id; an account without
        // Subscriptions / Payments reads "a bundle" instead.
        const r = await call('GET', '/api/bundles').catch(() => null);
        if (r && r.ok && Array.isArray(r.json)) r.json.forEach((b) => { a.bundleNames[b.id] = b.name; });
    }
    async function loadAudit(more) {
        const a = model.audit;
        if (more) a.loadingMore = true; else { a.loaded = false; a.error = null; }
        if (section === 'audit' && !$('ledgerAuditResults')) renderSection(); else renderAuditResults();
        const seq = (a.seq = (a.seq || 0) + 1);
        const [r] = await Promise.all([
            call('GET', auditQuery(a.filters, more ? a.next_cursor : null)),
            more ? null : loadAuditBundles().catch(() => null),
            more || model.manual.templates ? null : loadTemplates().catch(() => null),
        ]);
        if (seq !== a.seq) return;
        a.loadingMore = false;
        if (!r.ok) { a.error = errOf(r, 'Could not load the audit log.'); a.loaded = true; renderAuditResults(); return; }
        const list = (r.json && r.json.rows) || [];
        a.rows = more ? a.rows.concat(list) : list;
        a.next_cursor = (r.json && r.json.next_cursor) || null;
        const hadActions = (a.actions || []).length;
        if (Array.isArray(r.json && r.json.actions)) a.actions = r.json.actions;
        a.loaded = true;
        // The action filter's options arrive with the first page — paint the bar once.
        if (!hadActions && a.actions.length && section === 'audit') renderSection(); else renderAuditResults();
    }
    function setAuditFilter(patch) {
        const f = model.audit.filters;
        Object.keys(patch).forEach((k) => { f[k] = patch[k]; });
        if (section !== 'audit') { section = 'audit'; saveSection(section); paint($('ledgerNavSlot'), navHtml(model, section)); }
        renderSection();
        loadAudit(false).catch(onErr);
    }

    // ── Run 49: the students' monthly invoices ──
    function renderInvoiceResults() {
        const box = $('ledgerInvoiceResults');
        if (box && section === 'invoices') paint(box, invoiceResultsHtml(model)); else if (section === 'invoices') renderSection();
    }
    async function loadInvoices() {
        const iv = model.invoices;
        iv.error = null; iv.data = null;
        if (section === 'invoices') renderSection();
        const seq = (iv.seq = (iv.seq || 0) + 1);
        // The month picker is built from Periods' own list of months — read it
        // once (a close re-reads it). Before the months are known the page shows
        // its loading state, never a provisional "All months".
        if (!model.periods.data) {
            const pr = await call('GET', '/api/ledger/periods');
            if (pr.ok && pr.json && !model.periods.data) model.periods.data = pr.json;
        }
        if (seq !== iv.seq) return;
        if (iv.period === null) iv.period = defaultInvoiceMonth(model.periods.data);
        const r = await call('GET', '/api/invoices' + (iv.period ? `?period=${encodeURIComponent(iv.period)}` : ''));
        if (seq !== iv.seq) return;   // a newer month pick won
        if (!r.ok) iv.error = errOf(r, 'Could not load the invoices.');
        else iv.data = r.json || { invoices: [] };
        if (section === 'invoices') renderSection();
    }
    async function openInvoice(id) {
        if (!id) return;
        const seq = (model.invoiceSeq = (model.invoiceSeq || 0) + 1);
        openModal('invoice', 'Invoice', loadingHtml('Loading the invoice…'));
        const r = await call('GET', `/api/invoices/${encodeURIComponent(id)}`).catch((e) => { onErr(e); return null; });
        if (seq !== model.invoiceSeq || !modalIs('invoice') || !r) return;   // closed, or another opened since
        if (!r.ok || !r.json || !r.json.invoice) {
            paint($('ledgerModalBody'), `<p class="ledger-error">${esc(errOf(r, 'This invoice could not be found.'))}</p>`);
            return;
        }
        const inv = r.json.invoice;
        $('ledgerModalTitle').textContent = `Invoice ${inv.number || ''}`.trim();
        paint($('ledgerModalBody'), invoiceHtml(r.json));
    }

    // `fresh`: show() has just read health itself, so the Health section does not read it twice.
    function loadSection(fresh) {
        if (!model.health) return;
        if (section === 'setup') { Promise.all([loadCutover(), model.accounts ? null : loadAccounts()]).then(() => { if (section === 'setup') renderSection(); }).catch(onErr); }
        else if (section === 'journal' && model.manual.form) { ensureManualInputs().then(() => { if (section === 'journal' && model.manual.form) renderSection(); }).catch(onErr); }
        else if (section === 'journal') { (model.accounts ? Promise.resolve() : loadAccounts()).then(() => loadJournal(false)).catch(onErr); }
        else if (section === 'periods') loadPeriods().catch(onErr);
        else if (section === 'audit') loadAudit(false).catch(onErr);
        else if (section === 'invoices') loadInvoices().catch(onErr);
        else if (section === 'trial') loadTrial().catch(onErr);
        else if (section === 'accounts') { if (model.chart.statement) loadStatement().catch(onErr); else loadAccounts().then((ch) => { if (ch && section === 'accounts' && !model.chart.statement) renderSection(); }).catch(onErr); }
        else if (section === 'held') loadHeld().catch(onErr);
        else if (section === 'settlements') { if (!model.settle.form) loadSettlements().catch(onErr); }
        // Health: show() has just read both (fresh); otherwise read health AND the
        // set-up record behind ONE loading state and paint once — a second paint
        // after the first would detach the Sync / Reset button a quick operator is
        // pressing (the lost-click class this file already met).
        else if (section === 'health' && !fresh) {
            model.healthBusy = true; renderSection();
            Promise.all([loadHealth(), loadSetupInfo()]).catch(onErr).then(() => { model.healthBusy = false; if (section === 'health') render(); });
        }
    }
    // GET /cutover once the books are set up = the set-up's record (who, when, the
    // accepted review) and whether Reset is still possible (E2: can_reset / reason).
    async function loadSetupInfo() {
        if (!isSetUp(model)) { const ch = !!model.setupInfo; model.setupInfo = null; return ch; }
        const r = await call('GET', '/api/ledger/cutover');
        const next = r.ok && r.json && r.json.state === 'set_up' ? r.json : null;
        const ch = JSON.stringify(next) !== JSON.stringify(model.setupInfo || null);
        model.setupInfo = next;
        return ch;
    }
    function onErr(err) { if (err && err.message !== 'unauthorized') toast('Could not reach the server.', 'warn'); }

    async function show() {
        shown = true;
        if (!frame()) return;
        model.todayYmd = orgYmd(new Date());
        const first = !model.health;
        render();
        let changed = false;
        try {
            await loadMe();
            changed = await loadHealth();
            // the set-up record Health shows (who/when, can_reset) — read before the
            // paint so the Health section never repaints under the operator
            if (await loadSetupInfo()) changed = true;
        } catch (err) { onErr(err); }
        if (changed || first) render();
        loadSection(true);
        consumePending();
    }
    function goSection(s) {
        section = s; saveSection(s);
        if (s === 'health' && isSetUp(model)) model.healthBusy = true;   // no stale Health paint first
        paint($('ledgerNavSlot'), navHtml(model, section));
        renderSection();
        loadSection();
    }

    // ── the modal (one overlay, appended LAST in <body>) ──
    function modal() {
        let m = $('ledgerModal');
        if (m) return m;
        m = document_.createElement('div');
        m.className = 'modal-overlay ledger-modal';
        m.id = 'ledgerModal';
        m.setAttribute('role', 'dialog');
        m.setAttribute('aria-modal', 'true');
        m.innerHTML = `<div class="modal-content detail-modal-content ledger-modal-content">
            <div class="detail-header"><h2 class="modal-title" id="ledgerModalTitle"></h2>
                <button type="button" class="modal-close" id="ledgerModalClose" aria-label="Close"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg></button></div>
            <div class="detail-body" id="ledgerModalBody"></div>
            <div class="detail-footer" id="ledgerModalFooter"></div></div>`;
        document_.body.appendChild(m);
        m.addEventListener('click', (ev) => { if (ev.target === m) closeModal(); });
        $('ledgerModalClose').addEventListener('click', closeModal);
        m.addEventListener('click', onClick);
        // Run 48: the checklist's tick and note live in the window.
        m.addEventListener('change', onModalInput);
        m.addEventListener('input', onModalInput);
        return m;
    }
    function onModalInput(ev) {
        const t = ev.target;
        if (!t) return;
        // typing a reason takes back the "needs a reason" line under it
        if (t.id === 'ledgerReverseReason' || t.id === 'ledgerReopenReason') {
            const e = $(t.id === 'ledgerReverseReason' ? 'ledgerReverseError' : 'ledgerReopenError');
            if (e && e.textContent) e.textContent = '';
            return;
        }
        const cl = model.cl;
        if (!cl) return;
        if (t.hasAttribute('data-ledger-cl-ack')) {
            cl.ui.ack = !!t.checked;
            if (cl.ui.error) { cl.ui.error = ''; const e = $('ledgerClError'); if (e) e.textContent = ''; }
            paintChecklistFooter();
        } else if (t.hasAttribute('data-ledger-cl-note')) cl.ui.note = t.value;
    }
    function openModal(kind, title, bodyHtml, footerHtml) {
        const m = modal();
        m.dataset.ledgerModal = kind;
        $('ledgerModalTitle').textContent = title;
        paint($('ledgerModalBody'), bodyHtml);
        paint($('ledgerModalFooter'), footerHtml || '<span></span><button type="button" class="modal-btn" data-ledger-act="modal-close">Close</button>');
        m.classList.add('active');
        const first = m.querySelector('input, select, textarea');
        if (first) setTimeout(() => { try { first.focus(); } catch (_) { /* */ } }, 30);
    }
    function closeModal() {
        const m = $('ledgerModal');
        if (m) { m.classList.remove('active'); delete m.dataset.ledgerModal; }
        model.cl = null;
        model.openEntryData = null;
    }
    function modalOpen() { const m = $('ledgerModal'); return !!(m && m.classList.contains('active')); }

    async function openEntry(id) {
        if (!id) return;
        openModal('entry', 'Journal entry', loadingHtml('Loading the entry…'));
        const r = await call('GET', `/api/ledger/journal/${encodeURIComponent(id)}`).catch((e) => { onErr(e); return null; });
        if (!r) return;
        if (!r.ok || !r.json || !r.json.entry) {
            paint($('ledgerModalBody'), `<p class="ledger-error">${esc(errOf(r, 'This entry could not be found.'))}</p>`);
            return;
        }
        const e = r.json.entry;
        // Run 48: a hand-made entry names its template — read the served list once.
        if (e.kind === 'manual' && !model.manual.templates) await loadTemplates().catch(() => false);
        model.openEntryData = e;
        $('ledgerModalTitle').textContent = `Journal entry #${e.entry_no}`;
        paint($('ledgerModalBody'), entryHtml(e, { templates: model.manual.templates || [] }));
        paint($('ledgerModalFooter'), entryFooterHtml(e));
    }
    // Run 48: Reverse… sits beside Copy link on an entry made by hand.
    function entryFooterHtml(e) {
        return `<button type="button" class="action-btn" data-ledger-act="entry-copy" data-id="${esc(e.id)}">Copy link</button>${canReverse(e)
            ? `<button type="button" class="action-btn" data-ledger-act="reverse-open" data-id="${esc(e.id)}">Reverse…</button>` : ''}<button type="button" class="modal-btn" data-ledger-act="modal-close">Close</button>`;
    }

    // ── actions ──
    function setJournalFilter(k, v, name) {
        const f = model.journal.filters;
        f[k] = v || '';
        if (k === 'customer') f.customerName = name || '';
        if (k === 'teacher') f.teacherName = name || '';
        if (section !== 'journal') { section = 'journal'; saveSection(section); paint($('ledgerNavSlot'), navHtml(model, section)); }
        renderSection();   // the filter bar shows the new value / chip
        (model.accounts ? Promise.resolve() : loadAccounts()).then(() => loadJournal(false)).catch(onErr);
    }
    async function doSync(body) {
        model.syncBusy = true; renderSection();
        let r = null;
        try { r = await call('POST', '/api/ledger/sync', body || {}); } catch (e) { onErr(e); }
        model.syncBusy = false;
        if (r && r.ok) {
            model.breakerNote = '';
            await loadHealth().catch(onErr);
            render();
            const out = $('ledgerSyncResult');
            if (out) {
                const j = r.json || {};
                out.hidden = false;
                const stuck = Array.isArray(j.stuck_events) ? j.stuck_events.length : 0;
                out.textContent = j.breaker ? 'The sync was paused by the safety limit — nothing was posted. Review it below.'
                    : `Synced: ${Number(j.posted) || 0} posted · drift ${fmtKwd(j.drift_kwd)} KWD`
                        + (Number(j.pending_events) > 0 ? ` · ${Number(j.pending_events)} still waiting` : '')
                        + (stuck ? ` · ${stuck} could not be posted (see below)` : '') + '.';
            }
        } else {
            renderSection();
            const msg = errOf(r, 'The sync failed.');
            const be = $('ledgerBreakerError');
            if (body && body.confirm_breaker && be) be.textContent = msg; else toast(msg, 'warn');
        }
    }
    async function doPost() {
        const btn = $('ledgerPostBtn');
        const errEl = $('ledgerPostError');
        const g = postGate(model.cutover, model.wizard);
        if (!g.ok) { if (errEl) errEl.textContent = g.problems[0]; return; }
        if (btn) { btn.disabled = true; btn.dataset.busy = '1'; btn.textContent = 'Setting up…'; }
        if (errEl) errEl.textContent = '';
        let r = null;
        try { r = await call('POST', '/api/ledger/cutover', cutoverBody(model.cutover, model.wizard)); } catch (e) { onErr(e); }
        if (btn) { delete btn.dataset.busy; btn.textContent = 'Set up the books'; }
        if (!r || !r.ok) {
            const msg = errOf(r, 'The books could not be set up.');
            if (r && r.status === 400 && r.json && Array.isArray(r.json.undecided) && r.json.undecided.length) {
                // the history changed under the page (a new review item): re-read it
                // and point at what is still undecided — the draft keeps the rest
                saveDraft();
                await loadCutover().catch(onErr);
                model.undecided = new Set(r.json.undecided);
                renderSection();
            } else if (r && r.status === 409 && /already set up/i.test(msg)) {
                // someone else posted first: show the live books, not a dead wizard
                clearDraft();
                model.wizard = null; model.cutover = null;
                await loadHealth().catch(onErr);
                section = null; render(); loadSection();
                toast(msg, 'warn');
                return;
            }
            // re-read: the page may have been re-rendered while the request ran
            const el = $('ledgerPostError');
            if (el) el.textContent = msg; else toast(msg, 'warn');
            refreshWizard();
            return;
        }
        clearDraft();
        const j = r.json || {};
        model.wizard = null; model.cutover = null;
        if (j.health) model.health = j.health; else await loadHealth().catch(onErr);
        section = 'journal'; saveSection(section);
        render();
        loadSection();
        openModal('posted', 'The books are set up', `<div class="ledger-form"><p class="ledger-ok">✓ The opening entry is #${esc(j.entry_no)}.</p>
            <ul class="ledger-list"><li>${esc(Number(j.baseline_rows) || 0)} history rows carried into the opening balances.</li>
            <li>${esc(Number(j.first_pass_posted) || 0)} entries posted since the start date.</li>
            ${Array.isArray(j.stuck) && j.stuck.length ? `<li class="ledger-bad">${j.stuck.length} event${j.stuck.length === 1 ? '' : 's'} could not be posted — see Health.</li>` : ''}</ul></div>`,
        `${j.opening_entry_id ? `<button type="button" class="action-btn" data-ledger-entry="${esc(j.opening_entry_id)}">Open the opening entry</button>` : '<span></span>'}<button type="button" class="modal-btn" data-ledger-act="modal-close">Close</button>`);
    }
    async function doReset() {
        const reason = String(($('ledgerResetReason') || {}).value || '').trim();
        const confirmTxt = String(($('ledgerResetConfirm') || {}).value || '').trim();
        const errEl = $('ledgerResetError');
        if (!reason) { errEl.textContent = 'Give a reason for the reset.'; return; }
        if (confirmTxt !== CONFIRM_RESET) { errEl.textContent = `Type ${CONFIRM_RESET} to confirm.`; return; }
        const btn = document_.querySelector('[data-ledger-act="reset-go"]');
        if (btn) btn.disabled = true;
        let r = null;
        try { r = await call('POST', '/api/ledger/cutover/reset', { confirm: CONFIRM_RESET, reason }); } catch (e) { onErr(e); }
        if (btn) btn.disabled = false;
        if (!r || !r.ok) { errEl.textContent = errOf(r, 'The books could not be reset.'); return; }
        closeModal();
        model.cutover = null; model.wizard = null; model.journal = { filters: {}, entries: [], next_cursor: null, loaded: false };
        model.trial = { date: '' }; model.held = { filter: 'open', notes: {} }; model.chart = {}; model.setupInfo = null;
        model.periods = { data: null, error: null }; model.manual.form = null; model.manual.search = null;
        model.invoices = { period: null, search: '', data: null, error: null };
        await loadHealth().catch(onErr);
        section = null; render(); loadSection();
        toast('The books are reset — they are “not set up” again.');
    }
    async function saveAccount(code) {
        const errEl = $('ledgerAcctError');
        const nameEn = String(($('ledgerAcctNameEn') || {}).value || '').trim();
        const nameAr = String(($('ledgerAcctNameAr') || {}).value || '').trim();
        if (!nameEn) { errEl.textContent = 'Give the account an English name.'; return; }
        let r = null;
        try {
            if (code) r = await call('PATCH', `/api/ledger/accounts/${encodeURIComponent(code)}`, { name_en: nameEn, name_ar: nameAr });
            else {
                const newCode = String(($('ledgerAcctCode') || {}).value || '').trim();
                if (!/^\d{3,10}$/.test(newCode)) { errEl.textContent = 'The code is digits only, for example 1021.'; return; }
                r = await call('POST', '/api/ledger/accounts', { code: newCode, name_en: nameEn, name_ar: nameAr, type: ($('ledgerAcctType') || {}).value });
            }
        } catch (e) { onErr(e); return; }
        if (!r.ok) { errEl.textContent = errOf(r, 'The account could not be saved.'); return; }
        closeModal();
        await loadAccounts().catch(onErr);
        renderSection();
        toast(code ? 'Account renamed.' : 'Account added.');
    }
    async function toggleAccount(code) {
        const acc = model.accountsByCode[code];
        if (!acc || acc.system) return;
        const to = acc.active === false;
        if (!to && !window_.confirm(`Deactivate ${acc.code} · ${acc.name_en}? It stays in the books with its history; it just cannot be picked for new figures.`)) return;
        let r = null;
        try { r = await call('PATCH', `/api/ledger/accounts/${encodeURIComponent(code)}`, { active: to }); } catch (e) { onErr(e); return; }
        if (!r.ok) { toast(errOf(r, 'The account could not be changed.'), 'warn'); return; }
        await loadAccounts().catch(onErr);
        renderSection();
    }
    async function decideHeld(id, decision) {
        const note = String((model.held.notes || {})[id] || '').trim();
        let r = null;
        try { r = await call('POST', `/api/ledger/held/${encodeURIComponent(id)}/decide`, { decision, note }); } catch (e) { onErr(e); return; }
        model.held.confirming = null;
        if (!r.ok) {
            // Re-read first: on a 409 someone else decided it, and under "To decide"
            // the card is now GONE — so the sentence goes where it will be seen (its
            // card if it is still on screen, else a toast), never into a node the
            // re-render just detached.
            const msg = errOf(r, 'The decision could not be saved.');
            // re-read the count too: on a 409 someone else changed what is left to
            // decide, and the nav's "Held (n)" and the status line must follow
            await Promise.all([loadHeld(), loadHealth()]).catch(onErr);
            paint($('ledgerStateSlot'), stateLineHtml(model));
            paint($('ledgerNavSlot'), navHtml(model, section));
            const el = document_.querySelector(`[data-ledger-held-error="${CSS.escape(id)}"]`);
            if (el) el.textContent = msg; else toast(msg, 'warn');
            return;
        }
        await Promise.all([loadHeld(), loadHealth()]).catch(onErr);
        paint($('ledgerStateSlot'), stateLineHtml(model));
        paint($('ledgerNavSlot'), navHtml(model, section));
        toast(`Decided: ${HELD_DECISION[decision]}.`);
    }

    function onClick(ev) {
        // A real link (a class "#1042", a review item's "Open …") opens in its own
        // tab and must not ALSO trigger the row it sits in.
        if (ev.target.closest('a[href]')) return;
        const t = ev.target.closest('[data-ledger-sec], [data-ledger-act], [data-ledger-entry], [data-ledger-acct], [data-ledger-filter], [data-ledger-clear], [data-ledger-st-clear], [data-ledger-event], [data-ledger-go], [data-ledger-goacct], [data-ledger-afilter], [data-ledger-aclear], [data-ledger-invoice]');
        if (!t) return;
        if (t.dataset.ledgerSec) { if (t.closest('#ledgerModal')) closeModal(); goSection(t.dataset.ledgerSec); return; }
        // Run 48: a checklist item that lives in the ledger itself (Held, Health,
        // an account's statement) — the window closes and the section opens.
        if (t.dataset.ledgerGo) { closeModal(); goSection(t.dataset.ledgerGo); return; }
        if (t.dataset.ledgerGoacct) { closeModal(); model.chart.statement = { code: t.dataset.ledgerGoacct }; goSection('accounts'); return; }
        // Run 48: the audit log's person / subject chips filter the log.
        if (t.dataset.ledgerAfilter) {
            if (t.dataset.ledgerAfilter === 'actor') setAuditFilter({ actor: t.dataset.id, actorName: t.dataset.name || '' });
            else setAuditFilter({ subject_type: t.dataset.type, subject_id: t.dataset.id, subjectName: t.dataset.name || '' });
            return;
        }
        if (t.dataset.ledgerAclear) {
            if (t.dataset.ledgerAclear === 'actor') setAuditFilter({ actor: '', actorName: '' });
            else setAuditFilter({ subject_type: '', subject_id: '', subjectName: '' });
            return;
        }
        if (t.dataset.ledgerFilter) {
            ev.stopPropagation();
            closeModal();
            if (section === 'accounts' && model.chart.statement && !t.closest('#ledgerModal')) {
                const st = model.chart.statement;
                st[t.dataset.ledgerFilter] = t.dataset.id;
                st[t.dataset.ledgerFilter + 'Name'] = t.dataset.name;
                loadStatement().catch(onErr);
            } else setJournalFilter(t.dataset.ledgerFilter, t.dataset.id, t.dataset.name);
            return;
        }
        if (t.dataset.ledgerEvent) { closeModal(); setJournalFilter('event_key', t.dataset.ledgerEvent); return; }
        if (t.dataset.ledgerClear) { setJournalFilter(t.dataset.ledgerClear, ''); return; }
        if (t.dataset.ledgerStClear) {
            const st = model.chart.statement; if (!st) return;
            st[t.dataset.ledgerStClear] = ''; loadStatement().catch(onErr); return;
        }
        const act = t.dataset.ledgerAct;
        if (act) { handleAct(act, t, ev); return; }
        if (t.dataset.ledgerEntry) { openEntry(t.dataset.ledgerEntry).catch(onErr); return; }
        if (t.dataset.ledgerInvoice) { openInvoice(t.dataset.ledgerInvoice).catch(onErr); return; }
        if (t.dataset.ledgerAcct) {
            if (section === 'trial') {
                model.chart.statement = { code: t.dataset.ledgerAcct, to: model.trial.date || '' };
                goSection('accounts');
            } else if (section === 'accounts' && isSetUp(model)) {
                model.chart.statement = { code: t.dataset.ledgerAcct };
                renderSection(); loadStatement().catch(onErr);
            }
        }
    }
    function handleAct(act, t, ev) {
        const wiz = model.wizard;
        switch (act) {
            case 'modal-close': closeModal(); break;
            case 'journal-more': loadJournal(true).catch(onErr); break;
            case 'sync': doSync({}); break;
            case 'breaker-continue': {
                const note = String(model.breakerNote || '').trim();
                const be = $('ledgerBreakerError');
                if (!note) { if (be) be.textContent = 'Say what you checked before continuing.'; return; }
                doSync({ confirm_breaker: true, note });
                break;
            }
            case 'statement-back': model.chart.statement = null; renderSection(); loadAccounts().then((ch) => { if (ch && section === 'accounts' && !model.chart.statement) renderSection(); }).catch(onErr); break;
            case 'acct-add':
                openModal('account', 'Add an account', accountFormHtml(null),
                    '<button type="button" class="modal-btn" data-ledger-act="modal-close">Cancel</button><button type="button" class="action-btn gdrive-btn" data-ledger-act="acct-save">Add account</button>');
                break;
            case 'acct-rename': {
                ev.stopPropagation();
                const acc = model.accountsByCode[t.dataset.code];
                if (!acc) return;
                openModal('rename', `Rename ${acc.code}`, accountFormHtml(acc),
                    `<button type="button" class="modal-btn" data-ledger-act="modal-close">Cancel</button><button type="button" class="action-btn gdrive-btn" data-ledger-act="acct-save" data-code="${esc(acc.code)}">Save</button>`);
                break;
            }
            case 'acct-toggle': ev.stopPropagation(); toggleAccount(t.dataset.code); break;
            case 'acct-save': saveAccount(t.dataset.code || null); break;
            case 'entry-copy': {
                const url = `${window_.location.origin}/?journal=${encodeURIComponent(t.dataset.id)}`;
                const done = () => toast('Link copied.');
                if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(done, () => toast(url));
                else toast(url);
                break;
            }
            case 'reset-open':
                openModal('reset', 'Reset the books', resetFormHtml(),
                    '<button type="button" class="modal-btn" data-ledger-act="modal-close">Cancel</button><button type="button" class="action-btn disconnect-btn" data-ledger-act="reset-go">Reset the books</button>');
                break;
            case 'reset-go': doReset(); break;
            case 'held-decide': model.held.confirming = { id: t.dataset.id, decision: t.dataset.decision }; renderSection(); break;
            case 'held-cancel': model.held.confirming = null; renderSection(); break;
            case 'held-confirm': if (model.held.confirming) decideHeld(model.held.confirming.id, model.held.confirming.decision); break;
            case 'rv-accept': {
                if (!wiz) return;
                const id = t.dataset.id;
                const r = wiz.review[id] = wiz.review[id] || {};
                if (!String(r.note || '').trim()) {
                    const e = document_.querySelector(`[data-ledger-rv-error="${CSS.escape(id)}"]`);
                    if (e) e.textContent = 'Give a reason first.';
                    return;
                }
                r.accepted = true; saveDraft(); renderSection(); break;
            }
            case 'rv-undo': if (wiz && wiz.review[t.dataset.id]) { wiz.review[t.dataset.id].accepted = false; saveDraft(); renderSection(); } break;
            case 'rv-same-reason': {
                if (!wiz) return;
                const items = (model.cutover.review || []).filter((i) => i.kind === t.dataset.kind && isBlocking(i));
                const first = items.map((i) => String((wiz.review[i.id] || {}).note || '').trim()).find(Boolean);
                if (!first) { toast('Type a reason on one of them first.', 'warn'); return; }
                items.forEach((i) => { const r = wiz.review[i.id] = wiz.review[i.id] || {}; if (!String(r.note || '').trim()) r.note = first; });
                saveDraft(); renderSection(); break;
            }
            case 'kind-accept': {
                if (!wiz) return;
                const k = wiz.kinds[t.dataset.kind] = wiz.kinds[t.dataset.kind] || {};
                if (!String(k.note || '').trim()) { toast('Type the reason first.', 'warn'); return; }
                k.accepted = true; model.openKinds[t.dataset.kind] = true; saveDraft(); renderSection();
                break;
            }
            case 'kind-undo': if (wiz && wiz.kinds[t.dataset.kind]) { wiz.kinds[t.dataset.kind].accepted = false; model.openKinds[t.dataset.kind] = true; saveDraft(); renderSection(); } break;
            case 'op-student-add': opAddStudent({ id: t.dataset.id, name: t.dataset.name || '', phone: t.dataset.phone || '' }); break;
            case 'op-student-remove': opRemoveStudent(t.dataset.id); break;
            case 'post': doPost(); break;
            // ── Settlements (Run 47) ──
            case 'settle-new': openSettleForm(); break;
            case 'settle-back': model.settle.form = null; renderSection(); loadSettlements().catch(onErr); break;
            case 'settle-all': case 'settle-none': {
                const form = model.settle.form;
                if (!form || !form.items) return;
                form.selected = {};
                if (act === 'settle-all') form.items.forEach((it) => { form.selected[settleKey(it)] = true; });
                paintSettleCands();
                break;
            }
            case 'settle-save': doSettleSave(false); break;
            case 'settle-confirm-yes': doSettleSave(true); break;
            case 'settle-confirm-no': {
                const form = model.settle.form;
                if (form) form.confirming = false;
                paint($('ledgerSettleConfirm'), '');
                const net = document_.querySelector('[data-ledger-sf="net"]'); if (net) net.focus();
                break;
            }
            case 'settle-toggle': {
                const st = model.settle;
                st.expanded[t.dataset.id] = !st.expanded[t.dataset.id];
                renderSection();
                break;
            }
            case 'settle-void-open': {
                ev.stopPropagation();
                model.settle.voiding = t.dataset.id;
                renderSection();
                const inp = document_.querySelector(`[data-ledger-svoid="${CSS.escape(t.dataset.id)}"]`); if (inp) inp.focus();
                break;
            }
            case 'settle-void-cancel': model.settle.voiding = null; renderSection(); break;
            case 'settle-void-go': doSettleVoid(t.dataset.id, t); break;
            // ── Run 48: Periods ──
            case 'period-close': openChecklist(t.dataset.period).catch(onErr); break;
            case 'cl-refresh': if (model.cl) { model.cl.ui.error = ''; refreshChecklist().catch(onErr); } break;
            case 'cl-close': doClose().catch(onErr); break;
            case 'period-reopen': openReopen(t.dataset.period); break;
            case 'reopen-go': doReopen(t.dataset.period, t).catch(onErr); break;
            // ── Run 48: manual journals ──
            case 'manual-new': openManualForm(); break;
            case 'manual-back': closeManualForm(); break;
            case 'mj-add-line': {
                const form = model.manual.form;
                if (!form || form.lines.length >= MJ_MAX_LINES) return;
                form.lines.push(blankMjLine()); clearMjError(); renderSection();
                break;
            }
            case 'mj-remove-line': {
                const form = model.manual.form;
                if (!form || form.lines.length <= 2) return;
                form.lines.splice(Number(t.dataset.i), 1); model.manual.search = null; clearMjError(); renderSection();
                break;
            }
            case 'mj-pick': mjSetCustomer(t.dataset.key, { id: t.dataset.id, name: t.dataset.name || '', phone: t.dataset.phone || '' }); break;
            case 'mj-unpick': mjSetCustomer(t.dataset.key, null); break;
            case 'mj-ref-find': mjRefFind().catch(onErr); break;
            case 'mj-ref-pick': {
                const form = model.manual.form;
                if (!form) return;
                form.ref = { type: form.refType === 'payment_link' ? 'payment_link' : 'appointment', id: t.dataset.id, label: t.dataset.label || '' };
                form.refResults = null; clearMjError(); renderSection();
                break;
            }
            case 'mj-unref': { const form = model.manual.form; if (form) { form.ref = null; renderSection(); } break; }
            case 'mj-post': doManualPost().catch(onErr); break;
            case 'mj-confirm-yes': { const form = model.manual.form; if (form) { form.confirmed = true; doManualPost().catch(onErr); } break; }
            case 'mj-confirm-no': { const form = model.manual.form; if (form) { form.confirmLarge = null; form.confirmed = false; renderSection(); } break; }
            case 'reverse-open': openReverse(t.dataset.id); break;
            case 'reverse-cancel': {
                const box = $('ledgerReverseBox'); if (box) box.remove();
                if (model.openEntryData) paint($('ledgerModalFooter'), entryFooterHtml(model.openEntryData));
                break;
            }
            case 'reverse-go': doReverse(t.dataset.id, t).catch(onErr); break;
            // ── Run 48: the audit log ──
            case 'audit-more': loadAudit(true).catch(onErr); break;
            // ── Run 49: invoices ──
            case 'invoices-month': {
                const iv = model.invoices;
                iv.period = MONTH_RE.test(t.dataset.period || '') ? t.dataset.period : ''; iv.search = '';
                goSection('invoices');
                break;
            }
            case 'invoice-open': openInvoice(t.dataset.id).catch(onErr); break;
            default: break;
        }
    }
    // Run 48: the journal-entry form. Typing updates the model (and the balance
    // line) without repainting the inputs; a change of STRUCTURE (the template,
    // an account whose line then needs a student) repaints the form.
    function onManualInput(t, ev) {
        const form = model.manual.form;
        if (!form) return;
        const blankSide = () => ({ account: '', customer: null, category: '' });
        if (t.hasAttribute('data-ledger-mj-ref')) { form.refQuery = t.value; if (form.refError) { form.refError = ''; paintRef(); } return; }
        if (t.dataset.ledgerMjFind !== undefined) { if (ev.type === 'input') mjFind(t.dataset.ledgerMjFind, t.value); return; }
        if (t.dataset.ledgerMjLine !== undefined) {
            const l = form.lines[Number(t.dataset.ledgerMjLine)];
            if (!l) return;
            const f = t.dataset.f;
            if (f === 'account') {
                if (ev.type !== 'change' || l.account === t.value) return;
                l.account = t.value; l.customer = null; l.category = '';
                model.manual.search = null; clearMjError(); renderSection();
                return;
            }
            l[f] = t.value;
            clearMjError();
            if (f === 'debit' || f === 'credit') refreshMjBalance();
            return;
        }
        const k = t.dataset.ledgerMj;
        if (k === 'tpl') {
            if (ev.type !== 'change' || !t.checked || form.tpl === t.value) return;
            form.tpl = t.value; form.debit = blankSide(); form.credit = blankSide();
            form.ref = null; form.refResults = null; form.refError = '';
            model.manual.search = null; clearMjError(); renderSection();
            return;
        }
        if (k === 'refType') {
            if (ev.type !== 'change' || !t.checked || form.refType === t.value) return;
            form.refType = t.value; form.refResults = null; form.refError = ''; form.refQuery = '';
            renderSection();
            return;
        }
        if (k === 'debit-account' || k === 'credit-account') {
            if (ev.type !== 'change') return;
            const side = k.split('-')[0];
            if (form[side].account === t.value) return;
            form[side] = Object.assign(blankSide(), { account: t.value });
            model.manual.search = null; clearMjError(); renderSection();
            return;
        }
        if (k === 'debit-category' || k === 'credit-category') { form[k.split('-')[0]].category = t.value; return; }
        if (['date', 'description', 'reason', 'relates', 'amount'].includes(k)) {
            form[k] = t.value;
            clearMjError();
            if (k === 'amount') refreshMjBalance();
            if (k === 'date') { const rel = document_.querySelector('[data-ledger-mj="relates"]'); if (rel) rel.max = String(t.value || '').slice(0, 7); }
        }
    }
    let jfTimer = null;
    function onInput(ev) {
        const t = ev.target;
        const wiz = model.wizard;
        if (t.dataset.ledgerJf) {
            const k = t.dataset.ledgerJf;
            const apply = () => {
                clearTimeout(jfTimer);
                const v = t.value.trim();
                if ((model.journal.filters[k] || '') === v) return;
                model.journal.filters[k] = v;
                loadJournal(false).catch(onErr);
            };
            if (k === 'event_key' && ev.type === 'input') { clearTimeout(jfTimer); jfTimer = setTimeout(apply, 400); }
            else if (ev.type === 'change') apply();
            return;
        }
        if (t.dataset.ledgerTb !== undefined && ev.type === 'change') { model.trial.date = t.value; loadTrial().catch(onErr); return; }
        if (t.dataset.ledgerSt && ev.type === 'change') { const st = model.chart.statement; if (st) { st[t.dataset.ledgerSt] = t.value; loadStatement().catch(onErr); } return; }
        if (t.hasAttribute('data-ledger-held-filter') && ev.type === 'change') { model.held.filter = t.value; renderSection(); return; }
        if (t.dataset.ledgerHeldNote !== undefined) { model.held.notes[t.dataset.ledgerHeldNote] = t.value; return; }
        if (t.hasAttribute('data-ledger-breaker-note')) { model.breakerNote = t.value; return; }
        // ── Settlements (Run 47) ──
        if (t.hasAttribute('data-ledger-sgw')) {
            if (ev.type !== 'change') return;
            const st = model.settle;
            st.gateway = t.value; st.expanded = {}; st.voiding = null;
            loadSettlements().catch(onErr);
            return;
        }
        if (t.dataset.ledgerSvoid !== undefined) {
            model.settle.voidReason[t.dataset.ledgerSvoid] = t.value;
            const e = document_.querySelector(`[data-ledger-svoid-error="${CSS.escape(t.dataset.ledgerSvoid)}"]`); if (e) e.textContent = '';
            return;
        }
        if (t.dataset.ledgerSitem !== undefined) {
            const form = model.settle.form;
            if (!form || ev.type !== 'change') return;
            if (t.checked) form.selected[t.dataset.ledgerSitem] = true; else delete form.selected[t.dataset.ledgerSitem];
            refreshSettlePreview();
            return;
        }
        if (t.dataset.ledgerSf) {
            const form = model.settle.form;
            if (!form) return;
            const k = t.dataset.ledgerSf;
            if (k === 'gateway') {
                if (ev.type !== 'change' || !t.checked || form.gateway === t.value) return;
                form.gateway = t.value;
                renderSection();   // the segmented control + the empty list say which gateway
                loadCandidates(false).catch(onErr);
                return;
            }
            if (k === 'from' || k === 'to') {
                if (ev.type !== 'change' || (form[k] || '') === t.value) return;
                form[k] = t.value;
                loadCandidates(false).catch(onErr);
                return;
            }
            form[k] = t.value;
            if (form.saveError) { form.saveError = ''; const e = $('ledgerSettleError'); if (e) e.textContent = ''; }
            if (k === 'net' || k === 'settled_on') refreshSettlePreview();
            return;
        }
        // ── Run 49: the invoices' month (a new query) and search (the loaded list) ──
        if (t.dataset.ledgerIf) {
            const iv = model.invoices;
            if (t.dataset.ledgerIf === 'search') { if (iv.search !== t.value) { iv.search = t.value; renderInvoiceResults(); } return; }
            if (ev.type !== 'change' || (iv.period || '') === t.value) return;
            iv.period = t.value;
            loadInvoices().catch(onErr);
            return;
        }
        // ── Run 48: the audit log's filters ──
        if (t.dataset.ledgerAf) {
            if (ev.type !== 'change') return;
            const k = t.dataset.ledgerAf;
            if ((model.audit.filters[k] || '') === t.value) return;
            setAuditFilter({ [k]: t.value });
            return;
        }
        // ── Run 48: the journal-entry form ──
        if (t.dataset.ledgerMj || t.dataset.ledgerMjLine !== undefined || t.dataset.ledgerMjFind !== undefined || t.hasAttribute('data-ledger-mj-ref')) {
            onManualInput(t, ev);
            return;
        }
        if (!wiz) return;
        if (t.dataset.ledgerWiz === 'cutoverDate') { if (ev.type === 'change') changeCutoverDate(t.value); return; }
        if (t.dataset.ledgerWiz === 'confirm') { wiz.confirm = t.value; refreshWizard(); return; }
        if (t.dataset.ledgerRvNote !== undefined) {
            const r = wiz.review[t.dataset.ledgerRvNote] = wiz.review[t.dataset.ledgerRvNote] || {};
            r.note = t.value; saveDraft();
            const e = document_.querySelector(`[data-ledger-rv-error="${CSS.escape(t.dataset.ledgerRvNote)}"]`); if (e) e.textContent = '';
            return;
        }
        if (t.dataset.ledgerKindNote !== undefined) { const k = wiz.kinds[t.dataset.ledgerKindNote] = wiz.kinds[t.dataset.ledgerKindNote] || {}; k.note = t.value; saveDraft(); return; }
        if (t.dataset.ledgerOp) {
            const key = t.dataset.key;
            if (t.dataset.ledgerOp === 'acct') (wiz.accounts[key] = wiz.accounts[key] || {}).balance = t.value;
            else if (t.dataset.ledgerOp === 'teacher') (wiz.teachers[key] = wiz.teachers[key] || {}).payable = t.value;
            else if (t.dataset.ledgerOp === 'student') (wiz.students[key] = wiz.students[key] || {}).balance = t.value;
            else if (t.dataset.ledgerOp === 'student-reason') (wiz.students[key] = wiz.students[key] || {}).reason = t.value;
            saveDraft(); refreshWizard(); return;
        }
        if (t.hasAttribute('data-ledger-add-acct') && ev.type === 'change' && t.value) {
            if (!wiz.extraAccounts.includes(t.value)) wiz.extraAccounts.push(t.value);
            saveDraft(); renderSection(); return;
        }
        if (t.hasAttribute('data-ledger-op-find')) { if (ev.type === 'input') opFind(t.value); return; }
        if (t.hasAttribute('data-ledger-student-search')) {
            const q = t.value.trim().toLowerCase();
            document_.querySelectorAll('#ledgerOpStudents tr[data-op-student]').forEach((tr) => { tr.hidden = !!q && tr.dataset.search.indexOf(q) < 0; });
        }
    }
    function onKey(ev) {
        if (ev.key === 'Escape' && modalOpen()) { ev.stopPropagation(); ev.preventDefault(); closeModal(); return; }
        // Run 48: Enter in the chargeback's reference box searches (no form submits here).
        if (ev.key === 'Enter' && ev.target && ev.target.hasAttribute && ev.target.hasAttribute('data-ledger-mj-ref')) {
            ev.preventDefault(); mjRefFind().catch(onErr); return;
        }
        if ((ev.key === 'Enter' || ev.key === ' ') && ev.target && ev.target.matches && ev.target.matches('tr.ledger-row[tabindex]')) {
            ev.preventDefault(); ev.target.click();
        }
    }

    // A deep link that arrived before this file finished loading (admin.js parks it).
    let pendingEntry = null;
    function consumePending() {
        const id = pendingEntry || window_.__jamLedgerPendingEntry;
        pendingEntry = null; window_.__jamLedgerPendingEntry = null;
        if (id) { if (section !== 'journal' && isSetUp(model)) goSection('journal'); openEntry(id).catch(onErr); }
    }

    function init() {
        const host = $('ledgerRoot');
        if (!host) return;
        host.addEventListener('click', onClick);
        host.addEventListener('input', onInput);
        host.addEventListener('change', onInput);
        // <details> fires a NON-bubbling toggle — caught in the capture phase so a
        // re-render keeps an opened "For information" group open.
        host.addEventListener('toggle', (ev) => {
            const d = ev.target;
            if (d && d.dataset && d.dataset.rvKind) model.openKinds[d.dataset.rvKind] = d.open;
        }, true);
        document_.addEventListener('keydown', onKey, true);
        modal();
        // ledger.js is deferred: if admin.js already opened this sub-tab (or parked a
        // deep link) before it ran, catch up now.
        const sub = $('acct-ledger');
        const view = $('view-accounting');
        if ((sub && sub.classList.contains('active') && view && view.classList.contains('active')) || window_.__jamLedgerPendingEntry) show();
    }

    window_.JamLedger = {
        show() { show().catch(onErr); },
        openEntry(id) {
            if (!shown) { pendingEntry = id; show().catch(onErr); return; }
            openEntry(id).catch(onErr);
        },
        _model: model,
    };
    if (document_.readyState === 'loading') document_.addEventListener('DOMContentLoaded', init); else init();
})(typeof window !== 'undefined' ? window : globalThis);
