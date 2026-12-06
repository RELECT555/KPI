# 01 — Frontend: обзор и принципы

> Авторитетно для `apps/web`. Образец — `apps/web` проекта Astra, но без холста, Yjs и сокета.
> Рядом: [02 — структура и маршруты](02-structure.md). Бизнес-правила — [логика](../product/01-business-logic.md):
> frontend их **показывает**, но не решает.

## 1. Назначение

Интерфейс квартального премирования: руководитель настраивает метрики и критерии, оценивает команду и
публикует итоги; сотрудник заполняет самооценку и после публикации видит результат; администратор ведёт
справочники. Это CRUD-приложение над REST: **весь серверный state живёт в кэше RTK Query**, содержимого
реального времени нет.

## 2. Стек

| Задача | Выбор |
| --- | --- |
| UI | React 19, TypeScript `strict` + `noUncheckedIndexedAccess` |
| Сборка, dev | Rsbuild 2 (`@rsbuild/plugin-react`, `@rsbuild/plugin-tailwindcss`); `rsbuild build` **типы не проверяет** — отдельный `typecheck` |
| Роутинг | React Router 7, data router (`createBrowserRouter`, loaders, `errorElement`) |
| Серверные данные | RTK Query, **один** `baseApi`; клиент генерируется `@rtk-query/codegen-openapi` из OpenAPI бэка |
| Стили, kit | Tailwind v4 (токены в `src/App.css`), shadcn/ui `new-york` на Radix, `lucide-react`, `class-variance-authority`, `clsx` + `tailwind-merge` (`cn`) |
| Формы | `react-hook-form` + `@hookform/resolvers` + `zod` |
| Тексты | `react-i18next`: `ru` по умолчанию, `en` вторая |
| Уведомления, даты | `sonner`, `date-fns` |
| Расчёт | `@kpi/scoring` (чистая формула) — только предпросмотр, см. FE-INV-6 |
| Тесты | `rstest` + `@rstest/adapter-rsbuild`, Testing Library, `happy-dom` |
| Линт | `rslint` (корректность) + ESLint с `eslint-plugin-boundaries` (границы слоёв) |
| Шрифты | Golos Text 400/500/600/700 (в нём есть кириллица), JetBrains Mono 400/500; `@fontsource`, self-hosted |

Отклонения от Astra: нет `yjs`, `rbush`, Tiptap, ELK, сокета, `cmdk` не обязателен. Состояние только
из REST.

## 3. Модель мышления

Любое значение на экране принадлежит ровно одному виду:

| Вид | Где живёт | Как читать | Как менять |
| --- | --- | --- | --- |
| **Серверное** (метрики, период, оценки, результаты, справочники, права) | кэш RTKQ | хуки `entities/*` | мутация + теги |
| **Черновик формы** (несохранённый ввод) | `react-hook-form` / `useState` в виджете или фиче | форма | submit → мутация |
| **Эфемерное UI** (раскрыт аккордеон, выбранная вкладка) | `useState`; то, что стоит пережить перезагрузку и ссылку, — search params | компонент | компонент |

Третьего стора нет. Redux-стор содержит **только** `baseApi.reducer`. `useSelector` по серверным данным
запрещён: читать только хуками RTKQ.

## 4. Слои (FSD)

```
app/       провайдеры (Store, I18n, Theme), router (routes, guards, loaders), RootErrorBoundary, store.ts
pages/     тонкие экраны: композиция виджетов и фич по параметрам маршрута
widgets/   самостоятельные блоки экрана (таблица команды, форма оценки, список метрик, оболочка)
features/  одно действие пользователя (редактировать метрику, опубликовать итоги)
entities/  предметные сущности: api + теги, типы, мелкие компоненты (карточка, бейдж статуса)
shared/    api, ui, lib, i18n, config, types — без предметных знаний
```

Импорт только вниз: `app > pages > widgets > features > entities > shared`. Правило **механическое**:
`eslint.config.js` (`boundaries/element-types`), нарушение — ошибка дизайна, а не повод для
`eslint-disable`. Срезы одного слоя друг друга не импортируют, кроме явных исключений в конфиге.

- Слайс публикует `index.ts`; чужой слайс импортируется **только** через него.
- `features` монтируются по id (`<PublishPeriodButton periodId=… />`), не получают готовых объектов сущности.
- `shared` не знает сущностей. Единственный шов — типизированные `useAppDispatch/useAppSelector` (импорт типов из `app/store`, `eslint-disable` с причиной).
- Компонент, которого нет в kit, строится в `shared/ui` из тех же Radix-примитивов и токенов. Второго kit нет.

