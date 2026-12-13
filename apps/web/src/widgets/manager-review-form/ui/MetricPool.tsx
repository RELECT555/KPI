import { GripVertical, Lock, Plus, Check } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import type { ManagerReview } from '@/entities/manager-review';
import { useMetricsListQuery } from '@/entities/metric';
import { usePeriodMetricPlanQuery } from '@/entities/period';
import { cn } from '@/shared/lib';
import { Banner, Button, Skeleton } from '@/shared/ui';

/** What the drag carries: the id of a metric of the quarter's plan. */
export const METRIC_DRAG_TYPE = 'text/plain';

interface Props {
  review: ManagerReview;
  /** Ids of the metrics already in this employee's assessment. */
  assigned: ReadonlySet<string>;
  /** The manager may choose metrics: an active quarter with a metric plan, a finished-or-not review alike. */
  canChoose: boolean;
  busy: boolean;
  onAdd: (metricId: string) => void;
}

/**
 * The right column of the assessment: the metrics set up for the quarter (the plan from the quarters page). A metric
 * is dragged into the assessment field, or added with «+» (the keyboard way). One already in the assessment stays in
 * the list, dimmed. Titles are the manager's own content, never run through `t()` (FE-INV-7).
 * The heading stands outside the card and as tall as the heading of the assessment, so both cards start on one line.
 */
export function MetricPool({ review, assigned, canChoose, busy, onAdd }: Props) {
  const { t } = useTranslation('employeeReview');
  const plan = usePeriodMetricPlanQuery({ id: review.periodId });
  // «Кому назначена» of a metric is only a hint here: the manager decides, the title just says what was meant.
  const catalog = useMetricsListQuery();
  const recommended = new Set(
    (catalog.data ?? []).filter((m) => m.jobTitleIds.includes(review.employee.jobTitle.id)).map((m) => m.id),
  );
  const published = review.periodStatus === 'published';
  const legacy = !canChoose && !published;

  return (
    <aside aria-labelledby="metric-pool-title" className="flex min-w-0 flex-col gap-4 lg:sticky lg:top-4">
      <div className="flex min-h-8 items-center">
        <h2 id="metric-pool-title" className="text-base font-semibold">
          {t('pool.title')}
        </h2>
      </div>

      <div className="flex flex-col gap-3 rounded-2xl border bg-background p-3">
        {published ? (
          <Banner icon={<Lock />} title={t('pool.locked')} />
        ) : legacy ? (
          <Banner title={t('pool.legacy_title')}>
            <p>{t('pool.legacy_text')}</p>
            <Link to="/admin/quarters" className="mt-1 inline-block font-medium text-foreground underline underline-offset-2">
              {t('pool.legacy_link')}
            </Link>
          </Banner>
        ) : null}

        {plan.isLoading ? (
          <div className="flex flex-col gap-2" role="status" aria-label={t('loading')}>
            <Skeleton className="h-12" />
            <Skeleton className="h-12" />
            <Skeleton className="h-12" />
          </div>
        ) : plan.isError || !plan.data ? (
          <div role="status" className="flex flex-col items-start gap-2 text-sm text-muted-foreground">
            <p>{t('pool.load_error')}</p>
            <Button size="sm" variant="outline" onClick={() => void plan.refetch()}>
              {t('pool.retry')}
            </Button>
          </div>
        ) : plan.data.metrics.length === 0 ? (
          // Reached only where nothing can be chosen (a published or legacy quarter): with a choice to make, the form
          // drops this column and sends the manager to the plan from the empty field instead.
          <p className="text-sm text-muted-foreground">{t('pool.empty')}</p>
        ) : (
          <>
            {canChoose ? <p className="text-xs text-muted-foreground">{t('pool.hint')}</p> : null}
            <ul className="flex flex-col gap-2">
              {plan.data.metrics.map((metric) => {
                const used = assigned.has(metric.id);
                const draggable = canChoose && !used && !busy;
                const hint = !used && recommended.has(metric.id);
                return (
                  <li
                    key={metric.id}
                    data-used={used ? 'true' : undefined}
                    draggable={draggable}
                    onDragStart={(event) => {
                      event.dataTransfer.setData(METRIC_DRAG_TYPE, metric.id);
                      event.dataTransfer.effectAllowed = 'copy';
                    }}
                    className={cn(
                      'flex items-center gap-2 rounded-lg border px-2.5 py-2 text-sm transition-colors duration-(--motion-fast)',
                      used ? 'border-transparent bg-muted text-muted-foreground' : 'bg-background text-foreground',
                      draggable && 'cursor-grab hover:border-primary/40 hover:bg-primary-subtle active:cursor-grabbing',
                    )}
                  >
                    {draggable ? <GripVertical aria-hidden className="size-4 shrink-0 text-muted-foreground" /> : null}
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium break-words">{metric.title}</span>
                      {hint ? (
                        <span className="block text-xs text-muted-foreground">
                          {t('pool.recommended', { jobTitle: review.employee.jobTitle.name })}
                        </span>
                      ) : null}
                    </span>
                    {used ? (
                      <span className="inline-flex shrink-0 items-center gap-1 text-xs">
                        <Check aria-hidden className="size-3.5" />
                        {t('pool.used')}
                      </span>
                    ) : canChoose ? (
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        className="size-7 shrink-0"
                        disabled={busy}
                        aria-label={t('pool.add', { title: metric.title })}
                        onClick={() => onAdd(metric.id)}
                      >
                        <Plus aria-hidden className="size-4" />
                      </Button>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </div>
    </aside>
  );
}
