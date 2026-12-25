/* ═══════════════════════════════════════════════════════════════════════════
   staffmeetings.js — the Staff meetings tab (Run 65, E2c — BBB program).
   Plan: planning/plan-run65.md §8 + §19 (A1–A12, binding); the seam is
   planning/bbb-contract.md R65.E1.5 (the payloads E2b serves, as E1 built them).

   A SELF VIEW. Every staff account opens it (admin.js VIEW_AREAS.meetings = []
   + SELF_VIEWS): its own invitations come from GET /api/my-meetings and its Join
   from POST /api/my-meetings/:id/join — both `self: true` map rows. An account
   holding Teachers (or full access) ALSO gets All meetings, one meeting's page
   and the booking form (the eight /api/staff-meetings rows, need: teachers).
   That second half is decided HERE from GET /api/admin/me (the tags.js /
   classreviews.js precedent), never reasoned about; the server is the gate.

   ── WHAT LIVES HERE (no modal — the tab pages itself, the classreviews.js shape)
   • List: My meetings (cards — title, when, length, state, who booked it, who is
     invited, notes, the recording, Join) and, for Teachers/full access, All
     meetings (Upcoming / Past / Cancelled / All, search by title, + New meeting).
   • One meeting (Teachers/full access): the facts, the invitees, the room (in it
     now / ended / closed automatically), who joined and for how long, the
     recording (the classroom server's own state, R60.4, + "Only one person
     joined — not kept"), the Calendar line, the history, and Join · Edit ·
     Cancel meeting… · Recheck. There is NO Delete (amendment A5).
   • The form (book / edit): title, date + start time, length, invitees (staff,
     team managers, teachers WITH a portal login — how many are left out is said,
     O3), cap 40 with a cameras-off note above 15 (O4), Record (default ON), notes.

   ── TIME ──
   Run 68 (owner: "all the timing should be based on kuwait timing"): the date +
   start time is a datetime-local read as KUWAIT wall time, whatever zone this
   browser is set to — the same helper the appointment form uses
   (public/admin/kwtime.js: KwTime.toInput / KwTime.fromInput). Every time shown
   is formatted the panel's way (en-GB, Kuwait time — KwTime.fmt). Before Run 68
   both followed the browser's clock (R16's "Kuwait date+time helper" did not
   exist yet), so a staff member abroad booked meetings in his own zone.

   ── JOIN ──
   POST {} as JSON with X-Requested-With (the server refuses anything else before
   it reads a row). The URL is OPENED, never printed, copied or stored, through
   admin.js's own opener (window.JamRoom.openRoomUrl — the native-app branch and
   the blocked-pop-up answer included). A blocked tab turns the button into
   "Open the meeting ↗" and its NEXT tap opens it first (the wireRoomJoin rule);
   the URL is dropped after 60 s (it dies with the room instance). A refusal
   prints the server's own sentence under the button. Whether Join is offered is
   computed against the SERVER clock (server_now) and repainted every 30 s while
   the tab is open — no request is made by that repaint.

   ── NOTHING AT BOOT ──
   No request is made until the tab is shown (switchView → show()) or a
   /?meeting= link is followed (open()). admin.js parks that id in
   window.__jamMeetingPending when this deferred file has not run yet.

   ── XSS ──
   Titles, notes and names are typed by staff: every one reaches innerHTML through
   esc(); titles and notes carry dir="auto" + `unicode-bidi: plaintext` (an Arabic
   title reads right to left inside this English page) and names are <bdi>.
   Recording links are written as href only after an http(s) check.

   The PURE layer is exported to Node for student-app/tests/run65-panel.test.js.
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
    const MIN = 60 * 1000;
    const HOUR = 60 * MIN;
    // Kuwait wall time (Run 68). The browser has window.KwTime (admin.html loads
    // /kwtime.js before every deferred module); Node — the PURE layer's tests —
    // requires the same file.
    const KwTime = root.KwTime || (typeof require === 'function' ? require('./kwtime.js') : null);

    // The server's limits (staffmeetings.js constants — the server re-checks all).
    const TITLE_MAX = 120;
    const NOTES_MAX = 2000;
    const REASON_MAX = 500;
    const LEN_MIN = 15;
    const LEN_MAX = 240;
    const MAX_INVITEES = 40;
    const CAMERAS_NOTE_ABOVE = 15;           // O4: the soft note above 15 invitees
    const JOIN_GRACE_MIN = 60;               // the room closes this long after the end
    const LEN_PRESETS = [30, 45, 60, 90, 120];
    const DEFAULT_LEN = 60;
    const REC_STALE_MS = 30 * MIN;           // R60.4: Recheck on a state that has not moved for 30 min
    const READY_TTL_MS = 60 * 1000;          // a join URL dies with the room instance
    const TICK_MS = 30 * 1000;

    // D6 — the derived state the server sends. An unknown id renders raw (the
    // Run 19 rule: loud, never "Upcoming").
    const STATE = Object.freeze({
        upcoming: { label: 'Upcoming', tone: 'off' },
        open: { label: 'Open now', tone: 'live' },
        live: { label: 'In progress', tone: 'live' },
        ended: { label: 'Ended', tone: 'ok' },
        missed: { label: 'Not held', tone: 'warn' },
        cancelled: { label: 'Cancelled', tone: 'bad' },
    });
    const KIND_LABEL = Object.freeze({ staff: 'Staff', manager: 'Team manager', teacher: 'Teacher' });
    const GROUPS = Object.freeze([
        { kind: 'staff', label: 'Staff' },
        { kind: 'manager', label: 'Team managers' },
        { kind: 'teacher', label: 'Teachers' },
    ]);
    const SCOPES = Object.freeze([['upcoming', 'Upcoming'], ['past', 'Past'], ['cancelled', 'Cancelled'], ['all', 'All']]);

    // R60.4's words, the meeting's own where they differ: a meeting has no
    // student, so a discarded recording says why in meeting words (D8 / O5).
    const REC_HEAD = '🏫 Recorded in the Jam3ah classroom';
    const REC_SERVER_TEXT = Object.freeze({
        none: 'waiting for the classroom server',
        processing: 'being prepared on the server',
        ready: 'ready on the server — uploading next',
        uploading: 'uploading to Drive',
        uploaded: 'checking the upload',
        delivered: 'delivered',
        discarded: 'not kept',
        no_media: 'the room produced no recording',
        failed: 'could not be prepared on the server',
        deleted: 'server copy deleted',
    });
    const REC_FINAL = ['discarded', 'no_media', 'deleted'];
    // States in which the meeting is not over — its recording, if any, is still being made.
    const NOT_OVER = ['upcoming', 'open', 'live'];
    const REC_UNREQUESTED = 'Unrequested agent action';

    // Panel copy (English only — Run 22 D-A1).
    const T = Object.freeze({
        mine: 'My meetings',
        mineHint: 'Meetings you are invited to. Join from here when the room is open.',
        mineEmpty: 'You are not invited to any meeting.',
        zeroAreas: 'Your account has no other sections enabled yet. Ask an administrator for access.',
        all: 'All meetings',
        newBtn: '+ New meeting',
        // = staffmeetings.js CONFLICT.no_classroom (the 409 a booking would answer).
        noClassroom: 'Staff meetings need the Jam3ah classroom, which is not set up on this server.',
        search: 'Search by title',
        allEmpty: { upcoming: 'No upcoming meetings.', past: 'No past meetings.', cancelled: 'No cancelled meetings.', all: 'No meetings yet.' },
        noMatch: 'Nothing matches.',
        loading: 'Loading…',
        loadFail: 'Could not load the meetings.',
        details: 'Details →',
        bookedBy: 'Booked by',
        with: 'With',
        notes: 'Notes',
        invitedChip: 'Invited',
        recordedChip: '● Recorded',
        notRecordedChip: 'Not recorded',
        join: 'Join meeting',
        joining: 'Joining…',
        joinReady: 'Open the meeting ↗',
        joinBlocked: 'Your browser blocked the new tab — press "Open the meeting" to go in.',
        joinFailed: 'Could not open the meeting — try again.',
        joinNoAccess: 'This account cannot join this meeting.',
        opensAt: (time) => `Entry opens at ${time}`,
        over: 'This meeting is over.',
        roomRefused: 'The meeting room could not take you in — press "Join meeting" to try again.',
        goneMine: 'This meeting was cancelled or you are no longer invited.',
        goneAll: 'There is no such meeting.',
        recorded: 'This meeting is recorded.',
        notRecorded: 'This meeting is not recorded.',
        preparing: 'The recording is being prepared.',
        notKept: 'No recording was kept.',
        recordedLater: 'This meeting is recorded. The recording appears here after the meeting, if at least two people met.',
        cancelledNoRec: 'No recording — the meeting was cancelled.',
        alone: 'Only one person joined — not kept',
        recording: 'Recording',
        part: (n) => `Part ${n} ↗`,
        whole: 'Watch the recording ↗',
        deletedPart: (n) => `Part ${n} — deleted from the server`,
        deletedWhole: 'The recording was deleted from the server.',
        linkWarn: '⚠ Anyone with this link can watch this meeting’s recording — share it only on purpose.',
        linksHidden: 'The recording is ready. Only the people invited and full-access admins can open its link.',
        back: '← All meetings',
        edit: 'Edit',
        cancelOpen: 'Cancel meeting…',
        cancelReason: 'Why is it cancelled? (optional)',
        cancelNote: 'Everyone invited is told it is cancelled. A cancelled meeting cannot be opened again.',
        cancelKeep: 'Keep it',
        cancelGo: 'Cancel the meeting',
        cancelling: 'Cancelling…',
        cancelled: 'Meeting cancelled.',
        recheck: 'Recheck',
        rechecking: 'Checking…',
        booked: 'Meeting booked.',
        saved: 'Saved.',
        nothing: 'Nothing to save — no field was changed.',
        noServer: 'Could not reach the server.',
        formNew: 'New staff meeting',
        formEdit: 'Edit staff meeting',
        title: 'Title',
        titlePh: 'e.g. Weekly teachers meeting',
        when: 'Date and start time',
        whenTz: 'Kuwait time (UTC+3), whatever time zone this device is set to.',
        heldStart: 'This meeting’s room has already been opened — its start time can no longer change.',
        length: 'Length',
        custom: 'Custom…',
        customPh: `Minutes (${LEN_MIN}–${LEN_MAX})`,
        invited: 'Invited',
        peopleSearch: 'Search people',
        selectAll: 'Select all',
        cannotJoin: 'cannot join now',
        camerasNote: 'Large meetings load the classroom server — ask people to keep cameras off unless needed.',
        record: 'Record this meeting',
        recordHint: 'Saved to the instructor Drive, folder Jam3ah Staff Meetings; anyone with the link can watch it.',
        recordHeld: 'A change applies the next time the room is opened; a room already running keeps its setting.',
        notesOpt: 'Notes (optional)',
        book: 'Book the meeting',
        save: 'Save',
        formCancel: 'Cancel',
        peopleEmpty: 'Nobody can be invited yet.',
        peopleFail: 'Could not load the people who can be invited.',
    });
    // The server's own 400 sentences (staffmeetings.js ERR) — the form checks the
    // same rules first so a mistake is named before a round trip; the server's
    // answer is shown verbatim whatever it says.
    const ERR = Object.freeze({
        title: `Enter a title (up to ${TITLE_MAX} characters).`,
        starts_at: 'Choose a valid date and start time.',
        duration: `Length must be between ${LEN_MIN} and ${LEN_MAX} minutes.`,
        invitees_min: 'Invite at least one person.',
        invitees_max: `Invite at most ${MAX_INVITEES} people.`,
        notes: `Notes are too long (up to ${NOTES_MAX} characters).`,
        reason: `The reason is too long (up to ${REASON_MAX} characters).`,
    });

    // ── formatting (the panel's way: en-GB, Kuwait time — Run 68) ──
    function msOf(v) {
        if (v === null || v === undefined || v === '') return NaN;
        const t = new Date(v).getTime();
        return Number.isFinite(t) ? t : NaN;
    }
    function fmtTime(iso) {
        const t = msOf(iso);
        if (!Number.isFinite(t)) return '';
        return KwTime.fmt(t, { hour: '2-digit', minute: '2-digit' });
    }
    function fmtDay(iso) {
        const t = msOf(iso);
        if (!Number.isFinite(t)) return '—';
        return KwTime.fmt(t, { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' });
    }
    function fmtDateTime(iso) {
        const t = msOf(iso);
        if (!Number.isFinite(t)) return '—';
        return KwTime.fmt(t, { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
    }
    function fmtWhen(m) {
        if (!m || !Number.isFinite(msOf(m.starts_at))) return '—';
        return m.ends_at ? `${fmtDay(m.starts_at)}, ${fmtTime(m.starts_at)} – ${fmtTime(m.ends_at)}` : `${fmtDay(m.starts_at)}, ${fmtTime(m.starts_at)}`;
    }
    function fmtLen(min) {
        const n = Number(min);
        return Number.isFinite(n) && n > 0 ? `${Math.round(n)} min` : '—';
    }
    function fmtDuration(ms) {
        const n = Number(ms);
        if (!Number.isFinite(n) || n <= 0) return '';
        const m = Math.round(n / MIN);
        if (m < 60) return `${m} min`;
        return `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`;
    }
    // Date → value for <input type="datetime-local"> in KUWAIT wall time (Run 68)
    // — the same helper the appointment form uses (admin.js toKwInput). The name
    // is kept: the PURE layer exports it.
    function toLocalInput(v) {
        const t = msOf(v);
        if (!Number.isFinite(t)) return '';
        return KwTime.toInput(t);
    }
    // The datetime-local value → ISO, read as KUWAIT wall time (KwTime.fromInput,
    // as the appointment form does since Run 68), or '' when it is not a date.
    function fromLocalInput(value) {
        const d = KwTime.fromInput(String(value || '').trim());
        return isNaN(d.getTime()) ? '' : d.toISOString();
    }
    function plural(n, one, many) { return Number(n) === 1 ? one : many; }

    function chip(label, tone) { return `<span class="sm-chip sm-chip-${escAttr(tone || 'off')}">${esc(label)}</span>`; }
    function stateChip(state) {
        const s = STATE[state] || { label: String(state || '—'), tone: 'off' };
        return chip(s.label, s.tone);
    }
    function namesHtml(list, max) {
        const arr = (Array.isArray(list) ? list : []).filter((p) => p && String(p.name || '').trim() !== '');
        if (!arr.length) return '<span class="sm-muted">—</span>';
        const cap = Number.isFinite(max) ? max : arr.length;
        const shown = arr.slice(0, cap).map((p) => bdi(p.name)).join(', ');
        return arr.length > cap ? `${shown} <span class="sm-muted">+${arr.length - cap} more</span>` : shown;
    }

    // ── Join: what to offer, decided on the SERVER's clock ──
    // → { show, can, opensAt?, over? }. `m` is a person-list card (state, opens_at,
    // closes_at) or the management detail (+ status, i_am_invited).
    function joinInfo(m, nowMs, needsInvite) {
        if (!m || m.state === 'cancelled' || m.status === 'cancelled') return { show: false, can: false };
        if (needsInvite && m.i_am_invited !== true) return { show: false, can: false };
        if (m.state === 'live') return { show: true, can: true };
        const opens = msOf(m.opens_at);
        const closes = msOf(m.closes_at);
        if (Number.isFinite(closes) && nowMs > closes) return { show: false, can: false, over: true };
        if (Number.isFinite(opens) && nowMs < opens) return { show: true, can: false, opensAt: m.opens_at };
        return { show: true, can: true };
    }
    // js = the per-meeting join state { busy, ready, msg } (model.join[id]).
    function joinHtml(m, js, nowMs, opts) {
        const o = opts || {};
        const info = joinInfo(m, nowMs, !!o.needsInvite);
        const st = js || {};
        if (!info.show) return info.over && o.sayOver ? `<p class="sm-muted sm-join-note">${esc(T.over)}</p>` : '';
        const label = st.busy ? T.joining : (st.ready ? T.joinReady : T.join);
        const disabled = st.busy || (!info.can && !st.ready);
        const btnId = o.id ? ` id="${escAttr(o.id)}"` : '';
        const note = !info.can && info.opensAt ? `<span class="sm-muted sm-join-opens">${esc(T.opensAt(fmtTime(info.opensAt)))}</span>` : '';
        return `<div class="sm-join-row"><button type="button" class="action-btn gdrive-btn sm-join"${btnId} data-sm-act="join" data-sm-id="${escAttr(m.id)}"${disabled ? ' disabled' : ''}>${esc(label)}</button>${note}</div>`
            + (st.msg ? `<p class="sm-join-msg" role="status">${esc(st.msg)}</p>` : '');
    }

    // ── recordings ──
    function safeUrl(u) { return typeof u === 'string' && /^https?:\/\//i.test(u) ? u : ''; }
    function linksHtml(links) {
        const list = (Array.isArray(links) ? links : []).filter((l) => l && (l.deleted_at || safeUrl(l.url)));
        if (!list.length) return '';
        const one = list.length === 1;
        // A part deleted from the server (retention) keeps its number but has no link (it would land on a 410).
        if (list.every((l) => l.deleted_at)) return `<p class="sm-muted">${esc(T.deletedWhole)}</p>`;
        const items = list.map((l, i) => {
            if (l.deleted_at) return `<span class="sm-muted">${esc(T.deletedPart(i + 1))}</span>`;
            const dur = fmtDuration(l.duration_ms);
            return `<a class="sm-rec-link" href="${escAttr(safeUrl(l.url))}" target="_blank" rel="noopener noreferrer">${esc(one ? T.whole : T.part(i + 1))}</a>${dur ? ` <span class="sm-muted">${esc(dur)}</span>` : ''}`;
        }).join('<span class="sm-sep" aria-hidden="true"> · </span>');
        return `<div class="sm-rec-links">${items}</div><p class="sm-rec-warn">${esc(T.linkWarn)}</p>`;
    }
    // A card's recording line (the person shape: recording.state + links).
    function personRecordingHtml(m) {
        const rec = (m && m.recording) || {};
        const links = linksHtml(rec.links);
        if (links) return `<div class="sm-rec"><span class="sm-label">${esc(T.recording)}</span>${links}</div>`;
        if (m.state === 'cancelled') return '';
        // Before and DURING the meeting the server already reads `processing` once the
        // room has been opened (held) — "being prepared" would describe a file that does
        // not exist yet. Until the meeting is over it is simply "recorded".
        if (NOT_OVER.includes(m.state) && rec.state !== 'not_recorded' && rec.state !== 'ready') return `<p class="sm-rec-line">${esc(T.recorded)}</p>`;
        switch (rec.state) {
            case 'none': return `<p class="sm-rec-line">${esc(m.record === false ? T.notRecorded : T.recorded)}</p>`;
            case 'not_recorded': return `<p class="sm-rec-line">${esc(T.notRecorded)}</p>`;
            case 'processing': return `<p class="sm-rec-line">${esc(T.preparing)}</p>`;
            case 'not_kept': return `<p class="sm-rec-line sm-muted">${esc(T.notKept)}</p>`;
            case 'ready': return `<p class="sm-rec-line">${esc(T.linksHidden)}</p>`;
            default: return '';
        }
    }
    function recServerOf(d) {
        const rs = d && d.recording_server;
        return rs && typeof rs === 'object' && typeof rs.state === 'string' ? rs : null;
    }
    function recServerStateText(rs) {
        if (!rs) return '';
        if (rs.state === 'discarded') {
            if (rs.discard_reason === 'alone') return T.alone;
            if (rs.discard_reason === 'no_media') return REC_SERVER_TEXT.no_media;
        }
        return REC_SERVER_TEXT[rs.state] || String(rs.state);
    }
    function recCopyText(rs) {
        if (!rs) return '';
        if (rs.deleted_at) return `server copy deleted at ${fmtTime(rs.deleted_at)}`;
        if (rs.delete_after) return `server copy is deleted at ${fmtTime(rs.delete_after)}`;
        return '';
    }
    // R60.4: Recheck on `failed`, on a non-empty error, and on a state that has
    // not moved for ~30 min (from the instance's last update, else the end).
    function recheckWanted(rs, d, nowMs) {
        if (!rs) return false;
        if (rs.state === 'failed' || String(rs.error || '') !== '') return true;
        if (!['none', 'processing', 'ready', 'uploading', 'uploaded'].includes(rs.state)) return false;
        const since = msOf(rs.updated_at || (d && d.ends_at));
        return Number.isFinite(since) && nowMs - since >= REC_STALE_MS;
    }
    // The management detail's Recording block. The server's `recording.state`
    // decides the plain lines (it already folds in the tick, the room's facts and
    // a discard); the classroom server's own block (R60.4) is added once the room
    // has an instance — except on a meeting the server says is not recorded,
    // where "waiting for the classroom server" would be a promise nothing keeps.
    function detailRecordingHtml(d, nowMs, busy) {
        const rec = (d && d.recording) || {};
        const rs = recServerOf(d);
        const parts = [];
        const links = linksHtml(rec.links);
        if (links) parts.push(links);
        else if (rec.state === 'ready') parts.push(`<p class="sm-rec-line">${esc(T.linksHidden)}</p>`);
        if (!links && rec.state === 'not_recorded') return `<p class="sm-rec-line">${esc(T.notRecorded)}</p>`;
        if (!links && d.status === 'cancelled') return `<p class="sm-rec-line sm-muted">${esc(T.cancelledNoRec)}</p>`;
        // Not over yet: the classroom server has nothing to say about a recording that is
        // still being made ("waiting for the classroom server" would read as a fault).
        if (!links && rec.state !== 'ready' && NOT_OVER.includes(d.state)) return `<p class="sm-rec-line">${esc(T.recordedLater)}</p>`;
        if (rs) {
            const cls = rs.state === 'failed' ? ' sm-rec-error' : (REC_FINAL.includes(rs.state) ? ' sm-muted' : '');
            const copy = recCopyText(rs);
            parts.push(`<p class="sm-rec-line sm-rec-head">${esc(REC_HEAD)}</p>`);
            if (rs.state !== 'delivered' || copy) {
                const text = rs.state === 'delivered' ? copy : recServerStateText(rs) + (copy && rs.state !== 'deleted' ? ` · ${copy}` : '');
                parts.push(`<p class="sm-rec-line${cls}">${rs.state === 'failed' ? '⚠ ' : ''}${esc(text)}</p>`);
            }
            const err = String(rs.error || '');
            if (err) parts.push(`<p class="sm-rec-line ${err.startsWith(REC_UNREQUESTED) ? 'sm-rec-error' : 'sm-muted'}">${err.startsWith(REC_UNREQUESTED) ? '⚠ ' : ''}${esc(err)}</p>`);
            if (recheckWanted(rs, d, nowMs)) {
                parts.push(`<div class="sm-actions"><button type="button" class="action-btn" id="smRecheckBtn" data-sm-act="recheck"${busy ? ' disabled' : ''}>${esc(busy ? T.rechecking : T.recheck)}</button></div>`);
            }
        } else if (!links && rec.state !== 'ready') {
            if (rec.state === 'not_kept') parts.push(`<p class="sm-rec-line sm-muted">${esc(T.notKept)}</p>`);
            else if (rec.state === 'processing') parts.push(`<p class="sm-rec-line">${esc(T.preparing)}</p>`);
            else parts.push(`<p class="sm-rec-line">${esc(T.recordedLater)}</p>`);
        }
        return parts.join('');
    }

    // ── the room (the detail's `room` block) ──
    function roomHtml(d) {
        const r = (d && d.room) || {};
        const lines = [];
        if (d.status === 'cancelled') return '';
        if (r.running) lines.push(`In the room now: ${Number(r.people) || 0} ${plural(r.people, 'person', 'people')}.`);
        else if (r.stale) lines.push(`Room status unknown — last seen at ${fmtTime(r.last_seen_at)}.`);
        else if (r.ended_at) lines.push(`Ended at ${fmtTime(r.ended_at)}.${r.overrun_ended_at ? ` Closed automatically ${JOIN_GRACE_MIN} minutes after the end.` : ''}`);
        else if (d.held) lines.push(d.state === 'live' ? 'The room has been opened.' : 'The room was opened.');
        else if (d.state === 'missed') lines.push('Nobody opened the room.');
        else lines.push(`Entry opens at ${fmtTime(d.opens_at)} and closes at ${fmtTime(d.closes_at)}, ${JOIN_GRACE_MIN} minutes after the end.`);
        let html = lines.map((l) => `<p class="sm-line">${esc(l)}</p>`).join('');
        const joined = Array.isArray(r.joined) ? r.joined : [];
        if (joined.length) {
            html += `<p class="sm-line">Joined: ${joined.map((p) => `${bdi(p.name)} (${esc(String(Number(p.minutes) || 0))} min)`).join(', ')}</p>`;
        } else if (d.held && !r.running) html += '<p class="sm-line sm-muted">Nobody was seen in the room.</p>';
        return html;
    }

    // ── the list page ──
    function cardHtml(m, ctx) {
        const c = ctx || {};
        const js = (c.join || {})[m.id];
        const kv = [];
        kv.push(`<div class="sm-kv"><span>${esc(T.bookedBy)}</span><span>${m.organizer ? bdi(m.organizer) : '—'}</span></div>`);
        kv.push(`<div class="sm-kv"><span>${esc(T.with)}</span><span>${namesHtml(m.invitees, 12)}</span></div>`);
        if (m.notes) kv.push(`<div class="sm-kv"><span>${esc(T.notes)}</span><span class="sm-text" dir="auto">${esc(m.notes)}</span></div>`);
        return `<li class="sm-card${c.hit === m.id ? ' sm-card-hit' : ''}" id="smCard-${escAttr(m.id)}" data-sm-card="${escAttr(m.id)}">
            <div class="sm-card-head">
                <div class="sm-card-title"><span class="sm-title sm-text" dir="auto">${esc(m.title)}</span>
                    <span class="sm-when">${esc(fmtWhen(m))} · ${esc(fmtLen(m.duration_min))}</span></div>
                <div class="sm-chips">${stateChip(m.state)}</div>
            </div>
            <div class="sm-card-body">${kv.join('')}${personRecordingHtml(m)}</div>
            <div class="sm-card-foot">${joinHtml(m, js, c.nowMs, { sayOver: false })}${c.canManage ? `<button type="button" class="link-like sm-details" data-sm-act="open" data-sm-id="${escAttr(m.id)}">${esc(T.details)}</button>` : ''}</div>
        </li>`;
    }
    function rowHtml(m) {
        const chips = [stateChip(m.state)];
        if (m.i_am_invited) chips.push(chip(T.invitedChip, 'live'));
        chips.push(m.record ? chip(T.recordedChip, 'off') : chip(T.notRecordedChip, 'off'));
        return `<li><button type="button" class="sm-row" data-sm-act="open" data-sm-id="${escAttr(m.id)}">
            <span class="sm-row-head"><span class="sm-title sm-text" dir="auto">${esc(m.title)}</span>
                <span class="sm-when">${esc(fmtWhen(m))} · ${esc(fmtLen(m.duration_min))}</span></span>
            <span class="sm-row-who"><span class="sm-muted">${esc(T.bookedBy)}</span> ${m.organizer ? bdi(m.organizer) : '—'}<br>
                <span class="sm-muted">${esc(String(Number(m.invitee_count) || 0))} invited:</span> ${namesHtml(m.invitees, 4)}</span>
            <span class="sm-chips">${chips.join('')}</span>
        </button></li>`;
    }
    function listPageHtml(m, nowMs) {
        let html = '';
        if (m.notice) html += `<p class="sm-notice" role="status">${esc(m.notice)}</p>`;
        if (m.zeroAreas) html += `<p class="sm-notice sm-notice-info" id="smZeroAreas">${esc(T.zeroAreas)}</p>`;
        // ── My meetings ──
        let mine;
        if (m.mineError) mine = `<p class="sm-error">${esc(m.mineError)}</p>`;
        else if (!m.mine) mine = `<p class="sm-muted">${esc(T.loading)}</p>`;
        else if (!m.mine.length) mine = `<p class="sm-muted sm-empty">${esc(T.mineEmpty)}</p>`;
        else mine = `<ul class="sm-cards" id="smMineList">${m.mine.map((x) => cardHtml(x, { join: m.join, nowMs, canManage: m.canManage, hit: m.hitId })).join('')}</ul>`;
        html += `<section class="panel-section no-top-margin sm-card-panel" id="smMine">
            <div class="panel-header"><h2 class="panel-title">${esc(T.mine)}</h2><span class="sm-head-meta">${esc(T.mineHint)}</span></div>
            <div class="panel-body">${mine}</div></section>`;
        if (!m.canManage) return html;
        // ── All meetings (Teachers / full access) ──
        const scopes = SCOPES.map(([v, l]) => `<button type="button" class="seg-btn${m.scope === v ? ' active' : ''}" data-sm-act="scope" data-sm-val="${v}" aria-pressed="${m.scope === v ? 'true' : 'false'}">${esc(l)}</button>`).join('');
        const canBook = !!(m.all && m.all.can_book);
        const known = !!m.all;
        let body;
        if (m.allError) body = `<p class="sm-error">${esc(m.allError)}</p>`;
        else if (!m.all) body = `<p class="sm-muted">${esc(T.loading)}</p>`;
        else {
            const rows = Array.isArray(m.all.meetings) ? m.all.meetings : [];
            body = rows.length ? `<ul class="sm-list" id="smAllList">${rows.map(rowHtml).join('')}</ul>`
                : `<p class="sm-muted sm-empty">${esc(m.q ? T.noMatch : (T.allEmpty[m.scope] || T.allEmpty.upcoming))}</p>`;
        }
        html += `<section class="panel-section sm-card-panel" id="smAll">
            <div class="panel-header"><h2 class="panel-title">${esc(T.all)}</h2>
                <button type="button" class="action-btn gdrive-btn" id="smNewBtn" data-sm-act="new"${known && !canBook ? ' disabled' : ''}>${esc(T.newBtn)}</button></div>
            <div class="panel-body">
                ${known && !canBook ? `<p class="sm-notice" id="smNoClassroom">${esc(T.noClassroom)}</p>` : ''}
                <div class="sm-toolbar"><div class="seg-toggle" role="group" aria-label="Which meetings" id="smScope">${scopes}</div>
                    <input type="search" class="filter-input no-icon sm-search" id="smSearch" placeholder="${escAttr(T.search)}" aria-label="${escAttr(T.search)}" value="${escAttr(m.q || '')}" maxlength="${TITLE_MAX}"></div>
                ${body}
            </div></section>`;
        return html;
    }

    // ── one meeting (Teachers / full access) ──
    function detailPageHtml(m, nowMs) {
        const back = `<div class="sm-back-row"><button type="button" class="link-like" id="smBack" data-sm-act="back">${esc(T.back)}</button></div>`;
        if (m.detailError) return back + `<p class="sm-error">${esc(m.detailError)}</p>`;
        const d = m.detail;
        if (!d) return back + `<p class="sm-muted">${esc(T.loading)}</p>`;
        const cancelledLine = d.status === 'cancelled'
            ? `<p class="sm-line">Cancelled by ${d.cancelled_by_name ? bdi(d.cancelled_by_name) : '—'} on ${esc(fmtDateTime(d.cancelled_at))}${d.cancel_reason ? ` — <span class="sm-text" dir="auto">${esc(d.cancel_reason)}</span>` : ''}.</p>` : '';
        const invitees = (Array.isArray(d.invitees) ? d.invitees : []).map((p) => `<li class="sm-person">${bdi(p.name)} ${chip(KIND_LABEL[p.kind] || p.kind || '—', 'off')}${p.active === false ? ` <span class="sm-muted">(${esc(T.cannotJoin)})</span>` : ''}</li>`).join('');
        const history = [`<p class="sm-line">Booked by ${d.created_by_name ? bdi(d.created_by_name) : '—'} on ${esc(fmtDateTime(d.created_at))}.</p>`];
        if (d.updated_by_name) history.push(`<p class="sm-line">Last changed by ${bdi(d.updated_by_name)} on ${esc(fmtDateTime(d.updated_at))}.</p>`);
        const scheduled = d.status === 'scheduled';
        const actions = [];
        const join = joinHtml(d, (m.join || {})[d.id], nowMs, { needsInvite: true, id: 'smJoinBtn' });
        if (scheduled) actions.push(`<button type="button" class="action-btn" id="smEditBtn" data-sm-act="edit">${esc(T.edit)}</button>`);
        if (scheduled && !d.held && !m.cancelOpen) actions.push(`<button type="button" class="action-btn sm-danger" id="smCancelBtn" data-sm-act="cancel-open">${esc(T.cancelOpen)}</button>`);
        const cancelBox = scheduled && !d.held && m.cancelOpen ? `<div class="sm-cancel-box" id="smCancelBox">
                <label class="detail-label" for="smCancelReason">${esc(T.cancelReason)}</label>
                <textarea class="filter-input no-icon sm-textarea" id="smCancelReason" rows="2" maxlength="${REASON_MAX}" dir="auto">${esc(m.cancelReason || '')}</textarea>
                <p class="field-hint">${esc(T.cancelNote)}</p>
                ${m.cancelError ? `<p class="sm-error">${esc(m.cancelError)}</p>` : ''}
                <div class="sm-actions"><button type="button" class="action-btn" id="smCancelKeep" data-sm-act="cancel-keep"${m.cancelBusy ? ' disabled' : ''}>${esc(T.cancelKeep)}</button>
                    <button type="button" class="action-btn sm-danger" id="smCancelGo" data-sm-act="cancel-go"${m.cancelBusy ? ' disabled' : ''}>${esc(m.cancelBusy ? T.cancelling : T.cancelGo)}</button></div>
            </div>` : '';
        const rec = detailRecordingHtml(d, nowMs, m.recheckBusy);
        return back + `<section class="panel-section no-top-margin sm-card-panel" id="smDetail">
            <div class="panel-header"><h2 class="panel-title sm-text" dir="auto">${esc(d.title)}</h2>
                <span class="sm-chips">${stateChip(d.state)}${d.i_am_invited ? chip(T.invitedChip, 'live') : ''}${d.record ? chip(T.recordedChip, 'off') : chip(T.notRecordedChip, 'off')}</span></div>
            <div class="panel-body">
                <div class="sm-kv"><span>When</span><span>${esc(fmtWhen(d))}</span></div>
                <div class="sm-kv"><span>${esc(T.length)}</span><span>${esc(fmtLen(d.duration_min))}</span></div>
                <div class="sm-kv"><span>${esc(T.bookedBy)}</span><span>${d.organizer ? bdi(d.organizer) : '—'}</span></div>
                ${d.notes ? `<div class="sm-kv"><span>${esc(T.notes)}</span><span class="sm-text" dir="auto">${esc(d.notes)}</span></div>` : ''}
                ${join ? `<div class="sm-detail-join">${join}</div>` : ''}
                ${actions.length ? `<div class="sm-actions" id="smDetailActions">${actions.join('')}</div>` : ''}
                ${cancelBox}
            </div></section>
            <section class="panel-section sm-card-panel" id="smInvitees">
                <div class="panel-header"><h2 class="panel-title">${esc(T.invited)}</h2><span class="sm-head-meta">${esc(String((d.invitees || []).length))}</span></div>
                <div class="panel-body"><ul class="sm-people-list">${invitees || '<li class="sm-muted">—</li>'}</ul></div></section>
            ${d.status === 'cancelled' ? '' : `<section class="panel-section sm-card-panel" id="smRoom">
                <div class="panel-header"><h2 class="panel-title">Room</h2></div>
                <div class="panel-body">${roomHtml(d)}</div></section>`}
            <section class="panel-section sm-card-panel" id="smRecording">
                <div class="panel-header"><h2 class="panel-title">${esc(T.recording)}</h2></div>
                <div class="panel-body">${rec}</div></section>
            <section class="panel-section sm-card-panel" id="smHistory">
                <div class="panel-header"><h2 class="panel-title">History</h2></div>
                <div class="panel-body">${history.join('')}${cancelledLine}
                    <p class="sm-line sm-muted">${esc(calendarLine(d))}</p></div></section>`;
    }
    // The History block's Calendar line. A CANCELLED meeting still carrying its
    // event is a delete Google refused (F1, LOW-1): the server retries it, so the
    // line says so instead of describing a live event's guests.
    function calendarLine(d) {
        const event = !!(d && d.calendar && d.calendar.event);
        if (!event) return 'Google Calendar: no event.';
        if (d.status === 'cancelled') return 'Google Calendar: this cancelled meeting\'s event is still on the instructor account — removing it is retried automatically.';
        return 'Google Calendar: the event is on the instructor account; invited teachers and team managers with an email are its guests.';
    }

    // ── the form ──
    function lengthOptionsHtml(len, custom) {
        const preset = LEN_PRESETS.includes(len) && !custom;
        const opts = LEN_PRESETS.map((n) => `<option value="${n}"${preset && n === len ? ' selected' : ''}>${n} min</option>`).join('');
        return opts + `<option value="custom"${preset ? '' : ' selected'}>${esc(T.custom)}</option>`;
    }
    function personRowHtml(p, checked, extraNote) {
        return `<label class="check-row sm-person-row" data-sm-row="${escAttr(p.admin_id)}" data-sm-name="${escAttr(String(p.name || '').toLowerCase())}">
            <input type="checkbox" data-sm-person="${escAttr(p.admin_id)}"${checked ? ' checked' : ''}><span>${bdi(p.name)}${extraNote ? ` <span class="sm-muted">(${esc(extraNote)})</span>` : ''}</span></label>`;
    }
    // people = GET /api/staff-meetings/people's list; chosen = Set of admin ids;
    // keep = invitees already on the meeting who are NOT in `people` any more
    // (deactivated since) — listed under their own kind, ticked, untickable.
    function peopleHtml(people, chosen, keep) {
        const list = Array.isArray(people) ? people : [];
        const extra = (Array.isArray(keep) ? keep : []).filter((p) => !list.some((q) => q.admin_id === p.admin_id));
        if (!list.length && !extra.length) return `<p class="sm-muted">${esc(T.peopleEmpty)}</p>`;
        return GROUPS.map((g) => {
            const rows = list.filter((p) => p.kind === g.kind).map((p) => personRowHtml(p, chosen.has(p.admin_id), ''))
                .concat(extra.filter((p) => p.kind === g.kind).map((p) => personRowHtml(p, chosen.has(p.admin_id), T.cannotJoin)));
            if (!rows.length) return '';
            return `<div class="sm-group" data-sm-group="${g.kind}">
                <div class="sm-group-head"><span class="sm-group-title">${esc(g.label)}</span>
                    <button type="button" class="link-like sm-select-all" data-sm-act="select-all" data-sm-kind="${g.kind}">${esc(T.selectAll)}</button></div>
                <div class="sm-group-rows">${rows.join('')}</div></div>`;
        }).join('');
    }
    function noLoginHintText(n) {
        const k = Number(n) || 0;
        if (k <= 0) return '';
        return k === 1
            ? '1 teacher has no portal login and cannot be invited — create one from the teacher’s profile.'
            : `${k} teachers have no portal login and cannot be invited — create one from the teacher’s profile.`;
    }
    function inviteCountText(n) { return `${n} invited · at most ${MAX_INVITEES}`; }
    function formPageHtml(m) {
        const f = m.form;
        if (!f) return '';
        if (f.loading) return `<p class="sm-muted">${esc(T.loading)}</p>`;
        const edit = f.mode === 'edit';
        const custom = !!f.custom;
        const peopleBlock = f.peopleError ? `<p class="sm-error">${esc(f.peopleError)}</p>` : peopleHtml(f.people, f.chosen, f.keep);
        return `<div class="sm-back-row"><button type="button" class="link-like" id="smFormBack" data-sm-act="form-cancel">${esc(edit ? '← The meeting' : T.back)}</button></div>
        <section class="panel-section no-top-margin sm-card-panel" id="smForm">
            <div class="panel-header"><h2 class="panel-title">${esc(edit ? T.formEdit : T.formNew)}</h2></div>
            <div class="panel-body sm-form">
                <div class="sm-field"><label class="detail-label" for="smTitle">${esc(T.title)}</label>
                    <input type="text" class="filter-input no-icon" id="smTitle" maxlength="${TITLE_MAX}" dir="auto" placeholder="${escAttr(T.titlePh)}" value="${escAttr(f.title)}"></div>
                <div class="sm-field-row">
                    <div class="sm-field"><label class="detail-label" for="smWhen">${esc(T.when)}</label>
                        <input type="datetime-local" class="filter-input no-icon" id="smWhen" aria-describedby="smWhenTz" value="${escAttr(f.when)}"${f.held ? ' disabled' : ''}>
                        <p class="field-hint" id="smWhenTz">${esc(T.whenTz)}</p>
                        ${f.held ? `<p class="field-hint">${esc(T.heldStart)}</p>` : ''}</div>
                    <div class="sm-field"><label class="detail-label" for="smLength">${esc(T.length)}</label>
                        <div class="sm-length"><select class="filter-select" id="smLength">${lengthOptionsHtml(f.length, custom)}</select>
                        <input type="number" class="filter-input no-icon sm-length-custom" id="smLengthCustom" min="${LEN_MIN}" max="${LEN_MAX}" step="5" placeholder="${escAttr(T.customPh)}" aria-label="${escAttr(T.customPh)}" value="${custom ? escAttr(String(f.length)) : ''}"${custom ? '' : ' style="display:none;"'}></div></div>
                </div>
                <div class="sm-field"><div class="sm-invite-head"><span class="detail-label">${esc(T.invited)}</span>
                    <span class="sm-muted" id="smInviteCount">${esc(inviteCountText(f.chosen.size))}</span></div>
                    <p class="field-hint" id="smNoLoginHint"${noLoginHintText(f.withoutLogin) ? '' : ' style="display:none;"'}>${esc(noLoginHintText(f.withoutLogin))}</p>
                    <p class="sm-notice sm-notice-info" id="smCamerasNote"${f.chosen.size > CAMERAS_NOTE_ABOVE ? '' : ' style="display:none;"'}>${esc(T.camerasNote)}</p>
                    <input type="search" class="filter-input no-icon sm-people-search" id="smPeopleSearch" placeholder="${escAttr(T.peopleSearch)}" aria-label="${escAttr(T.peopleSearch)}">
                    <div class="sm-people" id="smPeople">${peopleBlock}</div></div>
                <div class="sm-field"><label class="check-row"><input type="checkbox" id="smRecord"${f.record ? ' checked' : ''}><span>${esc(T.record)}</span></label>
                    <p class="field-hint">${esc(T.recordHint)}</p>
                    ${edit && f.held ? `<p class="field-hint">${esc(T.recordHeld)}</p>` : ''}</div>
                <div class="sm-field"><label class="detail-label" for="smNotes">${esc(T.notesOpt)}</label>
                    <textarea class="filter-input no-icon sm-textarea" id="smNotes" rows="3" maxlength="${NOTES_MAX}" dir="auto">${esc(f.notes)}</textarea></div>
                <p class="sm-error" id="smFormError" role="alert">${esc(f.error || '')}</p>
                <div class="sm-actions"><button type="button" class="action-btn" id="smFormCancel" data-sm-act="form-cancel">${esc(T.formCancel)}</button>
                    <button type="button" class="action-btn gdrive-btn" id="smFormSave" data-sm-act="form-save"${f.busy ? ' disabled' : ''}>${esc(f.busy ? 'Saving…' : (edit ? T.save : T.book))}</button></div>
            </div></section>`;
    }

    // ── the draft → a body ──
    // → '' when the draft passes the server's rules, else the server's sentence.
    function validateDraft(f) {
        const title = String(f.title || '').replace(/\s+/g, ' ').trim();
        if (!title || Array.from(title).length > TITLE_MAX) return ERR.title;
        if (!f.held && !fromLocalInput(f.when)) return ERR.starts_at;
        const len = Number(f.length);
        if (!Number.isInteger(len) || len < LEN_MIN || len > LEN_MAX) return ERR.duration;
        const n = f.chosen instanceof Set ? f.chosen.size : 0;
        if (n < 1) return ERR.invitees_min;
        if (n > MAX_INVITEES) return ERR.invitees_max;
        if (Array.from(String(f.notes || '')).length > NOTES_MAX) return ERR.notes;
        return '';
    }
    // create: every field. edit: ONLY the keys that changed against `orig` (the
    // detail) — an unchanged start is never re-sent (a datetime-local drops the
    // seconds, and a held meeting's start cannot move). → {} when nothing changed.
    function draftBody(f, orig) {
        const title = String(f.title || '').replace(/\s+/g, ' ').trim();
        const notes = String(f.notes || '').trim();
        const ids = Array.from(f.chosen || []).sort();
        const length = Number(f.length);
        if (!orig) {
            return { title, starts_at: fromLocalInput(f.when), duration_min: length, invitee_ids: ids, record: !!f.record, notes };
        }
        const body = {};
        if (title !== orig.title) body.title = title;
        if (!f.held && f.when !== toLocalInput(orig.starts_at)) body.starts_at = fromLocalInput(f.when);
        if (length !== Number(orig.duration_min)) body.duration_min = length;
        const before = (Array.isArray(orig.invitees) ? orig.invitees : []).map((p) => p.admin_id).sort();
        if (before.join('\n') !== ids.join('\n')) body.invitee_ids = ids;
        if (!!f.record !== !!orig.record) body.record = !!f.record;
        if (notes !== String(orig.notes || '')) body.notes = notes;
        return body;
    }
    // The R60.4 Recheck answer → one toast line.
    function recheckText(r) {
        const o = r && r.outcome;
        if (o === 'ready') return 'The recording is stored.';
        if (o === 'pending') return 'Checked — the recording is still on its way.';
        if (o === 'none') return 'The classroom server holds no recording for this meeting yet.';
        if (r && r.reason) return String(r.reason);
        return 'Checked.';
    }

    const PURE = {
        esc, fmtWhen, fmtLen, fmtTime, toLocalInput, fromLocalInput, joinInfo, joinHtml, linksHtml, personRecordingHtml,
        detailRecordingHtml, recServerStateText, recheckWanted, roomHtml, cardHtml, rowHtml, listPageHtml, detailPageHtml,
        formPageHtml, peopleHtml, validateDraft, draftBody, noLoginHintText, inviteCountText, recheckText, stateChip,
        T, ERR, STATE, KIND_LABEL, GROUPS, LEN_PRESETS, MAX_INVITEES, CAMERAS_NOTE_ABOVE,
    };
    if (typeof module !== 'undefined' && module.exports && typeof window === 'undefined') { module.exports = PURE; return; }

    // ═══════════════════════════ the DOM layer ═══════════════════════════
    const window_ = root;
    const document_ = root.document;
    const $ = (id) => document_.getElementById(id);

    const model = {
        loaded: false, full: false, areas: null, canManage: false, zeroAreas: false, meId: null,
        offsetMs: 0,
        page: 'list',
        mine: null, mineError: '',
        scope: 'upcoming', q: '', all: null, allError: '',
        detailId: null, detail: null, detailError: '', fromMine: false,
        cancelOpen: false, cancelReason: '', cancelBusy: false, cancelError: '',
        recheckBusy: false,
        form: null,
        join: {},
        notice: '', hitId: null,
        pending: null,
    };
    let wired = null;
    let loading = null;
    let listSeq = 0;
    let detailSeq = 0;
    let searchTimer = null;
    let tickTimer = null;
    let hitTimer = null;
    const readyTimers = {};

    function nowMs() { return Date.now() + model.offsetMs; }
    function learnClock(serverNow) {
        const t = msOf(serverNow);
        if (Number.isFinite(t)) model.offsetMs = t - Date.now();
    }
    function gotoLogin() {
        const here = window_.location.pathname + window_.location.search;
        const next = here && here !== '/' ? '?next=' + encodeURIComponent(here) : '';
        window_.location.href = '/login' + next;
    }
    // A RAW fetch (never admin.js api()): a 403 here prints the server's sentence
    // in place and never raises "Your access was changed by an administrator"
    // (the Run 4 class); 401 goes to the sign-in page.
    async function call(method, url, body, extraHeaders) {
        const opts = { method, headers: Object.assign({}, extraHeaders || {}), cache: 'no-store' };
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
        el.textContent = message; // server text — textContent, never innerHTML
        host.appendChild(el);
        while (host.children.length > 3) host.removeChild(host.firstChild);
        window_.requestAnimationFrame(() => el.classList.add('show'));
        setTimeout(() => { el.classList.remove('show'); setTimeout(() => { if (el.parentNode) el.remove(); }, 300); }, 5200);
    }
    function onErr(err) { if (err && err.message !== 'unauthorized') toast(T.noServer, 'warn'); }
    function viewActive() { const v = $('view-meetings'); return !!(v && v.classList.contains('active')); }

    function host() {
        const h = $('staffMeetingsRoot');
        if (h && wired !== h) {
            h.addEventListener('click', onClick);
            h.addEventListener('input', onInput);
            h.addEventListener('change', onChange);
            wired = h;
        }
        return h;
    }
    function headerCount() {
        const el = $('staffMeetingsCount');
        if (!el) return;
        const n = model.mine ? model.mine.length : null;
        el.textContent = n == null ? '—' : `${n} ${plural(n, 'invitation', 'invitations')}`;
    }

    // Re-render the list / detail page (the form renders once — see openForm);
    // the search box and a half-typed cancel reason survive the repaint.
    function render() {
        const h = host();
        if (!h) return;
        if (model.page === 'form') return;
        const active = document_.activeElement;
        const focusId = active && active.id && (active.id === 'smSearch' || active.id === 'smCancelReason') ? active.id : null;
        const caret = focusId ? active.selectionStart : null;
        const searchEl = $('smSearch');
        const searchVal = searchEl ? searchEl.value : null;
        const t = nowMs();
        h.innerHTML = model.page === 'detail' ? detailPageHtml(model, t) : listPageHtml(model, t);
        const s2 = $('smSearch');
        if (s2 && searchVal != null) s2.value = searchVal;
        if (focusId) {
            const el = $(focusId);
            if (el) { el.focus(); try { el.setSelectionRange(caret, caret); } catch (_) { /* type=search */ } }
        }
        headerCount();
    }

    // ── loads ──
    async function loadAccess() {
        const r = await call('GET', '/api/admin/me');
        if (!r.ok || !r.json) return;
        model.meId = r.json.id || null;
        model.full = r.json.full_access === true;
        model.areas = Array.isArray(r.json.areas) ? r.json.areas.slice() : null;
        model.canManage = model.full || (!!model.areas && model.areas.indexOf('teachers') >= 0);
        model.zeroAreas = !model.full && !!model.areas && model.areas.length === 0;
    }
    async function loadMine() {
        let r = null;
        try { r = await call('GET', '/api/my-meetings'); } catch (e) { if (e && e.message === 'unauthorized') throw e; }
        if (!r || !r.ok || !r.json || !Array.isArray(r.json.meetings)) { model.mineError = errOf(r, T.loadFail); model.mine = null; return; }
        learnClock(r.json.server_now);
        model.mineError = '';
        model.mine = r.json.meetings;
    }
    async function loadAll() {
        if (!model.canManage) return;
        const seq = ++listSeq;
        const qs = new URLSearchParams({ scope: model.scope });
        if (model.q) qs.set('q', model.q);
        let r = null;
        try { r = await call('GET', '/api/staff-meetings?' + qs.toString()); } catch (e) { if (e && e.message === 'unauthorized') throw e; }
        if (seq !== listSeq) return;   // a newer search answered first
        if (!r || !r.ok || !r.json || !Array.isArray(r.json.meetings)) { model.allError = errOf(r, T.loadFail); model.all = null; return; }
        learnClock(r.json.server_now);
        model.allError = '';
        model.all = r.json;
    }
    async function loadDetail(id) {
        const seq = ++detailSeq;
        let r = null;
        try { r = await call('GET', `/api/staff-meetings/${encodeURIComponent(id)}`); } catch (e) { if (e && e.message === 'unauthorized') throw e; }
        if (seq !== detailSeq || model.detailId !== id) return;
        if (!r || !r.ok || !r.json || !r.json.meeting) {
            model.detailError = r && r.status === 404 ? T.goneAll : errOf(r, 'Could not load the meeting.');
            model.detail = null;
        } else { model.detailError = ''; model.detail = r.json.meeting; }
    }

    function startTick() {
        if (tickTimer) return;
        tickTimer = setInterval(() => {
            if (!viewActive()) { clearInterval(tickTimer); tickTimer = null; return; }
            if (model.page === 'list' || (model.page === 'detail' && !model.cancelOpen)) render();
        }, TICK_MS);
    }

    async function show() {
        if (!host()) return;
        if (loading) return loading;
        loading = (async () => {
            try {
                if (!model.loaded) { model.page = 'list'; render(); }
                await loadAccess();
                await Promise.all([loadMine(), loadAll()]);
                model.loaded = true;
                const parked = window_.__jamMeetingPending;
                if (parked) { window_.__jamMeetingPending = null; model.pending = parked; }
                if (model.pending) { const p = model.pending; model.pending = null; await openNow(p.id, p); }
                else if (model.page === 'detail' && model.detailId) await loadDetail(model.detailId);
                render();
                startTick();
            } catch (e) { onErr(e); }
            finally { loading = null; }
        })();
        return loading;
    }

    // The /?meeting= link (and the push tap): Teachers / full access → the
    // meeting's page; anyone else → My meetings with that card highlighted, or
    // the honest line when it is not there (cancelled long ago, or removed).
    async function openNow(id, opts) {
        const o = opts || {};
        if (o.roomRefused) toast(T.roomRefused, 'warn');
        model.notice = '';
        if (model.canManage) {
            model.page = 'detail';
            model.detailId = String(id);
            model.detail = null; model.detailError = '';
            model.cancelOpen = false; model.cancelError = ''; model.cancelReason = '';
            render();
            await loadDetail(model.detailId);
            render();
            return;
        }
        model.page = 'list';
        const found = (model.mine || []).some((m) => m.id === String(id));
        if (!found) { model.notice = T.goneMine; render(); return; }
        model.hitId = String(id);
        render();
        const card = $('smCard-' + String(id));
        if (card && card.scrollIntoView) card.scrollIntoView({ block: 'center', behavior: 'smooth' });
        clearTimeout(hitTimer);
        hitTimer = setTimeout(() => { model.hitId = null; const c = $('smCard-' + String(id)); if (c) c.classList.remove('sm-card-hit'); }, 2600);
    }
    function open(id, opts) {
        if (!id) return;
        model.pending = { id: String(id), roomRefused: !!(opts && opts.roomRefused) };
        if (!viewActive()) {
            if ((window_.location.hash || '').replace('#', '') === 'meetings') { show().catch(onErr); return; }
            window_.location.hash = 'meetings';   // admin.js's hashchange switches the tab → show()
            return;
        }
        if (loading) return;                       // the running load opens it when it lands
        if (!model.loaded) { show().catch(onErr); return; }
        const p = model.pending; model.pending = null;
        openNow(p.id, p).catch(onErr);
    }

    function goList(reload) {
        model.page = 'list';
        model.detailId = null; model.detail = null; model.detailError = '';
        model.cancelOpen = false; model.cancelError = ''; model.cancelReason = '';
        model.form = null;
        render();
        window_.scrollTo(0, 0);
        if (reload) Promise.all([loadMine(), loadAll()]).then(render).catch(onErr);
    }
    function goDetail(id) {
        model.page = 'detail';
        model.detailId = String(id);
        model.detail = null; model.detailError = '';
        model.cancelOpen = false; model.cancelError = ''; model.cancelReason = '';
        model.recheckBusy = false;
        render();
        window_.scrollTo(0, 0);
        loadDetail(model.detailId).then(render).catch(onErr);
    }

    // ── Join ──
    function joinOpen(url) {
        const opener = window_.JamRoom && typeof window_.JamRoom.openRoomUrl === 'function' ? window_.JamRoom.openRoomUrl : null;
        if (opener) return opener(url);
        const w = window_.open(url, '_blank');
        if (!w) return false;
        try { w.opener = null; } catch (_) { /* cross-origin already */ }
        return true;
    }
    function joinSay(id, patch) {
        model.join[id] = Object.assign({}, model.join[id] || {}, patch);
        render();
    }
    async function join(id) {
        const st = model.join[id] || {};
        if (st.busy) return;
        if (st.ready) {
            // A fresh tap — open FIRST, before anything else can spend it.
            const url = st.ready;
            clearTimeout(readyTimers[id]);
            joinSay(id, { ready: null, msg: '' });
            if (!joinOpen(url)) joinSay(id, { msg: T.joinBlocked });
            return;
        }
        joinSay(id, { busy: true, msg: '' });
        let r = null;
        try {
            r = await call('POST', `/api/my-meetings/${encodeURIComponent(id)}/join`, {}, { 'X-Requested-With': 'XMLHttpRequest' });
        } catch (e) {
            joinSay(id, { busy: false, msg: e && e.message === 'unauthorized' ? '' : T.joinFailed });
            return;
        }
        const url = r && r.json && typeof r.json.url === 'string' && /^https?:\/\//i.test(r.json.url) ? r.json.url : '';
        if (!r.ok || !url) {
            joinSay(id, { busy: false, msg: errOf(r, r.status === 403 ? T.joinNoAccess : T.joinFailed) });
            // A refusal that changes what the card should say (cancelled, over)
            // is followed by a fresh read, so the card stops offering Join.
            if (r.status === 409 || r.status === 404) {
                Promise.all([loadMine(), model.page === 'detail' && model.detailId ? loadDetail(model.detailId) : null]).then(render).catch(() => {});
            }
            return;
        }
        if (joinOpen(url)) { joinSay(id, { busy: false, msg: '' }); return; }
        joinSay(id, { busy: false, ready: url, msg: T.joinBlocked });
        readyTimers[id] = setTimeout(() => joinSay(id, { ready: null, msg: '' }), READY_TTL_MS);
    }

    // ── cancel / recheck ──
    async function cancelGo() {
        if (model.cancelBusy || !model.detail) return;
        const reason = String(model.cancelReason || '').trim();
        if (Array.from(reason).length > REASON_MAX) { model.cancelError = ERR.reason; render(); return; }
        model.cancelBusy = true; model.cancelError = ''; render();
        let r = null;
        try { r = await call('POST', `/api/staff-meetings/${encodeURIComponent(model.detail.id)}/cancel`, { reason }); } catch (e) { onErr(e); }
        model.cancelBusy = false;
        if (!r || !r.ok || !r.json || !r.json.meeting) {
            model.cancelError = errOf(r, 'The meeting could not be cancelled.');
            if (r && r.status === 409) { await loadDetail(model.detail.id); model.cancelOpen = false; toast(model.cancelError, 'warn'); }
            render();
            return;
        }
        model.detail = r.json.meeting;
        model.cancelOpen = false; model.cancelReason = '';
        toast(T.cancelled);
        // F1 (LOW-1): a Calendar delete Google refused — shown like a save's warnings.
        (Array.isArray(r.json.warnings) ? r.json.warnings : []).forEach((x) => toast(String(x), 'warn'));
        render();
        Promise.all([loadMine(), loadAll()]).then(render).catch(() => {});
    }
    async function recheck() {
        if (model.recheckBusy || !model.detail) return;
        model.recheckBusy = true; render();
        let r = null;
        try { r = await call('POST', `/api/staff-meetings/${encodeURIComponent(model.detail.id)}/recheck-recording`, {}); } catch (e) { onErr(e); }
        model.recheckBusy = false;
        if (!r || !r.ok) toast(errOf(r, 'The recording could not be checked.'), 'warn');
        else toast(recheckText(r.json), r.json && (r.json.outcome === 'error' || r.json.outcome === 'unavailable') ? 'warn' : undefined);
        await loadDetail(model.detail.id);
        render();
    }

    // ── the form ──
    // An hour from now, rounded up to the next Kuwait :30 or :00 (the same rule
    // as before Run 68, now on Kuwait minutes). Kuwait is a WHOLE hour from UTC,
    // so a Kuwait hour starts exactly where a UTC hour does. nowMs() stays the
    // clock (tests drive it).
    function defaultStart() {
        const t = nowMs() + 60 * MIN;
        const hourStart = Math.floor(t / HOUR) * HOUR;
        const minute = Math.floor((t - hourStart) / MIN);
        return toLocalInput(hourStart + (minute < 30 ? 30 : 60) * MIN);
    }
    async function openForm(mode) {
        const edit = mode === 'edit' && model.detail;
        const d = edit ? model.detail : null;
        model.page = 'form';
        model.form = { loading: true };
        const h = host();
        if (h) h.innerHTML = formPageHtml(model);
        window_.scrollTo(0, 0);
        let r = null;
        try { r = await call('GET', '/api/staff-meetings/people'); } catch (e) { onErr(e); }
        if (model.page !== 'form') return;
        const ok = r && r.ok && r.json && Array.isArray(r.json.people);
        const people = ok ? r.json.people : [];
        const chosen = new Set();
        if (d) (d.invitees || []).forEach((p) => chosen.add(p.admin_id));
        else if (model.meId && people.some((p) => p.admin_id === model.meId)) chosen.add(model.meId);   // the booker, pre-ticked (D2)
        const len = d ? Number(d.duration_min) : DEFAULT_LEN;
        model.form = {
            mode: d ? 'edit' : 'create',
            id: d ? d.id : null,
            orig: d,
            title: d ? d.title : '',
            when: d ? toLocalInput(d.starts_at) : defaultStart(),
            length: len,
            custom: !LEN_PRESETS.includes(len),
            chosen,
            keep: d ? (d.invitees || []).filter((p) => p.active === false) : [],
            people,
            peopleError: ok ? '' : errOf(r, T.peopleFail),
            withoutLogin: ok ? Number(r.json.teachers_without_login) || 0 : 0,
            record: d ? !!d.record : true,     // S4: default ON for a new meeting
            notes: d ? (d.notes || '') : '',
            held: !!(d && d.held),
            busy: false,
            error: '',
        };
        if (h) h.innerHTML = formPageHtml(model);
        const t = $('smTitle');
        if (t) t.focus();
    }
    function formSync() {
        const f = model.form;
        if (!f || f.loading) return;
        const c = $('smInviteCount');
        if (c) c.textContent = inviteCountText(f.chosen.size);
        const note = $('smCamerasNote');
        if (note) note.style.display = f.chosen.size > CAMERAS_NOTE_ABOVE ? '' : 'none';
    }
    function formError(text) {
        const f = model.form;
        if (f) f.error = text || '';
        const el = $('smFormError');
        if (el) el.textContent = text || '';
    }
    function filterPeople() {
        const box = $('smPeopleSearch');
        const needle = box ? box.value.trim().toLowerCase() : '';
        const h = host();
        if (!h) return;
        h.querySelectorAll('.sm-person-row').forEach((row) => {
            row.style.display = !needle || String(row.dataset.smName || '').includes(needle) ? '' : 'none';
        });
        h.querySelectorAll('.sm-group').forEach((g) => {
            const any = Array.from(g.querySelectorAll('.sm-person-row')).some((row) => row.style.display !== 'none');
            g.style.display = any ? '' : 'none';
        });
    }
    function selectAll(kind) {
        const f = model.form;
        const h = host();
        if (!f || !h) return;
        let capped = false;
        const group = Array.from(h.querySelectorAll('.sm-group')).find((g) => g.dataset.smGroup === kind);
        if (!group) return;
        group.querySelectorAll('.sm-person-row').forEach((row) => {
            if (row.style.display === 'none') return;
            const box = row.querySelector('input[data-sm-person]');
            if (!box || box.checked) return;
            if (f.chosen.size >= MAX_INVITEES) { capped = true; return; }
            box.checked = true;
            f.chosen.add(box.dataset.smPerson);
        });
        formSync();
        formError(capped ? ERR.invitees_max : '');
    }
    async function formSave() {
        const f = model.form;
        if (!f || f.busy || f.loading) return;
        const t = $('smTitle'); if (t) f.title = t.value;
        const w = $('smWhen'); if (w && !f.held) f.when = w.value;
        const n = $('smNotes'); if (n) f.notes = n.value;
        const rec = $('smRecord'); if (rec) f.record = rec.checked;
        const sel = $('smLength');
        const cust = $('smLengthCustom');
        f.custom = !!(sel && sel.value === 'custom');
        f.length = f.custom ? Number(cust && cust.value) : Number(sel && sel.value);
        const problem = validateDraft(f);
        if (problem) { formError(problem); return; }
        const body = draftBody(f, f.mode === 'edit' ? f.orig : null);
        if (f.mode === 'edit' && !Object.keys(body).length) { toast(T.nothing); afterSave(f.orig, []); return; }
        f.busy = true; formError('');
        const btn = $('smFormSave');
        if (btn) { btn.disabled = true; btn.textContent = 'Saving…'; }
        let r = null;
        try {
            r = f.mode === 'edit'
                ? await call('PATCH', `/api/staff-meetings/${encodeURIComponent(f.id)}`, body)
                : await call('POST', '/api/staff-meetings', body);
        } catch (e) { onErr(e); }
        f.busy = false;
        if (btn) { btn.disabled = false; btn.textContent = f.mode === 'edit' ? T.save : T.book; }
        if (!r || !r.ok || !r.json || !r.json.meeting) { formError(errOf(r, 'The meeting could not be saved.')); return; }
        toast(f.mode === 'edit' ? T.saved : T.booked);
        (Array.isArray(r.json.warnings) ? r.json.warnings : []).forEach((x) => toast(String(x), 'warn'));
        afterSave(r.json.meeting);
    }
    function afterSave(meeting) {
        model.form = null;
        model.page = 'detail';
        model.detailId = meeting.id;
        model.detail = meeting;
        model.detailError = '';
        model.cancelOpen = false; model.cancelError = ''; model.cancelReason = '';
        render();
        window_.scrollTo(0, 0);
        Promise.all([loadMine(), loadAll()]).then(render).catch(() => {});
    }
    function formCancel() {
        const f = model.form;
        if (f && f.mode === 'edit' && f.id) { model.form = null; model.page = 'detail'; render(); window_.scrollTo(0, 0); return; }
        goList(false);
    }

    // ── events ──
    function onClick(ev) {
        const t = ev.target.closest('[data-sm-act]');
        if (!t || t.disabled) return;
        const act = t.dataset.smAct;
        if (act === 'join') join(t.dataset.smId).catch(onErr);
        else if (act === 'open') goDetail(t.dataset.smId);
        else if (act === 'back') goList(true);
        else if (act === 'scope') {
            const v = t.dataset.smVal;
            if (v === model.scope) return;
            model.scope = v; model.all = null; render();
            loadAll().then(render).catch(onErr);
        } else if (act === 'new') openForm('create').catch(onErr);
        else if (act === 'edit') openForm('edit').catch(onErr);
        else if (act === 'cancel-open') { model.cancelOpen = true; model.cancelError = ''; render(); const ta = $('smCancelReason'); if (ta) ta.focus(); }
        else if (act === 'cancel-keep') { model.cancelOpen = false; model.cancelError = ''; model.cancelReason = ''; render(); }
        else if (act === 'cancel-go') cancelGo().catch(onErr);
        else if (act === 'recheck') recheck().catch(onErr);
        else if (act === 'select-all') selectAll(t.dataset.smKind);
        else if (act === 'form-save') formSave().catch(onErr);
        else if (act === 'form-cancel') formCancel();
    }
    function onInput(ev) {
        const t = ev.target;
        if (t.id === 'smSearch') {
            clearTimeout(searchTimer);
            searchTimer = setTimeout(() => {
                model.q = t.value.trim();
                loadAll().then(render).catch(onErr);
            }, 250);
        } else if (t.id === 'smCancelReason') model.cancelReason = t.value;
        else if (t.id === 'smPeopleSearch') filterPeople();
    }
    function onChange(ev) {
        const t = ev.target;
        const f = model.form;
        if (t.dataset && t.dataset.smPerson && f) {
            if (t.checked) f.chosen.add(t.dataset.smPerson); else f.chosen.delete(t.dataset.smPerson);
            formSync();
            formError(f.chosen.size > MAX_INVITEES ? ERR.invitees_max : '');
        } else if (t.id === 'smLength') {
            const cust = $('smLengthCustom');
            if (cust) {
                cust.style.display = t.value === 'custom' ? '' : 'none';
                if (t.value === 'custom') { if (!cust.value) cust.value = String(model.form ? model.form.length : DEFAULT_LEN); cust.focus(); }
            }
        }
    }

    function init() {
        if (viewActive()) show().catch(onErr);
        else if (window_.__jamMeetingPending) {
            // The deep link parked an id before this file ran and the view is not
            // up yet — open() switches to it.
            const p = window_.__jamMeetingPending; window_.__jamMeetingPending = null;
            open(p.id, p);
        }
    }
    window_.JamStaffMeetings = {
        show() { show().catch(onErr); },
        open(id, opts) { open(id, opts); },
        _model: model,
    };
    if (document_.readyState === 'loading') document_.addEventListener('DOMContentLoaded', init); else init();
})(typeof window !== 'undefined' ? window : globalThis);
