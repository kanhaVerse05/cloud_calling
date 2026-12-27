# Augnexis Cloud Connect — Database Schema

PostgreSQL 16 managed via Prisma ORM (`backend/prisma/schema.prisma`).
All tenant-owned tables include `companyId` with composite indexes on `(companyId, createdAt)` or `(companyId, <lookup_key>)` to guarantee fast queries and strict tenant isolation.

## Normalized Tables (35 Models)

### Core Tenancy & Identity
1. **`companies`** — Tenant organizations, operating mode (`INTERNAL_TESTING` | `PRODUCTION`), status (`ACTIVE` | `SUSPENDED`), concurrent call limit, recording retention days, timezone (`Asia/Kolkata`).
2. **`roles`** — System & tenant roles (`SUPER_ADMIN`, `COMPANY_ADMIN`, `SUPERVISOR`, `AGENT`).
3. **`permissions`** — Granular RBAC permissions (`calls:read`, `recordings:download`, `ivr:publish`, etc.).
4. **`users`** — Accounts with `employeeId`, `email`, Argon2id `passwordHash`, `roleId`, 2FA secret/enabled, active status, profile image.
5. **`departments`** — Company departments (e.g., Customer Support, Sales, Accounts) with recording override settings.
6. **`agents`** — Links `userId` to `departmentId`, `extensionId`, reporting manager, live `status` (`AVAILABLE`, `RINGING`, `ON_CALL`, `ON_HOLD`, `ACW`, `BREAK`, `OFFLINE`), `sipRegistered` boolean, and `lastStateChangeAt`.

### Telephony Provisioning & Telecom
7. **`extensions`** — Extension numbers (`100`, `101`..`105`), display name, type (`AGENT`, `CUSTOMER_TEST`, `IVR`, `QUEUE`), active flag.
8. **`sip_endpoints`** — PJSIP endpoint identity (`aor`, `authUsername`, encrypted `authPassword`, `webrtcEnabled`, `transport`, `codecs`, `context`, `contactStatus`, `registeredIp`, `lastRegisteredAt`).
9. **`sip_trunks`** — External provider SIP trunks (Mode 2): provider name, host, port, auth method, username, AES-256-GCM encrypted password, allowed provider IPs, codecs, channel limit, health status, `allowInternational`, `allowPremium`, `outboundSpendLimit`.
10. **`phone_numbers`** — DID / incoming telephone numbers mapped to a company and trunk.
11. **`inbound_routes`** — Maps DID / pattern to destination (`IVR`, `QUEUE`, `EXTENSION`, `VOICEMAIL`).
12. **`outbound_routes`** — Outbound dial prefix rules, caller ID, trunk selection, enabled flag (disabled in Mode 1).

### Visual IVR & Audio
13. **`ivr_flows`** — Named IVR flows with internal trigger extension (e.g. `1000`), draft vs published status, active version pointer.
14. **`ivr_nodes`** — React Flow nodes (`INCOMING_CALL`, `ANSWER_CALL`, `PLAY_WELCOME`, `LANGUAGE_SELECTION`, `KEYPAD_INPUT`, `DEPARTMENT_SELECTION`, `AGENT_EXTENSION`, `CALL_QUEUE`, `BUSINESS_HOURS`, `HOLIDAY_CONDITION`, `AUDIO_PLAYBACK`, `INVALID_INPUT`, `NO_INPUT_TIMEOUT`, `REPEAT_MENU`, `VOICEMAIL`, `CALL_DISCONNECT`) with position `(x, y)` and JSON `config`.
15. **`ivr_connections`** — Directed edges between `sourceNodeId` and `targetNodeId` with `sourceHandle` (e.g., digit `1`, `2`, `3`, `0`, `timeout`, `invalid`, `open`, `closed`).
16. **`ivr_versions`** — Immutable version snapshots (nodes JSON, edges JSON, compiled Asterisk dialplan, publishedBy, publishedAt) for rollback/restore.
17. **`audio_files`** — Uploaded/recorded MP3/WAV files, converted Asterisk-compatible `.wav` (8kHz/16-bit mono PCM) / `.sln16` path, duration, MIME type.

