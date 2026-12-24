/* ===== core.js — shared helpers + page shell (sidebar / navbar / footer) ===== */
(function () {
  'use strict';
  var lang = window.CQS.lang;

  /* ---- tiny helpers used everywhere ---- */
  window.T = function (en, ar) { return lang === 'ar' ? ar : en; };           // inline translation
  window.L = function (x) { return x && typeof x === 'object' ? (x[lang] || x.en) : x; }; // {en,ar} data
  window.esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; });
  };
  var locale = lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB';  // Arabic text, English (Latin) digits
  var pad = function (n) { return (n < 10 ? '0' : '') + n; };
  window.fmtDate = function (i) { return new Date(i).toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric' }); };
  window.fmtDateTime = function (i) {
    return new Date(i).toLocaleString(locale, { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  };
  window.fmtWhen = function (i) {          // compact date for a line of prose: 22 ديسمبر، 11:50 م
    return new Date(i).toLocaleString(locale, { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
  };
  /* elapsed time written out in words, never as a clock: 4 دقائق, ساعتين و12 دقيقة */
  window.fmtSpan = function (ms) {
    var mins = function (n) { return pl(n, ['دقيقة واحدة', 'دقيقتين', '{n} دقائق', '{n} دقيقة'], ['minute', 'minutes']); };
    var m = Math.round(Math.max(0, ms) / 60000);
    if (m < 1) return T('less than a minute', 'أقل من دقيقة');
    if (m < 60) return mins(m);
    var h = Math.floor(m / 60), r = m % 60;
    var hs = pl(h, ['ساعة', 'ساعتين', '{n} ساعات', '{n} ساعة'], ['hour', 'hours']);
    return hs + (r ? ' ' + T('and ', 'و') + mins(r) : '');
  };
  window.fmtDur = function (ms) {          // mm:ss  or  h:mm:ss
    var s = Math.max(0, Math.round(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
    return (h ? h + ':' + pad(m) : m) + ':' + pad(s % 60);
  };
  window.fmtCountdown = function (ms) {
    var s = Math.max(0, Math.floor(ms / 1000)), d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
    return (d ? d + T('d ', 'ي ') : '') + pad(h) + ':' + pad(m) + ':' + pad(s % 60);
  };
  /* Arabic counts need the right form: 1, 2, 3-10 and 11+ each take a different noun */
  window.pl = function (n, ar, en) {
    n = Math.abs(+n || 0);
    if (lang !== 'ar') return n + ' ' + (n === 1 ? en[0] : en[1]);
    var f = n === 1 ? ar[0] : n === 2 ? ar[1] : (n >= 3 && n <= 10) ? ar[2] : ar[3];
    return String(f).replace('{n}', n);
  };
  window.arr = function () { return lang === 'ar' ? '\u2190' : '\u2192'; };
  /* Word .docx: a zip holding word/document.xml. Read it in the browser, no library:
     walk the central directory, inflate that one entry with DecompressionStream, keep the text runs. */
  window.readDocx = function (file) {
    function xmlToText(xml) {
      return xml
        .replace(/<w:tab\s*\/>/g, '\t')
        .replace(/<w:br\s*\/>/g, '\n')
        .replace(/<\/w:p>/g, '\n')
        .replace(/<[^>]+>/g, '')
        .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
    }
    return file.arrayBuffer().then(function (buf) {
      var u8 = new Uint8Array(buf), dv = new DataView(buf);
      var u16 = function (o) { return dv.getUint16(o, true); };
      var u32 = function (o) { return dv.getUint32(o, true); };
      var eocd = -1, floor = Math.max(0, u8.length - 66000);
      for (var i = u8.length - 22; i >= floor; i--) { if (u32(i) === 0x06054b50) { eocd = i; break; } }
      if (eocd < 0) return Promise.reject(new Error('not-a-docx'));
      var count = u16(eocd + 10), p = u32(eocd + 16);
      for (var k = 0; k < count; k++) {
        if (u32(p) !== 0x02014b50) break;
        var method = u16(p + 10), compSize = u32(p + 20), nameLen = u16(p + 28), extraLen = u16(p + 30), cmtLen = u16(p + 32), localOff = u32(p + 42);
        var name = new TextDecoder().decode(u8.subarray(p + 46, p + 46 + nameLen));
        p += 46 + nameLen + extraLen + cmtLen;
        if (name !== 'word/document.xml') continue;
        var start = localOff + 30 + u16(localOff + 26) + u16(localOff + 28);
        var data = u8.subarray(start, start + compSize);
        if (method === 0) return Promise.resolve(xmlToText(new TextDecoder().decode(data)));
        if (typeof DecompressionStream === 'undefined') return Promise.reject(new Error('no-inflate'));
        return new Response(new Response(data).body.pipeThrough(new DecompressionStream('deflate-raw'))).text().then(xmlToText);
      }
      return Promise.reject(new Error('no-document'));
    });
  };
  window.initials = function (n) {
    return String(n || '?').trim().split(/\s+/).slice(0, 2).map(function (w) { return w.charAt(0).toUpperCase(); }).join('');
  };
  window.logoErr = function (img) {   // logo file missing → the university initials, never a broken image
    var s = document.createElement('span'); s.className = 'logo-fallback'; s.textContent = 'SU'; img.replaceWith(s);
  };
  window.logoSrc = function () {
    return document.documentElement.getAttribute('data-bs-theme') === 'dark' ? window.CQS.logoDark : window.CQS.logoLight;
  };
  window.syncLogos = function () {
    document.querySelectorAll('img[data-logo]').forEach(function (i) { i.src = logoSrc(); });
  };
  var logoHtml = function (cls) {
    return '<img class="logo ' + (cls || '') + '" data-logo src="' + logoSrc() + '" alt="' + esc(L(window.CQS.university)) + '" onerror="logoErr(this)">';
  };

  var TITLES = {
    login: ['Sign in', 'تسجيل الدخول'], studentHome: ['Home', 'الرئيسية'], studentCourses: ['My courses', 'موادي'],
    studentCourse: ['Course', 'المادة'], studentQuiz: ['Exam', 'الامتحان'], attempt: ['Exam in progress', 'امتحان جاري'],
    result: ['Result', 'النتيجة'], settings: ['Settings', 'الإعدادات'], profile: ['Profile', 'الملف الشخصي'],
    doctorDashboard: ['Dashboard', 'لوحة التحكم'], doctorCourses: ['My courses', 'موادي'], doctorCourse: ['Course', 'المادة'],
    doctorExams: ['Exams', 'الامتحانات'], doctorExamEdit: ['Exam editor', 'محرر الامتحان'], doctorResults: ['Results', 'النتائج'],
    doctorQuestions: ['Question bank', 'بنك الأسئلة'], doctorStudents: ['Students', 'الطلاب'],
    notfound: ['Not found', 'غير موجودة'], forbidden: ['Access denied', 'ممنوع الدخول']
  };
  window.pageTitle = function (page) {
    var t = TITLES[page] || ['Class Quiz', 'كلاس كويز'];
    document.title = T(t[0], t[1]) + ' · ' + T('Class Quiz', 'كلاس كويز');
  };

  window.PAGES = {};
  var Core = window.Core = { me: null, logoHtml: logoHtml };
  Core.readDocx = window.readDocx;          // the Word reader is public as Core.readDocx too
  Core.alert = function (type, html) { return '<div class="alert alert-' + (type || 'info') + ' mb-0" role="alert">' + html + '</div>'; };

  /* ---- exam types / status (shared by student + doctor pages) ---- */
  Core.TYPE = {
    quiz: { en: 'Quiz', ar: 'كويز', icon: 'bi-ui-checks' },
    midterm: { en: 'Midterm', ar: 'ميدتيرم', icon: 'bi-journal-text' },
    final: { en: 'Final', ar: 'فاينال', icon: 'bi-mortarboard' }
  };
  Core.typeLabel = function (t) { return L(Core.TYPE[t] || Core.TYPE.quiz); };
  var STATUS = {
    open: ['success', 'Available', 'متاح'], upcoming: ['info', 'Opens soon', 'قريباً'], closed: ['secondary', 'Closed', 'مغلق'],
    completed: ['primary', 'Completed', 'تم حله'], progress: ['warning', 'In progress', 'قيد الحل'], cancelled: ['danger', 'Cancelled', 'ملغي']
  };
  Core.statusOf = function (e) {                 // student view of an exam
    if (e && e.status === 'cancelled') return 'cancelled';
    if (e && e.status === 'closed') return 'closed';
    var now = Date.now(), at = e._attempts || [];
    var allowed = Math.max(1, +e.attempts || 1);
    var done = at.filter(function (a) { return a.status === 'finished'; }).length;
    var prog = at.some(function (a) { return a.status === 'in_progress'; });
    if (prog && now <= new Date(e.closes).getTime()) return 'progress';
    if (done >= allowed) return 'completed';
    if (now < new Date(e.opens).getTime()) return 'upcoming';
    if (now > new Date(e.closes).getTime()) return 'closed';
    return 'open';
  };

  /* Which attempt counts for a student's grade: 'highest' or 'last'.
     One switch, used by the results tiles, the results table and the registrar CSV. */
  Core.ATTEMPT_RULE = 'highest';
  Core.countedAttempts = function (list) {
    var by = {}, out = [], pct = function (x) { return x.max ? x.score / x.max : 0; };
    (list || []).forEach(function (a) {
      var cur = by[a.userId];
      if (!cur) { by[a.userId] = a; return; }
      var better = Core.ATTEMPT_RULE === 'last'
        ? new Date(a.finishedAt) >= new Date(cur.finishedAt)
        : (pct(a) > pct(cur) || (pct(a) === pct(cur) && new Date(a.finishedAt) > new Date(cur.finishedAt)));
      if (better) by[a.userId] = a;
    });
    Object.keys(by).forEach(function (k) { out.push(by[k]); });
    return out;
  };
  Core.statusBadge = function (s) { var x = STATUS[s]; return '<span class="badge text-bg-' + x[0] + '">' + T(x[1], x[2]) + '</span>'; };

  /* ---- UI helpers ---- */
  Core.skeleton = function (kind) {
    var card = '<div class="col-md-6 col-xl-4"><div class="card"><div class="skeleton" style="height:120px;border-radius:.5rem .5rem 0 0"></div><div class="card-body"><div class="skeleton mb-2" style="height:18px;width:70%"></div><div class="skeleton" style="height:14px;width:45%"></div></div></div></div>';
    if (kind === 'cards') return '<div class="row g-3">' + card + card + card + '</div>';
    var row = '<div class="skeleton mb-3" style="height:64px"></div>';
    return '<div class="skeleton mb-4" style="height:34px;width:40%"></div>' + row + row + row;
  };
  Core.empty = function (icon, title, text) {
    return '<div class="empty-state"><i class="bi ' + icon + '"></i><h5 class="mt-3">' + title + '</h5><p class="mb-0">' + (text || '') + '</p></div>';
  };
  /* course covers: real photographs, bundled locally in assets/img/covers */
  var COVER_IMG = {
    c1: 'assets/img/covers/c1.jpg', c2: 'assets/img/covers/c2.jpg', c3: 'assets/img/covers/c3.jpg',
    c4: 'assets/img/covers/c4.jpg', c5: 'assets/img/covers/c5.jpg', c6: 'assets/img/covers/c6.jpg',
    c7: 'assets/img/covers/c7.jpg'
  };
  /* a course may wear a photo whose subject fits it better than its own slot */
  var COVER_FOR = { c3: 'c7' };
  Core.cover = function (c) {
    return "url('" + (COVER_IMG[COVER_FOR[c.id] || c.id] || COVER_IMG.c1) + "')";
  };
  Core.loadScript = function (src) {
    return new Promise(function (res, rej) {
      var s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = rej; document.head.appendChild(s);
    });
  };
  Core.setLang = function (l) { localStorage.setItem('cqs_lang', l); location.reload(); };

  Core.toast = function (msg, type) {
    var box = document.getElementById('toasts');
    if (!box) { box = document.createElement('div'); box.id = 'toasts'; box.className = 'toast-container position-fixed bottom-0 end-0 p-3'; box.style.zIndex = 3000; box.setAttribute('role', 'status'); box.setAttribute('aria-live', 'polite'); document.body.appendChild(box); }
    var el = document.createElement('div');
    el.className = 'toast align-items-center border-0 text-bg-' + (type || 'dark');
    el.setAttribute('role', 'alert');
    el.innerHTML = '<div class="d-flex"><div class="toast-body">' + esc(msg) + '</div><button type="button" class="btn-close btn-close-white me-2 m-auto" data-bs-dismiss="toast" aria-label="Close"></button></div>';
    box.appendChild(el);
    var t = new bootstrap.Toast(el, { delay: 4000 }); el.addEventListener('hidden.bs.toast', function () { el.remove(); }); t.show();
  };
  Core.modal = function (o) {
    var el = document.createElement('div');
    el.className = 'modal fade'; el.tabIndex = -1;
    el.innerHTML = '<div class="modal-dialog ' + (o.size || '') + (o.scroll ? ' modal-dialog-scrollable' : '') + '"><div class="modal-content">' +
      '<div class="modal-header"><h5 class="modal-title">' + o.title + '</h5>' + (o.static ? '' : '<button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Close"></button>') + '</div>' +
      '<div class="modal-body">' + o.body + '</div>' + (o.footer ? '<div class="modal-footer">' + o.footer + '</div>' : '') + '</div></div>';
    document.body.appendChild(el);
    var bs = new bootstrap.Modal(el, { backdrop: o.static ? 'static' : true, keyboard: !o.static });
    el.addEventListener('hidden.bs.modal', function () { bs.dispose(); el.remove(); });
    /* the footer is pinned over the scrolling body: pad the body by its height so the last field scrolls clear of it */
    if (o.scroll) {
      el.addEventListener('shown.bs.modal', function () {
        var b = el.querySelector('.modal-body'), ft = el.querySelector('.modal-footer');
        if (b && ft) b.style.paddingBottom = (ft.offsetHeight + 20) + 'px';
      });
    }
    bs.show();
    return { el: el, bs: bs, close: function () { bs.hide(); } };
  };
  Core.confirm = function (title, msg, okText, danger) {
    return new Promise(function (res) {
      var done = false;
      var m = Core.modal({
        title: title, body: '<p class="mb-0">' + msg + '</p>',
        footer: '<button class="btn btn-outline-secondary" data-bs-dismiss="modal">' + T('Cancel', 'إلغاء') + '</button><button class="btn btn-' + (danger ? 'danger' : 'primary') + '" id="cOk">' + (okText || T('Confirm', 'تأكيد')) + '</button>'
      });
      m.el.querySelector('#cOk').onclick = function () { done = true; m.close(); };
      m.el.addEventListener('hidden.bs.modal', function () { res(done); });
    });
  };
  Core.confirmDelete = function (what) {
    return Core.confirm(T('Delete', 'حذف'), T('Are you sure you want to delete ', 'هل أنت متأكد من حذف ') + '<strong>' + esc(what) + '</strong>? ' + T('This cannot be undone.', 'لا يمكن التراجع عن هذا.'), T('Delete', 'حذف'), true);
  };

  /* live countdowns: <span data-cd="<timestamp ms>" data-reload> */
  var cdTimer = null;
  Core.startCountdowns = function () {
    if (cdTimer) return;
    var tick = function () {
      document.querySelectorAll('[data-cd]').forEach(function (el) {
        var left = +el.dataset.cd - Date.now();
        el.textContent = fmtCountdown(left);
        if (left <= 0 && el.hasAttribute('data-reload')) location.reload();
      });
    };
    tick(); cdTimer = setInterval(tick, 1000);
  };

  /* ---- page shell ---- */
  var NAV = {
    student: [
      ['home', 'student-home.html', 'bi-house-door', 'Home', 'الرئيسية'],
      ['courses', 'student-courses.html', 'bi-journal-bookmark', 'My Courses', 'موادي']
    ],
    doctor: [
      ['dashboard', 'doctor-dashboard.html', 'bi-speedometer2', 'Dashboard', 'لوحة التحكم'],
      ['courses', 'doctor-courses.html', 'bi-journal-bookmark', 'My Courses', 'موادي'],
      ['exams', 'doctor-exams.html', 'bi-ui-checks', 'Exams', 'الامتحانات'],
      ['questions', 'doctor-questions.html', 'bi-collection', 'Question Bank', 'بنك الأسئلة'],
      ['students', 'doctor-students.html', 'bi-people', 'Students', 'الطلاب']
    ]
  };

  function renderShell(me, active) {
    var items = NAV[me.role], home = items[0][1], uni = L(window.CQS.university);
    var links = items.map(function (n) {
      return '<a class="nav-link' + (n[0] === active ? ' active' : '') + '" href="' + n[1] + '"' + (n[0] === active ? ' aria-current="page"' : '') + ' title="' + T(n[3], n[4]) + '"><i class="bi ' + n[2] + '"></i><span class="nav-label">' + T(n[3], n[4]) + '</span></a>';
    }).join('');
    document.getElementById('app').innerHTML =
      '<a class="skip-link" href="#main">' + T('Skip to content', 'تخطي إلى المحتوى') + '</a>' +
      '<div class="app-shell' + (localStorage.getItem('cqs_sb') === '1' ? ' collapsed-sidebar' : '') + '" id="shell">' +
      '<div class="app-main">' +
      '<header class="topbar d-flex align-items-center gap-2 px-3 py-2">' +
      '<a class="brand-box d-flex align-items-center gap-2 text-decoration-none text-body" href="' + home + '">' + logoHtml() + '</a><nav class="nav topnav d-none d-lg-flex ms-3">' + links + '</nav>' +
      '<div class="ms-auto d-flex align-items-center gap-2">' +
      '<div class="dropdown"><button class="btn btn-light position-relative" id="bell" data-bs-toggle="dropdown" aria-label="' + T('Notifications', 'الإشعارات') + '"><i class="bi bi-bell fs-5"></i><span class="badge rounded-pill text-bg-danger notif-dot d-none" id="bellDot"></span></button>' +
      '<div class="dropdown-menu dropdown-menu-end p-0" style="min-width:300px"><div class="p-2 px-3 fw-semibold border-bottom">' + T('Notifications', 'الإشعارات') + '</div><div id="notifList"></div></div></div>' +
      '<div class="dropdown"><button class="btn btn-light d-flex align-items-center gap-2" data-bs-toggle="dropdown" aria-label="' + T('User menu', 'قائمة المستخدم') + '"><span class="avatar">' + esc(initials(me.name)) + '</span><span class="d-none d-md-inline small fw-semibold">' + esc(me.name) + '</span><i class="bi bi-chevron-down small"></i></button>' +
      '<ul class="dropdown-menu dropdown-menu-end"><li class="px-3 py-2"><div class="fw-semibold">' + esc(me.name) + '</div><div class="small text-body-secondary">' + esc(me.email) + '</div></li><li><hr class="dropdown-divider"></li>' +
      '<li><a class="dropdown-item" href="profile.html"><i class="bi bi-person me-2"></i>' + T('Profile', 'الملف الشخصي') + '</a></li>' +
      '<li><a class="dropdown-item" href="settings.html"><i class="bi bi-gear me-2"></i>' + T('Settings', 'الإعدادات') + '</a></li><li><hr class="dropdown-divider"></li>' +
      '<li><button class="dropdown-item text-danger" id="logoutBtn"><i class="bi bi-box-arrow-right me-2"></i>' + T('Log out', 'تسجيل الخروج') + '</button></li></ul></div>' +
      '</div></header>' +
      '<main id="main" class="p-3 p-md-4 flex-grow-1" tabindex="-1"></main>' +
      '<footer class="px-4 py-3 small text-body-secondary text-center">' +
      '<span>' + esc(uni) + ' · ' + esc(window.CQS.appName) + ' © ' + new Date().getFullYear() + '</span></footer>' +
      '</div></div>';

    document.getElementById('shell').insertAdjacentHTML('beforeend', '<nav class="bottom-nav d-lg-none">' + links + '</nav>');
    document.getElementById('logoutBtn').onclick = async function () { if (await Core.confirm(T('Log out', 'تسجيل الخروج'), T('Do you want to log out?', 'عايز تسجل خروج؟'))) API.logout().then(function () { location.href = 'login.html'; }); };

    API.notifications().then(function (list) {
      var unread = list.filter(function (n) { return !n.read; }).length, dot = document.getElementById('bellDot');
      if (unread) { dot.textContent = unread; dot.classList.remove('d-none'); }
      document.getElementById('notifList').innerHTML = list.length ? list.map(function (n) {
        return '<a class="dropdown-item d-flex gap-2 py-2 text-wrap' + (n.read ? '' : ' fw-semibold') + '" href="' + n.link + '"><i class="bi ' + n.icon + ' text-brand"></i><span>' + esc(T(n.en, n.ar)) + '</span></a>';
      }).join('') : '<div class="p-3 text-center text-body-secondary small">' + T('No notifications', 'لا توجد إشعارات') + '</div>';
      document.getElementById('bell').addEventListener('shown.bs.dropdown', function () {
        dot.classList.add('d-none'); API.markNotificationsRead(list.map(function (n) { return n.id; }));
      });
    });
  }

  function showError(el, e) {
    el.innerHTML = '<div class="alert alert-danger d-flex align-items-center gap-2"><i class="bi bi-exclamation-triangle"></i><div class="flex-grow-1">' + esc(e && e.message || e) + '</div><a href="javascript:history.back()" class="btn btn-sm btn-outline-danger">' + T('Go back', 'رجوع') + '</a></div>';
    console.error(e);
  }

  function tabify(main) {
    var cards = main.querySelectorAll('#exForm .row > div > .card, #exForm .row > div > .card.mb-4');
    var form = main.querySelector('#exForm'), row = form && form.querySelector('.row');
    if (!row || cards.length !== 3) return;
    var names = [[T('Details & schedule', 'البيانات والمواعيد'), 'bi-card-text'], [T('Rules & results', 'القواعد والنتائج'), 'bi-sliders'], [T('Questions', 'الأسئلة'), 'bi-collection']];
    var wrap = document.createElement('div'); wrap.className = 'wizard';
    var nav = document.createElement('div'); nav.className = 'wiz-tabs';
    names.forEach(function (n, i) {
      var b = document.createElement('button'); b.type = 'button'; b.innerHTML = '<span>' + (i + 1) + '</span>' + n[0];
      b.onclick = function () { show(i); }; nav.appendChild(b);
      cards[i].classList.add('wiz-pane'); cards[i].classList.remove('mb-4'); wrap.appendChild(cards[i]);
    });
    function show(i) { nav.querySelectorAll('button').forEach(function (b, k) { b.classList.toggle('active', k === i); }); cards.forEach(function (c, k) { c.style.display = k === i ? '' : 'none'; }); }
    row.replaceWith(wrap); wrap.insertBefore(nav, wrap.firstChild); show(0);
  }

  var searchOff = null;
  function addSearch(main) {
    if (main.querySelector('.qb-filters')) return;   /* this page has its own filter row */
    var q = '', box = document.createElement('input');
    box.type = 'search'; box.className = 'form-control mb-3 page-search'; box.placeholder = T('Search…', 'بحث…');
    var msg = document.createElement('div');
    msg.className = 'empty-state d-none';
    msg.innerHTML = '<i class="bi bi-search"></i><h5 class="mt-3">' + T('No matches', 'لا توجد نتائج مطابقة') + '</h5><p class="mb-0">' + T('Try a different word.', 'جرّب كلمة أخرى.') + '</p>';
    /* pages that redraw their own body (adding a student, deleting one) used to take the box with them */
    var place = function () {
      if (box.isConnected) return;
      var anchor = main.querySelector('.card, .table-responsive');
      if (anchor) anchor.parentNode.insertBefore(box, anchor); else main.insertBefore(box, main.firstChild);
      box.parentNode.insertBefore(msg, box.nextSibling);
      box.value = q;
    };
    var run = function () {
      place();
      var shown = 0;
      main.querySelectorAll('.list-group-item, tbody tr').forEach(function (r) { var hide = !!q && r.textContent.toLowerCase().indexOf(q) < 0; r.classList.toggle('d-none', hide); if (!hide) shown++; });
      msg.classList.toggle('d-none', !(q && !shown));
    };
    box.oninput = function () { q = box.value.trim().toLowerCase(); run(); };
    place();
    var obs = new MutationObserver(run);
    obs.observe(main, { childList: true, subtree: true });
    searchOff = function () { obs.disconnect(); box.remove(); msg.remove(); searchOff = null; };
  }
  /* a page with its own filter row asks for the generic box to go away */
  Core.dropPageSearch = function () { if (searchOff) searchOff(); };

  /* every field a person types into takes its direction from what they wrote,
     so an English question ending in "?" keeps the mark at the end */
  var DIRSEL = 'input[type="text"],input[type="search"],input[type="email"],input[type="url"],input[type="tel"],input:not([type]),textarea';
  /* A field's direction follows what was written in it: one Arabic letter makes the line right to left,
     otherwise it is left to right. A programming question often carries more Latin letters than Arabic
     ones ("قارن بين list و tuple و dict"), so counting letters would flip the sentence and reverse its
     words; the presence of Arabic is the only test that cannot do that. */
  function dirOf(text) {
    var s = String(text || '');
    if (/[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/.test(s)) return 'rtl';   // one Arabic letter settles it
    if (/[A-Za-z0-9]/.test(s)) return 'ltr';
    return 'auto';
  }
  function bindDir(el) {
    if (el._dirBound) return;
    el._dirBound = true;
    var apply = function () { el.setAttribute('dir', dirOf(el.value)); };
    apply();
    el.addEventListener('input', apply);
    el.addEventListener('change', apply);
  }
  function autoDir(root) {
    var scope = root && root.querySelectorAll ? root : document;
    if (scope.matches && scope.matches(DIRSEL)) bindDir(scope);
    [].forEach.call(scope.querySelectorAll(DIRSEL), bindDir);
  }
  window.autoDir = autoDir;
  Core.dirOf = dirOf;

  /* ---- symbols keep the order they were typed in ----
     < and > are mirrored characters and = is neutral, so a run like <= or >= is flipped and
     reordered inside an Arabic sentence. Each run of symbol characters is isolated left to
     right instead. The stored text is never changed, only the way it is drawn. */
  /* A Latin stretch is everything between two Arabic stretches, spaces and punctuation included:
     "Google Calendar" or "Dr. Ahmed Hassan" is one piece, so it lays itself out left to right
     and is never split into words the Arabic row would then reverse. */
  var ARA = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;
  var WANTS = /[A-Za-z0-9<>=+\-*/%^&|!~()[\]{}'"@#$:;,.?\\_]/;
  var escx = function (s) { return window.esc ? esc(s) : String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  function isoParts(t) {
    var s = String(t == null ? '' : t), out = [], i = 0, start = 0, inAr = false;
    var push = function (piece, isLatin) {
      if (!piece) return;
      if (!isLatin || !WANTS.test(piece)) { out.push([piece, false]); return; }
      /* a separator, bullet or space sitting between an Arabic word and a Latin phrase belongs to
         the Arabic side: only the core of the stretch is isolated, the edges are left as they are */
      var a = 0, b = piece.length - 1;
      while (a <= b && !WANTS.test(piece.charAt(a))) a++;
      while (b >= a && !WANTS.test(piece.charAt(b))) b--;
      if (a > b) { out.push([piece, false]); return; }
      if (a > 0) out.push([piece.slice(0, a), false]);
      out.push([piece.slice(a, b + 1), true]);
      if (b + 1 < piece.length) out.push([piece.slice(b + 1), false]);
    };
    for (i = 0; i < s.length; i++) {
      var a = ARA.test(s.charAt(i));
      if (i === 0) { inAr = a; continue; }
      if (a !== inAr) { push(s.slice(start, i), !inAr); start = i; inAr = a; }
    }
    push(s.slice(start), !inAr);
    return out;
  }
  var HASAR = ARA;
  function symHtml(t) {
    if (!HASAR.test(String(t == null ? '' : t))) return escx(t);
    return isoParts(t).map(function (p) {
      return p[1] ? '<span class="sym" dir="ltr">' + escx(p[0]) + '</span>' : escx(p[0]);
    }).join('');
  }
  Core.symHtml = symHtml;
  function fixSyms(root) {
    var scope = root || document.body, w = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT, null), list = [], n;
    while ((n = w.nextNode())) { if (HASAR.test(n.nodeValue) && WANTS.test(n.nodeValue)) list.push(n); }
    list.forEach(function (t) {
      var p = t.parentNode;
      if (!p || !p.closest || p.closest('script,style,textarea,code,pre,.sym,[contenteditable],[data-raw]')) return;
      var f = document.createDocumentFragment();
      isoParts(t.nodeValue).forEach(function (part) {
        if (!part[0]) return;
        if (part[1]) { var sp = document.createElement('span'); sp.className = 'sym'; sp.setAttribute('dir', 'ltr'); sp.textContent = part[0]; f.appendChild(sp); }
        else f.appendChild(document.createTextNode(part[0]));
      });
      p.replaceChild(f, t);
    });
  }
  Core.fixSyms = fixSyms;
  function watchDir() {
    autoDir(document); fixSyms(document.body);
    var pending = false;
    new MutationObserver(function () {
      if (pending) return;
      pending = true;
      setTimeout(function () { pending = false; autoDir(document); fixSyms(document.body); }, 60);
    }).observe(document.body, { childList: true, subtree: true });
  }

  async function init() {
    var b = document.body, role = b.dataset.role || 'any', page = b.dataset.page;
    window.pageTitle(page);
    watchDir();
    var app = document.getElementById('app');
    try {
      if (role === 'public') { await window.PAGES[page](app); return; }
      var me = await API.me();
      if (!me) { location.replace('login.html'); return; }
      if ((role === 'student' || role === 'doctor') && me.role !== role) { location.replace('forbidden.html'); return; }
      Core.me = me;
      if (b.dataset.layout === 'focus') { await window.PAGES[page](app, me); return; }
      renderShell(me, b.dataset.nav);
      var main = document.getElementById('main');
      main.innerHTML = Core.skeleton(b.dataset.skeleton);
      try { await window.PAGES[page](main, me); main.classList.add('fade-in'); } catch (e) { showError(main, e); }
      Core.startCountdowns();
      if (page === 'doctorDashboard') {
        var list = await API.exams(), todo = list.filter(function (x) { return x._pending || (x.gradeRelease === 'manual' && !x.gradesReleased && x._count); });
        if (todo.length) (main.querySelector('.row') || main).insertAdjacentHTML(main.querySelector('.row') ? 'beforebegin' : 'afterbegin', '<div class="card border-warning mb-4"><div class="card-header d-flex justify-content-between align-items-center"><span class="fw-semibold">' + T('Needs your action', 'محتاج منك إجراء') + '</span><a href="doctor-exams.html" class="btn btn-sm btn-warning">' + T('Review', 'مراجعة') + '</a></div><div class="list-group list-group-flush">' + todo.map(function (x) { return '<a class="list-group-item list-group-item-action" href="doctor-results.html?id=' + x.id + '">' + esc(x.title) + ' · ' + (x._pending ? T('needs grading', 'محتاج تصحيح') : T('grades not released', 'الدرجات لم تنشر')) + '</a>'; }).join('') + '</div></div>');
      }
      if (page === 'doctorQuestions' || page === 'doctorStudents') addSearch(main);
      main.querySelectorAll('table thead th').forEach(function (th) { if (!th.hasAttribute('scope')) th.setAttribute('scope', 'col'); });
      if (page === 'doctorExamEdit') tabify(main);
    } catch (e) { showError(app, e); }
  }
  document.addEventListener('DOMContentLoaded', init);
})();
