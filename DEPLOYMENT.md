# Augnexis Cloud Connect — Deployment & Operations Guide

## 1. Prerequisites (Ubuntu 22.04 / 24.04 VPS or Local Docker Desktop)
- Docker Engine 24+ & Docker Compose v2+
- Minimum 2 vCPU, 4 GB RAM, 40 GB SSD (for Asterisk + PostgreSQL + Redis + Coturn + Next.js + NestJS)
- A domain name pointing to your VPS public IP (e.g., `connect.augnexis.com`) for WebRTC WSS TLS certificates.

## 2. Required Firewall Ports (UFW / Cloud Security Group)

> **CRITICAL**: SIP and RTP media traffic MUST bypass HTTP reverse proxies and reach Asterisk/Coturn directly. AMI (`5038`) and ARI (`8088`) MUST NEVER be opened to the public internet.

| Port | Protocol | Service | Exposure |
|------|----------|---------|----------|
| `80` | TCP | Nginx (HTTP -> HTTPS redirect & ACME) | Public |
| `443` | TCP | Nginx (Dashboard, API, Socket.IO, WSS `/ws`) | Public |
| `5060` | UDP/TCP | Asterisk PJSIP (Mode 2 SIP Trunk) | Restrict to Telecom Provider IPs |
| `5061` | TCP | Asterisk PJSIP TLS | Restrict to Telecom Provider IPs |
| `10000-20000` | UDP | Asterisk RTP / DTLS-SRTP Media | Public (required for WebRTC/SIP audio) |
| `3478` | UDP/TCP | Coturn STUN/TURN | Public |
| `5349` | TCP/UDP | Coturn TURNS (TLS) | Public |
| `49152-65535` | UDP | Coturn TURN Relay Ports | Public |
| `5038` | TCP | Asterisk AMI | **PRIVATE DOCKER NETWORK ONLY** |
| `8088` | TCP | Asterisk ARI | **PRIVATE DOCKER NETWORK ONLY** |
| `5432` | TCP | PostgreSQL | **PRIVATE DOCKER NETWORK ONLY** |
| `6379` | TCP | Redis | **PRIVATE DOCKER NETWORK ONLY** |

### UFW Setup Example
```bash
sudo ufw default deny incoming
sudo ufw default allow outgoing
sudo ufw allow 22/tcp
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw allow 10000:20000/udp
sudo ufw allow 3478/tcp
sudo ufw allow 3478/udp
sudo ufw allow 5349/tcp
sudo ufw allow 49152:65535/udp
# Mode 2 only: restrict SIP 5060 to your telecom provider IP
# sudo ufw allow from <PROVIDER_IP> to any port 5060 proto udp
sudo ufw enable
```

## 3. Environment Configuration
```bash
cp .env.example .env
```
Configure the following critical variables in `.env`:
- `PUBLIC_IP` — Your VPS public IPv4 address (used by Asterisk PJSIP `external_media_address`/`external_signaling_address` and Coturn `external-ip`).
- `DOMAIN` — Your FQDN (e.g., `connect.augnexis.com`).
- `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `ENCRYPTION_KEY` (32-byte hex for AES-256-GCM).
- `AMI_PASSWORD`, `ARI_PASSWORD`, `TURN_SECRET`, `POSTGRES_PASSWORD`, `REDIS_PASSWORD`.

## 4. Development Startup (Local Machine with Docker Desktop)
```bash
docker compose -f docker-compose.dev.yml up -d --build
cd backend && npm install && npx prisma migrate dev && npx prisma db seed && npm run start:dev
cd frontend && npm install && npm run dev
```

## 5. Production Startup (Ubuntu VPS)
1. Provision SSL certificates via Certbot (Let's Encrypt):
   ```bash
   sudo certbot certonly --standalone -d connect.augnexis.com
   ```
   Mount `/etc/letsencrypt/live/connect.augnexis.com/` into `infra/nginx/ssl` and Asterisk TLS volume.
2. Start the full production stack:
   ```bash
   docker compose up -d --build
   docker compose exec backend npx prisma migrate deploy
   docker compose exec backend npx prisma db seed
   ```

## 6. Coolify Deployment Instructions
Coolify supports Docker Compose services natively:
1. Push this repository to GitHub/GitLab.
2. In Coolify, create a **New Resource -> Docker Compose** pointing to `docker-compose.yml`.
3. Set all environment variables from `.env.example` in Coolify's Environment tab.
4. For the `asterisk` and `coturn` services, keep `network_mode: host` (or explicit UDP port mappings) so RTP `10000-20000/udp` and STUN/TURN bypass Coolify's Traefik proxy.
5. Map `frontend` (`:3000`), `backend` (`:4000`), and Asterisk WSS (`:8089` at `/ws`) through Coolify's TLS domain or the bundled Nginx service.

## 7. Database Backup & Restore
```bash
# Backup
docker compose exec -T postgres pg_dump -U augnexis augnexis_connect | gzip > backup_$(date +%F_%H%M).sql.gz

# Restore
gunzip -c backup_2026-12-27_1200.sql.gz | docker compose exec -T postgres psql -U augnexis augnexis_connect
```

## 8. Troubleshooting
- **No audio / one-way audio on WebRTC**: Verify `PUBLIC_IP` in `.env`, confirm UDP `10000-20000` is open in both UFW and cloud provider security group, and verify `coturn` credentials match `NEXT_PUBLIC_TURN_*`.
- **SIP.js fails to register (`WebSocket connection failed`)**: Ensure Nginx proxies `/ws` with `Upgrade` and `Connection: upgrade` headers to Asterisk `8088/8089`, and browser trusts the SSL certificate (in local dev, accept the self-signed cert at `https://localhost:8089/ws` first).
- **Agent logged in but cannot go Available**: Confirm the agent's SIP status pill shows `Registered`. The backend enforces Asterisk PJSIP registration before allowing `AVAILABLE`.
- **Fail2ban**: Copy `infra/fail2ban/asterisk.jail.conf` to `/etc/fail2ban/jail.d/asterisk.conf` and restart `fail2ban` to block SIP brute-force attempts.
