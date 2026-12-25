/* ═══════════════════════════════════════════════════════════════════════════
   help.js — the operator manual INSIDE the admin panel (Run 40, plan
   planning/plan-run40.md + reviewer amendments A1–A9, as-built contract
   planning/run40-contract.md).

   THE OWNER'S DECISIONS (planning/run37-program-decisions.md item 7): I1 a Help
   tab in the panel AND a PDF · I2 everyone sees the FULL manual · I3 screenshots
   · I4 admin panel only. English only (the panel is English by D-A1).

   ONE FILE, TWO RUNTIMES. The factory below returns a PURE CORE — the CNF area
   rules, the inline-markup renderer, the section renderer and the search — and
   `module.exports` it under Node, so the build (scripts/help/derive.js), the
   guard (student-app/tests/run40-help.test.js) and Run 41's server-side
   retriever use THE SAME functions the Help tab uses, never a copy (Run 41 A9).
   In a browser the same core is mounted onto the panel.

   ZERO admin.js EDITS — the nav.js / docview.js / tags.js / notifprefs.js
   precedent. This module OBSERVES the DOM admin.js writes and writes only:
     • nodes it creates: #navHelp (the first ITEM of .sidebar-actions — after
       Run 67's #navActionsToggle, before every .nav-item — NO data-view, so
       renderSidebarFromAreas()/showRoleDenied() never hide it and admin.js never
       binds it), #view-help (a `.view`, so switchView() deactivates it for free),
       #helpHereBtn (the A1 circle), #helpDrawer, #helpLightbox, #helpPrintAll;
     • four BORROWED writes while Help is the active view: #viewTitle's text,
       display:none on every .header-actions[data-view-actions] and on
       #noAccessPanel, and the `active` class of the other views/nav items.
       They are never "restored" by hand: Help is only ever LEFT through
       admin.js's own switchView() (a click on a real tab), which re-derives
       every one of them (planning/run40-contract.md §6).

   THE RE-ASSERT RULES (amendment A2, binding — no timer anywhere):
     R1  Help loses `active` and NO other .view gained it → re-assert at once.
         That is renderSidebarFromAreas() for a zero-area account (at boot and on
         every visibilitychange → syncAccess()), never a user's intent.
     R2  Another .view gained `active` after a HASH-initiated activation and
         BEFORE the first user input outside the manual → re-assert ONCE (the
         boot's switchView(firstPermitted) for an account without `requests`).
     After the first user input, every other deactivation is honoured.
   The observer watches the `class` attribute of every .view (the 23 admin views
   AND #view-help) and throws away the records its own writes produced
   (takeRecords) — the re-entrancy guard A2 asked for.

   THE CIRCLE AND THE DRAWER (amendment A1, binding). A fixed `?` circle at
   z-index 2000 — above every modal (100), below the toasts (3000) — opens
   #helpDrawer over the CURRENT screen, leaving any modal or form untouched.
   While the document overlay (docview, z 2900) is open both are lifted to
   2950 so the circle can still answer "where am I" there (AC 4's fifth
   location; the contract records this as a measured deviation from "below
   docview"). Escape is taken in the CAPTURE phase while the drawer or the
   lightbox is open, so admin.js's bubble-phase Escape ladder never also peels
   a modal underneath.

   SECURITY. Every string the manual renders goes through esc() before
   innerHTML; the inline markup is a fixed, tiny set (**bold**, `code`,
   [[section-id]], {{area:id}}) and there is no HTML or Markdown pass-through.
   ═══════════════════════════════════════════════════════════════════════════ */
