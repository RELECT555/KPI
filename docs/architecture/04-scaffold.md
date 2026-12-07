# Каркас: что копировать из Astra и что менять

> Авторитетно для фазы 0 ([план](../implementation-plan.md)). Источник — локальный клон
> `C:\Users\knyaz\Documents\GitHub\Astra` (`github.com/RELECT555/Astra`), коммит `19fde5b`. Перенос — копированием
> с заменой `@astra/*` → `@kpi/*`, `astra` → `kpi` (БД, роль, токен, заголовок) и правками из таблицы. Всё про
> холст, Yjs, WebSocket, Redis, задания, файлы, AI и пространства **не переносить**. Приглашения переносятся —
> [D-K13](../decisions.md), пакет L [плана](../implementation-plan.md).

## 1. Карта копирования

Пути — относительно корня репозитория; «как есть» — только замена имён.

| Astra | KPI | Правка |
| --- | --- | --- |
| `tsconfig.base.json`, `.prettierrc`, `.prettierignore`, `.gitattributes` | то же | как есть |
| `.gitignore` | то же | как есть |
| `package.json` | `package.json` | §2 |
| `scripts/dev.mjs` | `scripts/dev.mjs` | §4 |
| `scripts/check-versions.mjs` | то же | `SHARED` без `yjs`; `SINGLE_COPY = ['zod']` |
| `scripts/check-docs.mjs` | то же | переписать проверки под KPI: граф ↔ `tables.ts`, операции каталога ↔ маршруты, действия ↔ манифест, ссылки между документами. Лишнее (карточки, экраны, ADR) убрать |
| `apps/api/package.json` | то же | §3 |
| `apps/api/tsconfig.json`, `test/tsconfig.json`, `drizzle.config.ts` | то же | как есть |
| `apps/api/eslint.config.js`, `eslint/module-graph.js`, `eslint/boundaries.test.js`, `eslint/fixtures/**` | то же | убрать правило про `yjs`; фикстуры переписать под модули KPI |
| `apps/api/.env.example` | то же | `DATABASE_URL=postgres://kpi:kpi@127.0.0.1:5432/kpi`; убрать `REDIS_URL`, `REALTIME_*`, `STORAGE_*` |
| `apps/api/src/shared/{result,errors,ids}` | то же | `ids`: типы KPI (`UserId`, `DepartmentId`, `MetricId`, `CriterionId`, `PeriodId`, `ReviewId`, `ReviewItemId`, `JobTitleId`, `ProjectId`); `ordering` не нужен |
| `apps/api/src/platform/config` | то же | убрать `REDIS_URL`, `REALTIME_*`, `STORAGE_*`; оставить `DATABASE_URL`, `PORT`, `HOST`, `NODE_ENV`, `CORS_ORIGIN`, `SHUTDOWN_TIMEOUT_MS`, `TRUST_PROXY`, `AUTH_*`; `superRefine` — `AUTH_JWT_SECRET` обязателен в production |
| `apps/api/src/platform/{db,unit-of-work,clock,lifecycle}` | то же | `db/columns.ts` — оставить только нужное; `schema.ts` — barrel `tables.ts` модулей KPI |
| `apps/api/src/platform/http` (`server.ts`, `transport-error.ts`, `error-response.schema.ts`, `probes.ts`) | то же | как есть: единственная карта ошибок и конверт |
| `apps/api/src/platform/idempotency`, `rate-limit` | то же | как есть (таблицы `idempotency_keys`, `rate_limit_buckets`) |
| `apps/api/src/platform/auth` | то же | оставить `ports.ts`, `password.ts`, `session-token.ts`, `auth-hook.ts`, `providers.ts` (`local`); `secret-box.ts` **остаётся** — им запечатывается токен приглашения ([D-K13](../decisions.md)) |
| `apps/api/src/modules/access/{domain/invite.ts,application/invites.ts,application/invite-token.ts,adapters/**}`, `apps/api/src/db/invite-admin.ts` | `apps/api/src/modules/invites` (новый модуль, deps `users`, `access`), `apps/api/src/db/invite-admin.ts` | не копия: приглашение привязано к уже созданному пользователю без пароля, принятие только задаёт пароль; `invite-admin` идемпотентен и печатает ссылку ([backend/05, §7](../backend/05-access.md)); пакет L |
| `apps/api/src/platform/di` | `platform/di` | писать заново по образцу: ручной composition root, порядок «инфраструктура → репозитории → модули → маршруты» |
| `apps/api/src/platform/{ws,redis,fanout,signals,extensions(в части AI/снапшотов),storage}` | — | **не переносить**; `extensions` — только интерфейсы из [модульности](03-modularity.md) |
| `apps/api/src/platform/server-http.ts` | то же | как есть; `server-realtime.ts`, `server-worker.ts` не нужны |
| `apps/web/package.json` | то же | §3 |
| `apps/web/{tsconfig.json,rslint.config.ts,rstest.config.ts,components.json,eslint.config.js}` | то же | `eslint`: убрать правило про `yjs`; `components.json` уже перенесён |
| `apps/web/rsbuild.config.ts` | то же | §5 |
| `apps/web/openapi-config.cts`, `scripts/codegen.mts` | то же | `outputFiles` под модули KPI ([frontend/02](../frontend/02-structure.md)) |
| `apps/web/scripts/check-locales.mjs` | то же | как есть |
| `apps/web/tests/{rstest.setup.ts,harness.tsx,tsconfig.json}` | то же | из `harness.tsx` убрать `InertSocket` и подмену `WebSocket` |
| `apps/web/src/shared/{api,lib,ui,i18n,config}` | то же | `ui`, `lib` переносит другой агент; `api/authToken.ts`: ключ `kpi_token`; `baseApi.ts`: `tagTypes` KPI; `i18n`: пространства KPI |
| `apps/web/src/app` | то же | провайдеры, store, роутер по образцу; убрать `realtime-signals.ts` |
| `apps/web/src/{entities,features,widgets,pages}` | — | **не переносить**: писать по [frontend/02](../frontend/02-structure.md); `entities/space` — образец формы `api/index.ts` |
| `packages/content-schema` | `packages/scoring` | только каркас сборки: `package.json` (`exports` на `dist`, `type: module`, ноль зависимостей), `tsconfig.json` (`types: []`, без DOM), `eslint.config.js`; код — с нуля |

