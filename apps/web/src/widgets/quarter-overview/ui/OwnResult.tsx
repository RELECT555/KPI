import { useTranslation } from 'react-i18next';
import { FileX } from 'lucide-react';
import { formatNumber, isPublishedResult, PercentFigure, useResultsMeQuery } from '@/entities/result';
import { isNotFoundError } from '@/shared/lib/not-found';
import { StateMessage } from '@/shared/ui';
import { Bar, SectionError, SectionLink, SectionSkeleton } from './parts';

/** A published quarter for the one who is reviewed: the percent and the score of each metric, as the snapshot has them. */
export function OwnResult({ periodId }: { periodId: string }) {
  const { t, i18n } = useTranslation('overview');
  const query = useResultsMeQuery({ periodId });

  if (query.isLoading) return <SectionSkeleton />;
  if (isNotFoundError(query.error)) {
    return <StateMessage icon={<FileX />} title={t('own.absent_title')} description={t('own.absent_text')} />;
  }
  // A published quarter always answers with the snapshot; a pending answer here is a stale read.
  if (!query.data || !isPublishedResult(query.data)) return <SectionError onRetry={() => void query.refetch()} />;

  const result = query.data;
  return (
    <section aria-labelledby="own-result" className="grid rounded-xl border bg-background lg:grid-cols-[20rem_minmax(0,1fr)]">
      <div className="flex flex-col items-start gap-1 border-b p-4 sm:p-6 lg:border-r lg:border-b-0">
        <h2 id="own-result" className="text-sm font-medium text-muted-foreground">
          {t('own_result.title')}
        </h2>
        <PercentFigure value={result.total} />
        <p className="mb-3 text-sm text-muted-foreground">{t('own_result.hint')}</p>
        <SectionLink to="/result">{t('own_result.open')}</SectionLink>
      </div>
      <div className="p-4 sm:p-6">
        <h3 className="mb-4 text-sm font-medium">{t('own_result.metrics')}</h3>
        <ul className="flex flex-col gap-4">
          {result.perMetric.map((metric) => (
            <li key={metric.metricId} className="flex flex-col gap-2">
              <div className="flex items-baseline justify-between gap-4 text-sm">
                <span className="min-w-0 break-words">{metric.title}</span>
                <span className="shrink-0 font-medium tabular-nums">{formatNumber(metric.score, i18n.language)}</span>
              </div>
              <Bar value={metric.score} />
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
