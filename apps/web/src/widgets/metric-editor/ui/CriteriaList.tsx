import { useState } from 'react';
import { PencilIcon, PlusIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button, Skeleton, StateMessage } from '@/shared/ui';
import { Can } from '@/entities/permission';
import { useProjectsListQuery } from '@/entities/directory';
import { formatWeight, useMetricsGetQuery, useSettingsLocked, type Criterion } from '@/entities/metric';
import { EmployeeFillsToggle } from '@/features/employee-fills';
import { DeleteCriterionButton } from '@/features/delete-criterion';
import { MoveCriterionButtons } from '@/features/reorder-criteria';
import { NEW_CRITERION, SaveCriterionForm } from '@/features/save-criterion';

function WeightText({ criterion }: { criterion: Criterion }) {
  const { t } = useTranslation('metrics');
  if (criterion.kind === 'fixed') return <>{formatWeight(criterion.weight ?? 0)}%</>;
  const w = criterion.weights;
  return <>{w ? t('criterion.sizes_inline', { s: formatWeight(w.s), m: formatWeight(w.m), l: formatWeight(w.l) }) : '—'}</>;
}

/** The criteria of one metric: view, add, edit in place, reorder, delete. One form open at a time. */
export function CriteriaList({ metricId }: { metricId: string }) {
  const { t } = useTranslation('metrics');
  const query = useMetricsGetQuery({ id: metricId });
  const projects = useProjectsListQuery({});
  const locked = useSettingsLocked();
  // 'new' = the add form, an id = that criterion's form, undefined = none.
  const [editing, setEditing] = useState<string | undefined>();
  // Bumped after each saved criterion: the add form stays open and starts clean, for the next one.
  const [round, setRound] = useState(0);

  if (query.isLoading) return <Skeleton className="h-24 w-full" />;
  if (!query.data) return null;
  // The first manual criterion is the «employee adds criteria himself» box, not a row; extra ones (older data) stay rows.
  const primaryManual = query.data.criteria.find((c) => c.kind === 'manual');
  const employeeFills = primaryManual !== undefined;
  const criteria = query.data.criteria.filter((c) => c.id !== primaryManual?.id);
  const close = () => setEditing(undefined);

  return (
    <section aria-labelledby="criteria-heading" className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-3">
        <h3 id="criteria-heading" className="text-base font-semibold">
          {t('criteria.title')}
        </h3>
        {locked || employeeFills || editing === NEW_CRITERION ? null : (
          <Can action="metric.manage">
            <Button variant="outline" size="sm" onClick={() => setEditing(NEW_CRITERION)}>
              <PlusIcon />
              {t('criteria.add')}
            </Button>
          </Can>
        )}
      </div>

      <EmployeeFillsToggle metricId={metricId} />

      {criteria.length === 0 && editing !== NEW_CRITERION ? (employeeFills ? null : (
        <StateMessage layout="row" title={t('criteria.empty_title')} description={t('criteria.empty_description')} />
      )) : (
        <ul className="flex flex-col divide-y rounded-lg border">
          {criteria.map((criterion) => {
            const project = criterion.projectId ? projects.data?.find((p) => p.id === criterion.projectId) : undefined;
            return (
              <li key={criterion.id} className="flex flex-col gap-3 px-3 py-2.5">
                {editing === criterion.id ? (
                  <SaveCriterionForm metricId={metricId} criterionId={criterion.id} onDone={close} />
                ) : (
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <div className="flex min-w-0 flex-1 flex-col">
                      <span className="text-sm font-medium break-words">{criterion.title}</span>
                      {project ? <span className="truncate text-xs text-muted-foreground">{project.name}</span> : null}
                    </div>
                    {criterion.kind === 'manual' ? <span className="text-xs text-muted-foreground">{t('criterion.kind.manual')}</span> : null}
                    <span className="min-w-28 text-right text-sm whitespace-nowrap tabular-nums">
                      <WeightText criterion={criterion} />
                    </span>
                    <div className="flex items-center">
                      <MoveCriterionButtons metricId={metricId} criterionId={criterion.id} />
                      {locked ? null : (
                        <Can action="metric.manage">
                          <Button
                            variant="ghost"
                            size="icon"
                            className="text-muted-foreground"
                            aria-label={t('criterion.edit_label', { title: criterion.title })}
                            onClick={() => setEditing(criterion.id)}
                          >
                            <PencilIcon />
                          </Button>
                        </Can>
                      )}
                      <DeleteCriterionButton metricId={metricId} criterionId={criterion.id} />
                    </div>
                  </div>
                )}
              </li>
            );
          })}
          {editing === NEW_CRITERION ? (
            <li className="px-3 py-3">
              <SaveCriterionForm
                key={round}
                metricId={metricId}
                criterionId={NEW_CRITERION}
                onDone={close}
                onSaved={() => setRound((r) => r + 1)}
              />
            </li>
          ) : null}
        </ul>
      )}
    </section>
  );
}
