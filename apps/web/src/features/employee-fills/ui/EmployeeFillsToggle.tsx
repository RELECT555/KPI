import { useTranslation } from 'react-i18next';
import { Checkbox, Label } from '@/shared/ui';
import { newIdempotencyKey } from '@/shared/api/idempotency';
import { isVersionConflict, useErrorToast } from '@/shared/lib';
import { Can } from '@/entities/permission';
import {
  ResetConfirmDialog,
  useCriteriaCreateMutation,
  useCriteriaDeleteMutation,
  useCriteriaUpdateMutation,
  useMetricsGetQuery,
  useResetGuard,
  useSettingsLocked,
} from '@/entities/metric';

/**
 * «The employee adds the criteria himself» for an existing metric: a box, not a kind of criterion the
 * manager has to understand. Ticked = the metric has a manual criterion (one container, named like the
 * metric) in which the employee adds positions and picks S/M/L for each. Unticking removes it; if employees
 * already answered, the server asks to confirm the reset (INV-8). Absent from the DOM without
 * `metric.manage` and in a published quarter.
 */
export function EmployeeFillsToggle({ metricId }: { metricId: string }) {
  const { t } = useTranslation('metrics');
  const notifyError = useErrorToast();
  const locked = useSettingsLocked();
  const query = useMetricsGetQuery({ id: metricId });
  const [create] = useCriteriaCreateMutation();
  const [update] = useCriteriaUpdateMutation();
  const [remove] = useCriteriaDeleteMutation();
  const guard = useResetGuard();

  const metric = query.data;
  if (locked || !metric) return null;
  const manual = metric.criteria.find((c) => c.kind === 'manual');
  const onError = (error: unknown) => {
    if (isVersionConflict(error)) void query.refetch();
    else notifyError(error);
  };

  const toggle = (on: boolean) =>
    void guard.run(async (confirmReset) => {
      const flag = confirmReset ? { confirmReset: true } : {};
      if (on) {
        await create({
          id: metric.id,
          'idempotency-key': newIdempotencyKey(),
          criterionCreateBodyInput: { kind: 'manual', title: metric.title, description: '', source: 'free', ...flag },
        }).unwrap();
      } else if (manual) {
        await remove({ id: manual.id, version: manual.version, ...(confirmReset ? { confirmReset: 'true' as const } : {}) }).unwrap();
      }
    }, onError);

  const setSource = (projects: boolean) =>
    void guard.run(async (confirmReset) => {
      if (!manual) return;
      await update({
        id: manual.id,
        criterionUpdateBodyInput: {
          kind: 'manual',
          title: manual.title,
          description: manual.description,
          source: projects ? 'projects' : 'free',
          version: manual.version,
          ...(confirmReset ? { confirmReset: true } : {}),
        },
      }).unwrap();
    }, onError);

  return (
    <Can action="metric.manage">
      <div className="flex flex-col gap-2">
        <div className="flex items-start gap-2">
          <Checkbox
            id="employee-fills"
            className="mt-0.5"
            checked={manual !== undefined}
            disabled={guard.busy}
            onCheckedChange={(on) => toggle(on === true)}
          />
          <div className="flex flex-col gap-0.5">
            <Label htmlFor="employee-fills">{t('create.employee_fills')}</Label>
            <p className="text-sm text-muted-foreground">{t('create.employee_fills_hint')}</p>
          </div>
        </div>
        {manual ? (
          <div className="flex items-center gap-2 pl-6">
            <Checkbox
              id="employee-source-projects"
              checked={manual.source === 'projects'}
              disabled={guard.busy}
              onCheckedChange={(on) => setSource(on === true)}
            />
            <Label htmlFor="employee-source-projects" className="text-sm font-normal text-muted-foreground">
              {t('create.source_projects')}
            </Label>
          </div>
        ) : null}
      </div>
      <ResetConfirmDialog guard={guard} />
    </Can>
  );
}
