# 04 — Контракты HTTP

> Авторитетно для **доступа, кодов и особенностей**. Формы запросов и ответов после появления кода — истина OpenAPI (`apps/web/openapi.json`, из запущенного `http`).
> Маршрут без строки в каталоге §6 **роняет тест матрицы прав** ([05, §4](05-access.md)). Образец — `Astra/docs/backend/06-contracts.md`.

## 1. Соглашения

| Тема | Правило |
| --- | --- |
| Префикс | Сервер отдаёт пути **без `/api`**; `/api` добавляет и снимает прокси (dev — прокси Rsbuild, prod — обратный прокси веб-сервера) |
| Имена | `operationId` — `<ресурс><Действие>` (`metricsUpdate`); `tags` — имя модуля-владельца. Без `operationId` клиент не сгенерируется |
| Формат | JSON, `camelCase`; даты `z.iso.datetime()`, календарные `z.iso.date()`; id — `z.uuid()`; схемы `.strict()` |
| Версия | `PATCH`, `PUT` изменения и переходы несут `version` в теле; устарела — `409 *.version_conflict`, `meta.currentVersion` |
| Идемпотентность | Создающий/применяющий POST требует `Idempotency-Key` (8–128 симв.). Помечено **I** |
| Списки | keyset: `limit` 1–100 (по умолчанию 50), `cursor` (непрозрачный base64url), ответ `{ items, nextCursor }`, **без `total`**. Справочники и списки «вся команда» (≤ 100) — без пагинации |
| Подразделение | Всё считается в подразделении зрителя (INV-1); `departmentId` в запросе игнорируется, кроме §7 |
| Недоступное | Чужое и несуществующее — `404`, одинаковое тело. `403` только когда ресурс виден, а действия нет |
| Порядок проверок | аутентификация (`onRequest`, 401) → разбор Zod (422) → право (403) → существование в подразделении (404) → правило (409/422) |
| Опасные переходы | Сброс ответов/баллов — только с `confirmReset=true` (INV-8); без него и при затронутом — `409 *.reset_confirmation_required` |
| Время ответа | `X-Request-Id` в каждом ответе; тот же id в `meta.requestId` ошибки |

Доступ в таблице: `—` вход не нужен · `self` — вошедший, только своё · иначе ключ действия ([05, §3](05-access.md)).
**I** — `Idempotency-Key`. **V** — `version`. **R** — `confirmReset`.

## 2. Конверт ошибки

Каждый не-2xx ответ — один формат (`platform/http/error-response.schema.ts`):

```json
{ "error": "Conflict", "code": "period.locked", "message": "Period is published", "meta": { "requestId": "…" } }
```

| Поле | Смысл |
| --- | --- |
| `error` | вид: `Validation` `NotFound` `Forbidden` `Conflict` · `Unauthorized` `TooManyRequests` `Unavailable` · `InternalError` |
| `code` | стабильный slug `entity.reason`; ключ локали клиента (`errors:<code>`) |
| `message` | английская строка для разработчика; пользователю не показывается |
| `meta` | значения для подстановки и подробности (`currentVersion`, `affected`, `reason`), всегда `requestId` |

| Вид | HTTP | Источник |
| --- | --- | --- |
| `Validation` | 422 | `DomainError`; ошибки Zod запроса (`validation.invalid`, `meta.issues`) |
| `NotFound` | 404 | `DomainError` |
| `Forbidden` | 403 | `DomainError` |
| `Conflict` | 409 | `DomainError` (версия, состояние, сброс) |
| `Unauthorized` | 401 | `TransportError` (`auth.required`, `auth.invalid_credentials`) |
| `TooManyRequests` | 429 | `TransportError`, `Retry-After` |
| `Unavailable` | 503 | `TransportError` (пул БД исчерпан, остановка; Azure DevOps не настроен или недоступен — `azure.not_configured`, `azure.unavailable`) |
| `InternalError` | 500 | всё остальное; в ответ `internal`, подробности только в логе |

Карта «вид → статус» существует в одном месте — `platform/http/server.ts`. Пятый вид не вводить: новый `code` на существующем виде.

## 3. Порты, на которые ссылаются документы

