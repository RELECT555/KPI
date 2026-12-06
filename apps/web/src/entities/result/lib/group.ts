import type { MetricResult, PublishedResult, ResultItem } from '../model/types';

export interface MetricBreakdown {
  metric: MetricResult;
  items: ResultItem[];
}

/**
 * Позиции снимка под своими метриками, в порядке метрик ответа. Позиция метрики, которой нет в
 * `perMetric`, не рисуется: показываем только то, что есть в ответе.
 */
export function groupByMetric(result: Pick<PublishedResult, 'perMetric' | 'items'>): MetricBreakdown[] {
  return result.perMetric.map((metric) => ({
    metric,
    items: result.items.filter((item) => item.metricId === metric.metricId),
  }));
}

/** Подпись позиции: название работы, иначе проект, иначе название критерия. */
export function itemLabel(item: ResultItem): string {
  return item.title ?? item.projectName ?? item.criterionTitle;
}
