import { CheckIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button, Skeleton, StateMessage, Toggle } from '@/shared/ui';
import { useJobTitlesListQuery } from '../api';

interface Props {
  /** Ids of the chosen job titles. */
  value: string[];
  onChange: (ids: string[]) => void;
  disabled?: boolean;
}

/** The job titles of the department as a row of toggles: loading, failure with a retry, or the choice itself. */
export function JobTitleToggles({ value, onChange, disabled }: Props) {
  const { t } = useTranslation('directories');
  const query = useJobTitlesListQuery({});

  if (query.isLoading) return <Skeleton className="h-8 w-64" />;
  if (query.isError) {
    return (
      <StateMessage
        layout="row"
        role="alert"
        title={t('job_titles.load_failed')}
        action={
          <Button type="button" size="sm" variant="outline" onClick={() => void query.refetch()}>
            {t('retry')}
          </Button>
        }
      />
    );
  }
  return (
    <div className="flex flex-wrap gap-1.5">
      {(query.data ?? []).map((title) => {
        const selected = value.includes(title.id);
        return (
          <Toggle
            key={title.id}
            size="sm"
            variant="outline"
            disabled={disabled}
            pressed={selected}
            onPressedChange={(on) => onChange(on ? [...value, title.id] : value.filter((id) => id !== title.id))}
          >
            {selected ? <CheckIcon aria-hidden className="size-3.5" /> : null}
            {title.name}
          </Toggle>
        );
      })}
    </div>
  );
}