| Порт | Модуль | Назначение |
| --- | --- | --- |
| `PeriodWrites.lockForWriteInTx(tx, departmentId, periodId)` | `periods` | разделяемая блокировка строки квартала; отказ `period.locked` (INV-2) для оценок; чужой квартал — `period.not_found` (INV-1) |
| `PeriodWrites.markPublishedInTx(tx, { departmentId, periodId, version, publishedBy, now })` | `periods` | публикация, шаг «статус»: исключительная блокировка, `active → published`; `period.already_published`, `period.version_conflict` |
| `PeriodGate.assertWritableInTx(tx, departmentId)` | `periods` | настройки подразделения (метрики) закрыты, если активного квартала нет, а опубликованный есть; берёт разделяемую блокировку активного квартала, поэтому ждёт идущую публикацию |
| `ReadPeriods` (`find`, `current`, `participants`) | `periods` | чтение кварталов и состава внутри подразделения, для `reviews` и `publications` |
| `ReadDepartmentEmployees.listActiveEmployeesInTx(tx, departmentId)` | `users` | состав нового квартала: роль `employee`, не деактивированные |
| `ReadAssignedMetrics` | `metrics` | метрики и критерии, назначенные по должности |
| `ReadUserJobTitle.find(departmentId, userId)` | `users` | должность человека в подразделении (INV-1); нужна `metricsAssigned`. Ребра `metrics → users` нет: потребность названа в `metrics` (`ViewerJobTitles`), реализацию подставляет composition root |
| `ReadReviewsForPublication` | `reviews` | оценки с вычисленными весами позиций, для снимка: `listForPeriodInTx(tx, departmentId, periodId)`; баллы руководителя здесь есть, это порт для `publications`, не для сотрудника |
| `ReadOwnReviewStatus.statusOf(departmentId, periodId, employeeId)` | `reviews` | только статус своей оценки (`null` — оценки нет): `resultsMe` до публикации не может получить балл, потому что порт его не возвращает (INV-3) |
| `ReadAssignedMetrics.criterionIdsOf(departmentId, metricId)` | `metrics` | id критериев метрики, включая архивные: по ним `reviews` находит ответы для сброса (INV-8) |
| `ReadEmployeeProfiles.findMany(departmentId, ids)` | `users` | имя и версия сотрудников подразделения для списка команды (INV-1) |
| `ReadProjects.namesOf(departmentId, ids)` | `directories` | названия проектов подразделения рядом с ответом |
| `PermissionChecker.can(viewer, action)` | `platform/extensions` | единственная проверка прав |

## 4. Каталог кодов ошибок

Формат: `код` (вид) — когда. Новый код добавляется здесь и в `errors/<code>.json` клиента в том же PR.

