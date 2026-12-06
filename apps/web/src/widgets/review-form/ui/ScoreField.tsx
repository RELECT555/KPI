import { useId, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Input, Label } from '@/shared/ui';
import { parseScore } from '../lib/draft';

interface Props {
  /** Что оцениваем: уходит в имя поля для чтения с экрана. */
  name: string;
  value: string;
  onChange: (value: string) => void;
  readOnly?: boolean;
  /** Подпись над полем; у строки позиции она есть, у заданного критерия тоже. */
  label?: string;
}

/** Enter в поле балла переводит к следующему полю балла (docs/frontend/01-overview.md §12). */
function focusNextScore(event: KeyboardEvent<HTMLInputElement>) {
  if (event.key !== 'Enter') return;
  event.preventDefault();
  const form = event.currentTarget.closest('form');
  const fields = Array.from(form?.querySelectorAll<HTMLInputElement>('input[data-score-input]') ?? []);
  fields[fields.indexOf(event.currentTarget) + 1]?.focus();
}

/**
 * Балл 0–100. Пусто — «не заполнено»; ноль — заполнено. Вне диапазона — ошибка под полем, не молчаливая
 * правка. Только чтение: значение текстом, без поля.
 */
export function ScoreField({ name, value, onChange, readOnly, label }: Props) {
  const { t, i18n } = useTranslation('selfAssessment');
  const id = useId();
  const parsed = parseScore(value);
  const invalid = parsed === null;
  const caption = label ?? t('fields.score');

  if (readOnly) {
    return (
      <div className="flex flex-col gap-1 sm:items-end">
        <span className="text-xs font-medium text-muted-foreground">{caption}</span>
        <span className="text-sm font-medium tabular-nums" aria-label={t('fields.score_aria', { name })}>
          {typeof parsed === 'number' ? new Intl.NumberFormat(i18n.language).format(parsed) : t('fields.empty')}
        </span>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-1 sm:w-28">
      <Label htmlFor={id} className="text-xs text-muted-foreground">
        {caption}
      </Label>
      <Input
        id={id}
        data-score-input
        type="number"
        inputMode="decimal"
        min={0}
        max={100}
        step="any"
        className="w-full text-right tabular-nums"
        value={value}
        aria-label={t('fields.score_aria', { name })}
        aria-invalid={invalid || undefined}
        aria-describedby={invalid ? `${id}-error` : undefined}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={focusNextScore}
      />
      {invalid ? (
        <p id={`${id}-error`} role="alert" className="text-right text-xs text-destructive">
          {t('errors.score_range')}
        </p>
      ) : null}
    </div>
  );
}
