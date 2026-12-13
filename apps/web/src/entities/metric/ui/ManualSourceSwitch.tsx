import { useTranslation } from 'react-i18next';
import { Toggle } from '@/shared/ui';
import type { ManualSource } from '../model/types';

interface Props {
  /** `undefined`: no type chosen yet (a metric made before types existed, or a form not touched). */
  source: ManualSource | undefined;
  onSourceChange: (source: ManualSource) => void;
  disabled?: boolean;
}

/**
 * The type of a metric's criteria: «Текст» (written by hand on the assessment screen) or «Список» (picked from a
 * directory — today the projects of Azure DevOps). At most one position is on; a pressed one does nothing.
 */
export function ManualSourceSwitch({ source, onSourceChange, disabled }: Props) {
  const { t } = useTranslation('metrics');
  const position = (value: ManualSource, label: string) => (
    <Toggle
      size="sm"
      variant="outline"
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
