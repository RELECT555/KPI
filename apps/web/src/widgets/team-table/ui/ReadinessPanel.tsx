import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { CircleCheck, CircleAlert } from 'lucide-react';
import { Can } from '@/entities/permission';
import { isReadinessReason, reasonValues, usePeriodsReadinessQuery } from '@/entities/readiness';
import { useReviewsListQuery } from '@/entities/team-member';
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
  const { t: tTeam } = useTranslation('team');
  const query = usePeriodsReadinessQuery({ id: periodId });
  const team = useReviewsListQuery({ periodId });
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
      : readiness.action === 'metrics'
        ? { to: '/admin/metrics', label: t('readiness.open_metrics') }
        : null;

  const total = team.data?.length ?? 0;
  const reviewed = team.data?.filter((m) => m.status === 'reviewed').length ?? 0;
  const share = total === 0 ? 0 : Math.round((reviewed / total) * 100);

  return (
    <section aria-label={t('readiness.title')} className="flex flex-wrap items-center gap-x-8 gap-y-4 rounded-xl border bg-background p-4">
      <div className="flex min-w-0 flex-1 basis-72 items-start gap-3">
        {readiness.ready ? (
          <CircleCheck aria-hidden className="mt-0.5 size-5 shrink-0 text-success" />
        ) : (
          <CircleAlert aria-hidden className="mt-0.5 size-5 shrink-0 text-warning" />
        )}
        <div className="flex min-w-0 flex-col gap-0.5">
          <p className="text-sm font-medium">{readiness.ready ? t('readiness.ready_title') : t('readiness.not_ready_title')}</p>
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
            <p id={REASON_ID} className="text-sm text-muted-foreground">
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

      {total > 0 ? (
        <div className="flex w-full flex-col gap-1.5 sm:w-44">
          <p className="text-sm text-muted-foreground tabular-nums">{tTeam('progress.reviewed', { done: reviewed, total })}</p>
          <div
            role="progressbar"
            aria-label={tTeam('progress.label')}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={share}
            className="h-1.5 overflow-hidden rounded-full bg-border"
          >
            <div className="h-full origin-left bg-indicator-success transition-transform duration-(--motion-slow) ease-panel" style={{ transform: `scaleX(${share / 100})` }} />
          </div>
        </div>
      ) : null}

      <PublishPeriodButton periodId={periodId} reasonId={REASON_ID} />
    </section>
  );
}
