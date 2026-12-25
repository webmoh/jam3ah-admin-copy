/* ═══════════════════════════════════════════════════════════════════════════
   nav.js — collapsible sidebar categories for the admin panel (Run 16, F1b).

   THE DESIGN DECISION (plan §1.0, BINDING): this module OBSERVES the DOM that
   admin.js already writes; admin.js is not modified at all. Everything it needs
   is already expressed in the markup —

     • which tab is active   → the `active` class on `.nav-item[data-view]`
                               (admin.js switchView(), admin.js:867)
     • which tabs this account may see
                             → the inline `style.display` renderSidebarFromAreas()
                               writes (admin.js:730) / showRoleDenied() (764)
     • the counts            → each `.nav-badge`'s own textContent + style.display
                               (refreshContractsBadge / refreshStudentsBadge /
                                refreshInboxBadge; Run 19: renderPipelineBadge)

   LOOP GUARD (airtight by construction): the categories IIFE writes ONLY to
   `.nav-cat` (class), `.nav-cat-head` (aria-expanded), `.nav-cat-body` (style.display),
   `#navCatBadge-*` (textContent + style.display), `#navGroupsAllBtn`
   (textContent + style.display) and `.sidebar-nav` (the `nav-more-below` class
   only). None of those is an observed node — the header
   badge lives inside `.nav-cat-head`, OUTSIDE every `.nav-item` — so a render
   can never retrigger the observer. Callbacks additionally coalesce into one
   animation frame.

   Persistence mirrors Run 11's dashboard groups verbatim (`dashGroups.v1`,
   admin.js:11967) — same key shape, same `true = collapsed`, same try/catch on
   both sides so a corrupt value or private mode simply renders everything
   expanded.

   RUN 67 — a SECOND, independent IIFE at the end of this file: the Compact
   switch for the bottom block (`.sidebar-actions`: Help, Android app,
   Notifications, Notification settings, Logout). It does not sit behind the
   categories IIFE's early returns, and each IIFE works with the other's DOM
   missing. It writes ONLY `.sidebar-actions` (its `nav-actions-compact` class,
   and an `id` when it has none), `#navActionsToggle` (its words and aria
   attributes), and two attributes on the block's items — `title` (marked
   `data-navact-title`, so a title it did not write is never touched) and
   `data-notify-state` on #navNotify. Its observer watches the block's
   childList / subtree / characterData and NOT attributes, so none of those
   writes can retrigger it; the categories observer never watches this block.
   The categories IIFE gains one ResizeObserver on `.sidebar-nav`: switching
   the block's height moves where the list ends, so the fade is re-measured.
   ═══════════════════════════════════════════════════════════════════════════ */
