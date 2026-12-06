import type { Tx } from '../../../platform/unit-of-work/index.js';
import { brand, type CriterionId, type DepartmentId, type MetricId, type PeriodId, type ProjectId, type ReviewId } from '../../../shared/ids/index.js';
import type { ReadAssignedMetrics } from '../../metrics/ports/index.js';
import type { ReadPeriods } from '../../periods/ports/index.js';
import { buildSheet, checkForFinish, isSelfComplete, managerPercent, type ScoredRow } from '../domain/sheet.js';
import type { ReadReviewsForPublication, ReviewForPublicationDto } from '../ports/index.js';
import type { ReviewRepository } from './ports.js';
import { assignedTo } from './read-model.js';

/** Port `ReadReviewsForPublication`: the sheet of every review of the quarter, as plain facts. */
export function makeReadReviewsForPublication(deps: {
  reviews: ReviewRepository;
  periods: ReadPeriods;
  metrics: ReadAssignedMetrics;
}): ReadReviewsForPublication {
  return {
    async listForPeriodInTx(tx: Tx, departmentId: DepartmentId, periodId: PeriodId): Promise<ReviewForPublicationDto[]> {
      const records = await deps.reviews.withTx(tx).listInPeriod(departmentId, periodId);
      const titles = new Map((await deps.periods.participants(departmentId, periodId)).map((p) => [p.employeeId, p.jobTitleId]));
      const all = await deps.metrics.listForDepartment(departmentId);
      return records.flatMap((record): ReviewForPublicationDto[] => {
        const jobTitleId = titles.get(record.header.employeeId);
        if (!jobTitleId) return [];
        const metrics = assignedTo(all, jobTitleId);
        const sheet = buildSheet<ScoredRow>(record.header.id, metrics, record.items);
        const finish = checkForFinish(sheet);
        return [
          {
            reviewId: brand<ReviewId>(record.header.id),
            employeeId: record.header.employeeId,
            jobTitleId,
            status: record.header.status,
            version: record.header.version,
            selfComment: record.header.selfComment,
            managerComment: record.header.managerComment,
            hasAssignedMetrics: metrics.length > 0,
            items: sheet.flatMap(({ metric, criteria }) =>
              criteria.flatMap(({ criterion, items }) =>
                items.map((item) => ({
                  itemId: item.id,
                  criterionId: brand<CriterionId>(criterion.id),
                  metricId: brand<MetricId>(metric.id),
                  criterionTitle: criterion.title,
                  kind: criterion.kind,
                  title: item.row?.title ?? null,
                  projectId: item.row?.projectId ? brand<ProjectId>(item.row.projectId) : null,
                  size: item.row?.size ?? null,
                  weight: item.weight,
                  counted: item.counted,
                  selfScore: item.row?.selfScore ?? null,
                  managerScore: item.row?.managerScore ?? null,
                })),
              ),
            ),
            scoresComplete: !finish.empty && finish.missing.length === 0,
            selfComplete: isSelfComplete(sheet),
            percent: managerPercent(sheet),
          },
        ];
      });
    },
  };
}
