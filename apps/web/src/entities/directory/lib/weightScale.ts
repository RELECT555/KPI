export interface ScaleValues {
  s: number;
  m: number;
  l: number;
}

/** Why a scale is invalid; the i18n key is `directories:scale.error.<reason>`. */
export type ScaleError = 'not_integer' | 'range' | 'order';

/**
 * 1 <= S < M < L <= 100, whole numbers (docs/product/01-business-logic.md §4.3).
 * The same rule the server and the database enforce; this one only saves a round trip.
 */
export function validateScale({ s, m, l }: ScaleValues): ScaleError | undefined {
  const values = [s, m, l];
  if (!values.every(Number.isInteger)) return 'not_integer';
  if (values.some((v) => v < 1 || v > 100)) return 'range';
  if (!(s < m && m < l)) return 'order';
  return undefined;
}
