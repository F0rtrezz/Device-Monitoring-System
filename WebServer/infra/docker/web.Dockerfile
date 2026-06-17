# Web
FROM node:22-alpine AS base
WORKDIR /app

FROM base AS build
COPY package.json package-lock.json* ./
COPY apps/web/package.json ./apps/web/package.json
COPY packages/shared/package.json ./packages/shared/package.json
RUN npm install
COPY . .
RUN npm i --no-audit --no-fund @rollup/rollup-linux-x64-musl @rollup/rollup-linux-arm64-musl 2>/dev/null || true
RUN npm run build --workspace @app/web

FROM nginx:alpine AS runtime
COPY --from=build /app/apps/web/dist /usr/share/nginx/html
COPY infra/docker/nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]