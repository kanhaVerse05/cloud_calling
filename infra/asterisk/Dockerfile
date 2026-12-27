FROM debian:bookworm-slim

ENV DEBIAN_FRONTEND=noninteractive

RUN apt-get update && apt-get install -y --no-install-recommends \
    asterisk \
    asterisk-modules \
    asterisk-core-sounds-en \
    asterisk-core-sounds-en-wav \
    asterisk-moh-opsound-wav \
    openssl \
    sox \
    libsox-fmt-mp3 \
    ffmpeg \
    espeak-ng \
    curl \
    ca-certificates \
    && rm -rf /var/lib/apt/lists/*

RUN mkdir -p /etc/asterisk/generated \
    /etc/asterisk/keys \
    /var/spool/asterisk/monitor \
    /var/lib/asterisk/sounds/custom \
    /var/lib/asterisk/moh/augnexis \
    && chown -R asterisk:asterisk /etc/asterisk /var/spool/asterisk /var/lib/asterisk /var/log/asterisk

COPY config/ /etc/asterisk/
COPY generated/ /etc/asterisk/generated/
COPY entrypoint.sh /usr/local/bin/entrypoint.sh
RUN chmod +x /usr/local/bin/entrypoint.sh

EXPOSE 5060/udp 5060/tcp 5061/tcp 8089/tcp 10000-10200/udp

ENTRYPOINT ["/usr/local/bin/entrypoint.sh"]
