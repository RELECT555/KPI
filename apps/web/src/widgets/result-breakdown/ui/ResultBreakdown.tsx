import { useTranslation } from 'react-i18next';
import {
  PercentFigure,
  formatFixed,
  formatNumber,
  groupByMetric,
  itemLabel,
  type PublishedResult,
} from '@/entities/result';

/** Число в таблице: табличные цифры, по правому краю (docs/product/02-visual-system.md §2). */
const num = 'text-right tabular-nums';

/**
 * «Из чего сложилась премия»: процент, затем метрика · балл · вес · вклад, затем позиции с баллами
 * руководителя. Рисуется ровно то, что пришло в ответе: это снимок, формулу клиент не повторяет (FE-INV-6).
 */
export function ResultBreakdown({ result }: { result: PublishedResult }) {
  const { t, i18n } = useTranslation('result');
  const lng = i18n.language;
  const groups = groupByMetric(result);

  return (
    <div className="flex flex-col gap-6">
      <section aria-labelledby="result-total" className="flex flex-col gap-1 rounded-xl border bg-background p-4 sm:p-6">
        <h2 id="result-total" className="text-sm font-medium text-muted-foreground">
          {t('total.label')}
        </h2>
        <PercentFigure value={result.total} className="text-success" />
        <p className="text-sm text-muted-foreground">{t('total.hint')}</p>
      </section>

      <section aria-labelledby="result-metrics" className="flex flex-col gap-3 rounded-xl border bg-background p-4 sm:p-6">
        <h2 id="result-metrics" className="text-base font-semibold">
          {t('breakdown.title')}
        </h2>
        <table className="w-full text-sm">
          <caption className="sr-only">{t('breakdown.title')}</caption>
          <thead>
            <tr className="border-b text-xs text-muted-foreground">
              <th scope="col" className="py-2 pr-3 text-left font-medium">{t('columns.metric')}</th>
              <th scope="col" className={`px-2 py-2 font-medium ${num}`}>{t('columns.score')}</th>
              <th scope="col" className={`px-2 py-2 font-medium ${num}`}>{t('columns.weight')}</th>
              <th scope="col" className={`py-2 pl-2 font-medium ${num}`}>{t('columns.contribution')}</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {result.perMetric.map((metric) => (
              <tr key={metric.metricId}>
                <th scope="row" className="py-2 pr-3 text-left font-medium">{metric.title}</th>
                <td className={`px-2 py-2 ${num}`}>{formatNumber(metric.score, lng)}</td>
                <td className={`px-2 py-2 ${num}`}>{formatFixed(metric.weightPercent, lng)}%</td>
                <td className={`py-2 pl-2 font-medium ${num}`}>{formatFixed(metric.contribution, lng)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {groups.map(({ metric, items }) => (
        <section key={metric.metricId} aria-labelledby={`items-${metric.metricId}`} className="flex flex-col gap-3 rounded-xl border bg-background p-4 sm:p-6">
          <h3 id={`items-${metric.metricId}`} className="text-base font-semibold">
            {metric.title}
          </h3>
          <table className="w-full text-sm">
            <caption className="sr-only">{t('items.caption', { metric: metric.title })}</caption>
            <thead>
              <tr className="border-b text-xs text-muted-foreground">
                <th scope="col" className="py-2 pr-3 text-left font-medium">{t('columns.item')}</th>
                <th scope="col" className={`px-2 py-2 font-medium ${num}`}>{t('columns.weight_points')}</th>
                <th scope="col" className={`px-2 py-2 font-medium ${num}`}>{t('columns.self_score')}</th>
                <th scope="col" className={`py-2 pl-2 font-medium ${num}`}>{t('columns.manager_score')}</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {items.map((item, index) => (
                <tr key={`${item.criterionId}:${index}`}>
                  <th scope="row" className="py-2 pr-3 text-left font-normal">
                    <span className="block">{itemLabel(item)}</span>
                    {item.size ? <span className="block text-xs text-muted-foreground">{t('items.size', { size: item.size })}</span> : null}
                  </th>
                  <td className={`px-2 py-2 ${num}`}>{formatNumber(item.weight, lng)}</td>
                  <td className={`px-2 py-2 text-muted-foreground ${num}`}>
                    {item.selfScore === null ? t('empty_value') : formatNumber(item.selfScore, lng)}
                  </td>
                  <td className={`py-2 pl-2 font-medium ${num}`}>
                    {item.managerScore === null ? t('empty_value') : formatNumber(item.managerScore, lng)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ))}

      <section aria-labelledby="result-comments" className="flex flex-col gap-4 rounded-xl border bg-background p-4 sm:p-6">
        <h2 id="result-comments" className="text-base font-semibold">
          {t('comments.title')}
        </h2>
        <div className="flex flex-col gap-1">
          <h3 className="text-sm font-medium">{t('comments.manager')}</h3>
          <p className="text-sm whitespace-pre-wrap">{result.managerComment || <span className="text-muted-foreground">{t('comments.none')}</span>}</p>
        </div>
        <div className="flex flex-col gap-1">
          <h3 className="text-sm font-medium">{t('comments.own')}</h3>
          <p className="text-sm whitespace-pre-wrap">{result.selfComment || <span className="text-muted-foreground">{t('comments.none')}</span>}</p>
        </div>
      </section>
    </div>
  );
}
