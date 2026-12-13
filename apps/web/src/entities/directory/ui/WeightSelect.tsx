import { useTranslation } from 'react-i18next';
import { NativeSelect } from '@/shared/ui';
import { useWeightsListQuery } from '../api';
import type { Weight } from '../model/types';
import { weightLabel } from '../lib/weight';

interface Props {
  id?: string;
  /** The id of the weight now (`''` = nothing picked yet). */
  value: string;
  /** The weight picked (or `undefined` when cleared), with its id: a position copies the percent it sees here. */
  onChange: (weightId: string, weight: Weight | undefined) => void;
  disabled?: boolean;
  /** Names the field for assistive technology when several rows are on one screen. */
  label?: string;
}

/**
 * The weight of a position: one of the department's dictionary, each with its percent. The percent is never typed
 * here — the only way to a weight is the dictionary (docs §4.2). The position copies the percent when it takes it.
 */
export function WeightSelect({ id, value, onChange, disabled, label }: Props) {
  const { t } = useTranslation('directories');
  const weights = useWeightsListQuery({});
  return (
    <NativeSelect
      id={id}
      aria-label={label ?? t('weights.pick_label')}
      disabled={disabled || weights.isLoading}
      value={value}
      onChange={(event) => onChange(event.target.value, weights.data?.find((w) => w.id === event.target.value))}
    >
      <option value="">{weights.isError ? t('weights.load_failed') : t('weights.pick_placeholder')}</option>
      {(weights.data ?? []).map((weight) => (
        <option key={weight.id} value={weight.id}>
          {weightLabel(weight)}
        </option>
      ))}
    </NativeSelect>
  );
}
