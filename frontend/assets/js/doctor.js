/* doctor.js — dashboard, courses, exams, exam editor, results, question bank, students */
(function () {
  'use strict';
  var P = window.PAGES;
  var qs = function (k) { return new URLSearchParams(location.search).get(k); };
  var avg = function (a) { return a.length ? a.reduce(function (s, x) { return s + x; }, 0) / a.length : 0; };
  var r1 = function (n) { return Math.round(n * 10) / 10; };
  var pctOf = function (a) { return a.max ? a.score / a.max * 100 : 0; };
  var TYPES = { single: ['Multiple choice (one answer)', 'اختيار من متعدد (إجابة واحدة)'], multi: ['Multiple choice (several answers)', 'اختيار من متعدد (أكثر من إجابة)'], tf: ['True / False', 'صح / خطأ'], short: ['Short answer', 'إجابة قصيرة'] };
  var tLabel = function (t) { return T(TYPES[t][0], TYPES[t][1]); };

  function download(name, text, mime) {
    var blob = new Blob(['\ufeff' + text], { type: (mime || 'text/csv') + ';charset=utf-8' });
    var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }
  var csvCell = function (v) { v = String(v == null ? '' : v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
  function parseCSV(text) {
    var rows = [], row = [], cell = '', q = false;
    text = text.replace(/^\ufeff/, '');
    for (var i = 0; i < text.length; i++) {
      var c = text[i];
      if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
      else if (c === '"') q = true;
      else if (c === ',') { row.push(cell); cell = ''; }
      else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
      else cell += c;
    }
    if (cell || row.length) { row.push(cell); rows.push(row); }
    return rows.filter(function (r) { return r.some(function (x) { return x.trim(); }); });
  }
  var pad2 = function (n) { return (n < 10 ? '0' : '') + n; };
  /* wall-clock stamps for files that leave the app: always the teacher's own local time, never UTC */
  var localStamp = function (t) { var d = new Date(t); return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes()); };
  var localDay = function (t) { var d = new Date(t); return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); };
  var toLocalInput = function (iso) { var d = new Date(iso); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); };
  var fromLocalInput = function (v) { return new Date(v).toISOString(); };
  var examStatusBadge = function (s) { var m = { draft: ['secondary', 'Draft', 'مسودة'], published: ['success', 'Published', 'منشور'], closed: ['dark', 'Closed', 'مغلق'], cancelled: ['danger', 'Cancelled', 'ملغي'] }[s] || ['secondary', s, s]; return '<span class="badge text-bg-' + m[0] + '">' + T(m[1], m[2]) + '</span>'; };
  var courseOpts = function (courses, sel) { return courses.map(function (c) { return '<option value="' + c.id + '"' + (c.id === sel ? ' selected' : '') + '>' + esc(c.code + ' — ' + L(c.title)) + '</option>'; }).join(''); };

  /* ======================= DASHBOARD ======================= */
  P.doctorDashboard = async function (main, me) {
    var r = await Promise.all([API.courses(), API.exams(), API.allAttempts(), API.students()]);
    var courses = r[0], exams = r[1], atts = r[2], students = r[3], now = Date.now();
    var pending = atts.filter(function (a) { return a.pending > 0; }).length;
    var upcoming = exams.filter(function (e) { return e.status === 'published' && new Date(e.closes) > now; }).sort(function (a, b) { return new Date(a.opens) - new Date(b.opens); }).slice(0, 5);
    var recent = atts.slice().sort(function (a, b) { return new Date(b.finishedAt) - new Date(a.finishedAt); }).slice(0, 6);
    var exMap = {}; exams.forEach(function (e) { exMap[e.id] = e; });
    var tiles = [['bi-journal-bookmark', courses.length, T('Courses', 'المواد')], ['bi-people', students.length, T('Students', 'الطلاب')], ['bi-ui-checks', exams.length, T('Exams', 'الامتحانات')], ['bi-inbox', atts.length, T('Submissions', 'التسليمات')]];
    main.innerHTML = '<div class="mb-4"><h2 class="h3 mb-1">' + T('Welcome, ', 'أهلاً، ') + esc(me.name) + '</h2><p class="text-body-secondary mb-0">' + T('Overview of your courses and exams.', 'نظرة عامة على موادك وامتحاناتك.') + '</p></div>' +
      '<div class="row g-3 mb-4">' + tiles.map(function (s) { return '<div class="col-6 col-lg-3"><div class="card stat-tile"><div class="card-body d-flex align-items-center gap-3"><span class="icon-box"><i class="bi ' + s[0] + '"></i></span><div><div class="num">' + s[1] + '</div><div class="small text-body-secondary">' + s[2] + '</div></div></div></div></div>'; }).join('') + '</div>' +
      '<div class="row g-4"><div class="col-lg-6"><div class="card h-100"><div class="card-header d-flex justify-content-between"><span class="fw-semibold">' + T('Upcoming & open exams', 'الامتحانات القادمة والمتاحة') + '</span><a href="doctor-exams.html" class="small">' + T('All', 'الكل') + '</a></div><div class="list-group list-group-flush">' +
      (upcoming.length ? upcoming.map(function (e) { return '<a class="list-group-item list-group-item-action" href="doctor-results.html?id=' + e.id + '"><div class="fw-semibold">' + esc(e.title) + '</div><div class="small text-body-secondary">' + esc(L(e.courseTitle)) + ' · ' + fmtDateTime(e.opens) + '</div></a>'; }).join('') : '<div class="p-3">' + Core.empty('bi-calendar-x', T('Nothing scheduled', 'لا شيء مجدول')) + '</div>') + '</div></div></div>' +
      '<div class="col-lg-6"><div class="card h-100"><div class="card-header fw-semibold">' + T('Recent submissions', 'آخر التسليمات') + '</div><div class="list-group list-group-flush">' +
      (recent.length ? recent.map(function (a) { var e = exMap[a.examId]; return '<a class="list-group-item list-group-item-action d-flex justify-content-between align-items-center" href="doctor-results.html?id=' + a.examId + '"><div><div class="fw-semibold">' + esc(e ? e.title : '') + '</div><div class="small text-body-secondary">' + fmtDateTime(a.finishedAt) + '</div></div><span class="badge text-bg-primary" dir="ltr">' + a.score + ' / ' + a.max + '</span></a>'; }).join('') : '<div class="p-3">' + Core.empty('bi-inbox', T('No submissions yet', 'لا توجد تسليمات بعد')) + '</div>') + '</div></div></div></div>';
  };

  /* ======================= COURSES ======================= */
  P.doctorCourses = async function (main) {
    var courses = await API.courses();
    main.innerHTML = '<h2 class="h4 mb-4"><i class="bi bi-journal-bookmark me-2"></i>' + T('My Courses', 'موادي') + '</h2>' +
      (courses.length ? '<div class="row g-3">' + courses.map(function (c) {
        return '<div class="col-md-6 col-xl-4"><a class="card card-hover h-100 text-decoration-none text-body" href="doctor-course.html?id=' + c.id + '"><div class="course-cover" style="background-image:' + Core.cover(c) + '"><i class="bi ' + c.icon + ' cover-icon"></i></div><div class="card-body"><div class="small text-body-secondary course-code"><span dir="ltr">' + esc(c.code) + '</span></div><h5 class="mb-2">' + esc(L(c.title)) + '</h5><div class="small text-body-secondary"><i class="bi bi-people me-1"></i>' + pl(c.studentCount, ['طالب واحد', 'طالبان', '{n} طلاب', '{n} طالباً'], ['student', 'students']) + ' · <i class="bi bi-ui-checks me-1"></i>' + pl(c.examCount, ['امتحان', 'امتحانان', '{n} امتحانات', '{n} امتحان'], ['exam', 'exams']) + '</div></div></a></div>';
      }).join('') + '</div>' : Core.empty('bi-journal-x', T('No courses', 'لا توجد مواد')));
  };

  P.doctorCourse = async function (main) {
    var id = qs('id');
    async function draw() {
      var r = await Promise.all([API.course(id), API.exams(), API.students()]), c = r[0], exams = r[1].filter(function (e) { return e.courseId === id; }), all = r[2];
      main.innerHTML =
        '<nav aria-label="breadcrumb"><ol class="breadcrumb"><li class="breadcrumb-item"><a href="doctor-courses.html">' + T('My Courses', 'موادي') + '</a></li><li class="breadcrumb-item active">' + esc(c.code) + '</li></ol></nav>' +
        '<div class="course-hero mb-4" style="background-image:' + Core.cover(c) + '"><div class="small opacity-75" dir="ltr">' + esc(c.code) + '</div><h2 class="h3 mb-0">' + esc(L(c.title)) + '</h2></div>' +
        '<div class="row g-4"><div class="col-lg-6"><div class="card"><div class="card-header d-flex justify-content-between align-items-center"><span class="fw-semibold">' + T('Enrolled students', 'الطلاب المسجلون') + ' <span class="badge text-bg-secondary">' + c.studentList.length + '</span></span><button class="btn btn-sm btn-primary" id="enrollBtn"><i class="bi bi-person-plus me-1"></i>' + T('Manage', 'إدارة') + '</button></div><ul class="list-group list-group-flush">' +
        (c.studentList.length ? c.studentList.map(function (s) { return '<li class="list-group-item d-flex align-items-center gap-2"><span class="avatar">' + esc(initials(s.name)) + '</span><div><div>' + esc(s.name) + '</div><div class="small text-body-secondary" dir="ltr">' + esc(s.email) + '</div></div></li>'; }).join('') : '<li class="list-group-item">' + Core.empty('bi-people', T('No students enrolled', 'لا يوجد طلاب')) + '</li>') + '</ul></div></div>' +
        '<div class="col-lg-6"><div class="card"><div class="card-header d-flex justify-content-between align-items-center"><span class="fw-semibold">' + T('Exams', 'الامتحانات') + '</span><a class="btn btn-sm btn-outline-primary" href="doctor-exam-edit.html?course=' + id + '"><i class="bi bi-plus-lg me-1"></i>' + T('New exam', 'امتحان جديد') + '</a></div><div class="list-group list-group-flush">' +
        (exams.length ? exams.map(function (e) { return '<a class="list-group-item list-group-item-action d-flex justify-content-between align-items-center" href="doctor-results.html?id=' + e.id + '"><div><div class="fw-semibold">' + esc(e.title) + '</div><div class="small text-body-secondary">' + Core.typeLabel(e.type) + ' · ' + fmtDate(e.opens) + '</div></div>' + examStatusBadge(e.status) + '</a>'; }).join('') : '<div class="p-3">' + Core.empty('bi-ui-checks', T('No exams yet', 'لا توجد امتحانات')) + '</div>') + '</div></div></div></div>';
      main.querySelector('#enrollBtn').onclick = function () {
        var sel = c.students.slice();
        var m = Core.modal({ title: T('Enrolled students', 'الطلاب المسجلون'), scroll: true,
          body: all.map(function (s) { return '<div class="form-check py-1"><input class="form-check-input" type="checkbox" id="en-' + s.id + '" value="' + s.id + '"' + (sel.indexOf(s.id) > -1 ? ' checked' : '') + '><label class="form-check-label" for="en-' + s.id + '">' + esc(s.name) + ' <span class="text-body-secondary small" dir="ltr">' + esc(s.email) + '</span></label></div>'; }).join(''),
          footer: '<button class="btn btn-outline-secondary" data-bs-dismiss="modal">' + T('Cancel', 'إلغاء') + '</button><button class="btn btn-primary" id="enSave">' + T('Save', 'حفظ') + '</button>' });
        m.el.querySelector('#enSave').onclick = async function () {
          var ids = [].map.call(m.el.querySelectorAll('input:checked'), function (i) { return i.value; });
          await API.enroll(id, ids); m.close(); Core.toast(T('Enrollment updated', 'تم تحديث التسجيل'), 'success'); draw();
        };
      };
    }
    await draw();
  };

  /* ======================= EXAMS LIST ======================= */
  P.doctorExams = async function (main) {
    var courses = await API.courses(), filter = '';
    async function draw() {
      var exams = (await API.exams()).filter(function (e) { return !filter || e.courseId === filter; }).sort(function (a, b) { return new Date(b.opens) - new Date(a.opens); });
      main.innerHTML = '<div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-4"><h2 class="h4 mb-0"><i class="bi bi-ui-checks me-2"></i>' + T('Exams', 'الامتحانات') + '</h2><div class="d-flex gap-2"><select class="form-select" id="fCourse" aria-label="' + T('Filter by course', 'تصفية بالمادة') + '"><option value="">' + T('All courses', 'كل المواد') + '</option>' + courseOpts(courses, filter) + '</select><a class="btn btn-primary text-nowrap" href="doctor-exam-edit.html"><i class="bi bi-plus-lg me-1"></i>' + T('Create exam', 'إنشاء امتحان') + '</a></div></div>' +
        (exams.length ? '<div class="card"><div class="table-responsive"><table class="table table-hover mb-0"><thead><tr><th>' + T('Exam', 'الامتحان') + '</th><th>' + T('Type', 'النوع') + '</th><th>' + T('Status', 'الحالة') + '</th><th>' + T('Opens', 'يفتح') + '</th><th>' + T('Submissions', 'التسليمات') + '</th><th></th></tr></thead><tbody>' +
        exams.map(function (e) {
          return '<tr><td><a class="fw-semibold text-decoration-none" href="doctor-results.html?id=' + e.id + '">' + esc(e.title) + '</a><div class="small text-body-secondary">' + esc(L(e.courseTitle)) + '</div></td><td>' + Core.typeLabel(e.type) + '</td><td>' + examStatusBadge(e.status) + '</td><td class="small">' + fmtDateTime(e.opens) + '</td><td>' + '<span dir="ltr">' + e._count + '</span>' + (e._pending ? ' · <span class="badge text-bg-warning">' + '<span dir="ltr">' + e._pending + '</span> ' + T('to grade', 'للتصحيح') + '</span>' : '') + '</td>' +
            '<td class="text-end text-nowrap"><a class="btn btn-sm btn-outline-secondary" href="doctor-results.html?id=' + e.id + '" title="' + T('Results', 'النتائج') + '"><i class="bi bi-bar-chart"></i></a> <a class="btn btn-sm btn-outline-secondary" href="doctor-exam-edit.html?id=' + e.id + '" title="' + T('Edit', 'تعديل') + '"><i class="bi bi-pencil"></i></a> ' +
            '<div class="btn-group"><button class="btn btn-sm btn-outline-secondary dropdown-toggle" data-bs-toggle="dropdown" aria-label="' + T('More', 'المزيد') + '"><i class="bi bi-three-dots"></i></button><ul class="dropdown-menu dropdown-menu-end">' +
            '<li><a class="dropdown-item" href="attempt.html?exam=' + e.id + '&preview=1"><i class="bi bi-eye me-2"></i>' + T('Preview as student', 'معاينة كطالب') + '</a></li>' +
            '<li><button class="dropdown-item" data-act="dup" data-id="' + e.id + '"><i class="bi bi-copy me-2"></i>' + T('Duplicate', 'نسخ') + '</button></li>' +
            (e.status === 'cancelled'
              ? '<li><button class="dropdown-item" data-act="repub" data-id="' + e.id + '"><i class="bi bi-megaphone me-2"></i>' + T('Publish again', 'انشر تاني') + '</button></li>'
              : '<li><button class="dropdown-item" data-act="cancel" data-id="' + e.id + '"><i class="bi bi-x-octagon me-2"></i>' + T('Cancel the exam', 'إلغاء الامتحان') + '</button></li>') +
            ['draft', 'published', 'closed'].filter(function (s) { return s !== e.status; }).map(function (s) { return '<li><button class="dropdown-item" data-act="st" data-s="' + s + '" data-id="' + e.id + '"><i class="bi bi-arrow-repeat me-2"></i>' + T('Mark as ', 'تحويل إلى ') + T({ draft: 'draft', published: 'published', closed: 'closed' }[s], { draft: 'مسودة', published: 'منشور', closed: 'مغلق' }[s]) + '</button></li>'; }).join('') +
            '<li><hr class="dropdown-divider"></li><li><button class="dropdown-item text-danger" data-act="del" data-id="' + e.id + '" data-t="' + esc(e.title) + '"><i class="bi bi-trash me-2"></i>' + T('Delete', 'حذف') + '</button></li></ul></div></td></tr>';
        }).join('') + '</tbody></table></div></div>' : Core.empty('bi-ui-checks', T('No exams found', 'لا توجد امتحانات'), T('Create your first exam.', 'أنشئ أول امتحان.')));
      main.querySelector('#fCourse').onchange = function () { filter = this.value; draw(); };
      main.querySelectorAll('[data-act]').forEach(function (b) {
        b.onclick = async function () {
          var id = b.dataset.id;
          if (b.dataset.act === 'dup') { var cp = await API.duplicateExam(id); Core.toast(T('Exam duplicated as draft', 'تم نسخ الامتحان كمسودة'), 'success'); location.href = 'doctor-exam-edit.html?id=' + cp.id; return; }
          else if (b.dataset.act === 'cancel') {
            var ok = await Core.confirm(T('Cancel this exam?', 'تلغي الامتحان ده؟'), '<p class="mb-0">' + T('Students get a notification that the exam was cancelled. Nothing is deleted, and you can publish it again.', 'الطلاب هيوصلهم إشعار إن الامتحان اتلغى. مفيش حاجة بتتمسح، وتقدر تنشره تاني.') + '</p>', T('Cancel the exam', 'إلغاء الامتحان'));
            if (!ok) return; await API.cancelExam(id); Core.toast(T('Exam cancelled and students notified', 'الامتحان اتلغى والطلاب اتبعتلهم إشعار'), 'success');
          }
          else if (b.dataset.act === 'repub') { await API.republishExam(id); Core.toast(T('Published again — students notified', 'اتنشر تاني — الطلاب اتبعتلهم إشعار'), 'success'); }
          else if (b.dataset.act === 'st') { await API.setExamStatus(id, b.dataset.s); Core.toast(T('Status updated', 'تم تحديث الحالة'), 'success'); }
          else if (await Core.confirmDelete(b.dataset.t)) { await API.deleteExam(id); Core.toast(T('Exam deleted', 'تم حذف الامتحان'), 'success'); }
          else return;
          draw();
        };
      });
    }
    await draw();
  };

  /* ======================= EXAM EDITOR ======================= */
  P.doctorExamEdit = async function (main) {
    var id = qs('id'), r = await Promise.all([API.courses(), id ? API.exams() : Promise.resolve([]), API.questions(), API.students(), API.templates()]);
    var courses = r[0], bank = r[2], students = r[3], templates = r[4], now = Date.now();
    var e = id ? r[1].filter(function (x) { return x.id === id; })[0] : null;
    if (e) e = await API.exam(id); // full doctor view (with questions)
    e = e || { title: '', courseId: qs('course') || courses[0].id, type: 'quiz', status: 'draft', opens: new Date(now + 864e5).toISOString(), closes: new Date(now + 3 * 864e5).toISOString(), duration: 20, attempts: 1, passMark: 50, password: '', shuffleQuestions: false, shuffleOptions: false, allowBack: true, gradeRelease: 'immediately', gradesReleased: false, answerReview: 'immediately', randomCount: 0, randomPoints: 1, calculator: false, questions: [] };
    var sel = {}; e.questions.forEach(function (x) { sel[x.qid] = x.points; });
    var sw = function (key, label, on) { return '<div class="form-check form-switch mb-2"><input class="form-check-input" type="checkbox" id="' + key + '"' + (on ? ' checked' : '') + '><label class="form-check-label" for="' + key + '">' + label + '</label></div>'; };
    var sel2 = function (key, val, opts) { return '<select class="form-select" id="' + key + '">' + opts.map(function (o) { return '<option value="' + o[0] + '"' + (val === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select>'; };
    var relOpts = [['immediately', T('Immediately after submitting', 'فوراً بعد التسليم')], ['after_close', T('After the exam closes', 'بعد إغلاق الامتحان')], ['manual', T('When I release them', 'عندما أنشرها أنا')]];

    main.innerHTML =
      '<nav aria-label="breadcrumb"><ol class="breadcrumb"><li class="breadcrumb-item"><a href="doctor-exams.html">' + T('Exams', 'الامتحانات') + '</a></li><li class="breadcrumb-item active">' + (id ? T('Edit exam', 'تعديل الامتحان') : T('New exam', 'امتحان جديد')) + '</li></ol></nav>' +
      '<form id="exForm" novalidate><div class="row g-4"><div class="col-lg-6">' +
      (!id && templates.length ? '<div class="card mb-4"><div class="card-header fw-semibold">' + T('Start from a template', 'ابدأ من قالب') + '</div><div class="card-body"><select class="form-select" id="f_tpl"><option value="">' + T('Blank exam', 'امتحان فاضي') + '</option>' +
        templates.map(function (t) { return '<option value="' + t.id + '">' + esc(t.name) + ' · ' + t.duration + ' ' + T('min', 'دقيقة') + '</option>'; }).join('') +
        '</select><div class="form-text">' + T('The template fills the timing, marks and rules. Questions stay yours.', 'القالب بيملا المدة والدرجات والقواعد. الأسئلة بتفضل عليك.') + '</div></div></div>' : '') +
      '<div class="card mb-4"><div class="card-header fw-semibold">' + T('General', 'عام') + '</div><div class="card-body">' +
      '<div class="mb-3"><label class="form-label" for="f_title">' + T('Title', 'العنوان') + '</label><input class="form-control" id="f_title" value="' + esc(e.title) + '" required></div>' +
      '<div class="row g-3 mb-3"><div class="col-sm-6"><label class="form-label" for="f_course">' + T('Course', 'المادة') + '</label><select class="form-select" id="f_course">' + courseOpts(courses, e.courseId) + '</select></div>' +
      '<div class="col-sm-6"><label class="form-label" for="f_type">' + T('Type', 'النوع') + '</label>' + sel2('f_type', e.type, [['quiz', Core.typeLabel('quiz')], ['midterm', Core.typeLabel('midterm')], ['final', Core.typeLabel('final')]]) + '</div></div>' +
      '<div class="row g-3 mb-3"><div class="col-sm-6"><label class="form-label" for="f_opens">' + T('Opens', 'يفتح') + '</label><input type="datetime-local" class="form-control" id="f_opens" value="' + toLocalInput(e.opens) + '"></div><div class="col-sm-6"><label class="form-label" for="f_closes">' + T('Closes', 'يغلق') + '</label><input type="datetime-local" class="form-control" id="f_closes" value="' + toLocalInput(e.closes) + '"></div></div>' +
      '<div class="row g-3 mb-3"><div class="col-4"><label class="form-label" for="f_dur">' + T('Duration (min)', 'المدة (دقيقة)') + '</label><input type="number" min="1" class="form-control" id="f_dur" value="' + e.duration + '"></div><div class="col-4"><label class="form-label" for="f_pass">' + T('Pass mark %', 'درجة النجاح %') + '</label><input type="number" min="0" max="100" class="form-control" id="f_pass" value="' + e.passMark + '"></div>' +
      '<div class="col-4"><label class="form-label" for="f_att">' + T('Attempts allowed', 'عدد المحاولات') + '</label><input type="number" min="1" max="9" class="form-control" id="f_att" value="' + (e.attempts || 1) + '"><div class="form-text">' + T('How many times a student may submit', 'الطالب يقدر يسلّم كام مرة') + '</div></div></div>' +
      '<div class="row g-3 mb-3"><div class="col-sm-6"><label class="form-label" for="f_pw">' + T('Exam password (optional)', 'كلمة سر الامتحان (اختياري)') + '</label><input class="form-control" id="f_pw" value="' + esc(e.password) + '" autocomplete="off"></div>' +
      '<div class="col-sm-6"><label class="form-label" for="f_year">' + T('Academic year (shown to students)', 'السنة الدراسية (بتظهر للطالب)') + '</label><input class="form-control" id="f_year" value="' + esc(e.year || '') + '" placeholder="' + T('e.g. 2026 — first year', 'مثال: 2026 — الفرقة الأولى') + '"></div></div>' +
      '<div class="mb-3"><label class="form-label" for="f_allow">' + T('Who can take this exam', 'مين يقدر يمتحن') + '</label><select class="form-select allow-list" id="f_allow" multiple size="8">' +
      students.map(function (s) { return '<option value="' + s.id + '"' + ((e.allowlist || []).indexOf(s.id) > -1 ? ' selected' : '') + '>' + esc(s.name) + ' — ' + esc(s.email) + '</option>'; }).join('') +
      '</select><div id="allowChips" class="allow-chips mt-2"></div><div class="form-text">' + T('Leave it empty and every student in the course can take it. Pick names and only they can.', 'لو سيبتها فاضية كل طلاب المادة يقدروا يمتحنوا. لو اخترت أسماء، هما بس اللي يقدروا.') + '</div></div>' +
      '<div class="mb-3"><label class="form-label" for="f_note">' + T('Instructions shown to students before they start', 'تعليمات بتظهر للطالب قبل ما يبدأ') + '</label><textarea class="form-control" id="f_note" rows="3">' + esc(e.note || '') + '</textarea></div>' +
      '<div class="mb-3"><label class="form-label" for="f_status">' + T('Status', 'الحالة') + '</label>' + sel2('f_status', e.status, [['draft', T('Draft', 'مسودة')], ['published', T('Published', 'منشور')], ['closed', T('Closed', 'مغلق')], ['cancelled', T('Cancelled', 'ملغي')]]) + '</div>' +
      '<hr class="my-4"><div class="fw-semibold mb-2">' + T('Building together', 'بناء مشترك') + '</div>' +
      '<div id="coList" class="mb-3"></div>' +
      '<div class="row g-2 align-items-end"><div class="col-sm-6"><label class="form-label" for="coName">' + T('Add a colleague', 'ضيف زميل') + '</label><input class="form-control" id="coName" placeholder="' + T('Name', 'الاسم') + '"></div>' +
      '<div class="col-sm-4"><label class="form-label" for="coRole">' + T('Permission', 'الصلاحية') + '</label><select class="form-select" id="coRole"><option value="edit">' + T('Can edit', 'يقدر يعدل') + '</option><option value="review">' + T('Review only', 'مراجعة بس') + '</option></select></div>' +
      '<div class="col-sm-2"><button class="btn btn-outline-secondary w-100" type="button" id="coAdd">' + T('Add', 'ضيف') + '</button></div></div>' +
      '<div id="coLog" class="mt-3 small text-body-secondary"></div></div></div>' +
      '<div class="card"><div class="card-header fw-semibold">' + T('Rules & results', 'القواعد والنتائج') + '</div><div class="card-body">' +
      sw('f_shq', T('Shuffle questions', 'ترتيب عشوائي للأسئلة'), e.shuffleQuestions) + sw('f_sho', T('Shuffle options', 'ترتيب عشوائي للاختيارات'), e.shuffleOptions) +
      '<div class="mb-3 mt-3"><label class="form-label d-block">' + T('Moving between questions', 'التنقل بين الأسئلة') + '</label>' +
      '<div class="btn-group w-100" role="group">' +
      '<input type="radio" class="btn-check" name="f_back" id="f_back_1" value="1"' + (e.allowBack ? ' checked' : '') + '><label class="btn btn-outline-primary" for="f_back_1">' + T('Free — students can go back', 'حركة حرة بين الأسئلة') + '</label>' +
      '<input type="radio" class="btn-check" name="f_back" id="f_back_0" value="0"' + (e.allowBack ? '' : ' checked') + '><label class="btn btn-outline-primary" for="f_back_0">' + T('One way — no going back', 'سؤال ورا سؤال، بدون رجوع') + '</label>' +
      '</div><div class="form-text">' + T('With no going back, answered questions lock in the question grid.', 'لو اخترت بدون رجوع، الأسئلة اللي عدّت بتتقفل في شبكة التنقل.') + '</div></div>' +
      sw('f_calc', T('Calculator allowed', 'الآلة الحاسبة مسموحة'), e.calculator) +
      '<div class="mt-3 mb-3"><label class="form-label" for="f_gr">' + T('Students see their grade', 'الطالب يرى درجته') + '</label>' + sel2('f_gr', e.gradeRelease, relOpts) + '</div>' +
      '<div><label class="form-label" for="f_ar">' + T('Students see correct answers', 'الطالب يرى الإجابات الصحيحة') + '</label>' + sel2('f_ar', e.answerReview, [['immediately', relOpts[0][1]], ['after_close', relOpts[1][1]], ['never', T('Never', 'أبداً')]]) + '</div></div></div>' +
      '</div><div class="col-lg-6"><div class="card"><div class="card-header fw-semibold">' + T('Questions', 'الأسئلة') + '</div><div class="card-body">' +
      '<div class="row g-2 align-items-end mb-3"><div class="col-6"><label class="form-label" for="f_rc">' + T('Random questions from bank (0 = choose manually)', 'أسئلة عشوائية من البنك (0 = اختيار يدوي)') + '</label><input type="number" min="0" class="form-control" id="f_rc" value="' + e.randomCount + '"></div><div class="col-6"><label class="form-label" for="f_rp">' + T('Points each', 'درجة كل سؤال') + '</label><input type="number" min="0.5" step="0.5" class="form-control" id="f_rp" value="' + e.randomPoints + '"></div></div>' +
      '<div id="manualBox"><div class="d-flex justify-content-between align-items-center mb-2"><span class="small text-body-secondary" id="selCount"></span><span class="small"><a href="doctor-questions.html" class="text-decoration-none"><i class="bi bi-collection me-1"></i>' + T('Open the bank', 'افتح البنك') + '</a></span></div>' +
      '<div class="row g-2 mb-2"><div class="col-7"><input type="search" class="form-control form-control-sm" id="bq" placeholder="' + T('Search the bank…', 'دوّر في البنك…') + '"></div>' +
      '<div class="col-5"><select class="form-select form-select-sm" id="bd"><option value="">' + T('Any difficulty', 'أي صعوبة') + '</option><option value="easy">' + T('Easy', 'سهل') + '</option><option value="medium">' + T('Medium', 'متوسط') + '</option><option value="hard">' + T('Hard', 'صعب') + '</option></select></div></div>' +
      '<div id="qList" class="list-group" style="max-height:420px;overflow:auto"></div></div></div>' +
      '<div class="card mt-4"><div class="card-header fw-semibold">' + T('Exam blueprint', 'مخطط الامتحان') + '</div><div class="card-body">' +
      '<p class="small text-body-secondary">' + T('Write how many of each kind you want. The panel tells you what is still missing before you publish.', 'اكتب عايز كام من كل نوع. اللوحة بتقولك الناقص قبل النشر.') + '</p>' +
      '<div id="bpRows"></div></div></div></div></div></div>' +
      '<div id="exErr" class="alert alert-danger mt-3 d-none"></div>' +
      '<div class="d-flex gap-2 mt-4 flex-wrap align-items-center"><button class="btn btn-primary" type="submit"><i class="bi bi-save me-1"></i>' + T('Save', 'حفظ') + '</button>' +
      '<div class="dropdown"><button class="btn btn-outline-secondary dropdown-toggle" type="button" data-bs-toggle="dropdown" aria-expanded="false"><i class="bi bi-three-dots me-1"></i>' + T('More', 'المزيد') + '</button>' +
      '<ul class="dropdown-menu"><li><button class="dropdown-item" type="button" id="saveTpl"><i class="bi bi-bookmark-plus me-1"></i>' + T('Save as template', 'احفظ كقالب') + '</button></li></ul></div>' +
      '<button class="btn btn-outline-secondary" type="button" id="impSet"><i class="bi bi-download me-1"></i>' + T('Copy settings from another exam', 'استورد إعدادات من امتحان قديم') + '</button>' +
      '<button class="btn btn-outline-secondary" type="button" id="saveCopy" ' + (id ? '' : 'disabled') + '><i class="bi bi-eye me-1"></i>' + T('Save & preview as student', 'حفظ ومعاينة كطالب') + '</button><a class="btn btn-outline-secondary" href="doctor-exams.html">' + T('Cancel', 'إلغاء') + '</a></div></form>';

    var $ = function (i) { return main.querySelector('#' + i); };

    function allowChips() {
      var box = $('allowChips'), sel = [].map.call($('f_allow').selectedOptions, function (o) { return o.textContent.split(' — ')[0]; });
      box.innerHTML = sel.length
        ? sel.map(function (n) { return '<span class="allow-chip">' + esc(n) + '</span>'; }).join('') + '<span class="allow-note">' + T('only these students can start the exam', 'هما بس اللي يقدروا يبدأوا الامتحان') + '</span>'
        : '<span class="allow-note">' + T('Nobody picked, so every student in the course can take it', 'محدش متحدد، فكل طلبة المادة يقدروا يمتحنوا') + '</span>';
    }
    $('f_allow').onchange = allowChips; allowChips();

    /* co-building: colleagues and what changed */
    var co = (e.collaborators || []).slice();
    function coDraw() {
      var box = $('coList');
      box.innerHTML = co.length ? co.map(function (c, i) {
        return '<div class="co-row"><span class="fw-semibold">' + esc(c.name) + '</span><span class="co-role">' + (c.role === 'edit' ? T('can edit', 'يقدر يعدل') : T('review only', 'مراجعة بس')) + '</span><button type="button" class="btn btn-sm btn-link text-danger" data-co="' + i + '">' + T('Remove', 'شيل') + '</button></div>';
      }).join('') : '<span class="small text-body-secondary">' + T('Nobody else is on this exam yet.', 'مفيش حد تاني على الامتحان ده.') + '</span>';
      box.querySelectorAll('[data-co]').forEach(function (b) { b.onclick = function () { co.splice(+b.dataset.co, 1); coDraw(); }; });
      var log = (e.edits || []).slice(-4).reverse();
      $('coLog').innerHTML = log.length ? '<div class="fw-semibold mb-1">' + T('Last changes', 'آخر التعديلات') + '</div>' + log.map(function (l) {
        return '<div>' + esc(l.by) + ' · ' + fmtDateTime(l.at) + ' · ' + esc(l.what) + '</div>';
      }).join('') : '';
    }
    $('coAdd').onclick = function () {
      var n = $('coName').value.trim();
      if (!n) { Core.toast(T('Write the colleague name first', 'اكتب اسم الزميل الأول'), 'danger'); return; }
      co.push({ name: n, role: $('coRole').value }); $('coName').value = ''; coDraw();
      Core.toast(T('Added — save to keep it', 'اتضاف — احفظ عشان يفضل'), 'success');
    };
    coDraw();

    if ($('f_tpl')) $('f_tpl').onchange = function () {
      var t = templates.filter(function (x) { return x.id === this.value; }.bind(this))[0];
      if (!t) return;
      $('f_dur').value = t.duration; $('f_pass').value = t.passMark;
      $('f_back_1').checked = !!t.allowBack; $('f_back_0').checked = !t.allowBack;
      $('f_calc').checked = !!t.calculator; $('f_shq').checked = !!t.shuffleQuestions; $('f_sho').checked = !!t.shuffleOptions;
      $('f_gr').value = t.gradeRelease; $('f_ar').value = t.answerReview;
      $('f_rc').value = t.randomCount || 0; $('f_rp').value = t.randomPoints || 1; drawQs();
      Core.toast(T('Template applied', 'القالب اتطبق'), 'success');
    };

    function drawQs() {
      var cid = $('f_course').value, needle = ($('bq') ? $('bq').value : '').trim().toLowerCase(), dd = $('bd') ? $('bd').value : '';
      var inC = function (q) { return ((q.courseIds && q.courseIds.length ? q.courseIds : [q.courseId]).indexOf(cid) > -1); };
      var all = bank.filter(function (q) { return inC(q) && !q.archived; });
      var list = all.filter(function (q) {
        if (dd && q.difficulty !== dd) return false;
        if (needle && (q.text + ' ' + (q.tags || []).join(' ') + ' ' + (q.chapter || '')).toLowerCase().indexOf(needle) < 0) return false;
        return true;
      });
      $('manualBox').style.display = +$('f_rc').value > 0 ? 'none' : '';
      $('qList').innerHTML = list.length ? list.map(function (q) {
        var on = sel[q.id] !== undefined;
        var meta = [tLabel(q.type), q.chapter, q.difficulty === 'easy' ? T('easy', 'سهل') : q.difficulty === 'hard' ? T('hard', 'صعب') : T('medium', 'متوسط'), q.usedIn ? T('used in ', 'مستخدم في ') + pl(q.usedIn, ['امتحان', 'امتحانين', '{n} امتحانات', '{n} امتحان'], ['exam', 'exams']) : '', q.pctCorrect !== null && q.pctCorrect !== undefined ? q.pctCorrect + '% ' + T('got it right', 'جاوبوه صح') : ''].filter(Boolean).join(' · ');
        return '<div class="list-group-item d-flex align-items-center gap-2"><input class="form-check-input mt-0" type="checkbox" data-q="' + q.id + '" id="qs-' + q.id + '"' + (on ? ' checked' : '') + '><label class="flex-grow-1 truncate-2" dir="auto" for="qs-' + q.id + '">' + esc(q.text) + '<div class="small text-body-secondary">' + esc(meta) + '</div></label><input type="number" min="0.5" step="0.5" class="form-control form-control-sm" style="width:80px" data-p="' + q.id + '" value="' + (on ? sel[q.id] : q.points) + '" aria-label="' + T('Points', 'الدرجة') + '"' + (on ? '' : ' disabled') + '></div>';
      }).join('') : '<div class="p-3">' + Core.empty('bi-collection', all.length ? T('Nothing matches this search', 'مفيش نتايج بالبحث ده') : T('No questions for this course', 'لا توجد أسئلة لهذه المادة'), all.length ? T('Clear the search or the difficulty filter.', 'شيل البحث أو فلتر الصعوبة.') : '<a href="doctor-questions.html">' + T('Add questions to the bank', 'أضف أسئلة للبنك') + '</a>') + '</div>';
      if ($('bq')) { $('bq').oninput = drawQs; $('bd').onchange = drawQs; }
      $('qList').querySelectorAll('[data-q]').forEach(function (c) {
        c.onchange = function () { var p = $('qList').querySelector('[data-p="' + c.dataset.q + '"]'); p.disabled = !c.checked; if (c.checked) sel[c.dataset.q] = +p.value; else delete sel[c.dataset.q]; count(); };
      });
      $('qList').querySelectorAll('[data-p]').forEach(function (p) { p.oninput = function () { if (sel[p.dataset.p] !== undefined) sel[p.dataset.p] = +p.value; count(); }; });
      count();
    }
    var TYPES_BP = ['single', 'multi', 'tf', 'short'];
    function blueprint() {
      var box = $('bpRows'); if (!box) return;
      var cid = $('f_course').value, planned = e.blueprint || {};
      var ids = Object.keys(sel).filter(function (k) { return bank.some(function (q) { return q.id === k && ((q.courseIds && q.courseIds.length ? q.courseIds : [q.courseId]).indexOf(cid) > -1); }); });
      var have = {};
      ids.forEach(function (k) { var q = bank.filter(function (x) { return x.id === k; })[0]; if (q) have[q.type] = (have[q.type] || 0) + 1; });
      box.innerHTML = TYPES_BP.map(function (t) {
        var want = +($('bp_' + t) ? $('bp_' + t).value : (planned[t] || 0)) || 0, got = have[t] || 0;
        var diff = want - got;
        var state = !want ? ''
          : diff === 0 ? '<span class="bp-ok"><i class="bi bi-check-circle-fill"></i> ' + T('complete', 'تمام') + '</span>'
          : diff > 0 ? '<span class="bp-miss"><i class="bi bi-exclamation-circle-fill"></i> ' + T('missing ', 'ناقص ') + '<span dir="ltr">' + diff + '</span></span>'
          : '<span class="bp-miss"><i class="bi bi-plus-circle-fill"></i> ' + T('over by ', 'زيادة ') + '<span dir="ltr">' + (-diff) + '</span></span>';
        return '<div class="bp-row"><span class="bp-name">' + tLabel(t) + '</span>' +
          '<input type="number" min="0" class="form-control form-control-sm bp-in" id="bp_' + t + '" value="' + want + '" aria-label="' + T('Planned ', 'المطلوب ') + tLabel(t) + '">' +
          '<span class="bp-have">' + T('picked ', 'مختار ') + '<span dir="ltr">' + got + '</span> ' + T('of', 'من') + ' <span dir="ltr">' + want + '</span></span>' + state + '</div>';
      }).join('');
      TYPES_BP.forEach(function (t) { var i = $('bp_' + t); if (i) i.oninput = blueprint; });
    }

    function count() {
      var cid = $('f_course').value, ids = Object.keys(sel).filter(function (k) { return bank.some(function (q) { return q.id === k && ((q.courseIds && q.courseIds.length ? q.courseIds : [q.courseId]).indexOf(cid) > -1); }); });
      $('selCount').textContent = ids.length + ' ' + T('selected · total points ', 'محدد · مجموع الدرجات ') + ids.reduce(function (s, k) { return s + (sel[k] || 0); }, 0);
      blueprint();
    }
    $('f_course').onchange = function () { sel = {}; drawQs(); blueprint(); };
    $('f_rc').oninput = drawQs;
    drawQs();

    async function save() {
      var err = $('exErr'); err.classList.add('d-none');
      var title = $('f_title').value.trim(), cid = $('f_course').value, rc = +$('f_rc').value || 0;
      var ids = Object.keys(sel).filter(function (k) { return bank.some(function (q) { return q.id === k && ((q.courseIds && q.courseIds.length ? q.courseIds : [q.courseId]).indexOf(cid) > -1); }); });
      var msg = !title ? T('Please enter a title', 'من فضلك اكتب عنوان الامتحان') : (!$('f_opens').value || !$('f_closes').value) ? T('Set both the opening and the closing time', 'حدد وقت الفتح ووقت الإغلاق') : new Date($('f_closes').value) <= new Date($('f_opens').value) ? T('Closing time must be after opening time', 'وقت الإغلاق لازم يكون بعد وقت الفتح') :
        +$('f_dur').value < 1 ? T('The duration must be at least 1 minute', 'المدة لازم تكون دقيقة واحدة على الأقل') : (!rc && !ids.length) ? T('Select at least one question (or set a random count)', 'اختر سؤالاً واحداً على الأقل (أو حدد عدداً عشوائياً)') :
        rc > bank.filter(function (q) { return ((q.courseIds && q.courseIds.length ? q.courseIds : [q.courseId]).indexOf(cid) > -1); }).length ? T('Random count is larger than the number of questions in the bank', 'العدد العشوائي أكبر من عدد الأسئلة في البنك') : '';
      if (msg) { err.textContent = msg; err.classList.remove('d-none'); window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' }); return null; }
      var x = Object.assign({}, e, {
        title: title, note: $('f_note').value.trim(), courseId: cid, type: $('f_type').value, status: $('f_status').value, opens: fromLocalInput($('f_opens').value), closes: fromLocalInput($('f_closes').value),
        duration: +$('f_dur').value, passMark: +$('f_pass').value, attempts: Math.max(1, Math.round(+$('f_att').value || 1)), password: $('f_pw').value.trim(),
        allowlist: [].map.call($('f_allow').selectedOptions, function (o) { return o.value; }), year: $('f_year').value.trim(),
        blueprint: TYPES_BP.reduce(function (o, t) { var i = $('bp_' + t); o[t] = i ? (+i.value || 0) : 0; return o; }, {}),
        collaborators: co,
        edits: (e.edits || []).concat([{ by: 'Dr. Ahmed Hassan', at: new Date().toISOString(), what: T('saved the exam settings', 'حفظ إعدادات الامتحان') }]).slice(-20), shuffleQuestions: $('f_shq').checked, shuffleOptions: $('f_sho').checked,
        allowBack: $('f_back_1').checked, calculator: $('f_calc').checked, gradeRelease: $('f_gr').value, answerReview: $('f_ar').value, randomCount: rc, randomPoints: +$('f_rp').value || 1,
        questions: rc ? [] : ids.map(function (k) { return { qid: k, points: sel[k] }; })
      });
      delete x.courseTitle;
      return API.saveExam(x);
    }
    main.querySelector('#exForm').onsubmit = async function (ev) { ev.preventDefault(); var s = await save(); if (s) { Core.toast(T('Exam saved', 'تم حفظ الامتحان'), 'success'); setTimeout(function () { location.href = 'doctor-exams.html'; }, 600); } };
    $('saveCopy').onclick = async function () { var s = await save(); if (s) location.href = 'attempt.html?exam=' + s.id + '&preview=1'; };

    /* copy the timing and rules of an earlier exam, without its questions */
    $('impSet').onclick = async function () {
      var list = (await API.exams()).filter(function (x) { return x.id !== id; });
      if (!list.length) { Core.toast(T('There is no other exam to copy from yet', 'مفيش امتحان تاني تنسخ منه لسه'), 'info'); return; }
      var m = Core.modal({ title: T('Copy settings from an exam', 'استيراد إعدادات من امتحان'),
        body: '<p class="small text-body-secondary">' + T('Duration, pass mark, moving between questions, calculator, shuffling, release and the instructions are copied. Questions are not.', 'هيتنقل: المدة، درجة النجاح، التنقل، الآلة الحاسبة، الخلط، النشر، والتعليمات. الأسئلة لأ.') + '</p>' +
          '<select class="form-select" id="impEx">' + list.map(function (x) { return '<option value="' + x.id + '">' + esc(x.title) + ' — ' + esc(L(x.courseTitle)) + '</option>'; }).join('') + '</select>',
        footer: '<button class="btn btn-outline-secondary" data-bs-dismiss="modal">' + T('Cancel', 'إلغاء') + '</button><button class="btn btn-primary" id="impGo">' + T('Copy', 'استورد') + '</button>' });
      m.el.querySelector('#impGo').onclick = async function () {
        var src = await API.exam(m.el.querySelector('#impEx').value);
        $('f_dur').value = src.duration; $('f_pass').value = src.passMark;
        $('f_back_1').checked = !!src.allowBack; $('f_back_0').checked = !src.allowBack;
        $('f_calc').checked = !!src.calculator; $('f_shq').checked = !!src.shuffleQuestions; $('f_sho').checked = !!src.shuffleOptions;
        $('f_gr').value = src.gradeRelease; $('f_ar').value = src.answerReview; $('f_note').value = src.note || '';
        $('f_rc').value = src.randomCount || 0; $('f_rp').value = src.randomPoints || 1; drawQs();
        m.close(); Core.toast(T('Settings copied — review them before saving', 'الإعدادات اتنقلت — راجعها قبل الحفظ'), 'success');
      };
    };

    /* save this exam's shape as a template */
    $('saveTpl').onclick = function () {
      var m = Core.modal({ title: T('Save as template', 'احفظ كقالب'),
        body: '<p class="small text-body-secondary">' + T('The timing, marks and rules are saved. Questions are not.', 'المدة والدرجات والقواعد بتتحفظ. الأسئلة لأ.') + '</p><label class="form-label" for="tplName">' + T('Template name', 'اسم القالب') + '</label><input class="form-control" id="tplName" value="' + esc($('f_title').value || '') + '">',
        footer: '<button class="btn btn-outline-secondary" data-bs-dismiss="modal">' + T('Cancel', 'إلغاء') + '</button><button class="btn btn-primary" id="tplGo">' + T('Save', 'حفظ') + '</button>' });
      m.el.querySelector('#tplGo').onclick = async function () {
        var name = m.el.querySelector('#tplName').value.trim();
        if (!name) { Core.toast(T('Give the template a name', 'اكتب اسم للقالب'), 'danger'); return; }
        await API.saveTemplate(name, { courseId: $('f_course').value, type: $('f_type').value, duration: +$('f_dur').value, passMark: +$('f_pass').value,
          allowBack: $('f_back_1').checked, calculator: $('f_calc').checked, shuffleQuestions: $('f_shq').checked, shuffleOptions: $('f_sho').checked,
          randomCount: +$('f_rc').value || 0, randomPoints: +$('f_rp').value || 1, gradeRelease: $('f_gr').value, answerReview: $('f_ar').value });
        m.close(); Core.toast(T('Template saved', 'القالب اتحفظ'), 'success');
      };
    };
  };

  /* ======================= RESULTS ======================= */
  P.doctorResults = async function (main) {
    var id = qs('id');
    async function draw() {
      var r = await Promise.all([API.exam(id), API.examAttempts(id), API.questions()]);
      var e = r[0], atts = r[1], bank = r[2], qm = {}; bank.forEach(function (q) { qm[q.id] = q; });
      var course = await API.course(e.courseId), enrolled = course.students.length;
      var studs = await API.students(), sinfo = {}; studs.forEach(function (x) { sinfo[x.id] = x; });
      var counted = Core.countedAttempts(atts);       /* one attempt per student, per Core.ATTEMPT_RULE */
      var pcts = counted.map(pctOf), who = {}; counted.forEach(function (a) { who[a.userId] = 1; });
      var passed = counted.filter(function (a) { return pctOf(a) >= e.passMark; }).length;
      var buckets = [[0, 49], [50, 59], [60, 69], [70, 79], [80, 89], [90, 100]].map(function (b) { return { l: b[0] + '–' + b[1], n: pcts.filter(function (p) { var v = Math.round(p); return v >= b[0] && v <= b[1]; }).length }; });
      var maxN = Math.max.apply(null, buckets.map(function (b) { return b.n; }).concat([1]));
      var qstat = {}; e.questions.forEach(function (x) { qstat[x.qid] = { n: 0, ok: 0 }; });
      atts.forEach(function (a) { a.qs.forEach(function (x) { var q = qm[x.qid]; if (!q || !qstat[x.qid]) return; var g = API.util.gradeQ(q, a.answers[x.qid], x.points, a.manual ? a.manual[x.qid] : undefined); qstat[x.qid].n++; if (g.status === 'correct') qstat[x.qid].ok++; }); });
      var hard = Object.keys(qstat).filter(function (k) { return qstat[k].n && qm[k]; }).map(function (k) { return { q: qm[k], pct: Math.round(qstat[k].ok / qstat[k].n * 100) }; }).sort(function (a, b) { return a.pct - b.pct; }).slice(0, 5);
      var tiles = [[T('Attended', 'الحاضرون'), '<span dir="ltr">' + Object.keys(who).length + ' / ' + enrolled + '</span>'], [T('Average', 'المتوسط'), r1(avg(pcts)) + '%'], [T('Highest', 'الأعلى'), (pcts.length ? r1(Math.max.apply(null, pcts)) : 0) + '%'], [T('Lowest', 'الأدنى'), (pcts.length ? r1(Math.min.apply(null, pcts)) : 0) + '%'], [T('Pass rate', 'نسبة النجاح'), (counted.length ? Math.round(passed / counted.length * 100) : 0) + '%']];

      main.innerHTML =
        '<nav class="no-print" aria-label="breadcrumb"><ol class="breadcrumb"><li class="breadcrumb-item"><a href="doctor-exams.html">' + T('Exams', 'الامتحانات') + '</a></li><li class="breadcrumb-item active">' + esc(e.title) + '</li></ol></nav>' +
        '<div class="d-flex flex-wrap justify-content-between align-items-start gap-2 mb-4"><div><h2 class="h4 mb-1">' + esc(e.title) + '</h2><div class="text-body-secondary">' + esc(L(e.courseTitle)) + ' · ' + Core.typeLabel(e.type) + ' · ' + examStatusBadge(e.status) + '</div></div>' +
        '<div class="d-flex gap-2 flex-wrap no-print">' + (e.gradeRelease === 'manual' && !e.gradesReleased ? '<button class="btn btn-warning" id="release"><i class="bi bi-megaphone me-1"></i>' + T('Release grades', 'نشر الدرجات') + '</button>' : '') +
        '<div class="btn-group"><button class="btn btn-outline-primary" id="exCsv"><i class="bi bi-download me-1"></i>' + T('Export the results', 'تصدير النتائج') + '</button><button class="btn btn-outline-primary dropdown-toggle dropdown-toggle-split" data-bs-toggle="dropdown" aria-expanded="false"><span class="visually-hidden">' + T('Other export formats', 'صيغ تصدير تانية') + '</span></button><ul class="dropdown-menu dropdown-menu-end"><li><h6 class="dropdown-header">' + T('A file for the registrar', 'ملف للتسجيل') + '</h6></li><li><button class="dropdown-item" id="exCsv2"><i class="bi bi-file-earmark-excel me-2"></i>' + T('Excel (CSV), every student', 'Excel (CSV)، كل الطلاب') + '</button></li><li><button class="dropdown-item" id="exPdf"><i class="bi bi-file-earmark-pdf me-2"></i>' + T('PDF from the print dialog', 'PDF من نافذة الطباعة') + '</button></li></ul></div>' +
        '<button class="btn btn-outline-secondary" id="prn"><i class="bi bi-printer me-1"></i>' + T('Print', 'طباعة') + '</button><a class="btn btn-outline-secondary" href="doctor-exam-edit.html?id=' + id + '"><i class="bi bi-pencil me-1"></i>' + T('Edit', 'تعديل') + '</a></div></div>' +
        '<div class="row g-3 mb-4">' + tiles.map(function (t) { return '<div class="col-6 col-lg"><div class="card stat-tile"><div class="card-body"><div class="small text-body-secondary">' + t[0] + '</div><div class="num">' + t[1] + '</div></div></div></div>'; }).join('') + '</div>' +
        '<div id="runningBox" class="mb-4"></div>' +
        '<div class="row g-4 mb-4"><div class="col-lg-6"><div class="card h-100"><div class="card-header fw-semibold">' + T('Grade distribution', 'توزيع الدرجات') + '</div><div class="card-body"><div class="d-flex align-items-end gap-2" style="height:170px">' +
        (window.CQS.lang === 'ar' ? buckets.slice().reverse() : buckets).map(function (b) { return '<div class="flex-fill text-center d-flex flex-column justify-content-end h-100"><div class="small fw-semibold">' + b.n + '</div><div style="height:' + Math.round(b.n / maxN * 120) + 'px;min-height:3px;background:var(--brand);border-radius:.3rem .3rem 0 0"></div><div class="small text-body-secondary mt-1" dir="ltr">' + b.l + '</div></div>'; }).join('') + '</div></div></div></div>' +
        '<div class="col-lg-6"><div class="card h-100"><div class="card-header fw-semibold">' + T('Hardest questions', 'أصعب الأسئلة') + '</div><div class="list-group list-group-flush">' +
        (hard.length ? hard.map(function (h) { return '<div class="list-group-item"><div class="d-flex justify-content-between gap-2"><span class="truncate-2" dir="auto">' + esc(h.q.text) + '</span><span class="badge text-bg-' + (h.pct < 50 ? 'danger' : 'secondary') + ' align-self-start">' + h.pct + '%</span></div></div>'; }).join('') : '<div class="p-3">' + Core.empty('bi-bar-chart', T('No data yet', 'لا توجد بيانات')) + '</div>') + '</div></div></div></div>' +
        '<div class="card"><div class="card-header d-flex justify-content-between align-items-center"><span class="fw-semibold">' + T('Results', 'النتائج') + '</span><span class="badge text-bg-secondary">' + pl(atts.filter(function (a, i, arr) { return arr.findIndex(function (x) { return x.userId === a.userId; }) === i; }).length, ['طالب واحد', 'طالبان', '{n} طلاب', '{n} طالباً'], ['student', 'students']) + '</span></div>' +
        (atts.length ? '<div class="table-responsive"><table class="table table-hover mb-0" id="resTable"><thead><tr><th>' + T('Student', 'الطالب') + '</th><th>' + T('Score', 'الدرجة') + '</th><th>%</th><th>' + T('Time', 'الوقت') + '</th><th>' + T('Tab exits', 'الخروج') + '</th><th>' + T('Status', 'الحالة') + '</th><th class="no-print"></th></tr></thead><tbody>' +
        counted.sort(function (a, b) { return a.userName.localeCompare(b.userName); }).map(function (a) {
          var p = Math.round(pctOf(a)), tries = atts.filter(function (x) { return x.userId === a.userId; }).length;
          return '<tr><td>' + esc(a.userName) + (tries > 1 ? ' <span class="badge text-bg-light border">' + pl(tries, ['محاولة', 'محاولتان', '{n} محاولات', '{n} محاولة'], ['attempt', 'attempts']) + '</span>' : '') + '</td><td dir="ltr" class="text-end">' + a.score + ' / ' + a.max + '</td><td>' + p + '%</td><td>' + minsOf(a) + '</td><td>' + (a.tabLeaves ? '<span class="badge text-bg-warning">' + pl(a.tabLeaves, ['مرة واحدة', 'مرتين', '{n} مرات', '{n} مرة'], ['time', 'times']) + '</span>' : T('never', 'ولا مرة')) + '</td><td>' + (a.pending ? '<span class="badge text-bg-warning">' + T('Needs grading', 'يحتاج تصحيح') + '</span>' : p >= e.passMark ? '<span class="badge text-bg-success">' + T('Pass', 'ناجح') + '</span>' : '<span class="badge text-bg-danger">' + T('Fail', 'راسب') + '</span>') + '</td><td class="text-end no-print text-nowrap"><button class="btn btn-sm btn-outline-primary" data-a="' + a.id + '">' + T('Review / grade', 'مراجعة / تصحيح') + '</button> <button class="btn btn-sm btn-outline-secondary" data-reopen="' + a.id + '">' + T('Reopen', 'إعادة فتح') + '</button></td></tr>';
        }).join('') + '</tbody></table></div>' : '<div class="card-body">' + Core.empty('bi-inbox', T('No submissions yet', 'لا توجد تسليمات بعد'), T('Grades appear here as students submit. The exam closes ', 'الدرجات هتظهر هنا أول ما الطلاب تسلّم. الامتحان بيقفل ') + '<span data-raw>' + fmtDateTime(e.closes) + '</span>') + '</div>') + '</div>';

      var runBox = main.querySelector('#runningBox');
      if (runBox) {
        var running = await API.running(id);
        runBox.innerHTML = running.length ? '<div class="card"><div class="card-header d-flex justify-content-between align-items-center"><span class="fw-semibold"><i class="bi bi-broadcast me-1"></i>' + T('Running right now', 'قيد الحل الآن') + '</span><span class="badge text-bg-secondary">' + running.length + '</span></div><div class="table-responsive"><table class="table mb-0"><thead><tr><th>' + T('Student', 'الطالب') + '</th><th>' + T('Started', 'بدأ') + '</th><th>' + T('Closes', 'بيقفل') + '</th><th>' + T('Answered', 'الإجابات') + '</th><th class="no-print"></th></tr></thead><tbody>' +
          running.map(function (a) {
            return '<tr><td>' + esc(a.userName) + '</td><td>' + fmtWhen(a.startedAt) + '</td><td>' + fmtWhen(Date.now() + a.remainingMs) + (a.extraMs ? ' <span class="badge text-bg-light border">+' + Math.round(a.extraMs / 60000) + ' ' + T('min', 'دقيقة') + '</span>' : '') + '</td><td><span dir="ltr">' + a.answered + ' / ' + a.total + '</span>' + (a.queue ? ' · <span class="sync-wait">' + T('not synced yet', 'لسه مش متزامن') + '</span>' : '') + '</td><td class="text-end text-nowrap no-print"><button class="btn btn-sm btn-outline-secondary" data-ext="' + a.id + '">+10 ' + T('min', 'دقايق') + '</button> <button class="btn btn-sm btn-outline-danger" data-close="' + a.id + '">' + T('Close and submit', 'إغلاق وتسليم') + '</button></td></tr>';
          }).join('') + '</tbody></table></div></div>' : '';
        runBox.querySelectorAll('[data-ext]').forEach(function (b) {
          b.onclick = async function () {
            var r = await API.extendAttempt(b.dataset.ext, 10), gained = Math.round(((r && r.gainedMs) || 0) / 60000);
            if (gained >= 1) Core.toast(T(pl(gained, ['دقيقة واحدة', 'دقيقتين', '{n} دقائق', '{n} دقيقة'], ['minute', 'minutes']) + ' added — the student sees it right away',
                                          'اتزود ' + pl(gained, ['دقيقة واحدة', 'دقيقتين', '{n} دقائق', '{n} دقيقة'], ['minute', 'minutes']) + ' — الطالب هيشوفها فوراً'), 'success');
            else if (r && r.gainedMs > 0) Core.toast(T('Less than a minute landed — the exam closes before the rest', 'أقل من دقيقة هي اللي اتزودت — الامتحان بيقفل قبل الباقي'), 'info');
            else Core.toast(T('Nothing was added: the exam closes now. Extend the closing time first.', 'مفيش وقت اتزود: الامتحان بيقفل دلوقتي. مدّد وقت الإغلاق الأول.'), 'warning');
            draw();
          };
        });
        runBox.querySelectorAll('[data-close]').forEach(function (b) {
          b.onclick = async function () {
            var ok = await Core.confirm(T('Close the exam now?', 'تقفل الامتحان دلوقتي؟'), '<p class="mb-0">' + T('The grade is calculated on the answers received so far.', 'الدرجة هتتحسب على اللي اتجاوب لحد اللحظة.') + '</p>', T('Close and submit', 'إغلاق وتسليم'));
            if (!ok) return;
            await API.forceSubmit(b.dataset.close); Core.toast(T('The exam was closed and submitted', 'الامتحان اتقفل واتسلم'), 'success'); draw();
          };
        });
      }
      function minsNum(a) { return Math.max(0, Math.round((new Date(a.finishedAt) - new Date(a.startedAt)) / 60000)); }
      function minsOf(a) { return pl(minsNum(a), ['دقيقة واحدة', 'دقيقتان', '{n} دقائق', '{n} دقيقة'], ['minute', 'minutes']); }
      var rel = main.querySelector('#release');
      if (rel) rel.onclick = async function () { await API.releaseGrades(id); Core.toast(T('Grades released to students', 'تم نشر الدرجات للطلاب'), 'success'); draw(); };
      main.querySelector('#prn').onclick = function () { window.print(); };
      main.querySelector('#exPdf').onclick = function () { Core.toast(T('In the print dialog choose “Save as PDF”', 'من نافذة الطباعة اختر «حفظ بصيغة PDF»'), 'info'); setTimeout(function () { window.print(); }, 700); };
      var exportResults = function () {
        var rows = [[T('Student', 'الطالب'), T('Student number', 'رقم الطالب'), T('Email', 'البريد الإلكتروني'), T('Course', 'المقرر'), T('Exam', 'الامتحان'), T('Score', 'الدرجة'), T('Out of', 'الدرجة الكلية'), T('Percent', 'النسبة'), T('Result', 'النتيجة'), T('Submitted at', 'وقت التسليم'), T('Time in minutes', 'الوقت بالدقائق'), T('Tab exits', 'مرات الخروج')]];
        counted.slice().sort(function (a, b) { return a.userName.localeCompare(b.userName); }).forEach(function (a) {
          var p = Math.round(pctOf(a)), st = sinfo[a.userId] || {};
          rows.push([a.userName, st.code || '', st.email || '', course.code + ' — ' + L(course.title), e.title, a.score, a.max, p,
            a.pending ? T('Needs grading', 'يحتاج تصحيح') : p >= e.passMark ? T('Pass', 'ناجح') : T('Fail', 'راسب'),
            a.finishedAt ? localStamp(a.finishedAt) : '', minsNum(a), a.tabLeaves || 0]);
        });
        var stamp = localDay(Date.now());
        download((e.title + ' - ' + course.code + ' - results ' + stamp).replace(/[^\w\u0600-\u06FF .-]+/g, '') + '.csv',
          rows.map(function (r) { return r.map(csvCell).join(','); }).join('\r\n'));
        Core.toast(T('The file is in your downloads, one row per student', 'الملف اتنزل على جهازك، سطر لكل طالب'), 'success');
      };
      main.querySelector('#exCsv').onclick = exportResults;
      main.querySelector('#exCsv2').onclick = exportResults;
      main.querySelectorAll('[data-a]').forEach(function (b) { b.onclick = function () { reviewModal(b.dataset.a, draw); }; });
      main.querySelectorAll('[data-reopen]').forEach(function (b) {
        b.onclick = async function () {
          var m = Core.modal({ title: T('Reopen one attempt', 'إعادة فتح محاولة'), body: '<p class="small text-body-secondary">' + T('The reason is saved with your name and the time.', 'السبب بيتسجل مع اسمك ووقت الفتح.') + '</p><label class="form-label" for="rpReason">' + T('Reason', 'السبب') + '</label><textarea class="form-control" id="rpReason" rows="2"></textarea>', footer: '<button class="btn btn-outline-secondary" data-bs-dismiss="modal">' + T('Cancel', 'إلغاء') + '</button><button class="btn btn-primary" id="rpGo">' + T('Reopen', 'إعادة فتح') + '</button>' });
          m.el.querySelector('#rpGo').onclick = async function () {
            var r = m.el.querySelector('#rpReason').value.trim();
            if (!r) { Core.toast(T('Write a reason first', 'اكتب السبب الأول'), 'danger'); return; }
            await API.reopenAttempt(b.dataset.reopen, r); m.close(); Core.toast(T('Attempt reopened', 'المحاولة اتفتحت تاني'), 'success'); draw();
          };
        };
      });
    }
    await draw();
  };

  async function reviewModal(attemptId, after) {
    var r = await API.review(attemptId), changed = false;
      var logHtml = r.attempt.log.length ? '<h6 class="mt-3">' + T('Grade change log', 'سجل تعديلات الدرجات') + '</h6>' + r.attempt.log.map(function (g) { return '<div class="small">' + esc(g.by) + ' · ' + fmtDateTime(g.at) + ' · ' + (g.from === undefined ? '—' : g.from) + ' ' + arr() + ' ' + g.to + '</div>'; }).join('') : '';
    var body = '<div class="mb-3 small text-body-secondary">' + esc(r.attempt.userName) + ' · ' + T('Score: ', 'الدرجة: ') + '<strong dir="ltr">' + r.score + ' / ' + r.max + '</strong></div>' +
      r.items.map(function (q, i) {
        var grade = q.type === 'short' ? '<div class="d-flex align-items-center gap-2 mt-2"><label class="small" for="mg-' + q.id + '">' + T('Manual grade (0–', 'درجة يدوية (0–') + q.points + '):</label><input type="number" id="mg-' + q.id + '" class="form-control form-control-sm" style="width:90px" min="0" max="' + q.points + '" step="0.5" value="' + (q.manual !== undefined && q.manual !== null ? q.manual : '') + '"><button class="btn btn-sm btn-primary" data-g="' + q.id + '">' + T('Save', 'حفظ') + '</button></div>' : '';
        return Review.item(q, i).replace(/<\/div>$/, grade + '</div>');
      }).join('');
    var m = Core.modal({ title: T('Attempt review', 'مراجعة المحاولة'), size: 'modal-lg', scroll: true, body: body + logHtml, footer: '<button class="btn btn-primary" data-bs-dismiss="modal">' + T('Close', 'إغلاق') + '</button>' });
    Review.highlight(m.el);
    m.el.querySelectorAll('[data-g]').forEach(function (b) {
      b.onclick = async function () {
        var inp = m.el.querySelector('#mg-' + b.dataset.g), v = parseFloat(inp.value), max = +inp.max;
        if (isNaN(v) || v < 0 || v > max) { Core.toast(T('Enter a grade between 0 and ', 'أدخل درجة بين 0 و ') + max, 'danger'); return; }
        await API.setManual(attemptId, b.dataset.g, v); changed = true; Core.toast(T('Grade saved', 'تم حفظ الدرجة'), 'success');
      };
    });
    m.el.addEventListener('hidden.bs.modal', function () { if (changed) after(); });
  }

  /* ======================= QUESTION BANK ======================= */
  P.doctorQuestions = async function (main) {
    var courses = await API.courses(), fx = { course: '', type: '', diff: '', chapter: '', q: '', arch: '0' };
    var DIFF = [['easy', T('Easy', 'سهل')], ['medium', T('Medium', 'متوسط')], ['hard', T('Hard', 'صعب')]];
    var diffLabel = function (d) { var f = DIFF.filter(function (x) { return x[0] === d; })[0]; return f ? f[1] : ''; };

    async function draw() {
      var all = await API.questions();
      var chapters = [];
      all.forEach(function (x) { if (x.chapter && chapters.indexOf(x.chapter) < 0) chapters.push(x.chapter); });
      chapters.sort();
      var needle = fx.q.trim().toLowerCase();
      var list = all.filter(function (x) {
        if (fx.course && (x.courseIds && x.courseIds.length ? x.courseIds : [x.courseId]).indexOf(fx.course) < 0) return false;
        if (fx.type && x.type !== fx.type) return false;
        if (fx.diff && x.difficulty !== fx.diff) return false;
        if (fx.chapter && x.chapter !== fx.chapter) return false;
        if (fx.arch === '0' && x.archived) return false;
        if (fx.arch === '1' && !x.archived) return false;
        if (needle && (x.text + ' ' + (x.tags || []).join(' ') + ' ' + (x.chapter || '')).toLowerCase().indexOf(needle) < 0) return false;
        return true;
      });
      var sum = list.reduce(function (a, x) { return a + x.points; }, 0);
      main.innerHTML = '<div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3"><h2 class="h4 mb-0"><i class="bi bi-collection me-2"></i>' + T('Question Bank', 'بنك الأسئلة') + '</h2>' +
        '<div class="d-flex gap-2 flex-wrap"><button class="btn btn-outline-secondary" id="exp"><i class="bi bi-download me-1"></i>' + T('Export the bank', 'تصدير البنك') + '</button>' +
        '<button class="btn btn-outline-secondary" id="imp"><i class="bi bi-upload me-1"></i>' + T('Import CSV', 'استيراد CSV') + '</button>' +
        '<button class="btn btn-primary" id="add"><i class="bi bi-plus-lg me-1"></i>' + T('Add question', 'إضافة سؤال') + '</button></div></div>' +
        '<div class="card mb-3"><div class="card-body py-3"><div class="qb-filters">' +
        '<input type="search" class="form-control form-control-sm qb-search" id="fq" value="' + esc(fx.q) + '" placeholder="' + T('Text, tag or chapter…', 'نص، وسم، أو فصل…') + '" aria-label="' + T('Search', 'بحث') + '">' +
        '<select class="form-select form-select-sm" id="fc" aria-label="' + T('Course', 'المادة') + '"><option value="">' + T('All courses', 'كل المواد') + '</option>' + courseOpts(courses, fx.course) + '</select>' +
        '<select class="form-select form-select-sm" id="ft" aria-label="' + T('Type', 'النوع') + '"><option value="">' + T('All types', 'كل الأنواع') + '</option>' + Object.keys(TYPES).map(function (t) { return '<option value="' + t + '"' + (fx.type === t ? ' selected' : '') + '>' + tLabel(t) + '</option>'; }).join('') + '</select>' +
        '<select class="form-select form-select-sm" id="fd" aria-label="' + T('Difficulty', 'الصعوبة') + '"><option value="">' + T('All levels', 'كل المستويات') + '</option>' + DIFF.map(function (x) { return '<option value="' + x[0] + '"' + (fx.diff === x[0] ? ' selected' : '') + '>' + x[1] + '</option>'; }).join('') + '</select>' +
        '<select class="form-select form-select-sm" id="fch" aria-label="' + T('Chapter', 'الفصل') + '"><option value="">' + T('All chapters', 'كل الفصول') + '</option>' + chapters.map(function (c) { return '<option value="' + esc(c) + '"' + (fx.chapter === c ? ' selected' : '') + '>' + esc(c) + '</option>'; }).join('') + '</select>' +
        '</div><div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mt-3"><span class="qb-count" id="qbCount"></span>' +
        '<div class="form-check form-switch mb-0"><input class="form-check-input" type="checkbox" id="farch"' + (fx.arch === '1' ? ' checked' : '') + '><label class="form-check-label" for="farch">' + T('Archived only', 'المؤرشف بس') + '</label></div></div></div></div>' +
        '<div id="qbList"></div>';
      /* the generic page search would sit above the filter bar and do nothing extra */
      if (Core.dropPageSearch) Core.dropPageSearch();
      var box = main.querySelector('#qbList');
      box.innerHTML = list.length ? '<div class="card"><div class="list-group list-group-flush">' + list.map(function (q) {
        var c = courses.filter(function (x) { return x.id === q.courseId; })[0];
        return '<div class="list-group-item qb-row"><div class="flex-grow-1"><div class="truncate-2" dir="auto" style="white-space:pre-wrap">' + esc(q.text) + '</div>' +
          '<div class="qb-meta mt-2"><span class="badge text-bg-light border">' + tLabel(q.type) + '</span>' +
          (q.courseIds && q.courseIds.length > 1 ? q.courseIds.map(function (cid) { var cc = courses.filter(function (y) { return y.id === cid; })[0]; return '<span class="badge text-bg-light border qb-shared" title="' + T('shared with another course', 'مشترك مع مادة تانية') + '">' + esc(cc ? cc.code : '') + '</span>'; }).join('') : (c ? '<span class="badge text-bg-light border">' + esc(c.code) + '</span>' : '')) +
          (q.chapter ? '<span class="badge qb-chapter"><i class="bi bi-bookmark me-1"></i>' + esc(q.chapter) + '</span>' : '') +
          (q.difficulty ? '<span class="badge qb-diff qb-' + q.difficulty + '">' + diffLabel(q.difficulty) + '</span>' : '') +
          (q.tags || []).slice(0, 2).map(function (t) { return '<span class="badge qb-tag">#' + esc(t) + '</span>'; }).join('') +
          ((q.tags || []).length > 2 ? '<span class="badge qb-tag qb-tag-more" data-bs-toggle="tooltip" data-bs-placement="top" title="' + esc(q.tags.slice(2).join(' · ')) + '">+' + (q.tags.length - 2) + '</span>' : '') +
          '<span class="qb-stat">' + q.points + ' ' + T('pts', 'درجة') + '</span>' +
          (q.usedIn ? '<span class="qb-stat" title="' + esc((q.usedTitles || []).join(' · ')) + '"><i class="bi bi-collection me-1"></i>' + pl(q.usedIn, ['امتحان', 'امتحانين', '{n} امتحانات', '{n} امتحان'], ['exam', 'exams']) + '</span>' : '<span class="qb-stat qb-new">' + T('never used yet', 'لسه ما استخدمش') + '</span>') +
          (q.pctCorrect !== null && q.pctCorrect !== undefined ? '<span class="qb-stat ' + (q.pctCorrect < 40 ? 'qb-hard-hit' : q.pctCorrect > 80 ? 'qb-easy-hit' : '') + '" title="' + esc(T(q.pctCorrect + '% got it right, out of ' + q.answers + ' answers', q.pctCorrect + '% جاوبوه صح، من ' + q.answers + ' إجابة')) + '"><i class="bi bi-graph-up me-1"></i><span dir="ltr">' + q.pctCorrect + '%</span> ' + T('right', 'صح') + '</span>' : '') +
          (q.review && q.review.state === 'done' ? '<span class="badge qb-review-ok" title="' + esc(q.review.note || '') + '"><i class="bi bi-check2-circle me-1"></i>' + T('reviewed by ', 'مراجَع من ') + esc(q.review.by || '') + '</span>'
            : q.review && q.review.state === 'pending' ? '<span class="badge qb-review-wait"><i class="bi bi-hourglass-split me-1"></i>' + T('with ', 'عند ') + esc(q.review.by || '') + T(' for review', ' للمراجعة') + '</span>' : '') +
          (q.archived ? '<span class="badge text-bg-secondary">' + T('archived', 'مؤرشف') + '</span>' : '') +
          '</div></div><div class="text-nowrap d-flex gap-1">' +
          '<button class="btn btn-sm btn-outline-secondary" data-e="' + q.id + '" aria-label="' + T('Edit', 'تعديل') + '"><i class="bi bi-pencil"></i></button>' +
          '<button class="btn btn-sm btn-outline-secondary" data-c="' + q.id + '" aria-label="' + T('Duplicate', 'نسخة') + '" title="' + T('Make a copy', 'اعمل نسخة') + '"><i class="bi bi-files"></i></button>' +
          '<button class="btn btn-sm btn-outline-secondary" data-v="' + q.id + '" aria-label="' + T('Send for review', 'ابعت للمراجعة') + '" title="' + T('Send for review', 'ابعت للمراجعة') + '"><i class="bi bi-person-check"></i></button>' +
          (q.archived ? '<button class="btn btn-sm btn-outline-secondary" data-r="' + q.id + '" aria-label="' + T('Restore', 'رجّعه') + '" title="' + T('Restore', 'رجّعه') + '"><i class="bi bi-arrow-counterclockwise"></i></button>'
            : '<button class="btn btn-sm btn-del" data-d="' + q.id + '" aria-label="' + T('Delete', 'حذف') + '"><i class="bi bi-trash"></i></button>') +
          '</div></div>';
      }).join('') + '</div></div>' : Core.empty('bi-collection', all.length ? T('No questions match these filters', 'مفيش أسئلة بالمواصفات دي') : T('This course has no questions yet', 'المادة دي مفيش فيها أسئلة لسه'), all.length ? T('Clear a filter or add a new question.', 'شيل فلتر أو ضيف سؤال جديد.') : T('Add the first one from “Add question” above and the bank starts here.', 'ضيف أول سؤال من زرار «إضافة سؤال» فوق، والبنك يبدأ من هنا.'));

      main.querySelectorAll('[data-bs-toggle="tooltip"]').forEach(function (el) { if (window.bootstrap) new window.bootstrap.Tooltip(el); });
      main.querySelector('#qbCount').innerHTML = '<b>' + pl(list.length, ['سؤال', 'سؤالان', '{n} أسئلة', '{n} سؤالاً'], ['question', 'questions']) + '</b> · <b>' + pl(sum, ['درجة', 'درجتان', '{n} درجات', '{n} درجة'], ['point', 'points']) + '</b> ' + T('in total', 'في الإجمالي') +
        (list.length !== all.length ? ' <span class="text-body-secondary">' + T('out of ', 'من أصل ') + '<span dir="ltr">' + all.length + '</span></span>' : '');

      var wire = function (id, key, ev) { var el = main.querySelector('#' + id); el[ev || 'onchange'] = function () { fx[key] = this.value; draw(); }; };
      /* the list redraws on every keystroke, so the field has to get its focus and caret back or it stops after one letter */
      main.querySelector('#fq').oninput = function () {
        fx.q = this.value; var pos = this.selectionStart;
        draw().then(function () { var n = main.querySelector('#fq'); if (n) { n.focus(); try { n.setSelectionRange(pos, pos); } catch (e) {} } });
      };
      wire('fc', 'course'); wire('ft', 'type'); wire('fd', 'diff'); wire('fch', 'chapter');
      main.querySelector('#farch').onchange = function () { fx.arch = this.checked ? '1' : '0'; draw(); };
      main.querySelector('#add').onclick = function () { editor(null); };
      main.querySelector('#imp').onclick = importer;
      main.querySelector('#exp').onclick = function () { download('question-bank.csv', bankCSV(all)); Core.toast(T('The bank is in your downloads', 'البنك اتنزل على جهازك'), 'success'); };
      main.querySelectorAll('[data-e]').forEach(function (b) { b.onclick = function () { editor(list.filter(function (q) { return q.id === b.dataset.e; })[0]); }; });
      main.querySelectorAll('[data-c]').forEach(function (b) {
        b.onclick = async function () { var c = await API.duplicateQuestion(b.dataset.c); Core.toast(T('Copy created — edit it now', 'النسخة اتعملت — عدّلها دلوقتي'), 'success'); editor(c); };
      });
      main.querySelectorAll('[data-v]').forEach(function (b) {
        b.onclick = function () { reviewModal(list.filter(function (q) { return q.id === b.dataset.v; })[0]); };
      });
      main.querySelectorAll('[data-r]').forEach(function (b) {
        b.onclick = async function () { await API.restoreQuestion(b.dataset.r); Core.toast(T('Question restored', 'السؤال رجع للبنك'), 'success'); draw(); };
      });
      main.querySelectorAll('[data-d]').forEach(function (b) {
        b.onclick = async function () {
          var q = list.filter(function (x) { return x.id === b.dataset.d; })[0];
          if (!(await Core.confirmDelete(q.text.slice(0, 60) + (q.text.length > 60 ? '…' : '')))) return;
          var r = await API.deleteQuestion(q.id);
          if (r && r.archived) Core.toast(T('It is used in ', 'السؤال مستخدم في ') + pl(r.exams.length, ['امتحان واحد', 'امتحانين', '{n} امتحانات', '{n} امتحان'], ['exam', 'exams']) + T(', so it was archived instead of deleted. Old exams keep it.', '، فاتأرشف بدل ما يتمسح. الامتحانات القديمة بتفضل شايفاه.'), 'info');
          else Core.toast(T('Question deleted', 'تم حذف السؤال'), 'success');
          draw();
        };
      });
    }

    /* send one question to a colleague, and record what they said */
    function reviewModal(q) {
      if (!q) return;
      var cur = q.review || null;
      var m = Core.modal({ title: T('Send for review', 'ابعت سؤال للمراجعة'), scroll: true,
        body: (cur ? '<div class="alert alert-' + (cur.state === 'done' ? 'success' : 'warning') + '">' + (cur.state === 'done'
            ? T('Reviewed by ', 'اتراجع من ') + esc(cur.by || '') + (cur.note ? ' — ' + esc(cur.note) : '')
            : T('Waiting for ', 'مستني ') + esc(cur.by || '')) + '</div>' : '') +
          '<div class="mb-3"><label class="form-label" for="rvBy">' + T('Colleague name', 'اسم الزميل') + '</label><input class="form-control" id="rvBy" value="' + esc(cur ? cur.by || '' : '') + '"></div>' +
          '<div class="mb-3"><label class="form-label" for="rvNote">' + T('Note for the reviewer', 'ملاحظة للمراجع') + '</label><textarea class="form-control" id="rvNote" rows="2">' + esc(cur ? cur.note || '' : '') + '</textarea></div>' +
          '<div class="form-text">' + T('The question keeps its text while it is with the reviewer. Mark it reviewed when they answer.', 'السؤال بيفضل زي ما هو وهو عند المراجع. علّمه مراجَع لما يرد.') + '</div>',
        footer: '<button class="btn btn-outline-secondary" data-bs-dismiss="modal">' + T('Close', 'إغلاق') + '</button>' +
          (cur ? '<button class="btn btn-outline-danger" id="rvClear">' + T('Clear the review', 'شيل المراجعة') + '</button>' : '') +
          '<button class="btn btn-outline-primary" id="rvSend">' + T('Send for review', 'ابعت للمراجعة') + '</button>' +
          '<button class="btn btn-success" id="rvDone">' + T('Mark reviewed', 'علّمه مراجَع') + '</button>' });
      var $ = function (id) { return m.el.querySelector('#' + id); };
      var who = function () { return $('rvBy').value.trim() || T('a colleague', 'زميل'); };
      $('rvSend').onclick = async function () {
        await API.setQuestionReview(q.id, 'pending', $('rvNote').value.trim(), who());
        m.close(); Core.toast(T('Sent for review', 'اتبعت للمراجعة'), 'success'); draw();
      };
      $('rvDone').onclick = async function () {
        await API.setQuestionReview(q.id, 'done', $('rvNote').value.trim(), who());
        m.close(); Core.toast(T('Marked as reviewed', 'اتعلّم كمراجَع'), 'success'); draw();
      };
      if ($('rvClear')) $('rvClear').onclick = async function () {
        await API.setQuestionReview(q.id, null, '', ''); m.close(); Core.toast(T('Review cleared', 'المراجعة اتشالت'), 'info'); draw();
      };
    }

    /* every question with its tags, in one file the doctor owns */
    function bankCSV(rows) {
      var head = ['course', 'chapter', 'difficulty', 'tags', 'type', 'text', 'option1', 'option2', 'option3', 'option4', 'answer', 'points', 'used_in_exams', 'pct_correct'];
      var q = function (v) { return '"' + String(v === null || v === undefined ? '' : v).replace(/"/g, '""') + '"'; };
      return head.join(',') + '\r\n' + rows.map(function (x) {
        var c = courses.filter(function (y) { return y.id === x.courseId; })[0];
        var ans = x.type === 'multi' ? (x.answer || []).map(function (i) { return i + 1; }).join(';') : x.type === 'single' ? String((x.answer || 0) + 1) : x.type === 'tf' ? String(!!x.answer) : (x.accepted || []).join(';');
        return [q(c ? c.code : ''), q(x.chapter || ''), q(x.difficulty || ''), q((x.tags || []).join(';')), q(x.type), q(x.text),
          q((x.options || [])[0] || ''), q((x.options || [])[1] || ''), q((x.options || [])[2] || ''), q((x.options || [])[3] || ''),
          q(ans), q(x.points), q(x.usedIn || 0), q(x.pctCorrect === null || x.pctCorrect === undefined ? '' : x.pctCorrect)].join(',');
      }).join('\r\n');
    }

    function editor(q) {
      var d = q ? JSON.parse(JSON.stringify(q)) : { courseId: fx.course || courses[0].id, type: 'single', text: '', code: null, options: ['', '', '', ''], answer: 0, accepted: [], points: 2, partial: false };
      if (d.type === 'multi' && !Array.isArray(d.answer)) d.answer = [];
      var m = Core.modal({ title: q ? T('Edit question', 'تعديل السؤال') : T('Add question', 'إضافة سؤال'), size: 'modal-lg', scroll: true, static: true,
        body: '<form id="qf" novalidate><div class="row g-3 mb-3"><div class="col-sm-6"><label class="form-label" for="e_course">' + T('Course', 'المادة') + '</label><select class="form-select" id="e_course">' + courseOpts(courses, d.courseId) + '</select>' +
          '<div class="form-text"><span>' + T('Also used in', 'وكمان في') + ':</span> <span class="shared-courses" dir="ltr">' + courses.filter(function (c) { return c.id !== d.courseId; }).sort(function (a, b) { return a.code < b.code ? -1 : 1; }).map(function (c) {
            return '<label class="shared-course"><input class="form-check-input mt-0" type="checkbox" id="ec-' + c.id + '" value="' + c.id + '"' + ((d.courseIds || []).indexOf(c.id) > -1 ? ' checked' : '') + '><span>' + esc(c.code) + '</span></label>';
          }).join('') + '</span><div class="mt-1">' + T('A shared question is edited once and changes in both courses, and it is never stored twice.', 'السؤال المشترك بيتعدل مرة واحدة وبيتغير في المادتين، ومش بيتحفظ مرتين.') + '</div></div></div>' +
          '<div class="col-sm-6"><label class="form-label" for="e_type">' + T('Type', 'النوع') + '</label><select class="form-select" id="e_type">' + Object.keys(TYPES).map(function (t) { return '<option value="' + t + '"' + (d.type === t ? ' selected' : '') + '>' + tLabel(t) + '</option>'; }).join('') + '</select></div></div>' +
          '<div class="mb-3"><label class="form-label" for="e_text">' + T('Question text', 'نص السؤال') + '</label><textarea class="form-control" id="e_text" rows="3">' + esc(d.text) + '</textarea>' +
          '<div class="qprev mt-2"><div class="qprev-h"><i class="bi bi-eye me-1"></i>' + T('As the student reads it', 'زي ما الطالب هيقراها') + '</div><div class="qprev-b" id="e_prev"></div></div></div>' +
          '<div class="mb-3"><div class="form-check"><input class="form-check-input" type="checkbox" id="e_hasCode"' + (d.code ? ' checked' : '') + '><label class="form-check-label" for="e_hasCode">' + T('Include a code snippet', 'إضافة كود برمجي') + '</label></div>' +
          '<div id="codeBox" class="mt-2' + (d.code ? '' : ' d-none') + '"><select class="form-select w-auto mb-2" id="e_lang">' + ['python', 'javascript', 'java', 'cpp', 'sql', 'html', 'css', 'bash'].map(function (l) { return '<option' + (d.code && d.code.lang === l ? ' selected' : '') + '>' + l + '</option>'; }).join('') + '</select><textarea class="form-control font-monospace" id="e_code" rows="5" dir="ltr">' + esc(d.code ? d.code.src : '') + '</textarea></div></div>' +
          '<div id="ansBox" class="mb-3"></div>' +
          '<div class="row g-3"><div class="col-sm-4"><label class="form-label" for="e_pts">' + T('Default points', 'الدرجة الافتراضية') + '</label><input type="number" min="0.5" step="0.5" class="form-control" id="e_pts" value="' + d.points + '"></div>' +
          '<div class="col-sm-4"><label class="form-label" for="e_ch">' + T('Chapter', 'الفصل') + '</label><input class="form-control" id="e_ch" value="' + esc(d.chapter || '') + '" placeholder="' + T('e.g. Cell injury', 'مثال: إصابة الخلية') + '"></div>' +
          '<div class="col-sm-4"><label class="form-label" for="e_diff">' + T('Difficulty', 'مستوى الصعوبة') + '</label><select class="form-select" id="e_diff">' + [['easy', T('Easy', 'سهل')], ['medium', T('Medium', 'متوسط')], ['hard', T('Hard', 'صعب')]].map(function (x) { return '<option value="' + x[0] + '"' + ((d.difficulty || 'medium') === x[0] ? ' selected' : '') + '>' + x[1] + '</option>'; }).join('') + '</select></div></div>' +
          '<div class="mb-3"><label class="form-label" for="e_tags">' + T('Tags (separated by comma)', 'الوسوم (مفصولة بفاصلة)') + '</label><input class="form-control" id="e_tags" value="' + esc((d.tags || []).join(', ')) + '" placeholder="' + T('e.g. inflammation, exam 2024', 'مثال: التهاب، امتحان 2024') + '"><div class="form-text">' + T('Tags make the bank searchable and let you pull a pool by topic.', 'الوسوم بتخلي البنك قابل للبحث وبتخليك تسحب بول بموضوع معين.') + '</div></div>' +
          '<div id="qErr" class="alert alert-danger mt-3 d-none"></div></form>',
        footer: '<button class="btn btn-outline-secondary" data-bs-dismiss="modal">' + T('Cancel', 'إلغاء') + '</button><button class="btn btn-primary" id="qSave">' + T('Save', 'حفظ') + '</button>' });
      var $ = function (i) { return m.el.querySelector('#' + i); };
      $('e_hasCode').onchange = function () { $('codeBox').classList.toggle('d-none', !this.checked); };
      var drawPrev = function () {
        var v = $('e_text').value.trim(), b = $('e_prev'), dd = Core.dirOf(v);
        b.setAttribute('dir', dd === 'auto' ? 'rtl' : dd);
        b.innerHTML = v ? Core.symHtml(v) : '<span class="text-body-secondary">' + T('The question text appears here the way the student will see it.', 'نص السؤال هيظهر هنا زي ما الطالب هيشوفه.') + '</span>';
      };
      $('e_text').addEventListener('input', drawPrev); drawPrev();

      function drawAns() {
        var t = $('e_type').value, box = $('ansBox');
        if (t === 'single' || t === 'multi') {
          var multi = t === 'multi', opts = d.options.length >= 2 ? d.options : ['', '', '', ''];
          d.options = opts;
          box.innerHTML = '<label class="form-label">' + (multi ? T('Options (tick all correct answers)', 'الاختيارات (علّم كل الإجابات الصحيحة)') : T('Options (select the correct answer)', 'الاختيارات (اختر الإجابة الصحيحة)')) + '</label>' +
            opts.map(function (o, i) { var on = multi ? (d.answer || []).indexOf && (Array.isArray(d.answer) ? d.answer.indexOf(i) > -1 : false) : d.answer === i; return '<div class="input-group mb-2"><div class="input-group-text"><input class="form-check-input mt-0" type="' + (multi ? 'checkbox' : 'radio') + '" name="ca" value="' + i + '"' + (on ? ' checked' : '') + ' aria-label="' + T('Correct', 'صحيح') + '"></div><input class="form-control" data-o="' + i + '" value="' + esc(o) + '" placeholder="' + T('Option ', 'اختيار ') + (i + 1) + '"><button class="btn btn-outline-danger" type="button" data-rm="' + i + '" ' + (opts.length <= 2 ? 'disabled' : '') + ' aria-label="' + T('Remove', 'حذف') + '"><i class="bi bi-x-lg"></i></button></div>'; }).join('') +
            (opts.length < 6 ? '<button type="button" class="btn btn-sm btn-outline-secondary" id="addOpt"><i class="bi bi-plus-lg me-1"></i>' + T('Add option', 'إضافة اختيار') + '</button>' : '') +
            (multi ? '<div class="form-check mt-3"><input class="form-check-input" type="checkbox" id="e_partial"' + (d.partial ? ' checked' : '') + '><label class="form-check-label" for="e_partial">' + T('Give partial credit', 'درجة جزئية') + '</label></div>' +
              '<div class="row g-2 align-items-end mt-2"><div class="col-sm-5"><label class="form-label" for="e_max">' + T('Maximum answers a student can tick (0 = no limit)', 'أقصى عدد اختيارات للطالب (0 = بدون حد)') + '</label><input type="number" min="0" max="' + opts.length + '" class="form-control" id="e_max" value="' + (d.maxSelections || 0) + '"></div>' +
              '<div class="col-sm-7"><div class="form-text mb-0">' + T('Stops a student from ticking every option on “select all that apply”.', 'بيمنع الطالب إنه يعلّم كل الاختيارات في سؤال «اختر كل الصحيح».') + '</div></div></div>' : '');
          var sync = function () { box.querySelectorAll('[data-o]').forEach(function (i) { d.options[+i.dataset.o] = i.value; }); };
          box.querySelectorAll('[data-rm]').forEach(function (b) { b.onclick = function () { sync(); var i = +b.dataset.rm; d.options.splice(i, 1); d.answer = multi ? (d.answer || []).filter(function (x) { return x !== i; }).map(function (x) { return x > i ? x - 1 : x; }) : (d.answer === i ? 0 : d.answer > i ? d.answer - 1 : d.answer); drawAns(); }; });
          var ad = box.querySelector('#addOpt'); if (ad) ad.onclick = function () { sync(); d.options.push(''); readAns(multi); drawAns(); };
          box.querySelectorAll('[name=ca]').forEach(function (c) { c.onchange = function () { readAns(multi); }; });
        } else if (t === 'tf') {
          box.innerHTML = '<label class="form-label">' + T('Correct answer', 'الإجابة الصحيحة') + '</label><div class="btn-group d-block"><input type="radio" class="btn-check" name="tf" id="tfT" value="true"' + (d.answer === true ? ' checked' : '') + '><label class="btn btn-outline-primary" for="tfT">' + T('True', 'صح') + '</label><input type="radio" class="btn-check" name="tf" id="tfF" value="false"' + (d.answer !== true ? ' checked' : '') + '><label class="btn btn-outline-primary" for="tfF">' + T('False', 'خطأ') + '</label></div>';
        } else {
          box.innerHTML = '<label class="form-label" for="e_acc">' + T('Accepted answers (one per line)', 'الإجابات المقبولة (واحدة في كل سطر)') + '</label><textarea class="form-control" id="e_acc" rows="3">' + esc((d.accepted || []).join('\n')) + '</textarea><div class="form-text">' + T('Answers that do not match are sent to you for manual grading.', 'الإجابات غير المطابقة بتتحول لك للتصحيح اليدوي.') + '</div>';
        }
      }
      function readAns(multi) {
        var checked = [].map.call($('ansBox').querySelectorAll('[name=ca]:checked'), function (c) { return +c.value; });
        d.answer = multi ? checked : (checked[0] === undefined ? 0 : checked[0]);
      }
      var prevType = d.type;
      $('e_type').onchange = function () {
        var t = this.value;
        if (t === 'multi') d.answer = prevType === 'single' && typeof d.answer === 'number' ? [d.answer] : [];
        else if (t === 'single') d.answer = Array.isArray(d.answer) ? (d.answer[0] || 0) : (typeof d.answer === 'number' ? d.answer : 0);
        else if (t === 'tf') d.answer = true;
        prevType = t; drawAns();
      };
      drawAns();

      $('qSave').onclick = async function () {
        var t = $('e_type').value, err = $('qErr'), x = { id: d.id, courseId: $('e_course').value, type: t, text: $('e_text').value.trim(), code: null, options: [], answer: null, accepted: [], points: +$('e_pts').value || 1, partial: false, maxSelections: 0 };
        if ($('e_hasCode').checked && $('e_code').value.trim()) x.code = { lang: $('e_lang').value, src: $('e_code').value };
        var msg = '';
        if (!x.text) msg = T('Please enter the question text', 'من فضلك اكتب نص السؤال');
        if (t === 'single' || t === 'multi') {
          $('ansBox').querySelectorAll('[data-o]').forEach(function (i) { d.options[+i.dataset.o] = i.value; });
          readAns(t === 'multi'); x.options = d.options.map(function (o) { return o.trim(); }); x.answer = d.answer; x.partial = t === 'multi' && $('e_partial').checked;
          if (!msg && x.options.some(function (o) { return !o; })) msg = T('Fill in all options or remove empty ones', 'املأ كل الاختيارات أو احذف الفارغة');
          if (!msg && (t === 'multi' ? !x.answer.length : x.answer === null)) msg = T('Select the correct answer', 'حدد الإجابة الصحيحة');
          if (t === 'multi') {
            var mx = +($('e_max') ? $('e_max').value : 0) || 0;
            if (mx > 0 && mx < x.answer.length) { msg = T('The maximum is smaller than the number of correct answers', 'الحد الأقصى أقل من عدد الإجابات الصحيحة'); }
            x.maxSelections = mx > 0 ? mx : 0;
          }
        } else if (t === 'tf') x.answer = $('ansBox').querySelector('[name=tf]:checked').value === 'true';
        else { x.accepted = $('e_acc').value.split('\n').map(function (s) { return s.trim(); }).filter(Boolean); if (!msg && !x.accepted.length) msg = T('Add at least one accepted answer', 'أضف إجابة مقبولة واحدة على الأقل'); }
        if (msg) { err.textContent = msg; err.classList.remove('d-none'); return; }
        x.courseIds = [x.courseId].concat([].map.call(m.el.querySelectorAll('input[id^=ec-]:checked'), function (c) { return c.value; }));
        x.chapter = $('e_ch').value.trim();
        x.difficulty = $('e_diff').value;
        x.tags = $('e_tags').value.split(',').map(function (t) { return t.trim(); }).filter(Boolean);
        var saved = await API.saveQuestion(x);
        if (saved && saved.ok === false) {
          /* the bank already has this text: ask before adding a twin */
          var yes = await Core.confirm(T('This question is already in the bank', 'السؤال ده موجود في البنك بالفعل'), T('A question with the same text is already there. Save another copy anyway?', 'في سؤال بنفس النص موجود. تحفظ نسخة تانية برضه؟'), T('Save a copy', 'احفظ نسخة'));
          if (!yes) return;
          saved = await API.saveQuestion(x, { allowDuplicate: true });
        }
        m.close(); Core.toast(T('Question saved', 'تم حفظ السؤال'), 'success'); draw();
      };
    }

    /* ---------- import: CSV/Excel, pasted Word text, a report, and a quick fix ---------- */
    function importer() {
      var csvTpl = 'type,text,option1,option2,option3,option4,answer,points,chapter,difficulty,tags\r\n' +
        'single,"What is 2+2?",3,4,5,6,2,1,"مقدمة","easy","أساسيات"\r\n' +
        'multi,"Pick even numbers",1,2,3,4,2;4,2,"أنواع البيانات","medium","امتحان 2024"\r\n' +
        'tf,"The sky is blue",,,,,true,1,"مقدمة","easy",""\r\n' +
        'short,"Capital of Egypt?",,,,,cairo;al qahira,1,"مقدمة","easy","جغرافيا"';
      var wordTpl = '1. نص السؤال الأول\nأ) الاختيار الأول\nب) الاختيار التاني\nج) الاختيار التالت\nد) الاختيار الرابع\nالإجابة: ب\n\n' +
        '2. السؤال التاني صح ولا خطأ؟\nالإجابة: صح\n\n' +
        '3. سؤال بإجابة قصيرة\nالإجابة: القاهرة';

      var m = Core.modal({ title: T('Import questions', 'استيراد أسئلة'), size: 'modal-lg', scroll: true,
        body: '<div class="btn-group w-100 mb-3" role="group"><input type="radio" class="btn-check" name="impMode" id="mCSV" value="csv" checked><label class="btn btn-outline-primary" for="mCSV"><i class="bi bi-filetype-csv me-1"></i>' + T('CSV / Excel file', 'ملف CSV أو Excel') + '</label>' +
          '<input type="radio" class="btn-check" name="impMode" id="mWord" value="word"><label class="btn btn-outline-primary" for="mWord"><i class="bi bi-filetype-docx me-1"></i>' + T('Word file or pasted text', 'ملف Word أو نص ملزوق') + '</label>' +
          '<input type="radio" class="btn-check" name="impMode" id="mQti" value="qti"><label class="btn btn-outline-primary" for="mQti"><i class="bi bi-filetype-xml me-1"></i>' + T('From another platform', 'من منصة تانية') + '</label></div>' +
          '<div class="mb-3"><label class="form-label" for="impCourse">' + T('Import into course', 'استيراد إلى مادة') + '</label><select class="form-select" id="impCourse">' + courseOpts(courses, fx.course) + '</select></div>' +
          '<div id="paneCSV"><p class="small text-body-secondary">' + T('Columns: type, text, option1…option4, answer, points, chapter, difficulty, tags. For one correct answer put the option number (1-4); for several put 1;3; for true/false put true or false; for a short answer list the accepted answers separated by ;', 'الأعمدة: type, text, option1…option4, answer, points, chapter, difficulty, tags. للاختيار الواحد اكتب رقم الاختيار (1-4)، ولأكتر من إجابة 1;3، ولصح/خطأ true أو false، وللإجابة القصيرة الإجابات المقبولة مفصولة بـ ;') + '</p>' +
          '<button class="btn btn-sm btn-outline-secondary mb-3" id="tplCsv"><i class="bi bi-download me-1"></i>' + T('Download the template with a sample row', 'حمّل القالب بصف مثال') + '</button>' +
          '<input type="file" accept=".csv,text/csv" class="form-control" id="impFile"></div>' +
          '<div id="paneWord" class="d-none"><p class="small text-body-secondary">' + T('Paste the questions from Word in this shape: a number and the question, then the options each on its own line (أ) ب) ج) د)), then الإجابة: with the letter. Leave the answer as صح or خطأ for a true/false question, or write the accepted answer for a short one.', 'الصق الأسئلة من Word بالشكل ده: رقم ونص السؤال، وبعده الاختيارات كل واحد في سطر (أ) ب) ج) د))، وبعدهم «الإجابة:» والحرف. ولو صح/خطأ اكتب الإجابة: صح أو خطأ، ولو إجابة قصيرة اكتب الإجابة المقبولة.') + '</p>' +
          '<button class="btn btn-sm btn-outline-secondary mb-3" id="tplWord"><i class="bi bi-input-cursor-text me-1"></i>' + T('Fill the box with a sample', 'املا الخانة بمثال') + '</button>' +
          '<input type="file" accept=".docx" class="form-control mb-2" id="docxFile"><div class="form-text mb-2">' + T('Word .docx files only. An old .doc file cannot be read: open it in Word and save it as .docx first.', 'ملفات Word بصيغة .docx بس. ملف .doc القديم مش هيتقرأ: افتحه في Word واحفظه .docx الأول.') + '</div>' +
          '<textarea class="form-control font-monospace" id="impText" rows="9" dir="auto" placeholder="' + T('Paste here…', 'الصق هنا…') + '"></textarea>' +
          '<button class="btn btn-outline-secondary mt-2" id="parseWord"><i class="bi bi-magic me-1"></i>' + T('Read the questions', 'اقرأ الأسئلة') + '</button></div>' +
          '<div id="paneQti" class="d-none"><p class="small text-body-secondary">' + T('Take an export from Moodle or any platform that writes QTI (a .xml file), or a standard CSV with a questiontext column. Each question becomes a question here with its options and its correct answer.', 'خد تصدير من Moodle أو أي منصة بتطلع QTI (ملف .xml)، أو CSV قياسي فيه عمود questiontext. كل سؤال بيتحول لسؤال هنا باختياراته وإجابته الصح.') + '</p>' +
          '<input type="file" accept=".xml,.csv,text/xml,text/csv" class="form-control" id="qtiFile"><div class="form-text">' + T('QTI 1.2 and 2.1 exports are read. A platform that only exports its own format cannot be read.', 'بيتقرأ تصدير QTI 1.2 و2.1. أي منصة بتطلع صيغتها الخاصة بس مش هتتقرأ.') + '</div></div>' +
          '<div id="impMsg" class="mt-3"></div>',
        footer: '<button class="btn btn-outline-secondary" data-bs-dismiss="modal">' + T('Close', 'إغلاق') + '</button>' });

      var $ = function (id) { return m.el.querySelector('#' + id); };
      var cid = function () { return $('impCourse').value; };
      var good = [], bad = [];

      m.el.querySelectorAll('[name=impMode]').forEach(function (r) {
        r.onchange = function () {
          $('paneCSV').classList.toggle('d-none', this.value !== 'csv');
          $('paneWord').classList.toggle('d-none', this.value !== 'word');
          $('paneQti').classList.toggle('d-none', this.value !== 'qti');
          $('impMsg').innerHTML = '';
        };
      });
      $('tplCsv').onclick = function () { download('questions-template.csv', csvTpl); };
      $('docxFile').onchange = async function () {
        var f = this.files[0]; if (!f) return;
        var msg = $('impMsg');
        if (/\.doc$/i.test(f.name)) { msg.innerHTML = Core.alert('danger', T('That is an old .doc file. Open it in Word and save it as .docx, then drop the new file here.', 'ده ملف .doc قديم. افتحه في Word واحفظه بصيغة .docx وبعدين حط الملف الجديد هنا.')); this.value = ''; return; }
        try {
          var text = await Core.readDocx(f);
          if (!text) { msg.innerHTML = Core.alert('warning', T('The file opened but holds no text. If the questions are in tables or text boxes, copy them and paste them in the box instead.', 'الملف اتفتح بس مفيش نص جواه. لو الأسئلة في جداول أو مربعات نص، انسخها والصقها في الخانة.')); return; }
          var ta = $('impText'); ta.value = text;
          ta.dispatchEvent(new Event('input', { bubbles: true }));
          msg.innerHTML = Core.alert('success', T('Text read from the file. Check it below, then press read the questions.', 'النص اتقرأ من الملف. راجعه تحت وبعدين اضغط اقرأ الأسئلة.'));
        } catch (e) {
          msg.innerHTML = Core.alert('danger', T('This file could not be read as a Word document. Make sure it is a .docx file saved by Word.', 'الملف ده مش مقروء كملف Word. اتأكد إنه .docx محفوظ من Word.'));
        }
      };
      $('tplWord').onclick = function () {
        var ta = $('impText'); ta.value = wordTpl;
        ta.dispatchEvent(new Event('input', { bubbles: true }));
        Core.toast(T('A sample is in the box: read it, then replace it with your own questions', 'المثال اتحط في الخانة: اقراه وبعدين استبدله بأسئلتك'), 'info');
      };

      function base(t, text) {
        return { courseId: cid(), type: t, text: text, code: null, options: [], answer: null, accepted: [], points: 1, partial: false, chapter: '', difficulty: 'medium', tags: [] };
      }

      /* CSV: same columns as the template, plus the new chapter / difficulty / tags */
      $('impFile').onchange = async function () {
        var f = this.files[0]; if (!f) return;
        var rows = parseCSV(await f.text()), head = rows.shift().map(function (h) { return h.trim().toLowerCase(); });
        var idx = function (n) { return head.indexOf(n); };
        good = []; bad = [];
        rows.forEach(function (r, k) {
          var line = k + 2;
          var g = function (n) { var i = idx(n); return i > -1 ? (r[i] || '').trim() : ''; };
          var t = g('type'), text = g('text');
          if (!t && !text) return;
          if (!TYPES[t]) { bad.push({ line: line, why: T('unknown type "', 'نوع غير معروف "') + t + '"' }); return; }
          if (!text) { bad.push({ line: line, why: T('the question text is empty', 'نص السؤال فاضي') }); return; }
          var q = base(t, text);
          q.points = parseFloat(g('points')) || 1;
          q.chapter = g('chapter'); q.difficulty = ['easy', 'medium', 'hard'].indexOf(g('difficulty')) > -1 ? g('difficulty') : 'medium';
          q.tags = g('tags').split(/[;،]/).map(function (x) { return x.trim(); }).filter(Boolean);
          if (t === 'single' || t === 'multi') {
            q.options = ['option1', 'option2', 'option3', 'option4'].map(g).filter(Boolean);
            var nums = g('answer').split(';').map(function (x) { return parseInt(x, 10) - 1; }).filter(function (x) { return x >= 0 && x < q.options.length; });
            if (q.options.length < 2) { bad.push({ line: line, why: T('fewer than two options', 'أقل من اختيارين') }); return; }
            if (!nums.length) { bad.push({ line: line, why: T('the answer is not one of the options', 'الإجابة مش من ضمن الاختيارات') }); return; }
            q.answer = t === 'multi' ? nums : nums[0]; q.partial = t === 'multi';
          } else if (t === 'tf') {
            var a = g('answer').toLowerCase();
            if (['true', 'false', 'صح', 'خطأ', 'خطا'].indexOf(a) < 0) { bad.push({ line: line, why: T('the answer must be true or false', 'الإجابة لازم تكون true أو false') }); return; }
            q.answer = a === 'true' || a === 'صح';
          } else {
            q.accepted = g('answer').split(/[;،]/).map(function (x) { return x.trim(); }).filter(Boolean);
            if (!q.accepted.length) { bad.push({ line: line, why: T('no accepted answer', 'مفيش إجابة مقبولة') }); return; }
          }
          good.push(q);
        });
        report();
      };

      /* Word: a number and the question, then أ) ب) ج) د), then الإجابة: */
      $('parseWord').onclick = function () {
        var lines = $('impText').value.split(/\r?\n/), cur = null, qn = 0, letters = [];
        good = []; bad = [];
        var flush = function () {
          if (!cur) return;
          if (!cur.text) { cur = null; return; }
          if (!cur.ans) { bad.push({ line: cur.line, why: T('no answer line under the question', 'مفيش سطر إجابة تحت السؤال') }); cur = null; return; }
          var q = base('short', cur.text);
          if (cur.opts.length >= 2) {
            q.type = cur.multi ? 'multi' : 'single';
            q.options = cur.opts;
            var picks = cur.ans.split(/[،,\sو]+/).map(function (a) { return letters.indexOf(a.trim()); }).filter(function (x) { return x > -1; });
            if (!picks.length) { bad.push({ line: cur.line, why: T('the answer letter is not one of the options', 'حرف الإجابة مش من ضمن الاختيارات') }); cur = null; return; }
            q.answer = q.type === 'multi' ? picks : picks[0];
            q.partial = q.type === 'multi';
          } else if (/^(صح|خطأ|خطا|true|false)$/i.test(cur.ans)) {
            q.type = 'tf'; q.answer = /^(صح|true)$/i.test(cur.ans);
          } else {
            q.accepted = cur.ans.split(/[;،]/).map(function (x) { return x.trim(); }).filter(Boolean);
          }
          good.push(q); cur = null;
        };
        lines.forEach(function (raw, i) {
          var line = raw.trim(); if (!line) return;
          var qm = line.match(/^(\d+)\s*[.)\-]\s*(.+)$/);
          if (qm) { flush(); letters = []; qn++; cur = { line: i + 1, text: qm[2].trim(), opts: [], ans: '', multi: false }; return; }
          if (!cur) return;
          var om = line.match(/^([أ-يa-dA-D])\s*[)\-.]\s*(.+)$/);
          var am = line.match(/^(?:الإجابة|الاجابة|answer)\s*[:\-]\s*(.+)$/i);
          if (am) { cur.ans = am[1].trim(); if (/[،,\sو]/.test(cur.ans) && cur.opts.length) cur.multi = true; return; }
          if (om) { letters.push(om[1]); cur.opts.push(om[2].trim()); return; }
          cur.text += ' ' + line;
        });
        flush();
        report();
      };

      /* QTI (Moodle and friends) or a standard CSV with questiontext */
      $('qtiFile').onchange = async function () {
        var f = this.files[0]; if (!f) return;
        var raw = await f.text();
        good = []; bad = [];
        if (/\.csv$/i.test(f.name) || /^\s*(questiontext|Question)/i.test(raw)) {
          var rows = parseCSV(raw), head = rows.shift().map(function (h) { return h.trim().toLowerCase().replace(/[^a-z0-9]/g, ''); });
          var ix = function (n) { return head.indexOf(n); };
          rows.forEach(function (r, k) {
            var g = function (n) { var i = ix(n); return i > -1 ? (r[i] || '').trim() : ''; };
            var text = g('questiontext') || g('question') || g('text');
            if (!text) return;
            var t = (g('questiontype') || g('qtype') || 'single').toLowerCase();
            var q = base(/multichoice|multi|multiple/.test(t) ? 'multi' : /truefalse|tf/.test(t) ? 'tf' : /shortanswer|short/.test(t) ? 'short' : 'single', text.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
            q.points = parseFloat(g('defaultmark') || g('points')) || 1;
            if (q.type === 'single' || q.type === 'multi') {
              q.options = ['answer1', 'answer2', 'answer3', 'answer4', 'answer5', 'answer6'].map(g).filter(Boolean);
              var right = ['answer1', 'answer2', 'answer3', 'answer4', 'answer5', 'answer6'].map(function (n, i) { return /^(1|100|true)$/.test(g(n + 'correct') || g(n + 'fraction')) ? i : -1; }).filter(function (i) { return i > -1 && i < q.options.length; });
              if (q.options.length < 2) { bad.push({ line: k + 2, why: T('fewer than two options', 'أقل من اختيارين') }); return; }
              if (!right.length) { bad.push({ line: k + 2, why: T('no option marked as correct', 'مفيش اختيار معلّم إنه صح') }); return; }
              q.answer = q.type === 'multi' ? right : right[0]; q.partial = q.type === 'multi';
            } else if (q.type === 'tf') {
              var a = (g('answer1') || g('answer') || '').toLowerCase();
              if (!/true|false|صح|خطأ|خطا/.test(a)) { bad.push({ line: k + 2, why: T('the answer must be true or false', 'الإجابة لازم تكون true أو false') }); return; }
              q.answer = /true|صح/.test(a);
            } else {
              q.accepted = (g('answer1') || g('answer') || '').split(/[;،]/).map(function (x) { return x.trim(); }).filter(Boolean);
              if (!q.accepted.length) { bad.push({ line: k + 2, why: T('no accepted answer', 'مفيش إجابة مقبولة') }); return; }
            }
            good.push(q);
          });
          report(); return;
        }
        var doc = new DOMParser().parseFromString(raw, 'text/xml');
        if (doc.getElementsByTagName('parsererror').length) { $('impMsg').innerHTML = '<div class="alert alert-danger">' + T('This file is not valid XML, so it cannot be read.', 'الملف ده مش XML سليم، فمش هينفع يتقرأ.') + '</div>'; return; }
        var items = [].slice.call(doc.getElementsByTagName('*')).filter(function (n) { return n.localName === 'item' || n.localName === 'assessmentItem'; });
        if (!items.length) { $('impMsg').innerHTML = '<div class="alert alert-danger">' + T('No questions found in this file. It may be a format we cannot read.', 'مفيش أسئلة في الملف ده. ممكن تكون صيغة مش بنقراها.') + '</div>'; return; }
        items.forEach(function (it, k) {
          var pick = function (name) { return [].slice.call(it.getElementsByTagName('*')).filter(function (n) { return n.localName === name; }); };
          var textNodes = pick('mattext').length ? pick('mattext') : pick('material');
          var text = (textNodes[0] ? (textNodes[0].textContent || '') : (it.getAttribute('title') || '')).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
          if (!text) { bad.push({ line: k + 1, why: T('a question with no text', 'سؤال من غير نص') }); return; }
          var labels = pick('response_label');
          var opts = labels.map(function (l) { var t = [].slice.call(l.getElementsByTagName('*')).filter(function (n) { return n.localName === 'mattext'; })[0]; return (t ? t.textContent : l.textContent || '').replace(/<[^>]+>/g, ' ').trim(); });
          var correct = pick('varequal').map(function (v) { return v.textContent.trim(); });
          var q = base(opts.length > 1 ? 'single' : 'short', text);
          if (opts.length > 1) {
            q.options = opts;
            var ids = labels.map(function (l) { return l.getAttribute('ident'); });
            var right = correct.map(function (c) { return ids.indexOf(c); }).filter(function (i) { return i > -1; });
            if (!right.length) { bad.push({ line: k + 1, why: T('the correct answer does not match any option', 'الإجابة الصحيحة مش مطابقة لأي اختيار') }); return; }
            q.type = right.length > 1 ? 'multi' : 'single';
            q.answer = q.type === 'multi' ? right : right[0]; q.partial = q.type === 'multi';
          } else if (/^(true|false|صح|خطأ)$/i.test(correct[0] || '')) {
            q.type = 'tf'; q.answer = /^(true|صح)$/i.test(correct[0]);
          } else if (correct.length) {
            q.accepted = correct;
          } else { bad.push({ line: k + 1, why: T('no correct answer in the file', 'مفيش إجابة صحيحة في الملف') }); return; }
          good.push(q);
        });
        report();
      };

      function report() {
        var box = $('impMsg');
        var rows = bad.map(function (b) { return '<tr><td dir="ltr">' + b.line + '</td><td>' + esc(b.why) + '</td></tr>'; }).join('');
        box.innerHTML = '<div class="alert alert-' + (good.length ? 'success' : 'danger') + ' d-flex flex-wrap gap-3 align-items-center mb-2">' +
          '<span><b>' + pl(good.length, ['سؤال واحد جاهز', 'سؤالان جاهزان', '{n} أسئلة جاهزة', '{n} سؤالاً جاهزاً'], ['question ready', 'questions ready']) + '</b></span>' +
          '<span><b>' + pl(bad.length, ['سؤال واحد فشل', 'سؤالان فشلا', '{n} أسئلة فشلت', '{n} سؤالاً فشل'], ['question failed', 'questions failed']) + '</b></span></div>' +
          (bad.length ? '<div class="table-responsive mb-2"><table class="table table-sm align-middle mb-0"><thead><tr><th>' + T('Line', 'السطر') + '</th><th>' + T('Why it failed', 'سبب الفشل') + '</th></tr></thead><tbody>' + rows + '</tbody></table></div>' : '') +
          (good.length ? '<button class="btn btn-primary" id="doImp">' + T('Import ', 'استورد ') + pl(good.length, ['سؤال واحد', 'سؤالين', '{n} أسئلة', '{n} سؤالاً'], ['question', 'questions']) + '</button>' : '');
        var go = box.querySelector('#doImp');
        if (go) go.onclick = async function () {
          var list = good.slice();
          await API.importQuestions(list);
          quickFix(list);
        };
      }

      /* after the import: fix anything wrong right there, without leaving the page */
      function quickFix(list) {
        var box = $('impMsg');
        box.innerHTML = '<div class="alert alert-success">' + T('Imported ', 'اتضاف ') + '<b>' + pl(list.length, ['سؤال واحد', 'سؤالان', '{n} أسئلة', '{n} سؤالاً'], ['question', 'questions']) + '</b>' + T('. Fix any wording here, then close.', '. صلّح أي صياغة هنا وبعدين اقفل.') + '</div>' +
          '<div class="table-responsive"><table class="table table-sm align-middle"><thead><tr><th>' + T('Question', 'السؤال') + '</th><th style="width:90px">' + T('Save', 'حفظ') + '</th></tr></thead><tbody>' +
          list.map(function (q, i) {
            return '<tr><td><textarea class="form-control form-control-sm qf" rows="2" dir="auto" data-i="' + i + '">' + esc(q.text) + '</textarea></td>' +
              '<td><button class="btn btn-sm btn-outline-primary" data-s="' + i + '"><i class="bi bi-check2"></i></button></td></tr>';
          }).join('') + '</tbody></table></div>';
        box.querySelectorAll('[data-s]').forEach(function (b) {
          b.onclick = async function () {
            var i = +b.dataset.s, ta = box.querySelector('.qf[data-i="' + i + '"]'), txt = ta.value.trim();
            if (!txt) { Core.toast(T('The text cannot be empty', 'النص ما ينفعش يفضل فاضي'), 'danger'); return; }
            var row = list[i];
            var all = await API.questions(), found = all.filter(function (x) { return x.text === row.text && x.courseId === row.courseId; }).slice(-1)[0];
            if (!found) { Core.toast(T('Could not find the question to save', 'مش لاقي السؤال عشان أحفظه'), 'danger'); return; }
            found.text = txt; await API.saveQuestion(found);
            row.text = txt; b.className = 'btn btn-sm btn-success'; Core.toast(T('Saved', 'اتحفظ'), 'success');
          };
        });
        draw();
      }
    }

    await draw();
  };

  /* ======================= STUDENTS ======================= */
  P.doctorStudents = async function (main) {
    var courses = await API.courses();
    async function draw() {
      var list = await API.students();
      main.innerHTML = '<div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-4"><h2 class="h4 mb-0"><i class="bi bi-people me-2"></i>' + T('Students', 'الطلاب') + '</h2><button class="btn btn-primary" id="add"><i class="bi bi-person-plus me-1"></i>' + T('Add student', 'إضافة طالب') + '</button></div>' +
        (list.length ? '<div class="card"><div class="table-responsive"><table class="table table-hover mb-0"><thead><tr><th>' + T('Name', 'الاسم') + '</th><th>' + T('Code', 'الكود') + '</th><th>' + T('Email', 'البريد') + '</th><th>' + T('Courses', 'المواد') + '</th><th></th></tr></thead><tbody>' +
        list.map(function (s) { return '<tr><td><span class="avatar me-2">' + esc(initials(s.name)) + '</span>' + esc(s.name) + '</td><td dir="ltr">' + esc(s.code || '—') + '</td><td dir="ltr">' + esc(s.email) + '</td><td>' + s.courseIds.length + '</td><td class="text-end"><button class="btn btn-sm btn-del" data-d="' + s.id + '" data-n="' + esc(s.name) + '" aria-label="' + T('Delete', 'حذف') + '"><i class="bi bi-trash"></i></button></td></tr>'; }).join('') + '</tbody></table></div></div>' : Core.empty('bi-people', T('No students yet', 'لا يوجد طلاب')));
      main.querySelector('#add').onclick = form;
      main.querySelectorAll('[data-d]').forEach(function (b) { b.onclick = async function () { if (await Core.confirmDelete(b.dataset.n)) { await API.deleteStudent(b.dataset.d); Core.toast(T('Student deleted', 'تم حذف الطالب'), 'success'); draw(); } }; });
    }
    function form() {
      var m = Core.modal({ title: T('Add student', 'إضافة طالب'), static: true,
        body: '<form id="sf" novalidate><div class="mb-3"><label class="form-label" for="s_name">' + T('Full name', 'الاسم الكامل') + '</label><input class="form-control" id="s_name"></div><div class="mb-3"><label class="form-label" for="s_email">' + T('Email', 'البريد الإلكتروني') + '</label><input type="email" class="form-control" id="s_email" dir="ltr"></div>' +
          '<div class="row g-3 mb-3"><div class="col-6"><label class="form-label" for="s_code">' + T('Student code (optional)', 'كود الطالب (اختياري)') + '</label><input class="form-control" id="s_code" dir="ltr"></div><div class="col-6"><label class="form-label" for="s_pw">' + T('Initial password', 'كلمة المرور المبدئية') + '</label><input class="form-control" id="s_pw" value="123456" dir="ltr"></div></div>' +
          '<div class="mb-2 fw-semibold">' + T('Enrol in courses', 'تسجيل في المواد') + '</div>' + courses.map(function (c) { return '<div class="form-check"><input class="form-check-input" type="checkbox" id="sc-' + c.id + '" value="' + c.id + '"><label class="form-check-label" for="sc-' + c.id + '">' + esc(c.code + ' — ' + L(c.title)) + '</label></div>'; }).join('') + '<div id="sErr" class="alert alert-danger mt-3 d-none"></div></form>',
        footer: '<button class="btn btn-outline-secondary" data-bs-dismiss="modal">' + T('Cancel', 'إلغاء') + '</button><button class="btn btn-primary" id="sSave">' + T('Create', 'إنشاء') + '</button>' });
      var $ = function (i) { return m.el.querySelector('#' + i); };
      $('sSave').onclick = async function () {
        var name = $('s_name').value.trim(), email = $('s_email').value.trim(), pw = $('s_pw').value, err = $('sErr');
        var msg = !name ? T('Enter the name', 'اكتب الاسم') : !/^\S+@\S+\.\S+$/.test(email) ? T('Enter a valid email', 'اكتب بريداً صحيحاً') : pw.length < 6 ? T('Password must be at least 6 characters', 'كلمة المرور 6 أحرف على الأقل') : '';
        if (msg) { err.textContent = msg; err.classList.remove('d-none'); return; }
        try {
          await API.createStudent({ name: name, email: email, password: pw, code: $('s_code').value.trim() });
          var list = await API.students(), me = list.filter(function (s) { return s.email.toLowerCase() === email.toLowerCase(); })[0];
          var cids = [].map.call(m.el.querySelectorAll('input[id^=sc-]:checked'), function (c) { return c.value; });
          for (var i = 0; i < cids.length; i++) { var c = await API.course(cids[i]); await API.enroll(cids[i], c.students.concat([me.id])); }
          m.close(); Core.toast(T('Student created', 'تم إنشاء الطالب'), 'success'); draw();
        } catch (x) { err.textContent = x.message; err.classList.remove('d-none'); }
      };
    }
    await draw();
  };
})();
