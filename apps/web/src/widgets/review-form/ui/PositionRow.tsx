import { Trash2Icon } from 'lucide-react';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import type { ManualCriterion } from '@/entities/review';
import { WeightSelect } from '@/entities/directory';
import { Button, Input, Label, NativeSelect } from '@/shared/ui';
import type { DraftItem } from '../lib/draft';
import { ScoreField } from './ScoreField';

interface Props {
  criterion: ManualCriterion;
  item: DraftItem;
  readOnly: boolean;
  projects: ReadonlyArray<{ id: string; name: string }>;
  /** Проекты, уже выбранные в других позициях этого критерия: дважды один проект нельзя. */
  takenProjectIds: ReadonlySet<string>;
  onChange: (patch: Partial<Omit<DraftItem, 'id' | 'criterionId'>>) => void;
  onRemove: () => void;
}

/**
 * Позиция ручного критерия: название работы или проект из справочника, вес из справочника весов, балл. Позицию
 * руководителя сотрудник не меняет и не удаляет — он только ставит ей балл.
 */
export function PositionRow({ criterion, item, readOnly, projects, takenProjectIds, onChange, onRemove }: Props) {
  const { t } = useTranslation('selfAssessment');
  const fieldId = useId();
  const projectName = projects.find((p) => p.id === item.projectId)?.name;
  const name = (criterion.source === 'projects' ? projectName : item.title.trim()) || t('position.unnamed');

  const byManager = item.addedBy === 'manager';
  if (readOnly || byManager) {
    return (
      <li className="grid gap-3 py-3 first:pt-0 last:pb-0 sm:grid-cols-[1fr_auto_auto] sm:items-start">
        <div className="flex min-w-0 flex-col gap-1">
          <p className="text-sm font-medium">{name}</p>
          <p className="text-xs text-muted-foreground tabular-nums">
            {item.weight !== null ? t('position.weight_value', { weight: item.weight }) : t('fields.empty')}
            {byManager ? ` · ${t('position.by_manager')}` : ''}
          </p>
        </div>
        <ScoreField name={name} value={item.score} readOnly={readOnly} onChange={(score) => onChange({ score })} />
      </li>
    );
  }

  return (
    <li className="grid gap-3 py-3 first:pt-0 last:pb-0 sm:grid-cols-[minmax(0,1fr)_auto_auto_auto] sm:items-end">
      <div className="flex min-w-0 flex-col gap-1">
        {criterion.source === 'projects' ? (
          <>
            <Label htmlFor={fieldId} className="text-xs text-muted-foreground">
              {t('position.project')}
            </Label>
            <NativeSelect id={fieldId} value={item.projectId ?? ''} onChange={(event) => onChange({ projectId: event.target.value || null })}>
              <option value="">{t('position.project_placeholder')}</option>
              {projects.map((project) => (
                <option key={project.id} value={project.id} disabled={takenProjectIds.has(project.id) && project.id !== item.projectId}>
                  {project.name}
                </option>
              ))}
            </NativeSelect>
          </>
        ) : (
          <>
            <Label htmlFor={fieldId} className="text-xs text-muted-foreground">
              {t('position.title')}
            </Label>
            <Input id={fieldId} value={item.title} maxLength={200} onChange={(event) => onChange({ title: event.target.value })} />
          </>
        )}
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor={`${fieldId}-weight`} className="text-xs text-muted-foreground">
          {t('position.weight')}
        </Label>
        <WeightSelect
          id={`${fieldId}-weight`}
          label={t('position.weight_for', { name })}
          value={item.weightId ?? ''}
          onChange={(weightId, weight) => onChange({ weightId: weightId || null, weight: weight ? weight.percent : null })}
        />
      </div>
      <ScoreField name={name} value={item.score} onChange={(score) => onChange({ score })} />
      <Button variant="ghost" size="icon" className="justify-self-end sm:justify-self-auto" aria-label={t('position.remove', { name })} onClick={onRemove}>
        <Trash2Icon />
      </Button>
    </li>
  );
}
