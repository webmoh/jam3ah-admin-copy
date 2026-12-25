// ═══════════════════════════════════════════
// Jam3ah — the TEACHER's guided tour: steps and pretend scenes (Run 70, plan §5.5)
// ═══════════════════════════════════════════
//
// Registered with the engine in /instructor/tour.js (loaded just before this
// file; both before app.js). Two variants, sixteen steps each:
//   · unmanaged — includes "My earnings" with EXAMPLE figures (fmt.money);
//   · managed   — Run 24 D-D3: NO money anywhere. His list has no earnings
//                 scene at all, and his `fmt` (injected by app.js) carries no
//                 `money`. In its place, the REAL one-line notice his portal
//                 shows on every tab (`earn.managed`, his manager's name and
//                 nothing else).
//
// The scenes are MOCK markup — a picture of the portal at its top, built from
// the portal's OWN classes (public/instructor/app.css, plus tour.css for the
// grey placeholder lines and the in-page sheet) and the EXISTING dictionary
// keys for every structural label. Only the fixture content (`tour.fx.*`) and
// the bubbles (`tour.t.*`) are new strings.
//
// Rules (pinned by student-app/tests/run70-portal.test.js):
//   · No link, no form, no network: this file builds strings and nothing else.
//     Buttons carry tabindex="-1" (the stage is `inert` anyway — belt and
//     braces for a WebView without `inert`).
//   · Every user-shaped value goes through esc() (+ bdi()/ltr() isolation, the
//     app.js userText()/fileName() twins); every number, date, time, duration
//     and amount goes through the INJECTED formatter (i18n.js rule 3) — this
//     file formats nothing itself.
//   · ⚠ A future run that redesigns a real portal screen updates its scene
//     here (plan R12). The class census in the test catches a class that
//     disappears from app.css; it cannot catch a screen that changed shape.