(() => {
    'use strict';

    const NAV_GROUPS_KEY = 'navGroups.v1';
    // Run 19 adds `ai` (the AI system category, between Daily work and Teachers).
    const NAV_CAT_IDS = ['overview', 'daily', 'ai', 'teaching', 'classes', 'students', 'money', 'hiring', 'growth', 'system'];

    // { overview:false, daily:false, … }  — true = COLLAPSED.
    function readGroups() {
        const out = {};
        NAV_CAT_IDS.forEach(k => { out[k] = false; });
        try {
            const p = JSON.parse(localStorage.getItem(NAV_GROUPS_KEY));
            NAV_CAT_IDS.forEach(k => { out[k] = !!(p && p[k] === true); });
        } catch (_) { /* corrupt value / private mode → all expanded */ }
        return out;
    }

    let collapsed = readGroups();

    function saveGroups() {
        try { localStorage.setItem(NAV_GROUPS_KEY, JSON.stringify(collapsed)); } catch (_) { /* quota / private mode */ }
    }

    const nav = document.querySelector('.sidebar-nav');
    if (!nav) return;

    // The pinned DOM contract (plan §1.3 / seam S13). A category missing from
    // the markup is simply skipped — nav.js never invents structure.
    const cats = NAV_CAT_IDS.map(id => {
        const el = nav.querySelector('.nav-cat[data-cat="' + id + '"]');
        if (!el) return null;
        const body = el.querySelector('.nav-cat-body');
        return {
            id,
            el,
            head: el.querySelector('.nav-cat-head'),
            body,
            badge: el.querySelector('.nav-cat-badge'),
            items: Array.prototype.slice.call(el.querySelectorAll('.nav-item[data-view]')),
        };
    }).filter(Boolean);

    if (!cats.length) return;

    const allBtn = document.getElementById('navGroupsAllBtn');

    // ── Reading the observed state ──
    function itemVisible(el) {
        return el.style.display !== 'none' && !el.hidden;
    }

    // '99+' must read as 99 (refreshInboxBadge caps the text, not the meaning).
    function badgeCount(el) {
        if (!el || el.style.display === 'none') return 0;
        const n = parseInt(el.textContent, 10);
        return (isFinite(n) && n > 0) ? n : 0;
    }

    function visibleChildren(c) {
        return c.items.filter(itemVisible);
    }

    function isGroup(c) {
        return !c.el.classList.contains('hidden') && !c.el.classList.contains('bare');
    }

    // ONE live expression drives BOTH the all-button's label and its action, so
    // the two can never disagree (the Run 11 rule; the 2026-08-05 "one visible
    // lie" lesson).
    function anyVisibleExpanded() {
        return cats.some(c => isGroup(c) && !collapsed[c.id]);
    }

    // ── Render (idempotent; safe to call as often as you like) ──
    window.__navRenders = 0;

    function render() {
        window.__navRenders++;
        cats.forEach(c => {
            const visible = visibleChildren(c);

            // Zero visible children → the category does not exist for this account.
            if (visible.length === 0) {
                c.el.classList.add('hidden');
                c.el.classList.remove('bare', 'collapsed');
                if (c.head) c.head.setAttribute('aria-expanded', 'true');
                if (c.body) c.body.style.display = '';
                if (c.badge) { c.badge.textContent = ''; c.badge.style.display = 'none'; }
                return;
            }

            c.el.classList.remove('hidden');

            // Exactly one visible child → a bare nav item (header hidden by CSS,
            // no chevron, no persisted state). This ONE rule also covers every
            // restricted employee without a single special case.
            const bare = visible.length === 1;
            c.el.classList.toggle('bare', bare);

            const isCollapsed = !bare && !!collapsed[c.id];
            c.el.classList.toggle('collapsed', isCollapsed);
            if (c.head) c.head.setAttribute('aria-expanded', String(!isCollapsed));
            if (c.body) c.body.style.display = isCollapsed ? 'none' : '';

            // Badge roll-up (plan §1.6): a collapsed category must not hide the
            // very signal the badge exists for. Derived from the DOM, so a
            // future badge on any [data-view] item rolls up with no code change.
            if (c.badge) {
                let sum = 0;
                if (isCollapsed) {
                    visible.forEach(it => {
                        it.querySelectorAll('.nav-badge').forEach(b => { sum += badgeCount(b); });
                    });
                }
                if (isCollapsed && sum > 0) {
                    c.badge.textContent = sum > 99 ? '99+' : String(sum);
                    c.badge.style.display = '';
                } else {
                    c.badge.textContent = '';
                    c.badge.style.display = 'none';
                }
            }
        });

        if (allBtn) {
            // Nothing to collapse (every category is bare or hidden for this
            // account) → the control has no meaning, so it is not offered.
            const anyGroups = cats.some(isGroup);
            allBtn.style.display = anyGroups ? '' : 'none';
            allBtn.textContent = anyVisibleExpanded() ? 'Collapse all' : 'Expand all';
        }

        updateScrollAffordance();
    }

    // macOS/iOS overlay scrollbars paint nothing until you are already
    // scrolling, so a clipped list reads as a list that ENDS — the owner's
    // complaint restated. `nav-more-below` drives a fade over the last rows
    // (nav.css). `.sidebar-nav` is not an observed node, and the fade paints on
    // a SIBLING pseudo-element, so this changes no layout and cannot loop.
    function updateScrollAffordance() {
        const more = (nav.scrollHeight - nav.clientHeight - nav.scrollTop) > 2;
        nav.classList.toggle('nav-more-below', more);
    }

    // ── The active tab's category is always expanded — ON VIEW CHANGE ONLY ──
    // Deliberately NOT re-run on a permission re-render (403 / visibilitychange
    // → renderSidebarFromAreas), because that would silently re-expand a group
    // the user just collapsed while standing in it, making the chevron a dead
    // control. Collapsing the category you are standing in therefore works and
    // sticks until you navigate to that view again.
    let lastActiveView = null;

    function activeView() {
        const el = nav.querySelector('.nav-item[data-view].active');
        return el ? el.dataset.view : null;
    }

    function catOfView(view) {
        for (let i = 0; i < cats.length; i++) {
            if (cats[i].items.some(it => it.dataset.view === view)) return cats[i];
        }
        return null;
    }

    function syncActive() {
        const v = activeView();
        if (!v || v === lastActiveView) return;
        lastActiveView = v;
        const c = catOfView(v);
        if (c && collapsed[c.id]) { collapsed[c.id] = false; saveGroups(); }
    }

    // ── Observers ──
    let renderQueued = false;

    function scheduleRender() {
        if (renderQueued) return;
        renderQueued = true;
        const run = () => { renderQueued = false; syncActive(); render(); };
        // rAF never fires in a hidden tab; syncAccess() runs on visibilitychange
        // and its mutations must still be applied, so fall back to a macrotask.
        if (typeof requestAnimationFrame === 'function' && !document.hidden) requestAnimationFrame(run);
        else setTimeout(run, 0);
    }

    const obs = new MutationObserver(scheduleRender);
    cats.forEach(c => c.items.forEach(it => {
        // `subtree` covers a badge that is ADDED to an item after boot (nothing
        // does that today, but the roll-up reads badges live, so the trigger
        // must be live too). Scoped to the item on purpose: the header's own
        // .nav-cat-badge sits in .nav-cat-head and is therefore never observed
        // — that is the loop guard.
        obs.observe(it, {
            attributes: true, attributeFilter: ['class', 'style', 'hidden'],
            childList: true, subtree: true,
        });
        // characterData for `badge.textContent = '3'` written as a text-node edit.
        it.querySelectorAll('.nav-badge').forEach(b => {
            obs.observe(b, { attributes: true, attributeFilter: ['style'], childList: true, characterData: true, subtree: true });
        });
    }));

    // ── Controls ──
    cats.forEach(c => {
        if (!c.head) return;
        c.head.addEventListener('click', (e) => {
            e.preventDefault();
            // A bare/hidden category has no header on screen; ignore a stray hit.
            if (!isGroup(c)) return;
            collapsed[c.id] = !collapsed[c.id];
            saveGroups();
            render();
        });
    });

    if (allBtn) {
        allBtn.addEventListener('click', (e) => {
            e.preventDefault();
            // Same live expression as the label: while any visible group is
            // expanded the action collapses everything, else expands everything.
            const collapse = anyVisibleExpanded();
            cats.forEach(c => { if (isGroup(c)) collapsed[c.id] = collapse; });
            saveGroups();
            render();
        });
    }

    nav.addEventListener('scroll', updateScrollAffordance, { passive: true });
    window.addEventListener('resize', updateScrollAffordance);
    // Run 67: the bottom block's Compact switch changes the list's height with
    // no scroll and no window resize — only the list's own box tells. Guarded:
    // an engine without ResizeObserver keeps the scroll / resize triggers.
    if (typeof ResizeObserver === 'function') new ResizeObserver(updateScrollAffordance).observe(nav);

    // ── Boot ──
    // syncActive() first: an account landing on Requests never calls switchView
    // (admin.js:14841–14842) — that item carries a STATIC `active` class in
    // admin.html, so the init pass is the only thing that expands its category.
    syncActive();
    render();
    window.__navReady = true;
})();

