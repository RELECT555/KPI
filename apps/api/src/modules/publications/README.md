# publications

Итоги квартала: проверка готовности, атомарная публикация со снимком, чтение результата из снимка, CSV.

- **Таблицы:** `publication_snapshots` (только дополняется: триггер в миграции `0006`; строка квартала и строка сотрудника, payload jsonb). deps: `periods`, `metrics`, `reviews`, `users`.
- **Порты:** нет — другие модули `publications` не читают.
- **Действия:** `period.publish`, `results.read.own`, `results.export`; `results.read.department` объявляет `users`.
- **Маршруты:** `periodsReadiness`, `periodsPublish` (I V), `resultsMe`, `resultsTeam`, `resultsExport` (CSV).
- **Порядок публикации** ([контракты §5](../../../../../docs/backend/04-contracts.md)): `markPublishedInTx` (исключительная блокировка квартала, `active → published`) → факты → проверка готовности → снимок → запись `published`. Отказ откатывает всё, в том числе статус.
- **INV-3:** до публикации `resultsMe` спрашивает только статус (`ReadOwnReviewStatus`); после — читает свою строку снимка (`employee_id = viewer.id` в SQL).
- **INV-4:** процент и разбивка — только `@kpi/scoring` (`scoreReview`, `breakdownReview`, `FORMULA_VERSION`).
- **Снимок:** метрики и критерии копируются полями, шкала весов не хранится; после публикации чтение идёт только из снимка, смена метрик его не меняет.
- **CSV:** UTF-8 BOM, CRLF, `employee,job_title,status,percent`; ячейки с `= + - @` экранируются (`// DEFERRED: Q-K9`).
- **Ошибки:** `period.{not_found,not_ready}`, `results.not_found`; `period.{already_published,version_conflict}` от `periods`.
