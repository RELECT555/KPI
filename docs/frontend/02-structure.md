# 02 — Маршруты и структура frontend

> Авторитетно для размещения кода в `apps/web/`. Принципы — [01](01-overview.md); бизнес-правила —
> [логика](../product/01-business-logic.md). Здесь только структура, не поведение экранов.

## 1. Маршруты

```
/
├─ /login                          [публичный; вошедшего → /]
└─ / (authLoader + app-shell)
   ├─ index                        обзор квартала
   ├─ /metrics                     → редирект на /admin/metrics (старый адрес, `?metric=` сохраняется)
   ├─ /team                        список команды
   ├─ /team/compose                доска команды: люди из Azure перетаскиваются на колонки должностей
   ├─ /team/:employeeId            оценка сотрудника
   ├─ /self-assessment             самооценка
   ├─ /result                      мой результат
   ├─ /admin/metrics               метрики и критерии (настройка квартала, рядом со справочниками)
   ├─ /admin/quarters              список кварталов и конструктор плана метрик
   ├─ /admin/directories           справочники: вкладки-подстраницы, `/admin/directories` ведёт на первую
   │    ├─ /weights                справочник весов («название — %»)
   │    ├─ /job-titles             должности
   │    └─ /projects               проекты
   ├─ /admin/users                 пользователи: люди из Azure DevOps, окно загрузки: название организации и личный PAT
   ├─ /profile                     профиль
   └─ *                            не найдено
```

| Путь | Страница | Действие guard (`canInLoader`) | Кто фактически видит |
| --- | --- | --- | --- |
| `/login` | `pages/login` | — | все |
| `/` | `pages/overview` (виджет `quarter-overview`) | токен | руководитель (`results.read.department`): следующий шаг и команда по этапам, после публикации — проценты команды; сотрудник (`results.read.own`): шаги своей оценки, после публикации — свой процент; админ без подразделения → редирект `/admin/directories` |
| `/metrics` | — | токен | редирект на `/admin/metrics` с теми же search params |
| `/admin/metrics` | `pages/metrics` | `metric.manage` | руководитель; чтение метрик сотрудником — отложено (`metricsList` ему отвечает 403; сервер отдаёт `metricsAssigned`, хук `useMetricsAssignedQuery` в `entities/metric` есть, экрана нет) |
| `/admin/quarters` | `pages/quarters` | `period.create` | список кварталов, создание, выбор метрик перетаскиванием или кнопками, просмотр опубликованного плана и переход к команде |
| `/team` | `pages/team` | `results.read.department` | руководитель |
| `/team/compose` | `pages/team-compose` (виджет `team-board`, фича `compose-team`) | `team.member.add` | руководитель; каждый бросок сохраняется сразу, [D-K13](../decisions.md) |
| `/team/:employeeId` | `pages/employee-review` | `review.score` | руководитель: рабочее поле оценки (слева «Моя оценка», по переключателю рядом «Самооценка» сотрудника, справа список метрик квартала для перетаскивания); приходит со списка команды `/team` со статусами |
| `/self-assessment` | `pages/self-assessment` | `review.self.write` | сотрудник |
| `/result` | `pages/my-result` | `results.read.own` | сотрудник |
| `/admin/directories` (+ `/scale`, `/job-titles`, `/projects`) | `pages/directories` (оболочка с вкладками и `Outlet`; каждая вкладка — тонкая страница над секцией виджета) | `directory.manage` | руководитель, администратор (сотрудник читает проекты через `directory.read` только в форме самооценки) |
| `/admin/users` | `pages/users` (заголовок, окно `sync-azure-people`, виджет `azure-people-list`) | `team.member.add` | руководитель, администратор; организация и PAT вводятся в окне, токен нигде не хранится ([D-K13](../decisions.md)) |
| `/profile` | `pages/profile` | токен | все |
| `/dev/ui` | `pages/ui-catalog` | только `import.meta.env.DEV` | разработчик; в прод-сборку не попадает |

Правила (FE-INV-3):

