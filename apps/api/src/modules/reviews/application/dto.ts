import type { Sheet, ScoredRow, AnswerRow, ReviewStatus, ItemAuthor } from '../domain/sheet.js';
import { managerPercent, progress } from '../domain/sheet.js';
import type { EmployeeReviewHeader, ReviewHeader } from './ports.js';

// The shapes the HTTP API answers with (the web mirrors them in
// `entities/{review,manager-review,team-member}`). TWO read models on purpose
// (INV-3, 05-access §6): `OwnReviewDto` — what an EMPLOYEE gets — has no field for a
// manager score, the manager's comment or the percent, so no code path can fill them.

export type PeriodStatus = 'active' | 'published';

export interface OwnItemDto {
  id: string;
  title: string | null;
  projectId: string | null;
  /** The weight of the dictionary the position carries, and its percent as it was when the position took it. */
  weightId: string | null;
  weight: number | null;
  /** The manager's positions are shown to the employee to be self-scored, not edited. */
  addedBy: ItemAuthor;
  selfScore: number | null;
}

export interface OwnFixedCriterionDto {
  id: string;
  title: string;
  description: string;
  kind: 'fixed';
  weight: number;
  projectName: string | null;
  item: OwnItemDto;
}

export interface OwnManualCriterionDto {
  id: string;
  title: string;
  description: string;
  kind: 'manual';
  source: 'free' | 'projects';
  items: OwnItemDto[];
}

export interface OwnReviewDto {
  id: string;
  periodId: string;
  status: ReviewStatus;
  periodStatus: PeriodStatus;
  version: number;
  returnReason: string | null;
  selfComment: string;
  metrics: { id: string; title: string; description: string; criteria: (OwnFixedCriterionDto | OwnManualCriterionDto)[] }[];
}

export interface ManagerItemDto {
  id: string;
  criterionId: string;
  criterionTitle: string;
  kind: 'fixed' | 'manual';
  title: string;
  projectId: string | null;
  projectName: string | null;
  /** The dictionary weight of a manual position; `null` for a fixed criterion and for an unfinished position. */
  weightId: string | null;
  /** Weight in the formula: the percent of the position, 0 while it is unfinished. */
  weight: number;
  addedBy: ItemAuthor;
  selfScore: number | null;
  managerScore: number | null;
}

export interface ManagerReviewDto {
  id: string;
  periodId: string;
  employeeId: string;
  employee: { id: string; displayName: string; jobTitle: { id: string; name: string }; version: number };
  status: ReviewStatus;
  version: number;
  periodStatus: PeriodStatus;
  /** The manager may choose this employee's metrics: the quarter is active and has a metric plan. */
  metricsEditable: boolean;
  selfComment: string;
  managerComment: string;
  returnComment: string | null;
  metrics: {
    id: string;
    title: string;
    /** Where the manager's "+" adds a position: the metric's container criterion and where its positions come from. `null` for a fixed-only metric. */
    container: { criterionId: string; source: 'free' | 'projects' } | null;
    items: ManagerItemDto[];
  }[];
  percent: number | null;
}

export interface TeamMemberDto {
  reviewId: string;
  employeeId: string;
  displayName: string;
  jobTitle: { id: string; name: string };
  status: ReviewStatus;
  returned: boolean;
  scored: number;
  total: number;
  percent: number | null;
}

export type ProjectNames = ReadonlyMap<string, string>;

const projectName = (names: ProjectNames, id: string | null): string | null => (id === null ? null : (names.get(id) ?? null));

