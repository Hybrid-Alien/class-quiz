from . import attempts, auth, courses, exams, notifications, questions, students

blueprints = [m.bp for m in (auth, courses, exams, questions, students, attempts, notifications)]
