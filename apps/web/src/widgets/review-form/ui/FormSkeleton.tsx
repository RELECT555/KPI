import { useTranslation } from 'react-i18next';
import { Skeleton } from '@/shared/ui';

/** Форма страницы в виде блоков, не спиннер на весь экран (docs/frontend/01-overview.md §11). */
export function FormSkeleton() {
  const { t } = useTranslation('common');
  return (
    <div role="status" aria-label={t('state.loading')} className="flex flex-col gap-4">
      <Skeleton className="h-6 w-48" />
      {[0, 1].map((n) => (
        <div key={n} className="flex flex-col gap-4 rounded-xl border bg-background p-6">
          <Skeleton className="h-5 w-56" />
          <Skeleton className="h-4 w-full max-w-md" />
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
        </div>
      ))}
    </div>
  );
}
