"""Errors, authentication and ownership checks shared by the routes."""
import secrets
from functools import wraps

from flask import g, request, session

import db


class ApiError(Exception):
    def __init__(self, status, en, ar):
        super().__init__(en)
        self.status, self.en, self.ar = status, en, ar


def not_allowed():
    return ApiError(403, "Not allowed", "غير مسموح")


def bad_request(en="Invalid data", ar="بيانات غير صالحة"):
    return ApiError(400, en, ar)


def uid(prefix):
    return prefix + secrets.token_hex(6)


def body():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        raise bad_request()
    return data


def current_user():
    if "user" not in g:
        sid = session.get("uid")
        g.user = db.one("SELECT id, role, name, email, code FROM users WHERE id = %s", [sid]) if sid else None
    return g.user


def login_required(role=None):
    def wrap(fn):
        @wraps(fn)
        def inner(*args, **kwargs):
            me = current_user()
            if not me:
                raise ApiError(401, "Not signed in", "غير مسجل الدخول")
            if role and me["role"] != role:
                raise not_allowed()
            return fn(*args, **kwargs)
        return inner
    return wrap


def my_course_ids(me):
    if me["role"] == "doctor":
        rows = db.query("SELECT id FROM courses WHERE doctor_id = %s", [me["id"]])
    else:
        rows = db.query("SELECT course_id AS id FROM enrollments WHERE student_id = %s", [me["id"]])
    return [r["id"] for r in rows]


def get_course(course_id):
    """A course the current user teaches or is enrolled in."""
    c = db.one("SELECT * FROM courses WHERE id = %s", [course_id])
    if not c:
        raise ApiError(404, "Course not found", "المادة غير موجودة")
    if c["id"] not in my_course_ids(current_user()):
        raise ApiError(403, "You are not enrolled in this course", "أنت غير مسجل في هذه المادة")
    return c


def get_exam(exam_id, lock=False):
    """An exam from one of the current user's courses. Students never see drafts."""
    e = db.one("SELECT * FROM exams WHERE id = %s" + (" FOR UPDATE" if lock else ""), [exam_id])
    me = current_user()
    if not e or e["course_id"] not in my_course_ids(me) or (me["role"] == "student" and e["status"] == "draft"):
        raise ApiError(404, "Exam not found", "الامتحان غير موجود")
    return e
