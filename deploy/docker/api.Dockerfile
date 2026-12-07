# syntax=docker/dockerfile:1.7
#
# Образы API (Fastify + drizzle). Контекст сборки — корень репозитория.
#
#   target `api`      — сам сервис (порт 8000, пользователь 10001, read-only rootfs)
#   target `migrate`  — одноразовый образ с drizzle-kit: `drizzle-kit migrate`
#
# Приватного npm-реестра у KPI нет: ни секретов сборки, ни .npmrc.
#
#   docker build -f deploy/docker/api.Dockerfile --target api     -t kpi/api:local .
#   docker build -f deploy/docker/api.Dockerfile --target migrate -t kpi/migrate:local .
#
# Подробности: docs/deploy.md

ARG NODE_IMAGE=node:22-alpine

# ---------------------------------------------------------------------------
# В node:22-alpine лежит npm 10, а lockfile написан npm 11 (engines: npm >= 11): с npm 10 `npm ci`
# может счесть его рассинхронизированным. Эту стадию наследуют и стадии сборки, и финальные образы,
# но у финальных npm удаляется (см. `runtime`). apk upgrade подтягивает патчи ОС, чтобы Trivy не ругался на них.
FROM ${NODE_IMAGE} AS base
WORKDIR /app
RUN apk upgrade --no-cache \
 && npm install -g npm@11 --no-audit --no-fund \
 && npm cache clean --force

# ---------------------------------------------------------------------------
# Все зависимости (с dev) для сборки. Ставим только api + scoring: web тут не нужен,
# но его package.json обязан лежать рядом: корневой `workspaces` ссылается на `apps/*`.
FROM base AS deps
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/package.json
COPY apps/web/package.json apps/web/package.json
COPY packages/scoring/package.json packages/scoring/package.json
RUN npm ci --ignore-scripts --no-audit --no-fund \
      --workspace=@kpi/api --workspace=@kpi/scoring

# ---------------------------------------------------------------------------
FROM deps AS build
COPY tsconfig.base.json ./
COPY packages/scoring packages/scoring
COPY apps/api apps/api
# scoring собирается первым: api берёт его типы и код из packages/scoring/dist.
# tsc компилирует весь src/, поэтому в dist попадают тесты и dev-скрипты. Тесты и seed-dev
# (он содержит учебный пароль) в образе не нужны.
RUN npm run build -w @kpi/scoring \
 && npm run build -w @kpi/api \
 && find apps/api/dist -name '*.test.js' -delete \
 && rm -f apps/api/dist/db/seed-dev.js

# ---------------------------------------------------------------------------
# Только production-зависимости (без dev, без drizzle-kit, без typescript).
FROM base AS prod-deps
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/package.json
COPY apps/web/package.json apps/web/package.json
COPY packages/scoring/package.json packages/scoring/package.json
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund \
      --workspace=@kpi/api --workspace=@kpi/scoring \
 && npm cache clean --force

# ---------------------------------------------------------------------------
# Основа финальных образов: base без npm/npx. В рантайме npm не нужен (api запускается
# через node, migrate — через бинарь drizzle-kit), а глобальный npm из node:22-alpine
# бандлит свои зависимости, которые не обновить через package-lock.json, и Trivy их находит.
FROM base AS runtime
RUN rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx /root/.npm

# ---------------------------------------------------------------------------
# Утилита миграций: drizzle-kit, drizzle-orm и postgres ровно тех версий, что в package-lock.json.
# Версии читаем из стадии deps (там стоят все зависимости с dev) и ставим в отдельную папку:
# в образ api drizzle-kit не попадает.
# `type: module` нужен, чтобы drizzle-kit прочитал ESM-конфиг apps/api/drizzle.config.ts без схемы рядом.
FROM base AS migrate-tools
COPY --from=deps /app/node_modules/drizzle-kit/package.json /tmp/versions/drizzle-kit.json
COPY --from=deps /app/node_modules/drizzle-orm/package.json /tmp/versions/drizzle-orm.json
COPY --from=deps /app/node_modules/postgres/package.json /tmp/versions/postgres.json
RUN set -eux; \
    KIT="$(node -p "require('/tmp/versions/drizzle-kit.json').version")"; \
    ORM="$(node -p "require('/tmp/versions/drizzle-orm.json').version")"; \
    PG="$(node -p "require('/tmp/versions/postgres.json').version")"; \
    mkdir -p /opt/migrate; \
    cd /opt/migrate; \
    npm init -y >/dev/null; \
    npm pkg set type=module; \
    npm install --ignore-scripts --no-audit --no-fund \
      "drizzle-kit@${KIT}" "drizzle-orm@${ORM}" "postgres@${PG}"; \
    npm cache clean --force

# ---------------------------------------------------------------------------
FROM runtime AS migrate
ENV NODE_ENV=production \
    HOME=/tmp
# Конфиг лежит рядом с node_modules утилиты: он импортирует `drizzle-kit`, а пути `out` в нём относительные.
# Схема (`schema` в конфиге) для `migrate` не читается, поэтому src/platform/db в образ не кладём.
COPY --from=migrate-tools /opt/migrate /opt/migrate
COPY apps/api/drizzle.config.ts /opt/migrate/drizzle.config.ts
COPY apps/api/src/db/migrations /opt/migrate/src/db/migrations
WORKDIR /opt/migrate
USER 10001:10001
# Разовая задача, а не сервис: проверка здоровья не нужна.
HEALTHCHECK NONE
ENTRYPOINT ["/opt/migrate/node_modules/.bin/drizzle-kit"]
# DATABASE_URL берётся из окружения; миграции — из src/db/migrations.
CMD ["migrate"]

# ---------------------------------------------------------------------------
# Целевой образ по умолчанию (должен быть последним в файле).
FROM runtime AS api
ENV NODE_ENV=production \
    PORT=8000
RUN addgroup -S -g 10001 app && adduser -S -u 10001 -G app -H -s /sbin/nologin app
COPY --from=prod-deps /app/node_modules ./node_modules
# node_modules/@kpi/scoring — симлинк на ../../packages/scoring: пути обязаны совпасть с монорепо.
COPY packages/scoring/package.json packages/scoring/package.json
COPY --from=build /app/packages/scoring/dist packages/scoring/dist
COPY apps/api/package.json apps/api/package.json
COPY --from=build /app/apps/api/dist apps/api/dist
WORKDIR /app/apps/api
USER 10001:10001
EXPOSE 8000
# Liveness без зависимости от БД: /health не ходит в PostgreSQL. Маршруты api без префикса /api: его режет край.
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:'+(process.env.PORT||8000)+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
# Node — PID 1: platform/lifecycle сам ловит SIGTERM и закрывает пул БД.
CMD ["node", "dist/platform/server-http.js"]
