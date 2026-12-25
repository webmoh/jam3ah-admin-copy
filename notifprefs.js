/* ═══════════════════════════════════════════════════════════════════════════
   notifprefs.js — Notification settings for the admin panel (Run 36, feature C).

   THE OWNER'S ASK, verbatim: "i wnat option for only the admin pannel not for
   the teacher , i want option for notification settings ( i want all
   notifications with toggle on and off )) for the admin pannel".

   WHAT THIS FILE IS. Each staff member's OWN on/off switch per notification
   type, served by routes/notifprefs.js:
     GET   /api/notification-types        → { types: [34 entries], groups: {17 areas} }
     GET   /api/admin/me/notifications    → { muted: ['new_submission', …] }
     PATCH /api/admin/me/notifications    { type, enabled } → { muted: […] }

   THE DESIGN DECISION (the nav.js precedent, plan §3.6): this module OBSERVES
   the DOM admin.js already writes and is never called by it — admin.js is not
   modified. It needs exactly two things from the markup, both static in
   admin.html: `#navNotify` inside `.sidebar-actions` (the nav item is inserted
   right after it), and `body` (the modal is appended to it). The signed-in
   account comes from GET /api/admin/me — the same resolved `areas` list
   admin.js renders the sidebar from — so the two can never disagree about
   what this person holds.

   THE CATALOGUE IS SERVED, NEVER COPIED (the hrEval.js precedent): no type id,
   label, description or group heading lives in this file. The guard
   student-app/tests/run36-notifprefs.test.js asserts that by census, so the
   panel cannot drift from notify.NOTIFICATION_TYPES.

   WHAT IS SHOWN. Only groups whose AREA the signed-in account holds (a mute
   can only narrow what requireArea already allows, never widen it), in
   auth.AREAS order, each type a labelled switch with its one-line description,
   `All on` / `All off` per group, optimistic save per switch with the server's
   answer winning on any failure.

   ⚠ M11 (binding): EXACTLY ONE staff notification is not mutable — an
   ASSIGNED conversation's single-recipient push (Run 21 amendment A4: there is
   no configuration in which an assigned thread notifies nobody). The modal
   SAYS SO where the Inbox switches live (`INBOX_NOTE` below), because this
   project puts the limit on the surface, never in a comment alone.
   Run 65 makes it TWO (notify.js's own M11 paragraph says so): a staff-meeting
   invitation / change / reminder is personal to the login invited and always
   arrives (owner O1). It belongs to no area, so `MEETING_NOTE` sits under the
   intro for every account rather than inside a group.

   WHAT IT WRITES: only nodes it created (`#navNotifPrefs`, `#notifPrefsModal`
   and its children). Nothing observed by nav.js (`.nav-item[data-view]`) is
   touched — the inserted item deliberately carries no `data-view`, so
   renderSidebarFromAreas() never hides it and nav.js never counts it.
   ═══════════════════════════════════════════════════════════════════════════ */
