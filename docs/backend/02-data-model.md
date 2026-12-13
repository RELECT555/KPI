# 02 — Модель данных

> Авторитетно. Код и документ расходятся — исправить одно из двух в том же PR.
> Выведено из [бизнес-логики](../product/01-business-logic.md). Владельцы таблиц — [01, §4](01-overview.md). Образец — `Astra/docs/backend/02-data-model.md`.

## 1. Соглашения

| Правило | Деталь |
| --- | --- |
| Ключ | `id uuid` PK, `defaultRandom()`; в коде — branded id |
| Время | `created_at`, `updated_at` — `timestamptz not null default now()`; в таблицах ниже опущены |
| Версия | `version int not null default 1` у каждой изменяемой строки (INV-5) |
| Мягкое удаление | `archived_at timestamptz` там, где строка нужна истории (метрики, пользователи — `deactivated_at`) |
| Деньги/баллы | `numeric`; драйвер возвращает строку — `toDomain` делает `Number()`; в `@kpi/scoring` только числа |
| Балл | `numeric(5,2)` + `CHECK (x IS NULL OR x BETWEEN 0 AND 100)`; **0 — заполненное значение**, NULL — не заполнено |
| Перечисления | `text` + `CHECK (… IN (…))`, не `pg_enum`: расширение — обычная миграция |
| Порядок | `position int` внутри родителя; перенумеровывается целиком под блокировкой родителя (списков > 100 нет) |
| Подразделение | `department_id` есть в каждой корневой строке; на нём держится INV-1 |

**Внешние ключи.**
- `ON DELETE restrict` по умолчанию; `cascade` — только чистым детям (`criteria`, `metric_job_titles`, `review_items`, `period_participants`); `set null` — для «кто добавил».
- FK ставится **только вдоль ребра графа** ([модульность](../architecture/03-modularity.md)). Нет ребра — столбец `uuid` без FK, согласованность держит use-case и тест. Такие столбцы помечены «без FK» ниже.
- Таблица, чей `tables.ts` не реэкспортирован в `platform/db/schema.ts`, не попадёт в миграцию — без ошибки ([03, §5](03-file-structure.md)).

## 2. Подразделения и справочники

### `departments` (`departments`)
`name text not null` (unique lower), `version`. Руководитель — не колонка, а пользователь с `role='manager'` (§3).

### `job_titles` (`directories`)
`department_id → departments restrict`, `name text not null`, `version`. Unique `(department_id, lower(name))`. Стартовый набор — Разработчик, Аналитик, Дизайнер: его создаёт `DepartmentCreatedListener` вместе с подразделением, в той же транзакции. Создание, переименование и удаление — руководитель (своё подразделение) и администратор, право `directory.manage` (`jobTitlesCreate/Update/Delete`, [D-K13](../decisions.md)); переименование баллов не сбрасывает; удаление запрещено, пока должность назначена сотруднику или метрике (409 `job_title.in_use`).

### `projects` (`directories`)
`department_id → departments restrict`, `name`, `color text`, `external_id text?` (Azure DevOps), `version`. Unique `(department_id, external_id)` where `external_id is not null`. Содержимое справочника — выбор руководителя или администратора из кэша `azure_projects` (`projectsAttach`): строка создаётся с `external_id` = `azure_projects.external_id`, `color` — детерминированно из палитры по `external_id`; снять проект — `projectsDetach` (409 `project.in_use`, если проект используется в критериях). Из UI только чтение, кроме этих двух действий; запись вручную — сид.

### `azure_projects` (`directories`)
Кэш проектов организации Azure DevOps, не привязан к подразделению. `external_id text not null` (**unique**), `name text not null`, `url text`, `is_active bool not null default true`, `synced_at timestamptz not null`. Наполняется `azureProjectsSync` (вызов Azure вне транзакции, затем upsert); отсутствующие в ответе получают `is_active = false`, строки не удаляются. `projects.external_id` — **значение**, а не ссылка: FK нет, связь держит use-case `projectsAttach`.

