import { PlusIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { ManualCriterion } from '@/entities/review';
import { Button } from '@/shared/ui';
import type { DraftItem } from '../lib/draft';
import { PositionRow } from './PositionRow';

interface Props {
  criterion: ManualCriterion;
  items: DraftItem[];
  readOnly: boolean;
  projects: ReadonlyArray<{ id: string; name: string }>;
  onChange: (id: string, patch: Partial<Omit<DraftItem, 'id' | 'criterionId'>>) => void;
  onAdd: () => void;
  onRemove: (id: string) => void;
}

/** Ручное заполнение: позиции вносит сам сотрудник; вес каждой — из шкалы S/M/L по размеру. */
export function ManualCriterionBlock({ criterion, items, readOnly, projects, onChange, onAdd, onRemove }: Props) {
  const { t } = useTranslation('selfAssessment');
  const taken = new Set(items.flatMap((i) => (i.projectId ? [i.projectId] : [])));
  const { s, m, l } = criterion.weights;
  return (
    <li className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0">
      <div className="flex flex-col gap-1">
        <p className="text-sm font-medium">{criterion.title}</p>
        {criterion.description ? <p className="text-sm text-muted-foreground">{criterion.description}</p> : null}
        <p className="text-xs text-muted-foreground tabular-nums">{t('manual.weights', { s, m, l })}</p>
      </div>
      {items.length === 0 ? (
        <p className="text-sm text-muted-foreground">{readOnly ? t('manual.empty_readonly') : t('manual.empty')}</p>
      ) : (
        <ul aria-label={criterion.title} className="flex flex-col divide-y rounded-lg border bg-canvas/60 p-3 [&>li]:py-3">
          {items.map((item) => (
            <PositionRow
              key={item.id}
              criterion={criterion}
              item={item}
              readOnly={readOnly}
              projects={projects}
              takenProjectIds={taken}
              onChange={(patch) => onChange(item.id, patch)}
              onRemove={() => onRemove(item.id)}
            />
          ))}
        </ul>
      )}
      {readOnly ? null : (
        <div>
          <Button variant="outline" size="sm" onClick={onAdd}>
            <PlusIcon />
            {t('manual.add')}
          </Button>
        </div>
      )}
    </li>
  );
}
