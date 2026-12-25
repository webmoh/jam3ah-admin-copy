/* ═══════════════════════════════════════════════════════════════════════════
   classreviews.js — the Class reviews tab (Run 53, E4). Plan:
   planning/plan-run53.md §8 + §18 (A7, A17); as-built seam:
   planning/run53-contract.md §4b rows 11–14 (E2 serves them).

   STAFF ONLY. Area `reviews` — in NO preset (owner Q4): full access, plus any
   account the owner ticks by hand. Nothing here reaches a teacher, a manager,
   a student, WhatsApp or e-mail. The manual describes this tab in neutral
   words only (help-src/tab.classreviews.js) — what a review looks for is not
   described (owner M7), and no manual picture shows a flag. The Ask pane never
   captures this tab (public/admin/assistant.js NO_CAPTURE).

   ── WHAT LIVES HERE ──
   • The list (#view-classreviews): flagged classes first (the default), or
     every reviewed class; search by #, teacher or student (the server's `q`).
   • One class: who / when, the review (status, transcript quality, model,
     re-run), the flags (category, confidence, verified or not, the quote, the
     minute — pressing it scrolls the transcript there — the explanation,
     Dismiss with a required note / Confirm with an optional one; a handled
     flag is final), and the transcript itself (minute, speaker, role, text).
   • The review settings (Run 61, plan-bbb-program §6.5 E5c; contract
     planning/bbb-contract.md R61.B.5–B.6): automatic review on/off, the
     model, and how long transcripts are kept (7–365 days). Read from
     GET /api/class-review-settings by EVERY `reviews` holder; editable only
     when the server says `can_edit` (full access) — anyone else sees the
     values as plain text, never a dead control. Saved with a PARTIAL
     PUT /api/class-review-settings; a 400's `error` names the field and is
     shown verbatim. The same answer's `sources.classroom` decides whether the
     panel says transcripts come from the Jam3ah classroom's speech-to-text
     (Run 62 removed the Meet bot: `sources.meet_bot` and the list's
     `bot_state` are always null, so no sentence names the bot any more).
   • Classroom transcripts (Run 61): `transcript.source: "classroom"`,
     `caption_lang: null`, every line `unclear: true|false` (an unclear line
     is shown muted and marked — it is never evidence), and a speaker may be
     Staff. A LEGACY Meet transcript (the bot's captions, Run 53) renders as
     before, without its "Captions:" language line (the bot's per-class row
     that held it left with the bot in Run 62 — `caption_lang` is null).
   • /?review=<appointment id> (the ⚠️ push) and the appointment line's
     "Transcript & review →" both land in openReview(id).

   ── WHO CALLS IN ──
   admin.js: switchView('classreviews') → JamClassReviews.show(); the deep link
   → JamClassReviews.openReview(id) (parked in window.__jamReviewPending when
   this deferred file has not run yet — the JamLedger.openEntry precedent);
   a classroom class's "Transcript & review →" (Run 65) → openReview(id).

   ── UNTRUSTED TEXT ──
   A transcript is machine text (Meet captions, or the classroom's
   speech-to-text) of what people SAID — untrusted text.
   Every string reaches innerHTML through esc(); every transcript line, quote
   and note carries dir="auto" and `unicode-bidi: plaintext` (classreviews.css)
   so an Arabic line reads right to left inside this English page, and every
   name is isolated (<bdi>).

   The PURE layer is exported to Node for student-app/tests/run53-panel.test.js
   and student-app/tests/run61-panel.test.js.
   ═══════════════════════════════════════════════════════════════════════════ */
