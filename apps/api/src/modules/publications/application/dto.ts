import type { EmployeePayload, SnapshotItem, MetricResult } from '../domain/snapshot.js';

// The shapes the HTTP API answers with (the web mirrors them in `entities/{result,readiness}`).

export type ReviewStatus = 'draft' | 'submitted' | 'reviewed';

/**
 * `resultsMe` before publication: the status and nothing else. The type has no
 * field for a score, a comment or a percent, so no code path can fill one (INV-3).
 */
export interface PendingResultDto {
  published: false;
  reviewStatus: ReviewStatus;
}

export interface PublishedResultDto {
  published: true;
  periodId: string;
  /** The bonus percent: the manager's weighted score, as it was frozen. */
  total: number;
  formulaVersion: string;
  perMetric: MetricResult[];
  items: SnapshotItem[];
  selfComment: string;
  managerComment: string;
  publishedAt: string;
}

export type MyResultDto = PendingResultDto | PublishedResultDto;

export interface TeamResultMemberDto {
  reviewId: string;
  employeeId: string;
  displayName: string;
  jobTitle: { id: string; name: string };
  status: ReviewStatus;
  /** `null` while nothing is scored (an active quarter). */
  percent: number | null;
}

export interface TeamResultDto {
  periodId: string;
  /** `published`: read from the snapshot. `active`: worked out now, nothing stored. */
  status: 'active' | 'published';
  formulaVersion: string;
  publishedAt: string | null;
  members: TeamResultMemberDto[];
}

export function toPublishedResult(
  periodId: string,
  record: { formulaVersion: string; createdAt: Date; payload: EmployeePayload },
): PublishedResultDto {
  const { payload } = record;
  return {
    published: true,
    periodId,
    total: payload.total,
    formulaVersion: record.formulaVersion,
    perMetric: payload.perMetric,
    items: payload.items,
    selfComment: payload.selfComment,
    managerComment: payload.managerComment,
    publishedAt: record.createdAt.toISOString(),
  };
}

export function toSnapshotMember(payload: EmployeePayload): TeamResultMemberDto {
  return {
    reviewId: payload.reviewId,
    employeeId: payload.employee.id,
    displayName: payload.employee.name,
    jobTitle: { id: payload.employee.jobTitleId, name: payload.employee.jobTitle },
    status: 'reviewed',
    percent: payload.total,
  };
}
