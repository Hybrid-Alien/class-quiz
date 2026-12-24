"""Flask app: the JSON API under /api and the frontend files at /."""
import logging
import os
import socket
from datetime import timedelta

from flask import Flask, abort, g, jsonify, request, send_from_directory
from werkzeug.exceptions import HTTPException

import config
import db
import store
from common import ApiError
from routes import blueprints


def create_app():
    app = Flask(__name__, static_folder=None)
    app.config.update(SECRET_KEY=config.SECRET_KEY, SESSION_COOKIE_HTTPONLY=True,
                      SESSION_COOKIE_SAMESITE="Lax", PERMANENT_SESSION_LIFETIME=timedelta(days=30),
                      MAX_CONTENT_LENGTH=2 * 1024 * 1024)
    app.json.ensure_ascii = False
    app.json.sort_keys = False
    for bp in blueprints:
        app.register_blueprint(bp, url_prefix="/api")

    @app.before_request
    def prepare():
        if not request.path.startswith("/api/"):
            return
        # CSRF guard: a form on another site cannot send this content type
        if request.method not in ("GET", "HEAD", "OPTIONS") and not request.is_json:
            return jsonify(error={"en": "JSON required", "ar": "مطلوب JSON"}), 415
        store.sweep()  # submit attempts whose time ran out

    @app.after_request
    def commit(response):
        conn = g.get("db")
        if conn:
            conn.commit() if response.status_code < 400 else conn.rollback()
        if request.path.startswith("/api/"):
            response.headers["Cache-Control"] = "no-store"
        return response

    @app.teardown_appcontext
    def close(_exc):
        conn = g.pop("db", None)
        if conn:
            conn.close()

    @app.errorhandler(ApiError)
    def api_error(e):
        return jsonify(error={"en": e.en, "ar": e.ar}), e.status

    @app.errorhandler(Exception)
    def unexpected(e):
        if isinstance(e, HTTPException):
            return e
        logging.exception("Unhandled error")
        conn = g.get("db")
        if conn:
            conn.rollback()
        return jsonify(error={"en": "Server error", "ar": "خطأ في السيرفر"}), 500

    # used by Nginx, Docker and Kubernetes to check the app
    @app.get("/healthz")
    def healthz():
        return {"status": "ok", "instance": socket.gethostname()}

    @app.get("/readyz")
    def readyz():
        try:
            db.one("SELECT id FROM users LIMIT 1")
        except Exception:
            logging.exception("Database not ready")
            return {"status": "database unavailable"}, 503
        return {"status": "ready", "instance": socket.gethostname()}

    @app.get("/")
    @app.get("/<path:name>")
    def frontend(name="index.html"):
        if name.startswith("api/"):
            abort(404)
        return send_from_directory(config.FRONTEND_DIR, name)

    return app


app = create_app()

if __name__ == "__main__":
    # HOST=0.0.0.0 lets other machines (VM host, containers) reach the app
    app.run(host=os.getenv("HOST", "127.0.0.1"), port=int(os.getenv("PORT", "5000")), threaded=True)
