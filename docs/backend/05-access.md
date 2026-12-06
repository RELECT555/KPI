# 05 — Доступ и вход

> Авторитетно. Собственная модель без внешних пакетов (как в Astra: `Astra/docs/backend/07-access.md`, ADR-0008), упрощённая до одного уровня: подразделение.
> Маршруты и действия — [04](04-contracts.md); инварианты — [01, §5](01-overview.md); роли в бизнес-смысле — [бизнес-логика, §2, §9](../product/01-business-logic.md).

## 1. Принципы

- Права проверяет **сервер**; клиентская фильтрация — удобство, а не защита.
- Use-case спрашивает `PermissionChecker.can(viewer, action)` и **никогда не сравнивает роль**. Ни в use-case, ни в роуте, ни в репозитории нет `role === 'manager'`.
- Два независимых вопроса: **можно ли действие** (`can`) и **видно ли строку** (подразделение, INV-1). Нужны оба; одно не заменяет другое.
- Недоступное и несуществующее неразличимы (`404`). `403` — только когда ресурс виден зрителю, а действия нет.
- Права вычисляются на каждый запрос из свежей строки пользователя; нигде не кэшируются дольше запроса.
- Выбранный клиентом `departmentId`/`employeeId` доступа не даёт.

## 2. Где что живёт

| Что | Где |
| --- | --- |
| Интерфейс `PermissionChecker`, `ActionDeclaration`, `Viewer` | `platform/extensions/`, `platform/auth/` — видны всем слоям |
| Реализация `PermissionChecker`, реестр, `role-actions.ts` | модуль `access` (deps: `users`) |
| Строка пользователя (роль, `is_admin`, подразделение, `session_epoch`) | модуль `users`, порт `ReadViewerAccount` |
| Фильтр подразделения | `platform/db/access-scope.ts` (§5) |

Интерфейс в `platform/`, а не в `access/ports/`, потому что граф не даёт `periods`, `metrics`, `reviews` ребра к `access`: composition root передаёт реализацию в `deps.checker`.
`Viewer = { id, departmentId | null, isAdmin }` — **роли в нём нет**: её читает только `access`.

## 3. Реестр действий

Действие — строка `сущность.глагол`, объявленная модулем-владельцем через `ActionDeclaration { key, name: {ru,en} }`. Из реестра генерируется `apps/api/access-manifest.json` (`npm run codegen-access`); тест замораживает файл — переименование видно в diff.
Действие объявляется, когда его **проверяет** use-case; тест ищет объявленные без проверки и наоборот. Неизвестное действие даёт отказ.

| Действие | Владелец | Что разрешает |
| --- | --- | --- |
| `directory.read` | directories | читать должности, проекты, шкалу |
| `period.read` | periods | читать кварталы подразделения |
| `directory.manage` | directories | править шкалу S/M/L; создавать, переименовывать и удалять должности; синхронизация проектов Azure DevOps, подключение и отключение проектов |
| `metric.manage` | metrics | метрики и критерии: чтение и запись |
| `period.create` | periods | создать квартал |
| `period.publish` | publications | проверка готовности и публикация |
| `review.self.write` | reviews | заполнять и отправлять **свою** самооценку |
| `review.score` | reviews | ставить баллы, завершать оценку |
| `review.return` | reviews | вернуть самооценку на доработку |
| `user.job_title.change` | users | сменить должность сотрудника |
| `results.read.own` | publications | свой результат |
| `results.read.department` | publications / reviews | команда и итоги подразделения; список пользователей подразделения |
| `results.export` | publications | выгрузка CSV |
| `user.manage` | users / departments | учётные записи и подразделения (админ) |
| `team.member.add` | users | список и синхронизация людей Azure DevOps; добавить члена команды (руководитель — сотрудника своего подразделения, администратор — в любое; роль `manager` ещё требует `user.manage`) |
| `team.member.remove` | users | удалить ожидающего члена команды (пароль не задан, ссылок нет) |
| `invite.manage` | invites | создать (повторное создание заменяет прежнее приглашение), отозвать приглашение, увидеть ссылку |

## 4. Матрица роль → действия

Отображение — константа `modules/access/domain/role-actions.ts` (D-K3). Перенос в таблицы — `// DEFERRED:`; интерфейс `PermissionChecker` при этом не меняется. Тест `role-actions.test.ts` разбирает эту таблицу и сверяет с константой по столбцам: расхождение роняет его. Действие, которое никто не объявил (его use-case ещё нет), в `accessMe` и `can` отсутствует, даже если строка есть здесь.

