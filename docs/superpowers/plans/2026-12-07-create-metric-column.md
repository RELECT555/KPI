# Создание метрики одной колонкой — план реализации

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Создание метрики — одна колонка в боковой панели (название, назначение, критерии строками, одна кнопка «Создать метрику»); до нажатия ничего не сохраняется.

**Architecture:** Новый срез `features/create-metric` с формой на react-hook-form (`useFieldArray` для строк критериев). Отправка на клиенте: `metricsCreate`, затем `criteriaCreate` по строкам по порядку. Правка существующих метрик и критериев не меняется; ветка создания из `SaveMetricForm` и `autoAdd` из панели удаляются.

**Tech Stack:** React, react-hook-form + zod, RTK Query (`entities/metric/api`), rstest + Testing Library (`tests/harness.tsx`), i18next (ru/en).

**Spec:** [docs/superpowers/specs/2026-12-07-create-metric-column-design.md](../specs/2026-12-07-create-metric-column-design.md)

## Global Constraints

- Все пути ниже — от `apps/web/`. Команды запускать из `apps/web/`; тест: `npx rstest <путь>`, типы: `npm run typecheck`, границы слоёв: `npx eslint src`.
- Слои web: `app > pages > widgets > features > entities > shared`; срез `features/*` не импортирует другой `features/*`.
- Недоступное действие отсутствует в DOM (`<Can action="metric.manage">`, `useSettingsLocked()`), не `disabled`-кнопка вместо него.
- Формула премии не затрагивается (INV-4): сумма весов на экране — подсказка. Ноль — заполненное значение: проверять `=== undefined`/`Number.isFinite`, не falsy.
- Название метрики и критерия ≤ 100 символов; вес заданного критерия — число 1–100, не более 3 знаков после запятой, запятая — десятичный разделитель.
- Тексты — через `t()`; ключи добавлять в `shared/i18n/locales/ru/metrics.json` и `en/metrics.json` одновременно.
- В рабочем дереве есть чужие незакоммиченные правки тех же файлов (`SaveMetricForm`, `MetricEditor`, `CriteriaList`, `metrics.json`, тесты): **не коммитить** без запроса пользователя, не откатывать и не переформатировать чужие строки.
- API и `docs/backend` не меняются; новых зависимостей нет.

## Review Focus

- Двойной клик по «Создать метрику» — создаётся одна метрика и один набор критериев (кнопка недоступна, пока идёт отправка).
- Название из 101 символа и строка критерия из 101 символа — отказ в своём поле, в сеть ничего не уходит.
- Вес 0, 101, `1,2345` и «abc» — отказ в строке критерия; `12,5` уходит как `12.5`.
- Сумма заданных весов больше 100% — предупреждение, но создание не блокируется (как в `SaveCriterionForm`).
- Сбой на втором критерии — метрика и первый критерий остаются, панель открывает редактор этой метрики, тост называет несохранённый критерий.
- Список должностей не загрузился — видны сообщение и «Повторить»; форма остаётся рабочей (пустое назначение = вся команда).

---

### Task 1: Общие хелперы веса

**Files:**
- Modify: `src/entities/metric/lib/weights.ts`, `src/entities/metric/index.ts`
- Modify: `src/features/save-criterion/ui/SaveCriterionForm.tsx` (убрать локальные `MAX_DECIMALS`, `parseWeight`, `decimalsOf`, проверку веса в `superRefine`)
- Test: `src/entities/metric/lib/weights.test.ts`

**Interfaces:**
- Produces (из `@/entities/metric`):
  - `parseWeight(raw: string): number` — `Number(raw.trim().replace(',', '.'))`.
  - `weightErrorOf(raw: string): 'weight_required' | 'weight_range' | 'weight_precision' | undefined` — пустая строка или не число → `weight_required`; <1 или >100 → `weight_range`; больше 3 знаков после запятой → `weight_precision`; иначе `undefined`.

