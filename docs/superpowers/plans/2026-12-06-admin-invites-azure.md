# Администрирование команды: приглашения, Azure DevOps, должности — план реализации

> **2026-12-07: приглашения отменены ([D-K16](../../decisions.md)).** Всё про ссылки, токены, `invites` и `invite-admin` ниже — история; Azure DevOps, должности и проекты в силе.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Руководитель набирает команду из людей Azure DevOps, выдаёт им ссылки-приглашения для установки пароля, ведёт должности и проекты подразделения; администратор так же добавляет руководителей.

**Architecture:** Новый модуль `invites` (deps `users`, `access`); Azure-клиент в `platform/azure`, адаптеры людей — в `users`, проектов — в `directories`; кэши `azure_people` (владелец `users`) и `azure_projects` (владелец `directories`). Приглашение привязано к уже созданному пользователю без пароля и лишь задаёт ему пароль. Web: срезы FSD на перенесённом `shared/ui`.

**Tech Stack:** Fastify 5, Drizzle + PostgreSQL 16, Zod 4, `jose`, `node:test` (api); React 19, Rsbuild, RTK Query (кодогенерация из OpenAPI), react-i18next, rstest (web).

**Spec:** `docs/superpowers/specs/2026-12-06-admin-invites-azure-design.md` (утверждён 2026-12-06). Образцы кода: `C:\Users\knyaz\Documents\GitHub\Astra` (приглашения) и `C:\Users\knyaz\Documents\GitHub\roadmap\apps\api\src\modules\roadmap` (Azure); пути — в §8а спецификации.

## Global Constraints

- Стек и правила — `docs/decisions.md`, `docs/backend/03-file-structure.md`, `docs/frontend/02-structure.md`. Модуль видит чужой только `ports/` по ребру `module-graph.json`; чужая таблица и join запрещены.
- Запрещено: `any`, `!`, `@ts-ignore`, `eslint-disable`; `process.env` вне `platform/config`; `Date.now/new Date/randomUUID` вне `platform/clock`; сетевой вызов внутри транзакции; проверка роли вне `access`.
- Use-case: права → домен → транзакция; возвращает `Result<T, DomainError>`; один use-case на файл `make<Action>(deps)`; `*.test.ts` рядом; подделки литеральные, `runInTx` — passthrough.
- Каждая схема Zod `.strict()` и `.register(z.globalRegistry, { id })`; у каждого маршрута `operationId` (`<ресурс><Действие>`) и `tags`; аноним отсекается в `onRequest` (401 раньше 422).
- Приглашение: токен — 32 случайных байта (`base64url`); ищется по `sha256`; копия запечатана AES-256-GCM, ключ из `AUTH_JWT_SECRET`; срок 7 дней; ссылка `/invite#<токен>`, в API токен только в теле POST; неизвестный, истёкший, использованный, отозванный токен неразличимы — `invite.invalid`; права пригласившего проверяются **при принятии**; принятие — под блокировкой строки приглашения; для `grants_admin` `token_sealed` не хранится и ссылка повторно не показывается.
- Azure: Graph `https://vssps.dev.azure.com/{org}/_apis/graph/users?api-version=7.1-preview.1` с `continuationToken`; проекты `{orgUrl}/_apis/projects?api-version=7.1`; PAT (`AZURE_DEVOPS_PAT`) либо приложение Entra (`TENANT_ID/CLIENT_ID/CLIENT_SECRET`, выигрывает при полном наборе); доступы только в окружении. Пустой или полностью отфильтрованный ответ — ошибка, кэш не меняется. Люди без e-mail не предлагаются (`ignored`).
- INV-1: человек Azure, уже привязанный к пользователю **или** с e-mail существующего пользователя в любом подразделении, скрыт и неотличим от несуществующего (404 `azure_person.not_found`).
- Коды ошибок `entity.reason`; новый маршрут, таблица, действие, ребро графа — в документах **тем же PR** (`npm run check-docs`). Таблица без строки в `platform/db/schema.ts` в миграцию не попадёт.
- i18n: ключ в `locales/ru/*.json` **и** `locales/en/*.json`, код ошибки сервера — в `errors.json`; `npm run check-locales`.
- Отклонения от спецификации, продиктованные репозиторием: (1) ошибки Azure — `TransportError` 503 (`azure.not_configured`, `azure.unavailable`), а не 502: множество транспортных статусов закрыто (`401 | 429 | 503`); (2) вместо `job_title.manage`, `azure.sync` используются существующие `directory.manage` и новое `team.member.add`; новых действий три: `team.member.add`, `team.member.remove`, `invite.manage`; (3) код `user.manager_exists` уже определён в `05-access.md` §8 и переиспользуется; (4) перевыпуск — это повторный `invitesCreate` для того же пользователя: он в одной транзакции отзывает прежние ожидающие приглашения; (5) в `invites` хранится копия `department_id` без FK (join с `users` запрещён); (6) web-маршрут управления командой — `/admin/team` (`/team` занят списком оценок), должности и проекты монтируются в существующую `widgets/directories-admin`.
- Коммиты — только если пользователь разрешил их в этой сессии.

## Review Focus

1. Две одновременные попытки принять одну ссылку — проходит ровно одна, вторая получает `invite.invalid` (Task 10).
2. Azure отвечает пустым списком, одними служебными учётками или 401 (PAT без Graph) — кэш людей и проектов не меняется, ответ 503 (Task 3, 5, 7).
3. У человека Azure e-mail совпадает с пользователем другого подразделения или e-mail отсутствует — человек не предлагается, ответ списка не выдаёт причину (Task 5, 15).
4. Пригласивший деактивирован или потерял `invite.manage` после выдачи ссылки — `invitesCheck` и `invitesAccept` отвечают как на неизвестный токен (Task 10).
5. Страница `/invite` открыта без фрагмента, с пустым или мусорным токеном — показывает состояние «ссылка недействительна», не падает и не шлёт запрос с пустым токеном (Task 12).

---

## Предусловие (ворота)

Задачи 1–3 не требуют чужого кода. Перед Task 4 проверить, что пакеты A, D, E плана (`docs/implementation-plan.md` §0) слиты: в `apps/api/src` есть `platform/auth` (`password.ts`, `session-token.ts`, `requireViewer`), `platform/di/index.ts`, `platform/rate-limit`, `modules/{users,access,directories,activity,departments}`. Команда: `ls apps/api/src/modules apps/api/src/platform`. Если чего-то нет — остановиться и сообщить; не писать заглушки чужих модулей. Имена типов из E (`Viewer`, `PermissionChecker`, `ChangeRecorder`, `TxRunner`, `Clock`) ниже — по `docs/backend/03-file-structure.md` и `05-access.md`; если в коде названы иначе, менять имена, не поведение. Перед правками файлов E согласовать с их владельцем (сессия «Premii fact логика и документация»).

