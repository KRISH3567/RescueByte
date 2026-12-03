FROM node:22-bookworm-slim AS node_bin

FROM python:3.12-slim

COPY --from=node_bin /usr/local/bin/node /usr/local/bin/node
COPY --from=node_bin /usr/local/lib/node_modules /usr/local/lib/node_modules
RUN ln -sf /usr/local/lib/node_modules/npm/bin/npm-cli.js /usr/local/bin/npm \
 && ln -sf /usr/local/lib/node_modules/npm/bin/npx-cli.js /usr/local/bin/npx

WORKDIR /app

COPY backend/requirements.txt ./backend/requirements.txt
RUN pip install --no-cache-dir -r backend/requirements.txt

COPY frontend/package.json frontend/package-lock.json ./frontend/
RUN cd frontend && npm ci --no-audit --no-fund

COPY frontend ./frontend
RUN cd frontend && npm run build

COPY backend ./backend
RUN mkdir -p /app/backend/data /app/backend/uploads

ENV BACKEND_INTERNAL_URL=http://127.0.0.1:8000 \
    PORT=10000

EXPOSE 10000

CMD ["sh", "-c", "cd /app/backend && mkdir -p data uploads && alembic upgrade head && uvicorn app.main:app --host 127.0.0.1 --port 8000 & python3 -c \"import time, urllib.request; [time.sleep(0.5) for _ in range(60) if not (lambda: (urllib.request.urlopen('http://127.0.0.1:8000/api/v1/health', timeout=1) and True) if __import__('socket').create_connection(('127.0.0.1', 8000), 1) else False)()]\" 2>/dev/null || true; cd /app/frontend && exec npx next start -H 0.0.0.0 -p ${PORT:-10000}"]
