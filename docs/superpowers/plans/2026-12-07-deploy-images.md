# Образы и выкладка для DevOps — план реализации

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** DevOps берёт из репозитория три образа (`kpi/api`, `kpi/migrate`, `kpi/web`), пайплайн Azure и памятку и выкатывает KPI тем же процессом, что roadmap.

**Architecture:** Порт комплекта roadmap (`C:\Users\knyaz\Documents\GitHub\roadmap`: `deploy/docker/`, `pipelines/`, `docs/deploy.md`), адаптированный под KPI: drizzle вместо Prisma, api без префикса `/api`, rsbuild вместо Vite, без приватного npm-фида. Код приложения меняется в одном месте: настройка `TRUST_PROXY`. Решение D-K17 снимает D-K12 только для сборки и выкладки.

**Tech Stack:** Docker BuildKit, `node:22-alpine`, `nginx/nginx-unprivileged`, Azure Pipelines, Fastify 5, zod 4, drizzle-kit 0.31.11 (версии образа `migrate` берутся из lockfile), `node:test`.

**Spec:** [2026-12-07-deploy-images-design.md](../specs/2026-12-07-deploy-images-design.md). Источник переноса — репозиторий roadmap (читать оттуда, не по памяти).

## Global Constraints

- Node ≥ 22, npm ≥ 11 (`engines`); базовый образ `node:22-alpine`, в стадиях сборки ставится `npm@11`; в финальных образах npm нет.
- `npm install`/`npm ci` только в корне репозитория, никогда в `apps/*`; `package.json` и `package-lock.json` не меняются.
- Образы: `kpi/api` (цель `api`, порт 8000), `kpi/migrate` (цель `migrate`), `kpi/web` (порт 8080); пользователь `10001:10001`; работа с `readOnlyRootFilesystem` (писать только в `/tmp`); теги `latest` и `$(Build.BuildId)`.
- Контекст сборки — корень репозитория; Dockerfile'ы лежат в `deploy/docker/`.
- В образах нет `.env`, `seed-dev` и dev-паролей; секреты только через окружение.
- Docker только для сборки и выкладки (D-K17): никакого compose и Makefile, `npm run dev` и `npm run check` Docker не нужен, `scripts/coder-up.sh` не трогаем.
- Маршруты api без префикса `/api`; префикс режет край (Ingress/шлюз); web собирается с `PUBLIC_API_BASE_URL=/api`.
- Документы на русском, идентификаторы и комментарии в коде приложения на английском; комментарии в `deploy/` и `pipelines/` на русском, как у roadmap.
- Коммиты: область `api`, `infra` или `docs`; заканчиваются строкой `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. Файлы добавляются **только по явным путям**, никогда `git add -A` и `git add .`.
- Работа идёт только в отдельном worktree (Task 0): в основном дереве 156 чужих незакоммиченных изменений, 8 из целевых файлов среди них; их не трогаем и не коммитим.

## Review Focus

1. `TRUST_PROXY=abc`, `-1`, `1.5` — процесс обязан не стартовать (fail-fast, как у остальных настроек). Тест в Task 1.
2. Клиент сам подставил лишний `X-Forwarded-For` при `TRUST_PROXY=1` — берётся адрес, добавленный доверенным прокси, а не подделка. Тест в Task 1.
3. `NODE_ENV=production` без `AUTH_JWT_SECRET` — контейнер api завершается с ненулевым кодом и называет переменную. Проверка в Task 2.
4. БД недоступна: `/health` отвечает 200 (под не перезапускают), `/readiness` — 503 (под выводят из балансировки). Проверка в Task 2.
5. Обновление страницы на глубокой ссылке SPA (`/admin/team`) отдаёт `index.html` без кэша, а отсутствующий `/static/…` — 404, а не HTML вместо JS. Проверка в Task 3.

---

### Task 0: Изолированный workspace и база для сравнения

**Files:**
- Create: worktree `.claude/worktrees/deploy-images`, ветка `infra/deploy-images` от `HEAD`
- Move: `docs/superpowers/specs/2026-12-07-deploy-images-design.md` и этот план из основного дерева в worktree (те же пути)

**Interfaces:**
- Produces: рабочая папка, где `git status` чист; все следующие задачи выполняются в ней.

- [ ] **Step 1:** Создать worktree: `git worktree add -b infra/deploy-images .claude/worktrees/deploy-images HEAD` (из корня основного дерева; если harness даёт `EnterWorktree` и пользователь разрешает — использовать его). Папку `.claude/worktrees/` добавить в `.git/info/exclude` основного дерева (локально, `.gitignore` не менять), чтобы worktree не светился в его `git status`. Проверить: `git -C .claude/worktrees/deploy-images status --short` пуст.
- [ ] **Step 2:** Скопировать в worktree спецификацию и этот план (те же относительные пути), удалить оригиналы из основного дерева (это неотслеживаемые файлы автора плана), закоммитить: `docs: дизайн и план образов выкладки`.
- [ ] **Step 3:** В worktree: `npm ci`. Затем `npm run check`; записать результат как базу (красный `HEAD` — не повод чинить чужое: фиксируем, какие проверки падали до нас).

### Task 1: `TRUST_PROXY` в api

**Files:**
- Modify: `apps/api/src/platform/config/index.ts` (схема), `apps/api/src/platform/http/server.ts` (`createServer`), `apps/api/src/platform/http/index.ts` (передать настройку; поправить комментарий над `buildApp`: «the proxy (dev: Rsbuild, prod: the web server)» → «the edge (dev: Rsbuild, prod: the ingress/gateway)»), `apps/api/.env.example`
- Modify (документы): `docs/backend/05-access.md` (строка про лимиты входа — добавить, что IP клиента берётся из `X-Forwarded-For` только при `TRUST_PROXY`), `docs/backend/03-file-structure.md` и `docs/architecture/04-scaffold.md` (в списки настроек добавить `TRUST_PROXY`)
- Test: `apps/api/src/platform/config/trust-proxy.test.ts` (создать, по образцу `azure.test.ts`: тот же приём с `process.env.DATABASE_URL ??=` и динамическим импортом), `apps/api/src/platform/http/server.test.ts` (создать)

**Interfaces:**
- Produces: `Config.TRUST_PROXY: number` (целое ≥ 0, по умолчанию 0); `createServer(options?: { trustProxy?: number }): FastifyInstance`.

- [ ] **Step 1: Тесты.** `trust-proxy.test.ts`: `parseConfig({ DATABASE_URL })` даёт `TRUST_PROXY === 0`; `'1'` даёт `1`; для `'abc'`, `'-1'`, `'1.5'` `parseConfig` бросает ошибку, в тексте которой есть `TRUST_PROXY`. `server.test.ts` (импорт `createServer` без env, он не читает конфиг): маршрут `GET /ip` возвращает `req.ip`; `createServer()`: запрос с `remoteAddress: '10.0.0.1'` и заголовком `x-forwarded-for: 203.0.113.7` даёт `'10.0.0.1'`; `createServer({ trustProxy: 1 })`: тот же запрос даёт `'203.0.113.7'`, а заголовок `198.51.100.9, 203.0.113.7` — тоже `'203.0.113.7'` (подделанная первая запись игнорируется).
- [ ] **Step 2:** Запустить `cd apps/api && node --import tsx --test src/platform/config/trust-proxy.test.ts src/platform/http/server.test.ts`. Ожидается: падают все новые проверки.
- [ ] **Step 3:** В схеме: `TRUST_PROXY: z.coerce.number().int().min(0).default(0)` с английским комментарием «number of reverse proxies in front of the api; 0 = trust none» (по стилю соседних полей). В `createServer`: параметр `options: { trustProxy?: number } = {}`, в `Fastify({...})` — `trustProxy: n > 0 ? n : false`. В `buildApp`: `createServer({ trustProxy: config.TRUST_PROXY })`.
- [ ] **Step 4:** Повторить команду из Step 2: все зелёные. Затем `npm run lint -w @kpi/api && npm run typecheck -w @kpi/api && npm test -w @kpi/api`: без ошибок.
- [ ] **Step 5:** `.env.example`: блок с комментарием и закомментированной строкой `# TRUST_PROXY=1` («за Ingress обычно 1; без неё все клиенты делят лимит входа на IP прокси»). Правки трёх документов (см. Files).
- [ ] **Step 6: Коммит** `feat(api): TRUST_PROXY — IP клиента за обратным прокси` с путями: оба файла `src/platform/http/*.ts`, `config/index.ts`, оба новых теста, `.env.example`, три документа.