| Модуль | Код | Вид | Когда |
| --- | --- | --- | --- |
| platform | `validation.invalid` | Validation | Zod или правило домена; `meta.issues` / `meta.field`, `meta.rule` |
| | `idempotency.mismatch` | Validation | тот же ключ, другое тело |
| | `internal` | — | 500 |
| | `service.unavailable` | Unavailable | 503 |
| | `azure.not_configured` | Unavailable | нет `AZURE_DEVOPS_ORG_URL` и учётных данных сервера; маршруты `azureProjects*` (людей `azurePeopleSync` это не касается: организация и токен приходят в теле) |
| | `azure.token_rejected` | Validation | Azure DevOps отказал по токену из тела (401/403/302 на вход) в `azurePeopleSync` |
| | `azure.organization_not_found` | Validation | Azure DevOps не знает организацию из тела (404) в `azurePeopleSync` |
| | `azure.unavailable` | Unavailable | Azure DevOps не ответил, отказал по правам, ответ пустой или целиком отфильтрован; кэш не меняется |
| auth/users | `auth.required` | Unauthorized | нет/просрочен токен, `epoch` не совпал |
| | `auth.invalid_credentials` | Unauthorized | неверный email/пароль (одна причина для обоих) |
| | `auth.rate_limited` | TooManyRequests | лимит входа |
| | `azure.rate_limited` | TooManyRequests | `azurePeopleSync` чаще 10 раз в минуту на пользователя |
| | `auth.account_disabled` | Forbidden | деактивирован |
| | `user.not_found` | NotFound | |
| | `user.email_taken` | Conflict | |
| | `user.version_conflict` | Conflict | `meta.currentVersion` |
| | `user.manager_exists` | Conflict | второй активный руководитель подразделения; так же при `teamMemberAdd` с `role=manager` |
| | `user.last_admin` | Conflict | снять/деактивировать последнего администратора |
| | `user.not_employee` | Validation | смена должности не сотруднику |
| | `user.reset_confirmation_required` | Conflict | смена должности затрагивает баллы; `meta.affected` |
| | `azure_person.not_found` | NotFound | нет такого человека Azure; скрытый (INV-1: уже привязан или e-mail занят) неотличим |
| | `team_member.in_use` | Conflict | `teamMemberRemove`: пароль уже задан или на пользователя есть ссылки |
| access | `access.forbidden` | Forbidden | нет действия; `meta.action` |
| | `access.not_granted` | Forbidden | внешняя личность (`entra`) не сопоставлена с пользователем |
| departments | `department.not_found` | NotFound | |
| | `department.name_taken` | Conflict | |
| | `department.version_conflict` | Conflict | |
| directories | `job_title.not_found` | NotFound | |
| | `job_title.name_taken` | Conflict | такое название уже есть в подразделении (без учёта регистра) |
| | `job_title.version_conflict` | Conflict | `meta.currentVersion` |
| | `job_title.in_use` | Conflict | должность назначена сотруднику или метрике |
| | `project.not_found` | NotFound | |
| | `project.in_use` | Conflict | `projectsDetach`: проект используется в критериях |
| | `weight.invalid` | Validation | процент вне 1–100 или больше двух знаков после запятой |
| | `weight.not_found` | NotFound | |
| | `weight.name_taken` | Conflict | такое название уже есть в подразделении (без учёта регистра) |
| | `weight.version_conflict` | Conflict | `meta.currentVersion` |
| | `weight.in_use` | Conflict | вес выбран у позиции оценки |
| metrics | `metric.not_found` | NotFound | в подразделении зрителя |
| | `metric.version_conflict` | Conflict | |
| | `metric.reset_confirmation_required` | Conflict | `meta.affected: { employees, reviews, items }`, `meta.metricId` |
| | `metric.job_title_unknown` | Validation | должность не из справочника подразделения |
| | `criterion.not_found` | NotFound | |
| | `criterion.version_conflict` | Conflict | |
| | `criterion.project_not_found` | Validation | проект не из подразделения |
| periods | `period.not_found` | NotFound | |
| | `period.locked` | Conflict | запись в опубликованное (INV-2) |
| | `period.active_exists` | Conflict | уже есть активный |
| | `period.exists` | Conflict | такой `(year, quarter)` уже есть |
| | `period.invalid` | Validation | год/квартал вне допустимого |
| | `period.plan_invalid` | Validation | метрика плана отсутствует в каталоге подразделения или повторяется |
| | `period.plan_reset_confirmation_required` | Conflict | изменение плана сбрасывает ответы или статусы; `meta.affected: { employees, reviews, items }` |
| | `period.not_ready` | Conflict | публикация невозможна; `meta.reason`, §5 |
| | `period.already_published` | Conflict | |
| | `period.version_conflict` | Conflict | |
| reviews | `review.not_found` | NotFound | нет оценки в подразделении / «ещё не открыта» |
| | `review.version_conflict` | Conflict | |
| | `review.self_locked` | Conflict | самооценка `submitted`/`reviewed`; `meta.status` |
| | `review.self_incomplete` | Validation | отправка с незаполненным; `meta.missing[]` |
| | `review.scores_incomplete` | Validation | завершение без всех баллов; `meta.missing[]` |
| | `review.metrics_invalid` | Validation | метрики не из плана квартала или повтор; `meta.field` |
| | `review.metrics_not_editable` | Conflict | квартал без плана метрик: метрики сотрудника следуют должности |
| | `review.metrics_reset_confirmation_required` | Conflict | смена набора сбрасывает ответы или статус; `meta.affected: { reviews, items }` |
| | `review.invalid_state` | Conflict | переход недопустим (возврат из `draft`, повторное завершение) |
| | `review.return_reason_required` | Validation | пустая причина возврата |
| | `review.item_invalid` | Validation | нет размера/названия, дубль проекта; `meta.itemId`, `meta.rule` |
| | `review.criterion_not_assigned` | Validation | критерий не назначен этому сотруднику |
| publications | `results.not_found` | NotFound | нет участия в квартале |

