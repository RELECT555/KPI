import { useCallback, useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { SearchX } from 'lucide-react';
import {
  filterMembers,
  initialsOf,
  jobTitlesOf,
  MemberStatusBadge,
  parseStatus,
  useReviewsListQuery,
  useUsersListQuery,
  type TeamFilters as Filters,
  type TeamMember,
} from '@/entities/team-member';
import { useResultsTeamQuery } from '@/entities/result';
import { formatPercent } from '@/shared/lib/format';
import { isNotFoundError } from '@/shared/lib/not-found';
import { Avatar, AvatarFallback, AvatarImage, Button, Skeleton, StateMessage } from '@/shared/ui';
import { TeamFilters } from './TeamFilters';
import './team-table-glass.css';

interface Props {
  periodId: string;
  /** A published quarter shows the percent of its snapshot (`resultsTeam`), not the live one of the list. */
  published?: boolean;
}

/**
 * The team of a quarter: one row per employee with status, progress and the preliminary percent.
 * Filters live in search params (`status`, `q`, `jobTitle`); the `period` param is kept so a row opens the same quarter.
 * Below 48rem of ITS OWN width (a container query, not the window: the sidebar takes a share of the window)
 * the grid collapses into cards: the same markup, no second list.
 */
export function TeamTable({ periodId, published = false }: Props) {
  const { t, i18n } = useTranslation('team');
  const [params, setParams] = useSearchParams();
  const query = useReviewsListQuery({ periodId });
  const users = useUsersListQuery({});
  const avatars = useMemo(() => new Map((users.data ?? []).map((user) => [user.id, user.avatar])), [users.data]);
  // The whole team of a quarter is one list, no paging (docs/backend/04-contracts.md §1).
  const members = query.data;
  const snapshot = useResultsTeamQuery({ periodId }, { skip: !published });
  const snapshotMembers = snapshot.data?.members;
  const snapshotPercent = useMemo(() => {
    const byEmployee: Record<string, number | null> = {};
    for (const m of snapshotMembers ?? []) byEmployee[m.employeeId] = m.percent;
    return byEmployee;
  }, [snapshotMembers]);

  const filters: Filters = {
    status: parseStatus(params.get('status')),
    q: params.get('q') ?? '',
    jobTitle: params.get('jobTitle') ?? '',
  };

  const change = useCallback(
    (next: Partial<Filters>) => {
      setParams(
        (prev) => {
          const out = new URLSearchParams(prev);
          const merged = {
            status: parseStatus(prev.get('status')),
            q: prev.get('q') ?? '',
            jobTitle: prev.get('jobTitle') ?? '',
            ...next,
          };
          // Defaults stay out of the URL: a clean link is the unfiltered list.
          const put = (key: string, value: string, empty: string) => (value === empty ? out.delete(key) : out.set(key, value));
          put('status', merged.status, 'all');
          put('q', merged.q, '');
          put('jobTitle', merged.jobTitle, '');
          return out;
        },
        { replace: true },
      );
    },
    [setParams],
  );

  const rows = members ? filterMembers(members, filters) : [];
  const jobTitles = useMemo(() => (members ? jobTitlesOf(members) : []), [members]);

  if (query.isLoading) {
    return (
      <div className="flex flex-col gap-3" role="status" aria-label={t('loading')}>
        <Skeleton className="h-9 w-2/3" />
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-16" />
        ))}
      </div>
    );
  }

  if (!members) {
    return isNotFoundError(query.error) ? (
      <StateMessage icon={<SearchX />} title={t('not_found.title')} description={t('not_found.description')} />
    ) : (
      <StateMessage
        role="alert"
        title={t('error.title')}
        description={t('error.description')}
        action={
          <Button variant="outline" onClick={() => void query.refetch()}>
            {t('error.retry')}
          </Button>
        }
      />
    );
  }

  if (members.length === 0) {
    return <StateMessage artwork="empty-team" title={t('empty.title')} description={t('empty.description')} />;
  }

  const historical = params.get('period');
  const suffix = historical ? `?period=${encodeURIComponent(historical)}` : '';

  return (
    <div className="team-table-glass flex flex-col gap-4">
      <TeamFilters members={members} filters={filters} jobTitles={jobTitles} onChange={change} />

      {rows.length === 0 ? (
        <StateMessage
          artwork="no-results"
          title={t('no_match.title')}
          description={t('no_match.description')}
          action={
            <Button variant="outline" onClick={() => change({ status: 'all', q: '', jobTitle: '' })}>
              {t('no_match.reset')}
            </Button>
          }
        />
      ) : (
        <div className="@container">
          <div
            aria-hidden
            className="hidden gap-4 px-4 pb-2 text-xs font-medium text-muted-foreground @3xl:grid @3xl:grid-cols-[minmax(12rem,2fr)_minmax(0,1.2fr)_10rem_11rem_6rem]"
          >
            <span>{t('columns.employee')}</span>
            <span>{t('columns.job_title')}</span>
            <span>{t('columns.status')}</span>
            <span>{t('columns.progress')}</span>
            <span className="text-right">{t('columns.bonus')}</span>
          </div>
          <ul className="team-table-glass__rows divide-y rounded-xl border" aria-label={t('list_label')}>
            {rows.map((member) => (
              <li key={member.employeeId}>
                <MemberRow
                  member={member}
                  avatar={avatars.get(member.employeeId)}
                  percent={member.employeeId in snapshotPercent ? (snapshotPercent[member.employeeId] ?? null) : member.percent}
                  to={`/team/${member.employeeId}${suffix}`}
                  language={i18n.language}
                  // Not final until the manager has finished the review and the quarter is published.
                  preliminary={!published && member.status !== 'reviewed'}
                />
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

interface MemberRowProps {
  member: TeamMember;
  avatar?: string | null;
  percent: number | null;
  to: string;
  language: string;
  /** The percent is computed from the scores entered so far, not a result. */
  preliminary: boolean;
}

function MemberRow({ member, avatar, percent, to, language, preliminary }: MemberRowProps) {
  const { t } = useTranslation('team');
  const share = member.total === 0 ? 0 : Math.round((member.scored / member.total) * 100);
  return (
    <Link
      to={to}
      // Narrow: the name and the percent share the first line, the rest stacks below.
      // Wide: five columns, and the percent goes back to its place (the last cell).
      className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-2 p-4 outline-none transition-colors duration-(--motion-fast) first:rounded-t-xl last:rounded-b-xl hover:bg-accent focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring @3xl:grid-cols-[minmax(12rem,2fr)_minmax(0,1.2fr)_10rem_11rem_6rem] @3xl:items-center"
    >
      <span className="flex min-w-0 items-center gap-3">
        <Avatar>
          {avatar ? <AvatarImage src={avatar} alt="" /> : null}
          <AvatarFallback>{initialsOf(member.displayName)}</AvatarFallback>
        </Avatar>
        <span className="truncate text-sm font-medium">{member.displayName}</span>
      </span>
      <span className="col-span-2 truncate text-sm text-muted-foreground @3xl:col-span-1">{member.jobTitle.name}</span>
      <span className="col-span-2 @3xl:col-span-1">
        <MemberStatusBadge status={member.status} returned={member.returned} />
      </span>
      <span className="col-span-2 flex flex-col gap-1.5 @3xl:col-span-1">
        <span className="text-xs text-muted-foreground tabular-nums">
          {t('row.scored', { done: member.scored, total: member.total })}
        </span>
        <span
          role="progressbar"
          aria-label={t('row.progress_label', { name: member.displayName })}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={share}
          className="h-1.5 overflow-hidden rounded-full bg-border"
        >
          <span className="block h-full origin-left bg-indicator" style={{ transform: `scaleX(${share / 100})` }} />
        </span>
      </span>
      <span className="col-start-2 row-start-1 flex flex-col items-end text-sm font-medium tabular-nums @3xl:col-start-auto @3xl:row-start-auto">
        <span className="sr-only">{t('columns.bonus')}: </span>
        {percent === null ? '—' : formatPercent(percent, language)}
        {percent !== null && preliminary ? (
          <span className="text-xs font-normal text-muted-foreground" title={t('row.preliminary_hint')}>
            {t('row.preliminary')}
          </span>
        ) : null}
      </span>
    </Link>
  );
}
