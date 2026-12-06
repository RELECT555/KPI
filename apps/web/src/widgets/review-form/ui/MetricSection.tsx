import { LockIcon } from 'lucide-react';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import type { ReviewMetric } from '@/entities/review';
import type { DraftItem, SelfDraft } from '../lib/draft';
import { FixedCriterionRow } from './FixedCriterionRow';
import { ManualCriterionBlock } from './ManualCriterionBlock';

interface Props {
  metric: ReviewMetric;
  draft: SelfDraft;
  readOnly: boolean;
  /** До публикации оценки руководителя в ответе нет: вместо неё — замок с пояснением. */
  managerLocked: boolean;
  projects: ReadonlyArray<{ id: string; name: string }>;
  onPatch: (id: string, patch: Partial<Omit<DraftItem, 'id' | 'criterionId'>>) => void;
  onAdd: (criterionId: string) => void;
  onRemove: (id: string) => void;
}

/** Метрика с её критериями обоих типов. */
export function MetricSection({ metric, draft, readOnly, managerLocked, projects, onPatch, onAdd, onRemove }: Props) {
  const { t } = useTranslation('selfAssessment');
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-4 rounded-xl border bg-background p-4 sm:p-6">
      <header className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 flex-col gap-1">
          <h2 id={headingId} className="text-base font-semibold">
            {metric.title}
          </h2>
          {metric.description ? <p className="text-sm text-muted-foreground">{metric.description}</p> : null}
        </div>
        {managerLocked ? (
          <p className="flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground">
            <LockIcon aria-hidden className="size-3.5" />
            {t('manager_locked')}
          </p>
        ) : null}
      </header>
      <ul className="flex flex-col divide-y">
        {metric.criteria.map((criterion) => {
          const items = draft.items.filter((i) => i.criterionId === criterion.id);
          if (criterion.kind === 'fixed') {
            const item = items[0];
            if (!item) return null;
            return (
              <FixedCriterionRow
                key={criterion.id}
                criterion={criterion}
                score={item.score}
                readOnly={readOnly}
                onScore={(score) => onPatch(item.id, { score })}
              />
            );
          }
          return (
            <ManualCriterionBlock
              key={criterion.id}
              criterion={criterion}
              items={items}
              readOnly={readOnly}
              projects={projects}
              onChange={onPatch}
              onAdd={() => onAdd(criterion.id)}
              onRemove={onRemove}
            />
          );
        })}
      </ul>
    </section>
  );
}
