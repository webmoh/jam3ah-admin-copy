# نسخة محلية من واجهة Jam3ah Admin CRM

نسخة من ملفات **الواجهة الأمامية فقط** (HTML / CSS / JS / أيقونات) لموقع
https://jam3ahadmin-production.up.railway.app/

اتسحبت يوم **25 ديسمبر 2026** بقراءة فقط (بدون تسجيل دخول وبدون أي ضغط على أزرار
أو فتح تقارير أو أي إجراء بيغيّر بيانات). الغرض منها: التعديل محليًا في قسم المحاسبة
وإرسال التعديلات للمطور بعد كده.

---

## ⚠️ تحذير مهم — اقرأه الأول

- **دي واجهة فقط، مش نسخة تشغيل.** الباك إند مش موجود هنا: مفيش سيرفر، مفيش قاعدة
  بيانات، مفيش صلاحيات، مفيش ربط بـ Odoo ولا Payzah ولا Wamd ولا واتساب.
- **مفيش أي بيانات حقيقية هنا.** الجداول هتفضل فاضية أو هتظهر أخطاء، لأن كل البيانات
  بتيجي من `/api/...` على السيرفر.
- **تسجيل الدخول مش شغال** في النسخة دي، وأي زرار Save / Submit / Delete / Sync
  مش هيعمل حاجة.
- **ممنوع** استخدامها كنسخة تشغيل أو إدخال بيانات عملاء حقيقية فيها.
- الريبو **خاص (Private)**، ومفيش GitHub Pages ولا أي نشر.

---

## إيه اللي اتنزّل

**55 ملف** بنفس هيكل المسارات الأصلي على السيرفر.

### الصفحات

| الملف | إيه ده |
|---|---|
| `index.html` | الصفحة الرئيسية — كل الأقسام والتبويبات جواها (تطبيق صفحة واحدة، التنقل بالـ hash زي `#accounting`) |
| `login/index.html` | صفحة تسجيل الدخول (`/login`) |
| `instructor/index.html` | بوابة المدرّس (`/instructor`) |
| `manifest.json` / `instructor/manifest.json` | بيانات تطبيق الموبايل (PWA) |
| `sw.js` | Service Worker |
| `help/manual.js` | دليل الاستخدام (نسخة الويب) |
| `help/BUILD.txt` | بصمة بناء الدليل (تواريخ وهاشات) |

### قسم المحاسبة

التبويبات الحالية على الموقع الحي **13 تبويب**:
`entries` (القيود) · `paylinks` (لينكات الدفع) · `paylocks` (قفل الدفع) ·
`refunds` (المرتجعات) · `expenses` (المصروفات) · `payroll` (الرواتب) ·
`pricing` (التسعير) · `promo` (العروض) · `discounts` (الخصومات) ·
`employees` (الموظفين) · `ledger` (الدفتر) · `finreports` (التقارير) ·
`acctsettings` (إعدادات المحاسبة).

(الملفات اللي بتخص القسم: `index.html` فيه الماركب والتبويبات، و`admin.js` الأساس،
و`ledger.js` و`finreports.js` و`acctsettings.js` و`paylockspanel.js` و`promo.js`.)

### باقي الأصول

- CSS: `admin.css`, `nav.css`, `ledger.css`, `finreports.css`, `assistant.css`,
  `help.css`, `docview.css`, `tags.css`, `notifprefs.css`, `androidapp.css`,
  `promo.css`, `classreviews.css`, `meetterms.css`, `staffmeetings.css`
- JS: `admin.js`, `nav.js`, `ledger.js`, `finreports.js`, `acctsettings.js`,
  `paylockspanel.js`, `promo.js`, `hrcontracts.js`, `assistant.js`, `help.js`,
  `docview.js`, `tags.js`, `notifprefs.js`, `androidapp.js`, `classreviews.js`,
  `meetterms.js`, `staffmeetings.js`, `charts.js`, `countries.js`, `kwtime.js`,
  `voice.js`, `links.js`
- `instructor/`: `app.css`, `app.js`, `i18n.js`, `tour.css`, `tour.js`,
  `tour-steps.js`, `meetings.js`, `manifest.json`
- أيقونات: `icons/icon-180.png`, `icons/icon-192.png`, `icons/icon-512.png`, `logo.png`

---

## إيه اللي **مش** موجود (الناقص)

1. **الباك إند بالكامل** — كل مسارات `/api/...` مش موجودة، ومنها:
   `/api/import/template`, `/api/import/template?mode=crm`, `/api/teacher-db/export`,
   `/api/signup-entries/export.csv`, `/api/help/manual.pdf`.
2. **ملف PDF للدليل** (`/api/help/manual.pdf`) — بيتولّد على السيرفر. نسخة الويب
   `help/manual.js` موجودة.
3. **الخطوط** (Outfit / DM Sans / Noto Kufi Arabic) بتتحمّل من Google Fonts على
   الإنترنت، مش متسحبة مع النسخة.
4. قاعدة البيانات، المستخدمين والصلاحيات، الإشعارات (Push)، تكامل Odoo / Payzah /
   Wamd / واتساب — كلها على السيرفر.

---

## إزاي تفتح النسخة محليًا

المسارات في الموقع **مطلقة من الجذر** (زي `/admin.css`)، فلو فتحت `index.html`
بالدبل كليك مش هتلاقي التنسيق ولا السكربتات. لازم سيرفر محلي بسيط:

```bash
cd jam3ah-admin-copy
python3 -m http.server 8000
```

وبعدها افتح:

- الصفحة الرئيسية: <http://localhost:8000/>
- صفحة الدخول: <http://localhost:8000/login/>
- بوابة المدرّس: <http://localhost:8000/instructor/>
- قسم المحاسبة مباشرة: <http://localhost:8000/#accounting>

أي حاجة تانية (Node) تنفع برضه، زي `npx serve .` على بورت 3000.

---

## إزاي تعدّل في قسم المحاسبة

1. افتح `index.html` وابحث عن `data-accttab=` — دي تبويبات المحاسبة، وكل تبويب
   ليه `<div id="acct-...">` فيه المحتوى.
2. منطق العرض والتجميع في `admin.js`، والقيود/الدفتر في `ledger.js`، والتقارير في
   `finreports.js`، وإعدادات المحاسبة في `acctsettings.js`.
3. عدّل، وحدّث الصفحة على السيرفر المحلي، ولما تخلص ابعت التعديلات للمطور.

ملاحظة: أي تعديل هنا بيعدّل الشكل والمنطق في المتصفح بس. لو التعديل محتاج بيانات أو
حسابات على السيرفر، لازم المطور ينفّذه في الكود الأصلي.

---

## طريقة السحب (للتوثيق)

- المصدر: `https://jam3ahadmin-production.up.railway.app`
- قراءة فقط عبر HTTP GET لملفات الواجهة العامة (HTML / CSS / JS / الصور)، مع تتبّع
  المراجع من الصفحات والـ CSS والـ JS لحد ما مفيش مراجع جديدة.
- **مفيش** تسجيل دخول، ومفيش أي طلب POST، ومفيش ضغط على أي زرار، ومفيش فتح تقارير
  (فتح تقرير على الموقع بينشئ قيود — فما اتعملش).
- النتيجة: 55 ملف، ولا ملف فشل تنزيله.
