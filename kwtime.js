// ═══════════════════════════════════════════
// Jam3ah — Kuwait wall time for the admin panel (Run 68, plan §1 D1–D5, §4.1)
// Served at /kwtime.js from the admin static root; admin.html loads it as the
// FIRST body script, so admin.js and every deferred panel module
// (staffmeetings.js, classreviews.js, meetterms.js, assistant.js) see
// `window.KwTime` before they run.
// ═══════════════════════════════════════════
//
// THE OWNER'S RULE (Run 68): "all the timing should be based on kuwait timing".
// Before this file the panel typed and read class times on the BROWSER's clock:
// a staff member whose computer was set to New York who typed 20 Nov 2026,
// 17:00 into the booking form saved the class at 22:00Z — 01:00 the next day in
// Kuwait, eight hours late — and every list printed times in New York.
//
// ONE constant, ONE helper (D1). The zone is hardcoded rather than fetched:
// production ADMIN_TIMEZONE is unset (the server's default Asia/Kuwait is what
// runs), five panel modules already hardcode it, and a fetch before first paint
// would add a boot dependency.
//
// TWO mechanisms, on purpose (D2):
//   • DISPLAY uses Intl with `timeZone: 'Asia/Kuwait'` and the caller's option
//     bag unchanged — so a browser already in Kuwait prints every string
//     byte-identical to the old `toLocale*String('en-GB', bag)`.
//   • DAY IDENTITY and the <input type="datetime-local"> value (and its inverse)
//     use plain arithmetic on a fixed +180 minutes — no engine dependency and an
//     exact inverse. That is correct ONLY because Kuwait has no daylight saving
//     (tzdata: +03:00 every month 2020–2035; run68-kwtime.test.js fails loudly if
//     that ever changes).
//
// ⚠ Never throw where the old code did not (D3): `toLocaleString()` on an
// invalid date returned the string 'Invalid Date', but `Intl.DateTimeFormat
// #format` THROWS on it — and a throw inside a list render blanks the whole list.
// ⚠ The fallback is never the device zone (D5): an engine that refused the zone
// (none does today) formats the instant shifted +3 h in UTC instead.
// ⚠ Bare calendar dates ('YYYY-MM-DD' built at LOCAL midnight — fmtDateOnly, the
// calendar month label, fmtMonthLabel, fmtSlotLine) must NOT come through here
// (D4): east of Kuwait, local midnight is still the previous day in Kuwait.
//
// DUAL EXPORT: `window.KwTime` in a browser, `module.exports` under Node (the
// links.js precedent) — imports nothing.

(function () {
    'use strict';

    var TZ = 'Asia/Kuwait';
    var OFFSET_MIN = 180;
    var OFFSET_MS = OFFSET_MIN * 60000;
    var HOUR_MS = 3600000;
    var INPUT_RE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,3})?)?$/;

    // One formatter per option bag (the call sites pass literal bags, so the key
    // is stable). `shift` is the D5 fallback: format (instant + 3 h) in UTC.
    var cache = Object.create(null);
    function formatter(opts) {
        var key = JSON.stringify(opts || {});
        var hit = cache[key];
        if (hit) return hit;
        var bag = {};
        var k;
        if (opts) for (k in opts) if (Object.prototype.hasOwnProperty.call(opts, k)) bag[k] = opts[k];
        try {
            bag.timeZone = TZ;
            hit = { dtf: new Intl.DateTimeFormat('en-GB', bag), shift: 0 };
        } catch (e) {
            if (!(e instanceof RangeError)) throw e;
            bag.timeZone = 'UTC';
            hit = { dtf: new Intl.DateTimeFormat('en-GB', bag), shift: OFFSET_MS };
        }
        cache[key] = hit;
        return hit;
    }

    function msOf(v) { return new Date(v).getTime(); }

    // en-GB text of an instant in Kuwait time, with the caller's own option bag.
    // v = ISO string | ms | Date (exactly what `new Date(v)` accepted before).
    function fmt(v, opts) {
        var ms = msOf(v);
        if (isNaN(ms)) return 'Invalid Date';
        var f = formatter(opts);
        return f.dtf.format(new Date(ms + f.shift));
    }

    // The Kuwait calendar day of an instant, 'YYYY-MM-DD' ('' when invalid).
    function ymd(v) {
        var ms = msOf(v);
        if (isNaN(ms)) return '';
        return new Date(ms + OFFSET_MS).toISOString().slice(0, 10);
    }
    function nowOr(nowMs) { return (nowMs === undefined || nowMs === null) ? Date.now() : nowMs; }
    function todayYmd(nowMs) { return ymd(nowOr(nowMs)); }
    function monthYm(nowMs) { return todayYmd(nowMs).slice(0, 7); }
    function year(nowMs) { return Number(todayYmd(nowMs).slice(0, 4)); }

    // Instant → the value of an <input type="datetime-local">, in Kuwait wall
    // time ('YYYY-MM-DDTHH:MM'; '' when invalid).
    function toInput(v) {
        var ms = msOf(v);
        if (isNaN(ms)) return '';
        return new Date(ms + OFFSET_MS).toISOString().slice(0, 16);
    }

    // The datetime-local value, read as Kuwait wall time → a Date. Anything that
    // is not that shape → an Invalid Date, so every caller's existing
    // `isNaN(x.getTime())` check still fires. A year below 1000 is refused too:
    // Date.UTC maps 0–99 to 19xx (A9), so `0026-…` would otherwise become 1926.
    function fromInput(s) {
        var m = INPUT_RE.exec(String(s == null ? '' : s).trim());
        if (!m) return new Date(NaN);
        var y = Number(m[1]);
        if (y < 1000) return new Date(NaN);
        return new Date(Date.UTC(y, Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]) - OFFSET_MIN, Number(m[6] || 0)));
    }

    // The next full Kuwait hour as a datetime-local value. Kuwait is a WHOLE
    // hour from UTC, so its hour boundaries are UTC hour boundaries.
    function nextHourInput(nowMs) {
        var n = nowOr(nowMs);
        return toInput(Math.floor(n / HOUR_MS) * HOUR_MS + HOUR_MS);
    }

    var API = {
        TZ: TZ, OFFSET_MIN: OFFSET_MIN,
        fmt: fmt, ymd: ymd, todayYmd: todayYmd, monthYm: monthYm, year: year,
        toInput: toInput, fromInput: fromInput, nextHourInput: nextHourInput,
    };
    if (typeof module !== 'undefined' && module.exports) module.exports = API;
    if (typeof window !== 'undefined') window.KwTime = API;
})();
