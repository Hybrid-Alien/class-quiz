import re

import pymysql
from flask import Blueprint, jsonify
from werkzeug.security import generate_password_hash

import db
from common import ApiError, bad_request, body, current_user, login_required, my_course_ids, not_allowed, uid

bp = Blueprint("students", __name__)


@bp.get("/students")
@login_required("doctor")
def students():
    rows = db.query("SELECT id, role, name, email, code FROM users WHERE role = 'student' ORDER BY code, id")
    for s in rows:
        s["courseIds"] = [r["course_id"] for r in
                          db.query("SELECT course_id FROM enrollments WHERE student_id = %s", [s["id"]])]
    return jsonify(rows)


@bp.post("/students")
@login_required("doctor")
def create_student():
    d = body()
    name, email = str(d.get("name") or "").strip(), str(d.get("email") or "").strip()
    password = str(d.get("password") or "")
    if not name or not re.fullmatch(r"\S+@\S+\.\S+", email) or len(password) < 6:
        raise bad_request()
    try:
        db.insert("users", {"id": uid("s"), "role": "student", "name": name, "email": email,
                            "password_hash": generate_password_hash(password),
                            "code": str(d.get("code") or "")[:30]})
    except pymysql.IntegrityError:
        raise ApiError(409, "This email already exists", "هذا البريد مسجل بالفعل")
    return jsonify(True)


@bp.delete("/students/<sid>")
@login_required("doctor")
def delete_student(sid):
    # not someone who also studies with another doctor
    mine = set(my_course_ids(current_user()))
    theirs = {r["course_id"] for r in db.query("SELECT course_id FROM enrollments WHERE student_id = %s", [sid])}
    if theirs - mine:
        raise not_allowed()
    db.execute("DELETE FROM users WHERE id = %s AND role = 'student'", [sid])  # attempts cascade
    return jsonify(True)
