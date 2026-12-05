FROM oven/bun:1.4.4
WORKDIR /app
COPY package.json bun.lock ./
COPY backend/api/package.json backend/api/package.json
COPY backend/node-agent/package.json backend/node-agent/package.json
COPY packages/token/package.json packages/token/package.json
COPY web/waitlist/package.json web/waitlist/package.json
RUN bun install --production --frozen-lockfile
WORKDIR /app/web/waitlist
COPY web/waitlist/tsconfig.json tsconfig.json
COPY web/waitlist/jsx-loader.mjs jsx-loader.mjs
COPY web/waitlist/server.mjs server.mjs
COPY web/waitlist/src src
COPY web/waitlist/public public
ENV PORT=4000
EXPOSE 4000
CMD ["bun", "server.mjs"]
