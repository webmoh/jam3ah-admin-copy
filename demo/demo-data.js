/* ═══════════════════════════════════════════════════════════════════════════
   demo-data.js — DEMO DATA ONLY. There is no backend behind this copy.

   The copy is the frontend of the Jam3ah Admin CRM: every list comes from
   /api/... on the real server, which does not exist here, so the pages opened
   with "Failed to load ...". This file answers those GETs from the constant
   objects below, so the sections open with data you can click through.

   Everything in here is invented. Names are letters ("Student A", "Teacher
   One"), phone numbers sit in a reserved demo range (+965 5000 00xx), e-mails
   end in @example.com, and every amount and date is made up. Nothing was
   copied from the live platform.

   It answers GET only, and only for the paths listed in ROUTES. Any other
   request — a POST, a file, an endpoint not listed here — goes to the real
   fetch and fails exactly as it did before. Remove the one <script> tag that
   loads this file and the copy is back to a plain frontend shell.
   ═══════════════════════════════════════════════════════════════════════════ */
(function () {
    'use strict';

    // ── People ───────────────────────────────────────────────────────────────
    var STUDENTS = [
        { id: 1, name: 'Student A', email: 'student.a@example.com', phone: '+965 5000 0001', created_at: '2026-09-02T09:15:00Z', active: true, link_state: 'approved', customer_name: 'Student A' },
        { id: 2, name: 'Student B', email: 'student.b@example.com', phone: '+965 5000 0002', created_at: '2026-09-14T17:40:00Z', active: true, link_state: 'approved', customer_name: 'Student B' },
        { id: 3, name: 'Student C', email: 'student.c@example.com', phone: '+965 5000 0003', created_at: '2026-10-01T11:05:00Z', active: true, link_state: 'approved', customer_name: 'Student C' },
        { id: 4, name: 'Student D', email: 'student.d@example.com', phone: '+965 5000 0004', created_at: '2026-10-19T14:25:00Z', active: true, link_state: 'approved', customer_name: 'Student D' },
        { id: 5, name: 'Student E', email: 'student.e@example.com', phone: '+965 5000 0005', created_at: '2026-11-03T08:50:00Z', active: true, link_state: 'approved', customer_name: 'Student E' },
        { id: 6, name: 'Student F', email: 'student.f@example.com', phone: '+965 5000 0006', created_at: '2026-11-21T19:30:00Z', active: true, link_state: 'pending', customer_name: null },
        { id: 7, name: 'Student G', email: 'student.g@example.com', phone: '+965 5000 0007', created_at: '2026-12-02T10:10:00Z', active: true, link_state: 'approved', customer_name: 'Student G' },
        { id: 8, name: 'Student H', email: 'student.h@example.com', phone: '', created_at: '2026-12-14T16:00:00Z', active: false, link_state: 'none', customer_name: null }
    ];

    var TEACHERS = [
        { id: 101, name: 'Teacher One', subjects: 'Mathematics, Physics', source: 'platform', source_note: '', phone: '+965 5000 0101', email: 'teacher.one@example.com', has_portal_login: true, hours_set_at: '2026-10-04T09:00:00Z', has_working_hours: true, upcoming_count: 6, total_count: 84, rating_count: 21, rating_avg: 4.7, active: true, hourly_rate_kwd: 9, rate_tiers: null, bundle_rates: null },
        { id: 102, name: 'Teacher Two', subjects: 'Chemistry', source: 'platform', source_note: '', phone: '+965 5000 0102', email: 'teacher.two@example.com', has_portal_login: true, hours_set_at: '2026-10-11T09:00:00Z', has_working_hours: true, upcoming_count: 3, total_count: 52, rating_count: 12, rating_avg: 4.4, active: true, hourly_rate_kwd: 10, rate_tiers: null, bundle_rates: null },
        { id: 103, name: 'Teacher Three', subjects: 'English', source: 'imported', source_note: 'Added from the teacher database', phone: '+965 5000 0103', email: 'teacher.three@example.com', has_portal_login: true, hours_set_at: '2026-11-02T09:00:00Z', has_working_hours: true, upcoming_count: 2, total_count: 31, rating_count: 9, rating_avg: 4.9, active: true, hourly_rate_kwd: null, rate_tiers: null, bundle_rates: null },
        { id: 104, name: 'Teacher Four', subjects: 'Biology', source: 'platform', source_note: '', phone: '', email: '', has_portal_login: false, hours_set_at: null, has_working_hours: false, upcoming_count: 0, total_count: 12, rating_count: 3, rating_avg: 4.0, active: false, hourly_rate_kwd: 6.5, rate_tiers: null, bundle_rates: null }
    ];

    // ── Bundles (the package catalogue the teacher form's bundle grid reads) ──
    var BUNDLES = [
        { id: 1, name: 'Quick support', hours: 2,  price_kwd: 32,  active: true },
        { id: 2, name: 'Focus',         hours: 4,  price_kwd: 62,  active: true },
        { id: 3, name: 'Progress',      hours: 8,  price_kwd: 120, active: true },
        { id: 4, name: 'Custom plan',   hours: 20, price_kwd: 250, active: true }
    ];

    var CUSTOMERS = [
        { id: 1, name: 'Student A', phone: '+965 5000 0001', balance_hours: 5.5, balance_kwd: 67.75, total_paid_kwd: 420.0, bundles_count: 2, created_at: '2026-09-02T09:15:00Z' },
        { id: 2, name: 'Student B', phone: '+965 5000 0002', balance_hours: 2.0, balance_kwd: 34.0, total_paid_kwd: 289.0, bundles_count: 1, created_at: '2026-09-14T17:40:00Z' },
        { id: 3, name: 'Student C', phone: '+965 5000 0003', balance_hours: 0, balance_kwd: 0, total_paid_kwd: 170.0, bundles_count: 1, created_at: '2026-10-01T11:05:00Z' },
        { id: 4, name: 'Student D', phone: '+965 5000 0004', balance_hours: 11.0, balance_kwd: 187.0, total_paid_kwd: 510.0, bundles_count: 3, created_at: '2026-10-19T14:25:00Z' },
        { id: 5, name: 'Student E', phone: '+965 5000 0005', balance_hours: 4.5, balance_kwd: 76.5, total_paid_kwd: 255.0, bundles_count: 1, created_at: '2026-11-03T08:50:00Z' },
        { id: 6, name: 'Student F', phone: '+965 5000 0006', balance_hours: 1.5, balance_kwd: 25.5, total_paid_kwd: 85.0, bundles_count: 1, created_at: '2026-11-21T19:30:00Z' }
    ];

    // ── Appointments (the sessions the platform books) ───────────────────────
    function appt(n, student, teacher, starts, subject, status, extra) {
        var a = {
            id: n,
            short_label: '#' + (3000 + n),
            student_name: student,
            teacher_name: teacher,
            starts_at: starts,
            subject: subject,
            status: status,
            meet_link: status === 'completed' || status === 'scheduled' ? 'https://meet.example.com/demo-' + n : null,
            created_by_name: 'Staff A',
            charge_state: status === 'completed' ? 'collected' : 'none',
            charge_kwd: status === 'completed' ? 17 : 0,
            teacher_declined: false,
            trial: false,
            no_show: false,
            len_state: 'ok',
            room_kind: 'meet',
            created_at: starts,
            ends_at: new Date(new Date(starts).getTime() + 60 * 60000).toISOString().replace('.000Z', 'Z')
        };
        if (extra) for (var k in extra) a[k] = extra[k];
        return a;
    }

    var APPOINTMENTS = [
        appt(5, 'Student E', 'Teacher Two', '2026-12-26T17:00:00Z', 'Chemistry', 'scheduled'),
        appt(6, 'Student F', 'Teacher One', '2026-12-27T19:00:00Z', 'Mathematics', 'scheduled'),
        appt(4, 'Student D', 'Teacher Three', '2026-12-24T16:00:00Z', 'English', 'completed', {}),
        appt(3, 'Student C', 'Teacher Two', '2026-12-22T17:00:00Z', 'Chemistry', 'completed', {}),
        appt(2, 'Student B', 'Teacher One', '2026-12-20T20:00:00Z', 'Mathematics', 'completed', { charge_state: 'link', charge_kwd: 17 }),
        appt(1, 'Student A', 'Teacher One', '2026-12-18T18:00:00Z', 'Mathematics', 'completed', {}),
        appt(7, 'Student G', 'Teacher Three', '2026-12-15T15:30:00Z', 'English', 'cancelled', { meet_link: null }),
        appt(8, 'Student A', 'Teacher Two', '2026-12-28T18:00:00Z', 'Physics', 'scheduled', { teacher_declined: false })
    ];

    // ── Session requests (the CRM intake list) ───────────────────────────────
    var SUBMISSIONS = [
        { id: 9001, full_name: 'Student A', subject: 'Mathematics — 2 sessions a week', whatsapp: '+965 5000 0001', status: 'new', assigned_name: null, files_count: 0, created_at: '2026-12-25T10:12:00Z' },
        { id: 9002, full_name: 'Student B', subject: 'Chemistry — exam revision', whatsapp: '+965 5000 0002', status: 'processing', assigned_name: 'Staff A', files_count: 2, created_at: '2026-12-24T18:40:00Z' },
        { id: 9003, full_name: 'Student C', subject: 'English — conversation', whatsapp: '+965 5000 0003', status: 'new', assigned_name: null, files_count: 1, created_at: '2026-12-24T09:05:00Z' },
        { id: 9004, full_name: 'Student D', subject: 'Physics — bundle of 10 hours', whatsapp: '+965 5000 0004', status: 'completed', assigned_name: 'Staff B', files_count: 0, created_at: '2026-12-22T14:30:00Z' },
        { id: 9005, full_name: 'Student E', subject: 'Mathematics — one trial session', whatsapp: '+965 5000 0005', status: 'processing', assigned_name: 'Staff A', files_count: 3, created_at: '2026-12-21T20:15:00Z' },
        { id: 9006, full_name: 'Student F', subject: 'Biology — weekly', whatsapp: '+965 5000 0006', status: 'cancelled', assigned_name: 'Staff B', files_count: 0, created_at: '2026-12-19T11:45:00Z' },
        { id: 9007, full_name: 'Student G', subject: 'English — IELTS preparation', whatsapp: '+965 5000 0007', status: 'new', assigned_name: null, files_count: 1, created_at: '2026-12-18T08:20:00Z' }
    ];

    // ── Request pipeline (the derived session requests) ──────────────────────
    var PIPELINE = [
        { id: 501, kind: 'new', status: 'pending', stored_status: 'pending', stage: 'collected', student_name: 'Student A', student_email: 'student.a@example.com', student_phone: '+965 5000 0001', customer_id: 1, customer_name: 'Student A', customer_phone: '+965 5000 0001', subject: 'Mathematics', preferred_teacher_name: 'Teacher One', preferred_days: 'Sun, Tue', preferred_time: '18:00', note: 'Prefers evening sessions.', created_at: '2026-12-25T10:20:00Z', handled_note: '', handled_by_name: '', handled_at: null, appointment_id: null },
        { id: 502, kind: 'new', status: 'booked', stored_status: 'booked', stage: 'scheduled', student_name: 'Student C', student_email: 'student.c@example.com', student_phone: '+965 5000 0003', customer_id: 3, customer_name: 'Student C', customer_phone: '+965 5000 0003', subject: 'English', preferred_teacher_name: 'Teacher Three', preferred_days: 'Mon', preferred_time: '16:00', note: '', created_at: '2026-12-24T09:10:00Z', handled_note: 'Booked with Teacher Three.', handled_by_name: 'Staff A', handled_at: '2026-12-24T12:00:00Z', appointment_id: 4 },
        { id: 503, kind: 'reschedule', status: 'awaiting', stored_status: 'pending', stage: 'waiting_teacher', student_name: 'Student B', student_email: 'student.b@example.com', student_phone: '+965 5000 0002', customer_id: 2, customer_name: 'Student B', customer_phone: '+965 5000 0002', subject: 'Chemistry', preferred_teacher_name: 'Teacher Two', preferred_days: 'Wed', preferred_time: '17:00', note: 'Needs to move one week.', created_at: '2026-12-23T15:35:00Z', handled_note: '', handled_by_name: '', handled_at: null, appointment_id: 3, appt_awaiting: true },
        { id: 504, kind: 'cancel', status: 'declined', stored_status: 'declined', stage: 'cancelled', student_name: 'Student F', student_email: 'student.f@example.com', student_phone: '+965 5000 0006', customer_id: 6, customer_name: 'Student F', customer_phone: '+965 5000 0006', subject: 'Biology', preferred_teacher_name: 'Teacher Four', preferred_days: '', preferred_time: '', note: '', created_at: '2026-12-20T13:00:00Z', handled_note: 'Teacher is unavailable that week.', handled_by_name: 'Staff B', handled_at: '2026-12-20T17:20:00Z', appointment_id: null },
        { id: 505, kind: 'new', status: 'pending', stored_status: 'pending', stage: 'choosing_teacher', student_name: 'Student G', student_email: 'student.g@example.com', student_phone: '+965 5000 0007', customer_id: 7, customer_name: 'Student G', customer_phone: '+965 5000 0007', subject: 'English — IELTS', preferred_teacher_name: 'Teacher Three', preferred_days: 'Sat', preferred_time: '11:00', note: 'Wants a 6-week plan.', created_at: '2026-12-18T08:30:00Z', handled_note: '', handled_by_name: '', handled_at: null, appointment_id: null }
    ];

    var STATS = { total: 7, today: 2, week: 4, counts: { new: 3, processing: 2, completed: 1, cancelled: 1 } };

    var SUBJECTS = ['Mathematics', 'Physics', 'Chemistry', 'Biology', 'English'];

    // ── Dashboard: the composite the one view reads ──────────────────────────
    // { range, sections } where sections carries one block per dashboard group.
    // Trends are one bucket per day over the 30-day range.
    var DASH = {
        range: { granularity: 'day', from: '2026-11-26', to: '2026-12-25' },
        sections: {
            money: {
                income_kwd: 4820.5, prev_income: 4310.0,
                expenses_kwd: 1285.25, prev_expenses: 1190.0,
                net_kwd: 3535.25, prev_net: 3120.0,
                trend: [
                    { bucket: '2026-12-04', income: 340.0, expenses: 61.79 },
                    { bucket: '2026-12-08', income: 595.0, expenses: 0 },
                    { bucket: '2026-12-11', income: 170.0, expenses: 210.0 },
                    { bucket: '2026-12-15', income: 720.5, expenses: 96.0 },
                    { bucket: '2026-12-18', income: 255.0, expenses: 0 },
                    { bucket: '2026-12-21', income: 1020.0, expenses: 412.46 },
                    { bucket: '2026-12-24', income: 680.0, expenses: 95.0 }
                ],
                by_kind: [
                    { kind: 'session', count: 18, total_kwd: 3100.0 },
                    { kind: 'bundle', count: 4, total_kwd: 1200.0 },
                    { kind: 'extra', count: 3, total_kwd: 520.5 },
                    { kind: 'expense', count: 6, total_kwd: -1285.25 }
                ]
            },
            sessions: {
                hours_range: 42.5, completed_range: 24, prev_completed: 21, crm_completed_range: 2,
                trend: [
                    { bucket: '2026-12-04', completed: 2 },
                    { bucket: '2026-12-08', completed: 3 },
                    { bucket: '2026-12-11', completed: 1 },
                    { bucket: '2026-12-15', completed: 4 },
                    { bucket: '2026-12-18', completed: 2 },
                    { bucket: '2026-12-21', completed: 5 },
                    { bucket: '2026-12-24', completed: 3 }
                ],
                by_weekday: [3, 2, 4, 3, 5, 1, 0],
                by_hour: [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 2, 1, 0, 2, 3, 4, 3, 2, 1, 0, 0, 0, 0, 0]
            },
            customers: {
                trend: [
                    { bucket: '2026-12-04', count: 0 },
                    { bucket: '2026-12-08', count: 1 },
                    { bucket: '2026-12-11', count: 0 },
                    { bucket: '2026-12-15', count: 1 },
                    { bucket: '2026-12-18', count: 0 },
                    { bucket: '2026-12-21', count: 2 },
                    { bucket: '2026-12-24', count: 1 }
                ],
                top_by_hours: [
                    { name: 'Student D', hours: 18.0 },
                    { name: 'Student A', hours: 14.5 },
                    { name: 'Student B', hours: 9.0 }
                ],
                top_by_spend: [
                    { name: 'Student D', kwd: 510.0 },
                    { name: 'Student A', kwd: 420.0 },
                    { name: 'Student B', kwd: 289.0 }
                ]
            },
            requests: {
                trend: [
                    { bucket: '2026-12-04', count: 1 },
                    { bucket: '2026-12-08', count: 0 },
                    { bucket: '2026-12-11', count: 2 },
                    { bucket: '2026-12-15', count: 1 },
                    { bucket: '2026-12-18', count: 1 },
                    { bucket: '2026-12-21', count: 1 },
                    { bucket: '2026-12-24', count: 1 }
                ],
                by_status: { new: 3, processing: 2, completed: 1, cancelled: 1 },
                booked_range: 4, total_range: 7,
                subjects: [
                    { subject: 'Mathematics', count: 3 },
                    { subject: 'English', count: 2 },
                    { subject: 'Chemistry', count: 1 },
                    { subject: 'Biology', count: 1 }
                ]
            }
        }
    };

    // ── What the demo layer answers ──────────────────────────────────────────
    // Lists, one record by id, that record's sub-resources, and the small
    // writes the panels make (assign, status, notes, patches). Everything else
    // — files, exports, anything not listed — still goes to the real fetch and
    // fails exactly as it did before.
    function json(body, status) {
        return Promise.resolve(new Response(JSON.stringify(body), {
            status: status || 200,
            headers: { 'Content-Type': 'application/json' }
        }));
    }
    function merge(base, extra) {
        var o = {}, k;
        for (k in base) o[k] = base[k];
        for (k in extra) if (o[k] === undefined) o[k] = extra[k];
        return o;
    }
    function byId(list, id) {
        for (var i = 0; i < list.length; i++) if (String(list[i].id) === String(id)) return list[i];
        return null;
    }
    function phoneOf(name) {
        var s = STUDENTS.filter(function (x) { return x.name === name; })[0];
        return s ? s.phone : '';
    }
    function apptsOf(name) {
        return APPOINTMENTS.filter(function (a) { return a.student_name === name; });
    }
    function nextId(list) {
        var n = 0;
        list.forEach(function (x) { var v = parseInt(x.id, 10); if (!isNaN(v) && v > n) n = v; });
        return n + 1;
    }
    // The booking form posts MULTIPART (FormData); read its plain string fields
    // so a create made in the panel lands as a real record, not an empty one.
    function readForm(init) {
        var out = {};
        try {
            var fd = init && init.body;
            if (!fd || typeof fd.forEach !== 'function') return out;
            fd.forEach(function (v, k) { if (typeof v === 'string') out[k] = v; });
        } catch (_) { /* ignore */ }
        return out;
    }

    function readBody(init) {
        try {
            if (!init || init.body == null) return null;
            if (typeof init.body === 'string') return JSON.parse(init.body);
            return null;
        } catch (_) { return null; }
    }

    var LISTS = {
        'stats': STATS,
        'dashboard': DASH,
        'submissions': SUBMISSIONS,
        'appointments': APPOINTMENTS,
        'appointments/subjects': SUBJECTS,
        'session-requests': PIPELINE,
        'customers': CUSTOMERS,
        'students': STUDENTS,
        'teachers': TEACHERS,
        'bundles': BUNDLES
    };

    var COLLECTIONS = {
        'submissions': SUBMISSIONS,
        'appointments': APPOINTMENTS,
        'customers': CUSTOMERS,
        'students': STUDENTS,
        'teachers': TEACHERS,
        'session-requests': PIPELINE,
        'bundles': BUNDLES
    };

    // One record, as its panel expects to open it: the list row plus the parts
    // only the detail view reads (files, activity, the student's sessions…).
    var DETAIL = {
        'submissions': function (s) {
            return merge(s, {
                assigned_admin_id: s.assigned_name ? 1 : null,
                participants: [],
                files: [],
                appointments: apptsOf(s.full_name),
                activities: [{
                    type: 'status', from_status: 'new', to_status: s.status,
                    created_at: s.created_at, author: s.assigned_name || 'Staff A'
                }]
            });
        },
        'session-requests': function (r) {
            return merge(r, {
                files: [], notes: [], candidates: [],
                round: { id: null, status: 'none', candidates: [] }
            });
        },
        'appointments': function (a) {
            var t = TEACHERS.filter(function (x) { return x.name === a.teacher_name; })[0];
            var c = CUSTOMERS.filter(function (x) { return x.name === a.student_name; })[0];
            return merge(a, {
                student_whatsapp: phoneOf(a.student_name),
                teacher_phone: t ? t.phone : '',
                teacher_id: t ? t.id : null,
                customer_id: c ? c.id : null,
                submission_id: null,
                audit: [], charge_entries: [], external_links: [], recording_links: [],
                payment_links: [], extra_hours: [], payments: [], activities: [],
                notes: '', discount: null, updated_at: a.created_at,
                hours: 1, price_kwd: a.charge_kwd || 0
            });
        },
        'customers': function (c) {
            return merge(c, {
                appointments: apptsOf(c.name),
                subjects: [], teachers: [], subscriptions: [], submissions: [],
                external_recordings: [], pools: [], activities: [], bundles: [], payments: [], tags: [],
                notes: c.notes || '',
                granted_hours: c.balance_hours || 0, used_hours: 0,
                attended_hours: 0, crm_attended_hours: 0,
                app_account: null,
                credit: { balance_kwd: c.balance_kwd, balance_hours: c.balance_hours }
            });
        },
        'students': function (s) {
            return merge(s, { university: '', has_password: false, portal: null });
        },
        'teachers': function (t) {
            var mine = APPOINTMENTS.filter(function (a) { return a.teacher_name === t.name; });
            return merge(t, {
                created_at: t.created_at || t.hours_set_at || '2026-10-04T09:00:00Z',
                reviews: [], availability: [], ratings: [], contract: {}, cv: null,
                team: [], contract_deliveries: [], rate_history: { rows: [] },
                upcoming: mine.filter(function (a) { return a.status === 'scheduled'; }),
                history: mine.filter(function (a) { return a.status !== 'scheduled'; })
            });
        }
    };

    // A sub-resource read: the shapes the panels ask for by name.
    var SUB = {
        'files': [], 'notes': [], 'tags': [], 'reviews': [], 'candidates': [],
        'bundles': [], 'payments': [], 'availability': [], 'appointments': [],
        'round/candidates': [], 'files/1': []
    };
    function subBody(collection, item, sub) {
        if (Object.prototype.hasOwnProperty.call(SUB, sub)) return SUB[sub];
        if (sub === 'credit') return { balance_kwd: item.balance_kwd || 0, balance_hours: item.balance_hours || 0 };
        if (sub === 'login') return { has_portal_login: !!item.has_portal_login };
        if (sub === 'subject') return { subject: item.subject || '' };
        if (sub === 'round') return { id: null, status: 'none', candidates: [] };
        if (sub === 'university') return { university: '' };
        if (sub === 'contract' || sub === 'cv') return {};
        return {};
    }

    // Top-level shapes that are not a plain list.
    var EXTRA = {
        'customers/balances': function () {
            return CUSTOMERS.map(function (c) {
                return { customer_id: c.id, name: c.name, phone: c.phone, balance_kwd: c.balance_kwd, balance_hours: c.balance_hours };
            });
        },
        'customer-balances': function () { return EXTRA['customers/balances'](); },
        'students/summary': function () {
            return {
                total: STUDENTS.length,
                active: STUDENTS.filter(function (s) { return s.active; }).length,
                linked: STUDENTS.filter(function (s) { return s.link_state === 'approved'; }).length,
                pending: STUDENTS.filter(function (s) { return s.link_state === 'pending'; }).length
            };
        },
        'appointments/pools': [],
        'appointments/availability': [],
        'appointments/trials': [],
        'appointments/quote': { hours: 1, price_kwd: 17, total_kwd: 17 },
        'payment-links': [],
        'ratings': [],
        'app-messages': [],
        'teacher-db': TEACHERS,
        'teacher-availability': [],
        'universities': []
    };

    // ── Install the interceptor ──────────────────────────────────────────────
    var realFetch = window.fetch ? window.fetch.bind(window) : null;
    if (!realFetch) return;

    window.fetch = function (input, init) {
        var method = (init && init.method ? String(init.method) : 'GET').toUpperCase();
        var url = typeof input === 'string' ? input : (input && input.url) || '';
        var m = /\/api\/([^?#]*)/.exec(url);
        if (!m) return realFetch(input, init);
        var path = m[1].replace(/\/+$/, '');
        var seg = path.split('/');
        var c = seg[0];

        // 1. an exact list or composite (reads only: a write to a collection falls
        //    through to step 3, where it creates a record instead of echoing the list)
        if (method === 'GET' && Object.prototype.hasOwnProperty.call(LISTS, path)) return json(LISTS[path]);

        // 2. a top-level shape that is not a list (reads only, like step 1)
        if (method === 'GET' && Object.prototype.hasOwnProperty.call(EXTRA, path)) {
            var v = EXTRA[path];
            return json(typeof v === 'function' ? v() : v);
        }

        // 3. a record, its sub-resources, and the writes on them
        if (Object.prototype.hasOwnProperty.call(COLLECTIONS, c)) {
            var list = COLLECTIONS[c];

            if (seg.length === 1) {                    // the collection itself
                if (method === 'GET') return json(list);
                // A new appointment: built from the form the way the real API builds
                // it (student, teacher, time, charge), and answered in the shape the
                // panel reads — { success, appointment } — so the row renders and the
                // form closes on a real save.
                if (c === 'appointments') {
                    var f = readForm(init);
                    var tHit = TEACHERS.filter(function (t) { return String(t.id) === String(f.teacher_id); })[0];
                    var sHit = SUBMISSIONS.filter(function (x) { return String(x.id) === String(f.submission_id); })[0];
                    var madeA = appt(nextId(list), f.client_name || (sHit && sHit.full_name) || 'Student',
                        (tHit && tHit.name) || 'Teacher One', f.starts_at || new Date().toISOString(),
                        f.subject || (sHit && sHit.subject) || '', 'scheduled', {});
                    var coll = f.charge_collection || '';
                    var rowsA = [];
                    try { rowsA = JSON.parse(f.payment_students || '[]') || []; } catch (_) { rowsA = []; }
                    var paidNow = rowsA.some(function (r) { return ['cash', 'bank', 'deema', 'wamd'].indexOf(r.payment_source) > -1; });
                    var anyLink = rowsA.some(function (r) { return r.payment_source === 'link'; });
                    madeA.charge_state = f.charge_mode === 'none' ? 'none'
                        : (coll === 'link' || anyLink ? 'link' : (paidNow || coll === 'collected' ? 'collected' : 'none'));
                    var amtA = Number(f.payment_total || 0);
                    madeA.charge_kwd = f.charge_mode === 'none' ? 0 : (amtA > 0 ? amtA : 17);
                    if (f.payment_students) madeA.payment_students = f.payment_students;
                    list.unshift(madeA);
                    return json({ success: true, appointment: madeA }, 201);
                }
                var created = merge(readBody(init) || {}, { id: nextId(list) });
                list.unshift(created);
                return json(created, 201);
            }

            var item = byId(list, seg[1]);
            if (!item) return json({ error: 'not_found' }, 404);
            var sub = seg.slice(2).join('/');

            if (!sub) {                                // one record
                if (method === 'GET') return json(DETAIL[c] ? DETAIL[c](item) : item);
                var patch = readBody(init) || {};
                for (var k in patch) item[k] = patch[k];
                return json(DETAIL[c] ? DETAIL[c](item) : item);
            }

            if (method === 'GET') return json(subBody(c, item, sub));

            // a write on a sub-resource: apply what it means, then answer with the record
            var pb = readBody(init) || {};
            if (sub === 'status' && pb.status) item.status = pb.status;
            if (sub === 'assign') item.assigned_name = pb.assigned_name || item.assigned_name || 'Staff A';
            if (sub === 'subject' && pb.subject) item.subject = pb.subject;
            return json(DETAIL[c] ? DETAIL[c](item) : item);
        }

        return realFetch(input, init);
    };
})();

/* teacher-rate-modes.js — DEMO PRESENTATION ONLY.

   The owner settled on two ways to pay a teacher, and no 10% cut:
     1. Same for any group size  — one hourly rate.
     2. Depends on the bundle    — a rate per bundle, on top of a normal rate for the
                                   classes no bundle pays for.
   "Depends on group size" (the 1 / 2 / 3 / 4 / 5+ boxes) and the "Org takes 10% of
   monthly earnings" flag are gone from the panel this copy presents.

   admin.js is a 2.4 MB vendor bundle that is not edited here, so this file hides
   those two controls and the profile's "10% COMMISSION" row wherever the panel
   renders them. Nothing else changes: the form still saves through the same fields
   (hourly_rate_kwd, bundle_rates), and the demo data carries no tiers and no cut.
   Remove the one <script> tag that loads this file and the panel is back to the
   vendor's own form. */
(function () {
    'use strict';

    var root = document.documentElement;
    root.classList.add('jm-two-rate-modes');

    var css = document.createElement('style');
    css.textContent = [
        /* the "Depends on group size" option, in both toggles that offer it */
        '.jm-two-rate-modes #teacherRateModeToggle [data-ratemode="tiers"],',
        '.jm-two-rate-modes #teacherNormalRateModeToggle [data-normalmode="tiers"] { display: none !important; }',
        /* the five per-group-size boxes */
        '.jm-two-rate-modes #teacherRateTiersWrap { display: none !important; }',
        /* the 10% flag and the form-field it sits in */
        '.jm-two-rate-modes .form-field:has(#teacherCommission) { display: none !important; }'
    ].join('\n');
    document.head.appendChild(css);

    /* The profile prints its own "10% COMMISSION" row; hide that row wherever the
       profile is rendered. */
    function hideCommissionRow() {
        var rows = document.querySelectorAll('.detail-row');
        for (var i = 0; i < rows.length; i++) {
            var label = rows[i].querySelector('.detail-label');
            if (label && /10%\s*COMMISSION/i.test(label.textContent)) {
                rows[i].style.display = 'none';
            }
        }
    }

    var pending = null;
    function schedule() {
        if (pending) return;
        pending = setTimeout(function () { pending = null; hideCommissionRow(); }, 120);
    }

    function start() {
        hideCommissionRow();
        new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true });
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
    else start();
})();


/* ═══════════════════════════════════════════════════════════════════════════
   The student's balance card.

   The panel's own customer window prints "Hours balance" and "Money balance" as
   two loose rows, and the "Paid with money" line reads as if it were part of the
   hours left. This block replaces those two rows with one card that adds up:

     - one big number for what is left (hours),
     - the same number split by the kind of hour (normal / each bundle),
     - the money beside it: paid, used, left,
     - the movements underneath, each with its own + / − and the balance after it.

   Every figure on the card is computed from the movement list, so the total and
   the breakdown can never disagree. The movements are demo data; the arithmetic
   is the same arithmetic the real panel would use (granted − used).
   ═══════════════════════════════════════════════════════════════════════════ */
(function () {
    'use strict';

    // customer id → the movements that make up his balance
    var MOVES = {
        1: [
            { date: '16 Oct 2026', what: 'Manual credit — 6.0 h',        pool: 'normal', h: 6.0,  k: 90.000,  kind: 'credit' },
            { date: '19 Oct 2026', what: 'Quick support bundle — 2.0 h', pool: 'quick',  h: 2.0,  k: 32.000,  kind: 'credit' },
            { date: '22 Oct 2026', what: 'Class #2951',                  pool: 'normal', h: -1.5, k: -21.000, kind: 'class' },
            { date: '29 Oct 2026', what: 'Class #2963',                  pool: 'normal', h: -2.0, k: -30.000, kind: 'class' },
            { date: '05 Nov 2026', what: 'Class #2974',                  pool: 'quick',  h: -1.2, k: -19.200, kind: 'class' },
            { date: '12 Nov 2026', what: 'Class #2986',                  pool: 'normal', h: -2.0, k: -30.000, kind: 'class' },
            { date: '18 Nov 2026', what: 'Manual credit — 5.0 h',        pool: 'normal', h: 5.0,  k: 75.000,  kind: 'credit' },
            { date: '20 Nov 2026', what: 'Class #2997',                  pool: 'normal', h: -2.4, k: -36.000, kind: 'class' },
            { date: '24 Nov 2026', what: 'Focus bundle — 2.0 h',         pool: 'focus',  h: 2.0,  k: 24.500,  kind: 'credit' },
            { date: '27 Nov 2026', what: 'Class #3010',                  pool: 'quick',  h: -1.2, k: -19.200, kind: 'class' },
            { date: '03 Dec 2026', what: 'Class #3021',                  pool: 'focus',  h: -2.0, k: -24.500, kind: 'class' },
            { date: '09 Dec 2026', what: 'Manual credit — 4.0 h',        pool: 'normal', h: 4.0,  k: 60.000,  kind: 'credit' },
            { date: '10 Dec 2026', what: 'Class #3033',                  pool: 'normal', h: -2.5, k: -57.500, kind: 'class' },
            { date: '18 Dec 2026', what: 'Class #3044',                  pool: 'normal', h: -1.7, k: -24.350, kind: 'class' },
            { date: '23 Dec 2026', what: 'Quick support bundle — 3.0 h', pool: 'quick',  h: 3.0,  k: 48.000,  kind: 'credit' }
        ]
    };
    var POOL_LABEL = { normal: 'Normal hours', quick: 'Quick support', focus: 'Focus', progress: 'Progress', custom: 'Custom plan' };

    function f3(n) { return Number(n).toFixed(3); }
    function h1(n) { return Number(n).toFixed(1); }

    function summary(moves) {
        var g = 0, u = 0, paid = 0, spent = 0, pools = {};
        moves.forEach(function (m) {
            if (m.h > 0) { g += m.h; paid += m.k; } else { u += -m.h; spent += -m.k; }
            pools[m.pool] = (pools[m.pool] || 0) + m.h;
        });
        return { granted: g, used: u, left: g - u, paid: paid, spent: spent, moneyLeft: paid - spent, pools: pools };
    }

    // The panel's own paid-link flow (acct-new/acct-core.js → store.payLink) writes
    // its hours movements into the store. They are shown here as the same rows, so
    // a bundle granted by a paid link and the class that spent its hours both land
    // on the customer's card.
    var CUST = [];
    function loadCust() {
        try {
            fetch('/api/customers').then(function (r) { return r.json(); }).then(function (d) {
                CUST = Array.isArray(d) ? d : (d.customers || []);
                paint();
                syncListRows();
            }).catch(function () {});
        } catch (e) {}
    }
    function liveMoves(customerId) {
        var S = window.JamAcctNew && window.JamAcctNew.store;
        if (!S || !S.moves || !S.moves.length) return [];
        var cust = CUST.filter(function (c) { return String(c.id) === String(customerId); })[0];
        var name = cust ? cust.name : null;
        if (!name) return [];
        return S.moves.filter(function (m) { return !name || m.customer === name; }).map(function (m) {
            var d = new Date(m.date + 'T00:00:00');
            var label = isNaN(d) ? m.date : ('0' + d.getDate()).slice(-2) + ' ' + ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][d.getMonth()] + ' ' + d.getFullYear();
            return { date: label, what: m.what, pool: m.pool, h: m.h, k: m.k, kind: m.kind };
        });
    }

    // One place both the card and the class form read: the movements of a customer,
    // by name, static demo history first and then whatever the panels wrote.
    window.__jmBalance = {
        movesFor: function (name) {
            var id = null;
            CUST.forEach(function (c) { if (c.name === name) id = c.id; });
            if (id == null) return null;
            return (MOVES[id] || []).concat(liveMoves(id));
        }
    };

    function totalHours(customerId) {
        var moves = (MOVES[customerId] || []).concat(liveMoves(customerId));
        var t = 0;
        moves.forEach(function (m) { t += m.h; });
        return Math.round(t * 10) / 10;
    }

    // The customers list prints its own hours column from the demo record. When the
    // paid-link flow moves hours, the list has to agree with the card.
    function syncListRows() {
        if (!CUST.length) return;
        var rows = document.querySelectorAll('#view-customers tbody tr');
        for (var i = 0; i < rows.length; i++) {
            var id = rows[i].getAttribute('data-id');
            if (!id) {
                var nm = rows[i].querySelector('.td-name');
                var found = nm ? CUST.filter(function (c) { return c.name === nm.textContent.trim(); })[0] : null;
                if (!found) continue;
                id = found.id;
            }
            var t = totalHours(id);
            var cells = rows[i].querySelectorAll('td');
            for (var j = 0; j < cells.length; j++) {
                if (/^\d+(\.\d+)? h$/.test(cells[j].textContent.trim())) {
                    var want = t.toFixed(1) + ' h';
                    if (cells[j].textContent.trim() !== want) cells[j].textContent = want;
                    break;
                }
            }
        }
    }

    function card(customerId, customerName) {
        var moves = (MOVES[customerId] || []).concat(liveMoves(customerId)).sort(function (a, b) { return new Date(a.date) - new Date(b.date); });
        if (!moves.length) return null;
        var s = summary(moves);

        var el = document.createElement('div');
        el.className = 'jm-bal-card';
        el.setAttribute('data-balance-for', String(customerId));

        var poolsHtml = Object.keys(s.pools).map(function (k) {
            var v = s.pools[k];
            var pct = s.left > 0 ? Math.max(0, Math.round(v / s.left * 100)) : 0;
            return '<div class="jm-bal-kv"><span>' + (POOL_LABEL[k] || k) + '</span><b>' + h1(v) + ' h left</b></div>' +
                '<div class="jm-bal-bar"><i style="width:' + pct + '%"></i></div>';
        }).join('') +
            '<div class="jm-bal-kv jm-bal-total"><span>Total</span><b>' + h1(s.left) + ' h left</b></div>';

        var rows = '', hRun = 0, kRun = 0;
        moves.forEach(function (m) {
            hRun += m.h; kRun += m.k;
            rows += '<tr>' +
                '<td>' + m.date + '</td>' +
                '<td>' + m.what + ' <span class="jm-bal-tag">' + (POOL_LABEL[m.pool] || m.pool) + '</span></td>' +
                '<td class="jm-num ' + (m.h > 0 ? 'jm-pos' : 'jm-neg') + '">' + (m.h > 0 ? '+' : '−') + h1(Math.abs(m.h)) + ' h</td>' +
                '<td class="jm-num ' + (m.k > 0 ? 'jm-pos' : 'jm-neg') + '">' + (m.k > 0 ? '+' : '−') + f3(Math.abs(m.k)) + '</td>' +
                '<td class="jm-num">' + h1(hRun) + '</td>' +
                '<td class="jm-num">' + f3(kRun) + '</td></tr>';
        });

        el.innerHTML =
            '<div class="jm-bal-head">' +
                '<div class="jm-bal-big">' + h1(s.left) + ' h<span>left</span></div>' +
                '<div class="jm-bal-formula">' + h1(s.granted) + ' h granted − ' + h1(s.used) + ' h used = ' + h1(s.left) + ' h left</div>' +
            '</div>' +
            '<div class="jm-bal-grid">' +
                '<div class="jm-bal-box"><h4>Hours left, by kind</h4>' + poolsHtml + '</div>' +
                '<div class="jm-bal-box"><h4>Money (KWD)</h4>' +
                    '<div class="jm-bal-kv"><span>Paid</span><b>' + f3(s.paid) + ' KWD</b></div>' +
                    '<div class="jm-bal-kv"><span>Used</span><b>' + f3(s.spent) + ' KWD</b></div>' +
                    '<div class="jm-bal-kv jm-bal-total"><span>Left</span><b class="jm-pos">' + f3(s.moneyLeft) + ' KWD</b></div>' +
                '</div>' +
            '</div>' +
            '<div class="jm-bal-box jm-bal-moves"><h4>Movements</h4>' +
                '<table><thead><tr><th>Date</th><th>Movement</th><th class="jm-num">Hours</th><th class="jm-num">KWD</th><th class="jm-num">Hours left</th><th class="jm-num">KWD left</th></tr></thead>' +
                '<tbody>' + rows + '</tbody></table>' +
            '</div>';

        return el;
    }

    var css = document.createElement('style');
    css.textContent = [
        '.jm-bal-card{margin:0 0 18px;padding:16px 18px;border:1px solid rgba(155,163,194,.14);border-radius:12px;background:rgba(16,20,40,.55)}',
        '.jm-bal-big{font-family:var(--font-display,Outfit),sans-serif;font-size:2.2rem;line-height:1;color:var(--text-primary,#F1F3F9);display:flex;align-items:baseline;gap:8px}',
        '.jm-bal-big span{font-size:.8rem;color:var(--text-muted,#636D8C);font-family:var(--font-body,inherit)}',
        '.jm-bal-formula{font-size:.8rem;color:var(--text-muted,#636D8C);margin:6px 0 14px}',
        '.jm-bal-grid{display:grid;grid-template-columns:1.1fr .9fr;gap:12px}',
        '@media(max-width:760px){.jm-bal-grid{grid-template-columns:1fr}}',
        '.jm-bal-box{border:1px solid rgba(155,163,194,.12);border-radius:10px;padding:12px 14px;background:rgba(10,13,26,.35)}',
        '.jm-bal-box h4{margin:0 0 8px;font-size:.7rem;letter-spacing:.04em;text-transform:uppercase;color:var(--text-muted,#636D8C);font-weight:500}',
        '.jm-bal-kv{display:flex;justify-content:space-between;gap:10px;font-size:.85rem;padding:5px 0;border-bottom:1px dashed rgba(155,163,194,.12)}',
        '.jm-bal-kv:last-child{border-bottom:0}',
        '.jm-bal-kv b{font-variant-numeric:tabular-nums}',
        '.jm-bal-total{color:var(--text-secondary,#9BA3C2)}',
        '.jm-bal-bar{height:5px;border-radius:4px;background:rgba(155,163,194,.15);overflow:hidden;margin:2px 0 8px}',
        '.jm-bal-bar i{display:block;height:100%;background:#7B80D4}',
        '.jm-bal-moves{margin-top:12px;overflow-x:auto}',
        '.jm-bal-moves table{width:100%;min-width:520px;border-collapse:collapse;font-size:.8rem}',
        '.jm-bal-moves th{text-align:left;font-weight:500;color:var(--text-muted,#636D8C);font-size:.66rem;text-transform:uppercase;letter-spacing:.04em;padding:6px 6px;border-bottom:1px solid rgba(155,163,194,.12);white-space:nowrap}',
        '.jm-bal-moves td{padding:6px;border-bottom:1px solid rgba(155,163,194,.07);font-variant-numeric:tabular-nums;white-space:nowrap}',
        '.jm-num{text-align:right}',
        '.jm-pos{color:#22C55E}',
        '.jm-neg{color:#EF4136}',
        '.jm-bal-tag{font-size:.66rem;padding:1px 6px;border-radius:999px;background:rgba(155,163,194,.15);color:var(--text-secondary,#9BA3C2)}'
    ].join('\n');
    document.head.appendChild(css);

    function hideVendorRows(body) {
        var rows = body.querySelectorAll('.detail-row');
        for (var i = 0; i < rows.length; i++) {
            var lab = rows[i].querySelector('.detail-label');
            if (lab && /^(hours balance|money balance)$/i.test(lab.textContent.trim())) rows[i].style.display = 'none';
        }
    }

    function paint() {
        syncListRows();
        var modal = document.getElementById('customerDetailModal');
        if (!modal || !modal.classList.contains('active')) return;
        var body = document.getElementById('custDetailBody');
        if (!body) return;
        var id = modal.dataset.recordId;
        if (!id) return;
        hideVendorRows(body);
        var existing = body.querySelector('.jm-bal-card');
        var sig = String((liveMoves(id) || []).length);
        if (existing && existing.getAttribute('data-balance-for') === String(id) && existing.getAttribute('data-live') === sig) return;
        if (existing) existing.remove();
        var el = card(id, '');
        if (el) {
            el.setAttribute('data-live', sig);
            body.insertBefore(el, body.firstChild);
            // the window's own header badge still prints the old hours — keep it honest
            var badges = modal.querySelectorAll('*');
            var total = totalHours(id).toFixed(1) + ' h';
            for (var bi = 0; bi < badges.length; bi++) {
                var bn = badges[bi];
                if (bn.children.length === 0 && /^\d+(\.\d+)? h$/.test(bn.textContent.trim()) && !el.contains(bn) && !(bn.closest && bn.closest('.jm-g-card'))) bn.textContent = total;
            }
        }
    }

    function start() {
        loadCust();
        paint();
        new MutationObserver(function () {
            if (window.__jmBalPending) return;
            window.__jmBalPending = setTimeout(function () { window.__jmBalPending = null; paint(); }, 120);
        }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'data-record-id'] });
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
    else start();
})();