### `weights` (`directories`)
`department_id → departments restrict`, `name text not null` (1–50 символов), `percent numeric(5,2) not null` (1–100), `version`, `created_at`, `updated_at`. Unique `(department_id, lower(name))`. Справочник весов ([бизнес-логика §4.3](../product/01-business-logic.md), [D-K19](../decisions.md)): произвольный список «название — %», записей сколько нужно; нет правила S < M < L. По умолчанию подразделению выдаются S 10, M 15, L 20 (`DepartmentCreatedListener`, в той же транзакции). Правка записи действует на **новые** позиции: позиция хранит копию процента. Удаление запрещено, пока запись держит хотя бы одна позиция (`review_items.weight_id`, 409 `weight.in_use`). Запись недоступна при опубликованном квартале.

**Устаревшее:** `weight_scales` (`department_id` unique, `s`, `m`, `l`, `version`) больше никто не читает; таблица остаётся до фазы удаления контракта (миграция N работает с кодом N−1).

## 3. Пользователи

### `users` (`users`)
| Колонка | Тип | Правило |
| --- | --- | --- |
| `email` | text | unique по `lower(email)` |
| `display_name` | text | |
| `role` | text | `employee` \| `manager` |
| `is_admin` | boolean default false | право поверх роли ([05](05-access.md)) |
| `department_id` | uuid? → departments restrict | `NULL` только у администратора вне подразделения |
| `job_title_id` | uuid? → job_titles restrict | обязателен у `employee` |
| `auth_provider` | text default `local` | `local` \| `entra` (`// DEFERRED:`) |
| `external_id` | text? | unique `(auth_provider, external_id)` where not null |
| `password_hash` | text? | только `local`; NULL у **ожидающего** — добавлен из Azure, пароль ещё не задан (войти нельзя до подключения Entra, [D-K16](../decisions.md)) |
| `azure_person_id` | uuid? → azure_people restrict | человек Azure, из которого создан пользователь; unique where not null |
| `session_epoch` | int default 0 | выход везде и деактивация |
| `deactivated_at` | timestamptz? | |
| `version` | int | |

CHECK (одной формулой `users_shape_check`, одна из трёх форм): `role='employee'` ⇒ `department_id` и `job_title_id` not null; `role='manager'` ⇒ `department_id` not null, `job_title_id` null; `department_id IS NULL` ⇒ `is_admin` и `job_title_id IS NULL`. Администратор вне подразделения формально хранит `role='employee'` (колонка NOT NULL), но подразделенческих действий не получает ([05, §4](05-access.md)).
Частичный unique: `(department_id)` where `role='manager' AND deactivated_at IS NULL` — **один руководитель на подразделение**.
Последний активный администратор защищён: use-case под блокировкой (`user.last_admin`).
Руководитель в состав кварталов не входит и не оценивается.
**Ожидающий** — пользователь с `password_hash IS NULL`: статус выводится, отдельной колонки нет. В подразделении, кварталах и оценках он считается обычным сотрудником или руководителем. Физически удаляется `teamMemberRemove` только пока пароль не задан и ссылок нет (`team_member.in_use` иначе).

### `azure_people` (`users`)
Кэш людей Azure DevOps, не привязан к подразделению. `external_id text not null` (descriptor, **unique**), `name text not null`, `email text not null`, `is_active bool not null default true`, `synced_at timestamptz not null`, картинка: `avatar bytea?`, `avatar_type text?` (`image/png|jpeg|gif|webp`, тип определяется по байтам, до 100 КБ, svg не принимается), `avatar_fetched_at timestamptz?` (задана при пустой `avatar` = «спросили, картинки нет»: до устаревания в 7 суток не спрашиваем снова). Картинку Azure отдаёт только по токену, а токен не хранится ([D-K13](../decisions.md)), поэтому её забирает сам синк и держит у себя. Владелец — `users`, а не `directories`: ребро `users → directories` уже есть, обратное дало бы цикл, а запрос «кого ещё нет среди пользователей» должен быть одним SQL. Наполняется `azurePeopleSync` (вызов Azure вне транзакции, затем upsert); пустой или полностью отфильтрованный ответ не меняет кэш; отсутствующие в ответе получают `is_active = false`, пользователей KPI это не деактивирует. Человек, чей `id` уже есть в `users.azure_person_id` или чей e-mail (без учёта регистра) совпадает с e-mail любого пользователя, из `azurePeopleList` скрыт и неотличим от отсутствующего (INV-1).

