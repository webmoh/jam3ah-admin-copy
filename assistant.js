/* ═══════════════════════════════════════════════════════════════════════════
   assistant.js — the in-panel assistant's ASK PANE (Run 41, plan
   planning/plan-run41.md + reviewer amendments A1–A9, as-built contract
   planning/run41-contract.md). Loaded by admin.html after help.js.

   THE OWNER'S DECISIONS (planning/plan-guide-assistant-program.md §2 and
   planning/run37-program-decisions.md item 8):
     G1  it GUIDES ONLY. It explains where to click and may point at one control
         ("Show me" — a 4-second outline). It never presses, submits or changes
         anything: this file contains no call that activates a panel control, and
         student-app/tests/run41-pane.test.js pins that with a poison.
     G2  it may read what is on the employee's screen, bounded by that employee's
         own permissions. The bound is the SERVER's stripping (A2): the capture
         below is only `innerText` of the top-most window, IBANs redacted before
         it leaves the browser.
     J3  English and Arabic. The panel's chrome stays English (D-A1); a reply's
         direction is decided by the renderer and every bold label or code span
         is an isolate, so an English control name cannot flip an Arabic sentence
         (Run 22 A1: isolation is a property of the FORMATTER).

   ONE PANE, TWO RUNTIMES (the help.js pattern). The factory returns a PURE CORE —
   the reply renderer, the selector grammar, the target validator, the redaction
   and the direction rule — exported under Node for the guard; in a browser the
   same core mounts itself as the drawer's `ask` pane through
   JamHelp.registerPane (planning/run40-contract.md §10). ZERO admin.js edits.

   WHAT THIS FILE WRITES, and nothing else:
     • the pane container help.js hands to mount(), through ONE function
       (paint), which refuses any element outside that container;
     • the class `assistant-highlight` on the one control "Show me" points at,
       removed after four seconds;
     • `assistant.thread.v1` in localStorage (the conversation to reopen).
   Every string a person or the model wrote reaches the page through esc().
   The renderer emits NO link element at all (A6): a manual citation is a
   button that opens the Manual pane; a URL in a reply stays text.
   ═══════════════════════════════════════════════════════════════════════════ */
