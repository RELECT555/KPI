import type { Criterion } from '../domain/criterion.js';
import type { Metric } from '../domain/metric.js';
import type { CriterionDto, MetricDto } from '../ports/index.js';

export const toCriterionDto = (c: Criterion): CriterionDto => ({
  id: c.id,
  metricId: c.metricId,
  kind: c.kind,
  title: c.title,
  description: c.description,
  position: c.position,
  weight: c.kind === 'fixed' ? c.weight : null,
  source: c.kind === 'manual' ? c.source : null,
  weights: c.kind === 'manual' ? { s: c.weights.s, m: c.weights.m, l: c.weights.l } : null,
  projectId: c.kind === 'fixed' ? c.projectId : null,
  version: c.version,
});

export const toMetricDto = (m: Metric): MetricDto => ({
  id: m.id,
  departmentId: m.departmentId,
  title: m.title,
  description: m.description,
  jobTitleIds: [...m.jobTitleIds],
  criteria: m.criteria.map(toCriterionDto),
  version: m.version,
});
