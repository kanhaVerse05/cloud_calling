# Augnexis Cloud Connect — Implementation Plan

## Phase 1: Foundation, Database, Auth & Asterisk Provisioning
- [x] Inspect local workspace and environment (Node 24, Docker CLI installed, Docker daemon offline — documented).
- [ ] Write core architecture, database, telephony, deployment, and tracking documentation.
- [ ] Configure Asterisk 22 LTS Docker image + PJSIP WebRTC, AMI, ARI, Queues, Dialplan, MixMonitor, Coturn, Nginx, Fail2ban, and Docker Compose (`dev` & `prod`).
- [ ] Implement normalized 35-table Prisma schema (`backend/prisma/schema.prisma`) + initial SQL migration + seed script (Augnexis Technologies, Super Admin, Company Admin, Supervisor, Agents 101–105, Customer 100, Support/Sales/Accounts queues, IVR 1000).
- [ ] Implement NestJS Auth module: Argon2id password hashing, JWT access + rotating refresh tokens, 2FA (TOTP), device/session management, login history, rate limiting, RBAC, tenant isolation, and audit logs.
- [ ] Implement Companies, Users, Departments, and Agents modules with automatic secure SIP credential provisioning.

## Phase 2: WebRTC Softphone, SIP Registration & Live Agent Availability
- [ ] Implement NestJS AMI (`AmiService`) and ARI (`AriService`) real-time clients with auto-reconnect.
- [ ] Implement real-time Agent State Machine requiring PJSIP endpoint registration before `AVAILABLE`.
- [ ] Implement Socket.IO `RealtimeGateway` with tenant-scoped rooms.
- [ ] Implement persistent Next.js `SoftphoneProvider` using `SIP.js` (WSS, DTLS-SRTP, ICE/STUN/TURN, BroadcastChannel single-tab lock, audio device selection, microphone permission handling, browser notifications, auto-reconnect).

## Phase 3: IVR Engine, DTMF, Call Queues & Ring All ACD
- [ ] Implement `IvrCompilerService` (validated React Flow JSON -> Asterisk dialplan) and `ProvisioningService` (PJSIP/Queue/Dialplan writer + AMI reload).
- [ ] Configure Asterisk native queues with `strategy=ringall` default, `ringinuse=no`, hold music, position announcements, wrap-up time, overflow, and agent pause/unpause.
- [ ] Implement Queue management API and Asterisk queue synchronization.

## Phase 4: Admin Dashboard, Live Monitoring, Recordings & Call History
- [ ] Implement `CallCorrelatorService` (correlates `Linkedid`/`Uniqueid` into `Call`, `CallLeg`, `CallEvent`).
- [ ] Implement Analytics service calculating all 14 KPIs, hourly volume, department performance, agent leaderboard, and call distribution strictly from real DB call events.
- [ ] Implement Authenticated Call Recording streaming/download, retention cleanup, storage monitoring, and access audit logs.
- [ ] Build Enterprise SaaS Dashboard, Supervisor Live Call Monitor + Agent Status Grid, Incoming Call Popup + Active Call Workspace, Call History, and Recordings UI.

## Phase 5: Visual IVR Builder, CRM, Reports, Business Hours & Transfers
- [ ] Build React Flow drag-and-drop Visual IVR Builder supporting all 16 node types, MP3/WAV upload & microphone recording, draft/publish, and version history/restore.
- [ ] Implement Customer CRM (auto-lookup on incoming call, quick-create, tags, notes, follow-ups, call dispositions).
- [ ] Implement Business Hours & Holidays (default `Asia/Kolkata`, lunch break, after-hours routing).
- [ ] Implement Reports module with CSV and Excel (`.xlsx`) export.
- [ ] Implement Blind & Attended Transfers, Hold/Resume, Mute/Unmute, and DTMF keypad.

## Phase 6: Security Hardening, Telecom Mode 1/2 & Verification
- [ ] Implement Telecom Settings module (Mode 1 Internal Testing vs Mode 2 Production SIP Trunks, AES-256-GCM encrypted credentials, DIDs, inbound/outbound routes, concurrent/spend limits, international/premium call blocks).
- [ ] Build automated 20-point acceptance test suite (`tests/acceptance/run-acceptance-tests.mjs`).
- [ ] Execute TypeScript compilation, Prisma validation, NestJS unit/integration tests, and Next.js production build; record verified vs environment-blocked results in `TEST_RESULTS.md`.
