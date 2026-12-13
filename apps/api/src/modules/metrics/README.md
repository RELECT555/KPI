# metrics

Метрики и критерии подразделения: назначение по должностям, тип критериев метрики («Текст» / «Список» = `source` ручного критерия-контейнера; прежние заданные критерии с весом остаются только для чтения), порядок, сброс ответов с подтверждением (INV-8).

- **Таблицы:** `metrics`, `metric_job_titles`, `criteria`. deps: `departments`, `directories`, `periods`.
- **Порты:** `ReadAssignedMetrics` (`forJobTitle`, `listForDepartment`) — метрики с критериями, DTO. Пусто в назначении = вся команда. Архивные метрики и критерии не отдаются.
- **Действия:** `metric.manage` (чтение и запись).
- **Маршруты:** `metricsList`, `metricsSummary`, `metricsGet`, `metricsCreate` (I), `metricsUpdate` (V R), `metricsDelete` (V R), `criteriaCreate` (I R), `criteriaUpdate` (V R), `criteriaDelete` (V R), `criteriaReorder` (V).
- **Точки расширения:** вызывает `MetricChangeListener` (`previewResetInTx` → `applyResetInTx`; реализует `reviews`, фаза 6); использует `PeriodGate` из `periods` и порты `ReadJobTitles`, `ReadProjects` из `directories`.
- **Что сбрасывает ответы** ([бизнес-логика §8](../../../../../docs/product/01-business-logic.md), Q-K4): смена назначения (у тех, для кого она меняется), удаление метрики, добавление и удаление критерия, смена `kind` критерия или источника ручного. Название, описание, вес, привязка проекта — ничего. Запись без реальных изменений ничего не пишет и не сбрасывает.
- **Версии:** `metrics.version` охраняет метрику, назначение и порядок критериев; `criteria.version` — поля критерия. Запись критерия берёт `FOR UPDATE` на строку метрики.
- **Мягкое удаление:** метрики и критерии архивируются (`archived_at`): ответы опубликованных кварталов ссылаются на критерии. Архив освобождает должности и проект.
- **Ошибки:** `metric.{not_found,version_conflict,reset_confirmation_required,job_title_unknown}`, `criterion.{not_found,version_conflict,project_not_found}`; `period.locked` от `periods`.