### Queues & Agent Presence
18. **`queues`** — Asterisk queue config: `name`, `asteriskQueueName`, `departmentId`, `strategy` (`ringall`, `rrmemory`, `leastrecent`, `fewestcalls`, `random`, `linear`), `ringTimeout`, `maxWaitTime`, `maxQueueSize`, `retryInterval`, `wrapUpTime`, `overflowDestination`, `mohClass`, `announcePosition`, `callbackEnabled`, `priority`, `skipBusyAgents`.
19. **`queue_members`** — Maps agents/extensions to queues with `penalty`, `paused`, `pauseReason`.
20. **`agent_sessions`** — Authenticated login sessions + rotating refresh token hash + device info + IP + expiresAt + revokedAt (also tracks login history & agent login hours).
21. **`agent_status_history`** — Immutable timeline of every agent status transition (`AVAILABLE`, `ON_CALL`, `BREAK`, `ACW`, `OFFLINE`) for login hours, break duration, and occupancy reporting.

### Calls, CDR/CEL, Recordings & Transfers
22. **`calls`** — Correlated customer call record keyed by `linkedId` (`uniqueId`, `companyId`, `callerNumber`, `destinationNumber`, `direction`, `status`, `agentId`, `extensionNumber`, `departmentId`, `queueId`, `customerId`, `startTime`, `answerTime`, `endTime`, `ringDuration`, `talkDuration`, `waitDuration`, `holdDuration`, `hangupReason`, `ivrSelection`, `dispositionId`, `notes`).
23. **`call_legs`** — Individual Asterisk channel legs linked to `callId` (`channel`, `uniqueId`, `extension`, `legType`, `startTime`, `answerTime`, `endTime`, `disposition`).
24. **`call_events`** — Raw normalized AMI/CEL event stream per call (`eventType`, `timestamp`, `payload`).
25. **`call_recordings`** — MixMonitor file metadata (`callId`, `companyId`, `filePath`, `fileSizeBytes`, `durationSec`, `format`, `retentionUntil`, `deletedAt`).
26. **`call_transfers`** — Blind and attended transfer history (`callId`, `fromAgentId`, `toExtension`, `transferType`, `transferredAt`, `status`).
27. **`call_dispositions`** — Configurable & standard dispositions (`Interested`, `Not Interested`, `Follow-up Required`, `Resolved`, `Pending`, `Complaint`, `Wrong Number`, `Callback Requested`).

### Built-in CRM
28. **`customers`** — Customer profile (`name`, `mobileNumber`, `email`, `companyName`, `address`, `tags`, `status`, `assignedAgentId`, `lastInteractionAt`, `totalCalls`).
29. **`customer_notes`** — Call-linked and standalone customer notes authored by agents.
30. **`follow_ups`** — Scheduled callbacks/follow-ups linked to customer and agent.

### Business Hours, Notifications, Audit & Settings
31. **`business_hours`** — Per-day schedule (`dayOfWeek`, `isOpen`, `openTime`, `closeTime`, `lunchStart`, `lunchEnd`, `timezone`, `afterHoursAction`, `afterHoursTarget`, `emergencyTarget`).
32. **`holidays`** — Public and custom company holidays (`name`, `date`, `isRecurring`, `routingAction`, `routingTarget`).
33. **`notifications`** — User/role-targeted alerts (missed call, queue threshold, trunk down, follow-up due).
34. **`audit_logs`** — Immutable security & compliance audit trail (login, recording playback/download, IVR publish, trunk credential update, user suspension).
35. **`system_settings`** — Key-value encrypted/typed settings per company or global (recording defaults, security limits, branding).
