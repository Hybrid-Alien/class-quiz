"""Create the database, the tables and the demo data.

    python seed.py          (asks before wiping an existing database)
    python seed.py --yes
    python seed.py --if-empty   (only when there are no tables yet)

Demo data lives in seed_data.json (the same data the frontend mock used).
All its dates are shifted so that "open", "upcoming" and "closed" exams
stay that way whenever you run this.
"""
import json
import sys
from datetime import timedelta

import pymysql
from werkzeug.security import generate_password_hash

import config
import db
import store
from app import app


def create_schema():
    name = config.DB["database"]
    conn = db.connect(database=False)
    with conn.cursor() as cur:
        cur.execute("SELECT COUNT(*) AS n FROM information_schema.tables WHERE table_schema = %s", [name])
        if cur.fetchone()["n"] and "--yes" not in sys.argv:
            if input(f"Database '{name}' has data. Delete it and reload the demo data? [y/N] ").lower() != "y":
                sys.exit("Cancelled.")
        cur.execute(f"CREATE DATABASE IF NOT EXISTS `{name}` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci")
        cur.execute(f"USE `{name}`")
        sql = (config.BASE / "schema.sql").read_text(encoding="utf-8")
        sql = "\n".join(line.split("--")[0] for line in sql.splitlines())
        for statement in sql.split(";"):
            if statement.strip():
                cur.execute(statement)
    conn.commit()
    conn.close()


def fill():
    create_schema()
    with app.app_context():
        data = load()
        db.conn().commit()
    print(f"Done: {len(data['users'])} users, {len(data['courses'])} courses, {len(data['questions'])} questions, "
          f"{len(data['exams'])} exams, {len(data['attempts'])} results.")
    print("Login: student@demo.edu / 123456   |   doctor@demo.edu / 123456")


def has_data():
    conn = db.connect(database=False)
    try:
        with conn.cursor() as cur:
            cur.execute(f"SELECT 1 FROM `{config.DB['database']}`.users LIMIT 1")
            return cur.fetchone() is not None
    except pymysql.err.ProgrammingError:  # no table yet
        return False
    finally:
        conn.close()


def fill_if_empty():
    """Safe when several copies of the app start together: only one of them loads."""
    lock = db.connect(database=False)
    try:
        with lock.cursor() as cur:
            cur.execute("SELECT GET_LOCK('class_quiz_seed', 180) AS ok")
            if cur.fetchone()["ok"] != 1:
                sys.exit("Another copy is still loading the data")
        if not has_data():
            sys.argv.append("--yes")
            fill()
    finally:
        lock.close()  # releases the lock


def load():
    data = json.loads((config.BASE / "seed_data.json").read_text(encoding="utf-8"))
    shift = db.now() - db.parse_iso("1970-01-01T00:00:00Z") - timedelta(milliseconds=data["generatedAt"])
    when = lambda s: db.parse_iso(s) + shift

    for u in data["users"]:
        db.insert("users", {"id": u["id"], "role": u["role"], "name": u["name"], "email": u["email"],
                            "password_hash": generate_password_hash(u["password"]), "code": u["code"]})

    for c in data["courses"]:
        for section in c["sections"]:
            for it in section["items"]:
                if it.get("due"):
                    it["due"] = db.iso(when(it["due"]))
        db.insert("courses", {"id": c["id"], "code": c["code"], "title_en": c["title"]["en"],
                              "title_ar": c["title"]["ar"], "icon": c["icon"], "color1": c["color1"],
                              "color2": c["color2"], "doctor_id": c["doctorId"],
                              "sections": db.dumps(c["sections"])})
        for sid in c["students"]:
            db.insert("enrollments", {"course_id": c["id"], "student_id": sid})

    for q in data["questions"]:
        review = q.get("review")
        if review:
            review["at"] = db.iso(when(review["at"]))
        db.insert("questions", {
            "id": q["id"], "course_id": q["courseId"], "type": q["type"], "text": q["text"],
            "code": db.dumps(q["code"]), "options": db.dumps(q["options"]), "answer": db.dumps(q["answer"]),
            "accepted": db.dumps(q["accepted"]), "points": q["points"], "partial_credit": q["partial"],
            "max_selections": q["maxSelections"], "chapter": q["chapter"], "difficulty": q["difficulty"],
            "tags": db.dumps(q["tags"]), "archived": q["archived"], "review": db.dumps(review)})
        for cid in q["courseIds"]:
            db.insert("question_courses", {"question_id": q["id"], "course_id": cid})

    for e in data["exams"]:
        extra = {k: e[k] for k in ("allowlist", "year", "blueprint") if k in e}
        db.insert("exams", {
            "id": e["id"], "course_id": e["courseId"], "type": e["type"], "title": e["title"],
            "status": e["status"], "opens": when(e["opens"]), "closes": when(e["closes"]),
            "duration": e["duration"], "max_attempts": e["attempts"], "pass_mark": e["passMark"],
            "password": e["password"], "shuffle_questions": e["shuffleQuestions"],
            "shuffle_options": e["shuffleOptions"], "allow_back": e["allowBack"], "calculator": e["calculator"],
            "grade_release": e["gradeRelease"], "grades_released": e["gradesReleased"],
            "answer_review": e["answerReview"], "random_count": e["randomCount"],
            "random_points": e["randomPoints"], "note": "", "extra": db.dumps(extra)})
        for pos, q in enumerate(e["questions"]):
            db.insert("exam_questions", {"exam_id": e["id"], "question_id": q["qid"],
                                         "position": pos, "points": q["points"]})

    for a in data["attempts"]:
        started, finished = when(a["startedAt"]), when(a["finishedAt"])
        receipt = {"number": 1, "at": db.iso(finished), "answered": len(a["answers"]), "total": len(a["qs"])}
        db.insert("attempts", {"id": a["id"], "exam_id": a["examId"], "user_id": a["userId"],
                               "status": "finished", "started_at": started, "finished_at": finished,
                               "tab_leaves": a["tabLeaves"], "extra": db.dumps({"receipt": receipt})})
        for pos, q in enumerate(a["qs"]):
            qid = q["qid"]
            db.insert("attempt_questions", {"attempt_id": a["id"], "question_id": qid, "position": pos,
                                            "points": q["points"], "answer": db.dumps(a["answers"].get(qid)),
                                            "manual_points": a["manual"].get(qid)})
        store.grade_attempt(a["id"])  # grades come from the real grading code
    return data


if __name__ == "__main__":
    if "--if-empty" in sys.argv:
        fill_if_empty()
    else:
        fill()
