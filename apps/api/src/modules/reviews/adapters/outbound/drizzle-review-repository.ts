import { and, asc, count, eq, inArray, isNotNull, ne, or, sql } from 'drizzle-orm';
import { departmentFilter } from '../../../../platform/db/access-scope.js';
import { db, type Database } from '../../../../platform/db/index.js';
import type { ResetImpact } from '../../../../platform/extensions/index.js';
import type { Tx } from '../../../../platform/unit-of-work/index.js';
import { brand, type DepartmentId, type PeriodId, type ReviewId, type UserId } from '../../../../shared/ids/index.js';
import type {
  EmployeeReviewRecord,
  ManagerReviewRecord,
  ResetTarget,
  ReviewHeader,
  ReviewPatch,
  ReviewRepository,
  ReviewWrite,
} from '../../application/ports.js';
import type { ItemWrite } from '../../domain/self-save.js';
import type { AnswerRow, ScoredRow } from '../../domain/sheet.js';
import { reviewItems, reviewMetrics, reviews } from './tables.js';

const ZERO: ResetImpact = { employees: 0, reviews: 0, items: 0 };

// `numeric` comes back as a string and goes in as one (02-data-model §1).
const toNumber = (v: string | null): number | null => (v === null ? null : Number(v));
const toNumeric = (v: number | null): string | null => (v === null ? null : String(v));

type ReviewRow = typeof reviews.$inferSelect;

const toHeader = (r: ReviewRow): ReviewHeader => ({
  id: brand<ReviewId>(r.id),
  periodId: brand<PeriodId>(r.periodId),
  employeeId: brand<UserId>(r.employeeId),
  departmentId: brand<DepartmentId>(r.departmentId),
  status: r.status,
  selfComment: r.selfComment,
  managerComment: r.managerComment,
  returnComment: r.returnComment,
  submittedAt: r.submittedAt,
  reviewedAt: r.reviewedAt,
  version: r.version,
});

// The columns an EMPLOYEE may read (INV-3): `manager_comment` and `manager_score`
// are simply not selected, so nothing downstream can leak them.
const employeeColumns = {
  id: reviews.id,
  periodId: reviews.periodId,
  employeeId: reviews.employeeId,
  departmentId: reviews.departmentId,
  status: reviews.status,
  selfComment: reviews.selfComment,
  returnComment: reviews.returnComment,
  submittedAt: reviews.submittedAt,
  reviewedAt: reviews.reviewedAt,
  version: reviews.version,
};

const answerColumns = {
  reviewId: reviewItems.reviewId,
  id: reviewItems.id,
  criterionId: reviewItems.criterionId,
  position: reviewItems.position,
  title: reviewItems.title,
  projectId: reviewItems.projectId,
  weightId: reviewItems.weightId,
  weight: reviewItems.weight,
  addedBy: reviewItems.addedBy,
  selfScore: reviewItems.selfScore,
};

type AnswerSelect = {
  reviewId: string;
  id: string;
  criterionId: string;
  position: number;
  title: string | null;
  projectId: string | null;
  weightId: string | null;
  weight: string | null;
  addedBy: 'employee' | 'manager';
  selfScore: string | null;
};

const toAnswer = (r: AnswerSelect): AnswerRow => ({
  id: r.id,
  criterionId: r.criterionId,
  position: r.position,
  title: r.title,
  projectId: r.projectId,
  weightId: r.weightId,
  weight: toNumber(r.weight),
  addedBy: r.addedBy,
  selfScore: toNumber(r.selfScore),
});

export class DrizzleReviewRepository implements ReviewRepository {
  constructor(private readonly exec: Database | Tx = db) {}

  withTx(tx: Tx): ReviewRepository {
    return new DrizzleReviewRepository(tx);
  }

  // --- employee reads ---------------------------------------------------------------

