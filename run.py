"""One command to set up and start Class Quiz (used by start.bat)."""
import os
import subprocess
import sys
import threading
import venv
import webbrowser
from getpass import getpass
from pathlib import Path

BACKEND = Path(__file__).resolve().parent / "backend"
ENV = BACKEND / ".env"
VENV = BACKEND / ".venv"
PYTHON = VENV / ("Scripts/python.exe" if os.name == "nt" else "bin/python")
URL = "http://127.0.0.1:5000"


def install():
    """Create a private Python environment and install the libraries (first run only)."""
    done = VENV / ".installed"
    if not done.exists():
        print("Installing libraries (first time only, needs internet)...")
        venv.create(VENV, with_pip=True)
        subprocess.check_call([str(PYTHON), "-m", "pip", "install", "-q", "-r", str(BACKEND / "requirements.txt")])
        done.touch()


def ask_password():
    password = getpass("Type your MySQL root password then press Enter (it stays hidden): ")
    text = (BACKEND / ".env.example").read_text(encoding="utf-8")
    text = text.replace("DB_PASSWORD=change_me", "DB_PASSWORD=" + password)
    ENV.write_text(text, encoding="utf-8")


def serve():
    """Runs inside the private environment."""
    sys.path.insert(0, str(BACKEND))
    import pymysql
    import config
    import db

    try:
        conn = db.connect(database=False)
    except pymysql.err.OperationalError as e:
        if e.args[0] == 1045:  # wrong password: ask again next time
            ENV.unlink(missing_ok=True)
            sys.exit("Wrong MySQL password. Run the file again and retype it.")
        sys.exit(f"Cannot connect to MySQL. Is the MySQL service running?\n{e}")
    with conn.cursor() as cur:
        cur.execute("SELECT COUNT(*) AS n FROM information_schema.tables "
                    "WHERE table_schema = %s AND table_name = 'users'", [config.DB["database"]])
        ready = cur.fetchone()["n"]
    conn.close()
    if not ready:
        print("Creating the database and demo data...")
        subprocess.check_call([sys.executable, str(BACKEND / "seed.py"), "--yes"])

    from app import app
    print(f"\nThe site is running: {URL}\nKeep this window open. Close it to stop.\n")
    threading.Timer(1.5, webbrowser.open, [URL]).start()
    app.run(host="127.0.0.1", port=5000, threaded=True)


if __name__ == "__main__":
    if sys.argv[1:] == ["serve"]:
        serve()
    else:
        install()
        if not ENV.exists():
            ask_password()
        try:
            subprocess.run([str(PYTHON), str(Path(__file__).resolve()), "serve"])
        except KeyboardInterrupt:
            pass
