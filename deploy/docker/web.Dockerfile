# syntax=docker/dockerfile:1.7
#
# Образ веба: статика Rsbuild (React SPA) за nginx без root-прав. Порт 8080.
# Контекст сборки — корень репозитория.
#
#   docker build -f deploy/docker/web.Dockerfile -t kpi/web:local .
#
# PUBLIC_API_BASE_URL вшивается при сборке. По умолчанию — относительный путь /api:
# край (Ingress/шлюз) отдаёт фронт и API с одного домена, CORS не нужен, образ один на все стенды.
# Префикс /api режет край, а не nginx этого образа: он только раздаёт статику.
# Приватный реестр здесь не нужен: ставятся только пакеты web и scoring
# (web импортирует @kpi/scoring, поэтому собираются оба).

ARG NODE_IMAGE=node:22-alpine
# Репозиторий nginxinc/* заморожен, свежие сборки выходят только в nginx/*.
# Пакет nginx в образе закреплён версией (nginx=X-rN), поэтому `apk upgrade` его
# не обновляет — версию nginx задаёт только этот тег.
ARG NGINX_IMAGE=nginx/nginx-unprivileged:1.30-alpine

# ---------------------------------------------------------------------------
FROM ${NODE_IMAGE} AS build
WORKDIR /app
# В node:22-alpine npm 10, а проект требует npm >= 11 (engines, нативные биндинги в lockfile).
RUN npm install -g npm@11 --no-audit --no-fund
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/package.json
COPY apps/web/package.json apps/web/package.json
COPY packages/scoring/package.json packages/scoring/package.json
RUN npm ci --ignore-scripts --no-audit --no-fund \
      --workspace=@kpi/web --workspace=@kpi/scoring

COPY tsconfig.base.json ./
COPY packages/scoring packages/scoring
COPY apps/web apps/web

ARG PUBLIC_API_BASE_URL=/api
ENV PUBLIC_API_BASE_URL=${PUBLIC_API_BASE_URL}
RUN npm run build -w @kpi/scoring \
 && npm run build -w @kpi/web

# ---------------------------------------------------------------------------
FROM ${NGINX_IMAGE} AS web
USER root
# Патчи ОС базового образа (иначе Trivy находит исправленные CVE в alpine-пакетах).
RUN apk upgrade --no-cache
COPY deploy/docker/nginx.conf /etc/nginx/conf.d/default.conf
COPY deploy/docker/nginx-security-headers.conf /etc/nginx/snippets/security-headers.conf
COPY --from=build /app/apps/web/dist /usr/share/nginx/html
# 10001 — тот же uid, что задаёт securityContext в Kubernetes; писать нужно только в /tmp.
USER 10001:10001
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD ["wget", "-q", "-O", "/dev/null", "http://127.0.0.1:8080/healthz"]
