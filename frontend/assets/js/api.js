/* ===== api.js — data layer =====
   Talks to the Flask backend (backend/app.py). Every method returns a Promise with
   the same shape the original mock returned, so the pages did not need to change.
   Open the site through Flask (http://127.0.0.1:5000), not from file://

   Demo accounts:  student@demo.edu / 123456   —   doctor@demo.edu / 123456 */
(function () {
  'use strict';
  var tr = function (en, ar) { return (window.T ? window.T(en, ar) : en); };
  var id_ = encodeURIComponent;

  function req(method, url, body) {
    var opts = { method: method, credentials: 'same-origin', headers: {} };
    if (method !== 'GET') {
      opts.headers['Content-Type'] = 'application/json';
      opts.body = JSON.stringify(body || {});
    }
    return fetch('/api' + url, opts).then(function (res) {
      return res.json().catch(function () { return null; }).then(function (data) {
        if (res.ok) return data;
        if (res.status === 401 && url !== '/login') location.replace('login.html');
        var e = data && data.error;
        var err = new Error(e ? tr(e.en, e.ar) : tr('Server error', 'خطأ في السيرفر'));
        err.status = res.status;
        throw err;
      });
    }, function () {
      var err = new Error(tr('Cannot reach the server', 'مش قادر أوصل للسيرفر'));
      err.network = true;
      throw err;
    });
  }
  var get = function (u) { return req('GET', u); };
  var post = function (u, b) { return req('POST', u, b); };
  var put = function (u, b) { return req('PUT', u, b); };
  var patch = function (u, b) { return req('PATCH', u, b); };
  var del = function (u) { return req('DELETE', u); };

  /* ---- autosave: one request at a time; unsent answers are kept and resent ---- */
  var unsent = {}, chain = Promise.resolve();
  function flush(id) {
    var data = unsent[id];
    if (!data) return Promise.resolve(true);
    delete unsent[id];
    return patch('/attempts/' + id_(id), data).catch(function (e) {
      if (e.network || e.status >= 500) { unsent[id] = Object.assign(data, unsent[id]); }
      return false;
    });
  }
  function submit(id) {
    var data = unsent[id] || {};
    return post('/attempts/' + id_(id) + '/finish', data).then(function (r) { delete unsent[id]; return r; }, function (e) {
      if (!e.network && !(e.status >= 500)) throw e;
      /* never lose a submission because the connection dropped: keep trying */
      if (window.Core) window.Core.toast(tr('No connection. Keep this page open — submitting again…', 'مفيش اتصال. سيب الصفحة مفتوحة — بنحاول نسلّم تاني…'), 'warning');
      return new Promise(function (r) { setTimeout(r, 4000); }).then(function () { return submit(id); });
    });
  }

  /* used by the doctor's statistics on the results page (the real grade is computed by the server) */
  function normText(s) { return String(s).trim().toLowerCase().replace(/\s+/g, ' '); }
  function gradeQ(q, ans, pts, manual) {
    if (q.type === 'short' && manual !== undefined && manual !== null) {
      var m = Math.min(pts, Math.max(0, manual));
      return { earned: m, status: m >= pts ? 'correct' : m > 0 ? 'partial' : 'wrong' };
    }
    if (ans === undefined || ans === null || ans === '' || (Array.isArray(ans) && !ans.length)) return { earned: 0, status: 'unanswered' };
    if (q.type === 'single' || q.type === 'tf') return ans === q.answer ? { earned: pts, status: 'correct' } : { earned: 0, status: 'wrong' };
    if (q.type === 'multi') {
      var right = ans.filter(function (i) { return q.answer.indexOf(i) > -1; }).length, bad = ans.length - right;
      if (right === q.answer.length && bad === 0) return { earned: pts, status: 'correct' };
      var f = q.partial ? Math.max(0, (right - bad) / q.answer.length) : 0;
      return f > 0 ? { earned: +(pts * f).toFixed(2), status: 'partial' } : { earned: 0, status: 'wrong' };
    }
    var ok = (q.accepted || []).some(function (a) { return normText(a) === normText(ans); });
    return ok ? { earned: pts, status: 'correct' } : { earned: 0, status: 'pending' };
  }

  window.API = {
    util: { gradeQ: gradeQ },

    /* auth */
    login: function (email, password, remember) { return post('/login', { email: email, password: password, remember: remember }); },
    logout: function () { return post('/logout'); },
    me: function () { return get('/me'); },
    changePassword: function (oldPw, newPw) { return post('/change-password', { oldPassword: oldPw, newPassword: newPw }); },

    /* courses */
    courses: function () { return get('/courses'); },
    course: function (id) { return get('/courses/' + id_(id)); },
    enroll: function (courseId, studentIds) { return put('/courses/' + id_(courseId) + '/students', { studentIds: studentIds }); },

    /* exams */
    exams: function () { return get('/exams'); },
    exam: function (id) { return get('/exams/' + id_(id)); },
    checkExamPassword: function (id, pw) { return post('/exams/' + id_(id) + '/check-password', { password: pw }); },
    saveExam: function (e) { return e.id ? put('/exams/' + id_(e.id), e) : post('/exams', e); },
    deleteExam: function (id) { return del('/exams/' + id_(id)); },
    duplicateExam: function (id) { return post('/exams/' + id_(id) + '/duplicate'); },
    setExamStatus: function (id, status) { return patch('/exams/' + id_(id) + '/status', { status: status }); },
    releaseGrades: function (id) { return post('/exams/' + id_(id) + '/release'); },
    cancelExam: function (id) { return post('/exams/' + id_(id) + '/cancel'); },
    republishExam: function (id) { return post('/exams/' + id_(id) + '/republish'); },
    templates: function () { return get('/templates'); },
    saveTemplate: function (name, exam) { return post('/templates', { name: name, exam: exam }); },
    deleteTemplate: function (id) { return del('/templates/' + id_(id)); },

    /* question bank (doctor) */
    questions: function (courseId) { return get('/questions' + (courseId ? '?courseId=' + id_(courseId) : '')); },
    saveQuestion: function (q, opts) {
      var data = Object.assign({}, q, { allowDuplicate: !!(opts && opts.allowDuplicate) });
      return q.id ? put('/questions/' + id_(q.id), data) : post('/questions', data);
    },
    duplicateQuestion: function (id) { return post('/questions/' + id_(id) + '/duplicate'); },
    deleteQuestion: function (id) { return del('/questions/' + id_(id)); },
    restoreQuestion: function (id) { return post('/questions/' + id_(id) + '/restore'); },
    setQuestionReview: function (id, state, note, reviewer) { return put('/questions/' + id_(id) + '/review', { state: state, note: note, reviewer: reviewer }); },
    importQuestions: function (list) { return post('/questions/import', { questions: list }); },

    /* students (doctor) */
    students: function () { return get('/students'); },
    createStudent: function (s) { return post('/students', s); },
    deleteStudent: function (id) { return del('/students/' + id_(id)); },

    /* attempts */
    startAttempt: function (examId, opts) { return post('/exams/' + id_(examId) + '/attempts', opts || {}); },
    getAttempt: function (id) { return get('/attempts/' + id_(id)); },
    saveAttempt: function (id, data) {
      if (String(id).charAt(0) === 'p') return Promise.resolve(false); /* previews are not stored */
      unsent[id] = Object.assign(unsent[id] || {}, JSON.parse(JSON.stringify(data)));
      chain = chain.then(function () { return flush(id); });
      return chain;
    },
    finishAttempt: function (id, previewAtt) {
      if (previewAtt) return post('/exams/' + id_(previewAtt.examId) + '/preview-grade', { qs: previewAtt.qs, answers: previewAtt.answers });
      return chain.then(function () { return submit(id); });
    },
    review: function (id) { return get('/attempts/' + id_(id) + '/review'); },
    examAttempts: function (examId) { return get('/exams/' + id_(examId) + '/attempts'); },
    allAttempts: function () { return get('/attempts'); },
    running: function (examId) { return get('/exams/' + id_(examId) + '/running'); },
    extendAttempt: function (id, minutes) { return post('/attempts/' + id_(id) + '/extend', { minutes: minutes }); },
    forceSubmit: function (id) { return post('/attempts/' + id_(id) + '/force-submit'); },
    reopenAttempt: function (id, reason) { return post('/attempts/' + id_(id) + '/reopen', { reason: reason }); },
    setManual: function (id, qid, points) { return patch('/attempts/' + id_(id) + '/manual', { qid: qid, points: points }); },

    /* notifications */
    notifications: function () { return get('/notifications').catch(function () { return []; }); },
    markNotificationsRead: function (ids) { return post('/notifications/read', { ids: ids }); }
  };
})();
