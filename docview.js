/* ═══════════════════════════════════════════════════════════════════════════
   docview.js — the document overlay (Run 29, plan §4.7 + amendments A1/A4/A8).

   THE DEFECT THIS FIXES, in the owner's words: "fix the pdf/slides viewer it
   dose not have a back button when clicking on the pdf". Today every file chip
   in the panel, the teacher portal and the manager console is an
   `<a target="_blank">`. In a browser that opens a tab; inside the STAFF NATIVE
   APP it does not. `mobile/App.js` sets setSupportMultipleWindows={false} with
   no onOpenWindow, and react-native-webview then loads the link IN THE SAME
   WEBVIEW (RNCWebViewImpl.m:390-404) — so on iOS, where there is no hardware
   back and the app draws no chrome, a staff member who taps a PDF is stranded
   until they kill the app.

   This module makes the WebView never navigate at all: the file opens in an
   overlay INSIDE the page, over an <iframe> of /view.html, under a back control
   that is always ours. ⚠ That is why the staff app needs NO App Store release
   for its half of the fix — `mobile/` is not touched (owner ruling Q5).

   ── WHY IT OBSERVES THE DOM INSTEAD OF BEING CALLED (the nav.js precedent) ──
   One capture-phase click listener on `document` covers every file link on
   three surfaces, including links rendered minutes later by a poll — so
   admin.js/app.js need no structural edit, exactly as Run 16's nav.js needed
   none. A capture listener also sees a click that a row's own handler
   stopPropagation()s (admin.js:9582 does), which a delegated bubble listener
   would miss.

   ── THE FOUR RULES THAT KEEP IT FROM SWALLOWING CLICKS (plan §7.3, binding) ──
   1. A POSITIVE allow-list of our own file endpoints, same-origin, no query, no
      fragment. An external URL — a Meet link, a wa.me button, a recording link,
      a Drive link a student typed — can never match, so it still reaches the OS
      through the staff app's onShouldStartLoadWithRequest.
   2. NEVER an anchor carrying `download`. That is the HEIC chip (no browser but
      Safari decodes HEIC, so it must keep downloading) and every export.
   3. NEVER an anchor carrying `data-noview` (amendment A1). The voice players
      degrade to a bare <a>…🎤</a> when /voice.js is missing, and the manager
      console has no player at all — the viewer cannot play audio, so those keep
      today's behaviour.
   4. NEVER a modified or non-primary click: ⌘/ctrl/shift/alt-click and the
      middle button still open a tab, which is what the user asked for.

   ── WHY THE HEADER IS ICON-ONLY (amendment A4) ──
   The plan's header read "← Back / the file name / Open in a new tab /
   Download" — words, on two ARABIC-FIRST surfaces (Runs 22/24). The
   accumulating Arabic copy gate carries six strings for this run and is not
   being grown for chrome, so the controls are icons whose aria-label/title come
   from the keys the portal dictionary ALREADY has (`common.back`,
   `offer.fileFallback`) or from the file's own name. No new i18n key, no new
   sentence at the gate. ⚠ If a later run needs a third control here, it needs a
   word — take it to the gate rather than inventing one.

   ⚠ "Open in a new tab" is deliberately NOT one of the controls: inside the
   staff native app a new tab IS the same WebView (see above), so that button
   would re-create the exact defect this file exists to fix.

   ── RUN 43 B1 — THE OVERLAY'S OWN ⬇ RE-OPENED THE SAME DEFECT ──
   Reproduced on the iOS simulator with the real staff app: the ⬇ was an
   `<a download href="/api/files/…">`, react-native-webview answers every
   navigation with "allow" (it never returns …PolicyDownload) and
   mobile/App.js keeps every same-origin URL in the WebView — so tapping ⬇
   navigated the WebView to the RAW file and WKWebView rendered it in place of
   the panel, full-screen, with no header: the stranding Run 29 removed for the
   chip, brought back by the overlay's own button.
   Inside the staff native app ONLY (the `Jam3ahNative/` user agent — App.js's
   applicationNameForUserAgent, the timing-proof carrier) and only where Web
   Share with files exists, the ⬇ is therefore a <button> that fetches the
   ORIGINAL file and hands it to the iOS share sheet (Save to Files, Print,
   WhatsApp…). The panel never navigates. Desktop browsers, the PWA, Mobile
   Safari and the Android shell (Android System WebView has no Web Share) get
   today's anchor and today's overlay, byte for byte — the flags below are
   computed once and the share path is behind SHARE_FILES. (The one change
   every surface does see is review amendment A11: the two payroll-proof
   routes joined the allow-list below, so those links open the overlay too.)
   ⚠ Measured in that WebView: a share called more than ~5 s after the tap is
   refused with NotAllowedError (1.5 s ✔, 6 s ✗ — WebKit's user-activation
   window). A slow fetch (the 19 MB manual on mobile data) WILL exceed it, so
   the refused share parks the File and turns the ⬇ into the share glyph; the
   NEXT tap calls navigator.share as its FIRST statement, inside a fresh
   activation. Never put an `await` in front of that call.
   ═══════════════════════════════════════════════════════════════════════════ */
