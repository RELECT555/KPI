// Branded ids. A `UserId` and a `MetricId` are both uuid strings at runtime,
// but the compiler refuses to substitute one for the other. No raw `string` id
// crosses a boundary.
//
// `brand<T>(value)` is the ONLY sanctioned cast, and it belongs at the edges:
// route handlers after Zod has checked the shape, and repository row mappers.
// One type per entity of docs/backend/02-data-model.md, added with its table.
declare const __brand: unique symbol;
type Brand<T, B> = T & { readonly [__brand]: B };

export type DepartmentId = Brand<string, 'DepartmentId'>;
export type UserId = Brand<string, 'UserId'>;
export type JobTitleId = Brand<string, 'JobTitleId'>;
export type ProjectId = Brand<string, 'ProjectId'>;
export type WeightId = Brand<string, 'WeightId'>;
export type PeriodId = Brand<string, 'PeriodId'>;
export type MetricId = Brand<string, 'MetricId'>;
export type CriterionId = Brand<string, 'CriterionId'>;
export type ReviewId = Brand<string, 'ReviewId'>;
export type ReviewItemId = Brand<string, 'ReviewItemId'>;

export const brand = <T extends Brand<string, unknown>>(value: string): T =>
  value as T;