## 4. Метрики и критерии

### `metrics` (`metrics`)
`department_id → departments restrict`, `title text` (≤100), `description text default ''` (≤1000), `version`, `archived_at?`. `DELETE /metrics/:id` и `DELETE /criteria/:id` **архивируют** строку; архивные не видны ни в списках, ни в сводке, а архивная метрика освобождает свои должности (`job_title.in_use` снимается). `version` метрики охраняет и порядок критериев (`criteriaReorder`).

### `metric_job_titles` (`metrics`)
PK `(metric_id → metrics cascade, job_title_id → job_titles restrict)`. **Нет строк = вся команда.**

### `criteria` (`metrics`)
| Колонка | Тип | Правило |
| --- | --- | --- |
| `metric_id` | uuid → metrics cascade | |
| `kind` | text | `fixed` \| `manual` |
| `title`, `description` | text | название обязательно |
| `position` | int | порядок внутри метрики |
| `weight` | numeric(6,3)? | **fixed**: вес, % (1–100) |
| `source` | text? | **manual**: `free` (свободный текст) \| `projects` (из справочника) |
| `weight_s`, `weight_m`, `weight_l` | numeric(5,2)? | **устарело**: копия шкалы S/M/L у старых manual-критериев, больше не пишется и не читается; уйдёт на фазе удаления контракта |
| `project_id` | uuid? → projects restrict | **fixed**: необязательная привязка (справочная) |
| `version` | int | |
| `archived_at` | timestamptz? | мягкое удаление: ответы опубликованных кварталов (`review_items`) ссылаются на строку, поэтому критерий не удаляется физически |

CHECK:
- `char_length(title) BETWEEN 1 AND 100` (так же у `metrics`);
- `kind='fixed'` ⇒ `weight BETWEEN 1 AND 100`, `source`, `weight_*` — NULL;
- `kind='manual'` ⇒ `source IS NOT NULL`, `weight` и `project_id` — NULL; `weight_s/m/l` либо все NULL (новые), либо все заданы и `1 <= s < m < l <= 100` (старые строки).

Ручной критерий метрики — контейнер, в который кладут позиции; его `source` и есть **тип критериев метрики** («Текст» / «Список», D-K19). Вес у позиции, а не у критерия: запись справочника `weights` и копия процента лежат в `review_items`. Смена `source` или `kind` — одна транзакция «удалить `review_items` критерия → сменить поля» с подтверждением сброса (INV-8).
Суммы весов `fixed` не проверяются ни при записи, ни при публикации (Q-K2 закрыт 2026-12-07): `weight` у старых заданных критериев это процент, который выбрал руководитель, а формула веса не нормирует (Σ(вес × балл) / 100, решение 2026-12-07). Ограничение `weight BETWEEN 1 AND 100` остаётся защитой данных; старые строки с произвольным процентом допустимы.

## 5. Кварталы

### `periods` (`periods`)
`department_id → departments restrict`, `year int`, `quarter int` (1–4), `title text`, `starts_on date`, `ends_on date`, `deadline_on date`, `status text` (`active` \| `published`), `published_at?`, `published_by? → users set null`, `version`.
- unique `(department_id, year, quarter)`;
- частичный unique `(department_id)` where `status='active'` — **не более одного активного**;
- CHECK `starts_on <= ends_on`, `status='published'` ⇒ `published_at IS NOT NULL`.
Название, даты и срок считает сервер из `(year, quarter)`: название `Q<n> <год>`, даты — границы календарного квартала, срок — конец квартала + 14 дней (ориентир, Q-K5); год 2000–2100. Создать можно, только если нет `active` (use-case + индекс); гонка двух созданий разрешается индексами (`period.active_exists` / `period.exists`).

План старого квартала обозначается `legacy_metric_plan=true` и использует весь каталог подразделения. Новый код создаёт квартал с `legacy_metric_plan=false`; по умолчанию в базе остаётся `true` для совместимости со старой версией приложения при развёртывании.

