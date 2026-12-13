import type { Tx } from '../../../platform/unit-of-work/index.js';
import { brand, type CriterionId, type DepartmentId, type JobTitleId, type MetricId, type PeriodId, type ProjectId, type ReviewId } from '../../../shared/ids/index.js';
import type { ReadJobTitles, ReadProjects, ReadWeights } from '../../directories/ports/index.js';
import type { ReadAssignedMetrics } from '../../metrics/ports/index.js';
import type { ReadPeriods } from '../../periods/ports/index.js';
import { buildSheet, checkForFinish, managerPercent, type ScoredRow } from '../domain/sheet.js';
import type { ReadReviewsForPublication, ReviewForPublicationDto } from '../ports/index.js';
import type { ReviewRepository } from './ports.js';
import { metricsOf, projectNames, weightsOf } from './read-model.js';

/** Port `ReadReviewsForPublication`: the sheet of every review of the quarter, as plain facts. */
export function makeReadReviewsForPublication(deps: {
  reviews: ReviewRepository;
  periods: ReadPeriods;
  metrics: ReadAssignedMetrics;
  projects: ReadProjects;
  jobTitles: ReadJobTitles;
  weights: ReadWeights;
}): ReadReviewsForPublication {
  return {
    async listForPeriodInTx(tx: Tx, departmentId: DepartmentId, periodId: PeriodId): Promise<ReviewForPublicationDto[]> {
      const period = await deps.periods.find(departmentId, periodId);
      if (!period) return [];
      const records = await deps.reviews.withTx(tx).listInPeriod(departmentId, periodId);
      const titles = new Map((await deps.periods.participants(departmentId, periodId)).map((p) => [p.employeeId, p.jobTitleId]));
      const all = await deps.metrics.listForDepartment(departmentId, periodId, tx);
      const names = await projectNames(deps.projects, departmentId, all, records.flatMap((r) => r.items));
      const { names: weightNames } = await weightsOf(deps.weights, departmentId);
      const titleNames = new Map<JobTitleId, string>();
      for (const jobTitleId of new Set(titles.values())) {
        titleNames.set(jobTitleId, (await deps.jobTitles.find(departmentId, jobTitleId))?.name ?? '');
      }
      return records.flatMap((record): ReviewForPublicationDto[] => {
        const jobTitleId = titles.get(record.header.employeeId);
        if (!jobTitleId) return [];
        const metrics = metricsOf(period, all, jobTitleId, record.metricIds);
        const sheet = buildSheet<ScoredRow>(record.header.id, metrics, record.items);
        const finish = checkForFinish(sheet);
        return [
          {
            reviewId: brand<ReviewId>(record.header.id),
            employeeId: record.header.employeeId,
            jobTitleId,
            jobTitleName: titleNames.get(jobTitleId) ?? '',
            status: record.header.status,
            version: record.header.version,
            selfComment: record.header.selfComment,
            managerComment: record.header.managerComment,
            hasAssignedMetrics: metrics.length > 0,
            items: sheet.flatMap(({ metric, criteria }) =>
              criteria.flatMap(({ criterion, items }) =>
                items.map((item) => {
                  const projectId = criterion.kind === 'fixed' ? criterion.projectId : (item.row?.projectId ?? null);
                  return {
                    itemId: item.id,
                    criterionId: brand<CriterionId>(criterion.id),
                    metricId: brand<MetricId>(metric.id),
                    criterionTitle: criterion.title,
                    kind: criterion.kind,
                    title: item.row?.title ?? null,
                    projectId: item.row?.projectId ? brand<ProjectId>(item.row.projectId) : null,
                    projectName: projectId === null ? null : (names.get(projectId) ?? null),
                    weightName: item.row?.weightId ? (weightNames.get(item.row.weightId) ?? null) : null,
                    weight: item.weight,
                    counted: item.counted,
                    selfScore: item.row?.selfScore ?? null,
                    managerScore: item.row?.managerScore ?? null,
                  };
                }),
              ),
            ),
            scoresComplete: !finish.empty && finish.missing.length === 0,
            percent: managerPercent(sheet),
          },
        ];
      });
    },
  };
}
