// Types of the answers come from the generated client: the backend's DTO is the truth (docs/frontend/01-overview.md §5).
//
// «Мой результат» (`resultsMe`, docs/backend/04-contracts.md «publications»). До публикации ответ — это
// `{ published: false, reviewStatus }` и больше ничего: ни баллов, ни комментария, ни процента (INV-3).
// После — снимок: процент и разбивка приходят готовыми, клиент их не пересчитывает (FE-INV-6).
import type {
  MetricResult,
  PendingResult as PendingResultDto,
  PublishedResult,
  ResultItem,
  TeamResult,
  TeamResultMember,
} from '@/shared/api/generated/results';

/**
 * The generator reads the spec's `const: false` as `boolean` and so loses the discriminant; the narrowing is
 * restored here, once, so `result.published` tells the two answers apart.
 */
export type PendingResult = Omit<PendingResultDto, 'published'> & { published: false };

/** `resultsMe` answer: `metricResult.weightPercent` and `contribution` are decimals (a share of the sum, a part of the percent). */
export type MyResult = PendingResult | PublishedResult;

export type { MetricResult, PublishedResult, ResultItem, TeamResult, TeamResultMember };
