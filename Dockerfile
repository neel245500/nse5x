# ----------------------------------------------------
# Stage 1: Build Frontend (Vite + React + TS)
# ----------------------------------------------------
FROM node:20-alpine AS frontend-builder
WORKDIR /build

COPY frontend/package*.json ./
RUN npm install --no-audit --no-fund

COPY frontend/ ./
RUN npm run build

# ----------------------------------------------------
# Stage 2: Python Backend + Built Static UI
# ----------------------------------------------------
FROM python:3.12-slim
ENV PYTHONUNBUFFERED=1 TZ=Asia/Kolkata PORT=7860

# Hugging Face default non-root user (UID 1000)
RUN useradd -m -u 1000 user
WORKDIR /app

COPY backend/requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt

# Copy backend application, holidays list, and frontend build
COPY backend/app ./app
COPY holidays.json* ./
COPY --from=frontend-builder /build/dist ./frontend_dist

# Default configuration for single-service hosting
ENV FRONTEND_DIST=/app/frontend_dist
ENV DATABASE_URL=sqlite:////app/nse5x.db
ENV HOLIDAYS_FILE=/app/holidays.json

# Give write permissions for SQLite database and logs
RUN chown -R user:user /app
USER user

EXPOSE 7860

CMD ["sh", "-c", "uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-7860} --workers 1"]
