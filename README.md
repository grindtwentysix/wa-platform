# WA Platform — Self-Hosted WhatsApp Gateway

A custom self-hosted WhatsApp multi-device gateway built with **Node.js + Express**, **@whiskeysockets/baileys**, **MySQL (Sequelize)**, **Redis + BullMQ**, and a **React 18 + Vite + Tailwind CSS** dashboard.

## Architecture

- **Web Dashboard (`frontend/`)**: React 18, Vite, Tailwind CSS, React Router, TanStack Query, Recharts.
- **REST API (`backend/src/index.js`)**: Express API on port `3001` with JWT auth, TOTP 2FA (`otplib`), `helmet`, `express-rate-limit`, and `POST /api/v1/send`.
- **Baileys Worker (`backend/src/worker.js`)**: Dedicated single-owner process for all WhatsApp Web multi-device sockets (`@whiskeysockets/baileys`) and sequential per-device BullMQ queues with configurable anti-ban delays.
- **Database & Queue**: MySQL 8 (users, devices, hashed `wap_...` API tokens, message logs) + Redis 7 (BullMQ job queues, real-time QR Pub/Sub & cache).

## Quick Start (Docker Compose)

1. Copy the environment template and update secrets:
   ```bash
   cp .env.example .env
   ```
2. Start the entire stack (MySQL, Redis, API, Baileys Worker, Frontend/Nginx):
   ```bash
   docker compose up --build -d
   ```
3. Open the dashboard at `http://localhost:8080` and log in with the seeded admin credentials from `.env` (default: `admin@waplatform.local` / `Admin@123456`).
4. Go to **Devices & QR**, create a device, save its `wap_...` token, and click **Scan QR / Link** to link your WhatsApp number.

## Sending Messages via API

```bash
curl -X POST "http://localhost:8080/api/v1/send" \
  -H "Authorization: Bearer wap_YOUR_DEVICE_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "phone": "+94771234567",
    "message": "Your order #1042 has been confirmed!",
    "idempotencyKey": "order-1042"
  }'
```

Optional fields: `mediaUrl`, `mediaType` (`image` | `document` | `video` | `audio`), `filename`, `delayMs`.

## Local Development (Without Docker for API/Frontend)

Ensure MySQL and Redis are running, configure `.env` inside `backend/`, then run:

```bash
# Terminal 1 — API
cd backend && npm run dev

# Terminal 2 — Baileys + BullMQ Worker
cd backend && npm run dev:worker

# Terminal 3 — React Dashboard
cd frontend && npm run dev
```

## Production VPS Deployment (Nginx + SSL on 8443)

See [nginx/vps-ssl-8443.conf](./nginx/vps-ssl-8443.conf) for a ready-to-use Nginx reverse proxy configuration supporting Let's Encrypt SSL on port `8443`, Cloudflare forwarding, static SPA delivery, and unbuffered SSE streaming for live QR codes.

## Automated Tests

```bash
cd backend && npm test
```