  async findForEmployee(
    departmentId: DepartmentId,
    employeeId: UserId,
    key: { id: ReviewId } | { periodId: PeriodId },
  ): Promise<EmployeeReviewRecord | null> {
    const [row] = await this.exec
      .select(employeeColumns)
      .from(reviews)
      .where(
        and(
          departmentFilter(reviews.departmentId, { departmentId }),
          eq(reviews.employeeId, employeeId), // an employee reads only their own row
          'id' in key ? eq(reviews.id, key.id) : eq(reviews.periodId, key.periodId),
        ),
      )
      .limit(1);
    if (!row) return null;
    const items = await this.exec
      .select(answerColumns)
      .from(reviewItems)
      .innerJoin(reviews, eq(reviews.id, reviewItems.reviewId))
      .where(
        and(
          eq(reviews.id, row.id),
          departmentFilter(reviews.departmentId, { departmentId }),
          eq(reviews.employeeId, employeeId),
        ),
      )
      .orderBy(asc(reviewItems.position), asc(reviewItems.id));
    return {
      header: {
        id: brand<ReviewId>(row.id),
        periodId: brand<PeriodId>(row.periodId),
        employeeId: brand<UserId>(row.employeeId),
        departmentId: brand<DepartmentId>(row.departmentId),
        status: row.status,
        selfComment: row.selfComment,
        returnComment: row.returnComment,
        submittedAt: row.submittedAt,
        reviewedAt: row.reviewedAt,
        version: row.version,
      },
      items: items.map(toAnswer),
      metricIds: (await this.metricIdsOf([row.id])).get(row.id) ?? [],
    };
  }

  // --- manager reads ------------------------------------------------------------------

  private async scoredItems(departmentId: DepartmentId, where: ReturnType<typeof and>): Promise<Map<string, ScoredRow[]>> {
    const rows = await this.exec
      .select({ ...answerColumns, managerScore: reviewItems.managerScore })
      .from(reviewItems)
      .innerJoin(reviews, eq(reviews.id, reviewItems.reviewId))
      .where(and(departmentFilter(reviews.departmentId, { departmentId }), where))
      .orderBy(asc(reviewItems.position), asc(reviewItems.id));
    const byReview = new Map<string, ScoredRow[]>();
    for (const r of rows) {
      const list = byReview.get(r.reviewId) ?? [];
      list.push({ ...toAnswer(r), managerScore: toNumber(r.managerScore) });
      byReview.set(r.reviewId, list);
    }
    return byReview;
  }

  private async metricIdsOf(reviewIds: readonly string[]): Promise<Map<string, string[]>> {
    const byReview = new Map<string, string[]>();
    if (reviewIds.length === 0) return byReview;
    const rows = await this.exec
      .select({ reviewId: reviewMetrics.reviewId, metricId: reviewMetrics.metricId })
      .from(reviewMetrics)
      .where(inArray(reviewMetrics.reviewId, [...reviewIds]))
      .orderBy(asc(reviewMetrics.metricId));
    for (const r of rows) byReview.set(r.reviewId, [...(byReview.get(r.reviewId) ?? []), r.metricId]);
    return byReview;
  }

  async findInDepartment(departmentId: DepartmentId, id: ReviewId): Promise<ManagerReviewRecord | null> {
    const [row] = await this.exec
      .select()
      .from(reviews)
      .where(and(eq(reviews.id, id), departmentFilter(reviews.departmentId, { departmentId })))
      .limit(1);
    if (!row) return null;
    const items = await this.scoredItems(departmentId, eq(reviews.id, id));
    return { header: toHeader(row), items: items.get(row.id) ?? [], metricIds: (await this.metricIdsOf([row.id])).get(row.id) ?? [] };
  }

  async listInPeriod(departmentId: DepartmentId, periodId: PeriodId): Promise<ManagerReviewRecord[]> {
    const rows = await this.exec
      .select()
      .from(reviews)
      .where(and(eq(reviews.periodId, periodId), departmentFilter(reviews.departmentId, { departmentId })))
      .orderBy(asc(reviews.id));
    if (rows.length === 0) return [];
    const items = await this.scoredItems(departmentId, eq(reviews.periodId, periodId));
    const metricIds = await this.metricIdsOf(rows.map((r) => r.id));
    return rows.map((row) => ({ header: toHeader(row), items: items.get(row.id) ?? [], metricIds: metricIds.get(row.id) ?? [] }));
  }

  // --- writes -----------------------------------------------------------------------------

