/* ═══════════════════════════════════════════════════════════════════════════
   androidapp.js — the staff app's ANDROID APK page (Run 54, owner decision U4).

   THE OWNER'S ASK, verbatim: "make me page to download my admin APK app so I
   don't have to wait the google play store for the admin app" — SIGNED-IN
   STAFF ONLY (U4), and the EAS-signed APK even though the app is already in
   Play Console (M2: "i dont want to wait for googple play store aprooval or
   give accese close testing").

   WHAT THIS FILE IS. One sidebar item, "Android app", and its modal, served by
   routes/appbuilds.js:
     GET  /api/apps/android            → { current|null, history:[…], can_upload }
     GET  /api/apps/android/download   → the newest APK (attachment)
     POST /api/apps/android            multipart apk + version_label + notes (FULL ACCESS)
     POST /api/push/test               → { devices: { android, ios } }

   THE DESIGN DECISION (the nav.js / notifprefs.js precedent): this module
   OBSERVES the DOM admin.js already writes and is never called by it — admin.js
   is not modified. It needs two things from the static markup in admin.html:
   `#navNotify` inside `.sidebar-actions` (the item is inserted right BEFORE it)
   and `body` (the modal is appended to it). The inserted item carries no
   `data-view`, so renderSidebarFromAreas() never hides it and nav.js never
   counts it — every signed-in staff account sees it (the routes are `self`).

   ⚠ HIDDEN INSIDE THE NATIVE STAFF APP. There, a download would navigate the
   WebView away from the panel (the Run 29 trap), and the phone already HAS the
   app. The test is admin.js's own isNativeApp(), re-derived here (not called —
   admin.js is not touched): the injected `{native:true}` object, else the
   `Jam3ahNative/` user-agent marker, which is the race-proof one on Android.

   THE DOWNLOAD is a plain `<a href download>`: docview.js skips `a[download]`,
   so the document viewer never hijacks it, and the session cookie rides the
   navigation. ⚠ Not proven on a real Android phone (iOS-only testing — reviewer
   A12(a)): the owner's smoke test is to press it in Chrome on Android.

   THE PUSH TEST reports what was TARGETED, never what was delivered (reviewer
   A3): push.sendExpo returns nothing and Expo accepts an Android token even
   with no FCM key, so the sentence says "If nothing arrives within a minute,
   notifications are not set up for that phone."

   THE UPLOAD sends `X-Requested-With: XMLHttpRequest` (Run 54 F1, the
   verifier's CSRF finding): the session cookie is SameSite=None and a
   multipart POST needs no preflight, so routes/appbuilds.js refuses the
   upload without that header (and any request a browser marks
   `Sec-Fetch-Site: cross-site`). Nothing else on this page writes.

   WHAT IT WRITES: only nodes it created (`#navAndroidApp`, `#androidAppModal`
   and its children).
   ═══════════════════════════════════════════════════════════════════════════ */
