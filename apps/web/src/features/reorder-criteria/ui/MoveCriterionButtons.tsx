import { ArrowDownIcon, ArrowUpIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/shared/ui';
import { useErrorToast } from '@/shared/lib';
import { Can } from '@/entities/permission';
import { useCriteriaReorderMutation, useMetricsGetQuery, useSettingsLocked } from '@/entities/metric';

/**
 * Move a criterion one place up or down. Order changes nothing about scoring, so there is
 * no reset; the list moves at once and rolls back if the server refuses (optimistic, inside
 * the RTKQ cache only). A stale order (409) re-reads the metric.
 */
export function MoveCriterionButtons({ metricId, criterionId }: { metricId: string; criterionId: string }) {
  const { t } = useTranslation('metrics');
  const notifyError = useErrorToast();
  const locked = useSettingsLocked();
  const query = useMetricsGetQuery({ id: metricId });
  const [reorder, { isLoading }] = useCriteriaReorderMutation();

  const metric = query.data;
  const index = metric?.criteria.findIndex((c) => c.id === criterionId) ?? -1;
  if (locked || !metric || index < 0 || metric.criteria.length < 2) return null;

  async function move(delta: -1 | 1) {
    if (!metric) return;
    const ids = metric.criteria.map((c) => c.id);
    const target = index + delta;
    const other = ids[target];
    if (other === undefined) return;
    ids[target] = criterionId;
    ids[index] = other;
    try {
      await reorder({ id: metric.id, criteriaReorderBodyInput: { ids, version: metric.version } }).unwrap();
    } catch (error) {
      notifyError(error);
      void query.refetch();
    }
  }

  return (
    <Can action="metric.manage">
      <div className="flex">
        <Button
          variant="ghost"
          size="icon"
          className="size-8 text-muted-foreground"
          disabled={index === 0 || isLoading}
          aria-label={t('criterion.move_up', { title: metric.criteria[index]?.title ?? '' })}
          onClick={() => void move(-1)}
        >
          <ArrowUpIcon />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          className="size-8 text-muted-foreground"
          disabled={index === metric.criteria.length - 1 || isLoading}
          aria-label={t('criterion.move_down', { title: metric.criteria[index]?.title ?? '' })}
          onClick={() => void move(1)}
        >
          <ArrowDownIcon />
        </Button>
      </div>
    </Can>
  );
}
