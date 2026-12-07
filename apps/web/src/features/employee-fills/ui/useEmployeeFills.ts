import { newIdempotencyKey } from '@/shared/api/idempotency';
import { isVersionConflict, useErrorToast } from '@/shared/lib';
import {
  useCriteriaCreateMutation,
  useCriteriaDeleteMutation,
  useCriteriaUpdateMutation,
  useMetricsGetQuery,
  useResetGuard,
} from '@/entities/metric';

/**
 * «The employee adds the criteria himself» of an existing metric, as data and two actions. The mode is on
 * when the metric has a manual criterion (one container, named like the metric) in which the employee adds
 * positions and picks S/M/L for each. Turning it off removes that criterion; if employees already answered,
 * the server asks to confirm the reset (INV-8) and `guard` carries the question.
 */
export function useEmployeeFills(metricId: string) {
  const notifyError = useErrorToast();
  const query = useMetricsGetQuery({ id: metricId });
  const [create] = useCriteriaCreateMutation();
  const [update] = useCriteriaUpdateMutation();
  const [remove] = useCriteriaDeleteMutation();
  const guard = useResetGuard();

  const metric = query.data;
  const manual = metric?.criteria.find((c) => c.kind === 'manual');
  const onError = (error: unknown) => {
    if (isVersionConflict(error)) void query.refetch();
    else notifyError(error);
  };

  const setMode = (on: boolean) =>
    void guard.run(async (confirmReset) => {
      if (!metric) return;
      if (on) {
        await create({
          id: metric.id,
          'idempotency-key': newIdempotencyKey(),
          criterionCreateBodyInput: {
            kind: 'manual',
            title: metric.title,
            description: '',
            source: 'free',
            ...(confirmReset ? { confirmReset: true } : {}),
          },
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

  return { metric, manual, setMode, setSource, guard };
}
