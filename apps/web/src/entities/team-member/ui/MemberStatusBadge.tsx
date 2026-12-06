import { useTranslation } from 'react-i18next';
import { cn } from '@/shared/lib';
import type { TeamMember } from '../model/types';

/**
 * Review status as the manager sees it (02-visual-system §1): colour plus words.
 * `draft` after a return reads «На доработке», before the first submit — «Ждём самооценку».
 */
export function MemberStatusBadge({ status, returned, className }: Pick<TeamMember, 'status' | 'returned'> & { className?: string }) {
  const { t } = useTranslation('team');
  const key = status === 'draft' && returned ? 'returned' : status;
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium whitespace-nowrap',
        status === 'reviewed' && 'bg-success/10 text-success',
        status === 'submitted' && 'bg-warning/10 text-warning',
        status === 'draft' && 'bg-surface-hover text-muted-foreground',
        className,
      )}
    >
      {t(`status.${key}`)}
    </span>
  );
}