## 5. `period.not_ready`: причины и порядок

`periodsReadiness` и `periodsPublish` возвращают первую найденную причину; проверки идут **в этом порядке**. `meta.reason` + `meta.action` (`metrics` \| `review`) + `meta.employeeId?`.

| № | `reason` | Условие | `action` |
| --- | --- | --- | --- |
| 1 | `no_employees` | в подразделении нет сотрудников | — |
| 2 | `no_metrics` | метрик нет | `metrics` |
| 3 | `metric_title_empty` | пустое название метрики/критерия | `metrics` |
| 4 | `employee_without_metrics` | сотруднику не назначено метрик | `metrics` |
| 5 | `review_not_reviewed` | оценка не `reviewed` | `review` |
| 6 | `scores_incomplete` | не все баллы руководителя 0–100 (для manual ещё и самооценка) | `review` |

Публикация повторяет проверку **внутри транзакции** под блокировкой квартала: между `readiness` и `publish` состояние могло измениться. Порядок шагов: `markPublishedInTx` (исключительная блокировка + статус) → факты → проверка → снимок → запись истории; отказ откатывает всё, включая смену статуса. Кроме `meta.employeeId` отдаётся `meta.employeeName` (экран показывает имя без второго запроса). Суммы весов не проверяются (Q-K2 закрыт 2026-12-07): `weights_sum` и `meta.sum` из ответа убраны.

## 6. Каталог маршрутов

Строки — по модулям. `departmentId` берётся из токена; префикс `/api` не пишется.

### auth / platform

| Операция | Метод и путь | Доступ | | Примечание |
| --- | --- | --- | --- | --- |
| `healthLive` | GET `/health` | — | | процесс жив; вне OpenAPI-клиента |
| `healthReady` | GET `/readiness` | — | | БД доступна |
| `authProviders` | GET `/auth/providers` | — | | `['local']` |
| `authLogin` | POST `/auth/login` | — | | лимит; 401 — ответ формы, не истёкшая сессия |
| `authLogout` | POST `/auth/logout` | self | | `?all=true` увеличивает `session_epoch` |

### users, access, departments

