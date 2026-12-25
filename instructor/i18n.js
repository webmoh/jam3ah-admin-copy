// ═══════════════════════════════════════════
// Jam3ah — Instructor portal · the ONE string store for this surface
// ═══════════════════════════════════════════
//
// Run 22 (owner decision D-A1/D-A2/D-A3): the portal is Arabic-first with a full
// right-to-left layout, and English is a switch. Plan §B.1 names four string
// stores and forbids a fifth: this file is the store for the instructor portal
// (index.html + app.js) AND for the portal's door (public/admin/admin-login.html,
// which loads it only on /instructor/login — the staff /login never touches it).
//
// Loaded from index.html BEFORE app.js, exactly like /voice.js.
//
// ── Three rules this file exists to enforce ──────────────────────────────────
//
// 1. NOTHING FALLS BACK SILENTLY. t() never quietly serves English for a missing
//    Arabic key: it returns the grep-able, human-visible marker ⟦key⟧ and logs
//    once. assertParity() compares the two key sets at load; under
//    window.__JAM3AH_I18N_STRICT (the harness sets it) it THROWS instead of
//    warning, so a run fails rather than ships a half-translated screen.
//    An empty-string value counts as missing.
//
// 2. BIDI ISOLATION IS A PROPERTY OF THE FORMATTER (reviewer amendment A1).
//    "17:00 – 18:00" inside an Arabic paragraph is two number runs around a
//    neutral dash; UAX#9 N1 resolves that dash to the surrounding RTL direction
//    and the line can render "18:00 – 17:00" — a teacher then accepts the wrong
//    slot. iso() wraps a string in U+2068 FSI … U+2069 PDI. It is applied inside
//    every one of app.js's formatters and to every value interpolated by t(), so
//    no call site can forget it. FSI (not LRI) because FSI takes its direction
//    from the string's own first strong character: "17:00 – 18:00" has none and
//    falls to LTR, while an Arabic date keeps RTL. Unicode CHARACTERS, not <bdi>
//    tags, because these same outputs land in title="…" attributes and in
//    textContent, where a tag would be shown as literal text.
//    iso() is a NO-OP in English, so the English rendering is byte-identical to
//    the pre-Run-22 build by construction rather than by assertion.
//
// 3. NO NEW INLINE NUMBER OR DATE FORMATTING. Call a formatter in app.js.
//
// ── The Arabic glossary (BINDING — one word per product noun) ────────────────
// Seeded from the shipped corpus (student-app/src/i18n.js, templates.js AR
// bodies, public/form/lang.js) so the teacher reads the same words the student
// and the WhatsApp messages already use. Modern Standard Arabic, friendly
// register. Where a term is new to this run it is listed in E2's AS-BUILT
// CONTRACT for the owner's review (release gate O5 / amendment A17).
//
//   session (a class) .......... حصة   · plural حصص   (NEVER جلسة — templates.js
//                                       uses جلسة in one old body; the student
//                                       app, which teachers' students read, says
//                                       حصة, and that is the anchor)
//   my sessions ................ حصصي
//   upcoming / past ............ القادمة / السابقة
//   teacher / instructor ....... معلم
//   student .................... طالب
//   the office (Jam3ah staff) .. الإدارة   · the chat thread: إدارة Jam3ah
//   session offer .............. عرض   · plural عروض
//   approve / decline .......... الموافقة / الرفض
//   messages ................... الرسائل
//   earnings ................... أرباحي  (the tab) · الأرباح (in prose)
//   salary transfer ............ تحويل  · plural تحويلات
//   pay adjustment ............. تعديل على الأجر   (Run 47 — the office's ± on a month's pay)
//   hourly rate ................ الأجر بالساعة
//   working hours .............. ساعات العمل · the tab: ساعات عملي
//   a time range in a day ...... فترة   · plural فترات
//   day off (a date override) .. يوم إجازة
//   gap between classes ........ الفاصل بين الحصص
//   week ....................... أسبوع
//   ⚠ Run 23 RETIRED "busy time" (وقت انشغال) and the whole week-by-week
//     vocabulary with the model that produced it (owner ruling D-O6). A teacher
//     no longer declares when he CANNOT teach; he declares the hours he works.
//     Do not reintroduce the word — it now describes nothing in the product.
//   hour / minute .............. ساعة / دقيقة
//   notifications .............. الإشعارات
//   guided tour (Run 70) ....... الجولة   · show the tour: اعرض الجولة
//   staff meeting (Run 65) ..... اجتماع الطاقم · plural اجتماعات الطاقم
//                                (NEVER اجتماع الفريق — الفريق is a manager's team)
//   save / cancel / back ....... حفظ / إلغاء / رجوع
//   today ...................... اليوم
//   KWD ........................ د.ك   (matches templates.js)
//
// ── How a number agrees with its noun here (two mechanisms, on purpose) ─────
//
// Arabic does not have English's one/other: 1 takes the singular alone, 2 takes
// the DUAL, 3–10 take the plural of paucity, and 11 and up go back to the
// singular after the numeral. So "{n} دقيقة" is right for 11 and wrong for 2.
//
//  (a) ANY KEY WHOSE NUMBER GOVERNS A NOUN — hours, minutes, the offered
//      times, the extra minutes, the other students, the completed sessions —
//      carries the full family `<key>` (0, 11+, fractions) / `<key>1` /
//      `<key>2` / `<key>Few`, chosen by countKey()/hoursKey()/minsKey() in
//      app.js. The ENGLISH half splits on ENGLISH's own one/other axis and
//      nothing finer: `<key>`, `<key>2` and `<key>Few` are the same string, and
//      `<key>1` differs only where the pre-Run-22 literal already pluralised
//      (`session${n === 1 ? '' : 's'}` — so `earn.activity1` and
//      `offer.answerTimes1` DO differ, and must). That is what keeps the English
//      rendering byte-identical rather than merely unchanged-looking; it is NOT
//      "all four are identical", and a future run that flattens those two keys
//      to match their siblings would move the English at n = 1.
//      A sentence that needs two units ("an hour and twenty minutes") COMPOSES
//      two of these renders through `fmt.hoursAndMin`; it never gets a family of
//      its own, or the key count multiplies.
//      Within (a) there are TWO paradigms, and the rule for picking one is
//      "follow the key's own n = 1 form". A key that SPELLS the word at 1
//      ("ساعة واحدة", "حصة واحدة") spells the dual too ("ساعتين",
//      "حصتين مكتملتين"). A key that SHOWS the digit at 1 keeps the digit at 2,
//      because a spelled dual behind a written numeral is redundant. Both are
//      correct Arabic; mixing the two inside one key is not.
//      ⚠ What follows the digit in that second paradigm is NOT always the
//      singular — it depends on what the word IS, and the two keys that use
//      the paradigm answer differently ON PURPOSE:
//        · `sess.extraMin` is a digit + a UNIT, so the unit stays singular the
//          way a badge writes it: "+1 دقيقة إضافية" → "+2 دقيقة إضافية", and
//          only the 3–10 band takes the plural of paucity ("+3 دقائق إضافية").
//          `fmt.mb` / `fmt.kb` / `fmt.b` are the same idiom and are the reason
//          they need no family at all (see the exception list in the sweep).
//        · `sess.more` is a digit + an ELIDED NOUN: "آخر" is standing in for
//          "طلاب آخرين", not naming a unit. "+2 آخر" reads "+2 another", which
//          is wrong about people, so it agrees: "+1 آخر" → "+2 آخرين" →
//          "+3 آخرين". (At 2 the written form is also the dual آخَرَين; the
//          numeral in front already carries the count either way.)
//      So: digit + unit ⇒ singular; digit + elided noun ⇒ agree. A new pill
//      picks its side by asking which of those two it is.
//  (b) EVERYTHING ELSE keeps `<key>_one` / `<key>_other` (I18N.tn). To qualify,
//      the count must NOT govern a noun — which is why the only two left are
//      `cal.count_other` ("عدد الحصص هذا الشهر: {n}") and
//      `avail.copyHint_other` ("أوقات الانشغال ({n})"), both of which put the
//      number somewhere that governs nothing. If a new `_other` cannot be
//      worded that way, it belongs in (a) instead — there is no third option
//      and no key is exempt.
//      Out of class, not exempt: `offer.freeCount` ("{n} متاح") and
//      `offer.waitingCount` ("{n} بانتظار ردك") elide the noun entirely, so
//      nothing in them varies with the number. `offer.step2` / `offer.errMax`
//      interpolate OFFER_MAX_PICKS rather than hard-coding it, and it sits in
//      the 3–10 band where "{max} أوقات" is correct; if that constant ever
//      leaves 3–10, they join (a).
//
// The dual is written **ساعتين / دقيقتين** (not ساعتان / دقيقتان) — the form a
// Kuwaiti reader expects in these positions, and the form notify.js's arHours()
// already sends in the teacher's push notifications. One product, one dual.
// The owner may revise any of it at the O5 gate.
//
// Rule (a)/(b) is not a convention anybody has to remember: it is ENFORCED by
// `student-app/tests/portal-i18n-counts.test.js`, which reads THIS file, and
// which fails on a new Arabic key whose number could govern a noun unless the
// author either builds the family or writes the exemption down with a reason.
// `_one`/`_other` keys are checked too — exempting them by construction is
// exactly what hid `earn.activity` from Run 22's first sweep.
//
// ── One spelling per word: تعذّر, WITH the shadda (recorded so it is not
//    re-argued) ────────────────────────────────────────────────────────────
// Run 22's first fix round refused this as cosmetic on a count taken over the
// portal dictionary plus the student app. A repo-wide codepoint census says
// otherwise: 34 spellings carry the shadda (U+062A U+0639 U+0630 U+0651 U+0631)
// against 12 that do not, and 31 of the 34 sit in routes/instructor.js — the
// teacher's OWN server error bodies, which app.js's apiJson() throws verbatim
// into this portal's toast and gate. So the same teacher, in one session, read "تعذّر رفض الحصة" from the server
// and "تعذر العثور على هذه الحصة" from this file. The seven keys here moved TO
// the shadda (the majority he already reads), not away from it.
// `student-app/`'s own corpus is deliberately LEFT on تعذر: it is a different
// surface with a different reader (students), and it is internally consistent.
// If a later run touches this word, move a whole surface at once or not at all.

