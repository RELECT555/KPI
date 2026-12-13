import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Can } from '@/entities/permission';
import { isReadinessReason, reasonValues, usePeriodsReadinessQuery } from '@/entities/readiness';
import { PublishPeriodButton } from '@/features/publish-period';
import { Button, Skeleton } from '@/shared/ui';

const REASON_ID = 'publish-reason';

/**
 * «Готовность к публикации»: the FIRST reason the server found, in the server's order of checks
 * (docs/product/01-business-logic.md §6), a link to where it is fixed, how many reviews are done,
 * and «Опубликовать» with the confirmation.
 * Mounted only for an active period and only where `period.publish` is granted.
 */
export function ReadinessPanel({ periodId }: { periodId: string }) {
  return (
    <Can action="period.publish">
      <Panel periodId={periodId} />
    </Can>
  );
}

function Panel({ periodId }: { periodId: string }) {
  const { t } = useTranslation('periods');
  const query = usePeriodsReadinessQuery({ id: periodId });
  const readiness = query.data;

  if (query.isLoading) return <Skeleton className="h-[74px]" />;

  if (!readiness) {
    return (
      <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-background p-4 text-sm">
        <p>{t('readiness.error')}</p>
        <Button variant="outline" size="sm" onClick={() => void query.refetch()}>
          {t('readiness.retry')}
        </Button>
      </div>
    );
  }

  const reason = readiness.reason;
  const link =
    readiness.action === 'review' && readiness.employeeId
      ? { to: `/team/${readiness.employeeId}`, label: t('readiness.open_review') }
      : readiness.reason === 'no_metrics'
        ? { to: '/admin/quarters', label: t('readiness.open_plan') }
        : readiness.action === 'metrics'
        ? { to: '/admin/metrics', label: t('readiness.open_metrics') }
        : null;

  return (
    <section aria-label={t('readiness.title')} className="flex flex-wrap items-center gap-x-8 gap-y-4 rounded-xl border bg-background px-5 py-4">
      <div className="min-w-0 flex-1 basis-72">
        <div className="flex min-w-0 flex-col gap-0.5">
          {/* Only the good news needs a headline; a blocker is just its reason and the way to fix it. */}
          {readiness.ready ? <p className="text-sm font-medium">{t('readiness.ready_title')}</p> : null}
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <p id={REASON_ID} className={readiness.ready ? 'text-sm text-muted-foreground' : 'text-sm'}>
              {readiness.ready
                ? t('readiness.ready_hint')
                : isReadinessReason(reason)
                  ? t(`readiness.${reason}`, reasonValues(readiness))
                  : t('readiness.unknown')}
            </p>
            {!readiness.ready && link ? (
              <Link to={link.to} className="text-sm font-medium whitespace-nowrap text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
                {link.label}
              </Link>
            ) : null}
          </div>
        </div>
      </div>

      <PublishPeriodButton periodId={periodId} reasonId={REASON_ID} />
    </section>
  );
}
