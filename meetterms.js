/* ═══════════════════════════════════════════════════════════════════════════
   meetterms.js — the MEETING TERMS editor in the Messages tab (Run 56, S6).

   THE OWNER'S ASK (verbatim, typos his): "a popup with all the terms and
   condtion for the meeting ( can be editable in admin ) … also with the teacher
   he also need to have a another type of terms and condtion pop up" — and D6:
   "cant enter until before meeting 5 minutes (can be change in admin)".

   WHAT THIS FILE IS. The panel half of the meeting gate's two documents and two
   numbers, served by routes/meetterms.js (area `templates`, the Messages tab's
   own area — Manager flag M-a):
     GET  /api/meeting-terms                    → { student: { current, versions },
                                                    teacher: { current, versions },
                                                    entry: { student_lead_min, teacher_lead_min, min, max } }
     PUT  /api/meeting-terms/:audience          { body_en, body_ar } → { current } | 400 { error }
     GET  /api/meeting-terms/:audience/versions → [ { id, version, body_en, body_ar, created_at, created_by_name } ]
     PUT  /api/meeting-entry                    { student_lead_min, teacher_lead_min } → { entry } | 400 { error }
   Two editors (Students, Teachers — English + Arabic, a version line, Save,
   Versions with "Show text") and the Entry card (two whole numbers, 0–60).

   THE DESIGN DECISION (the tags.js / notifprefs.js precedent, plan P15): this
   module OBSERVES the DOM admin.js already writes and is never called by it —
   admin.js has no line for it. Its one seam is static in admin.html: the EMPTY
   `<section class="mt-section" id="meetTermsSection">` after `.tpl-layout`
   inside `#view-templates`. Every control is rendered HERE (amendment R10:
   run40-help requires every STATIC control in admin.html to be documented, so
   none is added there). It loads when `#view-templates` first becomes visible
   (admin.js toggles `.active` on the view) and again on each later visit unless
   an edit is in progress — a half-typed text is never overwritten.

   THE RULES IT KEEPS
   1. Every server string reaches the page through esc() or textContent; the
      two bodies are textarea VALUES and <pre> textContent — never markup.
   2. The SERVER decides: its refusal sentences ("Nothing changed.", an empty
      language, entry minutes out of range) are shown VERBATIM. The one local
      check is an empty / non-numeric entry box, refused with the server's own
      sentence (an empty number input would otherwise read as 0).
   3. A 403 says so honestly (the account lost Messages access mid-session); a
      401 goes to the sign-in page (notifprefs.js's rule).
   4. Writes are PUTs on purpose (routes/meetterms.js rule 2, amendment R3): no
      cross-origin page can preflight them.
   5. Panel copy is English only (Run 22 D-A1); the two language labels are the
      same "English" / "العربية" the message editor above already shows.
   ═══════════════════════════════════════════════════════════════════════════ */
