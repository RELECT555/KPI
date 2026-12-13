/** Why a percent is invalid; the i18n key is `directories:weights.error.<reason>`. */
export type PercentError = 'not_a_number' | 'range' | 'decimals';

/**
 * 1–100 with at most two decimals (docs/product/01-business-logic.md §4.3). The server and the database enforce
 * the same; this only saves a round trip. The comma is accepted as the decimal sign.
 */
export function parsePercent(raw: string): { value: number } | { error: PercentError } {
  const text = raw.trim().replace(',', '.');
  if (text === '' || !/^\d+(\.\d+)?$/.test(text)) return { error: 'not_a_number' };
  const value = Number(text);
  if (value < 1 || value > 100) return { error: 'range' };
  if (!Number.isInteger(Math.round(value * 100)) || Math.abs(value * 100 - Math.round(value * 100)) > 1e-9) return { error: 'decimals' };
  return { value };
}

/** «M · 15%» — how a weight is named wherever it is picked. */
export const weightLabel = (weight: { name: string; percent: number }): string => `${weight.name} · ${weight.percent}%`;