/* ═══════════════════════════════════════════════════════════════════════════
   Run 67 — the Compact switch for the bottom block (plan planning/plan-run67.md,
   reviewer A1–A7). The owner (2026-11-08): "for admin panel i want option to
   compress the list (help - andriod app - notification - notification settings
   - logout ) so i be better for me while working".

   #navActionsToggle (static in admin.html, the block's FIRST child) switches
   `.sidebar-actions` between the usual column and ONE ROW OF ICONS. The choice
   is remembered per browser in localStorage `navActions.v1` = {"compact":bool}
   — the navGroups.v1 / dashGroups.v1 shape: a corrupt value, a throwing
   storage or private mode simply renders the default (expanded).

   Written synchronously when this file runs, so a remembered compact block
   never paints expanded first. The items notifprefs.js / androidapp.js /
   help.js add AFTER this file (they load later) are picked up by the observer.

   While compact, every item carries its own words as a tooltip (`title`,
   marked `data-navact-title` so a title this file did not write is left
   alone, and removed again on expand), and the bell shows its state as a dot
   (`data-notify-state`, read from #notifyLabel — admin.js's initPushUI and
   click handler are its only writers; A4: "n/a", the plain "Notifications" and
   any other wording → no dot). The words of the switch itself are written by
   setCompact() only.

   The switch never closes the phone drawer (admin.js closes it only on a tap
   OUTSIDE the sidebar) and makes no network request.
   ═══════════════════════════════════════════════════════════════════════════ */