- [ ] **Step 1: Failing tests** в `weights.test.ts`: `weightErrorOf('')`, `('abc')` → `weight_required`; `('0')`, `('101')` → `weight_range`; `('1,2345')` → `weight_precision`; `('12,5')`, `('1')`, `('100')` → `undefined`; `parseWeight('12,5') === 12.5`.
- [ ] **Step 2:** `npx rstest src/entities/metric/lib/weights.test.ts` — FAIL (нет экспорта).
- [ ] **Step 3:** Реализовать обе функции в `weights.ts`, экспортировать из `index.ts`.
- [ ] **Step 4:** В `SaveCriterionForm` заменить локальные хелперы импортом; в `superRefine` для `fixed` вызвать `weightErrorOf(value.weight)` и добавить issue на `['weight']` с тем же сообщением.
- [ ] **Step 5:** `npx rstest src/entities/metric src/features/save-criterion` — PASS; `npm run typecheck` — без ошибок.

---

### Task 2: Срез `features/create-metric`

**Files:**
- Create: `src/entities/directory/ui/JobTitleToggles.tsx` (+ экспорт из `src/entities/directory/index.ts`)
- Create: `src/features/create-metric/ui/CreateMetricForm.tsx`, `src/features/create-metric/index.ts`
- Modify: `src/features/save-metric/ui/SaveMetricForm.tsx` — блок «Кому назначена» заменить на `JobTitleToggles` (поведение прежнее)
- Modify: `src/shared/i18n/locales/ru/metrics.json`, `en/metrics.json`
- Test: `src/features/create-metric/ui/CreateMetricForm.test.tsx`

**Interfaces:**
- Consumes: `parseWeight`, `weightErrorOf`, `formatWeight`, `useMetricsCreateMutation`, `useCriteriaCreateMutation`, `useMetricsSummaryQuery`, `useWeightScaleGetQuery` (`@/entities/directory`), `useSettingsLocked`, `CriterionInput`; `Can`; `useErrorToast`; `Toggle`, `Input`, `Button`, `Label`, `NativeSelect`.
- Produces:
  - `JobTitleToggles(props: { value: string[]; onChange: (ids: string[]) => void; disabled?: boolean })` — загрузка: `Skeleton`; ошибка: `StateMessage` + «Повторить» (`form.job_titles_failed`, `form.retry`); иначе ряд `Toggle` с галочкой у выбранных. Подпись «Кому назначена» и подсказку рисует вызывающий.
  - `CreateMetricForm(props: { onDone: () => void; onPartial: (metricId: string) => void; onCancel: () => void })`; `onDone` — всё сохранено, `onPartial(id)` — метрика создана, но критерий не сохранён, `onCancel` — кнопка «Отмена».
- Форма: значения `{ title: string; jobTitleIds: string[]; criteria: Array<{ kind: 'fixed' | 'manual'; title: string; weight: string; source: 'free' | 'projects' }> }`; стартовые значения — пустое название, `[]`, одна пустая строка `fixed`.
- Новые ключи `metrics.create.*`: `criteria_label` «Критерии», `criterion_title` «Название критерия», `criterion_weight` «Вес», `add_manual` «Ручное заполнение», `remove` «Убрать критерий «{{title}}»», `submit` «Создать метрику», `cancel` «Отмена», `manual_hint` (подпись `S 10 · M 15 · L 20` строится из `criterion.sizes_inline`), `partial` «Метрика создана, но критерий «{{title}}» не сохранён. Остальное можно добавить здесь.»; `metrics.form.error.criteria_required` «Добавьте хотя бы один критерий.»; en-эквиваленты. Переиспользуются: `form.title`, `form.assignment`, `form.assignment_hint`, `form.error.*`, `save.created`, `criterion.source.*`, `criterion.weight_total_*`, `criterion.weight_normalised`.