- Loader только перенаправляет и предзагружает (`store.dispatch(api.endpoints.x.initiate(...))`, `unsubscribe` в `finally`); данных не владеет — компоненты читают через хуки RTKQ.
- Guard **перенаправляет** на `/`, страницы отказа не рисует. Недоступное и несуществующее (`/team/<чужой id>`) выглядят одинаково: «не найдено».
- В URL только id; переименуемых ключей и slug нет.
- Оверлеи — search params, а не вложенные маршруты: переход размонтировал бы экран под ними.
- Камеры, раскладки и подобного эфемерного состояния в URL нет.

| Параметр | Где | Значение |
| --- | --- | --- |
| `next` | `/login` | страница возврата после входа; только путь внутри приложения (`safeNextPath` отвергает всё внешнее) |
| `reason` | `/login` | `disabled` — учётная запись отключена |
| `status` | `/team` | `all` (по умолчанию) \| `submitted` \| `draft` \| `reviewed` |
| `q`, `jobTitle` | `/team` | поиск по имени; фильтр по должности |
| `metric` | `/admin/metrics` | `<id>` или `new`: открыта панель редактора метрики |
| `create` | `/` или `/team` | `period`: одноразовое намерение — открыть диалог создания квартала; параметр сразу снимается |
| `period` | `/team`, `/team/:employeeId`, `/result` | id прошлого периода (просмотр истории, только чтение); без него — текущий |

## 2. Дерево `apps/web/src`

```
src/
├─ index.tsx · App.tsx · App.css · env.d.ts          точка входа, шрифты, провайдеры
├─ app/        providers/ (Store, I18n, Theme) · layout/AppLayout · router/ (routes, router, guards, loaders, RouteError)
│              RootErrorBoundary · store.ts
├─ pages/      login  overview  metrics  team  employee-review  self-assessment  my-result
│              directories  profile  not-found  ui-catalog (dev)
├─ widgets/    app-shell  quarter-overview  metrics-board  metric-editor  team-table  review-form  result-breakdown  directories-admin
│              job-titles-editor  weights-editor  projects-picker
├─ features/   auth-login  create-metric  save-metric  delete-metric  metric-type  delete-criterion  create-period  publish-period
│              save-self-assessment  submit-self-assessment  score-employee  finish-review  return-review
│              change-job-title  manage-weights  export-results
│              manage-job-titles  attach-projects
├─ entities/   user  account  department  metric  period  review  result  directory  permission
│              azure
└─ shared/     api/ (baseApi baseQuery authToken generated/) · ui/ · lib/ · i18n/ · config/ · types/
```

Каждый срез: `index.ts` (публичный барель) · `api/` (только entities) · `model/` (хуки, селекторы чистых данных) ·
`lib/` (чистые функции + `*.test.ts`) · `ui/` (компоненты). Пустые папки не создаются.

### Entities

| Срез | Что владеет |
| --- | --- |
| `account` | вход/выход, токен-сессия (`authLogin`, `authLogout`), `useMe` |
| `user` | профиль, должность, `usersJobTitleSet`, `usersUpdate`; аватар, бейдж должности |
| `department` | подразделение, руководитель, состав |
| `metric` | метрика и её **критерии** (`Metric`, `Criterion`, тип критерия: заданный руководителем / ручное заполнение), назначение по должностям, `MetricCard`, `CriteriaList` |
| `period` | квартал, статус `active`/`published`, срок, `Readiness` (причины, мешающие публикации), текущий период |
| `review` | оценка «сотрудник × квартал» **глазами сотрудника** (`reviewsMine`, `reviewsSelfSave`, `reviewsSelfSubmit`): метрики с критериями, самооценка, статус (`draft`/`submitted`/`reviewed`), причина возврата, `ReviewStatusBadge`, хуки записи с разбором отказа (`classifyFailure`: конфликт / устарело / прочее). В DTO **нет** баллов руководителя (INV-3); баллы руководителя — `manager-review` |
| `result` | опубликованный итог сотрудника (`resultsMe`): до публикации `{ published: false, reviewStatus }`, после — процент, разбивка по метрикам и позициям (`kind`, десятичные `weightPercent`/`contribution`), комментарии; `resultsTeam` — итоги команды (процент опубликованного квартала берёт `team-table` из него); `resultsExport` (CSV, вручную); `formatPercent`, `groupByMetric`, `PercentFigure`; выгрузка — у руководителя |
| `directory` | подсрезы `project`, `job-title`, `weight` (справочник весов: `WeightSelect` — выбор веса из справочника с процентами, `weightLabel`, `parsePercent`); мутации `jobTitles*`, `weights*`, `projectsAttach/Detach`, `azureProjects*` и их теги — здесь |
| `azure` | люди Azure DevOps: `azurePeopleList/Sync` |
| `permission` | `GET /access/me`, `can`, `canInLoader`, `useCan`, `<Can>` |

