"""Taking an exam: start, save answers, submit, review, and the doctor's controls."""
import random

from flask import Blueprint, jsonify

import db
import store
from common import ApiError, bad_request, body, current_user, get_exam, login_required, not_allowed, uid
from grading import grade_question, is_empty, valid_answer

bp = Blueprint("attempts", __name__)


def fail(en, ar, status=409):
    return ApiError(status, en, ar)


def get_attempt(attempt_id, lock=False):
    """An attempt the current user owns (student) or teaches (doctor)."""
    a = db.one("SELECT * FROM attempts WHERE id = %s" + (" FOR UPDATE" if lock else ""), [attempt_id])
    me = current_user()
    if not a or (me["role"] == "student" and a["user_id"] != me["id"]):
        raise fail("Attempt not found", "المحاولة غير موجودة", 404)
    return a, get_exam(a["exam_id"])


def user_name(user_id):
    u = db.one("SELECT name FROM users WHERE id = %s", [user_id])
    return u["name"] if u else "—"


def build_paper(exam):
    """Choose the questions and option order for a new attempt."""
    if exam["random_count"] > 0:
        pool = [r["id"] for r in db.query("SELECT id FROM questions WHERE course_id = %s AND NOT archived",
                                          [exam["course_id"]])]
        picked = random.sample(pool, min(exam["random_count"], len(pool)))
        paper = [{"qid": q, "points": db.num(exam["random_points"])} for q in picked]
        info = {"size": len(pool), "drawn": len(picked)}
    else:
        paper, info = store.exam_questions(exam["id"]), None
    if not paper:
        raise fail("This exam has no questions", "الامتحان مفيهوش أسئلة")
    if exam["shuffle_questions"]:
        random.shuffle(paper)
    qs = store.questions_by_id([p["qid"] for p in paper])
    for p in paper:
        q = qs[p["qid"]]
        p["order"] = None
        if exam["shuffle_options"] and q["type"] in ("single", "multi"):
            p["order"] = random.sample(range(len(q["options"])), len(q["options"]))
    return paper, info


def opened(att, exam):
    """The object the attempt page works with. Contains no correct answers."""
    qs = store.questions_by_id([x["qid"] for x in att["qs"]])
    pool = 0
    if exam["random_count"] > 0:
        pool = db.one("SELECT COUNT(*) AS n FROM questions WHERE course_id = %s AND NOT archived",
                      [exam["course_id"]])["n"]
    att["exam"] = {"id": exam["id"], "title": exam["title"], "duration": exam["duration"],
                   "allowBack": bool(exam["allow_back"]), "calculator": bool(exam["calculator"]),
                   "closes": db.iso(exam["closes"]), "courseId": exam["course_id"],
                   "instructions": exam["note"] or "", "poolSize": pool}
    att["questions"] = {qid: store.public_question(q) for qid, q in qs.items()}
    return att


def open_stored(a, exam):
    att = store.attempt_json(a)
    att["remainingMs"] = store.remaining_ms(a, exam)
    if current_user()["role"] == "student":
        att["manual"] = {}
        if not (a["status"] == "finished" and store.release_state(exam, False)[0]):
            att["score"] = att["max"] = att["pending"] = 0
    return opened(att, exam)