---

### Task 1: Документы и граф модулей

**Files:**
- Modify: `docs/architecture/module-graph.json`, `docs/backend/02-data-model.md`, `docs/backend/04-contracts.md`, `docs/backend/05-access.md`, `docs/decisions.md`, `docs/open-questions.md`, `docs/architecture/04-scaffold.md`, `docs/implementation-plan.md`, `docs/product/01-business-logic.md`, `docs/frontend/02-structure.md`
- Test: `apps/api/eslint/boundaries.test.js` (существует), `npm run check-docs`

**Interfaces:**
- Produces: каталог маршрутов (операции ниже) — истина для Task 6–10 и 12–13.

Каталог новых операций (строки в `04-contracts.md` §6; **I** — `Idempotency-Key`, **V** — `version`):

| operationId | Метод и путь | Доступ | Заметка |
| --- | --- | --- | --- |
| `azurePeopleList` | GET `/azure/people?q&limit&cursor` | `team.member.add` | keyset; скрытые не различимы |
| `azurePeopleSync` | POST `/azure/people/sync` | `team.member.add` I | → `{ synced, ignored }` |
| `teamMemberAdd` | POST `/team/members` | `team.member.add` I | `{ azurePersonId, role, jobTitleId?, departmentId? }`; `role=manager` ещё требует `user.manage`; `departmentId` только у `is_admin` |
| `teamMemberRemove` | DELETE `/team/members/:id` | `team.member.remove` | только без пароля; иначе 409 `team_member.in_use` |
| `invitesList` | GET `/invites?departmentId` | `invite.manage` | ожидающие, со ссылкой (кроме администраторских) |
| `invitesCreate` | POST `/invites` | `invite.manage` I | `{ userId }`; отзывает прежние ожидающие того же пользователя |
| `invitesRevoke` | DELETE `/invites/:id` | `invite.manage` | |
| `invitesCheck` | POST `/auth/invite/check` | — | `{ token }` → `{ email, displayName, expiresAt }`; лимит по адресу |
| `invitesAccept` | POST `/auth/invite/accept` | — | `{ token, password }` → `{ token, expiresAt }` сессии; лимит |
| `jobTitlesCreate` | POST `/job-titles` | `directory.manage` I | `{ name, departmentId? }` |
| `jobTitlesUpdate` | PATCH `/job-titles/:id` | `directory.manage` V | переименование не сбрасывает баллы |
| `jobTitlesDelete` | DELETE `/job-titles/:id?version=` | `directory.manage` V | 409 `job_title.in_use` |
| `azureProjectsList` | GET `/azure/projects` | `directory.manage` | активные проекты организации + признак «уже подключён» |
| `azureProjectsSync` | POST `/azure/projects/sync` | `directory.manage` I | → `{ synced }` |
| `projectsAttach` | POST `/projects/attach` | `directory.manage` I | `{ azureProjectIds[] }` |
| `projectsDetach` | DELETE `/projects/:id` | `directory.manage` | 409 `project.in_use` |

Строку `projectsSync` (`DEFERRED`) удалить: её заменяют `azureProjectsSync` + `projectsAttach`.

- [ ] **Step 1:** Написать владельцу пакета E (сессия «Premii fact логика и документация»): какие файлы из списка выше затрагиваются; дождаться подтверждения, что параллельных правок нет.
- [ ] **Step 2:** `module-graph.json`: модуль `invites` `{ "deps": ["users", "access"], "tables": ["invites"] }`; `azure_people` в `users.tables`; `azure_projects` в `directories.tables`.
- [ ] **Step 3:** `02-data-model.md`: таблицы `azure_people`, `azure_projects`, `invites` (колонки — Task 4, 7, 9), столбец `users.azure_person_id`, `password_hash` nullable; `04-contracts.md`: строки каталога выше, коды ошибок; `05-access.md`: действия `team.member.add`, `team.member.remove`, `invite.manage` в §3, столбцы матрицы §4 (manager ✅, `is_admin` ✅ — для всех трёх), §7 «Первый администратор» — приглашение-ссылка, идемпотентная команда вместо одноразового пароля.
- [ ] **Step 4:** `decisions.md` — запись D-K13 «Приглашения и Azure DevOps в KPI» (номера до D-K12 заняты) (снимает «приглашения не переносить», возвращает `secret-box`); `open-questions.md` — Q-K3 и Q-K8 «закрыт 2026-12-06»; `04-scaffold.md` — `secret-box.ts` остаётся; `implementation-plan.md` — пакет L; `01-business-logic.md` §2–3 — кто создаёт должности, откуда сотрудники и проекты; `frontend/02-structure.md` — маршруты `/invite`, `/admin/team` и срезы из Task 12–13.
- [ ] **Step 5:** Run (корень): `npm run check-docs` и (cwd `apps/api`) `node --import tsx --test eslint/boundaries.test.js`. Expected: оба зелёные, граф без циклов.
- [ ] **Step 6: Commit** `docs: invites, azure directory and job titles for team admin`

### Task 2: `platform/auth/secret-box`

**Files:**
- Create: `apps/api/src/platform/auth/secret-box.ts`
- Test: `apps/api/src/platform/auth/secret-box.test.ts`

**Interfaces:**
- Produces: `interface SecretBox { seal(plain: string): string; open(sealed: string): string | null }`; `createSecretBox(secret: string): SecretBox`; экспорт из `platform/auth/index.ts`.

- [ ] **Step 1: Write the failing test** — перенести `Astra/apps/api/src/platform/auth/secret-box.test.ts` и убедиться, что есть утверждения: `open(seal(x)) === x`; два `seal(x)` различаются; изменённый шифртекст → `null`; другой `secret` → `null`; пустая строка запечатывается и открывается.
- [ ] **Step 2: Run** (cwd `apps/api`) `node --import tsx --test src/platform/auth/secret-box.test.ts`. Expected: FAIL, модуль не найден.
- [ ] **Step 3: Implement** `createSecretBox` по `Astra/.../secret-box.ts`: AES-256-GCM, ключ из `secret` через KDF, случайный nonce в начале результата, `open` ловит ошибку аутентификации и возвращает `null`. Экспортировать из `platform/auth/index.ts`.
- [ ] **Step 4: Run** тот же файл. Expected: PASS.
- [ ] **Step 5: Commit** `feat(auth): secret box for sealed invite tokens`

### Task 3: `platform/azure` — клиент Azure DevOps

**Files:**
- Modify: `apps/api/src/platform/config/index.ts`, `apps/api/.env.example`
- Create: `apps/api/src/platform/azure/{index.ts,entra-token.ts,azure-errors.ts}`
- Test: `apps/api/src/platform/azure/index.test.ts`, `apps/api/src/platform/config/azure.test.ts`

