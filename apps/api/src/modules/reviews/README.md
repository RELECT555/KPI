# reviews

Оценки сотрудников за квартал: самооценка, оценка руководителя, завершение и возврат. Процент премии = взвешенная оценка руководителя (`@kpi/scoring`, INV-4).

- **Таблицы:** `reviews` (одна на сотрудника и квартал, статус `draft | submitted | reviewed`, `version`), `review_items` (ответы и баллы: строка на `fixed`-критерий, строка на позицию `manual`). deps: `periods`, `metrics`, `directories`, `users`.
- **Порты:** `ReadReviewsForPublication.listForPeriodInTx` — для `publications`; единственное место, где баллы руководителя выходят из модуля (до публикации сотруднику они недоступны, INV-3); `ReadOwnReviewStatus.statusOf` — только статус своей оценки для `resultsMe` до публикации (балла в ответе порта нет).
- **Действия:** `review.self.write`, `review.score`, `review.return`. `results.read.department` объявляет `users`; здесь только ключ для `reviewsList`.
- **Маршруты:** `reviewsList`, `reviewsMine`, `reviewsGet`, `reviewsSelfSave`, `reviewsSelfSubmit`, `reviewsScoresSave`, `reviewsFinish`, `reviewsReturn` (все записи с `version`).
- **Точки расширения:** реализует `PeriodParticipantListener` (пустая оценка на участника), `MetricChangeListener` и `JobTitleChangeListener` (сброс ответов и баллов, INV-8).
- **Правила:**
  - Две модели чтения: сотрудник получает строки без `managerScore`, комментария и процента (колонок нет в запросе сотрудника); руководитель — полные.
  - Блокировка: сначала квартал (`period.locked`, INV-2), потом строка оценки (`FOR UPDATE`); отдел фильтруется в SQL (INV-1), чужое и несуществующее — один 404.
  - Ноль — заполненный балл. Руководитель оценивает `manual`-позиции только после отправки самооценки; для чисто `fixed`-набора — и в черновике.
  - `fixed`-строка создаётся лениво, её `id` детерминирован (`fixedItemId`).
  - Возврат: причина обязательна, баллы и комментарий руководителя очищаются, ответы остаются.
- **Ошибки:** `review.{not_found,version_conflict,self_locked,self_incomplete,self_not_submitted,scores_incomplete,invalid_state,return_reason_required,item_invalid,criterion_not_assigned}`; `validation.invalid`, `period.locked`, `period.not_found` — общие.

DEFERRED: Q-K1 — разбор `manual` и `fixed` опирается на допущение из бизнес-логики §4.2 (`domain/sheet.ts`).
DEFERRED: Q-K4 — сбрасываются только затронутые метрики (`application/extensions/metric-reset.ts`).
