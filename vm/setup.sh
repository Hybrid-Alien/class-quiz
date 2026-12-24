#!/usr/bin/env bash
set -euo pipefail
if [[ $EUID -ne 0 ]]; then echo "Run sudo bash vm/setup.sh"; exit 1; fi
cd "$(dirname "$0")/.."
apt-get update
apt-get install -y nginx mysql-server python3-venv openssl curl
systemctl enable --now mysql
id classquiz >/dev/null 2>&1 || useradd --system --home /opt/class-quiz --shell /usr/sbin/nologin classquiz
install -d -m 755 /opt/class-quiz
rm -rf /opt/class-quiz/backend /opt/class-quiz/frontend
tar --exclude=.env --exclude=.venv --exclude=.secret_key --exclude=__pycache__ --exclude=tests -cf - backend frontend \
  | tar --no-same-owner -xf - -C /opt/class-quiz
chmod -R u=rwX,go=rX /opt/class-quiz/backend /opt/class-quiz/frontend
python3 -m venv /opt/class-quiz/venv
/opt/class-quiz/venv/bin/pip install -r /opt/class-quiz/backend/requirements.txt
if [[ ! -f /etc/class-quiz.env ]]; then
  umask 077
  password=$(openssl rand -hex 24)
  printf 'DB_HOST=127.0.0.1\nDB_PORT=3306\nDB_NAME=class_quiz\nDB_USER=quiz\nDB_PASSWORD=%s\n' "$password" > /etc/class-quiz.env
  umask 022
fi
# added separately so a VM set up with the old test app gets it too
grep -q '^SECRET_KEY=' /etc/class-quiz.env || printf 'SECRET_KEY=%s\n' "$(openssl rand -hex 32)" >> /etc/class-quiz.env
set -a
source /etc/class-quiz.env
set +a
mysql <<SQL
CREATE DATABASE IF NOT EXISTS class_quiz;
CREATE USER IF NOT EXISTS 'quiz'@'localhost' IDENTIFIED BY '$DB_PASSWORD';
ALTER USER 'quiz'@'localhost' IDENTIFIED BY '$DB_PASSWORD';
GRANT ALL PRIVILEGES ON class_quiz.* TO 'quiz'@'localhost';
SQL
(cd /opt/class-quiz/backend && ../venv/bin/python seed.py --if-empty)
install -m 644 vm/class-quiz.service /etc/systemd/system/class-quiz.service
install -m 644 vm/nginx.conf /etc/nginx/sites-available/class-quiz
ln -sfn /etc/nginx/sites-available/class-quiz /etc/nginx/sites-enabled/class-quiz
# This project assumes a dedicated lab VM.
if [[ -L /etc/nginx/sites-enabled/default ]]; then unlink /etc/nginx/sites-enabled/default; fi
nginx -t
systemctl daemon-reload
systemctl enable class-quiz nginx
systemctl restart class-quiz nginx
for i in $(seq 1 30); do
  if curl -fsS http://127.0.0.1/readyz; then echo; exit 0; fi
  sleep 2
done
echo "Readiness failed. Run journalctl -u class-quiz -n 50."
exit 1