**Interfaces:**
- Produces:
  - `type AzureConfig = { orgUrl: string; pat?: string; entra?: { tenantId: string; clientId: string; clientSecret: string } }`;
  - `interface AzureClient { readonly organization: string; getJson<T>(url: string): Promise<{ body: T; continuationToken: string | null }> }`;
  - `createAzureClient(config: AzureConfig | null, fetchFn?: typeof fetch): AzureClient` (при `null` любой `getJson` бросает `azureNotConfigured()`);
  - `azureNotConfigured(): TransportError` (503, `azure.not_configured`), `azureUnavailable(reason: string): TransportError` (503, `azure.unavailable`, `Retry-After` 30);
  - `Config.AZURE: AzureConfig | null` в `platform/config`; `parseConfig(env: NodeJS.ProcessEnv): Config` экспортируется, синглтон `config = parseConfig(process.env)` (иначе варианты окружения не проверить: конфиг разбирается при импорте);
  - `getAllPages<Body, Item>(client: AzureClient, urlFor: (continuationToken: string | null) => string, items: (body: Body) => readonly Item[]): Promise<Item[]>` — общий обход страниц для людей и проектов; повторившийся токен → `azureUnavailable('repeated page token')`.

- [ ] **Step 1: Write the failing tests** — `config/azure.test.ts`: пустое окружение → `AZURE = null`; `ORG_URL`+`PAT` → `pat` задан; `ORG_URL` без `PAT` и без полного набора Entra → ошибка валидации; полный набор Entra + `PAT` → заданы оба, клиент использует Entra. `azure/index.test.ts` (фальшивый `fetch`): PAT → заголовок `Authorization: Basic base64(":" + pat)`; Entra → `Bearer` с токеном из `entra-token`; ответ `401/403/5xx` → `azure.unavailable`; заголовок `x-ms-continuationtoken` → `continuationToken`; `organization` выводится из `orgUrl` (`https://dev.azure.com/acme` → `acme`); `getAllPages`: две страницы склеиваются по `continuationToken`, повторившийся токен → `azure.unavailable`, пустая первая страница → пустой список.
- [ ] **Step 2: Run** (cwd `apps/api`) `node --import tsx --test src/platform/config/azure.test.ts src/platform/azure/index.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** переменные в `platform/config` (все необязательные; `superRefine` — `ORG_URL` требует `PAT` или полный Entra-набор) и `.env.example`; `entra-token.ts` — перенос `getEntraAccessToken` из `roadmap/.../azure-devops-auth.ts` (scope `499b84ac-1321-427f-aa17-267ca6975798/.default`, кэш токена до истечения); `createAzureClient`, `getAllPages`; `parseConfig`.
- [ ] **Step 4: Run** те же файлы. Expected: PASS.
- [ ] **Step 5: Commit** `feat(platform): azure devops client and config`

### Task 4: `users` — схема кэша людей и столбец привязки

**Files:**
- Modify: `apps/api/src/modules/users/adapters/outbound/tables.ts`, `apps/api/src/platform/db/schema.ts` (если нужен реэкспорт), миграция в `apps/api/src/db/migrations/`
- Test: `apps/api/test/integration/azure-people-schema.test.ts`

**Interfaces:**
- Produces: таблица `azure_people` (`id uuid pk`, `external_id text unique not null`, `name text not null`, `email text not null`, `is_active bool not null default true`, `synced_at timestamptz not null`, `created_at`, `updated_at`); столбец `users.azure_person_id uuid null → azure_people restrict`, частичный unique where not null; `users.password_hash` допускает NULL (если ещё нет).

- [ ] **Step 1: Write the failing test** (интеграционный, харнесс D): две строки `users` с одним `azure_person_id` → ошибка `23505`; удаление `azure_people` со ссылкой → `23503`; пользователь с `password_hash = NULL` создаётся.
- [ ] **Step 2: Run** (cwd `apps/api`) `node --import tsx --test test/integration/azure-people-schema.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** таблицу и столбец, `npm run makemigration`, прочитать SQL, `npm run check-journal`.
- [ ] **Step 4: Run** тест. Expected: PASS.
- [ ] **Step 5: Commit** `feat(users): azure people cache and user link column`

### Task 5: `users` — люди Azure и состав команды

**Files:**
- Create: `modules/users/domain/azure-person.ts`, `modules/users/application/{sync-azure-people,list-azure-people,add-team-member,remove-team-member}.ts` (+ `.test.ts` у каждого), `modules/users/adapters/outbound/{azure-people-source.ts,drizzle-azure-people-repository.ts}`, `modules/users/domain/errors.ts` (дополнить)
- Modify: `modules/users/application/ports.ts`, `modules/users/ports/index.ts`, `modules/users/users-module.ts`, `modules/users/application/extensions/actions.ts`
- Test: `apps/api/test/integration/azure-people-list.test.ts`

(пути относительно `apps/api/src`)

**Interfaces:**
- Consumes: `AzureClient` (Task 3); `directories/ports`: `ReadJobTitles.find(departmentId: DepartmentId, id: JobTitleId): Promise<JobTitleDto | null>`; `PermissionChecker.can(viewer, action)`; `ChangeRecorder.recordInTx`; `TxRunner`; `Clock`.
- Produces:
  - `type AzurePersonRecord = { descriptor: string; name: string; email: string }`; `filterEligiblePeople(raw: readonly GraphUser[]): { eligible: AzurePersonRecord[]; ignored: number }`;
  - `interface AzurePeopleSource { fetchPeople(): Promise<readonly GraphUser[]> }`; `makeAzurePeopleSource(client: AzureClient): AzurePeopleSource`;
  - `interface AzurePeopleRepository extends TxScoped<AzurePeopleRepository> { upsertAll(people: AzurePersonRecord[], at: Date): Promise<void>; deactivateMissing(descriptors: string[], at: Date): Promise<void>; listAddable(q: { search: string | null; limit: number; cursor: string | null }): Promise<{ items: AzurePersonDto[]; nextCursor: string | null }>; findAddable(id: string): Promise<AzurePersonDto | null> }`;
  - `makeSyncAzurePeople(deps): (viewer: Viewer) => Promise<Result<{ synced: number; ignored: number }, DomainError>>`;
  - `makeListAzurePeople(deps): (viewer: Viewer, q: { search?: string; limit?: number; cursor?: string }) => Promise<Result<{ items: AzurePersonDto[]; nextCursor: string | null }, DomainError>>`;
  - `makeAddTeamMember(deps): (viewer: Viewer, input: { azurePersonId: string; role: 'employee' | 'manager'; jobTitleId?: string; departmentId?: string }) => Promise<Result<UserDto, DomainError>>`;
  - `makeRemoveTeamMember(deps): (viewer: Viewer, id: UserId) => Promise<Result<void, DomainError>>`;
  - ошибки: `AzurePersonNotFoundError` (NotFound, `azure_person.not_found`), `TeamMemberInUseError` (Conflict, `team_member.in_use`); действия `TEAM_MEMBER_ADD = 'team.member.add'`, `TEAM_MEMBER_REMOVE = 'team.member.remove'`.

