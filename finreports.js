/* ═══════════════════════════════════════════════════════════════════════════
   finreports.js — Accounting → Reports (Run 50, E4): the fifteen financial
   reports, on screen and as Excel / PDF (planning/plan-run50.md §2.8; the seam
   is planning/run50-contract.md §5–§6 and §10 "E4").

   ── ONE GENERIC RENDERER — THE SPEC IS THE CONTRACT ──
   There is no per-report rendering code in this file. GET /api/finreports (the
   catalogue) drives the picker and the params bar; every report's payload
   carries its own `columns`, and ONE section renderer turns any section into a
   table: the column `type` picks the formatter (money → fmtKwd, day → 03 Nov
   2026, month → November 2026, int / num / datetime / text / enum), `dir`
   becomes dir="rtl" / dir="auto" on the cell, and the row `_style` (heading ·
   subtotal · total · indent · muted) picks the row's look. A sixteenth report
   needs no change here.

   ── WHAT THE SCREEN PROMISES ──
   • The books banner (`books.banner` + its reasons), the month line (A22:
     "Month open — figures may still change." / "Month closed.") and the checks
     footer (ok / syncing / differs — `✓ agrees` / `≠ differs`, never ⚠) are
     printed from the payload, never worked out here. A check that differs is
     shown with its two figures; nothing is hidden.
   • Every server sentence — a refused period, the dormant "The books are not
     set up yet — reports start on 1 November 2026.", an export refusal — is
     shown VERBATIM. Every string reaches innerHTML through esc().
   • "Show more" is the same GET with `cursor=<next_cursor>` (the server skips
     the ledger sync for it — A12) and APPENDS to the primary list.
   • ⬇ Export ▾: Excel / PDF × "on screen (N rows)" (the primary section's row
     ids, in on-screen order) / "whole report"; a summary report offers the
     whole report only (the server refuses `ids` there). The file is delivered
     through admin.js's own path (window.JamExport.deliver) — inside the staff
     app that is the share sheet, and a share WebKit refuses for a slow export
     parks on THIS button as "⬇ Tap to save" (Run 43 B1). So the export itself
     updates the button IN PLACE (never repaints it), and the button's click
     handler's FIRST statement is JamExport.shareParked(btn).

   ── WHO CALLS IN ──
   admin.js appends 'finreports' at the END of ACCT_TAB_ORDER (gated on
   `accounting`) and calls window.JamFinReports.show() from loadAcctSubtab.
   This file also adds JamLedger.openStatement(code, { customer, customerName })
   — the customer page's "Statement" door (Run 49 draws it only when the
   function exists): it opens the Account statement report for that student,
   from the day the books started. ledger.js is another lane's file, so the
   function is attached to the object ledger.js made (this script is deferred
   AFTER ledger.js in admin.html; ledger.js skips its own set-up if a
   JamLedger already exists, so this file never creates one).

   The report picked and the params the operator CHOSE persist per browser in
   localStorage `finreports.v1` (the Run 10/11 pattern); a default (today, this
   month) is resolved again on every visit, so an "as of" never silently goes
   stale. Nothing is fetched until the sub-tab opens; on a later visit the report
   is rebuilt only if what is on screen is more than a minute old.

   The PURE layer has no DOM and is exported to Node for
   student-app/tests/run50-panel.test.js (and its fmtKwd for run50-foundation
   §6, which pins it equal to finreports/format.js and the Ledger's).
   ═══════════════════════════════════════════════════════════════════════════ */
