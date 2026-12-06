import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { CircleCheck, CircleAlert } from 'lucide-react';
import { Can } from '@/entities/permission';
import { isReadinessReason, reasonValues, usePeriodsReadinessQuery } from '@/entities/readiness';
import { PublishPeriodButton } from '@/features/publish-period';
import { Button, Skeleton } from '@/shared/ui';

const REASON_ID = 'publish-reason';

/**
 * «Готовность к публикации»: the FIRST reason the server found, in the server's order of checks
 * (docs/product/01-business-logic.md §6), a link to where it is fixed, and «Опубликовать» with the confirmation.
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

  if (query.isLoading) return <Skeleton className="h-16" />;

  if (!readiness) {
    return (
      <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4 text-sm">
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
      : readiness.action === 'metrics'
        ? { to: '/admin/metrics', label: t('readiness.open_metrics') }
        : null;

  return (
    <section aria-label={t('readiness.title')} className="flex flex-wrap items-center justify-between gap-4 rounded-xl border bg-background p-4">
      <div className="flex min-w-0 items-start gap-3">
        {readiness.ready ? (
          <CircleCheck aria-hidden className="mt-0.5 size-5 shrink-0 text-success" />
        ) : (
          <CircleAlert aria-hidden className="mt-0.5 size-5 shrink-0 text-warning" />
        )}
        <div className="flex min-w-0 flex-col gap-1">
          <p className="text-sm font-medium">{readiness.ready ? t('readiness.ready_title') : t('readiness.not_ready_title')}</p>
          <p id={REASON_ID} className="text-sm text-muted-foreground">
            {readiness.ready
              ? t('readiness.ready_hint')
              : isReadinessReason(reason)
                ? t(`readiness.${reason}`, reasonValues(readiness))
                : t('readiness.unknown')}
          </p>
          {!readiness.ready && link ? (
            <Link to={link.to} className="w-fit text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
              {link.label}
            </Link>
          ) : null}
        </div>
      </div>
      <PublishPeriodButton periodId={periodId} reasonId={REASON_ID} />
    </section>
  );
}
