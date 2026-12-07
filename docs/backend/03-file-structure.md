# 03 — Структура файлов backend

> Авторитетно. Корень — `apps/api/`. Образец — `Astra/apps/api` (код переносится оттуда, см. §6) и `Astra/docs/backend/03-file-structure.md`.
> Границы — [модульность](../architecture/03-modularity.md), качество — [инженерия](../architecture/02-engineering.md), контракты — [04](04-contracts.md).

## 1. Дерево

```
apps/api/
├─ src/
│  ├─ platform/
│  │  ├─ config/  db/  http/  di/  unit-of-work/  clock/  lifecycle/
│  │  ├─ auth/          AuthIdentityPort, провайдер local, JWT, hook authenticate, secret-box
│  │  ├─ azure/         клиент Azure DevOps (Graph, проекты), только чтение
│  │  ├─ idempotency/  rate-limit/
│  │  ├─ extensions/    интерфейсы точек расширения + PermissionChecker, testing/
│  │  └─ server-http.ts
│  ├─ shared/           result/  ids/  errors/
│  ├─ modules/<name>/
│  └─ db/               migrations/  check-journal.ts  seed-dev.ts  invite-admin.ts  codegen-access.ts
├─ test/                integration/  permissions/  fixtures/
├─ eslint/              module-graph.js  boundaries.test.js  fixtures/
├─ access-manifest.json
└─ drizzle.config.ts  eslint.config.js  tsconfig.json  package.json  .env.example
```

Нет `server-realtime.ts`, `server-worker.ts`, `platform/{ws,redis,fanout,jobs,llm,storage}` — `// DEFERRED:` ([01, §7](01-overview.md)).
Модули: `activity departments directories users access invites periods metrics reviews publications`.

## 2. Внутри модуля

```
modules/<name>/
├─ README.md                карточка: что владеет, порты, действия, коды ошибок; ≤ экрана
├─ ports/                   ПУБЛИЧНО: интерфейсы и DTO для модулей, у которых этот модуль в deps
├─ domain/                  <entity>.ts  errors.ts   чистые типы, правила, ошибки с кодами
├─ application/
│  ├─ ports.ts              чего модуль требует извне (интерфейсы репозиториев)
│  ├─ <verb>-<entity>.ts    ОДИН use-case на файл: make<Action>(deps)
│  ├─ <verb>-<entity>.test.ts
│  ├─ repository-fake.ts    литеральная подделка для тестов
│  └─ extensions/           actions.ts (ActionDeclaration), реализации слушателей
├─ adapters/
│  ├─ inbound/              routes.ts  <name>.schemas.ts
│  └─ outbound/             tables.ts  drizzle-<entity>-repository.ts
└─ <name>-module.ts         build<Name>Module(deps) — только для composition root
```

Пустые папки не создаются. Файл модуля вне этих папок и `<name>-module.ts` — ошибка линта.

## 3. Запреты

- Импорт из чужого модуля, кроме `B/ports/**` по ребру графа; запрос к чужой таблице, в том числе join.
- Проверка прав в роуте или репозитории; сравнение `role` где-либо кроме `access`.
- Формула расчёта вне `@kpi/scoring` (INV-4); `process.env` вне `platform/config`; `Date.now/new Date/randomUUID` вне `platform/clock`.
- Сетевой вызов внутри транзакции; открытие транзакции в репозитории.
- Чтение без фильтра подразделения (INV-1); отдача `manager_score` и итога в DTO сотрудника (INV-3).
- `any`, `!`, `@ts-ignore`, `eslint-disable` (ошибка boundaries — ошибка дизайна, не повод её глушить).

## 4. Транзакции

Use-case открывает (`deps.runInTx`), репозитории принимают (`repo.withTx(tx)`). Метод порта, работающий в чужой
транзакции, называется `…InTx(tx, …)`. Тело транзакции может быть выполнено до 3 раз (`40001`/`40P01`): внутри только SQL.
Эффект «после коммита» (пока единственный — лог) возвращается из use-case как `afterCommit` и запускается владельцем
транзакции, `// BEST-EFFORT:`. Для изменяющей оценку операции первым делом `PeriodWrites.lockForWriteInTx(tx, departmentId, periodId)`:
блокирует строку квартала и отказывает `period.locked`. Публикация — одна транзакция (блокировка квартала → проверка → снимок → статус).

## 5. Имена

`kebab-case.ts`; `make<Action>`; `build<Name>Module`; `Drizzle<Entity>Repository`; таблицы `snake_case` во множественном числе;
`operationId` — `<ресурс><Действие>`; код ошибки — `entity.reason` ([04](04-contracts.md)); тест инварианта — `INV-1: reviews list excludes foreign department`.

## 6. Скелет платформы: что перенести из Astra

Источник — `C:\Users\knyaz\Documents\GitHub\Astra\apps\api\src`. Заменить `@astra/*` → `@kpi/*`, убрать realtime/redis/ws/jobs.