| Операция | Метод и путь | Доступ | | Примечание |
| --- | --- | --- | --- | --- |
| `usersMe` | GET `/users/me` | self | | профиль, роль (для показа: клиент решает по `accessMe`), подразделение, должность, текущий квартал; `currentPeriod` приходит через `CurrentPeriodReader` и `null`, пока `periods` не зарегистрирован |
| `accessMe` | GET `/access/me` | self | | `{ actions[] }` |
| `usersList` | GET `/users` | `results.read.department` | | люди подразделения зрителя: руководитель, сотрудники, ожидающие и деактивированные (`status` = `active` | `pending` | `deactivated`); `?role=employee|manager`; без пагинации; строка `RosterMember` — пользователь и `avatar`: `data:` URL картинки привязанного человека Azure (`users.azure_person_id` → `azure_people`) или `null`, если картинки нет или аккаунт ни к кому не привязан. Картинка только у списка: записи (`usersUpdate`, `usersJobTitleSet`, `teamMemberAdd`) отвечают обычным `User` |
| `usersCreate` | POST `/users` | `user.manage` | I | `{ email, displayName, role, isAdmin?, departmentId, jobTitleId? }`; `departmentId` явный, `null` — администратор вне подразделения; `local`: `→ { user, oneTimePassword }`, пароль один раз; повтор с тем же ключом отдаёт `oneTimePassword: null`; 409 `user.email_taken`, `user.manager_exists` |
| `usersUpdate` | PATCH `/users/:id` | `user.manage` | V | `{ version, displayName?, role?, isAdmin?, departmentId?, jobTitleId?, deactivated? }`; пользователь по id любого подразделения (§7). Подразделение — только тому, у кого его нет; перевод между подразделениями не поддерживается (Q-K6): 422 `validation.invalid`, `meta.rule = transfer_not_supported`. Должность сотрудника — только `usersJobTitleSet` (`meta.rule = use_job_title_set`); `jobTitleId` здесь нужен при назначении подразделения или роли `employee`. 409 `user.last_admin`, `user.manager_exists`. Деактивация завершает сессии; запрос без изменений ничего не пишет |
| `usersPasswordReset` | POST `/users/:id/password-reset` | `user.manage` | I | `→ { oneTimePassword }`, пароль один раз; завершает сессии пользователя; повтор с тем же ключом — `oneTimePassword: null`; ключ закреплён за пользователем из пути |
| `usersJobTitleSet` | PUT `/users/:id/job-title` | `user.job_title.change` | V R | `{ jobTitleId, version }`, `?confirmReset=true`; → пользователь. Своё подразделение, только сотрудник (`user.not_employee`). Участник активного квартала переходит на новую должность, баллы сбрасывают слушатели (`reviews`, INV-8); без активного квартала должность меняется без сброса (Q-K15); та же должность — без записи |
| `departmentsMe` | GET `/departments/me` | self | | |
| `departmentsList` | GET `/departments` | `user.manage` | | все подразделения |
| `departmentsCreate` | POST `/departments` | `user.manage` | I | создаёт и шкалу 10/15/20 |
| `departmentsUpdate` | PATCH `/departments/:id` | `user.manage` | V | |
| `azurePeopleList` | GET `/azure/people?q&limit&cursor` | `team.member.add` | | keyset; скрытые не различимы; строка `{ id, name, email, avatar }`, `avatar` — `data:` URL картинки из последнего синка или `null` |
| `azurePeopleSync` | POST `/azure/people/sync` | `team.member.add` | | `{ organization, pat }` — название организации (`^[A-Za-z0-9][A-Za-z0-9-]{0,49}$`) и личный токен пользователя: одноразовые, токен нигде не хранится и не пишется в логи ([D-K13](../decisions.md)); без `Idempotency-Key`. → `{ synced, ignored, avatars }` (`avatars` — сколько картинок получено за этот вызов; список сохраняется до них, и их сбой синк не откатывает); 422 `azure.token_rejected` / `azure.organization_not_found`, 503 `azure.unavailable` |
| `teamMemberAdd` | POST `/team/members` | `team.member.add` | I | `{ azurePersonId, role, jobTitleId?, departmentId? }`; `role=manager` ещё требует `user.manage`; `departmentId` только у `is_admin` |
| `teamMemberRemove` | DELETE `/team/members/:id` | `team.member.remove` | | только без пароля; иначе 409 `team_member.in_use` |

### directories

| Операция | Метод и путь | Доступ | | Примечание |
| --- | --- | --- | --- | --- |
| `jobTitlesList` | GET `/job-titles` | `directory.read` | | |
| `projectsList` | GET `/projects` | `directory.read` | | только чтение |
| `jobTitlesCreate` | POST `/job-titles` | `directory.manage` | I | `{ name, departmentId? }` |
| `jobTitlesUpdate` | PATCH `/job-titles/:id` | `directory.manage` | V | переименование не сбрасывает баллы |
| `jobTitlesDelete` | DELETE `/job-titles/:id?version=` | `directory.manage` | V | 409 `job_title.in_use` |
| `azureProjectsList` | GET `/azure/projects` | `directory.manage` | | активные проекты организации + признак «уже подключён» |
| `azureProjectsSync` | POST `/azure/projects/sync` | `directory.manage` | I | → `{ synced }`; вызов Azure вне транзакции, затем upsert |
| `projectsAttach` | POST `/projects/attach` | `directory.manage` | I | `{ azureProjectIds[], departmentId? }`; `departmentId` только у `is_admin` |
| `projectsDetach` | DELETE `/projects/:id` | `directory.manage` | | 409 `project.in_use` |
| `weightsList` | GET `/weights` | `directory.read` | | справочник весов подразделения, по возрастанию процента |
| `weightsCreate` | POST `/weights` | `directory.manage` | I | `{ name, percent, departmentId? }`; `percent` 1–100, до двух знаков (422 `weight.invalid`); 409 `weight.name_taken` |
| `weightsUpdate` | PATCH `/weights/:id` | `directory.manage` | V | `{ name, percent, version }`; действует на **новые** позиции: уже выбранные хранят скопированный процент, баллы не сбрасываются |
| `weightsDelete` | DELETE `/weights/:id?version=` | `directory.manage` | V | 409 `weight.in_use`, пока вес выбран хоть у одной позиции оценки |

### metrics

