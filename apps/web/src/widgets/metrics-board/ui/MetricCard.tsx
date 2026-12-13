import { ArrowUpRightIcon, UsersIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/shared/lib';
import { ProjectDot, type JobTitle, type Project } from '@/entities/directory';
import {
  fixedTotalOf,
  formatWeight,
  type Criterion,
  type Metric,
} from '@/entities/metric';

function WeightText({ criterion }: { criterion: Criterion }) {
  const { t } = useTranslation('metrics');
  if (criterion.kind === 'fixed')
    return <>{formatWeight(criterion.weight ?? 0)}%</>;
  const w = criterion.weights;
  return (
    <>
      {w
        ? t('criterion.sizes_inline', {
            s: formatWeight(w.s),
            m: formatWeight(w.m),
            l: formatWeight(w.l),
          })
        : '—'}
    </>
  );
}

/** One role (or the whole team) the metric is assigned to. On a selected card the chip lifts off the tint. */
function Chip({
  selected,
  children,
}: {
  selected: boolean;
  children: React.ReactNode;
}) {
  return (
    <li
      className={cn(
        'inline-flex min-h-4 max-w-full items-center gap-1 rounded px-1.5 py-0.5 text-[11px] leading-4 font-medium text-secondary-foreground',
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
export function MetricCard({
  metric,
  jobTitles,
  projects,
  selected,
  locked,
  onOpen,
}: Props) {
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
        'group relative grid gap-3 border-b bg-background px-4 py-4 last:border-b-0 md:grid-cols-[minmax(0,1.1fr)_minmax(0,1.4fr)_minmax(120px,0.65fr)] md:gap-6 md:px-5',
        onOpen && 'cursor-pointer transition-colors hover:bg-muted/40',
        selected && 'bg-primary-subtle hover:bg-primary-subtle',
      )}
    >
      <div className="flex items-start justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-1">
          {onOpen ? (
            <button
              type="button"
              onClick={onOpen}
              // The card is one click target: the button stretches over it, the text stays selectable by keyboard focus.
              className="w-fit max-w-full cursor-pointer rounded-sm text-left text-sm leading-5 font-semibold outline-none after:absolute after:inset-0 focus-visible:after:outline-2 focus-visible:after:outline-offset-[-2px] focus-visible:after:outline-ring"
            >
              <span className="line-clamp-2 break-words">{metric.title}</span>
            </button>
          ) : (
            <h3 className="line-clamp-2 text-sm leading-5 font-semibold break-words">
              {metric.title}
            </h3>
          )}
          {metric.description ? (
            <p className="line-clamp-2 text-xs leading-5 text-muted-foreground">
              {metric.description}
            </p>
          ) : null}
        </div>
        {onOpen ? (
          <ArrowUpRightIcon
            className="size-3.5 shrink-0 text-muted-foreground/60 transition-colors group-hover:text-primary"
            aria-hidden
          />
        ) : null}
      </div>

      <div className="min-w-0">
        <p className="mb-1.5 text-xs font-medium text-muted-foreground md:sr-only">
          {t('criteria.title')}
        </p>
        {metric.criteria.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            {t('board.no_criteria')}
            {onOpen && !locked ? <>. {t('board.no_criteria_hint')}</> : null}
          </p>
        ) : (
          <ul className="flex flex-col gap-1.5">
            {metric.criteria.map((criterion) => {
              const project = criterion.projectId
                ? projects.find((p) => p.id === criterion.projectId)
                : undefined;
              return (
                <li
                  key={criterion.id}
                  className="flex items-baseline justify-between gap-4 text-sm leading-5"
                >
                  <span className="flex min-w-0 flex-col gap-0.5">
                    <span className="break-words">{criterion.title}</span>
                    {criterion.kind === 'manual' ? (
                      <span className="text-xs text-muted-foreground">
                        {t('criterion.kind.manual')}
                      </span>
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
                      criterion.kind === 'fixed'
                        ? 'font-medium'
                        : 'text-muted-foreground',
                    )}
                  >
                    <WeightText criterion={criterion} />
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </div>
      <div className="flex flex-wrap items-start justify-between gap-3 border-t pt-3 md:block md:border-t-0 md:border-l md:pt-0 md:pl-5">
        <div>
          <p className="mb-1 text-xs font-medium text-muted-foreground md:sr-only">
            {t('board.fixed_total')}
          </p>
          <p className="text-lg leading-5 font-semibold tracking-tight text-primary tabular-nums">
            {fixedTotal > 0 ? (
              <>
                {formatWeight(fixedTotal)}
                <span className="text-sm font-medium">%</span>
              </>
            ) : (
              '—'
            )}
          </p>
        </div>
        {wholeTeam || assigned.length > 0 ? (
          <ul
            aria-label={t('board.assigned_label')}
            className="flex flex-wrap gap-1 md:mt-2"
          >
            {wholeTeam ? (
              <Chip selected={selected}>
                <UsersIcon className="size-3 shrink-0" aria-hidden />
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
      </div>
    </li>
  );
}
