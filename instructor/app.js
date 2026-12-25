// ═══════════════════════════════════════════
// Jam3ah — Instructor portal
// ═══════════════════════════════════════════
//
// A small, self-contained page for ONE teacher. It talks to exactly one
// namespace — /api/instructor/* — and to nothing else. It deliberately does NOT
// load admin.js (8,500 lines that can reach every admin endpoint).
//
// Two rules this file must never break:
//   1. EVERY rendered value goes through esc(). Student names, participant
//      names and busy-time reasons are user-authored text.
//   2. The portal shows no student phone number and no rating — the API does
//      not send them and there must be no place here for them to land.
//
// Run 22 (owner decisions D-A1/D-A2/D-A3): Arabic first, full right-to-left
// layout, English on a switch. Every user-facing string lives in
// /instructor/i18n.js — there is no English literal left in this file and no
// new one may be added. Two consequences to keep in mind while editing:
//   • Bidi isolation is the FORMATTER's job (amendment A1). Every fmt* below
//     returns I18N.iso(...) and every value interpolated by I18N.t() is
//     isolated too. NEVER build a time, date, duration, count or amount inline
//     — call a formatter, or "17:00 – 18:00" can render reversed in Arabic and
//     a teacher accepts the wrong slot.
//   • User-authored text (a student name, a busy-time reason, a note) that
//     lands inside one of our sentences goes through userText().

