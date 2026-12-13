import { useTranslation } from 'react-i18next';
import { Skeleton } from '@/shared/ui';
import { Can } from '@/entities/permission';
import { formatWeight, useMetricsGetQuery } from '@/entities/metric';
import { MetricTypeSwitch } from '@/features/metric-type';
import { DeleteCriterionButton } from '@/features/delete-criterion';

/**
 * What a metric's criteria are: their type («Текст» or «Список») and nothing else to write here — the criteria
 * themselves are added on the assessment screen, by the manager and by the employee. A metric made before types
 * existed may still carry criteria with a weight the manager set: they are listed read-only and can be deleted, but
 * no new one is made.
 */
export function CriteriaSection({ metricId }: { metricId: string }) {
  const { t } = useTranslation('metrics');
  const query = useMetricsGetQuery({ id: metricId });
  if (query.isLoading) return <Skeleton className="h-24 w-full" />;
  if (!query.data) return null;
  const legacy = query.data.criteria.filter((c) => c.kind === 'fixed');

  return (
    <section aria-labelledby="criteria-heading" className="flex flex-col gap-5 border-t pt-8">
      <div className="flex flex-col gap-1">
        <h3 id="criteria-heading" className="text-base font-semibold">
          {t('criteria.title')}
        </h3>
        <p className="text-sm text-muted-foreground">{t('criteria.type_description')}</p>
      </div>
      <MetricTypeSwitch metricId={metricId} />

      {legacy.length === 0 ? null : (
        <div className="overflow-hidden rounded-lg border">
          <div className="border-b bg-muted/20 px-4 py-3 text-sm font-medium text-muted-foreground">{t('criteria.legacy_title')}</div>
          <ul className="divide-y">
            {legacy.map((criterion) => (
              <li key={criterion.id} className="flex items-center gap-3 px-4 py-2">
                <span className="min-w-0 flex-1 text-sm break-words">{criterion.title}</span>
                <span className="shrink-0 text-sm font-medium tabular-nums">{formatWeight(criterion.weight ?? 0)}%</span>
                <Can action="metric.manage">
                  <DeleteCriterionButton metricId={metricId} criterionId={criterion.id} />
                </Can>
              </li>
            ))}
          </ul>
          <p className="border-t bg-muted/20 px-4 py-3 text-xs text-muted-foreground">{t('criteria.legacy_hint')}</p>
        </div>
      )}
    </section>
  );
}
