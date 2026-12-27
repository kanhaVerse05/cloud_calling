# Augnexis Cloud Connect — Mandatory 20-Point Acceptance Test Protocol

## Prerequisites
1. Start the infrastructure stack:
   ```bash
   docker compose -f docker-compose.dev.yml up -d --build
   ```
2. Run Prisma migrations & seed:
   ```bash
   cd backend && npx prisma migrate dev && npx prisma db seed
   ```
3. Start Backend (`npm run start:dev`) and Frontend (`npm run dev`).
4. Run the automated API & security verification script:
   ```bash
   node tests/acceptance/run-acceptance-tests.mjs
   ```

## Live WebRTC Telephony Walkthrough (Tests #1–#18)
1. **Register Extensions (Tests #1 & #2)**:
   - Open 4 browser profiles/windows at `http://localhost:3000/login` (Company: `augnexis`, Password: `Augnexis@2026`):
     - Window A: `EMP101` (Ext `101`)
     - Window B: `EMP102` (Ext `102`)
     - Window C: `EMP103` (Ext `103`)
     - Window D: Test Customer Ext `100` (via SIP.js or Linphone/MicroSIP against `localhost:5060` / `wss://localhost:8089/ws`, password `AugnexisTest100!`)
   - Verify topbar SIP badge turns green (`REGISTERED`) in all windows and Supervisor Live Monitor shows agents `101`, `102`, `103` as **Available (Green)**.
2. **Dial IVR 1000 & Press 1 (Tests #3, #4, #5, #6)**:
   - From Ext `100`, dial `1000`.
   - Confirm welcome audio plays: *"Welcome to Augnexis Technologies. Press 1 for Customer Support..."*
   - Press DTMF `1`.
   - Confirm Incoming Call Popup rings **simultaneously** on `101`, `102`, and `103` (Ring All).
3. **Answer from 102 & Verify Race-Free Cancel (Tests #7, #8, #9, #10)**:
   - Click green **Answer** on Ext `102`.
   - Confirm `101` and `103` immediately stop ringing and remain `AVAILABLE`.
   - Confirm `102` transitions to `ON_CALL` (Red) in Supervisor Live Monitor.
   - Verify two-way WebRTC audio between `100` and `102`.
4. **Recording & Correlated Call History (Tests #11 & #12)**:
   - End the call.
   - Open **Recordings** -> confirm recording exists and plays/downloads only via authenticated endpoint.
   - Open **Call History** -> confirm ONE correlated call record exists with `talkDuration`, `waitDuration`, and `ivrSelection = 1`.
5. **Skip Busy & Offline Agents (Tests #13 & #14)**:
   - Keep `102` on a call, log out `103` (Offline), keep `101` Available.
   - Dial `1000` -> Press `1` -> confirm ONLY `101` rings.
6. **Waiting Queue & Auto-Connect (Tests #15 & #16)**:
   - Place all online agents on active calls/Break.
   - Dial `1000` -> Press `1` -> confirm caller hears hold music + position announcement and appears as `WAITING` on Live Calls.
   - End call on `101` -> confirm waiting caller immediately rings `101`.
7. **Hold, Resume, Transfer & Reconnection (Tests #17 & #18)**:
   - Click **Hold** -> confirm MOH plays; click **Resume** -> audio resumes.
   - Enter `103` in Transfer box -> click **Blind Transfer** -> confirm call bridges to `103`.
   - Toggle network offline/online -> click **Reconnect SIP** -> confirm re-registration.
