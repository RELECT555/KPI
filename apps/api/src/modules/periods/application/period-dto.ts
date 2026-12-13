import type { Period } from '../domain/period.js';
import type { PeriodDto } from '../ports/index.js';

export const toPeriodDto = (p: Period): PeriodDto => ({
  id: p.id,
  departmentId: p.departmentId,
  year: p.year,
  quarter: p.quarter,
  title: p.title,
  startsOn: p.startsOn,
  endsOn: p.endsOn,
  deadlineOn: p.deadlineOn,
  status: p.status,
  publishedAt: p.publishedAt,
  version: p.version,
  legacyMetricPlan: p.legacyMetricPlan,
});