### Features (одно действие, монтируется по id)

| Срез | Действие | Право | Мутации и теги |
| --- | --- | --- | --- |
| `auth-login` | вход, `safeNextPath` | — | `authLogin`; кладёт `kpi_token` |
| `create-metric` | создать метрику одной колонкой: название, назначение по должностям, **тип критериев** («Текст» / «Список»); одна кнопка создаёт метрику и один ручной критерий-контейнер с выбранным `source`; отказ контейнера оставляет метрику и открывает её редактор | `metric.manage` | `metricsCreate`, `criteriaCreate` |
| `save-metric` | изменить метрику (название, описание, назначение по должностям); подтверждение сброса; конфликт версий — баннер | `metric.manage` | `metricsUpdate` → [01, §5](01-overview.md) |
| `metric-type` | тип критериев существующей метрики: «Текст» / «Список» (`useMetricType`): меняет `source` контейнера (`criteriaUpdate`) или создаёт его у старой метрики без типа (`criteriaCreate`); смена идёт через вопрос о сбросе | `metric.manage` | `criteriaCreate`, `criteriaUpdate` |
| `delete-criterion` | удалить критерий с подтверждением (и вопросом о сбросе) | `metric.manage` | `criteriaDelete` |
| `delete-metric` | удалить с подтверждением и вопросом о сбросе | `metric.manage` | `metricsDelete` |
| `create-period` | создать следующий квартал (год+квартал) | `period.create` | `periodsCreate` |
| `publish-period` | проверка готовности, подтверждение, публикация | `period.publish` | `periodsPublish` |
| `save-self-assessment` | черновик самооценки (кнопка; хук записи — в `entities/review`) | `review.self.write` | `reviewsSelfSave` |
| `submit-self-assessment` | отправить самооценку после подтверждения; несохранённый ввод сначала сохраняется, отправка идёт с новой `version` | `review.self.write` | `reviewsSelfSave`, `reviewsSelfSubmit` |
| `score-employee` | баллы руководителя, комментарий, черновик | `review.score` | `reviewsScoresSave` |
| `choose-review-metrics` | набор метрик сотрудника: перетащить метрику из плана квартала в оценку или нажать «+», убрать «×»; потеря ответов или возврат из `submitted`/`reviewed` в `draft` — с подтверждением (`confirmReset`) | `review.score` | `reviewsMetricsSet` |
| `finish-review` | завершить оценку | `review.score` | `reviewsFinish` |
| `return-review` | вернуть на доработку с причиной | `review.return` | `reviewsReturn` |
| `change-job-title` | сменить должность (с предупреждением о сбросе) | `user.job_title.change` | `usersJobTitleSet` |
| `manage-weights` | добавить, переименовать, изменить процент, удалить запись справочника весов | `directory.manage` | `weightsCreate/Update/Delete` |
| `export-results` | выгрузка CSV команды | `results.export` | `resultsExport` (бинарный ответ, вручную) |
| `manage-job-titles` | создать, переименовать, удалить должность | `directory.manage` | `jobTitlesCreate/Update/Delete` |
| `attach-projects` | обновить список из Azure DevOps, подключить и отключить проекты | `directory.manage` | `azureProjectsSync`, `projectsAttach`, `projectsDetach` |

