# المراحل الأربعة بالتطبيق النهائي

**الأسهل:** سكريبت لكل مرحلة (من غير sudo): `bash lab.sh 1` ثم `2` ثم `3` ثم `4`. التفاصيل تحت للشرح واليدوي.

كل الأوامر دي جوه Ubuntu، ومن فولدر المشروع (`~/ClassQuiz`).
```bash
git clone REPO_URL ~/ClassQuiz && cd ~/ClassQuiz
```

الحسابات: `student@demo.edu` و `doctor@demo.edu`، كلمة المرور `123456`.

## 1) Virtual Machine + Nginx
```bash
sudo bash vm/setup.sh
sudo systemctl status class-quiz nginx mysql --no-pager
curl http://localhost/readyz
ip -br address
```
افتح `http://VM_IP` من متصفح Windows.

## 2) Docker Compose
أولاً وقف التطبيق المؤقت لو لسه شغال، لأنه ماسك نفس الـ port:
`(cd ~/ClassQuiz_DevOps && sudo docker compose down)`

لو عندك `.env` من تجربة التطبيق المؤقت **انسخه هنا** (عشان كلمات سر الـ volume القديم) وضيف له سطر:
```bash
cp ~/ClassQuiz_DevOps/.env .env
echo "SECRET_KEY=$(openssl rand -hex 32)" >> .env
```
ولو من الصفر: `cp .env.example .env` وغيّر كلمات السر و `SECRET_KEY`.

```bash
sudo docker compose up -d --build
sudo docker compose ps
curl http://127.0.0.1:8080/readyz
```
**اختبار الحفظ:** حل امتحان، ثم `sudo docker compose down && sudo docker compose up -d` (من غير `-v`) والنتيجة لازم تفضل.

## 3) Kubernetes (minikube)
```bash
alias kubectl='minikube kubectl --'
minikube start
minikube image load class-quiz:2.0     # الصورة اللي اتبنت في المرحلة 2
```
لو الـ namespace **جديد**:
```bash
kubectl create namespace quiz-k8s
kubectl -n quiz-k8s create secret generic quiz-db \
  --from-literal=DB_PASSWORD="$(openssl rand -hex 24)" \
  --from-literal=MYSQL_ROOT_PASSWORD="$(openssl rand -hex 24)" \
  --from-literal=SECRET_KEY="$(openssl rand -hex 32)"
kubectl -n quiz-k8s create configmap quiz-config --from-literal=DB_HOST=mysql \
  --from-literal=DB_PORT=3306 --from-literal=DB_NAME=class_quiz --from-literal=DB_USER=quiz
```
لو **موجود من قبل**، ضيف المفتاح بس:
```bash
kubectl -n quiz-k8s patch secret quiz-db -p "{\"stringData\":{\"SECRET_KEY\":\"$(openssl rand -hex 32)\"}}"
```
وبعدين:
```bash
kubectl -n quiz-k8s apply -f k8s/mysql.yaml
kubectl -n quiz-k8s rollout status deployment/mysql --timeout=300s
kubectl -n quiz-k8s apply -f k8s/app.yaml
kubectl -n quiz-k8s scale deployment class-quiz --replicas=2
kubectl -n quiz-k8s rollout status deployment/class-quiz --timeout=300s
minikube service class-quiz -n quiz-k8s --url
```
**Self-healing:** `kubectl -n quiz-k8s get pods` ثم `kubectl -n quiz-k8s delete pod POD_NAME`، وبعدها Refresh: لسه داخل والنتيجة موجودة.
**Scaling:** `kubectl -n quiz-k8s scale deployment class-quiz --replicas=4`

## 4) Hybrid (التطبيق على Kubernetes و MySQL على الـ VM)
المرحلة 1 لازم تكون اتشغلت (هي اللي بتحمّل البيانات). وقف نسخ المرحلة 3 لتوفير الرام:
`kubectl -n quiz-k8s scale deployment class-quiz mysql --replicas=0`

الـ namespace وإعدادات MySQL (bind-address والمستخدم `quiz_hybrid`) زي ما عملتها. المطلوب الجديد:
```bash
kubectl -n quiz-hybrid patch secret quiz-db -p "{\"stringData\":{\"SECRET_KEY\":\"$(openssl rand -hex 32)\"}}"
kubectl -n quiz-hybrid apply -f k8s/app.yaml
kubectl -n quiz-hybrid rollout status deployment/class-quiz --timeout=300s
minikube service class-quiz -n quiz-hybrid --url
sudo mysql -e "SELECT * FROM class_quiz.v_results ORDER BY finished_at DESC LIMIT 5;"
```

## لو امتحانات التجربة انتهت مواعيدها (بيمسح النتائج ويرجع البيانات)
```bash
sudo docker compose exec app python seed.py --yes          # Docker
kubectl -n quiz-k8s exec deployment/class-quiz -- python seed.py --yes
```