### `period_metrics` (`periods`)

PK `(period_id → periods cascade, metric_id uuid)`. На метрику нет FK из-за графа модулей; сервер проверяет принадлежность каждой метрики каталогу подразделения. Пустая таблица означает пустой план при `legacy_metric_plan=false`. Публикация сохраняет состав в снимке.

### `period_participants` (`periods`)
PK `(period_id → periods cascade, employee_id → users restrict)`, `job_title_id uuid` (**без FK**: ребра `periods → directories` нет), `added_at`.
Состав фиксируется при создании квартала: текущие сотрудники подразделения. `job_title_id` — должность в квартале; назначение метрик идёт по ней и обновляется при смене должности ([01, §4](01-overview.md)).

## 6. Оценки

### `reviews` (`reviews`)
| Колонка | Тип | Правило |
| --- | --- | --- |
| `period_id` | uuid → periods restrict | |
| `employee_id` | uuid → users restrict | |
| `department_id` | uuid | **без FK** (ребра `reviews → departments` нет), копия из квартала; фильтр INV-1 |
| `status` | text | `draft` \| `submitted` \| `reviewed` |
| `self_comment`, `manager_comment` | text default '' | |
| `return_comment` | text? | причина возврата; чистится при следующей отправке |
| `submitted_at`, `reviewed_at` | timestamptz? | |
| `version` | int | |

Unique `(period_id, employee_id)` — **одна оценка на сотрудника в квартале**. Создаётся при создании квартала (`PeriodParticipantListener`), статус `draft`.
CHECK: `status='draft'` ⇒ `reviewed_at IS NULL`; `status='reviewed'` ⇒ `submitted_at` и `reviewed_at` not null **кроме** случая «критерии только `fixed`, самооценки не было» — тогда `submitted_at` может быть NULL.
Итоговый процент **не хранится** в живых строках: считается `@kpi/scoring` при чтении; фиксируется в снимке.

### `review_metrics` (`reviews`)
Метрики, которые руководитель выбрал **для этого сотрудника в этом квартале**.
| Колонка | Тип | Правило |
| --- | --- | --- |
| `review_id` | uuid → reviews cascade | |
| `metric_id` | uuid → metrics cascade | удалённая метрика уносит свои строки |

PK `(review_id, metric_id)`. Строки действуют только в квартале с планом метрик (`periods.legacy_metric_plan = false`): сотрудник отвечает на `план квартала ∩ review_metrics`. В старом квартале набор по-прежнему выводится из должности, строки игнорируются. Метрика в строке обязана входить в план квартала; убрали её из плана — строки уходят вместе с ответами (INV-8). Новый квартал начинается с пустым набором: руководитель перетаскивает метрики. Первая правка плана старого квартала раздаёт каждому то, что давала должность. Миграция 0013 переносит так же уже существующие кварталы с планом.

### `review_items` (`reviews`)
Единая таблица ответов и баллов.
| Колонка | Тип | Правило |
| --- | --- | --- |
| `review_id` | uuid → reviews cascade | |
| `criterion_id` | uuid → criteria restrict | |
| `criterion_kind` | text | `fixed` \| `manual`, копия `criteria.kind` (для индексов и CHECK) |
| `position` | int | порядок позиций ручного критерия |
| `title` | text? | manual/`free`: название работы |
| `project_id` | uuid? → projects restrict | manual/`projects`: проект |
| `weight_id` | uuid? → weights restrict | manual: запись справочника весов, которую взяла позиция |
| `weight` | numeric(5,2)? | manual: **копия** процента записи на момент выбора (1–100); правка справочника её не трогает |
| `added_by` | text | `employee` \| `manager`: кто добавил позицию (по умолчанию `employee`) |
| `size` | text? | **устарело** (`S` \| `M` \| `L`), больше не пишется |
| `self_score` | numeric(5,2)? | 0–100 |
| `manager_score` | numeric(5,2)? | 0–100; **не отдаётся сотруднику до публикации** (INV-3) |

