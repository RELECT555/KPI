import type { Criterion, Metric } from '@/entities/metric';

// Data for the metrics and directories tests. Plain objects shaped like the api's answers.

export const MANAGER = ['metric.manage', 'directory.manage', 'directory.read', 'period.read'];

export const criterion = (over: Partial<Criterion> = {}): Criterion => ({
  id: 'c1',
  metricId: 'm1',
  kind: 'fixed',
  title: 'Нет критичных дефектов',
  description: '',
  position: 0,
  weight: 40,
  source: null,
  weights: null,
  projectId: null,
  version: 1,
  ...over,
});

export const metric = (over: Partial<Metric> = {}): Metric => ({
  id: 'm1',
  departmentId: 'd1',
  title: 'Качество работы',
  description: '',
  jobTitleIds: [],
  criteria: [criterion()],
  version: 3,
  ...over,
});

export const JOB_TITLES = [
  { id: 'j1', name: 'Разработчик', version: 1 },
  { id: 'j2', name: 'Аналитик', version: 1 },
];

export const summary = (over: Record<string, unknown> = {}) => ({
  fixedCount: 2,
  manualCount: 0,
  fixedWeightTotal: 40,
  remaining: 60,
  excess: 0,
  status: 'remaining',
  ...over,
});

export const envelope = (code: string, meta: Record<string, unknown> = {}) => ({
  error: 'Conflict',
  code,
  message: code,
  meta: { requestId: 'req-1', ...meta },
});