(function (root) {
    'use strict';

    // ═══════════════════════════ the pure layer ═══════════════════════════
    function esc(s) {
        if (s == null) return '';
        return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    }
    const escAttr = esc;
    function bdi(s) { return `<bdi>${esc(s)}</bdi>`; }
    function plural(n, one, many) { return Number(n) === 1 ? one : many; }
    // Kuwait wall time (Run 68): every time on this tab is KwTime.fmt — the panel's
    // en-GB bags plus timeZone Asia/Kuwait. The browser has window.KwTime
    // (admin.html loads /kwtime.js before every deferred module); Node — the PURE
    // layer's tests — requires the same file.
    const KwTime = root.KwTime || (typeof require === 'function' ? require('./kwtime.js') : null);
    function fmtDateTime(iso) {
        if (!iso) return '—';
        const d = new Date(iso);
        if (isNaN(d.getTime())) return '—';
        return KwTime.fmt(d, { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
    }
    function fmtDate(iso) {
        if (!iso) return '—';
        const d = new Date(iso);
        if (isNaN(d.getTime())) return '—';
        return KwTime.fmt(d, { day: '2-digit', month: 'short', year: 'numeric' });
    }
    function fmtTime(iso) {
        if (!iso) return '';
        const d = new Date(iso);
        if (isNaN(d.getTime())) return '';
        return KwTime.fmt(d, { hour: '2-digit', minute: '2-digit' });
    }
    function fmtWhen(a) {
        if (!a || !a.starts_at) return '—';
        const d = new Date(a.starts_at);
        if (isNaN(d.getTime())) return '—';
        const day = KwTime.fmt(d, { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' });
        return a.ends_at ? `${day}, ${fmtTime(a.starts_at)} – ${fmtTime(a.ends_at)}` : `${day}, ${fmtTime(a.starts_at)}`;
    }
    function names(list) {
        const arr = Array.isArray(list) ? list.filter((x) => x != null && String(x).trim() !== '') : [];
        return arr.length ? arr.map(bdi).join(', ') : '<span class="cr-muted">—</span>';
    }

    // ── the vocabulary — MIRRORS of reviewvocab.js (Run 61: the review's own
    //    words, no longer the Meet bot's), pinned equal by
    //    student-app/tests/run53-panel.test.js. (Run 62: the bot-only lists —
    //    caption languages, health states — left with the bot.) ──
    // = reviewvocab.REVIEW_STATUSES
    const REVIEW_STATUS = {
        pending: { label: 'Waiting to be reviewed', tone: 'off' },
        running: { label: 'Being reviewed', tone: 'live' },
        done: { label: 'Reviewed', tone: 'ok' },
        failed: { label: 'Review failed', tone: 'bad' },
        too_short: { label: 'Too short to review', tone: 'off' },
        skipped: { label: 'Not reviewed', tone: 'off' },
    };
    function reviewStatusOf(s) { return REVIEW_STATUS[s] || { label: String(s || '—'), tone: 'off' }; }
    // = reviewvocab.TRANSCRIPT_QUALITY
    const QUALITY = {
        good: { label: 'Clear transcript', tone: 'ok' },
        partial: { label: 'Partly clear transcript', tone: 'warn' },
        unusable: { label: 'Unreadable transcript', tone: 'bad' },
    };
    // = reviewvocab.FLAG_CATEGORIES
    const CATEGORY_LABEL = {
        contact_exchange: 'Contact details shared',
        private_lessons: 'Lessons outside Jam3ah',
        direct_payment: 'Paying the teacher directly',
        move_platform: 'Moving to another platform',
        other: 'Other',
    };
    // = reviewvocab.FLAG_CONFIDENCE
    const CONFIDENCE = {
        low: { label: 'Low confidence', tone: 'off' },
        medium: { label: 'Medium confidence', tone: 'warn' },
        high: { label: 'High confidence', tone: 'bad' },
    };
    // = reviewvocab.FLAG_STATUSES
    const FLAG_STATUS = {
        open: { label: 'Open', tone: 'bad' },
        dismissed: { label: 'Dismissed', tone: 'off' },
        confirmed: { label: 'Confirmed', tone: 'warn' },
        superseded: { label: 'Replaced by a re-run', tone: 'off' },
    };
    // = reviewvocab.SEGMENT_ROLES — `staff` (Run 61): a Jam3ah staff member
    // speaking in a classroom class (the BBB userID says so); never the teacher.
    const ROLE_LABEL = { teacher: 'Teacher', student: 'Student', host_account: 'Instructor account', staff: 'Staff', unknown: 'Unknown' };
    // = reviewvocab.REVIEW_MODELS
    const MODEL_LABEL = { 'claude-sonnet-5-5': 'Claude Sonnet 5.5 (recommended)', 'claude-opus-5': 'Claude Opus 5' };
    const MODELS = Object.keys(MODEL_LABEL);
    // = reviewvocab.REVIEW
    const REVIEW_SWITCH = ['on', 'off'];
    // = reviewvocab.TRANSCRIPT_DAYS_MIN / _MAX — only a fallback: the bounds the
    // card shows come from the server's own answer (options.transcript_days).
    const DAYS_MIN = 7;
    const DAYS_MAX = 365;
    // What public/form/privacy.html and privacy-student.html tell staff and
    // students (owner B20: "transcripts are deleted after 90 days"). A keeping
    // period longer than this makes those pages untrue — the card says so.
    const PRIVACY_DAYS = 90;
    // = reviewvocab.FLAG_ACTIONS; the dismiss note bounds are the server's (plan §5.3: 3–500).
    const FLAG_ACTIONS = ['dismiss', 'confirm'];
    const NOTE_MIN = 3;
    const NOTE_MAX = 500;
    const DISMISS_NOTE_NEEDED = `Write a short note saying why (${NOTE_MIN}–${NOTE_MAX} characters).`;
    const NOTE_TOO_LONG = `At most ${NOTE_MAX} characters.`;
    const UNVERIFIED_TEXT = 'This quote was not found word for word in the transcript — captions can mishear. Read the lines around this minute before deciding.';
    // F2: a flag WITH a minute is searched only within ±2 minutes of it (the
    // server's classreview.QUOTE_WINDOW_MIN) — the words may well be elsewhere in
    // the transcript, so the panel never claims they are absent from all of it.
    const UNVERIFIED_NEAR_TEXT = 'This quote was not found word for word within two minutes of this minute — captions can mishear, and the review can name the wrong minute. Read the lines around it, and search the transcript, before deciding.';
    // Run 61: the same two sentences for a CLASSROOM transcript, which is
    // speech-to-text made from the recording, not captions.
    const UNVERIFIED_STT_TEXT = 'This quote was not found word for word in the transcript — speech-to-text can mishear. Read the lines around this minute before deciding.';
    const UNVERIFIED_NEAR_STT_TEXT = 'This quote was not found word for word within two minutes of this minute — speech-to-text can mishear, and the review can name the wrong minute. Read the lines around it, and search the transcript, before deciding.';
    function unverifiedText(minute, classroom) {
        if (classroom) return minute != null ? UNVERIFIED_NEAR_STT_TEXT : UNVERIFIED_STT_TEXT;
        return minute != null ? UNVERIFIED_NEAR_TEXT : UNVERIFIED_TEXT;
    }
    // Run 61: a classroom transcript's own words (transcript card).
    const CLASSROOM_SOURCE_LABEL = 'Speech-to-text (classroom recording)';
    const CLASSROOM_HINT = 'Speech-to-text made on Jam3ah’s own classroom server from the class recording — it can mishear names, numbers and dialect. A line marked Unclear was heard with low confidence: it is never evidence, and no flag is raised on it.';
    const UNCLEAR_LABEL = 'Unclear';
    const UNCLEAR_TITLE = 'Heard with low confidence — never evidence';
    // F2: why a deleted transcript is gone (classreview.purgeCause).
    const PURGED_TEXT = {
        expired: 'The transcript was deleted when its keeping period ended. The review and its flags are kept.',
        session_deleted: 'The transcript was deleted with its session. The review and its flags are kept.',
    };

    function chip(text, tone) { return `<span class="cr-chip cr-chip-${esc(tone || 'off')}">${esc(text)}</span>`; }
    // (Run 62: the "the Meet bot is … — not being transcribed" notice, botNotice,
    // left with the bot — the list's bot_state is always null.)
    // Where transcripts come from, read off the settings answer. `null` when the
    // settings are not (yet) known — every caller then keeps the general words.
    function sourcesOf(m) {
        const s = m && m.settings && m.settings.sources;
        if (!s || typeof s !== 'object') return null;
        return { classroom: s.classroom === true };
    }
    function flagsChip(r) {
        const open = Number(r.flags_open) || 0;
        const total = Number(r.flags_total) || 0;
        if (!total) return chip('No flags', 'off');
        return open
            ? chip(`${open} open ${plural(open, 'flag', 'flags')} · ${total} in all`, 'bad')
            : chip(`${total} ${plural(total, 'flag', 'flags')}, all handled`, 'off');
    }
    // A FLAG_ACTIONS check before the server sees it (the server is the gate).
    function checkFlagNote(action, note) {
        const n = String(note == null ? '' : note).trim();
        if (!FLAG_ACTIONS.includes(action)) return 'Unknown action.';
        if (n.length > NOTE_MAX) return NOTE_TOO_LONG;
        if (action === 'dismiss' && n.length < NOTE_MIN) return DISMISS_NOTE_NEEDED;
        return null;
    }

    // ── the list ──
    // The review settings card. `m.settings` is GET /api/class-review-settings'
    // answer as it came ({ settings, options, sources, can_edit } — contract
    // R61.B.5); `m.daysDraft` is a keeping period typed but not yet saved (kept
    // across a repaint and after a refused save, so the operator sees what the
    // server's error is about).
    // Run 62: the hint without a classroom transcriber (or before the settings
    // are known) no longer says "its captions are read" — those were the Meet
    // bot's, which is gone.
    const GENERAL_SETTINGS_HINT = 'After a class ends, an AI review reads its transcript for anything staff should look at. Off: no new review is made; existing reviews and flags stay. Every review is metered on the AI console’s Cost tab.';
    function settingsHint(src) {
        if (!src || !src.classroom) return GENERAL_SETTINGS_HINT;
        return 'After a class ends, an AI review reads its transcript for anything staff should look at. '
            + 'Classroom classes are transcribed on Jam3ah’s own server from the recording — the AI gets the text, never the audio — once no class is live, so a review often arrives hours later.'
            + ' Off: no new review is made and new recordings are not transcribed; existing reviews and flags stay. Every review is metered on the AI console’s Cost tab.';
    }
    function daysBounds(p) {
        const o = p && p.options && p.options.transcript_days;
        const min = o && Number.isInteger(o.min) ? o.min : DAYS_MIN;
        const max = o && Number.isInteger(o.max) ? o.max : DAYS_MAX;
        return { min, max };
    }
    function daysText(n) { return `${n} ${plural(n, 'day', 'days')}`; }
    function keepHint(p) {
        const b = daysBounds(p);
        return `Transcripts are deleted this many days after the class (${b.min}–${b.max}); the reviews and their flags are kept. The privacy policies tell students and staff ${PRIVACY_DAYS} days.`;
    }
    // A keeping period longer than the privacy pages promise — derived from the
    // STORED value (the one in force), shown to everyone who sees the card.
    function daysWarning(days) {
        const n = Number(days);
        if (!Number.isInteger(n) || n <= PRIVACY_DAYS) return '';
        return `<p class="cr-notice" id="crDaysWarn">${esc(`Transcripts are kept for ${daysText(n)} — longer than the ${PRIVACY_DAYS} days the privacy policies promise. Set ${PRIVACY_DAYS} or fewer, or have those pages updated first.`)}</p>`;
    }
    function settingsHtml(m) {
        const p = m.settings;
        if (!p || !p.settings) {
            return m.settingsLoadError ? `<p class="cr-error" id="crSettingsLoadError">${esc(m.settingsLoadError)}</p>` : '';
        }
        const s = p.settings;
        const src = sourcesOf(m);
        const on = s.review === 'off' ? 'off' : 'on';
        const stored = Number.isInteger(s.transcript_days) ? s.transcript_days : PRIVACY_DAYS;
        const hint = `<p class="field-hint cr-settings-hint">${esc(settingsHint(src))}</p>`;
        const keep = `<p class="field-hint cr-settings-hint" id="crDaysHint">${esc(keepHint(p))}</p>`;
        if (p.can_edit !== true) {
            // read-only: the values as text, and why — no control at all
            return `<section class="panel-section no-top-margin cr-card" id="crSettingsCard">
            <div class="panel-body">
                <div class="cr-kv"><span>Automatic review</span><span id="crReviewValue">${on === 'on' ? 'On' : 'Off'}</span></div>
                <div class="cr-kv"><span>Model</span><span id="crModelValue">${esc(MODEL_LABEL[s.review_model] || s.review_model || '—')}</span></div>
                <div class="cr-kv"><span>Transcripts kept</span><span id="crDaysValue">${esc(daysText(stored))}</span></div>
                ${hint}${keep}${daysWarning(stored)}
                <p class="field-hint" id="crSettingsReadOnly">Only a full-access admin can change these settings.</p>
            </div></section>`;
        }
        const busy = !!m.settingsBusy;
        const b = daysBounds(p);
        const draft = m.daysDraft != null ? String(m.daysDraft) : String(stored);
        const sw = REVIEW_SWITCH.map((x) => `<button type="button" class="seg-btn${on === x ? ' active' : ''}" data-cr-act="review-switch" data-cr-val="${x}" aria-pressed="${on === x ? 'true' : 'false'}"${busy ? ' disabled' : ''}>${x === 'on' ? 'On' : 'Off'}</button>`).join('');
        const models = MODELS.map((x) => `<option value="${escAttr(x)}"${s.review_model === x ? ' selected' : ''}>${esc(MODEL_LABEL[x])}</option>`).join('');
        return `<section class="panel-section no-top-margin cr-card" id="crSettingsCard">
            <div class="panel-body cr-settings">
                <div class="cr-field"><span class="detail-label">Automatic review</span>
                    <div class="seg-toggle" role="group" aria-label="Automatic review" id="crReviewSwitch">${sw}</div></div>
                <div class="cr-field"><label class="detail-label" for="crReviewModel">Model</label>
                    <select class="filter-select" id="crReviewModel" data-cr-set="review_model"${busy ? ' disabled' : ''}>${models}</select></div>
                <form class="cr-field" id="crDaysForm" novalidate><label class="detail-label" for="crTranscriptDays">Keep transcripts for</label>
                    <span class="cr-days"><input type="number" class="filter-input no-icon cr-days-input" id="crTranscriptDays" min="${b.min}" max="${b.max}" step="1" inputmode="numeric" value="${escAttr(draft)}" data-cr-stored="${stored}"${busy ? ' disabled' : ''}>
                        <span class="cr-days-unit">days</span>
                        <button type="submit" class="action-btn" id="crDaysSave"${busy || draft === String(stored) ? ' disabled' : ''}>Save</button></span></form>
                ${m.settingsError ? `<p class="cr-error" id="crSettingsError">${esc(m.settingsError)}</p>` : ''}
                ${hint}${keep}${daysWarning(stored)}
            </div></section>`;
    }
    function rowHtml(r) {
        const st = reviewStatusOf(r.status);
        const q = r.quality && QUALITY[r.quality];
        return `<li><button type="button" class="cr-row" data-cr-open="${escAttr(r.appointment_id)}">
            <span class="cr-row-head"><span class="cr-label">${esc(r.label || '#—')}</span><span class="cr-when">${esc(fmtDateTime(r.starts_at))}</span></span>
            <span class="cr-row-people"><span class="cr-row-who"><span class="cr-muted">Teacher</span> ${r.teacher_name ? bdi(r.teacher_name) : '<span class="cr-muted">—</span>'}</span>
                <span class="cr-row-who"><span class="cr-muted">${plural((r.student_names || []).length, 'Student', 'Students')}</span> ${names(r.student_names)}</span></span>
            <span class="cr-row-chips">${chip(st.label, st.tone)}${q ? chip(q.label, q.tone) : ''}${flagsChip(r)}</span>
        </button></li>`;
    }
    // Run 62: likewise no longer names the Meet bot.
    const GENERAL_EMPTY_ALL = 'A class appears here once its transcript has been reviewed.';
    function emptyAllText(src) {
        if (!src || !src.classroom) return GENERAL_EMPTY_ALL;
        return 'A class appears here once its transcript has been reviewed. A class in the Jam3ah classroom is transcribed from its recording after it ends, so its review often arrives hours later.';
    }
    function listHtml(m) {
        const src = sourcesOf(m);
        const filterBtns = [['flagged', 'Flagged'], ['all', 'All reviewed classes']].map(([v, l]) =>
            `<button type="button" class="seg-btn${m.filter === v ? ' active' : ''}" data-cr-act="filter" data-cr-val="${v}" aria-pressed="${m.filter === v ? 'true' : 'false'}">${esc(l)}</button>`).join('');
        let body;
        if (m.listError) body = `<p class="cr-error" id="crListError">${esc(m.listError)}</p>`;
        else if (!m.list) body = '<div class="loading-state"><div class="loading-spinner"></div><p>Loading class reviews…</p></div>';
        else if (!m.list.reviews || !m.list.reviews.length) {
            body = m.q
                ? `<div class="empty-state cr-empty"><p class="empty-title">Nothing matches “${esc(m.q)}”</p><p class="empty-text">Search by the class number (#1042), the teacher or a student.</p></div>`
                : m.filter === 'flagged'
                    ? '<div class="empty-state cr-empty"><p class="empty-title">No flagged classes</p><p class="empty-text">A reviewed class with something to look at appears here.</p></div>'
                    : `<div class="empty-state cr-empty"><p class="empty-title">No reviewed classes yet</p><p class="empty-text">${esc(emptyAllText(src))}</p></div>`;
        } else body = `<ul class="cr-list" id="crList">${m.list.reviews.map(rowHtml).join('')}</ul>`;
        return `${settingsHtml(m)}
            <div class="cr-toolbar">
                <div class="seg-toggle" role="group" aria-label="Which classes" id="crFilter">${filterBtns}</div>
                <input type="search" class="filter-input no-icon cr-search" id="crSearch" placeholder="Search #, teacher or student" value="${escAttr(m.q || '')}" autocomplete="off">
            </div>
            ${body}`;
    }

    // ── one class ──
    function speakerRole(segments, speaker) {
        const s = (segments || []).find((x) => x && x.speaker === speaker && x.role);
        return s ? s.role : null;
    }
    function flagHtml(f, m) {
        const fs = FLAG_STATUS[f.status] || { label: String(f.status || '—'), tone: 'off' };
        const cf = CONFIDENCE[f.confidence];
        const act = (m.flagAct || {})[f.id] || null;
        const role = speakerRole(m.detail && m.detail.transcript && m.detail.transcript.segments, f.speaker);
        const minute = Number.isInteger(f.minute) ? f.minute : (f.minute != null && !isNaN(Number(f.minute)) ? Math.round(Number(f.minute)) : null);
        const where = [
            minute != null ? `<button type="button" class="link-like cr-goto" data-cr-act="goto" data-cr-minute="${minute}" data-cr-flag="${escAttr(f.id)}">Minute ${minute}</button>` : '',
            f.speaker ? `${bdi(f.speaker)}${role ? ` <span class="cr-role cr-role-${esc(role)}">${esc(ROLE_LABEL[role] || role)}</span>` : ''}` : '',
        ].filter(Boolean).join(' · ');
        const handled = f.status !== 'open' && f.status !== 'superseded' && (f.handled_by_name || f.handled_at)
            ? `<p class="cr-handled">${esc(fs.label)}${f.handled_by_name ? ` by ${bdi(f.handled_by_name)}` : ''}${f.handled_at ? ` · ${esc(fmtDateTime(f.handled_at))}` : ''}${f.note ? ` — <span class="cr-text" dir="auto">“${esc(f.note)}”</span>` : ''}</p>` : '';
        let actions = '';
        if (f.status === 'open') {
            if (act && FLAG_ACTIONS.includes(act.action)) {
                const isDismiss = act.action === 'dismiss';
                actions = `<div class="cr-flag-form" data-cr-flag-form="${escAttr(f.id)}">
                    <label class="detail-label" for="crNote-${escAttr(f.id)}">${isDismiss ? 'Why is this flag dismissed? *' : 'Note (optional)'}</label>
                    <textarea class="note-input cr-note" id="crNote-${escAttr(f.id)}" data-cr-note="${escAttr(f.id)}" maxlength="${NOTE_MAX}" dir="auto"
                        placeholder="${isDismiss ? 'e.g. misheard — he said “WhatsApp group of the class”' : 'Anything worth keeping with this flag'}">${esc(act.note || '')}</textarea>
                    <div class="cr-actions">
                        <button type="button" class="action-btn ${isDismiss ? '' : 'gdrive-btn'}" data-cr-act="flag-go" data-cr-flag="${escAttr(f.id)}"${act.busy ? ' disabled' : ''}>${isDismiss ? 'Dismiss the flag' : 'Confirm the flag'}</button>
                        <button type="button" class="action-btn" data-cr-act="flag-cancel" data-cr-flag="${escAttr(f.id)}">Cancel</button></div>
                    ${act.error ? `<p class="cr-error" data-cr-flag-error="${escAttr(f.id)}">${esc(act.error)}</p>` : ''}
                    <p class="field-hint">A handled flag is final.</p></div>`;
            } else {
                actions = `<div class="cr-actions">
                    <button type="button" class="action-btn gdrive-btn" data-cr-act="flag-open" data-cr-action="confirm" data-cr-flag="${escAttr(f.id)}">Confirm</button>
                    <button type="button" class="action-btn" data-cr-act="flag-open" data-cr-action="dismiss" data-cr-flag="${escAttr(f.id)}">Dismiss</button></div>`;
            }
        }
        return `<article class="cr-flag cr-flag-${esc(f.status || 'open')}" id="crFlag-${escAttr(f.id)}" data-cr-flag-id="${escAttr(f.id)}">
            <div class="cr-flag-head"><span class="cr-flag-cat">${esc(CATEGORY_LABEL[f.category] || f.category || 'Other')}</span>
                <span class="cr-flag-chips">${chip(fs.label, fs.tone)}${cf ? chip(cf.label, cf.tone) : ''}${f.quote_verified ? chip('Quote found in the transcript', 'ok') : chip(minute != null ? 'Quote not found near this minute' : 'Quote not found word for word', 'warn')}</span></div>
            ${where ? `<div class="cr-flag-where">${where}</div>` : ''}
            ${f.quote ? `<blockquote class="cr-quote cr-text" dir="auto">${esc(f.quote)}</blockquote>` : ''}
            ${f.quote_verified ? '' : `<p class="cr-unverified">${esc(unverifiedText(minute, isClassroom(m.detail && m.detail.transcript)))}</p>`}
            ${f.explanation ? `<p class="cr-why cr-text" dir="auto">${esc(f.explanation)}</p>` : ''}
            ${handled}${actions}</article>`;
    }
    // A classroom transcript (Run 61) is the ONLY one carrying `source` — a Meet
    // transcript's payload has no such key (R61.B.6 item 3).
    function isClassroom(tr) { return !!tr && tr.source === 'classroom'; }
    // An UNCLEAR line (classroom speech-to-text heard with low confidence) is
    // marked with a word, not only a colour, and muted — it is never evidence.
    // Only a classroom line carries `unclear`; a Meet line renders as in Run 53.
    function segmentHtml(s) {
        const role = s.role && ROLE_LABEL[s.role] ? s.role : 'unknown';
        const min = Number.isFinite(Number(s.minute)) ? Math.max(0, Math.round(Number(s.minute))) : null;
        const unclear = s.unclear === true;
        return `<li class="cr-seg${unclear ? ' cr-seg-unclear' : ''}" id="crSeg-${escAttr(s.seq)}"${min != null ? ` data-cr-minute="${min}"` : ''}>
            <span class="cr-seg-min">${min != null ? `${min}′` : ''}</span>
            <span class="cr-seg-body"><span class="cr-seg-who">${s.speaker ? bdi(s.speaker) : '<span class="cr-muted">Unknown speaker</span>'}
                <span class="cr-role cr-role-${esc(role)}">${esc(ROLE_LABEL[role])}</span>${unclear ? ` <span class="cr-unclear" title="${escAttr(UNCLEAR_TITLE)}">${esc(UNCLEAR_LABEL)}</span>` : ''}</span>
                <span class="cr-seg-text cr-text" dir="auto">${esc(s.text)}</span></span></li>`;
    }
    function transcriptHtml(t) {
        const tr = t || {};
        const segs = Array.isArray(tr.segments) ? tr.segments : [];
        const classroom = isClassroom(tr);
        let head = '';
        if (classroom) head += `<span>${esc(CLASSROOM_SOURCE_LABEL)}</span>`;
        if (!tr.purged && tr.expires_at) head += `<span>Kept until ${esc(fmtDate(tr.expires_at))}</span>`;
        let body;
        if (tr.purged) body = `<p class="cr-notice" id="crPurged">${esc(PURGED_TEXT[tr.purged_reason] || PURGED_TEXT.expired)}</p>`;
        else if (!segs.length) body = '<p class="cr-muted">No captions were saved for this class.</p>';
        else body = `<ol class="cr-transcript" id="crTranscript">${segs.map(segmentHtml).join('')}</ol>`;
        const unclearN = classroom ? segs.filter((s) => s && s.unclear === true).length : 0;
        const meta = segs.length && !tr.purged
            ? `${segs.length} ${plural(segs.length, 'line', 'lines')}${unclearN ? ` · ${unclearN} unclear` : ''}` : '';
        const hint = classroom ? esc(CLASSROOM_HINT) : 'Machine captions from Google Meet — they can mishear names, numbers and dialect.';
        return `<section class="panel-section cr-card" id="crTranscriptCard">
            <div class="panel-header"><h2 class="panel-title">Transcript</h2><span class="cr-head-meta">${meta}</span></div>
            <div class="panel-body">${head ? `<p class="cr-meta">${head}</p>` : ''}
                <p class="field-hint">${hint}</p>${body}</div></section>`;
    }
    function reviewHtml(m) {
        const d = m.detail || {};
        const r = d.review || {};
        const st = reviewStatusOf(r.status);
        const q = r.quality && QUALITY[r.quality];
        const purged = !!(d.transcript && d.transcript.purged);
        const running = r.status === 'running';
        const rows = [];
        rows.push(`<div class="cr-kv"><span>Status</span><span>${chip(st.label, st.tone)}${r.run_no > 1 ? ` <span class="cr-muted">run ${Number(r.run_no)}</span>` : ''}</span></div>`);
        if (q) rows.push(`<div class="cr-kv"><span>Transcript</span><span>${chip(q.label, q.tone)}${r.quality_note ? ` <span class="cr-text" dir="auto">${esc(r.quality_note)}</span>` : ''}</span></div>`);
        if (r.reviewed_at) rows.push(`<div class="cr-kv"><span>Reviewed</span><span>${esc(fmtDateTime(r.reviewed_at))}${r.model ? ` · ${esc(MODEL_LABEL[r.model] || r.model)}` : ''}</span></div>`);
        if (r.status === 'too_short') rows.push('<p class="cr-muted">The transcript was too short to review, so nothing was sent for review.</p>');
        if (r.error) rows.push(`<p class="cr-error">${esc(r.error)}</p>`);
        const canRerun = !purged && !running;
        const why = purged ? 'The transcript was deleted, so the class cannot be reviewed again.' : running ? 'A review is running right now.' : '';
        return `<section class="panel-section cr-card" id="crReviewCard">
            <div class="panel-header"><h2 class="panel-title">Review</h2></div>
            <div class="panel-body">${rows.join('')}
                <div class="cr-actions"><button type="button" class="action-btn" data-cr-act="rerun"${canRerun && !m.rerunBusy ? '' : ' disabled'}>Re-run the review</button></div>
                <p class="field-hint">${esc(why || 'Re-running replaces the open flags with the new result. Flags someone already handled stay as they are.')}</p>
                ${m.rerunError ? `<p class="cr-error" id="crRerunError">${esc(m.rerunError)}</p>` : ''}
            </div></section>`;
    }
    // F2: the header counts the SAME set as the list row's chip (flags_open /
    // flags_total: every flag a re-run has not replaced — classreview.listReviews),
    // and names the replaced ones separately, since this card still shows them.
    function flagsCountText(flags) {
        const all = Array.isArray(flags) ? flags : [];
        const current = all.filter((f) => f.status !== 'superseded');
        const open = current.filter((f) => f.status === 'open').length;
        const replaced = all.length - current.length;
        const parts = [];
        if (current.length) parts.push(`${open} open · ${current.length} in all`);
        if (replaced) parts.push(`${replaced} replaced by a re-run`);
        return parts.join(' · ');
    }
    function flagsHtml(m) {
        const flags = (m.detail && Array.isArray(m.detail.flags)) ? m.detail.flags : [];
        const order = { open: 0, confirmed: 1, dismissed: 2, superseded: 3 };
        const sorted = flags.slice().sort((a, b) => ((order[a.status] ?? 9) - (order[b.status] ?? 9)) || ((a.minute ?? 0) - (b.minute ?? 0)));
        return `<section class="panel-section cr-card" id="crFlagsCard">
            <div class="panel-header"><h2 class="panel-title">Flags</h2><span class="cr-head-meta">${esc(flagsCountText(flags))}</span></div>
            <div class="panel-body">${sorted.length ? sorted.map((f) => flagHtml(f, m)).join('') : '<p class="cr-muted">Nothing was flagged in this class.</p>'}</div></section>`;
    }
    function detailHtml(m) {
        if (m.detailError) return `<div class="cr-back-row"><button type="button" class="action-btn" data-cr-act="back">← All class reviews</button></div><p class="cr-error" id="crDetailError">${esc(m.detailError)}</p>`;
        if (!m.detail) return '<div class="cr-back-row"><button type="button" class="action-btn" data-cr-act="back">← All class reviews</button></div><div class="loading-state"><div class="loading-spinner"></div><p>Loading the class…</p></div>';
        const a = m.detail.appointment || {};
        const canOpen = (m.areas === null || (Array.isArray(m.areas) && m.areas.indexOf('appointments') >= 0) || m.full) && a.exists !== false && a.id;
        return `<div class="cr-back-row"><button type="button" class="action-btn" data-cr-act="back">← All class reviews</button></div>
            <section class="panel-section no-top-margin cr-card" id="crHeadCard">
                <div class="panel-header"><h2 class="panel-title">Class ${esc(a.label || '')}</h2>
                    ${canOpen ? `<a class="action-btn" id="crOpenSession" href="/?appt=${encodeURIComponent(a.id)}">Open the session</a>` : ''}</div>
                <div class="panel-body">
                    <div class="cr-kv"><span>When</span><span>${esc(fmtWhen(a))}</span></div>
                    <div class="cr-kv"><span>Teacher</span><span>${a.teacher_name ? bdi(a.teacher_name) : '<span class="cr-muted">—</span>'}</span></div>
                    <div class="cr-kv"><span>${plural((a.student_names || []).length, 'Student', 'Students')}</span><span>${names(a.student_names)}</span></div>
                    ${a.exists === false ? '<p class="cr-notice" id="crDeletedSession">This session was deleted. Its review and flags are kept.</p>' : ''}
                </div></section>
            ${flagsHtml(m)}${reviewHtml(m)}${transcriptHtml(m.detail.transcript)}`;
    }
    function pageHtml(m) { return m.detailId ? detailHtml(m) : listHtml(m); }

    // "Minute 23" → WHICH line. A minute often holds several lines, so the line
    // that carries the quote (within ±2 minutes — the server's own matching window,
    // classreview.QUOTE_WINDOW_MIN) wins; else the first line at or after the minute.
    // Matching ignores Arabic diacritics, tatweel, case and spacing (captions vary).
    function normText(s) {
        return String(s == null ? '' : s).normalize('NFKC').replace(/[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, '')
            .replace(/\s+/g, ' ').trim().toLowerCase();
    }
    function targetSegment(segments, flag) {
        const segs = (Array.isArray(segments) ? segments : []).filter((s) => s && Number.isFinite(Number(s.minute)));
        if (!segs.length || !flag) return null;
        const m = Number(flag.minute);
        if (!Number.isFinite(m)) return null;
        const q = normText(flag.quote);
        if (q) {
            const hit = segs.find((s) => Math.abs(Number(s.minute) - m) <= 2 && (normText(s.text).includes(q) || (normText(s.text).length > 8 && q.includes(normText(s.text)))));
            if (hit) return hit;
        }
        return segs.find((s) => Number(s.minute) >= m) || segs[segs.length - 1];
    }

    // The keeping-period box → the PUT body. Every check is the SERVER's (its 400
    // names the field and is shown verbatim): a whole number goes as a number,
    // anything else exactly as typed, so the server — not the panel — says what
    // is wrong with it.
    function daysBodyFrom(raw) {
        const t = String(raw == null ? '' : raw).trim();
        return { transcript_days: /^-?\d{1,6}$/.test(t) ? Number(t) : t };
    }

    const PURE = {
        REVIEW_STATUS, QUALITY, CATEGORY_LABEL, CONFIDENCE, FLAG_STATUS, ROLE_LABEL, MODEL_LABEL, MODELS, REVIEW_SWITCH,
        FLAG_ACTIONS, NOTE_MIN, NOTE_MAX, DISMISS_NOTE_NEEDED, NOTE_TOO_LONG, UNVERIFIED_TEXT,
        UNVERIFIED_NEAR_TEXT, PURGED_TEXT, unverifiedText, flagsCountText,
        DAYS_MIN, DAYS_MAX, PRIVACY_DAYS, UNVERIFIED_STT_TEXT, UNVERIFIED_NEAR_STT_TEXT, CLASSROOM_SOURCE_LABEL, CLASSROOM_HINT,
        UNCLEAR_LABEL, UNCLEAR_TITLE, GENERAL_SETTINGS_HINT, GENERAL_EMPTY_ALL,
        sourcesOf, settingsHint, keepHint, daysWarning, emptyAllText, isClassroom, daysBodyFrom,
        esc, checkFlagNote, normText, targetSegment, flagsChip, settingsHtml, rowHtml, listHtml, flagHtml, segmentHtml, transcriptHtml,
        reviewHtml, flagsHtml, detailHtml, pageHtml,
    };
    if (typeof module !== 'undefined' && module.exports && typeof window === 'undefined') { module.exports = PURE; return; }

    // ══════════════════════════════ the DOM layer ══════════════════════════════
    const window_ = root;
    const document_ = root.document;
    if (!document_ || window_.JamClassReviews) return;
    const $ = (id) => document_.getElementById(id);
    const POLL_MS = 10000;
    const POLL_GIVE_UP_MS = 5 * 60 * 1000;
    const SEARCH_DEBOUNCE_MS = 350;

    const model = {
        full: false, areas: null,
        filter: 'flagged', q: '', list: null, listError: '',
        detailId: null, detail: null, detailError: '', flagAct: {}, rerunBusy: false, rerunError: '',
        settings: null, settingsBusy: false, settingsError: '', settingsLoadError: '', daysDraft: null,
    };
    let wired = null;
    let listSeq = 0;
    let detailSeq = 0;
    let searchTimer = null;
    let pollTimer = null;
    let pollStarted = 0;

    function gotoLogin() {
        const here = window_.location.pathname + window_.location.search;
        const next = here && here !== '/' ? '?next=' + encodeURIComponent(here) : '';
        window_.location.href = '/login' + next;
    }
    async function call(method, url, body) {
        const opts = { method, headers: {}, cache: 'no-store' };
        if (body !== undefined) { opts.headers['Content-Type'] = 'application/json'; opts.body = JSON.stringify(body); }
        const res = await fetch(url, opts);
        if (res.status === 401) { gotoLogin(); throw new Error('unauthorized'); }
        let json = null;
        try { json = await res.json(); } catch (_) { /* not JSON */ }
        return { ok: res.ok, status: res.status, json };
    }
    const errOf = (r, fallback) => (r && r.json && r.json.error) || fallback;
    function toast(message, kind) {
        const host = $('toastHost');
        if (!host) return;
        const el = document_.createElement('div');
        el.className = 'toast' + (kind ? ' toast-' + kind : '');
        el.textContent = message;
        host.appendChild(el);
        while (host.children.length > 3) host.removeChild(host.firstChild);
        window_.requestAnimationFrame(() => el.classList.add('show'));
        setTimeout(() => { el.classList.remove('show'); setTimeout(() => { if (el.parentNode) el.remove(); }, 300); }, 5200);
    }
    function onErr(err) { if (err && err.message !== 'unauthorized') toast('Could not reach the server.', 'warn'); }
    function viewActive() { const v = $('view-classreviews'); return !!(v && v.classList.contains('active')); }

    function host() {
        const h = $('classReviewsRoot');
        if (h && wired !== h) {
            h.addEventListener('click', onClick);
            h.addEventListener('input', onInput);
            h.addEventListener('change', onChange);
            h.addEventListener('submit', onSubmit);
            wired = h;
        }
        return h;
    }
    function headerCount() {
        const el = $('classReviewsCount');
        if (!el) return;
        const n = model.list && Array.isArray(model.list.reviews) ? model.list.reviews.length : null;
        el.textContent = n == null ? '—' : `${n} ${plural(n, 'class', 'classes')}`;
    }
    // Re-render keeping the search box and any half-typed flag note.
    function render() {
        const h = host();
        if (!h) return;
        const search = $('crSearch');
        const searchFocus = search && document_.activeElement === search;
        const caret = search ? search.selectionStart : null;
        // What is IN the box wins over model.q: the list answers a search the
        // operator may already have typed past (the debounce), and a repaint
        // must never eat those keystrokes.
        const searchVal = search ? search.value : null;
        const noteFocus = document_.activeElement && document_.activeElement.dataset ? document_.activeElement.dataset.crNote : null;
        const daysFocus = !!document_.activeElement && document_.activeElement.id === 'crTranscriptDays';
        h.innerHTML = pageHtml(model);
        if (daysFocus) { const d = $('crTranscriptDays'); if (d && !d.disabled) d.focus(); }
        const s2 = $('crSearch');
        if (s2 && searchVal != null) s2.value = searchVal;
        if (searchFocus && s2) { s2.focus(); try { s2.setSelectionRange(caret, caret); } catch (_) { /* type=search */ } }
        if (noteFocus) { const t = h.querySelector(`[data-cr-note="${CSS.escape(noteFocus)}"]`); if (t) { t.focus(); t.setSelectionRange(t.value.length, t.value.length); } }
        headerCount();
    }

    async function loadAccess() {
        try {
            const r = await call('GET', '/api/admin/me');
            if (r.ok && r.json) {
                model.full = r.json.full_access === true;
                model.areas = Array.isArray(r.json.areas) ? r.json.areas.slice() : null;
            }
        } catch (e) { if (e && e.message === 'unauthorized') throw e; }
    }
    // Run 61: every `reviews` holder reads the settings (the card is read-only
    // unless the answer says can_edit) — no longer the Meet bot's status.
    async function loadSettings() {
        let r = null;
        try { r = await call('GET', '/api/class-review-settings'); } catch (e) { if (e && e.message === 'unauthorized') throw e; }
        if (r && r.ok && r.json && r.json.settings) { model.settings = r.json; model.settingsLoadError = ''; return; }
        model.settings = null;
        model.settingsLoadError = errOf(r, 'Could not load the review settings.');
    }
    async function loadList() {
        const seq = ++listSeq;
        const p = new URLSearchParams();
        if (model.filter === 'flagged') p.set('flagged', '1');
        if (model.q) p.set('q', model.q);
        const qs = p.toString();
        let r = null;
        try { r = await call('GET', '/api/class-reviews' + (qs ? '?' + qs : '')); } catch (e) { onErr(e); return; }
        if (seq !== listSeq) return;   // a newer search answered first
        if (!r.ok) { model.listError = errOf(r, 'Could not load the class reviews.'); model.list = null; }
        else { model.listError = ''; model.list = r.json || { reviews: [] }; }
        render();
    }
    async function loadDetail(id) {
        const seq = ++detailSeq;
        let r = null;
        try { r = await call('GET', `/api/class-reviews/${encodeURIComponent(id)}`); } catch (e) { onErr(e); return; }
        if (seq !== detailSeq || model.detailId !== id) return;
        if (!r.ok) { model.detailError = errOf(r, r.status === 404 ? 'There is no review for this class.' : 'Could not load the review.'); model.detail = null; }
        else { model.detailError = ''; model.detail = r.json || {}; }
        render();
        maybePoll();
    }
    // While a review is pending/running and the class is on screen, look again.
    function stopPoll() { if (pollTimer) { clearTimeout(pollTimer); pollTimer = null; } }
    function maybePoll() {
        stopPoll();
        const st = model.detail && model.detail.review && model.detail.review.status;
        if (st !== 'running' && st !== 'pending') { pollStarted = 0; return; }
        if (!pollStarted) pollStarted = Date.now();
        if (Date.now() - pollStarted > POLL_GIVE_UP_MS) return;
        const id = model.detailId;
        pollTimer = setTimeout(() => {
            pollTimer = null;
            if (!viewActive() || model.detailId !== id) return;
            // never repaint under someone writing a note
            if (Object.keys(model.flagAct).length) { maybePoll(); return; }
            loadDetail(id).catch(onErr);
        }, POLL_MS);
    }

    async function show() {
        if (!host()) return;
        await loadAccess();
        if (window_.__jamReviewPending) { model.detailId = String(window_.__jamReviewPending); window_.__jamReviewPending = null; model.detail = null; }
        render();
        const jobs = [loadSettings().then(render).catch(() => {}), loadList()];
        if (model.detailId) jobs.push(loadDetail(model.detailId));
        await Promise.all(jobs);
    }
    function openReview(id) {
        if (!id) return;
        model.detailId = String(id);
        model.detail = null; model.detailError = ''; model.flagAct = {}; model.rerunError = '';
        if (!viewActive()) {
            // admin.js's hashchange handler switches tabs (and refuses an account
            // without `reviews` with its own "no access" line); its switchView
            // calls show(), which loads this class.
            if ((window_.location.hash || '').replace('#', '') === 'classreviews') show().catch(onErr);
            else window_.location.hash = 'classreviews';
            return;
        }
        render();
        window_.scrollTo(0, 0);
        loadDetail(model.detailId).catch(onErr);
    }

    // ── writes ──
    async function flagGo(id) {
        const act = model.flagAct[id];
        if (!act || act.busy) return;
        const ta = host().querySelector(`[data-cr-note="${CSS.escape(id)}"]`);
        if (ta) act.note = ta.value;
        const problem = checkFlagNote(act.action, act.note);
        if (problem) { act.error = problem; render(); return; }
        act.busy = true; act.error = ''; render();
        let r = null;
        try { r = await call('POST', `/api/class-reviews/flags/${encodeURIComponent(id)}`, { action: act.action, note: String(act.note || '').trim() }); } catch (e) { onErr(e); }
        act.busy = false;
        if (!r || !r.ok) {
            act.error = errOf(r, 'The flag could not be updated.');
            if (r && r.status === 409) { delete model.flagAct[id]; toast(act.error, 'warn'); await loadDetail(model.detailId); return; }
            render();
            return;
        }
        delete model.flagAct[id];
        toast(act.action === 'dismiss' ? 'Flag dismissed.' : 'Flag confirmed.');
        await loadDetail(model.detailId);
        loadList().catch(() => {});
    }
    async function rerun() {
        if (model.rerunBusy || !model.detailId) return;
        model.rerunBusy = true; model.rerunError = ''; render();
        let r = null;
        try { r = await call('POST', `/api/class-reviews/${encodeURIComponent(model.detailId)}/rerun`); } catch (e) { onErr(e); }
        model.rerunBusy = false;
        if (!r || !r.ok) { model.rerunError = errOf(r, 'The review could not be started again.'); render(); return; }
        toast('The review is running again.');
        pollStarted = 0;
        await loadDetail(model.detailId);
    }
    // A PARTIAL body ({ review } | { review_model } | { transcript_days }). The
    // 200 answer IS the settings payload (the GET's shape); a refusal's `error`
    // is shown exactly as the server wrote it.
    async function putSetting(patch) {
        if (model.settingsBusy) return;
        model.settingsBusy = true; model.settingsError = ''; render();
        let r = null;
        try { r = await call('PUT', '/api/class-review-settings', patch); } catch (e) { onErr(e); }
        model.settingsBusy = false;
        if (!r || !r.ok || !r.json || !r.json.settings) { model.settingsError = errOf(r, 'The change could not be saved.'); render(); return; }
        model.settings = r.json;
        model.settingsLoadError = '';
        if (Object.prototype.hasOwnProperty.call(patch, 'transcript_days')) model.daysDraft = null;
        toast('Saved.');
        render();
    }
    function gotoMinute(minute, flagId) {
        const h = host();
        const segs = Array.from(h.querySelectorAll('.cr-seg[data-cr-minute]'));
        if (!segs.length) { toast('The transcript is not available.', 'warn'); return; }
        const d = model.detail || {};
        const flag = (d.flags || []).find((f) => f.id === flagId) || { minute };
        const seg = targetSegment(d.transcript && d.transcript.segments, flag);
        const target = (seg && h.querySelector(`#crSeg-${CSS.escape(String(seg.seq))}`))
            || segs.find((s) => Number(s.dataset.crMinute) >= minute) || segs[segs.length - 1];
        target.scrollIntoView({ block: 'center', behavior: 'smooth' });
        target.classList.add('cr-seg-hit');
        setTimeout(() => target.classList.remove('cr-seg-hit'), 2600);
    }

    function onClick(ev) {
        const open = ev.target.closest('[data-cr-open]');
        if (open) { openReview(open.dataset.crOpen); return; }
        const t = ev.target.closest('[data-cr-act]');
        if (!t || t.disabled) return;
        const act = t.dataset.crAct;
        if (act === 'back') {
            stopPoll(); pollStarted = 0;
            model.detailId = null; model.detail = null; model.detailError = ''; model.flagAct = {}; model.rerunError = '';
            render(); window_.scrollTo(0, 0);
            loadList().catch(onErr);
        } else if (act === 'filter') {
            const v = t.dataset.crVal;
            if (v === model.filter) return;
            model.filter = v === 'all' ? 'all' : 'flagged';
            model.list = null; render();
            loadList().catch(onErr);
        } else if (act === 'goto') gotoMinute(Number(t.dataset.crMinute), t.dataset.crFlag);
        else if (act === 'flag-open') {
            const id = t.dataset.crFlag;
            model.flagAct[id] = { action: t.dataset.crAction, note: '', busy: false, error: '' };
            render();
            const ta = host().querySelector(`[data-cr-note="${CSS.escape(id)}"]`); if (ta) ta.focus();
        } else if (act === 'flag-cancel') { delete model.flagAct[t.dataset.crFlag]; render(); }
        else if (act === 'flag-go') flagGo(t.dataset.crFlag).catch(onErr);
        else if (act === 'rerun') rerun().catch(onErr);
        else if (act === 'review-switch') {
            const v = t.dataset.crVal;
            const p = model.settings;
            if (!p || p.can_edit !== true || !p.settings || p.settings.review === v || !REVIEW_SWITCH.includes(v)) return;
            putSetting({ review: v }).catch(onErr);
        }
    }
    // Save is live only while the box holds something other than the stored
    // value — toggled in place (a repaint would steal the caret).
    function syncDaysSave(input) {
        const btn = $('crDaysSave');
        if (btn) btn.disabled = model.settingsBusy || String(input.value).trim() === String(input.dataset.crStored);
    }
    function onSubmit(ev) {
        const f = ev.target;
        if (!f || f.id !== 'crDaysForm') return;
        ev.preventDefault();
        const p = model.settings;
        const box = $('crTranscriptDays');
        if (!p || p.can_edit !== true || !box || model.settingsBusy) return;
        if (String(box.value).trim() === String(box.dataset.crStored)) return;
        model.daysDraft = box.value;
        putSetting(daysBodyFrom(box.value)).catch(onErr);
    }
    function onInput(ev) {
        const t = ev.target;
        if (t.id === 'crTranscriptDays') {
            model.daysDraft = t.value;
            if (model.settingsError) { model.settingsError = ''; const e = $('crSettingsError'); if (e) e.remove(); }
            syncDaysSave(t);
            return;
        }
        if (t.id === 'crSearch') {
            if (searchTimer) clearTimeout(searchTimer);
            searchTimer = setTimeout(() => { model.q = t.value.trim(); loadList().catch(onErr); }, SEARCH_DEBOUNCE_MS);
            return;
        }
        const id = t.dataset && t.dataset.crNote;
        if (id && model.flagAct[id]) {
            model.flagAct[id].note = t.value;
            if (model.flagAct[id].error) {
                model.flagAct[id].error = '';
                const e = host().querySelector(`[data-cr-flag-error="${CSS.escape(id)}"]`); if (e) e.textContent = '';
            }
        }
    }
    function onChange(ev) {
        const t = ev.target;
        if (t.dataset && t.dataset.crSet === 'review_model' && MODELS.includes(t.value)
            && model.settings && model.settings.can_edit === true) putSetting({ review_model: t.value }).catch(onErr);
    }

    function init() {
        if (viewActive()) show().catch(onErr);
        else if (window_.__jamReviewPending) {
            // the deep link parked an id before this file ran and the view is not
            // up yet — openReview switches to it.
            const id = window_.__jamReviewPending; window_.__jamReviewPending = null;
            openReview(id);
        }
    }
    window_.JamClassReviews = {
        show() { show().catch(onErr); },
        openReview(id) { openReview(id); },
        _model: model,
    };
    if (document_.readyState === 'loading') document_.addEventListener('DOMContentLoaded', init); else init();
})(typeof window !== 'undefined' ? window : globalThis);