- `fixed` ⇒ **одна строка** на `(review_id, criterion_id)`: `title`, `project_id`, `weight_id`, `weight` — NULL. Частичный unique `(review_id, criterion_id)` where `criterion_kind='fixed'`.
- `manual` ⇒ **строка на позицию** (её автор в `added_by`); `weight_id` обязателен для заполненной позиции; unique `(review_id, criterion_id, project_id)` where `project_id IS NOT NULL` (проект без повторов, **между обоими авторами**). Сотрудник заменяет и удаляет только строки `employee`, руководитель — только `manager`.
- Позиция считается в расчёте, только если есть название (`free`) или проект (`projects`) **и** вес; иначе вес 0 (правило `@kpi/scoring`). Тот же `weight_id` при пересохранении оставляет копию процента, другой берёт текущий процент справочника.
- `id` позиции — постоянный UUID, генерирует клиент; переживает сохранения.
- Строка `fixed` создаётся лениво (первой записью ответа или балла); до этого её `id` — детерминированный `fixedItemId(review_id, criterion_id)` (sha256 в форме UUID v5), поэтому руководитель оценивает такую позицию по `id` без строки. Сервер выводит этот `id` сам: присланный клиентом для `fixed` игнорируется.
- Вес `fixed`-позиции берётся из критерия (`weight`), вес `manual`-позиции — это её `weight` (копия). В снимок кладётся уже вычисленный.
- Баллы руководителя по `manual` ставятся **на позицию** любого автора (`manager_score` той же строки).

## 7. Публикация

### `publication_snapshots` (`publications`)
`period_id → periods restrict`, `employee_id? → users restrict`, `department_id uuid` (**без FK**), `formula_version text`, `payload jsonb not null`, `created_by? uuid` (без FK), `created_at`.
- `employee_id IS NULL` — **строка квартала**; иначе — **строка сотрудника**. Unique `(period_id, employee_id)` **NULLS NOT DISTINCT** (PostgreSQL 15+).
- Таблица только дополняется: триггер (`publication_snapshots_append_only`, функция `publication_snapshots_reject_mutation`) отклоняет `UPDATE` и `DELETE` (INV-2). SQL триггера дописан в миграцию `0006` руками — `drizzle-kit` триггеров не знает.
- Все строки квартала пишутся в той же транзакции, что и `periods.status='published'`. `created_at` ставит приложение (часы use-case), не БД.

Ключи `payload` — camelCase; `payload` читается обратно строгой схемой (`snapshot-payload.ts`): лишний ключ — ошибка чтения, а не тихая копия.
`payload` строки квартала: `{ period: {title, startsOn, endsOn, publishedAt}, participants: [{id, name, jobTitle}], metrics: [{id, title, jobTitleIds, criteria: [{id, kind, title, weight?, weights?, source}]}] }` (`weights` встречается только в старых снимках). Справочник весов в снимок **не** кладётся: у каждой позиции своя копия процента, для воспроизведения результата справочник не нужен.
`payload` строки сотрудника: `{ reviewId, employee: {id, name, jobTitle}, items: [{criterionId, metricId, criterionTitle, kind, title?, projectName?, size?, weight, selfScore, managerScore}], selfComment, managerComment, total, perMetric: [{metricId, title, score, weightPercent, contribution}] }`, где `total` — процент премии (одна цифра после запятой, считает `@kpi/scoring`). В `items` попадают только позиции, участвующие в формуле: незавершённая ручная позиция в снимок не идёт. `formula_version` — `weighted-v2` (`FORMULA_VERSION` из `@kpi/scoring`).
Последующая смена должностей, метрик, проектов снимок не меняет. Сотрудник читает только **свою** строку: фильтр `employee_id = viewer.id` в SQL.

## 8. Аудит и платформа

### `record_changes` (`activity`, ядро)
`department_id uuid?` (без FK), `record_type text` (`metric`, `criterion`, `period`, `review`, `user`, `weight`, …), `record_id uuid`, `record_version int?`, `actor_id uuid` (без FK), `origin text` (`user` \| `system` \| `reset`), `kind text` (`created` \| `updated` \| `deleted` \| `submitted` \| `reviewed` \| `returned` \| `published` \| …), `delta jsonb` (`{поле: [было, стало]}`), `created_at`.
Только дополняется (триггер, как в `publication_snapshots`). Индекс `(record_type, record_id, created_at)`, `(department_id, created_at)`. Содержимое комментариев и пароли в `delta` не пишутся.

