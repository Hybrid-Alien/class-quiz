#!/usr/bin/env bash
# One command per stage, inside Ubuntu:   bash lab.sh 1   (then 2, 3, 4)
set -euo pipefail
cd "$(dirname "$(readlink -f "$0")")"
STAGE="${1:-}"
[[ "$STAGE" =~ ^[1-4]$ ]] || { echo "Usage: bash lab.sh 1|2|3|4"; exit 1; }
[[ $EUID -ne 0 ]] || { echo "Run it without sudo: bash lab.sh $STAGE"; exit 1; }
say() { echo; echo "=== $* ==="; }
rand() { openssl rand -hex 24; }

install_docker() {
  if ! command -v docker >/dev/null || ! docker compose version >/dev/null 2>&1; then
    say "Installing Docker"
    sudo apt-get update
    sudo apt-get install -y docker.io docker-compose-v2 curl openssl
    sudo systemctl enable --now docker
  fi
  id -nG "$USER" | grep -qw docker || sudo usermod -aG docker "$USER"
}

# minikube needs the docker group in this shell, without logging out
use_docker_group() {
  id -nG | grep -qw docker || exec sg docker -c "bash lab.sh $STAGE"
}

build_image() {
  if [[ ! -f .env ]]; then
    (umask 077; printf 'DB_NAME=class_quiz\nDB_USER=quiz\nDB_PASSWORD=%s\nMYSQL_ROOT_PASSWORD=%s\nSECRET_KEY=%s\n' \
      "$(rand)" "$(rand)" "$(rand)" > .env)
  fi
  say "Building the image"
  sudo docker compose build app
}

k() { minikube kubectl -- "$@"; }

start_cluster() {
  if ! command -v minikube >/dev/null; then
    say "Installing minikube"
    curl -fLo /tmp/minikube https://github.com/kubernetes/minikube/releases/latest/download/minikube-linux-amd64
    sudo install /tmp/minikube /usr/local/bin/minikube
  fi
  say "Starting minikube (slow the first time)"
  minikube start --driver=docker --cpus=2 --memory=2200
  docker image inspect class-quiz:2.0 >/dev/null 2>&1 || build_image
  minikube image load class-quiz:2.0
}

secret_exists() { k -n "$1" get secret quiz-db >/dev/null 2>&1; }
namespace() { k get namespace "$1" >/dev/null 2>&1 || k create namespace "$1"; }

show_url() {
  k -n "$1" rollout status deployment/class-quiz --timeout=300s
  k -n "$1" get pods
  say "Open this inside Ubuntu: $(minikube service class-quiz -n "$1" --url)"
}

case "$STAGE" in
1)
  say "Stage 1: virtual machine + Nginx"
  sudo bash vm/setup.sh
  say "Open http://localhost  (from Windows: http://$(hostname -I | awk '{print $1}'))"
  ;;
2)
  install_docker
  build_image
  say "Stage 2: two containers"
  sudo docker compose up -d
  sudo docker compose ps
  say "Open http://localhost:8080  (give it a minute the first time)"
  ;;
3)
  install_docker
  use_docker_group
  docker compose stop 2>/dev/null || true   # free memory
  start_cluster
  say "Stage 3: Kubernetes"
  namespace quiz-k8s
  secret_exists quiz-k8s || k -n quiz-k8s create secret generic quiz-db \
    --from-literal=DB_PASSWORD="$(rand)" --from-literal=MYSQL_ROOT_PASSWORD="$(rand)" --from-literal=SECRET_KEY="$(rand)"
  k -n quiz-k8s create configmap quiz-config --from-literal=DB_HOST=mysql --from-literal=DB_PORT=3306 \
    --from-literal=DB_NAME=class_quiz --from-literal=DB_USER=quiz --dry-run=client -o yaml | k -n quiz-k8s apply -f -
  k -n quiz-k8s apply -f k8s/mysql.yaml
  k -n quiz-k8s rollout status deployment/mysql --timeout=600s
  k -n quiz-k8s apply -f k8s/app.yaml
  show_url quiz-k8s
  ;;
4)
  command -v mysql >/dev/null || { echo "Run stage 1 first: bash lab.sh 1"; exit 1; }
  install_docker
  use_docker_group
  docker compose stop 2>/dev/null || true
  start_cluster
  k -n quiz-k8s scale deployment class-quiz mysql --replicas=0 2>/dev/null || true
  say "Stage 4: letting the cluster reach the MySQL of this VM"
  NODE_IP=$(minikube ip)
  VM_IP=$(docker network inspect minikube -f '{{(index .IPAM.Config 0).Gateway}}')
  printf '[mysqld]\nbind-address = 127.0.0.1,%s\n' "$VM_IP" | sudo tee /etc/mysql/mysql.conf.d/zz-class-quiz.cnf >/dev/null
  # after a reboot MySQL must start after Docker, which creates that address
  sudo mkdir -p /etc/systemd/system/mysql.service.d
  printf '[Unit]\nAfter=docker.service\nWants=docker.service\n' | sudo tee /etc/systemd/system/mysql.service.d/after-docker.conf >/dev/null
  sudo systemctl daemon-reload
  sudo systemctl restart mysql
  PASS=$(rand)
  sudo mysql <<SQL
CREATE USER IF NOT EXISTS 'quiz_hybrid'@'$NODE_IP' IDENTIFIED BY '$PASS';
ALTER USER 'quiz_hybrid'@'$NODE_IP' IDENTIFIED BY '$PASS';
GRANT ALL PRIVILEGES ON class_quiz.* TO 'quiz_hybrid'@'$NODE_IP';
SQL
  namespace quiz-hybrid
  KEY=$(k -n quiz-hybrid get secret quiz-db -o 'jsonpath={.data.SECRET_KEY}' 2>/dev/null | base64 -d || true)
  k -n quiz-hybrid create secret generic quiz-db --from-literal=DB_PASSWORD="$PASS" \
    --from-literal=SECRET_KEY="${KEY:-$(rand)}" --dry-run=client -o yaml | k -n quiz-hybrid apply -f -
  k -n quiz-hybrid create configmap quiz-config --from-literal=DB_HOST="$VM_IP" --from-literal=DB_PORT=3306 \
    --from-literal=DB_NAME=class_quiz --from-literal=DB_USER=quiz_hybrid --dry-run=client -o yaml | k -n quiz-hybrid apply -f -
  k -n quiz-hybrid apply -f k8s/app.yaml
  k -n quiz-hybrid rollout restart deployment/class-quiz   # pick up the new password
  show_url quiz-hybrid
  ;;
esac
