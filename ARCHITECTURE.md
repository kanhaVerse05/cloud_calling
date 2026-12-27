# Augnexis Cloud Connect — System Architecture

## 1. Overview
**Augnexis Cloud Connect** is a self-hosted, multi-tenant enterprise Cloud Telephony, IVR, and Automatic Call Distribution (ACD) platform built on **Asterisk 22 LTS (PJSIP)**, **NestJS**, **PostgreSQL (Prisma)**, **Redis**, **Socket.IO**, **Coturn**, and **Next.js + SIP.js**.

Zero third-party cloud telephony APIs (no Twilio, Exotel, Knowlarity, or MyOperator) are used. All call control, media routing, queuing, recording, and tenant data reside on infrastructure controlled by the operator.

## 2. High-Level Component Architecture

```
                         ┌─────────────────────────────────────┐
                         │   Agent / Supervisor / Admin UI     │
                         │   Next.js 15 + Tailwind + ReactFlow │
                         │   SIP.js (WebRTC) + Socket.IO       │
                         └──────────┬──────────────┬───────────┘
                                    │ HTTPS / WSS  │ WSS (SIP/SDP)
                                    ▼              │ + DTLS-SRTP (UDP)
                         ┌──────────────────┐      │
                         │   Nginx Proxy    │      ▼
                         │ (TLS Termination)│  ┌──────────────────────┐
                         └──┬───────────┬───┘  │ Coturn (STUN/TURN)   │
                            │           │      │ UDP/TCP 3478, 5349   │
                    API/WS  │           │ WSS  └──────────┬───────────┘
                            ▼           ▼                 │ ICE/DTLS-SRTP
                 ┌─────────────────┐  ┌───────────────────▼──────────────┐
                 │ NestJS Backend  │  │     Asterisk 22 LTS (PJSIP)      │
                 │ - Auth (Argon2) │◄─┼─► AMI (TCP 5038, Private Net)    │
                 │ - RBAC & Tenant │◄─┼─► ARI (HTTP 8088, Private Net)   │
                 │ - IVR Compiler  │  │ - Native Queues (Ring All, etc.) │
                 │ - Provisioning  │  │ - MixMonitor Call Recording      │
                 │ - Call Correl.  │  │ - CDR / CEL Event Generation     │
                 │ - Socket.IO GW  │  │ - RTP 10000-20000/udp (Direct)   │
                 └────┬───────┬────┘  └───────────────────┬──────────────┘
                      │       │                           │ Mode 2 Only
            ┌─────────▼──┐  ┌─▼──────────┐        ┌───────▼────────────┐
            │ PostgreSQL │  │   Redis    │        │ Authorized Telecom │
            │  (Prisma)  │  │ Pub/Sub &  │        │ SIP Trunk (PSTN)   │
            │ 35 Tables  │  │ Live State │        └────────────────────┘
            └────────────┘  └────────────┘
```

## 3. Core Design Principles

1. **Asterisk as Telephony Source of Truth**:
   - Queue distribution (`Ring All`, `rrmemory`, `leastrecent`, `fewestcalls`, `random`, `linear`), simultaneous ringing cancellation, hold music, waiting position announcements, and call recordings (`MixMonitor`) are executed natively by Asterisk.
   - The NestJS backend consumes real-time AMI events (`DeviceStateChange`, `Newchannel`, `DialBegin`, `QueueCallerJoin`, `AgentConnect`, `BridgeEnter`, `Hold`, `Unhold`, `BlindTransfer`, `AttendedTransfer`, `Hangup`) to synchronize PostgreSQL, Redis, and Socket.IO clients.
2. **Strict Device-Registered Availability Gate**:
   - An agent is NEVER marked `AVAILABLE` solely because they logged into the web dashboard.
   - The backend verifies that the agent's PJSIP endpoint has `ContactStatus: Reachable` / `DeviceState: NOT_INUSE` before allowing `AVAILABLE` state and unpausing the agent in Asterisk queues.
3. **Controlled Configuration Provisioning (Zero Injection)**:
   - The dashboard never executes arbitrary shell commands or accepts raw Asterisk config.
   - The `ProvisioningService` and `IvrCompilerService` validate all inputs against strict schemas/allowlists, render deterministic `.conf` fragments to a shared volume (`/etc/asterisk/generated/`), and issue controlled AMI `Command` reloads (`pjsip reload`, `dialplan reload`, `queue reload all`).
4. **Multi-Tenant Isolation**:
   - Every tenant-owned record carries `companyId`.
   - JWT payloads bind `companyId` and `role`; NestJS `TenantGuard` enforces row-level scoping on all queries.
   - Asterisk endpoints and dialplan contexts are namespaced by company slug/ID (e.g., `ctx-company-<id>-ivr`, `q-<companyId>-support`), while Mode 1 Internal Testing maps extensions `100`–`105` and IVR `1000` cleanly for immediate verification.
5. **Multi-Leg Call Correlation**:
   - Asterisk creates separate channels per leg (caller leg, queue member dial legs, transfer legs) sharing a `Linkedid`.
   - `CallCorrelatorService` groups legs by `linkedId` into a single parent `Call` record with child `CallLeg` and `CallEvent` records, ensuring accurate KPI counts.
6. **Multi-Tab Softphone Protection**:
   - The browser softphone uses `BroadcastChannel` leader election (`augnexis-softphone-lock`) so only one browser tab maintains the active SIP.js WebRTC registration and rings on incoming calls, while secondary tabs mirror state cleanly.
7. **Security-First Networking**:
   - AMI (5038) and ARI (8088) are bound strictly to the internal Docker bridge network and never exposed to the public internet.
   - Anonymous SIP (`allowguest=no`) and unauthorized outbound dialing are disabled by default.
   - Telecom provider secrets are encrypted at rest with AES-256-GCM.
   - Call recordings are stored outside web roots and streamed only through authenticated, tenant-checked, audit-logged NestJS endpoints.