(function (root, factory) {
    'use strict';
    var core = factory();
    if (typeof module !== 'undefined' && module.exports) { module.exports = core; return; }
    if (typeof window !== 'undefined' && typeof document !== 'undefined') core._mount(window, document);
})(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    // ════════════════════════ THE PURE CORE ════════════════════════

    // The server's own vocabulary (assistant.js at the repo root) — a record the
    // server would refuse is never sent, so a stale attribute cannot 400 a question.
    var RECORD_KINDS = ['appointment', 'customer', 'teacher', 'request', 'student', 'hr_application'];
    var ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
    // A2, the SAME rule the server repeats (assistant.js redactIbans — pinned equal
    // by fx-panel.test.js): solid, OR the printed groups of four a person types
    // (KW81 CBKU 0000 …), a grouped match counting only at 15–34 letters/digits.
    var IBAN_RE = /\b[A-Z]{2}\d{2}(?:[A-Z0-9]{11,30}|(?: [A-Z0-9]{4}){2,7}(?: [A-Z0-9]{1,4})?)\b/g;
    var SCREEN_MAX = 8000, SCREEN_HEAD = 6000, SCREEN_TAIL = 2000;
    var TRIM_MARK = '\n[… trimmed …]\n';
    // Views whose text is never captured: the Help tab (the manual itself) and,
    // Run 53, Class reviews (class transcripts — Manager ruling).
    var NO_CAPTURE = ['view-help', 'view-classreviews'];
    // F2: the footer under the box says what THIS screen shares — decided by the
    // same rule as the capture (screenEl(), in the mount below).
    var SHARE_ON = 'What’s on your screen is shared with the assistant when you ask.';
    var SHARE_OFF = 'This screen is not shared with the assistant — only your question and which tab you are on.';
    function shareNote(captured) { return captured ? SHARE_ON : SHARE_OFF; }
    var QUESTION_MAX = 2000;
    var HIGHLIGHT_MS = 4000;

    function esc(text) {
        if (text == null) return '';
        return String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    }

    // ── A2: bank identifiers never leave the browser ──
    // `exact` = the IBANs the panel itself rendered on the captured surface (its
    // `.iban-value` spans), replaced verbatim whatever their spacing or case;
    // then the regex catches any other IBAN-shaped token.
    function redact(text, exact) {
        var s = String(text == null ? '' : text);
        (exact || []).forEach(function (v) {
            var x = String(v == null ? '' : v).trim();
            if (x.length >= 8) s = s.split(x).join('[IBAN]');
        });
        return s.replace(IBAN_RE, function (m) {
            var n = m.replace(/ /g, '').length;
            return n >= 15 && n <= 34 ? '[IBAN]' : m;
        });
    }
    // First 6,000 + a marker + last 2,000 — byte-for-byte the server's rule, so
    // the server's own re-trim of what we send changes nothing.
    function trimScreen(text) {
        var t = String(text == null ? '' : text);
        if (t.length <= SCREEN_MAX) return t;
        return t.slice(0, SCREEN_HEAD) + TRIM_MARK + t.slice(t.length - SCREEN_TAIL);
    }

    // ── The direction of a bubble ──
    // NOT the first strong character (what dir="auto" and unicode-bidi:plaintext
    // both use): an English answer that opens with a student's Arabic name, or an
    // Arabic answer that opens with "Aisha Al-Test", would come out the wrong way
    // round. The letters OUTSIDE bold labels, code and citations vote; those
    // spans are isolates and do not count. No letters at all → let the browser
    // decide (`auto`).
    var ARABIC_LETTER = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/g;
    var LATIN_LETTER = /[A-Za-z\u00C0-\u024F]/g;
    function textDir(text) {
        var s = String(text == null ? '' : text)
            .replace(/`[^`\n]*`/g, ' ')
            .replace(/\*\*[^*\n]*\*\*/g, ' ')
            .replace(/\[\[[^\]\n]*\]\]/g, ' ')
            .replace(/\{\{[^}\n]*\}\}/g, ' ');
        var ar = (s.match(ARABIC_LETTER) || []).length;
        var la = (s.match(LATIN_LETTER) || []).length;
        if (!ar && !la) return 'auto';
        return ar > la ? 'rtl' : 'ltr';
    }

    // ── Run 40's selector grammar, for the browser ──
    // scripts/help/selectors.js is THE grammar but is Node-only (it requires the
    // HTML parser). This is the same parse rule, answering only "is it in the
    // grammar?"; run41-pane.test.js runs both over every `sel` in the manual and
    // a hostile list and fails on any disagreement.
    var SEL_TAGS = ['a', 'button', 'input', 'select', 'textarea', 'label', 'tr', 'td', 'th', 'tbody', 'table',
        'div', 'span', 'p', 'li', 'ul', 'section', 'nav', 'aside', 'header', 'img', 'h2', 'h3', 'details', 'summary',
        'option', 'form', 'strong', 'canvas', 'iframe', 'video', 'audio'];
    var SEL_ATOM_RE = /(#[A-Za-z][\w-]*)|(\.[A-Za-z_][\w-]*)|(\[data-[a-z][a-z0-9-]*(?:="[^"\]]*")?\])/g;
    function selInGrammar(sel) {
        if (typeof sel !== 'string' || !sel.trim() || sel.length > 240) return false;
        if (/[>+~,*:()]/.test(sel.replace(/\[[^\]]*\]/g, ''))) return false;
        if (/\$\{|\{\{/.test(sel)) return false;
        var parts = sel.trim().split(/\s+/);
        for (var i = 0; i < parts.length; i++) {
            var rest = parts[i];
            var tm = /^([a-z][a-z0-9]*)/.exec(rest);
            var hasTag = false;
            if (tm) {
                if (SEL_TAGS.indexOf(tm[1]) < 0) return false;
                hasTag = true;
                rest = rest.slice(tm[1].length);
            }
            var consumed = '', atoms = 0, m;
            SEL_ATOM_RE.lastIndex = 0;
            while ((m = SEL_ATOM_RE.exec(rest)) !== null) { consumed += m[0]; atoms++; }
            if (consumed !== rest) return false;
            if (!hasTag && !atoms) return false;
        }
        return true;
    }

    // ── Which control does a {{sel:…}} point at? (A6 + the reachability lesson) ──
    // `env` is the page (or a test double): all(sel) → elements, visible(el),
    // inDrawer(el), hit(el) → 'ok' | 'blocked' | 'offscreen'. Exactly ONE visible
    // match, never inside the help drawer, and — when it is on screen — the thing
    // a press at its centre would reach. Off screen is not refused here: the press
    // scrolls it into view and checks again.
    function pickTarget(sel, env) {
        if (!selInGrammar(sel)) return { ok: false, why: 'grammar' };
        var all = env.all(sel) || [];
        var shown = all.filter(function (el) { return env.visible(el); });
        if (shown.length !== 1) return { ok: false, why: shown.length ? 'ambiguous' : 'absent' };
        var el = shown[0];
        if (env.inDrawer(el)) return { ok: false, why: 'drawer' };
        var h = env.hit(el);
        if (h === 'blocked') return { ok: false, why: 'covered' };
        return { ok: true, el: el, offscreen: h === 'offscreen' };
    }

    // ── The reply renderer — the ONE place model text becomes markup ──
    // Grammar (the system prompt's, planning/run41-contract.md §7.1): paragraphs,
    // `- ` / `* ` bullets, `1. ` steps, `**bold**`, `` `code` ``, `[[section-id]]`,
    // `{{sel:SELECTOR}}`; a `#` heading line becomes a bold paragraph. Everything
    // else is esc()'d text — no HTML and no link survives.
    // ctx.ref(id) → { title, noAccess } | null   (null → the id is shown as text)
    // ctx.selLabel(sel) → the manual's label for that control, or null
    //
    // Run 42 N3 (d) — A CHIP ONLY ON ITS OWN LINE. A {{sel:…}} is a "Show me"
    // chip only when it is ALONE on its line (the line's text, after its list
    // marker and any [[…]] citations, is exactly that one token). Anywhere else —
    // inside a sentence — it renders as the control's manual label in bold, or as
    // nothing when the manual gives no label: NEVER a button in the middle of a
    // sentence (the owner's "Show me All kinds"). This also re-renders answers
    // stored before Run 42; a stored answer whose every chip is alone on its line
    // renders byte-for-byte as before (A9). The server moves chips onto their own
    // line before an answer is stored (assistantcheck.js, sel_moved), so this is
    // the pane's half of one rule.
    var INLINE_RE = /`([^`\n]+)`|\[\[([A-Za-z0-9_.:-]{1,120})\]\]|\{\{sel:([^{}\n]{1,240})\}\}|\*\*([^*\n]+?)\*\*/g;
    var CHIP_ALONE_RE = /^\{\{sel:[^{}\n]{1,240}\}\}$/;
    function chipAlone(line) {
        return CHIP_ALONE_RE.test(String(line == null ? '' : line).replace(/\[\[[A-Za-z0-9_.:-]{1,120}\]\]/g, '').trim());
    }
    function renderInline(line, ctx) {
        var c = ctx || {};
        var s = String(line == null ? '' : line);
        var alone = chipAlone(s);
        var out = '';
        var last = 0;
        var m;
        INLINE_RE.lastIndex = 0;
        while ((m = INLINE_RE.exec(s)) !== null) {
            out += esc(s.slice(last, m.index));
            last = m.index + m[0].length;
            if (m[1] !== undefined) {
                out += '<code dir="auto">' + esc(m[1]) + '</code>';
            } else if (m[2] !== undefined) {
                var r = c.ref ? c.ref(m[2]) : null;
                if (!r) { out += esc(m[2]); continue; }
                out += '<button type="button" class="asst-ref" data-asst-ref="' + esc(m[2]) + '" dir="auto">' + esc(r.title)
                    + (r.noAccess ? ' <span class="asst-noaccess">not in your access</span>' : '') + '</button>';
            } else if (m[3] !== undefined) {
                out += alone ? showChip(m[3].trim(), c) : inlineLabel(m[3].trim(), c, s);
            } else {
                out += '<strong dir="auto">' + esc(m[4]) + '</strong>';
            }
        }
        return out + esc(s.slice(last));
    }
    // A token inside a sentence: the control's name as bold text (an isolate,
    // like every bold label), never a chip.
    // Run 42 F1: when the LINE already names the control ("Pick **All kinds**
    // {{sel:#acctKindFilter}} …"), the token renders as nothing — never the same
    // name twice. Same question as assistantcheck.js#namesLabel, asked of a line
    // the server never re-checked (an answer stored before the strict check).
    function inlineLabel(sel, ctx, line) {
        var label = ctx.selLabel ? ctx.selLabel(sel) : null;
        if (!label || lineNamesLabel(line, label)) return '';
        return '<strong dir="auto">' + esc(label) + '</strong>';
    }
    // The checker's name normalising (assistantcheck.js#norm), in the browser:
    // NFKC, straight quotes, lower case, spaces collapsed, leading symbols and
    // trailing punctuation stripped ("+ Add entry" ⇒ "add entry").
    function normName(s) {
        var t = String(s == null ? '' : s);
        if (t.normalize) t = t.normalize('NFKC');
        t = t.replace(/[\u2018\u2019\u201A\u201B\u2032`]/g, '\'').replace(/[\u201C\u201D\u201E\u201F\u2033]/g, '"');
        t = t.toLowerCase().replace(/\s+/g, ' ').trim();
        var u = t.replace(/^[^\p{L}\p{N}]+/u, '').replace(/[^\p{L}\p{N})\]]+$/u, '').trim();
        return u || t.replace(/\uFE0F/g, '');
    }
    function lineNamesLabel(line, label) {
        var bare = String(line == null ? '' : line).replace(/\{\{sel:[^{}\n]{1,240}\}\}/g, ' ')
            .replace(/\[\[[A-Za-z0-9_.:-]{1,120}\]\]/g, ' ').replace(/\*\*/g, '');
        var hay = ' ' + normName(bare) + ' ';
        var a = normName(label);
        var b = normName(a.replace(/\s*\([^()]*\)$/, ''));
        return [a, b].some(function (v) {
            if (!v) return false;
            var re = new RegExp('(^|[^\\p{L}\\p{N}])' + v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '($|[^\\p{L}\\p{N}])', 'u');
            return re.test(hay);
        });
    }
    function showChip(sel, ctx) {
        if (!selInGrammar(sel)) {
            return '<span class="asst-show is-off" aria-disabled="true">Not on this screen</span>';
        }
        var label = ctx.selLabel ? ctx.selLabel(sel) : null;
        return '<button type="button" class="asst-show" data-asst-sel="' + esc(sel) + '" aria-disabled="true">'
            + '<span class="asst-show-label">Show me</span>'
            + (label ? '<span class="asst-show-what" dir="auto">' + esc(label) + '</span>' : '')
            + '</button>';
    }
    function renderReply(text, ctx) {
        var lines = String(text == null ? '' : text).replace(/\r\n?/g, '\n').split('\n');
        var html = '';
        var block = null;          // { kind: 'p'|'ul'|'ol', items: [] }
        function close() {
            if (!block) return;
            if (block.kind === 'p') {
                html += '<p>' + block.items.map(function (l) { return renderInline(l, ctx); }).join('<br>') + '</p>';
            } else {
                var open = block.kind === 'ol' && block.start > 1 ? '<ol start="' + block.start + '">' : '<' + block.kind + '>';
                html += open + block.items.map(function (it) {
                    return '<li>' + it.map(function (l) { return renderInline(l, ctx); }).join('<br>') + '</li>';
                }).join('') + '</' + block.kind + '>';
            }
            block = null;
        }
        lines.forEach(function (raw) {
            var line = raw.replace(/\s+$/, '');
            if (!line.trim()) { close(); return; }
            var mb = /^\s*[-*•]\s+(.*)$/.exec(line);
            var mn = /^\s*(\d{1,3})[.)]\s+(.*)$/.exec(line);
            var mh = /^\s*#{1,6}\s+(.*)$/.exec(line);
            if (mb) {
                if (!block || block.kind !== 'ul') { close(); block = { kind: 'ul', items: [] }; }
                block.items.push([mb[1]]);
            } else if (mn) {
                if (!block || block.kind !== 'ol') { close(); block = { kind: 'ol', items: [], start: Math.min(999, parseInt(mn[1], 10) || 1) }; }
                block.items.push([mn[2]]);
            } else if (mh) {
                close();
                html += '<p class="asst-h"><strong dir="auto">' + esc(mh[1].replace(/\*\*/g, '')) + '</strong></p>';
            } else if (block && block.kind !== 'p' && /^\s+\S/.test(raw)) {
                block.items[block.items.length - 1].push(line.trim());   // an indented continuation of a step
            } else {
                if (!block || block.kind !== 'p') { close(); block = { kind: 'p', items: [] }; }
                block.items.push(line.trim());
            }
        });
        close();
        return html;
    }

    // ── "Looked up" chips — what was read on the employee's behalf ──
    var TOOL_LABELS = {
        search_customers: 'customers', customer_detail: 'customer', list_sessions: 'sessions', session_detail: 'session',
        list_teachers: 'teachers', teacher_detail: 'teacher', search_requests: 'requests', request_detail: 'request',
        list_payment_links: 'payment links', list_grants: 'grants', list_students: 'student accounts',
        list_hr_applications: 'HR applications', search_manual: 'manual search', read_section: 'manual', read_scenario: 'manual',
        // FX: Run 41 F1's two new server tools (a chip otherwise read "lookup · Name").
        // student-app/tests/fx-panel.test.js pins: every server tool name has a label here.
        student_detail: 'student account', hr_application_detail: 'HR application',
    };
    function toolLabel(name) { return Object.prototype.hasOwnProperty.call(TOOL_LABELS, name) ? TOOL_LABELS[name] : 'lookup'; }
    function renderTools(calls) {
        if (!Array.isArray(calls) || !calls.length) return '';
        var chips = calls.map(function (t) {
            var what = toolLabel(t && t.name);
            if (t && t.denied) {
                return '<span class="asst-tool is-denied" dir="auto">no access: ' + esc(t.area_label || t.area || what) + '</span>';
            }
            if (t && t.not_found) return '<span class="asst-tool is-miss">not found: ' + esc(what) + '</span>';
            if (!t || !t.ok) return '<span class="asst-tool is-miss">lookup failed: ' + esc(what) + '</span>';
            return '<span class="asst-tool">' + esc(what) + (t.summary ? ' · <bdi>' + esc(t.summary) + '</bdi>' : '') + '</span>';
        }).join('');
        return '<div class="asst-tools"><span class="asst-tools-label">Looked up</span>' + chips + '</div>';
    }

    // The honest line under an answer that did not end normally (contract §5.3).
    function answerNote(m) {
        if (!m) return '';
        if (m.status === 'failed') {
            var kind = String(m.error || '').split(':')[0].trim() || 'error';
            return 'The assistant could not answer this time (' + kind + '). Your question is saved in this conversation — send it again to retry.';
        }
        if (m.error === 'max_tokens') return 'The answer was cut off because it ran long. Ask for the part you need.';
        if (m.error === 'refusal') return 'The assistant could not answer that question.';
        if (m.error === 'empty') return 'No answer came back. Please ask again.';
        return '';
    }
    // ── Run 42 N3 — the amber note: what the panel's check could not verify ──
    // `checks` is the server's verdict (planning/run42-contract.md §6). Only its
    // `unresolved` list is shown; null (every answer stored before Run 42, and a
    // failed or refused one) or an empty list → nothing, so those messages render
    // exactly as before. English, the pane's own chrome (D-A1); every name is the
    // model's text — esc()'d and isolated in a <bdi>.
    function quoted(names) {
        return names.map(function (n) { return '“<bdi>' + esc(n) + '</bdi>”'; }).join(', ');
    }
    function checkNote(checks) {
        var list = checks && Array.isArray(checks.unresolved) ? checks.unresolved : [];
        if (!list.length) return '';
        var by = function (t) { return list.filter(function (i) { return i && i.type === t && typeof i.name === 'string' && i.name; }); };
        var lines = [];
        var unknown = by('unknown_name').map(function (i) { return i.name; });
        if (unknown.length) {
            lines.push('⚠ Not found in the manual: ' + quoted(unknown) + '. Check the screen before relying on '
                + (unknown.length > 1 ? 'them' : 'it') + '.');
        }
        var away = by('ungrounded').map(function (i) { return i.name; });
        if (away.length) {
            var one = away.length > 1 ? 'them' : 'it';
            lines.push('⚠ Not on this screen: ' + quoted(away) + '. Find ' + one + ' in the manual before relying on ' + one + '.');
        }
        var walls = by('no_access');
        if (walls.length) {
            lines.push('⚠ Needs access you do not have: ' + walls.map(function (i) {
                var areas = Array.isArray(i.areas) ? i.areas.filter(function (a) { return typeof a === 'string' && a; }) : [];
                return quoted([i.name]) + (areas.length ? ' (' + esc(areas.join(' or ')) + ')' : '');
            }).join(', ') + '.');
        }
        if (list.some(function (i) { return i && i.type === 'unread'; })) lines.push('⚠ These steps were not checked against the manual.');
        return lines.map(function (l) { return '<p class="asst-check-note" role="note">' + l + '</p>'; }).join('');
    }

    // ── One message, as markup (the pure half of the pane's msgHtml) ──
    function messageHtml(m, ctx) {
        if (m.role === 'user') {
            return '<div class="asst-msg asst-user"><div class="asst-bubble" dir="' + textDir(m.text) + '">' + esc(m.text) + '</div></div>';
        }
        var h = '<div class="asst-msg asst-bot">' + renderTools(m.tool_calls);
        if (m.text) h += '<div class="asst-bubble" dir="' + textDir(m.text) + '">' + renderReply(m.text, ctx) + '</div>';
        h += checkNote(m.checks);
        var note = answerNote(m);
        if (note) h += '<p class="asst-note" role="note">' + esc(note) + '</p>';
        return h + '</div>';
    }

    // FX (program fix round, item 11) — the SAME rule as the panel's Cost tab
    // (admin.js fmtAsstUsd, a twin pinned equal by student-app/tests/fx-panel.test.js):
    // this footer prints the account's own row of the "Assistant use by person"
    // table, so the two must agree to the digit. 2 dp from $1, 3 dp from 1 cent,
    // 4 dp below, $0.00 for zero; a non-number prints '' (the line hides).
    function fmtUsd(n) {
        if (typeof n !== 'number' || !isFinite(n)) return '';
        if (n === 0) return '$0.00';
        var a = Math.abs(n);
        return '$' + (a >= 1 ? n.toFixed(2) : a >= 0.01 ? n.toFixed(3) : n.toFixed(4));
    }

    var core = {
        RECORD_KINDS: RECORD_KINDS, ID_RE: ID_RE, QUESTION_MAX: QUESTION_MAX,
        esc: esc, redact: redact, trimScreen: trimScreen, textDir: textDir,
        selInGrammar: selInGrammar, pickTarget: pickTarget,
        renderInline: renderInline, renderReply: renderReply, renderTools: renderTools,
        answerNote: answerNote, fmtUsd: fmtUsd,
        // Run 42 N3
        chipAlone: chipAlone, checkNote: checkNote, messageHtml: messageHtml,
        // Run 42 F1 (the twin of assistantcheck.js#namesLabel — run42-assistant pins the two agree)
        lineNamesLabel: lineNamesLabel,
    };

    // ════════════════════════ THE BROWSER MOUNT ════════════════════════
    core._mount = function (win, doc) {
        var H = win.JamHelp;
        if (!H || typeof H.registerPane !== 'function') return;   // not the panel shell (or the print page)

        var THREAD_KEY = 'assistant.thread.v1';
        var rootEl = null;              // the pane container help.js gave us
        var E = {};                     // our own elements, by name
        var loading = null;             // the first GET /api/assistant/threads
        var configured = null;          // null = not known yet
        var threads = [];
        var current = null;             // the open conversation's id (null = a new one)
        var messages = [];              // the open conversation, oldest first
        var spend = null;
        var busy = false;
        var account = null;
        var manualReady = false;
        var selLabels = null;
        var lit = null;                 // the control "Show me" is outlining
        var litTimer = null;

        function store(k, v) { try { if (v == null) win.localStorage.removeItem(k); else win.localStorage.setItem(k, v); } catch (_) { /* private mode */ } }
        function read(k) { try { return win.localStorage.getItem(k); } catch (_) { return null; } }

        // THE one HTML writer. It refuses any element outside our own pane.
        function paint(el, html) {
            if (!rootEl || !el || !(el === rootEl || rootEl.contains(el))) return false;
            el.innerHTML = html;
            return true;
        }
        function append(list, html) {
            var holder = doc.createElement('div');
            list.appendChild(holder);
            paint(holder, html);
            while (holder.firstChild) list.insertBefore(holder.firstChild, holder);
            list.removeChild(holder);
        }

        // ── the manual, read through Run 40's own surface ──
        function manualObj() { return manualReady ? win.JamHelpManual : null; }
        function refInfo(id) {
            var m = manualObj();
            if (!m || !H.core || typeof H.core.refTarget !== 'function') return null;
            var t = H.core.refTarget(id, m);
            if (!t) return null;
            var fa = false;
            var sec = m.sections[t.section];
            if (t.scenario) {
                var scn = (sec.scenarios || []).filter(function (x) { return x.id === t.scenario; })[0];
                fa = !!(scn && scn.fullAccess);
            } else fa = !!(sec && sec.fullAccess);
            var cnf = H.areasOf(id);
            // The Help tab's own evaluator (Run 41 A9) — never a copy.
            var noAccess = !!(account && cnf && !H.canAccess(cnf, fa, account));
            return { title: t.title, noAccess: noAccess };
        }
        function selLabel(sel) {
            var m = manualObj();
            if (!m) return null;
            if (!selLabels) {
                selLabels = {};
                (m.order || []).forEach(function (id) {
                    ((m.sections[id] && m.sections[id].controls) || []).forEach(function (c) {
                        if (c && c.sel && c.label && !Object.prototype.hasOwnProperty.call(selLabels, c.sel)) selLabels[c.sel] = c.label;
                    });
                });
            }
            return Object.prototype.hasOwnProperty.call(selLabels, sel) ? selLabels[sel] : null;
        }
        var renderCtx = { ref: refInfo, selLabel: selLabel };

        // ── where the employee is ──
        function sectionTitles() {
            var map = {};
            (H.sections() || []).forEach(function (s) { map[s.id] = s.title; });
            return map;
        }
        function topModal() {
            var open = doc.querySelectorAll('.modal-overlay.active');
            return open.length ? open[open.length - 1] : null;   // A8: the LAST in DOM order is the top-most
        }
        // The manual's own titles when it is loaded; until then (it arrives ~1.5 s
        // after boot) the screen's own words, so the card is never blank or wrong.
        function placeLabel(loc) {
            var t = sectionTitles();
            var base = null;
            if (loc.view === 'help') base = 'Help';
            else if (loc.view) {
                if (loc.subtab && t['sub.' + loc.view + '.' + loc.subtab]) base = t['sub.' + loc.view + '.' + loc.subtab];
                else {
                    var vt = doc.getElementById('viewTitle');
                    base = t['tab.' + loc.view] || (vt ? vt.textContent.trim() : loc.view);
                    var sb = loc.subtab && doc.querySelector('.view.active .subtabs .subtab-btn.active');
                    if (sb && sb.textContent.trim()) base += ' → ' + sb.textContent.trim();
                }
            }
            var win2 = null;
            if (loc.modal) {
                if (t['modal.' + loc.modal]) win2 = t['modal.' + loc.modal];
                else if (loc.modal === 'docviewOverlay') win2 = 'The document viewer';
                else {
                    var mEl = doc.getElementById(loc.modal);
                    var title = mEl && mEl.querySelector('.modal-title');
                    win2 = title ? title.textContent.trim() : null;
                }
            }
            return [base, win2].filter(Boolean).join(' → ') || 'the panel';
        }
        function refreshWhere() {
            if (!E.place) return;
            E.place.textContent = placeLabel(H.whereAmI());
            if (E.share) E.share.textContent = shareNote(!!screenEl());
        }

        // ── the capture (G2 / A2 / A8) ──
        // The element whose text a question carries, or null when this screen is
        // not shared. Run 53 (Manager ruling): the Class reviews tab shows class
        // transcripts — they never leave the browser for an assistant thread. The
        // server drops them too (assistant.js normaliseContext), for a pane that
        // forgot this. ONE rule for the capture and for the footer's line (F2).
        function screenEl() {
            var top = topModal();
            var el = top ? (top.querySelector('.modal-content') || top) : doc.querySelector('.view.active');
            return el && NO_CAPTURE.indexOf(el.id) < 0 ? el : null;
        }
        function captureContext() {
            var loc = H.whereAmI();
            var top = topModal();
            var record = null;
            if (top) {
                var k = top.getAttribute('data-record-kind');
                var id = top.getAttribute('data-record-id');
                if (RECORD_KINDS.indexOf(k) >= 0 && ID_RE.test(id || '')) record = { kind: k, id: id };
            }
            var el = screenEl();
            var text = '';
            if (el) {
                var exact = Array.prototype.map.call(el.querySelectorAll('.iban-value'), function (n) { return n.textContent; });
                // innerText, never textContent: it leaves out what CSS hides
                // (display:none money blocks, closed windows). Absent → nothing.
                var raw = typeof el.innerText === 'string' ? el.innerText : '';
                text = trimScreen(redact(raw, exact));
            }
            return {
                location: { view: loc.view, subtab: loc.subtab, modal: loc.modal, section: loc.section },
                record: record,
                text: text,
            };
        }

        // ── "Show me" (G1: outline only, never a press) ──
        function domEnv() {
            var drawer = doc.getElementById('helpDrawer');
            var fab = doc.getElementById('helpHereBtn');
            var toasts = doc.getElementById('toastHost');
            function skip(n) { return !!((drawer && drawer.contains(n)) || n === fab || (toasts && toasts.contains(n))); }
            return {
                all: function (sel) { try { return Array.prototype.slice.call(doc.querySelectorAll(sel)); } catch (_) { return []; } },
                visible: function (el) {
                    if (!el.getClientRects().length) return false;
                    var r = el.getBoundingClientRect();
                    if (r.width <= 0 || r.height <= 0) return false;
                    var cs = win.getComputedStyle(el);
                    return cs.visibility === 'visible' && cs.display !== 'none';
                },
                inDrawer: function (el) { return !!(drawer && drawer.contains(el)); },
                hit: function (el) {
                    var r = el.getBoundingClientRect();
                    var cx = r.left + r.width / 2;
                    var cy = r.top + r.height / 2;
                    if (cx < 0 || cy < 0 || cx >= win.innerWidth || cy >= win.innerHeight) return 'offscreen';
                    var stack = doc.elementsFromPoint ? doc.elementsFromPoint(cx, cy) : [];
                    for (var i = 0; i < stack.length; i++) {
                        if (skip(stack[i])) continue;
                        return (stack[i] === el || el.contains(stack[i])) ? 'ok' : 'blocked';
                    }
                    return 'blocked';
                },
            };
        }
        function setChip(btn, live) {
            btn.setAttribute('aria-disabled', live ? 'false' : 'true');
            btn.classList.toggle('is-off', !live);
            btn.title = live ? 'Point at this control on your screen' : 'That control is not on your screen right now';
            var lab = btn.querySelector('.asst-show-label');
            if (lab) lab.textContent = live ? 'Show me' : 'Not on this screen';
        }
        function revalidate() {
            if (!rootEl || rootEl.hidden) return;
            var env = domEnv();
            Array.prototype.forEach.call(rootEl.querySelectorAll('.asst-show[data-asst-sel]'), function (btn) {
                setChip(btn, pickTarget(btn.getAttribute('data-asst-sel'), env).ok);
            });
        }
        function overlaps(a, b) { return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top; }
        function showMe(btn) {
            var env = domEnv();
            var t = pickTarget(btn.getAttribute('data-asst-sel'), env);
            if (!t.ok) { setChip(btn, false); say('That control is not on your screen right now — open the screen it is on, then press Show me again.'); return; }
            var el = t.el;
            el.scrollIntoView({ block: 'center', inline: 'nearest' });
            if (env.hit(el) !== 'ok') { setChip(btn, false); say('That control is covered on your screen right now.'); return; }
            // The drawer covers the whole screen on a phone, and the right-hand
            // side on a desktop: step aside when it would hide the control. The
            // conversation and the draft stay; the ? circle brings them back.
            var drawer = doc.getElementById('helpDrawer');
            if (drawer && !drawer.hidden && (win.innerWidth <= 900 || overlaps(el.getBoundingClientRect(), drawer.getBoundingClientRect()))) H.closeDrawer();
            if (lit && lit !== el) lit.classList.remove('assistant-highlight');
            if (litTimer) win.clearTimeout(litTimer);
            lit = el;
            el.classList.add('assistant-highlight');
            litTimer = win.setTimeout(function () { el.classList.remove('assistant-highlight'); if (lit === el) lit = null; litTimer = null; }, HIGHLIGHT_MS);
        }

        // ── rendering ──
        function msgHtml(m) { return messageHtml(m, renderCtx); }
        var EMPTY_HTML = '<div class="asst-empty"><p>Ask how to do something on this screen, or about a record you can open.</p>'
            + '<p>Answers come from the panel’s manual and from the records your own account can see. The assistant explains and can point at a control; it never changes anything.</p></div>';
        function renderMessages() {
            // Not connected: no invitation to ask — the line under it says why.
            paint(E.msgs, messages.length ? messages.map(msgHtml).join('') : (configured === false ? '' : EMPTY_HTML));
            revalidate();
            E.msgs.scrollTop = E.msgs.scrollHeight;
        }
        // A thread's last-activity label, in KUWAIT time (Run 68): today → its
        // time, otherwise its day. "Today" is the Kuwait day, never the browser's.
        function whenLabel(iso) {
            var d = new Date(iso);
            if (isNaN(d.getTime())) return '';
            var KW = win.KwTime;
            if (KW.ymd(d) === KW.todayYmd()) return KW.fmt(d, { hour: '2-digit', minute: '2-digit' });
            return KW.fmt(d, { day: 'numeric', month: 'short' });
        }
        function renderThreads() {
            E.threadsToggle.textContent = 'Conversations (' + threads.length + ')';
            paint(E.threadList, threads.length
                ? '<ul class="asst-thread-list">' + threads.map(function (t) {
                    return '<li class="asst-thread-item' + (t.id === current ? ' is-current' : '') + '">'
                        + '<button type="button" class="asst-thread" data-asst-thread="' + esc(t.id) + '"><span class="asst-thread-title" dir="auto">' + esc(t.title || 'Conversation') + '</span>'
                        + '<span class="asst-thread-when">' + esc(whenLabel(t.updated_at)) + '</span></button>'
                        + '<button type="button" class="asst-archive" data-asst-archive="' + esc(t.id) + '" aria-label="Archive this conversation">Archive</button></li>';
                }).join('') + '</ul>'
                : '<p class="asst-thread-none">No conversations yet.</p>');
        }
        function renderChrome() {
            var off = configured === false;
            E.off.hidden = !off;
            E.composer.hidden = off;
            E.share.hidden = off;
            E.send.disabled = busy;
            E.newThread.disabled = busy;
            E.spend.textContent = typeof spend === 'number' ? 'Your assistant use this month: ' + fmtUsd(spend) : '';
        }
        function say(text) { E.status.textContent = text || ''; }

        // ── talking to the server ──
        function api(method, path, body) {
            var opts = { method: method, credentials: 'same-origin', headers: { Accept: 'application/json' } };
            if (body !== undefined) { opts.headers['Content-Type'] = 'application/json'; opts.body = JSON.stringify(body); }
            return win.fetch(path, opts).then(function (r) {
                return r.json().catch(function () { return {}; }).then(function (j) { return { status: r.status, body: j || {} }; });
            });
        }
        function load() {
            if (loading) return loading;
            loading = Promise.all([
                api('GET', '/api/assistant/threads'),
                H.loaded.then(function () { manualReady = true; }, function () { /* the manual is optional for the chat */ }),
                Promise.resolve(H.account()).then(function (a) { account = a || null; }, function () { /* no marks */ }),
            ]).then(function (res) {
                var r = res[0];
                if (r.status === 401) { loading = null; say('You have been signed out. Reload the page to sign in again.'); return; }
                if (r.status !== 200) { loading = null; say('Your conversations could not be loaded. Close and reopen this pane to try again.'); return; }
                configured = r.body.configured !== false;
                threads = Array.isArray(r.body.threads) ? r.body.threads : [];
                spend = typeof r.body.spend_month_usd === 'number' ? r.body.spend_month_usd : null;
                renderThreads();
                renderChrome();
                refreshWhere();
                var last = read(THREAD_KEY);
                if (last && threads.some(function (t) { return t.id === last; })) return openThread(last);
                renderMessages();
            }, function () {
                loading = null;
                say('Your conversations could not be loaded — check the connection, then close and reopen this pane.');
            });
            return loading;
        }
        function openThread(id) {
            if (busy) return Promise.resolve();
            return api('GET', '/api/assistant/threads/' + encodeURIComponent(id)).then(function (r) {
                if (r.status !== 200) {
                    threads = threads.filter(function (t) { return t.id !== id; });
                    if (current === id) current = null;
                    store(THREAD_KEY, null);
                    messages = [];
                    renderThreads();
                    renderMessages();
                    say('That conversation is no longer available.');
                    return;
                }
                current = r.body.id;
                store(THREAD_KEY, current);
                messages = Array.isArray(r.body.messages) ? r.body.messages : [];
                say('');
                renderThreads();
                renderMessages();
            }, function () { say('That conversation could not be loaded — check the connection.'); });
        }
        function newConversation() {
            if (busy) return;
            current = null;
            messages = [];
            store(THREAD_KEY, null);
            say('');
            renderThreads();
            renderMessages();
            try { E.input.focus({ preventScroll: true }); } catch (_) { /* old engine */ }
        }
        var archiveArmed = null;
        function archive(id, btn) {
            if (busy) return;
            if (archiveArmed !== id) {
                archiveArmed = id;
                btn.textContent = 'Archive?';
                win.setTimeout(function () { if (archiveArmed === id) { archiveArmed = null; if (btn.isConnected) btn.textContent = 'Archive'; } }, 4000);
                return;
            }
            archiveArmed = null;
            api('POST', '/api/assistant/threads/' + encodeURIComponent(id) + '/archive', {}).then(function (r) {
                if (r.status !== 200 && r.status !== 404) { say('The conversation could not be archived. Try again.'); return; }
                threads = threads.filter(function (t) { return t.id !== id; });
                if (current === id) { current = null; messages = []; store(THREAD_KEY, null); renderMessages(); }
                renderThreads();
                say('');
            }, function () { say('The conversation could not be archived — check the connection.'); });
        }
        function upsertThread(id, title) {
            var prev = threads.filter(function (t) { return t.id === id; })[0];
            threads = threads.filter(function (t) { return t.id !== id; });
            threads.unshift({ id: id, title: title || (prev && prev.title) || '', updated_at: new Date().toISOString(), message_count: ((prev && prev.message_count) || 0) + 2 });
            threads = threads.slice(0, 10);
        }

        function ask() {
            if (busy || configured === false) return;
            var q = redact(E.input.value).trim();
            if (!q) { say('Type a question first.'); return; }
            if (q.length > QUESTION_MAX) { say('A question can be at most ' + QUESTION_MAX + ' characters.'); return; }
            var draft = E.input.value;
            var context = captureContext();
            busy = true;
            say('');
            E.input.value = '';
            autosize();
            renderChrome();
            if (!messages.length) paint(E.msgs, '');
            var mine = { role: 'user', text: q };
            append(E.msgs, msgHtml(mine));
            append(E.msgs, '<div class="asst-typing" aria-label="The assistant is answering"><span></span><span></span><span></span></div>');
            E.msgs.scrollTop = E.msgs.scrollHeight;
            var askedIn = current;
            var send = function (ctx) {
                var body = { question: q, context: ctx };
                if (askedIn) body.thread_id = askedIn;
                return api('POST', '/api/assistant/ask', body);
            };
            send(context).then(function (r) {
                // The server refused the record attribute (a stale or foreign id):
                // ask again without it rather than lose the question (contract §5.3).
                if (r.status === 400 && r.body && r.body.field === 'context.record') {
                    context.record = null;
                    return send(context);
                }
                return r;
            }).then(function (r) {
                busy = false;
                var ok = r.status === 200 || (r.status === 502 && r.body && r.body.thread_id);
                if (ok) {
                    current = r.body.thread_id;
                    store(THREAD_KEY, current);
                    messages.push(mine);
                    if (r.body.message) messages.push(r.body.message);
                    if (typeof r.body.spend_month_usd === 'number') spend = r.body.spend_month_usd;
                    upsertThread(current, r.body.title);
                    renderThreads();
                    renderChrome();
                    renderMessages();
                    return;
                }
                // Nothing was stored: give the question back.
                E.input.value = draft;
                autosize();
                renderChrome();
                renderMessages();
                var b = r.body || {};
                if (r.status === 409 && b.code === 'not_configured') { configured = false; renderChrome(); renderMessages(); return; }
                if (r.status === 409 && b.code === 'busy') { say('Your previous question is still being answered — send this one when it is done.'); return; }
                if (r.status === 404) {
                    threads = threads.filter(function (t) { return t.id !== askedIn; });
                    current = null; messages = []; store(THREAD_KEY, null);
                    renderThreads(); renderMessages();
                    say('That conversation is no longer available — your question is still in the box; press Send to start a new one.');
                    return;
                }
                if (r.status === 401) { say('You have been signed out. Reload the page to sign in again — your question is still in the box.'); return; }
                if (r.status === 400 && b.error) { say(String(b.error)); return; }
                say('The assistant could not be reached. Your question is still in the box — send it again.');
            }, function () {
                busy = false;
                E.input.value = draft;
                autosize();
                renderChrome();
                renderMessages();
                say('The server could not be reached — check the connection. Your question is still in the box.');
            });
        }
        function autosize() {
            E.input.style.height = 'auto';
            E.input.style.height = Math.min(E.input.scrollHeight + 2, 150) + 'px';
        }

        // ── the pane ──
        function mount(el) {
            rootEl = el;
            el.classList.add('asst-pane');
            paint(el, ''
                + '<div class="asst">'
                + '<section class="asst-where" aria-label="Where you are">'
                + '<p class="asst-where-line"><span class="asst-where-label">You’re on</span> <strong class="asst-where-place" id="asstWherePlace" dir="auto">this screen</strong></p>'
                + '<button type="button" class="asst-link-btn" id="asstOpenManual">Open in manual</button>'
                + '</section>'
                + '<div class="asst-threadbar">'
                + '<button type="button" class="asst-tb-btn" id="asstThreadsToggle" aria-expanded="false" aria-controls="asstThreadList">Conversations</button>'
                + '<button type="button" class="asst-tb-btn" id="asstNewThread">+ New conversation</button>'
                + '</div>'
                + '<div class="asst-threads" id="asstThreadList" hidden></div>'
                + '<div class="asst-msgs" id="asstMessages" role="log" aria-live="polite" aria-label="Conversation with the assistant"></div>'
                + '<p class="asst-status" id="asstStatus" role="status"></p>'
                + '<p class="asst-off" id="asstOff" hidden>The assistant is not connected on this server.</p>'
                + '<div class="asst-composer" id="asstComposer">'
                + '<textarea class="asst-input" id="asstInput" rows="1" dir="auto" maxlength="' + QUESTION_MAX + '" placeholder="Ask how to do something here…" aria-label="Ask the assistant a question"></textarea>'
                + '<button type="button" class="asst-send" id="asstSend">Send</button>'
                + '</div>'
                + '<footer class="asst-foot"><p id="asstShareNote">' + esc(SHARE_ON) + '</p><p id="asstSpend"></p></footer>'
                + '</div>');
            E.place = el.querySelector('#asstWherePlace');
            E.openManual = el.querySelector('#asstOpenManual');
            E.threadsToggle = el.querySelector('#asstThreadsToggle');
            E.newThread = el.querySelector('#asstNewThread');
            E.threadList = el.querySelector('#asstThreadList');
            E.msgs = el.querySelector('#asstMessages');
            E.status = el.querySelector('#asstStatus');
            E.off = el.querySelector('#asstOff');
            E.composer = el.querySelector('#asstComposer');
            E.input = el.querySelector('#asstInput');
            E.send = el.querySelector('#asstSend');
            E.spend = el.querySelector('#asstSpend');
            E.share = el.querySelector('#asstShareNote');

            E.openManual.addEventListener('click', function () {
                H.loaded.then(function () { H.openDrawer(H.whereAmI().section, { pane: 'manual' }); }, function () { say('The manual could not be loaded.'); });
            });
            E.threadsToggle.addEventListener('click', function () {
                var open = E.threadList.hidden;
                E.threadList.hidden = !open;
                E.threadsToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
            });
            E.newThread.addEventListener('click', newConversation);
            E.threadList.addEventListener('click', function (e) {
                var a = e.target.closest && e.target.closest('[data-asst-archive]');
                if (a) { archive(a.getAttribute('data-asst-archive'), a); return; }
                var t = e.target.closest && e.target.closest('[data-asst-thread]');
                if (t) {
                    E.threadList.hidden = true;
                    E.threadsToggle.setAttribute('aria-expanded', 'false');
                    openThread(t.getAttribute('data-asst-thread'));
                }
            });
            E.msgs.addEventListener('click', function (e) {
                var ref = e.target.closest && e.target.closest('[data-asst-ref]');
                if (ref) { H.openDrawer(ref.getAttribute('data-asst-ref'), { pane: 'manual' }); return; }
                var chip = e.target.closest && e.target.closest('[data-asst-sel]');
                if (chip) showMe(chip);
            });
            E.send.addEventListener('click', ask);
            E.input.addEventListener('keydown', function (e) {
                if (e.key !== 'Enter' || e.shiftKey || e.isComposing || e.keyCode === 229) return;
                e.preventDefault();
                ask();
            });
            E.input.addEventListener('input', autosize);
            // The drawer does not cover a desktop screen, so the employee can move
            // on underneath it: re-read where they are whenever they come back.
            var onReturn = function () { refreshWhere(); revalidate(); };
            el.addEventListener('focusin', onReturn);
            el.addEventListener('pointerenter', onReturn);
            renderChrome();
            renderMessages();
        }
        function onShow() {
            refreshWhere();
            H.loaded.then(refreshWhere, function () { /* the screen's own words stay */ });
            load();
            revalidate();
        }
        function onHide() { say(''); }

        H.registerPane({ id: 'ask', label: 'Ask', mount: mount, onShow: onShow, onHide: onHide });
        win.addEventListener('hashchange', function () { if (rootEl && !rootEl.hidden) refreshWhere(); });
    };

    return core;
});
