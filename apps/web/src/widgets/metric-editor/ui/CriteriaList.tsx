import { useEffect, useState } from 'react';
import { PencilIcon, PlusIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button, Skeleton } from '@/shared/ui';
import { cn } from '@/shared/lib';
import { Can, useCan } from '@/entities/permission';
import {
  ProjectDot,
  useProjectsListQuery,
  useWeightScaleGetQuery,
  type ScaleSize,
} from '@/entities/directory';
import {
  fixedTotalOf,
  formatWeight,
  useMetricsGetQuery,
  useSettingsLocked,
  type Criterion,
} from '@/entities/metric';
import {
  CriteriaModeSwitch,
  EmployeeSourceOption,
} from '@/features/employee-fills';
import { DeleteCriterionButton } from '@/features/delete-criterion';
import { MoveCriterionButtons } from '@/features/reorder-criteria';
import { NEW_CRITERION, SaveCriterionForm } from '@/features/save-criterion';

const SIZES: readonly ScaleSize[] = ['s', 'm', 'l'];

/** A fixed weight with the size it stands for on the department scale (L 20%); a manual criterion lists its sizes. */
function WeightCell({
  criterion,
  scale,
}: {
  criterion: Criterion;
  scale: Record<ScaleSize, number> | undefined;
}) {
  const { t } = useTranslation('metrics');
  if (criterion.kind === 'fixed') {
    const weight = criterion.weight ?? 0;
    const size = scale ? SIZES.find((s) => scale[s] === weight) : undefined;
    return (
      <span className="inline-flex items-baseline justify-end gap-1.5 whitespace-nowrap rounded-md bg-muted/70 px-2.5 py-1">
        {size ? (
          <span className="text-xs font-medium text-muted-foreground uppercase">
            {size}
          </span>
        ) : null}
        <span className="text-sm font-semibold tabular-nums">
          {formatWeight(weight)}%
        </span>
      </span>
    );
  }
  const w = criterion.weights;
  return (
    <span className="text-sm whitespace-nowrap text-muted-foreground tabular-nums">
      {w
        ? t('criterion.sizes_inline', {
            s: formatWeight(w.s),
            m: formatWeight(w.m),
            l: formatWeight(w.l),
          })
        : '—'}
    </span>
  );
}

/**
 * The criteria of one metric. The manager can open a form to add a criterion, or choose employee entry.
 * Rows are edited in place, reordered and deleted.
 */
