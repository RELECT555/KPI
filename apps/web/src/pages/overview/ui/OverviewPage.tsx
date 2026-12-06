import { CalendarClock, CalendarX } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useMe, type UserPeriod } from '@/entities/account';
import { cn } from '@/shared/lib';
import { Button, Skeleton, StateMessage } from '@/shared/ui';
import { formatDate } from '../lib/formatDate';

// Status is text first, colour second (docs/product/02-visual-system.md §1).
const STATUS_TONE: Record<UserPeriod['status'], string> = {
  active: 'text-muted-foreground',
  published: 'text-success',
};

/**
 * Quarter overview. For now one card: the current quarter, its status and
 * deadline, straight from `GET /users/me`. Screens fill in per role as the
 * action-gated widgets arrive.
 */
export function OverviewPage() {
  const { t, i18n } = useTranslation('overview');
  const { data: me, isLoading, isError, refetch } = useMe();

  return (
    <div className="flex flex-col gap-6 pt-4">
      <header className="flex flex-col gap-1">
        <h1 className="text-[28px] leading-[34px] font-semibold">{t('title')}</h1>
        {me ? <p className="text-sm text-muted-foreground">{t('greeting', { name: me.displayName })}</p> : null}
      </header>

      {isLoading ? (
        <div role="status" aria-label={t('common:state.loading')} className="rounded-xl border bg-background p-6">
          <Skeleton className="h-4 w-32" />
          <Skeleton className="mt-4 h-7 w-48" />
          <Skeleton className="mt-6 h-4 w-72 max-w-full" />
        </div>
      ) : isError ? (
        <StateMessage
          role="alert"
          icon={<CalendarX aria-hidden />}
          title={t('common:state.load_failed')}
          description={t('common:state.load_failed_hint')}
          action={
            <Button variant="outline" onClick={() => void refetch()}>
              {t('common:actions.retry')}
            </Button>
          }
        />
      ) : me?.currentPeriod ? (
        <section aria-labelledby="period-title" className="rounded-xl border bg-background p-6">
          <p className="text-xs font-medium text-muted-foreground">{t('period')}</p>
          <h2 id="period-title" className="mt-1 text-xl leading-7 font-semibold">
            {me.currentPeriod.title}
          </h2>
          <p className={cn('mt-3 text-sm font-medium', STATUS_TONE[me.currentPeriod.status])}>
            {t(`status.${me.currentPeriod.status}`)}
          </p>
          <p className="mt-1 text-sm text-muted-foreground">{t(`status_hint.${me.currentPeriod.status}`)}</p>
          <p className="mt-4 flex items-center gap-2 text-sm">
            <CalendarClock aria-hidden className="size-[18px] text-muted-foreground" />
            {t('deadline', { date: formatDate(me.currentPeriod.deadline, i18n.resolvedLanguage ?? 'ru') })}
          </p>
        </section>
      ) : (
        <StateMessage
          icon={<CalendarX aria-hidden />}
          title={t('empty.title')}
          description={t('empty.description')}
        />
      )}
    </div>
  );
}
