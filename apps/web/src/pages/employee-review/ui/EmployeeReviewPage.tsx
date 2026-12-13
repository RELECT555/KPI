import { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { skipToken } from '@reduxjs/toolkit/query';
import { ArrowLeft, SearchX, TriangleAlert } from 'lucide-react';
import { useReviewsGetQuery } from '@/entities/manager-review';
import { useSelectedPeriod } from '@/entities/period';
import { MemberStatusBadge, useReviewsListQuery } from '@/entities/team-member';
import { ChangeJobTitleButton } from '@/features/change-job-title';
import { ManagerReviewForm } from '@/widgets/manager-review-form';
import { isNotFoundError } from '@/shared/lib/not-found';
import { Banner, Button, Skeleton, StateMessage } from '@/shared/ui';

/**
 * `/team/:employeeId`: one employee's review for the manager. The id in the URL is the employee's; the review id
 * comes from the team list of the quarter. Someone else's employee and a missing one are one answer: «не найдено» (INV-1).
 */
export function EmployeeReviewPage() {
  const { t } = useTranslation('employeeReview');
  const { employeeId = '' } = useParams();
  const [params] = useSearchParams();
  const periodParam = params.get('period');
  const period = useSelectedPeriod(periodParam);
  const team = useReviewsListQuery(period.data ? { periodId: period.data.id } : skipToken);
  const member = team.data?.find((m) => m.employeeId === employeeId);
  const review = useReviewsGetQuery(member ? { id: member.reviewId } : skipToken);
  const [userConflict, setUserConflict] = useState(false);

  const back = `/team${periodParam ? `?period=${encodeURIComponent(periodParam)}` : ''}`;
  const backLink = (
    <Link
      to={back}
      className="flex w-fit items-center gap-1.5 text-sm text-muted-foreground outline-none hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
    >
      <ArrowLeft className="size-4" aria-hidden />
      {t('back')}
    </Link>
  );

  const loading = period.isLoading || (period.isSuccess && team.isLoading);
  const notFound =
    !loading &&
    (isNotFoundError(period.error) || isNotFoundError(team.error) || (team.isSuccess && member === undefined));

  let body;
  if (loading) {
    body = (
      <div role="status" aria-label={t('loading')} className="flex flex-col gap-4">
        <Skeleton className="h-9 w-64" />
        <Skeleton className="h-5 w-40" />
        <Skeleton className="h-24" />
        <Skeleton className="h-24" />
      </div>
    );
  } else if (notFound) {
    body = <StateMessage icon={<SearchX />} title={t('not_found.title')} description={t('not_found.description')} />;
  } else if (!period.data || !member) {
    body = (
      <StateMessage
        role="alert"
        title={t('error.title')}
        description={t('error.description')}
        action={
          <Button
            variant="outline"
            onClick={() => {
              void period.refetch();
              void team.refetch();
            }}
          >
            {t('error.retry')}
          </Button>
        }
      />
    );
  } else {
    const live = review.data;
    const status = live?.status ?? member.status;
    const returned = live ? live.status === 'draft' && live.returnComment !== null : member.returned;
    const writable = live?.periodStatus === 'active';
    body = (
      <>
        <header className="flex flex-col items-start gap-3 sm:flex-row sm:justify-between">
          <div className="flex min-w-0 flex-col gap-2">
            <h1 className="text-2xl leading-8 font-semibold tracking-tight break-words">{member.displayName}</h1>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="text-sm text-muted-foreground">{live?.employee.jobTitle.name ?? member.jobTitle.name}</span>
              <MemberStatusBadge status={status} returned={returned} />
              <span className="text-sm text-muted-foreground">{period.data.title}</span>
            </div>
          </div>
          {/* A rare action that resets the quarter's scores: a quiet button at the edge, not a word in the caption line. */}
          {live && writable ? (
            <ChangeJobTitleButton
              employeeId={member.employeeId}
              userVersion={live.employee.version}
              currentJobTitleId={live.employee.jobTitle.id}
              onConflict={() => {
                setUserConflict(true);
                void review.refetch();
              }}
            />
          ) : null}
        </header>

        {userConflict ? (
          <Banner
            role="alert"
            tone="warning"
            icon={<TriangleAlert />}
            title={t('jobTitle.conflict_title')}
            actions={
              <Button size="sm" variant="outline" onClick={() => setUserConflict(false)}>
                {t('jobTitle.dismiss')}
              </Button>
            }
          >
            {t('jobTitle.conflict_text')}
          </Banner>
        ) : null}

        <ManagerReviewForm reviewId={member.reviewId} />
      </>
    );
  }

  // Wider than the self-assessment column: the assessment, the self-assessment beside it and the metrics list share the row.
  return (
    <div className="mx-auto flex w-full max-w-[96rem] flex-col gap-6">
      {backLink}
      {body}
    </div>
  );
}