## 5. Слой данных

- Endpoints **генерируются** (`npm run codegen-api`): один файл на модуль API в `src/shared/api/generated/`, не правится и не линтится. Конфиг — `openapi-config.cts` ([02, §5](02-structure.md)).
- Теги и инвалидации навешиваются **вручную** в `entities/<name>/api` через `enhanceEndpoints` (`tag: false` в генераторе). Тег вне `baseApi.tagTypes` молча игнорируется.
- `fetch` — только `baseQuery`. Заголовки каждого запроса: `Authorization: Bearer <kpi_token>` и `X-Request-Id`.
- Один модуль API — один `entities/*/api`; `filterEndpoints` каждого нового ресурса добавляется в том же PR.
- `POST`, который читает, генератор превращает в mutation: исправляется `endpointOverrides` (`type: 'query'`).
- Мультипарт и бинарные ответы (CSV-выгрузка) пишутся вручную в `entities/*/api`.
- **Аргументы хуков — форма генератора.** Путь и запрос плоско, тело — отдельным полем `<тип>BodyInput`:
  `update({ id, metricUpdateBodyInput: { version, … } })`. Чтение с одними необязательными параметрами принимает `{}`,
  а не `undefined` (`useJobTitlesListQuery({})`). Ответ DTO бэка — истина: типы срезов (`entities/*/model/types.ts`)
  собираются из `shared/api/generated/*`, а не пишутся рядом.
- **`Idempotency-Key`** создающего `POST` — аргумент `'idempotency-key': newIdempotencyKey()` (`shared/api/idempotency`),
  новый на каждое действие. Тот же ключ с другим телом отвечает `idempotency.mismatch`, поэтому повтор после
  подтверждения сброса идёт с новым ключом.
- **`confirmReset`**: в теле у `PATCH` и создающих `POST`; в query строкой `'true'` — у `DELETE` и у
  `PUT /users/:id/job-title`.
- **Теги берутся из ответа.** Мутация, чей ответ несёт `periodId` или `metricId` (оценки, критерии), строит
  `invalidatesTags` по результату — вызывающий называет только id строки. Ответ без тела (`criteriaDelete`, 204) и ответ
  другого ресурса (`usersJobTitleSet` отдаёт пользователя) сбрасывают тип целиком.
- **Ручной остаток.** Остался один: `resultsExport` (`text/csv`). Он живёт в `entities/result/api` и исключён из
  `filterEndpoints` регуляркой `/^results(?!Export)/`; ответ читается как текст только при `Content-Type: text/csv`,
  конверт ошибки остаётся JSON. `periodsReadiness` и `periodsPublish` сгенерированы: теги навешивают `entities/readiness`
  и `entities/period`.
- **`PendingResult`.** Генератор читает `const: false` схемы как `boolean` и теряет признак различения; сужение
  восстановлено в `entities/result` (`PendingResult`, охранник `isPublishedResult`): страница спрашивает охранника, а не
  `data.published`.

### Теги

`Me` · `Access` · `Department` · `Projects` · `JobTitles` · `WeightScale` · `Metrics` · `Metric` ·
`Periods` · `Period` · `Team` · `Review` · `Results` · `Readiness`

Списки несут ключ: `Metrics{departmentId}`, `Team{periodId}`, `Review{periodId:employeeId}`,
`Results{periodId}`, `Readiness{periodId}`. Список целиком — тег с id `LIST`.

### Обязательные межсущностные инвалидации

Если не выполнить, экран покажет устаревшее и, главное, разрешит недопустимое.