(function (root, factory) {
    'use strict';
    var core = factory();
    if (typeof module !== 'undefined' && module.exports) { module.exports = core; return; }
    if (typeof window !== 'undefined' && typeof document !== 'undefined') core._mount(window, document);
})(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    // ════════════════════════ THE PURE CORE ════════════════════════

    function esc(text) {
        if (text == null) return '';
        return String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    }

    // ── Areas as CNF (amendment A3) ──
    // A requirement is a list of CLAUSES; every clause is an ANY-OF list of
    // areas, and ALL clauses must hold: [['appointments'], ['payments','accounting']]
    // reads "Appointments, and Payment links or Accounting". A flat string[] is
    // one clause. Normalised: each clause sorted + deduped, absorbed (a clause
    // that is a superset of another adds nothing), clauses sorted.
    function normCnf(areas) {
        if (!areas) return [];
        var list = Array.isArray(areas) ? areas : [areas];
        var clauses = [];
        if (list.length && list.every(function (x) { return typeof x === 'string'; })) clauses = [list.slice()];
        else list.forEach(function (c) { clauses.push(Array.isArray(c) ? c.slice() : [c]); });
        clauses = clauses.map(function (c) {
            var seen = {};
            return c.filter(function (a) { if (!a || seen[a]) return false; seen[a] = 1; return true; }).sort();
        }).filter(function (c) { return c.length; });
        // absorption: drop a clause that contains another clause entirely
        var out = clauses.filter(function (c, i) {
            return !clauses.some(function (d, j) {
                if (j === i || d.length > c.length) return false;
                if (d.length === c.length && j > i) return false;          // identical: keep the first
                return d.every(function (a) { return c.indexOf(a) >= 0; });
            });
        });
        // single-area clauses read first ("Appointments, and Payment links or Accounting")
        out.sort(function (a, b) {
            if (a.length !== b.length) return a.length - b.length;
            return a.join(',') < b.join(',') ? -1 : a.join(',') > b.join(',') ? 1 : 0;
        });
        return out;
    }
    function cnfAnd() {
        var all = [];
        for (var i = 0; i < arguments.length; i++) all = all.concat(normCnf(arguments[i]));
        return normCnf(all.length ? all : []);
    }
    // THE evaluator — the Help tab's "not in your access" marker and Run 41's
    // "guarding against guiding into a wall" both call THIS. `account` is the
    // /api/admin/me shape ({ full_access, areas }). Mirrors auth.canAny per
    // clause: an empty clause can never be satisfied (fail closed), full access
    // satisfies everything.
    function canAccess(cnf, account, fullAccessRequired) {
        if (!account) return false;
        if (account.full_access === true) return true;
        if (fullAccessRequired) return false;
        var mine = Array.isArray(account.areas) ? account.areas : [];
        return normCnf(cnf).every(function (clause) {
            return clause.some(function (a) { return mine.indexOf(a) >= 0; });
        });
    }
    function cnfText(cnf, labels, fullAccess) {
        var L = labels || {};
        var parts = normCnf(cnf).map(function (clause) {
            return clause.map(function (a) { return L[a] || a; }).join(' or ');
        });
        var text = parts.length ? parts.join(', and ') : 'any signed-in staff account';
        return fullAccess ? text + ' — full access only' : text;
    }

    // ── Inline markup: **bold**, `code`, [[section-id]], {{area:id}} ──
    // esc() FIRST, then the four patterns — so nothing in the source can ever
    // become markup the renderer did not write.
    function renderInline(text, ctx) {
        var c = ctx || {};
        var s = esc(text == null ? '' : text);
        s = s.replace(/`([^`]+)`/g, function (_, x) { return '<code>' + x + '</code>'; });
        s = s.replace(/\*\*([^*]+)\*\*/g, function (_, x) { return '<strong>' + x + '</strong>'; });
        s = s.replace(/\[\[([A-Za-z0-9_.:-]+)\]\]/g, function (_, id) {
            var target = refTarget(id, c.manual);
            if (!target) return esc(id);
            var href = c.refHref ? c.refHref(id) : '#help:' + id;
            return '<a class="help-ref" href="' + esc(href) + '" data-help-ref="' + esc(id) + '">' + esc(target.title) + '</a>';
        });
        s = s.replace(/\{\{area:([a-z]+)\}\}/g, function (_, a) {
            var L = (c.manual && c.manual.labels) || {};
            return '<span class="help-area">' + esc(L[a] || a) + '</span>';
        });
        return s;
    }
    function refTarget(id, manual) {
        if (!manual || !manual.sections) return null;
        if (manual.sections[id]) return { section: id, title: manual.sections[id].title };
        var secId = manual.scenarioIndex && manual.scenarioIndex[id];
        if (secId) {
            var scn = (manual.sections[secId].scenarios || []).filter(function (x) { return x.id === id; })[0];
            return { section: secId, scenario: id, title: scn ? scn.title : id };
        }
        return null;
    }
    // A body is a string (paragraphs split on blank lines) or an array whose
    // items are paragraphs and whose ARRAY items are bullet lists. Structure, not
    // Markdown — nothing is parsed out of the text but the four inline patterns.
    function renderBody(body, ctx) {
        if (body == null) return '';
        var items = Array.isArray(body) ? body : String(body).split(/\n\s*\n/);
        return items.map(function (it) {
            if (Array.isArray(it)) {
                return '<ul class="help-list">' + it.map(function (li) { return '<li>' + renderInline(li, ctx) + '</li>'; }).join('') + '</ul>';
            }
            var t = String(it).trim();
            return t ? '<p>' + renderInline(t, ctx) + '</p>' : '';
        }).join('');
    }

    function needsHtml(areas, fullAccess, ctx) {
        var labels = (ctx.manual && ctx.manual.labels) || {};
        var html = '<span class="help-needs-chip">Needs: ' + esc(cnfText(areas, labels, fullAccess)) + '</span>';
        if (ctx.account && !canAccess(areas, ctx.account, fullAccess)) {
            html += ' <span class="help-noaccess">not in your access</span>';
        }
        return '<div class="help-needs">' + html + '</div>';
    }
    function shotHtml(sec, shotId, ctx) {
        var def = (sec.shots || []).filter(function (s) { return s.id === shotId; })[0] || { id: shotId, caption: '' };
        var key = sec.id + '--' + shotId;
        var meta = (ctx.manual && ctx.manual.shots && ctx.manual.shots[key]) || null;
        var cap = def.caption ? '<figcaption>' + renderInline(def.caption, ctx) + '</figcaption>' : '';
        if (!meta) {
            return '<figure class="help-shot help-shot-missing"><div class="help-shot-placeholder">Screenshot not generated yet</div>' + cap + '</figure>';
        }
        var src = (ctx.shotsBase || '/help/shots/') + encodeURIComponent(meta.file);
        var cls = 'help-shot' + (meta.kind === 'full' ? ' help-shot-full' : '') + (meta.kind === 'phone' ? ' help-shot-phone' : '');
        return '<figure class="' + cls + '"><button type="button" class="help-shot-btn" data-help-shot="' + esc(meta.file) + '"'
            + ' aria-label="Show this screenshot full size">'
            + '<img src="' + esc(src) + '" width="' + Number(meta.w) + '" height="' + Number(meta.h) + '" alt="' + esc(def.caption || sec.title) + '"'
            + (ctx.mode === 'print' ? '' : ' loading="lazy"') + '></button>' + cap + '</figure>';
    }
    function anchorId(ctx, id) { return (ctx.anchorPrefix || 'help-') + id; }

    function renderScenario(sec, scn, ctx) {
        var h = '<section class="help-scn" id="' + esc(anchorId(ctx, scn.id)) + '" data-help-scenario="' + esc(scn.id) + '">';
        h += '<h3 class="help-scn-title">' + esc(scn.title || scn.id) + '</h3>';
        if (scn.stub) return h + '<p class="help-stub">This scenario is being written.</p></section>';
        h += needsHtml(scn.areas, scn.fullAccess, ctx);
        if (scn.extraNotes && scn.extraNotes.length) {
            h += scn.extraNotes.map(function (n) { return '<p class="help-note">' + renderInline(n, ctx) + '</p>'; }).join('');
        }
        h += '<ol class="help-steps">' + (scn.steps || []).map(function (st) {
            return '<li>' + renderInline(st.text, ctx) + (st.shot ? shotHtml(sec, st.shot, ctx) : '') + '</li>';
        }).join('') + '</ol>';
        if (scn.notes && scn.notes.length) {
            h += '<div class="help-notes">' + scn.notes.map(function (n) { return '<p class="help-note">' + renderInline(n, ctx) + '</p>'; }).join('') + '</div>';
        }
        if (scn.see && scn.see.length) h += seeHtml(scn.see, ctx);
        return h + '</section>';
    }
    function seeHtml(list, ctx) {
        return '<p class="help-see">See also: ' + list.map(function (id) { return renderInline('[[' + id + ']]', ctx); }).join(' · ') + '</p>';
    }
    function controlsHtml(sec, ctx) {
        if (!sec.controls || !sec.controls.length) return '';
        var labels = (ctx.manual && ctx.manual.labels) || {};
        // The Needs column appears only when some control is narrower than its
        // screen; a row without its own areas then shows nothing (it needs what
        // the section's chip already says).
        var anyNeeds = sec.controls.some(function (c) { return !!(c.areas && c.areas.length) || !!c.fullAccess; });
        var rows = sec.controls.map(function (c) {
            var does = renderInline(c.does, ctx);
            if (c.options) {
                does += '<ul class="help-options">' + Object.keys(c.options).map(function (k) {
                    return '<li><strong>' + esc(k) + '</strong> — ' + renderInline(c.options[k], ctx) + '</li>';
                }).join('') + '</ul>';
            }
            if (c.note) does += '<div class="help-cnote">' + renderInline(c.note, ctx) + '</div>';
            if (c.opens) does += '<div class="help-opens">Opens ' + renderInline('[[' + c.opens + ']]', ctx) + '</div>';
            var needs = (c.areas && c.areas.length) || c.fullAccess ? esc(cnfText(c.areas || [], labels, c.fullAccess)) : '';
            return '<tr><td class="help-ctl-label">' + esc(c.label) + '</td><td>' + does + '</td>'
                + (anyNeeds ? '<td class="help-ctl-needs">' + needs + '</td>' : '') + '</tr>';
        }).join('');
        return '<div class="help-table-wrap"><table class="help-controls"><thead><tr><th>Control</th><th>What it does</th>'
            + (anyNeeds ? '<th>Needs</th>' : '') + '</tr></thead><tbody>' + rows + '</tbody></table></div>';
    }
    function crumbOf(sec, ctx) {
        var m = ctx.manual || {};
        var ch = (m.chapterOf && m.chapterOf[sec.id]) || null;
        var bits = [];
        if (ch) bits.push(ch.title);
        if (sec.kind !== 'tab' && sec.kind !== 'topic' && sec.view && m.sections && m.sections['tab.' + sec.view]) {
            bits.push(m.sections['tab.' + sec.view].title);
        }
        var kind = { tab: 'Tab', sub: 'Sub-tab', modal: 'Window', topic: 'Topic' }[sec.kind] || '';
        return '<div class="help-crumb">' + esc(bits.join(' › ')) + (kind ? ' <span class="help-kind">' + kind + '</span>' : '') + '</div>';
    }
    function renderPermissionsTable(perm, ctx) {
        if (!perm) return '';
        var L = perm.labels || {};
        var h = '<h3 class="help-h3">Which area opens which tab</h3><div class="help-table-wrap"><table class="help-controls"><thead><tr><th>Tab</th><th>Opened by</th></tr></thead><tbody>';
        h += perm.views.map(function (v) {
            return '<tr><td>' + esc(v.title) + '</td><td>' + esc(cnfText([v.areas], L, v.fullAccess)) + '</td></tr>';
        }).join('') + '</tbody></table></div>';
        h += '<h3 class="help-h3">The ready-made presets</h3><div class="help-table-wrap"><table class="help-controls"><thead><tr><th>Preset</th><th>Areas it ticks</th></tr></thead><tbody>';
        h += perm.presets.map(function (p) {
            return '<tr><td>' + esc(p.label) + '</td><td>' + (p.full ? 'Everything (full access)' : esc(p.areas.map(function (a) { return L[a] || a; }).join(', '))) + '</td></tr>';
        }).join('') + '</tbody></table></div>';
        h += '<h3 class="help-h3">The areas</h3><div class="help-table-wrap"><table class="help-controls"><thead><tr><th>Area</th><th>What it covers</th></tr></thead><tbody>';
        h += perm.areas.map(function (a) {
            return '<tr><td>' + esc(a.label) + '</td><td>' + esc(a.hint || '') + '</td></tr>';
        }).join('') + '</tbody></table></div>';
        return h;
    }

    // THE section renderer — the Help tab, the drawer and the print page all
    // call this, so the committed PDF and the panel cannot differ in content.
    function renderSection(sec, ctx) {
        var c = ctx || {};
        if (!sec) return '<p class="help-stub">That part of the manual does not exist.</p>';
        var h = '<article class="help-sec help-kind-' + esc(sec.kind) + '" id="' + esc(anchorId(c, sec.id)) + '" data-help-section="' + esc(sec.id) + '">';
        h += '<header class="help-sec-head">' + crumbOf(sec, c) + '<h2 class="help-sec-title">' + esc(sec.title) + '</h2>';
        if (sec.kind !== 'topic') h += needsHtml(sec.areas, sec.fullAccess, c);
        h += '</header>';
        if (sec.stub) {
            h += '<p class="help-stub">This part of the manual is being written.</p>';
        } else {
            if (sec.summary) h += '<div class="help-summary">' + renderBody(sec.summary, c) + '</div>';
            (sec.shots || []).filter(function (s) { return !s.inStep; }).forEach(function (s) { h += shotHtml(sec, s.id, c); });
            if (sec.generated === 'permissions' && c.manual) h += renderPermissionsTable(c.manual.permissions, c);
            (sec.sections || []).forEach(function (b) {
                h += '<section class="help-block"><h3 class="help-h3">' + esc(b.heading) + '</h3>' + renderBody(b.body, c) + '</section>';
            });
            h += controlsHtml(sec, c);
        }
        var scns = sec.scenarios || [];
        if (scns.length) {
            h += '<div class="help-scns"><h3 class="help-h3 help-scns-head">Step by step</h3>'
                + scns.map(function (s) { return renderScenario(sec, s, c); }).join('') + '</div>';
        }
        if (!sec.stub && sec.see && sec.see.length) h += seeHtml(sec.see, c);
        return h + '</article>';
    }

    // ── Search (client-side; Run 41 searches server-side with the same entries) ──
    function tokens(q) { return String(q || '').toLowerCase().split(/[^a-z0-9]+/).filter(function (t) { return t.length > 1; }); }
    function buildIndex(manual) {
        var out = [];
        var secs = (manual && manual.order) || [];
        secs.forEach(function (id) {
            var s = manual.sections[id];
            if (!s) return;
            var body = [s.summary].concat((s.sections || []).map(function (b) { return b.heading + ' ' + flat(b.body); }))
                .concat((s.controls || []).map(function (c) { return c.label + ' ' + c.does + ' ' + (c.options ? Object.keys(c.options).map(function (k) { return k + ' ' + c.options[k]; }).join(' ') : ''); }));
            out.push({ id: id, title: s.title, kind: s.kind, text: flat(body), labels: (s.controls || []).map(function (c) { return c.label; }).join(' ') });
            (s.scenarios || []).forEach(function (scn) {
                out.push({ id: scn.id, title: scn.title, kind: 'scenario', section: id,
                    text: flat((scn.steps || []).map(function (st) { return st.text; }).concat(scn.notes || [])), labels: '' });
            });
        });
        return out;
    }
    function flat(x) {
        if (x == null) return '';
        if (Array.isArray(x)) return x.map(flat).join(' ');
        // Emphasis marks vanish (no stray space before a comma in a snippet);
        // references and area chips become word breaks.
        return String(x).replace(/\*\*|`/g, '').replace(/\[\[|\]\]|\{\{area:|\}\}/g, ' ').replace(/\s+/g, ' ');
    }
    function search(index, q) {
        var toks = tokens(q);
        if (!toks.length) return [];
        var res = [];
        index.forEach(function (e) {
            var title = String(e.title || '').toLowerCase();
            var labels = String(e.labels || '').toLowerCase();
            var text = String(e.text || '').toLowerCase();
            var score = 0;
            for (var i = 0; i < toks.length; i++) {
                var t = toks[i], hit = 0;
                if (title.indexOf(t) >= 0) hit += 6;
                if (labels.indexOf(t) >= 0) hit += 3;
                if (text.indexOf(t) >= 0) hit += 1;
                if (!hit) return;              // AND: every token must appear somewhere
                score += hit;
            }
            var at = text.indexOf(toks[0]);
            var snippet = at >= 0 ? (at > 50 ? '…' : '') + e.text.slice(Math.max(0, at - 50), at + 90).trim() + '…' : '';
            res.push({ id: e.id, title: e.title, kind: e.kind, section: e.section || e.id, score: score, snippet: snippet });
        });
        res.sort(function (a, b) { return b.score - a.score || (a.title < b.title ? -1 : 1); });
        return res.slice(0, 40);
    }

    // The section a location maps to — one rule for whereAmI() and for Run 41.
    function sectionFor(loc, manual) {
        var has = function (id) { return !manual || !manual.sections || !!manual.sections[id]; };
        if (loc.view === 'help') return 'topic.help';
        if (loc.modal && has('modal.' + loc.modal)) return 'modal.' + loc.modal;
        if (loc.view && loc.subtab && has('sub.' + loc.view + '.' + loc.subtab)) return 'sub.' + loc.view + '.' + loc.subtab;
        if (loc.view && has('tab.' + loc.view)) return 'tab.' + loc.view;
        return 'topic.start';
    }

    // ── FX4 — "Open in Help tab" with a window open behind the drawer ──
    // The Help tab is a VIEW; every panel window (.modal-overlay, and the document
    // viewer's overlay) paints above the views. Pressed with a window open, the
    // button switched the view underneath and the operator saw nothing happen —
    // the window still on top (bulk checker C3, elementFromPoint at the Help view's
    // centre answered the window). Closing the window for him would throw away
    // whatever he had typed in it. So while a window is open the button is
    // switched off and this one line says why; the drawer keeps showing the same
    // part. One predicate, read by the button, its line and the click handler.
    var OPEN_TAB_BLOCKED = 'Close the open window to read this in the Help tab.';
    function windowOpenBehind(doc) {
        return !!(doc.getElementById('docviewOverlay') || doc.querySelector('.modal-overlay.active'));
    }
    // ── FX4 — "not in your access" in the contents, readable on a touch screen ──
    // It was a bare "·" explained only by a `title` tooltip — nothing on a phone
    // or a tablet, where the contents become a menu and the dot was not shown at
    // all. Now a lock with its words for a screen reader, a legend line saying
    // what the lock means, and the same lock in the phone menu's options.
    var NOACCESS_ICON = '🔒';
    var TOC_LEGEND = NOACCESS_ICON + ' marks a part your account cannot open — you can still read it.';
    function tocMarkHtml() {
        return ' <span class="help-toc-noaccess" role="img" aria-label="not in your access" title="Not in your access">' + NOACCESS_ICON + '</span>';
    }
    function tocOptionText(title, indent, marked) {
        return (indent ? '  ' : '') + title + (marked ? ' ' + NOACCESS_ICON : '');
    }

    var core = {
        esc: esc, normCnf: normCnf, cnfAnd: cnfAnd, canAccess: canAccess, cnfText: cnfText,
        renderInline: renderInline, renderBody: renderBody, renderSection: renderSection,
        buildIndex: buildIndex, search: search, sectionFor: sectionFor, refTarget: refTarget,
        OPEN_TAB_BLOCKED: OPEN_TAB_BLOCKED, windowOpenBehind: windowOpenBehind,
        TOC_LEGEND: TOC_LEGEND, tocMarkHtml: tocMarkHtml, tocOptionText: tocOptionText,
    };

    // ════════════════════════ THE BROWSER MOUNT ════════════════════════
    core._mount = function (win, doc) {
        var MANUAL_SRC = '/help/manual.js';
        var BUILD_SRC = '/help/BUILD.txt';
        var PDF_HREF = '/api/help/manual.pdf';
        var LAST_KEY = 'help.last.v1';
        var PANE_KEY = 'helpDrawer.pane.v1';
        var manual = null;
        var index = null;
        var loadPromise = null;
        var account = null;

        function store(k, v) { try { if (v == null) win.localStorage.removeItem(k); else win.localStorage.setItem(k, v); } catch (_) { /* private mode */ } }
        function read(k) { try { return win.localStorage.getItem(k); } catch (_) { return null; } }

        function ensureManual() {
            if (manual) return Promise.resolve(manual);
            if (loadPromise) return loadPromise;
            loadPromise = new Promise(function (resolve, reject) {
                if (win.JamHelpManual) { resolve(); return; }
                var s = doc.createElement('script');
                s.src = MANUAL_SRC;
                s.async = true;
                s.onload = function () { win.JamHelpManual ? resolve() : reject(new Error('manual.js loaded but defined nothing')); };
                s.onerror = function () { loadPromise = null; reject(new Error('manual.js could not be loaded')); };
                doc.head.appendChild(s);
            }).then(function () {
                manual = prepare(win.JamHelpManual);
                index = buildIndex(manual);
                return manual;
            });
            return loadPromise;
        }
        function prepare(m) {
            m.chapterOf = {};
            (m.chapters || []).forEach(function (ch) { ch.sections.forEach(function (id) { m.chapterOf[id] = ch; }); });
            return m;
        }
        function ensureAccount() {
            if (account) return Promise.resolve(account);
            return win.fetch('/api/admin/me', { credentials: 'same-origin' })
                .then(function (r) { return r.ok ? r.json() : null; })
                .then(function (me) { if (me) account = { full_access: me.full_access === true, areas: Array.isArray(me.areas) ? me.areas : [] }; return account; })
                .catch(function () { return null; });
        }

        // ── PRINT PAGE MODE (public/admin/help/print.html) ──
        // The PDF is Chromium printing THIS renderer's output — the same one the
        // Help tab uses — so the PDF and the panel cannot differ in content.
        if (doc.documentElement.hasAttribute('data-help-print')) {
            var proot = doc.getElementById('helpPrintRoot');
            ensureManual().then(function () {
                proot.innerHTML = renderAll({ mode: 'print', anchorPrefix: 'sec-', refHref: function (id) {
                    var t = refTarget(id, manual);
                    return '#sec-' + (t && t.scenario ? t.scenario : id);
                } });
                // The cover line comes from the build's stamp (query), never the clock (A7 iii).
                var q = new win.URLSearchParams(win.location.search);
                var line = doc.getElementById('helpCoverLine');
                if (line && q.get('gen')) line.textContent = 'Generated ' + q.get('gen') + ' · panel build ' + (q.get('panel') || '');
                doc.documentElement.setAttribute('data-help-ready', '1');
            }).catch(function (err) {
                proot.textContent = 'The manual could not be loaded: ' + err.message;
                doc.documentElement.setAttribute('data-help-ready', 'error');
            });
            win.JamHelp = { renderAll: renderAll, core: core };
            return;
        }

        var actions = doc.querySelector('.sidebar-actions');
        var mainEl = doc.querySelector('.admin-main');
        var viewTitle = doc.getElementById('viewTitle');
        if (!actions || !mainEl || !viewTitle) return; // not the panel shell

        function renderAll(ctx) {
            var c = Object.assign({ manual: manual }, ctx || {});
            var h = '<section class="help-cover"><h1>Jam3ah — Admin panel manual</h1><p class="help-cover-line" id="helpCoverLine"></p></section>';
            h += '<nav class="help-print-toc" id="helpPrintToc"><h2>Contents</h2>';
            manual.chapters.forEach(function (ch) {
                h += '<div class="help-toc-ch"><div class="help-toc-ch-title">' + esc(ch.title) + '</div><ol>';
                ch.sections.forEach(function (id) {
                    var s = manual.sections[id];
                    h += '<li><a href="#' + esc((c.anchorPrefix || 'help-') + id) + '" data-toc-target="' + esc(id) + '"><span class="help-toc-t">' + esc(s.title) + '</span><span class="help-toc-pg" data-toc-page="' + esc(id) + '">000</span></a></li>';
                });
                h += '</ol></div>';
            });
            h += '</nav>';
            manual.chapters.forEach(function (ch) {
                h += '<section class="help-chapter" id="' + esc((c.anchorPrefix || 'help-') + 'chapter-' + ch.id) + '"><h1 class="help-chapter-title">' + esc(ch.title) + '</h1>';
                ch.sections.forEach(function (id) { h += renderSection(manual.sections[id], c); });
                h += '</section>';
            });
            return h;
        }

        // ── the nav entry, the view, the circle, the drawer, the lightbox ──
        var nav = doc.createElement('a');
        nav.href = '#help';
        nav.className = 'nav-item';
        nav.id = 'navHelp';
        nav.innerHTML = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">'
            + '<circle cx="12" cy="12" r="9.5" /><path d="M9.5 9.2a2.6 2.6 0 015 .9c0 1.7-2.5 2.2-2.5 3.9" /><circle cx="12" cy="17" r="0.6" fill="currentColor" /></svg>'
            + '<span>Help</span>';
        // Run 67 (A1): before the block's first ITEM, never its first child — the
        // first child is #navActionsToggle, the Compact switch. No item (a shell
        // without one) → insertBefore(nav, null) appends.
        actions.insertBefore(nav, actions.querySelector(':scope > .nav-item'));

        var view = doc.createElement('section');
        view.className = 'view';
        view.id = 'view-help';
        view.innerHTML = ''
            + '<div class="help-top">'
            + '<a href="#" class="help-back" id="helpBackLink" style="display:none;"></a>'
            + '<div class="help-search"><input type="search" id="helpSearch" class="filter-input no-icon" placeholder="Search the manual…" autocomplete="off" aria-label="Search the manual"></div>'
            + '<div class="help-top-actions">'
            + '<button type="button" class="action-btn" id="helpPrintBtn">Print</button>'
            + '<a class="action-btn gdrive-btn" id="helpPdfLink" href="' + PDF_HREF + '" target="_blank" rel="noopener" data-noview>Download PDF</a>'
            + '</div>'
            + '<p class="help-gen" id="helpGenLine"></p>'
            + '</div>'
            + '<div class="help-layout">'
            + '<nav class="help-toc" id="helpToc" aria-label="Manual contents"></nav>'
            + '<div class="help-main">'
            + '<p class="help-toc-legend help-toc-legend-phone" id="helpTocLegendPhone" hidden></p>'
            + '<select id="helpTocSelect" class="filter-select help-toc-select" aria-label="Go to a part of the manual"></select>'
            + '<div class="help-results" id="helpResults" style="display:none;"></div>'
            + '<div class="help-article" id="helpArticle"><p class="help-loading">Loading the manual…</p></div>'
            + '<div class="help-pager" id="helpPager"></div>'
            + '</div></div>';
        mainEl.appendChild(view);

        var fab = doc.createElement('button');
        fab.type = 'button';
        fab.className = 'help-fab';
        fab.id = 'helpHereBtn';
        fab.setAttribute('aria-label', 'Help for this screen');
        fab.title = 'Help for this screen';
        fab.innerHTML = '<span aria-hidden="true">?</span>';
        doc.body.appendChild(fab);

        var drawer = doc.createElement('aside');
        drawer.className = 'help-drawer';
        drawer.id = 'helpDrawer';
        drawer.setAttribute('role', 'dialog');
        drawer.setAttribute('aria-label', 'Help');
        drawer.hidden = true;
        drawer.innerHTML = ''
            + '<div class="help-drawer-head">'
            + '<button type="button" class="help-drawer-btn" id="helpDrawerBack" aria-label="Back" title="Back" style="visibility:hidden;">‹</button>'
            + '<div class="help-panes" id="helpPanes" role="tablist"></div>'
            + '<button type="button" class="action-btn" id="helpDrawerOpenTab" aria-describedby="helpDrawerOpenTabNote">Open in Help tab</button>'
            + '<button type="button" class="help-drawer-btn" id="helpDrawerClose" aria-label="Close help" title="Close">✕</button>'
            + '</div>'
            + '<p class="help-drawer-note" id="helpDrawerOpenTabNote" hidden>' + esc(OPEN_TAB_BLOCKED) + '</p>'
            + '<div class="help-drawer-body" id="helpDrawerBody"></div>';
        doc.body.appendChild(drawer);

        var lightbox = doc.createElement('div');
        lightbox.className = 'help-lightbox';
        lightbox.id = 'helpLightbox';
        lightbox.hidden = true;
        lightbox.setAttribute('role', 'dialog');
        lightbox.setAttribute('aria-label', 'Screenshot');
        lightbox.innerHTML = '<button type="button" class="help-drawer-btn help-lightbox-close" id="helpLightboxClose" aria-label="Close" title="Close">✕</button><img id="helpLightboxImg" alt="">';
        doc.body.appendChild(lightbox);

        var printAll = doc.createElement('div');
        printAll.id = 'helpPrintAll';
        printAll.className = 'help-print-all help-paper';
        doc.body.appendChild(printAll);

        var article = doc.getElementById('helpArticle');
        var toc = doc.getElementById('helpToc');
        var tocSelect = doc.getElementById('helpTocSelect');
        var results = doc.getElementById('helpResults');
        var searchBox = doc.getElementById('helpSearch');
        var pager = doc.getElementById('helpPager');
        var backLink = doc.getElementById('helpBackLink');
        var pdfLink = doc.getElementById('helpPdfLink');
        var noAccess = doc.getElementById('noAccessPanel');
        var roleDeniedPanel = doc.getElementById('roleDeniedPanel');
        var exportHint = doc.getElementById('exportHint');

        // The staff native app: a target=_blank link navigates the WebView itself
        // (Run 29), so the PDF goes through docview.js's overlay there — which
        // needs the anchor WITHOUT data-noview. The UA marker is the second half
        // of admin.js's own isNativeApp() (one regex, re-derived, not called).
        var isNative = false;
        try {
            var rnw = win.ReactNativeWebView;
            isNative = !!(rnw && typeof rnw.injectedObjectJson === 'function' && JSON.parse(rnw.injectedObjectJson() || '{}').native);
        } catch (_) { /* fall through */ }
        if (!isNative) { try { isNative = /\bJam3ahNative\//.test(win.navigator.userAgent); } catch (_) { /* no UA */ } }
        if (isNative) { pdfLink.removeAttribute('data-noview'); pdfLink.removeAttribute('target'); pdfLink.removeAttribute('rel'); }

        // ── state ──
        var active = false;
        var curId = null;
        var prevView = null;        // the admin view that was active when Help opened
        var armR2 = false;          // hash-initiated activation, before any user input
        var r2Used = false;
        var userInput = false;      // a pointerdown/keydown/touchstart OUTSIDE the manual

        function adminViews() { return Array.prototype.filter.call(doc.querySelectorAll('.view'), function (v) { return v !== view; }); }
        function activeAdminView() { return adminViews().filter(function (v) { return v.classList.contains('active'); })[0] || null; }
        function roleDenied() { return !!(roleDeniedPanel && roleDeniedPanel.style.display !== 'none'); }

        // The four borrowed writes, in ONE place, followed by takeRecords() so the
        // observer never sees its own writes (amendment A2's re-entrancy guard).
        function assertActive() {
            adminViews().forEach(function (v) { v.classList.remove('active'); });
            view.classList.add('active');
            doc.body.classList.add('help-tab-active');
            doc.querySelectorAll('.nav-item[data-view]').forEach(function (n) { n.classList.remove('active'); });
            nav.classList.add('active');
            doc.querySelectorAll('.header-actions[data-view-actions]').forEach(function (h) { h.style.display = 'none'; });
            if (exportHint) exportHint.style.display = 'none';
            viewTitle.textContent = 'Help';
            if (noAccess) noAccess.style.display = 'none';
            mo.takeRecords();
        }
        function deactivate() {
            active = false;
            armR2 = false;
            nav.classList.remove('active');
            view.classList.remove('active');
            doc.body.classList.remove('help-tab-active');
            mo.takeRecords();
        }

        var mo = new win.MutationObserver(function () {
            if (!active) return;
            if (view.classList.contains('active')) return;            // still ours
            if (roleDenied()) { deactivate(); hideForRole(); return; }
            if (!activeAdminView()) { assertActive(); writeHash(); return; }          // R1
            if (armR2 && !userInput && !r2Used) { r2Used = true; assertActive(); writeHash(); return; } // R2
            deactivate();                                             // honoured
        });
        doc.querySelectorAll('.view').forEach(function (v) { mo.observe(v, { attributes: true, attributeFilter: ['class'] }); });
        if (roleDeniedPanel) {
            new win.MutationObserver(function () { if (roleDenied()) { if (active) deactivate(); hideForRole(); } })
                .observe(roleDeniedPanel, { attributes: true, attributeFilter: ['style'] });
        }
        function hideForRole() {
            // I4: the manual is for staff. A teacher who opens the panel URL sees
            // admin.js's role-denied card; Help steps aside with it.
            nav.style.display = 'none';
            fab.hidden = true;
            closeDrawer();
        }

        function inManual(t) { return !!(t && (view.contains(t) || drawer.contains(t) || lightbox.contains(t) || t === fab || t === nav || nav.contains(t))); }
        ['pointerdown', 'keydown', 'touchstart'].forEach(function (type) {
            doc.addEventListener(type, function (e) { if (!inManual(e.target)) userInput = true; }, true);
        });

        function writeHash() {
            var h = '#help' + (curId ? ':' + curId : '');
            try { win.history.replaceState(null, '', win.location.pathname + h); } catch (_) { /* sandboxed */ }
        }

        // ── activate / render ──
        function activate(id, opts) {
            if (roleDenied()) return false;
            var o = opts || {};
            // The tab to go back to — only a view the reader was really ON. A cold
            // load on #help… has none (the markup's default `active` is not a choice).
            if (!active && !o.boot) {
                var v = activeAdminView();
                prevView = v ? v.id.replace(/^view-/, '') : prevView;
            }
            active = true;
            armR2 = !!o.fromHash && !userInput;
            r2Used = false;
            assertActive();
            // ≤ 900 px: the sidebar is a drawer, and this item has no data-view, so
            // admin.js's own "close the drawer on a tab tap" never runs for it.
            if (win.innerWidth <= 900) { var sb = doc.querySelector('.sidebar'); if (sb) sb.classList.remove('open'); }
            syncBackLink();
            ensureManual().then(function () {
                // The contents mark what this account cannot open, so it is built
                // only once the account is known (built earlier, every mark is lost).
                ensureAccount().then(function () { renderToc(); show(id || curId || read(LAST_KEY) || 'topic.start', o.scroll); });
                loadGenLine();
            }).catch(function (err) {
                article.innerHTML = '<p class="help-stub">' + esc('The manual could not be loaded — ' + err.message + '. Reload the page to try again.') + '</p>';
            });
            return true;
        }
        function syncBackLink() {
            var target = prevView && doc.querySelector('.nav-item[data-view="' + prevView + '"]');
            if (target && target.style.display !== 'none') {
                var label = target.querySelector('span');
                backLink.textContent = '← Back to ' + (label ? label.textContent : prevView);
                backLink.style.display = '';
                backLink.onclick = function (e) { e.preventDefault(); target.click(); };
            } else {
                backLink.style.display = 'none';
                backLink.onclick = null;
            }
        }
        function resolveId(id) {
            if (manual.sections[id]) return { section: id, anchor: null };
            var sec = manual.scenarioIndex[id];
            if (sec) return { section: sec, anchor: id };
            return null;
        }
        function show(id, scrollTo) {
            var r = resolveId(id) || resolveId('topic.start') || { section: manual.order[0], anchor: null };
            curId = r.anchor || r.section;
            store(LAST_KEY, curId);
            results.style.display = 'none';
            article.innerHTML = renderSection(manual.sections[r.section], { manual: manual, account: account, mode: 'tab' });
            renderPager(r.section);
            markToc(r.section);
            if (active) writeHash();
            var target = r.anchor ? doc.getElementById('help-' + r.anchor) : null;
            if (target) target.scrollIntoView({ block: 'start' });
            else if (scrollTo !== false) win.scrollTo(0, 0);
        }
        function renderToc() {
            if (toc.getAttribute('data-built')) return;
            var h = '';
            var opts = '';
            var marks = 0;
            manual.chapters.forEach(function (ch) {
                h += '<div class="help-toc-ch"><div class="help-toc-ch-title">' + esc(ch.title) + '</div>';
                opts += '<optgroup label="' + esc(ch.title) + '">';
                ch.sections.forEach(function (id) {
                    var s = manual.sections[id];
                    var marked = !!(account && !canAccess(s.areas, account, s.fullAccess));
                    if (marked) marks += 1;
                    h += '<a class="help-toc-item help-toc-' + esc(s.kind) + '" href="#help:' + esc(id) + '" data-help-ref="' + esc(id) + '">' + esc(s.title) + (marked ? tocMarkHtml() : '') + '</a>';
                    opts += '<option value="' + esc(id) + '">' + esc(tocOptionText(s.title, !(s.kind === 'tab' || s.kind === 'topic'), marked)) + '</option>';
                });
                h += '</div>';
                opts += '</optgroup>';
            });
            // The legend only where there is something to explain (a full-access
            // account sees no lock and no legend). The contents column carries it
            // at the top; on a phone, where the contents are the menu, it sits
            // above the menu (help.css shows each at its own width).
            toc.innerHTML = (marks ? '<p class="help-toc-legend" id="helpTocLegend">' + esc(TOC_LEGEND) + '</p>' : '') + h;
            tocSelect.innerHTML = opts;
            var legendPhone = doc.getElementById('helpTocLegendPhone');
            legendPhone.textContent = marks ? TOC_LEGEND : '';
            legendPhone.hidden = !marks;
            toc.setAttribute('data-built', '1');
        }
        function markToc(secId) {
            toc.querySelectorAll('.help-toc-item').forEach(function (a) {
                a.classList.toggle('current', a.getAttribute('data-help-ref') === secId);
            });
            tocSelect.value = secId;
        }
        function renderPager(secId) {
            var i = manual.order.indexOf(secId);
            var prev = i > 0 ? manual.order[i - 1] : null;
            var next = i >= 0 && i < manual.order.length - 1 ? manual.order[i + 1] : null;
            pager.innerHTML = (prev ? '<a class="help-prev" href="#help:' + esc(prev) + '" data-help-ref="' + esc(prev) + '">‹ ' + esc(manual.sections[prev].title) + '</a>' : '<span></span>')
                + (next ? '<a class="help-next" href="#help:' + esc(next) + '" data-help-ref="' + esc(next) + '">' + esc(manual.sections[next].title) + ' ›</a>' : '<span></span>');
        }
        var genLoaded = false;
        function loadGenLine() {
            if (genLoaded) return;
            genLoaded = true;
            win.fetch(BUILD_SRC, { credentials: 'same-origin' }).then(function (r) { return r.ok ? r.text() : ''; }).then(function (txt) {
                var get = function (k) { var m = new RegExp('^' + k + ':\\s*(.+)$', 'm').exec(txt); return m ? m[1].trim() : ''; };
                var when = get('generated_at');
                var panel = get('panel_sha256');
                doc.getElementById('helpGenLine').textContent = when
                    ? 'Screenshots and PDF generated ' + when + (/^mixed:/.test(panel) ? ' from several panel builds.' : ' from panel build ' + panel.slice(0, 12) + '.')
                    : '';
            }).catch(function () { /* the line is decoration */ });
        }

        // ── clicks inside the manual ──
        view.addEventListener('click', function (e) {
            var shot = e.target.closest && e.target.closest('[data-help-shot]');
            if (shot) { e.preventDefault(); openLightbox(shot.getAttribute('data-help-shot'), shot.querySelector('img')); return; }
            var ref = e.target.closest && e.target.closest('a[data-help-ref]');
            if (ref) { e.preventDefault(); show(ref.getAttribute('data-help-ref')); }
        });
        tocSelect.addEventListener('change', function () { show(tocSelect.value); });
        var searchTimer = null;
        searchBox.addEventListener('input', function () {
            clearTimeout(searchTimer);
            searchTimer = setTimeout(runSearch, 120);
        });
        function runSearch() {
            var q = searchBox.value.trim();
            if (!q || !manual) { results.style.display = 'none'; return; }
            var hits = search(index, q);
            results.innerHTML = hits.length
                ? '<div class="help-results-head">' + hits.length + ' result' + (hits.length === 1 ? '' : 's') + ' for “' + esc(q) + '”</div>'
                    + hits.map(function (r) {
                        return '<a class="help-result" href="#help:' + esc(r.id) + '" data-help-ref="' + esc(r.id) + '"><span class="help-result-title">' + esc(r.title)
                            + '</span> <span class="help-result-kind">' + esc(r.kind) + '</span><span class="help-result-snip">' + esc(r.snippet) + '</span></a>';
                    }).join('')
                : '<div class="help-results-head">Nothing in the manual matches “' + esc(q) + '”.</div>';
            results.style.display = '';
        }
        results.addEventListener('click', function (e) {
            var ref = e.target.closest && e.target.closest('a[data-help-ref]');
            if (ref) { e.preventDefault(); searchBox.value = ''; show(ref.getAttribute('data-help-ref')); }
        });

        nav.addEventListener('click', function (e) {
            e.preventDefault();
            userInput = true;
            activate(curId || read(LAST_KEY) || 'topic.start');
        });

        // A #help… hash — typed, a deep link, or the boot hash — opens the manual.
        // Any other hash while the manual is open hands the screen back to admin.js:
        // its own hashchange handler switches when the view differs from its
        // currentView; when it does not (it never saw Help), the real tab is clicked.
        function hashId() {
            var h = (win.location.hash || '').replace(/^#/, '');
            if (h !== 'help' && h.indexOf('help:') !== 0) return null;
            var id = h.slice(5);
            try { id = decodeURIComponent(id); } catch (_) { /* keep raw */ }
            return id || '';
        }
        win.addEventListener('hashchange', function () {
            var id = hashId();
            if (id !== null) { activate(id || curId || 'topic.start', { fromHash: true }); return; }
            if (!active) return;
            userInput = true;
            var v = (win.location.hash || '').replace(/^#/, '').split(':')[0] || 'requests';
            setTimeout(function () {
                if (!active) return;
                var item = doc.querySelector('.nav-item[data-view="' + v + '"]');
                if (item && item.style.display !== 'none') item.click();
            }, 0);
        });
        var bootId = hashId();
        if (bootId !== null) activate(bootId || 'topic.start', { fromHash: true, boot: true });

        // ── Print: the WHOLE manual, through the same renderer, images awaited ──
        // `body.help-printing` scopes help.css's print rules, so printing any
        // OTHER screen of the panel prints exactly what it printed before.
        doc.getElementById('helpPrintBtn').addEventListener('click', function () {
            buildPrintAll().then(function () { doc.body.classList.add('help-printing'); win.print(); });
        });
        win.addEventListener('beforeprint', function () {
            if (!active || !manual) return;
            if (!printAll.getAttribute('data-built')) {
                printAll.innerHTML = renderAll({ mode: 'print', anchorPrefix: 'print-' });
                printAll.setAttribute('data-built', '1');
            }
            doc.body.classList.add('help-printing');
        });
        win.addEventListener('afterprint', function () { doc.body.classList.remove('help-printing'); });
        function buildPrintAll() {
            return ensureManual().then(function () {
                if (!printAll.getAttribute('data-built')) {
                    printAll.innerHTML = renderAll({ mode: 'print', anchorPrefix: 'print-' });
                    printAll.setAttribute('data-built', '1');
                }
                var imgs = Array.prototype.slice.call(printAll.querySelectorAll('img'));
                return Promise.all(imgs.map(function (im) { return im.decode ? im.decode().catch(function () {}) : null; }));
            });
        }

        // ── whereAmI — THE location vocabulary (frozen for Run 41) ──
        function whereAmI() {
            var v = doc.querySelector('.view.active');
            var viewId = v ? v.id.replace(/^view-/, '') : null;
            var subtab = null;
            if (v) {
                var b = v.querySelector('.subtabs .subtab-btn.active');
                if (b) subtab = b.getAttribute('data-aitab') || b.getAttribute('data-subtab') || b.getAttribute('data-accttab')
                    || b.getAttribute('data-hrtab') || b.getAttribute('data-sutab') || null;
            }
            var modal = null;
            if (doc.getElementById('docviewOverlay')) modal = 'docviewOverlay';
            else {
                var open = doc.querySelectorAll('.modal-overlay.active');
                if (open.length) modal = open[open.length - 1].id || null;   // the LAST in DOM order is the topmost
            }
            var loc = { view: viewId, subtab: subtab, modal: modal, section: null };
            loc.section = sectionFor(loc, manual);
            return loc;
        }

        // ── the drawer and its panes (Run 41 A9 / §4.3) ──
        var panes = [];
        var paneEls = {};
        var curPane = null;
        var drawerHistory = [];
        var drawerSection = null;
        function registerPane(spec, render) {
            var p = typeof spec === 'string' ? { id: spec, label: spec, mount: render } : Object.assign({}, spec);
            if (!p || !p.id || panes.some(function (x) { return x.id === p.id; })) return false;
            panes.push(p);
            var el = doc.createElement('div');
            el.className = 'help-pane';
            el.id = 'helpPane-' + p.id;
            el.setAttribute('role', 'tabpanel');
            el.hidden = true;
            doc.getElementById('helpDrawerBody').appendChild(el);
            paneEls[p.id] = el;
            if (typeof p.mount === 'function') { try { p.mount(el); } catch (err) { if (win.console) win.console.error('help pane', p.id, err); } }
            renderPaneStrip();
            return true;
        }
        function renderPaneStrip() {
            var strip = doc.getElementById('helpPanes');
            strip.innerHTML = panes.length > 1
                ? panes.map(function (p) {
                    return '<button type="button" role="tab" class="help-pane-tab' + (p.id === curPane ? ' active' : '') + '" data-help-pane="' + esc(p.id) + '" aria-selected="' + (p.id === curPane) + '">' + esc(p.label) + '</button>';
                }).join('')
                : '<span class="help-drawer-title">Help</span>';
        }
        doc.getElementById('helpPanes').addEventListener('click', function (e) {
            var b = e.target.closest && e.target.closest('[data-help-pane]');
            if (!b) return;
            var id = b.getAttribute('data-help-pane');
            showPane(id);
            // Run 41 delta B: a drawer opened on another pane never rendered the
            // manual (openDrawer renders only when it opens ON `manual`, and
            // resets drawerSection each time), so switching to it showed a blank
            // or stale page. Render where the reader is — only from this click,
            // never from showPane, so openDrawer's own render cannot race it.
            if (id === 'manual' && !drawerSection) renderDrawerSection(whereAmI().section, false);
        });
        function showPane(id) {
            var p = panes.filter(function (x) { return x.id === id; })[0];
            if (!p) return false;
            var prev = panes.filter(function (x) { return x.id === curPane; })[0];
            if (prev && prev !== p && typeof prev.onHide === 'function') { try { prev.onHide(); } catch (_) { /* a pane's own fault */ } }
            curPane = id;
            store(PANE_KEY, id);
            Object.keys(paneEls).forEach(function (k) { paneEls[k].hidden = k !== id; });
            renderPaneStrip();
            syncOpenTab();
            doc.getElementById('helpDrawerBack').style.visibility = (id === 'manual' && drawerHistory.length) ? 'visible' : 'hidden';
            if (typeof p.onShow === 'function') { try { p.onShow({ location: whereAmI() }); } catch (_) { /* a pane's own fault */ } }
            return true;
        }
        // FX4 — the button, its line and the click all read windowOpenBehind():
        // switched off (greyed, the panel-wide .action-btn:disabled rule) and the
        // line shown while a window is open behind the drawer; both follow the
        // window live, so closing the window beside a desktop drawer turns the
        // button back on without reopening the drawer.
        var openTabBtn = doc.getElementById('helpDrawerOpenTab');
        var openTabNote = doc.getElementById('helpDrawerOpenTabNote');
        function syncOpenTab() {
            var onManual = curPane === 'manual';
            var blocked = windowOpenBehind(doc);
            // Write only what CHANGES: the observer below fires on every mutation in
            // the page while the drawer is open (an answer arriving in the Ask pane,
            // too), and a same-value write is still a mutation — the Ask pane's guard
            // (run41-pane) proves nothing outside the pane is touched while it answers.
            var display = onManual ? '' : 'none';
            var title = blocked ? OPEN_TAB_BLOCKED : '';
            var noteHidden = !(onManual && blocked);
            if (openTabBtn.style.display !== display) openTabBtn.style.display = display;
            if (openTabBtn.disabled !== blocked) openTabBtn.disabled = blocked;
            if (openTabBtn.title !== title) openTabBtn.title = title;
            if (openTabNote.hidden !== noteHidden) openTabNote.hidden = noteHidden;
        }
        // Watches the windows only while the drawer is open (connected in
        // openDrawer, disconnected in closeDrawer). syncOpenTab writes `style`,
        // `disabled`, `title` and `hidden`, never `class`, and only on a change —
        // so it cannot re-trigger itself.
        var openTabWatch = new win.MutationObserver(syncOpenTab);
        registerPane({
            id: 'manual', label: 'Manual',
            mount: function () { /* rendered on demand by renderDrawerSection */ },
        });
        function renderDrawerSection(id, remember) {
            return ensureManual().then(function () {
                return ensureAccount();
            }).then(function () {
                var r = resolveId(id) || resolveId('topic.start');
                if (remember && drawerSection && drawerSection !== (r.anchor || r.section)) drawerHistory.push(drawerSection);
                drawerSection = r.anchor || r.section;
                var el = paneEls.manual;
                el.innerHTML = renderSection(manual.sections[r.section], { manual: manual, account: account, mode: 'drawer', anchorPrefix: 'helpd-' });
                var target = r.anchor ? doc.getElementById('helpd-' + r.anchor) : null;
                var body = doc.getElementById('helpDrawerBody');
                if (target) target.scrollIntoView({ block: 'start' }); else body.scrollTop = 0;
                doc.getElementById('helpDrawerBack').style.visibility = drawerHistory.length ? 'visible' : 'hidden';
            });
        }
        function openDrawer(id, opts) {
            if (roleDenied()) return false;
            var o = opts || {};
            // Run 41 delta A (owner Q1): the `?` circle (no id) lands on Ask the
            // first time that pane is registered; after that, on the pane the
            // reader last chose. A caller that NAMES a manual section or scenario
            // (openDrawer(id) with no pane) is asking for that page, so it opens
            // the Manual — never an Ask pane that would hide the page it named.
            var pane = o.pane || (id ? 'manual' : (read(PANE_KEY) || (panes.some(function (p) { return p.id === 'ask'; }) ? 'ask' : 'manual')));
            if (!panes.some(function (p) { return p.id === pane; })) pane = 'manual';
            drawerHistory = [];
            drawerSection = null;
            drawer.hidden = false;
            doc.body.classList.add('help-drawer-open');
            syncLift();
            openTabWatch.disconnect();
            openTabWatch.observe(doc.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
            showPane(pane);
            if (pane === 'manual') renderDrawerSection(id || whereAmI().section, false);
            var close = doc.getElementById('helpDrawerClose');
            try { close.focus({ preventScroll: true }); } catch (_) { /* old engine */ }
            return true;
        }
        function closeDrawer() {
            if (drawer.hidden) return;
            var p = panes.filter(function (x) { return x.id === curPane; })[0];
            if (p && typeof p.onHide === 'function') { try { p.onHide(); } catch (_) { /* a pane's own fault */ } }
            drawer.hidden = true;
            openTabWatch.disconnect();
            doc.body.classList.remove('help-drawer-open');
            try { fab.focus({ preventScroll: true }); } catch (_) { /* old engine */ }
        }
        drawer.addEventListener('click', function (e) {
            var shot = e.target.closest && e.target.closest('[data-help-shot]');
            if (shot) { e.preventDefault(); openLightbox(shot.getAttribute('data-help-shot'), shot.querySelector('img')); return; }
            var ref = e.target.closest && e.target.closest('a[data-help-ref]');
            if (ref && paneEls.manual.contains(ref)) { e.preventDefault(); renderDrawerSection(ref.getAttribute('data-help-ref'), true); }
        });
        doc.getElementById('helpDrawerClose').addEventListener('click', closeDrawer);
        doc.getElementById('helpDrawerBack').addEventListener('click', function () {
            if (!drawerHistory.length) return;
            var id = drawerHistory.pop();
            drawerSection = null;
            renderDrawerSection(id, false);
        });
        openTabBtn.addEventListener('click', function () {
            // A window behind the drawer: the Help tab would open UNDER it. The
            // button is already switched off; this is the same rule for any other
            // way a click could arrive (a script, an engine that ignores disabled).
            if (windowOpenBehind(doc)) { syncOpenTab(); return; }
            var id = drawerSection;
            closeDrawer();
            userInput = true;
            activate(id);
        });
        fab.addEventListener('click', function () {
            if (!drawer.hidden) { closeDrawer(); return; }
            // No id: the circle is not naming a page (delta A) — a Manual opened
            // from here still renders where the reader is (openDrawer's fallback).
            openDrawer(null);
        });

        // While the document overlay is open, lift the circle + drawer above it
        // (2900) so "where am I" still answers there — still below the toasts.
        function syncLift() {
            var lifted = !!doc.getElementById('docviewOverlay');
            fab.classList.toggle('help-lifted', lifted);
            drawer.classList.toggle('help-lifted', lifted);
            lightbox.classList.toggle('help-lifted', lifted);
        }
        new win.MutationObserver(syncLift).observe(doc.body, { childList: true });

        // ── lightbox ──
        function openLightbox(file, img) {
            var big = doc.getElementById('helpLightboxImg');
            big.src = '/help/shots/' + encodeURIComponent(file);
            big.alt = img ? img.alt : '';
            lightbox.hidden = false;
            syncLift();
            try { doc.getElementById('helpLightboxClose').focus({ preventScroll: true }); } catch (_) { /* old engine */ }
        }
        function closeLightbox() { lightbox.hidden = true; }
        lightbox.addEventListener('click', closeLightbox);

        // Capture phase ON THE WINDOW: while the lightbox or the drawer is open,
        // Escape closes THAT and nothing else — admin.js's bubble-phase ladder
        // must not also peel a modal underneath (amendment A1; Run 16's "Escape
        // closed the wrong window"). The window, not the document: docview.js
        // already holds a document capture listener (it loads first), and a
        // window capture listener runs before every document listener — measured:
        // on the document, Escape over a docview closed the document AND the drawer.
        win.addEventListener('keydown', function (e) {
            if (e.key !== 'Escape') return;
            if (!lightbox.hidden) { e.stopImmediatePropagation(); e.preventDefault(); closeLightbox(); return; }
            if (!drawer.hidden) { e.stopImmediatePropagation(); e.preventDefault(); closeDrawer(); }
        }, true);

        // Start fetching the manual once the panel has settled, so `loaded`
        // resolves without anyone having to open Help first.
        setTimeout(function () { ensureManual().catch(function () { /* retried on demand */ }); }, 1500);

        // ── window.JamHelp — the contract (planning/run40-contract.md §5) ──
        var api = {
            whereAmI: whereAmI,
            open: function (id) { if (!manual || !resolveId(id)) return false; userInput = true; return activate(id); },
            openDrawer: function (id, opts) { if (!manual || (id && !resolveId(id))) return false; return openDrawer(id, opts); },
            closeDrawer: closeDrawer,
            search: function (q) { return manual ? search(index, q) : []; },
            sections: function () {
                if (!manual) return [];
                return manual.order.map(function (id) { var s = manual.sections[id]; return { id: id, kind: s.kind, view: s.view || null, title: s.title, areas: s.areas, fullAccess: !!s.fullAccess }; });
            },
            areasOf: function (id) {
                if (!manual) return null;
                var r = resolveId(id);
                if (!r) return null;
                if (r.anchor) { var s = manual.sections[r.section].scenarios.filter(function (x) { return x.id === r.anchor; })[0]; return s ? s.areas : null; }
                return manual.sections[r.section].areas;
            },
            canAccess: function (cnf, fullAccess, acct) { return canAccess(cnf, acct || account, fullAccess); },
            account: function () { return ensureAccount(); },
            registerPane: registerPane,
            activePane: function () { return drawer.hidden ? null : curPane; },
            isOpen: function () { return active; },
            core: core,
        };
        Object.defineProperty(api, 'loaded', { enumerable: true, get: function () { return ensureManual().then(function () {}); } });
        win.JamHelp = api;
    };

    return core;
});