| Операция | Метод и путь | Доступ | | Примечание |
| --- | --- | --- | --- | --- |
| `metricsList` | GET `/metrics` | `metric.manage` | | с критериями и назначением |
| `metricsAssigned` | GET `/metrics/assigned` | `period.read` | | метрики, назначенные зрителю по его должности, и метрики всей команды, с критериями, без архивных; так сотрудник читает `/metrics` без `metric.manage`. Нет должности (руководитель) — `[]`; на этот случай есть `metricsList` |
| `metricsSummary` | GET `/metrics/summary` | `metric.manage` | | `{ fixedCount, manualCount, fixedWeightTotal, remaining, excess, status }`; `status` = `distributed` | `remaining` | `exceeded` | `not_required` (есть `manual` — 100% не требуется); только информативно: публикацию не блокирует (Q-K2 закрыт), экраны его не показывают |
| `metricsGet` | GET `/metrics/:id` | `metric.manage` | | |
| `metricsCreate` | POST `/metrics` | `metric.manage` | I | `{ title, description, jobTitleIds[] }` |
| `metricsUpdate` | PATCH `/metrics/:id` | `metric.manage` | V R | название, описание, назначение; смена назначения затрагивает оценки |
| `metricsDelete` | DELETE `/metrics/:id?version=&confirmReset=` | `metric.manage` | V R | архивирует (`archived_at`), 204; ответы назначенных сотрудников сбрасываются |
| `criteriaCreate` | POST `/metrics/:id/criteria` | `metric.manage` | I R | `fixed {weight}` или `manual {source}`; веса `manual` копируются из шкалы |
| `criteriaUpdate` | PATCH `/criteria/:id` | `metric.manage` | V R | смена `kind` — сброс всех ответов критерия |
| `criteriaDelete` | DELETE `/criteria/:id?version=&confirmReset=` | `metric.manage` | V R | архивирует; чужой критерий — тот же 404, что и несуществующий |
| `criteriaReorder` | POST `/metrics/:id/criteria/reorder` | `metric.manage` | V | `{ ids[], version }` — версия **метрики**, `ids` ровно её активные критерии (иначе 422); ответ — метрика; порядок не влияет на расчёт, сброса нет |

Все записи метрик: `period.locked`, если последний квартал опубликован и активного нет.

### periods

| Операция | Метод и путь | Доступ | | Примечание |
| --- | --- | --- | --- | --- |
| `periodsList` | GET `/periods` | `period.read` | | подразделение зрителя, новые первыми |
| `periodsGetMetricPlan` | GET `/periods/:id/metrics` | `period.create` | | состав плана квартала; опубликованный состав читается из снимка |
| `periodsUpdateMetricPlan` | PUT `/periods/:id/metrics` | `period.create` | V, R | `{ version, metricIds, confirmReset }`; только активный квартал; сброс затронутых ответов и статусов с подтверждением |
| `periodsSyncTeam` | POST `/periods/:id/team/sync` | `period.create` | | добавить новых участников в активный квартал |
| `periodsCurrent` | GET `/periods/current` | `period.read` | | активный, иначе последний опубликованный; 404 — «кварталов нет» |
| `periodsGet` | GET `/periods/:id` | `period.read` | | |
| `periodsCreate` | POST `/periods` | `period.create` | I | `{ year, quarter }`; нужен опубликованный предыдущий и нет активного; создаёт участников и пустые оценки |
| `periodsReadiness` | GET `/periods/:id/readiness` | `period.publish` | | `{ ready, reason?, action?, employeeId?, employeeName?, sum? }` без ошибки; для уже опубликованного — `{ ready: true }` |
| `periodsPublish` | POST `/periods/:id/publish` | `period.publish` | I V | тело `{ version }`; 200 и квартал (форма `Period`, с `publishedAt`); `409 period.not_ready`, `409 period.already_published`; необратимо |

### reviews

