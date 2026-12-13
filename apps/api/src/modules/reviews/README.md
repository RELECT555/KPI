# reviews

Оценки сотрудников за квартал: самооценка, оценка руководителя, завершение и возврат. Процент премии = взвешенная оценка руководителя (`@kpi/scoring`, INV-4).

- **Таблицы:** `reviews` (одна на сотрудника и квартал, статус `draft | submitted | reviewed`, `version`), `review_items` (ответы и баллы: строка на `fixed`-критерий, строка на позицию `manual`: у неё `weight_id`, копия `weight` и автор `added_by` — сотрудник или руководитель), `review_metrics` (метрики, выбранные руководителем для сотрудника; действуют в квартале с планом метрик, в старом квартале набор выводится из должности). deps: `periods`, `metrics`, `directories` (`ReadWeights`), `users`.
- **Порты:** `ReadReviewsForPublication.listForPeriodInTx` — для `publications`; единственное место, где баллы руководителя выходят из модуля (до публикации сотруднику они недоступны, INV-3); `ReadOwnReviewStatus.statusOf` — только статус своей оценки для `resultsMe` до публикации (балла в ответе порта нет).
- **Действия:** `review.self.write`, `review.score`, `review.return`. `results.read.department` объявляет `users`; здесь только ключ для `reviewsList`.
- **Маршруты:** `reviewsList`, `reviewsMine`, `reviewsGet`, `reviewsSelfSave`, `reviewsSelfSubmit`, `reviewsScoresSave`, `reviewsFinish`, `reviewsReturn` (все записи с `version`).
- **Точки расширения:** реализует `PeriodParticipantListener` (пустая оценка на участника), `MetricChangeListener` и `JobTitleChangeListener` (сброс ответов и баллов, INV-8).
- **Правила:**
  - Две модели чтения: сотрудник получает строки без `managerScore`, комментария и процента (колонок нет в запросе сотрудника); руководитель — полные.
  - Блокировка: сначала квартал (`period.locked`, INV-2), потом строка оценки (`FOR UPDATE`); отдел фильтруется в SQL (INV-1), чужое и несуществующее — один 404.
  - Ноль — заполненный балл. Самооценка необязательна: руководитель оценивает и завершает оценку в любом статусе (D-K19), блокировки нет.
  - Позиции `manual` добавляют оба автора. Сотрудник заменяет и удаляет только свои строки (`reviewsSelfSave`), руководитель — свои, полным набором `positions` внутри `reviewsScoresSave`, до баллов в том же запросе. Тот же `weight_id` оставляет копию процента, новый берёт текущий процент справочника; проект не повторяется между авторами.
  - `fixed`-строка создаётся лениво, её `id` детерминирован (`fixedItemId`).
  - Возврат: причина обязательна, баллы и комментарий руководителя очищаются, ответы остаются.
- **Ошибки:** `review.{not_found,version_conflict,self_locked,self_incomplete,scores_incomplete,invalid_state,return_reason_required,item_invalid,criterion_not_assigned}`; `validation.invalid`, `period.locked`, `period.not_found` — общие.

DEFERRED: Q-K4 — сбрасываются только затронутые метрики (`application/extensions/metric-reset.ts`).
