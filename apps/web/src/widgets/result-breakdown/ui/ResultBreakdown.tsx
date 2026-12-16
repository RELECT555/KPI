import { useTranslation } from 'react-i18next';
import {
  PercentFigure,
  formatFixed,
  formatNumber,
  groupByMetric,
  itemLabel,
  type PublishedResult,
} from '@/entities/result';
import { Table, TableCell, TableHead, TableHeadRow } from '@/shared/ui';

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
        <Table>
          <caption className="sr-only">{t('breakdown.title')}</caption>
          <thead>
            <TableHeadRow>
              <TableHead>{t('columns.metric')}</TableHead>
              <TableHead className={num}>{t('columns.score')}</TableHead>
              <TableHead className={num}>{t('columns.weight')}</TableHead>
              <TableHead className={num}>{t('columns.contribution')}</TableHead>
            </TableHeadRow>
          </thead>
          <tbody className="divide-y">
            {result.perMetric.map((metric) => (
              <tr key={metric.metricId}>
                <th scope="row" className="px-3 py-2 text-left font-medium">{metric.title}</th>
                <TableCell className={num}>{formatNumber(metric.score, lng)}</TableCell>
                <TableCell className={num}>{formatFixed(metric.weightPercent, lng)}%</TableCell>
                <TableCell className={`font-medium ${num}`}>{formatFixed(metric.contribution, lng)}</TableCell>
              </tr>
            ))}
          </tbody>
        </Table>
      </section>

      {groups.map(({ metric, items }) => (
        <section key={metric.metricId} aria-labelledby={`items-${metric.metricId}`} className="flex flex-col gap-3 rounded-xl border bg-background p-4 sm:p-6">
          <h3 id={`items-${metric.metricId}`} className="text-base font-semibold">
            {metric.title}
          </h3>
          <Table>
            <caption className="sr-only">{t('items.caption', { metric: metric.title })}</caption>
            <thead>
              <TableHeadRow>
                <TableHead>{t('columns.item')}</TableHead>
                <TableHead className={num}>{t('columns.weight_points')}</TableHead>
                <TableHead className={num}>{t('columns.self_score')}</TableHead>
                <TableHead className={num}>{t('columns.manager_score')}</TableHead>
              </TableHeadRow>
            </thead>
            <tbody className="divide-y">
              {items.map((item, index) => (
                <tr key={`${item.criterionId}:${index}`}>
                  <th scope="row" className="px-3 py-2 text-left font-normal">
                    <span className="block">{itemLabel(item)}</span>
                    {item.size ? <span className="block text-xs text-muted-foreground">{t('items.size', { size: item.size })}</span> : null}
                  </th>
                  <TableCell className={num}>{formatNumber(item.weight, lng)}</TableCell>
                  <TableCell className={`text-muted-foreground ${num}`}>
                    {item.selfScore === null ? t('empty_value') : formatNumber(item.selfScore, lng)}
                  </TableCell>
                  <TableCell className={`font-medium ${num}`}>
                    {formatNumber(item.managerScore, lng)}
                  </TableCell>
                </tr>
              ))}
            </tbody>
          </Table>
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
