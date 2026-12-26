FROM oven/bun:1.4.5
WORKDIR /app
COPY package.json bun.lock bunfig.toml tsconfig.json ./
COPY backend/api/package.json backend/api/package.json
COPY backend/download/package.json backend/download/package.json
COPY backend/node-agent/package.json backend/node-agent/package.json
COPY packages/error-report/package.json packages/error-report/package.json
COPY packages/token/package.json packages/token/package.json
COPY web/landing/package.json web/landing/package.json
COPY backend/download backend/download
RUN bun install --frozen-lockfile
WORKDIR /app/backend/download
ENV PORT=3000
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
    CMD bun -e "await fetch('http://127.0.0.1:3000/healthz').then(r => { if (!r.ok) process.exit(1) }).catch(() => process.exit(1))"
CMD ["bun", "run", "src/index.ts"]
