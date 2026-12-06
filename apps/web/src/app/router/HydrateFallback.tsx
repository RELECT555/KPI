import { useTranslation } from 'react-i18next';
import { Skeleton } from '@/shared/ui';

/** What shows while the first loaders (session check, access) run: the shape of a page, not a spinner. */
export function HydrateFallback() {
  const { t } = useTranslation();
  return (
    <div
      role="status"
      aria-label={t('state.loading')}
      className="min-h-dvh bg-canvas px-4 py-8 md:px-10"
    >
      <Skeleton className="h-8 w-48" />
      <Skeleton className="mt-6 h-32 w-full max-w-3xl" />
    </div>
  );
}
