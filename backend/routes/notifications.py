from datetime import timedelta

from flask import Blueprint, jsonify

import db
from common import bad_request, body, current_user, login_required, my_course_ids

bp = Blueprint("notifications", __name__)


def item(nid, icon, en, ar, link):
    return {"id": nid, "icon": icon, "en": en, "ar": ar, "link": link}


@bp.get("/notifications")
def notifications():
    me = current_user()
    if not me:
        return jsonify([])
    out, ids = [], my_course_ids(me)
    if me["role"] == "student" and ids:
        for n in db.query(f"SELECT n.exam_id, n.kind, e.title FROM notices n JOIN exams e ON e.id = n.exam_id "
                          f"WHERE e.course_id IN ({db.marks(ids)}) ORDER BY n.id", ids):
            cancel = n["kind"] == "cancel"
            out.append(item("n" + n["exam_id"] + n["kind"], "bi-x-octagon" if cancel else "bi-megaphone",
                            ("Cancelled: " if cancel else "Published again: ") + n["title"],
                            ("اتلغى: " if cancel else "اتنشر تاني: ") + n["title"], "quiz.html?id=" + n["exam_id"]))
        now = db.now()
        for e in db.query(f"SELECT * FROM exams WHERE status = 'published' AND course_id IN ({db.marks(ids)})", ids):
            link = "quiz.html?id=" + e["id"]
            if e["opens"] <= now <= e["closes"]:
                out.append(item("o" + e["id"], "bi-play-circle", "Now available: " + e["title"],
                                "متاح الآن: " + e["title"], link))
            elif now < e["opens"] < now + timedelta(days=3):
                out.append(item("u" + e["id"], "bi-clock", "Opens soon: " + e["title"],
                                "يفتح قريباً: " + e["title"], link))
    elif me["role"] == "doctor":
        c = db.one("""SELECT COUNT(*) AS n, COALESCE(SUM(a.pending > 0), 0) AS p FROM attempts a
                      JOIN exams e ON e.id = a.exam_id JOIN courses c ON c.id = e.course_id
                      WHERE c.doctor_id = %s AND a.status = 'finished'""", [me["id"]])
        if int(c["p"]):
            out.append(item("pend", "bi-pencil-square", f"{int(c['p'])} submissions need manual grading",
                            f"{int(c['p'])} تسليمات تحتاج تصحيح يدوي", "doctor-exams.html"))
        out.append(item("sub", "bi-check2-circle", f"{c['n']} submissions in total",
                        f"إجمالي التسليمات: {c['n']}", "doctor-dashboard.html"))
    read = {r["notif_id"] for r in db.query("SELECT notif_id FROM notification_reads WHERE user_id = %s", [me["id"]])}
    for n in out:
        n["read"] = n["id"] in read
    return jsonify(out)


@bp.post("/notifications/read")
@login_required()
def mark_read():
    ids = body().get("ids")
    if not isinstance(ids, list) or len(ids) > 500:
        raise bad_request()
    me = current_user()["id"]
    db.execute("DELETE FROM notification_reads WHERE user_id = %s", [me])
    for nid in {str(i)[:64] for i in ids}:
        db.insert("notification_reads", {"user_id": me, "notif_id": nid})
    return jsonify(True)
