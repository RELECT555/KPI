import { LockIcon, PlusIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Banner, Button, Skeleton, StateMessage } from '@/shared/ui';
import { Can, useCan } from '@/entities/permission';
import {
  useJobTitlesListQuery,
  useProjectsListQuery,
} from '@/entities/directory';
import { useMetricsListQuery, useSettingsLocked } from '@/entities/metric';
import { MetricCard } from './MetricCard';

interface Props {
  /** The metric whose editor is open. */
  selectedId: string | undefined;
  /** `'new'` or a metric id. */
  onOpen: (metricId: string) => void;
}

/** The department's metrics with their criteria, the distribution of fixed weights, and the way to create one. */
export function MetricsBoard({ selectedId, onOpen }: Props) {
  const { t } = useTranslation('metrics');
  const list = useMetricsListQuery();
  const jobTitles = useJobTitlesListQuery({});
  const projects = useProjectsListQuery({});
  const locked = useSettingsLocked();
  const canManage = useCan('metric.manage');

  if (list.isLoading) {
    return (
      // The same grid as the loaded board, so the cards do not jump when the data arrives.
      <ul
        className="flex flex-col overflow-hidden rounded-xl border"
        aria-busy="true"
        aria-label={t('board.list_label')}
      >
        {[0, 1, 2].map((n) => (
          <li key={n}>
            <Skeleton className="h-36 w-full rounded-none" />
          </li>
        ))}
      </ul>
    );
  }

  if (!list.data) {
    // 403 and 404 are one answer (INV-1); anything else is a failure worth a retry.
    const status = (list.error as { status?: unknown } | undefined)?.status;
    if (status === 403 || status === 404) {
      return (
        <StateMessage
          title={t('board.no_access_title')}
          description={t('board.no_access_description')}
        />
      );
    }
    return (
      <StateMessage
        role="alert"
        title={t('board.error_title')}
        description={t('board.error_description')}
        action={
          <Button variant="outline" onClick={() => void list.refetch()}>
            {t('board.retry')}
          </Button>
        }
      />
    );
  }

  if (list.data.length === 0) {
    return (
      <StateMessage
        title={t('board.empty_title')}
        description={
          locked ? t('board.empty_locked') : t('board.empty_description')
        }
        action={
          locked ? undefined : (
            <Can action="metric.manage">
              <Button variant="outline" onClick={() => onOpen('new')}>
                <PlusIcon />
                {t('board.create')}
              </Button>
            </Can>
          )
        }
      />
    );
  }

  return (
    <div className="flex flex-col gap-5">
      {locked ? (
        <Banner icon={<LockIcon />} title={t('board.locked_title')}>
          {t('board.locked_description')}
        </Banner>
      ) : null}
      <div className="overflow-hidden rounded-xl border">
        <div
          aria-hidden
          className="hidden grid-cols-[minmax(0,1.1fr)_minmax(0,1.4fr)_minmax(120px,0.65fr)] gap-6 border-b bg-muted/40 px-5 py-2.5 text-xs font-medium text-muted-foreground md:grid"
        >
          <span>{t('editor.title')}</span>
          <span>{t('criteria.title')}</span>
          <span className="pl-5">{t('board.fixed_total')}</span>
        </div>
        <ul className="flex flex-col" aria-label={t('board.list_label')}>
          {list.data.map((metric) => (
            <MetricCard
              key={metric.id}
              metric={metric}
              jobTitles={jobTitles.data ?? []}
              projects={projects.data ?? []}
              selected={metric.id === selectedId}
              locked={locked}
              onOpen={canManage ? () => onOpen(metric.id) : undefined}
            />
          ))}
        </ul>
      </div>
    </div>
  );
}