(function (root) {
    'use strict';

    // ═══════════════════════════ the pure layer ═══════════════════════════
    // ⚠ ADMIN_TIMEZONE is Asia/Kuwait and no endpoint reports it (ledger.js and
    // admin.js CAL_ORG_TZ say the same) — datetimes are shown in Kuwait time.
    const ORG_TZ = 'Asia/Kuwait';
    const STORE_KEY = 'finreports.v1';
    const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    const MON3 = MONTHS.map((m) => m.slice(0, 3));
    const NUMERIC = ['money', 'int', 'num'];
    const ROW_STYLES = ['heading', 'subtotal', 'total', 'indent', 'muted'];
    const CHECK_STATES = ['ok', 'syncing', 'differs'];
    const GENERIC_FORBIDDEN = 'You do not have access to this area.';
    const UNREACHABLE = 'Could not reach the server.';
    const PARK_DROPPED = 'The file waiting to be saved was dropped — export it again to save it.';
    // Run 21's sentence under the Export menu — the same promise holds here.
    const EXPORT_HINT = 'Every column, money included — each export is logged on your account.';
    const MIME = {
        xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        pdf: 'application/pdf',
    };
    const WORD = { xlsx: 'Excel', pdf: 'PDF' };
    const PRESET_LABEL = { this_month: 'This month', last_month: 'Last month', this_year: 'This year', custom: 'Custom' };
    // What each catalogue param is called on screen (the spec names keys, not labels).
    const PARAM_LABEL = {
        from: 'From', to: 'To', as_of: 'As of', month: 'Month', from_month: 'From month', to_month: 'To month',
        by_month: 'One column per month', account: 'Account', customer: 'Student', teacher: 'Teacher', payee: 'Payee',
        kind: 'Kind', show: 'Show', q: 'Search', status: 'Status', type: 'Type', include_paid: 'Include paid months',
        action: 'Action', actor: 'Person', subject_type: 'About',
    };
    // Enum options as words. '' is "no filter". An option missing here prints as itself.
    const OPTION_LABEL = {
        kind: { '': 'All kinds', posting: 'Posting', adjustment: 'Correction', reversal: 'Reversal', opening: 'Opening', manual: 'Made by hand' },
        show: { all: 'All students', owes: 'Students who owe', credit: 'Students in credit' },
        status: { all: 'All', active: 'Active', voided: 'Voided' },
        type: { all: 'All types', full: 'Full', half: 'Half', normal: 'Normal' },
    };
    const CHECK_WORD = { ok: '✓ agrees', syncing: 'Syncing', differs: '≠ differs' };
    const AUDIT_SUBJECT_WORD = { appointment: 'class', customer: 'student', teacher: 'teacher', entry: 'entry', journal_entry: 'journal entry', period: 'month', employee: 'employee' };

    function esc(s) {
        if (s == null) return '';
        return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    }
    function isNum(n) { return n !== null && n !== undefined && n !== '' && !isNaN(Number(n)); }
    // "1,234.500" · "−3.000" (a real minus sign) · "—" for nothing. ⚠ A TWIN of
    // finreports/format.js and public/admin/ledger.js fmtKwd — run50-foundation §6
    // executes all three over one 2,000-value corpus and pins them equal.
    function fmtKwd(n) {
        if (!isNum(n)) return '—';
        const f = Math.round(Number(n) * 1000);
        const abs = Math.abs(f);
        const whole = Math.floor(abs / 1000);
        const frac = String(abs % 1000).padStart(3, '0');
        const w = String(whole).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
        return (f < 0 ? '−' : '') + w + '.' + frac;
    }
    const groups3 = (digits) => String(digits).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    // "5,000" · "−12" — a count.
    function fmtInt(n) {
        if (!isNum(n)) return '—';
        const v = Math.round(Number(n));
        return (v < 0 ? '−' : '') + groups3(Math.abs(v));
    }
    // A quantity (hours): up to three decimals, trailing zeros dropped — "3.5", "12".
    function fmtNum(n) {
        if (!isNum(n)) return '—';
        const f = Math.round(Number(n) * 1000);
        const abs = Math.abs(f);
        const frac = String(abs % 1000).padStart(3, '0').replace(/0+$/, '');
        return (f < 0 ? '−' : '') + groups3(Math.floor(abs / 1000)) + (frac ? '.' + frac : '');
    }
    // Dates are read off the STRING, never through a Date (a bare date parsed by
    // Date is UTC midnight — the day before, west of Greenwich; Run 8).
    function ymdLabel(s) {           // '2026-11-03' → '03 Nov 2026'
        const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s || ''));
        if (!m) return s ? String(s) : '—';
        return `${m[3]} ${MON3[Number(m[2]) - 1]} ${m[1]}`;
    }
    function dayShort(s) {           // '2026-11-01' → '1 Nov 2026'
        const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s || ''));
        if (!m) return s ? String(s) : '—';
        return `${Number(m[3])} ${MON3[Number(m[2]) - 1]} ${m[1]}`;
    }
    function monthLabel(s) {         // '2026-11' → 'November 2026'
        const m = /^(\d{4})-(\d{2})$/.exec(String(s || ''));
        return m ? `${MONTHS[Number(m[2]) - 1]} ${m[1]}` : (s ? String(s) : '—');
    }
    // An instant → '03 Nov 2026 09:00' in Kuwait time, 24 h — built from NUMERIC
    // parts, the twin of finreports/format.js datetimeLabel (no locale punctuation).
    function datetimeLabel(iso) {
        if (!iso) return '—';
        const d = new Date(iso);
        if (isNaN(d.getTime())) return String(iso);
        try {
            const parts = new Intl.DateTimeFormat('en-CA', {
                timeZone: ORG_TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
            }).formatToParts(d);
            const get = (t) => (parts.find((p) => p.type === t) || {}).value || '';
            const hh = get('hour') === '24' ? '00' : get('hour');
            return `${get('day')} ${MON3[Number(get('month')) - 1]} ${get('year')} ${hh}:${get('minute')}`;
        } catch (_) { return d.toISOString(); }
    }
    function nextMonth(ym) {
        const [y, m] = String(ym).split('-').map(Number);
        return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;
    }
    // Months a..b inclusive ('YYYY-MM'), newest first — the month pickers' list.
    function monthsDesc(a, b) {
        const out = [];
        if (!/^\d{4}-\d{2}$/.test(String(a)) || !/^\d{4}-\d{2}$/.test(String(b))) return out;
        for (let m = a; m <= b && out.length < 240; m = nextMonth(m)) out.push(m);
        return out.reverse();
    }

    // ── one cell ──
    // The text a cell shows for a column of `type`. Text that is absent is blank;
    // a typed value that is absent is "—" on an ordinary row — and blank on a
    // heading, subtotal or total row (a total has no "due on", a heading no figure).
    function cellText(col, v, style) {
        const type = col && col.type;
        if (v === null || v === undefined || v === '') {
            if (type === 'text' || type === 'enum' || !type) return '';
            return style === 'heading' || style === 'subtotal' || style === 'total' ? '' : '—';
        }
        switch (type) {
            case 'money': return fmtKwd(v);
            case 'int': return fmtInt(v);
            case 'num': return fmtNum(v);
            case 'day': return ymdLabel(v);
            case 'datetime': return datetimeLabel(v);
            case 'month': return /^\d{4}-\d{2}$/.test(String(v)) ? monthLabel(v) : String(v);
            default: return String(v);
        }
    }
    function cellClass(col, pinKey) {
        const c = [];
        if (pinKey && col.key === pinKey) c.push('fr-pin');
        if (NUMERIC.includes(col.type)) c.push('fr-num');
        else if (col.type === 'day' || col.type === 'datetime' || col.type === 'month') c.push('fr-nowrap');
        if (col.dir === 'rtl') c.push('fr-rtl');
        else if (col.dir === 'auto') c.push('fr-auto');
        return c.join(' ');
    }
    // dir="rtl" — an Arabic name (the chart's name_ar: "Payzah — غير مُسوّى" keeps
    // the brand on the RIGHT, as Ledger → Accounts shows it); dir="auto" — a
    // person's name in either script.
    function dirAttr(col) {
        if (col.dir === 'rtl') return ' dir="rtl"';
        if (col.dir === 'auto') return ' dir="auto"';
        return '';
    }
    // A text column keeps a readable width (from the spec's `w`, the Excel width), so
    // a row is never squeezed to one word per line because twelve figures share it —
    // the table scrolls sideways in its own box instead. Two widths ride on custom
    // properties and finreports.css picks one: on a DESK a person's name keeps its
    // whole width ("Khaled Al-Test" never breaks into "Khaled Al- / Test") and free
    // text a narrower one (a description may wrap to two or three lines — widening it
    // further would push the figures off the screen); on a PHONE every text column
    // keeps the wider one. It rides on a BLOCK inside the header cell: min-width on a
    // table cell itself is ignored by the table layout, a block's min-width is not.
    // ⚠ In rem, not ch: `ch` would be measured in the header's own small uppercase
    // face, a third narrower than the body text the cells are set in (0.52rem ≈ one
    // body character).
    function minWidthStyle(col) {
        if (NUMERIC.includes(col.type) || col.type === 'day' || col.type === 'datetime' || !isNum(col.w)) return '';
        const w = Number(col.w);
        const rem = (n) => `${(n * 0.52).toFixed(2)}rem`;
        const wide = Math.min(24, Math.max(6, Math.round(w * 0.75)));
        const desk = col.dir === 'auto' ? wide : Math.min(22, Math.max(6, Math.round(w * 0.55)));
        return ` style="--fr-minw:${rem(wide)};--fr-minw-desk:${rem(desk)}"`;
    }
    const styleOf = (row) => (row && ROW_STYLES.includes(row._style) ? row._style : null);
    // A wide table scrolls in its box; when its LAST column is a figure (a P&L's
    // amount, a statement's balance, a schedule's closing) that column is marked
    // `fr-pin`, and ON A PHONE (finreports.css, ≤ 760px) it stays pinned to the right
    // edge, so the figure is read beside its label without a swipe. Run 52: on a desk
    // the class is inert — a pinned last column narrowed the visible width at 1180px
    // and hid the very columns a report compares (aging's Total owed, a statement's
    // Debit/Credit, Teacher pay's Payroll); there the right fade says "more columns".
    function pinnedKey(cols) {
        const last = cols[cols.length - 1];
        return cols.length >= 3 && last && NUMERIC.includes(last.type) ? last.key : null;
    }

    function rowHtml(cols, row, fallbackStyle, pinKey) {
        const style = styleOf(row) || fallbackStyle || null;
        // an indented row indents its first non-empty text cell (the label)
        let indented = style !== 'indent';
        const tds = cols.map((col) => {
            const v = row ? row[col.key] : null;
            const text = cellText(col, v, style);
            let cls = cellClass(col, pinKey);
            if (!indented && !NUMERIC.includes(col.type) && text !== '') { cls = (cls ? cls + ' ' : '') + 'fr-indent'; indented = true; }
            return `<td${cls ? ` class="${cls}"` : ''}${dirAttr(col)}>${esc(text)}</td>`;
        }).join('');
        return `<tr${style ? ` class="fr-row-${style}"` : ''}>${tds}</tr>`;
    }

    // ── a section: ONE renderer for every section of every report ──
    function sectionHtml(sec) {
        const cols = Array.isArray(sec.columns) ? sec.columns : [];
        const rows = Array.isArray(sec.rows) ? sec.rows : [];
        const totals = Array.isArray(sec.totals) ? sec.totals : [];
        const primary = sec.primary === true;
        // "Showing 200 of 341" while there is more to show; nothing once it is all here
        const meta = primary && isNum(sec.total_rows) && sec.next_cursor && rows.length < Number(sec.total_rows)
            ? `Showing ${fmtInt(rows.length)} of ${fmtInt(sec.total_rows)}` : '';
        const excelOnly = sec.pdf === false ? '<span class="fr-tag" title="This part goes into the Excel file only.">Excel only</span>' : '';
        let body;
        if (!rows.length && !totals.length) {
            body = '<p class="fr-empty-line">Nothing to show.</p>';
        } else {
            const pin = pinnedKey(cols);
            const head = cols.map((c) => `<th class="${cellClass(c, pin) || 'fr-text'}"${c.dir === 'rtl' ? ' dir="rtl"' : ''}><div class="fr-th"${minWidthStyle(c)}>${esc(c.label)}${c.pdf === false ? '<span class="fr-xl">Excel only</span>' : ''}</div></th>`).join('');
            // a table wider than its box scrolls inside it; the edge fades and the
            // line under it say so (an overlay scrollbar measures 0 px on a Mac or
            // an iPhone — without them nothing tells the reader a column is hidden)
            // a table with no figure to keep on screen (the audit log) gives its text the
            // wider readable width at every size (finreports.css .fr-text-table)
            const textOnly = !cols.some((c) => c.type === 'money');
            body = `<div class="fr-scroll${pin ? ' fr-pinned' : ''}"><div class="fr-table-wrap"><table class="fr-table${textOnly ? ' fr-text-table' : ''}" data-fr-table="${esc(sec.id)}">
                <thead><tr>${head}</tr></thead>
                <tbody>${rows.map((r) => rowHtml(cols, r, null, pin)).join('')}</tbody>
                ${totals.length ? `<tfoot>${totals.map((r) => rowHtml(cols, r, 'total', pin)).join('')}</tfoot>` : ''}
            </table></div></div><p class="fr-swipe" hidden>Scroll the table sideways for more columns.</p>`;
        }
        const more = primary && sec.next_cursor
            ? '<div class="fr-more"><button type="button" class="action-btn" id="frMore" data-fr-act="more">Show more</button></div>' : '';
        const capped = sec.capped && isNum(sec.capped.total)
            ? `<p class="fr-note">Showing the first ${fmtInt(sec.capped.shown)} of ${fmtInt(sec.capped.total)} rows.</p>` : '';
        const note = sec.note ? `<p class="fr-note">${esc(sec.note)}</p>` : '';
        return `<section class="fr-section" data-fr-section="${esc(sec.id)}">
            <div class="fr-section-head"><h4 class="fr-h4">${esc(sec.title || '')}</h4>${excelOnly}${meta ? `<span class="fr-count">${esc(meta)}</span>` : ''}</div>
            ${body}${more}${capped}${note}
        </section>`;
    }

    // ── the checks footer ──
    function checkHtml(c) {
        const state = CHECK_STATES.includes(c.state) ? c.state : 'differs';
        let detail = '';
        if (state === 'differs') {
            const fig = isNum(c.left_kwd) || isNum(c.right_kwd) ? `${fmtKwd(c.left_kwd)} against ${fmtKwd(c.right_kwd)} KWD` : '';
            detail = [c.detail ? String(c.detail) : '', fig].filter(Boolean).join(' · ');
        } else if (state === 'syncing') {
            detail = 'The books are catching up — refresh in a moment.' + (c.detail ? ` ${c.detail}` : '');
        } else if (c.detail) {
            detail = String(c.detail);
        }
        return `<li class="fr-check fr-check-${state}" data-fr-check="${esc(c.id)}">
            <span class="fr-check-mark">${esc(CHECK_WORD[state])}</span>
            <span class="fr-check-text"><span class="fr-check-label">${esc(c.label || c.id)}</span>${detail ? ` <span class="fr-check-detail">${esc(detail)}</span>` : ''}</span>
        </li>`;
    }
    function checksHtml(checks) {
        const list = Array.isArray(checks) ? checks : [];
        if (!list.length) return '';
        const n = list.filter((c) => c.state === 'ok').length;
        const bad = list.filter((c) => c.state === 'differs').length;
        const one = { ok: 'It agrees', syncing: 'Waiting for the books', differs: 'It differs' };
        const summary = list.length === 1 ? (one[list[0].state] || one.differs)
            : bad ? `${bad} of ${list.length} differ` : (n === list.length ? `All ${list.length} agree` : `${n} of ${list.length} agree`);
        return `<div class="fr-checks" id="frChecks">
            <div class="fr-checks-head"><h4 class="fr-h4">Checks</h4><span class="fr-count${bad ? ' fr-count-bad' : ''}">${esc(summary)}</span></div>
            <ul class="fr-check-list">${list.map(checkHtml).join('')}</ul>
        </div>`;
    }

    // ── the books banner (books.banner + reasons, verbatim) ──
    function bannerHtml(payload) {
        const b = (payload && payload.books) || {};
        if (!b.banner) return '';
        const reasons = Array.isArray(b.reasons) ? b.reasons : [];
        return `<div class="fr-banner" id="frBanner" role="status"><strong>${esc(b.banner)}</strong>${reasons.length
            ? `<ul class="fr-banner-list">${reasons.map((r) => `<li>${esc(r)}</li>`).join('')}</ul>` : ''}</div>`;
    }

    // The period a payload covers, in words — the twin of finreports/run.js periodText.
    function periodText(p) {
        const x = p || {};
        if (x.from && x.to) return `${dayShort(x.from)} – ${dayShort(x.to)}`;
        if (x.as_of) return `as of ${dayShort(x.as_of)}`;
        if (x.month) return monthLabel(x.month);
        if (x.from_month && x.to_month) return x.from_month === x.to_month ? monthLabel(x.from_month) : `${monthLabel(x.from_month)} – ${monthLabel(x.to_month)}`;
        return '';
    }

    function primarySection(payload) {
        const secs = (payload && Array.isArray(payload.sections)) ? payload.sections : [];
        return secs.find((s) => s.primary === true) || null;
    }
    // The ids of the rows ON SCREEN, in on-screen order (strings) — scope "ids".
    function primaryIds(payload) {
        const sec = primarySection(payload);
        if (!sec || !sec.id_key) return [];
        return (sec.rows || []).map((r) => r[sec.id_key]).filter((v) => v !== null && v !== undefined && v !== '').map(String);
    }
    // "Show more": the next page APPENDED to the primary list; everything else stays
    // as the first page built it (its checks, header and other sections).
    function mergePage(cur, next) {
        const a = primarySection(cur);
        const b = primarySection(next);
        if (!a || !b || a.id !== b.id) return next;
        const merged = { ...a, rows: (a.rows || []).concat(b.rows || []), next_cursor: b.next_cursor || null,
            total_rows: isNum(b.total_rows) ? b.total_rows : a.total_rows, note: b.note || a.note || null };
        return { ...cur, sections: cur.sections.map((s) => (s === a ? merged : s)) };
    }
    // The body POST /api/finreports/:report/:format takes. The params are the ones
    // the screen was BUILT with (payload.params, resolved by the server) — so the
    // file is the report on screen, even if a control was changed since.
    function exportBody(payload, scope) {
        const body = { params: { ...((payload && payload.params) || {}) }, scope: scope === 'ids' ? 'ids' : 'all' };
        if (body.scope === 'ids') body.ids = primaryIds(payload);
        return body;
    }
    function hasExcelOnly(payload) {
        return ((payload && payload.sections) || []).some((s) => s.pdf === false || (s.columns || []).some((c) => c.pdf === false));
    }
    // The Export menu's items for this payload: [{ format, scope, label, disabled }].
    function exportItems(payload) {
        if (!payload || !Array.isArray(payload.sections)) return [];
        const list = payload.kind === 'list';
        const n = primaryIds(payload).length;
        const out = [];
        for (const format of ['xlsx', 'pdf']) {
            if (list) out.push({ format, scope: 'ids', label: `${WORD[format]} — on screen (${fmtInt(n)} row${n === 1 ? '' : 's'})`, disabled: n === 0 });
            out.push({ format, scope: 'all', label: `${WORD[format]} — whole report`, disabled: false });
        }
        return out;
    }

    // ── the query string of one report request ──
    // `vals` = the param values on screen; a chosen preset (not "custom") is sent
    // as `preset` and the server resolves it (it wins over typed dates); a blank
    // value is left out so the server's default applies.
    function reportQuery(rep, vals, preset, opts) {
        const u = new URLSearchParams();
        const params = (rep && rep.params) || [];
        const usePreset = !!(rep && rep.presets && preset && preset !== 'custom');
        if (usePreset) u.set('preset', preset);
        for (const prm of params) {
            if (usePreset && (prm.key === 'from' || prm.key === 'to')) continue;
            const v = vals ? vals[prm.key] : undefined;
            if (prm.type === 'bool') u.set(prm.key, v === true || v === 'true' ? 'true' : 'false');
            else if (v !== undefined && v !== null && String(v) !== '') u.set(prm.key, String(v));
        }
        const o = opts || {};
        if (o.limit) u.set('limit', String(o.limit));
        if (o.cursor) u.set('cursor', String(o.cursor));
        return u.toString();
    }
    // The values a report starts with: the catalogue's resolved defaults, then what
    // this browser remembered for it (only keys the report has, of the right shape).
    function initialValues(rep, saved) {
        const out = {};
        for (const prm of (rep && rep.params) || []) {
            out[prm.key] = prm.type === 'bool' ? prm.default === true : (prm.default === undefined || prm.default === null ? '' : String(prm.default));
        }
        const s = saved && typeof saved === 'object' ? saved : {};
        for (const prm of (rep && rep.params) || []) {
            if (!Object.prototype.hasOwnProperty.call(s, prm.key)) continue;
            const v = s[prm.key];
            if (prm.type === 'bool') out[prm.key] = v === true;
            else if (typeof v === 'string') out[prm.key] = v;
        }
        return out;
    }
    function defaultPreset(rep) { return rep && rep.presets ? 'this_month' : null; }

    // ── the picker ──
    function catReport(cat, id) { return ((cat && cat.reports) || []).find((r) => r.id === id) || null; }
    function firstAvailable(cat) {
        for (const g of (cat && cat.groups) || []) for (const id of g.reports) { const r = catReport(cat, id); if (r && r.available) return id; }
        return null;
    }
    function pickerHtml(cat, current) {
        if (!cat) return '';
        const pill = (r) => `<button type="button" class="fr-pick${r.id === current ? ' active' : ''}" data-fr-pick="${esc(r.id)}" aria-pressed="${r.id === current}"${r.available ? '' : ` disabled title="${esc(r.why || '')}"`}>${esc(r.label)}</button>`;
        const groups = (cat.groups || []).map((g) => `<div class="fr-group" role="group" aria-label="${esc(g.label)}">
                <span class="fr-group-label">${esc(g.label)}</span>
                <div class="fr-group-items">${g.reports.map((id) => catReport(cat, id)).filter(Boolean).map(pill).join('')}</div>
            </div>`).join('');
        const options = (cat.groups || []).map((g) => `<optgroup label="${esc(g.label)}">${g.reports.map((id) => catReport(cat, id)).filter(Boolean)
            .map((r) => `<option value="${esc(r.id)}"${r.id === current ? ' selected' : ''}${r.available ? '' : ' disabled'}>${esc(r.label)}</option>`).join('')}</optgroup>`).join('');
        return `<div class="fr-picker" id="frPicker">
            <div class="fr-picker-groups">${groups}</div>
            <label class="fr-picker-select fr-field"><span>Report</span><select class="filter-select" id="frPickerSelect" data-fr-picksel>${options}</select></label>
        </div>`;
    }

    // ── the params bar ──
    function optionLabel(key, v, ctx) {
        if (key === 'account' && ctx && ctx.accounts) {
            if (v === '') return 'All money accounts';
            const a = ctx.accounts.find((x) => x.code === v);
            return a ? `${a.code} ${a.name_en}` : v;
        }
        const m = OPTION_LABEL[key];
        if (m && Object.prototype.hasOwnProperty.call(m, v)) return m[v];
        return v === '' ? 'Any' : v;
    }
    function field(label, inner, extra) {
        return `<label class="fr-field${extra ? ' ' + extra : ''}"><span>${esc(label)}</span>${inner}</label>`;
    }
    function paramControlHtml(prm, ctx) {
        const k = prm.key;
        const v = ctx.vals[k];
        const label = PARAM_LABEL[k] || k;
        switch (prm.type) {
            case 'date':
                return field(label, `<input type="date" class="filter-input filter-date" data-fr-p="${esc(k)}" id="frP_${esc(k)}" value="${esc(v || '')}" max="${esc(ctx.today || '')}">`);
            case 'month': {
                // the months the server accepts: the books' first month … this month
                const cutM = String(ctx.cutover || '2026-11-01').slice(0, 7);
                const nowM = String(ctx.today || '').slice(0, 7);
                const months = monthsDesc(cutM, nowM > cutM ? nowM : cutM);
                if (v && !months.includes(v)) months.unshift(v);
                return field(label, `<select class="filter-select" data-fr-p="${esc(k)}" id="frP_${esc(k)}">${months.map((m) => `<option value="${esc(m)}"${m === v ? ' selected' : ''}>${esc(monthLabel(m))}</option>`).join('')}</select>`);
            }
            case 'bool':
                return `<label class="fr-check-field"><input type="checkbox" data-fr-p="${esc(k)}" id="frP_${esc(k)}"${v === true ? ' checked' : ''}><span>${esc(label)}</span></label>`;
            case 'enum': {
                const opts = (prm.options || []).map((o) => `<option value="${esc(o)}"${o === v ? ' selected' : ''}>${esc(optionLabel(k, o, ctx))}</option>`).join('');
                return field(label, `<select class="filter-select" data-fr-p="${esc(k)}" id="frP_${esc(k)}">${opts}</select>`);
            }
            case 'account': {
                if (ctx.accountsError) return `<p class="fr-hint">${esc(ctx.accountsError)}</p>`;
                const accs = ctx.accounts || [];
                const blank = prm.default === '' ? `<option value=""${v === '' ? ' selected' : ''}>All accounts</option>` : '';
                const known = accs.some((a) => a.code === v);
                const opts = accs.map((a) => `<option value="${esc(a.code)}"${a.code === v ? ' selected' : ''}>${esc(`${a.code} ${a.name_en}${a.active === false ? ' (inactive)' : ''}`)}</option>`).join('');
                const stray = v && !known ? `<option value="${esc(v)}" selected>${esc(v)}</option>` : '';
                return field(label, `<select class="filter-select" data-fr-p="${esc(k)}" id="frP_${esc(k)}">${blank}${stray}${opts}</select>`, 'fr-field-wide');
            }
            case 'customer': {
                if (v) {
                    const name = (ctx.names && ctx.names[k]) || 'One student';
                    return field(label, `<span class="fr-chip"><span dir="auto">${esc(name)}</span><button type="button" class="fr-chip-x" data-fr-act="clear-param" data-key="${esc(k)}" aria-label="Show every student">✕</button></span>`);
                }
                // an account the search would refuse gets the sentence, not a box that cannot work
                if (ctx.customerDenied) return `<p class="fr-hint">${esc(ctx.customerDenied)}</p>`;
                const s = ctx.custSearch || {};
                let results = '';
                if (s.q && s.q.trim()) {
                    if (s.busy) results = '<p class="fr-hint">Searching…</p>';
                    else if (s.error) results = `<p class="fr-hint fr-hint-bad">${esc(s.error)}</p>`;
                    else if (Array.isArray(s.results)) {
                        results = s.results.length
                            ? `<ul class="fr-results" role="listbox">${s.results.slice(0, 8).map((c) => `<li><button type="button" class="fr-result" data-fr-act="pick-customer" data-key="${esc(k)}" data-id="${esc(c.id)}" data-name="${esc(c.name || '')}"><span dir="auto">${esc(c.name || '—')}</span><span class="fr-result-sub">${esc(c.phone || '')}</span></button></li>`).join('')}</ul>`
                            : '<p class="fr-hint">No student matches.</p>';
                    }
                }
                return field(label, `<input type="search" class="filter-input no-icon" data-fr-find="${esc(k)}" id="frFind_${esc(k)}" placeholder="Find a student — any student if empty" value="${esc(s.q || '')}" autocomplete="off"><div class="fr-results-box">${results}</div>`, 'fr-field-find');
            }
            case 'teacher': {
                if (ctx.teachersError) {
                    if (v) return field(label, `<span class="fr-chip"><span>One teacher</span><button type="button" class="fr-chip-x" data-fr-act="clear-param" data-key="${esc(k)}" aria-label="Show every teacher">✕</button></span>`);
                    return `<p class="fr-hint">${esc(ctx.teachersError)}</p>`;
                }
                // a payee is a teacher paid in his own name — a managed teacher's pay is his manager's line
                const list = (ctx.teachers || []).filter((t) => k !== 'payee' || !t.manager_id);
                const opts = list.map((t) => `<option value="${esc(t.id)}"${t.id === v ? ' selected' : ''}>${esc(t.name + (t.active === false ? ' (inactive)' : ''))}</option>`).join('');
                const stray = v && !list.some((t) => t.id === v) ? `<option value="${esc(v)}" selected>One teacher</option>` : '';
                return field(label, `<select class="filter-select" data-fr-p="${esc(k)}" id="frP_${esc(k)}"><option value=""${v ? '' : ' selected'}>${k === 'payee' ? 'All payees' : 'All teachers'}</option>${stray}${opts}</select>`);
            }
            case 'action': {
                const acts = (ctx.audit && ctx.audit.actions) || [];
                const opts = acts.map((a) => `<option value="${esc(a.id)}"${a.id === v ? ' selected' : ''}>${esc(a.label)}</option>`).join('');
                const stray = v && !acts.some((a) => a.id === v) ? `<option value="${esc(v)}" selected>${esc(v)}</option>` : '';
                return field(label, `<select class="filter-select" data-fr-p="${esc(k)}" id="frP_${esc(k)}"><option value=""${v ? '' : ' selected'}>All actions</option>${stray}${opts}</select>`);
            }
            case 'admin': {
                const people = (ctx.audit && ctx.audit.actors) || [];
                const opts = people.map((a) => `<option value="${esc(a.id)}"${a.id === v ? ' selected' : ''}>${esc(a.name)}</option>`).join('');
                const stray = v && !people.some((a) => a.id === v) ? `<option value="${esc(v)}" selected>${esc((ctx.names && ctx.names[k]) || 'One person')}</option>` : '';
                return field(label, `<select class="filter-select" data-fr-p="${esc(k)}" id="frP_${esc(k)}"><option value=""${v ? '' : ' selected'}>Anyone</option>${stray}${opts}</select>`);
            }
            case 'text': {
                if (k === 'subject_type') {
                    // "About" sets subject_type AND subject_id together, from the
                    // subjects the audit log holds in this period.
                    const subs = (ctx.audit && ctx.audit.subjects) || [];
                    const cur = ctx.vals.subject_type ? `${ctx.vals.subject_type}|${ctx.vals.subject_id || ''}` : '';
                    const opts = subs.map((s) => {
                        const val = `${s.type}|${s.id || ''}`;
                        const word = AUDIT_SUBJECT_WORD[s.type] || s.type;
                        return `<option value="${esc(val)}"${val === cur ? ' selected' : ''}>${esc(`${s.label || '—'} (${word})`)}</option>`;
                    }).join('');
                    const stray = cur && !subs.some((s) => `${s.type}|${s.id || ''}` === cur) ? `<option value="${esc(cur)}" selected>${esc((ctx.names && ctx.names.subject) || 'One subject')}</option>` : '';
                    return field(label, `<select class="filter-select" data-fr-subject id="frP_subject"><option value=""${cur ? '' : ' selected'}>Anything</option>${stray}${opts}</select>`);
                }
                return field(label, `<input type="search" class="filter-input no-icon" data-fr-p="${esc(k)}" id="frP_${esc(k)}" value="${esc(v || '')}" placeholder="${k === 'q' ? 'Name or phone' : ''}" maxlength="100" autocomplete="off">`);
            }
            default:
                return '';   // `id` (subject_id) rides with "About"; nothing else is a free id box
        }
    }
    function paramsHtml(ctx) {
        if (!ctx.rep) return '';
        const parts = [];
        if (ctx.rep.presets) {
            const ps = (ctx.rep.presets || []).map((p) => `<option value="${esc(p)}"${p === ctx.preset ? ' selected' : ''}>${esc(PRESET_LABEL[p] || p)}</option>`).join('');
            parts.push(field('Period', `<select class="filter-select" data-fr-preset id="frPreset">${ps}</select>`));
        }
        // a period reads From → To on screen whatever order the catalogue lists them in
        // (the trial balance lists `to` first: its as-of date is the one that matters)
        const list = (ctx.rep.params || []).slice();
        const fi = list.findIndex((x) => x.key === 'from');
        const ti = list.findIndex((x) => x.key === 'to');
        if (ti >= 0 && fi > ti) list.splice(ti, 0, list.splice(fi, 1)[0]);
        for (const prm of list) {
            const h = paramControlHtml(prm, ctx);
            if (h) parts.push(h);
        }
        return `<div class="fr-params" id="frParams">${parts.join('')}
            <button type="button" class="action-btn fr-refresh" id="frRefresh" data-fr-act="refresh" title="Build the report again from the latest books">↻ Refresh</button>
        </div>`;
    }

    // ── the report document ──
    function docHtml(payload, ctx) {
        const c = ctx || {};
        if (!payload) return '';
        if (payload.set_up === false && payload.why && !(payload.sections || []).length) {
            return `<div class="fr-doc"><p class="fr-dormant-line">${esc(payload.why)}</p></div>`;
        }
        const group = c.group ? `<span class="fr-kicker">${esc(c.group)}</span>` : '';
        const pt = periodText(payload.params);
        const meta = [pt, payload.generated_at ? `Built ${datetimeLabel(payload.generated_at)}${payload.generated_by ? ` by ${payload.generated_by}` : ''}` : ''].filter(Boolean).join(' · ');
        const monthNote = payload.period_note
            ? `<span class="fr-month ${payload.period_note === 'Month closed.' ? 'fr-month-closed' : 'fr-month-open'}" id="frMonthNote">${esc(payload.period_note)}</span>` : '';
        const notes = (payload.notes || []).length
            ? `<ul class="fr-notes" id="frNotes">${payload.notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>` : '';
        return `<article class="fr-doc" id="frDoc" data-fr-report="${esc(payload.report)}">
            <header class="fr-doc-head">
                <div class="fr-doc-title-block">${group}
                    <h3 class="fr-doc-title">${esc(payload.label || '')}</h3>
                    <p class="fr-doc-meta">${esc(meta)}${monthNote}</p>
                </div>
                <div class="fr-tools">${exportControlHtml(payload, c)}</div>
            </header>
            ${bannerHtml(payload)}
            ${(payload.sections || []).map(sectionHtml).join('')}
            ${notes}
            ${checksHtml(payload.checks)}
        </article>`;
    }
    function exportControlHtml(payload, ctx) {
        const items = exportItems(payload);
        // a dormant report (set_up false WITH a why) has nothing to export; the audit
        // log answers before the books too (set_up false, no why) and exports normally
        if (!items.length || (payload.set_up === false && payload.why)) return '';
        const c = ctx || {};
        const hint = hasExcelOnly(payload) ? `${EXPORT_HINT} Columns marked “Excel only” are left out of the PDF.` : EXPORT_HINT;
        return `<div class="export-wrap fr-export-wrap" id="frExportWrap">
            <button type="button" class="action-btn export-btn" id="frExportBtn" data-fr-act="export-toggle" data-rest-label="⬇ Export ▾" aria-haspopup="true" aria-expanded="${c.menuOpen ? 'true' : 'false'}"${c.exporting ? ' disabled' : ''}>${c.exporting ? '⬇ Exporting…' : '⬇ Export ▾'}</button>
            <div class="export-menu fr-export-menu" id="frExportMenu" role="menu"${c.menuOpen ? '' : ' hidden'}>${exportMenuInner(payload)}<div class="export-menu-hint">${esc(hint)}</div></div>
        </div>`;
    }
    function exportMenuInner(payload) {
        return `<div class="export-menu-title">${esc(payload.label || 'Export')}</div>${exportItems(payload).map((it) => `<button type="button" class="export-item" role="menuitem" data-fr-act="export" data-format="${it.format}" data-scope="${it.scope}"${it.disabled ? ' disabled' : ''}>${esc(it.label)}</button>`).join('')}`;
    }

    // The dormant line (before the books are set up): the catalogue's own `why`.
    function dormantHtml(cat) {
        if (!cat || cat.set_up !== false) return '';
        const why = ((cat.reports || []).find((r) => !r.available && r.why) || {}).why || '';
        return why ? `<div class="fr-dormant" id="frDormant"><strong>${esc(why)}</strong><span>Until then only the Audit log can be opened — it records changes to money facts from the release day.</span></div>` : '';
    }

    // The audit log's pickers, from one read of Ledger → Audit log over the period:
    // the actions, the people who acted and the things acted on.
    function auditLookupFrom(json) {
        const rows = (json && Array.isArray(json.rows)) ? json.rows : [];
        const actors = []; const seenA = new Set();
        const subjects = []; const seenS = new Set();
        for (const r of rows) {
            const a = r.actor || {};
            if (a.id && !seenA.has(a.id)) { seenA.add(a.id); actors.push({ id: a.id, name: a.name || a.id }); }
            const s = r.subject || {};
            const key = `${s.type}|${s.id || ''}`;
            if (s.type && !seenS.has(key)) { seenS.add(key); subjects.push({ type: s.type, id: s.id || '', label: s.label || '' }); }
        }
        actors.sort((x, y) => String(x.name).localeCompare(String(y.name)));
        subjects.sort((x, y) => String(x.label).localeCompare(String(y.label)));
        return { actions: (json && Array.isArray(json.actions)) ? json.actions : [], actors, subjects };
    }

    // Who may look up what. Reports is `accounting`; two of its lookups live in
    // OTHER areas, and these are the areas auth.js's PERMISSION_MAP admits for them
    // (run50-panel §7 pins each list EQUAL to the map by executing auth.findRule).
    // A lookup the account would be refused is never sent — no 403 in the console,
    // and the sentence is shown at once. `me` not known (GET /api/admin/me failed)
    // → the lookup is asked for and a 403 is read instead, as before.
    const CUSTOMER_LIST_AREAS = ['customers', 'subscriptions', 'payments', 'appointments', 'refunds'];   // GET /api/customers
    const CUSTOMER_PAGE_AREAS = ['customers', 'subscriptions'];                                         // GET /api/customers/:id — the customer page
    const TEACHER_LIST_AREAS = ['teachers', 'appointments', 'hr', 'payroll'];                           // GET /api/teachers
    const TEACHER_LIST_DENIED = 'Choosing a teacher needs access to Teachers, Payroll, Appointments or HR — this report shows every teacher.';
    // true / false — or null while who is asking is not known
    function holdsAny(me, areas) {
        if (!me || typeof me !== 'object') return null;
        if (me.full_access === true) return true;
        const mine = Array.isArray(me.areas) ? me.areas : [];
        return areas.some((a) => mine.indexOf(a) >= 0);
    }
    // The student search is refused: say why — and point at the customer page's
    // Statement button ONLY for an account that can open a customer page (an
    // accounting-only account cannot; telling it to would name a door it lacks).
    function customerSearchDenied(me) {
        const base = 'Finding a student needs access to Customers (or Payments, Subscriptions, Refunds or Appointments) — ask an administrator.';
        return holdsAny(me, CUSTOMER_PAGE_AREAS) === true
            ? `${base} The customer page’s Statement button opens a student’s statement directly.`
            : base;
    }

    // JamLedger.openStatement's arguments — the shipped caller (admin.js, Run 49)
    // passes ('1200', { customer, customerName }); a bare customer id or a bare code
    // are read too.
    function statementArgs(a, b) {
        let code = '1200'; let customer = ''; let name = '';
        if (b && typeof b === 'object') {
            if (a) code = String(a);
            customer = b.customer ? String(b.customer) : '';
            name = b.customerName ? String(b.customerName) : '';
        } else if (a && typeof a === 'object') {
            code = a.account ? String(a.account) : '1200';
            customer = a.customer ? String(a.customer) : '';
            name = a.customerName ? String(a.customerName) : '';
        } else if (/^[0-9]{4,6}$/.test(String(a || ''))) code = String(a);
        else if (a) customer = String(a);
        return { code, customer, name };
    }

    const PURE = {
        ORG_TZ, STORE_KEY, NUMERIC, ROW_STYLES, CHECK_WORD, GENERIC_FORBIDDEN, EXPORT_HINT, MIME, WORD, PRESET_LABEL, PARAM_LABEL, OPTION_LABEL,
        esc, isNum, fmtKwd, fmtInt, fmtNum, minWidthStyle, pinnedKey, ymdLabel, dayShort, monthLabel, datetimeLabel, monthsDesc,
        cellText, cellClass, dirAttr, rowHtml, sectionHtml, checkHtml, checksHtml, bannerHtml, periodText,
        primarySection, primaryIds, mergePage, exportBody, exportItems, hasExcelOnly, reportQuery, initialValues, defaultPreset,
        catReport, firstAvailable, pickerHtml, paramControlHtml, paramsHtml, docHtml, exportControlHtml, dormantHtml,
        auditLookupFrom, statementArgs,
        CUSTOMER_LIST_AREAS, CUSTOMER_PAGE_AREAS, TEACHER_LIST_AREAS, TEACHER_LIST_DENIED, holdsAny, customerSearchDenied,
    };
    if (typeof module !== 'undefined' && module.exports && typeof window === 'undefined') { module.exports = PURE; return; }

    // ══════════════════════════════ the DOM layer ══════════════════════════════
    const window_ = root;
    const document_ = root.document;
    if (!document_ || window_.JamFinReports) return;
    const $ = (id) => document_.getElementById(id);

    const model = {
        cat: null, catError: null, catAt: 0,
        report: null, vals: {}, presets: {}, names: {},
        touched: {},   // report id → { key: true } — the values the operator CHOSE (only these persist)
        data: null, dataAt: 0, error: null, busy: false, seq: 0, moreBusy: false,
        accounts: null, accountsError: null, teachers: null, teachersError: null,
        custSearch: { q: '', results: null, busy: false, error: '' },
        audit: null, auditKey: '',
        exporting: false, menuOpen: false, pending: null,
        me: null,      // GET /api/admin/me — read once, to skip lookups that would be refused
        parked: null,  // the Export button a refused share parked a file on (Run 43 B1)
    };
    let wired = null;
    let showing = null;   // the show() in flight — admin.js's hook and this file's catch-up can both ask
    let findTimer = null;
    let qTimer = null;

    // ── persistence (finreports.v1) ──
    function readStore() {
        try { const s = JSON.parse(localStorage.getItem(STORE_KEY)); return s && typeof s === 'object' ? s : {}; } catch (_) { return {}; }
    }
    // Only what the operator CHOSE is kept — a default (today, this month) is
    // resolved again on the next visit, so "as of" never silently goes stale.
    function writeStore() {
        try {
            const s = readStore();
            const id = model.report;
            s.report = id;
            if (id) {
                const v = model.vals[id] || {};
                const keep = {};
                for (const k of Object.keys(model.touched[id] || {})) if (Object.prototype.hasOwnProperty.call(v, k)) keep[k] = v[k];
                s.vals = { ...(s.vals || {}), [id]: keep };
                s.presets = { ...(s.presets || {}), [id]: model.presets[id] || null };
            }
            s.names = { ...model.names };
            localStorage.setItem(STORE_KEY, JSON.stringify(s));
        } catch (_) { /* private mode / quota */ }
    }
    // A report's values on its first appearance this page-load: the catalogue's
    // defaults, then what this browser kept for it.
    function restoreReport(id) {
        const r = catReport(model.cat, id);
        if (!r) return;
        const st = readStore();
        const saved = (st.vals && st.vals[id]) || {};
        model.vals[id] = initialValues(r, saved);
        model.touched[id] = {};
        for (const prm of r.params || []) if (Object.prototype.hasOwnProperty.call(saved, prm.key)) model.touched[id][prm.key] = true;
        const sp = st.presets && st.presets[id];
        model.presets[id] = r.presets ? (sp && (r.presets || []).includes(sp) ? sp : defaultPreset(r)) : null;
        if (st.names && typeof st.names === 'object') model.names = { ...st.names, ...model.names };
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
        return res;
    }
    async function json(res) { try { return await res.json(); } catch (_) { return null; } }
    function errText(res, j, fallback) {
        if (res && res.status === 403) {
            const e = j && j.error;
            return e && e !== GENERIC_FORBIDDEN ? e : GENERIC_FORBIDDEN;
        }
        return (j && j.error) || fallback;
    }
    // The panel's toast host (cap of 3 so a burst never walls a control).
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
    function onErr(err) { if (err && err.message !== 'unauthorized') toast(UNREACHABLE, 'warn'); }
    // THE innerHTML sink: every caller passes a renderer's output (esc()'d) or a fixed string.
    function paint(el, html) { if (el) el.innerHTML = html; }

    // ── the frame ──
    function host() {
        let h = $('finreportsRoot');
        if (!h) {
            const sub = $('acct-finreports');
            if (!sub) return null;
            h = document_.createElement('div');
            h.className = 'finreports-root';
            h.id = 'finreportsRoot';
            sub.appendChild(h);
        }
        if (wired !== h) {
            h.addEventListener('click', onClick);
            h.addEventListener('change', onChange);
            h.addEventListener('input', onInput);
            h.addEventListener('keydown', onKeyLocal);
            // scroll does not bubble: caught in the capture phase, one listener for every table
            h.addEventListener('scroll', (ev) => { if (ev.target && ev.target.classList && ev.target.classList.contains('fr-table-wrap')) scrollHints(); }, true);
            wired = h;
        }
        if (!h.querySelector('#frDocSlot')) {
            paint(h, '<div id="frDormantSlot"></div><div id="frPickerSlot"></div><div id="frParamsSlot"></div><div id="frDocSlot"></div>');
        }
        return h;
    }
    const rep = () => catReport(model.cat, model.report);
    const groupOf = (id) => ((model.cat && model.cat.groups) || []).find((g) => g.reports.includes(id));
    function ctxFor() {
        const r = rep();
        return {
            rep: r, vals: model.vals[model.report] || {}, preset: model.presets[model.report] || null, names: model.names,
            today: model.cat && model.cat.today, cutover: model.cat && model.cat.cutover_date,
            accounts: model.accounts, accountsError: model.accountsError, teachers: model.teachers, teachersError: model.teachersError,
            custSearch: model.custSearch, audit: model.audit,
            customerDenied: holdsAny(model.me, CUSTOMER_LIST_AREAS) === false ? customerSearchDenied(model.me) : null,
        };
    }
    function renderPicker() { paint($('frPickerSlot'), pickerHtml(model.cat, model.report)); }
    // The params bar is repainted after a report comes back (a preset resolves to
    // real dates) and after a lookup lands — never at the cost of what the operator
    // is typing: the focused control gets its focus, text and caret back.
    function renderParams() {
        const slot = $('frParamsSlot');
        if (!slot) return;
        const a = document_.activeElement;
        const keep = a && a.id && slot.contains(a) ? { id: a.id, value: a.value, text: a.type === 'search' || a.type === 'text', s: a.selectionStart, e: a.selectionEnd } : null;
        paint(slot, model.cat && model.report ? paramsHtml(ctxFor()) : '');
        if (!keep) return;
        const el = $(keep.id);
        if (!el) return;
        try {
            if (keep.text) { el.value = keep.value; el.setSelectionRange(keep.s, keep.e); }
            el.focus();
        } catch (_) { /* a control that takes no caret */ }
    }
    function renderDoc() {
        const slot = $('frDocSlot');
        if (!slot) return;
        // the doc is redrawn with a file still parked on its Export button (a
        // keyboard rebuild — a tap elsewhere was already caught below): it goes
        if (model.parked && $('frExportBtn') === model.parked) dropParked();
        if (model.catError) { paint(slot, `<div class="fr-doc"><p class="fr-error">${esc(model.catError)}</p></div>`); return; }
        if (!model.cat) { paint(slot, loadingHtml('Loading the reports…')); return; }
        if (model.error) { paint(slot, `<div class="fr-doc" id="frDoc"><p class="fr-error" id="frError">${esc(model.error)}</p></div>`); return; }
        if (model.busy && !model.data) { paint(slot, loadingHtml('Building the report…')); return; }
        const g = groupOf(model.report);
        paint(slot, model.data ? docHtml(model.data, { group: g && g.label, menuOpen: model.menuOpen, exporting: model.exporting }) : '');
        const doc = $('frDoc');
        if (doc) doc.classList.toggle('fr-busy', !!model.busy);
        scrollHints();
    }
    // The fades and the "scroll sideways" line follow each table's REAL overflow.
    function scrollHints() {
        const h = $('finreportsRoot');
        if (!h) return;
        h.querySelectorAll('.fr-scroll').forEach((box) => {
            const wrap = box.firstElementChild;
            if (!wrap) return;
            const over = wrap.scrollWidth > wrap.clientWidth + 1;
            box.classList.toggle('fr-more-right', over && wrap.scrollLeft + wrap.clientWidth < wrap.scrollWidth - 1);
            box.classList.toggle('fr-more-left', over && wrap.scrollLeft > 1);
            const line = box.nextElementSibling;
            if (line && line.classList.contains('fr-swipe')) line.hidden = !over;
        });
    }
    function render() {
        if (!host()) return;
        paint($('frDormantSlot'), dormantHtml(model.cat));
        renderPicker();
        renderParams();
        renderDoc();
    }
    function loadingHtml(text) {
        return `<div class="loading-state fr-loading"><div class="loading-spinner"></div><p>${esc(text)}</p></div>`;
    }

    // ── loading ──
    async function loadCatalogue() {
        let res = null;
        try { res = await call('GET', '/api/finreports'); } catch (e) { onErr(e); model.catError = model.cat ? null : UNREACHABLE; return false; }
        const j = await json(res);
        if (!res.ok || !j || !Array.isArray(j.reports)) {
            model.catError = errText(res, j, 'Could not load the reports.');
            model.cat = null;
            return true;
        }
        const changed = JSON.stringify(j) !== JSON.stringify(model.cat);
        model.cat = j; model.catError = null; model.catAt = Date.now();
        return changed;
    }
    // Who is asking — read ONCE per page (the areas decide which lookups are sent).
    // A failure leaves `me` unknown: every lookup is then asked for, as before.
    let meLoad = null;
    function ensureMe() {
        if (!meLoad) {
            meLoad = (async () => {
                try {
                    const res = await call('GET', '/api/admin/me');
                    const j = await json(res);
                    if (res.ok && j && typeof j === 'object') model.me = j;
                } catch (e) { if (e && e.message === 'unauthorized') throw e; }
                return model.me;
            })();
        }
        return meLoad;
    }
    async function ensureLookups() {
        await ensureMe();
        const r = rep();
        if (!r) return;
        const types = new Set((r.params || []).map((p) => p.type));
        const keys = new Set((r.params || []).map((p) => p.key));
        const jobs = [];
        let repaint = false;
        if ((types.has('account') || keys.has('account')) && !model.accounts && !model.accountsError) {
            jobs.push((async () => {
                const res = await call('GET', '/api/ledger/accounts');
                const j = await json(res);
                if (res.ok && j && Array.isArray(j.accounts)) model.accounts = j.accounts;
                else model.accountsError = errText(res, j, 'Could not load the chart of accounts.');
            })());
        }
        if (types.has('teacher') && !model.teachers && !model.teachersError && holdsAny(model.me, TEACHER_LIST_AREAS) === false) {
            model.teachersError = TEACHER_LIST_DENIED;   // never asked: the server would refuse it
            repaint = true;
        }
        if (types.has('teacher') && !model.teachers && !model.teachersError) {
            jobs.push((async () => {
                const res = await call('GET', '/api/teachers');
                const j = await json(res);
                if (res.ok && Array.isArray(j)) model.teachers = j.map((t) => ({ id: String(t.id), name: t.name || '—', active: t.active !== false, manager_id: t.manager_id || null }));
                else model.teachersError = res.status === 403 ? TEACHER_LIST_DENIED : errText(res, j, 'Could not load the teachers.');
            })());
        }
        if (types.has('action') || types.has('admin')) {
            const v = model.vals[model.report] || {};
            const key = `${v.from || ''}|${v.to || ''}`;
            if (model.auditKey !== key) {
                model.auditKey = key;
                jobs.push((async () => {
                    const u = new URLSearchParams();
                    if (v.from) u.set('from', v.from);
                    if (v.to) u.set('to', v.to);
                    u.set('limit', '500');
                    const res = await call('GET', '/api/ledger/audit?' + u.toString());
                    const j = await json(res);
                    model.audit = res.ok ? auditLookupFrom(j) : { actions: [], actors: [], subjects: [] };
                })());
            }
        }
        if (!jobs.length && !repaint) return;
        await Promise.all(jobs.map((p) => p.catch(onErr)));
        renderParams();
    }

    function pageLimit() {
        const sl = model.cat && model.cat.screen_limit;
        return (sl && sl.default) || 200;
    }
    async function loadReport(opts) {
        const o = opts || {};
        const r = rep();
        if (!r) return;
        const id = model.report;
        const vals = model.vals[id] || {};
        const preset = model.presets[id] || null;
        const seq = ++model.seq;
        model.busy = true; model.error = null; model.menuOpen = false;
        if (!o.keep) model.data = null;
        renderDoc();
        let res = null;
        try { res = await call('GET', `/api/finreports/${encodeURIComponent(id)}?${reportQuery(r, vals, preset, { limit: pageLimit() })}`); } catch (e) {
            if (seq !== model.seq) return;
            model.busy = false;
            if (e && e.message === 'unauthorized') return;
            model.error = UNREACHABLE; model.data = null; renderDoc(); return;
        }
        const j = await json(res);
        if (seq !== model.seq) return;   // a newer request owns the screen
        model.busy = false;
        if (!res.ok || !j) {
            model.error = errText(res, j, 'Failed to build the report.');
            model.data = null;
            renderDoc();
            return;
        }
        model.data = j; model.dataAt = Date.now(); model.error = null;
        // show the dates the server actually used (a preset resolves to real dates)
        if (j.params && typeof j.params === 'object') {
            const v = model.vals[id] || (model.vals[id] = {});
            let moved = false;
            for (const prm of r.params || []) {
                if (!Object.prototype.hasOwnProperty.call(j.params, prm.key)) continue;
                const nv = prm.type === 'bool' ? j.params[prm.key] === true : String(j.params[prm.key] == null ? '' : j.params[prm.key]);
                if (v[prm.key] !== nv) { v[prm.key] = nv; moved = true; }
            }
            writeStore();
            if (moved) {
                renderParams();
                ensureLookups().catch(onErr);   // the audit log's pickers follow the period
            }
        }
        renderDoc();
    }
    async function loadMore() {
        const r = rep();
        const cur = model.data;
        const sec = primarySection(cur);
        if (!r || !sec || !sec.next_cursor || model.moreBusy) return;
        model.moreBusy = true;
        const btn = $('frMore'); if (btn) { btn.disabled = true; btn.textContent = 'Loading…'; }
        const id = model.report;
        const seq = model.seq;
        let res = null;
        try {
            // the params the screen was BUILT with, so page 2 continues page 1
            const p = cur.params || {};
            const vals = {};
            for (const prm of r.params || []) vals[prm.key] = p[prm.key];
            res = await call('GET', `/api/finreports/${encodeURIComponent(id)}?${reportQuery(r, vals, 'custom', { limit: pageLimit(), cursor: sec.next_cursor })}`);
        } catch (e) { model.moreBusy = false; onErr(e); if (btn) { btn.disabled = false; btn.textContent = 'Show more'; } return; }
        const j = await json(res);
        model.moreBusy = false;
        if (seq !== model.seq || model.report !== id || model.data !== cur) return;
        if (!res.ok || !j) {
            toast(errText(res, j, 'Failed to build the report.'), 'warn');
            if (btn) { btn.disabled = false; btn.textContent = 'Show more'; }
            return;
        }
        model.data = mergePage(cur, j);
        renderDoc();
    }

    // ── choosing a report / a param ──
    function selectReport(id) {
        const r = catReport(model.cat, id);
        if (!r || !r.available) return;
        model.report = id;
        if (!model.vals[id]) restoreReport(id);
        model.custSearch = { q: '', results: null, busy: false, error: '' };
        writeStore();
        renderPicker();
        renderParams();
        ensureLookups().catch(onErr);
        loadReport().catch(onErr);
    }
    function setParam(key, value, opts) {
        const id = model.report;
        const r = rep();
        if (!r) return;
        const v = model.vals[id] || (model.vals[id] = {});
        const t = model.touched[id] || (model.touched[id] = {});
        v[key] = value; t[key] = true;
        if ((key === 'from' || key === 'to') && r.presets) {
            // a typed date makes the period "Custom" — both ends are now the operator's
            model.presets[id] = 'custom'; t.from = true; t.to = true;
        }
        if (key === 'subject_type') { t.subject_id = true; if (!value) v.subject_id = ''; }
        writeStore();
        if (!(opts && opts.noParams)) renderParams();
        if (key === 'from' || key === 'to') ensureLookups().catch(onErr);
        loadReport({ keep: true }).catch(onErr);
    }

    // ── the student search (Account statement / General journal) ──
    function findCustomer(key, q) {
        const s = { q: String(q || ''), results: null, busy: !!String(q || '').trim(), error: '' };
        model.custSearch = s;
        paintFind(key);
        clearTimeout(findTimer);
        if (!s.q.trim()) return;
        if (holdsAny(model.me, CUSTOMER_LIST_AREAS) === false) {   // never asked: the server would refuse it
            s.busy = false; s.error = customerSearchDenied(model.me); paintFind(key); return;
        }
        findTimer = setTimeout(async () => {
            let res = null;
            try { res = await call('GET', '/api/customers?search=' + encodeURIComponent(s.q.trim())); } catch (e) { onErr(e); }
            if (model.custSearch !== s) return;
            s.busy = false;
            const j = res ? await json(res) : null;
            if (!res || !res.ok) {
                s.error = res && res.status === 403 ? customerSearchDenied(model.me) : errText(res, j, 'Could not search the students.');
            } else s.results = Array.isArray(j) ? j : [];
            paintFind(key);
        }, 300);
    }
    // repaint only the results under the search box — never the box being typed in
    function paintFind(key) {
        const inp = $(`frFind_${key}`);
        const box = inp && inp.parentNode && inp.parentNode.querySelector('.fr-results-box');
        if (!box) return;
        const tmp = document_.createElement('div');
        tmp.innerHTML = paramControlHtml({ key, type: 'customer' }, ctxFor());
        const fresh = tmp.querySelector('.fr-results-box');
        paint(box, fresh ? fresh.innerHTML : '');
    }

    // ── export ──
    function setMenu(open) {
        model.menuOpen = !!open;
        const menu = $('frExportMenu');
        const btn = $('frExportBtn');
        if (menu) menu.hidden = !open;
        if (btn) btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    }
    async function runExport(format, scope) {
        const payload = model.data;
        if (!payload || !MIME[format] || model.exporting) return;
        const body = exportBody(payload, scope);
        if (scope === 'ids' && !body.ids.length) { toast('Nothing on screen to export.', 'warn'); return; }
        const btn = $('frExportBtn');
        setMenu(false);
        model.exporting = true;
        // the button is updated IN PLACE, never repainted: a refused share parks on it
        if (btn) { btn.disabled = true; btn.classList.add('busy'); btn.textContent = '⬇ Exporting…'; }
        let how = null;
        try {
            const res = await call('POST', `/api/finreports/${encodeURIComponent(payload.report)}/${format}`, body);
            if (!res.ok) {
                const j = await json(res);
                toast(errText(res, j, 'The export failed.'), 'warn');   // the server's sentence, verbatim
                return;
            }
            const blob = await res.blob();
            const filename = res.headers.get('X-Export-Filename') || `Jam3ah_${payload.report}.${format}`;
            const capped = res.headers.get('X-Export-Capped') === '1';
            const deliver = window_.JamExport && window_.JamExport.deliver;
            how = deliver ? await deliver(blob, filename, MIME[format], btn || undefined) : 'failed';
            if (how === 'cancelled') { toast('Export cancelled.'); return; }
            if (how === 'parked') {   // the button itself now reads "⬇ Tap to save"
                if (btn && btn.isConnected) model.parked = btn;
                return;
            }
            if (how === 'failed') { toast('The export failed.', 'warn'); return; }
            const what = payload.kind === 'list' ? (scope === 'ids' ? 'on screen' : 'whole report') : 'whole report';
            toast(capped
                ? `${WORD[format]}: ${payload.label} exported (${what}) — a long section stops early; the file says where.`
                : `${WORD[format]}: ${payload.label} exported (${what}).`);
        } catch (e) {
            if (!e || e.message !== 'unauthorized') toast('The export failed.', 'warn');
        } finally {
            model.exporting = false;
            if (btn) {
                btn.disabled = false; btn.classList.remove('busy');
                if (how !== 'parked') btn.textContent = btn.dataset.restLabel || '⬇ Export ▾';
            }
            // the report was rebuilt while the file was being made (another report
            // picked, Refresh, Show more): the button on screen now is a NEW one,
            // drawn "Exporting…" — give it back; a file parked on the old one is gone
            const now = $('frExportBtn');
            if (now && now !== btn) {
                now.disabled = false; now.classList.remove('busy'); now.textContent = now.dataset.restLabel || '⬇ Export ▾';
                if (how === 'parked') toast('The report changed while the file was being made — export it again to save it.', 'warn');
            }
        }
    }

    // ── events ──
    function onClick(ev) {
        const t = ev.target.closest && ev.target.closest('[data-fr-act], [data-fr-pick]');
        if (!t) return;
        if (t.hasAttribute('data-fr-pick')) { if (!t.disabled) selectReport(t.dataset.frPick); return; }
        const act = t.dataset.frAct;
        if (act === 'export-toggle') {
            // ⚠ FIRST: a file parked here by a refused share is shared by THIS tap
            // (WebKit allows a share only right after a tap — Run 43 B1).
            if (window_.JamExport && window_.JamExport.shareParked(t)) { model.parked = null; return; }
            setMenu(!model.menuOpen);
            return;
        }
        if (act === 'export') { if (!t.disabled) runExport(t.dataset.format, t.dataset.scope); return; }
        if (act === 'more') { loadMore().catch(onErr); return; }
        if (act === 'refresh') { ensureLookups().catch(onErr); loadReport({ keep: true }).catch(onErr); return; }
        if (act === 'clear-param') {
            const k = t.dataset.key;
            delete model.names[k];
            model.custSearch = { q: '', results: null, busy: false, error: '' };
            setParam(k, '');
            return;
        }
        if (act === 'pick-customer') {
            const k = t.dataset.key;
            model.names[k] = t.dataset.name || '';
            model.custSearch = { q: '', results: null, busy: false, error: '' };
            setParam(k, t.dataset.id || '');
        }
    }
    function onChange(ev) {
        const t = ev.target;
        if (!t || !t.dataset) return;
        if (t.hasAttribute('data-fr-picksel')) { selectReport(t.value); return; }
        if (t.hasAttribute('data-fr-preset')) {
            model.presets[model.report] = t.value;
            writeStore();
            loadReport({ keep: true }).catch(onErr);
            return;
        }
        if (t.hasAttribute('data-fr-subject')) {
            const [type, id] = String(t.value || '').split('|');
            const v = model.vals[model.report] || (model.vals[model.report] = {});
            v.subject_id = id || '';
            const opt = t.options[t.selectedIndex];
            if (opt) model.names.subject = opt.textContent;
            setParam('subject_type', type || '');
            return;
        }
        const k = t.dataset.frP;
        if (!k) return;
        const prm = ((rep() || {}).params || []).find((p) => p.key === k);
        if (!prm) return;
        if (prm.type === 'bool') { setParam(k, !!t.checked); return; }
        if (prm.type === 'text') { clearTimeout(qTimer); if (String(t.value) === String((model.vals[model.report] || {})[k] || '')) return; setParam(k, t.value, { noParams: true }); return; }
        if (prm.type === 'date' && t.value === '') return;   // a half-typed date is not a choice yet
        if (prm.type === 'admin') { const opt = t.options[t.selectedIndex]; if (opt) model.names[k] = opt.textContent; }
        setParam(k, t.value);
    }
    function onInput(ev) {
        const t = ev.target;
        if (!t || !t.dataset) return;
        if (t.dataset.frFind) { findCustomer(t.dataset.frFind, t.value); return; }
        const k = t.dataset.frP;
        const prm = k && ((rep() || {}).params || []).find((p) => p.key === k);
        if (prm && prm.type === 'text') {
            clearTimeout(qTimer);
            qTimer = setTimeout(() => setParam(k, t.value, { noParams: true }), 450);
        }
    }
    function onKeyLocal(ev) {
        const t = ev.target;
        if (ev.key === 'Enter' && t && t.dataset && t.dataset.frP) {
            const prm = ((rep() || {}).params || []).find((p) => p.key === t.dataset.frP);
            if (prm && prm.type === 'text') { ev.preventDefault(); clearTimeout(qTimer); setParam(t.dataset.frP, t.value, { noParams: true }); }
        }
    }
    window_.addEventListener('resize', () => scrollHints());
    // A file parked on the Reports Export button (a share the staff app refused)
    // is dropped by any tap elsewhere — admin.js's own capture listener, the Run 43
    // rule for every export door. Here that tap is usually Refresh, another report
    // or a parameter, and the report the file was made from leaves the screen —
    // so say the file is gone instead of letting it vanish. WINDOW capture runs
    // before admin.js's DOCUMENT capture, so the file is still parked when asked.
    function dropParked() {
        const b = model.parked;
        model.parked = null;
        const X = window_.JamExport;
        if (b && X && typeof X.isParked === 'function' && X.isParked(b)) toast(PARK_DROPPED, 'warn');
    }
    window_.addEventListener('click', (ev) => {
        const b = model.parked;
        if (!b) return;
        if (ev.target === b || (ev.target && b.contains(ev.target))) return;   // the tap that shares it
        dropParked();
    }, true);
    // the Export menu closes on Escape or a click anywhere else
    document_.addEventListener('keydown', (ev) => { if (ev.key === 'Escape' && model.menuOpen) setMenu(false); });
    document_.addEventListener('click', (ev) => {
        if (!model.menuOpen) return;
        if (ev.target && ev.target.closest && ev.target.closest('#frExportWrap')) return;
        setMenu(false);
    });

    // ── show + the Statement door ──
    function applyPending() {
        const pd = model.pending;
        if (!pd || !model.cat) return false;
        model.pending = null;
        const r = catReport(model.cat, pd.report);
        if (!r || !r.available) {
            toast(r && r.why ? r.why : 'This report is not available.', 'warn');
            return false;
        }
        model.report = pd.report;
        const v = initialValues(r, {});
        v.account = pd.code || '1200';
        v.customer = pd.customer || '';
        // a student's statement runs from the day the books started to today
        if (model.cat.cutover_date && model.cat.today && model.cat.cutover_date <= model.cat.today) {
            v.from = model.cat.cutover_date; v.to = model.cat.today;
            model.presets[pd.report] = 'custom';
        } else model.presets[pd.report] = defaultPreset(r);
        if (pd.customer) model.names.customer = pd.name || 'One student';
        model.vals[pd.report] = v;
        // kept for the next visit: the account, the student and the start (not
        // "to", which is today's date again tomorrow)
        model.touched[pd.report] = { account: true, customer: true, from: true };
        model.custSearch = { q: '', results: null, busy: false, error: '' };
        writeStore();
        return true;
    }
    async function show() {
        if (!host()) return;
        const first = !model.cat;
        if (first) render();
        const [changed] = await Promise.all([loadCatalogue(), ensureMe().catch(() => null)]);
        if (!model.cat) { render(); return; }
        // the books were set up (or reset) since the last look: start again
        if (changed && !first) { model.data = null; }
        const pendingApplied = applyPending();
        let r = rep();
        if (!r || !r.available) {
            const st = readStore();
            const saved = st.report && catReport(model.cat, st.report);
            model.report = saved && saved.available ? st.report : firstAvailable(model.cat);
            r = rep();
            if (r && !model.vals[model.report]) restoreReport(model.report);
        }
        render();
        if (!r) return;
        ensureLookups().catch(onErr);
        // lazy: build when there is nothing on screen, after a Statement door, or when
        // what is on screen is more than a minute old (the books move under it)
        if (pendingApplied || !model.data || model.data.report !== model.report || Date.now() - model.dataAt > 60000) {
            loadReport({ keep: !pendingApplied && !!model.data && model.data.report === model.report }).catch(onErr);
        }
    }
    // ONE show() at a time: a second ask while one is in flight joins it.
    function showOnce() {
        if (!showing) showing = show().catch(onErr).then(() => { showing = null; });
        return showing;
    }
    function goToReports() {
        const view = $('view-accounting');
        if (view && !view.classList.contains('active')) { const nav = $('navAccounting'); if (nav) nav.click(); }
        const btn = document_.querySelector('#acctSubtabs .subtab-btn[data-accttab="finreports"]');
        if (btn && btn.style.display !== 'none') {
            if (!(btn.classList.contains('active') && $('acct-finreports') && $('acct-finreports').classList.contains('active'))) btn.click();   // admin.js switchAcctTab → loadAcctSubtab → JamFinReports.show()
        }
        // a show() already past its pending check would leave the door unanswered:
        // run again once it settles, until the pending statement is consumed
        const settle = () => { if (!model.pending) return; if (showing) showing.then(settle); else showOnce(); };
        settle();
    }
    // JamLedger.openStatement(code, { customer, customerName }) — the customer page's
    // Statement door (admin.js draws it only while this function exists).
    function openStatement(a, b) {
        const s = statementArgs(a, b);
        model.pending = { report: 'account-statement', code: s.code, customer: s.customer, name: s.name };
        goToReports();
    }
    function attachStatementDoor() {
        const L = window_.JamLedger;
        if (!L || typeof L !== 'object') return false;
        if (typeof L.openStatement !== 'function') L.openStatement = openStatement;
        return true;
    }

    function init() {
        attachStatementDoor();
        // deferred: if admin.js already opened this sub-tab before this file ran, catch up
        const sub = $('acct-finreports');
        const view = $('view-accounting');
        if (sub && sub.classList.contains('active') && view && view.classList.contains('active')) showOnce();
    }

    window_.JamFinReports = {
        show() { showOnce(); },
        openStatement,
        _model: model,
    };
    // ledger.js runs before this file (admin.html order), so its JamLedger exists
    // now; the DOMContentLoaded attach in init() is the second chance.
    attachStatementDoor();
    if (document_.readyState === 'loading') document_.addEventListener('DOMContentLoaded', init); else init();
})(typeof window !== 'undefined' ? window : globalThis);
