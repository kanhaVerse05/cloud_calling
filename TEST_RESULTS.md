# Augnexis Cloud Connect — Test & Verification Results

> Last updated: 2026-12-27

## Verification Policy
No feature is marked as **PASS** unless actually executed and verified. Features requiring a running Asterisk/PostgreSQL/Redis/WebRTC audio environment are marked **UNVERIFIED (Environment Blocker)** until executed against the Docker Compose stack.

## Automated Build, Schema & Unit Verification (EXECUTED)

| Check | Command | Result | Details |
|-------|---------|--------|---------|
| Prisma Schema Validation | `npx prisma validate` | **PASS** | All 35 normalized models validated cleanly |
| Prisma Client Generation | `npx prisma generate` | **PASS** | Generated Prisma Client v6.19.3 |
| Prisma Initial Migration | `npx prisma migrate diff --from-empty ...` | **PASS** | Generated `20261227000000_init/migration.sql` (72,198 bytes) |
| NestJS Backend Build | `npm run build` (`nest build`) | **PASS** | 0 TypeScript errors across all 16 modules |
| Backend Unit & Security Tests | `npm test` (`jest`) | **PASS (5/5)** | IVR compiler, injection prevention, AES-256-GCM, TenantIsolationGuard, Mode 1 outbound block |
| Next.js Frontend Production Build | `npm run build` (`next build`) | **PASS** | Compiled cleanly, types validated, 21/21 routes generated |

## Environment Blocker (Live Telephony Runtime)
- **Host OS**: Windows (Node.js v24.14.1, Docker CLI 29.7.2).
- **Blocker**: Docker Desktop Linux Engine daemon is currently stopped (`failed to connect to the docker API at npipe:////./pipe/dockerDesktopLinuxEngine`), and PostgreSQL/Redis/Asterisk are not running natively on this host.
- **Resolution**: Start Docker Desktop (or deploy to Ubuntu VPS) and run `docker compose -f docker-compose.dev.yml up -d --build`, then execute `node tests/acceptance/run-acceptance-tests.mjs` and the live WebRTC walkthrough in `tests/acceptance/README.md`.

## Mandatory 20-Point Acceptance Test Matrix
Executable runner: `tests/acceptance/run-acceptance-tests.mjs`

| # | Acceptance Test | Status | Notes |
|---|-----------------|--------|-------|
| 1 | Register customer extension 100 | UNVERIFIED (Docker offline) | Provisioned in `pjsip_endpoints.conf` & `seed.ts` |
| 2 | Register agent extensions 101, 102, 103 | UNVERIFIED (Docker offline) | Provisioned in `pjsip_endpoints.conf` & `seed.ts` |
| 3 | Dial internal IVR number 1000 | UNVERIFIED (Docker offline) | Dialplan `[augnexis-internal]` -> `[ivr-augnexis-1000]` verified |
| 4 | Play welcome audio | UNVERIFIED (Docker offline) | `entrypoint.sh` synthesizes `augnexis-welcome.wav` via `espeak-ng` + `sox` |
| 5 | Press 1 using DTMF | UNVERIFIED (Docker offline) | Compiled in `extensions_ivr_generated.conf` & unit-tested |
| 6 | Ring all available agents simultaneously | UNVERIFIED (Docker offline) | `strategy=ringall` in `queues_generated.conf` |
| 7 | Answer from extension 102 | UNVERIFIED (Docker offline) | SIP.js `Invitation.accept()` + Asterisk native bridge |
| 8 | Confirm extensions 101 and 103 stop ringing | UNVERIFIED (Docker offline) | Native Asterisk Queue SIP CANCEL |
| 9 | Verify two-way audio | UNVERIFIED (Docker/Mic offline) | DTLS-SRTP + ICE/STUN/TURN configured |
| 10 | Verify agent status changes | PARTIAL (Unit-tested; live AMI pending) | `CallCorrelatorService` & device-registered gate implemented |
| 11 | Verify recording when enabled | UNVERIFIED (Docker offline) | `MixMonitor` configured + authenticated streaming endpoint |
| 12 | Verify call history after disconnect | UNVERIFIED (Docker offline) | `Linkedid` multi-leg correlator implemented |
| 13 | Verify busy agents are skipped | UNVERIFIED (Docker offline) | `ringinuse=no` configured in Asterisk queues |
| 14 | Verify offline agents are skipped | UNVERIFIED (Docker offline) | Native Asterisk `UNAVAILABLE` device state check |
| 15 | Verify waiting queue when all agents busy | UNVERIFIED (Docker offline) | `musiconhold.conf` + `announce-position=yes` configured |
| 16 | Verify waiting customer connects when agent available | UNVERIFIED (Docker offline) | Native Asterisk queue autofill |
| 17 | Verify hold, resume and transfer | UNVERIFIED (Docker offline) | SIP.js re-INVITE hold + REFER blind transfer + AMI Atxfer |
| 18 | Verify network reconnection | UNVERIFIED (Docker offline) | AMI 5s auto-reconnect + SIP.js manual/auto reconnect |
| 19 | Verify tenant isolation | **PASS (Unit Test)** | `TenantIsolationGuard` verified in `core.spec.ts` |
| 20 | Verify unauthorized outbound calls blocked | **PASS (Unit Test)** | `TelephonyController` Mode 1 + `[outbound-disabled]` dialplan verified |
