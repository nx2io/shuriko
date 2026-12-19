FROM oven/bun:1.4.5
WORKDIR /app
COPY package.json bun.lock bunfig.toml tsconfig.json ./
COPY backend/api/package.json backend/api/package.json
COPY backend/download/package.json backend/download/package.json
COPY backend/node-agent/package.json backend/node-agent/package.json
COPY packages/token/package.json packages/token/package.json
COPY web/landing/package.json web/landing/package.json
COPY backend/download backend/download
RUN bun install --frozen-lockfile
WORKDIR /app/backend/download
ENV PORT=3000
EXPOSE 3000
CMD ["bun", "run", "src/index.ts"]
