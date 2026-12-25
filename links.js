// ═══════════════════════════════════════════
// Jam3ah — linkified chat bodies on the WEB (Run 29, plan §4.8 + A2/A3/A12)
// Served at /links.js from the admin static root and loaded by the panel, the
// teacher portal and the manager console (the /voice.js precedent).
// ═══════════════════════════════════════════
//
// THE DEFECT THIS FIXES. `public/admin/admin.js`, `public/instructor/app.js` and
// `public/manager/app.js` each render a message body as `esc(m.body)` — plain
// text, on every web surface, since chat shipped. The production database holds
// exactly two messages carrying a URL and they are the SAME Google Drive link,
// sent twice two minutes apart, because it did not render as a link the first
// time. The owner then typed `Www.linkedin.com` from his own student account to
// show it was dead there too.
//
// ⚠ THIS FILE IS A TWIN of `student-app/src/logic/links.js`. One rule, two
// runtimes; the shared fixture `student-app/tests/fixtures/links-cases.json` is
// run against BOTH (`tests/links.test.js`, `tests/links-web.test.js`), so a
// divergence turns the build red instead of becoming a bug on one platform.
// Edit one, edit the other. The reasoning behind the rule — A2's `{ url, raw }`
// split and A12's ASCII-only host — is written out in full in the twin.
//
// DUAL EXPORT: `window.Links` in a browser, `module.exports` under Node (which
// is how links-web.test.js can require this exact file from the repo root).

(function () {
    'use strict';

    function isHttpUrl(s) {
        return typeof s === 'string' && /^https?:\/\/\S+$/i.test(s);
    }

    var TRAILING = { '.': 1, ',': 1, ';': 1, ':': 1, '!': 1, '?': 1, '»': 1, '”': 1, '’': 1, '"': 1, "'": 1, '…': 1, '،': 1, '؟': 1 };
    var CLOSERS = { ')': '(', ']': '[', '}': '{' };

    var LABEL = '[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?';
    var HOST = 'www\\.(?:' + LABEL + '\\.)*[A-Za-z]{2,}(?![A-Za-z0-9-])(?:[/?#][^\\s<>"\'`]*)?';
    var BARE_SRC = '(^|[^A-Za-z0-9@:/._-])(' + HOST + ')';
    var BARE_ONE = new RegExp('^' + HOST + '$', 'i');

    function count(s, ch) {
        var n = 0;
        for (var i = 0; i < s.length; i++) if (s[i] === ch) n += 1;
        return n;
    }

    function trimUrl(raw) {
        var url = raw;
        for (;;) {
            var c = url[url.length - 1];
            if (c === undefined) break;
            if (TRAILING[c]) { url = url.slice(0, -1); continue; }
            if (CLOSERS[c] && count(url, CLOSERS[c]) < count(url, c)) { url = url.slice(0, -1); continue; }
            break;
        }
        return url;
    }

    function candidates(s) {
        var out = [];
        var m;
        var scheme = /https?:\/\/[^\s<>"'`]+/gi;
        while ((m = scheme.exec(s)) !== null) {
            var raw = trimUrl(m[0]);
            if (!isHttpUrl(raw) || !/^https?:\/\/[^/]/i.test(raw)) continue;
            out.push({ start: m.index, raw: raw, url: raw });
        }
        var bare = new RegExp(BARE_SRC, 'gi');
        while ((m = bare.exec(s)) !== null) {
            var start = m.index + m[1].length;
            var host = trimUrl(m[2]);
            if (!host || !BARE_ONE.test(host)) continue;
            var url = 'https://' + host;
            if (!isHttpUrl(url)) continue;
            bare.lastIndex = start + m[2].length;
            var inside = false;
            for (var i = 0; i < out.length; i++) {
                if (start >= out[i].start && start < out[i].start + out[i].raw.length) { inside = true; break; }
            }
            if (inside) continue;
            out.push({ start: start, raw: host, url: url });
        }
        out.sort(function (a, b) { return a.start - b.start; });
        var kept = [];
        var end = -1;
        for (var k = 0; k < out.length; k++) {
            if (out[k].start < end) continue;
            kept.push(out[k]);
            end = out[k].start + out[k].raw.length;
        }
        return kept;
    }

    // → [{ text }, { url, raw }, …]. `raw` is what a renderer DISPLAYS.
    function splitLinks(body) {
        var s = body === null || body === undefined ? '' : String(body);
        var out = [];
        var last = 0;
        var cands = candidates(s);
        for (var i = 0; i < cands.length; i++) {
            var c = cands[i];
            if (c.start > last) out.push({ text: s.slice(last, c.start) });
            out.push({ url: c.url, raw: c.raw });
            last = c.start + c.raw.length;
        }
        if (last < s.length || out.length === 0) out.push({ text: s.slice(last) });
        return out;
    }

    function hasLinks(body) {
        var segs = splitLinks(body);
        for (var i = 0; i < segs.length; i++) if (segs[i].url !== undefined) return true;
        return false;
    }

    var ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
    function esc(v) { return v === null || v === undefined ? '' : String(v).replace(/[&<>"']/g, function (c) { return ESC[c]; }); }

    // The ONE renderer the three web surfaces call, so they cannot drift on
    // escaping either. Built ENTIRELY from escaped pieces — the body is never
    // inserted as HTML. Newlines survive because every bubble that uses this is
    // `white-space: pre-wrap`.
    // ⚠ `raw` is the label and `url` is the href (A2): the bubble must keep
    // showing exactly what the sender typed.
    function html(body) {
        var segs = splitLinks(body);
        var out = '';
        for (var i = 0; i < segs.length; i++) {
            var s = segs[i];
            if (s.url === undefined) { out += esc(s.text); continue; }
            out += '<a href="' + esc(s.url) + '" target="_blank" rel="noopener noreferrer">' + esc(s.raw) + '</a>';
        }
        return out;
    }

    var API = { split: splitLinks, splitLinks: splitLinks, hasLinks: hasLinks, isHttpUrl: isHttpUrl, trimUrl: trimUrl, html: html, esc: esc };
    if (typeof module !== 'undefined' && module.exports) module.exports = API;
    if (typeof window !== 'undefined') window.Links = API;
})();
