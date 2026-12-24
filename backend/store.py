"""Loading rows from MySQL, shaping them like the frontend expects,
and the attempt life-cycle (deadline, grading, auto-submit)."""
from datetime import timedelta

import db
from grading import grade_question, is_empty


# ------------------------------------------------------------------ questions
def question_json(r, course_ids=None):
    return {
        "id": r["id"], "courseId": r["course_id"], "type": r["type"], "text": r["text"],
        "code": db.loads(r["code"]), "options": db.loads(r["options"], []),
        "answer": db.loads(r["answer"]), "accepted": db.loads(r["accepted"], []),
        "points": db.num(r["points"]), "partial": bool(r["partial_credit"]),
        "maxSelections": r["max_selections"], "max": r["max_selections"],
        "chapter": r["chapter"], "difficulty": r["difficulty"], "tags": db.loads(r["tags"], []),
        "archived": bool(r["archived"]), "review": db.loads(r["review"]),
        "createdFrom": r["created_from"], "courseIds": course_ids or [r["course_id"]],
    }


def public_question(q):
    """What a student may see during an exam: never the answer."""
    return {k: q[k] for k in ("id", "type", "text", "code", "options", "max")}


def questions_by_id(ids):
    if not ids:
        return {}
    rows = db.query(f"SELECT * FROM questions WHERE id IN ({db.marks(ids)})", list(ids))
    return {r["id"]: question_json(r) for r in rows}


# ---------------------------------------------------------------------- exams
def exam_questions(exam_id):
    rows = db.query("SELECT question_id, points FROM exam_questions WHERE exam_id = %s ORDER BY position", [exam_id])
    return [{"qid": r["question_id"], "points": db.num(r["points"])} for r in rows]


def exam_json(e, with_questions=True):
    x = dict(db.loads(e["extra"], {}))
    x.update({
        "id": e["id"], "courseId": e["course_id"], "type": e["type"], "title": e["title"], "status": e["status"],
        "opens": db.iso(e["opens"]), "closes": db.iso(e["closes"]), "duration": e["duration"],
        "attempts": e["max_attempts"], "passMark": db.num(e["pass_mark"]), "password": e["password"],
        "shuffleQuestions": bool(e["shuffle_questions"]), "shuffleOptions": bool(e["shuffle_options"]),
        "allowBack": bool(e["allow_back"]), "calculator": bool(e["calculator"]),
        "gradeRelease": e["grade_release"], "gradesReleased": bool(e["grades_released"]),
        "answerReview": e["answer_review"], "randomCount": e["random_count"],
        "randomPoints": db.num(e["random_points"]), "note": e["note"] or "",
    })
    x.setdefault("allowlist", [])
    if with_questions:
        x["questions"] = exam_questions(e["id"])
    return x


def course_title(course_id):
    c = db.one("SELECT title_en, title_ar FROM courses WHERE id = %s", [course_id])
    return {"en": c["title_en"], "ar": c["title_ar"]}


def release_state(exam, doctor):
    """(may see the score, may see the answers)"""
    closed = db.now() > exam["closes"]
    score = (doctor or exam["grade_release"] == "immediately"
             or (exam["grade_release"] == "after_close" and closed)
             or (exam["grade_release"] == "manual" and bool(exam["grades_released"])))
    # answers give the score away, so they never open before the grades do
    answers = doctor or (score and (exam["answer_review"] == "immediately"
                                    or (exam["answer_review"] == "after_close" and closed)))
    return score, answers


# ------------------------------------------------------------------- attempts
def deadline(attempt, exam):
    length = timedelta(minutes=exam["duration"], milliseconds=attempt["extra_ms"])
    if attempt["reopened_at"]:  # a reopened attempt runs on its own fresh clock
        return attempt["reopened_at"] + length
    return min(attempt["started_at"] + length, exam["closes"])


def remaining_ms(attempt, exam):
    return max(0, int((deadline(attempt, exam) - db.now()).total_seconds() * 1000))


def attempt_rows(attempt_id):
    return db.query("SELECT * FROM attempt_questions WHERE attempt_id = %s ORDER BY position", [attempt_id])