### Task 2: образы `api` и `migrate`, `.dockerignore`

**Files:**
- Create: `deploy/docker/api.Dockerfile`, `.dockerignore`

**Interfaces:**
- Consumes: Task 1 не нужен для сборки; `TRUST_PROXY` всего лишь переменная окружения.
- Produces: цели `api` и `migrate`; локальные теги `kpi/api:local`, `kpi/migrate:local`. Контракт `api`: рабочая папка `/app/apps/api`, `CMD ["node","dist/platform/server-http.js"]`, `PORT=8000`, `EXPOSE 8000`, `HEALTHCHECK` на `/health`. Контракт `migrate`: `ENTRYPOINT` — `drizzle-kit` из `/opt/migrate/node_modules/.bin`, `CMD ["migrate"]`, нужна только `DATABASE_URL`.

- [ ] **Step 1:** Запустить Docker Desktop (`Start-Process "C:\Program Files\Docker\Docker\Docker Desktop.exe"`) и ждать, пока `docker info --format '{{.ServerVersion}}'` не ответит. Не ответил за 3 минуты — остановиться и спросить пользователя.
- [ ] **Step 2: `api.Dockerfile`** по образцу `roadmap/deploy/docker/api.Dockerfile` (комментарии на русском, `# syntax=docker/dockerfile:1.7`, `ARG NODE_IMAGE=node:22-alpine`), стадии: `base` (alpine upgrade, `npm install -g npm@11`) → `deps` (копирует корневые `package.json` и `package-lock.json` и `package.json` трёх workspaces `apps/api`, `apps/web`, `packages/scoring`; `npm ci --ignore-scripts --no-audit --no-fund --workspace=@kpi/api --workspace=@kpi/scoring`) → `build` (копирует `tsconfig.base.json`, `packages/scoring`, `apps/api`; `npm run build -w @kpi/scoring && npm run build -w @kpi/api`) → `prod-deps` (то же с `--omit=dev`, `npm cache clean`) → `runtime` (из `base`, без `/usr/local/lib/node_modules/npm`, `npm`, `npx`) → `migrate-tools` → `migrate` → `api` (последней в файле, чтобы быть целью по умолчанию). Без `--secret` и `.npmrc`: приватного фида у KPI нет. Стадия `api`: `ENV NODE_ENV=production PORT=8000`, пользователь 10001, копирует `node_modules` из `prod-deps`, `packages/scoring/package.json` и `dist` (симлинк `node_modules/@kpi/scoring` указывает на `../../packages/scoring`, пути обязаны совпасть), `apps/api/package.json` и `dist`. `migrate-tools`: в `/opt/migrate` ставит `drizzle-kit`, `drizzle-orm`, `postgres` **точных версий из lockfile** (читать из `package.json` пакетов в стадии `deps`, как roadmap читает версию prisma); `migrate` копирует туда `apps/api/drizzle.config.ts` и `apps/api/src/db/migrations` в `src/db/migrations` (пути `out` в конфиге относительные; схема для `migrate` не нужна, это проверено заранее), `HEALTHCHECK NONE`, `HOME=/tmp`, `USER 10001:10001`.
- [ ] **Step 3: `.dockerignore`** по образцу roadmap с правками: оставить исключения секретов (`.env`, `.env.*`, `**/.env*` с разрешением `.env.example`), `node_modules`, `dist`, `.git`, `.claude`, `.superpowers`, `docs`, `pipelines`, `*.md`, `.mock.log`, `apps/api/test`, `*.log`; убрать пункты про `native`, `.vercel`, `.next`, `.turbo`, `scripts/test-*`; `deploy/` в игнор не входит (нужен web).
- [ ] **Step 4: Линт.** `docker run --rm -i hadolint/hadolint hadolint --failure-threshold error - < deploy/docker/api.Dockerfile`. Ожидается: код 0.
- [ ] **Step 5: Сборка.** `DOCKER_BUILDKIT=1 docker build -f deploy/docker/api.Dockerfile --target api -t kpi/api:local .` и то же для `--target migrate -t kpi/migrate:local`. Ожидается: обе успешны. Падение на `npm ci` из-за нативных биндингов или `--ignore-scripts` — чинить в Dockerfile (убрать `--ignore-scripts` только если это причина, и записать почему в комментарий).
- [ ] **Step 6: Содержимое.** `docker run --rm --entrypoint sh kpi/api:local -c 'id -u; ls -A /app /app/apps/api; command -v npm || echo no-npm'` — ожидается `10001`, в списках нет `.env`, `src`, `seed*`, и `no-npm`.
- [ ] **Step 7: Миграции.** Поднять одноразовую сеть и `postgres:16-alpine` (пользователь и база `kpi`, пароль случайный, не печатать), дождаться `pg_isready`. Дважды запустить `docker run --rm --network <сеть> -e DATABASE_URL=… kpi/migrate:local`. Ожидается: оба раза код 0; число строк в `drizzle.__drizzle_migrations` равно числу файлов `apps/api/src/db/migrations/*.sql`.
- [ ] **Step 8: Api.** Запустить `kpi/api:local` с `--read-only --tmpfs /tmp`, `DATABASE_URL`, случайным `AUTH_JWT_SECRET` (≥ 32 символов), портом `-p 18000:8000`; `NODE_ENV` **не передавать**: должно работать значение из образа. Ожидается: `curl -i localhost:18000/health` — 200 и `{"status":"ok","role":"http"}`; `/readiness` — 200; `/docs` — 404 (Swagger в production выключен). Остановить контейнер Postgres: `/readiness` — 503, `/health` — по-прежнему 200. Затем запустить образ **без** `AUTH_JWT_SECRET` (и снова без `NODE_ENV`): ненулевой код выхода и `AUTH_JWT_SECRET` в выводе; это же доказывает, что `NODE_ENV=production` зашит в образ.
- [ ] **Step 9:** Убрать контейнеры и сеть. **Коммит** `feat(infra): образы api и migrate` — `deploy/docker/api.Dockerfile`, `.dockerignore`.