@bp.post("/exams/<exam_id>/attempts")
@login_required()
def start(exam_id):
    me = current_user()
    d = body()
    if d.get("preview") and me["role"] == "doctor":
        exam = get_exam(exam_id)
        paper, _ = build_paper(exam)
        att = {"id": uid("p"), "examId": exam_id, "userId": me["id"], "status": "in_progress",
               "startedAt": db.iso(db.now()), "finishedAt": None, "preview": True,
               "qs": [{"qid": p["qid"], "points": p["points"]} for p in paper],
               "optMap": {p["qid"]: p["order"] for p in paper if p["order"]},
               "answers": {}, "flags": [], "manual": {}, "tabLeaves": 0, "cursor": 0, "maxReached": 0,
               "extraMs": 0, "queue": 0, "remainingMs": exam["duration"] * 60000}
        return jsonify(opened(att, exam))

    if me["role"] != "student":
        raise not_allowed()
    # lock the student row so two tabs cannot create two attempts
    db.one("SELECT id FROM users WHERE id = %s FOR UPDATE", [me["id"]])
    exam = get_exam(exam_id)
    allow = db.loads(exam["extra"], {}).get("allowlist")
    if allow and me["id"] not in allow:
        raise fail("Your name is not on the list for this exam", "اسمك مش في قايمة المسموح لهم بالامتحان ده", 403)
    if exam["status"] != "published":
        raise fail("Exam not available", "الامتحان غير متاح")
    mine = db.query("SELECT * FROM attempts WHERE exam_id = %s AND user_id = %s", [exam_id, me["id"]])
    running = next((a for a in mine if a["status"] == "in_progress"), None)
    if running:
        return jsonify(open_stored(running, exam))
    now = db.now()
    if now < exam["opens"]:
        raise fail("This exam is not open yet", "الامتحان لم يفتح بعد")
    if now > exam["closes"]:
        raise fail("This exam is closed", "الامتحان مغلق")
    if len(mine) >= exam["max_attempts"]:
        raise fail("This exam is already submitted", "الامتحان ده اتسلّم خلاص")
    if exam["password"] and exam["password"] != d.get("password"):
        raise fail("Enter the exam password from the exam page", "ادخل كلمة سر الامتحان من صفحة الامتحان", 403)

    paper, info = build_paper(exam)
    aid = uid("a")
    db.insert("attempts", {"id": aid, "exam_id": exam_id, "user_id": me["id"], "started_at": now,
                           "max_score": sum(p["points"] for p in paper), "extra": db.dumps({"pool": info})})
    for pos, p in enumerate(paper):
        db.insert("attempt_questions", {"attempt_id": aid, "question_id": p["qid"], "position": pos,
                                        "points": p["points"], "option_order": db.dumps(p["order"])})
    return jsonify(open_stored(*get_attempt(aid)))


@bp.get("/attempts/<attempt_id>")
@login_required()
def show(attempt_id):
    return jsonify(open_stored(*get_attempt(attempt_id)))


def apply_patch(a, exam, patch):
    """Store answers sent by the student. Returns False if the attempt no longer accepts them."""
    if a["status"] != "in_progress" or (db.now() - store.deadline(a, exam)).total_seconds() > 2:
        return False
    rows = {r["question_id"]: r for r in store.attempt_rows(a["id"])}
    qs = store.questions_by_id(list(rows))
    answers, flags = patch.get("answers"), patch.get("flags")
    if isinstance(answers, dict):
        for qid, value in answers.items():
            q = qs.get(qid)
            if not q or not valid_answer(q["type"], len(q["options"]), value):
                raise bad_request()
            if q["type"] == "multi" and q["max"] and value and len(value) > q["max"]:
                raise bad_request("Too many choices", "اختيارات أكتر من المسموح")
            db.execute("UPDATE attempt_questions SET answer = %s WHERE attempt_id = %s AND question_id = %s",
                       [None if is_empty(value) else db.dumps(value), a["id"], qid])
    if isinstance(flags, list):
        for qid in rows:
            db.execute("UPDATE attempt_questions SET flagged = %s WHERE attempt_id = %s AND question_id = %s",
                       [qid in flags, a["id"], qid])
    changes = {}
    for key, column in (("tabLeaves", "tab_leaves"), ("cursor", "cursor_pos"), ("maxReached", "max_reached")):
        if type(patch.get(key)) is int and 0 <= patch[key] < 100000:
            # the leave counter and furthest question only move forward
            changes[column] = patch[key] if key == "cursor" else max(patch[key], a[column])
    if changes:
        db.update("attempts", a["id"], changes)
    return True


@bp.patch("/attempts/<attempt_id>")
@login_required("student")
def save(attempt_id):
    a, exam = get_attempt(attempt_id, lock=True)
    return jsonify(apply_patch(a, exam, body()))


@bp.post("/attempts/<attempt_id>/finish")
@login_required("student")
def finish(attempt_id):
    a, exam = get_attempt(attempt_id, lock=True)
    if a["status"] == "in_progress":
        apply_patch(a, exam, body())  # last answers travel with the submit
        a, exam = get_attempt(attempt_id, lock=True)
        result = store.finish_attempt(a, exam)
    else:
        result = {"id": a["id"], "score": db.num(a["score"]), "max": db.num(a["max_score"]), "pending": a["pending"]}
    if not store.release_state(exam, False)[0]:
        result = {"id": a["id"], "score": None, "max": None, "pending": None}
    return jsonify(result)