(() => {
    'use strict';

    // ── The allow-list. Exhaustive; anything else falls through untouched. ──
    // Eleven entries, not the plan's eight: amendment A1 found `sendChatFile`
    // has FOUR call sites, so the teacher portal's two chat routes and the
    // manager console's one were missing — without them a teacher opening a
    // student's deck in his own thread hits exactly today's defect.
    // Run 40 added a twelfth: the operator manual's PDF (routes/help.js), so the
    // Help tab's Download PDF opens here inside the staff native app.
    const ALLOW = [
        /^\/api\/files\/[^/?#]+$/,
        /^\/api\/teachers\/files\/[^/?#]+$/,
        /^\/api\/hr\/files\/[^/?#]+$/,
        /^\/api\/accounting\/files\/[^/?#]+$/,
        /^\/api\/contract-deliveries\/[^/?#]+\/file$/,
        /^\/api\/session-requests\/[^/?#]+\/files\/[^/?#]+$/,
        /^\/api\/inbox\/files\/[^/?#]+$/,
        /^\/api\/instructor\/offers\/[^/?#]+\/files\/[^/?#]+$/,
        /^\/api\/instructor\/chat\/files\/[^/?#]+$/,          // A1
        /^\/api\/instructor\/office\/files\/[^/?#]+$/,        // A1
        /^\/api\/manager\/chats\/files\/[^/?#]+$/,            // A1
        /^\/api\/help\/manual\.pdf$/,                         // Run 40: the manual, inside the native app
        // Run 43 (review amendment A11): the payroll transfer proofs. Plain
        // `target=_blank` links on the Payroll page and the teacher/employee
        // profiles — the Run 29 census missed them, so inside the staff native
        // app they stranded the reader exactly like a chip did before Run 29.
        /^\/api\/accounting\/payouts\/files\/[^/?#]+$/,
        /^\/api\/employees\/payouts\/files\/[^/?#]+$/,
        // Run 49: the monthly invoice PDFs (Ledger → Invoices, the customer
        // page) — inside the staff native app they would strand the reader.
        /^\/api\/invoices\/[^/?#]+\/pdf\/(?:en|ar)$/,
    ];

    // ── Run 43 B1: where the ⬇ must SHARE rather than navigate ──
    // Computed once. The user agent, not window.ReactNativeWebView: App.js
    // documents the UA as the carrier that is present on the very first request
    // on both platforms, while injectedObjectJson() is "not 100% reliable" on
    // Android. ⚠ The UA test is the gate, NOT the feature test: desktop Safari
    // and Chrome also answer navigator.canShare({files}) true, and a share sheet
    // in place of a download there would be a regression for every desk.
    const NATIVE_SHELL = /\bJam3ahNative\/\d/.test(navigator.userAgent || '');
    const SHARE_FILES = NATIVE_SHELL && typeof navigator.share === 'function'
        && typeof navigator.canShare === 'function' && typeof File === 'function';

    // The portal and the console load /instructor/i18n.js; the panel is
    // English-only by owner decision D-A1 and loads no dictionary at all.
    const I18N = window.I18N && typeof window.I18N.t === 'function' ? window.I18N : null;
    const lang = () => (window.__JAM3AH_LANG === 'ar' ? 'ar' : 'en');
    function t(key, en) {
        if (!I18N) return en;
        const v = I18N.t(key);
        // t() answers ⟦key⟧ for a key it does not have; never show that.
        return typeof v === 'string' && v.charAt(0) !== '⟦' ? v : en;
    }

    const BACK_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5 8 12l7 7"/></svg>';
    const DL_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11m0 0 4-4m-4 4-4-4M5 19h14"/></svg>';
    // Run 43 B1, native shell only: the ⬇ carries BOTH glyphs and docview.css
    // shows one by state — the iOS share glyph (an arrow leaving a tray) once a
    // second tap is needed. Classes, not a swap of innerHTML, so the button's
    // accessible name and focus are never disturbed by a state change.
    const SHARE_BTN_SVG = '<svg class="docview-ic-dl" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11m0 0 4-4m-4 4-4-4M5 19h14"/></svg>'
        + '<svg class="docview-ic-share" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12M8 7l4-4 4 4M8 10H6v10h12V10h-2"/></svg>';

    // ── what to call the document ──
    // The anchors are chips like "📎 Chapter 2.pptx (1.2 MB)" or
    // "📎 View CV — cv.pdf": drop the size/explainer spans, then the leading
    // glyph. `data-docname` is the exact answer where the caller knows it (the
    // 👁 affordance admin.js writes for a request's materials, amendment A8).
    //
    // ⚠ The INVISIBLE characters matter. The portal and the console print a file
    // name through I18N.ltr(), which wraps it in U+2066 … U+2069 so an Arabic
    // name keeps its ".pdf" on the end (Run 22). Scraping the text therefore
    // picks those up: the leading one falls to the glyph strip below, but a
    // trailing PDI survived into both the header and the `name=` parameter — and
    // then into the download filename. Seen in a real portal thread, not
    // reasoned about. The overlay applies the isolation itself, with dir="ltr".
    const BIDI = /[‎‏؜‪-‮⁦-⁩]/g;
    // The invisible strip, the whitespace collapse and the leading-glyph strip,
    // in ONE place: docName reads a chip's text and, failing that, a photo's
    // alt, and the two must not normalise differently.
    function scrub(s) {
        return String(s).replace(BIDI, '').replace(/\s+/g, ' ').trim()
            .replace(/^[^\p{L}\p{N}]+/u, '').trim().slice(0, 300);
    }
    function docName(a) {
        const explicit = a.getAttribute('data-docname');
        if (explicit) return explicit.replace(BIDI, '').slice(0, 300);
        // Run 43 B1: only reachable for an a[download] — i.e. inside the native
        // shell, through the rule-2 waiver below. The request materials' chip
        // reads "⬇ download" and names the file in its `download` value; the
        // scraped text would have titled the overlay (and the saved file)
        // "download". It is an exact name, so it is treated like data-docname
        // (invisible marks out, nothing else). A bare `download` (the HEIC chip)
        // falls through to the chip's text.
        const dlName = a.getAttribute('download');
        if (dlName) return dlName.replace(BIDI, '').slice(0, 300);
        let text = '';
        try {
            const c = a.cloneNode(true);
            c.querySelectorAll('.mini-sub, .muted, .small, .field-hint').forEach(n => n.remove());
            text = c.textContent || '';
        } catch (_) {
            text = a.textContent || '';
        }
        let name = scrub(text);
        // ⚠ A photo in a message is `<a href><img class="chat-img" alt="…"></a>`
        // on the panel (admin.js:21021) and on the portal (app.js:2105) — the
        // ANCHOR CARRIES NO TEXT AT ALL. Measured before this line existed: the
        // header was blank and the ⬇ saved the file under its bare uuid with no
        // extension, so staff could not tell what they had just downloaded. The
        // alt is the file name both surfaces already put there.
        if (!name) {
            const img = a.querySelector('img[alt]');
            if (img) name = scrub(img.getAttribute('alt') || '');
        }
        return name;
    }

    function target(e) {
        if (e.defaultPrevented) return null;
        if (e.button !== undefined && e.button !== 0) return null;          // rule 4
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return null;  // rule 4
        const node = e.target;
        const a = node && typeof node.closest === 'function' ? node.closest('a[href]') : null;
        if (!a) return null;
        // Rule 2, with ONE waiver (Run 43 B1): inside the staff native app an
        // a[download] is a top-level navigation like any other link, so the HEIC
        // chips (panel + portal) and a request material's "⬇ download" chip
        // stranded the reader on the raw file there. Only where the ⬇ can share
        // (SHARE_FILES) does such a chip open the overlay — whose ⬇ then hands
        // the ORIGINAL to the share sheet. It must still be on the allow-list
        // below, so a `blob:` export anchor (whose pathname is the inner URL,
        // never /api/…) can never match. Everywhere else rule 2 is unchanged.
        if (a.hasAttribute('download') && !SHARE_FILES) return null;        // rule 2
        if (a.hasAttribute('data-noview')) return null;                     // rule 3
        // `a.href` (the resolved property), never the attribute: it is what the
        // browser would actually navigate to, base tag and all, so the allow-list
        // can never be fooled by a relative form that resolves elsewhere.
        let u;
        try { u = new URL(a.href); } catch (_) { return null; }
        if (u.origin !== location.origin) return null;                      // rule 1
        // `src` carries no query of its own (view.js appends `as=pdf` itself and
        // its validator forbids '?'), so a link that has one is not ours.
        if (u.search || u.hash) return null;
        if (!ALLOW.some(re => re.test(u.pathname))) return null;
        return { a, path: u.pathname };
    }

    // ── open / close ──────────────────────────────────────────────────────
    // `state` is the single open-overlay record; null means closed, and every
    // entry point checks it, so a double Escape or a stray popstate is a no-op.
    let state = null;

    // Which way the reader was travelling when focus left the dialog, so the
    // trap below can COMPLETE the loop instead of merely refusing to let go.
    // Recorded in onKey, which is attached to `document` and — the frame being
    // same-origin — to the document inside the frame as well.
    let shiftTab = false;

    // Every scroller between the anchor and the page, so Back puts the reader
    // back exactly where they were — the chat list has its own scrollTop, and
    // locking the page's overflow can move the window's.
    function scrollers(el) {
        const out = [];
        for (let n = el; n && n.nodeType === 1 && n !== document.documentElement; n = n.parentElement) {
            if (n.scrollHeight > n.clientHeight + 1 || n.scrollWidth > n.clientWidth + 1) {
                out.push({ el: n, top: n.scrollTop, left: n.scrollLeft });
            }
        }
        return out;
    }

    // The header's three name-bearing spots, written in ONE place so opening a
    // document and swapping one for another can never label them differently.
    function applyName(s, name) {
        const dlLabel = dlLabelOf(name);
        s.label.textContent = name;
        s.dl.title = dlLabel;
        s.dl.setAttribute('aria-label', dlLabel);
        if (name) s.ov.setAttribute('aria-label', name);
        else s.ov.removeAttribute('aria-label');
    }
    // The ⬇'s accessible name — ONE expression, also used to restore it after
    // the native share button's busy state borrowed it.
    function dlLabelOf(name) {
        return name || t('offer.fileFallback', 'file');
    }

    // ── Run 43 B1: the native shell's ⬇ — fetch the original, then share it ──
    // `s.share` exists only when SHARE_FILES; everything here is unreachable on
    // every other surface. States, on the button's data-state:
    //   idle  → tap → busy (fetching) → navigator.share(…)
    //     resolves / AbortError (the reader dismissed the sheet) → idle, the
    //       File kept, so the next tap shares it without a second download;
    //     NotAllowedError (the ~5 s activation window ran out during a slow
    //       fetch) → ready: the share glyph, and the next tap shares at once;
    //   fetch failed / non-2xx → idle + a message line, nothing cached (retry).
    // A tap while busy or while a share is pending is ignored. `gen` is bumped
    // on every new fetch and on swap(), so the answer to a request the reader
    // has moved on from can never act on the document now showing.
    const EXT_OF_TYPE = {
        'application/pdf': 'pdf',
        'image/jpeg': 'jpg',
        'image/png': 'png',
        'image/webp': 'webp',
        'image/gif': 'gif',
        'image/heic': 'heic',
        'image/heif': 'heif',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
        'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'pptx',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx',
        'application/msword': 'doc',
        'application/vnd.ms-powerpoint': 'ppt',
        'text/plain': 'txt',
    };
    // The name the share sheet offers ("Save to Files" uses it verbatim). A
    // scraped name can lack an extension (a photo alt, a chip label), and a
    // file saved without one opens in nothing — so take it from the response.
    // A slash would read as a folder on the receiving side.
    function shareName(name, type) {
        const n = String(name || '').replace(/[/\\]/g, '-').trim();
        if (/\.[A-Za-z0-9]{1,5}$/.test(n)) return n;
        const ext = EXT_OF_TYPE[type];
        const base = n || 'file';
        return ext ? base + '.' + ext : base;
    }
    function say(s, text) {
        if (s.msg) s.msg.textContent = text || '';
    }
    function setDl(s, st) {
        const b = s.dl;
        b.setAttribute('data-state', st);
        b.classList.toggle('is-ready', st === 'ready');
        if (st === 'busy') {
            // aria-disabled, NOT the `disabled` property: disabling a focused
            // button drops focus onto <body> with no focus event — the exact
            // hole the focus trap's end-stops exist for — and the guard in
            // onShareTap already ignores the tap.
            const l = t('common.loading', 'Loading…');
            b.setAttribute('aria-busy', 'true');
            b.setAttribute('aria-disabled', 'true');
            b.title = l;
            b.setAttribute('aria-label', l);
        } else {
            const l = dlLabelOf(s.share.name);
            b.removeAttribute('aria-busy');
            b.removeAttribute('aria-disabled');
            b.title = l;
            b.setAttribute('aria-label', l);
        }
    }
    function resetShare(s, path, name) {
        const sh = s.share;
        sh.path = path;                           // no as=pdf: the ORIGINAL file
        sh.name = name;
        sh.file = null;
        sh.busy = false;
        sh.sharing = false;
        sh.gen += 1;
        say(s, '');
        setDl(s, 'idle');
    }
    const live = (s, gen) => state === s && s.share.gen === gen;

    // ⚠ navigator.share is the FIRST thing this does — no await, no promise
    // hop in front of it — because the ready state's whole point is the fresh
    // activation of the tap that called it.
    function shareNow(s, file) {
        let p;
        try { p = navigator.share({ files: [file] }); } catch (err) { p = Promise.reject(err); }
        const sh = s.share;
        const gen = sh.gen;
        sh.sharing = true;
        say(s, '');
        Promise.resolve(p).then(() => settleShare(s, gen, null), (err) => settleShare(s, gen, err));
    }
    function settleShare(s, gen, err) {
        if (!live(s, gen)) return;
        s.share.sharing = false;
        const why = err && err.name;
        if (!err || why === 'AbortError') { setDl(s, 'idle'); return; }
        if (why === 'NotAllowedError') { setDl(s, 'ready'); return; }
        say(s, t('common.genericError', 'Something went wrong. Please try again.'));
        setDl(s, 'idle');
    }
    function failFetch(s, gen, text) {
        if (!live(s, gen)) return;
        s.share.busy = false;
        say(s, text);
        setDl(s, 'idle');
    }
    async function fetchThenShare(s) {
        const sh = s.share;
        sh.gen += 1;
        const gen = sh.gen;
        sh.busy = true;
        say(s, '');
        setDl(s, 'busy');
        let res;
        try {
            res = await fetch(sh.path, { credentials: 'same-origin' });
        } catch (_) {
            return failFetch(s, gen, t('common.networkError', 'Could not reach the server. Check your connection and try again.'));
        }
        if (!live(s, gen)) return;
        if (!res.ok) return failFetch(s, gen, t('common.genericError', 'Something went wrong. Please try again.'));
        let blob;
        try {
            blob = await res.blob();
        } catch (_) {
            return failFetch(s, gen, t('common.networkError', 'Could not reach the server. Check your connection and try again.'));
        }
        if (!live(s, gen)) return;
        const type = String((res.headers && res.headers.get('Content-Type')) || blob.type || '')
            .split(';')[0].trim().toLowerCase();
        let file = null;
        let can = false;
        try {
            file = new File([blob], shareName(sh.name, type), { type: type || 'application/octet-stream' });
            can = navigator.canShare({ files: [file] }) === true;
        } catch (_) { can = false; }
        sh.busy = false;
        if (!can) return failFetch(s, gen, t('common.genericError', 'Something went wrong. Please try again.'));
        sh.file = file;
        // Still `busy` on screen until the share answers; settleShare decides
        // idle or ready.
        shareNow(s, file);
    }
    function onShareTap(e) {
        e.preventDefault();
        const s = state;
        if (!s || !s.share || s.share.busy || s.share.sharing) return;
        if (s.share.file) { shareNow(s, s.share.file); return; }
        fetchThenShare(s);
    }

    // ⚠ A FRESH ELEMENT EVERY TIME, never a re-`src` of the one already there.
    // Measured in Chromium: assigning .src to a loaded iframe pushes a
    // joint-session-history entry (history.length 3 → 4), so the reader's first
    // Back rewound the DOCUMENT inside a still-open overlay instead of closing
    // it — a second press would have been needed to get out, which is the exact
    // defect this whole module exists to remove. Replacing the element is an
    // initial load, i.e. a replace: length unchanged, one popstate on Back.
    function makeFrame(path, name) {
        const frame = document.createElement('iframe');
        // ⚠ E1 proved view.html works inside EXACTLY this sandbox — allow-scripts
        // for pdf.js, allow-same-origin so its fetch can send the session cookie,
        // allow-downloads for the in-page escape. Do not widen it: without
        // allow-popups and allow-top-navigation nothing in a document can move
        // the panel out from under the reader.
        frame.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-downloads');
        frame.setAttribute('referrerpolicy', 'no-referrer');
        if (name) frame.title = name;
        frame.src = '/view.html?src=' + encodeURIComponent(path)
            + '&name=' + encodeURIComponent(name)
            + '&chrome=0'                          // the overlay draws the chrome
            + (lang() === 'ar' ? '&lang=ar' : '');
        // Escape typed while the focus is INSIDE the document: the frame is
        // same-origin, so the same handler can be attached there. Best-effort —
        // the visible Back control is the guarantee, not this.
        frame.addEventListener('load', () => {
            try { frame.contentDocument.addEventListener('keydown', onKey, true); } catch (_) { /* refused */ }
        });
        return frame;
    }

    // One end-stop of the dialog. `where` says which way to carry the reader:
    // off the end → round to the first control; off the front → to the document.
    function edge(where) {
        const s = document.createElement('span');
        s.className = 'docview-edge';
        s.tabIndex = 0;
        s.setAttribute('aria-hidden', 'true');
        s.style.cssText = 'position:absolute;width:1px;height:1px;margin:-1px;padding:0;border:0;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap;outline:none';
        s.addEventListener('focus', () => {
            if (!state) return;
            const dest = (where === 'start' && state.frame) ? state.frame : state.back;
            try { dest.focus(); } catch (_) { /* */ }
        });
        return s;
    }

    // ── a SECOND document opened while one is still up ────────────────────
    // ⚠ NOT `close(); open()`. close() ends in history.back(), whose popstate
    // lands a tick later and closed the overlay that had just been opened —
    // measured: `overlays in DOM = 0`, both documents gone and nothing saying
    // why. The pushed entry is REUSED instead, so there is always exactly one
    // overlay, one history entry and one Back. (The focus trap below removes
    // the keyboard route to this, but a poll or a deep link can still take it.)
    function swap(hit) {
        const s = state;
        const name = docName(hit.a);
        applyName(s, name);
        if (s.share) {
            // Run 43 B1: a new document — forget the old one's File, its
            // message and any fetch still in flight for it (gen bump).
            resetShare(s, hit.path, name);
        } else {
            s.dl.href = hit.path;                     // no as=pdf: the ORIGINAL file
            s.dl.setAttribute('download', name || '');
        }
        const frame = makeFrame(hit.path, name);
        s.frame.replaceWith(frame);
        s.frame = frame;
        // Back returns the reader to the link they last used. The saved scroll
        // record is deliberately NOT refreshed: the page underneath is frozen
        // (overflow:hidden since the first open), so it still describes exactly
        // where they were — and re-capturing prevHtml here would record
        // 'hidden' as the value to restore and freeze the panel for good.
        s.anchor = hit.a;
        s.back.focus();
    }

    function open(hit) {
        if (state) { swap(hit); return; }
        const name = docName(hit.a);

        const ov = document.createElement('div');
        ov.className = 'docview';
        ov.id = 'docviewOverlay';
        ov.setAttribute('role', 'dialog');
        // ⚠ This claim is only true because of onFocusIn below. Before the trap
        // existed, Tab walked straight out of the overlay onto the page behind
        // it — so a screen-reader user was told they were in a modal while the
        // whole panel underneath stayed reachable. Never assert it again
        // without the trap; either the claim goes or it is made true.
        ov.setAttribute('aria-modal', 'true');
        ov.tabIndex = -1;

        const bar = document.createElement('header');
        bar.className = 'docview-bar';

        const back = document.createElement('button');
        back.type = 'button';
        back.className = 'docview-btn docview-back';
        back.innerHTML = BACK_SVG;
        const backLabel = t('common.back', 'Back');
        back.title = backLabel;
        back.setAttribute('aria-label', backLabel);

        const label = document.createElement('h2');
        label.className = 'docview-name';
        // A file name's STRUCTURE is left-to-right whatever script it is written
        // in (the portal's own ltr() rule): without this, "ورقة اختبار 2026.pdf"
        // renders with its extension moved to the other end.
        label.setAttribute('dir', 'ltr');

        // The only escape for a file the viewer cannot show (an .xlsx receipt, a
        // legacy .doc/.ppt) — and how staff save a contract they must forward.
        // Cookie-authenticated on all three surfaces, so it simply works here;
        // A5 removes it only from the app, where it would 401.
        // ⚠ Run 43 B1: inside the staff native app it is a <button>, never an
        // <a href>: following the link there IS the stranding (see the header),
        // and even a long-press on a link in WKWebView offers "Open Link".
        let dl;
        let msg = null;
        if (SHARE_FILES) {
            dl = document.createElement('button');
            dl.type = 'button';
            dl.className = 'docview-btn docview-dl';
            dl.innerHTML = SHARE_BTN_SVG;
            // The answer to a failed fetch, under the header. Present (and
            // empty, which docview.css collapses) from the start, so a status
            // region exists before anything is announced in it.
            msg = document.createElement('p');
            msg.className = 'docview-msg';
            msg.setAttribute('role', 'status');
        } else {
            dl = document.createElement('a');
            dl.className = 'docview-btn docview-dl';
            dl.href = hit.path;                       // no as=pdf: the ORIGINAL file
            dl.setAttribute('download', name || '');
            dl.innerHTML = DL_SVG;
        }

        applyName({ ov, label, dl }, name);

        bar.appendChild(back);
        bar.appendChild(label);
        bar.appendChild(dl);

        const wrap = document.createElement('div');
        wrap.className = 'docview-frame';
        const frame = makeFrame(hit.path, name);
        wrap.appendChild(frame);

        // ── the two ends of the dialog ─────────────────────────────────────
        // A focusable, AT-invisible stop at each end, so the wrap is EXPLICIT.
        // onFocusIn below is the backstop, but it cannot see every step: tabbing
        // out of the <iframe> parks focus on <body> — measured as
        //   docview-dl → IFRAME → BODY → IFRAME → docview-back
        // — and the browser fires NO focus event for that, because focus has
        // gone to its own chrome rather than to an element. These two carry the
        // reader round instead of leaving it to that accident.
        //
        // Styled inline rather than in docview.css on purpose: a 0-size element
        // is not focusable in every engine, and the offscreen-clip pattern is
        // the one that is. They are out of flow, so the flex column is untouched.
        ov.appendChild(edge('start'));
        ov.appendChild(bar);
        if (msg) ov.appendChild(msg);
        ov.appendChild(wrap);
        ov.appendChild(edge('end'));

        const html = document.documentElement;
        state = {
            ov,
            label,
            back,
            dl,
            frame,
            anchor: hit.a,
            scrolls: scrollers(hit.a),
            win: { x: window.scrollX, y: window.scrollY },
            prevHtml: html.style.overflow,
            prevBody: document.body.style.overflow,
            pushed: false,
        };
        if (SHARE_FILES) {
            state.msg = msg;
            state.share = { path: hit.path, name, file: null, busy: false, sharing: false, gen: 0 };
            setDl(state, 'idle');
            dl.addEventListener('click', onShareTap);
        }
        html.style.overflow = 'hidden';
        document.body.style.overflow = 'hidden';
        document.body.appendChild(ov);

        back.addEventListener('click', () => close());

        // A hardware/browser Back must close the overlay, not navigate the panel
        // underneath it. ⚠ This is what makes the fix complete on ANDROID, where
        // mobile/App.js (Run 18) sends the hardware button to webView.goBack():
        // without the pushed entry that would rewind the panel's own history
        // while the overlay stayed open. The URL is unchanged, so no hashchange
        // fires and none of the three routers re-enters.
        try {
            history.pushState({ docview: 1 }, '', location.href);
            state.pushed = true;
        } catch (_) { /* a sandboxed/odd context — Back and Escape still work */ }

        back.focus();
    }

    function close(fromPop) {
        if (!state) return;
        const s = state;
        state = null;
        try { s.ov.remove(); } catch (_) { /* already gone */ }
        document.documentElement.style.overflow = s.prevHtml;
        document.body.style.overflow = s.prevBody;
        // A poll may have re-rendered the list while the document was open, in
        // which case the anchor and its scrollers are no longer in the page.
        s.scrolls.forEach(r => {
            if (r.el.isConnected) { r.el.scrollTop = r.top; r.el.scrollLeft = r.left; }
        });
        try { window.scrollTo(s.win.x, s.win.y); } catch (_) { /* */ }
        if (s.anchor && s.anchor.isConnected && typeof s.anchor.focus === 'function') {
            try { s.anchor.focus({ preventScroll: true }); } catch (_) { s.anchor.focus(); }
        }
        if (!fromPop && s.pushed) { try { history.back(); } catch (_) { /* */ } }
    }

    // ⚠ CAPTURE PHASE, and it stops the event dead. admin.js:14219 has its own
    // document keydown that peels the modal stack on Escape — the overlay sits
    // ABOVE a modal (z-index 2900 vs 100), so without this an Escape meant for
    // the document would close the modal underneath it. That exact defect is
    // recorded in this project from Run 16.
    function onKey(e) {
        if (!state) return;
        // Not handled here — only remembered, so onFocusIn can send a reader who
        // tabs off the end of the dialog round to its other end rather than out.
        if (e.key === 'Tab') { shiftTab = !!e.shiftKey; return; }
        if (e.key !== 'Escape' && e.key !== 'Esc') return;
        e.preventDefault();
        e.stopPropagation();
        if (typeof e.stopImmediatePropagation === 'function') e.stopImmediatePropagation();
        close();
    }

    // ── THE FOCUS TRAP — the second half of aria-modal="true" ─────────────
    // Measured with the overlay open and BEFORE this existed, Tab ×8 walked:
    //   docview-back → docview-dl → IFRAME → … → a1 → a2 → docview-back …
    // i.e. straight out of the "modal" and onto the page underneath, where
    // Enter on another file link then destroyed BOTH documents. The mouse never
    // could: the overlay is `position:fixed; inset:0` and opaque. This is the
    // keyboard's half, and it is also what makes the aria-modal claim honest.
    //
    // A focusin guard rather than `inert` on the body's other children: it needs
    // no feature detection (older iOS WebViews have no `inert`), it cannot be
    // defeated by an element the host appends AFTER the overlay opened, and it
    // cannot silently deaden the toast host — which docview.css deliberately
    // parks ABOVE this overlay at z-index 3000 so "the server refused that" is
    // never hidden behind a document.
    function onFocusIn(e) {
        if (!state) return;
        const ov = state.ov;
        // close() nulls `state` before it restores focus to the anchor, so the
        // guard is already off by then; this only covers an overlay torn out of
        // the DOM by something else.
        if (!ov || !ov.isConnected) return;
        const n = e.target;
        if (n === ov || (n && typeof ov.contains === 'function' && ov.contains(n))) return;
        // Focus escaped. Complete the loop in the direction of travel: forwards
        // wraps to Back (the first control), backwards to the document itself
        // (the last thing in the dialog). Focusing something already inside the
        // overlay re-enters this handler and returns at the check above, so
        // there is no way for it to chase itself.
        const dest = (shiftTab && state.frame) ? state.frame : state.back;
        try { dest.focus(); } catch (_) {
            try { state.back.focus(); } catch (_) { /* nothing focusable left */ }
        }
    }

    document.addEventListener('click', (e) => {
        const hit = target(e);
        if (!hit) return;
        e.preventDefault();
        open(hit);
    }, true);

    document.addEventListener('keydown', onKey, true);
    document.addEventListener('focusin', onFocusIn, true);
    window.addEventListener('popstate', () => { if (state) close(true); });
})();
