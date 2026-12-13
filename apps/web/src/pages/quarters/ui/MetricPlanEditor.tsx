import { useEffect, useState, type ReactNode } from 'react';
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  TouchSensor,
  pointerWithin,
  rectIntersection,
  useSensor,
  useSensors,
  type Announcements,
  type CollisionDetection,
  type DragEndEvent,
  type DragStartEvent,
  type DropAnimation,
} from '@dnd-kit/core';
import { LockKeyhole } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useMetricsListQuery } from '@/entities/metric';
import { usePeriodMetricPlanQuery, useUpdatePeriodMetricPlanMutation, type Period } from '@/entities/period';
import { errorMessage, parseApiError } from '@/shared/lib';
import { Button, ConfirmDialog, Skeleton, StateMessage } from '@/shared/ui';
import { CatalogPanel, DragPreview, PlanCanvas } from './PlanDnd';
import { planMove, type ActiveDrag, type PlanDrag, type PlanZone } from './plan-dnd';

// What is under the pointer wins; a card held over a gap falls back to the zone it overlaps most.
const collision: CollisionDetection = (args) => {
  const under = pointerWithin(args);
  return under.length > 0 ? under : rectIntersection(args);
};

// A card that is let go of where it cannot land flies back to its place: `--motion-slow` and `ease-panel`.
const returnAnimation: DropAnimation = { duration: 220, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' };

// The cards are not keyboard-draggable (the «+» and «×» buttons are the keyboard's way), and the default
// announcements would read the raw ids of the cards aloud, so the live region stays quiet.
const silent: Announcements = {
  onDragStart: () => undefined,
  onDragMove: () => undefined,
  onDragOver: () => undefined,
  onDragEnd: () => undefined,
  onDragCancel: () => undefined,
};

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
        <div className="flex flex-wrap items-center gap-3"><h2 className="text-base font-semibold">{quarterSelector ? t('plan.title') : t('plan.heading', { title: period.title })}</h2>{quarterSelector}</div>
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
  const [drag, setDrag] = useState<ActiveDrag>();
  // A card that has landed in its zone is not flown back: it has already turned into the new row or card.
  const [landed, setLanded] = useState(false);
  const [freshId, setFreshId] = useState<string>();
  const [save, saving] = useUpdatePeriodMetricPlanMutation();
  const sensors = useSensors(
    // A few pixels before a drag starts, so a click on «+» and «×» is still a click.
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    // A finger holds for a moment first: a swipe still scrolls the page.
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 8 } }),
  );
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
    setFreshId(intoPlan ? id : undefined);
    setError(undefined);
  };
  const onDragStart = (event: DragStartEvent) => {
    const data = event.active.data.current as PlanDrag | undefined;
    setLanded(false);
    setDrag(data ? { ...data, width: event.active.rect.current.initial?.width } : undefined);
  };
  const onDragEnd = (event: DragEndEvent) => {
    const data = event.active.data.current as PlanDrag | undefined;
    const zone = (event.over?.data.current as { zone?: PlanZone } | undefined)?.zone;
    const action = planMove(data, zone);
    setDrag(undefined);
    setLanded(action !== null);
    if (data && action) move(data.metricId, action === 'add');
  };
  const onDragCancel = () => { setDrag(undefined); setLanded(false); };
  const lifted = drag ? [...chosen, ...catalog].find((metric) => metric.id === drag.metricId) : undefined;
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
        <div className="flex flex-wrap items-center gap-3"><h2 className="text-base font-semibold">{quarterSelector ? t('plan.title') : t('plan.heading', { title: period.title })}</h2>{quarterSelector}</div>
        <div className="flex flex-wrap items-center gap-3">{dirty ? <span className="text-xs text-muted-foreground" aria-live="polite">{t('plan.unsaved')}</span> : null}{conflict ? <Button type="button" variant="outline" onClick={onRefresh}>{t('plan.reload')}</Button> : <Button type="button" disabled={!dirty || saving.isLoading} onClick={() => void submit(false)}>{t('plan.save')}</Button>}</div>
      </div>
      {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
      <DndContext sensors={sensors} collisionDetection={collision} accessibility={{ announcements: silent }} onDragStart={onDragStart} onDragEnd={onDragEnd} onDragCancel={onDragCancel}>
        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_20rem] xl:grid-cols-[minmax(0,1fr)_22rem]">
          <PlanCanvas metrics={chosen} drag={drag} freshId={freshId} onRemove={(id) => move(id, false)} />
          <CatalogPanel
            metrics={available}
            drag={drag}
            search={search}
            onSearch={setSearch}
            emptyText={search.trim() ? t('plan.search_empty') : t(catalog.length ? 'plan.all_selected' : 'plan.catalog_empty')}
            onAdd={(id) => move(id, true)}
          />
        </div>
        <DragOverlay dropAnimation={landed ? null : returnAnimation}>{lifted && drag ? <DragPreview metric={lifted} width={drag.width} /> : null}</DragOverlay>
      </DndContext>
      <ConfirmDialog open={pending} onOpenChange={setPending} title={t('plan.confirm_title')} description={t('plan.confirm_description')} confirm={t('plan.confirm')} cancel={t('create.cancel')} busy={saving.isLoading} onConfirm={() => void submit(true)} />
    </section>
  );
}
