import { useTranslation } from 'react-i18next';
import { Checkbox, Label } from '@/shared/ui';
import { Can } from '@/entities/permission';
import { ResetConfirmDialog, useSettingsLocked } from '@/entities/metric';
import { useEmployeeFills } from './useEmployeeFills';

/**
 * What the «employee adds the criteria» mode means, and its one setting: whether a position is a project of
 * the directory instead of free text. Nothing while the metric is not in that mode. Absent from the DOM
 * without `metric.manage` and in a published quarter.
 */
export function EmployeeSourceOption({ metricId }: { metricId: string }) {
  const { t } = useTranslation('metrics');
  const locked = useSettingsLocked();
  const { manual, setSource, guard } = useEmployeeFills(metricId);

  if (locked || !manual) return null;
  return (
    <Can action="metric.manage">
      <div className="flex flex-col gap-3">
        <p className="text-sm text-muted-foreground">{t('create.employee_fills_hint')}</p>
        <div className="flex items-center gap-3">
          <Checkbox
            id="employee-source-projects"
            checked={manual.source === 'projects'}
            disabled={guard.busy}
            onCheckedChange={(on) => setSource(on === true)}
          />
          <Label htmlFor="employee-source-projects" className="cursor-pointer text-sm font-normal">
            {t('create.source_projects')}
          </Label>
        </div>
      </div>
      <ResetConfirmDialog guard={guard} />
    </Can>
  );
}
