import { CalendarOffIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { PeriodStatusBadge, useSelectedPeriod } from '@/entities/period';
import { SelfAssessmentForm } from '@/widgets/review-form';
import { errorMessage } from '@/shared/lib';
import { formatDate } from '@/shared/lib/format';
import { isNotFoundError } from '@/shared/lib/not-found';
import { Button, Skeleton, StateMessage } from '@/shared/ui';

/**
 * `/self-assessment` — самооценка сотрудника за текущий квартал. Страница тонкая: берёт квартал и
 * монтирует форму по его id; данных формы не владеет.
 */
export function SelfAssessmentPage() {
  const { t, i18n } = useTranslation('selfAssessment');
  const { t: tRoot } = useTranslation();
  const period = useSelectedPeriod(null);

  return (
    <div className="flex w-full max-w-4xl flex-col gap-6">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl leading-8 font-semibold tracking-tight">{t('title')}</h1>
        {period.data ? (
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
            <span>{period.data.title}</span>
            <PeriodStatusBadge status={period.data.status} />
            <span>{t('deadline', { date: formatDate(period.data.deadlineOn, i18n.language) })}</span>
          </p>
        ) : null}
      </header>

      {period.isLoading ? (
        <div role="status" aria-label={tRoot('state.loading')} className="flex flex-col gap-4">
          <Skeleton className="h-6 w-48" />
          <Skeleton className="h-48 w-full" />
        </div>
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
        <SelfAssessmentForm periodId={period.data.id} />
      )}
    </div>
  );
}
