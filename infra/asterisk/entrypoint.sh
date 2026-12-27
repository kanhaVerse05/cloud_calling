#!/usr/bin/env bash
set -euo pipefail

PUBLIC_IP="${PUBLIC_IP:-127.0.0.1}"
DOMAIN="${DOMAIN:-localhost}"
AMI_USERNAME="${AMI_USERNAME:-augnexis_ami}"
AMI_PASSWORD="${AMI_PASSWORD:-augnexis_ami_secret}"
ARI_USERNAME="${ARI_USERNAME:-augnexis_ari}"
ARI_PASSWORD="${ARI_PASSWORD:-augnexis_ari_secret}"
RTP_PORT_START="${RTP_PORT_START:-10000}"
RTP_PORT_END="${RTP_PORT_END:-20000}"

mkdir -p /etc/asterisk/keys /etc/asterisk/generated /var/spool/asterisk/monitor /var/lib/asterisk/sounds/custom

# Generate self-signed TLS cert for WebRTC WSS & DTLS-SRTP if none mounted
if [ ! -f /etc/asterisk/keys/asterisk.pem ]; then
  openssl req -x509 -nodes -newkey rsa:2048 \
    -keyout /etc/asterisk/keys/asterisk.key \
    -out /etc/asterisk/keys/asterisk.crt \
    -days 365 \
    -subj "/CN=${DOMAIN}/O=Augnexis Cloud Connect"
  cat /etc/asterisk/keys/asterisk.crt /etc/asterisk/keys/asterisk.key > /etc/asterisk/keys/asterisk.pem
fi

# Render runtime credentials & NAT addresses into config files
sed -i "s|__PUBLIC_IP__|${PUBLIC_IP}|g" /etc/asterisk/pjsip.conf
sed -i "s|__AMI_USERNAME__|${AMI_USERNAME}|g" /etc/asterisk/manager.conf
sed -i "s|__AMI_PASSWORD__|${AMI_PASSWORD}|g" /etc/asterisk/manager.conf
sed -i "s|__ARI_USERNAME__|${ARI_USERNAME}|g" /etc/asterisk/ari.conf
sed -i "s|__ARI_PASSWORD__|${ARI_PASSWORD}|g" /etc/asterisk/ari.conf
sed -i "s|__RTP_START__|${RTP_PORT_START}|g" /etc/asterisk/rtp.conf
sed -i "s|__RTP_END__|${RTP_PORT_END}|g" /etc/asterisk/rtp.conf

# Synthesize default Augnexis IVR welcome & prompt audio (8kHz 16-bit mono WAV) if absent
if [ ! -f /var/lib/asterisk/sounds/custom/augnexis-welcome.wav ]; then
  espeak-ng -s 145 -w /tmp/welcome_raw.wav \
    "Welcome to Augnexis Technologies. Press 1 for Customer Support. Press 2 for Sales. Press 3 for Accounts. Press 0 to speak with an executive."
  sox /tmp/welcome_raw.wav -r 8000 -c 1 -b 16 /var/lib/asterisk/sounds/custom/augnexis-welcome.wav
  rm -f /tmp/welcome_raw.wav
fi

if [ ! -f /var/lib/asterisk/sounds/custom/augnexis-recording-notice.wav ]; then
  espeak-ng -s 150 -w /tmp/rec_raw.wav "This call may be recorded for quality and training purposes."
  sox /tmp/rec_raw.wav -r 8000 -c 1 -b 16 /var/lib/asterisk/sounds/custom/augnexis-recording-notice.wav
  rm -f /tmp/rec_raw.wav
fi

if [ ! -f /var/lib/asterisk/sounds/custom/augnexis-after-hours.wav ]; then
  espeak-ng -s 145 -w /tmp/ah_raw.wav "Thank you for calling Augnexis Technologies. Our office is currently closed. Please call back during business hours."
  sox /tmp/ah_raw.wav -r 8000 -c 1 -b 16 /var/lib/asterisk/sounds/custom/augnexis-after-hours.wav
  rm -f /tmp/ah_raw.wav
fi

# Ensure generated include files exist so Asterisk boots cleanly
touch /etc/asterisk/generated/pjsip_endpoints.conf \
      /etc/asterisk/generated/pjsip_trunks.conf \
      /etc/asterisk/generated/queues_generated.conf \
      /etc/asterisk/generated/extensions_ivr_generated.conf

chown -R asterisk:asterisk /etc/asterisk /var/spool/asterisk /var/lib/asterisk /var/log/asterisk

exec asterisk -f -vvv -U asterisk -G asterisk
