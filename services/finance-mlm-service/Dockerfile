# Build context: monorepo root
# docker build -f services/finance-mlm-service/Dockerfile .
FROM node:22.24.0-slim AS builder
RUN apt-get update && apt-get install -y --no-install-recommends openssl && rm -rf /var/lib/apt/lists/*
WORKDIR /app

COPY package.json package-lock.json ./
COPY packages/shared-config/package.json ./packages/shared-config/
COPY packages/database/package.json      ./packages/database/
COPY services/finance-mlm-service/package.json ./services/finance-mlm-service/

# Prisma schema must exist before npm ci: the database package's `prepare`
# script runs `prisma generate` during install
COPY packages/database/prisma ./packages/database/prisma
COPY packages/contracts/openapi ./packages/contracts/openapi

RUN npm ci

COPY packages/shared-config/ ./packages/shared-config/
COPY packages/database/      ./packages/database/
COPY services/finance-mlm-service/ ./services/finance-mlm-service/

RUN npm run build -w @tutor-advantage/shared-config
RUN npx prisma generate --schema=packages/database/prisma/schema.prisma
RUN npm run build -w @tutor-advantage/database
RUN npm run build -w finance-mlm-service

FROM node:22.24.0-slim AS runner
RUN apt-get update && apt-get install -y --no-install-recommends openssl && rm -rf /var/lib/apt/lists/*
WORKDIR /app

ENV NODE_ENV=production

COPY package.json package-lock.json ./
COPY packages/shared-config/package.json ./packages/shared-config/
COPY packages/database/package.json      ./packages/database/
COPY services/finance-mlm-service/package.json ./services/finance-mlm-service/

# Prisma schema must exist before npm ci (see builder stage note)
COPY packages/database/prisma ./packages/database/prisma

RUN npm ci --omit=dev

COPY --from=builder --chown=node:node /app/packages/shared-config/dist ./packages/shared-config/dist
COPY --from=builder --chown=node:node /app/packages/database/dist      ./packages/database/dist
COPY --from=builder --chown=node:node /app/services/finance-mlm-service/dist ./services/finance-mlm-service/dist
COPY --from=builder --chown=node:node /app/node_modules/.prisma ./node_modules/.prisma
COPY --from=builder --chown=node:node /app/packages/database/prisma ./packages/database/prisma
COPY --from=builder --chown=node:node /app/packages/contracts/openapi ./packages/contracts/openapi

USER node

EXPOSE 8080

CMD ["node", "services/finance-mlm-service/dist/index.js"]
