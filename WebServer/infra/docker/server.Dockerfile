# Server
FROM node:22-alpine AS base
WORKDIR /app

# -----------------
# deps: install production deps
# -----------------
FROM base AS deps
COPY package.json package-lock.json* ./
COPY apps/server/package.json ./apps/server/package.json
COPY packages/shared/package.json ./packages/shared/package.json
RUN npm ci --omit=dev

# -----------------
# build: compile server
# -----------------
FROM base AS build
COPY package.json package-lock.json* ./
COPY apps/server/package.json ./apps/server/package.json
COPY packages/shared/package.json ./packages/shared/package.json
RUN npm ci
COPY . .
RUN npx prisma generate --schema=./apps/server/prisma/schema.prisma
RUN npm run build --workspace @app/server

# -----------------
# runtime: minimal image
# -----------------
FROM node:22-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production

RUN apk add --no-cache openssl

COPY --from=build /app/apps/server/dist ./dist/
COPY --from=build /app/apps/server/prisma ./apps/server/prisma/
COPY --from=deps /app/node_modules ./node_modules/
COPY --from=build /app/node_modules/prisma ./node_modules/prisma
COPY --from=build /app/node_modules/@prisma ./node_modules/@prisma
COPY --from=build /app/node_modules/.prisma ./node_modules/.prisma

EXPOSE 4000
CMD ["sh", "-c", "node ./node_modules/prisma/build/index.js migrate deploy --schema=./apps/server/prisma/schema.prisma && node dist/index.js"]