### Task 3: образ `web`

**Files:**
- Create: `deploy/docker/web.Dockerfile`, `deploy/docker/nginx.conf`, `deploy/docker/nginx-security-headers.conf`

**Interfaces:**
- Consumes: `.dockerignore` из Task 2.
- Produces: образ `kpi/web:local`: порт 8080, `/healthz`, пользователь 10001.

- [ ] **Step 1:** Скопировать три файла из `roadmap/deploy/docker/` и применить правки. `web.Dockerfile`: workspaces `@kpi/web` и `@kpi/scoring` (оба нужны: web импортирует `@kpi/scoring`), сборка `npm run build -w @kpi/scoring && npm run build -w @kpi/web`, `ARG PUBLIC_API_BASE_URL=/api` и `ENV` с тем же именем (вместо `VITE_*`), `npm install -g npm@11` в стадии сборки, база `nginx/nginx-unprivileged:1.30-alpine` (не нашёлся тег — взять ближайший стабильный `-alpine` и записать в комментарий). `nginx.conf`: блок вечного кэша — `location ^~ /static/` (было `/assets/`), с `immutable` (имена хэшированы, проверено), `try_files $uri =404`; остальное как у roadmap (`/healthz`, регулярка для иконок с кэшем на час, `/api/` — явный JSON-404 `NOT_FOUND`, SPA-fallback с `Cache-Control: no-cache`). Заголовки безопасности — без изменений; CSP не добавляем (вне объёма).
- [ ] **Step 2:** `hadolint` по `web.Dockerfile` (команда как в Task 2): код 0. Сборка `docker build -f deploy/docker/web.Dockerfile -t kpi/web:local .`: успех.
- [ ] **Step 3: Проверка.** Запустить с `--read-only --tmpfs /tmp -p 18080:8080`. Ожидается: `/healthz` — 200 `ok`; `/` — 200, `Cache-Control: no-cache`, заголовок `X-Content-Type-Options: nosniff`; `/admin/team` — 200 с тем же телом, что у `/`; реальный `/static/js/<файл из dist>` — 200 с `immutable`; `/static/js/nope.js` — 404 (не HTML); `/api/anything` — 404 и тело `{"error":{"code":"NOT_FOUND",…}}`; `docker ps` показывает `healthy`. Бандл знает базовый путь: `grep -rl '/api' /usr/share/nginx/html/static/js` внутри образа находит файл.
- [ ] **Step 4:** Остановить контейнер. **Коммит** `feat(infra): образ web (nginx со статикой)` — три файла.

