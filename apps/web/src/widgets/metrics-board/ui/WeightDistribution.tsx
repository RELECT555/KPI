import { useTranslation } from 'react-i18next';
import { Skeleton } from '@/shared/ui';
import { cn } from '@/shared/lib';
import { formatWeight, useMetricsSummaryQuery } from '@/entities/metric';

const TONE = {
  exact: 'bg-success',
  under: 'bg-warning',
  over: 'bg-destructive',
} as const;

const TEXT_TONE = {
  exact: 'text-success',
  under: 'text-warning',
  over: 'text-destructive',
} as const;

/**
 * How much of the 100 % the manager has given out to `fixed` criteria. The sum is the server's
 * (`metricsSummary`); colour is backed by the sentence beside it. With a `manual` criterion
 * weights are normalised and 100 % is not required — the bar says so instead of nagging.
 */
export function WeightDistribution() {
  const { t } = useTranslation('metrics');
  const { data, isLoading } = useMetricsSummaryQuery();
  if (isLoading) return <Skeleton className="h-10 w-full" />;
  if (!data) return null;

  const percent = Math.max(0, Math.min(100, data.fixedTotal));
  const status = data.hasManual ? 'under' : data.status;
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between gap-4">
        <h2 className="text-sm font-semibold">{t('distribution.title')}</h2>
        <span className="text-sm tabular-nums text-muted-foreground">
          {t('distribution.of', { total: formatWeight(data.fixedTotal) })}
        </span>
      </div>
      <div
        role="meter"
        aria-label={t('distribution.title')}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        aria-valuetext={t('distribution.of', { total: formatWeight(data.fixedTotal) })}
        className="h-2 overflow-hidden rounded-sm bg-border"
      >
        <div className={cn('h-full', data.hasManual ? 'bg-primary' : TONE[status])} style={{ width: `${percent}%` }} />
      </div>
      <p role="status" className={cn('text-sm', data.hasManual ? 'text-muted-foreground' : TEXT_TONE[status])}>
        {data.hasManual
          ? t('distribution.normalised')
          : data.status === 'exact'
            ? t('distribution.exact')
            : data.status === 'under'
              ? t('distribution.under', { rest: formatWeight(data.remaining) })
              : t('distribution.over', { over: formatWeight(-data.remaining) })}
      </p>
    </div>
  );
}