### Widgets

| Срез | Состав |
| --- | --- |
| `app-shell` | боковая навигация по правам (сворачивается в рейку иконок, выбор помнится; группа «Администрирование»), меню пользователя внизу сайдбара, контейнер страницы; на телефоне — шторка и узкая верхняя панель |
| `quarter-overview` | главный экран квартала: `QuarterHeader` (месяцы до срока), `TeamProgress` (один следующий шаг — `lib/next-step`) и `TeamRoster` (таблица команды: сначала те, кого ждёт руководитель — `lib/roster`; фильтр этапа — состояние экрана, не URL; восемь строк и ссылка на `/team`), `TeamResults`, `OwnProgress`, `OwnResult`; панель готовности из `team-table` передаёт страница |
| `metrics-board` | список метрик с типом критериев («Текст» / «Список» или «тип не выбран»), состояния экрана (полосы «распределено N из 100%» нет: суммы весов не проверяются) |
| `metric-editor` | панель-оверлей `?metric=<id>\|new` (`Sheet` справа): поля метрики, секция «Критерии» (`CriteriaSection`: переключатель типа, прежние заданные критерии только для чтения и удаления), удаление |
| `team-table` | таблица/карточки команды, фильтры статуса (вкладки с счётчиками), панель «причина, почему нельзя опубликовать» с долей проверенных оценок |
| `manager-review-form` | рабочее поле оценки сотрудника (руководитель добавляет и свои критерии: «+» у метрики с контейнером, название или запись справочника, вес из справочника, балл; они уходят полным набором `positions` вместе с баллами, блокировки «ждём самооценку» нет): метрики сотрудника с критериями («Потенц.» — вес, «Оценка» — балл 0–100 и вклад метрики), самооценка рядом по переключателю (запоминается), список метрик плана справа (`MetricPool`; перетаскивание и «+», уже добавленные приглушены; в старом квартале — пояснение и ссылка на планы), комментарий, **предпросмотр** процента через `@kpi/scoring`, сохранить/завершить/вернуть, баннер конфликта версий. Отдельно от `review-form` (самооценка сотрудника): у руководителя свой DTO с баллами, у сотрудника их нет (INV-3). `@kpi/scoring` импортируется и отсюда |
| `review-form` | форма **самооценки сотрудника** (необязательна): балл 0–100 по прежнему заданному критерию; позиции ручного критерия-контейнера — название или запись справочника «Список», **вес из справочника весов** (`WeightSelect`), балл; позиции руководителя видны с пометкой и не правятся; комментарий; черновик живёт в `useDraft`, а не в кэше; **предпросмотр «Итог по вашей самооценке»** через `@kpi/scoring`, помечен «предварительно»; вместо баллов руководителя — «после публикации»; блокировка по статусу и `periodStatus` из ответа; баннеры возврата и конфликта версий |
| `result-breakdown` | «из чего сложилась премия»: процент, метрика · балл · вес · вклад, позиции с баллами руководителя, комментарии. Рисует только то, что есть в ответе |
| `directories-admin` | секции справочников, по одной на подстраницу: проекты (чтение), должности, веса (`DirectoryWeightsSection` монтирует `weights-editor`); монтирует `job-titles-editor` и `projects-picker` |
| `weights-editor` | список весов «название — %», добавление, переименование и правка процента на месте, удаление с подтверждением (`weight.in_use` — понятное сообщение) |
| `job-titles-editor` | список должностей, добавление, переименование на месте, удаление с подтверждением |
| `projects-picker` | подключённые проекты, кнопка «Обновить из Azure», диалог выбора из списка организации |

### Правила размещения

