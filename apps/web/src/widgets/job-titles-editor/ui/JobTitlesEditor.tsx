import { useTranslation } from 'react-i18next';
import { Button, Skeleton, StateMessage } from '@/shared/ui';
import { useJobTitlesListQuery } from '@/entities/directory';
import { AddJobTitleForm, DeleteJobTitleButton, RenameJobTitle } from '@/features/manage-job-titles';

/** The job titles of the department: list, add, rename in place, delete with confirmation. */
export function JobTitlesEditor() {
  const { t } = useTranslation('directories');
  const query = useJobTitlesListQuery({});

  return (
    <div className="flex flex-col gap-4">
      {query.isLoading ? (
        <div className="flex flex-col gap-2" aria-busy="true">
          <Skeleton className="h-9 w-full max-w-md" />
          <Skeleton className="h-9 w-full max-w-md" />
          <Skeleton className="h-9 w-full max-w-md" />
        </div>
      ) : !query.data ? (
        <StateMessage
          layout="row"
          role="alert"
          title={t('job_titles.load_failed')}
          action={
            <Button size="sm" variant="outline" onClick={() => void query.refetch()}>
              {t('retry')}
            </Button>
          }
        />
      ) : query.data.length === 0 ? (
        <StateMessage layout="row" title={t('job_titles.empty_title')} description={t('job_titles.empty_description')} />
      ) : (
        <ul className="flex max-w-md flex-col divide-y border-y" aria-label={t('job_titles.list_label')}>
          {query.data.map((jobTitle) => (
            <li key={jobTitle.id} className="flex items-center justify-between gap-2 px-3 py-1.5 text-sm">
              <RenameJobTitle jobTitleId={jobTitle.id} />
              <DeleteJobTitleButton jobTitleId={jobTitle.id} />
            </li>
          ))}
        </ul>
      )}
      <AddJobTitleForm />
    </div>
  );
}
