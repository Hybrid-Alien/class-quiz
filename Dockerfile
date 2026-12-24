FROM python:3.12-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
WORKDIR /app
COPY backend/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt && useradd --system --uid 10001 quiz
COPY backend/ backend/
COPY frontend/ frontend/
WORKDIR /app/backend
USER 10001
EXPOSE 8000
# load the demo data on the very first start, then serve
CMD ["sh", "-c", "python seed.py --if-empty && exec gunicorn --bind 0.0.0.0:8000 --workers 2 --threads 2 app:app"]
