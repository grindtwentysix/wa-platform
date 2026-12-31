# Unified single-container Dockerfile (WA Platform at / + SMS Platform at /sms)
FROM node:20-bookworm-slim AS wa-frontend-builder
WORKDIR /app/frontend
COPY frontend/package.json frontend/package-lock.json* ./
RUN npm install --no-audit --no-fund
COPY frontend/ ./
RUN npm run build

FROM node:20-bookworm-slim AS sms-frontend-builder
WORKDIR /app/sms-frontend
COPY sms-service/frontend/package.json sms-service/frontend/package-lock.json* ./
RUN npm install --no-audit --no-fund
COPY sms-service/frontend/ ./
ENV VITE_BASE_PATH=/sms/
RUN npm run build

FROM node:20-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends git ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app

COPY backend/package.json backend/package-lock.json* ./backend/
RUN cd backend && npm install --omit=dev --no-audit --no-fund
COPY backend/src ./backend/src
COPY --from=wa-frontend-builder /app/frontend/dist ./frontend/dist

COPY sms-service/backend/package.json sms-service/backend/package-lock.json* ./sms-service/backend/
RUN cd sms-service/backend && npm install --omit=dev --no-audit --no-fund
COPY sms-service/backend/src ./sms-service/backend/src
COPY --from=sms-frontend-builder /app/sms-frontend/dist ./sms-service/frontend/dist

RUN mkdir -p /app/local-data/sessions && chmod -R 777 /app/local-data

ENV NODE_ENV=production
ENV PORT=7860
ENV SERVE_STATIC_FRONTEND=true
ENV AUTH_STORE=db
ENV ENABLE_SMS_GATEWAY=true
ENV SMS_INTERNAL_PORT=3002

EXPOSE 7860
WORKDIR /app/backend
CMD ["node", "--max-old-space-size=256", "src/cloud.js"]
