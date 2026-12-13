import { newIdempotencyKey } from '@/shared/api/idempotency';
import { isVersionConflict, useErrorToast } from '@/shared/lib';
import {
  useCriteriaCreateMutation,
  useCriteriaUpdateMutation,
  useMetricsGetQuery,
  useResetGuard,
  type ManualSource,
} from '@/entities/metric';

/**
 * The type of an existing metric's criteria — «Текст» or «Список» — as data and one action. The type is the source
 * of the metric's one manual criterion (the container the people add their criteria to on the assessment screen):
 * `free` is the text, `projects` is the list of the Azure DevOps projects directory. A metric without that criterion
 * (an old one that only has fixed criteria) has no type yet; choosing one creates the container. Changing the type
 * of a metric the employees already answered resets those answers: the server asks to confirm (INV-8) and `guard`
 * carries the question.
 */
export function useMetricType(metricId: string) {
  const notifyError = useErrorToast();
  const query = useMetricsGetQuery({ id: metricId });
  // Two controls may read this hook: a shared cache key lets both see that a request of either is in flight.
  const shared = { fixedCacheKey: `metric-type:${metricId}` };
  const [create, { isLoading: creating }] = useCriteriaCreateMutation(shared);
  const [update, { isLoading: updating }] = useCriteriaUpdateMutation(shared);
  const guard = useResetGuard();
  // From the click until the metric is read again: only then does `manual` show what the click did, and a click
  // before that would act on a stale picture (a second container, a second change of the same version).
  const busy = creating || updating || guard.busy || query.isFetching;

  const metric = query.data;
  const manual = metric?.criteria.find((c) => c.kind === 'manual');
  const type: ManualSource | undefined = manual ? (manual.source ?? 'free') : undefined;
  const onError = (error: unknown) => {
    if (isVersionConflict(error)) void query.refetch();
    else notifyError(error);
  };

  const setType = (source: ManualSource) => {
    if (busy || source === type) return;
    void guard.run(async (confirmReset) => {
      if (!metric) return;
      const flag = confirmReset ? { confirmReset: true } : {};
      if (!manual) {
        await create({
          id: metric.id,
          'idempotency-key': newIdempotencyKey(),
          criterionCreateBodyInput: { kind: 'manual', title: metric.title, description: '', source, ...flag },
        }).unwrap();
      } else {
        await update({
          id: manual.id,
          criterionUpdateBodyInput: {
            kind: 'manual',
            title: manual.title,
            description: manual.description,
            source,
            version: manual.version,
            ...flag,
          },
        }).unwrap();
      }
    }, onError);
  };

  return { metric, type, setType, guard, busy };
}
