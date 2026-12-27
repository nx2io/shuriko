FROM oven/bun:1.4.5 AS builder
WORKDIR /app
COPY package.json bun.lock ./
COPY backend/api/package.json backend/api/package.json
COPY backend/node-agent/package.json backend/node-agent/package.json
COPY packages/error-report packages/error-report
COPY packages/token/package.json packages/token/package.json
COPY web/landing/package.json web/landing/package.json
RUN bun install --frozen-lockfile
WORKDIR /app/web/landing
COPY web/landing/tsconfig.json tsconfig.json
COPY web/landing/scripts scripts
COPY web/landing/src src
COPY web/landing/public public
# Optional. Browser error reports are off when INSTATUS_DSN is empty.
ARG INSTATUS_DSN=
ARG INSTATUS_RELEASE=
RUN NODE_ENV=production bun run build

FROM oven/bun:1.4.5
WORKDIR /app
COPY package.json bun.lock ./
COPY backend/api/package.json backend/api/package.json
COPY backend/node-agent/package.json backend/node-agent/package.json
COPY packages/error-report packages/error-report
COPY packages/token/package.json packages/token/package.json
COPY web/landing/package.json web/landing/package.json
RUN bun install --production --frozen-lockfile
WORKDIR /app/web/landing
COPY web/landing/tsconfig.json tsconfig.json
COPY web/landing/scripts scripts
COPY web/landing/server.ts server.ts
COPY web/landing/src src
COPY --from=builder /app/web/landing/public public
ENV PORT=4100
EXPOSE 4100
CMD ["bun", "server.ts"]
