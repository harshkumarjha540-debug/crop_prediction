# --- Stage 1: build the React frontend so one service can serve the whole app ---
FROM node:24-alpine AS frontend-build

WORKDIR /app
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
# Empty means the browser calls the same-origin /api, served by FastAPI below.
ENV VITE_API_BASE_URL=""
RUN npm run build

# --- Stage 2: FastAPI backend + bundled frontend ---
FROM python:3.14-slim

WORKDIR /app

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PYTHONPATH=/app \
    AGRISENSE_MODEL_PATH=/app/models/inference_bundle.joblib \
    AGRISENSE_FRONTEND_DIR=/app/frontend_dist

COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt

COPY backend ./backend
COPY ml ./ml
COPY models ./models
COPY reports ./reports
COPY data ./data
COPY --from=frontend-build /app/dist ./frontend_dist

EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD ["python", "-c", "import os,urllib.request; urllib.request.urlopen('http://localhost:'+os.getenv('PORT','8000')+'/health', timeout=5)"]

# Honour $PORT on platforms such as Render; default to 8000 locally.
CMD ["sh", "-c", "uvicorn backend.app.main:app --host 0.0.0.0 --port ${PORT:-8000}"]
