import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { CalendarPlus, SearchX, UserRoundPlus } from 'lucide-react';
import { Can, useAccessMe, useCan } from '@/entities/permission';
import { usePeriodsCurrentQuery, useSelectedPeriod, useSyncPeriodTeamMutation } from '@/entities/period';
import { CreatePeriodDialog } from '@/features/create-period';
import { ExportResultsButton } from '@/features/export-results';
import { ReadinessPanel, TeamHeader, TeamTable } from '@/widgets/team-table';
import { isNotFoundError } from '@/shared/lib/not-found';
import { BottomBar, Button, Skeleton, StateMessage } from '@/shared/ui';

/**
 * `/team`: the team of a quarter with statuses, progress and the publication panel. A thin composition:
 * `?period=` picks a past quarter (read-only), `?create=period` is a one-shot intent that opens the create dialog.
 */
export function TeamPage() {
  const { t } = useTranslation('team');
  const [params, setParams] = useSearchParams();
  const periodParam = params.get('period');
  const selected = useSelectedPeriod(periodParam);
  const current = usePeriodsCurrentQuery();
  const access = useAccessMe();
  const canCreate = useCan('period.create');
  const [syncTeam, syncState] = useSyncPeriodTeamMutation();
  const syncedPeriod = useRef<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);

  // The intent is consumed once, after the answer about access is known: asking early would drop it.
  const wantsCreate = params.get('create') === 'period';
  useEffect(() => {
    if (!wantsCreate || !access.data) return;
    if (canCreate) setCreateOpen(true);
    setParams(
      (prev) => {
        const out = new URLSearchParams(prev);
        out.delete('create');
        return out;
      },
      { replace: true },
    );
  }, [wantsCreate, access.data, canCreate, setParams]);

  const period = selected.data;
  useEffect(() => {
    if (!canCreate || !period || period.status !== 'active' || syncedPeriod.current === period.id) return;
    syncedPeriod.current = period.id;
    void syncTeam({ id: period.id });
  }, [canCreate, period, syncTeam]);
  // A new quarter can be created only when none is active: the current one is then the last published (or there is none).
  const noActive = current.isSuccess ? current.data.status === 'published' : current.isError && isNotFoundError(current.error);

  const createButton = (
    <Can action="period.create">
      <Button onClick={() => setCreateOpen(true)}>
        <CalendarPlus aria-hidden />
        {t('actions.create_period')}
      </Button>
    </Can>
  );

  // The team is built on its own page; the link sits next to the quarter it will join (the next one).
  const composeButton = (
    <Can action="team.member.add">
      <Button variant="outline" asChild>
        <Link to="/team/compose">
          <UserRoundPlus aria-hidden />
          {t('actions.compose')}
        </Link>
      </Button>
    </Can>
  );

  let body;
  if (selected.isLoading) {
    body = (
      <div role="status" aria-label={t('loading')} className="flex flex-col gap-4">
        <Skeleton className="h-9 w-48" />
        <Skeleton className="h-5 w-72" />
        <Skeleton className="h-16" />
        <Skeleton className="h-16" />
      </div>
    );
  } else if (!period) {
    body = isNotFoundError(selected.error) ? (
      periodParam ? (
        <StateMessage icon={<SearchX />} title={t('not_found.title')} description={t('not_found.description')} />
      ) : (
        <StateMessage
          icon={<CalendarPlus />}
          title={t('no_periods.title')}
          description={t('no_periods.description')}
          action={createButton}
        />
      )
    ) : (
      <StateMessage
        role="alert"
        title={t('error.title')}
        description={t('error.description')}
        action={
          <Button variant="outline" onClick={() => void selected.refetch()}>
            {t('error.retry')}
          </Button>
        }
      />
    );
  } else {
    const published = period.status === 'published';
    body = (
      <div className="flex flex-col gap-6">
        <TeamHeader
          period={period}
          actions={
            <>
              {composeButton}
              {published ? <ExportResultsButton periodId={period.id} fileName={`kpi-${period.title}`} /> : null}
              {published && noActive ? createButton : null}
            </>
          }
        />
        {!published && syncState.isError ? <p role="alert" className="text-sm text-destructive">{t('sync.error')} <Button variant="link" onClick={() => void syncTeam({ id: period.id })}>{t('error.retry')}</Button></p> : null}
        {published ? (
          <p role="status" className="rounded-lg bg-surface-hover p-3 text-sm">
            {t('banner.published')}
          </p>
        ) : null}
        <TeamTable periodId={period.id} published={published} />
        {published ? null : (
          <BottomBar>
            <ReadinessPanel periodId={period.id} />
          </BottomBar>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      {body}
      <Can action="period.create">
        <CreatePeriodDialog open={createOpen} onOpenChange={setCreateOpen} />
      </Can>
    </div>
  );
}
