# Augnexis Cloud Connect — Telephony & Call Flow Architecture

## 1. Operating Modes

### Mode 1: Internal Testing (Default Out-of-the-Box)
No external SIP trunk or PSTN provider is required.
- **Test Customer Extension**: `100` (WebRTC via SIP.js or softphone)
- **Agent Extensions**: `101` (Agent One), `102` (Agent Two), `103` (Agent Three), `104` (Agent Four), `105` (Agent Five)
- **Test IVR Number**: `1000` (Augnexis Technologies Main IVR)
- **Outbound PSTN**: Strictly blocked in Asterisk dialplan (`[outbound-disabled]`).

### Mode 2: Production Telephony
- Authorized telecom provider SIP trunk configured via **Telecom Settings**.
- Provider DIDs routed via `[from-pstn-trunk]` -> Inbound Route -> IVR / Queue / Business Hours.
- Provider-approved Caller ID applied on `[outbound-authorized]` with concurrent call limit, spend limit, and international/premium-rate prefix blocking.
- Existing business mobile numbers can forward calls to the provider-issued DID where supported by the carrier (never directly to a VPS IP).

## 2. End-to-End Customer Support Call Flow (Ring All ACD)

```
1. Customer (Ext 100 or DID) dials 1000
        │
        ▼
2. Asterisk [augnexis-ivr-1000]
   ├─ Business Hours & Holiday check (via AGI/HTTP or dialplan GotoIfTime)
   ├─ Answer()
   ├─ MixMonitor() starts if company/dept recording enabled (with optional announcement)
   └─ Background(augnexis/welcome-menu)
      "Welcome to Augnexis Technologies.
       Press 1 for Customer Support.
       Press 2 for Sales.
       Press 3 for Accounts.
       Press 0 to speak with an executive."
        │
        ▼ Customer presses DTMF '1'
3. Asterisk routes to Queue(q-augnexis-support,tT,,,300)
   - Strategy: ringall
   - ringinuse: no (skips BUSY agents)
   - Members: PJSIP/101, PJSIP/102, PJSIP/103, PJSIP/104, PJSIP/105
   - State check by Asterisk native Queue engine:
     • 101: NOT_INUSE (Available)  -> RINGS
     • 102: INUSE (Busy)           -> SKIPPED
     • 103: NOT_INUSE (Available)  -> RINGS
     • 104: UNAVAILABLE (Offline)  -> SKIPPED
     • 105: NOT_INUSE (Available)  -> RINGS
        │
        ▼
4. Real-Time AMI Events -> NestJS Backend -> Socket.IO -> Dashboard
   - `QueueCallerJoin`: Call enters WAITING state; Waiting Calls KPI increments.
   - `DialBegin` (101, 103, 105): Agents 101, 103, 105 marked RINGING; Incoming Call Popup triggers with CRM customer lookup.
        │
        ▼ Agent 103 clicks "Answer" in WebRTC Softphone
5. Asterisk Bridges Customer <-> PJSIP/103
   - Asterisk immediately sends SIP CANCEL to 101 and 105 (race-free native lock; impossible for two agents to answer).
   - `AgentConnect` AMI event fires:
     • Agent 103 -> ON_CALL (timer starts)
     • Agents 101, 105 -> AVAILABLE
     • Call -> ANSWERED
     • Recording active indicator -> ON
     • All Supervisor & Admin dashboards update in real time.
        │
        ▼ If All Agents Busy:
6. Waiting Queue
   - Customer hears configured Music on Hold (`musiconhold.conf`)
   - Periodic queue position announcement (`announce-position=yes`, `announce-frequency=30`)
   - As soon as any agent transitions to `NOT_INUSE` and unpaused, Asterisk immediately dispatches the waiting caller.
        │
        ▼ Call Ends (`Hangup` AMI event)
7. Post-Call Processing
   - `CallCorrelatorService` finalizes `endTime`, `ringDuration`, `talkDuration`, `waitDuration`, `holdDuration`, `hangupReason`.
   - Recording metadata saved to `call_recordings` (authenticated playback only).
   - Agent enters `ACW` (After Call Work) for configured `wrapUpTime`, then returns to `AVAILABLE`.
```

## 3. WebRTC Media & Signaling Path
- **Signaling**: Browser (`SIP.js`) -> `wss://<domain>/ws` -> Nginx -> Asterisk HTTP/WSS (`8089`).
- **Media**: Browser ICE candidates <-> Coturn (`3478`/`5349`) <-> Asterisk RTP (`10000-20000/udp`) encrypted end-to-end with **DTLS-SRTP** (`media_encryption=dtls`, `ice_support=yes`, `rtcp_mux=yes`, `webrtc=yes`).
- **Codecs**: `opus`, `ulaw`, `alaw` (with Asterisk transcoding for recordings and PSTN trunks).
