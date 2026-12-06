import { useTranslation } from 'react-i18next';
import type { FixedCriterion } from '@/entities/review';
import { formatNumber } from '@/entities/result';
import { ScoreField } from './ScoreField';

interface Props {
  criterion: FixedCriterion;
  score: string;
  readOnly: boolean;
  onScore: (score: string) => void;
}

/** Заданный руководителем критерий: название, вес, проект — как есть; сотрудник ставит только балл. */
export function FixedCriterionRow({ criterion, score, readOnly, onScore }: Props) {
  const { t, i18n } = useTranslation('selfAssessment');
  return (
    <li className="grid gap-3 py-4 first:pt-0 last:pb-0 sm:grid-cols-[1fr_auto] sm:items-start">
      <div className="flex min-w-0 flex-col gap-1">
        <p className="text-sm font-medium">{criterion.title}</p>
        {criterion.description ? <p className="text-sm text-muted-foreground">{criterion.description}</p> : null}
        <p className="flex flex-wrap gap-x-3 text-xs text-muted-foreground">
          <span className="tabular-nums">{t('criterion.weight', { weight: formatNumber(criterion.weight, i18n.language) })}</span>
          {criterion.projectName ? <span>{t('criterion.project', { name: criterion.projectName })}</span> : null}
        </p>
      </div>
      <ScoreField name={criterion.title} value={score} readOnly={readOnly} onChange={onScore} />
    </li>
  );
}
