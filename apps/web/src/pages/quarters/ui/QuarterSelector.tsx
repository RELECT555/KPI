import { useState } from 'react';
import { CalendarDays, Check, ChevronDown } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { PeriodStatusBadge, standardQuarters, usePeriodsCreateMutation, type Period } from '@/entities/period';
import { newIdempotencyKey } from '@/shared/api/idempotency';
import { errorMessage } from '@/shared/lib';
import { Button, Popover, PopoverContent, PopoverTrigger } from '@/shared/ui';

interface Props {
  periods: readonly Period[];
  selected?: Period;
  /** Called with an existing or just-started quarter. */
  onSelect: (period: Period) => void;
}

/**
 * The standard quarters (Q1–Q4 of neighbouring years) are always listed. An existing one opens; a «not started» one is
 * started by a click — the server derives title and dates. The department keeps at most one active quarter, so while
 * one is active the not-started ones are shown but unavailable.
 */
export function QuarterSelector({ periods, selected, onSelect }: Props) {
  const { t } = useTranslation('periods');
  const [open, setOpen] = useState(false);
  const [create, { isLoading }] = usePeriodsCreateMutation();
  const blocked = periods.some((period) => period.status === 'active');
  const quarters = standardQuarters(periods, new Date());
  const years = [...new Set(quarters.map((q) => q.year))];

  const start = async (year: number, quarter: 1 | 2 | 3 | 4) => {
    try {
      const period = await create({ 'idempotency-key': newIdempotencyKey(), periodCreateBodyInput: { year, quarter } }).unwrap();
      toast.success(t('create.created', { title: period.title }));
      setOpen(false);
      onSelect(period);
    } catch (error) {
      toast.error(errorMessage(error, t) || t('plan.quarter_start_failed'));
    }
  };

  const rowClass = 'flex w-full items-center gap-3 rounded-md px-2.5 py-2.5 text-left text-sm outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50';
  const label = selected?.title ?? t('plan.quarter_picker_title');

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="outline" className="gap-2.5" aria-label={`${t('plan.quarter_label')}: ${label}`}>
          <CalendarDays aria-hidden className="text-muted-foreground" /><span>{label}</span><ChevronDown aria-hidden className="text-muted-foreground" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" sideOffset={8} className="w-80 max-w-[calc(100vw-2rem)] overflow-hidden p-0">
        <div className="border-b px-4 py-3"><p className="text-sm font-semibold">{t('plan.quarter_picker_title')}</p><p className="mt-0.5 text-xs text-muted-foreground">{t('plan.quarter_picker_hint')}</p></div>
        <div className="max-h-80 overflow-y-auto p-1.5">
          {years.map((year) => (
            <div key={year}>
              <p className="px-2.5 pt-2 pb-1 text-xs font-medium text-muted-foreground">{year}</p>
              {quarters.filter((q) => q.year === year).map(({ quarter, period }) => period ? (
                <button key={period.id} type="button" aria-current={period.id === selected?.id ? 'true' : undefined} onClick={() => { setOpen(false); if (period.id !== selected?.id) onSelect(period); }} className={rowClass}>
                  <span className="min-w-0 flex-1 font-medium">{period.title}</span><PeriodStatusBadge status={period.status} />
                  <span className="flex size-4 shrink-0 items-center justify-center">{period.id === selected?.id ? <Check aria-label={t('plan.current_quarter')} className="size-4 text-primary" /> : null}</span>
                </button>
              ) : (
                <button key={`${year}-${quarter}`} type="button" disabled={blocked || isLoading} title={blocked ? t('plan.quarter_blocked') : undefined} onClick={() => void start(year, quarter)} className={rowClass}>
                  <span className="min-w-0 flex-1 font-medium text-muted-foreground">{`Q${quarter} ${year}`}</span>
                  <span className="text-xs text-muted-foreground">{t('plan.quarter_not_started')}</span>
                  <span className="size-4 shrink-0" />
                </button>
              ))}
            </div>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}
