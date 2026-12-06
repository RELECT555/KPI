// DEFERRED: заменить типами из сгенерированного клиента (npm run codegen-api), когда api отдаст эти операции.
//
// Оценка глазами СОТРУДНИКА (`reviewsMine`, docs/backend/04-contracts.md «reviews»). Баллов руководителя,
// его комментария и процента премии здесь нет вообще: сервер не кладёт их в ответ до публикации (INV-3).
// Поэтому в типе их нет, а экран рисует «после публикации» по самому факту отсутствия поля, а не прячет
// присутствующее. Итог опубликованного квартала сотрудник читает из `entities/result`.

export type ReviewStatus = 'draft' | 'submitted' | 'reviewed';
export type ItemSize = 'S' | 'M' | 'L';
export type ManualSource = 'free' | 'projects';

/** Веса позиции ручного критерия по размеру: копия шкалы на момент создания критерия. */
export interface SizeWeights {
  s: number;
  m: number;
  l: number;
}

/** Позиция ответа: одна на заданный критерий; на ручной критерий — сколько внёс сотрудник. */
export interface ReviewItem {
  /** Постоянный UUID: у ручной позиции его выдаёт клиент и он переживает сохранения. */
  id: string;
  /** Название работы (`source: 'free'`). */
  title: string | null;
  /** Проект из справочника (`source: 'projects'`). */
  projectId: string | null;
  size: ItemSize | null;
  /** 0–100; `null` — не заполнено. Ноль — заполненный балл (INV-4). */
  selfScore: number | null;
}

interface CriterionBase {
  id: string;
  title: string;
  description: string;
}

/** Заданный руководителем: вес и позиция фиксированы, сотрудник ставит только балл. */
export interface FixedCriterion extends CriterionBase {
  kind: 'fixed';
  /** Вес, % (1–100). */
  weight: number;
  projectName: string | null;
  item: ReviewItem;
}

/** Ручное заполнение: сотрудник сам добавляет позиции; вес берётся из шкалы по размеру. */
export interface ManualCriterion extends CriterionBase {
  kind: 'manual';
  source: ManualSource;
  weights: SizeWeights;
  items: ReviewItem[];
}

export type ReviewCriterion = FixedCriterion | ManualCriterion;

export interface ReviewMetric {
  id: string;
  title: string;
  description: string;
  criteria: ReviewCriterion[];
}

export interface OwnReview {
  id: string;
  periodId: string;
  status: ReviewStatus;
  /** Опубликован ли квартал: форма блокируется по этому флагу из ответа (FE-INV-8). */
  periodStatus: 'active' | 'published';
  version: number;
  /** Причина возврата на доработку; `null`, если не возвращали или самооценку уже отправили заново. */
  returnReason: string | null;
  selfComment: string;
  metrics: ReviewMetric[];
}

/** Строка тела `reviewsSelfSave`: полная замена позиций; неполный черновик допустим. */
export interface SelfItemInput {
  id: string;
  criterionId: string;
  title: string | null;
  projectId: string | null;
  size: ItemSize | null;
  selfScore: number | null;
}

export interface SelfSaveInput {
  selfComment: string;
  items: SelfItemInput[];
}
