import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Can, useCan } from '@/entities/permission';
import { usePeriodsReadinessQuery } from '@/entities/readiness';
import { useReviewsListQuery } from '@/entities/team-member';
import { Button } from '@/shared/ui';
import { nextStep } from '../lib/next-step';
import { SectionError, SectionSkeleton } from './parts';
import { TeamRoster } from './TeamRoster';

interface Props {
  periodId: string;
  /** The publication panel of the team screen. The page passes it: widgets do not import each other. */
  readiness: ReactNode;
}

/** An open quarter for the one who reviews: the next step, then who is at which stage. */
export function TeamProgress({ periodId, readiness }: Props) {
  const { t } = useTranslation('overview');
  const canPublish = useCan('period.publish');
  const team = useReviewsListQuery({ periodId });
  const check = usePeriodsReadinessQuery({ id: periodId }, { skip: !canPublish });

  if (team.isLoading || check.isLoading) return <SectionSkeleton />;
  if (!team.data) return <SectionError onRetry={() => void team.refetch()} />;

  const members = team.data;
  const step = nextStep(members, check.data);

  return (
    <div className="flex flex-col gap-8">
      {step.kind === 'readiness' ? (
        readiness
      ) : (
        <section aria-label={t('next.label')} className="flex flex-wrap items-center justify-between gap-4 rounded-xl border bg-background p-4 sm:px-6">
          <div className="flex min-w-0 flex-col gap-0.5">
            <p className="text-base font-semibold">
              {step.kind === 'review'
                ? t('next.review_title', { waiting: step.waiting })
                : t(step.received ? 'next.wait_title' : 'next.wait_first_title')}
            </p>
            <p className="text-sm text-muted-foreground">
              {step.kind === 'review'
                ? t('next.review_text', { name: step.member.displayName })
                : t('next.wait_text', { waiting: step.waiting })}
            </p>
          </div>
          {step.kind === 'review' ? (
            <Can action="review.score">
              <Button asChild>
                <Link to={`/team/${step.member.employeeId}`}>{t('next.review_action')}</Link>
              </Button>
            </Can>
          ) : null}
        </section>
      )}

      <TeamRoster members={members} />
    </div>
  );
}
