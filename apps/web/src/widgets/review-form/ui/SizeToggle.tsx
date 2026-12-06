import { useTranslation } from 'react-i18next';
import type { ItemSize, SizeWeights } from '@/entities/review';
import { Toggle } from '@/shared/ui';

const SIZES: readonly ItemSize[] = ['S', 'M', 'L'];

interface Props {
  value: ItemSize | null;
  weights: SizeWeights;
  /** Для чтения с экрана: какой позиции размер. */
  name: string;
  onChange: (size: ItemSize) => void;
}

/**
 * Размер S/M/L как три кнопки-переключателя (состояние — в `aria-pressed`, а не в `data-state`: см.
 * `shared/ui/toggle`). Вес из шкалы показан рядом: сотрудник видит, что выбирает.
 */
export function SizeToggle({ value, weights, name, onChange }: Props) {
  const { t } = useTranslation('selfAssessment');
  return (
    <div role="group" aria-label={t('position.size_for', { name })} className="flex gap-1">
      {SIZES.map((size) => {
        const weight = weights[size.toLowerCase() as 's' | 'm' | 'l'];
        return (
          <Toggle
            key={size}
            variant="outline"
            pressed={value === size}
            onPressedChange={(pressed) => pressed && onChange(size)}
            aria-label={t('position.size_option', { size, weight })}
            className="min-w-12 flex-col gap-0 px-2 leading-tight"
          >
            <span>{size}</span>
            <span className="text-xs font-normal text-muted-foreground tabular-nums">{weight}</span>
          </Toggle>
        );
      })}
    </div>
  );
}
