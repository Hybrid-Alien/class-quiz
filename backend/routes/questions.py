from flask import Blueprint, jsonify, request

import db
import store
from common import ApiError, bad_request, body, current_user, login_required, my_course_ids, not_allowed, uid
from grading import norm_text

bp = Blueprint("questions", __name__)


def get_question(qid):
    """A question linked to at least one of the doctor's courses."""
    r = db.one("SELECT * FROM questions WHERE id = %s", [qid])
    mine = set(my_course_ids(current_user()))
    if not r or not mine & set(course_links(qid)):
        raise ApiError(404, "Question not found", "السؤال غير موجود")
    return r


def course_links(qid):
    primary = db.one("SELECT course_id FROM questions WHERE id = %s", [qid])
    rows = db.query("SELECT course_id FROM question_courses WHERE question_id = %s ORDER BY course_id", [qid])
    ids = [r["course_id"] for r in rows]
    if primary and primary["course_id"] in ids:
        ids.remove(primary["course_id"])
        ids.insert(0, primary["course_id"])
    return ids


def question_row(d):
    """Validate the editor's object -> (columns, course ids)."""
    try:
        q_type, text = d["type"], str(d["text"]).strip()
        course_id = str(d["courseId"])
        options = [str(o) for o in d.get("options") or []]
        accepted = [str(a) for a in d.get("accepted") or []]
        answer, points = d.get("answer"), float(d.get("points") or 0)
        course_ids = list(dict.fromkeys([course_id, *map(str, d.get("courseIds") or [])]))
        max_sel = max(0, int(d.get("maxSelections") or 0))
    except (KeyError, TypeError, ValueError):
        raise bad_request()
    index = lambda i: type(i) is int and 0 <= i < len(options)
    ok = bool(text) and 0 < points <= 1000 and q_type in ("single", "multi", "tf", "short")
    if q_type == "single":
        ok = ok and len(options) >= 2 and index(answer)
    elif q_type == "multi":
        ok = ok and len(options) >= 2 and isinstance(answer, list) and answer and all(map(index, answer))
    elif q_type == "tf":
        ok, options = ok and isinstance(answer, bool), []
    elif q_type == "short":
        ok, options, answer = ok and bool(accepted), [], None
    if not ok:
        raise bad_request("Check the question text, options and correct answer",
                          "راجع نص السؤال والاختيارات والإجابة الصحيحة")
    if not set(course_ids) <= set(my_course_ids(current_user())):
        raise not_allowed()
    row = {
        "course_id": course_id, "type": q_type, "text": text, "code": db.dumps(d.get("code") or None),
        "options": db.dumps(options), "answer": db.dumps(answer), "accepted": db.dumps(accepted),
        "points": points, "partial_credit": bool(d.get("partial")), "max_selections": max_sel,
        "chapter": str(d.get("chapter") or "")[:150], "difficulty": str(d.get("difficulty") or "medium")[:10],
        "tags": db.dumps(d.get("tags") or []),
    }
    return row, course_ids


def link_courses(qid, course_ids):
    db.execute("DELETE FROM question_courses WHERE question_id = %s", [qid])
    for cid in course_ids:
        db.insert("question_courses", {"question_id": qid, "course_id": cid})


def create(row, course_ids, created_from=None):
    qid = uid("q")
    db.insert("questions", {"id": qid, **row, "created_from": created_from})
    link_courses(qid, course_ids)
    return qid


def one_json(qid):
    return store.question_json(db.one("SELECT * FROM questions WHERE id = %s", [qid]), course_links(qid))


