import { useTranslation } from 'react-i18next';
import { Button, StateMessage } from '@/shared/ui';
import { DirectoryPanel, DirectoryRow, DirectoryRowsSkeleton, useJobTitlesListQuery } from '@/entities/directory';
import { AddJobTitleForm, DeleteJobTitleButton, RenameJobTitle } from '@/features/manage-job-titles';

/** The job titles of the department: list, add, rename in place, delete with confirmation. */
export function JobTitlesEditor() {
  const { t } = useTranslation('directories');
  const query = useJobTitlesListQuery({});

  return (
    <DirectoryPanel>
      {query.isLoading ? (
        <DirectoryRowsSkeleton />
      ) : !query.data ? (
        <StateMessage
          layout="row"
          role="alert"
          className="px-4 py-3"
          title={t('job_titles.load_failed')}
          action={
            <Button size="sm" variant="outline" onClick={() => void query.refetch()}>
              {t('retry')}
            </Button>
          }
        />
      ) : query.data.length === 0 ? (
        <StateMessage className="py-10" title={t('job_titles.empty_title')} description={t('job_titles.empty_description')} />
      ) : (
        <ul className="flex flex-col divide-y" aria-label={t('job_titles.list_label')}>
          {query.data.map((jobTitle) => (
            <DirectoryRow key={jobTitle.id}>
              <RenameJobTitle jobTitleId={jobTitle.id} />
              <DeleteJobTitleButton jobTitleId={jobTitle.id} />
            </DirectoryRow>
          ))}
        </ul>
      )}
      <AddJobTitleForm />
    </DirectoryPanel>
  );
}
