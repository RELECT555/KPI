import { useTranslation } from 'react-i18next';
import { Can } from '@/entities/permission';
import { ManualSourceSwitch, ResetConfirmDialog, useSettingsLocked } from '@/entities/metric';
import { useEmployeeFills } from './useEmployeeFills';

/**
 * The one setting of the «employee adds the criteria» mode, free text or a directory, and what the chosen
 * position means. Nothing while the metric is not in that mode. Absent from the DOM
 * without `metric.manage` and in a published quarter.
 */
export function EmployeeSourceOption({ metricId }: { metricId: string }) {
  const { t } = useTranslation('metrics');
  const locked = useSettingsLocked();
  const { manual, setSource, guard, busy } = useEmployeeFills(metricId);

  if (locked || !manual) return null;
  const source = manual.source ?? 'free';
  return (
    <Can action="metric.manage">
      <div className="flex flex-col gap-3">
        <ManualSourceSwitch source={source} onSourceChange={setSource} disabled={busy} />
        <p className="text-sm text-muted-foreground">{t(source === 'projects' ? 'source.projects_hint' : 'source.free_hint')}</p>
      </div>
      <ResetConfirmDialog guard={guard} />
    </Can>
  );
}
