# Редактор метрики: режим критериев и быстрое добавление — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** В панели существующей метрики режим критериев выбирается переключателем, критерий добавляется одной строкой, итог весов виден всегда, подвал называет, что не сохранено.

**Architecture:** Три существующих среза web, новых нет. `features/employee-fills` отдаёт переключатель режима и настройку источника вместо галочки; `features/save-criterion` получает компактный вид формы для нового критерия; `widgets/metric-editor/CriteriaList` собирает их. API, права и `@kpi/scoring` не меняются.

**Tech Stack:** React, react-hook-form + zod, RTK Query (codegen), i18next, rstest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-07-metric-editor-criteria-design.md`

## Global Constraints

- Только `apps/web` и `docs/`. Команды из корня репозитория; `npm install` в `apps/*` не запускать.
- Недоступное действие отсутствует в DOM (`Can action="metric.manage"`, `useSettingsLocked()`), не `disabled`.
- Состояние `Toggle` стилизуется по `aria-pressed`; второй UI-kit не добавлять, всё из `@/shared/ui`.
- Слои: `widgets > features > entities > shared`; фича не импортирует другую фичу.
- Тексты — ключи в `apps/web/src/shared/i18n/locales/{ru,en}/metrics.json`, обе локали в одном шаге, порядок ключей одинаковый.
- `CreateMetricForm` и её карточка с галочкой не меняются.
- Коммитов нет: в рабочем дереве `main` лежат чужие незакоммиченные изменения; коммитит пользователь.
- Один тестовый файл: `npm run test -w @kpi/web -- <путь от apps/web>`. В конце: `npm run check`.

## Review Focus

1. Переключение на «Добавляет сотрудник» при уже существующих критериях руководителя → они остаются строками, строки добавления нет (Task 3).
2. Двойной Enter в строке добавления, пока запрос в полёте → один POST (Task 2).
3. Сервер ответил ошибкой на добавление → введённые название и размер остаются в строке (Task 2).
4. Отказ в диалоге сброса при переключении режима → переключатель остаётся в прежнем положении (Task 1).
5. Повторный клик по уже выбранному положению переключателя → запросов нет (Task 1).

---

### Task 1: Переключатель режима критериев (`features/employee-fills`)

**Files:**
- Create: `apps/web/src/features/employee-fills/ui/CriteriaModeSwitch.tsx`
- Create: `apps/web/src/features/employee-fills/ui/EmployeeSourceOption.tsx`
- Create: `apps/web/src/features/employee-fills/ui/useEmployeeFills.ts`
- Delete: `apps/web/src/features/employee-fills/ui/EmployeeFillsToggle.tsx`, `EmployeeFillsToggle.test.tsx`
- Modify: `apps/web/src/features/employee-fills/index.ts`
- Modify: `apps/web/src/entities/metric/ui/EmployeeFillsOption.tsx` (убрать проп `quiet` и его ветки)
- Modify: `apps/web/src/shared/i18n/locales/{ru,en}/metrics.json`
- Test: `apps/web/src/features/employee-fills/ui/CriteriaModeSwitch.test.tsx`

**Interfaces:**
- Produces: `CriteriaModeSwitch({ metricId: string })` — группа из двух `Toggle`; `EmployeeSourceOption({ metricId: string })` — пояснение + галочка источника, рендерит `null`, если manual-критерия нет. Оба возвращают `null` при `locked`, оба внутри `Can action="metric.manage"`, каждый рендерит свой `ResetConfirmDialog`.
- `useEmployeeFills(metricId)` → `{ metric, manual, setMode(on: boolean), setSource(projects: boolean), guard }`: тела `toggle`/`setSource`/`onError` переносятся из `EmployeeFillsToggle` без изменений.

Ключи (после `criteria.title`): `criteria.mode_label` «Кто задаёт критерии» / "Who sets the criteria", `criteria.mode_manager` «Задаю сам» / "I set them", `criteria.mode_employee` «Добавляет сотрудник» / "The employee adds them".

- [ ] **Step 1: Тесты.** Перенести шесть тестов из `EmployeeFillsToggle.test.tsx`, заменив галочку на кнопки группы:

```tsx
const mode = (name: 'Задаю сам' | 'Добавляет сотрудник') => screen.findByRole('button', { name });
const mount = () => renderApp(<><CriteriaModeSwitch metricId="m1" /><EmployeeSourceOption metricId="m1" /></>);

// только критерии руководителя
expect(await mode('Задаю сам')).toHaveAttribute('aria-pressed', 'true');
expect(await mode('Добавляет сотрудник')).toHaveAttribute('aria-pressed', 'false');
expect(screen.queryByRole('checkbox', { name: 'Сотрудник выбирает проект из справочника' })).toBeNull();

// клик «Добавляет сотрудник» → POST с тем же телом, что раньше
expect(calls.find((c) => c.method === 'POST')?.body).toEqual({ kind: 'manual', title: 'Качество работы', description: '', source: 'free' });

// есть manual → «Добавляет сотрудник» нажата, видны текст create.employee_fills_hint и галочка источника; PATCH как раньше
// клик «Задаю сам» → DELETE, 409 → «Сбросить и сохранить» → второй DELETE с confirmReset=true
// без metric.manage и при опубликованном квартале: screen.queryByRole('group', { name: 'Кто задаёт критерии' }) === null
```

Новые (Review Focus 4, 5):

```tsx
test('declining the reset leaves the mode as it was', ...)
// 409 на DELETE → клик «Не менять» → один DELETE, «Добавляет сотрудник» всё ещё aria-pressed="true"

test('clicking the mode that is already on sends nothing', ...)
// metric() без manual → клик «Задаю сам» → calls без POST и DELETE
```

- [ ] **Step 2:** `npm run test -w @kpi/web -- src/features/employee-fills` → FAIL (модуль не найден).
- [ ] **Step 3: Реализация.** `CriteriaModeSwitch`: `<div role="group" aria-label={t('criteria.mode_label')}>` с двумя `<Toggle size="sm" variant="outline">`; `pressed` = наличие manual; `onPressedChange` вызывает `setMode` только если положение меняется; оба `disabled` при `guard.busy`. `EmployeeSourceOption`: абзац `create.employee_fills_hint` (`text-sm text-muted-foreground`) и `Checkbox` + `Label` `create.source_projects`. Барель экспортирует оба компонента.
- [ ] **Step 4:** тот же запуск → PASS. `CriteriaList` пока импортирует удалённое — typecheck чинится в Task 3.

### Task 2: Строка быстрого добавления (`features/save-criterion`)

**Files:**
- Modify: `apps/web/src/features/save-criterion/ui/SaveCriterionForm.tsx`
- Modify: `apps/web/src/shared/i18n/locales/{ru,en}/metrics.json`
- Test: `apps/web/src/features/save-criterion/ui/SaveCriterionForm.test.tsx`

**Interfaces:**
- Produces: `SaveCriterionForm({ metricId, criterionId, onDone?, onSaved?, autoFocus? })`. `onDone` нужен только при правке. `autoFocus?: boolean` — для `criterionId === NEW_CRITERION` по умолчанию `false`, при правке фокус в названии всегда, как сейчас.

Вид при `criterion === undefined` (правка существующего не меняется):
- одна строка `flex flex-wrap items-start gap-2`: `Input` названия без видимой подписи (`aria-label` и `placeholder` = `criterion.quick_placeholder`), `WeightSizePicker`, кнопка-иконка `type="submit"` (`CornerDownLeftIcon`, `variant="default" size="icon"`, `aria-label` = `criterion.add_submit`), ссылка `criterion.more`;
- «Ещё» раскрывает под строкой описание и, если проекты есть, проект; до нажатия их нет в DOM;
- кнопки «Готово» нет; ошибки полей под строкой, как сейчас;
- повторная отправка при `busy` игнорируется (`if (busy) return` в `save`), кнопка `disabled={busy}`.

Ключи: `criterion.quick_placeholder` «Новый критерий» / "New criterion", `criterion.more` «Ещё» / "More". Удалить `criterion.close`, `criterion.add_description` остаётся для правки.

- [ ] **Step 1: Тесты.** В существующих тестах нового критерия заменить `findByLabelText('Название критерия')` на `findByRole('textbox', { name: 'Новый критерий' })`; `submit()` остаётся (`aria-label` «Добавить критерий»). Добавить:

```tsx
test('Enter in the title saves the criterion', ...)
// ввести «Сроки», нажать M, fireEvent.submit(form) → POST { kind: 'fixed', title: 'Сроки', description: '', weight: 15, projectId: null }

test('a second submit while the first is in flight sends one POST', ...)
// обработчик POST с отложенным ответом; два клика submit() подряд → calls.filter(POST).length === 1

test('a failed save keeps what was typed', ...)
// POST → 500; поле названия всё ещё 'Сроки', M всё ещё aria-pressed="true"

test('description and project wait behind "More"', ...)
// queryByLabelText('Описание') === null, queryByLabelText('Проект') === null → клик «Ещё» → оба есть

test('there is no Done button and the row does not take focus on its own', ...)
// queryByRole('button', { name: 'Готово' }) === null; document.activeElement !== поле названия
// с autoFocus: поле названия в фокусе
```

- [ ] **Step 2:** `npm run test -w @kpi/web -- src/features/save-criterion` → FAIL.
- [ ] **Step 3:** Реализовать по блоку «Вид» выше.
- [ ] **Step 4:** тот же запуск → PASS.

### Task 3: Сборка в `CriteriaList`, итог, подвал, документация

**Files:**
- Modify: `apps/web/src/widgets/metric-editor/ui/CriteriaList.tsx`
- Modify: `apps/web/src/shared/i18n/locales/{ru,en}/metrics.json`
- Modify: `docs/frontend/02-structure.md` (строки `save-criterion`, `employee-fills` в таблице фич)
- Test: `apps/web/src/widgets/metric-editor/ui/MetricEditor.test.tsx`, `apps/web/src/pages/metrics/ui/MetricsPage.test.tsx`

**Interfaces:**
- Consumes: `CriteriaModeSwitch`, `EmployeeSourceOption` (Task 1); `SaveCriterionForm` с `autoFocus` (Task 2).

Поведение `CriteriaList`:
- заголовок секции — строка `flex flex-wrap items-center justify-between gap-3`: `h3` и `CriteriaModeSwitch`;
- `editing` хранит только id правимого критерия; значение `'new'`, кнопка `add`, `StateMessage` пустого списка и `scrollIntoView` удаляются;
- режим «Задаю сам» (`!employeeFills`), при `!locked` и `Can metric.manage`: последним `li` списка всегда стоит `<SaveCriterionForm key={round} criterionId={NEW_CRITERION} autoFocus={round > 0} onSaved={() => setRound((r) => r + 1)} />` на той же мягкой подложке `panel`;
- режим «Добавляет сотрудник»: `EmployeeSourceOption` вместо строки добавления; строки критериев руководителя, если есть, остаются;
- итог «Заданные веса N%» справа под списком: всегда в режиме «Задаю сам» (включая `0%`), в режиме сотрудника — только при `criteria.length > 0`;
- список (`ul`) не рендерится, если в нём нет ни строк, ни строки добавления.

Ключи: `save.unsaved` → «Основное не сохранено» / "Details not saved". Удалить `criteria.add`, `criteria.empty_title`, `criteria.empty_description`.

- [ ] **Step 1: Тесты `MetricEditor.test.tsx`.** Заменить тесты «adds a criterion in place; the add form closes with Done», «adding a criterion keeps the optional description behind a link…», «a metric the employee fills: the box is ticked…», «a metric with the manager's criteria: the box is off…» на:

```tsx
test('the add row is always there: two criteria in a row, focus returns to the title', ...)
// findByRole('textbox', { name: 'Новый критерий' }) сразу, без кликов
// ввести «Третий», S, submit → POST; после него поле пустое и document.activeElement === поле
// ввести «Четвёртый», M, submit → calls.filter(POST).length === 2

test('an empty metric shows the add row and a zero total, no empty-state message', ...)
// metric({ criteria: [] }) → textbox «Новый критерий» есть; getByText('Заданные веса') рядом с '0%'; queryByText('Критериев пока нет') === null

test('employee mode: the switch is on it, no add row, the hint and the source box are shown', ...)
// metric({ criteria: [manual()] }) → «Добавляет сотрудник» aria-pressed="true"; queryByRole('textbox', { name: 'Новый критерий' }) === null;
// checkbox «Сотрудник выбирает проект из справочника» есть; queryByText('Ручное заполнение') === null

test('employee mode keeps the manager\'s criteria as rows and their total', ...)
// metric({ criteria: [criterion({ id: 'c1', title: 'Первый', weight: 30 }), manual()] }) → getByText('Первый'), '30%' в итоге, textbox «Новый критерий» отсутствует

test('the footer says what is unsaved', ...)
// изменить «Название» → findByText('Основное не сохранено')
```

В тесте «a published quarter…» добавить: `queryByRole('textbox', { name: 'Новый критерий' }) === null` и `queryByRole('group', { name: 'Кто задаёт критерии' }) === null`. В `MetricsPage.test.tsx` поправить ожидания, опирающиеся на «Добавить критерий» как кнопку открытия формы, «Готово» и «Не сохранено».

- [ ] **Step 2:** `npm run test -w @kpi/web -- src/widgets/metric-editor src/pages/metrics` → FAIL.
- [ ] **Step 3:** Реализовать `CriteriaList` по блоку «Поведение», обновить ключи в обеих локалях.
- [ ] **Step 4:** тот же запуск → PASS.
- [ ] **Step 5: Документация.** В `docs/frontend/02-structure.md`: `save-criterion` — «…новый критерий — строкой в конце списка (название, размер, Enter), описание и проект за ссылкой „Ещё“»; `employee-fills` — «переключатель режима „Задаю сам / Добавляет сотрудник“ у существующей метрики…» вместо «галочка…».
- [ ] **Step 6:** `npm run check` из корня → без ошибок (typecheck, lint, boundaries, тесты, неиспользуемые ключи локалей).
- [ ] **Step 7: Проверка в браузере** на моковом сервере (`npm run dev:mock -w @kpi/web`, не на `:3000` — там настоящая база): открыть метрику, добавить два критерия с клавиатуры, переключить режим туда и обратно, сузить панель до телефона; снимок экрана пользователю.