| Действие | employee | manager | `is_admin` |
| --- | :-: | :-: | :-: |
| `directory.read` | ✅ | ✅ | ✅ |
| `directory.manage` | — | ✅ | ✅ |
| `period.read` | ✅ | ✅ | — |
| `metric.manage` | — | ✅ | — |
| `period.create` | — | ✅ | — |
| `period.publish` | — | ✅ | — |
| `review.self.write` | ✅ | — | — |
| `review.score` | — | ✅ | — |
| `review.return` | — | ✅ | — |
| `user.job_title.change` | — | ✅ | — |
| `results.read.own` | ✅ | — | — |
| `results.read.department` | — | ✅ | — |
| `results.export` | — | ✅ | — |
| `user.manage` | — | — | ✅ |
| `team.member.add` | — | ✅ | ✅ |
| `team.member.remove` | — | ✅ | ✅ |
| `invite.manage` | — | ✅ | ✅ |

- Действия складываются: `is_admin` поверх роли добавляет `user.manage`, `directory.*`; роль не отнимается. «Руководитель · администратор» видит и рабочие разделы, и настройки.
- `is_admin` без подразделения (`department_id IS NULL`): подразделенческие действия отсутствуют, содержимое подразделений ему не открывается.
- `team.member.add`, `team.member.remove`, `invite.manage` и `directory.manage` у `is_admin` без подразделения работают с подразделением, которое он указывает (`departmentId`, [04, §7](04-contracts.md)); руководитель — только со своим, чужой `departmentId` игнорируется. Право на действие не заменяет фильтр подразделения (INV-1).
- Деактивированный пользователь не получает ничего: `auth.account_disabled`.
- **Матрица прав — тест.** Для каждого `operationId` каталога [04, §6](04-contracts.md) × {сотрудник, руководитель, руководитель чужого подразделения, администратор вне подразделения, аноним} ожидаемый код (`200/403/404/401`) генерируется из каталога; маршрут без строки роняет тест. Каталог — источник, тест его не дублирует.
- Правило «не шире своих» из Astra здесь не нужно: ролей как данных и делегирования прав нет. Если роли станут данными (D-K3), вернуть правило: выдавать можно только подмножество собственных действий.

## 5. Изоляция подразделения (INV-1)

`AccessScope` Astra (подзапрос «видимые пространства») вырождается: видимость — одно подразделение зрителя, и `department_id` лежит в каждой корневой строке.

- Каждый метод репозитория для зрителя принимает `departmentId` **первым обязательным параметром** и подставляет в `WHERE`: `findInDepartment(departmentId, id)`, `listInDepartment(departmentId, …)`. Метода «найти по id без подразделения» для пользовательских чтений нет.
- Помощник `departmentFilter(column, viewer): SQL` в `platform/db/access-scope.ts`: `eq(column, viewer.departmentId)` или `sql\`false\`` при `departmentId = null`. Только в адаптерах; SQL не попадает в `application`.
- Таблицы без `department_id` (`criteria`, `review_items`, `period_participants`, `metric_job_titles`) фильтруются через родителя **в том же запросе** (`JOIN`), не вторым запросом.
- Сотрудник дополнительно ограничен строкой `employee_id = viewer.id` в запросах оценок и итогов.
- `reviews.department_id`, `publication_snapshots.department_id` — копия без FK (ребра нет); значение пишет создающий use-case из квартала, оно неизменно.
- Исключения только перечисленные в [04, §7](04-contracts.md): администраторские маршруты и справочники с явным `departmentId`.
- Тест на реальном SQL: два подразделения, зритель из первого запрашивает по id объект второго → `404`, тело побайтово равно ответу на несуществующий id.

## 6. Видимость баллов (INV-3)

Сотрудник не получает баллы руководителя до публикации **на уровне порта чтения**, а не интерфейса.

- Модуль `reviews` публикует два чтения: `ReadReviewAsManager` (все поля) и `ReadReviewAsEmployee`. Второй возвращает DTO **без** `managerScore`, `managerComment`, `total`, `perMetric`; репозиторный запрос выбирает только разрешённые колонки (`select` без `manager_score`).
- Выбор чтения делает use-case по тому, чья это оценка и опубликован ли квартал, а не роут.
- После публикации сотрудник читает **свою строку** `publication_snapshots` (`employee_id = viewer.id`): процент, разбивка, комментарий руководителя. Чужих строк в запросе нет.
- До публикации `resultsMe` отдаёт `{ published: false, reviewStatus }`, статус допустим (он виден и в списке).
- `reviewsList` (команда) и `resultsTeam` доступны только с `results.read.department`; процент в них считается `@kpi/scoring` по баллам руководителя (INV-4).
- Тест: под сотрудником `reviewsGet` и `resultsMe` до публикации не содержат ключей `managerScore`, `managerComment`, `total`, а JSON не включает эти значения вообще (поиск по тексту ответа).