- [ ] **Step 1: Failing tests** в `CreateMetricForm.test.tsx` (`renderApp` + `stubApi`, база: `GET /access/me` с `MANAGER`, `GET /job-titles`, `GET /projects`, `GET /weight-scale`, `GET /metrics/summary` с `summary()`; `POST /metrics` отвечает `metric({ id: 'm9', criteria: [] })`, `POST /metrics/m9/criteria` — `criterion(...)`):
  - `creates the metric, then its criteria in row order, then closes` — два критерия (`Срок` 30, `Дефекты` 30): запросы идут в порядке `POST /metrics`, `POST /metrics/m9/criteria` ×2; тело первого запроса `{ title, description: '', jobTitleIds: [] }`; тела критериев `{ kind: 'fixed', title, description: '', weight: 30 }`; `onDone` вызван один раз, `onPartial` — ни разу.
  - `sends the chosen job titles` — выбран «Разработчик» → `jobTitleIds: ['j1']`.
  - `without any criterion nothing is sent and the form says why` — «Добавьте хотя бы один критерий.», ни одного `POST`.
  - `a row with a weight but no title is refused in that row` — alert у строки, в сеть ничего не уходит.
  - `a trailing blank row appears by itself and is never sent` — после ввода названия в последней строке строк на одну больше; в `POST` только заполненные.
  - `refuses bad titles and weights` (по таблице: название 101 символ, вес `0`, `101`, `1,2345`, `abc`) — отказ, `POST` нет.
  - `a comma is a decimal separator: 12,5 is sent as 12.5`.
  - `a manual row sends its source and no weight` — `{ kind: 'manual', title, description: '', source: 'projects' }`, поля веса в строке нет, видна подпись из шкалы `S 10 · M 15 · L 20`.
  - `shows the sum: 40 already in the department plus 35 typed leaves 25 %`; `a sum over 100 % is a warning and does not block the save`.
  - `a failing second criterion keeps the metric: onPartial(id) and a toast naming it` — второй `POST …/criteria` → 500; `onPartial('m9')`, `onDone` не вызван.
  - `a double click on the button creates one metric` — два клика подряд → ровно один `POST /metrics`.
  - `a failing job-titles list shows a retry and the form still works`.
  - `without metric.manage or in a published quarter there is no form`: нет кнопки «Создать метрику» и полей.
- [ ] **Step 2:** `npx rstest src/features/create-metric` — FAIL (модуля нет).
- [ ] **Step 3: `JobTitleToggles`** — вынести разметку из `SaveMetricForm` (Skeleton / StateMessage / ряд `Toggle`), `SaveMetricForm` использует её через `Controller`; тесты `save-metric` остаются зелёными.
- [ ] **Step 4: Схема zod** в `CreateMetricForm.tsx`: `title` 1–100 после `trim`; `criteria` строки; `superRefine`: «заполненная» строка — непустое `title.trim()` или (для `fixed`) непустой `weight`; при отсутствии заполненных — issue `['criteria']` `criteria_required`; для каждой заполненной — `title_required`/`title_too_long` на `['criteria', i, 'title']` и `weightErrorOf` на `['criteria', i, 'weight']` для `fixed`. Пустые строки отбрасываются при отправке; порядок критериев — порядок строк.
- [ ] **Step 5: Строки.** `useFieldArray`; эффект держит в конце ровно одну пустую `fixed`-строку (добавляет, когда последняя заполнена). Крестик у каждой строки, кроме последней пустой, с `aria-label` `create.remove`. Ссылка «Ручное заполнение» (`Button variant="link" size="sm"`) добавляет manual-строку: название, `NativeSelect` источника (`criterion.source.free/projects`), приглушённая подпись шкалы вместо поля веса. Enter в строке не отправляет форму, а переносит фокус на название следующей строки.
- [ ] **Step 6: Сумма.** Под списком: если в сводке `manualCount > 0` или есть manual-строка — `criterion.weight_normalised`; иначе из `summary.fixedWeightTotal + Σ введённых валидных весов` — `weight_total_exact/under/over` (над 100 — класс `text-warning`). Без полосы.
- [ ] **Step 7: Отправка.** `await create({ body: { title: trimmed, description: '', jobTitleIds } }).unwrap()`; затем по строкам `criteriaCreate({ id: metric.id, body })` последовательно. Сбой метрики → `notifyError`, форма остаётся. Сбой критерия → `notifyError`, тост `create.partial` с названием, `onPartial(metric.id)`, цикл останавливается. Успех → `toast.success(t('save.created'))`, `onDone()`. Кнопка в `Can action="metric.manage"`, не рисуется при `useSettingsLocked()`; недоступна, пока идёт отправка; название в фокусе при открытии.
- [ ] **Step 8:** `npx rstest src/features/create-metric src/features/save-metric` — PASS; `npm run typecheck`; `npx eslint src/features src/entities` — без ошибок границ.