### Task 4: пайплайн Azure

**Files:**
- Create: `pipelines/kpi-docker-pipeline.yml`

**Interfaces:**
- Consumes: имена из Task 2 и 3 (`deploy/docker/api.Dockerfile` цели `api`/`migrate`, `deploy/docker/web.Dockerfile`).
- Produces: пайплайн с стадиями `PreBuild` → `Verify` → `Release` и еженедельным аудитом.

- [ ] **Step 1:** Взять `roadmap/pipelines/roadmap-docker-pipeline.yml` как основу, сохранив триггер, расписание, `resources.repositories`, `dockerRegistryServiceConnection`, `containerRegistry` и ссылки на шаблоны `DevOps/pipeline-templates` без изменений (реквизиты roadmap: допущение из спецификации §6, подтверждает DevOps; в начале файла комментарий об этом). Правки: репозитории образов `kpi/api`, `kpi/migrate`, `kpi/web`; пути Dockerfile'ов; **удалить** всё про приватный фид (`npmrcPath`, `npmAuthenticate@0`, `--secret`, копирование и удаление `.npmrc`).
- [ ] **Step 2: Стадия Verify** (одна job, Node 22.x), шаги по порядку: `npm ci --no-audit --no-fund`; `npm run check-journal`; `npm run check` (включает сборку); временный `postgres:16-alpine` на `127.0.0.1:55432` с `POSTGRES_HOST_AUTH_METHOD=trust` и ожиданием через `pg_isready -h 127.0.0.1` (шаг из roadmap, сохранить); `npm run migrate` на пустой базе (`DATABASE_URL: postgresql://postgres@127.0.0.1:55432/postgres`); `npm run test-integration` с той же `DATABASE_URL`; `npm audit --omit=dev --audit-level=high`. Шаги про Prisma и e2e roadmap удалить.
- [ ] **Step 3: PreBuild и Release** — как у roadmap: gitleaks, hadolint по обоим Dockerfile'ам (`api.Dockerfile`, `web.Dockerfile`), `trivy fs`; Release только с `main`: сборка трёх образов (`api`, `migrate` с общей кэшированной частью, `web`), скан каждого шаблоном `trivy-scan.yml`, push `latest` и `$(tag)`.
- [ ] **Step 4: Проверка.** YAML разбирается: `node -e "require('yaml').parse(require('fs').readFileSync('pipelines/kpi-docker-pipeline.yml','utf8'))"` без ошибки. `grep -nE "npmrc|mtkit|prisma|roadmap/" pipelines/kpi-docker-pipeline.yml` — пусто. Три образа встречаются в каждом из этапов build, scan и push (проверить глазами по `displayName`). Запустить сам пайплайн нельзя: сверка с roadmap построчно, расхождения должны быть только из Step 1–3.
- [ ] **Step 5: Коммит** `feat(infra): пайплайн Azure для образов KPI` — один файл.

