# Build context: monorepo root
# docker build -f apps/student-liff/Dockerfile .
# Requires --build-arg NEXT_PUBLIC_LIFF_ID (GitHub secret)
# Service URLs are baked at build time because Next.js rewrites() runs at build time.
FROM node:22.24.0-slim AS builder
WORKDIR /app

COPY package.json package-lock.json ./
COPY packages/shared-config/package.json ./packages/shared-config/
COPY packages/design-tokens/package.json ./packages/design-tokens/
COPY packages/ui/package.json ./packages/ui/
COPY packages/api-client/package.json ./packages/api-client/
COPY packages/lesson-arcade/package.json ./packages/lesson-arcade/
COPY apps/student-liff/package.json ./apps/student-liff/

RUN npm ci

COPY packages/shared-config/ ./packages/shared-config/
COPY packages/design-tokens/ ./packages/design-tokens/
COPY packages/ui/ ./packages/ui/
COPY packages/api-client/ ./packages/api-client/
COPY packages/lesson-arcade/ ./packages/lesson-arcade/
COPY apps/student-liff/ ./apps/student-liff/

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1

# NEXT_PUBLIC_* vars are inlined at build time — must be provided as build args
ARG NEXT_PUBLIC_LIFF_ID
ENV NEXT_PUBLIC_LIFF_ID=$NEXT_PUBLIC_LIFF_ID

# Service URLs used in next.config.ts rewrites() — evaluated at build time, not runtime
ARG LEARNING_SERVICE_URL=https://learning-service-1090865515742.asia-southeast1.run.app
ENV LEARNING_SERVICE_URL=$LEARNING_SERVICE_URL

ARG IDENTITY_SERVICE_URL=https://identity-service-1090865515742.asia-southeast1.run.app
ENV IDENTITY_SERVICE_URL=$IDENTITY_SERVICE_URL

ARG FINANCE_SERVICE_URL=https://finance-mlm-service-1090865515742.asia-southeast1.run.app
ENV FINANCE_SERVICE_URL=$FINANCE_SERVICE_URL

RUN npm run build -w @tutor-advantage/shared-config
RUN npm run build -w @tutor-advantage/design-tokens
RUN npm run build -w @tutor-advantage/api-client
RUN npm run build -w student-liff

FROM node:22.24.0-slim AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1

# Public catalogue server components fetch at runtime (rewrites are build-time only).
ARG LEARNING_SERVICE_URL=https://learning-service-1090865515742.asia-southeast1.run.app
ENV LEARNING_SERVICE_URL=$LEARNING_SERVICE_URL

RUN addgroup --system --gid 1001 nodejs && \
    adduser --system --uid 1001 nextjs

COPY --from=builder --chown=nextjs:nodejs /app/apps/student-liff/public ./apps/student-liff/public
COPY --from=builder --chown=nextjs:nodejs /app/apps/student-liff/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/apps/student-liff/.next/static ./apps/student-liff/.next/static

USER nextjs

EXPOSE 8080
ENV PORT=8080
ENV HOSTNAME="0.0.0.0"

CMD ["sh", "-c", "if [ ${#JWT_SECRET} -lt 32 ]; then echo 'FATAL: JWT_SECRET must be at least 32 characters' >&2; exit 1; fi; exec node apps/student-liff/server.js"]