(() => {
    'use strict';

    const anchor = document.getElementById('navNotify');
    if (!anchor || !anchor.parentNode) return; // the hosting seam is missing — nothing to attach to

    function isNativeApp() {
        try {
            const rnw = window.ReactNativeWebView;
            if (rnw && typeof rnw.injectedObjectJson === 'function'
                && JSON.parse(rnw.injectedObjectJson() || '{}').native) return true;
        } catch (_) { /* fall through to the UA marker */ }
        try { return /\bJam3ahNative\//.test(navigator.userAgent); } catch (_) { return false; }
    }
    if (isNativeApp()) return;

    // ── Copy (English only — Run 22 D-A1; plan §5.4 + reviewer A3/A12) ──
    const NAV_LABEL = 'Android app';
    const TITLE = 'Jam3ah Admin — Android app';
    const DOWNLOAD = '⬇ Download the Android app (.apk)';
    const NONE_YET = 'No Android app has been uploaded yet.';
    const STEPS = [
        'Open this page on the Android phone (in Chrome) and press Download.',
        'When the download finishes, open it. Android asks to allow installing apps from Chrome — open Settings, turn on “Allow from this source”, then go back.',
        'Press Install, then open Jam3ah Admin and sign in with your panel username and password.',
        'To update later, come back here and install the newer version over the old one — you stay signed in.',
    ];
    const NOTE_SIDELOAD = 'This copy is installed outside Google Play, so it does not update by itself.';
    const NOTE_PLAY = 'If you later install Jam3ah Admin from Google Play, uninstall this copy first.';
    // Run 55 (owner, 2026-10-20: "i want also the teacher/teacher manger to also
    // download it"): the same APK is served to teachers at /api/instructor/app/android
    // and to team managers at /api/manager/app/android, behind each surface's own
    // gate — this page stays the only place it is UPLOADED.
    const NOTE_OTHERS = 'Teachers and team managers get the same app from their own portal or console — the “Android app” button at the top of their page.';
    const TEST_BTN = 'Send a test notification to my phone';
    const TEST_NONE = 'No phone has signed in to the Jam3ah Admin app with your account yet.';
    const HISTORY_NOTE = 'Older versions are kept; only the newest is offered for download.';
    const LOAD_ERR = 'Could not load the Android app details.';
    const UPLOAD_DROPPED = 'The upload did not finish — the connection dropped or was too slow. Try again on a faster connection, or upload the file from a computer with scripts/apk-upload.js (see MOBILE_APP.md).';
    // The server's refusal sentences, repeated for the checks made before a
    // byte is sent (appbuilds.js ERR — the same words either way).
    const ERR_MISSING = 'Choose an .apk file.';
    const ERR_TOO_LARGE = 'The file is too large (at most 200 MB).';
    const ERR_LABEL = 'Enter a version label, e.g. 1.2.0 (7).';
    const MAX_BYTES = 200 * 1024 * 1024;
    const LABEL_RX = /^[0-9A-Za-z .()_+-]{1,40}$/;

    function esc(text) {
        if (text == null) return '';
        const div = document.createElement('div');
        div.textContent = String(text);
        return div.innerHTML;
    }
    function fmtMb(bytes) {
        const n = Number(bytes);
        return Number.isFinite(n) ? (n / (1024 * 1024)).toFixed(1) : '?';
    }
    function fmtDate(iso) {
        const d = new Date(iso);
        if (Number.isNaN(d.getTime())) return '';
        try {
            return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kuwait' });
        } catch (_) {
            return d.toISOString().slice(0, 10);
        }
    }

    // ── The nav item, right BEFORE #navNotify ──
    const item = document.createElement('a');
    item.href = '#';
    item.className = 'nav-item';
    item.id = 'navAndroidApp';
    item.innerHTML =
        '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">'
        + '<rect x="6" y="2" width="12" height="20" rx="2" /><line x1="10" y1="18.5" x2="14" y2="18.5" />'
        + '<path d="M12 6v7" /><path d="M9 10.5l3 3 3-3" />'
        + '</svg><span>' + esc(NAV_LABEL) + '</span>';
    anchor.insertAdjacentElement('beforebegin', item);

    // ── The modal ──
    const overlay = document.createElement('div');
    overlay.className = 'modal-overlay androidapp-overlay';
    overlay.id = 'androidAppModal';
    overlay.innerHTML =
        '<div class="modal-content androidapp-modal" role="dialog" aria-modal="true" aria-labelledby="androidAppTitle">'
        + '<div class="detail-header androidapp-head">'
        + '<h2 class="modal-title" id="androidAppTitle">' + esc(TITLE) + '</h2>'
        + '<button type="button" class="modal-close" id="androidAppClose" aria-label="Close">'
        + '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>'
        + '</button></div>'
        + '<div class="androidapp-status" id="androidAppStatus" role="status" aria-live="polite"></div>'
        + '<div class="androidapp-body" id="androidAppBody"></div>'
        + '</div>';
    document.body.appendChild(overlay);

    const body = overlay.querySelector('#androidAppBody');
    const status = overlay.querySelector('#androidAppStatus');
    const closeBtn = overlay.querySelector('#androidAppClose');

    let uploading = null; // the in-flight XMLHttpRequest, if any

    function setStatus(text, kind) {
        status.textContent = text || '';
        status.className = 'androidapp-status' + (kind ? ' ' + kind : '');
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
        // On a phone the sidebar is a drawer; a tap on this item closes it
        // exactly as a tab tap does (observed, not called — notifprefs.js).
        const sidebar = document.querySelector('.sidebar');
        if (sidebar && window.innerWidth <= 900) sidebar.classList.remove('open');
        load();
    }
    function close() { overlay.classList.remove('active'); }

    item.addEventListener('click', (e) => { e.preventDefault(); open(); });
    closeBtn.addEventListener('click', close);
    overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
    // Capture phase + stopImmediatePropagation: while THIS modal is open,
    // Escape closes it and nothing else (Run 16's "Escape closed the wrong
    // window").
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && isOpen()) { e.stopImmediatePropagation(); close(); }
    }, true);

    async function load() {
        if (uploading) return; // never wipe a form whose upload is still running
        setStatus('Loading…');
        body.innerHTML = '';
        try {
            const data = await getJson('/api/apps/android');
            setStatus('');
            render(data || {});
        } catch (err) {
            if (err.message === 'unauthorized') return;
            setStatus(LOAD_ERR + ' ' + err.message, 'error');
        }
    }

    function render(data) {
        const cur = data.current || null;
        let html = '<section class="androidapp-section androidapp-current">';
        if (cur) {
            const by = cur.uploaded_by_name ? ' by ' + esc(cur.uploaded_by_name) : '';
            html += '<p class="androidapp-version" id="androidAppVersion">Version <strong>' + esc(cur.version_label) + '</strong> · '
                + esc(fmtMb(cur.size_bytes)) + ' MB · uploaded ' + esc(fmtDate(cur.created_at)) + by + '</p>';
            if (cur.notes) html += '<p class="androidapp-notes-text">' + esc(cur.notes) + '</p>';
            html += '<a class="modal-btn androidapp-download" id="androidAppDownload" href="'
                + esc(cur.download_url || '/api/apps/android/download') + '" download>' + esc(DOWNLOAD) + '</a>';
            html += '<ol class="androidapp-steps">' + STEPS.map((s) => '<li>' + esc(s) + '</li>').join('') + '</ol>';
            html += '<p class="androidapp-note">' + esc(NOTE_SIDELOAD) + ' ' + esc(NOTE_PLAY) + ' ' + esc(NOTE_OTHERS) + '</p>';
        } else {
            html += '<p class="androidapp-empty" id="androidAppNone">' + esc(NONE_YET) + '</p>';
        }
        html += '</section>';

        html += '<section class="androidapp-section androidapp-test">'
            + '<button type="button" class="action-btn" id="androidAppTest">' + esc(TEST_BTN) + '</button>'
            + '<p class="androidapp-result" id="androidAppTestResult" role="status" aria-live="polite"></p>'
            + '</section>';

        if (data.can_upload) {
            html += '<section class="androidapp-section androidapp-upload">'
                + '<h3 class="androidapp-h">Upload a new version</h3>'
                + '<div class="form-field"><label class="detail-label" for="androidAppFile">APK file</label>'
                + '<input type="file" id="androidAppFile" class="filter-input no-icon" accept=".apk,application/vnd.android.package-archive"></div>'
                + '<div class="form-field"><label class="detail-label" for="androidAppLabel">Version label</label>'
                + '<input type="text" id="androidAppLabel" class="filter-input no-icon" maxlength="40" placeholder="1.2.0 (7)" autocomplete="off" required></div>'
                + '<div class="form-field"><label class="detail-label" for="androidAppNotes">What changed (optional)</label>'
                + '<textarea id="androidAppNotes" class="note-input" maxlength="2000" rows="2"></textarea></div>'
                + '<div class="androidapp-upload-actions">'
                + '<button type="button" class="modal-btn" id="androidAppUpload">Upload</button>'
                + '<span class="androidapp-progress" id="androidAppProgress" role="status" aria-live="polite"></span>'
                + '</div>'
                + '<p class="androidapp-upload-msg" id="androidAppUploadMsg" role="status" aria-live="polite"></p>'
                + '</section>';
            const hist = Array.isArray(data.history) ? data.history : [];
            html += '<section class="androidapp-section androidapp-history">'
                + '<h3 class="androidapp-h">History</h3>';
            if (hist.length) {
                html += '<ul class="androidapp-history-list" id="androidAppHistory">' + hist.map((h) => '<li>'
                    + '<span class="androidapp-history-label">' + esc(h.version_label) + '</span>'
                    + '<span class="androidapp-history-meta">' + esc(fmtMb(h.size_bytes)) + ' MB · ' + esc(fmtDate(h.created_at))
                    + (h.uploaded_by_name ? ' · ' + esc(h.uploaded_by_name) : '') + '</span></li>').join('') + '</ul>';
            }
            html += '<p class="field-hint androidapp-history-note">' + esc(HISTORY_NOTE) + '</p></section>';
        }
        body.innerHTML = html;
    }

    function setText(id, text, kind, base) {
        const el = overlay.querySelector('#' + id);
        if (!el) return;
        el.textContent = text || '';
        el.className = base + (kind ? ' ' + kind : '');
    }

    async function sendTest(btn) {
        btn.disabled = true;
        setText('androidAppTestResult', 'Sending…', '', 'androidapp-result');
        try {
            const data = await getJson('/api/push/test', { method: 'POST' });
            const d = (data && data.devices) || {};
            const a = Number(d.android) || 0;
            const i = Number(d.ios) || 0;
            setText('androidAppTestResult', (a + i) === 0 ? TEST_NONE
                : 'Sent to ' + a + ' Android and ' + i + ' iPhone device(s). If nothing arrives within a minute, notifications are not set up for that phone.',
            (a + i) === 0 ? 'muted' : 'ok', 'androidapp-result');
        } catch (err) {
            if (err.message === 'unauthorized') return;
            setText('androidAppTestResult', err.message, 'error', 'androidapp-result');
        } finally {
            btn.disabled = false;
        }
    }

    function upload(btn) {
        const fileInput = overlay.querySelector('#androidAppFile');
        const labelInput = overlay.querySelector('#androidAppLabel');
        const notesInput = overlay.querySelector('#androidAppNotes');
        const file = fileInput && fileInput.files && fileInput.files[0];
        const label = (labelInput && labelInput.value || '').trim();
        const say = (text, kind) => setText('androidAppUploadMsg', text, kind, 'androidapp-upload-msg');
        const progress = (text) => setText('androidAppProgress', text, '', 'androidapp-progress');
        if (!file) { say(ERR_MISSING, 'error'); return; }
        if (file.size > MAX_BYTES) { say(ERR_TOO_LARGE, 'error'); return; }
        if (!LABEL_RX.test(label)) { say(ERR_LABEL, 'error'); if (labelInput) labelInput.focus(); return; }

        const form = new FormData();
        form.append('version_label', label);
        form.append('notes', notesInput ? notesInput.value : '');
        form.append('apk', file, file.name);

        const xhr = new XMLHttpRequest();
        uploading = xhr;
        btn.disabled = true;
        say('', '');
        progress('Uploading… 0%');
        xhr.open('POST', '/api/apps/android');
        // The server refuses an upload without this header (routes/appbuilds.js
        // sameSiteOnly, Run 54 F1): a cross-site page cannot set a custom header
        // without a CORS preflight the admin allow-list never grants, so it is
        // the CSRF guard for the one multipart writer on this page.
        xhr.setRequestHeader('X-Requested-With', 'XMLHttpRequest');
        xhr.upload.onprogress = (e) => {
            if (e.lengthComputable && e.total > 0) progress('Uploading… ' + Math.min(100, Math.round((e.loaded / e.total) * 100)) + '%');
        };
        const finish = () => { uploading = null; btn.disabled = false; progress(''); };
        xhr.onload = () => {
            finish();
            if (xhr.status === 401) { window.location.href = '/login'; return; }
            let data = null;
            try { data = JSON.parse(xhr.responseText); } catch (_) { /* not JSON */ }
            if (xhr.status === 201 && data && data.current) {
                const done = 'Uploaded — staff now download version ' + data.current.version_label + '.';
                // Re-read the page (new current + history), then say so in the
                // status line, which survives the re-render.
                load().then(() => setStatus(done, 'ok'));
                return;
            }
            if (data && data.error) { say(data.error, 'error'); return; }
            // No JSON: Node's 300 s requestTimeout answers 408, a body over the
            // edge's limit 413, Railway's edge 502/503/504 — all mean the file did
            // not get through, so point to the script (reviewer A12(b)).
            say([408, 413, 502, 503, 504].indexOf(xhr.status) >= 0 ? UPLOAD_DROPPED
                : 'The upload failed (HTTP ' + xhr.status + ').', 'error');
        };
        xhr.onerror = () => { finish(); say(UPLOAD_DROPPED, 'error'); };
        xhr.ontimeout = xhr.onerror;
        xhr.onabort = () => { finish(); };
        xhr.send(form);
    }

    body.addEventListener('click', (e) => {
        const test = e.target.closest('#androidAppTest');
        if (test) { sendTest(test); return; }
        const up = e.target.closest('#androidAppUpload');
        if (up) upload(up);
    });
})();