(() => {
    'use strict';

    const anchor = document.getElementById('navNotify');
    if (!anchor || !anchor.parentNode) return; // the hosting seam is missing — nothing to attach to

    // Panel copy (English only — Run 22 D-A1). The intro is the plan's sentence
    // verbatim; the Inbox note is M11's consequence, stated on the surface.
    const NAV_LABEL = 'Notification settings';
    const INTRO = 'You only receive notifications for areas you can access. Anything you switch off here is off for you only.';
    const INBOX_NOTE = 'A conversation assigned to you still reaches you even with these switched off — an assigned conversation is never left notifying nobody.';
    // Run 65 (owner question O1, ruled yes): the SECOND send no setting can mute —
    // a staff-meeting invitation is personal to the login invited (notify.js
    // notifyStaffMeeting, onlyAdminId and untyped). It belongs to no area, so it
    // is said for EVERY account, under the intro — never inside an area's group.
    const MEETING_NOTE = 'Staff-meeting invitations, changes and reminders are personal to the people invited and always arrive.';
    const EMPTY = 'No notification applies to the areas you can access.';
    const LOAD_ERR = 'Could not load your notification settings.';
    const SAVE_ERR = 'Could not save that change — it was put back.';

    function esc(text) {
        if (text == null) return '';
        const div = document.createElement('div');
        div.textContent = String(text);
        return div.innerHTML;
    }
    function escAttr(text) {
        return esc(text).replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    }

    // ── The nav item, right after #navNotify (seam §6.6) ──
    const item = document.createElement('a');
    item.href = '#';
    item.className = 'nav-item';
    item.id = 'navNotifPrefs';
    item.innerHTML =
        '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">'
        + '<line x1="4" y1="6" x2="20" y2="6" /><line x1="4" y1="12" x2="20" y2="12" /><line x1="4" y1="18" x2="20" y2="18" />'
        + '<circle cx="9" cy="6" r="2" fill="var(--bg-secondary)" /><circle cx="15" cy="12" r="2" fill="var(--bg-secondary)" /><circle cx="8" cy="18" r="2" fill="var(--bg-secondary)" />'
        + '</svg><span>' + esc(NAV_LABEL) + '</span>';
    anchor.insertAdjacentElement('afterend', item);

    // ── The modal ──
    const overlay = document.createElement('div');
    overlay.className = 'modal-overlay notifprefs-overlay';
    overlay.id = 'notifPrefsModal';
    overlay.innerHTML =
        '<div class="modal-content notifprefs-modal" role="dialog" aria-modal="true" aria-labelledby="notifPrefsTitle">'
        + '<div class="detail-header notifprefs-head">'
        + '<h2 class="modal-title" id="notifPrefsTitle">' + esc(NAV_LABEL) + '</h2>'
        + '<button type="button" class="modal-close" id="notifPrefsClose" aria-label="Close">'
        + '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>'
        + '</button></div>'
        + '<p class="notifprefs-intro">' + esc(INTRO) + '</p>'
        + '<p class="notifprefs-note" data-note="meetings">' + esc(MEETING_NOTE) + '</p>'
        + '<div class="notifprefs-status" id="notifPrefsStatus" role="status" aria-live="polite"></div>'
        + '<div class="notifprefs-body" id="notifPrefsBody"></div>'
        + '</div>';
    document.body.appendChild(overlay);

    const body = overlay.querySelector('#notifPrefsBody');
    const status = overlay.querySelector('#notifPrefsStatus');
    const closeBtn = overlay.querySelector('#notifPrefsClose');

    let catalogue = null;   // { types, groups } from the server
    let muted = new Set();  // the server's answer, always
    let queue = Promise.resolve(); // PATCHes run one after another, in click order

    function setStatus(text, kind) {
        status.textContent = text || '';
        status.className = 'notifprefs-status' + (kind ? ' ' + kind : '');
    }

    async function getJson(url, opts) {
        const res = await fetch(url, opts);
        if (res.status === 401) { window.location.href = '/login'; throw new Error('unauthorized'); }
        let data = null;
        try { data = await res.json(); } catch (_) { /* not JSON */ }
        if (!res.ok) throw new Error((data && data.error) || ('HTTP ' + res.status));
        return data;
    }

    function isOpen() { return overlay.classList.contains('active'); }

    function open() {
        overlay.classList.add('active');
        // On a phone the sidebar is a drawer; a tap on this item should close
        // it exactly as a tab tap does (admin.js:1235's rule, observed not called).
        const sidebar = document.querySelector('.sidebar');
        if (sidebar && window.innerWidth <= 900) sidebar.classList.remove('open');
        load();
    }
    function close() {
        overlay.classList.remove('active');
    }

    item.addEventListener('click', (e) => { e.preventDefault(); open(); });
    closeBtn.addEventListener('click', close);
    overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
    // Capture phase + stopImmediatePropagation: when THIS modal is open, Escape
    // closes it and nothing else — admin.js's own Escape chain must not also
    // peel a modal underneath (Run 16's "Escape closed the wrong window").
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && isOpen()) { e.stopImmediatePropagation(); close(); }
    }, true);

    async function load() {
        setStatus('Loading…');
        body.innerHTML = '';
        try {
            const [me, types, prefs] = await Promise.all([
                getJson('/api/admin/me'),
                getJson('/api/notification-types'),
                getJson('/api/admin/me/notifications'),
            ]);
            catalogue = types;
            muted = new Set(Array.isArray(prefs.muted) ? prefs.muted : []);
            setStatus('');
            render(me);
        } catch (err) {
            if (err.message === 'unauthorized') return;
            setStatus(LOAD_ERR + ' ' + err.message, 'error');
        }
    }

    // `areas` is ALREADY resolved by the server (full_access expands to all 17),
    // exactly what admin.js renders the sidebar from. null = the server did not
    // say (an older backend): hide nothing, as admin.js does — a 403 on the
    // PATCH is the honest answer then, not a blank modal.
    function holds(me, area) {
        return !me || !Array.isArray(me.areas) || me.areas.indexOf(area) >= 0;
    }

    function render(me) {
        const groups = (catalogue && catalogue.groups) || {};
        const types = (catalogue && Array.isArray(catalogue.types)) ? catalogue.types : [];
        let html = '';
        Object.keys(groups).forEach((area) => {
            if (!holds(me, area)) return;
            const inGroup = types.filter((t) => t.area === area);
            if (!inGroup.length) return; // an area with no types renders no group
            html += '<section class="notifprefs-group" data-area="' + escAttr(area) + '">'
                + '<div class="notifprefs-group-head">'
                + '<h3 class="notifprefs-group-title">' + esc(groups[area]) + '</h3>'
                + '<div class="notifprefs-group-actions">'
                + '<button type="button" class="notifprefs-all" data-area="' + escAttr(area) + '" data-on="1">All on</button>'
                + '<button type="button" class="notifprefs-all" data-area="' + escAttr(area) + '" data-on="0">All off</button>'
                + '</div></div>';
            // M11: the one exception, said where the Inbox switches live.
            if (area === 'inbox') html += '<p class="notifprefs-note" data-note="assigned">' + esc(INBOX_NOTE) + '</p>';
            inGroup.forEach((t) => {
                const on = !muted.has(t.id);
                html += '<div class="notifprefs-row" data-type="' + escAttr(t.id) + '">'
                    + '<div class="notifprefs-text">'
                    + '<div class="notifprefs-label" id="nplabel-' + escAttr(t.id) + '">' + esc(t.label) + '</div>'
                    + '<div class="notifprefs-desc">' + esc(t.description) + '</div>'
                    + '</div>'
                    + '<button type="button" class="notifprefs-switch" role="switch" aria-checked="' + (on ? 'true' : 'false')
                    + '" data-type="' + escAttr(t.id) + '" aria-labelledby="nplabel-' + escAttr(t.id) + '">'
                    + '<span class="notifprefs-knob" aria-hidden="true"></span></button>'
                    + '</div>';
            });
            html += '</section>';
        });
        body.innerHTML = html || '<p class="notifprefs-empty">' + esc(EMPTY) + '</p>';
    }

    function paint(type, on) {
        overlay.querySelectorAll('.notifprefs-switch[data-type="' + CSS.escape(type) + '"]')
            .forEach((sw) => { sw.setAttribute('aria-checked', on ? 'true' : 'false'); });
    }

    // One PATCH; the server's `muted` list is the truth afterwards, whatever
    // the optimistic paint said. On failure the server is re-read and the
    // switches repainted from it — never from a guess.
    async function save(type, on) {
        try {
            const data = await getJson('/api/admin/me/notifications', {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ type, enabled: on }),
            });
            muted = new Set(Array.isArray(data.muted) ? data.muted : []);
        } catch (err) {
            if (err.message === 'unauthorized') return;
            setStatus(SAVE_ERR + ' ' + err.message, 'error');
            try {
                const prefs = await getJson('/api/admin/me/notifications');
                muted = new Set(Array.isArray(prefs.muted) ? prefs.muted : []);
            } catch (_) { /* the paint below still follows the last server answer */ }
        }
        overlay.querySelectorAll('.notifprefs-switch').forEach((sw) => {
            sw.setAttribute('aria-checked', muted.has(sw.dataset.type) ? 'false' : 'true');
        });
    }

    function toggle(type, on) {
        setStatus('');
        paint(type, on);
        queue = queue.then(() => save(type, on));
        return queue;
    }

    body.addEventListener('click', (e) => {
        const sw = e.target.closest('.notifprefs-switch');
        if (sw) {
            toggle(sw.dataset.type, sw.getAttribute('aria-checked') !== 'true');
            return;
        }
        const all = e.target.closest('.notifprefs-all');
        if (all) {
            const on = all.dataset.on === '1';
            const group = all.closest('.notifprefs-group');
            if (!group) return;
            group.querySelectorAll('.notifprefs-switch').forEach((s) => {
                const isOn = s.getAttribute('aria-checked') === 'true';
                if (isOn !== on) toggle(s.dataset.type, on);
            });
        }
    });
})();