| Мутация | Инвалидирует | Почему |
| --- | --- | --- |
| `metricsCreate/Update/Delete` | `Metrics`, `Metric{id}`, `Review` (все периода), `Team{period}`, `Readiness{period}` | смена метрики сбрасывает ответы и статусы, меняет готовность |
| `weightScaleSet` | `WeightScale`, `Metrics`, `Readiness` | веса новых метрик, проверка весов |
| `usersJobTitleSet` | `Team`, `Review{period:employee}`, `Readiness` | у сотрудника меняются назначенные метрики, баллы сброшены |
| `reviewsSelfSave`, `reviewsSelfSubmit` | `Review{period:me}`, `Team{period}` | у руководителя меняются статусы и счётчики |
| `reviewsScoresSave` (черновик) | `Review{period:employee}`, `Team{period}` | статус не меняется, но список команды показывает прогресс «оценено X из N» и процент по баллам руководителя |
| `reviewsFinish`, `reviewsReturn` | `Review{period:employee}`, `Team{period}`, `Readiness{period}` | статус и готовность публикации |
| `periodsCreate` | `Periods`, `Period`, `Team`, `Review`, `Readiness` | новый период пересоздаёт состав и оценки |
| `periodsPublish` | `Period`, `Periods`, `Results`, `Team`, `Review`, `Readiness`, `Metrics`, `WeightScale` | период становится «только чтение», появляются итоги |
| `usersUpdate` (роль, `isAdmin`), любое изменение прав | `Me`, `Access` | меняется набор доступных действий |

Оптимизм **не** применяется к баллам, отправке, завершению, публикации и созданию периода:
они пессимистичные, интерфейс ждёт ответа. Оптимизм допустим для порядка метрик и подобных
мелких полей и только внутри кэша RTKQ (`onQueryStarted` + откат).

### Конфликты версий

Изменяемые строки несут `version`; сервер отвечает 409 с кодом `*.version_conflict` и
`meta.currentVersion`. Форма: показать встроенный баннер «изменено другим пользователем», перечитать данные,
**сохранить введённое** в форме и дать выбрать — применить своё повторно или принять чужое. Автоповтор
запроса запрещён, кроме чтений. `metric.reset_confirmation_required` — диалог
подтверждения сброса, затем тот же запрос с флагом подтверждения.

## 6. Доступ на клиенте

- Один источник: `GET /access/me` → `{ actions: string[] }`. Сервер уже раскрыл `is_admin` в действия, на клиенте **нет ветки по роли и нет слова `manager`/`employee` в логике**.
- `entities/permission`: `can(actions, action)` (чистая), `canInLoader(me, action)`, `useCan(action)`, `<Can action="…">`. Неизвестный ответ (загрузка, ошибка) = `false`: элемент появляется поздно, а не рано.
- Недоступное действие **отсутствует в DOM**, а не `disabled`. Исключение — действие, которое доступно, но временно невозможно: показать причину рядом (например, «Опубликовать» с причиной из `Readiness`).
- Guard маршрута только перенаправляет (на `/`), страницу отказа не рисует.
- Клиентская проверка — удобство. Права проверяет сервер на каждый запрос.
- **Видимость итогов — серверная.** Баллы руководителя, комментарий и процент премии до публикации **не приходят** сотруднику в ответе. UI обязан обработать их отсутствие («🔒 после публикации»), а не скрывать присутствующее поле. Никогда не рисуется то, чего нет в ответе.
- Администратор вне подразделения: `GET /users/me` отдаёт `departmentId: null`; для него доступны только справочники и профиль.

Действия: `directory.read`, `directory.manage`, `metric.manage`, `period.read`, `period.create`, `period.publish`,
`review.self.write`, `review.score`, `review.return`, `user.job_title.change`, `results.read.own`,
`results.read.department`, `results.export`, `user.manage`.

## 7. Ошибки

Любой не-2xx ответ — конверт `{ error, code, message, meta }`; `meta.requestId` — идентификатор для поддержки.

| Сигнал | Реакция |
| --- | --- |
| 401 | `baseQuery` очищает `kpi_token` и **жёстко** редиректит на `/login` (сбрасывает кэш, следующий пользователь не видит чужих данных). Исключение — `authLogin`: 401 там ответ экрана |
| 403 `auth.account_disabled` | то же, `/login?reason=disabled` |
| 403 прочее, 404 | пустое/«не найдено» состояние; недоступное и несуществующее неразличимы |
| 409 `*.version_conflict` | баннер, см. §5 |
| 422 | ошибки под полями (`meta.issues`) |
| 5xx, сеть | экран/тост «сервер недоступен», кнопка «повторить»; не «проверьте сеть», если ответил сервер |

Текст пользователю — только `t('errors:<code>', meta)`; `message` сервера (английский) не показывается.
Хелперы в `shared/lib/api-error`: `parseApiError`, `isServerError`, `errorMessage`, `useErrorToast` (тост
с коротким `requestId`). Новый код ошибки сервера = новая строка в `errors.json` обеих локалей.
Границы ошибок рендера: корень (`RootErrorBoundary`) и страница (`errorElement` под оболочкой: меню остаётся).

