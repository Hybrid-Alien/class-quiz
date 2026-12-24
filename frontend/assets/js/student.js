/* student.js — student home, courses, course page, exam instructions page */
(function () {
  'use strict';
  var P = window.PAGES;
  var qs = function (k) { return new URLSearchParams(location.search).get(k); };

  function courseCard(c) {
    return '<div class="col-md-6 col-xl-4"><a class="card card-hover h-100 text-decoration-none text-body" href="student-course.html?id=' + c.id + '">' +
      '<div class="course-cover" style="background-image:' + Core.cover(c) + '"><i class="bi ' + c.icon + ' cover-icon"></i></div>' +
      '<div class="card-body"><div class="small text-body-secondary course-code"><span dir="ltr">' + esc(c.code) + '</span></div><h5 class="card-title mb-2">' + esc(L(c.title)) + '</h5>' +
      '<div class="small text-body-secondary"><i class="bi bi-person-workspace me-1"></i>' + esc(c.doctorName) + '</div>' +
      '<div class="small text-body-secondary mt-1"><i class="bi bi-ui-checks me-1"></i>' + c.examCount + ' ' + T('exams', 'امتحانات') + '</div></div></a></div>';
  }

  /* ---------- HOME ---------- */
  P.studentHome = async function (main, me) {
    var r = await Promise.all([API.courses(), API.exams()]), courses = r[0], exams = r[1];
    var now = Date.now();
    var upcoming = exams.filter(function (e) {
      var s = Core.statusOf(e); return s === 'open' || s === 'upcoming' || s === 'progress';
    }).sort(function (a, b) { return new Date(a.closes) - new Date(b.closes); });
    var done = exams.filter(function (e) { return Core.statusOf(e) === 'completed'; }).length;

    var list = upcoming.length ? upcoming.map(function (e) {
      var s = Core.statusOf(e), up = s === 'upcoming';
      var target = new Date(up ? e.opens : e.closes).getTime();
      return '<a class="list-group-item list-group-item-action d-flex flex-wrap align-items-center gap-3 py-3" href="quiz.html?id=' + e.id + '">' +
        '<span class="icon-box"><i class="bi ' + Core.TYPE[e.type].icon + '"></i></span>' +
        '<div class="flex-grow-1"><div class="fw-semibold">' + esc(e.title) + '</div><div class="small text-body-secondary">' + esc(L(e.courseTitle)) + ' · ' + Core.typeLabel(e.type) + ' · ' + e.duration + ' ' + T('min', 'دقيقة') + '</div></div>' +
        '<div class="text-end">' + Core.statusBadge(s) +
        '<div class="small text-body-secondary mt-1">' + (up ? T('Opens ', 'يفتح ') : T('Closes ', 'بيقفل ')) + fmtWhen(up ? e.opens : e.closes) + '</div></div></a>';
    }).join('') : Core.empty('bi-calendar-check', T('No upcoming quizzes', 'لا توجد كويزات قادمة'), T('You are all caught up.', 'لقد أنهيت كل شيء.'));

    var loc = CQS.lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', nx = upcoming[0];
    var dayKey = function (x) { return new Date(x).toDateString(); };
    var groups = [], last = '';
    upcoming.forEach(function (e) {
      var k = dayKey(e.closes); if (k !== last) { last = k; groups.push('<div class="list-group-item day-head">' + new Date(e.closes).toLocaleDateString(loc, { weekday: 'long', day: 'numeric', month: 'long' }) + '</div>'); }
      groups.push(listItem(e));
    });
    function listItem(e) {
      var s = Core.statusOf(e), up = s === 'upcoming', target = new Date(up ? e.opens : e.closes).getTime();
      return '<a class="list-group-item list-group-item-action d-flex flex-wrap align-items-center gap-3 py-3" href="quiz.html?id=' + e.id + '"><span class="icon-box"><i class="bi ' + Core.TYPE[e.type].icon + '"></i></span><div class="flex-grow-1"><div class="fw-semibold">' + esc(e.title) + '</div><div class="small text-body-secondary">' + esc(L(e.courseTitle)) + ' · ' + e.duration + ' ' + T('min', 'دقيقة') + '</div></div><div class="text-end">' + Core.statusBadge(s) + '<div class="small text-body-secondary mt-1">' + (up ? T('Opens ', 'يفتح ') : T('Closes ', 'بيقفل ')) + fmtWhen(up ? e.opens : e.closes) + '</div></div></a>';
    }
    var d0 = new Date(), y = d0.getFullYear(), m = d0.getMonth(), offset = (new Date(y, m, 1).getDay() + 1) % 7, nd = new Date(y, m + 1, 0).getDate(), marks = {};
    exams.forEach(function (e) { var c = new Date(e.closes); if (c.getFullYear() === y && c.getMonth() === m) marks[c.getDate()] = (marks[c.getDate()] || '') + e.title + '\n'; });
    var wd = CQS.lang === 'ar' ? ['س', 'ح', 'ن', 'ث', 'ر', 'خ', 'ج'] : ['S', 'S', 'M', 'T', 'W', 'T', 'F'], cells = '';
    for (var i = 0; i < offset; i++) cells += '<span></span>';
    for (var dd = 1; dd <= nd; dd++) cells += '<span class="cal-d' + (dd === d0.getDate() ? ' today' : '') + (marks[dd] ? ' has" title="' + esc(marks[dd]) : '') + '">' + dd + '</span>';
    var hero = nx ? '<div class="hero-next"><div class="small opacity-75 mb-1">' + T('Next up', 'الأقرب') + '</div><div class="h5 mb-1">' + esc(nx.title) + '</div><div class="small opacity-75 mb-3">' + esc(L(nx.courseTitle)) + '</div><div class="d-flex align-items-center gap-3 flex-wrap"><a class="btn btn-light" href="quiz.html?id=' + nx.id + '">' + T('Open', 'افتح') + '</a><span class="fw-semibold"><i class="bi bi-clock me-1"></i>' + fmtWhen(Core.statusOf(nx) === 'upcoming' ? nx.opens : nx.closes) + '</span></div></div>' : '<div class="hero-next">' + T('You are all caught up', 'خلصت كل حاجة') + '</div>';
    main.innerHTML =
      '<section class="hero card border-0 mb-4"><div class="d-flex flex-wrap align-items-center justify-content-between gap-4">' +
      '<div class="hero-greet"><h2 class="mb-1">' + T('Welcome, ', 'أهلاً، ') + esc(me.name.split(' ')[0]) + '</h2><p class="opacity-75 mb-0">' + T('Here is what is coming up.', 'ده اللي جاي عليك.') + '</p></div>' +
      hero + '</div></section>' +
      '<div class="hero-meta mb-4">' +
      [[courses.length, T('courses', 'مواد')], [upcoming.length, T('upcoming', 'قادمة')], [done, T('solved', 'تم حلها')]].map(function (x) { return '<span><b>' + x[0] + '</b> ' + x[1] + '</span>'; }).join('') +
      '</div>' +
      '<div class="row g-4"><div class="col-lg-8"><h3 class="h5 mb-3">' + T('Upcoming quizzes', 'الكويزات القادمة') + '</h3><div class="card"><div class="list-group list-group-flush">' + (upcoming.length ? groups.join('') : list) + '</div></div></div>' +
      '<div class="col-lg-4"><h3 class="h5 mb-3">' + d0.toLocaleDateString(loc, { month: 'long', year: 'numeric' }) + '</h3><div class="card"><div class="card-body"><div class="cal">' + wd.map(function (x) { return '<b>' + x + '</b>'; }).join('') + cells + '</div><div class="small text-body-secondary mt-3"><span class="cal-dot"></span> ' + T('Quiz deadline', 'ميعاد انتهاء كويز') + '</div></div></div></div></div>';
  };

  /* ---------- COURSES ---------- */
  P.studentCourses = async function (main) {
    var courses = await API.courses();
    main.innerHTML = '<h2 class="h4 mb-4"><i class="bi bi-journal-bookmark me-2"></i>' + T('My Courses', 'موادي') + '</h2>' +
      (courses.length ? '<div class="row g-3">' + courses.map(courseCard).join('') + '</div>' : Core.empty('bi-journal-x', T('No courses yet', 'لا توجد مواد بعد'), T('Your doctor will add you to courses.', 'الدكتور هيضيفك للمواد.')));
  };

  /* ---------- COURSE ---------- */
  var ITEM_ICON = { file: 'bi-file-earmark-pdf', assignment: 'bi-pencil-square' };
  P.studentCourse = async function (main) {
    var id = qs('id');
    var r = await Promise.all([API.course(id), API.exams()]), c = r[0];
    var exams = r[1].filter(function (e) { return e.courseId === id; });
    var sections = c.sections.map(function (s) {
      var items = s.items.map(function (it) {
        var title = esc(L(it.title)), meta = it.type === 'file' ? '<span dir="ltr">' + esc(it.size) + '</span>' : T('Due ', 'التسليم ') + fmtDate(it.due);
        return '<li class="list-group-item d-flex align-items-center gap-3"><span class="icon-box"><i class="bi ' + ITEM_ICON[it.type] + '"></i></span><div class="flex-grow-1">' + title + '</div><span class="small text-body-secondary">' + meta + '</span></li>';
      }).join('');
      return '<div class="card section-card mb-3"><div class="card-header section-head d-flex justify-content-between align-items-center" data-bs-toggle="collapse" data-bs-target="#s-' + s.id + '" role="button" aria-expanded="true">' +
        '<span class="fw-semibold">' + esc(L(s.title)) + '</span><i class="bi bi-chevron-down"></i></div><div class="collapse show" id="s-' + s.id + '"><ul class="list-group list-group-flush">' + items + '</ul></div></div>';
    }).join('');

    var groups = ['quiz', 'midterm', 'final'].map(function (t) {
      var list = exams.filter(function (e) { return e.type === t; });
      if (!list.length) return '';
      return '<div class="card mb-3"><div class="card-header fw-semibold"><i class="bi ' + Core.TYPE[t].icon + ' me-2"></i>' + Core.typeLabel(t) + '</div><div class="list-group list-group-flush">' +
        list.map(function (e) {
          return '<a class="list-group-item list-group-item-action d-flex align-items-center gap-3" href="quiz.html?id=' + e.id + '"><div class="flex-grow-1"><div class="fw-semibold">' + esc(e.title) + '</div>' +
            '<div class="small text-body-secondary">' + fmtDateTime(e.opens) + ' ' + arr() + ' ' + fmtDateTime(e.closes) + '</div></div>' + Core.statusBadge(Core.statusOf(e)) + '</a>';
        }).join('') + '</div></div>';
    }).join('');

    main.innerHTML =
      '<nav aria-label="breadcrumb"><ol class="breadcrumb"><li class="breadcrumb-item"><a href="student-courses.html">' + T('My Courses', 'موادي') + '</a></li><li class="breadcrumb-item active">' + esc(c.code) + '</li></ol></nav>' +
      '<div class="course-hero mb-4" style="background-image:' + Core.cover(c) + '"><div class="small opacity-75" dir="ltr">' + esc(c.code) + '</div><h2 class="h3 mb-1">' + esc(L(c.title)) + '</h2><div><i class="bi bi-person-workspace me-1"></i>' + esc(c.doctorName) + '</div></div>' +
      '<div class="row g-4"><div class="col-lg-7"><h3 class="h5 mb-3">' + T('Course content', 'محتوى المادة') + '</h3>' + sections + '</div>' +
      '<div class="col-lg-5"><h3 class="h5 mb-3">' + T('Quizzes & exams', 'الكويزات والامتحانات') + '</h3>' + (groups || Core.empty('bi-ui-checks', T('No quizzes yet', 'لا توجد كويزات بعد'))) + '</div></div>';
  };

  /* ---------- EXAM INSTRUCTIONS (Moodle-style) ---------- */
  P.studentQuiz = async function (main, me) {
    var id = qs('id'), results = await Promise.all([API.exam(id), API.exams()]);
    var e = results[0], mine = results[1].filter(function (x) { return x.id === id; })[0];
    var status = Core.statusOf(mine), now = Date.now();
    var done = (mine._attempts || []).filter(function (a) { return a.status === 'finished'; })[0];
    var prog = mine._attempts.filter(function (a) { return a.status === 'in_progress'; })[0];
    var inProg = !!prog;
    var canStart = status === 'open' || status === 'progress';

    var rules = [
      T('The exam runs for ', 'وقت الامتحان كله ') + e.duration + ' ' + T('minutes.', 'دقيقة.'),
      T('Your answers are saved automatically. If you close the page you can continue from where you stopped.', 'إجاباتك بتتحفظ تلقائياً. لو قفلت الصفحة تقدر تكمل من حيث وقفت.'),
      T('Leaving the exam tab is recorded and shown to your doctor.', 'الخروج من تبويب الامتحان بيتسجل ويظهر للدكتور.'),
      T('The exam is submitted automatically when time is up.', 'الامتحان بيتسلم تلقائياً لما الوقت ينتهي.')
    ].map(function (x) { return '<li class="mb-1">' + x + '</li>'; }).join('');

    var recover = inProg ? (function () {
      return '<div class="recover-card mb-3"><div class="d-flex align-items-start gap-3"><i class="bi bi-arrow-counterclockwise fs-4 text-brand"></i><div class="flex-grow-1">' +
        '<div class="fw-semibold">' + T('We found an exam that was still open', 'لقينا امتحان لسه مفتوح') + '</div>' +
        '<div class="small text-body-secondary mb-2">' + T('Started ', 'بدأت ') + fmtDateTime(prog.startedAt) + ' · ' + T('answered ', 'جاوبت ') + '<strong dir="ltr">' + prog.answered + ' / ' + prog.total + '</strong>' + (prog.queue ? ' · <span class="sync-wait">' + T('answers waiting to sync', 'إجابات في انتظار المزامنة') + '</span>' : '') + '</div>' +
        '<div class="d-flex align-items-center gap-3 flex-wrap"><span class="fw-semibold"><i class="bi bi-stopwatch me-1"></i>' + T('Closes ', 'بيقفل ') + fmtDateTime(e.closes) + '</span>' +
        '<button class="btn btn-sm btn-primary" id="resumeBtn">' + T('Continue where I stopped', 'كمّل من حيث وقفت') + '</button>' +
        '</div></div></div></div>';
    })() : '';
    var action;
    if (canStart && inProg) { action = ''; }
    else if (canStart) {
      action = (e.hasPassword && !inProg ? '<div class="mb-3" style="max-width:320px"><label class="form-label" for="exPw">' + T('Exam password', 'كلمة سر الامتحان') + '</label><input id="exPw" type="password" class="form-control"><div class="text-danger small mt-1 d-none" id="pwErr">' + T('Wrong password', 'كلمة السر غير صحيحة') + '</div></div>' : '') +
        '<button class="btn btn-primary btn-lg" id="startBtn"><i class="bi bi-play-fill me-1"></i>' + (inProg ? T('Continue the exam', 'كمّل الامتحان') : T('Start the exam', 'ابدأ الامتحان')) + '</button>';
    } else if (status === 'upcoming') {
      action = '<div class="alert alert-info mb-0"><i class="bi bi-clock me-2"></i>' + T('Opens ', 'يفتح ') + fmtDateTime(e.opens) + '</div>';
    } else if (status === 'cancelled') {
      action = '<div class="alert alert-danger mb-0"><i class="bi bi-x-octagon me-2"></i>' + T('Your doctor cancelled this exam.', 'الدكتور لغى الامتحان ده.') + '</div>';
    } else if (status === 'closed') {
      action = '<div class="alert alert-secondary mb-0">' + T('This exam is closed.', 'الامتحان مغلق.') + '</div>';
    } else {
      action = '<div class="alert alert-success mb-0">' + T('You have submitted this exam.', 'انت سلّمت الامتحان ده.') + (done ? ' <a class="alert-link" href="result.html?id=' + done.id + '">' + T('View your result', 'شوف نتيجتك') + '</a>' : '') + '</div>';
    }

    var info = [
      ['bi-list-ol', T('Questions', 'عدد الأسئلة'), '<span dir="ltr">' + e.questionCount + '</span>' + (e.poolSize ? ' <span class="small text-body-secondary">' + T('drawn from ', 'مسحوبة من ') + '<span dir="ltr">' + e.poolSize + '</span></span>' : '')],
      ['bi-star', T('Total points', 'الدرجة الكلية'), '<span dir="ltr">' + e.totalPoints + '</span>'],
      ['bi-clock', T('Duration', 'المدة'), '<span dir="ltr">' + e.duration + '</span> ' + T('min', 'دقيقة')],
      ['bi-arrow-left-right', T('Moving between questions', 'التنقل بين الأسئلة'), e.allowBack ? T('You can go back to any question', 'تقدر ترجع لأي سؤال فات') : T('You cannot go back to a question you left', 'مش هتقدر ترجع لسؤال سبته')],
      ['bi-calculator', T('Calculator', 'الآلة الحاسبة'), e.calculator ? T('Allowed', 'مسموح') : T('Not allowed', 'غير مسموح')],
      ['bi-calendar-plus', T('Opens', 'يفتح'), '<span data-raw>' + fmtDateTime(e.opens) + '</span>'],
      ['bi-calendar-x', T('Closes', 'يغلق'), '<span data-raw>' + fmtDateTime(e.closes) + '</span>']
    ];

    main.innerHTML =
      '<nav aria-label="breadcrumb"><ol class="breadcrumb"><li class="breadcrumb-item"><a href="student-course.html?id=' + e.courseId + '">' + esc(L(e.courseTitle)) + '</a></li><li class="breadcrumb-item active">' + esc(e.title) + '</li></ol></nav>' +
      '<div class="row justify-content-center"><div class="col-xl-8">' +
      recover +
      '<div class="card mb-4"><div class="card-body p-4"><div class="d-flex align-items-center gap-3 mb-3"><span class="icon-box"><i class="bi ' + Core.TYPE[e.type].icon + '"></i></span><div><h2 class="h4 mb-0">' + esc(e.title) + '</h2><span class="text-body-secondary">' + Core.typeLabel(e.type) + '</span></div><div class="ms-auto">' + Core.statusBadge(status) + '</div></div>' +
      '<div class="rules-grid my-3">' + info.map(function (i) { return '<div class="rg-item"><span class="rg-k"><i class="bi ' + i[0] + '"></i>' + i[1] + '</span><span class="rg-v">' + i[2] + '</span></div>'; }).join('') + '</div>' +
      '<h3 class="h6 mt-4">' + T('What happens during the exam', 'اللي بيحصل أثناء الامتحان') + '</h3><ul class="ps-3 small">' + rules + '</ul>' +
      (e.note ? '<div class="instr-box small mb-3"><div class="fw-semibold mb-1"><i class="bi bi-info-circle me-1"></i>' + T("Your doctor's instructions", 'تعليمات الدكتور') + '</div>' + esc(e.note) + '</div>' : '') +
      '<div class="d-flex flex-wrap align-items-center gap-2 mt-3">' + action +
      '<a class="btn btn-outline-secondary" target="_blank" rel="noopener" href="https://calendar.google.com/calendar/render?action=TEMPLATE&text=' + encodeURIComponent(e.title) + '&dates=' + [e.opens, e.closes].map(function (d) { return new Date(d).toISOString().replace(/[-:]|\.\d{3}/g, ''); }).join('/') + '"><i class="bi bi-calendar-plus me-1"></i>' + T('Add to Google Calendar', 'أضف إلى Google Calendar') + '</a></div>' +
      '</div></div>' +
      '</div></div>';

    var rb = main.querySelector('#resumeBtn');
    if (rb) rb.onclick = function () { location.href = 'attempt.html?exam=' + id; };
    var btn = main.querySelector('#startBtn');
    if (btn) btn.onclick = async function () {
      if (e.hasPassword && !inProg) {
        var pw = main.querySelector('#exPw').value;
        var ok = await API.checkExamPassword(id, pw);
        if (!ok) { main.querySelector('#pwErr').classList.remove('d-none'); return; }
      }
      if (e.hasPassword && !inProg) sessionStorage.setItem('cqs_pw_' + id, pw);
      location.href = 'attempt.html?exam=' + id;
    };
  };
})();
