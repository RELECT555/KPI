import { useTranslation } from 'react-i18next';
import { Toggle } from '@/shared/ui';
import type { ManualSource } from '../model/types';

interface Props {
  source: ManualSource;
  onSourceChange: (source: ManualSource) => void;
  disabled?: boolean;
}

/**
 * Where the employee takes the criteria from: types them, or picks them from a directory. Projects are the
 * only directory today, so the position names it; S/M/L is chosen either way. One position is always on.
 */
export function ManualSourceSwitch({ source, onSourceChange, disabled }: Props) {
  const { t } = useTranslation('metrics');
  const position = (value: ManualSource, label: string) => (
    <Toggle
      size="sm"
      variant="outline"
      // In the create form the switch sits on a card of the same tint as a pressed toggle: an own ground and
      // a primary border keep the chosen position the visible one.
      className="bg-background px-2.5 aria-pressed:border-primary"
      disabled={disabled}
      pressed={source === value}
      onPressedChange={() => {
        if (source !== value) onSourceChange(value);
      }}
    >
      {label}
    </Toggle>
  );
  return (
    <div role="group" aria-label={t('source.label')} className="flex flex-wrap gap-1.5">
      {position('free', t('source.free'))}
      {position('projects', t('source.projects'))}
    </div>
  );
}
