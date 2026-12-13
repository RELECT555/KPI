import { useEffect, useState, type DragEvent, type ReactNode } from 'react';
import { Check, ClipboardList, GripVertical, LockKeyhole, Plus, Search, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useMetricsListQuery } from '@/entities/metric';
import { usePeriodMetricPlanQuery, useUpdatePeriodMetricPlanMutation, type Period } from '@/entities/period';
import { errorMessage, parseApiError } from '@/shared/lib';
import { Button, ConfirmDialog, Skeleton, StateMessage } from '@/shared/ui';

export function MetricPlanEditor({ period, onDirtyChange, quarterSelector }: { period: Period; onDirtyChange?: (dirty: boolean) => void; quarterSelector?: ReactNode }) {
  const { t } = useTranslation('periods');
  const plan = usePeriodMetricPlanQuery({ id: period.id });
  const catalog = useMetricsListQuery(undefined, { skip: period.status === 'published' });
  if (plan.isLoading || (period.status === 'active' && catalog.isLoading)) return <div className="space-y-4">{quarterSelector}<Skeleton className="h-48" /></div>;
  if (plan.isError || (period.status === 'active' && catalog.isError) || !plan.data) {
    return <div className="space-y-4">{quarterSelector}<StateMessage role="alert" title={t('plan.load_error')} action={<Button variant="outline" onClick={() => { void plan.refetch(); if (period.status === 'active') void catalog.refetch(); }}>{t('admin.retry')}</Button>} /></div>;
  }
  if (period.status === 'published') return (
    <section className="space-y-4" aria-label={t('plan.heading', { title: period.title })}>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-4">
        <div className="flex flex-wrap items-center gap-3"><h2 className="text-lg font-semibold">{quarterSelector ? t('plan.title') : t('plan.heading', { title: period.title })}</h2>{quarterSelector}</div>
        <span className="inline-flex items-center gap-1.5 rounded-md bg-muted px-2.5 py-1.5 text-xs font-medium text-muted-foreground"><LockKeyhole aria-hidden className="size-3.5" />{t('plan.read_only')}</span>
      </div>
      <div className="min-h-[65vh] rounded-xl border border-dashed bg-background p-5 sm:p-7">
        {plan.data.metrics.length ? <ul className="grid content-start gap-3 sm:grid-cols-2 xl:grid-cols-3">{plan.data.metrics.map((metric) => <li className="rounded-lg border bg-background p-4 font-medium" key={metric.id}>{metric.title}</li>)}</ul> : <p className="text-sm text-muted-foreground">{t('plan.empty_published')}</p>}
      </div>
    </section>
  );
  return <EditablePlan key={`${period.id}:${plan.data.version}`} period={period} initial={plan.data} catalog={catalog.data ?? []} quarterSelector={quarterSelector} onDirtyChange={onDirtyChange} onRefresh={() => { void plan.refetch(); }} />;
}

