# 01 — Backend: архитектура и принципы

> Для агентов и новых участников. Авторитетно. Образец — `Astra/docs/backend/01-overview.md`.
> Рядом: [02 данные](02-data-model.md), [03 структура](03-file-structure.md), [04 контракты](04-contracts.md), [05 доступ](05-access.md).
> Бизнес-правила — [product/01-business-logic.md](../product/01-business-logic.md); границы модулей — [модульность](../architecture/03-modularity.md), граф — `docs/architecture/module-graph.json`.

## 1. Что это

`apps/api` (`@kpi/api`) обслуживает квартальное премирование: подразделения, метрики и критерии, справочники,
кварталы, самооценку и оценку руководителя, публикацию итогов.

Необычного мало: **публикация необратима и фиксируется снимком**, а до неё сотрудник не должен получить
баллы руководителя ни в каком виде (INV-3). Остальное — обычный CRUD с версиями и транзакциями.

Масштаб: одна роль процесса `http`, любое число реплик (INV-9). Не добавлять раньше потребности: очереди,
брокеры, Redis, WebSocket, отдельные сервисы, CQRS-фреймворки.

## 2. Стек

| Задача | Выбор |
| --- | --- |
| Runtime | Node.js 22 ESM, Fastify 5 |
| ORM, БД | Drizzle ORM, PostgreSQL 16, драйвер `postgres` |
| Архитектура | гексагон по возможностям (модули) |
| Валидация | Zod 4 на всех границах, `fastify-type-provider-zod` |
| OpenAPI | `@fastify/swagger` + `@fastify/swagger-ui`; из спецификации генерируется клиент web |
| Ошибки | `Result<T, DomainError>`, четыре вида |
| DI | ручной composition root (`platform/di`) |
| Вход | свой: `AuthIdentityPort`, провайдер `local`, JWT на `jose` — [05](05-access.md) |
| Формула | `@kpi/scoring` — чистый пакет (INV-4) |
| Тесты | `node:test` + `tsx`; интеграционные — реальный Postgres |
| Сборка | `tsc` → `dist`; миграции — `drizzle-kit` |

Не использовать: Express, Prisma/TypeORM, NestJS и любой DI-контейнер, class-validator, Jest, GraphQL.

## 3. Слои

```
domain/       чистые типы и правила (нет I/O, нет фреймворка)
application/  use-cases: права, транзакции, Result
adapters/     inbound (REST), outbound (репозитории Drizzle)
```

Зависимости только вниз: `domain ← application ← adapters`. Между модулями — только `ports/` по графу.
Роут — тонкий: разобрать Zod → один use-case → `unwrap` → DTO. Права и бизнес-правила в роуте и репозитории не живут.

## 4. Карта модулей

```
activity/      ядро: журнал изменений (record_changes), доступен всем
departments/   подразделения
directories/   справочники: должности, проекты, шкала весов S/M/L
users/         учётные записи, роль, должность, смена должности
access/        реестр действий, роль → действия, PermissionChecker
invites/       ссылки-приглашения для добавленных сотрудников (создание, отзыв, принятие)
periods/       кварталы, участники, жизненный цикл, блокировка
metrics/       метрики, критерии двух типов, назначение по должностям
reviews/       оценки: самооценка, баллы руководителя, статусы, сбросы
publications/  готовность, публикация, снимок, итоги, CSV
platform/      composition root, config, db, http, auth, idempotency, rate-limit, lifecycle
shared/        Result, branded ids, DomainError
```

| Модуль | deps | Таблицы |
| --- | --- | --- |
| `activity` (kernel) | — | `record_changes` |
| `departments` | — | `departments` |
| `directories` | departments | `job_titles`, `projects`, `weight_scales`, `azure_projects` |
| `users` | departments, directories | `users`, `azure_people` |
| `access` | users | — |
| `invites` | users, access | `invites` |
| `periods` | departments, users | `periods`, `period_participants` |
| `metrics` | departments, directories, periods | `metrics`, `metric_job_titles`, `criteria` |
| `reviews` | periods, metrics, users, directories | `reviews`, `review_items` |
| `publications` | periods, metrics, reviews, users | `publication_snapshots` |
| platform | — | `idempotency_keys`, `rate_limit_buckets` |

