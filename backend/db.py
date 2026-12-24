"""One MySQL connection per request. The request is one transaction:
committed when it succeeds, rolled back on any error."""
import json
from datetime import datetime, timezone

import pymysql
from flask import g

import config


def connect(database=True):
    params = dict(config.DB)
    if not database:
        params.pop("database")
    return pymysql.connect(
        **params, charset="utf8mb4", autocommit=False,
        cursorclass=pymysql.cursors.DictCursor,
        init_command="SET time_zone = '+00:00', transaction_isolation = 'READ-COMMITTED'",
    )


def conn():
    if "db" not in g:
        g.db = connect()
    return g.db


def query(sql, args=()):
    with conn().cursor() as cur:
        cur.execute(sql, args)
        return list(cur.fetchall())


def one(sql, args=()):
    rows = query(sql, args)
    return rows[0] if rows else None


def execute(sql, args=()):
    with conn().cursor() as cur:
        cur.execute(sql, args)
        return cur.rowcount


def insert(table, row):
    cols = ", ".join(f"`{c}`" for c in row)
    marks = ", ".join(["%s"] * len(row))
    execute(f"INSERT INTO {table} ({cols}) VALUES ({marks})", list(row.values()))


def update(table, row_id, row):
    sets = ", ".join(f"`{c}` = %s" for c in row)
    execute(f"UPDATE {table} SET {sets} WHERE id = %s", [*row.values(), row_id])


def marks(items):
    return ", ".join(["%s"] * len(items))


def dumps(v):
    return None if v is None else json.dumps(v, ensure_ascii=False)


def loads(v, default=None):
    return default if v is None else json.loads(v)


def num(v):
    """DECIMAL -> int when whole, else float (so the UI shows 2, not 2.0)."""
    if v is None:
        return None
    f = float(v)
    return int(f) if f.is_integer() else f


# ---- time: the database holds naive UTC, the API speaks ISO-8601 with "Z" ----
def now():
    return datetime.now(timezone.utc).replace(tzinfo=None)


def iso(d):
    return None if d is None else d.isoformat(timespec="milliseconds") + "Z"


def parse_iso(s):
    d = datetime.fromisoformat(str(s).replace("Z", "+00:00"))
    if d.tzinfo:
        d = d.astimezone(timezone.utc).replace(tzinfo=None)
    return d
