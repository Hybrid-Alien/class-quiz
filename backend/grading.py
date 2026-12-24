"""Pure grading rules (same behaviour as the frontend's original gradeQ)."""


def norm_text(s):
    return " ".join(str(s).split()).lower()


def is_empty(a):
    return a is None or a == "" or a == []


def valid_answer(q_type, n_options, a):
    """Is `a` a well-formed answer for this kind of question?"""
    if is_empty(a):
        return True
    is_index = lambda i: type(i) is int and 0 <= i < n_options
    if q_type == "single":
        return is_index(a)
    if q_type == "multi":
        return isinstance(a, list) and all(is_index(i) for i in a) and len(set(a)) == len(a)
    if q_type == "tf":
        return isinstance(a, bool)
    return isinstance(a, str) and len(a) <= 1000


def grade_question(q, answer, points, manual=None):
    """q = {type, answer, accepted, partial, max}. Returns (earned, status)."""
    if q["type"] == "short" and manual is not None:
        m = min(points, max(0, manual))
        return m, "correct" if m >= points else "partial" if m > 0 else "wrong"
    if is_empty(answer):
        return 0, "unanswered"
    if q["type"] in ("single", "tf"):
        # type check too: in Python True == 1
        ok = type(answer) is type(q["answer"]) and answer == q["answer"]
        return (points, "correct") if ok else (0, "wrong")
    if q["type"] == "multi":
        key = q["answer"] or []
        picked = set(answer)
        if q.get("max") and len(picked) > q["max"]:
            return 0, "wrong"
        right = len(picked & set(key))
        bad = len(picked) - right
        if right == len(key) and bad == 0:
            return points, "correct"
        if q.get("partial") and key:
            share = max(0, (right - bad) / len(key))
            if share > 0:
                return round(points * share, 2), "partial"
        return 0, "wrong"
    if q["type"] == "short":
        if any(norm_text(a) == norm_text(answer) for a in q.get("accepted") or []):
            return points, "correct"
        return 0, "pending"  # not matched -> the doctor grades it
    return 0, "wrong"
