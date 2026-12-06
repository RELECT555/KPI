import { useTranslation } from 'react-i18next';
import { Button, Skeleton, Toggle } from '@/shared/ui';
import { useWeightScaleGetQuery } from '../api';
import type { ScaleSize } from '../lib/weightScale';

const SIZES: readonly ScaleSize[] = ['s', 'm', 'l'];

interface Props {
  /** The weight now, as text: the one the form holds (`''` = nothing picked yet). */
  value: string;
  /** The percent of the picked size, as text, ready to be the form's weight. */
  onChange: (weight: string) => void;
  disabled?: boolean;
  /** Names the group for assistive technology when several rows are on one screen. */
  label?: string;
}

/**
 * The size of a criterion: S, M or L, each with the percent the department scale gives it.
 * The percent is never typed: the only way to a weight is the directory (docs §4.2).
 * A weight that is on none of the sizes (an old one) is named, with no size pressed.
 */
export function WeightSizePicker({ value, onChange, disabled, label }: Props) {
  const { t } = useTranslation('directories');
  const scale = useWeightScaleGetQuery({});

  if (scale.isLoading) return <Skeleton className="h-8 w-48" />;
  if (scale.isError || !scale.data) {
    return (
      <Button type="button" size="sm" variant="outline" onClick={() => void scale.refetch()}>
        {t('scale.load_failed')}. {t('retry')}
      </Button>
    );
  }
  const weight = value.trim() === '' ? undefined : Number(value.replace(',', '.'));
  const offScale = weight !== undefined && !SIZES.some((size) => scale.data[size] === weight);
  return (
    <div className="flex flex-col gap-1">
      <div role="group" aria-label={label ?? t('size.group_label')} className="flex gap-1.5">
        {SIZES.map((size) => (
          <Toggle
            key={size}
            size="sm"
            variant="outline"
            disabled={disabled}
            pressed={scale.data[size] === weight}
            onPressedChange={() => onChange(String(scale.data[size]))}
          >
            <span className="font-semibold">{size.toUpperCase()}</span>{' '}
            <span className="tabular-nums text-muted-foreground">{scale.data[size]}%</span>
          </Toggle>
        ))}
      </div>
      {offScale ? <p className="text-xs text-warning">{t('size.off_scale', { weight })}</p> : null}
    </div>
  );
}
