// DEFERRED: заменить типом из сгенерированного клиента (npm run codegen-api), когда api отдаст эти операции.
export type PeriodStatus = 'active' | 'published';

/** Квартал подразделения (docs/backend/02-data-model.md §5). Даты календарные, `YYYY-MM-DD`. */
export interface Period {
  id: string;
  year: number;
  quarter: 1 | 2 | 3 | 4;
  title: string;
  startsOn: string;
  endsOn: string;
  /** Ориентир, ничего не блокирует (Q-K5). */
  deadlineOn: string;
  status: PeriodStatus;
  publishedAt: string | null;
  version: number;
}

export interface PeriodList {
  items: Period[];
  nextCursor: string | null;
}

/** `periodsCreate`: сервер сам считает название, даты и срок (бизнес-логика §6). */
export interface CreatePeriodInput {
  year: number;
  quarter: 1 | 2 | 3 | 4;
}
