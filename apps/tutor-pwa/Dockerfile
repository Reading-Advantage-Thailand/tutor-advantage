# Build context: monorepo root
# docker build -f apps/tutor-pwa/Dockerfile .
FROM node:22.24.0-slim AS builder
RUN apt-get update -qq && apt-get install -y --no-install-recommends openssl && rm -rf /var/lib/apt/lists/*
WORKDIR /app

COPY package.json package-lock.json ./
COPY packages/database/package.json ./packages/database/
COPY packages/database/prisma ./packages/database/prisma
COPY packages/shared-config/package.json ./packages/shared-config/
COPY packages/design-tokens/package.json ./packages/design-tokens/
COPY packages/ui/package.json ./packages/ui/
COPY packages/api-client/package.json ./packages/api-client/
COPY packages/lesson-arcade/package.json ./packages/lesson-arcade/
COPY apps/tutor-pwa/package.json ./apps/tutor-pwa/

RUN npm ci

COPY packages/database/ ./packages/database/
COPY packages/shared-config/ ./packages/shared-config/
COPY packages/design-tokens/ ./packages/design-tokens/
COPY packages/ui/ ./packages/ui/
COPY packages/api-client/ ./packages/api-client/
COPY packages/lesson-arcade/ ./packages/lesson-arcade/
COPY apps/tutor-pwa/ ./apps/tutor-pwa/

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1

# Keep the tutor runtime image tied to the lesson-flow build.
RUN npx prisma generate --schema=packages/database/prisma/schema.prisma
RUN npm run build -w @tutor-advantage/database
RUN npm run build -w @tutor-advantage/shared-config
RUN npm run build -w @tutor-advantage/design-tokens
RUN npm run build -w @tutor-advantage/api-client
RUN npm run build -w tutor-pwa

FROM node:22.24.0-slim AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1

RUN apt-get update -qq && apt-get install -y --no-install-recommends openssl && rm -rf /var/lib/apt/lists/*

RUN addgroup --system --gid 1001 nodejs && \
    adduser --system --uid 1001 nextjs

COPY --from=builder --chown=nextjs:nodejs /app/apps/tutor-pwa/public ./apps/tutor-pwa/public
COPY --from=builder --chown=nextjs:nodejs /app/apps/tutor-pwa/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/apps/tutor-pwa/.next/static ./apps/tutor-pwa/.next/static
COPY --from=builder /app/packages/database/package.json ./node_modules/@tutor-advantage/database/package.json
COPY --from=builder /app/packages/database/dist ./node_modules/@tutor-advantage/database/dist
COPY --from=builder /app/node_modules/@prisma/client ./node_modules/@prisma/client
COPY --from=builder /app/node_modules/.prisma ./node_modules/.prisma

USER nextjs

EXPOSE 8080
ENV PORT=8080
ENV HOSTNAME="0.0.0.0"

CMD ["sh", "-c", "if [ ${#JWT_SECRET} -lt 32 ]; then echo 'FATAL: JWT_SECRET must be at least 32 characters' >&2; exit 1; fi; exec node apps/tutor-pwa/server.js"]
