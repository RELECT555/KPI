import { useState } from 'react';
import { CalendarDays, CalendarPlus, Check, ChevronDown } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { PeriodStatusBadge, usePeriodsListQuery } from '@/entities/period';
import { CreatePeriodDialog } from '@/features/create-period';
import { Button, ConfirmDialog, Popover, PopoverContent, PopoverTrigger, Skeleton, StateMessage } from '@/shared/ui';
import { MetricPlanEditor } from './MetricPlanEditor';

export function QuartersPage() {
  const { t } = useTranslation('periods');
  const periods = usePeriodsListQuery();
  const [open, setOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<string>();
  const [dirty, setDirty] = useState(false);
  const [pendingId, setPendingId] = useState<string>();
  const [selectorOpen, setSelectorOpen] = useState(false);
  const selected = periods.data?.find((period) => period.id === selectedId) ?? periods.data?.[0];
  const canCreate = periods.isSuccess && !periods.data.some((period) => period.status === 'active');

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl leading-8 font-semibold tracking-tight">{t('admin.title')}</h1>
        {canCreate ? <Button onClick={() => setOpen(true)}><CalendarPlus aria-hidden />{t('admin.create')}</Button> : null}
      </header>
      {periods.isLoading ? <Skeleton className="h-20" /> : periods.isError ? (
        <StateMessage role="alert" title={t('admin.error')} action={<Button variant="outline" onClick={() => void periods.refetch()}>{t('admin.retry')}</Button>} />
      ) : selected && periods.data ? (
        <MetricPlanEditor key={selected.id} period={selected} onDirtyChange={setDirty} quarterSelector={
          <Popover open={selectorOpen} onOpenChange={setSelectorOpen}>
            <PopoverTrigger asChild>
              <Button variant="outline" className="gap-2.5" aria-label={`${t('plan.quarter_label')}: ${selected.title}`}>
                <CalendarDays aria-hidden className="text-muted-foreground" /><span>{selected.title}</span><ChevronDown aria-hidden className="text-muted-foreground" />
              </Button>
            </PopoverTrigger>
            <PopoverContent align="start" sideOffset={8} className="w-80 max-w-[calc(100vw-2rem)] overflow-hidden p-0">
              <div className="border-b px-4 py-3"><p className="text-sm font-semibold">{t('plan.quarter_picker_title')}</p><p className="mt-0.5 text-xs text-muted-foreground">{t('plan.quarter_picker_hint')}</p></div>
              <div className="max-h-80 overflow-y-auto p-1.5">
                {[...new Set(periods.data.map((period) => period.year))].map((year) => (
                  <div key={year}>
                    <p className="px-2.5 pt-2 pb-1 text-xs font-medium text-muted-foreground">{year}</p>
                    {periods.data.filter((period) => period.year === year).map((period) => (
                      <button key={period.id} type="button" aria-current={period.id === selected.id ? 'true' : undefined} onClick={() => { setSelectorOpen(false); if (period.id === selected.id) return; if (dirty) setPendingId(period.id); else setSelectedId(period.id); }} className="flex w-full items-center gap-3 rounded-md px-2.5 py-2.5 text-left text-sm outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring">
                        <span className="min-w-0 flex-1 font-medium">{period.title}</span><PeriodStatusBadge status={period.status} />
                        <span className="flex size-4 shrink-0 items-center justify-center">{period.id === selected.id ? <Check aria-label={t('plan.current_quarter')} className="size-4 text-primary" /> : null}</span>
                      </button>
                    ))}
                  </div>
                ))}
              </div>
            </PopoverContent>
          </Popover>
        } />
      ) : <StateMessage title={t('admin.empty')} />}
      <ConfirmDialog open={pendingId !== undefined} onOpenChange={(value) => { if (!value) setPendingId(undefined); }} title={t('plan.switch_title')} description={t('plan.switch_description')} confirm={t('plan.switch_confirm')} cancel={t('create.cancel')} onConfirm={() => { setSelectedId(pendingId); setPendingId(undefined); setDirty(false); }} />
      <CreatePeriodDialog open={open} onOpenChange={setOpen} />
    </div>
  );
}
