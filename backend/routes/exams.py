from flask import Blueprint, jsonify

import db
import store
from common import (ApiError, bad_request, body, current_user, get_course, get_exam,
                    login_required, my_course_ids, uid)

bp = Blueprint("exams", __name__)

EXTRA_KEYS = ("allowlist", "year", "blueprint", "collaborators", "edits")


@bp.get("/exams")
@login_required()
def exams():
    me = current_user()
    ids = my_course_ids(me)
    if not ids:
        return jsonify([])
    rows = db.query(f"SELECT * FROM exams WHERE course_id IN ({db.marks(ids)}) ORDER BY opens", ids)
    out = []
    for e in rows:
        if me["role"] == "student" and e["status"] == "draft":
            continue
        x = store.exam_json(e, with_questions=me["role"] == "doctor")
        x["courseTitle"] = store.course_title(e["course_id"])
        if me["role"] == "doctor":
            n = db.one("SELECT COUNT(*) AS n, COALESCE(SUM(pending > 0), 0) AS p FROM attempts "
                       "WHERE exam_id = %s AND status = 'finished'", [e["id"]])
            x["_count"], x["_pending"] = n["n"], int(n["p"])
        else:
            x["hasPassword"] = bool(x.pop("password"))
            for private in ("allowlist", "blueprint", "collaborators", "edits"):
                x.pop(private, None)
            x["_attempts"] = []
            for a in db.query("SELECT * FROM attempts WHERE exam_id = %s AND user_id = %s ORDER BY started_at",
                              [e["id"], me["id"]]):
                qrows = store.attempt_rows(a["id"])
                x["_attempts"].append({
                    "id": a["id"], "status": a["status"], "startedAt": db.iso(a["started_at"]),
                    "finishedAt": db.iso(a["finished_at"]), "answered": store.answered_count(qrows),
                    "total": len(qrows), "remainingMs": store.remaining_ms(a, e),
                    "queue": 0, "extraMs": a["extra_ms"]})
        out.append(x)
    return jsonify(out)


@bp.get("/exams/<exam_id>")
@login_required()
def exam(exam_id):
    e = get_exam(exam_id)
    me = current_user()
    x = store.exam_json(e, with_questions=me["role"] == "doctor")
    x["courseTitle"] = store.course_title(e["course_id"])
    if me["role"] == "student":
        x["hasPassword"] = bool(x.pop("password"))
        for private in ("allowlist", "blueprint", "collaborators", "edits"):
            x.pop(private, None)
        pool = db.one("SELECT COUNT(*) AS n FROM questions WHERE course_id = %s AND NOT archived",
                      [e["course_id"]])["n"]
        if e["random_count"] > 0:
            x["totalPoints"] = db.num(e["random_count"] * e["random_points"])
            x["questionCount"], x["poolSize"] = e["random_count"], pool
        else:
            qs = store.exam_questions(exam_id)
            x["totalPoints"] = db.num(sum(q["points"] for q in qs))
            x["questionCount"], x["poolSize"] = len(qs), 0
    return jsonify(x)


@bp.post("/exams/<exam_id>/check-password")
@login_required()
def check_password(exam_id):
    e = get_exam(exam_id)
    return jsonify(not e["password"] or e["password"] == str(body().get("password", "")))


def exam_row(d):
    """Validate the editor's object and turn it into table columns."""
    try:
        row = {
            "course_id": str(d["courseId"]), "type": str(d.get("type") or "quiz")[:20],
            "title": str(d["title"]).strip()[:200], "status": d.get("status") or "draft",
            "opens": db.parse_iso(d["opens"]), "closes": db.parse_iso(d["closes"]),
            "duration": int(d["duration"]), "max_attempts": max(1, int(d.get("attempts") or 1)),
            "pass_mark": float(d.get("passMark") or 0), "password": str(d.get("password") or "")[:100],
            "shuffle_questions": bool(d.get("shuffleQuestions")), "shuffle_options": bool(d.get("shuffleOptions")),
            "allow_back": bool(d.get("allowBack", True)), "calculator": bool(d.get("calculator")),
            "grade_release": d.get("gradeRelease") or "immediately",
            "grades_released": bool(d.get("gradesReleased")),
            "answer_review": d.get("answerReview") or "immediately",
            "random_count": max(0, int(d.get("randomCount") or 0)),
            "random_points": float(d.get("randomPoints") or 1),
            "note": str(d.get("note") or ""),
            "extra": db.dumps({k: d[k] for k in EXTRA_KEYS if k in d}),
        }
        questions = [(str(q["qid"]), float(q["points"])) for q in d.get("questions") or []]
    except (KeyError, TypeError, ValueError):
        raise bad_request()
    if (not row["title"] or row["duration"] < 1 or row["closes"] <= row["opens"]
            or not 0 <= row["pass_mark"] <= 100 or any(p < 0 for _, p in questions)
            or row["status"] not in ("draft", "published", "closed", "cancelled")
            or row["grade_release"] not in ("immediately", "after_close", "manual")
            or row["answer_review"] not in ("immediately", "after_close", "never")):
        raise bad_request()
    return row, questions


