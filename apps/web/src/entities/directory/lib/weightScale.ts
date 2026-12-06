export interface ScaleValues {
  s: number;
  m: number;
  l: number;
}

/** The three sizes of the scale, as the keys of `ScaleValues`. */
export type ScaleSize = keyof ScaleValues;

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

/**
 * Which sizes break the rule `validateScale` reports, so a form can mark those fields and not all three.
 * Empty exactly when `validateScale` returns undefined. For 'order' it is every size of a pair that is not
 * strictly rising: S and M when S >= M, M and L when M >= L.
 */
export function invalidSizes({ s, m, l }: ScaleValues): ScaleSize[] {
  const sizes: [ScaleSize, number][] = [
    ['s', s],
    ['m', m],
    ['l', l],
  ];
  const named = (broken: (value: number) => boolean) => sizes.filter(([, value]) => broken(value)).map(([size]) => size);

  const notInteger = named((value) => !Number.isInteger(value));
  if (notInteger.length > 0) return notInteger;
  const outOfRange = named((value) => value < 1 || value > 100);
  if (outOfRange.length > 0) return outOfRange;

  const unordered = new Set<ScaleSize>();
  if (!(s < m)) {
    unordered.add('s');
    unordered.add('m');
  }
  if (!(m < l)) {
    unordered.add('m');
    unordered.add('l');
  }
  return sizes.map(([size]) => size).filter((size) => unordered.has(size));
}