## 8. Инварианты

| № | Правило |
| --- | --- |
| **FE-INV-1** | Серверное значение живёт в кэше RTKQ и нигде больше; копия в Redux-слайсе, контексте или `useState` — баг. Черновик формы — не копия, а несохранённый ввод |
| **FE-INV-2** | Ровно один `createApi` (`shared/api/baseApi`); теги — только из его `tagTypes`; межсущностные инвалидации §5 выполняются |
| **FE-INV-3** | Маршруты без бизнес-логики: loader только перенаправляет и предзагружает; оверлеи (панель редактора, диалог создания) — search params; в URL только id |
| **FE-INV-4** | `fetch` — только `baseQuery`; в компонентах и фичах его нет |
| **FE-INV-5** | Недоступное действие отсутствует в DOM; роль в коде не упоминается |
| **FE-INV-6** | **Формула премии на клиенте не авторитетна.** Итоговый процент и баллы приходят с сервера. Предпросмотр («Расчёт премии N%» при заполнении формы) считает `@kpi/scoring`, помечается «предварительно», а после сохранения заменяется ответом сервера. Своей реализации формулы в `apps/web` нет |
| **FE-INV-7** | Переводится интерфейс, а не содержимое: названия метрик, критериев, проектов, комментарии не проходят через `t()` |
| **FE-INV-8** | Опубликованный период — только чтение: формы блокируются по флагу периода из ответа, а не по догадке |
| **FE-INV-9** | Нет `dangerouslySetInnerHTML`; пользовательский текст рендерится как текст |

## 9. Запрещено

❌ второй `createApi` / стор с серверными данными · ❌ `useSelector` по серверным данным · ❌ `fetch` вне `baseQuery` ·
❌ роль (`manager`, `admin`) в условиях рендера · ❌ `disabled` вместо отсутствия · ❌ формула и округление в
`apps/web` · ❌ показ чужих/необработанных баллов до публикации · ❌ `dangerouslySetInnerHTML` · ❌ хардкод строк
интерфейса и кодов ошибок · ❌ одноразовые цвета вне токенов `App.css` · ❌ второй UI-kit · ❌ `npm install` внутри
`apps/web` · ❌ импорт `apps/api` · ❌ правка `src/shared/api/generated` руками · ❌ `eslint-disable` для границ.

## 10. i18n

Пространства имён (`src/shared/i18n/locales/{ru,en}/<ns>.json`): `common`, `errors`, `auth`, `metrics`,
`periods`, `team`, `reviews` (общие подписи статусов), `selfAssessment`, `result`, `directories`, `profile`. Базовая локаль `ru`
(`fallbackLng: 'ru'`, `supportedLngs: ['ru','en']`), `document.documentElement.lang` следует за языком.
Ресурсы собираются при сборке из `locales/*/*.json` (`import.meta.webpackContext`), без сети и без регистрации в коде. `npm run check-locales` требует одинаковый набор ключей
во всех локалях и пространствах — запускается в `npm run check`. `shared/ui/dialog` использует
`common:actions.close`: ключ обязателен. Строки с числами — через `t` с `count`, даты — `date-fns` с локалью.

## 11. Состояния экрана

Каждый экран с данными обязан показать все пять, словами и единственным действием (`shared/ui/StateMessage`):

| Состояние | Требование |
| --- | --- |
| Загрузка | `Skeleton` формы страницы, не спиннер на весь экран |
| Пусто | что это и как заполнить («Метрик пока нет» + действие, если есть право) |
| Ошибка | `role="alert"`, повтор; `requestId` в тосте |
| Только чтение | период опубликован: поля неактивны, баннер «Период опубликован», кнопок изменения нет |
| Нет доступа / не найдено | один экран; guard не раскрывает структуру раздела |

Плюс **конфликт версий** (§5) и **ожидание публикации** у сотрудника («результат появится после публикации»).

## 12. Адаптивность и доступность

Минимум: вёрстка без горизонтального скролла от 360 px; таблица команды на узком экране перестраивается в
список карточек; клавиатурный путь для форм (Enter в поле балла — к следующему); видимый фокус (`--ring`);
`prefers-reduced-motion` отключает анимации (уже в `App.css`); роль `alert/status` у сообщений; поля с
`label`; цель касания ≥ 36 px; контраст по токенам. Поле поиска не меньше 16 px (без зума на iOS).
