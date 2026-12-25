// ═══════════════════════════════════════════
// Jam3ah — the GUIDED TOUR engine for the instructor portal AND the team-manager
// console (Run 70, plan §5 + reviewer amendments A2/A3/A11)
// ═══════════════════════════════════════════
//
// The owner's ask (planning/run70-decisions.md G1–G11): every teacher and every
// team manager gets a ONE-TIME, UNSKIPPABLE tour the first time they open the
// page after this update — a spotlight over pretend screens filled with fake
// data, Arabic-first, instant — that ends on the real "Show the tour" chip,
// where it can be taken again (a re-take CAN be closed, R2-3).
//
// ONE engine, two surfaces. Each page loads, in this order, BEFORE its app.js:
//     /instructor/i18n.js  →  /instructor/tour.js  →  <surface>/tour-steps.js
// The steps file registers the surface's steps, shell and scenes:
//     JamTour.register('teacher' | 'manager', {
//         steps(ctx)  → [{ id, scene, target, title, body }]
//         render(step, ctx) → the mock HTML of that step's scene (shell included)
//     })
// and app.js starts it:
//     JamTour.start({ surface, variant, retake, fmt, me, native, onFinish, returnTo })
//
// ── Rules this file keeps (each pinned by student-app/tests/run70-portal.test.js)
//
// 1. NOTHING IS SENT (plan §5.4, A2). This file and both tour-steps.js files
//    contain no network primitive and no navigation of any kind. The ONE write
//    — "the tour is done" — is app.js's own `onFinish`, called once, after the
//    tour has closed. A re-take sends nothing (app.js decides that from
//    me.tour.done_at; this engine never knows the server exists).
// 2. NOTHING REAL IS TOUCHED. The stage is MOCK markup built from the surface's
//    own CSS classes and the existing dictionary keys; the real page underneath
//    is made `inert` while the tour is open — every <body> child that is not
//    already inert, AND (amendment A2) every child appended to <body> AFTER the
//    tour opened (a length-check sheet, a toast host, the document viewer),
//    watched by a MutationObserver. On close the engine removes EXACTLY the
//    `inert` attributes it set and no other: a foreign `inert` stays.
//    A focusin guard + a Tab wrap back the `inert` attribute up for older
//    WebViews that do not implement it (the docview.js lesson, Run 29).
// 3. ARABIC-FIRST, AND THE FORMATTER ISOLATES (Run 22 A1). The engine draws no
//    number or date. Every time, day, duration and amount on a scene comes from
//    the surface's OWN formatters, injected through `fmt` by app.js — and a
//    MANAGED teacher's `fmt` carries no `money` at all (Run 24 D-D3): his step
//    list has no earnings scene, so a figure cannot reach him even by mistake.
// 4. GEOMETRY IS PHYSICAL, ON PURPOSE. The hole and the bubble are placed with
//    inline style.left/top from getBoundingClientRect(), which is physical
//    whatever the page direction. This is the ONE documented exception to the
//    portal's logical-properties rule (like env(safe-area-inset-left)): a
//    logical inset-inline-start here would put the ring on the wrong side of
//    the screen in Arabic. Everything in tour.css is logical.
// 5. INSTANT (G9). No animation, no timer, no waiting on the server.
//
// DUAL EXPORT: `window.JamTour` in a browser, `module.exports` under Node (the
// kwtime.js / links.js precedent) — so the pure geometry is property-tested in
// Node. Imports nothing.