  async findPeriodOf(departmentId: DepartmentId, id: ReviewId, owner?: UserId): Promise<PeriodId | null> {
    const [row] = await this.exec
      .select({ periodId: reviews.periodId })
      .from(reviews)
      .where(and(eq(reviews.id, id), departmentFilter(reviews.departmentId, { departmentId }), owner ? eq(reviews.employeeId, owner) : undefined))
      .limit(1);
    return row ? brand<PeriodId>(row.periodId) : null;
  }

  async lockInDepartment(departmentId: DepartmentId, id: ReviewId, owner?: UserId): Promise<ManagerReviewRecord | null> {
    const [row] = await this.exec
      .select()
      .from(reviews)
      .where(and(eq(reviews.id, id), departmentFilter(reviews.departmentId, { departmentId }), owner ? eq(reviews.employeeId, owner) : undefined))
      .limit(1)
      .for('update');
    if (!row) return null;
    const items = await this.scoredItems(departmentId, eq(reviews.id, id));
    return { header: toHeader(row), items: items.get(row.id) ?? [], metricIds: (await this.metricIdsOf([row.id])).get(row.id) ?? [] };
  }

  async update(id: ReviewId, patch: ReviewPatch, version: number, now: Date): Promise<ReviewWrite> {
    const [row] = await this.exec
      .update(reviews)
      .set({
        ...(patch.status === undefined ? {} : { status: patch.status }),
        ...(patch.selfComment === undefined ? {} : { selfComment: patch.selfComment }),
        ...(patch.managerComment === undefined ? {} : { managerComment: patch.managerComment }),
        ...(patch.returnComment === undefined ? {} : { returnComment: patch.returnComment }),
        ...(patch.submittedAt === undefined ? {} : { submittedAt: patch.submittedAt }),
        ...(patch.reviewedAt === undefined ? {} : { reviewedAt: patch.reviewedAt }),
        version: sql`${reviews.version} + 1`,
        updatedAt: now,
      })
      .where(and(eq(reviews.id, id), eq(reviews.version, version)))
      .returning({ version: reviews.version });
    if (row) return { kind: 'written', version: row.version };
    const [current] = await this.exec.select({ version: reviews.version }).from(reviews).where(eq(reviews.id, id)).limit(1);
    return current ? { kind: 'stale', currentVersion: current.version } : { kind: 'missing' };
  }

  async applyItems(
    reviewId: ReviewId,
    upserts: readonly ItemWrite[],
    deleteIds: readonly string[],
    now: Date,
  ): Promise<{ rejected: string[] }> {
    if (deleteIds.length > 0) {
      await this.exec.delete(reviewItems).where(and(eq(reviewItems.reviewId, reviewId), inArray(reviewItems.id, [...deleteIds])));
    }
    if (upserts.length === 0) return { rejected: [] };
    const stored = await this.exec
      .insert(reviewItems)
      .values(
        upserts.map((u) => ({
          id: u.id,
          reviewId,
          criterionId: u.criterionId,
          criterionKind: u.kind,
          position: u.position,
          title: u.title,
          projectId: u.projectId,
          weightId: u.weightId,
          weight: toNumeric(u.weight),
          addedBy: u.addedBy,
          selfScore: toNumeric(u.selfScore),
          managerScore: toNumeric(u.managerScore),
          createdAt: now,
          updatedAt: now,
        })),
      )
      .onConflictDoUpdate({
        target: reviewItems.id,
        set: {
          position: sql`excluded.position`,
          title: sql`excluded.title`,
          projectId: sql`excluded.project_id`,
          weightId: sql`excluded.weight_id`,
          weight: sql`excluded.weight`,
          addedBy: sql`excluded.added_by`,
          selfScore: sql`excluded.self_score`,
          managerScore: sql`excluded.manager_score`,
          updatedAt: sql`excluded.updated_at`,
        },
        // A row of another review (or another criterion) with the same id is left untouched: the id is not ours.
        setWhere: sql`${reviewItems.reviewId} = excluded.review_id and ${reviewItems.criterionId} = excluded.criterion_id and ${reviewItems.criterionKind} = excluded.criterion_kind`,
      })
      .returning({ id: reviewItems.id });
    const done = new Set(stored.map((s) => s.id));
    return { rejected: upserts.filter((u) => !done.has(u.id)).map((u) => u.id) };
  }