| Операция | Метод и путь | Доступ | | Примечание |
| --- | --- | --- | --- | --- |
| `reviewsList` | GET `/periods/:periodId/reviews` | `results.read.department` | | команда: статус, прогресс, процент по баллам руководителя |
| `reviewsMine` | GET `/periods/:periodId/reviews/me` | `review.self.write` | | своя оценка с назначенными метриками; 404 `review.not_found` — «не открыта» |
| `reviewsGet` | GET `/reviews/:id` | self | | доступ не по действию: сотрудник читает только свою (DTO без баллов, комментария и процента руководителя — INV-3), держатель `review.score` — оценки своего подразделения (полный DTO); чужая и несуществующая — один 404 |
| `reviewsSelfSave` | PATCH `/reviews/:id/self` | `review.self.write` | V | черновик, неполный допустим; `review.self_locked` |
| `reviewsSelfSubmit` | POST `/reviews/:id/self/submit` | `review.self.write` | V | `draft → submitted`; `review.self_incomplete` |
| `reviewsScoresSave` | PATCH `/reviews/:id/scores` | `review.score` | V | баллы, комментарий и **собственные позиции руководителя** (`positions[]`: полный набор, чего нет в списке — удаляется; нет поля — позиции не трогаются); статус не меняет; самооценку не ждёт. Позиция: `{ id, criterionId, title?, projectId?, weightId }`, вес копируется из справочника (422 `review.item_invalid`: `weight_unknown`, `project_unknown`, `duplicate_project`, `title_not_allowed`, `project_not_allowed`, `id_taken`, `fixed_shape`) |
| `reviewsMetricsSet` | PUT `/reviews/:id/metrics` | `review.score` | V | `{ version, metricIds, confirmReset }`: целиком набор метрик сотрудника из плана квартала (руководитель перетаскивает метрику в оценку). Только квартал с планом (`review.metrics_not_editable` для старого); убранная метрика удаляет свои ответы, любое изменение за пределами `draft` возвращает оценку в `draft` — с подтверждением (`review.metrics_reset_confirmation_required`, `meta.affected: { reviews, items }`); → `ManagerReview` |
| `reviewsFinish` | POST `/reviews/:id/finish` | `review.score` | V | `→ reviewed`; `review.scores_incomplete` |
| `reviewsReturn` | POST `/reviews/:id/return` | `review.return` | V | `{ reason }`; чистит баллы и комментарий руководителя, ответы остаются |

Все записи оценок: блокировка квартала → `period.locked` для опубликованного.

### publications (итоги)

| Операция | Метод и путь | Доступ | | Примечание |
| --- | --- | --- | --- | --- |
| `resultsMe` | GET `/periods/:periodId/results/me` | `results.read.own` | | до публикации — `{ published: false, reviewStatus }` без чужих данных; после — `{ published: true, total, formulaVersion, perMetric, items, selfComment, managerComment, publishedAt }` из снимка своей строки |
| `resultsTeam` | GET `/periods/:periodId/results` | `results.read.department` | | `{ periodId, status, formulaVersion, publishedAt, members: [{ reviewId, employeeId, displayName, jobTitle, status, percent }] }`; активный — живой расчёт (`percent` null, пока нечего считать), опубликованный — снимок |
| `resultsExport` | GET `/periods/:periodId/results.csv` | `results.export` | | `text/csv; charset=utf-8`, вложение `results-<год>-q<квартал>.csv`, `no-store`; UTF-8 BOM, CRLF, колонки `employee,job_title,status,percent` (`// DEFERRED: Q-K9`); ячейки с `= + - @`, табом или CR в начале получают префикс апостроф; вне codegen, клиент пишется вручную |

## 7. Исключения из INV-1

`departmentId` в запросе принимают только маршруты администратора: `departmentsList/Create/Update`, `usersCreate/Update` (поле тела; `usersUpdate` и `usersPasswordReset` адресуют пользователя по id в любом подразделении) и справочники (`jobTitlesList`, `projectsList`, `weightsList`) с `?departmentId=` **для `is_admin`**. У остальных зрителей параметр игнорируется. Содержимое подразделения (метрики, кварталы, оценки, итоги) администратору не открывается.
Так же, только для `is_admin` (у остальных игнорируется): `departmentId` в теле `teamMemberAdd`, `jobTitlesCreate`, `weightsCreate` и `projectsAttach`. У `jobTitlesUpdate/Delete` и `projectsDetach` параметра нет: id строки однозначен. Руководитель добавляет людей и должности только в своём подразделении.

## 8. Совместимость

REST — только добавление; удаление поля — после релиза, в котором web им не пользуется. Выкладка: миграция → `http` → `web`; реплики N и N−1 принимают запросы обоих web. Изменение контракта — api + web + эта страница **в одном PR**; `npm run codegen-api` без diff — гейт CI.