- [ ] **Step 1: Write failing tests (чистые)** — `azure-person.test.ts`: пропускает `subjectKind === 'user'` с именем и `mailAddress`; берёт `principalName`, если нет `mailAddress`; отбрасывает `isDeletedInOrigin`, группы, служебные имена (`Build Service (acme)`, `Project Collection Service Accounts`), людей без e-mail (считаются в `ignored`). `azure-people-source.test.ts` (подделка клиента): запрашивает Graph с `api-version=7.1-preview.1` через `getAllPages` и отдаёт собранный список.
- [ ] **Step 2: Write failing tests (use-case)** — `sync`: пустой `eligible` → бросает `azureUnavailable`, `upsertAll` не вызван (кэш не тронут); есть люди → `upsertAll` и `deactivateMissing` с их descriptor'ами, сетевой вызов выполнен до `runInTx`; нет права `team.member.add` → `access.forbidden`, источник не вызван. `list`: без права → forbidden; передаёт `search/limit/cursor` в репозиторий, `limit` по умолчанию 50, максимум 100. `add`: руководитель добавляет сотрудника → строка в `users` с `passwordHash = null`, `email` в нижнем регистре, `displayName` = имя Azure, подразделение зрителя; руководитель с `role: 'manager'` → `access.forbidden`; должность из другого подразделения → `NotFound`; `findAddable` вернул `null` (скрыт/занят) → `azure_person.not_found`; уникальная коллизия `23505` по e-mail → тот же `azure_person.not_found`; администратор без `departmentId` → `Validation`; `role: 'manager'` в подразделении с активным руководителем → `user.manager_exists`; пишется `record_changes` без секретов. `remove`: пользователь с паролем → `team_member.in_use`; FK-нарушение `23503` от репозитория → `team_member.in_use`; чужое подразделение → `NotFound`.
- [ ] **Step 3: Run** (cwd `apps/api`) `node --import tsx --test "src/modules/users/**/*.test.ts"`. Expected: FAIL.
- [ ] **Step 4: Implement** файлы по сигнатурам выше. Регулярное выражение служебных учёток — из спецификации §8а; сетевой вызов (`fetchPeople`) до транзакции, upsert и деактивация — одна транзакция.
- [ ] **Step 5: Write failing integration test** `azure-people-list.test.ts`: `INV-1: azure people list hides a person whose email matches a user in another department, response identical to a missing one` — два подразделения, человек Azure с e-mail пользователя второго; список зрителя из первого не содержит его, а `teamMemberAdd` по его id отвечает телом, побайтово равным ответу на несуществующий id. Реализовать `listAddable`/`findAddable` одним SQL: исключить `users.azure_person_id` и `lower(email)` из `users`, `is_active = true`, поиск по имени и e-mail, keyset по `(lower(name), id)`.
- [ ] **Step 6: Run** юнит-тесты и интеграционный. Expected: PASS.
- [ ] **Step 7: Commit** `feat(users): azure people sync, picker query and team member add/remove`

### Task 6: `users` — маршруты, права, DI

**Files:**
- Create: `modules/users/adapters/inbound/{team-routes.ts,azure-routes.ts}`; дополнить `users.schemas.ts`
- Modify: `modules/access/domain/role-actions.ts`, `modules/users/users-module.ts`, `platform/di/index.ts`, `apps/api/access-manifest.json` (генерируется)
- Test: `modules/access/domain/role-actions.test.ts`, матрица прав `apps/api/test/permissions/*`

**Interfaces:**
- Consumes: use-case'ы Task 5; `requireViewer`, `unwrap`, `deps.authenticate`.
- Produces: операции `azurePeopleList`, `azurePeopleSync`, `teamMemberAdd`, `teamMemberRemove` по каталогу Task 1; Zod-схемы `.strict()` с `.register(z.globalRegistry, { id })`.

- [ ] **Step 1: Write the failing test** — `role-actions.test.ts`: `team.member.add` и `team.member.remove` доступны `manager` и `is_admin`, недоступны `employee` (`invite.manage` добавляет Task 10: действие объявляет модуль `invites`); матрица прав падает на маршруте без строки каталога (уже есть) и теперь проверяет четыре новых `operationId`.
- [ ] **Step 2: Run** (cwd `apps/api`) `node --import tsx --test src/modules/access/domain/role-actions.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** роуты (`teamMemberAdd` и `azurePeopleSync` требуют `Idempotency-Key`; `teamMemberAdd` → 201 с `UserDto`; `teamMemberRemove` → 204; `azurePeopleList` → `{ items, nextCursor }`), добавить действия в `role-actions.ts`, собрать в `di`; `npm run codegen-access`.
- [ ] **Step 4: Run** `npm run test -w @kpi/api` и `npm run lint -w @kpi/api`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(users): team member and azure people routes`

### Task 7: `directories` — кэш проектов Azure, синхронизация, подключение

**Files:**
- Modify: `modules/directories/adapters/outbound/tables.ts`, миграция
- Create: `modules/directories/domain/project-color.ts`, `modules/directories/application/{sync-azure-projects,list-azure-projects,attach-projects,detach-project}.ts` (+ `.test.ts`), `modules/directories/adapters/outbound/{azure-projects-source.ts,drizzle-azure-projects-repository.ts}`, `modules/directories/adapters/inbound/azure-routes.ts`
- Test: `apps/api/test/integration/azure-projects.test.ts`

(пути от `apps/api/src`)

**Interfaces:**
- Consumes: `AzureClient`; `PermissionChecker`; `ChangeRecorder`; существующая таблица `projects` (`department_id`, `name`, `color`, `external_id`, unique `(department_id, external_id)`).
- Produces: таблица `azure_projects` (`id uuid pk`, `external_id text unique`, `name`, `url text null`, `is_active bool`, `synced_at`); `projectColorFor(externalId: string): string` — детерминированно один из ключей `project-1`…`project-8`; `makeSyncAzureProjects(deps): (viewer) => Promise<Result<{ synced: number }, DomainError>>`; `makeListAzureProjects(deps): (viewer, q: { departmentId?: string }) => Promise<Result<AzureProjectDto[], DomainError>>` (`attached: boolean` по подразделению зрителя); `makeAttachProjects(deps): (viewer, input: { azureProjectIds: string[]; departmentId?: string }) => Promise<Result<ProjectDto[], DomainError>>` (идемпотентно по `external_id`); `makeDetachProject(deps): (viewer, id: ProjectId) => Promise<Result<void, DomainError>>` (`project.in_use` при использовании; порт `ProjectUsage` из `metrics/ports` — если модуль ещё не собран, проверка через FK-ошибку `23503`, как в Task 5).