  async clearManagerScores(reviewId: ReviewId, now: Date): Promise<number> {
    const cleared = await this.exec
      .update(reviewItems)
      .set({ managerScore: null, updatedAt: now })
      .where(and(eq(reviewItems.reviewId, reviewId), isNotNull(reviewItems.managerScore)))
      .returning({ id: reviewItems.id });
    return cleared.length;
  }

  async insertEmpty(input: {
    periodId: PeriodId;
    departmentId: DepartmentId;
    reviews: readonly { id: ReviewId; employeeId: UserId }[];
    now: Date;
  }): Promise<void> {
    if (input.reviews.length === 0) return;
    await this.exec
      .insert(reviews)
      .values(
        input.reviews.map((r) => ({
          id: r.id,
          periodId: input.periodId,
          employeeId: r.employeeId,
          departmentId: input.departmentId,
          createdAt: input.now,
          updatedAt: input.now,
        })),
      )
      .onConflictDoNothing({ target: [reviews.periodId, reviews.employeeId] });
  }

  // --- the metrics chosen per employee --------------------------------------------------

  async setMetrics(reviewId: ReviewId, metricIds: readonly string[]): Promise<void> {
    await this.exec.delete(reviewMetrics).where(eq(reviewMetrics.reviewId, reviewId));
    if (metricIds.length === 0) return;
    await this.exec.insert(reviewMetrics).values(metricIds.map((metricId) => ({ reviewId, metricId })));
  }

  async addMetrics(periodId: PeriodId, assignments: readonly { employeeId: UserId; metricIds: readonly string[] }[]): Promise<void> {
    const wanted = assignments.filter((a) => a.metricIds.length > 0);
    if (wanted.length === 0) return;
    const rows = await this.exec
      .select({ id: reviews.id, employeeId: reviews.employeeId })
      .from(reviews)
      .where(and(eq(reviews.periodId, periodId), inArray(reviews.employeeId, wanted.map((a) => a.employeeId))));
    const reviewOf = new Map(rows.map((r) => [r.employeeId, r.id]));
    const values = wanted.flatMap((a) => {
      const reviewId = reviewOf.get(a.employeeId);
      return reviewId ? a.metricIds.map((metricId) => ({ reviewId, metricId })) : [];
    });
    if (values.length > 0) await this.exec.insert(reviewMetrics).values(values).onConflictDoNothing();
  }

  async holdersOf(departmentId: DepartmentId, periodId: PeriodId, metricIds: readonly string[]): Promise<{ employeeId: UserId; metricId: string }[]> {
    if (metricIds.length === 0) return [];
    const rows = await this.exec
      .select({ employeeId: reviews.employeeId, metricId: reviewMetrics.metricId })
      .from(reviewMetrics)
      .innerJoin(reviews, eq(reviews.id, reviewMetrics.reviewId))
      .where(and(departmentFilter(reviews.departmentId, { departmentId }), eq(reviews.periodId, periodId), inArray(reviewMetrics.metricId, [...metricIds])))
      .orderBy(asc(reviews.employeeId));
    return rows.map((r) => ({ employeeId: brand<UserId>(r.employeeId), metricId: r.metricId }));
  }

  async dropMetrics(periodId: PeriodId, metricIds: readonly string[]): Promise<void> {
    if (metricIds.length === 0) return;
    const inPeriod = this.exec.select({ id: reviews.id }).from(reviews).where(eq(reviews.periodId, periodId));
    await this.exec.delete(reviewMetrics).where(and(inArray(reviewMetrics.reviewId, inPeriod), inArray(reviewMetrics.metricId, [...metricIds])));
  }

  // --- INV-8: resets ----------------------------------------------------------------------

