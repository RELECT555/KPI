# Монорепо

> Авторитетно. Образец — Astra (`github.com/RELECT555/Astra`, коммит `19fde5b`), с урезанием: нет холста, Yjs,
> WebSocket, Redis, очереди заданий, AI. Отличия — [decisions.md](../decisions.md). Готовые конфиги и карта
> копирования — [04-scaffold.md](04-scaffold.md).

Всё — приложения, общий пакет, документация, скрипты — в одном репозитории. Подмодулей нет.

## 1. Дерево

```
KPI/
├─ apps/
│  ├─ api/                    @kpi/api — Fastify 5 + Drizzle + PostgreSQL
│  │  ├─ src/{platform,shared,modules,db}/
│  │  ├─ test/                — интеграционные тесты на настоящем Postgres
│  │  ├─ eslint/              — генератор правил из module-graph.json + фикстуры нарушений
│  │  ├─ drizzle.config.ts  eslint.config.js  tsconfig.json  package.json
│  │  └─ access-manifest.json — реестр действий (генерируется, заморожен тестом)
│  └─ web/                    @kpi/web — React 19 + Rsbuild
│     ├─ src/{app,pages,widgets,features,entities,shared}/
│     └─ rsbuild.config.ts  openapi-config.cts  components.json  eslint.config.js  rslint.config.ts  rstest.config.ts
├─ packages/
│  └─ scoring/                @kpi/scoring — чистая формула премии (без I/O)
├─ docs/
├─ scripts/                   dev.mjs, check-versions.mjs, check-docs.mjs
├─ package.json  package-lock.json  tsconfig.base.json
└─ .gitignore  .prettierrc  CLAUDE.md
```

`workspaces: ["apps/*", "packages/*"]`.

## 2. Границы workspaces

```
apps/web ──┐
           ├──> packages/scoring ──> (ничего: ни Node, ни DOM, ни зависимостей)
apps/api ──┘
```

| Правило | Механизм |
| --- | --- |
| `apps/*` не импортируют друг друга | `no-restricted-imports` (`@kpi/api*`, `@kpi/web*`, `**/apps/*`) в обоих eslint |
| `packages/*` не импортируют `apps/*` | то же |
| `scoring` без Node, DOM, React, Fastify, Drizzle | `types: []`, `lib` без DOM, запрет импортов, ноль зависимостей |
| Пакет импортируется только из корня (`@kpi/scoring`) | `exports` с единственной точкой `.`, правило `@kpi/*/src`, `@kpi/*/dist/*` |
| Зависимость объявлена у того, кто импортирует | `import/no-extraneous-dependencies`: подъём `node_modules` иначе скрывает пропажу |

Внутри `apps/api` — границы модулей по [графу](03-modularity.md), внутри `apps/web` — слои FSD
([frontend/01](../frontend/01-overview.md)).

**Пакет создаётся только при двух потребителях.** `scoring` оправдан: api считает авторитетно, web показывает
предпросмотр «Расчёт премии N%» той же функцией — две копии формулы разошлись бы молча (INV-4). REST DTO
пакетом не шарятся: они генерируются из OpenAPI. Третий пакет — только с записью в [decisions.md](../decisions.md).

## 3. `@kpi/scoring`

Содержит: `scoreReview` (Σ(вес × балл) / 100 без нормирования весов, округление до десятых только в конце),
`isAssessmentScore` (число 0–100, ноль — заполненное значение), `isMetricWeights` (1 ≤ S < M < L ≤ 100) и
`DEFAULT_METRIC_WEIGHTS` (S=10, M=15, L=20) — **устарели** ([D-K19](../decisions.md): вес берётся из справочника весов; остаются для старых строк `criteria.weight_s/m/l`), `FORMULA_VERSION`. Чистые функции, тесты `node:test`.
Формула — [бизнес-логика, §5](../product/01-business-logic.md). Не содержит: DTO, React, доступа, строк интерфейса.

Изменение формулы — новый `FORMULA_VERSION`; старые публикации хранят свою версию в снимке и не пересчитываются.
Сборка `tsc` в `dist` (ESM, NodeNext, `declaration`); `exports` указывает на `dist`; сборка — **раньше** `lint`,
`typecheck`, `test` и `build` приложений. Прямой импорт `src` пакета запрещён: `node dist/…` в проде
TypeScript не исполнит.

## 4. Пакеты и TypeScript

- npm workspaces, **один** `package-lock.json`, `npm install` и `npm ci` только в корне, в `apps/*` — никогда. Turbo/Nx, pnpm, yarn нет: задач мало, порядок задают скрипты корневого `package.json`.
- Версии `typescript`, `zod`, `eslint`, `prettier`, `@types/node` одинаковы во всех workspaces: `npm run check-versions`. `@types/node` — `^22` (минимальная версия Node).
- `overrides` живёт **только** в корневом `package.json`; в `apps/web/package.json` npm его игнорирует.
- `tsconfig.base.json` — только общее: `strict`, `noUncheckedIndexedAccess`, `skipLibCheck`, `forceConsistentCasingInFileNames`. `module`/`moduleResolution` — у приложений: api `NodeNext` с `.js` в импортах, web `bundler`.
- Node ≥ 22, npm ≥ 11 (`engines`): npm 11 пишет в lockfile нативные биндинги Rspack, Tailwind, lightningcss для всех платформ, поэтому lockfile, собранный на Windows, годится и для Linux.

## 5. Окружение

