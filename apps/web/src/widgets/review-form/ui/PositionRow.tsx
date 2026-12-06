import { Trash2Icon } from 'lucide-react';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import type { ManualCriterion } from '@/entities/review';
import { Button, Input, Label, NativeSelect } from '@/shared/ui';
import type { DraftItem } from '../lib/draft';
import { ScoreField } from './ScoreField';
import { SizeToggle } from './SizeToggle';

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

/** Позиция ручного критерия: название работы или проект из справочника, размер S/M/L, балл. */
export function PositionRow({ criterion, item, readOnly, projects, takenProjectIds, onChange, onRemove }: Props) {
  const { t } = useTranslation('selfAssessment');
  const fieldId = useId();
  const projectName = projects.find((p) => p.id === item.projectId)?.name;
  const name = (criterion.source === 'projects' ? projectName : item.title.trim()) || t('position.unnamed');

  if (readOnly) {
    return (
      <li className="grid gap-3 py-3 first:pt-0 last:pb-0 sm:grid-cols-[1fr_auto_auto] sm:items-start">
        <div className="flex min-w-0 flex-col gap-1">
          <p className="text-sm font-medium">{name}</p>
          <p className="text-xs text-muted-foreground tabular-nums">
            {item.size ? t('position.size_value', { size: item.size, weight: criterion.weights[item.size.toLowerCase() as 's' | 'm' | 'l'] }) : t('fields.empty')}
          </p>
        </div>
        <ScoreField name={name} value={item.score} readOnly onChange={() => undefined} />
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
        <span className="text-xs font-medium text-muted-foreground">{t('position.size')}</span>
        <SizeToggle value={item.size} weights={criterion.weights} name={name} onChange={(size) => onChange({ size })} />
      </div>
      <ScoreField name={name} value={item.score} onChange={(score) => onChange({ score })} />
      <Button variant="ghost" size="icon" className="justify-self-end sm:justify-self-auto" aria-label={t('position.remove', { name })} onClick={onRemove}>
        <Trash2Icon />
      </Button>
    </li>
  );
}
