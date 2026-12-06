import { useTranslation } from 'react-i18next';
import { cn } from '@/shared/lib';
import type { ReviewStatus } from '../model/types';

/** Ключ подписи: «возвращено» — это `draft` с причиной возврата, а не отдельный статус сервера. */
export type ReviewBadgeKind = ReviewStatus | 'returned';

const tone: Record<ReviewBadgeKind, string> = {
  reviewed: 'bg-success/10 text-success',
  submitted: 'bg-warning/10 text-warning',
  draft: 'bg-muted text-muted-foreground',
  returned: 'bg-muted text-muted-foreground',
};

/**
 * Статус оценки: цвет всегда с текстом, никогда один цвет (docs/product/02-visual-system.md §1,
 * «Статусы оценки»). Цвет статуса — не акцент.
 */
export function ReviewStatusBadge({ status, returned = false }: { status: ReviewStatus; returned?: boolean }) {
  const { t } = useTranslation('reviews');
  const kind: ReviewBadgeKind = status === 'draft' && returned ? 'returned' : status;
  return (
    <span className={cn('inline-flex h-6 items-center rounded-md px-2 text-xs font-medium', tone[kind])}>
      {t(`status.${kind}`)}
    </span>
  );
}
