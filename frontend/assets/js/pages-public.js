/* pages-public.js — login, settings, profile, 404, forbidden */
(function () {
  'use strict';
  var P = window.PAGES;
  var homeOf = function (role) { return role === 'doctor' ? 'doctor-dashboard.html' : 'student-home.html'; };

  /* ---------------- LOGIN ---------------- */
  P.login = async function (app) {
    var existing = await API.me();
    if (existing) { location.replace(homeOf(existing.role)); return; }
    var role = 'student';
    var field = function (id, type, icon, label, auto, extra) {
      return '<div class="mb-3"><label class="form-label" for="' + id + '">' + label + '</label><div class="field"><i class="bi ' + icon + ' lead-ic"></i><input id="' + id + '" type="' + type + '" class="form-control form-control-lg" dir="ltr" autocomplete="' + auto + '">' + (extra || '') + '</div><div class="text-danger small mt-1" id="' + id + 'Err"></div></div>';
    };
    var tab = function (r, icon, label) { return '<button type="button" class="' + (r === role ? 'active' : '') + '" data-r="' + r + '" aria-pressed="' + (r === role) + '"><i class="bi ' + icon + ' me-1"></i>' + label + '</button>'; };
    app.innerHTML =
      '<div class="login-split row g-0"><div class="col-lg-5 login-art d-flex flex-column justify-content-center align-items-center text-center p-4">' +
      '<img class="art-logo" data-logo src="' + logoSrc() + '" alt="' + esc(L(CQS.university)) + '"><div class="art-line"></div><h1 class="fw-bold mb-1">' + esc(CQS.appName) + '</h1><p class="opacity-75 mb-0">' + T('Online exams made simple', 'امتحانات أونلاين بسهولة') + '</p>' +
      '</div>' +
      '<div class="col-lg-7 login-side d-flex align-items-center justify-content-center p-3 p-md-4">' +
      '<button class="btn btn-outline-primary btn-sm lang-btn" id="lgLang"><i class="bi bi-globe2 me-1"></i>' + T('العربية', 'English') + '</button>' +
      '<div class="glass"><div class="small text-body-secondary mb-1">' + T('Welcome back', 'أهلاً بيك تاني') + '</div><h2 class="fw-bold mb-1">' + T('Sign in', 'تسجيل الدخول') + '</h2><p class="text-body-secondary">' + T('Use the account provided by your doctor.', 'استخدم الحساب المقدم من الدكتور.') + '</p>' +
      '<div class="role-tabs mb-3">' + tab('student', 'bi-person', T('Student', 'طالب')) + tab('doctor', 'bi-person-workspace', T('Doctor', 'دكتور')) + '</div>' +
      '<form id="lgForm" novalidate>' + field('lgEmail', 'email', 'bi-envelope', T('Email', 'البريد الإلكتروني'), 'username', '<i class="bi bi-check-circle-fill text-success ok-ic d-none" id="okIc"></i>') +
      field('lgPw', 'password', 'bi-lock', T('Password', 'كلمة المرور'), 'current-password', '<button type="button" class="eye" id="lgEye" aria-label="' + T('Show or hide password', 'إظهار أو إخفاء كلمة المرور') + '"><i class="bi bi-eye"></i></button>') +
      '<div class="small text-warning-emphasis d-none mb-2" id="caps"><i class="bi bi-capslock me-1"></i>' + T('Caps Lock is on', 'زر Caps Lock شغال') + '</div>' +
      '<div class="d-flex justify-content-between mb-3"><div class="form-check"><input class="form-check-input" type="checkbox" id="lgRemember"><label class="form-check-label" for="lgRemember">' + T('Remember me', 'تذكرني') + '</label></div><a href="#" id="lgForgot">' + T('Forgot password?', 'نسيت كلمة المرور؟') + '</a></div>' +
      '<button class="btn btn-primary btn-lg w-100" id="lgBtn">' + T('Sign in', 'دخول') + '</button></form>' +
      '<div class="text-center mt-3"><button type="button" class="btn btn-link btn-sm" id="demo"><i class="bi bi-play-circle me-1"></i>' + T('Try the system', 'تجربة النظام') + '</button></div></div></div></div>';

    var $ = function (i) { return app.querySelector('#' + i); }, email = $('lgEmail'), pw = $('lgPw');
    var valid = function () { return /^\S+@\S+\.\S+$/.test(email.value.trim()); };
    email.oninput = function () { $('okIc').classList.toggle('d-none', !valid()); $('lgEmailErr').textContent = ''; };
    pw.oninput = function () { $('lgPwErr').textContent = ''; };
    pw.onkeyup = pw.onkeydown = function (ev) { if (ev.getModifierState) $('caps').classList.toggle('d-none', !ev.getModifierState('CapsLock')); };
    app.querySelectorAll('.role-tabs button').forEach(function (b) {
      b.onclick = function () {
        role = b.dataset.r; email.value = pw.value = ''; email.oninput(); pw.oninput();
        app.querySelectorAll('.role-tabs button').forEach(function (x) { x.classList.toggle('active', x === b); x.setAttribute('aria-pressed', x === b); });
      };
    });
    $('demo').onclick = function () { email.value = role + '@demo.edu'; pw.value = '123456'; email.oninput(); pw.oninput(); };
    $('lgLang').onclick = function () { Core.setLang(CQS.lang === 'ar' ? 'en' : 'ar'); };
    $('lgEye').onclick = function () { var show = pw.type === 'password'; pw.type = show ? 'text' : 'password'; this.innerHTML = '<i class="bi bi-eye' + (show ? '-slash' : '') + '"></i>'; };
    $('lgForgot').onclick = function (ev) { ev.preventDefault(); Core.modal({ title: T('Reset password', 'استعادة كلمة المرور'), body: T('Please contact your doctor to reset your password.', 'من فضلك تواصل مع الدكتور لإعادة تعيين كلمة المرور.') }); };
    var shake = function () { var g = app.querySelector('.glass'); g.classList.remove('shake'); void g.offsetWidth; g.classList.add('shake'); };
    $('lgForm').onsubmit = async function (ev) {
      ev.preventDefault();
      var e1 = valid() ? '' : T('Enter a valid email', 'اكتب بريد إلكتروني صحيح'), e2 = pw.value ? '' : T('Enter your password', 'اكتب كلمة المرور');
      $('lgEmailErr').textContent = e1; $('lgPwErr').textContent = e2;
      if (e1 || e2) return shake();
      var btn = $('lgBtn'); btn.disabled = true; btn.innerHTML = '<span class="spinner-border spinner-border-sm"></span>';
      try {
        var u = await API.login(email.value, pw.value, $('lgRemember').checked);
        if (u.role !== role) { await API.logout(); throw new Error(T('This account belongs to the other tab', 'الحساب ده تبع التبويب التاني')); }
        btn.className = 'btn btn-success btn-lg w-100'; btn.innerHTML = '<i class="bi bi-check-lg"></i>';
        setTimeout(function () { location.href = homeOf(u.role); }, 500);
      } catch (x) { $('lgPwErr').textContent = x.message; btn.disabled = false; btn.textContent = T('Sign in', 'دخول'); shake(); }
    };
  };

  /* ---------------- SETTINGS ---------------- */
  var COLORS = [
    ['#3b2a57', 'Violet', 'بنفسجي'], ['#2f6f7c', 'Teal', 'أخضر مزرق'], ['#ce644c', 'Coral', 'مرجاني'],
    ['#5b6b8c', 'Slate', 'أزرق رمادي'], ['#3f6b55', 'Green', 'أخضر']
  ];
  P.settings = async function (main, me) {
    var sw = COLORS.map(function (c) {
      return '<button type="button" class="swatch' + (CQS.color === c[0] ? ' active' : '') + '" data-c="' + c[0] + '" style="background:' + c[0] + '" title="' + T(c[1], c[2]) + '" aria-label="' + T(c[1], c[2]) + '">' + (CQS.color === c[0] ? '<i class="bi bi-check-lg"></i>' : '') + '</button>';
    }).join('');
    main.innerHTML =
      '<h2 class="h4 mb-4"><i class="bi bi-gear me-2"></i>' + T('Settings', 'الإعدادات') + '</h2>' +
      '<div class="row g-4"><div class="col-lg-7">' +
      '<div class="card mb-4"><div class="card-header fw-semibold"><i class="bi bi-palette me-2"></i>' + T('Appearance', 'المظهر') + '</div><div class="card-body">' +
      '<div class="mb-4"><div class="fw-semibold mb-2">' + T('Theme colour', 'لون الثيم') + '</div><div class="d-flex gap-3 flex-wrap" id="swatches">' + sw + '</div></div>' +
      '<div class="mb-4"><div class="fw-semibold mb-2">' + T('Mode', 'الوضع') + '</div><div class="btn-group" role="group">' +
      '<input type="radio" class="btn-check" name="mode" id="mLight" value="light"' + (CQS.mode === 'light' ? ' checked' : '') + '><label class="btn btn-outline-primary" for="mLight"><i class="bi bi-sun me-1"></i>' + T('Light', 'فاتح') + '</label>' +
      '<input type="radio" class="btn-check" name="mode" id="mDark" value="dark"' + (CQS.mode === 'dark' ? ' checked' : '') + '><label class="btn btn-outline-primary" for="mDark"><i class="bi bi-moon-stars me-1"></i>' + T('Dark', 'غامق') + '</label></div></div>' +
      '<div><div class="fw-semibold mb-2">' + T('Language', 'اللغة') + '</div><div class="btn-group" role="group">' +
      '<input type="radio" class="btn-check" name="lang" id="lAr" value="ar"' + (CQS.lang === 'ar' ? ' checked' : '') + '><label class="btn btn-outline-primary" for="lAr">العربية</label>' +
      '<input type="radio" class="btn-check" name="lang" id="lEn" value="en"' + (CQS.lang === 'en' ? ' checked' : '') + '><label class="btn btn-outline-primary" for="lEn">English</label></div></div>' +
      '</div></div></div>' +
      '<div class="col-lg-5"><div class="card"><div class="card-header fw-semibold"><i class="bi bi-shield-lock me-2"></i>' + T('Change password', 'تغيير كلمة المرور') + '</div><div class="card-body">' +
      '<form id="pwForm" novalidate>' +
      '<div class="mb-3"><label class="form-label" for="pw0">' + T('Current password', 'كلمة المرور الحالية') + '</label><input id="pw0" type="password" class="form-control" autocomplete="current-password" required></div>' +
      '<div class="mb-3"><label class="form-label" for="pw1">' + T('New password', 'كلمة المرور الجديدة') + '</label><input id="pw1" type="password" class="form-control" autocomplete="new-password" minlength="6" required><div class="form-text">' + T('At least 6 characters', '6 أحرف على الأقل') + '</div></div>' +
      '<div class="mb-3"><label class="form-label" for="pw2">' + T('Confirm new password', 'تأكيد كلمة المرور الجديدة') + '</label><input id="pw2" type="password" class="form-control" autocomplete="new-password" required></div>' +
      '<div id="pwErr" class="text-danger small mb-2 d-none"></div>' +
      '<button class="btn btn-primary" type="submit">' + T('Update password', 'تحديث كلمة المرور') + '</button></form></div></div></div></div>';

    main.querySelectorAll('.swatch').forEach(function (b) {
      b.onclick = function () {
        localStorage.setItem('cqs_color', b.dataset.c); CQS.color = b.dataset.c; applyBrand(b.dataset.c);
        main.querySelectorAll('.swatch').forEach(function (x) { x.classList.toggle('active', x === b); x.innerHTML = x === b ? '<i class="bi bi-check-lg"></i>' : ''; });
        Core.toast(T('Theme colour updated', 'تم تغيير لون الثيم'), 'success');
      };
    });
    main.querySelectorAll('input[name=mode]').forEach(function (r) {
      r.onchange = function () {
        localStorage.setItem('cqs_mode', r.value);
        document.documentElement.setAttribute('data-bs-theme', r.value); applyBrand(CQS.color);
        document.documentElement.style.backgroundColor = r.value === 'dark' ? '#121118' : '#f4f2ee';
        CQS.mode = r.value; syncLogos();
      };
    });
    main.querySelectorAll('input[name=lang]').forEach(function (r) {
      r.onchange = function () { Core.setLang(r.value); };
    });
    main.querySelector('#pwForm').onsubmit = async function (e) {
      e.preventDefault();
      var err = main.querySelector('#pwErr'); err.classList.add('d-none');
      var a = main.querySelector('#pw0').value, b = main.querySelector('#pw1').value, c = main.querySelector('#pw2').value;
      var msg = !a || !b ? T('Please fill all fields', 'من فضلك املأ كل الحقول') : b.length < 6 ? T('New password is too short', 'كلمة المرور الجديدة قصيرة') : b !== c ? T('Passwords do not match', 'كلمتا المرور غير متطابقتين') : '';
      if (msg) { err.textContent = msg; err.classList.remove('d-none'); return; }
      try { await API.changePassword(a, b); Core.toast(T('Password updated', 'تم تحديث كلمة المرور'), 'success'); e.target.reset(); }
      catch (x) { err.textContent = x.message; err.classList.remove('d-none'); }
    };
  };

  /* ---------------- PROFILE (read-only) ---------------- */
  P.profile = async function (main, me) {
    var courses = await API.courses();
    var rows = [[T('Full name', 'الاسم الكامل'), me.name], [T('Email', 'البريد الإلكتروني'), '<span dir="ltr">' + esc(me.email) + '</span>'],
      [T('Role', 'الدور'), me.role === 'doctor' ? T('Doctor', 'دكتور') : T('Student', 'طالب')]];
    if (me.code) rows.push([T('Student code', 'كود الطالب'), '<span dir="ltr">' + esc(me.code) + '</span>']);
    rows.push([T('Courses', 'عدد المواد'), courses.length]);
    main.innerHTML = '<div class="row justify-content-center"><div class="col-lg-7"><div class="card"><div class="card-body p-4">' +
      '<div class="text-center mb-4"><span class="avatar avatar-lg mb-3">' + esc(initials(me.name)) + '</span><h3 class="h4 mb-0">' + esc(me.name) + '</h3></div>' +
      '<dl class="row mb-0">' + rows.map(function (r) { return '<dt class="col-sm-4 text-body-secondary fw-normal py-2">' + r[0] + '</dt><dd class="col-sm-8 py-2 fw-semibold">' + (typeof r[1] === 'string' && r[1].indexOf('<') === 0 ? r[1] : esc(r[1])) + '</dd>'; }).join('') + '</dl>' +
      '<div class="text-center mt-3"><a href="settings.html" class="btn btn-outline-primary"><i class="bi bi-gear me-1"></i>' + T('Settings', 'الإعدادات') + '</a></div>' +
      '</div></div></div></div>';
  };

  /* ---------------- ERROR PAGES ---------------- */
  function errorPage(code, icon, title, text) {
    return async function (app) {
      var me = await API.me();
      app.innerHTML = '<div class="min-vh-100 d-flex align-items-center justify-content-center p-4"><div class="text-center" style="max-width:460px">' +
        '<div class="mb-3">' + Core.logoHtml('') + '</div>' +
        '<div class="display-1 fw-bold text-brand">' + code + '</div><i class="bi ' + icon + ' fs-1 text-body-secondary"></i>' +
        '<h2 class="h4 mt-3">' + title + '</h2><p class="text-body-secondary">' + text + '</p>' +
        '<a class="btn btn-primary" href="' + (me ? homeOf(me.role) : 'login.html') + '"><i class="bi bi-house me-1"></i>' + (me ? T('Back to home', 'العودة للرئيسية') : T('Go to sign in', 'الذهاب لتسجيل الدخول')) + '</a></div></div>';
    };
  }
  P.notfound = errorPage('404', 'bi-search', T('Page not found', 'الصفحة غير موجودة'), T('The page you are looking for does not exist or was moved.', 'الصفحة التي تبحث عنها غير موجودة أو تم نقلها.'));
  P.forbidden = errorPage('403', 'bi-shield-lock', T('Access denied', 'لا تملك صلاحية الدخول'), T('You do not have permission to view this page.', 'ليس لديك صلاحية لعرض هذه الصفحة.'));
})();