Обратные направления — только точки расширения (интерфейсы в `platform/extensions/`, без доменных типов):

| Интерфейс | Вызывает | Реализует | Что делает |
| --- | --- | --- | --- |
| `MetricChangeListener` | `metrics` | `reviews` | превью и сброс ответов по изменённой метрике |
| `JobTitleChangeListener` | `users` | `periods`, `reviews` | обновить участника; сбросить баллы сотрудника → `draft` |
| `PeriodParticipantListener` | `periods` | `reviews` | создать пустую оценку каждому участнику нового квартала |
| `DepartmentLockGuard` | `directories` | `periods` | отказать в записи, если последний квартал опубликован |
| `DepartmentCreatedListener` | `departments` | `directories` | шкала 10/15/20 и стартовые должности новому подразделению, в той же транзакции |
| `CurrentPeriodReader` | `users` | `periods` | текущий квартал для `usersMe`; пока не зарегистрирован — `null` |
| `ActionDeclaration` | `access` | все модули с действиями | объявить действия для реестра |

`PermissionChecker` — интерфейс в `platform/extensions/`, реализует `access`; use-case получает его зависимостью.
Так модули не получают ребра к `access` ([05, §2](05-access.md)); исключение — `invites` (права пригласившего проверяются при принятии).

## 5. Инварианты

Нарушение каждого выглядит нормально и обнаруживается инцидентом. Номера — в коде, тестах, PR.

### INV-1 — Подразделение изолировано

Каждое чтение и запись ограничены в SQL подразделением зрителя: списки, оценки, метрики, справочники, итоги.
Недоступное и несуществующее неразличимы — `NotFound`, без счётчиков и подсказок. Фильтр на клиенте и в use-case
после выборки не считается. Исключение одно и перечислено: админские маршруты `user.manage` и справочники
администратора с явным `departmentId` ([05, §5](05-access.md)).

### INV-2 — Опубликованное неизменяемо

После публикации блокируются все записи в квартал, его метрики, критерии, оценки, шкалу весов: `409 period.locked`.
Опубликованный квартал читается из `publication_snapshots`, а не из живых таблиц. «Переоткрыть» и «отменить
публикацию» не существуют ни в API, ни в SQL.

### INV-3 — Сотрудник не получает чужое до публикации

Баллы руководителя, комментарий руководителя и процент премии отсутствуют в ответе сотруднику, пока квартал
не опубликован. Это свойство **порта чтения** (DTO сотрудника не содержит полей), а не UI и не фильтра в роуте.
Тест: ответ `reviewsGet` под сотрудником до публикации не содержит ключей `managerScore`, `managerComment`, `total`.

### INV-4 — Формула в одном месте

Расчёт премии, нормировка весов, округление до десятых и проверки 0–100 живут только в `@kpi/scoring`.
Сервер авторитетен; web использует пакет лишь для предпросмотра. Копия формулы в SQL, use-case или компоненте — баг.

### INV-5 — Версия на изменяемой строке

У каждой изменяемой строки есть `version`. `PATCH`/`PUT`/переходы несут `version`; устаревшая — `409 *.version_conflict`
с `currentVersion` в `meta`, ничего не записано. Обновление — `UPDATE … WHERE version = $expected`, 0 строк = конфликт.

### INV-6 — Создающие и применяющие POST идемпотентны

`Idempotency-Key` обязателен для POST, создающих или применяющих (создать квартал, опубликовать, создать метрику,
создать пользователя). Ключ и результат пишутся в транзакции эффекта. Тот же ключ с другим телом — `422 idempotency.mismatch`.

