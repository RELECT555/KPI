import type { ActionDeclaration } from '../../../../platform/extensions/index.js';

// Actions the use-cases of this module CHECK (extension point `ActionDeclaration`).
export const METRIC_MANAGE = 'metric.manage';

export const metricsActions: readonly ActionDeclaration[] = [
  { key: METRIC_MANAGE, name: { ru: 'Вести метрики и критерии', en: 'Manage metrics and criteria' } },
];
