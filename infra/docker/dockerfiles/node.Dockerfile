FROM oven/bun:1.4.2
RUN apt-get update \
    && apt-get install -y --no-install-recommends wireguard-tools iproute2 \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json bun.lock tsconfig.json ./
COPY packages/error-report packages/error-report
COPY packages/token packages/token
COPY backend/node-agent backend/node-agent
COPY infra/docker/dockerfiles/node-entrypoint.sh /entrypoint.sh
RUN bun install --frozen-lockfile && chmod +x /entrypoint.sh
WORKDIR /app/backend/node-agent
EXPOSE 3001
ENTRYPOINT ["/entrypoint.sh"]