- Страница тонкая: берёт параметры маршрута, проверяет права через `useCan` и компонует виджеты/фичи. Данных не владеет.
- Теги и `enhanceEndpoints` — только в `entities/*/api`. Фича вызывает мутации сущности через её барель.
- `shared/api/generated` импортируют только `entities/*/api` и типы `entities/*/index.ts`. Остальные слои — через барель сущности.
- Чистая логика отображения (форматирование процента, группировка критериев) — `entities/*/lib` с тестом рядом. Формулы там нет (FE-INV-6).
- `@kpi/scoring` импортируется только из `widgets/review-form` и `entities/result/lib`; пакет — только из корня, не из `src`/`dist`.
- Новые цвета — токены в `App.css`; одноразового цвета в компоненте нет.
- Новая зависимость — в PR с причиной, лицензией и способом замены.

## 3. Состояние переноса (на 2026-12-06)

Другой агент переносит kit из Astra. В `apps/web` сейчас **только**:

| Есть | Путь |
| --- | --- |
| shadcn-конфиг (алиасы `@/shared/ui`, `@/shared/lib`) | `components.json` |
| Токены и тема Tailwind v4 | `src/App.css` |
| UI-kit | `src/shared/ui/*`: avatar, button, checkbox, command, confirm-dialog, dialog, dropdown-menu, floating-panel, input, label, line-spiral, logo, popover, sheet, skeleton, sonner, state-message, textarea, toggle, tooltip, `assets/nothing-found.png`, барель `index.ts` |
| Утилиты kit | `src/shared/lib/{cn,color,index}.ts` |

**Ещё нет** (копировать из `Astra/apps/web` и править по таблице):

| Что | Источник Astra | Изменение для KPI |
| --- | --- | --- |
| `package.json` (`@kpi/web`), `tsconfig.json`, `rsbuild.config.ts`, `rslint.config.ts`, `rstest.config.ts`, `eslint.config.js`, `.env.example`, `openapi-config.cts`, `scripts/{codegen.mts,check-locales.mjs}` | одноимённые | `@astra/*` → `@kpi/*`; `html.title` и favicon; из прокси убрать `/ws`; `ASTRA_DEV_API_HTTP` → `KPI_DEV_API_HTTP` (согласовать с `scripts/dev.mjs`); из eslint убрать правило `yjs`; убрать зависимость `yjs` и `@astra/content-schema`, добавить `@kpi/scoring` |
| `index.html`, `public/favicon.*` | `index.html`, `public/` | своё название и иконка |
| `src/index.tsx`, `App.tsx`, `env.d.ts`, `test-matchers.d.ts` | одноимённые | убрать `installRealtimeSignals`; шрифты Golos Text/JetBrains Mono оставить |
| `src/app/` | `app/*` | убрать `realtime-signals.ts`; маршруты и loaders — §1; `RouteError`, `RootErrorBoundary` оставить |
| `src/shared/api/` (`baseApi`, `baseQuery`, `authToken`) | `shared/api/*` | ключ `astra_token` → `kpi_token`; `tagTypes` — [01, §5](01-overview.md); `OWN_401 = {'authLogin'}` оставить |
| `src/shared/lib/{api-error,hooks,theme}.ts` | `shared/lib/*` | как есть (`theme` закреплена светлой) |
| `src/shared/i18n/`, `src/shared/config/` | `shared/i18n`, `shared/config` | пространства имён из [01, §10](01-overview.md); `config` — только то, что реально нужно |
| `src/entities/permission/` | `entities/permission` | убрать `useSpaceCan`; действия — [01, §6](01-overview.md) |
| `tests/{rstest.setup.ts,harness.tsx,tsconfig.json}` | `tests/*` | убрать `InertSocket`; ключ токена |

### Остатки Astra для чистки

Обнаружено поиском по `apps/web` (`canvas`, `sticker`, `presence`, `astra`, `grainient`, `logo`, `crm_token`, `jakarta`, `yjs`, `realtime`).
Файлы приложения этим документом не правятся — список для агента-исполнителя.