## 7. Вход (аутентификация)

Модуль `access`/`users` отвечает на «что можно», `platform/auth` — на «кто это».

```
AuthIdentityPort            разрешить проверенную личность → существующий Viewer (или отказ)
IdentityProvider            local (сейчас) · entra (`// DEFERRED:`)
VerifiedIdentity            { provider, externalId?, email }
SessionTokens (jose)        issue/verify JWT { sub, epoch }, ttl AUTH_SESSION_TTL_SECONDS
authenticate (onRequest)    токен → user → сверка epoch/деактивации → req.viewer; иначе 401
```

- **`local`**: email + пароль. Пароль хэшируется в `platform/auth/password.ts` (как в Astra), `password_hash` только у `auth_provider='local'`. Одна причина отказа для неверного email и неверного пароля (`auth.invalid_credentials`), одинаковое время ответа. Лимиты входа в `rate_limit_buckets`: `AUTH_LOGIN_MAX_PER_EMAIL`, `AUTH_LOGIN_MAX_PER_IP`, окно `AUTH_LOGIN_WINDOW_SECONDS`.
- **Сессия**: собственный JWT (HS256, `AUTH_JWT_SECRET` ≥ 32 символов, обязателен в production; в dev — фиксированное значение, общее для реплик). На **каждый** запрос сверяются `session_epoch` и `deactivated_at`: выход везде (`authLogout?all=true`) и деактивация действуют сразу. Токен — в `localStorage` (`kpi_token`), поэтому в web запрещены `dangerouslySetInnerHTML` и подразумевается строгий CSP.
- **`entra`** (Microsoft OIDC, `// DEFERRED:`): адаптер `IdentityProvider` без изменения use-case. Микрософт-аккаунт **сопоставляется с уже существующим** пользователем по email/`external_id`; **не создаёт** сотрудника и не назначает роль. Нет сопоставления → `403 access.not_granted` (клиент: «Нет доступа к рабочему пространству»). Когда `entra` включён, пароли `local` выключаются конфигурацией.
- **Создание пользователей** — действие `user.manage`: `usersCreate` с ролью, подразделением, должностью; для `local` отдаёт **одноразовый пароль один раз** (в БД только хэш, в логах нет). Саморегистрации нет. Второй путь — «добавить из Azure DevOps»: `teamMemberAdd` (`team.member.add`) создаёт пользователя **без пароля** (ожидающего), затем `invitesCreate` (`invite.manage`) выпускает ссылку; `usersCreate` остаётся запасным путём, когда Azure не настроен.
- **Приглашение**: токен 32 случайных байта, в базе `sha256` и копия, запечатанная AES-256-GCM (`secret-box`, ключ из `AUTH_JWT_SECRET`); ссылка `/invite#<токен>`, срок 7 дней; неизвестный, истёкший, использованный и отозванный токен неразличимы (`invite.invalid`). Принятие — одна транзакция под блокировкой строки приглашения: пароль в `users.password_hash`, затем сессия; права пригласившего проверяются **при принятии**. Публичные `invitesCheck`/`invitesAccept` ограничены по адресу (`platform/rate-limit`).
- **Первый администратор**: `npm run invite-admin -- --email <email> --name <имя>` (скрипт `src/db/invite-admin.ts`, только на сервере). Создаёт администратора вне подразделения **без пароля** и приглашение с `created_by = null` (`grants_admin`); ссылка `/invite#<токен>` печатается **один раз**, `token_sealed` для него не хранится. Команда **идемпотентна**: если пользователь с этим e-mail уже есть и пароля у него нет — отзывает его прежние приглашения и печатает новую ссылку (так восстанавливают потерянную или просроченную); если пароль уже задан — отказывает (для этого есть `usersPasswordReset`). Имя команды унаследовано от Astra. В dev вместо него — `npm run seed-dev`.
- Эмуляция ролей, вход списком аккаунтов — только dev (`DEV_LOGIN`), в production код не собирается и конфиг не принимает переменную.

## 8. Защита от повышения прав

- Менять `role`, `is_admin`, `department_id` может только `user.manage`; руководитель не может сделать себя или другого администратором.
- Последнего активного администратора и единственного руководителя подразделения нельзя деактивировать/понизить без замены: `user.last_admin`, `user.manager_exists` (проверка под блокировкой строк).
- Смена должности — `user.job_title.change`, только в своём подразделении и только сотруднику (`user.not_employee`).
- Каждое изменение доступа и учётных записей пишется в `record_changes` (INV-7); пароли и токены в `delta` не попадают.
