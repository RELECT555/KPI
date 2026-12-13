import { FolderKanbanIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button, StateMessage } from '@/shared/ui';
import { DirectoryPanel, DirectoryRow, DirectoryRowsSkeleton, ProjectDot, useProjectsListQuery } from '@/entities/directory';

/** The projects of the department, read-only. Connecting them from Azure DevOps is another widget's job. */
export function ProjectsSection() {
  const { t } = useTranslation('directories');
  const query = useProjectsListQuery({});

  if (query.isLoading) {
    return (
      <DirectoryPanel>
        <DirectoryRowsSkeleton rows={2} />
      </DirectoryPanel>
    );
  }
  if (!query.data) {
    return (
      <DirectoryPanel>
        <StateMessage
          layout="row"
          role="alert"
          className="px-4 py-3"
          title={t('projects.load_failed')}
          action={
            <Button size="sm" variant="outline" onClick={() => void query.refetch()}>
              {t('retry')}
            </Button>
          }
        />
      </DirectoryPanel>
    );
  }
  if (query.data.length === 0) {
    return (
      <DirectoryPanel>
        <StateMessage
          className="py-10"
          icon={<FolderKanbanIcon aria-hidden />}
          title={t('projects.empty_title')}
          description={t('projects.empty_description')}
        />
      </DirectoryPanel>
    );
  }
  return (
    <DirectoryPanel>
      <ul className="flex flex-col divide-y" aria-label={t('projects.list_label')}>
        {query.data.map((project) => (
          // Read-only: a row that does nothing on click must not light up under the pointer.
          <DirectoryRow key={project.id} className="gap-2.5 hover:bg-transparent">
            <ProjectDot color={project.color} />
            <span className="truncate">{project.name}</span>
          </DirectoryRow>
        ))}
      </ul>
    </DirectoryPanel>
  );
}
