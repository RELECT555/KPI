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

/**
 * Title, the quarter (switchable to a past one, `?period=`) and its dates.
 * How far the review has got lives in the readiness panel below: it answers «can I publish», and so does this number.
 */
export function TeamHeader({ period, actions }: Props) {
  const { t, i18n } = useTranslation('team');
  const [, setParams] = useSearchParams();
  const periods = usePeriodsListQuery();
  const current = usePeriodsCurrentQuery();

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
    <header className="flex flex-wrap items-start justify-between gap-4">
      <div className="flex flex-col gap-2">
        <h1 className="text-2xl leading-8 font-semibold tracking-tight">{t('title')}</h1>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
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
          <span className="text-sm text-muted-foreground tabular-nums">
            {formatDate(period.startsOn, i18n.language)} – {formatDate(period.endsOn, i18n.language)}
          </span>
          {period.status === 'active' ? (
            <>
              {/* Only where the two dates share a line: a rule left hanging at the start of a wrapped one reads as a glitch. */}
              <span aria-hidden className="hidden h-4 w-px bg-border sm:block" />
              <span className="text-sm text-muted-foreground tabular-nums">
                {t('period.deadline', { date: formatDate(period.deadlineOn, i18n.language) })}
              </span>
            </>
          ) : null}
        </div>
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </header>
  );
}
