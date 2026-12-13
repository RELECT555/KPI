import { useTranslation } from 'react-i18next';
import { Can } from '@/entities/permission';
import { ManualSourceSwitch, ResetConfirmDialog, useSettingsLocked } from '@/entities/metric';
import { useMetricType } from './useMetricType';

/**
 * The type of the criteria of an existing metric: «Текст» (they are written by hand on the assessment screen) or
 * «Список» (they are picked from a directory). Two positions, one always on. A metric made before types existed shows
 * neither and says so. Absent from the DOM without `metric.manage` and in a published quarter.
 */
export function MetricTypeSwitch({ metricId }: { metricId: string }) {
  const { t } = useTranslation('metrics');
  const locked = useSettingsLocked();
  const { metric, type, setType, guard, busy } = useMetricType(metricId);

  if (locked || !metric) return null;
  return (
    <Can action="metric.manage">
      <div className="flex flex-col gap-3">
        <ManualSourceSwitch source={type} onSourceChange={setType} disabled={busy} />
        <p className="text-sm text-muted-foreground">{t(type === undefined ? 'source.none_hint' : type === 'projects' ? 'source.projects_hint' : 'source.free_hint')}</p>
      </div>
      <ResetConfirmDialog guard={guard} />
    </Can>
  );
}