## 2. Корневой `package.json`

```json
{
  "name": "kpi",
  "version": "0.0.0",
  "private": true,
  "type": "module",
  "workspaces": ["apps/*", "packages/*"],
  "scripts": {
    "dev": "node scripts/dev.mjs",
    "build:packages": "npm run build -w @kpi/scoring",
    "build": "npm run build:packages && npm run build -w @kpi/api -w @kpi/web",
    "typecheck": "npm run build:packages && npm run typecheck --workspaces --if-present",
    "lint": "npm run build:packages && npm run lint --workspaces --if-present && npm run lint:boundaries --workspaces --if-present",
    "test": "npm run build:packages && npm run test --workspaces --if-present",
    "check-locales": "node apps/web/scripts/check-locales.mjs",
    "migrate": "npm run db:migrate -w @kpi/api",
    "makemigration": "npm run db:generate -w @kpi/api",
    "check-journal": "npm run db:check-journal -w @kpi/api",
    "check-docs": "node scripts/check-docs.mjs",
    "check-versions": "node scripts/check-versions.mjs",
    "codegen-api": "<fetch http://127.0.0.1:8000/docs/json в apps/web/openapi.json> && npm run codegen -w @kpi/web",
    "codegen-access": "npm run codegen-access -w @kpi/api",
    "seed-dev": "npm run db:seed-dev -w @kpi/api",
    "invite-admin": "npm run db:invite-admin -w @kpi/api --",
    "test-integration": "npm run build:packages && npm run test:integration -w @kpi/api",
    "check": "npm run check-docs && npm run check-versions && npm run lint && npm run typecheck && npm run test && npm run check-locales && npm run check-journal && npm run build"
  },
  "engines": { "node": ">=22", "npm": ">=11" },
  "overrides": { "@rstest/core": { "@rsbuild/core": "2.1.0" } }
}
```

Скрипт `codegen-api` — тот же one-liner, что в Astra (`fetch(...).then(...writeFileSync('apps/web/openapi.json'))`).

## 3. Зависимости

Версии — как в Astra (`apps/api/package.json`, `apps/web/package.json`): одна версия общих пакетов во всех
workspaces. Скрипты пакетов `@kpi/api` и `@kpi/web` — как в Astra, без `dev:realtime`, `dev:worker`, `codegen-access`
оставить.