@bp.post("/exams/<exam_id>/preview-grade")
@login_required("doctor")
def preview_grade(exam_id):
    """Grade a preview without saving anything."""
    get_exam(exam_id)
    d = body()
    try:
        paper = [(str(x["qid"]), float(x["points"])) for x in d["qs"]]
        answers = dict(d.get("answers") or {})
        qs = store.questions_by_id([q for q, _ in paper])
        score = sum(grade_question(qs[q], answers.get(q), p)[0] for q, p in paper)
    except (KeyError, TypeError, ValueError):
        raise bad_request()
    return jsonify({"id": "preview", "score": db.num(round(score, 2)),
                    "max": db.num(sum(p for _, p in paper)), "pending": 0})


@bp.get("/attempts/<attempt_id>/review")
@login_required()
def review(attempt_id):
    a, exam = get_attempt(attempt_id)
    me = current_user()
    doctor = me["role"] == "doctor"
    if not doctor and a["status"] != "finished":
        raise fail("Submit the exam first", "سلّم الامتحان الأول", 403)
    can_score, can_answers = store.release_state(exam, doctor)
    log = []
    if doctor:
        for r in db.query("SELECT * FROM grade_log WHERE attempt_id = %s ORDER BY id", [attempt_id]):
            entry = {"qid": r["question_id"], "to": db.num(r["new_points"]), "by": r["changed_by"],
                     "at": db.iso(r["changed_at"])}
            if r["old_points"] is not None:
                entry["from"] = db.num(r["old_points"])
            log.append(entry)
    res = {
        "attempt": {"id": a["id"], "examId": a["exam_id"], "userId": a["user_id"],
                    "userName": user_name(a["user_id"]), "startedAt": db.iso(a["started_at"]),
                    "finishedAt": db.iso(a["finished_at"]), "status": a["status"], "log": log,
                    "number": store.attempt_number(a), "tabLeaves": a["tab_leaves"]},
        "exam": {"id": exam["id"], "title": exam["title"], "courseId": exam["course_id"],
                 "passMark": db.num(exam["pass_mark"]), "type": exam["type"], "closes": db.iso(exam["closes"]),
                 "gradeRelease": exam["grade_release"]},
        "receipt": db.loads(a["extra"], {}).get("receipt"),
        "canScore": can_score, "canAnswers": can_answers,
        "pending": a["pending"] if can_score else 0, "items": [],
    }
    if can_score:
        res["score"], res["max"] = db.num(a["score"]), db.num(a["max_score"])
    if can_answers:
        rows = store.attempt_rows(attempt_id)
        qs = store.questions_by_id([r["question_id"] for r in rows])
        for r in rows:
            item = qs[r["question_id"]]
            item.update(points=db.num(r["points"]), userAnswer=db.loads(r["answer"]),
                        earned=db.num(r["earned"]) or 0, status=r["result"] or "unanswered",
                        order=db.loads(r["option_order"]), manual=db.num(r["manual_points"]))
            if item["manual"] is None:
                del item["manual"]
            if not doctor:
                item.pop("review", None)
            res["items"].append(item)
    return jsonify(res)


def finished_for_user(exam, rows):
    """Attempt list; hides marks from students until the doctor's release rule allows."""
    me = current_user()
    out = []
    for a in rows:
        x = store.attempt_json(a)
        x["userName"], x["number"] = user_name(a["user_id"]), store.attempt_number(a)
        if me["role"] == "student" and not store.release_state(exam, False)[0]:
            x.update(score=None, max=None, pending=None, manual={})
        out.append(x)
    return out


@bp.get("/exams/<exam_id>/attempts")
@login_required()
def exam_attempts(exam_id):
    exam = get_exam(exam_id)
    me = current_user()
    sql, args = "SELECT * FROM attempts WHERE exam_id = %s AND status = 'finished'", [exam_id]
    if me["role"] == "student":
        sql, args = sql + " AND user_id = %s", args + [me["id"]]
    return jsonify(finished_for_user(exam, db.query(sql + " ORDER BY started_at", args)))