### Task 5: памятка для DevOps

**Files:**
- Create: `docs/deploy.md`
- Modify: `docs/README.md` (в таблицу порядка чтения — строка для DevOps; в таблицу владельцев — строка «Образы, выкладка, переменные окружения, health | `deploy.md`»)

**Interfaces:**
- Consumes: порты, имена образов и переменные из Task 1–3.

- [ ] **Step 1:** Написать `docs/deploy.md` на русском по структуре `roadmap/docs/deploy.md`, с данными KPI. Обязательно: схема (один домен; `/api/*` → api **с отрезанным префиксом**, остальное → web) и **первым пунктом** предупреждение про префикс с примером для ingress-nginx (`rewrite-target`, путь `/api(/|$)(.*)`); таблица компонентов (web 8080, api 8000, migrate); health (`/health` не ходит в БД, `/readiness` ходит, `/healthz` у web; снаружи `/api/health`, `/api/readiness`); образы и теги; локальная сборка тремя командами `docker build`; порядок миграций (`kpi/migrate` до новой версии api, тег совпадает, откатов нет, миграция N работает с кодом N−1); таблица переменных с колонками «Где» (Secret/ConfigMap) и «Обязательна»: `DATABASE_URL`, `AUTH_JWT_SECRET`, `AUTH_PROVIDERS`, `TRUST_PROXY` (за Ingress `1`), `CORS_ORIGIN`, `AUTH_SESSION_TTL_SECONDS`, `AUTH_LOGIN_MAX_PER_EMAIL`, `AUTH_LOGIN_MAX_PER_IP`, `AUTH_LOGIN_WINDOW_SECONDS`, `SHUTDOWN_TIMEOUT_MS`, `PORT`, `HOST`, `NODE_ENV`, `AZURE_DEVOPS_*`; исходящий трафик (Postgres, Azure DevOps); масштабирование (api любое число реплик по INV-9, web две и больше; обе без записи на диск); «что нужно для выкатки»; раздел «Вход»: `AUTH_PROVIDERS=local`, в пустой базе входить некому, `seed-dev` в production не запускается, первого администратора нет до Entra ([Q-K16](open-questions.md)).
- [ ] **Step 2: Сверка с кодом.** Каждая переменная из `apps/api/.env.example` (включая закомментированные) названа в памятке: `grep -oE '^#? ?[A-Z][A-Z0-9_]{3,}=' apps/api/.env.example | tr -d '# =' | sort -u | while read v; do grep -q "$v" docs/deploy.md || echo "MISSING $v"; done`. Ожидается: пусто.
- [ ] **Step 3: Коммит** `docs: памятка по выкладке для DevOps` — `docs/deploy.md`, `docs/README.md`.

