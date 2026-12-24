"""End-to-end API tests against a real MySQL database.

WARNING: they reload the demo data (the database is wiped).
    python -m unittest discover -s tests -v
"""
import subprocess
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from app import app  # noqa: E402
from grading import grade_question  # noqa: E402

KEY = {"q1": 1, "q2": 1, "q3": [0, 1, 3], "q4": False, "q5": " DEF "}  # exam e1, 10 points


def login(email):
    c = app.test_client()
    r = c.post("/api/login", json={"email": email, "password": "123456"})
    assert r.status_code == 200, r.get_json()
    return c


class Grading(unittest.TestCase):
    def test_rules(self):
        multi = {"type": "multi", "answer": [0, 1, 3], "partial": True}
        self.assertEqual(grade_question(multi, [0, 1], 3), (2.0, "partial"))
        self.assertEqual(grade_question(multi, [0, 1, 2, 3], 3), (2.0, "partial"))
        self.assertEqual(grade_question({"type": "single", "answer": 1}, True, 2), (0, "wrong"))
        short = {"type": "short", "accepted": ["def"]}
        self.assertEqual(grade_question(short, "lambda", 2), (0, "pending"))
        self.assertEqual(grade_question(short, "lambda", 2, manual=1), (1, "partial"))


class Api(unittest.TestCase):
    def setUp(self):
        subprocess.run([sys.executable, str(ROOT / "seed.py"), "--yes"], check=True, capture_output=True)
        self.doctor = login("doctor@demo.edu")
        self.student = login("student8@demo.edu")  # has no attempt on e1 yet

    def start(self, exam="e1", **extra):
        return self.student.post(f"/api/exams/{exam}/attempts", json=extra)

    def test_auth_and_permissions(self):
        anon = app.test_client()
        self.assertEqual(anon.get("/api/exams").status_code, 401)
        self.assertIsNone(anon.get("/api/me").get_json())
        bad = anon.post("/api/login", json={"email": "doctor@demo.edu", "password": "x"})
        self.assertEqual(bad.status_code, 401)
        self.assertEqual(anon.post("/api/login", data="email=a").status_code, 415)
        self.assertEqual(self.student.get("/api/questions").status_code, 403)
        self.assertEqual(self.student.get("/api/students").status_code, 403)
        self.assertEqual(self.student.get("/api/exams/e6").status_code, 404)  # draft
        for e in self.student.get("/api/exams").get_json():
            self.assertNotIn("password", e)
            self.assertNotIn("questions", e)

    def test_full_attempt_is_graded_and_saved(self):
        att = self.start().get_json()
        for q in att["questions"].values():
            self.assertFalse({"answer", "accepted"} & set(q), "answers leaked to the student")
        url = f"/api/attempts/{att['id']}"
        self.assertEqual(self.student.get(url + "/review").status_code, 403)  # not before submitting
        self.assertTrue(self.student.patch(url, json={"answers": {"q1": 1}}).get_json())
        self.assertEqual(self.student.patch(url, json={"answers": {"q1": 99}}).status_code, 400)
        self.assertEqual(self.start().get_json()["id"], att["id"])  # resumes, no second attempt
        result = self.student.post(url + "/finish", json={"answers": KEY}).get_json()
        self.assertEqual((result["score"], result["max"], result["pending"]), (10, 10, 0))
        review = self.student.get(url + "/review").get_json()
        self.assertEqual(review["score"], 10)
        self.assertEqual(len(review["items"]), 5)
        # answers can no longer be changed
        self.assertFalse(self.student.patch(url, json={"answers": {"q1": 0}}).get_json())

    def test_manual_grading(self):
        att = self.start().get_json()
        url = f"/api/attempts/{att['id']}"
        r = self.student.post(url + "/finish", json={"answers": dict(KEY, q5="lambda")}).get_json()
        self.assertEqual((r["score"], r["pending"]), (8, 1))
        self.assertEqual(self.doctor.patch(url + "/manual", json={"qid": "q5", "points": 50}).status_code, 400)
        self.assertTrue(self.doctor.patch(url + "/manual", json={"qid": "q5", "points": 1}).get_json())
        review = self.doctor.get(url + "/review").get_json()
        self.assertEqual((review["score"], review["pending"]), (9, 0))
        self.assertEqual(review["attempt"]["log"][0]["to"], 1)

    def test_other_students_cannot_read_an_attempt(self):
        att = self.start().get_json()
        other = login("student9@demo.edu")
        self.assertEqual(other.get(f"/api/attempts/{att['id']}").status_code, 404)
        self.assertEqual(other.post(f"/api/attempts/{att['id']}/finish", json={}).status_code, 404)

    def test_password_and_hidden_grades(self):
        self.assertEqual(self.start("e2").status_code, 403)
        att = self.start("e2", password="mid2026").get_json()
        r = self.student.post(f"/api/attempts/{att['id']}/finish", json={}).get_json()
        self.assertIsNone(r["score"])  # e2 releases grades after closing
        listed = self.student.get("/api/exams/e2/attempts").get_json()
        self.assertIsNone(listed[0]["score"])

    def test_time_is_up_auto_submits(self):
        att = self.start().get_json()
        with app.app_context():
            import db
            db.execute("UPDATE attempts SET started_at = started_at - INTERVAL 1 HOUR WHERE id = %s", [att["id"]])
            db.conn().commit()
        self.assertEqual(self.student.get(f"/api/attempts/{att['id']}").get_json()["status"], "finished")

    def test_doctor_controls(self):
        att = self.start().get_json()
        url = f"/api/attempts/{att['id']}"
        self.assertEqual(len(self.doctor.get("/api/exams/e1/running").get_json()), 1)
        self.assertGreater(self.doctor.post(url + "/extend", json={"minutes": 10}).get_json()["gainedMs"], 0)
        self.assertTrue(self.doctor.post(url + "/force-submit", json={}).get_json())
        self.assertTrue(self.doctor.post(url + "/reopen", json={"reason": "power cut"}).get_json())
        self.assertEqual(self.student.get(url).get_json()["status"], "in_progress")

    def test_exam_and_question_management(self):
        q = {"courseId": "c1", "type": "single", "text": "2 + 2 = ?", "options": ["3", "4"],
             "answer": 1, "points": 2}
        saved = self.doctor.post("/api/questions", json=q).get_json()
        self.assertFalse(self.doctor.post("/api/questions", json=q).get_json()["ok"])  # duplicate text
        self.assertEqual(self.doctor.post("/api/questions", json=dict(q, text="x", answer=7)).status_code, 400)
        exam = self.doctor.get("/api/exams/e1").get_json()
        exam.pop("id")
        exam.update(title="New quiz", questions=[{"qid": saved["id"], "points": 2}])
        new = self.doctor.post("/api/exams", json=exam).get_json()
        self.assertEqual(new["questions"], [{"qid": saved["id"], "points": 2}])
        self.assertTrue(self.doctor.delete(f"/api/questions/{saved['id']}", json={}).get_json()["archived"])
        self.assertIs(self.doctor.delete(f"/api/exams/{new['id']}", json={}).get_json(), True)
        self.assertFalse(self.doctor.delete(f"/api/questions/{saved['id']}", json={}).get_json()["archived"])

    def test_students(self):
        s = {"name": "Test", "email": "t@demo.edu", "password": "123456"}
        self.assertTrue(self.doctor.post("/api/students", json=s).get_json())
        self.assertEqual(self.doctor.post("/api/students", json=s).status_code, 409)
        sid = [x for x in self.doctor.get("/api/students").get_json() if x["email"] == s["email"]][0]["id"]
        self.assertTrue(self.doctor.put("/api/courses/c1/students", json={"studentIds": [sid]}).get_json())
        self.assertIs(self.doctor.delete(f"/api/students/{sid}", json={}).get_json(), True)


if __name__ == "__main__":
    unittest.main()