/* The student's own page now carries his grants (owner decision 2026-12-26: the
   general Subscriptions list has no place of its own). Loaded from here so the
   shell's index.html needs no new tag. */
(function () {
    if (document.querySelector('script[src="/demo/customer-grants.js"]')) return;
    var s = document.createElement('script');
    s.src = 'demo/customer-grants.js?v=7';
    document.head.appendChild(s);
})();

/* The payment source step also goes into the panel's original Appointments form
   (owner decision 2026-12-26). Loaded from here so index.html needs no new tag. */
(function () {
    if (document.querySelector('script[src="/demo/appt-payment-source.js"]')) return;
    var t = document.createElement('script');
    t.src = 'demo/appt-payment-source.js?v=16';
    document.head.appendChild(t);
})();

/* Cancel, no-show and extra time belong on the appointment itself (owner decision
   2026-12-26); Lectures only reads the result. Loaded from here so index.html
   needs no new tag. */
(function () {
    if (document.querySelector('script[src^="/demo/appt-class-actions.js"]')) return;
    var t = document.createElement('script');
    t.src = 'demo/appt-class-actions.js?v=4';
    document.head.appendChild(t);
})();

/* teacher-hour-rates.js — DEMO PRESENTATION ONLY.

   Owner decision (2026-12-26): a teacher's pay for a class that is NOT on a bundle
   is two rates, the same shape as the student's own price — the first hour at the
   first-hour rate, and every hour after it at the extra-hour rate. The panel's
   teacher form carries one "Hourly rate" box there, so this adds the second box,
   keeps both in the demo store (and in localStorage, so they survive a reload),
   and the profile row reads the pair back.

   admin.js is not edited: the vendor's own "Hourly rate" input keeps the
   first-hour rate (so the form still saves through hourly_rate_kwd), and the
   extra-hour rate is the demo store's. Remove the <script> tag that loads this
   file and the form is the vendor's own again. */
