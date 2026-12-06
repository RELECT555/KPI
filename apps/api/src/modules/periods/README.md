# periods

Кварталы подразделения: создание, состав участников, блокировка опубликованного (INV-2).

- **Таблицы:** `periods`, `period_participants`. deps: `departments`, `users`.
- **Порты:** `ReadPeriods` (`find`, `current`, `participants`), `PeriodGate` (= `DepartmentLockGuard`: настройки подразделения закрыты, если активного квартала нет, а опубликованный есть), `PeriodWrites` (`lockForWriteInTx` — запись внутрь квартала, `markPublishedInTx` — шаг «статус» публикации). `PeriodDto.publishedAt` — момент публикации (`null` у активного).
- **Действия:** `period.read` (ключ опубликован в `ports/`, его проверяет и `metrics`), `period.create`. `period.publish` объявляет `publications`.
- **Маршруты:** `periodsList`, `periodsCurrent`, `periodsGet`, `periodsCreate` (I). `periodsReadiness` и `periodsPublish` — `publications`.
- **Точки расширения:** реализует `DepartmentLockGuard` (его вызывает `directories`), `CurrentPeriodReader` и `JobTitleChangeListener` (их вызывает `users`: участник активного квартала следует за должностью; без активного квартала ничего не трогается, Q-K15); вызывает `PeriodParticipantListener` (реализует `reviews`, фаза 6).
- **Правила:** название `Q<n> <год>`, даты и срок считает сервер (срок = конец квартала + 14 дней, ориентир — Q-K5); один активный на подразделение — индекс и проверка (`period.active_exists`); состав = текущие сотрудники (роль `employee`, не деактивированные), фиксируется при создании.
- **Ошибки:** `period.{not_found,locked,active_exists,exists,invalid,already_published,version_conflict}`; `not_ready` — `publications`.
