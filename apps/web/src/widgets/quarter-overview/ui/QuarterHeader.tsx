import { format } from 'date-fns';
import { enUS, ru } from 'date-fns/locale';
import { useTranslation } from 'react-i18next';
import { PeriodStatusBadge, type Period } from '@/entities/period';
import { cn } from '@/shared/lib';
import { formatDate } from '@/shared/lib/format';
import { daysLeft, formatDays, scheduleMonths } from '../lib/schedule';

/** Which quarter, its state, and, while it is open, how much time is left before the deadline. */
export function QuarterHeader({ period }: { period: Period }) {
  const { t, i18n } = useTranslation('overview');
  const lng = i18n.language;

  return (
    <header className="flex flex-wrap items-end justify-between gap-x-12 gap-y-6">
      <div className="flex flex-col gap-2">
        <h1 className="text-[28px] leading-[34px] font-semibold">{t('title')}</h1>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
          <span className="font-medium">{period.title}</span>
          <PeriodStatusBadge status={period.status} />
          <span className="text-muted-foreground tabular-nums">
            {period.status === 'published' && period.publishedAt
              ? t('published_on', { date: formatDate(period.publishedAt, lng) })
              : `${formatDate(period.startsOn, lng)} – ${formatDate(period.endsOn, lng)}`}
          </span>
        </div>
      </div>
      {period.status === 'active' ? <Schedule period={period} /> : null}
    </header>
  );
}

/**
 * The quarter as its months up to the deadline; a month's width is its days, the filled part has passed.
 * The picture is decorative, the words above it say the same. The deadline blocks nothing (business logic §6),
 * so a missed one is a warning, not an error.
 */
function Schedule({ period }: { period: Period }) {
  const { t, i18n } = useTranslation('overview');
  const lng = i18n.language;
  const today = new Date();
  const left = daysLeft(period.deadlineOn, today);
  const months = scheduleMonths(period.startsOn, period.deadlineOn, today);
  const locale = lng.startsWith('en') ? enUS : ru;

  return (
    <div className="flex w-full flex-col gap-2 sm:w-96">
      <p className="flex items-baseline justify-between gap-4 text-sm">
        <span className={cn('font-medium', left < 0 && 'text-warning')}>
          {left > 0
            ? t('schedule.left', { days: formatDays(left, lng) })
            : left === 0
              ? t('schedule.today')
              : t('schedule.overdue', { days: formatDays(-left, lng) })}
        </span>
        <span className="text-muted-foreground tabular-nums">{formatDate(period.deadlineOn, lng)}</span>
      </p>
      <div aria-hidden className="flex gap-1">
        {months.map((month) => (
          <div key={month.start.toISOString()} className="min-w-0 basis-0 overflow-hidden" style={{ flexGrow: month.days }}>
            <div className="h-1.5 overflow-hidden rounded-full bg-border">
              <div className="h-full origin-left bg-indicator" style={{ transform: `scaleX(${month.elapsed})` }} />
            </div>
            {/* A part of a few days has no room for its name. */}
            {month.days >= 10 ? (
              <span className={cn('mt-1 block text-xs', month.current ? 'font-medium' : 'text-muted-foreground')}>
                {format(month.start, 'LLLL', { locale }).slice(0, 3)}
              </span>
            ) : null}
          </div>
        ))}
      </div>
    </div>
  );
}
