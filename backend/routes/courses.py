from flask import Blueprint, jsonify

import db
from common import bad_request, body, current_user, get_course, login_required, my_course_ids

bp = Blueprint("courses", __name__)


def course_json(c, me):
    status = "" if me["role"] == "doctor" else " AND status <> 'draft'"
    students = [r["student_id"] for r in
                db.query("SELECT student_id FROM enrollments WHERE course_id = %s ORDER BY student_id", [c["id"]])]
    return {
        "id": c["id"], "code": c["code"], "title": {"en": c["title_en"], "ar": c["title_ar"]},
        "icon": c["icon"], "color1": c["color1"], "color2": c["color2"], "doctorId": c["doctor_id"],
        "sections": db.loads(c["sections"], []),
        "students": students if me["role"] == "doctor" else [me["id"]],
        "doctorName": db.one("SELECT name FROM users WHERE id = %s", [c["doctor_id"]])["name"],
        "studentCount": len(students),
        "examCount": db.one("SELECT COUNT(*) AS n FROM exams WHERE course_id = %s" + status, [c["id"]])["n"],
    }


@bp.get("/courses")
@login_required()
def courses():
    me = current_user()
    ids = my_course_ids(me)
    rows = db.query(f"SELECT * FROM courses WHERE id IN ({db.marks(ids)}) ORDER BY code", ids) if ids else []
    return jsonify([course_json(c, me) for c in rows])


@bp.get("/courses/<course_id>")
@login_required()
def course(course_id):
    me = current_user()
    x = course_json(get_course(course_id), me)
    fields = "u.id, u.name, u.role, u.email, u.code" if me["role"] == "doctor" else "u.id, u.name, u.role"
    x["studentList"] = db.query(f"SELECT {fields} FROM users u JOIN enrollments n ON n.student_id = u.id "
                                "WHERE n.course_id = %s ORDER BY u.code, u.id", [course_id])
    return jsonify(x)


@bp.put("/courses/<course_id>/students")
@login_required("doctor")
def enroll(course_id):
    get_course(course_id)
    ids = body().get("studentIds")
    if not isinstance(ids, list):
        raise bad_request()
    db.execute("DELETE FROM enrollments WHERE course_id = %s", [course_id])
    for sid in set(map(str, ids)):
        db.execute("INSERT INTO enrollments (course_id, student_id) "
                   "SELECT %s, id FROM users WHERE id = %s AND role = 'student'", [course_id, sid])
    return jsonify(True)