function EditablePlan({ period, initial, catalog, onRefresh, onDirtyChange, quarterSelector }: {
  period: Period;
  initial: { version: number; metrics: { id: string; title: string }[] };
  catalog: { id: string; title: string; description: string }[];
  onRefresh: () => void;
  onDirtyChange?: (dirty: boolean) => void;
  quarterSelector?: ReactNode;
}) {
  const { t } = useTranslation('periods');
  const [selected, setSelected] = useState(() => initial.metrics.map((m) => m.id));
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [search, setSearch] = useState('');
  const [overCanvas, setOverCanvas] = useState(false);
  const [save, saving] = useUpdatePeriodMetricPlanMutation();
  const available = catalog.filter((metric) => !selected.includes(metric.id) && `${metric.title} ${metric.description}`.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()));
  const chosen = selected.flatMap((id) => {
    const metric = catalog.find((item) => item.id === id);
    if (metric) return [metric];
    const previous = initial.metrics.find((item) => item.id === id);
    return previous ? [{ ...previous, description: '' }] : [];
  });
  const original = new Set(initial.metrics.map((metric) => metric.id));
  const dirty = selected.length !== original.size || selected.some((id) => !original.has(id));
  useEffect(() => { onDirtyChange?.(dirty); }, [dirty, onDirtyChange]);
  const move = (id: string, intoPlan: boolean) => {
    if (intoPlan && !catalog.some((metric) => metric.id === id)) return;
    setSelected((current) => intoPlan ? current.includes(id) ? current : [...current, id] : current.filter((value) => value !== id));
    setError(undefined);
  };
  const drop = (event: DragEvent<HTMLElement>, intoPlan: boolean) => {
    event.preventDefault();
    setOverCanvas(false);
    move(event.dataTransfer.getData('text/plain'), intoPlan);
  };
  const submit = async (confirmReset: boolean) => {
    setError(undefined);
    try {
      await save({ id: period.id, body: { version: initial.version, metricIds: selected, confirmReset } }).unwrap();
      setPending(false);
    } catch (reason) {
      const code = parseApiError(reason).code;
      if (code === 'period.plan_reset_confirmation_required') setPending(true);
      else if (code === 'period.version_conflict') { setPending(false); setConflict(true); setError(t('plan.conflict')); }
      else { setPending(false); setError(errorMessage(reason, t)); }
    }
  };
  return (
    <section className="space-y-5" aria-label={t('plan.heading', { title: period.title })}>
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-b pb-4">
        <div className="flex flex-wrap items-center gap-3"><h2 className="text-lg font-semibold">{quarterSelector ? t('plan.title') : t('plan.heading', { title: period.title })}</h2>{quarterSelector}</div>
        <div className="flex flex-wrap items-center gap-3">{dirty ? <span className="text-xs text-muted-foreground" aria-live="polite">{t('plan.unsaved')}</span> : null}{conflict ? <Button type="button" variant="outline" onClick={onRefresh}>{t('plan.reload')}</Button> : <Button type="button" disabled={!dirty || saving.isLoading} onClick={() => void submit(false)}>{t('plan.save')}</Button>}</div>
      </div>
      {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_20rem] xl:grid-cols-[minmax(0,1fr)_22rem]">
        <div data-testid="plan-canvas" className={`min-h-80 rounded-xl border p-5 transition-colors sm:p-6 ${overCanvas ? 'border-primary bg-primary-subtle' : 'bg-background'}`} onDragOver={(event) => { event.preventDefault(); setOverCanvas(true); }} onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOverCanvas(false); }} onDrop={(event) => drop(event, true)}>
          <div className="mb-5 flex flex-wrap items-start justify-between gap-3 border-b pb-4"><div><h3 className="font-semibold">{t('plan.selected')}</h3><p className="mt-1 text-sm text-muted-foreground">{t('plan.canvas_hint')}</p></div><span className="rounded-full bg-muted px-2.5 py-1 text-xs font-medium text-muted-foreground">{t('plan.count', { total: chosen.length })}</span></div>
          {chosen.length ? <ul className="grid content-start gap-3 sm:grid-cols-2 2xl:grid-cols-3">{chosen.map((metric) => <li key={metric.id} draggable onDragStart={(event) => event.dataTransfer.setData('text/plain', metric.id)} className="group flex min-w-0 items-start gap-3 rounded-lg border bg-background p-4"><div className="min-w-0 flex-1"><p className="break-words font-medium">{metric.title}</p>{metric.description ? <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{metric.description}</p> : null}</div><Button type="button" size="icon" variant="ghost" onClick={() => move(metric.id, false)} aria-label={t('plan.remove_named', { title: metric.title })}><X aria-hidden className="size-4" /></Button></li>)}</ul> : <div className="flex min-h-52 flex-col items-center justify-center px-6 text-center"><span className="flex size-12 items-center justify-center rounded-lg bg-muted text-muted-foreground"><ClipboardList aria-hidden className="size-5" /></span><p className="mt-4 font-medium">{t('plan.empty_title')}</p><p className="mt-1 max-w-xs text-sm text-muted-foreground">{t('plan.empty')}</p></div>}
        </div>
        <aside id="metric-catalog-panel" aria-labelledby="metric-catalog-title" className="flex min-w-0 flex-col overflow-hidden rounded-xl border bg-background lg:sticky lg:top-4" onDragOver={(event) => event.preventDefault()} onDrop={(event) => drop(event, false)}>
          <div className="border-b px-5 py-4"><h3 id="metric-catalog-title" className="font-semibold">{t('plan.catalog')}</h3><p className="mt-1 text-sm text-muted-foreground">{t('plan.catalog_hint')}</p><div className="relative mt-4"><Search aria-hidden className="pointer-events-none absolute top-3 left-3 size-4 text-muted-foreground" /><input aria-label={t('plan.search')} placeholder={t('plan.search')} value={search} onChange={(event) => setSearch(event.target.value)} className="h-10 w-full rounded-md border border-input bg-background pr-3 pl-9 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2" /></div></div>
          <div className="max-h-[32rem] min-h-0 overflow-y-auto p-3">{available.length ? <ul className="space-y-1">{available.map((metric) => <li key={metric.id} draggable onDragStart={(event) => event.dataTransfer.setData('text/plain', metric.id)} className="group flex cursor-grab items-start gap-2 rounded-md p-2.5 hover:bg-muted active:cursor-grabbing"><GripVertical aria-hidden className="mt-1 size-4 shrink-0 text-muted-foreground" /><div className="min-w-0 flex-1"><p className="break-words text-sm font-medium">{metric.title}</p>{metric.description ? <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{metric.description}</p> : null}</div><Button type="button" size="icon" variant="ghost" onClick={() => move(metric.id, true)} aria-label={t('plan.add_named', { title: metric.title })}><Plus aria-hidden className="size-4" /></Button></li>)}</ul> : <div className="flex flex-col items-center px-4 py-10 text-center text-sm text-muted-foreground"><Check aria-hidden className="mb-3 size-5" /><p>{search.trim() ? t('plan.search_empty') : t(catalog.length ? 'plan.all_selected' : 'plan.catalog_empty')}</p></div>}</div>
        </aside>
      </div>
      <ConfirmDialog open={pending} onOpenChange={setPending} title={t('plan.confirm_title')} description={t('plan.confirm_description')} confirm={t('plan.confirm')} cancel={t('create.cancel')} busy={saving.isLoading} onConfirm={() => void submit(true)} />
    </section>
  );
}
