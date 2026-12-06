import type { ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ChevronDown } from 'lucide-react';
import {
  PeriodStatusBadge,
  usePeriodsCurrentQuery,
  usePeriodsListQuery,
  type Period,
} from '@/entities/period';
import { useReviewsListQuery } from '@/entities/team-member';
import { formatDate } from '@/shared/lib/format';
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/shared/ui';

interface Props {
  period: Period;
  /** Buttons of the screen (create, export): the page decides which exist. */
  actions?: ReactNode;
}

/** Title, the quarter (switchable to a past one, `?period=`), its dates and how far the review has got. */
export function TeamHeader({ period, actions }: Props) {
  const { t, i18n } = useTranslation('team');
  const [, setParams] = useSearchParams();
  const periods = usePeriodsListQuery();
  const current = usePeriodsCurrentQuery();
  const team = useReviewsListQuery({ periodId: period.id });

  const reviewed = team.data?.filter((m) => m.status === 'reviewed').length ?? 0;
  const total = team.data?.length ?? 0;
  const share = total === 0 ? 0 : Math.round((reviewed / total) * 100);
  const choices = periods.data ?? [];

  const choose = (id: string) =>
    setParams(
      (prev) => {
        const out = new URLSearchParams(prev);
        // Filters belong to one list: another quarter starts clean. The current quarter is the URL without `period`.
        out.delete('status');
        out.delete('q');
        out.delete('jobTitle');
        if (id === current.data?.id) out.delete('period');
        else out.set('period', id);
        return out;
      },
      { replace: false },
    );

  return (
    <header className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex flex-col gap-2">
          <h1 className="text-[28px] leading-[34px] font-semibold">{t('title')}</h1>
          <div className="flex flex-wrap items-center gap-2">
            {choices.length > 1 ? (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="outline" size="sm" aria-label={t('period.choose')}>
                    {period.title}
                    <ChevronDown aria-hidden />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start">
                  <DropdownMenuRadioGroup value={period.id} onValueChange={choose}>
                    {choices.map((p) => (
                      <DropdownMenuRadioItem key={p.id} value={p.id}>
                        {p.title}
                        <span className="ml-2 text-xs text-muted-foreground">{t(`period.status.${p.status}`)}</span>
                      </DropdownMenuRadioItem>
                    ))}
                  </DropdownMenuRadioGroup>
                </DropdownMenuContent>
              </DropdownMenu>
            ) : (
              <span className="text-sm font-medium">{period.title}</span>
            )}
            <PeriodStatusBadge status={period.status} />
            <span className="text-sm text-muted-foreground">
              {formatDate(period.startsOn, i18n.language)} – {formatDate(period.endsOn, i18n.language)}
              {period.status === 'active' ? ` · ${t('period.deadline', { date: formatDate(period.deadlineOn, i18n.language) })}` : ''}
            </span>
          </div>
        </div>
        {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
      </div>

      {total > 0 ? (
        <div className="flex flex-col gap-1.5">
          <p className="text-sm text-muted-foreground tabular-nums">{t('progress.reviewed', { done: reviewed, total })}</p>
          <div
            role="progressbar"
            aria-label={t('progress.label')}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={share}
            className="h-1.5 max-w-md overflow-hidden rounded-full bg-border"
          >
            <div className="h-full origin-left bg-success transition-transform duration-(--motion-slow) ease-panel" style={{ transform: `scaleX(${share / 100})` }} />
          </div>
        </div>
      ) : null}
    </header>
  );
}
