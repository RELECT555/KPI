# План реализации

> Авторитетно для порядка работ. Чекбоксы отстают от кода: верь дереву и `git log`. Фаза закрыта, когда
> выполнено её «Готово» **и** `npm run check` зелёный **и** документы обновлены в тех же PR. Пока
> [Q-K1](open-questions.md) не подтверждён, фазы 3, 5, 6 идут по умолчанию из вопроса.

## 0. Как делится работа между агентами

Один агент — один пакет работ — одна папка. Два пишущих агента не трогают одни и те же файлы.

| Пакет | Папка владельца | Зависит от | Параллельно с |
| --- | --- | --- | --- |
| A. Каркас репозитория | корень, `scripts/`, `apps/api` (конфиги), `apps/web` (конфиги) | — | B, C |
| B. Перенос компонентов и чистка Astra | `apps/web/src/shared/{ui,lib}`, `App.css` | — | A, C |
| C. `@kpi/scoring` | `packages/scoring` | бизнес-логика §5 | A, B |
| D. Платформа api | `apps/api/src/platform`, `shared` | A | E |
| E. Модули `departments`, `directories`, `users`, `access`, `activity` | `apps/api/src/modules/*` | D | web-оболочка |
| F. Модуль `periods` | `modules/periods` | E | web-оболочка |
| G. Модуль `metrics` | `modules/metrics` | F, [Q-K1] | web `/metrics` |
| H. Модуль `reviews` | `modules/reviews` | G, C | web `/self-assessment`, `/team/:id` |
| I. Модуль `publications` | `modules/publications` | H | web `/result` |
| J. Оболочка web | `apps/web/src/{app,pages/login,widgets/app-shell,entities/permission,entities/account}` | A, B, контракт маршрутов | E–I |
| K. Страницы web | `apps/web/src/{pages,widgets,features,entities}/<slice>` | J + codegen нужного модуля | по одной странице на агента |
| L. Администрирование команды | `apps/api/src/modules/invites`, `platform/azure`, `db/invite-admin.ts`; в `users` и `directories` — только файлы Azure/команды/должностей (согласует владелец E); web: срезы `invite`, `team-admin` и вставки в `directories-admin` | A, D, база E (`users`, `access`, `directories`, `activity`) | F–I; web — после J |

Контракт между api и web — OpenAPI. Агент web не ждёт реализации: ему достаточно маршрута в
[каталоге](backend/04-contracts.md) и сгенерированного клиента; пока api нет, экран тестируется с подделкой `fetch`.
Изменение контракта — api + web + docs **в одном PR**.

## Фаза 0. Каркас

- [ ] Корень: `package.json`, `tsconfig.base.json`, `.prettierrc`, `.gitignore`, `scripts/dev.mjs`, `scripts/check-versions.mjs`, `scripts/check-docs.mjs` — по [04-scaffold](architecture/04-scaffold.md)
- [ ] `apps/api`: `package.json`, `tsconfig.json`, `drizzle.config.ts`, `.env.example`, `eslint.config.js`, `eslint/` с графом и **фикстурами нарушений**, тест границ
- [ ] `apps/web`: `package.json`, `tsconfig.json`, `rsbuild.config.ts`, `rslint.config.ts`, `rstest.config.ts`, `eslint.config.js` (FSD), `tests/`
- [ ] `packages/scoring`: каркас сборки (пустой экспорт)
- [ ] Пакет B (перенос и чистка) — [frontend/02, «Остатки Astra»](frontend/02-structure.md)

**Готово:** `npm install && npm run check` зелёный; нарушение границы в фикстуре роняет линтер; `npm run dev` поднимает web и две реплики api.

## Фаза 1. Платформа api

- [ ] `platform/config`, `db`, `unit-of-work`, `clock`, `http` (карта ошибок, конверт, `requestId`), `lifecycle` (graceful shutdown), пробы `/health`, `/readiness`
- [ ] `platform/idempotency`, `rate-limit`, `auth` (порт, `local`, JWT `jose`, `session_epoch`), `extensions` (интерфейсы), `di` (composition root)
- [ ] `shared`: `result`, `errors`, `ids`
- [ ] Первая миграция, `check-journal`, интеграционный харнесс (база на файл)
- [ ] OpenAPI на `/docs/json`, `npm run codegen-api` работает на пустом наборе

**Готово:** два запущенных экземпляра отвечают `/health`; 401, 404, 422, 429, 500 имеют один конверт и `requestId`; остановка по `SIGINT` закрывает пул.

## Фаза 2. Подразделения, справочники, пользователи, доступ

- [x] `departments`, `directories` (`job_titles`, `projects`, `weight_scales`; шкала по умолчанию 10/15/20), `users`, `access` (реестр действий, `role-actions.ts`, `access-manifest.json`), `activity` (`record_changes`) — пакет E; `usersList/Create/Update/PasswordReset/JobTitleSet` реализованы позже (пакет users); `JobTitleChangeListener` — у `periods`, слушатель `reviews` подключается в фазе 6
- [x] Вход: `authLogin`, `authLogout`, `usersMe`, `accessMe`; фильтр подразделения `departmentFilter`
- [x] `seed-dev`: подразделение, руководитель, 3 сотрудника с разными должностями, администратор — [ ] `invite-admin` (пакет L)
- [x] Матрица прав: тест падает на маршруте без строки каталога (`platform/di/route-contracts.test.ts`; роли × маршруты — `test/integration/permission-matrix.test.ts`, нужен Postgres)