(function () {
    'use strict';

    // ══════════════ Pure geometry (no DOM — property-tested) ══════════════
    // All rectangles are { x, y, w, h } in PHYSICAL viewport pixels.
    const PAD = 6;          // the ring's breathing room around the target
    const GAP = 12;         // between the ring and the bubble
    const MARGIN = 12;      // the bubble never comes closer than this to an edge
    const SIDE = 16;        // the bubble's side gutter (symmetric)
    const BUBBLE_MAX = 400; // the bubble's widest
    const ARROW = 7;        // half the arrow's 14px square

    function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

    // The ring: the target grown by `pad`, clamped to the area. A target wholly
    // outside the area (or with no size) has no ring — the step then reads as
    // centred, which is honest rather than a ring around nothing.
    function holeFrom(t, area, pad) {
        const p = pad == null ? PAD : pad;
        if (!t || !area || !(t.w > 0) || !(t.h > 0)) return null;
        const x1 = Math.max(area.x, t.x - p);
        const y1 = Math.max(area.y, t.y - p);
        const x2 = Math.min(area.x + area.w, t.x + t.w + p);
        const y2 = Math.min(area.y + area.h, t.y + t.h + p);
        if (x2 <= x1 || y2 <= y1) return null;
        return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
    }

    // The bubble's horizontal band: symmetric gutters, at most BUBBLE_MAX wide,
    // centred in the area — so it is the same physical box in both directions.
    function bubbleBox(area, side, max) {
        const s = side == null ? SIDE : side;
        const m = max == null ? BUBBLE_MAX : max;
        const w = Math.max(0, Math.min(area.w - 2 * s, m));
        return { left: area.x + (area.w - w) / 2, width: w };
    }

    // The tallest the bubble may be in this area (it scrolls inside beyond it),
    // which is what lets placeBubble promise it never leaves the area.
    function bubbleMaxHeight(area, margin) {
        const m = margin == null ? MARGIN : margin;
        return Math.max(0, area.h - 2 * m);
    }

    // Below the ring if it fits, else above, else pinned to whichever edge of
    // the area is FARTHER from the ring; no ring → vertically centred. The plan
    // §4.4 rule, the student app's `placeBubble` twin.
    function placeBubble(o) {
        const area = o.area;
        const gap = o.gap == null ? GAP : o.gap;
        const margin = o.margin == null ? MARGIN : o.margin;
        const h = Math.min(o.bubbleH, bubbleMaxHeight(area, margin));
        const minTop = area.y + margin;
        const maxTop = Math.max(minTop, area.y + area.h - margin - h);
        const hole = o.hole;
        if (!hole) {
            return { top: clamp(area.y + (area.h - h) / 2, minTop, maxTop), side: 'center' };
        }
        const below = hole.y + hole.h + gap;
        if (below <= maxTop) return { top: below, side: 'below' };
        const above = hole.y - gap - h;
        if (above >= minTop) return { top: above, side: 'above' };
        const spaceAbove = hole.y - area.y;
        const spaceBelow = area.y + area.h - (hole.y + hole.h);
        return spaceBelow >= spaceAbove
            ? { top: maxTop, side: 'pinned-bottom' }
            : { top: minTop, side: 'pinned-top' };
    }

    // Where the stage should bring the target's TOP (viewport px) so the ring
    // AND the bubble fit: the two centred as one block when they fit — the
    // bubble then lands below the ring — else the ring flush with the area's
    // top, so the target's heading shows and the bubble pins to the BOTTOM
    // edge (placeBubble: no space above ⇒ the bottom is the farther edge).
    function targetTopFor(area, targetH, bubbleH, pad, gap, margin) {
        const p = pad == null ? PAD : pad;
        const g = gap == null ? GAP : gap;
        const m = margin == null ? MARGIN : margin;
        const h = Math.min(bubbleH, bubbleMaxHeight(area, m));
        const block = targetH + 2 * p + g + h;
        if (block + 2 * m <= area.h) return area.y + (area.h - block) / 2 + p;
        return area.y + p;
    }

    // The arrow's PHYSICAL left inside the bubble, pointing at the ring's
    // centre, never closer than 16px to the bubble's rounded corners.
    function arrowLeft(holeCentreX, bubbleLeft, bubbleW, arrow) {
        const a = arrow == null ? ARROW : arrow;
        const lo = 16, hi = Math.max(lo, bubbleW - 16 - 2 * a);
        return clamp(holeCentreX - bubbleLeft - a, lo, hi);
    }

    const geom = { PAD, GAP, MARGIN, SIDE, BUBBLE_MAX, ARROW, holeFrom, bubbleBox, bubbleMaxHeight, placeBubble, targetTopFor, arrowLeft };

    // ══════════════ The registry ══════════════
    const REGISTRY = {};
    function register(surface, def) {
        if (!surface || !def || typeof def.steps !== 'function' || typeof def.render !== 'function') return false;
        REGISTRY[surface] = def;
        return true;
    }

    // The context every scene renders against. ONE `now`, captured here, so a
    // scene can never disagree with itself about what "tomorrow" is.
    const ESC_MAP = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
    function esc(v) {
        if (v == null) return '';
        return String(v).replace(/[&<>"']/g, (c) => ESC_MAP[c]);
    }
    function makeCtx(opts, I18N) {
        const now = (opts && Number.isFinite(opts.now)) ? opts.now : Date.now();
        const fmt = Object.freeze(Object.assign({}, (opts && opts.fmt) || {}));
        const me = (opts && opts.me) || {};
        // An instant `days` after today at `hh:mm` Kuwait wall time (UTC+3, no
        // daylight saving — the kwtime.js fact). Fixture only: the surface's own
        // formatters print it in the org timezone.
        const KW_MS = 3 * 3600 * 1000;
        const kw = new Date(now + KW_MS);
        function at(days, hh, mm) {
            return new Date(Date.UTC(kw.getUTCFullYear(), kw.getUTCMonth(), kw.getUTCDate() + (days || 0),
                (hh || 0), (mm || 0)) - KW_MS).toISOString();
        }
        return {
            I18N: I18N,
            t: (k, v) => I18N.t(k, v),
            iso: (s) => (I18N.iso ? I18N.iso(s) : s),
            esc: esc,
            fmt: fmt,
            me: me,
            variant: (opts && opts.variant) || '',
            native: !!(opts && opts.native),
            retake: !!(opts && opts.retake),
            now: now,
            at: at,
        };
    }

    // The whole tour as data — every step with its rendered scene — WITHOUT
    // touching the DOM. The engine renders one step at a time from the same
    // two functions; tests use this to read every scene a person can see.
    function plan(opts) {
        const I18N = (opts && opts.I18N) || (typeof window !== 'undefined' && window.I18N);
        const def = REGISTRY[opts && opts.surface];
        if (!def || !I18N) return [];
        const ctx = makeCtx(opts, I18N);
        return def.steps(ctx).map((s) => Object.assign({}, s, {
            html: (s.target && typeof s.target === 'object') ? '' : def.render(s, ctx),
            titleText: ctx.t(s.title),
            bodyText: ctx.t(s.body),
        }));
    }

    // ══════════════ The engine (browser only) ══════════════
    let S = null;          // the open tour, or null

    function isOpen() { return !!S; }
    function state() {
        if (!S) return null;
        const st = S.steps[S.i];
        return { surface: S.opts.surface, retake: S.retake, index: S.i, count: S.steps.length, id: st && st.id };
    }

    function el(tag, cls, attrs) {
        const n = document.createElement(tag);
        if (cls) n.className = cls;
        if (attrs) Object.keys(attrs).forEach((k) => n.setAttribute(k, attrs[k]));
        return n;
    }

    // ── inert: set on every OTHER <body> child, and recorded so close() can
    //    remove exactly what was set (rule 2) ──
    function inertOne(node) {
        if (!S || !node || node.nodeType !== 1 || node === S.root) return;
        if (node.hasAttribute('inert')) return;       // foreign, or already ours
        node.setAttribute('inert', '');
        S.inerted.push(node);
    }

    function start(opts) {
        if (S) return false;                            // idempotent while open
        if (typeof document === 'undefined') return false;
        const I18N = window.I18N;
        const def = REGISTRY[opts && opts.surface];
        if (!def || !I18N) return false;
        const ctx = makeCtx(opts, I18N);
        let steps;
        try { steps = def.steps(ctx); } catch (e) { report(e); return false; }
        if (!steps || !steps.length) return false;

        const root = el('div', 'tour-root', { id: 'tourRoot', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'tourTitle' });
        const ribbon = el('div', 'tour-ribbon', { 'aria-hidden': 'true' });
        ribbon.textContent = ctx.t('tour.ribbon');
        const stage = el('div', 'tour-stage', { 'aria-hidden': 'true', inert: '' });
        const hole = el('div', 'tour-hole', { 'aria-hidden': 'true' });
        const bubble = el('div', 'tour-bubble');
        const arrow = el('span', 'tour-arrow', { 'aria-hidden': 'true' });
        const title = el('h2', 'tour-title', { id: 'tourTitle', tabindex: '-1' });
        const body = el('p', 'tour-body', { id: 'tourBody' });
        const progress = el('div', 'tour-progress', { role: 'progressbar', 'aria-valuemin': '1', 'aria-valuemax': String(steps.length), 'aria-label': ctx.t('tour.progress') });
        const fill = el('span', 'tour-progress-fill');
        progress.appendChild(fill);
        const actions = el('div', 'tour-actions');
        const back = el('button', 'btn btn-ghost tour-back', { type: 'button' });
        back.textContent = ctx.t('common.back');
        const next = el('button', 'btn btn-primary tour-next', { type: 'button' });
        actions.appendChild(back);
        actions.appendChild(next);
        const close = el('button', 'tour-close', { type: 'button', 'aria-label': ctx.t('tour.close'), title: ctx.t('tour.close') });
        close.textContent = '✕';
        bubble.setAttribute('aria-describedby', 'tourBody');
        // The arrow sits OUTSIDE the scrolling inner box: a box that scrolls
        // clips everything past its edge, and the arrow's whole point is to
        // stick out of the bubble towards the ring.
        const inner = el('div', 'tour-inner');
        inner.appendChild(close);
        inner.appendChild(title);
        inner.appendChild(body);
        inner.appendChild(progress);
        inner.appendChild(actions);
        bubble.appendChild(arrow);
        bubble.appendChild(inner);
        root.appendChild(ribbon);
        root.appendChild(stage);
        root.appendChild(hole);
        root.appendChild(bubble);

        const html = document.documentElement;
        S = {
            opts, def, ctx, steps, i: 0, retake: !!(opts && opts.retake),
            root, ribbon, stage, hole, bubble, inner, arrow, title, body, progress, fill, back, next, close,
            inerted: [], prevOverflow: html.style.overflow, prevScroll: [window.scrollX || 0, window.scrollY || 0],
            onFinish: (opts && typeof opts.onFinish === 'function') ? opts.onFinish : null,
            raf: 0, observer: null,
        };

        // The real page goes inert BEFORE the root is attached, so the root is
        // never in the set and nothing on the page is reachable for one frame.
        Array.prototype.slice.call(document.body.children).forEach(inertOne);
        document.body.appendChild(root);
        html.style.overflow = 'hidden';
        // Amendment A2: whatever the page appends to <body> while the tour is
        // open (the length-check sheet's toast, the document viewer, …) is made
        // inert too, and recorded, so it is released on close like the rest.
        if (typeof MutationObserver === 'function') {
            S.observer = new MutationObserver((records) => {
                records.forEach((r) => Array.prototype.forEach.call(r.addedNodes || [], inertOne));
            });
            S.observer.observe(document.body, { childList: true });
        }

        back.addEventListener('click', () => { if (S && S.i > 0) go(S.i - 1); });
        next.addEventListener('click', () => {
            if (!S) return;
            if (S.i < S.steps.length - 1) go(S.i + 1);
            else finish();
        });
        close.addEventListener('click', () => { if (S && S.retake) end(false); });
        window.addEventListener('keydown', onKey, true);
        document.addEventListener('focusin', onFocusIn, true);
        window.addEventListener('resize', schedule);
        stage.addEventListener('scroll', schedule);
        try {
            if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => schedule());
        } catch (_) { /* no font API */ }

        go(0);
        return true;
    }

    function report(e) {
        try { console.error('[tour]', (e && e.message) || e); } catch (_) { /* */ }
    }

    function currentTarget() {
        const st = S.steps[S.i];
        if (!st || !st.target) return null;
        if (typeof st.target === 'object') {
            return st.target.real ? document.querySelector(st.target.real) : null;
        }
        const all = S.stage.querySelectorAll('[data-tour]');
        for (let k = 0; k < all.length; k++) {
            if (all[k].getAttribute('data-tour') === st.target) return all[k];
        }
        return null;
    }

    function isReal(st) { return !!(st && st.target && typeof st.target === 'object' && st.target.real); }

    function go(i) {
        if (!S) return;
        S.i = i;
        const st = S.steps[i];
        const t = S.ctx.t;
        const real = isReal(st);
        S.root.classList.toggle('is-real', real);
        S.ribbon.hidden = real;
        S.stage.hidden = real;
        if (!real) {
            let markup = '';
            try { markup = S.def.render(st, S.ctx) || ''; } catch (e) { report(e); markup = ''; }
            S.stage.innerHTML = markup;
            S.stage.scrollTop = 0;
        } else {
            // The last step rings the REAL chip: the page goes back to its top,
            // where .top-sub (and the chip in it) is on screen at every width.
            try { window.scrollTo(0, 0); } catch (_) { /* */ }
        }
        S.title.textContent = t(st.title);
        S.body.textContent = t(st.body);
        S.progress.setAttribute('aria-valuenow', String(i + 1));
        S.fill.style.inlineSize = (((i + 1) / S.steps.length) * 100).toFixed(2) + '%';
        S.back.hidden = i === 0;
        S.next.textContent = i === S.steps.length - 1 ? t('tour.finish') : t('tour.next');
        S.close.hidden = !S.retake;
        layout(true);
        try { S.title.focus({ preventScroll: true }); } catch (_) { try { S.title.focus(); } catch (__) { /* */ } }
    }

    function rectOf(node) {
        const r = node.getBoundingClientRect();
        return { x: r.left, y: r.top, w: r.width, h: r.height };
    }

    // Measure and place. `center` = also scroll the stage so the target sits
    // mid-stage (a manual scrollIntoView({block:'center'}) on the STAGE only:
    // the real method also scrolls every scrollable ancestor, including the
    // page under the tour).
    function layout(center) {
        if (!S) return;
        const st = S.steps[S.i];
        const real = isReal(st);
        const target = currentTarget();
        const area = real ? rectOf(S.root) : rectOf(S.stage);
        // The bubble's box first: its height decides where the target goes.
        const box = bubbleBox(area);
        const B = S.bubble.style;
        B.left = box.left + 'px';
        B.width = box.width + 'px';
        S.inner.style.maxHeight = bubbleMaxHeight(area) + 'px';
        const bubbleH = S.bubble.offsetHeight || 0;
        if (target && center && !real) {
            // A manual scrollIntoView on the STAGE only (the real method also
            // scrolls every scrollable ancestor, including the page under the
            // tour): the target goes where targetTopFor() says, so the ring
            // and the bubble fit together whenever they can.
            const tr = target.getBoundingClientRect();
            const delta = tr.top - targetTopFor(area, tr.height, bubbleH);
            if (delta) S.stage.scrollTop = Math.max(0, S.stage.scrollTop + delta);
        }
        const hole = target ? holeFrom(rectOf(target), area, PAD) : null;
        const H = S.hole.style;
        if (hole) {
            H.left = hole.x + 'px'; H.top = hole.y + 'px';
            H.width = hole.w + 'px'; H.height = hole.h + 'px';
            S.hole.classList.remove('is-none');
        } else {
            // No target: a zero-size "hole" at the centre still casts the
            // full-screen dim, so every step dims the page the same way.
            H.left = (area.x + area.w / 2) + 'px'; H.top = (area.y + area.h / 2) + 'px';
            H.width = '0px'; H.height = '0px';
            S.hole.classList.add('is-none');
        }
        const p = placeBubble({ area, bubbleH, hole });
        B.top = p.top + 'px';
        S.bubble.classList.toggle('is-below', p.side === 'below');
        S.bubble.classList.toggle('is-above', p.side === 'above');
        if (hole && (p.side === 'below' || p.side === 'above')) {
            S.arrow.hidden = false;
            S.arrow.style.left = arrowLeft(hole.x + hole.w / 2, box.left, box.width) + 'px';
        } else {
            S.arrow.hidden = true;
        }
    }

    function schedule() {
        if (!S) return;
        if (S.raf) return;
        const raf = (typeof window.requestAnimationFrame === 'function')
            ? window.requestAnimationFrame.bind(window) : (f) => setTimeout(f, 16);
        S.raf = raf(() => { if (S) { S.raf = 0; layout(false); } });
    }

    function focusables() {
        return Array.prototype.filter.call(S.bubble.querySelectorAll('button'), (b) => !b.hidden && !b.disabled);
    }

    // Escape: a re-take closes (R2-3); the FIRST tour does nothing (G6). Either
    // way the key stops here, so a sheet or the document viewer underneath can
    // never react to it. Tab wraps inside the bubble.
    function onKey(e) {
        if (!S) return;
        if (e.key === 'Escape' || e.key === 'Esc') {
            e.preventDefault();
            e.stopPropagation();
            if (typeof e.stopImmediatePropagation === 'function') e.stopImmediatePropagation();
            if (S.retake) end(false);
            return;
        }
        if (e.key === 'Tab') {
            const f = focusables();
            if (!f.length) return;
            const a = document.activeElement;
            const k = f.indexOf(a);
            if (e.shiftKey && (k <= 0)) { e.preventDefault(); f[f.length - 1].focus(); }
            else if (!e.shiftKey && (k === -1 || k === f.length - 1)) { e.preventDefault(); f[0].focus(); }
        }
    }
    // The `inert` fallback: focus that lands anywhere but the bubble comes back.
    function onFocusIn(e) {
        if (!S) return;
        const n = e.target;
        if (n && S.bubble.contains(n)) return;
        const f = focusables();
        try { (f[f.length - 1] || S.title).focus({ preventScroll: true }); } catch (_) { /* */ }
    }

    function finish() { end(true); }

    // Close everything, restore exactly what was changed, focus the chip (or
    // the surface's `returnTo` element), and — on Finish only, and only once —
    // hand control to app.js's onFinish.
    function end(finished) {
        if (!S) return;
        const s = S;
        S = null;   // first: every handler above is now a no-op
        window.removeEventListener('keydown', onKey, true);
        document.removeEventListener('focusin', onFocusIn, true);
        window.removeEventListener('resize', schedule);
        if (s.observer) s.observer.disconnect();
        if (s.root.parentNode) s.root.parentNode.removeChild(s.root);
        s.inerted.forEach((n) => { try { n.removeAttribute('inert'); } catch (_) { /* */ } });
        document.documentElement.style.overflow = s.prevOverflow || '';
        if (!finished) {
            try { window.scrollTo(s.prevScroll[0], s.prevScroll[1]); } catch (_) { /* */ }
        }
        // Where focus goes back to: the 🧭 chip the last step just showed —
        // unless the surface names something else (Run 70 F2). A FIRST tour
        // that opened over a deep link's pinned card (/instructor?offer=…) hands
        // back THAT card, the reason the page was opened: without this, Finish
        // left him at the top of the page with the offer out of view. The
        // surface decides (`opts.returnTo`, read once, here); the engine only
        // puts focus and the view there. Not navigation, and nothing is sent.
        let back = null;
        if (s.opts && typeof s.opts.returnTo === 'function') {
            try { back = s.opts.returnTo(); } catch (e) { report(e); back = null; }
        }
        if (back && back.nodeType === 1 && back.isConnected) {
            if (!back.hasAttribute('tabindex')) back.setAttribute('tabindex', '-1');
            try { back.focus({ preventScroll: true }); } catch (_) { /* */ }
            try { back.scrollIntoView({ block: 'start' }); } catch (_) { /* */ }
        } else {
            const chip = document.getElementById('tourAgainBtn');
            if (chip) { try { chip.focus({ preventScroll: true }); } catch (_) { try { chip.focus(); } catch (__) { /* */ } } }
        }
        if (finished && s.onFinish) {
            try { s.onFinish(); } catch (e) { report(e); }
        }
    }

    const API = { register, start, isOpen, state, plan, geom };
    if (typeof module !== 'undefined' && module.exports) module.exports = API;
    if (typeof window !== 'undefined') window.JamTour = API;
})();