def attempt_number(a):
    return db.one("SELECT COUNT(*) AS n FROM attempts WHERE exam_id = %s AND user_id = %s AND started_at <= %s",
                  [a["exam_id"], a["user_id"], a["started_at"]])["n"]


def answered_count(rows):
    return sum(1 for r in rows if not is_empty(db.loads(r["answer"])))


def attempt_json(a, rows=None):
    rows = attempt_rows(a["id"]) if rows is None else rows
    answers, manual, opt_map = {}, {}, {}
    for r in rows:
        qid = r["question_id"]
        if r["answer"] is not None:
            answers[qid] = db.loads(r["answer"])
        if r["manual_points"] is not None:
            manual[qid] = db.num(r["manual_points"])
        if r["option_order"] is not None:
            opt_map[qid] = db.loads(r["option_order"])
    extra = db.loads(a["extra"], {})
    return {
        "id": a["id"], "examId": a["exam_id"], "userId": a["user_id"], "status": a["status"],
        "startedAt": db.iso(a["started_at"]), "finishedAt": db.iso(a["finished_at"]),
        "qs": [{"qid": r["question_id"], "points": db.num(r["points"])} for r in rows],
        "optMap": opt_map, "answers": answers, "manual": manual,
        "flags": [r["question_id"] for r in rows if r["flagged"]],
        "tabLeaves": a["tab_leaves"], "cursor": a["cursor_pos"], "maxReached": a["max_reached"],
        "score": db.num(a["score"]), "max": db.num(a["max_score"]), "pending": a["pending"],
        "extraMs": a["extra_ms"], "receipt": extra.get("receipt"), "reopen": extra.get("reopen", []),
        "pool": extra.get("pool"), "queue": 0, "preview": False,
    }


def grade_attempt(attempt_id):
    """Grade every question of an attempt and store the result."""
    rows = attempt_rows(attempt_id)
    qs = questions_by_id([r["question_id"] for r in rows])
    score = total = pending = 0
    for r in rows:
        points = float(r["points"])
        manual = None if r["manual_points"] is None else float(r["manual_points"])
        earned, status = grade_question(qs[r["question_id"]], db.loads(r["answer"]), points, manual)
        db.execute("UPDATE attempt_questions SET earned = %s, result = %s WHERE attempt_id = %s AND question_id = %s",
                   [earned, status, attempt_id, r["question_id"]])
        score += earned
        total += points
        pending += status == "pending"
    db.execute("UPDATE attempts SET score = %s, max_score = %s, pending = %s WHERE id = %s",
               [round(score, 2), round(total, 2), pending, attempt_id])
    return {"id": attempt_id, "score": db.num(round(score, 2)), "max": db.num(round(total, 2)), "pending": pending}


def finish_attempt(a, exam, closed_by=None):
    """Submit an in-progress attempt (the caller holds the row lock)."""
    finished = min(db.now(), deadline(a, exam))
    rows = attempt_rows(a["id"])
    extra = db.loads(a["extra"], {})
    if not extra.get("receipt"):
        extra["receipt"] = {"number": attempt_number(a), "at": db.iso(finished),
                            "answered": answered_count(rows), "total": len(rows)}
    if closed_by:
        extra["closedBy"] = closed_by
    db.update("attempts", a["id"], {"status": "finished", "finished_at": finished, "extra": db.dumps(extra)})
    return grade_attempt(a["id"])


def sweep():
    """Auto-submit every attempt whose time is over."""
    over = db.query("""
        SELECT a.id FROM attempts a JOIN exams e ON e.id = a.exam_id
        WHERE a.status = 'in_progress' AND UTC_TIMESTAMP(3) >= IF(
          a.reopened_at IS NULL,
          LEAST(a.started_at + INTERVAL (e.duration * 60000000 + a.extra_ms * 1000) MICROSECOND, e.closes),
          a.reopened_at + INTERVAL (e.duration * 60000000 + a.extra_ms * 1000) MICROSECOND)""")
    for row in over:
        a = db.one("SELECT * FROM attempts WHERE id = %s FOR UPDATE", [row["id"]])
        if a and a["status"] == "in_progress":
            exam = db.one("SELECT * FROM exams WHERE id = %s", [a["exam_id"]])
            if db.now() >= deadline(a, exam):
                finish_attempt(a, exam)
    if over:
        db.conn().commit()
