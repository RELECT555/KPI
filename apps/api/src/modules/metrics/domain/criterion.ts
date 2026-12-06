import type { MetricWeights } from '@kpi/scoring';
import type { CriterionId, MetricId, ProjectId } from '../../../shared/ids/index.js';
import { err, ok, type Result } from '../../../shared/result/index.js';
import { InvalidFieldError } from './errors.js';
import { validateDescription, validateTitle } from './metric.js';

// Two kinds of criterion (business logic §4.2, Q-K1). Impossible states are not
// expressible: a `fixed` one has a weight and no source, a `manual` one has a
// source and the copy of the S/M/L scale and no weight.

export type CriterionKind = 'fixed' | 'manual';
export type CriterionSource = 'free' | 'projects';

export interface FixedFields {
  readonly kind: 'fixed';
  readonly title: string;
  readonly description: string;
  /** Percent, 1–100, at most three decimals. */
  readonly weight: number;
  /** Reference only: where the criterion comes from. */
  readonly projectId: ProjectId | null;
}

export interface ManualFields {
  readonly kind: 'manual';
  readonly title: string;
  readonly description: string;
  readonly source: CriterionSource;
  /** Copy of the department scale at the moment of creation: a later change of the scale does not touch it (§4.3). */
  readonly weights: MetricWeights;
}

export type CriterionFields = FixedFields | ManualFields;

export type Criterion = CriterionFields & {
  readonly id: CriterionId;
  readonly metricId: MetricId;
  readonly position: number;
  readonly version: number;
};

export const WEIGHT_MIN = 1;
export const WEIGHT_MAX = 100;

/** 1–100 with at most three decimals (`numeric(6,3)`). */
export function validateWeight(weight: number): Result<number, InvalidFieldError> {
  if (!Number.isFinite(weight) || weight < WEIGHT_MIN || weight > WEIGHT_MAX) return err(new InvalidFieldError('weight', 'range'));
  const thousandths = weight * 1000;
  if (Math.abs(thousandths - Math.round(thousandths)) > 1e-6) return err(new InvalidFieldError('weight', 'precision'));
  return ok(weight);
}

export type NewCriterionInput =
  | { kind: 'fixed'; title: string; description: string; weight: number; projectId: ProjectId | null }
  // `weights`: the department scale as it is now, read by the use-case.
  | { kind: 'manual'; title: string; description: string; source: CriterionSource; weights: MetricWeights };

/** What the manager typed → fields to store. */
export function buildCriterion(input: NewCriterionInput): Result<CriterionFields, InvalidFieldError> {
  const title = validateTitle(input.title);
  if (!title.ok) return title;
  const description = validateDescription(input.description);
  if (!description.ok) return description;
  if (input.kind === 'manual') {
    return ok({ kind: 'manual', title: title.value, description: description.value, source: input.source, weights: input.weights });
  }
  const weight = validateWeight(input.weight);
  if (!weight.ok) return weight;
  return ok({ kind: 'fixed', title: title.value, description: description.value, weight: weight.value, projectId: input.projectId });
}

export interface CriterionPatch {
  title?: string;
  description?: string;
  kind?: CriterionKind;
  weight?: number;
  projectId?: ProjectId | null;
  source?: CriterionSource;
}

export interface PatchedCriterion {
  fields: CriterionFields;
  /** Nothing differs: the write (and its audit row) is skipped. */
  changed: boolean;
  /**
   * The answers to this criterion no longer fit: a change of kind, or of the
   * source of a manual one (free text ↔ projects). A weight, a title or the
   * project binding never reset anything (04-contracts, `criteriaUpdate`).
   */
  invalidatesAnswers: boolean;
}

const forbid = (field: string, kind: CriterionKind) => err(new InvalidFieldError(field, `not_for_${kind}`));

/**
 * `before` + a patch → the criterion as it would be. A kind change is a new
 * criterion in the old row: it needs the fields of its kind and gets the scale
 * copy when it becomes manual (`scale`, which the use-case reads only then).
 */
export function patchCriterion(
  before: CriterionFields,
  patch: CriterionPatch,
  scale: MetricWeights | null,
): Result<PatchedCriterion, InvalidFieldError> {
  const title = patch.title === undefined ? ok(before.title) : validateTitle(patch.title);
  if (!title.ok) return title;
  const description = patch.description === undefined ? ok(before.description) : validateDescription(patch.description);
  if (!description.ok) return description;

  const kind = patch.kind ?? before.kind;
  let fields: CriterionFields;
  if (kind === 'manual') {
    if (patch.weight !== undefined) return forbid('weight', 'manual');
    if (patch.projectId !== undefined) return forbid('projectId', 'manual');
    if (before.kind === 'manual') {
      fields = { ...before, title: title.value, description: description.value, source: patch.source ?? before.source };
    } else {
      if (patch.source === undefined) return err(new InvalidFieldError('source', 'required'));
      if (scale === null) return err(new InvalidFieldError('source', 'scale_unavailable'));
      fields = { kind: 'manual', title: title.value, description: description.value, source: patch.source, weights: scale };
    }
  } else {
    if (patch.source !== undefined) return forbid('source', 'fixed');
    const weightInput = patch.weight ?? (before.kind === 'fixed' ? before.weight : undefined);
    if (weightInput === undefined) return err(new InvalidFieldError('weight', 'required'));
    const weight = validateWeight(weightInput);
    if (!weight.ok) return weight;
    const projectId = patch.projectId !== undefined ? patch.projectId : before.kind === 'fixed' ? before.projectId : null;
    fields = { kind: 'fixed', title: title.value, description: description.value, weight: weight.value, projectId };
  }

  const kindChanged = fields.kind !== before.kind;
  const sourceChanged = fields.kind === 'manual' && before.kind === 'manual' && fields.source !== before.source;
  return ok({
    fields,
    changed: Object.keys(diffCriterion(before, fields)).length > 0,
    invalidatesAnswers: kindChanged || sourceChanged,
  });
}

/** `{ field: [before, after] }` for the audit row; only what differs. */
export function diffCriterion(before: CriterionFields | null, after: CriterionFields | null): Record<string, [unknown, unknown]> {
  const flat = (f: CriterionFields | null): Record<string, unknown> =>
    f === null
      ? {}
      : f.kind === 'fixed'
        ? { kind: f.kind, title: f.title, description: f.description, weight: f.weight, projectId: f.projectId }
        : { kind: f.kind, title: f.title, description: f.description, source: f.source, weights: f.weights };
  const a = flat(before);
  const b = flat(after);
  const delta: Record<string, [unknown, unknown]> = {};
  for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const x = a[key] ?? null;
    const y = b[key] ?? null;
    if (JSON.stringify(x) !== JSON.stringify(y)) delta[key] = [x, y];
  }
  return delta;
}