---

### Task 3: Подключение к панели, удаление старой ветки, документация

**Files:**
- Modify: `src/widgets/metric-editor/ui/MetricEditor.tsx`, `src/widgets/metric-editor/ui/CriteriaList.tsx`
- Modify: `src/features/save-metric/ui/SaveMetricForm.tsx`, `src/features/save-metric/index.ts`
- Modify: `src/shared/i18n/locales/ru/metrics.json`, `en/metrics.json` (удалить `save.create`)
- Modify tests: `src/widgets/metric-editor/ui/MetricEditor.test.tsx`, `src/pages/metrics/ui/MetricsPage.test.tsx`, `src/features/save-metric/ui/SaveMetricForm.test.tsx`
- Modify: `../../docs/frontend/02-structure.md` (строка 75 — добавить `create-metric` в список features; в таблице features после `save-metric` — строка `create-metric`: «создать метрику одной колонкой: название, назначение, критерии строками; метрика и критерии сохраняются одной кнопкой», право `metric.manage`, операции `metricsCreate` + `criteriaCreate`; строку `save-metric` переформулировать на «изменить метрику»)

**Interfaces:**
- Consumes: `CreateMetricForm` из Task 2. `MetricEditor` для `id === NEW_METRIC` рисует `CreateMetricForm` с `onDone={onClose}`, `onPartial={onCreated}`, `onCancel={onClose}`; для существующей метрики — как раньше.
- Удаляется: ветка `metric === undefined` в `SaveMetricForm` (создание), пропсы `onCreated`-связка `createdId`/`autoAdd` в `MetricEditor` и `CriteriaList`, ключ `save.create`. `NEW_METRIC` остаётся экспортом `save-metric` (панель использует его для `?metric=new`).

- [ ] **Step 1: Failing tests (обновить).**
  - `MetricsPage.test`: `create flow: the button opens the panel via ?metric=new, one button creates the metric with its criteria and closes the panel` — после «Создать метрику» параметр `metric` исчез из URL, ушли `POST /metrics` и `POST …/criteria`; `partial create opens the editor of the new metric` — сбой критерия оставляет `?metric=<id>`.
  - `MetricEditor.test`: `a new metric shows the column form with the criteria rows and no delete button`.
  - `SaveMetricForm.test`: удалить тест создания (`creates a metric: …`) и его остатки; остальные тесты без изменений.
- [ ] **Step 2:** `npx rstest src/pages/metrics src/widgets/metric-editor src/features/save-metric` — новые проверки FAIL.
- [ ] **Step 3:** Подключить `CreateMetricForm` в `MetricEditor`; убрать `createdId`/`setCreatedId`/`autoAdd` и ссылку на них; из `CriteriaList` убрать `autoAdd` и связанный эффект; из `SaveMetricForm` убрать создание (`!metric`-ветки, `useMetricsCreateMutation`, `save.create`), оставить правку.
- [ ] **Step 4:** Удалить `save.create` в обоих `metrics.json`; убедиться, что нигде не осталось: `npx eslint src` и поиск `save.create`/`autoAdd` по `src` — пусто.
- [ ] **Step 5:** Обновить `docs/frontend/02-structure.md` как описано выше.
- [ ] **Step 6: Проверка целиком.** `npm run typecheck`; `npx rstest` (вся сьюта; ранее падавшие метричные тесты — только если падают из-за этой задачи); `npx eslint src`. Затем в браузере (`npm run dev:mock -w @kpi/web`, вход `manager@kpi.local`): `/admin/metrics` → «Новая метрика» — колонка выглядит как эскиз в спецификации; ввести название и два критерия, создать; убедиться, что панель закрылась и метрика на доске с критериями; открыть панель в ширине 375 px.
