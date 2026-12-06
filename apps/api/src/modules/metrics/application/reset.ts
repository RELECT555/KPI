import type { MetricChangeListener, MetricResetScope, ResetImpact, Viewer } from '../../../platform/extensions/index.js';
import type { Tx } from '../../../platform/unit-of-work/index.js';
import type { ChangeRecorder } from '../../activity/ports/index.js';
import { ResetConfirmationRequiredError } from '../domain/errors.js';

// INV-8 for metrics: the server finds out WHAT a change resets (the listeners
// know the answers), asks for `confirmReset` when it is not nothing, and drops
// the answers in the SAME transaction as the change.

const total = (i: ResetImpact): number => i.employees + i.reviews + i.items;

const sum = (impacts: readonly ResetImpact[]): ResetImpact => ({
  employees: impacts.reduce((n, i) => n + i.employees, 0),
  reviews: impacts.reduce((n, i) => n + i.reviews, 0),
  items: impacts.reduce((n, i) => n + i.items, 0),
});

export interface ResetPlan {
  scope: MetricResetScope;
  /** What the listeners reported before the change. */
  impact: ResetImpact;
}

/**
 * Before the write: `null` when nothing is affected (or `scope` is `null`), the
 * plan when the manager confirmed; `metric.reset_confirmation_required` — with
 * nothing written — when they did not.
 */
export async function planReset(
  listeners: readonly MetricChangeListener[],
  tx: Tx,
  scope: MetricResetScope | null,
  confirmReset: boolean,
): Promise<ResetPlan | null> {
  if (scope === null) return null;
  const impacts: ResetImpact[] = [];
  // One after another: they share one transaction, hence one connection.
  for (const listener of listeners) impacts.push(await listener.previewResetInTx(tx, scope));
  const impact = sum(impacts);
  if (total(impact) === 0) return null;
  if (!confirmReset) throw new ResetConfirmationRequiredError(scope.metricId, impact);
  return { scope, impact };
}

/** After the write, same transaction: drop the answers and leave a row in the history. */
export async function applyReset(
  plan: ResetPlan | null,
  deps: { listeners: readonly MetricChangeListener[]; recorder: ChangeRecorder },
  tx: Tx,
  viewer: Viewer,
): Promise<void> {
  if (plan === null) return;
  const impacts: ResetImpact[] = [];
  for (const listener of deps.listeners) impacts.push(await listener.applyResetInTx(tx, plan.scope));
  const applied = sum(impacts);
  await deps.recorder.recordInTx(tx, {
    departmentId: plan.scope.departmentId,
    recordType: 'metric',
    recordId: plan.scope.metricId,
    recordVersion: null,
    actorId: viewer.id,
    origin: 'reset',
    kind: 'updated',
    delta: { answers: [null, applied] },
  });
}