- [ ] **Step 1: Write the failing tests** — `project-color.test.ts`: тот же `externalId` всегда даёт тот же ключ; результат ∈ палитре из 8. `sync`: пустой ответ Azure → ошибка, `azure_projects` не тронута; пропавшие проекты → `is_active = false`; сетевой вызов до транзакции; без `directory.manage` → forbidden. `attach`: создаёт `projects` с `external_id`, `name`, `color`; повторный вызов не плодит дубликаты; чужой/неактивный `azureProjectId` → `NotFound`; `departmentId` принимается только у `is_admin`. `detach`: чужое подразделение → `NotFound`; `23503` → `project.in_use`. `azure-projects-source` (подделка клиента): URL содержит `api-version=7.1` и `$top=100`, обход страниц — через `getAllPages`.
- [ ] **Step 2: Run** (cwd `apps/api`) `node --import tsx --test "src/modules/directories/**/*.test.ts"`. Expected: FAIL.
- [ ] **Step 3: Implement** таблицу (+ миграция, `check-journal`), use-case'ы, адаптеры, роуты `azureProjectsList`, `azureProjectsSync`, `projectsAttach`, `projectsDetach`; убрать маршрут `projectsSync` (DEFERRED), если он был создан.
- [ ] **Step 4: Write failing integration test** `azure-projects.test.ts`: с фальшивым `AzureClient` синхронизация → attach в подразделение A → проект виден в `projectsList` A и не виден в B (404 на detach из B).
- [ ] **Step 5: Run** юнит- и интеграционный. Expected: PASS.
- [ ] **Step 6: Commit** `feat(directories): azure projects cache, attach and detach`

### Task 8: `directories` — должности: создание, переименование, удаление

**Files:**
- Create: `modules/directories/application/{create-job-title,update-job-title,delete-job-title}.ts` (+ `.test.ts`); дополнить `directories.schemas.ts`, `adapters/inbound/routes.ts`, `adapters/outbound/drizzle-job-title-repository.ts`
- Modify: `modules/directories/directories-module.ts`, `modules/directories/domain/errors.ts`, `job_titles` — добавить `version int not null default 1`, если нет (миграция)

(пути от `apps/api/src`)

**Interfaces:**
- Produces: `makeCreateJobTitle(deps): (viewer, input: { name: string; departmentId?: string }) => Promise<Result<JobTitleDto, DomainError>>`; `makeUpdateJobTitle(deps): (viewer, id: JobTitleId, input: { name: string; version: number }) => Promise<Result<JobTitleDto, DomainError>>`; `makeDeleteJobTitle(deps): (viewer, id: JobTitleId, version: number) => Promise<Result<void, DomainError>>`; ошибки `JobTitleNameTakenError` (Conflict, `job_title.name_taken`), `JobTitleInUseError` (Conflict, `job_title.in_use`), `JobTitleVersionConflictError` (`job_title.version_conflict`).

- [ ] **Step 1: Write the failing tests** — `create`: имя обрезается, пустое → `Validation`, дубль без учёта регистра в подразделении → `job_title.name_taken`; без `directory.manage` → forbidden; `departmentId` у не-админа игнорируется. `update`: устаревшая `version` → `job_title.version_conflict` с `currentVersion`; чужое подразделение → `NotFound`; **переименование не вызывает сброса баллов** (листенер сброса не вызван). `delete`: назначена сотруднику/метрике (`23503`) → `job_title.in_use`; чужое → `NotFound`; иначе удалена и пишется `record_changes`.
- [ ] **Step 2: Run** (cwd `apps/api`) `node --import tsx --test "src/modules/directories/application/*job-title*.test.ts"`. Expected: FAIL.
- [ ] **Step 3: Implement** use-case'ы и роуты `jobTitlesCreate/Update/Delete` (`Idempotency-Key` на create; `version` в теле/запросе по каталогу); миграция при добавлении `version`.
- [ ] **Step 4: Run** `npm run test -w @kpi/api`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(directories): manage job titles`

### Task 9: `invites` — таблица, домен, токен

**Files:**
- Create: `modules/invites/{README.md,invites-module.ts}`, `modules/invites/domain/{invite.ts,errors.ts}`, `modules/invites/application/{invite-token.ts,ports.ts}`, `modules/invites/adapters/outbound/{tables.ts,drizzle-invite-repository.ts}`
- Modify: `platform/db/schema.ts` (реэкспорт `tables.ts`), `modules/users/ports/index.ts`, миграция
- Test: `modules/invites/domain/invite.test.ts`, `modules/invites/application/invite-token.test.ts`, `apps/api/test/integration/invite-repository.test.ts`

(пути от `apps/api/src`)

**Interfaces:**
- Produces:
  - `INVITE_TTL_MS = 7 * 24 * 3600 * 1000`; `interface Invite { id: string; userId: UserId; departmentId: DepartmentId | null; tokenSealed: string | null; grantsAdmin: boolean; createdBy: UserId | null; createdAt: Date; expiresAt: Date; usedAt: Date | null; revokedAt: Date | null }`; `isPending(invite: Invite, now: Date): boolean`;
  - `newInviteToken(): string`; `hashInviteToken(token: string): string`;
  - `InviteInvalidError` (NotFound, `invite.invalid`), `InviteUserActiveError` (Conflict, `invite.user_active`);
  - `interface InviteRepository extends TxScoped<InviteRepository> { insert(i: NewInvite): Promise<Invite>; findByTokenHash(h: string): Promise<Invite | null>; lockByTokenHash(h: string): Promise<Invite | null>; lockById(id: string): Promise<Invite | null>; listPending(q: { now: Date; limit: number; departmentId: DepartmentId | null }): Promise<Invite[]>; revokePendingOfUser(userId: UserId, at: Date): Promise<void>; markUsed(id: string, at: Date): Promise<void>; markRevoked(id: string, at: Date): Promise<void> }`;
  - порт `users/ports`: `interface InviteeAccounts { find(id: UserId): Promise<InviteeDto | null>; viewerOf(id: UserId): Promise<Viewer | null>; setPasswordInTx(tx: Tx, id: UserId, passwordHash: string): Promise<boolean> }`, где `InviteeDto = { id; email; displayName; departmentId; isAdmin; active: boolean; hasPassword: boolean; sessionEpoch: number }`; `setPasswordInTx` меняет пароль только при `password_hash IS NULL` и возвращает `false` иначе.
- Таблица `invites`: `id uuid pk`, `user_id uuid → users cascade`, `department_id uuid null` (копия, без FK), `token_hash text unique not null`, `token_sealed text null`, `grants_admin bool default false`, `created_by uuid null → users set null`, `created_at`, `expires_at`, `used_at null`, `revoked_at null`.

- [ ] **Step 1: Write the failing tests** — `invite.test.ts`: `isPending` ложен для использованного, отозванного, с `expiresAt <= now`; истинен иначе; `INVITE_TTL_MS` равен 604 800 000. `invite-token.test.ts`: токен — 43 символа `base64url` (32 байта); два токена различаются; `hashInviteToken` — 64 hex-символа и детерминирован. `invite-repository.test.ts` (интеграционный): `lockByTokenHash` под `for update` — вторая транзакция ждёт первую; уникальность `token_hash`; `listPending` не возвращает использованные/отозванные/истёкшие и фильтрует по `departmentId`.
- [ ] **Step 2: Run** (cwd `apps/api`) `node --import tsx --test "src/modules/invites/**/*.test.ts"`. Expected: FAIL.
- [ ] **Step 3: Implement** по `Astra/apps/api/src/modules/access/{domain/invite.ts,application/invite-token.ts,adapters/outbound/drizzle-invite-repository.ts}` с отличиями: `userId` вместо `email`, `departmentId`, `revokePendingOfUser`, `markUsed(id, at)` без `usedBy`; реэкспорт таблицы в `schema.ts`; миграция; `README.md` модуля (владеет, порты, действие `invite.manage`, коды ошибок); добавить `InviteeAccounts` в `users/ports` и реализовать в `users`.
- [ ] **Step 4: Run** юнит- и интеграционный тесты, `npm run check-journal`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(invites): table, domain rules and token`