**Готово:** сотрудник чужого подразделения получает 404 на любое чтение (INV-1); у руководителя правка шкалы S/M/L сохраняет `version` и пишет `record_changes`.

## Фаза 3. Метрики и критерии

- [x] `metrics`: метрика, назначение по должностям (пусто = вся команда), критерии двух типов, порядок, правила валидации ([бизнес-логика, §4](product/01-business-logic.md))
- [x] `MetricChangeListener` (интерфейс и вызов; реализация у `reviews` в фазе 6), `confirmReset`, ошибка `metric.reset_confirmation_required`
- [x] Блокировка по опубликованному кварталу (`period.locked`)

**Готово:** набор метрик с заданными критериями сходится на 100%; смена типа без `confirmReset` — 409 со списком затронутого.

## Фаза 4. `@kpi/scoring` (можно параллельно с фазами 1–3)

- [ ] `scoreReview`, нормирование весов, округление до десятых только в конце, `isAssessmentScore` (ноль — заполненное значение), `isMetricWeights`, `FORMULA_VERSION`
- [ ] Тесты: примеры из [бизнес-логики, §5](product/01-business-logic.md) (15/20 при 80/100 → 91,4; четыре по 15 при 80 → 80), ноль как балл, нет баллов, сумма весов 0, граница округления

**Готово:** пакет собирается, не имеет зависимостей, импортируется api и web только из корня.

## Фаза 5. Кварталы

- [x] `periods`: создание (год+квартал, сервер считает название и даты), один активный на подразделение, участники = текущие сотрудники, `PeriodParticipantListener`
- [x] Блокировка записи опубликованного квартала как общий порт для остальных модулей

**Готово:** создание второго активного квартала — 409; новый сотрудник не попадает в открытый квартал.

## Фаза 6. Оценки

- [x] `reviews`: самооценка (черновик, отправка, правила блокировки), оценка руководителя (баллы, комментарий, завершение), возврат с причиной, смена должности
- [x] Реализации `MetricChangeListener`, `JobTitleChangeListener`, `PeriodParticipantListener`
- [x] Чтение для сотрудника **без** баллов руководителя до публикации — тест INV-3 на каждом маршруте

**Готово:** переходы `draft → submitted → reviewed` и возврат работают по [таблице статусов](product/01-business-logic.md); версия оценки защищает от гонок.

## Фаза 7. Публикация и результаты

- [x] `publications`: проверка готовности (первая причина по порядку), атомарная публикация и снимок, чтение результата из снимка, CSV
- [x] После публикации все записи блокируются (INV-2); тест на каждый пишущий маршрут

**Готово:** снимок неизменяем: смена метрик и должностей после публикации не меняет результат; процент сходится с `@kpi/scoring`.

## Фаза 8. Web

- [ ] Оболочка (J): провайдеры, store, роутер, guards, вход, `app-shell`, `entities/permission`
- [ ] Страницы (K), по одной на агента: обзор, метрики, команда, оценка сотрудника, самооценка, мой результат, справочники, профиль
- [ ] Все состояния экрана: загрузка, пусто, ошибка, только чтение (квартал опубликован), нет доступа, конфликт версий
- [ ] `check-locales`, компонентные тесты на сценарии роли

**Готово:** сквозной сценарий квартала проходит руками в браузере на двух ролях.

## Фаза 9. Закалка

- [ ] E2E сценария квартала; интеграционный прогон «схема N + код N−1»
- [x] Образы и пайплайн выкладки ([D-K17](decisions.md), [deploy.md](deploy.md))
- [ ] Резервное копирование, роли БД (`kpi_migrate`, `kpi_app`) и CSP
- [ ] Доступность: клавиатурный путь форм оценки, `prefers-reduced-motion`

## Пакет L. Администрирование команды

Дизайн — `docs/superpowers/specs/2026-12-06-admin-invites-azure-design.md`, решение — [D-K13](decisions.md). Идёт после A, D и базы E; на пакеты F–I не влияет.

- [ ] Документы и граф модулей: модуль `invites`, таблицы `azure_people`, `azure_projects`, `invites`, действия `team.member.add`, `team.member.remove`, `invite.manage`, каталог операций ([backend/04, §6](backend/04-contracts.md))
- [ ] `platform/azure` (клиент Graph и проектов, конфиг PAT/Entra), `platform/auth/secret-box`
- [ ] `users`: кэш людей Azure, `azurePeopleList/Sync`, `teamMemberAdd/Remove`; `directories`: кэш проектов, `azureProjects*`, `projectsAttach/Detach`, `jobTitles*`; `invites`: создание, отзыв, проверка, принятие; `invite-admin`
- [ ] Web: `/invite` (публичная), `/admin/team`, должности и проекты в `widgets/directories-admin` на `/admin/directories`

**Готово:** руководитель из чистой базы добавляет человека из Azure DevOps с должностью, копирует ссылку, человек задаёт пароль и входит; чужого подразделения в списке нет и неотличимо от отсутствующего (INV-1); сбой Azure не стирает кэш; `npm run check` зелёный.

## Отложено (`// DEFERRED:`)

Microsoft Entra ID ([Q-K7](open-questions.md)) · ~~импорт проектов из Azure DevOps ([Q-K8](open-questions.md))~~ — закрыт, пакет L ([D-K13](decisions.md)) · роли
как данные ([D-K3](decisions.md)) · задания и уведомления ([D-K2](decisions.md)) · тёмная тема · напоминания о сроке ([Q-K5](open-questions.md)).
