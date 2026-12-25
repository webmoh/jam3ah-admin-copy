/* ═══════════════════════════════════════════════════════════════════════════
   hrcontracts.js — HR contracts sent for signature through the contract maker
   (Run 75, lane E3, planning/plan-run75.md §4.13 + §R3 + RC1–RC9).

   THE OWNER'S FEATURE: HR picks a contract template from the contract maker,
   checks the boxes Jam3ah filled in, and the contract maker publishes it; every
   signer (the teacher, and the Jam3ah-side signers the template names) gets ONE
   WhatsApp message with a signing link of his own. The signed copy comes back
   through the shipped contract intake (Run 6) and lands on the teacher's profile
   by EMAIL (§R3 R3-3). This file is the whole panel side:
     A. the hire window's "Contract for signature" block (#hrHireModal);
     B. HR → Contracts (the sub-tab #hr-contracts > #hrContractsView);
     C. the send window #hrContractModal (from B and from a teacher profile);
     D. a contract's window #hrContractDetailModal;
     E. the settings window #hrContractSettingsModal (full access);
     F. the teacher profile's block ([data-teacher-contracts]);
     G. the HR application's "Contract" line and the Hired list's chips.
   The server (routes/hrcontracts.js) is the only judge: every can_* flag, every
   refusal and every problem sentence comes from it and is shown VERBATIM.

   ── WHO CALLS IN (admin.js hooks, §6 — nothing else in admin.js knows this) ──
   • hireHrApp            → HrContracts.openHire({ applicationId, name, email })
   • the ✓ Hire handler   → HrContracts.hirePlan() BEFORE the request (a refusal
                            stops the hire with its sentence), and only after a
                            SUCCESSFUL hire → await HrContracts.afterHire(…). The
                            hire request itself is byte-identical either way.
   • loadHrSubtab         → HrContracts.show()           (sub-tab 'contracts')
   • openTeacherDetail    → HrContracts.renderTeacherBlock(el, teacher)
   • renderHrApp          → HrContracts.renderAppLine(el, application)
   • renderHrHireTables   → HrContracts.decorateHired(tbody, hired)
   • runDeepLinks         → HrContracts.openDetail(id)   (?hrcontract=<id>;
                            parked in window.__jamHrContractPending when this
                            deferred file has not run yet)

   ── WHO SEES WHAT (auth.PERMISSION_MAP, §4.11) ──
   `hr`: everything here except Settings' Save / Test (full access only).
   `teachers` without `hr`: the profile block's status lines and a contract's
   window (no boxes, no buttons but Refresh) — the server sends no `variables`
   and every can_* flag false. HR → Contracts needs `hr` (the HR view's area).
   ⚠ RC6: a sentence shown to an HR-only account never tells it to do what it
   cannot (edit a teacher's email or dates — that needs Teachers access).

   ── THE RATE (§R3 R3-2, owner c14) ──
   An `hr` holder sees a teacher's single hourly rate INSIDE contracts only: the
   prefill and a contract's boxes. Nothing here reads a rate anywhere else.

   ── XSS ──
   Every server string (names, titles, labels, values, sentences) reaches
   innerHTML through esc(); attribute values through esc() too. Names inside a
   sentence are bidi-isolated (FSI…PDI) by the formatter, never by a call site.

   The PURE layer has no DOM and is exported to Node for
   student-app/tests/run75-panel.test.js.
   ═══════════════════════════════════════════════════════════════════════════ */
