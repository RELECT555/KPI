import { UsersIcon } from 'lucide-react';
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

/** One role (or the whole team) the metric is assigned to. On a selected card the chip lifts off the tint. */
function Chip({ selected, children }: { selected: boolean; children: React.ReactNode }) {
  return (
    <li
      className={cn(
        'inline-flex h-6 max-w-full items-center gap-1 rounded-md px-2 text-xs font-medium text-secondary-foreground',
        selected ? 'bg-background' : 'bg-muted',
      )}
    >
      {children}
    </li>
  );
}

interface Props {
  metric: Metric;
  jobTitles: JobTitle[];
  projects: Project[];
  selected: boolean;
  /** The published quarter is read-only: an empty card must not invite to add criteria. */
  locked: boolean;
  /** The viewer may open the editor: the title is a button covering the card; otherwise it is text. */
  onOpen: (() => void) | undefined;
}

/**
 * One metric as a card: the title with the fixed total as its key figure, the criteria with weights, and who it is
 * assigned to pinned to the bottom so the chips line up across a row of cards.
 */
export function MetricCard({ metric, jobTitles, projects, selected, locked, onOpen }: Props) {
  const { t } = useTranslation('metrics');
  const assigned = metric.jobTitleIds
    .map((id) => jobTitles.find((j) => j.id === id)?.name)
    .filter((name): name is string => name !== undefined);
  const wholeTeam = metric.jobTitleIds.length === 0;
  const fixedTotal = fixedTotalOf(metric);

  return (
    <li
      aria-current={selected ? 'true' : undefined}
      className={cn(
        'relative flex flex-col gap-4 rounded-xl border bg-background p-5 shadow-xs transition-[border-color,box-shadow]',
        onOpen && 'cursor-pointer hover:border-muted-foreground/30 hover:shadow-md',
        selected && 'border-primary bg-primary-subtle hover:border-primary',
      )}
    >
      <div className="flex items-start justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-1">
          {onOpen ? (
            <button
              type="button"
              onClick={onOpen}
              // The card is one click target: the button stretches over it, the text stays selectable by keyboard focus.
              className="w-fit max-w-full cursor-pointer rounded-sm text-left text-base leading-6 font-semibold outline-none after:absolute after:inset-0 after:rounded-xl focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-ring"
            >
              <span className="line-clamp-2 break-words">{metric.title}</span>
            </button>
          ) : (
            <h3 className="line-clamp-2 text-base leading-6 font-semibold break-words">{metric.title}</h3>
          )}
          {metric.description ? <p className="line-clamp-2 text-sm text-muted-foreground">{metric.description}</p> : null}
        </div>
        {fixedTotal > 0 ? (
          <p className="shrink-0 text-2xl leading-6 font-semibold tracking-tight text-primary tabular-nums">
            <span className="sr-only">{t('board.fixed_total')}: </span>
            {formatWeight(fixedTotal)}
            <span className="text-base font-medium">%</span>
          </p>
        ) : null}
      </div>

      {metric.criteria.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {t('board.no_criteria')}
          {onOpen && !locked ? <>. {t('board.no_criteria_hint')}</> : null}
        </p>
      ) : (
        <ul className="flex flex-col gap-2.5">
          {metric.criteria.map((criterion) => {
            const project = criterion.projectId ? projects.find((p) => p.id === criterion.projectId) : undefined;
            return (
              <li key={criterion.id} className="flex items-baseline justify-between gap-4 text-sm">
                <span className="flex min-w-0 flex-col gap-0.5">
                  <span className="break-words">{criterion.title}</span>
                  {criterion.kind === 'manual' ? (
                    <span className="text-xs text-muted-foreground">{t('criterion.kind.manual')}</span>
                  ) : null}
                  {project ? (
                    <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                      <ProjectDot color={project.color} />
                      {project.name}
                    </span>
                  ) : null}
                </span>
                <span
                  className={cn(
                    'shrink-0 text-right whitespace-nowrap tabular-nums',
                    criterion.kind === 'fixed' ? 'font-medium' : 'text-muted-foreground',
                  )}
                >
                  <WeightText criterion={criterion} />
                </span>
              </li>
            );
          })}
        </ul>
      )}

      {wholeTeam || assigned.length > 0 ? (
        <ul aria-label={t('board.assigned_label')} className="mt-auto flex flex-wrap gap-1.5 border-t pt-4">
          {wholeTeam ? (
            <Chip selected={selected}>
              <UsersIcon className="size-3.5 shrink-0" aria-hidden />
              {t('board.assigned_all')}
            </Chip>
          ) : (
            assigned.map((name) => (
              <Chip key={name} selected={selected}>
                <span className="truncate">{name}</span>
              </Chip>
            ))
          )}
        </ul>
      ) : null}
    </li>
  );
}
