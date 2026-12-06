import { useTranslation } from 'react-i18next';
import { ConfirmDialog } from '@/shared/ui';
import type { ResetGuard } from '../model/useResetGuard';

/**
 * "This will reset employees' answers" (INV-8, docs/product/01-business-logic.md §8).
 * The manager sees the numbers before the write and confirms explicitly.
 */
export function ResetConfirmDialog({ guard }: { guard: ResetGuard }) {
  const { t } = useTranslation('metrics');
  const affected = guard.pending;
  return (
    <ConfirmDialog
      open={affected !== undefined}
      onOpenChange={(open) => {
        if (!open) guard.cancel();
      }}
      title={t('reset.title')}
      description={
        affected
          ? t('reset.description', { employees: affected.employees, reviews: affected.reviews, items: affected.items })
          : ''
      }
      confirm={t('reset.confirm')}
      cancel={t('reset.cancel')}
      busy={guard.busy}
      onConfirm={() => void guard.confirm()}
    />
  );
}