export function CriteriaList({ metricId }: { metricId: string }) {
  const { t } = useTranslation('metrics');
  const query = useMetricsGetQuery({ id: metricId });
  const projects = useProjectsListQuery({});
  const scale = useWeightScaleGetQuery({});
  const locked = useSettingsLocked();
  const canManage = useCan('metric.manage');
  // The id of the criterion whose form is open in its row, if any.
  const [editing, setEditing] = useState<string | undefined>();
  const [adding, setAdding] = useState(false);

  const employeeFills = query.data?.criteria.some((c) => c.kind === 'manual') ?? false;
  useEffect(() => {
    if (employeeFills || locked) setAdding(false);
  }, [employeeFills, locked]);

  if (query.isLoading) return <Skeleton className="h-24 w-full" />;
  if (!query.data) return null;
  // The first manual criterion is the «employee adds criteria himself» box, not a row; extra ones (older data) stay rows.
  const primaryManual = query.data.criteria.find((c) => c.kind === 'manual');
  const criteria = query.data.criteria.filter(
    (c) => c.id !== primaryManual?.id,
  );
  const fixedTotal = fixedTotalOf({ criteria });
  const close = () => setEditing(undefined);

  // The manager adds criteria only in his own mode, and never in a published quarter.
  const canAdd = canManage && !locked && !employeeFills;
  // The total of the manager's weights: always in his mode (0% of an empty metric included), and in the
  // employee's mode only when older rows of the manager are still there to be counted.
  const showTotal = !employeeFills || criteria.length > 0;
  // An open criterion form sits on a soft panel.
  const panel = 'rounded-lg border bg-muted/30 p-4';

  return (
    <section
      aria-labelledby="criteria-heading"
      className="flex flex-col gap-5 border-t pt-8"
    >
      {/* The mode goes under the heading when the panel is too narrow for them side by side. */}
      <div className="flex flex-col gap-4">
        <h3 id="criteria-heading" className="text-base font-semibold">
          {t('criteria.title')}
        </h3>
        <CriteriaModeSwitch metricId={metricId} />
      </div>

      {employeeFills ? <EmployeeSourceOption metricId={metricId} /> : null}

      {criteria.length === 0 && !canAdd ? null : (
        <div className="overflow-hidden rounded-lg border">
          <div className="border-b bg-muted/20 px-4 py-3 text-sm font-medium text-muted-foreground">
            {t('criteria.list_title')}
          </div>
          <ul className="divide-y">
            {criteria.map((criterion, index) => {
              const project = criterion.projectId
                ? projects.data?.find((p) => p.id === criterion.projectId)
                : undefined;
              const open = editing === criterion.id;
              return (
                <li
                  key={criterion.id}
                  className={cn(
                    'group flex flex-col gap-3',
                    open ? 'p-4' : 'px-4 py-3',
                  )}
                >
                  {open ? (
                    <div className={panel}>
                      <SaveCriterionForm
                        metricId={metricId}
                        criterionId={criterion.id}
                        onDone={close}
                      />
                    </div>
                  ) : (
                    // Narrow: the title and the weight share the first line, the actions drop under them.
                    <div className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 sm:flex">
                      <div className="order-1 flex min-w-0 flex-1 items-start gap-3">
                        <span aria-hidden="true" className="flex size-7 shrink-0 items-center justify-center rounded-md bg-muted text-xs font-medium text-muted-foreground tabular-nums">
                          {index + 1}
                        </span>
                        <div className="flex min-w-0 flex-col gap-0.5 pt-1">
                          <span className="text-sm font-medium break-words">
                            {criterion.title}
                          </span>
                          {criterion.kind === 'manual' ? (
                            <span className="text-xs text-muted-foreground">
                              {t('criterion.kind.manual')}
                            </span>
                          ) : null}
                          {project ? (
                            <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                              <ProjectDot color={project.color} />
                              <span className="truncate">{project.name}</span>
                            </span>
                          ) : null}
                        </div>
                      </div>
                      {/* Quiet until the row is pointed at or reached by keyboard; always there on touch screens. */}
                      <div className="order-3 col-span-2 flex items-center justify-self-end transition-opacity duration-(--motion-fast) sm:order-2 sm:col-span-1 sm:justify-self-auto [@media(hover:hover)]:opacity-0 group-focus-within:opacity-100 group-hover:opacity-100">
                        <MoveCriterionButtons
                          metricId={metricId}
                          criterionId={criterion.id}
                        />
                        {locked ? null : (
                          <Can action="metric.manage">
                            <Button
                              variant="ghost"
                              size="icon"
                              className="size-8 text-muted-foreground"
                              aria-label={t('criterion.edit_label', {
                                title: criterion.title,
                              })}
                              onClick={() => setEditing(criterion.id)}
                            >
                              <PencilIcon />
                            </Button>
                          </Can>
                        )}
                        <DeleteCriterionButton
                          metricId={metricId}
                          criterionId={criterion.id}
                        />
                      </div>
                      {/* Last, flush right: the weights line up with the total below. */}
                      <div className="order-2 min-w-16 text-right sm:order-3">
                        <WeightCell criterion={criterion} scale={scale.data} />
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
            {canAdd ? (
              <Can action="metric.manage">
                <li className={adding ? 'p-4' : 'px-4 py-2'}>
                  {adding ? (
                    <div className={panel}>
                      <SaveCriterionForm
                        metricId={metricId}
                        criterionId={NEW_CRITERION}
                        autoFocus
                        onDone={() => setAdding(false)}
                        onSaved={() => setAdding(false)}
                      />
                    </div>
                  ) : (
                    <Button type="button" variant="ghost" size="sm" className="-ml-2 text-primary" onClick={() => setAdding(true)}>
                      <PlusIcon /> {t('criterion.add')}
                    </Button>
                  )}
                </li>
              </Can>
            ) : null}
          </ul>
          {showTotal ? (
            <p className="flex items-baseline justify-between gap-3 border-t bg-muted/20 px-4 py-3 text-sm">
              <span className="text-muted-foreground">
                {t('board.fixed_total')}
              </span>
              <span className="font-semibold tabular-nums">
                {formatWeight(fixedTotal)}%
              </span>
            </p>
          ) : null}
        </div>
      )}
    </section>
  );
}
