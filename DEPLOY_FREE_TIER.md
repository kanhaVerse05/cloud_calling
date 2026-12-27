# Free-Tier Testing Deployment Guide (Supabase + Render + Vercel)

Use this setup to test the complete **Augnexis Cloud Connect** SaaS platform (UI, Auth, RBAC, Agents, IVR Builder, Queues, CRM, Reports, Business Hours, Telecom Settings) on free hosting before migrating to a VPS for full Asterisk telephony.

> **Important Note on Asterisk & WebRTC Audio**:
> Free PaaS platforms (Vercel & Render) only expose HTTP/HTTPS ports and do **not** allow raw UDP ports (`10000-20000/udp` for RTP audio and `3478/udp` for Coturn).
> - **SaaS Platform (Frontend + Backend + PostgreSQL)**: Runs 100% on **Vercel + Render + Supabase** for free.
> - **Live Asterisk Calling (WebRTC Audio + Queues)**: Run Asterisk either on a **free Oracle Cloud Ubuntu VM**, your **local PC via Docker Desktop**, or your **final Ubuntu VPS** (`DEPLOYMENT.md`).

---

## Step 1: Database on Supabase (Free)
1. Go to [supabase.com](https://supabase.com) and create a new project (`augnexis-cloud-connect`).
2. Go to **Project Settings -> Database -> Connection String -> URI**.
3. Copy the **Session Pooler** (port `5432`, IPv4 compatible with Render!) URI:
   ```
   postgresql://postgres.<project-ref>:<DB_PASSWORD>@aws-0-<region>.pooler.supabase.com:5432/postgres?sslmode=require
   ```
4. Push the schema & seed initial data once from your local machine (or Render shell):
   ```bash
   cd backend
   set DATABASE_URL="postgresql://postgres.<project-ref>:<DB_PASSWORD>@aws-0-<region>.pooler.supabase.com:5432/postgres?sslmode=require"
   npx prisma migrate deploy
   npx prisma db seed
   ```
   *(Seeds `Augnexis Technologies`, `ADMIN001`, `SUP001`, `SUPER001`, Agents `101`–`105`, Customer `100`, Queues, IVR `1000`, Business Hours).*

---

## Step 2: Backend (NestJS + Socket.IO) on Render (Free)
1. Push `augnexis-cloud-connect` to GitHub.
2. In [render.com](https://render.com), click **New -> Blueprint** (uses `render.yaml`) OR **New -> Web Service**:
   - **Root Directory**: `backend`
   - **Build Command**: `npm ci && npx prisma generate && npm run build`
   - **Start Command**: `npx prisma migrate deploy && node dist/main.js`
3. Set Environment Variables on Render:
   - `NODE_ENV` = `production`
   - `BACKEND_PORT` = `10000` *(Render default port)*
   - `DATABASE_URL` = *(Your Supabase Session Pooler URI)*
   - `CORS_ORIGIN` = `https://<your-vercel-app>.vercel.app`
   - `JWT_ACCESS_SECRET` = *(random 64-char hex)*
   - `JWT_REFRESH_SECRET` = *(random 64-char hex)*
   - `ENCRYPTION_KEY` = *(random 64-char hex)*
   - *(Redis is optional on free tier — the backend automatically uses its built-in in-memory cache fallback if Redis is not configured, or you can plug in Upstash Free Redis).*
4. Copy your Render backend URL, e.g.: `https://augnexis-cloud-connect-api.onrender.com`.

---

## Step 3: Frontend (Next.js) on Vercel (Free)
1. In [vercel.com](https://vercel.com), click **Add New -> Project** and import your GitHub repo.
2. Set **Root Directory** to `frontend`.
3. Add Environment Variables:
   - `NEXT_PUBLIC_API_URL` = `https://augnexis-cloud-connect-api.onrender.com/api/v1`
   - `NEXT_PUBLIC_WS_URL` = `https://augnexis-cloud-connect-api.onrender.com`
   - `NEXT_PUBLIC_SIP_WSS_URL` = `wss://<your-asterisk-host>:8089/ws` *(set when Asterisk is live on VPS / Oracle Free VM / local Docker)*
   - `NEXT_PUBLIC_SIP_DOMAIN` = `<your-asterisk-host>`
   - `NEXT_PUBLIC_STUN_URL` = `stun:stun.l.google.com:19302`
4. Click **Deploy**!
5. Update `CORS_ORIGIN` on Render with your final Vercel URL (`https://your-app.vercel.app`).

---

## Step 4: Login & Test
Open your Vercel URL and sign in:
- **Company Workspace**: `augnexis`
- **Employee ID**: `ADMIN001` (Admin), `SUP001` (Supervisor), `EMP101`–`EMP105` (Agents), `SUPER001` (Super Admin)
- **Password**: `Augnexis@2026`

## Step 5: Moving to Production Ubuntu VPS Later
When you are ready for live WebRTC calling, Ring All queues, IVR audio playback, and MixMonitor call recordings:
- Follow `DEPLOYMENT.md` to run `docker compose up -d --build` on your Ubuntu VPS (or Coolify).
- You can either keep Supabase as your DB or migrate to the bundled PostgreSQL container via `pg_dump` / `psql`.
