import { LockIcon, PlusIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Banner, Button, Skeleton, StateMessage } from '@/shared/ui';
import { Can, useCan } from '@/entities/permission';
import { useJobTitlesListQuery, useProjectsListQuery } from '@/entities/directory';
import { useMetricsListQuery, useSettingsLocked } from '@/entities/metric';
import { MetricRow } from './MetricRow';
import { WeightDistribution } from './WeightDistribution';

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
      <div className="flex flex-col gap-4" aria-busy="true">
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-36 w-full" />
        <Skeleton className="h-36 w-full" />
      </div>
    );
  }

  if (!list.data) {
    // 403 and 404 are one answer (INV-1); anything else is a failure worth a retry.
    const status = (list.error as { status?: unknown } | undefined)?.status;
    if (status === 403 || status === 404) {
      return <StateMessage title={t('board.no_access_title')} description={t('board.no_access_description')} />;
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
        description={locked ? t('board.empty_locked') : t('board.empty_description')}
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
      <WeightDistribution />
      <ul className="flex flex-col gap-3" aria-label={t('board.list_label')}>
        {list.data.map((metric) => (
          <MetricRow
            key={metric.id}
            metric={metric}
            jobTitles={jobTitles.data ?? []}
            projects={projects.data ?? []}
            selected={metric.id === selectedId}
            onOpen={canManage ? () => onOpen(metric.id) : undefined}
          />
        ))}
      </ul>
    </div>
  );
}