(function () {
    'use strict';

    var FSI = '⁨';   // FIRST STRONG ISOLATE
    var PDI = '⁩';   // POP DIRECTIONAL ISOLATE
    var STORE_KEY = 'jam3ah.lang';

    // ══════════════ English ══════════════
    // The literals below are the shipped English copy, character for character.
    // Keep them that way: the English portal must not move in this run, and a
    // reviewer diffs copy against them.
    var EN = {
        // ── common ──
        'common.loading': 'Loading…',
        'common.cancel': 'Cancel',
        'common.back': 'Back',
        'common.tryAgain': 'Try again',
        'common.logout': 'Log out',
        'common.student': 'Student',
        'common.instructor': 'Instructor',
        'common.genericError': 'Something went wrong. Please try again.',
        'common.networkError': 'Could not reach the server. Check your connection and try again.',

        // ── units, used by the formatters (rule 3) ──
        // The *1 / *2 / *Few variants exist only so ARABIC can agree the noun
        // with the number; the English wording is identical in all four, which
        // is why the English rendering cannot move (app.js hoursKey()/minsKey()).
        // "an hour and twenty minutes" is COMPOSED from the two families by
        // fmt.hoursAndMin — never a fifth family of its own. Four hour variants
        // times four minute variants is sixteen dictionary keys per sentence,
        // and the day someone adds a third unit it is sixty-four.
        'fmt.hours': '{n} h',
        'fmt.hours1': '{n} h',
        'fmt.hours2': '{n} h',
        'fmt.hoursFew': '{n} h',
        'fmt.min': '{n} min',
        'fmt.min1': '{n} min',
        'fmt.min2': '{n} min',
        'fmt.minFew': '{n} min',
        'fmt.hoursAndMin': '{hours} {minutes}',
        'fmt.mb': '{n} MB',
        'fmt.kb': '{n} KB',
        'fmt.b': '{n} B',
        'fmt.kwd': 'KWD',
        'fmt.when': '{day} · {range}',
        'fmt.dayTime': '{day} · {time}',

        // ── short weekday names (month grid + the offer week strip) ──
        'day.sun': 'Sun',
        'day.mon': 'Mon',
        'day.tue': 'Tue',
        'day.wed': 'Wed',
        'day.thu': 'Thu',
        'day.fri': 'Fri',
        'day.sat': 'Sat',

        // ── the page itself ──
        'app.title': 'Jam3ah — Instructor',
        'app.description': 'Your sessions, your earnings and your working hours.',
        'app.docTitle': '{name} — Jam3ah',
        'app.brandSub': 'Instructor',
        'app.foot': 'Jam3ah · Instructor portal',

        // ── boot + takeover screens ──
        'boot.loading': 'Loading your portal…',
        'gate.defaultTitle': 'Not available',
        'gate.staffTitle': 'This is a staff account',
        'gate.staffBody': 'This account is a staff account — use the admin panel.',
        'gate.openPanel': 'Open the admin panel',
        'gate.inactiveTitle': 'Account not active',
        'gate.loginDisabled': 'Your portal login has been turned off. Contact the office.',
        'gate.inactiveBody': 'Your instructor account is not active. Contact the office.',
        'gate.loadFailTitle': 'Could not load your portal',

        // ── header + tabs ──
        'nav.notifyTitle': 'Turn notifications on or off for this device',
        'nav.notify': 'Notifications',
        'tabs.sessions': 'My sessions',
        'tabs.messages': 'Messages',
        'tabs.earnings': 'My earnings',
        'tabs.hours': 'My working hours',

        // ── the language switch ──
        'lang.toEnglish': 'English',
        'lang.toArabic': 'العربية',
        'lang.switchTitle': 'Change the language of this portal',
        'lang.leaveUnsaved': 'You have changes that are not saved. Change the language anyway?',

        // ── My sessions ──
        'sess.offersLabel': 'Session offers',
        'sess.offersLead': 'A student asked for a class and it is being offered to you. Say how long it needs and pick the times you can teach — the student chooses one.',
        'sess.pinnedLabel': 'From your notification',
        'sess.pinnedDismiss': 'Dismiss',
        'sess.scopeAria': 'Which sessions to show',
        'sess.upcoming': 'Upcoming',
        'sess.past': 'Past',
        'sess.loading': 'Loading your sessions…',
        'sess.emptyUpcoming': 'No sessions booked yet. They will show up here as soon as the office books one for you.',
        'sess.emptyPast': 'No past sessions yet.',
        'sess.notFound': 'That session could not be found.',
        'sess.session': 'Session',
        'sess.withNames': 'With: {names}',
        // Run 71 F2 — the separator nameList() joins {names} with (never a call
        // site's own join): ", " in English — the shipped join, byte for byte.
        'sess.nameSep': ', ',
        'sess.more': '+{n} more',
        'sess.more1': '+{n} more',
        'sess.more2': '+{n} more',
        'sess.moreFew': '+{n} more',
        'sess.extraMin': '+{n} min extra',
        'sess.extraMin1': '+{n} min extra',
        'sess.extraMin2': '+{n} min extra',
        'sess.extraMinFew': '+{n} min extra',
        'sess.statusScheduled': 'Scheduled',
        'sess.statusCompleted': 'Completed',
        'sess.statusCancelled': 'Cancelled',
        'sess.pillDeclined': '❌ You declined — waiting for the office',
        'sess.pillAwaiting': '⏳ Awaiting your approval',
        // Run 51 (owner T1): a free trial class — the chip only (owner question O3,
        // default): no money statement, never whether the teacher is paid for it.
        'sess.trial': 'Trial class',
        'sess.askedFor': 'The student asked for:',
        'sess.focusReview': 'Review',
        'sess.focusLearning': 'Learning',
        'sess.focusRush': 'Rush course',
        'sess.focusProblems': 'Solving problems',
        'sess.awaitingDeclined': 'You declined this session. The office will give it to another teacher or cancel it — until they do it stays here.',
        'sess.yourReason': 'Your reason: {reason}',
        'sess.awaitingApprove': 'The office booked this for you. Approve it to confirm the class — the student is told only then.',
        'sess.join': 'Join',
        'sess.approve': '✅ Approve',
        'sess.approveAfterAll': '✅ Approve after all',
        'sess.decline': '❌ Decline',
        'sess.declineLabel': 'Reason (optional — the office sees it)',
        'sess.declinePlaceholder': 'e.g. I am not available at that time',
        'sess.declineConfirm': 'Decline this session',
        'sess.approvedToast': 'Session approved — the student is told now.',
        'sess.declinedToast': 'Session declined — the office will reassign or cancel it.',

        // ── month calendar ──
        'cal.title': 'Month calendar',
        'cal.prev': 'Previous month',
        'cal.next': 'Next month',
        'cal.today': 'Today',
        'cal.count_one': '{n} session this month. Tap one to see it.',
        'cal.count_other': '{n} sessions this month. Tap one to see it.',
        'cal.none': 'No sessions this month.',
        'cal.chipTitle': '{when} — {name}',

        // ── session offers (Run 20) ──
        'offer.preset60': '1 h',
        'offer.preset90': '1.5 h',
        'offer.preset120': '2 h',
        'offer.preset180': '3 h',
        'offer.levelPrimary': 'Primary',
        'offer.levelMiddle': 'Middle school',
        'offer.levelHigh': 'High school',
        'offer.levelUniversity': 'University',
        'offer.levelAdult': 'Adult',
        'offer.levelOther': 'Other level',
        // "<band> · <hours>" — the hours come from app.js as ONE isolated
        // left-to-right run, never as a literal inside this string (R1).
        'offer.bandLong': '{short} · {range}',
        'offer.bandShortMorning': 'morning',
        'offer.bandShortAfternoon': 'afternoon',
        'offer.bandShortEvening': 'evening',
        'offer.bandShortNight': 'night',
        'offer.bandJoin': ' or ',
        'offer.bandFallback': 'preferred',
        'offer.langEn': 'English',
        'offer.langAr': 'Arabic',
        'offer.timesSent': 'Times sent',
        'offer.expired': 'Expired',
        'offer.withdrawn': 'Withdrawn',
        'offer.youDeclined': 'You declined',
        'offer.subjectFallback': 'Session',
        'offer.for': 'For {name}',
        'offer.aStudent': 'a student',
        'offer.needsLabel': 'What the student needs',
        'offer.taughtIn': 'Taught in {lang}',
        'offer.materialsLabel': 'Materials the student sent',
        'offer.noFiles': 'No files were sent with this request.',
        'offer.purgedBackup': 'not included in the backup this was restored from — ask the student to re-send',
        'offer.purged90': 'deleted (90-day retention)',
        'offer.kindPdf': 'PDF',
        'offer.kindPhoto': 'Photo',
        'offer.kindWord': 'Word',
        'offer.kindPowerpoint': 'PowerPoint',
        'offer.kindFile': 'File',
        'offer.fileFallback': 'file',
        'offer.prefsLabel': 'When the student prefers',
        'offer.noPrefs': 'No preference given — any time you are free works.',
        // ⚠ Run 31 / amendment A16 — THE SENTENCE ABOVE BECAME UNTRUE FOR HALF
        // THE REQUESTS. When a student asks Jam3ah to choose the teacher, the
        // app no longer asks him WHEN he prefers at all (he picks a time once a
        // teacher is settled), so `offer.noPrefs` reads as "the student didn't
        // tell us" when the truth is "we stopped asking" — and a teacher who
        // believes the student was asked and shrugged reads the request wrong.
        // Rendered instead of offer.noPrefs when the request's mode is 'ai';
        // a 'direct' request (he named this teacher himself) still has the
        // preferred-times step and keeps the shipped line, byte for byte.
        'offer.noPrefsAi': 'We no longer ask students when they prefer — any time you are free works.',
        'offer.around': 'around {time}',
        'offer.step1': '1 · How long will the class need?',
        'offer.custom': 'Custom…',
        'offer.customChange': '{dur} · change',
        'offer.aiHint': 'The AI\'s own guess from the materials: about {dur}. Pick what you think is right.',
        'offer.customLabel': 'Minutes ({min} to {max}, in steps of {step})',
        'offer.customPlaceholder': 'e.g. 150',
        'offer.customApply': 'Use this',
        // Run 23 (owner ruling O-B) — the step-2 LABEL is now chosen at
        // render time. `offer.step2` below is the shipped string, used
        // byte-identically whenever he narrows to specific times; the
        // whole-calendar answer (the DEFAULT) gets its own label instead,
        // so nothing about the picking flow's wording moved.
        'offer.step2Any': '2 · When can you teach it?',
        'offer.modeAny': 'Any time in my working hours',
        'offer.modePick': 'Only these times',
        'offer.anyHint': 'The student picks any free time inside your working hours. Nothing is booked until he does.',
        'offer.anyNeedsHours': 'Set your working hours first, or pick the times yourself.',
        'offer.anySetHours': 'Set my working hours',
        'offer.submitAny': 'Open my working hours',
        'offer.step2': '2 · Pick 1 to {max} start times',
        'offer.counter': '{n} of {max} picked',
        'offer.step2Hint': 'Only times you are free, at least 2 hours from now. The student picks one of them.',
        'offer.chooseDurationFirst': 'Choose how long the class needs first — your free times depend on it.',
        'offer.findingTimes': 'Finding your free times…',
        'offer.retry': 'Try again',
        'offer.noFreeAtLength': 'You have no free time at this length in the next two weeks. Try a shorter class, or free some time under My availability.',
        'offer.noneOfThese': 'None of these — propose other times',
        'offer.pickFromWeek': 'Pick from your week',
        'offer.dayNoFreeBusy': 'No free time this day — you are busy or already booked.',
        'offer.nothingInBandMore': 'Nothing free in the {band} slot — but other times that day are:',
        'offer.nothingInBand': 'Nothing free in the {band} slot.',
        'offer.hideOther': 'Hide the other {n} times',
        'offer.otherTimes': 'Other times that day ({n})',
        'offer.studentsChoice': 'student\'s choice',
        'offer.studentsChoiceBand': 'student\'s choice · {band}',
        'offer.thisWeek': 'This week',
        'offer.nextWeek': 'Next week',
        'offer.freeCount': '{n} free',
        'offer.noneShort': 'none',
        'offer.dayNoFree': 'No free time this day.',
        'offer.tapDay': 'Tap a day to see your free times.',
        'offer.yourTimes': 'Your times',
        'offer.removeTime': 'Remove this time',
        'offer.noteLabel': 'Note for the office (optional)',
        'offer.notePlaceholder': 'e.g. I will bring extra exercises',
        'offer.submit': 'Offer these times',
        'offer.sending': 'Sending…',
        'offer.declineBtn': 'Decline',
        'offer.declineLabel': 'Reason (optional — the office sees it)',
        'offer.declinePlaceholder': 'e.g. Not my subject at this level',
        'offer.declineBack': 'Back',
        'offer.declineConfirm': 'Decline this offer',
        'offer.errDuration': 'Choose how long the class needs first.',
        'offer.errLead': 'One of your times is now less than 2 hours away and was removed — pick another.',
        'offer.errPickOne': 'Pick at least one start time.',
        'offer.errMax': 'You can offer at most {max} times — remove one to add another.',
        'offer.errSlotLead': 'That time is now less than 2 hours away — pick a later one.',
        'offer.errMinutes': 'Enter the minutes first.',
        'offer.sentToast': 'Sent — the student will pick one of your times.',
        'offer.declinedToast': 'Declined — the office will offer it to someone else.',
        'offer.timeUp': 'Time is up',
        // The duration is a rendered fmt.* unit handed in whole, so the counted
        // noun agrees with its own number and this sentence never has to.
        'offer.answerWithin': 'Answer within {dur}',
        'offer.notFound': 'That offer could not be found.',
        'offer.waitingCount': '{n} waiting for your answer',
        'offer.yourAnswer': 'Your answer',
        'offer.answerDur': 'A {dur} class. ',
        'offer.answerAllHours': 'You opened your working hours — the student picks any free time inside them.',
        'offer.answerTimes': 'You offered {n} times:',
        'offer.answerTimes1': 'You offered 1 time:',
        'offer.answerTimes2': 'You offered {n} times:',
        'offer.answerTimesFew': 'You offered {n} times:',
        'offer.yourNote': 'Your note: {note}',
        'offer.waitingStudent': '⏳ Waiting for the student to pick a time. Once they do, the session appears under Upcoming.',
        'offer.lineExpired': 'This offer expired — the answer window passed. The office will decide what happens next.',
        'offer.lineWithdrawn': 'The office withdrew this offer — they are handling it differently.',
        'offer.lineDeclined': 'You declined this offer.',
        'offer.lineDeclinedReason': 'You declined this offer. Your reason: {note}',
        // ── Run 73 — a request asked of several teachers at once, on the same card ──
        // The owner's wording (b3): a teacher who was not chosen reads that the
        // student cancelled — never another teacher, a count or a "round".
        'offer.statusCancelled': 'Cancelled',
        'offer.cancelledLine': 'The student cancelled this request.',
        'offer.answerSoon': 'Please answer as soon as you can.',

        // ── Run 31 — the student already chose (LANE 1, offer.pick_mode 'confirm') ──
        // He picked this teacher from a shortlist AND picked a start inside the
        // teacher's own published working hours, so the whole answer is one
        // button. The duration-and-times form is not shown at all in this mode —
        // the server refuses it too (ERR_PICK_ALREADY_CHOSEN), so an old build
        // cannot overwrite a time the student has already been shown.
        'offer.studentPicked': 'The student asked for this time',
        'offer.confirmPick': 'Confirm this class',
        // ⚠ {dur} arrives ALREADY RENDERED by fmtDur — which itself goes through
        // the fmt.min / fmt.hours count families and returns a bidi-isolated
        // string. So this key carries no number of its own, joins no count
        // family, and needs no EXEMPT line: `dur` is classified NON_NUMERIC in
        // student-app/tests/portal-i18n-counts.test.js exactly like its eleven
        // shipped siblings (offer.customChange, offer.aiHint, offer.answerDur…).
        // Run 23's A8 rule holds: that guard file takes ZERO edits this run.
        'offer.pickLength': '{dur} class',

        // ── Run 37 — the class-length check (owner decisions B1–B8) ──
        // After every class the teacher is asked how long it really was: the
        // push at class end lands on /instructor?lencheck=<id>, and a sheet
        // opens on his next visit while any class is still unanswered. He
        // answers once (as booked / shorter / longer + the minutes); the
        // server compares it with Google Meet attendance and the office
        // decides the rest. A length is HOURS, never money — no rate and no
        // amount may ever join these keys.
        // ⚠ PLACEHOLDER NAMES (reviewer amendment A8, binding). {booked},
        // {recorded} and {dur} each carry a duration ALREADY RENDERED through
        // the fmt.min count family (app.js fmtMin), so the Arabic noun agrees
        // with its number before it arrives here and none of these keys joins
        // a family. They are classified NON_NUMERIC in
        // student-app/tests/portal-i18n-counts.test.js for exactly that
        // reason; `{minutes}`, `{mins}` and `{n}` are NUMERIC there and must
        // never appear in a len.* key. The literal 15/480 in len.errRange are
        // bare bounds the guard does not scan (the offer.customLabel
        // precedent) — and the Arabic value ends on them with NO trailing
        // punctuation, because "480)." wraps to a line beginning ".(480" (the
        // .Safari trap; the allow-list for it is empty).
        'len.sheetTitle': 'How long was the class?',
        'len.ask': 'Class with {name} — {when}, booked for {booked}. How long did it actually take?',
        'len.sameAsBooked': 'As booked ({booked})',
        'len.shorter': 'Shorter',
        'len.longer': 'Longer',
        'len.minutesLabel': 'Actual length in minutes',
        'len.send': 'Send',
        'len.later': 'Later',
        'len.sentToast': 'Thanks — the length is recorded.',
        'len.cardAsk': '⏱ Tell us how long this class was',
        'len.cardAnswered': 'You answered: {dur}',
        'len.cardDone': 'Recorded length: {recorded}',
        'len.errRange': 'Enter the minutes (15 to 480).',

        // ── Run 56 — Join, Copy link and the meeting-terms sheet (meet.*) ──
        // Owner D1–D6 (2026-10-27): the teacher accepts HIS terms before every
        // Google Meet join, and entry opens N minutes before the start (server
        // time). The Join button itself reuses sess.join (plan §13); the
        // terms-language switch reuses lang.toArabic / lang.toEnglish (each
        // language named in itself, the portal's own language-switch rule).
        // ⚠ TWO COUNT FAMILIES, both reviewer amendment R7 (full per-family
        // sentences — never one "بـ{n}" template):
        //   · meet.entryRule — "{n} minutes before". n = 0 is NOT the family's
        //     base (countKey sends 0 to the 11+ wording): app.js answers 0 with
        //     meet.entryRuleZero before it ever picks a family member.
        //   · meet.days — the countdown's day word, R7 binding: 1 → يوم واحد and
        //     2 → يومان with NO numeral (R7 names the nominative يومان, so this
        //     key deliberately departs from the header's ـين dual for hours and
        //     minutes), 3–10 → {n} أيام, 11+ → {n} يوماً.
        //   · meet.daysAfter (Run 56 F1) — the SAME day word inside a sentence,
        //     after the preposition بعد ("Entry opens in …"): the dual is then
        //     genitive, 2 → يومين (the gate page's dayWordAr(d, afterBaad) and
        //     the app's meet.daysAfter). The standalone countdown keeps meet.days.
        // All three are listed in student-app/tests/portal-i18n-counts.test.js's
        // family list and routed through countKey() in app.js; none has an
        // EXEMPT line. {countdown} and the composite's {dur} / {time} arrive
        // ALREADY RENDERED (app.js fmtCountdownParts), and {version} is the
        // terms' version LABEL — all classified NON_NUMERIC there.
        'meet.copy': 'Copy link',
        'meet.copied': 'Link copied — it opens your class terms first.',
        'meet.copyFail': 'Could not copy the link.',
        'meet.title': 'Teacher terms',
        'meet.lead': 'Read the terms and accept them to enter the class.',
        'meet.close': 'Close',
        'meet.startsIn': 'The class starts in',
        'meet.live': 'The class has started',
        'meet.days': '{n} days',
        'meet.days1': '1 day',
        'meet.days2': '{n} days',
        'meet.daysFew': '{n} days',
        'meet.daysAfter': '{n} days',
        'meet.daysAfter1': '1 day',
        'meet.daysAfter2': '{n} days',
        'meet.daysAfterFew': '{n} days',
        'meet.clockDays': '{dur} · {time}',
        'meet.entryRule': 'You can enter from {n} minutes before the start.',
        'meet.entryRule1': 'You can enter from 1 minute before the start.',
        'meet.entryRule2': 'You can enter from {n} minutes before the start.',
        'meet.entryRuleFew': 'You can enter from {n} minutes before the start.',
        'meet.entryRuleZero': 'You can enter when the class starts.',
        'meet.version': 'Version {version}',
        'meet.accept': 'Accept and join',
        'meet.opensIn': 'Entry opens in {countdown}',
        'meet.canEnter': 'Entry is open — accept the terms to join the class.',
        'meet.stuck': 'Entry has not opened yet. Close this and open it again in a moment.',
        'meet.accepted': 'Accepted. Press the button below to join the class.',
        'meet.openMeet': 'Open Google Meet',
        'meet.ended': 'This class has ended.',
        'meet.cancelled': 'This class was cancelled.',
        'meet.noLink': 'The class link is not ready yet. Try again closer to the class, or message the office.',
        'meet.awaiting': 'Approve this class first, from its card in your sessions list.',
        'meet.termsChanged': 'The terms were just updated — please read them again.',
        'meet.loadFail': 'Could not load the class terms.',
        'meet.rateLimited': 'Too many attempts. Wait a minute, then try again.',
        'meet.crossSite': 'The class could not be opened from here. Reload the portal and try again.',
        // Run 58 (bbb-contract §5.2/§5.3) — a class in Jam3ah's own classroom
        // (payload `room: 'bbb'`). HIS Accept is what opens the room on the
        // classroom server; when that server does not answer he reads
        // meet.roomDown while the sheet keeps trying — by re-sending HIS ACCEPT
        // on a back-off (retry_ms, doubling, at most a minute apart; F1 LOW-1),
        // because a teacher's GET never reads the box and so could never say the
        // server is back. meet.enterClass is the provider-neutral twin
        // of meet.openMeet, which a legacy Google Meet class keeps byte for byte
        // (amendment A1). He never reads waiting_teacher: that state is a
        // STUDENT's (meetgate.decide), so the portal carries no sentence for it.
        'meet.enterClass': 'Enter the class',
        'meet.roomDown': 'The classroom can\'t be reached right now. We\'re trying again automatically.',

        // ── Messages ──
        'msg.lead': 'Messages from the office and from your students. You see students\' names only — booking and contact details stay with the office.',
        // ══ THE DISCLOSURE — a MANAGED teacher only (Run 24 fix round, OBS-A) ══
        // D-F4a lets a team manager READ his teachers' conversations with
        // students. Amendment A15 mitigated the student's side of that with a
        // notice in the PANEL's Inbox composer — which, driven live, does not
        // exist: a student↔teacher thread is read-only oversight there and has
        // no composer at all. So the risk A15 named is absent, and its flip side
        // was disclosed to NOBODY: neither the teacher nor the student was told
        // anywhere that a third person reads that conversation. This is the
        // teacher's half of that silence, and the only half this run can close.
        //
        // The capability is the owner's and is not in question — only the
        // silence was. Rendered by applyManaged() in public/instructor/app.js,
        // under the Messages tab's own lead, for a managed teacher ONLY.
        // It interpolates {manager} — already classified NON_NUMERIC in
        // student-app/tests/portal-i18n-counts.test.js — and carries no number,
        // so it joins no count family. It says READ, not "may see": a softer
        // verb would be a smaller disclosure than the truth.
        'msg.managerReads': 'Your team manager, {manager}, can read your conversations with students.',
        'msg.loading': 'Loading your messages…',
        'msg.back': 'Back',
        'msg.backAria': 'Back to all messages',
        'msg.recording': 'Recording…',
        'msg.stop': 'Stop',
        'msg.attachTitle': 'Attach a photo or file',
        'msg.micTitle': 'Record a voice message',
        'msg.placeholder': 'Write a message…',
        'msg.placeholderOffice': 'Write to the office…',
        'msg.send': 'Send',
        'msg.removeFile': 'Remove the file',
        'msg.discardRecording': 'Discard the recording',
        'msg.office': 'Jam3ah Office',
        'msg.officePill': 'Office',
        'msg.officeTeam': 'The office team',
        'msg.officePreview': 'Messages from the office — sessions to approve land here.',
        'msg.noMessagesYet': 'No messages yet',
        'msg.empty': 'No student messages yet. When one of your students writes to you from the app, the conversation appears here.',
        'msg.loadFail': 'Could not load your messages.',
        'msg.threadNotFound': 'That conversation could not be found.',
        'msg.noMessages': 'No messages yet.',
        'msg.emptyMessage': '(empty message)',
        'msg.you': 'You',
        'msg.photoFallback': 'photo',
        'msg.heicHint': 'HEIC photo — download to view',
        'msg.voiceMessage': 'Voice message',
        'msg.tooBig': 'The file is over 10 MB — send a smaller one.',
        'msg.needContent': 'Type a message, attach a file, or record a voice note.',
        'msg.meta': '{who} · {day} {time}',

        // ── mention cards inside the office thread ──
        'ref.session': 'Session',
        'ref.appRequest': 'App request',
        'ref.payment': 'Payment',
        'ref.goneSession': 'session',
        'ref.goneRequest': 'request',
        'ref.gonePayment': 'payment link',
        'ref.goneItem': 'item',
        'ref.unavailable': '📌 {label} — this {word} is no longer available.',
        'ref.kindNew': 'New session',
        'ref.kindReschedule': 'Reschedule',
        'ref.kindCancel': 'Cancel',
        'ref.approvedScheduled': '✅ Approved · scheduled',
        'ref.completed': '✅ Completed',
        'ref.declinedCancelled': '❌ Declined / cancelled',
        'reqStatus.pending': 'pending',
        'reqStatus.awaiting': 'awaiting',
        'reqStatus.booked': 'booked',
        'reqStatus.done': 'done',
        'reqStatus.handled': 'handled',
        'reqStatus.cancelled': 'cancelled',
        'reqStatus.declined': 'declined',

        // ── My earnings ──
        'earn.loading': 'Loading your earnings…',
        'earn.rateNotice': 'Your hourly rate is not set yet — ask the office. Until it is set we cannot work out what you have earned.',
        'earn.total': 'Total earned',
        'earn.paid': 'Already transferred',
        'earn.pending': 'Still pending',
        'earn.pendingByMonth': 'Still pending, by month',
        'earn.transfers': 'Transfers you received',
        'earn.commission': ' The office keeps {pct}, so the amounts above are what is left after that.',
        'earn.rateTiers': 'Your rate depends on the class size: 1 student {r1} KWD · 2 students {r2} · 3 {r3} · 4 {r4} · 5+ {r5}, per hour.',
        'earn.rate': 'Your rate: {rate} per hour.',
        'earn.rateAmount': '{kwd} KWD',
        // ── Run 48 (plan §11) · dated teacher rates (owner decision O8) ──
        // Shown under his rate only while a pending month predates the change
        // (app.js rateChangedText) — otherwise it is noise. {date} is fmtDay()'s
        // output, which isolates itself (Run 22 A1) and is NON_NUMERIC in
        // student-app/tests/portal-i18n-counts.test.js: no guard edit, no EXEMPT.
        // The manager console reads the same key for HIS rate (he is the payee).
        'earn.rateChanged': 'Your rate changed on {date}. Classes that started before then are paid at your previous rate.',
        // Run 48 (O8) — the notice for a teacher (or a manager) whose rate was REMOVED but
        // whose earlier months are still priced at the old terms: the server then sends a
        // real pending figure, and the shipped `earn.rateNotice` ("we cannot work out what
        // you have earned") would sit, false, right above it. Shown ONLY in that state
        // (needs_rate with a figure); every other teacher reads the shipped notice
        // unchanged. Worded without "you taught", so it is true for a manager too (D-C1).
        // No placeholder — no count family, no guard edit.
        'earn.rateNoticeSome': 'You have no hourly rate at the moment — ask the office. The figures below count only the classes from while you had one; the rest are counted once it is set.',

        // ── Run 28 · his rate per package (owner decision B14) ──
        // The owner chose to show teachers their own bundle rates rather than
        // keep this panel-only, reversing the plan's recommendation — so these
        // six strings went to his Arabic copy gate with the rest of the run.
        //
        // ⚠ NOT ONE OF THEM CARRIES A PLACEHOLDER (amendment A5, binding). The
        // naive wording ("your Bronze rate is {rate} per hour") needs `rate` or
        // `kwd`, both of which are in the guard's NUMERIC set, and the three
        // shipped rate strings above are all EXEMPT — so it would have wanted a
        // fourth exemption, which B14 and Run 23's anti-loosening rule forbid.
        // Instead the bundle NAME and the AMOUNT are two cells of a table
        // (app.js renderBundleRates), the amount rendered through the already
        // exempt `earn.rateAmount`, and the sentences around them carry no
        // number at all. Net effect on
        // student-app/tests/portal-i18n-counts.test.js: ZERO EDITS. Keep it
        // that way — a number added to any of these six needs a count family.
        //
        // `earn.bundleRatesFlat` is shown ONLY to a teacher whose NORMAL rate is
        // per-group-size (Run 12), because he is the one person for whom a
        // single number per package looks like a missing column. B13/A7: a
        // normal rate may vary by group size; a bundle rate never does.
        'earn.bundleRatesTitle': 'Your rate per package',
        'earn.bundleRatesHint': 'Some students pay with a package of hours bought in advance. An hour taken from a package is paid at the rate below instead of your usual rate; every other hour is paid at your usual rate.',
        'earn.bundleRatesFlat': 'A package rate is the same whatever the class size.',
        'earn.thBundle': 'Package',
        'earn.thRatePerHour': 'Rate per hour',

        'earn.activity': 'You have taught {hours} across {n} completed sessions.',
        'earn.activity1': 'You have taught {hours} across {n} completed session.',
        'earn.activity2': 'You have taught {hours} across {n} completed sessions.',
        'earn.activityFew': 'You have taught {hours} across {n} completed sessions.',
        'earn.noSessions': 'No completed sessions yet.',
        'earn.thMonth': 'Month',
        'earn.thHours': 'Hours',
        'earn.thAmount': 'Amount',
        'earn.thRecorded': 'Recorded',
        'earn.thNote': 'Note',
        'earn.nothingPending': 'Nothing is pending right now.',
        // Run 47 (plan §2.6, §11, amendment A15) — the footnote under the
        // pending table, shown ONLY when a month's figure includes a pay
        // adjustment from the office; that month's amount carries the `*`. No
        // number and no placeholder (so no count family and no guard edit), and
        // the marker is appended by app.js OUTSIDE the isolated figure.
        // The manager console reads the same key from this file.
        'earn.adjusted': '* Includes a pay adjustment from the office.',
        'earn.noTransfers': 'No transfers have been recorded yet.',

        // ══ The ONE money-adjacent sentence a MANAGED TEACHER may ever read ══
        // Amendment A12 / owner ruling O-D. A teacher on a manager's team has no
        // Earnings tab at all (D-D3/D-F3), and the owner ruled that something
        // must stand in its place so a missing tab does not read as a broken
        // app. Rendered by public/instructor/app.js's applyManaged().
        //
        // BINDING, and no clause of it may be relaxed:
        //   · it interpolates {manager} — the manager's NAME — and NOTHING else;
        //   · it carries NO figure, NO rate, NO month and NO link to any money
        //     surface, so D-D3 cannot erode one sentence at a time;
        //   · it is A12's single permitted hit in §5.4's
        //     `hourly_rate_kwd|rate_tiers|commission_10|amount_kwd|KWD` grep
        //     gate. As worded it matches NONE of those five tokens, so the gate
        //     stays at ZERO hits rather than at one — do not reword it into one.
        //   · NO bdi()/iso() at the call site: interp() already isolates every
        //     value it substitutes on the Arabic path, and pre-wrapping the name
        //     would isolate it twice.
        // The register matches routes/instructor.js's adjacent 403 on purpose,
        // so the teacher reads one voice rather than two.
        'earn.managed': 'You are part of {manager}’s team. Your pay is settled with him.',

        // ── My working hours (Run 23 — the model flipped, owner decision B1) ──
        // He declares the hours he NORMALLY WORKS, repeating every week, with
        // date overrides for one-offs. The 40 `avail.*` keys of the week-by-week
        // "busy times" model retired with it.
        'hours.lead': 'Tell us the hours you <strong>normally work</strong>. The office and your students can book you inside them — and you can change a single day below.',
        // Run 68 (plan §2.5, D8): the hours he types are read in Kuwait time by
        // the server (availability.js) — said where he types them.
        'hours.kuwaitTime': 'All times here are Kuwait time.',
        'hours.loading': 'Loading…',
        'hours.bannerUnset': 'You have not set your working hours yet. Until you do, we cannot tell the office or your students when you are free.',
        'hours.bannerAction': 'Set them now',
        'hours.savedAt': 'Last saved {date}',
        'hours.noFixed': 'You saved without setting any hours, so you are down as having no fixed working hours. The office will ask you before booking.',

        'hours.weeklyTitle': 'The hours you normally work',
        'hours.weeklyHint': 'The same hours every week. Add a range to a day, or leave a day empty if you never work then.',
        'hours.dayOff': 'Not working',
        'hours.addWindow': '+ Add hours',
        'hours.from': 'From',
        'hours.to': 'To',
        'hours.addConfirm': 'Add',
        'hours.removeWindow': 'Remove these hours',
        'hours.copyToAll': 'Copy {day} to every day',
        'hours.copiedToast': 'Copied {day} to every day.',
        'hours.dayFull': 'This day already has as many ranges as we allow.',
        'hours.errTimes': 'Each range needs a start time and a later end time.',
        'hours.errOverlap': 'Those times overlap on the same day.',

        'hours.bufferTitle': 'Gap between classes',
        'hours.bufferHint': 'We will not book you a class that starts inside this gap after another one.',
        'hours.bufferNone': 'None',

        'hours.save': 'Save my hours',
        'hours.notSaved': 'Not saved yet',
        'hours.savedToast': 'Saved. Thank you!',
        'hours.emptyConfirm': 'You have not set any hours. Save this as “I have no fixed working hours”?',

        'hours.ovTitle': 'Change a single day',
        'hours.ovLead': 'A day off, or different hours — for that date only. It replaces your usual hours for that day.',
        'hours.ovWindow': 'You can change any day up to {date}.',
        'hours.ovNone': 'You have not changed any day.',
        'hours.ovAdd': '+ Change a day',
        'hours.ovDate': 'Date',
        'hours.ovKindOff': 'Day off',
        'hours.ovKindCustom': 'Different hours',
        'hours.ovNote': 'Note (optional)',
        'hours.ovNotePh': 'e.g. Travelling',
        'hours.ovRowOff': '{date} — day off',
        'hours.ovRowCustom': '{date} · {range}',
        'hours.ovRemove': 'Remove this day change',
        'hours.ovAddedToast': 'Added.',
        'hours.ovRemovedToast': 'Removed.',
        'hours.errDate': 'Pick a date.',

        // ── notifications (Web Push / PWA) ──
        'notif.na': 'Notifications: n/a',
        'notif.addHome': 'Add to Home Screen',
        'notif.blocked': 'Notifications: blocked',
        'notif.on': 'Notifications: ON',
        'notif.off': 'Notifications: OFF',
        'notif.iosHelp': 'To get reminders on your iPhone:\n\n1. Open this page in Safari\n2. Tap the Share button\n3. Tap "Add to Home Screen"\n4. Open Jam3ah from the new icon\n5. Tap "Notifications" there to turn them on\n\n(Needs iOS 16.4 or newer.)',
        'notif.noBrowser': 'This browser cannot show notifications.',
        'notif.notReady': 'Notifications are not ready yet — reload the page and try again.',
        'notif.turnOff': 'Turn OFF notifications on this device?',
        'notif.notAllowed': 'Notifications were not allowed. You can turn them on for this app in your settings.',
        'notif.notConfigured': 'Notifications are not set up on the server yet. Please tell the office.',
        'notif.testPrompt': 'Notifications are ON for this device. Send a test one now?',
        'notif.failed': 'Could not turn notifications on: {err}',
        'notif.unknownError': 'unknown error',

        // ── Run 55 — the Android app (the 📲 chip + its card) ──
        // Owner's ask, verbatim (2026-10-20): "okay for the downlado apk , i
        // want also the teacher/teacher manger to also download it". Shared by
        // the portal AND the console (apk.* carries no mgr.* twin: every
        // sentence is literally the same on both surfaces). The Download button
        // renders on an Android browser only (plan D5); elsewhere apk.openOnAndroid
        // stands in its place. "Sending…" reuses offer.sending.
        // ⚠ apk.testSent is a COUNT FAMILY (mechanism (a)): "{n} phones" governs
        // the noun, so the Arabic needs the 1 / 2 (dual) / 3–10 / 11+ wordings;
        // the English splits on its own one/other axis and nothing finer, which
        // is what portal-i18n-counts.test.js pins. 0 never reaches the family —
        // apk.testNone answers that case.
        'apk.chip': 'Android app',
        'apk.chipTitle': 'Get the Jam3ah app for Android',
        'apk.title': 'Jam3ah app for Android',
        'apk.lead': 'This page and its notifications, as an app on your phone — installed without Google Play.',
        'apk.version': 'Version {version} · {size} · {date}',
        'apk.download': '⬇ Download the Android app (.apk)',
        'apk.openOnAndroid': 'To install it, open this page on your Android phone, in Chrome, and press Download there.',
        'apk.step1': 'Press Download. When it finishes, open the file.',
        'apk.step2': 'Android asks to allow installing apps from Chrome: open Settings, turn on “Allow from this source”, then go back.',
        'apk.step3': 'Press Install, open Jam3ah and sign in with your username and password.',
        'apk.step4': 'To update later, come back here and install the newer version over the old one — you stay signed in.',
        'apk.note': 'This copy is installed outside Google Play, so it does not update by itself. If you later install the app from Google Play, uninstall this copy first.',
        'apk.none': 'No Android app has been uploaded yet — ask the office.',
        'apk.loadFail': 'Could not load the app details.',
        'apk.test': 'Send a test notification to the app on my phone',
        'apk.testNone': 'No phone has signed in to the Jam3ah app with your account yet.',
        'apk.testSent': 'Sent to {n} phones.',
        'apk.testSent1': 'Sent to 1 phone.',
        'apk.testSent2': 'Sent to {n} phones.',
        'apk.testSentFew': 'Sent to {n} phones.',
        'apk.testHint': 'If nothing arrives within a minute, notifications are not set up on that phone.',

        // ── Run 65 — staff meetings (the card on My sessions and on To do) ──
        // Shared by the portal AND the console, like apk.* above: the card is ONE
        // renderer (/instructor/meetings.js) and every sentence is literally the
        // same on both surfaces, so there is no mgr.* twin. Rules:
        //   · NO NUMBER in any value and no numeric placeholder — the only
        //     placeholders are {name} / {names} / {time}, which carry a name, a
        //     list of names and a formatted clock. So nothing here joins a count
        //     family and portal-i18n-counts.test.js needs no edit (no EXEMPT line).
        //     The "15" / "60" of the server's English refusals are NOT copied in.
        //   · {names} arrives already joined by mtg.nameSep and isolated by the
        //     renderer's formatter (one isolate per name inside one list
        //     isolate) — never a list built by a call site.
        //   · The recording links are bare digits ("1 · 2") rendered outside the
        //     dictionary, so no key carries a part number.
        'mtg.heading': 'Staff meetings',
        'mtg.by': 'Invited by {name}',
        'mtg.with': 'With {names}',
        'mtg.nameSep': ', ',
        'mtg.join': 'Join the meeting',
        'mtg.joining': 'Joining…',
        'mtg.open': 'Open the meeting ↗',
        'mtg.opensAt': 'Entry opens at {time}',
        'mtg.live': 'In progress',
        'mtg.ended': 'Ended',
        'mtg.cancelled': 'Cancelled',
        'mtg.missed': 'Did not take place',
        'mtg.recorded': 'This meeting is recorded.',
        'mtg.notRecorded': 'This meeting is not recorded.',
        'mtg.recording': 'Recording',
        'mtg.watch': 'Watch the recording ↗',
        'mtg.preparing': 'The recording is being prepared.',
        'mtg.notKept': 'No recording was kept.',
        'mtg.linkWarn': 'Anyone with this link can watch the recording — share it only on purpose.',
        'mtg.notes': 'Notes',
        'mtg.err.cancelled': 'This meeting was cancelled.',
        'mtg.err.tooEarly': 'The meeting room is not open yet.',
        'mtg.err.ended': 'This meeting is over.',
        'mtg.err.roomDown': 'The meeting room can\'t be reached right now. Try again in a moment.',
        'mtg.err.crossSite': 'The meeting could not be opened from here. Reload and try again.',
        'mtg.err.rateLimited': 'Too many attempts. Wait a minute, then try again.',
        'mtg.err.generic': 'Could not open the meeting.',

        // ── Run 66 — screen sharing needs a computer (plan §4.6) ──
        // Shown on the join sheet of a classroom class and above the staff-
        // meetings cards, only where the classroom will draw NO screen-share
        // button (a phone or a tablet — BigBlueButton's own rule; meetings.js
        // shareScreenOk). The gate page (public/form/meet.js) says the same two
        // sentences. No placeholder, no number, no brand.
        'share.needsComputer': 'Screen sharing works only from a computer. To share your screen, join from Chrome, Edge, Firefox or Safari on a laptop or desktop.',

        // ── the shared sign-in page, portal door only (admin-login.html) ──
        'login.title': 'Jam3ah – Sign in',
        'login.heading': 'Sign in',
        'login.subtitle': 'Jam3ah instructors',
        'login.username': 'Username',
        'login.password': 'Password',
        'login.submit': 'Sign In',
        'login.invalid': 'Invalid username or password',
        'login.connection': 'Connection error',
        'login.disabled': 'Your portal login has been turned off. Contact the office.',

        // ══════════════ Run 24 — the MANAGER console (mgr.*) ══════════════
        //
        // The console at /manager is the THIRD principal's surface (owner
        // decisions D-C…D-F). Plan §7.2 forbids a FIFTH string store, so it
        // reuses THIS file under the `mgr.*` namespace and reuses the portal's
        // own keys wherever the sentence is literally the same — common.*,
        // fmt.*, day.*, cal.*, lang.*, notif.*, sess.upcoming/past,
        // sess.statusScheduled/Completed/Cancelled and the whole earn.* block.
        // Everything below is a sentence the console needed that the portal
        // does not have. Three rules, all inherited unchanged:
        //   · assertParity() — every key here exists in BOTH dictionaries.
        //   · Bidi isolation is the FORMATTER's job (A1); the console's app.js
        //     calls the same fmt* shapes and never builds a number inline.
        //   · A number that governs a noun takes the <key>/1/2/Few family.
        //     The console adds NO new family: it reuses fmt.hours / fmt.min /
        //     sess.more, and the two sentences that carry a bare tally put the
        //     number where it governs nothing (the cal.count_other shape) and
        //     are listed with their reason in
        //     student-app/tests/portal-i18n-counts.test.js's EXEMPT.
        // BRAND (owner ruling): `Jam3ah`, in Latin, inside Arabic sentences
        // too; its Arabic transliteration is never written (the word is spelled
        // out once in the decisions file and deliberately not repeated here, so
        // a brand grep over this file stays at its one legitimate hit —
        // `day.fri`, which is Friday). A Latin run at the very END of an Arabic
        // clause can drag the following period to the wrong edge, so no Arabic
        // string below ends "… Jam3ah." — the brand always has Arabic after it.
        'mgr.app.title': 'Jam3ah — Team manager',
        'mgr.app.description': 'Your team, their classes and your earnings.',
        'mgr.app.brandSub': 'Team manager',
        'mgr.app.foot': 'Jam3ah · Team manager console',
        'mgr.boot.loading': 'Loading your console…',

        'mgr.gate.notManagerTitle': 'This is not a manager account',
        'mgr.gate.notManagerBody': 'This account is not a team manager account.',
        'mgr.gate.openHome': 'Go to your own page',
        'mgr.gate.disabledTitle': 'Account not active',
        'mgr.gate.disabledBody': 'Your manager account is not active. Contact the office.',
        'mgr.gate.loginDisabled': 'Your manager login has been turned off. Contact the office.',
        'mgr.gate.loadFailTitle': 'Could not load your console',

        'mgr.tabs.todo': 'To do',
        'mgr.tabs.team': 'My team',
        'mgr.tabs.sessions': 'Classes',
        'mgr.tabs.chats': 'Conversations',
        'mgr.tabs.earnings': 'My earnings',

        // ── To do ──
        'mgr.todo.lead': 'Classes waiting for your answer. Say who will teach them, or decline.',
        'mgr.todo.loading': 'Loading your tasks…',
        'mgr.todo.empty': 'Nothing is waiting for your answer right now.',
        // ⚠ A card here can VANISH with no notification: an offer the office
        // withdraws, or one whose time runs out, simply stops being outstanding
        // and §10's six manager events cover neither. So the empty state has to
        // say that items come and go on their own, or he will assume he missed
        // something and stop trusting the tab.
        'mgr.todo.emptyHint': 'Anything that needs your answer appears here on its own — and goes again once it is answered, withdrawn by the office, or its time runs out.',
        'mgr.todo.labelOffer': 'A new class',
        'mgr.todo.labelApproval': 'A class the office booked',
        'mgr.todo.labelSwap': 'A teacher change you asked for',
        'mgr.todo.whenTeacherPicks': 'Your teacher will pick the time himself.',
        // ── Run 31 — the student picked the teacher AND the time (lane 1) ──
        // The manager still answers first (Door A), but there is nothing for his
        // teacher to propose: he confirms, swaps, or declines.
        'mgr.offer.studentPicked': 'The student chose this teacher and this time',
        // ⚠ Shown BEFORE the swap is submitted, because a swap really does drop
        // the student's chosen time: the substitute keeps his own calendar, so
        // carrying the start across would hand him a slot he may be busy in.
        'mgr.offer.swapDropsPick': 'If you put someone else on this class, the student\'s chosen time is dropped and the new teacher sends his own times.',
        'mgr.todo.subject': 'Subject',
        // ⚠ The SAME six words the student picked from in his own app
        // (student-app/src/i18n.js `request.level.*`) and the panel shows staff.
        // Without them the console printed the raw enum — "المستوى: high" — to an
        // Arabic reader. Found by looking at the rendered phone screen, not in
        // the diff. The field's own name is المرحلة here too, because that is
        // the word the student was asked with; one product, one word.
        'mgr.todo.level': 'Level',
        'mgr.level.primary': 'Primary',
        'mgr.level.middle': 'Middle school',
        'mgr.level.high': 'High school',
        'mgr.level.university': 'University',
        'mgr.level.adult': 'Adult',
        'mgr.level.other': 'Other',
        'mgr.todo.suggested': 'Suggested teacher',
        'mgr.todo.reasonAi': 'Suggested by Jam3ah',
        'mgr.todo.reasonStaff': 'The office picked him',
        'mgr.todo.reasonDeclined': 'Your teacher declined this class',
        'mgr.todo.reasonAwaitingStaff': 'Waiting for the office to answer',
        'mgr.todo.note': 'His note: {note}',
        'mgr.todo.expires': 'Please answer before {when}',
        // The count ends the sentence and governs nothing — see EXEMPT.
        'mgr.todo.reassigns': 'Teacher changes you have left: {n}',
        'mgr.todo.assign': 'Who will teach this class?',
        'mgr.todo.confirm': 'Confirm',
        'mgr.todo.decline': 'Decline',
        'mgr.todo.declineTitle': 'Why are you declining?',
        'mgr.todo.declinePh': 'e.g. nobody on my team is free',
        'mgr.todo.declineSend': 'Send the decline',
        'mgr.todo.errNote': 'Write a short reason first.',
        'mgr.todo.errTeacher': 'Pick a teacher first.',
        'mgr.todo.okConfirm': 'Confirmed.',
        'mgr.todo.okDecline': 'Declined. The office has been told.',
        'mgr.todo.warnHours': '{name} has not set his working hours yet — he cannot be booked until he does.',
        'mgr.todo.warnLogin': '{name} has no portal login yet. Create one in My team.',
        // A10(2): the blocked teacher must be visible where the manager already
        // looks. He may NOT answer for him (owner ruling O-A) — this is a
        // count and a nudge, never a form. Same shape as cal.count_other.
        'mgr.todo.hoursUnset': 'Teachers who have not set their working hours yet: {n}',
        'mgr.todo.hoursUnsetHint': 'They cannot be booked until they set the hours themselves — you cannot set them for them.',
        'mgr.todo.hoursUnsetAction': 'Open my team',
        'mgr.todo.swapWaiting': 'Waiting for the office to approve this change.',
        'mgr.todo.swapPair': 'From {from} to {to}',
        'mgr.todo.swapWithdraw': 'Take the request back',
        'mgr.todo.swapWithdrawConfirm': 'Take this teacher change back? The class stays exactly as it is.',
        'mgr.todo.okWithdraw': 'The request was taken back.',
        // ── Run 73 (L-B1 adds, L-B2 uses) — a request asked of several teachers:
        // the manager hands it to one of his team, or answers for him himself.
        'mgr.todo.answerMyself': 'Choose the length and times myself',
        'mgr.todo.whichTeacher': 'Which teacher will teach it?',
        'mgr.todo.letTeacherPick': 'Send it to the teacher to choose',
        'mgr.todo.sendAnswer': 'Send my answer',
        'mgr.todo.teacherByWhatsapp': 'He has no portal login — he will get the request on WhatsApp.',
        'mgr.todo.cannotReach': 'He has no portal login and no WhatsApp number — choose the times yourself.',
        'mgr.todo.noHoursPickTimes': 'He has not set his working hours — choose times you know he is free.',

        // ── My team ──
        'mgr.team.lead': 'Your teachers. Jam3ah keeps their name and their subjects, and nothing else.',
        'mgr.team.loading': 'Loading your team…',
        'mgr.team.empty': 'You have no teachers yet. Add the first one.',
        'mgr.team.add': '+ Add a teacher',
        'mgr.team.name': 'Name',
        'mgr.team.namePh': 'Full name',
        'mgr.team.subjects': 'Subjects',
        'mgr.team.subjectsPh': 'e.g. Math, Physics',
        'mgr.team.save': 'Save',
        // ⚠ The button that OPENS the edit form is not "Save…". It read that way
        // on the first phone screenshot, which is the only place it showed.
        'mgr.team.edit': 'Edit',
        'mgr.team.added': 'Added.',
        'mgr.team.saved': 'Saved.',
        'mgr.team.errName': 'Write his name first.',
        'mgr.team.off': 'Turned off',
        'mgr.team.turnOff': 'Turn off',
        'mgr.team.turnOn': 'Turn on',
        'mgr.team.turnOffConfirm': 'Turn this teacher off? His classes and his history stay exactly as they are; he simply stops taking new ones.',
        // Run 45 (owner decision T2) — take a teacher off the team. He returns
        // to Jam3ah directly; nothing he already taught moves.
        'mgr.team.remove': 'Remove from my team',
        'mgr.team.removeConfirm': 'Remove this teacher from your team? He goes back to Jam3ah. The classes he has already taught with you stay yours; his classes from now on are with Jam3ah directly.',
        'mgr.team.removeUpcoming': 'He has classes booked ahead. They stay booked, and from now on Jam3ah looks after them.',
        'mgr.team.removed': 'He is no longer on your team.',
        'mgr.team.hoursOk': 'Working hours set',
        'mgr.team.hoursNone': 'Answered: no fixed working hours',
        'mgr.team.hoursUnset': 'Has not set his working hours',
        'mgr.team.nudge': 'Remind him',
        'mgr.team.nudgeSent': 'Reminder sent.',
        'mgr.team.nudgeNoLogin': 'He has no portal login yet — create one first.',
        'mgr.team.login': 'Portal login',
        'mgr.team.loginNone': 'No login yet',
        'mgr.team.loginOn': 'Login is on',
        'mgr.team.loginOff': 'Login is turned off',
        'mgr.team.loginCreate': 'Create a login',
        'mgr.team.loginReset': 'Change the password',
        'mgr.team.loginDisable': 'Turn the login off',
        'mgr.team.loginEnable': 'Turn the login on',
        'mgr.team.loginUser': 'Username',
        'mgr.team.loginPass': 'Password',
        'mgr.team.loginCreateSend': 'Create',
        'mgr.team.loginResetSend': 'Change',
        'mgr.team.loginOnce': 'Write it down now — it is shown once and cannot be read again.',
        'mgr.team.loginErr': 'Fill in the username and the password.',
        'mgr.team.loginCreated': 'The login was created.',
        'mgr.team.loginResetOk': 'The password was changed.',
        'mgr.team.rating': 'Rating',
        'mgr.team.ratingNone': 'No ratings yet',
        'mgr.team.hoursTaught': 'Hours taught',
        'mgr.team.sessions': 'Classes',
        'mgr.team.skills': 'Subjects and confidence',
        'mgr.team.confHigh': 'Strong',
        'mgr.team.confMid': 'Good',
        'mgr.team.confLow': 'Basic',
        'mgr.team.open': 'Open',
        'mgr.team.upcoming': 'Upcoming classes',
        'mgr.team.past': 'Past classes',
        'mgr.team.noUpcoming': 'No classes booked yet.',
        'mgr.team.noPast': 'No past classes yet.',

        // ── Classes ──
        'mgr.sess.lead': 'Every class your team teaches.',
        'mgr.sess.loading': 'Loading the classes…',
        'mgr.sess.emptyUpcoming': 'No classes booked yet.',
        'mgr.sess.emptyPast': 'No past classes yet.',
        'mgr.sess.teacher': 'Teacher',
        'mgr.sess.awaitingYou': 'Waiting for your answer',
        'mgr.sess.awaitingTeacher': 'Waiting for the teacher',
        'mgr.sess.swap': 'Change the teacher',
        'mgr.sess.swapLead': 'Ask the office to move this class to someone else on your team. It only happens once they approve it.',
        'mgr.sess.swapTo': 'The new teacher',
        'mgr.sess.swapReason': 'Why?',
        'mgr.sess.swapReasonPh': 'e.g. he is travelling',
        'mgr.sess.swapSend': 'Ask the office',
        'mgr.sess.swapSent': 'Sent. The office will answer.',
        'mgr.sess.swapPending': 'A teacher change is waiting for the office.',
        // Run 51 (owner T1): the console's chip for a free trial class — no money
        // statement (D-D3 holds for the whole console).
        'mgr.trial': 'Trial class',
        'mgr.sess.errSwapReason': 'Write a short reason first.',
        'mgr.sess.errSwapTeacher': 'Pick the new teacher first.',

        // ── Conversations (D-F4a: kind='teacher' threads of HIS teachers, read-only) ──
        'mgr.chat.lead': 'Your teachers’ conversations with their students. You can read them; you cannot write here.',
        'mgr.chat.loading': 'Loading the conversations…',
        'mgr.chat.empty': 'No conversations yet.',
        'mgr.chat.readOnly': 'Read-only — replies stay between your teacher and his student.',
        'mgr.chat.pair': '{who} · {name}',
        'mgr.chat.noMessages': 'No messages in this conversation yet.',
        'mgr.chat.attachment': 'Attachment',
        // ⚠ Whose unread this is. The count is the TEACHERS' own — reading a
        // conversation here never clears it — so the sentence has to say so, or
        // it reads as an inbox badge that never goes down.
        'mgr.chat.teacherUnread': 'Messages your teachers have not read yet: {n}',
        'mgr.chat.deleted': 'Account deleted',

        // ── My earnings (the portal's own earn.* keys carry the rest) ──
        'mgr.earn.lead': 'What Jam3ah pays you for the classes your team teaches.',
        // Run 28 / B16 — the console reuses every earn.bundleRates* key EXCEPT
        // the hint, because the portal's says "an hour YOU take from a package"
        // and a manager never teaches (D-C1). His package rate prices the hours
        // his TEAM draws from a package: the payroll roll-up reads rate, tiers
        // and the 10% cut off the outer payee row, and a class taught while the
        // teacher was on his team is paid to him (Run 45: by the class's start).
        // Same shape as the `earn.activity` omission next door.
        'mgr.earn.bundleHint': 'Some students pay with a package of hours bought in advance. An hour your team teaches from a package is paid to you at the rate below instead of your usual rate; every other hour is paid at your usual rate.',

        // ── the shared sign-in page, manager door only (admin-login.html) ──
        'mgr.login.subtitle': 'Jam3ah team managers',

        // ── Run 70 — the guided tour (plan §5 / §7.2) ──
        // Shown ONCE per account (the server keeps the date: /me → `tour`), the
        // first time a teacher opens the portal or a manager opens the console
        // after this update; unskippable the first time, closable when he takes
        // it again from the 🧭 chip (owner R2-3). Engine: /instructor/tour.js;
        // steps: /instructor/tour-steps.js and /manager/tour-steps.js.
        // ⚠ NO placeholder and NO digit in any of these values: every number a
        // scene shows comes from app.js's own formatters (rule 3), and the
        // portal count guard therefore needs no edit for them.
        // `tour.fx.*` is EXAMPLE content for the pretend screens only.
        'tour.next': 'Next',
        'tour.finish': 'Finish',
        'tour.close': 'Close',
        'tour.ribbon': 'Example — not your real data',
        'tour.progress': 'Tour progress',
        'tour.againChip': 'Show the tour',
        // Label-in-Name: the accessible name CONTAINS the visible words, first.
        'tour.againTitle': 'Show the tour again',
        'tour.t.welcome.title': 'Welcome to your Jam3ah page',
        'tour.t.welcome.body': 'Here is a quick tour on example data: a pretend student, classes and times. Nothing here is real, and nothing is sent.',
        'tour.t.tabs.title': 'Your tabs',
        'tour.t.tabs.body': 'My sessions, Messages, My earnings and My working hours.',
        'tour.t.tabs.bodyManaged': 'My sessions, Messages and My working hours.',
        'tour.t.offer.title': 'A class offer',
        'tour.t.offer.body': 'When a student asks for a class, the offer appears here with the student’s materials. Open the files to see what they need.',
        'tour.t.duration.title': 'How long will it take?',
        'tour.t.duration.body': 'Choose how long the class needs — your free times depend on it.',
        'tour.t.times.title': 'Offer your times',
        'tour.t.times.body': 'Pick the times you can teach, from your working hours. The student chooses one of them.',
        'tour.t.send.title': 'Send or decline',
        'tour.t.send.body': 'Press "Offer these times" to send them, or decline if the class is not for you.',
        'tour.t.approve.title': 'Approve a booked class',
        'tour.t.approve.body': 'Sometimes the office books a class for you. Approve it to confirm — the student is told only then.',
        'tour.t.sessions.title': 'Your sessions',
        'tour.t.sessions.body': 'Upcoming and past classes, with a month calendar below.',
        'tour.t.join.title': 'Join your class',
        'tour.t.join.body': 'Shortly before the class, press "Join", accept the teacher terms, and you are in the classroom.',
        'tour.t.copy.title': 'Your own link',
        'tour.t.copy.body': '"Copy link" gives you your own entry link — use it to open the class on a computer. Screen sharing works only from a computer.',
        'tour.t.length.title': 'After the class',
        'tour.t.length.body': 'We may ask how long the class really took. Answer in one tap — it keeps the records right.',
        'tour.t.messages.title': 'Messages',
        'tour.t.messages.body': 'Talk to the Jam3ah office and to your students: text, files and voice notes.',
        'tour.t.messages.bodyManaged': 'Talk to the Jam3ah office and to your students: text, files and voice notes. Your team manager can also read your conversations with students.',
        'tour.t.earnings.title': 'My earnings',
        'tour.t.earnings.body': 'What you have earned, what has been transferred to you, and what is still pending.',
        // A MANAGED teacher (Run 24 D-D3): no figure, no rate, no month.
        'tour.t.pay.title': 'Your pay',
        'tour.t.pay.body': 'Your team manager settles your pay, so this page shows no amounts.',
        'tour.t.hours.title': 'My working hours',
        'tour.t.hours.body': 'Set the hours you normally work and add your days off. Students book your classes inside these hours.',
        'tour.t.chips.title': 'Language and notifications',
        'tour.t.chips.body': 'Switch the language and turn on notifications for this device here.',
        // Inside the staff app: the 🔔 chip is not on the page (native push covers it).
        'tour.t.chips.bodyApp': 'Switch the language here.',
        'tour.t.final.title': 'Take the tour again any time',
        'tour.t.final.body': 'Press "Show the tour" here whenever you want to see it again.',
        'mgr.tour.welcome.title': 'Welcome to your team console',
        'mgr.tour.welcome.body': 'Here is a quick tour on example data: a pretend team, classes and times. Nothing here is real, and nothing is sent.',
        'mgr.tour.tabs.body': 'To do, My team, Classes, Conversations and My earnings.',
        'mgr.tour.tabs.bodyNoEarn': 'To do, My team, Classes and Conversations.',
        'mgr.tour.offer.title': 'A class for your team',
        'mgr.tour.offer.body': 'When a class is offered to one of your teachers, it comes to you first. Confirm it, or choose another teacher from your team.',
        'mgr.tour.decline.title': 'Or decline it',
        'mgr.tour.decline.body': 'If no one on your team can take it, decline with a reason — the office will find someone else.',
        'mgr.tour.approval.title': 'A class the office booked',
        'mgr.tour.approval.body': 'The office can also book one of your teachers at a set time. You confirm or decline it the same way.',
        'mgr.tour.team.title': 'My team',
        'mgr.tour.team.body': 'Your teachers, and whether they have set their working hours. A teacher without hours cannot be booked — remind them from here.',
        'mgr.tour.classes.title': 'Your team’s classes',
        'mgr.tour.classes.body': 'Every class of your team. To move one to another teacher, ask the office — it happens once they approve.',
        'mgr.tour.chats.title': 'Conversations',
        'mgr.tour.chats.body': 'Read your teachers’ conversations with their students. You can read them, but not write in them.',
        'mgr.tour.earnings.body': 'What your team has earned you, what has been transferred, and what is still pending.',
        'tour.fx.student': 'Sara',
        'tour.fx.student2': 'Yousef',
        'tour.fx.subject': 'Statistics',
        'tour.fx.subject2': 'Physics',
        'tour.fx.teacher1': 'Ms. Noura',
        'tour.fx.teacher2': 'Mr. Fahad',
        'tour.fx.teacher3': 'Ms. Reem',
        'tour.fx.studentMsg': 'Hello! I attached the exercises I am stuck on.',
        'tour.fx.officeMsg': 'Can you take this class?',
    };

    // ══════════════ العربية ══════════════
    var AR = {
        // ── common ──
        'common.loading': 'جارٍ التحميل…',
        'common.cancel': 'إلغاء',
        'common.back': 'رجوع',
        'common.tryAgain': 'إعادة المحاولة',
        'common.logout': 'تسجيل الخروج',
        'common.student': 'طالب',
        'common.instructor': 'معلم',
        'common.genericError': 'حدث خطأ ما. حاول مرة أخرى.',
        'common.networkError': 'تعذّر الوصول إلى الخادم. تحقق من اتصالك وحاول مرة أخرى.',

        'fmt.hours': '{n} ساعة',
        'fmt.hours1': 'ساعة واحدة',
        'fmt.hours2': 'ساعتين',
        'fmt.hoursFew': '{n} ساعات',
        'fmt.min': '{n} دقيقة',
        'fmt.min1': 'دقيقة واحدة',
        'fmt.min2': 'دقيقتين',
        'fmt.minFew': '{n} دقائق',
        'fmt.hoursAndMin': '{hours} و{minutes}',
        'fmt.mb': '{n} ميغابايت',
        'fmt.kb': '{n} كيلوبايت',
        'fmt.b': '{n} بايت',
        'fmt.kwd': 'د.ك',
        'fmt.when': '{day} · {range}',
        'fmt.dayTime': '{day} · {time}',

        'day.sun': 'الأحد',
        'day.mon': 'الاثنين',
        'day.tue': 'الثلاثاء',
        'day.wed': 'الأربعاء',
        'day.thu': 'الخميس',
        'day.fri': 'الجمعة',
        'day.sat': 'السبت',

        'app.title': 'Jam3ah — بوابة المعلم',
        'app.description': 'حصصك وأرباحك وساعات عملك.',
        'app.docTitle': '{name} — Jam3ah',
        'app.brandSub': 'بوابة المعلم',
        'app.foot': 'Jam3ah · بوابة المعلم',

        'boot.loading': 'جارٍ فتح بوابتك…',
        'gate.defaultTitle': 'غير متاح',
        'gate.staffTitle': 'هذا حساب موظف',
        'gate.staffBody': 'هذا الحساب حساب موظف — استخدم لوحة الإدارة.',
        'gate.openPanel': 'فتح لوحة الإدارة',
        'gate.inactiveTitle': 'الحساب غير مفعّل',
        'gate.loginDisabled': 'تم إيقاف تسجيل دخولك إلى البوابة. تواصل مع الإدارة.',
        'gate.inactiveBody': 'حساب المعلم الخاص بك غير مفعّل. تواصل مع الإدارة.',
        'gate.loadFailTitle': 'تعذّر فتح بوابتك',

        'nav.notifyTitle': 'تشغيل أو إيقاف الإشعارات على هذا الجهاز',
        'nav.notify': 'الإشعارات',
        'tabs.sessions': 'حصصي',
        'tabs.messages': 'الرسائل',
        'tabs.earnings': 'أرباحي',
        'tabs.hours': 'ساعات عملي',

        'lang.toEnglish': 'English',
        'lang.toArabic': 'العربية',
        'lang.switchTitle': 'تغيير لغة البوابة',
        'lang.leaveUnsaved': 'لديك تغييرات لم تُحفظ. هل تريد تغيير اللغة على أي حال؟',

        'sess.offersLabel': 'عروض الحصص',
        'sess.offersLead': 'طلب طالب حصة ونعرضها عليك. حدّد المدة التي تحتاجها واختر الأوقات التي تستطيع التدريس فيها — ويختار الطالب واحداً منها.',
        'sess.pinnedLabel': 'من إشعارك',
        'sess.pinnedDismiss': 'إخفاء',
        'sess.scopeAria': 'أي الحصص تريد عرضها',
        'sess.upcoming': 'القادمة',
        'sess.past': 'السابقة',
        'sess.loading': 'جارٍ تحميل حصصك…',
        'sess.emptyUpcoming': 'لا توجد حصص محجوزة بعد. ستظهر هنا فور أن تحجز لك الإدارة حصة.',
        'sess.emptyPast': 'لا توجد حصص سابقة بعد.',
        'sess.notFound': 'تعذّر العثور على هذه الحصة.',
        'sess.session': 'حصة',
        'sess.withNames': 'مع: {names}',
        'sess.nameSep': '، ',
        'sess.more': '+{n} آخر',
        'sess.more1': '+{n} آخر',
        'sess.more2': '+{n} آخرين',
        'sess.moreFew': '+{n} آخرين',
        'sess.extraMin': '+{n} دقيقة إضافية',
        'sess.extraMin1': '+{n} دقيقة إضافية',
        'sess.extraMin2': '+{n} دقيقة إضافية',
        'sess.extraMinFew': '+{n} دقائق إضافية',
        'sess.statusScheduled': 'مجدولة',
        'sess.statusCompleted': 'مكتملة',
        'sess.statusCancelled': 'ملغاة',
        'sess.pillDeclined': '❌ رفضتَها — بانتظار الإدارة',
        'sess.pillAwaiting': '⏳ بانتظار موافقتك',
        'sess.trial': 'حصة تجريبية',
        'sess.askedFor': 'طلب الطالب:',
        'sess.focusReview': 'مراجعة',
        'sess.focusLearning': 'تعلّم',
        'sess.focusRush': 'كورس سريع',
        'sess.focusProblems': 'حل مسائل',
        'sess.awaitingDeclined': 'رفضتَ هذه الحصة. ستمنحها الإدارة لمعلم آخر أو تلغيها — وتبقى هنا حتى ذلك الحين.',
        'sess.yourReason': 'سببك: {reason}',
        'sess.awaitingApprove': 'حجزت لك الإدارة هذه الحصة. وافق عليها لتأكيدها — ولا يُبلَّغ الطالب إلا حينها.',
        'sess.join': 'انضم',
        'sess.approve': '✅ موافقة',
        'sess.approveAfterAll': '✅ موافقة بعد كل شيء',
        'sess.decline': '❌ رفض',
        'sess.declineLabel': 'السبب (اختياري — تطّلع عليه الإدارة)',
        'sess.declinePlaceholder': 'مثال: لست متاحاً في هذا الوقت',
        'sess.declineConfirm': 'رفض هذه الحصة',
        'sess.approvedToast': 'تمت الموافقة على الحصة — أُبلغ الطالب الآن.',
        'sess.declinedToast': 'تم رفض الحصة — ستعيد الإدارة إسنادها أو تلغيها.',

        'cal.title': 'تقويم الشهر',
        'cal.prev': 'الشهر السابق',
        'cal.next': 'الشهر التالي',
        'cal.today': 'اليوم',
        'cal.count_one': 'حصة واحدة هذا الشهر. اضغط عليها لعرضها.',
        'cal.count_other': 'عدد الحصص هذا الشهر: {n}. اضغط على أي منها لعرضها.',
        'cal.none': 'لا توجد حصص هذا الشهر.',
        'cal.chipTitle': '{when} — {name}',

        'offer.preset60': 'ساعة',
        'offer.preset90': 'ساعة ونصف',
        'offer.preset120': 'ساعتين',
        'offer.preset180': '3 ساعات',
        'offer.levelPrimary': 'ابتدائي',
        'offer.levelMiddle': 'متوسط',
        'offer.levelHigh': 'ثانوي',
        'offer.levelUniversity': 'جامعي',
        'offer.levelAdult': 'بالغ',
        'offer.levelOther': 'مرحلة أخرى',
        'offer.bandLong': '{short} · {range}',
        'offer.bandShortMorning': 'صباحاً',
        'offer.bandShortAfternoon': 'ظهراً',
        'offer.bandShortEvening': 'مساءً',
        'offer.bandShortNight': 'ليلاً',
        'offer.bandJoin': ' أو ',
        'offer.bandFallback': 'المفضل',
        'offer.langEn': 'الإنجليزية',
        'offer.langAr': 'العربية',
        'offer.timesSent': 'أُرسلت الأوقات',
        'offer.expired': 'انتهت مهلته',
        'offer.withdrawn': 'مسحوب',
        'offer.youDeclined': 'رفضتَه',
        'offer.subjectFallback': 'حصة',
        'offer.for': 'للطالب {name}',
        'offer.aStudent': 'أحد الطلاب',
        'offer.needsLabel': 'ما يحتاجه الطالب',
        'offer.taughtIn': 'تُدرَّس بـ{lang}',
        'offer.materialsLabel': 'المواد التي أرسلها الطالب',
        'offer.noFiles': 'لم تُرفق أي ملفات مع هذا الطلب.',
        'offer.purgedBackup': 'غير مضمَّن في النسخة الاحتياطية التي استُعيد منها — اطلب من الطالب إعادة إرساله',
        'offer.purged90': 'حُذف (مدة الحفظ 90 يوماً)',
        'offer.kindPdf': 'PDF',
        'offer.kindPhoto': 'صورة',
        'offer.kindWord': 'Word',
        'offer.kindPowerpoint': 'PowerPoint',
        'offer.kindFile': 'ملف',
        'offer.fileFallback': 'ملف',
        'offer.prefsLabel': 'الأوقات التي يفضلها الطالب',
        'offer.noPrefs': 'لم يحدد الطالب تفضيلاً — أي وقت تكون فيه متاحاً يناسبه.',
        'offer.noPrefsAi': 'لم نعد نسأل الطلاب عن الأوقات التي يفضلونها — أي وقت تكون فيه متاحاً يناسبه.',
        'offer.around': 'حوالي {time}',
        'offer.step1': '1 · كم تحتاج الحصة من الوقت؟',
        'offer.custom': 'مدة أخرى…',
        'offer.customChange': '{dur} · تغيير',
        'offer.aiHint': 'تقدير المساعد الذكي من المواد: {dur} تقريباً. اختر ما تراه مناسباً.',
        'offer.customLabel': 'الدقائق (من {min} إلى {max}، بخطوات {step})',
        'offer.customPlaceholder': 'مثال: 150',
        'offer.customApply': 'استخدم هذه المدة',
        'offer.step2Any': '2 · متى تستطيع تدريسها؟',
        'offer.modeAny': 'أي وقت ضمن ساعات عملي',
        'offer.modePick': 'هذه الأوقات فقط',
        'offer.anyHint': 'يختار الطالب أي وقت متاح ضمن ساعات عملك. ولا يُحجز شيء قبل أن يختار.',
        'offer.anyNeedsHours': 'حدّد ساعات عملك أولاً، أو اختر الأوقات بنفسك.',
        'offer.anySetHours': 'تحديد ساعات عملي',
        'offer.submitAny': 'افتح ساعات عملي',
        'offer.step2': '2 · اختر من وقت واحد إلى {max} أوقات للبدء',
        'offer.counter': 'اخترت {n} من {max}',
        'offer.step2Hint': 'الأوقات التي تكون فيها متاحاً فقط، وبعد ساعتين على الأقل من الآن. يختار الطالب واحداً منها.',
        'offer.chooseDurationFirst': 'حدّد مدة الحصة أولاً — فأوقاتك المتاحة تعتمد عليها.',
        'offer.findingTimes': 'جارٍ البحث عن أوقاتك المتاحة…',
        'offer.retry': 'إعادة المحاولة',
        'offer.noFreeAtLength': 'لا يوجد لديك وقت متاح بهذه المدة خلال الأسبوعين القادمين. جرّب حصة أقصر، أو فرّغ بعض الوقت من تبويب أوقاتي.',
        'offer.noneOfThese': 'لا يناسبني أي منها — اقترح أوقاتاً أخرى',
        'offer.pickFromWeek': 'اختر من أسبوعك',
        'offer.dayNoFreeBusy': 'لا يوجد وقت متاح في هذا اليوم — أنت مشغول أو محجوز بالفعل.',
        'offer.nothingInBandMore': 'لا يوجد وقت متاح في فترة {band} — لكن أوقاتك الأخرى في ذلك اليوم هي:',
        'offer.nothingInBand': 'لا يوجد وقت متاح في فترة {band}.',
        'offer.hideOther': 'إخفاء الأوقات الأخرى ({n})',
        'offer.otherTimes': 'أوقات أخرى في ذلك اليوم ({n})',
        'offer.studentsChoice': 'اختيار الطالب',
        'offer.studentsChoiceBand': 'اختيار الطالب · {band}',
        'offer.thisWeek': 'هذا الأسبوع',
        'offer.nextWeek': 'الأسبوع القادم',
        'offer.freeCount': '{n} متاح',
        'offer.noneShort': 'لا شيء',
        'offer.dayNoFree': 'لا يوجد وقت متاح في هذا اليوم.',
        'offer.tapDay': 'اضغط على يوم لعرض أوقاتك المتاحة.',
        'offer.yourTimes': 'أوقاتك',
        'offer.removeTime': 'إزالة هذا الوقت',
        'offer.noteLabel': 'ملاحظة للإدارة (اختياري)',
        'offer.notePlaceholder': 'مثال: سأحضّر تمارين إضافية',
        'offer.submit': 'اعرض هذه الأوقات',
        'offer.sending': 'جارٍ الإرسال…',
        'offer.declineBtn': 'رفض',
        'offer.declineLabel': 'السبب (اختياري — تطّلع عليه الإدارة)',
        'offer.declinePlaceholder': 'مثال: ليست مادتي في هذه المرحلة',
        'offer.declineBack': 'رجوع',
        'offer.declineConfirm': 'رفض هذا العرض',
        'offer.errDuration': 'حدّد مدة الحصة أولاً.',
        'offer.errLead': 'أحد أوقاتك أصبح على بعد أقل من ساعتين وتمت إزالته — اختر وقتاً آخر.',
        'offer.errPickOne': 'اختر وقت بدء واحداً على الأقل.',
        'offer.errMax': 'يمكنك عرض {max} أوقات كحد أقصى — أزل واحداً لتضيف غيره.',
        'offer.errSlotLead': 'هذا الوقت أصبح على بعد أقل من ساعتين — اختر وقتاً لاحقاً.',
        'offer.errMinutes': 'أدخل عدد الدقائق أولاً.',
        'offer.sentToast': 'تم الإرسال — سيختار الطالب أحد أوقاتك.',
        'offer.declinedToast': 'تم الرفض — ستعرضه الإدارة على معلم آخر.',
        'offer.timeUp': 'انتهت المهلة',
        'offer.answerWithin': 'أجب خلال {dur}',
        'offer.notFound': 'تعذّر العثور على هذا العرض.',
        'offer.waitingCount': '{n} بانتظار ردك',
        'offer.yourAnswer': 'إجابتك',
        'offer.answerDur': 'حصة مدتها {dur}. ',
        'offer.answerAllHours': 'فتحتَ ساعات عملك — يختار الطالب أي وقت متاح ضمنها.',
        'offer.answerTimes': 'عرضتَ {n} وقتاً:',
        'offer.answerTimes1': 'عرضتَ وقتاً واحداً:',
        'offer.answerTimes2': 'عرضتَ وقتين:',
        'offer.answerTimesFew': 'عرضتَ {n} أوقات:',
        'offer.yourNote': 'ملاحظتك: {note}',
        'offer.waitingStudent': '⏳ بانتظار اختيار الطالب لوقت. وبمجرد أن يختار تظهر الحصة ضمن القادمة.',
        'offer.lineExpired': 'انتهت مهلة هذا العرض — مرّت فترة الرد. ستقرر الإدارة ما يحدث بعد ذلك.',
        'offer.lineWithdrawn': 'سحبت الإدارة هذا العرض — سيتعاملون معه بطريقة أخرى.',
        'offer.lineDeclined': 'رفضتَ هذا العرض.',
        'offer.lineDeclinedReason': 'رفضتَ هذا العرض. سببك: {note}',
        // ── Run 73 — طلب يُعرض على عدة معلمين في وقت واحد، بالبطاقة نفسها ──
        'offer.statusCancelled': 'أُلغي',
        'offer.cancelledLine': 'ألغى الطالب هذا الطلب.',
        'offer.answerSoon': 'يرجى الرد في أقرب وقت ممكن.',

        // ── Run 31 — الطالب اختار المعلم والوقت (المسار الأول) ──
        'offer.studentPicked': 'الطالب طلب هذا الوقت',
        'offer.confirmPick': 'أكّد هذه الحصة',
        'offer.pickLength': 'حصة {dur}',

        // ── Run 37 — سؤال مدة الحصة (bound above) ──
        // Tanween is written AFTER the alif (فعلياً، شكراً، لاحقاً) — the
        // spelling this dictionary already uses in 55 places and routes/
        // instructor.js in 5, against 0 of the other form. One product, one
        // spelling. `len.errRange` ends on the bare bound with no stop, on
        // purpose (see the English block).
        'len.sheetTitle': 'كم استغرقت الحصة؟',
        'len.ask': 'حصة {name} — {when}، كانت محجوزة {booked}. كم استغرقت فعلياً؟',
        'len.sameAsBooked': 'كما هو محجوز ({booked})',
        'len.shorter': 'أقصر',
        'len.longer': 'أطول',
        'len.minutesLabel': 'المدة الفعلية بالدقائق',
        'len.send': 'إرسال',
        'len.later': 'لاحقاً',
        'len.sentToast': 'شكراً، سجّلنا المدة.',
        'len.cardAsk': '⏱ أخبرنا بمدة هذه الحصة',
        'len.cardAnswered': 'أجبت: {dur}',
        'len.cardDone': 'المدة المعتمدة: {recorded}',
        'len.errRange': 'أدخل عدد الدقائق من 15 إلى 480',

        // ── Run 56 — الانضمام ونسخ الرابط وشروط الحصة (bound above) ──
        // R7: a full sentence per band, never one "بـ{n}" template — بدقيقة
        // واحدة / بدقيقتين / بـ{n} دقائق / بـ{n} دقيقة, and 0 is its own line.
        // The day word: يوم واحد / يومان (no numeral, R7) / {n} أيام / {n} يوماً;
        // after بعد inside a sentence (meet.daysAfter, Run 56 F1) the dual is يومين.
        // No Arabic value here ends on a Latin run plus a stop (the .Safari
        // wrap trap), and "Google Meet" appears only on the button
        // (meet.openMeet), never inside a sentence: at 320px a sentence broke
        // it as "Google | Meet", and in a right-to-left paragraph the "Meet"
        // half then OPENED the next line (seen on the screenshot, fixed by
        // rewording meet.accepted). The office is الإدارة — the brand does not
        // appear in these keys.
        'meet.copy': 'نسخ الرابط',
        'meet.copied': 'تم نسخ الرابط — يفتح شروط الحصة أولاً.',
        'meet.copyFail': 'تعذّر نسخ الرابط.',
        'meet.title': 'شروط المعلم',
        'meet.lead': 'اقرأ الشروط ووافق عليها لدخول الحصة.',
        'meet.close': 'إغلاق',
        'meet.startsIn': 'تبدأ الحصة بعد',
        'meet.live': 'بدأت الحصة',
        'meet.days': '{n} يوماً',
        'meet.days1': 'يوم واحد',
        'meet.days2': 'يومان',
        'meet.daysFew': '{n} أيام',
        'meet.daysAfter': '{n} يوماً',
        'meet.daysAfter1': 'يوم واحد',
        'meet.daysAfter2': 'يومين',
        'meet.daysAfterFew': '{n} أيام',
        'meet.clockDays': '{dur} · {time}',
        'meet.entryRule': 'يمكنك الدخول قبل بدء الحصة بـ{n} دقيقة.',
        'meet.entryRule1': 'يمكنك الدخول قبل بدء الحصة بدقيقة واحدة.',
        'meet.entryRule2': 'يمكنك الدخول قبل بدء الحصة بدقيقتين.',
        'meet.entryRuleFew': 'يمكنك الدخول قبل بدء الحصة بـ{n} دقائق.',
        'meet.entryRuleZero': 'يمكنك الدخول عند بدء الحصة.',
        'meet.version': 'الإصدار {version}',
        'meet.accept': 'أوافق وأدخل الحصة',
        'meet.opensIn': 'يُفتح الدخول بعد {countdown}',
        'meet.canEnter': 'الدخول متاح الآن — وافق على الشروط لتدخل الحصة.',
        'meet.stuck': 'لم يُفتح الدخول بعد. أغلق هذه النافذة وافتحها مرة أخرى بعد قليل.',
        'meet.accepted': 'تمت الموافقة. اضغط الزر أدناه للدخول إلى الحصة.',
        'meet.openMeet': 'افتح Google Meet',
        'meet.ended': 'انتهت هذه الحصة.',
        'meet.cancelled': 'أُلغيت هذه الحصة.',
        'meet.noLink': 'رابط الحصة غير جاهز بعد. حاول مرة أخرى قرب موعد الحصة، أو راسل الإدارة.',
        'meet.awaiting': 'وافق على هذه الحصة أولاً من بطاقتها في قائمة حصصك.',
        'meet.termsChanged': 'تم تحديث الشروط للتو — يرجى قراءتها مرة أخرى.',
        'meet.loadFail': 'تعذّر تحميل شروط الحصة.',
        'meet.rateLimited': 'محاولات كثيرة. انتظر دقيقة ثم حاول مرة أخرى.',
        'meet.crossSite': 'تعذّر فتح الحصة من هنا. أعد تحميل البوابة ثم حاول مرة أخرى.',
        // Run 58 — the classroom twin of meet.openMeet, and the server's own
        // room_down sentence (تعذّر with the shadda — meetgate.ERR word for word).
        'meet.enterClass': 'ادخل الحصة',
        'meet.roomDown': 'تعذّر الوصول إلى قاعة الحصة الآن، ونعيد المحاولة تلقائياً.',

        'msg.lead': 'رسائل من الإدارة ومن طلابك. ترى أسماء الطلاب فقط — أما تفاصيل الحجز والتواصل فتبقى لدى الإدارة.',
        // See the English entry for why this line exists. مدير الفريق is the
        // glossary's term for a team manager; الاطّلاع على is "to read /
        // look into", the register the rest of this dictionary uses.
        'msg.managerReads': 'يمكن لمدير فريقك {manager} الاطّلاع على محادثاتك مع الطلاب.',
        'msg.loading': 'جارٍ تحميل رسائلك…',
        'msg.back': 'رجوع',
        'msg.backAria': 'العودة إلى كل الرسائل',
        'msg.recording': 'جارٍ التسجيل…',
        'msg.stop': 'إيقاف',
        'msg.attachTitle': 'إرفاق صورة أو ملف',
        'msg.micTitle': 'تسجيل رسالة صوتية',
        'msg.placeholder': 'اكتب رسالة…',
        'msg.placeholderOffice': 'اكتب إلى الإدارة…',
        'msg.send': 'إرسال',
        'msg.removeFile': 'إزالة الملف',
        'msg.discardRecording': 'حذف التسجيل',
        'msg.office': 'إدارة Jam3ah',
        'msg.officePill': 'الإدارة',
        'msg.officeTeam': 'فريق الإدارة',
        'msg.officePreview': 'رسائل من الإدارة — تصلك هنا الحصص التي تنتظر موافقتك.',
        'msg.noMessagesYet': 'لا توجد رسائل بعد',
        'msg.empty': 'لا توجد رسائل من الطلاب بعد. عندما يراسلك أحد طلابك من التطبيق تظهر المحادثة هنا.',
        'msg.loadFail': 'تعذّر تحميل رسائلك.',
        'msg.threadNotFound': 'تعذّر العثور على هذه المحادثة.',
        'msg.noMessages': 'لا توجد رسائل بعد.',
        'msg.emptyMessage': '(رسالة فارغة)',
        'msg.you': 'أنت',
        'msg.photoFallback': 'صورة',
        'msg.heicHint': 'صورة HEIC — نزّلها لعرضها',
        'msg.voiceMessage': 'رسالة صوتية',
        'msg.tooBig': 'حجم الملف أكبر من 10 ميغابايت — أرسل ملفاً أصغر.',
        'msg.needContent': 'اكتب رسالة، أو أرفق ملفاً، أو سجّل رسالة صوتية.',
        'msg.meta': '{who} · {day} {time}',

        'ref.session': 'حصة',
        'ref.appRequest': 'طلب من التطبيق',
        'ref.payment': 'دفعة',
        'ref.goneSession': 'الحصة',
        'ref.goneRequest': 'الطلب',
        'ref.gonePayment': 'رابط الدفع',
        'ref.goneItem': 'العنصر',
        'ref.unavailable': '📌 {label} — {word} لم يعد متاحاً.',
        'ref.kindNew': 'حصة جديدة',
        'ref.kindReschedule': 'تغيير الموعد',
        'ref.kindCancel': 'إلغاء',
        'ref.approvedScheduled': '✅ تمت الموافقة · مجدولة',
        'ref.completed': '✅ مكتملة',
        'ref.declinedCancelled': '❌ مرفوضة / ملغاة',
        'reqStatus.pending': 'قيد الانتظار',
        'reqStatus.awaiting': 'بانتظار الرد',
        'reqStatus.booked': 'تم الحجز',
        'reqStatus.done': 'تمت',
        'reqStatus.handled': 'تمت المعالجة',
        'reqStatus.cancelled': 'ملغى',
        'reqStatus.declined': 'مرفوض',

        'earn.loading': 'جارٍ تحميل أرباحك…',
        'earn.rateNotice': 'لم يُحدَّد أجرك بالساعة بعد — اسأل الإدارة. ولا يمكننا حساب ما كسبتَه قبل تحديده.',
        'earn.total': 'إجمالي الأرباح',
        'earn.paid': 'المحوَّل بالفعل',
        'earn.pending': 'ما زال معلقاً',
        'earn.pendingByMonth': 'المعلق، حسب الشهر',
        'earn.transfers': 'التحويلات التي استلمتها',
        'earn.commission': ' تحتفظ الإدارة بـ{pct}، فالمبالغ أعلاه هي ما يتبقى بعد ذلك.',
        'earn.rateTiers': 'يعتمد أجرك على حجم الحصة: طالب واحد {r1} د.ك · طالبان {r2} · 3 {r3} · 4 {r4} · 5 فأكثر {r5}، لكل ساعة.',
        'earn.rate': 'أجرك: {rate} لكل ساعة.',
        'earn.rateAmount': '{kwd} د.ك',
        // Run 48 (plan §11): `يوم {date}` because fmtDay() leads with the weekday
        // (الأحد، 15 نوفمبر 2026); `تغيّر` with the shadda — this dictionary's own
        // spelling; ends on an Arabic word, so the .Safari wrap trap cannot occur.
        'earn.rateChanged': 'تغيّر أجرك يوم {date}. الحصص التي بدأت قبل ذلك تُحتسب بأجرك السابق.',
        // Run 48 (O8) — see the English twin. Glossary: أجر، حصص، تُحتسب (as earn.rateChanged);
        // ends on an Arabic word + full stop; no number, no brand.
        'earn.rateNoticeSome': 'ليس لك أجر بالساعة حالياً — اسأل الإدارة. الأرقام أدناه تحتسب حصص الفترة التي كان لك فيها أجر فقط، وتُحتسب البقية عند تحديده.',

        // (Run 28 / B14 — bound above: no placeholder in any of these six, so
        // the count guard needs no new exemption.)
        //
        // GLOSSARY, one word per product noun: a bundle is a **باقة**. Not
        // coined here — student-app/src/i18n.js already tells the student
        // "{left} من {total} ساعة متبقية من باقتك الأخيرة", and the owner's own
        // bundle NAMES use it ("الباقة الفضية"). The teacher therefore reads the
        // same word his student reads. ⚠ One live bundle is named "الباقه
        // البرونزية" with ه — the office's own typo in its own data, not a
        // spelling for this dictionary to copy; the header stays الباقة.
        'earn.bundleRatesTitle': 'أجرك لكل باقة',
        'earn.bundleRatesHint': 'بعض الطلاب يدفعون عبر باقة ساعات اشتروها مسبقاً. الساعة المأخوذة من باقة تُحتسب بالأجر الموضّح أدناه بدلاً من أجرك المعتاد، وكل ساعة أخرى تُحتسب بأجرك المعتاد.',
        'earn.bundleRatesFlat': 'أجر الباقة واحد مهما كان حجم الحصة.',
        'earn.thBundle': 'الباقة',
        'earn.thRatePerHour': 'الأجر بالساعة',

        'earn.activity': 'درّستَ {hours} عبر {n} حصة مكتملة.',
        'earn.activity1': 'درّستَ {hours} عبر حصة واحدة مكتملة.',
        'earn.activity2': 'درّستَ {hours} عبر حصتين مكتملتين.',
        'earn.activityFew': 'درّستَ {hours} عبر {n} حصص مكتملة.',
        'earn.noSessions': 'لا توجد حصص مكتملة بعد.',
        'earn.thMonth': 'الشهر',
        'earn.thHours': 'الساعات',
        'earn.thAmount': 'المبلغ',
        'earn.thRecorded': 'تاريخ التسجيل',
        'earn.thNote': 'ملاحظة',
        'earn.nothingPending': 'لا يوجد شيء معلق حالياً.',
        'earn.adjusted': '* يشمل تعديلاً على أجرك من الإدارة.',
        'earn.noTransfers': 'لم تُسجَّل أي تحويلات بعد.',

        // (amendment A12 / ruling O-D — rendered by the portal, bound above)
        'earn.managed': 'أنت ضمن فريق {manager}. مستحقاتك تُسوّى معه.',

        'hours.lead': 'أخبرنا بالساعات التي <strong>تعمل فيها عادةً</strong>. تستطيع الإدارة وطلابك الحجز معك داخلها — ويمكنك تغيير يوم بعينه بالأسفل.',
        'hours.kuwaitTime': 'كل الأوقات هنا بتوقيت الكويت.',
        'hours.loading': 'جارٍ التحميل…',
        'hours.bannerUnset': 'لم تحدّد ساعات عملك بعد. وإلى أن تفعل، لا نستطيع إخبار الإدارة ولا طلابك بأوقات تفرّغك.',
        'hours.bannerAction': 'حدّدها الآن',
        'hours.savedAt': 'آخر حفظ: {date}',
        'hours.noFixed': 'حفظتَ ساعاتك دون تحديد أي فترة، لذلك أنت مسجَّل بلا ساعات عمل ثابتة. ستسألك الإدارة قبل الحجز.',

        'hours.weeklyTitle': 'الساعات التي تعمل فيها عادةً',
        'hours.weeklyHint': 'الساعات نفسها كل أسبوع. أضف فترة إلى أي يوم، أو اترك اليوم فارغاً إن كنت لا تعمل فيه.',
        'hours.dayOff': 'لا أعمل',
        'hours.addWindow': '+ إضافة ساعات',
        'hours.from': 'من',
        'hours.to': 'إلى',
        'hours.addConfirm': 'إضافة',
        'hours.removeWindow': 'إزالة هذه الساعات',
        'hours.copyToAll': 'نسخ {day} إلى كل الأيام',
        'hours.copiedToast': 'تم نسخ {day} إلى كل الأيام.',
        'hours.dayFull': 'بلغ هذا اليوم الحد الأقصى المسموح به من الفترات.',
        'hours.errTimes': 'كل فترة تحتاج وقت بداية ووقت نهاية بعده.',
        'hours.errOverlap': 'الأوقات متداخلة في نفس اليوم.',

        'hours.bufferTitle': 'الفاصل بين الحصص',
        'hours.bufferHint': 'لن نحجز لك حصة تبدأ ضمن هذا الفاصل بعد حصة أخرى.',
        'hours.bufferNone': 'بدون',

        'hours.save': 'حفظ ساعاتي',
        'hours.notSaved': 'لم يُحفظ بعد',
        'hours.savedToast': 'تم الحفظ. شكراً لك!',
        'hours.emptyConfirm': 'لم تحدّد أي ساعات. هل نحفظ ذلك بمعنى «ليس لديّ ساعات عمل ثابتة»؟',

        'hours.ovTitle': 'تغيير يوم بعينه',
        'hours.ovLead': 'يوم إجازة، أو ساعات مختلفة — لذلك التاريخ وحده. وهو يحلّ محلّ ساعاتك المعتادة في ذلك اليوم.',
        'hours.ovWindow': 'يمكنك تغيير أي يوم حتى {date}.',
        'hours.ovNone': 'لم تغيّر أي يوم.',
        'hours.ovAdd': '+ تغيير يوم',
        'hours.ovDate': 'التاريخ',
        'hours.ovKindOff': 'يوم إجازة',
        'hours.ovKindCustom': 'ساعات مختلفة',
        'hours.ovNote': 'ملاحظة (اختياري)',
        'hours.ovNotePh': 'مثال: سفر',
        'hours.ovRowOff': '{date} — يوم إجازة',
        'hours.ovRowCustom': '{date} · {range}',
        'hours.ovRemove': 'إزالة هذا التغيير',
        'hours.ovAddedToast': 'تمت الإضافة.',
        'hours.ovRemovedToast': 'تمت الإزالة.',
        'hours.errDate': 'اختر تاريخاً.',

        'notif.na': 'الإشعارات: غير متاحة',
        'notif.addHome': 'أضفها إلى الشاشة الرئيسية',
        'notif.blocked': 'الإشعارات: محظورة',
        'notif.on': 'الإشعارات: مفعّلة',
        'notif.off': 'الإشعارات: متوقفة',
        'notif.iosHelp': 'لتصلك التذكيرات على آيفون:\n\n1. افتح هذه الصفحة في Safari\n2. اضغط زر المشاركة\n3. اختر "إضافة إلى الشاشة الرئيسية"\n4. افتح Jam3ah من الأيقونة الجديدة\n5. اضغط "الإشعارات" هناك لتفعيلها\n\n(يتطلب iOS 16.4 أو أحدث.)',
        'notif.noBrowser': 'هذا المتصفح لا يدعم الإشعارات.',
        'notif.notReady': 'الإشعارات ليست جاهزة بعد — أعد تحميل الصفحة وحاول مرة أخرى.',
        'notif.turnOff': 'إيقاف الإشعارات على هذا الجهاز؟',
        'notif.notAllowed': 'لم يُسمح بالإشعارات. يمكنك تفعيلها لهذا التطبيق من الإعدادات.',
        'notif.notConfigured': 'الإشعارات غير مهيأة على الخادم بعد. الرجاء إبلاغ الإدارة.',
        'notif.testPrompt': 'الإشعارات مفعّلة على هذا الجهاز. هل نرسل إشعاراً تجريبياً الآن؟',
        'notif.failed': 'تعذّر تفعيل الإشعارات: {err}',
        'notif.unknownError': 'خطأ غير معروف',

        // ── Run 55 — تطبيق أندرويد ──
        // Glossary additions: the Android app ..... تطبيق أندرويد
        //                     download / install .. تنزيل / تثبيت
        //                     a phone (counted) .... هاتف · هاتفين · هواتف
        // `Jam3ah`, `Google Play` and `Chrome` stay Latin, and NO value below
        // ends on one of them followed by a stop (the `.Safari` wrap trap —
        // the allow-list for that is empty and asserts so): an Arabic word
        // always closes the sentence. Spelling follows this file: تعذّر with
        // the shadda, tanween after the alif (لاحقاً, أولاً).
        'apk.chip': 'تطبيق أندرويد',
        'apk.chipTitle': 'احصل على تطبيق Jam3ah لأندرويد',
        'apk.title': 'تطبيق Jam3ah لأندرويد',
        'apk.lead': 'هذه الصفحة وإشعاراتها على شكل تطبيق على هاتفك — يُثبّت من دون الحاجة إلى Google Play أو أي متجر.',
        'apk.version': 'الإصدار {version} · {size} · {date}',
        'apk.download': '⬇ تنزيل تطبيق أندرويد (ملف apk للتثبيت)',
        'apk.openOnAndroid': 'لتثبيته، افتح هذه الصفحة على هاتفك الأندرويد في Chrome واضغط «تنزيل» هناك.',
        'apk.step1': 'اضغط «تنزيل». عندما ينتهي التنزيل، افتح الملف.',
        'apk.step2': 'سيطلب أندرويد السماح بتثبيت التطبيقات من متصفح Chrome عند أول تثبيت: افتح الإعدادات، فعّل «السماح من هذا المصدر»، ثم ارجع.',
        'apk.step3': 'اضغط «تثبيت»، ثم افتح Jam3ah وسجّل الدخول باسم المستخدم وكلمة المرور.',
        'apk.step4': 'للتحديث لاحقاً، عُد إلى هنا وثبّت الإصدار الأحدث فوق القديم — تبقى مسجّل الدخول.',
        'apk.note': 'هذه النسخة مثبّتة من خارج متجر Google Play ولذلك لا تُحدَّث تلقائياً. إذا ثبّت التطبيق لاحقاً من متجر Google Play فاحذف هذه النسخة أولاً.',
        'apk.none': 'لم يُرفع تطبيق أندرويد بعد — اسأل الإدارة.',
        'apk.loadFail': 'تعذّر تحميل بيانات التطبيق.',
        'apk.test': 'أرسل إشعاراً تجريبياً إلى التطبيق على هاتفي',
        'apk.testNone': 'لم يسجّل أي هاتف الدخول إلى تطبيق Jam3ah بحسابك بعد.',
        'apk.testSent': 'أُرسل إلى {n} هاتفاً.',
        'apk.testSent1': 'أُرسل إلى هاتف واحد.',
        'apk.testSent2': 'أُرسل إلى هاتفين.',
        'apk.testSentFew': 'أُرسل إلى {n} هواتف.',
        'apk.testHint': 'إذا لم يصلك شيء خلال دقيقة، فالإشعارات غير مفعّلة على ذلك الهاتف.',

        // ── Run 65 — اجتماعات الطاقم ──
        // Glossary addition: a staff meeting ..... اجتماع الطاقم · plural اجتماعات الطاقم
        // ⚠ NEVER «اجتماع الفريق»: الفريق is a manager's OWN team since Run 24
        // (مدير الفريق / فريقي), so a teacher would read "a meeting of my
        // manager's team". One term everywhere — the pushes (notify.js) and the
        // classroom welcome (staffmeetings.js WELCOME) say الطاقم too
        // (reviewer amendment A9). No digit in any value; no value ends on a
        // Latin token followed by a stop (the wrap trap — allow-list EMPTY);
        // تعذّر with the shadda, the spelling this file uses.
        'mtg.heading': 'اجتماعات الطاقم',
        'mtg.by': 'بدعوة من {name}',
        'mtg.with': 'مع {names}',
        'mtg.nameSep': '، ',
        'mtg.join': 'انضم إلى الاجتماع',
        'mtg.joining': 'جارٍ الانضمام…',
        'mtg.open': 'افتح الاجتماع ↗',
        'mtg.opensAt': 'يُفتح الدخول الساعة {time}',
        'mtg.live': 'جارٍ الآن',
        'mtg.ended': 'انتهى',
        'mtg.cancelled': 'أُلغي',
        'mtg.missed': 'لم يُعقد',
        'mtg.recorded': 'يُسجَّل هذا الاجتماع.',
        'mtg.notRecorded': 'لا يُسجَّل هذا الاجتماع.',
        'mtg.recording': 'التسجيل',
        'mtg.watch': 'شاهد التسجيل ↗',
        'mtg.preparing': 'يجري تجهيز التسجيل.',
        'mtg.notKept': 'لم يُحفظ تسجيل لهذا الاجتماع.',
        'mtg.linkWarn': 'يستطيع أي شخص لديه هذا الرابط مشاهدة التسجيل، فلا تشاركه إلا عن قصد.',
        'mtg.notes': 'ملاحظات',
        'mtg.err.cancelled': 'أُلغي هذا الاجتماع.',
        'mtg.err.tooEarly': 'لم يُفتح الاجتماع بعد.',
        'mtg.err.ended': 'انتهى وقت هذا الاجتماع.',
        'mtg.err.roomDown': 'تعذّر الوصول إلى قاعة الاجتماع الآن، حاول مرة أخرى بعد قليل.',
        'mtg.err.crossSite': 'تعذّر فتح الاجتماع من هنا. أعد تحميل الصفحة ثم حاول مرة أخرى.',
        'mtg.err.rateLimited': 'محاولات كثيرة. انتظر دقيقة ثم حاول مرة أخرى.',
        'mtg.err.generic': 'تعذّر فتح الاجتماع.',

        // ── Run 66 — مشاركة الشاشة تحتاج إلى حاسوب ──
        // Browser names stay Latin inside the Arabic sentence (the shipped
        // apk.* precedent); both sentences end on an Arabic word + stop, so the
        // wrap trap cannot occur; no digit, no brand.
        'share.needsComputer': 'مشاركة الشاشة متاحة من الحاسوب فقط. لتشارك شاشتك، ادخل من متصفح Chrome أو Edge أو Firefox أو Safari على حاسوب محمول أو مكتبي.',

        'login.title': 'Jam3ah – تسجيل الدخول',
        'login.heading': 'تسجيل الدخول',
        'login.subtitle': 'معلمو Jam3ah',
        'login.username': 'اسم المستخدم',
        'login.password': 'كلمة المرور',
        'login.submit': 'دخول',
        'login.invalid': 'اسم المستخدم أو كلمة المرور غير صحيحة',
        'login.connection': 'خطأ في الاتصال',
        'login.disabled': 'تم إيقاف تسجيل دخولك إلى البوابة. تواصل مع الإدارة.',

        // ══════════════ Run 24 — لوحة مدير الفريق (mgr.*) ══════════════
        // The glossary above, extended for the third principal:
        //   team manager ............ مدير الفريق
        //   my team ................. فريقي
        //   tasks (the To-do tab) ... المهام
        //   confirm / decline ....... تأكيد / اعتذار   (the manager ANSWERS an
        //                             ask; الرفض stays the teacher's own verb)
        //   teacher change (a swap) . تبديل المعلم
        //   rating .................. التقييم
        //   portal login ............ حساب الدخول
        // `Jam3ah` is Latin here too (owner ruling) and never ends an Arabic
        // clause, so no period can be dragged to the wrong edge.
        'mgr.app.title': 'Jam3ah — مدير الفريق',
        'mgr.app.description': 'فريقك، وحصصهم، وأرباحك.',
        'mgr.app.brandSub': 'مدير الفريق',
        'mgr.app.foot': 'Jam3ah · لوحة مدير الفريق',
        'mgr.boot.loading': 'جارٍ تحميل لوحتك…',

        'mgr.gate.notManagerTitle': 'هذا ليس حساب مدير فريق',
        'mgr.gate.notManagerBody': 'هذا الحساب ليس حساب مدير فريق.',
        'mgr.gate.openHome': 'انتقل إلى صفحتك',
        'mgr.gate.disabledTitle': 'الحساب غير مفعّل',
        'mgr.gate.disabledBody': 'حساب مدير الفريق الخاص بك غير مفعّل. تواصل مع الإدارة.',
        'mgr.gate.loginDisabled': 'تم إيقاف تسجيل دخولك إلى لوحة مدير الفريق. تواصل مع الإدارة.',
        'mgr.gate.loadFailTitle': 'تعذّر تحميل لوحتك',

        'mgr.tabs.todo': 'المهام',
        'mgr.tabs.team': 'فريقي',
        'mgr.tabs.sessions': 'الحصص',
        'mgr.tabs.chats': 'المحادثات',
        'mgr.tabs.earnings': 'أرباحي',

        // ── المهام ──
        'mgr.todo.lead': 'حصص تنتظر ردك. حدّد من سيدرّسها، أو اعتذر عنها.',
        'mgr.todo.loading': 'جارٍ تحميل المهام…',
        'mgr.todo.empty': 'لا شيء ينتظر ردك الآن.',
        'mgr.todo.emptyHint': 'كل ما يحتاج ردك يظهر هنا تلقائياً، ويختفي عندما يتم الرد عليه، أو تسحبه الإدارة، أو ينتهي وقته.',
        'mgr.todo.labelOffer': 'حصة جديدة',
        'mgr.todo.labelApproval': 'حصة حجزتها الإدارة',
        'mgr.todo.labelSwap': 'طلب تبديل معلم',
        'mgr.todo.whenTeacherPicks': 'سيختار المعلم الوقت بنفسه.',
        'mgr.offer.studentPicked': 'الطالب اختار هذا المعلم وهذا الوقت',
        'mgr.offer.swapDropsPick': 'إذا أسندت هذه الحصة إلى شخص آخر، يُلغى الوقت الذي اختاره الطالب ويرسل المعلم الجديد أوقاته.',
        'mgr.todo.subject': 'المادة',
        'mgr.todo.level': 'المرحلة',
        'mgr.level.primary': 'ابتدائي',
        'mgr.level.middle': 'متوسط',
        'mgr.level.high': 'ثانوي',
        'mgr.level.university': 'جامعي',
        'mgr.level.adult': 'بالغ',
        'mgr.level.other': 'أخرى',
        'mgr.todo.suggested': 'المعلم المقترح',
        'mgr.todo.reasonAi': 'اقترحه نظام Jam3ah',
        'mgr.todo.reasonStaff': 'اختارته الإدارة',
        'mgr.todo.reasonDeclined': 'اعتذر معلمك عن هذه الحصة',
        'mgr.todo.reasonAwaitingStaff': 'بانتظار رد الإدارة',
        'mgr.todo.note': 'ملاحظته: {note}',
        'mgr.todo.expires': 'الرجاء الرد قبل {when}',
        'mgr.todo.reassigns': 'عدد مرات تغيير المعلم المتبقية: {n}',
        'mgr.todo.assign': 'من سيدرّس هذه الحصة؟',
        'mgr.todo.confirm': 'تأكيد',
        'mgr.todo.decline': 'اعتذار',
        'mgr.todo.declineTitle': 'ما سبب الاعتذار؟',
        'mgr.todo.declinePh': 'مثال: لا يوجد أحد متاح في فريقي',
        'mgr.todo.declineSend': 'إرسال الاعتذار',
        'mgr.todo.errNote': 'اكتب سبباً مختصراً أولاً.',
        'mgr.todo.errTeacher': 'اختر معلماً أولاً.',
        'mgr.todo.okConfirm': 'تم التأكيد.',
        'mgr.todo.okDecline': 'تم إرسال اعتذارك إلى الإدارة.',
        'mgr.todo.warnHours': '{name} لم يحدد ساعات عمله بعد — لا يمكن حجز حصص له حتى يحددها.',
        'mgr.todo.warnLogin': '{name} ليس لديه حساب دخول بعد. أنشئ له حساباً من "فريقي".',
        'mgr.todo.hoursUnset': 'عدد المعلمين الذين لم يحددوا ساعات عملهم بعد: {n}',
        'mgr.todo.hoursUnsetHint': 'لا يمكن حجز حصص لهم حتى يحددوا ساعاتهم بأنفسهم — ولا يمكنك تحديدها نيابةً عنهم.',
        'mgr.todo.hoursUnsetAction': 'افتح فريقي',
        'mgr.todo.swapWaiting': 'بانتظار موافقة الإدارة على هذا التبديل.',
        'mgr.todo.swapPair': 'من {from} إلى {to}',
        'mgr.todo.swapWithdraw': 'سحب الطلب',
        'mgr.todo.swapWithdrawConfirm': 'سحب طلب تبديل المعلم؟ تبقى الحصة كما هي تماماً.',
        'mgr.todo.okWithdraw': 'تم سحب الطلب.',
        // ── Run 73 — طلب يُعرض على عدة معلمين: يسلّمه المدير لأحد معلمي فريقه أو يجيب عنه بنفسه ──
        'mgr.todo.answerMyself': 'أختار المدة والأوقات بنفسي',
        'mgr.todo.whichTeacher': 'من المعلم الذي سيدرّسها؟',
        'mgr.todo.letTeacherPick': 'أرسله إلى المعلم ليختار',
        'mgr.todo.sendAnswer': 'أرسل إجابتي',
        'mgr.todo.teacherByWhatsapp': 'ليس لديه حساب في البوابة — سيصله الطلب عبر واتساب.',
        'mgr.todo.cannotReach': 'ليس لديه حساب في البوابة ولا رقم واتساب — اختر الأوقات بنفسك.',
        'mgr.todo.noHoursPickTimes': 'لم يحدّد ساعات عمله بعد — اختر أوقاتاً تعرف أنه متاح فيها.',

        // ── فريقي ──
        'mgr.team.lead': 'معلمو فريقك. لا يُحفظ لدى Jam3ah سوى الاسم والمواد.',
        'mgr.team.loading': 'جارٍ تحميل فريقك…',
        'mgr.team.empty': 'لا يوجد معلمون في فريقك بعد. أضف أول معلم.',
        'mgr.team.add': '+ إضافة معلم',
        'mgr.team.name': 'الاسم',
        'mgr.team.namePh': 'الاسم الكامل',
        'mgr.team.subjects': 'المواد',
        'mgr.team.subjectsPh': 'مثال: رياضيات، فيزياء',
        'mgr.team.save': 'حفظ',
        'mgr.team.edit': 'تعديل',
        'mgr.team.added': 'تمت الإضافة.',
        'mgr.team.saved': 'تم الحفظ.',
        'mgr.team.errName': 'اكتب اسم المعلم أولاً.',
        'mgr.team.off': 'موقوف',
        'mgr.team.turnOff': 'إيقاف',
        'mgr.team.turnOn': 'تفعيل',
        'mgr.team.turnOffConfirm': 'إيقاف هذا المعلم؟ تبقى حصصه وسجلّه كما هي، لكنه يتوقف عن استقبال حصص جديدة.',
        // Run 45 (T2). Every Jam3ah here is followed by an Arabic word, never
        // by a full stop — the `.Safari` wrap trap. المعلم without shadda, this
        // dictionary's own spelling.
        'mgr.team.remove': 'إزالة من فريقي',
        'mgr.team.removeConfirm': 'إزالة هذا المعلم من فريقك؟ سيعود إلى Jam3ah مباشرةً. الحصص التي درّسها معك تبقى لك، أما حصصه من الآن فتكون مع Jam3ah مباشرةً.',
        'mgr.team.removeUpcoming': 'لديه حصص محجوزة قادمة. تبقى محجوزة، ومن الآن تتولاها Jam3ah مباشرةً.',
        'mgr.team.removed': 'لم يعد هذا المعلم ضمن فريقك.',
        'mgr.team.hoursOk': 'حدّد ساعات عمله',
        'mgr.team.hoursNone': 'أجاب: لا توجد لديه ساعات عمل ثابتة',
        'mgr.team.hoursUnset': 'لم يحدد ساعات عمله بعد',
        'mgr.team.nudge': 'ذكّره',
        'mgr.team.nudgeSent': 'تم إرسال التذكير.',
        'mgr.team.nudgeNoLogin': 'ليس لديه حساب دخول بعد — أنشئ له حساباً أولاً.',
        'mgr.team.login': 'حساب الدخول',
        'mgr.team.loginNone': 'لا يوجد حساب دخول',
        'mgr.team.loginOn': 'حساب الدخول مفعّل',
        'mgr.team.loginOff': 'حساب الدخول موقوف',
        'mgr.team.loginCreate': 'إنشاء حساب دخول',
        'mgr.team.loginReset': 'تغيير كلمة المرور',
        'mgr.team.loginDisable': 'إيقاف حساب الدخول',
        'mgr.team.loginEnable': 'تفعيل حساب الدخول',
        'mgr.team.loginUser': 'اسم المستخدم',
        'mgr.team.loginPass': 'كلمة المرور',
        'mgr.team.loginCreateSend': 'إنشاء',
        'mgr.team.loginResetSend': 'تغيير',
        'mgr.team.loginOnce': 'اكتبها الآن — تظهر مرة واحدة فقط ولا يمكن استرجاعها.',
        'mgr.team.loginErr': 'أدخل اسم المستخدم وكلمة المرور.',
        'mgr.team.loginCreated': 'تم إنشاء حساب الدخول.',
        'mgr.team.loginResetOk': 'تم تغيير كلمة المرور.',
        'mgr.team.rating': 'التقييم',
        'mgr.team.ratingNone': 'لا توجد تقييمات بعد',
        'mgr.team.hoursTaught': 'ساعات التدريس',
        'mgr.team.sessions': 'الحصص',
        'mgr.team.skills': 'المواد ومستوى الإتقان',
        'mgr.team.confHigh': 'متقن',
        'mgr.team.confMid': 'جيد',
        'mgr.team.confLow': 'مبتدئ',
        'mgr.team.open': 'فتح',
        'mgr.team.upcoming': 'الحصص القادمة',
        'mgr.team.past': 'الحصص السابقة',
        'mgr.team.noUpcoming': 'لا توجد حصص محجوزة بعد.',
        'mgr.team.noPast': 'لا توجد حصص سابقة بعد.',

        // ── الحصص ──
        'mgr.sess.lead': 'كل الحصص التي يدرّسها فريقك.',
        'mgr.sess.loading': 'جارٍ تحميل الحصص…',
        'mgr.sess.emptyUpcoming': 'لا توجد حصص محجوزة بعد.',
        'mgr.sess.emptyPast': 'لا توجد حصص سابقة بعد.',
        'mgr.sess.teacher': 'المعلم',
        'mgr.sess.awaitingYou': 'بانتظار ردك',
        'mgr.sess.awaitingTeacher': 'بانتظار رد المعلم',
        'mgr.sess.swap': 'تبديل المعلم',
        'mgr.sess.swapLead': 'اطلب من الإدارة نقل هذه الحصة إلى معلم آخر من فريقك. لا يتم التبديل إلا بموافقتهم.',
        'mgr.sess.swapTo': 'المعلم الجديد',
        'mgr.sess.swapReason': 'السبب',
        'mgr.sess.swapReasonPh': 'مثال: مسافر',
        'mgr.sess.swapSend': 'إرسال الطلب',
        'mgr.sess.swapSent': 'تم إرسال الطلب إلى الإدارة.',
        'mgr.sess.swapPending': 'هناك طلب تبديل بانتظار رد الإدارة.',
        'mgr.trial': 'حصة تجريبية',
        'mgr.sess.errSwapReason': 'اكتب سبباً مختصراً أولاً.',
        'mgr.sess.errSwapTeacher': 'اختر المعلم الجديد أولاً.',

        // ── المحادثات ──
        'mgr.chat.lead': 'محادثات معلميك مع طلابهم. يمكنك قراءتها فقط، ولا يمكنك الكتابة هنا.',
        'mgr.chat.loading': 'جارٍ تحميل المحادثات…',
        'mgr.chat.empty': 'لا توجد محادثات بعد.',
        'mgr.chat.readOnly': 'للقراءة فقط — تبقى الردود بين المعلم وطالبه.',
        'mgr.chat.pair': '{who} · {name}',
        'mgr.chat.noMessages': 'لا توجد رسائل في هذه المحادثة بعد.',
        'mgr.chat.attachment': 'مرفق',
        'mgr.chat.teacherUnread': 'عدد الرسائل التي لم يقرأها معلموك بعد: {n}',
        'mgr.chat.deleted': 'حساب محذوف',

        // ── أرباحي ──
        'mgr.earn.lead': 'ما تدفعه لك Jam3ah مقابل الحصص التي يدرّسها فريقك.',
        // (Run 28 / B16 — bound above: the console's own hint, because a
        // manager never teaches.)
        'mgr.earn.bundleHint': 'بعض الطلاب يدفعون عبر باقة ساعات اشتروها مسبقاً. الساعة التي يدرّسها فريقك من باقة تُدفع لك بالأجر الموضّح أدناه بدلاً من أجرك المعتاد، وكل ساعة أخرى تُدفع بأجرك المعتاد.',

        'mgr.login.subtitle': 'مديرو فرق Jam3ah',

        // ── Run 70 — الجولة التعريفية (bound above) ──
        'tour.next': 'التالي',
        'tour.finish': 'إنهاء',
        'tour.close': 'إغلاق',
        'tour.ribbon': 'مثال توضيحي — ليست بياناتك الحقيقية',
        'tour.progress': 'تقدّم الجولة',
        'tour.againChip': 'اعرض الجولة',
        'tour.againTitle': 'اعرض الجولة مرة أخرى',
        'tour.t.welcome.title': 'أهلاً بك في صفحتك على Jam3ah',
        'tour.t.welcome.body': 'إليك جولة سريعة على بيانات تجريبية: طالب وحصص وأوقات وهمية. لا شيء هنا حقيقي، ولا يُرسَل أي شيء.',
        'tour.t.tabs.title': 'تبويباتك',
        'tour.t.tabs.body': 'حصصي، والرسائل، وأرباحي، وساعات عملي.',
        'tour.t.tabs.bodyManaged': 'حصصي، والرسائل، وساعات عملي.',
        'tour.t.offer.title': 'عرض حصة',
        'tour.t.offer.body': 'عندما يطلب طالب حصة، يظهر العرض هنا مع مواد الطالب. افتح الملفات لترى ما يحتاجه.',
        'tour.t.duration.title': 'كم ستستغرق الحصة؟',
        'tour.t.duration.body': 'حدّد المدة التي تحتاجها الحصة — فأوقاتك المتاحة تعتمد عليها.',
        'tour.t.times.title': 'اعرض أوقاتك',
        'tour.t.times.body': 'اختر الأوقات التي تستطيع التدريس فيها من ساعات عملك، ويختار الطالب واحداً منها.',
        'tour.t.send.title': 'أرسل أو ارفض',
        'tour.t.send.body': 'اضغط «اعرض هذه الأوقات» لإرسالها، أو ارفض إن لم تكن الحصة مناسبة لك.',
        'tour.t.approve.title': 'وافق على حصة محجوزة',
        'tour.t.approve.body': 'أحياناً تحجز لك الإدارة حصة. وافق عليها لتأكيدها — ولا يُبلَّغ الطالب إلا حينها.',
        'tour.t.sessions.title': 'حصصك',
        'tour.t.sessions.body': 'حصصك القادمة والسابقة، وتحتها تقويم شهري.',
        'tour.t.join.title': 'ادخل حصتك',
        'tour.t.join.body': 'قبيل بدء الحصة، اضغط «انضم» ووافق على شروط المعلم، فتدخل قاعة الحصة.',
        'tour.t.copy.title': 'رابطك الخاص',
        'tour.t.copy.body': 'يمنحك «نسخ الرابط» رابط دخولك الخاص — استخدمه لفتح الحصة على الكمبيوتر، فمشاركة الشاشة تعمل من الكمبيوتر فقط.',
        'tour.t.length.title': 'بعد الحصة',
        'tour.t.length.body': 'قد نسألك عن المدة الفعلية للحصة. أجب بضغطة واحدة — فهذا يُبقي السجلات دقيقة.',
        'tour.t.messages.title': 'الرسائل',
        'tour.t.messages.body': 'تواصل مع إدارة Jam3ah ومع طلابك: نصوص وملفات ورسائل صوتية.',
        'tour.t.messages.bodyManaged': 'تواصل مع إدارة Jam3ah ومع طلابك: نصوص وملفات ورسائل صوتية. ويمكن لمدير فريقك أيضاً الاطّلاع على محادثاتك مع الطلاب.',
        'tour.t.earnings.title': 'أرباحي',
        'tour.t.earnings.body': 'ما كسبته، وما حُوِّل إليك، وما زال معلّقاً.',
        'tour.t.pay.title': 'مستحقاتك',
        'tour.t.pay.body': 'يسوّي مدير فريقك مستحقاتك، لذلك لا تعرض هذه الصفحة أي مبالغ.',
        'tour.t.hours.title': 'ساعات عملي',
        'tour.t.hours.body': 'حدّد الساعات التي تعمل فيها عادةً وأضف أيام إجازتك. ويحجز الطلاب حصصك ضمن هذه الساعات.',
        'tour.t.chips.title': 'اللغة والإشعارات',
        'tour.t.chips.body': 'من هنا تغيّر اللغة وتشغّل الإشعارات على هذا الجهاز.',
        'tour.t.chips.bodyApp': 'من هنا تغيّر اللغة.',
        'tour.t.final.title': 'أعد الجولة متى شئت',
        'tour.t.final.body': 'اضغط «اعرض الجولة» هنا متى أردت مشاهدتها مجدداً.',
        'mgr.tour.welcome.title': 'أهلاً بك في لوحة فريقك',
        'mgr.tour.welcome.body': 'إليك جولة سريعة على بيانات تجريبية: فريق وحصص وأوقات وهمية. لا شيء هنا حقيقي، ولا يُرسَل أي شيء.',
        'mgr.tour.tabs.body': 'المهام، وفريقي، والحصص، والمحادثات، وأرباحي.',
        'mgr.tour.tabs.bodyNoEarn': 'المهام، وفريقي، والحصص، والمحادثات.',
        'mgr.tour.offer.title': 'حصة لفريقك',
        'mgr.tour.offer.body': 'عندما تُعرض حصة على أحد معلميك، تصلك أنت أولاً. أكّدها، أو اختر معلماً آخر من فريقك.',
        'mgr.tour.decline.title': 'أو ارفضها',
        'mgr.tour.decline.body': 'إن لم يستطع أحد من فريقك تولّيها، ارفضها مع ذكر السبب — وستجد الإدارة معلماً آخر.',
        'mgr.tour.approval.title': 'حصة حجزتها الإدارة',
        'mgr.tour.approval.body': 'قد تحجز الإدارة أيضاً أحد معلميك في وقت محدد، فتؤكدها أو ترفضها بالطريقة نفسها.',
        'mgr.tour.team.title': 'فريقي',
        'mgr.tour.team.body': 'معلموك، وهل حدّدوا ساعات عملهم. لا يمكن حجز معلم لم يحدّد ساعاته — ذكّره من هنا.',
        'mgr.tour.classes.title': 'حصص فريقك',
        'mgr.tour.classes.body': 'كل حصص فريقك. ولنقل حصة إلى معلم آخر، اطلب ذلك من الإدارة — ويتم النقل بعد موافقتهم.',
        'mgr.tour.chats.title': 'المحادثات',
        'mgr.tour.chats.body': 'اطّلع على محادثات معلميك مع طلابهم. يمكنك قراءتها دون الكتابة فيها.',
        'mgr.tour.earnings.body': 'ما كسبه لك فريقك، وما حُوِّل إليك، وما زال معلّقاً.',
        'tour.fx.student': 'سارة',
        'tour.fx.student2': 'يوسف',
        'tour.fx.subject': 'الإحصاء',
        'tour.fx.subject2': 'الفيزياء',
        'tour.fx.teacher1': 'أ. نورة',
        'tour.fx.teacher2': 'أ. فهد',
        'tour.fx.teacher3': 'أ. ريم',
        'tour.fx.studentMsg': 'مرحباً! أرفقت التمارين التي أواجه فيها صعوبة.',
        'tour.fx.officeMsg': 'هل يمكنك تولّي هذه الحصة؟',
    };

    // ══════════════ State ══════════════

    function readStored() {
        try {
            var v = window.localStorage.getItem(STORE_KEY);
            if (v === 'ar' || v === 'en') return v;
        } catch (e) { /* private mode, disabled storage */ }
        return null;
    }
    // D-A3: ALWAYS Arabic first, whatever the device language says. The <head>
    // of index.html and of admin-login.html resolves this synchronously before
    // the first paint and leaves the answer on window.__JAM3AH_LANG; reading it
    // here keeps the two from ever disagreeing.
    var current = (window.__JAM3AH_LANG === 'en' || window.__JAM3AH_LANG === 'ar')
        ? window.__JAM3AH_LANG
        : (readStored() || 'ar');

    var DICTS = { en: EN, ar: AR };
    function lang() { return current; }
    function isRTL() { return current === 'ar'; }
    // Pinned locale for every Arabic date/time the portal prints.
    // Probed on this machine (Node 24.16 / Chromium): bare "ar" happens to emit
    // Latin digits TODAY, and "ar-KW" emits Arabic-Indic ones. An ICU update
    // could flip either. "-u-nu-latn" pins Latin digits so a teacher never has
    // to decode ٠١٢ to read his own class time.
    function locale() { return current === 'ar' ? 'ar-KW-u-nu-latn' : 'en-GB'; }

    // ══════════════ Bidi isolation (amendment A1) ══════════════
    // No-op in English — by construction, not by assertion: the English string
    // that comes out is the same value that went in.
    function iso(s) {
        if (current !== 'ar') return s;
        if (s == null || s === '') return s;
        return FSI + String(s) + PDI;
    }
    // Same isolation, named for what a formatter did NOT produce: a student
    // name, a busy-time reason, a free-text note — anything user-authored that
    // lands inside one of our sentences.
    var bdi = iso;

    // LEFT-TO-RIGHT ISOLATE (U+2066), for the one kind of string whose
    // STRUCTURE is left-to-right whatever script it is written in: a file name.
    // iso()/bdi() take the direction from the text's own first strong
    // character, which sends an Arabic file name right-to-left and carries its
    // ".pdf" to the wrong end. Also a no-op in English.
    function ltr(s) {
        if (current !== 'ar') return s;
        if (s == null || s === '') return s;
        return '\u2066' + String(s) + '\u2069';
    }

    // ══════════════ A list of names (Run 71 F2) ══════════════
    // The "With: Sara Ali, Omar" line under a group class (sess.withNames), on the
    // portal AND the console: the one list of names either page puts inside a
    // sentence, so the rule lives HERE, once, and no call site joins a list itself.
    //   English: the names joined by ", " (sess.nameSep) — exactly the value the
    //   shipped `.join(', ')` produced, so the English line cannot move.
    //   Arabic: EVERY name in its own isolate (iso → FSI…PDI), joined by «، », and
    //   the whole list inside ONE right-to-left isolate. Both halves are needed:
    //     · the shipped shape — one isolate around "Sara Ali, عمر" — takes its
    //       direction from the FIRST name, so a Latin first name laid the list out
    //       left-to-right and an Arabic reader met the names in reverse order;
    //     · t() wraps every value in FSI, and an FSI holding only isolates and
    //       commas finds no strong character and resolves LEFT-to-right, so the
    //       per-name isolates without the outer RLI reverse EVERY list, an
    //       Arabic-first one included.
    // The Run 65 staff-meeting card (meetings.js fmtNames) follows the same rule.
    // Built with fromCharCode on purpose: an invisible literal is unreviewable.
    var RLI = String.fromCharCode(0x2067);   // RIGHT-TO-LEFT ISOLATE
    function nameList(names) {
        var list = [];
        (Array.isArray(names) ? names : []).forEach(function (n) {
            var s = String(n == null ? '' : n).trim();
            if (s) list.push(s);
        });
        if (!list.length) return '';
        var sep = t('sess.nameSep');
        if (current !== 'ar') return list.join(sep);
        return RLI + list.map(function (n) { return iso(n); }).join(sep) + PDI;
    }

    // ══════════════ t() ══════════════

    var missedOnce = {};   // one console.error per missing key, not per render
    function report(key) {
        if (missedOnce[key]) return;
        missedOnce[key] = 1;
        try { console.error('[i18n] missing key', key, '(' + current + ')'); } catch (e) { /* */ }
    }

    // Values are interpolated in ONE pass (a value containing "{x}" can never be
    // re-substituted) and each is isolated when the page is RTL — so a name, a
    // count or a time can never reorder the sentence around it. A value may
    // carry balanced INLINE markup (<b>, <strong>); the isolate characters sit
    // outside the tags, which is exactly where bidi wants them.
    function interp(s, vars) {
        if (!vars) return s;
        return s.replace(/\{(\w+)\}/g, function (m, k) {
            if (!Object.prototype.hasOwnProperty.call(vars, k)) return m;
            var v = vars[k];
            v = (v == null) ? '' : String(v);
            return (current === 'ar' && v !== '') ? FSI + v + PDI : v;
        });
    }

    function t(key, vars) {
        var d = DICTS[current] || EN;
        var s = d[key];
        if (s === undefined || s === '') { report(key); return '⟦' + key + '⟧'; }
        return interp(s, vars);
    }
    // t('x_one' | 'x_other') by count — mechanism (b) in this file's header.
    // English has the real plural; the Arabic "other" form is worded so the
    // count never governs the noun, which is what makes it safe for every
    // n >= 2. A COUNTED UNIT (hours, minutes, a tally of times) does not belong
    // here: it takes the <key>/1/2/Few family and countKey() in app.js.
    function tn(base, n, vars) {
        var v = vars || {};
        if (v.n === undefined) v = Object.assign({}, v, { n: n });
        return t(base + (Number(n) === 1 ? '_one' : '_other'), v);
    }

    // ══════════════ Parity ══════════════
    // Rule 1: a key that exists in one language only is a DEFECT, never a silent
    // English fallback. Loud in the console always; fatal under the harness.
    function assertParity() {
        var onlyEn = [], onlyAr = [], empty = [];
        Object.keys(EN).forEach(function (k) {
            if (!Object.prototype.hasOwnProperty.call(AR, k)) onlyEn.push(k);
            else if (AR[k] === '') empty.push(k + ' (ar)');
            if (EN[k] === '') empty.push(k + ' (en)');
        });
        Object.keys(AR).forEach(function (k) {
            if (!Object.prototype.hasOwnProperty.call(EN, k)) onlyAr.push(k);
        });
        var bad = onlyEn.length + onlyAr.length + empty.length;
        if (bad) {
            var msg = '[i18n] parity FAILED — EN only: [' + onlyEn.join(', ')
                + '] · AR only: [' + onlyAr.join(', ')
                + '] · empty: [' + empty.join(', ') + ']';
            try { console.error(msg); } catch (e) { /* */ }
            if (window.__JAM3AH_I18N_STRICT) throw new Error(msg);
        }
        return { ok: !bad, onlyEn: onlyEn, onlyAr: onlyAr, empty: empty, keys: Object.keys(EN).length };
    }

    // ══════════════ Applying the dictionary to the DOM ══════════════
    // The HTML keeps its English text as the literal element content, so the
    // markup stays readable, a reviewer can diff copy, and a JS failure degrades
    // to English rather than to a blank page (plan §B.1).
    //   data-i18n       → textContent
    //   data-i18n-html  → innerHTML (OUR strings only — never user text)
    //   data-i18n-ph      → placeholder
    //   data-i18n-title   → title
    //   data-i18n-aria    → aria-label
    //   data-i18n-content → content  (the <meta name="description">)
    function apply(root) {
        var r = root || document;
        r.querySelectorAll('[data-i18n]').forEach(function (el) {
            el.textContent = t(el.getAttribute('data-i18n'));
        });
        r.querySelectorAll('[data-i18n-html]').forEach(function (el) {
            el.innerHTML = t(el.getAttribute('data-i18n-html'));
        });
        r.querySelectorAll('[data-i18n-ph]').forEach(function (el) {
            el.setAttribute('placeholder', t(el.getAttribute('data-i18n-ph')));
        });
        r.querySelectorAll('[data-i18n-title]').forEach(function (el) {
            el.setAttribute('title', t(el.getAttribute('data-i18n-title')));
        });
        r.querySelectorAll('[data-i18n-aria]').forEach(function (el) {
            el.setAttribute('aria-label', t(el.getAttribute('data-i18n-aria')));
        });
        r.querySelectorAll('[data-i18n-content]').forEach(function (el) {
            el.setAttribute('content', t(el.getAttribute('data-i18n-content')));
        });
        return r;
    }

    // ══════════════ Switching ══════════════
    // Writes the choice, flips <html lang/dir>, and re-fills every static
    // [data-i18n*] node. Dynamic content is re-rendered by the caller (app.js
    // reloads the page after persisting the choice to the server, so a half-
    // translated screen is structurally impossible).
    function setLang(next) {
        var v = (next === 'en') ? 'en' : 'ar';
        current = v;
        window.__JAM3AH_LANG = v;
        try { window.localStorage.setItem(STORE_KEY, v); } catch (e) { /* */ }
        var d = document.documentElement;
        d.setAttribute('lang', v);
        d.setAttribute('dir', v === 'ar' ? 'rtl' : 'ltr');
        apply(document);
        return v;
    }

    function dayNames() {
        return [t('day.sun'), t('day.mon'), t('day.tue'), t('day.wed'),
        t('day.thu'), t('day.fri'), t('day.sat')];
    }

    window.I18N = {
        EN: EN, AR: AR,
        t: t, tn: tn,
        lang: lang, setLang: setLang, isRTL: isRTL, locale: locale,
        iso: iso, bdi: bdi, ltr: ltr, nameList: nameList,
        apply: apply, assertParity: assertParity, dayNames: dayNames,
        STORE_KEY: STORE_KEY,
    };

    assertParity();

    // ⚠ The dictionary must reach the STATIC markup by itself. Leaving this to
    // the consumer means every [data-i18n] label — the tabs, the section
    // headings, the placeholders — silently stays at its English fallback on a
    // normal load, because setLang() only runs when the language CHANGES, and on
    // the ordinary Arabic-already boot it never does. (Caught by the harness
    // check that no English dictionary phrase may appear on an Arabic page.)
    // This file is loaded at the end of <body> by the portal, so the DOM is
    // there; on admin-login.html it is written into <head>, so the readyState
    // branch waits for it.
    function applyNow() { try { apply(document); } catch (e) { /* never take the page down */ } }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', applyNow);
    else applyNow();
})();
