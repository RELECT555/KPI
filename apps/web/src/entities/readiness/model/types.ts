// DEFERRED: заменить типом из сгенерированного клиента (npm run codegen-api), когда api отдаст эти операции.

/** Причины, мешающие публикации, в порядке проверки (docs/backend/04-contracts.md §5). */
export type ReadinessReason =
  | 'no_employees'
  | 'no_metrics'
  | 'metric_title_empty'
  | 'weights_sum'
  | 'employee_without_metrics'
  | 'review_not_reviewed'
  | 'scores_incomplete';

export interface Readiness {
  ready: boolean;
  /** Первая найденная причина; нет, когда `ready`. */
  reason?: ReadinessReason;
  /** Куда идти: настройки метрик или оценка конкретного сотрудника. */
  action?: 'metrics' | 'review';
  employeeId?: string;
  employeeName?: string;
  /** `weights_sum`: сколько сейчас дают веса. */
  sum?: number;
}