**Разработка идёт без Docker** ([D-K12](../decisions.md)); образы нужны только для сборки и выкладки ([D-K17](../decisions.md), [deploy.md](../deploy.md)). `npm install` и `npm run dev` из корня. Единственное исключение в разработке — стенд на Coder: `scripts/coder-up.sh` держит в Docker только Postgres ([D-K15](../decisions.md), [coder.md](../coder.md)).

- **Postgres 16+** — локальный, адрес в `apps/api/.env` (`DATABASE_URL`, образец `.env.example`). Роль и база: `CREATE ROLE kpi LOGIN PASSWORD 'kpi'; CREATE DATABASE kpi OWNER kpi;`.
- **Реплики.** `scripts/dev.mjs` запускает `api` ×2 (`127.0.0.1:8000`, `:8010`) и web (`127.0.0.1:3000`). Две реплики нужны, чтобы код, верный только на одной (INV-9), падал в разработке. Порты записаны только в `dev.mjs`.
- **Край.** В dev — прокси dev-сервера Rsbuild: `/api` → реплики api по очереди, префикс снимается. В prod то же делает край (Ingress или шлюз): `/api/*` → api с отрезанным префиксом, остальное → web; схема и пример — [deploy.md](../deploy.md).
- **Prod — образы** ([D-K17](../decisions.md)): `kpi/api` (порт 8000), `kpi/migrate` (одноразовый, до новой версии api) и `kpi/web` (nginx со статикой `apps/web/dist`, порт 8080); собирает их пайплайн ([§7](#7-ci)), порядок выкатки и переменные — [deploy.md](../deploy.md). Внутри образа api — тот же обычный Node: `npm ci` в корне → `npm run build` (порядок: `scoring`, затем приложения) → `node apps/api/dist/platform/server-http.js`. Для `node dist/…` нужны `packages/scoring/dist` и его `package.json`.
- **Миграции** — отдельный шаг (`npm run migrate`; в выкладке — образ `kpi/migrate`), не при старте сервера.
- `apps/api` и `apps/web` выкладываются независимо, **api первым**; api обязан принимать предыдущую версию web, соседние реплики разных версий — друг друга минимум один релиз.
- Переменные web — только `PUBLIC_*`, вшиваются при сборке; секретов в них нет.

## 6. Скрипты

Единственный интерфейс — скрипты корневого `package.json`, запуск из корня.

| Скрипт | Действие |
| --- | --- |
| `npm install` | зависимости всех workspaces; единственный способ менять lockfile |
| `npm run dev` | вся система: web http://127.0.0.1:3000 и две реплики api; только api — `npm run dev -- api` |
| `npm run lint` | rslint и eslint-границы во всех workspaces |
| `npm run typecheck`, `test`, `build` | во всех workspaces; одно приложение — `npm run <скрипт> -w @kpi/web` |
| `npm run check-locales` | паритет `ru` и `en` |
| `npm run migrate`, `makemigration`, `check-journal` | БД; `makemigration` = `drizzle-kit generate` |
| `npm run coder` | запуск и обновление стенда на Coder-воркспейсе: база, зависимости, миграции, приложение ([инструкция](../coder.md)) |
| `npm run codegen-api` | свежая спецификация запущенного api → клиент в `apps/web/src/shared/api/generated` |
| `npm run codegen-access` | `apps/api/access-manifest.json` из реестра действий; тест замораживает файл |
| `npm run seed-dev` | тестовые учётные записи и подразделение для разработки; в production не запускается |
| `npm run test-integration` | интеграционные тесты api на настоящем Postgres: на файл своя база `kpi_test_*` с нуля; роли нужно `CREATEDB` |
| `npm run check-versions` | одна версия общих пакетов во всех workspaces |
| `npm run check-docs` | факты между документами: граф, владельцы таблиц, операции каталога, действия, ссылки `[ ]` |
| `npm run check` | всё, что проверяет CI до сборки |

`check-docs` и `check-versions` приходят в фазе 0 копированием из Astra с правкой имён
([план](../implementation-plan.md)). `test-integration` входит в CI вместе со службой Postgres.

## 7. CI

Пайплайн — [`pipelines/kpi-docker-pipeline.yml`](../../pipelines/kpi-docker-pipeline.yml) (Azure Pipelines, образы в ACR, выкладка DevOps по GitOps), стадии `PreBuild → Verify → Release`: проверка секретов, Dockerfile и файлов → `npm run check`, миграции и интеграционные тесты на Postgres → сборка, скан и публикация образов (только с `main`); отдельно — еженедельный аудит. Секреты блокируют, уязвимости сообщаются. Площадка выбрана: [Q-K10](../open-questions.md) закрыт 2026-12-07 ([D-K17](../decisions.md)); реквизиты реестра и service connection подтверждает DevOps. В первой версии фильтры по путям не применяются, проверяется всё; таблица ниже — целевое состояние.

| Изменено | Проверяется |
| --- | --- |
| `apps/api/**`, `docs/architecture/module-graph.json` | scoring, api, codegen без diff, web typecheck |
| `apps/web/**` | scoring, web |
| `packages/**`, корневые файлы | **всё** |
| `apps/api/src/db/migrations/**` | плюс `check-journal`, применение с нуля |
| `docs/**` | `check-docs` |

На `main` фильтры не действуют. **Гейт codegen:** поднять api из коммита → `npm run codegen-api` →
`git diff --exit-code apps/web/src/shared/api/generated`.

## 8. Коммиты

Одна ветка `main`, короткие ветки, PR. Изменение контракта — api + web + docs **в одном PR**: главный
выигрыш монорепо. Область коммита: `api`, `web`, `scoring`, `infra`, `docs`.