(() => {
    'use strict';

    const view = document.getElementById('view-templates');
    const root = document.getElementById('meetTermsSection');
    if (!view || !root) return; // the hosting seam is missing — nothing to attach to

    // ── Panel copy (plan §13 "Panel", English only) ──
    const TITLE = 'Meeting terms';
    const INTRO = 'Shown before every Google Meet join — in the student app, in the teacher portal and on the join links sent by WhatsApp. '
        + 'People accept them every time they join, and who accepted is listed on the class. Each save makes a new version; earlier versions stay readable.';
    const AUDIENCE_LABEL = { student: 'Students', teacher: 'Teachers' };
    // Every element id, written out LITERALLY (run40-help's selector census
    // reads this file's text: an id assembled at run time is invisible to it).
    const IDS = {
        student: { card: 'mtStudentCard', version: 'mtStudentVersion', en: 'mtStudentEn', ar: 'mtStudentAr', error: 'mtStudentError',
            versionsBtn: 'mtStudentVersionsBtn', save: 'mtStudentSave', versions: 'mtStudentVersions' },
        teacher: { card: 'mtTeacherCard', version: 'mtTeacherVersion', en: 'mtTeacherEn', ar: 'mtTeacherAr', error: 'mtTeacherError',
            versionsBtn: 'mtTeacherVersionsBtn', save: 'mtTeacherSave', versions: 'mtTeacherVersions' },
    };
    const ENTRY_TITLE = 'Entry opens before the class';
    const ENTRY_HINT = 'How many minutes before the start the Accept button turns on — 0 means at the start time, 60 at most. Each person joins through the terms, so this is when the class can be entered.';
    const ENTRY_LOCAL_ERR = 'Entry minutes must be whole numbers from 0 to 60.';
    const LOADING = 'Loading the meeting terms…';
    const LOAD_ERR = 'Could not load the meeting terms.';
    const SAVE_ERR = 'Could not save — check the connection and try again.';
    const VERSIONS_ERR = 'Could not load the earlier versions.';
    const FORBIDDEN = 'Your account no longer has access to Messages, so the meeting terms cannot be shown or changed here.';
    const SAVED = 'Saved ✓';

    function esc(text) {
        if (text == null) return '';
        const div = document.createElement('div');
        div.textContent = String(text);
        return div.innerHTML;
    }
    // "27 Oct 2026, 10:05" — the panel's own fmtDateTime (admin.js), same options,
    // in KUWAIT time (Run 68 — window.KwTime, loaded by admin.html before this file).
    function fmtDateTime(s) {
        const d = new Date(s);
        if (Number.isNaN(d.getTime())) return '';
        return window.KwTime.fmt(d, { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
    }
    function versionLine(t) {
        if (!t) return '';
        const who = String(t.created_by_name || '').trim() || 'System';
        const when = fmtDateTime(t.created_at);
        return `Version ${Number(t.version)} · ${who}${when ? ' · ' + when : ''}`;
    }

    // → { status, data } ; a 401 leaves for the sign-in page (and throws).
    async function call(url, opts) {
        const res = await fetch(url, Object.assign({ credentials: 'same-origin' }, opts || {}));
        if (res.status === 401) { window.location.href = '/login'; throw new Error('unauthorized'); }
        let data = null;
        try { data = await res.json(); } catch (_) { /* not JSON */ }
        return { status: res.status, data };
    }
    const putJson = (url, body) => call(url, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const refusal = (r, fallback) => (r.status === 403 ? FORBIDDEN : ((r.data && r.data.error) || fallback));

    // ── State: the server's answer, always ──
    let state = null;          // the GET payload once loaded
    let built = false;
    let loading = null;
    const saving = { student: false, teacher: false, entry: false };

    function el(id) { return document.getElementById(id); }
    function setStatus(text, kind) {
        const s = el('mtStatus');
        if (!s) return;
        s.textContent = text || '';
        s.className = 'mt-status' + (kind ? ' ' + kind : '');
        s.hidden = !text;
    }

    function editorHtml(aud) {
        const I = IDS[aud];
        return `<div class="mt-card" id="${I.card}">`
            + `<div class="mt-card-head"><h3 class="mt-card-title">${esc(AUDIENCE_LABEL[aud])}</h3>`
            + `<span class="field-hint mt-version" id="${I.version}"></span></div>`
            + '<div class="tpl-cols">'
            + `<div class="tpl-col"><label class="detail-label mt-lang" for="${I.en}">English</label>`
            + `<textarea id="${I.en}" class="note-input tpl-textarea mt-textarea" spellcheck="false"></textarea></div>`
            + `<div class="tpl-col"><label class="detail-label mt-lang" for="${I.ar}">العربية</label>`
            + `<textarea id="${I.ar}" class="note-input tpl-textarea tpl-rtl mt-textarea" dir="rtl" spellcheck="false"></textarea></div>`
            + '</div>'
            + `<p class="add-admin-error mt-error" id="${I.error}"></p>`
            + '<div class="tpl-actions mt-actions">'
            + `<button type="button" class="action-btn mt-versions-btn" id="${I.versionsBtn}" aria-expanded="false" aria-controls="${I.versions}">Versions</button>`
            + `<button type="button" class="action-btn gdrive-btn mt-save" id="${I.save}" disabled>Save</button>`
            + '</div>'
            + `<div class="mt-versions" id="${I.versions}" hidden></div>`
            + '</div>';
    }
    function entryHtml() {
        return '<div class="mt-card mt-entry" id="mtEntryCard">'
            + `<div class="mt-card-head"><h3 class="mt-card-title">${esc(ENTRY_TITLE)}</h3></div>`
            + `<p class="field-hint mt-entry-hint">${esc(ENTRY_HINT)}</p>`
            + '<div class="mt-entry-row">'
            + '<label class="mt-entry-field" for="mtLeadStudent">Students: <input type="number" id="mtLeadStudent" class="filter-input no-icon mt-num" min="0" max="60" step="1" inputmode="numeric"> minutes</label>'
            + '<label class="mt-entry-field" for="mtLeadTeacher">Teachers: <input type="number" id="mtLeadTeacher" class="filter-input no-icon mt-num" min="0" max="60" step="1" inputmode="numeric"> minutes</label>'
            + '<button type="button" class="action-btn gdrive-btn mt-save" id="mtEntrySave" disabled>Save</button>'
            + '</div>'
            + '<p class="add-admin-error mt-error" id="mtEntryError"></p>'
            + '</div>';
    }
    function build() {
        root.innerHTML = '<div class="mt-head">'
            + `<h2 class="tpl-title mt-title">${esc(TITLE)}</h2>`
            + `<p class="field-hint mt-intro">${esc(INTRO)}</p></div>`
            + '<p class="mt-status" id="mtStatus" role="status" aria-live="polite" hidden></p>'
            + '<div class="mt-body" id="mtBody" hidden>'
            + editorHtml('student') + editorHtml('teacher') + entryHtml()
            + '</div>';
        ['student', 'teacher'].forEach(wireEditor);
        wireEntry();
        built = true;
    }

    // ── The two editors ──
    function cur(aud) { return state && state[aud] && state[aud].current; }
    function isDirty(aud) {
        const c = cur(aud);
        if (!c) return false;
        return el(IDS[aud].en).value !== c.body_en || el(IDS[aud].ar).value !== c.body_ar;
    }
    function syncSave(aud) {
        el(IDS[aud].save).disabled = saving[aud] || !isDirty(aud);
    }
    function fillEditor(aud, keepEdits) {
        const c = cur(aud);
        const I = IDS[aud];
        if (!c) return;
        el(I.version).textContent = versionLine(c);
        if (!keepEdits) {
            el(I.en).value = c.body_en;
            el(I.ar).value = c.body_ar;
        }
        syncSave(aud);
    }
    function wireEditor(aud) {
        const I = IDS[aud];
        const err = el(I.error);
        el(I.en).addEventListener('input', () => { err.textContent = ''; syncSave(aud); });
        el(I.ar).addEventListener('input', () => { err.textContent = ''; syncSave(aud); });
        const saveBtn = el(I.save);
        saveBtn.addEventListener('click', async () => {
            if (saving[aud] || !isDirty(aud)) return;
            err.textContent = '';
            saving[aud] = true;
            syncSave(aud);
            try {
                const r = await putJson(`/api/meeting-terms/${aud}`, { body_en: el(I.en).value, body_ar: el(I.ar).value });
                if (r.status !== 200 || !r.data || !r.data.current) { err.textContent = refusal(r, SAVE_ERR); return; }
                state[aud].current = r.data.current;
                fillEditor(aud, false);
                saveBtn.textContent = SAVED;
                setTimeout(() => { saveBtn.textContent = 'Save'; }, 1600);
                // An open history list is refreshed so it shows the version just made.
                if (!el(I.versions).hidden) await loadVersions(aud);
            } catch (e) {
                if (e && e.message !== 'unauthorized') err.textContent = SAVE_ERR;
            } finally {
                saving[aud] = false;
                syncSave(aud);
            }
        });
        const vBtn = el(I.versionsBtn);
        vBtn.addEventListener('click', async () => {
            const box = el(I.versions);
            if (!box.hidden) { box.hidden = true; vBtn.setAttribute('aria-expanded', 'false'); vBtn.textContent = 'Versions'; return; }
            box.hidden = false;
            vBtn.setAttribute('aria-expanded', 'true');
            vBtn.textContent = 'Hide versions';
            await loadVersions(aud);
        });
    }
    async function loadVersions(aud) {
        const box = el(IDS[aud].versions);
        box.innerHTML = '<p class="timeline-empty">Loading…</p>';
        let r;
        try { r = await call(`/api/meeting-terms/${aud}/versions`); } catch (e) {
            if (e && e.message !== 'unauthorized') box.innerHTML = `<p class="timeline-empty">${esc(VERSIONS_ERR)}</p>`;
            return;
        }
        if (r.status !== 200 || !Array.isArray(r.data)) { box.innerHTML = `<p class="timeline-empty">${esc(refusal(r, VERSIONS_ERR))}</p>`; return; }
        box.innerHTML = '<div class="mt-version-list">' + r.data.map((v, i) => '<div class="mt-version-item">'
            + `<div class="mt-version-row"><span class="mt-version-label">${esc(versionLine(v))}${i === 0 ? ' <span class="badge badge-processing">Current</span>' : ''}</span>`
            + '<button type="button" class="tpl-reset mt-show-text" aria-expanded="false">Show text</button></div>'
            + '<div class="mt-version-text" hidden>'
            + '<div class="detail-label">English</div><pre class="tpl-preview mt-version-body"></pre>'
            + '<div class="detail-label">العربية</div><pre class="tpl-preview tpl-rtl mt-version-body" dir="rtl"></pre>'
            + '</div></div>').join('') + '</div>';
        // The two bodies go in as TEXT, never markup.
        box.querySelectorAll('.mt-version-item').forEach((item, i) => {
            const pres = item.querySelectorAll('.mt-version-body');
            pres[0].textContent = r.data[i].body_en;
            pres[1].textContent = r.data[i].body_ar;
            const btn = item.querySelector('.mt-show-text');
            const text = item.querySelector('.mt-version-text');
            btn.addEventListener('click', () => {
                text.hidden = !text.hidden;
                btn.textContent = text.hidden ? 'Show text' : 'Hide text';
                btn.setAttribute('aria-expanded', text.hidden ? 'false' : 'true');
            });
        });
    }

    // ── The entry minutes ──
    function entryDirty() {
        if (!state || !state.entry) return false;
        return el('mtLeadStudent').value !== String(state.entry.student_lead_min)
            || el('mtLeadTeacher').value !== String(state.entry.teacher_lead_min);
    }
    function syncEntry() { el('mtEntrySave').disabled = saving.entry || !entryDirty(); }
    function fillEntry(keepEdits) {
        if (!state || !state.entry) return;
        if (!keepEdits) {
            el('mtLeadStudent').value = String(state.entry.student_lead_min);
            el('mtLeadTeacher').value = String(state.entry.teacher_lead_min);
        }
        syncEntry();
    }
    // A number box's value as the PUT sends it: a JSON number, or null when the
    // box is empty / not a number (refused here — '' would otherwise read as 0).
    // Anything numeric is sent AS TYPED: 61, -1 and 2.5 are the server's to refuse.
    function boxNumber(input) {
        const raw = String(input.value).trim();
        if (!/^-?\d+(\.\d+)?$/.test(raw)) return null;
        return Number(raw);
    }
    function wireEntry() {
        const err = el('mtEntryError');
        ['mtLeadStudent', 'mtLeadTeacher'].forEach((id) => el(id).addEventListener('input', () => { err.textContent = ''; syncEntry(); }));
        const btn = el('mtEntrySave');
        btn.addEventListener('click', async () => {
            if (saving.entry || !entryDirty()) return;
            err.textContent = '';
            const s = boxNumber(el('mtLeadStudent'));
            const t = boxNumber(el('mtLeadTeacher'));
            if (s === null || t === null) { err.textContent = ENTRY_LOCAL_ERR; return; }
            saving.entry = true;
            syncEntry();
            try {
                const r = await putJson('/api/meeting-entry', { student_lead_min: s, teacher_lead_min: t });
                if (r.status !== 200 || !r.data || !r.data.entry) { err.textContent = refusal(r, SAVE_ERR); return; }
                state.entry = r.data.entry;
                fillEntry(false);
                btn.textContent = SAVED;
                setTimeout(() => { btn.textContent = 'Save'; }, 1600);
            } catch (e) {
                if (e && e.message !== 'unauthorized') err.textContent = SAVE_ERR;
            } finally {
                saving.entry = false;
                syncEntry();
            }
        });
    }

    // ── Loading ──
    function load() {
        if (loading) return loading;
        loading = (async () => {
            if (!built) build();
            if (!state) setStatus(LOADING);
            try {
                const r = await call('/api/meeting-terms');
                if (r.status !== 200 || !r.data || !r.data.student || !r.data.teacher || !r.data.entry) {
                    setStatus(r.status === 403 ? FORBIDDEN : `${LOAD_ERR}${r.data && r.data.error ? ' ' + r.data.error : ''}`, 'error');
                    if (r.status === 403) { state = null; el('mtBody').hidden = true; }
                    return;
                }
                // A later visit keeps whatever is being typed (an editor with
                // unsaved changes only gets its version line refreshed).
                const keep = { student: !!state && isDirty('student'), teacher: !!state && isDirty('teacher'), entry: !!state && entryDirty() };
                state = r.data;
                fillEditor('student', keep.student);
                fillEditor('teacher', keep.teacher);
                fillEntry(keep.entry);
                el('mtBody').hidden = false;
                setStatus('');
            } catch (e) {
                if (e && e.message !== 'unauthorized') setStatus(LOAD_ERR, 'error');
            } finally {
                loading = null;
            }
        })();
        return loading;
    }

    // Loads when the Messages tab becomes visible: admin.js toggles `.active` on
    // #view-templates (switchView). Observed, never called.
    let wasActive = false;
    function onViewChange() {
        const active = view.classList.contains('active');
        if (active && !wasActive) load();
        wasActive = active;
    }
    new MutationObserver(onViewChange).observe(view, { attributes: true, attributeFilter: ['class'] });
    onViewChange(); // a deep link (#templates) may have opened the tab before this deferred file ran
})();