(function () {
  'use strict';
  var DEFAULTS = { first: 17, extra: 15 };
  function S() { return window.JamAcctNew && window.JamAcctNew.store; }
  function tch(name) {
    var s = S();
    if (!s || !name) return null;
    return (s.teachers || []).filter(function (t) { return t.name === name; })[0] || null;
  }
  function formName() {
    var t = document.getElementById('teacherFormTitle');
    if (!t) return '';
    return (t.textContent || '').replace(/^\s*(Edit|Add|New)\s+/i, '').trim();
  }
  function panelName() {
    var t = document.getElementById('teacherDetailTitle');
    if (!t) return '';
    return (t.textContent || '').replace(/\s+(Active|Inactive|Suspended|Pending|Archived)\s*$/i, '').trim();
  }
  function save() {
    try {
      var o = {};
      ((S() || {}).teachers || []).forEach(function (t) { o[t.name] = { first: t.first, extra: t.extra }; });
      localStorage.setItem('jmTeacherHourRates', JSON.stringify(o));
    } catch (e) {}
  }
  function num(v, d) { var n = parseFloat(v); return isFinite(n) ? n : d; }

  function paint() {
    var modal = document.getElementById('teacherFormModal');
    var wrap = document.getElementById('teacherRateSingleWrap');
    if (!modal || !wrap || !modal.classList.contains('active')) { window.__jmTchrOpen = ''; return; }
    var lbl = wrap.querySelector('label[for="teacherRate"]');
    if (lbl && lbl.textContent !== 'First hour (KWD/h)') lbl.textContent = 'First hour (KWD/h)';
    var extra = document.getElementById('jmTchrExtra');
    if (!extra) {
      var el = document.createElement('label');
      el.className = 'detail-label';
      el.setAttribute('for', 'jmTchrExtra');
      el.textContent = 'Extra hour (KWD/h)';
      el.style.marginTop = '10px';
      el.style.display = 'block';
      extra = document.createElement('input');
      extra.type = 'number';
      extra.id = 'jmTchrExtra';
      extra.className = 'filter-input no-icon';
      extra.min = '0';
      extra.step = '0.001';
      extra.placeholder = 'Blank = not set';
      var hint = document.createElement('p');
      hint.className = 'field-hint';
      hint.id = 'jmTchrHint';
      hint.textContent = 'For a class that is not on a bundle: the first hour at the first-hour rate, and every hour after it at the extra-hour rate.';
      wrap.appendChild(el);
      wrap.appendChild(extra);
      wrap.appendChild(hint);
      extra.addEventListener('input', function () {
        var t = tch(formName());
        if (t) { t.extra = num(extra.value, t.extra); save(); }
      });
    }
    var nm = formName();
    if (window.__jmTchrOpen !== nm) {
      window.__jmTchrOpen = nm;
      var t = tch(nm);
      var first = t && t.first != null ? t.first : DEFAULTS.first;
      var ex = t && t.extra != null ? t.extra : DEFAULTS.extra;
      var rate = document.getElementById('teacherRate');
      if (rate) rate.value = first;
      extra.value = ex;
    }
  }

  function bind() {
    var rate = document.getElementById('teacherRate');
    if (rate && !rate.__jmTchrBound) {
      rate.__jmTchrBound = true;
      rate.addEventListener('input', function () {
        var t = tch(formName());
        if (t) { t.first = num(rate.value, t.first); save(); }
      });
    }
  }

  function profileRow() {
    var t = tch(panelName());
    if (!t) return;
    var rows = document.querySelectorAll('.detail-row');
    for (var i = 0; i < rows.length; i++) {
      var lab = rows[i].querySelector('.detail-label');
      if (!lab || !/hourly rate/i.test(lab.textContent || '')) continue;
      var val = rows[i].querySelector('.detail-value');
      if (!val) continue;
      var first = t.first != null ? t.first : DEFAULTS.first;
      var ex = t.extra != null ? t.extra : DEFAULTS.extra;
      var txt = Number(first).toFixed(3) + ' first hour · ' + Number(ex).toFixed(3) + ' each extra hour';
      if (val.textContent !== txt) val.textContent = txt;
    }
  }

  function tick() { paint(); bind(); profileRow(); }
  function start() {
    tick();
    new MutationObserver(function () {
      if (window.__jmTchrP) return;
      window.__jmTchrP = setTimeout(function () { window.__jmTchrP = null; tick(); }, 150);
    }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style'] });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
