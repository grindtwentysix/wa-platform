# Single-container Dockerfile for Hugging Face Spaces (Port 7860)
FROM node:20-bookworm-slim AS frontend-builder
WORKDIR /app/frontend
COPY frontend/package.json frontend/package-lock.json* ./
RUN npm install --no-audit --no-fund
COPY frontend/ ./
RUN npm run build

FROM node:20-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends git ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app

COPY backend/package.json backend/package-lock.json* ./backend/
RUN cd backend && npm install --omit=dev --no-audit --no-fund
COPY backend/src ./backend/src
COPY --from=frontend-builder /app/frontend/dist ./frontend/dist

RUN mkdir -p /app/local-data/sessions && chmod -R 777 /app/local-data

ENV NODE_ENV=production
ENV PORT=7860
ENV SERVE_STATIC_FRONTEND=true
ENV AUTH_STORE=db

EXPOSE 7860
WORKDIR /app/backend
CMD ["node", "src/cloud.js"]
