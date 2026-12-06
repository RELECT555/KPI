// DEFERRED: заменить типами из сгенерированного клиента (npm run codegen-api), когда api отдаст эти операции.
// Форма ответа `reviewsList` выведена из docs/backend/04-contracts.md §6: «команда: статус, прогресс, процент по баллам руководителя».

export type ReviewStatus = 'draft' | 'submitted' | 'reviewed';

export interface JobTitleRef {
  id: string;
  name: string;
}

/** Строка команды: сотрудник и его оценка в квартале. */
export interface TeamMember {
  reviewId: string;
  employeeId: string;
  displayName: string;
  jobTitle: JobTitleRef;
  status: ReviewStatus;
  /** `draft` после возврата на доработку: статус тот же, смысл другой. */
  returned: boolean;
  /** Сколько позиций получило балл руководителя и сколько их всего. */
  scored: number;
  total: number;
  /** Процент по баллам руководителя; считает сервер. `null` — оценивать нечего. */
  percent: number | null;
}

export type StatusFilter = 'all' | ReviewStatus;

export interface TeamFilters {
  status: StatusFilter;
  q: string;
  /** id должности или `''` — все. */
  jobTitle: string;
}

/** `usersJobTitleSet`: `confirmReset` — подтверждение сброса баллов (INV-8). */
export interface JobTitleChange {
  userId: string;
  jobTitleId: string;
  version: number;
  confirmReset?: boolean;
  /** Квартал и оценка, чей кэш устаревает; в запрос не уходят. */
  periodId: string;
}