(function () {
    'use strict';

    // i18n.js is served from the same directory as this file and is loaded
    // immediately before it. If it is ever missing the portal must still open
    // rather than show a white page: this shim keeps every call site valid and
    // makes the failure visible instead of silent.
    // ⚠ Always spelled out as I18N.t(…) / I18N.iso(…) — never aliased to a bare
    // `t` or `iso`. Both names are already taken as parameters and locals all
    // over this file (fmtTime(iso), msgUrls(t), topics.map(t => …)); an alias
    // would be shadowed inside exactly those scopes and throw at runtime.
    const I18N = window.I18N || (function () {
        try { console.error('[portal] /instructor/i18n.js did not load — strings unavailable'); } catch (e) { /* */ }
        return {
            t: k => '⟦' + k + '⟧', tn: k => '⟦' + k + '⟧',
            lang: () => 'en', isRTL: () => false, locale: () => 'en-GB',
            iso: s => s, bdi: s => s, setLang: () => 'en', apply: () => { },
            dayNames: () => ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
        };
    })();

    // ══════════════ Helpers ══════════════

    // Escapes text AND quotes, so ONE helper is safe in both an element body
    // and an HTML attribute (admin.js splits this into esc/escAttr; a single
    // always-quote-safe helper removes the chance of picking the wrong one).
    const ESC_MAP = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
    function esc(v) {
        if (v == null) return '';
        return String(v).replace(/[&<>"']/g, c => ESC_MAP[c]);
    }

    // Only ever let an http(s) URL reach an href — never a javascript: one,
    // even though these links are server-generated.
    function safeUrl(u) {
        const s = String(u == null ? '' : u).trim();
        return /^https?:\/\//i.test(s) ? s : '';
    }

    // Run 22: user-authored text that lands INSIDE one of our sentences — a
    // student name, a busy-time reason, a teacher's own note. Escaped as ever,
    // and bidi-isolated so an Arabic name in an English line (or a Latin name in
    // an Arabic line) cannot drag the punctuation around it to the wrong end.
    // Isolation is a no-op in English, exactly like the formatters (A1).
    function userText(v) {
        return I18N.bdi(esc(v));
    }

    // A FILE NAME is the one piece of user text that is not plain prose: it is
    // "<name>.<ext>", a left-to-right structure, even when the name itself is
    // Arabic. bdi() would only isolate it — the isolate takes its direction
    // from the first strong character, so "ورقة اختبار 2025.pdf" went RTL
    // inside and printed as "ورقة اختبار pdf.2025", with the extension moved.
    // ltr() forces the LEFT-TO-RIGHT base, which keeps ".pdf" on the end while
    // an Arabic name still reads right-to-left inside its own run.
    function fileName(v) {
        return I18N.ltr(esc(v));
    }

    const FOCUS_KEY = {
        review: 'sess.focusReview', learning: 'sess.focusLearning',
        rush: 'sess.focusRush', problems: 'sess.focusProblems',
    };
    function focusLabel(k) {
        return FOCUS_KEY[k] ? I18N.t(FOCUS_KEY[k]) : (k ? String(k) : '');
    }
    function dayNames() { return I18N.dayNames(); }

    // The status pill. An unknown status keeps the old capitalise-the-raw-word
    // behaviour rather than rendering a ⟦missing key⟧ marker: the server is the
    // authority on this vocabulary and may grow it.
    const STATUS_KEY = {
        scheduled: 'sess.statusScheduled', completed: 'sess.statusCompleted',
        cancelled: 'sess.statusCancelled',
    };
    function statusLabel(st) {
        const s = String(st == null ? '' : st);
        if (STATUS_KEY[s]) return I18N.t(STATUS_KEY[s]);
        return s ? s[0].toUpperCase() + s.slice(1) : '';
    }

    // The org timezone is authoritative for EVERY time this portal prints — the
    // office books in it and the teacher works in it. Filled from /me.
    let ORG_TZ = 'Asia/Kuwait';
    function tzOpts(extra) {
        const o = Object.assign({}, extra);
        try {
            // Throws on an unknown zone → fall back to the browser's own.
            new Intl.DateTimeFormat('en-GB', { timeZone: ORG_TZ });
            o.timeZone = ORG_TZ;
        } catch (_) { /* browser-local */ }
        return o;
    }
    // ⚠ EVERY formatter below returns I18N.iso(...) — amendment A1. Read the
    // header of i18n.js before changing one. The English path is unchanged by
    // construction: iso() hands back the very string it was given.
    // The raw (un-isolated) time, so a RANGE can be isolated as ONE left-to-
    // right unit. That is the whole point: "17:00 – 18:00" carries no strong
    // character, so an FSI around the WHOLE range falls to left-to-right and
    // the earlier time stays on the left even on an Arabic line. Isolating the
    // two times separately instead would let the Arabic paragraph lay them out
    // right-to-left and print the class as 18:00 – 17:00.
    function timeStr(v) {
        const d = new Date(v);
        if (isNaN(d.getTime())) return '';
        return d.toLocaleTimeString(I18N.locale(), tzOpts({ hour: '2-digit', minute: '2-digit', hour12: false }));
    }
    function fmtTime(v) { return I18N.iso(timeStr(v)); }
    // One isolated left-to-right run from two already-formatted clock strings.
    // `sep` exists because the band labels join theirs tightly ("09:00-12:00")
    // and the English wording must not gain spaces it never had.
    function fmtRange(from, to, sep) {
        const a = String(from == null ? '' : from), b = String(to == null ? '' : to);
        if (!a && !b) return '';
        return I18N.iso(a && b ? a + (sep || ' – ') + b : (a || b));
    }
    // "Tue, 11 Aug 2026" / "الثلاثاء، 11 أغسطس 2026"
    function fmtDay(v) {
        const d = new Date(v);
        if (isNaN(d.getTime())) return '';
        return I18N.iso(d.toLocaleDateString(I18N.locale(),
            tzOpts({ weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' })));
    }
    // "Tue, 11 Aug 2026 · 17:00 – 18:00"
    function fmtWhen(a) {
        return I18N.t('fmt.when', { day: fmtDay(a.starts_at), range: fmtRange(timeStr(a.starts_at), timeStr(a.ends_at)) });
    }
    // The raw (un-isolated) day, for a composite that must be ONE run (below).
    function dayStr(v) {
        const d = new Date(v);
        if (isNaN(d.getTime())) return '';
        return d.toLocaleDateString(I18N.locale(), tzOpts({ weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' }));
    }
    // ⚠ Run 37 — A COMPOSITE THAT IS INTERPOLATED AGAIN MUST BE ONE ISOLATE,
    // NOT ISOLATES INSIDE AN ISOLATE. `fmt.dayTime` renders "[day] · [time]"
    // with each half isolated by t(); drop that whole string into another
    // sentence as a value and t() wraps it in a THIRD isolate. UAX#9 P2 makes
    // an FSI look for its first strong character while SKIPPING nested
    // isolates — so the outer one sees only " · ", finds nothing strong, and
    // falls to LEFT-TO-RIGHT. The Arabic reader then meets the time before the
    // year ("07:30 · 2026") — measured by DOM ranges at 390px and 1440px, not
    // reasoned. The fix is structural: strip the inner isolates and wrap ONCE,
    // so the single FSI finds the day's own Arabic letters and the run stays
    // right-to-left; the separator still comes from the dictionary key.
    // Harmless where the outer isolate holds ONE nested unit or any strong
    // character of its own (fmtMin inside len.sameAsBooked, fmtDur anywhere) —
    // only a two-unit-plus-neutral composite like "day · time" is bitten.
    // English is unchanged by construction: iso() is a no-op and the raw
    // string carries no isolate to strip.
    const ISOLATE_CHARS = /[⁦-⁩]/g;
    function fmtDayTime(v) {
        if (!dayStr(v)) return '';
        return I18N.iso(I18N.t('fmt.dayTime', { day: dayStr(v), time: timeStr(v) }).replace(ISOLATE_CHARS, ''));
    }
    // 'YYYY-MM-DD' for an instant, IN THE ORG TIMEZONE ('en-CA' formats as
    // YYYY-MM-DD). Used to bucket the calendar, so a 23:30 session lands on the
    // same day its own card prints.
    function ymdOrg(iso) {
        const d = new Date(iso);
        if (isNaN(d.getTime())) return '';
        return d.toLocaleDateString('en-CA', tzOpts({ year: 'numeric', month: '2-digit', day: '2-digit' }));
    }
    // Local 'YYYY-MM-DD' of a Date built from calendar parts (never toISOString,
    // which is UTC and shifts the day).
    function ymdLocal(d) {
        const p = n => String(n).padStart(2, '0');
        return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
    }
    // A bare 'YYYY-MM-DD' → a LOCAL-midnight Date. `new Date('2026-08-09')` is
    // parsed as UTC and renders the day before west of Greenwich.
    function dateFromYmd(s) {
        const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s == null ? '' : s));
        return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
    }
    // "Sun 09 Aug" / "09 Aug 2026"
    function fmtYmd(s, withYear, withWeekday) {
        const d = dateFromYmd(s);
        if (!d) return s ? I18N.iso(String(s)) : '';
        const o = { day: '2-digit', month: 'short' };
        if (withYear) o.year = 'numeric';
        if (withWeekday) o.weekday = 'short';
        return I18N.iso(d.toLocaleDateString(I18N.locale(), o));
    }
    // 'YYYY-MM' → "Aug 2026"
    function fmtMonth(s) {
        const m = /^(\d{4})-(\d{2})$/.exec(String(s == null ? '' : s));
        if (!m) return s ? I18N.iso(String(s)) : '';
        return I18N.iso(new Date(Number(m[1]), Number(m[2]) - 1, 1)
            .toLocaleDateString(I18N.locale(), { month: 'short', year: 'numeric' }));
    }
    // A Date's own month + year, for the calendar's header ("August 2026").
    function fmtMonthOf(d) {
        return I18N.iso(d.toLocaleDateString(I18N.locale(), { month: 'long', year: 'numeric' }));
    }
    // KWD always with 3 decimals, matching the panel. null/NaN → em dash.
    function fmtKwd(n) {
        return (n == null || n === '' || isNaN(Number(n))) ? I18N.iso('—') : I18N.iso(Number(n).toFixed(3));
    }
    // ⚠ The I18N.iso() here (and in fmtMin/fmtSize/fmtDur/fmtCountdown) wraps a
    // string t() has ALREADY isolated at its {n} placeholder, so in Arabic the
    // isolates NEST. That is deliberate, not redundancy to tidy away — the
    // reasoning is written out once, above fmtDur. Do not remove either level.
    // Run 52 (item 6) — hours agree in Arabic when the figure is WHOLE. A total
    // of hours is still counted hours, so "6.0 ساعة" was wrong twice over: the
    // noun disagreed with 6 and the ".0" was a digit nobody reads aloud. Rounded
    // to one decimal exactly as the English line rounds it (toFixed(1), so the
    // two languages can never disagree about whether 0.95 is "whole"), a whole number
    // takes the fmt.hours family through countKey() — ساعة واحدة / ساعتين /
    // 6 ساعات / 11 ساعة — and a FRACTION keeps the singular ("6.5 ساعة"), which
    // is what Arabic does after any fraction. English is untouched: "6.0 h",
    // the shipped string, byte for byte.
    function fmtHours(n) {
        if (n == null || n === '' || isNaN(Number(n))) return I18N.iso('—');
        const r = Number(Number(n).toFixed(1));   // the SAME rounding the English figure shows
        if (I18N.lang() === 'ar' && Number.isInteger(r)) return I18N.iso(I18N.t(countKey('fmt.hours', r), { n: r }));
        return I18N.iso(I18N.t('fmt.hours', { n: Number(n).toFixed(1) }));
    }
    // A bare minute count inside one of our sentences ("90 min"). Arabic agrees
    // the noun with the number (minsKey, defined with the offer formatters).
    function fmtMin(n) {
        const m = Number(n);
        return I18N.iso(I18N.t(minsKey('fmt.min', m), { n: m }));
    }
    function money(n) {
        return n == null || isNaN(Number(n))
            ? I18N.iso('—')
            : `${fmtKwd(n)}<span class="cur">${esc(I18N.t('fmt.kwd'))}</span>`;
    }
    // 'HH:MM' → minutes. '24:00' is legal as an END only (the server's rule).
    function toMin(t) {
        const m = /^(\d{1,2}):(\d{2})$/.exec(String(t == null ? '' : t).trim());
        if (!m) return null;
        const h = Number(m[1]), mi = Number(m[2]);
        if (h > 24 || mi > 59 || (h === 24 && mi !== 0)) return null;
        return h * 60 + mi;
    }
    function $(id) { return document.getElementById(id); }

    // ══════════════ API + auth gate ══════════════

    // Once a takeover screen is up (403), NOTHING else is fetched — a disabled
    // instructor must not keep polling the server.
    let halted = false;
    const SILENT = { unauthorized: 1, forbidden: 1, halted: 1 };
    function isSilent(err) { return !!(err && SILENT[err.message]); }

    function gotoLogin() {
        halted = true;
        clearParkedToast();
        const here = window.location.pathname + window.location.search;
        // Run 12: teachers have their OWN sign-in page now — never the staff /login.
        window.location.href = '/instructor/login?next=' + encodeURIComponent(here || '/instructor');
    }

    function showGate(title, msg, actions) {
        halted = true;
        $('bootScreen').hidden = true;
        $('app').hidden = true;
        $('gateTitle').textContent = title;
        $('gateMsg').textContent = msg;
        $('gateActions').innerHTML = (actions || []).map(a =>
            a.href
                ? `<a class="btn ${esc(a.kind || 'btn-ghost')}" href="${esc(a.href)}">${esc(a.label)}</a>`
                : `<button type="button" class="btn ${esc(a.kind || 'btn-ghost')}" data-act="${esc(a.act)}">${esc(a.label)}</button>`
        ).join('');
        $('gateActions').querySelectorAll('button[data-act]').forEach(b => {
            b.addEventListener('click', () => {
                if (b.dataset.act === 'logout') doLogout();
                else if (b.dataset.act === 'reload') window.location.reload();
            });
        });
        $('gateScreen').hidden = false;
    }

    async function apiJson(path, opts) {
        if (halted) throw new Error('halted');
        let res;
        try {
            res = await fetch(path, opts);
        } catch (_) {
            throw new Error(I18N.t('common.networkError'));
        }
        // 401 → the session expired or was never there. Back to the login page,
        // preserving where we were so login returns the teacher right here.
        if (res.status === 401) { gotoLogin(); throw new Error('unauthorized'); }

        let body = null;
        try { body = await res.json(); } catch (_) { /* not JSON */ }

        if (res.status === 403) {
            takeover403(body);
            throw new Error('forbidden');
        }
        if (!res.ok) {
            throw new Error((body && body.error) || I18N.t('common.genericError'));
        }
        return body;
    }

    // The 403 takeover screens, shared by apiJson and (Run 56) the meeting
    // sheet's own call — one place decides what a refused ACCOUNT sees.
    function takeover403(body) {
        const code = body && body.code;
        if (code === 'not_instructor') {
            showGate(I18N.t('gate.staffTitle'), I18N.t('gate.staffBody'),
                [{ label: I18N.t('gate.openPanel'), href: '/', kind: 'btn-primary' },
                { label: I18N.t('common.logout'), act: 'logout' }]);
        } else if (code === 'login_disabled') {
            // The office switched off his LOGIN (as opposed to the teacher).
            // He has done nothing wrong, so it says what happened and who to ask.
            // ⚠ Run 22 — precedence. For a code we KNOW, our own translation
            // wins over body.error: this page knows which language the
            // teacher reads and the server does not, so the server sends the
            // bilingual "<AR> / <EN>" form and we render the half he asked
            // for. Preferring body.error here (as the pre-Run-22 code did)
            // made every one of these Arabic strings dead: an Arabic-reading
            // teacher got an Arabic heading over an English sentence.
            showGate(I18N.t('gate.inactiveTitle'), I18N.t('gate.loginDisabled'),
                [{ label: I18N.t('common.logout'), act: 'logout' }]);
        } else if (code === 'teacher_disabled') {
            showGate(I18N.t('gate.inactiveTitle'), I18N.t('gate.inactiveBody'),
                [{ label: I18N.t('common.logout'), act: 'logout' }]);
        } else {
            // A code this build does not know has no key to render, so the
            // server's own words are the honest answer — never a canned
            // sentence that may describe the wrong thing.
            showGate(I18N.t('gate.inactiveTitle'),
                (body && body.error) || I18N.t('gate.inactiveBody'),
                [{ label: I18N.t('common.logout'), act: 'logout' }]);
        }
    }

    function postJson(path, payload) {
        return apiJson(path, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload || {}),
        });
    }
    // Multipart (chat attachments) — the browser sets the boundary header itself.
    function postForm(path, formData) {
        return apiJson(path, { method: 'POST', body: formData });
    }
    function putJson(path, payload) {
        return apiJson(path, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload || {}),
        });
    }

    // ══════════════ Toast ══════════════
    let toastTimer = null;
    function toast(msg, kind) {
        const el = $('toast');
        el.textContent = msg;
        el.className = 'toast' + (kind ? ' ' + kind : '');
        el.hidden = false;
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => { el.hidden = true; }, 4200);
    }
    // Run 52 (item 5) — a toast leaves at the next TAP. It is pointer-events:
    // none (app.css), so the tap already reaches whatever lies under it — but
    // the message stayed on screen for the rest of its 4.2 s, sitting over the
    // very row the teacher was now acting on (the checker's case: a refusal
    // toast over the NEXT teacher's buttons). CAPTURE phase, so this runs before
    // the target's own handler: a click that raises a fresh toast hides the old
    // one first and then shows its own. `click`, not `pointerdown` (reviewer A8):
    // pointerdown also starts a scroll, and a refusal must survive the scroll
    // the teacher makes to read it. The parked after-reload toast is untouched.
    document.addEventListener('click', () => {
        const el = $('toast');
        if (el && !el.hidden) { el.hidden = true; clearTimeout(toastTimer); }
    }, true);
    // A reload destroys whatever toast is on screen, and the language switch is
    // the one place on this portal that deliberately reloads right after raising
    // one. Park it for exactly one page load; boot() shows it as soon as the app
    // is on screen and clears it, so it can never resurface later or twice.
    // sessionStorage, not localStorage: a message about this tab's failed click
    // has no business waiting in the teacher's other tabs.
    const TOAST_AFTER_RELOAD = 'jam3ah.instructor.toast';
    function toastAfterReload(msg, kind) {
        try {
            window.sessionStorage.setItem(TOAST_AFTER_RELOAD, JSON.stringify({ msg: msg, kind: kind || '' }));
        } catch (_) { /* private mode — the toast above was still shown */ }
    }
    function flushToastAfterReload() {
        let raw = null;
        try {
            raw = window.sessionStorage.getItem(TOAST_AFTER_RELOAD);
            window.sessionStorage.removeItem(TOAST_AFTER_RELOAD);
        } catch (_) { return; }
        if (!raw) return;
        try {
            const o = JSON.parse(raw);
            if (o && o.msg) toast(String(o.msg), o.kind || '');
        } catch (_) { /* nothing readable to show */ }
    }
    // The parked message describes ONE session's failed click, and the only
    // reader is boot() — which never runs when the load ends at the sign-in page
    // or at a gate. Two paths leave it behind: a boot that fails before
    // flushToastAfterReload(), and a sign-out, which navigates inside the SAME
    // tab and origin, so signing back in would show "your choice could not be
    // saved" over a fresh session. (Chromium also copies sessionStorage into a
    // tab opened with target=_blank, carrying it further than this one.) Both
    // doors drop it on the way out; the toast itself was already shown on screen
    // when it was parked, so nothing is lost.
    function clearParkedToast() {
        try { window.sessionStorage.removeItem(TOAST_AFTER_RELOAD); } catch (_) { /* private mode */ }
    }
    // ══════════════ State ══════════════
    let me = null;
    let schedScope = 'upcoming';
    let schedule = [];
    let schedLoaded = false;
    let calCursor = null;        // 1st of the displayed month, local time
    let calAppts = [];
    let earnLoaded = false;

    // Run 23: the week-by-week availability state (availWeek / avail /
    // draftBlocks / draftNote) died with the model. The working-hours tab owns
    // its own state, declared beside the code that reads it.

    // ══════════════ Boot ══════════════
    async function boot() {
        const params = new URLSearchParams(window.location.search);
        const wantAppt = params.get('appt');
        // ⚠ THE DEEP-LINK CENSUS (plan §7). The retired Friday nudge carried
        // `/instructor?week=YYYY-MM-DD`, and a push already delivered keeps that
        // URL forever. The week it names no longer exists as a concept, so the
        // parameter is CONSUMED and routes to the hours tab — the nearest true
        // answer to what that notification was asking for — instead of throwing
        // or landing on an empty view.
        const wantWeek = params.get('week');
        const wantChat = params.get('chat'); // 💬 notification tap → one thread
        const wantOffer = params.get('offer'); // 📚 Run 20: a session offer (new / expired / withdrawn)
        const wantLen = params.get('lencheck'); // ⏱ Run 37: "how long was your class?" (B1)

        try {
            me = await apiJson('/api/instructor/me');
        } catch (err) {
            if (isSilent(err)) return;
            showGate(I18N.t('gate.loadFailTitle'), err.message, [
                { label: I18N.t('common.tryAgain'), act: 'reload', kind: 'btn-primary' },
                { label: I18N.t('common.logout'), act: 'logout' },
            ]);
            return;
        }

        if (me.org_timezone) ORG_TZ = me.org_timezone;
        // Run 37: the sessions-tab badge counts his unanswered length checks
        // from the first paint (the offers precedent), until the list loads.
        lenOpenCount = Number(me.length_checks_open) || 0;

        // Run 22 — the SERVER is authoritative for the language (seam S2). The
        // same teacher signs in from the installed PWA, from mobile Safari and
        // from inside the native app's WebView, and each of those carries its
        // own localStorage; without this, a choice made on one of them would
        // never reach the other two. In the normal case this is a no-op.
        // ⚠ It is NOT a no-op after a language switch whose PATCH failed: this
        // line is what takes the teacher's unsaved choice back off him. That is
        // the intended precedence (the server wins), and it is exactly why the
        // switch handler now toasts the failure across the reload instead of
        // swallowing it. Do not "simplify" either half without the other.
        if ((me.lang === 'ar' || me.lang === 'en') && me.lang !== I18N.lang()) {
            I18N.setLang(me.lang);
        }
        initLangUI();

        $('bootScreen').hidden = true;
        $('app').hidden = false;
        // A warning the language switch raised just before reloading the page —
        // most often "your choice could not be saved", which is the only
        // explanation the teacher gets for a screen that came back in the
        // language the SERVER still holds rather than the one he just picked.
        flushToastAfterReload();

        const bits = [me.teacher_name || I18N.t('common.instructor')];
        if (me.subjects) bits.push(me.subjects);
        $('whoLine').textContent = bits.join(' · ');
        document.title = I18N.t('app.docTitle', { name: me.teacher_name || I18N.t('common.instructor') });

        initPushUI();
        // Run 55 — the 📲 chip (hidden inside the native app, like 🔔 above).
        initApkUI();
        // Run 24 — BEFORE the first route(), for the same reason the hours
        // nudge is: a `#earnings` deep link must not open a tab that is about
        // to be removed.
        applyManaged();
        // Run 23 §5.4 — the cross-tab nudge is painted from /me BEFORE the first
        // route(), so a teacher who has never set his hours sees it on whatever
        // tab he lands on, not only after he visits this one.
        renderHoursNudge();

        // Deep links (§10.5). The query is consumed once and dropped from the URL
        // (replaceState, so no hashchange fires) — switching tabs and coming back
        // must not resurrect a notification the teacher already dismissed.
        let hash = window.location.hash;
        if (wantWeek) hash = '#hours';
        if (wantAppt && !hash) hash = '#sessions';
        if (wantOffer && !hash) hash = '#sessions';
        if (wantLen && !hash) hash = '#sessions';
        if (wantChat && !hash) hash = '#messages';
        if (wantAppt || wantWeek || wantChat || wantOffer || wantLen) {
            history.replaceState(null, '', window.location.pathname + hash);
        }
        // Run 70 F2 — what the FIRST tour hands focus back to when it closes
        // (tourReturnTarget below): the card this deep link pins.
        tourReturn = (wantOffer || wantAppt) ? { offer: wantOffer, appt: wantAppt } : null;

        window.addEventListener('hashchange', route);
        route();

        if (wantAppt) pinSession(wantAppt, I18N.t('sess.pinnedLabel'));
        if (wantOffer) pinOffer(wantOffer);   // Run 20: scroll to + highlight that offer
        if (wantChat) openMsgThread(wantChat); // a student thread id, or 'office' (Run 14)
        // Run 37 (B1): the push lands on the sheet with THAT class first; with
        // no deep link, the sheet opens by itself whenever a class is still
        // waiting for his answer — the "pop-up next time he opens his portal".
        // ⚠ F1 (verifier MEDIUM 4): "opens his portal" means a plain open. A
        // tap on ANOTHER notification (💬 a student's message, 📚 an offer,
        // 🗓 a session, the retired ?week=) consumed its own deep link above
        // and landed him on that thread/offer/card — the sheet must not cover
        // it. The ask is still reachable: the badge, the session card's row,
        // and the next plain open.
        const otherDeepLink = !!(wantAppt || wantWeek || wantChat || wantOffer);
        if (wantLen) openLenCheck(wantLen);
        else if (lenOpenCount > 0 && !otherDeepLink) loadLengthChecks(true).then(renderLenSheet);
        // The offers badge must be honest from the first paint too (me.offers_open
        // until the list itself has loaded).
        refreshOfferBadge();
        if (currentTab() !== 'sessions') loadOffers(false);
        // The Messages badge must be honest from the first paint, whichever tab
        // the teacher lands on.
        if (currentTab() !== 'messages') loadMsgThreads(false);
        startMsgPolling();
        // Run 70 — the guided tour. LAST, so a deep link's pinned offer / thread
        // and the length-check sheet are already under it (inert) and still
        // there when he presses Finish. `me.tour.needed` is the SERVER's answer
        // (not done yet, and no class of his around now — plan PD-1/A3).
        initTourUI();
        if (me.tour && me.tour.needed) startTour(false);
    }

    // ══════════════ Run 24 — a MANAGED teacher (A12 / ruling O-D) ══════════════
    // "Everything a normal teacher sees EXCEPT money" (D-F3). The server has
    // already done the real work — GET /earnings answers 403 and /me omits the
    // four rate keys — so this is purely the window on it: the tab goes, and
    // ONE dictionary line takes its place naming his manager as the payer.
    //
    // ⚠ The line interpolates the manager's NAME and nothing else. No figure,
    // no rate, no month, no link to any money surface: it is the only
    // money-adjacent sentence a money-blind teacher may ever read (owner
    // ruling O-D, bound so D-D3 cannot erode one sentence at a time).
    //
    // SEAM: the key `earn.managed` lives in public/instructor/i18n.js, which is
    // another executor's file this run. Both plausible variable names are
    // passed so either spelling renders; a MISSING key renders ⟦earn.managed⟧
    // and is reported to the console (i18n.t), which is loud by design.
    function applyManaged() {
        if (!me || !me.managed) return;
        TABS = TABS.filter(t => t !== 'earnings');
        const tab = document.querySelector('.tab[data-tab="earnings"]');
        if (tab) tab.hidden = true;
        const view = $('view-earnings');
        if (view) view.hidden = true;
        const name = String(me.manager_name || '').trim();
        managedMessagesNotice(name);
        const el = $('managedNotice');
        if (!el) return;
        el.textContent = I18N.t('earn.managed', { manager: name, manager_name: name });
        el.hidden = false;
    }

    // ⚠ Run 24 fix round (OBS-A) — THE ONE PERSON WHOSE CONVERSATIONS ARE BEING
    // READ WAS TOLD NOTHING.
    //
    // D-F4a lets a team manager read his teachers' conversations with students
    // (and only those — never a student↔office thread). Amendment A15's
    // mitigation was a notice in the PANEL's Inbox composer; driven live, that
    // composer does not exist — a student↔teacher thread is read-only oversight
    // there, labelled "Staff cannot post here". So the risk A15 was written
    // against is already absent, while its flip side was disclosed to nobody:
    // neither the teacher nor the student was told anywhere that a third person
    // reads that conversation. The capability is the owner's and is not in
    // question; the silence is what this closes, on the teacher's half. The
    // student's half is not this round's to build.
    //
    // It is INSERTED rather than declared in index.html because that file is
    // not this round's to edit. `#msgListWrap`'s lead is static markup, so the
    // insert is a one-shot at boot — the language switch reloads the whole page
    // (see the setLang handler), so there is no second render to keep in step.
    // Idempotent regardless: a second call finds its own node and leaves.
    function managedMessagesNotice(name) {
        const lead = document.querySelector('#msgListWrap .lead');
        if (!lead || $('managedMsgNotice')) return;
        const p = document.createElement('p');
        p.id = 'managedMsgNotice';
        p.className = 'notice managed-notice';
        // textContent, not innerHTML: the manager's name is free text.
        p.textContent = I18N.t('msg.managerReads', { manager: name, manager_name: name });
        lead.insertAdjacentElement('afterend', p);
    }

    // ══════════════ Routing ══════════════
    // ⚠ Run 24 (amendment A12) — `earnings` is REMOVED from this list for a
    // MANAGED teacher (applyManaged below), which is also what makes a stale
    // `#earnings` bookmark fall back to My sessions instead of opening an
    // empty view. It is a `let` for that one reason.
    let TABS = ['sessions', 'messages', 'earnings', 'hours'];
    // A stale `#availability` — a bookmark, a push delivered before this run,
    // the teacher's own muscle memory — lands on the tab that replaced it
    // rather than silently falling through to My sessions.
    const TAB_ALIAS = { availability: 'hours' };
    function currentTab() {
        let h = (window.location.hash || '').replace('#', '');
        if (TAB_ALIAS[h]) h = TAB_ALIAS[h];
        return TABS.indexOf(h) >= 0 ? h : 'sessions';
    }
    // Opening a tab ALWAYS re-reads it from the server. Two reasons, both real:
    // the office books and moves sessions while the teacher has the portal open,
    // and an account that was disabled must stop working on his next action —
    // a cached tab would keep showing him data he is no longer allowed to see.
    // Already-rendered content stays on screen until the new data lands, so a
    // refresh never flashes. The one exception is the hours tab with an unsaved
    // template: refetching there would silently throw away his typing.
    function route() {
        const tab = currentTab();
        // Run 56: the meeting-terms sheet belongs to the class he opened it
        // from — a tab change (or a notification's deep link) closes it.
        closeMeetSheet();
        TABS.forEach(t => { $('view-' + t).hidden = (t !== tab); });
        document.querySelectorAll('.tab').forEach(a => {
            a.classList.toggle('active', a.dataset.tab === tab);
        });
        if (tab === 'sessions') { loadOffers(true); loadSchedule(); loadCalendar(); }
        // Messages: an open conversation survives a tab round-trip (a half-typed
        // reply must not be thrown away); otherwise refresh the list.
        if (tab === 'messages') {
            if (msgOpenThread) loadMsgMessages(true);
            else loadMsgThreads(true);
        }
        if (tab === 'earnings') loadEarnings();
        if (tab === 'hours' && !hoursDirty()) loadHours();
    }

    // ══════════════ My sessions ══════════════

    function sessionCard(a, opts) {
        const o = opts || {};
        const status = String(a.status || '');
        const cls = 'st-' + (status || 'scheduled');

        // Group sessions: participant NAMES are optional, so never render an
        // empty chip (R12) — "+N more" always carries the count.
        const names = (Array.isArray(a.participant_names) ? a.participant_names : [])
            .map(n => String(n == null ? '' : n).trim()).filter(Boolean);
        const total = Number(a.students_count) || 0;
        const extra = Math.max(total - 1, names.length, 0);

        let dur = Number(a.duration_min);
        if (!dur && a.starts_at && a.ends_at) {
            dur = Math.round((new Date(a.ends_at) - new Date(a.starts_at)) / 60000);
        }
        const extraMin = Math.round((Number(a.extra_hours) || 0) * 60);
        // Run 14 §2: an awaiting session is reserved but not yet his — no Join
        // until he approves (the buttons below are the same server call as the
        // office-thread card).
        const awaiting = status === 'scheduled' && !!a.pending_teacher_approval;
        // Run 15 §6.8: he already said no. The session is NOT cancelled — the
        // office decides that — so it stays on his list until they reassign it.
        const declined = awaiting && !!a.teacher_declined;
        // Run 56 (plan §4.4): the raw Meet link LEFT this payload. A joinable
        // class carries `gate_url` — his OWN gated link (/m/<token> on the form
        // service) — and the server fills it only for a scheduled, approved
        // class with a link that has not ended, so Join no longer shows on a
        // completed class. The status test here is a second lock, not the rule.
        const join = status === 'scheduled' && !awaiting ? safeUrl(a.gate_url) : '';

        const parts = [];
        parts.push(`<div class="s-when">${esc(fmtWhen(a))}</div>`);
        parts.push(`<div class="s-who">${userText(a.student_name || I18N.t('common.student'))}` +
            (extra > 0 ? ` <span class="pill pill-group">${esc(I18N.t(countKey('sess.more', extra), { n: extra }))}</span>` : '') +
            `</div>`);
        if (names.length) {
            // Run 71 F2: the list is I18N.nameList's — each name its own isolate,
            // «، » in Arabic, one RTL isolate around the list — never a join here.
            parts.push(`<div class="s-names">${esc(I18N.t('sess.withNames', { names: I18N.nameList(names) }))}</div>`);
        }

        const meta = [];
        // Run 43 (I1): the class's permanent number, "#1042" — the server's own
        // label (`short_label`, shortid.apptLabel), never built here, and no word
        // beside it (no new string). Isolated so it reads the same in Arabic.
        if (a.short_label) meta.push(`<span class="s-no">${esc(I18N.iso(String(a.short_label)))}</span>`);
        if (a.subject) meta.push(userText(a.subject));
        if (dur) meta.push(esc(fmtMin(dur)));
        meta.push(`<span class="pill pill-${esc(status || 'scheduled')}">${esc(statusLabel(status))}</span>`);
        // Run 51 (owner T1): a free trial class — `is_trial` is the ONLY trial fact this
        // portal receives (never the mode: whether he is paid for it is the office's
        // statement to make, owner question O3), so the chip states the class, not money.
        if (a.is_trial === true) meta.push(`<span class="pill pill-trial">${esc(I18N.t('sess.trial'))}</span>`);
        if (awaiting) {
            meta.push(declined
                ? `<span class="pill pill-declined">${esc(I18N.t('sess.pillDeclined'))}</span>`
                : `<span class="pill pill-awaiting">${esc(I18N.t('sess.pillAwaiting'))}</span>`);
        }
        if (extraMin > 0) meta.push(`<span class="pill pill-extra">${esc(I18N.t(countKey('sess.extraMin', extraMin), { n: extraMin }))}</span>`);
        parts.push(`<div class="s-meta">${meta.join('<span class="dot">·</span>')}</div>`);

        // Run 71 (G13): on a GROUP class every student fills his own pre-class
        // form — `focus_by_student` lists each one who did (the class's own
        // student first), and each gets his own line, led by his name (through
        // userText — escaped and bidi-isolated, the portal's formatter). It
        // replaces the single line, which would repeat the first student's
        // answer. A one-student class (`focus_by_student` empty) renders the
        // shipped single line exactly as before. No new string.
        const byStudent = Array.isArray(a.focus_by_student) ? a.focus_by_student.filter(f => f && (f.focus || f.focus_note)) : [];
        if (byStudent.length) {
            for (const f of byStudent) {
                const label = f.focus ? focusLabel(f.focus) : '';
                parts.push(`<div class="s-focus">${userText(f.name || I18N.t('common.student'))} — <b>${esc(I18N.t('sess.askedFor'))}</b> ${esc(label)}` +
                    (f.focus_note ? ` — ${userText(f.focus_note)}` : '') + `</div>`);
            }
        } else if (a.focus || a.focus_note) {
            const label = a.focus ? focusLabel(a.focus) : '';
            parts.push(`<div class="s-focus"><b>${esc(I18N.t('sess.askedFor'))}</b> ${esc(label)}` +
                (a.focus_note ? ` — ${userText(a.focus_note)}` : '') + `</div>`);
        }
        // Run 37 — the class-length row (plan §4 E4). Rendered ONLY from the
        // server's own `length_check` state on a completed class: the ask (and
        // the same control the sheet uses, inline), his answer while the office
        // is still deciding, or the recorded length once it is settled. A
        // state this build does not know renders nothing rather than a guess.
        parts.push(lenCardRowHtml(a, status));
        if (awaiting) {
            const reason = String(a.teacher_decline_reason || '').trim();
            parts.push(`<div class="s-awaiting${declined ? ' declined' : ''}">${declined
                ? esc(I18N.t('sess.awaitingDeclined'))
                    + (reason ? `<br><span class="s-decline-reason">${esc(I18N.t('sess.yourReason', { reason: reason }))}</span>` : '')
                : esc(I18N.t('sess.awaitingApprove'))}</div>`);
            parts.push(approveActionsHtml(a.id, declined));
        }
        // Run 56: Join opens the meeting-terms sheet (never Meet directly), and
        // Copy link (owner D3) copies the SAME gated link — read from the card
        // in the tap itself, because Safari refuses a clipboard write that
        // follows an await (copyGateLink below).
        if (join) {
            parts.push(`<div class="s-actions s-join">` +
                `<button type="button" class="btn-join" data-meet-act="join" data-meet-id="${esc(a.id)}">${esc(I18N.t('sess.join'))}</button>` +
                `<button type="button" class="btn btn-ghost btn-copy" data-meet-act="copy" data-gate="${esc(join)}">${esc(I18N.t('meet.copy'))}</button>` +
                `</div>`);
        }

        return `<article class="s-card ${cls}${awaiting ? ' st-awaiting' : ''}${declined ? ' st-declined' : ''}${o.pinned ? ' pinned' : ''}" data-appt="${esc(a.id)}">${parts.join('')}</article>`;
    }

    // ══════════════ Run 65 — staff meetings (plan §9) ══════════════
    // The card at the top of this tab. ONE renderer, shared with the console:
    // /instructor/meetings.js (its header holds the rules). This file only hands
    // it the portal's own pieces — the two /api/instructor paths, his name, the
    // formatters (bidi isolation stays the FORMATTER's job), apiJson for the
    // list and meetCall for Join (401 → sign-in; a 403 that is not cross_site →
    // the takeover; everything else back to the card as { status, body }).
    // The server's bilingual words are shown verbatim, as everywhere in this
    // portal. Absent renderer ⇒ no card and no request (the page still opens).
    const mtgCard = (window.JamMeetingCard && $('mtgWrap')) ? window.JamMeetingCard.create({
        I18N: I18N,
        wrap: $('mtgWrap'),
        list: $('mtgList'),
        listPath: '/api/instructor/meetings',
        joinPath: (id) => '/api/instructor/meetings/' + encodeURIComponent(id) + '/join',
        self: () => ({ name: (me && me.teacher_name) || '', kind: 'teacher' }),
        fmt: { when: fmtWhen, min: fmtMin, time: fmtTime },
        getJson: apiJson,
        call: meetCall,
        serverText: (s) => s,
        toast: toast,
    }) : null;

    async function loadSchedule() {
        // Run 65: the staff meetings ride every schedule load (ONE extra GET —
        // AC-R0's permitted difference); the card fails quietly on its own.
        if (mtgCard) mtgCard.load();
        // Only say "Loading" when there is nothing on screen yet — a refresh of
        // an already-rendered list must not blank it out.
        $('schedLoading').hidden = schedLoaded;
        if (!schedLoaded) $('schedEmpty').hidden = true;
        try {
            const rows = await apiJson('/api/instructor/schedule?scope=' + encodeURIComponent(schedScope));
            schedule = Array.isArray(rows) ? rows : [];
            schedLoaded = true;
            renderSchedule();
        } catch (err) {
            $('schedLoading').hidden = true;
            if (isSilent(err)) return;
            $('schedEmpty').hidden = false;
            $('schedEmpty').textContent = err.message;
        }
    }

    function renderSchedule() {
        $('schedLoading').hidden = true;
        const list = $('schedList');
        if (!schedule.length) {
            list.innerHTML = '';
            $('schedEmpty').hidden = false;
            $('schedEmpty').textContent = schedScope === 'upcoming'
                ? I18N.t('sess.emptyUpcoming')
                : I18N.t('sess.emptyPast');
            return;
        }
        $('schedEmpty').hidden = true;
        list.innerHTML = schedule.map(a => sessionCard(a)).join('');
    }

    document.querySelectorAll('#scopeSeg .seg-btn').forEach(b => {
        b.addEventListener('click', () => {
            if (b.dataset.scope === schedScope) return;
            schedScope = b.dataset.scope;
            document.querySelectorAll('#scopeSeg .seg-btn')
                .forEach(x => x.classList.toggle('active', x === b));
            schedLoaded = false;
            $('schedList').innerHTML = '';
            loadSchedule();
        });
    });

    // ── Pinned session (notification deep link / calendar chip) ──
    // `quiet` — re-pinning after an action, where "it is not yours any more" is
    // a NORMAL outcome, not an error. Run 24 (D-E2 on Door B): a MANAGED
    // teacher's decline hands the session back to his manager, so it stops
    // being visible to him the instant the decline succeeds; warning "not
    // found" on top of the "you declined it" toast would read as a failure.
    // Close the pinned card instead.
    async function pinSession(id, label, opts) {
        const quiet = !!(opts && opts.quiet);
        const known = schedule.concat(calAppts).find(a => String(a.id) === String(id));
        if (known) { showPinned(known, label); return; }
        try {
            const a = await apiJson('/api/instructor/sessions/' + encodeURIComponent(id));
            showPinned(a, label);
        } catch (err) {
            if (isSilent(err)) return;
            if (quiet) { $('pinnedWrap').hidden = true; $('pinnedCard').innerHTML = ''; return; }
            toast(I18N.t('sess.notFound'), 'warn');
        }
    }
    function showPinned(a, label) {
        $('pinnedLabel').textContent = label || I18N.t('sess.session');
        $('pinnedCard').innerHTML = sessionCard(a, { pinned: true });
        $('pinnedWrap').hidden = false;
        if (currentTab() !== 'sessions') window.location.hash = '#sessions';
        $('pinnedWrap').scrollIntoView({ block: 'start', behavior: 'smooth' });
    }
    $('pinnedClose').addEventListener('click', () => {
        $('pinnedWrap').hidden = true;
        $('pinnedCard').innerHTML = '';
    });

    // ══════════════ Session offers (Run 20 — the AI pipeline, plan §16) ══════════════
    // A student asked for a class; the pipeline (or the office) offered it to
    // THIS teacher. He estimates the duration from presets and picks 1–5 start
    // times from a grid the SERVER computes from his own availability (decision
    // F5: GET /offers/:id/slots is the single source — never free typing), then
    // accepts — or declines with a note.
    // Shapes consumed (plan §14; restated in the run report as the AS-BUILT
    // CONTRACT so the seam step against the real service can diff them):
    //   GET  /offers → [{ id, status ('sent'|'accepted'|'declined'|'expired'|
    //        'withdrawn'|'booked'|'released'|'cancelled'), sent_at, expires_at, responded_at,
    //        subject, level, topics:[…], summary, language, duration_hint_min
    //        (the AI's own estimate — a hint, null in direct/dormant mode), student_name,
    //        preferred_slots:[{ date:'YYYY-MM-DD', band, time:'HH:MM'|null }],
    //        files:[{ id, name, size, mime, text_only, purged, purge_reason? }],
    //        duration_min, offered_slots:[iso…], teacher_note, appointment_id,
    //        hold_release_at }]                                (tolerates { offers })
    //   GET  /offers/:id → one row (404 when it is not his)
    //   GET  /offers/:id/files/:fileId → the bytes (410 once purged)
    //   GET  /offers/:id/slots?duration_min=N → { duration_min, days:[{ date,
    //        starts:[iso…], in_band:[iso…] }] }   (default range = the student's
    //        dates ∪ this week + next week; ≤ 21 days)
    //   POST /offers/:id/accept { duration_min, slots:[iso…], note? } → { success, offer }
    //   POST /offers/:id/decline { note? } → { success, offer }
    //   GET  /me → + offers_open (the tab badge before the list has loaded)
    // Rule 2 stands here exactly as on the session cards: no price, no phone, no
    // rating, no audit trail — the API sends none and nothing below renders one.
    // The student's first name is the only identity. A server 400/409 reason is
    // shown VERBATIM under the buttons (it is already one bilingual reason set).
    // A2: every offered start must be ≥ 2 hours out. The grid drops earlier
    // starts BEFORE they can be tapped, and the picks are re-checked at submit —
    // so the portal never offers a time the server will then refuse.

    const OFFER_PRESETS = [[60, 'offer.preset60'], [90, 'offer.preset90'], [120, 'offer.preset120'], [180, 'offer.preset180']];
    const OFFER_CUSTOM_MIN = 30, OFFER_CUSTOM_MAX = 480, OFFER_CUSTOM_STEP = 30;
    const OFFER_MAX_PICKS = 5;
    const OFFER_MUTED_MS = 24 * 60 * 60 * 1000;     // expired/withdrawn/declined/cancelled linger this long
    const OFFER_LIVE = { sent: 1, accepted: 1 };
    // Run 73 (plan §4.2 / R20) — `cancelled` is a ROUND ask whose request ended
    // without him: another teacher was chosen, the office closed the asking, or
    // the request was declined. The owner's wording (b3) is the only thing the
    // card says — "The student cancelled this request." — and nothing on it
    // names another teacher, a count or a "round". The same row also arrives
    // with `expires_at: null` while it is `sent` (no deadline, or one that has
    // passed — p11: that changes nothing), which renders "Please answer as soon
    // as you can" instead of a countdown (offerHeadHtml).
    const OFFER_MUTED = { expired: 1, withdrawn: 1, declined: 1, cancelled: 1 };
    const LEVEL_KEY = {
        primary: 'offer.levelPrimary', middle: 'offer.levelMiddle', high: 'offer.levelHigh',
        university: 'offer.levelUniversity', adult: 'offer.levelAdult', other: 'offer.levelOther',
    };
    function levelLabel(v) { return LEVEL_KEY[v] ? I18N.t(LEVEL_KEY[v]) : (v ? String(v) : ''); }
    // Org-local bands (materials.js BANDS): [from, to) hours. The SHORT form is
    // its own key rather than the long one split on ' · ' — the separator is a
    // rendering detail, not a contract, and the Arabic band names differ in
    // shape from the English ones.
    const BAND_SHORT_KEY = {
        morning: 'offer.bandShortMorning', afternoon: 'offer.bandShortAfternoon',
        evening: 'offer.bandShortEvening', night: 'offer.bandShortNight',
    };
    // ⚠ The band label carries a TIME RANGE, and a range inside an Arabic line
    // is exactly the R1 defect: "16:00-20:00" is two numbers around a neutral
    // dash, so UAX#9 resolves the dash to the paragraph's right-to-left
    // direction and the two ends swap. The hours are therefore data, joined by
    // the formatter, and never a literal inside the Arabic string.
    const BAND_HOURS = {
        morning: ['09:00', '12:00'], afternoon: ['12:00', '16:00'],
        evening: ['16:00', '20:00'], night: ['20:00', '23:00'],
    };
    function bandLabel(v) {
        if (!BAND_SHORT_KEY[v]) return v ? String(v) : '';
        const h = BAND_HOURS[v];
        return I18N.t('offer.bandLong', { short: I18N.t(BAND_SHORT_KEY[v]), range: fmtRange(h[0], h[1], '–') });
    }
    function bandShort(v) { return BAND_SHORT_KEY[v] ? I18N.t(BAND_SHORT_KEY[v]) : (v ? String(v) : ''); }
    const LANG_KEY = { en: 'offer.langEn', ar: 'offer.langAr' };

    let offers = [];              // every row the server sent (all statuses)
    let offersLoaded = false;
    let offersInflight = null;    // one GET at a time; a deep link awaits the same promise
    const offerUi = {};           // per offer id — the teacher's in-progress choices
    let offersRenderKey = '';     // (id:status) census of the last render, so a poll re-renders only on a real change

    function uiFor(id) {
        if (!offerUi[id]) {
            offerUi[id] = {
                duration: null, customOpen: false, customVal: '',
                grid: null,          // { dur, days:{ 'YYYY-MM-DD': { starts:[iso], in_band:[iso] } } }
                gridLoading: false, gridErr: '',
                picks: [],           // iso instants, ≤ OFFER_MAX_PICKS
                // Run 23 (owner ruling O-B) — null until the first render, then
                // true by DEFAULT: "any time in my working hours". `false` is
                // the one-tap narrowing that preserves today's flow exactly.
                // Left null here rather than defaulted, because the default
                // depends on whether he HAS bookable hours and `me` may not have
                // been read when this object is created.
                anyTime: null,
                otherOpen: {},       // preferred date → "other times that day" expanded
                weekOpen: false, weekDay: '',
                note: '', declining: false, declineNote: '',
                busy: false, err: '', pinned: false, forceShow: false,
            };
        }
        return offerUi[id];
    }
    function offerRows(data) {
        return Array.isArray(data) ? data
            : (data && Array.isArray(data.offers)) ? data.offers : [];
    }
    // ── Arabic number agreement (i18n.js header, mechanism (a)) ──────────────
    // A counted noun in Arabic changes with its number: 1 -> ساعة واحدة,
    // 2 -> the DUAL ساعتين, 3-10 -> the plural of paucity N ساعات, and 11+
    // (and 0, and any fraction) -> back to the singular, N ساعة. One rule, one
    // implementation; hoursKey/minsKey exist so the CALL SITES read as what they
    // are counting. English carries the identical wording in all four variants,
    // so nothing about the English rendering moves.
    function countKey(base, n) {
        if (!Number.isInteger(n)) return base;
        if (n === 1) return base + '1';
        if (n === 2) return base + '2';
        if (n >= 3 && n <= 10) return base + 'Few';
        return base;
    }
    function hoursKey(base, h) { return countKey(base, h); }
    function minsKey(base, m) { return countKey(base, m); }
    // The two halves of a duration, each agreeing with its own number, joined by
    // a key that is nothing but the join. Composing beats a combinatorial
    // dictionary: four hour variants times four minute variants would be sixteen
    // keys per sentence, in two languages, for every sentence that names both.
    function hoursPart(h) { return I18N.t(hoursKey('fmt.hours', h), { n: h }); }
    function minsPart(m) { return I18N.t(minsKey('fmt.min', m), { n: m }); }
    function hoursAndMins(h, m) {
        return I18N.t('fmt.hoursAndMin', { hours: hoursPart(h), minutes: minsPart(m) });
    }

    // ⚠ The I18N.iso() below wraps a string that t() has ALREADY isolated at its
    // {n}/{hours}/{minutes} placeholders, so in Arabic these nest two or three
    // isolates deep. That is deliberate and correct, not redundancy to tidy
    // away: t()'s isolation protects the NUMBER inside our sentence, and the
    // formatter's protects the WHOLE rendered unit inside whatever sentence the
    // caller drops it into — two different jobs at two different levels. UAX#9
    // allows 125 levels of nesting; deleting "the redundant one" reintroduces
    // the defect A1 exists to prevent, at whichever of the ~61 call sites the
    // deleter was not looking at. Every fmt* below follows the same rule.
    function fmtDur(min) {
        const m = Number(min) || 0;
        if (!m || !Number.isFinite(m)) return I18N.iso(String(min == null ? '' : min));
        // 60 and 30 both printed "<m/60> h" before this run; one branch now.
        if (m % 30 === 0) return I18N.iso(hoursPart(m / 60));
        // m % 30 !== 0 and m > 60, so the minute half here is never zero.
        if (m > 60) return I18N.iso(hoursAndMins(Math.floor(m / 60), m % 60));
        return I18N.iso(minsPart(m));
    }
    function fmtSize(bytes) {
        const n = Number(bytes) || 0;
        if (n >= 1024 * 1024) return I18N.iso(I18N.t('fmt.mb', { n: (n / (1024 * 1024)).toFixed(1) }));
        if (n >= 1024) return I18N.iso(I18N.t('fmt.kb', { n: Math.round(n / 1024) }));
        return n ? I18N.iso(I18N.t('fmt.b', { n: n })) : '';
    }
    function fileKind(f) {
        const mime = String(f.mime || '');
        const name = String(f.name || '').toLowerCase();
        if (mime === 'application/pdf' || /\.pdf$/.test(name)) return I18N.t('offer.kindPdf');
        if (mime.indexOf('image/') === 0 || /\.(jpe?g|png|webp)$/.test(name)) return I18N.t('offer.kindPhoto');
        if (/wordprocessingml|msword/.test(mime) || /\.docx?$/.test(name)) return I18N.t('offer.kindWord');
        if (/presentationml|powerpoint/.test(mime) || /\.pptx?$/.test(name)) return I18N.t('offer.kindPowerpoint');
        return I18N.t('offer.kindFile');
    }
    // ⚠ The countdown's "has it run out?" question is asked by countdownExpired,
    // NEVER by comparing the rendered text: that text is now translated AND
    // bidi-isolated, so a string comparison would silently stop re-reading the
    // offer list the moment an offer expired.
    function countdownExpired(v) {
        const left = new Date(v).getTime() - Date.now();
        return !isNaN(left) && left <= 0;
    }
    function fmtCountdown(v) {
        const left = new Date(v).getTime() - Date.now();
        if (isNaN(left)) return '';
        if (left <= 0) return I18N.iso(I18N.t('offer.timeUp'));
        const mins = Math.ceil(left / 60000);
        // ⚠ The minute half is printed even when it is zero ("Answer within 2 h
        // 0 min"). That reads oddly, and it is how the shipped English already
        // reads at an exact hour — the English rendering of this run must not
        // move, so the oddity is preserved rather than fixed here. Change it
        // only as a deliberate copy change, in both languages at once.
        const dur = mins >= 60
            ? hoursAndMins(Math.floor(mins / 60), mins % 60)
            : minsPart(mins);
        return I18N.iso(I18N.t('offer.answerWithin', { dur: dur }));
    }
    // A2 — selectable = at least the minimum notice from now (re-evaluated at
    // every render and again at submit, because time passes while the page is
    // open).
    // ⚠ Run 23, amendment A7/A12: a lead-time constant used to sit
    // right here, spelling the two-hour floor out again — a SECOND definition of
    // a server constant, in a browser, which is exactly how two numbers drift.
    // The value is now served on /me (`min_notice_min`) from availability.js's
    // single definition site, and nothing in this file re-types it. Keep it that
    // way: the A12 grep over public/instructor/ must stay empty.
    // A missing value falls back to 0 rather than to a guessed 2 hours: the grid
    // is already filtered server-side, so 0 can never OFFER a start the server
    // excluded — it only drops this belt, and the accept re-checks anyway. A
    // hard-coded fallback would quietly resurrect the drift this removed.
    function minLeadMs() {
        const n = Number(me && me.min_notice_min);
        return Number.isFinite(n) && n > 0 ? n * 60000 : 0;
    }
    function selectable(iso) {
        const t = new Date(iso).getTime();
        return !isNaN(t) && t >= Date.now() + minLeadMs();
    }
    function offerTerminalAt(o) {
        return o.responded_at || o.expires_at || o.sent_at || null;
    }
    // sent/accepted always; expired/withdrawn/declined once, muted, for 24 h;
    // booked/released never (the session shows in Upcoming with its own card).
    function offerVisible(o) {
        if (OFFER_LIVE[o.status]) return true;
        if (!OFFER_MUTED[o.status]) return false;
        if (offerUi[o.id] && offerUi[o.id].forceShow) return true;
        const t = new Date(offerTerminalAt(o) || 0).getTime();
        return !isNaN(t) && Date.now() - t < OFFER_MUTED_MS;
    }
    // Run 73: a `sent` round ask whose deadline passes keeps its status and
    // loses its `expires_at` — a real change of what the card says (the clock
    // gives way to "please answer as soon as you can"), so it is part of the
    // key. An AI offer always carries a deadline, so its key is unchanged.
    function offersKey(list) {
        return list.map(o => `${o.id}:${o.status}${o.status === 'sent' && !o.expires_at ? ':soon' : ''}`).join('|');
    }

    function refreshOfferBadge() {
        const offersN = offersLoaded
            ? offers.filter(o => o.status === 'sent').length
            : Number(me && me.offers_open) || 0;
        // Run 37: a completed class still waiting for his length answer is the
        // other thing on this tab that wants something from him, so it counts
        // in the SAME badge — one number on My sessions, never two.
        const n = offersN + lenOpenCount;
        const el = $('offerTabBadge');
        el.hidden = n <= 0;
        el.textContent = n > 99 ? '99+' : String(n);
    }

    function loadOffers(force) {
        if (offersInflight) return offersInflight;
        offersInflight = (async () => {
            try {
                const data = await apiJson('/api/instructor/offers');
                offers = offerRows(data);
                offersLoaded = true;
                refreshOfferBadge();
                // A 30-second poll must not wipe a half-made choice: re-render
                // only when an offer appeared, vanished or changed state.
                const key = offersKey(offers.filter(offerVisible));
                if (force || key !== offersRenderKey) renderOffers();
            } catch (err) {
                if (!isSilent(err) && !offersLoaded) {
                    $('offersWrap').hidden = false;
                    $('offersList').innerHTML = `<p class="muted">${esc(err.message)}</p>`;
                }
            } finally {
                offersInflight = null;
            }
        })();
        return offersInflight;
    }

    // ── Card pieces ──
    function offerHeadHtml(o) {
        const st = String(o.status || '');
        const level = levelLabel(o.level);
        let clock = '';
        if (st === 'sent' && !o.expires_at) {
            // Run 73: no deadline to count down to — and nothing for the minute
            // tick to re-render (no data-countdown on this span).
            clock = `<span class="offer-clock">${esc(I18N.t('offer.answerSoon'))}</span>`;
        } else if (st === 'sent') {
            clock = `<span class="offer-clock" data-countdown="${esc(o.expires_at || '')}">${esc(fmtCountdown(o.expires_at))}</span>`;
        } else if (st === 'accepted') {
            clock = `<span class="pill pill-completed">${esc(I18N.t('offer.timesSent'))}</span>`;
        } else if (st === 'expired') {
            clock = `<span class="pill pill-cancelled">${esc(I18N.t('offer.expired'))}</span>`;
        } else if (st === 'withdrawn') {
            clock = `<span class="pill pill-cancelled">${esc(I18N.t('offer.withdrawn'))}</span>`;
        } else if (st === 'declined') {
            clock = `<span class="pill pill-declined">${esc(I18N.t('offer.youDeclined'))}</span>`;
        } else if (st === 'cancelled') {
            clock = `<span class="pill pill-cancelled">${esc(I18N.t('offer.statusCancelled'))}</span>`;
        }
        return `<div class="offer-head">
            <div class="offer-title">📚 <b>${userText(o.subject || I18N.t('offer.subjectFallback'))}</b>${level ? ` <span class="pill pill-level">${esc(level)}</span>` : ''}</div>
            ${clock}
        </div>
        <div class="s-who">${I18N.t('offer.for', { name: '<b>' + userText(o.student_name || I18N.t('offer.aStudent')) + '</b>' })}</div>`;
    }
    function offerNeedsHtml(o) {
        const topics = (Array.isArray(o.topics) ? o.topics : []).map(t => String(t == null ? '' : t).trim()).filter(Boolean);
        const lk = LANG_KEY[String(o.language || '').toLowerCase()];
        const lang = o.language ? (lk ? I18N.t(lk) : String(o.language)) : '';
        const summary = String(o.summary || '').trim();
        if (!summary && !topics.length && !lang) return '';
        return `<div class="offer-block">
            <div class="offer-label">${esc(I18N.t('offer.needsLabel'))}</div>
            ${summary ? `<p class="offer-summary">${esc(summary)}</p>` : ''}
            ${topics.length ? `<div class="topic-row">${topics.map(t => `<span class="topic-chip">${esc(t)}</span>`).join('')}</div>` : ''}
            ${lang ? `<div class="muted small offer-lang">${esc(I18N.t('offer.taughtIn', { lang: lang }))}</div>` : ''}
        </div>`;
    }
    function offerFilesHtml(o) {
        const files = Array.isArray(o.files) ? o.files : [];
        const items = files.map(f => {
            const kind = fileKind(f);
            const size = fmtSize(f.size);
            if (f.purged) {
                const why = f.purge_reason === 'backup_omitted'
                    ? I18N.t('offer.purgedBackup')
                    : I18N.t('offer.purged90');
                return `<li class="offer-file purged"><span class="offer-file-name">📎 ${fileName(f.name || I18N.t('offer.fileFallback'))}</span>
                    <span class="muted small">${esc(kind)}${size ? ` · ${esc(size)}` : ''} · ${esc(why)}</span></li>`;
            }
            const url = `/api/instructor/offers/${encodeURIComponent(o.id)}/files/${encodeURIComponent(f.id)}`;
            return `<li class="offer-file"><a class="offer-file-name" href="${esc(url)}" target="_blank" rel="noopener">📎 ${fileName(f.name || I18N.t('offer.fileFallback'))}</a>
                <span class="muted small">${esc(kind)}${size ? ` · ${esc(size)}` : ''}</span></li>`;
        });
        return `<div class="offer-block">
            <div class="offer-label">${esc(I18N.t('offer.materialsLabel'))}</div>
            ${items.length ? `<ul class="offer-files">${items.join('')}</ul>`
                : `<p class="muted small">${esc(I18N.t('offer.noFiles'))}</p>`}
        </div>`;
    }
    function prefLine(p) {
        const band = bandLabel(p.band);
        const bits = [fmtYmd(p.date, false, true)];
        if (band) bits.push(band);
        if (p.time) bits.push(I18N.t('offer.around', { time: p.time }));
        return bits.map(esc).join(' · ');
    }
    // ⚠ Run 31 / amendment A16 — 'offer.noPrefs' BECAME UNTRUE FOR HALF THE
    // REQUESTS. When a student asks Jam3ah to choose his teacher, the app no
    // longer asks him when he prefers at all — he picks a time once a teacher is
    // settled — so "no preference given" reads as "he was asked and shrugged",
    // and a teacher who believes that reads the request wrong. `request_mode` is
    // the server's own `session_requests.mode`; a 'direct' request still has the
    // preferred-times step and keeps the shipped line, byte for byte.
    function offerPrefsHtml(o) {
        const prefs = (Array.isArray(o.preferred_slots) ? o.preferred_slots : []).filter(p => p && p.date);
        const emptyKey = String(o.request_mode || '') === 'ai' ? 'offer.noPrefsAi' : 'offer.noPrefs';
        return `<div class="offer-block">
            <div class="offer-label">${esc(I18N.t('offer.prefsLabel'))}</div>
            ${prefs.length ? `<ul class="offer-prefs">${prefs.map(p => `<li>${prefLine(p)}</li>`).join('')}</ul>`
                : `<p class="muted small">${esc(I18N.t(emptyKey))}</p>`}
        </div>`;
    }

    // ── Run 31, LANE 1 — the student already chose (plan §3.10) ──
    // He picked this teacher, this length and a start inside this teacher's OWN
    // published working hours, so there is nothing to estimate and nothing to
    // propose: the whole answer is one button. `pick_mode` is the SERVER's
    // derivation (aipipeline.offerPickMode) — never re-derived here.
    // ⚠ Every time and duration goes through the shipped formatters (fmtYmd /
    // fmtTime / fmtDur), which are what apply the bidi isolation: Run 22's A1
    // makes that a property of the formatter and never a call-site duty, so
    // nothing below builds a date or a number by hand.
    function offerPickedHtml(o) {
        const iso = o.student_pick_start;
        const when = `${fmtYmd(ymdOrg(iso), false, true)} · ${fmtTime(iso)}`;
        return `<div class="offer-block">
            <div class="offer-label">${esc(I18N.t('offer.studentPicked'))}</div>
            <p class="offer-summary"><b>${esc(when)}</b></p>
            ${o.duration_min ? `<p class="muted small">${esc(I18N.t('offer.pickLength', { dur: fmtDur(o.duration_min) }))}</p>` : ''}
        </div>`;
    }
    function offerConfirmActionsHtml(o, ui) {
        if (ui.declining) return offerActionsHtml(o, ui);   // the shipped decline form, unchanged
        return `<div class="offer-step">
            <label class="offer-sublabel" for="offerNote-${esc(o.id)}">${esc(I18N.t('offer.noteLabel'))}</label>
            <textarea id="offerNote-${esc(o.id)}" class="offer-note" rows="2" maxlength="500" data-ofield="note" placeholder="${esc(I18N.t('offer.notePlaceholder'))}">${esc(ui.note)}</textarea>
        </div>
        <div class="s-actions offer-actions">
            <button type="button" class="btn btn-primary" data-oact="confirm-pick" ${ui.busy ? 'disabled' : ''}>${esc(I18N.t('offer.confirmPick'))}</button>
            <button type="button" class="btn btn-ghost" data-oact="decline" ${ui.busy ? 'disabled' : ''}>${esc(I18N.t('offer.declineBtn'))}</button>
        </div>`;
    }

    // ── Step 1: the estimate ──
    function estimateHtml(o, ui) {
        const chips = OFFER_PRESETS.map(([min, key]) =>
            `<button type="button" class="preset-chip${ui.duration === min ? ' active' : ''}" data-oact="preset" data-min="${min}" aria-pressed="${ui.duration === min}">${esc(I18N.t(key))}</button>`);
        const isCustom = ui.duration != null && !OFFER_PRESETS.some(p => p[0] === ui.duration);
        const customLabel = isCustom && durationUsable(ui)
            ? esc(I18N.t('offer.customChange', { dur: fmtDur(ui.duration) }))
            : esc(I18N.t('offer.custom'));
        chips.push(`<button type="button" class="preset-chip${isCustom || ui.customOpen ? ' active' : ''}" data-oact="custom" aria-pressed="${isCustom || ui.customOpen}">${customLabel}</button>`);
        const hint = Number(o.duration_hint_min);
        return `<div class="offer-step">
            <div class="offer-label">${esc(I18N.t('offer.step1'))}</div>
            <div class="preset-row">${chips.join('')}</div>
            ${Number.isFinite(hint) && hint > 0 ? `<p class="hint offer-hint-ai">${esc(I18N.t('offer.aiHint', { dur: fmtDur(hint) }))}</p>` : ''}
            ${ui.customOpen ? `<div class="custom-row">
                <label class="fld"><span>${esc(I18N.t('offer.customLabel', { min: OFFER_CUSTOM_MIN, max: OFFER_CUSTOM_MAX, step: OFFER_CUSTOM_STEP }))}</span>
                    <input type="number" inputmode="numeric" min="${OFFER_CUSTOM_MIN}" max="${OFFER_CUSTOM_MAX}" step="${OFFER_CUSTOM_STEP}"
                           data-ofield="custom" value="${esc(ui.customVal)}" placeholder="${esc(I18N.t('offer.customPlaceholder'))}"></label>
                <button type="button" class="btn btn-ghost" data-oact="custom-apply">${esc(I18N.t('offer.customApply'))}</button>
            </div>` : ''}
        </div>`;
    }

    // ── Step 2: the grid (F5) ──
    function slotChip(iso, ui, inBand) {
        const on = ui.picks.indexOf(iso) >= 0;
        return `<button type="button" class="slot-chip${on ? ' active' : ''}${inBand ? ' in-band' : ''}" data-oact="slot" data-iso="${esc(iso)}" aria-pressed="${on}">${esc(fmtTime(iso))}</button>`;
    }
    function dayStarts(ui, date) {
        const d = ui.grid && ui.grid.days[date];
        if (!d) return { starts: [], inBand: [] };
        const starts = (d.starts || []).filter(selectable);
        const inSet = {};
        (d.in_band || []).forEach(x => { inSet[x] = 1; });
        return { starts, inBand: starts.filter(x => inSet[x]) };
    }
    function preferredDaysHtml(o, ui) {
        const prefs = (Array.isArray(o.preferred_slots) ? o.preferred_slots : []).filter(p => p && p.date);
        const seen = {};
        const blocks = [];
        prefs.forEach(p => {
            if (seen[p.date]) return;
            seen[p.date] = 1;
            const { starts, inBand } = dayStarts(ui, p.date);
            const bands = prefs.filter(x => x.date === p.date).map(x => x.band).filter(Boolean);
            const bandTxt = bands.map(bandShort).join(I18N.t('offer.bandJoin'));
            const inBandSet = {};
            inBand.forEach(x => { inBandSet[x] = 1; });
            const others = starts.filter(x => !inBandSet[x]);
            const open = !!ui.otherOpen[p.date];
            let body;
            if (!starts.length) {
                body = `<p class="muted small">${esc(I18N.t('offer.dayNoFreeBusy'))}</p>`;
            } else {
                const bandName = bandTxt || I18N.t('offer.bandFallback');
                body = inBand.length
                    ? `<div class="slot-chips">${inBand.map(x => slotChip(x, ui, true)).join('')}</div>`
                    : `<p class="muted small">${esc(others.length
                        ? I18N.t('offer.nothingInBandMore', { band: bandName })
                        : I18N.t('offer.nothingInBand', { band: bandName }))}</p>`;
                if (others.length) {
                    body += inBand.length
                        ? `<button type="button" class="link-btn" data-oact="toggle-other" data-date="${esc(p.date)}">${esc(open
                            ? I18N.t('offer.hideOther', { n: others.length })
                            : I18N.t('offer.otherTimes', { n: others.length }))}</button>`
                        : '';
                    if (open || !inBand.length) body += `<div class="slot-chips other">${others.map(x => slotChip(x, ui, false)).join('')}</div>`;
                }
            }
            blocks.push(`<div class="slot-day" data-date="${esc(p.date)}">
                <div class="slot-day-head">${esc(fmtYmd(p.date, false, true))} <span class="pill pill-pref">${esc(bandTxt
                    ? I18N.t('offer.studentsChoiceBand', { band: bandTxt })
                    : I18N.t('offer.studentsChoice'))}</span></div>
                ${body}
            </div>`);
        });
        return blocks.join('');
    }
    function weekStripHtml(o, ui) {
        const start = dateFromYmd(me && me.week_start);
        if (!start) return '';
        const today = ymdOrg(new Date().toISOString());
        const names = dayNames();
        const rows = [[], []];
        for (let i = 0; i < 14; i++) {
            const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
            const ymd = ymdLocal(d);
            const past = ymd < today;
            const { starts } = dayStarts(ui, ymd);
            const n = past ? 0 : starts.length;
            const active = ui.weekDay === ymd;
            rows[i < 7 ? 0 : 1].push(`<button type="button" class="wday-chip${active ? ' active' : ''}${!n ? ' none' : ''}" data-oact="week-day" data-date="${esc(ymd)}" ${past || !n ? 'disabled' : ''} aria-pressed="${active}">
                <span class="wday-name">${esc(names[d.getDay()])}</span><span class="wday-num">${d.getDate()}</span><span class="wday-n">${esc(past ? '—' : n ? I18N.t('offer.freeCount', { n: n }) : I18N.t('offer.noneShort'))}</span>
            </button>`);
        }
        let dayHtml = '';
        if (ui.weekDay) {
            const { starts, inBand } = dayStarts(ui, ui.weekDay);
            const inSet = {};
            inBand.forEach(x => { inSet[x] = 1; });
            dayHtml = `<div class="slot-day" data-date="${esc(ui.weekDay)}">
                <div class="slot-day-head">${esc(fmtYmd(ui.weekDay, false, true))}</div>
                ${starts.length ? `<div class="slot-chips">${starts.map(x => slotChip(x, ui, !!inSet[x])).join('')}</div>`
                    : `<p class="muted small">${esc(I18N.t('offer.dayNoFree'))}</p>`}
            </div>`;
        } else {
            dayHtml = `<p class="muted small">${esc(I18N.t('offer.tapDay'))}</p>`;
        }
        return `<div class="week-pick">
            <div class="offer-sublabel">${esc(I18N.t('offer.thisWeek'))}</div>
            <div class="wday-row">${rows[0].join('')}</div>
            <div class="offer-sublabel">${esc(I18N.t('offer.nextWeek'))}</div>
            <div class="wday-row">${rows[1].join('')}</div>
            ${dayHtml}
        </div>`;
    }
    function picksHtml(ui) {
        if (!ui.picks.length) return '';
        const sorted = ui.picks.slice().sort();
        return `<div class="picks">
            <div class="offer-sublabel">${esc(I18N.t('offer.yourTimes'))}</div>
            <div class="picks-list">${sorted.map(iso => `<span class="pick-chip">${esc(fmtYmd(ymdOrg(iso), false, true))} · ${esc(fmtTime(iso))}
                <button type="button" class="pick-x" data-oact="slot" data-iso="${esc(iso)}" aria-label="${esc(I18N.t('offer.removeTime'))}">✕</button></span>`).join('')}</div>
        </div>`;
    }
    // Run 23 (seam S5 / owner ruling O-B). "Any time in my working hours" is
    // the DEFAULT answer: he submits an empty `slots` list and the STUDENT picks
    // any free start inside his declared hours.
    // ⚠ It is gated on `hours_bookable`, never on `hours_set` (amendment A2). A
    // teacher who saved an EMPTY template has answered — so the nudge is gone —
    // but has nothing to open, and letting him through here would hand the
    // student the legacy 08:00–23:00 grid across four weeks. The server refuses
    // the same case with the same sentence; this only keeps him from tapping a
    // button that cannot work.
    function anyTimeAllowed() { return !!(me && me.hours_bookable); }
    function anyTimeOn(ui) {
        return ui.anyTime === null ? anyTimeAllowed() : (ui.anyTime && anyTimeAllowed());
    }
    function whenHtml(o, ui) {
        const on = anyTimeOn(ui);
        const allowed = anyTimeAllowed();
        const chips = `<div class="preset-row mode-row">
            <button type="button" class="preset-chip${on ? ' active' : ''}" data-oact="mode-any" aria-pressed="${on}" ${allowed ? '' : 'disabled'}>${esc(I18N.t('offer.modeAny'))}</button>
            <button type="button" class="preset-chip${on ? '' : ' active'}" data-oact="mode-pick" aria-pressed="${!on}">${esc(I18N.t('offer.modePick'))}</button>
        </div>`;
        const needs = allowed ? '' : `<p class="hint offer-hint-warn">${esc(I18N.t('offer.anyNeedsHours'))}
            <a class="link-btn" href="#hours">${esc(I18N.t('offer.anySetHours'))}</a></p>`;
        // ⚠ The label is rendered ONLY in the whole-calendar mode, and that is
        // not a style choice. In the narrowing mode the grid below keeps its
        // shipped "2 · Pick 1 to 5 start times" heading, so labelling the chips
        // "2 · When can you teach it?" as well put TWO steps numbered 2 on one
        // card — found by reading the rendered page at 390px, not by any
        // assertion. The chips are self-describing and sit directly under
        // step 1, so unlabelled they read as "or…".
        if (!on) return `<div class="offer-step mode-only">${chips}${needs}</div>`;
        return `<div class="offer-step">
            <div class="offer-label">${esc(I18N.t('offer.step2Any'))}</div>
            ${chips}
            <p class="hint offer-hint">${esc(I18N.t('offer.anyHint'))}</p>
        </div>`;
    }
    function gridHtml(o, ui) {
        const counter = `<span class="offer-counter${ui.picks.length >= OFFER_MAX_PICKS ? ' full' : ''}">${esc(I18N.t('offer.counter', { n: ui.picks.length, max: OFFER_MAX_PICKS }))}</span>`;
        let body;
        if (!ui.duration) {
            body = `<p class="muted small">${esc(I18N.t('offer.chooseDurationFirst'))}</p>`;
        } else if (ui.gridLoading) {
            body = `<p class="muted small">${esc(I18N.t('offer.findingTimes'))}</p>`;
        } else if (ui.gridErr) {
            // The server's reason, verbatim (a refused custom length lands here).
            body = `<p class="err">${esc(ui.gridErr)}</p><button type="button" class="link-btn" data-oact="grid-retry">${esc(I18N.t('offer.retry'))}</button>`;
        } else if (!ui.grid) {
            body = '';
        } else {
            const anyFree = Object.keys(ui.grid.days).some(d => dayStarts(ui, d).starts.length > 0);
            const prefHtml = preferredDaysHtml(o, ui);
            if (!anyFree) {
                body = `<p class="muted small">${esc(I18N.t('offer.noFreeAtLength'))}</p>`;
            } else {
                body = prefHtml
                    + (ui.weekOpen
                        ? weekStripHtml(o, ui)
                        : `<button type="button" class="btn btn-ghost btn-block" data-oact="other-times">${esc(prefHtml ? I18N.t('offer.noneOfThese') : I18N.t('offer.pickFromWeek'))}</button>`);
            }
            body += picksHtml(ui);
        }
        return `<div class="offer-step">
            <div class="offer-label">${esc(I18N.t('offer.step2', { max: OFFER_MAX_PICKS }))} ${counter}</div>
            <p class="hint offer-hint">${esc(I18N.t('offer.step2Hint'))}</p>
            ${body}
        </div>`;
    }

    function offerActionsHtml(o, ui) {
        if (ui.declining) {
            return `<div class="decline-form" data-offer="${esc(o.id)}">
                <label for="offerDecline-${esc(o.id)}">${esc(I18N.t('offer.declineLabel'))}</label>
                <textarea id="offerDecline-${esc(o.id)}" rows="2" maxlength="500" data-ofield="declineNote" placeholder="${esc(I18N.t('offer.declinePlaceholder'))}">${esc(ui.declineNote)}</textarea>
                <div class="s-actions">
                    <button type="button" class="btn btn-ghost" data-oact="decline-back" ${ui.busy ? 'disabled' : ''}>${esc(I18N.t('offer.declineBack'))}</button>
                    <button type="button" class="btn btn-danger" data-oact="decline-confirm" ${ui.busy ? 'disabled' : ''}>${esc(I18N.t('offer.declineConfirm'))}</button>
                </div>
            </div>`;
        }
        // In "any time" mode a length is the only thing he still owes — there
        // are no picks to make, so requiring one would lock the default answer.
        const any = anyTimeOn(ui);
        const ready = !!ui.duration && !ui.busy && (any || (durationUsable(ui) && ui.picks.length > 0));
        const submitLabel = ui.busy ? I18N.t('offer.sending') : (any ? I18N.t('offer.submitAny') : I18N.t('offer.submit'));
        return `<div class="offer-step">
            <label class="offer-sublabel" for="offerNote-${esc(o.id)}">${esc(I18N.t('offer.noteLabel'))}</label>
            <textarea id="offerNote-${esc(o.id)}" class="offer-note" rows="2" maxlength="500" data-ofield="note" placeholder="${esc(I18N.t('offer.notePlaceholder'))}">${esc(ui.note)}</textarea>
        </div>
        <div class="s-actions offer-actions">
            <button type="button" class="btn btn-primary" data-oact="submit" ${ready ? '' : 'disabled'}>${esc(submitLabel)}</button>
            <button type="button" class="btn btn-ghost" data-oact="decline" ${ui.busy ? 'disabled' : ''}>${esc(I18N.t('offer.declineBtn'))}</button>
        </div>`;
    }

    function offerCard(o) {
        const ui = uiFor(o.id);
        const st = String(o.status || '');
        const parts = [offerHeadHtml(o)];
        if (st === 'sent' && o.pick_mode === 'confirm') {
            // ⚠ LANE 1 (Run 31). The preferred-times block is deliberately absent:
            // the student did not express a preference, he named THE time, and
            // printing "when the student prefers" above the time he chose would
            // be two answers to one question. The estimate and the grid are gone
            // for the same reason — there is nothing left to estimate or propose.
            // ⚠ LANE 2 below is TODAY'S FLOW, BYTE FOR BYTE.
            parts.push(offerNeedsHtml(o), offerFilesHtml(o), offerPickedHtml(o),
                offerConfirmActionsHtml(o, ui), `<p class="err" data-oerr>${esc(ui.err)}</p>`);
        } else if (st === 'sent') {
            parts.push(offerNeedsHtml(o), offerFilesHtml(o), offerPrefsHtml(o),
                estimateHtml(o, ui), whenHtml(o, ui));
            // In "any time" mode the grid is not merely hidden — it is not
            // rendered, so a stale chip cannot be tapped from under it.
            if (!anyTimeOn(ui)) parts.push(gridHtml(o, ui));
            parts.push(offerActionsHtml(o, ui), `<p class="err" data-oerr>${esc(ui.err)}</p>`);
        } else if (st === 'accepted') {
            const slots = (Array.isArray(o.offered_slots) ? o.offered_slots : []).slice().sort();
            parts.push(offerNeedsHtml(o), offerFilesHtml(o));
            // Run 23 (seam S5): `all_hours` is the server's derived answer to
            // "did he open his whole calendar". Never inferred from an empty
            // slot list here — a 'sent' offer has an empty list too and means
            // nothing of the sort.
            const allHours = !!o.all_hours;
            parts.push(`<div class="offer-block offer-waiting">
                <div class="offer-label">${esc(I18N.t('offer.yourAnswer'))}</div>
                <p class="offer-summary">${o.duration_min ? I18N.t('offer.answerDur', { dur: '<b>' + esc(fmtDur(o.duration_min)) + '</b>' }) : ''}${esc(allHours ? I18N.t('offer.answerAllHours') : I18N.t(countKey('offer.answerTimes', slots.length), { n: slots.length }))}</p>
                <ul class="offer-prefs">${allHours ? '' : slots.map(iso => `<li>${esc(fmtYmd(ymdOrg(iso), false, true))} · ${esc(fmtTime(iso))}</li>`).join('')}</ul>
                ${o.teacher_note ? `<p class="muted small">${esc(I18N.t('offer.yourNote', { note: o.teacher_note }))}</p>` : ''}
                <div class="s-awaiting">${esc(I18N.t('offer.waitingStudent'))}</div>
            </div>`);
        } else {
            const line = st === 'expired'
                ? I18N.t('offer.lineExpired')
                : st === 'withdrawn'
                    ? I18N.t('offer.lineWithdrawn')
                    : st === 'cancelled'
                        ? I18N.t('offer.cancelledLine')
                        : (o.teacher_note
                            ? I18N.t('offer.lineDeclinedReason', { note: o.teacher_note })
                            : I18N.t('offer.lineDeclined'));
            parts.push(`<div class="offer-block"><p class="muted small">${esc(line)}</p></div>`);
        }
        return `<article class="s-card offer-card st-offer-${esc(st || 'sent')}${ui.pinned ? ' pinned' : ''}" data-offer="${esc(o.id)}">${parts.join('')}</article>`;
    }

    const OFFER_ORDER = { sent: 0, accepted: 1 };
    function offerSort(a, b) {
        const ra = OFFER_ORDER[a.status] != null ? OFFER_ORDER[a.status] : 2;
        const rb = OFFER_ORDER[b.status] != null ? OFFER_ORDER[b.status] : 2;
        if (ra !== rb) return ra - rb;
        if (ra === 0) {
            // Soonest deadline first. Run 73: a round ask may have NO deadline
            // (expires_at null — `new Date(null)` would be 1970 and float it to
            // the top); the dated ones come first, then the undated, newest first.
            const ea = a.expires_at ? new Date(a.expires_at).getTime() : NaN;
            const eb = b.expires_at ? new Date(b.expires_at).getTime() : NaN;
            if (!isNaN(ea) && !isNaN(eb)) return ea - eb;
            if (isNaN(ea) !== isNaN(eb)) return isNaN(ea) ? 1 : -1;
            return new Date(b.sent_at || 0) - new Date(a.sent_at || 0);
        }
        return new Date(offerTerminalAt(b) || 0) - new Date(offerTerminalAt(a) || 0); // newest first
    }
    function renderOffers() {
        // Waiting for HIS answer first (soonest deadline on top), then the ones
        // waiting for the student, then the muted tail — whatever order the
        // server grouped them in.
        const visible = offers.filter(offerVisible).sort(offerSort);
        offersRenderKey = offersKey(visible);
        const wrap = $('offersWrap');
        if (!visible.length) {
            wrap.hidden = true;
            $('offersList').innerHTML = '';
            return;
        }
        const open = visible.filter(o => o.status === 'sent').length;
        $('offersCount').textContent = open ? I18N.t('offer.waitingCount', { n: open }) : '';
        // ⚠ Run 31 — THE SECTION LEAD IS A LANE-2 INSTRUCTION, and above a
        // lane-1 card it is simply false. `sess.offersLead` reads "Say how long
        // it needs and pick the times you can teach — the student chooses one";
        // in pick mode there is no length to say, no times to pick, and one
        // button. Shown exactly when a card it DESCRIBES is on screen, which is
        // honest by construction and needs no new string (E1 owns i18n.js and
        // the owner's copy gate is closed). Found by reading the rendered page
        // at 390 px, not in the diff.
        const lead = document.querySelector('.offers-lead');
        if (lead) lead.hidden = !visible.some(o => o.status === 'sent' && o.pick_mode !== 'confirm');
        $('offersList').innerHTML = visible.map(offerCard).join('');
        wrap.hidden = false;
    }
    function rerenderOffer(id) {
        const o = offers.find(x => String(x.id) === String(id));
        const el = $('offersList').querySelector(`.offer-card[data-offer="${CSS.escape(String(id))}"]`);
        if (!o || !el) { renderOffers(); return; }
        el.outerHTML = offerCard(o);
    }

    // ── The grid fetch: ONE call per (offer, duration). ──
    async function ensureGrid(o) {
        const ui = uiFor(o.id);
        if (!ui.duration) return;
        if (ui.grid && ui.grid.dur === ui.duration) return;
        ui.grid = null;
        ui.gridErr = '';
        ui.gridLoading = true;
        ui.weekDay = '';
        rerenderOffer(o.id);
        const dur = ui.duration;
        try {
            const data = await apiJson(`/api/instructor/offers/${encodeURIComponent(o.id)}/slots?duration_min=${encodeURIComponent(dur)}`);
            if (ui.duration !== dur) return; // he changed his mind while it loaded
            const days = {};
            const list = data && Array.isArray(data.days) ? data.days : [];
            list.forEach(d => {
                if (!d || !d.date) return;
                days[d.date] = {
                    starts: Array.isArray(d.starts) ? d.starts.slice() : [],
                    in_band: Array.isArray(d.in_band) ? d.in_band.slice() : [],
                };
            });
            ui.grid = { dur, days };
            // No preferred dates → the week strip IS the grid; open it at once
            // instead of asking for a tap that has only one answer.
            if (!(Array.isArray(o.preferred_slots) && o.preferred_slots.some(p => p && p.date))) ui.weekOpen = true;
            // A pick made at another length may not be free at this one — keep
            // only the picks the new grid still offers.
            const all = {};
            Object.keys(days).forEach(k => days[k].starts.forEach(x => { all[x] = 1; }));
            ui.picks = ui.picks.filter(x => all[x] && selectable(x));
        } catch (err) {
            if (isSilent(err)) return;
            ui.gridErr = err.message;
        } finally {
            if (ui.duration === dur) ui.gridLoading = false;
        }
        rerenderOffer(o.id);
    }

    function setDuration(o, min) {
        const ui = uiFor(o.id);
        ui.err = '';
        ui.customOpen = false;
        if (ui.duration === min) return;
        ui.duration = min;
        // Run 23: in "any time" mode there is no grid on screen, so fetching one
        // would be a round trip nobody reads. Switching to "only these times"
        // fetches it then (see the mode-pick case), which is also what keeps the
        // DEFAULT answer a single tap.
        if (anyTimeOn(ui)) rerenderOffer(o.id);
        else ensureGrid(o);
    }
    // A duration the server refused (400 on /slots) is not usable: clear it so
    // the grid says "choose first" again once the reason has been read.
    function durationUsable(ui) {
        return !!ui.duration && !ui.gridErr;
    }

    async function submitOffer(o, btn) {
        const ui = uiFor(o.id);
        ui.err = '';
        if (!ui.duration) { ui.err = I18N.t('offer.errDuration'); rerenderOffer(o.id); return; }
        // Run 23 (seam S5): "any time in my working hours" submits an EMPTY
        // slot list — the pipeline's own signal for it. The lead-time re-check
        // below is meaningless there (there are no picks to go stale), and the
        // server re-reads his hours at accept time anyway.
        const any = anyTimeOn(ui);
        let stillOk = [];
        if (!any) {
            // The lead-time re-check: the page may have been open for a while.
            stillOk = ui.picks.filter(selectable);
            if (stillOk.length !== ui.picks.length) {
                ui.picks = stillOk;
                ui.err = I18N.t('offer.errLead');
                rerenderOffer(o.id);
                return;
            }
            if (!stillOk.length) { ui.err = I18N.t('offer.errPickOne'); rerenderOffer(o.id); return; }
        }
        ui.busy = true;
        if (btn) btn.disabled = true;
        rerenderOffer(o.id);
        try {
            const data = await postJson(`/api/instructor/offers/${encodeURIComponent(o.id)}/accept`, {
                duration_min: ui.duration,
                slots: any ? [] : stillOk.slice().sort(),
                note: ui.note.trim(),
            });
            ui.busy = false;
            applyOfferResponse(o.id, data);
            toast(I18N.t('offer.sentToast'), 'ok');
        } catch (err) {
            ui.busy = false;
            if (isSilent(err)) return;
            ui.err = err.message; // the server's reason, verbatim
            // "No longer free" → the grid is stale: fetch it again and drop the
            // dead pick, so the next tap cannot repeat the same refusal.
            ui.grid = null;
            await ensureGrid(o);
            rerenderOffer(o.id);
            // "No longer open" → the office withdrew it or it expired meanwhile:
            // re-read the list (re-renders only if the state really changed).
            loadOffers(false);
        }
    }
    // ── Run 31, LANE 1 — one button, and it BOOKS THE CLASS ──
    // No client-side pre-validation, exactly as submitOffer does none: every
    // refusal is aipipeline.teacherConfirmPick's sentence, shown verbatim (the
    // slot taken meanwhile, the start now under the two-hour minimum notice, the
    // offer withdrawn or expired). The toast is `sess.approvedToast` — the
    // SHIPPED wording of the other surface where this teacher says yes to a
    // specific class at a specific time — and it is literally true here:
    // postBookFromPipeline fires the student's "session confirmed" push inside
    // this call, so "the student is told now" is what actually happens.
    async function confirmPick(o, btn) {
        const ui = uiFor(o.id);
        ui.err = '';
        ui.busy = true;
        if (btn) btn.disabled = true;
        rerenderOffer(o.id);
        try {
            const data = await postJson(`/api/instructor/offers/${encodeURIComponent(o.id)}/confirm-pick`,
                ui.note.trim() ? { note: ui.note.trim() } : {});
            ui.busy = false;
            applyOfferResponse(o.id, data);
            toast(I18N.t('sess.approvedToast'), 'ok');
            // The class exists from this moment: the schedule, the month grid and
            // the pinned card all show it, and none of them would without this.
            schedLoaded = false; loadSchedule(); loadCalendar();
        } catch (err) {
            ui.busy = false;
            if (isSilent(err)) return;
            ui.err = err.message;         // the server's reason, verbatim
            rerenderOffer(o.id);
            // "Someone took that time" / "no longer open" → the row's real state
            // is on the server: re-read rather than leave a dead button.
            loadOffers(false);
        }
    }
    async function declineOffer(o, btn) {
        const ui = uiFor(o.id);
        ui.err = '';
        ui.busy = true;
        if (btn) btn.disabled = true;
        try {
            const data = await postJson(`/api/instructor/offers/${encodeURIComponent(o.id)}/decline`,
                ui.declineNote.trim() ? { note: ui.declineNote.trim() } : {});
            ui.busy = false;
            ui.declining = false;
            ui.forceShow = true; // he just did this — keep the muted card until the next reload
            applyOfferResponse(o.id, data);
            toast(I18N.t('offer.declinedToast'));
        } catch (err) {
            ui.busy = false;
            if (isSilent(err)) return;
            ui.err = err.message;
            rerenderOffer(o.id);
            loadOffers(false);
        }
    }
    // Both actions re-render from the server's answer (never from a guess).
    function applyOfferResponse(id, data) {
        const off = data && data.offer && data.offer.id ? data.offer : null;
        if (off) {
            const i = offers.findIndex(x => String(x.id) === String(id));
            if (i >= 0) offers[i] = Object.assign({}, offers[i], off);
            else offers.push(off);
            refreshOfferBadge();
            renderOffers();
        } else {
            loadOffers(true);
        }
    }

    function onOfferClick(e) {
        const btn = e.target.closest && e.target.closest('[data-oact]');
        if (!btn) return;
        const card = btn.closest('.offer-card');
        if (!card) return;
        const o = offers.find(x => String(x.id) === String(card.dataset.offer));
        if (!o) return;
        const ui = uiFor(o.id);
        const act = btn.dataset.oact;
        if (ui.busy && act !== 'toggle-other') return;
        switch (act) {
            case 'preset':
                setDuration(o, Number(btn.dataset.min));
                break;
            case 'custom':
                ui.customOpen = !ui.customOpen;
                ui.err = '';
                rerenderOffer(o.id);
                if (ui.customOpen) {
                    const inp = $('offersList').querySelector(`.offer-card[data-offer="${CSS.escape(String(o.id))}"] input[data-ofield="custom"]`);
                    if (inp) inp.focus();
                }
                break;
            case 'custom-apply': {
                // No client-side re-wording of the server's rule: whatever he
                // typed goes to GET /slots, whose 400 is the pipeline's exact
                // sentence, shown under the grid.
                const raw = String(ui.customVal).trim();
                const n = raw === '' ? NaN : Number(raw);
                if (!raw) { ui.err = I18N.t('offer.errMinutes'); rerenderOffer(o.id); return; }
                setDuration(o, Number.isFinite(n) ? n : raw);
                break;
            }
            case 'mode-any':
                if (!anyTimeAllowed()) break;      // the chip is disabled, but never trust the DOM
                ui.anyTime = true;
                ui.err = '';
                rerenderOffer(o.id);
                break;
            case 'mode-pick':
                ui.anyTime = false;
                ui.err = '';
                rerenderOffer(o.id);
                // The grid is only fetched once he actually needs it, which is
                // also why "any time" costs no round trip at all.
                if (ui.duration) ensureGrid(o);
                else rerenderOffer(o.id);
                break;
            case 'grid-retry':
                ui.grid = null;
                ensureGrid(o);
                break;
            case 'toggle-other':
                ui.otherOpen[btn.dataset.date] = !ui.otherOpen[btn.dataset.date];
                rerenderOffer(o.id);
                break;
            case 'other-times':
                ui.weekOpen = true;
                rerenderOffer(o.id);
                break;
            case 'week-day':
                ui.weekDay = btn.dataset.date;
                rerenderOffer(o.id);
                break;
            case 'slot': {
                const iso = btn.dataset.iso;
                const i = ui.picks.indexOf(iso);
                ui.err = '';
                if (i >= 0) ui.picks.splice(i, 1);
                else if (ui.picks.length >= OFFER_MAX_PICKS) {
                    ui.err = I18N.t('offer.errMax', { max: OFFER_MAX_PICKS });
                } else if (!selectable(iso)) {
                    ui.err = I18N.t('offer.errSlotLead');
                } else ui.picks.push(iso);
                rerenderOffer(o.id);
                break;
            }
            case 'submit':
                submitOffer(o, btn);
                break;
            case 'confirm-pick':
                confirmPick(o, btn);
                break;
            case 'decline':
                ui.declining = true;
                ui.err = '';
                rerenderOffer(o.id);
                { const ta = document.getElementById('offerDecline-' + o.id); if (ta) ta.focus(); }
                break;
            case 'decline-back':
                ui.declining = false;
                rerenderOffer(o.id);
                break;
            case 'decline-confirm':
                declineOffer(o, btn);
                break;
            default:
                break;
        }
    }
    $('offersList').addEventListener('click', onOfferClick);
    // Typed text lives in offerUi so a re-render (a chip tap, a poll) never eats it.
    $('offersList').addEventListener('input', e => {
        const el = e.target;
        if (!el || !el.dataset || !el.dataset.ofield) return;
        const card = el.closest('.offer-card');
        if (!card) return;
        const ui = uiFor(card.dataset.offer);
        if (el.dataset.ofield === 'note') ui.note = el.value;
        else if (el.dataset.ofield === 'declineNote') ui.declineNote = el.value;
        else if (el.dataset.ofield === 'custom') ui.customVal = el.value;
    });
    $('offersList').addEventListener('keydown', e => {
        if (e.key === 'Enter' && e.target && e.target.dataset && e.target.dataset.ofield === 'custom') {
            e.preventDefault();
            const btn = e.target.closest('.custom-row') && e.target.closest('.custom-row').querySelector('[data-oact="custom-apply"]');
            if (btn) btn.click();
        }
    });

    // The clock on every open offer, once a minute; when one runs out the list
    // is re-read so the server's own verdict (expired) replaces the countdown.
    setInterval(() => {
        if (halted) return;
        let ran = false;
        document.querySelectorAll('.offer-clock[data-countdown]').forEach(el => {
            el.textContent = fmtCountdown(el.dataset.countdown);
            if (countdownExpired(el.dataset.countdown)) ran = true;
        });
        if (ran) loadOffers(false);
    }, 30000);

    // ── ?offer=<id> — the teacher's push (📚 New session offer / expired /
    //    withdrawn) lands here: consumed once at boot, exactly like ?appt=. ──
    async function pinOffer(id) {
        await loadOffers(false);
        let o = offers.find(x => String(x.id) === String(id));
        if (!o) {
            // Older than the list window, or not his — the server says which (404).
            try {
                o = await apiJson('/api/instructor/offers/' + encodeURIComponent(id));
            } catch (err) {
                if (isSilent(err)) return;
                toast(I18N.t('offer.notFound'), 'warn');
                return;
            }
            if (!o || !o.id) { toast(I18N.t('offer.notFound'), 'warn'); return; }
            if (!offers.some(x => String(x.id) === String(o.id))) offers.push(o);
        }
        const ui = uiFor(o.id);
        ui.pinned = true;
        ui.forceShow = true; // an expired/withdrawn one is shown once, muted, because he tapped it
        renderOffers();
        if (currentTab() !== 'sessions') window.location.hash = '#sessions';
        const el = $('offersList').querySelector(`.offer-card[data-offer="${CSS.escape(String(o.id))}"]`);
        if (el) el.scrollIntoView({ block: 'start', behavior: 'smooth' });
    }

    // ══════════════ Run 37 — the class-length check (owner decisions B1–B8) ══════════════
    // After every class the server asks THIS teacher how long it really was: a
    // push at class end (deep link ?lencheck=<id>) and a sheet that opens on his
    // next visit while any class is still unanswered. He answers once — as
    // booked, shorter or longer, plus the minutes — and the server compares the
    // answer with Google Meet attendance; the office decides the rest. Nothing
    // here is money (a length is hours), and nothing here re-implements a rule:
    // the 15–480 range is the server's own floor/ceiling (parseDuration), the
    // check below only spares him a round trip.
    // Shapes consumed (plan §5 / planning/run37-contract.md; restated in the
    // run report as the AS-BUILT seam so the real-service step can diff them):
    //   GET  /me → + length_checks_open (int)       — the badge before the list loads
    //   GET  /length-checks → { items:[{ id, student_name, subject, starts_at,
    //        booked_min }] }                          — his `asked` classes, newest first
    //   POST /sessions/:id/length { minutes }        — integer 15–480
    //        → { success, session }                  (session = the schedule row shape)
    //        409 when the class is not waiting for his answer; 404 when it is not his
    //   sessionShape.length_check → { state ('none'|'asked'|'answered'|'review'|'done'),
    //        booked_min, teacher_min, recorded_min }
    //   deep link /instructor?lencheck=<id>          — consumed once at boot, like ?appt=
    // Rule 2 stands: the student's NAME is the only identity on the sheet.

    const LEN_MIN = 15, LEN_MAX = 480, LEN_STEP = 5;
    let lenItems = [];            // the open asks, newest first (the server's order)
    let lenLoaded = false;
    let lenInflight = null;       // one GET at a time; a deep link awaits the same promise
    let lenOpenCount = 0;         // me.length_checks_open until the list has loaded
    let lenDismissed = false;     // "Later" — closed until the next open of the portal
    let lenRenderKey = '';        // (id) census of the last sheet render — a poll re-renders only on a change
    const lenUi = {};             // per appointment id — his in-progress answer

    function lenUiFor(id) {
        if (!lenUi[id]) {
            lenUi[id] = {
                mode: null,       // 'booked' | 'shorter' | 'longer'
                val: '',          // the typed minutes (kept across re-renders)
                booked: 0,        // the booked minutes the control was last rendered with
                open: false,      // the inline control on the session card
                busy: false, err: '', pinned: false,
            };
        }
        return lenUi[id];
    }
    function lenKey(list) { return list.map(x => String(x.id)).join('|'); }

    // ── The control: three chips, the minutes field, Send. ONE renderer for the
    //    sheet's cards and the inline row on a session card. ──
    function lenControlHtml(id, bookedMin, ui) {
        const booked = Math.round(Number(bookedMin)) || 0;
        ui.booked = booked;
        // The booked length goes through fmtMin — the fmt.min count family —
        // so the Arabic noun agrees with its number and the value arrives
        // isolated; the key itself carries no number (amendment A8).
        const chips = [
            ['booked', I18N.t('len.sameAsBooked', { booked: fmtMin(booked) })],
            ['shorter', I18N.t('len.shorter')],
            ['longer', I18N.t('len.longer')],
        ].map(([m, label]) => `<button type="button" class="preset-chip${ui.mode === m ? ' active' : ''}" data-lact="mode" data-mode="${m}" aria-pressed="${ui.mode === m}" ${ui.busy ? 'disabled' : ''}>${esc(label)}</button>`).join('');
        const typed = ui.mode === 'shorter' || ui.mode === 'longer';
        const field = typed ? `<div class="custom-row len-row">
                <label class="fld"><span>${esc(I18N.t('len.minutesLabel'))}</span>
                    <input type="number" inputmode="numeric" min="${LEN_MIN}" max="${LEN_MAX}" step="${LEN_STEP}"
                           data-lfield="minutes" value="${esc(ui.val)}" ${ui.busy ? 'disabled' : ''}></label>
            </div>` : '';
        const canSend = !!ui.mode && !ui.busy;
        return `<div class="len-control" data-len="${esc(id)}">
            <div class="preset-row">${chips}</div>
            ${field}
            <div class="s-actions len-actions">
                <button type="button" class="btn btn-primary" data-lact="send" ${canSend ? '' : 'disabled'}>${esc(I18N.t('len.send'))}</button>
            </div>
            <p class="err" data-lerr>${esc(ui.err)}</p>
        </div>`;
    }

    // The row on a COMPLETED session card, from the server's own state.
    function lenCardRowHtml(a, status) {
        const lc = a && a.length_check;
        if (status !== 'completed' || !lc || typeof lc !== 'object') return '';
        const ui = lenUiFor(a.id);
        if (lc.state === 'asked') {
            return `<div class="len-wrap">
                <button type="button" class="len-ask-btn${ui.open ? ' open' : ''}" data-lact="toggle" data-len="${esc(a.id)}" aria-expanded="${ui.open ? 'true' : 'false'}">${esc(I18N.t('len.cardAsk'))}</button>
                ${ui.open ? lenControlHtml(a.id, lc.booked_min, ui) : ''}
            </div>`;
        }
        const teacherMin = Math.round(Number(lc.teacher_min)) || 0;
        const recordedMin = Math.round(Number(lc.recorded_min)) || 0;
        if ((lc.state === 'answered' || lc.state === 'review') && teacherMin > 0) {
            return `<div class="len-line">${esc(I18N.t('len.cardAnswered', { dur: fmtMin(teacherMin) }))}</div>`;
        }
        if (lc.state === 'done' && recordedMin > 0) {
            return `<div class="len-line len-done">${esc(I18N.t('len.cardDone', { recorded: fmtMin(recordedMin) }))}</div>`;
        }
        return '';
    }

    // One card on the sheet: the subject (if any), the question, the control.
    function lenAskCardHtml(item) {
        const ui = lenUiFor(item.id);
        // ONE isolated run for the date-time (see fmtDayTime): it is a value
        // inside this sentence, and a nested "[day] · [time]" renders backwards.
        return `<article class="s-card st-completed len-card${ui.pinned ? ' pinned' : ''}" data-len-card="${esc(item.id)}">
            ${item.subject ? `<div class="s-meta">${userText(item.subject)}</div>` : ''}
            <p class="len-q">${I18N.t('len.ask', {
                name: '<b>' + userText(item.student_name || I18N.t('common.student')) + '</b>',
                when: esc(fmtDayTime(item.starts_at)), booked: esc(fmtMin(item.booked_min)),
            })}</p>
            ${lenControlHtml(item.id, item.booked_min, ui)}
        </article>`;
    }

    function lenSheetOpen() { return !$('lenSheet').hidden; }
    function closeLenSheet() {
        const sheet = $('lenSheet');
        if (sheet.hidden) return;
        sheet.hidden = true;
        document.body.classList.remove('len-sheet-open');
        $('lenSheetList').innerHTML = '';
        lenRenderKey = '';
    }
    // Opens (or refreshes) the sheet when there is something to ask and he has
    // not said "Later"; closes it when the last ask is answered.
    function renderLenSheet() {
        if (!lenItems.length || lenDismissed) { closeLenSheet(); return; }
        const sheet = $('lenSheet');
        const wasOpen = !sheet.hidden;
        $('lenSheetList').innerHTML = lenItems.map(lenAskCardHtml).join('');
        lenRenderKey = lenKey(lenItems);
        if (wasOpen) return;
        sheet.hidden = false;
        document.body.classList.add('len-sheet-open');
        // F1: the sheet is an OVERLAY — it never changes the tab underneath
        // it. (It used to write `#sessions` here, which navigated a teacher who
        // arrived on his messages or hours away from them; the ?lencheck= deep
        // link still lands on #sessions, set at boot like ?appt=.)
        // Focus lands on the first answer, so a keyboard (or a screen reader)
        // starts inside the dialog rather than on the page under it.
        const first = sheet.querySelector('[data-lact="mode"]');
        if (first) { try { first.focus({ preventScroll: true }); } catch (_) { first.focus(); } }
    }
    function dismissLenSheet() {
        lenDismissed = true;
        closeLenSheet();
    }

    function loadLengthChecks(force) {
        if (lenInflight) return lenInflight;
        lenInflight = (async () => {
            try {
                const data = await apiJson('/api/instructor/length-checks');
                lenItems = (data && Array.isArray(data.items)) ? data.items.filter(x => x && x.id) : [];
                lenLoaded = true;
                lenOpenCount = lenItems.length;
                refreshOfferBadge();
                // A 30-second poll must not wipe a half-typed answer: an OPEN
                // sheet re-renders only when an ask appeared or vanished (the
                // typed value survives either way — it lives in lenUi).
                if (lenSheetOpen() && (force || lenKey(lenItems) !== lenRenderKey)) renderLenSheet();
            } catch (err) {
                if (isSilent(err)) throw err;
                // Keep the last known list; the next poll retries.
            } finally {
                lenInflight = null;
            }
        })();
        return lenInflight;
    }

    // ── ?lencheck=<id> — the push (⏱ How long was your class?) lands here. ──
    // If that class is still waiting, the sheet opens with it FIRST. If it is
    // not (he answered from another device, or the office already decided),
    // the session card is pinned instead: it carries "You answered …" or
    // "Recorded length …", which is the honest answer to the tap. A foreign id
    // answers 404 there → sess.notFound (rule 2: never 403, never a hint).
    async function openLenCheck(id) {
        try { await loadLengthChecks(false); } catch (err) { if (isSilent(err)) return; }
        const item = lenItems.find(x => String(x.id) === String(id));
        if (item) {
            lenDismissed = false;
            lenUiFor(item.id).pinned = true;
            lenItems = [item].concat(lenItems.filter(x => x !== item));
            renderLenSheet();
            return;
        }
        pinSession(id, I18N.t('sess.pinnedLabel'));
    }

    // Every surface that shows this class re-draws from the same state.
    function rerenderLen(id) {
        if (lenSheetOpen()) {
            const el = $('lenSheetList').querySelector(`.len-card[data-len-card="${CSS.escape(String(id))}"]`);
            const item = lenItems.find(x => String(x.id) === String(id));
            if (el && item) el.outerHTML = lenAskCardHtml(item);
        }
        if (schedLoaded) renderSchedule();
        const pinned = $('pinnedCard').querySelector(`[data-appt="${CSS.escape(String(id))}"]`);
        if (pinned) {
            const a = schedule.concat(calAppts).find(x => String(x.id) === String(id));
            if (a) $('pinnedCard').innerHTML = sessionCard(a, { pinned: true });
        }
    }
    // The minutes field inside the surface he is actually using: the sheet
    // while it is open (it is modal), the card otherwise.
    function focusLenInput(id) {
        const root = lenSheetOpen() ? $('lenSheet') : document;
        const inp = root.querySelector(`.len-control[data-len="${CSS.escape(String(id))}"] input[data-lfield="minutes"]`);
        if (inp) { try { inp.focus({ preventScroll: false }); } catch (_) { inp.focus(); } }
    }

    async function sendLength(id, btn) {
        const ui = lenUiFor(id);
        if (ui.busy) return;
        ui.err = '';
        let minutes;
        if (ui.mode === 'booked') minutes = ui.booked;
        else {
            const raw = String(ui.val).trim();
            minutes = raw === '' ? NaN : Number(raw);
        }
        if (!Number.isInteger(minutes) || minutes < LEN_MIN || minutes > LEN_MAX) {
            ui.err = I18N.t('len.errRange');
            rerenderLen(id);
            focusLenInput(id);
            return;
        }
        ui.busy = true;
        if (btn) btn.disabled = true;
        rerenderLen(id);
        try {
            const data = await postJson(`/api/instructor/sessions/${encodeURIComponent(id)}/length`, { minutes: minutes });
            ui.busy = false;
            ui.open = false;
            applyLengthAnswer(id, data && data.session);
            toast(I18N.t('len.sentToast'), 'ok');
        } catch (err) {
            ui.busy = false;
            if (isSilent(err)) return;
            ui.err = err.message;   // the server's reason, verbatim (one bilingual set)
            rerenderLen(id);
            // "not waiting for your answer" → the list is stale (answered elsewhere,
            // or the office decided): re-read it and the schedule rather than
            // leave a dead Send.
            loadLengthChecks(true);
            if (schedLoaded) loadSchedule();
        }
    }
    // Re-render from the server's answer, never from a guess: the schedule row,
    // the month grid's copy and the pinned card all take the returned shape.
    function applyLengthAnswer(id, session) {
        lenItems = lenItems.filter(x => String(x.id) !== String(id));
        if (lenLoaded) lenOpenCount = lenItems.length;
        else lenOpenCount = Math.max(0, lenOpenCount - 1);
        refreshOfferBadge();
        if (session && session.id) {
            [schedule, calAppts].forEach(list => {
                const i = list.findIndex(a => String(a.id) === String(session.id));
                if (i >= 0) list[i] = Object.assign({}, list[i], session);
            });
        } else if (schedLoaded) {
            loadSchedule();
        }
        rerenderLen(id);
        renderLenSheet();   // closes itself once nothing is left to ask
    }

    function onLenClick(e) {
        const btn = e.target.closest && e.target.closest('[data-lact]');
        if (!btn) return;
        // The toggle row carries its own id; the chips and Send sit inside the
        // control, which carries it for them.
        const ctl = btn.closest('.len-control');
        const id = btn.dataset.len || (ctl && ctl.dataset.len);
        if (!id) return;
        const ui = lenUiFor(id);
        const act = btn.dataset.lact;
        if (ui.busy) return;
        switch (act) {
            case 'toggle':
                ui.open = !ui.open;
                ui.err = '';
                rerenderLen(id);
                break;
            case 'mode':
                ui.mode = btn.dataset.mode;
                ui.err = '';
                rerenderLen(id);
                if (ui.mode !== 'booked') focusLenInput(id);
                break;
            case 'send':
                sendLength(id, btn);
                break;
            default:
                break;
        }
    }
    function onLenInput(e) {
        const el = e.target;
        if (!el || !el.dataset || el.dataset.lfield !== 'minutes') return;
        const host = el.closest('.len-control');
        if (!host) return;
        lenUiFor(host.dataset.len).val = el.value;
    }
    function onLenKeydown(e) {
        if (e.key !== 'Enter' || !e.target || !e.target.dataset || e.target.dataset.lfield !== 'minutes') return;
        e.preventDefault();
        const host = e.target.closest('.len-control');
        const send = host && host.querySelector('[data-lact="send"]');
        if (send && !send.disabled) send.click();
    }
    ['lenSheetList', 'schedList', 'pinnedCard'].forEach(id => {
        $(id).addEventListener('click', onLenClick);
        $(id).addEventListener('input', onLenInput);
        $(id).addEventListener('keydown', onLenKeydown);
    });
    $('lenLaterBtn').addEventListener('click', dismissLenSheet);
    $('lenBackdrop').addEventListener('click', dismissLenSheet);
    document.addEventListener('keydown', e => {
        if (e.key === 'Escape' && lenSheetOpen()) dismissLenSheet();
    });

    // ══════════════ Run 56 — Join, Copy link and the meeting-terms sheet ══════════════
    // Owner (2026-10-27): the teacher accepts HIS terms before every Google Meet
    // join and every acceptance is recorded (D1/D2); a live countdown holds entry
    // until N minutes before the start, enforced on the server with server time
    // (D6); and "beside the joining button … a (copy link) button (the link also
    // need to be the terms and condition)" (D3).
    //
    // ⚠ THIS PORTAL NEVER HOLDS THE RAW MEET LINK BEFORE ACCEPT. The schedule
    // carries `gate_url` (his own token URL, plan §4.4); the only Meet URL this
    // file ever sees is the `meet_url` of a 200 from POST …/meeting/accept, and
    // it goes into ONE anchor the teacher taps (P12: a window.open after an
    // awaited fetch is pop-up-blocked, so the tap IS the gesture; inside the
    // staff native app that tap reaches mobile/App.js's Linking.openURL, which
    // opens the Meet app — no mobile/ change).
    //
    // Rules this block keeps (each pinned by run56-portal.test.js):
    //  1. textContent ONLY. The terms are staff-editable free text and the
    //     names are user text; nothing between this banner and the month
    //     calendar writes markup.
    //  2. SERVER TIME (P7). Every GET answers server_now; the device clock is
    //     only ever read through the offset (the midpoint of the round trip).
    //     Accept is enabled when the clock ARMS it AND the latest fetch answered
    //     `open` — never by a clock alone, so a device set an hour ahead
    //     changes nothing.
    //  3. R6. When the clock reaches opens_at the sheet re-fetches; an answer
    //     that still says too_early retries at opens_at − server_now + 250 ms
    //     from THAT answer, at most MEET_ZERO_TRIES fetches per crossing, so
    //     the GET limiter can never trip. It never waits for the 5-minute
    //     re-sync.
    //  4. One Accept in flight. The button stays disabled until it answers, so
    //     one press writes at most one acceptance row (D2 counts rows).
    //  5. One sheet at a time; a tab change, Escape, the ✕ or the backdrop
    //     closes it, and an answer that arrives for a closed sheet is dropped.
    //  6. (Run 58, bbb-contract §5.2/§5.3; F1 LOW-1) A class in Jam3ah's own
    //     classroom (payload `room: 'bbb'`): HIS Accept is what opens the room
    //     on the classroom server. When that server does not answer (503
    //     room_down, no row written) the sheet WAITS and the retry is HIS ACCEPT
    //     ITSELF, re-sent on a back-off — the 503's retry_ms first, then doubling,
    //     capped at a minute (public/form/meet.js's teacher rule); a 429 on a
    //     retry waits its Retry-After first. ⚠ A TEACHER's GET can never tell
    //     him the server is back: meetgate asks the box for STUDENTS only, so his
    //     GET answers `open` throughout an outage. The first shipped version
    //     polled that GET every retry_ms and re-Accepted on each `open` — one
    //     Accept every 10 s, 30 in 5 minutes, i.e. the route's whole
    //     30-per-10-minutes limit, locking him out of his own room for up to
    //     5 minutes after the box returned. Now a 10-minute outage costs ~12
    //     Accepts. A GET while he waits (the 5-minute re-sync, a visibility
    //     change) only re-syncs the clock and the terms: new terms end the wait
    //     (consent is per version), a gone class ends it, anything else keeps the
    //     room_down words on screen. The link then appears for his tap (a
    //     window.open after an await is pop-up-blocked — rule P12 above,
    //     unchanged). He never reads waiting_teacher (a STUDENT's state). The
    //     anchor reads "Enter the class" for a classroom class and Run 56's
    //     "Open Google Meet" for a legacy Meet class (amendment A1) — `room`
    //     decides nothing else.
    const MEET_TICK_MS = 250;
    const MEET_REFRESH_MS = 5 * 60 * 1000;      // P7: re-sync every 5 minutes
    const MEET_ZERO_TRIES = 5;                  // R6: fetches per zero crossing
    const MEET_ZERO_PAD_MS = 250;               // R6: opens_at − server_now + 250 ms
    // A refusal code → the sentence this portal renders for it (clients render
    // from the CODE; the server's bilingual `error` is only a fallback).
    const MEET_STATE_KEY = {
        ended: 'meet.ended', cancelled: 'meet.cancelled',
        no_link: 'meet.noLink', awaiting: 'meet.awaiting',
        room_down: 'meet.roomDown',   // Run 58 — the classroom server did not answer
    };
    // Run 58 — a lobby interval: the SERVER's retry_ms (a 429's Retry-After
    // first), clamped to [1 s, 5 min]; 10 s when an answer carries none. The
    // twin of student-app/src/logic/meetingGate.js lobbyDelay. Here it sizes the
    // FIRST Accept retry and a Retry-After wait (rule 6); the back-off doubles it.
    const MEET_LOBBY_DEFAULT_MS = 10000;
    const MEET_TEACHER_RETRY_CAP_MS = 60000;   // F1 (LOW-1): his Accept is re-sent at most a minute apart
    function meetLobbyDelay(retryMs, retryAfterSec) {
        const clamp = ms => Math.min(5 * 60 * 1000, Math.max(1000, ms));
        const ra = Number(retryAfterSec);
        if (Number.isFinite(ra) && ra > 0) return clamp(Math.ceil(ra) * 1000);
        const r = Number(retryMs);
        if (Number.isFinite(r) && r > 0) return clamp(Math.round(r));
        return MEET_LOBBY_DEFAULT_MS;
    }
    const meet = {
        id: null,          // the class whose sheet is open
        gen: 0,            // bumped on every open/close — a late answer for an older sheet is dropped
        p: null,           // the latest GET payload (plan §4.1)
        offset: 0,         // server − device, ms
        phase: 'idle',     // loading | gate | accepted | error
        err: '',           // the line shown in phase 'error'
        acceptErr: '',     // a failed Accept, shown until the next attempt or answer
        notice: false,     // "the terms were just updated"
        showLang: 'ar',    // which language the terms are shown in
        fetching: false, inflight: false,
        zeroTries: 0, zeroTimer: null, stuck: false, endFetched: false,
        tickTimer: null, syncTimer: null,
        meetUrl: '',
        // Run 58 — the classroom wait: null, or { versionId (the terms he
        // accepted — every automatic retry carries it), retryMs (the 503's
        // retry_ms, the first delay), delay (the current back-off, 0 before the
        // first retry) }. retryTimer is the ONE pending automatic Accept.
        lobby: null, retryTimer: null,
    };

    // <run56-meet-clock> — PURE: no DOM, no fetch, no timers. run56-portal.test.js
    // lifts the text between these two markers and runs it against the shared
    // fixture student-app/tests/fixtures/meetgate-clock-cases.json — ONE rule,
    // three runtimes (the gate page, the app, this portal). Change the rule
    // there first.
    function meetOffset(serverNow, sentLocal, recvLocal) {
        const s = Date.parse(serverNow);
        if (!Number.isFinite(s) || !Number.isFinite(sentLocal) || !Number.isFinite(recvLocal)) return 0;
        return s - (sentLocal + recvLocal) / 2;
    }
    // CEIL to the second, so the countdown never shows 00:00:00 while time remains.
    function meetParts(ms) {
        const total = Math.ceil(Math.max(0, ms) / 1000);
        return { d: Math.floor(total / 86400), h: Math.floor(total % 86400 / 3600), m: Math.floor(total % 3600 / 60), s: total % 60 };
    }
    function meetClock(p, nowLocal, offset) {
        const est = nowLocal + offset;
        const opens = Date.parse(p && p.opens_at);
        const starts = Date.parse(p && p.starts_at);
        const ends = Date.parse(p && p.ends_at);
        const msToStart = Number.isFinite(starts) ? Math.max(0, starts - est) : 0;
        return {
            can_accept_by_clock: Number.isFinite(opens) && Number.isFinite(ends) && opens <= est && est <= ends,
            ms_to_open: Number.isFinite(opens) ? Math.max(0, opens - est) : 0,
            ms_to_start: msToStart,
            parts: meetParts(msToStart),
            past_end: Number.isFinite(ends) && est > ends,
        };
    }
    // </run56-meet-clock>

    // "HH:MM:SS" — RAW (Latin digits whatever the locale), so a composite can
    // be isolated ONCE.
    function clockStr(parts) {
        const p2 = n => String(n).padStart(2, '0');
        return `${p2(parts.h)}:${p2(parts.m)}:${p2(parts.s)}`;
    }
    // The countdown. Under a day "HH:MM:SS"; from one day "{days} · HH:MM:SS",
    // the day word agreeing with its number through the meet.days family (R7).
    // `inSentence`: the countdown sits INSIDE a sentence after بعد ("Entry
    // opens in …", meet.opensIn), where the Arabic dual is genitive — the
    // meet.daysAfter family (يومين; Run 56 F1, the gate page's and the app's
    // rule). The standalone countdown under "The class starts in" keeps the
    // nominative meet.days (يومان).
    // ONE isolate around the composite, inner ones stripped — the fmtDayTime
    // rule above: nested isolates make the outer FSI skip "يومان" and fall to
    // left-to-right, which prints the clock BEFORE the day word in Arabic.
    function fmtCountdownParts(parts, inSentence) {
        const clock = clockStr(parts);
        if (parts.d < 1) return I18N.iso(clock);
        const days = inSentence
            ? I18N.t(countKey('meet.daysAfter', parts.d), { n: parts.d })
            : I18N.t(countKey('meet.days', parts.d), { n: parts.d });
        return I18N.iso(I18N.t('meet.clockDays', { dur: days, time: clock }).replace(ISOLATE_CHARS, ''));
    }
    // "You can enter from N minutes before the start." — R7's full sentence per
    // band; 0 is its own line (countKey would send it to the 11+ wording).
    function meetRuleText(lead) {
        const n = Number(lead);
        if (n === 0) return I18N.t('meet.entryRuleZero');
        return I18N.t(countKey('meet.entryRule', n), { n: n });
    }
    function setText(el, s) {
        const v = s == null ? '' : String(s);
        if (el.textContent !== v) el.textContent = v;
    }

    // A meeting call that hands back its status and body instead of throwing
    // on a 4xx: the sheet renders from the CODE (a 409 too_early carries the
    // server clock, terms_changed the new terms). The two account doors behave
    // exactly as in apiJson — 401 → the sign-in page, a 403 → the takeover —
    // except R1's `cross_site`, which is about the REQUEST, not the account,
    // and stays one line inside the sheet. `sent`/`recv` bracket the round trip
    // for the offset (P7).
    async function meetCall(path, opts) {
        if (halted) throw new Error('halted');
        const sent = Date.now();
        let res;
        try {
            res = await fetch(path, opts);
        } catch (_) {
            return { status: 0, body: null, sent: sent, recv: Date.now() };
        }
        const recv = Date.now();
        if (res.status === 401) { closeMeetSheet(); gotoLogin(); throw new Error('unauthorized'); }
        let body = null;
        try { body = await res.json(); } catch (_) { /* not JSON */ }
        if (res.status === 403 && !(body && body.code === 'cross_site')) {
            closeMeetSheet();
            takeover403(body);
            throw new Error('forbidden');
        }
        // Run 58: a 429's Retry-After (seconds) — the lobby keeps waiting that long
        let retryAfter = null;
        if (res.status === 429 && res.headers && typeof res.headers.get === 'function') {
            const ra = Number(res.headers.get('retry-after'));
            if (Number.isFinite(ra) && ra > 0) retryAfter = ra;
        }
        return { status: res.status, body: body, sent: sent, recv: recv, retryAfter: retryAfter };
    }
    function meetErrText(r, fallbackKey) {
        const code = r.body && r.body.code;
        if (r.status === 0) return I18N.t('common.networkError');
        if (r.status === 404) return I18N.t('sess.notFound');
        if (r.status === 429) return I18N.t('meet.rateLimited');
        if (r.status === 403 && code === 'cross_site') return I18N.t('meet.crossSite');
        return I18N.t(fallbackKey);
    }

    function meetSheetOpen() { return !$('meetSheet').hidden; }
    function openMeetSheet(id) {
        if (!id) return;
        closeMeetSheet();
        if (lenSheetOpen()) closeLenSheet();   // one sheet at a time
        meet.id = String(id);
        meet.p = null;
        meet.offset = 0;
        meet.phase = 'loading';
        meet.err = '';
        meet.acceptErr = '';
        meet.notice = false;
        meet.showLang = I18N.lang();
        meet.fetching = false;
        meet.inflight = false;
        meet.zeroTries = 0;
        meet.stuck = false;
        meet.endFetched = false;
        meet.meetUrl = '';
        meet.lobby = null;
        clearTimeout(meet.retryTimer);
        meet.retryTimer = null;
        $('meetSheet').hidden = false;
        document.body.classList.add('meet-sheet-open');
        renderMeet();
        loadMeet('open');
        meet.tickTimer = setInterval(meetTick, MEET_TICK_MS);
        meet.syncTimer = setInterval(() => loadMeet('sync'), MEET_REFRESH_MS);
        const close = $('meetCloseBtn');
        try { close.focus({ preventScroll: true }); } catch (_) { close.focus(); }
    }
    function closeMeetSheet() {
        clearInterval(meet.tickTimer);
        clearInterval(meet.syncTimer);
        clearTimeout(meet.zeroTimer);
        clearTimeout(meet.retryTimer);
        meet.tickTimer = null;
        meet.syncTimer = null;
        meet.zeroTimer = null;
        meet.retryTimer = null;
        meet.lobby = null;
        meet.gen += 1;      // whatever is still on the wire belongs to a closed sheet
        meet.id = null;
        const sheet = $('meetSheet');
        if (sheet.hidden) return;
        sheet.hidden = true;
        document.body.classList.remove('meet-sheet-open');
    }

    // ── Run 58 — the classroom wait (rule 6; F1 LOW-1) ──
    // The portal is the TEACHER's, and his GET never reads the box — so the retry
    // while the classroom server is down is his ACCEPT, re-sent by itself on a
    // back-off. No GET is ever polled for it (public/form/meet.js's teacher rule).
    function stopMeetRetry() {
        clearTimeout(meet.retryTimer);
        meet.retryTimer = null;
    }
    function endMeetLobby() {
        meet.lobby = null;
        stopMeetRetry();
        // The room_down words were the WAIT's own. Without it the sheet shows
        // what his GET would answer — `open`, with Accept offered again — unless
        // the caller then sets the state the server actually named (too_early,
        // ended, cancelled, …).
        if (meet.p && meet.p.state === 'room_down') meet.p.state = 'open';
    }
    // The next automatic Accept: a 429's Retry-After (seconds) first, else the
    // back-off — the 503's retry_ms, then doubling, capped at a minute. A
    // Retry-After wait does not advance the back-off.
    function scheduleMeetRetry(retryAfterSec) {
        stopMeetRetry();
        const L = meet.lobby;
        if (!L) return;
        const ra = Number(retryAfterSec);
        let ms;
        if (Number.isFinite(ra) && ra > 0) ms = meetLobbyDelay(null, ra);
        else {
            L.delay = L.delay ? Math.min(L.delay * 2, MEET_TEACHER_RETRY_CAP_MS) : meetLobbyDelay(L.retryMs);
            ms = L.delay;
        }
        const gen = meet.gen;
        meet.retryTimer = setTimeout(() => {
            meet.retryTimer = null;
            if (gen === meet.gen && meet.id && meet.lobby && meet.phase === 'gate') acceptMeet(true);
        }, ms);
    }
    // A GET answer while he waits (the 5-minute re-sync, a visibility change,
    // the end-of-class fetch): his GET reads `open` whatever the box is doing,
    // so with the version he accepted still current the wait simply continues —
    // the room_down words stay on screen and the Accept timer keeps running,
    // never an Accept from a GET. New terms end the wait (consent is per
    // version — the notice shows them, he reads and presses again); a class that
    // is gone (ended, cancelled, …) ends it and the gate explains.
    function meetAfterAnswer(p) {
        const L = meet.lobby;
        if (!L) return;
        if ((p.state === 'open' || p.state === 'room_down') && p.terms && p.terms.version_id === L.versionId) {
            p.state = 'room_down';
            return;
        }
        if (p.terms && (p.state === 'open' || p.state === 'room_down')) meet.notice = true;
        endMeetLobby();
    }

    // kind: 'open' (first load / Try again) · 'sync' (5 minutes, visibility) ·
    // 'zero' (R6) · 'end' (the clock passed the end).
    async function loadMeet(kind) {
        if (!meet.id || meet.fetching) return;
        const gen = meet.gen;
        meet.fetching = true;
        let r;
        try {
            r = await meetCall(`/api/instructor/sessions/${encodeURIComponent(meet.id)}/meeting`);
        } catch (_) {
            return;   // 401 / 403 / halted — the page has already moved on
        }
        if (gen !== meet.gen) return;
        meet.fetching = false;
        const p = r.body;
        if (r.status === 200 && p && p.state) {
            meet.offset = meetOffset(p.server_now, r.sent, r.recv);
            meet.p = p;
            meet.acceptErr = '';
            if (meet.phase !== 'accepted') meet.phase = 'gate';
            if (kind === 'zero') {
                if (p.state === 'too_early') scheduleZeroFetch(Date.parse(p.opens_at) - Date.parse(p.server_now) + MEET_ZERO_PAD_MS);
            } else {
                // A fresh reading of the window starts a fresh crossing.
                clearTimeout(meet.zeroTimer);
                meet.zeroTimer = null;
                meet.zeroTries = 0;
                meet.stuck = false;
            }
            meetAfterAnswer(p);   // Run 58 — before the render, so a wait that ends shows Accept again
            renderMeet();
            return;
        }
        if (meet.lobby && r.status === 404) {
            // the class is gone while he waited: the wait ends on the error
            endMeetLobby();
            meet.phase = 'error';
            meet.err = meetErrText(r, 'meet.loadFail');
            renderMeet();
            return;
        }
        // (any other failed re-sync while he waits — a blip, a 429 — changes
        // nothing: his Accept timer is the retry, and the screen keeps its words)
        if (kind === 'zero') {
            // The re-fetch at zero failed outright: retry inside the same cap.
            scheduleZeroFetch(1000);
            return;
        }
        if (kind !== 'open' && meet.p) return;   // a failed re-sync keeps the screen it has
        meet.phase = 'error';
        meet.err = meetErrText(r, 'meet.loadFail');
        renderMeet();
    }
    function zeroFetch() {
        meet.zeroTimer = null;
        if (meet.zeroTries >= MEET_ZERO_TRIES) {
            meet.stuck = true;
            paintMeet();
            return;
        }
        meet.zeroTries += 1;
        loadMeet('zero');
    }
    function scheduleZeroFetch(waitMs) {
        clearTimeout(meet.zeroTimer);
        meet.zeroTimer = setTimeout(zeroFetch, Number.isFinite(waitMs) ? Math.max(0, waitMs) : 1000);
    }
    function meetTick() {
        const p = meet.p;
        if (!p || !meet.id) return;
        const v = meetClock(p, Date.now(), meet.offset);
        // R6: the clock reached opens_at while the server last said too_early.
        if (p.state === 'too_early' && v.can_accept_by_clock && meet.zeroTries === 0 && !meet.zeroTimer && !meet.fetching) {
            zeroFetch();
        }
        // The clock passed the end: one fetch, so the sheet says "ended" in
        // the server's words instead of a dead button.
        if (v.past_end && !meet.endFetched && !meet.fetching && meet.phase === 'gate'
            && (p.state === 'open' || p.state === 'too_early' || p.state === 'no_link' || p.state === 'room_down')) {
            meet.endFetched = true;
            loadMeet('end');
        }
        paintMeet();
    }

    // `auto` (Run 58) = the lobby's ONE re-send after a GET answered open: it
    // carries the terms version he accepted.
    async function acceptMeet(auto) {
        const p = meet.p;
        if (meet.inflight || !meet.id || !p || !p.terms || meet.phase !== 'gate') return;
        const v = meetClock(p, Date.now(), meet.offset);
        const isAuto = auto === true && !!meet.lobby;
        // A press needs the server's `open`; the automatic retry (rule 6) runs
        // while the screen reads room_down. Both need the window to be open by
        // the clock — past the end, meetTick's end fetch ends the wait instead.
        if (!(p.state === 'open' || (isAuto && p.state === 'room_down')) || !v.can_accept_by_clock) return;
        const versionId = isAuto && meet.lobby.versionId ? meet.lobby.versionId : p.terms.version_id;
        const gen = meet.gen;
        meet.inflight = true;
        meet.acceptErr = '';
        paintMeet();
        let r;
        try {
            r = await meetCall(`/api/instructor/sessions/${encodeURIComponent(meet.id)}/meeting/accept`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ terms_version_id: versionId }),
            });
        } catch (_) {
            meet.inflight = false;
            return;   // 401 / 403 — the page has already moved on
        }
        if (gen !== meet.gen) return;
        meet.inflight = false;
        const b = r.body || {};
        const url = r.status === 200 ? safeUrl(b.meet_url) : '';
        if (url) {
            meet.meetUrl = url;
            meet.phase = 'accepted';
            endMeetLobby();
            clearTimeout(meet.zeroTimer);
            meet.zeroTimer = null;
            renderMeet();
            const link = $('meetOpenLink');
            try { link.focus({ preventScroll: true }); } catch (_) { link.focus(); }
            return;
        }
        // An automatic retry whose wait ENDED while it was on the wire (a re-sync
        // GET brought new terms, or the class is gone): the sheet already shows
        // that; whatever this late answer says, no new wait starts from it.
        if (isAuto && !meet.lobby) {
            renderMeet();
            return;
        }
        // Run 58 — the classroom server did not answer (no row written): wait,
        // and re-send THIS Accept on the back-off (F1 LOW-1 — never a GET poll).
        if (r.status === 503 && b.code === 'room_down') {
            if (!meet.lobby) meet.lobby = { versionId: versionId, retryMs: b.retry_ms, delay: 0 };
            meet.p = Object.assign({}, p, { state: 'room_down', retry_ms: b.retry_ms });
            renderMeet();
            scheduleMeetRetry();
            return;
        }
        // The automatic retry itself did not arrive (a blip, a 5xx, a 429): keep
        // waiting — a 429's Retry-After first, else the next step of the back-off.
        if (isAuto && (r.status === 0 || r.status === 429 || r.status >= 500)) {
            scheduleMeetRetry(r.retryAfter);
            paintMeet();
            return;
        }
        endMeetLobby();
        if (r.status === 409 && b.code === 'too_early') {
            // The server's clock disagrees with ours: re-sync from THIS answer
            // and count down to its opens_at again (a fresh crossing).
            if (b.server_now) meet.offset = meetOffset(b.server_now, r.sent, r.recv);
            meet.p = Object.assign({}, p, { state: 'too_early', opens_at: b.opens_at || p.opens_at });
            meet.zeroTries = 0;
            meet.stuck = false;
            // …and the entry minutes it was decided with: the office may have
            // changed N while the sheet was open (Run 56 F2, LOW-1).
            if (Number.isInteger(b.lead_min)) meet.p.lead_min = b.lead_min;
            renderMeet();
            return;
        }
        if (r.status === 409 && b.code === 'terms_changed' && b.terms) {
            // The office saved a new version while he was reading (or while he
            // waited — the retry carried the version he accepted): show it and
            // ask again — the next Accept carries the NEW version id. Built on
            // meet.p, not the captured p: endMeetLobby just restored `open`.
            meet.p = Object.assign({}, meet.p, { terms: b.terms });
            meet.notice = true;
            renderMeet();
            return;
        }
        if (r.status === 409 && MEET_STATE_KEY[b.code]) {
            const gone = b.code === 'ended' || b.code === 'cancelled';
            meet.p = Object.assign({}, p, { state: b.code, terms: gone ? null : p.terms });
            renderMeet();
            return;
        }
        if (r.status === 404) {
            meet.phase = 'error';
            meet.err = meetErrText(r, 'common.genericError');
            renderMeet();
            return;
        }
        // Network, 429, cross_site, anything else: the gate stays as it was and
        // Accept can be pressed again (a full render — a wait that just ended
        // here had hidden the button).
        meet.acceptErr = meetErrText(r, 'common.genericError');
        renderMeet();
    }

    // The sheet's structure, from meet.phase and the payload.
    function renderMeet() {
        const p = meet.p;
        const st = p ? p.state : '';
        const live = !!p && meet.phase !== 'error' && (st === 'open' || st === 'too_early' || st === 'no_link' || st === 'room_down');

        $('meetInfo').hidden = !p || meet.phase === 'error';
        if (p) {
            setText($('meetWho'), String(p.counterpart_name || '').trim() || I18N.t('common.student'));
            // "#1042 · Math" — the class number is the server's own label
            // (shortid.apptLabel, Run 43 A6), the subject is user text.
            const meta = $('meetMeta');
            meta.textContent = '';
            [p.short_label ? I18N.iso(String(p.short_label)) : '', p.subject ? I18N.bdi(String(p.subject)) : '']
                .filter(Boolean).forEach((s, i) => {
                    if (i) {
                        const dot = document.createElement('span');
                        dot.className = 'dot';
                        dot.textContent = '·';
                        meta.appendChild(dot);
                    }
                    const span = document.createElement('span');
                    span.textContent = s;
                    meta.appendChild(span);
                });
            setText($('meetWhen'), fmtWhen(p));
        }

        $('meetClockWrap').hidden = !live;
        $('meetRule').hidden = !live;
        setText($('meetRule'), live ? meetRuleText(p.lead_min) : '');

        const terms = live && p.terms ? p.terms : null;
        $('meetTermsWrap').hidden = !terms;
        $('meetNotice').hidden = !(terms && meet.notice);
        if (terms) {
            const ar = meet.showLang === 'ar';
            const box = $('meetTerms');
            setText(box, ar ? terms.body_ar : terms.body_en);
            box.setAttribute('dir', ar ? 'rtl' : 'ltr');
            box.setAttribute('lang', ar ? 'ar' : 'en');
            setText($('meetVersion'), I18N.t('meet.version', { version: terms.version }));
            document.querySelectorAll('#meetLangSeg .seg-btn').forEach(b => {
                const on = b.dataset.mlang === meet.showLang;
                b.classList.toggle('active', on);
                b.setAttribute('aria-pressed', on ? 'true' : 'false');
            });
        }

        $('meetAcceptBtn').hidden = !(meet.phase === 'gate' && !meet.lobby && (st === 'open' || st === 'too_early'));
        const link = $('meetOpenLink');
        link.hidden = meet.phase !== 'accepted';
        if (meet.phase === 'accepted') link.setAttribute('href', meet.meetUrl);
        else link.removeAttribute('href');
        // Run 58: "Enter the class" for a classroom class, Run 56's words otherwise
        const openKey = p && p.room === 'bbb' ? 'meet.enterClass' : 'meet.openMeet';
        if (link.getAttribute('data-i18n') !== openKey) link.setAttribute('data-i18n', openKey);
        setText(link, I18N.t(openKey));
        $('meetRetryBtn').hidden = meet.phase !== 'error';
        // Run 66 — a classroom class on a browser that cannot share its screen
        // there (a phone or a tablet — BBB's rule, meetings.js shareScreenOk):
        // he reads it before he enters, and after Accept too. A Google Meet
        // class, an error, and a class that is over or cancelled never show it.
        $('meetShare').hidden = !(p && p.room === 'bbb' && meet.phase !== 'error'
            && st !== 'ended' && st !== 'cancelled'
            && window.JamMeetingCard && !window.JamMeetingCard.canShareScreen());
        paintMeet();
    }

    // What changes with the clock: the countdown, the button, the status line.
    function paintMeet() {
        const p = meet.p;
        const btn = $('meetAcceptBtn');
        if (!p || meet.phase === 'error') {
            btn.disabled = true;
            setText($('meetStatus'), meet.phase === 'error' ? meet.err : I18N.t('common.loading'));
            return;
        }
        const v = meetClock(p, Date.now(), meet.offset);
        const started = v.ms_to_start <= 0;
        setText($('meetClockLabel'), I18N.t(started ? 'meet.live' : 'meet.startsIn'));
        $('meetClock').hidden = started;
        setText($('meetClock'), started ? '' : fmtCountdownParts(v.parts));
        btn.disabled = !(meet.phase === 'gate' && p.state === 'open' && v.can_accept_by_clock && !meet.inflight);
        setText($('meetStatus'), meetStatusText(p, v));
    }
    function meetStatusText(p, v) {
        if (meet.phase === 'accepted') return I18N.t('meet.accepted');
        if (meet.inflight) return I18N.t('offer.sending');
        if (p.state === 'room_down') return I18N.t('meet.roomDown');   // Run 58 — still trying
        if (meet.acceptErr) return meet.acceptErr;
        if (p.state === 'open' && v.can_accept_by_clock) return I18N.t('meet.canEnter');
        if (p.state === 'open' && v.past_end) return I18N.t('meet.ended');
        if (p.state === 'open' || p.state === 'too_early') {
            if (meet.stuck) return I18N.t('meet.stuck');
            return I18N.t('meet.opensIn', { countdown: fmtCountdownParts(meetParts(v.ms_to_open), true) });
        }
        return I18N.t(MEET_STATE_KEY[p.state] || 'common.genericError');
    }

    // ── Copy link (owner D3) ──
    // His OWN gated link, tagged ?src=copy so the panel's acceptance row reads
    // "copied link". The value is already in the card, and the clipboard write
    // is STARTED inside the tap itself: Safari refuses a write that comes after
    // an await, so nothing here awaits before it. navigator.clipboard first;
    // the legacy execCommand('copy') when the API is missing (older WebViews)
    // or refuses (the admin.js copyText twin, made synchronous on the first try).
    function gateCopyUrl(url) {
        const u = safeUrl(url);
        return u ? u + (u.indexOf('?') >= 0 ? '&' : '?') + 'src=copy' : '';
    }
    function execCopy(text) {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        try { ta.setSelectionRange(0, text.length); } catch (_) { /* iOS needs it; others may not */ }
        let ok = false;
        try { ok = document.execCommand('copy') === true; } catch (_) { ok = false; }
        ta.remove();
        return ok;
    }
    function copyText(text) {
        const cb = navigator.clipboard;
        if (cb && typeof cb.writeText === 'function') {
            let p;
            try { p = cb.writeText(text); } catch (e) { p = Promise.reject(e); }
            return Promise.resolve(p).then(() => true, () => execCopy(text));
        }
        return Promise.resolve(execCopy(text));
    }
    function copyGateLink(url) {
        const text = gateCopyUrl(url);
        if (!text) return;
        copyText(text).then(ok => {
            toast(I18N.t(ok ? 'meet.copied' : 'meet.copyFail'), ok ? 'ok' : 'bad');
        });
    }

    function onMeetCardClick(e) {
        const btn = e.target.closest && e.target.closest('[data-meet-act]');
        if (!btn) return;
        if (btn.dataset.meetAct === 'copy') copyGateLink(btn.dataset.gate);
        else if (btn.dataset.meetAct === 'join') openMeetSheet(btn.dataset.meetId);
    }
    ['schedList', 'pinnedCard'].forEach(id => $(id).addEventListener('click', onMeetCardClick));
    $('meetAcceptBtn').addEventListener('click', acceptMeet);
    $('meetRetryBtn').addEventListener('click', () => {
        if (!meet.id) return;
        meet.phase = 'loading';
        meet.p = null;
        renderMeet();
        loadMeet('open');
    });
    $('meetCloseBtn').addEventListener('click', closeMeetSheet);
    $('meetBackdrop').addEventListener('click', closeMeetSheet);
    $('meetLangSeg').addEventListener('click', e => {
        const b = e.target.closest && e.target.closest('[data-mlang]');
        if (!b || b.dataset.mlang === meet.showLang) return;
        meet.showLang = b.dataset.mlang === 'en' ? 'en' : 'ar';
        renderMeet();
    });
    document.addEventListener('keydown', e => {
        if (e.key === 'Escape' && meetSheetOpen()) closeMeetSheet();
    });
    // P7: a phone that slept through the countdown re-syncs the moment it is
    // looked at again.
    document.addEventListener('visibilitychange', () => {
        if (!document.hidden && meet.id) loadMeet('sync');
    });

    // ══════════════ Month calendar ══════════════
    // Same shape as the panel's month grid, rewritten small (admin.js is never
    // imported here). Two things are copied on purpose:
    //   • the fetch covers the WHOLE VISIBLE GRID plus ±1 day of padding — the
    //     padding dates from when the server compared starts_at against a bare
    //     date in the SERVER timezone; since Run 68 it reads each typed day as a
    //     KUWAIT day, so the window is exact and the padding is merely harmless;
    //   • bucketing happens on the CLIENT.
    // The buckets are ORG-timezone days, not browser-local ones, because every
    // other time on this page is printed in the org timezone — bucketing
    // browser-local would put a 23:30 session in a different cell than its own
    // card's date. Run 68: the grid also OPENS on the org month (orgMonthStart).

    // Run 68 (plan §2.5): the 1st of the ORG month as a local-midnight Date (the
    // grid's arithmetic stays on local calendar parts). At 23:00 on 30 Nov in New
    // York it is already 1 Dec in Kuwait, and the cells are Kuwait days — opening
    // on the device's month would show November with today's classes off-grid.
    // Falls back to the device month only if ymdOrg cannot answer.
    function orgMonthStart() {
        const m = /^(\d{4})-(\d{2})-\d{2}$/.exec(ymdOrg(new Date().toISOString()));
        if (m) return new Date(Number(m[1]), Number(m[2]) - 1, 1);
        const now = new Date();
        return new Date(now.getFullYear(), now.getMonth(), 1);
    }

    function loadCalendar() {
        if (!calCursor) calCursor = orgMonthStart();
        fetchCalendar();
    }

    async function fetchCalendar() {
        const first = new Date(calCursor.getFullYear(), calCursor.getMonth(), 1);
        const last = new Date(calCursor.getFullYear(), calCursor.getMonth() + 1, 0);
        const from = new Date(first); from.setDate(from.getDate() - first.getDay() - 1);
        const to = new Date(last); to.setDate(to.getDate() + (6 - last.getDay()) + 1);
        const qs = `scope=all&from=${ymdLocal(from)}&to=${ymdLocal(to)}`;
        try {
            const rows = await apiJson('/api/instructor/schedule?' + qs);
            calAppts = Array.isArray(rows) ? rows : [];
            renderCalendar();
        } catch (err) {
            if (isSilent(err)) return;
            $('calNote').textContent = err.message;
        }
    }

    // The first STRONG character of a name, the only question that decides which
    // physical end of a chip is that name's logical end (UAX#9 P2/P3, applied to
    // letters only so a leading digit or bracket does not answer it). Returns ''
    // when the name carries no letter at all — then nothing is decided and the
    // caller must leave the element exactly as it was.
    const RTL_SCRIPT = /[\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Syriac}\p{Script=Thaana}]/u;
    function firstStrongDir(s) {
        const m = String(s == null ? '' : s).match(/\p{L}/u);
        if (!m) return '';
        return RTL_SCRIPT.test(m[0]) ? 'rtl' : 'ltr';
    }

    function renderCalendar() {
        $('calWeekdays').innerHTML = dayNames().map(d => `<div class="cal-dayname">${esc(d)}</div>`).join('');
        $('calMonthLabel').textContent = fmtMonthOf(calCursor);

        const byDay = new Map();
        calAppts.forEach(a => {
            const key = ymdOrg(a.starts_at);
            if (!key) return;
            if (!byDay.has(key)) byDay.set(key, []);
            byDay.get(key).push(a);
        });
        byDay.forEach(l => l.sort((x, y) => new Date(x.starts_at) - new Date(y.starts_at)));

        const year = calCursor.getFullYear(), month = calCursor.getMonth();
        const firstDow = new Date(year, month, 1).getDay();
        const daysInMonth = new Date(year, month + 1, 0).getDate();
        const cells = [];
        for (let i = 0; i < firstDow; i++) cells.push(new Date(year, month, 1 - (firstDow - i)));
        for (let d = 1; d <= daysInMonth; d++) cells.push(new Date(year, month, d));
        for (let n = 1; cells.length % 7 !== 0; n++) cells.push(new Date(year, month, daysInMonth + n));

        const todayKey = ymdOrg(new Date().toISOString());
        let count = 0;
        $('calGrid').innerHTML = cells.map(d => {
            const key = ymdLocal(d);
            const other = d.getMonth() !== month;
            const list = byDay.get(key) || [];
            if (!other) count += list.length;
            // The student's name is a SEPARATE span so a phone can drop it and
            // keep all seven columns on screen (see .cal-chip-who in app.css).
            //
            // A chip is 1–4 px too narrow for a full name and is truncated by
            // CSS at its inline-end — which in the Arabic grid is its physical
            // LEFT. That is an Arabic name's logical END (correct: "يوسف الع…")
            // but a LATIN name's logical START, so "Noor Hassan" rendered
            // "…or Hassan". Fixed by wrapping ONLY such a chip's contents in
            // .cal-chip-ltr, which moves the truncation onto the name itself so
            // the ellipsis lands on the name's own end — while the row stays
            // right-to-left, so the time keeps the same reading edge it has in
            // every other chip. An Arabic or nameless chip emits the markup it
            // always emitted, so nothing else on the grid can move; and in
            // English every chip is already left-to-right, so the English
            // rendering is untouched.
            const chips = list.map(a => {
                const ltrName = I18N.isRTL() && firstStrongDir(a.student_name) === 'ltr';
                const inner = `<b>${esc(fmtTime(a.starts_at))}</b><span class="cal-chip-who"> ${userText(a.student_name || '')}</span>`;
                return `
                <button type="button" class="cal-chip cal-chip-${esc(a.status || 'scheduled')}"
                        data-appt="${esc(a.id)}"
                        title="${esc(I18N.t('cal.chipTitle', { when: fmtWhen(a), name: a.student_name || '' }))}">
                    ${ltrName ? `<span class="cal-chip-ltr">${inner}</span>` : inner}
                </button>`;
            }).join('');
            return `<div class="cal-cell${other ? ' other-month' : ''}${key === todayKey ? ' cal-today' : ''}">
                        <div class="cal-daynum">${d.getDate()}</div>${chips}
                    </div>`;
        }).join('');

        $('calNote').textContent = count ? I18N.tn('cal.count', count) : I18N.t('cal.none');

        $('calGrid').querySelectorAll('.cal-chip[data-appt]').forEach(el => {
            el.addEventListener('click', () => pinSession(el.dataset.appt, I18N.t('sess.session')));
        });
    }

    $('calPrev').addEventListener('click', () => {
        calCursor = new Date(calCursor.getFullYear(), calCursor.getMonth() - 1, 1);
        fetchCalendar();
    });
    $('calNext').addEventListener('click', () => {
        calCursor = new Date(calCursor.getFullYear(), calCursor.getMonth() + 1, 1);
        fetchCalendar();
    });
    $('calToday').addEventListener('click', () => {
        calCursor = orgMonthStart();
        fetchCalendar();
    });

    // ══════════════ Messages (Run 13 — student chat · Run 14 — Jam3ah Office) ══════════════
    // Everything talks to /api/instructor/* — inside the same gate as the
    // rest of the portal, every query scoped to THIS teacher's threads.
    // Shapes consumed (pinned; restated in the run report):
    //   GET  /chat/threads → [{ id, student_name, last_message_at,
    //        last_message_preview, unread }]           (tolerates { threads })
    //   GET  /chat/threads/:id/messages → [{ id, sender ('student'|'teacher'),
    //        body, file:{id,name,mime,size,duration_ms}|null, created_at }]
    //        ascending (tolerates { messages })
    //   POST /chat/threads/:id/messages — multipart `body` and/or `file`
    //        (Run 14: + kind='voice' + duration_ms for a voice note)
    //   POST /chat/threads/:id/read → marks MY unread counter read
    //   GET  /chat/files/:id → the attachment bytes
    // Run 14 §5.4 — the office conversation (ONE per teacher, kind ops_teacher):
    //   GET  /office/thread → { thread:{ id, unread, last_message_at,
    //        last_message_preview } }                  (tolerates a flat row)
    //   GET  /office/thread/messages → [{ id, sender ('staff'|'teacher'),
    //        sender_name, body, file, ref, created_at }]
    //   POST /office/thread/messages — multipart body?, file?, kind?, duration_ms?
    //        (no ref — the teacher cannot mention)
    //   POST /office/thread/read → my counter = 0
    //   GET  /office/files/:id → bytes
    //   message.ref = { type ('appointment'|'session_request'), id, student_name,
    //        subject, teacher_name, starts_at, duration_min, students_count,
    //        appt_status, pending_teacher_approval, can_act, unavailable? }
    //        — NO money, NO phone. can_act:true ⇒ this teacher may approve.
    //   POST /appointments/:id/approve | /decline { note } → { success, appointment }
    // The student's NAME is the only identity here — no phone, ever (rule 2).
    // Upload rejections arrive as 400 { error } with ONE bilingual reason — shown
    // verbatim under the composer (apiJson already surfaces body.error).

    // /voice.js (recorder + player) is loaded before this file. Should it ever be
    // missing, the chat must still work without voice notes — never take the
    // whole page down with it.
    const VOICE_FALLBACK = {
        supported: () => false, recorderMime: () => null, isSafari: () => false,
        fmtClock: ms => { const s = Math.max(0, Math.round((Number(ms) || 0) / 1000)); return I18N.iso(`${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`); },
        createRecorder: () => ({ start: async () => false, stop() {}, cancel() {}, recording: false }),
        toFile: b => b, bindPlayers() {}, stopAll() {},
        // Run 29 · data-noview (amendment A1): once the portal's two chat-file
        // paths joined the document overlay's allow-list, this degraded anchor
        // would have opened a voice note in the VIEWER — which renders documents
        // and images and cannot play audio. It is the one chat-file link that must
        // stay a plain navigation.
        playerHtml: (url) => `<a class="chat-file-link" data-noview href="${String(url).replace(/"/g, '&quot;')}" target="_blank" rel="noopener">🎤 ${esc(I18N.t('msg.voiceMessage'))}</a>`,
    };
    const VoiceLib = window.Voice || VOICE_FALLBACK;

    const MSG_FILE_MAX = 10 * 1024 * 1024;
    const OFFICE_ID = 'office'; // the list key of the pinned office card

    let msgThreads = [];
    let officeThread = null;    // { id, kind:'ops_teacher', unread, last_message_at, last_message_preview }
    let msgOpenThread = null;   // the open thread object
    let msgMsgs = [];
    let msgFileSel = null;
    let msgVoice = null;        // { blob, durationMs, url }
    let msgLoaded = false;
    let msgSending = false;

    function msgRows(data, key) {
        return Array.isArray(data) ? data
            : (data && Array.isArray(data[key])) ? data[key] : [];
    }
    function isOffice(t) { return !!t && t.kind === 'ops_teacher'; }
    function normalizeOffice(data) {
        const t = data && data.thread ? data.thread : data;
        if (!t || !t.id) return null;
        const unread = t.unread != null ? t.unread : t.student_unread;
        return {
            id: t.id, kind: 'ops_teacher',
            unread: Number(unread) || 0,
            last_message_at: t.last_message_at || null,
            last_message_preview: t.last_message_preview || '',
        };
    }
    function msgUrls(t) {
        if (isOffice(t)) {
            return {
                messages: '/api/instructor/office/thread/messages',
                read: '/api/instructor/office/thread/read',
                file: id => '/api/instructor/office/files/' + encodeURIComponent(id),
            };
        }
        const id = encodeURIComponent(t.id);
        return {
            messages: '/api/instructor/chat/threads/' + id + '/messages',
            read: '/api/instructor/chat/threads/' + id + '/read',
            file: fid => '/api/instructor/chat/files/' + encodeURIComponent(fid),
        };
    }

    function refreshMsgBadge() {
        const total = msgThreads.reduce((n, t) => n + (Number(t.unread) || 0), 0)
            + (officeThread ? (Number(officeThread.unread) || 0) : 0);
        const el = $('msgTabBadge');
        el.hidden = total <= 0;
        el.textContent = total > 99 ? '99+' : String(total);
    }

    async function loadOfficeThread() {
        try {
            officeThread = normalizeOffice(await apiJson('/api/instructor/office/thread'));
        } catch (err) {
            if (isSilent(err)) throw err;
            // Keep the last known card; the next poll retries.
        }
    }

    async function loadMsgThreads(showLoading) {
        if (showLoading && !msgLoaded) $('msgLoading').hidden = false;
        try {
            const [data] = await Promise.all([
                apiJson('/api/instructor/chat/threads'),
                loadOfficeThread(),
            ]);
            msgThreads = msgRows(data, 'threads');
            msgLoaded = true;
            refreshMsgBadge();
            renderMsgThreads();
        } catch (err) {
            $('msgLoading').hidden = true;
            if (isSilent(err)) return;
            $('msgEmpty').hidden = false;
            $('msgEmpty').textContent = err.message;
        }
    }

    function officeCardHtml() {
        if (!officeThread) return '';
        const unread = Number(officeThread.unread) || 0;
        return `<article class="s-card msg-thread office-thread${unread ? ' has-unread' : ''}" data-thread="${OFFICE_ID}" role="button" tabindex="0">
            <div class="msg-thread-row">
                <div class="msg-thread-main">
                    <div class="s-who">🏢 ${esc(I18N.t('msg.office'))} <span class="pill pill-office">${esc(I18N.t('msg.officePill'))}</span></div>
                    <div class="msg-preview">${esc(officeThread.last_message_preview || I18N.t('msg.officePreview'))}</div>
                </div>
                <div class="msg-thread-side">
                    <span class="msg-when">${officeThread.last_message_at ? esc(fmtDay(officeThread.last_message_at)) : ''}</span>
                    ${unread ? `<span class="msg-unread">${unread > 99 ? '99+' : unread}</span>` : ''}
                </div>
            </div>
        </article>`;
    }

    function renderMsgThreads() {
        $('msgLoading').hidden = true;
        const office = $('officeCardWrap');
        office.innerHTML = officeCardHtml();
        office.querySelectorAll('.msg-thread[data-thread]').forEach(el => {
            el.addEventListener('click', () => openMsgThread(el.dataset.thread));
        });
        const list = $('msgThreadList');
        if (!msgThreads.length) {
            list.innerHTML = '';
            $('msgEmpty').hidden = false;
            $('msgEmpty').textContent = I18N.t('msg.empty');
            return;
        }
        $('msgEmpty').hidden = true;
        list.innerHTML = msgThreads.map(t => {
            const unread = Number(t.unread) || 0;
            return `<article class="s-card msg-thread${unread ? ' has-unread' : ''}" data-thread="${esc(t.id)}" role="button" tabindex="0">
                <div class="msg-thread-row">
                    <div class="msg-thread-main">
                        <div class="s-who">${userText(t.student_name || I18N.t('common.student'))}</div>
                        <div class="msg-preview">${esc(t.last_message_preview || I18N.t('msg.noMessagesYet'))}</div>
                    </div>
                    <div class="msg-thread-side">
                        <span class="msg-when">${t.last_message_at ? esc(fmtDay(t.last_message_at)) : ''}</span>
                        ${unread ? `<span class="msg-unread">${unread > 99 ? '99+' : unread}</span>` : ''}
                    </div>
                </div>
            </article>`;
        }).join('');
        list.querySelectorAll('.msg-thread[data-thread]').forEach(el => {
            el.addEventListener('click', () => openMsgThread(el.dataset.thread));
        });
    }

    // `id` is a student thread id, 'office', or the office thread's own id.
    async function openMsgThread(id) {
        const wantOffice = id === OFFICE_ID || (officeThread && String(officeThread.id) === String(id));
        // A deep link can land before the list ever loaded.
        if (!msgLoaded || (wantOffice && !officeThread)) {
            try { await loadMsgThreads(false); }
            catch (err) { if (!isSilent(err)) toast(I18N.t('msg.loadFail'), 'warn'); return; }
        }
        let t = null;
        if (wantOffice || (!msgThreads.some(x => String(x.id) === String(id)) && officeThread && String(officeThread.id) === String(id))) {
            t = officeThread;
        } else {
            t = msgThreads.find(x => String(x.id) === String(id));
        }
        if (!t) { toast(I18N.t('msg.threadNotFound'), 'warn'); return; }
        msgOpenThread = t;
        msgMsgs = [];
        setMsgFile(null);
        setMsgVoice(null);
        $('msgErr').textContent = '';
        $('msgThreadName').textContent = isOffice(t) ? I18N.t('msg.office') : (t.student_name || I18N.t('common.student'));
        $('msgThreadSub').textContent = isOffice(t) ? I18N.t('msg.officeTeam') : I18N.t('common.student');
        $('msgInput').placeholder = isOffice(t) ? I18N.t('msg.placeholderOffice') : I18N.t('msg.placeholder');
        $('msgListWrap').hidden = true;
        $('msgThreadWrap').hidden = false;
        $('msgMsgs').innerHTML = `<p class="muted">${esc(I18N.t('common.loading'))}</p>`;
        if (currentTab() !== 'messages') window.location.hash = '#messages';
        await loadMsgMessages(true);
        // Opening it IS reading it: clear my unread counter (mine to clear —
        // the panel's oversight view never touches it).
        if ((Number(t.unread) || 0) > 0) {
            try {
                await postJson(msgUrls(t).read, {});
                t.unread = 0;
                refreshMsgBadge();
                renderMsgThreads();
            } catch (_) { /* non-fatal */ }
        }
    }

    async function loadMsgMessages(first) {
        const t = msgOpenThread;
        if (!t) return;
        try {
            const data = await apiJson(msgUrls(t).messages);
            if (!msgOpenThread || String(msgOpenThread.id) !== String(t.id)) return; // left meanwhile
            const rows = msgRows(data, 'messages');
            // A mention card's state is derived on every read (an approval made
            // elsewhere flips it without a new message) — compare states too.
            const grew = rows.length !== msgMsgs.length || refStateKey(rows) !== refStateKey(msgMsgs);
            msgMsgs = rows;
            if (first || grew) renderMsgMessages(first);
        } catch (err) {
            if (isSilent(err)) return;
            if (first) $('msgMsgs').innerHTML = `<p class="muted">${esc(err.message)}</p>`;
        }
    }
    function refStateKey(rows) {
        return rows.map(m => m.ref
            ? `${m.ref.id}:${m.ref.appt_status}:${m.ref.status || ''}:${m.ref.pending_teacher_approval ? 1 : 0}:${m.ref.teacher_declined ? 1 : 0}:${m.ref.can_act ? 1 : 0}:${m.ref.unavailable ? 1 : 0}`
            : '').join('|');
    }

    // ── Mention card (Run 14 §3): facts + the live state; Approve / Decline
    //    ONLY when the server says this teacher may act (can_act) AND the
    //    session is still awaiting — derived on every render, so the buttons
    //    vanish the moment it leaves that state, however it left. ──
    // Run 15 §4.1 — the request status the office shows is DERIVED from the
    // session; the portal renders whatever it is told, in three colours.
    const REQ_PILL_GOOD = ['booked', 'done', 'handled'];
    const REQ_PILL_WAIT = ['pending', 'awaiting'];
    // Run 15 statuses come from the server's vocabulary; an unknown one renders
    // its raw word rather than a ⟦missing key⟧ marker.
    function reqStatusLabel(st) {
        const k = 'reqStatus.' + String(st || '');
        return (I18N.EN && Object.prototype.hasOwnProperty.call(I18N.EN, k)) ? I18N.t(k) : String(st || '');
    }
    function refStatePill(ref) {
        if (ref.type === 'session_request') {
            const st = ref.status || '';
            if (!st) return '';
            const tone = REQ_PILL_WAIT.indexOf(st) >= 0 ? 'extra' : REQ_PILL_GOOD.indexOf(st) >= 0 ? 'completed' : 'cancelled';
            return `<span class="pill pill-${tone}">${esc(reqStatusLabel(st))}</span>`;
        }
        const st = ref.appt_status || '';
        if (st === 'scheduled' && ref.pending_teacher_approval && ref.teacher_declined) {
            return `<span class="pill pill-declined">${esc(I18N.t('sess.pillDeclined'))}</span>`;
        }
        if (st === 'scheduled' && ref.pending_teacher_approval) return `<span class="pill pill-awaiting">${esc(I18N.t('sess.pillAwaiting'))}</span>`;
        if (st === 'scheduled') return `<span class="pill pill-completed">${esc(I18N.t('ref.approvedScheduled'))}</span>`;
        if (st === 'completed') return `<span class="pill pill-completed">${esc(I18N.t('ref.completed'))}</span>`;
        if (st === 'cancelled') return `<span class="pill pill-cancelled">${esc(I18N.t('ref.declinedCancelled'))}</span>`;
        return st ? `<span class="pill">${esc(st)}</span>` : '';
    }
    function refCanAct(ref) {
        return !!(ref && ref.type === 'appointment' && ref.can_act && ref.appt_status === 'scheduled' && ref.pending_teacher_approval && !ref.unavailable);
    }
    // Run 15 §6.8 — after a decline there is nothing left to decline; the only
    // move he still has is changing his mind, offered as a quiet secondary.
    function approveActionsHtml(apptId, declined) {
        if (declined) {
            return `<div class="s-actions approve-actions" data-appt="${esc(apptId)}">
                <button type="button" class="btn btn-ghost btn-approve" data-act="approve" data-appt="${esc(apptId)}">${esc(I18N.t('sess.approveAfterAll'))}</button>
            </div>`;
        }
        return `<div class="s-actions approve-actions" data-appt="${esc(apptId)}">
            <button type="button" class="btn btn-primary btn-approve" data-act="approve" data-appt="${esc(apptId)}">${esc(I18N.t('sess.approve'))}</button>
            <button type="button" class="btn btn-ghost btn-decline" data-act="decline" data-appt="${esc(apptId)}">${esc(I18N.t('sess.decline'))}</button>
        </div>`;
    }
    // Run 15 §5.4: a `payment_link` ref can never legitimately reach a teacher —
    // the office resolver renders it `unavailable`. Named here so the card says
    // the honest word instead of calling it a session.
    const REF_LABEL_KEY = { session_request: 'ref.appRequest', payment_link: 'ref.payment', appointment: 'ref.session' };
    const REF_GONE_KEY = { session_request: 'ref.goneRequest', payment_link: 'ref.gonePayment', appointment: 'ref.goneSession' };
    function refCardHtml(ref) {
        if (!ref || !ref.type) return '';
        const label = I18N.t(REF_LABEL_KEY[ref.type] || 'ref.session');
        if (ref.unavailable || ref.type === 'payment_link') {
            return `<div class="ref-card ref-unavailable">${esc(I18N.t('ref.unavailable', {
                label: label, word: I18N.t(REF_GONE_KEY[ref.type] || 'ref.goneItem'),
            }))}</div>`;
        }
        const facts = [];
        if (ref.subject) facts.push(userText(ref.subject));
        if (ref.type === 'appointment') {
            if (ref.starts_at) facts.push(esc(I18N.t('fmt.dayTime', { day: fmtDay(ref.starts_at), time: fmtTime(ref.starts_at) })));
            if (ref.duration_min) facts.push(esc(fmtMin(Number(ref.duration_min))));
        } else {
            if (ref.kind) facts.push(esc(ref.kind === 'new' ? I18N.t('ref.kindNew') : ref.kind === 'reschedule' ? I18N.t('ref.kindReschedule') : ref.kind === 'cancel' ? I18N.t('ref.kindCancel') : ref.kind));
            if (ref.preferred_days) facts.push(userText(ref.preferred_days));
            if (ref.preferred_time) facts.push(userText(ref.preferred_time));
            if (ref.starts_at) facts.push(esc(I18N.t('fmt.dayTime', { day: fmtDay(ref.starts_at), time: fmtTime(ref.starts_at) })));
        }
        const total = Number(ref.students_count) || 0;
        return `<div class="ref-card" data-ref-type="${esc(ref.type)}" data-ref-id="${esc(ref.id)}">
            <div class="ref-card-head"><span class="ref-card-type">📌 ${esc(label)}</span>${refStatePill(ref)}</div>
            ${ref.student_name ? `<div class="ref-card-name">${userText(ref.student_name)}${total > 1 ? ` <span class="pill pill-group">${esc(I18N.t(countKey('sess.more', total - 1), { n: total - 1 }))}</span>` : ''}</div>` : ''}
            ${facts.length ? `<div class="ref-card-facts">${facts.join(' · ')}</div>` : ''}
            ${ref.type === 'session_request' && ref.note ? `<div class="ref-card-facts">${userText(ref.note)}</div>` : ''}
            ${ref.teacher_declined && ref.teacher_decline_reason
                ? `<div class="ref-card-facts s-decline-reason">${esc(I18N.t('sess.yourReason', { reason: ref.teacher_decline_reason }))}</div>` : ''}
            ${refCanAct(ref) ? approveActionsHtml(ref.id, !!ref.teacher_declined) : ''}
        </div>`;
    }

    function chatFileHtml(t, f) {
        const url = msgUrls(t).file(f.id);
        const mime = String(f.mime || '');
        if (mime.indexOf('audio/') === 0) return VoiceLib.playerHtml(url, f.duration_ms);
        const heic = mime === 'image/heic' || mime === 'image/heif';
        if (mime.indexOf('image/') === 0 && !(heic && !VoiceLib.isSafari())) {
            return `<a href="${esc(url)}" target="_blank" rel="noopener"><img class="chat-img" src="${esc(url)}" alt="${esc(f.name || I18N.t('msg.photoFallback'))}"></a>`;
        }
        if (heic) {
            // No whitespace between the children: .chat-bubble is pre-wrap.
            return `<div class="chat-bubble chat-file-bubble"><a class="chat-file chat-file-plain" href="${esc(url)}" target="_blank" rel="noopener" download>🖼 ${fileName(f.name || I18N.t('msg.photoFallback'))}</a><span class="muted small">${esc(I18N.t('msg.heicHint'))}</span></div>`;
        }
        return `<a class="chat-file" href="${esc(url)}" target="_blank" rel="noopener">📎 ${fileName(f.name || I18N.t('offer.fileFallback'))}</a>`;
    }

    function msgBubble(m) {
        const t = msgOpenThread || {};
        const mine = m.sender === 'teacher';
        let inner = '';
        if (m.ref) inner += refCardHtml(m.ref);
        // Run 29 · a link in a message was dead text on every web surface.
        // Links.html() is the ONE renderer the panel, this portal and the manager
        // console share — one rule, one escaping, no drift — and it builds only
        // from escaped pieces, so the body is still never inserted as HTML. The
        // guard keeps the thread readable if /links.js ever fails to load.
        if (m.body) inner += `<div class="chat-bubble">${window.Links ? Links.html(m.body) : esc(m.body)}</div>`;
        if (m.file && m.file.id) inner += chatFileHtml(t, m.file);
        if (!inner) inner = `<div class="chat-bubble"><span class="muted">${esc(I18N.t('msg.emptyMessage'))}</span></div>`;
        const who = mine ? I18N.t('msg.you')
            : isOffice(t) ? (m.sender_name || I18N.t('msg.office'))
                : (t.student_name || I18N.t('common.student'));
        return `<div class="chat-msg ${mine ? 'from-me' : 'from-them'}">${inner}
            <div class="chat-meta">${esc(I18N.t('msg.meta', { who: who, day: fmtDay(m.created_at), time: fmtTime(m.created_at) }))}</div></div>`;
    }

    // FX (program fix round, item 8) — the same defect as the panel's Inbox, in
    // its twin: the scroll-to-newest ran before any photo had loaded, so a
    // thread with photos opened short of its last message. Re-scroll when an
    // image finishes loading, but only while the reader is still at the bottom.
    // (A re-render's own scroll clamp is ignored for 400 ms — see the panel twin.)
    let msgPinned = true;
    let msgRenderedAt = 0;
    function renderMsgMessages(forceScroll) {
        const host = $('msgMsgs');
        const nearBottom = host.scrollHeight - host.scrollTop - host.clientHeight < 80;
        host.innerHTML = msgMsgs.length
            ? msgMsgs.map(msgBubble).join('')
            : `<p class="muted">${esc(I18N.t('msg.noMessages'))}</p>`;
        msgPinned = !!(forceScroll || nearBottom);
        msgRenderedAt = performance.now();
        if (msgPinned) host.scrollTop = host.scrollHeight;
    }
    $('msgMsgs').addEventListener('scroll', () => {
        if (performance.now() - msgRenderedAt < 400) return;
        const host = $('msgMsgs');
        msgPinned = host.scrollHeight - host.scrollTop - host.clientHeight < 80;
    }, { passive: true });
    $('msgMsgs').addEventListener('load', e => {
        if (e.target && e.target.tagName === 'IMG' && msgPinned) { const host = $('msgMsgs'); host.scrollTop = host.scrollHeight; }
    }, true);
    VoiceLib.bindPlayers($('msgMsgs'));

    // ── Approve / Decline (Run 14 §5.3) — ONE delegated handler for the cards
    //    in the office thread, the session cards and the pinned card. ──
    async function actOnSession(apptId, act, note, btn) {
        const path = `/api/instructor/appointments/${encodeURIComponent(apptId)}/${act}`;
        if (btn) btn.disabled = true;
        try {
            await postJson(path, act === 'decline' && note ? { note } : {});
            // Run 15 §6.8: declining no longer cancels anything — say what really
            // happens next so he does not expect it to disappear.
            toast(act === 'approve'
                ? I18N.t('sess.approvedToast')
                : I18N.t('sess.declinedToast'));
            // Every surface that shows this session re-derives its state.
            if (msgOpenThread) loadMsgMessages(true);
            schedLoaded = false; loadSchedule(); loadCalendar(); // loadCalendar: the month cursor may not exist yet
            const pinned = $('pinnedCard').querySelector(`[data-appt="${CSS.escape(String(apptId))}"]`);
            if (pinned) pinSession(apptId, $('pinnedLabel').textContent, { quiet: true });
        } catch (err) {
            if (btn) btn.disabled = false;
            if (!isSilent(err)) toast(err.message, 'warn');
        }
    }
    function declineFormHtml(apptId) {
        return `<div class="decline-form" data-appt="${esc(apptId)}">
            <label for="declineNote-${esc(apptId)}">${esc(I18N.t('sess.declineLabel'))}</label>
            <textarea id="declineNote-${esc(apptId)}" rows="2" maxlength="500" placeholder="${esc(I18N.t('sess.declinePlaceholder'))}"></textarea>
            <div class="s-actions">
                <button type="button" class="btn btn-ghost" data-act="decline-back" data-appt="${esc(apptId)}">${esc(I18N.t('common.back'))}</button>
                <button type="button" class="btn btn-danger" data-act="decline-confirm" data-appt="${esc(apptId)}">${esc(I18N.t('sess.declineConfirm'))}</button>
            </div>
        </div>`;
    }
    function onApproveClick(e) {
        const btn = e.target.closest && e.target.closest('button[data-act][data-appt]');
        if (!btn) return;
        const act = btn.dataset.act, apptId = btn.dataset.appt;
        const row = btn.closest('.approve-actions, .decline-form');
        if (act === 'approve') { actOnSession(apptId, 'approve', '', btn); return; }
        if (act === 'decline') {
            // Swap the action row for the reason form — no prompt() dialogs.
            if (row) row.outerHTML = declineFormHtml(apptId);
            const ta = document.getElementById('declineNote-' + apptId);
            if (ta) ta.focus();
            return;
        }
        if (act === 'decline-back') { if (row) row.outerHTML = approveActionsHtml(apptId); return; }
        if (act === 'decline-confirm') {
            const ta = document.getElementById('declineNote-' + apptId);
            actOnSession(apptId, 'decline', ta ? ta.value.trim() : '', btn);
        }
    }
    ['msgMsgs', 'schedList', 'pinnedCard'].forEach(id => $(id).addEventListener('click', onApproveClick));

    $('msgBackBtn').addEventListener('click', () => {
        msgOpenThread = null;
        msgMsgs = [];
        if (msgRecorder.recording) msgRecorder.cancel();
        VoiceLib.stopAll(); // leaving the thread: nothing may keep playing out of sight
        $('msgVoiceBar').hidden = true;
        $('msgComposer').hidden = false;
        $('msgThreadWrap').hidden = true;
        $('msgListWrap').hidden = false;
        loadMsgThreads(false);
    });

    function setMsgFile(f) {
        msgFileSel = f || null;
        $('msgFileChip').hidden = !f;
        // The device's own file name, forced left-to-right like every other one.
        if (f) { setMsgVoice(null); $('msgFileChipText').textContent = '📎 ' + I18N.ltr(f.name); }
        else $('msgFile').value = '';
    }
    $('msgFile').addEventListener('change', e => {
        const f = e.target.files && e.target.files[0];
        if (!f) return;
        if (f.size > MSG_FILE_MAX) {
            $('msgErr').textContent = I18N.t('msg.tooBig');
            setMsgFile(null);
            return;
        }
        $('msgErr').textContent = '';
        setMsgFile(f);
    });
    $('msgFileChipX').addEventListener('click', () => setMsgFile(null));

    // ── Voice note (Run 14 F6; the format is pinned in /voice.js) ──
    if (!VoiceLib.supported()) $('msgMicBtn').hidden = true; // C-VOICE-FF
    function setMsgVoice(v) {
        if (msgVoice && msgVoice.url) { try { URL.revokeObjectURL(msgVoice.url); } catch (_) { /* */ } }
        msgVoice = v || null;
        const host = $('msgVoiceChipPlayer');
        if (v) {
            setMsgFile(null);
            host.innerHTML = VoiceLib.playerHtml(v.url, v.durationMs, 'voice-preview');
            VoiceLib.bindPlayers(host);
            $('msgVoiceChip').hidden = false;
        } else {
            host.innerHTML = '';
            $('msgVoiceChip').hidden = true;
        }
    }
    $('msgVoiceChipX').addEventListener('click', () => setMsgVoice(null));
    const msgRecorder = VoiceLib.createRecorder({
        onTick: ms => { $('msgVoiceTime').textContent = VoiceLib.fmtClock(ms); },
        onDone: (blob, durationMs) => {
            $('msgVoiceBar').hidden = true;
            $('msgComposer').hidden = false;
            setMsgVoice({ blob, durationMs, url: URL.createObjectURL(blob) });
        },
        onError: msg => {
            $('msgVoiceBar').hidden = true;
            $('msgComposer').hidden = false;
            $('msgErr').textContent = msg;
        },
    });
    $('msgMicBtn').addEventListener('click', async () => {
        if (!msgOpenThread) return;
        $('msgErr').textContent = '';
        $('msgVoiceTime').textContent = '0:00';
        const ok = await msgRecorder.start();
        if (!ok) return;
        $('msgComposer').hidden = true;
        $('msgVoiceBar').hidden = false;
    });
    $('msgVoiceStop').addEventListener('click', () => msgRecorder.stop());
    $('msgVoiceCancel').addEventListener('click', () => {
        msgRecorder.cancel();
        $('msgVoiceBar').hidden = true;
        $('msgComposer').hidden = false;
    });

    async function sendMsg() {
        const t = msgOpenThread;
        if (!t || msgSending) return;
        const body = $('msgInput').value.trim();
        if (!body && !msgFileSel && !msgVoice) { $('msgErr').textContent = I18N.t('msg.needContent'); return; }
        $('msgErr').textContent = '';
        msgSending = true;
        $('msgSendBtn').disabled = true;
        try {
            const fd = new FormData();
            if (body) fd.append('body', body);
            if (msgVoice) {
                fd.append('kind', 'voice');
                fd.append('duration_ms', String(msgVoice.durationMs));
                fd.append('file', VoiceLib.toFile(msgVoice.blob));
            } else if (msgFileSel) {
                fd.append('file', msgFileSel);
            }
            await postForm(msgUrls(t).messages, fd);
            $('msgInput').value = '';
            setMsgFile(null);
            setMsgVoice(null);
            await loadMsgMessages(true);
            loadMsgThreads(false); // preview + order
        } catch (err) {
            // The server's reason, verbatim (bilingual for a refused upload).
            if (!isSilent(err)) $('msgErr').textContent = err.message;
        } finally {
            msgSending = false;
            $('msgSendBtn').disabled = false;
        }
    }
    $('msgSendBtn').addEventListener('click', sendMsg);
    $('msgInput').addEventListener('keydown', e => {
        if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMsg(); }
    });

    // Polling (§8: no sockets): the open conversation every 5 s, the thread list
    // every 30 s — so the tab badge stays honest whichever tab is open. Both
    // stop the moment a takeover screen halts the portal.
    function startMsgPolling() {
        setInterval(() => {
            if (halted || document.visibilityState !== 'visible') return;
            if (currentTab() === 'messages' && msgOpenThread) loadMsgMessages(false);
        }, 5000);
        setInterval(() => {
            if (halted || document.visibilityState !== 'visible') return;
            loadMsgThreads(false);
            loadOffers(false); // Run 20: re-renders only when an offer changed state
            loadLengthChecks(false); // Run 37: the badge + an open sheet; never opens one
        }, 30000);
    }

    // ══════════════ My earnings ══════════════

    async function loadEarnings() {
        $('earnLoading').hidden = earnLoaded;
        try {
            const e = await apiJson('/api/instructor/earnings');
            earnLoaded = true;
            renderEarnings(e || {});
        } catch (err) {
            if (isSilent(err)) return;
            $('earnLoading').textContent = err.message;
        }
    }

    function renderEarnings(e) {
        $('earnLoading').hidden = true;
        $('earnBody').hidden = false;

        // needs_rate → say so and print no misleading zero for money we cannot
        // work out. What was ALREADY transferred is a stored amount, not a
        // computed one, so it stays truthful and is still shown.
        const notice = $('earnRateNotice');
        notice.hidden = !e.needs_rate;
        // ⚠ Run 48: with a figure to show (a REMOVED rate — earlier months still
        // priced), the shipped sentence "we cannot work out what you have earned"
        // would be false above it; that state alone reads earn.rateNoticeSome.
        if (e.needs_rate) notice.textContent = I18N.t(e.total_pending_kwd == null ? 'earn.rateNotice' : 'earn.rateNoticeSome');
        // ⚠ Run 48 (O8): a month is priced at the terms its classes were TAUGHT
        // under, so `needs_rate` (his CURRENT terms) no longer decides whether a
        // figure exists — a teacher whose rate was removed is still owed his
        // earlier months at the old rate, and the server sends that total as a
        // number (routes/instructor.js). So the figure is shown whenever the
        // server sends one, and the em dash only when it sends none. With no rate
        // history this is the shipped output exactly: a needs-rate teacher's
        // total is always null then, everyone else's always a number.
        if (e.total_pending_kwd == null) {
            $('earnTotal').textContent = '—';
            $('earnPending').textContent = '—';
        } else {
            $('earnTotal').innerHTML = money(e.total_earned_kwd);
            $('earnPending').innerHTML = money(e.total_pending_kwd);
        }
        $('earnPaid').innerHTML = money(e.total_paid_kwd);

        // Q7 — his own rate, in words, under the numbers it produced. Hidden only
        // when there is no rate at all (earnRateNotice above already says so, and
        // repeating it here would just be noise). The 10% line is shown ONLY when
        // it applies: without it the teacher multiplies hours × rate, gets a bigger
        // number than "Total earned", and phones the office.
        const rateEl = $('earnRate');
        const commissionLine = e.commission_10
            ? I18N.t('earn.commission', { pct: '<strong>10%</strong>' })
            : '';
        const tiers = (e.rate_tiers && typeof e.rate_tiers === 'object') ? e.rate_tiers : null;
        if (tiers) {
            // Run 12: per-group-size rates. Exactly one of hourly_rate_kwd /
            // rate_tiers is ever set — the office chose "depends on group size".
            rateEl.hidden = false;
            const tier = k => '<strong>' + esc(fmtKwd(tiers[k])) + '</strong>';
            rateEl.innerHTML = I18N.t('earn.rateTiers', {
                r1: tier('1'), r2: tier('2'), r3: tier('3'), r4: tier('4'), r5: tier('5plus'),
            }) + commissionLine;
        } else if (e.hourly_rate_kwd == null || isNaN(Number(e.hourly_rate_kwd))) {
            rateEl.hidden = true;
            rateEl.textContent = '';
        } else {
            rateEl.hidden = false;
            rateEl.innerHTML = I18N.t('earn.rate', {
                rate: '<strong>' + esc(I18N.t('earn.rateAmount', { kwd: fmtKwd(e.hourly_rate_kwd) })) + '</strong>',
            }) + commissionLine;
        }

        // Run 48 (plan §6 E5b-5, §11) — "Your rate changed on …", its own line.
        const changed = $('earnRateChanged');
        if (changed) {
            const line = rateChangedText(e);
            changed.hidden = !line;
            changed.textContent = line;
        }

        renderBundleRates(e, !!tiers);

        const sessions = Number(e.completed_sessions_alltime) || 0;
        $('earnActivity').textContent = sessions
            ? I18N.t(countKey('earn.activity', sessions), { hours: fmtHours(e.hours_taught_alltime), n: sessions })
            : I18N.t('earn.noSessions');

        $('pendingWrap').innerHTML = pendingMonthsHtml(e);

        const payouts = Array.isArray(e.payouts) ? e.payouts : [];
        $('payoutsWrap').innerHTML = payouts.length
            ? `<div class="tbl-scroll"><table class="tbl">
                 <thead><tr><th>${esc(I18N.t('earn.thMonth'))}</th><th>${esc(I18N.t('earn.thAmount'))}</th><th>${esc(I18N.t('earn.thRecorded'))}</th><th>${esc(I18N.t('earn.thNote'))}</th></tr></thead>
                 <tbody>${payouts.map(p => `<tr>
                     <td>${esc(fmtMonth(p.month))}</td>
                     <td class="num">${esc(I18N.t('earn.rateAmount', { kwd: fmtKwd(p.amount_kwd) }))}</td>
                     <td>${esc(p.created_at ? fmtDay(p.created_at) : '—')}</td>
                     <td>${userText(p.note || '—')}</td>
                 </tr>`).join('')}</tbody></table></div>`
            : `<p class="muted">${esc(I18N.t('earn.noTransfers'))}</p>`;
    }

    // Run 47 (plan §2.6, §11; amendment A15) — "Still pending, by month".
    //
    // A month whose figure includes a pay adjustment from the office (the
    // server's `adjust_kwd`, folded into `computed_net` by payroll.js — the
    // portal works out nothing) carries a `*`, and ONE footnote sits under the
    // table: `earn.adjusted`. The marker is appended OUTSIDE the isolated
    // figure — fmtKwd() isolates the number, t() isolates the value it
    // substitutes, and the ' *' follows the whole amount — so on the Arabic
    // path it can never be pulled inside the figure's run and land between the
    // digits and the currency. No adjustment anywhere ⇒ the markup is the
    // pre-Run-47 markup, character for character (no marker, no footnote).
    //
    // ⚠ A managed teacher never reaches this: applyManaged() removes the
    // Earnings tab and the server answers /earnings 403 before any money read
    // (routes/instructor.js) — so the footnote, which lives only inside this
    // table, cannot render for him (D-D3).
    function isAdjustedMonth(m) {
        const a = Number(m && m.adjust_kwd);
        return Number.isFinite(a) && Math.round(a * 1000) !== 0;
    }
    // ⚠ Run 48 (O8): whether a MONTH has a figure is the month's own answer — the
    // server prices each month at the terms its classes were taught under, so a
    // month carries `computed_net: null` when (and only when) nothing in it could
    // be priced (no rate then), whatever `needs_rate` (his CURRENT terms) says. A
    // removed rate leaves earlier months priced; a first rate started part-way
    // leaves the months before it unpriced. With no rate history this is the
    // shipped markup exactly: needs_rate ⇔ every month null.
    function pendingMonthsHtml(e) {
        const hasFigure = (m) => !!m && m.computed_net !== null && m.computed_net !== undefined;
        const months = Array.isArray(e.pending_months) ? e.pending_months : [];
        if (!months.length) return `<p class="muted">${esc(I18N.t('earn.nothingPending'))}</p>`;
        const marked = months.some(m => hasFigure(m) && isAdjustedMonth(m));
        return `<div class="tbl-scroll"><table class="tbl">
                 <thead><tr><th>${esc(I18N.t('earn.thMonth'))}</th><th>${esc(I18N.t('earn.thHours'))}</th><th>${esc(I18N.t('earn.thAmount'))}</th></tr></thead>
                 <tbody>${months.map(m => `<tr>
                     <td>${esc(fmtMonth(m.month))}</td>
                     <td class="num">${esc(fmtHours(m.hours))}</td>
                     <td class="num">${!hasFigure(m) ? '—' : esc(I18N.t('earn.rateAmount', { kwd: fmtKwd(m.computed_net) })) + (isAdjustedMonth(m) ? ' *' : '')}</td>
                 </tr>`).join('')}</tbody></table></div>`
            + (marked ? `<p class="hint adj-note">${esc(I18N.t('earn.adjusted'))}</p>` : '');
    }
    // Run 48 (plan §6 E5b-5, §11) — "Your rate changed on {date}. Classes that
    // started before then are paid at your previous rate." Shown ONLY while it
    // explains something on this screen: `rate_since` (when his current terms
    // began — null when they never changed) is set AND a still-pending month is
    // on or before that month (a month that holds classes from before the
    // change). Once those months are transferred the line goes away; it would
    // otherwise be noise. The month is read in the ORG timezone (ymdOrg), the
    // same one the server buckets pending months in. The date is fmtDay()'s,
    // which isolates itself (Run 22 A1) — never <bdi>.
    function rateChangedText(e) {
        if (!e || !e.rate_since) return '';
        const since = ymdOrg(e.rate_since).slice(0, 7);
        if (!/^\d{4}-\d{2}$/.test(since)) return '';
        const months = Array.isArray(e.pending_months) ? e.pending_months : [];
        if (!months.some(m => m && String(m.month) <= since)) return '';
        return I18N.t('earn.rateChanged', { date: fmtDay(e.rate_since) });
    }

    // Run 28 (owner decision B14) — his rate per package.
    //
    // ⚠ `bundle_rates_named` is the RESOLVED list the server sends — an array of
    // {bundle_id, name, rate_kwd}, ALWAYS present and empty for the 46 of 48
    // teachers who are not opted in. The `_named` half of the key is what tells
    // it apart from `bundle_rates`, the raw {bundle_id: rate} JSONB map the
    // panel writes and payroll reads; that map never reaches this surface.
    // routes/instructor.js bundleRatesFor() is where the two are reconciled,
    // and it is also what keeps this list in the same order as the manager
    // console's.
    //
    // ⚠ NO NEW i18n PLACEHOLDER, and that is binding (amendment A5). The name
    // and the amount are two table cells, the amount going through the already
    // exempt `earn.rateAmount`, so no Arabic sentence here carries a number and
    // student-app/tests/portal-i18n-counts.test.js needs no new exemption.
    //
    // The name is esc()'d but NOT userText()'d: t() isolates every value it
    // substitutes on the Arabic path, and a table CELL is its own bidi context
    // already — the `earn.managed` precedent. Escaping is what matters, because
    // a bundle name is typed by the office.
    function renderBundleRates(e, hasTiers) {
        const rows = Array.isArray(e.bundle_rates_named) ? e.bundle_rates_named : [];
        const panel = $('earnBundlePanel');
        if (!panel) return;
        if (!rows.length) { panel.hidden = true; return; }
        panel.hidden = false;
        // Only a teacher on per-group-size rates needs telling that a package
        // rate is ONE number (B13) — for everyone else it is unremarkable.
        const flat = $('earnBundleFlat');
        if (flat) {
            flat.hidden = !hasTiers;
            flat.textContent = hasTiers ? I18N.t('earn.bundleRatesFlat') : '';
        }
        $('bundleRatesWrap').innerHTML = `<div class="tbl-scroll"><table class="tbl">
             <thead><tr><th>${esc(I18N.t('earn.thBundle'))}</th><th>${esc(I18N.t('earn.thRatePerHour'))}</th></tr></thead>
             <tbody>${rows.map(b => `<tr>
                 <td>${esc(b.name)}</td>
                 <td class="num">${esc(I18N.t('earn.rateAmount', { kwd: fmtKwd(b.rate_kwd) }))}</td>
             </tr>`).join('')}</tbody></table></div>`;
    }

    // ══════════════ My working hours (Run 23) ══════════════
    //
    // The model flipped (owner decision B1): he declares the hours he NORMALLY
    // WORKS, as a repeating weekly template, plus date overrides for one-offs
    // and his own gap between classes. Everything the week-by-week model needed
    // — the week strip, "Same as last week", the carried banner, the week note,
    // the per-week confirm and the 40 `avail.*` strings — went with it (D-O6).
    //
    // TWO SAVES, ON PURPOSE. The weekly TEMPLATE is a draft in `hoursDraft`
    // until he presses Save, which replaces it wholesale in one PUT. A DATE
    // CHANGE is its own record and is written the moment he adds it (its own
    // POST / DELETE), because it is a fact about one date rather than an edit to
    // the pattern — and because mixing the two would make one "Save" button mean
    // two different things.
    //
    // ⚠ NOTHING HERE RE-IMPLEMENTS A RULE. The overlap rule, the per-day cap,
    // the 24:00 end, the live-override cap, the horizon and the buffer ceiling
    // all live in availability.js on the server; the two checks below exist only
    // so the teacher is not made to wait for a round trip to learn he typed
    // 18:00–17:00, and they are worded with the SERVER's own sentences. Every
    // other refusal is shown verbatim from the server.
    //
    // ⚠ AN EMPTY TEMPLATE IS A REAL ANSWER (amendment A2), and this file must
    // keep the two states apart everywhere it renders them:
    //     hours_set=false → he has never answered   → the amber nudge, on EVERY tab
    //     hours_set=true, hours_bookable=false → "I have no fixed working hours"
    //                                          → informational, never amber
    // Confusing them either nags a teacher for an answer he already gave, or
    // tells the office he is bookable when he said the opposite.

    // Owner decision D5 (Run 56, 2026-10-27) SUPERSEDES Run 23 ruling O-F
    // ("0 / 5 / 10 / 15 / 30", plan-run23.md) — his words: "also for the
    // teacher admin portal for the breaks length between classes i want also
    // 60 mintuine 90 minutes 120 mintues". Client-only: the one server parser
    // (availability.parseBufferMin) already accepts 0..MAX_BUFFER_MIN = 120, so
    // 120 is the ceiling here too — a chip above it would be refused on Save.
    // The labels need no new string: fmtMin takes 60/90/120 through the fmt.min
    // family's 11+ wording ("60 دقيقة"). .buffer-chips wraps (app.css).
    const BUFFER_CHOICES = [0, 5, 10, 15, 30, 60, 90, 120];

    let hours = null;          // the last server payload (seam S4)
    let hoursLoaded = false;
    let hoursDraft = null;     // [{weekday, windows:[{start_time,end_time}]}] ×7
    let hoursBuffer = 0;
    let hoursAddDay = null;    // the ONE weekday whose "+ Add hours" form is open
    let hoursAddErr = '';
    let ovOpen = false;        // the "change a day" form
    let ovKind = 'off';

    function hoursSevenDays(payload) {
        const by = {};
        ((payload && payload.weekdays) || []).forEach(d => {
            if (!d || !Number.isInteger(Number(d.weekday))) return;
            by[Number(d.weekday)] = (Array.isArray(d.windows) ? d.windows : [])
                .map(w => ({ start_time: String(w.start_time || ''), end_time: String(w.end_time || '') }))
                .filter(w => w.start_time && w.end_time);
        });
        const out = [];
        for (let wd = 0; wd <= 6; wd++) out.push({ weekday: wd, windows: (by[wd] || []).slice() });
        return out;
    }
    function hoursKeyOf(days, buffer) {
        return JSON.stringify({
            b: Number(buffer) || 0,
            d: (days || []).map(d => d.windows.slice()
                .sort((a, b) => (toMin(a.start_time) || 0) - (toMin(b.start_time) || 0))
                .map(w => w.start_time + '-' + w.end_time)),
        });
    }
    function hoursDirty() {
        if (!hours || !hoursDraft) return false;
        return hoursKeyOf(hoursDraft, hoursBuffer) !== hoursKeyOf(hoursSevenDays(hours), hours.buffer_min);
    }
    function markHoursDirty() {
        $('hoursDirty').hidden = !hoursDirty();
    }

    // The cross-tab nudge (plan §5.4). Driven by /me at boot and re-driven by
    // every hours payload, so pressing Save makes it disappear without a reload.
    function renderHoursNudge() {
        const answered = hours ? !!hours.hours_set : !!(me && me.hours_set);
        $('hoursNudge').hidden = answered;
        $('hoursTabBadge').hidden = answered;
    }

    async function loadHours() {
        $('hoursLoading').hidden = hoursLoaded;
        if (!hoursLoaded) $('hoursBody').hidden = true;
        try {
            const data = await apiJson('/api/instructor/working-hours');
            hoursLoaded = true;
            applyHours(data);
        } catch (err) {
            if (isSilent(err)) return;
            $('hoursLoading').hidden = false;
            $('hoursLoading').textContent = err.message;
        }
    }

    function applyHours(data) {
        hours = data || {};
        hoursDraft = hoursSevenDays(hours);
        hoursBuffer = Number(hours.buffer_min) || 0;
        hoursAddDay = null;
        hoursAddErr = '';
        // A server answer is the truth about the nudge too — /me was read once,
        // at boot, and is stale the moment he saves.
        if (me) { me.hours_set = !!hours.hours_set; me.hours_bookable = !!hours.hours_bookable; }
        $('hoursLoading').hidden = true;
        $('hoursBody').hidden = false;
        renderHours();
        renderHoursNudge();
        // The offer cards gate "any time in my working hours" on hours_bookable,
        // so a teacher who sets his hours and walks back to an open offer must
        // not find the option still disabled.
        if (offersLoaded) renderOffers();
    }

    function maxWindowsPerDay() {
        const n = Number(hours && hours.max_windows_per_day);
        // The server is the authority; this is only what stops the UI OFFERING
        // a window it would refuse. A missing value means "do not pre-empt the
        // server" — never a guessed cap.
        return Number.isFinite(n) && n > 0 ? n : Infinity;
    }

    function renderHours() {
        // ── the answered-but-empty sentence (amendment A2) ──
        const state = $('hoursState');
        if (hours && hours.hours_set && !hours.hours_bookable) {
            state.hidden = false;
            state.className = 'notice';
            state.textContent = I18N.t('hours.noFixed');
        } else {
            state.hidden = true;
        }

        // Run 37: fmtDayTime, not fmt.dayTime nested inside hours.savedAt —
        // the nested composite rendered "16:00 · 2026" to an Arabic reader
        // (pre-existing since Run 23; the same defect the length sheet hit,
        // measured and fixed at the formatter — see fmtDayTime).
        $('hoursSavedAt').textContent = (hours && hours.set_at)
            ? I18N.t('hours.savedAt', { date: fmtDayTime(hours.set_at) })
            : '';

        renderWeekDays();
        renderBufferChips();
        renderOverrides();
        markHoursDirty();
    }

    function renderWeekDays() {
        const names = dayNames();
        const cap = maxWindowsPerDay();
        $('weekDays').innerHTML = (hoursDraft || []).map(d => {
            const wins = d.windows.slice()
                .sort((a, b) => (toMin(a.start_time) || 0) - (toMin(b.start_time) || 0));
            const rows = wins.length
                ? wins.map(w => {
                    const i = d.windows.indexOf(w);
                    return `<div class="hw">
                                <span class="hw-range">${esc(fmtRange(w.start_time, w.end_time))}</span>
                                <button type="button" class="blk-del" data-hact="rm" data-wd="${d.weekday}" data-i="${i}"
                                    aria-label="${esc(I18N.t('hours.removeWindow'))}">✕</button>
                            </div>`;
                }).join('')
                : `<p class="hd-off">${esc(I18N.t('hours.dayOff'))}</p>`;
            const full = wins.length >= cap;
            const open = hoursAddDay === d.weekday;
            const form = open ? `<div class="hd-add">
                    <label class="fld fld-from"><span>${esc(I18N.t('hours.from'))}</span>
                        <input type="time" step="300" data-hfield="from" data-wd="${d.weekday}" value="16:00"></label>
                    <label class="fld fld-to"><span>${esc(I18N.t('hours.to'))}</span>
                        <input type="time" step="300" data-hfield="to" data-wd="${d.weekday}" value="21:00"></label>
                    <div class="fld fld-add">
                        <button type="button" class="btn btn-primary" data-hact="add-save" data-wd="${d.weekday}">${esc(I18N.t('hours.addConfirm'))}</button>
                    </div>
                    <div class="fld fld-cancel">
                        <button type="button" class="btn btn-ghost" data-hact="add-cancel">${esc(I18N.t('common.cancel'))}</button>
                    </div>
                    ${hoursAddErr ? `<p class="err hd-err">${esc(hoursAddErr)}</p>` : ''}
                </div>` : '';
            return `<div class="hday" data-wd="${d.weekday}">
                    <div class="hd-head">
                        <span class="hd-name">${esc(names[d.weekday])}</span>
                        ${wins.length ? `<button type="button" class="link-btn" data-hact="copy" data-wd="${d.weekday}">${esc(I18N.t('hours.copyToAll', { day: names[d.weekday] }))}</button>` : ''}
                    </div>
                    <div class="hd-body">${rows}</div>
                    ${full
                    ? `<p class="hd-full">${esc(I18N.t('hours.dayFull'))}</p>`
                    : (open ? '' : `<button type="button" class="link-btn hd-add-btn" data-hact="add-open" data-wd="${d.weekday}">${esc(I18N.t('hours.addWindow'))}</button>`)}
                    ${form}
                </div>`;
        }).join('');
    }

    function renderBufferChips() {
        $('bufferChips').innerHTML = BUFFER_CHOICES.map(n => {
            const on = Number(hoursBuffer) === n;
            // The minutes go through fmtMin, which agrees the Arabic noun with
            // the number through the shipped fmt.min family — never a literal.
            const label = n === 0 ? I18N.t('hours.bufferNone') : fmtMin(n);
            return `<button type="button" class="preset-chip${on ? ' active' : ''}" data-hact="buffer" data-min="${n}" aria-pressed="${on}">${esc(label)}</button>`;
        }).join('');
    }

    function renderOverrides() {
        const list = (hours && Array.isArray(hours.overrides)) ? hours.overrides : [];
        $('ovList').innerHTML = list.length
            ? list.map(o => {
                const when = o.kind === 'off'
                    ? I18N.t('hours.ovRowOff', { date: fmtYmd(o.day, false, true) })
                    : I18N.t('hours.ovRowCustom', { date: fmtYmd(o.day, false, true), range: fmtRange(o.start_time, o.end_time) });
                return `<div class="blk">
                        <div class="blk-main">
                            <div class="blk-when">${esc(when)}</div>
                            ${o.note ? `<div class="blk-reason">${userText(o.note)}</div>` : ''}
                        </div>
                        <button type="button" class="blk-del" data-hact="ov-rm" data-id="${esc(o.id)}"
                            aria-label="${esc(I18N.t('hours.ovRemove'))}">✕</button>
                    </div>`;
            }).join('')
            : `<p class="blocks-empty">${esc(I18N.t('hours.ovNone'))}</p>`;

        const w = (hours && hours.override_window) || {};
        $('ovWindow').textContent = w.to ? I18N.t('hours.ovWindow', { date: fmtYmd(w.to, true, false) }) : '';
        // The date input is bounded by the SERVER's own window, so a date the
        // writer would refuse cannot be typed in the first place.
        if (w.from) $('ovDate').min = w.from;
        if (w.to) $('ovDate').max = w.to;
        $('ovForm').hidden = !ovOpen;
        $('ovAddBtn').hidden = ovOpen;
    }

    // ── the weekly template's own events ──
    $('weekDays').addEventListener('click', (e) => {
        const btn = e.target.closest && e.target.closest('[data-hact]');
        if (!btn) return;
        const wd = Number(btn.dataset.wd);
        switch (btn.dataset.hact) {
            case 'add-open':
                hoursAddDay = wd;
                hoursAddErr = '';
                renderWeekDays();
                break;
            case 'add-cancel':
                hoursAddDay = null;
                hoursAddErr = '';
                renderWeekDays();
                break;
            case 'add-save': {
                const card = btn.closest('.hday');
                const from = card.querySelector('[data-hfield="from"]').value;
                const to = card.querySelector('[data-hfield="to"]').value;
                const s = toMin(from), en = toMin(to);
                if (s == null || en == null || en <= s) { hoursAddErr = I18N.t('hours.errTimes'); renderWeekDays(); return; }
                const day = hoursDraft[wd];
                if (day.windows.some(w => toMin(w.start_time) < en && toMin(w.end_time) > s)) {
                    hoursAddErr = I18N.t('hours.errOverlap'); renderWeekDays(); return;
                }
                day.windows.push({ start_time: from, end_time: to });
                hoursAddDay = null;
                hoursAddErr = '';
                renderWeekDays();
                markHoursDirty();
                break;
            }
            case 'rm': {
                const i = Number(btn.dataset.i);
                if (i >= 0) hoursDraft[wd].windows.splice(i, 1);
                renderWeekDays();
                markHoursDirty();
                break;
            }
            case 'copy': {
                // "Same as <this day>" — the one-press shortcut that replaced
                // "Same as last week". It copies THIS day's ranges onto all
                // seven, which is what a teacher who works the same evening
                // every day actually wants.
                const src = hoursDraft[wd].windows.map(w => ({ start_time: w.start_time, end_time: w.end_time }));
                hoursDraft.forEach(d => { d.windows = src.map(w => ({ start_time: w.start_time, end_time: w.end_time })); });
                renderWeekDays();
                markHoursDirty();
                toast(I18N.t('hours.copiedToast', { day: dayNames()[wd] }), 'ok');
                break;
            }
            default: break;
        }
    });

    $('bufferChips').addEventListener('click', (e) => {
        const btn = e.target.closest && e.target.closest('[data-hact="buffer"]');
        if (!btn) return;
        hoursBuffer = Number(btn.dataset.min) || 0;
        renderBufferChips();
        markHoursDirty();
    });

    // ── Save: a FULL replacement of the template + the buffer ──
    // Saving with no ranges at all is legal and MEANS SOMETHING ("I have no
    // fixed working hours"), so it is confirmed once rather than refused — the
    // one press a teacher could make by accident and not understand.
    $('saveHoursBtn').addEventListener('click', async () => {
        if (!hours) return;
        const empty = (hoursDraft || []).every(d => !d.windows.length);
        if (empty && !confirm(I18N.t('hours.emptyConfirm'))) return;
        const btn = $('saveHoursBtn');
        $('hoursErr').textContent = '';
        btn.disabled = true;
        try {
            const data = await putJson('/api/instructor/working-hours', {
                buffer_min: hoursBuffer,
                weekdays: hoursDraft.map(d => ({
                    weekday: d.weekday,
                    windows: d.windows.map(w => ({ start_time: w.start_time, end_time: w.end_time })),
                })),
            });
            applyHours(data);
            toast(I18N.t('hours.savedToast'), 'ok');
        } catch (err) {
            if (!isSilent(err)) $('hoursErr').textContent = err.message;
        } finally {
            btn.disabled = false;
        }
    });

    // ── date changes: written the moment he adds one ──
    $('ovAddBtn').addEventListener('click', () => {
        ovOpen = true;
        $('ovErr').textContent = '';
        renderOverrides();
        $('ovDate').focus();
    });
    $('ovCancelBtn').addEventListener('click', () => {
        ovOpen = false;
        $('ovErr').textContent = '';
        renderOverrides();
    });
    $('ovKind').addEventListener('click', (e) => {
        const btn = e.target.closest && e.target.closest('[data-kind]');
        if (!btn) return;
        ovKind = btn.dataset.kind === 'custom' ? 'custom' : 'off';
        $('ovKind').querySelectorAll('[data-kind]').forEach(b => b.classList.toggle('active', b.dataset.kind === ovKind));
        document.querySelectorAll('#ovForm .ov-times').forEach(el => { el.hidden = ovKind !== 'custom'; });
    });
    $('ovSaveBtn').addEventListener('click', async () => {
        const day = $('ovDate').value;
        $('ovErr').textContent = '';
        if (!day) { $('ovErr').textContent = I18N.t('hours.errDate'); return; }
        const payload = { day: day, kind: ovKind, note: $('ovNote').value };
        if (ovKind === 'custom') {
            const s = toMin($('ovFrom').value), e = toMin($('ovTo').value);
            if (s == null || e == null || e <= s) { $('ovErr').textContent = I18N.t('hours.errTimes'); return; }
            payload.start_time = $('ovFrom').value;
            payload.end_time = $('ovTo').value;
        }
        const btn = $('ovSaveBtn');
        btn.disabled = true;
        try {
            const data = await postJson('/api/instructor/date-overrides', payload);
            ovOpen = false;
            $('ovNote').value = '';
            applyHours(data);
            toast(I18N.t('hours.ovAddedToast'), 'ok');
        } catch (err) {
            if (!isSilent(err)) $('ovErr').textContent = err.message;   // the server's words
        } finally {
            btn.disabled = false;
        }
    });
    $('ovList').addEventListener('click', async (e) => {
        const btn = e.target.closest && e.target.closest('[data-hact="ov-rm"]');
        if (!btn) return;
        btn.disabled = true;
        try {
            const data = await apiJson('/api/instructor/date-overrides/' + encodeURIComponent(btn.dataset.id), { method: 'DELETE' });
            applyHours(data);
            toast(I18N.t('hours.ovRemovedToast'), 'ok');
        } catch (err) {
            if (!isSilent(err)) { $('ovErr').textContent = err.message; btn.disabled = false; }
        }
    });
    // ══════════════ Notifications (Web Push / PWA) ══════════════
    // Mirrors the admin panel's opt-in, against /api/instructor/webpush/*.
    // The service worker is the SAME /sw.js the panel registers (root scope, so
    // it covers /instructor) — nothing new to install or maintain.

    let swReg = null;
    function isIOS() { return /iPad|iPhone|iPod/.test(navigator.userAgent); }
    function isStandalone() {
        return window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
    }
    function pushSupported() {
        return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
    }
    function urlBase64ToUint8Array(base64String) {
        const padding = '='.repeat((4 - base64String.length % 4) % 4);
        const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
        const raw = window.atob(base64);
        const arr = new Uint8Array(raw.length);
        for (let i = 0; i < raw.length; ++i) arr[i] = raw.charCodeAt(i);
        return arr;
    }
    function setNotifyLabel(text, on) {
        $('notifyLabel').textContent = text;
        $('notifyBtn').classList.toggle('on', !!on);
    }

    // Run 18 (seam 5): inside the native app the WebView carries
    // injectedJavaScriptObject {native:true, role}. Native push already covers
    // that phone, so the Web-Push button is hidden there — it would otherwise
    // tell the teacher to "Add to Home Screen" INSIDE the app. Older app builds
    // set no object (or have no injectedObjectJson at all) → false → unchanged.
    function isNativeApp() {
        try {
            const rnw = window.ReactNativeWebView;
            if (rnw && typeof rnw.injectedObjectJson === 'function'
                && JSON.parse(rnw.injectedObjectJson() || '{}').native) return true;
        } catch (_) { /* fall through to the UA marker */ }
        // Android (found by E3 on the emulator): react-native-webview defines
        // injectedObjectJson() from onPageStarted via evaluateJavascript — timing
        // the library itself documents as unreliable — so this script can run
        // BEFORE it exists and the read above loses the race. The app also sets
        // applicationNameForUserAgent = "Jam3ahNative/1", present on the first
        // byte of every request on both platforms, so the UA marker is the
        // race-proof fallback. The injected object stays primary: it also
        // carries `role`, which the UA does not.
        try { return /\bJam3ahNative\//.test(navigator.userAgent); } catch (_) { return false; }
    }

    async function initPushUI() {
        if (isNativeApp()) { $('notifyBtn').style.display = 'none'; return; }
        if (!('serviceWorker' in navigator)) { setNotifyLabel(I18N.t('notif.na')); return; }
        try {
            swReg = await navigator.serviceWorker.register('/sw.js');
        } catch (_) { setNotifyLabel(I18N.t('notif.na')); return; }
        if (!pushSupported()) {
            // iOS Safari outside a Home-Screen install has no PushManager —
            // the click handler explains how to install.
            setNotifyLabel(I18N.t('notif.addHome'));
            return;
        }
        if (Notification.permission === 'denied') { setNotifyLabel(I18N.t('notif.blocked')); return; }
        try {
            const sub = await swReg.pushManager.getSubscription();
            setNotifyLabel(sub ? I18N.t('notif.on') : I18N.t('notif.off'), !!sub);
        } catch (_) {
            setNotifyLabel(I18N.t('notif.off'));
        }
    }

    $('notifyBtn').addEventListener('click', async () => {
        if (!pushSupported()) {
            if (isIOS() && !isStandalone()) {
                alert(I18N.t('notif.iosHelp'));
            } else {
                alert(I18N.t('notif.noBrowser'));
            }
            return;
        }
        if (!swReg) { alert(I18N.t('notif.notReady')); return; }

        try {
            const existing = await swReg.pushManager.getSubscription();
            if (existing) {
                if (!confirm(I18N.t('notif.turnOff'))) return;
                const endpoint = existing.endpoint;
                await existing.unsubscribe();
                await postJson('/api/instructor/webpush/unsubscribe', { endpoint });
                setNotifyLabel(I18N.t('notif.off'));
                return;
            }

            // Permission must be requested inside this click.
            const perm = await Notification.requestPermission();
            if (perm !== 'granted') {
                setNotifyLabel(I18N.t('notif.blocked'));
                alert(I18N.t('notif.notAllowed'));
                return;
            }
            let cfg = me && me.webpush ? me.webpush : null;
            if (!cfg || !cfg.key) cfg = await apiJson('/api/instructor/webpush/key');
            if (!cfg || !cfg.configured || !cfg.key) {
                alert(I18N.t('notif.notConfigured'));
                return;
            }
            const sub = await swReg.pushManager.subscribe({
                userVisibleOnly: true,
                applicationServerKey: urlBase64ToUint8Array(cfg.key),
            });
            await postJson('/api/instructor/webpush/subscribe', { subscription: sub.toJSON() });
            setNotifyLabel(I18N.t('notif.on'), true);
            if (confirm(I18N.t('notif.testPrompt'))) {
                await postJson('/api/instructor/webpush/test', {});
            }
        } catch (err) {
            if (isSilent(err)) return;
            alert(I18N.t('notif.failed', { err: (err && err.message) || I18N.t('notif.unknownError') }));
        }
    });

    // ══════════════ Run 55 — the Android app (📲) ══════════════
    // Owner's ask (2026-10-20, verbatim): "okay for the downlado apk , i want
    // also the teacher/teacher manger to also download it". The staff panel's
    // Android page (public/admin/androidapp.js) exists since Run 54; this is
    // the TEACHER's door to the same APK, through his own namespace —
    // GET /api/instructor/app/android answers the reduced shape of plan §6
    // ({ current: { version_label, notes, size_bytes, created_at,
    // download_url } | null }: no history, no uploader, no id) and the
    // download streams through /api/instructor/app/android/download. Upload
    // stays full-access staff only; nothing here writes except the test push.
    //
    // Three rules, each with its reason:
    //  · HIDDEN INSIDE THE NATIVE APP (D6): the phone already has the app, and
    //    a download would navigate the WebView away (the Run 29 trap). Same
    //    test as the 🔔 chip — isNativeApp() above.
    //  · THE DOWNLOAD BUTTON RENDERS ON AN ANDROID BROWSER ONLY (D5). On an
    //    iPhone the portal is an installed PWA scoped to /instructor, and
    //    /api/instructor/… is OUTSIDE that scope: iOS opens an out-of-scope
    //    navigation in a sheet with a SEPARATE cookie jar, so the tap would
    //    answer a 401 JSON page. apk.openOnAndroid says where to go instead.
    //  · THE ANCHOR CARRIES `download`: docview.js skips a[download], so the
    //    document viewer never intercepts the APK (androidapp.js's rule).
    // The card is LAZY — one GET on the first open, nothing at boot — and every
    // figure goes through a formatter (A1): fmtSize for the bytes, fmtYmd over
    // ymdOrg for the upload day (the org timezone, as every date here), the
    // apk.testSent count family through countKey() for the result. The test
    // push targets only HIS OWN phones (push.sendExpo onlyAdminId, server
    // side) and reports what was TARGETED, never what was delivered — which is
    // why apk.testHint follows every "Sent to…".
    const APK_API = {
        app: '/api/instructor/app/android',
        appDownload: '/api/instructor/app/android/download',
        pushTest: '/api/instructor/push/test',
    };
    let apkLoaded = false;    // the first open fetched and rendered the card
    let apkBusy = false;      // a test push is in flight
    function isAndroidBrowser() {
        try { return /Android/i.test(navigator.userAgent); } catch (_) { return false; }
    }
    // A same-origin PATH from the server, else our own constant — never a
    // scheme, a protocol-relative URL or anything the URL parser resolves to
    // another origin into an href (`/\evil.com` and `/<tab>/evil.com` both do:
    // for http(s) the WHATWG parser reads a backslash as a slash and strips
    // ASCII tabs/newlines before parsing — a regex on the raw string cannot see
    // that; the parser that will actually resolve the click can).
    function apkHref(u) {
        if (typeof u !== 'string' || u.length === 0 || u[0] !== '/') return APK_API.appDownload;
        try { return new URL(u, location.origin).origin === location.origin ? u : APK_API.appDownload; }
        catch (_) { return APK_API.appDownload; }
    }
    // ══════════════ Run 70 — the guided tour (plan §5.4) ══════════════
    // The engine (/instructor/tour.js) and this page's steps
    // (/instructor/tour-steps.js) send NOTHING and touch no real data: this is
    // the ONE network path of the whole feature, onFinish below, and it runs
    // once, after the tour has closed. The 🧭 chip re-takes it (closable).
    //
    // ⚠ Run 24 D-D3, structurally: a MANAGED teacher's `fmt` carries NO money()
    // — his step list has no earnings scene, and a formatter that is not there
    // cannot draw a figure. Every other formatter is the page's own (bidi
    // isolation is the FORMATTER's job, Run 22 A1), so the pretend screens print
    // times, days and lengths exactly as the real ones do.
    function initTourUI() {
        const btn = $('tourAgainBtn');
        if (btn) btn.addEventListener('click', () => startTour(true));
    }

    // Run 70 F2 (checker): /instructor?offer=<id> with the first tour pending.
    // The tour opens LAST in boot(), over the pinned offer, and its final step
    // rings the 🧭 chip at the TOP of the page — so after Finish the teacher was
    // left at scroll 0 with the offer he tapped the notification for out of
    // view. The engine now asks this for the element to return to; it answers
    // the card the boot's deep link pinned (an ?offer= card, or the ?appt=
    // pinned session — the same mechanism), and null otherwise, so the chip
    // keeps focus exactly as before. A card not on screen yet (pinOffer still
    // loading) answers null too: pinOffer scrolls it into view itself when it
    // lands. Only the FIRST tour asks — a re-take starts from the chip.
    let tourReturn = null;
    function tourReturnTarget() {
        const r = tourReturn;
        if (!r) return null;
        if (r.offer) {
            const card = $('offersList').querySelector(`.offer-card.pinned[data-offer="${CSS.escape(String(r.offer))}"]`);
            if (card && !card.closest('[hidden]')) return card;
        }
        if (r.appt) {
            const wrap = $('pinnedWrap');
            if (wrap && !wrap.closest('[hidden]')) return wrap;
        }
        return null;
    }

    function startTour(retake) {
        if (!window.JamTour || !me) return;
        window.JamTour.start({
            surface: 'teacher', variant: me.managed ? 'managed' : 'unmanaged', retake, me,
            native: isNativeApp(),
            fmt: me.managed
                ? { time: fmtTime, day: fmtDay, dayTime: fmtDayTime, dur: fmtDur, hours: fmtHours, min: fmtMin, range: fmtRange, when: fmtWhen }
                : { time: fmtTime, day: fmtDay, dayTime: fmtDayTime, dur: fmtDur, hours: fmtHours, min: fmtMin, range: fmtRange, when: fmtWhen, money: money },
            onFinish: () => {
                if (me.tour && me.tour.done_at) return;           // a re-take sends nothing
                postJson('/api/instructor/tour/done', {})
                    .then((fresh) => { if (fresh && fresh.tour) me.tour = fresh.tour; })
                    .catch(() => { /* silent: it may show again on the next open */ });
            },
            returnTo: retake ? null : tourReturnTarget,
        });
    }

    function initApkUI() {
        const btn = $('apkBtn');
        if (!btn) return;
        if (isNativeApp()) { btn.style.display = 'none'; return; }
        btn.addEventListener('click', toggleApkCard);
    }
    function toggleApkCard() {
        const card = $('apkCard');
        const open = !!card.hidden;
        card.hidden = !open;
        $('apkBtn').classList.toggle('on', open);
        $('apkBtn').setAttribute('aria-expanded', open ? 'true' : 'false');
        if (open && !apkLoaded) loadApkCard();
    }
    async function loadApkCard() {
        const card = $('apkCard');
        card.innerHTML = `<p class="muted small">${esc(I18N.t('common.loading'))}</p>`;
        let data;
        try {
            data = await apiJson(APK_API.app);
        } catch (err) {
            if (isSilent(err)) return;
            // apkLoaded stays false: the next open tries again.
            card.innerHTML = `<p class="apk-fail">${esc(I18N.t('apk.loadFail'))}</p>`;
            return;
        }
        apkLoaded = true;
        renderApkCard(data && data.current ? data.current : null);
    }
    function renderApkCard(cur) {
        const parts = [];
        parts.push(`<h2 class="apk-title">${esc(I18N.t('apk.title'))}</h2>`);
        parts.push(`<p class="apk-lead">${esc(I18N.t('apk.lead'))}</p>`);
        if (cur) {
            // Each value is made UNBREAKABLE (its inner spaces → U+00A0) so the
            // line wraps only at the dictionary's " · " separators: measured at
            // 320 px in Arabic, the date isolate broke inside itself and left
            // "2026" alone on a line of its own.
            const nobreak = (s) => String(s == null ? '' : s).replace(/ /g, '\u00A0');
            parts.push(`<p class="apk-version" id="apkVersion">${esc(I18N.t('apk.version', {
                version: nobreak(cur.version_label),
                size: nobreak(fmtSize(cur.size_bytes)),
                date: nobreak(fmtYmd(ymdOrg(cur.created_at), true)),
            }))}</p>`);
            // The release notes are staff-typed free text → userText (rule 1),
            // LINE BY LINE. A newline is a bidi PARAGRAPH break (UAX#9 class B),
            // so one isolate around a two-line note covers its first line only:
            // measured in Chromium, "Faster sign-in.\nA fix for the Messages
            // tab." on an Arabic page printed its second line as ".A fix for
            // the Messages tab" — the stop dragged to the left edge, the
            // `.Safari` shape, on text the office typed. Each line gets its
            // own FSI…PDI and the <br> between them is our markup, not his.
            const notes = String(cur.notes == null ? '' : cur.notes).trim();
            if (notes) parts.push(`<p class="apk-notes" id="apkNotes">${notes.split(/\r?\n/).map(l => userText(l.trim())).join('<br>')}</p>`);
            if (isAndroidBrowser()) {
                parts.push(`<p class="apk-actions"><a class="btn btn-primary apk-download" id="apkDownload" href="${esc(apkHref(cur.download_url))}" download>${esc(I18N.t('apk.download'))}</a></p>`);
                parts.push('<ol class="apk-steps">'
                    + ['apk.step1', 'apk.step2', 'apk.step3', 'apk.step4'].map(k => `<li>${esc(I18N.t(k))}</li>`).join('')
                    + '</ol>');
                parts.push(`<p class="hint apk-note">${esc(I18N.t('apk.note'))}</p>`);
            } else {
                parts.push(`<p class="apk-open" id="apkOpenOnAndroid">${esc(I18N.t('apk.openOnAndroid'))}</p>`);
            }
        } else {
            parts.push(`<p class="apk-none" id="apkNone">${esc(I18N.t('apk.none'))}</p>`);
        }
        parts.push('<div class="apk-test">'
            + `<button type="button" class="btn btn-ghost" id="apkTestBtn">${esc(I18N.t('apk.test'))}</button>`
            + '<p class="apk-result" id="apkTestResult" role="status" aria-live="polite"></p>'
            + '</div>');
        $('apkCard').innerHTML = parts.join('');
        $('apkTestBtn').addEventListener('click', sendApkTest);
    }
    function setApkResult(text, kind) {
        const out = $('apkTestResult');
        if (!out) return;
        out.textContent = text;
        out.className = 'apk-result' + (kind ? ' is-' + kind : '');
    }
    async function sendApkTest() {
        if (apkBusy) return;
        const btn = $('apkTestBtn');
        apkBusy = true;
        btn.disabled = true;
        setApkResult(I18N.t('offer.sending'), '');
        try {
            const data = await postJson(APK_API.pushTest, {});
            const d = (data && data.devices) || {};
            const n = (Number(d.android) || 0) + (Number(d.ios) || 0);
            if (n === 0) setApkResult(I18N.t('apk.testNone'), 'muted');
            else setApkResult(I18N.t(countKey('apk.testSent', n), { n: n }) + ' ' + I18N.t('apk.testHint'), 'ok');
        } catch (err) {
            if (isSilent(err)) return;
            setApkResult((err && err.message) || I18N.t('common.genericError'), 'err');
        } finally {
            apkBusy = false;
            btn.disabled = false;
        }
    }

    // ══════════════ The language switch (Run 22, D-A3) ══════════════
    // Arabic is the default; this chip is how a teacher gets English. The chip
    // always NAMES the language it switches to, so it is recognisable to someone
    // who cannot read the one currently on screen.

    function initLangUI() {
        $('langLabel').textContent = I18N.lang() === 'ar'
            ? I18N.t('lang.toEnglish')
            : I18N.t('lang.toArabic');
    }

    $('langBtn').addEventListener('click', async () => {
        const next = I18N.lang() === 'ar' ? 'en' : 'ar';
        // The one thing on this portal that can hold unsaved work.
        if (hoursDirty() && !confirm(I18N.t('lang.leaveUnsaved'))) return;
        const btn = $('langBtn');
        btn.disabled = true;
        // Persist to the server FIRST (seam S3) so the choice follows him to his
        // other devices. If that fails the switch below still happens, but it is
        // LOCAL ONLY — the server still holds the old value, and boot()'s
        // reconcile (the `me.lang` branch) is authoritative, so the very reload
        // this handler triggers can hand the teacher his old language straight
        // back. That is why the failure is SHOWN. Never make it silent again: a
        // page that reloads into English and flips to Arabic a second later,
        // with no message, is indistinguishable from a broken button, and a
        // teacher who cannot read the screen cannot report what he saw.
        try {
            await apiJson('/api/instructor/me', {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ lang: next }),
            });
        } catch (err) {
            if (isSilent(err)) return;   // 401/403 already took the page over
            const why = (err && err.message) || I18N.t('common.genericError');
            toast(why, 'warn');          // visible now…
            toastAfterReload(why, 'warn'); // …and again on the far side of the reload
        }
        I18N.setLang(next);
        // A reload IS the re-render, deliberately. Every dynamic string on this
        // page is produced by a render function fed from server state, and
        // re-running some of them but not others is exactly how a half-Arabic
        // screen ships. The <head> resolves the direction synchronously from the
        // value setLang() just stored, so the page comes back already correct —
        // no flash, nothing stale.
        window.location.reload();
    });

    // ══════════════ Log out ══════════════
    async function doLogout() {
        try { await postJson('/api/instructor/logout', {}); }
        catch (_) { /* log out locally regardless */ }
        halted = true;
        clearParkedToast();
        window.location.href = '/instructor/login';
    }
    $('logoutBtn').addEventListener('click', doLogout);

    boot();
})();