@bp.get("/attempts")
@login_required("doctor")
def all_attempts():
    rows = db.query("""SELECT a.* FROM attempts a JOIN exams e ON e.id = a.exam_id
                       JOIN courses c ON c.id = e.course_id
                       WHERE c.doctor_id = %s AND a.status = 'finished'""", [current_user()["id"]])
    return jsonify([store.attempt_json(a) for a in rows])


@bp.get("/exams/<exam_id>/running")
@login_required("doctor")
def running(exam_id):
    exam = get_exam(exam_id)
    out = []
    for a in db.query("SELECT * FROM attempts WHERE exam_id = %s AND status = 'in_progress'", [exam_id]):
        rows = store.attempt_rows(a["id"])
        out.append({"id": a["id"], "userName": user_name(a["user_id"]), "number": store.attempt_number(a),
                    "startedAt": db.iso(a["started_at"]), "remainingMs": store.remaining_ms(a, exam),
                    "answered": store.answered_count(rows), "total": len(rows), "extraMs": a["extra_ms"],
                    "queue": 0, "syncedAt": None})
    return jsonify(out)


@bp.post("/attempts/<attempt_id>/extend")
@login_required("doctor")
def extend(attempt_id):
    a, exam = get_attempt(attempt_id, lock=True)
    minutes = body().get("minutes")
    if type(minutes) is not int or not 0 < minutes <= 600:
        raise bad_request()
    if a["status"] != "in_progress":
        raise fail("This attempt is not running", "المحاولة دي مش شغالة")
    before = store.deadline(a, exam)
    a["extra_ms"] += minutes * 60000
    after = store.deadline(a, exam)
    db.update("attempts", attempt_id, {"extra_ms": a["extra_ms"]})
    uncapped = (a["reopened_at"] or a["started_at"]).timestamp() + exam["duration"] * 60 + a["extra_ms"] / 1000
    return jsonify({"extraMs": a["extra_ms"], "gainedMs": max(0, int((after - before).total_seconds() * 1000)),
                    "cappedBy": after.timestamp() < uncapped})


@bp.post("/attempts/<attempt_id>/force-submit")
@login_required("doctor")
def force_submit(attempt_id):
    a, exam = get_attempt(attempt_id, lock=True)
    if a["status"] == "in_progress":
        store.finish_attempt(a, exam, closed_by=current_user()["name"])
    return jsonify(True)


@bp.post("/attempts/<attempt_id>/reopen")
@login_required("doctor")
def reopen(attempt_id):
    a, _ = get_attempt(attempt_id, lock=True)
    extra = db.loads(a["extra"], {})
    extra.setdefault("reopen", []).append({"by": current_user()["name"], "at": db.iso(db.now()),
                                           "reason": str(body().get("reason") or "")})
    extra.pop("receipt", None)
    db.update("attempts", attempt_id, {"status": "in_progress", "finished_at": None, "reopened_at": db.now(),
                                       "extra_ms": 0, "extra": db.dumps(extra)})
    return jsonify(True)


@bp.patch("/attempts/<attempt_id>/manual")
@login_required("doctor")
def manual_grade(attempt_id):
    get_attempt(attempt_id, lock=True)
    d = body()
    r = db.one("SELECT * FROM attempt_questions WHERE attempt_id = %s AND question_id = %s",
               [attempt_id, d.get("qid")])
    points = d.get("points")
    if not r or type(points) not in (int, float) or not 0 <= points <= float(r["points"]):
        raise bad_request()
    q = store.questions_by_id([r["question_id"]])[r["question_id"]]
    if q["type"] != "short":
        raise bad_request("Only short answers are graded manually", "التصحيح اليدوي للإجابة القصيرة بس")
    db.insert("grade_log", {"attempt_id": attempt_id, "question_id": r["question_id"],
                            "old_points": r["manual_points"], "new_points": points,
                            "changed_by": current_user()["name"], "changed_at": db.now()})
    db.execute("UPDATE attempt_questions SET manual_points = %s WHERE attempt_id = %s AND question_id = %s",
               [points, attempt_id, r["question_id"]])
    store.grade_attempt(attempt_id)
    return jsonify(True)
