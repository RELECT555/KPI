import { PlusIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router-dom';
import { Button } from '@/shared/ui';
import { Can } from '@/entities/permission';
import { useSettingsLocked } from '@/entities/metric';
import { MetricEditor } from '@/widgets/metric-editor';
import { MetricsBoard } from '@/widgets/metrics-board';

const PARAM = 'metric';

/**
 * `/admin/metrics` — the department's metrics and criteria. The editor is an overlay driven by
 * `?metric=<id>|new` (FE-INV-3): the URL says which metric is open, nothing else is kept.
 */
export function MetricsPage() {
  const { t } = useTranslation('metrics');
  const [params, setParams] = useSearchParams();
  const locked = useSettingsLocked();
  const metricId = params.get(PARAM) ?? undefined;

  const open = (id: string) =>
    setParams((current) => {
      const next = new URLSearchParams(current);
      next.set(PARAM, id);
      return next;
    });
  const close = () =>
    setParams((current) => {
      const next = new URLSearchParams(current);
      next.delete(PARAM);
      return next;
    });

  return (
    <div className="flex w-full flex-col gap-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl leading-8 font-semibold tracking-tight">{t('page.title')}</h1>
          <p className="max-w-xl text-sm text-muted-foreground">{t('page.description')}</p>
        </div>
        {locked ? null : (
          <Can action="metric.manage">
            <Button onClick={() => open('new')}>
              <PlusIcon />
              {t('board.create')}
            </Button>
          </Can>
        )}
      </header>
      <MetricsBoard selectedId={metricId} onOpen={open} />
      <MetricEditor metricId={metricId} onCreated={open} onClose={close} />
    </div>
  );
}
