import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Check, FileX } from 'lucide-react';
import { Can } from '@/entities/permission';
import { selfProgress, useReviewsMineQuery, type OwnReview } from '@/entities/review';
import { cn } from '@/shared/lib';
import { isNotFoundError } from '@/shared/lib/not-found';
import { Button, StateMessage } from '@/shared/ui';
import { Bar, SectionError, SectionLink, SectionSkeleton } from './parts';

type StepState = 'done' | 'current' | 'ahead';

/** Where the employee's own review is: 0 — self-assessment, 1 — the manager's turn, 2 — waiting for publication. */
const CURRENT: Record<OwnReview['status'], number> = { draft: 0, submitted: 1, reviewed: 2 };

/**
 * An open quarter for the one who is reviewed: three steps with the action on the current one, and what is assessed.
 * The answer carries no manager scores (INV-3), so nothing here can show them.
 */
export function OwnProgress({ periodId }: { periodId: string }) {
  const { t } = useTranslation('overview');
  const query = useReviewsMineQuery({ periodId });

  if (query.isLoading) return <SectionSkeleton />;
  if (!query.data) {
    return isNotFoundError(query.error) ? (
      <StateMessage icon={<FileX />} title={t('own.absent_title')} description={t('own.absent_text')} />
    ) : (
      <SectionError onRetry={() => void query.refetch()} />
    );
  }

  const review = query.data;
  const progress = selfProgress(review.metrics);
  const current = CURRENT[review.status];
  const state = (index: number): StepState => (index < current ? 'done' : index === current ? 'current' : 'ahead');
  const complete = progress.filled === progress.total;
  const returned = review.status === 'draft' && review.returnReason !== null;
  const draftKey = returned ? 'returned' : progress.filled === 0 ? 'start' : complete ? 'complete' : 'continue';

  return (
    <div className="grid items-start gap-8 lg:grid-cols-2">
      <section aria-labelledby="own-steps" className="flex min-w-0 flex-col gap-3">
        <h2 id="own-steps" className="text-base font-semibold">
          {t('own.steps')}
        </h2>
        <ol className="rounded-xl border bg-background p-4 sm:p-6">
          <Step number={1} state={state(0)} title={t('own.self.title')}>
            {current === 0 ? (
              <>
                <p>{t(`own.self.${draftKey}`)}</p>
                {returned ? <blockquote className="border-l-2 pl-3 break-words whitespace-pre-wrap text-foreground">{review.returnReason}</blockquote> : null}
                <Can action="review.self.write">
                  <Button asChild className="mt-2 w-fit">
                    <Link to="/self-assessment">{t(`own.action.${draftKey}`)}</Link>
                  </Button>
                </Can>
              </>
            ) : (
              // The manager may finish a review without a self-assessment (business logic §7).
              <p>{t(complete ? 'own.self.done' : 'own.self.skipped')}</p>
            )}
          </Step>
          <Step number={2} state={state(1)} title={t('own.manager.title')}>
            <p>{t(`own.manager.${state(1)}`)}</p>
          </Step>
          <Step number={3} state={state(2)} title={t('own.result.title')} last>
            <p>{t(current === 2 ? 'own.result.current' : 'own.result.ahead')}</p>
          </Step>
        </ol>
      </section>

      <section aria-labelledby="own-metrics" className="flex min-w-0 flex-col gap-3">
        <div className="flex items-baseline justify-between gap-4">
          <h2 id="own-metrics" className="text-base font-semibold">
            {t('own.metrics')}
          </h2>
          {current > 0 ? <SectionLink to="/self-assessment">{t('own.open_self')}</SectionLink> : null}
        </div>
        {review.metrics.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t('own.no_metrics')}</p>
        ) : (
          <ul className="divide-y rounded-xl border bg-background px-4 sm:px-6">
            {review.metrics.map((metric) => {
              const { filled, total } = selfProgress([metric]);
              return (
                <li key={metric.id} className="flex flex-col gap-2 py-4">
                  <div className="flex items-baseline justify-between gap-4">
                    <span className="min-w-0 text-sm font-medium break-words">{metric.title}</span>
                    <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{t('own.filled', { filled, total })}</span>
                  </div>
                  <Bar value={total === 0 ? 0 : (filled / total) * 100} className={filled === total ? 'bg-indicator-success' : undefined} />
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}

interface StepProps {
  number: number;
  state: StepState;
  title: string;
  last?: boolean;
  children: ReactNode;
}

function Step({ number, state, title, last = false, children }: StepProps) {
  const { t } = useTranslation('overview');
  return (
    <li aria-current={state === 'current' ? 'step' : undefined} className="flex gap-4">
      <div aria-hidden className="flex flex-col items-center">
        <span
          className={cn(
            'flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold tabular-nums',
            state === 'done' && 'bg-success/10 text-success',
            state === 'current' && 'bg-primary-subtle text-primary-hover',
            state === 'ahead' && 'border text-muted-foreground',
          )}
        >
          {state === 'done' ? <Check className="size-4" /> : number}
        </span>
        {last ? null : <span className="my-1 w-px flex-1 bg-border" />}
      </div>
      <div className={cn('flex min-w-0 flex-1 flex-col gap-1 pt-1', !last && 'pb-6')}>
        <h3 className={cn('text-sm font-medium', state === 'ahead' && 'text-muted-foreground')}>
          {title}
          {state === 'done' ? <span className="sr-only"> ({t('own.step_done')})</span> : null}
        </h3>
        <div className="flex flex-col gap-2 text-sm text-muted-foreground">{children}</div>
      </div>
    </li>
  );
}
