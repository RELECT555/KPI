import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Users } from 'lucide-react';
import { useResultsTeamQuery } from '@/entities/result';
import { cn, hoverMotion } from '@/shared/lib';
import { formatPercent } from '@/shared/lib/format';
import { StateMessage } from '@/shared/ui';
import { Bar, SectionError, SectionLink, SectionSkeleton } from './parts';

const VISIBLE = 12;

/** A published quarter for the one who reviews: everyone's percent from the snapshot, highest first. */
export function TeamResults({ periodId, actions }: { periodId: string; actions?: ReactNode }) {
  const { t, i18n } = useTranslation('overview');
  const query = useResultsTeamQuery({ periodId });

  if (query.isLoading) return <SectionSkeleton />;
  if (!query.data) return <SectionError onRetry={() => void query.refetch()} />;

  const members = [...query.data.members].sort((a, b) => (b.percent ?? -1) - (a.percent ?? -1));

  return (
    <section aria-labelledby="overview-results" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="overview-results" className="text-base font-semibold">
          {t('results.title')}
        </h2>
        {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
      </div>
      {members.length === 0 ? (
        <StateMessage icon={<Users />} title={t('team.empty_title')} description={t('team.empty_text')} />
      ) : (
        <ul className="divide-y rounded-xl border bg-background">
          {members.slice(0, VISIBLE).map((member) => (
            <li key={member.employeeId} className="group">
              <Link
                to={`/team/${member.employeeId}`}
                className={cn(
                  'grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-6 gap-y-2 px-4 py-3 outline-none group-first:rounded-t-xl group-last:rounded-b-xl hover:bg-accent focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring sm:grid-cols-[minmax(0,16rem)_minmax(0,1fr)_4rem] sm:px-6',
                  hoverMotion,
                )}
              >
                <span className="flex min-w-0 flex-col">
                  <span className="truncate text-sm font-medium">{member.displayName}</span>
                  <span className="truncate text-xs text-muted-foreground">{member.jobTitle.name}</span>
                </span>
                <span className="order-last col-span-2 sm:order-none sm:col-span-1">
                  <Bar value={member.percent ?? 0} />
                </span>
                <span className="text-right text-sm font-medium tabular-nums">
                  {member.percent === null ? '—' : formatPercent(member.percent, i18n.language)}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {members.length > VISIBLE ? <SectionLink to="/team">{t('stage.all', { total: members.length })}</SectionLink> : null}
    </section>
  );
}
