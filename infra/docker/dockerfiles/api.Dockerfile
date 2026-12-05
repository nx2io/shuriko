FROM oven/bun:1.4.4
WORKDIR /app
COPY package.json bun.lock bunfig.toml tsconfig.json ./
COPY backend/api/package.json backend/api/package.json
COPY backend/node-agent/package.json backend/node-agent/package.json
COPY packages/token/package.json packages/token/package.json
COPY web/waitlist/package.json web/waitlist/package.json
COPY packages/token packages/token
COPY backend/api backend/api
RUN bun install --frozen-lockfile
WORKDIR /app/backend/api
ENV PORT=3000
EXPOSE 3000
CMD ["bun", "run", "src/index.ts"]
