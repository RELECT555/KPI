import { useTranslation } from 'react-i18next';
import { Toggle } from '@/shared/ui';
import { Can } from '@/entities/permission';
import { ResetConfirmDialog, useSettingsLocked } from '@/entities/metric';
import { useEmployeeFills } from './useEmployeeFills';

/**
 * Who writes the criteria of an existing metric: the manager, or each employee for himself. Two positions,
 * one always on, so the choice reads as a mode of the whole section and not as one more option under the list.
 * Absent from the DOM without `metric.manage` and in a published quarter.
 */
export function CriteriaModeSwitch({ metricId }: { metricId: string }) {
  const { t } = useTranslation('metrics');
  const locked = useSettingsLocked();
  const { metric, manual, setMode, guard } = useEmployeeFills(metricId);

  if (locked || !metric) return null;
  const employee = manual !== undefined;
  // The position that is already on does nothing: a pressed button here is a state, not something to undo.
  const choose = (on: boolean) => {
    if (on !== employee) setMode(on);
  };

  return (
    <Can action="metric.manage">
      <div role="group" aria-label={t('criteria.mode_label')} className="flex gap-1.5">
        <Toggle size="sm" variant="outline" className="px-2.5" disabled={guard.busy} pressed={!employee} onPressedChange={() => choose(false)}>
          {t('criteria.mode_manager')}
        </Toggle>
        <Toggle size="sm" variant="outline" className="px-2.5" disabled={guard.busy} pressed={employee} onPressedChange={() => choose(true)}>
          {t('criteria.mode_employee')}
        </Toggle>
      </div>
      <ResetConfirmDialog guard={guard} />
    </Can>
  );
}