### Task 10: `invites` — use-case'ы и маршруты

**Files:**
- Create: `modules/invites/application/{create-invite,list-invites,revoke-invite,check-invite,accept-invite,find-usable-invite}.ts` (+ `.test.ts`), `modules/invites/application/extensions/actions.ts`, `modules/invites/adapters/inbound/{routes.ts,invites.schemas.ts}`
- Modify: `modules/invites/invites-module.ts`, `modules/access/domain/role-actions.ts` (добавить `invite.manage` для `manager` и `is_admin`, утверждение — в `role-actions.test.ts`), `platform/di/index.ts`
- Test: `apps/api/test/integration/invite-flow.test.ts`

(пути от `apps/api/src`)

**Interfaces:**
- Consumes: `InviteRepository`, `InviteeAccounts` (Task 9); `SecretBox` (Task 2); `hashPassword(plain: string): Promise<string>` и `SessionTokens.issue({ userId, epoch })` из `platform/auth`; `PermissionChecker.can(viewer: Viewer, action: string)`; `ChangeRecorder`; `Clock`; `TxRunner`; rate-limit preHandler `limitInvite` по адресу.
- Produces:
  - `INVITE_MANAGE = 'invite.manage'`;
  - `makeCreateInvite(deps): (viewer: Viewer, input: { userId: string }) => Promise<Result<{ invite: Invite; token: string }, DomainError>>`;
  - `makeListInvites(deps): (viewer: Viewer, q: { departmentId?: string }) => Promise<Result<PendingInvite[], DomainError>>`, `PendingInvite = { invite: Invite; invitee: { email: string; displayName: string }; createdByName: string | null; token: string | null }` (`token = null` для `grantsAdmin` и при невозможности открыть копию);
  - `makeRevokeInvite(deps): (viewer: Viewer, id: string) => Promise<Result<void, DomainError>>`;
  - `makeCheckInvite(deps): (token: string) => Promise<Result<{ email: string; displayName: string; expiresAt: Date }, DomainError>>`;
  - `makeAcceptInvite(deps): (input: { token: string; password: string }) => Promise<Result<IssuedSession, DomainError>>`; пароль 8–128 символов (на усмотрение исполнителя, зафиксировано здесь).

- [ ] **Step 1: Write the failing tests** (литеральные подделки, passthrough tx):
  - `create`: без `invite.manage` → forbidden; пользователь не из подразделения зрителя → `NotFound` (`user.not_found`); пользователь уже с паролем → `invite.user_active`; успех: вызван `revokePendingOfUser`, затем `insert` с `tokenHash`, `tokenSealed` ≠ `null`, `expiresAt = now + 7 дней`, `departmentId` приглашённого; в `record_changes` нет токена; токен возвращён один раз.
  - `list`: `token` открыт для обычного, `null` для `grantsAdmin`; смена секрета (`open` → `null`) даёт `token: null`, не ошибку; фильтр по подразделению зрителя; администратор может передать `departmentId`.
  - `revoke`: чужое/использованное/отозванное → `invite.invalid`; успех → `markRevoked`, `tokenSealed` стёрт.
  - `check`/`accept` — **`INV-5: unknown, expired, used and revoked tokens give the same invite.invalid`** (одна таблица случаев, одинаковое тело); **пригласивший деактивирован → `invite.invalid`**; **пригласивший потерял `invite.manage` → `invite.invalid`**; приглашение без автора допустимо только при `grantsAdmin`.
  - `accept`: успех — `setPasswordInTx` вызван с хэшем, `markUsed`, выпущена сессия с `sessionEpoch` приглашённого (не с константой 0); `setPasswordInTx` вернул `false` → `invite.invalid`; пароль хэшируется **вне** транзакции (порядок вызовов: `hashPassword` раньше `runInTx`).
  - `INV-6: two parallel accepts of one link — exactly one succeeds` — подделка `lockByTokenHash` сериализует вызовы; второй видит `usedAt` и получает `invite.invalid`.
- [ ] **Step 2: Run** (cwd `apps/api`) `node --import tsx --test "src/modules/invites/application/*.test.ts"`. Expected: FAIL.
- [ ] **Step 3: Implement** по `Astra/.../application/invites.ts`, адаптировав к модели «приглашение ↔ существующий пользователь»; `find-usable-invite.ts` — общая проверка из `check` и `accept` (автор активен и `can(viewerOf(author), INVITE_MANAGE)`). Роуты по каталогу Task 1: `invitesList/Create/Revoke` — `onRequest: [authenticate]`, `invitesCheck/Accept` публичные с `preHandler: [limitInvite]`; DTO строятся явными `toDto`, строка БД наружу не уходит; `invitesCreate` → 201 `{ id, token, expiresAt }`.
- [ ] **Step 4: Write failing integration test** `invite-flow.test.ts`: настоящий Postgres — добавить человека → `invitesCreate` → `invitesCheck` → `invitesAccept` → вход по e-mail и паролю проходит; повторный `invitesAccept` тем же токеном → 404 `invite.invalid`, **тело побайтово равно** ответу на выдуманный токен; два параллельных `invitesAccept` (`Promise.all`) → один 200, один 404.
- [ ] **Step 5: Run** юнит- и интеграционный; `npm run test -w @kpi/api`, `npm run lint -w @kpi/api`. Expected: PASS.
- [ ] **Step 6: Commit** `feat(invites): create, list, revoke, check and accept`

### Task 11: `invite-admin` — идемпотентная команда первого администратора