@bp.get("/questions")
@login_required("doctor")
def questions():
    mine = my_course_ids(current_user())
    wanted = request.args.get("courseId")
    ids = [c for c in mine if not wanted or c == wanted]
    if not ids:
        return jsonify([])
    rows = db.query(f"SELECT * FROM questions WHERE id IN (SELECT question_id FROM question_courses "
                    f"WHERE course_id IN ({db.marks(ids)})) ORDER BY course_id, LENGTH(id), id", ids)
    # answer statistics, straight from the stored results
    stats = {s["question_id"]: s for s in db.query("""
        SELECT aq.question_id, SUM(aq.result NOT IN ('pending','unanswered')) AS n, SUM(aq.result = 'correct') AS ok
        FROM attempt_questions aq JOIN attempts a ON a.id = aq.attempt_id
        WHERE a.status = 'finished' GROUP BY aq.question_id""")}
    out = []
    for r in rows:
        x = store.question_json(r, course_links(r["id"]))
        used = db.query("SELECT e.title, e.opens FROM exams e JOIN exam_questions q ON q.exam_id = e.id "
                        "WHERE q.question_id = %s ORDER BY e.opens", [r["id"]])
        st = stats.get(r["id"])
        n = int(st["n"] or 0) if st else 0
        x["usedIn"] = len(used)
        x["usedTitles"] = [u["title"] for u in used[:3]]
        x["lastUsed"] = db.iso(used[-1]["opens"]) if used else None
        x["answers"] = n
        x["pctCorrect"] = int(int(st["ok"]) / n * 100 + 0.5) if n else None
        out.append(x)
    return jsonify(out)


@bp.post("/questions")
@bp.put("/questions/<qid>")
@login_required("doctor")
def save_question(qid=None):
    d = body()
    row, course_ids = question_row(d)
    if qid:
        get_question(qid)
    if not d.get("allowDuplicate"):
        for other in db.query("SELECT id, text FROM questions WHERE course_id = %s", [row["course_id"]]):
            if other["id"] != qid and norm_text(other["text"]) == norm_text(row["text"]):
                return jsonify({"ok": False, "twin": other["id"],
                                "message": "This question already exists in the bank"})
    if qid:
        db.update("questions", qid, row)
        link_courses(qid, course_ids)
    else:
        qid = create(row, course_ids)
    return jsonify(one_json(qid))


@bp.post("/questions/import")
@login_required("doctor")
def import_questions():
    items = body().get("questions")
    if not isinstance(items, list) or len(items) > 1000:
        raise bad_request()
    for d in items:  # one transaction: a bad row cancels the whole import
        create(*question_row(d if isinstance(d, dict) else {}))
    return jsonify(len(items))


@bp.post("/questions/<qid>/duplicate")
@login_required("doctor")
def duplicate_question(qid):
    r = get_question(qid)
    row = {k: v for k, v in r.items() if k not in ("id", "created_from", "review")}
    row["archived"] = False
    return jsonify(one_json(create(row, course_links(qid), created_from=qid)))


@bp.delete("/questions/<qid>")
@login_required("doctor")
def delete_question(qid):
    get_question(qid)
    used = db.query("SELECT e.title FROM exams e JOIN exam_questions q ON q.exam_id = e.id "
                    "WHERE q.question_id = %s", [qid])
    answered = db.one("SELECT 1 AS x FROM attempt_questions WHERE question_id = %s LIMIT 1", [qid])
    if used or answered:  # keep history intact
        db.update("questions", qid, {"archived": True})
        return jsonify({"archived": True, "exams": [u["title"] for u in used]})
    db.execute("DELETE FROM questions WHERE id = %s", [qid])
    return jsonify({"archived": False})


@bp.post("/questions/<qid>/restore")
@login_required("doctor")
def restore_question(qid):
    get_question(qid)
    db.update("questions", qid, {"archived": False})
    return jsonify(True)


@bp.put("/questions/<qid>/review")
@login_required("doctor")
def review_question(qid):
    get_question(qid)
    d = body()
    review = None
    if d.get("state"):
        review = {"state": str(d["state"]), "note": str(d.get("note") or ""),
                  "by": str(d.get("reviewer") or current_user()["name"]), "at": db.iso(db.now())}
    db.update("questions", qid, {"review": db.dumps(review)})
    return jsonify(review)
