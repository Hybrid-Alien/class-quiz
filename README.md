# Class Quiz System

```
frontend/               الواجهة (Frontend)
backend/                Flask + MySQL (Backend & Database)
vm/  Dockerfile
compose.yaml  k8s/      التشغيل بالأربع طرق (Cloud & DevOps)
docs/                   المراحل، المخطط، القياسات، 
```

**المراحل الأربعة (VM / Docker / Kubernetes / Hybrid): [docs/STAGES.md](docs/STAGES.md)**

## أسهل تشغيل (Windows)

سطّب Python و MySQL 8، فك الضغط، ودوس مرتين على `start.bat`. اكتب كلمة سر MySQL أول مرة بس.

## التشغيل اليدوي (أول مرة)

المطلوب: **Python 3.9+** و **MySQL 8** شغال.

```bash
cd backend
python -m venv .venv
.venv\Scripts\activate            # Windows   |   Linux/Mac: source .venv/bin/activate
pip install -r requirements.txt
copy .env.example .env            # Linux/Mac: cp .env.example .env
```

افتح `.env` واكتب في `DB_PASSWORD` كلمة سر MySQL بتاعتك، وبعدين:

```bash
python seed.py     # ينشئ قاعدة البيانات والجداول والبيانات التجريبية
python app.py      # يشغل الموقع
```

وافتح **http://127.0.0.1:5000** (مش ملف `index.html` مباشرة).

| الدور | الإيميل | كلمة المرور |
|---|---|---|
| طالب | `student@demo.edu` (و `student2` … `student9`) | `123456` |
| دكتور | `doctor@demo.edu` | `123456` |

كلمة سر امتحان `Programming Midterm`: ‏`mid2026`.
مواعيد الامتحانات التجريبية محسوبة من وقت تشغيل `seed.py`، فلو "انتهت" قبل العرض شغله تاني (بيمسح كل البيانات ويرجعها).

## قاعدة البيانات (`backend/schema.sql`)

| الجدول | فيه إيه |
|---|---|
| `users` | الطلاب والدكاترة (كلمات المرور متشفرة hash) |
| `courses` · `enrollments` | المواد والطلاب المسجلين فيها |
| `questions` · `question_courses` | بنك الأسئلة (سؤال ممكن يتشارك بين مواد) |
| `exams` · `exam_questions` | الامتحانات وإعداداتها وأسئلتها |
| `attempts` | **النتائج**: الدرجة، الكلية، وقت البدء والتسليم |
| `attempt_questions` | إجابة الطالب ودرجة كل سؤال |
| `grade_log` | سجل التصحيح اليدوي |
| `templates` · `notices` · `notification_reads` | القوالب والإشعارات |
| `v_students` · `v_results` | Views جاهزة للتقارير |

```sql
SELECT * FROM v_results ORDER BY finished_at DESC;                         -- كل النتائج
SELECT exam_title, ROUND(AVG(percentage),1) FROM v_results GROUP BY exam_title;  -- متوسط كل امتحان
```

الأوقات متخزنة بتوقيت UTC.

## أهم الـ APIs (كلها تحت `/api` وبتتعامل بـ JSON)

| العملية | Endpoint |
|---|---|
| دخول / خروج / المستخدم الحالي | `POST /login` · `POST /logout` · `GET /me` |
| المواد والتسجيل | `GET /courses` · `GET /courses/<id>` · `PUT /courses/<id>/students` |
| الامتحانات | `GET, POST /exams` · `GET, PUT, DELETE /exams/<id>` |
| بنك الأسئلة | `GET, POST /questions` · `PUT, DELETE /questions/<id>` · `POST /questions/import` |
| الطلاب | `GET, POST /students` · `DELETE /students/<id>` |
| بدء الامتحان | `POST /exams/<id>/attempts` |
| **استقبال الإجابات** | `PATCH /attempts/<id>` |
| **التسليم وحساب الدرجة** | `POST /attempts/<id>/finish` |
| **استرجاع النتائج** | `GET /attempts/<id>/review` · `GET /exams/<id>/attempts` · `GET /attempts` |
| تصحيح يدوي | `PATCH /attempts/<id>/manual` |

مثال إجابات (رقم الاختيار بيبدأ من 0):

```json
{ "answers": { "q1": 1, "q3": [0, 1, 3], "q4": false, "q5": "def" } }
```

## قواعد التصحيح (`backend/grading.py`)

- اختيار واحد وصح/خطأ: الدرجة كاملة أو صفر.
- متعدد الإجابات: كاملة لو مطابقة، ولو مفعل التصحيح الجزئي = الدرجة × (الصح − الغلط) ÷ عدد الإجابات الصحيحة.
- إجابة قصيرة: لو مطابقة (من غير فرق حروف كبيرة أو مسافات) كاملة، غير كده بتستنى تصحيح الدكتور.

## الحماية

- الإجابات الصحيحة مش بتتبعت للطالب أثناء الامتحان، والدرجات بتتخفي لحد ميعاد نشرها.
- الوقت بيتحسب في السيرفر، والمحاولة اللي وقتها خلص بتتسلم لوحدها مع أول طلب يوصل للسيرفر.
- كل طالب يشوف محاولاته بس، وكل دكتور يعدل في مواده بس.

التشغيل ده للتطوير والعرض. للنشر الحقيقي محتاج HTTPS وسيرفر WSGI وتحديد لعدد محاولات الدخول.

## الاختبارات

```bash
python -m unittest discover -s tests -v    # من جوه backend — تحذير: بتمسح البيانات وترجعها
```

## Use of AI tools

AI assistants were used to help write and debug code and configuration, and to draft documentation. The application itself has no AI feature.