**Files:**
- Create: `modules/invites/application/issue-admin-invite.ts` (+ `.test.ts`)
- Modify: `apps/api/src/db/invite-admin.ts`, `modules/users/ports/index.ts`, `modules/users/users-module.ts`

(пути от `apps/api/src`)

**Interfaces:**
- Consumes: порт `users/ports`: `AdminProvisioning { ensurePendingAdminInTx(tx: Tx, input: { email: string; displayName: string }): Promise<{ id: UserId; hasPassword: boolean; isAdmin: boolean }> }` — создаёт пользователя `is_admin = true`, `department_id = NULL`, без пароля, либо возвращает существующего; если существующий не администратор — ошибка.
- Produces: `makeIssueAdminInvite(deps): (input: { email: string; displayName: string }) => Promise<Result<{ token: string; expiresAt: Date }, DomainError>>`; CLI `npm run invite-admin -- --email <e> --name <имя> [--url <база>]` печатает ссылку `<url>/invite#<токен>` и срок.

- [ ] **Step 1: Write the failing tests** — новый e-mail: создан пользователь-администратор без пароля, приглашение с `createdBy = null`, `grantsAdmin = true`, **`tokenSealed = null`**; повторный запуск для пользователя без пароля: прежние ожидающие приглашения отозваны, выпущено новое; пользователь уже с паролем → `Conflict` (`invite.user_active`), приглашение не создано; существующий не-администратор → `Conflict`; e-mail приводится к нижнему регистру.
- [ ] **Step 2: Run** (cwd `apps/api`) `node --import tsx --test src/modules/invites/application/issue-admin-invite.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** use-case и тонкую обёртку `src/db/invite-admin.ts` (`parseArgs`, вызов, печать, `closeDb()`); код возврата ≠ 0 при ошибке.
- [ ] **Step 4: Run** тест и вручную на пустой базе: `npm run invite-admin -- --email admin@example.test --name Admin`, затем открыть выведенную ссылку через `invitesCheck`. Expected: PASS; повторный запуск печатает новую ссылку, старая даёт `invite.invalid`.
- [ ] **Step 5: Commit** `feat(invites): idempotent admin invitation command`

### Task 12: Web — кодогенерация, сущности и страница `/invite`

**Files:**
- Modify: `apps/web/openapi-config.cts`, `apps/web/src/shared/api/baseApi.ts` (теги `Invite`, `AzurePerson`, `AzureProject`, `Team`), `apps/web/src/app/router/routes.tsx`
- Create: `apps/web/src/entities/invite/{index.ts,api/index.ts,lib/invite-link.ts,lib/invite-link.test.ts}`, `apps/web/src/features/accept-invite/{index.ts,ui/AcceptInviteForm.tsx,ui/AcceptInviteForm.test.tsx}`, `apps/web/src/pages/invite/{index.ts,ui/InvitePage.tsx,ui/InvitePage.test.tsx}`
- Modify: `apps/web/src/shared/i18n/locales/{ru,en}/{invite,errors}.json`, `apps/web/src/shared/i18n/i18n.ts`

**Interfaces:**
- Consumes: сгенерированные `invitesCheck`, `invitesAccept` (`npm run codegen-api` при запущенном api); `authToken.set(token)` из `shared/api`.
- Produces: `inviteLink(token: string, origin: string): string` → `${origin}/invite#${token}`; `readInviteToken(hash: string): string | null` (пусто/невалидные символы → `null`); экспорт хуков `useInvitesListQuery`, `useInvitesCreateMutation`, `useInvitesRevokeMutation`, `useInvitesCheckMutation`, `useInvitesAcceptMutation` из барелья `entities/invite`; страница `InvitePage`; маршрут `/invite` (публичный; вошедшего — на `/`).

