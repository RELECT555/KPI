import { useDraggable, useDroppable } from '@dnd-kit/core';
import { Check, ClipboardList, GripVertical, Plus, Search, Undo2, X, type LucideIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { arriveMotion, cn, hoverMotion } from '@/shared/lib';
import { Button } from '@/shared/ui';
import { acceptingZone, type ActiveDrag, type PlanDrag } from './plan-dnd';

export interface PlanMetric {
  id: string;
  title: string;
  description: string;
}

/** A catalog row is set smaller than a card of the plan. */
function MetricText({ metric, compact }: { metric: PlanMetric; compact?: boolean }) {
  return (
    <div className="min-w-0 flex-1">
      <p className={cn('break-words font-medium', compact && 'text-sm')}>{metric.title}</p>
      {metric.description ? <p className={cn('mt-1 line-clamp-2 text-muted-foreground', compact ? 'text-xs' : 'text-sm')}>{metric.description}</p> : null}
    </div>
  );
}

/** The face of a card in the plan; the copy that follows the pointer wears it too, so a catalog row turns into what it will become. */
const cardFace = 'flex min-w-0 select-none items-start gap-2 rounded-lg border bg-background p-4 pl-3';

/** What follows the pointer while a metric is held: the same card, lifted off the page. */
export function DragPreview({ metric, width }: { metric: PlanMetric; width: number | undefined }) {
  return (
    <div style={{ width }} className={cn(cardFace, 'rotate-1 scale-[1.02] cursor-grabbing border-primary/40 shadow-drag')}>
      <GripVertical aria-hidden className="mt-1 size-4 shrink-0 text-primary" />
      <MetricText metric={metric} />
    </div>
  );
}

/** A place that would take the card: shows where it lands, and gets brighter when the pointer is over it. */
function DropSlot({ icon: Icon, label, over, tall, className }: { icon: LucideIcon; label: string; over: boolean; tall?: boolean; className?: string }) {
  return (
    <div
      aria-hidden
      className={cn(
        'flex h-full flex-col items-center justify-center gap-2 rounded-lg border border-dashed px-4 py-6 text-center text-sm font-medium animate-in fade-in-0 duration-(--motion-base) ease-panel',
        tall ? 'min-h-52' : 'min-h-24',
        hoverMotion,
        over ? 'border-primary text-primary' : 'border-primary/40 text-muted-foreground',
        className,
      )}
    >
      <Icon className={cn('size-5 transition-transform duration-(--motion-base) ease-pop', over && 'scale-125')} />
      {label}
    </div>
  );
}

/** A row of the catalog: dragged onto the canvas, or added with «+» (the keyboard's way). */
export function CatalogItem({ metric, onAdd }: { metric: PlanMetric; onAdd: () => void }) {
  const { t } = useTranslation('periods');
  const data: PlanDrag = { metricId: metric.id, from: 'catalog' };
  const { setNodeRef, listeners, isDragging } = useDraggable({ id: `catalog:${metric.id}`, data });
  return (
    <li
      ref={setNodeRef}
      {...listeners}
      className={cn(
        'group flex cursor-grab touch-manipulation select-none items-start gap-2 rounded-md border border-transparent p-2.5 hover:bg-muted',
        hoverMotion,
        isDragging && 'border-dashed border-border bg-muted/50 opacity-40',
      )}
    >
      <GripVertical aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground/60 group-hover:text-muted-foreground" />
      <MetricText metric={metric} compact />
      <Button type="button" size="icon" variant="ghost" onClick={onAdd} aria-label={t('plan.add_named', { title: metric.title })}>
        <Plus aria-hidden className="size-4" />
      </Button>
    </li>
  );
}

/** A card of the plan: dragged back to the catalog, or taken out with «×». */
function PlanCard({ metric, fresh, onRemove }: { metric: PlanMetric; fresh: boolean; onRemove: () => void }) {
  const { t } = useTranslation('periods');
  const data: PlanDrag = { metricId: metric.id, from: 'plan' };
  const { setNodeRef, listeners, isDragging } = useDraggable({ id: `plan:${metric.id}`, data });
  return (
    <li
      ref={setNodeRef}
      {...listeners}
      className={cn(
        cardFace,
        'group cursor-grab touch-manipulation hover:border-primary/40',
        hoverMotion,
        fresh && arriveMotion,
        isDragging && 'border-dashed bg-muted/50 opacity-40',
      )}
    >
      <GripVertical aria-hidden className="mt-1 size-4 shrink-0 text-muted-foreground/60 group-hover:text-muted-foreground" />
      <MetricText metric={metric} />
      <Button type="button" size="icon" variant="ghost" onClick={onRemove} aria-label={t('plan.remove_named', { title: metric.title })}>
        <X aria-hidden className="size-4" />
      </Button>
    </li>
  );
}

interface CanvasProps {
  metrics: PlanMetric[];
  drag: ActiveDrag | undefined;
  /** The metric that has just joined the plan: its card arrives with a short rise. */
  freshId: string | undefined;
  onRemove: (id: string) => void;
}

/** The plan itself: the place a catalog card is dropped on. */
export function PlanCanvas({ metrics, drag, freshId, onRemove }: CanvasProps) {
  const { t } = useTranslation('periods');
  const { setNodeRef, isOver } = useDroppable({ id: 'canvas', data: { zone: 'canvas' } });
  const accepts = acceptingZone(drag) === 'canvas';
  const over = accepts && isOver;
  return (
    <div
      ref={setNodeRef}
      data-testid="plan-canvas"
      className={cn('min-h-80 rounded-xl border bg-background p-5 sm:p-6', hoverMotion, accepts && 'border-dashed border-primary/50', over && 'border-solid border-primary bg-primary-subtle')}
    >
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3 border-b pb-4">
        <div>
          <h3 className="text-base font-semibold">{t('plan.selected')}</h3>
          <p className="mt-1 text-sm text-muted-foreground">{t('plan.canvas_hint')}</p>
        </div>
        <span className="rounded-full bg-muted px-2.5 py-1 text-xs font-medium text-muted-foreground">{t('plan.count', { total: metrics.length })}</span>
      </div>
      {metrics.length ? (
        <ul className="grid content-start gap-3 sm:grid-cols-2 2xl:grid-cols-3">
          {metrics.map((metric) => (
            <PlanCard key={metric.id} metric={metric} fresh={metric.id === freshId} onRemove={() => onRemove(metric.id)} />
          ))}
          {accepts ? (
            <li aria-hidden>
              <DropSlot icon={Plus} label={t('plan.drop_add')} over={over} className={over ? 'bg-background/70' : undefined} />
            </li>
          ) : null}
        </ul>
      ) : accepts ? (
        <DropSlot icon={Plus} label={t('plan.drop_add')} over={over} className={over ? 'bg-background/70' : undefined} tall />
      ) : (
        <div className="flex min-h-52 flex-col items-center justify-center px-6 text-center">
          <span className="flex size-12 items-center justify-center rounded-lg bg-muted text-muted-foreground">
            <ClipboardList aria-hidden className="size-5" />
          </span>
          <p className="mt-4 font-medium">{t('plan.empty_title')}</p>
          <p className="mt-1 max-w-xs text-sm text-muted-foreground">{t('plan.empty')}</p>
        </div>
      )}
    </div>
  );
}

interface CatalogProps {
  metrics: PlanMetric[];
  drag: ActiveDrag | undefined;
  search: string;
  onSearch: (value: string) => void;
  /** What the list says when it has nothing to show. */
  emptyText: string;
  onAdd: (id: string) => void;
}

/** The catalog of metrics not in the plan yet: the place a plan card is dropped on to leave it. */
export function CatalogPanel({ metrics, drag, search, onSearch, emptyText, onAdd }: CatalogProps) {
  const { t } = useTranslation('periods');
  const { setNodeRef, isOver } = useDroppable({ id: 'catalog', data: { zone: 'catalog' } });
  const accepts = acceptingZone(drag) === 'catalog';
  const over = accepts && isOver;
  return (
    <aside
      ref={setNodeRef}
      id="metric-catalog-panel"
      aria-labelledby="metric-catalog-title"
      className={cn('flex min-w-0 flex-col overflow-hidden rounded-xl border bg-background lg:sticky lg:top-4', hoverMotion, accepts && 'border-dashed border-primary/50', over && 'border-solid border-primary bg-primary-subtle')}
    >
      <div className="border-b px-5 py-4">
        <h3 id="metric-catalog-title" className="text-base font-semibold">
          {t('plan.catalog')}
        </h3>
        <p className="mt-1 text-sm text-muted-foreground">{t('plan.catalog_hint')}</p>
        <div className="relative mt-4">
          <Search aria-hidden className="pointer-events-none absolute top-3 left-3 size-4 text-muted-foreground" />
          <input
            aria-label={t('plan.search')}
            placeholder={t('plan.search')}
            value={search}
            onChange={(event) => onSearch(event.target.value)}
            className="h-10 w-full rounded-md border border-input bg-background pr-3 pl-9 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          />
        </div>
      </div>
      {/* The list never gets shorter than its own empty message, so the panel does not jump when the last row leaves. */}
      <div className="relative min-h-36">
        <div className="max-h-[32rem] min-h-0 overflow-y-auto p-3">
          {metrics.length ? (
            <ul className="space-y-1">
              {metrics.map((metric) => (
                <CatalogItem key={metric.id} metric={metric} onAdd={() => onAdd(metric.id)} />
              ))}
            </ul>
          ) : (
            <div className="flex flex-col items-center px-4 py-10 text-center text-sm text-muted-foreground">
              <Check aria-hidden className="mb-3 size-5" />
              <p>{emptyText}</p>
            </div>
          )}
        </div>
        {accepts ? (
          <div className="pointer-events-none absolute inset-3">
            <DropSlot icon={Undo2} label={t('plan.drop_remove')} over={over} className="bg-background" />
          </div>
        ) : null}
      </div>
    </aside>
  );
}