(() => {
    'use strict';

    const NAV_ACTIONS_KEY = 'navActions.v1';

    const actions = document.querySelector('.sidebar-actions');
    const toggle = document.getElementById('navActionsToggle');
    if (!actions || !toggle) return;
    const toggleLabel = toggle.querySelector('.nav-actions-label');

    // A7: the visible word is short; the accessible name says WHAT it changes,
    // so it never reads like the header's "Collapse all / Expand all".
    const WORDS = {
        expanded: { text: 'Compact', name: 'Compact the bottom menu' },
        compact: { text: 'Expand', name: 'Expand the bottom menu (show names)' },
    };

    // #notifyLabel → the bell's dot. Exact words after "Notifications:", the
    // ones admin.js writes (student-app/tests/run67-navactions.test.js censuses
    // every literal). Anything not listed here gets NO dot (A4).
    const NOTIFY_STATES = { 'ON': 'on', 'OFF': 'off', 'blocked': 'blocked', 'install app': 'install' };
    function notifyState(text) {
        const m = /^Notifications:\s*(.+)$/.exec(String(text || '').replace(/\s+/g, ' ').trim());
        if (!m) return null;
        return Object.prototype.hasOwnProperty.call(NOTIFY_STATES, m[1]) ? NOTIFY_STATES[m[1]] : null;
    }

    function readCompact() {
        try {
            const p = JSON.parse(localStorage.getItem(NAV_ACTIONS_KEY));
            return !!(p && p.compact === true);
        } catch (_) { return false; /* corrupt value / no storage → expanded */ }
    }

    function saveCompact(v) {
        try { localStorage.setItem(NAV_ACTIONS_KEY, JSON.stringify({ compact: v })); } catch (_) { /* quota / private mode */ }
    }

    // Writes only when the value differs — the observer ignores attributes
    // anyway, but an idle sync then changes nothing at all.
    function setAttr(el, name, value) { if (el.getAttribute(name) !== value) el.setAttribute(name, value); }
    function dropAttr(el, name) { if (el.hasAttribute(name)) el.removeAttribute(name); }

    function wordsOf(item) { return (item.textContent || '').replace(/\s+/g, ' ').trim(); }

    let compact = false;
    window.__navActionsSyncs = 0;

    function sync() {
        window.__navActionsSyncs++;
        Array.prototype.forEach.call(actions.children, (it) => {
            if (!it.classList.contains('nav-item')) return;
            const words = wordsOf(it);
            if (compact && words) {
                if (it.hasAttribute('title') && !it.hasAttribute('data-navact-title')) return; // not ours
                setAttr(it, 'title', words);
                setAttr(it, 'data-navact-title', '');
            } else if (it.hasAttribute('data-navact-title')) {
                dropAttr(it, 'title');
                dropAttr(it, 'data-navact-title');
            }
        });
        const bell = document.getElementById('navNotify');
        if (bell && actions.contains(bell)) {
            const label = document.getElementById('notifyLabel');
            const state = notifyState(label ? label.textContent : '');
            if (state) setAttr(bell, 'data-notify-state', state);
            else dropAttr(bell, 'data-notify-state');
        }
    }

    function setCompact(v) {
        compact = !!v;
        actions.classList.toggle('nav-actions-compact', compact);
        const w = compact ? WORDS.compact : WORDS.expanded;
        setAttr(toggle, 'aria-expanded', String(!compact));
        setAttr(toggle, 'aria-label', w.name);
        setAttr(toggle, 'title', w.name);
        if (toggleLabel && toggleLabel.textContent !== w.text) toggleLabel.textContent = w.text;
        sync();
    }

    // Items arrive (notifprefs / androidapp / help load after this file) and
    // #notifyLabel's words change — both are childList / characterData, never
    // attributes, so sync()'s own writes cannot bring the observer back.
    let queued = false;
    function scheduleSync() {
        if (queued) return;
        queued = true;
        const run = () => { queued = false; sync(); };
        // rAF never fires in a hidden tab (the categories IIFE's same fallback).
        if (typeof requestAnimationFrame === 'function' && !document.hidden) requestAnimationFrame(run);
        else setTimeout(run, 0);
    }
    new MutationObserver(scheduleSync).observe(actions, { childList: true, subtree: true, characterData: true });

    toggle.addEventListener('click', (e) => {
        e.preventDefault();
        setCompact(!compact);
        saveCompact(compact);
    });

    // ── Boot (synchronous) ──
    if (!actions.id) actions.id = 'sidebarActions';
    setAttr(toggle, 'aria-controls', actions.id);
    setCompact(readCompact());
    window.__navActionsReady = true;
})();
