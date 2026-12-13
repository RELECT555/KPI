import { CalendarOffIcon, FileXIcon, LockIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router-dom';
import { usePeriodsListQuery, useSelectedPeriod, type Period } from '@/entities/period';
import { isPublishedResult, useResultsMeQuery } from '@/entities/result';
import { ReviewStatusBadge } from '@/entities/review';
import { ResultBreakdown } from '@/widgets/result-breakdown';
import { errorMessage } from '@/shared/lib';
import { formatDate } from '@/shared/lib/format';
import { isNotFoundError } from '@/shared/lib/not-found';
import { Banner, Button, Label, NativeSelect, Skeleton, StateMessage } from '@/shared/ui';

/**
 * `/result` — мой результат за квартал; `?period=<id>` — прошлый квартал (история, только чтение).
 * Рисуется только то, что есть в ответе: до публикации там нет ни баллов, ни процента, и страница
 * говорит «после публикации», а не «0%» и не пустоту (docs/product/02-visual-system.md §6).
 */
export function MyResultPage() {
  const { t, i18n } = useTranslation('result');
  const { t: tRoot } = useTranslation();
  const [params, setParams] = useSearchParams();
  const requested = params.get('period');
  const period = useSelectedPeriod(requested);
  const periods = usePeriodsListQuery();

  const choose = (id: string) => {
    setParams(id === '' ? {} : { period: id }, { replace: true });
  };

  return (
    <div className="flex w-full max-w-4xl flex-col gap-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl leading-8 font-semibold tracking-tight">{t('title')}</h1>
          {period.data ? (
            <p className="text-sm text-muted-foreground">
              {period.data.title} · {formatDate(period.data.startsOn, i18n.language)} – {formatDate(period.data.endsOn, i18n.language)}
            </p>
          ) : null}
        </div>
        {periods.data && periods.data.length > 1 ? (
          <PeriodPicker periods={periods.data} value={requested ?? ''} currentId={period.data?.id} onChange={choose} />
        ) : null}
      </header>

      {requested !== null && period.data ? (
        <Banner title={t('history.title')}>{t('history.text', { period: period.data.title })}</Banner>
      ) : null}

      {period.isLoading ? (
        <ResultSkeleton />
      ) : isNotFoundError(period.error) ? (
        <StateMessage icon={<CalendarOffIcon />} title={t('states.no_period_title')} description={t('states.no_period_text')} />
      ) : period.error || !period.data ? (
        <StateMessage
          role="alert"
          icon={<CalendarOffIcon />}
          title={t('states.load_failed_title')}
          description={errorMessage(period.error, tRoot)}
          action={
            <Button variant="outline" onClick={() => void period.refetch()}>
              {t('states.retry')}
            </Button>
          }
        />
      ) : (
        <ResultOfPeriod periodId={period.data.id} periodTitle={period.data.title} />
      )}
    </div>
  );
}

function PeriodPicker({ periods, value, currentId, onChange }: { periods: Period[]; value: string; currentId: string | undefined; onChange: (id: string) => void }) {
  const { t } = useTranslation('result');
  return (
    <div className="flex flex-col gap-1 sm:w-56">
      <Label htmlFor="result-period" className="text-xs text-muted-foreground">
        {t('period_picker')}
      </Label>
      <NativeSelect id="result-period" value={value === '' ? (currentId ?? '') : value} onChange={(event) => onChange(event.target.value === currentId ? '' : event.target.value)}>
        {periods.map((p) => (
          <option key={p.id} value={p.id}>
            {p.title}
          </option>
        ))}
      </NativeSelect>
    </div>
  );
}

function ResultSkeleton() {
  const { t } = useTranslation();
  return (
    <div role="status" aria-label={t('state.loading')} className="flex flex-col gap-4">
      <Skeleton className="h-28 w-full rounded-xl" />
      <Skeleton className="h-48 w-full rounded-xl" />
    </div>
  );
}

function ResultOfPeriod({ periodId, periodTitle }: { periodId: string; periodTitle: string }) {
  const { t } = useTranslation('result');
  const { t: tRoot } = useTranslation();
  const result = useResultsMeQuery({ periodId });

  if (result.isLoading) return <ResultSkeleton />;
  if (isNotFoundError(result.error)) {
    return <StateMessage icon={<FileXIcon />} title={t('states.not_participant_title')} description={t('states.not_participant_text', { period: periodTitle })} />;
  }
  if (result.error || !result.data) {
    return (
      <StateMessage
        role="alert"
        icon={<FileXIcon />}
        title={t('states.load_failed_title')}
        description={errorMessage(result.error, tRoot)}
        action={
          <Button variant="outline" onClick={() => void result.refetch()}>
            {t('states.retry')}
          </Button>
        }
      />
    );
  }
  if (!isPublishedResult(result.data)) {
    return (
      <section aria-labelledby="result-pending" className="flex flex-col items-start gap-3 rounded-xl border bg-background p-6">
        <LockIcon aria-hidden className="size-6 text-muted-foreground" />
        <h2 id="result-pending" className="text-base font-semibold">
          {t('pending.title')}
        </h2>
        <p className="max-w-xl text-sm text-muted-foreground">{t('pending.text')}</p>
        <p className="flex items-center gap-2 text-sm">
          <span className="text-muted-foreground">{t('pending.review_status')}</span>
          <ReviewStatusBadge status={result.data.reviewStatus} />
        </p>
      </section>
    );
  }
  return <ResultBreakdown result={result.data} />;
}