**`@kpi/api`**
- dependencies: `@kpi/scoring`, `@fastify/cors`, `@fastify/swagger`, `@fastify/swagger-ui`, `drizzle-orm`, `fastify`, `fastify-type-provider-zod`, `jose`, `postgres`, `zod`.
- devDependencies: `@eslint/js`, `@types/node@^22`, `drizzle-kit`, `eslint`, `eslint-import-resolver-typescript`, `eslint-plugin-boundaries`, `prettier`, `tsx`, `typescript`, `typescript-eslint`.
- **Нет:** `@fastify/websocket`, `@fastify/multipart`, `ioredis`, `yjs`, `fractional-indexing` (порядок критериев — `position int`; вернуть `fractional-indexing` только решением в [decisions.md](../decisions.md)).

**`@kpi/web`**
- dependencies: `@kpi/scoring`, `@hookform/resolvers`, `@reduxjs/toolkit`, `react`, `react-dom`, `react-hook-form`, `react-redux`, `react-router-dom`, `react-i18next`, `i18next`, `i18next-browser-languagedetector`, `zod`, `date-fns`, `sonner`, `lucide-react`, `class-variance-authority`, `clsx`, `tailwind-merge`, `tailwindcss-animate`, `cmdk`, `@fontsource/golos-text`, `@fontsource/jetbrains-mono`, и **только те** `@radix-ui/react-*`, которые импортирует `shared/ui`.
- devDependencies: как в Astra (`@rsbuild/*`, `@rslint/core`, `@rstest/*`, `@rtk-query/codegen-openapi`, Testing Library, `happy-dom`, `tailwindcss`, eslint-набор, `tsx`, `typescript`).
- **Нет:** `yjs`.

## 4. `scripts/dev.mjs`

Одна точка запуска. Образец — Astra `scripts/dev.mjs`; ниже отличия, остальное (префиксы вывода, `SIGINT`,
`--built`) как есть.

```js
// web http://127.0.0.1:3000 — единственный адрес, который открывает разработчик
// api ×2 :8000 :8010 — доступны как /api через прокси web; две реплики, чтобы код,
// верный только на одной, падал здесь первым (INV-9)
const replicas = { http: built ? [8000] : [8000, 8010] };
// процессы: scoring `tsc --watch`, api `tsx watch --env-file-if-exists=.env src/platform/server-http.ts`
// (PORT и HOST=127.0.0.1 в env), web `npm run dev -w @kpi/web` с
//   env: { KPI_DEV_API_HTTP: 'http://127.0.0.1:8000,http://127.0.0.1:8010' }
```

Убрать: роли `realtime` и `worker`, `ASTRA_DEV_API_REALTIME`. Режим `--built` остаётся: им пользуется стенд Coder ([D-K15](../decisions.md)). Сборка `scoring` — до запуска, затем наблюдение.

## 5. `apps/web/rsbuild.config.ts`

Как в Astra, с отличиями:

- `html.title: 'Pulse'` (название продукта — [Q-K12](../open-questions.md)), `favicon` из `public/`.
- `server.host: '127.0.0.1'`, `port: 3000` (не `localhost`: Node слушает `::1`, браузер на Windows идёт на `127.0.0.1`).
- `proxy`: один элемент — `pathFilter: '/api'`, `router: roundRobin(process.env.KPI_DEV_API_HTTP, 'http://127.0.0.1:8000')`, `pathRewrite: { '^/api': '' }`, `changeOrigin: true`. **Элемента `/ws` нет.**
- `resolve.alias: { '@': './src' }` — синхронно с `paths` в `tsconfig.json`.
- `pluginReact({ reactCompiler: false })`, `pluginTailwindcss()`.
- Публичные переменные: `PUBLIC_API_BASE_URL=/api` в `apps/web/.env.example`; Rsbuild читает `.env` из `apps/web`, а не из корня.

## 6. Первый запуск (проверка каркаса)

```powershell
npm install
npm run build:packages
npm run check
```

Каркас готов, когда: `npm run check` зелёный на пустых модулях; нарушение границы в фикстуре роняет линтер;
`GET /health` отвечает с обеих реплик; `/api/health` отвечает через прокси web; пустая страница web собирается и
открывается на `http://127.0.0.1:3000`.