| Файл `platform/…` | Что внутри | Правка относительно Astra |
| --- | --- | --- |
| `config/index.ts` | один Zod-объект; fail-fast; `superRefine` для production | оставить `DATABASE_URL`, `PORT`, `HOST`, `NODE_ENV`, `CORS_ORIGIN`, `SHUTDOWN_TIMEOUT_MS`, `TRUST_PROXY`, `AUTH_*`; убрать `REDIS_URL`, `REALTIME_*`, `STORAGE_*` |
| `db/index.ts`, `schema.ts`, `columns.ts` | пул `postgres`, `drizzle`, барель таблиц, `closeDb` | барель реэкспортирует `tables.ts` модулей KPI; `columns.ts` — только нужное |
| `db/access-scope.ts` | помощник INV-1 | вместо `AccessScope` подзапроса: `departmentFilter(column, viewer)` ([05, §5](05-access.md)) |
| `http/server.ts` | `createServer()`: Zod-компиляторы, `X-Request-Id`, **единственная** карта ошибок | без изменений |
| `http/transport-error.ts`, `error-response.schema.ts` | 401/429/503 вне доменных ошибок; конверт | без изменений |
| `http/index.ts`, `probes.ts` | CORS, swagger, `/health`, `/readiness`, регистрация роутов | оставить `http`; `readiness` проверяет БД |
| `unit-of-work/index.ts` | `TxRunner`, `TxScoped`, повтор `40001/40P01`, `statement_timeout 5s`, `lock_timeout 2s` | без изменений |
| `clock/index.ts` | `Clock`, `IdGenerator`, `systemClock`, `randomIds` | без изменений |
| `idempotency/` | `claim/complete`, `hashRequest`, таблица | без изменений |
| `rate-limit/` | `PostgresRateLimiter`, preHandler | для входа и публичных `invitesCheck`/`invitesAccept` |
| `auth/` | `AuthIdentityPort`, `password.ts`, `session-token.ts` (jose), `auth-hook.ts`, `requireViewer` | `secret-box` **остаётся** (запечатывает токен приглашения, [D-K13](../decisions.md)); приглашения — отдельный модуль `invites`, не часть `auth/`; `Viewer = {id, departmentId, isAdmin}` без роли |
| `azure/` | клиент Azure DevOps: `getJson`, обход страниц, токен PAT или приложения Entra; доступы только из `config` | новое, из Roadmap (`azure-devops-auth.ts`), не из Astra; пакет L |
| `lifecycle/index.ts` | graceful shutdown: `app.close()` → ресурсы → exit, дедлайн | один ресурс — БД |
| `extensions/` | интерфейсы слушателей, `PermissionChecker`, `ActionDeclaration`, `testing/` | набор из [01, §4](01-overview.md) |
| `di/index.ts` | **единственный** composition root: инфраструктура → репозитории → модули → роуты | собрать 10 модулей |
| `server-http.ts` | `buildContainer → buildApp → runRole` | без изменений |

`shared/{result,errors,ids}` переносятся как есть; `shared/ids` — свои типы (`UserId`, `DepartmentId`, `JobTitleId`, `ProjectId`, `MetricId`, `CriterionId`, `PeriodId`, `ReviewId`, `ReviewItemId`). `shared/ordering` не нужен (порядок — `position`).
Также перенести `eslint/` (генератор правил из `module-graph.json` + фикстуры нарушений), `drizzle.config.ts`, `tsconfig.json` (`NodeNext`, `.js` в импортах), `eslint.config.js`.

## 7. Рецепты

Примеры — модуль `metrics`. Шаблоны сокращены; полные образцы — `Astra/apps/api/src/modules/spaces`.

### 7.1. Новый use-case (`application/update-metric.ts`)

```ts
export interface UpdateMetricDeps {
  metrics: MetricRepository; checker: PermissionChecker; recorder: ChangeRecorder;
  listeners: MetricChangeListener[]; periodGate: PeriodGate; runInTx: TxRunner; clock: Clock;
}
export function makeUpdateMetric(deps: UpdateMetricDeps) {
  return async (viewer: Viewer, id: MetricId, input: MetricPatch & { version: number; confirmReset: boolean }):
    Promise<Result<Metric, DomainError>> => {
    if (!(await deps.checker.can(viewer, METRIC_MANAGE))) return err(new ActionForbiddenError(METRIC_MANAGE)); // 1 права
    const draft = validateMetricPatch(input); if (!draft.ok) return draft;                                      // 2 домен
    try {
      return ok(await deps.runInTx(async (tx) => {                                                              // 3 транзакция
        const locked = await deps.periodGate.assertWritableInTx(tx, viewer.departmentId);                       //   INV-2
        if (!locked.ok) throw locked.error;
        const repo = deps.metrics.withTx(tx);
        const before = await repo.findInDepartment(viewer.departmentId, id);                                    //   INV-1
        if (!before) throw new MetricNotFoundError();
        const affected = await collectAffected(deps.listeners, tx, before, draft.value);                        //   INV-8
        if (affected.total > 0 && !input.confirmReset) throw new ResetConfirmationRequiredError(affected);
        const after = await repo.update(id, draft.value, input.version, deps.clock.now());                      //   INV-5
        if (!after) throw new MetricVersionConflictError(await repo.currentVersion(id));
        for (const l of deps.listeners) await l.applyResetInTx(tx, affected);                                   //   та же транзакция
        await deps.recorder.recordInTx(tx, { /* … recordType: 'metric', delta … */ });                          //   INV-7
        return after;
      }));
    } catch (e) { if (e instanceof DomainError) return err(e); throw e; }                                       // домен = откат, не 500
  };
}
```
Порядок обязателен: права → домен → транзакция → (блокировка, чтение с фильтром, правило, запись, побочные записи, аудит).

