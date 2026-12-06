import { useTranslation } from 'react-i18next';
import { cn } from '@/shared/lib';
import { ProjectDot, type JobTitle, type Project } from '@/entities/directory';
import { CriterionKindBadge, fixedTotalOf, formatWeight, type Criterion, type Metric } from '@/entities/metric';

function WeightText({ criterion }: { criterion: Criterion }) {
  const { t } = useTranslation('metrics');
  if (criterion.kind === 'fixed') return <>{formatWeight(criterion.weight ?? 0)}%</>;
  const w = criterion.weights;
  return <>{w ? t('criterion.sizes_inline', { s: formatWeight(w.s), m: formatWeight(w.m), l: formatWeight(w.l) }) : '—'}</>;
}

interface Props {
  metric: Metric;
  jobTitles: JobTitle[];
  projects: Project[];
  selected: boolean;
  /** The viewer may open the editor: the title is a button; otherwise it is text. */
  onOpen: (() => void) | undefined;
}

/** One metric: title, who it is assigned to, and its criteria with their weights. */
export function MetricRow({ metric, jobTitles, projects, selected, onOpen }: Props) {
  const { t } = useTranslation('metrics');
  const assigned = metric.jobTitleIds
    .map((id) => jobTitles.find((j) => j.id === id)?.name)
    .filter((name): name is string => name !== undefined);
  const fixedTotal = fixedTotalOf(metric);

  return (
    <li
      aria-current={selected ? 'true' : undefined}
      className={cn('flex flex-col gap-3 rounded-xl border bg-background p-4', selected && 'border-primary bg-primary-subtle')}
    >
      <div className="flex items-start justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-1">
          {onOpen ? (
            <button
              type="button"
              onClick={onOpen}
              className="w-fit max-w-full rounded-sm text-left text-base font-semibold outline-none hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              <span className="block truncate">{metric.title}</span>
            </button>
          ) : (
            <h3 className="truncate text-base font-semibold">{metric.title}</h3>
          )}
          {metric.description ? <p className="line-clamp-2 text-sm text-muted-foreground">{metric.description}</p> : null}
        </div>
        <p className="shrink-0 text-right text-sm text-muted-foreground">
          {metric.jobTitleIds.length === 0 ? t('board.assigned_all') : t('board.assigned_to', { names: assigned.join(', ') })}
        </p>
      </div>

      {metric.criteria.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('board.no_criteria')}</p>
      ) : (
        <ul className="flex flex-col divide-y border-t">
          {metric.criteria.map((criterion) => {
            const project = criterion.projectId ? projects.find((p) => p.id === criterion.projectId) : undefined;
            return (
              <li key={criterion.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-sm">
                <span className="min-w-0 flex-1 break-words">{criterion.title}</span>
                {project ? (
                  <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                    <ProjectDot color={project.color} />
                    {project.name}
                  </span>
                ) : null}
                <CriterionKindBadge kind={criterion.kind} />
                <span className="min-w-28 text-right whitespace-nowrap tabular-nums">
                  <WeightText criterion={criterion} />
                </span>
              </li>
            );
          })}
        </ul>
      )}

      {fixedTotal > 0 ? (
        <p className="text-right text-sm text-muted-foreground tabular-nums">
          {t('board.fixed_total', { total: formatWeight(fixedTotal) })}
        </p>
      ) : null}
    </li>
  );
}