(function () {
    'use strict';
    const JT = (typeof window !== 'undefined') && window.JamTour;
    if (!JT) return;

    // Language-neutral fixture constants (plan §7.1/§7.2).
    const FILE_NAME = 'chapter-4-exercises.pdf';
    // Run 70 F2 — how many days of the pretend week sit INSIDE the hours ring
    // (the heading + these). Two keeps ring + bubble apart at 320×568 Arabic,
    // the tightest stage the tour supports (measured in Chromium).
    const HOURS_RING_DAYS = 2;

    function H(ctx) {
        const I = ctx.I18N;
        const t = ctx.t;
        const esc = ctx.esc;
        const T = (k, v) => esc(t(k, v));                       // a dictionary string, escaped
        const user = (v) => (I.bdi ? I.bdi(esc(v)) : esc(v));    // app.js userText() twin
        const file = (v) => (I.ltr ? I.ltr(esc(v)) : esc(v));    // app.js fileName() twin
        const btn = (cls, label, attrs) => `<button type="button" class="${cls}" tabindex="-1"${attrs || ''}>${label}</button>`;
        return { I, t, esc, T, user, file, btn };
    }

    // ── the shell: header, the chips row, the tabs, (managed) the notice ──
    function shell(ctx, tab, inner) {
        const { I, T, user, btn } = H(ctx);
        const me = ctx.me || {};
        const managed = ctx.variant === 'managed';
        const who = [user(me.teacher_name || ctx.t('common.instructor'))];
        if (me.subjects) who.push(user(me.subjects));
        const chips = [
            btn('chip-btn', `<span aria-hidden="true">🌐</span> ${T(I.lang() === 'ar' ? 'lang.toEnglish' : 'lang.toArabic')}`),
        ];
        // Inside the staff app the real page hides 🔔 and 📲 (initPushUI /
        // initApkUI) — so does the picture of it.
        if (!ctx.native) {
            chips.push(btn('chip-btn', `<span aria-hidden="true">🔔</span> ${T('nav.notify')}`));
            chips.push(btn('chip-btn', `<span aria-hidden="true">📲</span> ${T('apk.chip')}`));
        }
        chips.push(btn('chip-btn', `<span aria-hidden="true">🧭</span> ${T('tour.againChip')}`));
        const tabs = [['sessions', 'tabs.sessions'], ['messages', 'tabs.messages'], ['earnings', 'tabs.earnings'], ['hours', 'tabs.hours']]
            .filter(([id]) => !(managed && id === 'earnings'))
            .map(([id, key]) => `<span class="tab${id === tab ? ' active' : ''}"><span>${T(key)}</span></span>`)
            .join('');
        return `<div class="app">
            <header class="top">
                <div class="brand">Jam3ah <span class="brand-sub">${T('app.brandSub')}</span></div>
                ${btn('chip-btn', T('common.logout'))}
            </header>
            <div class="top-sub">
                <div class="who">${who.join(' · ')}</div>
                <div class="top-actions" data-tour="chips">${chips.join('')}</div>
            </div>
            <nav class="tabs" data-tour="tabs">${tabs}</nav>
            ${managed ? `<div class="notice managed-notice" data-tour="pay.notice">${T('earn.managed', { manager: me.manager_name || '', manager_name: me.manager_name || '' })}</div>` : ''}
            <main class="main">${inner}</main>
        </div>`;
    }

    // ── a session card (the app.js sessionCard() shape) ──
    function sessionCard(ctx, o) {
        const { T, user, esc } = H(ctx);
        const f = ctx.fmt;
        const meta = [user(o.subject), esc(f.min(o.min)),
            `<span class="pill pill-scheduled">${T('sess.statusScheduled')}</span>`];
        if (o.awaiting) meta.push(`<span class="pill pill-awaiting">${T('sess.pillAwaiting')}</span>`);
        return `<article class="s-card${o.awaiting ? ' st-awaiting' : ''}">
            <div class="s-when">${esc(f.when({ starts_at: o.start, ends_at: o.end }))}</div>
            <div class="s-who">${user(o.student)}</div>
            <div class="s-meta">${meta.join('<span class="dot">·</span>')}</div>
            ${o.extra || ''}
        </article>`;
    }

    // ══════════════ The scenes ══════════════
    const SCENES = {
        // My sessions: Upcoming/Past, two classes, the month calendar's head.
        sessions(ctx) {
            const { I, T, btn } = H(ctx);
            const A = ctx.at;
            const days = I.dayNames().map((d) => `<div class="cal-dayname">${ctx.esc(d)}</div>`).join('');
            return { tab: 'sessions', html: `
                <div data-tour="sessions.list">
                    <div class="seg">${btn('seg-btn active', T('sess.upcoming'))}${btn('seg-btn', T('sess.past'))}</div>
                    <div class="cards">
                        ${sessionCard(ctx, { start: A(1, 17, 0), end: A(1, 18, 30), min: 90, student: ctx.t('tour.fx.student'), subject: ctx.t('tour.fx.subject') })}
                        ${sessionCard(ctx, { start: A(3, 19, 0), end: A(3, 20, 0), min: 60, student: ctx.t('tour.fx.student2'), subject: ctx.t('tour.fx.subject2') })}
                    </div>
                </div>
                <section class="panel">
                    <div class="panel-head">
                        <h2>${T('cal.title')}</h2>
                        <div class="cal-nav">${btn('mini-btn', '‹')}${btn('mini-btn', '›')}${btn('mini-btn', T('cal.today'))}</div>
                    </div>
                    <div class="cal-scroll"><div class="cal-wrap"><div class="cal-weekdays">${days}</div></div></div>
                </section>` };
        },

        // A session offer, exactly the four parts a teacher answers.
        offer(ctx) {
            const { T, user, file, esc, btn, t } = H(ctx);
            const f = ctx.fmt;
            const A = ctx.at;
            const d1 = A(2, 17, 0), d2 = A(3, 18, 0);
            const presets = [['offer.preset60', false], ['offer.preset90', true], ['offer.preset120', false], ['offer.preset180', false], ['offer.custom', false]]
                .map(([k, on]) => btn('preset-chip' + (on ? ' active' : ''), T(k))).join('');
            const slots = [[A(2, 16, 0), true], [A(2, 17, 0), true], [A(2, 18, 30), false]]
                .map(([iso, on]) => btn('slot-chip in-band' + (on ? ' active' : ''), esc(f.time(iso)))).join('');
            return { tab: 'sessions', html: `
                <div class="pinned-head"><span class="section-label">${T('sess.offersLabel')}</span></div>
                <p class="lead offers-lead">${T('sess.offersLead')}</p>
                <div class="cards"><article class="s-card offer-card">
                    <div data-tour="offer.head">
                        <div class="offer-head"><div class="offer-title">📚 <b>${user(t('tour.fx.subject'))}</b></div></div>
                        <div class="s-who">${t('offer.for', { name: '<b>' + user(t('tour.fx.student')) + '</b>' })}</div>
                        <div class="offer-block">
                            <div class="offer-label">${T('offer.materialsLabel')}</div>
                            <ul class="offer-files"><li class="offer-file"><span class="offer-file-name">📎 ${file(FILE_NAME)}</span>
                                <span class="muted small">${T('offer.kindPdf')}</span></li></ul>
                        </div>
                        <div class="offer-block">
                            <div class="offer-label">${T('offer.prefsLabel')}</div>
                            <ul class="offer-prefs">
                                <li>${esc(f.day(d1))} · ${T('offer.around', { time: f.time(d1) })}</li>
                                <li>${esc(f.day(d2))} · ${T('offer.around', { time: f.time(d2) })}</li>
                            </ul>
                        </div>
                    </div>
                    <div class="offer-step" data-tour="offer.duration">
                        <div class="offer-label">${T('offer.step1')}</div>
                        <div class="preset-row">${presets}</div>
                    </div>
                    <div class="offer-step">
                        <div class="preset-row mode-row">${btn('preset-chip', T('offer.modeAny'))}${btn('preset-chip active', T('offer.modePick'))}</div>
                    </div>
                    <div class="offer-step" data-tour="offer.times">
                        <div class="offer-label">${T('offer.step2', { max: 5 })} <span class="offer-counter">${T('offer.counter', { n: 2, max: 5 })}</span></div>
                        <p class="hint offer-hint">${T('offer.step2Hint')}</p>
                        <div class="slot-day">
                            <div class="slot-day-head">${esc(f.day(d1))} <span class="pill pill-pref">${T('offer.studentsChoice')}</span></div>
                            <div class="slot-chips">${slots}</div>
                        </div>
                    </div>
                    <div class="s-actions offer-actions" data-tour="offer.actions">
                        ${btn('btn btn-primary', T('offer.submit'))}${btn('btn btn-ghost', T('offer.declineBtn'))}
                    </div>
                </article></div>` };
        },

        // A class the office booked for him, waiting for his approval.
        approve(ctx) {
            const { T, btn } = H(ctx);
            const A = ctx.at;
            const extra = `<div data-tour="approve.actions">
                <div class="s-awaiting">${T('sess.awaitingApprove')}</div>
                <div class="s-actions approve-actions">${btn('btn btn-primary', T('sess.approve'))}${btn('btn btn-ghost', T('sess.decline'))}</div>
            </div>`;
            return { tab: 'sessions', html: `<div class="cards">
                ${sessionCard(ctx, { start: A(4, 18, 0), end: A(4, 19, 0), min: 60, student: ctx.t('tour.fx.student2'), subject: ctx.t('tour.fx.subject2'), awaiting: true, extra })}
            </div>` };
        },

        // Join + Copy link on a class, and the teacher-terms sheet Join opens.
        // The terms themselves are grey lines: the tour never invents terms.
        join(ctx) {
            const { T, user, esc, btn, t } = H(ctx);
            const f = ctx.fmt;
            const A = ctx.at;
            const start = A(1, 17, 0), end = A(1, 18, 0);
            const extra = `<div class="s-actions s-join">${btn('btn-join', T('sess.join'))}${btn('btn btn-ghost btn-copy', T('meet.copy'), ' data-tour="join.copy"')}</div>`;
            return { tab: 'sessions', html: `
                <div class="cards">${sessionCard(ctx, { start, end, min: 60, student: t('tour.fx.student'), subject: t('tour.fx.subject'), extra })}</div>
                <div class="tour-sheet"><div class="len-panel">
                    <div class="len-head meet-head">
                        <div>
                            <h2>${T('meet.title')}</h2>
                            <p class="meet-lead">${T('meet.lead')}</p>
                        </div>
                        ${btn('meet-close', '✕', ' aria-hidden="true"')}
                    </div>
                    <div class="len-body">
                        <div class="meet-info">
                            <div class="meet-who">${user(t('tour.fx.student'))}</div>
                            <div class="meet-meta">${user(t('tour.fx.subject'))}<span class="dot">·</span>${esc(f.min(60))}</div>
                            <div class="meet-when">${esc(f.when({ starts_at: start, ends_at: end }))}</div>
                        </div>
                        <div class="meet-terms-wrap"><div class="meet-terms">
                            <span class="tour-line"></span><span class="tour-line"></span><span class="tour-line"></span><span class="tour-line tour-line-short"></span>
                        </div></div>
                    </div>
                    <div class="len-foot">${btn('btn btn-primary btn-block', T('meet.accept'), ' data-tour="join.accept"')}</div>
                </div></div>` };
        },

        // "How long was the class?" — the sheet's card, answered in one tap.
        length(ctx) {
            const { T, user, esc, btn, t } = H(ctx);
            const f = ctx.fmt;
            const chips = btn('preset-chip active', T('len.sameAsBooked', { booked: f.min(60) }))
                + btn('preset-chip', T('len.shorter')) + btn('preset-chip', T('len.longer'));
            return { tab: 'sessions', html: `
                <div class="tour-sheet"><div class="len-panel">
                    <div class="len-head"><h2>${T('len.sheetTitle')}</h2></div>
                    <div class="len-body cards">
                        <article class="s-card st-completed" data-tour="length.card">
                            <div class="s-meta">${user(t('tour.fx.subject'))}</div>
                            <p class="len-q">${t('len.ask', {
                                name: '<b>' + user(t('tour.fx.student')) + '</b>',
                                when: esc(f.dayTime(ctx.at(-1, 17, 0))), booked: esc(f.min(60)),
                            })}</p>
                            <div class="len-control">
                                <div class="preset-row">${chips}</div>
                                <div class="s-actions">${btn('btn btn-primary', T('len.send'))}</div>
                            </div>
                        </article>
                    </div>
                    <div class="len-foot">${btn('btn btn-ghost btn-block', T('len.later'))}</div>
                </div></div>` };
        },

        // Messages: the office thread pinned on top, one student thread.
        messages(ctx) {
            const { T, user, esc, t } = H(ctx);
            const f = ctx.fmt;
            const me = ctx.me || {};
            const managed = ctx.variant === 'managed';
            const name = me.manager_name || '';
            return { tab: 'messages', html: `
                <div data-tour="messages.list">
                    <p class="lead">${T('msg.lead')}</p>
                    ${managed ? `<p class="notice managed-notice">${T('msg.managerReads', { manager: name, manager_name: name })}</p>` : ''}
                    <article class="s-card msg-thread office-thread">
                        <div class="msg-thread-row">
                            <div class="msg-thread-main">
                                <div class="s-who">🏢 ${T('msg.office')} <span class="pill pill-office">${T('msg.officePill')}</span></div>
                                <div class="msg-preview">${T('tour.fx.officeMsg')}</div>
                            </div>
                            <div class="msg-thread-side"><span class="msg-when">${esc(f.day(ctx.at(0, 10, 0)))}</span></div>
                        </div>
                    </article>
                    <div class="cards"><article class="s-card msg-thread has-unread">
                        <div class="msg-thread-row">
                            <div class="msg-thread-main">
                                <div class="s-who">${user(t('tour.fx.student'))}</div>
                                <div class="msg-preview">${T('tour.fx.studentMsg')}</div>
                            </div>
                            <div class="msg-thread-side"><span class="msg-when">${esc(f.day(ctx.at(0, 9, 0)))}</span></div>
                        </div>
                    </article></div>
                </div>` };
        },

        // My earnings — UNMANAGED ONLY. Example figures through the portal's
        // own money(); a managed teacher's list never reaches this scene, and
        // his fmt has no money() to call.
        earnings(ctx) {
            const { T } = H(ctx);
            const money = ctx.fmt.money;
            return { tab: 'earnings', html: `
                <div class="earn-grid" data-tour="earnings.tiles">
                    <div class="earn-card hero"><span class="earn-label">${T('earn.total')}</span><span class="earn-value">${money(342.5)}</span></div>
                    <div class="earn-card"><span class="earn-label">${T('earn.paid')}</span><span class="earn-value">${money(300)}</span></div>
                    <div class="earn-card"><span class="earn-label">${T('earn.pending')}</span><span class="earn-value">${money(42.5)}</span></div>
                </div>
                <section class="panel">
                    <div class="panel-head"><h2>${T('earn.pendingByMonth')}</h2></div>
                    <span class="tour-line"></span><span class="tour-line tour-line-short"></span>
                </section>` };
        },

        // My working hours: Sunday–Thursday 16:00–21:00 through the SAME range
        // formatter the real editor uses (app.js fmtRange), a 15-minute gap,
        // and the "change a single day" door.
        //
        // Run 70 F2 (checker): the ring is the panel's HEADING + its first
        // HOURS_RING_DAYS days, not the whole panel. The whole editor (seven
        // days, the gap chips, Save) is taller than the window at every width,
        // so no placement could keep ring and bubble apart: the bubble sat on
        // the card's heading (1440 Arabic) or over its bottom (phones). A ring
        // that fits beside the bubble is what the engine's rule needs
        // (targetTopFor/placeBubble: ring + gap + bubble inside the stage). The
        // rest of the week continues right under it in a second .week-days
        // (tour.css closes the seam so the list still reads as one).
        hours(ctx) {
            const { I, T, esc, btn } = H(ctx);
            const f = ctx.fmt;
            const names = I.dayNames();
            const day = (wd) => {
                const works = wd <= 4;
                const body = works
                    ? `<div class="hw"><span class="hw-range">${esc(f.range('16:00', '21:00'))}</span></div>`
                    : `<p class="hd-off">${T('hours.dayOff')}</p>`;
                return `<div class="hday">
                    <div class="hd-head"><span class="hd-name">${esc(names[wd])}</span></div>
                    <div class="hd-body">${body}</div>
                </div>`;
            };
            const WEEK = [0, 1, 2, 3, 4, 5, 6];
            const ringed = WEEK.slice(0, HOURS_RING_DAYS).map(day).join('');
            const rest = WEEK.slice(HOURS_RING_DAYS).map(day).join('');
            const buffers = [0, 5, 10, 15, 30, 60, 90, 120]
                .map((n) => btn('preset-chip' + (n === 15 ? ' active' : ''), n === 0 ? T('hours.bufferNone') : esc(f.min(n))))
                .join('');
            return { tab: 'hours', html: `
                <p class="lead">${ctx.t('hours.lead')}</p>
                <p class="hint">${T('hours.kuwaitTime')}</p>
                <section class="panel">
                    <div class="tour-hours-ring" data-tour="hours.editor">
                        <div class="panel-head"><h2>${T('hours.weeklyTitle')}</h2></div>
                        <div class="week-days">${ringed}</div>
                    </div>
                    <div class="week-days">${rest}</div>
                    <div class="buffer-row">
                        <div class="add-title">${T('hours.bufferTitle')}</div>
                        <div class="buffer-chips">${buffers}</div>
                    </div>
                    <div class="save-row">${btn('btn btn-primary', T('hours.save'))}</div>
                </section>
                <section class="panel">
                    <div class="panel-head"><h2>${T('hours.ovTitle')}</h2></div>
                    <p class="hint">${T('hours.ovLead')}</p>
                    ${btn('btn btn-ghost btn-block', T('hours.ovAdd'))}
                </section>` };
        },
    };

    // ══════════════ The steps (plan §5.5) ══════════════
    function steps(ctx) {
        const managed = ctx.variant === 'managed';
        const list = [
            { id: 'welcome', scene: 'sessions', target: null, title: 'tour.t.welcome.title', body: 'tour.t.welcome.body' },
            { id: 'tabs', scene: 'sessions', target: 'tabs', title: 'tour.t.tabs.title', body: managed ? 'tour.t.tabs.bodyManaged' : 'tour.t.tabs.body' },
            { id: 'offer', scene: 'offer', target: 'offer.head', title: 'tour.t.offer.title', body: 'tour.t.offer.body' },
            { id: 'duration', scene: 'offer', target: 'offer.duration', title: 'tour.t.duration.title', body: 'tour.t.duration.body' },
            { id: 'times', scene: 'offer', target: 'offer.times', title: 'tour.t.times.title', body: 'tour.t.times.body' },
            { id: 'send', scene: 'offer', target: 'offer.actions', title: 'tour.t.send.title', body: 'tour.t.send.body' },
            { id: 'approve', scene: 'approve', target: 'approve.actions', title: 'tour.t.approve.title', body: 'tour.t.approve.body' },
            { id: 'sessions', scene: 'sessions', target: 'sessions.list', title: 'tour.t.sessions.title', body: 'tour.t.sessions.body' },
            { id: 'join', scene: 'join', target: 'join.accept', title: 'tour.t.join.title', body: 'tour.t.join.body' },
            { id: 'copy', scene: 'join', target: 'join.copy', title: 'tour.t.copy.title', body: 'tour.t.copy.body' },
            { id: 'length', scene: 'length', target: 'length.card', title: 'tour.t.length.title', body: 'tour.t.length.body' },
            { id: 'messages', scene: 'messages', target: 'messages.list', title: 'tour.t.messages.title', body: managed ? 'tour.t.messages.bodyManaged' : 'tour.t.messages.body' },
        ];
        // D-D3, structurally: the managed list has NO earnings scene — the pay
        // step rings the real one-line notice instead. An unmanaged teacher
        // whose page did not inject money() gets neither (never a crash).
        if (managed) {
            list.push({ id: 'pay', scene: 'sessions', target: 'pay.notice', title: 'tour.t.pay.title', body: 'tour.t.pay.body' });
        } else if (typeof ctx.fmt.money === 'function') {
            list.push({ id: 'earnings', scene: 'earnings', target: 'earnings.tiles', title: 'tour.t.earnings.title', body: 'tour.t.earnings.body' });
        }
        list.push(
            { id: 'hours', scene: 'hours', target: 'hours.editor', title: 'tour.t.hours.title', body: 'tour.t.hours.body' },
            { id: 'chips', scene: 'sessions', target: 'chips', title: 'tour.t.chips.title', body: ctx.native ? 'tour.t.chips.bodyApp' : 'tour.t.chips.body' },
            { id: 'final', scene: null, target: { real: '#tourAgainBtn' }, title: 'tour.t.final.title', body: 'tour.t.final.body' },
        );
        return list;
    }

    function render(step, ctx) {
        const scene = SCENES[step.scene];
        if (!scene) return '';
        const s = scene(ctx);
        return shell(ctx, s.tab, s.html);
    }

    JT.register('teacher', { steps, render, scenes: Object.keys(SCENES) });
})();