(function (root) {
    'use strict';

    // ═══════════════════════════ the pure layer ═══════════════════════════
    const FSI = '\u2068';
    const PDI = '\u2069';
    function esc(s) {
        if (s == null) return '';
        return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    }
    // A name inside an English sentence: isolated, so an Arabic name never
    // reorders the words around it.
    function iso(s) { return FSI + String(s == null ? '' : s) + PDI; }

    const COPY = {
        noneOption: "Don't send a contract now",
        notSetUp: 'Sending contracts from the contract maker is not set up.',
        hireUnreachable: 'The contract maker did not answer. You can hire now and send the contract later from HR → Contracts.',
        hireUnauthorized: "The contract maker refused Jam3ah's key. You can hire now and send the contract later from HR → Contracts.",
        hireMalformed: "The contract maker's answer could not be read. You can hire now and send the contract later from HR → Contracts.",
        listUnreachable: 'The contract maker did not answer — a new contract cannot be sent right now. Contracts already sent are listed below.',
        listUnauthorized: "The contract maker refused Jam3ah's key — a new contract cannot be sent right now. Contracts already sent are listed below.",
        listMalformed: "The contract maker's answer could not be read — a new contract cannot be sent right now. Contracts already sent are listed below.",
        fileAttached: 'A signed contract is attached — no need to send one for signature.',
        needEmail: "The contract needs the teacher's email — the signed copy comes back by email.",
        noEmailTeacher: "He has no email address. The contract needs one — the signed copy comes back by email. Someone with Teachers access can add it on his profile.",
        noPhoneCandidate: "This candidate has no valid WhatsApp number, so the contract cannot be sent for signature. Choose “Don't send a contract now” to hire without it.",
        noPhoneTeacher: 'He has no valid WhatsApp number, so he could not get the signing link. Someone with Teachers access can fix the number on his profile.',
        inactiveTeacher: 'He is disabled in Jam3ah — a contract can be sent only to an active teacher.',
        openOnProfile: 'A contract is already out for signature — withdraw it first to send another.',
        prefillLoading: 'Reading his details…',
        hireSending: 'Sending the contract for signature…',
        hireSent: 'Hired. Contract created — WhatsApp messages are on their way.',
        pickTemplate: 'Choose a template.',
        pickTeacher: 'Choose a teacher.',
        badDuration: 'Enter how many days the contract lasts (1 to 3650).',
        badStart: 'Choose the date the contract starts.',
        emptyBox: (label) => `Fill in every box of the contract — ${iso(label)} is empty.`,
        withdrawEffect: 'The signing links can no longer be used to sign. The signers are not told.',
        withdrawNeedReason: 'Write why the contract is withdrawn.',
        resendUncertain: (name) => `WhatsApp did not confirm the last message. Sending again may give ${iso(name)} two messages.`,
        teacherGone: 'This teacher is not in Jam3ah any more.',
        emailDrift: 'His email changed after this contract was sent. The signed copy will come back with the old address and wait in the Contracts inbox — withdraw and send again, or assign it when it arrives.',
        settingsNotOffered: "Not used by the contract maker's current templates.",
        settingsPhoneBad: 'Enter the WhatsApp number with its country code (e.g. +96512345678), or leave it empty to send this person no messages.',
        settingsNameBad: 'Every signer needs a name (up to 80 characters, one line).',
        settingsWaBad: 'Enter both WhatsApp template names and the language code.',
        signBaseMismatch: 'The contract maker builds signing links on a different address than the one Jam3ah calls — set CONTRACT_MAKER_URL to match.',
        failedGeneric: 'Something went wrong. Try again.',
    };

    const STATE = {
        creating: { label: 'Not created yet', cls: 'badge-processing' },
        not_created: { label: 'Not created', cls: 'badge-cancelled' },
        sent: { label: 'Waiting for signatures', cls: 'badge-new' },
        completed: { label: 'Signed — waiting for the file', cls: 'badge-processing' },
        received: { label: 'Received', cls: 'badge-completed' },
        expired: { label: 'Expired', cls: 'badge-pl-expired' },
        cancelled: { label: 'Cancelled in the contract maker', cls: 'badge-cancelled' },
        withdrawn: { label: 'Withdrawn', cls: 'badge-pl-expired' },
    };
    const KIND_LABEL = { hire: 'Hire', new: 'New', renewal: 'Renewal' };
    const FILTERS = [['open', 'Open'], ['signed', 'Signed'], ['problems', 'Needs attention'], ['all', 'All']];
    const EMPTY = {
        open: 'No contracts are waiting for signatures.',
        signed: 'No signed contracts yet.',
        problems: 'Nothing needs attention.',
        all: 'No contracts sent yet. Press “+ Send a contract”, or choose a template when you hire.',
    };
    // The jam3ahField catalogue, version 1 (§3 S4) — the English meaning shown
    // beside the template's own (Arabic) label.
    const FIELD_HINT = {
        person_name: "teacher's name", person_phone: "teacher's WhatsApp number", person_email: "teacher's email",
        hourly_rate_kwd: 'hourly rate (KWD)', subjects: 'subjects', today: "today's date",
        contract_start: 'start date', contract_end: 'end date',
    };
    const KNOWN_FIELDS = Object.keys(FIELD_HINT);
    // §R3 R3-2 (c) — the sentence under the rate box.
    const RATE_NOTE = {
        tiers: 'He is paid by group size — type the rate this contract should state.',
        none: 'No rate is set for him — type the rate this contract should state.',
        bundle_rates: 'His normal hourly rate is filled. His per-bundle rates are not part of this box.',
    };
    const SEND_STATUS = {
        queued: 'Waiting to send', sending: 'Sending', sent: 'Delivered', failed: 'Not delivered',
        uncertain: 'Not confirmed', skipped: 'Not sent',
    };
    const PHONE_RE = /^\+?\d{5,20}$/;
    const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

    // ── dates (Kuwait calendar days as 'YYYY-MM-DD') ──
    function validYmd(s) {
        const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || ''));
        if (!m) return false;
        const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
        return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3] && +m[1] >= 1000;
    }
    function addDaysYmd(ymd, n) {
        if (!validYmd(ymd)) return '';
        const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd);
        return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3] + Number(n))).toISOString().slice(0, 10);
    }
    // 'YYYY-MM-DD' → 'DD/MM/YYYY' (the catalogue's date format, §3 S4).
    function dmy(ymd) {
        const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(ymd || ''));
        return m ? `${m[3]}/${m[2]}/${m[1]}` : '';
    }
    // 'YYYY-MM-DD' → '15 Dec 2026' (the panel's date style; no time zone involved).
    function fmtYmd(ymd) {
        const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(ymd || ''));
        return m ? `${m[3]} ${MONTHS[+m[2] - 1]} ${m[1]}` : '—';
    }
    function durationOk(n) { const v = Number(n); return Number.isInteger(v) && v >= 1 && v <= 3650; }
    // The two contract dates the boxes and the hint use, or null.
    function datesOf(startYmd, days) {
        if (!validYmd(startYmd) || !durationOk(days)) return null;
        const end = addDaysYmd(startYmd, Number(days));
        return { start: startYmd, end, startDmy: dmy(startYmd), endDmy: dmy(end), days: Number(days) };
    }
    // §R3 R3-3(f) amended by RC6 — shown only when the start is not today.
    function datesHint(startYmd, days, todayYmd) {
        const d = datesOf(startYmd, days);
        if (!d || startYmd === todayYmd) return '';
        return `The contract text will say ${d.startDmy} → ${d.endDmy}. His profile will take the contract maker's dates (from the day it is sent, for ${d.days} ${d.days === 1 ? 'day' : 'days'}) — someone with Teachers access can correct them on his profile.`;
    }

    // ── templates and boxes ──
    function fieldOf(v) { return v && KNOWN_FIELDS.indexOf(v.jam3ahField) >= 0 ? v.jam3ahField : null; }
    function varsOf(t) {
        const list = (t && Array.isArray(t.variables)) ? t.variables.slice() : [];
        return list.sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0));
    }
    // The value Jam3ah puts into a mapped box, from the source bag the caller
    // built (prefill + the form's own fields + the two dates).
    function mappedValue(field, src) {
        if (!field || !src) return '';
        const v = src[field];
        return v == null ? '' : String(v);
    }
    // '5' / '5.5' / ' 5.000 ' → '5.000'; anything else → '' (the box stays empty
    // and the "fill in every box" check asks for it).
    function rateText(v) {
        const s = String(v == null ? '' : v).trim();
        if (!/^\d+(\.\d+)?$/.test(s)) return '';
        const n = Number(s);
        return n > 0 && n <= 1000 ? n.toFixed(3) : '';
    }
    function firstEmptyBox(template, values) {
        for (const v of varsOf(template)) {
            if (!String((values && values[v.key]) == null ? '' : values[v.key]).trim()) return v;
        }
        return null;
    }
    function collectVariables(template, values) {
        const out = {};
        for (const v of varsOf(template)) out[v.key] = String((values && values[v.key]) == null ? '' : values[v.key]).trim();
        return out;
    }
    function boxesHtml(template, values, opts) {
        const o = opts || {};
        const prefix = o.prefix || 'cm';
        const vars = varsOf(template);
        if (!vars.length) return '<p class="field-hint">This template has no boxes to fill in.</p>';
        return vars.map((v, i) => {
            const id = `${prefix}Box${i}`;
            const field = fieldOf(v);
            const val = esc((values && values[v.key]) == null ? '' : values[v.key]);
            const common = `id="${id}" class="filter-input no-icon hrc-box-input" data-cm-box="${esc(v.key)}" dir="auto" maxlength="2000" autocomplete="off"`;
            let input;
            if (v.type === 'multiline') input = `<textarea ${common} rows="3">${val}</textarea>`;
            else if (v.type === 'number') input = `<input type="text" inputmode="decimal" ${common} value="${val}">`;
            else if (v.type === 'date') input = `<input type="text" ${common} placeholder="DD/MM/YYYY" value="${val}">`;
            else input = `<input type="text" ${common} value="${val}">`;
            const hint = field ? `<span class="hrc-box-hint">${esc(FIELD_HINT[field])}</span>` : '';
            const note = field === 'hourly_rate_kwd' && o.rateNote && RATE_NOTE[o.rateNote]
                ? `<p class="field-hint warn-hint">${esc(RATE_NOTE[o.rateNote])}</p>` : '';
            return `<div class="form-field hrc-box">
                <div class="hrc-box-head"><label class="detail-label" for="${id}" dir="auto">${esc(v.label || v.key)}</label>${hint}</div>
                ${input}${note}
            </div>`;
        }).join('');
    }
    // Who will get a WhatsApp message (#hrHireCmSigners / #hrContractSigners).
    // `person`: { name, has_phone, phone_last4 } (the prefill); `firstParty`: the
    // settings GET's first_party list (or null when it could not be read).
    function signersHtml(template, person, firstParty) {
        if (!template) return '';
        const rows = [];
        const p = person || {};
        const who = p.name ? `${esc(p.name)} <span class="hrc-signer-role">(teacher)</span>` : 'The teacher';
        rows.push(`<li><span dir="auto">${who}</span> — ${p.has_phone
            ? `<span class="hrc-ok">WhatsApp ••${esc(p.phone_last4 || '')}</span>`
            : '<span class="hrc-bad">no valid WhatsApp number — the contract cannot be sent</span>'}</li>`);
        const fp = Array.isArray(template.firstPartySigners) ? template.firstPartySigners : [];
        for (const s of fp) {
            const set = Array.isArray(firstParty) ? firstParty.find((x) => x && x.key === s.key) : null;
            const name = (set && set.name) || s.name || s.key;
            const role = s.role || (set && set.role) || '';
            let status;
            if (!Array.isArray(firstParty)) status = '';
            else if (set && set.set) status = ' — <span class="hrc-ok">WhatsApp set</span>';
            else status = ' — <span class="hrc-warn">No WhatsApp number set — they will not get the link</span>';
            rows.push(`<li><span dir="auto">${esc(name)}</span>${role ? ` <span class="hrc-signer-role" dir="auto">(${esc(role)})</span>` : ''}${status}</li>`);
        }
        return `<div class="detail-label">Who gets a WhatsApp message</div><ul class="hrc-signers">${rows.join('')}</ul>`;
    }

    // ── a contract, read ──
    function stateOf(c) { return STATE[c && c.state] || { label: String((c && c.state) || '—'), cls: 'badge-pl-expired' }; }
    function stateChip(c) {
        const s = stateOf(c);
        return `<span class="badge ${s.cls}">${esc(s.label)}</span>${c && c.problem ? ' <span class="badge badge-processing">⚠ Needs attention</span>' : ''}`;
    }
    function signedText(c) {
        const n = Number(c && c.signer_count) || 0;
        return n ? `${Number(c.signed_count) || 0} of ${n}` : '—';
    }
    // The WhatsApp column of the list.
    function waSummary(c) {
        const signers = (c && Array.isArray(c.signers)) ? c.signers : [];
        if (!signers.length) return { text: '—', cls: 'hrc-muted' };
        let bad = 0; let busy = 0; let ok = 0;
        for (const s of signers) {
            if (s.signed_at) { ok++; continue; }
            const st = s.last_send && s.last_send.status;
            if (st === 'failed' || st === 'uncertain' || st === 'skipped') bad++;
            else if (st === 'queued' || st === 'sending' || !st) busy++;
            else ok++;
        }
        if (bad) return { text: `${bad} ${bad === 1 ? 'needs' : 'need'} attention`, cls: 'hrc-warn' };
        if (busy) return { text: 'Sending…', cls: 'hrc-muted' };
        return { text: 'All delivered', cls: 'hrc-ok' };
    }
    // The last WhatsApp line of one signer.
    function sendLine(s, fmt) {
        const ls = s && s.last_send;
        if (!ls) return '';
        const when = ls.at ? fmt(ls.at) : '';
        if (ls.status === 'sent') return `Delivered to WhatsApp ${when}`.trim();
        if (ls.status === 'failed') return ls.error_text ? `Not delivered: ${ls.error_text}` : 'Not delivered';
        if (ls.status === 'uncertain') return 'Not confirmed — it may or may not have arrived';
        if (ls.status === 'skipped') return ls.error_text || 'Not sent';
        if (ls.status === 'queued' || ls.status === 'sending') return 'Sending…';
        return '';
    }
    function sendLineCls(s) {
        const st = s && s.last_send && s.last_send.status;
        if (st === 'sent') return 'hrc-ok';
        if (st === 'failed' || st === 'skipped') return 'hrc-bad';
        if (st === 'uncertain') return 'hrc-warn';
        return 'hrc-muted';
    }
    function reminderLine(s, fmt) {
        if (!s || s.signed_at) return '';
        if (s.reminder_sent_at) return `Reminder sent ${fmt(s.reminder_sent_at)}`;
        if (s.reminder_due_at) return `Reminder due ${fmt(s.reminder_due_at)}`;
        return '';
    }
    function sendHistoryHtml(s, fmt) {
        const sends = (s && Array.isArray(s.sends)) ? s.sends : [];
        if (!sends.length) return '';
        const items = sends.map((x) => {
            const bits = [x.purpose === 'reminder' ? 'Reminder' : 'Signing link', SEND_STATUS[x.status] || x.status];
            if (x.at) bits.push(fmt(x.at));
            if (x.to_last4) bits.push(`to ••${x.to_last4}`);
            if (x.requested_by_name) bits.push(`sent by ${iso(x.requested_by_name)}`);
            return `<li>${esc(bits.join(' · '))}${x.error_text ? `<br><span class="hrc-muted">${esc(x.error_text)}</span>` : ''}</li>`;
        }).join('');
        return `<details class="hrc-sends"><summary>Messages (${sends.length})</summary><ul>${items}</ul></details>`;
    }
    function stateSentence(c, fmt) {
        switch (c && c.state) {
            case 'creating': return 'Not created yet — retrying. The contract maker has not answered yet; Jam3ah keeps trying for about an hour.';
            case 'not_created': return 'The contract maker did not create this contract.';
            case 'sent': return 'Sent for signature. Each signer got a WhatsApp message with a signing link of their own.';
            case 'completed': return 'Everyone has signed. The signed copy has not come back yet.';
            case 'received': return 'Everyone has signed and the signed copy came back.';
            case 'expired': return 'The contract maker expired it before everyone signed. Send a new one if it is still needed.';
            case 'cancelled': return 'It was cancelled inside the contract maker.';
            case 'withdrawn': {
                const by = c.withdrawn_by_name ? ` by ${iso(c.withdrawn_by_name)}` : '';
                const when = c.withdrawn_at ? ` on ${fmt(c.withdrawn_at)}` : '';
                return `Withdrawn${by}${when}. The signing links can no longer be used to sign.`;
            }
            default: return '';
        }
    }
    // §R3 R3-3(d): where the signed copy went (computed live by the server).
    function receiptHtml(c, canTeachers) {
        const r = c && c.receipt;
        if (!r) return '';
        if (r.where === 'profile') return `<p class="hrc-line hrc-ok">${esc('Signed copy received and attached to his profile.')}</p>`;
        if (r.where === 'inbox') {
            const link = canTeachers && r.delivery_id
                ? ` <a class="link" href="/?contract=${encodeURIComponent(r.delivery_id)}">Open it in the Contracts inbox</a>` : '';
            return `<p class="hrc-line hrc-warn">${esc('The signed copy came back but is waiting in the Contracts inbox — its email matched no teacher, or more than one. Someone with Teachers access must assign it.')}${link}</p>`;
        }
        if (r.where === 'other_teacher') {
            return `<p class="hrc-line hrc-warn">${esc(`The signed copy was attached to ${iso(r.other_teacher_name || 'another teacher')} — his profile has the email it came back with. Check it in the Contracts inbox.`)}</p>`;
        }
        if (r.where === 'archived') return `<p class="hrc-line hrc-muted">${esc('The signed copy was archived in the Contracts inbox.')}</p>`;
        if (r.where === 'gone') return `<p class="hrc-line hrc-muted">${esc("The signed copy is no longer in Jam3ah's inbox.")}</p>`;
        return '';
    }
    function listRowHtml(c, fmt) {
        const wa = waSummary(c);
        const sent = c.published_at || c.created_at;
        return `<tr data-cm-row="${esc(c.id)}">
            <td class="td-name"><span dir="auto">${esc((c.teacher && c.teacher.name) || '—')}</span></td>
            <td><span dir="auto">${esc(c.title || c.template_name || '—')}</span>${c.title && c.template_name && c.title !== c.template_name ? `<br><span class="mini-sub" dir="auto">${esc(c.template_name)}</span>` : ''}</td>
            <td>${esc(KIND_LABEL[c.kind] || c.kind || '—')}</td>
            <td>${sent ? esc(fmt(sent, true)) : '—'}</td>
            <td>${esc(signedText(c))}</td>
            <td>${stateChip(c)}<div class="hrc-row-sub">${esc(signedText(c))} signed · <span class="${wa.cls}">${esc(wa.text)}</span></div></td>
            <td><span class="${wa.cls}">${esc(wa.text)}</span></td>
        </tr>`;
    }
    // The contract's window. `o`: { canHr, canTeachers, fmt }.
    function detailHtml(c, o) {
        const fmt = o.fmt;
        const sentence = stateSentence(c, fmt);
        let html = `<div class="hrc-detail-state">${stateChip(c)}</div>`;
        if (sentence) html += `<p class="hrc-line">${esc(sentence)}</p>`;
        if (c.state === 'withdrawn' && c.withdraw_reason) html += `<p class="hrc-line hrc-muted">Reason: <span dir="auto">${esc(c.withdraw_reason)}</span></p>`;
        if (c.problem && c.problem_text) html += `<p class="hrc-line hrc-warn" role="status">⚠ ${esc(c.problem_text)}</p>`;
        html += receiptHtml(c, o.canTeachers);
        if (c.email_drift) html += `<p class="hrc-line hrc-warn">${esc(COPY.emailDrift)}</p>`;
        if (c.teacher && c.teacher.exists === false) html += `<p class="hrc-line hrc-warn">${esc(COPY.teacherGone)}</p>`;

        const rows = [
            ['Teacher', `<span dir="auto">${esc((c.teacher && c.teacher.name) || '—')}</span>`],
            ['Contract', `<span dir="auto">${esc(c.title || '—')}</span>`],
            ['Template', `<span dir="auto">${esc(c.template_name || '—')}</span>`],
            ['Kind', esc(KIND_LABEL[c.kind] || c.kind || '—')],
            ['Period in the text', `${esc(fmtYmd(c.contract_start))} → ${esc(fmtYmd(c.contract_end))} (${esc(String(c.duration_days || '—'))} days)`],
            ['Signatures', esc(signedText(c))],
            ['Sent by', esc([c.created_by_name, c.created_at ? fmt(c.created_at) : ''].filter(Boolean).join(' · ') || '—')],
        ];
        if (c.published_at) rows.push(['Published', esc(fmt(c.published_at))]);
        if (c.expires_at && (c.state === 'sent' || c.state === 'creating')) rows.push(['Links expire', esc(fmt(c.expires_at))]);
        if (c.completed_at) rows.push(['Everyone signed', esc(fmt(c.completed_at))]);
        if (c.received_at) rows.push(['Signed copy arrived', esc(fmt(c.received_at))]);
        html += '<div class="detail-grid">' + rows.map(([l, v]) =>
            `<div class="detail-row"><div class="detail-label">${l}</div><div class="detail-value">${v}</div></div>`).join('') + '</div>';

        // Links (the shipped deep links — a door the account cannot open is not drawn).
        const links = [];
        if (o.canTeachers && c.teacher && c.teacher.exists !== false && c.teacher.id) links.push(`<a class="link" href="/?teacher=${encodeURIComponent(c.teacher.id)}">Open teacher</a>`);
        if (o.canHr && c.hr_application_id) links.push(`<a class="link" href="/?hrapp=${encodeURIComponent(c.hr_application_id)}">Open application</a>`);
        if (links.length) html += `<p class="hrc-links">${links.join(' · ')}</p>`;

        // Signers.
        const signers = Array.isArray(c.signers) ? c.signers : [];
        html += '<div class="detail-section"><div class="detail-label">Signers</div>';
        if (!signers.length) {
            html += `<p class="timeline-empty">${c.state === 'creating' ? 'The signers appear once the contract maker has created the contract.' : 'No signers.'}</p>`;
        } else {
            html += '<div class="hrc-signer-list">' + signers.map((s) => {
                const who = s.party === 'teacher' ? 'Teacher' : (s.role || 'Jam3ah');
                const line = sendLine(s, fmt);
                const rem = reminderLine(s, fmt);
                const resend = s.can_resend ? `<button type="button" class="action-btn" data-cm-resend="${esc(s.id)}">Send the link again</button>` : '';
                return `<div class="hrc-signer">
                    <div class="hrc-signer-head">
                        <span class="hrc-signer-name" dir="auto">${esc(s.display_name || s.name || '—')}</span>
                        <span class="hrc-signer-role" dir="auto">${esc(who)}</span>
                        ${s.signed_at ? `<span class="badge badge-completed">Signed ${esc(fmt(s.signed_at))}</span>` : '<span class="badge badge-new">Waiting</span>'}
                    </div>
                    ${line ? `<div class="hrc-signer-line ${sendLineCls(s)}">${esc(line)}</div>` : ''}
                    ${rem ? `<div class="hrc-signer-line hrc-muted">${esc(rem)}</div>` : ''}
                    ${sendHistoryHtml(s, fmt)}
                    ${resend ? `<div class="hrc-signer-actions">${resend}</div>` : ''}
                </div>`;
            }).join('') + '</div>';
        }
        html += '</div>';

        // The boxes as sent (only accounts holding `hr` receive them — R3-2).
        if (Array.isArray(c.variables) && c.variables.length) {
            html += '<div class="detail-section"><div class="detail-label">The boxes as sent</div><div class="detail-grid hrc-boxes-sent">' +
                c.variables.map((v) => `<div class="detail-row"><div class="detail-label" dir="auto">${esc(v.label || v.key)}</div><div class="detail-value hrc-pre" dir="auto">${esc(v.value)}</div></div>`).join('') +
                '</div></div>';
        }
        return html;
    }
    // The teacher profile's block (F). `o`: { canHr, teacher, fmt, managed, managerName }.
    function teacherBlockHtml(list, o) {
        const items = (list || []).slice(0, 5);
        const fmt = o.fmt;
        let html = '<div class="hrc-sub-label">Sent for signature</div>';
        if (items.length) {
            // A column per contract (title on its own line): a long Arabic title
            // beside the chips would squeeze into a narrow column and break up.
            html += '<div class="hrc-mini-list">' + items.map((c) => `
                <div class="hrc-mini">
                    <div class="hrc-mini-title" dir="auto">${esc(c.title || c.template_name || 'Contract')}</div>
                    <div class="mini-sub">${esc([KIND_LABEL[c.kind] || '', (c.published_at || c.created_at) ? 'sent ' + fmt(c.published_at || c.created_at, true) : '', c.signer_count ? `${c.signed_count || 0} of ${c.signer_count} signed` : ''].filter(Boolean).join(' · '))}</div>
                    <div class="hrc-mini-side">${stateChip(c)} <button type="button" class="action-btn" data-cm-open="${esc(c.id)}">Details</button></div>
                </div>`).join('') + '</div>';
        } else {
            html += '<p class="timeline-empty">No contract sent for signature yet.</p>';
        }
        if (o.canHr) {
            const reason = sendBlockedReason(o.teacher, items, o);
            html += `<div class="appt-actions hrc-send-row"><button type="button" class="action-btn gdrive-btn" data-cm-send-teacher${reason ? ' disabled' : ''}>Send a contract</button></div>`;
            if (reason) html += `<p class="field-hint">${esc(reason)}</p>`;
        }
        return html;
    }
    function isOpen(c) { return !!c && (c.state === 'creating' || c.state === 'sent' || c.state === 'completed'); }
    function managedSentence(managerName) {
        const m = managerName || 'his manager';
        return `He is on ${iso(m)}'s team — ${iso(m)} is the one under contract with Jam3ah.`;
    }
    // Why "Send a contract" is disabled for this teacher, or ''.
    function sendBlockedReason(t, contracts, o) {
        if (!t) return '';
        if (t.manager_id) return managedSentence((o && o.managerName) || t.manager_name);
        if (t.active === false) return COPY.inactiveTeacher;
        if ((contracts || []).some(isOpen)) return COPY.openOnProfile;
        return '';
    }
    function appLineHtml(c, fmt) {
        if (!c) return '<span class="hrc-muted">None sent for signature.</span>';
        return `${stateChip(c)} <span class="mini-sub">${esc([c.signer_count ? `${c.signed_count || 0} of ${c.signer_count} signed` : '', (c.published_at || c.created_at) ? 'sent ' + fmt(c.published_at || c.created_at, true) : ''].filter(Boolean).join(' · '))}</span> <button type="button" class="action-btn" data-cm-open="${esc(c.id)}">Details</button>`;
    }
    function hiredChipHtml(c) {
        if (!c) return '';
        const s = stateOf(c);
        return ` <span class="badge ${s.cls} hrc-hired-chip" title="Contract sent for signature">${esc(s.label)}</span>`;
    }
    // The not-set-up line, by the catalogue's reason.
    function offLine(reason, where) {
        if (reason === 'not_configured' || !reason) return COPY.notSetUp;
        if (where === 'settings') {
            if (reason === 'unauthorized') return "it refused Jam3ah's key";
            if (reason === 'malformed') return 'its answer could not be read';
            return 'it did not answer';
        }
        const hire = where === 'hire';
        if (reason === 'unauthorized') return hire ? COPY.hireUnauthorized : COPY.listUnauthorized;
        if (reason === 'malformed') return hire ? COPY.hireMalformed : COPY.listMalformed;
        return hire ? COPY.hireUnreachable : COPY.listUnreachable;
    }
    // The ✓ Hire flow's message once the contract call has answered.
    function afterHireMessage(r) {
        if (r && r.ok) {
            const st = r.contract && r.contract.state;
            if (st === 'not_created') return { ok: false, message: notSentMessage(r.contract.problem_text || 'the contract maker refused it') };
            if (st === 'creating') return { ok: true, message: 'Hired. The contract maker has not answered yet — Jam3ah keeps trying; follow it in HR → Contracts.' };
            return { ok: true, message: COPY.hireSent };
        }
        return { ok: false, message: notSentMessage((r && r.reason) || COPY.failedGeneric) };
    }
    // The send window's message once POST /api/hr/contracts has answered 201.
    function sentMessage(c) {
        const st = c && c.state;
        if (st === 'not_created') return { ok: false, message: `The contract was not created: ${String(c.problem_text || 'the contract maker refused it').trim().replace(/[.!]+$/, '')}.` };
        if (st === 'creating') return { ok: true, message: 'Saved. The contract maker has not answered yet — Jam3ah keeps trying.' };
        return { ok: true, message: 'Contract created — WhatsApp messages are on their way.' };
    }
    function notSentMessage(reason) {
        const r = String(reason || '').trim().replace(/[.!]+$/, '');
        return `Hired. The contract was not sent: ${r}. Send it from HR → Contracts.`;
    }
    // "Test connection" (A16).
    function testResultText(r) {
        if (!r) return { ok: false, text: COPY.failedGeneric };
        const j = r.json || {};
        if (!r.ok) return { ok: false, text: j.error || COPY.failedGeneric };
        if (j.maker === 'ok') {
            const n = Number(j.templates) || 0;
            return { ok: true, text: `Connected — ${n} ${n === 1 ? 'template is' : 'templates are'} offered to Jam3ah.` };
        }
        const map = {
            not_configured: COPY.notSetUp,
            unreachable: 'The contract maker did not answer.',
            unauthorized: "The contract maker refused Jam3ah's key.",
            malformed: "The contract maker's answer could not be read.",
            sign_base_mismatch: COPY.signBaseMismatch,
            origin_mismatch: COPY.signBaseMismatch,
        };
        return { ok: false, text: j.error || map[j.maker] || `The connection test failed (${String(j.maker || 'unknown')}).` };
    }
    // Settings Save — what the PUT body becomes, or an error sentence.
    function settingsBody(rows, wa) {
        const signers = {};
        for (const r of rows || []) {
            const name = String(r.name == null ? '' : r.name).trim();
            const phone = String(r.phone == null ? '' : r.phone).replace(/[\s-]/g, '');
            if (!name || name.length > 80 || /[\r\n]/.test(name)) return { error: COPY.settingsNameBad };
            if (phone && !PHONE_RE.test(phone)) return { error: COPY.settingsPhoneBad };
            signers[r.key] = { name, phone };
        }
        const w = wa || {};
        const out = { sign: String(w.sign || '').trim(), reminder: String(w.reminder || '').trim(), language: String(w.language || '').trim() };
        if (!out.sign || !out.reminder || !out.language) return { error: COPY.settingsWaBad };
        return { body: { signers, wa: out } };
    }

    const PURE = {
        COPY, STATE, KIND_LABEL, FILTERS, EMPTY, FIELD_HINT, RATE_NOTE, SEND_STATUS, FSI, PDI,
        esc, iso, validYmd, addDaysYmd, dmy, fmtYmd, durationOk, datesOf, datesHint, fieldOf, varsOf, mappedValue,
        rateText, firstEmptyBox, collectVariables, boxesHtml, signersHtml, stateChip, signedText, waSummary,
        sendLine, reminderLine, stateSentence, receiptHtml, listRowHtml, detailHtml, teacherBlockHtml, isOpen,
        managedSentence, sendBlockedReason, appLineHtml, hiredChipHtml, offLine, afterHireMessage, sentMessage, notSentMessage,
        testResultText, settingsBody,
    };
    if (typeof module !== 'undefined' && module.exports && typeof window === 'undefined') { module.exports = PURE; return; }

    // ══════════════════════════════ the DOM layer ══════════════════════════════
    const window_ = root;
    const document_ = root.document;
    if (!document_ || window_.HrContracts) return;
    const $ = (id) => document_.getElementById(id);

    function fmt(v, dateOnly) {
        const K = window_.KwTime;
        if (!v) return '';
        if (!K || typeof K.fmt !== 'function') return String(v);
        return dateOnly
            ? K.fmt(v, { day: '2-digit', month: 'short', year: 'numeric' })
            : K.fmt(v, { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
    }
    function todayYmd() {
        const K = window_.KwTime;
        return K && typeof K.todayYmd === 'function' ? K.todayYmd() : new Date().toISOString().slice(0, 10);
    }
    function gotoLogin() {
        const here = window_.location.pathname + window_.location.search;
        const next = here && here !== '/' ? '?next=' + encodeURIComponent(here) : '';
        window_.location.href = '/login' + next;
    }
    // Every POST/PUT carries Content-Type: application/json — a bodyless one sends
    // `{}` (amendment A7: the server refuses anything else with 415).
    async function call(method, url, body) {
        const opts = { method, headers: {}, credentials: 'same-origin' };
        if (method !== 'GET') { opts.headers['Content-Type'] = 'application/json'; opts.body = JSON.stringify(body === undefined ? {} : body); }
        let res;
        try { res = await fetch(url, opts); } catch (_) { return { ok: false, status: 0, json: { error: 'The panel could not reach the server. Check the connection and try again.' } }; }
        if (res.status === 401) { gotoLogin(); throw new Error('unauthorized'); }
        let json = null;
        try { json = await res.json(); } catch (_) { /* not JSON */ }
        return { ok: res.ok, status: res.status, json };
    }
    const errOf = (r, fallback) => (r && r.json && r.json.error) || fallback || COPY.failedGeneric;
    function toast(message, kind) {
        const host = $('toastHost');
        if (!host) return;
        const el = document_.createElement('div');
        el.className = 'toast' + (kind ? ' toast-' + kind : '');
        el.textContent = message;
        el.addEventListener('click', () => el.remove());
        host.appendChild(el);
        while (host.children.length > 3) host.removeChild(host.firstChild);
        window_.requestAnimationFrame(() => el.classList.add('show'));
        setTimeout(() => { el.classList.remove('show'); setTimeout(() => { if (el.parentNode) el.remove(); }, 300); }, 5200);
    }
    // THE innerHTML sink: every caller passes markup built from esc()'d values.
    function paint(el, html) { if (el) el.innerHTML = html; }
    function show_(el, on) { if (el) el.style.display = on ? '' : 'none'; }

    // ── who is looking ──
    let me = null;
    let meLoad = null;
    function loadMe() {
        if (meLoad) return meLoad;
        meLoad = (async () => {
            let r = null;
            try { r = await call('GET', '/api/admin/me'); } catch (_) { meLoad = null; return false; }
            if (!r || !r.ok || !r.json) { meLoad = null; return false; }
            me = r.json;
            return true;
        })();
        return meLoad;
    }
    function hasArea(a) {
        if (!me) return false;
        if (me.full_access === true) return true;
        return Array.isArray(me.areas) && me.areas.indexOf(a) >= 0;
    }
    const isFull = () => !!(me && me.full_access === true);

    // ── the catalogue and the signer settings (60 s caches) ──
    let cat = null; let catAt = 0; let catLoad = null;
    function loadCatalogue(force) {
        if (!force && cat && Date.now() - catAt < 60000) return Promise.resolve(cat);
        if (catLoad) return catLoad;
        catLoad = (async () => {
            const r = await call('GET', '/api/hr/contract-templates');
            catLoad = null;
            if (r.ok && r.json) { cat = r.json; catAt = Date.now(); return cat; }
            return { enabled: false, reason: r.status === 503 ? 'not_configured' : 'unreachable', templates: [], error: errOf(r) };
        })().catch((e) => { catLoad = null; throw e; });
        return catLoad;
    }
    let sett = null; let settAt = 0;
    async function loadSettings(force) {
        if (!force && sett && Date.now() - settAt < 60000) return sett;
        const r = await call('GET', '/api/hr/contract-settings');
        if (r.ok && r.json) { sett = r.json; settAt = Date.now(); return sett; }
        return null;
    }
    function templateById(c, id) { return (c && Array.isArray(c.templates) ? c.templates : []).find((t) => t && t.id === id) || null; }
    function templateOptions(c, selected) {
        const list = (c && Array.isArray(c.templates)) ? c.templates : [];
        // The (often Arabic) name is isolated inside an English option, so the
        // "· 365 days" after it keeps its order.
        return list.map((t) => `<option value="${esc(t.id)}"${t.id === selected ? ' selected' : ''}>${esc(iso(t.name))}${t.durationDays ? ` · ${esc(String(t.durationDays))} days` : ''}</option>`).join('');
    }

    // ── reading boxes back from the DOM ──
    function readBoxes(container) {
        const out = {};
        if (!container) return out;
        container.querySelectorAll('[data-cm-box]').forEach((el) => { out[el.getAttribute('data-cm-box')] = el.value; });
        return out;
    }
    // Writes the mapped boxes that the operator has not typed into.
    function syncMapped(container, template, src, dirty) {
        if (!container || !template) return;
        for (const v of varsOf(template)) {
            const field = fieldOf(v);
            if (!field || dirty[v.key]) continue;
            const el = container.querySelector(`[data-cm-box="${cssEsc(v.key)}"]`);
            if (el) el.value = mappedValue(field, src);
        }
    }
    function cssEsc(s) { return String(s).replace(/["\\]/g, '\\$&'); }

    // ════════════════════════ A. the hire window's block ════════════════════════
    const hire = { appId: null, gen: 0, cat: null, prefill: null, prefillErr: '', settings: null, template: null, dirty: {}, wired: false, lastErr: '' };
    function hireSource() {
        const p = (hire.prefill && hire.prefill.values) || {};
        const tiers = !!document_.querySelector('#hrHireRateModeToggle [data-ratemode="tiers"].active');
        const rateIn = $('hrHireRate');
        const subj = $('hrHireSubjects');
        const email = $('hrHireEmail');
        const d = datesOf(($('hrHireCmStart') || {}).value, ($('hrHireCmDuration') || {}).value);
        return {
            person_name: p.person_name || '',
            person_phone: p.person_phone || '',
            person_email: String((email && email.value) || '').trim().toLowerCase(),
            hourly_rate_kwd: tiers ? '' : rateText(rateIn && rateIn.value),
            subjects: String((subj && subj.value) || '').trim(),
            today: dmy(todayYmd()),
            contract_start: d ? d.startDmy : '',
            contract_end: d ? d.endDmy : '',
        };
    }
    function hireFileChosen() { const f = $('hrHireContract'); return !!(f && f.files && f.files.length); }
    function renderHireDates() {
        const hint = $('hrHireCmDatesHint');
        const txt = datesHint(($('hrHireCmStart') || {}).value, ($('hrHireCmDuration') || {}).value, todayYmd());
        if (hint) { hint.textContent = txt; show_(hint, !!txt); }
    }
    function renderHireBlock() {
        const sel = $('hrHireCmTemplate');
        const note = $('hrHireCmNote');
        const fields = $('hrHireCmFields');
        if (!sel) return;
        const c = hire.cat;
        if (!c) { show_(sel, false); show_(fields, false); paint(note, esc('Reading the contract templates…')); show_(note, true); return; }
        if (!c.enabled) {
            show_(sel, false); show_(fields, false);
            paint(note, esc(offLine(c.reason, 'hire'))); show_(note, true);
            return;
        }
        show_(sel, true);
        const file = hireFileChosen();
        const current = file ? '' : (hire.template ? hire.template.id : '');
        paint(sel, `<option value="">${esc(COPY.noneOption)}</option>${templateOptions(c, current)}`);
        sel.value = current;
        sel.disabled = file;
        if (file) { paint(note, esc(COPY.fileAttached)); show_(note, true); }
        else if (!(c.templates || []).length) { paint(note, esc('The contract maker offers no template for Jam3ah right now.')); show_(note, true); }
        else { paint(note, ''); show_(note, false); }
        if (!hire.template || file) { show_(fields, false); return; }
        show_(fields, true);
        const t = hire.template;
        const boxes = $('hrHireCmBoxes');
        const prior = readBoxes(boxes);
        const src = hireSource();
        const values = {};
        for (const v of varsOf(t)) {
            const field = fieldOf(v);
            values[v.key] = hire.dirty[v.key] ? (prior[v.key] != null ? prior[v.key] : '') : (field ? mappedValue(field, src) : (prior[v.key] || ''));
        }
        paint(boxes, boxesHtml(t, values, { prefix: 'hrHireCm', rateNote: null }));
        const person = hire.prefill ? hire.prefill.person : null;
        paint($('hrHireCmSigners'), hire.prefillErr
            ? `<p class="hrc-line hrc-bad">${esc(hire.prefillErr)}</p>`
            : signersHtml(t, person || { name: '', has_phone: false }, hire.settings ? hire.settings.first_party : null));
        renderHireDates();
    }
    function resyncHire() {
        if (!hire.template) return;
        syncMapped($('hrHireCmBoxes'), hire.template, hireSource(), hire.dirty);
        renderHireDates();
    }
    function wireHire() {
        if (hire.wired) return;
        const sel = $('hrHireCmTemplate');
        if (!sel) return;
        hire.wired = true;
        sel.addEventListener('change', () => {
            hire.template = templateById(hire.cat, sel.value);
            hire.dirty = {};
            if (hire.template) {
                const s = $('hrHireCmStart'); const d = $('hrHireCmDuration');
                if (s && !validYmd(s.value)) s.value = todayYmd();
                if (d) d.value = String(hire.template.durationDays || 365);
            }
            clearStaleError();
            renderHireBlock();
        });
        ['hrHireCmStart', 'hrHireCmDuration'].forEach((id) => { const el = $(id); if (el) el.addEventListener('input', resyncHire); });
        ['hrHireRate', 'hrHireSubjects', 'hrHireEmail'].forEach((id) => { const el = $(id); if (el) el.addEventListener('input', resyncHire); });
        const tog = $('hrHireRateModeToggle');
        if (tog) tog.addEventListener('click', () => setTimeout(resyncHire, 0));
        const file = $('hrHireContract');
        if (file) file.addEventListener('change', () => { if (hireFileChosen()) { hire.template = null; hire.dirty = {}; clearStaleError(); } renderHireBlock(); });
        const boxes = $('hrHireCmBoxes');
        if (boxes) {
            boxes.addEventListener('input', (ev) => { const k = ev.target && ev.target.getAttribute && ev.target.getAttribute('data-cm-box'); if (k) hire.dirty[k] = true; });
            // The evaluation strip fills Subjects without an input event — catch up
            // whenever the operator comes back to the boxes.
            boxes.addEventListener('focusin', resyncHire);
        }
    }
    async function openHire(opts) {
        const o = opts || {};
        wireHire();
        const gen = ++hire.gen;
        hire.appId = o.applicationId || null;
        hire.template = null; hire.dirty = {}; hire.prefill = null; hire.prefillErr = ''; hire.settings = null;
        const s = $('hrHireCmStart'); const d = $('hrHireCmDuration');
        if (s) s.value = todayYmd();
        if (d) d.value = '';
        paint($('hrHireCmBoxes'), ''); paint($('hrHireCmSigners'), '');
        hire.cat = null;
        renderHireBlock();
        let c;
        try { c = await loadCatalogue(false); } catch (_) { return; }
        if (gen !== hire.gen) return;
        hire.cat = c;
        renderHireBlock();
        if (!c.enabled || !hire.appId) return;
        try {
            const [pr, st] = await Promise.all([
                call('GET', `/api/hr/contract-prefill?application_id=${encodeURIComponent(hire.appId)}`),
                loadSettings(false),
            ]);
            if (gen !== hire.gen) return;
            if (pr.ok && pr.json) hire.prefill = pr.json; else hire.prefillErr = errOf(pr);
            hire.settings = st;
            renderHireBlock();
        } catch (_) { /* 401 → login */ }
    }
    // Called by the ✓ Hire handler BEFORE the hire request: null (no contract),
    // { error } (stop the hire, show the sentence) or the contract to send.
    // A refusal this block wrote into #hrHireError no longer applies once the
    // template changes or a signed file is attached — take it away (only ours).
    function clearStaleError() {
        const el = $('hrHireError');
        if (el && hire.lastErr && el.textContent === hire.lastErr) el.textContent = '';
        hire.lastErr = '';
    }
    function hirePlan() {
        const p = planOf();
        hire.lastErr = p && p.error ? p.error : '';
        return p;
    }
    function planOf() {
        const sel = $('hrHireCmTemplate');
        if (!hire.cat || !hire.cat.enabled || !sel || sel.disabled || !sel.value || hireFileChosen()) return null;
        const t = templateById(hire.cat, sel.value);
        if (!t) return { error: COPY.pickTemplate };
        resyncHire();
        if (hire.prefillErr) return { error: hire.prefillErr };
        if (!hire.prefill) return { error: COPY.prefillLoading };
        if (!hire.prefill.person || !hire.prefill.person.has_phone) return { error: COPY.noPhoneCandidate };
        const email = String(($('hrHireEmail') || {}).value || '').trim();
        if (!email) return { error: COPY.needEmail };
        const start = ($('hrHireCmStart') || {}).value;
        const days = ($('hrHireCmDuration') || {}).value;
        if (!validYmd(start)) return { error: COPY.badStart };
        if (!durationOk(days)) return { error: COPY.badDuration };
        const values = readBoxes($('hrHireCmBoxes'));
        const empty = firstEmptyBox(t, values);
        if (empty) return { error: COPY.emptyBox(empty.label || empty.key) };
        return { template_id: t.id, duration_days: Number(days), contract_start: start, variables: collectVariables(t, values) };
    }
    // Only after a SUCCESSFUL hire. Never throws; the hire is never undone.
    async function afterHire(args) {
        const a = args || {};
        const plan = a.plan || null;
        const teacherId = a.teacher && a.teacher.id;
        if (!plan || plan.error || !teacherId) return afterHireMessage({ ok: false, reason: COPY.failedGeneric });
        toast(COPY.hireSending);
        let r;
        try {
            r = await call('POST', '/api/hr/contracts', Object.assign({ teacher_id: teacherId, hr_application_id: a.applicationId || undefined }, plan));
        } catch (_) { return afterHireMessage({ ok: false, reason: COPY.failedGeneric }); }
        const out = r.ok ? afterHireMessage({ ok: true, contract: r.json && r.json.contract }) : afterHireMessage({ ok: false, reason: errOf(r) });
        if (listShown()) loadList(false);
        return out;
    }

    // ═══════════════════════════ B. HR → Contracts ═══════════════════════════
    const list = { filter: 'open', q: '', gen: 0, rows: null, sig: '', wired: false, timer: null };
    function listShown() {
        const sub = $('hr-contracts'); const view = $('view-hr');
        return !!(sub && sub.classList.contains('active') && view && view.classList.contains('active'));
    }
    function wireList() {
        if (list.wired) return;
        const filter = $('hrContractsFilter');
        if (!filter) return;
        list.wired = true;
        // The four options are static markup (admin.html) — the same FILTERS list
        // run75-panel.test.js holds them to.
        filter.value = list.filter;
        filter.addEventListener('change', () => { list.filter = filter.value; loadList(true); });
        let deb = null;
        const q = $('hrContractsSearch');
        if (q) q.addEventListener('input', () => { clearTimeout(deb); deb = setTimeout(() => { list.q = q.value.trim(); loadList(false); }, 300); });
        const nb = $('hrContractsNewBtn');
        if (nb) nb.addEventListener('click', () => openSend({}));
        const sb = $('hrContractsSettingsBtn');
        if (sb) sb.addEventListener('click', () => openSettings());
        const body = $('hrContractsTableBody');
        if (body) body.addEventListener('click', (ev) => {
            const tr = ev.target.closest && ev.target.closest('[data-cm-row]');
            if (tr) openDetail(tr.getAttribute('data-cm-row'));
        });
    }
    async function show() {
        wireList();
        await loadMe();
        show_($('hrContractsSettingsBtn'), isFull());
        loadList(list.rows === null);
        loadCatalogue(false).then(renderListBanner).catch(() => { /* 401 */ });
        armListTimer();
    }
    function renderListBanner(c) {
        const banner = $('hrContractsBanner');
        const nb = $('hrContractsNewBtn');
        const on = !!(c && c.enabled);
        if (nb) nb.disabled = !on;
        if (banner) {
            const txt = on ? '' : offLine(c && c.reason, 'list');
            banner.textContent = txt;
            show_(banner, !!txt);
        }
    }
    async function loadList(showLoading) {
        const gen = ++list.gen;
        const loading = $('hrContractsLoading');
        if (showLoading) show_(loading, true);
        const params = new URLSearchParams({ state: list.filter, limit: '200' });
        if (list.q) params.set('q', list.q);
        let r;
        try { r = await call('GET', `/api/hr/contracts?${params}`); } catch (_) { return; }
        if (gen !== list.gen) return;
        show_(loading, false);
        const err = $('hrContractsError');
        if (!r.ok) { if (err) { err.textContent = errOf(r); show_(err, true); } return; }
        if (err) show_(err, false);
        const rows = (r.json && Array.isArray(r.json.contracts)) ? r.json.contracts : [];
        const sig = JSON.stringify(rows);
        if (sig === list.sig && list.rows !== null) return;   // nothing changed — no repaint
        list.sig = sig; list.rows = rows;
        const table = $('hrContractsTable'); const empty = $('hrContractsEmpty');
        paint($('hrContractsTableBody'), rows.map((c) => listRowHtml(c, fmt)).join(''));
        show_(table, rows.length > 0);
        if (empty) { empty.textContent = list.q ? 'No contract matches that name.' : (EMPTY[list.filter] || EMPTY.all); show_(empty, !rows.length); }
    }
    // A quiet refresh every 30 s while the sub-tab is on screen and no window is
    // open — off under JAM3AH_LIVE_OFF (the manual's harness), like the panel's
    // own live lists (Run 72).
    function armListTimer() {
        if (list.timer) return;
        const tick = () => {
            list.timer = null;
            if (!listShown()) return;
            if (window_.JAM3AH_LIVE_OFF !== true && document_.visibilityState !== 'hidden' && !document_.querySelector('.modal-overlay.active')) loadList(false);
            list.timer = setTimeout(tick, 30000);
        };
        list.timer = setTimeout(tick, 30000);
    }

    // ═══════════════════════════ C. the send window ═══════════════════════════
    const send = { gen: 0, teacher: null, locked: false, appId: null, cat: null, template: null, prefill: null, prefillErr: '',
        managed: '', open: null, settings: null, dirty: {}, teachers: null, wired: false, busy: false, after: null };
    function sendSource() {
        const p = (send.prefill && send.prefill.values) || {};
        const d = datesOf(($('hrContractStart') || {}).value, ($('hrContractDuration') || {}).value);
        return {
            person_name: p.person_name || '', person_phone: p.person_phone || '', person_email: p.person_email || '',
            hourly_rate_kwd: p.hourly_rate_kwd == null ? '' : String(p.hourly_rate_kwd), subjects: p.subjects || '',
            today: p.today || dmy(todayYmd()), contract_start: d ? d.startDmy : '', contract_end: d ? d.endDmy : '',
        };
    }
    function sendError(msg, html) {
        const el = $('hrContractSendError');
        if (!el) return;
        if (html) paint(el, html); else el.textContent = msg || '';
        show_(el, !!(msg || html));
    }
    // Why Send must stay disabled right now ('' = it may be pressed).
    function sendBlocker() {
        if (!send.cat || !send.cat.enabled) return offLine(send.cat && send.cat.reason, 'list');
        if (!send.teacher) return COPY.pickTeacher;
        if (send.managed) return send.managed;
        if (send.open) return `A contract sent on ${fmt(send.open.published_at || send.open.created_at, true)} is still open — withdraw it first.`;
        if (send.prefillErr) return send.prefillErr;
        if (!send.prefill) return COPY.prefillLoading;
        if (!send.prefill.person || !send.prefill.person.has_phone) return COPY.noPhoneTeacher;
        if (!String(send.prefill.person.email || '').trim()) return COPY.noEmailTeacher;
        if (!send.template) return COPY.pickTemplate;
        return '';
    }
    function renderSend() {
        const tIn = $('hrContractTeacher');
        const chosen = $('hrContractTeacherChosen');
        const res = $('hrContractTeacherResults');
        if (send.teacher) {
            show_(tIn, false); show_(res, false);
            paint(chosen, `<span class="hrc-chosen-name" dir="auto">${esc(send.teacher.name)}</span>${send.locked ? '' : ' <button type="button" class="action-btn" data-cm-change-teacher>Change</button>'}`);
            show_(chosen, true);
        } else {
            show_(tIn, true); show_(chosen, false);
        }
        const tSel = $('hrContractTemplate');
        const c = send.cat;
        if (tSel) {
            paint(tSel, `<option value="">Choose a template</option>${templateOptions(c, send.template ? send.template.id : '')}`);
            tSel.value = send.template ? send.template.id : '';
            tSel.disabled = !(c && c.enabled);
        }
        const fields = $('hrContractFields');
        const ready = !!(send.template && send.teacher && send.prefill && !send.managed && !send.open);
        show_(fields, ready);
        if (ready) {
            const boxes = $('hrContractBoxes');
            const prior = readBoxes(boxes);
            const src = sendSource();
            const values = {};
            for (const v of varsOf(send.template)) {
                const field = fieldOf(v);
                if (send.dirty[v.key]) values[v.key] = prior[v.key] != null ? prior[v.key] : (send.after && send.after[v.key] != null ? send.after[v.key] : '');
                else values[v.key] = field ? mappedValue(field, src) : (prior[v.key] || '');
            }
            paint(boxes, boxesHtml(send.template, values, { prefix: 'hrContract', rateNote: send.prefill.rate_note }));
            paint($('hrContractSigners'), signersHtml(send.template, send.prefill.person, send.settings ? send.settings.first_party : null));
            renderSendDates();
        }
        const blocker = sendBlocker();
        const btn = $('hrContractSendBtn');
        if (btn) btn.disabled = !!blocker || send.busy;
        if (send.open) {
            sendError('', `${esc(`A contract sent on ${fmt(send.open.published_at || send.open.created_at, true)} is still open — withdraw it first.`)} <button type="button" class="action-btn" data-cm-open="${esc(send.open.id)}">Open it</button>`);
        } else if (blocker && send.teacher && blocker !== COPY.pickTemplate && blocker !== COPY.prefillLoading) {
            sendError(blocker);
        } else sendError('');
    }
    function renderSendDates() {
        const hint = $('hrContractDatesHint');
        const txt = datesHint(($('hrContractStart') || {}).value, ($('hrContractDuration') || {}).value, todayYmd());
        if (hint) { hint.textContent = txt; show_(hint, !!txt); }
    }
    function resyncSend() {
        if (!send.template) return;
        syncMapped($('hrContractBoxes'), send.template, sendSource(), send.dirty);
        renderSendDates();
    }
    function wireSend() {
        if (send.wired) return;
        const modal = $('hrContractModal');
        if (!modal) return;
        send.wired = true;
        $('hrContractClose').addEventListener('click', closeSend);
        $('hrContractCancel').addEventListener('click', closeSend);
        modal.addEventListener('click', (ev) => {
            if (ev.target === modal) { closeSend(); return; }
            const pick = ev.target.closest && ev.target.closest('[data-cm-pick]');
            if (pick && !pick.disabled) { pickTeacher(pick.getAttribute('data-cm-pick')); return; }
            if (ev.target.closest && ev.target.closest('[data-cm-change-teacher]')) {
                send.teacher = null; send.prefill = null; send.prefillErr = ''; send.managed = ''; send.open = null;
                const tIn = $('hrContractTeacher'); if (tIn) { tIn.value = ''; }
                renderSend(); renderResults();
                if (tIn) tIn.focus();
                return;
            }
            const op = ev.target.closest && ev.target.closest('[data-cm-open]');
            if (op) { const id = op.getAttribute('data-cm-open'); closeSend(); openDetail(id); }
        });
        let deb = null;
        $('hrContractTeacher').addEventListener('input', () => { clearTimeout(deb); deb = setTimeout(renderResults, 150); });
        $('hrContractTemplate').addEventListener('change', () => {
            send.template = templateById(send.cat, $('hrContractTemplate').value);
            send.dirty = {}; send.after = null;
            if (send.template) {
                const s = $('hrContractStart'); const d = $('hrContractDuration');
                if (s && !validYmd(s.value)) s.value = todayYmd();
                if (d) d.value = String(send.template.durationDays || 365);
            }
            renderSend();
        });
        ['hrContractStart', 'hrContractDuration'].forEach((id) => $(id).addEventListener('input', resyncSend));
        const boxes = $('hrContractBoxes');
        boxes.addEventListener('input', (ev) => { const k = ev.target && ev.target.getAttribute && ev.target.getAttribute('data-cm-box'); if (k) send.dirty[k] = true; });
        $('hrContractSendBtn').addEventListener('click', doSend);
    }
    function closeSend() { const m = $('hrContractModal'); if (m) m.classList.remove('active'); send.gen++; }
    // The teacher search (GET /api/teachers — admitted for `hr`, money stripped).
    async function ensureTeachers() {
        if (send.teachers) return send.teachers;
        const r = await call('GET', '/api/teachers');
        send.teachers = (r.ok && Array.isArray(r.json)) ? r.json : [];
        return send.teachers;
    }
    function renderResults() {
        const res = $('hrContractTeacherResults');
        const q = String(($('hrContractTeacher') || {}).value || '').trim().toLowerCase();
        if (!res) return;
        if (!q || !send.teachers) { paint(res, ''); show_(res, false); return; }
        const hits = send.teachers.filter((t) => t && t.active !== false && String(t.name || '').toLowerCase().indexOf(q) >= 0).slice(0, 12);
        if (!hits.length) { paint(res, '<div class="hrc-result hrc-muted">No active teacher has that name.</div>'); show_(res, true); return; }
        paint(res, hits.map((t) => {
            const blocked = t.manager_id ? managedSentence(t.manager_name) : '';
            return `<button type="button" class="hrc-result" data-cm-pick="${esc(t.id)}"${blocked ? ' disabled' : ''}>
                <span dir="auto">${esc(t.name)}</span>${blocked ? `<span class="hrc-result-why">${esc(blocked)}</span>` : ''}</button>`;
        }).join(''));
        show_(res, true);
    }
    async function pickTeacher(id) {
        const t = (send.teachers || []).find((x) => String(x.id) === String(id));
        if (!t) return;
        await setTeacher({ id: t.id, name: t.name, manager_id: t.manager_id, manager_name: t.manager_name, active: t.active });
    }
    async function setTeacher(t) {
        const gen = ++send.gen;
        send.teacher = { id: t.id, name: t.name };
        send.prefill = null; send.prefillErr = ''; send.open = null;
        send.managed = t.manager_id ? managedSentence(t.manager_name) : '';
        if (t.active === false) send.prefillErr = COPY.inactiveTeacher;
        renderSend();
        show_($('hrContractTeacherResults'), false);
        if (send.managed || t.active === false) return;
        let pr; let open;
        try {
            [pr, open] = await Promise.all([
                call('GET', `/api/hr/contract-prefill?teacher_id=${encodeURIComponent(t.id)}`),
                call('GET', `/api/hr/contracts?teacher_id=${encodeURIComponent(t.id)}&state=open&limit=5`),
            ]);
        } catch (_) { return; }
        if (gen !== send.gen) return;
        if (pr.ok && pr.json) send.prefill = pr.json;
        else if (pr.json && pr.json.code === 'teacher_managed') send.managed = errOf(pr);
        else send.prefillErr = errOf(pr);
        const rows = (open && open.ok && open.json && Array.isArray(open.json.contracts)) ? open.json.contracts : [];
        send.open = rows.find(isOpen) || null;
        renderSend();
    }
    // opts: { teacher: {id,name,active,manager_id,manager_name}, lock, from: <contract row> }
    async function openSend(opts) {
        const o = opts || {};
        await loadMe();
        if (!hasArea('hr')) return;
        wireSend();
        const modal = $('hrContractModal');
        if (!modal) return;
        send.teacher = null; send.locked = !!o.lock; send.appId = null; send.template = null; send.prefill = null;
        send.prefillErr = ''; send.managed = ''; send.open = null; send.dirty = {}; send.after = null; send.busy = false;
        $('hrContractTeacher').value = '';
        paint($('hrContractTeacherResults'), '');
        $('hrContractStart').value = todayYmd();
        $('hrContractDuration').value = '';
        paint($('hrContractBoxes'), ''); paint($('hrContractSigners'), '');
        sendError('');
        $('hrContractTitle').textContent = o.from ? 'Edit and send again' : 'Send a contract';
        send.cat = null;
        renderSend();
        modal.classList.add('active');
        const gen = send.gen;
        let c; let st;
        try { [c, st] = await Promise.all([loadCatalogue(false), loadSettings(false)]); } catch (_) { return; }
        if (gen !== send.gen) return;
        send.cat = c; send.settings = st;
        if (o.from) {
            const f = o.from;
            send.appId = f.hr_application_id || null;
            send.template = templateById(c, f.template_id);
            $('hrContractStart').value = validYmd(String(f.contract_start || '').slice(0, 10)) ? String(f.contract_start).slice(0, 10) : todayYmd();
            $('hrContractDuration').value = String(f.duration_days || (send.template && send.template.durationDays) || '');
            send.after = {};
            for (const v of (f.variables || [])) { send.after[v.key] = v.value; send.dirty[v.key] = true; }
            if (!send.template) sendError('The template of this contract is no longer offered by the contract maker — choose another one.');
        }
        if (o.teacher) { await setTeacher(o.teacher); if (o.from) { /* boxes keep the row's values (dirty) */ renderSend(); } }
        else {
            renderSend();
            ensureTeachers().then(() => { if (gen === send.gen) renderResults(); }).catch(() => { /* 401 */ });
            const tIn = $('hrContractTeacher'); if (tIn) tIn.focus();
        }
    }
    async function doSend() {
        if (send.busy) return;
        const blocker = sendBlocker();
        if (blocker) { sendError(blocker); return; }
        const start = $('hrContractStart').value;
        const days = $('hrContractDuration').value;
        if (!validYmd(start)) { sendError(COPY.badStart); return; }
        if (!durationOk(days)) { sendError(COPY.badDuration); return; }
        resyncSend();
        const values = readBoxes($('hrContractBoxes'));
        const empty = firstEmptyBox(send.template, values);
        if (empty) { sendError(COPY.emptyBox(empty.label || empty.key)); return; }
        const body = {
            teacher_id: send.teacher.id, template_id: send.template.id, duration_days: Number(days),
            contract_start: start, variables: collectVariables(send.template, values),
        };
        if (send.appId) body.hr_application_id = send.appId;
        send.busy = true;
        const btn = $('hrContractSendBtn'); if (btn) btn.disabled = true;
        let r;
        try { r = await call('POST', '/api/hr/contracts', body); } catch (_) { send.busy = false; return; }
        send.busy = false;
        if (!r.ok) {
            if (r.json && r.json.code === 'open_contract_exists' && r.json.contract_id) {
                sendError('', `${esc(errOf(r))} <button type="button" class="action-btn" data-cm-open="${esc(r.json.contract_id)}">Open it</button>`);
            } else sendError(errOf(r));
            if (btn) btn.disabled = false;
            return;
        }
        const c = r.json && r.json.contract;
        const teacherId = send.teacher.id;
        closeSend();
        const m = sentMessage(c);
        toast(m.message, m.ok ? undefined : 'warn');
        if (listShown()) loadList(false);
        refreshTeacherBlock(teacherId);
        if (c && c.id) openDetail(c.id);
    }

    // ═══════════════════════════ D. a contract's window ═══════════════════════════
    const det = { id: null, row: null, gen: 0, wired: false, followTimer: null, busy: false };
    function wireDetail() {
        if (det.wired) return;
        const modal = $('hrContractDetailModal');
        if (!modal) return;
        det.wired = true;
        $('hrContractDetailClose').addEventListener('click', closeDetail);
        modal.addEventListener('click', (ev) => {
            if (ev.target === modal) { closeDetail(); return; }
            const rs = ev.target.closest && ev.target.closest('[data-cm-resend]');
            if (rs && !rs.disabled) resend(rs.getAttribute('data-cm-resend'));
        });
        $('hrContractDetailRefresh').addEventListener('click', () => act('refresh'));
        $('hrContractDetailRetry').addEventListener('click', () => act('retry'));
        $('hrContractDetailEdit').addEventListener('click', () => {
            const row = det.row;
            if (!row) return;
            closeDetail();
            openSend({ teacher: { id: row.teacher.id, name: row.teacher.name, active: true }, lock: true, from: row });
        });
        $('hrContractDetailWithdraw').addEventListener('click', () => {
            const wrap = $('hrContractWithdrawWrap');
            show_(wrap, true);
            const ta = $('hrContractWithdrawReason'); if (ta) { ta.value = ''; ta.focus(); }
            const e = $('hrContractWithdrawError'); if (e) e.textContent = '';
        });
        $('hrContractWithdrawBack').addEventListener('click', () => show_($('hrContractWithdrawWrap'), false));
        $('hrContractWithdrawConfirm').addEventListener('click', doWithdraw);
    }
    function closeDetail() {
        const m = $('hrContractDetailModal'); if (m) m.classList.remove('active');
        det.gen++; det.id = null; det.row = null;
        if (det.followTimer) { clearTimeout(det.followTimer); det.followTimer = null; }
    }
    function renderDetail() {
        const c = det.row;
        if (!c) return;
        $('hrContractDetailTitle').textContent = c.title || c.template_name || 'Contract';
        paint($('hrContractDetailBody'), detailHtml(c, { canHr: hasArea('hr'), canTeachers: hasArea('teachers'), fmt }));
        show_($('hrContractDetailRetry'), !!c.can_retry);
        show_($('hrContractDetailEdit'), !!c.can_edit_resend);
        show_($('hrContractDetailWithdraw'), !!c.can_withdraw);
        if (!c.can_withdraw) show_($('hrContractWithdrawWrap'), false);
        const w = $('hrContractWithdrawEffect'); if (w) w.textContent = COPY.withdrawEffect;
    }
    function detailError(msg) {
        const el = $('hrContractDetailError');
        if (el) { el.textContent = msg || ''; show_(el, !!msg); }
    }
    async function openDetail(id) {
        if (!id) return;
        await loadMe();
        wireDetail();
        const modal = $('hrContractDetailModal');
        if (!modal) return;
        const gen = ++det.gen;
        det.id = id;
        if (det.followTimer) { clearTimeout(det.followTimer); det.followTimer = null; }
        show_($('hrContractWithdrawWrap'), false);
        detailError('');
        if (!modal.classList.contains('active')) {
            det.row = null;
            $('hrContractDetailTitle').textContent = 'Contract';
            paint($('hrContractDetailBody'), '<div class="loading-state"><div class="loading-spinner"></div><p>Loading…</p></div>');
            ['hrContractDetailRetry', 'hrContractDetailEdit', 'hrContractDetailWithdraw'].forEach((x) => show_($(x), false));
            modal.classList.add('active');
        }
        let r;
        try { r = await call('GET', `/api/hr/contracts/${encodeURIComponent(id)}`); } catch (_) { return; }
        if (gen !== det.gen) return;
        if (!r.ok) { paint($('hrContractDetailBody'), `<p class="hrc-line hrc-bad">${esc(r.status === 404 ? 'That contract was not found.' : errOf(r))}</p>`); return; }
        det.row = r.json && r.json.contract;
        renderDetail();
        follow(gen, 0);
    }
    // While a send is in flight (or the contract is still being created): re-read
    // the contract every 5 s for up to a minute, so the WhatsApp lines turn from
    // "Sending…" into what happened without a press. One timer at a time; off
    // under JAM3AH_LIVE_OFF (the manual's harness), like the Run 72 live lists.
    function busyRow(c) {
        if (!c) return false;
        if (c.state === 'creating') return true;
        return (c.signers || []).some((s) => s.last_send && (s.last_send.status === 'queued' || s.last_send.status === 'sending'));
    }
    function follow(gen, n) {
        if (det.followTimer) { clearTimeout(det.followTimer); det.followTimer = null; }
        if (window_.JAM3AH_LIVE_OFF === true || n >= 12 || !busyRow(det.row)) return;
        det.followTimer = setTimeout(async () => {
            det.followTimer = null;
            if (gen !== det.gen || !det.id) return;
            let r;
            try { r = await call('GET', `/api/hr/contracts/${encodeURIComponent(det.id)}`); } catch (_) { return; }
            if (gen !== det.gen || !r.ok) return;
            det.row = r.json && r.json.contract;
            if ($('hrContractWithdrawWrap') && $('hrContractWithdrawWrap').style.display !== 'none') return;
            renderDetail();
            follow(gen, n + 1);
        }, 5000);
    }
    async function act(kind) {
        if (!det.id || det.busy) return;
        const id = det.id;
        const gen = det.gen;
        det.busy = true;
        const btn = $(kind === 'refresh' ? 'hrContractDetailRefresh' : 'hrContractDetailRetry');
        if (btn) btn.disabled = true;
        detailError('');
        let r;
        try { r = await call('POST', `/api/hr/contracts/${encodeURIComponent(id)}/${kind}`, {}); } catch (_) { det.busy = false; return; } finally { if (btn) btn.disabled = false; }
        det.busy = false;
        if (gen !== det.gen) return;
        if (!r.ok) { detailError(errOf(r)); return; }
        if (r.json && r.json.contract) { det.row = r.json.contract; renderDetail(); }
        follow(gen, 0);
        if (kind === 'retry') toast('Sent to the contract maker again.');
        afterChange();
    }
    async function resend(signerId) {
        const c = det.row;
        if (!c || det.busy) return;
        const s = (c.signers || []).find((x) => x.id === signerId);
        if (!s) return;
        if (s.last_send && s.last_send.status === 'uncertain' && !window_.confirm(COPY.resendUncertain(s.name || 'this signer'))) return;
        const gen = det.gen;
        det.busy = true;
        detailError('');
        let r;
        try { r = await call('POST', `/api/hr/contracts/${encodeURIComponent(c.id)}/signers/${encodeURIComponent(signerId)}/resend`, {}); } catch (_) { det.busy = false; return; }
        det.busy = false;
        if (gen !== det.gen) return;
        if (!r.ok) { detailError(errOf(r)); return; }
        toast('The link is being sent again.');
        if (r.json && r.json.contract) { det.row = r.json.contract; renderDetail(); follow(gen, 0); }
        else openDetail(c.id);
        afterChange();
    }
    async function doWithdraw() {
        const c = det.row;
        if (!c || det.busy) return;
        const ta = $('hrContractWithdrawReason');
        const reason = String((ta && ta.value) || '').trim();
        const errEl = $('hrContractWithdrawError');
        if (!reason) { if (errEl) errEl.textContent = COPY.withdrawNeedReason; return; }
        if (reason.length > 500) { if (errEl) errEl.textContent = 'Keep the reason under 500 characters.'; return; }
        const gen = det.gen;
        det.busy = true;
        const btn = $('hrContractWithdrawConfirm'); if (btn) btn.disabled = true;
        let r;
        try { r = await call('POST', `/api/hr/contracts/${encodeURIComponent(c.id)}/withdraw`, { reason }); } catch (_) { det.busy = false; return; } finally { if (btn) btn.disabled = false; }
        det.busy = false;
        if (gen !== det.gen) return;
        if (!r.ok) {
            if (errEl) errEl.textContent = errOf(r);
            if (r.json && r.json.contract) { det.row = r.json.contract; renderDetail(); }
            return;
        }
        show_($('hrContractWithdrawWrap'), false);
        if (r.json && r.json.contract) { det.row = r.json.contract; renderDetail(); }
        // A withdraw the contract maker did not confirm answers 200 with a sentence.
        toast((r.json && r.json.message) || 'Contract withdrawn.', r.json && r.json.message ? 'warn' : undefined);
        afterChange();
    }
    // After any change: the list, the profile block, the hire tables' chips.
    function afterChange() {
        if (listShown()) loadList(false);
        if (det.row && det.row.teacher) refreshTeacherBlock(det.row.teacher.id);
    }

    // ═══════════════════════════ E. settings (full access) ═══════════════════════════
    const set = { wired: false, data: null, busy: false };
    function wireSettings() {
        if (set.wired) return;
        const modal = $('hrContractSettingsModal');
        if (!modal) return;
        set.wired = true;
        const close = () => modal.classList.remove('active');
        $('hrContractSettingsClose').addEventListener('click', close);
        $('hrContractSettingsCancel').addEventListener('click', close);
        modal.addEventListener('click', (ev) => { if (ev.target === modal) close(); });
        $('hrContractSettingsSave').addEventListener('click', saveSettings);
        $('hrContractTestBtn').addEventListener('click', testConnection);
    }
    function settingsMsg(id, text, ok) {
        const el = $(id);
        if (!el) return;
        el.textContent = text || '';
        el.className = 'hrc-line ' + (ok === true ? 'hrc-ok' : ok === false ? 'hrc-bad' : 'hrc-muted');
        show_(el, !!text);
    }
    function renderSettings() {
        const d = set.data || {};
        const can = d.can_edit === true && isFull();
        const maker = d.maker || {};
        const status = [];
        status.push(`<li>Contract maker: ${maker.enabled ? '<span class="hrc-ok">connected</span>' : `<span class="hrc-warn">${esc(maker.reason === 'not_configured' || !maker.reason ? 'not set up' : offLine(maker.reason, 'settings'))}</span>`}</li>`);
        status.push(`<li>WhatsApp sending: ${d.whatsapp && d.whatsapp.enabled ? '<span class="hrc-ok">on</span>' : '<span class="hrc-warn">not set up — messages are marked “not sent”</span>'}</li>`);
        paint($('hrContractSettingsStatus'), `<ul class="hrc-status">${status.join('')}</ul>`);
        const fp = Array.isArray(d.first_party) ? d.first_party : [];
        paint($('hrContractSettingsSigners'), fp.length ? fp.map((s) => `
            <div class="hrc-setting-row">
                <div class="hrc-setting-head"><strong dir="auto">${esc(s.name || s.key)}</strong>${s.role ? ` <span class="hrc-signer-role" dir="auto">(${esc(s.role)})</span>` : ''} <span class="mini-sub">key ${esc(s.key)}</span></div>
                ${s.offered === false ? `<p class="field-hint warn-hint">${esc(COPY.settingsNotOffered)}</p>` : ''}
                <div class="form-row">
                    <div class="form-field grow">
                        <label class="detail-label" for="hrCmName-${esc(s.key)}">Name (shown in the panel)</label>
                        <input type="text" id="hrCmName-${esc(s.key)}" class="filter-input no-icon" data-cm-name="${esc(s.key)}" maxlength="80" value="${esc(s.name || '')}"${can ? '' : ' disabled'} autocomplete="off" dir="auto">
                    </div>
                    <div class="form-field grow">
                        <label class="detail-label" for="hrCmPhone-${esc(s.key)}">WhatsApp number</label>
                        <input type="tel" id="hrCmPhone-${esc(s.key)}" class="filter-input no-icon" data-cm-phone="${esc(s.key)}" maxlength="24" value="${esc(s.phone != null ? s.phone : '')}"
                            placeholder="${s.set ? '••' + esc(s.phone_last4 || '') : '+965…'}"${can ? '' : ' disabled'} autocomplete="off" dir="ltr">
                    </div>
                </div>
                <p class="field-hint">${s.set ? `WhatsApp ••${esc(s.phone_last4 || '')}` : '<span class="hrc-warn">No WhatsApp number set — this person gets no messages.</span>'}</p>
            </div>`).join('') : '<p class="timeline-empty">No Jam3ah-side signers yet.</p>');
        const wa = d.wa || {};
        $('hrContractWaSign').value = wa.sign || '';
        $('hrContractWaReminder').value = wa.reminder || '';
        $('hrContractWaLang').value = wa.language || '';
        ['hrContractWaSign', 'hrContractWaReminder', 'hrContractWaLang', 'hrContractSettingsSave', 'hrContractTestBtn'].forEach((x) => { const el = $(x); if (el) el.disabled = !can; });
    }
    async function openSettings() {
        await loadMe();
        if (!isFull()) return;
        wireSettings();
        const modal = $('hrContractSettingsModal');
        if (!modal) return;
        settingsMsg('hrContractSettingsError', ''); settingsMsg('hrContractTestResult', '');
        paint($('hrContractSettingsSigners'), '<div class="loading-state"><div class="loading-spinner"></div><p>Loading…</p></div>');
        modal.classList.add('active');
        const r = await call('GET', '/api/hr/contract-settings');
        if (!r.ok) { paint($('hrContractSettingsSigners'), `<p class="hrc-line hrc-bad">${esc(errOf(r))}</p>`); return; }
        set.data = r.json; sett = r.json; settAt = Date.now();
        renderSettings();
    }
    async function saveSettings() {
        if (set.busy) return;
        const rows = Array.from(document_.querySelectorAll('#hrContractSettingsSigners [data-cm-name]')).map((el) => {
            const key = el.getAttribute('data-cm-name');
            const ph = document_.querySelector(`#hrContractSettingsSigners [data-cm-phone="${cssEsc(key)}"]`);
            return { key, name: el.value, phone: ph ? ph.value : '' };
        });
        const b = settingsBody(rows, { sign: $('hrContractWaSign').value, reminder: $('hrContractWaReminder').value, language: $('hrContractWaLang').value });
        if (b.error) { settingsMsg('hrContractSettingsError', b.error, false); return; }
        set.busy = true;
        const btn = $('hrContractSettingsSave'); if (btn) btn.disabled = true;
        let r;
        try { r = await call('PUT', '/api/hr/contract-settings', b.body); } catch (_) { set.busy = false; return; } finally { if (btn) btn.disabled = false; }
        set.busy = false;
        if (!r.ok) { settingsMsg('hrContractSettingsError', errOf(r), false); return; }
        set.data = r.json; sett = r.json; settAt = Date.now();
        renderSettings();
        settingsMsg('hrContractSettingsError', 'Saved.', true);
        toast('Contract settings saved.');
    }
    async function testConnection() {
        const btn = $('hrContractTestBtn');
        if (btn) btn.disabled = true;
        settingsMsg('hrContractTestResult', 'Testing…');
        let r;
        try { r = await call('POST', '/api/hr/contract-settings/test', {}); } catch (_) { return; } finally { if (btn) btn.disabled = false; }
        const t = testResultText(r);
        settingsMsg('hrContractTestResult', t.text, t.ok);
        if (t.ok) { cat = null; catAt = 0; }
    }

    // ═══════════════════════════ F. the teacher profile ═══════════════════════════
    const blocks = { el: null, teacher: null, gen: 0 };
    async function renderTeacherBlock(el, teacher) {
        if (!el || !teacher) return;
        const gen = ++blocks.gen;
        blocks.el = el; blocks.teacher = teacher;
        await loadMe();
        if (gen !== blocks.gen) return;
        if (!hasArea('hr') && !hasArea('teachers')) { show_(el, false); return; }
        let r;
        try { r = await call('GET', `/api/hr/contracts?teacher_id=${encodeURIComponent(teacher.id)}&state=all&limit=5`); } catch (_) { return; }
        if (gen !== blocks.gen || !el.isConnected) return;
        if (!r.ok) { paint(el, `<div class="hrc-sub-label">Sent for signature</div><p class="hrc-line hrc-muted">${esc(errOf(r))}</p>`); return; }
        const rows = (r.json && Array.isArray(r.json.contracts)) ? r.json.contracts : [];
        const canHr = hasArea('hr');
        // A managed teacher with nothing ever sent, seen by an account that cannot
        // send: nothing to say (the profile already says Jam3ah holds no contract).
        if (!rows.length && !canHr && teacher.manager_id) { show_(el, false); return; }
        show_(el, true);
        el.classList.add('hrc-teacher-block');
        paint(el, teacherBlockHtml(rows, { canHr, teacher, fmt, managerName: teacher.manager_name }));
        el.querySelectorAll('[data-cm-open]').forEach((b) => b.addEventListener('click', () => openDetail(b.getAttribute('data-cm-open'))));
        const sendBtn = el.querySelector('[data-cm-send-teacher]');
        if (sendBtn) sendBtn.addEventListener('click', () => {
            if (sendBtn.disabled) return;
            openSend({ teacher: { id: teacher.id, name: teacher.name, active: teacher.active, manager_id: teacher.manager_id, manager_name: teacher.manager_name }, lock: true });
        });
    }
    function refreshTeacherBlock(teacherId) {
        if (blocks.el && blocks.el.isConnected && blocks.teacher && String(blocks.teacher.id) === String(teacherId)) renderTeacherBlock(blocks.el, blocks.teacher);
    }

    // ═════════════════ G. the application's line, the Hired list's chips ═════════════════
    let appGen = 0;
    async function renderAppLine(el, app) {
        if (!el || !app || !app.id) return;
        const gen = ++appGen;
        let r;
        try { r = await call('GET', `/api/hr/contracts?hr_application_id=${encodeURIComponent(app.id)}&state=all&limit=5`); } catch (_) { return; }
        if (gen !== appGen || !el.isConnected) return;
        if (!r.ok) { paint(el, `<span class="hrc-muted">${esc(errOf(r))}</span>`); return; }
        const rows = (r.json && Array.isArray(r.json.contracts)) ? r.json.contracts : [];
        paint(el, appLineHtml(rows[0] || null, fmt));
        el.querySelectorAll('[data-cm-open]').forEach((b) => b.addEventListener('click', () => openDetail(b.getAttribute('data-cm-open'))));
    }
    let hiredGen = 0;
    async function decorateHired(tbody, hired) {
        if (!tbody || !Array.isArray(hired) || !hired.length) return;
        const gen = ++hiredGen;
        let r;
        try { r = await call('GET', '/api/hr/contracts?state=all&limit=200'); } catch (_) { return; }
        if (gen !== hiredGen || !r.ok || !tbody.isConnected) return;
        const byApp = {};
        for (const c of (r.json && r.json.contracts) || []) if (c.hr_application_id && !byApp[c.hr_application_id]) byApp[c.hr_application_id] = c;
        Array.from(tbody.rows).forEach((tr, i) => {
            const a = hired[i];
            const c = a && byApp[a.id];
            const cell = tr.cells[2];
            if (!c || !cell || cell.querySelector('.hrc-hired-chip')) return;
            cell.insertAdjacentHTML('beforeend', hiredChipHtml(c));
        });
    }

    // ── Escape peels this file's windows first (they are the last in the DOM,
    // so one of them open is the top window) — captured before admin.js's own
    // handler, which would otherwise close the window underneath.
    document_.addEventListener('keydown', (ev) => {
        if (ev.key !== 'Escape') return;
        const top = ['hrContractSettingsModal', 'hrContractModal', 'hrContractDetailModal'].find((id) => { const m = $(id); return m && m.classList.contains('active'); });
        if (!top) return;
        ev.stopImmediatePropagation();
        if (top === 'hrContractDetailModal' && $('hrContractWithdrawWrap') && $('hrContractWithdrawWrap').style.display !== 'none') { show_($('hrContractWithdrawWrap'), false); return; }
        if (top === 'hrContractModal') closeSend();
        else if (top === 'hrContractDetailModal') closeDetail();
        else $(top).classList.remove('active');
    }, true);

    function init() {
        // Deferred: if admin.js already opened the sub-tab, catch up; if a
        // ?hrcontract= link arrived before this file ran, open it now.
        if (listShown()) show();
        const pending = window_.__jamHrContractPending;
        if (pending) { window_.__jamHrContractPending = null; openDetail(pending); }
    }
    window_.HrContracts = {
        show() { return show(); },
        openHire(o) { return openHire(o); },
        hirePlan() { return hirePlan(); },
        afterHire(a) { return afterHire(a); },
        openDetail(id) { return openDetail(id); },
        openSend(o) { return openSend(o); },
        renderTeacherBlock(el, t) { return renderTeacherBlock(el, t); },
        renderAppLine(el, a) { return renderAppLine(el, a); },
        decorateHired(tbody, hired) { return decorateHired(tbody, hired); },
    };
    if (document_.readyState === 'loading') document_.addEventListener('DOMContentLoaded', init); else init();
})(typeof window !== 'undefined' ? window : globalThis);
