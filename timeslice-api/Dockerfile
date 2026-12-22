FROM node:22-bookworm-slim

ENV NODE_ENV=production \
    PORT=3000 \
    HOST=0.0.0.0 \
    DATA_DIR=/app/data/downloads \
    PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

# Instala Python 3, FFmpeg (inclui ffprobe), certificados SSL e yt-dlp atualizado
RUN set -eu && apt-get update && apt-get install -y --no-install-recommends \
      python3 \
      ffmpeg \
      ca-certificates \
      curl \
    && curl -fsSL https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp -o /usr/local/bin/yt-dlp \
    && curl -fsSL https://github.com/yt-dlp/yt-dlp/releases/latest/download/SHA2-256SUMS -o /tmp/SHA2-256SUMS \
    && EXPECTED_SHA="$(grep -E '^[a-f0-9]{64}[[:space:]]+yt-dlp$' /tmp/SHA2-256SUMS | awk '{print $1}' | head -n 1)" \
    && test -n "$EXPECTED_SHA" \
    && echo "${EXPECTED_SHA}  /usr/local/bin/yt-dlp" | sha256sum -c - \
    && chmod a+rx /usr/local/bin/yt-dlp \
    && rm -f /tmp/SHA2-256SUMS \
    && python3 --version \
    && yt-dlp --version \
    && ffmpeg -version | head -n 1 \
    && ffprobe -version | head -n 1 \
    && apt-get purge -y --auto-remove curl \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY package.json package-lock.json* ./
RUN npm install --omit=dev && npm cache clean --force

COPY server.js ./
COPY src ./src
RUN mkdir -p /app/data/downloads && chown -R node:node /app

USER node

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 3000) + '/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "server.js"]
