import { CalendarPlus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { Can, useAccessMe, useCan } from '@/entities/permission';
import { usePeriodsCurrentQuery, type Period } from '@/entities/period';
import { ExportResultsButton } from '@/features/export-results';
import { OwnProgress, OwnResult, QuarterHeader, TeamProgress, TeamResults } from '@/widgets/quarter-overview';
import { ReadinessPanel } from '@/widgets/team-table';
import { isNotFoundError } from '@/shared/lib/not-found';
import { Button, FullScreenState, Skeleton, StateMessage } from '@/shared/ui';

function isUnavailable(error: unknown): boolean {
  if (typeof error !== 'object' || error === null || !('status' in error)) return false;
  const status = error.status;
  return status === 'FETCH_ERROR' || status === 'TIMEOUT_ERROR' || (typeof status === 'number' && status >= 500);
}

/**
 * `/`: the current quarter, for what the viewer does in it. The granted actions pick the blocks, never the role:
 * `results.read.department` — the team's stages (or results), `results.read.own` — the viewer's own steps (or result).
 */
export function OverviewPage() {
  const { t } = useTranslation('overview');
  const period = usePeriodsCurrentQuery();
  const access = useAccessMe();

  if (period.isLoading || access.isLoading) {
    return (
      <div role="status" aria-label={t('common:state.loading')} className="flex flex-col gap-8">
        <div className="flex flex-col gap-3">
          <Skeleton className="h-8 w-64 max-w-full" />
          <Skeleton className="h-5 w-80 max-w-full" />
        </div>
        <Skeleton className="h-[74px] rounded-xl" />
        <Skeleton className="h-64 rounded-xl" />
      </div>
    );
  }

  // 404 of «current» means «no quarters yet».
  if (isNotFoundError(period.error)) return <NoQuarter />;

  if (!period.data && !access.data && isUnavailable(period.error) && isUnavailable(access.error)) {
    return (
      <FullScreenState
        role="alert"
        kind="server-unavailable"
        title={t('common:server_unavailable.title')}
        description={t('common:server_unavailable.description')}
        action={<Button size="lg" onClick={() => { void period.refetch(); void access.refetch(); }}>{t('common:actions.retry')}</Button>}
      />
    );
  }

  if (!period.data || !access.data) {
    return (
      <StateMessage
        role="alert"
        artwork="connection-error"
        title={t('common:state.load_failed')}
        description={t('common:state.load_failed_hint')}
        action={
          <Button
            variant="outline"
            onClick={() => {
              void period.refetch();
              void access.refetch();
            }}
          >
            {t('common:actions.retry')}
          </Button>
        }
      />
    );
  }

  return (
    <div className="flex flex-col gap-8">
      <QuarterHeader period={period.data} />
      <Can action="results.read.department">
        <TeamQuarter period={period.data} />
      </Can>
      <Can action="results.read.own">
        {period.data.status === 'published' ? <OwnResult periodId={period.data.id} /> : <OwnProgress periodId={period.data.id} />}
      </Can>
    </div>
  );
}

function TeamQuarter({ period }: { period: Period }) {
  if (period.status === 'active') {
    return <TeamProgress periodId={period.id} readiness={<ReadinessPanel periodId={period.id} />} />;
  }
  return (
    <TeamResults
      periodId={period.id}
      actions={
        <>
          <ExportResultsButton periodId={period.id} fileName={`kpi-${period.title}`} />
          <CreateQuarterLink />
        </>
      }
    />
  );
}

/** The dialog lives on the team screen; `?create=period` opens it there. */
function CreateQuarterLink() {
  const { t } = useTranslation('overview');
  return (
    <Can action="period.create">
      <Button asChild>
        <Link to="/team?create=period">
          <CalendarPlus aria-hidden />
          {t('create_period')}
        </Link>
      </Button>
    </Can>
  );
}

function NoQuarter() {
  const { t } = useTranslation('overview');
  const canCreate = useCan('period.create');
  return (
    <div className="flex flex-col gap-8">
      <h1 className="text-2xl leading-8 font-semibold tracking-tight">{t('title')}</h1>
      <StateMessage
        artwork="empty-data"
        title={t('empty.title')}
        description={t(canCreate ? 'empty.description_create' : 'empty.description')}
        action={<CreateQuarterLink />}
      />
    </div>
  );
}
