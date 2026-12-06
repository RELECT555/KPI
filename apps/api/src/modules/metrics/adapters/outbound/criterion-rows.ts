import { brand, type CriterionId, type MetricId, type ProjectId } from '../../../../shared/ids/index.js';
import type { Criterion, CriterionFields } from '../../domain/criterion.js';
import type { criteria } from './tables.js';

export type CriterionRow = typeof criteria.$inferSelect;

// numeric comes back from the driver as a string: `Number()` at the edge only.
export function toCriterion(r: CriterionRow): Criterion {
  const identity = { id: brand<CriterionId>(r.id), metricId: brand<MetricId>(r.metricId), position: r.position, version: r.version };
  if (r.kind === 'fixed') {
    // `criteria_fixed_check` guarantees the weight.
    return {
      ...identity,
      kind: 'fixed',
      title: r.title,
      description: r.description,
      weight: Number(r.weight),
      projectId: r.projectId === null ? null : brand<ProjectId>(r.projectId),
    };
  }
  // `criteria_manual_check` guarantees the source and the scale copy.
  return {
    ...identity,
    kind: 'manual',
    title: r.title,
    description: r.description,
    source: r.source ?? 'free',
    weights: { s: Number(r.weightS), m: Number(r.weightM), l: Number(r.weightL) },
  };
}

/** The columns of a criterion's fields; the columns of the other kind are explicitly NULL. */
export function toColumns(f: CriterionFields) {
  if (f.kind === 'fixed') {
    return {
      kind: 'fixed' as const,
      title: f.title,
      description: f.description,
      weight: String(f.weight),
      source: null,
      weightS: null,
      weightM: null,
      weightL: null,
      projectId: f.projectId,
    };
  }
  return {
    kind: 'manual' as const,
    title: f.title,
    description: f.description,
    weight: null,
    source: f.source,
    weightS: String(f.weights.s),
    weightM: String(f.weights.m),
    weightL: String(f.weights.l),
    projectId: null,
  };
}