### `idempotency_keys` (platform)
PK `(user_id, operation, key)`, `request_hash text`, `result jsonb?` (ссылка на результат, не его рендер), `expires_at` (24 ч). Очистка просроченных — при `claim` того же пользователя (`// DEFERRED:` общее задание).

### `rate_limit_buckets` (platform)
PK `(key, window_start)`, `count int`. Используется входом (`auth.rate_limited`); счётчики в Postgres, не в памяти (INV-9).

## 9. Диаграмма связей

```
departments ─┬─ job_titles ─────────────┐
             ├─ projects                │
             ├─ weights (1:N)           │
             ├─ users ──────────────────┤
             ├─ metrics ─┬ metric_job_titles
             │           └ criteria ────┐
             └─ periods ─┬ period_participants
                         ├ reviews ── review_items ─→ criteria
                         └ publication_snapshots
record_changes, idempotency_keys, rate_limit_buckets — без FK
azure_people ──→ users (users.azure_person_id)
azure_projects — без FK: projects.external_id совпадает по значению
```

## 10. Миграции

- Схема в TypeScript — единственный источник истины. `drizzle-kit generate` создаёт миграцию **из** схемы; `pull`/интроспекцию не запускать.
- `drizzle.config.ts`: `schema: ./src/platform/db/schema.ts` (барель), `out: ./src/db/migrations`, `dialect: 'postgresql'`; `.env` читается через `process.loadEnvFile`, не перекрывая заданное окружение.
- Применение — отдельный шаг (`npm run migrate`), не при старте сервера. `npm run makemigration` — генерация. `_journal.json` руками не править; перед `generate` — rebase на `main`: иначе миграция будет пропущена навсегда с отчётом об успехе. `npm run check-journal` — в `npm run check`.
- **Миграция N работает с кодом N−1** (выкладка без остановки: сначала миграция, потом реплики). Expand/contract:

| Изменение | Шаги |
| --- | --- |
| Добавить колонку | nullable или с default → код → при нужде `NOT NULL` через `CHECK … NOT VALID` + `VALIDATE` |
| Переименовать / сменить тип | новая колонка → пишем в обе → перенос пачками → читаем новую → удаляем старую **следующим** релизом |
| Удалить | убрать использование → через релиз удалить |
| Индекс | `CREATE INDEX CONCURRENTLY` отдельной миграцией вне транзакции |
| Триггеры, частичные индексы с `NULLS NOT DISTINCT` | SQL дописан руками в сгенерированную миграцию, с комментарием «hand-written» |

- В миграции `SET lock_timeout = '3s'`. Обратных миграций нет; откат — восстановление из резервной копии или компенсирующая миграция вперёд.
- Справочники нового подразделения (три должности, шкала 10/15/20) — не миграция данных: подразделения создаются во время работы, поэтому их выдаёт `DepartmentCreatedListener` (`directories`) в транзакции `departmentsCreate`; `seed-dev` вызывает ту же функцию. Триггер append-only для `record_changes` — рукописная миграция `0002_record_changes_append_only`.

## 11. Сиды для разработки

`npm run seed-dev` (только `NODE_ENV != production`, идемпотентно): подразделение «Демо», руководитель, три сотрудника (Разработчик, Аналитик, Дизайнер), администратор вне подразделения, две метрики (одна с `fixed`-критериями Σ=100, одна с `manual` `free`), проекты, активный квартал с пустыми оценками. Метрики и квартал сид получит вместе с модулями фаз 3 и 5. Пароль — dev-константа внутри самого `seed-dev.ts` (в `.env.example` пароли не живут). Сейчас сид создаёт ровно две учётные записи для входа: `manager@kpi.local` (руководитель **и** администратор: `is_admin`) и `employee@kpi.local` (сотрудник, «Разработчик»); повторный запуск сбрасывает их пароль и флаг администратора. Первого администратора production пока нечем создать ([Q-K16](../open-questions.md)); сид в production не запускается.
