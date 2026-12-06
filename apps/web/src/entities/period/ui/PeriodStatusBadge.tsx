import { useTranslation } from 'react-i18next';
import { cn } from '@/shared/lib';
import type { PeriodStatus } from '../model/types';

/** Status of a quarter, always with words: colour alone says nothing (02-visual-system §1). */
export function PeriodStatusBadge({ status, className }: { status: PeriodStatus; className?: string }) {
  const { t } = useTranslation('periods');
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium',
        status === 'published' ? 'bg-success/10 text-success' : 'bg-primary-subtle text-primary-hover',
        className,
      )}
    >
      {t(`status.${status}`)}
    </span>
  );
}