### INV-7 — Изменение и аудит — одна транзакция

Изменение управляющего поля и запись в `record_changes` коммитятся вместе; общий помощник `ChangeRecorder.recordInTx`,
а не память автора use-case. `record_changes` только дополняется.

### INV-8 — Деструктивный сброс подтверждается и атомарен

Изменение метрики/критерия, смена должности сотрудника сбрасывают ответы или баллы. Сброс выполняется **в той же
транзакции**, что и изменение, и только с `confirmReset=true`. Без подтверждения, если что-то затронется, — `409
metric.reset_confirmation_required` (для должности `user.reset_confirmation_required`), `meta` содержит список
затронутого; ничего не записано. Затронутое вычисляет сервер, а не форма. Правила сброса — [бизнес-логика, §8](../product/01-business-logic.md).

### INV-9 — Процесс не хранит единственной копии

Любую реплику можно убить и запустить ещё одну. Состояние — только в Postgres; кэшей корректности, очередей в памяти,
счётчиков в процессе нет. В dev работают две реплики `http` (8000 и 8010): код, верный только на одной, падает там первым.

## 6. Сквозные принципы

- `Result` вместо исключений для ожидаемого; исключение — для инфраструктуры. Четыре вида `DomainError`: `Validation`, `NotFound`, `Forbidden`, `Conflict`.
- Branded id (`UserId`, `PeriodId`, …); `brand<T>()` — единственный приведённый каст, только на краях (роут после Zod, `toDomain` репозитория).
- `process.env` читает только `platform/config`: один Zod-объект, fail-fast при старте.
- Время и id — зависимости (`Clock`, `IdGenerator`); `new Date()` и `randomUUID()` только в `platform/clock`.
- Use-case внутри транзакции чист от внешних эффектов: `TxRunner` повторяет тело до 3 раз при `40001`/`40P01`. `statement_timeout 5s`, `lock_timeout 2s`.
- Репозиторий не открывает транзакцию: её открывает use-case (`runInTx`), репозиторий получает `withTx(tx)`.
- Параметризованный SQL; никакого сырого интерполирования.
- Порядок блокировок: `departments` → `periods` → `metrics` → `reviews` по `id`. Меняющая оценку операция берёт блокировку строки квартала (`PeriodWrites.lockForWriteInTx`) и тем самым сериализуется с публикацией.
- Мягкое удаление — `archived_at`; жёстко удаляются только чистые дочерние строки (критерии, позиции).
- Миграция N обязана работать с кодом N−1 ([02, §4](02-data-model.md)).
- Сообщение пользователю строит клиент по `code`; `message` сервера — английская строка для разработчика.

## 7. Границы

**В работе:** всё из [бизнес-логики](../product/01-business-logic.md) §1–§10.

**Отложено** (место есть, реализации нет; помечать `// DEFERRED:`):

| Что | Что заложено | Чего нет |
| --- | --- | --- |
| Microsoft Entra вход | `AuthIdentityPort`, `users.auth_provider`, `external_id` | адаптер OIDC |
| Синхронизация проектов из Azure DevOps | `projects.external_id`, роут `projectsSync` в каталоге | вызов и запись |
| Роли как данные (таблицы ролей и действий) | реестр действий, `PermissionChecker` | таблицы, UI; пока константа `role-actions.ts` (D-K3) |
| Фоновые задания, Redis, WebSocket | порядок «эффект после коммита — `// BEST-EFFORT:`» | `jobs`, `RealtimeFanout`, `/ws` |
| Роли БД (`migrate`/`app`) | — | раздельные подключения |
| Напоминания по сроку квартала | `periods.deadline_on` | любое поведение |

**Исключено:** переоткрытие квартала и отмена публикации · перевод сотрудника между подразделениями · несколько
руководителей в подразделении · достижения, игра, XP · мультитенантность · редактирование снимка.