| Файл | Остаток | Действие |
| --- | --- | --- |
| `src/App.css:8` | комментарий ссылается на «the Astra design system» | ссылка на `docs/product/02-visual-system.md` (создан); убрать упоминание Astra |
| `src/App.css:21,119` | токен `--canvas` (фон холста) | оставить как фон страницы, если нужен, и переименовать в `--surface-page`; иначе удалить |
| `src/App.css:61–69,151–158` | `--sticker-*` (цвета стикеров холста) | **удалить**; при необходимости цветов для проектов/бейджей — завести семантические токены |
| `src/App.css:71–84,159–170` | `--presence-1…12` (курсоры совместной работы) | **удалить** |
| `src/App.css:89` | комментарий «sticker 4» в описании радиусов | править (радиус 4 px остаётся за `--radius-sm`) |
| `src/App.css:107` | `--shadow-selection` («выбранный объект на холсте») | удалить, либо переименовать в фокус-кольцо, если используется |
| `src/App.css:186–282` | `.wordmark-*`, `[data-reveal]`, `[data-creature]`, `@keyframes reveal-rise/wordmark-*` — анимация логина Astra (`pages/login/ui/ParticleReveal`, не перенесён) | **удалить** вместе с компонентами логина Astra; оставить блок `prefers-reduced-motion` |
| `src/App.css:4,12` | «Light only until M4» | заменить на актуальное решение по тёмной теме (по умолчанию — светлая, без `.dark`) |
| `src/shared/ui/grainient.tsx` | WebGL-фон экрана входа Astra | **заменён** `shared/ui/line-spiral.tsx` (спирали-линии, [D-K14](../decisions.md)); `Grainient` удалён вместе с экспортом |
| `src/shared/lib/color.ts` | `tokenRgb` — цвета токенов для canvas/WebGL | **оставить**: его читает `LineSpiral` |
| `src/shared/ui/logo.tsx` | знак Astra (шеврон + орбита); геометрия продублирована в `public/favicon.svg` | **заменён** знаком Pulse «Диалог» (две линии пульса: самооценка — чернила, оценка руководителя — акцент); экспорт `Logo`, `LogoMark` сохранён; `favicon.svg` и `favicon.ico` обновлены вместе |
| `src/shared/ui/floating-panel.tsx` | основа панелей «над холстом» (тулбар, верхняя панель) | **удалить**, если не нужна оболочке KPI; убрать экспорт `FloatingPanel*` |
| `src/shared/ui/avatar.tsx:5` | комментарий про `bg-presence-N` | править; цвет аватара — нейтральный или из токенов KPI |
| `src/shared/ui/command.tsx` | палитра ⌘K (в KPI нет) | удалить, если не будет команд; убрать экспорт `Command*` |
| `src/shared/ui/sonner.tsx` | комментарий «saving state on the canvas» | править комментарий |
| `src/shared/ui/{button,dialog,dropdown-menu,index}.ts*` | комментарии «Astra tokens», «Astra: …» | заменить формулировки на «токены проекта» |
| `src/shared/ui/tooltip.tsx` | `TooltipShortcut` (подсказки горячих клавиш холста) | оставить, если нужны; иначе удалить |
| `src/shared/ui/assets/nothing-found.png` | иллюстрация Astra (77 КБ) | заменить на нейтральную или убрать `nothingFoundImage` |
| `src/shared/ui/dialog.tsx` | требует `react-i18next` и ключ `common:actions.close` | не остаток, а **зависимость**: `shared/i18n` и ключ должны появиться до первого `Dialog` |
| `components.json` | остатков нет (алиасы совпадают с KPI) | оставить |

После переноса: `grep -rniE "astra|canvas|sticker|presence|grainient|yjs|realtime|crm_token|jakarta" apps/web` не должен
находить ничего, кроме осознанных исключений.

## 4. Рецепты

### Добавить сущность

