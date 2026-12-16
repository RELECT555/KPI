import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { usePeriodsListQuery, type Period } from '@/entities/period';
import { Button, ConfirmDialog, Skeleton, StateMessage } from '@/shared/ui';
import { MetricPlanEditor } from './MetricPlanEditor';
import { QuarterSelector } from './QuarterSelector';

export function QuartersPage() {
  const { t } = useTranslation('periods');
  const periods = usePeriodsListQuery();
  const [selectedId, setSelectedId] = useState<string>();
  const [dirty, setDirty] = useState(false);
  const [pendingId, setPendingId] = useState<string>();
  const selected = periods.data?.find((period) => period.id === selectedId) ?? periods.data?.[0];
  const select = (period: Period) => { if (dirty) setPendingId(period.id); else setSelectedId(period.id); };

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl leading-8 font-semibold tracking-tight">{t('admin.title')}</h1>
      </header>
      {periods.isLoading ? <Skeleton className="h-20" /> : periods.isError ? (
        <StateMessage role="alert" title={t('admin.error')} action={<Button variant="outline" onClick={() => void periods.refetch()}>{t('admin.retry')}</Button>} />
      ) : selected && periods.data ? (
        <MetricPlanEditor key={selected.id} period={selected} onDirtyChange={setDirty} quarterSelector={<QuarterSelector periods={periods.data} selected={selected} onSelect={select} />} />
      ) : (
        <StateMessage title={t('admin.empty')} action={<QuarterSelector periods={periods.data ?? []} onSelect={select} />} />
      )}
      <ConfirmDialog open={pendingId !== undefined} onOpenChange={(value) => { if (!value) setPendingId(undefined); }} title={t('plan.switch_title')} description={t('plan.switch_description')} confirm={t('plan.switch_confirm')} cancel={t('create.cancel')} onConfirm={() => { setSelectedId(pendingId); setPendingId(undefined); setDirty(false); }} />
    </div>
  );
}
