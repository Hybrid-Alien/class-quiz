import os
import secrets
from pathlib import Path

BASE = Path(__file__).resolve().parent


def _load_env():
    """Read backend/.env (KEY=value lines). Real environment variables win."""
    f = BASE / ".env"
    if not f.exists():
        return
    for line in f.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if line and not line.startswith("#") and "=" in line:
            k, v = line.split("=", 1)
            os.environ.setdefault(k.strip(), v.strip())


_load_env()

DB = {
    "host": os.getenv("DB_HOST", "127.0.0.1"),
    "port": int(os.getenv("DB_PORT", "3306")),
    "user": os.getenv("DB_USER", "root"),
    "password": os.getenv("DB_PASSWORD", ""),
    "database": os.getenv("DB_NAME", "class_quiz"),
}


def _secret_key():
    """SECRET_KEY from the environment, otherwise a random one kept in a local file."""
    if os.getenv("SECRET_KEY"):
        return os.environ["SECRET_KEY"]
    f = BASE / ".secret_key"
    if not f.exists():
        f.write_text(secrets.token_hex(32))
    return f.read_text().strip()


SECRET_KEY = _secret_key()
FRONTEND_DIR = Path(os.getenv("FRONTEND_DIR", BASE.parent / "frontend"))