  /** Reviews of the target employees that hold a row of the criteria, or have moved past `draft`. */
  private async affectedByMetric(target: ResetTarget, lock: boolean): Promise<string[]> {
    const query = this.exec
      .select({ id: reviews.id })
      .from(reviews)
      .where(
        and(
          departmentFilter(reviews.departmentId, { departmentId: target.departmentId }),
          eq(reviews.periodId, target.periodId),
          inArray(reviews.employeeId, [...target.employeeIds]),
          or(
            ne(reviews.status, 'draft'),
            sql`exists (select 1 from ${reviewItems} where ${reviewItems.reviewId} = ${reviews.id} and ${inArray(reviewItems.criterionId, [...target.criterionIds])})`,
          ),
        ),
      )
      .orderBy(asc(reviews.id));
    // Locked in id order, so that two resets (and an employee's save) take turns without a deadlock.
    return (await (lock ? query.for('update') : query)).map((r) => r.id);
  }

  async previewAnswerReset(target: ResetTarget): Promise<ResetImpact> {
    const ids = await this.affectedByMetric(target, false);
    if (ids.length === 0) return ZERO;
    const [rows] = await this.exec
      .select({ n: count() })
      .from(reviewItems)
      .where(and(inArray(reviewItems.reviewId, ids), inArray(reviewItems.criterionId, [...target.criterionIds])));
    return { employees: ids.length, reviews: ids.length, items: rows?.n ?? 0 };
  }

  async applyAnswerReset(target: ResetTarget, now: Date): Promise<ResetImpact> {
    const ids = await this.affectedByMetric(target, true);
    if (ids.length === 0) return ZERO;
    const dropped = await this.exec
      .delete(reviewItems)
      .where(and(inArray(reviewItems.reviewId, ids), inArray(reviewItems.criterionId, [...target.criterionIds])))
      .returning({ id: reviewItems.id });
    await this.sendBackToDraft(ids, now);
    return { employees: ids.length, reviews: ids.length, items: dropped.length };
  }

  private async affectedByScores(departmentId: DepartmentId, periodId: PeriodId, employeeId: UserId, lock: boolean): Promise<string[]> {
    const query = this.exec
      .select({ id: reviews.id })
      .from(reviews)
      .where(
        and(
          departmentFilter(reviews.departmentId, { departmentId }),
          eq(reviews.periodId, periodId),
          eq(reviews.employeeId, employeeId),
          or(
            ne(reviews.status, 'draft'),
            sql`exists (select 1 from ${reviewItems} where ${reviewItems.reviewId} = ${reviews.id} and ${isNotNull(reviewItems.managerScore)})`,
          ),
        ),
      )
      .orderBy(asc(reviews.id));
    return (await (lock ? query.for('update') : query)).map((r) => r.id);
  }

  async previewScoreReset(departmentId: DepartmentId, periodId: PeriodId, employeeId: UserId): Promise<ResetImpact> {
    const ids = await this.affectedByScores(departmentId, periodId, employeeId, false);
    if (ids.length === 0) return ZERO;
    const [rows] = await this.exec
      .select({ n: count() })
      .from(reviewItems)
      .where(and(inArray(reviewItems.reviewId, ids), isNotNull(reviewItems.managerScore)));
    return { employees: 1, reviews: ids.length, items: rows?.n ?? 0 };
  }

  async applyScoreReset(departmentId: DepartmentId, periodId: PeriodId, employeeId: UserId, now: Date): Promise<ResetImpact> {
    const ids = await this.affectedByScores(departmentId, periodId, employeeId, true);
    if (ids.length === 0) return ZERO;
    const cleared = await this.exec
      .update(reviewItems)
      .set({ managerScore: null, updatedAt: now })
      .where(and(inArray(reviewItems.reviewId, ids), isNotNull(reviewItems.managerScore)))
      .returning({ id: reviewItems.id });
    await this.sendBackToDraft(ids, now);
    return { employees: 1, reviews: ids.length, items: cleared.length };
  }

  /** Status back to `draft`; comments stay. The version moves, so an open form of the manager or the employee is refused. */
  private async sendBackToDraft(ids: readonly string[], now: Date): Promise<void> {
    await this.exec
      .update(reviews)
      .set({ status: 'draft', submittedAt: null, reviewedAt: null, version: sql`${reviews.version} + 1`, updatedAt: now })
      .where(inArray(reviews.id, [...ids]));
  }
}
