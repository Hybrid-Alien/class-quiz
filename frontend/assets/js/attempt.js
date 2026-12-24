/* attempt.js — taking an exam + result/review page */
(function () {
  'use strict';
  var P = window.PAGES;
  var qs = function (k) { return new URLSearchParams(location.search).get(k); };
  var HLJS = 'assets/vendor/hljs/';

  function highlight(root) {
    var blocks = root.querySelectorAll('pre.code code');
    if (!blocks.length) return;
    var run = function () { blocks.forEach(function (b) { try { hljs.highlightElement(b); } catch (e) {} }); };
    if (window.hljs) return run();
    if (!document.getElementById('hljs-css')) {
      var l = document.createElement('link'); l.id = 'hljs-css'; l.rel = 'stylesheet'; l.href = HLJS + 'github-dark.min.css'; document.head.appendChild(l);
    }
    Core.loadScript(HLJS + 'highlight.min.js').then(run).catch(function () { /* offline: plain code is fine */ });
  }
  function codeHtml(q) {
    return q.code ? '<pre class="code"><code class="language-' + esc(q.code.lang) + '">' + esc(q.code.src) + '</code></pre>' : '';
  }
  var LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];

  /* "pick at most N" with real Arabic plurals */
  function capLine(n) {
    if (n === 1) return T('Pick one answer only', 'اختر إجابة واحدة فقط');
    if (n === 2) return T('Pick 2 answers at most', 'اختر إجابتين كحد أقصى');
    if (n <= 10) return T('Pick ' + n + ' answers at most', 'اختر ' + n + ' إجابات كحد أقصى');
    return T('Pick ' + n + ' answers at most', 'اختر ' + n + ' إجابة كحد أقصى');
  }

  /* ======================= ATTEMPT ======================= */
  P.attempt = async function (app, me) {
    var examId = qs('exam'), preview = qs('preview') === '1';
    var att;
    try { att = await API.startAttempt(examId, { preview: preview, password: sessionStorage.getItem('cqs_pw_' + examId) }); }
    catch (e) {
      app.innerHTML = '<div class="container py-5" style="max-width:560px"><div class="alert alert-danger">' + esc(e.message) + '</div><a class="btn btn-primary" href="' + (me.role === 'doctor' ? 'doctor-exams.html' : 'quiz.html?id=' + esc(encodeURIComponent(examId || ''))) + '">' + T('Back', 'رجوع') + '</a></div>';
      return;
    }
    var exam = att.exam, total = att.qs.length, answers = att.answers || {}, flags = att.flags || [];
    var cur = Math.min(att.cursor || 0, total - 1), maxReached = att.maxReached || 0, leaves = att.tabLeaves || 0;
    var want = parseInt(qs('q'), 10);
    if (!isNaN(want) && want >= 0 && want < total && (exam.allowBack || (want >= cur && want <= maxReached + 1))) { cur = want; maxReached = Math.max(maxReached, want); }
    /* the API owns the real deadline: it knows about a reopen and about the exam's closing time */
    var deadline = Date.now() + (preview ? exam.duration * 60000 + (att.extraMs || 0) : (att.remainingMs || 0));
    var left0 = deadline - Date.now(), p0 = performance.now();
    var timeLeft = function () { return Math.min(deadline - Date.now(), left0 - (performance.now() - p0)); };
    var warned5 = false, warned1 = false, finishing = false;
    var order = function (qid, q) { return att.optMap[qid] || q.options.map(function (_, i) { return i; }); };

    app.innerHTML =
      '<div class="attempt-top"><div class="container-xl d-flex align-items-center gap-3 py-2 flex-wrap">' +
      '<div class="d-flex align-items-center gap-2">' + Core.logoHtml('') + '<div><div class="fw-semibold lh-sm">' + esc(exam.title) + '</div><div class="small text-body-secondary">' + esc(me.name) + (preview ? ' · <span class="badge text-bg-warning">' + T('Preview', 'معاينة') + '</span>' : '') + '</div></div></div>' +
      '<div class="ms-auto d-flex align-items-center gap-3"><span class="small text-body-secondary d-none d-md-inline" id="leaveBox"></span>' +
      '<span class="timer" id="timer" role="timer" aria-live="off" aria-label="' + T('Time left', 'الوقت المتبقي') + '"><i class="bi bi-stopwatch"></i><span class="timer-lbl">' + T('Time left', 'الوقت المتبقي') + '</span><span class="timer-val" id="tv" dir="ltr">--:--</span></span></div></div>' +
      '<div class="progress rounded-0" style="height:4px"><div class="progress-bar" id="pbar" style="width:0%"></div></div></div>' +
      '<div class="container-xl py-4"><div class="row g-4">' +
      '<div class="col-lg-8 order-2 ' + (CQS.lang === 'ar' ? 'order-lg-2' : 'order-lg-1') + '"><div class="card q-area"><div class="card-body p-4" id="qBody" aria-live="polite"></div>' +
      '<div class="card-footer d-flex justify-content-between align-items-center gap-2 flex-wrap">' +
      '<div class="d-flex gap-2"><button class="btn btn-outline-secondary" id="prev"><i class="bi bi-chevron-' + (CQS.lang === 'ar' ? 'right' : 'left') + '"></i> ' + T('Previous', 'السابق') + '</button>' +
      '<button class="btn btn-outline-secondary" id="flagBtn"><i class="bi bi-flag"></i> <span id="flagTxt"></span></button></div>' +
      '<div class="d-flex gap-2"><button class="btn btn-primary" id="next"></button><button class="btn btn-outline-secondary" id="finish">' + T('Finish', 'إنهاء') + '</button></div></div></div></div>' +
      '<div class="col-lg-4 order-1 ' + (CQS.lang === 'ar' ? 'order-lg-1' : 'order-lg-2') + '"><div class="card"><div class="card-body"><div class="fw-semibold mb-3">' + T('Questions', 'الأسئلة') + '</div><div class="fw-bold mb-2" id="count"></div><div class="small text-success mb-2" id="saved"></div><div class="q-nav-grid" id="nav" role="navigation" aria-label="' + T('Question navigator', 'التنقل بين الأسئلة') + '"></div>' +
      '<div class="nav-legend mt-3">' +
      '<span><i class="lg-dot ok"></i>' + T('Answered', 'تمت الإجابة') + '</span>' +
      '<span><i class="lg-dot"></i>' + T('Not answered', 'بدون إجابة') + '</span>' +
      '<span><i class="lg-dot flag"></i>' + T('Flagged for review', 'معلّم للمراجعة') + '</span>' +
      (exam.allowBack ? '' : '<span><i class="lg-dot locked"></i>' + T('Locked', 'مقفل') + '</span>') +
      '</div></div></div></div>' +
      '</div></div>';

    var $ = function (id) { return app.querySelector('#' + id); };
    var answered = function (qid) { var a = answers[qid]; return !(a === undefined || a === null || a === '' || (Array.isArray(a) && !a.length)); };

    var queue = att.queue || 0, lastSync = Date.now();
    function hhmm(t) { return new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }); }
    function syncLabel() {
      var el = $('saved'); if (!el) return;
      el.innerHTML = queue
        ? '<span class="sync-wait"><i class="bi bi-cloud-arrow-up"></i> ' + T('Waiting to sync', 'في انتظار المزامنة') + ' <span dir="ltr">(' + queue + ')</span></span>'
        : '<span class="sync-ok"><i class="bi bi-cloud-check"></i> ' + T('Saved to your account', 'محفوظ على حسابك') + ' <span dir="ltr">' + hhmm(lastSync) + '</span></span>';
    }
    function save() {
      var offline = !navigator.onLine;
      API.saveAttempt(att.id, { answers: answers, flags: flags, tabLeaves: leaves, cursor: cur, maxReached: maxReached, queue: queue }).then(function (ok) {
        if (offline || (ok === false && !preview)) queue++; else { queue = 0; lastSync = Date.now(); }
        syncLabel();
      });
    }

    function renderNav() {
      $('nav').innerHTML = att.qs.map(function (x, i) {
        var locked = !exam.allowBack && i < cur, ahead = !exam.allowBack && i > maxReached, dis = locked || ahead;
        var label = T('Question ', 'سؤال ') + (i + 1) + (answered(x.qid) ? ' — ' + T('answered', 'تمت الإجابة') : ' — ' + T('not answered', 'بدون إجابة')) +
          (flags.indexOf(x.qid) > -1 ? ' — ' + T('flagged', 'معلّم') : '') + (locked ? ' — ' + T('locked', 'مقفل') : '');
        return '<button class="q-nav-btn' + (answered(x.qid) ? ' answered' : '') + (i === cur ? ' current' : '') + (flags.indexOf(x.qid) > -1 ? ' flagged' : '') + (locked ? ' locked' : '') + (ahead ? ' ahead' : '') + '" data-i="' + i + '"' + (dis ? ' disabled' : '') + ' aria-label="' + label + '"' + (i === cur ? ' aria-current="step"' : '') + '>' + (i + 1) + '</button>';
      }).join('');
      $('nav').querySelectorAll('button').forEach(function (b) { b.onclick = function () { go(+b.dataset.i); }; });
      var n = att.qs.filter(function (x) { return answered(x.qid); }).length;
      $('count').innerHTML = T('Answered ', 'أجبت ') + '<span dir="ltr">' + n + ' / ' + total + '</span>';
      $('pbar').style.width = Math.round(n / total * 100) + '%';
    }

    function renderQ() {
      var x = att.qs[cur], q = att.questions[x.qid], body = '';
      body += '<div class="d-flex justify-content-between mb-3"><span class="badge text-bg-secondary">' + T('Question ', 'السؤال ') + '<span dir="ltr">' + (cur + 1) + ' / ' + total + '</span></span><span class="small text-body-secondary">' + x.points + ' ' + T('pts', 'درجة') + '</span></div>';
      body += '<div class="q-text mb-3" dir="auto">' + esc(q.text) + '</div>' + codeHtml(q);
      if (q.type === 'single' || q.type === 'multi') {
        var multi = q.type === 'multi';
        var cap = multi ? (q.max || 0) : 0, picked = multi ? (answers[x.qid] || []).length : 0;
        if (multi) body += '<div class="small text-body-secondary mb-2"><i class="bi bi-info-circle me-1"></i>' + T('Select all that apply', 'اختر كل الإجابات الصحيحة') +
          (cap ? ' · ' + capLine(cap) + ' · <span class="fw-semibold" dir="ltr">' + picked + ' / ' + cap + '</span>' : '') + '</div>';
        body += '<div role="' + (multi ? 'group' : 'radiogroup') + '">' + order(x.qid, q).map(function (oi, pos) {
          var sel = multi ? (answers[x.qid] || []).indexOf(oi) > -1 : answers[x.qid] === oi;
          var capped = multi && cap > 0 && !sel && picked >= cap;
          return '<div class="opt' + (multi ? ' multi' : '') + (sel ? ' selected' : '') + (capped ? ' capped' : '') + '" tabindex="' + (capped ? '-1' : '0') + '" role="' + (multi ? 'checkbox' : 'radio') + '" aria-checked="' + sel + '"' + (capped ? ' aria-disabled="true"' : '') + ' data-o="' + oi + '"><span class="opt-mark">' + (sel ? '<i class="bi bi-check"></i>' : '') + '</span><span class="fw-semibold" dir="ltr">' + LETTERS[pos] + '.</span><span class="opt-txt" dir="' + Core.dirOf(q.options[oi]) + '">' + esc(q.options[oi]) + '</span></div>';
        }).join('') + '</div>';
      } else if (q.type === 'tf') {
        body += '<div role="radiogroup">' + [[true, T('True', 'صح')], [false, T('False', 'خطأ')]].map(function (o) {
          var sel = answers[x.qid] === o[0];
          return '<div class="opt' + (sel ? ' selected' : '') + '" tabindex="0" role="radio" aria-checked="' + sel + '" data-o="' + o[0] + '"><span class="opt-mark">' + (sel ? '<i class="bi bi-check"></i>' : '') + '</span><span class="opt-txt" dir="' + Core.dirOf(o[1]) + '">' + o[1] + '</span></div>';
        }).join('') + '</div>';
      } else {
        body += '<label class="form-label" for="shortA">' + T('Your answer', 'إجابتك') + '</label><input id="shortA" class="form-control form-control-lg" autocomplete="off" value="' + esc(answers[x.qid] || '') + '">';
      }
      $('qBody').innerHTML = body;
      if ($('qBody').dataset.i !== String(cur)) { $('qBody').dataset.i = cur; $('qBody').classList.remove('fade-in'); void $('qBody').offsetWidth; $('qBody').classList.add('fade-in'); }
      highlight($('qBody'));

      var capNow = q.type === 'multi' ? (q.max || 0) : 0;
      var onPick = function (el) {
        var v = el.dataset.o;
        if (q.type === 'tf') answers[x.qid] = v === 'true';
        else if (q.type === 'single') answers[x.qid] = +v;
        else {
          var a = (answers[x.qid] || []).slice(), i = a.indexOf(+v);
          if (i > -1) a.splice(i, 1);
          else { if (capNow && a.length >= capNow) { Core.toast(capLine(capNow), 'warning'); return; } a.push(+v); }
          answers[x.qid] = a;
        }
        save(); renderQ(); renderNav();
      };
      $('qBody').querySelectorAll('.opt').forEach(function (el) {
        el.onclick = function () { onPick(el); };
        el.onkeydown = function (ev) { if (ev.key === ' ' || ev.key === 'Enter') { ev.preventDefault(); onPick(el); } };
      });
      var sh = $('shortA');
      if (sh) sh.oninput = function () { answers[x.qid] = sh.value; save(); renderNav(); };

      $('prev').style.display = exam.allowBack ? '' : 'none';
      $('prev').disabled = cur === 0;
      var last = cur === total - 1;
      $('next').innerHTML = T('Next', 'التالي') + ' <i class="bi bi-chevron-' + (CQS.lang === 'ar' ? 'left' : 'right') + '"></i>';
      $('next').disabled = last;
      var fl = flags.indexOf(x.qid) > -1;
      $('flagTxt').textContent = fl ? T('Unflag', 'إزالة العلامة') : T('Flag for review', 'وضع علامة للمراجعة');
      $('flagBtn').querySelector('i').className = 'bi bi-flag' + (fl ? '-fill' : '');
    }

    function go(i) {
      if (i < 0 || i >= total) return;
      cur = i; maxReached = Math.max(maxReached, cur); save(); renderQ(); renderNav();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
    $('prev').onclick = function () { go(cur - 1); };
    $('next').onclick = function () { if (cur < total - 1) go(cur + 1); };
    $('finish').onclick = askFinish;
    $('flagBtn').onclick = function () {
      var qid = att.qs[cur].qid, i = flags.indexOf(qid);
      if (i > -1) flags.splice(i, 1); else flags.push(qid);
      save(); renderQ(); renderNav();
    };

    /* pluralised "unanswered" line: 1 / 2 / 3-10 / 11+ */
  function unansweredLine(n) {
    var num = '<strong dir="ltr">' + n + '</strong>';
    if (n === 1) return T('You have <strong dir="ltr">1</strong> unanswered question.', 'لديك سؤال واحد بدون إجابة.');
    if (n === 2) return T('You have ' + num + ' unanswered questions.', 'لديك سؤالان بدون إجابة.');
    if (n <= 10) return T('You have ' + num + ' unanswered questions.', 'لديك ' + num + ' أسئلة بدون إجابة.');
    return T('You have ' + num + ' unanswered questions.', 'لديك ' + num + ' سؤالاً بدون إجابة.');
  }

  /* final check before submitting: counts, empty numbers, flagged numbers */
  function reviewScreen() {
    var grid = att.qs.map(function (x, i) {
      var locked = !exam.allowBack && i < cur, dis = !exam.allowBack && i !== cur;
      return '<button type="button" class="q-nav-btn' + (answered(x.qid) ? ' answered' : '') + (flags.indexOf(x.qid) > -1 ? ' flagged' : '') + (locked ? ' locked' : '') + '" data-go="' + i + '"' + (dis ? ' disabled' : '') + '>' + (i + 1) + '</button>';
    }).join('');
    var empty = [], marked = [];
    att.qs.forEach(function (x, i) { if (!answered(x.qid)) empty.push(i + 1); if (flags.indexOf(x.qid) > -1) marked.push(i + 1); });
    var n = att.qs.length - empty.length;
    var line = n === 0 ? T('You have not answered anything yet.', 'لسه مجاوبتش على حاجة.')
      : n === att.qs.length ? T('You answered all ', 'أجبت على كل ') + '<strong dir="ltr">' + n + '</strong> ' + T('questions.', 'سؤال.')
      : T('You answered ', 'أجبت على ') + '<strong dir="ltr">' + n + '</strong> ' + T('of ', 'من ') + '<strong dir="ltr">' + att.qs.length + '</strong> ' + T('questions.', 'سؤال.');
    var nums = function (list) { return list.map(function (x) { return '<span class="num-chip">' + x + '</span>'; }).join(''); };
    var box = document.createElement('div');
    box.className = 'rev-overlay';
    box.innerHTML = '<div class="rev-panel" role="dialog" aria-modal="true" aria-labelledby="revTitle">' +
      '<div class="rev-head"><h2 class="h5 mb-1" id="revTitle">' + T('Check before you submit', 'راجع قبل التسليم') + '</h2><div class="text-body-secondary small">' + T('This is your last chance to change an answer.', 'دي آخر فرصة تعدّل إجابة.') + '</div></div>' +
      '<div class="rev-body">' +
      '<div class="rev-count">' + line + '</div>' +
      (empty.length ? '<div class="rev-row"><span class="rev-lbl"><i class="bi bi-circle text-body-secondary"></i> ' + T('Not answered', 'بدون إجابة') + '</span><span class="num-chips">' + nums(empty) + '</span></div>' : '') +
      (marked.length ? '<div class="rev-row"><span class="rev-lbl"><i class="bi bi-flag-fill" style="color:var(--warn,#b8860b)"></i> ' + T('Flagged for review', 'معلّم للمراجعة') + '</span><span class="num-chips">' + nums(marked) + '</span></div>' : '') +
      '<div class="rev-grid-wrap"><div class="rev-lbl mb-2">' + T('Jump to a question', 'دوس على رقم تنقل له') + '</div><div class="q-nav-grid">' + grid + '</div></div>' +
      '</div>' +
      '<div class="rev-foot"><button class="btn btn-outline-secondary" id="revBack">' + T('Back to the questions', 'رجوع للأسئلة') + '</button>' +
      '<button class="btn btn-primary" id="revSubmit">' + T('Submit final answers', 'تسليم الإجابات نهائياً') + '</button></div></div>';
    document.body.appendChild(box);
    document.body.style.overflow = 'hidden';
    var close = function () { box.remove(); document.body.style.overflow = ''; };
    box.querySelector('#revBack').onclick = close;
    box.querySelector('#revSubmit').onclick = function () { close(); submit(); };
    box.querySelectorAll('[data-go]').forEach(function (b) { b.onclick = function () { close(); go(+b.dataset.go); }; });
    box.addEventListener('keydown', function (e) { if (e.key === 'Escape') close(); });
    box.querySelector('#revBack').focus();
  }

  function askFinish() { if (finishing) return; reviewScreen(); }

    async function submit(auto) {
      if (finishing) return; finishing = true; clearInterval(tick);
      app.querySelectorAll('button, input').forEach(function (b) { b.disabled = true; });
      att.answers = answers; att.manual = {};
      var r = await API.finishAttempt(att.id, preview ? att : null);
      if (preview) {
        Core.modal({ title: T('Preview finished', 'انتهت المعاينة'), static: true,
          body: '<p>' + T('Preview score: ', 'درجة المعاينة: ') + '<strong dir="ltr">' + r.score + ' / ' + r.max + '</strong></p><p class="text-body-secondary mb-0">' + T('A preview is not saved.', 'المعاينة مش بتتحفظ.') + '</p>',
          footer: '<a class="btn btn-primary" href="doctor-exams.html">' + T('Back to exams', 'العودة للامتحانات') + '</a>' });
        return;
      }
      if (auto) sessionStorage.setItem('cqs_autosubmitted', '1');
      location.replace('result.html?id=' + r.id);
    }

    /* ---- timer (whole exam) + warnings ---- */
    var tick = setInterval(function () {
      var left = timeLeft(), t = $('timer');
      $('tv').textContent = fmtDur(left);
      t.classList.toggle('warn', left <= 300000);
      if (left <= 300000 && !warned5) { warned5 = true; Core.toast(T('5 minutes remaining', 'باقي 5 دقائق'), 'warning'); }
      if (left <= 60000 && !warned1) { warned1 = true; Core.toast(T('1 minute remaining!', 'باقي دقيقة واحدة!'), 'danger'); }
      if (left <= 0) submit(true);
    }, 1000);
    $('tv').textContent = fmtDur(deadline - Date.now());

    /* ---- anti-cheat (best effort in a browser) ---- */
    function showLeaves() { $('leaveBox').innerHTML = leaves ? '<i class="bi bi-exclamation-triangle text-warning me-1"></i>' + T('Tab exits: ', 'مرات الخروج: ') + leaves : ''; }
    showLeaves();
    document.addEventListener('visibilitychange', function () {
      if (document.hidden && !finishing) {
        leaves++; save(); showLeaves();
        Core.toast(T('Warning: leaving the exam tab is recorded (', 'تحذير: الخروج من تبويب الامتحان بيتسجل (') + leaves + ')', 'warning');
      }
    });
    ['copy', 'cut', 'paste', 'contextmenu'].forEach(function (ev) {
      document.addEventListener(ev, function (e) { if (!/INPUT|TEXTAREA/.test(e.target.tagName) || ev === 'contextmenu') e.preventDefault(); });
    });
    window.addEventListener('beforeunload', function (e) { if (!finishing) { e.preventDefault(); e.returnValue = ''; } });

    var tab = String(Math.random()), lock = 'cqs_tab_' + att.id;
    localStorage.setItem(lock, tab);
    window.addEventListener('storage', function (ev) {
      if (ev.key !== lock || ev.newValue === tab || finishing) return;
      finishing = true; clearInterval(tick);
      app.innerHTML = '<div class="container py-5"><div class="alert alert-warning">' + T('This exam was opened in another tab. Continue there.', 'الامتحان اتفتح في تبويب تاني. كمّل هناك.') + '</div></div>';
    });
    window.addEventListener('offline', function () { Core.toast(T('You are offline. Answers wait on this device until the connection is back.', 'الإنترنت فصل. إجاباتك بتستنى على الجهاز لحد ما الاتصال يرجع.'), 'warning'); syncLabel(); });
    window.addEventListener('online', function () { queue = 0; save(); Core.toast(T('Back online — everything is synced', 'الإنترنت رجع — كل حاجة اتزامنت'), 'success'); });

    /* the doctor can add time or close the attempt while the student is inside */
    var poll = setInterval(async function () {
      if (finishing) return;
      var x = await API.getAttempt(att.id).catch(function () { return null; });
      if (!x) return;
      if ((x.extraMs || 0) !== (att.extraMs || 0)) {
        var wasAt = deadline;
        att.extraMs = x.extraMs || 0;
        deadline = Date.now() + (x.remainingMs || 0);
        left0 = deadline - Date.now(); p0 = performance.now();          /* the added time has to move the countdown, not just the deadline */
        $('tv').textContent = fmtDur(timeLeft());
        /* say what actually landed: the exam's closing time can swallow all or part of it */
        var gained = Math.round((deadline - wasAt) / 60000);
        if (gained >= 1) Core.toast(T('Your doctor added ' + pl(gained, ['دقيقة واحدة', 'دقيقتين', '{n} دقائق', '{n} دقيقة'], ['minute', 'minutes']) + ' to the exam',
                                     'الدكتور زوّد ' + pl(gained, ['دقيقة واحدة', 'دقيقتين', '{n} دقائق', '{n} دقيقة'], ['minute', 'minutes']) + ' في الامتحان'), 'info');
        else if (deadline > wasAt) Core.toast(T('Your doctor added time — less than a minute landed before the exam closes',
                                               'الدكتور زوّد وقت — أقل من دقيقة قبل ما الامتحان يقفل'), 'info');
        else Core.toast(T('Your doctor added time, but the exam closes at that moment, so the clock cannot move',
                          'الدكتور زوّد وقت، بس الامتحان بيقفل في نفس اللحظة، فالوقت مش هيتحرك'), 'warning');
      }
      if (x.status === 'finished') {
        finishing = true; clearInterval(tick); clearInterval(poll);
        Core.modal({ title: T('Your doctor closed the exam', 'الدكتور قفل الامتحان'), static: true,
          body: '<p class="mb-0">' + T('Your answers were submitted as they were at that moment.', 'إجاباتك اتسلمت زي ما كانت في اللحظة دي.') + '</p>',
          footer: '<a class="btn btn-primary" href="result.html?id=' + att.id + '">' + T('See the result', 'شوف النتيجة') + '</a>' });
      }
    }, 5000);

    syncLabel();
    renderQ(); renderNav();
  };

  /* ======================= RESULT ======================= */
  P.result = async function (main) {
    var r = await API.review(qs('id')), a = r.attempt, took = new Date(a.finishedAt) - new Date(a.startedAt);
    var auto = sessionStorage.getItem('cqs_autosubmitted') === '1'; sessionStorage.removeItem('cqs_autosubmitted');
    var head;
    if (r.canScore) {
      var pct = r.max ? Math.round(r.score / r.max * 100) : 0;
      head = '<div class="row g-3 text-center">' +
        '<div class="col-md-4"><div class="text-body-secondary small mb-1">' + T('Score', 'الدرجة') + '</div><div class="result-num text-brand" dir="ltr">' + r.score + '<span class="fs-4 text-body-secondary"> / ' + r.max + '</span></div></div>' +
        '<div class="col-md-4"><div class="text-body-secondary small mb-1">' + T('Percentage', 'النسبة المئوية') + '</div><div class="result-num" dir="ltr">' + pct + '%</div></div>' +
        '<div class="col-md-4"><div class="text-body-secondary small mb-1">' + T('Time taken', 'الوقت المستغرق') + '</div><div class="result-num">' + fmtSpan(took) + '</div></div></div>' +
        (r.pending ? '<div class="alert alert-warning mt-3 mb-0"><i class="bi bi-hourglass-split me-2"></i>' + pendingLine(r.pending) + '</div>' : '');
    } else {
      head = '<div class="text-center"><i class="bi bi-hourglass-split display-4 text-brand"></i><h3 class="h5 mt-3">' + T('Your submission was received', 'تم استلام إجاباتك') + '</h3><p class="text-body-secondary mb-2">' + T('Your doctor has not released the grades yet.', 'الدكتور لم ينشر الدرجات بعد.') + '</p><div class="small text-body-secondary">' + T('Time taken: ', 'الوقت المستغرق: ') + fmtSpan(took) + '</div></div>';
    }
    var timesLine = '<div class="result-times small text-body-secondary text-center mt-3">' +
      T('Started ', 'بدأت ') + '<span data-raw>' + fmtDateTime(a.startedAt) + '</span>' +
      ' · ' + T('submitted ', 'اتسلّم ') + '<span data-raw>' + fmtDateTime(a.finishedAt) + '</span>' +
      ' · ' + T('time taken ', 'الوقت المستغرق ') + fmtSpan(took) + '</div>';
    var review = '';
    if (r.canAnswers && r.items.length) {
      review = '<h3 class="h5 mt-4 mb-3"><i class="bi bi-list-check me-2"></i>' + T('Answer review', 'مراجعة الإجابات') + '</h3>' + r.items.map(function (q, i) { return reviewItem(q, i); }).join('');
    } else if (r.canScore) {
      review = '<div class="alert alert-secondary mt-4"><i class="bi bi-eye-slash me-2"></i>' + T('Answer review is not available for this exam.', 'مراجعة الإجابات غير متاحة لهذا الامتحان.') + '</div>';
    }
    var rec = r.receipt;
    var receiptHtml = rec ? '<div class="receipt mt-3"><div class="receipt-grid">' +
      '<div><div class="small text-body-secondary">' + T('Submission number', 'رقم التسليم') + '</div><div class="fw-semibold" dir="ltr">#' + rec.number + '</div></div>' +
      '<div><div class="small text-body-secondary">' + T('Submitted at', 'وقت التسليم') + '</div><div class="fw-semibold" data-raw>' + fmtDateTime(rec.at) + '</div></div>' +
      '<div><div class="small text-body-secondary">' + T('Answers received', 'الإجابات المستلمة') + '</div><div class="fw-semibold" dir="ltr">' + rec.answered + ' / ' + rec.total + '</div></div>' +
      (rec.pendingSync ? '<div class="align-self-center"><span class="badge text-bg-warning"><i class="bi bi-cloud-arrow-up me-1"></i>' + T('Waiting to sync', 'في انتظار المزامنة') + '</span></div>' : '') +
      '</div><div class="small text-body-secondary mt-2">' + T('Keep this number if you need to raise a problem with this submission.', 'احتفظ بالرقم ده لو احتجت تفتح شكوى على التسليم.') + '</div></div>' : '';
    var passed = r.canScore && (r.max ? (r.score / r.max * 100) >= (r.exam.passMark || 0) : false);
    if (passed && document.referrer.indexOf('attempt.html') > -1) {
      var fx = document.createElement('div'); fx.className = 'confetti';
      for (var k = 0; k < 60; k++) fx.innerHTML += '<i style="left:' + Math.random() * 100 + '%;background:hsl(' + k * 47 + ',80%,55%);animation-delay:' + Math.random() + 's"></i>';
      document.body.appendChild(fx); setTimeout(function () { fx.remove(); }, 4000);
    }
    main.innerHTML =
      '<nav aria-label="breadcrumb"><ol class="breadcrumb"><li class="breadcrumb-item"><a href="quiz.html?id=' + r.exam.id + '">' + esc(r.exam.title) + '</a></li><li class="breadcrumb-item active">' + T('Result', 'النتيجة') + ' <bdi dir="ltr">#' + a.number + '</bdi>' + '</li></ol></nav>' +
      (auto ? '<div class="alert alert-info"><i class="bi bi-clock me-2"></i>' + T('Time ran out — your exam was submitted automatically.', 'انتهى الوقت — تم تسليم الامتحان تلقائياً.') + '</div>' : '') +
      '<div class="card"><div class="card-body p-4"><h2 class="h4 text-center mb-4">' + esc(r.exam.title) + '</h2>' + head + timesLine + receiptHtml + '</div></div>' + review +
      '<div class="mt-4 d-flex gap-2"><a class="btn btn-primary" href="quiz.html?id=' + r.exam.id + '"><i class="bi bi-arrow-' + (CQS.lang === 'ar' ? 'right' : 'left') + ' me-1"></i>' + T('Back to exam', 'الرجوع للامتحان') + '</a><a class="btn btn-outline-secondary" href="student-course.html?id=' + r.exam.courseId + '">' + T('Back to course', 'الرجوع للمادة') + '</a></div>';
    highlight(main);
  };

  /* pluralised "waiting for grading" line: 1 / 2 / 3-10 / 11+ */
  function pendingLine(n) {
    var num = '<strong dir="ltr">' + n + '</strong>', tail = ' ' + T('Your score may change.', 'الدرجة ممكن تتغير.');
    if (n === 1) return T('1 short-answer question is waiting for your doctor to grade.', 'سؤال إجابة قصيرة في انتظار تصحيح الدكتور.') + tail;
    if (n === 2) return T('2 short-answer questions are waiting for your doctor to grade.', 'سؤالان بإجابة قصيرة في انتظار تصحيح الدكتور.') + tail;
    if (n <= 10) return T(num + ' short-answer questions are waiting for your doctor to grade.', num + ' أسئلة بإجابة قصيرة في انتظار تصحيح الدكتور.') + tail;
    return T(num + ' short-answer questions are waiting for your doctor to grade.', num + ' سؤالاً بإجابة قصيرة في انتظار تصحيح الدكتور.') + tail;
  }

  /* shared with the doctor's review modal */
  function reviewItem(q, i) {
    var st = q.status === 'unanswered' ? 'wrong' : q.status;
    var icon = { correct: 'bi-check-circle-fill text-success', wrong: 'bi-x-circle-fill text-danger', partial: 'bi-dash-circle-fill text-warning', pending: 'bi-hourglass-split text-warning', unanswered: 'bi-x-circle-fill text-danger' }[q.status];
    var label = { correct: T('Correct', 'صحيحة'), wrong: T('Wrong', 'خاطئة'), partial: T('Partially correct', 'صحيحة جزئياً'), pending: T('Waiting for grading', 'في انتظار التصحيح'), unanswered: T('Not answered', 'بدون إجابة') }[q.status];
    var ua = q.userAnswer, body = '';
    var optText = function (idx) { return esc(q.options[idx]); };
    if (q.type === 'single' || q.type === 'multi') {
      var right = q.type === 'multi' ? q.answer : [q.answer], mine = q.type === 'multi' ? (ua || []) : (ua === undefined || ua === null ? [] : [ua]);
      var ord = q.order && q.order.length === q.options.length ? q.order : q.options.map(function (_, i) { return i; });
      body = ord.map(function (idx, pos) {
        var o = q.options[idx], isR = right.indexOf(idx) > -1, isM = mine.indexOf(idx) > -1;
        var tag = isR && isM ? '<span class="opt-tag both">' + T('Your answer · correct', 'إجابتك · صح') + '</span>'
          : isR ? '<span class="opt-tag right">' + T('Correct answer', 'الإجابة الصحيحة') + '</span>'
          : isM ? '<span class="opt-tag mine">' + T('Your answer', 'إجابتك') + '</span>' : '';
        return '<div class="opt ' + (isR ? 'correct' : isM ? 'wrong' : '') + '" style="cursor:default"><span class="opt-mark">' + (isM ? '<i class="bi bi-check"></i>' : '') + '</span><span class="fw-semibold" dir="ltr">' + LETTERS[pos] + '.</span><span class="opt-txt" dir="' + Core.dirOf(o) + '">' + esc(o) + '</span>' + tag + '</div>';
      }).join('');
    } else if (q.type === 'tf') {
      body = [[true, T('True', 'صح')], [false, T('False', 'خطأ')]].map(function (o) {
        var isR = q.answer === o[0], isM = ua === o[0];
        var tag = isR && isM ? '<span class="opt-tag both">' + T('Your answer · correct', 'إجابتك · صح') + '</span>'
          : isR ? '<span class="opt-tag right">' + T('Correct answer', 'الإجابة الصحيحة') + '</span>'
          : isM ? '<span class="opt-tag mine">' + T('Your answer', 'إجابتك') + '</span>' : '';
        return '<div class="opt ' + (isR ? 'correct' : isM ? 'wrong' : '') + '" style="cursor:default"><span class="opt-mark">' + (isM ? '<i class="bi bi-check"></i>' : '') + '</span><span class="opt-txt" dir="' + Core.dirOf(o[1]) + '">' + o[1] + '</span>' + tag + '</div>';
      }).join('');
    } else {
      body = '<div class="mb-1"><span class="text-body-secondary">' + T('Your answer: ', 'إجابتك: ') + '</span><strong>' + (ua ? esc(ua) : '—') + '</strong></div>' +
        '<div><span class="text-body-secondary">' + T('Accepted answer(s): ', 'الإجابات المقبولة: ') + '</span><strong class="text-success">' + esc((q.accepted || []).join(' / ')) + '</strong></div>';
    }
    return '<div class="review-item ' + st + '"><div class="d-flex align-items-start gap-2 mb-2"><i class="bi ' + icon + ' fs-5"></i><div class="flex-grow-1"><div class="fw-semibold" dir="auto" style="white-space:pre-wrap">' + (i + 1) + '. ' + esc(q.text) + '</div></div><div class="text-end small"><div>' + label + '</div><div class="text-body-secondary" dir="ltr">' + q.earned + ' / ' + q.points + '</div></div></div>' + codeHtml(q) + body + '</div>';
  }
  window.Review = { item: reviewItem, highlight: highlight };
})();