def check_questions_in_course(ids, course_id):
    if not ids:
        return
    found = db.one(f"SELECT COUNT(*) AS n FROM question_courses WHERE course_id = %s "
                   f"AND question_id IN ({db.marks(ids)})", [course_id, *ids])["n"]
    if found != len(set(ids)) or len(set(ids)) != len(ids):
        raise bad_request("A question does not belong to this course", "في سؤال مش تبع المادة دي")


def store_exam(exam_id, row, questions, is_new):
    if is_new:
        db.insert("exams", {"id": exam_id, **row})
    else:
        db.update("exams", exam_id, row)
    db.execute("DELETE FROM exam_questions WHERE exam_id = %s", [exam_id])
    for pos, (qid, points) in enumerate(questions):
        db.insert("exam_questions", {"exam_id": exam_id, "question_id": qid, "position": pos, "points": points})


@bp.post("/exams")
@bp.put("/exams/<exam_id>")
@login_required("doctor")
def save_exam(exam_id=None):
    row, questions = exam_row(body())
    get_course(row["course_id"])
    check_questions_in_course([q for q, _ in questions], row["course_id"])
    is_new = exam_id is None
    if is_new:
        exam_id = uid("e")
    else:
        get_exam(exam_id, lock=True)
    store_exam(exam_id, row, questions, is_new)
    return jsonify(store.exam_json(get_exam(exam_id)))


@bp.delete("/exams/<exam_id>")
@login_required("doctor")
def delete_exam(exam_id):
    get_exam(exam_id)
    db.execute("DELETE FROM exams WHERE id = %s", [exam_id])  # attempts cascade
    return jsonify(True)


@bp.post("/exams/<exam_id>/duplicate")
@login_required("doctor")
def duplicate_exam(exam_id):
    e = get_exam(exam_id)
    new_id = uid("e")
    row = {k: v for k, v in e.items() if k != "id"}
    row.update(title=(e["title"] + " (copy)")[:200], status="draft", grades_released=False)
    questions = [(q["qid"], q["points"]) for q in store.exam_questions(exam_id)]
    store_exam(new_id, row, questions, True)
    return jsonify(store.exam_json(get_exam(new_id)))


@bp.patch("/exams/<exam_id>/status")
@login_required("doctor")
def set_status(exam_id):
    get_exam(exam_id)
    status = body().get("status")
    if status not in ("draft", "published", "closed", "cancelled"):
        raise bad_request()
    db.update("exams", exam_id, {"status": status})
    return jsonify(True)


@bp.post("/exams/<exam_id>/<any(cancel, republish):action>")
@login_required("doctor")
def cancel_or_republish(exam_id, action):
    get_exam(exam_id)
    db.update("exams", exam_id, {"status": "cancelled" if action == "cancel" else "published"})
    db.insert("notices", {"exam_id": exam_id, "kind": action, "at": db.now()})
    return jsonify(True)


@bp.post("/exams/<exam_id>/release")
@login_required("doctor")
def release_grades(exam_id):
    get_exam(exam_id)
    db.update("exams", exam_id, {"grades_released": True})
    return jsonify(True)


# ------------------------------------------------------------------ templates
TEMPLATE_KEYS = ("courseId", "type", "duration", "passMark", "allowBack", "calculator", "shuffleQuestions",
                 "shuffleOptions", "randomCount", "randomPoints", "gradeRelease", "answerReview")


@bp.get("/templates")
@login_required("doctor")
def templates():
    rows = db.query("SELECT data FROM templates WHERE doctor_id = %s", [current_user()["id"]])
    return jsonify([db.loads(r["data"]) for r in rows])


@bp.post("/templates")
@login_required("doctor")
def save_template():
    d = body()
    name, src = str(d.get("name") or "").strip(), d.get("exam")
    if not name or not isinstance(src, dict):
        raise bad_request()
    t = {"id": uid("t"), "name": name, "at": db.iso(db.now()), **{k: src.get(k) for k in TEMPLATE_KEYS}}
    db.insert("templates", {"id": t["id"], "doctor_id": current_user()["id"], "data": db.dumps(t)})
    return jsonify(t)


@bp.delete("/templates/<template_id>")
@login_required("doctor")
def delete_template(template_id):
    if not db.execute("DELETE FROM templates WHERE id = %s AND doctor_id = %s", [template_id, current_user()["id"]]):
        raise ApiError(404, "Template not found", "القالب غير موجود")
    return jsonify(True)