1. Убедиться, что операции есть в OpenAPI бэка и у них есть `operationId` (`<ресурс><Действие>`).
2. Добавить `outputFiles` в `openapi-config.cts` ([§5](#5-openapi-configcts)), `npm run codegen-api`.
3. Тег(и) — в `baseApi.tagTypes`.
4. `entities/<name>/api/index.ts`: `enhanceEndpoints` с `providesTags`/`invalidatesTags`; `index.ts` с реэкспортом типов и хуков.
5. Таблица инвалидаций — в [01, §5](01-overview.md) **в том же PR**.

### Добавить фичу-мутацию

1. `features/<verb-noun>/` с `index.ts`, `ui/<Name>.tsx`; props — только id.
2. Форма: `react-hook-form` + `zod`; ошибки полей из 422 (`meta.issues`).
3. Мутация из барелей сущности: `const [run, { isLoading }] = useXxxMutation()`; успех — `toast.success(t('…'))`;
   ошибка — `const notifyError = useErrorToast(); … .unwrap().catch(notifyError)`.
4. Кнопка обёрнута в `<Can action="…">`; 409 `version_conflict` → баннер (не тост).
5. Теги — в `entities/*/api`, не в фиче.

### Добавить страницу и маршрут

1. `pages/<name>/` (`ui/<Name>Page.tsx`, `index.ts`), без данных и логики.
2. Строка в `app/router/routes.tsx` (`guarded(path, pageKey, action)`: guard — `requireAction(action)` → `canInLoader`); страница подключается одной строкой в `app/router/page-registry.ts` (`import('@/pages/<slice>').then(m => ({ Component: m.<Name>Page }))`), пока строки нет — маршрут показывает «скоро».
3. Пункт навигации — строка в `widgets/app-shell/model/nav-items.ts` (действие обязательно; список показывает только пункты, чьё действие есть у зрителя; настройка квартала — `group: 'admin'`).
4. Строки локали, состояния экрана ([01, §11](01-overview.md)), строка в таблицу §1.

### Добавить строку локали

Ключ — в `locales/ru/<ns>.json` **и** `locales/en/<ns>.json`; новое пространство — просто новый JSON в обеих
локалях (`i18n.ts` собирает `locales/*/*.json` сам, регистрировать нечего). Проверка: `npm run check-locales`. Код ошибки сервера → `errors.json`.

### Перегенерировать клиент

`npm run dev` (или только api) → `npm run codegen-api` из корня (спецификация берётся у **запущенного** api, затем
генератор; прямой запуск использует устаревший `openapi.json`). Результат — `src/shared/api/generated/*`: коммитить
как есть. CI-гейт: поднять api из коммита, `npm run codegen-api`, `git diff --exit-code apps/web/src/shared/api/generated`.
`apps/web/openapi.json` в git не входит.

## 5. `openapi-config.cts`

`.cts` намеренно: генератор делает `require()`, а пакет — ESM; в конце файла обязателен `module.exports = config`.
Неохваченный `filterEndpoints` эндпоинт молча пропадает — проверяет `generated/coverage.test.ts`.

```ts
const config: ConfigFile = {
  schemaFile: './openapi.json',
  apiFile: './src/shared/api/baseApi.ts',
  apiImport: 'baseApi',
  hooks: true,
  tag: false, // теги вручную в entities/*/api
  outputFiles: {
    './src/shared/api/generated/auth.ts':        { filterEndpoints: [/^auth/], exportName: 'authApi' },
    './src/shared/api/generated/users.ts':       { filterEndpoints: [/^(users|teamMember)/], exportName: 'usersApi' },
    './src/shared/api/generated/azure.ts':       { filterEndpoints: [/^azurePeople/], exportName: 'azureApi' },
    './src/shared/api/generated/access.ts':      { filterEndpoints: [/^access/], exportName: 'accessApi' },
    './src/shared/api/generated/departments.ts': { filterEndpoints: [/^departments/], exportName: 'departmentsApi' },
    './src/shared/api/generated/directories.ts': { filterEndpoints: [/^(projects|jobTitles|weights)/], exportName: 'directoriesApi' },
    './src/shared/api/generated/metrics.ts':     { filterEndpoints: [/^(metrics|criteria)/], exportName: 'metricsApi' },
    './src/shared/api/generated/periods.ts':     { filterEndpoints: [/^periods/], exportName: 'periodsApi' },
    './src/shared/api/generated/reviews.ts':     { filterEndpoints: [/^reviews/], exportName: 'reviewsApi' },
    './src/shared/api/generated/results.ts':     {
      // выгрузка CSV — бинарный ответ, пишется вручную в entities/result/api
      filterEndpoints: [/^results(?!Export)/],
      exportName: 'resultsApi',
    },
  },
};
module.exports = config;
```

Записи `azure` и `teamMember` из блока выше в `openapi-config.cts` появляются вместе со своими
модулями api (на 2026-12-07 в файле `auth`, `users`, `access`, `departments`, `directories`, `metrics`, `periods`,
`reviews`, `results`; `users` пока `/^users/`). `generated/coverage.test.ts` ещё не написан.

`health*` в клиент не попадает. Операции справочников (`projects*`, `jobTitles*`, `weights*`) лежат в одном файле
`directories.ts`; разрастутся — разнести тем же приёмом. Список команды отдаёт `reviewsList` (ресурса `team*` нет). Перечень операций и права — в
каталоге контрактов бэкенда; здесь он не дублируется.

## 6. Тесты компонентов

- Инструмент: `rstest` + Testing Library + `happy-dom`; `tests/rstest.setup.ts` подменяет `localStorage` на `MemoryStorage` (код читает токен на уровне модуля) и подключает `jest-dom`.
- `tests/harness.tsx`: **настоящий** store, **настоящий** сгенерированный клиент, `fetch` заменён таблицей обработчиков (`Stub`); тест проходит весь путь «хук → тег → запрос → конверт ошибки» без сервера. Один рендер-хелпер оборачивает в `Provider`, `I18nextProvider`, `TooltipProvider`.
- Что покрывать: каждый FE-INV, права (`can`, `<Can>`, guard), ветки конверта ошибок (401, 409, 422), состояния экрана §11, отсутствие баллов до публикации.
- Чистые функции — рядом, `*.test.ts`. Каждый исправленный дефект получает тест, падавший до исправления.
- Команды: `npm run test -w @kpi/web`, `npm run test:watch -w @kpi/web`, всё — `npm run check` из корня.

## 7. Мок api для разработки

`npm run dev:mock -w @kpi/web` поднимает web на `http://127.0.0.1:3000` (порт занят — следующий) **без api**:
`src/shared/api/mock/` подменяет `window.fetch` для `/api/*` обработчиками-фикстурами. Включается только при
`import.meta.env.DEV && PUBLIC_API_MOCK === '1'` (`API_MOCK` в `shared/config`; скрипт `scripts/dev-mock.mjs`
выставляет переменную) — в прод-сборку не попадает (проверено: в `dist` нет фикстур).

| Файл | Роль |
| --- | --- |
| `mock/index.ts` | `installApiMock()`; реестр `sources` — **одна строка на срез**: `() => import('./handlers/<slice>')` |
| `mock/handlers/<slice>.ts` | `export const handlers: MockHandlers = { 'GET /metrics': withViewer(...) }`; ключ `'МЕТОД /путь'` без `/api`, `:param` в пути |
| `mock/fixtures.ts` | общие данные: подразделение, руководитель, сотрудники (Разработчик, Аналитик, Дизайнер), администратор; `actionsFor(user)` — как сервер раскрывает роль в действия |
| `mock/http.ts` | `ok`, `fail` (конверт ошибки), `notFound`, `withViewer(fn, requires?)`, `viewerOf(request)` |
| `mock/types.ts` | `MockHandlers`, `MockHandler(request, { params, query, body })` — расширение `Stub` из `tests/harness.tsx` |

Вход в моке: `manager@kpi.local`, `employee@kpi.local`, `admin@kpi.local` (админ без подразделения),
`analyst@kpi.local`, `designer@kpi.local`; пароль — любой непустой; `disabled@kpi.local` → 403
`auth.account_disabled`. Маршрутизатор создаётся лениво (`getRouter()`): его loader'ы не должны сработать до подмены `fetch`.
