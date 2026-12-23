ARG NODE_IMAGE=node:24-bookworm-slim@sha256:873f586f3794f52281bd039bf02c048a0be08fde619338f9941bad1eb6b34530

FROM ${NODE_IMAGE} AS ingest-proxy
RUN apt-get update && apt-get install -y --no-install-recommends squid \
    && rm -rf /var/lib/apt/lists/*
COPY docker/squid.conf /etc/squid/squid.conf
CMD ["squid", "-N", "-f", "/etc/squid/squid.conf"]

FROM ${NODE_IMAGE} AS builder
RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build
RUN npm run build:backup

FROM ${NODE_IMAGE} AS runner
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates python3 python3-pip ffmpeg \
    && rm -rf /var/lib/apt/lists/*
COPY docker/requirements.txt /tmp/snapbook-requirements.txt
RUN pip3 install --break-system-packages --no-cache-dir --no-deps --only-binary=:all: --require-hashes -r /tmp/snapbook-requirements.txt
WORKDIR /app
COPY --from=builder --chown=node:node /app/.next/standalone ./
COPY --from=builder --chown=node:node /app/.next/static ./.next/static
COPY --from=builder --chown=node:node /app/public ./public
COPY --from=builder --chown=node:node /app/drizzle ./drizzle
COPY --from=builder --chown=node:node /app/dist/backup.mjs ./backup.mjs
COPY docker/relay.mjs ./relay.mjs
RUN mkdir -p /data && chown node:node /data
ENV DATA_DIR=/data NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
EXPOSE 3000
USER node
CMD ["node", "server.js"]
