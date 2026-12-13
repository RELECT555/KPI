// Черновик самооценки: несохранённый ввод формы (FE-INV-1: это не копия серверного значения).
// Баллы хранятся строками: пустая строка — «не заполнено», «0» — заполненный балл (INV-4); проверять
// надо `=== undefined` у разобранного числа, а не «ложность».
import { isAssessmentScore, scoreReview, type ScoredItem } from '@kpi/scoring';
import type {
  ItemAuthor,
  ManualCriterion,
  OwnReview,
  ReviewCriterion,
  ReviewItem,
  SelfSaveInput,
} from '@/entities/review';

export interface DraftItem {
  id: string;
  criterionId: string;
  title: string;
  projectId: string | null;
  /** Вес из справочника; процент `weight` позиция копирует при выборе (у сохранённой — тот, что сохранён). */
  weightId: string | null;
  weight: number | null;
  /** Позиция руководителя сотрудник не правит: только ставит ей балл. */
  addedBy: ItemAuthor;
  /** Текст поля: `''` — пусто, `'0'` — ноль. */
  score: string;
}

export interface SelfDraft {
  comment: string;
  items: DraftItem[];
}

const fromItem = (criterionId: string, item: ReviewItem): DraftItem => ({
  id: item.id,
  criterionId,
  title: item.title ?? '',
  projectId: item.projectId,
  weightId: item.weightId,
  weight: item.weight,
  addedBy: item.addedBy,
  score: item.selfScore === null ? '' : String(item.selfScore),
});

export function draftFromReview(review: OwnReview): SelfDraft {
  const items: DraftItem[] = [];
  for (const metric of review.metrics) {
    for (const criterion of metric.criteria) {
      if (criterion.kind === 'fixed') items.push(fromItem(criterion.id, criterion.item));
      else for (const item of criterion.items) items.push(fromItem(criterion.id, item));
    }
  }
  return { comment: review.selfComment, items };
}

/** Балл из текста: `undefined` — пусто, `null` — не число или вне 0–100, иначе число. */
export function parseScore(text: string): number | null | undefined {
  const trimmed = text.trim();
  if (trimmed === '') return undefined;
  const value = Number(trimmed.replace(',', '.'));
  return isAssessmentScore(value) ? value : null;
}

/** Текст поля вне диапазона 0–100 или не число. */
export const hasInvalidScore = (draft: SelfDraft): boolean => draft.items.some((i) => parseScore(i.score) === null);

/** Тело `reviewsSelfSave`: пустые строки — `null`, текст обрезан по краям. */
export function inputFromDraft(draft: SelfDraft): SelfSaveInput {
  return {
    selfComment: draft.comment,
    items: draft.items.map((i) => {
      const score = parseScore(i.score);
      return {
        id: i.id,
        criterionId: i.criterionId,
        title: i.title.trim() === '' ? null : i.title.trim(),
        projectId: i.projectId,
        weightId: i.weightId,
        selfScore: typeof score === 'number' ? score : null,
      };
    }),
  };
}

/** Есть ли несохранённый ввод относительно того, что вернул сервер. */
export function isDirty(draft: SelfDraft, review: OwnReview): boolean {
  return JSON.stringify(inputFromDraft(draft)) !== JSON.stringify(inputFromDraft(draftFromReview(review)));
}

export function newManualItem(criterionId: string): DraftItem {
  return { id: crypto.randomUUID(), criterionId, title: '', projectId: null, weightId: null, weight: null, addedBy: 'employee', score: '' };
}

/** Позиция ручного критерия считается, только если названа (текст или проект) и у неё есть вес. */
export function isNamedAndWeighed(criterion: ManualCriterion, item: DraftItem): boolean {
  const named = criterion.source === 'projects' ? item.projectId !== null : item.title.trim() !== '';
  return named && item.weightId !== null && item.weight !== null;
}

/** Вес позиции для предпросмотра: заданный критерий — его вес, ручной — скопированный процент, неполная позиция — 0. */
export function itemWeight(criterion: ReviewCriterion, item: DraftItem): number {
  if (criterion.kind === 'fixed') return criterion.weight;
  return isNamedAndWeighed(criterion, item) ? (item.weight ?? 0) : 0;
}

function criteriaOf(review: OwnReview): ReviewCriterion[] {
  return review.metrics.flatMap((m) => m.criteria);
}

/**
 * Предпросмотр «Итог по вашей самооценке» (FE-INV-6): формула — только `@kpi/scoring`. Это самооценка, а
 * не премия: баллов руководителя у сотрудника нет. `undefined` — не по чему считать.
 */
export function previewSelfScore(review: OwnReview, draft: SelfDraft): number | undefined {
  const byId = new Map(criteriaOf(review).map((c) => [c.id, c]));
  const scored: ScoredItem[] = [];
  for (const item of draft.items) {
    const criterion = byId.get(item.criterionId);
    if (!criterion) continue;
    const score = parseScore(item.score);
    scored.push({ weight: itemWeight(criterion, item), score: typeof score === 'number' ? score : undefined });
  }
  return scoreReview(scored);
}

/**
 * Сколько ещё осталось заполнить до отправки: у заданного критерия — балл; у ручного — каждая добавленная
 * позиция названа, с весом и баллом (ни одной позиции — не помеха: самооценка необязательна). Сервер перепроверяет
 * (`review.self_incomplete`).
 */
export function countMissing(review: OwnReview, draft: SelfDraft): number {
  let missing = 0;
  for (const criterion of criteriaOf(review)) {
    const items = draft.items.filter((i) => i.criterionId === criterion.id);
    if (criterion.kind === 'fixed') {
      if (items.every((i) => parseScore(i.score) === undefined)) missing += 1;
    } else {
      for (const item of items) {
        if (!isNamedAndWeighed(criterion, item) || typeof parseScore(item.score) !== 'number') missing += 1;
      }
    }
  }
  return missing;
}
