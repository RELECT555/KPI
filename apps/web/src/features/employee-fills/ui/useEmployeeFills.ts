import { newIdempotencyKey } from '@/shared/api/idempotency';
import { isVersionConflict, useErrorToast } from '@/shared/lib';
import {
  useCriteriaCreateMutation,
  useCriteriaDeleteMutation,
  useCriteriaUpdateMutation,
  useMetricsGetQuery,
  useResetGuard,
  type ManualSource,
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
  // The mode switch and the source switch are two components with one hook each: a shared cache key lets both see
  // that a request of either is in flight.
  const shared = { fixedCacheKey: `employee-fills:${metricId}` };
  const [create, { isLoading: creating }] = useCriteriaCreateMutation(shared);
  const [update, { isLoading: updating }] = useCriteriaUpdateMutation(shared);
  const [remove, { isLoading: removing }] = useCriteriaDeleteMutation(shared);
  const guard = useResetGuard();
  // From the click until the metric is read again: only then does `manual` show what the click did, and a click
  // before that would act on a stale picture (a second manual criterion, a second change of the same version).
  const busy = creating || updating || removing || guard.busy || query.isFetching;

  const metric = query.data;
  const manual = metric?.criteria.find((c) => c.kind === 'manual');
  const onError = (error: unknown) => {
    if (isVersionConflict(error)) void query.refetch();
    else notifyError(error);
  };

  const setMode = (on: boolean) => {
    if (busy) return;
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
  };

  const setSource = (source: ManualSource) => {
    if (busy) return;
    void guard.run(async (confirmReset) => {
      if (!manual) return;
      await update({
        id: manual.id,
        criterionUpdateBodyInput: {
          kind: 'manual',
          title: manual.title,
          description: manual.description,
          source,
          version: manual.version,
          ...(confirmReset ? { confirmReset: true } : {}),
        },
      }).unwrap();
    }, onError);
  };

  return { metric, manual, setMode, setSource, guard, busy };
}
