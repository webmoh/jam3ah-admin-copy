// ═══════════════════════════════════════════
// Jam3ah — the STAFF MEETINGS card (Run 65, plan §9)
// ═══════════════════════════════════════════
//
// ONE renderer for two surfaces: the teacher portal (top of My sessions,
// #sessions — public/instructor/app.js) and the team-manager console (top of
// To do, #todo — public/manager/app.js). Both pages load this file after
// /instructor/i18n.js and before their own app.js, and each creates ONE card
// with its own namespace's two paths and its own helpers:
//
//   GET  <ns>/meetings            → SM.listForPerson (bbb-contract R65.E1.5):
//                                   { server_now, meetings: [ { id, title, notes,
//                                   starts_at, ends_at, duration_min, state,
//                                   record, organizer, invitees: [{ name, kind }],
//                                   opens_at, closes_at, can_join,
//                                   recording: { state, links: [{ url,
//                                   started_at, duration_ms }] } } ] }
//   POST <ns>/meetings/:id/join   → body {}, JSON, same-origin →
//                                   200 { url, created } | 4xx/503 { error, code }
//
// Rules this file keeps (each pinned by student-app/tests/run65-portal.test.js):
//   1. textContent ONLY. Titles, notes and names are staff-typed free text, so
//      nothing in this file writes markup — every node is built with
//      createElement and filled with textContent.
//   2. SERVER TIME (the Run 56 P7 rule). The list answers server_now; the device
//      clock is only ever read through the offset (the midpoint of the round
//      trip), so a phone set an hour ahead never arms Join early. The card
//      repaints every 30 s (REPAINT_MS) and on visibility — no polling.
//   3. Join → POST (Content-Type: application/json) → on 200 the URL goes into
//      ONE anchor the person taps. Never window.open after an await: a pop-up
//      opened after a fetch is blocked (the Run 56 P12 rule); in the staff
//      native app the tap reaches mobile/App.js, which sends the classroom to
//      the system browser — no mobile/ change.
//   4. Refusals render from the CODE with this dictionary (the same words the
//      server's bilingual body carries); an unknown code or a 404 renders the
//      server's own words through the page's serverText(). A 403 that is not
//      `cross_site` is about the ACCOUNT and goes to the page's takeover
//      (inside the page's call()).
//   5. Bidi isolation is the FORMATTER's job (Run 22 A1): the names list is ONE
//      right-to-left isolate in Arabic, with every name isolated inside it and
//      joined by mtg.nameSep ("، "); times and lengths come from the page's own
//      formatters. Arabic-first, the English switch is the page's.
//   6. No meeting, no card: the section stays [hidden], so a page with no
//      meetings renders exactly as it did before Run 65.
//   7. Run 66 — on a browser that cannot share its screen in the classroom (a
//      phone, a tablet: BBB's own rule, shareScreenOk) ONE line sits above the
//      cards saying so, before he joins. The rule is exported for the portal's
//      join sheet too (canShareScreen) and has a twin on the gate page.
//
// No staff-meeting fact is invented here: who is invited and what may be
// joined is the server's (an uninvited person is never listed, and join()
// re-decides on every press).

