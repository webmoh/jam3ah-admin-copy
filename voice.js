// ═══════════════════════════════════════════
// Jam3ah — voice notes (Run 14 F6): recorder + player shared by the admin panel
// and the instructor portal. Served at /voice.js from the admin static root
// (the portal already loads /icons/* from there). Dependency-free, no fetch,
// no endpoint knowledge — the host page supplies the file URL.
// ═══════════════════════════════════════════
//
// THE FORMAT IS PINNED (plan §6, proven on Chromium 151 + afinfo): every web
// recorder must request `audio/mp4;codecs=mp4a.40.2` (AAC in fMP4). A bare
// `audio/mp4` makes Chromium emit Opus-in-MP4, which iOS cannot play — and the
// server now REFUSES it (E1 D1: the sniff requires the AAC `mp4a` tag). The only
// browser allowed to record with bare `audio/mp4` is Safari, whose MediaRecorder
// always writes AAC. Firefox cannot record audio/mp4 at all → no mic (cut line
// C-VOICE-FF).
//
// Playback: the stored file is AAC-in-fMP4 with NO `mvhd` duration, so the
// player takes the total from the stored `duration_ms` (A6), never from the
// element's own `duration` (Infinity/NaN for these files).
(function () {
    'use strict';

    const VOICE_MIME_AAC = 'audio/mp4;codecs=mp4a.40.2';
    const VOICE_MAX_MS = 5 * 60 * 1000;
    const ESC_MAP = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
    function esc(v) { return v == null ? '' : String(v).replace(/[&<>"']/g, c => ESC_MAP[c]); }

    function isSafari() {
        const ua = navigator.userAgent || '';
        return /safari/i.test(ua) && !/chrome|chromium|crios|fxios|edg|android/i.test(ua);
    }

    // The MediaRecorder mimeType this browser may use, or null = no voice notes.
    function recorderMime() {
        if (typeof window.MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') return null;
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return null;
        try {
            if (MediaRecorder.isTypeSupported(VOICE_MIME_AAC)) return VOICE_MIME_AAC;
            if (isSafari() && MediaRecorder.isTypeSupported('audio/mp4')) return 'audio/mp4';
        } catch (_) { /* fall through */ }
        return null;
    }
    function supported() { return recorderMime() !== null; }

    function fmtClock(ms) {
        const s = Math.max(0, Math.round((Number(ms) || 0) / 1000));
        return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    }

    // ── Recorder ──
    // createRecorder({ onTick(ms), onDone(blob, durationMs), onError(message) })
    // → { start(), stop(), cancel(), recording }
    function createRecorder(opts) {
        const o = opts || {};
        let rec = null, stream = null, chunks = [], startedAt = 0, tickTimer = null, cancelled = false, maxTimer = null;

        function cleanup() {
            clearInterval(tickTimer); tickTimer = null;
            clearTimeout(maxTimer); maxTimer = null;
            if (stream) { try { stream.getTracks().forEach(t => t.stop()); } catch (_) { /* */ } }
            stream = null; rec = null;
        }

        async function start() {
            const mime = recorderMime();
            if (!mime) { if (o.onError) o.onError('Voice notes need Chrome, Edge, or Safari.'); return false; }
            if (rec) return false;
            cancelled = false; chunks = [];
            try {
                stream = await navigator.mediaDevices.getUserMedia({ audio: true });
            } catch (err) {
                const denied = err && (err.name === 'NotAllowedError' || err.name === 'SecurityError');
                if (o.onError) o.onError(denied
                    ? 'Microphone access was blocked — allow it in the browser settings and try again.'
                    : 'No microphone was found.');
                return false;
            }
            try {
                rec = new MediaRecorder(stream, { mimeType: mime });
            } catch (err) {
                cleanup();
                if (o.onError) o.onError('Could not start recording in this browser.');
                return false;
            }
            rec.addEventListener('dataavailable', e => { if (e.data && e.data.size) chunks.push(e.data); });
            rec.addEventListener('stop', () => {
                const durationMs = Math.min(VOICE_MAX_MS, Math.max(0, Math.round(performance.now() - startedAt)));
                const blob = new Blob(chunks, { type: 'audio/mp4' });
                cleanup();
                if (cancelled) return;
                if (!blob.size || durationMs < 1000) {
                    if (o.onError) o.onError('The recording was too short — hold for at least a second.');
                    return;
                }
                if (o.onDone) o.onDone(blob, durationMs);
            });
            startedAt = performance.now();
            rec.start(250); // timeslice: chunks keep flowing even if stop() arrives late
            tickTimer = setInterval(() => { if (o.onTick) o.onTick(performance.now() - startedAt); }, 200);
            // Hard cap at 5 minutes (the server refuses longer, plan §6).
            maxTimer = setTimeout(() => stop(), VOICE_MAX_MS);
            return true;
        }
        function stop() {
            if (!rec) return;
            if (rec.state !== 'inactive') { try { rec.stop(); } catch (_) { cleanup(); } }
        }
        function cancel() {
            cancelled = true;
            if (!rec) { cleanup(); return; }
            if (rec.state !== 'inactive') { try { rec.stop(); } catch (_) { cleanup(); } } else cleanup();
        }
        return { start, stop, cancel, get recording() { return !!rec; } };
    }

    // The multipart File for the upload: the server sniffs the bytes and stores
    // `audio/mp4`; the name is cosmetic.
    function toFile(blob) {
        try { return new File([blob], 'voice.m4a', { type: 'audio/mp4' }); } catch (_) { return blob; }
    }

    // ── Player ──
    // Markup for one voice bubble. `url` is the authed same-origin file URL (the
    // session cookie rides along — no header needed in a web page).
    function playerHtml(url, durationMs, extraClass) {
        const total = fmtClock(durationMs);
        return `<div class="voice-msg${extraClass ? ' ' + esc(extraClass) : ''}" data-voice-url="${esc(url)}" data-voice-ms="${Number(durationMs) || 0}">
            <button type="button" class="voice-play" aria-label="Play voice message">▶</button>
            <div class="voice-track"><div class="voice-bar"></div></div>
            <span class="voice-time"><span class="voice-cur">0:00</span> / ${esc(total)}</span>
        </div>`;
    }

    // One delegated handler per host: plays/pauses, keeps a single <audio> alive
    // per bubble, and pauses the others when one starts.
    const players = new WeakMap(); // element → { el, audio }
    const live = new Set();        // every player record whose <audio> still holds a source
    let current = null;

    // Pause + release one player: the <audio> is never in the document, so
    // dropping its src (and revoking a blob: URL we were handed) is the only
    // way to free the decoder/network resource. Idempotent.
    function release(p) {
        if (!p || !live.has(p)) return;
        live.delete(p);
        if (current === p) current = null;
        try { p.audio.pause(); } catch (_) { /* */ }
        const src = p.audio.getAttribute('src') || '';
        try { p.audio.removeAttribute('src'); p.audio.load(); } catch (_) { /* */ }
        if (src.indexOf('blob:') === 0) { try { URL.revokeObjectURL(src); } catch (_) { /* */ } }
    }
    // Every player whose bubble is no longer in the document (a list re-render
    // replaced the host's innerHTML, a preview chip was cleared). The host
    // observers below call it; stopAll() is the explicit "leaving" variant.
    function stopDetached() {
        live.forEach(p => { if (!p.el.isConnected) release(p); });
    }
    function stopAll() {
        live.forEach(release);
    }

    function bindPlayers(host) {
        if (!host || host.__voiceBound) return;
        host.__voiceBound = true;
        // Airtight against EVERY re-render path (verifier L3): whatever replaces
        // the bubbles — a poll that "grew", a thread switch, an error message —
        // detaches the playing element, and this observer stops it. No caller
        // has to remember to pause before `innerHTML = …`.
        if (typeof MutationObserver === 'function') {
            new MutationObserver(() => { if (live.size) stopDetached(); })
                .observe(host, { childList: true, subtree: true });
        }
        host.addEventListener('click', e => {
            const btn = e.target.closest && e.target.closest('.voice-play');
            if (!btn || !host.contains(btn)) return;
            const el = btn.closest('.voice-msg');
            if (!el) return;
            e.preventDefault();
            let p = players.get(el);
            // A released player (stopAll while the bubble stayed on screen) has
            // no source any more — build a fresh one instead of playing nothing.
            if (p && !live.has(p)) { players.delete(el); p = null; }
            if (!p) {
                const audio = new Audio();
                audio.preload = 'auto';
                audio.src = el.dataset.voiceUrl;
                const totalMs = Number(el.dataset.voiceMs) || 0;
                const bar = el.querySelector('.voice-bar');
                const cur = el.querySelector('.voice-cur');
                audio.addEventListener('timeupdate', () => {
                    const ms = audio.currentTime * 1000;
                    if (cur) cur.textContent = fmtClock(ms);
                    if (bar && totalMs > 0) bar.style.width = `${Math.min(100, (ms / totalMs) * 100)}%`;
                });
                audio.addEventListener('ended', () => {
                    btn.textContent = '▶'; btn.setAttribute('aria-label', 'Play voice message');
                    if (bar) bar.style.width = '0%';
                    if (cur) cur.textContent = '0:00';
                    el.classList.remove('playing');
                    if (current === p) current = null;
                });
                audio.addEventListener('pause', () => {
                    btn.textContent = '▶'; btn.setAttribute('aria-label', 'Play voice message');
                    el.classList.remove('playing');
                });
                audio.addEventListener('play', () => {
                    btn.textContent = '❚❚'; btn.setAttribute('aria-label', 'Pause voice message');
                    el.classList.add('playing');
                });
                audio.addEventListener('error', () => {
                    el.classList.add('voice-error');
                    const t = el.querySelector('.voice-time');
                    if (t) t.textContent = 'Could not play';
                });
                p = { el, audio };
                players.set(el, p);
                live.add(p);
            }
            if (!p.audio.paused) { p.audio.pause(); return; }
            if (current && current !== p) { try { current.audio.pause(); } catch (_) { /* */ } }
            current = p;
            p.audio.play().catch(() => { /* the error handler marks the bubble */ });
        });
    }

    window.Voice = { VOICE_MIME_AAC, VOICE_MAX_MS, recorderMime, supported, createRecorder, toFile, playerHtml, bindPlayers, stopAll, fmtClock, isSafari };
})();
