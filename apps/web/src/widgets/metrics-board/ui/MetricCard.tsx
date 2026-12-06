import { useTranslation } from 'react-i18next';
import { cn } from '@/shared/lib';
import { ProjectDot, type JobTitle, type Project } from '@/entities/directory';
import { fixedTotalOf, formatWeight, type Criterion, type Metric } from '@/entities/metric';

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
  /** The viewer may open the editor: the title is a button covering the card; otherwise it is text. */
  onOpen: (() => void) | undefined;
}

/** One metric as a card: title, description, who it is for, its criteria with weights, the fixed total at the bottom. */
export function MetricCard({ metric, jobTitles, projects, selected, onOpen }: Props) {
  const { t } = useTranslation('metrics');
  const assigned = metric.jobTitleIds
    .map((id) => jobTitles.find((j) => j.id === id)?.name)
    .filter((name): name is string => name !== undefined);
  const fixedTotal = fixedTotalOf(metric);

  return (
    <li
      aria-current={selected ? 'true' : undefined}
      className={cn(
        'relative flex flex-col gap-3 rounded-xl border bg-background p-4',
        onOpen && 'transition-colors hover:border-primary/50',
        selected && 'border-primary bg-primary-subtle',
      )}
    >
      <div className="flex flex-col gap-1">
        {onOpen ? (
          <button
            type="button"
            onClick={onOpen}
            // The card is one click target: the button stretches over it, the text stays selectable by keyboard focus.
            className="w-fit max-w-full rounded-sm text-left text-base font-semibold outline-none after:absolute after:inset-0 after:rounded-xl focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-ring"
          >
            <span className="block truncate">{metric.title}</span>
          </button>
        ) : (
          <h3 className="truncate text-base font-semibold">{metric.title}</h3>
        )}
        {metric.description ? <p className="line-clamp-2 text-sm text-muted-foreground">{metric.description}</p> : null}
        <p className="text-xs text-muted-foreground">
          {metric.jobTitleIds.length === 0 ? t('board.assigned_all') : t('board.assigned_to', { names: assigned.join(', ') })}
        </p>
      </div>

      {metric.criteria.length === 0 ? (
        <p className="border-t pt-3 text-sm text-muted-foreground">{t('board.no_criteria')}</p>
      ) : (
        <ul className="flex flex-col gap-1.5 border-t pt-3">
          {metric.criteria.map((criterion) => {
            const project = criterion.projectId ? projects.find((p) => p.id === criterion.projectId) : undefined;
            return (
              <li key={criterion.id} className="flex items-baseline justify-between gap-3 text-sm">
                <span className="flex min-w-0 flex-col">
                  <span className="break-words">{criterion.title}</span>
                  {project ? (
                    <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                      <ProjectDot color={project.color} />
                      {project.name}
                    </span>
                  ) : null}
                </span>
                <span className="shrink-0 text-right whitespace-nowrap text-muted-foreground tabular-nums">
                  <WeightText criterion={criterion} />
                </span>
              </li>
            );
          })}
        </ul>
      )}

      {fixedTotal > 0 ? (
        <p className="mt-auto text-xs text-muted-foreground tabular-nums">
          {t('board.fixed_total', { total: formatWeight(fixedTotal) })}
        </p>
      ) : null}
    </li>
  );
}
