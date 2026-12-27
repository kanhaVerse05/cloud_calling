# Augnexis Cloud Connect

Self-hosted, multi-tenant Enterprise Cloud Telephony, Visual IVR, WebRTC Softphone, and Automatic Call Distribution (ACD) platform powered by **Asterisk 22 LTS (PJSIP)**, **NestJS**, **PostgreSQL (Prisma)**, **Redis**, **Socket.IO**, **Coturn**, and **Next.js + SIP.js + React Flow**.

## Key Capabilities
- **100% Self-Hosted Telephony**: No Twilio, Exotel, Knowlarity, or MyOperator dependencies.
- **Mode 1 (Internal Testing)** ready out-of-the-box: Test Customer `100`, Agents `101`–`105`, Test IVR `1000`, Support/Sales/Accounts/Executive queues (`ringall` default).
- **Mode 2 (Production Telephony)**: Encrypted SIP trunks, DIDs, inbound/outbound routes, outbound spend/concurrency limits, and international/premium-rate call blocks.
- **Persistent WebRTC Browser Softphone (`SIP.js`)**: Stays active across dashboard navigation with `BroadcastChannel` multi-tab duplicate-ring protection, audio device selection, DTMF, hold/resume, and blind/attended transfers.
- **Visual IVR Flow Builder (`@xyflow/react`)**: All 16 node types, MP3/WAV upload & mic recording, version history/restore, and injection-safe Asterisk dialplan compilation.
- **Enterprise Security**: Argon2id, rotating JWT refresh tokens, optional 2FA (TOTP), RBAC, strict tenant isolation, AES-256-GCM secret encryption, authenticated MixMonitor call recordings, and Fail2ban config.

## Documentation
- [ARCHITECTURE.md](./ARCHITECTURE.md)
- [DATABASE_SCHEMA.md](./DATABASE_SCHEMA.md)
- [TELEPHONY_FLOW.md](./TELEPHONY_FLOW.md)
- [DEPLOYMENT.md](./DEPLOYMENT.md)
- [IMPLEMENTATION_PLAN.md](./IMPLEMENTATION_PLAN.md)
- [TEST_RESULTS.md](./TEST_RESULTS.md)
- [PROGRESS.md](./PROGRESS.md)

## Quick Start (Local Development)
```bash
cp .env.example .env
docker compose -f docker-compose.dev.yml up -d --build
cd backend && npm install && npx prisma migrate dev && npx prisma db seed && npm run start:dev
cd frontend && npm install && npm run dev
```
Default seeded login: Company `augnexis`, Employee ID `ADMIN001` (or `EMP101`–`EMP105`, `SUP001`, `SUPER001`), Password `Augnexis@2026`.
