FROM node:26.14.0-slim AS builder
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/storytime/package.json ./apps/storytime/package.json
RUN npm ci --workspace=storytime --include=dev --no-audit --no-fund
COPY apps/storytime ./apps/storytime
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build -w storytime

FROM node:26.14.0-slim AS runner
WORKDIR /app
ENV NODE_ENV=production HOSTNAME=0.0.0.0 PORT=8080
COPY --from=builder --chown=node:node /app/apps/storytime/.next/standalone ./
COPY --from=builder --chown=node:node /app/apps/storytime/.next/static ./apps/storytime/.next/static
USER node
EXPOSE 8080
CMD ["node", "apps/storytime/server.js"]
