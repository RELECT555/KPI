import { useState } from 'react';
import { PencilIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button, Skeleton } from '@/shared/ui';
import { cn } from '@/shared/lib';
import { Can } from '@/entities/permission';
import { ProjectDot, useProjectsListQuery, useWeightScaleGetQuery, type ScaleSize } from '@/entities/directory';
import { fixedTotalOf, formatWeight, useMetricsGetQuery, useSettingsLocked, type Criterion } from '@/entities/metric';
import { CriteriaModeSwitch, EmployeeSourceOption } from '@/features/employee-fills';
import { DeleteCriterionButton } from '@/features/delete-criterion';
import { MoveCriterionButtons } from '@/features/reorder-criteria';
import { NEW_CRITERION, SaveCriterionForm } from '@/features/save-criterion';

const SIZES: readonly ScaleSize[] = ['s', 'm', 'l'];

/** A fixed weight with the size it stands for on the department scale (L 20%); a manual criterion lists its sizes. */
function WeightCell({ criterion, scale }: { criterion: Criterion; scale: Record<ScaleSize, number> | undefined }) {
  const { t } = useTranslation('metrics');
  if (criterion.kind === 'fixed') {
    const weight = criterion.weight ?? 0;
    const size = scale ? SIZES.find((s) => scale[s] === weight) : undefined;
    return (
      <span className="flex items-baseline justify-end gap-1.5 whitespace-nowrap">
        {size ? <span className="text-xs font-medium text-muted-foreground uppercase">{size}</span> : null}
        <span className="text-sm font-semibold tabular-nums">{formatWeight(weight)}%</span>
      </span>
    );
  }
  const w = criterion.weights;
  return (
    <span className="text-sm whitespace-nowrap text-muted-foreground tabular-nums">
      {w ? t('criterion.sizes_inline', { s: formatWeight(w.s), m: formatWeight(w.m), l: formatWeight(w.l) }) : '—'}
    </span>
  );
}

/**
 * The criteria of one metric. Who writes them is a mode, chosen in the heading line: the manager (rows, with an
 * add row always last: title, size, Enter) or each employee for himself (what that means and its one setting,
 * no add row). Rows are edited in place, reordered and deleted; a criterion is saved the moment it is added.
 */
export function CriteriaList({ metricId }: { metricId: string }) {
  const { t } = useTranslation('metrics');
  const query = useMetricsGetQuery({ id: metricId });
  const projects = useProjectsListQuery({});
  const scale = useWeightScaleGetQuery({});
  const locked = useSettingsLocked();
  // The id of the criterion whose form is open in its row, if any.
  const [editing, setEditing] = useState<string | undefined>();
  // Bumped after each added criterion: the add row starts clean, with the cursor in it, for the next one.
  const [round, setRound] = useState(0);

  if (query.isLoading) return <Skeleton className="h-24 w-full" />;
  if (!query.data) return null;
  // The first manual criterion is the «employee adds criteria himself» box, not a row; extra ones (older data) stay rows.
  const primaryManual = query.data.criteria.find((c) => c.kind === 'manual');
  const employeeFills = primaryManual !== undefined;
  const criteria = query.data.criteria.filter((c) => c.id !== primaryManual?.id);
  const fixedTotal = fixedTotalOf({ criteria });
  const close = () => setEditing(undefined);

  // The manager adds criteria only in his own mode, and never in a published quarter.
  const canAdd = !locked && !employeeFills;
  // The total of the manager's weights: always in his mode (0% of an empty metric included), and in the
  // employee's mode only when older rows of the manager are still there to be counted.
  const showTotal = !employeeFills || criteria.length > 0;
  // A form open in a row, and the add row, sit on a soft panel that reaches a little past the column, the only box here.
  const panel = '-mx-3 rounded-lg bg-muted/50 px-3 py-3';

  return (
    <section aria-labelledby="criteria-heading" className="flex flex-col gap-4">
      {/* The mode goes under the heading when the panel is too narrow for them side by side. */}
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h3 id="criteria-heading" className="text-base font-semibold">
          {t('criteria.title')}
        </h3>
        <CriteriaModeSwitch metricId={metricId} />
      </div>

      {employeeFills ? <EmployeeSourceOption metricId={metricId} /> : null}

      {criteria.length === 0 && !canAdd ? null : (
        <div className="flex flex-col gap-2">
          <ul className="flex flex-col divide-y border-y">
            {criteria.map((criterion) => {
              const project = criterion.projectId ? projects.data?.find((p) => p.id === criterion.projectId) : undefined;
              const open = editing === criterion.id;
              return (
                <li key={criterion.id} className={cn('group flex flex-col gap-3', open ? cn(panel, 'my-1') : 'py-3')}>
                  {open ? (
                    <SaveCriterionForm metricId={metricId} criterionId={criterion.id} onDone={close} />
                  ) : (
                    // Narrow: the title and the weight share the first line, the actions drop under them.
                    <div className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 sm:flex">
                      <div className="order-1 flex min-w-0 flex-1 flex-col gap-0.5">
                        <span className="text-sm font-medium break-words">{criterion.title}</span>
                        {criterion.kind === 'manual' ? (
                          <span className="text-xs text-muted-foreground">{t('criterion.kind.manual')}</span>
                        ) : null}
                        {project ? (
                          <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                            <ProjectDot color={project.color} />
                            <span className="truncate">{project.name}</span>
                          </span>
                        ) : null}
                      </div>
                      {/* Quiet until the row is pointed at or reached by keyboard; always there on touch screens. */}
                      <div className="order-3 col-span-2 flex items-center justify-self-end transition-opacity duration-(--motion-fast) sm:order-2 sm:col-span-1 sm:justify-self-auto [@media(hover:hover)]:opacity-0 group-focus-within:opacity-100 group-hover:opacity-100">
                        <MoveCriterionButtons metricId={metricId} criterionId={criterion.id} />
                        {locked ? null : (
                          <Can action="metric.manage">
                            <Button
                              variant="ghost"
                              size="icon"
                              className="size-8 text-muted-foreground"
                              aria-label={t('criterion.edit_label', { title: criterion.title })}
                              onClick={() => setEditing(criterion.id)}
                            >
                              <PencilIcon />
                            </Button>
                          </Can>
                        )}
                        <DeleteCriterionButton metricId={metricId} criterionId={criterion.id} />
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
                <li className={cn(panel, 'my-1')}>
                  <SaveCriterionForm
                    key={round}
                    metricId={metricId}
                    criterionId={NEW_CRITERION}
                    // Not when the panel opens: only after a criterion was added, for the next one.
                    autoFocus={round > 0}
                    onSaved={() => setRound((r) => r + 1)}
                  />
                </li>
              </Can>
            ) : null}
          </ul>
          {showTotal ? (
            <p className="flex items-baseline justify-end gap-3 text-sm">
              <span className="text-muted-foreground">{t('board.fixed_total')}</span>
              <span className="font-semibold tabular-nums">{formatWeight(fixedTotal)}%</span>
            </p>
          ) : null}
        </div>
      )}
    </section>
  );
}