### Task 6: решение D-K17 и согласование документов

**Files (все Modify):**
- `docs/decisions.md`, `CLAUDE.md`, `docs/architecture/01-monorepo.md`, `docs/coder.md`, `docs/implementation-plan.md`, `docs/open-questions.md`, `scripts/dev.mjs` (только первый комментарий)

**Interfaces:**
- Produces: ссылки на `D-K17` и `docs/deploy.md`, на которые уже ссылаются Task 1–5.

- [ ] **Step 1: `decisions.md`.** Строка таблицы стека «Разработка» — «без Docker и Makefile ([D-K12]); сборка и выкладка — образы ([D-K17]); две реплики api в dev». Заголовок D-K12 получает пометку «изменена D-K17» и ссылку. В D-K15 фраза про отсутствие образа приложения, Dockerfile, compose и nginx заменяется на «образы приложения собирает только пайплайн выкладки (D-K17)». В конец раздела 2 добавить **D-K17. Docker для сборки и выкладки (2026-12-07):** разрешены Dockerfile'ы в `deploy/docker/`, `.dockerignore`, nginx со статикой, образы в CI, `docs/deploy.md`; остаются запрещены Docker и compose в разработке, Makefile и любая зависимость `npm run dev` / `npm run check` от Docker; причина — решение владельца: выкладка DevOps идёт образами через GitOps и ACR, как у roadmap; риск — расхождение «разработка на хосте, прод в контейнере», смягчён одним lockfile, `npm ci` и той же Node 22.
- [ ] **Step 2: `CLAUDE.md`.** Строка 28: «Всё из корня; для разработки Docker не нужен: …». Строка 39 заменяется на: Docker только для сборки и выкладки ([D-K17]): `deploy/docker/`, `.dockerignore`, `pipelines/`, [выкладка](docs/deploy.md); в разработке и в `npm run check` его нет, compose для разработки и Makefile не добавлять.
- [ ] **Step 3: `01-monorepo.md`.** §5: абзац про Docker (строка 78) — разработка без Docker, образы только для выкладки (D-K17), стенд Coder держит в Docker Postgres (D-K15) без изменений; маркеры «Край» и «Prod»: prod — образы `kpi/api`, `kpi/migrate`, `kpi/web`, край режет `/api`, ссылка на `deploy.md`; в «Миграциях» — образ `kpi/migrate`. §7: ссылка на `pipelines/kpi-docker-pipeline.yml`, стадии `PreBuild → Verify → Release`, оговорка «в первой версии фильтры по путям не применяются, проверяется всё»; Q-K10 закрыт.
- [ ] **Step 4: остальное.** `coder.md` (раздел «Docker только для Postgres»: убрать «D-K12 запрещает Docker в проекте», оставить смысл исключения, добавить ссылку на D-K17 и `deploy.md`). `implementation-plan.md` (строка 108 разделить: `- [x] Образы и пайплайн выкладки (D-K17)` и `- [ ]` на резервное копирование, роли БД, CSP). `open-questions.md`: Q-K10 — «**закрыт 2026-12-07**» в основной таблице и строка в «Закрытых»: Azure Pipelines + ACR + GitOps, Docker для сборки и выкладки → [D-K17], [deploy.md]. `scripts/dev.mjs`: в первом комментарии «(docs/decisions.md D-K12)» → «(docs/decisions.md D-K12, D-K17)».
- [ ] **Step 5: Проверка.** `grep -rnE "Docker не используется|Docker в проекте нет|запрещает Docker|образа приложения, Dockerfile" CLAUDE.md docs --include=*.md` — найтись может только тело D-K12 с пометкой «изменена D-K17» и история в `docs/superpowers/`. Все относительные ссылки в изменённых `.md` ведут на существующие файлы: `node` в один проход по `](…)` изменённых файлов. `npm run lint -w @kpi/api` и `npm run check-versions` зелёные (в `scripts/dev.mjs` правка комментария).
- [ ] **Step 6: Коммит** `docs: D-K17 — Docker для сборки и выкладки` — семь файлов.

### Task 7: итоговая проверка и передача

**Files:** нет изменений.

- [ ] **Step 1:** `npm run check` в worktree: результат не хуже базы из Task 0 Step 3 (новых падений нет).
- [ ] **Step 2:** `git status --short` пуст; `git log --oneline main..HEAD` показывает коммиты Task 0–6; `docker ps -a` и `docker network ls` без наших контейнеров и сетей.
- [ ] **Step 3:** Отчёт пользователю без ветки в push и без PR (их он просит отдельно): что сделано, что проверено вживую (образы, миграции дважды, health, 503 при остановленной БД, JWT, статика), что **не** проверено (пайплайн Azure, `trivy`, реальные Ingress и GitOps), допущения из спецификации §6 для подтверждения DevOps, предупреждение Q-K16 (войти на стенде некому).
