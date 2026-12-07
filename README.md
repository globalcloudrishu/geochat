# Cadence — Real-Time Messaging & Video Calling Platform

Cadence is a full-stack communication platform built with **Next.js (App Router), TypeScript, MongoDB/Mongoose, Socket.IO, WebRTC, and a dedicated mediasoup SFU media server**.

---

## Architecture Overview

The system separates the frontend & REST API, real-time signaling, media SFU routing, and shared contracts into four isolated directories:

- **`/client`** — Next.js 15 + React 19 + TypeScript + Tailwind CSS UI and REST API route handlers (`/api/auth/*`, `/api/users/*`, `/api/contacts/*`, `/api/conversations/*`, `/api/groups/*`, `/api/calls`, `/api/upload`, `/api/ice-config`).
- **`/server`** — Dedicated Node.js Socket.IO signaling server (`:4000`), Mongoose database models (`User`, `OtpSession`, `Contact`, `Conversation`, `Message`, `Call`, `Group`), Redis-backed presence & Socket.IO adapter (with in-memory fallback when `REDIS_URL` is unset), and 1:1 WebRTC signaling + messaging events.
- **`/mediasoup-server`** — Dedicated Node.js mediasoup SFU server (`:4001`) running separate from Next.js. Manages mediasoup `Worker`s, per-room `Router`s, `AudioLevelObserver` active speaker detection, `WebRtcTransport`s, `Producer`s (mic, camera, screen), and `Consumer`s.
- **`/shared`** — Shared TypeScript DTOs, Socket.IO & mediasoup event constants, and validation limits.

---

## Key Features

- **Phone Number OTP Authentication**: E.164 phone normalization (`libphonenumber-js`), HMAC-SHA256 hashed OTP storage with 5-minute TTL and attempt/rate limiting, `HttpOnly` JWT sessions (`jose`), and an `OtpProvider` abstraction (`console` dev provider or `twilio` SMS provider).
- **Contact Management & Privacy**: Exact phone-number discovery (opt-in via `discoverableByPhone`), `@username` discovery, custom contact names, explicit-consent phone sync, blocking/unblocking, and granular `showLastSeen`, `showProfilePhoto`, and `readReceipts` controls.
- **Real-Time Messaging**: 1:1 and group threads persisted in MongoDB, delivered over Socket.IO with sent/delivered/read receipts, typing indicators, online presence, reply previews, image/file attachments (`/api/upload`), and authorized message deletion.
- **1:1 WebRTC Calling**: Real `RTCPeerConnection` audio and video calls with incoming/outgoing/active stages, mute/camera toggles, multi-camera switching, fullscreen mode, ICE restart recovery, and MongoDB call history.
- **Group Video Conferencing (mediasoup SFU)**: Multi-participant rooms with Opus/VP8/H264 codecs, active speaker highlighting, screen sharing, participant drawer, and automatic transport/producer/consumer/room cleanup.

---

## Environment Variables

Copy `.env.example` to `.env` at the repository root and configure:

| Variable | Description | Default |
|---|---|---|
| `MONGODB_URI` | MongoDB connection string | `mongodb://127.0.0.1:27017/cadence` |
| `REDIS_URL` | Optional Redis URI for multi-node Socket.IO & presence | *(empty = single-node in-memory)* |
| `JWT_SECRET` | Secret key (min 16 chars, 64 hex recommended) for JWT signing | *(required)* |
| `OTP_PROVIDER` | `console` (server stdout) or `twilio` (SMS) | `console` |
| `TWILIO_ACCOUNT_SID` / `TWILIO_AUTH_TOKEN` / `TWILIO_FROM_NUMBER` | Required only when `OTP_PROVIDER=twilio` | *(empty)* |
| `NEXT_PUBLIC_APP_URL` | Frontend origin | `http://localhost:3000` |
| `NEXT_PUBLIC_SIGNALING_URL` | Signaling server URL | `http://localhost:4000` |
| `NEXT_PUBLIC_MEDIASOUP_URL` | Mediasoup SFU server URL | `http://localhost:4001` |
| `MEDIASOUP_LISTEN_IP` / `MEDIASOUP_ANNOUNCED_IP` | Bind IP and public/LAN IP for WebRTC ICE candidates | `0.0.0.0` / `127.0.0.1` |
| `MEDIASOUP_MIN_PORT` / `MEDIASOUP_MAX_PORT` | UDP/TCP port range for mediasoup RTP/ICE | `40000` / `40100` |
| `STUN_URLS` / `TURN_URLS` / `TURN_USERNAME` / `TURN_CREDENTIAL` | NAT traversal ICE servers | Google STUN |

---

## Installation & Local Development

### Prerequisites
- Node.js v20+ / v22 LTS
- MongoDB 7+ or 8+ running locally (or MongoDB Atlas URI)
- Optional: Redis 7+ for distributed Socket.IO adapter
- Note for `mediasoup`: Prebuilt worker binaries are downloaded on Windows/macOS/Linux; if building from source on Linux, ensure `python3`, `make`, and `g++` are installed.

### 1. Install dependencies
```bash
npm run install:all
```

### 2. Configure environment
```bash
cp .env.example .env
```
Set a strong random `JWT_SECRET` in `.env`.

### 3. Run all services in development
```bash
npm run dev
```
This starts:
- Next.js app & API routes on `http://localhost:3000`
- Socket.IO signaling server on `http://localhost:4000`
- Mediasoup SFU server on `http://localhost:4001`

---

## Production Deployment

1. Set `NODE_ENV=production`, `COOKIE_SECURE=true` (when served over HTTPS), `MEDIASOUP_ANNOUNCED_IP=<your-server-public-ip>`, and configure a production TURN server (`coturn`) via `TURN_URLS`, `TURN_USERNAME`, and `TURN_CREDENTIAL`.
2. Open TCP/UDP ports `40000-40100` (or your configured `MEDIASOUP_MIN_PORT`–`MEDIASOUP_MAX_PORT`) in your firewall/security group.
3. Build all three services:
   ```bash
   npm run build
   ```
4. Start the production processes (or run each service under PM2 / systemd / containers):
   ```bash
   npm run start
   ```
