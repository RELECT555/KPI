// DEFERRED: заменить типами из сгенерированного клиента (npm run codegen-api), когда api отдаст эти операции.
// Оценка сотрудника глазами РУКОВОДИТЕЛЯ: в ответе есть баллы руководителя. Сотруднику сервер их не отдаёт
// (INV-3), поэтому у сотрудника отдельный срез и отдельный ответ (`entities/review`).

export type ReviewStatus = 'draft' | 'submitted' | 'reviewed';
export type ItemSize = 'S' | 'M' | 'L';
export type CriterionKind = 'fixed' | 'manual';

/** Позиция оценки: один критерий заданного типа или одна позиция сотрудника в ручном. */
export interface ReviewItem {
  id: string;
  criterionId: string;
  criterionTitle: string;
  kind: CriterionKind;
  /** Название позиции; для заданного критерия совпадает с названием критерия. */
  title: string;
  projectName: string | null;
  size: ItemSize | null;
  /** Вес позиции, считает сервер (у незаполненной ручной позиции 0). Нормируется на сумму. */
  weight: number;
  /** `null` — не заполнено. Ноль — заполненный балл. */
  selfScore: number | null;
  managerScore: number | null;
}

export interface ReviewMetric {
  id: string;
  title: string;
  items: ReviewItem[];
}

export interface ManagerReview {
  id: string;
  periodId: string;
  employeeId: string;
  employee: {
    id: string;
    displayName: string;
    jobTitle: { id: string; name: string };
    /** `version` пользователя: нужна для смены должности. */
    version: number;
  };
  status: ReviewStatus;
  version: number;
  /** Флаг из ответа, а не догадка (FE-INV-8): опубликованный квартал — только чтение. */
  periodStatus: 'active' | 'published';
  /** Почему нельзя ставить баллы сейчас: ручной критерий, а самооценка не отправлена. */
  scoringLocked: 'self_not_submitted' | null;
  selfComment: string;
  managerComment: string;
  /** Причина возврата на доработку; чистится при следующей отправке. */
  returnComment: string | null;
  metrics: ReviewMetric[];
  /** Процент по баллам руководителя; считает сервер, `null` — ничего не оценено. */
  percent: number | null;
}

export interface ScoresPatch {
  reviewId: string;
  version: number;
  managerComment: string;
  /** `score: null` — очистить балл. */
  scores: Array<{ itemId: string; score: number | null }>;
}

export interface VersionedReview {
  reviewId: string;
  version: number;
}

export interface ReturnInput extends VersionedReview {
  reason: string;
}
