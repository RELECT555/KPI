import { FolderKanbanIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button, Skeleton, StateMessage } from '@/shared/ui';
import { ProjectDot, useProjectsListQuery } from '@/entities/directory';

/** The projects of the department, read-only. Connecting them from Azure DevOps is another widget's job. */
export function ProjectsSection() {
  const { t } = useTranslation('directories');
  const query = useProjectsListQuery({});

  if (query.isLoading) {
    return (
      <div className="flex flex-col gap-2" aria-busy="true">
        <Skeleton className="h-9 w-full" />
        <Skeleton className="h-9 w-full" />
      </div>
    );
  }
  if (!query.data) {
    return (
      <StateMessage
        layout="row"
        role="alert"
        title={t('projects.load_failed')}
        action={
          <Button size="sm" variant="outline" onClick={() => void query.refetch()}>
            {t('retry')}
          </Button>
        }
      />
    );
  }
  if (query.data.length === 0) {
    return (
      <StateMessage
        layout="row"
        icon={<FolderKanbanIcon aria-hidden />}
        title={t('projects.empty_title')}
        description={t('projects.empty_description')}
      />
    );
  }
  return (
    <ul className="flex flex-col divide-y border-y" aria-label={t('projects.list_label')}>
      {query.data.map((project) => (
        <li key={project.id} className="flex items-center gap-2.5 px-3 py-2.5 text-sm">
          <ProjectDot color={project.color} />
          <span className="truncate">{project.name}</span>
        </li>
      ))}
    </ul>
  );
}
