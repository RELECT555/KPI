// The form's draft and the live preview. The formula itself is NOT here: `scoreReview` of @kpi/scoring is the
// only place the bonus is computed (INV-4, FE-INV-6); this file turns text typed by a person into its input.
import { isAssessmentScore, scoreReview, type ScoredItem } from '@kpi/scoring';
import type { ManagerReview, ReviewItem, ReviewMetric, ScoresPatch } from '@/entities/manager-review';

/** A position the manager adds to a metric's container: unsaved until the scores are saved. The percent is copied from the weight picked. */
export interface PositionDraft {
  id: string;
  criterionId: string;
  title: string;
  projectId: string | null;
  weightId: string | null;
  weight: number | null;
}

/** Typed text per item (`''` = empty), the manager's comment and the manager's own positions: unsaved input, not a copy of server data. */
export interface Draft {
  scores: Record<string, string>;
  comment: string;
  /** The FULL set of the manager's positions; the employee's rows are not here and are never touched. */
  positions: PositionDraft[];
}

export type ParsedScore = { kind: 'empty' } | { kind: 'ok'; value: number } | { kind: 'invalid' };

const serverItems = (review: ManagerReview): ReviewItem[] => review.metrics.flatMap((m) => m.items);

export function draftOf(review: ManagerReview): Draft {
  const scores: Record<string, string> = {};
  for (const item of serverItems(review)) scores[item.id] = item.managerScore === null ? '' : String(item.managerScore);
  const positions = review.metrics.flatMap((m) =>
    m.items
      .filter((item) => item.kind === 'manual' && item.addedBy === 'manager')
      .map((item) => ({
        id: item.id,
        criterionId: item.criterionId,
        title: item.projectId === null ? item.title : '',
        projectId: item.projectId,
        weightId: item.weightId,
        weight: item.weight,
      })),
  );
  return { scores, comment: review.managerComment, positions };
}

/**
 * The metrics as the sheet shows them while the manager edits: the employee's rows and the fixed ones as the server
 * has them, the manager's positions as the draft has them (added, renamed, reweighed, removed). Every figure on the
 * screen is read from this, so the preview follows what is typed.
 */
export function metricsOf(review: ManagerReview, draft: Draft): ReviewMetric[] {
  return review.metrics.map((metric) => {
    const kept = metric.items.filter((item) => item.addedBy !== 'manager' || item.kind !== 'manual');
    const own = draft.positions
      .filter((p) => p.criterionId === metric.container?.criterionId)
      .map((p): ReviewItem => {
        const saved = metric.items.find((item) => item.id === p.id);
        return {
          id: p.id,
          criterionId: p.criterionId,
          criterionTitle: saved?.criterionTitle ?? metric.title,
          kind: 'manual',
          title: p.title.trim(),
          projectId: p.projectId,
          projectName: saved?.projectName ?? null,
          weightId: p.weightId,
          weight: p.weightId === null ? 0 : (p.weight ?? 0),
          addedBy: 'manager',
          selfScore: saved?.selfScore ?? null,
          managerScore: null,
        };
      });
    return { ...metric, items: [...kept, ...own] };
  });
}

export const itemsOf = (review: ManagerReview, draft: Draft): ReviewItem[] => metricsOf(review, draft).flatMap((m) => m.items);

/** A position is complete when it is named (a text, or a project of the list) and has a weight; only then it counts. */
export function isPositionComplete(position: PositionDraft, source: 'free' | 'projects'): boolean {
  const named = source === 'projects' ? position.projectId !== null : position.title.trim() !== '';
  return named && position.weightId !== null && position.weight !== null;
}

/** Some position of the manager is not complete yet: saving would be refused, so it is not offered. */
export function hasIncompletePosition(review: ManagerReview, draft: Draft): boolean {
  const sources = new Map(review.metrics.flatMap((m) => (m.container ? [[m.container.criterionId, m.container.source] as const] : [])));
  return draft.positions.some((p) => !isPositionComplete(p, sources.get(p.criterionId) ?? 'free'));
}

/** `0` is a filled score: only an empty field is «not scored» (INV-4). Comma is accepted as the decimal mark. */
export function parseScore(text: string): ParsedScore {
  const trimmed = text.trim();
  if (trimmed === '') return { kind: 'empty' };
  const value = Number(trimmed.replace(',', '.'));
  return isAssessmentScore(value) ? { kind: 'ok', value } : { kind: 'invalid' };
}

const scoreOf = (text: string | undefined): number | undefined => {
  const parsed = parseScore(text ?? '');
  return parsed.kind === 'ok' ? parsed.value : undefined;
};

/** The weights of the items taken together: the share of the bonus they can give at most («Потенц.»). */
export const potentialOf = (items: readonly ReviewItem[]): number => items.reduce((sum, item) => sum + item.weight, 0);

/** What a group of items (a metric) gives by the typed scores; `undefined` while none is scored. Preview only (FE-INV-6). */
export function contributionOf(items: readonly ReviewItem[], draft: Draft): number | undefined {
  return scoreReview(items.map((item) => ({ weight: item.weight, score: scoreOf(draft.scores[item.id]) })));
}

/** The same by the employee's own scores. */
export function selfContributionOf(items: readonly ReviewItem[]): number | undefined {
  return scoreReview(items.map((item) => ({ weight: item.weight, score: item.selfScore ?? undefined })));
}

/** Live «Расчёт премии» from the draft; `undefined` while nothing is scored. Preview only: the server is authoritative. */
export function previewPercent(review: ManagerReview, draft: Draft): number | undefined {
  const scored: ScoredItem[] = itemsOf(review, draft).map((item) => ({
    weight: item.weight,
    score: scoreOf(draft.scores[item.id]),
  }));
  return scoreReview(scored);
}

/** How many items have a valid score in the draft. */
export function filledCount(review: ManagerReview, draft: Draft): number {
  return itemsOf(review, draft).filter((item) => scoreOf(draft.scores[item.id]) !== undefined).length;
}

export function hasInvalid(review: ManagerReview, draft: Draft): boolean {
  return itemsOf(review, draft).some((item) => parseScore(draft.scores[item.id] ?? '').kind === 'invalid');
}

const positionKey = (p: PositionDraft): string => JSON.stringify([p.id, p.criterionId, p.title.trim(), p.projectId, p.weightId]);

export function isDirty(review: ManagerReview, draft: Draft): boolean {
  const base = draftOf(review);
  return (
    base.comment !== draft.comment ||
    base.positions.map(positionKey).join('|') !== draft.positions.map(positionKey).join('|') ||
    itemsOf(review, draft).some((item) => scoreOf(base.scores[item.id]) !== scoreOf(draft.scores[item.id]))
  );
}

export function toPatch(review: ManagerReview, draft: Draft): ScoresPatch {
  return {
    reviewId: review.id,
    version: review.version,
    managerComment: draft.comment,
    scores: itemsOf(review, draft).map((item) => {
      const score = scoreOf(draft.scores[item.id]);
      return { itemId: item.id, score: score === undefined ? null : score };
    }),
    positions: draft.positions.map((p) => ({
      id: p.id,
      criterionId: p.criterionId,
      title: p.projectId === null ? p.title.trim() : null,
      projectId: p.projectId,
      weightId: p.weightId,
    })),
  };
}