(function () {
    'use strict';

    const REPAINT_MS = 30 * 1000;
    const RLI = '\u2067';   // RIGHT-TO-LEFT ISOLATE — the Arabic names list
    const PDI = '\u2069';   // POP DIRECTIONAL ISOLATE

    // The state chip. `open` / `upcoming` carry no chip: the Join button and the
    // "Entry opens at …" line already say it.
    const STATE_KEY = { live: 'mtg.live', ended: 'mtg.ended', cancelled: 'mtg.cancelled', missed: 'mtg.missed' };
    // A refusal CODE → this dictionary. `not_json` means the page itself sent
    // the wrong request, so the reader's remedy is the same as a cross-site one:
    // reload and try again.
    const ERR_KEY = {
        cancelled: 'mtg.err.cancelled', too_early: 'mtg.err.tooEarly', ended: 'mtg.err.ended',
        room_down: 'mtg.err.roomDown', cross_site: 'mtg.err.crossSite', not_json: 'mtg.err.crossSite',
        rate_limited: 'mtg.err.rateLimited',
    };
    // After these the card no longer tells the truth — re-read the list (which
    // also re-syncs the clock). A 404 reloads too (the card leaves the list).
    const RELOAD_CODES = { cancelled: 1, too_early: 1, ended: 1, changed: 1 };

    // <run65-mtg-pure> — PURE: no DOM, no fetch, no timers. The test lifts this
    // block by its markers and runs it alone.
    // server − device, ms: the midpoint of the round trip (meetOffset's rule).
    function offsetOf(serverNow, sentLocal, recvLocal) {
        const s = Date.parse(serverNow);
        if (!Number.isFinite(s) || !Number.isFinite(sentLocal) || !Number.isFinite(recvLocal)) return 0;
        return s - (sentLocal + recvLocal) / 2;
    }
    // Join is ARMED — the twin of staffmeetings.canJoin on the estimated server
    // clock: never for a cancelled meeting; always while the room is live;
    // otherwise inside [opens_at, closes_at], both ends inclusive.
    function armedAt(m, est) {
        if (!m || m.state === 'cancelled') return false;
        if (m.state === 'live') return true;
        const o = Date.parse(m.opens_at), c = Date.parse(m.closes_at);
        return Number.isFinite(o) && Number.isFinite(c) && o <= est && est <= c;
    }
    // The window has not opened yet: Join shows, disabled, above "Entry opens at …".
    function beforeAt(m, est) {
        if (!m || m.state === 'cancelled' || m.state === 'live') return false;
        const o = Date.parse(m.opens_at);
        return Number.isFinite(o) && est < o;
    }
    // Everyone invited but the reader himself. The person shape carries no ids,
    // so ONE entry matching his own name AND kind is dropped — a colleague who
    // happens to share his name stays on the list.
    function othersOf(invitees, self) {
        const list = (Array.isArray(invitees) ? invitees : []).filter((p) => p && String(p.name || '').trim());
        const me = self || {};
        const myName = String(me.name || '').trim();
        const i = myName ? list.findIndex((p) => String(p.name).trim() === myName && p.kind === me.kind) : -1;
        return list.filter((_, k) => k !== i).map((p) => String(p.name).trim());
    }
    // Only an http(s) URL ever reaches an href.
    function safeUrl(u) {
        const s = String(u == null ? '' : u).trim();
        return /^https?:\/\//i.test(s) ? s : '';
    }
    // <run66-share-rule> — Run 66 (plan §4.6, reviewer A5). ONE rule in TWO files,
    // byte for byte: public/instructor/meetings.js (the portal and the console)
    // and public/form/meet.js (the gate page — another service, which cannot
    // load the first). student-app/tests/run66-share.test.js runs both over
    // tests/fixtures/share-screen-cases.json and compares the two blocks.
    //
    // Can this browser share its screen in the Jam3ah classroom? BigBlueButton
    // 3.0.17's OWN rule, read from the client bundle on the box (2026-11-08):
    // the screen-share button is drawn only when `!isMobile || isTabletApp`, where
    //   isMobile    = Bowser's platform is 'mobile' or 'tablet', OR Bowser's OS
    //                 is macOS and navigator.maxTouchPoints > 0 (an iPad asking
    //                 for the desktop site);
    //   isTabletApp = the user agent names BBB's own tablet app.
    // BBB reads no pointer media query, so neither does this (A5): a Windows
    // touch laptop keeps its button. And a browser without getDisplayMedia
    // cannot share at all, whatever BBB draws (it answers "not supported").
    // env: { hasDisplayMedia, ua, maxTouchPoints } — nothing else is read.
    //
    // Bowser's /Macintosh(.*?) FxiOS(.*?)\// — Firefox on an iPad asking for the
    // desktop site — as three indexOf calls: the same answer for any user agent
    // (none holds a line break), in linear time (the regex is quadratic on a
    // long run of " FxiOS").
    function fxiosOnMac(ua) {
        const a = ua.indexOf('Macintosh');
        const b = a < 0 ? -1 : ua.indexOf(' FxiOS', a + 9);
        return b >= 0 && ua.indexOf('/', b + 6) >= 0;
    }
    // Bowser 2's OS list in its own order (first match wins), as far as macOS
    // and Android go. (Upper case below: the case-insensitive flag matches the
    // same user agents.)
    function bowserOs(ua) {
        if (/Roku\/DVP/.test(ua) || /WINDOWS /i.test(ua)) return '';   // Roku, Windows Phone, Windows
        if (fxiosOnMac(ua)) return 'ios';                                // Firefox on an iPad, desktop site
        if (/macintosh/i.test(ua)) return 'macos';
        if (/(ipod|iphone|ipad)/i.test(ua)) return 'ios';
        if (!/like android/i.test(ua) && /android/i.test(ua)) return 'android';
        return '';
    }
    // Bowser 2's PLATFORM list in its own order: only the bot rule comes before
    // the phone and tablet rules, and every rule after them is a desktop or a TV.
    function bowserPhoneOrTablet(ua) {
        if (/googlebot/i.test(ua)) return false;
        return /huawei/i.test(ua)
            || /nexus\s*(?:7|8|9|10).*/i.test(ua)
            || /ipad/i.test(ua)
            || fxiosOnMac(ua)
            || /kftt build/i.test(ua)
            || /silk/i.test(ua)
            || /tablet(?! pc)/i.test(ua)
            || (/ipod|iphone/i.test(ua) && !/like (ipod|iphone)/i.test(ua))
            || /nexus\s*[0-6].*/i.test(ua) || /galaxy nexus/i.test(ua)
            || /Nokia/i.test(ua)
            || /[^-]mobi/i.test(ua)
            // Bowser asks the BROWSER name for these (and for "windows phone", a
            // name no browser in BBB's Bowser carries, so that rule never fires);
            // read off the user agent here.
            || /blackberry|\bbb\d+/i.test(ua) || /rim\stablet/i.test(ua) || /bada/i.test(ua)
            || bowserOs(ua) === 'android';   // an Android tablet or phone
    }
    function shareScreenOk(env) {
        const e = env || {};
        if (!e.hasDisplayMedia) return false;                    // the browser cannot share a screen
        const ua = String(e.ua || '');
        if (/BigBlueButton-Tablet/i.test(ua)) return true;      // BBB's own tablet app keeps its button
        if (bowserPhoneOrTablet(ua)) return false;              // a phone or a tablet: no button
        return !(bowserOs(ua) === 'macos' && Number(e.maxTouchPoints) > 0);   // an iPad asking for the desktop site
    }
    // </run66-share-rule>
    // </run65-mtg-pure>

    // The names list, isolated by its FORMATTER (rule 5). English: "A, B".
    // Arabic: ONE right-to-left isolate holding every name in its own isolate,
    // joined by "، ". The outer RLI is what keeps the list's ORDER right: t()
    // wraps the value in FSI, and an FSI that finds only nested isolates and
    // commas resolves to left-to-right — which would lay "سارة، Omar" out
    // backwards for an Arabic reader. Isolating each name keeps a Latin name
    // from dragging the comma beside it to the wrong end.
    function fmtNames(I18N, names) {
        const list = (names || []).map((n) => String(n == null ? '' : n).trim()).filter(Boolean);
        if (!list.length) return '';
        const sep = I18N.t('mtg.nameSep');
        if (I18N.lang() !== 'ar') return list.join(sep);
        return RLI + list.map((n) => I18N.bdi(n)).join(sep) + PDI;
    }

    // Run 66 — the share rule above, on THIS browser. Read on every call (cheap),
    // never cached: the portal's join sheet and both cards ask it at render time.
    function canShareScreen() {
        const nav = typeof navigator !== 'undefined' ? navigator : null;
        const md = nav && nav.mediaDevices;
        return shareScreenOk({
            hasDisplayMedia: !!(md && typeof md.getDisplayMedia === 'function'),
            ua: nav ? nav.userAgent : '',
            maxTouchPoints: nav ? nav.maxTouchPoints : 0,
        });
    }

    function el(tag, cls, text) {
        const n = document.createElement(tag);
        if (cls) n.className = cls;
        if (text != null && text !== '') n.textContent = String(text);
        return n;
    }

    // o: { I18N, wrap, list, listPath, joinPath(id), self() → { name, kind },
    //      fmt: { when(m), min(n), time(iso) }, getJson(path) → body (throws),
    //      call(path, init) → { status, body } (throws once the page took over),
    //      serverText(raw) → string, toast(msg, kind) }
    function create(o) {
        const I18N = o.I18N;
        const t = (k, v) => I18N.t(k, v);
        const st = {
            meetings: [], offset: 0, gen: 0,
            busy: null,               // the ONE join in flight (a meeting id)
            errs: new Map(),          // id → the refusal shown on that card
            opened: new Map(),        // id → the classroom URL of a 200 (the anchor)
            modes: new Map(),         // id → the actions mode last drawn
            timer: null,
        };
        const est = () => Date.now() + st.offset;
        const byId = (id) => st.meetings.find((m) => m.id === id) || null;

        function modeOf(m) {
            if (m.state === 'cancelled') return 'none';
            const now = est();
            if (armedAt(m, now)) {
                if (st.opened.has(m.id)) return 'opened';
                return st.busy === m.id ? 'busy' : 'armed';
            }
            st.opened.delete(m.id);   // the window closed — that URL is no use now
            return beforeAt(m, now) ? 'before' : 'none';
        }

        // The Join region of ONE card: the button (or the anchor of a 200), the
        // "Entry opens at …" line and the refusal line.
        function drawActions(card, m) {
            const mode = modeOf(m);
            st.modes.set(m.id, mode);
            const box = card.querySelector('[data-mtg-actions]');
            box.textContent = '';
            box.hidden = mode === 'none';
            if (mode === 'opened') {
                const a = el('a', 'btn-join mtg-open', t('mtg.open'));
                a.setAttribute('href', st.opened.get(m.id));
                a.setAttribute('target', '_blank');
                a.setAttribute('rel', 'noopener noreferrer');
                a.setAttribute('data-mtg-open', m.id);
                box.appendChild(a);
            } else if (mode !== 'none') {
                const b = el('button', 'btn-join', t(mode === 'busy' ? 'mtg.joining' : 'mtg.join'));
                b.type = 'button';
                b.setAttribute('data-mtg-join', m.id);
                b.disabled = mode !== 'armed' || !!st.busy;
                box.appendChild(b);
            }
            const opens = card.querySelector('[data-mtg-opens]');
            opens.textContent = mode === 'before' ? t('mtg.opensAt', { time: o.fmt.time(m.opens_at) }) : '';
            opens.hidden = mode !== 'before';
            const err = card.querySelector('[data-mtg-err]');
            err.textContent = st.errs.get(m.id) || '';
        }

        function recordingNode(m) {
            const rec = m.recording || {};
            const box = el('div', 'mtg-line mtg-rec');
            const links = (Array.isArray(rec.links) ? rec.links : []).map((l) => safeUrl(l && l.url)).filter(Boolean);
            const anchor = (text, href) => {
                const a = el('a', 'mtg-link', text);
                a.setAttribute('href', href);
                a.setAttribute('target', '_blank');
                a.setAttribute('rel', 'noopener noreferrer');
                return a;
            };
            if (rec.state === 'ready' && links.length) {
                if (links.length === 1) box.appendChild(anchor(t('mtg.watch'), links[0]));
                else {
                    // "Recording 1 · 2" — bare part numbers, so no dictionary key
                    // ever carries a number (plan §9). The SEQUENCE follows the
                    // reader: part 1 comes first in his reading direction — on the
                    // right in Arabic, like the portal's month grid — never a
                    // forced left-to-right run an Arabic reader meets from its
                    // far end ("2" before "1"). Each digit is its own anchor, so
                    // no number is ever reversed; one isolate holds the run.
                    box.appendChild(el('span', 'mtg-rec-label', t('mtg.recording')));
                    const parts = el('span', 'mtg-parts');
                    parts.setAttribute('dir', I18N.isRTL() ? 'rtl' : 'ltr');
                    links.forEach((u, i) => {
                        if (i) parts.appendChild(el('span', 'dot', '·'));
                        parts.appendChild(anchor(String(i + 1), u));
                    });
                    box.appendChild(parts);
                }
                box.appendChild(el('div', 'mtg-warn', t('mtg.linkWarn')));
                return box;
            }
            const key = rec.state === 'processing' ? 'mtg.preparing'
                : rec.state === 'not_kept' ? 'mtg.notKept'
                    : rec.state === 'not_recorded' ? 'mtg.notRecorded'
                        : (m.record ? 'mtg.recorded' : 'mtg.notRecorded');
            box.textContent = t(key);
            return box;
        }

        function cardOf(m) {
            const state = String(m.state || '');
            const card = el('article', 's-card mtg-card'
                + (state === 'cancelled' ? ' st-cancelled' : '')
                + (state === 'live' ? ' mtg-live' : '')
                + (state === 'ended' || state === 'missed' ? ' mtg-past' : ''));
            card.setAttribute('data-mtg', m.id);

            const title = el('div', 'mtg-title', m.title);
            title.setAttribute('dir', 'auto');
            card.appendChild(title);
            card.appendChild(el('div', 's-when', o.fmt.when(m)));

            const meta = el('div', 's-meta');
            const dur = Number(m.duration_min);
            if (dur > 0) meta.appendChild(el('span', '', o.fmt.min(dur)));
            if (STATE_KEY[state]) {
                if (meta.childNodes.length) meta.appendChild(el('span', 'dot', '·'));
                meta.appendChild(el('span', 'pill mtg-chip mtg-chip-' + state, t(STATE_KEY[state])));
            }
            if (meta.childNodes.length) card.appendChild(meta);

            const organizer = String(m.organizer || '').trim();
            if (organizer) card.appendChild(el('div', 'mtg-line mtg-by', t('mtg.by', { name: organizer })));
            const others = othersOf(m.invitees, o.self());
            if (others.length) card.appendChild(el('div', 'mtg-line mtg-with', t('mtg.with', { names: fmtNames(I18N, others) })));

            const notes = String(m.notes || '').trim();
            if (notes) {
                const box = el('div', 's-note mtg-notes');
                box.appendChild(el('b', '', t('mtg.notes')));
                const body = el('div', 'mtg-notes-text', notes);
                body.setAttribute('dir', 'auto');
                box.appendChild(body);
                card.appendChild(box);
            }
            // Nothing to say about a recording of a cancelled meeting, nor of one
            // that never took place ("This meeting is recorded." would be untrue).
            if (state !== 'cancelled' && state !== 'missed') card.appendChild(recordingNode(m));

            const actions = el('div', 's-actions mtg-actions');
            actions.setAttribute('data-mtg-actions', '');
            card.appendChild(actions);
            const opens = el('p', 'mtg-opens');
            opens.setAttribute('data-mtg-opens', '');
            card.appendChild(opens);
            const err = el('p', 'err mtg-err');
            err.setAttribute('data-mtg-err', '');
            err.setAttribute('role', 'alert');
            card.appendChild(err);
            drawActions(card, m);
            return card;
        }

        function render() {
            const ids = new Set(st.meetings.map((m) => m.id));
            for (const map of [st.errs, st.opened, st.modes]) {
                for (const id of [...map.keys()]) if (!ids.has(id)) map.delete(id);
            }
            o.list.textContent = '';
            // Run 66 — on a phone or a tablet the classroom draws no screen-share
            // button (BBB's rule, shareScreenOk). Every invitee is a moderator who
            // could present, so ONE line above the cards says so, before he joins.
            if (st.meetings.length && !canShareScreen()) o.list.appendChild(el('div', 'mtg-share', t('share.needsComputer')));
            st.meetings.forEach((m) => o.list.appendChild(cardOf(m)));
            o.wrap.hidden = st.meetings.length === 0;
            if (st.meetings.length && !st.timer) st.timer = setInterval(paint, REPAINT_MS);
            if (!st.meetings.length && st.timer) { clearInterval(st.timer); st.timer = null; }
        }

        // What changes with the clock: a card whose Join region changed mode
        // (the window opened or closed) is redrawn; nothing else is touched, so
        // a button is never swapped out from under a tap for no reason.
        function paint() {
            st.meetings.forEach((m) => {
                const card = o.list.querySelector(`[data-mtg="${cssId(m.id)}"]`);
                if (card && modeOf(m) !== st.modes.get(m.id)) drawActions(card, m);
            });
        }
        function redraw(id) {
            const m = byId(id);
            const card = m && o.list.querySelector(`[data-mtg="${cssId(id)}"]`);
            if (card) drawActions(card, m);
        }
        // Meeting ids are uuids; anything else is escaped rather than trusted.
        function cssId(v) {
            const s = String(v);
            return /^[A-Za-z0-9_-]+$/.test(s) ? s : s.replace(/["\\]/g, '\\$&');
        }

        async function load() {
            const g = ++st.gen;
            const sent = Date.now();
            let body;
            try {
                body = await o.getJson(o.listPath);
            } catch (_) {
                return;   // the schedule beside it reports its own failures; keep what is on screen
            }
            if (g !== st.gen) return;
            st.offset = offsetOf(body && body.server_now, sent, Date.now());
            st.meetings = (body && Array.isArray(body.meetings) ? body.meetings : [])
                .filter((m) => m && typeof m.id === 'string' && m.id);
            render();
        }

        function refusalText(r) {
            const b = r.body || {};
            if (r.status === 0) return t('common.networkError');
            if (ERR_KEY[b.code]) return t(ERR_KEY[b.code]);
            if (r.status === 429) return t('mtg.err.rateLimited');
            if (b.error) return o.serverText(String(b.error));
            return t('mtg.err.generic');
        }

        async function join(id) {
            const m = byId(id);
            if (st.busy || !m || !armedAt(m, est())) return;   // one join in flight; never on a clock that is not armed
            st.busy = id;
            st.errs.delete(id);
            st.meetings.forEach((x) => redraw(x.id));          // every other Join waits too
            let r;
            try {
                r = await o.call(o.joinPath(id), {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: '{}',
                });
            } catch (_) {
                st.busy = null;
                return;   // 401 / 403 — the page has already moved on
            }
            st.busy = null;
            const b = (r && r.body) || {};
            const url = r && r.status === 200 ? safeUrl(b.url) : '';
            if (url) {
                st.opened.set(id, url);
                st.meetings.forEach((x) => redraw(x.id));
                const a = o.list.querySelector(`[data-mtg-open="${cssId(id)}"]`);
                if (a) { try { a.focus({ preventScroll: true }); } catch (_) { a.focus(); } }
                return;
            }
            const msg = refusalText(r || { status: 0 });
            if (r && r.status === 404) {
                // Gone from his list (removed, or unknown): say so, then re-read.
                st.errs.delete(id);
                st.opened.delete(id);
                o.toast(msg, 'warn');
                st.meetings.forEach((x) => redraw(x.id));
                load();
                return;
            }
            st.errs.set(id, msg);
            st.meetings.forEach((x) => redraw(x.id));
            if (RELOAD_CODES[b.code]) load();
        }

        o.list.addEventListener('click', (e) => {
            const btn = e.target && e.target.closest && e.target.closest('[data-mtg-join]');
            if (btn && !btn.disabled) join(btn.getAttribute('data-mtg-join'));
        });
        // A phone that slept through the opening repaints the moment it is looked at.
        document.addEventListener('visibilitychange', () => { if (!document.hidden) paint(); });

        return { load, paint, _state: st };
    }

    // window.JamMeetingCard — NOT JamStaffMeetings, which is the PANEL's tab module
    // (public/admin/staffmeetings.js): one global name per module (F1, NIT-2).
    window.JamMeetingCard = {
        create,
        REPAINT_MS,
        canShareScreen,   // Run 66 — also read by the portal's join sheet (app.js renderMeet)
        _pure: { offsetOf, armedAt, beforeAt, othersOf, safeUrl, fmtNames, shareScreenOk },
    };
})();
