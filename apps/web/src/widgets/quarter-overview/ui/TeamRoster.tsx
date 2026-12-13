import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { countByStatus, initialsOf, type StatusFilter, type TeamMember } from '@/entities/team-member';
import { cn, hoverMotion } from '@/shared/lib';
import { formatPercent } from '@/shared/lib/format';
import { Avatar, AvatarFallback, StateMessage, Toggle } from '@/shared/ui';
import { byAttention } from '../lib/roster';
import { Bar, SectionLink } from './parts';

/** In the order they are sorted: the filters read like the table. */
const FILTERS: readonly StatusFilter[] = ['all', 'submitted', 'draft', 'reviewed'];

/** Rows shown; the rest are one link away, in the full team list. */
const VISIBLE = 8;

/** One grid for the header and every row, so the columns line up. */
const COLUMNS = '@3xl:grid-cols-[minmax(12rem,2fr)_minmax(9rem,1fr)_7rem_5rem]';

const TONE = {
  draft: 'text-muted-foreground',
  submitted: 'text-warning',
  reviewed: 'text-success',
} as const;

/**
 * The team of an open quarter as one table, sorted by what needs the manager. The filter is ephemeral screen state
 * (not the URL): the full list with URL filters is `/team`, and the link below carries the chosen stage there.
 */
export function TeamRoster({ members }: { members: readonly TeamMember[] }) {
  const { t } = useTranslation('overview');
  const [filter, setFilter] = useState<StatusFilter>('all');
  const counts = countByStatus(members);
  const rows = byAttention(members).filter((m) => filter === 'all' || m.status === filter);
  const shown = rows.slice(0, VISIBLE);

  return (
    <section aria-labelledby="overview-team" className="@container flex flex-col gap-3">
      {/* The section is named for screen readers only: the table right below says what it is. */}
      <h2 id="overview-team" className="sr-only">
        {t('team.title')}
      </h2>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        {members.length > 0 ? (
          <div role="group" aria-label={t('roster.filter')} className="flex flex-wrap gap-1">
            {FILTERS.filter((status) => status === 'all' || counts[status] > 0 || filter === status).map((status) => (
              <Toggle key={status} size="sm" className="text-muted-foreground" pressed={filter === status} onPressedChange={() => setFilter(status)}>
                {status === 'all' ? t('roster.all') : t(`stage.${status}.title`)}
                <span className="text-muted-foreground tabular-nums">{counts[status]}</span>
              </Toggle>
            ))}
          </div>
        ) : (
          <span />
        )}
        <SectionLink to="/team">{t('team.open')}</SectionLink>
      </div>

      {members.length === 0 ? (
        <StateMessage artwork="empty-team" title={t('team.empty_title')} description={t('team.empty_text')} />
      ) : (
        <>
          <div className="overflow-hidden rounded-xl border bg-background">
            <div aria-hidden className={cn('hidden gap-x-6 border-b px-6 py-2 text-xs font-medium text-muted-foreground @3xl:grid', COLUMNS)}>
              <span>{t('roster.columns.employee')}</span>
              <span>{t('roster.columns.stage')}</span>
              <span>{t('roster.columns.scored')}</span>
              <span className="text-right">{t('roster.columns.bonus')}</span>
            </div>

            {shown.length === 0 ? (
              <p role="status" className="px-6 py-8 text-sm text-muted-foreground">
                {t(`stage.${filter === 'all' ? 'draft' : filter}.empty`)}
              </p>
            ) : (
              <ul aria-label={t('roster.list')} className="divide-y">
                {shown.map((member) => (
                  <li key={member.employeeId}>
                    <Row member={member} />
                  </li>
                ))}
              </ul>
            )}

            {rows.length > VISIBLE ? (
              <div className="border-t px-4 py-3 sm:px-6">
                <SectionLink to={filter === 'all' ? '/team' : `/team?status=${filter}`}>{t('stage.all', { total: rows.length })}</SectionLink>
              </div>
            ) : null}
          </div>
        </>
      )}
    </section>
  );
}

function Row({ member }: { member: TeamMember }) {
  const { t, i18n } = useTranslation('overview');
  const tone = TONE[member.status];
  const stage = member.status === 'draft' && member.returned ? 'returned' : member.status;
  const done = member.total > 0 && member.scored === member.total;
  // Until the review is finished the percent is computed from the scores entered so far.
  const preliminary = member.status !== 'reviewed' && member.percent !== null;

  return (
    <Link
      to={`/team/${member.employeeId}`}
      className={cn(
        'grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-6 gap-y-3 px-4 py-3 outline-none hover:bg-accent focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring sm:px-6',
        COLUMNS,
        hoverMotion,
      )}
    >
      <span className="col-start-1 row-start-1 flex min-w-0 items-center gap-3">
        <Avatar>
          <AvatarFallback>{initialsOf(member.displayName)}</AvatarFallback>
        </Avatar>
        <span className="flex min-w-0 flex-col">
          <span className="truncate text-sm font-medium" title={member.displayName}>
            {member.displayName}
          </span>
          <span className="truncate text-xs text-muted-foreground">{member.jobTitle.name}</span>
        </span>
      </span>

      {/* Phone: its own line under the name. Wide: the two cells join the row's grid. */}
      <span className="col-span-2 row-start-2 flex items-center justify-between gap-6 @3xl:contents">
        <span className={cn('text-sm font-medium', tone)}>{stage === 'returned' ? t('stage.returned') : t(`stage.${stage}.title`)}</span>
        <span className="flex w-28 flex-col gap-1.5 @3xl:w-auto">
          <span className={cn('text-sm tabular-nums', member.scored === 0 && 'text-muted-foreground')}>
            {member.total === 0 ? '—' : t('roster.scored', { done: member.scored, total: member.total })}
          </span>
          {/* A bar of nothing says nothing: it appears once the scoring has started. */}
          {member.scored > 0 ? <Bar value={(member.scored / member.total) * 100} className={done ? 'bg-indicator-success' : undefined} /> : null}
        </span>
      </span>

      <span className="col-start-2 row-start-1 flex flex-col text-right @3xl:col-start-4">
        {member.percent === null ? (
          <span className="text-sm text-muted-foreground">—</span>
        ) : (
          <span className={cn('text-sm tabular-nums', preliminary ? 'text-muted-foreground' : 'font-medium')}>{formatPercent(member.percent, i18n.language)}</span>
        )}
        {preliminary ? (
          <span className="text-xs text-muted-foreground" title={t('roster.preliminary_hint')}>
            {t('roster.preliminary')}
          </span>
        ) : null}
      </span>
    </Link>
  );
}
