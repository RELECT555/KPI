import { ArrowRight, CalendarDays } from 'lucide-react';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import type { UserPeriod } from '@/entities/account';
import { useCan } from '@/entities/permission';
import { PeriodStatusBadge } from '@/entities/period';
import { cn } from '@/shared/lib';
import { formatDate } from '@/shared/lib/format';
import { Button } from '@/shared/ui';
import { daysUntil, formatDays, quarterElapsed } from '../lib/deadline';

/**
 * The quarter the person is in and the one next step in it. Which step is decided by the granted actions,
 * never by the role (FE-INV-5); no action that fits, no link. The deadline blocks nothing (business logic §6),
 * so a missed one is a warning, not an error.
 */
export function QuarterCard({ period }: { period: UserPeriod | null }) {
  const { t } = useTranslation('profile');
  const headingId = useId();
  const canWriteSelf = useCan('review.self.write');
  const canReadOwn = useCan('results.read.own');
  const canReadTeam = useCan('results.read.department');
  const canCreate = useCan('period.create');

  const next = !period
    ? null
    : canReadTeam
      ? { to: '/team', label: t('quarter.open_team') }
      : period.status === 'published' && canReadOwn
        ? { to: '/result', label: t('quarter.open_result') }
        : period.status === 'active' && canWriteSelf
          ? { to: '/self-assessment', label: t('quarter.open_self') }
          : null;

  return (
    <section
      aria-labelledby={headingId}
      className="flex h-full flex-col gap-5 rounded-2xl border bg-background p-6 shadow-sm"
    >
      <div className="flex items-center gap-3">
        <span className="flex size-10 items-center justify-center rounded-xl bg-muted text-muted-foreground">
          <CalendarDays className="size-5" aria-hidden />
        </span>
        <h2 id={headingId} className="text-base leading-6 font-semibold">
          {t('quarter.title')}
        </h2>
      </div>
      {period ? (
        <>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <span className="text-xl font-semibold tracking-tight">
              {period.title}
            </span>
            <PeriodStatusBadge status={period.status} />
          </div>
          {period.status === 'active' ? <Deadline period={period} /> : null}
          {next ? (
            <Button asChild variant="outline" className="mt-auto w-full">
              <Link to={next.to}>
                {next.label}
                <ArrowRight className="size-4" aria-hidden />
              </Link>
            </Button>
          ) : null}
        </>
      ) : (
        <>
          <div className="flex flex-col gap-1">
            <p className="text-sm font-medium">{t('quarter.empty_title')}</p>
            <p className="text-sm text-muted-foreground">
              {t(
                canCreate ? 'quarter.empty_text_create' : 'quarter.empty_text',
              )}
            </p>
          </div>
          {canCreate ? (
            <Button asChild variant="outline" className="mt-auto w-full">
              <Link to="/team?create=period">{t('quarter.create')}</Link>
            </Button>
          ) : null}
        </>
      )}
    </section>
  );
}

/** Words first, the bar only repeats them (it is hidden from assistive tech). */
function Deadline({ period }: { period: UserPeriod }) {
  const { t, i18n } = useTranslation('profile');
  const language = i18n.language;
  const today = new Date();
  const left = daysUntil(period.deadline, today);
  const elapsed = quarterElapsed(
    period.year,
    period.quarter,
    period.deadline,
    today,
  );

  return (
    <div className="flex flex-col gap-2">
      <p className="flex items-baseline justify-between gap-4 text-sm">
        <span className={cn('font-medium', left < 0 && 'text-warning')}>
          {left > 0
            ? t('quarter.left', { days: formatDays(left, language) })
            : left === 0
              ? t('quarter.today')
              : t('quarter.overdue', { days: formatDays(-left, language) })}
        </span>
        <span className="text-muted-foreground tabular-nums">
          {formatDate(period.deadline, language)}
        </span>
      </p>
      <div aria-hidden className="h-2 overflow-hidden rounded-full bg-muted">
        <div
          className="h-full origin-left rounded-full bg-indicator"
          style={{ transform: `scaleX(${elapsed})` }}
        />
      </div>
    </div>
  );
}