### 7.2. Новый роут (`adapters/inbound/routes.ts`)

```ts
typed.patch('/metrics/:id', {
  schema: { operationId: 'metricsUpdate', tags: ['metrics'], params: idParamSchema,
            body: updateMetricBodySchema, response: { 200: metricSchema } },
  onRequest: [deps.authenticate],           // onRequest: аноним отсекается до разбора тела (401, не 422)
}, async (req) => toDto(unwrap(await deps.updateMetric(requireViewer(req), brand<MetricId>(req.params.id), req.body))));
```
Правила: `operationId` и `tags` обязательны; схемы `.strict()` и `.register(z.globalRegistry, { id })`; `unwrap` = `if (!res.ok) throw res.error` (ошибку превращает единственный обработчик в `platform/http`); DTO строится явной функцией `toDto`, не отдаёт строку БД. Новый ресурс — строка в [каталоге маршрутов](04-contracts.md) **в том же PR**, иначе падает матрица прав; и в `filterEndpoints` web ([frontend](../frontend/01-overview.md)).

### 7.3. Новая таблица

1. `modules/<name>/adapters/outbound/tables.ts` (Drizzle `pgTable`; FK только вдоль ребра графа).
2. **Строка в `platform/db/schema.ts`**: `export * from '../../modules/<name>/adapters/outbound/tables.js';` — без неё `db:generate` не увидит таблицу.
3. Таблица записана в `module-graph.json` у владельца; `npm run makemigration`; прочитать SQL, дописать руками триггеры/`NULLS NOT DISTINCT`; `npm run check-journal`.
4. Обновить [02](02-data-model.md) в том же PR.

### 7.4. Новый порт

`modules/metrics/ports/index.ts` — узкий интерфейс по потребности потребителя (`ReadAssignedMetrics`, не `MetricService`); возвращает DTO и `Result`, а не доменный объект. Реализация — функция `make…` в `application/`, экспорт из `metrics-module.ts`, подключается в `di`. Потребитель получает порт параметром билдера; ребро `reviews → metrics` обязано быть в графе. Порт без потребителя удаляется.

### 7.5. Точка расширения

1. Интерфейс в `platform/extensions/<name>.ts` (без доменных типов других модулей).
2. Владелец принимает `listeners: X[]`, вызывает **внутри своей транзакции**; не знает, кто зарегистрирован.
3. Реализует нужный модуль в `application/extensions/`; `di` собирает список (порядок — в `di`, например `periods` до `reviews`).
4. Ключ/регистрация проверяются при старте; набор контрактных тестов в `platform/extensions/testing` обязаны пройти все реализации.
Новую точку заводить при втором потребителе либо когда иначе возник бы цикл.

### 7.6. Тест use-case (литеральная подделка + passthroughTx)

```ts
const passthroughTx: TxRunner = (fn) => fn(undefined as never);       // атомарность — без Postgres
const metrics = fakeMetricRepository({                                // подделка: только нужные методы
  findInDepartment: async () => metric('m1'), update: async (...a) => (trace.push('update'), metric('m1')) });
const update = makeUpdateMetric({ metrics, runInTx: passthroughTx, clock: { now: () => now },
  checker: { can: async () => true }, recorder: { recordInTx: async (_t, c) => void changes.push(c) }, /* … */ });

test('INV-8: affected answers without confirmReset → Conflict, nothing written', async () => {
  const res = await update(viewer, id, { ...patch, confirmReset: false });
  assert.ok(!res.ok); assert.equal(res.error.code, 'metric.reset_confirmation_required');
  assert.ok(!trace.includes('update'));
});
```
Обязательный набор на каждый use-case: успех; нет права → `access.forbidden`, ничего не записано; чужое подразделение → `NotFound`; конфликт версии; ошибка внутри транзакции распространяется, а не становится `Result`. Интеграционные тесты (`test/integration`, настоящий Postgres, база `kpi_test_*` на файл) — INV-1 на реальном SQL, публикация, N−1.
