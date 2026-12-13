import { ArrowUpRightIcon, UsersIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/shared/lib';
import type { JobTitle } from '@/entities/directory';
import type { Metric } from '@/entities/metric';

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
  selected: boolean;
  /** The published quarter is read-only: a metric with no type must not invite to set one. */
  locked: boolean;
  /** The viewer may open the editor: the title is a button covering the card; otherwise it is text. */
  onOpen: (() => void) | undefined;
}

/**
 * One metric as a card: the title, the type of its criteria («Текст» or «Список»), and who it is assigned to pinned
 * to the bottom so the chips line up across a row of cards.
 */
export function MetricCard({
  metric,
  jobTitles,
  selected,
  locked,
  onOpen,
}: Props) {
  const { t } = useTranslation('metrics');
  const assigned = metric.jobTitleIds
    .map((id) => jobTitles.find((j) => j.id === id)?.name)
    .filter((name): name is string => name !== undefined);
  const wholeTeam = metric.jobTitleIds.length === 0;
  const manual = metric.criteria.find((c) => c.kind === 'manual');
  const type = manual ? (manual.source ?? 'free') : undefined;
  const legacy = metric.criteria.filter((c) => c.kind === 'fixed');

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
        <p className="mb-1.5 text-xs font-medium text-muted-foreground md:sr-only">{t('criteria.title')}</p>
        {type === undefined ? (
          <p className="text-sm text-muted-foreground">
            {t('board.no_type')}
            {onOpen && !locked ? <>. {t('board.no_type_hint')}</> : null}
          </p>
        ) : (
          <p className="text-sm leading-5">
            <span className="font-medium">{t(type === 'projects' ? 'source.projects' : 'source.free')}</span>
            <span className="text-muted-foreground"> · {t(type === 'projects' ? 'board.type_projects' : 'board.type_free')}</span>
          </p>
        )}
        {legacy.length > 0 ? (
          <p className="mt-1.5 text-xs text-muted-foreground">{t('board.legacy', { count: legacy.length })}</p>
        ) : null}
      </div>
      <div className="flex flex-wrap items-start justify-between gap-3 border-t pt-3 md:block md:border-t-0 md:border-l md:pt-0 md:pl-5">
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
