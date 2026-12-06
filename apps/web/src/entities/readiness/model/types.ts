import type { Readiness } from '@/shared/api/generated/periods';

export type { Readiness };
/** Причины, мешающие публикации, в порядке проверки сервера (docs/backend/04-contracts.md §5). */
export type ReadinessReason = NonNullable<Readiness['reason']>;