- [ ] **Step 1: Write the failing tests** — `invite-link.test.ts`: `inviteLink('abc', 'https://kpi.test') === 'https://kpi.test/invite#abc'`; `readInviteToken('#abc_-9')` → `'abc_-9'`; `readInviteToken('')`, `readInviteToken('#')`, `readInviteToken('#a b')` → `null`. `InvitePage.test.tsx` (харнесс с `Stub`): **без фрагмента — показано «ссылка недействительна», запросов нет**; с фрагментом — один `invitesCheck`, показаны имя и e-mail приглашённого; ответ 404 `invite.invalid` → состояние «ссылка недействительна»; после отправки формы фрагмент удалён из `location` (`history.replaceState`) **до** запроса `invitesAccept`; успех кладёт токен сессии и переходит на `/`; пароль короче 8 → ошибка поля без запроса.
- [ ] **Step 2: Run** `npm run test -w @kpi/web -- src/entities/invite src/pages/invite`. Expected: FAIL.
- [ ] **Step 3: Implement**: добавить в `openapi-config.cts` файлы `invites.ts` (`/^invites/`), `azure.ts` (`/^azure/`), расширить `users.ts` фильтром `/^(users|teamMember)/`, `directories.ts` — `/^(projects|jobTitles|weightScale)/`; `npm run codegen-api`; `entities/invite/api` с `enhanceEndpoints` (create/revoke инвалидируют `Invite`); `AcceptInviteForm` на `react-hook-form` + `zod` по рецепту, компоненты из `@/shared/ui`; локали ru/en и `errors.json` (`invite.invalid`, `invite.user_active`).
- [ ] **Step 4: Run** тесты, `npm run check-locales`, `npm run typecheck -w @kpi/web`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(web): invite entity and public invite page`

### Task 13: Web — управление командой (`/admin/team`)

**Files:**
- Create: `entities/azure/{index.ts,api/index.ts}`, `features/{add-team-member,manage-invites}/…`, `widgets/{team-members,azure-people-picker}/…`, `pages/team-admin/{index.ts,ui/TeamAdminPage.tsx,ui/TeamAdminPage.test.tsx}` (пути от `apps/web/src`)
- Modify: `app/router/routes.tsx`, `app/router/loaders.ts` (guard), `widgets/app-shell` (пункт навигации в `<Can>`), `shared/i18n/locales/{ru,en}/team.json`, `i18n.ts`, `errors.json`

**Interfaces:**
- Consumes: хуки `useAzurePeopleListQuery`, `useAzurePeopleSyncMutation`, `useTeamMemberAddMutation`, `useTeamMemberRemoveMutation`, `useUsersListQuery`, `useInvitesListQuery/Create/Revoke`; `<Can action>`, `useCan`, `canInLoader(me, 'team.member.add')`; `inviteLink`.
- Produces: страница `/admin/team` (guard `team.member.add`); виджет `TeamMembers` (таблица: имя, должность, статус «ожидает/активен», действия «ссылка», «отозвать», «убрать»); виджет `AzurePeoplePicker` (диалог с `Command`-поиском, дебаунс 300 мс, кнопка «Обновить из Azure»); фичи `AddTeamMember` (`azurePersonId`, должность; у администратора ещё роль и подразделение), `IssueInvite` (создаёт приглашение и копирует ссылку), `CopyLink`, `RevokeInvite`.

- [ ] **Step 1: Write the failing tests** (харнесс `Stub`): руководитель открывает окно выбора, вводит запрос — уходит `GET /azure/people?q=…`; выбор человека и должности → `POST /team/members` с `Idempotency-Key`, строка появляется со статусом «ожидает»; кнопка «Создать приглашение» → `POST /invites`, ссылка скопирована в буфер (`navigator.clipboard.writeText` вызван с `…/invite#<токен>`); **503 `azure.not_configured` → в окне пустое состояние с пояснением, не тост**; 409 `user.manager_exists` у администратора → сообщение у поля; для `is_admin` без подразделения форма показывает выбор роли и подразделения, у руководителя — нет; сотрудник без `team.member.add` на `/admin/team` перенаправлен на `/`, пункт навигации не виден.
- [ ] **Step 2: Run** `npm run test -w @kpi/web -- src/pages/team-admin src/widgets/team-members`. Expected: FAIL.
- [ ] **Step 3: Implement** срезы по рецептам `frontend/02-structure.md` §4 (props фич — только id; теги — в `entities/*/api`; кнопки в `<Can>`); состояния экрана (загрузка — `Skeleton`, пусто — `StateMessage`, ошибка — `StateMessage` с повтором); микроанимации — из `shared/lib/motion.ts`, новые не вводить.
- [ ] **Step 4: Run** тесты, `npm run check-locales`, `npm run lint -w @kpi/web`, `npm run typecheck -w @kpi/web`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(web): team administration page`

### Task 14: Web — должности и проекты в справочниках

**Files:**
- Create: `features/{manage-job-titles,attach-projects}/…`, `widgets/{job-titles-editor,projects-picker}/…` (пути от `apps/web/src`)
- Modify: `entities/directory/api/index.ts` и барель (мутации `jobTitles*`, `projects*`, `azureProjects*`), `widgets/directories-admin` (монтирование двух виджетов), `App.css` (токены `--project-1`…`--project-8`), `shared/i18n/locales/{ru,en}/{admin,errors}.json`
- Test: `widgets/job-titles-editor/ui/JobTitlesEditor.test.tsx`, `widgets/projects-picker/ui/ProjectsPicker.test.tsx`

**Interfaces:**
- Consumes: `useJobTitlesListQuery`, `useJobTitlesCreate/Update/DeleteMutation`, `useProjectsListQuery`, `useAzureProjectsListQuery`, `useAzureProjectsSyncMutation`, `useProjectsAttachMutation`, `useProjectsDetachMutation`.
- Produces: `JobTitlesEditor` (список, добавление, переименование на месте, удаление с подтверждением `ConfirmDialog`); `ProjectsPicker` (подключённые проекты, кнопка «Обновить из Azure», диалог выбора из списка организации); оба — внутри `widgets/directories-admin`.

- [ ] **Step 1: Write the failing tests** — переименование должности шлёт `PATCH /job-titles/:id` с `version`; 409 `job_title.version_conflict` → баннер (не тост); удаление использованной должности → 409 `job_title.in_use` → сообщение в диалоге; дубль имени → ошибка поля (`job_title.name_taken`); `ProjectsPicker`: подключение выбранных проектов → `POST /projects/attach` и список обновляется; `503 azure.not_configured` → пустое состояние; отключение используемого проекта → `project.in_use` в диалоге. Все кнопки скрыты без `directory.manage`.
- [ ] **Step 2: Run** `npm run test -w @kpi/web -- src/widgets/job-titles-editor src/widgets/projects-picker`. Expected: FAIL.
- [ ] **Step 3: Implement** срезы, мутации в `entities/directory/api` (теги — там же), цвета проектов — CSS-переменные `--project-1`…`--project-8` в `App.css` по ключам из `projectColorFor`; монтирование в `directories-admin` (одна правка файла чужого пакета — согласовать).
- [ ] **Step 4: Run** тесты, `npm run check-locales`, `npm run lint -w @kpi/web`, `npm run typecheck -w @kpi/web`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(web): job titles editor and azure projects picker`

### Task 15: Сквозная проверка

**Files:**
- Create: `apps/api/test/integration/team-admin-e2e.test.ts`

**Interfaces:**
- Consumes: всё выше; `AzureClient`-подделка на уровне `fetch` (две страницы Graph, служебная учётка, человек без e-mail).

- [ ] **Step 1: Write the test** — `end to end: sync people, add employee, invite, accept, sign in, personal data stays isolated`: `invite-admin` → администратор принимает ссылку → создаёт подразделение и руководителя из Azure → руководитель принимает ссылку → синхронизирует людей → добавляет сотрудника с должностью → выпускает приглашение → сотрудник принимает и входит; `INV-1`: сотрудник и руководитель подразделения B не видят этих людей и приглашений (404 с телом, равным ответу на несуществующий id).
- [ ] **Step 2: Run** (cwd `apps/api`) `node --import tsx --test test/integration/team-admin-e2e.test.ts`. Expected: PASS (после Task 5–11).
- [ ] **Step 3: Run** полный набор из корня: `npm run check`. Expected: зелёный.
- [ ] **Step 4: Ручная проверка на настоящем Azure DevOps** (нужны доступы пользователя): пользователь сам кладёт `AZURE_DEVOPS_ORG_URL` и `AZURE_DEVOPS_PAT` в `apps/api/.env`; `npm run dev`; в браузере «Обновить из Azure» на `/admin/team` и `/admin/directories` — списки наполнились, служебные учётки отсутствуют, число `synced`/`ignored` правдоподобно. Если форма ответа Graph или проектов расходится с ожиданиями Task 5/7 — поправить типы `GraphUser` и пагинацию и добавить тест на реальный ответ.
- [ ] **Step 5: Commit** `test: team administration end to end`

---

## Самопроверка плана

- **Покрытие спецификации:** §5.1 данные — Task 4, 7, 9; §5.2 доступ — Task 1, 6, 10 (с отклонениями из Global Constraints); §5.3 приглашения — Task 2, 9, 10, 11; §5.4 Azure — Task 3, 5, 7; §5.4а сопоставление и жизненный цикл — Task 5; §5.5 должности — Task 8, 14; §5.6 web — Task 12–14; §6 документы — Task 1; §7 границы работ — «Предусловие» и согласование в Task 1 и 14.
- **Согласованность типов:** `AzureClient` (Task 3) → Task 5, 7; `InviteeAccounts`/`AdminProvisioning` определены в Task 9 и 11 и используются в Task 10 и 11; `Invite.userId`/`departmentId` одинаковы в Task 9 и 10; коды ошибок совпадают с каталогом Task 1.
- **Не в плане по спецификации:** Entra, фоновая синхронизация, отправка писем, автодеактивация — не-цели §2.
