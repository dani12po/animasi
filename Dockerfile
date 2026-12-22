# Script terminal Claude + pipeline video animasi desa 3D (Python).
# Jalankan interaktif:  docker compose run --rm bot
# Login Claude di dalam container bersifat sekali jalan kecuali folder
# login Anda mount sebagai volume (lihat docker-compose.yml / README).

FROM node:22-bookworm-slim
WORKDIR /app

# FFmpeg + Chromium sistem (dipakai Playwright) + Python untuk pipeline.
RUN apt-get update && apt-get install -y --no-install-recommends \
      ffmpeg \
      chromium \
      python3 python3-pip \
      libnss3 libatk1.0-0 libatk-bridge2.0-0 libcups2 libdrm2 \
      libxkbcommon0 libxcomposite1 libxdamage1 libxfixes3 libxrandr2 \
      libgbm1 libasound2 libpango-1.0-0 libcairo2 fonts-liberation \
    && rm -rf /var/lib/apt/lists/*

COPY package.json package-lock.json ./
# --legacy-peer-deps: toleransi konflik peer antar-paket SDK.
RUN npm ci --legacy-peer-deps --no-audit --no-fund

COPY requirements.txt ./
RUN pip install --break-system-packages --no-cache-dir -r requirements.txt

COPY bot.js ./
COPY lib ./lib
COPY tts.py render.py validate.py engine.html ./
COPY vendor ./vendor
COPY contoh-storyboard.json ./
COPY scripts ./scripts
COPY .claude ./.claude
COPY assets ./assets

ENV NODE_ENV=production \
    CHROMIUM_PATH=/usr/bin/chromium \
    PYTHON_CMD=python3 \
    DATA_DIR=/app/data \
    WORK_DIR=/app/work \
    OUTPUT_DIR=/app/hasil

RUN useradd --create-home --uid 10001 appuser \
    && mkdir -p data work hasil \
    && chown -R appuser:appuser /app
USER appuser

CMD ["node", "bot.js"]
