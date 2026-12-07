# Образы и выкладка для DevOps — дизайн

Дата: 2026-12-07. Статус: **ждёт одобрения владельца**. Размер: средний (≈10 новых файлов, правки docs, один фикс в api).

## 1. Зачем

DevOps должен развернуть KPI на ресурсах компании. Для соседнего проекта `roadmap` для этого есть готовый комплект
(Dockerfile'ы, nginx, пайплайн Azure, памятка `docs/deploy.md`); в KPI ничего этого нет, а [D-K12](../../decisions.md)
запрещал Docker вообще. Владелец решил запрет снять **для сборки и выкладки** (2026-12-07). Разработка по-прежнему
без Docker.

## 2. Цели, не-цели, анти-цели

**Цели.** DevOps берёт из репозитория три образа (`kpi/api`, `kpi/migrate`, `kpi/web`), пайплайн и одну памятку и
выкатывает по тому же процессу, что и roadmap (GitOps, ACR), ничего не дописывая в код.

**Не-цели.** Манифесты Kubernetes/GitOps (в roadmap их тоже нет в репозитории); CSP (остаётся в
[плане](../../implementation-plan.md), строка про резервное копирование и CSP); вход через Entra
([Q-K7](../../open-questions.md)); `docker-compose` для разработки.

**Анти-цели.** Docker не должен стать нужным для `npm run dev`, `npm run check` и обычной работы; образ не должен
содержать `.env`, `seed-dev` и dev-пароли; не плодим вторую формулу, второй конфиг и т. п. — код приложения не меняется,
кроме п. 4.6.

## 3. Подходы

| | Что | Цена |
| --- | --- | --- |
| **A. Образы + пайплайн + памятка, как у roadmap** (выбран владельцем) | три образа, Azure Pipelines → ACR, `docs/deploy.md` | отменяет часть D-K12; приходится адаптировать под drizzle и под `/api` без префикса |
| B. Только памятка «Node на хосте» | D-K12 цел, DevOps сами решают, чем запускать | не соответствует их процессу; отвергнут владельцем |

## 4. Решение

### 4.1. Что переносится

| Из roadmap | В KPI | Что меняется |
| --- | --- | --- |
| `deploy/docker/api.Dockerfile` | `deploy/docker/api.Dockerfile`, цели `api` и `migrate` | нет Prisma и приватного фида `@mtkit`; порт 8000; запуск `node apps/api/dist/platform/server-http.js`; `@kpi/scoring` копируется с `dist` и `package.json` |
| цель `migrate` на `prisma migrate deploy` | цель `migrate` на `drizzle-kit migrate` | версия `drizzle-kit` берётся из lockfile, как у roadmap версия Prisma; конфиг — `apps/api/drizzle.config.ts`, миграции — `src/db/migrations`; нужна только `DATABASE_URL` |
| `deploy/docker/web.Dockerfile` | то же имя | сборка `rsbuild build`; `PUBLIC_API_BASE_URL=/api` по умолчанию (образ один на все стенды) |
| `nginx.conf`, `nginx-security-headers.conf` | то же | статика у нас в `/static/`, не в `/assets/`; `/api/` — явный JSON-404 (маршрутизацию делает край) |
| `.dockerignore` | то же | свой список: `.env*`, `node_modules`, `dist`, `docs`, `.claude`, `.superpowers`, `scripts/seed-*` |
| `pipelines/roadmap-docker-pipeline.yml` | `pipelines/kpi-docker-pipeline.yml` | стадии те же: PreBuild (gitleaks, hadolint, trivy fs) → Verify → Release (build, trivy, push); Verify = `npm ci`, `check-journal`, `npm run check`, `test-integration` на `postgres:16-alpine`, `npm audit --omit=dev --audit-level=high` |
| `docs/deploy.md` | `docs/deploy.md` | схема, порты, health, образы, миграции, таблица переменных KPI, масштабирование, что нужно для выкатки |

**Не переносим:** `docker-compose.yml` и `.env.docker.example` (только Postgres; для стенда есть `npm run coder`),
`.gitleaksignore` (разбор ложных срабатываний roadmap; у KPI свой — будет после первого прогона), скрипты Coder
(уже есть), всё про Prisma, `ENTRA_*`, `HRNNG_*`, `ROADMAP_ENCRYPTION_KEY`.

### 4.2. Образы

- `kpi/api`: пользователь 10001, `readOnlyRootFilesystem`, порт 8000, `HEALTHCHECK` на `/health`, Node PID 1 (корректное завершение уже есть в `platform/lifecycle`), `NODE_ENV=production`. Базовый образ `node:22-alpine`; lockfile содержит musl-биндинги (проверено), отдельных действий не нужно. В образе нет npm и dev-зависимостей.
- `kpi/migrate`: одноразовый образ, запускается **до** новой версии api (Job / init-контейнер); тег совпадает с тегом api. Откатов нет: только обратно совместимые миграции (правило «миграция N работает с кодом N−1» уже в CLAUDE.md).
- `kpi/web`: nginx без root, порт 8080, `/healthz`, SPA-fallback на `index.html` без кэша, `/static/` на год с `immutable`.
- Теги: `latest` и `$(Build.BuildId)` на все три образа, как у roadmap.

### 4.3. Маршрутизация (мой выбор)

Один домен: `/api/*` → api **с отрезанным префиксом** (api не знает про `/api`, как и dev-прокси), всё остальное → web.
Префикс режет край (Ingress/шлюз), а не наш nginx: так образ web остаётся статикой с `readOnlyRootFilesystem`, без
шаблонов и без лишнего прыжка. Это отличие от roadmap (у него api живёт под `/api/v1`) — первым пунктом в `deploy.md`,
с примером для ingress-nginx. Запасной путь, если шлюз префикс резать не умеет, — опция `rewriteUrl` в api;
не делаем, пока не понадобится.

### 4.4. Переменные окружения api (в памятку)

`DATABASE_URL` (secret, обязательна), `AUTH_JWT_SECRET` (secret, ≥ 32 символов, без неё production не стартует),
`AUTH_PROVIDERS=local`, `TRUST_PROXY` (новая, см. 4.6), `CORS_ORIGIN` (при общем домене пусто),
`AUTH_SESSION_TTL_SECONDS`, `AUTH_LOGIN_*`, `SHUTDOWN_TIMEOUT_MS`, `PORT`, `NODE_ENV`, необязательные
`AZURE_DEVOPS_*`. Исходящий трафик: PostgreSQL, Azure DevOps (вызов вне транзакции, только чтение).

### 4.5. Масштабирование

api: **любое число реплик** (INV-9; в roadmap одна — фоновых задач у нас нет, D-K2). Web: две и больше. Postgres 16,
`sslmode=require`, бэкапы. Отсюда `/readiness` (ходит в БД) для балансировки и `/health` (не ходит) для перезапуска.

### 4.6. Единственное изменение кода: `TRUST_PROXY`

`createServer()` не задаёт `trustProxy`, а лимит входа берёт `req.ip` ([di/index.ts](../../../apps/api/src/platform/di/index.ts)).
За прокси все пользователи окажутся одним IP, и 50 попыток за 15 минут станут общим лимитом на всех (отказ в
обслуживании от одного человека). Добавляем `TRUST_PROXY` (число прокси перед api, по умолчанию 0) в
`platform/config` и передаём в `Fastify({ trustProxy })`; тест на то, что `req.ip` берётся из `X-Forwarded-For` только
при включённой настройке. Образец — `TRUST_PROXY` у roadmap.

### 4.7. Документы в том же PR (правило CLAUDE.md)

- `decisions.md`: новая **D-K17** «Docker для сборки и выкладки» — отменяет D-K12 в части образов, Dockerfile,
  `.dockerignore`, nginx (конфиг статики) и образов в CI; **остаётся**: разработка без Docker, без compose, без Makefile.
  D-K12 получает пометку «изменена D-K17»; строка таблицы стека и D-K15 приводятся в соответствие.
- `CLAUDE.md`: строки 28 и 39 (правило «Docker нет вообще» → «только сборка и выкладка, `deploy/docker`»).
- `architecture/01-monorepo.md` §5 и §7, `coder.md` (ссылка на D-K12), `implementation-plan.md` (строка про выкладку),
  `docs/README.md` (строка про `deploy.md`), `open-questions.md` (**Q-K10 закрыт**: Azure Pipelines + ACR + GitOps, как у
  roadmap; реквизиты подтверждает DevOps — мой вывод из «наши ресурсы», проверить).

## 5. Проверка

Локально (нужен запущенный Docker Desktop; сейчас демон не запущен): собрать три образа; `hadolint` по Dockerfile'ам;
поднять `postgres:16-alpine`, прогнать `kpi/migrate` (дважды: повторный запуск ничего не меняет); запустить `kpi/api`
с `NODE_ENV=production` и проверить `/health`, `/readiness` (200, затем 503 при остановленной БД) и отказ старта без
`AUTH_JWT_SECRET`; запустить `kpi/web` и проверить `/healthz`, SPA-fallback, JSON-404 на `/api/`, заголовки.
`npm run check` и тест `TRUST_PROXY`. Пайплайн Azure локально не запустить: сверяем с roadmap построчно.

## 6. Что решаю я (проверьте)

1. Режет `/api` край, а не наш nginx (4.3).
2. `drizzle-kit` в образе `migrate` вместо отдельного скрипта миграции в коде (4.1).
3. Реестр, service connection и шаблоны `DevOps/pipeline-templates` — те же, что у roadmap; имена образов `kpi/*`.
4. Один пайплайн без фильтров по путям: всегда проверяется всё (фильтры из 01-monorepo §7 — потом).
5. Q-K10 закрываем (4.7).
6. Правки идут отдельным PR/коммитом; в рабочем дереве уже 156 незакоммиченных изменений, я их не трогаю.

## 7. Открыто

**Первый вход на задеплоенном стенде** ([Q-K16](../../open-questions.md)). В production нет пути создать первого
администратора: `seed-dev` не запускается, приглашений нет, Entra не подключён. Образы выкатятся и поднимутся, но
войти будет некому. По умолчанию это вне объёма: в `deploy.md` написано прямо. Если нужен тестовый стенд с демо-учётками
(`manager@kpi.local`, `employee@kpi.local`), это отдельное решение владельца: добавить в образ `migrate` явный
флаг `SEED_DEV`, запрещённый при `NODE_ENV=production`.
