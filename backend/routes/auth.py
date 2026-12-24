from flask import Blueprint, jsonify, session
from werkzeug.security import check_password_hash, generate_password_hash

import db
from common import ApiError, bad_request, body, current_user, login_required

bp = Blueprint("auth", __name__)


@bp.post("/login")
def login():
    d = body()
    user = db.one("SELECT * FROM users WHERE email = %s", [str(d.get("email", "")).strip()])
    if not user or not check_password_hash(user["password_hash"], str(d.get("password", ""))):
        raise ApiError(401, "Incorrect email or password", "البريد الإلكتروني أو كلمة المرور غير صحيحة")
    session.clear()
    session["uid"] = user["id"]
    session.permanent = bool(d.get("remember"))
    return jsonify({k: user[k] for k in ("id", "role", "name", "email", "code")})


@bp.post("/logout")
def logout():
    session.clear()
    return jsonify(True)


@bp.get("/me")
def me():
    return jsonify(current_user())


@bp.post("/change-password")
@login_required()
def change_password():
    d = body()
    row = db.one("SELECT password_hash FROM users WHERE id = %s", [current_user()["id"]])
    if not check_password_hash(row["password_hash"], str(d.get("oldPassword", ""))):
        raise ApiError(400, "Current password is incorrect", "كلمة المرور الحالية غير صحيحة")
    new = str(d.get("newPassword", ""))
    if len(new) < 6:
        raise bad_request("Password must be at least 6 characters", "كلمة المرور 6 أحرف على الأقل")
    db.execute("UPDATE users SET password_hash = %s WHERE id = %s",
               [generate_password_hash(new), current_user()["id"]])
    return jsonify(True)
