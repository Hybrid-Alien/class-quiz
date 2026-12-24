# Class Quiz System — Frontend (Zeinab)

> **تحديث:** الواجهة دلوقتي مربوطة بالـ Backend. شغّلها من Flask حسب `../README.md`؛ كلام التشغيل بدون Backend و`localStorage` تحت قديم.

واجهة كاملة لنظام الاختبارات بشكل LMS، شغالة **بدون Backend** ببيانات تجريبية محفوظة في المتصفح (`localStorage`).
مبنية بـ HTML + CSS + Bootstrap 5 + JavaScript عادي (بدون أي build). Bootstrap والأيقونات موجودين جوه `assets/vendor/` فالموقع **بيشتغل بدون إنترنت**.

## التشغيل
افتحي `index.html` في المتصفح مباشرة (أو بـ Live Server في VS Code).
لو الصفحات ما اشتغلتش من `file://` استخدمي: `python -m http.server 8000` وافتحي `http://localhost:8000`.

## حسابات تجريبية (كلمة المرور: `123456`)
| الدور | الإيميل |
|---|---|
| طالب | `student@demo.edu` |
| دكتور | `doctor@demo.edu` |

لإعادة البيانات للوضع الأصلي: امسحي بيانات الموقع من المتصفح (أو `API.resetDemo()` من الـ Console).

## الشعار
الشعار مبني كـ SVG جوه `assets/js/core.js` (دالة `logoHtml`) وبيتبدّل تلقائياً بين `assets/img/logo-light.png` و`logo-dark.png` حسب الوضع فاتح/غامق.

## الصفحات
**عامة:** `login.html` · `settings.html` (ألوان الثيم، فاتح/غامق، اللغة، تغيير كلمة المرور) · `profile.html` (عرض فقط) · `404.html` · `forbidden.html`

**الطالب:** `student-home.html` (الكويزات القادمة + عد تنازلي) · `student-courses.html` · `student-course.html?id=` (أقسام زي Moodle + الكويزات حسب النوع) · `quiz.html?id=` (تعليمات الامتحان + المحاولات السابقة) · `attempt.html?exam=` (الامتحان) · `result.html?id=` (النتيجة والمراجعة)

**الدكتور:** `doctor-dashboard.html` · `doctor-courses.html` · `doctor-course.html?id=` (تسجيل الطلاب) · `doctor-exams.html` · `doctor-exam-edit.html` · `doctor-results.html?id=` (إحصائيات + تصحيح يدوي + تصدير) · `doctor-questions.html` (بنك الأسئلة + استيراد CSV) · `doctor-students.html`

## هيكل الملفات
```
assets/js/boot.js     اللغة/الاتجاه/الثيم + تحميل الملفات (أول حاجة بتشتغل)
assets/js/api.js      ← طبقة البيانات (Mock). دي الحاجة الوحيدة اللي هتتغير مع الـ Backend
assets/js/core.js     الـ Sidebar/Navbar/الإشعارات/Modals/Toasts
assets/js/pages-public.js · student.js · attempt.js · doctor.js
assets/css/app.css
```

## الربط مع الـ Backend (Flask)
كل الصفحات بتتكلم مع `window.API` فقط، وكل دالة بترجع `Promise`.
للربط: بدّلي جسم كل دالة في `assets/js/api.js` بـ `fetch('/api/...')` بنفس الشكل المرجَّع — **من غير ما تغيري أي صفحة**.
(`API.util.gradeQ` بتحسب الدرجة محلياً للتجربة؛ الأفضل إن الـ Backend هو اللي يحسبها ويحفظها.)

| الدالة | Endpoint مقترح |
|---|---|
| `login / logout / me / changePassword` | `POST /api/login` · `POST /api/logout` · `GET /api/me` · `POST /api/change-password` |
| `courses / course(id) / enroll` | `GET /api/courses` · `GET /api/courses/<id>` · `PUT /api/courses/<id>/students` |
| `exams / exam(id) / saveExam / deleteExam / duplicateExam / setExamStatus / releaseGrades` | `GET /api/exams` · `GET/PUT/DELETE /api/exams/<id>` · `POST /api/exams/<id>/duplicate` … |
| `questions / saveQuestion / deleteQuestion / importQuestions` | `GET/POST /api/questions` · `PUT/DELETE /api/questions/<id>` |
| `students / createStudent / deleteStudent` | `GET/POST /api/students` · `DELETE /api/students/<id>` |
| `startAttempt / saveAttempt / finishAttempt / getAttempt` | `POST /api/exams/<id>/attempts` · `PATCH /api/attempts/<id>` · `POST /api/attempts/<id>/finish` |
| `review / examAttempts / allAttempts / setManual` | `GET /api/attempts/<id>/review` · `GET /api/exams/<id>/attempts` · `PATCH /api/attempts/<id>/manual` |

> ⚠️ أمان: في الـ Mock، إجابات الأسئلة موجودة في المتصفح. مع الـ Backend الحقيقي **لا تُرسَل الإجابات الصحيحة للطالب أثناء الامتحان** (الدالة `pub()` في `api.js` بتوضح الحقول اللي الطالب يشوفها).

## الافتراضات اللي اتعملت (لأنها ما اتحددتش)
- اسم المنصة المشابهة لم يُحدَّد فالتصميم مستوحى من Moodle/Canvas عموماً.
- 6 مواد برمجة وكمبيوتر، 10 امتحانات بحالات مختلفة (متاح / قريب / مغلق / تم حله / مسودة).
- الدكتور يحدد لكل امتحان: المدة، المحاولات، الرجوع، ترتيب عشوائي، كلمة سر، موعد ظهور الدرجة والإجابات، سحب أسئلة عشوائية من البنك.
- الوقت للامتحان كله، والإجابات بتتحفظ تلقائياً (لو الصفحة اتقفلت يكمل من نفس المكان).
- الإجابة القصيرة غير المطابقة تظهر للدكتور للتصحيح اليدوي.
- منع الغش في المتصفح بقدر الإمكان: عدّاد مرات الخروج من التبويب + منع النسخ والكليك اليمين (مش حماية كاملة — الحماية الحقيقية بتكون من الـ Backend).
- لا توجد اختصارات كيبورد في الامتحان، ولا زر PDF للطالب، ولا Feedback من الدكتور (حسب إجاباتك).
- التصدير للدكتور: Excel (CSV) وطباعة / حفظ PDF من نافذة الطباعة.
