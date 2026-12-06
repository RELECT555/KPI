// DEFERRED: заменить типами из сгенерированного клиента (npm run codegen-api), когда api отдаст эти операции.
//
// Итог «мой результат» (`resultsMe`, docs/backend/04-contracts.md «publications»). До публикации ответ — это
// `{ published: false, reviewStatus }` и больше ничего: ни баллов, ни комментария, ни процента (INV-3).
// После — снимок: процент и разбивка приходят готовыми, клиент их не пересчитывает (FE-INV-6).
import type { ItemSize, ReviewStatus } from '@/entities/review';

export interface PendingResult {
  published: false;
  reviewStatus: ReviewStatus;
}

/** Вклад метрики в итог: `weightPercent` — доля веса метрики в сумме, `contribution` — её часть процента премии. */
export interface MetricResult {
  metricId: string;
  title: string;
  score: number;
  weightPercent: number;
  contribution: number;
}

/** Позиция снимка: заданный критерий или позиция сотрудника из ручного. */
export interface ResultItem {
  criterionId: string;
  metricId: string;
  criterionTitle: string;
  /** Название позиции (ручной критерий со свободным текстом). */
  title: string | null;
  projectName: string | null;
  size: ItemSize | null;
  weight: number;
  selfScore: number | null;
  managerScore: number | null;
}

export interface PublishedResult {
  published: true;
  periodId: string;
  /** Процент премии: взвешенная оценка руководителя (docs/product/01-business-logic.md §5). */
  total: number;
  formulaVersion: string;
  perMetric: MetricResult[];
  items: ResultItem[];
  selfComment: string;
  managerComment: string;
  publishedAt: string;
}

export type MyResult = PendingResult | PublishedResult;