/** The employee's view of their own review. Reads `AnswerRow`s only: there is nothing of the manager to leak (INV-3). */
export function toOwnReviewDto(
  header: EmployeeReviewHeader,
  sheet: Sheet<AnswerRow>,
  periodStatus: PeriodStatus,
  names: ProjectNames,
): OwnReviewDto {
  const item = (id: string, row: AnswerRow | null): OwnItemDto => ({
    id,
    title: row?.title ?? null,
    projectId: row?.projectId ?? null,
    weightId: row?.weightId ?? null,
    weight: row?.weight ?? null,
    addedBy: row?.addedBy ?? 'employee',
    selfScore: row?.selfScore ?? null,
  });
  return {
    id: header.id,
    periodId: header.periodId,
    status: header.status,
    periodStatus,
    version: header.version,
    // Shown while the review waits for the rework; the next submission clears it.
    returnReason: header.status === 'draft' ? header.returnComment : null,
    selfComment: header.selfComment,
    metrics: sheet.map(({ metric, criteria }) => ({
      id: metric.id,
      title: metric.title,
      description: metric.description,
      criteria: criteria.map(({ criterion, items }) =>
        criterion.kind === 'fixed'
          ? {
              id: criterion.id,
              title: criterion.title,
              description: criterion.description,
              kind: 'fixed' as const,
              weight: criterion.weight ?? 0,
              projectName: projectName(names, criterion.projectId),
              item: item(items[0]?.id ?? criterion.id, items[0]?.row ?? null),
            }
          : {
              id: criterion.id,
              title: criterion.title,
              description: criterion.description,
              kind: 'manual' as const,
              source: criterion.source ?? 'free',
              items: items.map((i) => item(i.id, i.row)),
            },
      ),
    })),
  };
}

export function toManagerReviewDto(
  header: ReviewHeader,
  sheet: Sheet<ScoredRow>,
  context: {
    periodStatus: PeriodStatus;
    metricsEditable: boolean;
    employee: { id: string; displayName: string; version: number; jobTitle: { id: string; name: string } };
    names: ProjectNames;
  },
): ManagerReviewDto {
  return {
    id: header.id,
    periodId: header.periodId,
    employeeId: header.employeeId,
    employee: context.employee,
    status: header.status,
    version: header.version,
    periodStatus: context.periodStatus,
    metricsEditable: context.metricsEditable,
    selfComment: header.selfComment,
    managerComment: header.managerComment,
    returnComment: header.returnComment,
    metrics: sheet.map(({ metric, criteria }) => ({
      id: metric.id,
      title: metric.title,
      container: (() => {
        const manual = criteria.find((c) => c.criterion.kind === 'manual')?.criterion;
        return manual ? { criterionId: manual.id, source: manual.source ?? 'free' } : null;
      })(),
      items: criteria.flatMap(({ criterion, items }) =>
        items.map(
          (i): ManagerItemDto => ({
            id: i.id,
            criterionId: criterion.id,
            criterionTitle: criterion.title,
            kind: criterion.kind,
            title:
              criterion.kind === 'fixed'
                ? criterion.title
                : (i.row?.title ?? projectName(context.names, i.row?.projectId ?? null) ?? ''),
            projectId: criterion.kind === 'fixed' ? null : (i.row?.projectId ?? null),
            projectName: projectName(context.names, criterion.kind === 'fixed' ? criterion.projectId : (i.row?.projectId ?? null)),
            weightId: i.row?.weightId ?? null,
            weight: i.weight,
            addedBy: i.row?.addedBy ?? 'employee',
            selfScore: i.row?.selfScore ?? null,
            managerScore: i.row?.managerScore ?? null,
          }),
        ),
      ),
    })),
    percent: managerPercent(sheet),
  };
}

export function toTeamMemberDto(
  header: ReviewHeader,
  sheet: Sheet<ScoredRow>,
  person: { displayName: string; jobTitle: { id: string; name: string } },
): TeamMemberDto {
  const { scored, total } = progress(sheet);
  return {
    reviewId: header.id,
    employeeId: header.employeeId,
    displayName: person.displayName,
    jobTitle: person.jobTitle,
    status: header.status,
    // A draft that carries a reason was sent back; a first draft has none.
    returned: header.status === 'draft' && header.returnComment !== null,
    scored,
    total,
    percent: managerPercent(sheet),
  };
}
